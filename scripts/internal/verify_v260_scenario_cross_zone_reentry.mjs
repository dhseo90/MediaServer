#!/usr/bin/env node
import { validateFeatureDocumentation } from "./documentation_contract_lib.mjs";
import { readWebRtcHttpServerBundle } from "./webrtc_http_server_source_bundle.mjs";
// 파일 용도: v2.6.0 S05 ScenarioEngine cross-zone re-entry 후보와 schema 불변 경계를 검증한다.

import fs from "node:fs";
import process from "node:process";
import { extractCppFunctionBlock } from "./source_block_assertion_utils.mjs";

const failures = [];

const header = readText("include/analysis/re_entry_scenario.h");
const scenario = readText("src/analysis/re_entry_scenario.cpp");
const ruleEngine = readText("src/analysis/event_rule_engine.cpp");
const stateSmoke = readText("scripts/internal/analysis_state_smoke.cpp");
const replayShell = readText("scripts/internal/verify_va_replay_baselines.sh");
const replayRules = readText("test/fixtures/va_replay/re_entry_cross_zone_rules.json");
const replayExpected = readText("test/fixtures/va_replay/re_entry_cross_zone_expected.json");
const server = readWebRtcHttpServerBundle(readText);
const serverPages = readText("src/ingress/product_ui_server_pages.cpp");
const pageScripts = readText("src/ingress/product_ui_page_scripts.cpp");
const inventory = readText("docs/project-feature-test-inventory.md");
const videoDoc = readText("docs/video-analysis.md");
const uiGuide = readText("docs/ui-guide.md");
const configRef = readText("docs/config-reference.md");
const streamVerification = readText("docs/stream-verification.md");
const implementationManifest = JSON.parse(readText("test/fixtures/project_feature_implementation_evidence.json"));
const serverSh = readText("server.sh");

const definitionIds = ["UI-049","RULE-103","EVT-049","LAB-073","SAFE-056"];
const currentDefinitions = inventory.split(/\r?\n/).filter(line => definitionIds.includes(line.split("|")[1]?.trim())).join("\n");

check("현행 계약·기능 정의·검증 명령 연결", () => {
  const errors = validateFeatureDocumentation({
    document: videoDoc, identifiers: ["configured-zones"],
    command: "verify-v260-scenario-cross-zone-reentry", script: "verify_v260_scenario_cross_zone_reentry.mjs",
    featureIds: ["UI-049","EVT-049","LAB-073"], inventory, implementation: implementationManifest,
    verification: streamVerification, server: serverSh,
  });
  assert(errors.length === 0, errors.join("; "));
  // 독립 runtime 검사의 결속을 확인할 뿐 여기서 실행하거나 정적 검사로 대체하지 않는다.
  for (const [id, expectedCommand] of [["RULE-103","verify-ops-rules-roundtrip"],["SAFE-056","verify-vlm-queue-backpressure-stability"]]) {
    const rows = inventory.split(/\r?\n/).filter(line => line.split("|")[1]?.trim() === id);
    const entries = implementationManifest.items.filter(item => item.id === id);
    assert(rows.length === 1 && entries.length === 1 && entries[0].verifierEvidence?.command === expectedCommand,
      id + " 독립 실행 정의/명령 연결 누락 또는 중복");
  }
});

check("ReEntryScenario separates source and destination zones for configured-zones", () => {
  const scenarioEvaluateBlock = extractCppFunctionBlock(scenario, "ScenarioUpdate ReEntryScenario::Evaluate(");
  assert(scenarioEvaluateBlock.includes("update.confirmed = true;  // configured-zone re-entry confirmation"),
    "LAB-073 cross-zone update.confirmed product block readback mismatch");
  for (const snippet of [
    "std::string re_entry_mode{\"same-zone\"}",
    "std::vector<std::string> re_entry_zone_ids",
    "bool ConfiguredZoneMode() const",
    "bool SourceZoneAllowed",
    "bool EntryZoneAllowed",
    "bool IsRecentExitRecord",
  ]) {
    assertIncludes(header, snippet, "ReEntryScenario header");
  }
  for (const snippet of [
    "options_.re_entry_mode != \"configured-zones\"",
    "ConfiguredZoneMode()",
    "options_.re_entry_zone_ids",
    "EntryZoneAllowed(zone_state.current_zone)",
    "SourceZoneAllowed(zone_state.previous_zone)",
    "return &record;",
  ]) {
    assertIncludes(scenario, snippet, "ReEntryScenario implementation");
  }
});

check("stored rule scenario payload maps existing UI fields into runtime options", () => {
  for (const snippet of [
    "ParseStringField(scenario, \"reEntryMode\")",
    "ParseStringListFromFields(scenario, {\"reEntryZoneIds\"}, {\"reEntryZoneId\"})",
    "options.re_entry_mode",
    "options.re_entry_zone_ids",
  ]) {
    assertIncludes(ruleEngine, snippet, "EventRuleEngine re-entry parser");
  }
});

check("analysis state and replay baselines include A-to-B re-entry evidence", () => {
  for (const snippet of [
    "cross_zone_options.re_entry_mode = \"configured-zones\"",
    "cross_zone_options.re_entry_zone_ids = {\"restricted-b\"}",
    "Cross-zone ReEntry must emit when a track exits A and enters configured B inside the window",
    "ReEntryScenario emits configured cross-zone re-entry candidate",
  ]) {
    assertIncludes(stateSmoke, snippet, "analysis state smoke S05 case");
  }
  for (const snippet of [
    "re-entry-cross-zone",
    "re_entry_cross_zone_metadata.json",
    "re_entry_cross_zone_expected.json",
    "re_entry_cross_zone_rules.json",
  ]) {
    assertIncludes(replayShell, snippet, "VA replay S05 case");
  }
  assertIncludes(replayRules, "\"reEntryMode\": \"configured-zones\"", "cross-zone replay rules");
  assertIncludes(replayRules, "\"reEntryZoneIds\": [\"destination-zone\"]", "cross-zone replay rules");
  assertIncludes(replayExpected, "\"zoneId\": \"destination-zone\"", "cross-zone replay expected");
});

check("/ops/rules UI labels configured-zones as A-to-B review candidate", () => {
  for (const snippet of [
    "지정 영역 A→B 후보",
    "id=\"opsEventRuleReEntryModeSelect\"",
  ]) {
    assertIncludes(serverPages, snippet, "ops rules re-entry mode select");
  }
  for (const snippet of [
    "A→B 후보",
    "source zone 이탈 후 reEntryZoneIds destination 진입",
    "A→B 지정 영역",
  ]) {
    assertIncludes(pageScripts, snippet, "ops rules S05 UI copy");
    assertIncludes(pageScripts, "reEntryZoneIds", "UI-049 canonical product state");
    assertIncludes(pageScripts, "/ops/rules", "UI-049 canonical route obligation");
    assertIncludes(pageScripts, "configured-zones", "UI-049 canonical field obligation");
  }
});

check("docs and inventory track S05 without claiming full UI or longrun evidence", () => {
  for (const snippet of [
    "configured-zones",
    "A→B",
    "Event POST", "WebRTC", "SSE", "WS",
  ]) {
    assertIncludes(videoDoc, snippet, "video analysis S05 docs");
    assertIncludes(uiGuide, snippet, "UI guide S05 docs");
  }
  assertIncludes(configRef, "reEntryMode=configured-zones", "config reference scenario mode");
  assertIncludes(configRef, "reEntryZoneIds", "config reference destination zones");
  assertIncludes(streamVerification, "verify-v260-scenario-cross-zone-reentry", "stream verification S05 command");
  assertIncludes(serverSh, "verify-v260-scenario-cross-zone-reentry", "server.sh S05 command");
  assertIncludes(serverSh, "verify_v260_scenario_cross_zone_reentry.mjs", "server.sh S05 script target");
});

// 시나리오 옵션은 후보 선별에서 끝나야 한다. 실제 공통 생성과 전송 경로를 함께 읽는다.
check("configured and same-zone candidates share the existing event and metadata projections", () => {
  const block = extractCppFunctionBlock;
  const evaluate = block(scenario, "ScenarioUpdate ReEntryScenario::Evaluate(");
  const event = block(scenario, "AnalysisEvent ReEntryScenario::BuildEvent(");
  const fields = [...event.matchAll(/event\.(\w+)\s*=/g)].map(m => m[1]).sort();
  const expected = "box class_id event_type highlight_color highlight_duration_ms highlight_enabled label post_enabled rule_id scenario_name score track_id zone_id";
  assert(fields.join(" ") === expected && scenario.includes('kScenarioId = "re-entry";') &&
    event.includes("event.event_type = kScenarioId;") && event.includes("event.post_enabled = false;") &&
    event.includes("event.zone_id = zone_id;") && event.includes("event.scenario_name = kScenarioId;") &&
    !/options_|ConfiguredZoneMode|if\s*\(/.test(event), "configured mode changed event projection");
  const writes = evaluate.match(/update\.event\s*=\s*[^;]+;/g) || [];
  assert(writes.length > 0 && writes.every(s => /^update\.event = BuildEvent\(track_context, (previous_instance->)?zone_id\);$/.test(s)),
    "bypassed common re-entry event");
  const post = block(readText("src/analysis/event_post_dispatcher.cpp"), "void DispatchEventPosts(");
  const metadata = block(readText("src/analysis/va_runtime_metadata.cpp"), "VaRuntimeEvent BuildRuntimeEvent(");
  const wire = readText("src/ingress/va_metadata_application_service.cpp");
  const client = block(server, "std::string ClientViewEventsJson(");
  assert(post.includes("if (!event.post_enabled || event.post_url.empty())") &&
    metadata.includes("output.event_type = event.event_type;") && metadata.includes("output.zone_id = event.zone_id;") &&
    wire.includes("options.schema = analysis::kVaRuntimeMetadataSchema;") &&
    wire.includes("options.schema = analysis::kWebRtcVaMetadataSchema;") &&
    client.includes("AppendClientEventSummaryJson(out,") && client.includes("AppendClientViewIdentityJson(out, access);"),
    "lost shared dispatch, wire schema or scoped event summary");
  for (const part of [post, metadata, wire, client])
    assert(!/reEntry(?:Mode|ZoneId)|re_entry_(?:mode|zone_id)|configured-zones|re-entry/.test(part),
      "mode-specific external path");
});

check("S05 keeps event type, external schema, media path, and client exposure side effects absent", () => {
  for (const forbidden of [
    "cross-zone-re-entry",
    "Event POST payload 변경 완료",
    "WebRTC DataChannel schema 변경 완료",
    "SSE/WS metadata schema 변경 완료",
    "RTSP/WebRTC media path 변경 완료",
    "/client/api/re-entry-cross-zone",
    "30분 테스트 PASS 완료",
    "120분 테스트 PASS 완료",
  ]) {
    assert(!header.includes(forbidden) &&
      !scenario.includes(forbidden) &&
      !ruleEngine.includes(forbidden) &&
      !serverPages.includes(forbidden) &&
      !server.includes(forbidden) &&
      !pageScripts.includes(forbidden) &&
      !inventory.includes(forbidden) &&
      !currentDefinitions.includes(forbidden),
    `forbidden S05 snippet present: ${forbidden}`);
  }
});

if (failures.length > 0) {
  console.log("");
  console.log("== v2.6.0 S05 scenario cross-zone re-entry 실패 ==");
  for (const failure of failures) console.log(`- ${failure}`);
  process.exit(1);
}

console.log("");
console.log("[scope] uiFulltest: not-run-by-this-command; longrun30Or120: not-run-by-this-command");
console.log("== v2.6.0 S05 scenario cross-zone re-entry 통과 ==");
console.log("[summary] analysis_state=required va_replay=required ui_rule_marker=present schema_media_boundary=unchanged");

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function check(name, fn) {
  try {
    fn();
    console.log(`[pass] ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertIncludes(text, snippet, label) {
  assert(text.includes(snippet), `${label} missing snippet: ${snippet}`);
}
