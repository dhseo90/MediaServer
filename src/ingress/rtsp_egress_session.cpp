// 파일 요약: SharedStream packet을 RTSP media appsrc로 전달하는 egress bridge 구현이다.
// 동작 요약: 초기 keyframe/audio packet을 큐에 보관했다가 appsrc 준비 후 밀어 넣는다.
// 동작 요약: GStreamer timestamp와 backpressure 상태를 보정해 RTSP client 재생을 안정화한다.
#include "ingress/rtsp_egress_session.h"

#include <algorithm>
#include <cstdio>
#include <limits>

#if MEDIA_SERVER_USE_GSTREAMER
#include <gst/app/gstappsrc.h>
#include "media/gstreamer_packet_payload.h"
#include <gst/gst.h>
#endif

#include "core/runtime_debug_counters.h"
#include "core/shared_stream.h"

namespace ingress {

namespace {

constexpr std::size_t kMaxPendingPackets = 512;
constexpr std::int64_t kVideoFrameDurationNs = 33333333;
constexpr std::int64_t kDefaultAudioFrameDurationNs = 20000000;
constexpr std::int64_t kSilentAudioFrameDurationNs = 20000000;
constexpr int kSilentAudioRate = 48000;
constexpr int kSilentAudioChannels = 2;
constexpr int kSilentAudioBytesPerSample = 2;
constexpr int kSilentAudioPrimingFrames = 25;
constexpr std::size_t kMaxVideoTimestampMappings = 2048;
constexpr std::int64_t kMaxTimestampMappingDistanceNs = 2000000000LL;

std::int64_t AbsDiff(std::int64_t lhs, std::int64_t rhs) {
    return lhs >= rhs ? lhs - rhs : rhs - lhs;
}

}  // namespace

#if MEDIA_SERVER_USE_GSTREAMER
namespace {

const media::TrackInfo* FindTrack(const media::StreamDescriptor& descriptor, media::MediaKind kind) {
    for (const auto& track : descriptor.tracks) {
        if (track.kind == kind) {
            return &track;
        }
    }
    return nullptr;
}

GstCaps* BuildCapsFromTrack(const media::TrackInfo& track) {
    if (!track.caps_string.empty()) {
        GstCaps* caps = gst_caps_from_string(track.caps_string.c_str());
        if (caps != nullptr) {
            return caps;
        }
    }

    switch (track.kind) {
        case media::MediaKind::Video:
            if (track.codec == media::CodecId::VP8) {
                return gst_caps_from_string("video/x-vp8");
            }
            if (track.codec == media::CodecId::H265) {
                return gst_caps_from_string("video/x-h265,stream-format=hvc1,alignment=au");
            }
            return gst_caps_from_string("video/x-h264,stream-format=avc,alignment=au");
        case media::MediaKind::Audio:
            switch (track.codec) {
                case media::CodecId::AAC:
                    return gst_caps_new_simple("audio/mpeg",
                                               "mpegversion",
                                               G_TYPE_INT,
                                               4,
                                               "stream-format",
                                               G_TYPE_STRING,
                                               "raw",
                                               "rate",
                                               G_TYPE_INT,
                                               track.clock_rate > 0 ? track.clock_rate : 48000,
                                               "channels",
                                               G_TYPE_INT,
                                               track.channels > 0 ? track.channels : 1,
                                               nullptr);
                case media::CodecId::Opus:
                    return gst_caps_new_simple("audio/x-opus",
                                               "channel-mapping-family",
                                               G_TYPE_INT,
                                               0,
                                               "rate",
                                               G_TYPE_INT,
                                               track.clock_rate > 0 ? track.clock_rate : 48000,
                                               "channels",
                                               G_TYPE_INT,
                                               track.channels > 0 ? track.channels : 2,
                                               nullptr);
                case media::CodecId::PCMU:
                    return gst_caps_new_simple("audio/x-mulaw",
                                               "rate",
                                               G_TYPE_INT,
                                               track.clock_rate > 0 ? track.clock_rate : 8000,
                                               "channels",
                                               G_TYPE_INT,
                                               track.channels > 0 ? track.channels : 1,
                                               nullptr);
                case media::CodecId::PCMALaw:
                    return gst_caps_new_simple("audio/x-alaw",
                                               "rate",
                                               G_TYPE_INT,
                                               track.clock_rate > 0 ? track.clock_rate : 8000,
                                               "channels",
                                               G_TYPE_INT,
                                               track.channels > 0 ? track.channels : 1,
                                               nullptr);
                case media::CodecId::Unknown:
                case media::CodecId::VP8:
                case media::CodecId::H264:
                case media::CodecId::H265:
                    return nullptr;
            }
        case media::MediaKind::Data:
            return nullptr;
    }
    return nullptr;
}

core::runtime_debug::RtspAppsrcFlowReturnKind ClassifyAppsrcFlowReturn(GstFlowReturn flow) {
    switch (flow) {
        case GST_FLOW_OK:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::Ok;
        case GST_FLOW_FLUSHING:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::Flushing;
        case GST_FLOW_EOS:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::Eos;
        case GST_FLOW_ERROR:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::Error;
        case GST_FLOW_NOT_LINKED:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::NotLinked;
        case GST_FLOW_NOT_NEGOTIATED:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::NotNegotiated;
        default:
            return core::runtime_debug::RtspAppsrcFlowReturnKind::OtherError;
    }
}

void RecordAppsrcFlowReturn(GstFlowReturn flow, core::runtime_debug::RtspAppsrcFlowPhase phase) {
    core::runtime_debug::RecordRtspAppsrcFlowReturn(
        static_cast<int>(flow),
        phase,
        ClassifyAppsrcFlowReturn(flow));
}

bool PushToAppSrc(GstElement* element,
                  const media::Packet& packet,
                  core::runtime_debug::RtspAppsrcFlowPhase phase) {
    if (element == nullptr || packet.payload.empty()) {
        core::runtime_debug::RecordRtspAppsrcPush(false);
        return false;
    }

    GstBuffer* buffer = packet.payload.shared_owner()
            ? media::NewSharedPacketBuffer(packet.payload)
            : gst_buffer_new_allocate(nullptr, packet.payload.size(), nullptr);
    if (buffer == nullptr) {
        core::runtime_debug::RecordRtspAppsrcPush(false);
        throw core::PacketAdmissionError(core::PacketAdmissionStatus::StorageUnavailable);
    }

    if (!packet.payload.shared_owner() && gst_buffer_fill(buffer, 0, packet.payload.data(), packet.payload.size()) != packet.payload.size()) {
        gst_buffer_unref(buffer);
        core::runtime_debug::RecordRtspAppsrcPush(false);
        throw core::PacketAdmissionError(core::PacketAdmissionStatus::MediaFlowFailed);
    }
    GST_BUFFER_PTS(buffer) = packet.pts >= 0 ? static_cast<GstClockTime>(packet.pts) : GST_CLOCK_TIME_NONE;
    GST_BUFFER_DTS(buffer) = packet.dts >= 0 ? static_cast<GstClockTime>(packet.dts) : GST_CLOCK_TIME_NONE;
    if (!packet.is_key_frame) {
        GST_BUFFER_FLAG_SET(buffer, GST_BUFFER_FLAG_DELTA_UNIT);
    }

    const GstFlowReturn flow = gst_app_src_push_buffer(GST_APP_SRC(element), buffer);
    const bool ok = flow == GST_FLOW_OK;
    core::runtime_debug::RecordRtspAppsrcPush(ok);
    RecordAppsrcFlowReturn(flow, phase);
    if (flow == GST_FLOW_ERROR || flow == GST_FLOW_NOT_NEGOTIATED || flow == GST_FLOW_NOT_SUPPORTED)
        throw core::PacketAdmissionError(core::PacketAdmissionStatus::MediaFlowFailed);
    return ok;
}

bool PushRawSilenceToAppSrc(GstElement* element,
                            std::int64_t pts,
                            core::runtime_debug::RtspAppsrcFlowPhase phase) {
    if (element == nullptr) {
        core::runtime_debug::RecordRtspAppsrcPush(false);
        return false;
    }

    const std::size_t sample_count =
        static_cast<std::size_t>(kSilentAudioRate / 50 * kSilentAudioChannels * kSilentAudioBytesPerSample);
    GstBuffer* buffer = gst_buffer_new_allocate(nullptr, sample_count, nullptr);
    if (buffer == nullptr) {
        core::runtime_debug::RecordRtspAppsrcPush(false);
        throw core::PacketAdmissionError(core::PacketAdmissionStatus::StorageUnavailable);
    }
    gst_buffer_memset(buffer, 0, 0, sample_count);
    GST_BUFFER_PTS(buffer) = static_cast<GstClockTime>(pts);
    GST_BUFFER_DTS(buffer) = static_cast<GstClockTime>(pts);
    GST_BUFFER_DURATION(buffer) = static_cast<GstClockTime>(kSilentAudioFrameDurationNs);
    const GstFlowReturn flow = gst_app_src_push_buffer(GST_APP_SRC(element), buffer);
    const bool ok = flow == GST_FLOW_OK;
    core::runtime_debug::RecordRtspAppsrcPush(ok);
    RecordAppsrcFlowReturn(flow, phase);
    if (flow == GST_FLOW_ERROR || flow == GST_FLOW_NOT_NEGOTIATED || flow == GST_FLOW_NOT_SUPPORTED)
        throw core::PacketAdmissionError(core::PacketAdmissionStatus::MediaFlowFailed);
    return ok;
}

}  // namespace
#endif

#if MEDIA_SERVER_USE_GSTREAMER
RtspEgressSession::RtspEgressSession(GstElement* media_element, VideoCodec video_codec, media::CodecId audio_codec, media::PacketAllocation allocation)
    : video_codec_(video_codec), audio_codec_(audio_codec), pending_packets_(allocation.containers.WithMetrics(allocation.telemetry ? allocation.telemetry->Owner("rtsp-pending-container") : nullptr)), media_element_(media_element) {
    core::runtime_debug::RecordRtspEgressSessionCreated();
    if (media_element_ != nullptr) {
        gst_object_ref(media_element_);
    }
}
#else
RtspEgressSession::RtspEgressSession(void* /*media_element*/, VideoCodec video_codec, media::CodecId audio_codec, media::PacketAllocation allocation)
    : video_codec_(video_codec), audio_codec_(audio_codec), pending_packets_(allocation.containers.WithMetrics(allocation.telemetry ? allocation.telemetry->Owner("rtsp-pending-container") : nullptr)) {
    core::runtime_debug::RecordRtspEgressSessionCreated();
}
#endif

RtspEgressSession::~RtspEgressSession() {
    Stop();
    {
        std::lock_guard lock(pending_mu_);
        core::runtime_debug::RecordRtspPendingQueueSizeAtDestroy(pending_packets_.size());
    }
    core::runtime_debug::RecordRtspEgressSessionDestroyed(session_id_);
}

void RtspEgressSession::QueuePendingPacket(const media::Packet& packet) {
    std::lock_guard lock(pending_mu_);
    if (packet.kind == media::MediaKind::Video && packet.is_key_frame) {
        // RTSP media가 아직 prepare 중일 때 들어온 패킷을 버리지 않는다.
        // video는 최신 keyframe부터 시작하되 audio priming packet은 보존해야 audio track prepare가 완료된다.
        pending_packets_.erase(
            std::remove_if(
                pending_packets_.begin(),
                pending_packets_.end(),
                [](const media::Packet& item) { return item.kind == media::MediaKind::Video; }),
            pending_packets_.end());
    }
    pending_packets_.push_back(packet);
    core::runtime_debug::RecordRtspPendingQueueSize(pending_packets_.size());
    while (pending_packets_.size() > kMaxPendingPackets) {
        pending_packets_.pop_front();
        core::runtime_debug::RecordRtspPendingQueueDrop();
    }
}

void RtspEgressSession::FlushPendingPackets() {
    if (!started_) {
        return;
    }

    media::PacketQueue pending(pending_packets_.get_allocator());
    {
        std::lock_guard lock(pending_mu_);
        pending.swap(pending_packets_);
    }
    if (!pending.empty()) {
        core::runtime_debug::RecordRtspPendingQueueFlushed(pending.size());
        core::runtime_debug::TraceLifecycle("rtsp.pending.flush packets=" + std::to_string(pending.size()));
    }

    // started_ 이후에 다시 HandleSample을 태워 appsrc caps/filter 조건을 동일하게 적용한다.
    for (const auto& packet : pending) {
        HandleSampleLocked(packet);
    }
}

media::Packet RtspEgressSession::NormalizeTimestamps(const media::Packet& packet) {
    media::Packet normalized = packet;
    if (packet.kind == media::MediaKind::Data) {
        return normalized;
    }

    std::lock_guard lock(pending_mu_);
    auto& base_pts = packet.kind == media::MediaKind::Video ? video_base_pts_ : audio_base_pts_;
    const std::int64_t source_reference =
        packet.kind == media::MediaKind::Video && packet.pts >= 0 && packet.dts >= 0
            ? std::min(packet.pts, packet.dts)
            : (packet.pts >= 0 ? packet.pts : packet.dts);
    if (!base_pts.has_value()) {
        // source별 절대 PTS를 RTSP 세션 시작 기준 0부터 흐르는 시간으로 바꾼다.
        base_pts = source_reference >= 0 ? source_reference : 0;
    }

    const auto normalize = [&base_pts](std::int64_t value) {
        if (value < 0) {
            return std::int64_t{0};
        }
        return std::max<std::int64_t>(0, value - *base_pts);
    };

    normalized.pts = packet.pts >= 0 ? normalize(packet.pts) : normalize(packet.dts);
    normalized.dts = packet.dts >= 0 ? normalize(packet.dts) : normalized.pts;

    if (packet.kind == media::MediaKind::Video) {
        if (last_video_dts_.has_value() && normalized.dts > *last_video_dts_) {
            last_video_frame_duration_ns_ = normalized.dts - *last_video_dts_;
        }
        if (last_video_dts_.has_value() && normalized.dts <= *last_video_dts_) {
            // B-frame source는 PTS가 뒤로 갈 수 있으므로 PTS를 강제로 단조 증가시키면 decoder 입력이 깨진다.
            // loop/replay는 decode order 기준 DTS만 보고 전체 timestamp를 앞으로 민다.
            const std::int64_t frame_duration =
                last_video_frame_duration_ns_ > 0 ? last_video_frame_duration_ns_ : kVideoFrameDurationNs;
            const std::int64_t offset = *last_video_dts_ + frame_duration - normalized.dts;
            normalized.pts += offset;
            normalized.dts += offset;
        }
        last_video_dts_ = normalized.dts;
        last_video_pts_ = normalized.pts;
        video_timestamp_mappings_.push_back(TimestampMapping{
            .normalized_pts = normalized.pts,
            .source_pts = packet.pts >= 0 ? packet.pts : (packet.dts >= 0 ? packet.dts : normalized.pts),
        });
        while (video_timestamp_mappings_.size() > kMaxVideoTimestampMappings) {
            video_timestamp_mappings_.pop_front();
        }
    } else if (packet.kind == media::MediaKind::Audio) {
        if (last_audio_pts_.has_value() && normalized.pts > *last_audio_pts_) {
            last_audio_frame_duration_ns_ = normalized.pts - *last_audio_pts_;
        }
        if (last_audio_pts_.has_value() && normalized.pts <= *last_audio_pts_) {
            // 파일 loop 후 audio PTS도 0으로 되감긴다. RTP audio timeline이 뒤로 가면 클라이언트가
            // 이후 audio packet을 버릴 수 있으므로 직전 frame 간격으로 이어 붙인다.
            const std::int64_t frame_duration =
                last_audio_frame_duration_ns_ > 0 ? last_audio_frame_duration_ns_ : kDefaultAudioFrameDurationNs;
            normalized.pts = *last_audio_pts_ + frame_duration;
            if (normalized.dts < normalized.pts) {
                normalized.dts = normalized.pts;
            }
        }
        last_audio_pts_ = normalized.pts;
    }

    return normalized;
}

bool RtspEgressSession::Start(const std::string& session_id,
                              const std::shared_ptr<core::SharedStream>& stream,
                              std::string* error_message) {
    std::lock_guard operation(operation_mu_);
    if (start_attempted_ || stop_recorded_) {
        if (error_message) *error_message = "RTSP bridge already started or stopped";
        return false;
    }
    start_attempted_ = true;
    bool ok = false;
    try {
        ok = stream && StartLocked(session_id, stream, error_message);
    } catch (...) {
        StopLocked();
        if (error_message) { try { *error_message = "RTSP initialization exception"; } catch (...) {} }
        return false;
    }
    if (!ok) StopLocked();
    return ok;
}

bool RtspEgressSession::StartLocked(const std::string& session_id,
                                  const std::shared_ptr<core::SharedStream>& stream,
                                  std::string* error_message) {
    session_id_ = session_id;

#if MEDIA_SERVER_USE_GSTREAMER
    if (media_element_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing media element";
        }
        return false;
    }

    video_appsrc_ = gst_bin_get_by_name_recurse_up(GST_BIN(media_element_), "video_src");
    audio_appsrc_ = gst_bin_get_by_name_recurse_up(GST_BIN(media_element_), "audio_src");
    if (video_appsrc_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing video appsrc";
        }
        return false;
    }

    g_object_set(video_appsrc_, "is-live", TRUE, "format", GST_FORMAT_TIME, "block", FALSE, nullptr);
    if (audio_appsrc_ != nullptr) {
        g_object_set(audio_appsrc_, "is-live", TRUE, "format", GST_FORMAT_TIME, "block", FALSE, nullptr);
    }

    const auto descriptor = stream->descriptor();
    if (!descriptor.has_value()) {
        if (error_message != nullptr) {
            *error_message = "stream descriptor not available";
        }
        return false;
    }

    if (!ConfigureAppSrcCaps(*descriptor, error_message)) {
        return false;
    }
    if (pipeline_attachment_ && !pipeline_attachment_(media_element_, error_message)) {
        return false;
    }
#else
    (void)stream;
    (void)error_message;
#endif

    started_ = true;
    stop_recorded_ = false;
    core::runtime_debug::RecordRtspEgressSessionStarted(session_id_);
#if MEDIA_SERVER_USE_GSTREAMER
    PushSilentAudioPriming();
#endif
    // SessionManager가 source보다 subscriber를 먼저 붙이므로, Start 전 들어온 초기 패킷을 여기서 밀어 넣는다.
    FlushPendingPackets();
    return true;
}

void RtspEgressSession::Stop() {
    std::lock_guard operation(operation_mu_);
    StopLocked();
}

void RtspEgressSession::StopLocked() {
    if (stop_recorded_) return;
    const bool was_started = started_;
    stop_recorded_ = true;
    started_ = false;
    std::size_t pending_size = 0;
    {
        std::lock_guard lock(pending_mu_);
        pending_size = pending_packets_.size();
        pending_packets_.clear();
        video_base_pts_.reset(); audio_base_pts_.reset();
        last_video_pts_.reset(); last_video_dts_.reset();
        last_video_frame_duration_ns_ = 0;
        video_timestamp_mappings_.clear();
        last_audio_pts_.reset(); last_audio_frame_duration_ns_ = 0;
        synthesize_silent_audio_ = false;
    }
#if MEDIA_SERVER_USE_GSTREAMER
    GstFlowReturn flows[2];
    unsigned cleared = 0;
    for (GstElement** slot : {&video_appsrc_, &audio_appsrc_}) {
        if (*slot) {
            auto* element = *slot; *slot = nullptr;
            flows[cleared++] = gst_app_src_end_of_stream(GST_APP_SRC(element));
            gst_object_unref(element);
        }
    }
    if (media_element_) {
        auto* element = media_element_; media_element_ = nullptr;
        gst_object_unref(element);
    }
#endif
    // 할당이 필요한 선택적 진단보다 필수 정리를 먼저 실행한다. 로그 기록 중 메모리가 부족해도
    // 종료한 소유자에 Gst 참조나 대기 큐가 남지 않아야 한다.
    try {
        if (was_started) core::runtime_debug::RecordRtspEgressSessionStopped(session_id_);
        core::runtime_debug::RecordRtspPendingQueueSizeAtStop(pending_size);
#if MEDIA_SERVER_USE_GSTREAMER
        for (unsigned i = 0; i < cleared; ++i) {
            core::runtime_debug::RecordAppsrcEosSent();
            RecordAppsrcFlowReturn(flows[i], core::runtime_debug::RtspAppsrcFlowPhase::Stopping);
            core::runtime_debug::RecordAppsrcCleared();
        }
#endif
    } catch (...) {
        // 진단 카운터는 불완전할 수 있다. 증거가 누락됐을 때 호출자가 성공으로
        // 판정해서는 안 된다. 이 시점에 소유권은 이미 반환됐다.
        std::fputs("[gst] RTSP cleanup diagnostic incomplete\n", stderr);
    }
}

void RtspEgressSession::HandleSample(const media::Packet& packet) {
    std::lock_guard operation(operation_mu_);
    HandleSampleLocked(packet);
}

void RtspEgressSession::HandleSampleLocked(const media::Packet& packet) {
    if (!started_) {
        if (stop_recorded_) {
            core::runtime_debug::RecordAppsrcPushAfterStop();
            return; // Rejected callback must not resurrect a terminal pending queue.
        }
        QueuePendingPacket(packet);
        return;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    const media::Packet normalized = NormalizeTimestamps(packet);
    // 요청 route에서 선택된 track만 해당 appsrc로 전달한다. audio track이 없는 source는 video-only로 허용한다.
    switch (packet.kind) {
        case media::MediaKind::Video:
            if (video_track_id_.empty() || normalized.track_id == video_track_id_) {
                (void)PushToAppSrc(video_appsrc_, normalized, core::runtime_debug::RtspAppsrcFlowPhase::Active);
            }
            break;
        case media::MediaKind::Audio:
            if (!audio_track_id_.empty() && normalized.track_id == audio_track_id_) {
                (void)PushToAppSrc(audio_appsrc_, normalized, core::runtime_debug::RtspAppsrcFlowPhase::Active);
            }
            break;
        case media::MediaKind::Data:
            break;
    }
#else
    (void)packet;
#endif
}

void RtspEgressSession::SetPipelineAttachment(core::MediaPipelineAttachment attachment) {
    std::lock_guard operation(operation_mu_);
    pipeline_attachment_ = std::move(attachment);
}

std::int64_t RtspEgressSession::ResolveOverlaySourcePts(std::int64_t normalized_pts) const {
    std::lock_guard lock(pending_mu_);
    if (video_timestamp_mappings_.empty()) {
        return normalized_pts;
    }

    std::int64_t best_source_pts = normalized_pts;
    std::int64_t best_diff = std::numeric_limits<std::int64_t>::max();
    for (auto it = video_timestamp_mappings_.rbegin(); it != video_timestamp_mappings_.rend(); ++it) {
        const std::int64_t diff = AbsDiff(it->normalized_pts, normalized_pts);
        if (diff >= best_diff) {
            continue;
        }
        best_diff = diff;
        best_source_pts = it->source_pts;
        if (diff == 0) {
            break;
        }
    }
    return best_diff <= kMaxTimestampMappingDistanceNs ? best_source_pts : normalized_pts;
}

#if MEDIA_SERVER_USE_GSTREAMER
bool RtspEgressSession::ConfigureAppSrcCaps(const media::StreamDescriptor& descriptor, std::string* error_message) {
    const media::TrackInfo* video_track = FindTrack(descriptor, media::MediaKind::Video);
    if (video_track == nullptr) {
        if (error_message != nullptr) {
            *error_message = "descriptor does not contain video track";
        }
        return false;
    }
    video_track_id_ = video_track->track_id;

    GstCaps* video_caps = BuildCapsFromTrack(*video_track);
    if (video_caps == nullptr) {
        if (error_message != nullptr) {
            *error_message = "failed to build video caps for RTSP egress";
        }
        return false;
    }
    gst_app_src_set_caps(GST_APP_SRC(video_appsrc_), video_caps);
    gst_caps_unref(video_caps);

    if (audio_appsrc_ != nullptr) {
        const media::TrackInfo* audio_track = FindTrack(descriptor, media::MediaKind::Audio);
        if (audio_track == nullptr) {
            audio_track_id_.clear();
            synthesize_silent_audio_ = true;
            GstCaps* raw_caps = gst_caps_from_string(
                "audio/x-raw,format=S16LE,layout=interleaved,rate=48000,channels=2");
            if (raw_caps == nullptr) {
                if (error_message != nullptr) {
                    *error_message = "failed to build synthetic silent audio caps";
                }
                return false;
            }
            gst_app_src_set_caps(GST_APP_SRC(audio_appsrc_), raw_caps);
            gst_caps_unref(raw_caps);
            return true;
        }
        synthesize_silent_audio_ = false;
        audio_track_id_ = audio_track->track_id;
        GstCaps* audio_caps = BuildCapsFromTrack(*audio_track);
        if (audio_caps != nullptr) {
            gst_app_src_set_caps(GST_APP_SRC(audio_appsrc_), audio_caps);
            gst_caps_unref(audio_caps);
        } else {
            if (error_message != nullptr) {
                *error_message = "failed to build audio caps for RTSP egress";
            }
            return false;
        }
    }
    return true;
}

void RtspEgressSession::PushSilentAudioPriming() {
    if (!synthesize_silent_audio_ || audio_appsrc_ == nullptr) {
        return;
    }

    // RTSP factory launch는 route별 audio payloader를 항상 포함한다. 입력 audio가 없는 video-only source는
    // 짧은 무음 raw audio를 넣어 media prepare가 audio branch에서 멈추지 않게 한다.
    for (int i = 0; i < kSilentAudioPrimingFrames; ++i) {
        (void)PushRawSilenceToAppSrc(audio_appsrc_,
                                     static_cast<std::int64_t>(i) * kSilentAudioFrameDurationNs,
                                     core::runtime_debug::RtspAppsrcFlowPhase::Active);
    }
}
#endif

}  // namespace ingress
