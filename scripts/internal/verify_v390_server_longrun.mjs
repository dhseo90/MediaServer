#!/usr/bin/env node
// 파일 용도: v3.9.0 server longrun을 하나의 stop-on-first-fail runner와 summary/report evidence로 실행한다.
import {activeInvocation, delegateOfficial, markRuntimeDispatch, registerDirectory, ownsDirectory} from "./official_run_binding.mjs";

import fs from "node:fs";
import { createHash } from "node:crypto";
import {delegatedAuthority, approvedReservation, longrunDispatch} from "./validation_scope_lib.mjs";
import {deepStrictEqual} from "node:assert";
import net from "node:net";
import {createInterface} from "node:readline";
import path from "node:path";
import process from "node:process";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import { collectSourceProvenance, scanArtifactTree } from "./evidence_integrity_lib.mjs";
import {
  buildMonotonicDurationEvidence, validateRunnerWindow,
  reconcileStorage,
  assertOwnedSession, assertClipSeries,
  validateCleanupMeasurement,
  validateIterationLedger,
} from "./v390_longrun_evidence_measurement_lib.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`v3.9.0 server longrun runner

Usage:
  ./server.sh verify-v390-server-longrun --duration-minutes <30|120> --output-dir <path> [options]

Options:
  --duration-minutes <n>       Requested longrun duration in minutes.
  --output-dir <path>          Directory for summary.json, report.md, and phase logs.
  --fixture-pass               Fast contract fixture: mark all phases PASS without real duration execution.
  --fixture-fail-phase <id>    Fast contract fixture: fail at one phase and mark later phases not-run.
  --fixture-predev-summary <path>
                               Fast contract fixture: project a delegated predev summary into the parent phase ledger.
  --approved-commit <sha>       Explicit standalone/RC 120-minute approval for this checkout.
  --approved-scope-digest <sha256>   Parent approval bound to MEDIA_SERVER_VALIDATION_SCOPE.
  --user-launcher <id>         Internal caller identity for a root no-option launcher.
  -h, --help                   Show help.

Notes:
  Fixture modes are contract evidence only. They do not claim real 30-minute or
  120-minute longrun execution evidence.
`);
}

assertKnownOptions(rawArgs, [
  "duration-minutes",
  "output-dir",
  "fixture-pass",
  "fixture-fail-phase",
  "fixture-predev-summary",
  "user-launcher",
  "approved-commit",
  "approved-scope-digest",
  "h",
  "help",
]);

const phaseIds = [
  "preflight",
  "build",
  "seed",
  "start-server",
  "integrated-smoke",
  "soak-case-loop",
  "runtime-idle",
  "cleanup",
  "report",
];

const options = parseArgs(rawArgs);
const outputDir = path.resolve(rootDir, options.outputDir);
const summaryPath = path.join(outputDir, "summary.json");
const reportPath = path.join(outputDir, "report.md");
const runId = `v390-server-longrun-${new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14)}-${process.pid}`;
const fixtureMode = options.fixturePass || options.fixtureFailPhase !== "" || options.fixturePredevSummary !== "";
const authorization = buildAuthorizationEvidence();
const commandLine = `./server.sh verify-v390-server-longrun ${rawArgs.join(" ")}`;
let dispatchSha256;
let invocation = null;
let ownedWork = null;
if (!fixtureMode) {
  if (!options.userLauncher && !options.approvedDigest && !process.env.MEDIA_SERVER_OFFICIAL_RUN && !process.env.MEDIA_SERVER_OFFICIAL_OUTPUT) {
    delegateOfficial(rootDir, `server-${options.durationMinutes}`, outputDir, rawArgs);
  }
  if (options.userLauncher || options.approvedDigest || process.env.MEDIA_SERVER_OFFICIAL_RUN || process.env.MEDIA_SERVER_OFFICIAL_OUTPUT) {
    invocation = activeInvocation(rootDir, outputDir);
    const direct = !options.approvedDigest && invocation.suite === `server-${options.durationMinutes}` && invocation.root === outputDir;
    const parent = !options.userLauncher && invocation.suite === "release" && invocation.root !== outputDir &&
      path.basename(outputDir) === `server-longrun-${options.durationMinutes}`;
    assert(direct || parent, "longrun authority differs from acquired invocation");
    if (direct && options.durationMinutes === 120 && (options.userLauncher || process.env.MEDIA_SERVER_VALIDATION_SCOPE)) {
      Object.assign(authorization, approvedReservation(rootDir,invocation,authorization.candidate));
    }
    markRuntimeDispatch(invocation);
  }
  if (!invocation || outputDir !== invocation.root) {
    assert(fs.realpathSync(path.dirname(outputDir)) === path.dirname(outputDir), "unsafe longrun parent");
    fs.mkdirSync(outputDir, {mode:0o700});
  }
}
const allocatedPorts = fixtureMode
  ? { http: 18000 + (process.pid % 1000), rtsp: 19000 + (process.pid % 1000) }
  : await allocatePortPair();
process.env.MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT = String(allocatedPorts.http);
process.env.MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT = String(allocatedPorts.rtsp);
// Darwin의 hrtime과 보정되는 시스템 시계는 속도가 다를 수 있다. 같은 표본에서 두 경과를 독립 보존한다.
function sampleRunnerClock() {
  const sample = execFileSync("python3", ["-IB", "-c", [
    "import time",
    "raw = time.monotonic_ns()",
    "before = time.clock_gettime_ns(time.CLOCK_MONOTONIC)",
    "utc = time.time_ns()",
    "after = time.clock_gettime_ns(time.CLOCK_MONOTONIC)",
    "print(raw, before, utc, after, time.monotonic_ns())",
  ].join("\n")], {encoding:"utf8"}).trim().split(" ");
  const [rawBeforeNs,beforeNs,utcNs,afterNs,rawAfterNs] = sample;
  return {rawBeforeNs,beforeNs,utcNs,afterNs,rawAfterNs};
}
const sampleTime = s => new Date(Number(BigInt(s.utcNs)/1_000_000n)).toISOString();
const wallSamples = {start:sampleRunnerClock()};
const runStartedAt = sampleTime(wallSamples.start);
const ports = {...allocatedPorts, allocation:"runner-owned-ephemeral-loopback"};
const runStartedMonotonicNs = process.hrtime.bigint();
const phases = [];
let failedPhase = "";
let failedCase = "";
let exitCode = 0;
let delegatedFailure = null;
let delegatedPhaseLedger = null;
let failure = null;
let predevSummaryPath = "";
let storageEvidence = null;
const durationStunTrace=[];
let localIce, durationScreens, durationScreenCleanup, firstScreenFailure, delegatedExit;
let cleanup = {
  status: "pending",
  verificationSource: "predev-summary-filesystem-and-port-observation",
  serverStopped: false,
  portsClean: false,
  temporaryArtifactsRemoved: false,
  preservedArtifacts: [],
  checks: [],
};

fs.mkdirSync(outputDir, { recursive: true });

await runPhases();

const runEndedMonotonicNs = process.hrtime.bigint();
wallSamples.end = sampleRunnerClock();
const runEndedAt = sampleTime(wallSamples.end);
const finalPredevSummary = readPredevSummary(predevSummaryPath);
const durationEvidence = buildMonotonicDurationEvidence({
  requestedMinutes: options.durationMinutes,
  fixtureMode,
  runnerStartedNs: runStartedMonotonicNs.toString(),
  runnerEndedNs: runEndedMonotonicNs.toString(),
  delegated: finalPredevSummary?.monotonicDuration || null,
});
const clockErrors = validateRunnerWindow({durationEvidence,runStartedAt,runEndedAt,wallSamples},options.durationMinutes);
const iterationErrors = validateIterationLedger(finalPredevSummary?.soakIterationLedger, finalPredevSummary?.steps);
const iterationEvidence = {
  schema: "media-server.v390-iteration-evidence.v1",
  valid: iterationErrors.length === 0,
  errors: iterationErrors,
  ledger: finalPredevSummary?.soakIterationLedger || null,
};
if (!fixtureMode && exitCode === 0 && (clockErrors.length || !iterationEvidence.valid)) {
  const errors = [...clockErrors, ...iterationEvidence.errors];
  exitCode = 1;
  failedPhase = "soak-case-loop";
  failedCase = "duration-iteration-evidence-qualification";
  failure = makeFailure({
    phase: failedPhase,
    caseName: failedCase,
    context: errors.join("; "),
    stderrTail: errors,
    reproductionCommand: reproductionCommand(),
    command: "qualify monotonic duration and explicit iteration ledger",
    failureExitCode: 1,
    logPath: "",
    phaseSummaryPath: predevSummaryPath,
  });
  const phase = phases.find(item => item.id === "soak-case-loop");
  if (phase) {
    phase.status = "FAIL";
    phase.exitCode = 1;
    phase.tail = [...(phase.tail || []), ...errors];
  }
}
const result = exitCode === 0 ? "PASS" : "FAIL";
const summary = {
  schema: "media-server.v390-server-longrun.v2",
  runId,
  invocationId: invocation?.id || null,
  command: commandLine,
  sourceProvenance: collectSourceProvenance(rootDir),
  durationMinutes: options.durationMinutes,
  runStartedAt,
  runEndedAt,
  wallSamples,
  durationEvidence,
  storageEvidence,
  ...(firstScreenFailure && {firstScreenFailure}),
  ...(delegatedExit && {delegatedExit}),
  ...(durationScreens && {durationScreens:{identity:durationScreens.identity,cleanup:durationScreenCleanup}}),
  iterationEvidence,
  delegatedSteps: Array.isArray(finalPredevSummary?.steps)
    ? finalPredevSummary.steps.map(step => ({ name: step?.name, result: step?.result }))
    : [],
  result,
  stopOnFirstFail: true,
  failedPhase,
  failedCase,
  exitCode,
  ports,
  authorization,
  dispatchSha256,
  outputDir,
  summaryPath,
  reportPath,
  cleanup,
  delegatedFailure,
  delegatedPhaseLedger,
  // 연속 세션의 의존 단계는 재시작하지 않는다. 최초 원인과 정리 등 추가 실패를 함께 보존한다.
  failures: [
    ...(failure ? [failure] : []),
    ...phases.filter(row=>row.status==='FAIL' && row.id!==failure?.phase),
    ...(finalPredevSummary?.steps || []).filter(row=>row.result==='FAIL'),
  ],
  delegatedFirstFailContractSatisfied: delegatedFailure?.firstFailContractSatisfied ?? true,
  failure,
  realDurationEvidence: !fixtureMode && result === "PASS" && durationEvidence.eligibleRealDuration && iterationEvidence.valid,
  longrunEvidenceStatus: longrunEvidenceStatus(fixtureMode, result),
  phases,
};

writeJson(summaryPath, summary);
writeReport(reportPath, summary);

console.log("");
console.log("== v3.9.0 server longrun runner summary ==");
console.log(`- schema: ${summary.schema}`);
console.log(`- result: ${summary.result}`);
console.log(`- durationMinutes: ${summary.durationMinutes}`);
console.log(`- stopOnFirstFail: ${summary.stopOnFirstFail}`);
console.log(`- failedPhase: ${summary.failedPhase}`);
console.log(`- failedCase: ${summary.failedCase}`);
console.log(`- delegatedPhaseLedgerValid: ${summary.delegatedPhaseLedger?.valid ?? "not-applicable"}`);
console.log(`- longrunEvidenceStatus: ${summary.longrunEvidenceStatus}`);
console.log(`- summaryPath: ${summary.summaryPath}`);
console.log(`- reportPath: ${summary.reportPath}`);

if (exitCode !== 0) process.exit(exitCode);

async function runPhases() {
  const delegatedProjectionMode = !options.fixturePass && Boolean(options.fixturePredevSummary);
  for (const phaseId of phaseIds) {
    // 실제 위임도 soak 단계에서 idle 결과를 이미 투영한다. 실패 뒤 중복 미실행 행을 만들지 않는다.
    if (phaseId === "runtime-idle" && phases.some(phase => phase.id === phaseId)) continue;
    if (delegatedProjectionMode && ["start-server", "integrated-smoke", "runtime-idle"].includes(phaseId)) {
      printProgress(phaseId, "delegated-pending");
      continue;
    }
    const status = phaseStatusFor(phaseId);
    printProgress(phaseId, status);
    if (status === "not-run") {
      phases.push(makePhase({
        id: phaseId,
        status,
        command: "",
        exitCode: null,
        logPath: "",
        summaryPath: "",
        tail: [],
      }));
      continue;
    }

    if (delegatedProjectionMode && phaseId === "soak-case-loop") {
      runDelegatedFixturePhase();
    } else if (fixtureMode) {
      runFixturePhase(phaseId);
    } else {
      try {
        await runRealPhase(phaseId);
      } catch (error) {
        if (!failedPhase) {
          failedPhase = phaseId;
          failedCase = "phase-exception";
          failure = {phase:phaseId, caseName:failedCase, context:error.message, exitCode:1};
        }
        exitCode ||= 1;
        if (phaseId === "cleanup") cleanup = {...cleanup, status:"FAIL", errors:[error.message]};
        phases.push(makePhase({id:phaseId, status:"FAIL", command:phaseId, exitCode:1, tail:[error.message]}));
      }
    }
  }
}

function printProgress(phaseId, status) {
  const phaseIndex = phaseIds.indexOf(phaseId) + 1;
  const remaining = phaseIds.length - phaseIndex;
  const label = status === "not-run" ? "not-run" : "test";
  console.log(`[progress] (${phaseIndex}/${phaseIds.length}) ${phaseId} ${label}; remaining=${remaining}`);
}

function parseArgs(args) {
  const parsed = {
    durationMinutes: null,
    outputDir: "",
    fixturePass: false,
    fixtureFailPhase: "",
    fixturePredevSummary: "",
    userLauncher: "",
    approvedCommit: "",
    approvedDigest: "",
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--duration-minutes") {
      parsed.durationMinutes = parsePositiveInt(args[index + 1], "--duration-minutes");
      index += 1;
    } else if (arg === "--output-dir") {
      parsed.outputDir = args[index + 1] || "";
      index += 1;
    } else if (arg === "--fixture-pass") {
      parsed.fixturePass = true;
    } else if (arg === "--fixture-fail-phase") {
      parsed.fixtureFailPhase = args[index + 1] || "";
      index += 1;
    } else if (arg === "--fixture-predev-summary") {
      parsed.fixturePredevSummary = args[index + 1] || "";
      index += 1;
    } else if (arg === "--approved-commit" || arg === "--approved-scope-digest") {
      const key = arg === "--approved-commit" ? "approvedCommit" : "approvedDigest";
      assert(!parsed[key] && args[index + 1] && !args[index + 1].startsWith("--"), "invalid 120-minute authorization input");
      parsed[key] = args[++index];
    } else if (arg === "--user-launcher") {
      parsed.userLauncher = args[index + 1] || "";
      index += 1;
    }
  }
  assert(parsed.durationMinutes !== null, "--duration-minutes is required");
  assert(parsed.outputDir !== "", "--output-dir is required");
  assert(!(parsed.fixturePass && parsed.fixtureFailPhase), "--fixture-pass and --fixture-fail-phase are mutually exclusive");
  if (parsed.fixtureFailPhase) {
    assert(phaseIds.includes(parsed.fixtureFailPhase), `unknown fixture fail phase: ${parsed.fixtureFailPhase}`);
    assert(!["cleanup", "report"].includes(parsed.fixtureFailPhase), "fixture failure phase must be before cleanup/report");
  }
  assert(!(parsed.fixturePass && parsed.fixturePredevSummary), "--fixture-pass and --fixture-predev-summary are mutually exclusive");
  assert(["", "test_server_30min", "test_server_120min"].includes(parsed.userLauncher), "unknown --user-launcher");
  if (parsed.userLauncher === "test_server_30min") assert(parsed.durationMinutes === 30, "test_server_30min must delegate only 30 minutes");
  if (parsed.userLauncher === "test_server_120min") assert(parsed.durationMinutes === 120, "test_server_120min must delegate only 120 minutes");
  assert([parsed.approvedCommit, parsed.approvedDigest, parsed.userLauncher].filter(Boolean).length <= 1, "conflicting authority sources");
  assert(parsed.durationMinutes === 120 || !(parsed.approvedCommit || parsed.approvedDigest), "approval duration differs");
  return parsed;
}

function phaseStatusFor(phaseId) {
  if (!failedPhase) return "pending";
  if (["cleanup", "report"].includes(phaseId)) return "pending";
  return "not-run";
}

function runFixturePhase(phaseId) {
  if (options.fixtureFailPhase === phaseId) {
    const delegated = readDelegatedFailure(options.fixturePredevSummary);
    if (delegated) delegatedFailure = delegated;
    failedPhase = phaseId;
    failedCase = delegated?.name || `fixture-${phaseId}`;
    exitCode = 1;
    const context = delegated?.context || `fixture phase ${phaseId} failed`;
    const stderrTail = delegated?.stderrTail?.length > 0
      ? delegated.stderrTail
      : [`fixture stderr at ${phaseId}`];
    const reproductionCommandValue = options.userLauncher
      ? reproductionCommand()
      : (delegated?.reproductionCommand || `fixture fail ${phaseId}`);
    failure = makeFailure({
      phase: phaseId,
      caseName: failedCase,
      context,
      stderrTail,
      reproductionCommand: reproductionCommandValue,
      command: `fixture fail ${phaseId}`,
      failureExitCode: 1,
      logPath: "",
      phaseSummaryPath: options.fixturePredevSummary,
    });
    printFirstFailure(failure);
    const tail = [`fixture failure at ${phaseId}`];
    if (delegated) {
      tail.push(`delegated predev first failure: ${delegated.name}`);
      tail.push(`delegated predev log: ${delegated.logFile}`);
    }
    phases.push(makePhase({
      id: phaseId,
      status: "FAIL",
      command: `fixture fail ${phaseId}`,
      exitCode: 1,
      logPath: writePhaseLog(phaseId, [`fixture failure at ${phaseId}`]),
      summaryPath: options.fixturePredevSummary,
      tail,
      context,
      stdoutTail: [],
      stderrTail,
      reproductionCommand: reproductionCommandValue,
    }));
    return;
  }
  if (phaseId === "cleanup") {
    cleanup = {
      status: "PASS",
      verificationSource: "fixture-filesystem-and-port-observation",
      serverStopped: true,
      portsClean: true,
      temporaryArtifactsRemoved: true,
      preservedArtifacts: [],
      checks: [
        { check: "fixture-server-not-started", status: "PASS", observed: true },
        { check: "fixture-temporary-paths-absent", status: "PASS", observed: true },
      ],
    };
    phases.push(passPhase(phaseId, "fixture cleanup observation", cleanup.checks.map(item => `${item.check}=${item.status}`)));
    return;
  }
  phases.push(makePhase({
    id: phaseId,
    status: "PASS",
    command: `fixture pass ${phaseId}`,
    exitCode: 0,
    logPath: writePhaseLog(phaseId, [`fixture pass ${phaseId}`]),
    summaryPath: "",
    tail: [`fixture pass ${phaseId}`],
  }));
}

function runDelegatedFixturePhase() {
  const command = `fixture delegated summary ${options.fixturePredevSummary}`;
  const logPath = writePhaseLog("soak-case-loop", [command]);
  const summary = readPredevSummary(options.fixturePredevSummary);
  if (summary?.measurementFixture === true) {
    const inputs = path.join(path.dirname(fs.realpathSync(options.fixturePredevSummary)), "inputs");
    preserveMeasurements(summary.steps, inputs, inputs);
    writeJson(path.join(outputDir, "fixture-predev.json"), summary);
  }
  projectDelegatedPhaseLedger(summary, {
    command,
    logPath,
    summaryPath: options.fixturePredevSummary,
    stdoutTail: [],
    stderrTail: [],
  });
}

async function runRealPhase(phaseId) {
  if (phaseId === "preflight") {
    phases.push(passPhase(phaseId, "validate duration/output-dir/tools", [
      `durationMinutes=${options.durationMinutes}`,
      `outputDir=${outputDir}`,
    ]));
  } else if (phaseId === "build") {
    const build = invocation && process.platform === "darwin"
      ? ["python3", "-IB", path.join(rootDir, "test/vms/official_build_owner.py"), "produce"]
      : ["./server.sh", "build"];
    await runCommandPhase(phaseId, build);
  } else if (phaseId === "seed") {
    const seedPath = path.join(outputDir, "seed.json");
    writeJson(seedPath, {
      schema: "media-server.v390-server-longrun-seed.v1",
      runId,
      throwaway: true,
    });
    phases.push(passPhase(phaseId, `write ${seedPath}`, [`seedPath=${seedPath}`]));
  } else if (phaseId === "start-server") {
    printProgress(phaseId, "delegated-pending");
  } else if (phaseId === "integrated-smoke") {
    printProgress(phaseId, "delegated-pending");
  } else if (phaseId === "soak-case-loop") {
    ownedWork = registerDirectory(fs.mkdtempSync(path.join(fs.realpathSync("/tmp"), "media_server_predev-")));
    fs.mkdirSync(path.join(outputDir, "storage"), {mode:0o700});
    fs.writeFileSync(path.join(outputDir, "storage/trace"), "", {flag:"wx", mode:0o600});
    if(invocation) localIce=await (await import("../../test/vms/live_browser.mjs")).openLocalIce(durationStunTrace);
    if (authorization.approvalSha256) {
      const bytes = JSON.stringify(dispatchIdentity());
      fs.writeFileSync(path.join(outputDir,"dispatch-120.json"),bytes,{flag:"wx",mode:0o600});
      dispatchSha256 = createHash("sha256").update(bytes).digest("hex");
    }
    predevSummaryPath = path.join(outputDir, "predev-summary.json");
    await runCommandPhase(phaseId, [
      "./server.sh",
      "verify-predev",
      "--soak-minutes",
      String(options.durationMinutes),
      "--skip-build",
      "--fail-fast",
      "--summary-file",
      predevSummaryPath,
      "--report-file",
      path.join(outputDir, "predev-report.md"),
      "--report-html-file",
      path.join(outputDir, "predev-report.html"),
    ], predevSummaryPath);
    const delegatedCommandPhase = phases.pop();
    projectDelegatedPhaseLedger(readPredevSummary(predevSummaryPath), {
      command: delegatedCommandPhase?.command || "./server.sh verify-predev",
      logPath: delegatedCommandPhase?.logPath || "",
      summaryPath: predevSummaryPath,
      stdoutTail: delegatedCommandPhase?.stdoutTail || [],
      stderrTail: delegatedCommandPhase?.stderrTail || [],
    });
  } else if (phaseId === "runtime-idle") {
    printProgress(phaseId, "delegated-pending");
  } else if (phaseId === "cleanup") {
    try {
      cleanup = await measureAndApplyCleanup();
    } finally {
      try { if(durationScreens) durationScreenCleanup=await durationScreens.close(); }
      finally { if(localIce) await localIce.close(); }
    }
    // 화면 준비 중에도 소유 자원을 부분 획득할 수 있다. 미반환은 주 서버의 정리 성공으로 덮지 않는다.
    if (!durationScreens && durationScreenCleanup && durationScreenCleanup.status !== "PASS") {
      cleanup.status = "FAIL";
      cleanup.checks.push({check:"duration-screen-partial-return",status:"FAIL"});
    }
    if (invocation && process.platform === "darwin" && phases.some(p => p.id === "build" && p.status === "PASS")) {
      execFileSync("python3", ["-IB", path.join(rootDir, "test/vms/official_build_owner.py"), "final"], {stdio:"pipe"});
    }
    if (cleanup.status === "PASS") {
      phases.push(passPhase(phaseId, "measured cleanup phase", cleanup.checks.map(item => `${item.check}=${item.status}`)));
    } else {
      if (!failedPhase) {
        failedPhase = phaseId;
        failedCase = "cleanup-observation";
        failure = makeFailure({
          phase: phaseId,
          caseName: failedCase,
          context: "measured cleanup check failed",
          stderrTail: cleanup.checks.filter(item => item.status === "FAIL").map(item => `${item.check}: ${item.path || item.port || ""}`),
          reproductionCommand: reproductionCommand(),
          command: "measured cleanup phase",
          failureExitCode: 1,
          logPath: "",
          phaseSummaryPath: predevSummaryPath,
        });
      }
      exitCode = exitCode || 1;
      phases.push(makePhase({
        id: phaseId,
        status: "FAIL",
        command: "measured cleanup phase",
        exitCode: 1,
        logPath: writePhaseLog(phaseId, cleanup.checks.map(item => `${item.check}=${item.status}`)),
        summaryPath: predevSummaryPath,
        tail: cleanup.checks.filter(item => item.status === "FAIL").map(item => `${item.check}=FAIL`),
      }));
    }
  } else if (phaseId === "report") {

    if (dispatchSha256) {
      const bytes = fs.readFileSync(path.join(outputDir,"dispatch-120.json"));
      assert(createHash("sha256").update(bytes).digest("hex") === dispatchSha256,"120-minute dispatch changed");
      deepStrictEqual(JSON.parse(bytes),dispatchIdentity(),"120-minute execution identity changed");
    }
    phases.push(passPhase(phaseId, "report phase", [`summaryPath=${summaryPath}`, `reportPath=${reportPath}`]));
  }
}

function projectDelegatedPhaseLedger(predevSummary, commandEvidence) {
  const validation = validateDelegatedPhaseLedger(predevSummary, options.durationMinutes);
  delegatedPhaseLedger = validation.evidence;
  const projections = [
    { id: "start-server", delegated: validation.phaseSteps.get("start-server") || [], required: "server-start-queue-256" },
    { id: "integrated-smoke", delegated: validation.phaseSteps.get("integrated-smoke") || [], required: "integrated-smoke" },
    { id: "soak-case-loop", delegated: validation.phaseSteps.get("soak-case-loop") || [], required: "soak-<iteration>-<case>" },
    { id: "runtime-idle", delegated: validation.phaseSteps.get("runtime-idle") || [], required: "main-runtime-idle" },
  ];
  let priorFailure = false;
  let projectedFailure = false;
  delegatedFailure = readDelegatedFailure(commandEvidence.summaryPath);

  for (const projection of projections) {
    let status = priorFailure ? "not-run" : delegatedProjectionStatus(projection.delegated);
    if (!priorFailure && projection.delegated.length === 0) status = "FAIL";
    const phaseLedger = delegatedPhaseLedger.phases.find(item => item.parentPhase === projection.id);
    if (!priorFailure && phaseLedger && !phaseLedger.valid) status = "FAIL";
    const delegatedNames = projection.delegated.map(step => String(step.name || "")).filter(Boolean);
    const failedStep = projection.delegated.find(step => step?.result === "fail");
    const tail = status === "not-run"
      ? [`delegated ${projection.id} not-run after first parent failure`]
      : [
          `required=${projection.required}`,
          `delegated=${delegatedNames.join(",") || "missing"}`,
          `results=${projection.delegated.map(step => `${step.name}:${step.result}`).join(",") || "missing"}`,
          ...((phaseLedger?.errors || []).map(error => `ledger-error=${error}`)),
        ];
    phases.push(makePhase({
      id: projection.id,
      status,
      command: status === "not-run" ? "" : commandEvidence.command,
      exitCode: status === "PASS" ? 0 : status === "FAIL" ? 1 : null,
      logPath: status === "not-run" ? "" : commandEvidence.logPath,
      summaryPath: commandEvidence.summaryPath,
      tail,
      context: `delegated projection parent=${projection.id}; status=${status}`,
      stdoutTail: commandEvidence.stdoutTail,
      stderrTail: commandEvidence.stderrTail,
      reproductionCommand: status === "not-run" ? "" : commandEvidence.command,
    }));
    if (status === "FAIL" && !projectedFailure) {
      projectedFailure = true;
      priorFailure = true;
      failedPhase = projection.id;
      failedCase = String(failedStep?.name || delegatedFailure?.name || phaseLedger?.failedCase || `missing-${projection.required}`);
      exitCode = exitCode || 1;
      const context = delegatedFailure?.context || `delegated parent projection ${projection.id} failed: ${failedCase}`;
      const stderrTail = delegatedFailure?.stderrTail?.length > 0
        ? delegatedFailure.stderrTail
        : commandEvidence.stderrTail;
      const reproductionCommand = delegatedFailure?.reproductionCommand || commandEvidence.command;
      failure = makeFailure({
        phase: projection.id,
        caseName: failedCase,
        context,
        stderrTail,
        reproductionCommand,
        command: commandEvidence.command,
        failureExitCode: exitCode,
        logPath: commandEvidence.logPath,
        phaseSummaryPath: commandEvidence.summaryPath,
      });
      printFirstFailure(failure);
    }
  }

  if (!projectedFailure && predevSummary?.status !== "pass") {
    const last = phases.find(phase => phase.id === "runtime-idle");
    if (last) {
      last.status = "FAIL";
      last.exitCode = 1;
      last.tail.push(`delegated-summary-status=${String(predevSummary?.status || "missing")}`);
    }
    failedPhase = "runtime-idle";
    failedCase = delegatedFailure?.name || "delegated-summary-status";
    exitCode = exitCode || 1;
    failure = makeFailure({
      phase: failedPhase,
      caseName: failedCase,
      context: delegatedFailure?.context || "delegated summary did not report pass",
      stderrTail: delegatedFailure?.stderrTail || commandEvidence.stderrTail,
      reproductionCommand: delegatedFailure?.reproductionCommand || commandEvidence.command,
      command: commandEvidence.command,
      failureExitCode: exitCode,
      logPath: commandEvidence.logPath,
      phaseSummaryPath: commandEvidence.summaryPath,
    });
    printFirstFailure(failure);
  }
}

function validateDelegatedPhaseLedger(predevSummary, durationMinutes) {
  const schema = "media-server.v390-delegated-phase-ledger.v1";
  const steps = Array.isArray(predevSummary?.steps) ? predevSummary.steps : [];
  const observedCaseIds = steps.map(step => String(step?.name || ""));
  const duplicateCaseIds = [...new Set(observedCaseIds.filter((id, index) => id && observedCaseIds.indexOf(id) !== index))];
  const errorsByPhase = new Map([
    ["start-server", []],
    ["integrated-smoke", []],
    ["soak-case-loop", []],
    ["runtime-idle", []],
  ]);
  const addError = (phase, message) => {
    const target = errorsByPhase.has(phase) ? phase : "start-server";
    errorsByPhase.get(target).push(message);
  };
  if (!predevSummary || predevSummary.kind !== "predev") addError("start-server", "delegated summary kind must be predev");
  if (!Array.isArray(predevSummary?.steps)) addError("start-server", "delegated summary steps must be an array");
  if (predevSummary?.soakMinutes !== durationMinutes) {
    addError("start-server", `delegated soakMinutes mismatch: expected ${durationMinutes}, observed ${String(predevSummary?.soakMinutes)}`);
  }
  if (observedCaseIds.some(id => !id)) addError("start-server", "delegated case ID must be non-empty");
  for (const id of duplicateCaseIds) addError(parentPhaseForDelegatedCase(id), `duplicate delegated case ID: ${id}`);
  for (const step of steps) {
    if (!['pass', 'fail', 'skip', 'not-run'].includes(String(step?.result || ''))) {
      addError(parentPhaseForDelegatedCase(String(step?.name || "")), `invalid delegated case result: ${String(step?.name || "")}=${String(step?.result)}`);
    }
  }

  const exact = name => steps.filter(step => String(step?.name || "") === name);
  const fixed = [
    ["build", "start-server"],
    ["server-start-queue-256", "start-server"],
    ["integrated-smoke", "integrated-smoke"],
    ["external-turn-hard-gate", "integrated-smoke"],
    ["main-runtime-idle", "runtime-idle"],
    ["server-start-queue-2", "runtime-idle"],
    ["event-post-queue", "runtime-idle"],
    ["queue-runtime-idle", "runtime-idle"],
    ["ports-clean", "runtime-idle"],
    ["summary-report", "runtime-idle"],
  ];
  for (const [id, phase] of fixed) {
    const count = exact(id).length;
    if (count !== 1) addError(phase, `delegated case count mismatch: ${id} expected 1 observed ${count}`);
  }

  const indexOf = id => observedCaseIds.indexOf(id);
  const externalIndex = indexOf("external-turn-hard-gate");
  const runtimeIndex = indexOf("main-runtime-idle");
  const soakRegion = externalIndex >= 0 && runtimeIndex > externalIndex
    ? steps.slice(externalIndex + 1, runtimeIndex)
    : [];
  const aggregateSoak = soakRegion.filter(step => String(step?.name || "") === "soak-case-loop");
  const numericSoak = soakRegion.filter(step => /^soak-[0-9]+-/.test(String(step?.name || "")));
  const soakFuture = soakRegion.filter(step => String(step?.name || "") === "soak-future-iterations");
  const soakSuffixes = ["va-events", "event-post-schema", "event-post-recovery", "redaction", "runtime-idle"];
  const expectedSoakIds = [];
  if (aggregateSoak.length > 0) {
    expectedSoakIds.push("soak-case-loop");
    if (aggregateSoak.length !== 1 || soakRegion.length !== 1) {
      addError("soak-case-loop", "aggregate soak-case-loop must be the only delegated soak entry");
    }
    if (aggregateSoak[0]?.result !== "not-run") {
      addError("soak-case-loop", "aggregate soak-case-loop must be not-run after an earlier failure");
    }
  } else {
    const iterations = numericSoak.map(step => Number(String(step.name).match(/^soak-([0-9]+)-/)?.[1] || 0));
    const maxIteration = iterations.length > 0 ? Math.max(...iterations) : 1;
    for (let iteration = 1; iteration <= maxIteration; iteration += 1) {
      for (const suffix of soakSuffixes) expectedSoakIds.push(`soak-${iteration}-${suffix}`);
    }
    const observedNumericIds = numericSoak.map(step => String(step.name));
    if (JSON.stringify(observedNumericIds) !== JSON.stringify(expectedSoakIds)) {
      addError("soak-case-loop", `delegated soak order/count mismatch: expected ${expectedSoakIds.join(",")} observed ${observedNumericIds.join(",") || "missing"}`);
    }
    const iterationSet = [...new Set(iterations)].sort((a, b) => a - b);
    if (iterationSet.some((value, index) => value !== index + 1)) {
      addError("soak-case-loop", `delegated soak iterations must be contiguous from 1: ${iterationSet.join(",")}`);
    }
    if (soakFuture.length > 1 || soakFuture.some(step => step.result !== "not-run")) {
      addError("soak-case-loop", "soak-future-iterations must occur at most once with not-run result");
    }
    const allowedSoakIds = new Set([...expectedSoakIds, "soak-future-iterations"]);
    for (const step of soakRegion) {
      if (!allowedSoakIds.has(String(step?.name || ""))) {
        addError("soak-case-loop", `unknown delegated soak case ID: ${String(step?.name || "")}`);
      }
    }
  }

  // 종료 실패는 재기동 직전 또는 최종 정리에서만 한 번 발생할 수 있다.
  const stops = exact("owned-server-stop");
  const switching = stops.length && indexOf("owned-server-stop") === runtimeIndex + 1;
  if (stops.length && (stops.length !== 1 || stops[0].result !== "fail" ||
      (switching && exact("main-runtime-idle")[0]?.result !== "pass"))) {
    addError("runtime-idle", "invalid owned-server-stop");
  }
  const runtimeIds = ["main-runtime-idle", ...(switching ? ["owned-server-stop"] : []),
    "server-start-queue-2", "event-post-queue", "queue-runtime-idle",
    ...(stops.length && !switching ? ["owned-server-stop"] : [])];
  const expectedCaseIds = [
    "build",
    "server-start-queue-256",
    "integrated-smoke",
    "external-turn-hard-gate",
    ...expectedSoakIds,
    ...(soakFuture.length === 1 ? ["soak-future-iterations"] : []),
    ...runtimeIds,
    "ports-clean",
    "summary-report",
    ...(exact("summary-report-refresh").length === 1 ? ["summary-report-refresh"] : []),
  ];
  const allowedIds = new Set(expectedCaseIds);
  for (const id of observedCaseIds) {
    if (id && !allowedIds.has(id)) addError(parentPhaseForDelegatedCase(id), `unknown delegated case ID: ${id}`);
  }
  if (JSON.stringify(observedCaseIds) !== JSON.stringify(expectedCaseIds)) {
    let firstMismatch = observedCaseIds.findIndex((id, index) => id !== expectedCaseIds[index]);
    if (firstMismatch < 0) firstMismatch = Math.min(observedCaseIds.length, expectedCaseIds.length);
    const mismatchId = observedCaseIds[firstMismatch] || expectedCaseIds[firstMismatch] || "missing";
    addError(parentPhaseForDelegatedCase(mismatchId), `delegated global order/count mismatch at ${firstMismatch}: expected ${expectedCaseIds[firstMismatch] || "end"} observed ${observedCaseIds[firstMismatch] || "end"}`);
  }

  const resultCounts = {
    pass: steps.filter(step => step?.result === "pass").length,
    fail: steps.filter(step => step?.result === "fail").length,
    skip: steps.filter(step => step?.result === "skip").length,
    notRun: steps.filter(step => step?.result === "not-run").length,
  };
  for (const [field, observed] of Object.entries(resultCounts)) {
    if (predevSummary?.[field] !== observed) {
      addError("runtime-idle", `delegated summary ${field} count mismatch: expected ${observed} observed ${String(predevSummary?.[field])}`);
    }
  }
  const expectedStatus = resultCounts.fail > 0 ? "fail" : "pass";
  if (predevSummary?.status !== expectedStatus) {
    addError("runtime-idle", `delegated summary status mismatch: expected ${expectedStatus} observed ${String(predevSummary?.status)}`);
  }
  const mandatoryTailIds = new Set(["ports-clean", "summary-report", "summary-report-refresh"]);
  if (!switching) mandatoryTailIds.add("owned-server-stop");
  const executableSteps = steps.filter(step => !mandatoryTailIds.has(String(step?.name || "")));
  const firstExecutableFailure = executableSteps.findIndex(step => step?.result === "fail");
  for (let index = 0; index < executableSteps.length; index += 1) {
    const step = executableSteps[index];
    const id = String(step?.name || "");
    let expectedBeforeFailure = "pass";
    if (id === "build") expectedBeforeFailure = "skip";
    if (id === "external-turn-hard-gate") expectedBeforeFailure = predevSummary?.includeExternalTurn ? "pass" : "skip";
    if (/-redaction$/.test(id)) expectedBeforeFailure = predevSummary?.includeRedaction ? "pass" : "skip";
    if (firstExecutableFailure < 0) {
      if (step?.result !== expectedBeforeFailure) {
        addError(parentPhaseForDelegatedCase(id), `delegated successful case result mismatch: ${id} expected ${expectedBeforeFailure} observed ${String(step?.result)}`);
      }
    } else if (index < firstExecutableFailure && step?.result !== expectedBeforeFailure) {
      addError(parentPhaseForDelegatedCase(id), `delegated pre-failure case result mismatch: ${id} expected ${expectedBeforeFailure} observed ${String(step?.result)}`);
    } else if (index > firstExecutableFailure && step?.result !== "not-run") {
      addError(parentPhaseForDelegatedCase(id), `delegated post-failure case must be not-run: ${id} observed ${String(step?.result)}`);
    }
  }

  const phaseObservedIds = {
    "start-server": ["server-start-queue-256"].flatMap(id => exact(id)),
    "integrated-smoke": ["integrated-smoke", "external-turn-hard-gate"].flatMap(id => exact(id)),
    "soak-case-loop": aggregateSoak.length > 0 ? aggregateSoak : soakRegion,
    "runtime-idle": runtimeIds.flatMap(id => exact(id)),
  };
  const phaseExpectedIds = {
    "start-server": ["server-start-queue-256"],
    "integrated-smoke": ["integrated-smoke", "external-turn-hard-gate"],
    "soak-case-loop": [...expectedSoakIds, ...(soakFuture.length === 1 ? ["soak-future-iterations"] : [])],
    "runtime-idle": runtimeIds,
  };
  const phasesEvidence = [...errorsByPhase].map(([parentPhase, errors]) => ({
    parentPhase,
    expectedCaseIds: phaseExpectedIds[parentPhase],
    observedCaseIds: (phaseObservedIds[parentPhase] || []).map(step => String(step?.name || "")),
    expectedCount: phaseExpectedIds[parentPhase].length,
    observedCount: (phaseObservedIds[parentPhase] || []).length,
    valid: errors.length === 0,
    failedCase: errors.length > 0 ? (phaseObservedIds[parentPhase]?.[0]?.name || `delegated-ledger-${parentPhase}`) : "",
    errors,
  }));
  const allErrors = phasesEvidence.flatMap(phase => phase.errors.map(error => `${phase.parentPhase}: ${error}`));
  return {
    evidence: {
      schema,
      valid: allErrors.length === 0,
      expectedCaseIds,
      observedCaseIds,
      expectedCount: expectedCaseIds.length,
      observedCount: observedCaseIds.length,
      duplicateCaseIds,
      counts: { expected: resultCounts, observed: {
        pass: predevSummary?.pass,
        fail: predevSummary?.fail,
        skip: predevSummary?.skip,
        notRun: predevSummary?.notRun,
      } },
      phases: phasesEvidence,
      errors: allErrors,
    },
    phaseSteps: new Map(Object.entries(phaseObservedIds)),
  };
}

function parentPhaseForDelegatedCase(id) {
  if (id === "server-start-queue-256" || id === "build") return "start-server";
  if (id === "integrated-smoke" || id === "external-turn-hard-gate") return "integrated-smoke";
  if (id === "soak-case-loop" || id === "soak-future-iterations" || /^soak-/.test(id)) return "soak-case-loop";
  return "runtime-idle";
}

function delegatedProjectionStatus(steps) {
  if (steps.some(step => step?.result === "fail")) return "FAIL";
  if (steps.some(step => step?.result === "not-run")) return "not-run";
  return steps.length > 0 && steps.every(step => ["pass", "skip"].includes(String(step?.result || "")))
    ? "PASS"
    : "FAIL";
}

function readPredevSummary(summaryFilePath) {
  if (!summaryFilePath || !fs.existsSync(summaryFilePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(summaryFilePath, "utf8"));
  } catch {
    return null;
  }
}

async function measureAndApplyCleanup() {
  const httpPort = Number(process.env.MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT || 8081);
  const rtspPort = Number(process.env.MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT || 8555);
  const predevSummary = readPredevSummary(predevSummaryPath);
  const portsStep = predevSummary?.steps?.find(step => step?.name === "ports-clean");
  const workDir = ownedWork?.directory || "";
  const workDirContained = ownsDirectory(ownedWork);
  const existedBefore = workDirContained;
  const before = existedBefore ? scanArtifactTree(workDir) : null;
  const artifactErrors = [];
  if (!predevSummary || predevSummary.workDir !== workDir) artifactErrors.push("delegated-summary-missing-invalid-or-foreign");
  const processes = Array.isArray(predevSummary?.serverProcessLedger?.processes)
    ? predevSummary.serverProcessLedger.processes.map(item => structuredClone(item))
    : [];
  const ports = [];
  for (const port of [httpPort, rtspPort]) {
    const listenerPidsBefore = [...new Set(processes.filter(item => (item.ownedPorts || []).map(Number).includes(port)).map(item => Number(item.pid)))];
    let listenerPidsAfter = [];
    try { listenerPidsAfter = listListenerPids(port); }
    catch { artifactErrors.push("listener-observation-unavailable"); }
    ports.push({
      port,
      listenerPidsBefore,
      listenerPidsAfter,
      bindableAfter: await canListen(port),
    });
  }
  // 같은 경로의 일반 server.log만 제외한다. 링크나 알 수 없는 제어 항목은 반환 실패로 남긴다.
  const controllerNames = workDirContained ? fs.readdirSync(workDir, {withFileTypes:true})
    .filter(entry => entry.name.startsWith("server.") && !(entry.name === "server.log" && entry.isFile()))
    .map(entry => entry.name) : [];
  // 임시 경로 반환 뒤에도 각 제품 프로세스의 정상 종료와 신호를 다시 판독한다.
  const exits = [], lifecycle = [];
  if (!controllerNames.length || controllerNames.length !== processes.length) {
    artifactErrors.push(`controller-count-${controllerNames.length}-expected-${processes.length}`);
  }
  for (const name of controllerNames) {
    try {
      const control = path.join(workDir,name);
      assert(/^server\.[a-zA-Z0-9]{6}$/.test(name) && fs.lstatSync(control).isDirectory() &&
        fs.realpathSync(control) === control, "invalid controller directory");
      // 시작·종료 중 하나가 누락되거나 실패해도 최초 정리와 후속 반환을 모두 보존한다.
      const phases = {};
      const entry = {pid:null,phases};
      lifecycle.push(entry);
      for (const stage of ["pid","exit","start","cleanup","return"]) {
        try {
          if (stage==="return" && !fs.lstatSync(path.join(control,"return.json"),{throwIfNoEntry:false})) continue;
          const raw = measuredInput(control,stage+".json");
          if (stage==="pid") entry.pidFile=raw;
          else if (stage==="exit") entry.exitFile=raw;
          else phases[stage]=raw;
        } catch (error) {
          artifactErrors.push(`controller-${name}-${stage}: ${error.message}`);
        }
      }
      const {pidFile,exitFile:original}=entry;
      const pid=JSON.parse(pidFile.text);
      assert(Number.isSafeInteger(pid) && pid>0 && !exits.some(row=>row.pid===pid),"invalid or duplicate controller PID");
      entry.pid=pid;
      const exit=JSON.parse(original.text);
      assert(exit.pid===pid,"foreign controller exit");
      exits.push({...exit, original:original.text, sourceSha256:original.sha256});
      for (const [stage,file] of Object.entries(phases)) {
        const record=JSON.parse(file.text);
        assert(record.stage===stage && record.pid===pid && record["pid.json"]===pidFile.sha256 &&
          record.bound && (stage==="start" ? record.reason==="ready" && record.productObserved && record.execRequested :
          record["exit.json"]===original.sha256 && record.groupReturned && record.reason==="stop" &&
          record.exitCode===exit.exitCode),"unconfirmed controller "+stage);
      }
      assert(exit.pgid === pid && exit.exitCode === 0 && Array.isArray(exit.signals) &&
        exit.signals.every(signal => signal === "SIGTERM") && exit.groupAbsent === true &&
        exit.residualAtFinish === 0 && Array.isArray(exit.errors) && exit.errors.length === 0 &&
        processes.some(row => row.pid === pid && row.aliveBefore === true && row.aliveAfter === false),
        "unconfirmed controller exit");
    } catch (error) {
      artifactErrors.push(`controller-${name}: ${error.message}`);
    }
  }
  const confirmed = artifactErrors.length === 0;
  const returned = confirmed && portsStep?.result === "pass" &&
    processes.every(row => row.aliveAfter === false) && ports.every(row => row.bindableAfter && !row.listenerPidsAfter.length);
  if (!returned) artifactErrors.push("process-or-port-return-unconfirmed");
  if (workDirContained) {
    try {
      if (artifactErrors.length) {
        // 판독할 수 없는 최초 원자료를 보존한다.
        artifactErrors.push("owned-raw-workdir-retained");
      } else {
        for (const name of ["events.jsonl", "product-256.log", "product-2.log"]) {
          const source = path.join(workDir, name);
          const stat = fs.lstatSync(source, {throwIfNoEntry:false});
          if (!stat) continue;
          assert(stat.isFile() && stat.uid === process.getuid() && stat.nlink === 1, "unsafe storage evidence");
          fs.copyFileSync(source, path.join(outputDir, "storage", name), fs.constants.COPYFILE_EXCL);
        }
        // 판독 실패 시 원본 작업 디렉터리와 첫 실패를 그대로 남긴다.
        if (!failedPhase) {
          const recovery = predevSummary.steps.filter(step => /^soak-\d+-event-post-recovery$/.test(step.name));
          storageEvidence = await reconcileStorage(path.join(outputDir, "storage"), recovery.map(step => step.name));
          assert(processes.length === 2 && storageEvidence.pid === processes[0].pid, "storage generation PID mismatch");
        }
        preserveFailureAndSanitizeTemporaryPaths(predevSummary, workDir);
        assert(ownsDirectory(ownedWork), "work directory ownership changed");
        fs.rmSync(workDir, {recursive:true});
      }
    } catch (error) { artifactErrors.push(error.message); }
  }
  const workDirRemoved = Boolean(workDir && !fs.lstatSync(workDir,{throwIfNoEntry:false}));
  const after = ownsDirectory(ownedWork) ? scanArtifactTree(workDir) : {totalBytes:0,fileCount:0};
  const measurement = {
    schema: "media-server.v390-cleanup-measurement.v1",
    processes,
    exits, lifecycle,
    ports,
    artifacts: [{
      path: workDir,
      contained: workDirContained,
      existedBefore,
      bytesBefore: Number(before?.totalBytes || 0),
      existsAfter: workDir ? fs.existsSync(workDir) : false,
      bytesAfter: Number(after?.totalBytes || 0),
      removedBytes: Number(before?.totalBytes || 0) - Number(after?.totalBytes || 0),
    }],
  };
  const measurementErrors = [...artifactErrors, ...validateCleanupMeasurement(measurement)];
  const checks = [
    ...processes.map(item => ({
      check: `server-pid-${item.pid}-stopped`,
      status: item.aliveBefore === true && item.aliveAfter === false ? "PASS" : "FAIL",
      pid: item.pid,
      commandIdentity: item.commandIdentity,
      ownedPorts: item.ownedPorts,
      aliveBefore: item.aliveBefore,
      aliveAfter: item.aliveAfter,
    })),
    ...ports.map(item => ({
      check: `port-${item.port}-clean`,
      status: item.listenerPidsBefore.length > 0 && item.listenerPidsAfter.length === 0 && item.bindableAfter ? "PASS" : "FAIL",
      ...item,
    })),
    {
      check: "delegated-ports-clean-step",
      status: portsStep?.result === "pass" ? "PASS" : "FAIL",
      observed: portsStep?.result || "not-run-no-predev",
    },
    {
      check: "predev-temporary-workdir-removed",
      status: workDirContained && existedBefore && workDirRemoved && Number(after.totalBytes || 0) === 0 ? "PASS" : "FAIL",
      path: workDir,
      contained: workDirContained,
      existedBefore,
      bytesBefore: Number(before?.totalBytes || 0),
      existsAfter: workDir ? fs.existsSync(workDir) : false,
      bytesAfter: Number(after.totalBytes || 0),
      removedBytes: Number(before?.totalBytes || 0) - Number(after.totalBytes || 0),
    },
    ...measurementErrors.map(error => ({ check: `measurement-${error}`, status: "FAIL", observed: error })),
  ];
  const passed = checks.every(item => item.status === "PASS");
  return {
    status: passed ? "PASS" : "FAIL",
    verificationSource: "pid-port-artifact-before-after-observation",
    serverStopped: processes.length > 0 && processes.every(item => item.aliveBefore === true && item.aliveAfter === false),
    portsClean: ports.every(item => item.listenerPidsAfter.length === 0 && item.bindableAfter) && portsStep?.result === "pass",
    temporaryArtifactsRemoved: workDirRemoved,
    removedTemporaryArtifacts: workDir && workDirRemoved && existedBefore ? [workDir] : [],
    preservedArtifacts: delegatedFailure ? [delegatedFailure.logFile, delegatedFailure.stdoutFile, delegatedFailure.stderrFile].filter(Boolean) : [],
    measurement,
    measurementErrors,
    checks,
  };
}

// 파일명과 관측 필드를 생산자별로 제한한다. 원문·자유 문자열은 정리 후 남기지 않는다.
function measuredInput(root, relative) {
  const file = path.join(root, relative);
  assert(fs.realpathSync(file) === path.join(fs.realpathSync(root), relative), "foreign measurement input");
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    assert(stat.isFile() && stat.uid === process.getuid() && stat.nlink === 1 && stat.size <= 8 * 1024 * 1024,
      "unsafe or oversized measurement input");
    const raw = fs.readFileSync(fd);
    const after = fs.lstatSync(file);
    assert(after.dev === stat.dev && after.ino === stat.ino && after.ctimeMs === stat.ctimeMs &&
      raw.length === stat.size, "measurement input changed");
    return {text:raw.toString("utf8"), sha256:createHash("sha256").update(raw).digest("hex")};
  } finally {
    fs.closeSync(fd);
  }
}

function oneMeasurement(text, pattern) {
  const matches = text.matchAll(pattern);
  const first = matches.next().value;
  assert(first && matches.next().done, "missing or duplicate longrun measurement " + pattern.source);
  return first;
}

function count(value) {
  assert(Number.isSafeInteger(value) && value >= 0, "invalid longrun counter");
  return value;
}

// VA 생산자의 Python 사전 중 고정 이벤트 종류만 읽고 숫자 규칙 ID는 버린다.
function vaMeasurements(text) {
  const tracks = oneMeasurement(text, /^snapshot_track_count= (\d+) listed= (True|False)$/gm);
  const analysis = oneMeasurement(text, /^analyzed= (\d+) avgMs= ([0-9.eE+-]+)$/gm);
  const averageAnalysisMs = Number(analysis[2]);
  assert(Number.isFinite(averageAnalysisMs) && averageAnalysisMs >= 0, "invalid analysis time");
  const counts = oneMeasurement(text, /^event_counts= \{([^{}\r\n]+)\}$/gm)[1].split(", ");
  const events = {};
  for (const entry of counts) {
    const match = /^'(presence|enter|exit|line-crossing)': (\d+)$/.exec(entry);
    if (!match) {
      assert(/^'\d+': \d+$/.test(entry), "unknown VA counter");
      continue;
    }
    assert(!Object.hasOwn(events, match[1]), "duplicate VA counter");
    events[match[1]] = count(Number(match[2]));
  }
  assert(Object.keys(events).length === 4, "missing VA event counters");
  const policy = oneMeasurement(text,
    /^duration-tracking (none|lite|kalman-lite|bytetrack) (none|lite|kalman-lite|bytetrack) (off|assist) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)$/gm);
  const [decodedFrames, uniqueTracks, totalTracks, activeTracks, lostTracks, reacquiredTracks, appearanceProfiles] =
    policy.slice(4).map(value => count(Number(value)));
  const tracking = {requested:policy[1], effective:policy[2], reid:policy[3], decodedFrames, uniqueTracks,
    totalTracks, activeTracks, lostTracks, reacquiredTracks, appearanceProfiles};
  // 같은 표본 안에서 두 선의 방향별 합과 무통과 대조를 확인한다.
  const values = oneMeasurement(text, /^duration-directions (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+)$/gm)
    .slice(1).map(value => count(Number(value)));
  const split = i => ({any:values[i],forward:values[i+1],reverse:values[i+2]});
  const directions = {left:split(0),right:split(3),edge:values[6]};
  assert(directions.edge === 0 && decodedFrames > 0 &&
    [directions.left,directions.right].every(row => row.forward > 0 && row.reverse > 0 && row.any === row.forward+row.reverse) &&
    values.reduce((a,b) => a+b,0) === events["line-crossing"], "line direction totals differ");
  return {events, tracking, directions, trackCount:count(Number(tracks[1])), listed:tracks[2] === "True",
    analyzedPackets:count(Number(analysis[1])), averageAnalysisMs};
}

// Event POST의 기존 구조화 요약에서 전후 관측을 읽는다. 요청·주소·오류 원문은 복사하지 않는다.
function postMeasurements(root, name, text, sourceSha256) {
  const file = oneMeasurement(text, /^- summary: (.+)$/gm)[1];
  const dir = path.basename(path.dirname(file));
  assert(/^media_server_evtpost-\d+-\d+\.[A-Za-z0-9]+$/.test(dir) &&
    file === path.join(root, dir, "summary.json"), "foreign Event POST summary");
  const owner = measuredInput(root, path.join(dir, "case.txt"));
  assert(owner.text === name + "\n", "foreign Event POST case");
  const input = measuredInput(root, path.join(dir, "summary.json"));
  sourceSha256.case = owner.sha256;
  sourceSha256.summary = input.sha256;
  let summary;
  try { summary = JSON.parse(input.text); }
  catch { throw Error("invalid Event POST summary"); }
  const mode = name.split("-").at(-1);
  assert(summary?.kind === "event-post" && summary.mode === mode && summary.fail === 0,
    "Event POST summary differs");
  const fields = ["queueSize","maxQueueSize","enqueuedCount","sentCount","failedCount","droppedCount","suppressedCount"];
  const counters = status => Object.fromEntries(fields.map(key => [key,count(status?.[key])]));
  const observed = {
    deliveryDirectory:dir,before:counters(summary.statusBefore), after:counters(summary.statusAfter),
    receivedCount:count(summary.receivedCount), skip:count(summary.skip),
  };
  if (mode === "schema") {
    observed.schemaSha256 = oneMeasurement(text, /^frozen_schema_sha256= ([a-f0-9]{64})$/gm)[1];
  } else if (mode === "recovery") {
    observed.flakyReceived = count(Number(oneMeasurement(text, /^flaky_received= (\d+)$/gm)[1]));
  }
  return observed;
}

// 단계별 관측은 독립 판독 입력이다. 통합·마스킹 요약의 집계는 개별 기능 판정을 대신하지 않는다.
// 전용 생산자가 쓴 파일만 받아 stdout 지문과 묶는다. codec 로그의 세션 ID는 복사하지 않는다.
function integratedMeasurements(workDir, text, observed, sourceSha256) {
  const input = measuredInput(workDir, "duration-observations/observed.json");
  const expected = oneMeasurement(text, /^duration-observations-sha256=([0-9a-f]{64})$/gm)[1];
  assert(input.sha256 === expected, "duration observation digest differs");
  sourceSha256.duration = input.sha256;
  const {assetProbe, eventClip} = JSON.parse(input.text);
  assert(assetProbe?.loopbackPort === (fixtureMode ? 18000 : allocatedPorts.http) && assetProbe.samples?.length > 1 &&
    eventClip?.events?.length === 42 && eventClip.counts?.stored === 42, "incomplete duration observations");
  const assets = assetProbe.requests.filter(row => row.bodySha256);
  assert(assets.length >= 12 && assets.length % 2 === 0 && assetProbe.samples.length === assets.length+1 &&
    new Set(assets.map(row => row.route)).size === assets.length/2, "incomplete asset pairs");
  for (const [i,row] of assets.entries()) {
    const get = assets[i-i%2];
    assert(row.method === (i%2 ? "HEAD" : "GET") && row.route === get.route && row.status === 200 &&
      row.contentLength === get.contentLength && get.contentLength > 0 &&
      row.readBytes === (i%2 ? 0 : get.contentLength) && /^[a-f0-9]{64}$/.test(row.bodySha256),
      "invalid asset measurement");
  }
  const invalidRoutes = ["/webrtc/session","/whep/session","/whip/publish/session"];
  assert(assetProbe.rejected?.length === invalidRoutes.length, "missing invalid session controls");
  for (const [i,prefix] of invalidRoutes.entries()) {
    const {requests,errorSha256} = assetProbe.rejected[i];
    const first = requests[0];
    const message = i === 2 ? "unknown source session" : "unknown session";
    assert(first.method === "GET" && first.status === 404 && first.route.startsWith(prefix + "/") &&
      /^[0-9a-f]{40}\/ice$/.test(first.route.slice(prefix.length+1)) &&
      errorSha256 === createHash("sha256").update(message).digest("hex"), "invalid missing session response");
  }
  for (const sample of [...assetProbe.samples,...assetProbe.rejected.map(row=>row.after)]) for (const key of ["lab","ops","health","post","storage"]) {
    assert(sample[key] && Object.keys(sample[key]).length &&
      JSON.stringify(sample[key]) === JSON.stringify(assetProbe.samples[0][key]), "missing or changed asset counter");
  }
  // 요약을 재판독할 때 저장 실패와 대표 선택, 디코딩 및 사건별 상대 시각이 빠진 자료를 거부한다.
  const sha = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  assertClipSeries(eventClip);
  observed.assetProbe = assetProbe;
  observed.eventClip = eventClip;
  const steps = new Map();
  for (const [,name,logSha256] of text.matchAll(/^duration-step=([a-z0-9_-]+) ([0-9a-f]{64})$/gm)) {
    assert(!steps.has(name), "duplicate smoke step");
    steps.set(name, {name, logSha256});
  }
  assert(steps.size === observed.pass && observed.pass > 0 && observed.fail === 0, "smoke step count differs");
  for (const [,name,offers,skipped,routes] of text.matchAll(/^duration-codec=(codec-[a-z0-9_-]+) (\d+) (\d+) ([a-z0-9_=,/]*)$/gm)) {
    const step = steps.get(name);
    assert(step && !step.codec, "foreign or duplicate codec detail");
    step.codec = {signalingOffers:count(Number(offers)), skipped:count(Number(skipped)), rtsp:[]};
    for (const route of routes ? routes.split(",") : []) {
      const fields = /^(\/[a-z0-9/]+)=(h264|hevc|none)\/(aac|opus|pcm_mulaw|pcm_alaw|none)$/.exec(route);
      assert(fields, "invalid codec route");
      step.codec.rtsp.push({route:fields[1], video:fields[2], audio:fields[3]});
    }
  }
  // 신호 교환은 브라우저 재생과 구분한다. 동일 소유자의 반환과 삭제 후 조회를 독립 확인한다.
  const owners = new Set();
  for (const [,name,raw] of text.matchAll(/^duration-sessions=(codec-[a-z0-9_-]+) (.+)$/gm)) {
    const codec = steps.get(name)?.codec;
    assert(codec && !codec.sessions, "missing codec detail or duplicate sessions");
    const sessions = JSON.parse(raw);
    assert(Array.isArray(sessions) && sessions.length === codec.signalingOffers, "codec owner count differs");
    for (const row of sessions) assertOwnedSession(row,owners);
    codec.sessions = sessions;
  }
  observed.steps = [...steps.values()];
  assert(observed.steps.every(step => !step.name.startsWith("codec-") || step.codec?.sessions?.length), "missing codec detail");
  // test_all의 로컬 대상은 전부 있어야 한다. 일반 소비자 ID로 게시자의 소멸을 대신하지 않는다.
  const expectedCodecs = ["file_local_h264_aac","file_local_h265_aac","rtsp_local_h265_opus","rtsp_local_h264_pcmu",
    "rtsp_local_h264_pcma","webrtc_local_publish_h264_opus","http_local_h264_aac","http_local_h264_video_only"];
  assert(expectedCodecs.every(id => steps.get("codec-"+id)?.codec?.sessions?.length), "missing local codec step");
  for (const id of expectedCodecs) {
    const routes = steps.get("codec-"+id).codec.rtsp;
    assert(routes.length && routes.some(route=>route.video!=="none") &&
      new Set(routes.map(route=>route.route)).size===routes.length, "missing or duplicate local RTSP playback");
  }
  const [,publisherName,detail] = oneMeasurement(text,/^duration-publisher=(\S+) (.+)$/gm);
  const publisher = JSON.parse(detail);
  const {created,deleted} = publisher;
  assert(publisherName === "codec-webrtc_local_publish_h264_opus" && created?.status === 201 &&
    sha(created.ownerSha256) && !owners.has(created.ownerSha256) && sha(created.offerSha256) && sha(created.answerSha256) &&
    sha(created.sourceSha256) && created.sourceSha256 === publisher.readySourceSha256 &&
    deleted?.ownerSha256 === created.ownerSha256 && deleted.status === 200 && sha(deleted.bodySha256) &&
    publisher.absent === 404 && publisher.absentSha256 === createHash("sha256").update("unknown source session").digest("hex") &&
    publisher.registryStatus === 200 && sha(publisher.registrySha256), "invalid publisher retirement");
  steps.get(publisherName).codec.publisher = publisher;
}

function preserveMeasurements(steps, workDir, eventRoot) {
  const directory = path.join(outputDir, "measurements");
  let created = false;
  for (const step of steps) {
    assert(!Object.hasOwn(step, "measurements") && !Object.hasOwn(step, "measurementsSha256"),
      "unexpected pre-existing measurement");
    if (step.result !== "pass" ||
        !/^(integrated-smoke|event-post-queue|soak-[1-9]\d*-(va-events|event-post-schema|event-post-recovery|redaction))$/.test(step.name)) continue;
    const filename = step.name.replaceAll("-", "_") + ".stdout.log";
    assert(step.stdoutFile === path.join(workDir, filename), "foreign step stdout");
    const {text,sha256} = measuredInput(workDir, filename);
    const sourceSha256 = {stdout:sha256};
    let observed;
    if (step.name.endsWith("-va-events")) {
      observed = vaMeasurements(text);
      if (invocation && !fixtureMode) {
        const cycle = JSON.parse(oneMeasurement(text, /^duration-cycle (.+)$/gm)[1]);
        assert(cycle.invocation === invocation.id && step.name === "soak-" + cycle.iteration + "-va-events" &&
          cycle.port === allocatedPorts.http && cycle.rtsp?.httpPort === allocatedPorts.http &&
          cycle.rtsp.rtspPort === allocatedPorts.rtsp && cycle.rtsp.iteration === cycle.iteration, "foreign iteration measurement");
        assertClipSeries(cycle.encoding?.eventClip,true);
        for(const [id,feature] of Object.entries(cycle.screens.features)){
          assert(/^(?:VMS-[A-Z-]+|SRC-00[2-5])$/.test(id),"invalid duration feature id");
          const source=measuredInput(path.join(workDir,"screens-"+cycle.iteration),id+".json");
          assert(source.sha256===feature.rawSha256,"screen original differs");
          fs.mkdirSync(directory,{recursive:true,mode:0o700});
          fs.writeFileSync(path.join(directory,step.name+"-"+id+".json"),source.text,{flag:"wx",mode:0o600});
          created=true;
        }
        sourceSha256.cycle = createHash("sha256").update(JSON.stringify(cycle)).digest("hex");
        observed.cycle = cycle;
      }
    } else if (step.name.includes("event-post-")) {
      observed = postMeasurements(eventRoot, step.name, text, sourceSha256);
    } else {
      observed = {
        pass:count(Number(oneMeasurement(text, /^- 통과: (\d+)$/gm)[1])),
        fail:count(Number(oneMeasurement(text, /^- 실패: (\d+)$/gm)[1])),
        skip:count(Number(oneMeasurement(text, /^- 건너뜀: (\d+)$/gm)[1])),
      };
      if (step.name === "integrated-smoke") {
        integratedMeasurements(workDir, text, observed, sourceSha256);
      } else if (step.name.endsWith("-redaction")) {
        const overlay = oneMeasurement(text, /^duration-overlay ([0-9a-f]{64}) (\d+) (\d+) (\d+) (\d+)$/gm);
        sourceSha256.live = overlay[1];
        const [decodedFrames, analyzedPackets, detections, jpegBytes] = overlay.slice(2).map(value => count(Number(value)));
        observed.overlay = {decodedFrames, analyzedPackets, detections, jpegBytes};
        observed.liveSeconds = count(Number(oneMeasurement(text, /^\[pass\] live-va-redaction \((\d+)s\)$/gm)[1]));
      }
    }
    if (!created) {
      fs.mkdirSync(directory, {mode:0o700});
      created = true;
    }
    const record = {schema:"media-server.longrun-step-measurements.v1", invocationId:invocation?.id || null,
      fixture:fixtureMode, step:step.name, sourceSha256, observed};
    const data = JSON.stringify(record, null, 2) + "\n";
    step.measurements = path.join(directory, step.name + ".json");
    fs.writeFileSync(step.measurements, data, {flag:"wx", mode:0o600});
    step.measurementsSha256 = createHash("sha256").update(data).digest("hex");
  }
}

function preserveFailureAndSanitizeTemporaryPaths(predevSummary, workDir) {
  const failureDir = path.join(outputDir, "failure-artifacts");
  // 실패 원본과 idle 표본을 먼저 확보한 뒤 성공 관측을 읽는다.
  const steps = predevSummary.steps || [];
  const temporaryPaths = [];
  for (const step of steps) {
    for (const field of ["logFile", "stdoutFile", "stderrFile"]) {
      const sourcePath = String(step[field] || "");
      const idleLog = field === "logFile" && /^(?:soak-[1-9][0-9]*|main|queue)-runtime-idle$/.test(step.name);
      if (!sourcePath && !idleLog) continue;
      if (idleLog && ["pass", "fail"].includes(step.result)) {
        const expected = path.join(workDir, step.name.replace(/[^A-Za-z0-9_]/g, "_") + ".ndjson");
        if (sourcePath !== expected || !fs.lstatSync(sourcePath).isFile()) throw Error("idle sample log missing or unsafe");
        const directory = path.join(outputDir, "idle-samples");
        fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
        const target = path.join(directory, path.basename(expected));
        fs.copyFileSync(sourcePath, target, fs.constants.COPYFILE_EXCL);
        step[field] = target;
        if (delegatedFailure?.name === step.name) delegatedFailure[field] = target;
      } else if (step.result === "fail" && fs.existsSync(sourcePath)) {
        fs.mkdirSync(failureDir, { recursive: true });
        const targetPath = path.join(failureDir, `${String(step.name || "failure").replace(/[^a-zA-Z0-9_-]/g, "-")}-${field}-${path.basename(sourcePath)}`);
        assert(fs.realpathSync(sourcePath) === sourcePath && path.dirname(sourcePath) === workDir &&
          fs.lstatSync(sourcePath).isFile(), "failure evidence outside owned work directory");
        fs.copyFileSync(sourcePath, targetPath, fs.constants.COPYFILE_EXCL);
        step[field] = targetPath;
        if (delegatedFailure?.name === step.name) delegatedFailure[field] = targetPath;
      } else if (workDir && path.resolve(sourcePath).startsWith(`${path.resolve(workDir)}${path.sep}`)) {
        temporaryPaths.push({step, field});
      }
    }
  }
  preserveMeasurements(steps, workDir, outputDir);
  for (const {step, field} of temporaryPaths) {
    step[field] = "";
    step.temporaryArtifactCleanup = "removed-after-summary-capture";
  }
  predevSummary.temporaryWorkDirCleanup = {
    path: workDir,
    action: "remove-after-preserving-first-failure",
  };
  predevSummary.workDir = "";
  fs.writeFileSync(predevSummaryPath, `${JSON.stringify(predevSummary, null, 2)}\n`, "utf8");
}

function canListen(port) {
  return new Promise(resolve => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

function listListenerPids(port) {
  try {
    return execFileSync("lsof", ["-nP", `-tiTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" })
      .split(/\r?\n/)
      .filter(value => /^[0-9]+$/.test(value))
      .map(Number)
      .sort((a, b) => a - b);
  } catch (error) {
    if (error.status === 1 && !String(error.stderr || "").trim()) return [];
    throw Error("listener-observation-unavailable");
  }
}

function isAllowedPredevWorkDir(value) {
  if (!value) return false;
  const resolved = path.resolve(value);
  const allowedRoots = [path.resolve("/tmp"), path.resolve("/private/tmp")];
  const inside = allowedRoots.some(root => resolved.startsWith(`${root}${path.sep}`));
  return inside && path.basename(resolved).startsWith("media_server_predev-");
}

function runCommandPhase(phaseId, commandParts, phaseSummaryPath = "") {
  const logPath = path.join(outputDir, `${phaseId}.log`);
  return new Promise((resolve) => {
    const stdoutChunks = [];
    const stderrChunks = [];
    const logStream = fs.createWriteStream(logPath, { flags: "w" });
    let settled = false;

    const screenPipe=phaseId==="soak-case-loop" && invocation && !fixtureMode;
    const child = spawn(commandParts[0], commandParts.slice(1), {
      cwd: rootDir,
      env: longrunChildEnv(),
      stdio: screenPipe ? ["ignore","pipe","pipe","pipe"] : ["ignore","pipe","pipe"],
    });
    let screenWork=Promise.resolve();
    if(screenPipe){
      const pipe=child.stdio[3];
      let requested=0;
      const reader=createInterface({input:pipe});
      pipe.on("error",error=>stderrChunks.push("duration screen pipe: "+error.message));
      reader.on("line",line=>{
        screenWork=screenWork.then(async()=>{
          try{
            const fields=/^([1-9]\d*) ([1-9]\d*)$/.exec(line);
            assert(fields && ownsDirectory(ownedWork),"invalid duration screen request");
            const [iteration,pid]=fields.slice(1).map(Number);
            assert(iteration===++requested,"duration screen cycle is out of order");
            const ownerPorts=[ports.http,ports.rtsp];
            for(const port of ownerPorts)deepStrictEqual(listListenerPids(port),[pid]);
            const binary=fs.realpathSync(path.join(rootDir,"build-gst-onnx/media_server"));
            const primaryCommand=execFileSync("/bin/ps",["-p",String(pid),"-o","comm="],{encoding:"utf8"}).trim();
            assert(primaryCommand===binary,"primary duration binary differs");
            if(!durationScreens){
              const {openDurationScreens}=await import("../../test/vms/bundle_browser.mjs");
              durationScreens=await openDurationScreens(invocation.id,localIce.port,{http:"http://127.0.0.1:"+ports.http,rtsp:ports.rtsp},durationStunTrace);
            }
            const dir=path.join(ownedWork.directory,"screens-"+iteration);
            fs.mkdirSync(dir,{mode:0o700});
            const proof=await durationScreens.cycle(iteration,pid,dir);
            fs.writeFileSync(path.join(dir,"cycle.json"),JSON.stringify(proof),{flag:"wx",mode:0o600});
            pipe.write("ok "+iteration+"\n");
          }catch(error){
            const cause=error.screenFeature ? error : error.errors?.[0] ?? error;
            if(!durationScreens && cause.cleanup)durationScreenCleanup ??= cause.cleanup;
            const location=String(cause.stack ?? "").match(/(?:scripts\/internal|test\/vms)\/[a-z0-9_]+\.mjs:\d+:\d+/)?.[0];
            firstScreenFailure ??= {iteration:requested,phase:cause.screenPhase ?? (durationScreens?"cycle":"setup"),
              feature:cause.screenFeature ?? null,location:location ?? null,child:cause.screenChild ?? null,
              reasonSha256:createHash("sha256").update(String(cause.message ?? cause)).digest("hex"),
              serverExit:cause.cleanup?.serverExit ?? null,cleanup:cause.cleanup?.status ?? null,
              temporaryArtifactsRemoved:cause.cleanup?.temporaryArtifactsRemoved ?? null};
            const message="duration screen failure: "+JSON.stringify(firstScreenFailure)+"\n";
            stderrChunks.push(message);logStream.write(message);
            pipe.write("failed\n");
          }
        });
      });
    }

    const collect = (chunk, stream, chunks) => {
      const text = String(chunk);
      chunks.push(text);
      logStream.write(text);
      stream.write(text);
    };

    child.stdout.on("data", chunk => collect(chunk, process.stdout, stdoutChunks));
    child.stderr.on("data", chunk => collect(chunk, process.stderr, stderrChunks));
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      const message = `${error instanceof Error ? error.message : String(error)}\n`;
      stderrChunks.push(message);
      logStream.write(message);
      finishCommandPhase(phaseId, commandParts, logPath, stdoutChunks.join(""), stderrChunks.join(""), 1, phaseSummaryPath);
      logStream.end(resolve);
    });
    child.on("close", async (code,signal) => {
      await screenWork;
      if(screenPipe)delegatedExit={exitCode:code,signal};
      if (settled) return;
      settled = true;
      const phaseExitCode = (screenPipe && firstScreenFailure && code === 0) ? 1 : (Number.isInteger(code) ? code : 1);
      finishCommandPhase(phaseId, commandParts, logPath, stdoutChunks.join(""), stderrChunks.join(""), phaseExitCode, phaseSummaryPath);
      logStream.end(resolve);
    });
  });
}

function finishCommandPhase(phaseId, commandParts, logPath, stdout, stderr, phaseExitCode, phaseSummaryPath = "") {
  const delegated = readDelegatedFailure(phaseSummaryPath);
  const command = commandParts.join(" ");
  if (phaseExitCode === 0) {
    phases.push(makePhase({
      id: phaseId,
      status: "PASS",
      command,
      exitCode: 0,
      logPath,
      summaryPath: phaseSummaryPath,
      tail: tailLines(`${stdout}\n${stderr}`),
      context: `phase=${phaseId}; result=PASS`,
      stdoutTail: tailLines(stdout),
      stderrTail: tailLines(stderr),
      reproductionCommand: command,
    }));
    return;
  }
  if (delegated) delegatedFailure = delegated;
  failedPhase = phaseId;
  failedCase = delegated?.name || phaseId;
  exitCode = phaseExitCode;
  const tail = tailLines(`${stdout}\n${stderr}`);
  if (delegated) {
    tail.push(`delegated predev first failure: ${delegated.name}`);
    tail.push(`delegated predev log: ${delegated.logFile}`);
  }
  const context = delegated?.context || [
    `phase=${phaseId}`,
    `case=${failedCase}`,
    `httpPort=${Number(process.env.MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT || 8081)}`,
    `rtspPort=${Number(process.env.MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT || 8555)}`,
    `outputDir=${outputDir}`,
  ].join("; ");
  const stderrTail = delegated?.stderrTail?.length > 0 ? delegated.stderrTail : tailLines(stderr);
  const reproductionCommandValue = options.userLauncher
    ? reproductionCommand()
    : (delegated?.reproductionCommand || command);
  failure = makeFailure({
    phase: phaseId,
    caseName: failedCase,
    context,
    stderrTail,
    reproductionCommand: reproductionCommandValue,
    command,
    failureExitCode: exitCode,
    logPath,
    phaseSummaryPath,
  });
  printFirstFailure(failure);
  phases.push(makePhase({
    id: phaseId,
    status: "FAIL",
    command,
    exitCode,
    logPath,
    summaryPath: phaseSummaryPath,
    tail,
    context,
    stdoutTail: tailLines(stdout),
    stderrTail,
    reproductionCommand: reproductionCommandValue,
  }));
}

function passPhase(id, command, lines) {
  return makePhase({
    id,
    status: "PASS",
    command,
    exitCode: 0,
    logPath: writePhaseLog(id, lines),
    summaryPath: "",
    tail: lines.slice(-5),
    context: `phase=${id}; result=PASS`,
    stdoutTail: lines.slice(-5),
    stderrTail: [],
    reproductionCommand: command,
  });
}

function makePhase({
  id,
  status,
  command,
  exitCode: phaseExitCode,
  logPath,
  summaryPath: phaseSummaryPath,
  tail,
  context = "",
  stdoutTail = [],
  stderrTail = [],
  reproductionCommand = "",
}) {
  return {
    id,
    status,
    command,
    exitCode: phaseExitCode,
    logPath,
    summaryPath: phaseSummaryPath,
    tail,
    context,
    stdoutTail,
    stderrTail,
    reproductionCommand,
  };
}

function writePhaseLog(phaseId, lines) {
  const logPath = path.join(outputDir, `${phaseId}.log`);
  fs.writeFileSync(logPath, `${lines.join("\n")}\n`, "utf8");
  return logPath;
}

function writeReport(filePath, payload) {
  const lines = [
    "# v3.9.0 Server Longrun Runner Report",
    "",
    `schema: ${payload.schema}`,
    `result: ${payload.result}`,
    `durationMinutes: ${payload.durationMinutes}`,
    `durationClockSource: ${payload.durationEvidence?.clockSource || ""}`,
    `durationStartedMonotonicNs: ${payload.durationEvidence?.runnerStartedMonotonicNs || ""}`,
    `durationEndedMonotonicNs: ${payload.durationEvidence?.runnerEndedMonotonicNs || ""}`,
    `durationElapsedSeconds: ${payload.durationEvidence?.runnerElapsedSeconds ?? ""}`,
    `durationEligible: ${payload.durationEvidence?.eligibleRealDuration === true}`,
    `iterationLedgerValid: ${payload.iterationEvidence?.valid === true}`,
    `iterationCount: ${payload.iterationEvidence?.ledger?.observedIterations ?? 0}`,
    `stopOnFirstFail: ${payload.stopOnFirstFail}`,
    `failedPhase: ${payload.failedPhase || "(none)"}`,
    `failedCase: ${payload.failedCase || "(none)"}`,
    `delegatedFailure: ${payload.delegatedFailure?.name || "(none)"}`,
    `delegatedFirstFailContractSatisfied: ${payload.delegatedFirstFailContractSatisfied}`,
    `delegatedPhaseLedgerSchema: ${payload.delegatedPhaseLedger?.schema || "(not-applicable)"}`,
    `delegatedPhaseLedgerValid: ${payload.delegatedPhaseLedger?.valid ?? "(not-applicable)"}`,
    `delegatedPhaseLedgerCount: ${payload.delegatedPhaseLedger ? `${payload.delegatedPhaseLedger.observedCount}/${payload.delegatedPhaseLedger.expectedCount}` : "(not-applicable)"}`,
    `delegatedPhaseLedgerDuplicates: ${reportValue(payload.delegatedPhaseLedger?.duplicateCaseIds?.join(","))}`,
    `delegatedPhaseLedgerErrors: ${reportValue(payload.delegatedPhaseLedger?.errors?.join(" | "))}`,
    `failureContext: ${reportValue(payload.failure?.context)}`,
    `stderrTail: ${reportValue(payload.failure?.stderrTail?.join(" | "))}`,
    `reproductionCommand: ${reportValue(payload.failure?.reproductionCommand)}`,
    `realDurationEvidence: ${payload.realDurationEvidence}`,
    `longrunEvidenceStatus: ${payload.longrunEvidenceStatus}`,
    `cleanupVerificationSource: ${payload.cleanup?.verificationSource || ""}`,
    `cleanupArtifactBytes: ${payload.cleanup?.measurement?.artifacts?.map(item => `${item.path}:${item.bytesBefore}->${item.bytesAfter}`).join(" | ") || ""}`,
    "",
    "| phase | status | command | log |",
    "| --- | --- | --- | --- |",
    ...payload.phases.map(phase => `| ${phase.id} | ${phase.status} | ${escapeCell(phase.command)} | ${escapeCell(phase.logPath)} |`),
    "",
    "| delegated parent phase | valid | observed/expected | observed case IDs | errors |",
    "| --- | --- | ---: | --- | --- |",
    ...((payload.delegatedPhaseLedger?.phases || []).map(phase =>
      `| ${phase.parentPhase} | ${phase.valid} | ${phase.observedCount}/${phase.expectedCount} | ${escapeCell(phase.observedCaseIds.join(","))} | ${escapeCell(phase.errors.join(" | "))} |`)),
  ];
  fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function writeJson(filePath, payload) {
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function parsePositiveInt(value, label) {
  assert(value !== undefined && /^[0-9]+$/.test(value), `${label} must be a positive integer`);
  const parsed = Number(value);
  assert(parsed > 0, `${label} must be greater than zero`);
  if (label === "--duration-minutes") {
    assert([30, 120].includes(parsed), `${label} must be 30 or 120`);
  }
  return parsed;
}

function tailLines(text) {
  return text.split(/\r?\n/).filter(Boolean).slice(-8);
}

function escapeCell(value) {
  return String(value).replace(/\|/g, "\\|");
}

function longrunEvidenceStatus(isFixture, runResult) {
  if (isFixture) return "fixture-only-not-real-duration";
  if (runResult === "PASS") return "real-duration-evidence";
  return "real-duration-failed-no-pass-evidence";
}

function readDelegatedFailure(summaryFilePath) {
  if (!summaryFilePath || !fs.existsSync(summaryFilePath)) return null;
  try {
    const summary = JSON.parse(fs.readFileSync(summaryFilePath, "utf8"));
    const steps = Array.isArray(summary.steps) ? summary.steps : [];
    const failedIndex = steps.findIndex(step => step?.result === "fail");
    const failedStep = failedIndex >= 0 ? steps[failedIndex] : null;
    if (!failedStep?.name) return null;
    const mandatoryAfterFailure = new Set(["owned-server-stop", "ports-clean", "summary-report", "summary-report-refresh"]);
    const laterSteps = steps.slice(failedIndex + 1);
    const laterNotRunCases = laterSteps
      .filter(step => step?.result === "not-run")
      .map(step => String(step.name || ""))
      .filter(Boolean);
    const executedAfterFailure = laterSteps
      .filter(step => !["not-run"].includes(String(step?.result || "")) && !mandatoryAfterFailure.has(String(step?.name || "")))
      .map(step => String(step.name || ""))
      .filter(Boolean);
    const hasSeparatedStderrField = Object.prototype.hasOwnProperty.call(failedStep, "stderrFile");
    const stderrTail = Array.isArray(failedStep.stderrTail) && failedStep.stderrTail.length > 0
      ? failedStep.stderrTail.map(line => String(line))
      : readTailFromFile(hasSeparatedStderrField ? failedStep.stderrFile : failedStep.logFile);
    return {
      name: String(failedStep.name),
      command: String(failedStep.command || ""),
      logFile: String(failedStep.logFile || ""),
      stdoutFile: String(failedStep.stdoutFile || ""),
      stderrFile: String(failedStep.stderrFile || ""),
      stderrTail,
      context: String(failedStep.context || `predev case ${failedStep.name} failed`),
      reproductionCommand: String(failedStep.reproductionCommand || failedStep.command || ""),
      durationSec: Number(failedStep.durationSec || 0),
      summaryPath: path.resolve(rootDir, summaryFilePath),
      laterNotRunCases,
      executedAfterFailure,
      firstFailContractSatisfied: executedAfterFailure.length === 0,
    };
  } catch {
    return null;
  }
}

function makeFailure({ phase, caseName, context, stderrTail, reproductionCommand, command, failureExitCode, logPath, phaseSummaryPath }) {
  return {
    phase,
    case: caseName,
    context,
    stderrTail,
    reproductionCommand,
    command,
    exitCode: failureExitCode,
    logPath,
    summaryPath: phaseSummaryPath,
  };
}

function printFirstFailure(details) {
  console.log(`[first-fail] phase: ${details.phase}`);
  console.log(`[first-fail] case: ${details.case}`);
  console.log(`[first-fail] context: ${details.context}`);
  if (details.stderrTail.length === 0) {
    console.log("[first-fail] stderr: (empty)");
  } else {
    for (const line of details.stderrTail) console.log(`[first-fail] stderr: ${line}`);
  }
  console.log(`[first-fail] reproduce: ${details.reproductionCommand}`);
}

function readTailFromFile(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return [];
  try {
    return tailLines(fs.readFileSync(filePath, "utf8"));
  } catch {
    return [];
  }
}

function reportValue(value) {
  return value ? String(value).replace(/\r?\n/g, " | ") : "(none)";
}

function reproductionCommand() {
  if (options.userLauncher === "test_server_30min") return "./test_server_30min.sh";
  if (options.userLauncher === "test_server_120min") return "./test_server_120min.sh";
  return `./server.sh verify-v390-server-longrun --duration-minutes ${options.durationMinutes} --output-dir ${outputDir}`;
}

function buildAuthorizationEvidence() {
  if (options.durationMinutes !== 120) {
    return {
      status: "not-required",
      source: options.userLauncher ? "direct-user-entrypoint-30" : "canonical-parent-runner",
      userLauncher: options.userLauncher ? reproductionCommand() : "",
    };
  }
  if (options.approvedDigest) return delegatedAuthority(rootDir, process.env.MEDIA_SERVER_VALIDATION_SCOPE, options.approvedDigest);
  if (options.approvedCommit) {
    assert(options.approvedCommit === execFileSync("git", ["rev-parse", "HEAD"], {cwd:rootDir, encoding:"utf8"}).trim(),
      "approved 120-minute commit differs");
    return {status:"approved", source:"explicit-120-minute-commit", candidate:options.approvedCommit};
  }
  if (options.userLauncher === "test_server_120min") {
    return {status:"approved", source:"direct-user-entrypoint-120", userLauncher:"./test_server_120min.sh",
      candidate:execFileSync("git",["rev-parse","HEAD"],{cwd:rootDir,encoding:"utf8"}).trim(),
      approvalBoundary:fixtureMode ? "offline-contract" : "reserved-120-minute-approval"};
  }
  assert(fixtureMode, "explicit 120-minute authorization required before runtime");
  return {status:"fixture-only", source:"offline-contract"};

}

function dispatchIdentity() {
  const env = longrunChildEnv();
  const settings = ["MEDIA_SERVER_SKIP_LOCAL_ENV","MEDIA_SERVER_LONGRUN_DETAIL","MEDIA_SERVER_GST_PLUGIN_PROFILE",
    "MEDIA_SERVER_ONNXRUNTIME_ROOT","MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT","MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT",
    "MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH","MEDIA_SERVER_LONGRUN_STORAGE_ROOT",
    "MEDIA_SERVER_WEBRTC_STUN_SERVER","MEDIA_SERVER_LONGRUN_ICE_PORT",
    "PKG_CONFIG_PATH","PATH"].map(key => [key,env[key] || ""]);
  settings.push(["predevSha256", createHash("sha256").update(fs.readFileSync(path.join(scriptDir, "verify_predev_stability.sh"))).digest("hex")]);
  return longrunDispatch(rootDir,activeInvocation(rootDir,outputDir),authorization,commandLine,ports,settings);
}

function longrunChildEnv() {
  const env = { ...process.env };
  delete env.MallocStackLogging;
  delete env.MallocStackLoggingDirectory;
  // Event POST 자식의 요약과 case.txt는 이 실행의 전용 출력 아래에 둔다.
  delete env.MEDIA_SERVER_VERIFY_EVENT_POST_SUMMARY_FILE;
  env.MEDIA_SERVER_VERIFY_EVENT_POST_EVIDENCE_ROOT = outputDir;
  delete env.SSH_AUTH_SOCK;
  delete env.MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD;
  delete env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  return {
    ...env,
    // 재시작 간 상태는 같은 감독 실행 안에서만 공유한다. 개발자의 기본 레지스트리와 감사를 건드리지 않는다.
    ...(localIce ? {MEDIA_SERVER_WEBRTC_STUN_SERVER:"stun://127.0.0.1:"+localIce.port,
      MEDIA_SERVER_WEBRTC_TURN_SERVER:"", MEDIA_SERVER_LONGRUN_ICE_PORT:String(localIce.port)} : {}),
    ...(ownedWork ? {
      MEDIA_SERVER_PREDEV_OWNED_WORK:ownedWork.directory,
      MEDIA_SERVER_LONGRUN_INVOCATION:invocation?.id || "",
      MEDIA_SERVER_PREDEV_WORK_ID:`${ownedWork.dev}:${ownedWork.ino}`,
      MEDIA_SERVER_SOURCE_REGISTRY:path.join(ownedWork.directory,"sources.json"),
      MEDIA_SERVER_PUBLISHED_VIEWS:path.join(ownedWork.directory,"views.json"),
      MEDIA_SERVER_ANALYSIS_REGISTRY:path.join(ownedWork.directory,"analysis.json"),
      MEDIA_SERVER_AUTH_USERS_FILE:path.join(ownedWork.directory,"users.json"),
      // recovery는 /tmp 아래의 감독 실행 소유 파일만 사용한다. macOS의 실제 경로도 대조한다.
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH:path.join("/tmp",path.basename(ownedWork.directory),"events.jsonl"),
      MEDIA_SERVER_LONGRUN_STORAGE_ROOT:path.join(outputDir,"storage"),
      MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR:path.join(ownedWork.directory,"snapshots"),
      MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR:path.join(ownedWork.directory,"clips"),
    } : {}),
    MEDIA_SERVER_SKIP_LOCAL_ENV: "1",
    MEDIA_SERVER_LONGRUN_DETAIL: "1",
    MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT: String(allocatedPorts.http),
    MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT: String(allocatedPorts.rtsp),
  };
}

async function allocatePortPair() {
  const http = await allocateEphemeralPort(new Set());
  const rtsp = await allocateEphemeralPort(new Set([http]));
  return { http, rtsp };
}

function allocateEphemeralPort(excluded) {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? Number(address.port) : 0;
      probe.close(error => {
        if (error) reject(error);
        else if (!Number.isInteger(port) || port <= 0 || excluded.has(port)) reject(new Error("failed to allocate distinct loopback port"));
        else resolve(port);
      });
    });
  });
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}
