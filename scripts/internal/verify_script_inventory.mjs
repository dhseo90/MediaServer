#!/usr/bin/env node
// 파일 용도: server.sh command dispatch, 문서 명령 참조, JS 옵션 검증 적용 범위를 정적 점검한다.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import { parseServerDispatches as parseFixedServerDispatches } from "./script_dispatch_parser.mjs";
import { validateVerificationDocumentation } from "./documentation_contract_lib.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Script inventory verification

Usage:
  ./server.sh verify-script-inventory

Checks:
  - server.sh command dispatch target exists and is executable
  - README/docs/scripts에 적힌 ./server.sh 명령이 실제 command와 일치
  - 추적 중인 scripts 파일이 server command, helper, example, env template 중 하나로 분류됨
  - 기능 inventory는 script 전체 목록을 중복 나열하지 않고 verify-script-inventory로 위임함
  - 사용자 노출 JS 스크립트의 옵션 검증 helper 적용 여부
`);
}

const checks = [];
const projectInventory = readText(path.join(rootDir, "docs/project-feature-test-inventory.md"));
const cmake = readText(path.join(rootDir, "CMakeLists.txt"));

check("dispatch parser recognizes explicit bash and node interpreters", () => {
  for (const [interpreter, expected] of [["", 1], ["bash ", 1], ["node ", 1], ["python ", 0]]) {
    const source = '  verify-example)\n    require_internal example.sh\n    exec ' + interpreter + '"${INTERNAL_DIR}/example.sh" "$@"\n    ;;';
    const actual = parseServerDispatches(source);
    assert(actual.length === expected && (!expected || actual[0].command === "verify-example" && actual[0].script === "example.sh"),
      `dispatch interpreter recognition failed: ${interpreter || "direct"}`);
  }
});

check("server.sh dispatch targets exist and are executable", () => {
  const dispatches = parseServerDispatches();
  assert(dispatches.length > 0, "server.sh dispatch command not found");
  for (const item of dispatches) {
    const target = path.join(rootDir, "scripts/internal", item.script);
    assert(fs.existsSync(target), `${item.command}: missing target script ${item.script}`);
    const mode = fs.statSync(target).mode;
    assert((mode & 0o111) !== 0, `${item.command}: target script is not executable ${item.script}`);
  }
});

check("documented server.sh commands resolve to dispatch table", () => {
  const commands = new Set(parseServerDispatches().map(item => item.command));
  // help는 내부 script dispatch가 아니라 server.sh 자체가 직접 처리한다.
  const server = readText(path.join(rootDir, "server.sh"));
  if (/"\$\{cmd\}" == "help"[^\n]*\]\]; then\n\s+usage\n/.test(server)) commands.add("help");
  const files = walkDocsAndScripts();
  const misses = [];
  for (const file of files) {
    const text = readText(file);
    // 정적 이름 뒤에 이어 붙인 미확정 명령도 완성된 dispatch로 인정하지 않는다.
    for (const match of text.matchAll(/\.\/server\.sh[ \t]+([a-zA-Z0-9_.-]+)(\$\{|["'\x60]\s*\+)?/g)) {
      const command = match[1];
      if (match[2] || !commands.has(command)) {
        misses.push(`${path.relative(rootDir, file)}: ${command}`);
      }
    }
  }
  assert(misses.length === 0, `unknown documented command(s):\n${misses.join("\n")}`);
});

check("tracked scripts are classified and referenced", () => {
  const dispatches = parseServerDispatches();
  const dispatchTargets = new Set(dispatches.map(item => path.join("scripts/internal", item.script)));
  const trackedScripts = gitLsFiles(["scripts"]).filter(fileExists);
  const trackedTextFiles = gitLsFiles([])
    // 종료 실행 기록은 등록 근거가 아니다. 보존·정리 여부로 분류가 바뀌면 안 된다.
    .filter(file => !file.startsWith("docs/release-artifacts/"))
    .filter(file => !file.startsWith("docs/archive/"))
    .filter(file => !/\.log(?:\.gz)?$/i.test(file))
    .filter(file => !/\.(png|jpe?g|mp4|onnx|pyc)$/i.test(file))
    .filter(file => !file.startsWith("build"))
    .filter(file => !file.startsWith("docs/assets/"));
  const texts = new Map();
  for (const file of trackedTextFiles) {
    try {
      texts.set(file, readText(path.join(rootDir, file)));
    } catch {
      // 바이너리나 플랫폼별 인코딩 파일은 텍스트 참조 스캔에서 제외한다.
    }
  }

  const pythonTargets = new Set(pythonReferences(texts, trackedScripts).references.map(row => row.target));
  const unclassified = [];
  for (const file of trackedScripts) {
    const basename = path.basename(file);
    const references = [];
    for (const [candidate, text] of texts.entries()) {
      if (candidate === file) continue;
      // 파일에 basename이 있으므로 전체 경로 검사로 추가 일치를 찾을 수 없다.
      // 아래에서는 존재 여부만 소비하므로 자기 자신이 아닌 첫 참조를 찾으면 중단한다.
      if (text.includes(basename)) {
        references.push(candidate);
        break;
      }
    }

    const classified =
      dispatchTargets.has(file) ||
      pythonTargets.has(file) ||
      file === "scripts/.media_server.env.example" ||
      file.startsWith("scripts/examples/") ||
      basename === "env_common.sh" ||
      basename === "script_arg_utils.mjs" ||
      basename.endsWith("_helpers.mjs") ||
      basename.endsWith("_helpers.sh") ||
      basename.endsWith("_lib.mjs") ||
      references.length > 0;
    if (!classified) {
      unclassified.push(file);
    }
  }
  assert(unclassified.length === 0, `unclassified or unreferenced script(s):\n${unclassified.join("\n")}`);
});

check("current standalone script instructions target tracked files", () => {
  const tracked = new Set(gitLsFiles(["scripts"]).filter(fileExists));
  for (const guide of ["docs/stream-verification.md", "docs/development-guide.md"]) {
    const text = readText(path.join(rootDir, guide));
    for (const match of text.matchAll(/\b(?:node(?: --test)?|bash|python3) (scripts\/internal\/[A-Za-z0-9_.-]+\.(?:mjs|cjs|js|sh|py))\b/g)) {
      assert(tracked.has(match[1]), `${guide}: missing standalone script target ${match[1]}`);
    }
  }
});

check("project inventory delegates script file inventory to this verifier", () => {
  for (const phrase of [
    "## Script Inventory Boundary",
    "`./server.sh verify-script-inventory`가 전용 검증 기준",
    "script 파일 하나하나를",
    "기능 row로 다시 나열하지 않습니다",
  ]) {
    assert(projectInventory.includes(phrase), `project inventory missing script boundary phrase: ${phrase}`);
  }
});

check("project inventory maps verifier families without duplicating dispatch details", () => {
  for (const phrase of [
    "## Verifier Coverage Map",
    "verify-script-inventory",
    "기준표 작성 완료",
    "실행 증거 아님",
    "coverage 대조 전에는 `테스트 있음`, `UI 있음`, `완료`라고 보고하지 않습니다.",
  ]) {
    assert(projectInventory.includes(phrase), `project inventory missing verifier coverage phrase: ${phrase}`);
  }
});

check("CMake does not define a separate untracked CTest registry", () => {
  const forbidden = /\b(enable_testing|add_test|CTest)\b/g;
  const matches = [...cmake.matchAll(forbidden)].map(match => match[0]);
  assert(matches.length === 0, `CMake test registry exists but is not inventoried:\n${[...new Set(matches)].join("\n")}`);
});

check("test entry scripts are reachable from test_all", () => {
  const testAll = readText(path.join(rootDir, "scripts/internal/test_all.sh"));
  const entries = [
    "scripts/internal/test_external_access.sh",
    "scripts/internal/test_external_source_reachability.sh",
    "scripts/internal/test_rule_registry.sh",
  ];
  const missing = [];
  for (const entry of entries) {
    if (!testAll.includes(entry)) {
      missing.push(entry);
    }
  }
  assert(missing.length === 0, `test entry script(s) are not reachable from test_all:\n${missing.join("\n")}`);
});

check("auth verifier has no hardcoded test password defaults", () => {
  const authWorkflow = readText(path.join(rootDir, "scripts/internal/verify_auth_workflow.sh"));
  const streamVerification = readText(path.join(rootDir, "docs/stream-verification.md"));
  const uiGuide = readText(path.join(rootDir, "docs/ui-guide.md"));
  const agents = readText(path.join(rootDir, "AGENTS.md"));
  for (const [label, text] of [
    ["verify_auth_workflow.sh", authWorkflow],
    ["docs/stream-verification.md", streamVerification],
    ["docs/ui-guide.md", uiGuide],
    ["AGENTS.md", agents],
  ]) {
    assert(!/qweasd0-|wrong-qweasd/i.test(text), `${label}: hardcoded auth verifier password remains`);
  }
  const documentationErrors = validateVerificationDocumentation({agents, verification: streamVerification});
  assert(documentationErrors.length === 0, documentationErrors.join('; '));
  assert(authWorkflow.includes('recording_auth_preparation.sh') && authWorkflow.includes('auth_generate_passwords'), 'auth workflow missing isolated credential bootstrap');
  const preparation=readText(path.join(rootDir,'scripts/internal/recording_auth_preparation.mjs'));
  const passwordGenerator=readText(path.join(rootDir,'scripts/internal/test_password.mjs'));
  assert(preparation.includes('generateTestPassword()') && passwordGenerator.includes('randomInt(group.length)') &&
    preparation.includes("['-q','--config','-']"), 'auth preparation missing CSPRNG/stdin transport boundary');
  assert(!authWorkflow.includes('require_auth_secret_env'), 'auth workflow still requires operator secrets');
  assert(fs.existsSync(path.join(rootDir,'scripts/internal/recording_auth_preparation.test.mjs')), 'auth behavioral selftest missing');
});

check("VA EventRecord dispatch verifier fails early and dispatches every poll by default", () => {
  const vaEvents = readText(path.join(rootDir, "scripts/internal/verify_va_tracking_events.sh"));
  const streamVerification = readText(path.join(rootDir, "docs/stream-verification.md"));
  for (const phrase of [
    'DISPATCH_EVERY_N="${MEDIA_SERVER_VERIFY_VA_EVENTS_DISPATCH_EVERY_N:-}"',
    'if [[ "${DISPATCH_RECORDS}" == "1" ]]; then',
    "DISPATCH_EVERY_N=1",
    "EventRecord storage is disabled",
    "EventRecord storage enabled",
    "EventRecord storage disabled during dispatch verification",
  ]) {
    assert(vaEvents.includes(phrase), `verify_va_tracking_events.sh missing EventRecord dispatch guard: ${phrase}`);
  }
  for (const phrase of [
    "verify-va-events --dispatch-records",
    "모든 poll을",
    "storage가 꺼져 있으면 긴 polling 전에 실패합니다",
  ]) {
    assert(streamVerification.includes(phrase), `stream verification docs missing EventRecord dispatch wording: ${phrase}`);
  }
});

check("critical verifier pass output avoids grouped feature-result wording", () => {
  const forbiddenSnippets = [
    "adaptive input-size downshift/fallback 검증",
    "SSE metadata schema/tracks/events/scenarios 확인",
    "ICE candidate 수집/정책 확인",
    "trackingClasses category/all/mixed/direct/alias 정책 확인",
    "카테고리별 presence 이벤트 확인",
    "Profile/Rule 카테고리 저장·복원 확인",
    "ObjectTracker IoU/distance/direction/class association scoring",
    "TrackStateManager, TrackHealth, Appearance extractor/fallback, cleanup limits",
    "SceneContextBuilder zone/line/dwell/channel/vaRule scoping",
    "EventManager lifecycle/cooldown/dedup/cleanup",
    "ScenarioEngine and IntrusionDwellScenario phase/dedup/re-entry/cleanup",
    "ReEntryScenario exit/re-entry/cooldown/window",
    "WrongDirectionScenario allowed/raw direction/cooldown",
    "IntrusionAfterLineCrossingScenario line/zone/dwell/dedup/window",
    "LoiteringScenario dwell/trajectory/radius/dedup/exit",
    "ZoneOccupancyScenario occupancy/dwell/representative/dedup/zone-filter",
    "EventStorage archive query/compaction",
    "Event recorder snapshot/clip media hooks",
    "VaRuntimeMetadata builder/schema/WebRTC compatibility",
    "Pass(\"VaMetadata subscription filters\")",
    "POST payload schema, 실패 카운터, cooldown 검증",
    "POST endpoint recovery 후 실패/성공 counter 검증",
    "EventStorage corrupt/partial JSON Lines recovery policy 검증",
    "line-crossing forward/reverse 분할",
    "PASS/FAIL/NOT RUN/미확인",
    "NO_EVIDENCE",
    "browserUiTest: NOT RUN",
    "eventOccurrenceReview: NOT RUN",
    "[pass] ops-rules-roundtrip",
    "[pass] ops-scenario-presets",
    "[pass] scenario-preset-ui",
    "[pass] ops-rule-relationships",
    "[pass] ops-rules-native-smoke",
    "[pass] auth-scope-picker",
    "[pass] ops-event-records-scope",
    "[pass] ops-events evidence controls rendered",
    "[pass] lab event-storage evidence policy",
    "[pass] lab event evidence zip bundle",
    "[pass] lab event-records populated fixture",
    "[pass] lab event-records evidence filter",
    "[pass] ops events API includes populated record and evidence policy",
    "[pass] ops-source-lifecycle",
    "[pass] VA metadata replay baselines:",
    "[pass] ops-api-contract: runtime/rules/events product endpoints available",
    "[pass] client-api-views: sensitive source/debug fields omitted",
    "[pass] WebRTC video track / ICE connected / DataChannel metadata sync 진단 확인",
    "WebRTC metadata tracks/events arrays 확인",
    "WebSocket handshake/open 확인",
    "WebSocket unsubscribe/status control ack 확인",
    "WebSocket reset control ack 및 기본값 복원 확인",
    "[pass] tracker stability 반복 요약 생성",
    "[pass] initial relationship graph:",
    "[pass] with-fixture relationship graph:",
    "[pass] negative route matrix HTTP status smoke",
    "[pass] ONVIF probe error wording fixture matrix",
    "[pass] ONVIF probe error wording redaction",
    "[pass] ONVIF SOAP Fault/malformed fixture matrix",
    "[pass] ONVIF SOAP Fault/malformed redaction",
    "[pass] ONVIF SOAP fault/malformed scenario",
    "[pass] ONVIF SOAP fault/malformed redaction scenario",
    "[pass] ONVIF auth injection loopback smoke",
    "[pass] ONVIF credential provider skeleton smoke",
    "[pass] ONVIF SOAP parser service/profile/stream smoke",
    "[pass] ONVIF RTSPS import draft smoke",
    "[pass] ONVIF probe adapter action/sanitization smoke",
    "[pass] ONVIF local simulator fixture smoke",
    "[pass] ONVIF HTTP/HTTPS SOAP transport smoke",
    "[pass] ONVIF HTTPS transport failure matrix",
    "[pass] ops sources UI renders and copies ONVIF URLs",
    "[pass] ops sources UI renders ONVIF channel copy controls",
    "[pass] ops sources UI copies ONVIF source URL to clipboard",
    "[pass] ops sources API preserved ONVIF source fields",
    "[pass] ops views API preserved ONVIF PublishedView fields",
    "[pass] ops rules UI renders and copies ONVIF URLs",
    "[pass] ops rules UI renders ONVIF VA rule copy controls",
    "[pass] ops rules UI copies ONVIF VA rule URL to clipboard",
    "[pass] client API redacts ONVIF source locator",
    "[pass] onvif-probe-draft response omits credential, endpoint, raw SOAP, and raw diagnostics",
    "[pass] onvif-probe-draft rejects malformed and unsafe route payloads",
    "[pass] onvif-import-draft response omits credential, endpoint, and raw diagnostics",
    "[pass] onvif-import-draft rejects malformed and unsafe route payloads",
    "[pass] ONVIF TLS fixture smoke coverage",
    "[pass] ONVIF credential reference redaction coverage",
    "[pass] onvif-probe-draft response contract",
    "[pass] onvif-import-draft response contract",
    "[pass] ONVIF field smoke redaction checklist content",
    "[pass] ONVIF field smoke redaction forbidden literals absent",
    "[pass] ONVIF field smoke sample bundle content",
    "[pass] ONVIF field smoke sample bundle redaction",
    "[pass] client view detail redacts RTSP locator and ONVIF details",
    "[pass] ONVIF field smoke redaction checklist has required document sections",
    "[pass] ONVIF field smoke redaction checklist defines shareable and forbidden artifact values",
    "[pass] ONVIF field smoke redaction checklist defines operator and artifact checklist fields",
    "[pass] ONVIF field smoke redaction checklist defines gate decision fields",
    "[pass] ONVIF field smoke redaction checklist defines sanitized failure wording",
    "[pass] ONVIF field smoke redaction checklist names required verification commands",
    "[pass] ONVIF field smoke redaction checklist has at least 10 actionable items",
    "[pass] ONVIF field smoke sample bundle manifest and summary schemas match",
    "[pass] ONVIF field smoke sample bundle required wording terms are present",
    "[pass] ONVIF field smoke sample bundle omits synthetic credential sentinel",
    "[pass] ONVIF field smoke sample bundle omits documentation endpoint literals",
    "[pass] ONVIF field smoke sample bundle omits RTSP locator literals",
    "[pass] ONVIF field smoke sample bundle omits RTSPS locator literals",
    "[pass] ONVIF field smoke sample bundle omits HTTP endpoint literals",
    "[pass] ONVIF field smoke sample bundle omits HTTPS endpoint literals",
    "[pass] ONVIF field smoke sample bundle omits auth header and cookie literals",
    "[pass] ONVIF field smoke sample bundle omits raw SOAP and diagnostic JSON literals",
    "[pass] browser ops-events populated screenshot:",
    "[pass] browser ops-events controls width=",
    "[pass] ONVIF TLS transport policy document",
    "[pass] ONVIF TLS fixture harness design document",
    "[pass] ONVIF TLS policy links support matrix entry",
    "[pass] ONVIF credential reference policy document",
    "[pass] ONVIF credential store integration design",
    "[pass] ONVIF credential provider interface skeleton",
    "[pass] ONVIF credential policy is linked from live support document",
    "[pass] ONVIF auth design references auth injection loopback verifier",
    "[pass] ONVIF auth design references in-memory fixture provider",
    "[pass] ONVIF protocol matrix references auth loopback verifier",
    "[pass] ONVIF draft API smoke forbids credentialRef in response",
    "[pass] ONVIF draft API smoke forbids synthetic credential value in response",
    "[pass] ONVIF field probe exposes credential reference boolean only",
    "[pass] ONVIF persistent credential store policy decision",
    "[pass] ONVIF credential provider status and auth scheme codes are stable",
    "[pass] ONVIF RTSPS import draft response redacts credential reference and duplicate stream URI",
    "[pass] ONVIF probe adapter performs GetServices before profile and stream URI actions",
    "[pass] ONVIF probe adapter redacts credential reference and endpoint from failure summary",
    "[pass] ONVIF HTTPS SOAP transport sends service request line and SOAPAction",
    "[pass] ONVIF fixture contract requires credentialRef instead of plaintext secret",
    "[pass] ONVIF SOAP parser extracts Media2 profile token/name/api",
    "[pass] ONVIF SOAP parser extracts Media2 profile encoding/resolution/fps",
    "[pass] ONVIF SOAP parser extracts Media profile resolution/fps",
    "no TensorRT/OpenVINO references",
    ": tables=",
    "-detail-audit: detail=",
    "forbidden=0, textLength=",
    "accountItems=",
    "brand=${",
    "navWidth=",
    "accountTop=",
    "tiles=${",
    "selected=${",
    "active=${",
    ", overflow=",
    ": overflow=",
    "hintHeight=",
    "toolHeight=",
    "[pass] ops users scope picker controls rendered",
    "[pass] browser auth scope picker width=",
    "[pass] release bundle dry-run:",
    "[pass] release bundle candidates:",
    "[pass] release bundle dry-run summary:",
    "[pass] release bundle dry-run cleanup complete",
    "[pass] UI visual artifact maintenance:",
    "[pass] manual UI full-test seed applied to throwaway registry",
    "[pass] manual UI full-test seed dry-run",
  ];
  const files = [
    ...gitLsFiles(["scripts/internal"]).filter(fileExists),
    ...gitLsFiles(["docs"]).filter(fileExists),
    "AGENTS.md",
  ].filter(file => !/\.(png|jpe?g|mp4|onnx|pyc)$/i.test(file));
  // 입력은 매번 읽고, 불변 문구 패턴만 이 callback 안에서 한 번 구성한다.
  const findLiterals = makeLiteralMatcher(forbiddenSnippets);
  const violations = [];
  for (const file of files) {
    if (file === "scripts/internal/verify_script_inventory.mjs") {
      continue;
    }
    const text = readText(path.join(rootDir, file));
    let found = findLiterals(text);
    // PASS 문구 정책은 Python 키워드 인자 문법 자체를 금지하지 않는다.
    // 문자열/주석/f-string 및 해석 불가 입력은 기존 검출을 유지한다.
    if (found.size > 0 && file.endsWith(".py")) {
      found = findLiterals(pythonNonOutputKeywordText(text));
    }
    for (const snippet of forbiddenSnippets) {
      if (found.has(snippet)) {
        violations.push(`${file}: ${snippet}`);
      }
    }
  }
  assert(violations.length === 0, `grouped feature-result wording remains:\n${violations.join("\n")}`);
});

check("user-facing JS option parsers reject unknown options", () => {
  const strictScripts = [
    "run_ops_evidence_retention_cleanup.mjs",
    "archive_rc_gate_artifact.mjs",
    "manage_ui_visual_artifacts.mjs",
    "write_ui_visual_baseline_comment.mjs",
    "write_ui_visual_qa_issue_links.mjs",
    "write_rc_release_checklist.mjs",
    "write_dependency_notice.mjs",
    "write_dependency_snapshot.mjs",
    "write_source_offer_checklist.mjs",
    "verify_bundle_distribution_policy.mjs",
    "verify_release_metadata_consistency.mjs",
    "verify_release_evidence_index.mjs",
    "verify_v190_entry_baseline_report.mjs",
    "verify_feature_scope_decision_gate.mjs",
    "verify_post_release_reconciliation.mjs",
    "verify_release_closeout_helper.mjs",
    "prepare_manual_ui_fulltest_seed.mjs",
    "verify_actions_security.mjs",
    "verify_ci_local_gate_parity.mjs",
    "verify_release_bundle_dry_run.mjs",
    "verify_runtime_model_bundle_rc_rehearsal.mjs",
    "verify_reid_advanced_tracking_experiment.mjs",
    "verify_oc_sort_benchmark_boundary.mjs",
    "verify_bot_sort_deepsort_research_boundary.mjs",
    "verify_public_repo_readiness.mjs",
    "verify_public_repo_readiness_contract.mjs",
    "verify_integrator_contract_artifact.mjs",
    "detect_vlm_pc_capability.mjs",
    "verify_vlm_selection_decision.mjs",
    "verify_vlm_pc_capability_detector.mjs",
    "recommend_vlm_model.mjs",
    "verify_vlm_recommendation_engine.mjs",
    "verify_vlm_install_connection_scope_gate.mjs",
    "vlm_install_connection_dry_run.mjs",
    "verify_vlm_install_connection_dry_run.mjs",
    "verify_vlm_install_connection_ui.mjs",
    "verify_vlm_profile_storage.mjs",
    "verify_vlm_runtime_opt_in_contract.mjs",
    "verify_vlm_local_runtime_smoke.mjs",
    "verify_vlm_cloud_provider_field_smoke_gate.mjs",
    "verify_vlm_queue_backpressure_stability.mjs",
    "verify_v300_vlm_feature_queue.mjs",
    "verify_v300_feature_only_retention.mjs",
    "verify_v300_search_dsl_query_convert.mjs",
    "verify_v300_feature_search_index.mjs",
    "verify_v300_ops_events_ui.mjs",
    "verify_v300_retention_pin_cleanup.mjs",
    "verify_v310_replay_timeline_ui.mjs",
    "verify_v310_client_safe_event_digest.mjs",
    "verify_v310_scoped_integrator_search_api.mjs",
    "verify_v310_operator_feature_correction.mjs",
    "verify_v310_optional_vector_search.mjs",
    "verify_v310_retention_export_hardening.mjs",
    "verify_v320_resolution_state_contract.mjs",
    "verify_v320_unified_ops_events_workspace.mjs",
    "verify_v320_evidence_quality_layer.mjs",
    "verify_v320_source_reliability_context.mjs",
    "verify_v320_source_reliability_runtime_sample.mjs",
    "verify_v320_ai_review_quality_context.mjs",
    "verify_v320_operator_resolution_flow.mjs",
    "verify_v320_action_readiness_checklist.mjs",
    "verify_v320_client_safe_resolution_digest.mjs",
    "verify_v320_resolution_search_metrics.mjs",
    "verify_v320_stabilization_release_readiness.mjs",
    "verify_v330_source_registry_snapshot_identity.mjs",
    "verify_v330_source_onboarding_quality_summary.mjs",
    "verify_v330_reliability_timeline_health_history.mjs",
    "verify_v330_incident_source_correlation_layer.mjs",
    "verify_v330_operator_recheck_recovery_queue.mjs",
    "verify_v330_client_safe_source_status_digest.mjs",
    "verify_v330_operator_runbook_reliability_handoff.mjs",
    "verify_v330_source_reliability_search_metrics.mjs",
    "verify_v330_ops_backup_recovery_source_handoff.mjs",
    "verify_v330_stabilization_release_readiness.mjs",
    "verify_v340_entry_baseline.mjs",
    "verify_v340_continuity_drill_contract.mjs",
    "verify_v340_recovery_candidate_package.mjs",
    "verify_v340_staging_restore_validation_harness.mjs",
    "verify_v340_source_health_replay_drift_diff.mjs",
    "verify_v340_ops_continuity_drill_workspace_ui.mjs",
    "verify_v340_approval_gated_recovery_checklist_audit.mjs",
    "verify_v340_client_safe_maintenance_digest.mjs",
    "verify_v340_drill_evidence_export_cleanup_manifest.mjs",
    "verify_v340_field_bridge_condition_gates.mjs",
    "verify_v340_stabilization_release_readiness.mjs",
    "verify_v350_entry_baseline.mjs",
    "verify_v350_live_operations_graph_contract.mjs",
    "verify_v350_operations_command_plan_contract.mjs",
    "verify_v350_incident_to_command_handoff.mjs",
    "verify_v350_staged_change_plan_impact_preview.mjs",
    "verify_v350_ops_command_workspace_ui.mjs",
    "verify_v350_drill_run_ledger_plan_comparison.mjs",
    "verify_v350_client_impact_forecast.mjs",
    "verify_v350_client_safe_operations_notice.mjs",
    "verify_v350_operations_export_bundle_handoff_map.mjs",
    "verify_v350_field_evidence_intake.mjs",
    "verify_v350_vlm_assisted_ops_explanation.mjs",
    "verify_v350_stabilization_release_readiness.mjs",
    "verify_v380_entry_baseline.mjs",
    "verify_v380_ops_action_route_boundary.mjs",
    "verify_v380_action_capability_contract.mjs",
    "verify_v380_action_request_ledger_contract.mjs",
    "verify_v380_approval_decision_gate.mjs",
    "verify_v380_action_readiness_preflight.mjs",
    "verify_v380_source_recheck_action_pilot.mjs",
    "verify_v380_client_notice_draft_queue.mjs",
    "verify_v380_rule_draft_action_package.mjs",
    "verify_v380_ops_action_control_workspace_ui.mjs",
    "verify_v380_client_safe_action_notice_preview.mjs",
    "verify_v380_outcome_observer_reconciliation.mjs",
    "verify_v380_action_receipt_bundle.mjs",
    "verify_v380_field_connector_evidence_package.mjs",
    "verify_v380_default_off_action_explanation.mjs",
    "verify_v380_stabilization_release_readiness.mjs",
    "verify_v390_entry_baseline.mjs",
    "verify_v390_feature_completion_inventory.mjs",
    "verify_v390_user_review_gate.mjs",
    "verify_v390_evidence_test_gate_prep.mjs",
    "verify_v390_server_longrun.mjs",
    "verify_v390_server_longrun_runner_contract.mjs",
    "verify_v390_longrun_evidence_measurement_contract.mjs",
    "verify_v390_ui_automation.mjs",
    "verify_v390_ui_automation_report.mjs",
    "verify_v390_ui_automation_runner_contract.mjs",
    "verify_v390_ui_automation_coverage.mjs",
    "verify_v390_ui_automation_coverage_contract.mjs",
    "verify_ui_fulltest_evidence_policy_v4.mjs",
    "verify_ui_fulltest_evidence_policy_v4_contract.mjs",
    "verify_v390_ui_automation_report_replay_guard_contract.mjs",
    "verify_v390_test_acceptance_bundle.mjs",
    "verify_v390_test_acceptance_bundle_contract.mjs",
    "verify_v390_full_suite_eligibility_contract.mjs",
    "verify_v390_current_ui_evidence_contract.mjs",
    "verify_v390_truthfulness_status_vocabulary.mjs",
    "verify_v390_final_evidence_integrity.mjs",
    "verify_v390_final_evidence_integrity_contract.mjs",
    "verify_v390_longrun_runner_role_alignment.mjs",
    "verify_v390_onvif_credential_provider_status.mjs",
    "verify_v390_onvif_live_import_persist_decision.mjs",
    "verify_v390_cmake_internal_target_separation.mjs",
    "verify_v390_stable_contract_leaf_boundary.mjs",
    "verify_v390_product_ui_principal_view_boundary.mjs",
    "verify_v390_source_request_parser_owner.mjs",
    "verify_v390_vlm_rule_suggestion_draft_bridge.mjs",
    "verify_v390_vlm_incident_rule_provenance.mjs",
    "verify_v390_vlm_evaluation_promotion_guard.mjs",
    "verify_v390_vlm_promotion_trust_boundary.mjs",
    "verify_v390_backup_recovery_handoff_validation.mjs",
    "verify_v390_action_execution_deferral_decision.mjs",
    "verify_v390_conditional_field_ai_decisions.mjs",
    "verify_v390_structure_stabilization_handoff.mjs",
    "verify_v390_stabilization_release_readiness.mjs",
    "verify_v370_entry_baseline.mjs",
    "verify_v370_site_source_group_contract.mjs",
    "verify_v370_site_aware_source_registry_projection.mjs",
    "verify_v370_site_health_rollup.mjs",
    "verify_v370_site_impact_graph.mjs",
    "verify_v370_site_simulation_input_pack.mjs",
    "verify_v370_cross_site_safe_apply_readiness.mjs",
    "verify_v370_runbook_template_contract.mjs",
    "verify_v370_runbook_instance_ledger.mjs",
    "verify_v370_approval_ticket_workflow.mjs",
    "verify_v370_site_operations_workspace_ui.mjs",
    "verify_v370_client_notice_by_site_view_group.mjs",
    "verify_v370_rule_va_what_if_by_site.mjs",
    "verify_v370_field_evidence_attachment.mjs",
    "verify_v370_limited_safe_execution_pilot.mjs",
    "verify_v370_outcome_reconciliation.mjs",
    "verify_v370_export_handoff_bundle.mjs",
    "verify_v370_stabilization_release_readiness.mjs",
    "verify_v360_entry_baseline.mjs",
    "verify_v360_simulation_input_contract.mjs",
    "verify_v360_operations_simulation_run_contract.mjs",
    "verify_v360_command_plan_dry_run_simulator.mjs",
    "verify_v360_source_rule_impact_diff.mjs",
    "verify_v360_safe_apply_readiness_gate.mjs",
    "verify_v360_ops_simulation_workspace_ui.mjs",
    "verify_v360_simulation_run_ledger_comparison.mjs",
    "verify_v360_client_notice_preview.mjs",
    "verify_v360_rule_va_what_if_replay_pack.mjs",
    "verify_v360_simulation_export_bundle.mjs",
    "verify_v360_field_evidence_simulation_adapter.mjs",
    "verify_v360_vlm_assisted_simulation_explanation.mjs",
    "verify_v360_stabilization_release_readiness.mjs",
    "verify_external_turn_whep_field_gate.mjs",
    "verify_vlm_runtime_status_ui.mjs",
    "verify_vlm_evaluation_result_workflow.mjs",
    "verify_vlm_review_action_workflow.mjs",
    "verify_vlm_privacy_transfer_guard.mjs",
    "evaluate_vlm_harness.mjs",
    "verify_vlm_evaluation_harness.mjs",
    "verify_vlm_event_evidence_extraction.mjs",
    "verify_vlm_observation_sidecar.mjs",
    "generate_vlm_event_explanation.mjs",
    "verify_vlm_event_explanation_hints.mjs",
    "verify_vlm_ops_event_review_ui.mjs",
    "verify_vlm_summary_search_candidates.mjs",
    "verify_vlm_rule_suggestion_candidates.mjs",
    "verify_vlm_rule_suggestion_draft_workflow.mjs",
    "verify_vlm_test_rehearsal.mjs",
    "verify_vlm_closeout_readiness.mjs",
    "verify_code_comments.mjs",
    "verify_docs_links.mjs",
    "verify_project_feature_test_inventory.mjs",
    "verify_manual_ui_evidence.mjs",
    "verify_ui_fulltest_one_shot.mjs",
    "verify_ops_client_ui_smoke.mjs",
    "verify_ui_blocking_dialog_policy.mjs",
    "verify_product_shell_examples.mjs",
    "verify_runtime_dashboard_longrun_template.mjs",
    "verify_runtime_media_longrun_trigger_matrix.mjs",
    "verify_ui_copy_matrix.mjs",
    "verify_ui_copy_i18n_parity.mjs",
    "verify_ui_release_baseline_approval_log.mjs",
    "verify_ops_ui_click_e2e.mjs",
    "verify_ops_tables_layout.mjs",
    "verify_ops_rules_embed_smoke.mjs",
    "verify_ops_rules_roundtrip.mjs",
    "verify_ops_route_boundaries.mjs",
    "verify_ops_rule_relationships.mjs",
    "verify_ops_event_records_scope.mjs",
    "verify_fixture_cleanup_contracts.mjs",
    "verify_flaky_verifier_stabilization.mjs",
    "verify_ops_source_lifecycle.mjs",
    "verify_ops_backup_restore_dry_run.mjs",
    "verify_ops_scenario_presets.mjs",
    "verify_onvif_ops_sources_ui_roundtrip.mjs",
    "verify_onvif_protocol_support_matrix.mjs",
    "verify_onvif_rtsps_draft_policy.mjs",
    "verify_onvif_https_soap_transport_design.mjs",
    "verify_onvif_https_tls_fixture.mjs",
    "verify_onvif_auth_injection_design.mjs",
    "verify_onvif_ws_discovery_ux.mjs",
    "verify_onvif_unsupported_api_guard.mjs",
    "verify_onvif_field_smoke_redaction.mjs",
    "verify_onvif_field_smoke_gate.mjs",
    "verify_onvif_field_http_probe.mjs",
    "verify_onvif_closed_loopback_failure_matrix.mjs",
    "verify_onvif_probe_profile_variants.mjs",
    "verify_onvif_synthetic_vendor_fixture_pack.mjs",
    "verify_onvif_field_smoke_sample_bundle.mjs",
    "verify_onvif_tls_transport_policy.mjs",
    "verify_onvif_credential_reference_policy.mjs",
    "verify_onvif_probe_error_wording_matrix.mjs",
    "verify_onvif_soap_fault_matrix.mjs",
    "verify_onvif_no_device_suite.mjs",
    "verify_onvif_no_device_mode.mjs",
    "verify_onvif_no_device_completion.mjs",
    "verify_webrtc_va_metadata.mjs",
    "verify_ws_va_metadata.mjs",
  ];
  for (const script of strictScripts) {
    const text = readText(path.join(rootDir, "scripts/internal", script));
    assert(text.includes("script_arg_utils.mjs"), `${script}: missing script_arg_utils import`);
    assert(text.includes("assertKnownOptions"), `${script}: missing assertKnownOptions`);
  }
});

let pass = 0;
let fail = 0;
for (const item of checks) {
  try {
    item.fn();
    pass += 1;
    console.log(`[pass] ${item.name}`);
  } catch (error) {
    fail += 1;
    console.log(`[fail] ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
    if (rawArgs.includes("--fail-fast")) break;
  }
}

console.log("");
console.log("== Script inventory verification summary ==");
console.log(`- pass: ${pass}`);
console.log(`- fail: ${fail}`);
if (fail > 0) process.exit(1);

function check(name, fn) {
  checks.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readText(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function gitLsFiles(args) {
  return execFileSync("git", ["ls-files", ...args], {
    cwd: rootDir,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .filter(Boolean);
}

function fileExists(file) {
  return fs.existsSync(path.join(rootDir, file));
}

function parseServerDispatches(server = readText(path.join(rootDir, "server.sh"))) {
  return parseFixedServerDispatches(server);
}

function walkDocsAndScripts() {
  return gitLsFiles(["README.md", "docs", "scripts"])
    .filter(fileExists)
    .filter(file => /\.(md|sh|mjs|py)$/.test(file))
    .map(file => path.join(rootDir, file));
}

// 실제 module import는 실행하지 않는다. 입력은 기존 허용 텍스트/추적 대상뿐이다.
function pythonReferences(texts, tracked) {
  const safe = [...texts].filter(([file]) => file.endsWith('.py') && fileExists(file) &&
    fs.lstatSync(path.join(rootDir, file)).isFile() && !fs.lstatSync(path.join(rootDir, file)).isSymbolicLink());
  return JSON.parse(execFileSync('python3', [path.join(scriptDir, 'script_inventory_python_refs.py')], {
    input: JSON.stringify({texts: Object.fromEntries(safe), tracked}), encoding: 'utf8', timeout: 5000,
    maxBuffer: 16 * 1024 * 1024,
  }));
}

function pythonNonOutputKeywordText(text) {
  return JSON.parse(execFileSync('python3', [path.join(scriptDir, 'script_inventory_python_refs.py')], {
    input: JSON.stringify({a12Text: text}), encoding: 'utf8', timeout: 5000,
    maxBuffer: 16 * 1024 * 1024,
  })).searchText;
}

// String.includes와 같은 UTF-16 literal 의미. lookahead로 겹치는 시작점도 검색한다.
// 같은 시작점의 긴 문구를 먼저 잡고 그 접두사들을 복원해 짧은 문구를 놓치지 않는다.
function makeLiteralMatcher(literals) {
  const unique = [...new Set(literals)].sort((a, b) => b.length - a.length);
  if (unique.length === 0) return () => new Set();
  const prefixes = new Map(unique.map(value => [value, unique.filter(prefix => value.startsWith(prefix))]));
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?=(${unique.map(escape).join("|")}))`, "g");
  return text => {
    const found = new Set();
    for (const match of text.matchAll(pattern)) {
      for (const prefix of prefixes.get(match[1])) found.add(prefix);
    }
    return found;
  };
}
