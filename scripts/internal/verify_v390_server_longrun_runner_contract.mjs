#!/usr/bin/env node
// 파일 용도: v3.9.0 server longrun runner의 stop-on-first-fail contract와 문서/dispatch 연결을 검증한다.

import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { validateReleaseRecordDocumentation } from "./documentation_contract_lib.mjs";
import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`v3.9.0 server longrun runner contract verification

Usage:
  ./server.sh verify-v390-server-longrun-runner-contract [--historical-records-root <archive>]

Checks:
  - verify-v390-server-longrun exists as a server.sh command and script
  - delegated predev start/smoke/soak/runtime results are projected into the exact parent phases
  - fixture failure stops at the first failed phase/case and records later work as not-run
  - failure output preserves context, separate stderr, and a reproduction command
  - fixture pass writes summary/report with cleanup evidence
  - docs, release records/evidence, project inventory, script inventory, and dispatch are wired
`);
}

assertKnownOptions(rawArgs, ["h", "help", "historical-records-root"]);
const historicalRoot = rawArgs[0] === "--historical-records-root" && rawArgs.length === 2 ? rawArgs[1] : "";
if (rawArgs.length && !historicalRoot) throw Error("expected --historical-records-root <archive>");

const command = "verify-v390-server-longrun";
const contractCommand = "verify-v390-server-longrun-runner-contract";
const runnerScript = "verify_v390_server_longrun.mjs";
const contractScript = "verify_v390_server_longrun_runner_contract.mjs";
const runnerPath = path.join(rootDir, "scripts/internal", runnerScript);
const checks = [];
const temporaryOutputDirs = new Set();
const temporaryFiles = new Set();
process.on("exit", () => {
  for (const outputDir of temporaryOutputDirs) fs.rmSync(outputDir, { recursive: true, force: true });
  for (const filePath of temporaryFiles) fs.rmSync(filePath, { force: true });
});

const files = {
  serverSh: readText("server.sh"),
  streamVerification: readText("docs/stream-verification.md"),
  projectInventory: readText("docs/project-feature-test-inventory.md"),

  scriptInventory: readText("scripts/internal/verify_script_inventory.mjs"),
  predevRunner: readText("scripts/internal/verify_predev_stability.sh"),
  runner: readText("scripts/internal/verify_v390_server_longrun.mjs"),
};

check("duration detail rejects changed counters, incomplete assets and inconsistent codec counts", () => {
  execFileSync("python3", ["-B", path.join(scriptDir, "test_duration_observations.py")], {cwd:rootDir});
});

check("server.sh and script inventory expose the R1 longrun runner commands", () => {
  assert(fs.existsSync(runnerPath), `missing runner script: ${runnerScript}`);
  for (const snippet of [
    command,
    contractCommand,
    runnerScript,
    contractScript,
  ]) {
    assertIncludes(files.serverSh, snippet, "server.sh R1 longrun dispatch");
  }
  assertIncludes(files.scriptInventory, runnerScript, "script inventory R1 runner");
  assertIncludes(files.scriptInventory, contractScript, "script inventory R1 contract");
  assertIncludes(readTextAbsolute(runnerPath), "real-duration-failed-no-pass-evidence", "runner real failure evidence status");
  for (const snippet of [
    "media-server.v390-delegated-phase-ledger.v1",
    "validateDelegatedPhaseLedger",
    '"event-post-schema", "event-post-recovery", "redaction", "runtime-idle"',
    "duplicateCaseIds",
    "delegatedPhaseLedgerValid",
  ]) {
    assertIncludes(files.runner, snippet, "runner delegated exact ledger contract");
  }
  for (const snippet of [
    "print_first_failure_evidence",
    "run_ordered_case_sequence",
    'print_first_failure_evidence "server-start-queue-${queue_size}"',
    'print_first_failure_evidence "ports-clean"',
    'print_first_failure_evidence "summary-report-refresh"',
  ]) {
    assertIncludes(files.predevRunner, snippet, "predev immediate failure diagnostics");
  }
});

check("failure fixture records first failure and later phases as not-run", () => {
  const run = runFixture("fail", ["--fixture-fail-phase", "integrated-smoke"]);
  assert(run.status === "failed-as-expected", `failure fixture should exit non-zero, got ${run.status}`);
  assertIncludes(run.stdout, "[progress] (1/9) preflight test; remaining=8", "failure fixture progress");
  assertIncludes(run.stdout, "[progress] (5/9) integrated-smoke test; remaining=4", "failure fixture progress");
  const summary = readJson(run.summaryPath);
  assert(summary.schema === "media-server.v390-server-longrun.v2", "unexpected summary schema");
  assert(summary.result === "FAIL", "failure fixture summary result must be FAIL");
  assert(summary.stopOnFirstFail === true, "summary must set stopOnFirstFail=true");
  assert(summary.failedPhase === "integrated-smoke", "failedPhase must be integrated-smoke");
  assert(summary.failedCase === "fixture-integrated-smoke", "failedCase must name fixture failure");
  assert(summary.exitCode !== 0, "failure fixture exitCode must be non-zero");
  assert(summary.cleanup.serverStopped === true, "cleanup.serverStopped must be true");
  assert(summary.cleanup.portsClean === true, "cleanup.portsClean must be true");
  assert(summary.cleanup.temporaryArtifactsRemoved === true, "cleanup.temporaryArtifactsRemoved must be true");
  assert(summary.cleanup.verificationSource === "fixture-filesystem-and-port-observation", "fixture cleanup verification source missing");
  assert(Array.isArray(summary.cleanup.checks) && summary.cleanup.checks.length > 0, "cleanup measured checks missing");
  assert(summary.sourceProvenance?.commitSha?.match(/^[a-f0-9]{40}$/), "source commit SHA missing");
  assert(summary.failure?.context === "fixture phase integrated-smoke failed", "failure fixture must preserve context");
  assert(summary.failure?.stderrTail?.includes("fixture stderr at integrated-smoke"), "failure fixture must preserve stderr");
  assert(summary.failure?.reproductionCommand === "fixture fail integrated-smoke", "failure fixture must preserve reproduction command");
  assertIncludes(run.stdout, "[first-fail] context: fixture phase integrated-smoke failed", "failure fixture console context");
  assertIncludes(run.stdout, "[first-fail] stderr: fixture stderr at integrated-smoke", "failure fixture console stderr");
  assertIncludes(run.stdout, "[first-fail] reproduce: fixture fail integrated-smoke", "failure fixture console reproduction");
  assertPhaseStatus(summary, "preflight", "PASS");
  assertPhaseStatus(summary, "build", "PASS");
  assertPhaseStatus(summary, "seed", "PASS");
  assertPhaseStatus(summary, "start-server", "PASS");
  assertPhaseStatus(summary, "integrated-smoke", "FAIL");
  assertPhaseStatus(summary, "soak-case-loop", "not-run");
  assertPhaseStatus(summary, "runtime-idle", "not-run");
  assertPhaseStatus(summary, "cleanup", "PASS");
  assertPhaseStatus(summary, "report", "PASS");
  const report = readTextAbsolute(run.reportPath);
  assertIncludes(report, "failedPhase: integrated-smoke", "failure fixture report");
  assertIncludes(report, "failureContext: fixture phase integrated-smoke failed", "failure fixture report");
  assertIncludes(report, "stderrTail: fixture stderr at integrated-smoke", "failure fixture report");
  assertIncludes(report, "reproductionCommand: fixture fail integrated-smoke", "failure fixture report");
  assertIncludes(report, "| soak-case-loop | not-run |", "failure fixture report");
});

check("pass fixture writes complete summary and report without claiming real longrun evidence", () => {
  const run = runFixture("pass", ["--fixture-pass"]);
  assert(run.status === "passed", `pass fixture should exit zero, got ${run.status}`);
  assertIncludes(run.stdout, "[progress] (1/9) preflight test; remaining=8", "pass fixture progress");
  assertIncludes(run.stdout, "[progress] (9/9) report test; remaining=0", "pass fixture progress");
  const summary = readJson(run.summaryPath);
  assert(summary.result === "PASS", "pass fixture summary result must be PASS");
  assert(summary.durationMinutes === 30, "fixture durationMinutes must preserve requested duration");
  assert(summary.realDurationEvidence === false, "fixture pass must not claim real duration evidence");
  assert(summary.durationEvidence?.schema === "media-server.v390-monotonic-duration-evidence.v1", "fixture duration measurement schema missing");
  assert(summary.durationEvidence?.eligibleRealDuration === false, "fixture duration measurement became eligible");
  assert(summary.iterationEvidence?.valid === false, "fixture without delegated steps invented an iteration ledger");
  assert(summary.longrunEvidenceStatus === "fixture-only-not-real-duration", "fixture status must not overclaim");
  assert(summary.cleanup.verificationSource === "fixture-filesystem-and-port-observation", "fixture cleanup source mismatch");
  for (const phase of summary.phases) {
    assert(phase.status === "PASS", `pass fixture phase must PASS: ${phase.id}`);
  }
  const report = readTextAbsolute(run.reportPath);
  assertIncludes(report, "realDurationEvidence: false", "pass fixture report");
  assertIncludes(report, "fixture-only-not-real-duration", "pass fixture report");
});

check("predev summary fixture preserves delegated first failure step", () => {
  const fixtureSteps = canonicalDelegatedIntegratedFailureSteps();
  Object.assign(fixtureSteps.find(step => step.name === "integrated-smoke"), {
    command: "./server.sh test --no-start --include-va-events",
    logFile: "/tmp/predev/integrated_smoke.log",
    stdoutFile: "/tmp/predev/integrated_smoke.stdout.log",
    stderrFile: "/tmp/predev/integrated_smoke.stderr.log",
    stderrTail: ["fixture delegated stderr"],
    context: "predev case integrated-smoke failed after server start",
    reproductionCommand: "./server.sh test --no-start --include-va-events",
    durationSec: 11,
  });
  const fixtureSummaryPath = writeDelegatedSummaryFixture("predev-summary-fail", "fail", fixtureSteps);
  const run = runFixture("predev-summary-fail", [
    "--fixture-fail-phase",
    "soak-case-loop",
    "--fixture-predev-summary",
    fixtureSummaryPath,
  ]);
  assert(run.status === "failed-as-expected", `predev summary fixture should exit non-zero, got ${run.status}`);
  const summary = readJson(run.summaryPath);
  assert(summary.result === "FAIL", "predev summary fixture result must be FAIL");
  assert(summary.failedPhase === "integrated-smoke", "top-level failedPhase must project the delegated integrated-smoke failure");
  assert(summary.failedCase === "integrated-smoke", "failedCase must preserve delegated first failed predev step");
  assert(summary.delegatedFailure?.name === "integrated-smoke", "delegatedFailure must include failed predev step name");
  assert(summary.delegatedFailure?.logFile === "/tmp/predev/integrated_smoke.log", "delegatedFailure must preserve predev log path");
  assert(summary.delegatedFailure?.context === "predev case integrated-smoke failed after server start", "delegatedFailure must preserve context");
  assert(summary.delegatedFailure?.stderrTail?.includes("fixture delegated stderr"), "delegatedFailure must preserve stderr tail");
  assert(summary.delegatedFailure?.reproductionCommand === "./server.sh test --no-start --include-va-events", "delegatedFailure must preserve reproduction command");
  assert(summary.delegatedFailure?.laterNotRunCases?.includes("soak-case-loop"), "delegatedFailure must preserve later not-run cases");
  assert(summary.delegatedFirstFailContractSatisfied === true, "delegated summary must satisfy first-fail sequence contract");
  assert(summary.failure?.case === "integrated-smoke", "top-level failure must name delegated case");
  assertIncludes(run.stdout, "[first-fail] context: predev case integrated-smoke failed after server start", "delegated failure console context");
  assertIncludes(run.stdout, "[first-fail] stderr: fixture delegated stderr", "delegated failure console stderr");
  assertIncludes(run.stdout, "[first-fail] reproduce: ./server.sh test --no-start --include-va-events", "delegated failure console reproduction");
  assertPhaseStatus(summary, "start-server", "PASS");
  assertPhaseStatus(summary, "integrated-smoke", "FAIL");
  assertPhaseStatus(summary, "soak-case-loop", "not-run");
  assertPhaseStatus(summary, "runtime-idle", "not-run");
  const phase = summary.phases.find(item => item.id === "integrated-smoke");
  assert(phase?.summaryPath === fixtureSummaryPath, "integrated-smoke phase must point at delegated predev summary");
  assert(!summary.phases.some(item => item.command === "fixture pass start-server" || item.command === "fixture pass integrated-smoke"),
    "delegated phases must not retain synthetic fixture PASS entries");
  const report = readTextAbsolute(run.reportPath);
  assertIncludes(report, "failedPhase: integrated-smoke", "predev summary fixture report");
  assertIncludes(report, "failedCase: integrated-smoke", "predev summary fixture report");
  assertIncludes(report, "delegatedFailure: integrated-smoke", "predev summary fixture report");
});

check("delegated phase projection maps start, runtime, and successful ledgers without synthetic PASS", () => {
  const startFailurePath = writeDelegatedSummaryFixture("start-fail", "fail", canonicalDelegatedStartFailureSteps());
  const startRun = runFixture("delegated-start-fail", [
    "--fixture-fail-phase", "soak-case-loop",
    "--fixture-predev-summary", startFailurePath,
  ]);
  const startSummary = readJson(startRun.summaryPath);
  assert(startSummary.failedPhase === "start-server", "server-start-queue-256 failure must project to start-server");
  assertPhaseStatus(startSummary, "start-server", "FAIL");
  assertPhaseStatus(startSummary, "integrated-smoke", "not-run");
  assertPhaseStatus(startSummary, "soak-case-loop", "not-run");
  assertPhaseStatus(startSummary, "runtime-idle", "not-run");

  for (const [name, position, result, valid] of [
    ["return-after-start",9,"fail",true], ["misplaced-stop",7,"fail",false],
    ["false-return",9,"pass",false], ["duplicate-stop",9,"fail",false], ["switch-stop",6,"fail",true],
  ]) {
    const steps = canonicalDelegatedStartFailureSteps();
    if (name === "switch-stop") {
      const runtime = canonicalDelegatedRuntimeFailureSteps();
      runtime.find(row=>row.name==="main-runtime-idle").result="pass";
      steps.splice(0, steps.length, ...runtime);
      steps.splice(steps.findIndex(row=>row.name==="server-start-queue-2"),0,delegatedStep("owned-server-stop",result));
    } else {
      steps.splice(position,0,delegatedStep("owned-server-stop",result));
      if(name==="duplicate-stop") steps.splice(position,0,delegatedStep("owned-server-stop",result));
    }
    const file = writeDelegatedSummaryFixture(name, "fail", steps);
    const run = runFixture(name, ["--fixture-fail-phase","soak-case-loop","--fixture-predev-summary",file]);
    const summary = readJson(run.summaryPath);
    assert(summary.delegatedPhaseLedger?.valid===valid, name + JSON.stringify(summary.delegatedPhaseLedger?.errors));
    assert(summary.failedPhase===(name==="switch-stop"?"runtime-idle":"start-server"), name+" first failure");
  }

  const runtimeFailurePath = writeDelegatedSummaryFixture("runtime-fail", "fail", canonicalDelegatedRuntimeFailureSteps());
  const runtimeRun = runFixture("delegated-runtime-fail", [
    "--fixture-fail-phase", "soak-case-loop",
    "--fixture-predev-summary", runtimeFailurePath,
  ]);
  const runtimeSummary = readJson(runtimeRun.summaryPath);
  assert(runtimeSummary.failedPhase === "runtime-idle", "main-runtime-idle failure must project to runtime-idle");
  assertPhaseStatus(runtimeSummary, "start-server", "PASS");
  assertPhaseStatus(runtimeSummary, "integrated-smoke", "PASS");
  assertPhaseStatus(runtimeSummary, "soak-case-loop", "PASS");
  assertPhaseStatus(runtimeSummary, "runtime-idle", "FAIL");

  const passPath = writeDelegatedSummaryFixture("pass", "pass", canonicalDelegatedPassSteps());
  const passRun = runFixture("delegated-pass", ["--fixture-predev-summary", passPath]);
  const passSummary = readJson(passRun.summaryPath);
  assert(passSummary.result === "PASS", "delegated pass fixture must pass");
  assert(passSummary.delegatedPhaseLedger?.valid === true, "delegated pass ledger must be valid");
  assert(passSummary.delegatedPhaseLedger.expectedCount === passSummary.delegatedPhaseLedger.observedCount,
    "delegated pass expected/observed count mismatch");
  for (const phaseId of ["start-server", "integrated-smoke", "soak-case-loop", "runtime-idle"]) {
    assertPhaseStatus(passSummary, phaseId, "PASS");
    const phase = passSummary.phases.find(item => item.id === phaseId);
    assert(phase?.summaryPath === passPath, `${phaseId} must retain delegated summary provenance`);
    assert(!String(phase?.command || "").startsWith("fixture pass"), `${phaseId} must not be a synthetic PASS`);
  }
  assertIncludes(readTextAbsolute(passRun.reportPath), "delegatedPhaseLedgerValid: true", "delegated pass report ledger");

  const multiPath = writeDelegatedSummaryFixture("two-iteration-pass", "pass", canonicalDelegatedPassSteps(2, true));
  const multiRun = runFixture("delegated-two-iteration-pass", ["--fixture-predev-summary", multiPath]);
  const multiSummary = readJson(multiRun.summaryPath);
  assert(multiRun.status === "passed" && multiSummary.result === "PASS", "two exact soak iterations must pass");
  assert(multiSummary.delegatedPhaseLedger?.valid === true, "two-iteration delegated ledger must be valid");
  assert(multiSummary.delegatedPhaseLedger.phases.find(item => item.parentPhase === "soak-case-loop")?.observedCount === 10,
    "two-iteration soak ledger must contain exact 10 cases");

  const soakFailureSteps = canonicalDelegatedPassSteps();
  const failedIndex = soakFailureSteps.findIndex(step => step.name === "soak-1-event-post-schema");
  soakFailureSteps[failedIndex].result = "fail";
  for (const step of soakFailureSteps.slice(failedIndex + 1)) {
    if (!["ports-clean", "summary-report"].includes(step.name)) step.result = "not-run";
  }
  const runtimeIdleIndex = soakFailureSteps.findIndex(step => step.name === "soak-1-runtime-idle");
  soakFailureSteps.splice(runtimeIdleIndex + 1, 0, delegatedStep("soak-future-iterations", "not-run"));
  const soakFailurePath = writeDelegatedSummaryFixture("soak-failure", "fail", soakFailureSteps);
  const soakFailureRun = runFixture("delegated-soak-failure", [
    "--fixture-fail-phase", "soak-case-loop", "--fixture-predev-summary", soakFailurePath,
  ]);
  const soakFailureSummary = readJson(soakFailureRun.summaryPath);
  assert(soakFailureSummary.failedPhase === "soak-case-loop", "soak case failure must project to soak-case-loop");
  assert(soakFailureSummary.failedCase === "soak-1-event-post-schema", "soak failedCase must preserve exact ID");
  assert(soakFailureSummary.delegatedPhaseLedger?.valid === true, "complete failed soak ledger must remain structurally valid");
});

check("delegated exact ledger rejects partial missing duplicate reordered unknown result and counter summaries", () => {
  const canonical = canonicalDelegatedPassSteps();
  const mutations = [
    ["partial", steps => steps.filter(step => !step.name.includes("event-post-"))],
    ["missing", steps => steps.filter(step => step.name !== "queue-runtime-idle")],
    ["duplicate", steps => [...steps.slice(0, 2), structuredClone(steps[1]), ...steps.slice(2)]],
    ["reordered", steps => {
      const copy = structuredClone(steps);
      const first = copy.findIndex(step => step.name === "soak-1-va-events");
      [copy[first], copy[first + 1]] = [copy[first + 1], copy[first]];
      return copy;
    }],
    ["unknown", steps => {
      const copy = structuredClone(steps);
      copy.splice(6, 0, delegatedStep("soak-1-client-declared-pass", "pass"));
      return copy;
    }],
    ["not-run-with-pass-status", steps => {
      const copy = structuredClone(steps);
      copy.find(step => step.name === "soak-1-event-post-recovery").result = "not-run";
      return copy;
    }],
  ];
  for (const [label, mutate] of mutations) {
    const fixturePath = writeDelegatedSummaryFixture(`invalid-${label}`, "pass", mutate(structuredClone(canonical)));
    const run = runFixture(`delegated-invalid-${label}`, ["--fixture-predev-summary", fixturePath]);
    assert(run.status === "failed-as-expected", `${label} delegated summary must fail parent projection`);
    const summary = readJson(run.summaryPath);
    assert(summary.result === "FAIL", `${label} delegated summary result must be FAIL`);
    assert(summary.delegatedPhaseLedger?.valid === false, `${label} delegated ledger must be invalid`);
    assert((summary.delegatedPhaseLedger?.errors || []).length > 0, `${label} delegated ledger errors missing`);
    assertIncludes(readTextAbsolute(run.reportPath), "delegatedPhaseLedgerValid: false", `${label} delegated report ledger`);
  }
  const countPath = writeDelegatedSummaryFixture("invalid-count", "pass", canonicalDelegatedPassSteps());
  const countFixture = readJson(countPath);
  countFixture.pass += 1;
  writeJson(countPath, countFixture);
  const countRun = runFixture("delegated-invalid-count", ["--fixture-predev-summary", countPath]);
  assert(countRun.status === "failed-as-expected", "delegated summary counter mismatch must fail parent projection");
  const countSummary = readJson(countRun.summaryPath);
  assert(countSummary.delegatedPhaseLedger?.valid === false, "delegated count mismatch ledger must be invalid");
  assert(countSummary.delegatedPhaseLedger.errors.some(error => error.includes("count mismatch")),
    "delegated count mismatch error missing");
});

check("predev executable fixtures separate first-fail and legacy cumulative case loops", () => {
  const run = runPredevFailureFixture("--fixture-first-fail", "first_fail");
  assert(run.status === "failed-as-expected", `predev first-fail fixture should exit non-zero, got ${run.status}`);
  const summary = readJson(run.summaryPath);
  temporaryOutputDirs.add(summary.workDir);
  assert(summary.status === "fail", "predev fixture status must be fail");
  assert(summary.fail === 1, `predev fixture must record one failure, got ${summary.fail}`);
  assert(summary.notRun >= 1, "predev fixture must record later not-run cases");
  const failedIndex = summary.steps.findIndex(step => step.result === "fail");
  assert(failedIndex >= 0, "predev fixture must contain a failed case");
  assert(summary.steps.slice(failedIndex + 1).every(step => ["not-run", "pass"].includes(step.result)),
    "after first failure only explicit not-run or mandatory cleanup/report may appear");
  const failed = summary.steps[failedIndex];
  assert(failed.name === "fixture-second", "fixture must fail at fixture-second");
  assert(fs.existsSync(failed.stdoutFile), "failed fixture stdout file must exist during contract replay");
  assert(fs.existsSync(failed.stderrFile), "failed fixture stderr file must exist during contract replay");
  assert(failed.stderrTail?.includes("fixture delegated stderr"), "failed fixture must preserve stderr tail");
  assertIncludes(failed.context, "fixture-second", "failed fixture context");
  assertIncludes(failed.reproductionCommand, "fixture delegated stderr", "failed fixture reproduction command");
  const later = summary.steps.find(step => step.name === "fixture-third");
  assert(later?.result === "not-run", "fixture-third must be not-run");

  const cumulativeRun = runPredevFailureFixture("--fixture-cumulative-fail", "cumulative_fail");
  assert(cumulativeRun.status === "failed-as-expected", `predev cumulative fixture should exit non-zero, got ${cumulativeRun.status}`);
  const cumulative = readJson(cumulativeRun.summaryPath);
  temporaryOutputDirs.add(cumulative.workDir);
  assert(cumulative.fail === 1, "cumulative fixture must retain the failure");
  assert(cumulative.notRun === 0, "cumulative fixture must not synthesize not-run cases");
  assert(cumulative.steps.find(step => step.name === "fixture-third")?.result === "pass",
    "legacy cumulative fixture must continue to fixture-third");
});

check("runner rejects unsupported longrun durations", () => {
  const run = runFixture("bad-duration", ["--duration-minutes", "1", "--fixture-pass"]);
  assert(run.status === "failed-as-expected", `bad duration fixture should exit non-zero, got ${run.status}`);
  assertIncludes(run.stderr, "--duration-minutes must be 30 or 120", "bad duration stderr");
  assert(!fs.existsSync(run.summaryPath), "bad duration must not write summary evidence");
});

check("docs and release evidence record R1 implementation without overclaiming real duration runs", () => {
  for (const snippet of [
    `\`./server.sh ${command} --duration-minutes 30 --output-dir <path>\``,
    `\`./server.sh ${contractCommand}\``,
    "media-server.v390-server-longrun.v1",
    "stop-on-first-fail",
    "context, separated stderr tail, reproduction command",
    "[progress] (1/9) preflight test; remaining=8",
    "later phase/case `not-run`",
    "fixture-only-not-real-duration",
  ]) {
    assertIncludes(files.streamVerification, snippet, "stream verification R1 runner");
  }
  for (const snippet of [
    "v3.9.0 R1 / V390-ADD1-10 / V390-REVIEW2-31 AI-minimized server longrun first-fail runner",
    "OPS-168",
    "SAFE-201",
    command,
    contractCommand,
    "server-start-queue-256",
    "main-runtime-idle",
    "synthetic PASS",
    "실제 30분/120분 longrun 실행 evidence가 아닙니다",
  ]) {
    assertIncludes(files.projectInventory, snippet, "project inventory R1 runner");
  }
  for (const kind of ["records", "index"]) {
    const errors = validateReleaseRecordDocumentation({ read: readText, kind });
    assert(errors.length === 0, errors.join("\n"));
  }
});

// 원래 R1 기록 검사는 사용자가 선택한 보존 원본에서만 실행한다.
if (historicalRoot) check("historical R1 records and original evidence markers", () => {
  const records = fs.readFileSync(path.join(historicalRoot, "docs/release-test-records.md"), "utf8");
  const evidence = fs.readFileSync(path.join(historicalRoot, "docs/release-evidence-index.md"), "utf8");
  for (const snippet of [
    "v390 R1 RED server longrun runner contract",
    "v390 R1 server longrun runner final",
    "v390 30분 longrun R1 runner actual final",
    "v390 R1 실제 120분 longrun",
    "real-duration-evidence",
    "fixture-only-not-real-duration",
  ]) {
    assertIncludes(records, snippet, "release records R1 runner");
  }
  for (const snippet of [
    "v3.9.0 R1 / V390-ADD1-10 server longrun first-fail runner",
    command,
    contractCommand,
    "v390 30분 longrun R1 runner actual final",
    "v390 R1 실제 120분 longrun",
    "real 120-minute duration evidence",
  ]) {
    assertIncludes(evidence, snippet, "release evidence R1 runner");
  }
});

check("successful delegated measurements retain typed values and reject foreign or ambiguous inputs", () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "media_server_measurement_"));
  temporaryOutputDirs.add(root);
  const inputs = path.join(root, "inputs");
  fs.mkdirSync(inputs);
  const steps = canonicalDelegatedPassSteps(1, true);
  const counts = "- 통과: 3\n- 실패: 0\n- 건너뜀: 2\n";
  const sentinel = "private-field-must-never-be-copied";
  const statuses = {queueSize:0,maxQueueSize:2,enqueuedCount:9,sentCount:5,failedCount:1,
    droppedCount:3,suppressedCount:0,lastError:sentinel};
  const va = "duration-tracking lite lite off 24 3 3 2 1 0 0\n" +
    "duration-directions 2 1 1 2 1 1 0\n" +
    "event_counts= {'presence': 5, '123': 5, 'enter': 3, 'exit': 2, 'line-crossing': 8}\n" +
    "snapshot_track_count= 2 listed= True\nanalyzed= 18 avgMs= 4.25\n";
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  const writeOutput = (name, text) => {
    const step = steps.find(item => item.name === name);
    step.stdoutFile = path.join(inputs, name.replaceAll("-", "_") + ".stdout.log");
    fs.writeFileSync(step.stdoutFile, text + sentinel + "\n");
    return step.stdoutFile;
  };
  const detailDir = path.join(inputs, "duration-observations");
  fs.mkdirSync(detailDir);
  const detail = path.join(detailDir, "observed.json");
  const requests = Array.from({length:6},(_,i)=>["GET","HEAD"].map(method=>({
    method,route:"/asset/"+i,status:200,contentLength:1,readBytes:method==="GET"?1:0,
    bodySha256:hash(method==="GET"?"x":""),
  }))).flat();
  const sample = Object.fromEntries(["lab","ops","health","post","storage"].map(key=>[key,{count:0}]));
  const media = {bytes:1,sha256:hash("x")};
  const failureAbsent = ["manifest.json","encoded/event-clip.webm","encoded/encoded-manifest.json"];
  const clip = (triggerMs,n) => ({
    triggerMs, selectedIndex:triggerMs/100-1, relativeMs:Array.from({length:n},(_,i)=>(i+1)*100-triggerMs),
    phases:{pre:triggerMs/100-1,event:1,post:n-triggerMs/100}, selectionReason:"event-frame-is-trigger-time-evidence",
    cleanup:{partialOutputDeleted:true},mappedPtsMs:Array.from({length:n},(_,i)=>i*100),eventClipPtsMs:triggerMs-100,
    media:{container:"webm",codec:"vp8",decodedFrames:n,ptsMs:Array.from({length:n},(_,i)=>i*100)},mediaSha256:media.sha256,
    scope:Array(2).fill({continuousRecording:false,archiveApi:false}),privacy:Array(2).fill({rawPromptStored:false}),
    manifestDigests:Object.fromEntries(["manifest.json","frame-bundle-manifest.json","evidence-manifest.json",
      "encoded/encoded-manifest.json"].map(name=>[name,hash(name)])),
  });
  const attempts = Object.fromEntries([["first",100,2],["second",200,2],["third",200,3],["retry",200,3]]
    .map(([name,eventMs,frames])=>[name,{...media,eventMs,frames,evidence:clip(eventMs,frames)}]));
  const rejected = ["/webrtc/session","/whep/session","/whip/publish/session"].map((prefix,i)=>({
    requests:[{method:"GET",status:404,route:prefix+"/"+"1".repeat(40)+"/ice"}],after:sample,
    errorSha256:hash(i===2?"unknown source session":"unknown session"),
  }));
  const bytes = JSON.stringify({assetProbe:{loopbackPort:18000,requests,rejected,samples:Array(13).fill(sample)},
    eventClip:{attempts,failureAbsent,eventLogSha256:hash("events"),events:Array.from({length:42}, (_,index) => ({
      event:"queued-"+index,eventMs:200,webm:media,frames:Array(14).fill(media),evidence:clip(200,14),
      snapshot:{...media,ptsMs:200,sidecarSha256:hash("sidecar")},
    })), counts:{frameEncodes:14,webmEncodes:1,enqueued:42,stored:42,queue:0,failed:0,dropped:0,
      snapshotFailures:0,clipFailures:0,reversedMatch:0,replacedMatch:0,blockedWrite:0,mixedWrite:0,retainedAfterFailure:0,retryBytes:42}}});
  fs.writeFileSync(detail, bytes);
  const sessions = [{ownerSha256:hash("owner"),offerSha256:hash("offer"),errors:[],
    steps:["create","before","invalid","invalidWhep","invalidWhip","after","delete","absent"].map(phase=>{
      const missing=phase.startsWith("invalid") || phase==="absent";
      return {phase,status:missing?404:200,bodySha256:hash(!missing?phase:
        phase==="invalidWhip"?"unknown source session":"unknown session"),
        ...(["before","after"].includes(phase)?{candidateCount:0}:{})};
    })}];
  const names = ["file_local_h264_aac","file_local_h265_aac","rtsp_local_h265_opus","rtsp_local_h264_pcmu",
    "rtsp_local_h264_pcma","webrtc_local_publish_h264_opus","http_local_h264_aac","http_local_h264_video_only"];
  const publisher = {readySourceSha256:hash("source"),registryStatus:200,registrySha256:hash("empty"),
    created:{ownerSha256:hash("publisher"),sourceSha256:hash("source"),offerSha256:hash("offer"),
      answerSha256:hash("answer"),status:201},
    deleted:{ownerSha256:hash("publisher"),status:200,bodySha256:hash("deleted")},
    absent:404,absentSha256:hash("unknown source session")};
  const smoke = counts.replace("통과: 3","통과: 10") + "duration-observations-sha256=" + hash(bytes) + "\n" +
    ["status","diagnose",...names.map(id=>"codec-"+id)].map(name => "duration-step=" + name + " " + hash(name) + "\n").join("") +
    names.map(id=>"duration-codec=codec-"+id+" 1 0 /default=h264/aac\n" +
      "duration-sessions=codec-"+id+" " + JSON.stringify([{...sessions[0],ownerSha256:hash(id)}]) + "\n").join("") +
    "duration-publisher=codec-webrtc_local_publish_h264_opus " + JSON.stringify(publisher) + "\n";
  writeOutput("integrated-smoke", smoke);
  writeOutput("soak-1-redaction", counts + "duration-overlay " + hash("live") + " 21 18 2 4096\n[pass] live-va-redaction (11s)\n");
  const vaPath = writeOutput("soak-1-va-events", va);
  for (const [index, mode] of ["schema","recovery","queue"].entries()) {
    const name = mode === "queue" ? "event-post-queue" : "soak-1-event-post-" + mode;
    const dir = path.join(inputs,"media_server_evtpost-1-" + index + ".abcdef");
    fs.mkdirSync(dir);
    const file = path.join(dir,"summary.json");
    writeJson(file,{kind:"event-post",mode,fail:0,skip:1,receivedCount:6,statusBefore:statuses,
      statusAfter:{...statuses,sentCount:8},file:sentinel});
    fs.writeFileSync(path.join(dir,"case.txt"),name + "\n");
    writeOutput(name,"frozen_schema_sha256= " + "a".repeat(64) + "\nflaky_received= 4\n- summary: " + file + "\n");
  }
  const fixture = path.join(root,"fixture.json");
  writeJson(fixture,{...readJson(writeDelegatedSummaryFixture("measurements","pass",steps)),measurementFixture:true});
  const args = ["--fixture-predev-summary",fixture];
  const run = runFixture("measurements",args);
  const summary = readJson(path.join(run.outputDir,"fixture-predev.json"));
  const records = {};
  for (const step of summary.steps.filter(item => item.measurements)) {
    assert(step.measurements === path.join(run.outputDir,"measurements",step.name + ".json"), "foreign output");
    const raw = fs.readFileSync(step.measurements);
    assert(hash(raw) === step.measurementsSha256 && !raw.includes(sentinel), "digest or private field mismatch");
    const record = JSON.parse(raw);
    assert(record.fixture && record.invocationId === null && record.step === step.name, "fixture identity differs");
    assert(record.sourceSha256.stdout === hash(fs.readFileSync(step.stdoutFile)), "stdout digest differs");
    if (step.name.includes("event-post-")) {
      const summaryPath = /^- summary: (.+)$/m.exec(readTextAbsolute(step.stdoutFile))[1];
      const casePath = path.join(path.dirname(summaryPath),"case.txt");
      assert(record.sourceSha256.summary === hash(fs.readFileSync(summaryPath)) &&
        record.sourceSha256.case === hash(fs.readFileSync(casePath)), "Event POST source digest differs");
    }
    records[step.name] = record.observed;
  }
  assert(Object.keys(records).length === 6 && records["integrated-smoke"].skip === 2 &&
    records["integrated-smoke"].steps[2].codec.rtsp[0].video === "h264" &&
    records["integrated-smoke"].eventClip.events[41].event === "queued-41" &&
    records["soak-1-redaction"].liveSeconds === 11 && records["soak-1-va-events"].events.exit === 2 &&
    records["soak-1-redaction"].overlay.jpegBytes === 4096 && records["soak-1-va-events"].tracking.uniqueTracks === 3 &&
    records["soak-1-va-events"].directions.right.reverse === 1 && records["soak-1-va-events"].directions.edge === 0 &&
    records["soak-1-va-events"].averageAnalysisMs === 4.25 &&
    records["soak-1-event-post-schema"].schemaSha256 === "a".repeat(64) &&
    records["soak-1-event-post-recovery"].flakyReceived === 4 &&
    records["event-post-queue"].before.queueSize === 0 && records["event-post-queue"].after.sentCount === 8,
    "typed observations differ");
  assert(readJson(run.summaryPath).realDurationEvidence === false, "fixture became real duration evidence");

  const reject = (label,reason) => {
    const result = runFixture("delegated-invalid-measurement-" + label,args);
    assert(result.status === "failed-as-expected" && result.stderr.includes(reason), "unexpected rejection: " + label);
  };
  const wrong = JSON.parse(bytes);
  wrong.eventClip.events[41].evidence.selectedIndex = 0;
  const altered = JSON.stringify(wrong);
  fs.writeFileSync(detail,altered);
  writeOutput("integrated-smoke",smoke.replace(hash(bytes),hash(altered)));
  reject("wrong-trigger","invalid clip readback");
  writeOutput("integrated-smoke",smoke);
  fs.writeFileSync(detail,bytes);
  fs.appendFileSync(detail, " ");
  reject("changed-duration", "duration observation digest differs");
  fs.writeFileSync(detail, bytes);
  writeOutput("integrated-smoke", smoke.replace("duration-codec=", "absent="));
  reject("missing-codec", "missing codec detail");
  writeOutput("integrated-smoke", smoke.replace("/default=h264/aac", ""));
  reject("missing-rtsp", "missing or duplicate local RTSP playback");
  writeOutput("integrated-smoke", smoke);
  writeOutput("integrated-smoke", smoke.replace("duration-sessions=", "absent="));
  reject("missing-sessions", "missing codec detail");
  writeOutput("integrated-smoke", smoke.replace('"phase":"delete","status":200', '"phase":"delete","status":500'));
  reject("delete-failure", "invalid codec lifecycle");
  writeOutput("integrated-smoke", smoke);
  writeOutput("integrated-smoke", smoke.replace('"absent":404','"absent":200'));
  reject("publisher-lingers","invalid publisher retirement");
  writeOutput("integrated-smoke", smoke.replaceAll(hash("publisher"),hash(names[0])));
  reject("publisher-alias","invalid publisher retirement");
  writeOutput("integrated-smoke", smoke.replaceAll("codec-"+names[0],"codec-missing"));
  reject("foreign-codec","missing local codec step");
  writeOutput("integrated-smoke", smoke.replace(" 1 0 /default", " 0 0 /default")
    .replace(/^(duration-sessions=codec-file_local_h264_aac) .+$/m,"$1 []"));
  reject("skipped-session","missing codec detail");
  for (const [field,value] of [["webmEncodes",2],["dropped",1],["retryBytes",0],["retainedAfterFailure",1]]) {
    const edited = JSON.parse(bytes);
    edited.eventClip.counts[field] = value;
    const changed = JSON.stringify(edited);
    fs.writeFileSync(detail,changed);
    writeOutput("integrated-smoke",smoke.replace(hash(bytes),hash(changed)));
    reject("clip-"+field,"missing failure observations");
  }
  const pts = JSON.parse(bytes);
  pts.eventClip.events[0].evidence.media.ptsMs[1]++;
  const drift = JSON.stringify(pts);
  fs.writeFileSync(detail,drift);
  writeOutput("integrated-smoke",smoke.replace(hash(bytes),hash(drift)));
  reject("drift","invalid clip readback");
  fs.writeFileSync(detail,bytes);
  writeOutput("integrated-smoke",smoke);
  const originalVa = fs.readFileSync(vaPath,"utf8");
  fs.writeFileSync(vaPath,originalVa.replace("duration-directions 2 1 1 2 1 1 0","duration-directions 2 1 1 2 1 1 1"));
  reject("edge-crossing","line direction totals differ");
  fs.writeFileSync(vaPath,originalVa);
  fs.appendFileSync(vaPath,"analyzed= 99 avgMs= 1\n");
  reject("duplicate","missing or duplicate longrun measurement");
  fs.renameSync(vaPath,vaPath + ".original");
  fs.symlinkSync(vaPath + ".original",vaPath);
  reject("link","foreign measurement input");
  fs.unlinkSync(vaPath);
  writeOutput("soak-1-va-events","[pass] command completed\n");
  reject("missing","missing or duplicate longrun measurement");
  writeOutput("soak-1-va-events",va);
  const queue = path.join(inputs,"media_server_evtpost-1-2.abcdef");
  const file = path.join(queue,"summary.json");
  const invalid = readJson(file);
  invalid.statusAfter.sentCount = "8";
  writeJson(file,invalid);
  reject("counter","invalid longrun counter");
  fs.writeFileSync(path.join(queue,"case.txt"),"foreign\n");
  reject("owner","foreign Event POST case");
});

finish();

function runFixture(label, extraArgs) {
  const outputDir = path.join("/tmp", `media_server_v390_longrun_contract_${label}_${process.pid}`);
  temporaryOutputDirs.add(outputDir);
  fs.rmSync(outputDir, { recursive: true, force: true });
  const args = [
    runnerPath,
    "--output-dir",
    outputDir,
    ...extraArgs,
  ];
  if (!extraArgs.includes("--duration-minutes")) {
    args.splice(1, 0, "--duration-minutes", "30");
  }
  const expectsFailure = extraArgs.includes("--fixture-fail-phase")
    || extraArgs.includes("--duration-minutes") && extraArgs.includes("1")
    || label.startsWith("delegated-invalid-");
  let stdout = "";
  let stderr = "";
  let status = "passed";
  try {
    stdout = execFileSync(process.execPath, args, {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    status = "failed-as-expected";
    stderr = error?.stderr ? String(error.stderr) : "";
    stdout = error?.stdout ? String(error.stdout) : "";
    if (!expectsFailure) {
      throw new Error(`fixture ${label} failed unexpectedly:\n${stdout}\n${stderr}`);
    }
  }
  return {
    status,
    outputDir,
    summaryPath: path.join(outputDir, "summary.json"),
    reportPath: path.join(outputDir, "report.md"),
    stdout,
    stderr,
  };
}

function writeDelegatedSummaryFixture(label, status, steps) {
  const fixturePath = path.join("/tmp", `media_server_v390_delegated_ledger_${label}_${process.pid}.json`);
  temporaryFiles.add(fixturePath);
  writeJson(fixturePath, {
    kind: "predev",
    status,
    pass: steps.filter(step => step.result === "pass").length,
    fail: steps.filter(step => step.result === "fail").length,
    skip: steps.filter(step => step.result === "skip").length,
    notRun: steps.filter(step => step.result === "not-run").length,
    durationSec: 1,
    soakMinutes: 30,
    quickMode: false,
    includeExternalTurn: steps.find(step => step.name === "external-turn-hard-gate")?.result === "pass",
    includeExternalClient: false,
    includeRedaction: steps.some(step => /-redaction$/.test(step.name) && step.result === "pass"),
    steps,
  });
  return fixturePath;
}

function delegatedStep(name, result) {
  return {
    name,
    result,
    command: `fixture ${name}`,
    logFile: `/tmp/predev/${name}.log`,
    stdoutFile: `/tmp/predev/${name}.stdout.log`,
    stderrFile: `/tmp/predev/${name}.stderr.log`,
    stderrTail: result === "fail" ? [`fixture ${name} stderr`] : [],
    context: `fixture delegated ${name} ${result}`,
    reproductionCommand: `fixture ${name}`,
    durationSec: result === "pass" ? 1 : 0,
  };
}

function canonicalDelegatedPassSteps(iterations = 1, includeRedaction = false, includeExternalTurn = false) {
  const steps = [
    delegatedStep("build", "skip"),
    delegatedStep("server-start-queue-256", "pass"),
    delegatedStep("integrated-smoke", "pass"),
    delegatedStep("external-turn-hard-gate", includeExternalTurn ? "pass" : "skip"),
  ];
  for (let iteration = 1; iteration <= iterations; iteration += 1) {
    steps.push(
      delegatedStep(`soak-${iteration}-va-events`, "pass"),
      delegatedStep(`soak-${iteration}-event-post-schema`, "pass"),
      delegatedStep(`soak-${iteration}-event-post-recovery`, "pass"),
      delegatedStep(`soak-${iteration}-redaction`, includeRedaction ? "pass" : "skip"),
      delegatedStep(`soak-${iteration}-runtime-idle`, "pass"),
    );
  }
  steps.push(
    delegatedStep("main-runtime-idle", "pass"),
    delegatedStep("server-start-queue-2", "pass"),
    delegatedStep("event-post-queue", "pass"),
    delegatedStep("queue-runtime-idle", "pass"),
    delegatedStep("ports-clean", "pass"),
    delegatedStep("summary-report", "pass"),
  );
  return steps;
}

function canonicalDelegatedStartFailureSteps() {
  return [
    delegatedStep("build", "skip"),
    delegatedStep("server-start-queue-256", "fail"),
    delegatedStep("integrated-smoke", "not-run"),
    delegatedStep("external-turn-hard-gate", "not-run"),
    delegatedStep("soak-case-loop", "not-run"),
    delegatedStep("main-runtime-idle", "not-run"),
    delegatedStep("server-start-queue-2", "not-run"),
    delegatedStep("event-post-queue", "not-run"),
    delegatedStep("queue-runtime-idle", "not-run"),
    delegatedStep("ports-clean", "pass"),
    delegatedStep("summary-report", "pass"),
  ];
}

function canonicalDelegatedIntegratedFailureSteps() {
  const steps = canonicalDelegatedStartFailureSteps();
  steps.find(step => step.name === "server-start-queue-256").result = "pass";
  steps.find(step => step.name === "integrated-smoke").result = "fail";
  return steps;
}

function canonicalDelegatedRuntimeFailureSteps() {
  const steps = canonicalDelegatedPassSteps();
  steps.find(step => step.name === "main-runtime-idle").result = "fail";
  for (const id of ["server-start-queue-2", "event-post-queue", "queue-runtime-idle"]) {
    steps.find(step => step.name === id).result = "not-run";
  }
  return steps;
}

function runPredevFailureFixture(modeOption, label) {
  const outputDir = path.join("/tmp", `media_server_v390_predev_${label}_${process.pid}`);
  temporaryOutputDirs.add(outputDir);
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });
  const summaryPath = path.join(outputDir, "summary.json");
  const reportPath = path.join(outputDir, "report.md");
  const reportHtmlPath = path.join(outputDir, "report.html");
  let stdout = "";
  let stderr = "";
  let status = "passed";
  try {
    stdout = execFileSync(path.join(rootDir, "server.sh"), [
      "verify-predev",
      modeOption,
      "--summary-file", summaryPath,
      "--report-file", reportPath,
      "--report-html-file", reportHtmlPath,
    ], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    status = "failed-as-expected";
    stdout = error?.stdout ? String(error.stdout) : "";
    stderr = error?.stderr ? String(error.stderr) : "";
  }
  return { status, outputDir, summaryPath, reportPath, stdout, stderr };
}

function assertPhaseStatus(summary, id, expectedStatus) {
  const phase = summary.phases.find(item => item.id === id);
  assert(phase, `missing phase: ${id}`);
  assert(phase.status === expectedStatus, `phase ${id} expected ${expectedStatus}, got ${phase.status}`);
}

function finish() {
  const results = runChecks();
  console.log("");
  console.log("== v3.9.0 server longrun runner contract summary ==");
  console.log("- schema: media-server.v390-server-longrun.v2");
  console.log(`- command: ${command}`);
  console.log(`- contractCommand: ${contractCommand}`);
  console.log("- realDurationEvidence: not-run-by-this-command");
  console.log(`- pass: ${results.pass}`);
  console.log(`- fail: ${results.fail}`);
  if (results.fail > 0) process.exit(1);
}

function runChecks() {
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
  return { pass, fail };
}

function check(name, fn) {
  checks.push({ name, fn });
}

function readText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function readTextAbsolute(filePath) {
  return fs.readFileSync(filePath, "utf8");
}

function readJson(filePath) {
  return JSON.parse(readTextAbsolute(filePath));
}

function writeJson(filePath, payload) {
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function assertIncludes(text, snippet, label) {
  assert(text.includes(snippet), `${label} missing snippet: ${snippet}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
