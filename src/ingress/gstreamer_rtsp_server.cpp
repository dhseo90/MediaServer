#include "recording/shutdown_diagnostic.h"
// 파일 요약: GStreamer RTSP server를 실행하고 요청마다 egress session을 연결한다.
// 동작 요약: media-configure 시 route/query를 해석해 SessionManager session을 생성한다.
// 동작 요약: RTSP pipeline appsrc와 SharedStream 사이의 생명주기를 조율한다.
#include "ingress/gstreamer_rtsp_server.h"

#include <chrono>
#include <iostream>
#include <sstream>
#include <memory>
#include <array>
#include <mutex>

#include "app_config.h"
#include "core/runtime_debug_counters.h"
#include "core/gst_decode_compatibility.h"
#include "ingress/gst_pipeline_builder.h"
#include "core/source_request_parser.h"
#include "ingress/rtsp_egress_session.h"
#include "ingress/rtsp_request_context.h"
#include "stdafx.h"

#if MEDIA_SERVER_USE_GSTREAMER
#include <gst/app/gstappsrc.h>
#include <gst/gst.h>
#include <gst/rtsp/gstrtsptransport.h>
#include <gst/rtsp-server/rtsp-server.h>
#endif

namespace ingress {

#if MEDIA_SERVER_USE_GSTREAMER
namespace {

bool ShouldUseDefaultContext() {
    const std::string& mode = app::GetAppConfig().gst_attach_context;
    return mode == "default" || mode == "1";
}

bool ShouldForceTcpTransport() {
    return app::GetAppConfig().force_rtsp_tcp;
}

struct RuntimeContext {
    RuntimeContext(core::SessionManager& manager, core::MediaAnalysisPort& port)
        : session_manager(manager), analysis_port(port) {}

    core::SessionManager& session_manager;
    core::MediaAnalysisPort& analysis_port;
    std::atomic<std::uint64_t> next_session_id{1};
};

// SDK는 Pipeline Bus/GSource를 소유한다. 제품은 Media signal만 관찰한다.
struct MediaMessageOwner {
    GstElement* element{nullptr};
    const void* media_identity{nullptr};
    std::uint64_t id{0};
    std::mutex mutex;
    bool closing{false};
    bool pipeline_null_recorded{false};
    std::array<gulong, 3> handlers{};
    std::uint64_t messages{0};
    std::uint64_t prepared{0};
    unsigned active{0};
    const void* pipeline_identity{nullptr};
    const void* bus_identity{nullptr};
    const void* context_identity{nullptr};
    ~MediaMessageOwner();
};
using MediaMessageOwnerRef = std::shared_ptr<MediaMessageOwner>;

void TraceMediaOwner(const MediaMessageOwner& owner, const char* event, const char* message = "none") {
    if (!core::runtime_debug::TraceEnabled()) return;
    std::fprintf(stderr, "[rtsp-media-owner] id=%llu event=%s media=%p element=%p pipeline=%p bus=%p context=%p active=%u messages=%llu prepared=%llu closing=%u null=%u message=%s\n",
        static_cast<unsigned long long>(owner.id), event, owner.media_identity,
        static_cast<void*>(owner.element), owner.pipeline_identity, owner.bus_identity, owner.context_identity,
        owner.active, static_cast<unsigned long long>(owner.messages),
        static_cast<unsigned long long>(owner.prepared), owner.closing, owner.pipeline_null_recorded, message);
}

MediaMessageOwner::~MediaMessageOwner() {
    TraceMediaOwner(*this, "destroyed");
    if (element != nullptr) gst_object_unref(element);
}

GQuark MediaMessageOwnerKey() { return g_quark_from_static_string("media-message-owner"); }

MediaMessageOwnerRef GetMediaMessageOwner(GstRTSPMedia* media) {
    auto* holder = static_cast<MediaMessageOwnerRef*>(g_object_get_qdata(G_OBJECT(media), MediaMessageOwnerKey()));
    return holder != nullptr ? *holder : MediaMessageOwnerRef{};
}

void DestroyRtspEgressSessionHolder(gpointer data) {
    auto* holder = static_cast<std::shared_ptr<RtspEgressSession>*>(data);
    delete holder;
}

bool IsElementInNullState(GstElement* element) {
    if (element == nullptr) {
        return false;
    }
    GstState state = GST_STATE_NULL;
    GST_OBJECT_LOCK(element);
    state = GST_STATE(element);
    GST_OBJECT_UNLOCK(element);
    return state == GST_STATE_NULL;
}

void MaybeRecordPipelineNullTransition(MediaMessageOwner* watch) {
    if (watch == nullptr || watch->pipeline_null_recorded || watch->element == nullptr) {
        return;
    }
    if (IsElementInNullState(watch->element)) {
        core::runtime_debug::RecordRtspPipelineNullTransition();
        watch->pipeline_null_recorded = true;
    }
}

bool AttachServerToContext(const GstRTSPServer* server, GMainContext* context, const char* label, guint* source_id) {
    // RTSP server는 GLib main context에 attach되어야 실제 socket accept와 client 처리가 시작된다.
    GError* source_error = nullptr;
    GSource* source = gst_rtsp_server_create_source(const_cast<GstRTSPServer*>(server), nullptr, &source_error);
    if (source == nullptr) {
        if (label != nullptr) {
            std::cerr << "[gst] failed to create RTSP source for context '" << label << "'";
            if (source_error != nullptr && source_error->message != nullptr) {
                std::cerr << ": " << source_error->message;
            }
            std::cerr << "\n";
        }
        if (source_error != nullptr) {
            g_error_free(source_error);
        }
        return false;
    }

    *source_id = g_source_attach(source, context);
    g_source_unref(source);
    if (*source_id == 0) {
        if (label != nullptr) {
            std::cerr << "[gst] rtsp attach failed for context: " << label << "\n";
        }
        return false;
    }
    return true;
}

void CloseMediaMessageOwner(GstRTSPMedia* media, const MediaMessageOwnerRef& owner) {
    if (!owner) return;
    std::array<gulong, 3> handlers;
    {
        std::lock_guard lock(owner->mutex);
        if (owner->closing) return;
        owner->closing = true;
        MaybeRecordPipelineNullTransition(owner.get());
        handlers = owner->handlers;
        owner->handlers = {};
        TraceMediaOwner(*owner, "closing");
    }
    // GClosure는 진행 중 호출의 data 참조를 유지한다. SDK 기본 handler는 건드리지 않는다.
    for (const auto id : handlers) if (id != 0) g_signal_handler_disconnect(media, id);
    {
        std::lock_guard lock(owner->mutex);
        TraceMediaOwner(*owner, "disconnected");
    }
}

gboolean ObserveMediaMessage(GstRTSPMedia*, GstMessage* message, gpointer data) {
    const auto owner = *static_cast<MediaMessageOwnerRef*>(data);
    std::lock_guard lock(owner->mutex);
    if (owner->closing) return TRUE;
    ++owner->active;
    ++owner->messages;
    TraceMediaOwner(*owner, "message-enter", GST_MESSAGE_TYPE_NAME(message));
    if (GST_MESSAGE_TYPE(message) == GST_MESSAGE_ERROR) {
        GError* error = nullptr;
        gchar* debug = nullptr;
        gst_message_parse_error(message, &error, &debug);
        if (error != nullptr) std::fprintf(stderr, "[gst] pipeline error: %s\n", error->message);
        g_clear_error(&error);
        g_free(debug);
    }
    --owner->active;
    TraceMediaOwner(*owner, "message-leave", GST_MESSAGE_TYPE_NAME(message));
    // RUN_LAST 신호: normal handler로 관찰만 하며 SDK class handler가 최종 반환값을 결정한다.
    return TRUE;
}

void ObserveMediaPrepared(GstRTSPMedia*, gpointer data) {
    const auto owner = *static_cast<MediaMessageOwnerRef*>(data);
    GstObject* current = GST_OBJECT(gst_object_ref(owner->element));
    while (current != nullptr && !GST_IS_PIPELINE(current)) {
        GstObject* parent = gst_object_get_parent(current);
        gst_object_unref(current);
        current = parent;
    }
    GstBus* bus = current != nullptr ? gst_pipeline_get_bus(GST_PIPELINE(current)) : nullptr;
    {
        std::lock_guard lock(owner->mutex);
        if (!owner->closing) {
            ++owner->prepared;
            owner->pipeline_identity = current;
            owner->bus_identity = bus;
            owner->context_identity = g_main_context_get_thread_default();
            TraceMediaOwner(*owner, "prepared");
        }
    }
    if (bus != nullptr) gst_object_unref(bus);
    if (current != nullptr) gst_object_unref(current);
}

void ObserveMediaUnprepared(GstRTSPMedia* media, gpointer data) {
    const auto owner = *static_cast<MediaMessageOwnerRef*>(data);
    CloseMediaMessageOwner(media, owner);
}

bool InstallMediaMessageOwner(GstRTSPMedia* media, GstElement* element) try {
    if (media == nullptr || element == nullptr || g_signal_lookup("handle-message", G_OBJECT_TYPE(media)) == 0) return false;
    static std::atomic<std::uint64_t> next_owner{1};
    auto owner = std::make_shared<MediaMessageOwner>();
    owner->element = GST_ELEMENT(gst_object_ref(element));
    owner->media_identity = media;
    owner->id = next_owner.fetch_add(1);
    auto holder = std::make_unique<MediaMessageOwnerRef>(owner);
    std::array<std::unique_ptr<MediaMessageOwnerRef>, 3> callbacks;
    for (auto& callback : callbacks) callback = std::make_unique<MediaMessageOwnerRef>(owner);
    std::unique_lock lock(owner->mutex);
    // Tombstone은 Media 소멸까지 남겨 unprepare 뒤 재등록과 동시 중복 설치를 거부한다.
    if (!g_object_replace_qdata(G_OBJECT(media), MediaMessageOwnerKey(), nullptr, holder.get(),
        +[](gpointer p) { delete static_cast<MediaMessageOwnerRef*>(p); }, nullptr)) return false;
    holder.release();
    const char* names[] = {"handle-message", "prepared", "unprepared"};
    GCallback functions[] = {G_CALLBACK(ObserveMediaMessage), G_CALLBACK(ObserveMediaPrepared), G_CALLBACK(ObserveMediaUnprepared)};
    bool complete = true;
    for (unsigned i = 0; i < 3; ++i) {
        owner->handlers[i] = g_signal_connect_data(media, names[i], functions[i], callbacks[i].get(),
            +[](gpointer p, GClosure*) { delete static_cast<MediaMessageOwnerRef*>(p); }, GConnectFlags(0));
        if (owner->handlers[i] == 0) { complete = false; break; }
        callbacks[i].release();
    }
    if (complete) TraceMediaOwner(*owner, "registered");
    lock.unlock();
    if (!complete) CloseMediaMessageOwner(media, owner);
    return complete;
} catch (...) {
    std::fprintf(stderr, "[gst] media message owner allocation failed\n");
    return false;
}

void OnMediaUnprepared(GstRTSPMedia* media, gpointer user_data) {
    auto* runtime = static_cast<RuntimeContext*>(user_data);
    gpointer sid_ptr = g_object_get_data(G_OBJECT(media), "session-id");
    gpointer tap_ptr = g_object_get_data(G_OBJECT(media), "analysis-tap-id");
    const char* sid = sid_ptr != nullptr ? static_cast<const char*>(sid_ptr) : nullptr;
    const char* tap_id = tap_ptr != nullptr ? static_cast<const char*>(tap_ptr) : nullptr;
    core::runtime_debug::RecordRtspMediaUnprepared(sid != nullptr ? sid : "");
    // 관찰 owner의 unprepared handler가 먼저 NULL/해제를 기록한다.
    if (tap_id != nullptr) {
        std::cerr << "[gst] media unprepared; detach analysis tap " << tap_id << "\n";
        runtime->analysis_port.DetachRtsp(tap_id);
    }
    if (sid != nullptr) {
        std::cerr << "[gst] media unprepared; close session " << sid << "\n";
        // GStreamer media teardown과 내부 SessionManager 세션 생명주기를 맞춘다.
        runtime->session_manager.CloseSession(sid);
    }
}

void OnMediaConfigure(GstRTSPMediaFactory* /*factory*/, GstRTSPMedia* media, gpointer user_data) {
    // DESCRIBE/SETUP 시점마다 실제 query를 파싱해 source와 route codec을 동적으로 결정한다.
    auto* runtime = static_cast<RuntimeContext*>(user_data);
    GstRTSPContext* context = gst_rtsp_context_get_current();
    if (context == nullptr || context->uri == nullptr) {
        std::cerr << "[gst] missing RTSP context/URI\n";
        return;
    }

    const auto& config = app::GetAppConfig();
    auto request_opt = BuildRequestFromRtspUrl(context->uri, config.stream_route);
    if (!request_opt.has_value()) {
        std::cerr << "[gst] failed to parse RTSP URL\n";
        return;
    }

    media::IngressRequest request = *request_opt;
    request.client_id = "gst-session-" + std::to_string(runtime->next_session_id.fetch_add(1));
    std::string va_rule_error;
    if (!runtime->analysis_port.PrepareRtspRequest(&request, &va_rule_error)) {
        std::cerr << "[gst] invalid vaRule request: " << va_rule_error << "\n";
        return;
    }
    const VideoCodec video_codec = CodecFromPath(request.path, config.stream_route);
    const media::CodecId audio_codec = AudioCodecFromPath(request.path, config.stream_route);

    std::string parse_error;
    const auto source_spec = core::ParseSourceSpec(request, &parse_error);
    if (!source_spec.has_value()) {
        std::cerr << "[gst] invalid request query: "
                  << (parse_error.empty() ? "expected ?url=... or ?file=..." : parse_error) << "\n";
        return;
    }

    GstElement* media_element = gst_rtsp_media_get_element(media);
    if (media_element == nullptr) {
        std::cerr << "[gst] media element is null\n";
        return;
    }
    if (!core::InstallDecodeCompatibility(media_element)) {
        std::cerr << "[gst] decoder compatibility setup failed\n";
        gst_object_unref(media_element);
        return;
    }

    auto analysis_binding = runtime->analysis_port.PrepareRtsp(request);
    if (!analysis_binding.ok) {
        std::cerr << "[gst] failed to attach analysis overlay tap: " << analysis_binding.message << "\n";
        gst_object_unref(media_element);
        return;
    }

    std::shared_ptr<RtspEgressSession> bridge;
    try {
        bridge = std::make_shared<RtspEgressSession>(media_element,video_codec,audio_codec,
            runtime->session_manager.packet_admission()->Allocation());
    } catch(const std::bad_alloc&) {
        if(!analysis_binding.tap_id.empty())runtime->analysis_port.DetachRtsp(analysis_binding.tap_id);
        gst_object_unref(media_element);
        std::fprintf(stderr,"[gst] RTSP pending allocation rejected before registration\n");return;
    }
    const std::string analysis_tap_id = analysis_binding.tap_id;
    if (analysis_binding.make_pipeline_attachment) {
        std::weak_ptr<RtspEgressSession> weak_bridge = bridge;
        core::SourcePtsResolver source_pts_resolver =
            [weak_bridge](std::int64_t frame_pts) {
                const auto bridge_lock = weak_bridge.lock();
                return bridge_lock != nullptr ? bridge_lock->ResolveOverlaySourcePts(frame_pts) : frame_pts;
            };
        bridge->SetPipelineAttachment(
            analysis_binding.make_pipeline_attachment(std::move(source_pts_resolver)));
    }

    auto create_result = runtime->session_manager.CreateSession(
        request,
        [bridge](const media::Packet& packet) {
            bridge->HandleSample(packet);
        }, [weak=std::weak_ptr<RtspEgressSession>(bridge)] { if(auto owner=weak.lock()) owner->Stop(); });
    if (!create_result.ok) {
        std::cerr << "[gst] session admission failed: " << create_result.message << "\n";
        if (!analysis_tap_id.empty()) {
            runtime->analysis_port.DetachRtsp(analysis_tap_id);
        }
        gst_object_unref(media_element);
        return;
    }

    std::string bridge_error;
    // RTSP factory pipeline의 appsrc caps는 source descriptor가 준비된 뒤 설정해야 한다.
    if (!bridge->Start(request.client_id, create_result.stream, &bridge_error)) {
        std::cerr << "[gst] failed to start RTSP egress bridge: " << bridge_error << "\n";
        if (!analysis_tap_id.empty()) {
            runtime->analysis_port.DetachRtsp(analysis_tap_id);
        }
        runtime->session_manager.CloseSession(request.client_id);
        gst_object_unref(media_element);
        return;
    }

    std::cerr << "[gst] configure media codec=" << CodecName(video_codec)
              << " audio=" << media::ToString(audio_codec)
              << " source=" << media::ToString(source_spec->kind)
              << " uri=" << source_spec->uri << "\n";
    core::runtime_debug::RecordRtspMediaConfigured(request.client_id);
    g_object_set_data_full(G_OBJECT(media), "session-id", g_strdup(request.client_id.c_str()), g_free);
    if (!analysis_tap_id.empty()) {
        g_object_set_data_full(G_OBJECT(media), "analysis-tap-id", g_strdup(analysis_tap_id.c_str()), g_free);
    }
    g_object_set_data_full(
        G_OBJECT(media),
        "rtsp-egress-session",
        new std::shared_ptr<RtspEgressSession>(bridge),
        DestroyRtspEgressSessionHolder);

    if (!InstallMediaMessageOwner(media, media_element)) {
        std::fprintf(stderr, "[gst] failed to install media message owner\n");
    }

    g_signal_connect(media, "unprepared", G_CALLBACK(OnMediaUnprepared), user_data);

    gst_object_unref(media_element);
}

void ConfigureFactory(GstRTSPMediaFactory* factory, RuntimeContext* runtime, VideoCodec video_codec, media::CodecId audio_codec) {
    gst_rtsp_media_factory_set_shared(factory, FALSE);
    gst_rtsp_media_factory_set_eos_shutdown(factory, FALSE);
    // mount path별 factory는 같은 handler를 쓰되 launch 문자열만 codec route에 맞게 다르게 둔다.
    const std::string launch = BuildFactoryLaunch(video_codec, audio_codec);
    gst_rtsp_media_factory_set_launch(factory, launch.c_str());
    if (ShouldForceTcpTransport()) {
        std::cerr << "[gst] forcing RTSP lower transport to TCP only\n";
        gst_rtsp_media_factory_set_protocols(factory, GST_RTSP_LOWER_TRANS_TCP);
    }
    g_signal_connect(factory, "media-configure", G_CALLBACK(OnMediaConfigure), runtime);
}

}  // namespace

struct GStreamerRtspServer::Impl {
    GstRTSPServer* server{nullptr};
    GMainLoop* loop{nullptr};
    GMainContext* loop_context{nullptr};
    guint source_id{0};
    RuntimeContext runtime_context;
    std::thread loop_thread;

    Impl(core::SessionManager& manager, core::MediaAnalysisPort& port)
        : runtime_context(manager, port) {}
};
#endif

GStreamerRtspServer::GStreamerRtspServer(core::SessionManager& session_manager,
                                         core::MediaAnalysisPort& analysis_port)
    : session_manager_(session_manager), analysis_port_(analysis_port) {
#if MEDIA_SERVER_USE_GSTREAMER
    impl_ = std::make_unique<Impl>(session_manager, analysis_port);
#endif
}

GStreamerRtspServer::~GStreamerRtspServer() {
    Stop();
}

bool GStreamerRtspServer::Start(uint16_t port, std::string* error_message) {
    if (running_.load()) {
        return true;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    gst_init(nullptr, nullptr);
    impl_->server = gst_rtsp_server_new();
    if (impl_->server == nullptr) {
        if (error_message != nullptr) {
            *error_message = "failed to create GstRTSPServer";
        }
        return false;
    }

    const auto& config = app::GetAppConfig();
    const std::uint16_t listen_port = port;
    const std::string& listen_address = config.rtsp_listen_address;

    std::ostringstream port_stream;
    port_stream << listen_port;
    g_object_set(impl_->server, "service", port_stream.str().c_str(), nullptr);
    g_object_set(impl_->server, "address", listen_address.c_str(), nullptr);

    GstRTSPMountPoints* mounts = gst_rtsp_server_get_mount_points(impl_->server);
    const std::string base_route = "/" + config.stream_route;
    struct RouteConfig {
        std::string path;
        VideoCodec video_codec;
        media::CodecId audio_codec;
    };
    // 한 route tree 아래에 video/audio codec 변환 조합을 각각 mount한다.
    const std::vector<RouteConfig> routes = {
        {base_route, VideoCodec::H264, media::CodecId::AAC},
        {base_route + "/h264", VideoCodec::H264, media::CodecId::AAC},
        {base_route + "/h265", VideoCodec::H265, media::CodecId::AAC},
        {base_route + "/opus", VideoCodec::H264, media::CodecId::Opus},
        {base_route + "/h265/opus", VideoCodec::H265, media::CodecId::Opus},
        {base_route + "/pcmu", VideoCodec::H264, media::CodecId::PCMU},
        {base_route + "/h265/pcmu", VideoCodec::H265, media::CodecId::PCMU},
        {base_route + "/pcma", VideoCodec::H264, media::CodecId::PCMALaw},
        {base_route + "/h265/pcma", VideoCodec::H265, media::CodecId::PCMALaw},
    };

    for (const auto& route : routes) {
        GstRTSPMediaFactory* factory = gst_rtsp_media_factory_new();
        ConfigureFactory(factory, &impl_->runtime_context, route.video_codec, route.audio_codec);
        gst_rtsp_mount_points_add_factory(mounts, route.path.c_str(), factory);
    }
    g_object_unref(mounts);

    if (!ShouldUseDefaultContext()) {
        impl_->loop_context = g_main_context_new();
        if (impl_->loop_context == nullptr) {
            if (error_message != nullptr) {
                *error_message = "failed to create custom GMainContext";
            }
            g_object_unref(impl_->server);
            impl_->server = nullptr;
            return false;
        }

        impl_->loop = g_main_loop_new(impl_->loop_context, FALSE);
        if (impl_->loop == nullptr) {
            if (error_message != nullptr) {
                *error_message = "failed to create custom GMainLoop";
            }
            g_main_context_unref(impl_->loop_context);
            impl_->loop_context = nullptr;
            g_object_unref(impl_->server);
            impl_->server = nullptr;
            return false;
        }

        if (!AttachServerToContext(impl_->server, impl_->loop_context, "custom", &impl_->source_id)) {
            std::cerr << "[gst] fallback to default context for attachment\n";
            g_main_loop_unref(impl_->loop);
            impl_->loop = nullptr;
            g_main_context_unref(impl_->loop_context);
            impl_->loop_context = nullptr;

            impl_->loop = g_main_loop_new(nullptr, FALSE);
            if (impl_->loop == nullptr) {
                if (error_message != nullptr) {
                    *error_message = "failed to create default GMainLoop";
                }
                g_object_unref(impl_->server);
                impl_->server = nullptr;
                return false;
            }
            if (!AttachServerToContext(impl_->server, nullptr, "default", &impl_->source_id)) {
                if (error_message != nullptr) {
                    *error_message = "failed to attach RTSP server to any context";
                }
                g_main_loop_unref(impl_->loop);
                impl_->loop = nullptr;
                g_object_unref(impl_->server);
                impl_->server = nullptr;
                return false;
            }
        }
    } else {
        std::cerr << "[gst] MEDIA_SERVER_GST_ATTACH_CONTEXT=default forced by environment\n";
        impl_->loop = g_main_loop_new(nullptr, FALSE);
        if (impl_->loop == nullptr) {
            if (error_message != nullptr) {
                *error_message = "failed to create default GMainLoop";
            }
            g_object_unref(impl_->server);
            impl_->server = nullptr;
            return false;
        }
        if (!AttachServerToContext(impl_->server, nullptr, "default", &impl_->source_id)) {
            if (error_message != nullptr) {
                *error_message = "failed to attach RTSP server to default context";
            }
            g_main_loop_unref(impl_->loop);
            impl_->loop = nullptr;
            g_object_unref(impl_->server);
            impl_->server = nullptr;
            return false;
        }
    }

    running_.store(true);
    if (impl_->loop_context != nullptr) {
        impl_->loop_thread = std::thread([this] {
            g_main_context_push_thread_default(impl_->loop_context);
            g_main_loop_run(impl_->loop);
            g_main_context_pop_thread_default(impl_->loop_context);
        });
    } else {
        impl_->loop_thread = std::thread([this] { g_main_loop_run(impl_->loop); });
    }
    return true;
#else
    (void)port;
    (void)session_manager_;
    if (error_message != nullptr) {
        *error_message = "built without GStreamer support. Configure with -DMEDIA_SERVER_USE_GSTREAMER=ON";
    }
    return false;
#endif
}

void GStreamerRtspServer::Stop() {
    if (!running_.exchange(false)) {
        return;
    }

#if MEDIA_SERVER_USE_GSTREAMER
    if (impl_->loop != nullptr) {
        g_main_loop_quit(impl_->loop);
    }
    if (impl_->loop_thread.joinable()) {
        {recording::shutdown_probe::Scope phase("rtsp-loop-join");impl_->loop_thread.join();}
    }
    if (impl_->source_id != 0) {
        GMainContext* context_for_source = impl_->loop_context != nullptr ? impl_->loop_context : g_main_context_default();
        GSource* source = g_main_context_find_source_by_id(context_for_source, impl_->source_id);
        if (source != nullptr) {
            g_source_destroy(source);
        }
        impl_->source_id = 0;
    }
    if (impl_->loop_context != nullptr) {
        g_main_context_unref(impl_->loop_context);
        impl_->loop_context = nullptr;
    }
    if (impl_->loop != nullptr) {
        g_main_loop_unref(impl_->loop);
        impl_->loop = nullptr;
    }
    if (impl_->server != nullptr) {
        g_object_unref(impl_->server);
        impl_->server = nullptr;
    }
#endif
}

bool GStreamerRtspServer::IsRunning() const {
    return running_.load();
}

}  // namespace ingress
