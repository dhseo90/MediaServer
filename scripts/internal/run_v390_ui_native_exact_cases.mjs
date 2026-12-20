#!/usr/bin/env node
// 파일 용도: V390-REVIEW2-24 canonical 424 case를 Playwright-native로 실행하거나 plan-only 검증한다.

import { numericRuleFields, checkControlObservation, editedFixtureAccount, expectedChannelInput, mutationSourceWitness, mutationTextDigest, registeredRuleForm, retiredUiPaths, ruleControls, ruleReferenceWarning, uiWindows } from "./feature_observations.mjs";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  bindDocumentFormSubmission,
  createNativeRequestLifecycleLedger,
  createNativePlaywrightAdapter,
  projectInteractionTrace,
} from "./v390_ui_native_adapter.mjs";
import { evaluateRegisteredBrowserCallback } from "./v390_ui_browser_callback_boundary.mjs";
import {
  assertExpectedFixtureDigestBeforeBrowser,
  createV390UiCaseRuntime,
  exactOracleRuntimeBindings,
  orderedChannelWrites,
  confirmedChannelCreates,
} from "./v390_ui_case_runtime.mjs";
import {
  reviewFields, incidentStates,
  buildEndpointActionSemanticReadback,
  buildNavigationTrustEvidence,
  buildRequestCorrelationEvidence,
  clientLiveCompositionFromTransition,
  composedClientRuntimeBoundary,
  domSnapshotDigest,
  evaluateCompletionOracle,
  materializeComposedClientPostconditions,
  prerequisiteResponses,
} from "./v390_ui_completion_oracle_lib.mjs";
import {
  createNativeExactCaseChildSummary,
  createNativeExactExecutionFailureSummary,
  createNativeExactPreExecutionFailureSummary,
  parseCanonicalParentListenerPidOutput,
  runCanonicalParentOrchestration,
  selectCanonicalParentCases,
  writeCanonicalParentSummaryAtomic,
  ruleRelationshipFixtureIdentity,
  traceSafeWorkflowInputs,
  validateNativeExactCaptureSummary,
  validateNativeExactManifest,
} from "./v390_ui_native_exact_cases_lib.mjs";
import {
  assertPolicyV4ArtifactRoot,
  producePolicyV4Evidence,
} from "./v390_ui_policy_v4_evidence_producer.mjs";
import { expandVisualMatrixPlan, validateVisualMatrixPlan } from "./v390_ui_visual_evidence.mjs";
import {
  deduplicateScreenshotArtifactAgainstTree,
  deduplicateFinalizerScreenshots,
  deduplicateScreenshotArtifacts,
  pruneUnreferencedArtifactFiles,
  sha256File,
} from "./evidence_integrity_lib.mjs";
import {
  buildCaseCleanupAttestation,
  buildFallbackFailureLifecycleEvidence,
  buildFailureLifecycleEvidence,
  captureBoundedCorrelationWindow,
  cleanupActiveRequestOwnershipBeforeClose,
  closeBrowserForFailureLifecycle,
  copyEventReviewSeedWriteEvidence,
  diagnosticChildBrowserExecutionBindingValid,
  diagnosticStructuredAssertionFailureClass,
  eventReviewSeedDiagnosticCaseIds,
  finalizeFailedCaseLifecycle,
  serializeDiagnosticPrimaryFailureEvidence,
  serializeFailureLifecycleEvidence,
  validateEvt004LifecycleEvidence,
} from "./v390_ui_diagnostic_lifecycle_lib.mjs";
import {
  executeCatalogRuntimeOracle,
  executeCatalogRuntimeOracleAtSourceRoute,
  isExistingSpecializedExactOracle,
  waitForClientVaOverlayProjection,
} from "./v390_ui_exact_oracle_runtime.mjs";
import { exactRuntimeOracleFor } from "./v390_ui_exact_oracle_catalog.mjs";
import {
  assertRequestedObservedEnvelope,
  canonicalRequestedProjection,
  runtimeObservedProjection,
} from "./v390_ui_requested_observed_schema.mjs";
import {
  bindNavigationPreActionVisualOwner,
  buildPostActionLifecyclePlan,
  resolvePostActionVisualTarget,
} from "./v390_ui_shared_adapter_lifecycle.mjs";
import {
  bindRequestNavigationLifecycle,
  buildRequestNavigationLifecyclePlan,
} from "./v390_ui_request_navigation_lifecycle.mjs";
import {
  bindActionOwnedRequestLedger,
  bindInitialRouteSettling,
  buildInitialRouteSettlingPlan,
} from "./v390_ui_initial_route_settling.mjs";
import {
  diagnosticSelectionModes,
  validateDiagnosticSelectionContract,
  validateDiagnosticSelectionMode,
} from "./v390_ui_diagnostic_selection_registry.mjs";

const runnerWorkflowSchema = "media-server.v390-ui-case-native-workflow.v2";
const verificationRebaseBaselineSourceCommit = "327afe0d4b3282400f1925252c59a53b87827224";
const caseChildInfraFatalExitCode = 70;
const caseChildInfraFatalMarker = "V390_UI_CASE_CHILD_INFRA_FATAL:SUMMARY_WRITE_FAILED";
const canonicalParentInfraFatalExitCode = 70;
const canonicalParentInfraFatalMarker =
  "V390_UI_CANONICAL_PARENT_INFRA_FATAL:SUMMARY_WRITE_FAILED";
const suiteFinalizerInfraFatalExitCode = 70;
const suiteFinalizerInfraFatalMarker =
  "V390_UI_SUITE_FINALIZER_INFRA_FATAL:SUMMARY_WRITE_FAILED";
const caseChildContractFixtureModes = Object.freeze(new Set([
  "pass",
  "callback-capture-error",
  "lifecycle-duplicate-response",
  "plain-primary-plus-lifecycle",
  "missing-response-lifecycle-only",
  "dom-assertion-error",
  "api-assertion-error",
  "rejected-promise",
  "timeout-like",
  "cleanup-error-after-assertion",
  "dom-multi-lifecycle-secret-error",
  "api-multi-lifecycle-secret-error",
  "serialized-secret-lifecycle-fallback",
  "serialized-secret-scanner-throws",
  "evaluator-throw-composite-error",
  "subdir-preflight-error",
  "adapter-bootstrap-error",
  "runtime-bootstrap-error",
  "source-binding-error",
  "summary-build-error",
  "summary-serialize-error",
  "release-secrets-error",
  "summary-write-failure",
  "disk-secret",
]));
const canonicalParentPreflightFixtureModes = Object.freeze(new Set([
  "selection-error",
  "source-binding-error",
  "runtime-inspector-error",
]));
const canonicalParentContractFixtureModes = Object.freeze(new Set([
  "pass-fail-pass",
]));
const suiteFinalizerContractFixtureModes = Object.freeze(new Set([
  "pass",
  "matrix-failure",
  "probe-secret",
  "adapter-secret",
  "disk-secret",
]));
const caseChildImplementationFiles = Object.freeze({
  runner: "scripts/internal/run_v390_ui_native_exact_cases.mjs",
  library: "scripts/internal/v390_ui_native_exact_cases_lib.mjs",
  adapter: "scripts/internal/v390_ui_native_adapter.mjs",
  recorder: "scripts/internal/v390_ui_request_event_recorder.mjs",
  evaluator: "scripts/internal/v390_ui_request_lifecycle_evaluator.mjs",
});
const caseChildContractSecretCanaries = Object.freeze([
  "review-json-password-value",
  "review-bearer-token-value",
  "review-cookie-value",
  "review-query-token-value",
  "review-registered-runtime-value",
]);
const supportedSetupKinds = Object.freeze([
  "bind-action-role-session",
  "bind-role-session",
  "seed-reviewed-state",
]);
const supportedActionKinds = Object.freeze([
  "activate-control",
  "assert-disabled-control",
  "assert-hidden-control",
  "assert-product-boundary",
  "assert-product-state",
  "assert-visible-read-model",
  "execute-endpoint-action",
  "execute-persisted-action",
  "fill-control",
  "navigate",
  "navigate-action-route",
  "navigate-negative",
  "select-control",
  "submit-form",
  "toggle-checkbox",
  "verify-independent-readback",
  "wait-visible",
]);
const supportedCleanupKinds = Object.freeze([
  "no-op-cleanup",
  "reset-local-ui-route",
  "restore-fixture-state",
  "restore-local-control",
]);
const documentFormSubmitContracts = new Map([
  ["UI-002", { path: "/setup", statuses: [302], redirectPath: "/login" }],
  ["UI-003", { path: "/login", statuses: [302], redirectPath: "/client/live" }],
  ["UI-004", { path: "/password/change", statuses: [302], redirectPath: "/login" }],
  ["UI-005", { path: "/logout", statuses: [302], redirectPath: "/login" }],
  ["UI-007", { path: "/invite/setup", statuses: [302], redirectPath: "/login" }],
  ["AUTH-004", { path: "/login", statuses: [302], redirectPath: "/client/live" }],
  ["AUTH-005", { path: "/setup", statuses: [302], redirectPath: "/login" }],
  ["AUTH-006", { path: "/setup", statuses: [302], redirectPath: "/login" }],
  ["AUTH-007", { path: "/login", statuses: [403], redirectPath: null }],
  ["AUTH-034", { path: "/invite/setup", statuses: [302], redirectPath: "/login" }],
  ["AUTH-035", { path: "/invite/setup", statuses: [401], redirectPath: null }],
]);

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const options = parseArgs(process.argv.slice(2));
const outputDir = resolveRootOrAbsolute(options.outputDir);
const summaryPath = path.join(outputDir, "summary.json");
const diagnosticChild = options.diagnosticChild;
const suiteFinalizerChild = options.suiteFinalizerChild;
let buildPath = "";
let serverLogPath = "";
let caseRuntimeSecretScanComplete = false;
if (diagnosticChild) assertDiagnosticChildOutputRoot(outputDir);
try {
  fs.mkdirSync(outputDir, { recursive: true });
} catch (error) {
  if (!options.caseChild) throw error;
  console.error(caseChildInfraFatalMarker);
  process.exit(caseChildInfraFatalExitCode);
}
let caseChildImplementationBinding = null;
let caseChildSourceBindingFailure = null;
if (options.caseChild || suiteFinalizerChild || (!options.diagnosticChild && !options.planOnly)) {
  try {
    caseChildImplementationBinding = precomputeCaseChildImplementationBinding();
  } catch (error) {
    caseChildSourceBindingFailure = error;
  }
}
let manifest = null;
let canonical = null;
let visualMatrixPlan = null;
let implementation = null;
let validation = null;
let visualPlanValidation = null;
let runnerWorkflowCompatibility = null;
let diagnosticSelectionContract = null;
try {
  manifest = readJson(options.manifest);
  if (diagnosticChild) {
    assert(options.diagnosticManifestSha256 === sha256Text(stableJson(manifest)),
      "diagnostic child manifest source binding mismatch");
  }
  canonical = readJson("test/fixtures/ui_fulltest_case_manifest_policy_v4.json");
  implementation = readJson("test/fixtures/project_feature_implementation_evidence.json");
  validation = validateNativeExactManifest({ manifest, canonical, implementation });
  if (!diagnosticChild) {
    visualMatrixPlan = readJson("test/fixtures/v390_ui_visual_matrix_plan.json");
    visualPlanValidation = validateVisualMatrixPlan({ plan: visualMatrixPlan, canonical, native: manifest });
  }
  runnerWorkflowCompatibility = validateRunnerWorkflowCompatibility(manifest.cases);
  if (diagnosticChild) {
    validateDiagnosticSelectionMode(options.diagnosticSelectionMode);
    diagnosticSelectionContract = readJson(options.diagnosticSelectionContract);
    validateDiagnosticSelectionContract(diagnosticSelectionContract, {
      expectedMode: options.diagnosticSelectionMode,
      manifestCaseIds: manifest.cases.map(item => item.caseId),
    });
  }
} catch (error) {
  if (options.caseChild) {
    const exitCode = finalizeCaseChildAttempt({
      item: { caseId: options.caseId, featureId: "" },
      primaryFailure: structuredCaseChildFailure({
        failureClass: "case-child-preflight-failure",
        phase: "case-child-preflight",
        code: "CASE_CHILD_PREFLIGHT_FAILED",
        message: "case child preflight failed",
      }),
      cleanupAttestation: contractCaseChildCleanupAttestation({ primaryFailure: error, cleanupFailure: null }),
      actualBrowserExecution: false,
      executionStatus: "case-child-preflight-failed",
      startedAtMs: Date.now(),
      caseRuntimeHandle: null,
    });
    process.exit(exitCode);
  }
  const summary = diagnosticChild
    ? createDiagnosticPreExecutionSummary(options.diagnosticCaseId, "manifest-or-contract-preflight")
    : createNativeExactPreExecutionFailureSummary({ error, manifest, canonical });
  writeJson(summaryPath, summary);
  printSummary(summary, summaryPath);
  process.exit(1);
}
const canonicalById = new Map(canonical.cases.map(item => [item.testId, item]));
let caseChildSelection = null;
if (options.caseChild) {
  try {
    caseChildSelection = selectExactCaseChild(manifest.cases, options.caseId);
  } catch (error) {
    console.error(`case child usage error: ${safeCaseChildFailureMessage(error)}`);
    process.exit(2);
  }
}
if (options.caseChild && options.contractCaseChildFixture) {
  if (options.contractCaseChildParentInvocation) {
    writeContractCaseChildParentInvocation();
  }
  const exitCode = await runContractCaseChildFixture(caseChildSelection.item);
  process.exit(exitCode);
}
const diagnosticSelection = diagnosticChild
  ? selectDiagnosticCase(
    manifest.cases,
    options.diagnosticCaseId,
    options.diagnosticSelectionMode,
    diagnosticSelectionContract,
  )
  : null;
const tracesDir = path.join(outputDir, "traces");
const screenshotsDir = path.join(outputDir, "screenshots");
const logsDir = path.join(outputDir, "logs");
const visualMatrixDir = path.join(outputDir, "visual-matrix");
try {
  if (options.caseChild && options.contractCaseChildPathFixture === "subdir-preflight-error") {
    throw new Error("contract subdirectory preflight failure");
  }
  fs.mkdirSync(tracesDir, { recursive: true });
  fs.mkdirSync(screenshotsDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });
  if (!diagnosticChild) fs.mkdirSync(visualMatrixDir, { recursive: true });
} catch (error) {
  if (!options.caseChild) throw error;
  const failure = structuredCaseChildFailure({
    failureClass: "case-child-preflight-failure",
    phase: "case-child-preflight",
    code: "CASE_CHILD_PREFLIGHT_FAILED",
    message: "case child subdirectory preflight failed",
  });
  const exitCode = finalizeCaseChildAttempt({
    item: caseChildSelection.item,
    primaryFailure: failure,
    cleanupAttestation: contractCaseChildCleanupAttestation({ primaryFailure: failure, cleanupFailure: null }),
    actualBrowserExecution: false,
    executionStatus: "case-child-preflight-failed",
    startedAtMs: Date.now(),
    caseRuntimeHandle: null,
  });
  process.exit(exitCode);
}

if (options.planOnly) {
  if (diagnosticChild) {
    const summary = createDiagnosticChildSummary({
      result: "NOT-RUN",
      executionStatus: "diagnostic-plan-only-not-browser-evidence",
      item: diagnosticSelection.item,
      environmentContamination: false,
      caseRuntimeSecretArtifactIntegrity: null,
    });
    writeJson(summaryPath, summary);
    printSummary(summary, summaryPath);
    process.exit(0);
  }
  const summary = {
    schema: "media-server.v390-ui-native-exact-run.v1",
    result: "PASS",
    executionStatus: "plan-only-not-browser-evidence",
    manifestSchema: manifest.schema,
    counts: validation,
    unsupported: 0,
    actualBrowserExecution: false,
    uiFulltestPass: false,
    runnerWorkflowCompatibility,
    visualPlanValidation,
    cases: manifest.cases.map(item => ({
      caseId: item.caseId,
      disposition: item.disposition,
      status: "not-run",
      reason: "plan-only validation",
    })),
  };
  writeJson(summaryPath, summary);
  printSummary(summary, summaryPath);
  process.exit(0);
}

try {
  if (diagnosticChild) assertDiagnosticChildOutputRoot(outputDir);
  else assertPolicyV4ArtifactRoot({ rootDir, outputDir });
  assert(options.httpBase, "--http-base is required for actual execution");
  assert(options.serverLog, "--server-log is required for actual execution");
  buildPath = resolveRootOrAbsolute(options.buildPath);
  assert(fs.existsSync(buildPath), `--build-path does not exist: ${buildPath}`);
  if (diagnosticChild) {
    assert(sha256File(buildPath) === options.diagnosticBuildSha256,
      "diagnostic child build source binding mismatch");
  }
  serverLogPath = resolveRootOrAbsolute(options.serverLog);
  assert(fs.existsSync(serverLogPath), `server log does not exist: ${serverLogPath}`);
} catch (error) {
  if (options.caseChild) {
    const failure = structuredCaseChildFailure({
      failureClass: "case-child-preflight-failure",
      phase: "case-child-preflight",
      code: "CASE_CHILD_PREFLIGHT_FAILED",
      message: "case child actual preflight failed",
    });
    const exitCode = finalizeCaseChildAttempt({
      item: caseChildSelection.item,
      primaryFailure: failure,
      cleanupAttestation: contractCaseChildCleanupAttestation({ primaryFailure: failure, cleanupFailure: null }),
      actualBrowserExecution: false,
      executionStatus: "case-child-preflight-failed",
      startedAtMs: Date.now(),
      caseRuntimeHandle: null,
    });
    process.exit(exitCode);
  }
  const summary = diagnosticChild
    ? createDiagnosticPreExecutionSummary(options.diagnosticCaseId, "actual-runner-preflight")
    : createNativeExactPreExecutionFailureSummary({
      error,
      manifest,
      canonical,
      phase: "actual-runner-preflight",
    });
  writeJson(summaryPath, summary);
  printSummary(summary, summaryPath);
  process.exit(1);
}
const actualStartedAt = new Date().toISOString();
if (!options.caseChild && !diagnosticChild && !suiteFinalizerChild) {
  const exitCode = await runCanonicalExactParent();
  process.exit(exitCode);
}
let roleStateMap = null;
let adapter = null;
let caseRuntime = null;
let caseChildBootstrapPhase = "role-state-bootstrap";
try {
  if (suiteFinalizerChild && options.contractSuiteFinalizerFixture) {
    roleStateMap = { schema: "media-server.v390-ui-role-state-map.v1", roles: {} };
    adapter = {
      summary: {
        tool: "contract-injected-playwright-adapter",
        engine: "playwright-native",
        fallbackUsed: false,
        visualOnly: false,
        ...(options.contractSuiteFinalizerFixture === "adapter-secret"
          ? { contractDiagnostic: "round2-finalizer-secret-canary" } : {}),
      },
    };
    caseRuntime = createV390UiCaseRuntime({
      rootDir,
      httpBase: options.httpBase,
    });
    assert(typeof caseRuntime.verifyCleanupReadback === "function",
      "suite finalizer contract runtime owner missing");
  } else {
  if (options.contractCaseChildPathFixture === "adapter-bootstrap-error") {
    caseChildBootstrapPhase = "adapter-bootstrap";
    throw new Error("contract production-path adapter bootstrap failure");
  }
  if (options.contractCaseChildPathFixture === "runtime-bootstrap-error") {
    caseChildBootstrapPhase = "runtime-bootstrap";
    throw new Error("contract production-path runtime bootstrap failure");
  }
  roleStateMap = loadRoleStateMap(options.roleStateMap);
  caseChildBootstrapPhase = "adapter-bootstrap";
  adapter = await createNativePlaywrightAdapter({
    modulePath: options.playwrightModulePath,
    chromePath: options.chromePath,
  });
  caseChildBootstrapPhase = "runtime-bootstrap";
  caseRuntime = createV390UiCaseRuntime({
    rootDir,
    httpBase: options.httpBase,
    parentRunId: diagnosticChild ? `diagnostic:${options.diagnosticRunId}` : options.parentRunId,
    isolatedDiagnostic: diagnosticChild && !diagnosticSelectionContract.selectedIds.includes("EVT-001"),
    runtimeDescriptorPath: options.runtimeDescriptor,
    roleStateMapPath: options.roleStateMap,
  });
  assert(typeof caseRuntime.verifyCleanupReadback === "function",
    "exact case runtime verifyCleanupReadback owner missing");
  }
} catch (error) {
  if (options.caseChild) {
    const adapterBootstrapFailure = caseChildBootstrapPhase === "adapter-bootstrap";
    const failure = structuredCaseChildFailure({
      failureClass: adapterBootstrapFailure
        ? "case-child-adapter-bootstrap-failure"
        : "case-child-runtime-bootstrap-failure",
      phase: adapterBootstrapFailure ? "adapter-bootstrap" : "runtime-bootstrap",
      code: adapterBootstrapFailure
        ? "CASE_CHILD_ADAPTER_BOOTSTRAP_FAILED"
        : "CASE_CHILD_RUNTIME_BOOTSTRAP_FAILED",
      message: "case child runtime bootstrap failed",
    });
    const exitCode = finalizeCaseChildAttempt({
      item: caseChildSelection.item,
      primaryFailure: failure,
      cleanupAttestation: contractCaseChildCleanupAttestation({ primaryFailure: failure, cleanupFailure: null }),
      actualBrowserExecution: false,
      executionStatus: "case-child-runtime-bootstrap-failed",
      startedAtMs: Date.now(),
      caseRuntimeHandle: caseRuntime,
    });
    process.exit(exitCode);
  }
  const summary = diagnosticChild
    ? createDiagnosticPreExecutionSummary(options.diagnosticCaseId, "runtime-bootstrap")
    : createNativeExactPreExecutionFailureSummary({
      error,
      manifest,
      canonical,
      phase: "runtime-bootstrap",
    });
  writeJson(summaryPath, summary);
  printSummary(summary, summaryPath);
  process.exit(1);
}
process.on("exit", () => {
  if (caseRuntimeSecretScanComplete) return;
  try {
    caseRuntime.assertSecretsAbsentFromArtifacts(outputDir);
  } catch (error) {
    console.error(`[secret-artifact-fail] ${safeCaseChildFailureMessage(error)}`);
    process.exitCode = 1;
  } finally {
    caseRuntime.releaseSecrets();
  }
});

if (options.caseChild) {
  const exitCode = await runActualCaseChild(caseChildSelection.item);
  exitFinalizedCaseChild(exitCode);
}

if (suiteFinalizerChild) {
  const exitCode = await runCanonicalSuiteFinalizerChild();
  process.exit(exitCode);
}

const results = [];
let stopped = false;
for (const item of diagnosticChild ? [diagnosticSelection.item] : manifest.cases) {
  if (stopped) {
    results.push(makeNotRun(item, "not run after previous native case failure"));
    continue;
  }
  try {
    const result = await executeCase(item, adapter, roleStateMap, serverLogPath);
    results.push(result);
  } catch (error) {
    if (!diagnosticChild) stopped = true;
    results.push(createFailedCaseResult(item, error, diagnosticChild));
  }
}

const fail = results.filter(item => item.status === "FAIL").length;
const notRun = results.filter(item => item.status === "not-run").length;
let visualMatrixProbes = [];
let evidenceProductionFailure = null;
if (!diagnosticChild) {
  try {
    if (fail === 0 && notRun === 0) visualMatrixProbes = await executeVisualMatrix(adapter);
  } catch (error) {
    evidenceProductionFailure = error;
  }
}
const artifactItems = [...results, ...visualMatrixProbes];
const artifactPruning = pruneUnreferencedArtifactFiles({
  roots: diagnosticChild ? [screenshotsDir, tracesDir, logsDir] : [screenshotsDir, tracesDir, logsDir, visualMatrixDir],
  referencedPaths: artifactItems.flatMap(item => [
    item.screenshotPath,
    item.tracePath,
    item.browserConsolePath,
  ]).filter(Boolean),
});
const screenshotDeduplication = deduplicateScreenshotArtifacts(artifactItems);
refreshFailureDiagnosticArtifacts(results);
let summary = null;
if (diagnosticChild) {
  const result = results[0];
  summary = createDiagnosticChildSummary({
    result: result?.status === "PASS" ? "PASS" : "FAIL",
    executionStatus: "diagnostic-child-browser-evidence",
    item: diagnosticSelection.item,
    resultItem: result,
    environmentContamination: Boolean(result?.environmentContamination),
    caseRuntimeSecretArtifactIntegrity: null,
  });
} else if (!evidenceProductionFailure) {
  try {
    summary = producePolicyV4Evidence({
      rootDir,
      outputDir,
      manifest,
      canonical,
      results,
      selectedAdapter: adapter.summary,
      startedAt: actualStartedAt,
      finishedAt: new Date().toISOString(),
      buildPath,
      runnerPath: fileURLToPath(import.meta.url),
      serverLogPath,
      visualMatrixProbes,
      contractFixture: false,
    }).summary;
  } catch (error) {
    evidenceProductionFailure = error;
  }
}
if (evidenceProductionFailure) {
  summary = createNativeExactExecutionFailureSummary({
    error: evidenceProductionFailure,
    manifest,
    results,
    phase: "policy-v4-evidence-production",
  });
}
summary.artifactLifecycle = summarizeArtifactLifecycle(artifactPruning, screenshotDeduplication);
let caseRuntimeSecretArtifactIntegrity = null;
let secretArtifactFailure = null;
try {
  caseRuntimeSecretArtifactIntegrity = caseRuntime.assertSecretsAbsentFromArtifacts(outputDir);
} catch (error) {
  secretArtifactFailure = error;
  summary = diagnosticChild
    ? createDiagnosticChildSummary({
      result: "FAIL",
      executionStatus: "diagnostic-child-secret-artifact-failure",
      item: diagnosticSelection.item,
      resultItem: results[0],
      environmentContamination: true,
      caseRuntimeSecretArtifactIntegrity: { status: "FAIL", failureClass: "secret-artifact-integrity-failed" },
    })
    : createNativeExactExecutionFailureSummary({
      error,
      manifest,
      results,
      phase: "secret-artifact-integrity",
    });
  summary.artifactLifecycle = summarizeArtifactLifecycle(artifactPruning, screenshotDeduplication);
}
summary.caseRuntimeSecretArtifactIntegrity = caseRuntimeSecretArtifactIntegrity || {
  status: "FAIL",
  ...(diagnosticChild
    ? { failureClass: "secret-artifact-integrity-failed" }
    : { error: secretArtifactFailure instanceof Error ? secretArtifactFailure.message : String(secretArtifactFailure || "") }),
};
const captureErrors = diagnosticChild
  ? validateDiagnosticChildSummary(summary, diagnosticSelection.item)
  : validateNativeExactCaptureSummary(summary, manifest.cases.length);
summary.rawCaptureValidation = diagnosticChild
  ? { status: captureErrors.length === 0 ? "PASS" : "FAIL", errors: captureErrors, releaseEvidenceEligible: false }
  : { status: captureErrors.length === 0 ? "PASS" : "FAIL", errors: captureErrors };
writeJson(summaryPath, summary);
if (!secretArtifactFailure) caseRuntime.assertSecretsAbsentFromArtifacts(outputDir);
caseRuntimeSecretScanComplete = true;
caseRuntime.releaseSecrets();
printSummary(summary, summaryPath);
if (captureErrors.length > 0 || (diagnosticChild && summary.result !== "PASS")) process.exit(1);
if (diagnosticChild && diagnosticSelection.item.caseId === "EVT-001") caseRuntime.publishSessionReturn();

async function runCanonicalExactParent() {
  let selectedCases = Object.freeze([...manifest.cases]);
  let expectedSourceBinding = null;
  let aggregate = null;
  let aggregateWriteFailed = false;
  try {
    if (options.contractCanonicalParentPreflightFixture === "selection-error") {
      throw new Error("contract canonical parent selection failure");
    }
    const contractCaseCount = options.contractCanonicalParentFixture ? 3 : 424;
    selectedCases = selectCanonicalParentCases({
      manifestCases: manifest.cases,
      canonicalCases: canonical.cases,
      selectedIds: options.contractCanonicalParentFixture
        ? canonical.cases.slice(0, contractCaseCount).map(item => item.testId)
        : null,
      requireFullCanonical: !options.contractCanonicalParentFixture,
    });
    if (options.contractCanonicalParentPreflightFixture === "source-binding-error") {
      caseChildImplementationBinding = null;
      caseChildSourceBindingFailure = new Error("contract canonical parent source binding failure");
    }
    expectedSourceBinding = caseChildSourceBinding();
    if (options.contractCanonicalParentPreflightFixture === "runtime-inspector-error") {
      throw new Error("contract canonical parent runtime inspector failure");
    }
    const inspectRuntime = createCanonicalParentRuntimeInspector();
    aggregate = await runCanonicalParentOrchestration({
      selectedCases,
      caseOutputRoot: path.join(outputDir, "cases"),
      expectedSourceBinding,
      requireFullCanonical: !options.contractCanonicalParentFixture,
      expectedCanonicalCount: 424,
      inspectRuntime,
      spawnChild: runCanonicalCaseChild,
    });
    // 일반 조작 실패 뒤에도 독립 시각 검사를 수집한다. 인프라 중단과 축소 모의 실행은 제외한다.
    if (aggregate.result === "PASS" || (!options.contractCanonicalParentFixture &&
        aggregate.executionStatus === "canonical-parent-complete-failure-census")) {
      const runId = aggregate.runBinding.runId;
      let finalizer;
      try {
        finalizer = await runCanonicalSuiteFinalizerProcess(runId);
      } catch (error) {
        console.error("suite finalizer failed", error.name);
        finalizer = {status:"FAIL", runId, automaticRetryCount:0};
      }
      aggregate = {
        ...aggregate,
        result: finalizer.status === "PASS" ? aggregate.result : "FAIL",
        executionStatus: finalizer.status !== "PASS"
          ? "canonical-parent-suite-finalizer-failed" : aggregate.executionStatus,
        suiteFinalizer: finalizer,
      };
    }
  } catch {
    aggregate = canonicalParentFallbackSummary({
      selectedCases,
      expectedSourceBinding: expectedSourceBinding || fallbackCaseChildSourceBinding(),
      code: "SUMMARY_WRITE_FAILED",
      phase: "parent-preflight-or-orchestration",
    });
  } finally {
    try {
      writeCanonicalParentSummaryAtomic(summaryPath, aggregate);
    } catch {
      aggregateWriteFailed = true;
      console.error(canonicalParentInfraFatalMarker);
    }
  }
  if (aggregateWriteFailed) return canonicalParentInfraFatalExitCode;
  printSummary(aggregate, summaryPath);
  return aggregate.result === "PASS" ? 0 : 1;
}

async function runCanonicalSuiteFinalizerProcess(runId) {
  const finalizerDir = path.join(outputDir, "suite-finalizer");
  const finalizerSummaryPath = path.join(finalizerDir, "summary.json");
  const args = [
    fileURLToPath(import.meta.url),
    "--suite-finalizer-child",
    "--parent-run-id", runId,
    "--manifest", resolveRootOrAbsolute(options.manifest),
    "--output-dir", finalizerDir,
    "--http-base", options.httpBase,
    "--role-state-map", resolveRootOrAbsolute(options.roleStateMap),
    "--server-log", resolveRootOrAbsolute(options.serverLog),
    "--runtime-descriptor", resolveRootOrAbsolute(options.runtimeDescriptor),
    "--build-path", buildPath,
    "--timeout-ms", String(options.timeoutMs),
  ];
  if (options.playwrightModulePath) args.push("--playwright-module-path", resolveRootOrAbsolute(options.playwrightModulePath));
  if (options.chromePath) args.push("--chrome-path", resolveRootOrAbsolute(options.chromePath));
  const child = await runCanonicalChildProcess(process.execPath, canonicalChildProcessArgs(args));
  try {
    const value = JSON.parse(fs.readFileSync(finalizerSummaryPath, "utf8"));
    const stat = fs.lstatSync(finalizerSummaryPath);
    assert(child.exitCode === 0 && !child.signal && !child.spawnError &&
      value?.schema === "media-server.v390-ui-suite-finalizer.v1" && value?.result === "PASS" &&
      value?.runId === runId && stableJson(value?.sourceBinding) === stableJson(caseChildSourceBinding()) &&
      Array.isArray(value?.visualMatrixProbes) && value.visualMatrixProbes.length > 0 &&
      value?.secretArtifactIntegrity?.status === "PASS" &&
      value?.secretArtifactIntegrity?.verificationStage === "suite-finalizer-secret-artifact-integrity" &&
      stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o777) === 0o600,
    "canonical suite finalizer validation failed");
    return {
      status: "PASS",
      runId,
      summaryPath: finalizerSummaryPath,
      summarySha256: sha256File(finalizerSummaryPath),
      automaticRetryCount: 0,
    };
  } catch {
    return { status: "FAIL", runId, summaryPath: finalizerSummaryPath,
      summarySha256: fs.existsSync(finalizerSummaryPath) ? sha256File(finalizerSummaryPath) : "",
      automaticRetryCount: 0 };
  }
}

async function runCanonicalSuiteFinalizerChild() {
  let summary = null;
  try {
    const visualMatrixProbes = await executeVisualMatrix(adapter);
    deduplicateFinalizerScreenshots(visualMatrixProbes, path.dirname(outputDir));
    summary = {
      schema: "media-server.v390-ui-suite-finalizer.v1",
      result: "PASS",
      runId: options.parentRunId,
      sourceBinding: caseChildSourceBinding(),
      selectedAdapter: structuredClone(adapter.summary),
      visualMatrixProbes,
      actualBrowserExecution: true,
      automaticRetryCount: 0,
    };
  } catch (error) {
    const failureDetail = safeCaseChildFailureMessage(error);
    summary = {
      schema: "media-server.v390-ui-suite-finalizer.v1",
      result: "FAIL",
      runId: options.parentRunId,
      sourceBinding: fallbackCaseChildSourceBinding(),
      selectedAdapter: null,
      visualMatrixProbes: [],
      actualBrowserExecution: true,
      automaticRetryCount: 0,
      failure: { failureClass: "suite-finalizer-execution-failed",
        phase: "suite-finalizer", code: "SUITE_FINALIZER_FAILED",
        detail: failureDetail, detailSha256: sha256Text(failureDetail) },
    };
  }
  let treeScan = null;
  let failedTreeScan = null;
  try {
    treeScan = caseRuntime.assertSecretsAbsentFromArtifacts(outputDir);
  } catch {
    const removal = caseRuntime.removeTaintedArtifacts(outputDir);
    const cleanTreeScan = caseRuntime.assertSecretsAbsentFromArtifacts(outputDir);
    failedTreeScan = {
      status: "FAIL",
      removedArtifactCount: removal.removedArtifactCount,
      independentRescan: {
        status: cleanTreeScan.status,
        verificationSource: cleanTreeScan.verificationSource,
        scannedFiles: cleanTreeScan.scannedFiles,
        scannedBytes: cleanTreeScan.scannedBytes,
      },
    };
    summary = {
      schema: "media-server.v390-ui-suite-finalizer.v1",
      result: "FAIL",
      runId: options.parentRunId,
      sourceBinding: fallbackCaseChildSourceBinding(),
      selectedAdapter: null,
      visualMatrixProbes: [],
      actualBrowserExecution: true,
      automaticRetryCount: 0,
      failure: { failureClass: "suite-finalizer-secret-artifact-failure",
        phase: "suite-finalizer-secret-artifact-integrity",
        code: "SUITE_FINALIZER_SECRET_ARTIFACT_FAILED" },
    };
  }
  let artifactIntegrity = treeScan ? {
    ...treeScan,
    verificationStage: "suite-finalizer-secret-artifact-integrity",
    treeScan: structuredClone(treeScan),
    serializedSummaryScan: null,
  } : {
    status: "FAIL",
    verificationStage: "suite-finalizer-secret-artifact-integrity",
    failureClass: "retained-secret-artifact-scan-failed",
    treeScan: failedTreeScan || { status: "FAIL" },
    serializedSummaryScan: null,
  };
  let serialized = `${JSON.stringify({ ...summary, secretArtifactIntegrity: artifactIntegrity }, null, 2)}\n`;
  try {
    const serializedSummaryScan = caseRuntime.assertRetainedSecretsAbsentFromSerializedValue(serialized);
    artifactIntegrity = {
      ...artifactIntegrity,
      serializedSummaryScan: {
        status: serializedSummaryScan.status,
        verificationSource: serializedSummaryScan.verificationSource,
        retainedSecretCount: serializedSummaryScan.retainedSecretCount,
      },
    };
    summary = { ...summary, secretArtifactIntegrity: artifactIntegrity };
    serialized = `${JSON.stringify(summary, null, 2)}\n`;
    caseRuntime.assertRetainedSecretsAbsentFromSerializedValue(serialized);
  } catch {
    const safeTreeScan = treeScan ? structuredClone(treeScan) : { status: "FAIL" };
    summary = {
      schema: "media-server.v390-ui-suite-finalizer.v1",
      result: "FAIL",
      runId: options.parentRunId,
      sourceBinding: fallbackCaseChildSourceBinding(),
      selectedAdapter: null,
      visualMatrixProbes: [],
      actualBrowserExecution: true,
      automaticRetryCount: 0,
      failure: { failureClass: "suite-finalizer-secret-artifact-failure",
        phase: "suite-finalizer-secret-artifact-integrity",
        code: "SUITE_FINALIZER_SECRET_ARTIFACT_FAILED" },
      secretArtifactIntegrity: {
      status: "FAIL",
      verificationStage: "suite-finalizer-secret-artifact-integrity",
      failureClass: "retained-secret-summary-scan-failed",
      treeScan: safeTreeScan,
      serializedSummaryScan: null,
    } };
    serialized = `${JSON.stringify(summary, null, 2)}\n`;
    const safeSerializedScan = caseRuntime.assertRetainedSecretsAbsentFromSerializedValue(serialized);
    summary.secretArtifactIntegrity.serializedSummaryScan = {
      status: safeSerializedScan.status,
      verificationSource: safeSerializedScan.verificationSource,
      retainedSecretCount: safeSerializedScan.retainedSecretCount,
    };
    serialized = `${JSON.stringify(summary, null, 2)}\n`;
    caseRuntime.assertRetainedSecretsAbsentFromSerializedValue(serialized);
  }
  let summaryWriteFailed = false;
  try {
    writeAtomicCaseArtifact(summaryPath, serialized);
  } catch {
    summaryWriteFailed = true;
    console.error(suiteFinalizerInfraFatalMarker);
  } finally {
    caseRuntime?.releaseSecrets();
    caseRuntimeSecretScanComplete = true;
  }
  if (summaryWriteFailed) return suiteFinalizerInfraFatalExitCode;
  return summary?.result === "PASS" && artifactIntegrity.status === "PASS" ? 0 : 1;
}

async function runCanonicalCaseChild({
  item,
  index,
  spawnToken,
  runId,
  outputDir: childOutputDir,
  summaryPath: childSummaryPath,
}) {
  const args = [
    fileURLToPath(import.meta.url),
    "--case-child",
    "--case-id", item.caseId,
    "--parent-run-id", runId,
    "--manifest", resolveRootOrAbsolute(options.manifest),
    "--output-dir", childOutputDir,
    "--http-base", options.httpBase,
    "--role-state-map", resolveRootOrAbsolute(options.roleStateMap),
    "--server-log", resolveRootOrAbsolute(options.serverLog),
    "--runtime-descriptor", resolveRootOrAbsolute(options.runtimeDescriptor),
    "--build-path", buildPath,
    "--timeout-ms", String(options.timeoutMs),
  ];
  if (options.playwrightModulePath) {
    args.push("--playwright-module-path", resolveRootOrAbsolute(options.playwrightModulePath));
  }
  if (options.chromePath) args.push("--chrome-path", resolveRootOrAbsolute(options.chromePath));
  if (options.contractCanonicalParentFixture === "pass-fail-pass") {
    args.push(
      "--contract-case-child-fixture",
      index === 1 ? "dom-assertion-error" : "pass",
      "--contract-case-child-parent-invocation",
      "--contract-case-child-build-binding",
    );
  }
  const childProcess = await runCanonicalChildProcess(process.execPath, canonicalChildProcessArgs(args));
  let childSummary = null;
  try {
    childSummary = JSON.parse(fs.readFileSync(childSummaryPath, "utf8"));
  } catch {
    childSummary = null;
  }
  return {
    exitCode: childProcess.exitCode,
    stdout: childProcess.stdout,
    stderr: childProcess.stderr,
    signal: childProcess.signal,
    spawnError: childProcess.spawnError,
    summary: childSummary,
    spawnToken,
    outputDir: childOutputDir,
    summaryPath: childSummaryPath,
  };
}

function canonicalChildProcessArgs(args) {
  assert(Array.isArray(args), "canonical child process argv is invalid");
  return ["--no-maglev", ...args];
}

function runCanonicalChildProcess(file, args) {
  return new Promise(resolve => {
    const stdout = createBoundedCanonicalChildCapture();
    const stderr = createBoundedCanonicalChildCapture();
    let settled = false;
    let spawnError = false;
    const child = spawn(file, args, {
      cwd: rootDir,
      env: { ...process.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout.on("data", chunk => stdout.append(chunk));
    child.stderr.on("data", chunk => stderr.append(chunk));
    child.on("error", () => {
      spawnError = true;
    });
    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      resolve({
        exitCode: Number.isInteger(code) ? code : 1,
        signal: String(signal || ""),
        spawnError,
        stdout: stdout.value(),
        stderr: stderr.value(),
      });
    });
  });
}

function createBoundedCanonicalChildCapture(limit = 64 * 1024) {
  let value = "";
  return {
    append(chunk) {
      value += Buffer.from(chunk).toString("utf8");
      if (Buffer.byteLength(value, "utf8") > limit) value = value.slice(-limit);
    },
    value() {
      return value;
    },
  };
}

function createCanonicalParentRuntimeInspector() {
  if (options.contractCanonicalParentFixture) {
    return async () => ({
      status: "PASS",
      ownership: {
        pid: process.pid,
        httpPort: 18424,
        rtspPort: 19424,
        runtimeRoot: outputDir,
        runtimeRootSha256: sha256Text(outputDir),
      },
    });
  }
  let expected = null;
  return async ({ phase }) => {
    const failureCode = phase === "before-batch"
      ? "SERVER_BOOTSTRAP_FAILED"
      : "PORT_RUNTIME_CONTAMINATION";
    let detailCode = "RUNTIME_DESCRIPTOR_REQUIRED";
    try {
      assert(options.runtimeDescriptor, "canonical parent runtime descriptor is required");
      detailCode = "RUNTIME_DESCRIPTOR_READ_FAILED";
      const descriptorPath = resolveRootOrAbsolute(options.runtimeDescriptor);
      const descriptor = JSON.parse(fs.readFileSync(descriptorPath, "utf8"));
      detailCode = "RUNTIME_DESCRIPTOR_SCHEMA_MISMATCH";
      assert(descriptor.schema === "media-server.v390-ui-runtime-descriptor.v1",
        "canonical parent runtime descriptor schema mismatch");
      detailCode = "RUNTIME_OWNERSHIP_MISMATCH";
      assert(descriptor.ownership === "self-contained-pid-port-artifact-ownership",
        "canonical parent runtime ownership mismatch");
      detailCode = "RUNTIME_HTTP_BASE_MISMATCH";
      assert(descriptor.httpBase === options.httpBase,
        "canonical parent runtime HTTP base mismatch");
      const pid = Number(descriptor.serverPid || 0);
      const httpPort = Number(descriptor.httpPort || 0);
      const rtspPort = Number(descriptor.rtspPort || 0);
      const runtimeRoot = path.resolve(String(descriptor.temporaryRoot || ""));
      detailCode = "RUNTIME_PID_NOT_ALIVE";
      assert(Number.isSafeInteger(pid) && pid > 1 && canonicalParentProcessAlive(pid),
        "canonical parent owned server PID is not alive");
      detailCode = "RUNTIME_PORTS_INVALID";
      assert([httpPort, rtspPort].every(port => Number.isInteger(port) && port > 0 && port <= 65535),
        "canonical parent owned ports are invalid");
      detailCode = "RUNTIME_ROOT_MISSING";
      assert(fs.statSync(runtimeRoot).isDirectory(),
        "canonical parent runtime root is missing");
      detailCode = "RUNTIME_DESCRIPTOR_PATH_ESCAPE";
      assertCanonicalRuntimeOwnedPath(runtimeRoot, descriptorPath, "runtime descriptor");
      detailCode = "ROLE_STATE_MAP_PATH_ESCAPE";
      assertCanonicalRuntimeOwnedPath(runtimeRoot, resolveRootOrAbsolute(options.roleStateMap), "role state map");
      detailCode = "SERVER_LOG_PATH_ESCAPE";
      assertCanonicalRuntimeOwnedPath(runtimeRoot, resolveRootOrAbsolute(options.serverLog), "server log");
      detailCode = "ROLE_STATE_MAP_PATH_MISMATCH";
      assert(path.resolve(String(descriptor.roleStateMapPath || "")) ===
        resolveRootOrAbsolute(options.roleStateMap),
      "canonical parent role state path mismatch");
      detailCode = "SERVER_LOG_PATH_MISMATCH";
      assert(path.resolve(String(descriptor.serverLogPath || "")) ===
        resolveRootOrAbsolute(options.serverLog),
      "canonical parent server log path mismatch");
      const httpOwners = canonicalParentListenerPids(httpPort);
      const rtspOwners = canonicalParentListenerPids(rtspPort);
      detailCode = httpOwners.length === 0
        ? "HTTP_LISTENER_MISSING"
        : (httpOwners.length > 1 ? "HTTP_LISTENER_DUPLICATE" : "HTTP_LISTENER_PID_MISMATCH");
      assert(httpOwners.length === 1 && httpOwners[0] === pid,
        "canonical parent HTTP listener ownership mismatch");
      detailCode = rtspOwners.length === 0
        ? "RTSP_LISTENER_MISSING"
        : (rtspOwners.length > 1 ? "RTSP_LISTENER_DUPLICATE" : "RTSP_LISTENER_PID_MISMATCH");
      assert(rtspOwners.length === 1 && rtspOwners[0] === pid,
        "canonical parent RTSP listener ownership mismatch");
      detailCode = "RUNTIME_DESCRIPTOR_DIGEST_FAILED";
      const current = {
        pid,
        httpPort,
        rtspPort,
        runtimeRoot,
        runtimeRootSha256: sha256Text(runtimeRoot),
        descriptorSha256: sha256File(descriptorPath),
      };
      if (!expected) expected = current;
      detailCode = "RUNTIME_OWNERSHIP_CHANGED";
      assert(expected.pid === current.pid && expected.httpPort === current.httpPort &&
        expected.rtspPort === current.rtspPort && expected.runtimeRoot === current.runtimeRoot &&
        expected.descriptorSha256 === current.descriptorSha256,
      "canonical parent runtime ownership changed during batch");
      return { status: "PASS", ownership: current };
    } catch {
      return { status: "FAIL", code: failureCode, detailCode, ownership: expected };
    }
  };
}

function canonicalParentListenerPids(port) {
  try {
    return parseCanonicalParentListenerPidOutput(execFileSync("lsof", [
      "-nP", `-iTCP:${Number(port)}`, "-sTCP:LISTEN", "-t",
    ], { cwd: rootDir, encoding: "utf8" }));
  } catch {
    return [];
  }
}

function canonicalParentProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function assertCanonicalRuntimeOwnedPath(runtimeRoot, candidate, label) {
  const relative = path.relative(runtimeRoot, path.resolve(candidate));
  assert(relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative),
    `canonical parent ${label} escapes runtime root`);
}

function canonicalParentFallbackSummary({ selectedCases, expectedSourceBinding, code, phase }) {
  const now = Date.now();
  const runId = randomUUID();
  return {
    schema: "media-server.v390-ui-canonical-parent.v1",
    result: "FAIL",
    executionStatus: "canonical-parent-infra-fatal",
    releaseEvidenceEligible: false,
    policyV4Qualification: "not-eligible-task-6-parent-contract",
    uiFulltestPass: false,
    actualBrowserExecution: false,
    selection: {
      selectedIds: selectedCases.map(item => item.caseId),
      selected: selectedCases.length,
      exactOrderPreserved: true,
      automaticRetryCount: 0,
      spawnTokenCount: 0,
    },
    counts: {
      selected: selectedCases.length,
      attempted: 0,
      pass: 0,
      fail: 0,
      notRun: selectedCases.length,
      unsupported: 0,
      runnerAbort: 1,
    },
    sourceBinding: structuredClone(expectedSourceBinding),
    runBinding: {
      schema: "media-server.v390-ui-canonical-parent-run.v1",
      runId,
      caseOutputRoot: path.join(outputDir, "cases"),
      childSummarySchema: "media-server.v390-ui-case-child.v1",
    },
    runtimeOwnership: {
      parentOwned: true,
      childrenBootstrapRuntime: false,
      initial: null,
      final: null,
    },
    infraFatal: { code, phase, caseId: "", detailCode: code },
    cases: selectedCases.map(item => ({
      caseId: item.caseId,
      featureId: String(item.featureId || ""),
      status: "not-run",
      infraCode: code,
      reason: `not run after ${code}`,
    })),
    failureCensus: [],
    firstFailure: null,
    timing: {
      startedAtMs: now,
      finishedAtMs: now,
      durationMs: 0,
      startedAt: new Date(now).toISOString(),
      finishedAt: new Date(now).toISOString(),
    },
  };
}

async function runContractCaseChildFixture(item) {
  const startedAtMs = Date.now();
  let primaryFailure = null;
  let cleanupFailure = null;
  let requestLifecycleEvaluation = null;
  let contractCaseRuntime = null;
  if (options.contractCaseChildFixture === "disk-secret") {
    contractCaseRuntime = createV390UiCaseRuntime({
      rootDir,
      httpBase: "http://127.0.0.1:1",
      roleSecretsJson: JSON.stringify({
        roles: { operator: "round5-case-child-secret-canary" },
        refs: {},
      }),
    });
    fs.writeFileSync(path.join(outputDir, "retained-secret.txt"),
      "round5-case-child-secret-canary\n", { mode: 0o600 });
    fs.writeFileSync(path.join(outputDir, "unrelated.txt"),
      "unrelated artifact must remain\n", { mode: 0o600 });
  }
  try {
    const phaseFailures = {
      "subdir-preflight-error": ["case-child-preflight-failure", "case-child-preflight", "CASE_CHILD_PREFLIGHT_FAILED"],
      "adapter-bootstrap-error": ["case-child-adapter-bootstrap-failure", "adapter-bootstrap", "CASE_CHILD_ADAPTER_BOOTSTRAP_FAILED"],
      "runtime-bootstrap-error": ["case-child-runtime-bootstrap-failure", "runtime-bootstrap", "CASE_CHILD_RUNTIME_BOOTSTRAP_FAILED"],
    };
    if (phaseFailures[options.contractCaseChildFixture]) {
      const [failureClass, phase, code] = phaseFailures[options.contractCaseChildFixture];
      throw structuredCaseChildFailure({
        failureClass,
        phase,
        code,
        message: "contract case child phase failed",
      });
    }
    if (options.contractCaseChildFixture === "evaluator-throw-composite-error") {
      const primary = structuredCaseChildFailure({
        failureClass: "dom-assertion-failure",
        phase: "dom-assertion",
        code: "DOM_ASSERTION_FAILED",
        message: "contract DOM assertion failed before lifecycle evaluation",
      });
      try {
        await executeContractRequestLifecycleFixture(
          item.caseId,
          options.contractCaseChildFixture,
        );
      } catch {
        primary.requestLifecycleFailure = structuredCaseChildFailure({
          failureClass: "request-lifecycle-failure",
          phase: "request-lifecycle-evaluation",
          code: "REQUEST_LIFECYCLE_EVALUATOR_FAILED",
          message: "contract lifecycle evaluator failed",
        });
        primary.cleanupFailure = { message: "contract cleanup failed" };
        primary.browserCloseFailure = { message: "contract browser close failed" };
        primary.lifecycleFinalizationFailure = { message: "contract finalization failed" };
      }
      throw primary;
    }
    requestLifecycleEvaluation = await executeContractRequestLifecycleFixture(
      item.caseId,
      options.contractCaseChildFixture,
    );
    if (["plain-primary-plus-lifecycle", "missing-response-lifecycle-only"]
      .includes(options.contractCaseChildFixture)) {
      throw caseExecutionFailure(item.caseId, {
        primaryFailure: options.contractCaseChildFixture === "plain-primary-plus-lifecycle"
          ? new Error("review-json-password-value https://example.invalid/?token=review-query-token-value")
          : null,
        requestLifecycleFailure: structuredCaseChildFailure({
          failureClass: "request-lifecycle-failure",
          phase: "request-lifecycle-evaluation",
          code: "REQUEST_LIFECYCLE_FAILED",
          message: "contract lifecycle failed",
        }),
        requestLifecycleEvaluation,
      });
    }
    if (["serialized-secret-lifecycle-fallback", "serialized-secret-scanner-throws"]
      .includes(options.contractCaseChildFixture)) {
      requestLifecycleEvaluation = structuredClone(requestLifecycleEvaluation);
      requestLifecycleEvaluation.requests[0].requestIdentity =
        "review-registered-runtime-value";
    }
    if (requestLifecycleEvaluation.status !== "PASS" &&
        !["dom-multi-lifecycle-secret-error", "api-multi-lifecycle-secret-error"]
          .includes(options.contractCaseChildFixture)) {
      throw structuredCaseChildFailure({
        failureClass: "request-lifecycle-failure",
        phase: "request-lifecycle-evaluation",
        code: "REQUEST_LIFECYCLE_FAILED",
        message: "request lifecycle evaluation failed",
        requestLifecycleEvaluation,
      });
    }
    if (options.contractCaseChildFixture === "dom-assertion-error" ||
        options.contractCaseChildFixture === "cleanup-error-after-assertion" ||
        options.contractCaseChildFixture === "dom-multi-lifecycle-secret-error") {
      throw structuredCaseChildFailure({
        failureClass: "dom-assertion-failure",
        phase: "dom-assertion",
        code: "DOM_ASSERTION_FAILED",
        message: options.contractCaseChildFixture === "dom-multi-lifecycle-secret-error"
          ? '{"password":"review-json-password-value"} Authorization: Bearer review-bearer-token-value; cookie=review-cookie-value; https://example.invalid/path?token=review-query-token-value; registered=review-registered-runtime-value'
          : "contract DOM assertion failed",
      });
    }
    if (options.contractCaseChildFixture === "api-assertion-error") {
      throw structuredCaseChildFailure({
        failureClass: "api-assertion-failure",
        phase: "api-assertion",
        code: "API_ASSERTION_FAILED",
        message: "contract API assertion failed",
      });
    }
    if (options.contractCaseChildFixture === "api-multi-lifecycle-secret-error") {
      throw structuredCaseChildFailure({
        failureClass: "api-assertion-failure",
        phase: "api-assertion",
        code: "API_ASSERTION_FAILED",
        message: '{"password":"review-json-password-value"} Authorization: Bearer review-bearer-token-value; cookie=review-cookie-value; https://example.invalid/path?token=review-query-token-value; registered=review-registered-runtime-value',
      });
    }
    if (options.contractCaseChildFixture === "rejected-promise") {
      await Promise.reject(structuredCaseChildFailure({
        failureClass: "ordinary-child-rejection",
        phase: "case-execution",
        code: "CHILD_PROMISE_REJECTED",
        message: "contract child promise rejected",
      }));
    }
    if (options.contractCaseChildFixture === "timeout-like") {
      const timeout = structuredCaseChildFailure({
        failureClass: "ordinary-child-timeout",
        phase: "case-execution",
        code: "CHILD_TIMEOUT",
        message: "contract child operation timed out",
      });
      timeout.name = "TimeoutError";
      throw timeout;
    }
  } catch (error) {
    primaryFailure = error;
  } finally {
    if (options.contractCaseChildFixture === "cleanup-error-after-assertion") {
      cleanupFailure = structuredCaseChildFailure({
        failureClass: "case-cleanup-failure",
        phase: "case-cleanup",
        code: "CASE_RUNTIME_CLEANUP_FAILED",
        message: "contract case cleanup failed",
      });
    }
    return finalizeCaseChildAttempt({
      item,
      primaryFailure,
      cleanupFailure,
      requestLifecycleEvaluation,
      cleanupAttestation: contractCaseChildCleanupAttestation({
        primaryFailure,
        cleanupFailure,
      }),
      actualBrowserExecution: false,
      executionStatus: "case-child-contract-fixture-not-browser-evidence",
      startedAtMs,
      caseRuntimeHandle: contractCaseRuntime,
      contractFixtureMode: options.contractCaseChildFixture,
      assertSerializedSecretsAbsent:
        [
          "dom-multi-lifecycle-secret-error",
          "api-multi-lifecycle-secret-error",
          "serialized-secret-lifecycle-fallback",
          "serialized-secret-scanner-throws",
        ]
          .includes(options.contractCaseChildFixture)
          ? serialized => {
              if (options.contractCaseChildFixture === "serialized-secret-scanner-throws") {
                throw new Error("contract retained-secret scanner failed");
              }
              assertContractSecretsAbsent(serialized);
            }
          : null,
    });
  }
}

async function runActualCaseChild(item) {
  const startedAtMs = Date.now();
  let result = null;
  let primaryFailure = null;
  let cleanupFailure = null;
  try {
    result = await executeCase(item, adapter, roleStateMap, serverLogPath);
  } catch (error) {
    primaryFailure = error;
    result = createFailedCaseResult(item, error, false);
  } finally {
    return finalizeCaseChildAttempt({
      item,
      result,
      primaryFailure,
      cleanupFailure,
      requestLifecycleEvaluation:
        result?.requestLifecycleEvaluation ||
        primaryFailure?.partialArtifacts?.requestLifecycleEvaluation || null,
      cleanupAttestation:
        cleanupFailure
          ? contractCaseChildCleanupAttestation({ primaryFailure, cleanupFailure })
          : (result?.cleanupAttestation ||
              primaryFailure?.partialArtifacts?.cleanupAttestation ||
              contractCaseChildCleanupAttestation({ primaryFailure, cleanupFailure })),
      actualBrowserExecution:
        result?.actualBrowserExecution === true || primaryFailure?.actualBrowserExecution === true,
      executionStatus: "case-child-browser-evidence",
      startedAtMs,
      caseRuntimeHandle: caseRuntime,
    });
  }
}

function exitFinalizedCaseChild(exitCode) {
  process.reallyExit(exitCode);
}

async function executeContractRequestLifecycleFixture(caseId, mode) {
  let clockValue = 1000;
  const ledger = createNativeRequestLifecycleLedger({
    caseId,
    correlationDigest: sha256Text(`${caseId}:contract-request`),
    clock: () => ++clockValue,
  });
  const request = {
    method: () => "GET",
    url: () => "http://127.0.0.1/ops/api/runtime",
    resourceType: () => {
      if (mode === "callback-capture-error" ||
          ["dom-multi-lifecycle-secret-error", "api-multi-lifecycle-secret-error"].includes(mode)) {
        throw new Error("contract request property read failed with review-registered-runtime-value");
      }
      return "fetch";
    },
    isNavigationRequest: () => false,
    redirectedFrom: () => null,
  };
  const response = {
    request: () => request,
    status: () => 200,
    url: () => request.url(),
  };
  const envelope = ledger.requestLifecycleRecorder.recordRequest(
    request,
    ledger.captureContext(),
  );
  ledger.registerCapturedRequest(envelope);
  if (envelope && !["plain-primary-plus-lifecycle", "missing-response-lifecycle-only"].includes(mode)) {
    ledger.requestLifecycleRecorder.recordResponse(response);
    if (mode === "lifecycle-duplicate-response") {
      ledger.requestLifecycleRecorder.recordResponse(response);
    }
    ledger.requestLifecycleRecorder.recordRequestFinished(request);
  }
  if (["dom-multi-lifecycle-secret-error", "api-multi-lifecycle-secret-error"].includes(mode)) {
    const secondRequest = {
      method: () => "GET",
      url: () => "http://127.0.0.1/ops/api/runtime/second",
      resourceType: () => "fetch",
      isNavigationRequest: () => false,
      redirectedFrom: () => null,
    };
    const secondResponse = {
      request: () => secondRequest,
      status: () => 200,
      url: () => secondRequest.url(),
    };
    const secondEnvelope = ledger.requestLifecycleRecorder.recordRequest(
      secondRequest,
      ledger.captureContext(),
    );
    ledger.registerCapturedRequest(secondEnvelope);
    ledger.requestLifecycleRecorder.recordResponse(secondResponse);
    ledger.requestLifecycleRecorder.recordResponse(secondResponse);
    ledger.requestLifecycleRecorder.recordRequestFinished(secondRequest);
  }
  const browser = {
    close: async () => {
      ledger.sealRequestLifecycleLedger();
      return { status: 200 };
    },
    evaluateRequestLifecycleLedger: () => ledger.evaluateRequestLifecycleLedger(),
    safeRequestLifecycleProjection: () => ledger.safeRequestLifecycleProjection(),
  };
  if (mode === "evaluator-throw-composite-error") {
    browser.evaluateRequestLifecycleLedger = () => {
      throw new Error("contract evaluator projection failure");
    };
  }
  await browser.close();
  return evaluateClosedCaseRequestLifecycle(browser);
}

function evaluateClosedCaseRequestLifecycle(browser) {
  const evaluation = browser.evaluateRequestLifecycleLedger();
  const safeEvaluation = browser.safeRequestLifecycleProjection();
  if (!evaluation || typeof evaluation !== "object" ||
      !safeEvaluation || typeof safeEvaluation !== "object") {
    throw structuredCaseChildFailure({
      failureClass: "request-lifecycle-failure",
      phase: "request-lifecycle-evaluation",
      code: "REQUEST_LIFECYCLE_INVALID",
      message: "request lifecycle evaluation is invalid",
    });
  }
  return safeEvaluation;
}

function buildCaseChildSummary({
  item,
  result = null,
  primaryFailure = null,
  cleanupFailure = null,
  requestLifecycleEvaluation = null,
  additionalFailures = [],
  cleanupAttestation,
  actualBrowserExecution,
  policyInputRef = null,
  executionStatus,
  startedAtMs,
  finishedAtMs,
  sourceBinding = caseChildSourceBinding(),
}) {
  const failed = Boolean(primaryFailure || cleanupFailure || additionalFailures.length > 0 || result?.status === "FAIL" ||
    cleanupAttestation?.pass !== true || requestLifecycleEvaluation?.status === "FAIL");
  const primary = primaryFailure || (result?.status === "FAIL"
    ? structuredCaseChildFailure({
        failureClass: String(result.reason || "case-execution-failure"),
        phase: String(result.failureProvenance?.phase || "case-execution"),
        code: String(result.failureProvenance?.failureClass || "CASE_EXECUTION_FAILED")
          .replace(/[^A-Za-z0-9]+/g, "_").toUpperCase(),
        message: String(result.reason || "case execution failed"),
      })
    : null);
  const failureCensus = caseChildFailureCensus({
    primaryFailure: primary,
    cleanupFailure,
    requestLifecycleEvaluation,
    additionalFailures,
  });
  const primaryEntry = primary
    ? caseChildFailureEntry(primary)
    : (cleanupFailure ? caseChildFailureEntry(cleanupFailure) : failureCensus[0]);
  return createNativeExactCaseChildSummary({
    item,
    status: failed ? "FAIL" : "PASS",
    executionStatus,
    sourceBinding,
    failureClass: primaryEntry?.failureClass || "",
    failurePhase: primaryEntry?.phase || "",
    failureCode: primaryEntry?.code || "",
    failureMessage: primaryEntry?.message || "",
    failureCensus,
    requestLifecycleEvaluation,
    cleanupAttestation,
    actualBrowserExecution,
    policyInputRef,
    startedAtMs,
    finishedAtMs,
  });
}

function caseChildFailureCensus({
  primaryFailure,
  cleanupFailure,
  requestLifecycleEvaluation,
  additionalFailures = [],
}) {
  const census = [];
  if (primaryFailure && primaryFailure.failureCode !== "REQUEST_LIFECYCLE_FAILED") {
    census.push(caseChildFailureEntry(primaryFailure));
  }
  if (requestLifecycleEvaluation?.status === "FAIL") {
    for (const failure of requestLifecycleEvaluation.failures || []) {
      census.push({
        failureClass: "request-lifecycle-failure",
        phase: "request-lifecycle-evaluation",
        code: allowlistedCaseChildFailureCode(failure.code, "REQUEST_LIFECYCLE_FAILED"),
        message: genericCaseChildFailureMessage(
          allowlistedCaseChildFailureCode(failure.code, "REQUEST_LIFECYCLE_FAILED"),
          "request-lifecycle-evaluation",
        ),
        requestIdentity: String(failure.requestIdentity || ""),
        responseIdentity: String(failure.responseIdentity || ""),
      });
    }
    if (census.length === 0) {
      census.push({
        failureClass: "request-lifecycle-failure",
        phase: "request-lifecycle-evaluation",
        code: "REQUEST_LIFECYCLE_FAILED",
        message: genericCaseChildFailureMessage("REQUEST_LIFECYCLE_FAILED", "request-lifecycle-evaluation"),
        requestIdentity: "",
        responseIdentity: "",
      });
    }
  } else if (primaryFailure && census.length === 0) {
    census.push(caseChildFailureEntry(primaryFailure));
  }
  if (primaryFailure?.requestLifecycleFailure &&
      requestLifecycleEvaluation?.status !== "FAIL") {
    const lifecycleEntry = caseChildFailureEntry(primaryFailure.requestLifecycleFailure);
    if (!census.some((entry, index) => index === 0 &&
        entry.code === lifecycleEntry.code && entry.phase === lifecycleEntry.phase)) {
      census.push(lifecycleEntry);
    }
  }
  if (cleanupFailure) census.push(caseChildFailureEntry(cleanupFailure));
  for (const failure of additionalFailures) census.push(caseChildFailureEntry(failure));
  if (primaryFailure?.cleanupFailure) {
    census.push({
      failureClass: "case-cleanup-failure",
      phase: "case-cleanup",
      code: "CASE_RUNTIME_CLEANUP_FAILED",
      message: genericCaseChildFailureMessage("CASE_RUNTIME_CLEANUP_FAILED", "case-cleanup"),
      requestIdentity: "",
      responseIdentity: "",
    });
  }
  if (primaryFailure?.browserCloseFailure) {
    census.push({
      failureClass: "browser-close-failure",
      phase: "browser-close",
      code: "BROWSER_CLOSE_FAILED",
      message: genericCaseChildFailureMessage("BROWSER_CLOSE_FAILED", "browser-close"),
      requestIdentity: "",
      responseIdentity: "",
    });
  }
  if (primaryFailure?.lifecycleFinalizationFailure) {
    census.push({
      failureClass: "lifecycle-finalization-failure",
      phase: "lifecycle-finalization",
      code: "LIFECYCLE_FINALIZATION_FAILED",
      message: genericCaseChildFailureMessage("LIFECYCLE_FINALIZATION_FAILED", "lifecycle-finalization"),
      requestIdentity: "",
      responseIdentity: "",
    });
  }
  return census;
}

function caseChildFailureEntry(error) {
  const code = allowlistedCaseChildFailureCode(error?.failureCode, "CASE_EXECUTION_FAILED");
  const phase = allowlistedCaseChildFailurePhase(error?.failurePhase);
  return {
    failureClass: caseChildFailureClassForCode(code),
    phase,
    code,
    message: genericCaseChildFailureMessage(code, phase),
    requestIdentity: "",
    responseIdentity: "",
  };
}

function allowlistedCaseChildFailureCode(value, fallback) {
  const code = String(value || "");
  const allowed = new Set([
    "API_ASSERTION_FAILED", "BROWSER_CLOSE_FAILED", "CALLBACK_CAPTURE_ERROR", "CAPTURE_ERROR",
    "CASE_CHILD_ADAPTER_BOOTSTRAP_FAILED", "CASE_CHILD_PREFLIGHT_FAILED",
    "CASE_CHILD_RUNNER_PROVENANCE_FAILED", "CASE_CHILD_RUNTIME_BOOTSTRAP_FAILED",
    "CASE_CHILD_SECRET_RELEASE_FAILED", "CASE_CHILD_SUMMARY_BUILD_FAILED",
    "CASE_CHILD_SUMMARY_SERIALIZE_FAILED", "CASE_EXECUTION_FAILED", "CASE_RUNTIME_CLEANUP_FAILED",
    "CHILD_PROMISE_REJECTED", "CHILD_TIMEOUT", "CLASSIFICATION_MULTIPLE",
    "CLASSIFICATION_UNCLASSIFIED", "CROSS_ACTION_LEAK", "DOM_ASSERTION_FAILED", "INPUT_INVALID",
    "INVOCATION_LEDGER_MISSING", "INVOCATION_MEMBERSHIP_MISSING",
    "INVOCATION_PROJECTION_MISMATCH", "INVOCATION_STALE", "LIFECYCLE_FINALIZATION_FAILED",
    "REDIRECT_CHAIN_MISMATCH", "REDIRECT_PARENT_MISSING", "REDIRECT_PARENT_WRONG",
    "REQUEST_DUPLICATE", "REQUEST_FAILED", "REQUEST_IDENTITY_MISSING", "REQUEST_KIND_INVALID",
    "REQUEST_LIFECYCLE_EVALUATOR_FAILED", "REQUEST_LIFECYCLE_FAILED",
    "REQUEST_LIFECYCLE_INVALID", "RESOURCE_TYPE_MISSING",
    "RESPONSE_DUPLICATE", "RESPONSE_IDENTITY_MISMATCH", "RESPONSE_IDENTITY_MISSING",
    "RESPONSE_MISSING", "RESPONSE_REQUEST_UNKNOWN", "SECRET_ARTIFACT_INTEGRITY_FAILED",
  ]);
  return allowed.has(code) ? code : fallback;
}

function allowlistedCaseChildFailurePhase(value) {
  const phase = String(value || "");
  const allowed = new Set([
    "adapter-bootstrap", "api-assertion", "browser-close", "case-child-preflight",
    "case-cleanup", "case-execution", "dom-assertion", "lifecycle-finalization",
    "request-lifecycle-evaluation", "runner-provenance", "runtime-bootstrap",
    "secret-release", "summary-build", "summary-serialize",
  ]);
  return allowed.has(phase) ? phase : "case-execution";
}

function caseChildFailureClassForCode(code) {
  if (code.startsWith("REQUEST_") || code.startsWith("RESPONSE_") ||
      code.startsWith("INVOCATION_") || code === "CAPTURE_ERROR" ||
      code.startsWith("CLASSIFICATION_") || code.startsWith("REDIRECT_") ||
      code === "CROSS_ACTION_LEAK" || code === "RESOURCE_TYPE_MISSING") {
    return "request-lifecycle-failure";
  }
  if (code.includes("CLEANUP") || code.includes("SECRET") || code.includes("CLOSE")) {
    return "case-cleanup-failure";
  }
  if (code.includes("PREFLIGHT") || code.includes("BOOTSTRAP") ||
      code.includes("PROVENANCE") || code.includes("SUMMARY")) {
    return "case-child-finalization-failure";
  }
  return "case-execution-failure";
}

function caseFailureSite(stage, error) {
  const message = String(error?.message || "");
  const reasons = [
    ["return-timeout", "EVT owned runtime"],
    ["return-range", "EVT runtime outside owned range"],
    ["return-evidence", "EVT session"],
    ["return-counters", "EVT runtime counters"],
    ["file-evidence", "EVT file restoration"],
    ["timeline-identity", "EVT-004 post-cleanup runtime state identity differs"],
    ["state-return", "authoritative state cleanup restoration failed"],
    ["unexpected-state", "cleanup/readback left authoritative state changed"],
    ["address-location", "source address outside authorized"],
    ["address-owner", "source address capture changed"],
    ["address-key", "source address in observation key"],
    ["observation-integrity", "invalid original semantic observation digest"],
    ["projection", "endpoint response projection failed"],
    ["response-timeout", "action response barrier timeout"],
    ["body-incomplete", "registered response body evidence incomplete"],
    ["snapshot-timeout", "pending request snapshot timeout"],
    ["quiet-timeout", "network quiet timeout"],
  ];
  const reason = reasons.find(([, marker]) => message.includes(marker))?.[0] || "unclassified";
  const sites = [...String(error?.stack || "").matchAll(
    /\/scripts\/internal\/(v390_ui_case_runtime|v390_ui_native_adapter|v390_ui_exact_oracle_runtime|v390_ui_exact_event_oracle_evaluator|run_v390_ui_native_exact_cases)\.mjs:(\d+):(\d+)/g,
  )].slice(0, 4).map(([, module, line, column]) => ({ module, line: Number(line), column: Number(column) }));
  return { stage, reason, sites };
}

function genericCaseChildFailureMessage(code, phase) {
  return `case child failure ${code} at ${phase}`;
}

function structuredCaseChildFailure({
  failureClass,
  phase,
  code,
  message,
  requestLifecycleEvaluation = null,
}) {
  const error = new Error(String(message || "case child failure"));
  error.failureClass = String(failureClass || "case-failure");
  error.failurePhase = String(phase || "case-execution");
  error.failureCode = String(code || "CASE_EXECUTION_FAILED");
  if (requestLifecycleEvaluation) {
    error.requestLifecycleEvaluation = structuredClone(requestLifecycleEvaluation);
  }
  return error;
}

function contractCaseChildCleanupAttestation({ primaryFailure, cleanupFailure }) {
  const pass = !cleanupFailure;
  return {
    schema: "media-server.v390-ui-case-cleanup-attestation.v1",
    pass,
    primaryFailurePresent: Boolean(primaryFailure),
    primaryFailurePreserved: Boolean(primaryFailure),
    caseRuntimeRestoreAttempted: true,
    caseRuntimeRestored: !cleanupFailure,
    browserCloseAttempted: false,
    browserContextClosed: true,
    cleanupEntryCount: 1,
    failureCode: pass ? "" : "CASE_RUNTIME_CLEANUP_FAILED",
  };
}

function caseChildFinalCleanupAttestation(base, primaryFailure, cleanupFailure, additionalFailures) {
  const finalizationFailure = additionalFailures.length > 0;
  const pass = base?.pass === true && !cleanupFailure && !finalizationFailure;
  return {
    schema: "media-server.v390-ui-case-cleanup-attestation.v1",
    pass,
    primaryFailurePresent: Boolean(primaryFailure || base?.primaryFailurePresent),
    primaryFailurePreserved: Boolean(primaryFailure || base?.primaryFailurePreserved),
    caseRuntimeRestoreAttempted: base?.caseRuntimeRestoreAttempted !== false,
    caseRuntimeRestored: pass && base?.caseRuntimeRestored !== false,
    browserCloseAttempted: Boolean(base?.browserCloseAttempted),
    browserContextClosed: base?.browserContextClosed === true,
    cleanupEntryCount: Number(base?.cleanupEntryCount ?? 0),
    failureCode: pass
      ? ""
      : allowlistedCaseChildFailureCode(
          cleanupFailure?.failureCode || additionalFailures[0]?.failureCode || base?.failureCode,
          "CASE_RUNTIME_CLEANUP_FAILED",
        ),
  };
}

function assertContractSecretsAbsent(serialized) {
  assert(typeof serialized === "string", "contract serialized summary is invalid");
  assert(!caseChildContractSecretCanaries.some(secret => serialized.includes(secret)),
    "serialized value contains a retained runtime secret");
}

function caseChildSourceBinding() {
  if (!caseChildImplementationBinding) throw caseChildSourceBindingFailure ||
    new Error("case child implementation source binding is unavailable");
  const sourceBuildPath = buildPath || (options.contractCaseChildBuildBinding
    ? resolveRootOrAbsolute(options.buildPath)
    : "");
  return {
    baselineSourceCommitSha: verificationRebaseBaselineSourceCommit,
    verificationCommitSha: caseChildImplementationBinding.verificationCommitSha,
    verificationBranch: caseChildImplementationBinding.verificationBranch,
    runnerSchema: "media-server.v390-ui-canonical-parent.v1",
    manifestSha256: sha256Text(stableJson(manifest)),
    implementationFiles: structuredClone(caseChildImplementationBinding.implementationFiles),
    implementationSha256: caseChildImplementationBinding.implementationSha256,
    buildSha256: sourceBuildPath && fs.existsSync(sourceBuildPath)
      ? sha256File(sourceBuildPath)
      : "",
  };
}

function writeContractCaseChildParentInvocation() {
  const target = path.join(outputDir, "parent-invocation.json");
  const value = {
    schema: "media-server.v390-ui-canonical-parent-child-invocation.v1",
    caseId: options.caseId,
    argv: {
      caseChildCount: process.argv.filter(value => value === "--case-child").length,
      caseIds: [options.caseId],
      manifest: resolveRootOrAbsolute(options.manifest),
      outputDir,
      httpBase: options.httpBase,
      roleStateMap: resolveRootOrAbsolute(options.roleStateMap),
      serverLog: resolveRootOrAbsolute(options.serverLog),
      runtimeDescriptor: resolveRootOrAbsolute(options.runtimeDescriptor),
      buildPath: resolveRootOrAbsolute(options.buildPath),
    },
    env: {
      roleSecretsSha256: sha256Text(process.env.MEDIA_SERVER_V390_UI_ROLE_SECRETS || ""),
      runtimeCanarySha256: sha256Text(process.env.MEDIA_SERVER_V390_PARENT_RUNTIME_CANARY || ""),
    },
  };
  fs.writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
    flag: "wx",
  });
}

function precomputeCaseChildImplementationBinding() {
  const verificationCommitSha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: rootDir,
    encoding: "utf8",
  }).trim();
  assert(/^[0-9a-f]{40}$/.test(verificationCommitSha),
    "case child verification commit SHA is invalid");
  const verificationBranch = execFileSync("git", ["branch", "--show-current"], {
    cwd: rootDir,
    encoding: "utf8",
  }).trim();
  assert(verificationBranch, "case child verification branch is invalid");
  const implementationFiles = Object.fromEntries(
    Object.entries(caseChildImplementationFiles).map(([name, relativePath]) => [
      name,
      { path: relativePath, sha256: sha256File(path.join(rootDir, relativePath)) },
    ]),
  );
  return Object.freeze({
    verificationCommitSha,
    verificationBranch,
    implementationFiles: Object.freeze(implementationFiles),
    implementationSha256: sha256Text(stableJson(implementationFiles)),
  });
}

function fallbackCaseChildSourceBinding() {
  let verificationCommitSha = caseChildImplementationBinding?.verificationCommitSha || "";
  if (!verificationCommitSha) {
    try {
      verificationCommitSha = execFileSync("git", ["rev-parse", "HEAD"], {
        cwd: rootDir,
        encoding: "utf8",
      }).trim();
    } catch {
      verificationCommitSha = "0000000000000000000000000000000000000000";
    }
  }
  return {
    baselineSourceCommitSha: verificationRebaseBaselineSourceCommit,
    verificationCommitSha,
    verificationBranch: caseChildImplementationBinding?.verificationBranch || "unknown",
    runnerSchema: "media-server.v390-ui-canonical-parent.v1",
    manifestSha256: sha256Text(stableJson(manifest)),
    implementationFiles: {},
    implementationSha256: "",
    buildSha256: "",
    provenanceComplete: false,
  };
}

function finalizeCaseChildAttempt({
  item,
  result = null,
  primaryFailure = null,
  cleanupFailure = null,
  requestLifecycleEvaluation = null,
  cleanupAttestation,
  actualBrowserExecution = false,
  executionStatus,
  startedAtMs,
  caseRuntimeHandle = null,
  contractFixtureMode = "",
  assertSerializedSecretsAbsent = null,
}) {
  const additionalFailures = [];
  let sourceBinding = null;
  let policyInputRef = null;
  if (contractFixtureMode === "source-binding-error") {
    caseChildSourceBindingFailure = new Error("contract source binding failure");
    caseChildImplementationBinding = null;
  }
  try {
    sourceBinding = caseChildSourceBinding();
  } catch {
    additionalFailures.push(structuredCaseChildFailure({
      failureClass: "case-child-runner-provenance-failure",
      phase: "runner-provenance",
      code: "CASE_CHILD_RUNNER_PROVENANCE_FAILED",
      message: "case child runner provenance failed",
    }));
    sourceBinding = fallbackCaseChildSourceBinding();
  }

  if (caseRuntimeHandle) {
    try {
      caseRuntimeHandle.assertSecretsAbsentFromArtifacts(outputDir);
    } catch {
      caseRuntimeHandle.removeTaintedArtifacts(outputDir);
      caseRuntimeHandle.assertSecretsAbsentFromArtifacts(outputDir);
      additionalFailures.push(structuredCaseChildFailure({
        failureClass: "secret-artifact-integrity-failure",
        phase: "case-cleanup",
        code: "SECRET_ARTIFACT_INTEGRITY_FAILED",
        message: "secret artifact integrity failed",
      }));
    }
  }

  if (options.caseChild && result?.screenshotPath) {
    try {
      deduplicateScreenshotArtifactAgainstTree(result, path.dirname(outputDir));
    } catch {
      additionalFailures.push(structuredCaseChildFailure({
        failureClass: "case-artifact-deduplication-failure",
        phase: "case-artifact-finalization",
        code: "CASE_ARTIFACT_DEDUPLICATION_FAILED",
        message: "case screenshot canonicalization failed",
      }));
    }
  }

  if (caseRuntimeHandle && result) {
    try {
      const policyInput = projectCasePolicyInput({
        item,
        result,
        runId: options.parentRunId,
      });
      const serializedPolicyInput = `${JSON.stringify(policyInput, null, 2)}\n`;
      caseRuntimeHandle.assertRetainedSecretsAbsentFromSerializedValue(serializedPolicyInput);
      const policyInputPath = path.join(outputDir, "policy-input.json");
      writeAtomicCaseArtifact(policyInputPath, serializedPolicyInput);
      policyInputRef = {
        schema: "media-server.v390-ui-case-policy-input-ref.v1",
        caseId: item.caseId,
        runId: options.parentRunId,
        path: policyInputPath,
        bytes: Buffer.byteLength(serializedPolicyInput),
        sha256: sha256File(policyInputPath),
      };
    } catch {
      additionalFailures.push(structuredCaseChildFailure({
        failureClass: "case-policy-input-failure",
        phase: "policy-input",
        code: "CASE_POLICY_INPUT_FAILED",
        message: "case Policy input materialization failed",
      }));
      policyInputRef = null;
    }
  }

  const effectiveCleanupAttestation = () => caseChildFinalCleanupAttestation(
    cleanupAttestation,
    primaryFailure,
    cleanupFailure,
    additionalFailures,
  );
  const summaryInput = () => ({
    item,
    result,
    primaryFailure,
    cleanupFailure,
    requestLifecycleEvaluation,
    additionalFailures,
    cleanupAttestation: effectiveCleanupAttestation(),
    actualBrowserExecution,
    policyInputRef,
    executionStatus,
    startedAtMs,
    finishedAtMs: Math.max(startedAtMs, Date.now()),
    sourceBinding,
  });
  let childSummary = null;
  try {
    if (contractFixtureMode === "summary-build-error") {
      throw new Error("contract summary build failure");
    }
    childSummary = buildCaseChildSummary(summaryInput());
  } catch {
    additionalFailures.push(structuredCaseChildFailure({
      failureClass: "case-child-summary-build-failure",
      phase: "summary-build",
      code: "CASE_CHILD_SUMMARY_BUILD_FAILED",
      message: "case child summary build failed",
    }));
    childSummary = buildMinimalCaseChildSummary(summaryInput());
  }

  let serialized = "";
  try {
    if (contractFixtureMode === "summary-serialize-error") {
      throw new Error("contract summary serialization failure");
    }
    serialized = serializeCaseChildSummary(childSummary);
  } catch {
    additionalFailures.push(structuredCaseChildFailure({
      failureClass: "case-child-summary-serialization-failure",
      phase: "summary-serialize",
      code: "CASE_CHILD_SUMMARY_SERIALIZE_FAILED",
      message: "case child summary serialization failed",
    }));
    childSummary = buildMinimalCaseChildSummary(summaryInput());
    serialized = serializeCaseChildSummary(childSummary);
  }
  const scanSerializedSummary = () => {
    if (caseRuntimeHandle) caseRuntimeHandle.assertRetainedSecretsAbsentFromSerializedValue(serialized);
    if (assertSerializedSecretsAbsent) assertSerializedSecretsAbsent(serialized);
  };
  const rebuildIndependentSummaryAfterScanFailure = () => {
    if (!additionalFailures.some(error =>
      error?.failureCode === "CASE_CHILD_SUMMARY_SERIALIZE_FAILED")) {
      additionalFailures.push(structuredCaseChildFailure({
        failureClass: "case-child-summary-serialization-failure",
        phase: "summary-serialize",
        code: "CASE_CHILD_SUMMARY_SERIALIZE_FAILED",
        message: "case child serialized secret scan failed",
      }));
    }
    childSummary = buildMinimalCaseChildSummary(summaryInput());
    serialized = serializeCaseChildSummary(childSummary);
    try {
      scanSerializedSummary();
    } catch {
      // 독립 최소 요약은 allowlist metadata만 포함하므로 scanner 고장도 tainted bytes를 쓰거나 요약 시도를 막지 못한다.
    }
  };
  try {
    scanSerializedSummary();
  } catch {
    rebuildIndependentSummaryAfterScanFailure();
  }

  if (caseRuntimeHandle || contractFixtureMode === "release-secrets-error") {
    try {
      if (contractFixtureMode === "release-secrets-error") {
        throw new Error("contract secret release failure");
      }
      caseRuntimeHandle.releaseSecrets();
    } catch {
      additionalFailures.push(structuredCaseChildFailure({
        failureClass: "case-child-secret-release-failure",
        phase: "secret-release",
        code: "CASE_CHILD_SECRET_RELEASE_FAILED",
        message: "case child secret release failed",
      }));
      childSummary = buildMinimalCaseChildSummary(summaryInput());
      serialized = serializeCaseChildSummary(childSummary);
      try {
        scanSerializedSummary();
      } catch {
        rebuildIndependentSummaryAfterScanFailure();
      }
    } finally {
      caseRuntimeSecretScanComplete = true;
    }
  }

  try {
    writeCaseChildSummaryAtomic(summaryPath, serialized);
    if (item.caseId === "EVT-001" && childSummary.result === "PASS" && !contractFixtureMode) {
      caseRuntimeHandle.publishSessionReturn();
    }
  } catch {
    console.error(caseChildInfraFatalMarker);
    return caseChildInfraFatalExitCode;
  }
  printCaseChildSummary(childSummary, summaryPath);
  return childSummary.result === "PASS" ? 0 : 1;
}

function buildMinimalCaseChildSummary(input) {
  const primaryEntry = caseChildFailureEntry(
    input.primaryFailure || input.cleanupFailure || input.additionalFailures[0],
  );
  const failureCensus = caseChildFailureCensus({
    primaryFailure: input.primaryFailure,
    cleanupFailure: input.cleanupFailure,
    requestLifecycleEvaluation: null,
    additionalFailures: input.additionalFailures,
  }).map(entry => ({
    failureClass: caseChildFailureClassForCode(
      allowlistedCaseChildFailureCode(entry.code, "CASE_EXECUTION_FAILED"),
    ),
    phase: allowlistedCaseChildFailurePhase(entry.phase),
    code: allowlistedCaseChildFailureCode(entry.code, "CASE_EXECUTION_FAILED"),
    message: genericCaseChildFailureMessage(
      allowlistedCaseChildFailureCode(entry.code, "CASE_EXECUTION_FAILED"),
      allowlistedCaseChildFailurePhase(entry.phase),
    ),
    requestIdentity: "",
    responseIdentity: "",
  }));
  const startedAtMs = Number.isSafeInteger(input.startedAtMs) ? input.startedAtMs : Date.now();
  const finishedAtMs = Number.isSafeInteger(input.finishedAtMs)
    ? Math.max(startedAtMs, input.finishedAtMs)
    : Math.max(startedAtMs, Date.now());
  const caseId = String(input.item?.caseId || options.caseId || "UNKNOWN-000");
  return {
    schema: "media-server.v390-ui-case-child.v1",
    result: "FAIL",
    executionStatus: "case-child-finalization-failed",
    releaseEvidenceEligible: false,
    policyV4Qualification: "not-eligible-single-case-child",
    uiFulltestPass: false,
    actualBrowserExecution: input.actualBrowserExecution === true,
    sourceBinding: input.sourceBinding && typeof input.sourceBinding === "object"
      ? structuredClone(input.sourceBinding)
      : fallbackCaseChildSourceBinding(),
    selection: { caseId, selectedIds: [caseId], selected: 1 },
    counts: {
      selected: 1,
      attempted: 1,
      pass: 0,
      fail: 1,
      notRun: 0,
      unsupported: 0,
      runnerAbort: 0,
    },
    case: {
      caseId,
      featureId: String(input.item?.featureId || ""),
      status: "FAIL",
      failureClass: primaryEntry.failureClass,
      failurePhase: primaryEntry.phase,
      failureCode: primaryEntry.code,
      failureMessage: primaryEntry.message,
      failureCensus,
      requestLifecycleEvaluation: null,
      cleanupAttestation: input.cleanupAttestation ? structuredClone(input.cleanupAttestation) : {
        schema: "media-server.v390-ui-case-cleanup-attestation.v1",
        pass: false,
        primaryFailurePresent: Boolean(input.primaryFailure),
        primaryFailurePreserved: Boolean(input.primaryFailure),
        caseRuntimeRestoreAttempted: false,
        caseRuntimeRestored: false,
        browserCloseAttempted: false,
        browserContextClosed: false,
        cleanupEntryCount: null,
        failureCode: failureCensus[0]?.code || "CASE_EXECUTION_FAILED",
      },
    },
    timing: {
      startedAtMs,
      finishedAtMs,
      durationMs: finishedAtMs - startedAtMs,
      startedAt: new Date(startedAtMs).toISOString(),
      finishedAt: new Date(finishedAtMs).toISOString(),
    },
  };
}

function serializeCaseChildSummary(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function writeCaseChildSummaryAtomic(filePath, serialized) {
  return writeAtomicCaseArtifact(filePath, serialized);
}

function writeAtomicCaseArtifact(filePath, serialized) {
  assert(!/rtsps?:\/\//i.test(serialized), "source address in child artifact");
  const directory = path.dirname(filePath);
  const metadata = fs.statSync(directory);
  if (!metadata.isDirectory() || fs.existsSync(filePath)) {
    throw new Error("case child summary target is invalid");
  }
  const temporaryPath = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`,
  );
  let descriptor = null;
  try {
    descriptor = fs.openSync(temporaryPath, "wx", 0o600);
    fs.writeFileSync(descriptor, serialized, "utf8");
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = null;
    if (fs.existsSync(filePath)) throw new Error("case child summary target already exists");
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    if (descriptor !== null) {
      try { fs.closeSync(descriptor); } catch {}
    }
    try {
      if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    } catch {}
    throw error;
  }
}

function projectCasePolicyInput({ item, result, runId }) {
  assert(typeof runId === "string" && runId, "case Policy input parent run ID is missing");
  const value = {
    schema: "media-server.v390-ui-case-policy-input.v1",
    caseId: item.caseId,
    runId,
    result: {
      caseId: item.caseId,
      featureId: String(result?.featureId || item.featureId || ""),
      status: result?.status,
      dispatch: String(result?.dispatch || ""),
      manualIntervention: result?.manualIntervention,
      actualBrowserExecution: result?.actualBrowserExecution,
      requested: result?.requested ? structuredClone(result.requested) : null,
      observed: result?.observed ? structuredClone(result.observed) : null,
      visibleAssertion: result?.visibleAssertion ? structuredClone(result.visibleAssertion) : null,
      visualMeasurement: result?.visualMeasurement ? structuredClone(result.visualMeasurement) : null,
      visualExpectedCase: result?.visualExpectedCase ? structuredClone(result.visualExpectedCase) : null,
      screenshotPath: String(result?.screenshotPath || ""),
      tracePath: String(result?.tracePath || ""),
      ...(["EVT-001", "EVT-004"].includes(item.caseId) && result?.status === "PASS"
        ? { traceSha256: sha256File(result.tracePath) } : {}),
      browserConsolePath: String(result?.browserConsolePath || ""),
      cleanupAttestation: result?.cleanupAttestation ? structuredClone(result.cleanupAttestation) : null,
      requestLifecycleEvaluation: result?.requestLifecycleEvaluation
        ? structuredClone(result.requestLifecycleEvaluation) : null,
    },
  };
  assert(["PASS", "FAIL"].includes(value.result.status), "case Policy input status is invalid");
  if (value.result.status === "PASS") {
    assert(value.result.actualBrowserExecution === true && value.result.manualIntervention === false &&
      value.result.requested && value.result.observed && value.result.visualMeasurement &&
      value.result.screenshotPath && value.result.tracePath && value.result.browserConsolePath,
    "PASS case Policy input is incomplete");
  }
  return value;
}

function printCaseChildSummary(value, filePath) {
  console.log("== v3.9.0 exact native UI case child ==");
  console.log(`- result: ${value.result}`);
  console.log(`- caseId: ${value.case.caseId}`);
  console.log(`- attempted: ${value.counts.attempted}`);
  console.log(`- pass: ${value.counts.pass}`);
  console.log(`- fail: ${value.counts.fail}`);
  console.log(`- summaryPath: ${filePath}`);
}

function safeCaseChildFailureMessage(error) {
  return String(error instanceof Error ? error.message : (error || "case execution failed"))
    .replace(/(?:https?|rtsp|rtsps):\/\/[^\s,;)]+/ig, "[redacted-url]")
    .replace(/\b(?:password|credential|secret|token|cookie|authorization)\s*[=:]\s*[^\s,;]+/ig,
      "[redacted-sensitive-material]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
}

async function executeCase(item, adapter, roleStateMap, serverLogPath) {
  const screenshotPath = path.join(screenshotsDir, `${item.caseId}.png`);
  const tracePath = path.join(tracesDir, `${item.caseId}.trace.json`);
  const consolePath = path.join(logsDir, `${item.caseId}.browser-console.json`);
  const requested = canonicalRequestedProjection(item);
  const trace = {
    schema: "media-server.v390-ui-native-interaction-trace.v2",
    caseId: item.caseId,
    featureId: item.featureId,
    dispatch: "playwright-native",
    requested,
    observed: null,
    navigation: null,
    setup: [],
    inputs: traceSafeWorkflowInputs(item.workflow.inputs),
    actions: [],
    completionEvents: [],
    rawPrimaryObservations: [],
    expectedResults: structuredClone(item.workflow.expectedResults),
    cleanup: [],
  };
  const retainTrace = ({ failure = false } = {}) => {
    let projection;
    try {
      projection = projectInteractionTrace(trace, {
        caseId: item.caseId, accountRole: item.accountRole,
        actionId: item.oracle.primaryActionId, httpBase: options.httpBase,
      });
    } catch (error) {
      if (!failure) throw error;
      // 잘못된 키나 손상된 원본을 정상 증거로 다시 봉인하지 않는다.
      writeJson(tracePath, {
        caseId: item.caseId, failureSites: trace.failureSites, status: "FAIL",
        projectionFailure: caseFailureSite("trace-projection", error),
      });
      return;
    }
    writeJson(tracePath, projection.retained);
    if (projection.denied && !failure) throw new Error("source address outside authorized DOM observation");
    return projection.retained;
  };
  const runtimeState = new Map();
  let caseContext = null;
  let storageStatePath = "";
  let browser = null;
  let browserContextCreated = false;
  let caseResult = null;
  let primaryFailure = null;
  let cleanupFailure = null;
  let browserCloseFailure = null;
  let lifecycleFinalizationFailure = null;
  let requestLifecycleFailure = null;
  let requestLifecycleEvaluation = null;
  let requestLifecycleEvaluationAttempted = false;
  let requestLifecycleSealAttempted = false;
  let browserCloseAttempted = false;
  let failureLifecycleEvidence = null;
  let executionPhase = "prepare-case";
  const evaluateRequestLifecycleAfterClose = () => {
    if (requestLifecycleEvaluationAttempted) return requestLifecycleEvaluation;
    requestLifecycleEvaluationAttempted = true;
    try {
      requestLifecycleEvaluation = evaluateClosedCaseRequestLifecycle(browser);
      trace.requestLifecycleEvaluation = structuredClone(requestLifecycleEvaluation);
      if (requestLifecycleEvaluation.status !== "PASS") {
        throw structuredCaseChildFailure({
          failureClass: "request-lifecycle-failure",
          phase: "request-lifecycle-evaluation",
          code: "REQUEST_LIFECYCLE_FAILED",
          message: "request lifecycle evaluation failed",
          requestLifecycleEvaluation,
        });
      }
      return requestLifecycleEvaluation;
    } catch (error) {
      if (error?.requestLifecycleEvaluation) {
        requestLifecycleEvaluation = structuredClone(error.requestLifecycleEvaluation);
      }
      requestLifecycleFailure = error?.failureCode
        ? error
        : structuredCaseChildFailure({
            failureClass: "request-lifecycle-failure",
            phase: "request-lifecycle-evaluation",
            code: "REQUEST_LIFECYCLE_EVALUATOR_FAILED",
            message: "request lifecycle evaluator failed",
          });
      throw requestLifecycleFailure;
    }
  };
  try {
    caseContext = await caseRuntime.prepareCase(item);
    executionPhase = "expected-fixture-digest";
    assertExpectedFixtureDigestBeforeBrowser(item, caseContext);
    storageStatePath = caseContext.primaryRoleStatePath ||
      resolveRoleState(item.accountRole, roleStateMap);
    executionPhase = "browser-open";
    const descriptor = options.runtimeDescriptor
      ? JSON.parse(fs.readFileSync(resolveRootOrAbsolute(options.runtimeDescriptor),"utf8")) : null;
    const windowKind=uiWindows.get(item.caseId);
    const initialEffects=windowKind && descriptor?await caseRuntime.observeEffects(item,caseContext):null;
    browser = await adapter.openPage({
      httpBase: options.httpBase,
      pagePath: item.actions[0].semanticCompletion.navigationBinding?.requestedPath ||
        item.screenRoute,
      timeoutMs: options.timeoutMs,
      width: item.viewport.width,
      height: item.viewport.height,
      storageStatePath,
      sourcesPath: descriptor?.registrySeedPayloadPaths?.sources || "",
      responseOwner: {username:descriptor?.auth?.usernames?.[item.accountRole],runId:descriptor?.runId},
      colorScheme: item.theme,
      caseId: item.caseId,
      navigationCorrelationId: "",
      navigationInvocationId: item.actions[0].semanticCompletion.navigationBinding?.invocationId || "",
      onRuntimeSecret: ({ kind, value }) =>
        caseRuntime.registerObservedSecret(item, caseContext, kind, value),
    });
    browserContextCreated = true;
    trace.navigation = structuredClone(browser.navigation);
    executionPhase = "browser-case-execution";
    await executeWorkflowSetup(item, storageStatePath, roleStateMap, caseRuntime, caseContext, trace);
    assert(item.oracle.allowedStatuses.includes(browser.navigation.status),
      `${item.caseId} navigation status ${browser.navigation.status} not in ${item.oracle.allowedStatuses.join(",")}`);
    await waitForIntegrationReady(browser, item);
    const initialSnapshot = await browser.snapshot("body");
    // 다음 문서로 이동한 뒤에는 진입 당시의 로그인 폼을 증명할 수 없다. 입력값은 수집하지 않는다.
    let controlObservation;
    if(item.caseId==="AUTH-036"){
      const selector='[data-testid="auth-login-form"]';
      const form=await browser.snapshot(selector);
      controlObservation={selector,count:form.candidateCount,visible:form.visible,
        ...await browser.evaluate('(() => {const f=document.querySelector('+JSON.stringify(selector)+');'+
          'return {path:location.pathname,action:new URL(f.action).pathname,method:f.method}})()')};
      checkControlObservation(item.caseId,controlObservation);
    }
    const initialContext=await attestInitialRouteSettlingContext(browser, item, runtimeState);
    if(item.caseId==="AUTH-033"){
      const selector='[data-testid="auth-invite-setup-form"]';
      const form=await browser.snapshot(selector);
      controlObservation={entry:{selector,count:form.candidateCount,visible:form.visible,
        status:browser.navigation.status,accountRole:initialContext.accountRole,path:initialContext.screenRoute,
        ...await browser.evaluate('(() => {const f=document.querySelector('+JSON.stringify(selector)+');'+
          'return {action:new URL(f.action).pathname,method:f.method}})()')}};
    }
    if (item.workflow.primaryControl.applicability === "not-applicable") {
      await observePrimaryControlContext(browser, item, requested, runtimeState);
    }
    const initialAction = item.actions[0];
    const initialCompletionAction = semanticCompletionAction(initialAction, item);
    const initialCompletion = evaluateCompletionOracle({
      action: initialCompletionAction,
      after: initialSnapshot,
      navigation: browser.navigation,
      allowedStatuses: item.oracle.allowedStatuses,
      networkResponses: browser.networkEntries(),
      semanticReadback: semanticReadbackEvidence(initialAction, initialCompletionAction, null, initialSnapshot),
    });
    assertCompletionEvidence(initialCompletion, item.caseId);
    assert(initialCompletion.pass, `${item.caseId} navigation completion failed: ${initialCompletion.reason}`);
    trace.completionEvents.push(initialCompletion);
    if (item.disposition === "negative-route") {
      trace.actions.push({
        ...initialCompletionAction,
        executedKind: "navigate-negative",
        status: "PASS",
        observedStatus: browser.navigation.status,
      });
      trace.rawPrimaryObservations.push(makeRawPrimaryObservation({
        actionEvidence: initialCompletionAction,
        after: initialSnapshot,
        navigation: browser.navigation,
        networkEntries: browser.networkEntries(),
        semanticReadback: initialCompletion.semanticReadback,
      }));
      const initialRoutePlan = runtimeState.get("__initialRouteSettling").plan;
      const actionLedgerStart = await browser.beginActionNavigationLedger({
        actionId: initialCompletionAction.actionId,
        correlationId: initialCompletionAction.correlationId,
        sourceRoute: initialRoutePlan.actionSource.route,
        sourceSelector: "body",
        expectedSourceVisible: true,
      });
      runtimeState.set("__primaryActionLedgerStart", actionLedgerStart);
      runtimeState.set("__primaryNavigationLifecycleStart",
        actionLedgerStart.navigationCheckpoint);
      const primaryContext = await browser.beginRequestActionOwnership({
        phase: "primary-action",
        actionId: initialCompletionAction.actionId,
        correlationId: initialCompletionAction.correlationId,
        ownershipKind: "primary-action",
      });
      await browser.endRequestActionOwnership(primaryContext);
      browser.attestRequestActionOwnershipPhase({
        phase: "primary-action",
        actionId: initialCompletionAction.actionId,
        ownershipMode: "initial-negative-navigation-ended-before-attestation",
      });
      browser.attestRequestActionOwnershipPhase({
        phase: "independent-readback",
        actionId: "",
        ownershipMode: "not-applicable-negative-route",
      });
    } else {
      for (const action of item.actions.slice(1)) {
        if (action.kind === "wait-visible") {
          let waitSelector = action.selector;
          if (["#liveAllStop", "#liveSaveLayoutPreference"].includes(waitSelector)) {
            const details = await browser.snapshot("details.workspace-actions");
            if (details.exists && !details.open) {
              await browser.click("details.workspace-actions > summary");
              trace.setup.push({
                kind: "open-client-workspace-actions",
                selector: "details.workspace-actions > summary",
                status: "PASS",
              });
            }
          }
          if (item.workflow.workflowClass === "persisted-mutation") {
            const persistedAction = item.actions.find(candidate => candidate.kind === "execute-persisted-action");
            assert(persistedAction, `${item.caseId} persisted action missing after wait-visible`);
            const lifecycle = await preparePersistedUiLifecycle(
              browser,
              item,
              persistedAction,
              caseRuntime,
              caseContext,
            );
            if(ruleControls[item.caseId]?.kind==="numeric-validation"){
              controlObservation=[];
              for(const {selector,original,label,min,max,invalid} of numericRuleFields(item.caseId,item)){
                const start=browser.networkEntries().length;
                const sample=()=>browser.evaluate("(() => { const e=document.querySelector("+JSON.stringify(selector)+");"+
                  "return {value:e.value,min:e.min,max:e.max,step:e.step,valid:e.validity.valid}; })()");
                const row={selector,original:(await sample()).value,accepted:[],denied:[]};
                assert(row.original===original,"numeric input differs before validation");
                try{
                  for(const value of [min,...(max?[max]:[])]){
                    await browser.fill(selector,value);row.accepted.push(await sample());
                  }
                  for(const value of invalid){
                    await browser.fill(selector,value);
                    const state=await sample();
                    await browser.click("#opsRulesComposerSave");
                    const status=await browser.snapshot("#opsRulesStatus");
                    const text=await browser.evaluate("document.querySelector('#opsRulesStatus').innerText");
                    const expected=value==="2.5"?label+"은(는) 정수여야 합니다.":label;
                    row.denied.push({...state,visible:status.visible,label:text.includes(expected)?expected:null});
                  }
                }finally{
                  await browser.fill(selector,original);
                  await browser.confirmField(selector,original);
                }
                row.restored=await sample();
                row.requests=browser.networkEntries().slice(start).filter(e=>e.phase==="request-start" &&
                  ["POST","PUT","PATCH","DELETE"].includes(e.method)).map(e=>e.requestId);
                controlObservation.push(row);
              }
              checkControlObservation(item.caseId,controlObservation);
            }
            if(item.caseId==="RULE-069"){
              // 등록된 저장에 앞서 실제 편집기의 거부와 요청 부재를 확인한 뒤 선택값을 돌린다.
              const selector="#opsEventRuleCooldownInput";
              const value=()=>browser.evaluate("document.querySelector('#opsEventRuleCooldownInput').value");
              const original=await value(), start=browser.networkEntries().length;
              const validity=()=>browser.evaluate("(() => { const el=document.querySelector('#opsEventRuleCooldownInput');"+
                "return [el.value,el.min,el.step,el.validity.rangeUnderflow,el.validity.stepMismatch,el.validity.valid] })()");
              const samples=[];
              for(const input of ["0","500","-1"]){
                await browser.fill(selector,input);
                samples.push(await validity());
              }
              const invalid=await value();
              await browser.click("#opsRulesComposerSave");
              const status=await browser.snapshot("#opsRulesStatus");
              const rejected=await browser.evaluate(
                "document.querySelector('#opsRulesStatus').innerText.includes('재알림 대기')");
              await browser.fill(selector,original);
              await browser.confirmField(selector,original);
              const requests=browser.networkEntries().slice(start).filter(e=>e.phase==="request-start" &&
                ["POST","PUT","PATCH","DELETE"].includes(e.method)).map(e=>e.requestId);
              samples.push(await validity());
              controlObservation={selector,original,invalid,rejected,statusVisible:status.visible,restored:await value(),samples,requests};
              checkControlObservation(item.caseId,controlObservation);
            }
            runtimeState.set("__persistedUiLifecycle", lifecycle);
            trace.setup.push({ kind: "prepare-persisted-ui-lifecycle", ...lifecycle, status: "PASS" });
            waitSelector = lifecycle.selector;
          } else if (item.workflow.workflowClass === "form-submit") {
            const submitAction = item.actions.find(candidate => candidate.kind === "submit-form");
            assert(submitAction, `${item.caseId} form submit action missing after wait-visible`);
            const lifecycle = await prepareFormSubmitUiLifecycle(
              browser,
              item,
              submitAction,
              caseRuntime,
              caseContext,
            );
            runtimeState.set("__formSubmitUiLifecycle", lifecycle);
            trace.setup.push({ kind: "prepare-form-submit-ui-lifecycle", ...lifecycle, status: "PASS" });
            waitSelector = lifecycle.submitSelector;
          } else if (["RULE-002", "RULE-003"].includes(item.caseId)) {
            const modeControl = item.caseId === "RULE-002" ? "#opsAddEventRuleBtn" : "#opsAddProfileBtn";
            await browser.click(modeControl);
            trace.setup.push({
              kind: "select-rule-catalog-mode",
              selector: modeControl,
              mode: item.caseId === "RULE-002" ? "event-rule" : "profile",
              status: "PASS",
            });
          } else if (["RULE-010", "RULE-013"].includes(item.caseId)) {
            const recordId = item.caseId === "RULE-010" ? "9301" : "9304";
            const recordSelector = `[data-ops-rule-action="view-va"][data-ops-rule-id=${JSON.stringify(recordId)}]`;
            await browser.click("#opsAddVaRuleBtn");
            await browser.waitForSelector(recordSelector);
            await browser.click(recordSelector);
            await browser.waitForSelector("#opsRulesComposerEdit");
            await browser.click("#opsRulesComposerEdit");
            trace.setup.push({
              kind: "open-rule-read-model",
              selector: recordSelector,
              mode: "va-rule",
              detailMode: "edit",
              recordId,
              status: "PASS",
            });
          } else if (item.caseId === "RULE-021") {
            const recordId = "9207";
            const recordSelector = `[data-ops-rule-action="view-event-template"][data-ops-rule-id=${JSON.stringify(recordId)}]`;
            await browser.click("#opsAddEventRuleBtn");
            await browser.waitForSelector(recordSelector);
            await browser.click(recordSelector);
            trace.setup.push({
              kind: "open-rule-read-model",
              selector: recordSelector,
              mode: "event-rule",
              detailMode: "view",
              recordId,
              status: "PASS",
            });
          } else if (item.caseId === "RULE-092") {
            await browser.evaluate(`(async () => {
              if (typeof openOpsRulesEditor !== 'function') throw new Error('product rules lifecycle function is unavailable');
              await openOpsRulesEditor('event-rule', 'new', '');
              const id = document.getElementById('opsEventRuleIdInput');
              if (!id) throw new Error('event-template ID input is unavailable');
              id.value = '9201';
              if (typeof opsRulesUpdateReviewLoop === 'function') opsRulesUpdateReviewLoop();
            })()`);
            trace.setup.push({
              kind: "prepare-validation-no-write",
              mode: "event-rule",
              duplicateId: "9201",
              status: "PASS",
            });
          } else if (["RULE-093", "RULE-094"].includes(item.caseId)) {
            const relationshipIdentity = ruleRelationshipFixtureIdentity(item.caseId);
            await browser.evaluate(`(async () => {
              if (typeof openOpsRulesEditor !== 'function') throw new Error('product rules lifecycle function is unavailable');
              await openOpsRulesEditor('va-rule', 'new', '');
              const relationshipIdentity = ${JSON.stringify(relationshipIdentity)};
              const channel = document.getElementById('opsVaRuleChannelSelect');
              const profile = document.getElementById('opsVaRuleProfileSelect');
              const template = document.getElementById('opsVaRuleTemplateSeedSelect');
              if (!channel || !profile || !template) throw new Error('VA relationship controls are unavailable');
              channel.value = relationshipIdentity.sourceId;
              if (${JSON.stringify(item.caseId)} === 'RULE-093') {
                profile.add(new Option('missing profile 9997', '9997'));
                template.add(new Option('missing template 9998', '9998'));
              }
              profile.value = ${JSON.stringify(item.caseId === "RULE-093" ? "9997" : "9694")};
              template.value = ${JSON.stringify(item.caseId === "RULE-093" ? "9998" : "9794")};
              if (typeof opsRulesUpdateReviewLoop === 'function') opsRulesUpdateReviewLoop();
            })()`);
            trace.setup.push({
              kind: "prepare-relationship-validation-no-write",
              mode: "va-rule",
              relationshipCase: item.caseId,
              status: "PASS",
            });
          } else if (item.caseId === "RULE-100") {
            const relationshipIdentity = ruleRelationshipFixtureIdentity(item.caseId);
            // 편집창을 열기 전 제품의 실제 검증 행을 해당 View로 한정한다.
            await browser.waitForSelector('#opsRulesValidationList article:has-text("PublishedView '+
              relationshipIdentity.viewId+'의 룰 priority")');
            controlObservation=await browser.evaluate('('+((viewId)=>{
              const rows=[...document.querySelectorAll('#opsRulesValidationList article')].filter(row=>
                row.querySelector('strong')?.innerText.includes('PublishedView '+viewId+'의 룰 priority'));
              if(rows.length!==1)throw new Error('missing or duplicate priority-conflict issue');
              const [row]=rows;
              return {visible:row.checkVisibility({visibilityProperty:true,opacityProperty:true}),
                kind:row.querySelector('.chip').innerText.trim(),title:row.querySelector('strong').innerText.trim(),
                detail:row.querySelector('p').innerText.trim()};
            }).toString()+')('+JSON.stringify(relationshipIdentity.viewId)+')');
            await browser.evaluate(`(async () => {
              if (typeof openOpsRulesEditor !== 'function') throw new Error('product rules lifecycle function is unavailable');
              await openOpsRulesEditor('va-rule', 'new', '');
              const relationshipIdentity = ${JSON.stringify(relationshipIdentity)};
              const id = document.getElementById('opsVaRuleIdInput');
              const channel = document.getElementById('opsVaRuleChannelSelect');
              const profile = document.getElementById('opsVaRuleProfileSelect');
              const template = document.getElementById('opsVaRuleTemplateSeedSelect');
              if (!id || !channel || !profile || !template) {
                throw new Error('VA priority-conflict controls are unavailable');
              }
              id.value = ${JSON.stringify("3920100")};
              channel.value = relationshipIdentity.sourceId;
              profile.value = ${JSON.stringify("9690")};
              template.value = ${JSON.stringify("9790")};
              if (typeof opsRulesUpdateReviewLoop === 'function') opsRulesUpdateReviewLoop();
            })()`);
            trace.setup.push({
              kind: "prepare-priority-conflict-no-write",
              mode: "va-rule",
              validRuleId: "98901",
              conflictRuleId: "3920100",
              priority: 0,
              status: "PASS",
            });
          } else if (item.caseId === "RULE-101") {
            const relationshipIdentity = ruleRelationshipFixtureIdentity(item.caseId);
            await browser.evaluate(`(async () => {
              if (typeof openOpsRulesEditor !== 'function') throw new Error('product rules lifecycle function is unavailable');
              await openOpsRulesEditor('va-rule', 'new', '');
              const relationshipIdentity = ${JSON.stringify(relationshipIdentity)};
              const id = document.getElementById('opsVaRuleIdInput');
              const channel = document.getElementById('opsVaRuleChannelSelect');
              const profile = document.getElementById('opsVaRuleProfileSelect');
              const template = document.getElementById('opsVaRuleTemplateSeedSelect');
              if (!id || !channel || !profile || !template) throw new Error('VA class-binding controls are unavailable');
              id.value = '9891';
              channel.value = relationshipIdentity.sourceId;
              profile.value = '9691';
              template.value = '9791';
              if (typeof opsRulesSetSelectedCategories !== 'function') throw new Error('product category selector is unavailable');
              opsRulesSetSelectedCategories('opsEventRuleClassChecks', ['person'], 'opsEventRuleClassesSummary', '객체를 선택하세요.');
              if (typeof opsRulesUpdateReviewLoop === 'function') opsRulesUpdateReviewLoop();
            })()`);
            trace.setup.push({
              kind: "prepare-class-binding-conflict-no-write",
              mode: "va-rule",
              profileId: "9691",
              templateId: "9791",
              analysisClasses: ["person"],
              status: "PASS",
            });
          } else if (item.caseId === "RULE-102") {
            await browser.evaluate(`(async () => {
              if (typeof openOpsRulesEditor !== 'function') throw new Error('product rules lifecycle function is unavailable');
              await openOpsRulesEditor('event-rule', 'new', '');
            })()`);
            trace.setup.push({
              kind: "prepare-review-loop-no-write",
              mode: "event-rule",
              selectedByPrimaryAction: "re-entry",
              status: "PASS",
            });
          }
          await browser.waitForSelector(waitSelector);
          if (item.caseId === "RULE-104") {
            const readinessUi = await browser.evaluate(`(() => {
              const link = document.querySelector('[data-approval-gated-rule-draft-route]');
              const card = link?.closest('[data-approval-gated-rule-draft-event]');
              return { href: link?.getAttribute('href') || '', text: card?.textContent || '', eventId: card?.getAttribute('data-approval-gated-rule-draft-event') || '' };
            })()`);
            assert(readinessUi.eventId === caseContext.fixtureId &&
              readinessUi.href.includes(`draftEventId=${encodeURIComponent(caseContext.fixtureId)}`) &&
              readinessUi.href.includes('approvalState=approval-required') &&
              ['noAutoSave true', 'noAutoApply true', 'ruleRegistryWritePerformed false', 'full replay'].every(token => readinessUi.text.includes(token)),
            `${item.caseId} /ops/events approval readiness row/link exact UI mismatch`);
            trace.setup.push({ kind: "observe-approval-readiness-row-link", ...readinessUi, status: "PASS" });
          }
          await observePrimaryControlContext(
            browser,
            item,
            requested,
            runtimeState,
            action.selector,
            waitSelector,
          );
          trace.actions.push({ ...action, status: "PASS" });
        } else if (action.kind === "navigate-action-route") {
          const roleSwitch = await caseRuntime.switchActionRoleSession(browser, item, action, caseContext);
          trace.setup.push({ kind: "switch-action-role-session", ...roleSwitch, status: "PASS" });
          const result = await executeCaseNativeNavigation(browser, item, action);
          trace.actions.push(result.actionEvidence);
          trace.completionEvents.push(result.completionOracle);
          trace.rawPrimaryObservations.push(result.rawPrimaryObservation);
        } else if (action.kind === "navigate-negative") {
          const initialRoutePlan = runtimeState.get("__initialRouteSettling").plan;
          const actionLedgerStart = await browser.beginActionNavigationLedger({
            actionId: action.semanticCompletion.actionId,
            correlationId: action.semanticCompletion.correlationId,
            sourceRoute: initialRoutePlan.actionSource.route,
            sourceSelector: "body",
            expectedSourceVisible: true,
          });
          runtimeState.set("__primaryActionLedgerStart", actionLedgerStart);
          runtimeState.set("__primaryNavigationLifecycleStart",
            actionLedgerStart.navigationCheckpoint);
          const before = await browser.snapshot(item.controlAction.targetSelector);
          const networkStart = browser.networkEntries().length;
          const navigationBinding = action.semanticCompletion.navigationBinding;
          const primaryContext = await browser.beginRequestActionOwnership({
            phase: "primary-action",
            actionId: action.semanticCompletion.actionId,
            correlationId: action.semanticCompletion.correlationId,
            ownershipKind: "primary-action",
          });
          let observed;
          let primaryFailure = null;
          try {
            observed = await browser.navigate(action.route, {
              invocationId: navigationBinding.invocationId,
              kind: "negative-document-navigation",
              lifecycleScope: Array.isArray(navigationBinding.caseLifecycleNavigationSequence) ? "case" : "operation",
            });
          } catch (error) {
            primaryFailure = error;
            throw error;
          } finally {
            await endRequestActionOwnershipPreservingPrimary(
              browser,
              primaryContext,
              primaryFailure,
            );
          }
          browser.attestRequestActionOwnershipPhase({
            phase: "primary-action",
            actionId: action.semanticCompletion.actionId,
            ownershipMode: "negative-navigation-scope-ended-and-attested",
          });
          browser.attestRequestActionOwnershipPhase({
            phase: "independent-readback",
            actionId: "",
            ownershipMode: "not-applicable-negative-route",
          });
          assert(action.allowedStatuses.includes(observed.status),
            `${item.caseId} negative navigation status ${observed.status} not in ${action.allowedStatuses.join(",")}`);
          const after = await browser.snapshot("body");
          const networkResponses = browser.networkEntries().slice(networkStart);
          const completionEvidenceAction = semanticCompletionAction(action, item);
          const completionOracle = evaluateCompletionOracle({
            action: completionEvidenceAction,
            before,
            after,
            navigation: observed,
            allowedStatuses: action.allowedStatuses,
            networkResponses,
            semanticReadback: semanticReadbackEvidence(
              action,
              completionEvidenceAction,
              before,
              after,
              { navigationStatus: observed.status },
            ),
          });
          assertCompletionEvidence(completionOracle, item.caseId);
          assert(completionOracle.pass, `${item.caseId} negative navigation completion failed: ${completionOracle.reason}`);
          trace.actions.push({ ...action, observed, status: "PASS" });
          trace.completionEvents.push(completionOracle);
          trace.rawPrimaryObservations.push(makeRawPrimaryObservation({
            actionEvidence: completionEvidenceAction,
            before,
            after,
            navigation: observed,
            networkEntries: networkResponses,
            semanticReadback: completionOracle.semanticReadback,
          }));
        } else {
          await observePrimaryControlContext(
            browser,
            item,
            requested,
            runtimeState,
            action.submitSelector || action.selector || null,
          );
          const result = await executeCaseNativeAction(browser, item, action, runtimeState, caseRuntime, caseContext);
          trace.actions.push(result.actionEvidence);
          if (result.completionOracle) trace.completionEvents.push(result.completionOracle);
          if (result.rawPrimaryObservation) trace.rawPrimaryObservations.push(result.rawPrimaryObservation);
        }
      }
    }
    const primaryCompletionEvents = trace.completionEvents.filter(event =>
      event.pass === true &&
      event.completionPhase === "primary-action" &&
      event.actionId === item.oracle.primaryActionId &&
      event.correlationId === item.oracle.primaryActionCorrelationId &&
      event.controlSelector === item.oracle.primaryControlSelector &&
      item.oracle.allowedCompletionSources.includes(event.source));
    assert(primaryCompletionEvents.length === 1,
      `${item.caseId} requires exactly one action-bound primary completion; observed=${primaryCompletionEvents.length}`);
    if (item.disposition !== "negative-route" && item.workflow.workflowClass !== "negative-route") {
      const completedReadback = runtimeState.get("__completedPrimaryReadback");
      assert(completedReadback?.actionId === item.oracle.primaryActionId &&
        completedReadback.correlationId === item.oracle.primaryActionCorrelationId &&
        completedReadback.expectedBehaviorSha256 === item.oracle.expectedBehaviorSha256 &&
        completedReadback.readbackIdentity === item.oracle.independentReadbackIdentity,
      `${item.caseId} linked independent runtime readback completion missing`);
      assert(!runtimeState.has("__pendingPrimaryCompletion"),
        `${item.caseId} primary action remained pending after independent readback`);
    }
    assert(runtimeState.has("__requestedObservedEnvelope"),
      `${item.caseId} runtime requested/observed control context was not captured`);
    const requestedObserved = runtimeState.get("__requestedObservedEnvelope");
    trace.observed = structuredClone(requestedObserved.observed);
    const completedReadback = runtimeState.get("__completedPrimaryReadback") || null;
    const postActionLifecyclePlan = buildPostActionLifecyclePlan(
      item,
      completedReadback?.formResponseIdentity || null,
    );
    const primaryVisualObservation = trace.rawPrimaryObservations
      .slice()
      .reverse()
      .find(observation => observation?.action?.actionId ===
        postActionLifecyclePlan.action.primaryCompletion.actionId) || null;
    const navigationOwnerRequired =
      postActionLifecyclePlan.action.primaryCompletion.mode === "navigation" ||
      postActionLifecyclePlan.postNavigation.transitionKind === "document-form-redirect";
    const navigationInvocationId =
      postActionLifecyclePlan.postNavigation.transitionKind === "document-form-redirect"
        ? postActionLifecyclePlan.action.documentRequest.navigationInvocationId
        : postActionLifecyclePlan.action.primaryCompletion.navigationBinding?.invocationId;
    const navigationOwnerLifecycle = navigationOwnerRequired
      ? browser.navigationOwnerLifecycle(navigationInvocationId)
      : null;
    const navigationPreActionOwner = navigationOwnerLifecycle
      ? bindNavigationPreActionVisualOwner(
          postActionLifecyclePlan,
          navigationOwnerLifecycle,
        )
      : null;
    const actionLedgerStart = runtimeState.get("__primaryActionLedgerStart") || null;
    const sourceBeforeObservation = navigationPreActionOwner?.sourceOwner ||
      actionLedgerStart?.sourceBeforeOwner || primaryVisualObservation?.before || null;
    const sourceObservation = primaryVisualObservation?.after || null;
    if (navigationPreActionOwner) {
      trace.navigationOwnerLifecycleEvidence = navigationPreActionOwner;
    }
    const visualContext = await browser.observePostActionVisualContext();
    let requestNavigationLifecycleBinding = null;
    if (postActionLifecyclePlan.action.primaryCompletion.mode === "request") {
      assert(primaryVisualObservation?.schema ===
        "media-server.v390-ui-raw-primary-observation.v1",
      `${item.caseId} primary request raw observation missing`);
      const initialRoutePlan = buildInitialRouteSettlingPlan(item);
      const actionOwnedRequestLedger = bindActionOwnedRequestLedger(
        initialRoutePlan,
        actionLedgerStart,
        primaryVisualObservation.networkEntries,
        {
          executionOwnerSelector: primaryVisualObservation.action?.executionOwnerSelector ||
            sourceBeforeObservation?.selector || "",
          runtimePrimaryRequest: primaryVisualObservation.action?.declaredRequest || null,
        },
      );
      trace.actionOwnedRequestLedgerEvidence = actionOwnedRequestLedger;
      const lifecycleCheckpoint = runtimeState.get("__primaryNavigationLifecycleStart");
      assert(lifecycleCheckpoint?.schema ===
        "media-server.v390-ui-request-navigation-checkpoint.v1",
        `${item.caseId} primary request navigation lifecycle start missing`);
      const requestNavigationPlan = buildRequestNavigationLifecyclePlan(item);
      const requestNavigationScope = browser.requestNavigationScope(
        lifecycleCheckpoint,
      );
      requestNavigationLifecycleBinding = bindRequestNavigationLifecycle(
        requestNavigationPlan,
        requestNavigationScope,
        {
          sourceBeforeObservation,
          sourceObservation,
          visualContext,
          executionOwnerSelector: primaryVisualObservation?.action?.executionOwnerSelector ||
            sourceBeforeObservation?.selector || "",
        },
      );
      trace.requestNavigationLifecycleEvidence = {
        plan: requestNavigationPlan,
        scope: requestNavigationScope,
        binding: requestNavigationLifecycleBinding,
      };
    }
    let destinationObservation = null;
    if (postActionLifecyclePlan.postNavigation.routeChanged) {
      await browser.waitForSelector(postActionLifecyclePlan.postNavigation.selector, {
        state: "visible",
      });
      destinationObservation = await browser.snapshot(
        postActionLifecyclePlan.postNavigation.selector,
      );
    }
    const postActionVisualTarget = resolvePostActionVisualTarget(
      postActionLifecyclePlan,
      {
        visualContext,
        executionOwnerSelector: navigationPreActionOwner?.sourceOwner?.selector ||
          primaryVisualObservation?.action?.executionOwnerSelector ||
          sourceBeforeObservation?.selector || postActionLifecyclePlan.preAction.selector,
        sourceBeforeObservation,
        sourceObservation,
        destinationObservation,
        requestNavigationLifecycleBinding,
      },
    );
    const visualTargetSelector = postActionVisualTarget.selector;
    trace.postActionVisualTargetEvidence = postActionVisualTarget;
    const visualRoute = postActionVisualTarget.observedRoute;
    const visualExpectedCase = {
      canonicalCaseId: item.caseId,
      featureId: item.featureId,
      screenId: item.caseId,
      screenRoute: visualRoute,
      accountRole: item.accountRole,
      targetSelector: visualTargetSelector,
      width: item.viewport.width,
      height: item.viewport.height,
      theme: item.theme,
      liveVideoRequired: false,
    };
    const visualMeasurement = await browser.measureVisualState(visualTargetSelector, {
      caseBinding: {
        canonicalCaseId: item.caseId,
        featureId: item.featureId,
        screenId: item.caseId,
        screenRoute: visualRoute,
        accountRole: item.accountRole,
        targetSelector: visualTargetSelector,
      },
      requestedTheme: item.theme,
      ownerBinding: postActionVisualTarget,
    });
    browser.attestRequestActionOwnershipPhase({
      phase: "post-action-observation",
      actionId: item.oracle.primaryActionId,
      ownershipMode: "post-action-visual-observation-complete",
    });
    const requestActionOwnershipEvidence =
      browser.requestActionOwnershipEvidence();
    assert(requestActionOwnershipEvidence.complete === true &&
      requestActionOwnershipEvidence.activeOwner === null,
    `${item.caseId} request-action ownership lifecycle is incomplete`);
    trace.requestActionOwnershipEvidence = requestActionOwnershipEvidence;
    trace.actionRequestScopeLedgerEvidence =
      browser.actionRequestLedgerEvidence();
    trace.pageOwnedRequestLedger = browser.pageOwnedRequestLedger();
    visualExpectedCase.accountRole = visualMeasurement.accountRole;
    trace.postActionVisualRoleEvidence = {
      schema: "media-server.v390-ui-post-action-visual-role.v1",
      caseId: item.caseId,
      actionId: item.oracle.primaryActionId,
      route: visualRoute,
      accountRole: visualMeasurement.accountRole,
      source: "browser-auth-whoami",
    };
    if(item.caseId==="AUTH-033"){
      const roleSwitch=trace.setup.find(row=>row.kind==="switch-action-role-session");
      controlObservation.submission={accountRole:trace.observed.accountRole,path:trace.observed.screenRoute,
        switched:roleSwitch?.switched && roleSwitch.role===trace.observed.accountRole};
    }
    // 과거 exact 조작의 이벤트 ID와 제품 요구의 VA ID는 별개다.
    if(item.caseId==="RULE-017"){
      controlObservation=await browser.evaluate('('+(()=>{
        const selector='#opsVaRuleIdInput',display='#opsVaRuleIdDisplay';
        const fields=document.querySelectorAll(selector),labels=document.querySelectorAll(display);
        const field=fields[0],label=labels[0];
        return {selector,display,count:fields.length,labels:labels.length,tag:field.tagName,
          type:field.type,visible:field.getClientRects().length>0,editable:field.isContentEditable,
          generated:label.dataset.generatedId,labelEditable:label.isContentEditable,
          labelTag:label.tagName,sameControl:field.parentElement===label.parentElement};
      }).toString()+')()');
    }
    if(item.caseId==="RULE-033")controlObservation=caseContext.trackingSummary;
    if(ruleControls[item.caseId]?.kind==="reference-warning")controlObservation=caseContext.ruleReferenceWarning;
    if(item.caseId==="RULE-014")controlObservation=caseContext.ruleOutputs;
    if(item.caseId==="UI-018")controlObservation=await browser.observeRetiredRoutes(retiredUiPaths);
    if(item.caseId==="UI-093"){
      // 첫 항목만으로 세 공급 조건을 대표하지 않는다. 공개된 상태 필드만 읽는다.
      const rows=await browser.evaluate('('+(()=>{
        return [...document.querySelectorAll("#dashSimulationWorkspaceFieldEvidenceAdapterList > [data-v360-field-evidence-simulation-adapter-entry]")].map(p=>{
          const fields=Object.fromEntries(p.querySelector("small").innerText.split(" · ").map(field=>{
            const split=field.indexOf("=");
            return [field.slice(0,split),field.slice(split+1).trim()];
          }));
          return {id:p.dataset.v360FieldEvidenceSimulationAdapterEntry,kind:p.querySelector("strong").innerText.trim(),
            label:p.querySelector("span").innerText.trim(),visible:p.checkVisibility({visibilityProperty:true,opacityProperty:true}),
            status:fields.executionStatus,blocker:fields.simulationReadinessBlockerRef,
            reason:fields.notRunReason,conditions:fields.conditionRefs};
        });
      }).toString()+')()');
      controlObservation={rows,api:caseContext.providerReadback};
    }
    if(controlObservation || ruleControls[item.caseId] || item.caseId==="RULE-098")
      checkControlObservation(item.caseId,controlObservation,primaryVisualObservation);
    if(controlObservation)primaryVisualObservation.controlObservation=controlObservation;
    if(initialEffects){
      assert(primaryVisualObservation,"missing primary effect owner");
      const entries=primaryVisualObservation.networkEntries.filter(e=>e.phase==="response" && e.fields &&
        e.correlationId===primaryVisualObservation.action.correlationId);
      const writes=entries.map(e=>({method:e.method,path:new URL(e.url).pathname,status:e.status,
        requestId:e.requestId,correlationId:e.correlationId,...e.fields}));
      const window={caseId:item.caseId,kind:windowKind,role:item.accountRole,actionId:item.oracle.primaryActionId,
        origin:trace.observed.screenRoute,arrival:visualRoute,before:initialEffects,writes,
        after:await caseRuntime.observeEffects(item,caseContext)};
      if(item.caseId==="RULE-104"){
        window.link=trace.setup.find(s=>s.kind==="observe-approval-readiness-row-link");
        const panel=await browser.snapshot('[data-testid="ops-rules-page"]');
        window.panel={visible:panel.visible,selector:panel.selector,count:panel.candidateCount};
      }
      primaryVisualObservation.featureWindow=window;
    }
    await browser.screenshot(screenshotPath, visualMeasurement, item.accountRole);
    await executeWorkflowCleanup(browser, item, runtimeState, caseRuntime, caseContext, trace);
    await browser.waitForPendingRequestSnapshot({
      minimumObservationMs: 250,
      unresolvedQuietMs: 25,
    });
    browserCloseAttempted = true;
    let finalNavigation;
    try {
      finalNavigation = await browser.close();
    } catch (error) {
      browserCloseFailure = error;
      throw error;
    }
    requestLifecycleSealAttempted = true;
    browser.sealRequestLifecycleLedger();
    trace.navigation = structuredClone(finalNavigation);
    executionPhase = "request-lifecycle-evaluation";
    evaluateRequestLifecycleAfterClose();
    executionPhase = "post-case-evidence";
    const lifecycleNavigationBinding = item.actions.find(action =>
      action.semanticCompletion?.phase === "primary-action")?.semanticCompletion?.navigationBinding || null;
    if (lifecycleNavigationBinding) {
      const caseLifecycleNavigation = Array.isArray(
        lifecycleNavigationBinding.caseLifecycleNavigationSequence,
      );
      const navigationLifecycleEvidence = buildNavigationTrustEvidence({
        navigation: caseLifecycleNavigation
          ? browser.caseNavigation
          : primaryVisualObservation?.navigation || finalNavigation,
        expected: lifecycleNavigationBinding,
      });
      if (!navigationLifecycleEvidence.pass) {
        const error = new Error(
          `${item.caseId} final navigation lifecycle failed: ${navigationLifecycleEvidence.failureCode}`,
        );
        error.navigationLifecycleEvidence = structuredClone(navigationLifecycleEvidence);
        throw error;
      }
      trace.navigationLifecycleEvidence = navigationLifecycleEvidence;
    }
    writeJson(consolePath, {
      schema: "media-server.v390-ui-native-browser-console.v1",
      caseId: item.caseId,
      entries: browser.consoleEntries(),
    });
    if (browser.responseInspection) trace.responseInspection = browser.responseInspection();
    const retainedTrace = retainTrace();
    caseResult = {
      caseId: item.caseId,
      featureId: item.featureId,
      status: "PASS",
      disposition: item.disposition,
      dispatch: "playwright-native",
      manualIntervention: false,
      actualBrowserExecution: true,
      requested: trace.requested,
      observed: requestedObserved.observed,
      requestedObservedSchema: requestedObserved.schema,
      visibleAssertion: {
        pass: initialSnapshot.exists === true && initialSnapshot.visible === true,
        visible: initialSnapshot.visible === true,
        selector: "body",
      },
      visualMeasurement,
      visualExpectedCase,
      requireVideoOverlay: false,
      navigation: finalNavigation,
      navigationLifecycleEvidence: trace.navigationLifecycleEvidence || null,
      initialRouteSettlingEvidence:
        runtimeState.get("__initialRouteSettling") || null,
      actionOwnedRequestLedgerEvidence:
        trace.actionOwnedRequestLedgerEvidence || null,
      actionRequestScopeLedgerEvidence:
        trace.actionRequestScopeLedgerEvidence || null,
      pageOwnedRequestLedger:
        trace.pageOwnedRequestLedger || null,
      requestActionOwnershipEvidence:
        trace.requestActionOwnershipEvidence || null,
      requestLifecycleEvaluation,
      postActionLifecycleEvidence: null,
      eventDomSemanticEvidence: runtimeState.get("__eventDomSemanticEvidence") || null,
      requestCorrelationEvidence: runtimeState.get("__requestCorrelationEvidence") || null,
      requestCorrelationScopeEvidence:
        runtimeState.get("__requestCorrelationScopeEvidence") || null,
      markerStageEvidence:
        runtimeState.get("__markerStageEvidence") || null,
      markerEvidence: runtimeState.get("__markerEvidence") ||
        runtimeState.get("__eventDomSemanticEvidence")?.markerFlow || null,
      markerEvidenceLifecycle: (runtimeState.get("__markerEvidence") ||
        runtimeState.get("__eventDomSemanticEvidence")?.markerFlow)
        ? {
            phase: "reached",
            evaluatorInvocationCount: Number((runtimeState.get("__markerEvidence") ||
              runtimeState.get("__eventDomSemanticEvidence")?.markerFlow)
              ?.evaluatorInvocationCount || 0),
            correlationResponseBound: (runtimeState.get("__markerEvidence") ||
              runtimeState.get("__eventDomSemanticEvidence")?.markerFlow)
              ?.correlationResponseBound === true,
            domReadinessConfirmed: (runtimeState.get("__markerEvidence") ||
              runtimeState.get("__eventDomSemanticEvidence")?.markerFlow)
              ?.domReadinessConfirmed === true,
          }
        : { phase: "not-reached" },
      cleanupAttestation: buildCaseCleanupAttestation({
        primaryFailure: null,
        cleanupFailure: null,
        browserCloseFailure: null,
        browserCloseAttempted,
        browserContextCreated,
        caseRuntimeRestored: runtimeState.has("__caseRuntimeRestored"),
        cleanupEntries: trace.cleanup,
      }),
      oracleSeed: item.oracle,
      completionOracle: retainedTrace.completionEvents,
      screenshotPath,
      tracePath,
      browserConsolePath: consolePath,
      serverLogReference: serverLogPath,
    };
  } catch (error) {
    primaryFailure = error;
    if (executionPhase === "browser-open" && !browser) {
      const opened = error?.openCleanup;
      trace.browserOpenCleanup = opened ? structuredClone(opened) : null;
      browserContextCreated = opened?.contextCreated === true;
      browserCloseAttempted = opened?.closeAttempted === true;
      if (!opened?.browserClosed || (browserContextCreated && !opened.contextClosed)) {
        browserCloseFailure = new Error("browser startup cleanup unconfirmed");
      }
    }
    if (error?.postActionLifecycleEvidence) {
      trace.postActionLifecycleEvidence = structuredClone(error.postActionLifecycleEvidence);
    }
    if (error?.eventDomSemanticEvidence) {
      runtimeState.set("__eventDomSemanticEvidence",
        structuredClone(error.eventDomSemanticEvidence));
      if (error.eventDomSemanticEvidence.markerFlow) {
        runtimeState.set("__markerEvidence",
          structuredClone(error.eventDomSemanticEvidence.markerFlow));
      }
    }
    if (error?.markerEvidence) {
      runtimeState.set("__markerEvidence", structuredClone(error.markerEvidence));
    }
    if (error?.markerStageEvidence) {
      runtimeState.set("__markerStageEvidence",
        structuredClone(error.markerStageEvidence));
    }
    if (error?.requestCorrelationEvidence) {
      runtimeState.set("__requestCorrelationEvidence",
        structuredClone(error.requestCorrelationEvidence));
    }
    const correlationWindow = runtimeState.get("__requestCorrelationWindow");
    if (correlationWindow && !Number.isInteger(correlationWindow.networkEnd)) {
      runtimeState.set("__requestCorrelationWindow", {
        ...correlationWindow,
        networkEnd: browser ? browser.networkEntries().length : 0,
      });
    }
  } finally {
    const finalized = await finalizeFailedCaseLifecycle({
      primaryFailure,
      captureEvidence: () => {
        if (!browser) return null;
        const entries = browser.networkEntries();
        const correlationWindow = runtimeState.get("__requestCorrelationWindow") || null;
        const closedWindow = correlationWindow
          ? { ...correlationWindow, networkEnd: entries.length }
          : null;
        if (closedWindow) {
          runtimeState.set("__requestCorrelationWindow", closedWindow);
        }
        return captureBoundedCorrelationWindow({
          entries,
          window: closedWindow,
        });
      },
      restoreCase: async () => {
        if (runtimeState.has("__caseRuntimeRestored")) return;
        if (!caseContext) {
          if (primaryFailure?.runtimeCleanup?.status === "PASS") {
            runtimeState.set("__caseRuntimeRestored", true);
            return;
          }
          throw new Error(`${item.caseId} case runtime preparation did not produce restorable state`);
        }
        const cleanupResults = await caseRuntime.restoreCase(item, caseContext, browser);
        trace.cleanup.push(...cleanupResults.map(result => ({ ...result, status: "PASS", fallbackAfterFailure: true })));
        runtimeState.set("__caseRuntimeRestored", true);
      },
      closeBrowser: async () => {
        if (!browser && browserCloseFailure) throw browserCloseFailure;
        if (!browser) return null;
        browserCloseAttempted = true;
        try {
          trace.requestActionOwnershipCleanupEvidence =
            cleanupActiveRequestOwnershipBeforeClose({
              browser,
              primaryFailure,
            });
        } catch (error) {
          cleanupFailure ||= error;
        }
        return closeBrowserForFailureLifecycle({ browser, trace });
      },
      finalizeEvidence: ({
        primaryFailure: preservedPrimaryFailure,
        cleanupFailure: finalCleanupFailure,
        browserCloseFailure: finalBrowserCloseFailure,
        finalNavigation,
        capturedEvidence,
      }) => {
        if (finalNavigation) trace.navigation = structuredClone(finalNavigation);
        return buildFailureLifecycleEvidence({
          item,
          trace,
          runtimeState,
          primaryFailure: preservedPrimaryFailure,
          cleanupFailure: finalCleanupFailure,
          browserCloseFailure: finalBrowserCloseFailure,
          browserCloseAttempted,
          browserContextCreated,
          capturedCorrelationWindow: capturedEvidence,
        });
      },
    });
    cleanupFailure ||= finalized.cleanupFailure;
    browserCloseFailure ||= finalized.browserCloseFailure;
    lifecycleFinalizationFailure ||= finalized.lifecycleFinalizationFailure;
    if (browser && !browserCloseFailure && !requestLifecycleSealAttempted) {
      requestLifecycleSealAttempted = true;
      try {
        browser.sealRequestLifecycleLedger();
      } catch (error) {
        lifecycleFinalizationFailure ||= error;
      }
    }
    if (browser && !requestLifecycleEvaluationAttempted) {
      try {
        evaluateRequestLifecycleAfterClose();
      } catch {
        // 구조화된 lifecycle failure는 별도로 보존한 뒤 아래에서 직렬화한다.
      }
    }
    failureLifecycleEvidence = finalized.failureLifecycleEvidence ||
      buildFallbackFailureLifecycleEvidence({
        primaryFailure,
        cleanupFailure,
        browserCloseFailure,
        browserCloseAttempted,
        browserContextCreated,
        caseRuntimeRestored: runtimeState.has("__caseRuntimeRestored"),
        cleanupEntries: trace.cleanup,
        navigation: trace.navigation,
      });
    failureLifecycleEvidence =
      serializeFailureLifecycleEvidence(failureLifecycleEvidence);
    if (caseResult && failureLifecycleEvidence) {
      caseResult.navigationLifecycleEvidence =
        structuredClone(failureLifecycleEvidence.navigationLifecycleEvidence);
      caseResult.requestCorrelationScopeEvidence =
        structuredClone(failureLifecycleEvidence.requestCorrelationScopeEvidence);
      caseResult.markerEvidence =
        structuredClone(failureLifecycleEvidence.markerEvidence);
      caseResult.markerEvidenceLifecycle =
        structuredClone(failureLifecycleEvidence.markerEvidenceLifecycle);
      caseResult.markerStageEvidence =
        structuredClone(failureLifecycleEvidence.markerStageEvidence);
      caseResult.cleanupAttestation =
        structuredClone(failureLifecycleEvidence.cleanupAttestation);
      trace.failureLifecycleEvidence = structuredClone(failureLifecycleEvidence);
    }
    if (primaryFailure || cleanupFailure || browserCloseFailure ||
        lifecycleFinalizationFailure || requestLifecycleFailure) {
      trace.failureLifecycleEvidence = structuredClone(failureLifecycleEvidence);
      // 원문 오류·경로·요청 값은 내보내지 않고 최초 예외와 복원 예외의 위치를 분리한다.
      if (item.caseId === "EVT-004") {
        trace.fileReturnObservations = structuredClone(caseContext?.fileReturnObservations || []);
        trace.fileReturnFailed = Boolean(caseContext?.fileReturnFailed);
        trace.drainSamples = structuredClone(caseContext?.drainSamples || []);
        trace.beforeDrain = caseContext?.beforeDrain || null;
        trace.afterDrain = caseContext?.afterDrain || null;
      }
      if (caseContext?.timelineRestoreObservations) {
        trace.timelineRestoreObservations = structuredClone(caseContext.timelineRestoreObservations);
      }
      trace.failureSites = Object.entries({ primaryFailure, cleanupFailure, browserCloseFailure,
        lifecycleFinalizationFailure, requestLifecycleFailure }).filter(([, error]) => error)
        .map(([stage, error]) => caseFailureSite(stage, error));
      try {
        writeJson(consolePath, {
          schema: "media-server.v390-ui-native-browser-console.v1",
          caseId: item.caseId,
          entries: browser ? safeFailureArtifact(browser.consoleEntries()) : [],
        });
        if (browser?.responseInspection) trace.responseInspection = browser.responseInspection();
        retainTrace({failure:true});
      } catch (error) {
        cleanupFailure ||= error;
        failureLifecycleEvidence.cleanupAttestation = buildCaseCleanupAttestation({
          primaryFailure,
          cleanupFailure,
          browserCloseFailure,
          browserCloseAttempted,
          browserContextCreated,
          caseRuntimeRestored: runtimeState.has("__caseRuntimeRestored"),
          cleanupEntries: trace.cleanup,
        });
      }
    }
  }
  if (primaryFailure || cleanupFailure || browserCloseFailure ||
      lifecycleFinalizationFailure || requestLifecycleFailure) {
    const primaryFailureEvidence = serializeDiagnosticPrimaryFailureEvidence(
      primaryFailure,
      {
        playwrightTimeoutClassAttested:
          adapter.isPlaywrightTimeoutError(primaryFailure),
      },
    );
    const failureProvenance = buildDiagnosticFailureProvenance({
      primaryFailure,
      primaryFailureEvidence,
      cleanupFailure,
      browserCloseFailure,
      lifecycleFinalizationFailure,
      requestLifecycleFailure,
      requestLifecycleEvaluation,
      actualBrowserExecution: browserContextCreated,
      failurePhase: executionPhase,
    });
    throw caseExecutionFailure(item.caseId, {
      primaryFailure,
      cleanupFailure,
      browserCloseFailure,
      lifecycleFinalizationFailure,
      requestLifecycleFailure,
      requestLifecycleEvaluation,
      artifactPaths: { screenshotPath, tracePath, consolePath },
      requestedObserved: runtimeState.get("__requestedObservedEnvelope") || {
        requested,
        observed: null,
      },
      actualBrowserExecution: browserContextCreated,
      failurePhase: executionPhase,
      failureProvenance,
      primaryFailureEvidence,
      failureLifecycleEvidence,
    });
  }
  assert(caseResult, `${item.caseId} completed without a result`);
  return caseResult;
}

function createFailedCaseResult(item, error, diagnosticChild) {
  const failed = {
    caseId: item.caseId,
    featureId: item.featureId,
    status: "FAIL",
    reason: diagnosticChild
      ? safeDiagnosticFailureClass(error)
      : safeCaseChildFailureMessage(error),
    dispatch: "playwright-native",
    manualIntervention: false,
    actualBrowserExecution: error?.actualBrowserExecution === true,
    failureProvenance: error?.failureProvenance || null,
    primaryFailureEvidence: error?.primaryFailureEvidence || null,
    ...(diagnosticChild ? {
      failureDetail: safeDiagnosticFailureDetail(error),
      environmentContamination: Boolean(error?.cleanupFailure || error?.browserCloseFailure),
      cleanupFailure: Boolean(error?.cleanupFailure),
      browserCloseFailure: Boolean(error?.browserCloseFailure),
      eventReviewSeedWriteEvidence:
        error?.eventReviewSeedWriteEvidence
          ? structuredClone(error.eventReviewSeedWriteEvidence)
          : null,
    } : {}),
    ...(error?.partialArtifacts || {}),
  };
  return safeFailureArtifact(failed);
}

function safeFailureArtifact(artifact) {
  return JSON.parse(JSON.stringify(artifact, (_key, value) => typeof value === "string"
    ? value.replace(/rtsps?:\/\/[^\s"'<>\\]*/gi, "[redacted-source-address]") : value));
}

function caseExecutionFailure(
  caseId,
  {
    primaryFailure,
    cleanupFailure,
    browserCloseFailure,
    lifecycleFinalizationFailure,
    requestLifecycleFailure,
    requestLifecycleEvaluation,
    artifactPaths = {},
    requestedObserved = null,
    actualBrowserExecution = false,
    failurePhase = "case-execution",
    failureProvenance = null,
    primaryFailureEvidence = null,
    failureLifecycleEvidence = null,
  },
) {
  const messageFor = value => value instanceof Error ? value.message : (value ? String(value) : "");
  const parts = [
    primaryFailure ? `primary=${messageFor(primaryFailure)}` : "",
    cleanupFailure ? `cleanup=${messageFor(cleanupFailure)}` : "",
    browserCloseFailure ? `browser-close=${messageFor(browserCloseFailure)}` : "",
    lifecycleFinalizationFailure
      ? `lifecycle-finalization=${messageFor(lifecycleFinalizationFailure)}`
      : "",
    requestLifecycleFailure
      ? `request-lifecycle=${messageFor(requestLifecycleFailure)}`
      : "",
  ].filter(Boolean);
  const error = new Error(`${caseId} native execution failed: ${parts.join("; ")}`);
  error.primaryFailureEvidence = primaryFailureEvidence ||
    serializeDiagnosticPrimaryFailureEvidence(primaryFailure);
  error.primaryFailure = primaryFailure ? {
    name: error.primaryFailureEvidence.errorName,
    message: messageFor(primaryFailure),
  } : null;
  error.cleanupFailure = cleanupFailure ? { message: messageFor(cleanupFailure) } : null;
  error.browserCloseFailure = browserCloseFailure ? { message: messageFor(browserCloseFailure) } : null;
  error.lifecycleFinalizationFailure = lifecycleFinalizationFailure
    ? { message: messageFor(lifecycleFinalizationFailure) }
    : null;
  error.requestLifecycleFailure = requestLifecycleFailure
    ? {
        failureClass: "request-lifecycle-failure",
        failurePhase: "request-lifecycle-evaluation",
        failureCode: allowlistedCaseChildFailureCode(
          requestLifecycleFailure.failureCode,
          "REQUEST_LIFECYCLE_EVALUATOR_FAILED",
        ),
        message: genericCaseChildFailureMessage(
          allowlistedCaseChildFailureCode(
            requestLifecycleFailure.failureCode,
            "REQUEST_LIFECYCLE_EVALUATOR_FAILED",
          ),
          "request-lifecycle-evaluation",
        ),
      }
    : null;
  error.failureClass = String(
    primaryFailure?.failureClass ||
    (!primaryFailure && requestLifecycleFailure?.failureClass) ||
    "case-execution-failure",
  );
  error.failurePhase = String(
    primaryFailure?.failurePhase ||
    (!primaryFailure && requestLifecycleFailure?.failurePhase) ||
    failurePhase ||
    "case-execution",
  );
  error.failureCode = String(
    primaryFailure?.failureCode ||
    (!primaryFailure && requestLifecycleFailure?.failureCode) ||
    "CASE_EXECUTION_FAILED",
  );
  error.actualBrowserExecution = actualBrowserExecution === true;
  error.failureProvenance = failureProvenance || Object.freeze({
    schema: "media-server.v390-ui-diagnostic-failure-provenance.v1",
    kind: "runner-or-lifecycle-failure",
    phase: String(failurePhase || ""),
    failureClass: "case-execution-failed",
    errorName: String(primaryFailure?.name || "Error"),
    classificationSource: "none",
    actualBrowserExecution: actualBrowserExecution === true,
    structuredEvidencePresent: false,
    continuationEligible: false,
  });
  error.partialArtifacts = Object.fromEntries(Object.entries({
    screenshotPath: artifactPaths.screenshotPath,
    tracePath: artifactPaths.tracePath,
    browserConsolePath: artifactPaths.consolePath,
  }).filter(([, filePath]) => filePath && fs.existsSync(filePath)));
  if (requestedObserved?.requested) {
    error.partialArtifacts.requested = structuredClone(requestedObserved.requested);
  }
  if (requestedObserved?.observed) {
    error.partialArtifacts.observed = structuredClone(requestedObserved.observed);
  }
  error.partialArtifacts.failureProvenance =
    structuredClone(error.failureProvenance);
  if (requestLifecycleEvaluation) {
    error.partialArtifacts.requestLifecycleEvaluation =
      structuredClone(requestLifecycleEvaluation);
  }
  if (primaryFailure?.eventDomSemanticEvidence) {
    error.partialArtifacts.eventDomSemanticEvidence =
      structuredClone(primaryFailure.eventDomSemanticEvidence);
  }
  if (primaryFailure?.requestSemanticAssertionEvidence) {
    error.partialArtifacts.requestSemanticAssertionEvidence =
      structuredClone(primaryFailure.requestSemanticAssertionEvidence);
  }
  if (primaryFailure?.requestCorrelationEvidence) {
    error.partialArtifacts.requestCorrelationEvidence =
      structuredClone(primaryFailure.requestCorrelationEvidence);
  }
  if (primaryFailure?.requestCorrelationScopeEvidence) {
    error.partialArtifacts.requestCorrelationScopeEvidence =
      structuredClone(primaryFailure.requestCorrelationScopeEvidence);
  }
  if (primaryFailure?.navigationLifecycleEvidence) {
    error.partialArtifacts.navigationLifecycleEvidence =
      structuredClone(primaryFailure.navigationLifecycleEvidence);
  }
  const eventReviewSeedFailure =
    eventReviewSeedDiagnosticCaseIds.includes(caseId) &&
    messageFor(primaryFailure).includes("exact review seed write receipt is incomplete");
  if (primaryFailure?.eventReviewSeedWriteEvidence || eventReviewSeedFailure) {
    const evidence = copyEventReviewSeedWriteEvidence(
      primaryFailure?.eventReviewSeedWriteEvidence,
      { caseId },
    );
    error.eventReviewSeedWriteEvidence = structuredClone(evidence);
    error.partialArtifacts.eventReviewSeedWriteEvidence =
      structuredClone(evidence);
  }
  if (failureLifecycleEvidence) {
    error.partialArtifacts.failureLifecycleEvidence =
      serializeFailureLifecycleEvidence(failureLifecycleEvidence);
    for (const key of [
      "navigationLifecycleEvidence",
      "requestCorrelationScopeEvidence",
      "markerStageEvidence",
      "markerEvidence",
      "markerEvidenceLifecycle",
      "cleanupAttestation",
    ]) {
      if (Object.hasOwn(failureLifecycleEvidence, key)) {
        if (Object.hasOwn(error.partialArtifacts, key)) continue;
        error.partialArtifacts[key] = structuredClone(failureLifecycleEvidence[key]);
      }
    }
  }
  return error;
}

function refreshFailureDiagnosticArtifacts(items) {
  for (const item of items.filter(candidate => candidate.status === "FAIL")) {
    const diagnosticArtifacts = {};
    for (const [name, filePath] of [
      ["screenshot", item.screenshotPath],
      ["trace", item.tracePath],
      ["browserConsole", item.browserConsolePath],
    ]) {
      if (!filePath || !fs.existsSync(filePath)) continue;
      diagnosticArtifacts[name] = {
        path: path.relative(outputDir, filePath),
        bytes: fs.statSync(filePath).size,
        sha256: sha256File(filePath),
      };
    }
    if (item.screenshotEvidence) {
      diagnosticArtifacts.screenshotEvidence = {
        ...item.screenshotEvidence,
        canonicalPath: item.screenshotEvidence.canonicalPath
          ? path.relative(outputDir, item.screenshotEvidence.canonicalPath)
          : "",
      };
    }
    item.diagnosticArtifacts = diagnosticArtifacts;
  }
}

function summarizeArtifactLifecycle(pruning, deduplication) {
  return {
    pruning: {
      scannedRoots: pruning.scannedRoots.map(value => path.relative(outputDir, value)),
      referencedFiles: pruning.referencedFiles,
      removedFiles: pruning.removedFiles.map(value => path.relative(outputDir, value)),
    },
    screenshotDeduplication: {
      referencedScreenshots: deduplication.referencedScreenshots,
      uniqueScreenshotFiles: deduplication.uniqueScreenshotFiles,
      duplicateScreenshotFilesRemoved: deduplication.duplicateScreenshotFilesRemoved,
      removed: deduplication.removed.map(item => ({
        ...item,
        path: path.relative(outputDir, item.path),
        canonicalPath: path.relative(outputDir, item.canonicalPath),
      })),
    },
  };
}

async function observePrimaryControlContext(
  browser,
  item,
  requested,
  runtimeState,
  candidateSelector = null,
  executionOwnerSelector = null,
) {
  if (runtimeState.has("__requestedObservedEnvelope")) return;
  const primaryControl = item.workflow.primaryControl;
  const primarySelector = primaryControl.selector ?? null;
  if (primaryControl.applicability === "required" && candidateSelector !== primarySelector) return;
  await browser.setCorrelationId(`${item.caseId}:schema-observation`, { inject: false });
  const rawObserved = await browser.observeRequestedObservedState({
    selector: primarySelector,
    ownerSelector: executionOwnerSelector || primarySelector,
    applicability: primaryControl.applicability,
  });
  await browser.setCorrelationId(`${item.caseId}:navigation`, { inject: false });
  const observed = runtimeObservedProjection(rawObserved);
  const envelope = assertRequestedObservedEnvelope({
    requested,
    observed,
    canonicalCase: canonicalById.get(item.caseId),
    nativeCase: item,
  });
  runtimeState.set("__requestedObservedEnvelope", envelope);
}

async function attestInitialRouteSettlingContext(browser, item, runtimeState) {
  assert(!runtimeState.has("__initialRouteSettling"),
    `${item.caseId} initial route settling context is duplicated`);
  const initialRoutePlan = buildInitialRouteSettlingPlan(item);
  const rawInitialObserved = await browser.observeRequestedObservedState({
    selector: "body",
    ownerSelector: "body",
    applicability: "required",
  });
  const initialRouteAttestation = await browser.attestInitialRouteSettling({
    controlSelector: initialRoutePlan.settledControl.selector,
    controlApplicability: initialRoutePlan.settledControl.applicability,
    expectedControlVisible: initialRoutePlan.settledControl.expectedVisible,
  });
  const initialRouteBinding = bindInitialRouteSettling(
    initialRoutePlan,
    initialRouteAttestation,
    rawInitialObserved.accountRole,
  );
  runtimeState.set("__initialRouteSettling", {
    plan: initialRoutePlan,
    attestation: initialRouteAttestation,
    binding: initialRouteBinding,
  });
  return rawInitialObserved;
}

async function executeVisualMatrix(adapter) {
  if (options.contractSuiteFinalizerFixture === "matrix-failure") {
    throw new Error("contract suite finalizer matrix failure");
  }
  if (["pass", "probe-secret", "adapter-secret", "disk-secret"].includes(
    options.contractSuiteFinalizerFixture)) {
    if (options.contractSuiteFinalizerFixture === "disk-secret") {
      fs.writeFileSync(path.join(outputDir, "retained-secret.txt"),
        "round2-finalizer-secret-canary\n", { mode: 0o600 });
    }
    const fixtureScreenshot = path.join(visualMatrixDir, "contract-probe.png");
    fs.writeFileSync(fixtureScreenshot, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN9sAAAAASUVORK5CYII=", "base64"));
    return [{
      id: "contract-suite-finalizer-visual-probe",
      canonicalCaseId: "UI-001",
      featureId: "V390-CONTRACT",
      screenId: "contract",
      screenRoute: "/contract",
      role: "operator",
      width: 1280,
      height: 720,
      theme: "light",
      correlationId: "contract-suite-finalizer-visual-probe:navigation",
      screenshotPath: fixtureScreenshot,
      measurement: { status: "PASS",
        ...(options.contractSuiteFinalizerFixture === "probe-secret"
          ? { contractDiagnostic: "round2-finalizer-secret-canary" } : {}) },
      expectedCase: { contractFixture: true },
      liveVideoSpec: null,
    }];
  }
  const probes = [];
  const nativeById = new Map(manifest.cases.map(item => [item.caseId, item]));
  for (const variant of expandVisualMatrixPlan(visualMatrixPlan)) {
      const item = nativeById.get(variant.canonicalCaseId);
      assert(item, `${variant.canonicalCaseId} visual representative native case missing`);
      const id = `visual-${variant.canonicalCaseId}-${variant.width}-${variant.theme}`;
      const storageStatePath = await caseRuntime.freshRoleStorageState(variant.accountRole, id);
      const browser = await adapter.openPage({
        httpBase: options.httpBase,
        pagePath: variant.screenRoute,
        timeoutMs: options.timeoutMs,
        width: variant.width,
        height: variant.height,
        storageStatePath,
        colorScheme: variant.theme,
        caseId: id,
        navigationCorrelationId: "",
        navigationInvocationId: `${id}:navigation`,
      });
      const screenshotPath = path.join(visualMatrixDir, `${id}.png`);
      try {
        assert(item.oracle.allowedStatuses.includes(browser.navigation.status), `${id} navigation status mismatch`);
        await browser.waitForSelector(variant.targetSelector);
        const liveCorrelationId = variant.liveVideoRequired ? `${id}:live-session` : "";
        if (variant.liveVideoRequired) {
          await prepareLiveVisualProbe(
            browser,
            visualMatrixPlan.liveVideoProbe,
            liveCorrelationId,
            id,
            variant.screenRoute,
          );
        }
        const caseBinding = {
          canonicalCaseId: variant.canonicalCaseId,
          featureId: variant.featureId,
          screenId: variant.screenId,
          screenRoute: variant.screenRoute,
          accountRole: variant.accountRole,
          targetSelector: variant.targetSelector,
        };
        const measurement = await browser.measureVisualState(variant.targetSelector, {
          caseBinding,
          requestedTheme: variant.theme,
          liveVideoSpec: variant.liveVideoRequired ? visualMatrixPlan.liveVideoProbe : null,
          liveCorrelationId,
        });
        if (variant.liveVideoRequired) {
          browser.attestRequestActionOwnershipPhase({
            phase: "post-action-observation",
            actionId: `${id}:live-session`,
            ownershipMode: "live-visual-measurement-complete",
          });
        }
        await browser.screenshot(screenshotPath, measurement, variant.accountRole);
        probes.push({
          id,
          canonicalCaseId: variant.canonicalCaseId,
          featureId: variant.featureId,
          screenId: variant.screenId,
          screenRoute: variant.screenRoute,
          role: variant.accountRole,
          width: variant.width,
          height: variant.height,
          theme: variant.theme,
          correlationId: `${id}:navigation`,
          screenshotPath,
          measurement,
          expectedCase: variant,
          liveVideoSpec: variant.liveVideoRequired ? visualMatrixPlan.liveVideoProbe : null,
        });
        if (variant.liveVideoRequired) await cleanupLiveVisualProbe(browser, visualMatrixPlan.liveVideoProbe, `${id}:cleanup`);
      } finally {
        await browser.close();
      }
  }
  return probes;
}

async function prepareLiveVisualProbe(browser, spec, correlationId, id, screenRoute) {
  await browser.waitForSelector(spec.tileSelector);
  await browser.attestInitialRouteSettling({
    controlSelector: spec.tileSelector,
    controlApplicability: "required",
    expectedControlVisible: true,
  });
  const actionId = `${id}:live-session`;
  await browser.beginActionNavigationLedger({
    actionId,
    correlationId,
    sourceRoute: screenRoute,
    sourceSelector: spec.tileSelector,
    expectedSourceVisible: true,
  });
  const rawSelector = spec.modeActionSelector.replace('data-mode-action="va-overlay"', 'data-mode-action="raw"');
  const raw = await browser.snapshot(rawSelector);
  assert(raw.exists && raw.visible, `${id} raw mode precondition missing`);
  let actionContext = await browser.beginRequestActionOwnership({
    phase: "primary-action",
    actionId,
    correlationId,
    ownershipKind: "visual-matrix-live-session",
    actionRequestEnvelopes: [
      {
        method: spec.session.method,
        urlPath: "/client/api/views/{viewId}/webrtc/session",
        runtimePathParameters: ["viewId"],
        allowedStatuses: spec.session.allowedStatuses,
        correlationId,
        correlationSource: "request-header",
        initiatorActionId: actionId,
        requestOwnershipKind: "visual-matrix-live-session",
      },
      {
        method: spec.session.answerMethod,
        urlPath: "/client/api/views/{viewId}/webrtc/session/{sessionId}/answer",
        runtimePathParameters: ["viewId", "sessionId"],
        allowedStatuses: spec.session.answerAllowedStatuses,
        correlationId,
        correlationSource: "request-header",
        initiatorActionId: actionId,
        requestOwnershipKind: "visual-matrix-live-session",
      },
    ],
  });
  try {
    await browser.click(rawSelector);
    await browser.waitForNetworkQuiet({ correlationId: "", minimumObservationMs: 500, quietMs: 200 });
    await browser.click(spec.modeActionSelector);
    await browser.waitForNetworkQuiet({ correlationId, minimumObservationMs: 750, quietMs: 250 });
    const hasVaSession = browser.networkEntries().some(entry => entry.phase === "request-start" &&
      entry.correlationId === correlationId && entry.method === "POST" &&
      entry.requestBody?.overlayMode === "va-overlay");
    if (!hasVaSession) {
      const playbackSelector = spec.controlSelectors.find(selector =>
        selector.includes('data-action="toggle-playback"'));
      assert(playbackSelector, `${id} playback action selector missing`);
      await browser.click(playbackSelector);
      await browser.waitForNetworkQuiet({ correlationId, minimumObservationMs: 750, quietMs: 250 });
    }
    await browser.waitForRequestActionResponses(actionContext);
    await browser.endRequestActionOwnership(actionContext);
    actionContext = null;
    browser.attestRequestActionOwnershipPhase({
      phase: "primary-action",
      actionId,
      ownershipMode: "live-visual-session-scope-ended-and-attested",
    });
    browser.attestRequestActionOwnershipPhase({
      phase: "independent-readback",
      actionId,
      ownershipMode: "not-applicable-live-visual-readback",
    });
  } catch (error) {
    if (actionContext) browser.cleanupRequestActionOwnership(error);
    throw error;
  }
  await browser.waitForSelector(spec.modeSelector);
  await browser.waitForLiveVideoReady({ videoSelector: spec.videoSelector, modeSelector: spec.modeSelector });
}

async function cleanupLiveVisualProbe(browser, spec, correlationId) {
  const stopSelector = spec.controlSelectors.find(selector => selector.includes('data-action="stop"'));
  if (!stopSelector) return;
  await browser.setCorrelationId(correlationId);
  const stop = await browser.snapshot(stopSelector);
  if (stop.exists && stop.visible && !stop.disabled) {
    await browser.click(stopSelector);
    await browser.waitForNetworkQuiet({ correlationId, minimumObservationMs: 300, quietMs: 150 });
  }
}

async function executeWorkflowSetup(item, storageStatePath, roleStateMap, caseRuntimeOwner, caseContext, trace) {
  for (const setup of item.workflow.setup) {
    if (setup.kind === "bind-role-session") {
      assert(setup.accountRole === item.accountRole, `${item.caseId} role setup drift`);
      assert(setup.required === (item.accountRole !== "anonymous"), `${item.caseId} role requirement drift`);
      if (setup.required) assert(storageStatePath, `${item.caseId} required role storage state missing`);
    } else if (setup.kind === "bind-action-role-session") {
      const actionRoleStatePath = caseContext.actionRoleStatePaths[setup.accountRole] ||
        (setup.accountRole === item.accountRole ? storageStatePath : await caseRuntimeOwner.freshRoleStorageState(
          setup.accountRole,
          `${item.caseId}-action-setup`,
        ));
      if (setup.accountRole !== "anonymous") assert(actionRoleStatePath,
        `${item.caseId} action role storage state missing: ${setup.accountRole}`);
      assert(setup.route === item.workflow.primaryControl.route,
        `${item.caseId} action role route drift`);
    } else if (setup.kind === "seed-reviewed-state") {
      assert(/^[a-f0-9]{64}$/.test(setup.semanticCallChainSha256), `${item.caseId} semantic seed digest invalid`);
      if (setup.persistedMutation) {
        assert(setup.beforeSnapshotRef && setup.fixtureId,
          `${item.caseId} persisted seed snapshot/fixture missing`);
        assert(caseContext.prepared && (caseContext.reviewedFixtureId || caseContext.fixtureId) === setup.fixtureId,
          `${item.caseId} persisted workflow seed owner mismatch`);
      }
    } else {
      throw new Error(`${item.caseId} unsupported setup kind: ${setup.kind}`);
    }
    trace.setup.push({ ...setup, status: "PASS" });
  }
}

async function waitForIntegrationReady(browser, item) {
  // 최초 조회와 저장 후 재조회가 끝나야 같은 화면의 다음 조작을 받을 수 있다.
  if (item.screenRoute === "/ops/vlm") {
    await browser.waitForSelector('[data-vms-integrations="vlm"][data-state="ready"]');
  } else if (item.screenRoute === "/ops/events" &&
      ["#alertDeliveryTest", "#alertDeliveryDryRun"].includes(item.workflow.primaryControl.selector)) {
    await browser.waitForSelector('[data-vms-integrations="alerts"][data-state="ready"]');
  }
}

async function activatePersistedControls(browser, item, action, lifecycle) {
  const selectors = Array.isArray(lifecycle.activationSelectors)
    ? lifecycle.activationSelectors
    : Array.from({ length: lifecycle.activationCount }, () => lifecycle.selector);
  assert(selectors.length === lifecycle.activationCount,
    `${item.caseId} persisted activation selector count drift`);
  for (const selector of selectors) {
    await browser.click(selector);
    await waitForIntegrationReady(browser, item);
    await browser.waitForNetworkQuiet({
      correlationId: action.semanticCompletion.correlationId,
      minimumObservationMs: 500,
      quietMs: 200,
    });
  }
}

async function preparePersistedUiLifecycle(browser, item, action, caseRuntimeOwner, caseContext) {
  const input = workflowInput(item, action.inputId, "reversible-fixture-record");
  const lifecycle = action.uiLifecycle;
  assert(lifecycle?.schema === "media-server.v390-ui-persisted-lifecycle.v1",
    `${item.caseId} persisted UI lifecycle schema missing`);
  const reviewedId = String(input.actualValue?.id || "");
  assert(reviewedId && lifecycle.fixtureBinding?.fixtureId === reviewedId,
    `${item.caseId} persisted UI lifecycle fixture ID drift`);
  const generated = lifecycle.fixtureBinding.channelIdSource === "next-registry-id";
  assert(generated === Boolean(caseContext.reviewedFixtureId) &&
    (!generated || (caseContext.reviewedFixtureId === reviewedId && /^[1-9]\d*$/.test(caseContext.fixtureId))),
  `${item.caseId} generated channel fixture binding drift`);
  const fixtureId = generated ? caseContext.fixtureId : reviewedId;
  assert(lifecycle.fixtureBinding.requestMethod === action.endpoint?.method &&
    lifecycle.fixtureBinding.requestPathTemplate === action.endpoint?.path,
  `${item.caseId} persisted UI lifecycle endpoint binding drift`);
  const operation = String(input.actualValue?.operation || "write");
  const captureSelection = uiWindows.get(item.caseId)==='mutation';
  const selected = async (selector, expected) => {
    await browser.confirmField(selector,expected);
    const snapshot=await browser.snapshot(selector);
    return typeof expected==='boolean'?snapshot.checked:snapshot.value;
  };
  const base = {
    schema: lifecycle.schema,
    adapter: lifecycle.adapter,
    fixtureId,
    ...(generated && { reviewedFixtureId:reviewedId }),
    operation,
    selector: action.selector,
    activationCount: 1,
    requestBinding: lifecycle.requestBinding ? structuredClone(lifecycle.requestBinding) : null,
    phases: [...lifecycle.requiredPhases],
  };

  if (lifecycle.adapter === "channel-source-view-pair") {
    const kind = input.actualValue?.kind || ({
      "SRC-002": "rtsp",
      "SRC-003": "http",
      "SRC-004": "whep",
      "SRC-005": "webrtc",
      "UI-109": "onvif",
      "SRC-066": "onvif",
    })[item.caseId] || "file";
    // 격리 환경의 기본 채널이 화면에 표시되어야 새 폼에서 실제 목록을 기준으로 ID를 배정한다.
    await browser.waitForSelector(operation === "create"
      ? "#channels-body tr:first-child [data-view-channel]"
      : `[data-view-channel=${JSON.stringify(fixtureId)}]`);
    if (operation==="create") await browser.click("#add-channel");
    else {
      await browser.click('[data-view-channel='+JSON.stringify(fixtureId)+']');
      await browser.click("#channel-edit-selected");
    }
    const form="#channel-form ";
    const inputId=await browser.evaluate("document.querySelector('#channel-form [name=channelId]').value");
    assert(inputId===fixtureId,"another channel was selected");
    await browser.waitForText("#channel-id-display",fixtureId);
    const fields={displayName:input.actualValue.displayName,kind};
    if (item.caseId==="SRC-009") fields.zone=input.actualValue.zone;
    if (item.caseId==="SRC-018") {
      fields.allowedRuleIds=input.actualValue.allowedRuleIds.join(",");
      fields.clientGroups=input.actualValue.clientGroups.join(",");
    }
    const [key,locator]={
      rtsp:["rtspUrl","rtsp://127.0.0.1:8554/"+fixtureId],
      http:["httpUrl","https://example.invalid/"+fixtureId+"/index.m3u8"],
      whep:["whepUrl","https://example.invalid/whep/"+fixtureId],
      webrtc:["webrtcSourceId","published-"+fixtureId],
      onvif:["onvifStreamUrl","rtsp://127.0.0.1:8554/"+fixtureId],
      file:["file",input.actualValue.file],
    }[kind];
    fields[key]=locator;
    for(const [name,value] of Object.entries(fields)) {
      assert(typeof value==="string" && value.length,"missing channel input");
      const selector=form+"[name="+name+"]";
      if (name==="kind" || name==="file") await browser.select(selector,value);
      else await browser.fill(selector,value);
      await browser.confirmField(selector,value);
    }
    for(const [name,value] of Object.entries(fields)) await browser.confirmField(form+"[name="+name+"]",value);
    if(captureSelection){
      const observed=await browser.snapshot(form+"[name="+key+"]");
      const [sourceKind, sourceField]=expectedChannelInput(item.caseId,fixtureId,input.actualValue);
      caseContext.mutationSelection={
        sourceId:inputId,
        source:mutationSourceWitness({kind:sourceKind,[sourceField]:observed.value}),
        kind:(await browser.snapshot(form+"[name=kind]")).value,
        displayName:mutationTextDigest((await browser.snapshot(form+"[name=displayName]")).value),
        ...(fields.zone && {zone:mutationTextDigest((await browser.snapshot(form+"[name=zone]")).value)}),
      };
    }
    return base;
  }

  if (["rule-va-delete", "rule-event-delete", "rule-profile-delete"].includes(lifecycle.adapter)) {
    const actionName = ({
      "rule-va-delete": "delete-va",
      "rule-event-delete": "delete-event-template",
      "rule-profile-delete": "delete-profile",
    })[lifecycle.adapter];
    const mode = ({
      "rule-va-delete": "va-rule",
      "rule-event-delete": "event-rule",
      "rule-profile-delete": "profile",
    })[lifecycle.adapter];
    const modeControl = ({
      "va-rule": "#opsAddVaRuleBtn",
      "event-rule": "#opsAddEventRuleBtn",
      profile: "#opsAddProfileBtn",
    })[mode];
    const section = ({
      "va-rule": "#opsVaRulesSection:not([hidden])",
      "event-rule": "#opsEventRulesSection:not([hidden])",
      profile: "#opsProfileRulesSection:not([hidden])",
    })[mode];
    await browser.click(modeControl);
    await browser.fill("#opsRulesFilterInput", "");
    await browser.click("#opsRulesRefresh");
    await browser.waitForSelector(section);
    await browser.waitForNetworkQuiet({ minimumObservationMs: 500, quietMs: 250 });
    if(ruleControls[item.caseId]?.kind==="reference-warning"){
      caseContext.ruleReferenceBefore=await observeRuleReferenceWarning(browser,item.caseId,caseContext.relationshipFixture);
      assert(caseContext.ruleReferenceBefore.length===0,"reference warning is already present before deletion");
    }
    const deleteSelector = `[data-ops-rule-action=${JSON.stringify(actionName)}][data-ops-rule-id=${JSON.stringify(fixtureId)}]`;
    const menuSelector = `tr:has(${deleteSelector}) details[data-testid="ops-context-actions"] > summary`;
    await browser.waitForSelector(menuSelector);
    await browser.click(menuSelector);
    return {
      ...base,
      selector: deleteSelector,
      activationCount: 2,
    };
  }

  if (["rule-va-save", "rule-event-save", "rule-profile-save"].includes(lifecycle.adapter)) {
    const mode = ({
      "rule-va-save": "va-rule",
      "rule-event-save": "event-rule",
      "rule-profile-save": "profile",
    })[lifecycle.adapter];
    // 격리된 생성 입력은 새 ID만 소유한다. 편집 가능한 필드는 제품 화면에서 조작한다.
    const value=input.actualValue;
    const idSelector={"va-rule":"#opsVaRuleIdInput","event-rule":"#opsEventRuleIdInput",profile:"#opsProfileIdInput"}[mode];
    const opened=await browser.evaluate("(async ({mode,operation,fixtureId,idSelector})=>{"+
      "await openOpsRulesEditor(mode,operation==='create'?'new':'edit',fixtureId);"+
      "const el=document.getElementById(idSelector.slice(1)); if(operation==='create' && el.type==='hidden')el.value=fixtureId;"+
      "return el.value;})("+JSON.stringify({mode,operation,fixtureId,idSelector})+")");
    assert(opened===fixtureId,"rule editor target differs");
    const fields=new Map();
    const set=async(selector,v,kind="fill")=>{
      if(v===undefined)return;
      if(Array.isArray(v))v=v.join(", ");
      if(kind==="check"){
        assert(typeof v==="boolean");
        if((await browser.snapshot(selector)).checked!==v)await browser.click(selector);
      } else await browser[kind](selector,v);
      await browser.confirmField(selector,v);
      fields.set(selector,v);
    };
    const options=async(selector)=>browser.evaluate("Array.from(document.querySelectorAll("+JSON.stringify(selector)+"),e=>e.value)");
    if(mode==="va-rule"){
      await set("#opsVaRuleNameInput","REVIEW4 "+item.caseId);
      for(const kind of ["Channel","Profile","TemplateSeed"]){
        const selector="#opsVaRule"+kind+"Select";
        const current=await browser.evaluate("document.querySelector("+JSON.stringify(selector)+").value");
        const choice=kind==="Profile" && value.profileId ? value.profileId :
          current || (await options(selector+" option:enabled")).find(Boolean);
        assert(choice,"missing rule dependency");
        await set(selector,choice,"select");
      }
      const geometry="#opsVaRuleGeometryPointsInput";
      if(value.polygon || !await browser.evaluate("document.querySelector('#opsVaRuleGeometryPointsInput').value")){
        if(!await browser.evaluate("document.querySelector('#opsVaRuleGeometryPointsInput').closest('details').open"))
          await browser.click("details:has(#opsVaRuleGeometryPointsInput) > summary");
        const points=value.polygon || [[0.2,0.2],[0.8,0.2],[0.8,0.8],[0.2,0.8]];
        await set(geometry,points.map(pair=>pair.join(",")).join("\n"));
      }
      if(item.caseId==="RULE-008")await set("#opsVaRuleEnabledInput","false","select");
      for(const field of registeredRuleForm(lifecycle.adapter,value).filter(row=>row.path.startsWith('analysis.trackingPolicy.'))){
        if(field.path==='analysis.trackingPolicy.reid' && value.tracker==='none'){
          const snapshot=await browser.snapshot(field.selector);
          assert(snapshot.exists && snapshot.value===field.value,"tracker without re-identification changed the dependent selection");
          caseContext.trackerDependentSelection={selector:field.selector,expected:field.value};
        }else await set(field.selector,field.value,field.kind);
      }
    } else {
      const event=mode==="event-rule";
      const prefix=event?"#opsEventRule":"#opsProfile";
      for(const {selector,value:expected,kind} of registeredRuleForm(lifecycle.adapter,value)){
        await set(selector,expected,kind);
      }
      const boxes=prefix+'ClassChecks input[type="checkbox"]';
      const classes=await options(boxes);
      const desired=value.trackingClasses || [classes[0]];
      assert(classes.length && desired.length && desired.every(c=>classes.includes(c)),"missing rule class");
      // 기본 선택과 목표가 같아도 실제 해제·재선택 및 화면 요약을 확인한다.
      if(value.trackingClasses){
        await browser.click("#opsProfileClassesClearBtn");
        assert(!(await options(boxes+":checked")).length,"profile categories not cleared");
      }
      for (const [index,name] of classes.entries()) {
        const selector=boxes+"[value="+JSON.stringify(name)+"]";
        if(event && index>0)fields.set(selector,(await browser.snapshot(selector)).checked);
        else await set(selector,desired.includes(name),"check");
      }
      if(value.trackingClasses){
        const rendered=await browser.evaluate(`(() => {
          const inputs=Array.from(document.querySelectorAll('#opsProfileClassChecks input:checked'));
          const summary=document.querySelector("#opsProfileClassesSummary");
          return {selector:"#opsProfileClassesSummary",visible:summary.checkVisibility({visibilityProperty:true,opacityProperty:true}),
            selected:inputs.map(box=>box.value),
            labels:inputs.map(box=>box.closest("label").querySelector(".ops-category-title").innerText.trim()),
            summary:summary.innerText.trim()};
        })()`);
        caseContext.trackingSummary={...rendered,fixtureId};
        assert(JSON.stringify(rendered.selected)===JSON.stringify(desired) &&
          rendered.labels.every(Boolean) && rendered.summary===rendered.labels.join(", "),"tracking category summary differs");
      }
    }
    caseContext.selectedControls=[];
    for(const [selector,want] of fields){
      await browser.confirmField(selector,want);
      const snapshot=await browser.snapshot(selector);
      caseContext.selectedControls.push({selector,observed:typeof want==="boolean"?snapshot.checked:snapshot.value});
    }
    if(caseContext.trackerDependentSelection){
      const {selector,expected}=caseContext.trackerDependentSelection;
      const snapshot=await browser.snapshot(selector);
      assert(snapshot.exists && snapshot.value===expected,"tracker dependent selection changed before saving");
      caseContext.selectedControls.push({selector,observed:snapshot.value});
    }
    assert(await browser.evaluate("document.querySelector("+JSON.stringify(idSelector)+").value")===fixtureId,"rule editor target changed");
    if(mode==="va-rule" && captureSelection){
      const channel=caseContext.selectedControls.find(row=>row.selector==="#opsVaRuleChannelSelect").observed;
      caseContext.mutationSelection=await caseRuntimeOwner.observeMutationDependency(item,caseContext,channel,"va-source");
    }
    return base;
  }

  if (lifecycle.adapter === "auth-user-create") {
    await browser.click("#add-user-btn");
    const password = caseRuntimeOwner.resolveSecretRef(`${item.caseId}:fixture-password`, {
      item,
      field: "password",
      caseContext,
    });
    await browser.fill('#user-form [name="username"]', fixtureId);
    await browser.fill('#user-form [name="displayName"]', input.actualValue?.displayName || `REVIEW4 ${item.caseId}`);
    await browser.fill('#user-form [name="password"]', password);
    await browser.fill('#user-form [name="confirmPassword"]', password);
    await browser.select('#user-form [name="role"]', "viewer");
    const viewId = String(caseRuntimeOwner.descriptor?.auth?.defaultViewId || "");
    assert(viewId, `${item.caseId} runtime default view is unavailable for user create`);
    const viewSelector = `[data-assignment-view][value=${JSON.stringify(viewId)}]`;
    await browser.waitForSelector(viewSelector);
    const view = await browser.snapshot(viewSelector);
    if (!view.checked) await browser.click(viewSelector);
    if(captureSelection){
      const selectViews=await browser.evaluate(
        'Array.from(document.querySelectorAll("#user-form [data-assignment-view]:checked"), input=>input.value)');
      assert(selectViews.length===1 && selectViews[0]===viewId,"fixture account view selection differs");
      caseContext.mutationSelection={
        ...(await caseRuntimeOwner.observeMutationDependency(item,caseContext,selectViews[0],"auth-view")),
        username:mutationTextDigest(await selected('#user-form [name="username"]',fixtureId)),
        displayName:mutationTextDigest(await selected('#user-form [name="displayName"]',input.actualValue.displayName)),
        role:await selected('#user-form [name="role"]',"viewer"),
      };
    }
    return base;
  }

  if (lifecycle.adapter === "auth-user-update") {
    const userSelector = `[data-user-view=${JSON.stringify(fixtureId)}]`;
    await browser.waitForSelector(userSelector);
    await browser.click(userSelector);
    await browser.click("#user-edit-selected");
    await browser.fill('#user-form [name="displayName"]', `${input.actualValue?.displayName || fixtureId} updated`);
    if(captureSelection){
      const roleSelector='#user-form [name="role"]',enabledSelector='#user-form [name="enabled"]';
      const scopeText=editedFixtureAccount.scopes.join('\n');
      await browser.select(roleSelector,editedFixtureAccount.role);
      await browser.fill('#user-scopes-input',scopeText);
      if((await browser.snapshot(enabledSelector)).checked!==editedFixtureAccount.enabled)await browser.click(enabledSelector);
      caseContext.mutationSelection={
        username:mutationTextDigest((await browser.snapshot('#user-form [name="username"]')).value),
        displayName:mutationTextDigest(await selected('#user-form [name="displayName"]',input.actualValue.displayName+" updated")),
        role:await selected(roleSelector,editedFixtureAccount.role),
        scopes:(await selected('#user-scopes-input',scopeText)).split('\n'),
        enabled:await selected(enabledSelector,editedFixtureAccount.enabled),
      };
    }
    return base;
  }

  if (["auth-access-approve", "auth-access-reject"].includes(lifecycle.adapter)) {
    const approve = lifecycle.adapter === "auth-access-approve";
    const actionSelector = approve
      ? `[data-request-approve=${JSON.stringify(fixtureId)}]`
      : `[data-request-reject=${JSON.stringify(fixtureId)}]`;
    await browser.waitForSelector(actionSelector);
    if (approve) {
      await browser.fill(`[data-request-approve-view=${JSON.stringify(fixtureId)}]`,
        caseRuntimeOwner.descriptor?.auth?.defaultViewId || "9001");
    }
    return {
      ...base,
      selector: actionSelector,
      activationCount: approve ? 1 : 2,
    };
  }

  if (lifecycle.adapter === "auth-access-request-create") {
    for (const [field, value] of Object.entries({
      username: fixtureId,
      displayName: input.actualValue?.displayName || `REVIEW4 ${item.caseId}`,
      contact: `${fixtureId}@example.invalid`,
      viewId: caseRuntimeOwner.descriptor?.auth?.defaultViewId || "9001",
      reason: `${item.caseId} exact workflow verification`,
    })) {
      await browser.fill(`#request-form [name=${JSON.stringify(field)}]`, value);
    }
    return base;
  }

  if (lifecycle.adapter === "vlm-profile-save") {
    await browser.click('[data-vlm-option-id="local-qwen3-vl-8b"]');
    await browser.fill("#opsVlmProfileId", fixtureId);
    if(captureSelection)caseContext.mutationSelection={
      id:mutationTextDigest(await selected("#opsVlmProfileId",fixtureId)),
      selectedOptionId:mutationTextDigest(await browser.evaluate("opsVlmSelectedOptionId")),
    };
    return base;
  }

  if (lifecycle.adapter === "vlm-profile-delete") {
    return {
      ...base,
      selector: `[data-delete-vlm-profile=${JSON.stringify(fixtureId)}]`,
      activationCount: 2,
    };
  }

  if (lifecycle.adapter === "event-review-save") {
    const rowSelector = `[data-event-review-row][data-event-id=${JSON.stringify(fixtureId)}]`;
    await browser.waitForSelector(`${rowSelector} [data-event-review-save]`);
    const values = input.actualValue;
    const selected = {};
    for (const name of Object.keys(reviewFields(values))) {
      const selector = rowSelector + ' [data-event-review-field="' + name + '"]';
      const value = values[name];
      await browser.waitForSelector(selector);
      if (name==="incidentStatus" || name==="reviewStatus" || name==="classification") {
        if (name==="incidentStatus") assert(incidentStates.includes(value),"unsupported incident status");
        await browser.select(selector,value);
      } else if (name==="reanalysisRequested") {
        assert(typeof value==="boolean","non-boolean correction input");
        if ((await browser.snapshot(selector)).checked!==value) await browser.click(selector);
      } else {
        await browser.fill(selector,Array.isArray(value)?value.join(", "):value);
      }
      await browser.confirmField(selector,Array.isArray(value)?value.join(", "):value);
      selected[name]=value;
    }
    caseContext.selectedReviewFields = reviewFields(selected);
    return { ...base, selector: `${rowSelector} [data-event-review-save]` };
  }

  if (["alert-delivery-persist-test", "alert-delivery-dry-run"].includes(lifecycle.adapter)) {
    await browser.waitForSelector("#alertDeliveryId");
    await browser.fill("#alertDeliveryId", fixtureId);
    await browser.select("#alertDeliveryKind", input.actualValue?.deliveryKind || "webhook");
    await browser.fill("#alertDeliveryLabel", input.actualValue?.deliveryLabel || `REVIEW4 ${item.caseId}`);
    await browser.fill("#alertDeliveryEndpoint",
      input.actualValue?.deliveryEndpoint || `https://alerts.example.invalid/${fixtureId}`);
    const enabled = await browser.snapshot("#alertDeliveryEnabled");
    const expectedEnabled = input.actualValue?.deliveryEnabled !== false;
    if (enabled.checked !== expectedEnabled) await browser.click("#alertDeliveryEnabled");
    if(captureSelection)caseContext.mutationSelection={
      id:mutationTextDigest(await selected("#alertDeliveryId",fixtureId)),
      kind:await selected("#alertDeliveryKind",input.actualValue.deliveryKind),
      label:mutationTextDigest(await selected("#alertDeliveryLabel",input.actualValue.deliveryLabel)),
      endpoint:mutationTextDigest(await selected("#alertDeliveryEndpoint",input.actualValue.deliveryEndpoint)),
      enabled:await selected("#alertDeliveryEnabled",expectedEnabled),
    };
    const activationSelectors = lifecycle.adapter === "alert-delivery-persist-test"
      ? ["#alertDeliverySave", "#alertDeliveryTest"]
      : ["#alertDeliveryDryRun"];
    for (const selector of activationSelectors) {
      const control = await browser.snapshot(selector);
      assert(control.exists && control.visible && !control.disabled,
        `${item.caseId} alert delivery control is unavailable: ${selector}`);
    }
    return {
      ...base,
      selector: activationSelectors[0],
      activationCount: activationSelectors.length,
      activationSelectors,
    };
  }

  if (lifecycle.adapter === "client-layout-save") {
    const state = await browser.evaluate(`(() => ({
      loaded: Boolean(typeof livePreferenceState !== 'undefined' && livePreferenceState.loaded),
      control: Boolean(document.getElementById('liveSaveLayoutPreference'))
    }))()`);
    assert(state?.loaded === true && state?.control === true,
      `${item.caseId} client layout preference UI was not initialized`);
    const saveBefore = await browser.snapshot("#liveSaveLayoutPreference");
    if (!saveBefore.visible) await browser.click("details.workspace-actions > summary");
    const grid = await browser.snapshot("#liveGridSize");
    const density = await browser.snapshot("#liveDensity");
    const dock = await browser.snapshot("#liveDockSide");
    const nextGrid = grid.optionValues.find(value => value && !grid.selectedValues.includes(value));
    const nextDensity = density.selectedValues[0] === "compact" ? "comfortable" : "compact";
    const nextDock = dock.selectedValues[0] === "right" ? "left" : "right";
    assert(nextGrid && density.optionValues.includes(nextDensity) && dock.optionValues.includes(nextDock),
      `${item.caseId} client layout alternate grid/density/dock values are unavailable`);
    await browser.select("#liveGridSize", nextGrid);
    await browser.select("#liveDensity", nextDensity);
    await browser.select("#liveDockSide", nextDock);
    return {
      ...base,
      configuredLayout: { gridSize: Number(nextGrid), density: nextDensity, dockSide: nextDock },
    };
  }

  throw new Error(`${item.caseId} unsupported persisted UI lifecycle adapter: ${lifecycle.adapter}`);
}

function assertPersistedRequestBinding(networkResponses, action, lifecycle, caseId) {
  const request = action.semanticCompletion?.request;
  assert(request && lifecycle?.fixtureId, `${caseId} persisted request binding contract missing`);
  if (lifecycle.requestBinding?.mode === "ordered-exact-requests") {
    let previousIndex = -1;
    const observed = lifecycle.requestBinding.expectedRequests.map(expected => {
      const urlPath = expected.pathTemplate.replaceAll("{fixtureId}", encodeURIComponent(lifecycle.fixtureId));
      const matches = networkResponses.map((entry, index) => ({ entry, index })).filter(({ entry, index }) => {
        let pathname = "";
        try { pathname = new URL(entry.url, "http://127.0.0.1").pathname; } catch { pathname = ""; }
        return index > previousIndex && entry.phase === "response" &&
          entry.correlationId === request.correlationId &&
          entry.method === expected.method && pathname === urlPath &&
          entry.status >= 200 && entry.status < 300;
      });
      assert(matches.length === 1,
        `${caseId} persisted exact request did not uniquely bind ${expected.method} ${urlPath}: ${matches.length}`);
      previousIndex = matches[0].index;
      return {
        method: expected.method,
        urlPath,
        status: matches[0].entry.status,
        requestId: matches[0].entry.requestId,
        responseIndex: matches[0].index,
      };
    });
    return {
      fixtureId: lifecycle.fixtureId,
      mode: lifecycle.requestBinding.mode,
      requests: observed,
      correlationId: request.correlationId,
    };
  }
  if (lifecycle.requestBinding?.mode === "ordered-source-view-pair") {
    const observed = orderedChannelWrites(networkResponses, lifecycle, request.correlationId);
    return {
      fixtureId: lifecycle.fixtureId,
      mode: lifecycle.requestBinding.mode,
      requests: observed,
      correlationId: request.correlationId,
    };
  }
  const matches = networkResponses.filter(entry => {
    let pathname = "";
    try { pathname = new URL(entry.url, "http://127.0.0.1").pathname; } catch { pathname = ""; }
    return entry.phase === "response" &&
      entry.correlationId === request.correlationId &&
      entry.method === request.method &&
      pathname === request.urlPath &&
      request.allowedStatuses.includes(entry.status);
  });
  assert(matches.length === 1,
    `${caseId} persisted request was not uniquely bound to ${request.method} ${request.urlPath}: ${matches.length}`);
  if (lifecycle.requestBinding?.mode === "atomic-pair") {
    const requestStart = networkResponses.find(entry =>
      entry.phase === "request-start" && entry.requestId === matches[0].requestId);
    assert(requestStart?.requestBody?.sourceIdentity?.sourceId === lifecycle.fixtureId &&
      requestStart?.requestBody?.publishedViewIdentity?.sourceId === lifecycle.fixtureId &&
      requestStart?.requestBody?.publishedViewIdentity?.viewId === lifecycle.fixtureId,
    `${caseId} atomic source/view request body identities are not bound to the fixture`);
  }
  return {
    fixtureId: lifecycle.fixtureId,
    mode: lifecycle.requestBinding?.mode || "single-request",
    method: request.method,
    urlPath: request.urlPath,
    status: matches[0].status,
    requestId: matches[0].requestId,
    correlationId: request.correlationId,
  };
}

async function prepareFormSubmitUiLifecycle(browser, item, action, caseRuntimeOwner, caseContext) {
  const lifecycle = action.uiLifecycle;
  assert(lifecycle?.schema === "media-server.v390-ui-form-lifecycle.v1" && lifecycle.adapter,
    `${item.caseId} typed form UI lifecycle schema/adapter missing`);
  assert(lifecycle.formSelector === action.selector && lifecycle.submitSelector === action.submitSelector,
    `${item.caseId} typed form UI lifecycle selector binding drift`);
  assert(Array.isArray(lifecycle.fieldControls) && lifecycle.fieldControls.length === action.fields.length &&
    lifecycle.fieldControls.every((field, index) => field.name === action.fields[index]),
  `${item.caseId} typed form UI lifecycle field order drift`);
  if (lifecycle.entrySelector) {
    const entry = await browser.snapshot(lifecycle.entrySelector);
    assert(entry.exists && entry.visible && !entry.disabled,
      `${item.caseId} form entry control is unavailable: ${lifecycle.entrySelector}`);
    await browser.click(lifecycle.entrySelector);
  }
  await browser.waitForSelector(lifecycle.formSelector);
  const submit = await browser.snapshot(lifecycle.submitSelector);
  assert(submit.exists && submit.visible && !submit.disabled,
    `${item.caseId} form submit control is unavailable: ${lifecycle.submitSelector}`);
  const deferredFixture = await caseRuntimeOwner.prepareDeferredFormFixture(item, caseContext);
  return {
    schema: lifecycle.schema,
    adapter: lifecycle.adapter,
    formSelector: lifecycle.formSelector,
    submitSelector: lifecycle.submitSelector,
    entrySelector: lifecycle.entrySelector || null,
    fieldControls: structuredClone(lifecycle.fieldControls),
    phases: [...lifecycle.requiredPhases],
    deferredFixture,
  };
}

async function applyTypedFormInputs(
  browser,
  item,
  action,
  input,
  caseRuntimeOwner,
  caseContext,
  lifecycle,
) {
  const applied = [];
  for (const field of lifecycle.fieldControls) {
    let value = resolveRuntimeInputValue(
      input.actualValue?.[field.name],
      item,
      field.name,
      caseRuntimeOwner,
      caseContext,
    );
    if (field.valueSource === "runtime-default-view") {
      value = String(caseRuntimeOwner.descriptor?.auth?.defaultViewId || "");
      assert(value, `${item.caseId} runtime default view is unavailable for ${field.name}`);
    }
    if (input.actualValue?.[field.name]?.secretRef) browser.registerRuntimeSecret(value);
    const selector = `${lifecycle.formSelector} [name=${JSON.stringify(field.name)}]`;
    if (field.control === "fill") {
      await browser.fill(selector, value);
    } else if (field.control === "readonly-value") {
      const before = await browser.snapshot(selector);
      assert(field.expectedValue === value && before.exists && before.visible &&
        before.readOnly === true && before.value === field.expectedValue,
        `${item.caseId} readonly form value drift: ${field.name}`);
    } else if (field.control === "select") {
      await browser.select(selector, value);
    } else if (field.control === "check") {
      const before = await browser.snapshot(selector);
      assert(["true","false",true,false].includes(value),"invalid checkbox input");
      const expectedChecked = value === "true" || value === true;
      if (before.checked !== expectedChecked) await browser.click(selector);
    } else if (field.control === "hidden-binding") {
      assert(field.bindingSelector, `${item.caseId} hidden field binding selector missing: ${field.name}`);
      if (field.valueSource === "runtime-default-view") {
        value = String(caseRuntimeOwner.descriptor?.auth?.defaultViewId || "");
      }
      assert(value, `${item.caseId} hidden field runtime binding value missing: ${field.name}`);
      const bindingSelector = `${field.bindingSelector}[value=${JSON.stringify(value)}]`;
      await browser.waitForSelector(bindingSelector);
      const before = await browser.snapshot(bindingSelector);
      assert(before.exists && before.visible,
        `${item.caseId} hidden field product binding is unavailable: ${bindingSelector}`);
      if (!before.checked) await browser.click(bindingSelector);
      const hidden = await browser.snapshot(selector);
      assert(hidden.value.split(",").includes(value),
        `${item.caseId} hidden field did not bind product selection: ${field.name}`);
    } else {
      throw new Error(`${item.caseId} unsupported typed form control: ${field.control}`);
    }
    if (["select","check","fill"].includes(field.control)) {
      await browser.confirmField(selector,field.control==="check" ? String(value)==="true" : value);
    }
    applied.push({
      name: field.name,
      control: field.control,
      valueSource: field.valueSource || (input.actualValue?.[field.name]?.secretRef ? "runtime-secret-ref" : "manifest-input"),
      status: "PASS",
    });
  }
  return applied;
}

function captureFormResponseIdentity(networkResponses, action, lifecycle, caseId, submittedInput) {
  const request = action.semanticCompletion?.request;
  assert(request && lifecycle?.adapter, `${caseId} form response identity contract missing`);
  const documentContract = documentFormSubmitContracts.get(caseId) || null;
  if (documentContract) {
    assert(request.method === "POST" &&
      request.urlPath === documentContract.path &&
      JSON.stringify(request.allowedStatuses) === JSON.stringify(documentContract.statuses),
    `${caseId} document form submit contract drift`);
    return {
      ...bindDocumentFormSubmission(networkResponses, {
        method: request.method,
        path: request.urlPath,
        allowedStatuses: request.allowedStatuses,
        expectedRedirectPath: documentContract.redirectPath,
      }),
      adapter: lifecycle.adapter,
      productIdentity: null,
    };
  }
  const matches = networkResponses.filter(entry => {
    let pathname = "";
    try { pathname = new URL(entry.url, "http://127.0.0.1").pathname; } catch { pathname = ""; }
    return entry.phase === "response" &&
      entry.correlationId === request.correlationId &&
      entry.method === request.method &&
      pathname === request.urlPath &&
      request.allowedStatuses.includes(entry.status);
  });
  const pathResponses = networkResponses.filter(entry => {
    let pathname = "";
    try { pathname = new URL(entry.url, "http://127.0.0.1").pathname; } catch { pathname = ""; }
    return entry.phase === "response" && entry.method === request.method && pathname === request.urlPath;
  });
  assert(matches.length === 1,
    `${caseId} form response was not uniquely bound to ${request.method} ${request.urlPath}: ${matches.length}; ` +
    `pathResponses=${JSON.stringify(pathResponses.map(entry => ({ status: entry.status, correlated: entry.correlationId === request.correlationId })))}`);
  const productIdentity = matches[0].safeResponseBody || null;
  const expectedUsername = String(submittedInput?.username || "");
  if (lifecycle.adapter === "auth-user-create") {
    assert(productIdentity?.username === expectedUsername,
      `${caseId} user-create response identity drift`);
  } else if (lifecycle.adapter === "auth-invite-create") {
    assert(productIdentity?.username === expectedUsername && productIdentity?.inviteId &&
      productIdentity.tokenPresent === true && productIdentity.setupUrlTokenBound === true,
    `${caseId} invite response identity/token binding drift`);
  } else if (lifecycle.adapter === "auth-access-request-create") {
    assert(productIdentity?.username === expectedUsername && productIdentity?.requestId,
      `${caseId} access-request response identity drift`);
  }
  return {
    schema: "media-server.v390-ui-form-response-identity.v1",
    adapter: lifecycle.adapter,
    method: request.method,
    urlPath: request.urlPath,
    status: matches[0].status,
    requestId: matches[0].requestId,
    correlationId: request.correlationId,
    productIdentity: productIdentity ? structuredClone(productIdentity) : null,
  };
}

async function executeCaseNativeAction(browser, item, action, runtimeState, caseRuntimeOwner, caseContext) {
  action = bindRuntimeDefaultViewRequest(item, action, caseRuntimeOwner);
  const persistedLifecycle = action.kind === "execute-persisted-action"
    ? runtimeState.get("__persistedUiLifecycle")
    : null;
  const formLifecycle = action.kind === "submit-form"
    ? runtimeState.get("__formSubmitUiLifecycle")
    : null;
  if (action.semanticCompletion?.phase === "primary-action") {
    assert(!runtimeState.has("__primaryNavigationLifecycleStart"),
      `${item.caseId} primary navigation lifecycle start is duplicated`);
    assert(runtimeState.has("__initialRouteSettling"),
      `${item.caseId} primary action preceded initial route settling`);
    const initialRoutePlan = runtimeState.get("__initialRouteSettling").plan;
    const sourceSelector = formLifecycle?.submitSelector || action.submitSelector ||
      persistedLifecycle?.selector || action.selector ||
      item.workflow.primaryControl.selector || "body";
    const actionLedgerStart = await browser.beginActionNavigationLedger({
      actionId: action.semanticCompletion.actionId,
      correlationId: action.semanticCompletion.correlationId,
      sourceRoute: initialRoutePlan.actionSource.route,
      sourceSelector,
      expectedSourceVisible: action.kind !== "assert-hidden-control",
    });
    runtimeState.set("__primaryActionLedgerStart", actionLedgerStart);
    runtimeState.set("__primaryNavigationLifecycleStart",
      actionLedgerStart.navigationCheckpoint);
  }
  if (action.kind === "verify-independent-readback") {
    return executeIndependentReadback(
      browser,
      item,
      action,
      runtimeState,
      caseRuntimeOwner,
      caseContext,
    );
  }
  if (action.kind === "execute-endpoint-action") {
    return executeEndpointOwnedAction(
      browser,
      item,
      action,
      runtimeState,
      caseRuntimeOwner,
      caseContext,
    );
  }

  if (action.kind === "execute-persisted-action") {
    assert(persistedLifecycle?.selector, `${item.caseId} persisted UI lifecycle was not prepared`);
  }
  if (action.kind === "submit-form") {
    assert(formLifecycle?.submitSelector, `${item.caseId} form UI lifecycle was not prepared`);
  }
  const snapshotSelector = formLifecycle?.submitSelector || action.submitSelector || persistedLifecycle?.selector || action.selector ||
    item.workflow.primaryControl.selector || "body";
  const before = await browser.snapshot(snapshotSelector);
  assert(before.exists, `${item.caseId} control missing: ${action.selector}`);
  if (["assert-product-state", "assert-product-boundary", "assert-route-read-model", "assert-visible-read-model"].includes(action.kind)) {
    assert(before.visible, `${item.caseId} read model is not visible: ${action.selector}`);
    return semanticAssertionResult(browser, item, action, before, snapshotSelector, runtimeState, caseRuntimeOwner, caseContext);
  }
  if (action.kind === "assert-hidden-control") {
    assert(action.expectedExists === true && !before.visible, `${item.caseId} hidden control state mismatch`);
    return semanticAssertionResult(browser, item, action, before, snapshotSelector, runtimeState, caseRuntimeOwner, caseContext);
  }
  if (action.kind === "assert-disabled-control") {
    assert(before.disabled === true, `${item.caseId} control is not disabled: ${action.selector}`);
    return semanticAssertionResult(browser, item, action, before, snapshotSelector, runtimeState, caseRuntimeOwner, caseContext);
  }
  if (action.kind === "assert-enabled-control") {
    assert(before.visible && before.disabled === false, `${item.caseId} control is not enabled: ${action.selector}`);
    return semanticAssertionResult(browser, item, action, before, snapshotSelector, runtimeState, caseRuntimeOwner, caseContext);
  }
  if (action.kind === "assert-link-target") {
    assert(before.tag === "a" && before.href.startsWith("/"), `${item.caseId} same-origin link target missing`);
    return semanticAssertionResult(browser, item, action, before, snapshotSelector, runtimeState, caseRuntimeOwner, caseContext);
  }
  if (action.kind === "assert-seeded-select") {
    const nonEmpty = before.optionValues.filter(Boolean);
    assert(before.tag === "select" && nonEmpty.length >= action.minimumNonEmptyOptions,
      `${item.caseId} server-seeded select option missing`);
    return semanticAssertionResult(
      browser,
      item,
      action,
      { ...before, nonEmptyOptionCount: nonEmpty.length },
      snapshotSelector,
      runtimeState,
      caseRuntimeOwner,
      caseContext,
    );
  }

  runtimeState.set(action.selector, { kind: action.kind, snapshot: before });
  const composedClientPlan = action.kind === "activate-control"
    ? await prepareComposedClientActionRequestPlan(browser, item, action)
    : null;
  const postconditions = composedClientPlan?.postconditions ||
    action.semanticCompletion.localTransition?.postconditions || [];
  const beforePostconditionSnapshots = {};
  for (const condition of postconditions) {
    beforePostconditionSnapshots[condition.selector] = await browser.snapshot(condition.selector);
  }
  const beforeRequests = browser.networkEntries();
  const prerequisites = action.semanticCompletion.localTransition?.prerequisiteRequests;
  const prerequisiteEvidence = prerequisites ? prerequisiteResponses(beforeRequests, prerequisites, item.caseId) : null;
  const networkStart = beforeRequests.length;
  const localActionRequestEnvelopes = !composedClientPlan &&
      action.kind === "activate-control" &&
      Array.isArray(action.semanticCompletion.localTransition?.requiredRequests) &&
      action.semanticCompletion.localTransition.requiredRequests.length > 0
    ? action.semanticCompletion.localTransition.requiredRequests.map(request => ({
        ...structuredClone(request),
        targetMatchMode: "pathname",
        correlationId: action.semanticCompletion.correlationId,
        correlationSource: "request-header",
        initiatorActionId: action.semanticCompletion.actionId,
        requestOwnershipKind: "primary-action",
      }))
    : null;
  const actionRequestEnvelopes = action.kind === "execute-persisted-action" &&
      Array.isArray(persistedLifecycle?.requestBinding?.expectedRequests) &&
      persistedLifecycle.requestBinding.expectedRequests.length > 1
    ? persistedLifecycle.requestBinding.expectedRequests.map(expected => ({
        ...action.semanticCompletion.request,
        method: String(expected.method || "").toUpperCase(),
        urlPathTemplate: String(expected.pathTemplate || ""),
        urlPath: String(expected.pathTemplate || "")
          .replaceAll("{fixtureId}", encodeURIComponent(persistedLifecycle.fixtureId)),
      }))
    : (composedClientPlan?.initialRequestEnvelopes || localActionRequestEnvelopes || null);
  const requestActionContext = await browser.beginRequestActionOwnership({
    phase: "primary-action",
    actionId: action.semanticCompletion.actionId,
    correlationId: action.semanticCompletion.correlationId,
    ownershipKind: "primary-action",
    actionRequestEnvelope: actionRequestEnvelopes
      ? null
      : action.semanticCompletion.request || null,
    actionRequestEnvelopes,
    actionRequestKind: documentFormSubmitContracts.has(item.caseId)
      ? "document-navigation"
      : "application-fetch",
  });
  let executedKind = "";
  let typedFormInputs = null;
  let submittedFormInput = null;
  let originalSessionCookie = "";
  let runtimeSecretRedaction = null;
  let inviteDomSecretCapture = null;
  let composedClientLive = null;
  let primaryFailure = null;
  try {
    if (action.kind === "toggle-details") {
      assert(before.tag === "details", `${item.caseId} details contract mismatch`);
      await browser.click(`${action.selector} > summary`);
      executedKind = "click";
    } else if (action.kind === "fill-control") {
      assert(["input", "textarea"].includes(before.tag), `${item.caseId} fill control contract mismatch`);
      await browser.fill(action.selector, action.value);
      executedKind = "fill";
    } else if (action.kind === "toggle-checkbox") {
      assert(before.tag === "input", `${item.caseId} checkbox control contract mismatch`);
      await browser.click(action.selector);
      executedKind = "click";
    } else if (action.kind === "select-control") {
      assert(before.tag === "select" && before.optionValues.includes(action.value),
        `${item.caseId} exact select option missing: ${action.value}`);
      await browser.select(action.selector, action.value);
      executedKind = "select";
    } else if (action.kind === "activate-control") {
      assert(before.visible && before.disabled === false, `${item.caseId} activate control is not actionable`);
      composedClientLive = await executeComposedClientLiveAction(
        browser,
        item,
        action,
        caseContext,
        networkStart,
        requestActionContext,
        composedClientPlan,
      );
      if (composedClientLive) {
        executedKind = composedClientLive.kind;
      } else {
        if (action.semanticCompletion.localTransition?.type === "follow-link") {
          await browser.clickDocumentNavigation(action.selector, {
            invocationId: `${item.caseId}:${action.actionId}:document-navigation`,
            kind: "local-link-document-navigation",
          });
        } else {
          await browser.click(action.selector);
        }
        executedKind = "click";
      }
    } else if (action.kind === "submit-form") {
      const input = workflowInput(item, action.inputId, "form-values");
      submittedFormInput = input.actualValue || {};
      typedFormInputs = await applyTypedFormInputs(
        browser,
        item,
        action,
        input,
        caseRuntimeOwner,
        caseContext,
        formLifecycle,
      );
      if (item.caseId === "UI-005") {
        originalSessionCookie = await browser.cookieHeader();
        assert(originalSessionCookie, `${item.caseId} pre-logout session cookie missing`);
        browser.registerRuntimeSecret(originalSessionCookie);
        caseRuntimeOwner.registerObservedSecret(
          item,
          caseContext,
          "pre-logout-session-cookie",
          originalSessionCookie,
        );
      }
      if (documentFormSubmitContracts.has(item.caseId)) {
        await browser.submitDocumentForm(formLifecycle.submitSelector, {
          invocationId: `${item.caseId}:form-submit-document-navigation`,
        });
      } else {
        await browser.click(formLifecycle.submitSelector);
      }
      executedKind = "submit";
    } else if (action.kind === "execute-persisted-action") {
      workflowInput(item, action.inputId, "reversible-fixture-record");
      assert(Boolean(action.endpoint) !== Boolean(action.localAction),
        `${item.caseId} persisted action endpoint/local action must be exclusive`);
      if (persistedLifecycle.adapter==="event-review-save") {
        const values = workflowInput(item, action.inputId, "reversible-fixture-record").actualValue;
        const row = '[data-event-review-row][data-event-id="'+caseContext.fixtureId+'"]';
        for (const name of Object.keys(reviewFields(values))) {
          const value=values[name];
          await browser.confirmField(row+' [data-event-review-field="'+name+'"]',Array.isArray(value)?value.join(", "):value);
        }
        caseContext.submittedReviewFields=reviewFields(values);
      }
      await activatePersistedControls(browser, item, action, persistedLifecycle);
      if (/^RULE-0(2[6-9]|3[0-3])$/.test(item.caseId))
        await browser.waitForSelector('[data-rule-save-progress][data-state="complete"]');
      executedKind = "persisted-control";
    } else {
      throw new Error(`${item.caseId} unsupported case-native action: ${action.kind}`);
    }
    if (persistedLifecycle?.adapter === "channel-source-view-pair") {
      await browser.waitForRequestActionResponses(requestActionContext);
      await browser.waitForSelector('[data-channel-progress][data-state="confirmed"]');
    } else if (localActionRequestEnvelopes) {
      await browser.waitForRequestActionResponses(requestActionContext);
    }
    await browser.waitForNetworkQuiet({
      correlationId: action.semanticCompletion.correlationId,
      minimumObservationMs: 750,
      quietMs: 250,
    });
    inviteDomSecretCapture = ["AUTH-015", "AUTH-033"].includes(item.caseId)
      ? await browser.captureInviteRuntimeSecret()
      : null;
    runtimeSecretRedaction = await browser.redactObservedSecrets();
    if (["AUTH-015", "AUTH-033"].includes(item.caseId)) {
      assert((inviteDomSecretCapture?.textPresent !== true || inviteDomSecretCapture?.captured === true) &&
        runtimeSecretRedaction.residualSecrets === 0,
      `${item.caseId} issued invite token was not registered or remained in the evidence DOM: ` +
        JSON.stringify({ inviteDomSecretCapture, runtimeSecretRedaction }));
    }
  } catch (error) {
    primaryFailure = error;
    throw error;
  } finally {
    if (persistedLifecycle?.reviewedFixtureId) {
      caseContext.ownedChannelCreates = confirmedChannelCreates(browser.networkEntries().slice(networkStart),
        persistedLifecycle.fixtureId, action.semanticCompletion.correlationId);
    }
    await endRequestActionOwnershipPreservingPrimary(
      browser,
      requestActionContext,
      primaryFailure,
    );
  }
  browser.attestRequestActionOwnershipPhase({
    phase: "primary-action",
    actionId: action.semanticCompletion.actionId,
    ownershipMode: "primary-scope-ended-and-attested",
  });
  const after = await browser.snapshot(snapshotSelector);
  if (action.kind === "toggle-checkbox") {
    assert(after.checked !== before.checked, `${item.caseId} checkbox did not toggle`);
  }
  const completionAction = materializeComposedClientCompletion(
    semanticCompletionAction(action, item),
    composedClientLive,
  );
  const actionEvidence = {
    ...completionAction,
    ...(prerequisiteEvidence ? { prerequisiteResponses: prerequisiteEvidence } : {}),
    controlSelector: action.semanticCompletion.controlSelector || snapshotSelector,
    executedControlSelector: snapshotSelector,
    executedKind,
    ...(persistedLifecycle ? { persistedUiLifecycle: structuredClone(persistedLifecycle) } : {}),
    ...(formLifecycle ? {
      formUiLifecycle: structuredClone(formLifecycle),
      typedFormInputs,
      ...(inviteDomSecretCapture ? { inviteDomSecretCapture } : {}),
      runtimeSecretRedaction,
    } : {}),
    ...(composedClientLive ? { composedClientLive: structuredClone(composedClientLive) } : {}),
    before,
    after,
    status: "PASS",
  };
  const networkResponses = browser.networkEntries().slice(networkStart);
  const persistedRequestBinding = action.kind === "execute-persisted-action"
    ? assertPersistedRequestBinding(networkResponses, action, persistedLifecycle, item.caseId)
    : null;
  const formResponseIdentity = action.kind === "submit-form"
    ? captureFormResponseIdentity(
        networkResponses,
        action,
        formLifecycle,
        item.caseId,
        submittedFormInput,
      )
    : null;
  const boundActionEvidence = {
    ...actionEvidence,
    ...(persistedRequestBinding ? { persistedRequestBinding } : {}),
    ...(formResponseIdentity ? { formResponseIdentity } : {}),
  };
  assert(!runtimeState.has("__pendingPrimaryCompletion"),
    `${item.caseId} multiple pending primary actions are forbidden`);
  runtimeState.set("__pendingPrimaryCompletion", {
    action,
    actionEvidence: boundActionEvidence,
    before,
    after,
    networkResponses,
    persistedRequestBinding,
    formResponseIdentity,
    originalSessionCookie,
    beforePostconditionSnapshots: composedClientLive?.transitionBeforeSnapshots &&
        Object.keys(composedClientLive.transitionBeforeSnapshots).length > 0
      ? structuredClone(composedClientLive.transitionBeforeSnapshots)
      : beforePostconditionSnapshots,
  });
  return {
    actionEvidence: { ...boundActionEvidence, completionStatus: "awaiting-independent-readback" },
    completionOracle: null,
  };
}

async function prepareComposedClientActionRequestPlan(browser, item, action) {
  const composition = clientLiveCompositionFromTransition(
    action.semanticCompletion?.localTransition,
  );
  if (!composition) return null;
  const tile = await browser.evaluate(`(() => {
    const roots = Array.from(document.querySelectorAll('[data-tile]'));
    const root = roots.find(node => String(node.dataset.viewId || '')) || null;
    if (!root) return null;
    return {
      index: String(root.dataset.tile || ''),
      viewId: String(root.dataset.viewId || ''),
      playbackDisabled: Boolean(root.querySelector('[data-action="toggle-playback"]')?.disabled),
    };
  })()`);
  assert(tile?.index !== undefined && tile.viewId && tile.playbackDisabled === false,
    `${item.caseId} composed client interaction has no assigned actionable tile`);
  const initialRequestEnvelopes = action.semanticCompletion.localTransition.requiredRequests
    .filter(request => String(request.method || "").toUpperCase() !== "DELETE")
    .map(request => {
      const urlPath = String(request.urlPath || "")
        .replaceAll("{assignedViewId}", encodeURIComponent(tile.viewId));
      const runtimePathParameters = [...urlPath.matchAll(/\{([^}/]+)\}/g)]
        .map(match => String(match[1]));
      return {
        ...structuredClone(request),
        urlPath,
        runtimePathParameters,
        correlationId: action.semanticCompletion.correlationId,
        correlationSource: "request-header",
        initiatorActionId: action.semanticCompletion.actionId,
        requestOwnershipKind: "primary-action",
      };
    });
  assert(initialRequestEnvelopes.length === 2,
    `${item.caseId} composed client initial request envelope cardinality mismatch`);
  const postconditions = materializeComposedClientPostconditions(
    action.semanticCompletion.localTransition.postconditions,
    tile.index,
  );
  return { composition, tile, initialRequestEnvelopes, postconditions };
}

async function executeComposedClientLiveAction(
  browser,
  item,
  action,
  caseContext,
  networkStart,
  requestActionContext,
  preparedPlan,
) {
  const composition = clientLiveCompositionFromTransition(
    action.semanticCompletion?.localTransition,
  );
  if (!composition) return null;
  assert(preparedPlan?.composition?.kind === composition.kind && preparedPlan?.tile?.viewId,
    `${item.caseId} composed client request plan is missing`);
  const staleSessionId = String(caseContext?.catalogBindings?.sessionId || "");
  assert(!staleSessionId,
    `${item.caseId} composed client interaction forbids a backend-precreated active session`);
  const tile = preparedPlan.tile;
  const tileSelector = `[data-tile=${JSON.stringify(tile.index)}]`;
  const playbackSelector = `${tileSelector} [data-action="toggle-playback"]`;
  let modeSelector = null;
  let infoOverlayChanged = false;
  if (composition.vaOverlay) {
    modeSelector = `${tileSelector} [data-mode-action="va-overlay"]`;
    const modeBefore = await browser.snapshot(modeSelector);
    assert(modeBefore.exists && modeBefore.visible && !modeBefore.disabled,
      `${item.caseId} VA overlay product mode control is unavailable`);
    if (modeBefore.ariaPressed !== "true") await browser.click(modeSelector);
    const modeAfter = await browser.snapshot(modeSelector);
    assert(modeAfter.ariaPressed === "true",
      `${item.caseId} VA overlay product mode did not become active`);
    const infoToggle = await browser.snapshot("#liveInfoOverlayToggle");
    assert(infoToggle.exists && infoToggle.visible && !infoToggle.disabled,
      `${item.caseId} product info overlay toggle is unavailable`);
    if (!infoToggle.checked) {
      await browser.click("#liveInfoOverlayToggle");
      infoOverlayChanged = true;
    }
  }
  await browser.click(playbackSelector);
  await browser.waitForRequestActionResponses(requestActionContext);
  await browser.waitForNetworkQuiet({
    correlationId: action.semanticCompletion.correlationId,
    minimumObservationMs: 750,
    quietMs: 250,
  });
  const created = browser.networkEntries().slice(networkStart);
  const sessionResponse = created.find(entry => entry.phase === "response" &&
    entry.correlationId === action.semanticCompletion.correlationId &&
    entry.method === "POST" &&
    /^\/client\/api\/views\/[^/]+\/webrtc\/session$/.test(new URL(entry.url).pathname) &&
    entry.safeResponseBody?.sessionId);
  assert(sessionResponse?.safeResponseBody?.sessionId,
    `${item.caseId} composed product playback did not create an observed session`);
  const sessionId = String(sessionResponse.safeResponseBody.sessionId);
  const sessionRequest = created.find(entry => entry.phase === "request-start" &&
    entry.requestId === sessionResponse.requestId);
  assert(sessionRequest?.requestBody && typeof sessionRequest.requestBody.overlayMode === "string",
    `${item.caseId} composed product playback request is missing overlayMode`);
  let vaProjection = null;
  if (composition.vaOverlay) {
    assert(sessionRequest.requestBody.overlayMode === "va-overlay",
      `${item.caseId} product session request overlayMode drift: ${sessionRequest.requestBody.overlayMode}`);
    vaProjection = await waitForClientVaOverlayProjection(browser, {
      caseId: item.caseId,
      tileSelector,
      viewId: tile.viewId,
      vaMetadataSampleId: caseContext?.catalogBindings?.vaMetadataSampleId,
    });
    assert(vaProjection.sampleId === String(caseContext?.catalogBindings?.vaMetadataSampleId || ""),
      `${item.caseId} product VA projection is not bound to the seeded metadata event`);
  }
  const transitionBeforeSnapshots = {};
  if (composition.allStop) {
    const runtimeBoundary = composedClientRuntimeBoundary({
      transition: action.semanticCompletion?.localTransition,
      composed: { viewId: tile.viewId, sessionId, overlayMode: sessionRequest.requestBody.overlayMode },
    });
    assert(runtimeBoundary, `${item.caseId} composed client runtime boundary is incomplete`);
    for (const selector of runtimeBoundary.postconditionSelectors) {
      transitionBeforeSnapshots[selector] = await browser.snapshot(selector);
    }
    const allStopBefore = await browser.snapshot("#liveAllStop");
    if (allStopBefore.exists && !allStopBefore.visible) {
      await browser.click("details.workspace-actions > summary");
    }
    const deleteRequest = action.semanticCompletion.localTransition.requiredRequests
      .find(request => String(request.method || "").toUpperCase() === "DELETE");
    assert(deleteRequest, `${item.caseId} composed all-stop request envelope is missing`);
    browser.registerRequestActionEnvelope(requestActionContext, {
      ...structuredClone(deleteRequest),
      urlPath: String(deleteRequest.urlPath || "")
        .replaceAll("{assignedViewId}", encodeURIComponent(tile.viewId))
        .replaceAll("{sessionId}", encodeURIComponent(sessionId)),
      runtimePathParameters: [],
      correlationId: action.semanticCompletion.correlationId,
      correlationSource: "request-header",
      initiatorActionId: action.semanticCompletion.actionId,
      requestOwnershipKind: "primary-action",
    });
    await browser.click("#liveAllStop");
    await browser.waitForRequestActionResponses(requestActionContext);
    await browser.waitForNetworkQuiet({
      correlationId: action.semanticCompletion.correlationId,
      minimumObservationMs: 500,
      quietMs: 200,
    });
    const deleted = browser.networkEntries().slice(networkStart).filter(entry =>
      entry.phase === "response" &&
      entry.correlationId === action.semanticCompletion.correlationId &&
      entry.method === "DELETE" &&
      new URL(entry.url).pathname.endsWith(`/webrtc/session/${encodeURIComponent(sessionId)}`) &&
      entry.status === 200);
    assert(deleted.length === 1,
      `${item.caseId} product all-stop did not close the UI-created session exactly once`);
  }
  return {
    schema: "media-server.v390-ui-composed-client-live-action.v1",
    kind: composition.kind,
    tileIndex: tile.index,
    viewId: tile.viewId,
    sessionId,
    overlayMode: sessionRequest.requestBody.overlayMode,
    modeSelector,
    playbackSelector,
    infoOverlayChanged,
    transitionBeforeSnapshots,
    ...(vaProjection ? { vaProjection: structuredClone(vaProjection) } : {}),
    cleanupRequired: composition.vaOverlay,
    status: "PASS",
  };
}

function materializeComposedClientCompletion(actionEvidence, composedClientLive) {
  if (!composedClientLive || !actionEvidence.expectedLocalTransition) return actionEvidence;
  const runtimeBoundary = composedClientRuntimeBoundary({
    transition: actionEvidence.expectedLocalTransition,
    composed: composedClientLive,
  });
  assert(runtimeBoundary,
    `${actionEvidence.actionId} composed request binding remained unresolved`);
  const postconditions = materializeComposedClientPostconditions(
    actionEvidence.expectedLocalTransition.postconditions,
    composedClientLive.tileIndex,
  );
  return {
    ...actionEvidence,
    expectedLocalTransition: {
      ...actionEvidence.expectedLocalTransition,
      requiredRequests: runtimeBoundary.requiredRequests.map(request => structuredClone(request)),
      postconditions,
    },
    expectedReadbackExpectation: {
      ...actionEvidence.expectedReadbackExpectation,
      postconditions,
    },
  };
}

async function executeEndpointOwnedAction(
  browser,
  item,
  action,
  runtimeState,
  caseRuntimeOwner,
  caseContext,
) {
  const input = workflowInput(item, action.inputId, "endpoint-action-fixture");
  const request = caseRuntimeOwner.endpointActionRequest(item, caseContext, input);
  const completionRequest = action.semanticCompletion?.request;
  assert(completionRequest && request.method === completionRequest.method &&
    request.path === completionRequest.urlPath &&
    JSON.stringify(request.allowedStatuses) === JSON.stringify(completionRequest.allowedStatuses),
  `${item.caseId} endpoint-owned action request/completion binding mismatch`);
  const before = await browser.snapshot("body");
  const networkStart = browser.networkEntries().length;
  const requestActionContext = await browser.beginRequestActionOwnership({
    phase: "primary-action",
    actionId: completionRequest.initiatorActionId || action.semanticCompletion.actionId,
    correlationId: completionRequest.correlationId,
    ownershipKind: completionRequest.requestOwnershipKind || "primary-action",
    actionRequestEnvelope: completionRequest,
    actionRequestKind: "application-fetch",
  });
  let response;
  let primaryFailure = null;
  try {
    response = await evaluateRegisteredBrowserCallback(browser, "runner.endpoint-request", {
      method: request.method,
      path: request.path,
      body: request.body,
    });
    await browser.waitForNetworkQuiet({
      correlationId: completionRequest.correlationId,
      minimumObservationMs: 750,
      quietMs: 250,
    });
  } catch (error) {
    primaryFailure = error;
    throw error;
  } finally {
    await endRequestActionOwnershipPreservingPrimary(
      browser,
      requestActionContext,
      primaryFailure,
    );
  }
  browser.attestRequestActionOwnershipPhase({
    phase: "primary-action",
    actionId: action.semanticCompletion.actionId,
    ownershipMode: "endpoint-primary-scope-ended-and-attested",
  });
  assert(request.allowedStatuses.includes(response.status),
    `${item.caseId} endpoint-owned action status mismatch: ${response.status}/${request.allowedStatuses.join(",")}`);
  const networkResponses = browser.networkEntries().slice(networkStart);
  const matchingResponses = networkResponses.filter(entry => {
    if (entry.phase !== "response" || entry.method !== request.method ||
        entry.correlationId !== completionRequest.correlationId) return false;
    try { return new URL(entry.url).pathname === request.path; } catch { return false; }
  });
  assert(matchingResponses.length === 1,
    `${item.caseId} endpoint-owned action response binding mismatch: ${matchingResponses.length}`);
  assert(matchingResponses[0].status === response.status && request.allowedStatuses.includes(matchingResponses[0].status),
    `${item.caseId} endpoint-owned action network status mismatch`);
  assert(matchingResponses[0].safeResponseProjectionSource === "playwright-response-json" &&
    matchingResponses[0].safeResponseBody && typeof matchingResponses[0].safeResponseBody === "object",
  `${item.caseId} endpoint-owned action safe response projection missing`);
  const after = await browser.snapshot("body");
  const actionEvidence = {
    ...semanticCompletionAction(action, item),
    executedKind: "browser-fetch",
    endpointOwnership: action.ownership,
    request: { method: request.method, path: request.path, bodyPresent: request.body !== null },
    response: {
      status: response.status,
      contentType: response.contentType,
      safeBody: structuredClone(matchingResponses[0].safeResponseBody),
      projectionSource: matchingResponses[0].safeResponseProjectionSource,
      projectionKind: matchingResponses[0].safeResponseProjectionKind,
    },
    networkBinding: {
      method: matchingResponses[0].method,
      path: new URL(matchingResponses[0].url).pathname,
      status: matchingResponses[0].status,
      correlationId: matchingResponses[0].correlationId,
      requestId: matchingResponses[0].requestId,
    },
    before,
    after,
    status: "PASS",
  };
  assert(!runtimeState.has("__pendingPrimaryCompletion"),
    `${item.caseId} multiple pending primary actions are forbidden`);
  runtimeState.set("__pendingPrimaryCompletion", {
    action,
    actionEvidence,
    before,
    after,
    networkResponses,
    endpointResponse: {
      status: response.status,
      contentType: response.contentType,
      safeBody: structuredClone(matchingResponses[0].safeResponseBody),
      projectionSource: matchingResponses[0].safeResponseProjectionSource,
      projectionKind: matchingResponses[0].safeResponseProjectionKind,
    },
  });
  return {
    actionEvidence: { ...actionEvidence, completionStatus: "awaiting-independent-readback" },
    completionOracle: null,
  };
}

function bindRuntimeDefaultViewRequest(item, action, caseRuntimeOwner) {
  const request = action.semanticCompletion?.request;
  const assignedViewRuntimeRead = exactRuntimeOracleFor(item.caseId)?.requests?.some(candidate =>
    candidate.method === "GET" &&
    String(candidate.path || "").startsWith("/client/api/views/{fixtureId}") &&
    (candidate.fixtureRefs || []).includes("assigned-view"));
  if ((!assignedViewRuntimeRead && item.workflow.workflowClass !== "read-only-state") ||
      request?.method !== "GET" ||
      !/^\/client\/api\/views\/\{(?:id|viewId)\}/.test(String(request.urlPathTemplate || ""))) {
    return action;
  }
  const viewId = String(caseRuntimeOwner.descriptor?.auth?.defaultViewId || "");
  assert(viewId, `${item.caseId} runtime default view is unavailable for client readback`);
  const parameterName = String(request.urlPathTemplate).includes("{viewId}") ? "viewId" : "id";
  const runtimeUrlPath = String(request.urlPathTemplate).replace(`{${parameterName}}`, encodeURIComponent(viewId));
  return {
    ...action,
    semanticCompletion: {
      ...action.semanticCompletion,
      request: {
        ...request,
        urlPath: runtimeUrlPath,
        pathParameters: { ...request.pathParameters, [parameterName]: viewId },
        parameterSource: "runtime-default-view",
      },
    },
  };
}

async function endRequestActionOwnershipPreservingPrimary(
  browser,
  context,
  primaryFailure,
) {
  try {
    return await browser.endRequestActionOwnership(context);
  } catch (endFailure) {
    if (!primaryFailure) throw endFailure;
    primaryFailure.requestActionOwnershipEndFailure = String(
      endFailure?.message || endFailure,
    );
    primaryFailure.requestActionOwnershipCleanup =
      browser.cleanupRequestActionOwnership(primaryFailure);
    return null;
  }
}

async function semanticAssertionResult(
  browser,
  item,
  action,
  observed,
  snapshotSelector,
  runtimeState,
  caseRuntimeOwner,
  caseContext,
) {
  const networkStart = browser.networkEntries().length;
  const completion = action.semanticCompletion;
  let exactObserved = observed;
  let requestCorrelationEvidence = null;
  // 권위 있는 catalog 관찰은 이후의 독립 readback 단계가 소유합니다.
  // primary 범위에서 분리해 같은 action helper가 중첩되지 않게 합니다.
  let runtimeRequest = null;
  if (completion.request) {
    const requestActionContext = await browser.beginRequestActionOwnership({
      phase: "primary-action",
      actionId: completion.request.initiatorActionId || completion.actionId,
      correlationId: completion.correlationId,
      ownershipKind: completion.request.requestOwnershipKind || "primary-action",
      actionRequestEnvelope: completion.request,
      actionRequestKind: "application-fetch",
    });
    let primaryFailure = null;
    try {
      if (item.caseId === "SRC-031") {
        const sourceCountBefore = await browser.evaluate(`fetch('/ops/api/sources', {
          credentials: 'same-origin', cache: 'no-store'
        }).then(response => response.json()).then(payload => Array.isArray(payload.sources) ? payload.sources.length : -1)`);
        await browser.click("#add-channel");
        await browser.select('#channel-form [name="kind"]', "onvif");
        await browser.fill("#onvifProbeDraftInput",
          fs.readFileSync(path.join(rootDir, "test/fixtures/onvif_live_import_stub.json"), "utf8"));
        await browser.click("#onvifProbeDraftApply");
        await browser.waitForNetworkQuiet({
          correlationId: completion.correlationId,
          minimumObservationMs: 750,
          quietMs: 250,
        });
        const responses = browser.networkEntries().slice(networkStart).filter(entry =>
          entry.phase === "response" && entry.correlationId === completion.correlationId &&
          entry.method === "POST" && new URL(entry.url).pathname === "/ops/api/onvif/import-draft");
        assert(responses.length === 1 && completion.request.allowedStatuses.includes(responses[0].status),
          `${item.caseId} ONVIF import draft response binding mismatch`);
        const gate = responses[0].safeResponseBody?.credentialGate;
        assert(gate?.schema === "media-server.onvif-credential-binding-gate.v1" &&
          gate.requiredScope === "source:write" && gate.urlCredentialsRejected === true &&
          gate.secretMaterialStored === false,
        `${item.caseId} ONVIF credential gate boundary mismatch`);
        const sourceCountAfter = await browser.evaluate(`fetch('/ops/api/sources', {
          credentials: 'same-origin', cache: 'no-store'
        }).then(response => response.json()).then(payload => Array.isArray(payload.sources) ? payload.sources.length : -1)`);
        const gateStatus = await browser.snapshot("#onvifCredentialGateStatus");
        assert(sourceCountBefore >= 0 && sourceCountBefore === sourceCountAfter && gateStatus.visible &&
          gateStatus.text.includes(gate.primaryStoreProvider) &&
          gateStatus.text.includes(gate.primaryStoreDecision) &&
          gateStatus.text.includes(gate.credentialReferenceStatus),
        `${item.caseId} ONVIF import draft no-write DOM readback mismatch`);
        exactObserved = {
          exists: true,
          visible: true,
          sourceCountBefore,
          sourceCountAfter,
          gateStatus,
        };
      } else if (["RULE-001", "RULE-002", "RULE-003"].includes(item.caseId)) {
        const response = await browser.evaluate(`fetch(${JSON.stringify(completion.request.urlPath)}, {
          method: ${JSON.stringify(completion.request.method)},
          credentials: 'same-origin',
          cache: 'no-store'
        }).then(async response => ({ status: response.status, json: await response.json() }))`);
        assert(completion.request.allowedStatuses.includes(response.status),
          `${item.caseId} rule catalog request status mismatch: ${response.status}`);
        const collectionKey = ({
          "RULE-001": "vaRules",
          "RULE-002": "rules",
          "RULE-003": "profiles",
        })[item.caseId];
        const minimumCells = ({ "RULE-001": 9, "RULE-002": 6, "RULE-003": 7 })[item.caseId];
        let records = response.json?.[collectionKey];
        let effectiveCollectionKey = collectionKey;
        if (item.caseId === "RULE-003") {
          const profileCatalog = await browser.evaluate(`fetch('/lab/analysis/profiles', {
            credentials: 'same-origin', cache: 'no-store'
          }).then(async response => ({ status: response.status, json: await response.json() }))`);
          assert(profileCatalog.status === 200 && Array.isArray(profileCatalog.json?.builtInProfiles),
            `${item.caseId} built-in profile catalog readback is invalid`);
          records = [...profileCatalog.json.builtInProfiles, ...(Array.isArray(records) ? records : [])];
          effectiveCollectionKey = "builtInProfiles+profiles";
        }
        assert(Array.isArray(records) && records.length > 0,
          `${item.caseId} rule catalog ${effectiveCollectionKey} is empty or invalid`);
        const rendered = await browser.evaluate(`(() => {
          const row = document.querySelector(${JSON.stringify(snapshotSelector)});
          const body = row?.parentElement;
          return {
            rowCount: body ? body.querySelectorAll(':scope > tr').length : 0,
            cellCount: row ? row.querySelectorAll(':scope > td').length : 0,
            labels: row ? Array.from(row.querySelectorAll(':scope > td')).map(cell => cell.getAttribute('data-label') || '') : [],
            text: row ? row.textContent.trim() : '',
          };
        })()`);
        assert(rendered.rowCount === records.length && rendered.cellCount >= minimumCells && rendered.text,
          `${item.caseId} rendered rule catalog row/count/fields mismatch: ${JSON.stringify(rendered)}`);
        exactObserved = {
          exists: true,
          visible: true,
          collectionKey: effectiveCollectionKey,
          recordCount: records.length,
          rendered,
        };
      } else {
        const response = await browser.request({
          actionContext: requestActionContext,
          method: completion.request.method,
          urlPath: completion.request.urlPath,
          actionId: completion.actionId,
          correlationId: completion.correlationId,
          ownershipKind: "primary-action",
        });
        requestCorrelationEvidence = buildRequestCorrelationEvidence({
          entries: browser.networkEntries().slice(networkStart),
          actionId: completion.actionId,
          expected: {
            caseId: item.caseId,
            method: completion.request.method,
            urlPath: completion.request.urlPath,
            correlationId: completion.correlationId,
            correlationRequired: completion.request.correlationSource === "request-header",
            allowedStatuses: completion.request.allowedStatuses,
            requestKind: "application-fetch",
          },
          requestResult: response,
          listenerInstalledBeforeRequest: response.listenerInstalledBeforeRequest,
        });
        exactObserved = {
          ...exactObserved,
          requestCorrelationEvidence,
        };
        if (!requestCorrelationEvidence.pass) {
          const error = new Error(
            `${item.caseId} application fetch correlation failed: ${requestCorrelationEvidence.failureCode}`,
          );
          error.requestCorrelationEvidence = structuredClone(requestCorrelationEvidence);
          throw error;
        }
        assert(completion.request.allowedStatuses.includes(response.status),
          `${item.caseId} action request status mismatch: ${response.status}`);
        runtimeRequest = {
          method: completion.request.method,
          urlPath: (() => {
            const parsed = new URL(response.url);
            return `${parsed.pathname}${parsed.search}`;
          })(),
          status: response.status,
        };
      }
      await browser.waitForNetworkQuiet({
        correlationId: completion.correlationId,
        minimumObservationMs: 0,
        quietMs: 25,
      });
    } catch (error) {
      primaryFailure = error;
      throw error;
    } finally {
      await endRequestActionOwnershipPreservingPrimary(
        browser,
        requestActionContext,
        primaryFailure,
      );
    }
  }
  if (!completion.request) {
    const requestActionContext = await browser.beginRequestActionOwnership({
      phase: "primary-action",
      actionId: completion.actionId,
      correlationId: completion.correlationId,
      ownershipKind: "primary-action",
    });
    await browser.endRequestActionOwnership(requestActionContext);
  }
  browser.attestRequestActionOwnershipPhase({
    phase: "primary-action",
    actionId: completion.actionId,
    ownershipMode: "primary-scope-ended-and-attested",
  });
  const snapshot = await browser.snapshot(snapshotSelector);
  const actionEvidence = {
    ...semanticCompletionAction(action, item),
    ...(runtimeRequest ? {
      expectedEndpoint: {
        correlationId: completion.correlationId,
        method: String(runtimeRequest.method || "").toUpperCase(),
        urlPath: runtimeRequest.urlPath,
        urlPathTemplate: completion.request?.urlPathTemplate ||
          completion.request?.urlPath || runtimeRequest.urlPath,
        allowedStatuses: [...new Set([
          Number(runtimeRequest.status),
          ...(completion.request?.allowedStatuses || []),
        ])],
        initiatorActionId: completion.actionId,
        requestOwnershipKind: "primary-action",
        runtimeBindingSource: completion.request?.runtimeBindingSource ||
          "native-completion-contract",
      },
    } : {}),
    observed: exactObserved,
    status: "PASS",
  };
  assert(!runtimeState.has("__pendingPrimaryCompletion"),
    `${item.caseId} multiple pending primary actions are forbidden`);
  runtimeState.set("__pendingPrimaryCompletion", {
    action,
    actionEvidence,
    before: observed,
    after: snapshot,
    networkResponses: browser.networkEntries().slice(networkStart),
    explicitObserved: exactObserved,
    requestCorrelationEvidence,
  });
  return { actionEvidence: { ...actionEvidence, completionStatus: "awaiting-independent-readback" }, completionOracle: null };
}

async function observeRuleReferenceWarning(browser,id,fixture,wait=false){
  const selector=ruleControls[id].selector;
  const title=ruleReferenceWarning(id,fixture);
  if(wait)await browser.waitForSelector(`${selector} article:has(strong:text-is(${JSON.stringify(title)}))`);
  return browser.evaluate(({selector,title})=>
    [...document.querySelectorAll(selector+' article.validation-item')].filter(row=>row.querySelector('strong')?.textContent===title)
      .map(row=>({kind:row.querySelector('.chip')?.textContent,title:row.querySelector('strong').textContent,
        visible:row.checkVisibility({visibilityProperty:true,opacityProperty:true})})),{selector,title});
}

async function observeRuleOutputs(browser,caseRuntime,item,context,role){
  const {selector,kinds}=ruleControls[item.caseId];
  const {vaRuleId,viewId}=context.relationshipFixture;
  assert(role==='operator','Rule output browser role differs');
  await browser.click('#opsAddVaRuleBtn');
  const viewer=await caseRuntime.observeRuleViewerDenial(item,context);
  const outputs=[];
  await browser.evaluate(()=>{
    const originalExec=Object.getOwnPropertyDescriptor(document,'execCommand');
    const originalClipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
    const state={values:[],restore(){
      if(originalExec)Object.defineProperty(document,'execCommand',originalExec); else delete document.execCommand;
      if(originalClipboard)Object.defineProperty(navigator,'clipboard',originalClipboard); else delete navigator.clipboard;
      delete window.ruleOutputCapture;
    }};
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(){throw Error('native clipboard disabled');}}});
    try{
      Object.defineProperty(document,'execCommand',{configurable:true,value(command){
        if(command!=='copy')throw Error('unexpected clipboard command');
        const event=new Event('copy',{bubbles:true,cancelable:true});
        Object.defineProperty(event,'clipboardData',{value:{setData(type,text){if(type==='text/plain')state.values.push(text);}}});
        document.dispatchEvent(event);
        return event.defaultPrevented;
      }});
      window.ruleOutputCapture=state;
    }catch(error){state.restore();throw error;}
  });
  try{
    for(const kind of kinds){
      const target=selector+`[data-ops-rule-copy-kind="${kind}"][data-ops-rule-copy-id="${vaRuleId}"]`;
      await browser.waitForSelector(target);
      const snapshot=await browser.snapshot(target);
      assert(snapshot.candidateCount===1,"ambiguous Rule output control");
      await browser.click(target);
      outputs.push(await browser.evaluate(({target,kind,vaRuleId,viewId,visible,enabled})=>{
        const node=document.querySelector(target);
        const values=window.ruleOutputCapture.values.splice(0);
        const host=location.hostname==='localhost'?'127.0.0.1':location.hostname;
        const query=new URLSearchParams({vaRule:vaRuleId});
        const client=new URLSearchParams({view:viewId,mode:'va-rule',rule:vaRuleId});
        const expected={rtsp:`rtsp://${host}:${opsRtspPort}/${encodeURIComponent(opsStreamRoute)}?${query}`,
          whep:`${location.origin}/whep?${query}`,client:`${location.origin}/client/live#${client}`};
        return {kind:node.dataset.opsRuleCopyKind,ruleId:node.dataset.opsRuleCopyId,viewId:node.dataset.opsRuleCopyView,
          visible,enabled,label:node.innerText.trim(),captured:values.length,urlMatched:values[0]===expected[kind]};
      },{target,kind,vaRuleId,viewId,visible:snapshot.visible,enabled:!snapshot.disabled}));
    }
  }finally{await browser.evaluate('window.ruleOutputCapture.restore()');}
  return {selector,role,outputs,viewer};
}

async function executeIndependentReadback(
  browser,
  item,
  action,
  runtimeState,
  caseRuntimeOwner,
  caseContext,
) {
  const pending = runtimeState.get("__pendingPrimaryCompletion");
  assert(pending, `${item.caseId} independent readback has no pending primary action`);
  assert(action.semanticCompletion.linkedPrimaryActionId === pending.actionEvidence.actionId,
    `${item.caseId} independent readback primary action link mismatch`);
  assert(action.expectedBehaviorSha256 === pending.actionEvidence.expectedBehaviorSha256 &&
    action.readbackIdentity === pending.actionEvidence.expectedReadbackIdentity,
  `${item.caseId} independent readback expected behavior/identity mismatch`);
  const readbackCoordinatorContext = await browser.beginRequestActionOwnership({
    phase: "independent-readback",
    actionId: pending.actionEvidence.actionId,
    correlationId: pending.actionEvidence.correlationId,
    ownershipKind: "independent-readback",
  });
  let readbackCoordinatorClosed = false;
  const closeReadbackCoordinator = async failure => {
    if (readbackCoordinatorClosed) return;
    readbackCoordinatorClosed = true;
    await endRequestActionOwnershipPreservingPrimary(
      browser,
      readbackCoordinatorContext,
      failure,
    );
  };
  let readbackPrimaryFailure = null;
  try {

  const postconditionSnapshots = {};
  for (const condition of pending.actionEvidence.expectedLocalTransition?.postconditions || []) {
    postconditionSnapshots[condition.selector] = await browser.snapshot(condition.selector);
  }
  const selector = pending.actionEvidence.executedControlSelector ||
    pending.actionEvidence.controlSelector || "body";
  const freshAfter = await browser.snapshot(selector);
  if(item.caseId==="RULE-014"){
    const {accountRole}=await browser.observeRequestedObservedState();
    caseContext.ruleOutputs=await observeRuleOutputs(browser,caseRuntimeOwner,item,caseContext,accountRole);
  }
  if(ruleControls[item.caseId]?.kind==="reference-warning"){
    const observe=()=>observeRuleReferenceWarning(browser,item.caseId,caseContext.relationshipFixture,true);
    const after=await observe();
    const start=browser.networkEntries().length;
    await browser.click('#opsRulesRefresh');
    await browser.waitForNetworkQuiet({minimumObservationMs:500,quietMs:250});
    const reload=browser.networkEntries().slice(start)
      .filter(row=>row.phase==='response' && row.method==='GET' && new URL(row.url).pathname==='/ops/api/rules/catalog')
      .map(row=>({method:row.method,path:new URL(row.url).pathname,status:row.status}));
    caseContext.ruleReferenceWarning={selector:ruleControls[item.caseId].selector,
      before:caseContext.ruleReferenceBefore,after,reloaded:await observe(),reload};
  }
  const runtimeMutationReadback = item.workflow.workflowClass === "persisted-mutation"
    ? await caseRuntimeOwner.verifyMutationReadback(item, caseContext, {
        action: pending.action,
        lifecycle: pending.actionEvidence.persistedUiLifecycle,
        networkResponses: pending.networkResponses,
        browser,
      })
    : null;
  const runtimeFormSubmitReadback = item.workflow.workflowClass === "form-submit"
    ? await caseRuntimeOwner.verifyFormSubmitReadback(item, caseContext, {
        action: pending.action,
        formResponseIdentity: pending.formResponseIdentity,
        browser,
        originalSessionCookie: pending.originalSessionCookie,
      })
    : null;
  const runtimeEndpointActionReadback = pending.action.kind === "execute-endpoint-action"
    ? await caseRuntimeOwner.verifyEndpointActionReadback(item, caseContext, {
        action: pending.action,
        endpointResponse: pending.endpointResponse,
        networkResponses: pending.networkResponses,
      })
    : null;
  const exactRuntimeReadback = item.workflow.inputs.some(input => input.kind === "exact-runtime-fixture")
    ? await caseRuntimeOwner.verifyExactRuntimeReadback(item, caseContext)
    : null;
  if (item.caseId === "EVT-004") {
    runtimeState.set("__requestCorrelationWindow", {
      networkStart: browser.networkEntries().length,
      correlationId: pending.action.semanticCompletion.correlationId,
      actionId: pending.action.semanticCompletion.actionId,
      method: "GET",
      urlPath: "/ops/api/diagnostics/log-tail?limit=50",
    });
  }
  let catalogRuntimeReadback = null;
  if (!isExistingSpecializedExactOracle(item)) {
    await closeReadbackCoordinator(null);
    catalogRuntimeReadback = await executeCatalogRuntimeOracleAtSourceRoute({
        browser,
        item,
        fixtureId: caseContext?.fixtureId || exactFixtureId(item),
        bindings: exactOracleBindings(caseRuntimeOwner, caseContext),
        actionId: pending.action.semanticCompletion.actionId,
        correlationId: pending.action.semanticCompletion.correlationId,
        catalogBindings: caseContext?.catalogBindings || null,
        beforeScreenNavigation: item.caseId === "EVT-004"
          ? () => caseRuntimeOwner.refreshDiagnosticMarkerForDashboard(item, caseContext)
          : null,
        primaryAction: item.workflow.workflowClass === "actionable"
          ? pending.actionEvidence
          : null,
        primaryNetworkEntries: pending.networkResponses,
        ownershipPhase: "independent-readback",
        requestActionContext: null,
      });
  }
  if (item.caseId === "EVT-004") {
    const correlationWindow = runtimeState.get("__requestCorrelationWindow");
    runtimeState.set("__requestCorrelationWindow", {
      ...correlationWindow,
      networkEnd: browser.networkEntries().length,
    });
  }
  const catalogRequestCorrelationEvidence = catalogRuntimeReadback?.responses
    ?.map(response => response.requestCorrelationEvidence)
    .find(Boolean) || null;
  const catalogMarkerEvidence = catalogRuntimeReadback?.dom
    ?.flatMap(dom => dom.semanticEvidence || [])
    .map(evidence => evidence.compositeEvidence)
    .find(evidence => evidence?.markerFlow) || null;
  if (catalogRequestCorrelationEvidence) {
    runtimeState.set("__requestCorrelationEvidence",
      structuredClone(catalogRequestCorrelationEvidence));
  }
  if (catalogRuntimeReadback?.correlationScopeEvidence) {
    runtimeState.set("__requestCorrelationScopeEvidence",
      structuredClone(catalogRuntimeReadback.correlationScopeEvidence));
  }
  if (catalogRuntimeReadback?.markerStageEvidence) {
    runtimeState.set("__markerStageEvidence",
      structuredClone(catalogRuntimeReadback.markerStageEvidence));
  }
  if (catalogMarkerEvidence) {
    runtimeState.set("__eventDomSemanticEvidence",
      structuredClone(catalogMarkerEvidence));
    runtimeState.set("__markerEvidence",
      structuredClone(catalogMarkerEvidence.markerFlow));
  }
  let rejectedActionReadback = item.workflow.inputs.some(input => input.kind === "rejected-endpoint-fixture")
    ? await caseRuntimeOwner.verifyRejectedActionReadback(item, caseContext)
    : null;
  if (item.caseId === "RULE-097" && rejectedActionReadback) {
    const domScopeReadback = await evaluateRegisteredBrowserCallback(
      browser,
      "runner.scoped-viewer-dom",
      {
        assignedViewId: rejectedActionReadback.assignedViewId,
        blockedViewId: rejectedActionReadback.blockedViewId,
        disallowedRuleId: rejectedActionReadback.disallowedRuleId,
      },
    );
    assert(domScopeReadback.assignedSourceNodeCount === 1 &&
      domScopeReadback.blockedSourceNodeCount === 0 &&
      domScopeReadback.blockedViewTextAbsent === true &&
      domScopeReadback.disallowedRuleTextAbsent === true,
    `${item.caseId} scoped viewer /client/live DOM boundary mismatch`);
    rejectedActionReadback = { ...rejectedActionReadback, domScopeReadback };
  }
  const explicitObserved = runtimeFormSubmitReadback ||
    (Object.keys(postconditionSnapshots).length > 0 || runtimeMutationReadback || runtimeEndpointActionReadback || rejectedActionReadback || exactRuntimeReadback || catalogRuntimeReadback
    ? {
        beforeSnapshots: pending.beforePostconditionSnapshots || {},
        snapshots: postconditionSnapshots,
        ...(runtimeMutationReadback ? {
          persistedMutationObserved: runtimeMutationReadback.persistedMutationObserved,
          runtimeMutationReadback,
        } : {}),
        ...(runtimeEndpointActionReadback ? { runtimeEndpointActionReadback } : {}),
        ...(rejectedActionReadback ? { rejectedActionReadback } : {}),
        ...(exactRuntimeReadback ? { exactRuntimeReadback } : {}),
        ...(catalogRuntimeReadback ? { exactRuntimeOracle: catalogRuntimeReadback } : {}),
      }
    : (pending.explicitObserved || null));
  const semanticReadback = runtimeEndpointActionReadback
    ? buildEndpointActionSemanticReadback({
        action: pending.action,
        actionEvidence: pending.actionEvidence,
        runtimeReadback: runtimeEndpointActionReadback,
        networkResponses: pending.networkResponses,
      })
    : semanticReadbackEvidence(
        pending.action,
        pending.actionEvidence,
        pending.before,
        freshAfter,
        explicitObserved,
      );
  const completionOracle = evaluateCompletionOracle({
    action: pending.actionEvidence,
    before: pending.before,
    after: pending.after,
    navigation: Array.isArray(
      pending.actionEvidence.expectedNavigationBinding?.caseLifecycleNavigationSequence,
    ) ? browser.caseNavigation : browser.navigation,
    networkResponses: pending.networkResponses,
    semanticReadback,
    runtimeMutationReadback,
  });
  assertCompletionEvidence(completionOracle, item.caseId);
  if (!completionOracle.pass) {
    const error = new Error(
      `${item.caseId} independent readback failed for ${pending.action.kind}: ${completionOracle.reason}`,
    );
    if (pending.requestCorrelationEvidence) {
      error.requestCorrelationEvidence = structuredClone(pending.requestCorrelationEvidence);
    }
    throw error;
  }
  runtimeState.delete("__pendingPrimaryCompletion");
  runtimeState.set("__completedPrimaryReadback", {
    actionId: completionOracle.actionId,
    correlationId: completionOracle.correlationId,
    expectedBehaviorSha256: pending.actionEvidence.expectedBehaviorSha256,
    readbackIdentity: pending.actionEvidence.expectedReadbackIdentity,
    semanticReadback,
    formResponseIdentity: pending.formResponseIdentity
      ? structuredClone(pending.formResponseIdentity)
      : null,
  });
  return {
    actionEvidence: {
      ...action,
      completionPhase: "independent-readback",
      linkedPrimaryActionId: pending.actionEvidence.actionId,
      expectedBehaviorSha256: action.expectedBehaviorSha256,
      readbackIdentity: action.readbackIdentity,
      semanticReadback,
      runtimeMutationReadback,
      runtimeFormSubmitReadback,
      runtimeEndpointActionReadback,
      rejectedActionReadback,
      evidenceStages: rejectedActionReadback ? {
        domValidationMatrix: {
          beforeSnapshots: structuredClone(pending.beforePostconditionSnapshots || {}),
          snapshots: structuredClone(postconditionSnapshots),
        },
        independentProductReadback: structuredClone(rejectedActionReadback),
      } : null,
      status: "PASS",
    },
    completionOracle,
    rawPrimaryObservation: makeRawPrimaryObservation({
      actionEvidence: pending.actionEvidence,
      before: pending.before,
      after: pending.after,
      networkEntries: pending.networkResponses,
      semanticReadback,
      requestBinding: pending.formResponseIdentity
        ? structuredClone(pending.formResponseIdentity)
        : (pending.requestCorrelationEvidence
            ? structuredClone(pending.requestCorrelationEvidence)
            : null),
    }),
  };
  } catch (error) {
    readbackPrimaryFailure = error;
    throw error;
  } finally {
    await closeReadbackCoordinator(readbackPrimaryFailure);
    if (!readbackPrimaryFailure) {
      browser.attestRequestActionOwnershipPhase({
        phase: "independent-readback",
        actionId: pending.actionEvidence.actionId,
        ownershipMode: "independent-readback-scopes-ended-and-attested",
      });
    }
  }
}

function exactFixtureId(item) {
  return (item.workflow.setup || []).find(setup => setup.kind === "seed-reviewed-state")?.fixtureId ||
    `${item.caseId.toLowerCase()}-fixture`;
}

function exactOracleBindings(caseRuntimeOwner, caseContext) {
  return exactOracleRuntimeBindings({
    defaultViewId: caseRuntimeOwner?.descriptor?.auth?.defaultViewId || "9001",
    fixtureId: caseContext?.fixtureId || "",
    relationshipFixture: caseContext?.relationshipFixture || {},
    catalogBindings: caseContext?.catalogBindings || {},
  });
}

async function executeWorkflowCleanup(browser, item, runtimeState, caseRuntimeOwner, caseContext, trace) {
  let mutationCleanupOwned = false;
  for (const cleanup of item.workflow.cleanup) {
    if (cleanup.kind === "restore-local-control") {
      const state = runtimeState.get(cleanup.selector);
      assert(state, `${item.caseId} local cleanup snapshot missing`);
      if (state.kind === "select-control") {
        await browser.select(cleanup.selector, state.snapshot.selectedValues[0] || "");
      } else if (state.kind === "fill-control") {
        await browser.fill(cleanup.selector, state.snapshot.value);
      } else if (state.kind === "toggle-checkbox") {
        const current = await browser.snapshot(cleanup.selector);
        if (current.checked !== state.snapshot.checked) await browser.click(cleanup.selector);
      } else if (state.kind === "toggle-details") {
        const current = await browser.snapshot(cleanup.selector);
        if (current.open !== state.snapshot.open) await browser.click(`${cleanup.selector} > summary`);
      } else {
        throw new Error(`${item.caseId} local cleanup inverse adapter is unavailable for ${state.kind}`);
      }
    } else if (cleanup.kind === "reset-local-ui-route") {
      assert(cleanup.route === item.workflow.primaryControl.route,
        `${item.caseId} local UI reset route drift`);
      const observed = await browser.navigate(cleanup.route);
      assert(observed.status === 200, `${item.caseId} local UI reset route status mismatch: ${observed.status}`);
    } else if (cleanup.kind === "no-op-cleanup") {
      assert(cleanup.persistedMutation === false, `${item.caseId} no-op cleanup mutation flag drift`);
      assert(!item.workflow.controlSequence.some(action =>
        ["submit-form", "execute-persisted-action"].includes(action.kind)),
      `${item.caseId} no-op cleanup cannot cover a persisted action`);
    } else if (["restore-fixture-state", "delete-created-fixture"].includes(cleanup.kind)) {
      assert(cleanup.beforeSnapshotRef && cleanup.inverseAction && cleanup.afterReadback?.identity,
        `${item.caseId} mutation cleanup contract incomplete`);
      assert(!mutationCleanupOwned, `${item.caseId} duplicate mutation cleanup owner invocation`);
      const cleanupResults = await caseRuntimeOwner.restoreCase(item, caseContext, browser);
      trace.cleanup.push(...cleanupResults.map(result => ({ ...result, status: "PASS" })));
      runtimeState.set("__caseRuntimeRestored", true);
      mutationCleanupOwned = true;
      continue;
    } else {
      throw new Error(`${item.caseId} unsupported cleanup kind: ${cleanup.kind}`);
    }
    trace.cleanup.push({ ...cleanup, status: "PASS" });
  }
  if (!mutationCleanupOwned) {
    const cleanupResults = await caseRuntimeOwner.restoreCase(item, caseContext, browser);
    trace.cleanup.push(...cleanupResults.map(result => ({ ...result, status: "PASS" })));
    runtimeState.set("__caseRuntimeRestored", true);
  }
}

async function executeCaseNativeNavigation(browser, item, action) {
  const before = await browser.snapshot("body");
  const networkStart = browser.networkEntries().length;
  const navigationBinding = action.semanticCompletion.navigationBinding;
  await browser.setCorrelationId("");
  const observed = await browser.navigate(action.route, {
    invocationId: navigationBinding.invocationId,
    kind: "setup-document-navigation",
  });
  const allowedStatuses = navigationBinding.allowedStatuses;
  assert(allowedStatuses.includes(observed.status),
    `${item.caseId} action-route navigation status ${observed.status} not in ${allowedStatuses.join(",")}`);
  const after = await browser.snapshot("body");
  const actionEvidence = {
    ...semanticCompletionAction(action, item),
    executedKind: "navigate",
    before,
    after,
    observed,
    status: "PASS",
  };
  const semanticReadback = semanticReadbackEvidence(action, actionEvidence, before, after, {
    route: new URL(observed.url, "http://127.0.0.1").pathname,
    exists: after.exists === true,
    visible: after.visible === true,
  });
  const networkEntries = browser.networkEntries().slice(networkStart);
  const completionOracle = evaluateCompletionOracle({
    action: actionEvidence,
    before,
    after,
    navigation: observed,
    allowedStatuses,
    networkResponses: networkEntries,
    semanticReadback,
  });
  assertCompletionEvidence(completionOracle, item.caseId);
  assert(completionOracle.pass,
    `${item.caseId} navigate-action-route completion failed: ${completionOracle.reason}`);
  return {
    actionEvidence: { ...actionEvidence, semanticReadback },
    completionOracle,
    rawPrimaryObservation: makeRawPrimaryObservation({
      actionEvidence,
      before,
      after,
      navigation: observed,
      networkEntries,
      semanticReadback,
    }),
  };
}

function makeRawPrimaryObservation({
  actionEvidence,
  before = null,
  after = null,
  navigation = null,
  networkEntries = [],
  semanticReadback = null,
  requestBinding = null,
}) {
  return {
    schema: "media-server.v390-ui-raw-primary-observation.v1",
    ...(actionEvidence.prerequisiteResponses
      ? { prerequisiteResponses: structuredClone(actionEvidence.prerequisiteResponses) } : {}),
    action: {
      actionId: actionEvidence.actionId,
      actionKind: actionEvidence.actionKind || actionEvidence.kind,
      executedKind: actionEvidence.executedKind || actionEvidence.kind,
      controlSelector: actionEvidence.controlSelector ?? null,
      executionOwnerSelector: actionEvidence.executedControlSelector ||
        actionEvidence.controlSelector || null,
      correlationId: actionEvidence.correlationId,
      dispatch: actionEvidence.dispatch,
      completionMode: actionEvidence.completionMode,
      declaredRequest: actionEvidence.expectedEndpoint
        ? structuredClone(actionEvidence.expectedEndpoint)
        : null,
    },
    before: before ? structuredClone(before) : null,
    after: after ? structuredClone(after) : null,
    navigation: navigation ? structuredClone(navigation) : null,
    networkEntries: structuredClone(networkEntries),
    requestBinding: requestBinding ? structuredClone(requestBinding) : null,
    semanticReadback: semanticReadback ? structuredClone(semanticReadback) : null,
  };
}

function semanticCompletionAction(action, item) {
  const completion = action.semanticCompletion;
  assert(completion?.schema === "media-server.v390-ui-action-completion.v2",
    `${item.caseId} action semantic completion missing: ${action.kind}`);
  return {
    ...action,
    kind: completion.requiredSource === "negative-route-status" ? "navigate-negative" : action.kind,
    executed: true,
    correlationId: completion.correlationId,
    dispatch: "playwright-native",
    completionPhase: completion.phase,
    actionId: completion.actionId,
    actionKind: completion.actionKind,
    controlSelector: completion.controlSelector,
    semanticCompletionRequired: true,
    completionMode: completion.completionMode,
    expectedReadbackIdentity: completion.readback.identity,
    expectedBehaviorSha256: completion.expectedBehaviorSha256,
    expectedReadbackExpectation: structuredClone(completion.readbackExpectation),
    expectedEndpoint: completion.request ? {
      correlationId: completion.request.correlationId,
      method: completion.request.method,
      urlPath: completion.request.urlPath,
      urlPathTemplate: completion.request.urlPathTemplate,
      allowedStatuses: [...completion.request.allowedStatuses],
      initiatorActionId: completion.request.initiatorActionId || completion.actionId,
      requestOwnershipKind: completion.request.requestOwnershipKind || "primary-action",
      runtimeBindingSource: completion.request.runtimeBindingSource || "native-completion-contract",
    } : null,
    expectedLocalTransition: completion.localTransition ? structuredClone(completion.localTransition) : null,
    expectedNavigationBinding: completion.navigationBinding
      ? structuredClone(completion.navigationBinding)
      : null,
    allowedCompletionSources: [...new Set([
      completion.requiredSource,
      ...completion.attestedAlternatives,
    ])],
  };
}

function semanticReadbackEvidence(action, actionEvidence, before, after, explicitObserved = null) {
  const expected = structuredClone(actionEvidence.expectedReadbackExpectation ||
    action.semanticCompletion.readbackExpectation);
  if (action.semanticCompletion.phase === "primary-action") {
    const runtimeFormReadback = explicitObserved?.schema ===
      "media-server.v390-ui-runtime-form-submit-readback.v1";
    const observation = runtimeFormReadback ? {
      actual: structuredClone(explicitObserved),
    } : {
      before: before ? structuredClone(before) : null,
      after: after ? structuredClone(after) : null,
      ...(explicitObserved?.snapshots ? {
        beforeSnapshots: structuredClone(explicitObserved.beforeSnapshots || {}),
        snapshots: structuredClone(explicitObserved.snapshots),
      } : {}),
      ...(explicitObserved?.runtimeMutationReadback ? {
        runtimeMutationReadback: structuredClone(explicitObserved.runtimeMutationReadback),
      } : {}),
      ...(explicitObserved?.rejectedActionReadback ? {
        rejectedActionReadback: structuredClone(explicitObserved.rejectedActionReadback),
      } : {}),
      ...(explicitObserved?.exactRuntimeOracle ? {
        actual: {
          exactRuntimeOracle: structuredClone(explicitObserved.exactRuntimeOracle),
        },
      } : {}),
      ...(explicitObserved?.exactRuntimeReadback ? {
        exactRuntimeReadback: structuredClone(explicitObserved.exactRuntimeReadback),
      } : {}),
      ...(explicitObserved === null || explicitObserved?.snapshots
        ? {}
        : { actual: structuredClone(explicitObserved) }),
    };
    const serializableObservation = JSON.parse(JSON.stringify(observation));
    return {
      schema: "media-server.v390-ui-semantic-readback.v2",
      identity: action.semanticCompletion.readbackIdentity,
      correlationId: actionEvidence.correlationId,
      actionId: actionEvidence.actionId,
      expectedBehaviorSha256: action.semanticCompletion.expectedBehaviorSha256,
      observationSource: runtimeFormReadback
        ? "readback-request"
        : "browser-dom",
      selector: actionEvidence.controlSelector,
      observation: serializableObservation,
      observationSha256: domSnapshotDigest(serializableObservation),
    };
  }
  return {
    schema: "media-server.v390-ui-semantic-readback.v1",
    identity: action.semanticCompletion.readbackIdentity,
    correlationId: actionEvidence.correlationId,
    actionId: actionEvidence.actionId,
    observationSource: "browser-dom",
    selector: actionEvidence.controlSelector,
    expected,
    observed: observeSemanticExpectation(expected, before, after, explicitObserved),
  };
}

function observeSemanticExpectation(expected, before, after, explicitObserved) {
  if (expected.changedProperty) {
    return {
      changedProperty: expected.changedProperty,
      changed: before?.[expected.changedProperty] !== after?.[expected.changedProperty],
    };
  }
  if (expected.property) {
    return { property: expected.property, value: structuredClone(after?.[expected.property]) };
  }
  if (expected.hrefKind) {
    return {
      tag: after?.tag || explicitObserved?.tag || "",
      hrefKind: String(after?.href || explicitObserved?.href || "").startsWith("/") ? "same-origin-path" : "other",
    };
  }
  if (expected.minimumNonEmptyOptions !== undefined) {
    const count = Number(explicitObserved?.nonEmptyOptionCount || after?.optionValues?.filter(Boolean).length || 0);
    return {
      tag: after?.tag || explicitObserved?.tag || "",
      minimumNonEmptyOptions: count >= expected.minimumNonEmptyOptions
        ? expected.minimumNonEmptyOptions
        : count,
    };
  }
  const source = explicitObserved || after || {};
  const observed = {};
  for (const key of Object.keys(expected)) observed[key] = structuredClone(source[key]);
  return observed;
}

function assertCompletionEvidence(value, caseId) {
  assert(typeof value?.beforeDigest === "string", `${caseId} completion beforeDigest missing`);
  assert(typeof value?.afterDigest === "string", `${caseId} completion afterDigest missing`);
  assert(Array.isArray(value?.networkResponses), `${caseId} completion networkResponses missing`);
}

function validateRunnerWorkflowCompatibility(cases) {
  const setupKinds = new Set();
  const actionKinds = new Set();
  const cleanupKinds = new Set();
  for (const item of cases) {
    const workflow = item.workflow;
    assert(workflow?.schema === runnerWorkflowSchema,
      `${item.caseId} runner workflow schema unsupported: ${workflow?.schema || "missing"}`);
    assert(Array.isArray(workflow.setup) && Array.isArray(workflow.inputs) &&
      Array.isArray(workflow.controlSequence) && Array.isArray(workflow.cleanup),
    `${item.caseId} runner workflow sections missing`);
    assert(workflow.controlSequence[0]?.kind === "navigate",
      `${item.caseId} runner requires navigate as the first action`);
    assert(JSON.stringify(item.actions) === JSON.stringify(workflow.controlSequence),
      `${item.caseId} runner action/workflow drift`);

    for (const setup of workflow.setup) {
      assert(supportedSetupKinds.includes(setup.kind),
        `${item.caseId} runner unsupported setup kind: ${setup.kind}`);
      setupKinds.add(setup.kind);
      if (setup.kind === "bind-role-session") {
        assert(setup.accountRole === item.accountRole && typeof setup.required === "boolean",
          `${item.caseId} bind-role-session shape invalid`);
      } else if (setup.kind === "bind-action-role-session") {
        assert(setup.accountRole && setup.route && setup.required === true,
          `${item.caseId} bind-action-role-session shape invalid`);
      } else {
        assert(setup.fixtureId && /^[a-f0-9]{64}$/.test(setup.semanticCallChainSha256 || "") &&
          typeof setup.persistedMutation === "boolean",
        `${item.caseId} seed-reviewed-state shape invalid`);
        if (setup.persistedMutation) {
          assert(setup.beforeSnapshotRef,
            `${item.caseId} persisted seed beforeSnapshotRef missing`);
        }
      }
    }

    for (let index = 0; index < workflow.controlSequence.length; index += 1) {
      const action = workflow.controlSequence[index];
      assert(supportedActionKinds.includes(action.kind),
        `${item.caseId} runner unsupported action kind: ${action.kind}`);
      assert(action.dispatch === "playwright-native",
        `${item.caseId} runner action dispatch invalid: ${action.kind}`);
      actionKinds.add(action.kind);
      if (action.kind === "navigate") {
        assert(index === 0 && action.route, `${item.caseId} navigate action position/route invalid`);
      } else if (["navigate-action-route", "navigate-negative"].includes(action.kind)) {
        assert(action.route, `${item.caseId} ${action.kind} route missing`);
      } else if ([
        "activate-control", "assert-disabled-control", "assert-hidden-control",
        "assert-visible-read-model", "execute-persisted-action", "fill-control",
        "select-control", "toggle-checkbox", "toggle-details", "wait-visible",
      ].includes(action.kind)) {
        assert(action.selector, `${item.caseId} ${action.kind} selector missing`);
      }
      if (action.kind === "execute-endpoint-action") {
        assert(action.inputId && action.ownership === "product-endpoint-no-primary-control" &&
          action.endpoint?.method && action.endpoint?.path &&
          Array.isArray(action.endpoint?.allowedStatuses) && action.endpoint.allowedStatuses.length > 0,
        `${item.caseId} execute-endpoint-action shape invalid`);
        assert(workflow.primaryControl.applicability === "not-applicable",
          `${item.caseId} endpoint-owned action must not claim a direct primary control`);
      }
      if (action.kind === "submit-form") {
        assert(action.selector && action.submitSelector && action.inputId && Array.isArray(action.fields),
          `${item.caseId} submit-form shape invalid`);
        assert(action.uiLifecycle?.schema === "media-server.v390-ui-form-lifecycle.v1" &&
          action.uiLifecycle.adapter && action.uiLifecycle.formSelector === action.selector &&
          action.uiLifecycle.submitSelector === action.submitSelector &&
          Array.isArray(action.uiLifecycle.fieldControls) &&
          action.uiLifecycle.fieldControls.length === action.fields.length &&
          action.uiLifecycle.fieldControls.every((field, fieldIndex) =>
            field.name === action.fields[fieldIndex] &&
            ["fill", "select", "check", "hidden-binding", "readonly-value"].includes(field.control)) &&
          Array.isArray(action.uiLifecycle.requiredPhases) && action.uiLifecycle.requiredPhases.length === 5,
        `${item.caseId} submit-form typed lifecycle shape invalid`);
      }
      if (action.kind === "execute-persisted-action") {
        assert(action.inputId && Boolean(action.endpoint) !== Boolean(action.localAction),
          `${item.caseId} execute-persisted-action shape invalid`);
        assert(action.uiLifecycle?.schema === "media-server.v390-ui-persisted-lifecycle.v1" &&
          action.uiLifecycle.adapter && action.uiLifecycle.fixtureBinding?.fixtureId &&
          Array.isArray(action.uiLifecycle.requiredPhases) && action.uiLifecycle.requiredPhases.length === 5,
        `${item.caseId} execute-persisted-action lifecycle shape invalid`);
        if (action.uiLifecycle.adapter === "channel-source-view-pair") {
          assert(["atomic-pair", "ordered-source-view-pair"].includes(action.uiLifecycle.requestBinding?.mode) &&
            Array.isArray(action.uiLifecycle.requestBinding.expectedRequests),
          `${item.caseId} channel request transaction binding missing`);
        }
      }
      if (["assert-product-state", "assert-product-boundary", "verify-independent-readback"].includes(action.kind)) {
        assert(workflow.independentReadback?.identity && workflow.independentReadback?.locator?.file,
          `${item.caseId} ${action.kind} independent readback metadata missing`);
      }
    }

    for (const cleanup of workflow.cleanup) {
      assert(supportedCleanupKinds.includes(cleanup.kind),
        `${item.caseId} runner unsupported cleanup kind: ${cleanup.kind}`);
      cleanupKinds.add(cleanup.kind);
      if (cleanup.kind === "restore-local-control") {
        assert(cleanup.selector, `${item.caseId} restore-local-control selector missing`);
      } else if (cleanup.kind === "reset-local-ui-route") {
        assert(cleanup.route === workflow.primaryControl.route,
          `${item.caseId} reset-local-ui-route must target the primary product route`);
      } else if (cleanup.kind === "no-op-cleanup") {
        assert(cleanup.persistedMutation === false,
          `${item.caseId} no-op-cleanup mutation flag invalid`);
      } else {
        const inverseCount = cleanup.inverseAction?.endpoint ? 1 : 0;
        const inverseLocalCount = cleanup.inverseAction?.localAction ? 1 : 0;
        assert(cleanup.beforeSnapshotRef && inverseCount + inverseLocalCount === 1 &&
          cleanup.afterReadback?.identity && cleanup.readback?.identity,
        `${item.caseId} mutation cleanup shape invalid`);
      }
    }
  }
  return {
    schema: runnerWorkflowSchema,
    validatedCases: cases.length,
    encounteredSetupKinds: [...setupKinds].sort(),
    encounteredActionKinds: [...actionKinds].sort(),
    encounteredCleanupKinds: [...cleanupKinds].sort(),
    supportedSetupKinds: [...supportedSetupKinds],
    supportedActionKinds: [...supportedActionKinds],
    supportedCleanupKinds: [...supportedCleanupKinds],
    actualRuntimeBoundary: "self-contained seed/session/secret/readback/cleanup owners are required for mutation cases; plan-only is not execution evidence",
  };
}

function workflowInput(item, inputId, expectedKind) {
  const input = item.workflow.inputs.find(candidate => candidate.inputId === inputId);
  assert(input, `${item.caseId} workflow input missing: ${inputId}`);
  assert(input.kind === expectedKind,
    `${item.caseId} workflow input kind mismatch: ${input.kind}/${expectedKind}`);
  return input;
}

function resolveRuntimeInputValue(value, item, field, caseRuntimeOwner, caseContext) {
  if (value && typeof value === "object" && value.secretRef) {
    return caseRuntimeOwner.resolveSecretRef(value.secretRef, { item, field, caseContext });
  }
  assert(["string", "number", "boolean"].includes(typeof value),
    `${item.caseId} runtime form value missing for ${field}`);
  return String(value);
}

function resolveRoleState(role, roleStateMap) {
  if (role === "anonymous") return "";
  const candidate = roleStateMap[role];
  assert(candidate, `role state missing for ${role}`);
  const resolved = resolveRootOrAbsolute(candidate);
  assert(fs.existsSync(resolved), `role state file missing for ${role}: ${resolved}`);
  return resolved;
}

function loadRoleStateMap(relativePath) {
  assert(relativePath, "--role-state-map is required for actual execution");
  const value = readJson(relativePath);
  assert(value.schema === "media-server.v390-ui-role-state-map.v1", "unexpected role state map schema");
  return value.roles || {};
}

function makeNotRun(item, reason) {
  return { caseId: item.caseId, featureId: item.featureId, status: "not-run", reason };
}

function selectDiagnosticCase(cases, caseId, selectionMode, selectionContract) {
  assert(caseId, "--diagnostic-case-id is required with --diagnostic-child");
  validateDiagnosticSelectionMode(selectionMode);
  validateDiagnosticSelectionContract(selectionContract, {
    expectedMode: selectionMode,
    manifestCaseIds: cases.map(item => item.caseId),
  });
  assert(selectionContract.selectedIds.includes(caseId),
    `diagnostic case is outside the parent selection contract: ${caseId}`);
  const matches = cases.filter(item => item.caseId === caseId);
  assert(matches.length === 1, `diagnostic case ID is unknown or duplicated: ${caseId}`);
  const [item] = matches;
  if (selectionMode === diagnosticSelectionModes.explicitPositiveCase) {
    assert(item.disposition === "native-executable",
      `diagnostic explicit case must be a positive native-executable case: ${caseId}`);
  }
  return diagnosticSingleCaseSelection(item, selectionMode);
}

function selectExactCaseChild(cases, caseId) {
  const matches = cases.filter(item => item?.caseId === caseId);
  assert(matches.length === 1, "case child selection must resolve exactly one manifest case");
  assert(canonicalById.has(caseId), "case child selection is not canonical");
  return {
    item: matches[0],
    selectedIds: [caseId],
    selected: 1,
  };
}

function diagnosticSingleCaseSelection(item, mode) {
  return {
    item,
    startCaseId: item.caseId,
    endCaseId: item.caseId,
    selectedIds: [item.caseId],
    targetCaseCount: 1,
    targetCaseIdsSha256: sha256Text(item.caseId),
    mode,
  };
}

function assertDiagnosticChildOutputRoot(candidate) {
  const requiredRoot = path.resolve(rootDir, ".media_server.test", "v3.9.0", "ui-diagnostic-sweep");
  const relative = path.relative(requiredRoot, candidate);
  assert(relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative),
    "diagnostic child output must be inside .media_server.test/v3.9.0/ui-diagnostic-sweep");
}

function createDiagnosticChildSummary({
  result,
  executionStatus,
  item,
  resultItem = null,
  environmentContamination,
  caseRuntimeSecretArtifactIntegrity,
}) {
  return {
    schema: "media-server.v390-ui-diagnostic-child.v1",
    result,
    executionStatus,
    diagnosticOnly: true,
    releaseEvidenceEligible: false,
    policyV4Qualification: "not-eligible",
    uiFulltestPass: false,
    actualBrowserExecution: resultItem?.actualBrowserExecution === true,
    sourceBinding: diagnosticChildSourceBinding(item.caseId),
    selection: {
      startCaseId: item.caseId,
      endCaseId: item.caseId,
      selectedIds: [item.caseId],
      targetCaseCount: 1,
      targetCaseIdsSha256: sha256Text(item.caseId),
      caseId: item.caseId,
      automaticRetryCount: 0,
      mode: options.diagnosticSelectionMode,
    },
    counts: {
      target: 1,
      attempted: resultItem ? 1 : 0,
      pass: resultItem?.status === "PASS" ? 1 : 0,
      fail: resultItem?.status === "FAIL" ? 1 : 0,
      notRun: resultItem ? 0 : 1,
    },
    case: resultItem ? {
      caseId: resultItem.caseId,
      featureId: resultItem.featureId,
      status: resultItem.status,
      failureClass: resultItem.status === "FAIL" ? resultItem.reason : "",
      failureDetail: resultItem.status === "FAIL" ? resultItem.failureDetail || "" : "",
      actualBrowserExecution: resultItem.actualBrowserExecution === true,
      failureProvenance: resultItem.failureProvenance || null,
      primaryFailureEvidence: resultItem.primaryFailureEvidence || null,
      requested: resultItem.requested || null,
      observed: resultItem.observed || null,
      eventDomSemanticEvidence: resultItem.eventDomSemanticEvidence || null,
      requestSemanticAssertionEvidence:
        resultItem.requestSemanticAssertionEvidence || null,
      requestCorrelationEvidence: resultItem.requestCorrelationEvidence || null,
      requestCorrelationScopeEvidence: resultItem.requestCorrelationScopeEvidence || null,
      navigationLifecycleEvidence: resultItem.navigationLifecycleEvidence || null,
      markerStageEvidence: resultItem.markerStageEvidence || null,
      markerEvidence: resultItem.markerEvidence || null,
      markerEvidenceLifecycle: resultItem.markerEvidenceLifecycle || null,
      cleanupAttestation: resultItem.cleanupAttestation || null,
      failureLifecycleEvidence:
        serializeFailureLifecycleEvidence(resultItem),
      eventReviewSeedWriteEvidence:
        resultItem.eventReviewSeedWriteEvidence || null,
      diagnosticArtifacts: resultItem.diagnosticArtifacts || {},
    } : {
      caseId: item.caseId,
      featureId: item.featureId,
      status: "not-run",
      failureClass: "",
      failureDetail: "",
      actualBrowserExecution: false,
      requested: null,
      observed: null,
      eventDomSemanticEvidence: null,
      requestSemanticAssertionEvidence: null,
      requestCorrelationEvidence: null,
      requestCorrelationScopeEvidence: null,
      navigationLifecycleEvidence: null,
      markerStageEvidence: null,
      markerEvidence: null,
      markerEvidenceLifecycle: null,
      failureProvenance: null,
      cleanupAttestation: null,
      failureLifecycleEvidence:
        serializeFailureLifecycleEvidence({}),
      diagnosticArtifacts: {},
    },
    environmentContamination: {
      detected: environmentContamination === true,
      cleanupFailure: resultItem?.cleanupFailure === true,
      browserCloseFailure: resultItem?.browserCloseFailure === true,
      recycleRequired: environmentContamination === true,
    },
    caseRuntimeSecretArtifactIntegrity,
  };
}

function createDiagnosticPreExecutionSummary(caseId, phase) {
  return {
    schema: "media-server.v390-ui-diagnostic-child.v1",
    result: "FAIL",
    executionStatus: "diagnostic-child-pre-execution-failure",
    diagnosticOnly: true,
    releaseEvidenceEligible: false,
    policyV4Qualification: "not-eligible",
    uiFulltestPass: false,
    actualBrowserExecution: false,
    sourceBinding: diagnosticChildSourceBinding(caseId),
    selection: {
      startCaseId: caseId,
      endCaseId: caseId,
      selectedIds: [caseId],
      targetCaseCount: 1,
      targetCaseIdsSha256: sha256Text(caseId),
      caseId,
      automaticRetryCount: 0,
      mode: options.diagnosticSelectionMode,
    },
    counts: { target: 1, attempted: 0, pass: 0, fail: 0, notRun: 1 },
    case: {
      caseId,
      featureId: "",
      status: "not-run",
      failureClass: "diagnostic-pre-execution-failed",
      failureDetail: "",
      actualBrowserExecution: false,
      requested: null,
      observed: null,
      eventDomSemanticEvidence: null,
      requestCorrelationEvidence: null,
      requestCorrelationScopeEvidence: null,
      navigationLifecycleEvidence: null,
      markerStageEvidence: null,
      markerEvidence: null,
      markerEvidenceLifecycle: null,
      cleanupAttestation: null,
      diagnosticArtifacts: {},
    },
    environmentContamination: {
      detected: true,
      cleanupFailure: false,
      browserCloseFailure: false,
      recycleRequired: true,
      phase,
    },
    caseRuntimeSecretArtifactIntegrity: { status: "not-run" },
  };
}

function validateDiagnosticChildSummary(summary, item) {
  const errors = [];
  if (summary?.schema !== "media-server.v390-ui-diagnostic-child.v1") errors.push("diagnostic-child-schema");
  if (summary?.diagnosticOnly !== true) errors.push("diagnostic-child-not-diagnostic");
  if (summary?.releaseEvidenceEligible !== false) errors.push("diagnostic-child-release-evidence");
  if (summary?.policyV4Qualification !== "not-eligible") errors.push("diagnostic-child-policy-qualification");
  if (summary?.uiFulltestPass !== false) errors.push("diagnostic-child-ui-fulltest");
  const expectedSourceBinding = diagnosticChildSourceBinding(item.caseId);
  for (const field of [
    "gitCommit",
    "manifestSha256",
    "runId",
    "caseId",
    "caseIdsSha256",
    "selectionMode",
    "parentSelectionCount",
    "parentSelectionIdsSha256",
    "selectionContractDigest",
  ]) {
    if (summary?.sourceBinding?.[field] !== expectedSourceBinding[field]) {
      errors.push(`diagnostic-child-source-binding-${field}`);
    }
  }
  if (summary?.selection?.caseId !== item.caseId ||
      summary?.selection?.startCaseId !== item.caseId ||
      summary?.selection?.endCaseId !== item.caseId ||
      JSON.stringify(summary?.selection?.selectedIds) !== JSON.stringify([item.caseId]) ||
      summary?.selection?.targetCaseCount !== 1 ||
      summary?.selection?.automaticRetryCount !== 0 ||
      summary?.selection?.mode !== options.diagnosticSelectionMode) {
    errors.push("diagnostic-child-selection");
  }
  if (summary?.counts?.target !== 1 ||
      Number(summary?.counts?.attempted || 0) !== Number(summary?.counts?.pass || 0) + Number(summary?.counts?.fail || 0)) {
    errors.push("diagnostic-child-count-invariant");
  }
  if (summary?.case?.caseId !== item.caseId) errors.push("diagnostic-child-case-id");
  if (!diagnosticChildBrowserExecutionBindingValid(summary)) {
    errors.push("diagnostic-child-browser-execution");
  }
  if (summary?.case?.eventDomSemanticEvidence) {
    const evidence = summary.case.eventDomSemanticEvidence;
    if (evidence.schema !== "media-server.v390-ui-event-dom-semantic-composite-evidence.v1" ||
        evidence.actualBrowserExecution !== true ||
        typeof evidence.observationPresent?.pass !== "boolean" ||
        typeof evidence.responseBaselineMatched?.pass !== "boolean" ||
        !Array.isArray(evidence.responseBaselineMatched?.mismatchPaths) ||
        typeof evidence.fixtureObserved?.pass !== "boolean") {
      errors.push("diagnostic-child-event-dom-semantic-evidence");
    }
  }
  if (summary?.case?.requestCorrelationEvidence) {
    const evidence = summary.case.requestCorrelationEvidence;
    if (evidence.schema !== "media-server.v390-ui-request-correlation-evidence.v1" ||
        typeof evidence.pass !== "boolean" ||
        evidence.requestKind !== "application-fetch" ||
        typeof evidence.listenerInstalledBeforeRequest !== "boolean" ||
        typeof evidence.correlationRequired !== "boolean" ||
        typeof evidence.correlationGenerated !== "boolean" ||
        typeof evidence.correlationAttached !== "boolean" ||
        typeof evidence.correlationObserved !== "boolean" ||
        typeof evidence.correlationMatched !== "boolean" ||
        typeof evidence.expectedCorrelationDigest !== "string" ||
        typeof evidence.initiatingRequestCorrelationDigest !== "string" ||
        typeof evidence.responseRequestCorrelationDigest !== "string" ||
        typeof evidence.caseRequestIdentity !== "string" ||
        !(evidence.caseRequestSequence === null ||
          Number.isInteger(evidence.caseRequestSequence)) ||
        typeof evidence.responseRequestObjectObserved !== "boolean" ||
        typeof evidence.responseRequestMethod !== "string" ||
        typeof evidence.responseRequestPath !== "string" ||
        typeof evidence.responseRequestHeaderDigest !== "string" ||
        !Number.isInteger(evidence.responseStatus) ||
        typeof evidence.responseEchoHeaderRequired !== "boolean" ||
        typeof evidence.responseEchoHeaderObserved !== "boolean" ||
        !Number.isInteger(evidence.requestCandidateCount) ||
        !Number.isInteger(evidence.matchedRequestCount) ||
        !Number.isInteger(evidence.responseCandidateCount) ||
        !Number.isInteger(evidence.matchedResponseCount)) {
      errors.push("diagnostic-child-request-correlation-evidence");
    }
  }
  if (summary?.case?.requestCorrelationScopeEvidence) {
    const evidence = summary.case.requestCorrelationScopeEvidence;
    if (evidence.schema !== "media-server.v390-ui-request-correlation-scope-evidence.v1" ||
        typeof evidence.pass !== "boolean" ||
        evidence.requestKind !== "application-fetch" ||
        !Number.isInteger(evidence.logTailRequestCount) ||
        !Number.isInteger(evidence.correlationLeakRequestCount) ||
        !Array.isArray(evidence.orderedLedger) ||
        typeof evidence.failureCode !== "string") {
      errors.push("diagnostic-child-request-correlation-scope-evidence");
    }
  }
  if (summary?.case?.navigationLifecycleEvidence) {
    const evidence = summary.case.navigationLifecycleEvidence;
    if (evidence.schema !== "media-server.v390-ui-navigation-trust-evidence.v1" ||
        typeof evidence.pass !== "boolean" ||
        !Number.isInteger(evidence.totalDocumentNavigationCount) ||
        !Array.isArray(evidence.orderedDocumentNavigations) ||
        typeof evidence.listenerInstalledBeforeFirstNavigation !== "boolean" ||
        !Number.isInteger(evidence.navigationAfterListenerEndCount) ||
        typeof evidence.failureCode !== "string") {
      errors.push("diagnostic-child-navigation-lifecycle-evidence");
    }
  }
  if (summary?.case?.markerEvidenceLifecycle &&
      (!["reached", "partial", "not-reached"].includes(summary.case.markerEvidenceLifecycle.phase) ||
        (summary.case.markerEvidenceLifecycle.phase === "reached" &&
          (!Number.isInteger(summary.case.markerEvidenceLifecycle.evaluatorInvocationCount) ||
            typeof summary.case.markerEvidenceLifecycle.correlationResponseBound !== "boolean" ||
            typeof summary.case.markerEvidenceLifecycle.domReadinessConfirmed !== "boolean")))) {
    errors.push("diagnostic-child-marker-evidence-lifecycle");
  }
  if (summary?.case?.markerEvidence) {
    const evidence = summary.case.markerEvidence;
    if (evidence.schema !== "media-server.v390-ui-event-marker-flow-evidence.v1" ||
        typeof evidence.pass !== "boolean" ||
        typeof evidence.failurePhase !== "string" ||
        typeof evidence.failureCode !== "string" ||
        !Number.isInteger(evidence.evaluatorInvocationCount) ||
        typeof evidence.correlationResponseBound !== "boolean" ||
        typeof evidence.domReadinessConfirmed !== "boolean") {
      errors.push("diagnostic-child-marker-evidence");
    }
  }
  if (summary?.case?.failureProvenance) {
    const provenance = summary.case.failureProvenance;
    if (provenance.schema !== "media-server.v390-ui-diagnostic-failure-provenance.v1" ||
        !["browser-case-assertion", "case-local-failure", "runner-or-lifecycle-failure"]
          .includes(provenance.kind) ||
        typeof provenance.phase !== "string" ||
        typeof provenance.failureClass !== "string" ||
        typeof provenance.errorName !== "string" ||
        !["failed-structured-evidence", "playwright-timeout", "case-local-error", "none"]
          .includes(provenance.classificationSource) ||
        typeof provenance.actualBrowserExecution !== "boolean" ||
        typeof provenance.structuredEvidencePresent !== "boolean" ||
        typeof provenance.continuationEligible !== "boolean") {
      errors.push("diagnostic-child-failure-provenance");
    }
  }
  if (summary?.case?.cleanupAttestation) {
    const evidence = summary.case.cleanupAttestation;
    if (evidence.schema !== "media-server.v390-ui-case-cleanup-attestation.v1" ||
        typeof evidence.pass !== "boolean" ||
        typeof evidence.primaryFailurePresent !== "boolean" ||
        typeof evidence.primaryFailurePreserved !== "boolean" ||
        typeof evidence.caseRuntimeRestored !== "boolean" ||
        typeof evidence.browserCloseAttempted !== "boolean" ||
        typeof evidence.browserContextClosed !== "boolean" ||
        !Number.isInteger(evidence.cleanupEntryCount) ||
        typeof evidence.failureCode !== "string") {
      errors.push("diagnostic-child-cleanup-attestation");
    }
  }
  const eventReviewSeedFailure =
    eventReviewSeedDiagnosticCaseIds.includes(item.caseId) &&
    String(summary?.case?.failureDetail || "")
      .includes("exact review seed write receipt is incomplete");
  if (summary?.case?.eventReviewSeedWriteEvidence || eventReviewSeedFailure) {
    try {
      copyEventReviewSeedWriteEvidence(
        summary?.case?.eventReviewSeedWriteEvidence,
        { caseId: item.caseId },
      );
    } catch {
      errors.push("diagnostic-child-event-review-seed-write-evidence");
    }
  }
  if (item.caseId === "EVT-004" && summary?.case?.actualBrowserExecution === true) {
    errors.push(...validateEvt004LifecycleEvidence(summary.case)
      .map(code => `diagnostic-child-${code}`));
  }
  return errors;
}

function safeDiagnosticFailureClass(error) {
  if (error?.cleanupFailure) return "case-cleanup-failed";
  if (error?.browserCloseFailure) return "browser-close-failed";
  const structuredFailureClass = diagnosticStructuredAssertionFailureClass(
    error?.primaryFailureEvidence?.structuredEvidence || error?.primaryFailure);
  if (structuredFailureClass) return structuredFailureClass;
  const message = String(error?.primaryFailure?.message || error?.message || "");
  if (/timeout|waitFor/i.test(message)) return "ui-timeout";
  if (/HTTP\s+\d+|status mismatch/i.test(message)) return "http-status-mismatch";
  if (/selector missing|control missing|not visible/i.test(message)) return "control-observation-failed";
  if (/readback|whoami|scope|assigned view/i.test(message)) return "authoritative-readback-failed";
  if (/forbidden response material|unsafe material|sensitive material|secret scan|credential|password(?:hash)?|tokenhash|sessionsecret|authorization/i.test(message)) {
    return "sensitive-material-guard-failed";
  }
  return "case-execution-failed";
}

function buildDiagnosticFailureProvenance({
  primaryFailure,
  primaryFailureEvidence,
  cleanupFailure,
  browserCloseFailure,
  lifecycleFinalizationFailure,
  actualBrowserExecution,
  failurePhase,
}) {
  const failureClass = safeDiagnosticFailureClass({
    primaryFailure,
    cleanupFailure,
    browserCloseFailure,
  });
  const errorName = String(primaryFailure?.name || "Error");
  const runnerError = ["TypeError", "ReferenceError", "SyntaxError", "RangeError"].includes(errorName);
  const structuredEvidencePresent = Boolean(
    primaryFailure?.eventDomSemanticEvidence ||
    primaryFailure?.requestSemanticAssertionEvidence ||
    primaryFailure?.requestCorrelationEvidence ||
    primaryFailure?.requestCorrelationScopeEvidence ||
    primaryFailure?.navigationLifecycleEvidence ||
    primaryFailure?.markerEvidence ||
    primaryFailure?.markerStageEvidence
  );
  const assertionFailureClasses = new Set([
    "ui-timeout",
    "http-status-mismatch",
    "control-observation-failed",
    "authoritative-readback-failed",
    "dom-semantic-assertion-failed",
    "request-semantic-assertion-failed",
    "request-correlation-assertion-failed",
    "request-correlation-scope-assertion-failed",
    "navigation-assertion-failed",
    "marker-assertion-failed",
    "marker-stage-assertion-failed",
  ]);
  const structuredFailureClass = diagnosticStructuredAssertionFailureClass(primaryFailure);
  const playwrightTimeoutClassAttested =
    primaryFailureEvidence?.playwrightTimeoutClassAttested === true;
  const explicitFailureClass = assertionFailureClasses.has(structuredFailureClass)
    ? structuredFailureClass
    : (playwrightTimeoutClassAttested ? "ui-timeout" : "");
  const classificationSource = assertionFailureClasses.has(structuredFailureClass)
    ? "failed-structured-evidence"
    : (playwrightTimeoutClassAttested ? "playwright-timeout" : "none");
  const browserAssertionContinuationEligible = actualBrowserExecution === true &&
    failurePhase === "browser-case-execution" &&
    !cleanupFailure &&
    !browserCloseFailure &&
    !lifecycleFinalizationFailure &&
    !runnerError &&
    explicitFailureClass.length > 0 &&
    failureClass === explicitFailureClass;
  const caseLocalContinuationEligible = Boolean(primaryFailure) &&
    ["prepare-case", "expected-fixture-digest", "browser-open", "browser-case-execution"]
      .includes(failurePhase) &&
    !cleanupFailure &&
    !browserCloseFailure &&
    !lifecycleFinalizationFailure &&
    !runnerError &&
    explicitFailureClass.length === 0;
  const continuationEligible = browserAssertionContinuationEligible ||
    caseLocalContinuationEligible;
  return Object.freeze({
    schema: "media-server.v390-ui-diagnostic-failure-provenance.v1",
    kind: browserAssertionContinuationEligible
      ? "browser-case-assertion"
      : (caseLocalContinuationEligible
          ? "case-local-failure"
          : "runner-or-lifecycle-failure"),
    phase: String(failurePhase || ""),
    failureClass,
    errorName,
    classificationSource: caseLocalContinuationEligible
      ? "case-local-error"
      : classificationSource,
    actualBrowserExecution: actualBrowserExecution === true,
    structuredEvidencePresent,
    continuationEligible,
  });
}

function safeDiagnosticFailureDetail(error) {
  const raw = String(error?.primaryFailure?.message || error?.message || "case execution failed");
  return raw
    .replace(/\b(?:https?|rtsp|rtsps):\/\/[^\s"'<>]+/gi, "[redacted-url]")
    .replace(
      /\b(password|credential|secret|token|cookie|authorization)\s*([=:])\s*[^,;\s}\]]+/gi,
      "$1$2[redacted]",
    )
    .replace(/(HTTP\s+\d+)\s*:\s*[\[{][\s\S]*$/i, "$1 [response-body-redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 500);
}

function sha256Text(value) {
  return (awaitableHash(value));
}

function awaitableHash(value) {
  return createHash("sha256").update(String(value)).digest("hex");
}

function parseArgs(args) {
  const value = {
    manifest: "test/fixtures/v390_ui_native_exact_cases.json",
    outputDir: "",
    httpBase: "",
    roleStateMap: "",
    serverLog: "",
    runtimeDescriptor: "",
    playwrightModulePath: "",
    chromePath: "",
    buildPath: "build/media_server",
    timeoutMs: 30000,
    planOnly: false,
    caseChild: false,
    caseId: "",
    caseIdCount: 0,
    parentRunId: "",
    contractCaseChildFixture: "",
    contractCaseChildPathFixture: "",
    contractCaseChildParentInvocation: false,
    contractCaseChildBuildBinding: false,
    contractCanonicalParentPreflightFixture: "",
    contractCanonicalParentFixture: "",
    diagnosticChild: false,
    diagnosticCaseId: "",
    diagnosticSelectionMode: diagnosticSelectionModes.fixedRemainingSweep,
    diagnosticSelectionContract: "",
    diagnosticSourceCommit: "",
    diagnosticManifestSha256: "",
    diagnosticBuildSha256: "",
    diagnosticRunId: "",
    suiteFinalizerChild: false,
    contractSuiteFinalizerFixture: "",
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--manifest") value.manifest = args[++index] || "";
    else if (arg === "--output-dir") value.outputDir = args[++index] || "";
    else if (arg === "--http-base") value.httpBase = args[++index] || "";
    else if (arg === "--role-state-map") value.roleStateMap = args[++index] || "";
    else if (arg === "--server-log") value.serverLog = args[++index] || "";
    else if (arg === "--runtime-descriptor") value.runtimeDescriptor = args[++index] || "";
    else if (arg === "--playwright-module-path") value.playwrightModulePath = args[++index] || "";
    else if (arg === "--chrome-path") value.chromePath = args[++index] || "";
    else if (arg === "--build-path") value.buildPath = args[++index] || "";
    else if (arg === "--timeout-ms") value.timeoutMs = Number(args[++index] || 0);
    else if (arg === "--plan-only") value.planOnly = true;
    else if (arg === "--case-child") value.caseChild = true;
    else if (arg === "--case-id") {
      value.caseIdCount += 1;
      value.caseId = args[++index] || "";
    }
    else if (arg === "--parent-run-id") value.parentRunId = args[++index] || "";
    else if (arg === "--contract-case-child-fixture") {
      value.contractCaseChildFixture = args[++index] || "";
    }
    else if (arg === "--contract-case-child-path-fixture") {
      value.contractCaseChildPathFixture = args[++index] || "";
    }
    else if (arg === "--contract-case-child-parent-invocation") {
      value.contractCaseChildParentInvocation = true;
    }
    else if (arg === "--contract-case-child-build-binding") {
      value.contractCaseChildBuildBinding = true;
    }
    else if (arg === "--contract-canonical-parent-preflight-fixture") {
      value.contractCanonicalParentPreflightFixture = args[++index] || "";
    }
    else if (arg === "--contract-canonical-parent-fixture") {
      value.contractCanonicalParentFixture = args[++index] || "";
    }
    else if (arg === "--diagnostic-child") value.diagnosticChild = true;
    else if (arg === "--diagnostic-case-id") value.diagnosticCaseId = args[++index] || "";
    else if (arg === "--diagnostic-selection-mode") value.diagnosticSelectionMode = args[++index] || "";
    else if (arg === "--diagnostic-selection-contract") value.diagnosticSelectionContract = args[++index] || "";
    else if (arg === "--diagnostic-source-commit") value.diagnosticSourceCommit = args[++index] || "";
    else if (arg === "--diagnostic-manifest-sha256") value.diagnosticManifestSha256 = args[++index] || "";
    else if (arg === "--diagnostic-build-sha256") value.diagnosticBuildSha256 = args[++index] || "";
    else if (arg === "--diagnostic-run-id") value.diagnosticRunId = args[++index] || "";
    else if (arg === "--suite-finalizer-child") value.suiteFinalizerChild = true;
    else if (arg === "--contract-suite-finalizer-fixture") {
      value.contractSuiteFinalizerFixture = args[++index] || "";
    }
    else throw new Error(`unknown option: ${arg}`);
  }
  assert(value.outputDir, "--output-dir is required");
  assert(Number.isFinite(value.timeoutMs) && value.timeoutMs > 0, "--timeout-ms must be positive");
  if (value.caseChild && value.caseIdCount !== 1) {
    console.error("case child usage error: --case-child requires exactly one --case-id");
    process.exit(2);
  }
  assert(!value.caseId || value.caseChild, "--case-id requires --case-child");
  assert(!value.parentRunId || value.caseChild || value.suiteFinalizerChild,
    "--parent-run-id requires --case-child or --suite-finalizer-child");
  assert(!value.caseChild || value.contractCaseChildFixture || value.contractCaseChildPathFixture || value.parentRunId,
    "actual --case-child requires --parent-run-id");
  assert(!value.caseChild || /^[A-Z][A-Z0-9]*-\d{3}$/.test(value.caseId),
    "--case-id must be a canonical case ID");
  assert(!(value.caseChild && value.diagnosticChild),
  "--case-child and --diagnostic-child are mutually exclusive");
  assert(!(value.suiteFinalizerChild && (value.caseChild || value.diagnosticChild)),
    "--suite-finalizer-child is mutually exclusive with case/diagnostic child");
  assert(!value.suiteFinalizerChild || value.parentRunId,
    "--suite-finalizer-child requires --parent-run-id");
  assert(!value.contractSuiteFinalizerFixture || value.suiteFinalizerChild,
    "--contract-suite-finalizer-fixture requires --suite-finalizer-child");
  assert(!value.contractSuiteFinalizerFixture ||
    suiteFinalizerContractFixtureModes.has(value.contractSuiteFinalizerFixture),
  "unknown suite finalizer contract fixture mode");
  assert(!value.contractCaseChildFixture || value.caseChild,
    "--contract-case-child-fixture requires --case-child");
  assert(!value.contractCaseChildFixture ||
    caseChildContractFixtureModes.has(value.contractCaseChildFixture),
  "unknown case child contract fixture mode");
  assert(!value.contractCaseChildPathFixture || value.caseChild,
    "--contract-case-child-path-fixture requires --case-child");
  assert(!value.contractCaseChildPathFixture || [
    "subdir-preflight-error",
    "adapter-bootstrap-error",
    "runtime-bootstrap-error",
  ].includes(value.contractCaseChildPathFixture),
  "unknown case child production-path fixture mode");
  assert(!value.contractCaseChildParentInvocation || value.caseChild,
    "--contract-case-child-parent-invocation requires --case-child");
  assert(!value.contractCaseChildParentInvocation || value.contractCaseChildFixture,
    "--contract-case-child-parent-invocation requires a contract child fixture");
  assert(!value.contractCaseChildBuildBinding ||
    (value.caseChild && value.contractCaseChildFixture),
  "--contract-case-child-build-binding requires a contract child fixture");
  assert(!value.contractCanonicalParentPreflightFixture ||
    canonicalParentPreflightFixtureModes.has(value.contractCanonicalParentPreflightFixture),
  "unknown canonical parent preflight fixture mode");
  assert(!value.contractCanonicalParentFixture ||
    canonicalParentContractFixtureModes.has(value.contractCanonicalParentFixture),
  "unknown canonical parent contract fixture mode");
  assert(!(value.contractCanonicalParentPreflightFixture && value.contractCanonicalParentFixture),
    "canonical parent fixture modes are mutually exclusive");
  assert(!value.contractCanonicalParentPreflightFixture ||
    (!value.caseChild && !value.diagnosticChild && !value.planOnly),
  "canonical parent preflight fixture requires normal actual parent mode");
  assert(!value.contractCanonicalParentFixture ||
    (!value.caseChild && !value.diagnosticChild && !value.planOnly),
  "canonical parent contract fixture requires normal actual parent mode");
  assert(!(value.contractCaseChildFixture && value.contractCaseChildPathFixture),
    "case child fixture modes are mutually exclusive");
  assert(!value.caseChild || !value.planOnly, "--case-child does not accept --plan-only");
  assert(!value.diagnosticCaseId || value.diagnosticChild,
    "--diagnostic-case-id requires --diagnostic-child");
  validateDiagnosticSelectionMode(value.diagnosticSelectionMode);
  assert(value.diagnosticSelectionMode === diagnosticSelectionModes.fixedRemainingSweep ||
    value.diagnosticChild,
    "--diagnostic-selection-mode requires --diagnostic-child");
  assert(!value.diagnosticChild || value.diagnosticCaseId,
    "--diagnostic-child requires --diagnostic-case-id");
  assert(!value.diagnosticChild || /^[0-9a-f]{40}$/.test(value.diagnosticSourceCommit),
    "--diagnostic-child requires --diagnostic-source-commit");
  assert(!value.diagnosticChild || /^[0-9a-f]{64}$/.test(value.diagnosticManifestSha256),
    "--diagnostic-child requires --diagnostic-manifest-sha256");
  assert(!value.diagnosticChild || /^[0-9a-f]{64}$/.test(value.diagnosticBuildSha256),
    "--diagnostic-child requires --diagnostic-build-sha256");
  assert(!value.diagnosticChild || value.diagnosticRunId,
    "--diagnostic-child requires --diagnostic-run-id");
  assert(!value.diagnosticChild || value.diagnosticSelectionContract,
    "--diagnostic-child requires --diagnostic-selection-contract");
  return value;
}

function printSummary(value, summaryPath) {
  console.log("");
  console.log("== v3.9.0 exact native UI runner summary ==");
  console.log(`- result: ${value.result}`);
  console.log(`- executionStatus: ${value.executionStatus}`);
  console.log(`- exactCases: ${value.counts?.selected ?? value.requestedExactCases ?? value.counts?.caseCount ?? value.coverage?.targetCount ?? 0}`);
  console.log(`- attempted: ${value.counts?.attempted ?? value.executed ?? value.coverage?.attempted ?? 0}`);
  console.log(`- pass: ${value.counts?.pass ?? value.coverage?.pass ?? value.coverage?.captured ?? 0}`);
  console.log(`- fail: ${value.counts?.fail ?? value.coverage?.fail ?? 0}`);
  console.log(`- notRun: ${value.counts?.notRun ?? value.notRun ?? value.coverage?.notRun ?? 0}`);
  console.log(`- unsupported: ${value.counts?.unsupported ?? value.unsupported ?? value.coverage?.unsupported ?? 0}`);
  console.log(`- failureCensus: ${Array.isArray(value.failureCensus) ? value.failureCensus.length : 0}`);
  console.log(`- uiFulltestPass: ${value.uiFulltestPass}`);
  console.log(`- summaryPath: ${summaryPath}`);
}

function resolveRootOrAbsolute(value) {
  return path.isAbsolute(value) ? path.resolve(value) : path.resolve(rootDir, value);
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(resolveRootOrAbsolute(relativePath), "utf8"));
}

function writeJson(filePath, value) {
  const serialized = JSON.stringify(value, null, 2);
  assert(!/rtsps?:\/\//i.test(serialized), "source address in evidence output");
  fs.writeFileSync(filePath, serialized + "\n", "utf8");
}

function diagnosticChildSourceBinding(caseId) {
  return {
    gitCommit: options.diagnosticSourceCommit,
    manifestSha256: options.diagnosticManifestSha256,
    buildSha256: options.diagnosticBuildSha256,
    runId: options.diagnosticRunId,
    caseId,
    caseIdsSha256: sha256Text(caseId),
    selectionMode: options.diagnosticSelectionMode,
    parentSelectionCount: Number(diagnosticSelectionContract?.targetCaseCount || 0),
    parentSelectionIdsSha256:
      String(diagnosticSelectionContract?.targetCaseIdsSha256 || ""),
    selectionContractDigest: String(diagnosticSelectionContract?.digest || ""),
  };
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort()
      .map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
