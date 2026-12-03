#include "analysis/raw_video_decoder.h"
#ifdef MEDIA_SERVER_NATIVE_MEMORY
#include "native_sdk_binding.h"
#endif
#include "recording/shutdown_diagnostic.h"
#include "recording/recording_resource_trace.h"
// 파일 요약: MediaServer 프로세스의 composition root 구현이다.
// 동작 요약: 설정, registry/session, RTSP/HTTP 서버를 조립하고 기존 시작·정리 순서를 보존한다.

#include "application/media_server_application.h"
#include "ingress/recording_application_service.h"
#include <limits>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <csignal>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <memory>
#include <optional>
#include <sstream>
#include <string>
#include <termios.h>
#include <thread>
#include <unistd.h>
#include <vector>

#include "analysis/analysis_session_service.h"
#include "ingress/analysis_session_lifecycle_application_adapter.h"
#include "ingress/analysis_session_read_application_adapter.h"
#include "ingress/webrtc_media_application_adapter.h"
#include "analysis/event_storage.h"
#include "app_config.h"
#include "core/resource_guard.h"
#include "core/runtime_debug_counters.h"
#include "core/session_manager.h"
#include "core/stream_key.h"
#include "core/stream_registry.h"
#include "ingress/gstreamer_rtsp_server.h"
#include "ingress/http_auth.h"
#include "ingress/webrtc_http_server.h"
#include "ingress/source_view_application_service.h"
#include "recording/gstreamer_segment_writer.h"
#include "recording/event_clip_deriver.h"
#include "recording/event_recording_bridge.h"
#include "recording/recording_catalog.h"
#include "recording/recording_startup_recovery.h"
#include "recording/recording_runtime_composition.h"
#include "recording/recording_evidence_observer.h"
#include "recording/recording_derived_job_service.h"
#include "recording/analysis_observation_projector.h"
#include "recording/recording_journal.h"
#include "recording/recording_session_service.h"
#include "recording/recording_supervisor.h"

namespace media_server::application {
namespace {

std::atomic<bool> g_running{true};
std::atomic<std::int64_t> first_stop_signal_ns{0};
static_assert(std::atomic<std::int64_t>::is_always_lock_free);
std::int64_t MonotonicNs() {
    timespec time{};
    if(::clock_gettime(CLOCK_MONOTONIC,&time)!=0)return 0;
    return static_cast<std::int64_t>(time.tv_sec)*1000000000LL+time.tv_nsec;
}


volatile std::sig_atomic_t shutdown_probe_enabled=0;
static_assert(std::atomic<bool>::is_always_lock_free);
void HandleSignal(int signal) {
    std::int64_t empty=0;
    first_stop_signal_ns.compare_exchange_strong(empty,MonotonicNs());
    if(shutdown_probe_enabled)recording::shutdown_probe::Signal(signal);
    g_running.store(false);
}

// 어느 worker가 신호를 받아도 메인 스레드가 남은 1초 전체를 자지 않도록 한다.
// 신호 처리기에 잠금이나 수명 관리가 필요한 핸들을 추가하지 않는다.
void WaitUntilMaintenanceOrStop(std::chrono::steady_clock::time_point deadline) {
    using Clock = std::chrono::steady_clock;
    while (g_running.load()) {
        const auto now = Clock::now();
        if (now >= deadline) return;
        std::this_thread::sleep_until(std::min(deadline, now + std::chrono::milliseconds(50)));
    }
}

void PrintAuthUserUsage() {
    std::cerr << R"(Usage:
  ./server.sh auth-user list
  ./server.sh auth-user add --username USER --role viewer [--display-name NAME] [--view-id VIEW] [--scope SCOPE]
  ./server.sh auth-user disable --username USER
  ./server.sh auth-user enable --username USER
  ./server.sh auth-user reset-password --username USER

Password input:
  기본은 echo 없는 prompt 입력입니다. 자동 smoke에서는 --password-stdin으로 stdin 첫 줄을 사용할 수 있습니다.
)";
}

std::optional<std::string> ArgValue(const std::vector<std::string>& args,
                                    const std::string& key) {
    for (std::size_t i = 0; i < args.size(); ++i) {
        if (args[i] == key && i + 1 < args.size()) {
            return args[i + 1];
        }
    }
    return std::nullopt;
}

bool HasArg(const std::vector<std::string>& args, const std::string& key) {
    return std::find(args.begin(), args.end(), key) != args.end();
}

std::vector<std::string> ArgValues(const std::vector<std::string>& args,
                                   const std::string& key) {
    std::vector<std::string> values;
    for (std::size_t i = 0; i < args.size(); ++i) {
        if (args[i] == key && i + 1 < args.size()) {
            values.push_back(args[i + 1]);
            ++i;
        }
    }
    return values;
}

std::string ReadSecretLine(const std::string& prompt) {
    if (isatty(STDIN_FILENO) == 0) {
        std::string value;
        std::getline(std::cin, value);
        return value;
    }

    termios old_term{};
    termios new_term{};
    if (tcgetattr(STDIN_FILENO, &old_term) != 0) {
        std::cerr << prompt;
        std::string value;
        std::getline(std::cin, value);
        return value;
    }
    new_term = old_term;
    new_term.c_lflag &= static_cast<tcflag_t>(~ECHO);
    std::cerr << prompt;
    tcsetattr(STDIN_FILENO, TCSAFLUSH, &new_term);
    std::string value;
    std::getline(std::cin, value);
    tcsetattr(STDIN_FILENO, TCSAFLUSH, &old_term);
    std::cerr << "\n";
    return value;
}

std::string ReadPasswordForCli(const std::vector<std::string>& args, bool confirm) {
    if (HasArg(args, "--password-stdin")) {
        std::string value;
        std::getline(std::cin, value);
        return value;
    }
    const std::string password = ReadSecretLine("Password to set: ");
    if (confirm) {
        const std::string again = ReadSecretLine("Confirm password: ");
        if (password != again) {
            return "";
        }
    }
    return password;
}

int PrintAuthUserResult(const ingress::auth::AuthUserResult& result) {
    std::ostream& out = result.status >= 200 && result.status < 300 ? std::cout : std::cerr;
    out << result.body << "\n";
    return result.status >= 200 && result.status < 300 ? 0 : 1;
}

ingress::WebRtcHttpRuntimeConfig BuildWebRtcHttpRuntimeConfig(const app::AppConfig& source);

int RunAuthUserCli(const std::vector<std::string>& args) {
    if (args.empty() || args[0] == "-h" || args[0] == "--help") {
        PrintAuthUserUsage();
        return args.empty() ? 1 : 0;
    }
    const auto config = BuildWebRtcHttpRuntimeConfig(app::GetAppConfig());
    const std::string command = args[0];
    const std::vector<std::string> rest(args.begin() + 1, args.end());
    if (command == "list") {
        return PrintAuthUserResult(ingress::auth::ListAuthUsers(config));
    }

    const std::string username = ArgValue(rest, "--username").value_or("");
    if (username.empty()) {
        std::cerr << "--username is required\n";
        return 1;
    }

    if (command == "add") {
        ingress::auth::UserMutation mutation;
        mutation.username = username;
        mutation.display_name = ArgValue(rest, "--display-name").value_or(username);
        mutation.role = ArgValue(rest, "--role").value_or("viewer");
        mutation.view_id = ArgValue(rest, "--view-id").value_or("");
        mutation.scopes = ArgValues(rest, "--scope");
        mutation.enabled = !HasArg(rest, "--disabled");
        mutation.has_enabled = true;
        mutation.must_change_password = !HasArg(rest, "--no-must-change");
        mutation.has_must_change_password = true;
        mutation.password = ReadPasswordForCli(rest, true);
        if (mutation.password.empty()) {
            std::cerr << "password input failed or did not match\n";
            return 1;
        }
        mutation.has_password = true;
        return PrintAuthUserResult(ingress::auth::CreateAuthUser(config, mutation));
    }
    if (command == "reset-password") {
        const std::string password = ReadPasswordForCli(rest, true);
        if (password.empty()) {
            std::cerr << "password input failed or did not match\n";
            return 1;
        }
        return PrintAuthUserResult(
            ingress::auth::ResetAuthUserPassword(config, username, password));
    }
    if (command == "disable") {
        return PrintAuthUserResult(ingress::auth::SetAuthUserEnabled(config, username, false));
    }
    if (command == "enable") {
        return PrintAuthUserResult(ingress::auth::SetAuthUserEnabled(config, username, true));
    }
    PrintAuthUserUsage();
    return 1;
}

ingress::HttpAuthMode MapHttpAuthMode(app::AuthMode mode) {
    switch (mode) {
        case app::AuthMode::Auto:
            return ingress::HttpAuthMode::Auto;
        case app::AuthMode::Off:
            return ingress::HttpAuthMode::Off;
        case app::AuthMode::Token:
            return ingress::HttpAuthMode::Token;
        case app::AuthMode::Session:
            return ingress::HttpAuthMode::Session;
    }
    return ingress::HttpAuthMode::Auto;
}

ingress::WebRtcHttpRuntimeConfig BuildWebRtcHttpRuntimeConfig(const app::AppConfig& source) {
    ingress::WebRtcHttpRuntimeConfig config;
    config.stream_route = source.stream_route;
    config.rtsp_listen_port = source.rtsp_listen_port;
    config.file_root_path = source.file_root_path;
    config.default_file_path = source.default_file_path;
    config.source_registry_path = source.source_registry_path;
    config.auth_mode = MapHttpAuthMode(source.auth_mode);
    config.auth_admin_token = source.auth_admin_token;
    config.auth_operator_token = source.auth_operator_token;
    config.auth_viewer_token = source.auth_viewer_token;
    config.auth_integrator_token = source.auth_integrator_token;
    config.auth_users_file = source.auth_users_file;
    config.auth_session_ttl_seconds = source.auth_session_ttl_seconds;
    config.auth_session_idle_timeout_seconds = source.auth_session_idle_timeout_seconds;
    config.auth_password_policy = source.auth_password_policy;
    config.auth_password_min_length = source.auth_password_min_length;
    config.auth_password_history_count = source.auth_password_history_count;
    config.auth_password_max_age_days = source.auth_password_max_age_days;
    config.auth_login_max_failures = source.auth_login_max_failures;
    config.auth_login_lockout_seconds = source.auth_login_lockout_seconds;
    config.auth_cookie_name = source.auth_cookie_name;
    config.auth_cookie_secure = source.auth_cookie_secure;
    config.ui_default_home = source.ui_default_home;
    config.enable_lab = source.enable_lab;
    config.enable_ops = source.enable_ops;
    config.enable_client = source.enable_client;
    config.webrtc_va_metadata_channel_enabled = source.webrtc_va_metadata_channel_enabled;
    config.webrtc_va_metadata_channel_label = source.webrtc_va_metadata_channel_label;
    config.webrtc_va_metadata_interval_ms = source.webrtc_va_metadata_interval_ms;
    config.webrtc_va_metadata_max_message_bytes = source.webrtc_va_metadata_max_message_bytes;
    config.webrtc_va_metadata_max_buffered_bytes = source.webrtc_va_metadata_max_buffered_bytes;
    config.webrtc_stun_server = source.webrtc_stun_server;
    config.webrtc_turn_server = source.webrtc_turn_server;
    config.webrtc_requested_ice_transport_policy = source.webrtc_requested_ice_transport_policy;
    config.webrtc_ice_transport_policy = source.webrtc_ice_transport_policy;
    config.analysis_registry_path = source.analysis_registry_path;
    config.analysis_event_snapshot_dir = source.analysis_event_snapshot_dir;
    config.analysis_event_clip_dir = source.analysis_event_clip_dir;
    config.analysis_tracking_lost_buffer_frames = source.analysis_tracking_lost_buffer_frames;
    config.analysis_tracking_iou_weight = source.analysis_tracking_iou_weight;
    config.analysis_tracking_distance_weight = source.analysis_tracking_distance_weight;
    config.analysis_tracking_direction_weight = source.analysis_tracking_direction_weight;
    config.analysis_tracking_class_weight = source.analysis_tracking_class_weight;
    config.analysis_tracking_min_association_score = source.analysis_tracking_min_association_score;
    config.analysis_tracking_smoothing_alpha = source.analysis_tracking_smoothing_alpha;
    config.analysis_tracking_close_object_guard_mode = source.analysis_tracking_close_object_guard_mode;
    config.analysis_tracking_close_object_distance_ratio = source.analysis_tracking_close_object_distance_ratio;
    config.analysis_tracking_close_object_overlap_threshold = source.analysis_tracking_close_object_overlap_threshold;
    config.analysis_tracking_close_object_low_margin_threshold = source.analysis_tracking_close_object_low_margin_threshold;
    config.analysis_tracking_center_jump_penalty = source.analysis_tracking_center_jump_penalty;
    config.analysis_tracking_close_object_min_score_boost = source.analysis_tracking_close_object_min_score_boost;
    config.analysis_tracking_close_object_max_diagnostics = source.analysis_tracking_close_object_max_diagnostics;
    config.analysis_appearance_enabled = source.analysis_appearance_enabled;
    config.analysis_appearance_extractor = source.analysis_appearance_extractor;
    config.analysis_appearance_model_path = source.analysis_appearance_model_path;
    config.analysis_appearance_model_sha256 = source.analysis_appearance_model_sha256;
    config.analysis_appearance_model_provenance = source.analysis_appearance_model_provenance;
    config.analysis_appearance_input_width = source.analysis_appearance_input_width;
    config.analysis_appearance_input_height = source.analysis_appearance_input_height;
    config.analysis_appearance_max_embedding_dim = source.analysis_appearance_max_embedding_dim;
    config.analysis_appearance_log_enabled = source.analysis_appearance_log_enabled;
    config.analysis_appearance_async_enabled = source.analysis_appearance_async_enabled;
    config.analysis_appearance_max_queue = source.analysis_appearance_max_queue;
    config.analysis_appearance_global_max_queue = source.analysis_appearance_global_max_queue;
    config.analysis_appearance_per_stream_rate_limit_ms = source.analysis_appearance_per_stream_rate_limit_ms;
    config.analysis_appearance_max_job_age_ms = source.analysis_appearance_max_job_age_ms;
    config.youtube_source_build_enabled = app::kYouTubeSourceBuildEnabled;
    config.runtime_debug_snapshot_json = [] { return core::runtime_debug::SnapshotJson(); };
    config.build_stream_key = [](int kind, const std::string& locator) {
        if (kind < static_cast<int>(media::SourceSpec::Kind::Rtsp) ||
            kind > static_cast<int>(media::SourceSpec::Kind::Youtube)) {
            return std::string();
        }
        return core::BuildStreamKey(
            media::SourceSpec{static_cast<media::SourceSpec::Kind>(kind), locator});
    };
    return config;
}

}  // namespace

static int RunApplicationOwned(int argc, char** argv, ValidationController* validation,
                               recording::StopContext::Clock::time_point& shutdown_deadline) {
    if (argc > 1 && std::string(argv[1]) == "auth-user") {
        std::vector<std::string> args;
        for (int i = 2; i < argc; ++i) {
            args.emplace_back(argv[i]);
        }
        return RunAuthUserCli(args);
    }

#ifdef MEDIA_SERVER_NATIVE_MEMORY
    if (!NativeSdkBound()) {
        std::cerr << "Native memory SDK binding failed\n";
        return 1;
    }
#endif
    auto config = app::GetAppConfig();
    if(validation) config.packet_admission = core::PacketAdmissionOptions::ValidationProfile01();
    const std::uint16_t rtsp_port = config.rtsp_listen_port;
    const std::string& rtsp_address = config.rtsp_listen_address;
    const std::uint16_t http_port = config.http_listen_port;
    const std::string& http_address = config.http_listen_address;
    std::string default_file_token = std::filesystem::path(config.default_file_path).filename().string();
    if (default_file_token.empty()) {
        default_file_token = config.default_file_path;
    }

    std::cout << "media-server skeleton (C++)\n";
    std::cout << "default route: /" << config.stream_route << "\n";

    // registry/WHIP가 같은 서비스 예산을 보유한다. 역순 소멸 시 실제 Owner가 먼저 반환된다.
    auto packet_admission = std::make_shared<core::PacketAdmissionService>(config.packet_admission);
    core::StreamRegistry registry(packet_admission);
    core::ResourceGuard resource_guard(config.max_sessions, config.max_streams);
    core::SessionManager session_manager(registry, resource_guard);

    const std::filesystem::path recording_root(config.recording_storage_root);
    recording::RecordingResourceTrace recording_resource_trace; // destroyed after storage and all its consumers
    recording::RecordingRuntimeStorage recording_storage(recording_root);
    std::string recording_error;
    if (!recording_storage.Open(&recording_error)) {
        std::cerr << "recording catalog open failed: " << recording_error << "\n";
        return 1;
    }
    if(!recording_resource_trace.Bind(recording_storage.catalog().SearchResidency(),recording_storage.catalog().ScratchResidency())) {
        std::cerr << "recording resource trace setup failed\n";return 1;
    }
    const auto finish_recording_storage=[&](){
        std::string detail;
        const bool before=recording_resource_trace.Emit("before-Finish");
        const bool finished=recording_storage.Finish(&detail);
        const bool after=recording_resource_trace.Emit("after-Finish");
        if(finished)return before&&after;
        std::cerr << "recording shutdown: " << detail << '\n';return false;
    };
    auto& recording_journal=recording_storage.journal();
    auto& recording_catalog=recording_storage.catalog();
    recording::RetentionCoordinator::Options retention_options;
    retention_options.reserved_free_bytes = config.recording_reserved_free_bytes;
    retention_options.media_root = recording_root;
    recording::RetentionCoordinator recording_retention(
        recording_catalog,
        [&recording_root](std::uint64_t* free_bytes, std::string* error) {
            std::error_code fs_error;
            const auto space = std::filesystem::space(recording_root, fs_error);
            if (fs_error) {
                if (error != nullptr) *error = fs_error.message();
                return false;
            }
            *free_bytes = space.available;
            if (error != nullptr) error->clear();
            return true;
        },
        [&recording_root](const std::filesystem::path& path, std::string* error) {
            return recording::RemoveContainedMediaFile(recording_root, path, error);
        },
        retention_options);
    recording::RecordingStartupRecoveryReport startup_recovery;
    recording::DerivedJobService derived_job_service(recording_catalog,recording_journal,{recording_root,30000,{}});
    const auto recovery_now_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::system_clock::now().time_since_epoch()).count();
    if (!recording::RecoverRuntimeRecordingAtStartup(recording_catalog, recording_retention,&derived_job_service,
            recording_root, recovery_now_ms, &startup_recovery, &recording_error)) {
        // 외부 URL이나 파일 경로를 노출하지 않는 고정 단계 진단.
        std::cerr << "recording startup recovery failed: stage=" << startup_recovery.failed_stage << "\n";
        (void)finish_recording_storage();return 1;
    }
    std::cout << "recording startup recovery complete: deleted=" << startup_recovery.deletions_completed
              << " recovered=" << startup_recovery.ready.recovered
              << " inspected=" << startup_recovery.inspected
              << " corrupt=" << startup_recovery.corrupt << "\n";
    recording::RecordingSessionService recording_sessions(
        session_manager,
        recording_catalog,
        [&config, &recording_retention,&recording_storage] {
            auto options=recording_storage.WriterOptions(
                static_cast<std::int64_t>(config.recording_segment_duration_seconds) * 1000);
            options.validation_file_evidence_v2=config.packet_admission.validation_vp01;
            options.admit_segment = [&recording_retention](
                                        const std::string& channel_id,
                                        std::uint64_t minimum_segment_bytes) {
                const auto now_ms = std::chrono::duration_cast<std::chrono::milliseconds>(
                                        std::chrono::system_clock::now().time_since_epoch())
                                        .count();
                const auto admission = recording_retention.AdmitContinuousWrite(
                    channel_id, minimum_segment_bytes, now_ms, []{return !g_running.load();});
                return recording::SegmentAdmissionDecision{
                    admission.allowed,
                    admission.start_new_epoch,
                    admission.reserved_bytes,
                    admission.stop_contended,
                };
            };
            options.allocate_body_disk = [&recording_retention](int directory, std::uint64_t bytes, const std::function<bool()>& cancelled, const std::function<bool()>& allocate) {
                return recording_retention.AllocateTemporaryBody(directory, bytes, cancelled, allocate);
            };
            options.report_segment_progress = [&recording_retention](
                                                  const std::string& channel_id,
                                                  std::uint64_t written_bytes) {
                recording_retention.UpdateContinuousWriteProgress(
                    channel_id, written_bytes);
            };
            options.complete_reservation = [&recording_retention](const std::string& channel_id,
                                                                  recording::ReservationCompletion completion) {
                if(completion.disposition==recording::ReservationDisposition::Release) {
                    recording_retention.CompleteContinuousWrite(channel_id,completion.bytes);return true;
                }
                return recording_retention.RetainFailedContinuousWrite(channel_id);
            };
            return std::make_unique<recording::GStreamerSegmentWriter>(std::move(options));
        });
    recording::RecordingSupervisor recording_supervisor(
        config,
        ingress::SourceViewApplicationService::Instance(),
        recording_sessions,
        recording_retention,
        config.stream_route);
    std::shared_ptr<recording::AnalysisObservationProjector> observation_projector;
    std::shared_ptr<recording::RecordingEvidenceObserver> recording_evidence;
    if (config.recording_enabled) {
        recording::AnalysisObservationProjector::Options options;
        options.interval_ms = config.recording_observation_interval_ms;
        options.use_consumer_references=true;
        options.resolve_context = [&recording_sessions](const std::string& stream_key, std::int64_t) {
            analysis::AnalysisObservationContext context;
            if (const auto channel = recording_sessions.ResolveRecordingChannel(stream_key)) {
                context.source_id = *channel;
                context.channel_id = *channel;
            }
            return context;
        };
        observation_projector = std::make_shared<recording::AnalysisObservationProjector>(recording_catalog, std::move(options));
        recording_evidence=std::make_shared<recording::RecordingEvidenceObserver>(observation_projector);
        std::weak_ptr<recording::AnalysisObservationProjector> weak = observation_projector;
        recording_sessions.SetFinalizedObserver([weak] { if (auto projector = weak.lock()) projector->NotifyFinalized(); });
        analysis::SetEventObservationObserver([weak](const auto& result, const auto& record, const auto& event) {
            if (auto projector = weak.lock())
                projector->OnEvent(result, record.event_id, record.track_id, record.zone_id, record.line_id,
                                   event.rule_id, ""); // scenario_name은 scenario ID로 추정하지 않는다.
        });
    }
    analysis::AnalysisSessionService analysis_sessions(session_manager, recording_evidence);
    const auto stop_observations = [&] {
        analysis::SetEventObservationObserver({});
        recording_sessions.SetFinalizedObserver({});
        if(recording_evidence)recording_evidence->Stop();
        if (observation_projector) observation_projector->StopAndDrain();
    };
    auto analysis_session_lifecycle =
        ingress::MakeAnalysisSessionLifecycleApplicationAdapter(analysis_sessions);
    auto analysis_session_reads =
        ingress::MakeAnalysisSessionReadApplicationAdapter(analysis_sessions);
    auto webrtc_media_sessions =
        ingress::MakeWebRtcMediaApplicationAdapter(session_manager);
    session_manager.SetAuxiliaryStreamRuntimeProvider(
        [&analysis_sessions] { return analysis_sessions.AuxiliaryStreamRuntimeSnapshot(); });
    // 두 transport와 runtime accounting은 같은 analysis service를 공유해 tap 수명과 source fan-out을 일치시킨다.
    ingress::GStreamerRtspServer gst_rtsp_server(session_manager, analysis_sessions);
    const auto webrtc_http_runtime_config = BuildWebRtcHttpRuntimeConfig(config);
    recording::RecordingReadService recording_reads(recording_catalog, config.analysis_event_clip_dir);
    ingress::EvidenceApplicationService evidence_packages(recording_catalog, recording_reads,
        config.evidence_enabled && config.recording_enabled, recording_root / "evidence-packages", config.recording_reserved_free_bytes);
    recording::VaReviewProviderOptions review_provider;
    review_provider.enabled=config.va_review_enabled && config.evidence_enabled && config.recording_enabled;
    review_provider.local_endpoint=config.va_review_local_endpoint;
    review_provider.local_model=config.va_review_local_model;
    review_provider.ca_file=config.va_review_ca_file;
    if(review_provider.enabled){
        if(const char* token=std::getenv("MEDIA_SERVER_VA_REVIEW_BEARER_TOKEN"))review_provider.bearer_token=token;
    }
    ingress::VaReviewApplicationService va_reviews(recording_root,review_provider.enabled,review_provider,
        config.recording_reserved_free_bytes,{},std::chrono::minutes(5),recording_catalog.SearchResidency(),recording_catalog.ScratchResidency());
    ingress::VisualSearchApplicationService::Options visual_options;
    visual_options.enabled = config.visual_search_enabled;
    visual_options.model_directory = config.visual_search_model_directory;
    visual_options.cache_directory = (recording_root / "visual-cache").string();
    visual_options.scan_seconds = config.visual_search_scan_seconds;
    visual_options.sample_seconds = config.visual_search_sample_seconds;
    if(config.analysis_event_storage_enabled&&config.analysis_event_snapshot_hook_enabled)
        visual_options.snapshot_directory=config.analysis_event_snapshot_dir;
    ingress::VisualSearchApplicationService visual_search(recording_catalog, recording_reads, visual_options,
        [](auto* channels) {
            std::vector<ingress::SourceViewApplicationService::SourceRecord> sources;
            std::vector<ingress::SourceViewApplicationService::PublishedViewRecord> views;
            if (!ingress::SourceViewApplicationService::Instance().Snapshot(&sources,&views,nullptr)) return false;
            // 수집 off인 기존 채널의 과거 녹화도 기존 scope 안에서 검색한다.
            for (const auto& source : sources) channels->push_back(source.source_id);
            return true;
        });
    ingress::RecordingApplicationService recording_api(
        recording_reads, recording_catalog, config.recording_enabled,
        [&recording_sessions, &recording_retention](const auto& catalog_status, auto* output) {
            std::vector<ingress::SourceViewApplicationService::SourceRecord> sources;
            std::vector<ingress::SourceViewApplicationService::PublishedViewRecord> views;
            if (!ingress::SourceViewApplicationService::Instance().Snapshot(&sources, &views, nullptr)) return false;
            for (const auto& source : sources) {
                ingress::RecordingChannelStatus status;
                status.channel_id = source.source_id;
                status.display_name = source.display_name;
                status.enabled = source.enabled && source.recording.enabled;
                status.active = recording_sessions.IsChannelRecording(source.source_id);
                status.storage_blocked = recording_retention.ChannelStatus(source.source_id).storage_blocked;
                status.continuous_max_bytes = source.recording.continuous_max_bytes;
                status.event_max_bytes = source.recording.event_max_bytes;
                const auto usage=catalog_status.channels.find(source.source_id);
                if(usage!=catalog_status.channels.end()){
                    status.continuous_bytes=usage->second.continuous_bytes;
                    status.event_bytes=usage->second.event_bytes;
                }
                output->push_back(std::move(status));
            }
            return true;
        }, [observation_projector] {
            return observation_projector ? observation_projector->GetStatus() : recording::AnalysisObservationProjector::Status{};
        }, &visual_search, &evidence_packages, &va_reviews);
    ingress::WebRtcHttpServer webrtc_http_server(
        *webrtc_media_sessions,
        *analysis_session_lifecycle,
        *analysis_session_reads,
        webrtc_http_runtime_config,
        &recording_api);
    // worker의 현재 세션 조회 closure가 HTTP impl을 참조하므로 모든 반환/예외에서 먼저 join한다.
    struct ReviewLifetime { ingress::VaReviewApplicationService& service; ~ReviewLifetime(){service.Stop();} } review_lifetime{va_reviews};

    // 외부 ingress를 열기 전에 recording bridge를 등록해야 시작 직후 이벤트도
    // bounded EventStorage queue보다 먼저 durable link를 얻는다.
    std::shared_ptr<recording::GStreamerEventClipDeriver> event_clip_deriver;
    std::shared_ptr<recording::CatalogEventRecordingBridge> event_recording_bridge;
    if (config.recording_enabled) {
        event_clip_deriver = std::make_shared<recording::GStreamerEventClipDeriver>(recording_catalog.ScratchResidency());
        recording::CatalogEventRecordingBridge::Options bridge_options;
        bridge_options.output_root = recording_root;
        bridge_options.use_consumer_references=true;
        bridge_options.use_runtime_stream_identity=true;
        bridge_options.derived_service=&derived_job_service;
        bridge_options.derived_options=recording::RecordingRuntimeEventBudget(
            static_cast<std::int64_t>(config.recording_segment_duration_seconds)*1000,config.analysis_event_post_event_ms);
        const char* selection_trace = std::getenv("MEDIA_SERVER_VERIFY_RECORDING_SELECTION_TRACE");
        if (selection_trace && std::string(selection_trace) == "1") {
            bridge_options.derived_options.diagnostic = [](const auto& reference, const auto& diagnostic) {
                const auto safe = recording::SerializeDerivedEventAttemptDiagnostic(reference, diagnostic);
                std::cerr << ("[recording-selection-attempt] " + safe + "\n");
            };
        }
        std::weak_ptr<recording::RecordingEvidenceObserver> weak_evidence=recording_evidence;
        bridge_options.derived_options.latest_evidence=[weak_evidence](const auto& reference) {
            if(auto observer=weak_evidence.lock())return observer->Latest(reference);
            return recording::DerivedEventEvidenceUpdate{};
        };
        bridge_options.resolve_recording_channel = [&recording_sessions](const std::string& key) {
            return recording_sessions.ResolveRecordingChannel(key);
        };
        bridge_options.finalization_grace_ms =
            static_cast<std::int64_t>(config.recording_segment_duration_seconds) * 1000 + 1000;
        event_recording_bridge =
            std::make_shared<recording::CatalogEventRecordingBridge>(
                recording_catalog, recording_retention, *event_clip_deriver,
                std::move(bridge_options));
        analysis::SetEventRecordingBridge(event_recording_bridge);
    }

    // 관리 복구와 observer/bridge 구성이 끝난 뒤에만 녹화 생산자를 시작한다.
    if (!recording_supervisor.Start(&recording_error)) {
        std::cerr << "recording supervisor start failed: " << recording_error << "\n";
        if(event_recording_bridge)event_recording_bridge->StopAndDrain();
        analysis::SetEventRecordingBridge(nullptr);
        stop_observations();
        (void)finish_recording_storage();return 1;
    }

    std::string server_error;
    const bool rtsp_server_started = gst_rtsp_server.Start(rtsp_port, &server_error);
    if (!rtsp_server_started) {
        std::cerr << "gstreamer rtsp server started: no\n";
        std::cerr << "reason: " << server_error << "\n";
        if(event_recording_bridge)event_recording_bridge->StopAndDrain();
        recording_supervisor.Stop();
        analysis_sessions.Shutdown();
        analysis::StopEventStorage();
        analysis::SetEventRecordingBridge(nullptr);
        stop_observations();
        (void)finish_recording_storage();return 1;
    }

    std::string http_error;
    const bool http_server_started = webrtc_http_server.Start(http_address, http_port, &http_error);
    if (!http_server_started) {
        std::cerr << "webrtc http server started: no\n";
        std::cerr << "reason: " << http_error << "\n";
        gst_rtsp_server.Stop();
        if(event_recording_bridge)event_recording_bridge->StopAndDrain();
        recording_supervisor.Stop();
        analysis_sessions.Shutdown();
        analysis::StopEventStorage();
        analysis::SetEventRecordingBridge(nullptr);
        stop_observations();
        (void)finish_recording_storage();return 1;
    }

    std::cout << "gstreamer rtsp server started: yes\n";
    std::cout << "webrtc http server started: yes\n";
    std::cout << "listen: rtsp://" << rtsp_address << ":" << rtsp_port << "/" << config.stream_route << "\n";
    std::cout << "ops console: http://" << http_address << ":" << http_port << "/ops/home\n";
    std::cout << "client live: http://" << http_address << ":" << http_port << "/client/live\n";
    std::cout << "recording catalog: " << recording_catalog.catalog_mode()
              << " (enabled=" << (config.recording_enabled ? "yes" : "no") << ")\n";
    std::cout << "file test url: rtsp://" << rtsp_address << ":" << rtsp_port << "/" << config.stream_route
              << "?file=" << default_file_token << "\n";
    std::cout << "running... (SIGINT/SIGTERM to stop)\n";

    shutdown_probe_enabled=recording::shutdown_probe::Enabled()?1:0;
    std::signal(SIGINT, HandleSignal);
    std::signal(SIGTERM, HandleSignal);

    // signal handler에서는 플래그만 바꾸고 실제 Stop은 main thread에서 순서대로 수행한다.
    bool recording_resource_trace_ok=true, validation_failed=false;
    ValidationContext validation_context{registry,session_manager,analysis_sessions,recording_sessions,recording_catalog,packet_admission};
    try {
        if(validation)validation->Ready(validation_context);
        using Clock = std::chrono::steady_clock;
        auto next_maintenance = Clock::now();
        while (g_running.load()) {
            if (Clock::now() >= next_maintenance) {
                session_manager.ProcessAdmissionFailures();
                analysis_sessions.ProcessAdmissionFailures();
                recording_sessions.ProcessAdmissionFailures();
                if(validation && !validation->Tick(validation_context))break;
                next_maintenance = Clock::now() + std::chrono::seconds(1);
            }
            if(recording::memory_diagnostic::Enabled()&&recording_resource_trace.Due())visual_search.ObserveMemory();
            if(!recording_resource_trace.Poll()){recording_resource_trace_ok=false;break;}
            // 신호 확인 사이에는 입장 실패 처리·검증·계측을 추가로 호출하지 않는다.
            WaitUntilMaintenanceOrStop(std::min(next_maintenance, recording_resource_trace.NextSample()));
        }
    } catch(const std::exception& error) {
        validation_failed=true;std::fprintf(stderr,"[validation-first-failure] %s\n",error.what());
    } catch(...) { validation_failed=true;std::fprintf(stderr,"[validation-first-failure] unknown\n"); }
    if(validation) {
        try {validation->Stopping(validation_context);}
        catch(...) {validation_failed=true;std::fprintf(stderr,"[validation-cleanup-failure] controller\n");}
    }

    const auto signal_time=first_stop_signal_ns.load();
    const auto elapsed=signal_time ? std::max<std::int64_t>(0,MonotonicNs()-signal_time) : 0;
    const auto stop_context=std::make_shared<const recording::StopContext>(
        recording::StopContext::Clock::now()+std::chrono::seconds(5)-std::chrono::nanoseconds(elapsed));
    shutdown_deadline = stop_context->deadline;
    recording_supervisor.BeginStop(stop_context);
    recording::shutdown_probe::Scope stop_scope("main-stop");
    {recording::shutdown_probe::Scope phase("evidence-stop");evidence_packages.Stop();}
    {recording::shutdown_probe::Scope phase("review-stop");va_reviews.Stop();}
    {recording::shutdown_probe::Scope phase("http-stop");webrtc_http_server.Stop();}
    {recording::shutdown_probe::Scope phase("visual-stop");visual_search.Stop();}
    if(recording::memory_diagnostic::Enabled())visual_search.ObserveMemory();
    {recording::shutdown_probe::Scope phase("rtsp-stop");gst_rtsp_server.Stop();}
    {recording::shutdown_probe::Scope phase("event-bridge-stop");if(event_recording_bridge)event_recording_bridge->StopAndDrain();}
    recording::RecorderStopResult recorder_stop;
    {recording::shutdown_probe::Scope phase("recording-supervisor-stop");recorder_stop=recording_supervisor.Stop(stop_context);}
    // 실패를 먼저 게시한다. 실제 종료 전에는 Writer/Storage의 수명을 끝내지 않는다.
    if(!recorder_stop.Succeeded()) {
        std::fprintf(stderr,"[shutdown-failed] recorder=%s unfinished=%zu\n",recording::StopOutcomeName(recorder_stop.outcome),recorder_stop.unfinished);
        recording_supervisor.JoinOwned();
    }
    {recording::shutdown_probe::Scope phase("analysis-stop");analysis_sessions.Shutdown();}
    {recording::shutdown_probe::Scope phase("event-storage-stop");analysis::StopEventStorage();}
    analysis::SetEventRecordingBridge(nullptr);
    {recording::shutdown_probe::Scope phase("observations-stop");stop_observations();}
    session_manager.SetAuxiliaryStreamRuntimeProvider({});
    {recording::shutdown_probe::Scope phase("storage-finish");if(!finish_recording_storage()||!recording_resource_trace_ok)return 1;}
    if (stop_context->Expired()) {
        std::fputs("[shutdown-failed] shared stop deadline expired\n", stderr);
        return 1;
    }
    if(!recorder_stop.Succeeded() || validation_failed)return 1;
    return 0;
}

static int RunApplication(int argc, char** argv, ValidationController* validation) {
    recording::StopContext::Clock::time_point deadline{};
    const int result = RunApplicationOwned(argc, argv, validation, deadline);
    const bool decoders_returned = analysis::AnalysisDecoderRetirementsComplete();
    if (!decoders_returned)
        std::fputs("[shutdown-failed] analysis decoder retirement unconfirmed\n", stderr);
#ifdef MEDIA_SERVER_NATIVE_MEMORY
    // Registry와 각 source가 내려간 뒤 남은 원래 종료 기한만 외부 세대 회수에 쓴다.
    const auto now = recording::StopContext::Clock::now();
    const uint32_t remaining = deadline > now
        ? static_cast<uint32_t>(std::chrono::duration_cast<std::chrono::milliseconds>(deadline - now).count())
        : 0;
    const bool remote_returned = ms_native_remote_wait_v1(remaining);
    const bool backing_returned = ms_native_backing_release_ok_v1();
    if (!remote_returned)
        std::fputs("[shutdown-failed] WebRTC HTTP remote retirement unconfirmed\n", stderr);
    if (!backing_returned)
        std::fputs("[shutdown-failed] native memory mapping release unconfirmed\n", stderr);
    if ((!remote_returned || !backing_returned) && result == 0) return 1;
#endif
    return result == 0 && !decoders_returned ? 1 : result;
}

int RunMediaServerApplication(int argc,char** argv) { return RunApplication(argc,argv,nullptr); }
int RunMediaServerValidationApplication(int argc,char** argv,ValidationController& controller) {
    return RunApplication(argc,argv,&controller);
}
}  // namespace media_server::application
