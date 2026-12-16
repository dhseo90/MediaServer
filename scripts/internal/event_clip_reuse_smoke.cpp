// 파일 요약: 같은 원본을 쓰는 연속 사건의 인코딩 재사용과 사건별 저장을 검사한다.
// 동작 요약: 제품과 같은 옵션으로 이 파일을 event_storage.cpp 대신 컴파일하고
// 나머지 runtime을 링크한다. 인자로 아직 없는 전용 출력 디렉터리를 받는다.
#include "analysis/snapshot_encoder.h"
#include <gst/gst.h>
#include <gst/app/gstappsrc.h>
#include <cstring>
#include <atomic>
#include <chrono>
#include <thread>
#include <sys/wait.h>
#include <iostream>

// 이 번역 단위의 WebM 파이프라인 생성 호출과 프레임 JPEG 호출만 센다.
namespace {
int webm_encodes = 0;
int frame_encodes = 0;
int raw_inputs = 0;
bool fail_next_mux = false;
std::atomic<bool> hold_publish{false};
GstFlowReturn ObservePush(GstAppSrc* source, GstBuffer* buffer) {
    auto* caps = gst_app_src_get_caps(source);
    if (gst_structure_has_name(gst_caps_get_structure(caps, 0), "video/x-raw")) ++raw_inputs;
    gst_caps_unref(caps);
    return gst_app_src_push_buffer(source, buffer);
}
GstElement* ObservePipeline(const char* description, GError** error) {
    if (std::strstr(description, "vp8enc")) {
        ++webm_encodes;
        const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(5);
        while (hold_publish && std::chrono::steady_clock::now() < deadline)
            std::this_thread::sleep_for(std::chrono::milliseconds(1));
    }
    if (fail_next_mux && !std::strstr(description, "vp8enc")) {
        fail_next_mux = false;
        return nullptr;
    }
    return gst_parse_launch(description, error);
}
}

// 같은 번역 단위에서 실제 JPEG 호출을 세고 한 번만 실패시켜 대체 인코더의 재시도를 확인한다.
namespace analysis {
namespace {
int snapshot_encodes = 0;
bool fail_next_snapshot = false;
bool ObserveJpeg(const RawVideoFrame& frame, int quality, EncodedImage* output, std::string* error) {
    if (quality == 80) ++frame_encodes;
    if (quality == 85) {
        ++snapshot_encodes;
        if (fail_next_snapshot) {
            fail_next_snapshot = false;
            *error = "fixture JPEG unavailable";
            return false;
        }
    }
    return EncodeJpeg(frame, quality, output, error);
}
}
}
#define gst_app_src_push_buffer ObservePush
#define gst_parse_launch ObservePipeline
#define EncodeJpeg ObserveJpeg
#include "../../src/analysis/event_storage.cpp"
#undef EncodeJpeg
#undef gst_parse_launch
#undef gst_app_src_push_buffer

#include <cstdlib>
#include <stdexcept>

namespace {
void Check(bool ok, const std::string& message) {
    if (!ok) throw std::runtime_error(message);
}

std::string Read(const std::filesystem::path& file) {
    std::ifstream input(file, std::ios::binary);
    Check(input.good(), "missing artifact");
    return {std::istreambuf_iterator<char>(input), std::istreambuf_iterator<char>()};
}

// 별도 디코더에서 각 단색 원본의 밝기와 10 FPS 재생 시각을 순서대로 대조한다.
void CheckPlayback(const std::filesystem::path& file, const std::vector<int>& levels) {
    const auto bytes = Read(file);
    std::size_t index = 0;
    auto inspect = [&](GstSample* sample, const GstMapInfo& map) {
        if (index >= levels.size() || map.size < 32 * 32) return false;
        if (GST_BUFFER_PTS(gst_sample_get_buffer(sample)) != index * 100 * GST_MSECOND) return false;
        // 제한 범위 휘도와 손실 인코딩의 반올림을 허용한다.
        if (std::abs(int(map.data[0]) - levels[index]) > 18) return false;
        ++index;
        return true;
    };
    std::string error;
    const analysis::ClipInputs input{{reinterpret_cast<const unsigned char*>(bytes.data()), bytes.size()}};
    const bool ok = analysis::RunClipPipeline(
        "matroskademux ! vp8dec ! videoconvert ! video/x-raw,format=GRAY8",
        "video/webm", 10, input, inspect, &error);
    Check(ok && index == levels.size(), "decoded order, count or PTS differs " + error);
}

// 접수 시점의 창을 유지하고 새 세대 또는 역행 뒤에는 이전 창을 더 채우지 않는다.
void CheckFrameLifetime() {
    using namespace analysis;
    EventRecord marker;
    marker.snapshot_path = "absent.snapshot.json";
    marker.clip_path = "absent.clip.json";
    marker.bbox_crop_path = "absent.bbox-crop.json";
    const auto refs = BuildVlmEvidenceRefsJson(marker);
    Check(refs.find("\"available\":true") == std::string::npos &&
          refs.find(marker.clip_path) != std::string::npos, "marker presented as media or lost");
    ParsedEventRecordLine parsed;
    parsed.snapshot_path = marker.snapshot_path;
    parsed.clip_path = marker.clip_path;
    EventRecordQueryOptions query;
    query.evidence = "any";
    Check(!EventRecordMatchesQuery(parsed, query), "marker matched evidence query");
    query.evidence = "missing";
    Check(EventRecordMatchesQuery(parsed, query), "marker hidden from missing query");
    // 실제 미기록 표식에 대한 제품의 자료별 가용성 값을 보존한다.
    std::cout << "missing-event-refs=" << refs << std::endl;
    EventFrameBuffer buffer;
    RawVideoFrame frame;
    frame.width = frame.height = 2;
    frame.format = PixelFormat::RGB;
    frame.data.assign(12, 1);
    auto add = [&](int ms, const char* generation) {
        frame.pts = ms * 1000000LL;
        frame.source_association = {SourceAssociationQuality::TimestampMatch,
            OriginalSampleIdentity{generation, 1, 1, "video", static_cast<std::uint64_t>(frame.pts)}};
        return buffer.Record("epochs", "epochs", frame);
    };
    EventRecord event;
    event.stream_id = event.channel_id = "epochs";
    event.update_time_ms = 500;
    AnalysisResult result;
    frame.pts = 500000900;
    result.observation_namespace = "tap-a";
    result.event_frame_epoch = buffer.Record("epochs", "epochs", frame, "tap-a");
    auto original = buffer.Capture(event, result, 100, 5000, 5000);
    buffer.Record("epochs", "epochs", frame, "tap-b");
    Check(!original->sealed && original->frames.size() == 1, "parallel tap entered capture");
    frame.pts -= 1;
    const auto rewind = buffer.Record("epochs", "epochs", frame, "tap-a");
    Check(original->sealed && rewind != result.event_frame_epoch, "sub-ms rewind mixed epochs");
    result.event_frame_epoch = rewind;
    auto ending = buffer.Capture(event, result, 100, 5000, 5000);
    buffer.End("tap-a");
    Check(ending->sealed && ending->frames.size() == 1, "tap stop lost accepted window");
    result.observation_namespace = "tap-c";
    result.event_frame_epoch = buffer.Record("epochs", "epochs", frame, "tap-c");
    Check(buffer.Capture(event, result, 100, 0, 0)->frames.size() == 1, "restart reused old tap");
    result.observation_namespace.clear();
    result.event_frame_epoch = add(500, "a");
    auto first = buffer.Capture(event, result, 100, 5000, 5000);
    add(600, "a");
    const auto changed = add(600, "b");
    Check(first->sealed && changed != result.event_frame_epoch, "generation did not seal");
    Check(FrameStreamEpochId(event, changed) != FrameStreamEpochId(event, result.event_frame_epoch),
          "persisted FrameRef reused a prior generation");
    result.event_frame_epoch = changed;
    auto second = buffer.Capture(event, result, 100, 5000, 5000);
    const auto loop = add(400, "b");
    Check(second->sealed && loop != changed, "PTS reversal did not seal");
    for (int i = 0; i < 220; ++i) add(700+i, "b");
    StorageCosts costs;
    auto saved = buffer.Finish(*first, costs);
    Check(saved.size() == 2 && saved.front().timestamp_ms == 500 && saved.back().timestamp_ms == 600,
          "original window lost or contaminated");
    saved = buffer.Finish(*second, costs);
    Check(saved.size() == 1 && saved.front().epoch == changed, "reversed PTS mixed epochs");
    result.event_frame_epoch = loop;
    event.update_time_ms = 10000;
    auto missing = buffer.Capture(event, result, 100, 100, 0);
    Check(buffer.Finish(*missing, costs).empty(), "out-of-window nearest frame substituted");
    event.update_time_ms = 900;
    auto waiting = buffer.Capture(event, result, 100, 5000, 5000);
    buffer.CancelPostEventWaits();
    Check(waiting->sealed && !buffer.Finish(*waiting, costs).empty(), "stop discarded accepted frames");
}

// 원장 연결 전 강제 중단을 별도 오프라인 자식에서 주입한다. 재시작과 같은 새
// 게시자가 이전 임시 파일을 채택하거나 이미 존재하는 최종 경로를 덮어쓰면 실패다.
void CheckPublication(const std::filesystem::path& root) {
    using namespace analysis;
    namespace fs = std::filesystem;
    EventMediaHookOptions options;
    options.enabled = true;
    options.directory = (root / "publication").string();
    const auto final = fs::path(options.directory) / "proof.snapshot.json";
    const auto child = ::fork();
    Check(child >= 0, "fork publication");
    if (!child) {
        MediaPublication staging(options.directory);
        std::string error;
        if (!staging.Begin(&error)) ::_exit(2);
        std::ofstream(MediaPublication::Output(final)) << "partial";
        ::_exit(73);
    }
    int status{};
    Check(::waitpid(child, &status, 0) == child && WIFEXITED(status) && WEXITSTATUS(status) == 73,
          "interruption not observed");
    Check(!fs::exists(final), "interrupted final name exposed");
    const auto residue = fs::directory_iterator(options.directory)->path() / final.filename();
    Check(Read(residue) == "partial", "interruption evidence missing");
    std::string error;
    auto prepare = [&](PendingMedia& pending, bool success) {
        return PrepareMedia(pending, options, &error, [&] {
            std::ofstream(MediaPublication::Output(final)) << "complete";
            return success;
        });
    };
    PendingMedia pending;
    Check(!prepare(pending, false) && pending.empty() && !fs::exists(final), "failed write published");
    Check(prepare(pending, true) && !fs::exists(final) && pending.back()->Commit(&error), "publish complete");
    pending.clear();
    Check(prepare(pending, true) && !pending.back()->Commit(&error) && Read(final) == "complete",
          "unlinked prior publication replaced");
    pending.clear();
    fs::remove(final);
    fs::create_symlink(residue, final);
    Check(prepare(pending, true) && !pending.back()->Commit(&error) && Read(residue) == "partial",
          "foreign symlink modified");
    pending.clear();
    fs::path replaced;
    {
        MediaPublication staging(options.directory);
        Check(staging.Begin(&error), "create staging for ownership race");
        replaced = MediaPublication::Output(final).parent_path();
        staging.EndWrite();
        fs::rename(replaced, replaced.string() + "-moved");
        fs::create_directory(replaced);
        std::ofstream(replaced / "foreign") << "keep";
        Check(!staging.Commit(&error), "published replacement staging");
    }
    Check(Read(replaced / "foreign") == "keep", "cleaned replacement staging");

}

// 6fps에서는 간격을 정수 ms로 먼저 자르면 두 번째 프레임부터 어긋난다.
// 독립 디코더가 실제로 읽은 PTS와 사건 대표 프레임 매핑을 함께 검사한다.
void CheckFractionalPlayback(const std::filesystem::path& root) {
    using namespace analysis;
    RawVideoFrame frame;
    frame.width = 31;
    frame.height = 32;
    frame.format = PixelFormat::RGB;
    frame.data.assign(frame.width * frame.height * 3, 55);
    for (int ms : {0, 167, 333, 500}) {
        frame.pts = ms * 1000000LL;
        RecordEventFrame("fractional", "fractional", frame);
    }
    EventRecord record;
    record.stream_id = record.channel_id = "fractional";
    record.event_id = "fractional";
    record.update_time_ms = 333;
    EventMediaHookOptions options;
    options.enabled = true;
    options.directory = root.string();
    options.pre_event_ms = options.post_event_ms = 500;
    options.clip_buffer_ms = 0;
    ClipEncoding cache;
    std::string path, error;
    Check(WriteClipMedia(cache, record, options, &path, &error), "fractional clip");
    auto dir = std::filesystem::path(path).parent_path() / "encoded";
    const auto manifest = Read(dir / "encoded-manifest.json");
    Check(manifest.find("\"eventClipPtsMs\":333,") != std::string::npos, "event PTS mismatch");
    const auto bytes = Read(dir / "event-clip.webm");
    ClipInputs input{{reinterpret_cast<const unsigned char*>(bytes.data()), bytes.size()}};
    const std::vector<GstClockTime> expected{0, 167, 333, 500};
    std::size_t n = 0, cursor = 0;
    auto inspect = [&](GstSample* sample, const GstMapInfo&) {
        if (n >= expected.size()) return false;
        const auto pts = expected[n++];
        cursor = manifest.find("\"clipPtsMs\":" + std::to_string(pts) + ",", cursor);
        if (cursor == std::string::npos) return false;
        ++cursor;
        return GST_BUFFER_PTS(gst_sample_get_buffer(sample)) == pts * GST_MSECOND;
    };
    Check(RunClipPipeline("matroskademux ! vp8dec ! videoconvert ! video/x-raw,format=GRAY8",
                          "video/webm", 6, input, inspect, &error) && n == expected.size(), "decoded WebM PTS mismatch");
}

void CheckSnapshots(analysis::ClipEncoding& previous, const analysis::EventMediaHookOptions& options) {
    using namespace analysis;
    namespace fs = std::filesystem;
    EventRecord event;
    event.stream_id = event.channel_id = "proof";
    event.update_time_ms = 100;
    RawVideoFrame frame;
    frame.width = frame.height = 32;
    frame.format = PixelFormat::RGB;
    frame.pts = 100000000;
    frame.track_id = "video";
    AnalysisResult result;
    result.pts = frame.pts;
    auto add = [&](const char* generation, unsigned char value) {
        frame.data.assign(32 * 32 * 3, value);
        frame.source_association = {SourceAssociationQuality::TimestampMatch,
            OriginalSampleIdentity{generation, 1, 1, frame.track_id, 100000000}};
        result.source_association = frame.source_association;
        RecordEventFrame(event.stream_id, event.channel_id, frame);
    };
    std::string path, error;
    auto write = [&](const char* id) {
        event.event_id = event.stream_epoch_id = id;
        return WriteSnapshotMedia(previous, event, options, &result, &path, &error);
    };
    add("first-generation", 25);
    const int before = snapshot_encodes;
    const auto selected = RecorderFrameBuffer().ClosestFrame(event, &result.source_association);
    Check(static_cast<bool>(selected), "snapshot has no selected frame");
    const auto sequence = selected->sequence;
    auto snapshot = [&] { return previous.Find(EncodingKind::Snapshot, {sequence}); };
    fail_next_snapshot = true;
    Check(write("fallback") && fs::path(path).extension() == ".ppm" && !snapshot(), "fallback retained");
    Check(write("original") && fs::path(path).extension() == ".jpg" && snapshot(), "JPEG retry missing");
    const fs::path original(path);
    fs::create_directory(original.parent_path() / "blocked.snapshot.jpg");
    Check(!write("blocked") && !error.empty(), "snapshot write error hidden");
    Check(write("again") && snapshot_encodes == before + 2, "same frame encoded again");
    Check(!fs::equivalent(original, path) && Read(original) == Read(path), "snapshot files not independent");
    const auto manifest = Read(original.parent_path() / "again.snapshot.json");
    Check(manifest.find("\"eventId\":\"again\"") != std::string::npos &&
          manifest.find("\"eventEpoch\":\"again\"") != std::string::npos &&
          manifest.find("\"sourceGeneration\":\"first-generation\"") != std::string::npos,
          "stale snapshot proof");
    add("second-generation", 215);
    Check(write("changed") && snapshot_encodes == before + 3 && Read(original) != Read(path),
          "same timestamp reused a different source frame");
    Check(snapshot() && !previous.frames.Find(sequence), "JPEG qualities mixed");
    const auto changed = RecorderFrameBuffer().ClosestFrame(event, &result.source_association);
    Check(changed && changed->sequence != sequence &&
          previous.Find(EncodingKind::Snapshot, {changed->sequence}), "changed snapshot generation missing");
    // 공유 캐시 전체의 유휴 해제는 마지막 WebM 재사용 판정이 끝난 뒤에만 수행한다.
    previous.Release();
    Check(previous.Empty() && !snapshot() && !previous.Find(EncodingKind::Snapshot, {changed->sequence}),
          "idle release retained snapshot");
    Check(write("after-idle") && snapshot_encodes == before + 4, "idle reused stale pixels");
}
// 같은 불변 프레임의 실제 픽셀 영역만 재사용하고 fallback은 다음 호출에서 재시도한다.
void CheckCropCache(const std::filesystem::path& root) {
    using namespace analysis;
    namespace fs = std::filesystem;
    RawVideoFrame frame;
    frame.width = 16;
    frame.height = 8;
    frame.format = PixelFormat::RGB;
    frame.data.resize(16 * 8 * 3);
    for (std::size_t i = 0; i < frame.data.size(); ++i) frame.data[i] = static_cast<unsigned char>(i);
    auto source = std::make_shared<const RawVideoFrame>(frame);
    BufferedEventFrame chosen{source, 0, 1, 1};
    EventRecord event;
    event.bbox_available = true;
    event.bbox = RectF{0, 0, 6.f / 16, 1};
    const auto area = SelectCrop(chosen, event.bbox);
    Check(area && area->width == 7 && area->height == 8, "crop rectangle rounded");
    const auto crop = CropFrameToBbox(frame, *area);
    for (int y = 0; y < crop.height; ++y)
        Check(std::equal(crop.data.begin() + y * 21, crop.data.begin() + (y+1)*21,
                         frame.data.begin() + y * 48), "packed crop row differs");
    EventMediaHookOptions options;
    options.enabled = true;
    options.directory = (root/"crop-cache").string();
    ClipEncoding cache;
    cache.selected = {chosen};
    std::string path, error;
    auto write = [&](const char* id) {
        event.event_id = id;
        Check(WriteBboxCropMedia(cache, event, options, &path, &error), error);
        return fs::path(path);
    };
    fail_next_snapshot = true;
    Check(write("fallback").extension() == ".ppm" && cache.costs.crop_fallbacks == 1, "crop fallback");
    auto original = write("retry");
    Check(original.extension() == ".jpg", "odd crop JPEG unavailable");
    event.bbox.x = .001f;
    auto same = write("same-pixels");
    Check(Read(original) == Read(same) && !fs::equivalent(original, same) && cache.costs.crop_hits == 1,
          "crop reused different bytes or same inode");
    event.bbox.x = 1.f / 16;
    write("shifted");
    cache.selected->front().epoch = 2;
    write("new-epoch");
    cache.selected->front().sequence = 2;
    write("new-frame");
    Check(cache.costs.crop_encodes == 5 && cache.costs.crop_hits == 1, "stale crop rectangle or frame");
}

// 첫 사건의 clip 준비를 지연시켜 다음 사건의 임시 준비, 게시 순서, 실패 후 인출을 확인한다.
// 독립 저장소 객체로 JSONL 오류 뒤의 재조회도 검사한다. 보존할 사건의 원장은 따로 둔다.
void CheckPipelineRecovery(const std::filesystem::path& root, analysis::EventRecord record) {
    using namespace analysis;
    namespace fs = std::filesystem;
    const auto ledger = root/"events.jsonl";
    const auto cases = root/"pipeline-recovery";
    Check(fs::create_directory(cases), "fresh recovery root");
    fs::rename(ledger, cases/"original.jsonl");
    const auto trace = cases/"trace.log";
    std::ofstream(trace).close();
    Check(::chmod(trace.c_str(), 0600) == 0 && setenv("MEDIA_SERVER_EVENT_STORAGE_TRACE", "1", 1) == 0 &&
          setenv("MEDIA_SERVER_EVENT_STORAGE_TRACE_PATH", trace.c_str(), 1) == 0 &&
          setenv("MEDIA_SERVER_SHUTDOWN_PROBE", "stop", 1) == 0, "trace precondition");
    const auto collision = root/"snapshots/evt_700_1.snapshot.json";
    std::ofstream(collision) << "preserve";
    EventStorageDispatcher pipeline;
    hold_publish = true;
    record.event_id = "evt_700_1";
    pipeline.Enqueue({}, record);
    record.event_id = "evt_700_2";
    pipeline.Enqueue({}, record);
    const auto until = std::chrono::steady_clock::now() + std::chrono::seconds(4);
    const std::string ready = "\"edge\":\"prepared\",\"id\":\"evt_700_2\"";
    while (Read(trace).find(ready) == std::string::npos && std::chrono::steady_clock::now() < until)
        std::this_thread::sleep_for(std::chrono::milliseconds(5));
    const auto observed = Read(trace);
    const auto before = pipeline.Snapshot(false);
    const bool invisible = !fs::exists(ledger) && !fs::exists(root/"snapshots/evt_700_2.snapshot.jpg") &&
                           !fs::exists(root/"clips/evt_700_2.clip");
    hold_publish = false;
    pipeline.Stop();
    const auto end = pipeline.Snapshot(false);
    Check(observed.find(ready) != std::string::npos && observed.find("\"inFlight\":2") != std::string::npos &&
          before.queue_size == 1 && !before.stored_count && invisible, "prepared event hidden from backlog or published early");
    Check(end.stored_count == 2 && end.snapshot_hook_failed_count == 1 && end.clip_hook_failed_count == 1 &&
          !end.queue_size && !end.failed_count && !end.dropped_count && Read(collision) == "preserve", "publication collision not isolated");
    std::ifstream rows(ledger);
    std::string first, second;
    Check(std::getline(rows, first) && std::getline(rows, second) &&
          first.find("evt_700_1") != std::string::npos && first.find("\"snapshotPath\":\"\"") != std::string::npos &&
          second.find("evt_700_2.snapshot.jpg") != std::string::npos && fs::exists(root/"clips/evt_700_2.clip/manifest.json"),
          "ordered recovery row mismatch");
    rows.close();
    fs::rename(ledger, cases/"collision.jsonl");
    Check(fs::create_directory(ledger), "install ledger failure");
    {
        EventStorageDispatcher failed;
        record.event_id = "evt_700_3";
        failed.Enqueue({}, record);
        failed.Stop();
        const auto state = failed.Snapshot(false);
        Check(state.failed_count == 1 && !state.stored_count && !state.queue_size &&
              !state.last_error.empty() && fs::exists(root/"clips/evt_700_3.clip/manifest.json"),
              "unlinked completed files lost or reported as stored");
    }
    fs::rename(ledger, cases/"blocked-ledger");
    fs::rename(cases/"original.jsonl", ledger);
    EventRecordQueryOptions lookup;
    lookup.event_id = "evt_700_3";
    EventRecordQueryResult result;
    std::string error;
    Check(QueryEventRecords(lookup, &result, &error) && result.records_json.empty(),
          "orphan adopted on recovered ledger read");
    lookup.event_id = "queued-41";
    Check(QueryEventRecords(lookup, &result, &error) && result.records_json.size() == 1 &&
          fs::exists(root/"snapshots/queued-41.snapshot.jpg"), "prior event lost on recovery");
}

}

int main(int argc, char** argv) {
    using namespace analysis;
    namespace fs = std::filesystem;
    const bool series = argc == 3 && std::string(argv[2]) == "--series";
    const int count = series ? 440 : 42;
    const int frame_count = series ? 15 : 14;
    Check((argc == 2 || series) && fs::create_directory(argv[1]), "need fresh output");
    Check(setenv("MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED", "1", 1) == 0, "config");
    const fs::path root(argv[1]);
    auto configure = [](const char* key, const fs::path& value) {
        Check(setenv(key, value.c_str(), 1) == 0, "config");
    };
    configure("MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED", "1");
    configure("MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH", root/"events.jsonl");
    configure("MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED", "1");
    configure("MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR", root/"snapshots");
    configure("MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR", root/"clips");
    if (series) configure("MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_QUEUE", "512");
    CheckFrameLifetime();
    CheckPublication(root);
    CheckCropCache(root);
    EventMediaHookOptions options;
    options.clip_buffer_ms = 0;
    options.enabled = true;
    options.directory = argv[1];
    options.pre_event_ms = options.post_event_ms = 200;
    EventRecord record;
    record.stream_id = record.channel_id = "fixture";
    record.update_time_ms = 100;
    RawVideoFrame frame;
    frame.width = frame.height = 32;
    frame.format = PixelFormat::RGB;
    auto add = [&](int ms, unsigned char value) {
        frame.pts = ms * 1000000LL;
        frame.data.assign(32 * 32 * 3, value);
        RecordEventFrame("fixture", "fixture", frame);
    };
    add(100, 20);
    add(200, 220);
    auto frames = RecorderFrameBuffer().FramesForClip(record, options);
    Check(frames.size() == 2, "expected both frames");
    ClipEncoding boundary;
    auto insert = [&](std::uint64_t id, std::size_t size) {
        auto entry = std::make_shared<MediaEncoding>();
        entry->kind = EncodingKind::Snapshot;
        entry->sequences = {id};
        entry->media.data.resize(size);
        boundary.Retain(entry);
    };
    insert(1, ClipEncoding::kLimit + 1);
    Check(boundary.Empty(), "oversized image retained");
    insert(2, ClipEncoding::kLimit - 1);
    const auto remaining = boundary.Remaining();
    insert(3, 1);
    Check(remaining == 1 && !boundary.Remaining(), "exact capacity refused");
    Check(boundary.Find(EncodingKind::Snapshot, {2}) != nullptr, "missing retained image");
    insert(4, 1);
    Check(!boundary.Find(EncodingKind::Snapshot, {3}) && boundary.Find(EncodingKind::Snapshot, {2}) &&
          !boundary.Remaining(), "wrong eviction order or byte accounting");
    boundary = {};
    ClipEncoding previous;
    std::string path, error;
    auto write = [&](const char* id) {
        record.event_id = id;
        return WriteClipMedia(previous, record, options, &path, &error);
    };
    auto cached = [&]() {
        std::vector<std::uint64_t> sequences;
        for (const auto& item : frames) sequences.push_back(item.sequence);
        return previous.Find(EncodingKind::Webm, sequences);
    };
    Check(write("first"), error);
    auto original = cached();
    Check(original && original->sequences.size() == frames.size(), "missing reusable encoding");
    const auto first = fs::path(path).parent_path();
    std::reverse(frames.begin(), frames.end());
    const bool reversed = cached() != nullptr;
    Check(!reversed, "order mismatch accepted");
    std::reverse(frames.begin(), frames.end());
    frames.back().sequence = NextSequence();
    const bool replaced = cached() != nullptr;
    Check(!replaced, "different generation accepted");

    // 재사용 시에도 경로 오류를 전파하고 다음 사건의 파일을 독립적으로 만든다.
    std::ofstream(fs::path(argv[1]) / "blocked.clip") << "occupied";
    error.clear();
    const bool blocked = write("blocked");
    Check(!blocked && !error.empty(), "write failure hidden");
    record.update_time_ms = 200;
    Check(write("second"), error);
    const auto second = fs::path(path).parent_path();
    Check(previous.Find(EncodingKind::Webm, original->sequences) == original && first != second, "expected reuse and separate paths");
    original.reset();
    for (const auto& file : {"frame-0001.jpg", "frame-0002.jpg", "encoded/event-clip.webm"}) {
        Check(!Read(first/file).empty() && Read(first/file) == Read(second/file), "media changed");
        Check(!fs::equivalent(first/file, second/file), "shared mutable artifact");
    }
    // 원래 사건을 수정하거나 지워도 형제와 다음 사건은 같은 바이트를 얻는다.
    const auto jpeg = Read(second/"frame-0001.jpg");
    const auto* source = previous.frames.Find(frames.front().sequence);
    Check(source && previous.frames.Count() == 2 && previous.frame_hits == 2, "frame reuse missing");
    bool cloned = true;
    const auto copy = root/"copy.jpg";
    Check(source->file.Publish(copy, cloned, false) && !cloned && Read(copy) == jpeg, "copy fallback");
    std::ofstream(first/"frame-0001.jpg", std::ios::trunc) << "changed";
    Check(Read(second/"frame-0001.jpg") == jpeg, "sibling modified");
    fs::remove(first/"frame-0001.jpg");
    fs::remove(copy);
    fs::create_symlink(second/"frame-0001.jpg", copy);
    Check(!source->file.Publish(copy, cloned) && Read(second/"frame-0001.jpg") == jpeg, "followed symlink");
    Check(!FrameFile::WriteDirect(copy, {0}) && Read(second/"frame-0001.jpg") == jpeg, "direct symlink");
    fs::remove(copy);
    fs::create_hard_link(second/"frame-0001.jpg", copy);
    Check(!FrameFile::WriteDirect(copy, {0}) && !source->file.Publish(copy, cloned) &&
          Read(second/"frame-0001.jpg") == jpeg, "shared inode overwritten");
    fs::remove(copy);
    Check(source->file.Publish(first/"frame-0001.jpg", cloned) && Read(first/"frame-0001.jpg") == jpeg,
          "lost original after deletion");
    // 기존 16 MiB 메모리 상한보다 큰 창도 서로 다른 파일로 보존한다.
    FrameFiles large;
    EncodedMedia image;
    image.extension = ".jpg";
    image.data.assign(350000, 42);
    const auto limit = FrameFiles::Limit();
    for (unsigned n = 0; n < limit; ++n) Check(large.Save(n, root, image), "large frame cache");
    Check(large.Bytes() == limit * image.data.size() && large.Find(0), "window evicted");
    Check(large.Save(limit, root, image), "frame cap");
    Check(large.Count() == limit && !large.Find(1) && large.Find(0), "frame LRU");
    large = {};
    Check(!large.Count() && !large.Bytes(), "frame release");
    const auto manifest = Read(second/"frame-bundle-manifest.json");
    Check(manifest.find("\"eventId\":\"second\"") != std::string::npos &&
          manifest.find("\"eventMs\":200") != std::string::npos &&
          manifest.find("\"pre\":1,\"event\":1,\"post\":0") != std::string::npos,
          "stale event identity or phase");
    add(300, 90);
    Check(write("third"), error);
    frames = RecorderFrameBuffer().FramesForClip(record, options);
    Check(frames.size() == 3 && cached() && frame_encodes == 3 && raw_inputs == 3,
          "overlapping window re-encoded old frames");
    Check(!previous.Find(EncodingKind::Keyframe, {frames[0].sequence}, 11), "FPS mismatch reused");
    Check(Read(first/"encoded/event-clip.webm") != Read(fs::path(path).parent_path()/"encoded/event-clip.webm"),
          "changed clip bytes missing");
    CheckPlayback(fs::path(path).parent_path()/"encoded/event-clip.webm", {20, 220, 90});

    // 첫 창을 다시 요청하고, 앞 장이 빠진 창에서는 캐시된 두 키프레임을 새 시각으로 묶는다.
    options.post_event_ms = 0;
    Check(write("return") && Read(first/"encoded/event-clip.webm") ==
          Read(fs::path(path).parent_path()/"encoded/event-clip.webm") && raw_inputs == 3,
          "interleaved clip missed");
    options.post_event_ms = 200;
    options.pre_event_ms = 0;
    Check(write("shift") && raw_inputs == 3 && frame_encodes == 3, "shifted clip re-encoded");
    CheckPlayback(fs::path(path).parent_path()/"encoded/event-clip.webm", {220, 90});
    options.pre_event_ms = 200;
    CheckSnapshots(previous, options);
    // 재포장 실패 시 원래 전체 창 경로로 재시도한다.
    previous = {};
    fail_next_mux = true;
    Check(write("fallback-clip") && !fail_next_mux && raw_inputs == 9, "full encoder fallback missing");
    CheckPlayback(fs::path(path).parent_path()/"encoded/event-clip.webm", {20, 220, 90});
    previous = {};

    // 서로 다른 크기를 한 WebM에 넣으면 실패한다. 실패 뒤 정상 입력을 다시 인코딩한다.
    frame.width = 16;
    frame.pts = 350000000;
    RecordEventFrame("bad", "bad", frame);
    frame.width = 32;
    RecordEventFrame("bad", "bad", frame);
    record.stream_id = record.channel_id = "bad";
    error.clear();
    const bool mixed = write("mixed");
    frames = RecorderFrameBuffer().FramesForClip(record, options);
    const auto failed_entry = cached();
    const auto retained = failed_entry ? failed_entry->media.data.size() : 0;
    Check(!mixed && !error.empty() && !retained, "failed encoding retained");
    record.stream_id = record.channel_id = "fixture";
    frames = RecorderFrameBuffer().FramesForClip(record, options);
    Check(write("retry") && frames.size() == 3, "retry did not regenerate");
    const auto retry = cached();
    Check(retry && !retry->media.data.empty(), "retry encoding missing");
    const auto retry_bytes = retry->media.data.size();

    for (int i = 4; i <= frame_count; ++i) add(100 * i, static_cast<unsigned char>(i));
    CheckFractionalPlayback(root);
    const int jpeg_before = frame_encodes;
    const int webm_before = webm_encodes;
    const int snapshots_before = snapshot_encodes;
    hold_publish = series;
    // 종료는 미래 프레임 대기만 취소한다. 접수 순서와 개별 산출물을 모두 확인한다.
    for (int i = 0; i < count; ++i) {
        record.event_id = "queued-" + std::to_string(i);
        Dispatcher().Enqueue({}, record);
    }
    hold_publish = false;
    std::thread other_stop(StopEventStorage);
    StopEventStorage();
    other_stop.join();
    const auto state = GetEventStorageSnapshot();
    Check(state.enqueued_count == static_cast<unsigned>(count) && state.stored_count == static_cast<unsigned>(count) && !state.queue_size &&
          !state.failed_count && !state.dropped_count && !state.snapshot_hook_failed_count &&
          !state.clip_hook_failed_count, "incomplete drain");
    std::ifstream records(root/"events.jsonl");
    std::string line;
    for (int i = 0; i < count; ++i) {
        const auto id = "queued-" + std::to_string(i);
        Check(std::getline(records, line) && line.find("\"eventId\":\"" + id + "\"") != std::string::npos,
              "event order");
        const auto clip = root/"clips"/(id+".clip");
        Check(Read(clip/"frame-bundle-manifest.json").find("\"frameCount\":" + std::to_string(frame_count) + ",") != std::string::npos,
              "queued frame count");
        Check(!Read(clip/"encoded/event-clip.webm").empty(), "queued clip");
        Check(!Read(root/"snapshots"/(id+".snapshot.jpg")).empty(), "queued snapshot");
    }
    Check(!std::getline(records, line), "duplicate event");
    Check(frame_encodes - jpeg_before == frame_count && webm_encodes - webm_before == 1, "queued media re-encoded");
    if (series) {
        Check(snapshot_encodes - snapshots_before == 1, "immutable frame snapshot reuse");
        std::cout << "quality85-encodes=" << snapshot_encodes - snapshots_before << std::endl;
    }
    std::cout << "clip-observation={\"frameEncodes\":" << frame_encodes - jpeg_before
              << ",\"webmEncodes\":" << webm_encodes - webm_before
              << ",\"enqueued\":" << state.enqueued_count << ",\"stored\":" << state.stored_count
              << ",\"queue\":" << state.queue_size << ",\"failed\":" << state.failed_count
              << ",\"dropped\":" << state.dropped_count
              << ",\"snapshotFailures\":" << state.snapshot_hook_failed_count
              << ",\"clipFailures\":" << state.clip_hook_failed_count
              << ",\"reversedMatch\":" << reversed << ",\"replacedMatch\":" << replaced
              << ",\"blockedWrite\":" << blocked << ",\"mixedWrite\":" << mixed
              << ",\"retainedAfterFailure\":" << retained << ",\"retryBytes\":" << retry_bytes
              << ",\"limit\":" << ClipEncoding::kLimit << ",\"remainingAtLimit\":" << remaining
              << "}" << std::endl;
    CheckPipelineRecovery(root, record);
}
