#!/usr/bin/env node
// 파일 용도: v3.9.0 test acceptance를 dry-run 또는 실제 fail-collect bundle로 실행한다.

import fs from "node:fs";
import {verifyAuthReturn} from "./recording_auth_preparation.mjs";
import {definitionsFile,stabilizationCommands,sharedSourceChecks} from "./current_feature_registry.mjs";
import {activeInvocation, delegateOfficial, markRuntimeDispatch, evidenceRoot, invocationRoot} from "./official_run_binding.mjs";
import {readValidationScope, resolveValidationScope, scopeDigest} from './validation_scope_lib.mjs';
import {v450ReleaseCommands,withV450ArtifactOutput} from "./v450_release_checks.mjs";
import {createStabilizationRoot, stabilizationArtifactRoot, stabilizationRunIdentity, verifyReviewTestArtifacts, verifyFailedReviewCleanup, sealReviewImages} from "./va_review_test_artifacts.mjs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import {
  collectSourceProvenanceWithAllowedArtifacts as collectProvenance,
  isInside,
  listFiles,
  scanArtifactTree,
  sha256File,
  sha256Text,
} from "./evidence_integrity_lib.mjs";
import { evaluateV390FullSuiteEligibility } from "./v390_full_suite_eligibility_lib.mjs";
import { evaluateEvidence, validateCanonicalCaseInputs } from "./ui_fulltest_evidence_policy_v4_lib.mjs";
import {
  nativeExactPreExecutionFailureStatus,
  validateCanonicalFinalIntegrityBindings,
  validateCanonicalCollectionBindings,
  validateCanonicalParentAcceptanceSummary,
  validateNativeExactCaptureSummary,
  validateNativeExactCleanupContract,
} from "./v390_ui_native_exact_cases_lib.mjs";
import {
  assertPolicyV4ArtifactRoot,
  producePolicyV4EvidenceFromCanonicalParent,
} from "./v390_ui_policy_v4_evidence_producer.mjs";
import {
  classifyLongrun120ChangedAreas,
  evaluateLongrun120Decision,
  verifyStorageEvidence,
  validateCleanupMeasurement,
  validateIterationLedger,
  readRunnerSummary, validateMonotonicDurationEvidence,
} from "./v390_longrun_evidence_measurement_lib.mjs";
import {
  discardInheritedAcceptanceSecrets,
  listListenerPids,
  startSelfContainedUiEnvironment,
  stopSelfContainedUiEnvironment,
} from "./v390_acceptance_ui_environment.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);
const stageIds = [
  "preflight",
  "build",
  "feature-gates",
  "server-longrun-30",
  "ui-environment-bootstrap",
  "ui-exact-424",
  "ui-server-cleanup",
  "ui-fulltest-qualification",
  "longrun-120-decision",
  "server-longrun-120",
  "cleanup",
  "ui-final-integrity",
  "report",
  "final-integrity",
];
function readCanonicalUiCaseIds() {
  return readJson(path.join(rootDir, "test/fixtures/ui_fulltest_case_manifest_policy_v4.json"))
    .cases.map(item => item.testId);
}

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`v3.9.0 test acceptance bundle

Usage:
  ./test_server_30min.sh
  ./test_server_120min.sh
  ./test_ui.sh
  ./test_release.sh
  ./server.sh verify-v390-test-acceptance-bundle --dry-run [--output-dir <path>]
  ./server.sh verify-v390-test-acceptance-bundle --output-dir <path> [options]

User entrypoint:
  Root launchers generate output/ports/accounts/browser/secrets internally and accept no user options.
  test_release.sh reads MEDIA_SERVER_VALIDATION_SCOPE and requires candidate-bound approval for a required 120-minute run.

Options:
  --dry-run                    Validate command set and evidence boundaries without running child suites.
  --output-dir <path>          Summary/report and run artifact root. Required for actual mode; /tmp default for dry-run.
  --ui-playwright-module-path <path>  Optional native Playwright package directory.
  --ui-chrome-path <path>      Optional native Chrome/Chromium executable.
  --ui-build-path <path>       Built media_server fingerprint/server binary. Default build-gst-onnx/media_server.
  --suite <release|ui|stabilization>         Internal suite selection. User launchers own this option.
  --run-120                    Execute the conditional 120-minute phase after 30-minute and UI success.
  --auto-run-120               Select an approved, required run from the validation scope. This option alone grants no approval.
  --validation-scope <file>    Approved release inputs; may also be supplied by MEDIA_SERVER_VALIDATION_SCOPE.
  --user-directed-120          Record an explicit validation scope user-directive trigger; combine with --run-120 to execute.
  --fixture-pass               Fast actual-mode orchestration fixture; not duration/UI evidence.
  --fixture-fail-stage <id>    Fail one stage and exercise dependent skips.
  --fixture-fail-feature-command <id>  Contract-only feature-gate failure fixture.
  --fixture-cleanup-fail       Make cleanup fail in fixture mode.
  --fixture-120-trigger        Contract-only cleanup/port change-scope trigger; not execution evidence.
  -h, --help                   Show help.

Actual order:
  preflight -> build -> feature gates -> real 30-minute -> self-contained UI environment
  -> exact 424 Policy v4 producer
  -> throwaway UI server cleanup -> Policy v4 qualification -> conditional 120-minute decision/run
  -> cleanup -> report materialization -> final integrity.

Boundaries:
  - Collect independent failures, block unsafe or dependent work, and always finalize evidence.
  - UI automation is not Codex in-app manual UI fulltest evidence.
  - Current final actual mode requires a clean worktree; the approved validation scope decides whether 120 minutes is required.
  - --run-120 requests an approved stage. Both a scope trigger and matching approval are required.
  - Published metadata and release actions are never run here.
`);
}

assertKnownOptions(rawArgs, [
  "dry-run",
  "output-dir",
  "ui-playwright-module-path",
  "ui-chrome-path",
  "ui-build-path",
  "suite",
  "run-120",
  "auto-run-120",
  "validation-scope",
  "user-directed-120",
  "fixture-pass",
  "fixture-fail-stage",
  "fixture-fail-feature-command",
  "fixture-cleanup-fail",
  "fixture-120-trigger",
  "contract-retained-secret-final-artifact",
  "h",
  "help",
]);

const options = parseArgs(rawArgs);
const currentVersion = fs.readFileSync(path.join(rootDir, "VERSION"), "utf8").trim();
assert(/^\d+\.\d+\.\d+$/.test(currentVersion), `invalid source VERSION: ${currentVersion || "missing"}`);
const currentTag = `v${currentVersion}`;
const runId = `v390-test-acceptance-${new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14)}-${process.pid}`;
const outputDir = path.resolve(rootDir, options.outputDir || path.join(os.tmpdir(), `media_server_${runId}`));
const releaseCurrent = path.join(rootDir, `docs/release-artifacts/${currentTag}/test-acceptance-current-final`);
const uiCurrent = path.join(rootDir, `.media_server.test/${currentTag}/ui-acceptance-current`);
const isolatedFixture = fixtureModeFromParsed(options) || options.dryRun;
if (!isolatedFixture && options.suite === "stabilization" && !process.env.MEDIA_SERVER_OFFICIAL_RUN) {
  assert(outputDir === stabilizationArtifactRoot(rootDir,currentTag), "foreign stabilization output");
  delegateOfficial(rootDir, "stabilization", outputDir, rawArgs);
}
const invocation = !isolatedFixture && process.env.MEDIA_SERVER_OFFICIAL_RUN ? activeInvocation(rootDir,outputDir) : null;
const officialMacBuild = Boolean(invocation) && process.platform === "darwin";
const collecting = invocation?.purpose === "collect-ui";
if (collecting) assert(options.suite === "ui", "collection requires the official UI suite");
const canonicalReleaseOutputDir = invocation?.suite === "release" && invocationRoot(releaseCurrent,outputDir) ? outputDir : releaseCurrent;
const canonicalUiOutputDir = invocation?.suite === "ui" && invocationRoot(uiCurrent,outputDir) ? outputDir : uiCurrent;
if (!isolatedFixture && ["release","ui"].includes(options.suite)) {
  const canonical = options.suite === "release" ? releaseCurrent : uiCurrent;
  assert(invocation?.suite === options.suite && invocation.root === outputDir && invocationRoot(canonical,outputDir),
    "official launcher acquisition required before preparation");
}
function collectSourceProvenanceWithAllowedArtifacts(repo, output) {
  return collectProvenance(repo, invocation ? evidenceRoot(releaseCurrent,output) : output);
}
const runDir = path.join(outputDir, "runs", runId);
const summaryPath = path.join(outputDir, "summary.json");
const reportPath = path.join(outputDir, "report.md");
const fixtureMode = options.fixturePass || options.fixtureFailStage !== "" ||
  options.fixtureFailFeatureCommand !== "" || options.fixtureCleanupFail;
const executionMode = options.dryRun
  ? "dry-run"
  : (fixtureMode ? "actual-fixture" : (options.suite === "ui" ? "actual-ui-only" : "actual"));
let canonicalUiCaseIds = isolatedFixture ? readCanonicalUiCaseIds() : [];
let uiAcquisitionStarted = false;
const featureCommands = buildFeatureCommands().map(spec=>{
  // 옵션 판독 시에는 명령 ID만 있고 실행 경로는 소유 디렉터리를 정한 뒤에 붙인다.
  if(spec.id==="v230-vlm-opt-in-operational-evidence"){
    return {...spec,args:[...spec.args,"--json-report",path.join(runDir,"vlm-operational.json")]};
  }
  return withV450ArtifactOutput(spec,{artifactRoot:outputDir,runDir});
});
const finalAcceptanceCommandSet = buildFinalAcceptanceCommandSet();
const stages = [];
let failedStage = "";
let failedCommand = "";
let cleanupFailed = false;
let longrun30Summary = null;
let uiAutomationSummary = null;
let uiCanonicalParentValidation = null;
let uiPolicyRawSummary = null;
let uiPolicyRawSummaryPath = "";
let policyEvaluation = null;
let uiFinalIntegrityEvidence = null;
let uiPostProducerSecretScanner = null;
let uiRetainedArtifactSecretIntegrity = null;
let longrun120Summary = null;
let longrun120Decision = null;
let releaseScope = null;
let approvedScopeDigest = "";
let uiEnvironmentHandle = null;
let uiEnvironmentSummary = null;
let uiEnvironmentCleanup = null;
let uiBuildBinding = null;
let finalizedSourceProvenanceEnd = null;

const inheritedSecretDisposition = discardInheritedAcceptanceSecrets(process.env);
const sourceProvenance = collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
if (options.suite === "stabilization") {
  assert(outputDir === stabilizationArtifactRoot(rootDir, currentTag) &&
    (invocation ? invocation.suite === "stabilization" && invocation.root === outputDir : !fs.existsSync(outputDir)), "stabilization requires a fresh owned output");
}
if (isolatedFixture) {
  const allowed = [os.tmpdir(), "/tmp", "/private/tmp"].some(root => isInside(path.resolve(root), outputDir));
  assert(allowed && ![releaseCurrent,uiCurrent].some(root => outputDir === root || outputDir.startsWith(root + path.sep)),
    "fixture output must be isolated from official evidence");
  if (fs.existsSync(outputDir)) {
    const physicalParent = fs.realpathSync(path.dirname(outputDir));
    const real = fs.realpathSync(outputDir);
    assert(real === path.join(physicalParent,path.basename(outputDir)) && fs.lstatSync(outputDir).isDirectory(), "foreign fixture output");
    const entries = fs.readdirSync(outputDir);
    const marker = path.join(outputDir, ".fixture-owner");
    const st = fs.lstatSync(marker,{throwIfNoEntry:false});
    const retry = fixtureMode && st?.isFile() && st.uid === process.getuid() && st.nlink === 1 &&
      fs.readFileSync(marker,"utf8") === real;
    assert(retry || entries.every(name => name === "VERSION" && fs.lstatSync(path.join(outputDir,name)).isFile()),
      "foreign fixture contents");
    for (const name of ["first-failure.json","first-failure.md","summary.json","report.md","runs"]) {
      const entry = fs.lstatSync(path.join(outputDir,name), {throwIfNoEntry:false});
      assert(!entry || (name === "runs" ? entry.isDirectory() : entry.isFile() && entry.nlink === 1), "foreign fixture evidence");
    }
  }
}
const priorFirstFailure = invocation || options.dryRun || options.suite === "stabilization" ? null : readPriorFirstFailure();
const outputPreparation = options.dryRun ? {
  replacedExisting: false,
  removedFiles: 0,
  removedBytes: 0,
  removedScreenshotFiles: 0,
  removedDuplicateScreenshotFiles: 0,
  removedPlaceholderVideoFiles: 0,
  verificationSource: "dry-run-does-not-replace-output",
  previousFailurePreserved: false,
  preservedFirstFailurePaths: [],
} : prepareOutputRoot();
if (priorFirstFailure) writePriorFirstFailure(priorFirstFailure);
fs.mkdirSync(runDir, { recursive: true, mode: 0o700 });
const sharedReviewRun = options.suite === "stabilization" ||
  (options.suite === "release" && !fixtureMode && !options.dryRun && outputDir === canonicalReleaseOutputDir);
const reviewRunBinding = sharedReviewRun ? stabilizationRunIdentity(outputDir, runDir) : undefined;
if (sharedReviewRun) {
  const binding = reviewRunBinding;
  for (const spec of featureCommands) {
    if (spec.env?.MEDIA_SERVER_TEST_OUTPUT_DIR) spec.env.MEDIA_SERVER_STABILIZATION_RUN = binding;
    // 인수 해석과 합성 명령 목록에는 실제 출력 경로가 없다. 소유한 공식 실행에만 경로를 준다.
    if (spec.id==="v390-review4-lab-core-api") {
      spec.env.MEDIA_SERVER_METADATA_ORIGINAL=options.suite==="stabilization"
        ? path.join(outputDir,"managed-metadata-originals.json") : "";
    }
    if (spec.id==="ops-source-registry-api") {
      // release의 출력은 공개 경로다. 이때는 상속도 차단하고 자식의 비공개 임시 디렉터리에서만 대조한다.
      spec.env.MEDIA_SERVER_MANAGED_POST_ORIGINAL=options.suite==="stabilization"
        ? path.join(outputDir,"managed-post-originals.json") : "";
    }
  }
}

if (options.dryRun) {
  writeDryRun();
} else if (options.suite === "stabilization") {
  for (const id of ["preflight", "build", "feature-gates", "cleanup"]) {
    if (id !== "cleanup" && (stageStatus("preflight") === "FAIL" || stages.some(stage => stage.signal || stage.safetyStop))) {
      stages.push(notRunStage(id, `not run after ${failedStage} failure`));
      continue;
    }
    try {
      await runRealStage(id);
      if (id === "feature-gates") verifyFeatureSourceBinding();
    } catch (error) {
      recordFailure(id, id, error instanceof Error ? error.message : String(error), id === "cleanup");
    }
  }
  const feature = stages.find(stage => stage.id === "feature-gates");
  const passed = !failedStage && stageStatus("cleanup") === "PASS" && feature?.sourceBinding?.pass === true &&
    feature.checks.length === featureCommands.length && feature.checks.every(check => check.status === "PASS");
  writeJson(summaryPath, {suite: "stabilization", invocationId:invocation.id, cleanup:cleanupEvidence(), result: passed ? "PASS" : "FAIL", releaseVerified: false,
    sourceProvenance, uiBuildBinding, runDir, stages, stopOnFirstFail:false, failures:buildFailures(), firstFailure: buildFirstFailure()});
  if (!passed) process.exitCode = 1;
} else {
  const summary = await runActualBundle();
  assertFirstFailureClosure(stages, failedStage);
  if (summary.result !== (collecting ? "COLLECTED" : "PASS")) process.exitCode = 1;
}

async function runActualBundle() {
  let finalSummary = null;
  try {
    for (const stageId of stageIds) {
      let reason;
      try {
        reason = stageBlockReason(stageId);
      } catch (error) {
        recordFailure(stageId, "validate prerequisites for " + stageId, error.message);
        continue;
      }
      if (reason) {
        stages.push(notRunStage(stageId, reason));
        printProgress(stageId, "not-run");
        continue;
      }

      printProgress(stageId, "test");
      try {
        if (fixtureMode) await runFixtureStage(stageId);
        else await runRealStage(stageId);
        if (stageId === "feature-gates" && !fixtureMode) verifyFeatureSourceBinding();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (error?.uiEnvironment) uiEnvironmentSummary = error.uiEnvironment;
        if (error?.cleanup) uiEnvironmentCleanup = error.cleanup;
        recordFailure(stageId, `execute ${stageId}`, message, ["ui-server-cleanup", "cleanup"].includes(stageId));
      }
    }
    normalizeTextArtifacts(runDir);
  } finally {
    finalSummary = await finalizeRetainedArtifactSecretScanner();
  }
  const summary = finalSummary || writeAcceptanceArtifacts();
  printSummary(summary);
  return summary;
}

function stageBlockReason(id) {
  if (!stageSelectedForSuite(id)) return 'not selected by ' + options.suite + ' suite';
  if (["ui-server-cleanup", "cleanup", "ui-final-integrity", "report", "final-integrity"].includes(id)) return "";
  if (stageStatus("preflight") === "FAIL") return "not run after preflight failure";
  if (stages.some(stage => stage.signal || stage.safetyStop)) return "execution interrupted or unsafe";
  if (["longrun-120-decision", "feature-gates", "build", "preflight"].includes(id)) return "";
  if (stageStatus("build") === "FAIL") return "not run after build failure";
  const feature = stages.find(stage => stage.id === "feature-gates");
  // UI 단독 실행에도 제외 행이 있다. 선택된 게이트의 결속 누락은 그 자리에서 기록한다.
  if (!fixtureMode && stageSelectedForSuite("feature-gates") && feature?.sourceBinding?.pass !== true) {
    if (feature?.status === "FAIL") return "feature source binding unverified";
    throw new Error("feature source binding unverified");
  }
  if (feature?.runtimeBlock) return feature.runtimeBlock;
  if (id === "ui-exact-424" && stageStatus("ui-environment-bootstrap") !== "PASS") return "requires UI bootstrap";
  if (id === "ui-fulltest-qualification" && stageStatus("ui-exact-424") !== "PASS") return "requires completed UI evidence";
  if (id === "server-longrun-120") {
    if (stageStatus("longrun-120-decision") !== "PASS") return "requires valid 120-minute decision and approval";
    if (longrun120Decision?.executionDecision !== "run") return "120-minute execution decision: " + longrun120Decision?.executionDecision;
    if (stageStatus("ui-server-cleanup") === "FAIL") return "UI cleanup failed";
  }
  if (["ui-environment-bootstrap", "server-longrun-120"].includes(id)) {
    const errors = validateChildCleanup();
    if (errors.length) return "unsafe child cleanup: " + errors.join("; ");
  }
  return "";
}

function assertFirstFailureClosure(stageLedger, firstFailedStage) {
  assert((stageLedger.find(stage => stage.status === "FAIL")?.id || "") === firstFailedStage,
    "earliest failed stage changed");
  for (const id of stageIds) {
    const rows = stageLedger.filter(stage => stage.id === id);
    assert(rows.length === 1, "missing or duplicate stage: " + id);
    const stage = rows[0];
    for (const item of [stage, ...(stage.checks || [])]) {
      if (item.status === "not-run") assert(item.reason, "missing reason: " + item.id);
    }
  }
}

function validateUiInputs() {
  const errors = validateCanonicalCaseInputs({
    policy: readJson(path.join(rootDir, "test/fixtures/ui_fulltest_evidence_policy_v4.json")),
    rootDir,
  });
  assert(!errors.length, "canonical UI inputs invalid: " + errors.join("; "));
  canonicalUiCaseIds = readCanonicalUiCaseIds();
  assertPolicyV4ArtifactRoot({ rootDir, outputDir: path.join(runDir, "ui-exact-424") });
}

async function runRealStage(stageId) {
  if (stageId === "preflight") {
    if (!fs.existsSync(path.join(rootDir, "server.sh"))) {
      recordFailure(stageId, "preflight", "missing required file: server.sh");
      return;
    }
    if (executionMode === "actual" && options.suite === "release" && outputDir !== canonicalReleaseOutputDir) {
      recordFailure(stageId, "preflight", `release acceptance output must be canonical: ${canonicalReleaseOutputDir}`);
      return;
    }
    if (executionMode === "actual-ui-only" && outputDir !== canonicalUiOutputDir) {
      recordFailure(stageId, "preflight", `standalone UI output must use the repository-local test root: ${canonicalUiOutputDir}`);
      return;
    }
    if (executionMode === "actual-ui-only") validateUiInputs();
    if (!fixtureMode && sourceProvenance.sourceWorktreeClean !== true) {
      recordFailure(stageId, "preflight", "current final actual acceptance requires a clean worktree; commit approved changes before running");
      return;
    }
    if (options.suite === "release") {
      const input = readValidationScope(options.scopeFile);
      releaseScope = resolveValidationScope(rootDir, input, {official: true});
      approvedScopeDigest = scopeDigest(input);
      longrun120Decision = decide120(buildLongrun120Scope());
      assert(longrun120Decision.valid,
        "release scope: " + longrun120Decision.executionDecision);
    }
    stages.push(passStage(stageId, "validate actual bundle inputs", {
      outputDir,
      runDir,
      featureCommandCount: featureCommands.length,
      uiExecution: "exact-424-policy-v4",
      uiEnvironmentOwnership: "self-contained-pid-port-artifact-ownership",
      dependencyStatus: "dependency-bootstrap-attestation",
      secretHandling: "all-role-secrets-generated-memory-only",
      roleSecretSource: "acceptance-crypto-random-generated-memory-only",
      inheritedSecretDisposition,
      roleStateSource: "role-storage-state-generated-by-acceptance",
      run120: options.run120,
      longrun120Decision: "validation scope conditional 120-minute decision",
    }));
    return;
  }

  if (stageId === "build") {
    if (invocation) markRuntimeDispatch(invocation);
    const build = officialMacBuild
      ? command("python3", ["-IB", path.join(rootDir, "test/vms/official_build_owner.py"), "produce"])
      : command("./server.sh", ["build"]);
    await runSingleCommandStage(stageId, build);
    if (stageStatus(stageId) === "PASS") {
      try {
        const officialProduct = officialMacBuild ? verifyOfficialBuildProfile() : undefined;
        uiBuildBinding = attestUiBuildBinding({officialProduct});
      } catch (error) {
        replaceStageWithValidationFailure(stageId, error.message);
        return;
      }
      const buildStage = stages.findLast(item => item.id === stageId);
      assert(buildStage?.status === "PASS", "current UI build stage was not recorded as PASS");
      buildStage.details = { ...(buildStage.details || {}), uiBuildBinding };
      if (officialMacBuild) {
        buildStage.details.officialBuildProfileSha256 = sha256File(path.join(rootDir, "build-gst-onnx", "official-build-profile.json"));
      }
      fs.appendFileSync(buildStage.logPath, [
        `command=${buildStage.command}`,
        `sourceCommitSha=${uiBuildBinding.sourceCommitSha}`,
        `sourceWorktreeStatusSha256=${uiBuildBinding.sourceWorktreeStatusSha256}`,
        `buildPath=${uiBuildBinding.buildPath}`,
        `buildSha256=${uiBuildBinding.buildSha256}`,
      ].join("\n") + "\n");
    }
    return;
  }

  if (stageId === "feature-gates") {
    if (officialMacBuild && (stageStatus("build") !== "PASS" || !uiBuildBinding)) {
      stages.push(notRunStage(stageId, "requires verified official Full Profile build"));
      return;
    }
    await runCommandListStage(stageId, featureCommands, stageStatus("build") !== "PASS", null, checkContinuationSource);
    return;
  }

  if (stageId === "server-longrun-30") {
    const childDir = path.join(runDir, "server-longrun-30");
    const childSummaryPath = path.join(childDir, "summary.json");
    await runSingleCommandStage(stageId, command("./server.sh", [
      "verify-v390-server-longrun",
      "--duration-minutes", "30",
      "--output-dir", childDir,
    ]), childSummaryPath);
    if (fs.existsSync(childSummaryPath)) longrun30Summary = readRunnerSummary(fs.readFileSync(childSummaryPath));
    if (stageStatus(stageId) === "PASS") {
      const errors = validateLongrunSummary(longrun30Summary, 30, childDir);
      if (errors.length > 0) replaceStageWithValidationFailure(stageId, errors.join("; "));
    }
    return;
  }

  if (stageId === "ui-environment-bootstrap") {
    if (options.suite === "release") validateUiInputs();
    assertCurrentUiBuildBinding();
    const startedAt = Date.now();
    uiAcquisitionStarted = true;
    uiEnvironmentHandle = await startSelfContainedUiEnvironment({
      rootDir,
      runId,
      fixtureMode: false,
      playwrightModulePath: options.uiPlaywrightModulePath,
      chromePath: options.uiChromePath,
      buildPath: options.uiBuildPath,
    });
    uiPostProducerSecretScanner = uiEnvironmentHandle.createRetainedArtifactSecretScanner();
    uiEnvironmentSummary = uiEnvironmentHandle.attestation;
    uiEnvironmentSummary.uiBuildBinding = uiBuildBinding;
    const bootstrapSummaryPath = path.join(runDir, "ui-environment-bootstrap.json");
    writeJson(bootstrapSummaryPath, uiEnvironmentSummary);
    const endedAt = Date.now();
    stages.push(makeStage({
      id: stageId,
      status: "PASS",
      command: "bootstrap acceptance-owned throwaway server/auth roles/Playwright storage-state",
      exitCode: 0,
      startedAt: new Date(startedAt).toISOString(),
      endedAt: new Date(endedAt).toISOString(),
      durationMs: endedAt - startedAt,
      logPath: writeStageLog(stageId, [JSON.stringify(uiEnvironmentSummary)]),
      summaryPath: bootstrapSummaryPath,
      tail: [],
      checks: [
        { id: "dependency-bootstrap-attestation", status: uiEnvironmentSummary.dependency?.browserLaunchVerified === true ? "PASS" : "FAIL" },
        { id: "role-storage-state-generated-by-acceptance", status: uiEnvironmentSummary.roles?.every(item => item.storageStateMode === "0600") ? "PASS" : "FAIL" },
        { id: "self-contained-pid-port-artifact-ownership", status: uiEnvironmentSummary.actualRuntimeEvidence === true ? "PASS" : "FAIL" },
      ],
      details: uiEnvironmentSummary,
    }));
    if (stages.at(-1).checks.some(check => check.status !== "PASS")) {
      replaceStageWithValidationFailure(stageId, "UI bootstrap ownership or dependency unverified");
      stages.at(-1).safetyStop = true;
    }
    return;
  }
  if (stageId === "ui-exact-424") {
    assert(uiEnvironmentHandle?.runtime, "self-contained UI environment was not acquired");
    assertCurrentUiBuildBinding();
    const childDir = path.join(runDir, "ui-exact-424");
    const childSummaryPath = path.join(childDir, "summary.json");
    const args = [
      "run-v390-ui-native-exact-cases",
      "--output-dir", childDir,
      "--http-base", uiEnvironmentHandle.runtime.httpBase,
      "--role-state-map", uiEnvironmentHandle.runtime.roleStateMapPath,
      "--server-log", uiEnvironmentHandle.runtime.serverLogPath,
      "--runtime-descriptor", uiEnvironmentHandle.runtimeDescriptorPath,
      "--build-path", options.uiBuildPath,
    ];
    if (options.uiPlaywrightModulePath) args.push("--playwright-module-path", options.uiPlaywrightModulePath);
    if (options.uiChromePath) args.push("--chrome-path", options.uiChromePath);
    await runSingleCommandStage(stageId, command("./server.sh", args, uiEnvironmentHandle.exactCaseEnv), childSummaryPath);
    const errors = [];
    const interrupted = stages.at(-1).safetyStop;
    stages.at(-1).safetyStop = true;
    try {
      if (fs.existsSync(childSummaryPath)) uiAutomationSummary = readJson(childSummaryPath);
      errors.push(...validateCanonicalParentAfterChildExit(uiAutomationSummary, childDir));
      const acceptanceSecretArtifactIntegrity = uiEnvironmentHandle.assertSecretsAbsentFromArtifacts(childDir);
      const invalidScan = acceptanceSecretArtifactIntegrity.status !== "PASS" ||
          acceptanceSecretArtifactIntegrity.verificationSource !== "exact-and-runtime-artifact-byte-scan-before-secret-release" ||
          Number(acceptanceSecretArtifactIntegrity.scannedFiles) < 1 || Number(acceptanceSecretArtifactIntegrity.scannedBytes) < 1;
      if (invalidScan) {
        errors.push("exact/runtime secret artifact scan evidence mismatch");
      }
      if (uiAutomationSummary) uiEnvironmentHandle.assertSecretsAbsentFromArtifacts(childDir);
      stages.at(-1).safetyStop = interrupted || invalidScan || uiCanonicalParentValidation?.censusComplete !== true;
      if (errors.length === 0 && uiCanonicalParentValidation?.censusComplete === true) {
        if (uiCanonicalParentValidation.eligible === true) {
          const finalizer = readJson(uiAutomationSummary.suiteFinalizer.summaryPath);
          stages.at(-1).safetyStop = true;
          const produced = producePolicyV4EvidenceFromCanonicalParent({
          canonicalParentSummary: uiAutomationSummary,
          canonicalParentValidation: uiCanonicalParentValidation,
          rootDir,
          outputDir: childDir,
          manifest: readJson(path.join(rootDir, "test/fixtures/v390_ui_native_exact_cases.json")),
          canonical: readJson(path.join(rootDir, "test/fixtures/ui_fulltest_case_manifest_policy_v4.json")),
          selectedAdapter: finalizer.selectedAdapter,
          buildPath: options.uiBuildPath,
          runnerPath: path.join(rootDir, "scripts/internal/run_v390_ui_native_exact_cases.mjs"),
          serverLogPath: uiEnvironmentHandle.runtime.serverLogPath,
          visualMatrixProbes: finalizer.visualMatrixProbes,
          summaryFilePath: path.join(childDir, "policy-v4-summary.json"),
          canonicalParentSummaryPath: childSummaryPath,
          sourceBinding: {
            gitCommit: sourceProvenance.commitSha,
            worktreePatchSha256: sourceProvenance.sourcePatchSha256,
            allowedArtifactRoot: path.relative(rootDir, sourceProvenance.allowedArtifactRoot),
          },
          });
          uiPolicyRawSummary = produced.summary;
          uiPolicyRawSummaryPath = produced.summaryPath;
          assertPostProducerSecretsAbsent(childDir);
          stages.at(-1).safetyStop = interrupted;
        }
      }
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
    if (errors.length > 0) replaceStageWithValidationFailure(stageId, errors.join("; "));
    return;
  }

  if (stageId === "ui-server-cleanup") {
    const cleanup = uiEnvironmentCleanup || await stopSelfContainedUiEnvironment(uiEnvironmentHandle);
    uiEnvironmentCleanup = cleanup;
    const cleanupErrors = validateUiEnvironmentCleanupEvidence(cleanup);
    if (uiPolicyRawSummary && uiPolicyRawSummaryPath) {
      uiPolicyRawSummary.cleanup = cleanup;
      writeJson(uiPolicyRawSummaryPath, uiPolicyRawSummary);
    }
    if (cleanup.status !== "PASS" || cleanupErrors.length > 0) {
      recordFailure(stageId, "stop exact UI throwaway server", `UI throwaway server/port cleanup failed: ${cleanupErrors.join("; ")}`, true);
    }
    else stages.push(passStage(stageId, "stop exact UI throwaway server and verify ports", cleanup));
    return;
  }

  if (stageId === "ui-fulltest-qualification") {
    const evidenceSummaryPath = uiPolicyRawSummaryPath ||
      path.join(runDir, "ui-exact-424", "summary.json");
    const qualificationDir = path.join(runDir, "ui-fulltest-qualification");
    const evaluationPath = path.join(qualificationDir, "evaluation.json");
    await runSingleCommandStage(stageId, command("./server.sh", [
      "verify-ui-fulltest-evidence-policy-v4",
      "--summary", evidenceSummaryPath,
      "--output-dir", qualificationDir,
      collecting ? "--collect-ui" : "--require-eligible",
    ]), evaluationPath);
    if (fs.existsSync(evaluationPath)) policyEvaluation = readJson(evaluationPath);
    return;
  }

  if (stageId === "longrun-120-decision") {
    const scope = buildLongrun120Scope();
    longrun120Decision = decide120(scope);
    if (!longrun120Decision.valid || longrun120Decision.executionDecision === "hold-awaiting-approval") {
      recordFailure(stageId, "evaluate validation scope change scope", JSON.stringify(longrun120Decision));
    } else {
      stages.push(passStage(stageId, "evaluate validation scope change scope", longrun120Decision));
    }
    return;
  }

  if (stageId === "server-longrun-120") {
    const childDir = path.join(runDir, "server-longrun-120");
    const childSummaryPath = path.join(childDir, "summary.json");
    // 승인된 fixture와 공식 실행이 같은 하위 명령·권한 전달 경로를 통과한다.
    const spec = command("./server.sh", ["verify-v390-server-longrun", "--duration-minutes", "120",
      "--approved-scope-digest", approvedScopeDigest, "--output-dir", childDir, ...(fixtureMode ? ["--fixture-pass"] : [])],
      {MEDIA_SERVER_VALIDATION_SCOPE: path.resolve(options.scopeFile)});
    await runSingleCommandStage(stageId, spec, childSummaryPath);
    if (fs.existsSync(childSummaryPath)) longrun120Summary = readRunnerSummary(fs.readFileSync(childSummaryPath));
    if (stageStatus(stageId) === "PASS" && !fixtureMode) {
      const errors = validateLongrunSummary(longrun120Summary, 120, childDir);
      if (errors.length > 0) replaceStageWithValidationFailure(stageId, errors.join("; "));
    }
    return;
  }

  if (stageId === "cleanup") {
    const errors = validateChildCleanup();
    if (officialMacBuild && stageStatus("build") === "PASS") {
      try {
        execFileSync("python3", ["-IB", path.join(rootDir, "test/vms/official_build_owner.py"),
          options.suite === "stabilization" ? "consume" : "final"], {stdio:"pipe"});
      } catch (error) {
        errors.push(error.message);
      }
    }
    const measuredCleanup = cleanupEvidence();
    if (sharedReviewRun && !failedStage) {
      const feature = stages.find(stage => stage.id === "feature-gates");
      measuredCleanup.reviewScreenshots = sealReviewImages(rootDir, outputDir, runDir, feature.checks, reviewRunBinding);
    }
    if (measuredCleanup.status !== "PASS") {
      errors.push(...measuredCleanup.checks.filter(item => item.status === "FAIL").map(item => `${item.check} failed`));
    }
    if (errors.length > 0) {
      cleanupFailed = true;
      recordFailure(stageId, "cleanup validation", errors.join("; "), true);
    } else {
      stages.push(passStage(stageId, "validate child cleanup and preserved evidence", measuredCleanup));
    }
    return;
  }

  if (stageId === "ui-final-integrity") {
    runUiFinalIntegrityStage();
    return;
  }

  if (stageId === "final-integrity") {
    const now = new Date().toISOString();
    const logPath = path.join(runDir, `${stageId}.log`);
    const stage = makeStage({
      id: stageId,
      status: "PASS",
      command: `./server.sh verify-v390-final-evidence-integrity --summary ${summaryPath}`,
      exitCode: 0,
      startedAt: now,
      endedAt: now,
      durationMs: 0,
      logPath,
      summaryPath,
      tail: [],
      checks: [],
    });
    stages.push(stage);
    normalizeTextArtifacts(runDir);
    finalizedSourceProvenanceEnd = collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
    writeAcceptanceArtifacts();
    const result = await runCommand(command("./server.sh", [
      "verify-v390-final-evidence-integrity",
      "--summary", summaryPath,
    ], options.scopeFile ? {MEDIA_SERVER_VALIDATION_SCOPE:path.resolve(options.scopeFile)} : {}), logPath);
    if (result.exitCode !== 0) {
      Object.assign(stage, {
        status: "FAIL",
        exitCode: result.exitCode, actualExitCode: result.actualExitCode, signal: result.signal, error: result.error,
        startedAt: result.startedAt,
        endedAt: result.endedAt,
        durationMs: result.durationMs,
        tail: result.tail,
      });
      failedStage ||= stageId;
      failedCommand ||= stage.command;
    }
    return;
  }

  if (stageId === "report") {
    stages.push(passStage(stageId, "write acceptance summary/report", { summaryPath, reportPath }));
    normalizeTextArtifacts(runDir);
    writeAcceptanceArtifacts();
  }
}

async function runFixtureStage(stageId) {
  if (options.fixtureFailStage === stageId) {
    recordFailure(stageId, `fixture fail ${stageId}`,
      options.contractRetainedSecretFinalArtifact === "first-failure"
        ? "round3-acceptance-final-secret-canary"
        : `fixture failure at ${stageId}`);
    return;
  }
  if (stageId === "server-longrun-120" && options.scopeFile) {
    await runRealStage(stageId);
    return;
  }
  if (stageId === "build") {
    uiBuildBinding = {
      ...attestUiBuildBinding({ fixtureMode: true }),
      fixtureMode: true,
    };
    stages.push(passStage(stageId, "fixture current-source UI build binding", { uiBuildBinding }));
    return;
  }
  if (stageId === "ui-environment-bootstrap") {
    assertCurrentUiBuildBinding();
    uiEnvironmentHandle = await startSelfContainedUiEnvironment({
      rootDir,
      runId,
      fixtureMode: true,
      buildPath: uiBuildBinding.buildPath,
      contractFixtureSecretValues: options.contractRetainedSecretFinalArtifact
        ? ["round3-acceptance-final-secret-canary"] : [],
    });
    if (options.contractRetainedSecretFinalArtifact) {
      uiPostProducerSecretScanner = uiEnvironmentHandle.createRetainedArtifactSecretScanner();
    }
    uiEnvironmentSummary = uiEnvironmentHandle.attestation;
    uiEnvironmentSummary.uiBuildBinding = uiBuildBinding;
    const bootstrapSummaryPath = path.join(runDir, "ui-environment-bootstrap.json");
    writeJson(bootstrapSummaryPath, uiEnvironmentSummary);
    const stage = passStage(stageId, "fixture self-contained UI environment wiring", uiEnvironmentSummary);
    stage.summaryPath = bootstrapSummaryPath;
    stages.push(stage);
    return;
  }
  if (stageId === "ui-exact-424" &&
      options.contractRetainedSecretFinalArtifact === "post-producer") {
    const childDir = path.join(runDir, "ui-exact-424");
    fs.mkdirSync(childDir, { recursive: true });
    assert(uiPostProducerSecretScanner,
      "retained scanner must be owned before the Policy producer/post-producer scan");
    uiPolicyRawSummaryPath = path.join(childDir, "policy-v4-summary.json");
    uiPolicyRawSummary = {
      schema: "media-server.ui-automation-evidence.v4",
      contractDiagnostic: "round3-acceptance-final-secret-canary",
    };
    writeJson(uiPolicyRawSummaryPath, uiPolicyRawSummary);
    assertPostProducerSecretsAbsent(childDir);
    throw new Error("contract post-producer retained-secret scan unexpectedly passed");
  }
  if (stageId === "ui-exact-424" &&
      options.contractRetainedSecretFinalArtifact === "child-artifact") {
    const childDir = path.join(runDir, "ui-exact-424");
    fs.mkdirSync(childDir, { recursive: true });
    fs.writeFileSync(path.join(childDir, "retained-secret-child.txt"),
      "round3-acceptance-final-secret-canary\n", { mode: 0o600 });
    uiEnvironmentHandle.assertSecretsAbsentFromArtifacts(childDir);
    throw new Error("contract child retained-secret scan unexpectedly passed");
  }
  if (stageId === "feature-gates") {
    await runCommandListStage(stageId, featureCommands, stageStatus("build") !== "PASS", async (spec, logPath) => {
      const failed = options.fixtureFailFeatureCommand === spec.id;
      const message = "fixture " + (failed ? "failure at" : "pass") + " feature check " + spec.id;
      fs.writeFileSync(logPath, message + "\n");
      return {exitCode: failed ? 1 : 0, durationMs: 0, tail: [message]};
    });
    return;
  }
  if (stageId === "ui-server-cleanup") {
    uiEnvironmentCleanup = uiEnvironmentCleanup || await stopSelfContainedUiEnvironment(uiEnvironmentHandle);
    const errors = validateUiEnvironmentCleanupEvidence(uiEnvironmentCleanup);
    if (uiEnvironmentCleanup.status !== "PASS" || errors.length > 0) {
      recordFailure(stageId, "fixture UI environment cleanup", errors.join("; ") || "fixture UI cleanup failed", true);
    } else {
      stages.push(passStage(stageId, "fixture UI environment cleanup", uiEnvironmentCleanup));
    }
    return;
  }
  if (stageId === "cleanup" && options.fixtureCleanupFail) {
    cleanupFailed = true;
    recordFailure(stageId, "fixture cleanup", "fixture cleanup failure", true);
    return;
  }
  if (stageId === "ui-final-integrity") {
    const evidencePath = path.join(runDir, "ui-final-integrity.json");
    uiFinalIntegrityEvidence = writeUiFinalIntegrityEvidenceAtomic(evidencePath, {
      schema: "media-server.v390-ui-final-integrity.v1",
      contractFixture: true,
      status: "PASS",
      finalEvidenceEligible: false,
      runId,
      reasons: ["contract-fixture-is-not-execution-evidence"],
      ...(options.contractRetainedSecretFinalArtifact === "ui-final-integrity"
        ? { contractDiagnostic: "round3-acceptance-final-secret-canary" } : {}),
    });
    stages.push(passStage(stageId, "contract fixture UI final-integrity boundary", {
      summaryPath: evidencePath,
    }));
    stages[stages.length - 1].summaryPath = evidencePath;
    return;
  }
  if (stageId === "final-integrity" && failedStage) {
    stages.push(makeStage({
      id: stageId,
      status: "FAIL",
      command: "fixture final-integrity validates complete canonical evidence",
      exitCode: 1,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      durationMs: 0,
      logPath: writeStageLog(stageId, ["incomplete canonical evidence"]),
      summaryPath,
      tail: ["incomplete canonical evidence"],
      checks: [],
    }));
    return;
  }
  if (stageId === "ui-fulltest-qualification" &&
      options.contractRetainedSecretFinalArtifact === "evaluation") {
    policyEvaluation = { contractDiagnostic: "round3-acceptance-final-secret-canary" };
  }
  if (stageId === "report" && options.contractRetainedSecretFinalArtifact === "report") {
    stages.push(passStage(stageId, "write acceptance summary/report", { fixture: true }));
    writeAcceptanceArtifacts();
    fs.appendFileSync(reportPath, "round3-acceptance-final-secret-canary\n", "utf8");
    return;
  }
  if (stageId === "longrun-120-decision") {
    const scope = buildLongrun120Scope();
    longrun120Decision = decide120(scope);
    if (!longrun120Decision.valid || longrun120Decision.executionDecision === "hold-awaiting-approval") {
      recordFailure(stageId, "fixture validation scope change scope", JSON.stringify(longrun120Decision));
    } else {
      stages.push(passStage(stageId, "fixture validation scope change scope", longrun120Decision));
    }
    return;
  }
  stages.push(passStage(stageId, `fixture pass ${stageId}`, { fixture: true }));
}

async function runSingleCommandStage(stageId, commandSpec, childSummaryPath = "") {
  const logPath = path.join(runDir, `${stageId}.log`);
  const result = await runCommand(commandSpec, logPath);
  const stage = makeStage({
    id: stageId,
    status: result.exitCode === 0 ? "PASS" : "FAIL",
    command: commandText(commandSpec),
    exitCode: result.exitCode,
    actualExitCode: result.actualExitCode, signal: result.signal, error: result.error,
    safetyStop: interruptedCommand(result),
    startedAt: result.startedAt,
    endedAt: result.endedAt,
    durationMs: result.durationMs,
    logPath,
    summaryPath: childSummaryPath,
    tail: result.tail,
    checks: [],
  });
  stages.push(stage);
  if (result.exitCode !== 0) {
    failedStage ||= stageId;
    failedCommand ||= stage.command;
  }
}

// 공개 명령·순서와 개별 실패 기록은 유지한다. 세 명령이 정확히 연속될 때만
// 동일 자식의 메모리에서 현행 판독을 공유하며 이전 실행의 파일은 판정에 사용하지 않는다.
async function runInventoryCommands(stageId, commands, first) {
  const logs = commands.map((spec, offset) =>
    path.join(runDir, `${stageId}-${String(first + offset + 1).padStart(2, "0")}-${spec.id}.log`));
  const completed = [];
  let invalid = false;
  const worker = command(process.execPath, ["scripts/internal/inventory_gate_batch.mjs", ...logs]);
  const result = await runCommand(worker, path.join(runDir, stageId + "-inventory-batch.log"), message => {
    if (invalid || message?.index !== completed.length || completed.length >= commands.length ||
        message.command!==commands[completed.length].args[0] || message.logPath!==logs[completed.length] ||
        message.file!==['verify_feature_implementation_evidence.mjs','verify_project_feature_test_inventory.mjs',
          'verify_feature_inventory_coverage.mjs'][completed.length] ||
        !Number.isSafeInteger(message.durationMs) || message.durationMs < 0) invalid = true;
    else completed.push(message);
  });
  const drift=completed.findIndex((item,index)=>item.pid!==result.pid ||
    !fs.existsSync(logs[index]) || item.logSha256!==sha256File(logs[index]));
  if(drift>=0){invalid=true;completed.length=drift;}
  const success = !invalid && result.exitCode === 0 && result.actualExitCode===0 &&
    !result.error && !result.signal && completed.length === commands.length;
  const failed = success ? -1 : Math.min(completed.length, commands.length - 1);
  return commands.slice(0, success ? commands.length : failed + 1).map((spec, index) => {
    const logPath = logs[index];
    const failure = index === failed;
    if (failure) fs.appendFileSync(logPath, "\nInventory batch failed or incomplete\n" + result.tail.join("\n") + "\n");
    const output = fs.readFileSync(logPath, "utf8");
    process.stdout.write(output);
    const durationMs = failure ? result.durationMs - completed.slice(0,index).reduce((a,b) => a+b.durationMs,0) : completed[index].durationMs;
    return {id:spec.id, status:failure ? "FAIL" : "PASS", command:commandText(spec),
      batchCompletion:completed[index]??null, batchExitCode:result.actualExitCode, batchPid:result.pid,
      exitCode:failure ? result.exitCode || 1 : 0, durationMs, logPath, tail:tailLines(output),
      actualExitCode:failure ? result.actualExitCode : null, signal:failure ? result.signal : null,
      error:failure ? result.error : null, batchLogPath:path.join(runDir, stageId + "-inventory-batch.log"),
      runner:"scripts/internal/inventory_gate_batch.mjs"};
  });
}

async function runCommandListStage(stageId, commands, buildUnavailable = false, simulate = null, checkSource = null) {
  const startedAt = new Date().toISOString();
  const checks = [];
  let runtimeBlock = "";
  let safetyStop = "";
  // 서버와 포트를 공유하는 검사만 정리 증명에 의존한다. 정적 검사와 격리된 컴파일은 계속한다.
  const runtimeIds = new Set([
    "v390-vlm-incident-rule-provenance", "v390-vlm-promotion-trust-boundary",
    "v390-reid-readiness-consistency", "v390-onvif-source-view-atomicity",
    "v390-analysis-registry-durable-write", "v450-A-http", "v450-release-http",
    "ops-source-registry-api", "v390-review4-lab-core-api", "auth-users", "auth-bootstrap", "auth-routes", "whep-local-signaling",
  ]);
  for (let index = 0; index < commands.length; index += 1) {
    const spec = commands[index];
    const stateful = runtimeIds.has(spec.id) || Boolean(spec.env?.MEDIA_SERVER_TEST_OUTPUT_DIR);
    const needsBuild = stateful || spec.id==="storage-application-contracts" || (spec.id.startsWith("v450-") &&
      !["v450-A-ui-state", "v450-registration"].includes(spec.id));
    const reason = safetyStop || (needsBuild && buildUnavailable && "requires successful build") ||
      (stateful && runtimeBlock);
    if (reason) {
      checks.push({id: spec.id, status: "not-run", reason, command: commandText(spec), exitCode: null, logPath: ""});
      continue;
    }
    const inventory = ["verify-feature-implementation-evidence", "verify-project-inventory", "verify-feature-inventory-coverage"];
    if (!simulate && inventory.every((name, offset) => {
      const next = commands[index + offset];
      return next?.file === "./server.sh" && next.args.length === 1 && next.args[0] === name &&
        next.id === name.slice(7) && !Object.keys(next.env ?? {}).length;
    })) {
      const results = await runInventoryCommands(stageId, commands.slice(index, index + inventory.length), index);
      checks.push(...results);
      index += results.length - 1;
      const failure = results.find(item => item.status === "FAIL");
      if (failure) {
        failedStage ||= stageId;
        failedCommand ||= failure.command;
        safetyStop = interruptedCommand(failure) ? "inventory interrupted by " + (failure.signal || failure.actualExitCode) : checkSource?.() || "";
      }
      continue;
    }
    const logPath = path.join(runDir, `${stageId}-${String(index + 1).padStart(2, "0")}-${spec.id}.log`);
    let result;
    try {
      if(!simulate && spec.id==='ops-source-registry-api' && spec.env?.MEDIA_SERVER_MANAGED_POST_ORIGINAL && invocation){
        spec.env.MEDIA_SERVER_SOURCE_CHECKS=JSON.stringify(sharedSourceChecks(checks,file=>{
          assert(path.dirname(file)===runDir && fs.realpathSync(file)===file,'foreign source check');
          return fs.readFileSync(file);
        }));
      }
      if(!simulate && spec.id==="v390-review4-lab-core-api"){
        // 이 자식의 기동 전 거부만 자원 미취득이다. 기동 후 실패에는 종전 정리 요건을 유지한다.
        const messages=[];
        result=await runCommand(spec,logPath,message=>messages.push(message));
        if(result.actualExitCode===1 && !result.signal && !result.error && messages.length===1 &&
            messages[0]?.stage==="lab-package-rejected-before-acquisition" && messages[0].pid===result.pid)
          result.cleanup={acquired:false,stage:messages[0].stage,pid:result.pid};
      }else if(!simulate && ["auth-bootstrap","auth-routes","auth-users"].includes(spec.id)){
        result=await runCommand({...spec,authReturn:true},logPath);
        const wire=result.returnWire;
        delete result.returnWire;
        try{
          if(result.signal || result.error)throw Error("abnormal authentication exit");
          result.cleanup=await verifyAuthReturn(wire,spec.id,result.pid,result.actualExitCode);
        }catch{
          result.exitCode ||= 1;
          result.tail.push("authentication resource return unconfirmed");
        }
      }else result = await (simulate || runCommand)(spec, logPath);
    } catch (error) {
      result = {exitCode: 1, actualExitCode: null, error: error.message, tail: [error.message]};
      fs.appendFileSync(logPath, error.message + "\n");
    }
    if (interruptedCommand(result)) {
      safetyStop = "interruption or resource limit at " + spec.id;
    }
    if (!simulate && spec.env?.MEDIA_SERVER_TEST_OUTPUT_DIR) {
      const args = [spec.env.MEDIA_SERVER_TEST_OUTPUT_DIR, spec.env.MEDIA_SERVER_STABILIZATION_RUN, rootDir, spec.id];
      try {
        if (result.exitCode === 0) result.artifacts = verifyReviewTestArtifacts(...args);
        else result.cleanup = verifyFailedReviewCleanup(...args, fs.readFileSync(logPath,"utf8"));
      } catch (error) {
        result.exitCode = 1;
        if (error.interruption) {
          result.interruption = error.interruption;
          safetyStop = "review interrupted: " + error.interruption;
        }
        result.tail.push("child artifact binding: " + error.message);
      }
    }
    if (result.exitCode !== 0) {
      failedStage ||= stageId;
      failedCommand ||= commandText(spec);
      if (stateful && !simulate && !result.cleanup) runtimeBlock = "cleanup unverified after " + spec.id;
      safetyStop ||= checkSource?.() || "";
    }
    checks.push({
      id: spec.id,
      status: result.exitCode === 0 ? "PASS" : "FAIL",
      command: commandText(spec),
      logPath,
      ...result,
    });
  }
  const passed = checks.length === commands.length && checks.every(item => item.status === "PASS");
  stages.push(makeStage({
    id: stageId,
    status: passed ? "PASS" : "FAIL",
    command: String(commands.length) + " current feature commands",
    exitCode: passed ? 0 : 1,
    runtimeBlock: safetyStop || runtimeBlock,
    safetyStop,
    startedAt,
    endedAt: new Date().toISOString(),
    durationMs: checks.reduce((sum, item) => sum + Number(item.durationMs || 0), 0),
    logPath: "",
    summaryPath: "",
    tail: [],
    checks,
  }));
}

// 최초 결속은 유지한다. feature 출력 이탈을 장시간/UI 시작 전에 잡되 최종 gate를 대체하지 않는다.
function checkContinuationSource() {
  try {
    const current = collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
    if (current.commitSha === sourceProvenance.commitSha && current.branch === sourceProvenance.branch &&
        current.sourcePatchSha256 === sourceProvenance.sourcePatchSha256) return "";
    return "source changed after failure";
  } catch (error) {
    return "source identity unverified: " + error.message;
  }
}

function interruptedCommand(result) {
  return Boolean(result.signal || [130, 137, 143, 152, 153].includes(result.actualExitCode));
}

// 완료된 빌드와 실제 검사를 같은 제품, archive, SDK에 결속한다.
function verifyOfficialBuildProfile() {
  execFileSync("python3", ["-IB", path.join(rootDir, "test/vms/official_build_profile.py"),
    "consume", "--root", rootDir, "--build", path.join(rootDir, "build-gst-onnx"),
    "--prefix", process.env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX], {stdio:"pipe"});
  return readJson(path.join(rootDir, "build-gst-onnx", "official-build-profile.json")).products.media_server;
}

function verifyFeatureSourceBinding() {
  const current=collectSourceProvenanceWithAllowedArtifacts(rootDir,outputDir);
  const evidence={initial:sourceProvenance,current,pass:
    current.commitSha===sourceProvenance.commitSha&&current.branch===sourceProvenance.branch&&
    current.sourcePatchSha256===sourceProvenance.sourcePatchSha256};
  const file=path.join(runDir,"feature-source-binding.json");writeJson(file,evidence);
  const stage=stages.find(item=>item.id==="feature-gates");stage.sourceBinding={pass:evidence.pass,evidencePath:file};
  const profile = stages.find(item => item.id === "build" && item.status === "PASS")?.details?.officialBuildProfileSha256;
  if (profile && stage.status !== "not-run") {
    try {
      verifyOfficialBuildProfile();
      assert(sha256File(path.join(rootDir, "build-gst-onnx", "official-build-profile.json")) === profile,
        "official build profile receipt changed during feature checks");
    } catch (error) {
      stage.runtimeBlock = "official build identity changed during feature checks";
      replaceStageWithValidationFailure("feature-gates", error.message);
      return;
    }
  }
  if(!evidence.pass)replaceStageWithValidationFailure("feature-gates",
    `source binding changed before longrun: ${sourceProvenance.sourcePatchSha256} -> ${current.sourcePatchSha256}; paths=${current.unapprovedDirtyPaths.join(",")}`);
}

function runCommand(spec, logPath, onMessage) {
  return new Promise((resolve) => {
    const started = Date.now();
    const startedAt = new Date(started).toISOString();
    const chunks = [];
    const stream = fs.createWriteStream(logPath, { flags: "w" });
    let settled = false;
    const env=childProcessEnv(spec.env, spec.args.includes("--approved-scope-digest") || spec.args.includes("verify-v390-final-evidence-integrity"));
    if(spec.authReturn)env.MEDIA_SERVER_AUTH_RETURN_PIPE="1";
    else delete env.MEDIA_SERVER_AUTH_RETURN_PIPE;
    const child = spawn(spec.file, spec.args, {
      cwd: rootDir,env,
      stdio: ["ignore","pipe","pipe",...(onMessage?["ipc"]:spec.authReturn?["pipe"]:[])],
    });
    let returnWire="";
    if(spec.authReturn && child.stdio?.[3]){
      child.stdio[3].setEncoding("utf8").on("data",text=>{returnWire+=text;});
      child.stdio[3].on("error",()=>{returnWire="invalid";});
    }
    if (onMessage) child.on("message", onMessage);
    const collect = (chunk, output) => {
      const text = String(chunk);
      chunks.push(text);
      stream.write(text);
      output.write(text);
    };
    child.stdout.on("data", chunk => collect(chunk, process.stdout));
    child.stderr.on("data", chunk => collect(chunk, process.stderr));
    const finish = (actualExitCode, signal, error) => {
      const extra = error ? error.message + "\n" : "";
      if (settled) return;
      settled = true;
      if (extra) { chunks.push(extra); stream.write(extra); }
      const ended = Date.now();
      stream.end(() => resolve({
        exitCode: actualExitCode ?? 1, actualExitCode, signal, error: error?.message || null,
        ...(onMessage?{pid:child.pid}:{}),
        ...(spec.authReturn?{pid:child.pid,returnWire}:{}),
        startedAt,
        endedAt: new Date(ended).toISOString(),
        durationMs: ended - started,
        tail: tailLines(chunks.join("")),
      }));
    };
    let spawnError;
    child.on("error", error => { spawnError = error; });
    child.on("close", (code, signal) => finish(spawnError ? null : code, signal, spawnError));
  });
}

function childProcessEnv(overrides = {}, needsRemote = false) {
  const env = { ...process.env };
  if (!needsRemote) delete env.SSH_AUTH_SOCK;
  delete env.MEDIA_SERVER_SOURCE_CHECKS;
  delete env.MEDIA_SERVER_METADATA_ORIGINAL;
  delete env.MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD;
  delete env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  return { ...env, MEDIA_SERVER_SKIP_LOCAL_ENV: "1", ...overrides };
}

function replaceStageWithValidationFailure(stageId, message) {
  const index = stages.findIndex(item => item.id === stageId);
  assert(index >= 0, `stage not found for validation failure: ${stageId}`);
  stages[index] = { ...stages[index], status: "FAIL", exitCode: stages[index].exitCode || 1, validationError: message };
  failedStage ||= stageId;
  failedCommand ||= stages[index].command;
}

function recordFailure(stageId, commandValue, message, cleanupFailure = false) {
  if (cleanupFailure) cleanupFailed = true;
  if (stages.some(stage => stage.id === stageId)) {
    replaceStageWithValidationFailure(stageId, message);
    return;
  }
  const now = new Date().toISOString();
  stages.push(makeStage({
    id: stageId,
    status: "FAIL",
    command: commandValue,
    exitCode: 1,
    startedAt: now,
    endedAt: now,
    durationMs: 0,
    logPath: writeStageLog(stageId, [message]),
    summaryPath: "",
    tail: [message],
    checks: [],
  }));
  failedStage ||= stageId;
  failedCommand = failedCommand || commandValue;
}

function buildActualSummary() {
  const executionPassed = failedStage === "" && !cleanupFailed && !stages.some(stage => stage.status === "FAIL");
  const fullSuiteEligibility = collecting ? {
    status:"ineligible", uiFulltestPass:false, finalEvidenceEligible:false,
    reasons:["awaiting-supervisor-cleanup-and-independent-review"],
  } : evaluateV390FullSuiteEligibility({
    executionPassed,
    executionMode,
    policyEvaluation,
    canonicalCaseIds: canonicalUiCaseIds,
  });
  const knownUiClosureBlockers = [...fullSuiteEligibility.reasons];
  const firstFailure = buildFirstFailure();
  const sourceProvenanceEnd = finalizedSourceProvenanceEnd ||
    collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
  const canonicalCommandSetSha256 = sha256Text(JSON.stringify(finalAcceptanceCommandSet));
  return {
    schema: "media-server.v390-test-acceptance-bundle.v1",
    invocationId: invocation?.id || null,
    runId,
    command: `./server.sh verify-v390-test-acceptance-bundle ${rawArgs.join(" ")}`,
    sourceProvenance,
    sourceProvenanceEnd,
    uiBuildBinding,
    outputPreparation,
    executionMode,
    suite: options.suite,
    dryRun: false,
    fixtureMode,
    ...(collecting ? {purpose:"collect-ui",uiFulltestPass:false,releaseVerified:false,
      collectionPlatform:process.platform+"-"+process.arch,
      collectionSdk:readJson(path.join(invocation.directory,"sdk.json")).digest} : {}),
    result: !executionPassed ? "FAIL" : collecting ? "COLLECTING" : "PASS",
    stopOnFirstFail: false,
    failedStage,
    failedCommand,
    outputDir,
    runDir,
    summaryPath,
    reportPath,
    finalAcceptanceCommandSet,
    canonicalCommandSetSha256,
    stageOrder: stageIds,
    stages,
    executedCommands: buildExecutedCommandLedger(),
    firstFailure,
    failures: buildFailures(),
    priorFirstFailure,
    localReadiness: stageStatus("feature-gates"),
    longrun30: childEvidence("server-longrun-30", longrun30Summary),
    uiTemporaryRoot: uiEnvironmentSummary?.runtimeDescriptor?.temporaryRoot || "",
    uiEnvironment: uiEnvironmentSummary ? {
      ...uiEnvironmentSummary,
      cleanup: uiEnvironmentCleanup,
    } : {
      schema: "media-server.v390-acceptance-ui-environment.v1",
      result: "not-run",
      fixtureMode,
      dependency: { status: "dependency-bootstrap-attestation", browserLaunchVerified: false },
      secretHandling: "all-role-secrets-generated-memory-only",
      roleSecretSource: "acceptance-crypto-random-generated-memory-only",
      ownership: {
        serverStartedByAcceptance: true,
        portsAllocatedByAcceptance: true,
        rolesSeededByAcceptance: true,
        storageStatesGeneratedByAcceptance: true,
        boundary: "self-contained-pid-port-artifact-ownership",
      },
      cleanup: uiEnvironmentCleanup,
      evidenceBoundary: "environment bootstrap was not run",
    },
    uiAutomation: childEvidence("ui-exact-424", uiAutomationSummary),
    actualBrowserExecution: uiAutomationSummary?.actualBrowserExecution === true,
    longrun120: {
      decision: longrun120Decision,
      scope: releaseScope,
      scopeDigest: approvedScopeDigest,
      policyDecision: longrun120Decision?.policyDecision || "미확인",
      executionDecision: longrun120Decision?.executionDecision || "not-evaluated",
      status: stageStatus("server-longrun-120"),
      summaryPath: longrun120Summary?.summaryPath || "",
      passSubstitution: false,
    },
    knownUiClosureBlockers,
    policyV4Evaluation: policyEvaluation,
    uiFinalIntegrity: uiFinalIntegrityEvidence,
    uiRetainedArtifactSecretIntegrity,
    uiFulltestQualification: fullSuiteEligibility,
    automatedAcceptanceStatus: fullSuiteEligibility.status === "eligible"
      ? "eligible"
      : (executionPassed ? "executed-with-known-ui-closure-blockers" : "failed"),
    finalEvidenceEligible: fullSuiteEligibility.finalEvidenceEligible,
    manualUiFulltest: { status: "not-run-by-this-command", passClaimed: false },
    cleanup: cleanupEvidence(),
    publishedMetadata: { status: "not-run-by-this-command" },
    releaseAction: { status: "not-run-by-this-command", actions: ["push", "PR", "main merge", "signed tag", "GitHub Release", "next branch"] },
    evidenceBoundary: "actual automated acceptance is not Codex in-app manual UI fulltest, published metadata, or release-action evidence",
  };
}

function writeDryRun() {
  // 실행 계획을 내기 전에 안정화의 저비용 소스 검사를 그대로 적용한다. 실제 게이트는 별도로 유지한다.
  execFileSync(process.execPath, [path.join(scriptDir, "verify_code_comments.mjs")],
    {cwd:rootDir, stdio:["ignore","inherit","inherit"]});
  const longrun30 = readPreservedLongrun30Evidence();
  const uiAutomation = readPreservedUiAutomationEvidence();
  const summary = {
    schema: "media-server.v390-test-acceptance-bundle.v1",
    invocationId: invocation?.id || null,
    runId,
    command: `./server.sh verify-v390-test-acceptance-bundle ${rawArgs.join(" ")}`,
    sourceProvenance,
    sourceProvenanceEnd: collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir),
    outputPreparation,
    executionMode,
    suite: options.suite,
    dryRun: true,
    result: "PASS",
    stopOnFirstFail: false,
    evidenceBoundary: "dry-run does not execute build, feature gates, 30-minute, UI automation, 120-minute, published metadata, or release-action suites",
    outputDir,
    runDir,
    summaryPath,
    reportPath,
    finalAcceptanceCommandSet,
    canonicalCommandSetSha256: sha256Text(JSON.stringify(finalAcceptanceCommandSet)),
    localReadiness: { status: "not-run-by-dry-run", commands: featureCommands.map(commandText) },
    longrun30,
    longrun120: { status: "conditional-not-run", decision: "not-evaluated-by-dry-run", passSubstitution: false },
    uiAutomation,
    uiTemporaryRoot: "",
    uiEnvironment: {
      schema: "media-server.v390-acceptance-ui-environment.v1",
      result: "not-run-by-dry-run",
      fixtureMode: false,
      dependency: { status: "dependency-bootstrap-attestation", browserLaunchVerified: false },
      secretHandling: "all-role-secrets-generated-memory-only",
      roleSecretSource: "acceptance-crypto-random-generated-memory-only",
      ownership: {
        serverStartedByAcceptance: true,
        portsAllocatedByAcceptance: true,
        rolesSeededByAcceptance: true,
        storageStatesGeneratedByAcceptance: true,
        boundary: "self-contained-pid-port-artifact-ownership",
      },
      evidenceBoundary: "dry-run records ownership responsibility but starts no server/browser",
    },
    policyV4Evaluation: null,
    uiFulltestQualification: evaluateV390FullSuiteEligibility({
      executionPassed: false,
      executionMode,
      policyEvaluation: null,
      canonicalCaseIds: canonicalUiCaseIds,
    }),
    automatedAcceptanceStatus: "not-run",
    finalEvidenceEligible: false,
    preservedEvidenceStatus: longrun30.status === "pass-existing-evidence" && uiAutomation.status === "pass-existing-evidence"
      ? "eligible-existing-evidence"
      : "historical-evidence-requires-final-rerun",
    stages: stageIds.map(id => notRunStage(id, "not run by dry-run")),
    executedCommands: [],
    firstFailure: null,
    failures: [],
    manualUiFulltest: { status: "not-run-by-this-command", passClaimed: false },
    publishedMetadata: { status: "not-run-by-dry-run" },
    releaseAction: { status: "not-run-by-dry-run" },
  };
  fs.mkdirSync(outputDir, { recursive: true });
  writeJson(summaryPath, summary);
  writeReport(reportPath, summary);
  normalizeTextArtifacts(runDir);
  printSummary(summary);
  if (summary.result !== "PASS") process.exit(1);
}

function validateLongrunSummary(payload, durationMinutes, childDir, historical = false) {
  const errors = [];
  if (!historical) {
    try { verifyStorageEvidence(path.join(childDir, "storage"), payload?.storageEvidence); }
    catch (error) { errors.push("longrun storage evidence: " + error.message); }
  }
  if (invocation && payload?.invocationId !== invocation.id) errors.push("child invocation differs");
  if (payload?.schema !== "media-server.v390-server-longrun.v2") errors.push("longrun schema mismatch");
  if (payload?.result !== "PASS") errors.push("longrun result is not PASS");
  if (Number(payload?.durationMinutes) !== durationMinutes) errors.push("longrun duration mismatch");
  if (payload?.realDurationEvidence !== true) errors.push("realDurationEvidence is not true");
  errors.push(...validateMonotonicDurationEvidence(payload?.durationEvidence,{summary:payload,
    preservedFile:historical ? path.join(childDir,"summary.json") : undefined}));
  errors.push(...validateIterationLedger(payload?.iterationEvidence?.ledger, payload?.delegatedSteps));
  if (payload?.iterationEvidence?.valid !== true) errors.push("longrun iteration evidence is not valid");
  if (payload?.stopOnFirstFail !== true) errors.push("longrun stopOnFirstFail is not true");
  if (payload?.cleanup?.serverStopped !== true || payload?.cleanup?.portsClean !== true || payload?.cleanup?.temporaryArtifactsRemoved !== true) errors.push("longrun cleanup incomplete");
  if (payload?.cleanup?.verificationSource !== "pid-port-artifact-before-after-observation") errors.push("longrun cleanup is not measured");
  errors.push(...validateCleanupMeasurement(payload?.cleanup?.measurement));
  if (!Array.isArray(payload?.cleanup?.checks) || payload.cleanup.checks.some(item => item.status !== "PASS")) errors.push("longrun measured cleanup checks incomplete");
  if (!fs.existsSync(path.join(childDir, "report.md"))) errors.push("longrun report missing");
  return [...new Set(errors)];
}

function decide120(scope) {
  const required = evaluateLongrun120Decision({scope, runRequested:false}).conditionMet;
  const selected = options.run120 || (options.autoRun120 && required);
  // 오프라인 fixture의 명시 플래그만 모의 승인이다. 자동 선택은 어떤 모드에서도 승인을 생성하지 않는다.
  if (options.run120 && !required) return evaluateLongrun120Decision({scope, runRequested:true});
  const requested = fixtureMode && !options.scopeFile ? options.run120 : selected && Boolean(scope.approval120);
  return evaluateLongrun120Decision({scope, runRequested: requested});
}

function buildLongrun120Scope() {
  let scope = releaseScope;
  if (fixtureMode && options.scopeFile) {
    const input = readValidationScope(options.scopeFile);
    scope = resolveValidationScope(rootDir, input);
    releaseScope = scope;
    approvedScopeDigest = scopeDigest(input);
  } else if (fixtureMode) {
    const changedFiles = options.fixture120Trigger ? ["scripts/internal/verify_v390_server_longrun.mjs"] : [];
    scope = {schema: "media-server.v390-longrun-120-scope.v1", sourceComplete: true,
      source: {fixture: true, changedFiles}, userDirective: options.userDirected120, releaseGate: false,
      mappedFeatureIds: [], changedAreas: classifyLongrun120ChangedAreas(changedFiles), upstreamSignals: []};
  }
  assert(scope, "approved release scope unavailable");
  assert(!options.userDirected120 || scope.userDirective, "user directive conflicts with approved scope");
  // 과거 관측의 leak/drift는 원본 receipt에서만 온다.
  return scope;
}

function validateExactUiSummary(payload, childDir) {
  if (payload?.schema === "media-server.v390-ui-canonical-parent.v1") {
    const validation = validateCanonicalParentAcceptanceSummary({
      summary: payload,
      canonicalCaseIds: canonicalUiCaseIds,
      artifactRoot: childDir,
      summaryPath: path.join(childDir, "summary.json"),
      expectedVerificationCommitSha: sourceProvenance.commitSha,
      expectedVerificationBranch: sourceProvenance.branch,
      expectedManifestSha256: sha256Text(canonicalStableJson(readJson(
        path.join(rootDir, "test/fixtures/v390_ui_native_exact_cases.json")))),
      expectedBuildSha256: uiBuildBinding?.buildSha256 || "",
    });
    uiCanonicalParentValidation = validation;
    return [...validation.reasons];
  }
  const errors = validateNativeExactCaptureSummary(payload, 424);
  if (payload?.caseRuntimeSecretArtifactIntegrity?.status !== "PASS" ||
      payload?.caseRuntimeSecretArtifactIntegrity?.verificationSource !== "case-runtime-exact-and-throwaway-byte-scan-before-secret-release" ||
      Number(payload?.caseRuntimeSecretArtifactIntegrity?.scannedFiles) < 1 ||
      Number(payload?.caseRuntimeSecretArtifactIntegrity?.scannedBytes) < 1) {
    errors.push("exact UI case-runtime secret artifact integrity mismatch");
  }
  if (scanArtifactTree(childDir).duplicateScreenshotFiles !== 0) errors.push("UI duplicate screenshot file remains");
  if (!fs.existsSync(path.join(childDir, "summary.json"))) errors.push("exact UI summary missing");
  return errors;
}

function validateCanonicalParentAfterChildExit(payload, childDir) {
  const errors = validateExactUiSummary(payload, childDir);
  if (payload?.schema !== "media-server.v390-ui-canonical-parent.v1") return errors;
  const childStage = stages.find(item => item.id === "ui-exact-424");
  const canonicalParentValidation = uiCanonicalParentValidation;
  if (!canonicalParentValidation || canonicalParentValidation.censusComplete !== true) return errors;
  if (childStage?.exitCode === 0 && canonicalParentValidation.eligible !== true) return errors;
  return [];
}

function assertPostProducerSecretsAbsent(childDir) {
  const scan = uiEnvironmentHandle.assertSecretsAbsentFromArtifacts(childDir);
  assert(scan.status === "PASS" && scan.scannedFiles > 0 && scan.scannedBytes > 0,
    "post-producer retained-secret artifact scan failed");
  return { ...scan, verificationStage: "post-producer-retained-secret-tree-scan" };
}

function validateUiEnvironmentCleanupEvidence(cleanup) {
  const errors = [];
  if (!cleanup || cleanup.status !== "PASS") errors.push("self-contained UI cleanup status is not PASS");
  if (cleanup?.temporaryArtifactsRemoved !== true) errors.push("self-contained UI temporary artifacts remain");
  if (cleanup?.serversStopped !== true || cleanup?.portsClean !== true) errors.push("self-contained UI process/ports are not clean");
  if (cleanup?.runtimeEvidence === true) {
    errors.push(...validateCleanupMeasurement(cleanup.measurement));
    for (const item of cleanup.measurement?.ports || []) {
      const listeners = listListenerPids(Number(item.port));
      if (listeners.length > 0) errors.push(`throwaway-port-${item.port} gained a listener after cleanup: ${listeners.join(",")}`);
    }
    if (cleanup.verificationSource !== "pid-port-artifact-before-after-observation") {
      errors.push("self-contained UI cleanup runtime verification source mismatch");
    }
  } else if (![
    "fixture-or-partial-filesystem-measurement-not-runtime-evidence",
    "no-environment-acquired-no-cleanup-required",
  ].includes(cleanup?.verificationSource)) {
    errors.push("self-contained UI fixture/partial cleanup boundary mismatch");
  }
  return [...new Set(errors)];
}

function validateChildCleanup() {
  const errors = [];
  const feature = stages.find(stage => stage.id === "feature-gates");
  if (feature?.runtimeBlock) errors.push(feature.runtimeBlock);
  if (stages.some(stage => stage.signal || stage.safetyStop)) errors.push("child safety or cleanup unverified");
  if (!fixtureMode && stageWasAttempted("server-longrun-30") && !longrun30Summary) errors.push("30-minute child cleanup summary missing");
  if (uiAcquisitionStarted && !uiEnvironmentSummary) errors.push("self-contained UI environment summary missing");
  if (uiAcquisitionStarted && !uiEnvironmentCleanup) errors.push("self-contained UI environment cleanup missing");
  if (!fixtureMode && stageWasAttempted("server-longrun-120") && !longrun120Summary) errors.push("120-minute child cleanup summary missing");
  if (!fixtureMode && longrun30Summary && (longrun30Summary.cleanup?.status !== "PASS" || longrun30Summary.cleanup?.serverStopped !== true || longrun30Summary.cleanup?.portsClean !== true || longrun30Summary.cleanup?.temporaryArtifactsRemoved !== true)) errors.push("30-minute child cleanup failed");
  if (!fixtureMode) errors.push(...validateNativeExactCleanupContract({
    stageAttempted: stageWasAttempted("ui-exact-424"),
    summary: uiAutomationSummary,
    acceptanceEnvironmentCleanup: uiEnvironmentCleanup,
    expectedExactCases: canonicalUiCaseIds.length,
  }));
  if (!fixtureMode && longrun120Summary && (longrun120Summary.cleanup?.status !== "PASS" || longrun120Summary.cleanup?.serverStopped !== true || longrun120Summary.cleanup?.portsClean !== true || longrun120Summary.cleanup?.temporaryArtifactsRemoved !== true)) errors.push("120-minute child cleanup failed");
  if (!fixtureMode && longrun30Summary &&
      longrun30Summary.cleanup?.verificationSource !== "pid-port-artifact-before-after-observation") {
    errors.push("30-minute child cleanup source is not measured");
  }
  if (!fixtureMode && uiEnvironmentCleanup?.runtimeEvidence === true &&
      uiEnvironmentCleanup.verificationSource !== "pid-port-artifact-before-after-observation") {
    errors.push("UI environment cleanup source is not measured");
  }
  if (!fixtureMode && longrun120Summary && longrun120Summary.cleanup?.verificationSource !== "pid-port-artifact-before-after-observation") errors.push("120-minute child cleanup source is not measured");
  if (!fixtureMode && longrun30Summary) errors.push(...validateCleanupMeasurement(longrun30Summary.cleanup?.measurement).map(error => `30-minute ${error}`));
  if (!fixtureMode && uiEnvironmentCleanup?.runtimeEvidence === true) errors.push(...validateCleanupMeasurement(uiEnvironmentCleanup.measurement).map(error => `UI ${error}`));
  if (!fixtureMode && longrun120Summary) errors.push(...validateCleanupMeasurement(longrun120Summary.cleanup?.measurement).map(error => `120-minute ${error}`));
  return errors;
}

function isStructuredUiPreExecutionFailure(summary) {
  return summary?.executionStatus === nativeExactPreExecutionFailureStatus;
}

function cleanupEvidence() {
  const preservedArtifacts = [summaryPath, reportPath];
  if (priorFirstFailure) preservedArtifacts.push(path.join(outputDir, "first-failure.json"), path.join(outputDir, "first-failure.md"));
  if (longrun30Summary?.summaryPath) preservedArtifacts.push(longrun30Summary.summaryPath, longrun30Summary.reportPath);
  if (uiAutomationSummary?.summaryPath) preservedArtifacts.push(uiAutomationSummary.summaryPath, uiAutomationSummary.reportPath);
  if (longrun120Summary?.summaryPath) preservedArtifacts.push(longrun120Summary.summaryPath, longrun120Summary.reportPath);
  const artifactScan = scanArtifactTree(runDir);
  const remainingTemporaryPaths = listFiles(runDir).filter(filePath => /\/(core-registry|core-clips|core-snapshots)(?:\/|$)/.test(filePath));
  const checks = [
    { check: "child-cleanup-validation", status: cleanupFailed ? "FAIL" : "PASS", observed: !cleanupFailed },
    { check: "temporary-run-paths-absent", status: remainingTemporaryPaths.length === 0 ? "PASS" : "FAIL", paths: remainingTemporaryPaths },
    { check: "placeholder-video-files-absent", status: artifactScan.placeholderVideoFiles.length === 0 ? "PASS" : "FAIL", paths: artifactScan.placeholderVideoFiles },
    { check: "duplicate-screenshot-files-absent", status: artifactScan.duplicateScreenshotFiles === 0 ? "PASS" : "FAIL", groups: artifactScan.duplicateScreenshotGroups },
  ];
  const passed = checks.every(item => item.status === "PASS");
  return {
    status: passed ? "PASS" : "FAIL",
    verificationSource: "child-summary-and-filesystem",
    childCleanupVerified: checks[0].status === "PASS",
    temporaryArtifactsRemoved: checks[1].status === "PASS",
    placeholderVideoFilesAbsent: checks[2].status === "PASS",
    duplicateScreenshotFilesAbsent: checks[3].status === "PASS",
    preservedArtifacts: preservedArtifacts.filter(Boolean),
    preservationReason: "minimum reproducible summary/report/log/screenshot evidence inside requested output directory",
    checks,
  };
}

function prepareOutputRoot() {
  const allowedReleaseRoot = path.join(rootDir, `docs/release-artifacts/${currentTag}`);
  const allowedUiRoot = path.join(rootDir, `.media_server.test/${currentTag}`);
  const allowedTempRoots = [os.tmpdir(), "/tmp", "/private/tmp"].map(value => path.resolve(value));
  assert(isInside(allowedReleaseRoot, outputDir) || isInside(allowedUiRoot, outputDir) ||
    allowedTempRoots.some(tempRoot => isInside(tempRoot, outputDir)), `unsafe acceptance output directory: ${outputDir}`);
  const stabilization = options.suite === "stabilization";
  if (stabilization && !invocation) createStabilizationRoot(rootDir, currentTag, outputDir);
  if (fixtureMode) {
    fs.mkdirSync(outputDir, {recursive:true, mode:0o700});
    const marker = path.join(outputDir, ".fixture-owner");
    if (!fs.existsSync(marker)) fs.writeFileSync(marker,fs.realpathSync(outputDir),{flag:"wx",mode:0o600});
  }
  return {
    replacedExisting:false, removedFiles:0, removedBytes:0, removedScreenshotFiles:0,
    removedDuplicateScreenshotFiles:0, removedPlaceholderVideoFiles:0,
    previousFailurePreserved:Boolean(priorFirstFailure),
    preservedFirstFailurePaths:priorFirstFailure ? [path.join(outputDir,"first-failure.json"),path.join(outputDir,"first-failure.md")] : [],
    verificationSource:"fresh-run-directory",
  };
}

function readPriorFirstFailure() {
  const preservedPath = path.join(outputDir, "first-failure.json");
  if (fs.existsSync(preservedPath)) {
    const preserved = readJson(preservedPath);
    if (preserved?.schema === "media-server.v390-acceptance-first-failure.v1") return preserved;
  }

  const existingSummaryPath = path.join(outputDir, "summary.json");
  if (!fs.existsSync(existingSummaryPath)) return null;
  const existing = readJson(existingSummaryPath);
  if (existing?.result !== "FAIL" || !existing?.firstFailure) return null;
  const failedStageRecord = (existing.stages || []).find(item => item.id === existing.failedStage && item.status === "FAIL");
  const childSummaryPath = failedStageRecord?.summaryPath || "";
  const child = childSummaryPath && fs.existsSync(childSummaryPath) ? readJson(childSummaryPath) : null;
  const diagnosticPaths = new Set();
  for (const candidate of [
    existing.firstFailure?.logPath,
    child?.failure?.logPath,
    child?.delegatedFailure?.logFile,
    child?.delegatedFailure?.stdoutFile,
    child?.delegatedFailure?.stderrFile,
  ]) {
    if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) diagnosticPaths.add(candidate);
  }
  const diagnosticArtifacts = [...diagnosticPaths].map(filePath => ({
    originalPath: filePath,
    bytes: fs.statSync(filePath).size,
    sha256: sha256File(filePath),
    tail: fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean).slice(-200),
  }));
  return {
    schema: "media-server.v390-acceptance-first-failure.v1",
    recordedAt: new Date().toISOString(),
    capturedFromSummary: existingSummaryPath,
    sourceProvenance: existing.sourceProvenance || null,
    acceptanceCommand: existing.command || "",
    failedStage: existing.failedStage || "",
    failedCommand: existing.failedCommand || "",
    firstFailure: existing.firstFailure,
    childFailure: child?.failure || null,
    delegatedFailure: child?.delegatedFailure || null,
    cleanup: {
      acceptance: existing.cleanup || null,
      child: child?.cleanup || null,
    },
    diagnosticArtifacts,
  };
}

function writePriorFirstFailure(payload) {
  const jsonPath = path.join(outputDir, "first-failure.json");
  const markdownPath = path.join(outputDir, "first-failure.md");
  const metadataValue = value => {
    const rendered = String(value ?? "").trimEnd();
    return rendered || "not-recorded";
  };
  fs.mkdirSync(outputDir, { recursive: true });
  writeJson(jsonPath, payload);
  const lines = [
    "# v3.9.0 Acceptance First Failure",
    "",
    `schema: ${metadataValue(payload.schema)}`,
    `recordedAt: ${metadataValue(payload.recordedAt)}`,
    `runId: ${metadataValue(payload.runId || payload.invocationId)}`,
    `sourceCommitSha: ${metadataValue(payload.sourceProvenance?.commitSha)}`,
    `failedStage: ${metadataValue(payload.failedStage)}`,
    `testcaseId: ${metadataValue(payload.firstFailure?.testcaseId)}`,
    `error: ${metadataValue(payload.firstFailure?.error || payload.firstFailure?.context)}`,
    `logPath: ${metadataValue(payload.firstFailure?.logPath)}`,
    `failedCommand: ${metadataValue(payload.failedCommand)}`,
    `reproductionCommand: ${metadataValue(payload.firstFailure?.reproductionCommand)}`,
    `context: ${metadataValue(payload.firstFailure?.context)}`,
    `childFailurePhase: ${metadataValue(payload.childFailure?.phase)}`,
    `childFailureCase: ${metadataValue(payload.childFailure?.case)}`,
    `childCleanupStatus: ${metadataValue(payload.cleanup?.child?.status)}`,
    "",
    "## Diagnostic artifact snapshots",
    "",
    ...(payload.diagnosticArtifacts || []).flatMap(item => [
      `### ${item.originalPath}`,
      "",
      `bytes: ${item.bytes}`,
      `sha256: ${item.sha256}`,
      "",
      "```text",
      ...item.tail,
      "```",
      "",
    ]),
  ];
  const markdown = lines.join("\n").replace(/[ \t]+$/gm, "").replace(/\n+$/, "");
  fs.writeFileSync(markdownPath, `${markdown}\n`, "utf8");
}

function buildExecutedCommandLedger() {
  const ledger = [];
  for (const stage of stages) {
    if (stage.command) ledger.push({ stage: stage.id, id: stage.id, status: stage.status, command: stage.command, exitCode: stage.exitCode, logPath: stage.logPath || "" });
    for (const check of stage.checks || []) {
      if (check.command) ledger.push({ stage: stage.id, id: check.id, status: check.status, command: check.command, exitCode: check.exitCode, logPath: check.logPath || "" });
    }
  }
  return ledger;
}

function canonicalFailureFields(stageId) {
  const failure = uiAutomationSummary?.firstFailure;
  if (stageId !== "ui-exact-424" || !failure ||
      uiAutomationSummary.schema !== "media-server.v390-ui-canonical-parent.v1") return {};
  return {
    testcaseId: failure.caseId,
    canonicalFailureBinding: {
      schema: "media-server.v390-canonical-first-failure-binding.v1",
      parentRunId: String(uiAutomationSummary.runBinding?.runId || ""),
      failure: structuredClone(failure),
      failureSha256: sha256Text(canonicalStableJson(failure)),
    },
  };
}

function buildFailures() {
  const failures = [];
  for (const stage of stages.filter(item => item.status === "FAIL")) {
    const checks = (stage.checks || []).filter(item => item.status === "FAIL");
    if (!checks.length || stage.validationError) checks.push(stage);
    for (const item of checks) {
      failures.push({
        stage: stage.id, testcaseId: item.id, command: item.command || stage.command,
        expected: "PASS", observed: item.validationError || item.tail || item.status,
        exitCode: item.exitCode, actualExitCode: item.actualExitCode ?? null,
        signal: item.signal ?? null, error: item.error ?? null,
        startedAt: item.startedAt, endedAt: item.endedAt, durationMs: item.durationMs,
        logPath: item.logPath, summaryPath: item.summaryPath, cleanup: item.cleanup,
        ...(stage.id === "ui-exact-424" ? {cases: uiAutomationSummary?.failureCensus} : {}),
        ...canonicalFailureFields(stage.id),
      });
    }
  }
  return failures;
}

function buildFirstFailure() {
  if (!failedStage) return null;
  const stage = stages.find(item => item.id === failedStage && item.status === "FAIL") || stages.find(item => item.status === "FAIL");
  const failedCheck = stage?.checks?.find(item => item.status === "FAIL");
  const commandValue = failedCheck?.command || failedCommand || stage?.command || "";
  const context = failedCheck?.tail?.join(" | ") || stage?.validationError || stage?.tail?.join(" | ") || "";
  const childCaseFailure = failedStage === "ui-exact-424"
    ? (uiAutomationSummary?.cases || []).find(item => item.status === "FAIL") || null
    : null;
  return {
    stage: failedStage,
    testcaseId: childCaseFailure?.testId || childCaseFailure?.caseId || failedCheck?.id || failedStage,
    command: commandValue,
    context: childCaseFailure?.reason || context || "expected PASS",
    error: childCaseFailure?.reason || context || "expected PASS",
    exitCode: failedCheck?.exitCode ?? stage?.exitCode ?? 1,
    actualExitCode: (failedCheck || stage)?.actualExitCode ?? null,
    signal: (failedCheck || stage)?.signal ?? null,
    logPath: failedCheck?.logPath || stage?.logPath || "",
    stderrTail: failedCheck?.tail || stage?.tail || [],
    reproductionCommand: reproductionCommandForSuite(options.suite),
    ...canonicalFailureFields(failedStage),
  };
}

function reproductionCommandForSuite(suite) {
  const commands = {
    ui: collecting ? "python3 -IB scripts/internal/official_run.py collect-ui ." : "./test_ui.sh",
    "server-30": "./test_server_30min.sh",
    "server-120": "./test_server_120min.sh",
    release: "./test_release.sh",
    stabilization: `./server.sh verify-v390-test-acceptance-bundle --suite stabilization --output-dir .media_server.test/${currentTag}/stabilization-current`,
  };
  const command = commands[String(suite || "")];
  assert(command, `unsupported acceptance suite reproduction command: ${suite || "missing"}`);
  return command;
}

function writeCurrentFirstFailure(summary) {
  const childCaseFailure = summary.failedStage === "ui-exact-424"
    ? (uiAutomationSummary?.cases || []).find(item => item.status === "FAIL") || null
    : null;
  const diagnosticPaths = new Set([
    summary.firstFailure?.logPath,
    uiAutomationSummary?.summaryPath,
  ].filter(candidate => candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()));
  const diagnosticArtifacts = [...diagnosticPaths].map(filePath => ({
    originalPath: filePath,
    bytes: fs.statSync(filePath).size,
    sha256: sha256File(filePath),
    tail: fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean).slice(-200),
  }));
  const payload = {
    schema: "media-server.v390-acceptance-first-failure.v1",
    recordedAt: new Date().toISOString(),
    invocationId: summary.runId,
    runId: summary.runId,
    sourceProvenance: summary.sourceProvenance,
    acceptanceCommand: summary.firstFailure?.reproductionCommand || "",
    failedStage: summary.failedStage,
    failedCommand: summary.failedCommand,
    firstFailure: {
      ...summary.firstFailure,
      testcaseId: childCaseFailure?.testId || childCaseFailure?.caseId ||
        summary.firstFailure?.testcaseId || summary.failedStage,
      context: childCaseFailure?.reason || summary.firstFailure?.context || "",
      error: childCaseFailure?.reason || summary.firstFailure?.error ||
        summary.firstFailure?.context || "",
      logPath: summary.firstFailure?.logPath || "",
    },
    childFailure: childCaseFailure ? {
      phase: "ui-exact-424",
      case: childCaseFailure.testId || childCaseFailure.caseId || "",
      error: childCaseFailure.reason || "",
      logPath: summary.firstFailure?.logPath || "",
      summaryPath: uiAutomationSummary?.summaryPath || "",
    } : (uiAutomationSummary?.failure || null),
    cleanup: {
      acceptance: summary.cleanup || null,
      child: uiAutomationSummary?.cleanup || null,
    },
    diagnosticArtifacts,
    priorFirstFailure,
  };
  writePriorFirstFailure(payload);
}

function readPreservedLongrun30Evidence() {
  const relative = "docs/release-artifacts/v3.9.0/server-longrun-30min-final/summary.json";
  const full = path.join(rootDir, relative);
  if (!fs.existsSync(full)) return { status: "missing-existing-evidence", summaryPath: relative };
  const payload = readRunnerSummary(fs.readFileSync(full));
  const valid = validateLongrunSummary(payload, 30, path.dirname(full), true).length === 0;
  return { status: valid ? "pass-existing-evidence" : "invalid-existing-evidence", summaryPath: relative, result: payload.result || "", durationMinutes: payload.durationMinutes ?? null, realDurationEvidence: payload.realDurationEvidence === true };
}

function readPreservedUiAutomationEvidence() {
  const relative = "test/fixtures/v390_ui_current_evidence_state.json";
  const full = path.join(rootDir, relative);
  if (!fs.existsSync(full)) return { status: "missing-existing-evidence", summaryPath: relative };
  const payload = readJson(full);
  return {
    status: payload.schema === "media-server.v390-ui-current-evidence-state.v2" &&
      payload.sourceKind === "current-not-run-state" && payload.status === "not-run"
      ? "current-not-run"
      : "invalid-current-evidence-state",
    summaryPath: relative,
    reportPath: "",
    result: "not-run",
    caseCount: 0,
    pass: 0,
    fail: 0,
    notRun: Number(payload.execution?.notRun || 424),
    manualIntervention: false,
    selectedAdapter: "",
  };
}

function buildFeatureCommands() {
  const serverCommands = [
    "verify-code-comments",
    "verify-v390-ui-native-exact-cases-contract",
    "verify-v390-stabilization-release-readiness",
    "verify-v390-entry-baseline",
    "verify-v390-feature-completion-inventory",
    "verify-v390-user-review-gate",
    "verify-manual-ui-evidence",
    "verify-v390-evidence-test-gate-prep",
    "verify-v390-onvif-credential-provider-status",
    "verify-v390-onvif-live-import-persist-decision",
    "verify-v390-vlm-rule-suggestion-draft-bridge",
    "verify-v390-vlm-incident-rule-provenance",
    "verify-v390-vlm-evaluation-promotion-guard",
    "verify-v390-vlm-promotion-trust-boundary",
    "verify-v390-backup-recovery-handoff-validation",
    "verify-v390-action-execution-deferral-decision",
    "verify-v390-deferred-product-owner-signoff",
    "verify-v390-conditional-field-ai-decisions",
    "verify-v390-reid-readiness-consistency",
    "verify-v390-onvif-source-view-atomicity",
    "verify-v390-structure-stabilization-handoff",
    "verify-v390-structure-stabilization-readiness",
    "verify-v390-external-field-smoke-no-device-closure",
    "verify-v390-truthfulness-status-vocabulary",
    "verify-v390-analysis-registry-durable-write",
    "verify-v390-event-post-application-boundary",
    "verify-v390-event-storage-application-boundary",
    "verify-v390-ui-policy-v4-producer-contract",
    "verify-v390-ui-visual-evidence-contract",
    "verify-release-metadata",
    "verify-docs-links",
    "verify-docs-ui-assets",
    "verify-feature-implementation-evidence",
    "verify-project-inventory",
    "verify-feature-inventory-coverage",
    "verify-release-evidence-index",
    "verify-script-inventory",
  ];
  return [
    ...serverCommands.map(name => ({ ...command("./server.sh", [name]), id: name.replace(/^verify-/, "") })),
    ...v450ReleaseCommands(),
    {...command('python3',['-B','scripts/internal/duration_observations.py','--acceptance-contracts']),id:'storage-application-contracts'},
    // 이 로그는 조건별 오프라인 반례다. 실제 연속 실행과 제품 화면 측정은 별도 원본이 필요하다.
    {...command(process.execPath,['--test','--test-reporter=tap','--test-name-pattern=independent 120-minute reservation',
      'scripts/internal/validation_scope.test.mjs']),id:'longrun-rejection-contract'},
    {...command(process.execPath,['--test','--test-reporter=tap',...['language','live_ice','scenarios','record_review','timeline','search_playback','source_effects']
      .map(name=>'test/vms/'+name+'.test.mjs')]),id:'vms-ui-boundary-contracts'},
    // 독립 판독에 필요한 격리 제품 응답과 정상 종료를 같은 감독 실행의 로그에 보존한다.
    ...["ops-source-registry-api", "v390-review4-lab-core-api"].map(id => ({
      ...command("./server.sh", ["verify-" + id], {MEDIA_SERVER_API_OBSERVATIONS:"1"}), id,
    })),
    // 기존 서버 명령·#54·#55는 한 번만 실행한다. 추가 명령도 같은 종료·로그 봉인을 거친다.
    ...stabilizationCommands(JSON.parse(fs.readFileSync(path.join(rootDir,definitionsFile))).features)
      .filter(name=>!serverCommands.includes(name))
      .map(name=>({...command("./server.sh",name==="verify-whep-local-signaling"?[name,"--run"]:[name],name.startsWith("verify-auth-")
        ? {MEDIA_SERVER_VERIFY_AUTH_VISUAL:"0",MEDIA_SERVER_VERIFY_AUTH_SCOPE_PICKER:"0"}:{}),id:name.slice(7)})),
    { ...command("git", ["diff", "--check"]), id: "git-diff-check" },
  ];
}

function buildFinalAcceptanceCommandSet() {
  if (collecting) return [
    {id:"actual-bundle",command:"python3 -IB scripts/internal/official_run.py collect-ui .",status:"collection-only"},
    ...stageIds.filter(stageSelectedForSuite).map(id=>({id,status:"selected",
      command:id==="ui-fulltest-qualification" ?
        "./server.sh verify-ui-fulltest-evidence-policy-v4 --summary <run>/ui-exact-424/policy-v4-summary.json --output-dir <run>/ui-fulltest-qualification --collect-ui" : id})),
  ];
  return [
    { id: "actual-bundle", command: "./test_release.sh", status: "user-no-option-actual-execution" },
    { id: "build", command: officialMacBuild ? "./server.sh build --official-full-profile" : "./server.sh build", status: "executed-by-actual-bundle" },
    { id: "feature-gates", command: `${featureCommands.length} current feature commands`, status: "executed-by-actual-bundle" },
    { id: "server-longrun-30", command: "./server.sh verify-v390-server-longrun --duration-minutes 30 --output-dir <run>/server-longrun-30", status: "executed-by-actual-bundle" },
    { id: "ui-environment-bootstrap", command: "create acceptance-owned temp root/server/auth roles/storage-state/runtime descriptor with dependency-bootstrap-attestation", status: "executed-by-actual-bundle" },
    { id: "ui-exact-424", command: "./server.sh run-v390-ui-native-exact-cases --output-dir <run>/ui-exact-424 --http-base <owned-loopback-url> --role-state-map <owned-roles.json> --server-log <owned-server.log> --runtime-descriptor <owned-runtime.json> --build-path <build>", status: "executed-by-actual-bundle" },
    { id: "ui-server-cleanup", command: "verify explicit PID/port ownership, stop throwaway media_server, remove contained artifact root, and measure before/after bytes", status: "executed-by-actual-bundle" },
    { id: "ui-fulltest-qualification", command: "./server.sh verify-ui-fulltest-evidence-policy-v4 --summary <run>/ui-exact-424/summary.json --output-dir <run>/ui-fulltest-qualification --require-eligible", status: "executed-by-actual-bundle" },
    { id: "server-longrun-120", command: "./server.sh verify-v390-server-longrun --duration-minutes 120 --output-dir <run>/server-longrun-120", status: "approved-scope-runtime-decision" },
    { id: "final-integrity", command: "./server.sh verify-v390-final-evidence-integrity --summary <acceptance-summary.json>", status: "executed-by-actual-bundle" },
  ];
}

function parseArgs(args) {
  const parsed = {
    dryRun: false,
    outputDir: "",
    uiPlaywrightModulePath: "",
    uiChromePath: "",
    uiBuildPath: "build-gst-onnx/media_server",
    suite: "release",
    run120: false,
    autoRun120: false,
    scopeFile: process.env.MEDIA_SERVER_VALIDATION_SCOPE || "",
    userDirected120: false,
    fixturePass: false,
    fixtureFailStage: "",
    fixtureFailFeatureCommand: "",
    fixtureCleanupFail: false,
    fixture120Trigger: false,
    contractRetainedSecretFinalArtifact: "",
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--dry-run") parsed.dryRun = true;
    else if (arg === "--output-dir") { parsed.outputDir = args[index + 1] || ""; index += 1; }
    else if (arg === "--ui-playwright-module-path") { parsed.uiPlaywrightModulePath = args[index + 1] || ""; index += 1; }
    else if (arg === "--ui-chrome-path") { parsed.uiChromePath = args[index + 1] || ""; index += 1; }
    else if (arg === "--ui-build-path") { parsed.uiBuildPath = args[index + 1] || ""; index += 1; }
    else if (arg === "--suite") { parsed.suite = args[index + 1] || ""; index += 1; }
    else if (arg === "--run-120") parsed.run120 = true;
    else if (arg === "--validation-scope") {
      const file = args[++index];
      assert(file && !file.startsWith("--") && (!parsed.scopeFile || path.resolve(file) === path.resolve(parsed.scopeFile)), "missing or conflicting scope file");
      parsed.scopeFile = file;
    }
    else if (arg === "--auto-run-120") parsed.autoRun120 = true;
    else if (arg === "--user-directed-120") parsed.userDirected120 = true;
    else if (arg === "--fixture-pass") parsed.fixturePass = true;
    else if (arg === "--fixture-fail-stage") { parsed.fixtureFailStage = args[index + 1] || ""; index += 1; }
    else if (arg === "--fixture-fail-feature-command") { parsed.fixtureFailFeatureCommand = args[index + 1] || ""; index += 1; }
    else if (arg === "--fixture-cleanup-fail") parsed.fixtureCleanupFail = true;
    else if (arg === "--fixture-120-trigger") parsed.fixture120Trigger = true;
    else if (arg === "--contract-retained-secret-final-artifact") {
      parsed.contractRetainedSecretFinalArtifact = args[index + 1] || "";
      index += 1;
    }
  }
  // 실제 운영 scope가 contract preflight의 독립 합성 fixture 안으로 유입되지 않도록 한다.
  if (fixtureModeFromParsed(parsed) && !args.includes("--validation-scope")) parsed.scopeFile = "";
  assert(parsed.dryRun || parsed.outputDir !== "", "--output-dir is required for actual mode");
  assert(["release", "ui", "stabilization"].includes(parsed.suite), "unknown acceptance suite");
  if (parsed.suite === "stabilization") assert(!fixtureModeFromParsed(parsed) && !parsed.dryRun && !parsed.run120 && !parsed.autoRun120 && !parsed.userDirected120, "stabilization requires its own actual run");
  assert(!(parsed.run120 && parsed.autoRun120), "--run-120 and --auto-run-120 are mutually exclusive");
  assert(!(parsed.userDirected120 && parsed.autoRun120), "--user-directed-120 and --auto-run-120 are mutually exclusive");
  assert(!(parsed.dryRun && (parsed.fixturePass || parsed.fixtureFailStage || parsed.fixtureFailFeatureCommand || parsed.fixtureCleanupFail || parsed.fixture120Trigger || parsed.run120 || parsed.autoRun120 || parsed.userDirected120 || parsed.suite !== "release")), "--dry-run cannot be combined with actual fixture/run options");
  assert(!(parsed.fixturePass && (parsed.fixtureFailStage || parsed.fixtureFailFeatureCommand)), "--fixture-pass and failure fixtures are mutually exclusive");
  if (parsed.fixtureFailStage) assert(stageIds.includes(parsed.fixtureFailStage) && !["ui-server-cleanup", "cleanup", "report"].includes(parsed.fixtureFailStage), "unknown or invalid --fixture-fail-stage");
  if (parsed.fixtureFailFeatureCommand) assert(buildFeatureCommands().some(spec => spec.id === parsed.fixtureFailFeatureCommand), "unknown fixture feature command");
  assert(!parsed.contractRetainedSecretFinalArtifact ||
    ["ui-final-integrity", "evaluation", "report", "first-failure", "post-producer", "child-artifact"].includes(
      parsed.contractRetainedSecretFinalArtifact),
  "unknown retained-secret final artifact fixture");
  assert(!parsed.contractRetainedSecretFinalArtifact || fixtureModeFromParsed(parsed),
    "retained-secret final artifact fixture requires fixture mode");
  return parsed;
}

function fixtureModeFromParsed(parsed) {
  return parsed.fixturePass || parsed.fixtureFailStage !== "" ||
    parsed.fixtureFailFeatureCommand !== "" || parsed.fixtureCleanupFail;
}

function stageSelectedForSuite(stageId) {
  if (options.suite === "release") return stageId !== "ui-final-integrity";
  return [
    "preflight",
    "build",
    "ui-environment-bootstrap",
    "ui-exact-424",
    "ui-server-cleanup",
    "ui-fulltest-qualification",
    "cleanup",
    "ui-final-integrity",
    "report",
  ].includes(stageId);
}

function attestUiBuildBinding({ fixtureMode: fixtureBinding = false, officialProduct } = {}) {
  const resolvedBuildPath = fixtureBinding
    ? path.join(rootDir, "test/fixtures/v390_ui_native_exact_cases.json")
    : path.resolve(rootDir, options.uiBuildPath);
  assert(fs.existsSync(resolvedBuildPath), `UI build output is missing after build: ${resolvedBuildPath}`);
  const metadata = fs.statSync(resolvedBuildPath);
  assert(metadata.isFile(), `UI build output is not a regular file: ${resolvedBuildPath}`);
  assert(metadata.size > 0, `UI build output is empty: ${resolvedBuildPath}`);
  const buildSha256 = sha256File(resolvedBuildPath);
  if (officialProduct) {
    assert(resolvedBuildPath === officialProduct.path && fs.realpathSync(resolvedBuildPath) === officialProduct.path &&
      buildSha256 === officialProduct.sha256, "UI consumer differs from verified Full Profile product");
  }
  return {
    schema: "media-server.v390-ui-build-source-binding.v1",
    sourceCommitSha: sourceProvenance.commitSha,
    sourceWorktreeStatusSha256: sourceProvenance.worktreeStatusSha256,
    buildPath: resolvedBuildPath,
    buildSha256,
    buildBytes: metadata.size,
    bindingKind: fixtureBinding
      ? "tracked-fixture-fingerprint"
      : "built-media-server-binary",
  };
}

function assertCurrentUiBuildBinding() {
  assert(uiBuildBinding, "UI environment requires a completed current-source build binding");
  const current = collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
  assert(current.branch === sourceProvenance.branch && current.sourcePatchSha256 === sourceProvenance.sourcePatchSha256,
    "UI source changed after preflight");
  assert(uiBuildBinding.sourceCommitSha === current.commitSha,
    "UI build binding source commit drifted before environment bootstrap");
  assert(uiBuildBinding.sourceWorktreeStatusSha256 === current.worktreeStatusSha256,
    "UI build binding source worktree drifted before environment bootstrap");
  const resolvedBuildPath = uiBuildBinding.fixtureMode === true
    ? path.join(rootDir, "test/fixtures/v390_ui_native_exact_cases.json")
    : path.resolve(rootDir, options.uiBuildPath);
  assert(uiBuildBinding.buildPath === resolvedBuildPath,
    "UI environment build path differs from the completed build path");
  assert(fs.existsSync(resolvedBuildPath), `UI build output disappeared before UI execution: ${resolvedBuildPath}`);
  assert(sha256File(resolvedBuildPath) === uiBuildBinding.buildSha256,
    "UI build output changed after the current-source build completed");
}

function passStage(id, commandValue, details = {}) {
  const now = new Date().toISOString();
  return makeStage({ id, status: "PASS", command: commandValue, exitCode: 0, startedAt: now, endedAt: now, durationMs: 0, logPath: writeStageLog(id, [JSON.stringify(details)]), summaryPath: "", tail: [], checks: [], details });
}

function notRunStage(id, reason) {
  return makeStage({ id, status: "not-run", command: "", exitCode: null, startedAt: "", endedAt: "", durationMs: 0, logPath: "", summaryPath: "", tail: [], checks: [], reason });
}

function makeStage(fields) { return fields; }

function stageStatus(id) { return stages.find(item => item.id === id)?.status || "not-run"; }

function stageWasAttempted(id) { return ["PASS", "FAIL"].includes(stageStatus(id)); }

function childEvidence(id, payload) {
  const canonicalParent = id === "ui-exact-424" &&
    payload?.schema === "media-server.v390-ui-canonical-parent.v1";
  const evidence = {
    status: stageStatus(id),
    summaryPath: payload?.summaryPath || (canonicalParent
      ? path.join(runDir, "ui-exact-424", "summary.json") : ""),
    reportPath: payload?.reportPath || "",
    result: payload?.result || "",
  };
  const exactCounts = payload?.schema === "media-server.v390-ui-canonical-parent.v1"
    ? payload.counts
    : payload?.coverage;
  if (id === "ui-exact-424" && exactCounts) {
    const target = payload?.schema === "media-server.v390-ui-canonical-parent.v1"
      ? exactCounts.selected : exactCounts.targetCount;
    const pass = exactCounts.pass;
    const fail = exactCounts.fail;
    const attempted = exactCounts.attempted;
    const notRun = exactCounts.notRun;
    const unsupported = exactCounts.unsupported;
    const runnerAbort = payload?.schema === "media-server.v390-ui-canonical-parent.v1"
      ? exactCounts.runnerAbort : 0;
    assert([target, pass, fail, attempted, notRun, unsupported, runnerAbort].every(Number.isSafeInteger),
      "exact UI coverage contains a non-integer count");
    assert(attempted === pass + fail,
      `exact UI attempted mismatch: ${attempted} != ${pass}+${fail}`);
    assert(attempted + notRun + unsupported === target,
      `exact UI coverage total mismatch: ${attempted}+${notRun}+${unsupported} != ${target}`);
    evidence.coverage = { target, selected: target, attempted, pass, fail, notRun, unsupported, runnerAbort };
    evidence.failureCensusCount = Array.isArray(payload.failureCensus) ? payload.failureCensus.length : null;
    evidence.failureCensusPath = payload.summaryPath || path.join(runDir, "ui-exact-424", "summary.json");
  }
  return evidence;
}

function command(file, args, env = {}) { return { file, args, env, id: args[0] || path.basename(file) }; }

function commandText(spec) { return [spec.file, ...spec.args].join(" "); }

function writeStageLog(stageId, lines) {
  const filePath = path.join(runDir, `${stageId}.log`);
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
  return filePath;
}

function writeAcceptanceArtifacts() {
  const summary = buildActualSummary();
  if (summary.result === "FAIL") writeCurrentFirstFailure(summary);
  const reportText = renderReport(summary);
  summary.finalEvidence = buildCanonicalFinalEvidenceManifest(reportText, summary);
  writeJson(summaryPath, summary);
  fs.writeFileSync(reportPath, reportText, "utf8");
  return summary;
}

function runUiFinalIntegrityStage() {
  const evidencePath = path.join(runDir, "ui-final-integrity.json");
  const parentSummaryPath = path.resolve(String(uiAutomationSummary?.summaryPath ||
    path.join(runDir, "ui-exact-424", "summary.json")));
  const policySummaryCandidate = String(
    policyEvaluation?.sourceSummary || uiPolicyRawSummaryPath || "");
  const policySummaryPath = policySummaryCandidate
    ? path.resolve(rootDir, policySummaryCandidate) : "";
  const acceptanceSummary = buildActualSummary();
  const freshParent = freshUiCanonicalParentValidation(parentSummaryPath);
  const policyRawSummary = fs.existsSync(policySummaryPath)
    ? readJson(policySummaryPath) : null;
  const currentUiIntegritySource = collectSourceProvenanceWithAllowedArtifacts(rootDir, outputDir);
  const independentPolicyEvaluation = policyRawSummary ? evaluateEvidence(
    readJson(path.join(rootDir, "test/fixtures/ui_fulltest_evidence_policy_v4.json")),
    policyRawSummary,
    { rootDir, verifyArtifacts: true, currentSource: {
      version: readRootText("VERSION").trim(),
      gitCommit: currentUiIntegritySource.commitSha,
      gitBranch: currentUiIntegritySource.branch,
      worktreePatchSha256: currentUiIntegritySource.sourcePatchSha256,
    } },
  ) : null;
  const validateBindings = collecting ? validateCanonicalCollectionBindings : validateCanonicalFinalIntegrityBindings;
  const binding = validateBindings({
    acceptanceSummary,
    parentSummary: freshParent.parentSummary,
    parentValidation: freshParent.validation,
    policyEvaluation,
    policyRawSummary,
    independentPolicyEvaluation,
    expectedCurrentSource: currentUiIntegritySource,
    canonicalCaseIds: canonicalUiCaseIds,
    parentSummaryPath,
    policySummaryPath,
  });
  const reasons = [...binding.reasons];
  reasons.push(...validateUiEnvironmentCleanupEvidence(uiEnvironmentCleanup));
  const rootCleanup = cleanupEvidence();
  if (rootCleanup.status !== "PASS") reasons.push("ui-final-root-cleanup-not-pass");
  if (uiEnvironmentCleanup?.runtimeEvidence !== true) {
    reasons.push("ui-final-runtime-cleanup-not-measured");
  }
  let status = reasons.length === 0 ? "PASS" : "FAIL";
  uiFinalIntegrityEvidence = writeUiFinalIntegrityEvidenceAtomic(evidencePath, {
    schema: "media-server.v390-ui-final-integrity.v1",
    contractFixture: false,
    status,
    finalEvidenceEligible: status === "PASS" && freshParent.validation?.eligible === true &&
      policyEvaluation?.qualification?.uiFulltestPass === true,
    runId,
    canonicalParentRunId: freshParent.parentSummary?.runBinding?.runId || "",
    sourceBinding: freshParent.parentSummary?.sourceBinding || null,
    parent: artifactReference(parentSummaryPath),
    policyRaw: artifactReference(policySummaryPath),
    policyEvaluation: artifactReference(String(
      stages.find(item => item.id === "ui-fulltest-qualification")?.summaryPath || "")),
    childSummaryCensusCount: freshParent.validation?.childSummaries?.length ?? null,
    exactCounts: freshParent.validation?.coverage || null,
    cleanup: { root: rootCleanup.status, runtime: uiEnvironmentCleanup?.status || "" },
    reasons: [...new Set(reasons)],
  });
  const stage = makeStage({
    id: "ui-final-integrity",
    status,
    command: "validate canonical UI parent/424 children/Policy/current run/source/cleanup",
    exitCode: status === "PASS" ? 0 : 1,
    startedAt: new Date().toISOString(),
    endedAt: new Date().toISOString(),
    durationMs: 0,
    logPath: writeStageLog("ui-final-integrity", uiFinalIntegrityEvidence.reasons.length > 0
      ? uiFinalIntegrityEvidence.reasons : ["PASS"]),
    summaryPath: evidencePath,
    tail: uiFinalIntegrityEvidence.reasons,
    checks: [],
  });
  stages.push(stage);
  if (status !== "PASS") {
    failedStage ||= "ui-final-integrity";
    failedCommand ||= stage.command;
  }
}

function freshUiCanonicalParentValidation(parentSummaryPath) {
  const parentSummary = fs.existsSync(parentSummaryPath) ? readJson(parentSummaryPath) : null;
  const validation = validateCanonicalParentAcceptanceSummary({
    summary: parentSummary,
    canonicalCaseIds: canonicalUiCaseIds,
    artifactRoot: path.dirname(parentSummaryPath),
    summaryPath: parentSummaryPath,
    expectedVerificationCommitSha: sourceProvenance.commitSha,
    expectedVerificationBranch: sourceProvenance.branch,
    expectedManifestSha256: sha256Text(canonicalStableJson(readJson(
      path.join(rootDir, "test/fixtures/v390_ui_native_exact_cases.json")))),
    expectedBuildSha256: uiBuildBinding?.buildSha256 || "",
  });
  return { parentSummary, validation };
}

async function finalizeRetainedArtifactSecretScanner() {
  if (!uiPostProducerSecretScanner) return null;
  const scanner = uiPostProducerSecretScanner;
  let scan;
  try {
    const intermediateSerializedScan = scanner.assertSecretsAbsentFromSerializedValue(
      JSON.stringify({ parent: uiAutomationSummary, raw: uiPolicyRawSummary,
        evaluation: policyEvaluation, integrity: uiFinalIntegrityEvidence }));
    const treeScan = scanner.assertSecretsAbsentFromArtifacts(outputDir);
    scan = {
      status: "PASS",
      verificationStage: "post-producer-policy-evaluation-final-acceptance-tree-and-serialized-scan",
      serializedBytes: intermediateSerializedScan.scannedBytes,
      scannedFiles: treeScan.scannedFiles,
      scannedBytes: treeScan.scannedBytes,
    };
    uiRetainedArtifactSecretIntegrity = scan;
    const summary = buildActualSummary();
    if (summary.result === "FAIL") writeCurrentFirstFailure(summary);
    const postFailureTreeScan = scanner.assertSecretsAbsentFromArtifacts(outputDir);
    if (collecting && summary.result === "COLLECTING") {
      assert(summary.uiFinalIntegrity?.status === "PASS" && summary.cleanup.status === "PASS" &&
        summary.policyV4Evaluation?.exactComplete === true && summary.actualBrowserExecution === true &&
        summary.firstFailure === null, "incomplete UI collection");
      summary.result = "COLLECTED";
      summary.automatedAcceptanceStatus = "awaiting-independent-review";
    }
    scan.scannedFiles += postFailureTreeScan.scannedFiles;
    scan.scannedBytes += postFailureTreeScan.scannedBytes;
    const reportText = renderReport(summary);
    summary.finalEvidence = buildCanonicalFinalEvidenceManifest(reportText, summary);
    const summaryText = `${JSON.stringify(summary, null, 2)}\n`;
    const finalSerializedScan = scanner.assertSecretsAbsentFromSerializedValue(
      JSON.stringify({ summary: summaryText, report: reportText }));
    assert(finalSerializedScan.scannedBytes >= summaryText.length,
      "final acceptance serialized scan did not cover the summary/report payload");
    writeAcceptanceArtifactsAtomic(summary, reportText);
    return summary;
  } catch {
    scan = {
      status: "FAIL",
      verificationStage: "post-producer-policy-evaluation-final-acceptance-tree-and-serialized-scan",
    };
    uiRetainedArtifactSecretIntegrity = scan;
    const terminalStage = stages.find(item => item.id === "final-integrity");
    if (!failedStage && terminalStage) {
      terminalStage.status = "FAIL";
      terminalStage.exitCode = 1;
      terminalStage.command = "final retained-secret serialized/tree scan";
      terminalStage.tail = ["ui-final-retained-secret-artifact-scan-failed"];
      terminalStage.logPath = writeStageLog("final-integrity", terminalStage.tail);
    }
    failedStage ||= "final-integrity";
    failedCommand ||= "final retained-secret serialized/tree scan";
    scanner.removeArtifactsContainingRetainedSecrets(outputDir);
    const safeSummary = buildSecretScanFailureSummary();
    const safeReport = renderReport(safeSummary);
    const safeFirstFailure = buildSafeFirstFailureArtifact(safeSummary);
    const safeFirstFailureReport = renderSafeFirstFailure(safeFirstFailure);
    scanner.assertSecretsAbsentFromArtifacts(outputDir);
    scanner.assertSecretsAbsentFromSerializedValue(JSON.stringify({
      summary: safeSummary,
      report: safeReport,
      firstFailure: safeFirstFailure,
      firstFailureReport: safeFirstFailureReport,
    }));
    writeSafeFailureArtifactsAtomic(safeSummary, safeReport, safeFirstFailure,
      safeFirstFailureReport);
    return safeSummary;
  } finally {
    scanner.release();
    uiPostProducerSecretScanner = null;
  }
}

function createContractRetainedArtifactSecretScanner(secret) {
  let retained = String(secret);
  let released = false;
  return {
    assertSecretsAbsentFromArtifacts(rootPath) {
      assert(!released && retained, "contract retained scanner was released");
      const files = listFiles(rootPath).filter(filePath => fs.statSync(filePath).isFile());
      for (const filePath of files) {
        assert(!fs.readFileSync(filePath).includes(retained),
          "contract retained secret appears in artifact tree");
      }
      return { status: "PASS", scannedFiles: files.length,
        scannedBytes: files.reduce((sum, filePath) => sum + fs.statSync(filePath).size, 0) };
    },
    assertSecretsAbsentFromSerializedValue(value) {
      assert(!released && typeof value === "string",
        "contract retained serialized scanner requires an active string");
      assert(!value.includes(retained),
        "contract retained secret appears in serialized evidence");
      return { status: "PASS", scannedBytes: Buffer.byteLength(value) };
    },
    removeArtifactsContainingRetainedSecrets(rootPath) {
      assert(!released && retained, "contract retained scanner was released");
      const removedArtifacts = [];
      for (const filePath of listFiles(rootPath)) {
        if (!fs.statSync(filePath).isFile()) continue;
        if (fs.readFileSync(filePath).includes(retained)) {
          fs.unlinkSync(filePath);
          removedArtifacts.push(filePath);
        }
      }
      return { status: "PASS", removedArtifacts };
    },
    release() {
      assert(!released, "contract retained scanner released more than once");
      retained = "";
      released = true;
    },
  };
}

function buildSecretScanFailureSummary() {
  const primaryStage = /^[a-z0-9-]+$/i.test(failedStage) ? failedStage : "final-integrity";
  const reproductionCommand = reproductionCommandForSuite(options.suite);
  const firstFailure = {
    stage: primaryStage,
    testcaseId: primaryStage,
    command: primaryStage === "final-integrity"
      ? "final retained-secret serialized/tree scan" : `execute ${primaryStage}`,
    context: "retained-secret artifact scan failed; unsafe diagnostic details discarded",
    error: "retained-secret artifact scan failed; unsafe diagnostic details discarded",
    exitCode: 1,
    logPath: "",
    stderrTail: [],
    reproductionCommand,
  };
  return {
    schema: "media-server.v390-test-acceptance-bundle.v1",
    invocationId: invocation?.id || null,
    runId,
    command: reproductionCommand,
    executionMode,
    suite: options.suite,
    dryRun: false,
    fixtureMode,
    result: "FAIL",
    stopOnFirstFail: false,
    failedStage: primaryStage,
    failedCommand: firstFailure.command,
    outputDir,
    runDir,
    summaryPath,
    reportPath,
    stageOrder: [...stageIds],
    stages: stages.map(stage => ({
      id: /^[a-z0-9-]+$/i.test(stage.id) ? stage.id : "unknown",
      status: ["PASS", "FAIL", "not-run"].includes(stage.status) ? stage.status : "FAIL",
      command: "diagnostic details discarded after retained-secret scan failure",
      exitCode: Number.isInteger(stage.exitCode) ? stage.exitCode : null,
      logPath: "",
      summaryPath: "",
      tail: [],
      checks: [],
    })),
    executedCommands: [],
    firstFailure,
    failures: [...buildFailures().map(({stage, testcaseId, exitCode}) => ({stage, testcaseId, exitCode})),
      {stage:"final-integrity", testcaseId:"retained-secret-scan", exitCode:1}],
    priorFirstFailure: null,
    actualBrowserExecution: false,
    uiAutomation: { status: "FAIL", summaryPath: "", reportPath: "", result: "FAIL" },
    policyV4Evaluation: null,
    uiFinalIntegrity: {
      schema: "media-server.v390-ui-final-integrity.v1",
      status: "FAIL",
      finalEvidenceEligible: false,
      reasons: ["ui-final-retained-secret-artifact-scan-failed"],
    },
    uiRetainedArtifactSecretIntegrity: scanFailureAttestation(),
    uiFulltestQualification: {
      status: "ineligible",
      policyEligible: false,
      policyQualified: false,
      uiFulltestPass: false,
      finalEvidenceEligible: false,
      reasons: ["ui-final-retained-secret-artifact-scan-failed"],
    },
    automatedAcceptanceStatus: "failed",
    finalEvidenceEligible: false,
    cleanup: { status: "FAIL", verificationSource: "unsafe diagnostic artifacts removed" },
    finalEvidence: null,
    evidenceBoundary: "unsafe diagnostic payloads are discarded after retained-secret scan failure",
  };
}

function scanFailureAttestation() {
  return {
    status: "FAIL",
    verificationStage: "post-producer-policy-evaluation-final-acceptance-tree-and-serialized-scan",
  };
}

function buildSafeFirstFailureArtifact(summary) {
  return {
    schema: "media-server.v390-acceptance-first-failure.v1",
    invocationId: runId,
    runId,
    acceptanceCommand: reproductionCommandForSuite(options.suite),
    failedStage: summary.failedStage,
    failedCommand: summary.failedCommand,
    firstFailure: summary.firstFailure,
    diagnosticArtifacts: [],
    priorFirstFailure: null,
  };
}

function writeAcceptanceArtifactsAtomic(summary, reportText) {
  writeFileAtomic(summaryPath, `${JSON.stringify(summary, null, 2)}\n`);
  writeFileAtomic(reportPath, reportText);
}

function writeSafeFailureArtifactsAtomic(summary, reportText, firstFailure, firstFailureReport) {
  writeFileAtomic(path.join(outputDir, "first-failure.json"), `${JSON.stringify(firstFailure, null, 2)}\n`);
  writeFileAtomic(path.join(outputDir, "first-failure.md"), firstFailureReport);
  writeAcceptanceArtifactsAtomic(summary, reportText);
}

function renderSafeFirstFailure(payload) {
  return `# v3.9.0 Acceptance First Failure\n\nfailedStage: ${payload.failedStage}\n` +
    `reproductionCommand: ${payload.acceptanceCommand}\n` +
    "context: retained-secret artifact scan failed; unsafe diagnostic details discarded\n";
}

function writeFileAtomic(filePath, contents) {
  const temporaryPath = `${filePath}.tmp-${process.pid}-${path.basename(filePath)}`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(temporaryPath, contents, { mode: 0o600 });
  fs.chmodSync(temporaryPath, 0o600);
  fs.renameSync(temporaryPath, filePath);
}

function writeUiFinalIntegrityEvidenceAtomic(filePath, payload) {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(temporaryPath, 0o600);
  fs.renameSync(temporaryPath, filePath);
  const stat = fs.lstatSync(filePath);
  assert(stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o777) === 0o600,
    "UI final-integrity evidence must be an atomic 0600 regular file");
  return { ...payload, path: filePath, bytes: stat.size, sha256: sha256File(filePath) };
}

function artifactReference(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  if (!fs.statSync(filePath).isFile()) return null;
  const resolved = path.resolve(filePath);
  assert(isInside(outputDir, resolved), `UI final-integrity artifact escapes output: ${resolved}`);
  assert(!pathHasSymlinkAncestor(outputDir, resolved),
    `UI final-integrity artifact has a symlink ancestor: ${resolved}`);
  return { path: resolved, bytes: fs.statSync(resolved).size, sha256: sha256File(resolved) };
}

function pathHasSymlinkAncestor(boundary, candidate) {
  const root = path.resolve(boundary);
  const resolved = path.resolve(candidate);
  const relative = path.relative(root, resolved);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return true;
  let current = root;
  try {
    if (fs.lstatSync(root).isSymbolicLink()) return true;
    for (const part of relative.split(path.sep)) {
      current = path.join(current, part);
      if (fs.lstatSync(current).isSymbolicLink()) return true;
    }
    const realRelative = path.relative(fs.realpathSync(root), fs.realpathSync(resolved));
    return !realRelative || realRelative.startsWith("..") || path.isAbsolute(realRelative);
  } catch {
    return true;
  }
}

function buildCanonicalFinalEvidenceManifest(reportText, summary) {
  const candidates = [
    ["server-longrun-30-summary", summary.longrun30?.summaryPath],
    ["server-longrun-30-report", summary.longrun30?.reportPath],
    ["ui-exact-424-summary", summary.uiAutomation?.summaryPath],
    ["policy-v4-evaluation", stages.find(item => item.id === "ui-fulltest-qualification")?.summaryPath],
    ["ui-final-integrity", uiFinalIntegrityEvidence?.path],
    ["server-longrun-120-summary", summary.longrun120?.summaryPath],
    ["server-longrun-120-report", longrun120Summary?.reportPath],
  ];
  const artifacts = candidates.flatMap(([id, filePath]) => {
    if (!filePath || !fs.existsSync(filePath)) return [];
    const resolved = path.resolve(filePath);
    assert(isInside(outputDir, resolved), `final evidence escapes canonical output: ${resolved}`);
    return [{
      id,
      path: path.relative(rootDir, resolved),
      bytes: fs.statSync(resolved).size,
      sha256: sha256File(resolved),
    }];
  });
  return {
    schema: "media-server.v390-canonical-final-evidence.v1",
    policy: "repository-canonical-artifacts-only; temporary paths are cleanup observations, never final evidence",
    artifactRoot: path.relative(rootDir, outputDir),
    summaryPath: path.relative(rootDir, summaryPath),
    reportPath: path.relative(rootDir, reportPath),
    reportBytes: Buffer.byteLength(reportText),
    reportSha256: sha256Text(reportText),
    artifacts,
    temporaryPathFinalEvidenceReferences: [],
  };
}

function renderReport(payload) {
  const lines = [
    "# v3.9.0 Test Acceptance Bundle",
    "",
    `schema: ${payload.schema}`,
    `result: ${payload.result}`,
    `executionMode: ${payload.executionMode}`,
    `dryRun: ${payload.dryRun}`,
    `sourceCommitSha: ${payload.sourceProvenance?.commitSha || ""}`,
    `sourceBranch: ${payload.sourceProvenance?.branch || ""}`,
    `sourceWorktreeClean: ${payload.sourceProvenance?.sourceWorktreeClean ?? payload.sourceProvenance?.worktreeClean ?? ""}`,
    `failedStage: ${payload.failedStage || "(none)"}`,
    `firstFailureCommand: ${payload.firstFailure?.command || "(none)"}`,
    `firstFailureContext: ${payload.firstFailure?.context || "(none)"}`,
    `reproductionCommand: ${payload.firstFailure?.reproductionCommand || ""}`,
    `automatedAcceptanceStatus: ${payload.automatedAcceptanceStatus || "not-evaluated"}`,
    `evidenceBoundary: ${payload.evidenceBoundary || ""}`,
    `exactUiCoverage: ${payload.uiAutomation?.coverage
      ? `${payload.uiAutomation.coverage.attempted} attempted / ${payload.uiAutomation.coverage.pass} PASS / ${payload.uiAutomation.coverage.fail} FAIL / ${payload.uiAutomation.coverage.notRun} not-run / ${payload.uiAutomation.coverage.unsupported} unsupported / ${payload.uiAutomation.coverage.target} total`
      : "not-run"}`,
    "",
    ...(payload.failures || []).map(item => "- FAIL " + item.stage + " / " + item.testcaseId +
      " (exit " + item.exitCode + (item.signal ? ", " + item.signal : "") + ") " + (item.logPath || "")),
    "",
    "| stage | status | command | log/summary |",
    "| --- | --- | --- | --- |",
    ...(payload.stages || []).map(item => `| ${item.id} | ${item.status} | ${escapeCell(item.command)} | ${escapeCell(item.summaryPath || item.logPath || item.reason || "")} |`),
    "",
    "## Known UI closure blockers",
    "",
    ...((payload.knownUiClosureBlockers || []).length > 0 ? payload.knownUiClosureBlockers.map(item => `- ${item}`) : ["- 없음"]),
    "",
    "## Executed command ledger",
    "",
    "| stage | id | status | command | exit | log |",
    "| --- | --- | --- | --- | ---: | --- |",
    ...((payload.executedCommands || []).map(item => `| ${escapeCell(item.stage)} | ${escapeCell(item.id)} | ${escapeCell(item.status)} | ${escapeCell(item.command)} | ${item.exitCode ?? ""} | ${escapeCell(item.logPath)} |`)),
  ];
  return `${lines.join("\n")}\n`;
}

function writeReport(filePath, payload) {
  fs.writeFileSync(filePath, renderReport(payload), "utf8");
}

function writeJson(filePath, payload) { fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8"); }

function normalizeTextArtifacts(targetDir) {
  if (!fs.existsSync(targetDir)) return;
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    const entryPath = path.join(targetDir, entry.name);
    // 중첩 실행 증적은 digest 검증이 끝난 뒤 변경하지 않는다.
    if (entry.isDirectory()) continue;
    if (/\.(log|md|txt)$/i.test(entry.name)) {
      const content = fs.readFileSync(entryPath, "utf8");
      fs.writeFileSync(entryPath, `${content.replace(/[ \t]+$/gm, "").replace(/\n+$/, "")}\n`, "utf8");
    }
  }
}

function readJson(filePath) { return JSON.parse(fs.readFileSync(filePath, "utf8")); }

function readRootText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function tailLines(text) { return text.split(/\r?\n/).filter(Boolean).slice(-12); }

function printProgress(stageId, label) {
  const index = stageIds.indexOf(stageId) + 1;
  console.log(`[progress] (${index}/${stageIds.length}) ${stageId} ${label}; remaining=${stageIds.length - index}`);
}

function printSummary(summary) {
  console.log("");
  console.log("== v3.9.0 test acceptance bundle summary ==");
  console.log(`- result: ${summary.result}`);
  console.log(`- executionMode: ${summary.executionMode}`);
  console.log(`- failedStage: ${summary.failedStage || ""}`);
  console.log(`- longrun30: ${summary.longrun30?.status || "not-run"}`);
  console.log(`- uiAutomation: ${summary.uiAutomation?.status || "not-run"}`);
  console.log(`- longrun120: ${summary.longrun120?.status || "not-run"}`);
  console.log(`- automatedAcceptanceStatus: ${summary.automatedAcceptanceStatus || "not-evaluated"}`);
  console.log(`- summaryPath: ${summary.summaryPath}`);
  console.log(`- reportPath: ${summary.reportPath}`);
}

function escapeCell(value) { return String(value ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim(); }

function assert(condition, message) { if (!condition) throw new Error(message); }

function canonicalStableJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalStableJson).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort()
    .map(key => `${JSON.stringify(key)}:${canonicalStableJson(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}
