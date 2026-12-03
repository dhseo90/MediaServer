#if MEDIA_SERVER_USE_GSTREAMER
#include "ingress/webrtc_validation_lifetime.h"
#include "ingress/webrtc_transport_shutdown.h"
#endif
// 파일 요약: SharedStream을 WebRTC peer connection으로 송출하는 egress 구현이다.
// 동작 요약: GStreamer webrtcbin pipeline, SDP offer/answer, trickle ICE, RTP appsrc 입력을 관리한다.
// 동작 요약: file/RTSP/URI/WebRTC source를 브라우저 consumer가 받을 수 있게 signaling 상태를 추적한다.
#include "ingress/webrtc_egress_session.h"

#if MEDIA_SERVER_USE_GSTREAMER
#include <gst/app/gstappsrc.h>
#include "media/gstreamer_packet_payload.h"
#include <gst/gst.h>
#include <gst/sdp/sdp.h>
#include <gst/webrtc/webrtc.h>
#endif

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <optional>
#include <sstream>
#include <thread>
#include <utility>

#include "app_config.h"
#include "core/shared_stream.h"
#include "core/scope_exit.h"
#include "ingress/webrtc_gst_utils.h"

namespace ingress {

#if MEDIA_SERVER_USE_GSTREAMER
struct QuarantinedWebRtcCleanup {
    GstElement* pipeline{nullptr};
    GstElement* video_appsrc{nullptr};
    GstElement* audio_appsrc{nullptr};
    GstElement* webrtcbin{nullptr};
    std::unique_ptr<QuarantinedWebRtcCleanup> next;
};

namespace {

std::string BuildLaunch(const media::StreamDescriptor& descriptor);

// 격리 브라우저 검사에서만 libnice의 자동 NIC 열거를 소유 loopback 주소로 제한한다.
bool ConfigureOwnedLoopbackIce(GstElement* webrtcbin) {
    const char* port = std::getenv("MEDIA_SERVER_TEST_LOOPBACK_ICE_PORT");
    if (port == nullptr) return true;
    guint64 parsed = 0;
    const auto& config = app::GetAppConfig();
    if (!g_ascii_string_to_unsigned(port, 10, 1, 65535, &parsed, nullptr) ||
        config.http_listen_address != "127.0.0.1" || config.rtsp_listen_address != "127.0.0.1" ||
        config.webrtc_stun_server != "stun://127.0.0.1:" + std::to_string(parsed) ||
        !config.webrtc_turn_server.empty()) {
        return false;
    }
    if (!g_object_class_find_property(G_OBJECT_GET_CLASS(webrtcbin), "ice-agent")) return false;
    GObject* ice = nullptr;
    g_object_get(webrtcbin, "ice-agent", &ice, nullptr);
    if (!ice) return false;
    gboolean accepted = FALSE;
    if (g_signal_lookup("add-local-ip-address", G_OBJECT_TYPE(ice)) != 0) {
        g_signal_emit_by_name(ice, "add-local-ip-address", "127.0.0.1", &accepted);
    }
    g_object_unref(ice);
    if (accepted) g_object_set_data(G_OBJECT(webrtcbin), "owned-loopback-ice", GINT_TO_POINTER(1));
    return accepted;
}

constexpr std::int64_t kWebRtcVideoFrameDurationNs = 33333333;
constexpr std::int64_t kWebRtcDefaultAudioFrameDurationNs = 20000000;
constexpr std::size_t kMaxVideoTimestampMappings = 8192;
constexpr std::int64_t kMaxTimestampMappingDistanceNs = 2000000000LL;

// SDK의 transfer-full 반환값은 다음 C++ 할당 전에 스택 소유권에 결속한다.
template <auto Release, typename T>
auto OwnSdk(T* value) {
    const auto release = [](T* item) { Release(item); };
    return std::unique_ptr<T, decltype(release)>(value, release);
}

struct SessionCallbackBinding {
    std::weak_ptr<WebRtcEgressSession> session;
    std::uint64_t generation{0};
    GstElement* webrtcbin{nullptr};
};

SessionCallbackBinding* NewSessionCallbackBinding(
    const std::shared_ptr<WebRtcEgressSession>& session,
    GstElement* webrtcbin = nullptr) {
    auto* binding = new SessionCallbackBinding();
    binding->session = session;
    binding->generation = session->CallbackGeneration();
    binding->webrtcbin = webrtcbin != nullptr ? GST_ELEMENT(gst_object_ref(webrtcbin)) : nullptr;
    return binding;
}

void DestroySessionCallbackBinding(gpointer user_data) {
    auto* binding = static_cast<SessionCallbackBinding*>(user_data);
    if (binding == nullptr) {
        return;
    }
    if (binding->webrtcbin != nullptr) {
        gst_object_unref(binding->webrtcbin);
    }
    delete binding;
}

void DestroySessionSignalBinding(gpointer user_data, GClosure* /*closure*/) {
    DestroySessionCallbackBinding(user_data);
}

class ScopedGStreamerCallback final {
public:
    explicit ScopedGStreamerCallback(gpointer user_data) {
        const auto* binding = static_cast<SessionCallbackBinding*>(user_data);
        if (binding == nullptr) {
            return;
        }
        session_ = binding->session.lock();
        if (session_ != nullptr && !session_->TryBeginGStreamerCallback(binding->generation)) {
            session_.reset();
        }
    }

    ~ScopedGStreamerCallback() {
        if (session_ != nullptr) {
            session_->EndGStreamerCallback();
        }
    }

    WebRtcEgressSession* operator->() const { return session_.get(); }
    explicit operator bool() const { return session_ != nullptr; }

private:
    std::shared_ptr<WebRtcEgressSession> session_;
};

#if GST_CHECK_VERSION(1, 28, 0)
// max-bundle의 단일 local offer와 실제 선택 쌍을 결속한다. SDP와 후보 원문은 남기지 않는다.
void ReportOwnedPair(GstWebRTCICETransport* transport, const std::string& offer, bool initial) {
    std::istringstream lines(offer);
    std::string line;
    std::string ufrag;
    while (std::getline(lines, line)) {
        if (line.compare(0, 12, "a=ice-ufrag:") != 0) continue;
        if (line.back() == '\r') line.pop_back();
        const auto value = line.substr(12);
        if (value.empty() || (!ufrag.empty() && ufrag != value)) return;
        ufrag = value;
    }
    if (ufrag.empty()) return;
    auto hash = OwnSdk<g_free>(g_compute_checksum_for_string(G_CHECKSUM_SHA256, ufrag.c_str(), ufrag.size()));
    auto pair = OwnSdk<gst_webrtc_ice_candidate_pair_free>(
        gst_webrtc_ice_transport_get_selected_candidate_pair(transport));
    if (initial && !pair) return;

    const auto valid = [](const GstWebRTCICECandidate* candidate) {
        const auto* stats = candidate ? candidate->stats : nullptr;
        return stats && g_strcmp0(stats->ipaddr, "127.0.0.1") == 0 &&
               g_strcmp0(stats->proto, "udp") == 0 && stats->port > 0 && stats->port <= 65535;
    };
    if (!pair || !valid(pair->local) || !valid(pair->remote)) {
        std::fprintf(stderr, "[webrtc-test-selected-pair] ufrag_sha256=%s invalid\n", hash.get());
        return;
    }
    const auto* selected_ufrag = GST_WEBRTC_ICE_CANDIDATE_STATS_USERNAME_FRAGMENT(pair->local->stats);
    if (selected_ufrag && ufrag != selected_ufrag) {
        std::fprintf(stderr, "[webrtc-test-selected-pair] ufrag_sha256=%s invalid\n", hash.get());
        return;
    }
    std::fprintf(stderr, "[webrtc-test-selected-pair] ufrag_sha256=%s local=127.0.0.1:%u remote=127.0.0.1:%u protocol=udp\n",
                 hash.get(), pair->local->stats->port, pair->remote->stats->port);
}

// 세션 종료와 겹친 재선택은 기존 generation 및 진행 중 콜백 수명 규칙을 따른다.
void OnOwnedPairChanged(GstWebRTCICETransport* transport, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) return;
    const auto offer = session->local_offer();
    if (offer) ReportOwnedPair(transport, *offer, false);
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-test-selected-pair] invalid\n", stderr);
}

// answer 적용 후 첫 sender의 공용 ICE transport를 구독하고 이미 선택된 쌍도 읽는다.
void ObserveOwnedPair(GstElement* peer, const std::shared_ptr<WebRtcEgressSession>& session) {
    GstWebRTCRTPTransceiver* first = nullptr;
    g_signal_emit_by_name(peer, "get-transceiver", 0, &first);
    auto transceiver = OwnSdk<gst_object_unref>(first);
    if (!transceiver) return;
    GObject* sender = nullptr;
    g_object_get(first, "sender", &sender, nullptr);
    auto sender_owner = OwnSdk<g_object_unref>(sender);
    if (!sender) return;
    GObject* dtls = nullptr;
    g_object_get(sender, "transport", &dtls, nullptr);
    auto dtls_owner = OwnSdk<g_object_unref>(dtls);
    if (!dtls) return;
    GstWebRTCICETransport* transport = nullptr;
    g_object_get(dtls, "transport", &transport, nullptr);
    auto transport_owner = OwnSdk<gst_object_unref>(transport);
    if (!transport) return;
    if (!g_object_get_data(G_OBJECT(transport), "owned-pair-observer")) {
        g_signal_connect_data(transport, "on-selected-candidate-pair-change", G_CALLBACK(OnOwnedPairChanged),
                              NewSessionCallbackBinding(session), DestroySessionSignalBinding, GConnectFlags(0));
        g_object_set_data(G_OBJECT(transport), "owned-pair-observer", GINT_TO_POINTER(1));
    }
    const auto offer = session->local_offer();
    if (offer) ReportOwnedPair(transport, *offer, true);
}
#endif

struct BoundedPromiseState {
    std::mutex mu;
    std::condition_variable cv;
    GstPromiseResult result{GST_PROMISE_RESULT_PENDING};
};

struct BoundedPromise {
    GstPromise* promise{nullptr};
    std::shared_ptr<BoundedPromiseState> state;
};

void OnBoundedPromiseChanged(GstPromise* promise, gpointer user_data) {
    const auto* state_owner = static_cast<std::shared_ptr<BoundedPromiseState>*>(user_data);
    if (promise == nullptr || state_owner == nullptr || *state_owner == nullptr) {
        return;
    }
    const GstPromiseResult result = gst_promise_wait(promise);
    {
        std::lock_guard lock((*state_owner)->mu);
        (*state_owner)->result = result;
    }
    (*state_owner)->cv.notify_all();
}

void DestroyBoundedPromiseState(gpointer user_data) {
    delete static_cast<std::shared_ptr<BoundedPromiseState>*>(user_data);
}

BoundedPromise NewBoundedPromise() {
    BoundedPromise bounded;
    bounded.state = std::make_shared<BoundedPromiseState>();
    bounded.promise = gst_promise_new_with_change_func(
        OnBoundedPromiseChanged,
        new std::shared_ptr<BoundedPromiseState>(bounded.state),
        DestroyBoundedPromiseState);
    return bounded;
}

GstPromiseResult WaitForBoundedPromise(
    const BoundedPromise& bounded,
    const std::chrono::milliseconds timeout) {
    if (bounded.promise == nullptr || bounded.state == nullptr) {
        return GST_PROMISE_RESULT_EXPIRED;
    }
    {
        std::unique_lock lock(bounded.state->mu);
        if (bounded.state->cv.wait_for(lock, timeout, [&bounded] {
                return bounded.state->result != GST_PROMISE_RESULT_PENDING;
            })) {
            return bounded.state->result;
        }
    }
    gst_promise_interrupt(bounded.promise);
    std::unique_lock lock(bounded.state->mu);
    (void)bounded.state->cv.wait_for(lock, std::chrono::milliseconds(100), [&bounded] {
        return bounded.state->result != GST_PROMISE_RESULT_PENDING;
    });
    return bounded.state->result == GST_PROMISE_RESULT_PENDING
               ? GST_PROMISE_RESULT_INTERRUPTED
               : bounded.state->result;
}

struct WebRtcCleanupQuarantine {
    std::mutex mu;
    std::unique_ptr<QuarantinedWebRtcCleanup> first;
    std::size_t count{0};
};

WebRtcCleanupQuarantine& CleanupQuarantine() {
    static auto* quarantine = new WebRtcCleanupQuarantine();
    return *quarantine;
}

std::recursive_mutex& WebRtcStartQuarantineMutex() {
    static auto* mutex = new std::recursive_mutex();
    return *mutex;
}

bool HasQuarantinedWebRtcCleanup() {
    auto& quarantine = CleanupQuarantine();
    std::lock_guard lock(quarantine.mu);
    return quarantine.first != nullptr;
}

void QuarantineFailedWebRtcCleanup(std::unique_ptr<QuarantinedWebRtcCleanup> cleanup) {
    std::lock_guard<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex());
    auto& quarantine = CleanupQuarantine();
    std::size_t count = 0;
    {
        std::lock_guard lock(quarantine.mu);
        cleanup->next = std::move(quarantine.first);
        quarantine.first = std::move(cleanup);
        count = ++quarantine.count;
    }
    std::fprintf(stderr, "[webrtc-egress] cleanup quarantined; restart required count=%zu\n", count);
}

std::int64_t AbsDiff(std::int64_t lhs, std::int64_t rhs) {
    return lhs >= rhs ? lhs - rhs : rhs - lhs;
}

std::string BuildWebRtcRawVideoCaps(const char* format = "I420") {
    const auto& config = app::GetAppConfig();
    std::ostringstream caps;
    caps << "video/x-raw,format=" << format << ",width=" << config.webrtc_video_width
         << ",height=" << config.webrtc_video_height
         << ",framerate=" << config.webrtc_video_fps << "/1 ";
    return caps.str();
}

std::string BuildRawVideoQueue() {
    // decode 이후 raw frame queue만 작게/leaky로 두면 지연을 제한하면서 compressed delta frame 손상은 피할 수 있다.
    return "queue name=video_raw_q max-size-buffers=4 max-size-time=200000000 max-size-bytes=0 leaky=downstream ";
}

void SetIntPropertyIfPresent(GstElement* element, const char* property, const int value) {
    if (element == nullptr || property == nullptr ||
        g_object_class_find_property(G_OBJECT_GET_CLASS(element), property) == nullptr) {
        return;
    }
    g_object_set(element, property, value, nullptr);
}

void SetBoolPropertyIfPresent(GstElement* element, const char* property, const gboolean value) {
    if (element == nullptr || property == nullptr ||
        g_object_class_find_property(G_OBJECT_GET_CLASS(element), property) == nullptr) {
        return;
    }
    g_object_set(element, property, value, nullptr);
}

void ConfigureParsedX264Encoder(GstElement* pipeline) {
    if (pipeline == nullptr) {
        return;
    }
    GstElement* encoder = gst_bin_get_by_name_recurse_up(GST_BIN(pipeline), "video_encoder");
    if (encoder == nullptr) {
        return;
    }
    // tune=zerolatency와 함께 lookahead를 꺼서 품질 상향이 추가 지연으로 번지지 않게 한다.
    SetIntPropertyIfPresent(encoder, "rc-lookahead", 0);
    SetIntPropertyIfPresent(encoder, "sync-lookahead", 0);
    SetBoolPropertyIfPresent(encoder, "sliced-threads", TRUE);
    gst_object_unref(encoder);
}

std::optional<media::StreamDescriptor> WaitForSupportedDescriptor(const std::shared_ptr<core::SharedStream>& stream) {
    if (stream == nullptr) {
        return std::nullopt;
    }

    constexpr auto kDescriptorWaitTimeout = std::chrono::seconds(3);
    constexpr auto kDescriptorPollInterval = std::chrono::milliseconds(50);
    const auto deadline = std::chrono::steady_clock::now() + kDescriptorWaitTimeout;
    while (std::chrono::steady_clock::now() < deadline) {
        const auto descriptor = stream->descriptor();
        if (descriptor.has_value() && !BuildLaunch(*descriptor).empty()) {
            return descriptor;
        }
        std::this_thread::sleep_for(kDescriptorPollInterval);
    }

    const auto descriptor = stream->descriptor();
    if (descriptor.has_value() && !BuildLaunch(*descriptor).empty()) {
        return descriptor;
    }
    return std::nullopt;
}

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

std::string BuildVideoInputChain(const media::TrackInfo& track) {
    // WebRTC H264 offer는 브라우저 호환성이 높은 720p/30fps baseline 계열로 정규화한다.
    const std::string overlay_caps = BuildWebRtcRawVideoCaps("RGB");
    const std::string encoder_caps = BuildWebRtcRawVideoCaps("I420");
    const std::string raw_queue = BuildRawVideoQueue();
    const std::string overlay_chain =
        "! videoconvert ! videoscale ! videorate ! " + overlay_caps +
        "! identity name=analysis_overlay silent=true "
        "! videoconvert ! " + encoder_caps;
    switch (track.codec) {
        case media::CodecId::VP8:
            return "appsrc name=video_src is-live=true format=time do-timestamp=false block=false "
                   "! queue name=video_in_q ! vp8dec name=video_decoder ! " +
                   raw_queue + overlay_chain;
        case media::CodecId::H264:
            return "appsrc name=video_src is-live=true format=time do-timestamp=false block=false "
                   "! queue name=video_in_q ! h264parse name=video_input_parse ! avdec_h264 name=video_decoder "
                   "! " +
                   raw_queue + overlay_chain;
        case media::CodecId::H265:
            return "appsrc name=video_src is-live=true format=time do-timestamp=false block=false "
                   "! queue name=video_in_q ! h265parse name=video_input_parse ! avdec_h265 name=video_decoder "
                   "! " +
                   raw_queue + overlay_chain;
        case media::CodecId::Unknown:
        case media::CodecId::AAC:
        case media::CodecId::Opus:
        case media::CodecId::PCMU:
        case media::CodecId::PCMALaw:
            return {};
    }
    return {};
}

std::string BuildAudioInputChain(const media::TrackInfo& track) {
    switch (track.codec) {
        case media::CodecId::AAC:
            return "appsrc name=audio_src is-live=true format=time do-timestamp=false block=false "
                   "! queue ! aacparse ! avdec_aac ! queue ! audioconvert ! audioresample ! audio/x-raw,rate=48000 ";
        case media::CodecId::Opus:
            return "appsrc name=audio_src is-live=true format=time do-timestamp=false block=false "
                   "! queue ! opusparse ";
        case media::CodecId::PCMU:
            return "appsrc name=audio_src is-live=true format=time do-timestamp=false block=false "
                   "! queue ! mulawdec ! queue ! audioconvert ! audioresample ! audio/x-raw,rate=48000 ";
        case media::CodecId::PCMALaw:
            return "appsrc name=audio_src is-live=true format=time do-timestamp=false block=false "
                   "! queue ! alawdec ! queue ! audioconvert ! audioresample ! audio/x-raw,rate=48000 ";
        case media::CodecId::Unknown:
        case media::CodecId::VP8:
        case media::CodecId::H264:
        case media::CodecId::H265:
            return {};
    }
    return {};
}

std::string BuildLaunch(const media::StreamDescriptor& descriptor) {
    const media::TrackInfo* video_track = FindTrack(descriptor, media::MediaKind::Video);
    const media::TrackInfo* audio_track = FindTrack(descriptor, media::MediaKind::Audio);
    if (video_track == nullptr) {
        return {};
    }

    const std::string video_input = BuildVideoInputChain(*video_track);
    const std::string audio_input = audio_track != nullptr ? BuildAudioInputChain(*audio_track) : std::string();
    if (video_input.empty() || (audio_track != nullptr && audio_input.empty())) {
        return {};
    }

    const auto& config = app::GetAppConfig();
    std::ostringstream video_output;
    video_output
        << "! x264enc name=video_encoder tune=zerolatency speed-preset=" << config.webrtc_x264_speed_preset
        << " bitrate=" << config.webrtc_video_bitrate_kbps
        << " key-int-max=" << config.webrtc_video_keyframe_interval
        << " bframes=0 byte-stream=true aud=true "
        << "! video/x-h264,stream-format=byte-stream,alignment=au "
        << "! rtph264pay name=video_pay pt=96 config-interval=1 aggregate-mode=zero-latency ";

    const std::string audio_output =
        audio_track == nullptr
            ? std::string()
            : (audio_track->codec == media::CodecId::Opus
                   ? "! rtpopuspay name=audio_pay pt=111 "
                   : "! opusenc bitrate=64000 "
                     "! rtpopuspay name=audio_pay pt=111 ");
    const std::string audio_branch =
        audio_track == nullptr
            ? std::string()
            : audio_input + audio_output +
                  "! capsfilter name=audio_rtp caps=\"application/x-rtp,media=audio,encoding-name=OPUS,payload=111,clock-rate=48000,encoding-params=(string)2\" ";

    return "( "
           "webrtcbin name=webrtc bundle-policy=max-bundle "
           + video_input +
           video_output.str() +
           "! capsfilter name=video_rtp caps=\"application/x-rtp,media=video,encoding-name=H264,payload=96,clock-rate=90000\" "
           + audio_branch +
           ")";
}

enum class AppSrcPush { Delivered, Inactive, FlowFailure, StorageUnavailable };
AppSrcPush PushToAppSrc(GstElement* element, const media::Packet& packet, GstClockTime duration = GST_CLOCK_TIME_NONE) {
    if (element == nullptr || packet.payload.empty()) {
        return AppSrcPush::Inactive;
    }

    GstBuffer* buffer = packet.payload.shared_owner()
            ? media::NewSharedPacketBuffer(packet.payload)
            : gst_buffer_new_allocate(nullptr, packet.payload.size(), nullptr);
    if (buffer == nullptr) {
        return AppSrcPush::StorageUnavailable;
    }

    if (!packet.payload.shared_owner() && gst_buffer_fill(buffer, 0, packet.payload.data(), packet.payload.size()) != packet.payload.size()) {
        gst_buffer_unref(buffer);
        return AppSrcPush::FlowFailure;
    }
    GST_BUFFER_PTS(buffer) = packet.pts >= 0 ? static_cast<GstClockTime>(packet.pts) : GST_CLOCK_TIME_NONE;
    GST_BUFFER_DTS(buffer) = packet.dts >= 0 ? static_cast<GstClockTime>(packet.dts) : GST_CLOCK_TIME_NONE;
    GST_BUFFER_DURATION(buffer) = duration;
    if (!packet.is_key_frame) {
        GST_BUFFER_FLAG_SET(buffer, GST_BUFFER_FLAG_DELTA_UNIT);
    }

    const auto flow = gst_app_src_push_buffer(GST_APP_SRC(element), buffer);
    if (flow >= GST_FLOW_OK) return AppSrcPush::Delivered;
    if (flow == GST_FLOW_EOS || flow == GST_FLOW_FLUSHING) return AppSrcPush::Inactive;
    return AppSrcPush::FlowFailure;
}

void TrimPendingPackets(media::PacketQueue* packets) {
    if (packets == nullptr) {
        return;
    }

    constexpr std::size_t kMaxPendingPackets = 4096;
    if (packets->size() <= kMaxPendingPackets) {
        return;
    }

    // WebRTC 연결 준비가 늦어질 때 video GOP 중간부터 시작하면 다음 IDR 전까지 회색/깨짐이 발생한다.
    // trimming은 가능하면 최신 keyframe부터 현재까지의 GOP를 통째로 남기는 방식으로 수행한다.
    auto latest_keyframe = packets->end();
    for (auto it = packets->end(); it != packets->begin();) {
        --it;
        if (it->kind == media::MediaKind::Video && it->is_key_frame) {
            latest_keyframe = it;
            break;
        }
    }
    if (latest_keyframe != packets->end() && latest_keyframe != packets->begin()) {
        packets->erase(packets->begin(), latest_keyframe);
    }

    while (packets->size() > kMaxPendingPackets) {
        packets->pop_front();
    }
}

bool IsSamePacketIdentity(const media::Packet& lhs, const media::Packet& rhs) {
    return lhs.kind == rhs.kind &&
           lhs.track_id == rhs.track_id &&
           lhs.pts == rhs.pts &&
           lhs.dts == rhs.dts &&
           lhs.payload.size() == rhs.payload.size() &&
           lhs.payload == rhs.payload;
}

void ApplyRtpPayloadCaps(GstElement* payloader,
                         GstElement* capsfilter,
                         int payload_type,
                         const char* caps_string) {
    if (payload_type < 0) {
        return;
    }

    if (payloader != nullptr) {
        g_object_set(payloader, "pt", payload_type, nullptr);
    }
    if (capsfilter == nullptr || caps_string == nullptr) {
        return;
    }

    GstCaps* caps = gst_caps_from_string(caps_string);
    if (caps == nullptr) {
        return;
    }
    g_object_set(capsfilter, "caps", caps, nullptr);
    gst_caps_unref(caps);
}

gboolean OnBusMessage(GstBus* /*bus*/, GstMessage* message, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) {
        return G_SOURCE_CONTINUE;
    }

    if (GST_MESSAGE_TYPE(message) == GST_MESSAGE_LATENCY) {
        session->RecalculateLatency();
    } else if (GST_MESSAGE_TYPE(message) == GST_MESSAGE_ERROR) {
        GError* err = nullptr;
        gchar* dbg = nullptr;
        gst_message_parse_error(message, &err, &dbg);
        std::cerr << "[webrtc] pipeline error: " << (err != nullptr ? err->message : "unknown") << "\n";
        const bool storage = err && err->domain == GST_RESOURCE_ERROR &&
            err->code == GST_RESOURCE_ERROR_NO_SPACE_LEFT;
        if (err != nullptr) {
            g_error_free(err);
        }
        if (dbg != nullptr) {
            g_free(dbg);
        }
        session->ReportOutputFailure(storage ? core::PacketAdmissionStatus::StorageUnavailable
                                             : core::PacketAdmissionStatus::MediaFlowFailed);
    }

    return G_SOURCE_CONTINUE;
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return G_SOURCE_CONTINUE;
}

GstPadProbeReturn OnRtpProbe(GstPad* pad, GstPadProbeInfo* info, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session || info == nullptr || !(info->type & GST_PAD_PROBE_TYPE_BUFFER)) {
        return GST_PAD_PROBE_OK;
    }

    GstBuffer* buffer = gst_pad_probe_info_get_buffer(info);
    if (buffer == nullptr) {
        return GST_PAD_PROBE_OK;
    }

    const char* kind = "unknown";
    auto parent = OwnSdk<gst_object_unref>(gst_pad_get_parent(pad));
    if (parent != nullptr) {
        auto owner_name = OwnSdk<g_free>(gst_object_get_name(parent.get()));
        const gchar* name = owner_name.get();
        if (name != nullptr) {
            if (g_str_has_prefix(name, "video")) {
                kind = "video";
            } else if (g_str_has_prefix(name, "audio")) {
                kind = "audio";
            }
        }
    }

    session->TraceRtpOut(kind, gst_buffer_get_size(buffer));
    return GST_PAD_PROBE_OK;
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return GST_PAD_PROBE_OK;
}

GstPadProbeReturn OnElementPadProbe(GstPad* pad, GstPadProbeInfo* info, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session || info == nullptr || !(info->type & GST_PAD_PROBE_TYPE_BUFFER)) {
        return GST_PAD_PROBE_OK;
    }

    GstBuffer* buffer = gst_pad_probe_info_get_buffer(info);
    if (buffer == nullptr) {
        return GST_PAD_PROBE_OK;
    }

    std::string label = "unknown";
    auto parent = OwnSdk<gst_object_unref>(gst_pad_get_parent(pad));
    if (parent != nullptr) {
        auto parent_text = OwnSdk<g_free>(gst_object_get_name(parent.get()));
        auto pad_text = OwnSdk<g_free>(gst_object_get_name(GST_OBJECT(pad)));
        const gchar* parent_name = parent_text.get();
        const gchar* pad_name = pad_text.get();
        if (parent_name != nullptr && pad_name != nullptr) {
            label = std::string(parent_name) + ":" + pad_name;
        } else if (parent_name != nullptr) {
            label = parent_name;
        }
    }

    session->TracePadBuffer(label, gst_buffer_get_size(buffer));
    return GST_PAD_PROBE_OK;
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return GST_PAD_PROBE_OK;
}

bool ConfigureSinkPadTransceiver(GstPad* pad,
                                 GstWebRTCRTPTransceiverDirection direction,
                                 GstCaps* codec_preferences,
                                 WebRtcEgressSession* session,
                                 const char* label) {
    if (pad == nullptr) {
        return false;
    }

    GstWebRTCRTPTransceiver* transceiver = nullptr;
    g_object_get(pad, "transceiver", &transceiver, nullptr);
    if (transceiver == nullptr) {
        return false;
    }

    g_object_set(transceiver, "direction", direction, nullptr);
    if (codec_preferences != nullptr) {
        g_object_set(transceiver, "codec-preferences", codec_preferences, nullptr);
    }
    if (session != nullptr) {
        session->TraceTransceiver(label != nullptr ? label : "configured-pad-transceiver", transceiver);
    }
    gst_object_unref(transceiver);
    return true;
}

void TracePadCaps(const char* label, GstPad* pad, const std::string& session_id) {
    const auto& config = app::GetAppConfig();
    if (!config.webrtc_trace || !config.webrtc_trace_verbose || label == nullptr || pad == nullptr) {
        return;
    }

    GstCaps* current_caps = gst_pad_get_current_caps(pad);
    GstCaps* query_caps = gst_pad_query_caps(pad, nullptr);
    gchar* current_caps_text = current_caps != nullptr ? gst_caps_to_string(current_caps) : nullptr;
    gchar* query_caps_text = query_caps != nullptr ? gst_caps_to_string(query_caps) : nullptr;
    std::cerr << "[webrtc-egress] pad caps session=" << session_id
              << " label=" << label
              << " current=" << (current_caps_text != nullptr ? current_caps_text : "<null>")
              << " query=" << (query_caps_text != nullptr ? query_caps_text : "<null>")
              << "\n";
    if (current_caps_text != nullptr) {
        g_free(current_caps_text);
    }
    if (query_caps_text != nullptr) {
        g_free(query_caps_text);
    }
    if (current_caps != nullptr) {
        gst_caps_unref(current_caps);
    }
    if (query_caps != nullptr) {
        gst_caps_unref(query_caps);
    }
}

std::optional<int> ExtractPrimaryPayloadType(const std::string& sdp_text, const char* media_name) {
    std::istringstream input(sdp_text);
    std::string line;
    const std::string prefix = std::string("m=") + (media_name != nullptr ? media_name : "");
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (line.rfind(prefix, 0) != 0) {
            continue;
        }
        std::istringstream media_line(line);
        std::string token;
        media_line >> token;  // m=<media>
        media_line >> token;  // port
        media_line >> token;  // proto
        if (!(media_line >> token)) {
            return std::nullopt;
        }
        try {
            return std::stoi(token);
        } catch (...) {
            return std::nullopt;
        }
    }
    return std::nullopt;
}

std::optional<int> FindPayloadTypeForEncoding(const GstSDPMedia* media, const char* encoding_name) {
    if (media == nullptr || encoding_name == nullptr) {
        return std::nullopt;
    }

    const guint attribute_count = gst_sdp_media_attributes_len(media);
    for (guint index = 0; index < attribute_count; ++index) {
        const GstSDPAttribute* attribute = gst_sdp_media_get_attribute(media, index);
        if (attribute == nullptr || attribute->key == nullptr || attribute->value == nullptr ||
            g_ascii_strcasecmp(attribute->key, "rtpmap") != 0) {
            continue;
        }

        const std::string value = attribute->value;
        const auto space_pos = value.find(' ');
        if (space_pos == std::string::npos) {
            continue;
        }

        std::string codec_name = value.substr(space_pos + 1);
        const auto slash_pos = codec_name.find('/');
        if (slash_pos != std::string::npos) {
            codec_name = codec_name.substr(0, slash_pos);
        }
        if (g_ascii_strcasecmp(codec_name.c_str(), encoding_name) != 0) {
            continue;
        }

        try {
            return std::stoi(value.substr(0, space_pos));
        } catch (...) {
            return std::nullopt;
        }
    }

    return std::nullopt;
}

std::string FindFmtpForPayloadType(const GstSDPMedia* media, int payload_type) {
    if (media == nullptr || payload_type < 0) {
        return {};
    }

    const std::string prefix = std::to_string(payload_type) + " ";
    const guint attribute_count = gst_sdp_media_attributes_len(media);
    for (guint index = 0; index < attribute_count; ++index) {
        const GstSDPAttribute* attribute = gst_sdp_media_get_attribute(media, index);
        if (attribute == nullptr || attribute->key == nullptr || attribute->value == nullptr ||
            g_ascii_strcasecmp(attribute->key, "fmtp") != 0) {
            continue;
        }

        const std::string value = attribute->value;
        if (value.rfind(prefix, 0) == 0) {
            return value.substr(prefix.size());
        }
    }
    return {};
}

std::optional<int> FindPreferredH264PayloadType(const GstSDPMedia* media) {
    if (media == nullptr) {
        return std::nullopt;
    }

    std::optional<int> best_payload_type;
    int best_score = -1;
    const guint attribute_count = gst_sdp_media_attributes_len(media);
    for (guint index = 0; index < attribute_count; ++index) {
        const GstSDPAttribute* attribute = gst_sdp_media_get_attribute(media, index);
        if (attribute == nullptr || attribute->key == nullptr || attribute->value == nullptr ||
            g_ascii_strcasecmp(attribute->key, "rtpmap") != 0) {
            continue;
        }

        const std::string value = attribute->value;
        const auto space_pos = value.find(' ');
        if (space_pos == std::string::npos) {
            continue;
        }

        std::string codec_name = value.substr(space_pos + 1);
        const auto slash_pos = codec_name.find('/');
        if (slash_pos != std::string::npos) {
            codec_name = codec_name.substr(0, slash_pos);
        }
        if (g_ascii_strcasecmp(codec_name.c_str(), "H264") != 0) {
            continue;
        }

        int payload_type = -1;
        try {
            payload_type = std::stoi(value.substr(0, space_pos));
        } catch (...) {
            continue;
        }

        const std::string fmtp = FindFmtpForPayloadType(media, payload_type);
        int score = 0;
        if (fmtp.find("packetization-mode=1") != std::string::npos) {
            score += 4;
        }
        if (fmtp.find("profile-level-id=42e01f") != std::string::npos) {
            score += 3;
        }
        if (fmtp.find("level-asymmetry-allowed=1") != std::string::npos) {
            score += 1;
        }
        if (score > best_score) {
            best_score = score;
            best_payload_type = payload_type;
        }
    }

    return best_payload_type;
}

const char* ToString(GstWebRTCRTPTransceiverDirection direction) {
    switch (direction) {
        case GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_NONE:
            return "none";
        case GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_INACTIVE:
            return "inactive";
        case GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_SENDONLY:
            return "sendonly";
        case GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_RECVONLY:
            return "recvonly";
        case GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_SENDRECV:
            return "sendrecv";
    }
    return "unknown";
}

const char* ToString(GstWebRTCKind kind) {
    switch (kind) {
        case GST_WEBRTC_KIND_AUDIO:
            return "audio";
        case GST_WEBRTC_KIND_VIDEO:
            return "video";
        case GST_WEBRTC_KIND_UNKNOWN:
            return "unknown";
    }
    return "unknown";
}

const char* ToString(GstWebRTCICEConnectionState state) {
    switch (state) {
        case GST_WEBRTC_ICE_CONNECTION_STATE_NEW:
            return "new";
        case GST_WEBRTC_ICE_CONNECTION_STATE_CHECKING:
            return "checking";
        case GST_WEBRTC_ICE_CONNECTION_STATE_CONNECTED:
            return "connected";
        case GST_WEBRTC_ICE_CONNECTION_STATE_COMPLETED:
            return "completed";
        case GST_WEBRTC_ICE_CONNECTION_STATE_FAILED:
            return "failed";
        case GST_WEBRTC_ICE_CONNECTION_STATE_DISCONNECTED:
            return "disconnected";
        case GST_WEBRTC_ICE_CONNECTION_STATE_CLOSED:
            return "closed";
    }
    return "unknown";
}

void OnNewTransceiver(GstElement* /*webrtcbin*/, GstWebRTCRTPTransceiver* transceiver, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session || transceiver == nullptr) {
        return;
    }
    session->TraceTransceiver("on-new-transceiver", transceiver);
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnLocalIceCandidate(GstElement* /*webrtcbin*/,
                         guint sdp_mline_index,
                         gchar* candidate,
                         gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session || candidate == nullptr) {
        return;
    }
    session->HandleLocalIceCandidate(static_cast<std::uint32_t>(sdp_mline_index), candidate);
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnIceConnectionStateNotify(GObject* /*object*/, GParamSpec* /*pspec*/, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) {
        return;
    }
    session->HandleIceConnectionStateChanged();
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnMetadataChannelOpen(GstWebRTCDataChannel* /*channel*/, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) {
        return;
    }
    session->HandleMetadataChannelOpen();
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnMetadataChannelClose(GstWebRTCDataChannel* /*channel*/, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) {
        return;
    }
    session->HandleMetadataChannelClose();
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnMetadataChannelError(GstWebRTCDataChannel* /*channel*/, GError* error, gpointer user_data) try {
    ScopedGStreamerCallback session(user_data);
    if (!session) {
        return;
    }
    session->HandleMetadataChannelError(error != nullptr ? error->message : "unknown data channel error");
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnOfferCreated(GstPromise* promise, gpointer user_data) try {
    auto promise_owner = OwnSdk<gst_promise_unref>(promise);
    auto* binding = static_cast<SessionCallbackBinding*>(user_data);
    ScopedGStreamerCallback session(user_data);
    if (!session || binding == nullptr || binding->webrtcbin == nullptr) {
        return;
    }

    const GstStructure* reply = gst_promise_get_reply(promise);
    GstWebRTCSessionDescription* offer = nullptr;
    if (reply == nullptr || !gst_structure_get(reply, "offer", GST_TYPE_WEBRTC_SESSION_DESCRIPTION, &offer, nullptr)) {
        session->HandleOfferCreated("", "failed to create local WebRTC offer");
        return;
    }

    auto original = OwnSdk<gst_webrtc_session_description_free>(offer);
    GstWebRTCSessionDescription* sanitized_offer =
        webrtc_gst::BuildSessionDescriptionWithoutRtcpFeedback(offer);
    auto sanitized = OwnSdk<gst_webrtc_session_description_free>(sanitized_offer);
    if (sanitized_offer == nullptr) {
        session->HandleOfferCreated("", "failed to sanitize local WebRTC offer");
        return;
    }

    GstPromise* local_desc_promise = gst_promise_new();
    g_signal_emit_by_name(binding->webrtcbin, "set-local-description", sanitized_offer, local_desc_promise);
    gst_promise_interrupt(local_desc_promise);
    gst_promise_unref(local_desc_promise);

    gchar* sdp_text = gst_sdp_message_as_text(sanitized_offer->sdp);
    auto text_owner = OwnSdk<g_free>(sdp_text);
    session->HandleOfferCreated(sdp_text != nullptr ? sdp_text : "", "");
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

void OnAnswerCreated(GstPromise* promise, gpointer user_data) try {
    auto promise_owner = OwnSdk<gst_promise_unref>(promise);
    auto* binding = static_cast<SessionCallbackBinding*>(user_data);
    ScopedGStreamerCallback session(user_data);
    if (!session || binding == nullptr || binding->webrtcbin == nullptr) {
        return;
    }

    const GstStructure* reply = gst_promise_get_reply(promise);
    GstWebRTCSessionDescription* answer = nullptr;
    if (reply == nullptr || !gst_structure_get(reply, "answer", GST_TYPE_WEBRTC_SESSION_DESCRIPTION, &answer, nullptr)) {
        session->HandleOfferCreated("", "failed to create local WebRTC answer");
        return;
    }

    auto original = OwnSdk<gst_webrtc_session_description_free>(answer);
    GstWebRTCSessionDescription* sanitized_answer =
        webrtc_gst::BuildSessionDescriptionWithoutRtcpFeedback(answer);
    auto sanitized = OwnSdk<gst_webrtc_session_description_free>(sanitized_answer);
    if (sanitized_answer == nullptr) {
        session->HandleOfferCreated("", "failed to sanitize local WebRTC answer");
        return;
    }

    GstPromise* local_desc_promise = gst_promise_new();
    g_signal_emit_by_name(binding->webrtcbin, "set-local-description", sanitized_answer, local_desc_promise);
    gst_promise_interrupt(local_desc_promise);
    gst_promise_unref(local_desc_promise);

    gchar* sdp_text = gst_sdp_message_as_text(sanitized_answer->sdp);
    auto text_owner = OwnSdk<g_free>(sdp_text);
    session->HandleOfferCreated(sdp_text != nullptr ? sdp_text : "", "");
} catch (const std::bad_alloc&) {
    std::fputs("[webrtc-egress] callback allocation failed\n", stderr);
    return;
}

}  // namespace
#endif

WebRtcEgressSession::WebRtcEgressSession(media::PacketAllocation allocation)
    : allocation_(std::move(allocation)), pending_packets_(allocation_.containers.WithMetrics(allocation_.telemetry ? allocation_.telemetry->Owner("webrtc-pending-container") : nullptr)) {
#if MEDIA_SERVER_USE_GSTREAMER
    // 한 번도 시작하지 않은 세션의 소멸에서도 잠금 초기화용 할당을 하지 않는다.
    (void)WebRtcStartQuarantineMutex();
    (void)CleanupQuarantine();
    cleanup_reserve_ = std::make_unique<QuarantinedWebRtcCleanup>();
#endif
}

WebRtcEgressSession::~WebRtcEgressSession() {
    Stop();
}

#if MEDIA_SERVER_USE_GSTREAMER
bool WebRtcEgressSession::TryBeginGStreamerCallback(std::uint64_t generation) {
    std::lock_guard lock(callback_lifecycle_mu_);
    if (generation != CallbackGeneration() || stopping_gstreamer_callbacks_ ||
        !started_.load(std::memory_order_acquire)) {
        return false;
    }
    ++active_gstreamer_callbacks_;
    return true;
}

void WebRtcEgressSession::EndGStreamerCallback() {
    std::lock_guard lock(callback_lifecycle_mu_);
    if (active_gstreamer_callbacks_ > 0) {
        --active_gstreamer_callbacks_;
    }
    if (active_gstreamer_callbacks_ == 0) {
        callback_lifecycle_cv_.notify_all();
    }
}
#endif

void WebRtcEgressSession::QueuePendingPacket(const media::Packet& packet) {
    std::lock_guard lock(pending_mu_);
    if (packet.kind == media::MediaKind::Video && packet.is_key_frame) {
        // WebRTC 협상/transport link가 끝나기 전에는 최신 keyframe부터 GOP를 다시 모아야 한다.
        // 이전 GOP의 video delta frame만 버리고, 같은 timeline의 audio priming은 유지한다.
        last_video_keyframe_ = packet;
        media::PacketQueue kept_audio(pending_packets_.get_allocator());
        for (const auto& pending : pending_packets_) {
            if (pending.kind == media::MediaKind::Audio) {
                kept_audio.push_back(pending);
            }
        }
        pending_packets_.swap(kept_audio);
    }
    pending_packets_.push_back(packet);
    TrimPendingPackets(&pending_packets_);
}

void WebRtcEgressSession::SetMetadataChannelConfig(WebRtcMetadataChannelConfig config) {
    if (config.label.empty()) {
        config.label = app_config::kDefaultWebRtcVaMetadataChannelLabel;
    }
    if (config.interval_ms < 0) {
        config.interval_ms = app_config::kDefaultWebRtcVaMetadataIntervalMs;
    }
    if (config.max_message_bytes == 0) {
        config.max_message_bytes = app_config::kDefaultWebRtcVaMetadataMaxMessageBytes;
    }
    if (config.max_buffered_bytes == 0) {
        config.max_buffered_bytes = app_config::kDefaultWebRtcVaMetadataMaxBufferedBytes;
    }
    std::lock_guard lock(metadata_mu_);
    metadata_channel_config_ = std::move(config);
    last_metadata_sent_at_ms_ = 0;
    metadata_messages_sent_ = 0;
    metadata_messages_dropped_ = 0;
    metadata_messages_skipped_ = 0;
    metadata_interval_skipped_ = 0;
    metadata_oversized_dropped_ = 0;
    metadata_buffered_dropped_ = 0;
    metadata_send_failures_ = 0;
    metadata_last_buffered_amount_ = 0;
    metadata_max_buffered_amount_ = 0;
    metadata_last_message_bytes_ = 0;
    metadata_max_message_bytes_observed_ = 0;
}

bool WebRtcEgressSession::MetadataChannelReady() const {
    std::lock_guard lock(metadata_mu_);
    return metadata_channel_config_.enabled && metadata_channel_open_
#if MEDIA_SERVER_USE_GSTREAMER
           && metadata_data_channel_ != nullptr
#endif
        ;
}

WebRtcMetadataChannelStats WebRtcEgressSession::MetadataChannelStatsSnapshot() const {
    std::lock_guard lock(metadata_mu_);
    WebRtcMetadataChannelStats stats;
    stats.session_id = session_id_;
    stats.enabled = metadata_channel_config_.enabled;
    stats.open = metadata_channel_open_;
    stats.label = metadata_channel_config_.label;
    stats.interval_ms = metadata_channel_config_.interval_ms;
    stats.max_message_bytes = metadata_channel_config_.max_message_bytes;
    stats.max_buffered_bytes = metadata_channel_config_.max_buffered_bytes;
    stats.sent_count = metadata_messages_sent_;
    stats.dropped_count = metadata_messages_dropped_;
    stats.skipped_count = metadata_messages_skipped_;
    stats.interval_skipped_count = metadata_interval_skipped_;
    stats.oversized_drop_count = metadata_oversized_dropped_;
    stats.buffered_drop_count = metadata_buffered_dropped_;
    stats.send_failure_count = metadata_send_failures_;
    stats.last_buffered_amount = metadata_last_buffered_amount_;
    stats.max_buffered_amount = metadata_max_buffered_amount_;
    stats.last_message_bytes = metadata_last_message_bytes_;
    stats.max_message_bytes_observed = metadata_max_message_bytes_observed_;
    return stats;
}

bool WebRtcEgressSession::PublishAnalysisMetadata(const std::string& message) {
    if (message.empty()) {
        return false;
    }
    const auto now_ms = static_cast<std::int64_t>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::steady_clock::now().time_since_epoch())
            .count());
#if MEDIA_SERVER_USE_GSTREAMER
    GstWebRTCDataChannel* channel = nullptr;
    {
        std::lock_guard lock(metadata_mu_);
        if (!metadata_channel_config_.enabled || metadata_data_channel_ == nullptr || !metadata_channel_open_) {
            ++metadata_messages_skipped_;
            return false;
        }
        metadata_last_message_bytes_ = static_cast<std::uint64_t>(message.size());
        metadata_max_message_bytes_observed_ =
            std::max(metadata_max_message_bytes_observed_, metadata_last_message_bytes_);
        if (metadata_channel_config_.interval_ms > 0 &&
            now_ms - last_metadata_sent_at_ms_ < metadata_channel_config_.interval_ms) {
            ++metadata_messages_dropped_;
            ++metadata_messages_skipped_;
            ++metadata_interval_skipped_;
            return false;
        }
        if (message.size() > metadata_channel_config_.max_message_bytes) {
            ++metadata_messages_dropped_;
            ++metadata_oversized_dropped_;
            if (app::GetAppConfig().webrtc_trace && metadata_messages_dropped_ <= 3) {
                std::cerr << "[webrtc-metadata] drop oversized session=" << session_id_
                          << " bytes=" << message.size()
                          << " max=" << metadata_channel_config_.max_message_bytes << "\n";
            }
            return false;
        }
        guint64 buffered_amount = 0;
        g_object_get(metadata_data_channel_, "buffered-amount", &buffered_amount, nullptr);
        metadata_last_buffered_amount_ = static_cast<std::uint64_t>(buffered_amount);
        metadata_max_buffered_amount_ = std::max(metadata_max_buffered_amount_, metadata_last_buffered_amount_);
        if (buffered_amount > metadata_channel_config_.max_buffered_bytes) {
            ++metadata_messages_dropped_;
            ++metadata_buffered_dropped_;
            if (app::GetAppConfig().webrtc_trace && metadata_buffered_dropped_ <= 3) {
                std::cerr << "[webrtc-metadata] drop buffered session=" << session_id_
                          << " buffered=" << buffered_amount
                          << " max=" << metadata_channel_config_.max_buffered_bytes << "\n";
            }
            return false;
        }
        channel = GST_WEBRTC_DATA_CHANNEL(g_object_ref(metadata_data_channel_));
        last_metadata_sent_at_ms_ = now_ms;
    }

    GError* error = nullptr;
    const gboolean queued = gst_webrtc_data_channel_send_string_full(channel, message.c_str(), &error);
    g_object_unref(channel);
    if (queued == TRUE) {
        std::lock_guard lock(metadata_mu_);
        ++metadata_messages_sent_;
        return true;
    }
    {
        std::lock_guard lock(metadata_mu_);
        ++metadata_send_failures_;
        ++metadata_messages_dropped_;
    }
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-metadata] send failed session=" << session_id_
                  << " error=" << (error != nullptr ? error->message : "unknown") << "\n";
    }
    if (error != nullptr) {
        g_error_free(error);
    }
    return false;
#else
    (void)now_ms;
    return false;
#endif
}

bool WebRtcEgressSession::Start(const std::string& session_id,
                                const std::shared_ptr<core::SharedStream>& stream,
                                std::string* error_message) {
#if MEDIA_SERVER_USE_GSTREAMER
    std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex());
    if (HasQuarantinedWebRtcCleanup()) {
        if (error_message != nullptr) {
            *error_message = "WebRTC cleanup quarantine active; restart required";
        }
        return false;
    }
#endif

    if (started_) {
        if (error_message) *error_message = "WebRTC egress session already started";
        return false;
    }
    // 모든 시작 호출자는 부분 초기화와 예외에서 같은 종료 경로를 사용한다.
    core::ScopeExit rollback([this] { Stop(); });
#if MEDIA_SERVER_USE_GSTREAMER
    {
        std::lock_guard lock(callback_lifecycle_mu_);
        ++callback_generation_;
        stopping_gstreamer_callbacks_ = false;
    }
#endif
    session_id_ = session_id;
    report_consumer_failure_ = stream ? stream->BindConsumerFailure(subscriber_id_.empty() ? session_id_ : subscriber_id_) : nullptr;
    admission_terminal_ = false;
    negotiation_ready_ = false;
    ice_connected_ = false;
    media_output_ready_ = false;

#if MEDIA_SERVER_USE_GSTREAMER
    gst_init(nullptr, nullptr);

    if (GstElementFactory* factory = gst_element_factory_find("nicesrc"); factory != nullptr) {
        gst_object_unref(factory);
    } else {
        if (error_message != nullptr) {
            *error_message = "missing GStreamer WebRTC transport plugin: nicesrc (install libnice / gst-plugins-bad)";
        }
        return false;
    }
    if (GstElementFactory* factory = gst_element_factory_find("nicesink"); factory != nullptr) {
        gst_object_unref(factory);
    } else {
        if (error_message != nullptr) {
            *error_message = "missing GStreamer WebRTC transport plugin: nicesink (install libnice / gst-plugins-bad)";
        }
        return false;
    }

    // SourceWorker가 descriptor를 갱신하는 타이밍과 signaling 시작 타이밍이 다르므로 지원 가능한 descriptor를 기다린다.
    const auto descriptor = WaitForSupportedDescriptor(stream);
    if (!descriptor.has_value()) {
        if (error_message != nullptr) {
            *error_message = "stream descriptor not available or not yet supported";
        }
        return false;
    }

    GError* parse_error = nullptr;
    const std::string launch = BuildLaunch(*descriptor);
    if (launch.empty()) {
        if (error_message != nullptr) {
            *error_message = "unsupported source descriptor for WebRTC egress";
        }
        return false;
    }
    // 실패한 SDK 종료는 재시작 전까지 보관한다. 파이프라인 취득 전에 격리 노드를 준비한다.
    if (!cleanup_reserve_) cleanup_reserve_ = std::make_unique<QuarantinedWebRtcCleanup>();
    auto parsed_pipeline = OwnSdk<gst_object_unref>(gst_parse_launch(launch.c_str(), &parse_error));
    auto error_owner = OwnSdk<g_error_free>(parse_error);
    if (parsed_pipeline == nullptr) {
        if (error_message != nullptr) {
            *error_message = parse_error != nullptr ? parse_error->message : "failed to create WebRTC pipeline";
        }
        return false;
    }

    if (GST_IS_PIPELINE(parsed_pipeline.get())) {
        pipeline_ = parsed_pipeline.release();
    } else {
        pipeline_ = gst_pipeline_new(nullptr);
        if (pipeline_ == nullptr || !gst_bin_add(GST_BIN(pipeline_), parsed_pipeline.get())) {
            if (error_message != nullptr) *error_message = "failed to wrap WebRTC bin in a pipeline";

            return false;
        }
        parsed_pipeline.release();  // gst_bin_add가 floating reference를 인수했다.
    }
    webrtc_gst::ConfigurePipelineClockAndLatency(pipeline_);
    ConfigureParsedX264Encoder(pipeline_);

    g_signal_connect(pipeline_, "deep-element-added", G_CALLBACK(webrtc_gst::OnDeepElementAdded), pipeline_);
    video_appsrc_ = gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_src");
    audio_appsrc_ = gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "audio_src");
    webrtcbin_ = gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "webrtc");
    if(allocation_.validation_vp01)webrtc_validation::Watch(pipeline_,webrtcbin_,0);
    if (video_appsrc_ == nullptr || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing WebRTC pipeline elements";
        }

        return false;
    }

    g_object_set(video_appsrc_, "is-live", TRUE, "format", GST_FORMAT_TIME, "block", FALSE, nullptr);
    if (audio_appsrc_ != nullptr) {
        g_object_set(audio_appsrc_, "is-live", TRUE, "format", GST_FORMAT_TIME, "block", FALSE, nullptr);
    }
    if (!ConfigureOwnedLoopbackIce(webrtcbin_)) {
        if (error_message) *error_message = "unable to bind the owned loopback ICE address";
        return false;
    }
    webrtc_gst::ConfigureIceServers(webrtcbin_);
    const auto self = weak_from_this().lock();
    if (self == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC egress session requires shared ownership";
        }

        return false;
    }
    ice_candidate_handler_id_ = g_signal_connect_data(webrtcbin_,
                                                      "on-ice-candidate",
                                                      G_CALLBACK(OnLocalIceCandidate),
                                                      NewSessionCallbackBinding(self),
                                                      DestroySessionSignalBinding,
                                                      GConnectFlags(0));
    new_transceiver_handler_id_ = g_signal_connect_data(webrtcbin_,
                                                        "on-new-transceiver",
                                                        G_CALLBACK(OnNewTransceiver),
                                                        NewSessionCallbackBinding(self),
                                                        DestroySessionSignalBinding,
                                                        GConnectFlags(0));
    ice_state_handler_id_ = g_signal_connect_data(webrtcbin_,
                                                  "notify::ice-connection-state",
                                                  G_CALLBACK(OnIceConnectionStateNotify),
                                                  NewSessionCallbackBinding(self),
                                                  DestroySessionSignalBinding,
                                                  GConnectFlags(0));
    ConfigureRtcpFeedbackRetention();

    // appsrc caps는 source descriptor 기반으로 고정하고, 이후 SDP 협상에서 payload type만 맞춘다.
    if (!ConfigureAppSrcCaps(*descriptor, error_message)) {

        return false;
    }
    if (pipeline_attachment_ && !pipeline_attachment_(pipeline_, error_message)) {

        return false;
    }

    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] start session=" << session_id_
                  << " video_track=" << video_track_id_
                  << " audio_track=" << audio_track_id_
                  << " video_codec=" << media::ToString(FindTrack(*descriptor, media::MediaKind::Video)->codec)
                  << " audio_codec="
                  << (FindTrack(*descriptor, media::MediaKind::Audio) != nullptr
                          ? media::ToString(FindTrack(*descriptor, media::MediaKind::Audio)->codec)
                          : "none")
                  << "\n";
    }
    transport_pads_linked_ = false;
    remote_video_mline_index_ = -1;
    remote_audio_mline_index_ = -1;

    auto bus = OwnSdk<gst_object_unref>(gst_element_get_bus(pipeline_));
    if (bus != nullptr) {
        bus_watch_id_ = gst_bus_add_watch_full(bus.get(),
                                          G_PRIORITY_DEFAULT,
                                          OnBusMessage,
                                          NewSessionCallbackBinding(self),
                                          DestroySessionCallbackBinding);
    }

    if (gst_element_set_state(pipeline_, GST_STATE_PLAYING) == GST_STATE_CHANGE_FAILURE) {
        if (error_message != nullptr) {
            *error_message = "failed to start WebRTC pipeline";
        }

        return false;
    }

#else
    (void)stream;
    (void)error_message;
#endif

    started_ = true;
    rollback.Release();
    return true;
}

void WebRtcEgressSession::Stop() {
#if MEDIA_SERVER_USE_GSTREAMER
    std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex());
#endif
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
    admission_terminal_.store(true, std::memory_order_release);
    started_.store(false, std::memory_order_release);
    negotiation_ready_ = false;
    ice_connected_ = false;
    media_output_ready_ = false;
    {
        std::lock_guard lock(pending_mu_);
        video_base_pts_.reset();
        audio_base_pts_.reset();
        last_video_pts_.reset();
        last_video_dts_.reset();
        last_video_frame_duration_ns_ = 0;
        video_timestamp_mappings_.clear();
        last_audio_pts_.reset();
        last_audio_frame_duration_ns_ = 0;
        pending_packets_.clear();
        last_video_keyframe_.reset();
    }

#if MEDIA_SERVER_USE_GSTREAMER
    {
        std::unique_lock lock(callback_lifecycle_mu_);
        stopping_gstreamer_callbacks_ = true;
        callback_lifecycle_cv_.wait(lock, [this] { return active_gstreamer_callbacks_ == 0; });
    }
    {std::lock_guard lock(pending_mu_);pending_packets_.clear();last_video_keyframe_.reset();}
    const auto disconnect_handler = [](gpointer instance, unsigned long* handler_id) {
        if (instance != nullptr && handler_id != nullptr && *handler_id != 0) {
            g_signal_handler_disconnect(instance, *handler_id);
            *handler_id = 0;
        }
    };
    if (bus_watch_id_ != 0) {
        g_source_remove(bus_watch_id_);
        bus_watch_id_ = 0;
    }
    if (webrtcbin_ != nullptr) {
        disconnect_handler(webrtcbin_, &ice_candidate_handler_id_);
        disconnect_handler(webrtcbin_, &new_transceiver_handler_id_);
        disconnect_handler(webrtcbin_, &ice_state_handler_id_);
    }
    GstWebRTCDataChannel* metadata_data_channel = nullptr;
    {
        std::lock_guard lock(metadata_mu_);
        metadata_channel_open_ = false;
        metadata_data_channel = metadata_data_channel_;
        metadata_data_channel_ = nullptr;
    }
    if (metadata_data_channel != nullptr) {
        disconnect_handler(metadata_data_channel, &metadata_open_handler_id_);
        disconnect_handler(metadata_data_channel, &metadata_close_handler_id_);
        disconnect_handler(metadata_data_channel, &metadata_error_handler_id_);
        gst_webrtc_data_channel_close(metadata_data_channel);
        g_object_unref(metadata_data_channel);
    }
    // GStreamer 1.28은 TransportReceiveBin이 NULL에 도달할 때까지 nicesrc를 PLAYING으로 잠근다.
    // READY 이후 ICE를 닫기 전에 수신 작업을 중단한다.
    // 이때 피어 연결의 이벤트 루프는 아직 실행 중이어야 한다.
    bool peer_close_complete = true;
    if (pipeline_ != nullptr) {
        peer_close_complete = detail::PreparePeerShutdown(pipeline_);
        if (!peer_close_complete)
            std::fprintf(stderr, "[webrtc-egress] transport stop incomplete; quarantining pipeline cleanup session=%s\n",
                         session_id_.c_str());
    }
    if (peer_close_complete && webrtcbin_ != nullptr) {
        peer_close_complete = detail::StopIceReceiveTasks(webrtcbin_);
        if (!peer_close_complete) std::cerr << "[webrtc-egress] receive task stop incomplete; quarantining pipeline cleanup\n";
    }
    if (peer_close_complete && webrtcbin_ != nullptr) {
        const guint close_signal = g_signal_lookup("close", G_OBJECT_TYPE(webrtcbin_));
        if (close_signal == 0) {
            std::cerr << "[webrtc-egress] close signal unavailable; quarantining pipeline cleanup session="
                      << session_id_ << "\n";
            peer_close_complete = false;
        } else {
            BoundedPromise close_promise;
            try {
                close_promise = NewBoundedPromise();
            } catch (const std::bad_alloc&) {
                // promise 소유자를 만들 수 없으면 아래의 미확정 종료 격리 경로를 쓴다.
            }
            GstPromiseResult close_result = GST_PROMISE_RESULT_EXPIRED;
            if (close_promise.promise != nullptr) {
                g_signal_emit_by_name(webrtcbin_, "close", close_promise.promise);
                close_result = WaitForBoundedPromise(close_promise, std::chrono::seconds(5));
                gst_promise_unref(close_promise.promise);
            }
            if (close_result != GST_PROMISE_RESULT_REPLIED) {
                std::cerr << "[webrtc-egress] close did not complete; quarantining pipeline cleanup session="
                          << session_id_ << " result=" << static_cast<int>(close_result) << "\n";
                peer_close_complete = false;
            }
        }
    }
    if (peer_close_complete && pipeline_ != nullptr) {
        peer_close_complete = detail::SettleElementState(pipeline_, GST_STATE_NULL, 5 * GST_SECOND);
        if (!peer_close_complete)
            std::fprintf(stderr, "[webrtc-egress] pipeline NULL unconfirmed; quarantining pipeline cleanup session=%s\n",
                         session_id_.c_str());
    }
    GstElement* video_appsrc = nullptr;
    GstElement* audio_appsrc = nullptr;
    {
        std::lock_guard lock(media_resource_mu_);
        video_appsrc = video_appsrc_;
        video_appsrc_ = nullptr;
        audio_appsrc = audio_appsrc_;
        audio_appsrc_ = nullptr;
    }
    GstElement* webrtcbin = std::exchange(webrtcbin_, nullptr);
    GstElement* pipeline = std::exchange(pipeline_, nullptr);
    if (peer_close_complete) {
        if (video_appsrc != nullptr) {
            gst_object_unref(video_appsrc);
        }
        if (audio_appsrc != nullptr) {
            gst_object_unref(audio_appsrc);
        }
        if (webrtcbin != nullptr) {
            gst_object_unref(webrtcbin);
        }
        if (pipeline != nullptr) {
            gst_object_unref(pipeline);
        }
    } else {
        auto cleanup = std::move(cleanup_reserve_);
        cleanup->pipeline = pipeline;
        cleanup->video_appsrc = video_appsrc;
        cleanup->audio_appsrc = audio_appsrc;
        cleanup->webrtcbin = webrtcbin;
        QuarantineFailedWebRtcCleanup(std::move(cleanup));
    }
    cleanup_reserve_.reset();
#endif
}

void WebRtcEgressSession::HandleSample(const media::Packet& packet) {
    if (admission_terminal_.load(std::memory_order_acquire)) return;
    if (!started_) {
        QueuePendingPacket(packet);
        return;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    if (!media_output_ready_) {
        // SDP offer/answer와 RTP transport pad link가 끝나기 전에는 appsrc로 바로 밀지 않는다.
        QueuePendingPacket(packet);
        return;
    }
#endif

    if (packet.kind == media::MediaKind::Video && packet.is_key_frame) {
        std::lock_guard lock(pending_mu_);
        last_video_keyframe_ = packet;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    switch (packet.kind) {
        case media::MediaKind::Video:
            if (video_track_id_.empty() || packet.track_id == video_track_id_) {
                const auto normalized = NormalizeTimestamps(packet);
                GstElement* video_appsrc = nullptr;
                {
                    std::lock_guard lock(media_resource_mu_);
                    if (started_.load(std::memory_order_acquire) && video_appsrc_ != nullptr) {
                        video_appsrc = GST_ELEMENT(gst_object_ref(video_appsrc_));
                    }
                }
                if (video_appsrc == nullptr) {
                    return;
                }
                const auto result = PushToAppSrc(video_appsrc,
                                             normalized,
                                             static_cast<GstClockTime>(kWebRtcVideoFrameDurationNs));
                gst_object_unref(video_appsrc);
                if (result == AppSrcPush::StorageUnavailable || result == AppSrcPush::FlowFailure) {
                    ReportOutputFailure(result == AppSrcPush::StorageUnavailable
                            ? core::PacketAdmissionStatus::StorageUnavailable : core::PacketAdmissionStatus::MediaFlowFailed);
                    return;
                }
                const bool ok = result == AppSrcPush::Delivered;
                const auto& config = app::GetAppConfig();
                if (config.webrtc_trace && config.webrtc_trace_verbose && traced_video_samples_ < 8) {
                    ++traced_video_samples_;
                    std::cerr << "[webrtc-egress] video sample session=" << session_id_
                              << " track=" << normalized.track_id
                              << " codec=" << media::ToString(normalized.codec)
                              << " bytes=" << normalized.payload.size()
                              << " pts=" << normalized.pts
                              << " dts=" << normalized.dts
                              << " src_pts=" << packet.pts
                              << " src_dts=" << packet.dts
                              << " key=" << (normalized.is_key_frame ? "yes" : "no")
                              << " push=" << (ok ? "ok" : "fail")
                              << "\n";
                }
            }
            break;
        case media::MediaKind::Audio:
            if (!audio_track_id_.empty() && packet.track_id == audio_track_id_) {
                const auto normalized = NormalizeTimestamps(packet);
                GstElement* audio_appsrc = nullptr;
                {
                    std::lock_guard lock(media_resource_mu_);
                    if (started_.load(std::memory_order_acquire) && audio_appsrc_ != nullptr) {
                        audio_appsrc = GST_ELEMENT(gst_object_ref(audio_appsrc_));
                    }
                }
                if (audio_appsrc == nullptr) {
                    return;
                }
                const auto result = PushToAppSrc(audio_appsrc, normalized);
                gst_object_unref(audio_appsrc);
                if (result == AppSrcPush::StorageUnavailable || result == AppSrcPush::FlowFailure) {
                    ReportOutputFailure(result == AppSrcPush::StorageUnavailable
                            ? core::PacketAdmissionStatus::StorageUnavailable : core::PacketAdmissionStatus::MediaFlowFailed);
                    return;
                }
                const bool ok = result == AppSrcPush::Delivered;
                const auto& config = app::GetAppConfig();
                if (config.webrtc_trace && config.webrtc_trace_verbose && traced_audio_samples_ < 8) {
                    ++traced_audio_samples_;
                    std::cerr << "[webrtc-egress] audio sample session=" << session_id_
                              << " track=" << normalized.track_id
                              << " codec=" << media::ToString(normalized.codec)
                              << " bytes=" << normalized.payload.size()
                              << " pts=" << normalized.pts
                              << " dts=" << normalized.dts
                              << " src_pts=" << packet.pts
                              << " src_dts=" << packet.dts
                              << " push=" << (ok ? "ok" : "fail")
                              << "\n";
                }
            }
            break;
        case media::MediaKind::Data:
            break;
    }
#else
    (void)packet;
#endif
}

void WebRtcEgressSession::SetPipelineAttachment(core::MediaPipelineAttachment attachment) {
    pipeline_attachment_ = std::move(attachment);
}

std::int64_t WebRtcEgressSession::ResolveOverlaySourcePts(std::int64_t normalized_pts) const {
#if MEDIA_SERVER_USE_GSTREAMER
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
#else
    return normalized_pts;
#endif
}

bool WebRtcEgressSession::EnsureTransportPadsLinked(bool answerer_mode, std::string* error_message) {
#if MEDIA_SERVER_USE_GSTREAMER
    if (transport_pads_linked_) {
        return true;
    }
    if (pipeline_ == nullptr || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC pipeline is not initialized";
        }
        return false;
    }

    const bool has_audio = !audio_track_id_.empty();
    if (answerer_mode && (remote_video_mline_index_ < 0 || (has_audio && remote_audio_mline_index_ < 0))) {
        if (error_message != nullptr) {
            *error_message = has_audio ? "remote SDP did not provide video/audio m-line indices"
                                       : "remote SDP did not provide video m-line index";
        }
        return false;
    }

    // GStreamer webrtcbin의 request pad와 RTP branch를 명시적으로 연결해 sendonly media를 만든다.
    auto video_pay = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_pay"));
    auto audio_pay = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "audio_pay"));
    auto video_rtp = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_rtp"));
    auto audio_rtp = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "audio_rtp"));
    auto video_in_q = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_in_q"));
    auto video_input_parse = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_input_parse"));
    auto video_decoder = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_decoder"));
    auto video_encoder = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_encoder"));
    auto video_parse = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_parse"));
    if (video_pay == nullptr || video_rtp == nullptr ||
        (has_audio && (audio_pay == nullptr || audio_rtp == nullptr))) {
        if (error_message != nullptr) {
            *error_message = "missing WebRTC payload elements";
        }
        return false;
    }

    if (answerer_mode) {
        // answerer 모드에서는 브라우저 offer의 payload type/m-line 순서에 맞춰 caps를 덮어쓴다.
        const int answer_video_pt = remote_video_payload_type_ >= 0 ? remote_video_payload_type_ : 96;
        const int answer_audio_pt = remote_audio_payload_type_ >= 0 ? remote_audio_payload_type_ : 111;
        ApplyRtpPayloadCaps(
            video_pay.get(),
            video_rtp.get(),
            answer_video_pt,
            ("application/x-rtp,media=video,encoding-name=H264,payload=(int)" + std::to_string(answer_video_pt) +
             ",clock-rate=(int)90000,packetization-mode=(string)1,profile-level-id=(string)42e01f,"
             "level-asymmetry-allowed=(string)1")
                .c_str());
        if (has_audio) {
            ApplyRtpPayloadCaps(
                audio_pay.get(),
                audio_rtp.get(),
                answer_audio_pt,
                ("application/x-rtp,media=audio,encoding-name=OPUS,payload=(int)" + std::to_string(answer_audio_pt) +
                 ",clock-rate=(int)48000,encoding-params=(string)2")
                    .c_str());
        }
    }

    auto video_pay_sink_pad = OwnSdk<gst_object_unref>(gst_element_get_static_pad(video_pay.get(), "sink"));
    auto video_pay_src_pad = OwnSdk<gst_object_unref>(gst_element_get_static_pad(video_pay.get(), "src"));
    auto audio_pay_sink_pad = OwnSdk<gst_object_unref>(has_audio && audio_pay != nullptr ? gst_element_get_static_pad(audio_pay.get(), "sink") : nullptr);
    auto audio_pay_src_pad = OwnSdk<gst_object_unref>(has_audio && audio_pay != nullptr ? gst_element_get_static_pad(audio_pay.get(), "src") : nullptr);
    auto video_appsrc_src_pad = OwnSdk<gst_object_unref>(video_appsrc_ != nullptr ? gst_element_get_static_pad(video_appsrc_, "src") : nullptr);
    auto video_in_q_src_pad = OwnSdk<gst_object_unref>(video_in_q != nullptr ? gst_element_get_static_pad(video_in_q.get(), "src") : nullptr);
    auto video_input_parse_src_pad = OwnSdk<gst_object_unref>(video_input_parse != nullptr ? gst_element_get_static_pad(video_input_parse.get(), "src") : nullptr);
    auto video_decoder_src_pad = OwnSdk<gst_object_unref>(video_decoder != nullptr ? gst_element_get_static_pad(video_decoder.get(), "src") : nullptr);
    auto video_encoder_sink_pad = OwnSdk<gst_object_unref>(video_encoder != nullptr ? gst_element_get_static_pad(video_encoder.get(), "sink") : nullptr);
    auto video_encoder_src_pad = OwnSdk<gst_object_unref>(video_encoder != nullptr ? gst_element_get_static_pad(video_encoder.get(), "src") : nullptr);
    auto video_parse_src_pad = OwnSdk<gst_object_unref>(video_parse != nullptr ? gst_element_get_static_pad(video_parse.get(), "src") : nullptr);
    auto video_src_pad = OwnSdk<gst_object_unref>(gst_element_get_static_pad(video_rtp.get(), "src"));
    auto audio_src_pad = OwnSdk<gst_object_unref>(has_audio && audio_rtp != nullptr ? gst_element_get_static_pad(audio_rtp.get(), "src") : nullptr);

    const std::string video_pad_name =
        answerer_mode ? "sink_" + std::to_string(remote_video_mline_index_) : "sink_%u";
    const std::string audio_pad_name =
        has_audio ? (answerer_mode ? "sink_" + std::to_string(remote_audio_mline_index_) : "sink_%u") : std::string();

    auto video_sink_pad = OwnSdk<gst_object_unref>(gst_element_request_pad_simple(webrtcbin_, video_pad_name.c_str()));
    auto audio_sink_pad = OwnSdk<gst_object_unref>(has_audio ? gst_element_request_pad_simple(webrtcbin_, audio_pad_name.c_str()) : nullptr);

    auto video_rtp_caps = OwnSdk<gst_caps_unref>(gst_caps_from_string(
        "application/x-rtp,media=video,encoding-name=H264,clock-rate=90000,"
        "packetization-mode=(string)1,profile-level-id=(string)42e01f,level-asymmetry-allowed=(string)1"));
    auto audio_rtp_caps = OwnSdk<gst_caps_unref>(has_audio
                                  ? gst_caps_from_string("application/x-rtp,media=audio,encoding-name=OPUS,clock-rate=48000")
                                  : nullptr);

    const bool configured_video_transceiver =
        ConfigureSinkPadTransceiver(video_sink_pad.get(),
                                    GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_SENDONLY,
                                    video_rtp_caps.get(),
                                    this,
                                    answerer_mode ? "configured-video-answerer-pad-transceiver"
                                                  : "configured-video-offerer-pad-transceiver");
    const bool configured_audio_transceiver =
        !has_audio ||
        ConfigureSinkPadTransceiver(audio_sink_pad.get(),
                                    GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_SENDONLY,
                                    audio_rtp_caps.get(),
                                    this,
                                    answerer_mode ? "configured-audio-answerer-pad-transceiver"
                                                  : "configured-audio-offerer-pad-transceiver");

    GstPadLinkReturn video_link_result = GST_PAD_LINK_REFUSED;
    GstPadLinkReturn audio_link_result = GST_PAD_LINK_REFUSED;
    if (video_src_pad != nullptr && video_sink_pad != nullptr) {
        video_link_result = gst_pad_link(video_src_pad.get(), video_sink_pad.get());
    }
    if (has_audio && audio_src_pad != nullptr && audio_sink_pad != nullptr) {
        audio_link_result = gst_pad_link(audio_src_pad.get(), audio_sink_pad.get());
    }
    const bool linked = video_src_pad != nullptr && video_sink_pad != nullptr &&
                        video_link_result == GST_PAD_LINK_OK &&
                        (!has_audio ||
                         (audio_src_pad != nullptr && audio_sink_pad != nullptr && audio_link_result == GST_PAD_LINK_OK));
    if (linked) {
        TracePadCaps("video_rtp:src", video_src_pad.get(), session_id_);
        TracePadCaps("video_rtp:src-after-caps", video_src_pad.get(), session_id_);
        if (has_audio) {
            TracePadCaps("audio_rtp:src", audio_src_pad.get(), session_id_);
            TracePadCaps("audio_rtp:src-after-caps", audio_src_pad.get(), session_id_);
        }
        const auto& config = app::GetAppConfig();
        if (config.webrtc_trace && config.webrtc_trace_verbose) {
            const auto self = shared_from_this();
            const auto add_buffer_probe = [&](GstPad* pad, GstPadProbeCallback callback) {
                if (pad != nullptr) {
                    gst_pad_add_probe(pad,
                                      GST_PAD_PROBE_TYPE_BUFFER,
                                      callback,
                                      NewSessionCallbackBinding(self),
                                      DestroySessionCallbackBinding);
                }
            };
            if (video_parse_src_pad != nullptr) {
                add_buffer_probe(video_parse_src_pad.get(), OnElementPadProbe);
            }
            if (video_appsrc_src_pad != nullptr) {
                add_buffer_probe(video_appsrc_src_pad.get(), OnElementPadProbe);
            }
            if (video_in_q_src_pad != nullptr) {
                add_buffer_probe(video_in_q_src_pad.get(), OnElementPadProbe);
            }
            if (video_input_parse_src_pad != nullptr) {
                add_buffer_probe(video_input_parse_src_pad.get(), OnElementPadProbe);
            }
            if (video_decoder_src_pad != nullptr) {
                add_buffer_probe(video_decoder_src_pad.get(), OnElementPadProbe);
            }
            if (video_encoder_sink_pad != nullptr) {
                add_buffer_probe(video_encoder_sink_pad.get(), OnElementPadProbe);
            }
            if (video_encoder_src_pad != nullptr) {
                add_buffer_probe(video_encoder_src_pad.get(), OnElementPadProbe);
            }
            add_buffer_probe(video_pay_sink_pad.get(), OnElementPadProbe);
            add_buffer_probe(video_pay_src_pad.get(), OnElementPadProbe);
            add_buffer_probe(video_src_pad.get(), OnRtpProbe);
            if (has_audio) {
                add_buffer_probe(audio_pay_sink_pad.get(), OnElementPadProbe);
                add_buffer_probe(audio_pay_src_pad.get(), OnElementPadProbe);
                add_buffer_probe(audio_src_pad.get(), OnRtpProbe);
            }
        }
    }


    if (!configured_video_transceiver || !configured_audio_transceiver || !linked) {
        if (app::GetAppConfig().webrtc_trace) {
            std::cerr << "[webrtc-egress] link-debug session=" << session_id_
                      << " answerer=" << (answerer_mode ? "yes" : "no")
                      << " video_pad=" << (video_sink_pad != nullptr ? GST_PAD_NAME(video_sink_pad.get()) : "<null>")
                      << " audio_pad=" << (audio_sink_pad != nullptr ? GST_PAD_NAME(audio_sink_pad.get()) : "<null>")
                      << " video_link=" << video_link_result
                      << " audio_link=" << audio_link_result
                      << "\n";
        }
        if (error_message != nullptr) {
            *error_message = !configured_video_transceiver || !configured_audio_transceiver
                                 ? "failed to configure WebRTC sink pad transceivers"
                                 : "failed to link RTP payloaders to webrtcbin";
        }
        return false;
    }

    transport_pads_linked_ = true;
    ConfigureRtcpFeedbackRetention();
    TraceTransceivers(answerer_mode ? "after-answerer-link" : "after-offerer-link");
    return true;
#else
    (void)answerer_mode;
    if (error_message != nullptr) {
        *error_message = "GStreamer WebRTC disabled";
    }
    return false;
#endif
}

bool WebRtcEgressSession::EnsureMetadataDataChannel() {
#if MEDIA_SERVER_USE_GSTREAMER
    WebRtcMetadataChannelConfig config;
    {
        std::lock_guard lock(metadata_mu_);
        config = metadata_channel_config_;
        if (!config.enabled || metadata_data_channel_ != nullptr) {
            return metadata_data_channel_ != nullptr;
        }
    }
    if (webrtcbin_ == nullptr) {
        return false;
    }
    if (g_signal_lookup("create-data-channel", G_OBJECT_TYPE(webrtcbin_)) == 0) {
        if (app::GetAppConfig().webrtc_trace) {
            std::cerr << "[webrtc-metadata] create-data-channel signal unavailable session="
                      << session_id_ << "\n";
        }
        return false;
    }

    const auto self = shared_from_this();
    auto on_open = OwnSdk<DestroySessionCallbackBinding>(NewSessionCallbackBinding(self));
    auto on_close = OwnSdk<DestroySessionCallbackBinding>(NewSessionCallbackBinding(self));
    auto on_error = OwnSdk<DestroySessionCallbackBinding>(NewSessionCallbackBinding(self));
    GstStructure* options =
        gst_structure_new("data-channel-options", "ordered", G_TYPE_BOOLEAN, FALSE, nullptr);
    GstWebRTCDataChannel* channel = nullptr;
    g_signal_emit_by_name(webrtcbin_, "create-data-channel", config.label.c_str(), options, &channel);
    if (options != nullptr) {
        gst_structure_free(options);
    }
    if (channel == nullptr) {
        if (app::GetAppConfig().webrtc_trace) {
            std::cerr << "[webrtc-metadata] failed to create data channel session="
                      << session_id_ << "\n";
        }
        return false;
    }

    metadata_open_handler_id_ = g_signal_connect_data(channel,
                                                      "on-open",
                                                      G_CALLBACK(OnMetadataChannelOpen),
                                                      on_open.release(),
                                                      DestroySessionSignalBinding,
                                                      GConnectFlags(0));
    metadata_close_handler_id_ = g_signal_connect_data(channel,
                                                       "on-close",
                                                       G_CALLBACK(OnMetadataChannelClose),
                                                       on_close.release(),
                                                       DestroySessionSignalBinding,
                                                       GConnectFlags(0));
    metadata_error_handler_id_ = g_signal_connect_data(channel,
                                                       "on-error",
                                                       G_CALLBACK(OnMetadataChannelError),
                                                       on_error.release(),
                                                       DestroySessionSignalBinding,
                                                       GConnectFlags(0));
    g_object_set(channel, "buffered-amount-low-threshold", static_cast<guint64>(config.max_buffered_bytes / 2), nullptr);
    {
        std::lock_guard lock(metadata_mu_);
        if (!metadata_channel_config_.enabled) {
            gst_webrtc_data_channel_close(channel);
            g_object_unref(channel);
            metadata_open_handler_id_ = 0;
            metadata_close_handler_id_ = 0;
            metadata_error_handler_id_ = 0;
            return false;
        }
        metadata_data_channel_ = channel;
        metadata_channel_open_ = false;
    }
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-metadata] created data channel session=" << session_id_
                  << " label=" << config.label
                  << " intervalMs=" << config.interval_ms << "\n";
    }
    return true;
#else
    return false;
#endif
}

bool WebRtcEgressSession::CreateOffer(std::string* sdp_offer, std::string* error_message) {
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
#if MEDIA_SERVER_USE_GSTREAMER
    if (!started_ || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC egress session not started";
        }
        return false;
    }
    {
        std::lock_guard lock(signal_mu_);
        local_offer_.reset();
        negotiation_error_.clear();
    }
    (void)EnsureMetadataDataChannel();
    if (!EnsureTransportPadsLinked(false, error_message)) {
        return false;
    }
    TraceTransceivers("before-create-offer");

    GstPromise* promise = gst_promise_new_with_change_func(
        OnOfferCreated,
        NewSessionCallbackBinding(shared_from_this(), webrtcbin_),
        DestroySessionCallbackBinding);
    g_signal_emit_by_name(webrtcbin_, "create-offer", nullptr, promise);

    std::string generated_offer;
    {
        std::unique_lock lock(signal_mu_);
        const bool ready = signal_cv_.wait_for(lock, std::chrono::seconds(5), [this] {
            return local_offer_.has_value() || !negotiation_error_.empty();
        });
        if (!ready || !local_offer_.has_value()) {
            if (error_message != nullptr) {
                *error_message = negotiation_error_.empty() ? "timed out waiting for WebRTC offer" : negotiation_error_;
            }
            return false;
        }
        generated_offer = *local_offer_;
    }

    if (sdp_offer != nullptr) {
        *sdp_offer = generated_offer;
    }
    TraceSdpSummary("local-offer", generated_offer);
    TraceTransceivers("after-create-offer");
    return true;
#else
    (void)sdp_offer;
    if (error_message != nullptr) {
        *error_message = "GStreamer WebRTC disabled";
    }
    return false;
#endif
}

bool WebRtcEgressSession::CreateAnswer(std::string* sdp_answer, std::string* error_message) {
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
#if MEDIA_SERVER_USE_GSTREAMER
    if (!started_ || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC egress session not started";
        }
        return false;
    }
    {
        std::lock_guard lock(signal_mu_);
        local_offer_.reset();
        negotiation_error_.clear();
    }
    if (!EnsureTransportPadsLinked(true, error_message)) {
        return false;
    }
    TraceTransceivers("before-create-answer");

    GstPromise* promise = gst_promise_new_with_change_func(
        OnAnswerCreated,
        NewSessionCallbackBinding(shared_from_this(), webrtcbin_),
        DestroySessionCallbackBinding);
    g_signal_emit_by_name(webrtcbin_, "create-answer", nullptr, promise);

    std::string generated_answer;
    {
        std::unique_lock lock(signal_mu_);
        const bool ready = signal_cv_.wait_for(lock, std::chrono::seconds(5), [this] {
            return local_offer_.has_value() || !negotiation_error_.empty();
        });
        if (!ready || !local_offer_.has_value()) {
            if (error_message != nullptr) {
                *error_message = negotiation_error_.empty() ? "timed out waiting for WebRTC answer" : negotiation_error_;
            }
            return false;
        }
        generated_answer = *local_offer_;
    }

    if (sdp_answer != nullptr) {
        *sdp_answer = generated_answer;
    }
    ApplyNegotiatedPayloadTypes(generated_answer);
    TraceSdpSummary("local-answer", generated_answer);
    TraceTransceivers("after-create-answer");
    ConfigureRtcpFeedbackRetention();
    MarkNegotiationReady("create-answer");
    return true;
#else
    (void)sdp_answer;
    if (error_message != nullptr) {
        *error_message = "GStreamer WebRTC disabled";
    }
    return false;
#endif
}

bool WebRtcEgressSession::SetRemoteOffer(const std::string& sdp_offer, std::string* error_message) {
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
#if MEDIA_SERVER_USE_GSTREAMER
    if (!started_ || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC egress session not started";
        }
        return false;
    }
    if (sdp_offer.empty()) {
        if (error_message != nullptr) {
            *error_message = "failed to parse remote SDP offer";
        }
        return false;
    }

    GstSDPMessage* sdp = nullptr;
    if (gst_sdp_message_new(&sdp) != GST_SDP_OK) {
        if (error_message != nullptr) {
            *error_message = "failed to allocate remote SDP";
        }
        return false;
    }
    auto sdp_owner = OwnSdk<gst_sdp_message_free>(sdp);
    if (gst_sdp_message_parse_buffer(reinterpret_cast<const guint8*>(sdp_offer.data()),
                                     sdp_offer.size(),
                                     sdp) != GST_SDP_OK) {
        if (error_message != nullptr) {
            *error_message = "failed to parse remote SDP offer";
        }
        return false;
    }

    remote_video_mline_index_ = -1;
    remote_audio_mline_index_ = -1;
    remote_video_payload_type_ = -1;
    remote_audio_payload_type_ = -1;
    // remote SDP에서 실제 media index와 payload type을 먼저 읽어야 webrtcbin request pad 연결이 안정적이다.
    const guint media_count = gst_sdp_message_medias_len(sdp);
    for (guint index = 0; index < media_count; ++index) {
        const GstSDPMedia* media = gst_sdp_message_get_media(sdp, index);
        if (media == nullptr) {
            continue;
        }
        const gchar* media_name = gst_sdp_media_get_media(media);
        if (media_name == nullptr) {
            continue;
        }
        if (g_strcmp0(media_name, "video") == 0 && remote_video_mline_index_ < 0) {
            remote_video_mline_index_ = static_cast<int>(index);
            remote_video_payload_type_ = FindPreferredH264PayloadType(media).value_or(-1);
            if (remote_video_payload_type_ < 0 && gst_sdp_media_formats_len(media) > 0) {
                remote_video_payload_type_ = std::atoi(gst_sdp_media_get_format(media, 0));
            }
        } else if (g_strcmp0(media_name, "audio") == 0 && remote_audio_mline_index_ < 0) {
            remote_audio_mline_index_ = static_cast<int>(index);
            remote_audio_payload_type_ = FindPayloadTypeForEncoding(media, "opus").value_or(-1);
            if (remote_audio_payload_type_ < 0 && gst_sdp_media_formats_len(media) > 0) {
                remote_audio_payload_type_ = std::atoi(gst_sdp_media_get_format(media, 0));
            }
        }
    }
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] remote-selected-pt session=" << session_id_
                  << " video=" << remote_video_payload_type_
                  << " audio=" << remote_audio_payload_type_
                  << "\n";
    }

    (void)EnsureMetadataDataChannel();
    if (!EnsureTransportPadsLinked(true, error_message)) {
        return false;
    }

    GstWebRTCSessionDescription* offer =
        gst_webrtc_session_description_new(GST_WEBRTC_SDP_TYPE_OFFER, sdp_owner.release());
    auto description = OwnSdk<gst_webrtc_session_description_free>(offer);
    BoundedPromise promise = NewBoundedPromise();
    g_signal_emit_by_name(webrtcbin_, "set-remote-description", offer, promise.promise);
    const GstPromiseResult promise_result =
        WaitForBoundedPromise(promise, std::chrono::seconds(5));
    gst_promise_unref(promise.promise);
    if (promise_result != GST_PROMISE_RESULT_REPLIED) {
        if (error_message != nullptr) {
            *error_message = "timed out waiting for remote WebRTC offer";
        }

        return false;
    }
    TraceSdpSummary("remote-offer", sdp_offer);
    TraceTransceivers("after-set-remote-offer");
    ConfigureRtcpFeedbackRetention();

    return true;
#else
    (void)sdp_offer;
    if (error_message != nullptr) {
        *error_message = "GStreamer WebRTC disabled";
    }
    return false;
#endif
}

bool WebRtcEgressSession::SetRemoteAnswer(const std::string& sdp_answer, std::string* error_message) {
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
#if MEDIA_SERVER_USE_GSTREAMER
    if (!started_ || webrtcbin_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "WebRTC egress session not started";
        }
        return false;
    }
    if (sdp_answer.empty()) {
        if (error_message != nullptr) {
            *error_message = "failed to parse remote SDP answer";
        }
        return false;
    }

    GstSDPMessage* sdp = nullptr;
    if (gst_sdp_message_new(&sdp) != GST_SDP_OK) {
        if (error_message != nullptr) {
            *error_message = "failed to allocate remote SDP";
        }
        return false;
    }
    auto sdp_owner = OwnSdk<gst_sdp_message_free>(sdp);
    if (gst_sdp_message_parse_buffer(reinterpret_cast<const guint8*>(sdp_answer.data()),
                                     sdp_answer.size(),
                                     sdp) != GST_SDP_OK) {
        if (error_message != nullptr) {
            *error_message = "failed to parse remote SDP answer";
        }
        return false;
    }

    GstWebRTCSessionDescription* answer =
        gst_webrtc_session_description_new(GST_WEBRTC_SDP_TYPE_ANSWER, sdp_owner.release());
    auto description = OwnSdk<gst_webrtc_session_description_free>(answer);
    BoundedPromise promise = NewBoundedPromise();
    g_signal_emit_by_name(webrtcbin_, "set-remote-description", answer, promise.promise);
    const GstPromiseResult promise_result =
        WaitForBoundedPromise(promise, std::chrono::seconds(5));
    gst_promise_unref(promise.promise);
    if (promise_result != GST_PROMISE_RESULT_REPLIED) {
        if (error_message != nullptr) {
            *error_message = "timed out waiting for remote WebRTC answer";
        }

        return false;
    }
#if GST_CHECK_VERSION(1, 28, 0)
    if (g_object_get_data(G_OBJECT(webrtcbin_), "owned-loopback-ice")) {
        ObserveOwnedPair(webrtcbin_, shared_from_this());
    }
#endif
    ApplyNegotiatedPayloadTypes(sdp_answer);
    TraceSdpSummary("remote-answer", sdp_answer);
    TraceTransceivers("after-set-remote-answer");
    ConfigureRtcpFeedbackRetention();
    MarkNegotiationReady("set-remote-answer");

    return true;
#else
    (void)sdp_answer;
    if (error_message != nullptr) {
        *error_message = "GStreamer WebRTC disabled";
    }
    return false;
#endif
}

void WebRtcEgressSession::AddRemoteIceCandidate(std::uint32_t sdp_mline_index, const std::string& candidate) {
    std::lock_guard lifecycle_lock(signaling_lifecycle_mu_);
#if MEDIA_SERVER_USE_GSTREAMER
    if (webrtcbin_ != nullptr) {
        g_signal_emit_by_name(webrtcbin_, "add-ice-candidate", sdp_mline_index, candidate.c_str());
        ConfigureRtcpFeedbackRetention();
        HandleIceConnectionStateChanged();
    }
#else
    (void)sdp_mline_index;
    (void)candidate;
#endif
}

std::optional<std::string> WebRtcEgressSession::local_offer() const {
    std::lock_guard lock(signal_mu_);
    return local_offer_;
}

std::vector<WebRtcIceCandidate> WebRtcEgressSession::TakePendingLocalIceCandidates() {
    std::lock_guard lock(signal_mu_);
    auto out = std::move(pending_local_ice_candidates_);
    pending_local_ice_candidates_.clear();
    return out;
}

#if MEDIA_SERVER_USE_GSTREAMER
void WebRtcEgressSession::HandleLocalIceCandidate(std::uint32_t sdp_mline_index, const std::string& candidate) {
    std::lock_guard lock(signal_mu_);
    pending_local_ice_candidates_.push_back(WebRtcIceCandidate{sdp_mline_index, candidate});
}

void WebRtcEgressSession::HandleOfferCreated(const std::string& sdp_offer, const std::string& error_message) {
    {
        std::lock_guard lock(signal_mu_);
        if (!error_message.empty()) {
            negotiation_error_ = error_message;
            local_offer_.reset();
        } else {
            local_offer_ = sdp_offer;
            negotiation_error_.clear();
        }
    }
    signal_cv_.notify_all();
}

void WebRtcEgressSession::HandleIceConnectionStateChanged() {
    if (webrtcbin_ == nullptr) {
        return;
    }

    GstWebRTCICEConnectionState state = GST_WEBRTC_ICE_CONNECTION_STATE_NEW;
    g_object_get(webrtcbin_, "ice-connection-state", &state, nullptr);
    const bool connected = state == GST_WEBRTC_ICE_CONNECTION_STATE_CONNECTED ||
                           state == GST_WEBRTC_ICE_CONNECTION_STATE_COMPLETED;
    {
        std::lock_guard lock(signal_mu_);
        ice_connected_ = connected;
    }

    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] ice-state session=" << session_id_
                  << " state=" << ToString(state)
                  << "\n";
    }
    if (connected) {
        StartMediaOutputIfReady("ice-connected");
    }
}

void WebRtcEgressSession::HandleMetadataChannelOpen() {
    std::lock_guard lock(metadata_mu_);
    metadata_channel_open_ = true;
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-metadata] open session=" << session_id_
                  << " label=" << metadata_channel_config_.label << "\n";
    }
}

void WebRtcEgressSession::HandleMetadataChannelClose() {
    std::lock_guard lock(metadata_mu_);
    metadata_channel_open_ = false;
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-metadata] close session=" << session_id_
                  << " sent=" << metadata_messages_sent_
                  << " dropped=" << metadata_messages_dropped_
                  << " skipped=" << metadata_messages_skipped_
                  << " bufferedDrops=" << metadata_buffered_dropped_
                  << " maxBuffered=" << metadata_max_buffered_amount_
                  << " failures=" << metadata_send_failures_ << "\n";
    }
}

void WebRtcEgressSession::HandleMetadataChannelError(const std::string& message) {
    std::lock_guard lock(metadata_mu_);
    ++metadata_send_failures_;
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-metadata] error session=" << session_id_
                  << " error=" << message << "\n";
    }
}

void WebRtcEgressSession::TraceRtpOut(const char* kind, std::size_t bytes) {
    const auto& config = app::GetAppConfig();
    if (!config.webrtc_trace || !config.webrtc_trace_verbose) {
        return;
    }

    std::size_t* counter = nullptr;
    if (std::string(kind) == "video") {
        counter = &traced_video_rtp_;
    } else if (std::string(kind) == "audio") {
        counter = &traced_audio_rtp_;
    }
    if (counter == nullptr || *counter >= 8) {
        return;
    }
    ++(*counter);
    std::cerr << "[webrtc-egress] rtp out session=" << session_id_
              << " kind=" << kind
              << " bytes=" << bytes
              << "\n";
}

void WebRtcEgressSession::RecalculateLatency() {
    if (pipeline_ == nullptr) {
        return;
    }

    const gboolean ok = gst_bin_recalculate_latency(GST_BIN(pipeline_));
    if (!app::GetAppConfig().webrtc_trace) {
        return;
    }

    std::cerr << "[webrtc-egress] latency session=" << session_id_
              << " recalculate=" << (ok ? "ok" : "fail")
              << "\n";
}

void WebRtcEgressSession::ConfigureRtcpFeedbackRetention() {
    if (pipeline_ == nullptr) {
        return;
    }

    const auto stats = webrtc_gst::ApplyRtcpWorkarounds(pipeline_, pipeline_);
    if (!app::GetAppConfig().webrtc_trace ||
        (stats.retention_count == 0 && stats.timestamp_probe_count == 0) ||
        traced_rtcp_retention_ >= 4) {
        return;
    }

    ++traced_rtcp_retention_;
    std::cerr << "[webrtc-egress] rtcp-feedback-retention session=" << session_id_
              << " disabled=" << stats.retention_count
              << " timestamp_probes=" << stats.timestamp_probe_count
              << "\n";
}

void WebRtcEgressSession::TracePadBuffer(const std::string& label, std::size_t bytes) {
    const auto& config = app::GetAppConfig();
    if (!config.webrtc_trace || !config.webrtc_trace_verbose) {
        return;
    }

    std::size_t* dedicated_counter = nullptr;
    constexpr std::size_t kDedicatedLimit = 32;
    if (label == "video_parse:src") {
        dedicated_counter = &traced_video_parse_src_;
    } else if (label == "video_pay:sink") {
        dedicated_counter = &traced_video_pay_sink_;
    } else if (label == "video_pay:src") {
        dedicated_counter = &traced_video_pay_src_;
    } else if (label == "video_rtp:src") {
        dedicated_counter = &traced_video_rtp_src_;
    } else if (label.rfind("video_", 0) == 0) {
        dedicated_counter = &traced_video_branch_buffers_;
    }

    if (dedicated_counter != nullptr) {
        if (*dedicated_counter >= kDedicatedLimit) {
            return;
        }
        ++(*dedicated_counter);
    } else {
        if (traced_pad_buffers_ >= 24) {
            return;
        }
        ++traced_pad_buffers_;
    }

    std::cerr << "[webrtc-egress] pad buffer session=" << session_id_
              << " label=" << label
              << " bytes=" << bytes
              << "\n";
}

void WebRtcEgressSession::TraceSdpSummary(const char* label, const std::string& sdp_text) const {
    if (!app::GetAppConfig().webrtc_trace || label == nullptr || sdp_text.empty()) {
        return;
    }

    std::istringstream input(sdp_text);
    std::ostringstream summary;
    std::ostringstream details;
    std::string line;
    bool first = true;
    std::string current_media;
    bool detail_first = true;
    while (std::getline(input, line)) {
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (line.rfind("m=", 0) == 0) {
            current_media = line;
        }

        const bool include_summary = line.rfind("m=", 0) == 0 || line.rfind("a=send", 0) == 0 ||
                                     line.rfind("a=recv", 0) == 0 || line.rfind("a=inactive", 0) == 0 ||
                                     line.rfind("a=mid:", 0) == 0;
        if (!include_summary) {
            const bool include_detail = line.rfind("a=rtpmap:", 0) == 0 || line.rfind("a=fmtp:", 0) == 0 ||
                                        line.rfind("a=rtcp-fb:", 0) == 0;
            if (include_detail && !current_media.empty() && details.tellp() < 1400) {
                if (!detail_first) {
                    details << " | ";
                }
                detail_first = false;
                details << current_media << " -> " << line;
            }
            continue;
        }
        if (!first) {
            summary << " | ";
        }
        first = false;
        summary << line;
    }

    std::cerr << "[webrtc-egress] sdp session=" << session_id_
              << " label=" << label
              << " summary=" << (first ? "<empty>" : summary.str())
              << "\n";
    const auto& config = app::GetAppConfig();
    if (config.webrtc_trace_verbose && !detail_first) {
        std::cerr << "[webrtc-egress] sdp-details session=" << session_id_
                  << " label=" << label
                  << " detail=" << details.str()
                  << "\n";
    }
}

void WebRtcEgressSession::TraceTransceivers(const char* label) const {
    if (!app::GetAppConfig().webrtc_trace || label == nullptr || webrtcbin_ == nullptr) {
        return;
    }

    GArray* transceivers = nullptr;
    g_signal_emit_by_name(webrtcbin_, "get-transceivers", &transceivers);
    if (transceivers == nullptr) {
        std::cerr << "[webrtc-egress] transceivers session=" << session_id_
                  << " label=" << label
                  << " count=0\n";
        return;
    }

    std::cerr << "[webrtc-egress] transceivers session=" << session_id_
              << " label=" << label
              << " count=" << transceivers->len
              << "\n";
    for (guint index = 0; index < transceivers->len; ++index) {
        auto* transceiver = static_cast<GstWebRTCRTPTransceiver*>(g_array_index(transceivers, gpointer, index));
        TraceTransceiver(label, transceiver);
    }
    g_array_unref(transceivers);
}

void WebRtcEgressSession::TraceTransceiver(const char* label, GstWebRTCRTPTransceiver* transceiver) const {
    if (!app::GetAppConfig().webrtc_trace || label == nullptr || transceiver == nullptr) {
        return;
    }

    GstWebRTCKind kind = GST_WEBRTC_KIND_UNKNOWN;
    GstWebRTCRTPTransceiverDirection direction = GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_NONE;
    GstWebRTCRTPTransceiverDirection current_direction = GST_WEBRTC_RTP_TRANSCEIVER_DIRECTION_NONE;
    gchar* mid = nullptr;
    g_object_get(transceiver,
                 "kind",
                 &kind,
                 "direction",
                 &direction,
                 "current-direction",
                 &current_direction,
                 "mid",
                 &mid,
                 nullptr);

    std::cerr << "[webrtc-egress] transceiver session=" << session_id_
              << " label=" << label
              << " ptr=" << transceiver
              << " kind=" << ToString(kind)
              << " direction=" << ToString(direction)
              << " current=" << ToString(current_direction)
              << " mid=" << (mid != nullptr ? mid : "<null>")
              << "\n";

    if (mid != nullptr) {
        g_free(mid);
    }
}

media::Packet WebRtcEgressSession::NormalizeTimestamps(const media::Packet& packet) {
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
        // source PTS를 WebRTC 세션 시작 기준 0부터 흐르도록 변환한다.
        base_pts = source_reference >= 0 ? source_reference : 0;
    }

    const auto normalize = [&base_pts](std::int64_t value) {
        if (value < 0) {
            return std::int64_t{0};
        }
        return std::max<std::int64_t>(0, value - *base_pts);
    };

    if (packet.pts >= 0) {
        normalized.pts = normalize(packet.pts);
    } else if (packet.dts >= 0) {
        normalized.pts = normalize(packet.dts);
    } else {
        normalized.pts = 0;
    }
    normalized.dts = packet.dts >= 0 ? normalize(packet.dts) : normalized.pts;

    if (packet.kind == media::MediaKind::Video) {
        if (last_video_dts_.has_value() && normalized.dts > *last_video_dts_) {
            last_video_frame_duration_ns_ = normalized.dts - *last_video_dts_;
        }
        if (last_video_dts_.has_value() && normalized.dts <= *last_video_dts_) {
            // B-frame source는 PTS가 뒤로 갈 수 있으므로 PTS를 단조 증가시키지 않는다.
            // loop/replay 시점만 decode order 기준 DTS로 감지해 PTS/DTS 전체 timeline을 앞으로 민다.
            const std::int64_t frame_duration = last_video_frame_duration_ns_ > 0
                                                    ? last_video_frame_duration_ns_
                                                    : kWebRtcVideoFrameDurationNs;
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
            // VOD loop에서 audio timestamp가 되감기면 WebRTC receiver가 새 audio frame을 버릴 수 있다.
            const std::int64_t frame_duration = last_audio_frame_duration_ns_ > 0
                                                    ? last_audio_frame_duration_ns_
                                                    : kWebRtcDefaultAudioFrameDurationNs;
            normalized.pts = *last_audio_pts_ + frame_duration;
            if (normalized.dts < normalized.pts) {
                normalized.dts = normalized.pts;
            }
        }
        last_audio_pts_ = normalized.pts;
    }

    return normalized;
}

media::Packet WebRtcEgressSession::NormalizeReplayVideoKeyframe(const media::Packet& packet) {
    media::Packet normalized = NormalizeTimestamps(packet);
    normalized.is_key_frame = true;
    return normalized;
}

void WebRtcEgressSession::DropPendingVideoThroughKeyframe(const media::Packet& keyframe) {
    std::lock_guard lock(pending_mu_);
    bool drop_video_until_keyframe = true;
    media::PacketQueue kept(pending_packets_.get_allocator());
    for (const auto& packet : pending_packets_) {
        if (drop_video_until_keyframe && packet.kind == media::MediaKind::Video) {
            // replay로 이미 넣은 keyframe과 그 이전 video pending은 다시 넣지 않는다.
            if (IsSamePacketIdentity(packet, keyframe)) {
                drop_video_until_keyframe = false;
            }
            continue;
        }
        kept.push_back(packet);
    }
    pending_packets_.swap(kept);
}

void WebRtcEgressSession::MarkNegotiationReady(const char* reason) {
    {
        std::lock_guard lock(signal_mu_);
        negotiation_ready_ = true;
    }
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] negotiation-ready session=" << session_id_
                  << " reason=" << (reason != nullptr ? reason : "<null>")
                  << "\n";
    }
    HandleIceConnectionStateChanged();
    StartMediaOutputIfReady(reason);
}

void WebRtcEgressSession::StartMediaOutputIfReady(const char* reason) {
    bool should_start = false;
    {
        std::lock_guard lock(signal_mu_);
        should_start = started_ && negotiation_ready_ && ice_connected_ && !media_output_ready_;
        if (should_start) {
            media_output_ready_ = true;
        }
    }
    if (!should_start) {
        return;
    }

    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] media-output-ready session=" << session_id_
                  << " reason=" << (reason != nullptr ? reason : "<null>")
                  << "\n";
    }

    try {
        ReplayCachedVideoKeyframe();
        if (!admission_terminal_) FlushPendingPackets();
    } catch(const core::PacketAdmissionError& error) {
        if (error.status() == core::PacketAdmissionStatus::StorageUnavailable) {
            ReportOutputFailure(core::PacketAdmissionStatus::StorageUnavailable);
            return;
        }
        if(!allocation_.validation_vp01)throw;
        admission_terminal_=true;
        if (report_consumer_failure_) report_consumer_failure_(error.status());
    } catch(const std::bad_alloc&) {
        if(!allocation_.validation_vp01)throw;
        admission_terminal_=true;
        if (report_consumer_failure_) report_consumer_failure_(core::PacketAdmissionStatus::InvalidState);
    }
}

void WebRtcEgressSession::ApplyNegotiatedPayloadTypes(const std::string& sdp_text) {
    if (!started_ || pipeline_ == nullptr || sdp_text.empty()) {
        return;
    }

    const auto video_pt = ExtractPrimaryPayloadType(sdp_text, "video");
    const auto audio_pt = ExtractPrimaryPayloadType(sdp_text, "audio");
    if (!video_pt.has_value() && !audio_pt.has_value()) {
        return;
    }

    auto video_pay = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_pay"));
    auto audio_pay = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "audio_pay"));
    auto video_rtp = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_rtp"));
    auto audio_rtp = OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "audio_rtp"));

    if (video_pt.has_value()) {
        if (video_pay != nullptr) {
            g_object_set(video_pay.get(), "pt", *video_pt, nullptr);
        }
        if (video_rtp != nullptr) {
            GstCaps* caps = gst_caps_from_string(
                ("application/x-rtp,media=video,encoding-name=H264,payload=(int)" + std::to_string(*video_pt) +
                 ",clock-rate=(int)90000,packetization-mode=(string)1,profile-level-id=(string)42e01f,"
                 "level-asymmetry-allowed=(string)1")
                    .c_str());
            if (caps != nullptr) {
                g_object_set(video_rtp.get(), "caps", caps, nullptr);
                gst_caps_unref(caps);
            }
        }
    }

    if (audio_pt.has_value()) {
        if (audio_pay != nullptr) {
            g_object_set(audio_pay.get(), "pt", *audio_pt, nullptr);
        }
        if (audio_rtp != nullptr) {
            GstCaps* caps = gst_caps_from_string(
                ("application/x-rtp,media=audio,encoding-name=OPUS,payload=(int)" + std::to_string(*audio_pt) +
                 ",clock-rate=(int)48000,encoding-params=(string)2")
                    .c_str());
            if (caps != nullptr) {
                g_object_set(audio_rtp.get(), "caps", caps, nullptr);
                gst_caps_unref(caps);
            }
        }
    }

    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] negotiated-pt session=" << session_id_
                  << " video=" << (video_pt.has_value() ? std::to_string(*video_pt) : "<none>")
                  << " audio=" << (audio_pt.has_value() ? std::to_string(*audio_pt) : "<none>")
                  << "\n";
    }

}

void WebRtcEgressSession::FlushPendingPackets() {
    if (!started_ || !media_output_ready_) {
        return;
    }

    media::PacketQueue pending(pending_packets_.get_allocator());
    {
        std::lock_guard lock(pending_mu_);
        pending.swap(pending_packets_);
    }

    // pending packet도 일반 HandleSample 경로를 다시 태워 timestamp/payload filtering을 동일하게 적용한다.
    for (const auto& packet : pending) {
        HandleSample(packet);
    }
}

void WebRtcEgressSession::ReportOutputFailure(core::PacketAdmissionStatus reason) {
    if (admission_terminal_.exchange(true)) return;
    if (report_consumer_failure_) report_consumer_failure_(reason);
}

void WebRtcEgressSession::ReplayCachedVideoKeyframe() {
    if (!started_ || video_appsrc_ == nullptr || video_track_id_.empty()) {
        return;
    }

    std::optional<media::Packet> cached_keyframe;
    {
        std::lock_guard lock(pending_mu_);
        cached_keyframe = last_video_keyframe_;
    }
    if (!cached_keyframe.has_value()) {
        return;
    }

    if (cached_keyframe->track_id != video_track_id_) {
        return;
    }

    const auto packet = NormalizeReplayVideoKeyframe(*cached_keyframe);
    const auto result = PushToAppSrc(video_appsrc_, packet, static_cast<GstClockTime>(kWebRtcVideoFrameDurationNs));
    if (result == AppSrcPush::StorageUnavailable || result == AppSrcPush::FlowFailure) {
        ReportOutputFailure(result == AppSrcPush::StorageUnavailable
                ? core::PacketAdmissionStatus::StorageUnavailable : core::PacketAdmissionStatus::MediaFlowFailed);
        return;
    }
    const bool ok = result == AppSrcPush::Delivered;
    if (ok) {
        DropPendingVideoThroughKeyframe(*cached_keyframe);
    }
    if (app::GetAppConfig().webrtc_trace) {
        std::cerr << "[webrtc-egress] replay-keyframe session=" << session_id_
                  << " track=" << packet.track_id
                  << " codec=" << media::ToString(packet.codec)
                  << " bytes=" << packet.payload.size()
                  << " pts=" << packet.pts
                  << " dts=" << packet.dts
                  << " push=" << (ok ? "ok" : "fail")
                  << "\n";
    }
}

bool WebRtcEgressSession::ConfigureAppSrcCaps(const media::StreamDescriptor& descriptor, std::string* error_message) {
    const media::TrackInfo* video_track = FindTrack(descriptor, media::MediaKind::Video);
    if (video_track == nullptr) {
        if (error_message != nullptr) {
            *error_message = "descriptor does not contain video track";
        }
        return false;
    }
    video_track_id_ = video_track->track_id;
    video_base_pts_.reset();
    audio_base_pts_.reset();
    last_video_pts_.reset();
    last_video_dts_.reset();
    last_video_frame_duration_ns_ = 0;
    video_timestamp_mappings_.clear();
    last_audio_pts_.reset();
    last_audio_frame_duration_ns_ = 0;
    traced_video_samples_ = 0;
    traced_video_rtp_ = 0;
    traced_pad_buffers_ = 0;
    traced_video_parse_src_ = 0;
    traced_video_pay_sink_ = 0;
    traced_video_pay_src_ = 0;
    traced_video_rtp_src_ = 0;
    traced_video_branch_buffers_ = 0;

    GstCaps* video_caps = BuildCapsFromTrack(*video_track);
    if (video_caps == nullptr) {
        if (error_message != nullptr) {
            *error_message = "failed to build video caps for WebRTC egress";
        }
        return false;
    }
    gst_app_src_set_caps(GST_APP_SRC(video_appsrc_), video_caps);
    gst_caps_unref(video_caps);

    const media::TrackInfo* audio_track = FindTrack(descriptor, media::MediaKind::Audio);
    if (audio_track == nullptr) {
        audio_track_id_.clear();
        return true;
    }
    audio_track_id_ = audio_track->track_id;
    traced_audio_samples_ = 0;
    traced_audio_rtp_ = 0;

    if (audio_appsrc_ == nullptr) {
        if (error_message != nullptr) {
            *error_message = "audio appsrc is missing for audio track";
        }
        return false;
    }

    GstCaps* audio_caps = BuildCapsFromTrack(*audio_track);
    if (audio_caps == nullptr) {
        if (error_message != nullptr) {
            *error_message = "failed to build audio caps for WebRTC egress";
        }
        return false;
    }
    gst_app_src_set_caps(GST_APP_SRC(audio_appsrc_), audio_caps);
    gst_caps_unref(audio_caps);
    return true;
}
#endif

}  // namespace ingress
