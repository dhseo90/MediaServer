// 파일 용도: exact UI acceptance가 product EventRecord application 경계로 test-owned record를 저장한다.
// 동작 요약: 격리된 helper process에서 dispatch/query/queue drain을 검증하고 process 종료로 runtime state를 폐기한다.
#include "analysis/event_storage.h"
#include "analysis/event_post_dispatcher.h"
#include "analysis/re_entry_scenario.h"
#include "core/analysis_runtime_port.h"
#include "domain/strict_json.h"
#include "ingress/event_storage_application_service.h"

#include <chrono>
#include <fstream>
#include <filesystem>
#include <iostream>
#include <string>
#include <thread>

namespace {

core::AnalysisRuntimeConfig g_config;

std::string JsonEscape(const std::string& value) {
    std::string escaped;
    escaped.reserve(value.size() + 8);
    for (const char ch : value) {
        switch (ch) {
            case '\\': escaped += "\\\\"; break;
            case '"': escaped += "\\\""; break;
            case '\n': escaped += "\\n"; break;
            case '\r': escaped += "\\r"; break;
            case '\t': escaped += "\\t"; break;
            default: escaped.push_back(ch); break;
        }
    }
    return escaped;
}

struct EventRecordIdentity {
    std::string event_id;
    std::string source_id;
    std::string stream_id;
    std::string route;
    std::string status;
    std::string snapshot_path;
    std::string clip_path;
};

bool ParseMetadataIdentity(const std::string& metadata_json,
                           std::string* source_id,
                           std::string* route) {
    ingress::StrictJsonObjectDocument metadata;
    std::string parse_error;
    if (!ingress::ParseStrictJsonObjectDocument(metadata_json, &metadata, &parse_error)) {
        return false;
    }
    const auto parsed_source_id = ingress::StrictJsonStringField(metadata, "sourceId");
    const auto parsed_route = ingress::StrictJsonStringField(metadata, "route");
    if (!parsed_source_id.has_value() || parsed_source_id->empty() ||
        !parsed_route.has_value() || parsed_route->empty()) {
        return false;
    }
    *source_id = *parsed_source_id;
    *route = *parsed_route;
    return true;
}

bool ParseCanonicalRecordIdentity(const std::string& record_json,
                                  EventRecordIdentity* identity) {
    if (identity == nullptr) {
        return false;
    }
    ingress::StrictJsonObjectDocument record;
    std::string parse_error;
    if (!ingress::ParseStrictJsonObjectDocument(record_json, &record, &parse_error)) {
        return false;
    }
    const auto event_id = ingress::StrictJsonStringField(record, "eventId");
    const auto stream_id = ingress::StrictJsonStringField(record, "streamId");
    const auto status = ingress::StrictJsonStringField(record, "status");
    const auto snapshot_path = ingress::StrictJsonStringField(record, "snapshotPath");
    const auto clip_path = ingress::StrictJsonStringField(record, "clipPath");
    const auto metadata_json = ingress::StrictJsonObjectField(record, "metadata");
    if (!event_id.has_value() || event_id->empty() ||
        !stream_id.has_value() || stream_id->empty() ||
        !status.has_value() || status->empty() ||
        !ingress::StrictJsonHasTopLevelField(record, "snapshotPath") ||
        !snapshot_path.has_value() || snapshot_path->empty() ||
        !ingress::StrictJsonHasTopLevelField(record, "clipPath") ||
        !clip_path.has_value() || clip_path->empty() ||
        !metadata_json.has_value() ||
        !ParseMetadataIdentity(*metadata_json, &identity->source_id, &identity->route)) {
        return false;
    }
    identity->event_id = *event_id;
    identity->stream_id = *stream_id;
    identity->status = *status;
    identity->snapshot_path = *snapshot_path;
    identity->clip_path = *clip_path;
    return true;
}

// A와 B는 서로 다른 구역이며 실제 시나리오 엔진이 발생시킨 사건을 사용한다.
// 단계, 목적지, 트랙, 규칙과 시각은 모두 그 사건에서 얻는다.
bool ReplayReentry(ingress::EventStorageApplicationDispatchRequest* request, const std::string& port) {
    using namespace analysis;
    if (port.empty() || port.size() > 5 || port.find_first_not_of("0123456789") != std::string::npos ||
        std::stoi(port) < 1024 || std::stoi(port) > 65535) return false;
    ScenarioEngineOptions config;
    config.enabled = true;
    ScenarioEngine engine(config);
    ReEntryScenarioOptions options;
    options.enabled = true;
    options.re_entry_window_ms = 4000;
    options.target_class_tokens = {"person"};
    options.target_zone_ids = {"restricted-a"};
    options.re_entry_mode = "configured-zones";
    options.re_entry_zone_ids = {"restricted-b"};
    engine.RegisterScenario(std::make_unique<ReEntryScenario>(options));
    EventManager manager;
    SceneContext scene;
    scene.stream_id = scene.channel_id = request->source.source_key;
    TrackSceneContext track;
    track.stream_id = track.channel_id = scene.stream_id;
    track.track_id = 9;
    track.class_id = 0;
    track.class_name = "person";
    track.confidence = 0.91F;
    track.lifecycle_state = TrackLifecycleState::Active;
    track.bbox = RectF{0.1F, 0.1F, 0.2F, 0.2F};
    track.zone_state.has_observation = true;
    track.zone_state.changed = true;
    track.zone_state.previous_zone = "restricted-a";
    track.zone_state.exited_at_ms = scene.timestamp_ms = 1000;
    track.zone_state.exited_at_ns = scene.timestamp_ns = 1000000000;
    track.zone_states = {track.zone_state};
    scene.tracks = {track};
    if (!engine.Evaluate(scene, &manager).empty()) return false;
    track.zone_state = {};
    track.zone_state.has_observation = track.zone_state.is_inside_restricted_zone = true;
    track.zone_state.current_zone = "restricted-b";
    track.zone_state.entered_at_ms = scene.timestamp_ms = 2500;
    track.zone_state.entered_at_ns = scene.timestamp_ns = 2500000000LL;
    track.zone_states = {track.zone_state};
    scene.tracks = {track};
    auto events = engine.Evaluate(scene, &manager);
    if (events.size() != 1) return false;
    auto& hit = events.front();
    if (hit.track_id != 9 || hit.zone_id != "restricted-b" || hit.scenario_phase != "confirmed" ||
        hit.event_type != "re-entry" || hit.update_time_ms != 2500) return false;
    auto& record = request->events.front();
    record.rule_id = hit.rule_id;
    record.event_type = hit.event_type;
    record.scenario_name = hit.scenario_name;
    record.scenario_phase = hit.scenario_phase;
    record.track_id = hit.track_id;
    record.zone_id = hit.zone_id;
    record.score = hit.score;
    record.start_time_ms = hit.start_time_ms;
    record.update_time_ms = hit.update_time_ms;
    record.end_time_ms = hit.end_time_ms;
    request->source.pts = scene.timestamp_ns;
    AnalysisResult result;
    result.source_key = scene.stream_id;
    result.context.route = request->source.route;
    result.pts = scene.timestamp_ns;
    hit.post_enabled = true;
    hit.post_url = "http://127.0.0.1:" + port + "/reentry";
    g_config.analysis_event_post_enabled = true;
    DispatchEventPosts(result, events);
    StopEventPostDispatcher();
    const auto post = GetEventPostDispatcherSnapshot();
    return post.sent_count == 1 && !post.failed_count && !post.dropped_count && !post.queue_size;
}

int Fail(const std::string& code) {
    analysis::StopEventStorage();
    std::cerr << code << "\n";
    return 1;
}

}  // namespace

namespace core {

CommandResult RunAnalysisCommandCapture(const std::vector<std::string>& args, int timeout_ms) {
    return RunCommandCapture(args, timeout_ms);
}

const AnalysisRuntimeConfig& GetAnalysisRuntimeConfig() {
    return g_config;
}

}  // namespace core

int main(int argc, char** argv) {
    if (argc < 11 || argc > 13) {
        std::cerr << "usage: fixture-dispatch <storage> <snapshots> <clips> <event-id> "
                     "<source-id> <stream-id> <status> <event-type> <route> <scenario> [phase] [with-negative|with-page|loopback-port]\n";
        return 2;
    }

    const std::string storage_path = argv[1];
    const std::string snapshot_dir = argv[2];
    const std::string clip_dir = argv[3];
    const std::string event_id = argv[4];
    const std::string source_id = argv[5];
    const std::string stream_id = argv[6];
    const std::string status = argv[7];
    const std::string event_type = argv[8];
    const std::string route = argv[9];
    const std::string scenario = argv[10];
    if (storage_path.empty() || snapshot_dir.empty() || clip_dir.empty() ||
        event_id.empty() || source_id.empty() || stream_id.empty() ||
        status.empty() || event_type.empty() || route.empty()) {
        return Fail("FIXTURE_DISPATCH_ARGUMENT_MISSING");
    }

    g_config.analysis_event_storage_enabled = true;
    g_config.analysis_event_storage_path = storage_path;
    g_config.analysis_event_storage_max_queue = 16;
    g_config.analysis_event_storage_max_file_bytes = 0;
    g_config.analysis_event_storage_max_archives = 0;
    g_config.analysis_event_storage_max_total_bytes = 0;
    g_config.analysis_event_snapshot_hook_enabled = true;
    g_config.analysis_event_snapshot_dir = snapshot_dir;
    g_config.analysis_event_clip_hook_enabled = true;
    g_config.analysis_event_clip_dir = clip_dir;
    g_config.analysis_event_pre_event_ms = 0;
    g_config.analysis_event_post_event_ms = 0;
    g_config.analysis_event_clip_buffer_ms = 1000;


    ingress::EventStorageApplicationDispatchRequest request;
    request.source.source_key = stream_id;
    request.source.profile_key = "v390-ui-exact-fixture";
    request.source.source_kind = "test-owned-event-record";
    request.source.route = route;
    request.source.client_id = "v390-ui-exact-fixture";
    request.source.pts = 1000000;

    ingress::EventStorageApplicationDispatchEvent event;
    event.event_id = event_id;
    event.rule_id = "v390-ui-exact-fixture-rule";
    event.event_type = event_type;
    event.track_id = 1;
    event.class_id = 0;
    event.label = "person";
    event.score = 0.9F;
    event.status = status;
    event.start_time_ms = 1;
    event.update_time_ms = 1;
    event.end_time_ms = 1;
    event.scenario_name = scenario;
    if (argc >= 12 && std::string(argv[11]) != "marker-only") event.scenario_phase = argv[11];
    request.events.push_back(event);
    if (event_type == "re-entry" && (argc != 13 || !ReplayReentry(&request, argv[12])))
        return Fail("CROSS_ZONE_REPLAY_FAILED");
    request.events.front().metadata_json =
        "{\"schema\":\"media-server.v390-ui-event-record-fixture.v1\","
        "\"fixtureOwner\":\"v390-self-contained-acceptance\","
        "\"ruleId\":\"" + JsonEscape(request.events.front().rule_id) + "\","
        "\"sourceId\":\"" + JsonEscape(source_id) + "\","
        "\"route\":\"" + JsonEscape(route) + "\"}";
    // 미기록 대조군은 프레임이 없는 별도 스트림에 둔다.
    const bool pagination = argc == 13 && std::string(argv[12]) == "with-page" &&
        event_type != "re-entry" && status == "archived";
    if (event_type != "re-entry" && argc == 13 && !pagination) {
        if (std::string(argv[12]) != "with-negative") return Fail("INVALID_NEGATIVE_MODE");
        auto negative = request;
        negative.source.source_key += "-unrecorded";
        negative.events.front().event_id += "-unrecorded";
        const auto start = ingress::ObserveEventStorageForApplication();
        ingress::DispatchEventRecordsForApplication(negative);
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(3);
        while (ingress::ObserveEventStorageForApplication().stored_count == start.stored_count &&
               std::chrono::steady_clock::now() < deadline)
            std::this_thread::sleep_for(std::chrono::milliseconds(10));
        ingress::EventStorageApplicationQueryOptions missing;
        missing.event_id = negative.events.front().event_id;
        missing.evidence = "missing";
        ingress::EventStorageApplicationQueryResult result;
        std::string error;
        EventRecordIdentity marker;
        if (!ingress::QueryEventRecordsForApplication(missing, &result, &error) ||
            result.records_json.size() != 1 || !ParseCanonicalRecordIdentity(result.records_json.front(), &marker) ||
            marker.event_id != missing.event_id || marker.stream_id != negative.source.source_key ||
            std::filesystem::path(marker.snapshot_path).extension() != ".json" ||
            !std::filesystem::is_regular_file(marker.snapshot_path))
            return Fail("MISSING_MARKER_NOT_FOUND");
        missing.evidence = "snapshot";
        result = {};
        if (!ingress::QueryEventRecordsForApplication(missing, &result, &error) || result.matched_records != 0)
            return Fail("MISSING_MARKER_INCLUDED");
    }
    const auto before = ingress::ObserveEventStorageForApplication();
    const bool marker_only = argc == 12 && std::string(argv[11]) == "marker-only";
    analysis::RawVideoFrame frame;
    frame.source_key = stream_id;
    frame.width = 24;
    frame.height = 16;
    frame.format = analysis::PixelFormat::RGB;
    frame.pts = request.source.pts;
    for (int y = 0; y < frame.height; ++y)
        for (int x = 0; x < frame.width; ++x)
            frame.data.insert(frame.data.end(), {static_cast<unsigned char>(x * 10),
                static_cast<unsigned char>(y * 16), 93});
    if (!marker_only && !analysis::RecordEventFrame(stream_id, stream_id, frame)) return Fail("FRAME_NOT_RECORDED");

    EventRecordIdentity dispatched;
    dispatched.event_id = request.events.front().event_id;
    dispatched.stream_id = request.source.source_key;
    dispatched.status = request.events.front().status;
    if (!ParseMetadataIdentity(
            request.events.front().metadata_json, &dispatched.source_id, &dispatched.route)) {
        return Fail("FIXTURE_DISPATCH_REQUEST_IDENTITY_INVALID");
    }
    ingress::DispatchEventRecordsForApplication(request);

    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(3);
    ingress::EventStorageApplicationSnapshot after;
    do {
        after = ingress::ObserveEventStorageForApplication();
        if (after.queue_size == 0 && after.stored_count >= before.stored_count + 1) {
            break;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    } while (std::chrono::steady_clock::now() < deadline);
    if (after.queue_size != 0 || after.stored_count != before.stored_count + 1 ||
        after.failed_count != before.failed_count || after.dropped_count != before.dropped_count) {
        return Fail("FIXTURE_DISPATCH_QUEUE_DRAIN_FAILED");
    }

    ingress::EventStorageApplicationQueryOptions query;
    query.event_id = event_id;
    query.evidence = marker_only ? "missing" : "both";
    query.include_archives = true;
    query.limit = 2;
    ingress::EventStorageApplicationQueryResult result;
    std::string error;
    if (!ingress::QueryEventRecordsForApplication(query, &result, &error)) {
        return Fail("FIXTURE_DISPATCH_QUERY_FAILED");
    }
    if (result.records_json.size() != 1 || result.matched_records != 1) {
        return Fail("FIXTURE_DISPATCH_QUERY_CARDINALITY_MISMATCH");
    }
    const std::string& record = result.records_json.front();
    EventRecordIdentity queried;
    if (!ParseCanonicalRecordIdentity(record, &queried)) {
        return Fail("FIXTURE_DISPATCH_QUERY_STRUCTURE_INVALID");
    }
    if (dispatched.event_id != event_id ||
        dispatched.source_id != source_id ||
        dispatched.stream_id != stream_id ||
        dispatched.route != route ||
        dispatched.status != status) {
        return Fail("FIXTURE_DISPATCH_REQUEST_IDENTITY_MISMATCH");
    }
    if (queried.event_id != event_id ||
        queried.source_id != source_id ||
        queried.stream_id != stream_id ||
        queried.route != route ||
        queried.status != status) {
        return Fail("FIXTURE_DISPATCH_QUERY_IDENTITY_MISMATCH");
    }

    std::ifstream image(queried.snapshot_path, std::ios::binary);
    const std::string bytes((std::istreambuf_iterator<char>(image)), {});
    if (marker_only) {
        if (std::filesystem::path(queried.snapshot_path).extension() != ".json" ||
            std::filesystem::path(queried.clip_path).extension() != ".json" || bytes.empty())
            return Fail("OFFLINE_MARKER_INVALID");
    } else {
        const auto clip = std::filesystem::path(queried.clip_path);
        const bool jpeg = bytes.size() > 4 && bytes.compare(0, 2, "\xff\xd8") == 0 &&
                          bytes.compare(bytes.size() - 2, 2, "\xff\xd9") == 0;
        if (!jpeg || clip.filename() != "manifest.json" || !std::filesystem::is_regular_file(clip) ||
            std::filesystem::file_size(clip.parent_path() / "encoded/event-clip.webm") == 0 ||
            after.snapshot_hook_failed_count || after.clip_hook_failed_count)
            return Fail("FIXTURE_CAPTURE_BYTES_INVALID");
    }
    // 기본 사건의 단일 dispatch 영수증과 분리해 보관 파일에 두 번째 페이지를 만든다.
    constexpr int kPageRows = 24;
    if (pagination) {
        const auto end = std::chrono::steady_clock::now() + std::chrono::seconds(3);
        constexpr int kBatch = 8;
        for (int first = 0; first < kPageRows; first += kBatch) {
            auto extra = request;
            extra.events.clear();
            for (int i = first; i < first + kBatch; ++i) {
                auto row = request.events.front();
                row.event_id += "-page-" + std::to_string(i);
                extra.events.push_back(std::move(row));
            }
            ingress::DispatchEventRecordsForApplication(extra);
            const auto target = after.stored_count + first + kBatch;
            auto page = ingress::ObserveEventStorageForApplication();
            while (page.stored_count < target && std::chrono::steady_clock::now() < end) {
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
                page = ingress::ObserveEventStorageForApplication();
            }
            if (page.stored_count != target || page.queue_size || page.failed_count || page.dropped_count ||
                page.snapshot_hook_failed_count || page.clip_hook_failed_count)
                return Fail("PAGE_STORAGE_FAILED");
        }
    }
    analysis::StopEventStorage();
    std::cout << "{"
              << "\"schema\":\"media-server.v390-ui-event-record-fixture-dispatch.v1\","
              << "\"result\":\"PASS\","
              << "\"pageRows\":" << (pagination ? kPageRows : 0) << ","
              << "\"eventId\":\"" << JsonEscape(event_id) << "\","
              << "\"sourceId\":\"" << JsonEscape(source_id) << "\","
              << "\"streamId\":\"" << JsonEscape(stream_id) << "\","
              << "\"route\":\"" << JsonEscape(route) << "\","
              << "\"status\":\"" << JsonEscape(status) << "\","
              << "\"productDispatch\":{"
              << "\"sourceIdFieldPath\":\"metadata.sourceId\","
              << "\"streamIdFieldPath\":\"streamId\","
              << "\"routeFieldPath\":\"metadata.route\","
              << "\"statusFieldPath\":\"status\","
              << "\"observedEventId\":\"" << JsonEscape(dispatched.event_id) << "\","
              << "\"observedSourceId\":\"" << JsonEscape(dispatched.source_id) << "\","
              << "\"observedStreamId\":\"" << JsonEscape(dispatched.stream_id) << "\","
              << "\"observedRoute\":\"" << JsonEscape(dispatched.route) << "\","
              << "\"observedStatus\":\"" << JsonEscape(dispatched.status) << "\","
              << "\"storedDelta\":" << (after.stored_count - before.stored_count) << ","
              << "\"queueDrained\":" << (after.queue_size == 0 ? "true" : "false")
              << "},"
              << "\"canonicalQuery\":{"
              << "\"sourceIdFieldPath\":\"metadata.sourceId\","
              << "\"streamIdFieldPath\":\"streamId\","
              << "\"routeFieldPath\":\"metadata.route\","
              << "\"statusFieldPath\":\"status\","
              << "\"observedEventId\":\"" << JsonEscape(queried.event_id) << "\","
              << "\"observedSourceId\":\"" << JsonEscape(queried.source_id) << "\","
              << "\"observedStreamId\":\"" << JsonEscape(queried.stream_id) << "\","
              << "\"observedRoute\":\"" << JsonEscape(queried.route) << "\","
              << "\"observedStatus\":\"" << JsonEscape(queried.status) << "\","
              << "\"snapshotPathPresent\":true,"
              << "\"clipPathPresent\":true,"
              << "\"queryMatched\":" << result.matched_records
              << "},"
              << "\"storedDelta\":1,"
              << "\"queueDrained\":true,"
              << "\"queryMatched\":1,"
              << "\"processStateDisposed\":true"
              << "}\n";
    return 0;
}
