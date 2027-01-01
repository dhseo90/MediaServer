// 파일 요약: VA EventRecord 파일 저장소와 비동기 저장 dispatcher를 구현한다.
// 동작 요약: media pipeline을 막지 않도록 bounded queue에 넣고 worker가 JSON Lines로 append한다.
// 동작 요약: 저장 실패는 counter와 로그에 남기고 서버 실행은 계속 유지한다.
#include "analysis/event_storage.h"

#include "analysis/snapshot_encoder.h"
#include "analysis/event_snapshot_proof.h"
#include "core/analysis_runtime_port.h"

#if MEDIA_SERVER_USE_GSTREAMER
#include "gst_raw_frame_layout.h"
#include <gst/app/gstappsink.h>
#include <gst/app/gstappsrc.h>
#include <gst/gst.h>
#endif

#include <cerrno>
#include <sys/resource.h>
#include <unistd.h>
#ifdef __APPLE__
#include <sys/clonefile.h>
#elif defined(__linux__)
#include <linux/fs.h>
#include <sys/syscall.h>
#include <sys/ioctl.h>
#endif

#include <algorithm>
#include <array>
#include <atomic>
#include <future>
#include <functional>
#include <system_error>
#include <cctype>
#include <chrono>
#include <charconv>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <filesystem>
#include <fcntl.h>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <sstream>
#include <sys/stat.h>
#include <thread>
#include <tuple>
#include <utility>
#include <unordered_map>

namespace analysis {

namespace {

constexpr std::size_t kMaxEventRecordLineBytes = 1024 * 1024;

std::mutex g_event_recording_bridge_mu;
std::shared_ptr<EventRecordingBridge> g_event_recording_bridge;
std::mutex g_event_observation_mu;
EventObservationObserver g_event_observation_observer;

std::shared_ptr<EventRecordingBridge> EventRecordingBridgeSnapshot() {
    std::lock_guard lock(g_event_recording_bridge_mu);
    return g_event_recording_bridge;
}

enum class BoundedLineStatus {
    kLine,
    kEnd,
    kTooLong,
    kReadError,
    kCancelled,
};

struct BoundedLineRead {
    BoundedLineStatus status{BoundedLineStatus::kEnd};
    bool had_newline{false};
};

std::string JsonEscape(const std::string& value) {
    std::string out;
    out.reserve(value.size() + 8);
    for (const char ch : value) {
        switch (ch) {
            case '\\':
                out += "\\\\";
                break;
            case '"':
                out += "\\\"";
                break;
            case '\n':
                out += "\\n";
                break;
            case '\r':
                out += "\\r";
                break;
            case '\t':
                out += "\\t";
                break;
            default:
                out.push_back(ch);
                break;
        }
    }
    return out;
}

std::uint64_t NowMs() {
    return static_cast<std::uint64_t>(
        std::chrono::duration_cast<std::chrono::milliseconds>(
            std::chrono::system_clock::now().time_since_epoch())
            .count());
}

std::uint64_t NextSequence() {
    static std::mutex mu;
    static std::uint64_t sequence = 0;
    std::lock_guard lock(mu);
    return ++sequence;
}

std::string ResolveChannelId(const AnalysisResult& result) {
    if (!result.source_key.empty()) {
        return result.source_key;
    }
    if (!result.context.client_id.empty()) {
        return result.context.client_id;
    }
    return "default";
}

std::string BuildMetadataJson(const AnalysisResult& result, const AnalysisEvent& event) {
    if (!event.metadata_json.empty() && event.metadata_json != "{}") {
        return event.metadata_json;
    }
    std::ostringstream out;
    out << "{"
        << "\"schema\":\"media-server.va.event-record.metadata.v1\","
        << "\"profileKey\":\"" << JsonEscape(result.profile_key) << "\","
        << "\"sourceKind\":\"" << JsonEscape(result.context.source_kind) << "\","
        << "\"route\":\"" << JsonEscape(result.context.route) << "\","
        << "\"clientId\":\"" << JsonEscape(result.context.client_id) << "\","
        << "\"pts\":" << result.pts << ","
        << "\"ruleId\":\"" << JsonEscape(event.rule_id) << "\","
        << "\"bbox\":{"
        << "\"x\":" << event.box.x << ","
        << "\"y\":" << event.box.y << ","
        << "\"width\":" << event.box.width << ","
        << "\"height\":" << event.box.height
        << "},"
        << "\"highlight\":{"
        << "\"enabled\":" << (event.highlight_enabled ? "true" : "false") << ","
        << "\"color\":\"" << JsonEscape(event.highlight_color) << "\","
        << "\"durationMs\":" << event.highlight_duration_ms
        << "}"
        << "}";
    return out.str();
}

EventRecord BuildEventRecord(const AnalysisResult& result, const AnalysisEvent& event) {
    const std::uint64_t now_ms = NowMs();
    EventRecord record;
    record.recorded_at_ms = static_cast<std::int64_t>(now_ms);
    record.event_id = event.event_id.empty()
                          ? "evt_" + std::to_string(now_ms) + "_" + std::to_string(NextSequence())
                          : event.event_id;
    record.event_type = event.event_type;
    record.stream_id = result.source_key;
    record.channel_id = ResolveChannelId(result);
    record.track_id = event.track_id;
    record.class_id = event.class_id;
    record.class_name = event.label;
    record.start_time_ms = event.start_time_ms > 0 ? event.start_time_ms : result.pts / 1000000LL;
    record.update_time_ms = event.update_time_ms > 0 ? event.update_time_ms : result.pts / 1000000LL;
    record.end_time_ms = event.end_time_ms;
    record.status = event.status.empty() ? "emitted" : event.status;
    record.zone_id = event.zone_id;
    record.line_id = event.line_id;
    record.scenario_name = event.scenario_name;
    record.scenario_phase = event.scenario_phase;
    record.confidence = event.score;
    record.bbox_available = event.box.width > 0.0F && event.box.height > 0.0F;
    record.bbox = event.box;
    record.pre_event_ms = core::GetAnalysisRuntimeConfig().analysis_event_pre_event_ms;
    record.post_event_ms = core::GetAnalysisRuntimeConfig().analysis_event_post_event_ms;
    record.time_basis = result.context.event_time_basis;
    record.time_anchor_utc_ms = result.context.event_anchor_utc_ms;
    record.time_anchor_pts_ms = result.context.event_anchor_pts_ms;
    record.stream_epoch_id = result.context.event_stream_epoch_id;
    // media PTS를 현재 wall clock으로 추정하면 녹화 segment epoch와 다른 UTC를
    // 영속하게 된다. anchor가 없으면 0을 유지하고 recording bridge가 finalized
    // segment의 실제 PTS<->UTC mapping으로만 해석한다.
    record.metadata_json = BuildMetadataJson(result, event);
    return record;
}

std::string EventRecordJson(const EventRecord& record) {
    std::ostringstream out;
    out << "{"
        << "\"schema\":\"media-server.va.event-record.v1\","
        << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
        << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
        << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
        << "\"channelId\":\"" << JsonEscape(record.channel_id) << "\","
        << "\"trackId\":" << record.track_id << ","
        << "\"classId\":" << record.class_id << ","
        << "\"className\":\"" << JsonEscape(record.class_name) << "\","
        << "\"startTime\":" << record.start_time_ms << ","
        << "\"updateTime\":" << record.update_time_ms << ","
        << "\"endTime\":" << record.end_time_ms << ","
        << "\"status\":\"" << JsonEscape(record.status) << "\","
        << "\"zoneId\":\"" << JsonEscape(record.zone_id) << "\","
        << "\"lineId\":\"" << JsonEscape(record.line_id) << "\","
        << "\"scenarioName\":\"" << JsonEscape(record.scenario_name) << "\","
        << "\"scenarioPhase\":\"" << JsonEscape(record.scenario_phase) << "\","
        << "\"confidence\":" << record.confidence << ","
        << "\"snapshotPath\":\"" << JsonEscape(record.snapshot_path) << "\","
        << "\"clipPath\":\"" << JsonEscape(record.clip_path) << "\","
        << "\"preEventMs\":" << record.pre_event_ms << ","
        << "\"postEventMs\":" << record.post_event_ms;
    if (record.recorded_at_ms) out << ",\"recordedAtMs\":" << *record.recorded_at_ms;
    if (!record.time_basis.empty()) {
        out << ",\"timeBasis\":\"" << JsonEscape(record.time_basis) << "\""
            << ",\"timeAnchorUtcMs\":" << record.time_anchor_utc_ms
            << ",\"timeAnchorPtsMs\":" << record.time_anchor_pts_ms;
    }
    if (!record.stream_epoch_id.empty()) {
        out << ",\"streamEpochId\":\"" << JsonEscape(record.stream_epoch_id) << "\"";
    }
    if (!record.recording_link_id.empty()) {
        out << ",\"recordingLinkId\":\"" << JsonEscape(record.recording_link_id) << "\"";
    }
    if (!record.recording_completeness.empty()) {
        out << ",\"recordingCompleteness\":\""
            << JsonEscape(record.recording_completeness) << "\"";
    }
    out << ",\"metadata\":" << (record.metadata_json.empty() ? "{}" : record.metadata_json)
        << "}";
    return out.str();
}

BoundedLineRead ReadBoundedJsonLine(std::istream& input, std::string* line,
    const std::function<bool()>& cancelled = {}) {
    if (line == nullptr) {
        return {BoundedLineStatus::kReadError, false};
    }
    line->clear();
    char ch = '\0';
    std::size_t read_bytes = 0;
    while (input.get(ch)) {
        if ((read_bytes++ % 4096) == 0 && cancelled && cancelled())
            return {BoundedLineStatus::kCancelled, false};
        if (ch == '\n') {
            return {BoundedLineStatus::kLine, true};
        }
        if (line->size() >= kMaxEventRecordLineBytes) {
            while (input.get(ch) && ch != '\n') {
                if ((read_bytes++ % 4096) == 0 && cancelled && cancelled())
                    return {BoundedLineStatus::kCancelled, false};
            }
            return {input.bad() ? BoundedLineStatus::kReadError : BoundedLineStatus::kTooLong, !input.eof()};
        }
        line->push_back(ch);
    }
    if (input.eof()) {
        return line->empty() ? BoundedLineRead{BoundedLineStatus::kEnd, false}
                             : BoundedLineRead{BoundedLineStatus::kLine, false};
    }
    return {BoundedLineStatus::kReadError, false};
}

// 조회 중 기록이 추가되어도 파일을 열 때의 끝까지만 읽는다.
class ReverseEventLineReader {
public:
    explicit ReverseEventLineReader(std::ifstream& input) : input_(input), unread_(input.tellg()) {}

    BoundedLineRead Next(std::string* line, const std::function<bool()>& cancelled) {
        if (unread_ < 0) return {BoundedLineStatus::kReadError, false};
        line->clear();
        bool too_long = false;
        bool terminated = true;
        while (unread_ > 0 || available_ > 0) {
            if (available_ == 0) {
                if (cancelled && cancelled()) return {BoundedLineStatus::kCancelled, false};
                available_ = static_cast<std::size_t>(
                    std::min<std::streamoff>(unread_, block_.size()));
                unread_ -= available_;
                input_.seekg(unread_);
                if (!input_.read(block_.data(), static_cast<std::streamsize>(available_))) {
                    return {BoundedLineStatus::kReadError, false};
                }
            }
            const char ch = block_[--available_];
            if (at_file_end_) {
                at_file_end_ = false;
                if (ch == '\n') continue;
                terminated = false;
            }
            if (ch == '\n') break;
            if (line->size() < kMaxEventRecordLineBytes) line->push_back(ch);
            else too_long = true;
        }
        if (too_long) return {BoundedLineStatus::kTooLong, terminated};
        if (line->empty() && available_ == 0 && unread_ == 0) {
            return {BoundedLineStatus::kEnd, false};
        }
        std::reverse(line->begin(), line->end());
        return {BoundedLineStatus::kLine, terminated};
    }

private:
    std::ifstream& input_;
    std::streamoff unread_;
    std::array<char, 16 * 1024> block_;
    std::size_t available_{0};
    bool at_file_end_{true};
};

std::string TrimCopy(std::string value) {
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.front())) != 0) {
        value.erase(value.begin());
    }
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.back())) != 0) {
        value.pop_back();
    }
    return value;
}

void SkipWhitespace(const std::string& json, std::size_t* pos) {
    while (pos != nullptr && *pos < json.size() &&
           std::isspace(static_cast<unsigned char>(json[*pos])) != 0) {
        ++(*pos);
    }
}

bool SkipJsonString(const std::string& json, std::size_t* pos, std::string* decoded = nullptr) {
    if (pos == nullptr || *pos >= json.size() || json[*pos] != '"') {
        return false;
    }
    ++(*pos);
    std::size_t first = *pos;
    if (decoded) decoded->clear();
    for (; *pos < json.size(); ++(*pos)) {
        const char ch = json[*pos];
        if (ch != '"' && ch != '\\') continue;
        // 복구 시 값 대부분은 건너뛴다. 필요한 문자열만 이스케이프 사이의 구간 단위로 복사한다.
        if (decoded) decoded->append(json, first, *pos - first);
        if (ch == '"') {
            ++(*pos);
            return true;
        }
        if (++(*pos) == json.size()) return false;
        if (decoded) {
            const char next = json[*pos];
            decoded->push_back(next == 'n' ? '\n' : next == 'r' ? '\r' : next == 't' ? '\t' : next);
        }
        first = *pos + 1;
    }
    return false;
}

bool SkipDelimitedJsonValue(const std::string& json,
                            std::size_t* pos,
                            char open_ch,
                            char close_ch) {
    if (pos == nullptr || *pos >= json.size() || json[*pos] != open_ch) {
        return false;
    }
    int depth = 0;
    for (; *pos < json.size(); ++(*pos)) {
        const char ch = json[*pos];
        if (ch == '"') {
            if (!SkipJsonString(json, pos)) {
                return false;
            }
            --(*pos);
            continue;
        }
        if (ch == open_ch) {
            ++depth;
        } else if (ch == close_ch) {
            --depth;
            if (depth == 0) {
                ++(*pos);
                return true;
            }
        }
    }
    return false;
}

bool SkipJsonValue(const std::string& json, std::size_t* pos) {
    if (pos == nullptr) {
        return false;
    }
    SkipWhitespace(json, pos);
    if (*pos >= json.size()) {
        return false;
    }
    const char ch = json[*pos];
    if (ch == '"') {
        return SkipJsonString(json, pos);
    }
    if (ch == '{') {
        return SkipDelimitedJsonValue(json, pos, '{', '}');
    }
    if (ch == '[') {
        return SkipDelimitedJsonValue(json, pos, '[', ']');
    }
    const std::size_t start = *pos;
    while (*pos < json.size() && json[*pos] != ',' && json[*pos] != '}') {
        ++(*pos);
    }
    return *pos > start;
}

// 복구를 위한 한 번의 최상위 순회에서 표시용 시각만 읽는다. 중첩 metadata는 대상이 아니다.
struct EventDisplayClock {
    std::string basis;
    std::int64_t utc{0}, pts{0}, recorded{0};
    bool ambiguous{false};
    unsigned seen{0};

    void Read(const std::string& key, const std::string& json, std::size_t begin, std::size_t end) {
        const unsigned bit = key == "timeBasis" ? 1 : key == "timeAnchorUtcMs" ? 2 :
                             key == "timeAnchorPtsMs" ? 4 : key == "recordedAtMs" ? 8 :
                             key == "updateTime" ? 16 : key == "channelId" ? 32 : 0;
        if (!bit) return;
        if (seen & bit) ambiguous = true;
        seen |= bit;
        if (bit >= 16) return;
        if (bit == 1) {
            if (!SkipJsonString(json, &begin, &basis)) basis.clear();
            return;
        }
        auto& value = bit == 2 ? utc : bit == 4 ? pts : recorded;
        while (end > begin && std::isspace(static_cast<unsigned char>(json[end - 1]))) --end;
        const auto number = std::from_chars(json.data()+begin, json.data()+end, value);
        if (number.ec != std::errc{} || number.ptr != json.data()+end) value = -1;
    }

    std::int64_t Resolve(std::int64_t update) const {
        constexpr std::int64_t max_ms = 8640000000000000LL;
        if (ambiguous) return -2;
        if (basis == "utc-ms" && update >= 0 && update <= max_ms) return update;
        if (basis == "media-pts-ms" && utc > 0 && utc <= max_ms && pts >= 0 &&
            pts <= max_ms && update >= 0 && update <= max_ms) {
            const auto actual = utc + (update - pts);
            if (actual >= 0 && actual <= max_ms) return actual;
        }
        return recorded > 0 && recorded <= max_ms ? recorded : -1;
    }
};

bool ValidateTopLevelJsonObject(const std::string& json, EventDisplayClock* clock = nullptr) {
    std::size_t pos = 0;
    SkipWhitespace(json, &pos);
    if (pos >= json.size() || json[pos] != '{') {
        return false;
    }
    ++pos;
    SkipWhitespace(json, &pos);
    if (pos < json.size() && json[pos] == '}') {
        ++pos;
        SkipWhitespace(json, &pos);
        return pos == json.size();
    }
    while (pos < json.size()) {
        std::string key;
        if (!SkipJsonString(json, &pos, &key)) {
            return false;
        }
        SkipWhitespace(json, &pos);
        if (pos >= json.size() || json[pos] != ':') {
            return false;
        }
        ++pos;
        SkipWhitespace(json, &pos);
        const auto begin = pos;
        if (!SkipJsonValue(json, &pos)) {
            return false;
        }
        if (clock) clock->Read(key, json, begin, pos);
        SkipWhitespace(json, &pos);
        if (pos < json.size() && json[pos] == ',') {
            ++pos;
            SkipWhitespace(json, &pos);
            continue;
        }
        if (pos < json.size() && json[pos] == '}') {
            ++pos;
            SkipWhitespace(json, &pos);
            return pos == json.size();
        }
        return false;
    }
    return false;
}

std::optional<std::string> ExtractTopLevelJsonValue(const std::string& json, const std::string& field) {
    std::size_t pos = 0;
    SkipWhitespace(json, &pos);
    if (pos >= json.size() || json[pos] != '{') {
        return std::nullopt;
    }
    ++pos;
    while (pos < json.size()) {
        SkipWhitespace(json, &pos);
        if (pos < json.size() && json[pos] == '}') {
            return std::nullopt;
        }
        std::string key;
        if (!SkipJsonString(json, &pos, &key)) {
            return std::nullopt;
        }
        SkipWhitespace(json, &pos);
        if (pos >= json.size() || json[pos] != ':') {
            return std::nullopt;
        }
        ++pos;
        SkipWhitespace(json, &pos);
        const std::size_t value_start = pos;
        if (!SkipJsonValue(json, &pos)) {
            return std::nullopt;
        }
        if (key == field) {
            return json.substr(value_start, pos - value_start);
        }
        SkipWhitespace(json, &pos);
        if (pos < json.size() && json[pos] == ',') {
            ++pos;
            continue;
        }
        if (pos < json.size() && json[pos] == '}') {
            return std::nullopt;
        }
    }
    return std::nullopt;
}

std::optional<std::string> ExtractTopLevelString(const std::string& json, const std::string& field) {
    const auto value = ExtractTopLevelJsonValue(json, field);
    if (!value.has_value()) {
        return std::nullopt;
    }
    std::size_t pos = 0;
    SkipWhitespace(*value, &pos);
    std::string decoded;
    if (!SkipJsonString(*value, &pos, &decoded)) {
        return std::nullopt;
    }
    SkipWhitespace(*value, &pos);
    if (pos != value->size()) {
        return std::nullopt;
    }
    return decoded;
}

std::optional<std::int64_t> ExtractTopLevelInt64(const std::string& json, const std::string& field) {
    const auto value = ExtractTopLevelJsonValue(json, field);
    if (!value.has_value()) {
        return std::nullopt;
    }
    const std::string trimmed = TrimCopy(*value);
    if (trimmed.empty() || trimmed.front() == '"') {
        return std::nullopt;
    }
    std::size_t consumed = 0;
    try {
        const std::int64_t parsed = std::stoll(trimmed, &consumed, 10);
        if (consumed != trimmed.size()) {
            return std::nullopt;
        }
        return parsed;
    } catch (...) {
        return std::nullopt;
    }
}

struct ParsedEventRecordLine {
    std::string event_id;
    std::string event_type;
    std::string stream_id;
    std::string channel_id;
    std::uint64_t track_id{0};
    std::string status;
    std::string zone_id;
    std::string line_id;
    std::string stream_epoch_id;
    std::string scenario_name;
    std::string scenario_phase;
    std::string snapshot_path;
    std::string clip_path;
    std::int64_t start_time_ms{0};
    std::int64_t update_time_ms{0};
    std::int64_t end_time_ms{0};
    std::int64_t display_time_ms{-1};
};

struct ArchiveFileInfo {
    std::filesystem::path path;
    std::uint64_t size_bytes{0};
    std::filesystem::file_time_type modified_time{};
};

std::filesystem::path EventStorageActivePath() {
    return std::filesystem::path(core::GetAnalysisRuntimeConfig().analysis_event_storage_path);
}

bool EnsureParentDirectory(const std::filesystem::path& path, std::string* error_message) {
    const std::filesystem::path parent = path.parent_path();
    if (parent.empty()) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    std::error_code ec;
    std::filesystem::create_directories(parent, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool EventStorageFileNeedsLeadingNewline(const std::filesystem::path& path) {
    std::ifstream input(path, std::ios::binary);
    if (!input.good()) return false;
    input.seekg(-1, std::ios::end);
    char last = '\0';
    input.get(last);
    return input.good() && last != '\n';
}

struct EventStorageActiveFileSignature {
    std::string path;
    bool exists{false};
    std::uint64_t size_bytes{0};
    dev_t device{};
    ino_t inode{};
    timespec modified{}, changed{};
    bool error{false};
    std::string error_message;
};

EventStorageActiveFileSignature ReadActiveFileSignature(const std::filesystem::path& path) {
    EventStorageActiveFileSignature signature;
    signature.path = path.string();
    if (path.empty()) return signature;
    struct stat info{};
    if (::stat(path.c_str(), &info) != 0) {
        if (errno != ENOENT && errno != ENOTDIR) {
            signature.error = true;
            signature.error_message = std::error_code(errno, std::generic_category()).message();
        }
        return signature;
    }
    signature.exists = true;
    if (!S_ISREG(info.st_mode)) {
        signature.error = true;
        signature.error_message = "invalid event storage file";
        return signature;
    }
    signature.size_bytes = info.st_size;
    signature.device = info.st_dev;
    signature.inode = info.st_ino;
#ifdef __APPLE__
    signature.modified = info.st_mtimespec;
    signature.changed = info.st_ctimespec;
#else
    signature.modified = info.st_mtim;
    signature.changed = info.st_ctim;
#endif
    return signature;
}

bool SameEventFile(const EventStorageActiveFileSignature& lhs,
                   const EventStorageActiveFileSignature& rhs) {
    return lhs.path == rhs.path && lhs.exists == rhs.exists && lhs.device == rhs.device &&
           lhs.inode == rhs.inode && !lhs.error && !rhs.error;
}

bool SameActiveFileSignature(const EventStorageActiveFileSignature& lhs,
                             const EventStorageActiveFileSignature& rhs) {
    return SameEventFile(lhs, rhs) && lhs.size_bytes == rhs.size_bytes &&
           lhs.modified.tv_sec == rhs.modified.tv_sec && lhs.modified.tv_nsec == rhs.modified.tv_nsec &&
           lhs.changed.tv_sec == rhs.changed.tv_sec && lhs.changed.tv_nsec == rhs.changed.tv_nsec;
}

// 현재 파일을 제품 저장기가 연속으로 확장했다는 근거만 보관한다. 읽기 중 파일을
// 교체하거나 외부에서 변경하면 연결이 끊긴다. 쓰기는 색인 구축이나 읽기 잠금을 기다리지 않는다.
struct EventAppendSpan {
    EventStorageActiveFileSignature indexed, latest;
};
std::mutex g_event_append_mu;
std::optional<EventAppendSpan> g_event_append;

void ObserveEventAppend(const EventStorageActiveFileSignature& before, std::size_t bytes) {
    if (!before.exists || before.error) return;
    const auto after = ReadActiveFileSignature(before.path);
    std::unique_lock lock(g_event_append_mu, std::try_to_lock);
    if (lock && g_event_append && SameActiveFileSignature(g_event_append->latest, before) &&
        SameEventFile(before, after) && after.size_bytes == before.size_bytes + bytes) {
        g_event_append->latest = after;
    }
}

bool ConfirmedEventAppend(const EventStorageActiveFileSignature& prior,
                          const EventStorageActiveFileSignature& next) {
    std::lock_guard lock(g_event_append_mu);
    return g_event_append && SameActiveFileSignature(g_event_append->indexed, prior) &&
           SameActiveFileSignature(g_event_append->latest, next) && next.size_bytes > prior.size_bytes;
}

bool AppendRecordLine(const std::filesystem::path& path, const std::string& line, std::string* error_message) {
    const std::filesystem::path parent = path.parent_path();
    std::error_code ec;
    if (!parent.empty()) {
        std::filesystem::create_directories(parent, ec);
        if (ec) {
            if (error_message != nullptr) {
                *error_message = ec.message();
            }
            return false;
        }
    }

    const auto before = ReadActiveFileSignature(path);
    std::ofstream output(path, std::ios::out | std::ios::app);
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open event storage file";
        }
        return false;
    }
    const bool add_newline = EventStorageFileNeedsLeadingNewline(path);
    if (add_newline) {
        output << "\n";
    }
    output << line << "\n";
    output.close();
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write event record";
        }
        return false;
    }
    ObserveEventAppend(before, line.size() + 1 + add_newline);
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool IsEventStorageArchivePath(const std::filesystem::path& active_path,
                               const std::filesystem::path& candidate) {
    if (candidate == active_path || candidate.filename() == active_path.filename()) {
        return false;
    }
    const std::string active_stem = active_path.stem().string();
    const std::string active_ext = active_path.extension().string();
    const std::string name = candidate.filename().string();
    if (active_stem.empty()) {
        return false;
    }
    if (name.rfind(active_stem + ".compact.", 0) == 0) {
        return false;
    }
    if (name.rfind(active_stem + ".", 0) != 0) {
        return false;
    }
    return active_ext.empty() || candidate.extension().string() == active_ext;
}

bool IsEventStorageCompactedPath(const std::filesystem::path& active_path,
                                 const std::filesystem::path& candidate) {
    if (candidate == active_path || candidate.filename() == active_path.filename()) {
        return false;
    }
    const std::string active_stem = active_path.stem().string();
    const std::string active_ext = active_path.extension().string();
    const std::string name = candidate.filename().string();
    if (active_stem.empty() || name.rfind(active_stem + ".compact.", 0) != 0) {
        return false;
    }
    return active_ext.empty() || candidate.extension().string() == active_ext;
}

std::int64_t FileTimeMs(std::filesystem::file_time_type value) {
    return std::chrono::duration_cast<std::chrono::milliseconds>(value.time_since_epoch()).count();
}

std::vector<ArchiveFileInfo> ListEventStorageArchives(const std::filesystem::path& active_path,
                                                      std::string* error_message,
                                                      const std::function<bool()>& cancelled = {}) {
    std::vector<ArchiveFileInfo> archives;
    const std::filesystem::path parent = active_path.parent_path().empty()
                                             ? std::filesystem::path(".")
                                             : active_path.parent_path();
    std::error_code ec;
    const bool parent_exists = std::filesystem::exists(parent, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return archives;
    }
    if (!parent_exists) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return archives;
    }
    for (const auto& entry : std::filesystem::directory_iterator(parent, ec)) {
        if (cancelled && cancelled()) {
            if (error_message) *error_message = "event-query-cancelled";
            return {};
        }
        if (ec) {
            break;
        }
        if (!entry.is_regular_file(ec) || ec) {
            ec.clear();
            continue;
        }
        const std::filesystem::path candidate = entry.path();
        if (!IsEventStorageArchivePath(active_path, candidate)) {
            continue;
        }
        ArchiveFileInfo info;
        info.path = candidate;
        info.size_bytes = static_cast<std::uint64_t>(entry.file_size(ec));
        if (ec) {
            ec.clear();
            info.size_bytes = 0;
        }
        info.modified_time = entry.last_write_time(ec);
        if (ec) {
            ec.clear();
            info.modified_time = std::filesystem::file_time_type::min();
        }
        archives.push_back(std::move(info));
    }
    if (error_message != nullptr) {
        *error_message = ec ? ec.message() : "";
    }
    return archives;
}

void SortEventStorageArchivesOldestFirst(std::vector<ArchiveFileInfo>* archives) {
    if (archives == nullptr) {
        return;
    }
    std::sort(archives->begin(), archives->end(), [](const ArchiveFileInfo& lhs,
                                                     const ArchiveFileInfo& rhs) {
        if (lhs.modified_time == rhs.modified_time) {
            return lhs.path.filename().string() < rhs.path.filename().string();
        }
        return lhs.modified_time < rhs.modified_time;
    });
}

void SortEventStorageArchivesNewestFirst(std::vector<ArchiveFileInfo>* archives) {
    if (archives == nullptr) {
        return;
    }
    std::sort(archives->begin(), archives->end(), [](const ArchiveFileInfo& lhs,
                                                     const ArchiveFileInfo& rhs) {
        if (lhs.modified_time == rhs.modified_time) {
            return lhs.path.filename().string() > rhs.path.filename().string();
        }
        return lhs.modified_time > rhs.modified_time;
    });
}

using Rotation = std::pair<std::uint64_t, std::uint64_t>;

std::optional<Rotation> RotationKey(const std::filesystem::path& active, const ArchiveFileInfo& file) {
    const auto name = file.path.filename().string();
    const auto prefix = active.stem().string().size() + 1;
    const auto suffix = active.extension().string().size();
    if (name.size() <= prefix + suffix) return std::nullopt;
    const char* begin = name.data() + prefix;
    const char* end = name.data() + name.size() - suffix;
    Rotation key;
    const auto time = std::from_chars(begin, end, key.first);
    if (time.ec != std::errc{} || time.ptr == end || *time.ptr != '.') return std::nullopt;
    const auto seq = std::from_chars(time.ptr + 1, end, key.second);
    if (seq.ec != std::errc{} || seq.ptr != end) return std::nullopt;
    return key;
}

// 같은 밀리초에 여러 번 회전하면 문자열 비교에서 9가 10보다 앞선다.
// 생성기가 붙인 두 숫자를 비교하고, 예전 형식은 기존 수정 시각 순의 자리에 둔다.
void OrderRotatedEventFiles(const std::filesystem::path& active, std::vector<ArchiveFileInfo>& files) {
    std::vector<std::pair<Rotation, ArchiveFileInfo>> rotated;
    std::vector<std::size_t> positions;
    for (std::size_t i = 0; i < files.size(); ++i) {
        const auto key = RotationKey(active, files[i]);
        if (!key) continue;
        positions.push_back(i);
        rotated.emplace_back(*key, std::move(files[i]));
    }
    std::stable_sort(rotated.begin(), rotated.end(), [](const auto& a, const auto& b) {
        return a.first > b.first;
    });
    for (std::size_t i = 0; i < positions.size(); ++i) {
        files[positions[i]] = std::move(rotated[i].second);
    }
}

std::filesystem::path BuildArchivePath(const std::filesystem::path& active_path) {
    const std::filesystem::path parent = active_path.parent_path();
    const std::string stem = active_path.stem().string();
    const std::string ext = active_path.extension().string();
    // 재시작과 시계 역행을 지나도 회전 번호는 증가한다. 기록 내용과 파일 수정 시각은 그대로 둔다.
    std::string error;
    auto stamp = NowMs();
    for (const auto& file : ListEventStorageArchives(active_path, &error)) {
        const auto key = RotationKey(active_path, file);
        if (!key || key->first < stamp) continue;
        if (key->first == std::numeric_limits<std::uint64_t>::max()) return {};
        stamp = key->first + 1;
    }
    if (!error.empty()) return {};
    const auto name = stem + "." + std::to_string(stamp) + "." + std::to_string(NextSequence()) + ext;
    const auto archive = parent / name;
    std::error_code ec;
    if (std::filesystem::exists(archive, ec) || ec) return {};
    return archive;
}

bool RotateActiveEventStorageIfNeeded(std::uint64_t next_record_bytes,
                                      bool* rotated,
                                      std::string* error_message) {
    if (rotated != nullptr) {
        *rotated = false;
    }
    const auto& config = core::GetAnalysisRuntimeConfig();
    if (config.analysis_event_storage_max_file_bytes == 0) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const std::filesystem::path active_path = EventStorageActivePath();
    if (active_path.empty()) {
        if (error_message != nullptr) {
            *error_message = "event storage active path is empty";
        }
        return false;
    }
    if (!EnsureParentDirectory(active_path, error_message)) {
        return false;
    }
    std::error_code ec;
    if (!std::filesystem::exists(active_path, ec)) {
        if (error_message != nullptr) {
            *error_message = ec ? ec.message() : "";
        }
        return !ec;
    }
    const std::uint64_t current_size = static_cast<std::uint64_t>(std::filesystem::file_size(active_path, ec));
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    if (current_size == 0 ||
        current_size + next_record_bytes <= config.analysis_event_storage_max_file_bytes) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const std::filesystem::path archive_path = BuildArchivePath(active_path);
    if (archive_path.empty()) {
        if (error_message) *error_message = "cannot determine event archive order";
        return false;
    }
    std::filesystem::rename(active_path, archive_path, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    if (rotated != nullptr) {
        *rotated = true;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

struct RetentionResult {
    std::uint64_t deleted_count{0};
    std::uint64_t deleted_bytes{0};
    std::uint64_t failed_count{0};
    std::string last_error;
};

RetentionResult ApplyEventStorageRetention() {
    RetentionResult result;
    const auto& config = core::GetAnalysisRuntimeConfig();
    if (config.analysis_event_storage_max_archives == 0 &&
        config.analysis_event_storage_max_total_bytes == 0) {
        return result;
    }
    std::string error_message;
    std::vector<ArchiveFileInfo> archives = ListEventStorageArchives(EventStorageActivePath(), &error_message);
    if (!error_message.empty()) {
        result.failed_count = 1;
        result.last_error = error_message;
        return result;
    }
    SortEventStorageArchivesOldestFirst(&archives);
    std::uint64_t total_bytes = 0;
    for (const auto& archive : archives) {
        total_bytes += archive.size_bytes;
    }
    auto delete_archive = [&](const ArchiveFileInfo& archive) {
        std::error_code ec;
        std::filesystem::remove(archive.path, ec);
        if (ec) {
            ++result.failed_count;
            result.last_error = ec.message();
            return false;
        }
        ++result.deleted_count;
        result.deleted_bytes += archive.size_bytes;
        if (total_bytes >= archive.size_bytes) {
            total_bytes -= archive.size_bytes;
        } else {
            total_bytes = 0;
        }
        return true;
    };

    std::size_t first_retained = 0;
    while (config.analysis_event_storage_max_archives > 0 &&
           archives.size() - first_retained > config.analysis_event_storage_max_archives) {
        delete_archive(archives[first_retained]);
        ++first_retained;
    }
    while (config.analysis_event_storage_max_total_bytes > 0 &&
           total_bytes > config.analysis_event_storage_max_total_bytes &&
           first_retained < archives.size()) {
        delete_archive(archives[first_retained]);
        ++first_retained;
    }
    return result;
}

// 복구·색인도 일반 조회와 같은 필수 필드 검증과 ID 이스케이프 해석을 사용한다.
bool ParseEventRecordLine(const std::string& line, ParsedEventRecordLine* record, bool key_only = false) {
    EventDisplayClock clock;
    if (record == nullptr || line.size() > kMaxEventRecordLineBytes ||
        !ValidateTopLevelJsonObject(line, key_only ? &clock : nullptr)) {
        return false;
    }
    const auto schema = ExtractTopLevelString(line, "schema");
    if (!schema.has_value() || *schema != "media-server.va.event-record.v1") {
        return false;
    }
    const auto track_id = ExtractTopLevelInt64(line, "trackId");
    const auto start_time = ExtractTopLevelInt64(line, "startTime");
    const auto update_time = ExtractTopLevelInt64(line, "updateTime");
    const auto end_time = ExtractTopLevelInt64(line, "endTime");
    if (!track_id.has_value() || *track_id < 0 || !start_time.has_value() ||
        !update_time.has_value() || !end_time.has_value()) {
        return false;
    }
    record->event_id = ExtractTopLevelString(line, "eventId").value_or("");
    record->start_time_ms = *start_time;
    record->update_time_ms = *update_time;
    record->end_time_ms = *end_time;
    if (key_only) {
        record->display_time_ms = clock.Resolve(*update_time);
        return true;
    }
    record->event_type = ExtractTopLevelString(line, "eventType").value_or("");
    record->stream_id = ExtractTopLevelString(line, "streamId").value_or("");
    record->channel_id = ExtractTopLevelString(line, "channelId").value_or("");
    record->track_id = static_cast<std::uint64_t>(*track_id);
    record->status = ExtractTopLevelString(line, "status").value_or("");
    record->zone_id = ExtractTopLevelString(line, "zoneId").value_or("");
    record->line_id = ExtractTopLevelString(line, "lineId").value_or("");
    record->scenario_name = ExtractTopLevelString(line, "scenarioName").value_or("");
    record->stream_epoch_id = ExtractTopLevelString(line, "streamEpochId").value_or("");
    record->scenario_phase = ExtractTopLevelString(line, "scenarioPhase").value_or("");
    record->snapshot_path = ExtractTopLevelString(line, "snapshotPath").value_or("");
    record->clip_path = ExtractTopLevelString(line, "clipPath").value_or("");
    return true;
}

// 미기록 표식 경로는 진단에 보존하되 검색과 증거 가용성에서 제외한다.
bool HasCapturedMedia(const std::string& path, const char* kind) {
    const std::filesystem::path file(path);
    return !path.empty() && !(file.extension() == ".json" && file.stem().extension() == kind);
}

std::string BuildVlmEvidenceRefsJson(const EventRecord& record) {
    const std::filesystem::path clip_manifest_path(record.clip_path);
    const bool has_clip_manifest = HasCapturedMedia(record.clip_path, ".clip");
    const bool has_frame_bundle_manifest =
        has_clip_manifest && clip_manifest_path.filename().string() == "manifest.json" &&
        clip_manifest_path.parent_path().filename().string().find(".clip") != std::string::npos;
    const std::filesystem::path frame_bundle_manifest_path =
        has_frame_bundle_manifest ? clip_manifest_path.parent_path() / "frame-bundle-manifest.json"
                                  : std::filesystem::path();
    const std::filesystem::path evidence_manifest_path =
        has_frame_bundle_manifest ? clip_manifest_path.parent_path() / "evidence-manifest.json"
                                  : std::filesystem::path();
    std::ostringstream out;
    out << "{"
        << "\"schema\":\"media-server.vlm-event-evidence-refs.v1\","
        << "\"inputMode\":\"event-short-evidence-ref-only\","
        << "\"evidenceManifest\":{"
        << "\"kind\":\"evidence-manifest\","
        << "\"available\":" << (has_frame_bundle_manifest ? "true" : "false") << ","
        << "\"path\":\"" << JsonEscape(evidence_manifest_path.string()) << "\","
        << "\"schema\":\"media-server.event-evidence-contract.v1\""
        << "},"
        << "\"eventFrame\":{"
        << "\"kind\":\"snapshot\","
        << "\"available\":" << (HasCapturedMedia(record.snapshot_path, ".snapshot") ? "true" : "false") << ","
        << "\"path\":\"" << JsonEscape(record.snapshot_path) << "\""
        << "},"
        << "\"bboxCrop\":{"
        << "\"kind\":\"bbox-crop\","
        << "\"available\":" << (HasCapturedMedia(record.bbox_crop_path, ".bbox-crop") ? "true" : "false") << ","
        << "\"path\":\"" << JsonEscape(record.bbox_crop_path) << "\","
        << "\"bbox\":{"
        << "\"x\":" << record.bbox.x << ","
        << "\"y\":" << record.bbox.y << ","
        << "\"width\":" << record.bbox.width << ","
        << "\"height\":" << record.bbox.height
        << "}"
        << "},"
        << "\"temporalContext\":{"
        << "\"kind\":\"clip-manifest\","
        << "\"available\":" << (HasCapturedMedia(record.clip_path, ".clip") ? "true" : "false") << ","
        << "\"path\":\"" << JsonEscape(record.clip_path) << "\","
        << "\"previousFrameRef\":\"vlmInputRefs.previousFrame\","
        << "\"eventFrameRef\":\"vlmInputRefs.eventFrame\","
        << "\"nextFrameRef\":\"vlmInputRefs.nextFrame\","
        << "\"frameBundleManifest\":\"" << JsonEscape(frame_bundle_manifest_path.string()) << "\""
        << "},"
        << "\"rawMediaEmbedded\":false,"
        << "\"sourceUrlExposed\":false,"
        << "\"credentialMaterialExposed\":false"
        << "}";
    return out.str();
}

bool AppendTopLevelJsonField(const std::string& object_json,
                             const std::string& key,
                             const std::string& value_json,
                             std::string* output) {
    if (output == nullptr || !ValidateTopLevelJsonObject(object_json)) {
        return false;
    }
    std::string trimmed = TrimCopy(object_json);
    if (trimmed.empty() || trimmed.back() != '}') {
        return false;
    }
    trimmed.pop_back();
    const std::string prefix = TrimCopy(trimmed);
    std::ostringstream out;
    out << prefix;
    if (!prefix.empty() && prefix.back() != '{') {
        out << ",";
    }
    out << "\"" << JsonEscape(key) << "\":" << value_json << "}";
    *output = out.str();
    return true;
}

void AttachVlmEvidenceRefs(EventRecord* record) {
    if (record == nullptr) {
        return;
    }
    const std::string refs = BuildVlmEvidenceRefsJson(*record);
    std::string merged;
    if (AppendTopLevelJsonField(record->metadata_json.empty() ? "{}" : record->metadata_json,
                                "vlmEvidenceRefs",
                                refs,
                                &merged)) {
        record->metadata_json = std::move(merged);
    }
}

struct EventStorageRecoveryScan {
    bool file_exists{false};
    std::uint64_t file_size_bytes{0};
    std::uint64_t skipped_corrupt_lines{0};
    std::uint64_t partial_line_count{0};
    std::uint64_t last_recovery_time_ms{0};
    std::string status{"not-run"};
    std::string last_error;
};

std::int64_t EventQueryEnd(const ParsedEventRecordLine& record) {
    if (record.end_time_ms > 0) return record.end_time_ms;
    return record.update_time_ms > 0 ? record.update_time_ms : record.start_time_ms;
}

// 초 단위로 범위를 넓혀 후보만 추린 뒤 원본의 밀리초와 모든 필터를 다시 대조한다.
// 범위 밖 값도 양 끝에 모아 누락을 막는다. 표시 시각은 원래 범위 필터와 독립적으로 보존한다.
std::uint32_t EventIndexSecond(std::int64_t ms) {
    return static_cast<std::uint32_t>(std::clamp<std::int64_t>(ms / 1000, 0, UINT32_MAX));
}

// 해시는 후보만 좁힌다. 원문과 권한 자료는 보관하지 않고 실제 후보를 다시 판독한다.
struct EventIdPosition {
    std::size_t hash;
    std::streamoff offset;
    std::uint32_t valid_before, corrupt_before;
    std::uint32_t start_second, end_second;
    std::int64_t display_time_ms;
};

struct EventFileIndex {
    EventStorageActiveFileSignature signature;
    EventStorageRecoveryScan recovery;
    std::vector<EventIdPosition> rows;
    bool complete{true};
    bool unterminated{false};
    bool valid_tail{false};
};

std::string RecoveryStatusForCounts(std::uint64_t skipped_corrupt_lines,
                                    std::uint64_t partial_line_count) {
    return skipped_corrupt_lines > 0 || partial_line_count > 0 ? "recovered" : "ok";
}

EventStorageRecoveryScan ScanActiveEventStorageFile(
    const std::filesystem::path& path,
    const EventStorageActiveFileSignature& signature, EventFileIndex& index,
    const EventFileIndex* prefix) {
    EventStorageRecoveryScan scan;
    scan.file_exists = signature.exists;
    scan.file_size_bytes = signature.size_bytes;
    scan.last_recovery_time_ms = NowMs();
    if (signature.error) {
        scan.status = "failed";
        scan.last_error = signature.error_message;
        return scan;
    }
    if (path.empty() || !signature.exists) {
        scan.status = "missing";
        return scan;
    }

    std::ifstream input(path);
    if (!input.good()) {
        scan.status = "failed";
        scan.last_error = "failed to open event storage file";
        return scan;
    }

    std::string line;
    std::streamoff offset = 0;
    if (prefix) {
        offset = static_cast<std::streamoff>(prefix->signature.size_bytes);
        input.seekg(offset);
        if (!input.good()) {
            scan.status = "failed";
            scan.last_error = "failed to seek event storage file";
            return scan;
        }
        // 독자가 보유한 색인은 바꾸지 않는다. 새로 읽은 행만 정렬한 뒤 기존 순서에 합친다.
        index.rows.reserve(prefix->rows.size() + 1);
        index.rows.insert(index.rows.end(), prefix->rows.begin(), prefix->rows.end());
        scan.skipped_corrupt_lines = prefix->recovery.skipped_corrupt_lines;
    }
    const auto prior_size = index.rows.size();
    // 저장기가 읽는 동안 덧붙인 다음 행은 다음 조회에서 읽는다.
    while (offset >= 0 && static_cast<std::uint64_t>(offset) < signature.size_bytes) {
        const BoundedLineRead read = ReadBoundedJsonLine(input, &line);
        if (read.status == BoundedLineStatus::kEnd) break;
        if (read.status == BoundedLineStatus::kReadError) {
            scan.status = "failed";
            scan.last_error = "failed to read event storage file";
            return scan;
        }
        const auto start = offset;
        const bool too_long = read.status == BoundedLineStatus::kTooLong;
        if (too_long && read.had_newline) {
            offset = input.tellg();
            if (offset < 0) index.complete = false;
        } else {
            offset += static_cast<std::streamoff>(line.size()) + read.had_newline;
        }
        if (!read.had_newline) index.unterminated = true;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (!too_long && TrimCopy(line).empty()) continue;
        ParsedEventRecordLine parsed;
        if (too_long || !ParseEventRecordLine(line, &parsed, true)) {
            ++scan.skipped_corrupt_lines;
            if (!read.had_newline) ++scan.partial_line_count;
            continue;
        }
        // 무제한 파일도 복구 수치는 끝까지 센다. 색인 한도 밖이면 기존 순차 조회를 쓴다.
        if (!index.complete) continue;
        if (index.rows.size() >= 1024 * 1024 || scan.skipped_corrupt_lines > UINT32_MAX) {
            index.complete = false;
            std::vector<EventIdPosition>().swap(index.rows);
            continue;
        }
        index.valid_tail = !read.had_newline;
        index.rows.push_back({std::hash<std::string>{}(parsed.event_id), start,
            static_cast<std::uint32_t>(index.rows.size()), static_cast<std::uint32_t>(scan.skipped_corrupt_lines),
            EventIndexSecond(parsed.start_time_ms), EventIndexSecond(EventQueryEnd(parsed)), parsed.display_time_ms});
    }
    if (offset < 0 || static_cast<std::uint64_t>(offset) != signature.size_bytes) index.complete = false;
    if (index.complete) {
        const auto by_id = [](const auto& a, const auto& b) {
            return std::tie(a.hash, a.offset) < std::tie(b.hash, b.offset);
        };
        const auto added = index.rows.begin() + prior_size;
        std::sort(added, index.rows.end(), by_id);
        if (prior_size) std::inplace_merge(index.rows.begin(), added, index.rows.end(), by_id);
    }
    scan.status = RecoveryStatusForCounts(scan.skipped_corrupt_lines, scan.partial_line_count);
    return scan;
}

// 같은 세대의 첫 요청만 파일을 해석한다. 이 잠금은 저장 큐와 쓰기 경로에서 사용하지 않는다.
std::shared_ptr<const EventFileIndex> ReadEventIndex(const EventStorageActiveFileSignature& signature) {
    static std::mutex mutex;
    static std::list<std::shared_ptr<const EventFileIndex>> recent;
    std::lock_guard lock(mutex);
    std::size_t bytes = 0;
    std::shared_ptr<const EventFileIndex> prefix;
    for (auto it = recent.begin(); it != recent.end();) {
        const auto& prior = (*it)->signature;
        if (SameActiveFileSignature(prior, signature)) {
            recent.splice(recent.begin(), recent, it);
            return recent.front();
        }
        if (prior.path == signature.path) {
            // 개행 없는 마지막 행은 추가 후 해석이 달라질 수 있어 처음부터 재검증한다.
            if ((*it)->complete && !(*it)->unterminated && ConfirmedEventAppend(prior, signature)) {
                prefix = *it;
            }
            it = recent.erase(it);
        } else {
            bytes += (*it)->rows.capacity() * sizeof(EventIdPosition);
            ++it;
        }
    }
    auto index = std::make_shared<EventFileIndex>();
    index->signature = signature;
    // 최초 색인을 읽을 때부터 제품 저장기의 연속 추가 여부를 추적한다.
    const bool active = signature.exists && signature.path == EventStorageActivePath();
    if (active) {
        std::lock_guard append_lock(g_event_append_mu);
        g_event_append = EventAppendSpan{signature, signature};
    }
    index->recovery = ScanActiveEventStorageFile(signature.path, signature, *index, prefix.get());
    const auto after = ReadActiveFileSignature(signature.path);
    const bool stable = SameActiveFileSignature(signature, after) ||
                        (active && !index->unterminated && ConfirmedEventAppend(signature, after));
    if (index->recovery.status == "failed" || !stable) {
        index->complete = false;
        return index;
    }
    bytes += index->rows.capacity() * sizeof(EventIdPosition);
    recent.push_front(index);
    while (recent.size() > 32 || bytes > 32 * 1024 * 1024) {
        bytes -= recent.back()->rows.capacity() * sizeof(EventIdPosition);
        recent.pop_back();
    }
    return index;
}

bool StringFilterMatches(const std::string& expected, const std::string& actual) {
    return expected.empty() || expected == actual;
}

bool EventRecordMatchesQuery(const ParsedEventRecordLine& record,
                             const EventRecordQueryOptions& options) {
    if (!StringFilterMatches(options.event_id, record.event_id) ||
        (options.exact_update_time_ms && record.update_time_ms != *options.exact_update_time_ms) ||
        !StringFilterMatches(options.event_type, record.event_type) ||
        !StringFilterMatches(options.stream_id, record.stream_id) ||
        !StringFilterMatches(options.channel_id, record.channel_id) ||
        !StringFilterMatches(options.status, record.status) ||
        !StringFilterMatches(options.zone_id, record.zone_id) ||
        !StringFilterMatches(options.line_id, record.line_id) ||
        !StringFilterMatches(options.scenario_name, record.scenario_name) ||
        !StringFilterMatches(options.scenario_phase, record.scenario_phase)) {
        return false;
    }
    if (options.has_track_id && record.track_id != options.track_id) {
        return false;
    }
    if (!options.evidence.empty()) {
        const bool has_snapshot = HasCapturedMedia(record.snapshot_path, ".snapshot");
        const bool has_clip = HasCapturedMedia(record.clip_path, ".clip");
        if ((options.evidence == "snapshot" && !has_snapshot) ||
            (options.evidence == "clip" && !has_clip) ||
            (options.evidence == "any" && !has_snapshot && !has_clip) ||
            (options.evidence == "both" && (!has_snapshot || !has_clip)) ||
            (options.evidence == "missing" && (has_snapshot || has_clip))) {
            return false;
        }
    }
    if (options.has_start_time_ms && EventQueryEnd(record) < options.start_time_ms) {
        return false;
    }
    if (options.has_end_time_ms && record.start_time_ms > options.end_time_ms) {
        return false;
    }
    return true;
}

// 일치 후보만 원본에서 읽는다. 조기 종료 시에는 해당 행까지의 통계만 합산한다.
// 읽는 동안 파일이 달라지면 임시 결과를 버리고 일반 조회로 다시 읽는다.
bool TryIndexedEventQuery(const std::filesystem::path& path, const EventRecordQueryOptions& options,
                          std::size_t limit, bool archive, EventRecordQueryResult& result) {
    const auto signature = ReadActiveFileSignature(path);
    if (signature.error || !signature.exists) return false;
    const auto index = ReadEventIndex(signature);
    if (!index->complete) return false;
    std::ifstream input(path, std::ios::binary);
    if (!input.good()) return false;

    const auto& rows = index->rows;
    auto first = rows.begin(), last = rows.end();
    std::vector<EventIdPosition> window;
    if (!options.event_id.empty()) {
        const auto hash = std::hash<std::string>{}(options.event_id);
        first = std::lower_bound(first, last, hash,
            [](const auto& entry, auto key) { return entry.hash < key; });
        last = std::upper_bound(first, last, hash,
            [](auto key, const auto& entry) { return key < entry.hash; });
    } else {
        // 색인은 ID 순서다. 좁은 시간 조회에 한해 파일 순서를 복원하고, 큰 범위는 순차 조회에 맡긴다.
        const auto lower = EventIndexSecond(options.start_time_ms);
        const auto upper = EventIndexSecond(options.end_time_ms);
        for (const auto& entry : rows) {
            if (options.has_start_time_ms && entry.end_second < lower) continue;
            if (options.has_end_time_ms && entry.start_second > upper) continue;
            if (window.size() >= 4096) return false;
            window.push_back(entry);
        }
        std::sort(window.begin(), window.end(), [](const auto& a, const auto& b) { return a.offset < b.offset; });
        first = window.cbegin();
        last = window.cend();
    }

    // 개행 없는 마지막 행은 정방향에서만 완성된 JSON을 허용한다.
    const bool reverse = options.newest_first;
    const auto valid = rows.size() - (reverse && index->valid_tail);
    auto corrupt = index->recovery.skipped_corrupt_lines;
    auto partial = index->recovery.partial_line_count;
    if (reverse && index->unterminated && !partial) {
        ++corrupt;
        ++partial;
    }
    std::size_t scanned = valid;
    auto matched = result.matched_records;
    std::vector<std::string> selected;
    bool more = false;
    while (first != last) {
        const auto& entry = reverse ? *--last : *first++;
        if (entry.valid_before >= valid) continue;
        input.seekg(entry.offset);
        std::string line;
        if (ReadBoundedJsonLine(input, &line).status != BoundedLineStatus::kLine) return false;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        ParsedEventRecordLine parsed;
        if (!ParseEventRecordLine(line, &parsed)) return false;
        if (!EventRecordMatchesQuery(parsed, options)) continue;
        if (matched++ < options.offset) continue;
        if (result.records_json.size() + selected.size() >= limit) {
            more = true;
            scanned = reverse ? valid - entry.valid_before : entry.valid_before + 1;
            corrupt = reverse ? corrupt - entry.corrupt_before : entry.corrupt_before;
            if (!reverse) partial = 0;
            break;
        }
        selected.push_back(std::move(line));
    }
    if (!SameActiveFileSignature(signature, ReadActiveFileSignature(path))) return false;
    if (archive) result.archive_records_scanned += scanned;
    result.matched_records = matched;
    result.skipped_corrupt_lines += corrupt;
    result.partial_line_count += partial;
    result.has_more = result.truncated = more;
    for (auto& line : selected) result.records_json.push_back(std::move(line));
    return true;
}

std::string TrimForLog(std::string value) {
    value.erase(std::remove(value.begin(), value.end(), '\n'), value.end());
    value.erase(std::remove(value.begin(), value.end(), '\r'), value.end());
    constexpr std::size_t kMaxLogLength = 240;
    if (value.size() > kMaxLogLength) {
        value.resize(kMaxLogLength);
        value += "...";
    }
    return value;
}

std::string SanitizePathToken(const std::string& value) {
    std::string out;
    out.reserve(value.size());
    for (const unsigned char ch : value) {
        if (std::isalnum(ch) != 0 || ch == '-' || ch == '_') {
            out.push_back(static_cast<char>(ch));
        } else {
            out.push_back('_');
        }
    }
    return out.empty() ? "event" : out;
}

std::string FrameBufferKey(const std::string& stream_id, const std::string& channel_id) {
    return (stream_id.empty() ? "*" : stream_id) + "\n" +
           (channel_id.empty() ? (stream_id.empty() ? "*" : stream_id) : channel_id);
}

std::int64_t FrameTimestampMs(const RawVideoFrame& frame) {
    if (frame.pts >= 0) {
        return frame.pts / 1000000LL;
    }
    return static_cast<std::int64_t>(NowMs());
}

struct BufferedEventFrame {
    // 버퍼에서 빠진 뒤에도 선택된 원본은 불변으로 공유한다.
    std::shared_ptr<const RawVideoFrame> frame;
    std::int64_t timestamp_ms{0};
    std::uint64_t sequence{0};
    std::uint64_t epoch{0};
};

using StorageClock = std::chrono::steady_clock;

struct StorageCosts {
    std::uint64_t wait{}, encode{}, publish{}, copy{}, clone{}, epoch{};
    std::size_t selected{}, buffered{};
    std::size_t snapshot_encodes{}, snapshot_hits{}, crop_encodes{}, crop_hits{}, crop_fallbacks{};
    std::size_t frame_encodes{}, webm_encodes{};
    std::int64_t first{-1}, last{-1};
};

struct Measure {
    std::uint64_t& total;
    StorageClock::time_point start{StorageClock::now()};
    ~Measure() {
        total += std::chrono::duration_cast<std::chrono::nanoseconds>(StorageClock::now() - start).count();
    }
};

struct EncodedMedia {
    std::string extension;
    std::string content_type;
    std::vector<unsigned char> data;
    bool fallback_encoder{false};
    std::string fallback_reason;
};

constexpr std::size_t kMaxBufferedRecorderStreams = 32;
constexpr std::size_t kMaxBufferedFramesPerStream = 180;
constexpr std::size_t kMaxClipOutputFrames = 120;

bool EncodePortablePixmap(const RawVideoFrame& frame,
                          EncodedMedia* output,
                          std::string* error_message) {
    if (output == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing recorder frame output";
        }
        return false;
    }
    if (frame.width <= 0 || frame.height <= 0 || frame.data.empty()) {
        if (error_message != nullptr) {
            *error_message = "missing raw frame data";
        }
        return false;
    }
    const std::size_t pixel_count =
        static_cast<std::size_t>(frame.width) * static_cast<std::size_t>(frame.height);
    std::ostringstream header;
    if (frame.format == PixelFormat::Gray8) {
        if (frame.data.size() < pixel_count) {
            if (error_message != nullptr) {
                *error_message = "gray recorder frame is smaller than expected";
            }
            return false;
        }
        header << "P5\n" << frame.width << " " << frame.height << "\n255\n";
        const std::string header_text = header.str();
        output->data.assign(header_text.begin(), header_text.end());
        output->data.insert(output->data.end(), frame.data.begin(), frame.data.begin() + pixel_count);
        output->extension = ".pgm";
        output->content_type = "image/x-portable-graymap";
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    if (frame.format != PixelFormat::RGB && frame.format != PixelFormat::BGR) {
        if (error_message != nullptr) {
            *error_message = "recorder fallback supports RGB/BGR/Gray8 frames only";
        }
        return false;
    }
    const std::size_t expected_size = pixel_count * 3U;
    if (frame.data.size() < expected_size) {
        if (error_message != nullptr) {
            *error_message = "rgb recorder frame is smaller than expected";
        }
        return false;
    }
    header << "P6\n" << frame.width << " " << frame.height << "\n255\n";
    const std::string header_text = header.str();
    output->data.assign(header_text.begin(), header_text.end());
    output->data.reserve(output->data.size() + expected_size);
    if (frame.format == PixelFormat::RGB) {
        output->data.insert(output->data.end(), frame.data.begin(), frame.data.begin() + expected_size);
    } else {
        for (std::size_t index = 0; index + 2 < expected_size; index += 3) {
            output->data.push_back(frame.data[index + 2]);
            output->data.push_back(frame.data[index + 1]);
            output->data.push_back(frame.data[index]);
        }
    }
    output->extension = ".ppm";
    output->content_type = "image/x-portable-pixmap";
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool EncodeRecorderFrame(const RawVideoFrame& frame,
                         int quality,
                         EncodedMedia* output,
                         std::string* error_message) {
    if (output == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing recorder frame output";
        }
        return false;
    }
    *output = EncodedMedia{};
    EncodedImage jpeg;
    std::string jpeg_error;
    if (EncodeJpeg(frame, quality, &jpeg, &jpeg_error)) {
        output->extension = ".jpg";
        output->content_type = jpeg.content_type.empty() ? "image/jpeg" : jpeg.content_type;
        output->data = std::move(jpeg.data);
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    std::string fallback_error;
    if (!EncodePortablePixmap(frame, output, &fallback_error)) {
        if (error_message != nullptr) {
            *error_message = jpeg_error.empty() ? fallback_error : jpeg_error + "; " + fallback_error;
        }
        return false;
    }
    output->fallback_encoder = true;
    output->fallback_reason = jpeg_error;
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

int ClampPixelIndex(float normalized, int max_value) {
    if (max_value <= 0) {
        return 0;
    }
    if (!(normalized > 0)) return 0;
    if (normalized >= 1) return max_value - 1;
    const double pixel = std::floor(normalized * static_cast<float>(max_value));
    return static_cast<int>(std::min<double>(pixel, max_value - 1));
}

int PixelChannelCount(PixelFormat format) {
    if (format == PixelFormat::RGB || format == PixelFormat::BGR) {
        return 3;
    }
    if (format == PixelFormat::Gray8) {
        return 1;
    }
    return 0;
}

// 프레임의 단조 순번과 세대에 실제 픽셀 사각형, 포맷, 품질을 결합한다.
// 정규화 좌표가 달라도 선택된 영역이 같으면 동일한 인코딩 입력이다.
struct CropKey {
    std::uint64_t epoch{}, sequence{};
    int x{}, y{}, width{}, height{};
    PixelFormat format{};
    int quality{85};
    bool operator==(const CropKey& other) const {
        return std::tie(epoch, sequence, x, y, width, height, format, quality) ==
               std::tie(other.epoch, other.sequence, other.x, other.y, other.width, other.height,
                        other.format, other.quality);
    }
};

std::optional<CropKey> SelectCrop(const BufferedEventFrame& source, const RectF& bbox) {
    const auto& frame = *source.frame;
    const auto channels = PixelChannelCount(frame.format);
    if (channels == 0 || frame.width <= 0 || frame.height <= 0 ||
        static_cast<std::size_t>(frame.width) > frame.data.size() / channels / frame.height ||
        !std::isfinite(bbox.x) || !std::isfinite(bbox.y) ||
        !std::isfinite(bbox.width) || !std::isfinite(bbox.height)) return {};
    CropKey area{source.epoch, source.sequence};
    area.format = frame.format;
    area.x = ClampPixelIndex(bbox.x, frame.width);
    area.y = ClampPixelIndex(bbox.y, frame.height);
    area.width = std::max(1, ClampPixelIndex(bbox.x + bbox.width, frame.width) - area.x + 1);
    area.height = std::max(1, ClampPixelIndex(bbox.y + bbox.height, frame.height) - area.y + 1);
    return area;
}

RawVideoFrame CropFrameToBbox(const RawVideoFrame& frame, const CropKey& area) {
    const int channels = PixelChannelCount(frame.format);
    const int x0 = area.x, y0 = area.y, crop_width = area.width, crop_height = area.height;
    RawVideoFrame crop;
    crop.source_key = frame.source_key;
    crop.track_id = frame.track_id;
    crop.width = crop_width;
    crop.height = crop_height;
    crop.format = frame.format;
    crop.pts = frame.pts;
    crop.data.resize(static_cast<std::size_t>(crop_width) *
                     static_cast<std::size_t>(crop_height) *
                     static_cast<std::size_t>(channels));

    for (int row = 0; row < crop_height; ++row) {
        const std::size_t source_offset =
            (static_cast<std::size_t>(y0 + row) * static_cast<std::size_t>(frame.width) +
             static_cast<std::size_t>(x0)) *
            static_cast<std::size_t>(channels);
        const std::size_t target_offset =
            static_cast<std::size_t>(row) * static_cast<std::size_t>(crop_width) *
            static_cast<std::size_t>(channels);
        const std::size_t row_bytes =
            static_cast<std::size_t>(crop_width) * static_cast<std::size_t>(channels);
        std::copy(frame.data.begin() + static_cast<std::ptrdiff_t>(source_offset),
                  frame.data.begin() + static_cast<std::ptrdiff_t>(source_offset + row_bytes),
                  crop.data.begin() + static_cast<std::ptrdiff_t>(target_offset));
    }

    return crop;
}

// 매니페스트에는 최종 경로만 기록한다. 출력은 같은 파일시스템의 전용 디렉터리에
// 완성하고, 닫기 성공 후 이름을 배타적으로 게시한다. 중단 잔재는 다음 실행에서
// 읽거나 덮어쓰지 않는다. 서로 다른 루트의 완료 여부는 마지막 JSONL 행으로 판단한다.
class MediaPublication {
public:
    explicit MediaPublication(std::filesystem::path root) : root_(std::move(root)) {}
    MediaPublication(const MediaPublication&) = delete;
    MediaPublication& operator=(const MediaPublication&) = delete;

    bool Begin(std::string* error) {
        if (!EnsureParentDirectory(root_ / "entry", error)) return false;
        auto name = (root_ / ".event-pending-XXXXXX").string();
        if (!::mkdtemp(name.data())) return Fail(error);
        staging_ = name;
        if (::lstat(staging_.c_str(), &identity_) != 0 || !S_ISDIR(identity_.st_mode) ||
            identity_.st_uid != ::geteuid() || (identity_.st_mode & 0077)) return Fail(error);
        active_ = this;
        return true;
    }

    ~MediaPublication() {
        if (active_ == this) active_ = nullptr;
        if (OwnsStaging()) {
            std::error_code ec;
            std::filesystem::remove_all(staging_, ec);
        }
    }

    static std::filesystem::path Output(const std::filesystem::path& final) {
        if (!active_) return final;
        const auto relative = final.lexically_relative(active_->root_);
        if (relative.empty() || *relative.begin() == "..") return {};
        return active_->staging_ / relative;
    }

    void EndWrite() { active_ = nullptr; }

    static std::optional<dev_t> OutputDevice() {
        return active_ ? std::optional<dev_t>(active_->identity_.st_dev) : std::nullopt;
    }

    bool Commit(std::string* error) {
        if (!OwnsStaging()) {
            if (error) *error = "media staging ownership changed";
            return false;
        }
        std::error_code ec;
        std::vector<std::filesystem::path> files;
        for (std::filesystem::directory_iterator it(staging_, ec), end; !ec && it != end; it.increment(ec))
            files.push_back(it->path());
        if (ec || files.empty()) {
            if (error) *error = ec ? ec.message() : "empty media publication";
            return false;
        }
        // 스냅샷은 매체를 먼저 게시한다. 클립은 전체 디렉터리를 한 번에 옮긴다.
        std::stable_partition(files.begin(), files.end(), [](const auto& p) { return p.extension() != ".json"; });
        for (const auto& file : files) {
            struct stat info{};
            if (::lstat(file.c_str(), &info) != 0 || info.st_uid != ::geteuid() ||
                !(S_ISDIR(info.st_mode) || (S_ISREG(info.st_mode) && info.st_nlink == 1))) {
                if (error) *error = "unexpected staged media type or ownership";
                return false;
            }
            const auto final = root_ / file.filename();
            if (::lstat(final.c_str(), &info) == 0 || errno != ENOENT) {
                if (error) *error = "existing or inaccessible media destination";
                return false;
            }
        }
        for (const auto& file : files) {
            const auto final = root_ / file.filename();
#ifdef __APPLE__
            if (::renamex_np(file.c_str(), final.c_str(), RENAME_EXCL) != 0) return Fail(error);
#elif defined(__linux__)
            if (::syscall(SYS_renameat2, AT_FDCWD, file.c_str(), AT_FDCWD, final.c_str(), RENAME_NOREPLACE) != 0)
                return Fail(error);
#else
            if (error) *error = "exclusive media publication unavailable";
            return false;
#endif
        }
        return true;
    }

private:
    static bool Fail(std::string* error) {
        if (error) *error = std::strerror(errno);
        return false;
    }
    bool OwnsStaging() const {
        struct stat info{};
        return !staging_.empty() && ::lstat(staging_.c_str(), &info) == 0 && S_ISDIR(info.st_mode) &&
               info.st_uid == ::geteuid() && info.st_dev == identity_.st_dev && info.st_ino == identity_.st_ino;
    }
    struct stat identity_{};
    inline static thread_local MediaPublication* active_{nullptr};
    std::filesystem::path root_, staging_;
};

using PendingMedia = std::vector<std::unique_ptr<MediaPublication>>;

template<class Write>
bool PrepareMedia(PendingMedia& pending, const EventMediaHookOptions& options, std::string* error, Write write) {
    if (!options.enabled) return write();
    auto publication = std::make_unique<MediaPublication>(options.directory.empty() ? "." : options.directory);
    if (!publication->Begin(error) || !write()) return false;
    publication->EndWrite();
    pending.push_back(std::move(publication));
    return true;
}

bool WriteBinaryFile(const std::filesystem::path& path,
                     const std::vector<unsigned char>& data,
                     std::string* error_message) {
    if (!EnsureParentDirectory(MediaPublication::Output(path), error_message)) {
        return false;
    }
    std::ofstream output(MediaPublication::Output(path), std::ios::out | std::ios::binary | std::ios::trunc);
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open recorder media output";
        }
        return false;
    }
    output.write(reinterpret_cast<const char*>(data.data()), static_cast<std::streamsize>(data.size()));
    output.close();
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write recorder media output";
        }
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

struct EncodedClipResult {
    std::string job_id;
    std::string manifest_path;
    std::string media_path;
    std::string format{"webm"};
    std::string codec{"vp8"};
    std::string content_type{"video/webm"};
    std::string extension{".webm"};
    std::size_t frame_count{0};
    std::uint64_t byte_size{0};
    int fps{1};
    int duration_ms{0};
    std::uint64_t cleanup_deleted_entries{0};
};

// 단조 sequence가 불변 픽셀·형식·시각을 식별한다. JPEG 품질과 VP8 FPS를 구분하고
// 완성 WebM은 전체 순서가 같은 경우에만 쓴다. 사건 경로·증명·시각은 매번 새로 만든다.
enum class EncodingKind { Snapshot, Crop, Keyframe, Webm };

struct MediaEncoding {
    EncodingKind kind;
    std::vector<std::uint64_t> sequences;
    int fps{0};
    int duration_ms{0};
    EncodedMedia media;
    std::optional<CropKey> crop;
    std::string caps;
};

// 원본 순번은 불변 프레임 하나를 가리킨다. 외부에서 수정·삭제할 수 있는 사건 파일을
// 다음 사건의 입력으로 읽지 않는다. 이름을 먼저 제거한 파일만 저장 작업자가 보유한다.
class FrameFile {
public:
    FrameFile() = default;
    FrameFile(const FrameFile&) = delete;
    FrameFile& operator=(const FrameFile&) = delete;
    ~FrameFile() { if (fd_ >= 0) ::close(fd_); }

    bool Prepare(const std::filesystem::path& directory, const std::vector<unsigned char>& bytes) {
        // 새 파일의 권한은 기존 매체 쓰기와 같은 umask를 따른다. 비공개 디렉터리에서
        // 이름을 없앤 후에만 내용을 쓴다. 생성 실패 시 일반 인코딩 출력으로 돌아간다.
        auto scratch = (directory / ".frame-XXXXXX").string();
        if (!::mkdtemp(scratch.data())) return false;
        const auto path = scratch + "/image";
        fd_ = ::open(path.c_str(), O_CREAT | O_EXCL | O_RDWR | O_CLOEXEC, 0666);
        const bool removed = fd_ >= 0 && ::unlink(path.c_str()) == 0;
        const bool cleared = ::rmdir(scratch.c_str()) == 0;
        struct stat info{};
        if (!removed || !cleared || ::fstat(fd_, &info) || info.st_nlink != 0) return false;
        // 현재도 후속 매체·목록·JSONL 파일을 열 여유가 있을 때만 캐시한다.
        int spare[8];
        int count = 0;
        while (count < 8) {
            const int copy = ::fcntl(fd_, F_DUPFD_CLOEXEC, 0);
            if (copy < 0) break;
            spare[count++] = copy;
        }
        for (int n = 0; n < count; ++n) ::close(spare[n]);
        if (count != 8 || !WriteAll(fd_, bytes.data(), bytes.size())) return false;
        device_ = info.st_dev;
        size_ = bytes.size();
        return true;
    }

    // 새 inode만 만든다. 복제를 지원하지 않는 볼륨에서는 같은 바이트를 복사한다.
    bool Publish(const std::filesystem::path& path, bool& cloned, bool allow_clone = true,
                 std::optional<dev_t> output_device = {}) const {
        cloned = false;
#ifdef __APPLE__
        if (allow_clone && ::fclonefileat(fd_, AT_FDCWD, path.c_str(), CLONE_NOOWNERCOPY) == 0) {
            cloned = true;
            return true;
        }
#endif
        const int output = OpenOutput(path);
        if (output < 0) return false;
#ifdef __linux__
        // 이 불변 원본과 동일한 전용 staging 장치에서 복제가 지원되지 않는 경우만 기억한다.
        const bool same_device = output_device && *output_device == device_;
        if (allow_clone && (!same_device || !clone_unsupported_.load(std::memory_order_relaxed))) {
            cloned = ::ioctl(output, FICLONE, fd_) == 0;
            if (!cloned && same_device && (errno == EOPNOTSUPP || errno == ENOTTY)) {
                clone_unsupported_.store(true, std::memory_order_relaxed);
            }
        }
#endif
        const bool written = cloned || CopyTo(output);
        const bool closed = ::close(output) == 0;
        return written && closed;
    }

    static bool WriteDirect(const std::filesystem::path& path, const std::vector<unsigned char>& bytes) {
        const int output = OpenOutput(path);
        if (output < 0) return false;
        const bool written = WriteAll(output, bytes.data(), bytes.size());
        return ::close(output) == 0 && written;
    }

    std::size_t Size() const { return size_; }

private:
    static int OpenOutput(const std::filesystem::path& path) {
        int output = ::open(path.c_str(), O_WRONLY | O_CREAT | O_EXCL | O_CLOEXEC, 0666);
        if (output < 0 && errno == EEXIST) {
            // 같은 사건을 다시 쓰는 기존 경로도 단일 소유 일반 파일에 한정한다.
            output = ::open(path.c_str(), O_WRONLY | O_NONBLOCK | O_NOFOLLOW | O_CLOEXEC);
            if (output < 0) return -1;
            struct stat info{};
            if (::fstat(output, &info) || !S_ISREG(info.st_mode) || info.st_nlink != 1 ||
                info.st_uid != ::geteuid() || ::ftruncate(output, 0)) {
                ::close(output);
                return -1;
            }
        }
        if (output < 0) return -1;
        return output;
    }

    static bool WriteAll(int fd, const unsigned char* bytes, std::size_t remaining) {
        while (remaining) {
            const auto count = ::write(fd, bytes, remaining);
            if (count < 0 && errno == EINTR) continue;
            if (count <= 0) return false;
            bytes += count;
            remaining -= static_cast<std::size_t>(count);
        }
        return true;
    }

    bool CopyTo(int output) const {
        unsigned char block[65536];
        std::size_t offset = 0;
#ifdef __linux__
        // 커널 복사도 목적지는 독립 inode다. 미지원·부분 복사 시 남은 바이트만 이어 쓴다.
        off_t source = 0;
        while (offset < size_) {
            const auto count = ::syscall(SYS_copy_file_range, fd_, &source, output, nullptr, size_ - offset, 0);
            if (count < 0 && errno == EINTR) continue;
            if (count <= 0) break;
            offset += static_cast<std::size_t>(count);
        }
#endif
        while (offset < size_) {
            const auto count = ::pread(fd_, block, std::min(sizeof(block), size_ - offset), offset);
            if (count < 0 && errno == EINTR) continue;
            if (count <= 0 || !WriteAll(output, block, static_cast<std::size_t>(count))) return false;
            offset += static_cast<std::size_t>(count);
        }
        return true;
    }

    int fd_{-1};
    dev_t device_{};
    mutable std::atomic<bool> clone_unsupported_{false};
    std::size_t size_{0};
};

// JPEG 창 하나가 메모리 캐시를 순환 축출하지 않도록 파일과 VP8 버퍼의 예산을 분리한다.
// 대기열이 비거나 작업자가 끝나면 열린 파일도 모두 반환된다.
class FrameFiles {
public:
    struct Entry {
        std::uint64_t sequence;
        std::string extension;
        FrameFile file;
    };

    const Entry* Find(std::uint64_t sequence) {
        for (auto it = files_.begin(); it != files_.end(); ++it) {
            if (it->sequence != sequence) continue;
            files_.splice(files_.begin(), files_, it);
            return &files_.front();
        }
        return nullptr;
    }

    const Entry* Save(std::uint64_t sequence, const std::filesystem::path& dir, const EncodedMedia& media) {
        const auto bytes = media.data.size();
        if (media.fallback_encoder || !bytes || bytes > kBytes) return nullptr;
        const auto limit = Limit();
        if (!limit) return nullptr;
        while (files_.size() >= limit || bytes > kBytes - retained_) {
            retained_ -= files_.back().file.Size();
            files_.pop_back();
        }
        auto& entry = files_.emplace_front();
        entry.sequence = sequence;
        entry.extension = media.extension;
        if (!entry.file.Prepare(dir, media.data)) {
            files_.clear();
            retained_ = 0;
            return nullptr;
        }
        retained_ += bytes;
        return &entry;
    }

    static std::size_t Limit() {
        // 낮은 FD 상한에서는 저장 작업자가 프로세스 한도의 1/8까지만 보유한다.
        static const auto limit = [] {
            struct rlimit value{};
            return ::getrlimit(RLIMIT_NOFILE, &value) == 0
                ? std::min<std::size_t>(kMaxClipOutputFrames, value.rlim_cur / 8) : std::size_t{0};
        }();
        return limit;
    }

    static constexpr std::size_t kBytes = 64 * 1024 * 1024;
    std::size_t Count() const { return files_.size(); }
    std::size_t Bytes() const { return retained_; }

private:
    std::list<Entry> files_;
    std::size_t retained_{0};
};

class FrameWriters;
class ClipEncoding {
public:
    std::shared_ptr<FrameWriters> writers;
    StorageCosts costs;
    std::optional<std::vector<BufferedEventFrame>> selected;
    FrameFiles frames;
    std::size_t frame_hits{0};
    std::size_t frame_clones{0};
    static constexpr std::size_t kLimit = 16 * 1024 * 1024;

    ClipEncoding() = default;
    explicit ClipEncoding(std::size_t bytes) : limit_(bytes), entries_(512 * bytes / kLimit) {}
    void Release() { *this = ClipEncoding(limit_); }

    std::shared_ptr<const MediaEncoding> Find(EncodingKind kind,
                                             const std::vector<std::uint64_t>& sequences,
                                             int fps = 0,
                                             const std::optional<CropKey>& crop = {}) {
        for (auto it = recent_.begin(); it != recent_.end(); ++it) {
            const auto& entry = **it;
            if (entry.kind == kind && entry.sequences == sequences && entry.crop == crop &&
                (kind != EncodingKind::Keyframe || entry.fps == fps)) {
                recent_.splice(recent_.begin(), recent_, it);
                return recent_.front();
            }
        }
        return {};
    }

    // 단일 저장 작업자가 보유하는 모든 인코딩 버퍼의 할당 용량을 합산한다.
    // 작은 프레임도 항목 수를 제한하고 유휴 시에는 전부 반환한다.
    void Retain(std::shared_ptr<const MediaEncoding> entry) {
        const auto bytes = entry->media.data.capacity();
        if (entry->media.fallback_encoder || entry->media.data.empty() || bytes > limit_) return;
        while (recent_.size() >= entries_ || bytes > limit_ - retained_) {
            retained_ -= recent_.back()->media.data.capacity();
            recent_.pop_back();
        }
        retained_ += bytes;
        recent_.push_front(std::move(entry));
    }

    bool Empty() const { return recent_.empty() && frames.Count() == 0; }
    std::size_t Remaining() const { return limit_ - retained_; }

private:
    std::size_t limit_{kLimit}, entries_{512};
    std::list<std::shared_ptr<const MediaEncoding>> recent_;
    std::size_t retained_{0};
};

std::shared_ptr<const MediaEncoding> SnapshotImage(ClipEncoding& cache,
                                                   const BufferedEventFrame& frame,
                                                   std::string* error_message) {
    if (auto hit = cache.Find(EncodingKind::Snapshot, {frame.sequence})) {
        ++cache.costs.snapshot_hits;
        return hit;
    }
    ++cache.costs.snapshot_encodes;
    auto entry = std::make_shared<MediaEncoding>();
    entry->kind = EncodingKind::Snapshot;
    entry->sequences.push_back(frame.sequence);
    Measure encode{cache.costs.encode};
    if (!EncodeRecorderFrame(*frame.frame, 85, &entry->media, error_message)) return {};
    cache.Retain(entry);
    return entry;
}

int EstimateClipFps(const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames) {
    if (frames.size() < 2U) {
        return 1;
    }
    const std::int64_t first_ms = frames.front().first.timestamp_ms;
    const std::int64_t last_ms = frames.back().first.timestamp_ms;
    const std::int64_t span_ms = std::max<std::int64_t>(1, last_ms - first_ms);
    const double average_delta_ms = static_cast<double>(span_ms) /
                                    static_cast<double>(frames.size() - 1U);
    const int estimated = static_cast<int>(std::llround(1000.0 / std::max(1.0, average_delta_ms)));
    return std::clamp(estimated, 1, 30);
}

#if MEDIA_SERVER_USE_GSTREAMER

std::string GstRawFrameFormat(PixelFormat format) {
    switch (format) {
        case PixelFormat::RGB:
            return "RGB";
        case PixelFormat::BGR:
            return "BGR";
        case PixelFormat::Gray8:
            return "GRAY8";
        case PixelFormat::I420:
        case PixelFormat::Unknown:
            return {};
    }
    return {};
}

struct ClipInput {
    const unsigned char* data;
    std::size_t size;
};
using ClipInputs = std::vector<ClipInput>;

template <typename Consume>
bool RunClipPipeline(const std::string& stages, const std::string& input_caps, int local_fps,
                     const ClipInputs& frames, Consume consume,
                     std::string* error_message) {
    const std::string launch =
        "appsrc name=src is-live=false format=time block=true do-timestamp=false ! " +
        stages + " ! appsink name=sink emit-signals=false sync=false drop=false";
    GError* pipeline_error = nullptr;
    GstElement* pipeline = gst_parse_launch(launch.c_str(), &pipeline_error);
    if (pipeline == nullptr || pipeline_error != nullptr) {
        if (pipeline) gst_object_unref(pipeline);
        if (error_message != nullptr) {
            *error_message = pipeline_error != nullptr ? pipeline_error->message
                                                       : "failed to create WebM encoder pipeline";
        }
        if (pipeline_error != nullptr) {
            g_error_free(pipeline_error);
        }
        return false;
    }

    GstElement* appsrc = gst_bin_get_by_name(GST_BIN(pipeline), "src");
    GstElement* appsink = gst_bin_get_by_name(GST_BIN(pipeline), "sink");
    GstBus* bus = gst_element_get_bus(pipeline);
    if (appsrc == nullptr || appsink == nullptr || bus == nullptr) {
        if (bus != nullptr) {
            gst_object_unref(bus);
        }
        if (appsrc != nullptr) {
            gst_object_unref(appsrc);
        }
        if (appsink != nullptr) {
            gst_object_unref(appsink);
        }
        gst_object_unref(pipeline);
        if (error_message != nullptr) {
            *error_message = "WebM encoder pipeline missing appsrc/appsink/bus";
        }
        return false;
    }

    GstCaps* caps = gst_caps_from_string(input_caps.c_str());
    const bool raw = input_caps.compare(0, 12, "video/x-raw,") == 0;
    GstVideoInfo layout{};
    const bool valid_caps = caps && (!raw || gst_video_info_from_caps(&layout, caps));
    if (caps) {
        gst_app_src_set_caps(GST_APP_SRC(appsrc), caps);
        gst_caps_unref(caps);
    }
    gst_app_src_set_stream_type(GST_APP_SRC(appsrc), GST_APP_STREAM_TYPE_STREAM);
    gst_app_src_set_duration(
        GST_APP_SRC(appsrc),
        static_cast<GstClockTime>(frames.size() * 1000 / local_fps) * static_cast<GstClockTime>(GST_MSECOND));

    bool ok = valid_caps;
    std::string local_error = valid_caps ? "" : "invalid WebM input caps";
    if (ok && gst_element_set_state(pipeline, GST_STATE_PLAYING) == GST_STATE_CHANGE_FAILURE) {
        ok = false;
        local_error = "failed to start WebM encoder pipeline";
    }

    const GstClockTime frame_duration =
        static_cast<GstClockTime>(GST_SECOND / static_cast<guint64>(std::max(1, local_fps)));
    for (std::size_t index = 0; ok && index < frames.size(); ++index) {
        const auto& bytes = frames[index];
        GstBuffer* buffer = raw ? MakePackedVideoBuffer(layout, bytes.data, bytes.size)
                                : gst_buffer_new_allocate(nullptr, bytes.size, nullptr);
        if (buffer == nullptr) {
            ok = false;
            local_error = "failed to allocate WebM input frame";
            break;
        }
        if (!raw) gst_buffer_fill(buffer, 0, bytes.data, bytes.size);
        GST_BUFFER_PTS(buffer) = static_cast<GstClockTime>(index) * frame_duration;
        GST_BUFFER_DTS(buffer) = GST_BUFFER_PTS(buffer);
        GST_BUFFER_DURATION(buffer) = frame_duration;
        const GstFlowReturn flow = gst_app_src_push_buffer(GST_APP_SRC(appsrc), buffer);
        if (flow != GST_FLOW_OK) {
            ok = false;
            local_error = "failed to push WebM input frame";
        }
    }
    if (ok) {
        const GstFlowReturn eos_flow = gst_app_src_end_of_stream(GST_APP_SRC(appsrc));
        if (eos_flow != GST_FLOW_OK) {
            ok = false;
            local_error = "failed to finish WebM input stream";
        }
    }

    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(10);
    while (ok && std::chrono::steady_clock::now() < deadline) {
        bool pulled_sample = false;
        while (GstSample* sample =
                   gst_app_sink_try_pull_sample(GST_APP_SINK(appsink), 200 * GST_MSECOND)) {
            pulled_sample = true;
            GstBuffer* out_buffer = gst_sample_get_buffer(sample);
            GstMapInfo map;
            if (out_buffer == nullptr || gst_buffer_map(out_buffer, &map, GST_MAP_READ) != TRUE) {
                ok = false;
                local_error = "failed to map WebM encoder output";
                gst_sample_unref(sample);
                break;
            }
            ok = consume(sample, map);
            if (!ok) local_error = "invalid WebM encoder sample";
            gst_buffer_unmap(out_buffer, &map);
            gst_sample_unref(sample);
            if (!ok) break;
        }
        if (!ok) {
            break;
        }
        GstMessage* message = gst_bus_pop_filtered(bus, static_cast<GstMessageType>(GST_MESSAGE_ERROR | GST_MESSAGE_EOS));
        if (message != nullptr) {
            if (GST_MESSAGE_TYPE(message) == GST_MESSAGE_ERROR) {
                GError* err = nullptr;
                gchar* debug = nullptr;
                gst_message_parse_error(message, &err, &debug);
                ok = false;
                local_error = err != nullptr ? err->message : "WebM encoder pipeline error";
                if (debug != nullptr && local_error.find(debug) == std::string::npos) {
                    local_error += ": ";
                    local_error += debug;
                }
                if (err != nullptr) {
                    g_error_free(err);
                }
                if (debug != nullptr) {
                    g_free(debug);
                }
            }
            const bool saw_eos = GST_MESSAGE_TYPE(message) == GST_MESSAGE_EOS;
            gst_message_unref(message);
            if (saw_eos) {
                break;
            }
        }
        if (!pulled_sample && gst_app_sink_is_eos(GST_APP_SINK(appsink))) {
            break;
        }
    }
    if (ok && std::chrono::steady_clock::now() >= deadline && !gst_app_sink_is_eos(GST_APP_SINK(appsink))) {
        ok = false;
        local_error = "timed out waiting for WebM encoder output";
    }

    gst_element_set_state(pipeline, GST_STATE_NULL);
    gst_object_unref(bus);
    gst_object_unref(appsrc);
    gst_object_unref(appsink);
    gst_object_unref(pipeline);

    if (!ok) {
        if (error_message != nullptr) {
            *error_message = std::move(local_error);
        }
        return false;
    }
    return true;
}

// 독립 표시 가능한 VP8 키프레임만 다른 창으로 옮긴다. 순서와 입력 시각이 맞고
// 크기·협상 형식이 일치해야 한다. 조건이 다르면 원래 전체 창 인코더로 돌아간다.
bool IndependentKeyframe(GstBuffer* buffer, const GstMapInfo& map, GstClockTime pts,
                         int width, int height) {
    const auto* data = map.data;
    return GST_BUFFER_PTS(buffer) == pts && !GST_BUFFER_FLAG_IS_SET(buffer, GST_BUFFER_FLAG_DELTA_UNIT) &&
        map.size >= 10 && (data[0] & 0x11) == 0x10 &&
        data[3] == 0x9d && data[4] == 0x01 && data[5] == 0x2a &&
        (data[6] | ((data[7] & 0x3f) << 8)) == width &&
        (data[8] | ((data[9] & 0x3f) << 8)) == height;
}

using ClipFrames = std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>;

bool MuxKeyframes(const ClipFrames& frames, ClipEncoding& cache, int fps, int width, int height,
                  const std::string& encoder, const std::string& raw_caps, std::size_t raw_size,
                  std::vector<unsigned char>& output) {
    std::vector<std::shared_ptr<const MediaEncoding>> packets;
    std::vector<std::size_t> missing;
    ClipInputs raw;
    for (const auto& item : frames) {
        auto packet = cache.Find(EncodingKind::Keyframe, {item.first.sequence}, fps);
        if (!packet) {
            missing.push_back(packets.size());
            raw.push_back({item.first.frame->data.data(), raw_size});
        }
        packets.push_back(std::move(packet));
    }
    std::size_t received = 0;
    auto collect = [&](GstSample* sample, const GstMapInfo& map) {
        const auto pts = received * (GST_SECOND / fps);
        GstCaps* caps = gst_sample_get_caps(sample);
        if (!caps || received >= missing.size() ||
            !IndependentKeyframe(gst_sample_get_buffer(sample), map, pts, width, height)) return false;
        const auto index = missing[received++];
        auto packet = std::make_shared<MediaEncoding>();
        packet->kind = EncodingKind::Keyframe;
        packet->sequences.push_back(frames[index].first.sequence);
        packet->fps = fps;
        gchar* description = gst_caps_to_string(caps);
        packet->caps = description;
        g_free(description);
        packet->media.data.assign(map.data, map.data + map.size);
        packets[index] = std::move(packet);
        return true;
    };
    if (!raw.empty() && (!RunClipPipeline(encoder, raw_caps, fps, raw, collect, nullptr) ||
                         received != missing.size())) return false;

    ClipInputs ordered;
    for (const auto& packet : packets) {
        if (packet->caps != packets.front()->caps) return false;
        ordered.push_back({packet->media.data.data(), packet->media.data.size()});
    }
    auto append = [&](GstSample*, const GstMapInfo& map) {
        output.insert(output.end(), map.data, map.data + map.size);
        return true;
    };
    if (!RunClipPipeline("webmmux streamable=true", packets.front()->caps, fps, ordered,
                         append, nullptr) || output.empty()) return false;
    for (const auto index : missing) cache.Retain(packets[index]);
    return true;
}

#endif

bool BuildWebmClip(const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames,
                   ClipEncoding& cache,
                   std::vector<unsigned char>* output,
                   int* fps,
                   int* duration_ms,
                   std::string* error_message) {
    if (output == nullptr || frames.empty()) {
        if (error_message != nullptr) {
            *error_message = "encoded clip requires at least one frame";
        }
        return false;
    }
    output->clear();
    const int width = frames.front().first.frame->width;
    const int height = frames.front().first.frame->height;
    const PixelFormat format = frames.front().first.frame->format;
    const int channels = PixelChannelCount(format);
    if (width <= 0 || height <= 0 || channels <= 0 || width == std::numeric_limits<int>::max() ||
        height == std::numeric_limits<int>::max() ||
        static_cast<std::size_t>(width) > std::numeric_limits<std::size_t>::max() / channels / height) {
        if (error_message != nullptr) {
            *error_message = "encoded clip frame dimensions or format are invalid";
        }
        return false;
    }
    const std::size_t expected_bytes =
        static_cast<std::size_t>(width) * static_cast<std::size_t>(height) *
        static_cast<std::size_t>(channels);
    for (const auto& item : frames) {
        const RawVideoFrame& frame = *item.first.frame;
        if (frame.width != width || frame.height != height || frame.format != format ||
            frame.data.size() < expected_bytes) {
            if (error_message != nullptr) {
                *error_message = "encoded clip frames must share dimensions, format, and raw byte size";
            }
            return false;
        }
    }

    const int local_fps = EstimateClipFps(frames);
    const int local_duration_ms = static_cast<int>(
        (static_cast<std::int64_t>(frames.size()) * 1000LL) / std::max(1, local_fps));

#if MEDIA_SERVER_USE_GSTREAMER
    const std::string gst_format = GstRawFrameFormat(format);
    if (gst_format.empty()) {
        if (error_message != nullptr) {
            *error_message = "WebM encoder supports RGB/BGR/Gray8 recorder frames only";
        }
        return false;
    }

    gst_init(nullptr, nullptr);
    const int encoded_width = std::max(16, width + (width % 2));
    const int encoded_height = std::max(16, height + (height % 2));
    const auto dimensions = ",width=(int)" + std::to_string(width) +
        ",height=(int)" + std::to_string(height) +
        ",framerate=(fraction)" + std::to_string(local_fps) + "/1";
    const auto raw_caps = "video/x-raw,format=(string)" + gst_format + dimensions;
    const auto encoder = "videoconvert ! videoscale ! video/x-raw,format=I420,width=" +
        std::to_string(encoded_width) + ",height=" + std::to_string(encoded_height) +
        ",framerate=" + std::to_string(local_fps) + "/1 ! vp8enc deadline=1 keyframe-max-dist=1";
    if (!MuxKeyframes(frames, cache, local_fps, encoded_width, encoded_height,
                      encoder, raw_caps, expected_bytes, *output)) {
        output->clear();
        ClipInputs raw;
        for (const auto& frame : frames) raw.push_back({frame.first.frame->data.data(), expected_bytes});
        auto append = [&](GstSample*, const GstMapInfo& map) {
            output->insert(output->end(), map.data, map.data + map.size);
            return true;
        };
        if (!RunClipPipeline(encoder + " ! webmmux streamable=true", raw_caps, local_fps,
                             raw, append, error_message)) return false;
        if (output->empty()) {
            if (error_message) *error_message = "WebM encoder produced no output";
            return false;
        }
    }
    if (fps != nullptr) {
        *fps = local_fps;
    }
    if (duration_ms != nullptr) {
        *duration_ms = local_duration_ms;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
#else
    (void)cache;
    (void)local_fps;
    (void)local_duration_ms;
    if (error_message != nullptr) {
        *error_message = "WebM event clip encoding requires MEDIA_SERVER_USE_GSTREAMER=ON";
    }
    return false;
#endif
}

std::uint64_t CleanupEncodedClipOutput(const std::filesystem::path& encoded_dir) {
    std::error_code ec;
    if (encoded_dir.empty() || !std::filesystem::exists(encoded_dir, ec) || ec) {
        return 0;
    }
    const std::uintmax_t removed = std::filesystem::remove_all(encoded_dir, ec);
    if (ec) {
        return 0;
    }
    return static_cast<std::uint64_t>(removed);
}

std::string FrameStreamEpochId(const EventRecord& record, std::uint64_t epoch);

const char* FrameBundlePhase(std::size_t index, std::size_t event_frame_index);

void WriteFrameRefJson(std::ostream& out,
                       const EventRecord& record,
                       const BufferedEventFrame& frame);

bool WriteEncodedClipManifest(const EventRecord& record,
                              const EventMediaHookOptions& options,
                              const std::filesystem::path& evidence_manifest_path,
                              const std::filesystem::path& frame_bundle_manifest_path,
                              const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames,
                              std::size_t event_frame_index,
                              const EncodedClipResult& result,
                              std::string* error_message) {
    if (!EnsureParentDirectory(MediaPublication::Output(result.manifest_path), error_message)) {
        return false;
    }
    std::ofstream manifest(MediaPublication::Output(result.manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open encoded clip manifest";
        }
        return false;
    }
    const std::int64_t start_ms = std::max<std::int64_t>(0, record.update_time_ms - options.pre_event_ms);
    const std::int64_t end_ms = std::max<std::int64_t>(record.update_time_ms,
                                                       record.update_time_ms + options.post_event_ms);
    // WebM 기본 TimecodeScale은 1ms다. mux에 전달한 누적 ns를 한 번만 반올림한다.
    if (result.fps <= 0 || frames.empty() || event_frame_index >= frames.size()) return false;
    const auto clip_pts = [&](std::size_t index) {
        return (index * (1000000000ULL / result.fps) + 500000ULL) / 1000000ULL;
    };
    manifest << "{"
             << "\"schema\":\"media-server.encoded-event-clip-contract.v1\","
             << "\"contractVersion\":1,"
             << "\"status\":\"completed\","
             << "\"sampleKind\":\"runtime-output\","
             << "\"inputSource\":\"frame-bundle\","
             << "\"queueName\":\"event-clip-encoder\","
             << "\"jobId\":\"" << JsonEscape(result.job_id) << "\","
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
             << "\"sourceId\":\"" << JsonEscape(record.stream_id.empty() ? "unknown-source" : record.stream_id)
             << "\","
             << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id.empty() ? "main" : record.channel_id)
             << "\","
             << "\"streamEpochId\":\"" << JsonEscape(FrameStreamEpochId(record, frames[event_frame_index].first.epoch)) << "\","
             << "\"createdAtMs\":" << NowMs() << ","
             << "\"captureWindow\":{"
             << "\"startMs\":" << start_ms
             << ",\"eventMs\":" << record.update_time_ms
             << ",\"endMs\":" << end_ms
             << "},"
             << "\"clip\":{"
             << "\"role\":\"encodedEventClip\","
             << "\"requiredWhenGenerated\":true,"
             << "\"storageKey\":\"" << JsonEscape(result.media_path) << "\","
             << "\"manifestStorageKey\":\"" << JsonEscape(result.manifest_path) << "\","
             << "\"durationMs\":" << result.duration_ms << ","
             << "\"startRelativeToEventMs\":" << -options.pre_event_ms << ","
             << "\"endRelativeToEventMs\":" << options.post_event_ms << ","
             << "\"byteSize\":" << result.byte_size << ","
             << "\"frameCount\":" << result.frame_count
             << "},"
             << "\"format\":{"
             << "\"container\":\"" << JsonEscape(result.format) << "\","
             << "\"mimeType\":\"" << JsonEscape(result.content_type) << "\","
             << "\"videoCodec\":\"" << JsonEscape(result.codec) << "\","
             << "\"extension\":\"" << JsonEscape(result.extension) << "\","
             << "\"allowedContainers\":[\"mp4\",\"webm\"],"
             << "\"allowedMimeTypes\":[\"video/mp4\",\"video/webm\"]"
             << "},"
             << "\"ptsMapping\":{"
             << "\"timescale\":1000,\"clock\":\"webm-millisecond-rounded\",\"fps\":" << result.fps << ","
             << "\"clipStartPtsMs\":0,"
             << "\"eventSourcePtsMs\":" << record.update_time_ms << ","
             << "\"eventClipPtsMs\":"
             << clip_pts(event_frame_index)
             << ","
             << "\"clipEndPtsMs\":" << result.duration_ms << ","
             << "\"frames\":[";
    for (std::size_t index = 0; index < frames.size(); ++index) {
        if (index != 0) {
            manifest << ",";
        }
        manifest << "{"
                 << "\"phase\":\"" << FrameBundlePhase(index, event_frame_index) << "\","
                 << "\"frameRef\":";
        WriteFrameRefJson(manifest, record, frames[index].first);
        manifest << ",\"clipPtsMs\":" << clip_pts(index)
                 << ",\"relativeToEventMs\":"
                 << (frames[index].first.timestamp_ms - record.update_time_ms);
        if (index == event_frame_index) {
            manifest << ",\"artifactRefs\":[\"event-frame\",\"representative-image\"]";
        }
        manifest << "}";
    }
    manifest << "]"
             << "},"
             << "\"evidenceLinks\":{"
             << "\"evidenceManifestStorageKey\":\"" << JsonEscape(evidence_manifest_path.string()) << "\","
             << "\"frameBundleManifestStorageKey\":\"" << JsonEscape(frame_bundle_manifest_path.string()) << "\","
             << "\"eventFrameArtifactId\":\"event-frame\","
             << "\"representativeImageArtifactId\":\"representative-image\","
             << "\"bboxCropArtifactIds\":[";
    if (!record.bbox_crop_path.empty()) {
        manifest << "\"bbox-crop-1\"";
    }
    manifest << "]"
             << "},"
             << "\"input\":{"
             << "\"frameBundleManifest\":\"" << JsonEscape(frame_bundle_manifest_path.string()) << "\","
             << "\"frameCount\":" << result.frame_count
             << "},"
             << "\"output\":{"
             << "\"path\":\"" << JsonEscape(result.media_path) << "\","
             << "\"format\":\"" << JsonEscape(result.format) << "\","
             << "\"codec\":\"" << JsonEscape(result.codec) << "\","
             << "\"contentType\":\"" << JsonEscape(result.content_type) << "\","
             << "\"byteSize\":" << result.byte_size << ","
             << "\"fps\":" << result.fps << ","
             << "\"durationMs\":" << result.duration_ms
             << "},"
             << "\"cleanup\":{"
             << "\"partialOutputDeleted\":true,"
             << "\"deletedEntries\":" << result.cleanup_deleted_entries
             << "},"
             << "\"frameMap\":[";
    for (std::size_t index = 0; index < frames.size(); ++index) {
        if (index != 0) {
            manifest << ",";
        }
        manifest << "{"
                 << "\"frameIndex\":" << index << ","
                 << "\"sourceFrame\":\"" << JsonEscape(frames[index].second.string()) << "\","
                 << "\"ptsMs\":" << frames[index].first.timestamp_ms << ","
                 << "\"relativeToEventMs\":"
                 << (frames[index].first.timestamp_ms - record.update_time_ms) << ","
                 << "\"encodedFrameIndex\":" << index
                 << "}";
    }
    manifest << "],"
             << "\"retention\":{"
             << "\"inheritsEventRetention\":true,"
             << "\"defaultDays\":7,"
             << "\"pinnedExcludesAutomaticCleanup\":true,"
             << "\"cleanupRequiresDryRun\":true,"
             << "\"lifecycleGroup\":[\"eventRecord\",\"evidenceManifest\",\"frameBundle\",\"encodedClip\",\"featureRevision\",\"searchIndex\",\"auditTrail\"]"
             << "},"
             << "\"retentionExportHardening\":{"
             << "\"schema\":\"media-server.v310.retention-export-hardening.v1\","
             << "\"implementedInStep\":\"V310-S08\","
             << "\"encodedClipLifecycleCleanup\":true,"
             << "\"retentionCleanupAction\":\"encoded-clip-retention-export-hardening\","
             << "\"exportBundleAuditCoverage\":true,"
             << "\"releaseSafeExportExcludesEncodedMedia\":true,"
             << "\"tokenExpiryNoServerFile\":true"
             << "},"
             << "\"privacy\":{"
             << "\"rawPromptStored\":false,"
             << "\"rawProviderResponseStored\":false,"
             << "\"providerCredentialStored\":false,"
             << "\"sourceUrlStored\":false,"
             << "\"identityFeaturesAllowed\":false,"
             << "\"faceRecognitionAllowed\":false"
             << "},"
             << "\"nonVmsBoundary\":{"
             << "\"boundedShortSegment\":true,"
             << "\"alwaysOnRecording\":false,"
             << "\"continuousRecording\":false,"
             << "\"continuousSegmentIndex\":false,"
             << "\"vmsArchiveApi\":false,"
             << "\"broadArchivePlayback\":false,"
             << "\"onDemandArbitraryWindowExport\":false,"
             << "\"clientViewerExposure\":false,"
             << "\"cloudProviderDefaultOn\":false,"
             << "\"archiveApi\":false,"
             << "\"maxOutputFrames\":" << kMaxClipOutputFrames
             << "},"
             << "\"generationBoundary\":{"
             << "\"pipelineImplementedInThisStep\":true,"
             << "\"queueStatusImplementedInThisStep\":true,"
             << "\"partialOutputCleanupImplementedInThisStep\":true,"
             << "\"encoderPipelineStep\":\"V310-S02\""
             << "}"
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write encoded clip manifest";
        }
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool EncodeEventClipArtifact(const EventRecord& record,
                             const EventMediaHookOptions& options,
                             const std::filesystem::path& evidence_manifest_path,
                             const std::filesystem::path& frame_bundle_manifest_path,
                             const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames,
                             std::size_t event_frame_index,
                             ClipEncoding& encoding,
                             EncodedClipResult* result,
                             std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "missing encoded clip result";
        }
        return false;
    }
    *result = EncodedClipResult{};
    result->job_id = SanitizePathToken(record.event_id) + "-" + std::to_string(NextSequence());
    result->frame_count = frames.size();

    const std::filesystem::path encoded_dir = frame_bundle_manifest_path.parent_path() / "encoded";
    result->cleanup_deleted_entries = CleanupEncodedClipOutput(MediaPublication::Output(encoded_dir));
    std::error_code ec;
    std::filesystem::create_directories(MediaPublication::Output(encoded_dir), ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }

    std::vector<std::uint64_t> sequences;
    for (const auto& frame : frames) sequences.push_back(frame.first.sequence);
    auto clip = encoding.Find(EncodingKind::Webm, sequences);
    if (!clip) {
        auto fresh = std::make_shared<MediaEncoding>();
        fresh->kind = EncodingKind::Webm;
        fresh->sequences = std::move(sequences);
        Measure encode{encoding.costs.encode};
        ++encoding.costs.webm_encodes;
        if (!BuildWebmClip(frames, encoding, &fresh->media.data, &fresh->fps,
                           &fresh->duration_ms, error_message)) return false;
        encoding.Retain(fresh);
        clip = std::move(fresh);
    }
    const auto& webm = clip->media.data;
    result->fps = clip->fps;
    result->duration_ms = clip->duration_ms;
    const std::filesystem::path media_path = encoded_dir / "event-clip.webm";
    if (!WriteBinaryFile(media_path, webm, error_message)) {
        return false;
    }
    result->media_path = media_path.string();
    result->byte_size = static_cast<std::uint64_t>(webm.size());
    result->manifest_path = (encoded_dir / "encoded-manifest.json").string();
    if (!WriteEncodedClipManifest(record,
                                  options,
                                  evidence_manifest_path,
                                  frame_bundle_manifest_path,
                                  frames,
                                  event_frame_index,
                                  *result,
                                  error_message)) {
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

std::string FrameStreamEpochId(const EventRecord& record, std::uint64_t epoch) {
    const std::string source = record.stream_id.empty() ? "unknown-source" : record.stream_id;
    const std::string channel = record.channel_id.empty() ? "main" : record.channel_id;
    // 같은 채널이 재시작되거나 PTS가 되감겨도 이전 FrameRef와 연결되지 않게 한다.
    static const auto session = std::to_string(NowMs()) + "-" + std::to_string(::getpid());
    return "event-buffer-" + SanitizePathToken(source + "-" + channel) + "-" + session + "-" + std::to_string(epoch);
}

const char* FrameBundlePhase(std::size_t index, std::size_t event_frame_index) {
    if (index < event_frame_index) {
        return "pre";
    }
    if (index == event_frame_index) {
        return "event";
    }
    return "post";
}

void WriteFrameRefJson(std::ostream& out,
                       const EventRecord& record,
                       const BufferedEventFrame& frame) {
    out << "{"
        << "\"sourceId\":\"" << JsonEscape(record.stream_id.empty() ? "unknown-source" : record.stream_id) << "\","
        << "\"channelId\":\"" << JsonEscape(record.channel_id.empty() ? "main" : record.channel_id) << "\","
        << "\"streamEpochId\":\"" << JsonEscape(FrameStreamEpochId(record, frame.epoch)) << "\","
        << "\"frameSeq\":" << frame.sequence << ","
        << "\"ptsMs\":" << frame.timestamp_ms << ","
        << "\"wallClockMs\":" << frame.timestamp_ms << ","
        << "\"relativeToEventMs\":" << (frame.timestamp_ms - record.update_time_ms)
        << "}";
}

void WriteFrameArtifactJson(std::ostream& out,
                            const EventRecord& record,
                            const std::pair<BufferedEventFrame, std::filesystem::path>& item,
                            std::size_t index,
                            std::size_t event_frame_index) {
    out << "{"
        << "\"index\":" << index << ","
        << "\"artifactId\":\"frame-" << std::setw(4) << std::setfill('0') << (index + 1)
        << std::setfill(' ') << "\","
        << "\"phase\":\"" << FrameBundlePhase(index, event_frame_index) << "\","
        << "\"path\":\"" << JsonEscape(item.second.string()) << "\","
        << "\"frameRef\":";
    WriteFrameRefJson(out, record, item.first);
    out << "}";
}

bool WriteFrameBundleManifest(
    const EventRecord& record,
    const EventMediaHookOptions& options,
    const std::filesystem::path& manifest_path,
    const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames,
    std::size_t event_frame_index,
    std::string* error_message) {
    if (frames.empty() || event_frame_index >= frames.size()) {
        if (error_message != nullptr) {
            *error_message = "missing frame bundle frames";
        }
        return false;
    }
    if (!EnsureParentDirectory(MediaPublication::Output(manifest_path), error_message)) {
        return false;
    }
    std::ofstream manifest(MediaPublication::Output(manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open frame bundle manifest";
        }
        return false;
    }
    std::size_t pre_count = 0;
    std::size_t event_count = 0;
    std::size_t post_count = 0;
    for (std::size_t index = 0; index < frames.size(); ++index) {
        const std::string phase = FrameBundlePhase(index, event_frame_index);
        if (phase == "pre") {
            ++pre_count;
        } else if (phase == "event") {
            ++event_count;
        } else {
            ++post_count;
        }
    }
    const std::int64_t start_ms = std::max<std::int64_t>(0, record.update_time_ms - options.pre_event_ms);
    const std::int64_t end_ms = std::max<std::int64_t>(record.update_time_ms,
                                                       record.update_time_ms + options.post_event_ms);
    manifest << "{"
             << "\"schema\":\"media-server.va.frame-bundle.v1\","
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
             << "\"sourceId\":\"" << JsonEscape(record.stream_id.empty() ? "unknown-source" : record.stream_id)
             << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id.empty() ? "main" : record.channel_id)
             << "\","
             << "\"streamEpochId\":\"" << JsonEscape(FrameStreamEpochId(record, frames[event_frame_index].first.epoch)) << "\","
             << "\"captureWindow\":{"
             << "\"startMs\":" << start_ms
             << ",\"eventMs\":" << record.update_time_ms
             << ",\"endMs\":" << end_ms
             << "},"
             << "\"frameCount\":" << frames.size() << ","
             << "\"phaseCounts\":{"
             << "\"pre\":" << pre_count << ","
             << "\"event\":" << event_count << ","
             << "\"post\":" << post_count
             << "},"
             << "\"frames\":[";
    for (std::size_t index = 0; index < frames.size(); ++index) {
        if (index != 0) {
            manifest << ",";
        }
        WriteFrameArtifactJson(manifest, record, frames[index], index, event_frame_index);
    }
    manifest << "]"
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write frame bundle manifest";
        }
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool WriteEvidenceManifest(
    const EventRecord& record,
    const std::filesystem::path& manifest_path,
    const std::filesystem::path& frame_bundle_manifest_path,
    const std::vector<std::pair<BufferedEventFrame, std::filesystem::path>>& frames,
    std::size_t event_frame_index,
    std::string* error_message) {
    if (frames.empty() || event_frame_index >= frames.size()) {
        if (error_message != nullptr) {
            *error_message = "missing evidence frames";
        }
        return false;
    }
    if (!EnsureParentDirectory(MediaPublication::Output(manifest_path), error_message)) {
        return false;
    }
    std::ofstream manifest(MediaPublication::Output(manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open event evidence manifest";
        }
        return false;
    }
    const auto& event_frame = frames[event_frame_index];
    manifest << "{"
             << "\"schema\":\"media-server.event-evidence-contract.v1\","
             << "\"contractVersion\":1,"
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"sourceId\":\"" << JsonEscape(record.stream_id.empty() ? "unknown-source" : record.stream_id)
             << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id.empty() ? "main" : record.channel_id)
             << "\","
             << "\"streamEpochId\":\"" << JsonEscape(FrameStreamEpochId(record, event_frame.first.epoch)) << "\","
             << "\"createdAtMs\":" << NowMs() << ","
             << "\"artifacts\":{"
             << "\"eventFrame\":{"
             << "\"artifactId\":\"event-frame\","
             << "\"role\":\"eventFrame\","
             << "\"required\":true,"
             << "\"path\":\"" << JsonEscape(event_frame.second.string()) << "\","
             << "\"frameRef\":";
    WriteFrameRefJson(manifest, record, event_frame.first);
    manifest << "},"
             << "\"representativeImage\":{"
             << "\"artifactId\":\"representative-image\","
             << "\"selected\":true,"
             << "\"sameAsEventFrame\":true,"
             << "\"retainedAsSeparateArtifact\":false,"
             << "\"selectionReason\":\"event-frame-is-trigger-time-evidence\","
             << "\"path\":\"" << JsonEscape(event_frame.second.string()) << "\","
             << "\"frameRef\":";
    WriteFrameRefJson(manifest, record, event_frame.first);
    manifest << "},"
             << "\"bboxCrops\":[";
    if (!record.bbox_crop_path.empty()) {
        manifest << "{"
                 << "\"artifactId\":\"bbox-crop-1\","
                 << "\"parentArtifactId\":\"event-frame\","
                 << "\"path\":\"" << JsonEscape(record.bbox_crop_path) << "\","
                 << "\"bbox\":{"
                 << "\"x\":" << record.bbox.x << ","
                 << "\"y\":" << record.bbox.y << ","
                 << "\"width\":" << record.bbox.width << ","
                 << "\"height\":" << record.bbox.height
                 << "},"
                 << "\"frameRef\":";
        WriteFrameRefJson(manifest, record, event_frame.first);
        manifest << "}";
    }
    manifest << "],"
             << "\"frameBundle\":{"
             << "\"artifactId\":\"frame-bundle\","
             << "\"schema\":\"media-server.va.frame-bundle.v1\","
             << "\"manifestPath\":\"" << JsonEscape(frame_bundle_manifest_path.string()) << "\""
             << "}"
             << "},"
             << "\"retention\":{"
             << "\"defaultRetentionDays\":7,"
             << "\"pinned\":false,"
             << "\"cleanupRequiresDryRun\":true"
             << "},"
             << "\"privacy\":{"
             << "\"rawPromptStored\":false,"
             << "\"rawResponseStored\":false,"
             << "\"providerRequestBodyStored\":false,"
             << "\"identityFeaturesAllowed\":false,"
             << "\"faceRecognitionAllowed\":false"
             << "},"
             << "\"nonVmsBoundary\":{"
             << "\"continuousRecording\":false,"
             << "\"archiveApi\":false,"
             << "\"vmsNvrArchiveApi\":false,"
             << "\"encodedClipPlayback\":false"
             << "}"
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write event evidence manifest";
        }
        return false;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

std::optional<BufferedEventFrame> Closest(const std::vector<BufferedEventFrame>& frames, std::int64_t timestamp) {
    if (frames.empty()) return {};
    return *std::min_element(frames.begin(), frames.end(), [&](const auto& a, const auto& b) {
        return std::llabs(a.timestamp_ms - timestamp) < std::llabs(b.timestamp_ms - timestamp);
    });
}

struct CaptureWindow {
    std::uint64_t epoch{};
    std::int64_t start{}, end{}, event{};
    StorageClock::time_point deadline;
    std::vector<BufferedEventFrame> frames;
    bool sealed{false};
    bool capacity_failure{false};

    void Append(const BufferedEventFrame& frame) {
        if (sealed || epoch != frame.epoch) return;
        if (frame.timestamp_ms >= start && frame.timestamp_ms <= end) {
            frames.push_back(frame);
            if (frames.size() > kMaxBufferedFramesPerStream) {
                // 밀집된 구간에서도 사건 직전·직후를 우선 보존한다.
                if (event - frames.front().timestamp_ms > frames.back().timestamp_ms - event)
                    frames.erase(frames.begin());
                else
                    frames.pop_back();
            }
        }
        if (frame.timestamp_ms > end) sealed = true;
    }
};

bool SameGeneration(const SourceAssociation& a, const SourceAssociation& b) {
    if (!a.original || !b.original) return !a.original && !b.original;
    return a.original->source_generation == b.original->source_generation &&
           a.original->generation_order == b.original->generation_order &&
           a.original->track_id == b.original->track_id;
}

class EventFrameBuffer {
    struct Stream {
        std::deque<BufferedEventFrame> frames;
        std::vector<std::weak_ptr<CaptureWindow>> pending;
        bool exhausted{false};
        void Seal(bool exhausted_now = false) {
            exhausted = exhausted_now;
            for (auto& weak : pending) {
                if (auto window = weak.lock(); window && !window->sealed) {
                    window->capacity_failure = exhausted_now;
                    window->sealed = true;
                }
            }
            pending.clear();
        }
    };
    // 대기 사건들은 불변 원본을 공유한다. 버퍼에서 퇴출된 뒤에도 마지막 참조까지
    // 원본 바이트를 계상한다. 한도에 도달하면 생산자를 기다리게 하지 않는다.
    static constexpr std::size_t kRawBytes = 2ULL << 30;
    std::shared_ptr<std::atomic<std::size_t>> bytes_{std::make_shared<std::atomic<std::size_t>>(0)};
    std::mutex mu_;
    std::condition_variable cv_;
    std::unordered_map<std::string, Stream> buffers_;
    bool stopping_{false};

    // 실제 tap은 재생성·되감기마다 독립 이름을 가진다. 직접 기록 호출은 기존 채널 키를 쓴다.
    Stream* Find(const EventRecord& record, const std::string& tap = {}) {
        if (!tap.empty()) {
            const auto it = buffers_.find("tap:" + tap);
            return it == buffers_.end() ? nullptr : &it->second;
        }
        auto it = buffers_.find(FrameBufferKey(record.stream_id, record.channel_id));
        if (it == buffers_.end()) it = buffers_.find(FrameBufferKey(record.stream_id, record.stream_id));
        return it == buffers_.end() ? nullptr : &it->second;
    }

public:
    std::uint64_t Record(const std::string& stream_id, const std::string& channel_id, const RawVideoFrame& frame,
                         const std::string& tap = {}) {
        const auto& config = core::GetAnalysisRuntimeConfig();
        if ((!config.analysis_event_snapshot_hook_enabled && !config.analysis_event_clip_hook_enabled) ||
            frame.width <= 0 || frame.height <= 0 || frame.data.empty()) return 0;
        const auto timestamp = FrameTimestampMs(frame);
        const auto duration = std::max<std::int64_t>(1000, std::max<std::int64_t>(config.analysis_event_clip_buffer_ms,
            static_cast<std::int64_t>(config.analysis_event_pre_event_ms) + config.analysis_event_post_event_ms + 1000));
        const auto key = tap.empty() ? FrameBufferKey(stream_id, channel_id) : "tap:" + tap;
        auto copy = std::make_unique<RawVideoFrame>(frame);
        const auto size = copy->data.capacity();
        std::lock_guard lock(mu_);
        if (!buffers_.count(key) && buffers_.size() >= kMaxBufferedRecorderStreams) {
            buffers_.begin()->second.Seal();
            buffers_.erase(buffers_.begin());
        }
        auto& stream = buffers_[key];
        auto& frames = stream.frames;
        const auto sequence = NextSequence();
        const bool boundary = frames.empty() || timestamp < frames.back().timestamp_ms ||
            frame.pts < frames.back().frame->pts ||
            !SameGeneration(frame.source_association, frames.back().frame->source_association);
        const auto epoch = boundary ? sequence : frames.back().epoch;
        if (boundary) stream.Seal();
        while (!frames.empty() && (frames.front().timestamp_ms + duration < timestamp ||
                                   frames.size() >= kMaxBufferedFramesPerStream)) frames.pop_front();
        if (size > kRawBytes || bytes_->load() > kRawBytes - size) {
            stream.Seal(true);
            frames.clear();
            cv_.notify_all();
            return sequence;
        }
        bytes_->fetch_add(size);
        std::shared_ptr<const RawVideoFrame> shared(copy.release(), [bytes = bytes_, size](const RawVideoFrame* p) {
            delete p;
            bytes->fetch_sub(size);
        });
        frames.push_back({std::move(shared), timestamp, sequence, epoch});
        auto& pending = stream.pending;
        pending.erase(std::remove_if(pending.begin(), pending.end(), [&](auto& weak) {
            auto window = weak.lock();
            if (!window || window->sealed) return true;
            if (StorageClock::now() >= window->deadline) window->sealed = true;
            window->Append(frames.back());
            if (timestamp >= window->end) window->sealed = true;
            return window->sealed;
        }), pending.end());
        cv_.notify_all();
        return epoch;
    }

    std::shared_ptr<CaptureWindow> Capture(const EventRecord& record, const AnalysisResult& result,
                                            int pre, int post, int wait) {
        const auto now = StorageClock::now();
        auto window = std::make_shared<CaptureWindow>();
        window->event = record.update_time_ms;
        window->start = std::max<std::int64_t>(0, window->event - pre);
        window->end = window->event + post;
        window->deadline = now + std::chrono::milliseconds(std::max(0, std::min(post, wait)));
        std::lock_guard lock(mu_);
        auto* stream = Find(record, result.observation_namespace);
        if (!stream || stream->frames.empty()) {
            window->capacity_failure = stream && stream->exhausted;
            window->sealed = true;
            return window;
        }
        const auto& frames = stream->frames;
        window->epoch = result.event_frame_epoch;
        if (!window->epoch) {
            for (auto it = frames.rbegin(); it != frames.rend(); ++it) {
                if (result.source_association.original &&
                    !SameGeneration(result.source_association, it->frame->source_association)) continue;
                window->epoch = it->epoch;
                break;
            }
        }
        for (const auto& frame : frames) window->Append(frame);
        if (window->epoch != frames.back().epoch || frames.back().timestamp_ms >= window->end || stopping_ || now >= window->deadline) window->sealed = true;
        if (!window->sealed) {
            auto& pending = stream->pending;
            pending.erase(std::remove_if(pending.begin(), pending.end(),
                [](const auto& weak) { return weak.expired(); }), pending.end());
            pending.emplace_back(window);
        }
        return window;
    }

    std::vector<BufferedEventFrame> Finish(CaptureWindow& window, StorageCosts& costs) {
        std::vector<BufferedEventFrame> frames;
        {
            Measure measure{costs.wait};
            std::unique_lock lock(mu_);
            cv_.wait_until(lock, window.deadline, [&] { return window.sealed || stopping_; });
            window.sealed = true;
            frames = std::move(window.frames);
        }
        costs.epoch = window.epoch;
        costs.buffered = frames.size();
        if (frames.size() > kMaxClipOutputFrames) {
            // 양 끝과 대표 프레임을 포함해 원본 순서를 보존한다.
            const auto representative = Closest(frames, window.event)->sequence;
            std::vector<BufferedEventFrame> selected;
            for (std::size_t i = 0; i < kMaxClipOutputFrames; ++i)
                selected.push_back(frames[i * (frames.size() - 1) / (kMaxClipOutputFrames - 1)]);
            auto it = std::lower_bound(selected.begin(), selected.end(), representative,
                [](const auto& frame, auto id) { return frame.sequence < id; });
            if (it != selected.end() && it->sequence != representative) {
                if (it == selected.end() - 1) --it;
                *it = *Closest(frames, window.event);
            }
            frames = std::move(selected);
        }
        costs.selected = frames.size();
        if (!frames.empty()) {
            costs.first = frames.front().timestamp_ms;
            costs.last = frames.back().timestamp_ms;
        }
        return frames;
    }

    std::optional<BufferedEventFrame> ClosestFrame(const EventRecord& record, const SourceAssociation* source = nullptr) {
        AnalysisResult result;
        if (source) result.source_association = *source;
        auto window = Capture(record, result, 0, 0, 0);
        std::lock_guard lock(mu_);
        auto* stream = Find(record);
        std::vector<BufferedEventFrame> frames;
        if (stream) for (const auto& frame : stream->frames)
            if (frame.epoch == window->epoch) frames.push_back(frame);
        return Closest(frames, record.update_time_ms);
    }

    std::vector<BufferedEventFrame> FramesForClip(const EventRecord& record, const EventMediaHookOptions& options) {
        auto window = Capture(record, {}, options.pre_event_ms, options.post_event_ms, options.clip_buffer_ms);
        StorageCosts costs;
        return Finish(*window, costs);
    }

    void End(const std::string& tap) {
        std::lock_guard lock(mu_);
        auto it = buffers_.find("tap:" + tap);
        if (it == buffers_.end()) return;
        it->second.Seal();
        buffers_.erase(it);
        cv_.notify_all();
    }

    void CancelPostEventWaits() {
        std::lock_guard lock(mu_);
        stopping_ = true;
        for (auto& entry : buffers_) entry.second.Seal();
        cv_.notify_all();
    }
};

EventFrameBuffer& RecorderFrameBuffer() {
    static EventFrameBuffer buffer;
    return buffer;
}

bool WriteHookMarker(const EventRecord& record,
                     const EventMediaHookOptions& options,
                     const std::string& kind,
                     std::string* output_path,
                     std::string* error_message) {
    if (!options.enabled) {
        if (output_path != nullptr) {
            output_path->clear();
        }
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const std::filesystem::path dir(options.directory.empty() ? "." : options.directory);
    std::error_code ec;
    std::filesystem::create_directories(dir, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }

    const std::filesystem::path path =
        dir / (SanitizePathToken(record.event_id) + "." + kind + ".json");
    std::ofstream output(MediaPublication::Output(path), std::ios::out | std::ios::trunc);
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open " + kind + " hook marker";
        }
        return false;
    }
    output << "{"
           << "\"schema\":\"media-server.va.event-" << kind << "-hook.v1\","
           << "\"captureStatus\":\"manifest-only\","
           << "\"recorded\":false,"
           << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
           << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
           << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
           << "\"channelId\":\"" << JsonEscape(record.channel_id) << "\","
           << "\"trackId\":" << record.track_id << ","
           << "\"timestampMs\":" << record.update_time_ms << ","
           << "\"captureWindow\":{"
           << "\"startMs\":" << std::max<std::int64_t>(0, record.update_time_ms - options.pre_event_ms)
           << ",\"eventMs\":" << record.update_time_ms
           << ",\"endMs\":" << std::max<std::int64_t>(0, record.update_time_ms + options.post_event_ms)
           << "},"
           << "\"preEventMs\":" << options.pre_event_ms << ","
           << "\"postEventMs\":" << options.post_event_ms << ","
           << "\"clipBufferMs\":" << options.clip_buffer_ms << ","
           << "\"eventStatus\":\"" << JsonEscape(record.status) << "\","
           << "\"zoneId\":\"" << JsonEscape(record.zone_id) << "\","
           << "\"lineId\":\"" << JsonEscape(record.line_id) << "\","
           << "\"scenarioName\":\"" << JsonEscape(record.scenario_name) << "\","
           << "\"scenarioPhase\":\"" << JsonEscape(record.scenario_phase) << "\","
           << "\"note\":\"recorder manifest only; media bytes are not captured by this file hook\""
           << "}\n";
    output.close();
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write " + kind + " hook marker";
        }
        return false;
    }
    if (output_path != nullptr) {
        *output_path = path.string();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool WriteSnapshotMedia(ClipEncoding& previous,
                        const EventRecord& record,
                        const EventMediaHookOptions& options,
                        const AnalysisResult* event_result,
                        std::string* snapshot_path,
                        std::string* error_message) {
    if (!options.enabled) {
        if (snapshot_path != nullptr) {
            snapshot_path->clear();
        }
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const SourceAssociation* event_source = nullptr;
    if (event_result && event_result->source_association.quality == SourceAssociationQuality::TimestampMatch &&
        event_result->source_association.original && event_result->pts >= 0 &&
        std::uint64_t(event_result->pts) == event_result->source_association.original->pts_ns) {
        event_source = &event_result->source_association;
    }
    const auto frame = previous.selected ? Closest(*previous.selected, record.update_time_ms) : RecorderFrameBuffer().ClosestFrame(record, event_source);
    if (!frame.has_value()) {
        return WriteHookMarker(record, options, "snapshot", snapshot_path, error_message);
    }
    const auto image = SnapshotImage(previous, *frame, error_message);
    if (!image) return false;
    const auto& encoded = image->media;
    const std::filesystem::path dir(options.directory.empty() ? "." : options.directory);
    const std::string token = SanitizePathToken(record.event_id) + ".snapshot";
    const std::filesystem::path media_path = dir / (token + encoded.extension);
    if (!WriteBinaryFile(media_path, encoded.data, error_message)) {
        return false;
    }

    const std::filesystem::path manifest_path = dir / (token + ".json");
    if (!EnsureParentDirectory(MediaPublication::Output(manifest_path), error_message)) {
        return false;
    }
    std::ofstream manifest(MediaPublication::Output(manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open snapshot recorder manifest";
        }
        return false;
    }
    const auto original_proof = event_source
        ? BuildEventSnapshotProof(*frame->frame, encoded.data, *event_source, record.stream_epoch_id)
        : std::nullopt;
    manifest << "{"
             << "\"schema\":\"media-server.va.event-snapshot-hook.v1\","
             << "\"captureStatus\":\"recorded\","
             << "\"recorded\":true,"
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
             << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id) << "\","
             << "\"trackId\":" << record.track_id << ","
             << "\"timestampMs\":" << record.update_time_ms << ","
             << "\"framePtsMs\":" << frame->timestamp_ms << ","
             << "\"originalFrameProof\":" << (original_proof ? SerializeEventSnapshotProof(*original_proof) : "null") << ","
             << "\"mediaPath\":\"" << JsonEscape(media_path.string()) << "\","
             << "\"contentType\":\"" << JsonEscape(encoded.content_type) << "\","
             << "\"byteSize\":" << encoded.data.size() << ","
             << "\"fallbackEncoder\":" << (encoded.fallback_encoder ? "true" : "false") << ","
             << "\"fallbackReason\":\"" << JsonEscape(encoded.fallback_reason) << "\","
             << "\"captureWindow\":{"
             << "\"startMs\":" << std::max<std::int64_t>(0, record.update_time_ms - options.pre_event_ms)
             << ",\"eventMs\":" << record.update_time_ms
             << ",\"endMs\":" << std::max<std::int64_t>(0, record.update_time_ms + options.post_event_ms)
             << "},"
             << "\"eventStatus\":\"" << JsonEscape(record.status) << "\","
             << "\"zoneId\":\"" << JsonEscape(record.zone_id) << "\","
             << "\"lineId\":\"" << JsonEscape(record.line_id) << "\","
             << "\"scenarioName\":\"" << JsonEscape(record.scenario_name) << "\","
             << "\"scenarioPhase\":\"" << JsonEscape(record.scenario_phase) << "\""
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write snapshot recorder manifest";
        }
        return false;
    }
    if (snapshot_path != nullptr) {
        *snapshot_path = media_path.string();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool WriteBboxCropMedia(ClipEncoding& previous, const EventRecord& record,
                        const EventMediaHookOptions& options,
                        std::string* crop_path,
                        std::string* error_message) {
    if (!options.enabled || !record.bbox_available) {
        if (crop_path != nullptr) {
            crop_path->clear();
        }
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const auto frame = previous.selected ? Closest(*previous.selected, record.update_time_ms) : RecorderFrameBuffer().ClosestFrame(record);
    if (!frame.has_value()) {
        return WriteHookMarker(record, options, "bbox-crop", crop_path, error_message);
    }
    const auto crop = SelectCrop(*frame, record.bbox);
    if (!crop) return WriteHookMarker(record, options, "bbox-crop", crop_path, error_message);
    auto entry = previous.Find(EncodingKind::Crop, {frame->sequence}, 0, crop);
    if (entry) {
        ++previous.costs.crop_hits;
    } else {
        auto fresh = std::make_shared<MediaEncoding>();
        fresh->kind = EncodingKind::Crop;
        fresh->sequences = {frame->sequence};
        fresh->crop = crop;
        Measure crop_encode{previous.costs.encode};
        ++previous.costs.crop_encodes;
        if (!EncodeRecorderFrame(CropFrameToBbox(*frame->frame, *crop), crop->quality, &fresh->media, error_message))
            return false;
        if (fresh->media.fallback_encoder) ++previous.costs.crop_fallbacks;
        previous.Retain(fresh);
        entry = std::move(fresh);
    }
    const auto& encoded = entry->media;
    const std::filesystem::path dir(options.directory.empty() ? "." : options.directory);
    const std::string token = SanitizePathToken(record.event_id) + ".bbox-crop";
    const std::filesystem::path media_path = dir / (token + encoded.extension);
    if (!WriteBinaryFile(media_path, encoded.data, error_message)) {
        return false;
    }

    const std::filesystem::path manifest_path = dir / (token + ".json");
    if (!EnsureParentDirectory(MediaPublication::Output(manifest_path), error_message)) {
        return false;
    }
    std::ofstream manifest(MediaPublication::Output(manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open bbox crop recorder manifest";
        }
        return false;
    }
    manifest << "{"
             << "\"schema\":\"media-server.va.event-bbox-crop-hook.v1\","
             << "\"captureStatus\":\"recorded\","
             << "\"recorded\":true,"
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
             << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id) << "\","
             << "\"trackId\":" << record.track_id << ","
             << "\"timestampMs\":" << record.update_time_ms << ","
             << "\"framePtsMs\":" << frame->timestamp_ms << ","
             << "\"bbox\":{"
             << "\"x\":" << record.bbox.x << ","
             << "\"y\":" << record.bbox.y << ","
             << "\"width\":" << record.bbox.width << ","
             << "\"height\":" << record.bbox.height
             << "},"
             << "\"mediaPath\":\"" << JsonEscape(media_path.string()) << "\","
             << "\"contentType\":\"" << JsonEscape(encoded.content_type) << "\","
             << "\"byteSize\":" << encoded.data.size() << ","
             << "\"cropWidth\":" << crop->width << ","
             << "\"cropHeight\":" << crop->height << ","
             << "\"fallbackEncoder\":" << (encoded.fallback_encoder ? "true" : "false") << ","
             << "\"fallbackReason\":\"" << JsonEscape(encoded.fallback_reason) << "\","
             << "\"redactionReview\":{"
             << "\"rawFrameBytesEmbedded\":false,"
             << "\"sourceUrlExposed\":false,"
             << "\"credentialMaterialExposed\":false"
             << "}"
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write bbox crop recorder manifest";
        }
        return false;
    }
    if (crop_path != nullptr) {
        *crop_path = media_path.string();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

// 호출자는 캐시를 교체하기 전과 사건을 게시하기 전에 모든 쓰기를 회수한다.
// 같은 사건의 독립 파일만 병렬로 작성하므로 원장 순서와 캐시의 상한은 유지된다.
class FrameWriters {
public:
    struct Result {
        bool ok{false}, cloned{false};
        std::uint64_t elapsed{};
    };
    using Task = std::packaged_task<Result()>;

    FrameWriters() {
        try {
            for (auto& worker : workers_) worker = std::thread([this] { Run(); });
        } catch (const std::system_error&) {
            Stop();
        }
    }
    ~FrameWriters() { Stop(); }

    std::future<Result> Submit(const FrameFile& file, std::filesystem::path path) {
        const auto device = MediaPublication::OutputDevice();
        Task task([&file, path = std::move(path), device] {
            Result result;
            {
                Measure elapsed{result.elapsed};
                result.ok = file.Publish(path, result.cloned, true, device);
            }
            return result;
        });
        auto future = task.get_future();
        if (stopping_) {
            task();
        } else {
            std::lock_guard lock(mu_);
            tasks_.push_back(std::move(task));
            cv_.notify_one();
        }
        return future;
    }

private:
    void Stop() {
        {
            std::lock_guard lock(mu_);
            stopping_ = true;
        }
        cv_.notify_all();
        for (auto& worker : workers_) if (worker.joinable()) worker.join();
    }
    void Run() {
        for (;;) {
            Task task;
            {
                std::unique_lock lock(mu_);
                cv_.wait(lock, [&] { return stopping_ || !tasks_.empty(); });
                if (tasks_.empty()) return;
                task = std::move(tasks_.front());
                tasks_.pop_front();
            }
            task();
        }
    }
    std::thread workers_[2];
    std::mutex mu_;
    std::condition_variable cv_;
    std::deque<Task> tasks_;
    bool stopping_{false};
};

class PendingFrames {
public:
    explicit PendingFrames(ClipEncoding& cache) : cache_(cache) { pending_.reserve(kMaxClipOutputFrames); }
    ~PendingFrames() {
        for (auto& job : pending_) if (job.valid()) job.wait();
    }
    void Submit(const FrameFile& file, const std::filesystem::path& path) {
        if (!cache_.writers) cache_.writers = std::make_shared<FrameWriters>();
        pending_.push_back(cache_.writers->Submit(file, path));
    }
    bool Finish(std::string* error) {
        bool ok = true;
        for (auto& job : pending_) {
            const auto result = job.get();
            ok &= result.ok;
            if (result.cloned) {
                ++cache_.frame_clones;
                cache_.costs.clone += result.elapsed;
            } else {
                cache_.costs.copy += result.elapsed;
            }
        }
        pending_.clear();
        if (!ok && error) *error = "failed to publish event frame";
        return ok;
    }
private:
    ClipEncoding& cache_;
    std::vector<std::future<FrameWriters::Result>> pending_;
};

bool WriteClipMedia(ClipEncoding& previous,
                    const EventRecord& record,
                    const EventMediaHookOptions& options,
                    std::string* clip_path,
                    std::string* error_message) {
    if (!options.enabled) {
        if (clip_path != nullptr) {
            clip_path->clear();
        }
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const auto frames = previous.selected ? *previous.selected : RecorderFrameBuffer().FramesForClip(record, options);
    if (frames.empty()) {
        return WriteHookMarker(record, options, "clip", clip_path, error_message);
    }

    const std::filesystem::path dir(options.directory.empty() ? "." : options.directory);
    const std::filesystem::path clip_dir = dir / (SanitizePathToken(record.event_id) + ".clip");
    if (!EnsureParentDirectory(MediaPublication::Output(clip_dir / "manifest.json"), error_message)) {
        return false;
    }
    std::vector<std::pair<BufferedEventFrame, std::filesystem::path>> written_frames;
    written_frames.reserve(frames.size());
    bool used_fallback = false;
    std::string last_fallback_reason;
    PendingFrames pending(previous);
    std::size_t window_bytes = 0;
    for (std::size_t index = 0; index < frames.size(); ++index) {
        const auto& frame = frames[index];
        const auto* cached = previous.frames.Find(frame.sequence);
        EncodedMedia encoded;
        if (cached) {
            ++previous.frame_hits;
        } else {
            Measure encode{previous.costs.encode};
            ++previous.costs.frame_encodes;
            if (!EncodeRecorderFrame(*frame.frame, 80, &encoded, error_message)) return false;
            used_fallback = used_fallback || encoded.fallback_encoder;
            if (!encoded.fallback_reason.empty()) last_fallback_reason = encoded.fallback_reason;
            // FD나 바이트 예산보다 큰 창은 앞부분만 재사용한다. 뒤쪽을 순차 삽입하면
            // 다음 사건에서 같은 창을 읽는 동안 선두부터 다시 전부 축출된다.
            if (index < FrameFiles::Limit() && window_bytes <= FrameFiles::kBytes &&
                encoded.data.size() <= FrameFiles::kBytes - window_bytes) {
                if (!pending.Finish(error_message)) return false;
                cached = previous.frames.Save(frame.sequence, MediaPublication::Output(clip_dir), encoded);
            }
        }
        std::ostringstream name;
        name << "frame-" << std::setw(4) << std::setfill('0') << (index + 1)
             << (cached ? cached->extension : encoded.extension);
        const std::filesystem::path frame_path = clip_dir / name.str();
        if (cached) {
            window_bytes += cached->file.Size();
            pending.Submit(cached->file, MediaPublication::Output(frame_path));
        } else if (!FrameFile::WriteDirect(MediaPublication::Output(frame_path), encoded.data)) {
            if (error_message) *error_message = "failed to write event frame";
            return false;
        }
        written_frames.push_back({frames[index], frame_path});
    }

    auto closest_frame_index = [&]() {
        std::size_t best = 0;
        std::int64_t best_delta =
            std::llabs(written_frames[0].first.timestamp_ms - record.update_time_ms);
        for (std::size_t index = 1; index < written_frames.size(); ++index) {
            const auto delta = std::llabs(written_frames[index].first.timestamp_ms - record.update_time_ms);
            if (delta < best_delta) {
                best = index;
                best_delta = delta;
            }
        }
        return best;
    };
    const std::size_t event_frame_index = closest_frame_index();
    const std::filesystem::path manifest_path = clip_dir / "manifest.json";
    const std::filesystem::path frame_bundle_manifest_path = clip_dir / "frame-bundle-manifest.json";
    const std::filesystem::path evidence_manifest_path = clip_dir / "evidence-manifest.json";
    if (!WriteFrameBundleManifest(record,
                                  options,
                                  frame_bundle_manifest_path,
                                  written_frames,
                                  event_frame_index,
                                  error_message)) {
        return false;
    }
    if (!WriteEvidenceManifest(record,
                               evidence_manifest_path,
                               frame_bundle_manifest_path,
                               written_frames,
                               event_frame_index,
                               error_message)) {
        return false;
    }
    EncodedClipResult encoded_clip;
    if (!EncodeEventClipArtifact(record,
                                 options,
                                 evidence_manifest_path,
                                 frame_bundle_manifest_path,
                                 written_frames,
                                 event_frame_index,
                                 previous,
                                 &encoded_clip,
                                 error_message)) {
        return false;
    }
    if (!pending.Finish(error_message)) return false;
    std::ofstream manifest(MediaPublication::Output(manifest_path), std::ios::out | std::ios::trunc);
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open clip recorder manifest";
        }
        return false;
    }
    const std::int64_t start_ms = std::max<std::int64_t>(0, record.update_time_ms - options.pre_event_ms);
    const std::int64_t end_ms = std::max<std::int64_t>(record.update_time_ms,
                                                       record.update_time_ms + options.post_event_ms);
    std::size_t previous_frame_index = event_frame_index;
    std::size_t next_frame_index = event_frame_index;
    for (std::size_t index = 0; index < written_frames.size(); ++index) {
        if (written_frames[index].first.timestamp_ms <= record.update_time_ms) {
            previous_frame_index = index;
        }
        if (written_frames[index].first.timestamp_ms >= record.update_time_ms) {
            next_frame_index = index;
            break;
        }
    }
    auto write_vlm_frame_ref = [&](const char* name, std::size_t index) {
        manifest << "\"" << name << "\":{"
                 << "\"path\":\"" << JsonEscape(written_frames[index].second.string()) << "\","
                 << "\"ptsMs\":" << written_frames[index].first.timestamp_ms
                 << "}";
    };
    manifest << "{"
             << "\"schema\":\"media-server.va.event-clip-hook.v1\","
             << "\"captureStatus\":\"recorded\","
             << "\"recorded\":true,"
             << "\"eventId\":\"" << JsonEscape(record.event_id) << "\","
             << "\"eventType\":\"" << JsonEscape(record.event_type) << "\","
             << "\"streamId\":\"" << JsonEscape(record.stream_id) << "\","
             << "\"channelId\":\"" << JsonEscape(record.channel_id) << "\","
             << "\"trackId\":" << record.track_id << ","
             << "\"timestampMs\":" << record.update_time_ms << ","
             << "\"preEventMs\":" << options.pre_event_ms << ","
             << "\"postEventMs\":" << options.post_event_ms << ","
             << "\"clipBufferMs\":" << options.clip_buffer_ms << ","
             << "\"captureWindow\":{"
             << "\"startMs\":" << start_ms
             << ",\"eventMs\":" << record.update_time_ms
             << ",\"endMs\":" << end_ms
             << "},"
             << "\"frameCount\":" << written_frames.size() << ","
             << "\"fallbackEncoder\":" << (used_fallback ? "true" : "false") << ","
             << "\"fallbackReason\":\"" << JsonEscape(last_fallback_reason) << "\","
             << "\"frameBundleManifest\":\"" << JsonEscape(frame_bundle_manifest_path.string()) << "\","
             << "\"evidenceManifest\":\"" << JsonEscape(evidence_manifest_path.string()) << "\","
             << "\"frames\":[";
    for (std::size_t index = 0; index < written_frames.size(); ++index) {
        if (index != 0) {
            manifest << ",";
        }
        manifest << "{"
                 << "\"index\":" << index << ","
                 << "\"ptsMs\":" << written_frames[index].first.timestamp_ms << ","
                 << "\"path\":\"" << JsonEscape(written_frames[index].second.string()) << "\""
                 << "}";
    }
    manifest << "],"
             << "\"vlmInputRefs\":{";
    write_vlm_frame_ref("previousFrame", previous_frame_index);
    manifest << ",";
    write_vlm_frame_ref("eventFrame", event_frame_index);
    manifest << ",";
    write_vlm_frame_ref("nextFrame", next_frame_index);
    manifest << "},"
             << "\"encodedClip\":{"
             << "\"schema\":\"media-server.encoded-event-clip-contract.v1\","
             << "\"status\":\"completed\","
             << "\"queueName\":\"event-clip-encoder\","
             << "\"jobId\":\"" << JsonEscape(encoded_clip.job_id) << "\","
             << "\"manifestPath\":\"" << JsonEscape(encoded_clip.manifest_path) << "\","
             << "\"mediaPath\":\"" << JsonEscape(encoded_clip.media_path) << "\","
             << "\"format\":\"" << JsonEscape(encoded_clip.format) << "\","
             << "\"codec\":\"" << JsonEscape(encoded_clip.codec) << "\","
             << "\"contentType\":\"" << JsonEscape(encoded_clip.content_type) << "\","
             << "\"extension\":\"" << JsonEscape(encoded_clip.extension) << "\","
             << "\"byteSize\":" << encoded_clip.byte_size << ","
             << "\"frameCount\":" << encoded_clip.frame_count << ","
             << "\"cleanupDeletedEntries\":" << encoded_clip.cleanup_deleted_entries << ","
             << "\"boundedShortSegment\":true,"
             << "\"continuousRecording\":false,"
             << "\"archiveApi\":false"
             << "},"
             << "\"eventStatus\":\"" << JsonEscape(record.status) << "\","
             << "\"zoneId\":\"" << JsonEscape(record.zone_id) << "\","
             << "\"lineId\":\"" << JsonEscape(record.line_id) << "\","
             << "\"scenarioName\":\"" << JsonEscape(record.scenario_name) << "\","
             << "\"scenarioPhase\":\"" << JsonEscape(record.scenario_phase) << "\""
             << "}\n";
    manifest.close();
    if (!manifest.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to write clip recorder manifest";
        }
        return false;
    }
    if (clip_path != nullptr) {
        *clip_path = manifest_path.string();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

class FileEventSnapshotHook final : public EventSnapshotHook {
    PendingMedia& pending_;
    ClipEncoding& previous_;
    const AnalysisResult* event_result_;
public:
    FileEventSnapshotHook(PendingMedia& pending, ClipEncoding& previous, const AnalysisResult* result)
        : pending_(pending), previous_(previous), event_result_(result) {}
    bool CaptureSnapshot(const EventRecord& record,
                         const EventMediaHookOptions& options,
                         std::string* snapshot_path,
                         std::string* error_message) override {
        return PrepareMedia(pending_, options, error_message, [&] {
            return WriteSnapshotMedia(previous_, record, options, event_result_, snapshot_path, error_message);
        });
    }
};

class FileEventClipHook final : public EventClipHook {
    PendingMedia& pending_;
    ClipEncoding& previous_;
public:
    FileEventClipHook(PendingMedia& pending, ClipEncoding& previous) : pending_(pending), previous_(previous) {}
    bool CaptureClip(const EventRecord& record,
                     const EventMediaHookOptions& options,
                     std::string* clip_path,
                     std::string* error_message) override {
        return PrepareMedia(pending_, options, error_message, [&] {
            return WriteClipMedia(previous_, record, options, clip_path, error_message);
        });
    }
};

class EventStorageDispatcher {
public:
    ~EventStorageDispatcher() {
        Stop();
        if (trace_fd_ >= 0) ::close(trace_fd_);
    }

    struct QueuedEvent {
        AnalysisResult result;
        EventRecord record;
        std::shared_ptr<CaptureWindow> window;
    };

    struct PreparedEvent {
        QueuedEvent item;
        PendingMedia media;
        std::vector<BufferedEventFrame> frames;
        StorageCosts costs;
    };

    void Enqueue(AnalysisResult result, EventRecord record) {
        const auto& config = core::GetAnalysisRuntimeConfig();
        const auto recording_bridge = EventRecordingBridgeSnapshot();
        bool local_clip = config.analysis_event_clip_hook_enabled;
        if (!config.analysis_event_storage_enabled && !recording_bridge) {
            return;
        }
        // 녹화 link는 bounded JSONL/media-hook queue보다 먼저 journal에 넣는다.
        // 이후 queue가 포화되어 오래된 EventRecord를 버리더라도 녹화 요청 자체는
        // catalog pending + bridge refill 경계에서 복구할 수 있다.
        if (recording_bridge) {
            EventMediaHookOptions options;
            options.enabled = config.analysis_event_clip_hook_enabled;
            options.directory = config.analysis_event_clip_dir;
            options.pre_event_ms = config.analysis_event_pre_event_ms;
            options.post_event_ms = config.analysis_event_post_event_ms;
            options.clip_buffer_ms = config.analysis_event_clip_buffer_ms;
            const auto bridge_result = recording_bridge->TryResolve(result, record, options);
            record.recording_link_id = bridge_result.link_id;
            record.recording_completeness = bridge_result.completeness;
            if (bridge_result.derived_clip_ready) record.clip_path = bridge_result.clip_path;
            local_clip &= !bridge_result.derived_clip_ready && !bridge_result.derived_job_managed;
        }
        std::lock_guard lock(mu_);
        if (stop_) {
            ++dropped_count_;
            TraceLocked("drop", &record);
            return;
        }
        if (BacklogLocked() >= config.analysis_event_storage_max_queue) {
            ++dropped_count_;
            // 이미 인출한 사건은 취소할 수 없다. 제거할 대기 사건이 없으면 신규 접수의 포화를 기록한다.
            if (queue_.empty()) {
                TraceLocked("drop", &record);
                return;
            }
            auto dropped = std::move(queue_.front());
            queue_.pop_front();
            TraceLocked("drop", &dropped.record);
        }
        auto window = RecorderFrameBuffer().Capture(record, result, config.analysis_event_pre_event_ms,
                                                      config.analysis_event_post_event_ms,
                                                      local_clip ? config.analysis_event_clip_buffer_ms : 0);
        queue_.push_back({std::move(result), std::move(record), std::move(window)});
        ++enqueued_count_;
        TraceLocked("accepted", &queue_.back().record);
        StartWorkerLocked();
        cv_.notify_all();
    }

    EventStorageSnapshot Snapshot(bool scan_files = true, bool refresh_recovery = true) const {
        const auto& config = core::GetAnalysisRuntimeConfig();
        EventStorageSnapshot snapshot;
        {
            std::lock_guard lock(mu_);
            snapshot.enabled = config.analysis_event_storage_enabled;
            snapshot.path = config.analysis_event_storage_path;
            snapshot.active_path = config.analysis_event_storage_path;
            snapshot.queue_size = BacklogLocked();
            snapshot.max_queue_size = config.analysis_event_storage_max_queue;
            snapshot.enqueued_count = enqueued_count_;
            snapshot.stored_count = stored_count_;
            snapshot.failed_count = failed_count_;
            snapshot.write_failed_count = failed_count_;
            snapshot.dropped_count = dropped_count_;
            snapshot.rotated_count = rotated_count_;
            snapshot.rotation_failed_count = rotation_failed_count_;
            snapshot.retention_deleted_count = retention_deleted_count_;
            snapshot.retention_deleted_bytes = retention_deleted_bytes_;
            snapshot.retention_failed_count = retention_failed_count_;
            snapshot.snapshot_hook_enabled = config.analysis_event_snapshot_hook_enabled;
            snapshot.clip_hook_enabled = config.analysis_event_clip_hook_enabled;
            snapshot.snapshot_dir = config.analysis_event_snapshot_dir;
            snapshot.clip_dir = config.analysis_event_clip_dir;
            snapshot.pre_event_ms = config.analysis_event_pre_event_ms;
            snapshot.post_event_ms = config.analysis_event_post_event_ms;
            snapshot.clip_buffer_ms = config.analysis_event_clip_buffer_ms;
            snapshot.snapshot_hook_failed_count = snapshot_hook_failed_count_;
            snapshot.clip_hook_failed_count = clip_hook_failed_count_;
            snapshot.last_snapshot_error = last_snapshot_error_;
            snapshot.last_clip_error = last_clip_error_;
            snapshot.last_error = last_error_;
        }
        if (scan_files) {
            ApplyFileStats(&snapshot);
            ApplyRecoveryScan(&snapshot, refresh_recovery);
        }
        return snapshot;
    }

    void Stop() {
        std::lock_guard stop_lock(stop_mu_);
        {
            std::lock_guard lock(mu_);
            if (stop_ && !worker_.joinable()) {
                return;
            }
            stop_ = true;
            TraceLocked("stop");
            cv_.notify_all();
        }
        // 분석 source가 먼저 닫힌 종료 경로에서는 미래 post-event 프레임이 더 이상
        // 들어오지 않는다. 대기만 취소하고 이미 접수된 EventRecord 저장은 worker가 drain한다.
        RecorderFrameBuffer().CancelPostEventWaits();
        if (worker_.joinable()) {
            worker_.join();
        }
        std::lock_guard lock(mu_);
        TraceLocked("returned");
    }

private:
    std::size_t InFlightLocked() const {
        return static_cast<unsigned>(preparing_) + static_cast<unsigned>(ready_.has_value()) +
               static_cast<unsigned>(publishing_);
    }

    // 기존 queueSize는 현재 한 건 뒤의 적체다. 다음 사건을 먼저 준비해도 적체에서 빼지 않는다.
    std::size_t BacklogLocked() const {
        return queue_.size() + (InFlightLocked() > 1 ? 1U : 0U);
    }

    // 격리 종료 진단에서만 접수 순서와 최종 파일을 대조한다. 사용자 지정 문자열은 기록하지 않는다.
    static int OpenTrace() {
        const char* trace = std::getenv("MEDIA_SERVER_EVENT_STORAGE_TRACE");
        const char* path = std::getenv("MEDIA_SERVER_EVENT_STORAGE_TRACE_PATH");
        const char* probe = std::getenv("MEDIA_SERVER_SHUTDOWN_PROBE");
        if (!trace || std::strcmp(trace, "1") != 0 ||
            !probe || (std::strcmp(probe, "1") != 0 && std::strcmp(probe, "stop") != 0) ||
            !path || path[0] != '/') return -1;
        const int fd = ::open(path, O_WRONLY | O_APPEND | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
        if (fd < 0) return -1;
        struct stat info{};
        if (::fstat(fd, &info) == 0 && S_ISREG(info.st_mode) && info.st_uid == ::geteuid() &&
            (info.st_mode & 0777) == 0600 && info.st_nlink == 1) return fd;
        ::close(fd);
        return -1;
    }

    void TraceLocked(const char* edge, const EventRecord* record = nullptr, const ClipEncoding* cache = nullptr) {
        if (trace_fd_ < 0) return;
        const char* id = "";
        if (record) {
            const auto& value = record->event_id;
            const auto split = value.find('_', 4);
            const bool generated = value.size() <= 45 && value.compare(0, 4, "evt_") == 0 &&
                split != std::string::npos && split > 4 && split + 1 < value.size() &&
                value.find_first_not_of("0123456789", 4) == split &&
                value.find_first_not_of("0123456789", split + 1) == std::string::npos;
            id = generated ? value.c_str() : "unsupported";
        }
        // 종료 단계와 같은 단조 시계로 기록하되 녹화 모듈의 상태에 의존하지 않는다.
        timespec stamp{};
        clock_gettime(CLOCK_MONOTONIC, &stamp);
        const auto ns = static_cast<unsigned long long>(stamp.tv_sec) * 1000000000ULL + stamp.tv_nsec;
        const auto costs = cache ? cache->costs : StorageCosts{};
        char line[1536];
        const int length = std::snprintf(line, sizeof(line),
            "[event-storage] {\"sequence\":%llu,\"mediaFailures\":%llu,\"fileFailures\":%llu,\"ns\":%llu,\"edge\":\"%s\",\"id\":\"%s\",\"queue\":%zu,"
            "\"accepted\":%llu,\"stored\":%llu,\"failed\":%llu,\"dropped\":%llu,\"frameFiles\":%zu,\"frameBytes\":%zu,\"frameHits\":%zu,\"clones\":%zu,\"stopping\":%s,"
            "\"waitNs\":%llu,\"encodeNs\":%llu,\"publishNs\":%llu,\"copyNs\":%llu,\"cloneNs\":%llu,\"epoch\":%llu,"
            "\"preparing\":%d,\"ready\":%d,\"publishing\":%d,\"inFlight\":%zu,"
            "\"snapshotEncodes\":%zu,\"snapshotHits\":%zu,\"cropEncodes\":%zu,\"cropHits\":%zu,\"cropFallbacks\":%zu,"
            "\"frameEncodes\":%zu,\"webmEncodes\":%zu,\"selectedFrames\":%zu,\"bufferFrames\":%zu,\"firstPtsMs\":%lld,\"lastPtsMs\":%lld}\n",
            ++trace_sequence_, static_cast<unsigned long long>(snapshot_hook_failed_count_ + clip_hook_failed_count_),
            static_cast<unsigned long long>(rotation_failed_count_ + retention_failed_count_),
            ns, edge, id, queue_.size(),
            static_cast<unsigned long long>(enqueued_count_), static_cast<unsigned long long>(stored_count_),
            static_cast<unsigned long long>(failed_count_), static_cast<unsigned long long>(dropped_count_),
            cache ? cache->frames.Count() : 0, cache ? cache->frames.Bytes() : 0,
            cache ? cache->frame_hits : 0, cache ? cache->frame_clones : 0,
            stop_ ? "true" : "false",
            static_cast<unsigned long long>(costs.wait), static_cast<unsigned long long>(costs.encode),
            static_cast<unsigned long long>(costs.publish), static_cast<unsigned long long>(costs.copy),
            static_cast<unsigned long long>(costs.clone), static_cast<unsigned long long>(costs.epoch),
            preparing_, ready_.has_value(), publishing_, InFlightLocked(),
            costs.snapshot_encodes, costs.snapshot_hits, costs.crop_encodes, costs.crop_hits,
            costs.crop_fallbacks, costs.frame_encodes, costs.webm_encodes,
            costs.selected, costs.buffered, static_cast<long long>(costs.first), static_cast<long long>(costs.last));
        if (length > 0 && static_cast<std::size_t>(length) < sizeof(line)) {
            (void)::write(trace_fd_, line, static_cast<std::size_t>(length));
        }
    }

    void StartWorkerLocked() {
        if (worker_started_) {
            return;
        }
        worker_started_ = true;
        worker_ = std::thread([this] { WorkerLoop(); });
    }

    // 한 준비자가 snapshot/crop을 비공개 경로에 만들고 한 게시자가 clip과 원장을 FIFO로 마친다.
    // 이미지 4 MiB와 clip 12 MiB를 독립 소유해 합산 16 MiB를 지킨다. frame FD 캐시는 게시자 전용이다.
    static constexpr std::size_t kImageBudget = ClipEncoding::kLimit / 4;
    void WorkerLoop() {
        ClipEncoding images(kImageBudget);
        ClipEncoding clips(ClipEncoding::kLimit - kImageBudget);
        std::thread publisher;
        try {
            publisher = std::thread([this, &clips] {
                while (auto prepared = TakeReady(clips)) PublishOne(*prepared, clips);
            });
        } catch (const std::system_error&) {
            // 스레드를 확보하지 못해도 같은 준비·게시 단계를 현재 작업자에서 순차로 수행한다.
        }
        while (auto item = TakeQueued(images)) {
            PreparedEvent prepared;
            prepared.item = std::move(*item);
            images.costs = {};
            images.selected = RecorderFrameBuffer().Finish(*prepared.item.window, images.costs);
            if (prepared.item.window->capacity_failure) {
                std::lock_guard lock(mu_);
                ++clip_hook_failed_count_;
                last_clip_error_ = "event frame byte limit reached";
            }
            PrepareImages(prepared, images);
            prepared.frames = std::move(*images.selected);
            images.selected.reset();
            prepared.costs = images.costs;
            prepared.item.window.reset();
            {
                std::lock_guard lock(mu_);
                preparing_ = false;
                ready_.emplace(std::move(prepared));
                TraceLocked("prepared", &ready_->item.record, &images);
                cv_.notify_all();
            }
            if (!publisher.joinable()) {
                auto current = TakeReady(clips);
                PublishOne(*current, clips);
            }
        }
        {
            std::lock_guard lock(mu_);
            preparation_done_ = true;
            cv_.notify_all();
        }
        if (publisher.joinable()) publisher.join();
    }

    std::optional<QueuedEvent> TakeQueued(ClipEncoding& images) {
        std::unique_lock lock(mu_);
        const bool allow_lookahead = core::GetAnalysisRuntimeConfig().analysis_event_storage_max_queue > 1;
        while (ready_ || (!allow_lookahead && publishing_) || queue_.empty()) {
            if (stop_ && queue_.empty()) return {};
            if (queue_.empty() && !InFlightLocked() && !images.Empty()) {
                lock.unlock();
                images.Release();
                lock.lock();
                continue;
            }
            cv_.wait(lock);
        }
        auto item = std::move(queue_.front());
        queue_.pop_front();
        preparing_ = true;
        TraceLocked("dequeue", &item.record);
        return item;
    }

    std::optional<PreparedEvent> TakeReady(ClipEncoding& clips) {
        std::unique_lock lock(mu_);
        while (!ready_) {
            if (preparation_done_) return {};
            if (queue_.empty() && !InFlightLocked() && !clips.Empty()) {
                lock.unlock();
                clips.Release();
                lock.lock();
                continue;
            }
            cv_.wait(lock);
        }
        auto result = std::move(ready_);
        ready_.reset();
        publishing_ = true;
        TraceLocked("publish", &result->item.record);
        cv_.notify_all();
        return result;
    }

    void PublishOne(PreparedEvent& prepared, ClipEncoding& previous) {
        auto& item = prepared.item;
        previous.costs = prepared.costs;
        previous.selected = std::move(prepared.frames);
        FinishMediaHooks(prepared, previous);
        previous.selected.reset();
        const auto& config = core::GetAnalysisRuntimeConfig();
        {
            std::lock_guard lock(mu_);
            TraceLocked("published", &item.record, &previous);
            if (!config.analysis_event_storage_enabled) {
                publishing_ = false;
                TraceLocked("bridge-only", &item.record);
                cv_.notify_all();
                return;
            }
        }
        const auto line = EventRecordJson(item.record);
        const auto next_record_bytes = static_cast<std::uint64_t>(line.size() + 1);
        bool rotated = false;
        std::string rotation_error;
        if (RotateActiveEventStorageIfNeeded(next_record_bytes, &rotated, &rotation_error)) {
            if (rotated) {
                std::lock_guard lock(mu_);
                ++rotated_count_;
            }
        } else {
            std::lock_guard lock(mu_);
            ++rotation_failed_count_;
            last_error_ = TrimForLog(rotation_error.empty() ? "failed to rotate event storage"
                                                            : rotation_error);
        }
        std::string error_message;
        if (AppendRecordLine(config.analysis_event_storage_path, line, &error_message)) {
            if (rotated) {
                const RetentionResult retention = ApplyEventStorageRetention();
                if (retention.deleted_count > 0 || retention.deleted_bytes > 0 ||
                    retention.failed_count > 0) {
                    std::lock_guard lock(mu_);
                    retention_deleted_count_ += retention.deleted_count;
                    retention_deleted_bytes_ += retention.deleted_bytes;
                    retention_failed_count_ += retention.failed_count;
                    if (!retention.last_error.empty()) {
                        last_error_ = TrimForLog(retention.last_error);
                    }
                }
            }
            std::lock_guard lock(mu_);
            ++stored_count_;
            publishing_ = false;
            TraceLocked("stored", &item.record, &previous);
            cv_.notify_all();
            return;
        }
        previous.frames = {};
        {
            std::lock_guard lock(mu_);
            ++failed_count_;
            publishing_ = false;
            cv_.notify_all();
            TraceLocked("failed", &item.record);
            last_error_ = TrimForLog(error_message.empty() ? "failed to store event record" : error_message);
        }
        std::cerr << "[event-storage] failed path=" << core::GetAnalysisRuntimeConfig().analysis_event_storage_path
                  << " error=" << error_message << "\n";
    }

    void PrepareImages(PreparedEvent& prepared, ClipEncoding& previous) {
        auto* record = &prepared.item.record;
        const auto& result = prepared.item.result;
        const auto& config = core::GetAnalysisRuntimeConfig();
        Measure publication{previous.costs.publish};
        record->pre_event_ms = config.analysis_event_pre_event_ms;
        record->post_event_ms = config.analysis_event_post_event_ms;

        EventMediaHookOptions snapshot_options;
        snapshot_options.enabled = config.analysis_event_snapshot_hook_enabled;
        snapshot_options.directory = config.analysis_event_snapshot_dir;
        snapshot_options.pre_event_ms = config.analysis_event_pre_event_ms;
        snapshot_options.post_event_ms = config.analysis_event_post_event_ms;
        snapshot_options.clip_buffer_ms = config.analysis_event_clip_buffer_ms;
        auto& pending = prepared.media;
        FileEventSnapshotHook file_snapshot_hook(pending, previous, &result);
        NoOpEventSnapshotHook noop_snapshot_hook;
        EventSnapshotHook& snapshot_hook =
            snapshot_options.enabled ? static_cast<EventSnapshotHook&>(file_snapshot_hook)
                                     : static_cast<EventSnapshotHook&>(noop_snapshot_hook);
        std::string snapshot_path;
        std::string error_message;
        if (snapshot_hook.CaptureSnapshot(*record, snapshot_options, &snapshot_path, &error_message)) {
            record->snapshot_path = snapshot_path;
        } else {
            std::lock_guard lock(mu_);
            ++snapshot_hook_failed_count_;
            last_snapshot_error_ = TrimForLog(error_message);
        }
        std::string bbox_crop_path;
        error_message.clear();
        if (!record->bbox_available || PrepareMedia(pending, snapshot_options, &error_message, [&] {
                return WriteBboxCropMedia(previous, *record, snapshot_options, &bbox_crop_path, &error_message);
            })) {
            record->bbox_crop_path = bbox_crop_path;
        } else {
            std::lock_guard lock(mu_);
            ++snapshot_hook_failed_count_;
            last_snapshot_error_ = TrimForLog(error_message);
        }
    }

    void FinishMediaHooks(PreparedEvent& prepared, ClipEncoding& previous) {
        const auto& config = core::GetAnalysisRuntimeConfig();
        const auto& result = prepared.item.result;
        auto* record = &prepared.item.record;
        auto& pending = prepared.media;
        std::string error_message;
        Measure publication{previous.costs.publish};
        EventMediaHookOptions clip_options;
        clip_options.enabled = config.analysis_event_clip_hook_enabled;
        clip_options.directory = config.analysis_event_clip_dir;
        clip_options.pre_event_ms = config.analysis_event_pre_event_ms;
        clip_options.post_event_ms = config.analysis_event_post_event_ms;
        clip_options.clip_buffer_ms = config.analysis_event_clip_buffer_ms;
        FileEventClipHook file_clip_hook(pending, previous);
        NoOpEventClipHook noop_clip_hook;
        EventClipHook& clip_hook = clip_options.enabled ? static_cast<EventClipHook&>(file_clip_hook)
                                                        : static_cast<EventClipHook&>(noop_clip_hook);
        const auto recording_bridge = EventRecordingBridgeSnapshot();
        EventRecordingBridgeResult bridge_result;
        if (recording_bridge) {
            bridge_result = recording_bridge->TryResolve(result, *record, clip_options);
            record->recording_link_id = bridge_result.link_id;
            record->recording_completeness = bridge_result.completeness;
            if (bridge_result.derived_clip_ready) {
                record->clip_path = bridge_result.clip_path;
            }
        }
        std::string clip_path;
        error_message.clear();
        if (!bridge_result.derived_clip_ready && !bridge_result.derived_job_managed &&
            clip_hook.CaptureClip(*record, clip_options, &clip_path, &error_message)) {
            record->clip_path = clip_path;
        } else if (!bridge_result.derived_clip_ready && !bridge_result.derived_job_managed && clip_options.enabled) {
            previous.frames = {};
            std::lock_guard lock(mu_);
            ++clip_hook_failed_count_;
            last_clip_error_ = TrimForLog(error_message);
        }
        // 모든 쓰기와 인코딩을 끝낸 후에만 최종 이름을 노출한다. 경합 또는
        // 게시 오류 시 원장이 미완료 매체를 참조하지 않도록 로컬 참조를 제거한다.
        for (auto& publication : pending) {
            if (publication->Commit(&error_message)) continue;
            record->snapshot_path.clear();
            record->bbox_crop_path.clear();
            if (!bridge_result.derived_clip_ready) record->clip_path.clear();
            std::lock_guard lock(mu_);
            if (config.analysis_event_snapshot_hook_enabled) {
                ++snapshot_hook_failed_count_;
                last_snapshot_error_ = TrimForLog(error_message);
            }
            if (clip_options.enabled && !bridge_result.derived_clip_ready) {
                ++clip_hook_failed_count_;
                last_clip_error_ = TrimForLog(error_message);
            }
            break;
        }
        if (recording_bridge && !bridge_result.derived_clip_ready && !bridge_result.derived_job_managed &&
            HasCapturedMedia(record->clip_path, ".clip")) {
            recording_bridge->RecordFallback(*record, bridge_result);
        }
        AttachVlmEvidenceRefs(record);
    }

    static void ApplyFileStats(EventStorageSnapshot* snapshot) {
        if (snapshot == nullptr) {
            return;
        }
        const std::filesystem::path active_path(snapshot->active_path.empty() ? snapshot->path
                                                                              : snapshot->active_path);
        std::error_code ec;
        if (!active_path.empty() && std::filesystem::exists(active_path, ec) && !ec) {
            snapshot->active_file_size_bytes =
                static_cast<std::uint64_t>(std::filesystem::file_size(active_path, ec));
            if (ec) {
                snapshot->active_file_size_bytes = 0;
                ec.clear();
            }
        }
        std::string error_message;
        const std::vector<ArchiveFileInfo> archives = ListEventStorageArchives(active_path, &error_message);
        snapshot->archived_file_count = static_cast<std::uint64_t>(archives.size());
        snapshot->total_archive_bytes = 0;
        for (const auto& archive : archives) {
            snapshot->total_archive_bytes += archive.size_bytes;
        }
    }

    void ApplyRecoveryScan(EventStorageSnapshot* snapshot, bool refresh_recovery) const {
        if (snapshot == nullptr) {
            return;
        }
        if (!snapshot->enabled) {
            snapshot->last_recovery_status = "disabled";
            return;
        }
        const std::filesystem::path active_path(snapshot->active_path.empty() ? snapshot->path
                                                                              : snapshot->active_path);
        const EventStorageRecoveryScan recovery = RecoveryScanForActivePath(active_path, refresh_recovery);
        snapshot->skipped_corrupt_lines = recovery.skipped_corrupt_lines;
        snapshot->partial_line_count = recovery.partial_line_count;
        snapshot->last_recovery_time_ms = recovery.last_recovery_time_ms;
        snapshot->last_recovery_status = recovery.status;
        if (refresh_recovery && recovery.file_exists) {
            snapshot->active_file_size_bytes = recovery.file_size_bytes;
        }
        if (!recovery.last_error.empty()) {
            snapshot->last_error = TrimForLog(recovery.last_error);
        }
    }

    EventStorageRecoveryScan RecoveryScanForActivePath(const std::filesystem::path& path,
                                                       bool refresh_recovery) const {
        std::lock_guard lock(recovery_mu_);
        const auto signature = ReadActiveFileSignature(path);
        if (recovery_scan_cached_ && SameActiveFileSignature(recovery_signature_, signature)) {
            return recovery_scan_;
        }
        // 최초 조회와 파일 교체에는 실제 복구가 필요하다. 같은 파일의 추가 기록은
        // 최신순 페이지를 읽을 때마다 전수 검사하지 않고 마지막 전체 검사로 표시한다.
        if (!refresh_recovery && recovery_scan_cached_ && SameEventFile(recovery_signature_, signature) &&
            signature.size_bytes > recovery_signature_.size_bytes) return recovery_scan_;
        const auto index = ReadEventIndex(signature);
        recovery_signature_ = signature;
        recovery_scan_ = index->recovery;
        recovery_scan_cached_ = recovery_scan_.status != "failed";
        return recovery_scan_;
    }

    mutable std::mutex mu_;
    std::mutex stop_mu_;
    mutable std::mutex recovery_mu_;
    std::condition_variable cv_;
    // 누락된 관측은 연속 순번과 종료 행 대조에서 검출한다.
    unsigned long long trace_sequence_{0};
    const int trace_fd_{OpenTrace()};
    std::deque<QueuedEvent> queue_;
    std::optional<PreparedEvent> ready_;
    bool preparing_{false}, publishing_{false}, preparation_done_{false};
    std::thread worker_;
    bool worker_started_{false};
    bool stop_{false};
    std::uint64_t enqueued_count_{0};
    std::uint64_t stored_count_{0};
    std::uint64_t failed_count_{0};
    std::uint64_t dropped_count_{0};
    std::uint64_t rotated_count_{0};
    std::uint64_t rotation_failed_count_{0};
    std::uint64_t retention_deleted_count_{0};
    std::uint64_t retention_deleted_bytes_{0};
    std::uint64_t retention_failed_count_{0};
    std::uint64_t snapshot_hook_failed_count_{0};
    std::uint64_t clip_hook_failed_count_{0};
    std::string last_snapshot_error_;
    std::string last_clip_error_;
    std::string last_error_;
    mutable bool recovery_scan_cached_{false};
    mutable EventStorageActiveFileSignature recovery_signature_;
    mutable EventStorageRecoveryScan recovery_scan_;
};

EventStorageDispatcher& Dispatcher() {
    static EventStorageDispatcher dispatcher;
    return dispatcher;
}

}  // namespace

bool NoOpEventSnapshotHook::CaptureSnapshot(const EventRecord& /*record*/,
                                            const EventMediaHookOptions& /*options*/,
                                            std::string* snapshot_path,
                                            std::string* error_message) {
    if (snapshot_path != nullptr) {
        snapshot_path->clear();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool NoOpEventClipHook::CaptureClip(const EventRecord& /*record*/,
                                    const EventMediaHookOptions& /*options*/,
                                    std::string* clip_path,
                                    std::string* error_message) {
    if (clip_path != nullptr) {
        clip_path->clear();
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

FileEventStorage::FileEventStorage(std::string path) : path_(std::move(path)) {}

bool FileEventStorage::Store(const EventRecord& record, std::string* error_message) {
    return AppendRecordLine(path_, EventRecordJson(record), error_message);
}

void DispatchEventRecords(const AnalysisResult& result, const std::vector<AnalysisEvent>& events) {
    if (events.empty()) {
        return;
    }
    for (const auto& event : events) {
        auto record = BuildEventRecord(result, event);
        EventObservationObserver observer;
        { std::lock_guard lock(g_event_observation_mu); observer = g_event_observation_observer; }
        if (observer) { try { observer(result, record, event); } catch (...) {} }
        Dispatcher().Enqueue(result, std::move(record));
    }
}

std::uint64_t RecordEventFrame(const std::string& stream_id,
                      const std::string& channel_id,
                      const RawVideoFrame& frame, const std::string& observation_namespace) {
    return RecorderFrameBuffer().Record(stream_id, channel_id, frame, observation_namespace);
}

void EndEventFrames(const std::string& observation_namespace) {
    RecorderFrameBuffer().End(observation_namespace);
}

EventStorageSnapshot GetEventStorageSnapshot() {
    return Dispatcher().Snapshot();
}

bool QueryEventRecordPath(const std::filesystem::path& path,
                          const EventRecordQueryOptions& options,
                          std::size_t limit,
                          bool archive_file,
                          EventRecordQueryResult* result,
                          std::string* error_message) {
    if (options.cancelled && options.cancelled()) {
        if (error_message) *error_message = "event-query-cancelled";
        return false;
    }
    // 종료 신호가 있는 내부 검색은 기존의 행·블록별 중단 경계를 지킨다.
    const bool time_window = options.newest_first && (options.has_start_time_ms || options.has_end_time_ms);
    if ((!options.event_id.empty() || time_window) && !options.search_facts_only && !options.cancelled &&
        TryIndexedEventQuery(path, options, limit, archive_file, *result)) {
        if (error_message) error_message->clear();
        return true;
    }
    std::ifstream input(path, options.newest_first ? std::ios::binary | std::ios::ate : std::ios::in);
    if (!input.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open event storage file";
        }
        return false;
    }

    std::optional<ReverseEventLineReader> reverse;
    if (options.newest_first) reverse.emplace(input);
    std::string line;
    while (true) {
        if (options.cancelled && options.cancelled()) {
            if (error_message) *error_message = "event-query-cancelled";
            return false;
        }
        const BoundedLineRead read = reverse ? reverse->Next(&line, options.cancelled)
                                             : ReadBoundedJsonLine(input, &line, options.cancelled);
        if (read.status == BoundedLineStatus::kCancelled) {
            if (error_message) *error_message = "event-query-cancelled";
            return false;
        }
        if (read.status == BoundedLineStatus::kEnd) {
            break;
        }
        if (read.status == BoundedLineStatus::kReadError) {
            if (error_message != nullptr) {
                *error_message = "failed to read event storage file";
            }
            return false;
        }
        if (read.status == BoundedLineStatus::kTooLong || (options.newest_first && !read.had_newline)) {
            ++result->skipped_corrupt_lines;
            if (!read.had_newline) {
                ++result->partial_line_count;
            }
            continue;
        }
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (TrimCopy(line).empty()) {
            continue;
        }
        ParsedEventRecordLine parsed;
        if (!ParseEventRecordLine(line, &parsed)) {
            ++result->skipped_corrupt_lines;
            if (!read.had_newline) {
                ++result->partial_line_count;
            }
            continue;
        }
        if (archive_file) {
            ++result->archive_records_scanned;
        }
        if (!EventRecordMatchesQuery(parsed, options)) {
            continue;
        }
        const std::uint64_t match_index = result->matched_records++;
        if (match_index < options.offset) {
            continue;
        }
        const auto returned = options.search_facts_only ? result->search_facts.size() : result->records_json.size();
        if (returned >= limit) {
            result->has_more = true;
            result->truncated = true;
            break;
        }
        if (options.search_facts_only) {
            EventSearchFact fact{parsed.event_id, parsed.channel_id, parsed.event_type,
                parsed.scenario_name, parsed.stream_epoch_id, parsed.track_id};
            std::size_t bytes = 2 * sizeof(EventSearchFact);
            bool valid = true;
            for (const auto* value : {&fact.event_id, &fact.channel_id, &fact.event_type,
                    &fact.scenario_name, &fact.stream_epoch_id}) {
                valid = valid && value->size() <= 4096;
                bytes += 2 * value->capacity();
            }
            constexpr std::size_t budget = 8 * 1024 * 1024;
            if (!valid || bytes > budget || result->search_fact_bytes > budget - bytes) {
                result->truncated = true;result->has_more = true;break;
            }
            result->search_fact_bytes += bytes;
            result->search_facts.push_back(std::move(fact));
        } else result->records_json.push_back(std::move(line));
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

// 시간 범위별 집계는 원래 시간 필터와 독립적이다. 저장 역순으로 2,000행만 채널을 읽는다.
// 열려 있는 파일을 포함한 한 세대만 사용한다. 세대가 섞인 결과는 하한으로도 재사용하지 않는다.
bool ReadEventHours(const std::filesystem::path& path, const std::vector<std::int64_t>& hours,
                    EventRecordQueryResult& result) {
    constexpr std::size_t cap = 2000;
    using Files = std::vector<EventStorageActiveFileSignature>;
    bool ordered_archives = true;
    auto snapshot = [&]() {
        Files files{ReadActiveFileSignature(path)};
        std::string error;
        auto archives = ListEventStorageArchives(path, &error);
        if (!error.empty()) return Files{};
        SortEventStorageArchivesNewestFirst(&archives);
        OrderRotatedEventFiles(path, archives);
        for (const auto& archive : archives) {
            if (!RotationKey(path, archive)) ordered_archives = false;
            files.push_back(ReadActiveFileSignature(archive.path));
        }
        return files;
    };
    bool active_complete = false;
    const auto before = snapshot();
    if (before.empty()) return false;
    std::map<std::string, std::array<unsigned, 24>> counts;
    std::size_t total = 0;
    // 파일 경계를 넘어 저장 역순으로 비교한다. 더 나중에 저장된 전날 기록이 있어야
    // 그보다 앞선 시각 불명 행을 제외할 수 있다. 시계 역행이 발견되면 이 추론도 무효다.
    std::optional<std::int64_t> newer, active_boundary;
    bool inferred_old = false;
    bool reversed = false;
    auto in_day = [&](std::int64_t ms) {
        if (ms < 0) {
            if (ms == -1 && newer && *newer < hours.front()) inferred_old = true;
            else result.truncated = true;
            return false;
        }
        if (newer && ms > *newer) reversed = true;
        newer = ms;
        return ms >= hours.front() && ms < hours.back();
    };
    auto count = [&](const std::string& line, std::int64_t ms) {
        const auto id = ExtractTopLevelString(line, "channelId");
        if (!id || id->empty() || id->size() > 1024) {
            result.truncated = true;
            return;
        }
        const auto bin = std::upper_bound(hours.begin(), hours.end(), ms) - hours.begin() - 1;
        ++counts[*id][bin];
        ++total;
    };
    for (const auto& file : before) {
        if (file.error) return false;
        if (!file.exists) continue;
        const bool archive = file.path != before.front().path;
        if (archive) {
            // 구형 파일 간에는 수정 시각과 이름만으로 저장 순서를 증명할 수 없다.
            if (!result.archive_files_scanned) active_boundary = newer;
            if (!ordered_archives) newer = active_boundary;
            ++result.archive_files_scanned;
        }
        result.file_exists = true;
        auto index = ReadEventIndex(file);
        if (!archive) active_complete = index->complete && !index->unterminated;
        std::ifstream stream(file.path, std::ios::binary | std::ios::ate);
        if (!stream.good() || index->recovery.status == "failed") return false;
        std::string line;
        if (index->complete) {
            result.skipped_corrupt_lines += index->recovery.skipped_corrupt_lines + index->valid_tail;
            result.partial_line_count += index->recovery.partial_line_count + index->valid_tail;
            if (archive) result.archive_records_scanned += index->rows.size() - index->valid_tail;
            // ID 순 색인에서 원래 순번을 복원한다. 임시 공간은 파일당 최대 4 MiB다.
            std::vector<std::uint32_t> order(index->rows.size());
            for (std::size_t i = 0; i < index->rows.size(); ++i) {
                order[index->rows[i].valid_before] = static_cast<std::uint32_t>(i);
            }
            if (index->valid_tail) order.pop_back();
            for (auto it = order.rbegin(); it != order.rend(); ++it) {
                const auto& row = index->rows[*it];
                if (!in_day(row.display_time_ms)) continue;
                if (total == cap) {
                    result.truncated = true;
                    break;
                }
                stream.seekg(row.offset);
                const auto read = ReadBoundedJsonLine(stream, &line);
                if (read.status != BoundedLineStatus::kLine || !read.had_newline) return false;
                count(line, row.display_time_ms);
            }
        } else {
            // 색인 상한보다 긴 과거 파일도 앞부분의 오늘 기록을 빠뜨리지 않는다.
            ReverseEventLineReader reader(stream);
            for (;;) {
                const auto read = reader.Next(&line, {});
                if (read.status == BoundedLineStatus::kEnd) break;
                if (read.status == BoundedLineStatus::kReadError) return false;
                if (read.status == BoundedLineStatus::kLine && TrimCopy(line).empty()) continue;
                ParsedEventRecordLine parsed;
                if (!read.had_newline || read.status != BoundedLineStatus::kLine ||
                    !ParseEventRecordLine(line, &parsed, true)) {
                    ++result.skipped_corrupt_lines;
                    if (!read.had_newline) ++result.partial_line_count;
                    continue;
                }
                if (archive) ++result.archive_records_scanned;
                if (!in_day(parsed.display_time_ms)) continue;
                if (total == cap) result.truncated = true;
                else count(line, parsed.display_time_ms);
            }
        }
    }
    const auto after = snapshot();
    // 보관 파일은 모두 같아야 한다. 현재 파일은 완성된 행까지만 읽었고 제품의
    // 연속 추가가 입증되면 시작 시점의 합계를 그대로 사용할 수 있다.
    if (before.size() != after.size() ||
        !std::equal(before.begin() + 1, before.end(), after.begin() + 1, SameActiveFileSignature)) return false;
    if (!SameActiveFileSignature(before.front(), after.front()) &&
        !(active_complete && ConfirmedEventAppend(before.front(), after.front()))) return false;
    result.limit = cap;
    result.matched_records = total;
    if (result.partial_line_count || (inferred_old && reversed)) result.truncated = true;
    for (const auto& [id, bins] : counts) {
        std::ostringstream out;
        out << "{\"channelId\":\"" << JsonEscape(id) << "\",\"hourly\":[";
        for (std::size_t i = 0; i < bins.size(); ++i) out << (i ? "," : "") << bins[i];
        result.records_json.push_back(out.str() + "]}");
    }
    return true;
}


bool QueryEventRecords(const EventRecordQueryOptions& options,
                       EventRecordQueryResult* result,
                       std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    *result = EventRecordQueryResult{};
    if (options.cancelled && options.cancelled()) {
        if (error_message) *error_message = "event-query-cancelled";
        return false;
    }
    // 검색은 아래에서 같은 파일을 검증한다. 상태용 복구 전수 조회를 중복하지 않는다.
    result->storage = Dispatcher().Snapshot(!options.search_facts_only, !options.newest_first);
    const std::size_t limit = std::max<std::size_t>(1, options.limit);
    result->offset = options.offset;
    result->limit = limit;

    const std::filesystem::path path(result->storage.active_path.empty() ? result->storage.path
                                                                         : result->storage.active_path);
    std::error_code ec;
    result->file_exists = !path.empty() && std::filesystem::exists(path, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    if (!result->storage.enabled || path.empty()) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }

    if (!options.hour_bounds_ms.empty()) {
        const auto& hours = options.hour_bounds_ms;
        if (!options.newest_first || !options.include_archives || hours.size() != 25 ||
            hours.front() < 0 || hours.front() >= hours.back() || !std::is_sorted(hours.begin(), hours.end())) {
            if (error_message) *error_message = "invalid hourly event query";
            return false;
        }
        for (int attempt = 0; attempt < 2; ++attempt) {
            auto daily = *result;
            if (!ReadEventHours(path, hours, daily)) continue;
            *result = std::move(daily);
            if (error_message) error_message->clear();
            return true;
        }
        result->truncated = true;
        result->limit = 2000;
        if (error_message) error_message->clear();
        return true;
    }

    if (result->file_exists &&
        !QueryEventRecordPath(path, options, limit, false, result, error_message)) {
        return false;
    }

    if (options.include_archives && !result->has_more) {
        std::string archive_error;
        std::vector<ArchiveFileInfo> archives = ListEventStorageArchives(path, &archive_error, options.cancelled);
        if (!archive_error.empty()) {
            if (error_message != nullptr) {
                *error_message = archive_error;
            }
            return false;
        }
        SortEventStorageArchivesNewestFirst(&archives);
        if (options.newest_first) OrderRotatedEventFiles(path, archives);
        result->archive_files_scanned = static_cast<std::uint64_t>(archives.size());
        result->file_exists = result->file_exists || !archives.empty();
        for (const auto& archive : archives) {
            if (result->has_more) {
                break;
            }
            if (!QueryEventRecordPath(archive.path, options, limit, true, result, error_message)) {
                return false;
            }
        }
    }
    if (options.cancelled && options.cancelled()) {
        if (error_message) *error_message = "event-query-cancelled";
        return false;
    }
    if (!options.newest_first) {
        result->storage.skipped_corrupt_lines = result->skipped_corrupt_lines;
        result->storage.partial_line_count = result->partial_line_count;
        result->storage.last_recovery_time_ms = NowMs();
        result->storage.last_recovery_status =
            RecoveryStatusForCounts(result->skipped_corrupt_lines, result->partial_line_count);
    }
    result->next_offset = result->has_more ? options.offset +
        (options.search_facts_only ? result->search_facts.size() : result->records_json.size()) : options.offset;

    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

std::filesystem::path BuildCompactedEventStoragePath(const std::filesystem::path& active_path) {
    const std::filesystem::path parent = active_path.parent_path();
    const std::string stem = active_path.stem().string();
    const std::string ext = active_path.extension().string().empty()
                                ? std::string{".jsonl"}
                                : active_path.extension().string();
    const std::string name = stem + ".compact." + std::to_string(NowMs()) + "." +
                             std::to_string(NextSequence()) + ext;
    return parent.empty() ? std::filesystem::path(name) : parent / name;
}

bool CompactEventRecordPath(const std::filesystem::path& path,
                            const EventRecordQueryOptions& options,
                            bool archive_file,
                            std::ofstream* output,
                            EventRecordCompactionResult* result,
                            std::string* error_message) {
    std::ifstream input(path);
    if (!input.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to open event storage file";
        }
        return false;
    }
    std::string line;
    while (true) {
        const BoundedLineRead read = ReadBoundedJsonLine(input, &line);
        if (read.status == BoundedLineStatus::kEnd) {
            break;
        }
        if (read.status == BoundedLineStatus::kReadError) {
            if (error_message != nullptr) {
                *error_message = "failed to read event storage file";
            }
            return false;
        }
        if (read.status == BoundedLineStatus::kTooLong) {
            ++result->skipped_corrupt_lines;
            if (!read.had_newline) {
                ++result->partial_line_count;
            }
            continue;
        }
        if (!line.empty() && line.back() == '\r') {
            line.pop_back();
        }
        if (TrimCopy(line).empty()) {
            continue;
        }
        ParsedEventRecordLine parsed;
        if (!ParseEventRecordLine(line, &parsed)) {
            ++result->skipped_corrupt_lines;
            if (!read.had_newline) {
                ++result->partial_line_count;
            }
            continue;
        }
        if (archive_file) {
            ++result->archive_records_scanned;
        } else {
            ++result->active_records_scanned;
        }
        if (!EventRecordMatchesQuery(parsed, options)) {
            continue;
        }
        *output << line << "\n";
        if (!output->good()) {
            if (error_message != nullptr) {
                *error_message = "failed to write compacted event records";
            }
            return false;
        }
        ++result->retained_records;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool CompactEventRecords(const EventRecordQueryOptions& options,
                         EventRecordCompactionResult* result,
                         std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    *result = EventRecordCompactionResult{};
    result->storage = GetEventStorageSnapshot();
    const std::filesystem::path active_path(result->storage.active_path.empty()
                                                ? result->storage.path
                                                : result->storage.active_path);
    if (!result->storage.enabled || active_path.empty()) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    std::error_code ec;
    result->active_file_exists = std::filesystem::exists(active_path, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    const std::filesystem::path compacted_path = BuildCompactedEventStoragePath(active_path);
    if (!EnsureParentDirectory(compacted_path, error_message)) {
        return false;
    }
    std::ofstream output(compacted_path, std::ios::out | std::ios::trunc);
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to create compacted event storage file";
        }
        return false;
    }
    if (result->active_file_exists &&
        !CompactEventRecordPath(active_path, options, false, &output, result, error_message)) {
        return false;
    }
    if (options.include_archives) {
        std::string archive_error;
        std::vector<ArchiveFileInfo> archives = ListEventStorageArchives(active_path, &archive_error);
        if (!archive_error.empty()) {
            if (error_message != nullptr) {
                *error_message = archive_error;
            }
            return false;
        }
        archives.erase(std::remove_if(archives.begin(),
                                      archives.end(),
                                      [&](const ArchiveFileInfo& archive) {
                                          return archive.path == compacted_path;
                                      }),
                       archives.end());
        SortEventStorageArchivesOldestFirst(&archives);
        result->archive_files_scanned = static_cast<std::uint64_t>(archives.size());
        for (const auto& archive : archives) {
            if (!CompactEventRecordPath(archive.path, options, true, &output, result, error_message)) {
                return false;
            }
        }
    }
    output.close();
    if (!output.good()) {
        if (error_message != nullptr) {
            *error_message = "failed to finalize compacted event storage file";
        }
        return false;
    }
    result->compacted_path = compacted_path.string();
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool ListCompactedEventRecordFiles(EventRecordCompactedFileListResult* result,
                                   std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    *result = EventRecordCompactedFileListResult{};
    result->storage = GetEventStorageSnapshot();
    const std::filesystem::path active_path(result->storage.active_path.empty()
                                                ? result->storage.path
                                                : result->storage.active_path);
    if (active_path.empty()) {
        if (error_message != nullptr) {
            error_message->clear();
        }
        return true;
    }
    const std::filesystem::path parent = active_path.parent_path().empty()
                                             ? std::filesystem::path(".")
                                             : active_path.parent_path();
    std::error_code ec;
    if (!std::filesystem::exists(parent, ec)) {
        if (error_message != nullptr) {
            *error_message = ec ? ec.message() : "";
        }
        return !ec;
    }
    for (const auto& entry : std::filesystem::directory_iterator(parent, ec)) {
        if (ec) {
            if (error_message != nullptr) {
                *error_message = ec.message();
            }
            return false;
        }
        if (!entry.is_regular_file(ec) || ec || !IsEventStorageCompactedPath(active_path, entry.path())) {
            ec.clear();
            continue;
        }
        EventRecordCompactedFileInfo info;
        info.file_name = entry.path().filename().string();
        info.path = entry.path().string();
        info.size_bytes = static_cast<std::uint64_t>(entry.file_size(ec));
        if (ec) {
            info.size_bytes = 0;
            ec.clear();
        }
        info.modified_time_ms = FileTimeMs(entry.last_write_time(ec));
        if (ec) {
            info.modified_time_ms = 0;
            ec.clear();
        }
        result->files.push_back(std::move(info));
    }
    std::sort(result->files.begin(), result->files.end(), [](const auto& lhs, const auto& rhs) {
        if (lhs.modified_time_ms == rhs.modified_time_ms) {
            return lhs.file_name > rhs.file_name;
        }
        return lhs.modified_time_ms > rhs.modified_time_ms;
    });
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool ResolveCompactedEventRecordFile(const std::string& file_name,
                                     EventRecordCompactedFileInfo* result,
                                     std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    const std::filesystem::path requested(file_name);
    if (file_name.empty() || requested.filename().string() != file_name) {
        if (error_message != nullptr) {
            *error_message = "invalid compacted file name";
        }
        return false;
    }
    EventRecordCompactedFileListResult list;
    if (!ListCompactedEventRecordFiles(&list, error_message)) {
        return false;
    }
    for (const auto& file : list.files) {
        if (file.file_name == file_name) {
            *result = file;
            if (error_message != nullptr) {
                error_message->clear();
            }
            return true;
        }
    }
    if (error_message != nullptr) {
        *error_message = "compacted event record file not found";
    }
    return false;
}

bool DeleteCompactedEventRecordFile(const std::string& file_name,
                                    EventRecordCompactedFileInfo* result,
                                    std::string* error_message) {
    EventRecordCompactedFileInfo file;
    if (!ResolveCompactedEventRecordFile(file_name, &file, error_message)) {
        return false;
    }
    std::error_code ec;
    std::filesystem::remove(file.path, ec);
    if (ec) {
        if (error_message != nullptr) {
            *error_message = ec.message();
        }
        return false;
    }
    if (result != nullptr) {
        *result = file;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

bool CleanupCompactedEventRecordFiles(std::size_t keep_newest,
                                      EventRecordCompactedFileCleanupResult* result,
                                      std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    *result = EventRecordCompactedFileCleanupResult{};
    result->storage = GetEventStorageSnapshot();
    EventRecordCompactedFileListResult list;
    if (!ListCompactedEventRecordFiles(&list, error_message)) {
        return false;
    }
    result->storage = list.storage;
    result->kept_count =
        static_cast<std::uint64_t>(std::min<std::size_t>(keep_newest, list.files.size()));
    for (std::size_t index = keep_newest; index < list.files.size(); ++index) {
        EventRecordCompactedFileInfo deleted;
        if (!DeleteCompactedEventRecordFile(list.files[index].file_name, &deleted, error_message)) {
            return false;
        }
        ++result->deleted_count;
        result->deleted_bytes += deleted.size_bytes;
    }
    if (error_message != nullptr) {
        error_message->clear();
    }
    return true;
}

void StopEventStorage() {
    Dispatcher().Stop();
}

void SetEventRecordingBridge(std::shared_ptr<EventRecordingBridge> bridge) {
    std::lock_guard lock(g_event_recording_bridge_mu);
    g_event_recording_bridge = std::move(bridge);
}
void SetEventObservationObserver(EventObservationObserver observer) {
    std::lock_guard lock(g_event_observation_mu);
    g_event_observation_observer = std::move(observer);
}

}  // namespace analysis
