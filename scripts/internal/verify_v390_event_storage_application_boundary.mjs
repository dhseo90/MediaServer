#!/usr/bin/env node
// 파일 용도: REVIEW4-64 Slice 28 Event Storage의 dependency-free application 경계를 검증한다.
import {assertCurrentSourceGraph, assertBoundaryOwners} from "./structure_dependency_policy_lib.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const args = process.argv.slice(2);
if (hasHelpFlag(args)) printUsageAndExit(`V390 Event Storage application boundary verification

Usage:
  ./server.sh verify-v390-event-storage-application-boundary
  node scripts/internal/verify_v390_event_storage_application_boundary.mjs --application-only
  node scripts/internal/verify_v390_event_storage_application_boundary.mjs --composition-self-test
`);
assertKnownOptions(args, ["h", "help", "application-only", "composition-self-test"]);
const compositionSelfTest = args.includes("--composition-self-test");
const applicationOnly = args.includes("--application-only") || compositionSelfTest;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const headerPath = "include/ingress/event_storage_application_service.h";
const sourcePath = "src/ingress/event_storage_application_service.cpp";
const incidentsPath = "src/ingress/webrtc_http_server_ops_incidents.cpp";
const runtimePath = "src/ingress/webrtc_http_server_runtime.cpp";
const detailPath = "src/ingress/webrtc_http_server_detail.h";
const canonicalStoragePath = "src/analysis/event_storage.cpp";
const eventClipDeriverPath = "src/recording/event_clip_deriver.cpp";
const transportPaths = [
  "include/ingress/http_auth.h", "include/ingress/webrtc_http_runtime_config.h",
  "src/ingress/http_auth.cpp", "include/ingress/webrtc_http_server.h",
  "src/ingress/webrtc_http_server.cpp", "src/ingress/webrtc_http_server_ops_foundation.cpp",
  "src/ingress/webrtc_http_server_ops_workflows.cpp", incidentsPath, runtimePath, detailPath,
  "include/ingress/webrtc_http_analysis_rule_declarations.h",
];
const checks = [];
function assert(value, message) { if (!value) throw new Error(message); }
function check(name, fn) {
  if (compositionSelfTest && !name.startsWith("D3B-16 ")) return;
  try { fn(); checks.push({name,status:"PASS"}); } catch (error) { checks.push({name,status:"FAIL",detail:error.message}); }
}
function exactCount(text, pattern) { return (text.match(pattern) || []).length; }
function compact(text) { return text.replace(/\/\/[^\n]*/g, "").replace(/\s+/g, " ").trim(); }
function escapeRegex(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function exactFragment(text, fragment, label) {
  assert(exactCount(compact(text), new RegExp(escapeRegex(fragment), "g")) === 1,
    `${label} exact fragment drift: ${fragment}`);
}
function body(text, kind, name) {
  const marker = kind === "struct" ? new RegExp(`struct\\s+${name}\\s*\\{`) : new RegExp(`\\b${name}\\s*\\([^)]*\\)\\s*\\{`, "s");
  const match = marker.exec(text); assert(match, `${kind} body missing: ${name}`);
  const open = text.indexOf("{", match.index); let depth = 0;
  for (let i = open; i < text.length; ++i) {
    if (text[i] === "{") ++depth;
    if (text[i] === "}" && --depth === 0) return text.slice(open + 1, i);
  }
  throw new Error(`unterminated ${kind}: ${name}`);
}
function ordered(text, tokens) {
  let cursor = 0;
  for (const token of tokens) { const next = text.indexOf(token, cursor); if (next < 0) return false; cursor = next + token.length; }
  return true;
}
function replaceExact(text, before, after, label) {
  assert(exactCount(text, new RegExp(escapeRegex(before), "g")) === 1, `${label} mutation anchor drift: ${before}`);
  return text.replace(before, after);
}
function assertRejected(label, fn) { let rejected = false; try { fn(); } catch { rejected = true; } assert(rejected, `${label} mutation produced false PASS`); }

const dtoManifests = {
  EventStorageApplicationBox: ["float x{0.0F};", "float y{0.0F};", "float width{0.0F};", "float height{0.0F};"],
  EventStorageApplicationDispatchSource: ["std::string source_key;", "std::string profile_key;", "std::string source_kind{\"*\"};", "std::string route{\"*\"};", "std::string client_id;", "std::int64_t pts{0};", "std::string time_basis;", "std::int64_t time_anchor_utc_ms{0};", "std::int64_t time_anchor_pts_ms{0};", "std::string stream_epoch_id;", "std::uint64_t frame_id{0};", "std::shared_ptr<const RecordingEvidenceCarrier> recording_evidence;"],
  EventStorageApplicationDispatchEvent: ["std::string event_id;", "std::string rule_id;", "std::string event_type;", "std::uint64_t track_id{0};", "int class_id{-1};", "std::string label;", "float score{0.0F};", "EventStorageApplicationBox box;", "std::string highlight_color{\"#ff0000\"};", "int highlight_duration_ms{1200};", "bool highlight_enabled{true};", "bool post_enabled{false};", "std::string post_url;", "std::string status;", "std::int64_t start_time_ms{0};", "std::int64_t update_time_ms{0};", "std::int64_t end_time_ms{0};", "std::string zone_id;", "std::string line_id;", "std::string scenario_name;", "std::string scenario_phase;", "std::string metadata_json;"],
  EventStorageApplicationDispatchRequest: ["EventStorageApplicationDispatchSource source;", "std::vector<EventStorageApplicationDispatchEvent> events;"],
  EventStorageApplicationSnapshot: ["bool enabled{false};", "std::string path;", "std::string active_path;", "std::uint64_t active_file_size_bytes{0};", "std::uint64_t archived_file_count{0};", "std::uint64_t total_archive_bytes{0};", "std::size_t queue_size{0};", "std::size_t max_queue_size{0};", "std::uint64_t enqueued_count{0};", "std::uint64_t stored_count{0};", "std::uint64_t failed_count{0};", "std::uint64_t write_failed_count{0};", "std::uint64_t dropped_count{0};", "std::uint64_t skipped_corrupt_lines{0};", "std::uint64_t partial_line_count{0};", "std::uint64_t last_recovery_time_ms{0};", "std::string last_recovery_status{\"not-run\"};", "std::uint64_t rotated_count{0};", "std::uint64_t rotation_failed_count{0};", "std::uint64_t retention_deleted_count{0};", "std::uint64_t retention_deleted_bytes{0};", "std::uint64_t retention_failed_count{0};", "bool snapshot_hook_enabled{false};", "bool clip_hook_enabled{false};", "std::string snapshot_dir;", "std::string clip_dir;", "int pre_event_ms{0};", "int post_event_ms{0};", "int clip_buffer_ms{0};", "std::uint64_t snapshot_hook_failed_count{0};", "std::uint64_t clip_hook_failed_count{0};", "std::string last_snapshot_error;", "std::string last_clip_error;", "std::string last_error;"],
  EventStorageApplicationQueryOptions: ["std::string event_id;", "std::string event_type;", "std::string stream_id;", "std::string channel_id;", "bool has_track_id{false};", "std::uint64_t track_id{0};", "std::string status;", "std::string zone_id;", "std::string line_id;", "std::string scenario_name;", "std::string scenario_phase;", "std::string evidence;", "bool has_start_time_ms{false};", "std::int64_t start_time_ms{0};", "bool has_end_time_ms{false};", "std::int64_t end_time_ms{0};", "std::size_t offset{0};", "std::size_t limit{100};", "bool include_archives{false};", "std::optional<std::int64_t> exact_update_time_ms;"],
  EventStorageApplicationQueryResult: ["EventStorageApplicationSnapshot storage;", "bool file_exists{false};", "std::vector<std::string> records_json;", "std::size_t offset{0};", "std::size_t limit{100};", "std::size_t next_offset{0};", "bool has_more{false};", "bool truncated{false};", "std::uint64_t skipped_corrupt_lines{0};", "std::uint64_t partial_line_count{0};", "std::uint64_t archive_files_scanned{0};", "std::uint64_t archive_records_scanned{0};", "std::uint64_t matched_records{0};"],
  EventStorageApplicationCompactionResult: ["EventStorageApplicationSnapshot storage;", "bool active_file_exists{false};", "std::string compacted_path;", "std::uint64_t active_records_scanned{0};", "std::uint64_t archive_files_scanned{0};", "std::uint64_t archive_records_scanned{0};", "std::uint64_t retained_records{0};", "std::uint64_t skipped_corrupt_lines{0};", "std::uint64_t partial_line_count{0};"],
  EventStorageApplicationCompactedFileInfo: ["std::string file_name;", "std::string path;", "std::uint64_t size_bytes{0};", "std::int64_t modified_time_ms{0};"],
  EventStorageApplicationCompactedFileListResult: ["EventStorageApplicationSnapshot storage;", "std::vector<EventStorageApplicationCompactedFileInfo> files;"],
  EventStorageApplicationCompactedFileCleanupResult: ["EventStorageApplicationSnapshot storage;", "std::uint64_t deleted_count{0};", "std::uint64_t deleted_bytes{0};", "std::uint64_t kept_count{0};"],
};

const queryMappings = ["event_id", "event_type", "stream_id", "channel_id", "has_track_id", "track_id", "status", "zone_id", "line_id", "scenario_name", "scenario_phase", "evidence", "has_start_time_ms", "start_time_ms", "has_end_time_ms", "end_time_ms", "offset", "limit", "include_archives", "exact_update_time_ms"];
const snapshotMappings = ["enabled", "path", "active_path", "active_file_size_bytes", "archived_file_count", "total_archive_bytes", "queue_size", "max_queue_size", "enqueued_count", "stored_count", "failed_count", "write_failed_count", "dropped_count", "skipped_corrupt_lines", "partial_line_count", "last_recovery_time_ms", "last_recovery_status", "rotated_count", "rotation_failed_count", "retention_deleted_count", "retention_deleted_bytes", "retention_failed_count", "snapshot_hook_enabled", "clip_hook_enabled", "snapshot_dir", "clip_dir", "pre_event_ms", "post_event_ms", "clip_buffer_ms", "snapshot_hook_failed_count", "clip_hook_failed_count", "last_snapshot_error", "last_clip_error", "last_error"];
const dispatchSourceMappings = ["source_key", "profile_key", "source_kind", "route", "client_id", "pts"];
const dispatchEventMappings = ["event_id", "rule_id", "event_type", "track_id", "class_id", "label", "score", "highlight_color", "highlight_duration_ms", "highlight_enabled", "post_enabled", "post_url", "status", "start_time_ms", "update_time_ms", "end_time_ms", "zone_id", "line_id", "scenario_name", "scenario_phase", "metadata_json"];

function assertSourceContract(source) {
  assert(source.includes('#include "analysis/event_storage.h"'), "canonical storage include missing");
  const queryBody = body(source, "function", "ToCanonical");
  for (const field of queryMappings) exactFragment(queryBody, `output.${field} = input.${field};`, "query 1:1 mapping");
  assert(queryMappings.every((field, index) => queryBody.indexOf(`output.${field} = input.${field};`) < (index + 1 === queryMappings.length ? Infinity : queryBody.indexOf(`output.${queryMappings[index + 1]} = input.${queryMappings[index + 1]};`))), "query mapping order drift");
  const snapshotBody = body(source, "function", "FromCanonical");
  for (const field of snapshotMappings) exactFragment(snapshotBody, `output.${field} = input.${field};`, "snapshot 1:1 mapping");
  const fileBody = body(source, "function", "FromCanonical");
  for (const field of ["file_name", "path", "size_bytes", "modified_time_ms"])
    assert(source.includes(`output.${field} = input.${field};`), `file mapping missing: ${field}`);
  const dispatch = body(source, "function", "DispatchEventRecordsForApplication");
  for (const field of dispatchSourceMappings) {
    const lhs = ["source_kind", "route", "client_id"].includes(field) ? `result.context.${field}` : `result.${field}`;
    exactFragment(dispatch, `${lhs} = request.source.${field};`, "dispatch source mapping");
  }
  for (const field of ["time_basis", "time_anchor_utc_ms", "time_anchor_pts_ms", "stream_epoch_id"])
    exactFragment(dispatch, `result.context.event_${field === "time_basis" ? "time_basis" : field === "stream_epoch_id" ? "stream_epoch_id" : field.replace("time_", "") } = request.source.${field};`, "dispatch recording time mapping");
  for (const field of dispatchEventMappings) exactFragment(dispatch, `event.${field} = input.${field};`, "dispatch event mapping");
  for (const field of ["x", "y", "width", "height"]) exactFragment(dispatch, `event.box.${field} = input.box.${field};`, "dispatch box mapping");
  assert(ordered(dispatch, ["analysis::AnalysisResult result", "std::vector<analysis::AnalysisEvent> events", "events.reserve", "for (const auto& input", "events.push_back", "analysis::DispatchEventRecords(result, events)"]), "dispatch build/call order drift");
  const contracts = [
    ["QueryEventRecordsForApplication", "analysis::QueryEventRecords(ToCanonical(options), &canonical, error_message)", ["storage", "file_exists", "records_json", "offset", "limit", "next_offset", "has_more", "truncated", "skipped_corrupt_lines", "partial_line_count", "archive_files_scanned", "archive_records_scanned", "matched_records"]],
    ["CompactEventRecordsForApplication", "analysis::CompactEventRecords(ToCanonical(options), &canonical, error_message)", ["storage", "active_file_exists", "compacted_path", "active_records_scanned", "archive_files_scanned", "archive_records_scanned", "retained_records", "skipped_corrupt_lines", "partial_line_count"]],
    ["ListCompactedEventRecordFilesForApplication", "analysis::ListCompactedEventRecordFiles(&canonical, error_message)", ["storage"]],
    ["CleanupCompactedEventRecordFilesForApplication", "analysis::CleanupCompactedEventRecordFiles(keep_newest, &canonical, error_message)", ["storage", "deleted_count", "deleted_bytes", "kept_count"]],
  ];
  for (const [name, call, fields] of contracts) {
    const fn = body(source, "function", name);
    assert(fn.includes('if (result == nullptr)') && fn.includes('*error_message = "result is required"') && fn.includes("return false;"), `${name} null contract drift`);
    exactFragment(fn, call, `${name} canonical call`);
    for (const field of fields) {
      const rhs = field === "storage" ? "FromCanonical(canonical.storage)" : field === "records_json" ? "std::move(canonical.records_json)" : `canonical.${field}`;
      exactFragment(fn, `result->${field} = ${rhs};`, `${name} output overwrite`);
    }
    assert(ordered(fn, [call, "result->storage", "return succeeded"]), `${name} failure overwrite/order drift`);
  }
  const list = body(source, "function", "ListCompactedEventRecordFilesForApplication");
  assert(ordered(list, ["ListCompactedEventRecordFiles", "result->storage", "result->files.clear", "result->files.reserve", "for (const auto& file", "result->files.push_back", "return succeeded"]), "list overwrite/order drift");
  const resolve = body(source, "function", "ResolveCompactedEventRecordFileForApplication");
  exactFragment(resolve,
    "if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) { return false; }",
    "resolve failure leaves caller output untouched");
  assert(ordered(resolve, ["result == nullptr", "ResolveCompactedEventRecordFile", "return false", "*result = FromCanonical(canonical)", "return true"]), "resolve success-only overwrite drift");
  const remove = body(source, "function", "DeleteCompactedEventRecordFileForApplication");
  assert(remove.includes("result != nullptr ? &canonical : nullptr") && ordered(remove, ["DeleteCompactedEventRecordFile", "return false", "if (result != nullptr)", "*result = FromCanonical(canonical)", "return true"]), "delete optional/success-only overwrite drift");
}

function assertTransportContract(incidents, runtime, transport) {
  assert(read(detailPath).includes('#include "ingress/event_storage_application_service.h"'), "application include missing from transport detail");
  for (const token of ['"analysis/event_storage.h"', "analysis::EventStorage", "analysis::EventStorageSnapshot", "analysis::EventRecordQueryOptions", "analysis::EventRecordQueryResult", "analysis::EventRecordCompactionResult", "analysis::EventRecordCompactedFileInfo", "analysis::DispatchEventRecords(", "analysis::GetEventStorageSnapshot(", "analysis::QueryEventRecords(", "analysis::CompactEventRecords("])
    assert(!transport.includes(token), `transport canonical storage bypass remains: ${token}`);
  const expectedCalls = {DispatchEventRecordsForApplication:3, ObserveEventStorageForApplication:1, QueryEventRecordsForApplication:10, CompactEventRecordsForApplication:1, ListCompactedEventRecordFilesForApplication:1, ResolveCompactedEventRecordFileForApplication:1, DeleteCompactedEventRecordFileForApplication:1, CleanupCompactedEventRecordFilesForApplication:1};
  for (const [name, count] of Object.entries(expectedCalls)) assert(exactCount(transport, new RegExp(`${name}\\(`, "g")) === count, `${name} wrapper call count drift`);
  const project = body(incidents, "function", "ProjectEventStorageDispatchRequestValue");
  for (const field of dispatchSourceMappings) {
    const rhs = ["source_kind", "route", "client_id"].includes(field) ? `result.context.${field}` : `result.${field}`;
    exactFragment(project, `request.source.${field} = ${rhs};`, "transport source projection");
  }
  exactFragment(project, "request.source.time_basis = result.context.event_time_basis;", "transport recording time basis projection");
  exactFragment(project, "request.source.time_anchor_utc_ms = result.context.event_anchor_utc_ms;", "transport recording UTC anchor projection");
  exactFragment(project, "request.source.time_anchor_pts_ms = result.context.event_anchor_pts_ms;", "transport recording PTS anchor projection");
  exactFragment(project, "request.source.stream_epoch_id = result.context.event_stream_epoch_id;", "transport recording epoch projection");
  for (const field of dispatchEventMappings) exactFragment(project, `output.${field} = event.${field};`, "transport event projection");
  for (const field of ["x", "y", "width", "height"]) exactFragment(project, `output.box.${field} = event.box.${field};`, "transport box projection");
  assert(ordered(project, ["EventStorageApplicationDispatchRequest request", "request.source.source_key", "request.events.reserve", "for (const auto& event", "request.events.push_back", "return request"]), "transport projection order drift");
  const overlaySequence = /DispatchEventRecordsForApplication\(ProjectEventStorageDispatchRequest\([\s\S]*?DispatchEventPostsForApplication\(ProjectEventPostDispatchRequest\([\s\S]*?PublishAnalysisMetadata\(/g;
  assert(exactCount(incidents, overlaySequence) === 2, "overlay Record -> storage -> POST -> metadata order drift");
  assert(ordered(runtime, ["DispatchEventRecordsForApplication(ProjectEventStorageDispatchRequest(", "DispatchEventPostsForApplication(ProjectEventPostDispatchRequest(", "DispatchOpsAlertDeliveries("]), "tap dispatch Record -> storage -> POST -> alert order drift");
}

check("application header is standard-only with exact DTO/default manifests", () => {
  const header = read(headerPath);
  const includes = [...header.matchAll(/^\s*#\s*include\s*([<"][^>"]+[>"])/gm)].map(item => item[1]);
  assert(JSON.stringify(includes) === JSON.stringify(["<cstddef>", "<cstdint>", "<memory>", "<optional>", "<string>", "<utility>", "<vector>"]), "application header include set drift");
  assert(!/^\s*#\s*include\s*"/m.test(header) && !/\b(?:analysis|core|domain|media|detail|internal)::/.test(header), "internal namespace/type leaked into application contract");
  assert(!/\bvoid\s*\*|\bstd::(?:any|variant|function)\b|reinterpret_cast|typeid\s*\(/.test(header), "unsafe type erasure leaked into application contract");
  for (const [name, fields] of Object.entries(dtoManifests)) {
    const actual = compact(body(header, "struct", name));
    assert(actual === fields.join(" "), `${name} exact field/default manifest drift`);
  }
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "v390-event-storage-header-"));
  try {
    const harness = path.join(temp, "header.cpp");
    fs.writeFileSync(harness, '#include "ingress/event_storage_application_service.h"\nint main(){return 0;}\n');
    execFileSync(process.env.CXX || "c++", ["-std=c++17", `-I${path.join(root,"include")}`, "-fsyntax-only", harness]);
  } finally { fs.rmSync(temp, {recursive:true,force:true}); }
});

check("application source owns exact canonical mapping and overwrite semantics", () => {
  const source = read(sourcePath); assertSourceContract(source);
  const mutations = [
    ["RED query stream/channel swap", "output.stream_id = input.stream_id;", "output.stream_id = input.channel_id;"],
    ["RED snapshot failed/write-failed swap", "output.failed_count = input.failed_count;", "output.failed_count = input.write_failed_count;"],
    ["RED dispatch status omission", "event.status = input.status;", "event.status = {};"],
    ["RED dispatch box width/height swap", "event.box.width = input.box.width;", "event.box.width = input.box.height;"],
    ["RED query failure output omission", "result->matched_records = canonical.matched_records;", "result->matched_records = 0;"],
    ["RED list stale append", "result->files.clear();", "/* stale output retained */"],
    ["RED resolve failure unsafe overwrite", "if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) {\n        return false;\n    }", "if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) { *result = FromCanonical(canonical); return false; }"]
  ];
  for (const [label, before, after] of mutations) assertRejected(label, () => assertSourceContract(replaceExact(source, before, after, label)));
});

check("transport has zero canonical bypass and exact projection/call ordering", () => {
  const incidents = read(incidentsPath), runtime = read(runtimePath), transport = transportPaths.map(read).join("\n");
  assertTransportContract(incidents, runtime, transport);
  const mutations = [
    ["RED transport source route/client swap", "request.source.route = result.context.route;", "request.source.route = result.context.client_id;"],
    ["RED transport event start/update swap", "output.start_time_ms = event.start_time_ms;", "output.start_time_ms = event.update_time_ms;"],
    ["RED transport metadata omission", "output.metadata_json = event.metadata_json;", "output.metadata_json = {};"],
    ["RED overlay storage/POST swap", "DispatchEventRecordsForApplication(ProjectEventStorageDispatchRequest(", "DispatchEventPostsForApplication(ProjectEventStorageDispatchRequest("]
  ];
  for (const [label, before, after] of mutations) {
    if (label.includes("overlay")) assertRejected(label, () => assertTransportContract(incidents.replace(before, after), runtime, transport.replace(before, after)));
    else assertRejected(label, () => assertTransportContract(replaceExact(incidents, before, after, label), runtime, transport.replace(before, after)));
  }
});

check("recording link is durably admitted before the bounded storage queue can drop an event", () => {
  const canonicalStorage = read(canonicalStoragePath);
  const enqueue = body(canonicalStorage, "function", "Enqueue");
  const assertAdmission = source => {
    assert(source.includes("if (!config.analysis_event_storage_enabled && !recording_bridge)"),
      "JSONL 비활성만으로 recording bridge 접수를 생략하면 안 됨");
    assert(ordered(source, ["EventRecordingBridgeSnapshot()", "TryResolve(", "std::lock_guard lock(mu_)", "BacklogLocked() >= config.analysis_event_storage_max_queue", "queue_.pop_front()", "queue_.push_back"]),
      "recording bridge durable admission must precede bounded queue eviction");
  };
  assertAdmission(enqueue);
  assertRejected("prepared backlog omitted from admission", () => assertAdmission(
    replaceExact(enqueue, "BacklogLocked() >=", "queue_.size() >=", "backlog admission mutation")));
  assertRejected("JSONL disabled recording bridge 우회 거부", () => assertAdmission(
    replaceExact(enqueue, "if (!config.analysis_event_storage_enabled && !recording_bridge)",
      "if (!config.analysis_event_storage_enabled)", "disabled guard mutation")));
});

check("event clip output remains fd-bound and measured before no-replace publication", () => {
  const deriver = read(eventClipDeriverPath);
  assert(!deriver.includes('filesink location='),
    "event clip output path must not be reopened by filesink");
  for (const token of [
    "O_RDWR | O_CREAT | O_EXCL | O_CLOEXEC | O_NOFOLLOW",
    "fdsink fd=",
    "mpegtsmux alignment=7",
    "ObserveTimeline",
    "measured_start > request.requested_range.start_ms",
    "::linkat(event_fd.value, partial_name.c_str()",
  ]) assert(deriver.includes(token), `event clip fd/timeline publication guard missing: ${token}`);
  assert(ordered(deriver, [
    "::openat(event_fd.value, partial_name.c_str()",
    "fdsink fd=",
    "measured_start > request.requested_range.start_ms",
    "::linkat(event_fd.value, partial_name.c_str()",
  ]), "event clip open/write/measure/no-replace order drift");
});

function compileAndRunHarness(temp, sourceText, name, headerText = read(headerPath)) {
  const fakeDir = path.join(temp, name, "include", "analysis"); fs.mkdirSync(fakeDir, {recursive:true});
  const fakeHeader = `${String.raw`#pragma once
#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>
namespace analysis {
struct Box { float x{},y{},width{},height{}; };
struct Context { std::string source_kind{"*"},route{"*"},client_id; std::string event_time_basis; std::int64_t event_anchor_utc_ms{},event_anchor_pts_ms{}; std::string event_stream_epoch_id; };
struct DecodedIntervalSnapshot;
enum class SourceAssociationQuality { TimestampMatch, Nearest, Ambiguous, Unavailable };
struct OriginalSampleIdentity { std::string source_generation; std::uint64_t generation_order{},ordinal{}; std::string track_id; std::uint64_t pts_ns{}; };
struct SourceAssociation { SourceAssociationQuality quality{SourceAssociationQuality::Unavailable}; std::optional<OriginalSampleIdentity> original; };
struct AnalysisObservationContext { std::string source_id,channel_id,stream_epoch_id; std::string locator_reason{"missing-provenance"}; };
struct AnalysisResult { std::string source_key,profile_key; Context context; std::int64_t pts{}; std::uint64_t frame_id{}; AnalysisObservationContext observation_context; std::string observation_namespace; SourceAssociation source_association; std::shared_ptr<const DecodedIntervalSnapshot> decoded_intervals; std::uint64_t event_frame_epoch{}; };
struct AnalysisEvent { std::string event_id,rule_id,event_type; std::uint64_t track_id{}; int class_id{-1}; std::string label; float score{}; Box box; std::string highlight_color{"#ff0000"}; int highlight_duration_ms{1200}; bool highlight_enabled{true},post_enabled{false}; std::string post_url,status; std::int64_t start_time_ms{},update_time_ms{},end_time_ms{}; std::string zone_id,line_id,scenario_name,scenario_phase,metadata_json; };
struct EventStorageSnapshot { bool enabled{}; std::string path,active_path; std::uint64_t active_file_size_bytes{},archived_file_count{},total_archive_bytes{}; std::size_t queue_size{},max_queue_size{}; std::uint64_t enqueued_count{},stored_count{},failed_count{},write_failed_count{},dropped_count{},skipped_corrupt_lines{},partial_line_count{},last_recovery_time_ms{}; std::string last_recovery_status{"not-run"}; std::uint64_t rotated_count{},rotation_failed_count{},retention_deleted_count{},retention_deleted_bytes{},retention_failed_count{}; bool snapshot_hook_enabled{},clip_hook_enabled{}; std::string snapshot_dir,clip_dir; int pre_event_ms{},post_event_ms{},clip_buffer_ms{}; std::uint64_t snapshot_hook_failed_count{},clip_hook_failed_count{}; std::string last_snapshot_error,last_clip_error,last_error; };
struct EventSearchFact {
    std::string event_id, channel_id, event_type, scenario_name, stream_epoch_id;
    std::uint64_t track_id{};
};
struct EventRecordQueryOptions { std::string event_id,event_type,stream_id,channel_id; bool has_track_id{}; std::uint64_t track_id{}; std::string status,zone_id,line_id,scenario_name,scenario_phase,evidence; bool has_start_time_ms{}; std::int64_t start_time_ms{}; bool has_end_time_ms{}; std::int64_t end_time_ms{}; std::size_t offset{},limit{100}; bool include_archives{}; bool search_facts_only{}; std::function<bool()> cancelled; std::optional<std::int64_t> exact_update_time_ms; };
struct EventRecordQueryResult { std::vector<EventSearchFact> search_facts; std::size_t search_fact_bytes{}; EventStorageSnapshot storage; bool file_exists{}; std::vector<std::string> records_json; std::size_t offset{},limit{100},next_offset{}; bool has_more{},truncated{}; std::uint64_t skipped_corrupt_lines{},partial_line_count{},archive_files_scanned{},archive_records_scanned{},matched_records{}; };
struct EventRecordCompactionResult { EventStorageSnapshot storage; bool active_file_exists{}; std::string compacted_path; std::uint64_t active_records_scanned{},archive_files_scanned{},archive_records_scanned{},retained_records{},skipped_corrupt_lines{},partial_line_count{}; };
struct EventRecordCompactedFileInfo { std::string file_name,path; std::uint64_t size_bytes{}; std::int64_t modified_time_ms{}; };
struct EventRecordCompactedFileListResult { EventStorageSnapshot storage; std::vector<EventRecordCompactedFileInfo> files; };
struct EventRecordCompactedFileCleanupResult { EventStorageSnapshot storage; std::uint64_t deleted_count{},deleted_bytes{},kept_count{}; };
void DispatchEventRecords(const AnalysisResult&,const std::vector<AnalysisEvent>&); EventStorageSnapshot GetEventStorageSnapshot(); bool QueryEventRecords(const EventRecordQueryOptions&,EventRecordQueryResult*,std::string*); bool CompactEventRecords(const EventRecordQueryOptions&,EventRecordCompactionResult*,std::string*); bool ListCompactedEventRecordFiles(EventRecordCompactedFileListResult*,std::string*); bool ResolveCompactedEventRecordFile(const std::string&,EventRecordCompactedFileInfo*,std::string*); bool DeleteCompactedEventRecordFile(const std::string&,EventRecordCompactedFileInfo*,std::string*); bool CleanupCompactedEventRecordFiles(std::size_t,EventRecordCompactedFileCleanupResult*,std::string*);
}`}`;
  fs.writeFileSync(path.join(fakeDir, "event_storage.h"), '#include <memory>\n#include <optional>\n'+fakeHeader);
  fs.writeFileSync(path.join(fakeDir, "analysis_types.h"), '#pragma once\n#include "analysis/event_storage.h"\n');
  fs.writeFileSync(path.join(temp,name,"recording_evidence_application_mapping.h"), read("src/ingress/recording_evidence_application_mapping.h"));
  const ingressDir = path.join(temp, name, "include", "ingress"); fs.mkdirSync(ingressDir, {recursive:true});
  fs.writeFileSync(path.join(ingressDir, "event_storage_application_service.h"), headerText);
  const sourceFile = path.join(temp, name, "service.cpp"); fs.writeFileSync(sourceFile, sourceText);
  const harnessFile = path.join(temp, name, "harness.cpp");
  const harness = `${String.raw`#include "ingress/event_storage_application_service.h"
#include "analysis/event_storage.h"
#include <string>
#include <vector>
#include <filesystem>
#include <fstream>
namespace analysis {
std::vector<std::string> calls; AnalysisResult dispatch_result; std::vector<AnalysisEvent> dispatch_events; EventStorageSnapshot snapshot; EventRecordQueryOptions query_options; EventRecordQueryResult query_result; EventRecordCompactionResult compact_result; EventRecordCompactedFileListResult list_result; EventRecordCompactedFileInfo file_result; EventRecordCompactedFileCleanupResult cleanup_result; bool succeed=true; std::size_t keep=0;
void DispatchEventRecords(const AnalysisResult&r,const std::vector<AnalysisEvent>&e){calls.push_back("dispatch");dispatch_result=r;dispatch_events=e;} EventStorageSnapshot GetEventStorageSnapshot(){calls.push_back("observe");return snapshot;}
bool QueryEventRecords(const EventRecordQueryOptions&o,EventRecordQueryResult*r,std::string*){calls.push_back("query");query_options=o;*r=query_result;return succeed;} bool CompactEventRecords(const EventRecordQueryOptions&o,EventRecordCompactionResult*r,std::string*){calls.push_back("compact");query_options=o;*r=compact_result;return succeed;} bool ListCompactedEventRecordFiles(EventRecordCompactedFileListResult*r,std::string*){calls.push_back("list");*r=list_result;return succeed;} bool ResolveCompactedEventRecordFile(const std::string&,EventRecordCompactedFileInfo*r,std::string*){calls.push_back("resolve");*r=file_result;return succeed;} bool DeleteCompactedEventRecordFile(const std::string&,EventRecordCompactedFileInfo*r,std::string*){calls.push_back("delete");if(r)*r=file_result;return succeed;} bool CleanupCompactedEventRecordFiles(std::size_t k,EventRecordCompactedFileCleanupResult*r,std::string*){calls.push_back("cleanup");keep=k;*r=cleanup_result;return succeed;}
}
using namespace ingress;
bool Q(const analysis::EventRecordQueryOptions&o){return o.event_id=="id"&&o.event_type=="type"&&o.stream_id=="stream"&&o.channel_id=="channel"&&o.has_track_id&&o.track_id==9&&o.status=="status"&&o.zone_id=="zone"&&o.line_id=="line"&&o.scenario_name=="scenario"&&o.scenario_phase=="phase"&&o.evidence=="evidence"&&o.has_start_time_ms&&o.start_time_ms==10&&o.has_end_time_ms&&o.end_time_ms==20&&o.offset==3&&o.limit==4&&o.include_archives&&o.exact_update_time_ms==15&&!o.search_facts_only;}
int main(){
 // 3fps에서 세 번째 프레임의 실제 시각은 667ms다. 과거 매니페스트는 666ms를 썼다.
 namespace fs = std::filesystem;
 const auto root = fs::current_path();
 const auto dir = root / "one.clip";
 fs::create_directories(dir / "encoded");
 const auto hook = dir / "manifest.json";
 const auto manifest = dir / "encoded/encoded-manifest.json";
 const auto media = dir / "encoded/event-clip.webm";
 const std::string payload = std::string({char(26),char(69),char(223),char(163)}) + std::string(119,'x');
 std::ofstream(media,std::ios::binary) << payload;
 std::ofstream(hook) << R"({"schema":"media-server.va.event-clip-hook.v1","recorded":true,"captureStatus":"recorded","eventId":"one","channelId":"c","streamId":"s","timestampMs":20,"encodedClip":{"status":"completed","contentType":"video/webm","frameCount":3,"byteSize":123,"manifestPath":")" << manifest.string() << R"(","mediaPath":")" << media.string() << R"("}})";
 auto writeMapping = [&](bool legacy, int stamp) {
   std::ofstream file(manifest);
   file << R"({"schema":"media-server.encoded-event-clip-contract.v1","status":"completed","eventId":"one","channelId":"c","streamId":"s","streamEpochId":"g","captureWindow":{"startMs":0,"eventMs":20,"endMs":30},"clip":{"manifestStorageKey":")" << manifest.string() << R"(","storageKey":")" << media.string() << R"(","byteSize":123,"frameCount":3,"durationMs":1000},"output":{"fps":3,"durationMs":1000},"ptsMapping":{)";
   if (!legacy) file << R"("clock":"webm-millisecond-rounded","fps":3,)";
   file << R"("timescale":1000,"eventSourcePtsMs":20,"eventClipPtsMs":)" << stamp
        << R"(,"frames":[{"phase":"pre","frameRef":{"streamEpochId":"g","ptsMs":0},"clipPtsMs":0},{"phase":"pre","frameRef":{"streamEpochId":"g","ptsMs":10},"clipPtsMs":333},{"phase":"event","frameRef":{"streamEpochId":"g","ptsMs":20},"clipPtsMs":)" << stamp << "}]}}";
 };
 for (bool legacyClock : {false,true}) {
   writeMapping(legacyClock,legacyClock?666:667);
   const auto mapped=ReadStoredClipTimeline(root.string(),hook.string(),"one","c",20);
   if(!mapped || mapped->event_ms!=667 || mapped->frames.size()!=3 || mapped->frames[2].second!=667) return 91;
   if(ReadStoredClipTimeline(root.string(),hook.string(),"one","other",20) ||
      ReadStoredClipTimeline(root.string(),hook.string(),"one","c",21)) return 92;
   writeMapping(legacyClock,999);
   if(ReadStoredClipTimeline(root.string(),hook.string(),"one")) return 93;
 }
 for(const auto& mismatch : std::vector<std::pair<std::string,std::string>>{
     {R"("streamEpochId":"g")",R"("streamEpochId":"other")"},
     {R"("startMs":0)",R"("startMs":1)"},
     {R"("ptsMs":20)",R"("ptsMs":30)"},
     {"event-clip.webm","other.webm"}}) {
   writeMapping(false,667);
   std::ifstream input(manifest);
   std::string contents((std::istreambuf_iterator<char>(input)),{});
   contents.replace(contents.find(mismatch.first),mismatch.first.size(),mismatch.second);
   std::ofstream(manifest) << contents;
   if(ReadStoredClipTimeline(root.string(),hook.string(),"one")) return 95;
 }
 writeMapping(false,667);
 const auto exported=ReadStoredClipTimeline(root.string(),hook.string(),"one","c",20,true);
 if(!exported || exported->media!=payload || exported->encoded_manifest.empty() || exported->hook_manifest.empty()) return 96;
 fs::rename(media,dir/"saved");
 if(ReadStoredClipTimeline(root.string(),hook.string(),"one")) return 97;
 fs::create_symlink(dir/"saved",media);
 if(ReadStoredClipTimeline(root.string(),hook.string(),"one")) return 98;
 fs::remove(media);
 fs::rename(dir/"saved",media);
 fs::rename(manifest,dir/"original");
 fs::create_symlink(dir/"original",manifest);
 if(ReadStoredClipTimeline(root.string(),hook.string(),"one")) return 94;
 const auto nested=ReadStoredAlertRetry(R"({"label":"retryPolicy","retryPolicy":{"maxAttempts":2,"backoffMs":750,"bounded":true}})");
 if(nested.max_attempts!=2 || nested.backoff_ms!=750) return 81;
 const auto legacy=ReadStoredAlertRetry(R"({"retryMax":0,"retryBackoffMs":250})");
 if(legacy.max_attempts!=0 || legacy.backoff_ms!=250) return 82;
 const auto mixed=ReadStoredAlertRetry(R"({"retryMax":1,"retryBackoffMs":60000,"retryPolicy":{"maxAttempts":8}})");
 if(mixed.max_attempts!=8 || mixed.backoff_ms!=60000) return 83;
 for(const auto* invalid : {"{}", "{", R"({"other":{"retryMax":2,"backoffMs":750}})",
     R"({"retryPolicy":{"maxAttempts":2.5,"backoffMs":"750"},"retryMax":4})",
     R"({"retryPolicy":{"maxAttempts":2,"maxAttempts":3,"backoffMs":750}})",
     R"({"retryPolicy":{"maxAttempts":999999999999999999999,"backoffMs":null}})"}) {
   const auto missing=ReadStoredAlertRetry(invalid);
   if(missing.max_attempts || missing.backoff_ms) return 84;
 }
 EventStorageApplicationDispatchRequest defaults;DispatchEventRecordsForApplication(defaults);if(analysis::dispatch_result.context.source_kind!="*"||analysis::dispatch_result.context.route!="*"||!analysis::dispatch_events.empty())return 13;
 EventStorageApplicationDispatchRequest d;d.source={"source","profile","kind","route","client",44,"utc-ms",101,202,"epoch-1"}; EventStorageApplicationDispatchEvent e;e.event_id="id";e.rule_id="rule";e.event_type="type";e.track_id=9;e.class_id=8;e.label="label";e.score=.7F;e.box={1,2,3,4};e.highlight_color="color";e.highlight_duration_ms=5;e.highlight_enabled=false;e.post_enabled=true;e.post_url="url";e.status="status";e.start_time_ms=10;e.update_time_ms=11;e.end_time_ms=12;e.zone_id="zone";e.line_id="line";e.scenario_name="scenario";e.scenario_phase="phase";e.metadata_json="meta";d.events={e}; DispatchEventRecordsForApplication(d);
 const auto&r=analysis::dispatch_result;const auto&x=analysis::dispatch_events.at(0);if(r.source_key!="source"||r.profile_key!="profile"||r.context.source_kind!="kind"||r.context.route!="route"||r.context.client_id!="client"||r.pts!=44||r.context.event_time_basis!="utc-ms"||r.context.event_anchor_utc_ms!=101||r.context.event_anchor_pts_ms!=202||r.context.event_stream_epoch_id!="epoch-1"||x.event_id!="id"||x.rule_id!="rule"||x.event_type!="type"||x.track_id!=9||x.class_id!=8||x.label!="label"||x.score!=.7F||x.box.x!=1||x.box.y!=2||x.box.width!=3||x.box.height!=4||x.highlight_color!="color"||x.highlight_duration_ms!=5||x.highlight_enabled||!x.post_enabled||x.post_url!="url"||x.status!="status"||x.start_time_ms!=10||x.update_time_ms!=11||x.end_time_ms!=12||x.zone_id!="zone"||x.line_id!="line"||x.scenario_name!="scenario"||x.scenario_phase!="phase"||x.metadata_json!="meta")return 1;
 analysis::snapshot.enabled=true;analysis::snapshot.path="path";analysis::snapshot.active_path="active";analysis::snapshot.active_file_size_bytes=1;analysis::snapshot.archived_file_count=2;analysis::snapshot.total_archive_bytes=3;analysis::snapshot.queue_size=4;analysis::snapshot.max_queue_size=5;analysis::snapshot.enqueued_count=6;analysis::snapshot.stored_count=7;analysis::snapshot.failed_count=8;analysis::snapshot.write_failed_count=9;analysis::snapshot.dropped_count=10;analysis::snapshot.skipped_corrupt_lines=11;analysis::snapshot.partial_line_count=12;analysis::snapshot.last_recovery_time_ms=13;analysis::snapshot.last_recovery_status="recovered";analysis::snapshot.rotated_count=14;analysis::snapshot.rotation_failed_count=15;analysis::snapshot.retention_deleted_count=16;analysis::snapshot.retention_deleted_bytes=17;analysis::snapshot.retention_failed_count=18;analysis::snapshot.snapshot_hook_enabled=true;analysis::snapshot.clip_hook_enabled=true;analysis::snapshot.snapshot_dir="snap";analysis::snapshot.clip_dir="clip";analysis::snapshot.pre_event_ms=19;analysis::snapshot.post_event_ms=20;analysis::snapshot.clip_buffer_ms=21;analysis::snapshot.snapshot_hook_failed_count=22;analysis::snapshot.clip_hook_failed_count=23;analysis::snapshot.last_snapshot_error="se";analysis::snapshot.last_clip_error="ce";analysis::snapshot.last_error="le";
 auto s=ObserveEventStorageForApplication();if(!s.enabled||s.path!="path"||s.active_path!="active"||s.active_file_size_bytes!=1||s.archived_file_count!=2||s.total_archive_bytes!=3||s.queue_size!=4||s.max_queue_size!=5||s.enqueued_count!=6||s.stored_count!=7||s.failed_count!=8||s.write_failed_count!=9||s.dropped_count!=10||s.skipped_corrupt_lines!=11||s.partial_line_count!=12||s.last_recovery_time_ms!=13||s.last_recovery_status!="recovered"||s.rotated_count!=14||s.rotation_failed_count!=15||s.retention_deleted_count!=16||s.retention_deleted_bytes!=17||s.retention_failed_count!=18||!s.snapshot_hook_enabled||!s.clip_hook_enabled||s.snapshot_dir!="snap"||s.clip_dir!="clip"||s.pre_event_ms!=19||s.post_event_ms!=20||s.clip_buffer_ms!=21||s.snapshot_hook_failed_count!=22||s.clip_hook_failed_count!=23||s.last_snapshot_error!="se"||s.last_clip_error!="ce"||s.last_error!="le")return 2;
 EventStorageApplicationQueryOptions q;q.event_id="id";q.event_type="type";q.stream_id="stream";q.channel_id="channel";q.has_track_id=true;q.track_id=9;q.status="status";q.zone_id="zone";q.line_id="line";q.scenario_name="scenario";q.scenario_phase="phase";q.evidence="evidence";q.has_start_time_ms=true;q.start_time_ms=10;q.has_end_time_ms=true;q.end_time_ms=20;q.offset=3;q.limit=4;q.include_archives=true;q.exact_update_time_ms=15;
 analysis::query_result.storage=analysis::snapshot;analysis::query_result.file_exists=true;analysis::query_result.records_json={"a","b"};analysis::query_result.offset=3;analysis::query_result.limit=4;analysis::query_result.next_offset=5;analysis::query_result.has_more=true;analysis::query_result.truncated=true;analysis::query_result.skipped_corrupt_lines=6;analysis::query_result.partial_line_count=7;analysis::query_result.archive_files_scanned=8;analysis::query_result.archive_records_scanned=9;analysis::query_result.matched_records=10;analysis::succeed=false;EventStorageApplicationQueryResult qr;qr.matched_records=999;std::string error;if(QueryEventRecordsForApplication(q,&qr,&error)||!Q(analysis::query_options)||qr.records_json.size()!=2||qr.matched_records!=10||qr.storage.path!="path")return 3;const auto before=analysis::calls.size();if(QueryEventRecordsForApplication(q,nullptr,&error)||error!="result is required"||analysis::calls.size()!=before)return 4;
 analysis::compact_result.storage=analysis::snapshot;analysis::compact_result.active_file_exists=true;analysis::compact_result.compacted_path="compacted";analysis::compact_result.active_records_scanned=1;analysis::compact_result.archive_files_scanned=2;analysis::compact_result.archive_records_scanned=3;analysis::compact_result.retained_records=4;analysis::compact_result.skipped_corrupt_lines=5;analysis::compact_result.partial_line_count=6;EventStorageApplicationCompactionResult cr;cr.retained_records=999;if(CompactEventRecordsForApplication(q,&cr,&error)||!Q(analysis::query_options)||cr.compacted_path!="compacted"||cr.retained_records!=4||cr.storage.path!="path")return 5;
 analysis::list_result.storage=analysis::snapshot;analysis::list_result.files={{"one","/one",1,2},{"two","/two",3,4}};EventStorageApplicationCompactedFileListResult lr;lr.files={{"stale","stale",9,9}};if(ListCompactedEventRecordFilesForApplication(&lr,&error)||lr.files.size()!=2||lr.files[0].file_name!="one"||lr.storage.path!="path")return 6;
 analysis::file_result={"file","/file",12,13};EventStorageApplicationCompactedFileInfo fi{"sentinel","sentinel",1,1};if(ResolveCompactedEventRecordFileForApplication("file",&fi,&error)||fi.file_name!="sentinel")return 7;analysis::succeed=true;if(!ResolveCompactedEventRecordFileForApplication("file",&fi,&error)||fi.file_name!="file"||fi.path!="/file"||fi.size_bytes!=12||fi.modified_time_ms!=13)return 8;analysis::succeed=false;fi.file_name="sentinel";if(DeleteCompactedEventRecordFileForApplication("file",&fi,&error)||fi.file_name!="sentinel")return 9;analysis::succeed=true;if(!DeleteCompactedEventRecordFileForApplication("file",nullptr,&error))return 10;
 analysis::cleanup_result.storage=analysis::snapshot;analysis::cleanup_result.deleted_count=3;analysis::cleanup_result.deleted_bytes=4;analysis::cleanup_result.kept_count=5;analysis::succeed=false;EventStorageApplicationCompactedFileCleanupResult cu;cu.kept_count=999;if(CleanupCompactedEventRecordFilesForApplication(7,&cu,&error)||analysis::keep!=7||cu.deleted_count!=3||cu.deleted_bytes!=4||cu.kept_count!=5||cu.storage.path!="path")return 11;
 const std::vector<std::string> expected={"dispatch","dispatch","observe","query","compact","list","resolve","resolve","delete","delete","cleanup"};if(analysis::calls!=expected)return 12;return 0;
}`}`;
  // 설정 역직렬화와 실제 표시 경계의 clamp를 같은 원본으로 실행한다.
  const foundation=read('src/ingress/webrtc_http_server_ops_foundation.cpp');
  const clamp=foundation.match(/int ClampOpsAlertDeliveryInt\([\s\S]*?\n\}/)?.[0];
  const limits=[...foundation.matchAll(/config\.retry_(?:max|backoff_ms) = (ClampOpsAlertDeliveryInt\(retry\.[^;]+\));/g)];
  assert(clamp && limits.length===2,'stored delivery projection missing');
  const projection=`
    auto project=[](const std::string& text) {
      const auto retry=ReadStoredAlertRetry(text);
      return std::make_pair(${limits[0][1]},${limits[1][1]});
    };
    int cases=0;
    for (const auto& row : std::vector<std::pair<std::string,std::pair<int,int>>>{
        {R"({})",{3,2000}},
        {R"({"retryMax":0,"retryBackoffMs":250})",{0,250}},
        {R"({"retryMax":1,"retryBackoffMs":60000,"retryPolicy":{"maxAttempts":8}})",{8,60000}},
        {R"({"retryMax":1,"retryBackoffMs":500,"retryPolicy":{"maxAttempts":2,"backoffMs":750}})",{2,750}},
        {R"({"retryMax":9,"retryBackoffMs":249})",{8,250}},
        {R"({"retryMax":-1,"retryBackoffMs":60001})",{0,60000}}}) {
      const auto result=project(row.first);
      if (result!=row.second) return 85;
      std::cout<<"retry-readback "<<cases++<<" "<<result.first<<" "<<result.second<<std::endl;
    }`;
  fs.writeFileSync(harnessFile, '#include <algorithm>\n#include <iostream>\n#include <optional>\n#include <cstdint>\n'+
    harness.replace('int main(){',clamp+'\nint main(){'+projection));
  const binary = path.join(temp, name, name);
  const runCompile = spawnSync(process.env.CXX || "c++", ["-std=c++17", `-I${path.join(temp,name,"include")}`, `-I${path.join(root,"include")}`, sourceFile, path.join(root,"src/domain/strict_json.cpp"), harnessFile, "-o", binary], {encoding:"utf8"});
  assert(runCompile.status === 0, `${name} compile exit=${runCompile.status} stdout=${runCompile.stdout.trim()} stderr=${runCompile.stderr.trim()}`);
  return spawnSync(binary, [], {cwd:path.dirname(binary),encoding:"utf8"});
}

check("compiled fake canonical matrix preserves all fields failure/null outputs and lifecycle order", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "v390-event-storage-app-"));
  try {
    const source = read(sourcePath); const run = compileAndRunHarness(temp, source, "canonical");
    assert(run.status === 0, `canonical harness exit=${run.status} stdout=${run.stdout.trim()} stderr=${run.stderr.trim()}`);
    const observed=run.stdout.split(/\r?\n/).filter(line=>line.startsWith('retry-readback '));
    assert(observed.length===6,'delivery projections not measured');
    console.log(observed.join('\n'));
    const emptySourceKind = replaceExact(read(headerPath), 'std::string source_kind{"*"};', "std::string source_kind;", "RED-runtime-default-source-kind-empty");
    const defaultRed = compileAndRunHarness(temp, source, "RED-runtime-default-source-kind-empty", emptySourceKind);
    assert(defaultRed.status !== 0, `RED-runtime-default-source-kind-empty produced false PASS stdout=${defaultRed.stdout.trim()} stderr=${defaultRed.stderr.trim()}`);
    const mutations = [
      ["RED-runtime-query-stream-channel-swap", "output.stream_id = input.stream_id;", "output.stream_id = input.channel_id;"],
      ["RED-runtime-dispatch-status-omission", "event.status = input.status;", "event.status = {};"],
      ["RED-runtime-snapshot-counter-swap", "output.failed_count = input.failed_count;", "output.failed_count = input.write_failed_count;"],
      ["RED-runtime-query-failure-output-omission", "result->matched_records = canonical.matched_records;", "result->matched_records = 0;"],
      ["RED-runtime-list-stale-append", "result->files.clear();", "/* stale output retained */"],
      ["RED-runtime-resolve-failure-overwrite", "if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) {\n        return false;\n    }", "if (!analysis::ResolveCompactedEventRecordFile(file_name, &canonical, error_message)) { *result = FromCanonical(canonical); return false; }"]
    ];
    for (const [name, before, after] of mutations) {
      const mutated = replaceExact(source, before, after, name); const red = compileAndRunHarness(temp, mutated, name);
      assert(red.status !== 0, `${name} produced false PASS stdout=${red.stdout.trim()} stderr=${red.stderr.trim()}`);
    }
  } finally { fs.rmSync(temp, {recursive:true,force:true}); }
});

if (applicationOnly) {
  // D02에서 승인된 조기 접수 차단/worker join을 검사한다. 이 source 검사는 runtime 증거가 아니다.
  const app = compact(read("src/application/media_server_application.cpp"));
  const bridge="event_recording_bridge->StopAndDrain();", recorder="recording_supervisor.Stop();";
  const storage="analysis::StopEventStorage();", detach="analysis::SetEventRecordingBridge(nullptr);";
  const observations="stop_observations();";
  const drain=[bridge,recorder,"analysis_sessions.Shutdown();",storage,detach,observations];
  const timedStop="recording_supervisor.Stop(stop_context);";
  const paths=[
    {name:"supervisor 시작 실패",anchor:"if (!recording_supervisor.Start(&recording_error)) {",end:"return 1;",tokens:[bridge,detach,observations]},
    {name:"RTSP 시작 실패",anchor:"if (!rtsp_server_started) {",end:"return 1;",tokens:drain},
    {name:"HTTP 시작 실패",anchor:"if (!http_server_started) {",end:"return 1;",tokens:["gst_rtsp_server.Stop();",...drain]},
    {name:"정상 종료",anchor:"recording_supervisor.BeginStop(stop_context);",end:"return 0;",tokens:[
      "recording_supervisor.BeginStop(stop_context);","webrtc_http_server.Stop();","gst_rtsp_server.Stop();",
      bridge,timedStop,"recording_supervisor.JoinOwned();",...drain.slice(2)]},
  ];
  const calls=[...new Set(paths.flatMap(route=>route.tokens))];
  function region(source, route){
    const start=source.indexOf(route.anchor);assert(start>=0,`${route.name} 경로 누락`);
    const end=source.indexOf(route.end,start);assert(end>=0,`${route.name} 종료 누락`);
    return {start,end:end+route.end.length,text:source.slice(start,end+route.end.length)};
  }
  function validate(source,route){
    const start=source.indexOf("analysis::SetEventRecordingBridge(event_recording_bridge);");
    assert(start>=0&&start<source.indexOf("recording_supervisor.Start("),"bridge 등록이 생산자보다 늦음");
    const block=region(source,route).text;
    const actual=[...block.matchAll(new RegExp(calls.map(escapeRegex).join("|"),"g"))].map(match=>match[0]);
    assert(JSON.stringify(actual)===JSON.stringify(route.tokens),`${route.name} 접수차단/수명 순서 불일치`);
    assert(/if\s*\(event_recording_bridge\)\s*event_recording_bridge->StopAndDrain\(\);/.test(block),"nullable bridge guard 누락");
  }
  check("S05 구성은 생산자 전에 bridge를 등록하고 의존성 종료 전에 drain한다",()=>{
    for(const route of paths)validate(app,route);
  });
  if(compositionSelfTest)for(const route of paths){
    check(`D3B-16 ${route.name} 승인된 종료 순서`,()=>validate(app,route));
    const mutations=[
      ["bridge 미호출",text=>text.replace(bridge,"")],
      ["early detach",text=>text.replace(detach,"").replace(bridge,detach+" "+bridge)],
      ["경로 누락",text=>text.replace(route.anchor,"removed-route")],
    ];
    const stop=route.tokens.includes(timedStop)?timedStop:recorder;
    if(route.tokens.includes(stop))mutations.push(
      ["recorder 역전",text=>text.replace(stop,"").replace(bridge,stop+" "+bridge)],
      ["storage 뒤 late drain",text=>text.replace(bridge,"").replace(storage,storage+" "+bridge)]);
    for(const [name,mutate]of mutations)check(`D3B-16 ${route.name} ${name} 변형 거부`,()=>{
      const area=region(app,route);const changed=app.slice(0,area.start)+mutate(area.text)+app.slice(area.end);
      assertRejected(name,()=>validate(changed,route));
    });
  }
}

if (!applicationOnly) {
  check("CMake dispatch and current graph bind exact Slice 28 successor", () => {
    assert(exactCount(read("CMakeLists.txt"), /src\/ingress\/event_storage_application_service\.cpp/g) === 1, "CMake source count drift");
    assert(exactCount(read("server.sh"), /verify-v390-event-storage-application-boundary/g) === 3, "server dispatch count drift");
    const graph = assertCurrentSourceGraph(root);
  assertBoundaryOwners(graph, [[headerPath, 'application-service-interfaces'], [sourcePath, 'application-service-interfaces']]);
  });

  check("current structure gate accepts exact non-final successor", () => {
    assertCurrentSourceGraph(root);
  });
}

if(compositionSelfTest&&checks.length!==22)checks.push({name:"D3B-16 exact22 실행 수량",status:"FAIL",detail:`actual=${checks.length}`});
for (const item of checks) console.log(`- ${item.status}: ${item.name}${item.detail ? ` — ${item.detail}` : ""}`);
const failed = checks.filter(item => item.status === "FAIL").length;
console.log(`- summary: pass=${checks.length-failed} fail=${failed}`);
process.exit(failed ? 1 : 0);
