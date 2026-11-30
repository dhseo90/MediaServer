// 파일 요약: compressed video packet을 raw frame으로 변환하는 분석 전용 decoder 구현이다.
// 동작 요약: GStreamer appsrc/appsink pipeline으로 source packet을 디코딩하고 frame callback으로 전달한다.
// 동작 요약: analysis tap이 egress path와 분리된 raw frame 흐름을 갖도록 한다.
#include "analysis/raw_video_decoder.h"
#include "analysis/frame_source_association.h"

#if MEDIA_SERVER_USE_GSTREAMER
#include "gst_frame_lifetime.h"
#include <gst/app/gstappsink.h>
#include <gst/app/gstappsrc.h>
#include "media/gstreamer_packet_payload.h"
#include <gst/gst.h>
#endif

#include <algorithm>
#include <chrono>
#include <atomic>
#include <deque>
#include <iostream>
#include <limits>
#include <mutex>
#include <optional>
#include <cstdio>
#include <new>
#include <string_view>
#include <utility>
#include <thread>

namespace analysis {

namespace {

#if MEDIA_SERVER_USE_GSTREAMER

using namespace decoder_lifetime;

constexpr std::int64_t kDefaultVideoFrameDurationNs = 33333333LL;
constexpr std::int64_t kMaxTimestampMappingDistanceNs = 500000000LL;

std::int64_t AbsDiff(std::int64_t lhs, std::int64_t rhs) {
    return lhs >= rhs ? lhs - rhs : rhs - lhs;
}

GstCaps* BuildCapsFromTrack(const media::TrackInfo& track) {
    if (!track.caps_string.empty()) {
        GstCaps* caps = gst_caps_from_string(track.caps_string.c_str());
        if (caps != nullptr) {
            return caps;
        }
    }

    switch (track.codec) {
        case media::CodecId::H264:
            return gst_caps_from_string("video/x-h264,stream-format=avc,alignment=au");
        case media::CodecId::H265:
            return gst_caps_from_string("video/x-h265,stream-format=hvc1,alignment=au");
        case media::CodecId::VP8:
            return gst_caps_from_string("video/x-vp8");
        case media::CodecId::Unknown:
        case media::CodecId::AAC:
        case media::CodecId::Opus:
        case media::CodecId::PCMU:
        case media::CodecId::PCMALaw:
            return nullptr;
    }
    return nullptr;
}

// h26xparse가 AU 단위 Annex-B로 정규화한 출력만 검사한다.
// 파서가 확인한 파라미터 세트와 첫 독립 picture가 디코더에 함께 도달할 때 참조 체인을 연다.
struct DecoderAccess {
    bool open{};
    bool vps{};
    bool sps{};
    bool pps{};
    bool suppress_rasl{};
};

bool AdmitParsedPicture(DecoderAccess& access, media::CodecId codec,
                        const unsigned char* data, std::size_t size) {
    const bool hevc = codec == media::CodecId::H265;
    if (access.open && !access.suppress_rasl) return true;
    auto next = access;
    bool saw_nal = false, picture = false, independent = false, rasl = false, trailing = false;
    std::size_t i = 0;
    while (i + 3 <= size) {
        if (data[i] || data[i+1] || data[i+2] != 1) { ++i; continue; }
        i += 3;
        if (size-i < (hevc ? 3u : 2u) || (data[i] & 0x80)) { access = {}; return false; }
        saw_nal = true;
        const unsigned type = hevc ? (data[i] >> 1) & 63u : data[i] & 31u;
        const bool vcl = hevc ? type <= 31 : ((type >= 1 && type <= 5) || type == 19 || type == 20 || type == 21);
        if (hevc && !(data[i+1] & 7u)) { access = {}; return false; }
        const bool base_layer = !hevc || (!(data[i] & 1u) && !(data[i+1] & 0xf8u));
        if (!picture && base_layer) {
            next.vps |= hevc && type == 32;
            next.sps |= type == (hevc ? 33u : 7u);
            next.pps |= type == (hevc ? 34u : 8u);
        }
        if (vcl) {
            const bool entry = hevc ? type >= 16 && type <= 21 : type == 5 && (data[i] & 0x60u);
            if (!picture) {
                // AVC first_mb_in_slice=0와 HEVC first_slice_segment_in_pic_flag는 첫 RBSP bit가 1이다.
                independent = base_layer && entry && (data[i+(hevc ? 2 : 1)] & 0x80u) &&
                              next.sps && next.pps && (!hevc || next.vps);
            } else if (!entry || !base_layer) {
                independent = false;
            }
            rasl |= hevc && (type == 8 || type == 9);
            trailing |= hevc && type <= 5;
            picture = true;
        }
        ++i;
    }
    if (!saw_nal) { access = {}; return false; }
    if (picture && next.open && independent) next.suppress_rasl = false;
    if (picture && !next.open) {
        if (!independent) return false;
        next.open = true;
        next.suppress_rasl = hevc;
    }
    if (next.suppress_rasl && rasl) return false;
    if (trailing) next.suppress_rasl = false;
    access = next;
    return true;
}

std::string BuildDecodeLaunch(media::CodecId codec) {
    const std::string appsrc =
        "appsrc name=video_src is-live=true format=time do-timestamp=false block=false max-buffers=16 max-bytes=200000 max-time=200000000 ";
    const std::string queue =
        "! queue max-size-buffers=16 max-size-time=200000000 max-size-bytes=200000 leaky=no ";
    const std::string sink =
        "! videoconvert ! video/x-raw,format=RGB "
        "! appsink name=raw_sink emit-signals=false sync=false max-buffers=2 drop=true";

    switch (codec) {
        case media::CodecId::H264:
            return appsrc + queue + "! h264parse name=access_parser disable-passthrough=true config-interval=-1 ! video/x-h264,stream-format=byte-stream,alignment=au ! avdec_h264 output-corrupt=false discard-corrupted-frames=true " + sink;
        case media::CodecId::H265:
            return appsrc + queue + "! h265parse name=access_parser disable-passthrough=true config-interval=-1 ! video/x-h265,stream-format=byte-stream,alignment=au ! avdec_h265 output-corrupt=false discard-corrupted-frames=true " + sink;
        case media::CodecId::VP8:
            return appsrc + queue + "! vp8dec " + sink;
        case media::CodecId::Unknown:
        case media::CodecId::AAC:
        case media::CodecId::Opus:
        case media::CodecId::PCMU:
        case media::CodecId::PCMALaw:
            return {};
    }
    return {};
}

PixelFormat PixelFormatFromCaps(const GstCaps* caps) {
    if (caps == nullptr || gst_caps_get_size(caps) == 0) {
        return PixelFormat::Unknown;
    }
    const GstStructure* structure = gst_caps_get_structure(caps, 0);
    const char* format = structure != nullptr ? gst_structure_get_string(structure, "format") : nullptr;
    if (format == nullptr) {
        return PixelFormat::Unknown;
    }
    const std::string_view format_text(format);
    if (format_text == "RGB") {
        return PixelFormat::RGB;
    }
    if (format_text == "BGR") {
        return PixelFormat::BGR;
    }
    if (format_text == "I420") {
        return PixelFormat::I420;
    }
    if (format_text == "GRAY8") {
        return PixelFormat::Gray8;
    }
    return PixelFormat::Unknown;
}

// 원래 세대가 종료된 뒤에도 패드가 훅 참조를 보유할 수 있다.
struct ParserGeneration {
    media::CodecId codec;
    DecoderAccess access;
};

class GstRawVideoDecoder final : public RawVideoDecoder {
public:
    GstRawVideoDecoder(Config config, FrameCallback callback)
        : config_(std::move(config)), callback_(std::move(callback)) {}

    ~GstRawVideoDecoder() override {
        Stop();
    }

    bool Start(std::string* error_message) override {
        if (running_.load()) {
            return true;
        }

        if (!CollectRetiredPipelines()) {
            if (error_message) *error_message = "analysis decoder retirement unconfirmed";
            return false;
        }
        retirement_.reset(new (std::nothrow) DecoderRetirement);
        if (!retirement_) {
            if (error_message) *error_message = "failed to reserve analysis decoder retirement";
            return false;
        }
        gst_init(nullptr, nullptr);
        const std::string launch = BuildDecodeLaunch(config_.track.codec);
        if (launch.empty()) {
            if (error_message != nullptr) {
                *error_message = "unsupported analysis decoder codec: " + media::ToString(config_.track.codec);
            }
            return false;
        }

        GError* pipeline_error = nullptr;
        pipeline_ = gst_parse_launch(launch.c_str(), &pipeline_error);
        if (pipeline_ == nullptr || pipeline_error != nullptr) {
            if (error_message != nullptr) {
                *error_message = pipeline_error != nullptr ? pipeline_error->message : "failed to create analysis decoder";
            }
            if (pipeline_error != nullptr) {
                g_error_free(pipeline_error);
            }
            Stop();
            return false;
        }

        appsrc_ = gst_bin_get_by_name(GST_BIN(pipeline_), "video_src");
        appsink_ = gst_bin_get_by_name(GST_BIN(pipeline_), "raw_sink");
        if (appsrc_ == nullptr || appsink_ == nullptr) {
            if (error_message != nullptr) {
                *error_message = "analysis decoder is missing appsrc/appsink";
            }
            Stop();
            return false;
        }

        GstCaps* caps = BuildCapsFromTrack(config_.track);
        if (caps == nullptr) {
            if (error_message != nullptr) {
                *error_message = "failed to build analysis decoder caps";
            }
            Stop();
            return false;
        }
        gst_app_src_set_caps(GST_APP_SRC(appsrc_), caps);
        gst_caps_unref(caps);

        // 새 parser/DPB에 이전 손실 구간의 시각 또는 참조 상태를 재사용하지 않는다.
        vp8_ready_ = false;
        input_base_pts_.reset();
        last_input_dts_.reset();
        last_input_frame_duration_ns_ = kDefaultVideoFrameDurationNs;
        timestamp_history_ = TimestampAssociationHistory{};
        if (config_.track.codec == media::CodecId::H264 || config_.track.codec == media::CodecId::H265) {
            GstElement* parser = gst_bin_get_by_name(GST_BIN(pipeline_), "access_parser");
            GstPad* pad = parser ? gst_element_get_static_pad(parser, "src") : nullptr;
            std::unique_ptr<ParserGeneration> generation(new (std::nothrow) ParserGeneration{config_.track.codec, {}});
            gulong id = 0;
            if (pad && generation) {
                id = gst_pad_add_probe(pad, GST_PAD_PROBE_TYPE_BUFFER, CheckAccess, generation.get(),
                    [](gpointer data) { delete static_cast<ParserGeneration*>(data); });
                if (id) generation.release();
            }
            if (pad) gst_object_unref(pad);
            if (parser) gst_object_unref(parser);
            if (!id) {
                if (error_message) *error_message = "analysis random access probe unavailable";
                Stop();
                return false;
            }
        }
        has_input_ = false;
        output_fault_.store(false);
        running_.store(true);
        if (gst_element_set_state(pipeline_, GST_STATE_PLAYING) == GST_STATE_CHANGE_FAILURE) {
            if (error_message != nullptr) {
                *error_message = "failed to start analysis decoder";
            }
            Stop();
            return false;
        }
        try {
            sink_thread_ = std::thread([this] { PullLoop(); });
        } catch (const std::exception&) {
            Stop();
            if (error_message) *error_message = "failed to start analysis output thread";
            return false;
        }
        return true;
    }

    void Stop() override {
        const bool was_running = running_.exchange(false);
        if (appsrc_ != nullptr && was_running) {
            gst_app_src_end_of_stream(GST_APP_SRC(appsrc_));
        }
        bool null_confirmed = true;
        if (pipeline_ != nullptr) {
            const auto result = gst_element_set_state(pipeline_, GST_STATE_NULL);
            null_confirmed = result != GST_STATE_CHANGE_FAILURE && PipelineIsNull(pipeline_);
        }
        if (sink_thread_.joinable()) {
            sink_thread_.join();
        }
        if (appsrc_ != nullptr) {
            gst_object_unref(appsrc_);
            appsrc_ = nullptr;
        }
        if (appsink_ != nullptr) {
            gst_object_unref(appsink_);
            appsink_ = nullptr;
        }
        if (pipeline_ != nullptr) {
            if (!null_confirmed) std::fputs("[analysis-decoder] pipeline retirement unconfirmed\n", stderr);
            ReleasePipeline(pipeline_, null_confirmed, retirement_);
            pipeline_ = nullptr;
        }
    }

    bool PushPacket(const media::Packet& packet, std::string* error_message) override {
        const auto generation = packet.observation ? packet.observation->generation_order : 0;
        const auto ordinal = packet.observation ? packet.observation->ordinal : 0;
        const bool input_gap = has_input_ &&
            (generation != last_generation_ || (generation && ordinal != last_ordinal_ + 1));
        last_generation_ = generation;
        last_ordinal_ = ordinal;
        if (packet.analysis_video_corrupted) {
            restart_pending_ = true;
            if (error_message) *error_message = "corrupted compressed analysis input";
            return false;
        }
        if (output_fault_.load() || restart_pending_ || input_gap || (packet.analysis_video_discontinuity && has_input_)) {
            Stop();
            if (!Start(error_message)) { restart_pending_ = true; return false; }
            restart_pending_ = false;
            has_input_ = false;
        }
        if (!running_.load() || appsrc_ == nullptr) {
            if (error_message != nullptr) {
                *error_message = "analysis decoder is not running";
            }
            return false;
        }
        if (packet.payload.empty()) {
            return true;
        }
        if (config_.track.codec == media::CodecId::VP8 && !vp8_ready_) {
            const auto& v = packet.payload;
            if (v.size() < 10 || (v[0] & 1u) || v[3] != 0x9d || v[4] != 0x01 || v[5] != 0x2a)
                return false;
            vp8_ready_ = true;
        }
        // 단일 Analysis subscriber worker만 생산한다. SDK 큐가 차면 그 worker에서만
        // 기존 200ms 큐 기한까지 기다리고, 지속 포화는 명시적인 참조 단절로 전환한다.
        auto* src = GST_APP_SRC(appsrc_);
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(200);
        const auto byte_limit_reached = [&] {
            constexpr std::size_t limit = 200000;
            const auto level = gst_app_src_get_current_level_bytes(src);
            // 빈 큐에서 한 AU는 분할하지 않는다. 그 뒤의 입력은 바이트 예산 안에서만 받는다.
            return level != 0 && (packet.payload.size() > limit || level > limit - packet.payload.size());
        };
        while (gst_app_src_get_current_level_buffers(src) >= 16 ||
               byte_limit_reached() ||
               gst_app_src_get_current_level_time(src) >= 200 * GST_MSECOND) {
            if (std::chrono::steady_clock::now() >= deadline) {
                restart_pending_ = true;
                if (error_message) *error_message = "bounded compressed analysis admission expired";
                return false;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
        }
        // 할당·시각 이력 추가·SDK push 중 예외 또는 거절 뒤에는 다음 delta를 이어 붙이지 않는다.
        restart_pending_ = true;
        const media::Packet decoder_packet = NormalizePacketForDecoder(packet);

        GstBuffer* buffer = decoder_packet.payload.shared_owner()
            ? media::NewSharedPacketBuffer(decoder_packet.payload)
            : gst_buffer_new_allocate(nullptr, decoder_packet.payload.size(), nullptr);
        if (buffer == nullptr) {
            if (error_message != nullptr) {
                *error_message = "failed to allocate analysis decoder buffer";
            }
            return false;
        }
        if (!decoder_packet.payload.shared_owner() && gst_buffer_fill(buffer, 0, decoder_packet.payload.data(), decoder_packet.payload.size()) !=
            decoder_packet.payload.size()) {
            gst_buffer_unref(buffer);
            if (error_message) *error_message = "incomplete analysis decoder buffer";
            return false;
        }
        GST_BUFFER_PTS(buffer) =
            decoder_packet.pts >= 0 ? static_cast<GstClockTime>(decoder_packet.pts) : GST_CLOCK_TIME_NONE;
        GST_BUFFER_DTS(buffer) =
            decoder_packet.dts >= 0 ? static_cast<GstClockTime>(decoder_packet.dts) : GST_CLOCK_TIME_NONE;
        if (decoder_packet.is_key_frame) {
            GST_BUFFER_FLAG_UNSET(buffer, GST_BUFFER_FLAG_DELTA_UNIT);
        } else {
            GST_BUFFER_FLAG_SET(buffer, GST_BUFFER_FLAG_DELTA_UNIT);
        }

        const GstFlowReturn flow = gst_app_src_push_buffer(GST_APP_SRC(appsrc_), buffer);
        if (flow != GST_FLOW_OK) {
            if (error_message != nullptr) {
                *error_message = "analysis decoder push failed: " + std::to_string(static_cast<int>(flow));
            }
            return false;
        }
        has_input_ = true;
        restart_pending_ = false;
        return true;
    }

    bool IsRunning() const override {
        return running_.load();
    }

private:
    static GstPadProbeReturn CheckAccess(GstPad*, GstPadProbeInfo* info, gpointer user) {
        auto& generation = *static_cast<ParserGeneration*>(user);
        auto* buffer = GST_PAD_PROBE_INFO_BUFFER(info);
        if (!buffer || GST_BUFFER_FLAG_IS_SET(buffer, GST_BUFFER_FLAG_CORRUPTED)) {
            generation.access = {};
            return GST_PAD_PROBE_DROP;
        }
        if (GST_BUFFER_FLAG_IS_SET(buffer, GST_BUFFER_FLAG_DISCONT)) generation.access = {};
        GstMapInfo map = GST_MAP_INFO_INIT;
        if (!gst_buffer_map(buffer, &map, GST_MAP_READ)) {
            generation.access = {};
            return GST_PAD_PROBE_DROP;
        }
        const bool accepted = AdmitParsedPicture(generation.access, generation.codec, map.data, map.size);
        gst_buffer_unmap(buffer, &map);
        return accepted ? GST_PAD_PROBE_OK : GST_PAD_PROBE_DROP;
    }

    media::Packet NormalizePacketForDecoder(const media::Packet& packet) {
        media::Packet normalized = packet;
        if (packet.pts < 0 && packet.dts < 0) {
            return normalized;
        }

        std::lock_guard lock(timestamp_mu_);
        const std::int64_t source_reference =
            packet.pts >= 0 && packet.dts >= 0 ? std::min(packet.pts, packet.dts)
                                               : (packet.dts >= 0 ? packet.dts : packet.pts);
        if (!input_base_pts_.has_value()) {
            input_base_pts_ = source_reference >= 0 ? source_reference : 0;
        }

        const auto normalize = [this](std::int64_t value) {
            if (value < 0) {
                return std::int64_t{0};
            }
            return std::max<std::int64_t>(0, value - *input_base_pts_);
        };

        normalized.pts = packet.pts >= 0 ? normalize(packet.pts) : normalize(packet.dts);
        normalized.dts = packet.dts >= 0 ? normalize(packet.dts) : normalized.pts;

        if (last_input_dts_.has_value() && normalized.dts > *last_input_dts_) {
            last_input_frame_duration_ns_ = normalized.dts - *last_input_dts_;
        }
        if (last_input_dts_.has_value() && normalized.dts <= *last_input_dts_) {
            const std::int64_t frame_duration =
                last_input_frame_duration_ns_ > 0 ? last_input_frame_duration_ns_ : kDefaultVideoFrameDurationNs;
            const std::int64_t offset = *last_input_dts_ + frame_duration - normalized.dts;
            normalized.pts += offset;
            normalized.dts += offset;
        }
        last_input_dts_ = normalized.dts;

        const std::int64_t source_pts =
            packet.pts >= 0 ? packet.pts : (packet.dts >= 0 ? packet.dts : normalized.pts);
        timestamp_history_.Append(normalized.pts,source_pts,packet);
        return normalized;
    }

    // timestamp_mu_ 아래 숫자 복원과 연관 판정이 같은 입력 이력을 읽는다.
    std::int64_t ResolveSourcePtsLocked(std::int64_t decoder_pts) const {
        const auto& timestamp_mappings_=timestamp_history_.mappings();
        if (timestamp_mappings_.empty()) {
            return decoder_pts;
        }

        std::int64_t best_source_pts = decoder_pts;
        std::int64_t best_diff = std::numeric_limits<std::int64_t>::max();
        for (auto it = timestamp_mappings_.rbegin(); it != timestamp_mappings_.rend(); ++it) {
            const std::int64_t diff = AbsDiff(it->decoder_pts, decoder_pts);
            if (diff >= best_diff) {
                continue;
            }
            best_diff = diff;
            best_source_pts = it->source_pts;
            if (diff == 0) {
                break;
            }
        }
        return best_diff <= kMaxTimestampMappingDistanceNs ? best_source_pts : decoder_pts;
    }

    RawVideoFrame CopySample(GstSample* sample) {
        RawVideoFrame frame;
        frame.source_key = config_.source_key;
        frame.track_id = config_.track.track_id;

        GstCaps* caps = gst_sample_get_caps(sample);
        if (caps != nullptr && gst_caps_get_size(caps) > 0) {
            const GstStructure* structure = gst_caps_get_structure(caps, 0);
            gst_structure_get_int(structure, "width", &frame.width);
            gst_structure_get_int(structure, "height", &frame.height);
            frame.format = PixelFormatFromCaps(caps);
            // 이 pipeline은 decoder → videoconvert이며 crop/scale 요소가 없다.
            frame.decoded_full_source_frame = frame.width > 0 && frame.height > 0;
        }

        GstBuffer* buffer = gst_sample_get_buffer(sample);
        if (buffer != nullptr) {
            const std::int64_t decoder_pts =
                GST_BUFFER_PTS_IS_VALID(buffer) ? static_cast<std::int64_t>(GST_BUFFER_PTS(buffer)) : 0;
            {
                std::lock_guard lock(timestamp_mu_);
                frame.pts = ResolveSourcePtsLocked(decoder_pts);
                const auto raw_pts=GST_BUFFER_PTS(buffer);
                const std::optional<std::int64_t> observed_pts=
                    GST_BUFFER_PTS_IS_VALID(buffer)&&raw_pts<=static_cast<GstClockTime>(std::numeric_limits<std::int64_t>::max())
                    ?std::optional<std::int64_t>(static_cast<std::int64_t>(raw_pts)):std::nullopt;
                frame.source_association=timestamp_history_.Resolve(observed_pts);
                frame.source_duration_ns=timestamp_history_.ResolveDuration(observed_pts);
            }
            SampleMapping mapping(buffer);
            if (const auto* map = mapping.get(); map && map->size) {
                frame.data.assign(map->data, map->data + map->size);
            }
        }

        return frame;
    }

    void ReportFrameError() noexcept {
        if (config_.report_frame_error) {
            try { config_.report_frame_error(); return; }
            catch (...) { /* The error reporter is also a consumer callback. */ }
        }
        std::fputs("[analysis-decoder] failed to deliver raw frame\n", stderr);
    }

    void PullLoop() {
        auto* sink = GST_APP_SINK(appsink_);
        while (running_.load()) {
            std::unique_ptr<GstSample, decltype(&gst_sample_unref)> sample(
                gst_app_sink_try_pull_sample(sink, 200 * GST_MSECOND), gst_sample_unref);
            if (!sample) continue;
            try {
                auto frame = CopySample(sample.get());
                sample.reset();
                if (callback_ && !frame.data.empty()) callback_(std::move(frame));
            } catch (const std::bad_alloc&) {
                // 출력 할당이나 소비자 한 곳이 실패해도 유효한 디코딩 참조 체인은 유지한다.
                ReportFrameError();
            } catch (...) {
                output_fault_.store(true);
                ReportFrameError();
                return;
            }
        }
    }

    std::unique_ptr<DecoderRetirement> retirement_;
    std::atomic<bool> output_fault_{false};
    bool restart_pending_{false};
    bool has_input_{false};
    std::uint64_t last_generation_{};
    std::uint64_t last_ordinal_{};
    bool vp8_ready_{false};
    Config config_;
    FrameCallback callback_;
    std::atomic<bool> running_{false};
    GstElement* pipeline_{nullptr};
    GstElement* appsrc_{nullptr};
    GstElement* appsink_{nullptr};
    std::thread sink_thread_;
    mutable std::mutex timestamp_mu_;
    std::optional<std::int64_t> input_base_pts_;
    std::optional<std::int64_t> last_input_dts_;
    std::int64_t last_input_frame_duration_ns_{kDefaultVideoFrameDurationNs};
    TimestampAssociationHistory timestamp_history_;
};

#else

class StubRawVideoDecoder final : public RawVideoDecoder {
public:
    StubRawVideoDecoder(Config config, FrameCallback callback)
        : config_(std::move(config)), callback_(std::move(callback)) {}

    bool Start(std::string* error_message) override {
        if (error_message != nullptr) {
            *error_message = "analysis raw decoder requires MEDIA_SERVER_USE_GSTREAMER=ON";
        }
        return false;
    }

    void Stop() override {}

    bool PushPacket(const media::Packet& /*packet*/, std::string* error_message) override {
        if (error_message != nullptr) {
            *error_message = "analysis raw decoder is unavailable";
        }
        return false;
    }

    bool IsRunning() const override {
        return false;
    }

private:
    Config config_;
    FrameCallback callback_;
};

#endif

}  // namespace

bool AnalysisDecoderRetirementsComplete() {
#if MEDIA_SERVER_USE_GSTREAMER
    return decoder_lifetime::CollectRetiredPipelines();
#else
    return true;
#endif
}

std::unique_ptr<RawVideoDecoder> CreateRawVideoDecoder(RawVideoDecoder::Config config,
                                                       RawVideoDecoder::FrameCallback callback) {
#if MEDIA_SERVER_USE_GSTREAMER
    return std::make_unique<GstRawVideoDecoder>(std::move(config), std::move(callback));
#else
    return std::make_unique<StubRawVideoDecoder>(std::move(config), std::move(callback));
#endif
}

}  // namespace analysis
