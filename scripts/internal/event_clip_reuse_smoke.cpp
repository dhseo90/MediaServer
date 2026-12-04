// 파일 요약: 같은 원본을 쓰는 연속 사건의 인코딩 재사용과 사건별 저장을 검사한다.
// 동작 요약: 제품과 같은 옵션으로 이 파일을 event_storage.cpp 대신 컴파일하고
// 나머지 runtime을 링크한다. 인자로 아직 없는 전용 출력 디렉터리를 받는다.
#include "analysis/snapshot_encoder.h"
#include <gst/gst.h>
#include <iostream>

// 이 번역 단위의 WebM 파이프라인 생성 호출과 프레임 JPEG 호출만 센다.
namespace {
int webm_encodes = 0;
int frame_encodes = 0;
GstElement* ObservePipeline(const char* description, GError** error) {
    ++webm_encodes;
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
#define gst_parse_launch ObservePipeline
#define EncodeJpeg ObserveJpeg
#include "../../src/analysis/event_storage.cpp"
#undef EncodeJpeg
#undef gst_parse_launch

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

void CheckSnapshots(analysis::ClipEncoding& previous, const analysis::EventMediaHookOptions& options) {
    using namespace analysis;
    namespace fs = std::filesystem;
    std::size_t available = ClipEncoding::kLimit - previous.webm.capacity();
    for (const auto& image : previous.images) available -= image.data.capacity();
    Check(previous.snapshot_limit == available, "clip capacities missing from snapshot budget");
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
    fail_next_snapshot = true;
    Check(write("fallback") && fs::path(path).extension() == ".ppm" && !previous.snapshot, "fallback retained");
    Check(write("original") && fs::path(path).extension() == ".jpg" && previous.snapshot, "JPEG retry missing");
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
    auto image = std::move(previous.snapshot->second);
    const auto bytes = image.data.capacity();
    Check(bytes > 0 && bytes <= available, "snapshot allocation outside combined budget");
    ClipEncoding boundary;
    boundary.snapshot_limit = bytes;
    boundary.RetainSnapshot(1, std::move(image));
    Check(boundary.snapshot.has_value(), "exact remaining capacity refused");
    image = std::move(boundary.snapshot->second);
    boundary.snapshot_limit = bytes - 1;
    boundary.RetainSnapshot(2, std::move(image));
    Check(!boundary.snapshot, "oversized snapshot retained");
    previous.snapshot.reset();
    Check(write("restored") && previous.snapshot, "snapshot retry missing");
}
}

int main(int argc, char** argv) {
    using namespace analysis;
    namespace fs = std::filesystem;
    Check(argc == 2 && fs::create_directory(argv[1]), "need fresh output");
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
    std::size_t remaining = ClipEncoding::kLimit;
    Check(!ClipEncoding::Reserve(remaining + 1, remaining) &&
          ClipEncoding::Reserve(remaining - 1, remaining) && remaining == 1 &&
          ClipEncoding::Reserve(1, remaining) && !ClipEncoding::Reserve(1, remaining), "retention bound");
    ClipEncoding previous;
    std::string path, error;
    auto write = [&](const char* id) {
        record.event_id = id;
        return WriteClipMedia(previous, record, options, &path, &error);
    };
    Check(write("first"), error);
    Check(previous.Matches(frames), "missing reusable encoding");
    CheckSnapshots(previous, options);
    const auto* original = previous.webm.data();
    const auto first = fs::path(path).parent_path();
    std::reverse(frames.begin(), frames.end());
    const bool reversed = previous.Matches(frames);
    Check(!reversed, "order mismatch accepted");
    std::reverse(frames.begin(), frames.end());
    frames.back().sequence = NextSequence();
    const bool replaced = previous.Matches(frames);
    Check(!replaced, "different generation accepted");

    // 재사용 시에도 경로 오류를 전파하고 다음 사건의 파일을 독립적으로 만든다.
    std::ofstream(fs::path(argv[1]) / "blocked.clip") << "occupied";
    error.clear();
    const bool blocked = write("blocked");
    Check(!blocked && !error.empty(), "write failure hidden");
    record.update_time_ms = 200;
    Check(write("second"), error);
    const auto second = fs::path(path).parent_path();
    Check(previous.webm.data() == original && first != second, "expected reuse and separate paths");
    for (const auto& file : {"frame-0001.jpg", "frame-0002.jpg", "encoded/event-clip.webm"}) {
        Check(!Read(first/file).empty() && Read(first/file) == Read(second/file), "media changed");
        Check(!fs::equivalent(first/file, second/file), "shared mutable artifact");
    }
    const auto manifest = Read(second/"frame-bundle-manifest.json");
    Check(manifest.find("\"eventId\":\"second\"") != std::string::npos &&
          manifest.find("\"eventMs\":200") != std::string::npos &&
          manifest.find("\"pre\":1,\"event\":1,\"post\":0") != std::string::npos,
          "stale event identity or phase");
    add(300, 90);
    Check(write("third"), error);
    Check(previous.sequences.size() == 3 && !previous.snapshot, "changed selection reused");
    Check(Read(first/"encoded/event-clip.webm") != Read(fs::path(path).parent_path()/"encoded/event-clip.webm"),
          "changed clip bytes missing");

    // 서로 다른 크기를 한 WebM에 넣으면 실패한다. 실패 뒤 정상 입력을 다시 인코딩한다.
    frame.width = 16;
    frame.pts = 350000000;
    RecordEventFrame("bad", "bad", frame);
    frame.width = 32;
    RecordEventFrame("bad", "bad", frame);
    record.stream_id = record.channel_id = "bad";
    error.clear();
    const bool mixed = write("mixed");
    const auto retained = previous.webm.size();
    Check(!mixed && !error.empty() && !retained, "failed encoding retained");
    record.stream_id = record.channel_id = "fixture";
    Check(write("retry") && previous.sequences.size() == 3, "retry did not regenerate");

    for (int i = 4; i <= 14; ++i) add(100 * i, static_cast<unsigned char>(i));
    const auto retry_bytes = previous.webm.size();
    const int jpeg_before = frame_encodes;
    const int webm_before = webm_encodes;
    // 종료는 미래 프레임 대기만 취소한다. 접수 순서와 개별 산출물을 모두 확인한다.
    for (int i = 0; i < 42; ++i) {
        record.event_id = "queued-" + std::to_string(i);
        Dispatcher().Enqueue({}, record);
    }
    StopEventStorage();
    const auto state = GetEventStorageSnapshot();
    Check(state.enqueued_count == 42 && state.stored_count == 42 && !state.queue_size &&
          !state.failed_count && !state.dropped_count && !state.snapshot_hook_failed_count &&
          !state.clip_hook_failed_count, "incomplete drain");
    std::ifstream records(root/"events.jsonl");
    std::string line;
    for (int i = 0; i < 42; ++i) {
        const auto id = "queued-" + std::to_string(i);
        Check(std::getline(records, line) && line.find("\"eventId\":\"" + id + "\"") != std::string::npos,
              "event order");
        const auto clip = root/"clips"/(id+".clip");
        Check(Read(clip/"frame-bundle-manifest.json").find("\"frameCount\":14,") != std::string::npos,
              "queued frame count");
        Check(!Read(clip/"encoded/event-clip.webm").empty(), "queued clip");
        Check(!Read(root/"snapshots"/(id+".snapshot.jpg")).empty(), "queued snapshot");
    }
    Check(!std::getline(records, line), "duplicate event");
    Check(frame_encodes - jpeg_before == 14 && webm_encodes - webm_before == 1, "queued media re-encoded");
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
}
