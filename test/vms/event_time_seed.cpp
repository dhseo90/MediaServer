// 파일 용도: 로컬 영상의 프레임과 고정 검출 한 건을 제품 룰 엔진, 사진 버퍼, 저장 큐에 전달한다.
#include "analysis/event_storage.h"
#include "recording/visual_frame_decoder.h"
#include <fcntl.h>
#include <unistd.h>
#include <filesystem>
#include <iostream>
#include <stdexcept>

int main(int argc, char** argv) try {
    if (argc != 3) throw std::runtime_error("video and channel required");
    const int fd = ::open(argv[1], O_RDONLY);
    if (fd < 0) throw std::runtime_error("missing local video");
    const auto size = std::filesystem::file_size(argv[1]);
    const std::string rule = R"({"id":"1001","event":{"type":"presence","minDurationMs":0,"region":{"type":"polygon","points":[{"x":0,"y":0},{"x":1,"y":0},{"x":1,"y":1},{"x":0,"y":1}]}}})";
    std::string error;
    for (int i = 1; i <= 3; ++i) {
        recording::VisualRgbFrame decoded;
        if (!recording::DecodeVisualFrame(fd, size, i * 1000000000LL, &decoded, &error))
            throw std::runtime_error(error);
        analysis::RawVideoFrame frame;
        frame.source_key = argv[2];
        frame.track_id = "video-0";
        frame.width = decoded.width;
        frame.height = decoded.height;
        frame.format = analysis::PixelFormat::RGB;
        frame.data.assign(decoded.rgb.begin(), decoded.rgb.end());
        frame.pts = i * 1000000000LL;
        analysis::AnalysisResult result;
        result.source_key = frame.source_key;
        result.context.event_time_basis = "media-pts-ms";
        result.frame_id = i;
        result.pts = frame.pts;
        result.frame_width = frame.width;
        result.frame_height = frame.height;
        analysis::Detection detection;
        detection.score = 1;
        detection.class_id = 0;
        detection.label = "person";
        detection.box = {0.3F, 0.2F, 0.2F, 0.5F};
        detection.track_id = i;
        result.detections.push_back(detection);
        analysis::RecordEventFrame(result.source_key, result.source_key, frame);
        auto evaluation = analysis::ApplyEventRulesToResult(result, {rule}, analysis::CreateEventRuleRuntime());
        if (evaluation.events.size() != 1) throw std::runtime_error("presence rule did not emit");
        analysis::DispatchEventRecords(evaluation.annotated_result, evaluation.events);
    }
    ::close(fd);
    analysis::StopEventStorage();
    analysis::EventRecordQueryOptions all;
    all.include_archives = true;
    all.channel_id = argv[2];
    all.newest_first = true;
    analysis::EventRecordQueryResult page;
    if (!analysis::QueryEventRecords(all, &page, &error) || page.records_json.size() != 3)
        throw std::runtime_error("queue drain and recovery");
    if (page.archive_files_scanned) {
        analysis::EventRecordCompactionResult copy;
        if (!analysis::CompactEventRecords(all, &copy, &error)) throw std::runtime_error(error);
    }
    return 0;
} catch (const std::exception& e) {
    std::cerr << e.what() << '\n';
    return 1;
}
