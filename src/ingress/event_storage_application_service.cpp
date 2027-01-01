// 파일 요약: dependency-free EventRecord 저장소 DTO와 canonical analysis 계약을 상호 투영한다.
#include "ingress/event_storage_application_service.h"
#include "recording_evidence_application_mapping.h"

#include <charconv>
#include <utility>

#include "analysis/event_storage.h"

#include "domain/strict_json.h"
#include <cstdio>
#include <filesystem>
#include <fcntl.h>
#include <sys/stat.h>
#include <unistd.h>

namespace ingress {
namespace {

analysis::EventRecordQueryOptions ToCanonical(const EventStorageApplicationQueryOptions& input) {
    analysis::EventRecordQueryOptions output;
    output.event_id = input.event_id;
    output.event_type = input.event_type;
    output.stream_id = input.stream_id;
    output.channel_id = input.channel_id;
    output.has_track_id = input.has_track_id;
    output.track_id = input.track_id;
    output.status = input.status;
    output.zone_id = input.zone_id;
    output.line_id = input.line_id;
    output.scenario_name = input.scenario_name;
    output.scenario_phase = input.scenario_phase;
    output.evidence = input.evidence;
    output.has_start_time_ms = input.has_start_time_ms;
    output.start_time_ms = input.start_time_ms;
    output.has_end_time_ms = input.has_end_time_ms;
    output.end_time_ms = input.end_time_ms;
    output.offset = input.offset;
    output.limit = input.limit;
    output.include_archives = input.include_archives;
    output.exact_update_time_ms = input.exact_update_time_ms;
    return output;
}

// 기존 조회 전용 저장소에는 최신순을 요청할 수 없다. 기본 순서로 대체하지 않는다.
template <typename Options>
auto EnableNewestRead(Options& query, const std::vector<std::int64_t>& bounds, int)
    -> decltype(query.newest_first = true, query.hour_bounds_ms = bounds, bool()) {
    query.hour_bounds_ms = bounds;
    query.newest_first = true;
    return true;
}

template <typename Options>
bool EnableNewestRead(Options&, const std::vector<std::int64_t>&, long) {
    return false;
}

EventStorageApplicationSnapshot FromCanonical(const analysis::EventStorageSnapshot& input) {
    EventStorageApplicationSnapshot output;
    output.enabled = input.enabled;
    output.path = input.path;
    output.active_path = input.active_path;
    output.active_file_size_bytes = input.active_file_size_bytes;
    output.archived_file_count = input.archived_file_count;
    output.total_archive_bytes = input.total_archive_bytes;
    output.queue_size = input.queue_size;
    output.max_queue_size = input.max_queue_size;
    output.enqueued_count = input.enqueued_count;
    output.stored_count = input.stored_count;
    output.failed_count = input.failed_count;
    output.write_failed_count = input.write_failed_count;
    output.dropped_count = input.dropped_count;
    output.skipped_corrupt_lines = input.skipped_corrupt_lines;
    output.partial_line_count = input.partial_line_count;
    output.last_recovery_time_ms = input.last_recovery_time_ms;
    output.last_recovery_status = input.last_recovery_status;
    output.rotated_count = input.rotated_count;
    output.rotation_failed_count = input.rotation_failed_count;
    output.retention_deleted_count = input.retention_deleted_count;
    output.retention_deleted_bytes = input.retention_deleted_bytes;
    output.retention_failed_count = input.retention_failed_count;
    output.snapshot_hook_enabled = input.snapshot_hook_enabled;
    output.clip_hook_enabled = input.clip_hook_enabled;
    output.snapshot_dir = input.snapshot_dir;
    output.clip_dir = input.clip_dir;
    output.pre_event_ms = input.pre_event_ms;
    output.post_event_ms = input.post_event_ms;
    output.clip_buffer_ms = input.clip_buffer_ms;
    output.snapshot_hook_failed_count = input.snapshot_hook_failed_count;
    output.clip_hook_failed_count = input.clip_hook_failed_count;
    output.last_snapshot_error = input.last_snapshot_error;
    output.last_clip_error = input.last_clip_error;
    output.last_error = input.last_error;
    return output;
}

EventStorageApplicationCompactedFileInfo FromCanonical(
    const analysis::EventRecordCompactedFileInfo& input) {
    EventStorageApplicationCompactedFileInfo output;
    output.file_name = input.file_name;
    output.path = input.path;
    output.size_bytes = input.size_bytes;
    output.modified_time_ms = input.modified_time_ms;
    return output;
}

}  // namespace

// 기록의 직접 증거 필드와 명시적으로 허용된 VLM 참조만 읽는다.
// 문자열과 객체의 형태, 사건 소유권 및 이용 가능 여부를 같은 문서에서 확인한다.
std::string ReadEventEvidenceReferenceForApplication(const std::string& object_json, const std::string& key) {
    StrictJsonObjectDocument root;
    if (!ParseStrictJsonObjectDocumentWithoutKeyIndex(object_json, &root, nullptr)) return {};
    auto child = [](const StrictJsonMember* item, StrictJsonObjectDocument* out) {
        return item && item->type == StrictJsonType::Object &&
            ParseStrictJsonObjectDocumentWithoutKeyIndex(item->raw, out, nullptr);
    };
    const auto owner = StrictJsonStringField(root, "eventId");
    auto same_event = [&](const StrictJsonObjectDocument& object) {
        return !object.Find("eventId") ||
               (owner && !owner->empty() && StrictJsonStringField(object, "eventId") == owner);
    };
    auto available = [&](const StrictJsonObjectDocument& object) {
        return same_event(object) &&
               (!object.Find("available") || StrictJsonBoolField(object, "available").value_or(false));
    };
    const auto* member = root.Find(key);
    StrictJsonObjectDocument metadata, refs, temporal;
    if (!member || (member->type == StrictJsonType::String && member->string_value.empty())) {
        const auto* group = root.Find("vlmEvidenceRefs");
        if (!group && child(root.Find("metadata"), &metadata) && same_event(metadata))
            group = metadata.Find("vlmEvidenceRefs");
        if (!child(group, &refs) || !available(refs)) return {};
        member = refs.Find(key);
        if (!member && key == "snapshotPath") member = refs.Find("eventFrame");
        if (!member && key == "clipPath") member = refs.Find("temporalContext");
        if (!member && key == "frameBundleManifest" &&
            child(refs.Find("temporalContext"), &temporal) && available(temporal)) {
            member = temporal.Find(key);
        }
    }
    if (!member) return {};
    std::string path;
    if (member->type == StrictJsonType::String) {
        path = member->string_value;
    } else if (member->type == StrictJsonType::Object) {
        StrictJsonObjectDocument nested;
        if (!child(member, &nested) || !available(nested)) return {};
        path = StrictJsonStringField(nested, "path").value_or("");
    }
    if (path.find('\0') != std::string::npos) return {};
    return path;
}

void DispatchEventRecordsForApplication(const EventStorageApplicationDispatchRequest& request) {
    analysis::AnalysisResult result;
    result.source_key = request.source.source_key;
    result.profile_key = request.source.profile_key;
    result.context.source_kind = request.source.source_kind;
    result.context.route = request.source.route;
    result.context.client_id = request.source.client_id;
    result.context.event_time_basis = request.source.time_basis;
    result.context.event_anchor_utc_ms = request.source.time_anchor_utc_ms;
    result.context.event_anchor_pts_ms = request.source.time_anchor_pts_ms;
    result.context.event_stream_epoch_id = request.source.stream_epoch_id;
    result.pts = request.source.pts;
    result.frame_id = request.source.frame_id;
    RestoreRecordingEvidence(request.source.recording_evidence, result);

    std::vector<analysis::AnalysisEvent> events;
    events.reserve(request.events.size());
    for (const auto& input : request.events) {
        analysis::AnalysisEvent event;
        event.event_id = input.event_id;
        event.rule_id = input.rule_id;
        event.event_type = input.event_type;
        event.track_id = input.track_id;
        event.class_id = input.class_id;
        event.label = input.label;
        event.score = input.score;
        event.box.x = input.box.x;
        event.box.y = input.box.y;
        event.box.width = input.box.width;
        event.box.height = input.box.height;
        event.highlight_color = input.highlight_color;
        event.highlight_duration_ms = input.highlight_duration_ms;
        event.highlight_enabled = input.highlight_enabled;
        event.post_enabled = input.post_enabled;
        event.post_url = input.post_url;
        event.status = input.status;
        event.start_time_ms = input.start_time_ms;
        event.update_time_ms = input.update_time_ms;
        event.end_time_ms = input.end_time_ms;
        event.zone_id = input.zone_id;
        event.line_id = input.line_id;
        event.scenario_name = input.scenario_name;
        event.scenario_phase = input.scenario_phase;
        event.metadata_json = input.metadata_json;
        events.push_back(std::move(event));
    }
    analysis::DispatchEventRecords(result, events);
}

EventStorageApplicationSnapshot ObserveEventStorageForApplication() {
    return FromCanonical(analysis::GetEventStorageSnapshot());
}

bool QueryEventRecordsForApplication(const EventStorageApplicationQueryOptions& options,
                                     EventStorageApplicationQueryResult* result,
                                     std::string* error_message,
                                     EventReadOrder order,
                                     const std::vector<std::int64_t>& hour_bounds_ms) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    analysis::EventRecordQueryResult canonical;
    bool succeeded = false;
    if (order == EventReadOrder::Newest) {
        auto query = ToCanonical(options);
        if (EnableNewestRead(query, hour_bounds_ms, 0)) {
            succeeded = analysis::QueryEventRecords(query, &canonical, error_message);
        } else if (error_message) {
            *error_message = "newest event order unavailable";
        }
    } else {
        succeeded = analysis::QueryEventRecords(ToCanonical(options), &canonical, error_message);
    }
    result->storage = FromCanonical(canonical.storage);
    result->file_exists = canonical.file_exists;
    result->records_json = std::move(canonical.records_json);
    result->offset = canonical.offset;
    result->limit = canonical.limit;
    result->next_offset = canonical.next_offset;
    result->has_more = canonical.has_more;
    result->truncated = canonical.truncated;
    result->skipped_corrupt_lines = canonical.skipped_corrupt_lines;
    result->partial_line_count = canonical.partial_line_count;
    result->archive_files_scanned = canonical.archive_files_scanned;
    result->archive_records_scanned = canonical.archive_records_scanned;
    result->matched_records = canonical.matched_records;
    return succeeded;
}

bool ReadEventSearchFactsForApplication(const std::string& channel,
    std::vector<EventSearchApplicationFact>* output, std::string* error) {
    if (!output || channel.empty()) {if(error)*error="search-invalid-event-query";return false;}
    analysis::EventRecordQueryOptions options;
    options.channel_id=channel;options.include_archives=true;options.limit=10000;options.search_facts_only=true;
    analysis::EventRecordQueryResult result;
    if (!analysis::QueryEventRecords(options,&result,error))return false;
    if(result.has_more||result.truncated||result.skipped_corrupt_lines||result.partial_line_count) {
        if(error)*error="search-event-evidence-incomplete";return false;
    }
    std::vector<EventSearchApplicationFact> next;next.reserve(result.search_facts.size());
    for(auto& fact:result.search_facts)next.push_back({std::move(fact.event_id),std::move(fact.channel_id),
        std::move(fact.event_type),std::move(fact.scenario_name),std::move(fact.stream_epoch_id),fact.track_id});
    *output=std::move(next);if(error)error->clear();return true;
}

bool CompactEventRecordsForApplication(const EventStorageApplicationQueryOptions& options,
                                       EventStorageApplicationCompactionResult* result,
                                       std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    analysis::EventRecordCompactionResult canonical;
    const bool succeeded =
        analysis::CompactEventRecords(ToCanonical(options), &canonical, error_message);
    result->storage = FromCanonical(canonical.storage);
    result->active_file_exists = canonical.active_file_exists;
    result->compacted_path = canonical.compacted_path;
    result->active_records_scanned = canonical.active_records_scanned;
    result->archive_files_scanned = canonical.archive_files_scanned;
    result->archive_records_scanned = canonical.archive_records_scanned;
    result->retained_records = canonical.retained_records;
    result->skipped_corrupt_lines = canonical.skipped_corrupt_lines;
    result->partial_line_count = canonical.partial_line_count;
    return succeeded;
}

bool ListCompactedEventRecordFilesForApplication(
    EventStorageApplicationCompactedFileListResult* result,
    std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    analysis::EventRecordCompactedFileListResult canonical;
    const bool succeeded =
        analysis::ListCompactedEventRecordFiles(&canonical, error_message);
    result->storage = FromCanonical(canonical.storage);
    result->files.clear();
    result->files.reserve(canonical.files.size());
    for (const auto& file : canonical.files) {
        result->files.push_back(FromCanonical(file));
    }
    return succeeded;
}

bool ResolveCompactedEventRecordFileForApplication(
    const std::string& file_name,
    EventStorageApplicationCompactedFileInfo* result,
    std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    analysis::EventRecordCompactedFileInfo canonical;
    if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) {
        return false;
    }
    *result = FromCanonical(canonical);
    return true;
}

bool DeleteCompactedEventRecordFileForApplication(
    const std::string& file_name,
    EventStorageApplicationCompactedFileInfo* result,
    std::string* error_message) {
    analysis::EventRecordCompactedFileInfo canonical;
    if (!analysis::DeleteCompactedEventRecordFile(
            file_name, result != nullptr ? &canonical : nullptr, error_message)) {
        return false;
    }
    if (result != nullptr) {
        *result = FromCanonical(canonical);
    }
    return true;
}

bool CleanupCompactedEventRecordFilesForApplication(
    std::size_t keep_newest,
    EventStorageApplicationCompactedFileCleanupResult* result,
    std::string* error_message) {
    if (result == nullptr) {
        if (error_message != nullptr) {
            *error_message = "result is required";
        }
        return false;
    }
    analysis::EventRecordCompactedFileCleanupResult canonical;
    const bool succeeded =
        analysis::CleanupCompactedEventRecordFiles(keep_newest, &canonical, error_message);
    result->storage = FromCanonical(canonical.storage);
    result->deleted_count = canonical.deleted_count;
    result->deleted_bytes = canonical.deleted_bytes;
    result->kept_count = canonical.kept_count;
    return succeeded;
}

StoredAlertRetryFields ReadStoredAlertRetry(const std::string& json) {
    StrictJsonObjectDocument row, policy;
    if (!ParseStrictJsonObjectDocument(json, &row, nullptr)) return {};
    if (const auto nested = StrictJsonObjectField(row, "retryPolicy")) {
        if (!ParseStrictJsonObjectDocument(*nested, &policy, nullptr)) return {};
    }
    // 각 필드에서 현재 형식을 우선한다. 다른 객체, 문자열, 소수의 일부를 정수로 읽지 않는다.
    const auto integer = [&](const char* current, const char* legacy) -> std::optional<std::int64_t> {
        const auto* field = policy.Find(current);
        if (!field) field = row.Find(legacy);
        if (!field || field->type != StrictJsonType::Number) return std::nullopt;
        std::int64_t value{};
        const char* begin = field->raw.data();
        const char* end = begin + field->raw.size();
        const auto parsed = std::from_chars(begin, end, value);
        if (parsed.ec != std::errc{} || parsed.ptr != end) return std::nullopt;
        return value;
    };
    return {integer("maxAttempts", "retryMax"), integer("backoffMs", "retryBackoffMs")};
}

namespace {
bool EventMediaNumber(const StrictJsonObjectDocument& doc, const char* key, const std::string& value) {
    const auto* member = doc.Find(key);
    return member && member->type == StrictJsonType::Number && member->raw == value;
}

// 저장기가 같은 이름을 갱신하므로 열린 파일의 크기와 수정 시각이 읽는 동안 유지되어야 한다.
struct EventMediaFile {
    std::string bytes;
    std::uint64_t size{};
    timespec modified{};
};

timespec EventMediaModified(const struct stat& info) {
#ifdef __APPLE__
    return info.st_mtimespec;
#else
    return info.st_mtim;
#endif
}

bool ReadEventMediaFile(const std::filesystem::path& root, const std::filesystem::path& relative,
                        std::size_t limit, EventMediaFile& file, bool signature_only = false) {
    int fd = ::open(root.c_str(), O_RDONLY | O_DIRECTORY | O_CLOEXEC);
    if (fd < 0) return false;
    for (const auto& component : relative) {
        const int next = ::openat(fd, component.c_str(), O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK);
        ::close(fd);
        if (next < 0) return false;
        fd = next;
    }
    std::unique_ptr<FILE, decltype(&std::fclose)> input(::fdopen(fd, "rb"), &std::fclose);
    if (!input) {
        ::close(fd);
        return false;
    }
    struct stat before{}, after{};
    if (::fstat(fd, &before) || !S_ISREG(before.st_mode) || before.st_nlink != 1 ||
        before.st_size <= 0 || static_cast<std::uint64_t>(before.st_size) > limit) return false;
    file.size = static_cast<std::uint64_t>(before.st_size);
    file.bytes.resize(signature_only ? std::min<std::size_t>(4, file.size) : file.size);
    if (std::fread(file.bytes.data(), 1, file.bytes.size(), input.get()) != file.bytes.size() ||
        ::fstat(fd, &after) || after.st_nlink != 1 || before.st_size != after.st_size) return false;
    file.modified = EventMediaModified(before);
    const auto current = EventMediaModified(after);
    return file.modified.tv_sec == current.tv_sec && file.modified.tv_nsec == current.tv_nsec;
}

}  // namespace

bool StoredEventMatches(const std::string& json, const std::string& event,
                        const std::string& channel, const std::string& update) {
    StrictJsonObjectDocument record;
    return ParseStrictJsonObjectDocument(json,&record,nullptr) &&
           StrictJsonStringField(record,"eventId")==event &&
           StrictJsonStringField(record,"channelId")==channel &&
           EventMediaNumber(record,"updateTime",update);
}

// 시각 필드는 정수 전체가 유효할 때만 받아들인다.
static std::optional<std::int64_t> ClipInteger(const StrictJsonObjectDocument& doc, const char* key) {
    const auto* field = doc.Find(key);
    if (!field || field->type != StrictJsonType::Number) return std::nullopt;
    std::int64_t value{};
    const auto* end = field->raw.data() + field->raw.size();
    const auto parsed = std::from_chars(field->raw.data(), end, value);
    if (parsed.ec != std::errc{} || parsed.ptr != end) return std::nullopt;
    return value;
}

std::optional<StoredClipTimeline> ReadStoredClipTimeline(
    const std::string& root, const std::string& path, const std::string& event_id,
    const std::string& channel, std::optional<std::int64_t> update, bool include_files) {
    namespace fs = std::filesystem;
    if (root.empty() || path.empty() || event_id.empty() || path.find(char(0)) != std::string::npos)
        return std::nullopt;
    std::error_code ec;
    const auto base = fs::absolute(root, ec).lexically_normal();
    if (ec) return std::nullopt;
    const auto relative = fs::absolute(path, ec).lexically_normal().lexically_relative(base);
    const auto dir = relative.parent_path();
    if (ec || dir.has_parent_path() || dir.extension() != ".clip" || relative.filename() != "manifest.json")
        return std::nullopt;
    EventMediaFile hook_file, encoded_file;
    StrictJsonObjectDocument hook, encoded, clip, mapping, output;
    if (!ReadEventMediaFile(base, relative, 4U << 20, hook_file) ||
        !ParseStrictJsonObjectDocument(hook_file.bytes, &hook, nullptr) ||
        StrictJsonStringField(hook, "schema") != "media-server.va.event-clip-hook.v1" ||
        StrictJsonStringField(hook, "eventId") != event_id ||
        StrictJsonStringField(hook, "captureStatus") != "recorded" ||
        StrictJsonBoolField(hook, "recorded") != true ||
        (!channel.empty() && StrictJsonStringField(hook, "channelId") != channel) ||
        (update && ClipInteger(hook, "timestampMs") != update)) return std::nullopt;
    if (!ReadEventMediaFile(base, dir / "encoded" / "encoded-manifest.json", 4U << 20, encoded_file) ||
        !ParseStrictJsonObjectDocument(encoded_file.bytes, &encoded, nullptr) ||
        StrictJsonStringField(encoded, "schema") != "media-server.encoded-event-clip-contract.v1" ||
        StrictJsonStringField(encoded, "status") != "completed" ||
        StrictJsonStringField(encoded, "eventId") != event_id ||
        StrictJsonStringField(encoded, "channelId") != StrictJsonStringField(hook, "channelId") ||
        StrictJsonStringField(encoded, "streamId") != StrictJsonStringField(hook, "streamId"))
        return std::nullopt;
    const auto clip_json = StrictJsonObjectField(encoded, "clip");
    const auto mapping_json = StrictJsonObjectField(encoded, "ptsMapping");
    if (!clip_json || !mapping_json || !ParseStrictJsonObjectDocument(*clip_json, &clip, nullptr))
        return std::nullopt;
    const auto output_json = StrictJsonObjectField(encoded, "output");
    if (!output_json || !ParseStrictJsonObjectDocument(*output_json, &output, nullptr)) return std::nullopt;
    const auto count = ClipInteger(clip, "frameCount").value_or(0);
    const auto duration = ClipInteger(clip, "durationMs").value_or(0);
    if (count < 1 || count > 120 || duration <= 0) return std::nullopt;
    // 서로 다른 사건 또는 파일을 가리키는 두 매니페스트를 합쳐 이동 위치를 만들지 않는다.
    StrictJsonObjectDocument asset;
    const auto asset_json = StrictJsonObjectField(hook, "encodedClip");
    if (!asset_json || !ParseStrictJsonObjectDocument(*asset_json, &asset, nullptr) ||
        StrictJsonStringField(asset, "status") != "completed" ||
        StrictJsonStringField(asset, "contentType") != "video/webm" ||
        ClipInteger(asset, "frameCount") != count || ClipInteger(asset, "byteSize").value_or(0) <= 0 ||
        ClipInteger(asset, "byteSize") != ClipInteger(clip, "byteSize")) return std::nullopt;
    const auto matches = [&](const char* field, const char* key, const char* name) {
        const auto value = StrictJsonStringField(asset, field);
        return value && !value->empty() && value->find(char(0)) == std::string::npos &&
               value == StrictJsonStringField(clip, key) &&
               fs::absolute(*value, ec).lexically_normal() == base / dir / "encoded" / name && !ec;
    };
    if (!matches("manifestPath", "manifestStorageKey", "encoded-manifest.json") ||
        !matches("mediaPath", "storageKey", "event-clip.webm")) return std::nullopt;
    const auto epoch = StrictJsonStringField(encoded, "streamEpochId");
    const auto window_json = StrictJsonObjectField(encoded, "captureWindow");
    StrictJsonObjectDocument window;
    if (!epoch || epoch->empty() || !window_json ||
        !ParseStrictJsonObjectDocument(*window_json, &window, nullptr)) return std::nullopt;
    const auto start = ClipInteger(window, "startMs");
    const auto event = ClipInteger(window, "eventMs");
    const auto end = ClipInteger(window, "endMs");
    if (!start || !event || !end || *start < 0 || *event < *start || *event > *end ||
        event != ClipInteger(hook, "timestampMs")) return std::nullopt;
    StoredClipTimeline result;
    std::optional<std::size_t> event_index;
    std::size_t closest = 0;
    const auto distance = [&](std::int64_t pts) { return pts > *event ? pts - *event : *event - pts; };
    const auto collect = [&](const StrictJsonObjectDocument& frame) {
        StrictJsonObjectDocument ref;
        const auto raw = StrictJsonObjectField(frame, "frameRef");
        if (!raw || !ParseStrictJsonObjectDocument(*raw, &ref, nullptr)) return false;
        const auto source = ClipInteger(ref, "ptsMs");
        const auto media = ClipInteger(frame, "clipPtsMs");
        if (!source || !media || *source < *start || *source > *end || result.frames.size() >= 120 ||
            StrictJsonStringField(ref, "streamEpochId") != epoch) return false;
        if (!result.frames.empty() && *source < result.frames.back().first) return false;
        if (!result.frames.empty() && distance(*source) < distance(result.frames[closest].first))
            closest = result.frames.size();
        const auto phase = StrictJsonStringField(frame, "phase");
        if (phase == "event") {
            if (event_index) return false;
            event_index = result.frames.size();
        } else if (phase != (event_index ? "post" : "pre")) return false;
        result.frames.emplace_back(*source, *media);
        return true;
    };
    if (!ParseStrictJsonObjectDocumentObjectArray(*mapping_json, "frames", &mapping, collect, nullptr) ||
        !event_index || *event_index != closest || result.frames.size() != static_cast<std::size_t>(count) ||
        ClipInteger(mapping, "timescale") != 1000 ||
        ClipInteger(mapping, "eventSourcePtsMs") != ClipInteger(hook, "timestampMs") ||
        ClipInteger(mapping, "eventClipPtsMs") != result.frames[*event_index].second) return std::nullopt;
    const bool legacy = !mapping.Find("clock") && !mapping.Find("fps");
    // 이전 writer도 output에 실제 fps를 기록했다. 잘린 간격은 원본 검증에만 사용한다.
    const auto fps = ClipInteger(output, "fps").value_or(0);
    if (fps < 1 || fps > 30 || ClipInteger(output, "durationMs") != duration ||
        !ClipInteger(hook, "timestampMs") || !StrictJsonStringField(hook, "channelId") ||
        !StrictJsonStringField(hook, "streamId")) return std::nullopt;
    if (!legacy && (StrictJsonStringField(mapping, "clock") != "webm-millisecond-rounded" ||
                    ClipInteger(mapping, "fps") != fps)) return std::nullopt;
    for (std::int64_t i = 0; i < count; ++i) {
        auto& stamp = result.frames[i].second;
        const auto actual = (i * (1000000000LL / fps) + 500000) / 1000000;
        if (stamp != (legacy ? i * (1000 / fps) : actual)) return std::nullopt;
        stamp = actual;
    }
    result.event_ms = result.frames[*event_index].second;
    // 목록 조회는 헤더만 읽는다. 내보내기는 같은 파일 기술자에서 검증한 바이트를 쓴다.
    EventMediaFile media;
    if (!ReadEventMediaFile(base, dir / "encoded/event-clip.webm", 64U << 20, media, !include_files) ||
        media.size != static_cast<std::uint64_t>(*ClipInteger(asset, "byteSize")) ||
        media.bytes.compare(0, 4, "\x1a\x45\xdf\xa3") != 0 ||
        media.modified.tv_sec > hook_file.modified.tv_sec ||
        (media.modified.tv_sec == hook_file.modified.tv_sec &&
         media.modified.tv_nsec > hook_file.modified.tv_nsec)) return std::nullopt;
    if (include_files) {
        result.hook_manifest = std::move(hook_file.bytes);
        result.encoded_manifest = std::move(encoded_file.bytes);
        result.media = std::move(media.bytes);
    }
    return result;
}

bool ReadStoredEventMedia(const std::string& root, const std::string& json,
                          const std::string& update, bool clip, std::string& bytes) {
    namespace fs = std::filesystem;
    bytes.clear();
    StrictJsonObjectDocument record;
    if (!ParseStrictJsonObjectDocument(json,&record,nullptr)) return false;
    const auto stored = StrictJsonStringField(record, clip ? "clipPath" : "snapshotPath");
    if (root.empty() || !stored || stored->empty() || stored->find('\0') != std::string::npos) return false;
    std::error_code ec;
    const auto base = fs::absolute(root, ec).lexically_normal();
    if (ec) return false;
    const auto relative = fs::absolute(*stored, ec).lexically_normal().lexically_relative(base);
    if (ec || relative.empty() || *relative.begin() == "..") return false;
    if (clip ? (relative.filename() != "manifest.json" || relative.parent_path().extension() != ".clip" ||
                relative.parent_path().has_parent_path())
             : (relative.has_parent_path() || relative.extension() != ".jpg" || relative.stem().extension() != ".snapshot"))
        return false;
    auto manifest_path = relative;
    if (!clip) manifest_path.replace_extension(".json");
    const auto media_path = clip ? relative.parent_path() / "encoded" / "event-clip.webm" : relative;
    EventMediaFile manifest, media;
    StrictJsonObjectDocument hook, encoded;
    const char* schema = clip ? "media-server.va.event-clip-hook.v1" : "media-server.va.event-snapshot-hook.v1";
    if (!ReadEventMediaFile(base, manifest_path, 2 * 1024 * 1024, manifest) ||
        !ParseStrictJsonObjectDocument(manifest.bytes, &hook, nullptr) ||
        StrictJsonStringField(hook, "schema") != schema ||
        StrictJsonBoolField(hook, "recorded") != true ||
        StrictJsonStringField(hook, "captureStatus") != "recorded" ||
        !EventMediaNumber(hook, "timestampMs", update)) return false;
    for (const auto* key : {"eventId", "channelId", "streamId"}) {
        const auto id = StrictJsonStringField(record, key);
        if (!id || StrictJsonStringField(hook, key) != id) return false;
    }
    if (clip) {
        const auto object = StrictJsonObjectField(hook, "encodedClip");
        if (!object || !ParseStrictJsonObjectDocument(*object, &encoded, nullptr) ||
            StrictJsonStringField(encoded, "schema") != "media-server.encoded-event-clip-contract.v1" ||
            StrictJsonStringField(encoded, "status") != "completed") return false;
    }
    const auto& asset = clip ? encoded : hook;
    const auto path = StrictJsonStringField(asset, "mediaPath");
    const char* type = clip ? "video/webm" : "image/jpeg";
    if (!path || fs::absolute(*path, ec).lexically_normal() != base / media_path || ec ||
        StrictJsonStringField(asset, "contentType") != type ||
        !ReadEventMediaFile(base, media_path, (clip ? 64U : 16U) * 1024 * 1024, media) ||
        !EventMediaNumber(asset, "byteSize", std::to_string(media.bytes.size()))) return false;
    // 저장기는 미디어를 먼저 쓰고 마지막에 manifest를 쓴다. 다음 갱신이 시작된 쌍은 보류한다.
    if (media.modified.tv_sec > manifest.modified.tv_sec ||
        (media.modified.tv_sec == manifest.modified.tv_sec && media.modified.tv_nsec > manifest.modified.tv_nsec))
        return false;
    const std::string signature = clip ? "\x1a\x45\xdf\xa3" : "\xff\xd8\xff";
    if (media.bytes.compare(0, signature.size(), signature) != 0) return false;
    bytes = std::move(media.bytes);
    return true;
}

}  // namespace ingress
