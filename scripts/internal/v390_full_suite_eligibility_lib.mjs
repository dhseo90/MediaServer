// 파일 용도: acceptance/final evidence가 Policy v4 exact full-suite 자격만 승격하도록 단일 판정을 제공한다.

import {currentRegistry,currentReadiness,readinessByArea,withRegistrySnapshot,projectRoot} from './current_feature_registry.mjs';

export const V390_EXACT_UI_CASE_COUNT = 424;

export function evaluateV390FullSuiteEligibility(options={}) {
  return withRegistrySnapshot(options.registryRoot ?? projectRoot,()=>evaluate(options));
}

function evaluate({
  executionPassed,
  executionMode,
  policyEvaluation,
  canonicalCaseIds,
  registryRoot = projectRoot,
  collection,
} = {}) {
  const reasons = [];
  const qualification = policyEvaluation?.qualification || {};
  const closure = policyEvaluation?.suiteClosure || {};
  const qualifiedCaseIds = Array.isArray(qualification.qualifiedCaseIds)
    ? qualification.qualifiedCaseIds
    : [];

  requireValue(executionPassed === true, "acceptance-execution-not-pass", reasons);
  requireValue(["actual", "actual-ui-only"].includes(executionMode),
    "acceptance-execution-not-actual", reasons);
  requireValue(policyEvaluation?.schema === "media-server.ui-fulltest-evidence-policy-evaluation.v4",
    "policy-evaluation-schema-mismatch", reasons);
  requireValue(policyEvaluation?.policyValidationResult === "PASS", "policy-validation-not-pass", reasons);
  requireValue(policyEvaluation?.sourceEvidenceSchema === "media-server.ui-automation-evidence.v4",
    "policy-source-evidence-schema-mismatch", reasons);
  requireValue(qualification.evidenceEligibility === "eligible", "policy-evidence-not-eligible", reasons);
  requireValue(policyEvaluation?.uiFulltestPass === true && qualification.uiFulltestPass === true,
    "policy-ui-fulltest-not-pass", reasons);
  requireValue(Number(qualification.qualifiedCaseCount) === V390_EXACT_UI_CASE_COUNT,
    "qualified-case-count-not-424", reasons);
  requireValue(qualifiedCaseIds.length === V390_EXACT_UI_CASE_COUNT,
    "qualified-case-id-list-not-424", reasons);
  requireValue(new Set(qualifiedCaseIds).size === V390_EXACT_UI_CASE_COUNT,
    "qualified-case-id-list-has-duplicates", reasons);
  requireValue(Array.isArray(canonicalCaseIds) && canonicalCaseIds.length === V390_EXACT_UI_CASE_COUNT,
    "canonical-case-id-list-not-424", reasons);
  requireValue(JSON.stringify(qualifiedCaseIds) === JSON.stringify(canonicalCaseIds),
    "qualified-case-id-list-not-canonical", reasons);
  requireValue(closure.actualBrowserExecution === true, "full-suite-not-actual-browser-execution", reasons);
  requireValue(Number(closure.requestedExactCases) === V390_EXACT_UI_CASE_COUNT,
    "requested-exact-case-count-not-424", reasons);
  requireValue(Number(closure.pass) === V390_EXACT_UI_CASE_COUNT, "full-suite-pass-count-not-424", reasons);
  for (const field of ["fail", "notRun", "unsupported", "unapprovedExclusions", "manualIntervention"]) {
    requireValue(Number(closure[field]) === 0, `full-suite-${field}-not-zero`, reasons);
  }
  requireValue(typeof policyEvaluation?.sourceSummarySha256 === "string" &&
      /^[a-f0-9]{64}$/.test(policyEvaluation.sourceSummarySha256),
    "policy-source-summary-hash-missing", reasons);

  // 계획과 의도한 실패 자료는 실행 원문이 없다. 실제 후보의 전체 원장 판독은 실제 인수에만 적용한다.
  const offline = executionMode === 'dry-run' || executionMode === 'actual-fixture';
  if (offline) {
    return {
      status: 'ineligible', finalEvidenceEligible: false, uiFulltestPass: false,
      exactCaseCount: V390_EXACT_UI_CASE_COUNT,
      qualifiedCaseCount: Number(qualification.qualifiedCaseCount || 0),
      unsupported: Number(closure.unsupported ?? -1),
      policyValidationResult: policyEvaluation?.policyValidationResult || 'missing',
      sourceSummary: policyEvaluation?.sourceSummary || '',
      sourceSummarySha256: policyEvaluation?.sourceSummarySha256 || '',
      reasons,
    };
  }
  const features = currentRegistry(registryRoot);
  const uiOnly = executionMode === 'actual-ui-only';
  // 수집 전용 원본의 별도 결속은 전체 인수에 전용할 수 없다.
  const current = readinessByArea(registryRoot, features, {uiOnly,collection:uiOnly ? collection : undefined});
  const uiReasons = collection && !uiOnly
    ? currentReadiness(registryRoot, features, {uiOnly:true,collection}) : current.uiReasons;
  const uiEligible = reasons.length === 0 && uiReasons.length === 0;
  reasons.push(...current.reasons);
  const eligible = reasons.length === 0;
  return {
    status: eligible ? "eligible" : "ineligible",
    finalEvidenceEligible: eligible,
    exactCaseCount: V390_EXACT_UI_CASE_COUNT,
    qualifiedCaseCount: Number(qualification.qualifiedCaseCount || 0),
    unsupported: Number(closure.unsupported ?? -1),
    uiFulltestPass: uiEligible && policyEvaluation?.uiFulltestPass === true &&
      qualification.uiFulltestPass === true,
    policyValidationResult: policyEvaluation?.policyValidationResult || "missing",
    sourceSummary: policyEvaluation?.sourceSummary || "",
    sourceSummarySha256: policyEvaluation?.sourceSummarySha256 || "",
    reasons,
  };
}

function requireValue(condition, reason, reasons) {
  if (!condition) reasons.push(reason);
}
