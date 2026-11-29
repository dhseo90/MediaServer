#include "recording/recording_shutdown_phase.h"
#include "recording/recording_state_trace.h"
#include "recording/recording_operation_trace.h"
// 파일 요약: GStreamer appsrc/parser/muxer로 녹화 segment를 작성한다.
// 동작 요약: partial 파일을 EOS까지 닫은 뒤 rename하고 finalized metadata를 callback한다.
#include "recording/gstreamer_segment_writer.h"
#include "recording/retention_coordinator.h"
#include "recording/recording_finalize_recovery.h"
#include "recording/recording_catalog.h"
#include "recording/recording_writer_time_state.h"
#include "recording/recording_write_boundaries.h"
#include "recording/recording_file_evidence.h"
#include <iostream>

#include <chrono>
#include <atomic>
#include <algorithm>
#include <cctype>
#include <fstream>
#include <iomanip>
#include <limits>
#include <mutex>
#include <sstream>

#ifndef MEDIA_SERVER_USE_GSTREAMER
#define MEDIA_SERVER_USE_GSTREAMER 0
#endif

#if MEDIA_SERVER_USE_GSTREAMER
#include <fcntl.h>
#include "recording_gst_packet.h"
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
#include "recording_mux_scratch.h"
#endif
#include <gst/app/gstappsrc.h>
#include <gst/gst.h>
#include <glib.h>
#include <sys/stat.h>
#include <unistd.h>
#endif

namespace recording {
namespace {

#if MEDIA_SERVER_USE_GSTREAMER
std::int64_t NowMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
               std::chrono::system_clock::now().time_since_epoch())
        .count();
}

std::string SafeToken(std::string value) {
    for (char& ch : value) {
        const unsigned char byte = static_cast<unsigned char>(ch);
        if (!std::isalnum(byte) && ch != '-' && ch != '_') ch = '_';
    }
    return value.empty() ? "unknown" : value;
}

std::string FileSha256(const std::filesystem::path& path) {
    const int fd=::open(path.c_str(),O_RDONLY|O_NOFOLLOW|O_CLOEXEC);
    struct stat before{},after{};
    if(fd<0)return {};
    if(::fstat(fd,&before)!=0||!S_ISREG(before.st_mode)||before.st_nlink!=1){::close(fd);return {};}
    GChecksum* checksum = g_checksum_new(G_CHECKSUM_SHA256);
    char buffer[64 * 1024];
    bool ok=true;
    for (;;) {
        const auto count=::read(fd,buffer,sizeof(buffer));
        if(count<0&&errno==EINTR)continue;
        if(count<0){ok=false;break;}
        if(count==0)break;
        if (count > 0) {
            g_checksum_update(checksum,
                              reinterpret_cast<const guchar*>(buffer),
                              static_cast<gssize>(count));
        }
    }
    ok=ok&&::fstat(fd,&after)==0&&before.st_dev==after.st_dev&&before.st_ino==after.st_ino&&before.st_size==after.st_size;
    ::close(fd);
    const char* digest = g_checksum_get_string(checksum);
    const std::string result = digest != nullptr ? digest : std::string(64, '0');
    g_checksum_free(checksum);
    return ok?result:std::string();
}

bool WriteCleanupMarkerDurably(const std::filesystem::path& storage_root,
                               const std::filesystem::path& path,
                               const std::filesystem::path& partial_path) {
    std::string error;
    const std::string contents =
        "recording-cleanup-pending-v2\npartial=" +
        partial_path.filename().string() + "\n";
    return WriteContainedFileDurably(
        storage_root, path, contents, &error);
}
#endif

}  // namespace

class GStreamerSegmentWriter::Impl {
public:
    explicit Impl(Options input) : options(std::move(input)) {}

    bool Start(const std::string& input_channel_id,
               const std::string& input_epoch_id,
               const media::StreamDescriptor& input_descriptor,
               FinalizedCallback input_callback,
               std::string* error) {
        std::lock_guard lock(mu);
        if (started) return Fail(error, "segment writer가 이미 시작됨");
        v2_mode=options.managed_journal || options.managed_catalog || !options.managed_store_id.empty();
        if(v2_mode && (!options.managed_journal || !options.managed_catalog ||
            !options.managed_catalog->ValidateManagedWriterBinding(*options.managed_journal,options.storage_root,options.managed_store_id,error)))
            return Fail(error,"V2 writer 관리 저장소 결박 오류");
        if (options.segment_duration_ms <= 0) return Fail(error, "segment duration은 양수여야 함");
        if (input_channel_id.empty() || input_epoch_id.empty()) return Fail(error, "channel/epoch ID가 비어 있음");
        for (const auto& track : input_descriptor.tracks) {
            if (track.kind == media::MediaKind::Video &&
                (track.codec == media::CodecId::H264 || track.codec == media::CodecId::VP8)) {
                video_track = track;
                break;
            }
        }
        if (video_track.codec != media::CodecId::H264 && video_track.codec != media::CodecId::VP8) {
            return Fail(error, "녹화 지원 video codec(H264/VP8)가 없음");
        }
#if !MEDIA_SERVER_USE_GSTREAMER
        (void)input_callback;
        return Fail(error, "GStreamer 녹화 지원이 빌드되지 않음");
#else
        static std::once_flag gst_once;
        std::call_once(gst_once, [] { gst_init(nullptr, nullptr); });
        std::error_code fs_error;
        std::filesystem::create_directories(options.storage_root / SafeToken(input_channel_id), fs_error);
        if (fs_error) return Fail(error, "녹화 root 생성 실패: " + fs_error.message());
        const auto probe = options.storage_root / SafeToken(input_channel_id) / ".write-probe";
        {
            std::ofstream output(probe, std::ios::binary | std::ios::trunc);
            if (!output) return Fail(error, "녹화 root에 쓸 수 없음");
        }
        std::filesystem::remove(probe, fs_error);
        channel_id = input_channel_id;
        base_epoch_id = input_epoch_id;
        epoch_id = input_epoch_id;
        descriptor = input_descriptor;
        callback = std::move(input_callback);
        started = true;
        if (error != nullptr) error->clear();
        return true;
#endif
    }

    void Push(const media::Packet& packet, std::int64_t utc_ms, const std::shared_ptr<const media::Packet>& owner = {}) {
        std::lock_guard lock(mu);
        const auto context=std::atomic_load(&stop_context);
        if(cancelled_suffix || (context && context->CancelBeforeAccept())) { ++cancelled_total; return; }
        if (recovery_pending) return;
        if (!started || packet.kind != media::MediaKind::Video || packet.codec != video_track.codec) return;
#if MEDIA_SERVER_USE_GSTREAMER
        if(v2_mode) {PushV2Locked(packet, owner);return;}
        if (packet.recorder_video_discontinuity) {
            time_snapshot.Invalidate();
            FinalizeLocked();
            if (recovery_pending) return;
            // OpenLocked는 다음 실제 keyframe에서만 호출된다. 이미 수용한 prefix는 보존한다.
        }
        if (has_last_pts && packet.pts < last_pts) {
            time_snapshot.Invalidate();
            FinalizeLocked();
            ++epoch_revision;
            epoch_id = base_epoch_id + "-r" + std::to_string(epoch_revision);
            segment_open = false;
        }
        has_last_pts = true;
        last_pts = packet.pts;

        if (!segment_open) {
            if (!packet.is_key_frame || !OpenLocked(packet, utc_ms)) return;
        } else if (packet.is_key_frame && utc_ms - segment_start_utc_ms >= options.segment_duration_ms) {
            FinalizeLocked();
            if (!OpenLocked(packet, utc_ms)) return;
        }
        const std::uint64_t payload_budget =
            current_reserved_bytes > options.container_overhead_reservation_bytes
                ? current_reserved_bytes - options.container_overhead_reservation_bytes
                : 0;
        if (segment_open && current_reserved_bytes > 0 &&
            (packet.payload.size() >
             payload_budget - std::min(current_payload_bytes, payload_budget))) {
            const bool can_restart = packet.is_key_frame;
            FinalizeLocked();
            admission_blocked = true;
            if (!can_restart || !OpenLocked(packet, utc_ms)) return;
        }
        PushBufferLocked(packet, utc_ms, owner);
#else
        (void)utc_ms;
        (void)owner;
#endif
    }

    void Stop() {
        std::unique_lock lock(mu);
        time_snapshot.Invalidate();
#if MEDIA_SERVER_USE_GSTREAMER
        FinalizeLocked();
#endif
        started = false;
        const auto costs=writer_costs;const bool report=latency::SubcostEnabled()&&!costs_reported;costs_reported=true;
        lock.unlock();
        if(report){const char* names[]={"push","open","writer-binding","admission","finalize","eos","fsync","hash","file-evidence","ready-ticket","durable-commit","release"};
            for(unsigned i=0;i<costs.size();++i)std::fprintf(stderr,"[writer-cost] stage=%s calls=%llu totalNs=%llu maxNs=%llu maxBeginNs=%llu maxEndNs=%llu\n",names[i],
                (unsigned long long)costs[i][0],(unsigned long long)costs[i][1],(unsigned long long)costs[i][2],(unsigned long long)costs[i][3],(unsigned long long)costs[i][4]);}
    }

    std::uint64_t AcceptedPacketCount() const { return accepted_total.load(); }
    void RequestStop(std::shared_ptr<const StopContext> context) {
        std::shared_ptr<const StopContext> empty;
        std::atomic_compare_exchange_strong(&stop_context,&empty,std::move(context));
    }
    PacketResult PushObserved(const media::Packet& packet,std::int64_t utc_ms, const std::shared_ptr<const media::Packet>& owner = {}) {
        const auto before=accepted_total.load(), cancelled=cancelled_total.load();
        try { Push(packet,utc_ms,owner); }
        catch (...) { operation_failed=true; return {accepted_total>before ? PacketOutcome::AcceptedThenFailed : PacketOutcome::FailedBeforeAccept}; }
        if(accepted_total>before) return {operation_failed ? PacketOutcome::AcceptedThenFailed : PacketOutcome::Accepted};
        return {cancelled_total>cancelled ? PacketOutcome::CancelledBeforeAccept : PacketOutcome::RejectedBeforeAccept};
    }
    WriterStopResult StopObserved() {
        try { Stop(); } catch (...) { operation_failed=true; }
        std::lock_guard lock(mu);
#if MEDIA_SERVER_USE_GSTREAMER
        if(reservation_active) PreserveReservationLocked();
#endif
        WriterStopResult result;
        result.accepted=accepted_total;result.cancelled_before_accept=cancelled_total;
        result.finalized=finalized_total;result.durable_ready=durable_ready;
        result.catalog_applied=catalog_applied;result.reservation_retained=reservation_active || reservation_handed_off;
        result.operation_complete=true;result.accepted_known=true;
        const auto context=std::atomic_load(&stop_context);
        result.outcome=context && context->Expired() ? StopOutcome::DeadlineUnconfirmed :
            (operation_failed || recovery_pending || result.reservation_retained ? StopOutcome::Failed :
             (result.cancelled_before_accept ? StopOutcome::CompletedWithCancellation : StopOutcome::Completed));
        return result;
    }

    std::shared_ptr<const RecordingTimeSnapshot> TimeSnapshot() const {
        return time_snapshot.Get();
    }

private:
    std::array<std::array<std::uint64_t,5>,12> writer_costs{};
    bool costs_reported{false};
    bool segment_accepted{false};
    bool cancelled_suffix{false};
    std::shared_ptr<const StopContext> stop_context;
    std::atomic<std::uint64_t> accepted_total{0}, cancelled_total{0};
    std::atomic<bool> operation_failed{false};
    std::uint64_t finalized_total{0};
    bool durable_ready{false},catalog_applied{false},reservation_notified{false},reservation_handed_off{false};

    struct Cost {
        std::array<std::uint64_t,5>& row;std::uint64_t begin;
        Cost(Impl& owner,unsigned stage):row(owner.writer_costs[stage]),begin(latency::SubcostEnabled()?latency::Now():0){}
        void End(){if(begin){const auto ns=latency::Now()-begin;++row[0];row[1]+=ns;if(ns>row[2]){row[2]=ns;row[3]=begin;row[4]=begin+ns;}begin=0;}}
        ~Cost(){End();}
    };
    bool Fail(std::string* error, const std::string& message) {
        if (error != nullptr) *error = message;
        return false;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    static std::string NewId() {
        gchar* value=g_uuid_string_random();if(!value)return {};std::string out(value);g_free(value);return out;
    }
    void InputFailureLocked(const char* reason) {
        if(!input_failed)std::cerr<<"[recording-v2] input rejected reason="<<reason<<'\n';
        input_failed=true;
        operation_failed=true;
    }
    void PushV2Locked(const media::Packet& packet, const std::shared_ptr<const media::Packet>& owner) {
        Cost cost(*this,0);
        if(input_failed || packet.track_id!=video_track.track_id || packet.payload.empty())return;
        if(!packet.observation || packet.observation->source_generation.empty() || packet.observation->generation_order==0 || packet.observation->ordinal==0 ||
           !RecordingWriterTimeState::Signed(packet.observation->pts_ns) ||
           (packet.observation->dts_ns && !RecordingWriterTimeState::Signed(packet.observation->dts_ns))) {
            InputFailureLocked("original-timestamp-unavailable");return;
        }
        const auto& o=*packet.observation;
        const auto pts=static_cast<std::int64_t>(*o.pts_ns);
        const auto progress=static_cast<std::int64_t>(o.dts_ns.value_or(*o.pts_ns));
        const bool same=o.source_generation==source_generation;
        if(o.generation_order<generation_order)return;
        if((same && o.generation_order!=generation_order) ||
           (!same && !source_generation.empty() && o.generation_order==generation_order)) {
            InputFailureLocked("source-identity-conflict");return;
        }
        if(same && o.ordinal<=last_ordinal)return;
        if(!same) {
            FinalizeLocked();if(recovery_pending)return;
            source_generation=o.source_generation;generation_order=o.generation_order;last_ordinal=0;has_v2_progress=false;epoch_id=NewId();
        }
        if(has_v2_progress && progress<=v2_last_progress) {
            InputFailureLocked("decode-order-unavailable");return;
        }
        const bool ordinal_gap = last_ordinal && o.ordinal - last_ordinal > 1;
        if (packet.recorder_video_discontinuity || ordinal_gap || (same && o.discont)) {
            // 전달 손실 또는 원본 discontinuity 뒤의 delta AU를 정상 연속 자료로 확정하지 않는다.
            // 원본 ordinal을 채우거나 이동하지 않고 기존 prefix를 닫아 실제 시간 공백을 보존한다.
            if (input_discontinuities++ < 64) {
                std::cerr << "[recording-v2] input discontinuity generationOrder=" << o.generation_order
                          << " previousOrdinal=" << last_ordinal << " nextOrdinal=" << o.ordinal
                          << " deliveryLoss=" << packet.recorder_video_discontinuity
                          << " sourceDiscont=" << o.discont << '\n';
            }
            time_snapshot.Invalidate();
            FinalizeLocked();if(recovery_pending)return;
        }
        last_ordinal=o.ordinal;
        if(!segment_open) {
            if(!packet.is_key_frame)return;
            v2_origin=std::min(pts,progress);v2_segment_progress=progress;
            if(!OpenLocked(packet,0))return;
        } else if(packet.is_key_frame && static_cast<__int128>(progress)-v2_segment_progress>=
                  static_cast<__int128>(options.segment_duration_ms)*1000000) {
            FinalizeLocked();if(recovery_pending)return;
            v2_origin=std::min(pts,progress);v2_segment_progress=progress;
            if(!OpenLocked(packet,0))return;
        }
        if(pts<v2_origin || progress<v2_origin){InputFailureLocked("mux-origin-underflow");return;}
        const auto budget=current_reserved_bytes>options.container_overhead_reservation_bytes?
            current_reserved_bytes-options.container_overhead_reservation_bytes:0;
        if(reservation_active && (packet.payload.size()>budget-std::min(current_payload_bytes,budget))) {
            FinalizeLocked();admission_blocked=true;if(!packet.is_key_frame || recovery_pending)return;
            v2_origin=std::min(pts,progress);v2_segment_progress=progress;if(!OpenLocked(packet,0))return;
        }
        PushBufferLocked(packet,0,owner);
        if(!input_failed) {v2_last_progress=progress;has_v2_progress=true;}
    }
    bool OpenLocked(const media::Packet& first, std::int64_t utc_ms) {
        Cost cost(*this,1);
        if (recovery_pending) return false;
        const auto cancelled = [&] {
            const auto stop=std::atomic_load(&stop_context);
            if(!stop || !stop->CancelBeforeAccept())return false;
            ++cancelled_total;
            return true;
        };
        if(cancelled())return false;
        std::string managed_id;
        if(v2_mode) {
            Cost cost(*this,2);
            std::string error;managed_id=NewId();const auto request=NewId();
            if(managed_id.empty() || request.empty() ||
               !options.managed_catalog->ValidateManagedWriterBinding(*options.managed_journal,options.storage_root,options.managed_store_id,&error) ||
               !options.managed_catalog->ReserveRecordingOrder(options.managed_store_id,request,managed_id,channel_id,&current_order,&error)) {
                InputFailureLocked("durable-order-reservation");return false;
            }
        }
        if(cancelled())return false;
        if (options.admit_segment) {
            Cost cost(*this,3);
            SegmentAdmissionDecision decision;
            const std::uint64_t minimum_segment_bytes =
                first.payload.size() >
                        std::numeric_limits<std::uint64_t>::max() -
                            options.container_overhead_reservation_bytes
                    ? std::numeric_limits<std::uint64_t>::max()
                    : first.payload.size() + options.container_overhead_reservation_bytes;
            try {
                decision = options.admit_segment(channel_id, minimum_segment_bytes);
            } catch (...) {
                decision.allowed = false;
            }
            if(decision.stop_contended){
                cancelled_suffix=true;
                ++cancelled_total;
                return false;
            }
            if (decision.allowed && decision.reserved_bytes < minimum_segment_bytes) {
                decision.allowed = false;
            }
            if (!decision.allowed) {
                admission_blocked = true;
                return false;
            }
            reservation_active = true;
        reservation_notified=false;reservation_handed_off=false;durable_ready=false;catalog_applied=false;
            current_reserved_bytes = decision.reserved_bytes;
            if (!v2_mode && (admission_blocked || decision.start_new_epoch)) {
                ++epoch_revision;
                epoch_id = base_epoch_id + "-r" + std::to_string(epoch_revision);
            }
            admission_blocked = false;
        }
        if(cancelled()){
            ReleaseReservationLocked(0);
            return false;
        }
        const std::string extension = video_track.codec == media::CodecId::H264 ? ".mp4" : ".webm";
        const std::string id = v2_mode?managed_id:"seg-" + SafeToken(channel_id) + "-" +
                               std::to_string(utc_ms) + "-" + std::to_string(++sequence);
        final_path = options.storage_root / SafeToken(channel_id) / (id + extension);
        partial_path = final_path;
        gchar* partial_nonce_raw = g_uuid_string_random();
        const std::string partial_nonce =
            partial_nonce_raw == nullptr ? std::string() : partial_nonce_raw;
        g_free(partial_nonce_raw);
        if (partial_nonce.empty()) {
            admission_blocked = true;
            segment_open = false;
            ReleaseReservationLocked(0);
            return false;
        }
        partial_path += ".partial." + partial_nonce;
        cleanup_marker_path = final_path;
        cleanup_marker_path += ".cleanup-pending";
        if (!WriteCleanupMarkerDurably(
                options.storage_root, cleanup_marker_path, partial_path)) {
            admission_blocked = true;
            segment_open = false;
            ReleaseReservationLocked(0);
            return false;
        }
        partial_fd = ::open(partial_path.c_str(),
                            O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW,
                            0600);
        if (partial_fd < 0) {
            admission_blocked = true;
            segment_open = false;
            if (ClearCleanupMarkerLocked()) ReleaseReservationLocked(0);
            return false;
        }

        pipeline = gst_pipeline_new(nullptr);
        appsrc = gst_element_factory_make("appsrc", nullptr);
        parser = gst_element_factory_make(
            video_track.codec == media::CodecId::H264 ? "h264parse" : "identity", nullptr);
        const bool reconstruct=options.validation_file_evidence_v2&&v2_mode&&video_track.codec==media::CodecId::H264&&first.observation&&!first.observation->dts_ns;
        if(reconstruct){timestamper=gst_element_factory_make("h264timestamper",nullptr);normalizer=gst_element_factory_make("identity",nullptr);if(normalizer)g_object_set(normalizer,"single-segment",TRUE,"signal-handoffs",FALSE,nullptr);}
        muxer = gst_element_factory_make(
            video_track.codec == media::CodecId::H264 ? "mp4mux" : "webmmux", nullptr);
        sink = gst_element_factory_make("fdsink", nullptr);
        if (pipeline == nullptr || appsrc == nullptr || parser == nullptr || muxer == nullptr || sink == nullptr || (reconstruct&&(!timestamper||!normalizer))) {
            ResetPipelineLocked();
            AbortSegmentFileLocked(partial_path, 0);
            return false;
        }
        g_object_set(appsrc, "is-live", TRUE, "format", GST_FORMAT_TIME, "block", TRUE, nullptr);
        g_object_set(sink, "fd", partial_fd, "sync", FALSE, nullptr);
        GstCaps* caps = nullptr;
        if (!video_track.caps_string.empty()) caps = gst_caps_from_string(video_track.caps_string.c_str());
        if (caps == nullptr) {
            caps = gst_caps_from_string(video_track.codec == media::CodecId::H264
                                            ? "video/x-h264,stream-format=byte-stream,alignment=au"
                                            : "video/x-vp8");
        }
        gst_app_src_set_caps(GST_APP_SRC(appsrc), caps);
        gst_caps_unref(caps);
        gst_bin_add_many(GST_BIN(pipeline), appsrc, parser, muxer, sink, nullptr);
        if(reconstruct){gst_bin_add_many(GST_BIN(pipeline),timestamper,normalizer,nullptr);for(auto* element:{pipeline,timestamper,normalizer})ObserveRecordingTimestampOwner(element);}
        const bool linked=reconstruct?gst_element_link_many(appsrc,parser,timestamper,normalizer,muxer,sink,nullptr):gst_element_link_many(appsrc,parser,muxer,sink,nullptr);
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
        if (linked && !detail::BindMuxScratch(muxer, options.managed_journal ? options.managed_journal->ScratchOwner() : nullptr, mux_generation)) {
            ResetPipelineLocked();
            AbortSegmentFileLocked(partial_path, 0);
            return false;
        }
#endif
        if (!linked) {
            ResetPipelineLocked();AbortSegmentFileLocked(partial_path,0);return false;
        }
        evidence_capture.reset();evidence_capture_v2.reset();
        if(v2_mode&&video_track.codec==media::CodecId::H264) {
            try{
                const auto release=[](GstCaps* caps){if(caps)gst_caps_unref(caps);};
                std::unique_ptr<GstCaps,decltype(release)> input_caps(gst_app_src_get_caps(GST_APP_SRC(appsrc)),release);
                if(options.validation_file_evidence_v2){evidence_capture_v2=std::make_unique<RecordingFileEvidenceCollectorV2>(v2_origin);evidence_capture_v2->Attach(parser,input_caps.get(),timestamper,normalizer);}
                else {evidence_capture=std::make_unique<RecordingFileEvidenceCollector>(v2_origin);if(evidence_capture->Attach(parser,input_caps.get())&&!descriptor.is_live)
                        evidence_capture->EnableOriginal15IfQualified(input_caps.get());}
            }
            catch(...){evidence_capture.reset();evidence_capture_v2.reset();}
        }
        if (gst_element_set_state(pipeline, GST_STATE_PLAYING) == GST_STATE_CHANGE_FAILURE) {
            ResetPipelineLocked();
            AbortSegmentFileLocked(partial_path, 0);
            return false;
        }
        if(v2_mode) {
            current_v2=RecordingSegmentV2{};current_v2.segment_id=id;current_v2.source_id=channel_id;current_v2.channel_id=channel_id;
            current_v2.store_id=options.managed_store_id;current_v2.order_request_id=current_order.request_id;
            current_v2.order_sequence=current_order.sequence;current_v2.media_epoch_id=epoch_id;
            current_v2.container=video_track.codec==media::CodecId::H264?"mp4":"webm";
            current_v2.video_codecs={media::ToString(video_track.codec)};current_v2.audio_omitted_reason="source-no-audio";
            current_v2.created_at_ms=NowMs();v2_time.Start(v2_origin,id);
            current_source=RecordingSourceBindingV1{};
            current_source.segment_id=id;current_source.source_id=channel_id;current_source.channel_id=channel_id;
            current_source.store_id=current_v2.store_id;current_source.media_epoch_id=epoch_id;
            current_source.source_generation=source_generation;current_source.generation_order=generation_order;
            current_source.track_id=video_track.track_id;current_source.samples.reserve(4096);
        } else {
        current = RecordingSegmentV1{};
        current.segment_id = id;
        current.source_id = channel_id;
        current.channel_id = channel_id;
        current.stream_epoch_id = epoch_id;
        current.start.utc_ms = utc_ms;
        current.start.pts = first.pts;
        current.start.time_base_num = 1;
        current.start.time_base_den = 1000000000;
        current.end = current.start;
        current.container = video_track.codec == media::CodecId::H264 ? "mp4" : "webm";
        current.video_codecs = {media::ToString(video_track.codec)};
        current.audio_omitted_reason = "source-no-audio";
        current.retention_class = RecordingRetentionClass::Continuous;
        current.lifecycle = RecordingLifecycle::Writing;
        current.created_at_ms = NowMs();
        }
        current_payload_bytes = 0;
        reported_on_disk_bytes = 0;
        segment_start_utc_ms = utc_ms;
        first_pts = first.pts;
        segment_accepted=false;
        segment_open = true;
        return true;
    }

    void PushBufferLocked(const media::Packet& packet, std::int64_t utc_ms, const std::shared_ptr<const media::Packet>& owner) {
        if (!segment_open || appsrc == nullptr || packet.payload.empty()) return;
        const auto context=std::atomic_load(&stop_context);
        if(cancelled_suffix || (context && context->CancelBeforeAccept())) { ++cancelled_total; return; }
        GstBuffer* buffer = nullptr;
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
        // appsrc의 실제 바이트 고수위선을 넘는 압축 AU만 디스크에 맡긴다.
        // 임계는 저장 방식만 선택하며 입력 크기나 큐의 기존 대기 계약을 변경하지 않는다.
        const auto limit = gst_app_src_get_max_bytes(GST_APP_SRC(appsrc));
        const auto queued = gst_app_src_get_current_level_bytes(GST_APP_SRC(appsrc));
        if (v2_mode && options.allocate_body_disk && limit &&
            packet.payload.size() > limit - std::min(queued, limit)) {
            bool observed_cancel = false;
            const auto cancelled = [this, &observed_cancel] {
                const auto stop = std::atomic_load(&stop_context);
                if (stop && stop->CancelBeforeAccept()) observed_cancel = true;
                return observed_cancel;
            };
            buffer = detail::NewRecordingDiskBuffer(packet, options.managed_journal->ScratchOwner(),
                                                     mux_generation, cancelled, options.allocate_body_disk);
            if (observed_cancel || (buffer && cancelled())) {
                if (buffer) gst_buffer_unref(buffer);
                ++cancelled_total;
                return;
            }
            if (!buffer) { InputFailureLocked("compressed-body-storage"); return; }
        } else
#endif
        {
            buffer = detail::NewRecordingGstBuffer(packet, owner);
        }
        if (!buffer) { InputFailureLocked("buffer-allocation"); return; }
        if(v2_mode) {
            const auto& o=*packet.observation;
            GST_BUFFER_PTS(buffer)=*o.pts_ns-static_cast<std::uint64_t>(v2_origin);
            GST_BUFFER_DTS(buffer)=o.dts_ns?*o.dts_ns-static_cast<std::uint64_t>(v2_origin):GST_CLOCK_TIME_NONE;
            if(o.duration_ns && *o.duration_ns>0 && *o.duration_ns<=static_cast<std::uint64_t>(std::numeric_limits<std::int64_t>::max()))
                GST_BUFFER_DURATION(buffer)=*o.duration_ns;
        } else {
        GST_BUFFER_PTS(buffer) = static_cast<GstClockTime>(std::max<std::int64_t>(0, packet.pts - first_pts));
        GST_BUFFER_DTS(buffer) = packet.dts >= first_pts
                                     ? static_cast<GstClockTime>(packet.dts - first_pts)
                                     : GST_CLOCK_TIME_NONE;
        }
        if (!packet.is_key_frame) GST_BUFFER_FLAG_SET(buffer, GST_BUFFER_FLAG_DELTA_UNIT);
        bool accepted=gst_app_src_push_buffer(GST_APP_SRC(appsrc), buffer)==GST_FLOW_OK;
        // appsrc 수락 뒤 후속 metadata/observer 실패도 수락 사실을 지우지 않는다.
        if(accepted){segment_accepted=true;++accepted_total;}
        if(v2_mode)accepted=detail::AcceptSourceSample(accepted,current_source,
            {packet.observation->ordinal,*packet.observation->pts_ns});
        if (!accepted) {
            if(v2_mode)InputFailureLocked("mux-push");
            return;
        }
        if(v2_mode&&evidence_capture)evidence_capture->Accept(packet);
        if(v2_mode&&evidence_capture_v2)evidence_capture_v2->Accept(packet);
        current_payload_bytes = packet.payload.size() >
                                        std::numeric_limits<std::uint64_t>::max() -
                                            current_payload_bytes
                                    ? std::numeric_limits<std::uint64_t>::max()
                                    : current_payload_bytes + packet.payload.size();
        if (options.report_segment_progress && reservation_active) {
            std::error_code size_error;
            const std::uint64_t on_disk_bytes =
                std::filesystem::file_size(partial_path, size_error);
            if (!size_error && on_disk_bytes > reported_on_disk_bytes) {
                reported_on_disk_bytes = on_disk_bytes;
                try {
                    options.report_segment_progress(channel_id, reported_on_disk_bytes);
                } catch (...) {
                }
            }
        }
        if(v2_mode) {
            const auto& observation=*packet.observation;
            v2_time.Accept(observation);return;
        }
        current.end.utc_ms = utc_ms;
        current.end.pts = packet.pts;
        current.end.time_base_num = 1;
        current.end.time_base_den = 1000000000;
        // appsrc가 수락한 실제 packet만 게시한다. finalize mutex를 조회자가 기다리지 않는다.
        time_snapshot.Publish(channel_id, epoch_id, packet.pts, utc_ms);
    }

    void FinalizeLocked() {
        if (!segment_open) return;
        // 첫 AU를 appsrc에 넘기지 않은 writer에는 확정할 원본·ready가 없다.
        // nonce 파일과 열린 FD가 같은 경우에만 marker/예약을 정리한다.
        if(!segment_accepted){
            if(pipeline)gst_element_set_state(pipeline,GST_STATE_NULL);
            struct stat fd_stat{},path_stat{};
            const bool owned=partial_fd>=0 && ::fstat(partial_fd,&fd_stat)==0 &&
                ::lstat(partial_path.c_str(),&path_stat)==0 && S_ISREG(fd_stat.st_mode) &&
                fd_stat.st_nlink==1 && path_stat.st_nlink==1 &&
                fd_stat.st_dev==path_stat.st_dev && fd_stat.st_ino==path_stat.st_ino;
            std::string error;
            const bool cleaned=owned && RemoveContainedMediaFile(options.storage_root,partial_path,&error,{},true,partial_fd);
            ResetPipelineLocked();
            evidence_capture.reset();evidence_capture_v2.reset();
            if(!ConsumeMuxOutcomeLocked(true) || !cleaned || !ClearCleanupMarkerLocked()){BlockForRecoveryLocked();return;}
            segment_open=false;ReleaseReservationLocked(0);
            return;
        }
        recording::ShutdownPhase finalize_probe(recording::ShutdownStage::WriterFinalize);
        Cost total(*this,4);Cost eos_cost(*this,5);
        if (appsrc != nullptr) gst_app_src_end_of_stream(GST_APP_SRC(appsrc));
        bool eos = false;
        if (pipeline != nullptr) {
            GstBus* bus = gst_element_get_bus(pipeline);
            recording::ShutdownPhase eos_probe(recording::ShutdownStage::WriterEos);
            GstMessage* message = gst_bus_timed_pop_filtered(
                bus, RemainingEosBudget(), static_cast<GstMessageType>(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));
            if(message==nullptr && std::atomic_load(&stop_context)) {
                // Deadline을 넘은 accepted mux 작업은 강제로 flush하지 않는다.
                // 호출자는 DrainHandle의 deadline에서 실패를 받으며 worker/owner는 유지된다.
                operation_failed=true;
                message=gst_bus_timed_pop_filtered(bus,GST_CLOCK_TIME_NONE,
                    static_cast<GstMessageType>(GST_MESSAGE_EOS | GST_MESSAGE_ERROR));
            }
            eos_probe.End();
            eos = message != nullptr && GST_MESSAGE_TYPE(message) == GST_MESSAGE_EOS;
            if (message != nullptr) gst_message_unref(message);
            gst_object_unref(bus);
            gst_element_set_state(pipeline, GST_STATE_NULL);
        }
        eos_cost.End();Cost fsync_cost(*this,6);
        struct stat output_status {};
        struct stat path_status {};
        const bool output_binding_ok = eos && partial_fd >= 0 &&
            ::fsync(partial_fd) == 0 && ::fstat(partial_fd, &output_status) == 0 &&
            ::lstat(partial_path.c_str(), &path_status) == 0 &&
            S_ISREG(output_status.st_mode) && S_ISREG(path_status.st_mode) &&
            output_status.st_nlink == 1 && path_status.st_nlink == 1 &&
            output_status.st_dev == path_status.st_dev &&
            output_status.st_ino == path_status.st_ino;
        ResetPipelineLocked();fsync_cost.End();
        if (!ConsumeMuxOutcomeLocked(true)) {
            TraceRecordingState(channel_id, "mux-storage-return-unconfirmed", "");
            BlockForRecoveryLocked();
            return;
        }
        if (!output_binding_ok) {
            operation_failed=true;BlockForRecoveryLocked();
            return;
        }
        current.size_bytes = static_cast<std::uint64_t>(output_status.st_size);
        if (reservation_active && current_reserved_bytes > 0 &&
            current.size_bytes > current_reserved_bytes) {
            AbortSegmentFileLocked(partial_path, current.size_bytes);
            return;
        }
        if (options.report_segment_progress && reservation_active &&
            current.size_bytes > reported_on_disk_bytes) {
            reported_on_disk_bytes = current.size_bytes;
            try {
                options.report_segment_progress(channel_id, reported_on_disk_bytes);
            } catch (...) {
            }
        }
        {Cost cost(*this,7);current.checksum_sha256 = FileSha256(partial_path);}
        current.lifecycle = RecordingLifecycle::Finalized;
        current.finalized_at_ms = NowMs();
        if(current.checksum_sha256.size()!=64){operation_failed=true;BlockForRecoveryLocked();return;}
        if(v2_mode) {
            current_v2.size_bytes=current.size_bytes;current_v2.checksum_sha256=current.checksum_sha256;
            current_v2.finalized_at_ms=current.finalized_at_ms;v2_time.Finish(&current_v2);
            std::string error;
            if(evidence_capture_v2) {
                current_source.file_evidence_v2=evidence_capture_v2->Finish(partial_path,current_source,current_v2.size_bytes,current_v2.checksum_sha256,&error);
                if(!current_source.file_evidence_v2)std::cerr<<"[recording] file evidence V2 UNKNOWN: "<<error<<'\n';
                evidence_capture_v2.reset();
            }
            if(evidence_capture) {
                Cost cost(*this,8);
                current_source.file_evidence=evidence_capture->FinishRecording(partial_path,current_source,current_v2.size_bytes,current_v2.checksum_sha256,&error,&current_source.file_evidence_v2);
                if(!current_source.file_evidence&&!current_source.file_evidence_v2)std::cerr<<"[recording] file evidence unavailable: "<<error<<'\n';
                evidence_capture.reset();
            }
            if(!ValidateRecordingSegmentV2(current_v2,&error)) {
                InputFailureLocked("final-metadata-invalid");BlockForRecoveryLocked();return;
            }
            FinalizeReadyTicket ready;ready.segment_v2=current_v2;ready.source_binding=current_source;
            ready.partial_relative=partial_path.lexically_relative(options.storage_root);
            ready.final_relative=final_path.lexically_relative(options.storage_root);
            const bool ticket_ok=[&]{Cost cost(*this,9);return WriteFinalizeReadyTicket(options.storage_root,ready,&error);}();
            durable_ready=ticket_ok;
            FinalizeCommitObservation observation;
            const bool committed=ticket_ok && [&]{Cost cost(*this,10);return CommitFinalizeReadyV2(*options.managed_catalog,options.storage_root,ready,&error,&observation);}();
            catalog_applied=observation.catalog_applied;
            if(catalog_applied) { ++finalized_total; ReleaseReservationLocked(current_v2.size_bytes); }
            if(!committed) {
                std::cerr<<"[recording] bound finalize failed: "<<error.substr(0,256)<<'\n';
                BlockForRecoveryLocked();return;
            }
            durable_ready=false;segment_open=false;return;
        }
        // 양수 시간구간이 없는 단일 packet은 ready 작성 전의 미완결 출력이다.
        // ticket 작성을 시도한 이후의 불확실 보존/차단 경계와 구분한다.
        if (!ValidateRecordingSegmentV1(current, nullptr)) {
            AbortSegmentFileLocked(partial_path, current.size_bytes);
            return;
        }
        FinalizeReadyTicket ready{current,partial_path.lexically_relative(options.storage_root),final_path.lexically_relative(options.storage_root),std::nullopt,std::nullopt};
        std::string ready_error;
        durable_ready=WriteFinalizeReadyTicket(options.storage_root,ready,&ready_error);
        if(!durable_ready||
           !PublishFinalizeReady(options.storage_root,ready,&ready_error)){
            BlockForRecoveryLocked();
            return;
        }
        bool finalized = true;
        if (callback) {
            std::string callback_error;
            try {
                finalized = callback(current, final_path.string(), &callback_error);
            } catch (...) {
                finalized = false;
            }
        }
        if (!finalized) {
            BlockForRecoveryLocked();
            return;
        }
        catalog_applied=true;++finalized_total;
        ReleaseReservationLocked(current.size_bytes);
        if (!ClearFinalizeReady(options.storage_root,ready,&ready_error)) {
            BlockForRecoveryLocked();
            return;
        }
        durable_ready=false;
        segment_open = false;
    }

    GstClockTime RemainingEosBudget() const {
        const auto context=std::atomic_load(&stop_context);
        if(!context) return 5 * GST_SECOND;
        const auto remaining=std::chrono::duration_cast<std::chrono::nanoseconds>(context->deadline-StopContext::Clock::now()).count();
        return remaining>0 ? static_cast<GstClockTime>(remaining) : 0;
    }
    void PreserveReservationLocked() {
        if(!reservation_active || reservation_notified) return;
        reservation_notified=true;
        if(options.complete_reservation) {
            try {
                reservation_handed_off=options.complete_reservation(channel_id,
                    {durable_ready ? ReservationDisposition::RetainedForRecovery : ReservationDisposition::RetainedNotRecoverable, current.size_bytes});
                if(reservation_handed_off)reservation_active=false;
            } catch (...) { operation_failed=true; }
        }
    }
    void BlockForRecoveryLocked() {
        operation_failed=true;
        PreserveReservationLocked();
        recovery_pending=true;
        admission_blocked=true;
        segment_open=false;
        std::cerr<<"[recording] finalize failed ready="<<durable_ready<<" catalogApplied="<<catalog_applied<<" reservationRetained="<<(reservation_active||reservation_handed_off)<<"\n";
    }

    bool ClearCleanupMarkerLocked() {
        std::string marker_error;
        const bool ok=RemoveContainedMediaFile(options.storage_root,cleanup_marker_path,&marker_error);
        if(!ok)TraceRecordingState(channel_id,"cleanup-marker-failed",marker_error);
        return ok;
    }

    bool ConsumeMuxOutcomeLocked(bool binding_required) {
#if defined(MEDIA_SERVER_NATIVE_MEMORY)
        auto generation = std::move(mux_generation);
        return generation ? generation->OutputComplete() : !binding_required;
#else
        (void)binding_required;
        return true;
#endif
    }

    void AbortSegmentFileLocked(const std::filesystem::path& path,
                                std::uint64_t observed_bytes) {
        operation_failed=true;
        if (!ConsumeMuxOutcomeLocked(false)) {
            BlockForRecoveryLocked();
            return;
        }
        std::string cleanup_error;
        const bool removed = RemoveContainedMediaFile(
            options.storage_root, path, &cleanup_error);
        admission_blocked = true;
        segment_open = false;
        if (removed) {
            if (ClearCleanupMarkerLocked()) ReleaseReservationLocked(observed_bytes);
            return;
        }
        TraceRecordingState(channel_id,"cleanup-unlink-failed",cleanup_error);
        if (TruncateContainedMediaFile(options.storage_root, path, &cleanup_error)) {
            if (ClearCleanupMarkerLocked()) ReleaseReservationLocked(observed_bytes);
        } else TraceRecordingState(channel_id,"cleanup-truncate-failed",cleanup_error);
    }

    void ReleaseReservationLocked(std::uint64_t actual_segment_bytes) {
        if (!reservation_active || reservation_notified) return;
        reservation_notified=true;
        bool completed=true;
        try {
            if(options.complete_reservation) completed=options.complete_reservation(channel_id,{ReservationDisposition::Release,actual_segment_bytes});
            else if(options.complete_segment) options.complete_segment(channel_id, actual_segment_bytes);
        } catch (...) { completed=false; }
        if(!completed) {
            // Callback의 외부 side effect는 되돌리거나 재시도하지 않는다.
            // 완료 확인 전에는 같은 channel의 다음 예약으로 덮어쓰지 않는다.
            operation_failed=true;recovery_pending=true;admission_blocked=true;return;
        }
        reservation_active=false;
        current_reserved_bytes=0;current_payload_bytes=0;reported_on_disk_bytes=0;
    }

    void ResetPipelineLocked() {
        // 부분 생성 실패의 Element는 아직 Bin에 편입되지 않아 writer가 해제해야 한다.
        for (auto* element : {appsrc, parser, timestamper, normalizer, muxer, sink}) {
            if (element != nullptr && GST_OBJECT_PARENT(element) == nullptr) gst_object_unref(element);
        }
        if (pipeline != nullptr) {
            gst_element_set_state(pipeline, GST_STATE_NULL);
            gst_object_unref(pipeline);
        }
        pipeline = nullptr;
        appsrc = nullptr;
        parser = nullptr;
        timestamper = nullptr;
        normalizer = nullptr;
        muxer = nullptr;
        sink = nullptr;
        if (partial_fd >= 0) {
            ::close(partial_fd);
            partial_fd = -1;
        }
    }
#endif

#if MEDIA_SERVER_USE_GSTREAMER && defined(MEDIA_SERVER_NATIVE_MEMORY)
    detail::MuxGenerationOwner mux_generation;
#endif
    Options options;
    RecordingTimeSnapshotPublisher time_snapshot;
    std::mutex mu;
    bool started{false};
    bool v2_mode{false};
    [[maybe_unused]] bool segment_open{false};
    [[maybe_unused]] bool has_last_pts{false};
    [[maybe_unused]] bool admission_blocked{false};
    [[maybe_unused]] bool recovery_pending{false};
    [[maybe_unused]] bool reservation_active{false};
    [[maybe_unused]] std::uint64_t sequence{0};
    [[maybe_unused]] std::uint64_t epoch_revision{0};
    [[maybe_unused]] std::uint64_t current_reserved_bytes{0};
    [[maybe_unused]] std::uint64_t current_payload_bytes{0};
    [[maybe_unused]] std::uint64_t reported_on_disk_bytes{0};
    [[maybe_unused]] std::int64_t last_pts{0};
    [[maybe_unused]] std::int64_t first_pts{0};
    [[maybe_unused]] std::int64_t segment_start_utc_ms{0};
    std::string channel_id;
    std::string base_epoch_id;
    std::string epoch_id;
    media::TrackInfo video_track;
    media::StreamDescriptor descriptor;
    FinalizedCallback callback;
    RecordingSegmentV1 current;
    std::filesystem::path partial_path;
    std::filesystem::path final_path;
    std::filesystem::path cleanup_marker_path;
#if MEDIA_SERVER_USE_GSTREAMER
    bool input_failed{false},has_v2_progress{false};
    std::int64_t v2_origin{0},v2_segment_progress{0},v2_last_progress{0};
    std::uint64_t last_ordinal{0},generation_order{0};
    std::uint64_t input_discontinuities{0};
    std::string source_generation;
    RecordingOrderReservationV1 current_order;
    RecordingSegmentV2 current_v2;
    RecordingSourceBindingV1 current_source;
    RecordingWriterTimeState v2_time;
    int partial_fd{-1};
    GstElement* pipeline{nullptr};
    GstElement* appsrc{nullptr};
    std::unique_ptr<RecordingFileEvidenceCollector> evidence_capture;
    std::unique_ptr<RecordingFileEvidenceCollectorV2> evidence_capture_v2;
    GstElement* parser{nullptr};
    GstElement* timestamper{nullptr};
    GstElement* normalizer{nullptr};
    GstElement* muxer{nullptr};
    GstElement* sink{nullptr};
#endif
};

GStreamerSegmentWriter::GStreamerSegmentWriter(Options options)
    : impl_(std::make_unique<Impl>(std::move(options))) {}

GStreamerSegmentWriter::~GStreamerSegmentWriter() { Stop(); }

bool GStreamerSegmentWriter::Start(const std::string& channel_id,
                                   const std::string& stream_epoch_id,
                                   const media::StreamDescriptor& descriptor,
                                   FinalizedCallback on_finalized,
                                   std::string* error) {
    return impl_->Start(channel_id, stream_epoch_id, descriptor, std::move(on_finalized), error);
}

void GStreamerSegmentWriter::Push(const media::Packet& packet, std::int64_t observed_utc_ms) {
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Writer);
    impl_->Push(packet, observed_utc_ms);
}

void GStreamerSegmentWriter::Stop() {
    recording::latency::WorkScope holder_work_scope(recording::latency::Work::Writer); impl_->Stop(); }

std::optional<std::uint64_t> GStreamerSegmentWriter::AcceptedPacketCount() const { return impl_->AcceptedPacketCount(); }
void GStreamerSegmentWriter::RequestStop(std::shared_ptr<const StopContext> context) { impl_->RequestStop(std::move(context)); }
PacketResult GStreamerSegmentWriter::PushObserved(const media::Packet& packet,std::int64_t utc_ms) {
    latency::WorkScope scope(latency::Work::Writer);return impl_->PushObserved(packet,utc_ms);
}
PacketResult GStreamerSegmentWriter::PushOwned(const std::shared_ptr<const media::Packet>& owner, std::int64_t utc_ms) {
    latency::WorkScope scope(latency::Work::Writer);
    return impl_->PushObserved(*owner, utc_ms, owner);
}
WriterStopResult GStreamerSegmentWriter::StopObserved() {
    latency::WorkScope scope(latency::Work::Writer);return impl_->StopObserved();
}

std::shared_ptr<const RecordingTimeSnapshot> GStreamerSegmentWriter::TimeSnapshot() const {
    return impl_->TimeSnapshot();
}

}  // namespace recording
