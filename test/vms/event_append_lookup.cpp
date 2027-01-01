// 파일 용도: 실제 저장기가 기록을 추가한 뒤 최신 목록과 이름·사진 조회가 앞부분을 다시 해석하지 않는지 비교한다.
#include "analysis/event_storage.h"
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>

namespace {
void Require(bool condition, const std::string& error) {
    if (!condition) throw std::runtime_error(error);
}
}

int main(int argc, char** argv) try {
    Require(argc == 2, "expected fresh test directory");
    const auto root = std::filesystem::canonical(argv[1]);
    Require(std::filesystem::is_empty(root), "expected empty test directory");
    const auto path = root / "events.jsonl";
    ::setenv("MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED", "1", 1);
    ::setenv("MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH", path.c_str(), 1);
    const std::string broken = "broken\n";
    const std::string prefix = R"({"schema":"media-server.va.event-record.v1","trackId":1,"channelId":"9001","startTime":1,"updateTime":1,"endTime":1,"eventId":")";
    {
        std::ofstream file(path);
        file << broken;
        for (int i = 0; i < 100000; ++i) file << prefix << "record-" << i << "\"}\n";
        Require(file.good(), "seed failed");
    }
    analysis::FileEventStorage writer(path.string());
    analysis::EventRecord row;
    row.event_type = "Intrusion";
    row.channel_id = "9001";
    row.snapshot_path = "frame.jpg";
    std::string error;
    auto read = [&](bool newest, bool photo) {
        analysis::EventRecordQueryOptions query;
        query.newest_first = newest;
        query.include_archives = true;
        query.limit = photo ? 1 : 2;
        query.channel_id = "9001";
        if (!newest) query.event_id = row.event_id;
        if (photo) query.exact_update_time_ms = row.update_time_ms;
        analysis::EventRecordQueryResult page;
        Require(analysis::QueryEventRecords(query, &page, &error), error);
        Require(!page.records_json.empty() && page.records_json.front().find("\"eventId\":\"" + row.event_id + "\"") !=
                std::string::npos, "wrong event");
        Require(page.storage.skipped_corrupt_lines == 1 && page.storage.last_recovery_status == "recovered",
                "missing prefix diagnostics");
        if (!newest) Require(page.records_json.size() == 1 && !page.has_more &&
                page.skipped_corrupt_lines == 1 && page.partial_line_count == 0, "wrong ID statistics");
    };
    row.event_id = "record-99999";
    const auto begin = std::clock();
    read(true, false);
    const auto built = std::clock();
    for (int i = 0; i < 3; ++i) {
        row.event_id = "scene-" + std::to_string(i);
        row.update_time_ms = 200 + i;
        Require(writer.Store(row, &error), error);
        read(true, false);
        read(false, false);
        read(false, true);
        Require(analysis::GetEventStorageSnapshot().active_file_size_bytes == std::filesystem::file_size(path),
                "incorrect file size");
    }
    const auto end = std::clock();
    std::cout << "first scan CPU ms " << 1000.0 * (built - begin) / CLOCKS_PER_SEC
              << ", three appends + lookups CPU ms " << 1000.0 * (end - built) / CLOCKS_PER_SEC << '\n';
    Require(built > begin && end >= built && end - built < built - begin, "repeated full scan after append");
    // 앞부분을 같은 길이로 고친 뒤 제품 저장기로 추가해도 이전 색인을 연장하면 안 된다.
    {
        std::fstream file(path, std::ios::in | std::ios::out);
        file.seekp(static_cast<std::streamoff>(broken.size() + prefix.size()));
        file << "external";  // record-0과 같은 길이
        Require(file.good(), "rewrite failed");
    }
    row.event_id = "after-rewrite";
    Require(writer.Store(row, &error), error);
    read(false, true);
    row.event_id = "external";
    read(false, false);
    analysis::EventRecordQueryOptions old;
    old.event_id = "record-0";
    analysis::EventRecordQueryResult missing;
    Require(analysis::QueryEventRecords(old, &missing, &error) && missing.records_json.empty(), "stale prefix");
    // 미완성 줄에 개행이 붙으면 이전에 집계한 부분 줄은 사라지고 손상 건수는 유지된다.
    std::ofstream(path, std::ios::app) << "{";
    const auto prior = analysis::GetEventStorageSnapshot();
    Require(prior.partial_line_count == 1 && prior.skipped_corrupt_lines == 2, "unfinished suffix");
    row.event_id = "after-partial";
    Require(writer.Store(row, &error), error);
    const auto repaired = analysis::GetEventStorageSnapshot();
    Require(repaired.partial_line_count == 0 && repaired.skipped_corrupt_lines == 2, "closed suffix");
    old.event_id = row.event_id;
    Require(analysis::QueryEventRecords(old, &missing, &error) && missing.records_json.size() == 1 &&
            missing.partial_line_count == 0 && missing.skipped_corrupt_lines == 2, "new row after partial");
    return 0;
} catch (const std::exception& error) {
    std::cerr << error.what() << '\n';
    return 1;
}
