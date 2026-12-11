#!/usr/bin/env node
// 파일 용도: REVIEW4-62/65 사용자용 무옵션 launcher 네 개의 위임·금지 인자·조건부 120분 계약을 검증한다.

import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { classifyLongrun120ChangedAreas } from "./v390_longrun_evidence_measurement_lib.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const compactResultWriter = path.join(scriptDir, "write_user_test_result_artifacts.mjs");
const temporaryRoots = [];
const checks = [];

if (process.argv.length !== 2) {
  console.error("사용법: ./server.sh verify-v390-user-test-launchers-contract");
  process.exit(64);
}

process.on("exit", () => {
  for (const target of temporaryRoots) fs.rmSync(target, { recursive: true, force: true });
});

const launchers = [
  { file: "test_server_30min.sh", suite: "server-30", command: "./test_server_30min.sh" },
  { file: "test_server_120min.sh", suite: "server-120", command: "./test_server_120min.sh" },
  { file: "test_ui.sh", suite: "ui", command: "./test_ui.sh" },
  { file: "test_release.sh", suite: "release", command: "./test_release.sh" },
];
const commonSource = read("scripts/internal/user_test_launcher_common.sh");
const bundleSource = read("scripts/internal/verify_v390_test_acceptance_bundle.mjs");
const longrunSource = read("scripts/internal/verify_v390_server_longrun.mjs");
const currentVersion = read("VERSION").trim();
const currentTag = `v${currentVersion}`;

check("four root launchers are executable zero-option entrypoints", () => {
  for (const item of launchers) {
    const fullPath = path.join(rootDir, item.file);
    assert(fs.existsSync(fullPath), `missing ${item.file}`);
    assert((fs.statSync(fullPath).mode & 0o111) !== 0, `${item.file} is not executable`);
    const source = read(item.file);
    assertIncludes(source, `media_server_run_user_test "${item.suite}" "$@"`, item.file);
    const rejected = spawnSync(fullPath, ["--forbidden-option"], {
      cwd: rootDir,
      env: contractEnv(),
      encoding: "utf8",
      maxBuffer: 4 * 1024 * 1024,
    });
    assert(rejected.status === 64, `${item.file} did not reject arguments with exit 64`);
    assert(`${rejected.stdout}\n${rejected.stderr}`.includes(`사용법: ${item.command}`), `${item.file} usage mismatch`);
  }
});

check("common launcher owns output, contract preflight, sanitization, and exact delegation", () => {
  for (const snippet of [
    'if [[ "$#" -ne 0 ]]',
    "official_run.py",
    "verify-v390-user-test-launchers-contract",
    "unset MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD",
    "unset MEDIA_SERVER_V390_UI_ROLE_SECRETS",
    "unset MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT",
    "unset MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT",
    "unset MEDIA_SERVER_TEST_YOLO_MODEL_URL",
    "unset MEDIA_SERVER_TEST_YOLO_MODEL_SHA256",
    'media_server_prepare_user_test_ai_assets "${root_dir}"',
    "failureStage=ai-asset-bootstrap",
    "testcaseId=prepare-user-test-ai-assets",
    "verify-v390-server-longrun --duration-minutes 30",
    "--user-launcher test_server_30min",
    "verify-v390-server-longrun --duration-minutes 120",
    "--user-launcher test_server_120min",
    "verify-v390-test-acceptance-bundle --output-dir \"${output_dir}\" --suite ui",
    "verify-v390-test-acceptance-bundle --output-dir \"${output_dir}\" --auto-run-120",
    "failureStage=launcher-contract",
    "media_server_write_ui_source_contract_failure_evidence",
    "sourceContractFailureEvidence: true",
    "acceptanceChildInvoked: false",
    "actualBrowserExecution: false",
    "notRun: 424",
    "firstFailureTestcaseId",
    "const failedCheck = (failedEntry?.checks || []).find(item => item?.status === \"FAIL\") || null;",
    "const failureCase = firstFailureTestcaseId || failedCheck?.id || failedEntry?.id || \"\";",
    "testcaseId=",
    "reproductionCommand=",
    "laterNotRun=",
    "media_server_write_compact_user_test_result",
    "write_user_test_result_artifacts.mjs",
    "launcher-summary-gate",
  ]) assertIncludes(commonSource, snippet, "common user launcher");
  assert(!commonSource.includes("--run-120"), "release launcher unconditionally requests 120 minutes");
  assert(!commonSource.includes("MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD="), "launcher assigns a password");
  assert(!commonSource.includes("MEDIA_SERVER_V390_UI_ROLE_SECRETS="), "launcher assigns a role-secret envelope");
});

check("compact result writer normalizes parent checks and exact UI cases without stale failure files", () => {
  const outputDir = fixtureRoot("compact-pass");
  const longrunSummaryPath = path.join(outputDir, "longrun-30-summary.json");
  fs.writeFileSync(longrunSummaryPath, `${JSON.stringify({
    schema: "media-server.v390-server-longrun.v2",
    result: "PASS",
    phases: [{ id: "preflight", status: "PASS" }, { id: "soak-case-loop", status: "PASS" }],
    delegatedSteps: [{ name: "integrated-smoke", result: "pass" }],
  }, null, 2)}\n`);
  const uiSummaryPath = path.join(outputDir, "ui-parent-summary.json");
  fs.writeFileSync(uiSummaryPath, `${JSON.stringify({
    schema: "media-server.v390-ui-canonical-parent.v1",
    result: "PASS",
    cases: [
      { caseId: "UI-001", featureId: "OPS-001", status: "PASS" },
      { caseId: "UI-002", featureId: "SAFE-001", status: "PASS" },
    ],
    failureCensus: [],
  }, null, 2)}\n`);
  const summaryPath = path.join(outputDir, "summary.json");
  fs.writeFileSync(summaryPath, `${JSON.stringify({
    result: "PASS",
    sourceProvenance: { commitSha: "abc123", branch: "main", worktreeClean: true },
    stages: [
      { id: "preflight", status: "PASS", exitCode: 0,
        checks: [{ id: "source-manifest", status: "PASS", exitCode: 0 }] },
      { id: "ui-exact-424", status: "PASS", exitCode: 0 },
      { id: "server-longrun-120", status: "not-run", reason: "not required" },
    ],
    longrun30: { summaryPath: longrunSummaryPath },
    uiAutomation: { summaryPath: uiSummaryPath },
    cleanup: { status: "PASS" },
  }, null, 2)}\n`);
  fs.writeFileSync(path.join(outputDir, "failure-handoff.json"), "stale\n");
  fs.writeFileSync(path.join(outputDir, "failure-handoff.md"), "stale\n");

  const result = runCompactWriter([
    "--suite", "ui", "--user-command", "./test_ui.sh", "--source-root", rootDir,
    "--output-dir", outputDir, "--summary", summaryPath,
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const compact = readJson(path.join(outputDir, "test-run-summary.json"));
  assert(compact.schema === "media-server.user-test-run-summary.v1", "compact summary schema mismatch");
  assert(compact.result === "pass", "compact PASS result mismatch");
  assert(compact.source.commitSha === "abc123" && compact.source.worktreeClean === true,
    "compact source binding mismatch");
  for (const [scope, id, status] of [
    ["stage", "preflight", "pass"],
    ["check", "preflight/source-manifest", "pass"],
    ["stage", "server-longrun-120", "not-run"],
    ["longrun30-phase", "longrun30/preflight", "pass"],
    ["longrun30-delegated-step", "longrun30/integrated-smoke", "pass"],
    ["ui-case", "UI-001", "pass"],
    ["ui-case", "UI-002", "pass"],
  ]) {
    assert(compact.items.some(item => item.scope === scope && item.id === id && item.status === status),
      `compact item missing: ${scope}/${id}/${status}`);
  }
  assert(compact.counts.pass === compact.items.filter(item => item.status === "pass").length &&
    compact.counts.fail === 0 && compact.counts.notRun === 1,
  "compact counts do not match normalized items");
  assert(!fs.existsSync(path.join(outputDir, "failure-handoff.json")) &&
    !fs.existsSync(path.join(outputDir, "failure-handoff.md")),
  "PASS run retained stale failure handoff files");
});

check("compact failure handoff preserves first failure and every later not-run item", () => {
  const outputDir = fixtureRoot("compact-fail");
  const summaryPath = path.join(outputDir, "summary.json");
  fs.writeFileSync(summaryPath, `${JSON.stringify({
    result: "FAIL",
    sourceProvenance: { commitSha: "def456", branch: "main", workingTreeClean: false },
    phases: [
      { id: "preflight", status: "PASS", exitCode: 0 },
      { id: "integrated-smoke", status: "FAIL", exitCode: 23, logPath: "/tmp/integrated.log" },
      { id: "soak-case-loop", status: "not-run", reason: "not run after integrated-smoke failure" },
    ],
    delegatedSteps: [
      { name: "build", result: "pass" },
      { name: "integrated-smoke", result: "fail" },
      { name: "soak-1-redaction", result: "not-run" },
    ],
    failure: {
      phase: "integrated-smoke", caseName: "codec-matrix-video-only",
      command: "./server.sh test --no-start", exitCode: 23,
      context: "local HTTP launcher did not become ready", logPath: "/tmp/integrated.log",
      reproductionCommand: "./test_server_30min.sh",
    },
    cleanup: { status: "PASS" },
  }, null, 2)}\n`);

  const result = runCompactWriter([
    "--suite", "server-30", "--user-command", "./test_server_30min.sh", "--source-root", rootDir,
    "--output-dir", outputDir, "--summary", summaryPath,
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const compact = readJson(path.join(outputDir, "test-run-summary.json"));
  const handoff = readJson(path.join(outputDir, "failure-handoff.json"));
  const markdown = fs.readFileSync(path.join(outputDir, "failure-handoff.md"), "utf8");
  assert(compact.result === "fail" && compact.counts.fail === 2,
    "compact failure result/count mismatch");
  assert(handoff.firstFailure.stage === "integrated-smoke" &&
    handoff.firstFailure.testcaseId === "codec-matrix-video-only" &&
    handoff.firstFailure.command === "./server.sh test --no-start" &&
    handoff.firstFailure.exitCode === 23 &&
    handoff.firstFailure.errorSummary === "local HTTP launcher did not become ready" &&
    handoff.firstFailure.reproductionCommand === "./test_server_30min.sh",
  "failure handoff lost agent-ready first failure fields");
  for (const id of ["soak-case-loop", "soak-1-redaction"]) {
    assert(handoff.laterNotRun.some(item => item.id === id), `failure handoff missing later not-run: ${id}`);
  }
  assert(markdown.includes("codec-matrix-video-only") &&
    markdown.includes("./test_server_30min.sh") && markdown.includes("/tmp/integrated.log"),
  "failure handoff markdown is not directly transferable");
});

check("compact result writer records failures before a child summary exists", () => {
  const outputDir = fixtureRoot("compact-synthetic-fail");
  const result = runCompactWriter([
    "--suite", "ui", "--user-command", "./test_ui.sh", "--source-root", rootDir,
    "--output-dir", outputDir, "--result", "FAIL",
    "--failure-stage", "launcher-contract",
    "--testcase-id", "verify-v390-user-test-launchers-contract",
    "--exit-code", "19", "--log-path", path.join(outputDir, "launcher-contract.log"),
    "--error-summary", "launcher contract failed",
    "--later-not-run", "ui-source-contract,ui-environment-bootstrap,ui-exact-424,ui-fulltest-qualification",
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const compact = readJson(path.join(outputDir, "test-run-summary.json"));
  const handoff = readJson(path.join(outputDir, "failure-handoff.json"));
  assert(compact.syntheticSourceSummary === true && compact.result === "fail",
    "pre-child compact summary is not marked synthetic failure");
  assert(compact.items.find(item => item.id === "launcher-contract")?.status === "fail",
    "pre-child failure item missing");
  assert(compact.counts.notRun === 4 && handoff.laterNotRun.length === 4,
    "pre-child later not-run census mismatch");
  assert(handoff.firstFailure.testcaseId === "verify-v390-user-test-launchers-contract" &&
    handoff.firstFailure.reproductionCommand === "./test_ui.sh",
  "pre-child failure is not agent-transferable");
});

check("user launcher bootstraps checksum-bound AI assets before actual test delegation", () => {
  const fakeRoot = fixtureRoot("ai-asset-bootstrap");
  const fixtureModel = path.join(fakeRoot, "fixture-yolo.onnx");
  const fixtureBytes = Buffer.from("v390 launcher contract model fixture\n", "utf8");
  const fixtureSha256 = crypto.createHash("sha256").update(fixtureBytes).digest("hex");
  fs.writeFileSync(fixtureModel, fixtureBytes);
  const commonPath = path.join(rootDir, "scripts/internal/user_test_launcher_common.sh");
  const env = {
    ...contractEnv(),
    MEDIA_SERVER_TEST_YOLO_MODEL_URL: `file://${fixtureModel}`,
    MEDIA_SERVER_TEST_YOLO_MODEL_SHA256: fixtureSha256,
  };
  const run = () => spawnSync("bash", ["-c",
    'source "$1"; media_server_prepare_user_test_ai_assets "$2"',
    "bash", commonPath, fakeRoot], {
    cwd: rootDir,
    env,
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });

  const first = run();
  assert(first.status === 0, first.stderr || first.stdout);
  const modelPath = path.join(fakeRoot, "models/yolo11n.onnx");
  const labelsPath = path.join(fakeRoot, "models/coco.names");
  assert(fs.readFileSync(modelPath).equals(fixtureBytes), "downloaded model bytes mismatch");
  assert(crypto.createHash("sha256").update(fs.readFileSync(modelPath)).digest("hex") === fixtureSha256,
    "downloaded model digest mismatch");
  const labels = fs.readFileSync(labelsPath, "utf8").trim().split("\n");
  assert(labels.length === 80 && labels[0] === "person" && labels.at(-1) === "toothbrush",
    "generated COCO labels mismatch");
  assert(first.stdout.includes("model=downloaded") && first.stdout.includes("labels=generated"),
    "first bootstrap result does not expose downloaded/generated state");

  const second = run();
  assert(second.status === 0, second.stderr || second.stdout);
  assert(second.stdout.includes("model=verified") && second.stdout.includes("labels=verified"),
    "second bootstrap did not verify existing assets");

  fs.writeFileSync(modelPath, "corrupt\n");
  const repaired = run();
  assert(repaired.status === 0, repaired.stderr || repaired.stdout);
  assert(fs.readFileSync(modelPath).equals(fixtureBytes), "corrupt model was not atomically repaired");

  const badRoot = fixtureRoot("ai-asset-bootstrap-bad-digest");
  const rejected = spawnSync("bash", ["-c",
    'source "$1"; media_server_prepare_user_test_ai_assets "$2"',
    "bash", commonPath, badRoot], {
    cwd: rootDir,
    env: { ...env, MEDIA_SERVER_TEST_YOLO_MODEL_SHA256: "0".repeat(64) },
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
  assert(rejected.status !== 0, "checksum-mismatched model download was accepted");
  assert(!fs.existsSync(path.join(badRoot, "models/yolo11n.onnx")),
    "checksum-mismatched model was published");
  assert(!fs.readdirSync(path.join(badRoot, "models")).some(name => name.includes(".download.")),
    "failed model download left a temporary file");
});

check("server launchers use OS temp while UI and release use distinct repository roots", () => {
  const supervisor = read("scripts/internal/official_run.py");
  for (const snippet of ["tempfile.mkdtemp", "'ui-acceptance-current'", "'test-acceptance-current-final'", "'invocations'", "self.directory / 'result'"])
    assertIncludes(supervisor, snippet, "supervised evidence lifecycle");
  assertIncludes(bundleSource,
    'releaseCurrent = path.join(rootDir, `docs/release-artifacts/${currentTag}/test-acceptance-current-final`)',
    "canonical acceptance output boundary");
  assertIncludes(bundleSource,
    'uiCurrent = path.join(rootDir, `.media_server.test/${currentTag}/ui-acceptance-current`)',
    "canonical standalone UI output boundary");
  assertIncludes(bundleSource,
    'if (executionMode === "actual" && options.suite === "release" && outputDir !== canonicalReleaseOutputDir) {',
    "canonical acceptance output rejection");
  assertIncludes(bundleSource,
    'executionMode === "actual-ui-only" && outputDir !== canonicalUiOutputDir',
    "standalone UI output rejection");
});

check("standalone UI verifies the exact source manifest before environment bootstrap", () => {
  assertIncludes(commonSource,
    '"${root_dir}/server.sh" verify-v390-ui-native-exact-cases-contract',
    "standalone UI source-manifest preflight");
  assertIncludes(commonSource, "failureStage=ui-source-contract", "standalone UI source-manifest failure stage");
  assert(commonSource.indexOf('verify-v390-ui-native-exact-cases-contract') <
    commonSource.indexOf('verify-v390-test-acceptance-bundle --output-dir "${output_dir}" --suite ui'),
  "standalone UI source-manifest preflight runs after environment delegation");
});

check("standalone UI source-contract failure cannot reach the acceptance environment", () => {
  const fakeRoot = fixtureRoot("ui-source-contract-failure");
  const fakeServer = path.join(fakeRoot, "server.sh");
  const callLog = path.join(fakeRoot, "calls.log");
  fs.writeFileSync(fakeServer, `#!/usr/bin/env bash
set -u
root_dir="$(cd "$(dirname "$0")" && pwd)"
printf '%s\\n' "\${1:-missing}" >>"\${root_dir}/calls.log"
case "\${1:-}" in
  verify-v390-user-test-launchers-contract) exit 0 ;;
  verify-v390-ui-native-exact-cases-contract) echo "projection drift" >&2; exit 23 ;;
  verify-v390-test-acceptance-bundle) exit 0 ;;
  *) exit 64 ;;
esac
`);
  fs.chmodSync(fakeServer, 0o755);
  const result = spawnSync("bash", ["-c",
    'ROOT_DIR="$1"; source "$2"; media_server_run_user_test ui',
    "bash", fakeRoot, path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
    cwd: rootDir,
    env: { ...contractEnv(), ROOT_DIR: fakeRoot },
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
  assert(result.status === 23, `UI source-contract failure exit drift: ${result.status}`);
  assert(`${result.stdout}\n${result.stderr}`.includes("failureStage=ui-source-contract"),
    "UI source-contract failure stage missing");
  assert(`${result.stdout}\n${result.stderr}`.includes("testcaseId=verify-v390-ui-native-exact-cases-contract"),
    "UI source-contract testcase ID missing");
  const evidenceDir = path.join(fakeRoot, `.media_server.test/${currentTag}/ui-acceptance-current`);
  const summary = readJson(path.join(evidenceDir, "summary.json"));
  const compact = readJson(path.join(evidenceDir, "test-run-summary.json"));
  const handoff = readJson(path.join(evidenceDir, "failure-handoff.json"));
  assert(summary.runId?.startsWith("v390-ui-source-contract-"), "fresh source-contract invocation ID missing");
  assert(summary.failedStage === "ui-source-contract", "fresh source-contract failure stage mismatch");
  assert(summary.firstFailure?.testcaseId === "verify-v390-ui-native-exact-cases-contract",
    "fresh source-contract testcase ID mismatch");
  assert(summary.actualBrowserExecution === false, "source-contract failure claimed browser execution");
  assert(summary.uiAutomation?.coverage?.executed === 0 && summary.uiAutomation?.coverage?.pass === 0 &&
    summary.uiAutomation?.coverage?.fail === 0 && summary.uiAutomation?.coverage?.notRun === 424 &&
    summary.uiAutomation?.coverage?.unsupported === 0, "source-contract exact fail-closed coverage mismatch");
  for (const id of ["ui-environment-bootstrap", "ui-exact-424", "ui-fulltest-qualification"]) {
    assert(summary.stages.find(item => item.id === id)?.status === "not-run",
      `${id} must be not-run after source-contract failure`);
  }
  assert(summary.outputPreparation?.acceptanceChildInvoked === false,
    "source-contract failure claimed acceptance child invocation");
  assert(compact.result === "fail" &&
    compact.items.find(item => item.id === "ui-source-contract")?.status === "fail",
  "source-contract failure compact summary missing");
  assert(handoff.firstFailure.testcaseId === "verify-v390-ui-native-exact-cases-contract" &&
    handoff.laterNotRun.some(item => item.id === "ui-exact-424"),
  "source-contract failure handoff is incomplete");
  assert(!JSON.stringify(summary).includes("verify-v390-test-acceptance-bundle"),
    "source-contract failure retained acceptance-child command evidence");
  const calls = fs.readFileSync(callLog, "utf8").trim().split("\n");
  assert(JSON.stringify(calls) === JSON.stringify([
    "verify-v390-ui-native-exact-cases-contract",
  ]), `acceptance environment was reached after source-contract failure: ${calls.join(",")}`);
});

check("30-minute launcher delegates only the runner-owned 30-minute suite", () => {
  const outputDir = fixtureRoot("server-30");
  const result = runLower([
    "verify-v390-server-longrun", "--duration-minutes", "30", "--output-dir", outputDir,
    "--user-launcher", "test_server_30min", "--fixture-pass",
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.durationMinutes === 30, "30-minute duration mismatch");
  assert(summary.authorization?.status === "not-required", "30-minute authorization mismatch");
  assert(summary.authorization?.source === "direct-user-entrypoint-30", "30-minute entrypoint source mismatch");
  assert(summary.ports?.allocation === "runner-owned-ephemeral-loopback", "30-minute ports are not runner-owned");
});

check("30-minute root launcher accepts a passing server summary without UI evidence", () => {
  // 같은 감독 경로에서 모의 요약만으로 합격할 수 없음을 확인한다.
  // 격리 루트에만 합성 원본을 만들고 실행 불가능한 파일로 빌드 지문을 대조한다.
  for (const variant of ["complete", "missing-build", "changed-measurement"]) {
    const fakeRoot = fs.realpathSync(fixtureRoot("server-30-root-" + variant));
    const binary = path.join(fakeRoot, "build-gst-onnx/media_server");
    fs.mkdirSync(path.dirname(binary));
    if (variant !== "missing-build") fs.writeFileSync(binary, "launcher contract fixture", {mode:0o600});
    fs.writeFileSync(path.join(fakeRoot, "server.sh"), `#!/usr/bin/env node
const fs = require("node:fs"), path = require("node:path");
const hash = bytes => require("node:crypto").createHash("sha256").update(bytes).digest("hex");
const output = process.argv[process.argv.indexOf("--output-dir")+1];
if (output !== process.env.MEDIA_SERVER_OFFICIAL_OUTPUT) throw Error("foreign fixture output");
const invocationId = process.env.MEDIA_SERVER_OFFICIAL_RUN;
const name = "integrated-smoke";
const measurements = path.join(output,"measurements",name+".json");
fs.mkdirSync(path.dirname(measurements));
const sample = JSON.stringify({schema:"media-server.longrun-step-measurements.v1",invocationId,
  fixture:false,contractFixture:true,step:name,sourceSha256:{stdout:hash("synthetic zero")},observed:{count:0}});
fs.writeFileSync(measurements,sample + (${variant === "changed-measurement"} ? " " : ""));
fs.writeFileSync(path.join(output,"predev-summary.json"),JSON.stringify({contractFixture:true,
  steps:[{name,result:"pass",measurements,measurementsSha256:hash(sample)}]}));
fs.writeFileSync(path.join(output,"summary.json"),JSON.stringify({
  invocationId,schema:"media-server.v390-server-longrun.v2",contractFixture:true,result:"PASS",
  durationMinutes:30,ports:{},command:"isolated launcher fixture",
  sourceProvenance:{commitSha:"server-pass",branch:"main",worktreeClean:true},
  phases:["preflight","integrated-smoke","soak-case-loop","runtime-idle"].map(id=>({id,status:"PASS",exitCode:0})),
  cleanup:{status:"PASS"}
}));
`, {mode:0o755});
    const result = spawnSync("bash", ["-c",
      'ROOT_DIR="$1"; source "$2"; media_server_run_user_test server-30',
      "bash", fakeRoot, path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
      cwd: rootDir, env: {...contractEnv(), ROOT_DIR:fakeRoot, TMPDIR:fakeRoot},
      encoding:"utf8", maxBuffer:4 * 1024 * 1024,
    });
    const output = result.stdout.match(/^\[test\] outputDir=(.+)$/m)?.[1];
    assert(output && path.dirname(path.dirname(output)) === fakeRoot && path.basename(output) === "result",
      result.stderr || result.stdout || "30-minute root launcher output directory missing");
    const directory = path.dirname(output);
    const outcome = readJson(path.join(directory,"outcome.json"));
    const detail = JSON.stringify({variant,status:result.status,signal:result.signal,outcome});
    assert(outcome.id === readJson(path.join(directory,"identity.json")).id &&
      outcome.cleanup.groupAbsent && !outcome.cleanup.errors.length && !outcome.cleanup.signals.length, detail);
    if (variant !== "complete") {
      const reason = variant === "missing-build" ? "FileNotFoundError" : "invalid-step-measurements";
      assert(result.status === 1 && outcome.result === "FAIL" && !outcome.areaEvidence &&
        outcome.summaryErrors.includes("area-evidence-" + reason), detail);
      continue;
    }
    assert(result.status === 0 && outcome.result === "PASS" && !outcome.firstFailure, detail);
    const digest = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
    assert(outcome.areaEvidence?.binary === digest(binary) &&
      outcome.areaEvidence.sdk === readJson(path.join(directory,"sdk.json")).digest &&
      outcome.summarySha256 === digest(path.join(output,"summary.json")), detail);
    for (const file of ["predev-summary.json","measurements/integrated-smoke.json"]) {
      assert(outcome.areaEvidence.files[file] === digest(path.join(output,file)), detail);
    }
    const compact = readJson(path.join(output,"test-run-summary.json"));
    assert(compact.result === "pass" && compact.counts.pass === 4 && compact.counts.fail === 0,
      "30-minute root launcher compact PASS mismatch");
  }
});

check("120-minute launcher invocation is recorded as direct user authorization", () => {
  const outputDir = fixtureRoot("server-120");
  const result = runLower([
    "verify-v390-server-longrun", "--duration-minutes", "120", "--output-dir", outputDir,
    "--user-launcher", "test_server_120min", "--fixture-pass",
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.durationMinutes === 120, "120-minute duration mismatch");
  assert(summary.authorization?.status === "approved", "direct 120-minute authorization missing");
  assert(summary.authorization?.source === "direct-user-entrypoint-120", "direct 120-minute authorization source mismatch");
  assert(summary.authorization?.userLauncher === "./test_server_120min.sh", "direct 120-minute user command mismatch");
});

check("server launchers preserve suite-specific first failure and later not-run evidence", () => {
  for (const [minutes, launcher, expectedCommand] of [
    [30, "test_server_30min", "./test_server_30min.sh"],
    [120, "test_server_120min", "./test_server_120min.sh"],
  ]) {
    const outputDir = fixtureRoot(`server-fail-${minutes}`);
    const result = runLower([
      "verify-v390-server-longrun", "--duration-minutes", String(minutes), "--output-dir", outputDir,
      "--user-launcher", launcher, "--fixture-fail-phase", "integrated-smoke",
    ]);
    assert(result.status === 1, `${minutes}-minute fixture first failure must exit 1`);
    const summary = readJson(path.join(outputDir, "summary.json"));
    assert(summary.failedPhase === "integrated-smoke", `${minutes}-minute first-failure phase mismatch`);
    assert(summary.failure?.reproductionCommand === expectedCommand,
      `${minutes}-minute user reproduction command mismatch`);
    for (const id of ["soak-case-loop", "runtime-idle"]) {
      assert(summary.phases.find(item => item.id === id)?.status === "not-run",
        `${minutes}-minute ${id} must be not-run`);
    }
  }
});

check("release launcher falls back to the failed feature-gate check testcase ID", () => {
  const fakeRoot = fixtureRoot("release-failure-fallback");
  const fakeServer = path.join(fakeRoot, "server.sh");
  fs.writeFileSync(fakeServer, `#!/usr/bin/env bash
set -euo pipefail
output_dir=""
while [[ "$#" -gt 0 ]]; do
  if [[ "$1" == "--output-dir" ]]; then output_dir="$2"; shift 2; continue; fi
  shift
done
mkdir -p "$output_dir"
cat >"$output_dir/summary.json" <<JSON
{"invocationId":"$MEDIA_SERVER_OFFICIAL_RUN",
  "result": "FAIL",
  "failedStage": "feature-gates",
  "firstFailure": { "stage": "feature-gates", "testcaseId": "", "exitCode": 1 },
  "stages": [{
    "id": "feature-gates",
    "status": "FAIL",
    "exitCode": 1,
    "checks": [{ "id": "v390-stabilization-release-readiness", "status": "FAIL", "exitCode": 1 }]
  }],
  "cleanup": { "status": "PASS" }
}
JSON
exit 1
`);
  fs.chmodSync(fakeServer, 0o755);
  const result = spawnSync("bash", ["-c", 'ROOT_DIR="$1"; source "$2"; media_server_run_user_test release', "bash", fakeRoot,
    path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
    cwd: rootDir,
    env: { ...contractEnv(), ROOT_DIR: fakeRoot },
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
  assert(result.status === 1, "fixture release failure must exit 1");
  assert(result.stdout.includes("[test] testcaseId=v390-stabilization-release-readiness"),
    "empty firstFailure.testcaseId must fall back to the failed feature-gate check ID");
  assert(result.stdout.includes("[test] reproductionCommand=./test_release.sh"),
    "fallback failure must report the user-facing release command");
});

check("UI launcher prints exact canonical fields and fails closed on a false gate", () => {
  const fakeRoot = fixtureRoot("ui-canonical-gate-failure");
  const fakeServer = path.join(fakeRoot, "server.sh");
  fs.writeFileSync(fakeServer, `#!/usr/bin/env bash
set -euo pipefail
command="\${1:-}"
shift || true
if [[ "$command" == "verify-v390-ui-native-exact-cases-contract" ]]; then exit 0; fi
output_dir=""
while [[ "$#" -gt 0 ]]; do
  if [[ "$1" == "--output-dir" ]]; then output_dir="$2"; shift 2; continue; fi
  shift
done
mkdir -p "$output_dir/ui-parent"
cat >"$output_dir/ui-parent/summary.json" <<'JSON'
{"schema":"media-server.v390-ui-canonical-parent.v1","counts":{"selected":424,"attempted":424,"pass":424,"fail":0,"notRun":0,"unsupported":0,"runnerAbort":0},"failureCensus":[]}
JSON
cat >"$output_dir/summary.json" <<JSON
{"invocationId":"$MEDIA_SERVER_OFFICIAL_RUN","result":"PASS","uiAutomation":{"summaryPath":"$output_dir/ui-parent/summary.json"},"uiFulltestQualification":{"policyEligible":true,"policyQualified":false,"uiFulltestPass":false},"cleanup":{"status":"PASS"},"stages":[{"id":"final-integrity","status":"not-run"}]}
JSON
exit 0
`);
  fs.chmodSync(fakeServer, 0o755);
  const result = spawnSync("bash", ["-c",
    'ROOT_DIR="$1"; source "$2"; media_server_run_user_test ui',
    "bash", fakeRoot, path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
    cwd: rootDir,
    env: { ...contractEnv(), ROOT_DIR: fakeRoot },
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
  assert(result.status !== 0, "launcher returned success while Policy/final-integrity gates were false");
  for (const field of [
    "exactUiSelected=424", "exactUiAttempted=424", "exactUiPass=424", "exactUiFail=0",
    "exactUiNotRun=0", "exactUiUnsupported=0", "exactUiRunnerAbort=0",
    "exactUiFailureCensusCount=0", "policyEligible=true", "policyQualified=false",
    "uiFulltestPass=false", "finalIntegrity=not-run", "cleanup=PASS",
  ]) assert(result.stdout.includes(`[test] ${field}`), `launcher exact field missing: ${field}`);
  const evidenceDir = path.join(fakeRoot, `.media_server.test/${currentTag}/ui-acceptance-current`);
  const compact = readJson(path.join(evidenceDir, "test-run-summary.json"));
  const handoff = readJson(path.join(evidenceDir, "failure-handoff.json"));
  assert(compact.result === "fail" && compact.counts.fail === 1 &&
    compact.items.find(item => item.id === "launcher-summary-gate")?.status === "fail",
  "false UI gate compact result must contain one explicit failure item");
  assert(handoff.firstFailure.stage === "launcher-summary-gate" &&
    handoff.firstFailure.testcaseId === "summary-gate-evaluation",
  "false UI gate failure handoff did not identify launcher summary evaluation");
});

check("UI launcher fails closed and prints explicit blanks when canonical summary path is missing", () => {
  const fakeRoot = fixtureRoot("ui-missing-summary-path");
  const fakeServer = path.join(fakeRoot, "server.sh");
  fs.writeFileSync(fakeServer, `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "verify-v390-ui-native-exact-cases-contract" ]]; then exit 0; fi
output_dir=""
while [[ "$#" -gt 0 ]]; do
  if [[ "$1" == "--output-dir" ]]; then output_dir="$2"; shift 2; continue; fi
  shift
done
mkdir -p "$output_dir"
cat >"$output_dir/summary.json" <<JSON
{"invocationId":"$MEDIA_SERVER_OFFICIAL_RUN","result":"PASS","suite":"ui","uiAutomation":{},"uiFulltestQualification":{"policyEligible":true,"policyQualified":true,"uiFulltestPass":true},"uiFinalIntegrity":{"status":"PASS"},"cleanup":{"status":"PASS"},"stages":[]}
JSON
exit 0
`);
  fs.chmodSync(fakeServer, 0o755);
  const result = spawnSync("bash", ["-c",
    'ROOT_DIR="$1"; source "$2"; media_server_run_user_test ui',
    "bash", fakeRoot, path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
    cwd: rootDir, env: { ...contractEnv(), ROOT_DIR: fakeRoot }, encoding: "utf8",
  });
  assert(result.status !== 0, "missing canonical UI summary path returned success");
  for (const field of ["exactUiSelected=", "exactUiAttempted=", "exactUiPass=",
    "exactUiFailureCensusCount=", "exactUiFailureCensusPath=", "policyEligible=",
    "policyQualified=", "uiFulltestPass=", "finalIntegrity=", "finalIntegrityPath="]) {
    assert(result.stdout.includes(`[test] ${field}`), `missing path did not print ${field}`);
  }
});

check("UI launcher prints every canonical gate blank when the top acceptance summary is absent", () => {
  const fakeRoot = fixtureRoot("ui-missing-top-summary");
  const fakeServer = path.join(fakeRoot, "server.sh");
  fs.writeFileSync(fakeServer, `#!/usr/bin/env bash
set -euo pipefail
exit 0
`);
  fs.chmodSync(fakeServer, 0o755);
  const result = spawnSync("bash", ["-c",
    'ROOT_DIR="$1"; source "$2"; media_server_run_user_test ui',
    "bash", fakeRoot, path.join(rootDir, "scripts/internal/user_test_launcher_common.sh")], {
    cwd: rootDir, env: { ...contractEnv(), ROOT_DIR: fakeRoot }, encoding: "utf8",
  });
  assert(result.status !== 0, "missing top acceptance summary with lower exit 0 returned success");
  for (const field of ["result=", "summary=", "report=", "failureStage=",
    "testcaseId=", "exitCode=", "logPath=", "laterNotRun=",
    "exactUiSelected=", "exactUiAttempted=", "exactUiPass=",
    "exactUiFail=", "exactUiNotRun=", "exactUiUnsupported=", "exactUiRunnerAbort=",
    "exactUiFailureCensusCount=", "exactUiFailureCensusPath=", "policyEligible=",
    "policyQualified=", "uiFulltestPass=", "finalIntegrity=", "finalIntegrityPath=",
    "cleanup="]) {
    assert(result.stdout.includes(`[test] ${field}`),
      `missing top summary did not print ${field}`);
  }
});

check("UI launcher builds current source before exact 424 environment and Policy v4 stages", () => {
  const outputDir = fixtureRoot("ui-pass");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--suite", "ui", "--fixture-pass",
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.suite === "ui", "UI suite identity mismatch");
  for (const id of ["preflight", "build", "ui-environment-bootstrap", "ui-exact-424", "ui-server-cleanup", "ui-fulltest-qualification", "cleanup", "ui-final-integrity", "report"]) {
    assert(summary.stages.find(item => item.id === id)?.status === "PASS", `${id} must execute in UI suite`);
  }
  for (const id of ["feature-gates", "server-longrun-30", "longrun-120-decision", "server-longrun-120", "final-integrity"]) {
    assert(summary.stages.find(item => item.id === id)?.status === "not-run", `${id} must not run in UI suite`);
  }
});

check("UI launcher build failure never reaches bootstrap or browser execution", () => {
  const outputDir = fixtureRoot("ui-build-fail");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--suite", "ui",
    "--fixture-fail-stage", "build",
  ]);
  assert(result.status === 1, "UI build failure fixture must exit 1");
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.failedStage === "build", "UI build failure stage mismatch");
  assert(summary.stages.find(item => item.id === "build")?.status === "FAIL", "UI build failure was not recorded");
  for (const id of ["ui-environment-bootstrap", "ui-exact-424", "ui-fulltest-qualification"]) {
    const stage = summary.stages.find(item => item.id === id);
    assert(stage?.status === "not-run" && stage.reason === "not run after build failure",
      `${id} must be not-run after UI build failure`);
  }
  assert(summary.actualBrowserExecution === false, "UI build failure claimed browser execution");
});

check("UI launcher fail-stop keeps Policy v4 not-run and still cleans up", () => {
  const outputDir = fixtureRoot("ui-fail");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--suite", "ui",
    "--fixture-fail-stage", "ui-exact-424",
  ]);
  assert(result.status === 1, "UI fixture failure must exit 1");
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.failedStage === "ui-exact-424", "UI first-failure stage mismatch");
  assert(summary.stages.find(item => item.id === "ui-fulltest-qualification")?.status === "not-run", "Policy v4 must be not-run after exact failure");
  assert(summary.stages.find(item => item.id === "ui-server-cleanup")?.status === "PASS", "UI server cleanup must still run");
  assert(summary.stages.find(item => item.id === "cleanup")?.status === "PASS", "root cleanup must still run");
  const firstFailure = readJson(path.join(outputDir, "first-failure.json"));
  const firstFailureReport = fs.readFileSync(path.join(outputDir, "first-failure.md"), "utf8");
  assert(firstFailure.runId === summary.runId && firstFailure.invocationId === summary.runId &&
    firstFailure.sourceProvenance?.commitSha === summary.sourceProvenance?.commitSha &&
    firstFailure.failedStage === "ui-exact-424",
  "UI actual-case stage did not replace root first-failure with the current run binding");
  assert(firstFailureReport.includes(`runId: ${summary.runId}`) &&
    firstFailureReport.includes(`sourceCommitSha: ${summary.sourceProvenance?.commitSha}`),
  "UI root first-failure markdown does not identify the current run/source");
});

check("actual UI suite rejects an OS temp artifact root before environment bootstrap", () => {
  const outputDir = fixtureRoot("ui-invalid-temp-root");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--suite", "ui",
  ]);
  assert(result.status === 1, "actual UI suite accepted an OS temp artifact root");
  assert(result.stderr.includes("official launcher acquisition required"), "foreign output rejection missing");
  assert(!fs.existsSync(path.join(outputDir, "summary.json")) && fs.existsSync(path.join(outputDir, "VERSION")),
    "foreign output changed before refusal");
});

check("release launcher records 120 minutes as not-required without a trigger", () => {
  const outputDir = fixtureRoot("release-no-trigger");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--auto-run-120", "--fixture-pass",
  ]);
  assert(result.status === 0, result.stderr || result.stdout);
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.longrun120?.decision?.executionDecision === "not-required", "120 minutes must be not-required without a trigger");
  assert(summary.stages.find(item => item.id === "server-longrun-120")?.status === "not-run", "120-minute stage must be not-run without a trigger");
  assert(summary.stages.find(item => item.id === "final-integrity")?.status === "PASS", "release must continue to final integrity fixture");
});

check("release launcher holds a required 120-minute stage without candidate approval", () => {
  const outputDir = fixtureRoot("release-trigger");
  const result = runLower([
    "verify-v390-test-acceptance-bundle", "--output-dir", outputDir, "--auto-run-120",
    "--fixture-pass", "--fixture-120-trigger",
  ]);
  assert(result.status !== 0, "required and unapproved release fixture must be incomplete");
  const summary = readJson(path.join(outputDir, "summary.json"));
  assert(summary.longrun120?.decision?.executionDecision === "hold-awaiting-approval", "missing approval must hold");
  assert(summary.longrun120?.decision?.triggerReasons?.includes("changed-area:cleanup-port-lifecycle"), "120-minute trigger reason missing");
  assert(summary.stages.find(item => item.id === "server-longrun-120")?.status === "not-run", "unapproved 120-minute fixture dispatched");

});

check("release change classifier covers the five historical 120-minute areas", () => {
  const areas = classifyLongrun120ChangedAreas([
    "src/transport/rtsp_webrtc_media_path.cpp",
    "src/core/source_worker_lifecycle.cpp",
    "include/core/shared_stream_reuse.h",
    "src/ingress/runtime_metadata_sse_fanout.cpp",
    "scripts/internal/verify_v390_test_acceptance_bundle.mjs",
    "docs/stream-verification.md",
  ]);
  assert(JSON.stringify(areas.map(item => item.category)) === JSON.stringify([
    "rtsp-webrtc-whep-whip-media-path",
    "source-worker-lifecycle",
    "shared-stream-reuse",
    "runtime-metadata-fanout",
    "cleanup-port-lifecycle",
  ]), "AGENTS 7.6.2 change-area classification mismatch");
  assert(areas.every(item => item.files.length === 1 && item.modules.length > 0), "change-area evidence is not exact");
  assert(!areas.some(item => item.files.includes("docs/stream-verification.md")), "docs-only change created a 120-minute trigger");
});

check("media-path ICE classification requires an independent path token", () => {
  const files = [
    "src/transport/rtsp_server.cpp",
    "src/transport/webrtc_session.cpp",
    "src/transport/whep_endpoint.cpp",
    "src/transport/whip_endpoint.cpp",
    "src/core/media_codec.cpp",
    "src/core/media_session.cpp",
    "src/core/media_path.cpp",
    "src/core/ice_transport.cpp",
    "src/transport/webrtc_ice_config.cpp",
    "src/application/event_storage_application_service.cpp",
    "src/core/nice_transport.cpp",
  ];
  const mediaArea = classifyLongrun120ChangedAreas(files)
    .find(item => item.category === "rtsp-webrtc-whep-whip-media-path");
  assert(mediaArea, "media-path classification is missing");
  for (const expected of files.slice(0, 9)) {
    assert(mediaArea.files.includes(expected), `media-path trigger missing: ${expected}`);
  }
  assert(!mediaArea.files.includes("src/application/event_storage_application_service.cpp"),
    "general service filename falsely matched ICE");
  assert(!mediaArea.files.includes("src/core/nice_transport.cpp"),
    "ICE substring without token boundaries created a trigger");
});

check("lower runners expose automatic UI suite and conditional 120 source contracts", () => {
  for (const snippet of [
    'suite: "release"',
    '"auto-run-120"',
    'options.suite === "ui"',
    "stageSelectedForSuite(stageId)",
    "longrun120Decision = decide120(scope)",
  ]) assertIncludes(bundleSource, snippet, "acceptance bundle source");
  for (const snippet of [
    '"user-launcher"',
    'source:"direct-user-entrypoint-120"',
    "env: longrunChildEnv()",
  ]) assertIncludes(longrunSource, snippet, "longrun source");
  // 실제 포트 쌍과 할당 출처를 함께 검사한다. 속성 사이 공백은 실행 계약에 포함되지 않는다.
  assert(/await\s+allocatePortPair\(\)/.test(longrunSource), "missing ephemeral port allocation");
  assert(/const\s+ports\s*=\s*\{\s*\.\.\.allocatedPorts\s*,\s*allocation\s*:\s*"runner-owned-ephemeral-loopback"\s*,?\s*\}/.test(longrunSource),
    "longrun ports must retain the runner-owned loopback allocation");
  assertIncludes(longrunSource, 'probe.listen(0, "127.0.0.1",', "longrun loopback binding");
  assertIncludes(longrunSource, "allocateEphemeralPort(new Set([http]))", "distinct RTSP port");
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
  }
}

console.log("");
console.log("== v3.9.0 user test launcher contract summary ==");
console.log(`- pass: ${pass}`);
console.log(`- fail: ${fail}`);
console.log("- actual30: not-run-by-contract");
console.log("- actual120: not-run-by-contract");
console.log("- actualUI: not-run-by-contract");
if (fail > 0) process.exit(1);

function check(name, fn) {
  checks.push({ name, fn });
}

function fixtureRoot(label) {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), `media_server_v390_user_launcher_contract_${label}_`));
  temporaryRoots.push(target);
  fs.writeFileSync(path.join(target, "VERSION"), `${currentVersion}\n`, "utf8");
  return target;
}

function runLower(args) {
  return spawnSync("./server.sh", args, {
    cwd: rootDir,
    env: contractEnv(),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

function runCompactWriter(args) {
  return spawnSync(process.execPath, [compactResultWriter, ...args], {
    cwd: rootDir,
    env: contractEnv(),
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  });
}

function contractEnv() {
  const env = { ...process.env, MEDIA_SERVER_USER_TEST_CONTRACT_ACTIVE: "1", MEDIA_SERVER_SKIP_LOCAL_ENV: "1" };
  delete env.MEDIA_SERVER_OFFICIAL_OUTPUT;
  delete env.MEDIA_SERVER_OFFICIAL_RUN;
  delete env.MEDIA_SERVER_VALIDATION_SCOPE;
  delete env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
  delete env.MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD;
  delete env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  delete env.MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT;
  delete env.MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT;
  return env;
}

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function assertIncludes(source, snippet, label) {
  assert(source.includes(snippet), `${label} missing: ${snippet}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
