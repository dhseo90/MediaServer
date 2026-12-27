#!/usr/bin/env node
// 파일 용도: Policy v4 UI fulltest 대체 evidence 자격과 현재 v3.9 부분 evidence 경계를 분리 판정한다.

import {currentRegistry,currentReadiness,reviewedRunDelta,retainedCampaign} from './current_feature_registry.mjs';
import assert from 'node:assert/strict';
import {activeInvocation,invocationRoot} from './official_run_binding.mjs';
import {collectedQualification,canonicalParentStableJson,validateCanonicalParentAcceptanceSummary,
  validateCanonicalCollectionBindings,validateCanonicalFinalIntegrityBindings} from './v390_ui_native_exact_cases_lib.mjs';
import {evaluateV390FullSuiteEligibility} from './v390_full_suite_eligibility_lib.mjs';
import {validateCleanupMeasurement} from './v390_longrun_evidence_measurement_lib.mjs';
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import { collectSourceProvenanceWithAllowedArtifacts } from "./evidence_integrity_lib.mjs";
import { evaluateEvidence, measuredPrimaryAction, sha256File, sha256Text, validatePolicy } from "./ui_fulltest_evidence_policy_v4_lib.mjs";
import { censusQualificationReasons } from "./v390_ui_policy_v4_reason_census.mjs";
import { validateUiPolicyDocumentation } from "./documentation_contract_lib.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Policy v4 UI fulltest evidence qualification

Usage:
  ./server.sh verify-ui-fulltest-evidence-policy-v4 [options]

Options:
  --policy <path>           Policy fixture. Default test/fixtures/ui_fulltest_evidence_policy_v4.json.
  --summary <path>          UI evidence summary. Default current v3.9 not-run state.
  --coverage-policy <path>  Current coverage policy used for partial-evidence counts.
  --output-dir <path>       Optional directory for evaluation.json and report.md.
  --require-eligible        Exit non-zero unless the supplied summary qualifies as full UI PASS.
  --require-current-areas   With --review-ui, require all registered areas on the acceptance candidate.
  --acceptance-candidate <sha>  Select the inspected release candidate independently of the original UI run.
  --review-ui <id>          Recheck a closed official UI collection against published independent decisions.
                            Requires a fresh --output-dir. Leaves the collection unchanged.
  -h, --help                Show help.

The default command validates Policy v4 and deliberately reports the current not-run state
as ineligible. Policy validation PASS is separate from UI fulltest PASS.
`);
}

assertKnownOptions(rawArgs, ["policy", "summary", "coverage-policy", "output-dir", "require-eligible", "collect-ui", "review-ui", "acceptance-candidate", "require-current-areas", "h", "help"]);

const options = parseArgs(rawArgs);
const allAreas = rawArgs.includes("--require-current-areas");
assert(!options.acceptance || options.review,"acceptance candidate requires a closed collection");
assert(!allAreas || (options.review && options.requireEligible),
  "--require-current-areas requires --review-ui and --require-eligible");
const policyPath = resolveRoot(options.policy);
const closed = rawArgs.includes("--review-ui") ? readClosedCollection(options.review) : null;
const summaryPath = closed?.policySummaryPath ?? resolveRoot(options.summary);
const coveragePolicyPath = resolveRoot(options.coveragePolicy);
const collecting = rawArgs.includes("--collect-ui");
if (collecting) {
  const owner = activeInvocation(rootDir,process.env.MEDIA_SERVER_OFFICIAL_OUTPUT);
  assert(owner.purpose === "collect-ui" && !options.requireEligible && options.outputDir &&
    !rawArgs.includes("--policy") && !rawArgs.includes("--coverage-policy"), "official UI collection required");
  assert(fs.realpathSync(summaryPath).startsWith(owner.root+path.sep) &&
    resolveRoot(options.outputDir).startsWith(owner.root+path.sep), "foreign UI collection");
}
const policy = readJson(policyPath);
const summary = readJson(summaryPath);
// 일반 --summary로 감독 종료 전 수집 자료를 승격할 수 없다. 복사한 요약도 원본 산출물 위치를 확인한다.
if (!collecting && !closed && summary.sourceBinding?.artifactRoot) {
  const invocations=resolveRoot(".media_server.test/v"+readText("VERSION").trim()+"/ui-acceptance-current/invocations");
  for (const file of [summaryPath,resolveRoot(summary.sourceBinding.artifactRoot)]) {
    if (!fs.existsSync(file)) continue;
    const relative=path.relative(invocations,fs.realpathSync(file));
    if (relative.startsWith("..")) continue;
    const identity=readJson(path.join(invocations,relative.split(path.sep)[0],"identity.json"));
    assert(identity.purpose!=="collect-ui","collection requires --review-ui after independent review");
  }
}
const coveragePolicy = readJson(coveragePolicyPath);
const policyErrors = [...validatePolicy(policy), ...validatePolicyDocuments()];
const allowedArtifactRoot = summary.sourceBinding?.allowedArtifactRoot
  ? resolveRoot(summary.sourceBinding.allowedArtifactRoot)
  : null;
const allowedSourceProvenance = allowedArtifactRoot
  ? collectSourceProvenanceWithAllowedArtifacts(rootDir, allowedArtifactRoot)
  : null;
const currentSource = {
  version: readText("VERSION").trim(),
  gitCommit: closed?.binding.commit ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: rootDir, encoding: "utf8" }).trim(),
  gitBranch: execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"],
    { cwd: rootDir, encoding: "utf8" }).trim(),
  worktreePatchSha256: allowedSourceProvenance?.sourcePatchSha256 ||
    sha256Text(execFileSync("git", ["diff", "--binary", "HEAD"], { cwd: rootDir, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 })),
};
const evaluation = evaluateEvidence(policy, summary, { rootDir, verifyArtifacts: true, currentSource });
const currentCounts = coveragePolicy.expectedReadiness || {};
const currentCoverageContractValid =
  coveragePolicy.schema === "media-server.v390-ui-automation-coverage-policy.v4" &&
  currentCounts.exactUiTestIds === 424 &&
  currentCounts.nativeExecutablePositive === 423 &&
  currentCounts.negativeRouteExecutable === 1 &&
  currentCounts.unsupported === 0 &&
  coveragePolicy.defaultExecutionState?.pass === 0 &&
  coveragePolicy.defaultExecutionState?.notRun === 424 &&
  typeof coveragePolicy.boundaries?.exactNativeWorkflowReadinessComplete === "boolean" &&
  coveragePolicy.boundaries?.actualAutomationExecutionComplete === false &&
  coveragePolicy.boundaries?.manualUiFulltestEvidence === false &&
  coveragePolicy.boundaries?.historicalConsumerPolicy === "deny-current-evidence";
const currentWorkflowReady = currentCoverageContractValid &&
  coveragePolicy.boundaries.exactNativeWorkflowReadinessComplete === true;

const historicalSource = isHistoricalSource(summaryPath, coveragePolicy);
const currentActualSource = summary.schema === "media-server.ui-automation-evidence.v4" &&
  summary.contractFixture !== true && summary.fixture === false &&
  summary.sourceBinding?.currentSourceVerified !== true &&
  summary.sourceBinding?.sourceFingerprintOnly === true &&
  summary.sourceBinding?.version === currentSource.version &&
  summary.sourceBinding?.gitCommit === currentSource.gitCommit &&
  summary.sourceBinding?.worktreePatchSha256 === currentSource.worktreePatchSha256;
const currentNotRunSource = summary.schema === "media-server.v390-ui-current-evidence-state.v2" &&
  summary.sourceKind === "current-not-run-state" && summary.status === "not-run";
const actualBrowserEvidence = summary.schema === "media-server.ui-automation-evidence.v4" &&
  summary.contractFixture !== true && summary.fixture === false;
const exactCoverage = {};
if (actualBrowserEvidence) {
  for (const field of ["targetCount", "pass", "fail", "notRun", "unsupported",
    "unapprovedExclusions", "manualIntervention"]) {
    const value = summary.coverage?.[field];
    if (!Number.isSafeInteger(value) || value < 0) {
      evaluation.reasons.push(`verifier-coverage-${field}-must-be-safe-integer`);
      exactCoverage[field] = null;
    } else {
      exactCoverage[field] = value;
    }
  }
}
if (!collecting && !closed && evaluation.uiFulltestPass) {
  const reasons = currentReadiness(rootDir,currentRegistry(rootDir),{uiOnly:true});
  if (reasons.length) {
    evaluation.reasons.push(...reasons);
    evaluation.uiFulltestPass = false;
    evaluation.evidenceEligibility = 'ineligible';
  }
}
if (currentNotRunSource) {
  evaluation.reasons = evaluation.reasons.filter(reason =>
    !reason.startsWith("legacy-or-unsupported-schema:media-server.v390-ui-current-evidence-state."));
  evaluation.reasons.push("current-exact-424-execution-not-run");
}
if (historicalSource) evaluation.reasons.push("audit-only-historical-source-denied");
if (summary.schema === "media-server.ui-automation-evidence.v4" && !currentActualSource) {
  evaluation.reasons.push("actual-evidence-current-source-binding-missing");
}
evaluation.reasons = [...new Set(evaluation.reasons)].sort();
if (historicalSource || (summary.schema === "media-server.ui-automation-evidence.v4" && !currentActualSource)) {
  evaluation.uiFulltestPass = false;
  evaluation.evidenceEligibility = "ineligible";
}

if (!currentCoverageContractValid) {
  evaluation.reasons.push("current-v390-coverage-boundary-drift");
  evaluation.reasons.sort();
}
if (!currentWorkflowReady) {
  evaluation.reasons.push("review4-exact-workflow-readiness-incomplete");
  evaluation.reasons = [...new Set(evaluation.reasons)].sort();
  evaluation.uiFulltestPass = false;
  evaluation.evidenceEligibility = "ineligible";
}

evaluation.reasons = [...new Set(evaluation.reasons)].sort();
if (evaluation.reasons.length > 0) {
  evaluation.uiFulltestPass = false;
  evaluation.evidenceEligibility = "ineligible";
}

// 수집은 실제 424건을 모두 판독한다. 종료 후 증거와 독립 검토가 있어야 최종 자격을 부여한다.
const exactComplete = currentActualSource && policyErrors.length === 0 && currentWorkflowReady &&
  evaluation.uiFulltestPass === true && evaluation.evidenceEligibility === "eligible" &&
  evaluation.qualifiedCaseCount === 424 && evaluation.reasons.length === 0;
if (!evaluation.uiFulltestPass) evaluation.uiFulltestResult = "FAIL";
if (collecting) Object.assign(evaluation,collectedQualification(evaluation));
const reasonCensus = currentActualSource && !collecting
  ? censusQualificationReasons(evaluation.reasons)
  : null;

const result = {
  schema: collecting ? "media-server.ui-exact-collection.v1" : "media-server.ui-fulltest-evidence-policy-evaluation.v4",
  ...(collecting ? {exactComplete} : {}),
  policySchema: policy.schema,
  policyVersion: policy.policyVersion,
  policyValidationResult: policyErrors.length === 0 ? "PASS" : "FAIL",
  policyErrors,
  sourceSummary: path.relative(rootDir, summaryPath),
  sourceSummarySha256: sha256File(summaryPath),
  sourceEvidenceSchema: summary.schema || "",
  currentEvidenceStatus: !currentCoverageContractValid
    ? "coverage-boundary-drift"
    : (historicalSource
      ? "audit-only-historical-denied"
      : (!currentWorkflowReady
        ? "workflow-readiness-review-required"
      : (currentActualSource
        ? "actual-current-source-evidence"
        : (currentNotRunSource ? "not-run-current-source" : "non-current-or-contract-evidence")))),
  currentCoverage: {
    exactUiTestIds: currentCounts.exactUiTestIds ?? null,
    nativeExecutablePositive: currentCounts.nativeExecutablePositive ?? null,
    negativeRouteExecutable: currentCounts.negativeRouteExecutable ?? null,
    unsupported: currentCounts.unsupported ?? null,
    executedPass: actualBrowserEvidence
      ? exactCoverage.pass
      : coveragePolicy.defaultExecutionState?.pass,
    notRun: actualBrowserEvidence
      ? exactCoverage.notRun
      : coveragePolicy.defaultExecutionState?.notRun,
  },
  qualification: evaluation,
  reasonCensus,
  suiteClosure: {
    actualBrowserExecution: summary.schema === "media-server.ui-automation-evidence.v4" &&
      summary.contractFixture !== true && summary.fixture === false,
    requestedExactCases: actualBrowserEvidence ? exactCoverage.targetCount : null,
    pass: Number.isSafeInteger(evaluation.qualifiedCaseCount) ? evaluation.qualifiedCaseCount : null,
    fail: actualBrowserEvidence ? exactCoverage.fail : null,
    notRun: actualBrowserEvidence ? exactCoverage.notRun : null,
    unsupported: actualBrowserEvidence ? exactCoverage.unsupported : null,
    unapprovedExclusions: actualBrowserEvidence ? exactCoverage.unapprovedExclusions : null,
    manualIntervention: actualBrowserEvidence ? exactCoverage.manualIntervention : null,
  },
  uiFulltestPass: evaluation.uiFulltestPass === true,
  boundary: "policy-verifier-pass-is-not-ui-fulltest-pass",
};

if (closed) {
  assert(exactComplete, "closed UI collection no longer qualifies for exact coverage");
  const input = {...closed.checks,policyRawSummary:summary,independentPolicyEvaluation:evaluation};
  for (const check of [validateCanonicalCollectionBindings(input),
    validateCanonicalFinalIntegrityBindings({...input,policyEvaluation:result})]) {
    assert(check.pass,check.reasons.join(", "));
  }
  const final = evaluateV390FullSuiteEligibility({executionPassed:true,executionMode:"actual-ui-only",
    policyEvaluation:result,canonicalCaseIds:input.canonicalCaseIds,collection:closed.binding});
  const {children,...provenance}=closed.binding;
  result.review = {...provenance,final,checkpointEligible:false};
  // UI 판정과 나머지 영역의 결손을 구분한다. 이 결과로 발행을 승인하지 않는다.
  if (allAreas) {
    const features = currentRegistry(rootDir);
    const reasons = currentReadiness(rootDir,features,{collection:closed.binding,requireCampaign:true});
    const passed = final.uiFulltestPass && final.finalEvidenceEligible && !reasons.length;
    const areas=features.reduce((n,f)=>n+f.definition.areas.length,0);
    result.review.currentAreas = {passed,features:features.length,areas,conditions:areas*3,reasons};
    // 실행 뒤에 게시된 원문과 포인터는 실행 입력이 아니다. 확인한 원격 HEAD를 CI 대상으로 고정한다.
    const {acceptance,reviewed,reviewTree}=closed.binding;
    if(passed && reviewedRunDelta(rootDir,acceptance.commit,reviewed,features).size===0){
      result.review.checkpoint={commit:reviewed,tree:reviewTree};
      result.review.checkpointEligible=true;
    }
    if (!passed) process.exitCode = 1;
  }
  if (!final.uiFulltestPass || !final.finalEvidenceEligible) {
    evaluation.reasons.push(...final.reasons);
    evaluation.evidenceEligibility = "ineligible";
    evaluation.uiFulltestPass = result.uiFulltestPass = false;
    evaluation.uiFulltestResult = "FAIL";
    result.reasonCensus = censusQualificationReasons(evaluation.reasons);
    process.exitCode = 1;
  }
  fs.mkdirSync(resolveRoot(options.outputDir));
}
if (options.outputDir) writeOutputs(resolveRoot(options.outputDir), result);

console.log("== Policy v4 UI fulltest evidence qualification ==");
console.log(`- policySchema: ${result.policySchema}`);
console.log(`- policyValidationResult: ${result.policyValidationResult}`);
console.log(`- currentEvidenceStatus: ${result.currentEvidenceStatus}`);
console.log(`- currentCoverage: ${JSON.stringify(result.currentCoverage)}`);
console.log(`- evidenceEligibility: ${evaluation.evidenceEligibility}`);
console.log(`- qualifiedCaseCount: ${evaluation.qualifiedCaseCount}`);
console.log(`- uiFulltestPass: ${result.uiFulltestPass}`);
console.log(`- reasonCount: ${evaluation.reasons.length}`);
for (const reason of evaluation.reasons) console.log(`  - ${reason}`);

if (policyErrors.length > 0 || !currentCoverageContractValid) process.exit(1);
if (options.requireEligible && !result.uiFulltestPass) process.exit(1);
if (collecting && !exactComplete) process.exit(1);

function parseArgs(args) {
  const parsed = {
    policy: "test/fixtures/ui_fulltest_evidence_policy_v4.json",
    summary: "test/fixtures/v390_ui_current_evidence_state.json",
    coveragePolicy: "test/fixtures/v390_ui_automation_coverage_policy.json",
    outputDir: "",
    requireEligible: false,
  };
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === "--require-eligible") parsed.requireEligible = true;
    else if (token === "--review-ui") parsed.review = args[++index];
    else if (token === "--acceptance-candidate") {
      assert(parsed.acceptance===undefined && /^[a-f0-9]{40}$/.test(args[index+1]),"invalid acceptance candidate");
      parsed.acceptance=args[++index];
    }
    else if (token === "--policy") parsed.policy = args[++index] || "";
    else if (token === "--summary") parsed.summary = args[++index] || "";
    else if (token === "--coverage-policy") parsed.coveragePolicy = args[++index] || "";
    else if (token === "--output-dir") parsed.outputDir = args[++index] || "";
  }
  return parsed;
}

function resolveRoot(value) {
  return path.isAbsolute(value) ? value : path.resolve(rootDir, value);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function isHistoricalSource(candidatePath, coverage) {
  const manifestPath = resolveRoot(coverage.historicalManifestSource || "");
  if (!fs.existsSync(manifestPath)) return true;
  const historical = readJson(manifestPath);
  if (historical.schema !== "media-server.v390-historical-invalid-ui-evidence.v2" ||
      historical.sourceKind !== "audit-only-historical" ||
      historical.consumerPolicy !== "deny-current-evidence") return true;
  const candidate = fs.realpathSync(candidatePath);
  return (historical.roots || []).some(item => {
    const historicalRoot = resolveRoot(item.path || "");
    if (!fs.existsSync(historicalRoot)) return false;
    const relative = path.relative(fs.realpathSync(historicalRoot), candidate);
    return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  });
}

function validatePolicyDocuments() {
  const errors = [];
  const files = {
    agents: readText("AGENTS.md"),
    fulltest: readText("docs/manual-ui-fulltest.md"),
    checklist: readText("docs/manual-ui-checklist.md"),
    template: readText("docs/manual-ui-result-template.md"),
    releasePolicy: readText("docs/release-policy.md"),
    stream: readText("docs/stream-verification.md"),
    inventory: readText("docs/project-feature-test-inventory.md"),
    server: readText("server.sh"),
  };
  errors.push(...validateUiPolicyDocumentation({agents: files.agents, fulltest: files.fulltest, policy}));
  const required = [
    ["docs/manual-ui-checklist.md", files.checklist, ["Policy v4 qualifier", "actual-browser evidence", "completion oracle"]],
    ["docs/manual-ui-result-template.md", files.template, ["qualified-native-automation", "artifact hash/type/path containment", "uiFulltestPass"]],
    ["docs/release-policy.md", files.releasePolicy, ["uiFulltestPass=true"]],
    ["docs/stream-verification.md", files.stream, ["verify-ui-fulltest-evidence-policy-v4"]],
    ["docs/project-feature-test-inventory.md", files.inventory, ["verify-ui-fulltest-evidence-policy-v4"]],
    ["server.sh", files.server, ["verify-ui-fulltest-evidence-policy-v4", "verify_ui_fulltest_evidence_policy_v4.mjs"]],
  ];
  for (const [label, text, snippets] of required) {
    for (const snippet of snippets) {
      if (!text.includes(snippet)) errors.push(`${label} missing Policy v4 wording: ${snippet}`);
    }
  }
  const forbidden = [
    ["AGENTS.md", files.agents, "UI 테스트는 Codex 인앱 브라우저에서 직접 클릭/타이핑/반응형 확인으로 수행한다."],
    ["docs/manual-ui-checklist.md", files.checklist, "모든 웹 UI 검수는 인앱 브라우저에서 수행합니다."],
    ["docs/manual-ui-fulltest.md", files.fulltest, "Codex 세션에서는 인앱 브라우저 직접 조작을 기본 evidence로 사용합니다."],
  ];
  for (const [label, text, snippet] of forbidden) {
    if (text.includes(snippet)) errors.push(`${label} retains direct-only conflict: ${snippet}`);
  }
  return errors;
}

function readText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function writeOutputs(outputDir, payload) {
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, "evaluation.json"), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  if (payload.reasonCensus) {
    fs.writeFileSync(path.join(outputDir, "reason-census.json"),
      `${JSON.stringify(payload.reasonCensus, null, 2)}\n`, "utf8");
  }
  const lines = [
    "# Policy v4 UI Fulltest Evidence Evaluation",
    "",
    `- policy validation: ${payload.policyValidationResult}`,
    `- current evidence: ${payload.currentEvidenceStatus}`,
    `- eligibility: ${payload.qualification.evidenceEligibility}`,
    `- qualified case count: ${payload.qualification.qualifiedCaseCount}`,
    `- UI fulltest PASS: ${payload.uiFulltestPass}`,
    `- boundary: ${payload.boundary}`,
    "",
    "## Reasons",
    "",
    ...payload.qualification.reasons.map(reason => `- ${reason}`),
  ];
  fs.writeFileSync(path.join(outputDir, "report.md"), `${lines.join("\n")}\n`, "utf8");
}

// 수집 당시 소스와 종료 후 검토 게시를 구분한다. 원본을 수정하거나 latest를 따라가지 않는다.
function readClosedCollection(id) {
  assert(/^[a-f0-9]{32}$/.test(id || "") && options.outputDir &&
    !["--collect-ui","--summary","--policy","--coverage-policy"].some(key=>rawArgs.includes(key)),
    "review requires an invocation id, default policy and fresh destination");
  const base = resolveRoot(".media_server.test");
  assert(!fs.lstatSync(path.join(base,"official-active.json"),{throwIfNoEntry:false}),"official run still active");
  const canonical = path.join(base,"v"+readText("VERSION").trim(),"ui-acceptance-current");
  const dir = path.join(canonical,"invocations",id), output = path.join(dir,"result");
  const destination = resolveRoot(options.outputDir);
  assert(invocationRoot(canonical,output) && !destination.startsWith(canonical+path.sep) &&
    fs.realpathSync(path.dirname(destination))===path.dirname(destination) &&
    !fs.lstatSync(destination,{throwIfNoEntry:false}),"foreign collection or existing destination");
  function load(file,ref) {
    assert(file.startsWith(dir+path.sep) && fs.realpathSync(file)===file && fs.statSync(file).isFile(),"foreign artifact");
    if (ref) assert(ref.path===file && ref.bytes===fs.statSync(file).size && ref.sha256===sha256File(file),"changed artifact");
    return readJson(file);
  }
  const identity=path.join(dir,"identity.json"), outcome=path.join(dir,"outcome.json"), producer=path.join(output,"summary.json");
  const owner=load(identity), end=load(outcome), run=load(producer);
  assert(owner.purpose==="collect-ui" && end.purpose===owner.purpose && run.purpose===owner.purpose &&
    end.id===id && run.invocationId===id && end.result==="COLLECTED" && run.result==="COLLECTED" &&
    end.summarySha256===sha256File(producer) && end.publishProducer===false && end.resourceHold===false &&
    end.firstFailure===null && end.summaryErrors?.length===0 && end.reportedCleanup==="PASS" &&
    end.cleanup?.groupAbsent===true && end.cleanup.exitCode===0 && end.cleanup.errors?.length===0 &&
    end.cleanup.signals?.length===0 && end.cleanup.residualAtFinish===0,"incomplete supervisor outcome");
  assert(run.suite==="ui" && run.executionMode==="actual-ui-only" && run.dryRun===false && run.fixtureMode===false &&
    run.firstFailure===null && run.actualBrowserExecution===true && run.releaseVerified===false &&
    run.uiFulltestPass===false && run.finalEvidenceEligible===false &&
    run.uiRetainedArtifactSecretIntegrity?.status==="PASS" && run.cleanup?.status==="PASS" &&
    /^v390-test-acceptance-[0-9]{14}-[0-9]+$/.test(run.runId),"incomplete collection");
  const cleanup=run.uiEnvironment?.cleanup;
  assert(cleanup?.runtimeEvidence===true && cleanup.temporaryArtifactsRemoved && cleanup.serversStopped && cleanup.portsClean &&
    cleanup.verificationSource==="pid-port-artifact-before-after-observation","missing measured cleanup");
  assert.deepEqual(validateCleanupMeasurement(cleanup.measurement),[]);
  const runDir=path.join(output,"runs",run.runId);
  assert(run.outputDir===output && run.runDir===runDir && run.summaryPath===producer,"collection path differs");
  const integrity=load(path.join(runDir,"ui-final-integrity.json"),run.uiFinalIntegrity);
  assert(integrity.status==="PASS" && integrity.finalEvidenceEligible===false && integrity.runId===run.runId &&
    integrity.reasons?.length===0,"collection integrity missing");
  const parentSummaryPath=path.join(runDir,"ui-exact-424/summary.json");
  const policySummaryPath=path.join(runDir,"ui-exact-424/policy-v4-summary.json");
  const parentSummary=load(parentSummaryPath,integrity.parent);
  const raw=load(policySummaryPath,integrity.policyRaw);
  const policyEvaluation=load(path.join(runDir,"ui-fulltest-qualification/evaluation.json"),integrity.policyEvaluation);
  assert.deepEqual(policyEvaluation,run.policyV4Evaluation);
  const git=(...args)=>execFileSync("git",["--no-replace-objects",...args],{cwd:rootDir,encoding:"utf8"}).trim();
  const source=run.sourceProvenance, commit=source.commitSha, branch=git("branch","--show-current");
  const reviewed=git("rev-parse","HEAD"), ref="refs/heads/"+branch;
  assert(/^[a-f0-9]{40}$/.test(commit) && branch && source.branch===branch && source.sourceWorktreeClean===true &&
    source.sourcePatchSha256===sha256Text("") && run.sourceProvenanceEnd?.sourcePatchSha256===sha256Text("") &&
    !git("status","--porcelain","--untracked-files=all"),"dirty or foreign review source");
  git("merge-base","--is-ancestor",commit,reviewed);
  assert.equal(git("ls-remote","--exit-code","origin",ref),reviewed+"\t"+ref,"review not published");
  // 공식 자식의 실행 SHA를 보존한 채 독립 판정에 연결된 도구 변경만 허용한다.
  const candidate=options.acceptance??commit;
  git("merge-base","--is-ancestor",commit,candidate);
  git("merge-base","--is-ancestor",candidate,reviewed);
  const acceptance={commit:candidate,tree:git("rev-parse",candidate+"^{tree}")};
  reviewedRunDelta(rootDir,commit,reviewed);
  if(candidate!==commit && !allAreas){
    const origin=retainedCampaign(rootDir,candidate,process.env.MEDIA_SERVER_VALIDATION_UI_EVIDENCE_ROOT??
      process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT,['actual-ui']);
    assert(origin.source.commit===commit && origin.invocation===id,'foreign UI acceptance candidate');
  }
  const canonicalCaseIds=readJson(resolveRoot("test/fixtures/ui_fulltest_case_manifest_policy_v4.json")).cases.map(c=>c.testId);
  const parentValidation=validateCanonicalParentAcceptanceSummary({summary:parentSummary,canonicalCaseIds,
    artifactRoot:path.dirname(parentSummaryPath),summaryPath:parentSummaryPath,expectedVerificationCommitSha:commit,
    expectedVerificationBranch:branch,expectedManifestSha256:sha256Text(canonicalParentStableJson(
      readJson(resolveRoot("test/fixtures/v390_ui_native_exact_cases.json")))),expectedBuildSha256:run.uiBuildBinding.buildSha256});
  assert(parentValidation.eligible,parentValidation.reasons.join(", "));
  const manifest=readJson(resolveRoot("test/fixtures/v390_ui_native_exact_cases.json"));
  const artifactRoot=resolveRoot(raw.sourceBinding.artifactRoot);
  assert.equal(artifactRoot,path.dirname(parentSummaryPath));
  const children=new Map(manifest.cases.map((c,index)=>{
    const child=parentValidation.childSummaries[index], row=parentSummary.cases[index];
    assert(c.caseId===row.caseId && child.case.caseId===c.caseId && child.actualBrowserExecution===true);
    const item=raw.cases.find(entry=>entry.testId===c.caseId);
    const {traceRef}=item.rawEvidence;
    const file=path.resolve(artifactRoot,traceRef.path);
    assert(file.startsWith(artifactRoot+path.sep));
    const trace=load(file);
    assert.equal(sha256File(file),traceRef.sha256);
    return [c.caseId,{...measuredPrimaryAction(c,item,trace),caseId:child.case.caseId,
      sha256:row.summarySha256,traceSha256:traceRef.sha256}];
  }));
  assert.equal(children.size,424);
  assert.equal(run.collectionSdk,load(path.join(dir,"sdk.json")).digest);
  assert(run.uiEnvironment.runtimeDescriptor && run.uiBuildBinding.bindingKind==="built-media-server-binary");
  return {policySummaryPath,binding:{id,commit,acceptance,tree:git("rev-parse",commit+"^{tree}"),reviewed,children,
    binary:run.uiBuildBinding.buildSha256,sdk:run.collectionSdk,platform:run.collectionPlatform,
    configuration:sha256Text(canonicalParentStableJson(run.uiEnvironment.runtimeDescriptor)),
    reviewTree:git("rev-parse",reviewed+"^{tree}"),identity:sha256File(identity),outcome:sha256File(outcome),summary:sha256File(producer)},
    checks:{acceptanceSummary:run,parentSummary,parentValidation,policyEvaluation,expectedCurrentSource:source,
      canonicalCaseIds,parentSummaryPath,policySummaryPath}};
}
