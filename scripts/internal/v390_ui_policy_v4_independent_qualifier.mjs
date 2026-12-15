// 파일 용도: producer/runner PASS를 입력으로 쓰지 않고 raw native case를 Policy v4 기준으로 판정한다.

import crypto from "node:crypto";

import {
  evaluateSemanticExpectation, reviewFields, domSnapshotDigest, profileSelection, validatesPersistedMutationReadback,
  materializeComposedClientPostconditions,
} from "./v390_ui_completion_oracle_lib.mjs";
import { exactRuntimeOracleFor } from "./v390_ui_exact_oracle_catalog.mjs";

const traceSchema = "media-server.v390-ui-native-interaction-trace.v2";
const observationSchema = "media-server.v390-ui-raw-primary-observation.v1";

export function qualifyRawCase({ trace, requested, observed, canonicalCase, nativeCase }) {
  const reasons = [];
  const expected = nativeCase?.workflow?.expectedResults?.[0]?.completion;
  if (trace?.schema !== traceSchema) reasons.push("raw-trace-schema-mismatch");
  if (trace?.caseId !== nativeCase?.caseId || trace?.caseId !== canonicalCase?.testId) reasons.push("raw-case-id-mismatch");
  if (trace?.featureId !== nativeCase?.featureId || trace?.featureId !== canonicalCase?.featureId) reasons.push("raw-feature-id-mismatch");

  if (!same(trace?.requested, requested)) reasons.push("raw-requested-summary-mismatch");
  if (!same(trace?.observed, observed)) reasons.push("raw-observed-summary-mismatch");
  validateRequested(requested, canonicalCase, nativeCase, reasons);
  validateObserved(observed, nativeCase, reasons);
  if (!expected || expected.phase !== "primary-action") {
    reasons.push("raw-primary-completion-contract-missing");
    return finish(reasons, null);
  }

  const actions = Array.isArray(trace?.actions) ? trace.actions : [];
  const primaryIndexes = actions
    .map((action, index) => ({ action, index }))
    .filter(({ action }) => action?.actionId === expected.actionId);
  if (primaryIndexes.length !== 1) reasons.push("raw-primary-action-count-mismatch");
  const readbackIndexes = actions
    .map((action, index) => ({ action, index }))
    .filter(({ action }) => action?.kind === "verify-independent-readback" &&
      action?.linkedPrimaryActionId === expected.actionId);
  const negativeWorkflow = nativeCase?.disposition === "negative-route" ||
    nativeCase?.workflow?.workflowClass === "negative-route";
  if (!negativeWorkflow && readbackIndexes.length !== 1) {
    reasons.push("raw-independent-readback-action-count-mismatch");
  }
  if (primaryIndexes.length === 1 && readbackIndexes.length === 1 &&
      readbackIndexes[0].index <= primaryIndexes[0].index) {
    reasons.push("raw-independent-readback-order-invalid");
  }

  const observations = (Array.isArray(trace?.rawPrimaryObservations) ? trace.rawPrimaryObservations : [])
    .filter(item => item?.action?.actionId === expected.actionId);
  if (observations.length !== 1) {
    reasons.push("raw-primary-observation-count-mismatch");
    return finish(reasons, null);
  }
  const value = observations[0];
  if (value.schema !== observationSchema) reasons.push("raw-primary-observation-schema-mismatch");
  const action = value.action || {};
  if (action.actionId !== expected.actionId) reasons.push("raw-primary-action-id-mismatch");
  if (action.actionKind !== expected.actionKind) reasons.push("raw-primary-action-kind-mismatch");
  if (action.controlSelector !== expected.controlSelector) reasons.push("raw-primary-control-selector-mismatch");
  if (action.correlationId !== expected.correlationId) reasons.push("raw-primary-correlation-mismatch");
  if (action.dispatch !== "playwright-native") reasons.push("raw-primary-dispatch-untrusted");
  if (action.completionMode !== expected.completionMode) reasons.push("raw-primary-completion-mode-mismatch");
  if (expected.controlSelector !== null) {
    const executionOwnerSelector = action.executionOwnerSelector || expected.controlSelector;
    if (value.before?.selector !== executionOwnerSelector || value.after?.selector !== executionOwnerSelector) {
      reasons.push("raw-primary-snapshot-selector-mismatch");
    }
    const expectedVisible = expected.readbackExpectation?.visible;
    if (value.before?.exists !== true ||
        (expectedVisible === true && value.before?.visible !== true) ||
        (expectedVisible === false && value.before?.visible !== false)) {
      reasons.push("raw-primary-control-not-visible");
    }
  }

  const request = qualifyRequest(value, expected, nativeCase, reasons);
  qualifyReadback(value, expected, nativeCase, reasons);
  if (expected.localTransition?.prerequisiteRequests &&
      !qualifyPrerequisites(nativeCase.caseId, expected.localTransition.prerequisiteRequests,
        value.prerequisiteResponses, primaryIndexes[0]?.action.prerequisiteResponses)) {
    reasons.push("raw-primary-prerequisite-invalid");
  }
  qualifyLocalTransition(value, expected, reasons);
  if (nativeCase?.disposition === "negative-route") qualifyNegativeNavigation(value, expected, reasons);

  return finish(reasons, {
    actionId: expected.actionId,
    actionKind: expected.actionKind,
    controlSelector: expected.controlSelector,
    correlationId: expected.correlationId,
    request,
  });
}

function validateRequested(value, canonicalCase, nativeCase, reasons) {
  if (!isExactObject(value, ["schema", "route", "accountRole", "viewport", "theme", "controlAction"])) {
    reasons.push("raw-requested-fields-mismatch");
    return;
  }
  if (!same(value, nativeCase?.requestedProjection)) reasons.push("raw-requested-native-contract-mismatch");
  if (value.route !== canonicalCase?.route || value.accountRole !== canonicalCase?.accountRole ||
      !same(value.viewport, canonicalCase?.viewport) || value.theme !== canonicalCase?.theme ||
      !same(value.controlAction, canonicalCase?.controlAction)) {
    reasons.push("raw-requested-canonical-contract-mismatch");
  }
}

function validateObserved(value, nativeCase, reasons) {
  if (!isExactObject(value, ["schema", "screenRoute", "accountRole", "viewport", "theme", "controlAction", "provenance"])) {
    reasons.push("raw-observed-fields-mismatch");
    return;
  }
  if (!same(value, nativeCase?.observedProjection)) reasons.push("raw-observed-native-contract-mismatch");
  const expectedProvenance = {
    screenRoute: "browser-location",
    accountRole: "session-whoami",
    viewport: "browser-inner-size",
    theme: "browser-media-query",
    controlAction: "dom-selector-state",
  };
  if (!same(value.provenance, expectedProvenance)) reasons.push("raw-observed-provenance-mismatch");
}

function qualifyRequest(value, expected, nativeCase, reasons) {
  const mode = expected.completionMode || (expected.navigationBinding
    ? "navigation"
    : (expected.request ? "request" : (expected.localTransition ? "local" : "readback")));
  if (mode !== "request") {
    if (expected.request) reasons.push("raw-primary-completion-mode-request-mismatch");
    return null;
  }
  if (!expected.request) {
    reasons.push("raw-primary-request-contract-missing");
    return null;
  }
  const declared = value.action?.declaredRequest;
  if (!declared || typeof declared !== "object") {
    reasons.push("raw-primary-declared-request-missing");
    return null;
  }
  const runtimeBound = declared.runtimeBindingSource === "exact-runtime-oracle";
  if (declared.correlationId !== expected.correlationId ||
      declared.initiatorActionId !== expected.actionId ||
      declared.requestOwnershipKind !== "primary-action" ||
      upper(declared.method) === "" || !declared.urlPath ||
      !Array.isArray(declared.allowedStatuses) || declared.allowedStatuses.length === 0) {
    reasons.push("raw-primary-declared-request-invalid");
  }
  if (runtimeBound) {
    qualifyRuntimeRequestDeclaration(value, declared, nativeCase, reasons);
  } else {
    const expectedTemplate = expected.request.urlPathTemplate || expected.request.urlPath;
    if (upper(declared.method) !== upper(expected.request.method) ||
        declared.urlPathTemplate !== expectedTemplate ||
        !runtimeTemplateMatches(expectedTemplate, declared.urlPath) ||
        !same(declared.allowedStatuses, expected.request.allowedStatuses)) {
      reasons.push("raw-primary-declared-request-static-mismatch");
    }
  }
  const entries = Array.isArray(value.networkEntries) ? value.networkEntries : [];
  if (value.requestBinding?.schema === "media-server.v390-ui-document-form-submit-binding.v1") {
    return qualifyDocumentFormRequest(value.requestBinding, entries, expected, reasons);
  }
  const actionId = declared.initiatorActionId;
  const ownershipKind = declared.requestOwnershipKind;
  const correlated = entries.filter(entry => entry?.correlationId === expected.correlationId);
  const owned = correlated.filter(entry => entry?.initiatorActionId === actionId &&
    entry?.requestOwnershipKind === ownershipKind);
  const starts = owned.filter(entry => entry?.phase === "request-start" &&
    upper(entry?.method) === upper(declared.method) && requestTarget(entry?.url) === declared.urlPath);
  const responses = owned.filter(entry => entry?.phase === "response" &&
    upper(entry?.method) === upper(declared.method) && requestTarget(entry?.url) === declared.urlPath);
  if (starts.length !== 1 || responses.length !== 1) {
    if (owned.some(entry => requestTarget(entry?.url) === declared.urlPath &&
        upper(entry?.method) !== upper(declared.method))) {
      reasons.push("raw-primary-request-method-mismatch");
    }
    if (owned.some(entry => upper(entry?.method) === upper(declared.method) &&
        requestTarget(entry?.url) !== declared.urlPath)) {
      reasons.push("raw-primary-request-path-mismatch");
    }
    const declaredCandidates = correlated.filter(entry =>
      upper(entry?.method) === upper(declared.method) || requestTarget(entry?.url) === declared.urlPath);
    if (declaredCandidates.some(entry => entry?.initiatorActionId !== actionId ||
        entry?.requestOwnershipKind !== ownershipKind)) {
      reasons.push("raw-primary-request-action-ownership-mismatch");
    }
    reasons.push(starts.length > 1 || responses.length > 1
      ? "raw-primary-request-ambiguous"
      : "raw-primary-request-pair-missing");
    return null;
  }
  const start = starts[0];
  const response = responses[0];
  if (/^RULE-0(2[6-9]|3[0-3])$/.test(nativeCase.caseId) &&
      !qualifiesProfileWrite(nativeCase,value.semanticReadback?.observation?.runtimeMutationReadback,response))
    reasons.push("raw-primary-profile-owner-or-value-mismatch");
  if (/^EVT-(021|037|061|068)$/.test(nativeCase.caseId) &&
      !qualifiesReviewWrite(nativeCase,value.semanticReadback?.observation?.runtimeMutationReadback,start,response)) {
    reasons.push("raw-primary-review-owner-or-value-mismatch");
  }
  if (start.initiatorActionId !== actionId || response.initiatorActionId !== actionId ||
      start.requestOwnershipKind !== ownershipKind || response.requestOwnershipKind !== ownershipKind) {
    reasons.push("raw-primary-request-action-ownership-mismatch");
  }
  if (!start.requestId || start.requestId !== response.requestId) reasons.push("raw-primary-request-id-mismatch");
  if (!start.caseRequestIdentity || start.caseRequestIdentity !== response.caseRequestIdentity ||
      !Number.isInteger(start.caseRequestSequence) || start.caseRequestSequence !== response.caseRequestSequence ||
      response.responseRequestObjectObserved !== true ||
      response.requestIdentitySource !== "playwright-response-request") {
    reasons.push("raw-primary-request-response-object-identity-mismatch");
  }
  if (start.correlationSource !== "request-header" || response.correlationSource !== "request-header") {
    reasons.push("raw-primary-request-correlation-source-mismatch");
  }
  if (upper(start.method) !== upper(declared.method) || upper(response.method) !== upper(declared.method)) {
    reasons.push("raw-primary-request-method-mismatch");
  }
  if (requestTarget(start.url) !== declared.urlPath ||
      requestTarget(response.url) !== declared.urlPath) {
    reasons.push("raw-primary-request-path-mismatch");
  }
  if (!declared.allowedStatuses.includes(Number(response.status))) reasons.push("raw-primary-request-status-mismatch");
  return {
    requestId: start.requestId,
    caseRequestIdentity: start.caseRequestIdentity,
    caseRequestSequence: start.caseRequestSequence,
    method: upper(start.method),
    urlPath: requestTarget(start.url),
    status: Number(response.status),
  };
}

function qualifyRuntimeRequestDeclaration(value, declared, nativeCase, reasons) {
  const spec = exactRuntimeOracleFor(nativeCase?.caseId);
  const requests = Array.isArray(spec?.requests) ? spec.requests : [];
  const sourceMatches = requests.filter(request =>
    upper(request?.method) === upper(declared.method) &&
    runtimeTemplateMatches(request?.path, declared.urlPath) &&
    (request?.allowedStatuses || request?.statuses || [200]).includes(
      Number(declared.allowedStatuses?.[0])));
  const responses = value.semanticReadback?.observation?.actual?.exactRuntimeOracle?.responses || [];
  const responseMatches = responses.filter(response =>
    upper(response?.method) === upper(declared.method) &&
    requestTarget(response?.urlPath) === declared.urlPath &&
    declared.allowedStatuses.includes(Number(response?.status)) &&
    response?.requestCorrelationEvidence?.schema ===
      "media-server.v390-ui-request-correlation-evidence.v1" &&
    response.requestCorrelationEvidence.pass === true &&
    response.requestCorrelationEvidence.expectedActionId === declared.initiatorActionId &&
    requestTarget(response.requestCorrelationEvidence.expectedPath) === declared.urlPath);
  if (sourceMatches.length !== 1 || responseMatches.length !== 1) {
    reasons.push("raw-primary-runtime-request-source-binding-mismatch");
  }
}

function runtimeTemplateMatches(template, actual) {
  const escaped = String(template || "")
    .split(/(\{[^/{}]+\})/g)
    .map(part => /^\{[^/{}]+\}$/.test(part)
      ? "[^/?&#]+"
      : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("");
  return escaped.length > 0 && new RegExp(`^${escaped}$`).test(String(actual || ""));
}

function qualifyDocumentFormRequest(binding, entries, expected, reasons) {
  const starts = entries.filter(entry => entry?.phase === "request-start" &&
    entry?.requestId === binding.requestId);
  const responses = entries.filter(entry => entry?.phase === "response" &&
    entry?.requestId === binding.requestId);
  if (starts.length !== 1 || responses.length !== 1) {
    reasons.push(starts.length > 1 || responses.length > 1
      ? "raw-primary-request-ambiguous"
      : "raw-primary-request-pair-missing");
    return null;
  }
  const start = starts[0];
  const response = responses[0];
  const exactIdentity = Boolean(binding.requestId &&
    binding.caseRequestIdentity === start.caseRequestIdentity &&
    binding.caseRequestIdentity === response.caseRequestIdentity &&
    Number.isInteger(binding.caseRequestSequence) &&
    binding.caseRequestSequence === start.caseRequestSequence &&
    binding.caseRequestSequence === response.caseRequestSequence &&
    response.responseRequestObjectObserved === true &&
    response.requestIdentitySource === "playwright-response-request");
  if (!exactIdentity) reasons.push("raw-primary-request-response-object-identity-mismatch");
  if (binding.initiatorActionId !== expected.actionId ||
      binding.requestOwnershipKind !== "primary-action" ||
      start.initiatorActionId !== expected.actionId || response.initiatorActionId !== expected.actionId ||
      start.requestOwnershipKind !== "primary-action" ||
      response.requestOwnershipKind !== "primary-action") {
    reasons.push("raw-primary-request-action-ownership-mismatch");
  }
  if (binding.method !== expected.request.method || upper(start.method) !== expected.request.method ||
      upper(response.method) !== expected.request.method) reasons.push("raw-primary-request-method-mismatch");
  if (binding.path !== expected.request.urlPath || requestTarget(start.url) !== expected.request.urlPath ||
      requestTarget(response.url) !== expected.request.urlPath) reasons.push("raw-primary-request-path-mismatch");
  if (binding.status !== Number(response.status) ||
      !expected.request.allowedStatuses.includes(Number(response.status))) {
    reasons.push("raw-primary-request-status-mismatch");
  }
  if (binding.requestKind !== "document-navigation" || binding.resourceType !== "document" ||
      binding.sameOrigin !== true || binding.correlationObserved !== false ||
      start.correlationId || response.correlationId || binding.responseRequestObjectObserved !== true ||
      binding.requestAttemptCount !== 1 || binding.responseCandidateCount !== 1 || binding.reissueCount !== 0) {
    reasons.push("raw-primary-document-form-request-binding-invalid");
  }
  return {
    requestId: binding.requestId,
    caseRequestIdentity: binding.caseRequestIdentity,
    caseRequestSequence: binding.caseRequestSequence,
    method: binding.method,
    urlPath: binding.path,
    status: binding.status,
  };
}

// 같은 요청의 두 투영과 실제 등록값을 따로 읽는다. producer가 기록한 기대값만 신뢰하지 않는다.
export function qualifiesProfileWrite(nativeCase,mutation,response) {
  const inputs=nativeCase.workflow.inputs.filter(i=>i.kind==="reversible-fixture-record");
  if (inputs.length!==1 || !mutation?.profileChain) return false;
  const expected=profileSelection(nativeCase.caseId,inputs[0].actualValue);
  const hash=domSnapshotDigest(expected),chain=mutation.profileChain;
  return expected.id===mutation.fixtureId && chain.target==="profile:"+expected.id &&
    mutation.endpoint==="/lab/analysis/profiles/"+expected.id && requestTarget(response.url)===mutation.endpoint &&
    chain.requestId===response.requestId && chain.role===nativeCase.accountRole &&
    /^[0-9a-f]{64}$/.test(chain.auditIdSha256) && /^[0-9a-f]{64}$/.test(chain.previous) && chain.previous!==hash &&
    chain.audit===hash && chain.readback===hash && response.profilePut?.submitted===hash && response.profilePut.returned===hash;
}

export function qualifiesReviewWrite(nativeCase,mutation,start,response) {
  const input=nativeCase.workflow.inputs.filter(i=>i.kind==="reversible-fixture-record");
  if (input.length!==1 || !validatesPersistedMutationReadback(mutation)) return false;
  const original=input[0].actualValue;
  const chain=mutation.reviewChain;
  return Boolean(chain && chain.caseId===nativeCase.caseId && chain.role===nativeCase.accountRole &&
    chain.eventId===original.id && mutation.fixtureId===chain.eventId &&
    chain.requestId===start.requestId && chain.caseRequestIdentity===start.caseRequestIdentity &&
    chain.actionInvocationId===start.actionInvocationId && chain.actionInvocationId===response.actionInvocationId &&
    chain.correlationId===start.correlationId && chain.path===requestTarget(start.url) &&
    response.status===chain.status && chain.role===response.reviewPut?.role &&
    same(chain.expected,reviewFields(original)) && same(chain.request,start.requestBody?.reviewFields) &&
    same(chain.response,response.reviewPut?.fields));
}

function qualifyReadback(value, expected, nativeCase, reasons) {
  const readback = value.semanticReadback;
  if (!readback || readback.schema !== "media-server.v390-ui-semantic-readback.v2") {
    reasons.push("raw-primary-readback-missing");
    return;
  }
  if (readback.identity !== expected.readbackIdentity) reasons.push("raw-primary-readback-identity-mismatch");
  if (readback.actionId !== expected.actionId || readback.correlationId !== expected.correlationId) {
    reasons.push("raw-primary-readback-action-correlation-mismatch");
  }
  if (readback.expectedBehaviorSha256 !== expected.expectedBehaviorSha256 ||
      !/^[a-f0-9]{64}$/.test(String(readback.expectedBehaviorSha256 || ""))) {
    reasons.push("raw-primary-readback-behavior-digest-mismatch");
  }
  if (!["browser-dom", "readback-request", "event-record", "server-log"].includes(readback.observationSource)) {
    reasons.push("raw-primary-readback-source-untrusted");
  }
  if (readback.observationSource === "browser-dom" && readback.selector !== expected.controlSelector) {
    reasons.push("raw-primary-readback-selector-mismatch");
  }
  const expectation = materializeReadbackExpectation(
    expected.readbackExpectation,
    nativeCase,
    reasons,
  );
  if (!evaluateSemanticExpectation(expectation, readback.observation)) {
    reasons.push("raw-primary-readback-observation-mismatch");
  }
  if (readback.observationSha256 !== undefined &&
      readback.observationSha256 !== digest(readback.observation)) {
    reasons.push("raw-primary-readback-observation-digest-mismatch");
  }
}

function materializeReadbackExpectation(expectation, nativeCase, reasons) {
  if (!Array.isArray(expectation?.postconditions) || expectation.postconditions.length === 0) {
    return expectation;
  }
  const requiresTileOwner = expectation.postconditions.some(condition => {
    const selector = String(condition?.selector || "");
    return selector.startsWith("[data-action=") ||
      selector.startsWith("[data-role=") ||
      selector.startsWith("[data-mode-action=");
  });
  if (!requiresTileOwner) return expectation;
  const spec = exactRuntimeOracleFor(nativeCase?.caseId);
  const selectors = [spec?.visibleControl?.selector, ...(spec?.dom || []).map(item => item?.selector)]
    .filter(Boolean);
  const tileIndexes = [...new Set(selectors.flatMap(selector =>
    [...String(selector).matchAll(/\[data-tile=["']([^"']+)["']\]/g)].map(match => match[1])))];
  if (tileIndexes.length !== 1) {
    reasons.push("raw-primary-readback-tile-owner-missing");
    return expectation;
  }
  return {
    ...structuredClone(expectation),
    postconditions: materializeComposedClientPostconditions(expectation.postconditions, tileIndexes[0]),
  };
}

// 종료 후 정제된 요청 쌍을 독립 판독한다. 클릭 이후 응답으로 누락을 대체하지 않는다.
export function qualifyPrerequisites(caseId, requirements, raw, actionRows) {
  if (!Array.isArray(raw) || raw.length !== requirements.length * 2 || !same(raw, actionRows)) return false;
  return requirements.every((request, index) => {
    const start = raw[index * 2], response = raw[index * 2 + 1];
    return start?.phase === "request-start" && response?.phase === "response" &&
      Number.isSafeInteger(start.caseRequestSequence) && start.caseRequestSequence > 0 &&
      [start, response].every(row => row.sameOrigin === true && row.method === request.method &&
        row.url === request.urlPath && row.caseRequestSequence === start.caseRequestSequence &&
        row.caseRequestIdentity === `${caseId}:request-${start.caseRequestSequence}`) &&
      response.requestIdentitySource === "playwright-response-request" &&
      response.responseRequestObjectObserved === true && request.allowedStatuses.includes(response.status);
  });
}

function qualifyLocalTransition(value, expected, reasons) {
  const transition = expected.localTransition;
  if (!transition) return;
  if (transition.selector !== expected.controlSelector ||
      value.before?.selector !== transition.selector || value.after?.selector !== transition.selector) {
    reasons.push("raw-primary-local-transition-selector-mismatch");
    return;
  }
  if (transition.property && same(value.before?.[transition.property], value.after?.[transition.property])) {
    reasons.push("raw-primary-local-transition-not-observed");
  }
  for (const forbidden of transition.forbiddenRequests || []) {
    if ((value.networkEntries || []).some(entry => entry?.phase === "request-start" &&
        (forbidden.methods || []).includes(upper(entry.method)) && pathname(entry.url).startsWith(forbidden.pathPrefix))) {
      reasons.push("raw-primary-forbidden-request-observed");
    }
  }
}

function qualifyNegativeNavigation(value, expected, reasons) {
  if (!expected.navigationBinding?.allowedStatuses?.includes(Number(value.navigation?.status))) {
    reasons.push("raw-primary-negative-navigation-status-mismatch");
  }
}

function finish(reasons, derived) {
  const unique = [...new Set(reasons)];
  return { qualified: unique.length === 0, reasons: unique, derived };
}

function isExactObject(value, fields) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    same(Object.keys(value).sort(), [...fields].sort()));
}

function digest(value) {
  return crypto.createHash("sha256").update(stable(value)).digest("hex");
}

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function same(left, right) {
  return stable(left) === stable(right);
}

function upper(value) {
  return String(value || "").toUpperCase();
}

function pathname(value) {
  try {
    return new URL(String(value || ""), "http://localhost").pathname;
  } catch {
    return "";
  }
}

function requestTarget(value) {
  try {
    const parsed = new URL(String(value || ""), "http://localhost");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return "";
  }
}
