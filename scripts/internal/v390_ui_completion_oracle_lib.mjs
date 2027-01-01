// 파일 용도: trusted UI action의 상관된 completion evidence를 판정하고 no-op false-PASS를 차단한다.

import crypto from "node:crypto";

export const allowedCompletionSources = [
  "endpoint-dom",
  "navigation-network-dom",
  "negative-route-status",
  "local-transition-readback",
  "dom-transition",
  "network-dom",
  "persisted-readback",
  "event-record",
  "server-log",
];

const trustedUserActions = new Set(["click", "select", "fill", "type"]);
const trustedResponseRequestIdentitySources = new Set([
  "playwright-response-request",
  "fixture-initiating-request-handle",
]);

export function clientLiveCompositionFromTransition(transition = {}) {
  const required = Array.isArray(transition?.requiredRequests)
    ? transition.requiredRequests
    : [];
  const sessionCreate = required.find(request => request?.method === "POST" &&
    /^\/client\/api\/views\/(?:\{assignedViewId\}|[^/]+)\/webrtc\/session$/.test(String(request?.urlPath || "")));
  const answer = required.find(request => request?.method === "POST" &&
    /^\/client\/api\/views\/(?:\{assignedViewId\}|[^/]+)\/webrtc\/session\/(?:\{sessionId\}|[^/]+)\/answer$/.test(String(request?.urlPath || "")));
  const hasIdleLiveTile = (transition?.seedRequirements || []).some(requirement =>
    ["live-tile", "live-tile-state"].includes(requirement?.kind) &&
    requirement?.state === "idle" &&
    Number(requirement?.minimumCount || 0) >= 1);
  if (!sessionCreate || !answer || !hasIdleLiveTile) return null;
  const type = String(transition?.type || "");
  return Object.freeze({
    createsSession: true,
    requiresAnswer: true,
    allStop: type === "composed-live-start-all-stop",
    vaOverlay: type === "composed-va-overlay-session",
    kind: type === "composed-live-start-all-stop" || type === "composed-va-overlay-session"
      ? type
      : "start-live-tile",
  });
}

export function materializeComposedClientPostconditions(postconditions = [], tileIndex = "") {
  const normalizedTileIndex = String(tileIndex);
  if (!normalizedTileIndex) throw new Error("composed-client-postcondition-tile-owner-missing");
  const tilePrefix = `[data-tile=${JSON.stringify(normalizedTileIndex)}]`;
  return postconditions.map(condition => {
    const selector = String(condition?.selector || "");
    if (selector.startsWith("[data-tile=")) {
      if (!selector.startsWith(`${tilePrefix} `)) {
        throw new Error("composed-client-postcondition-tile-owner-mismatch");
      }
      return structuredClone(condition);
    }
    if (!selector.startsWith("[data-action=") &&
        !selector.startsWith("[data-role=") &&
        !selector.startsWith("[data-mode-action=") &&
        selector !== '[data-signal="live"]') {
      throw new Error("composed-client-postcondition-selector-unowned");
    }
    return {
      ...structuredClone(condition),
      selector: `${tilePrefix} ${selector}`,
    };
  });
}

export function composedClientRuntimeBoundary({ transition = {}, composed = {} } = {}) {
  const composition = clientLiveCompositionFromTransition(transition);
  if (!composition) return null;
  const viewId = String(composed?.viewId || "");
  const sessionId = String(composed?.sessionId || "");
  const overlayMode = String(composed?.overlayMode || "");
  if (!viewId || !sessionId || !overlayMode) return null;
  const requiredRequests = (transition.requiredRequests || []).map(request => ({
    ...structuredClone(request),
    urlPath: String(request.urlPath || "")
      .replaceAll("{assignedViewId}", encodeURIComponent(viewId))
      .replaceAll("{sessionId}", encodeURIComponent(sessionId)),
  }));
  if (requiredRequests.some(request => !request.urlPath || request.urlPath.includes("{"))) return null;
  const postconditionSelectors = [...new Set((transition.postconditions || [])
    .map(condition => String(condition?.selector || ""))
    .filter(Boolean))];
  return Object.freeze({
    schema: "media-server.v390-ui-composed-client-runtime-boundary.v1",
    composition,
    viewId,
    sessionId,
    requestProjection: Object.freeze({ overlayMode }),
    responseIdentity: Object.freeze({ sessionId }),
    requiredRequests: Object.freeze(requiredRequests),
    postconditionSelectors: Object.freeze(postconditionSelectors),
    networkRequestIdentityRequired: true,
  });
}

export function domSnapshotDigest(snapshot) {
  if (snapshot === null || snapshot === undefined) return "";
  return crypto.createHash("sha256").update(stableStringify(snapshot)).digest("hex");
}

export function buildRequestCorrelationEvidence({
  entries = [],
  actionId,
  expected = {},
  requestResult = {},
  listenerInstalledBeforeRequest = false,
} = {}) {
  const method = String(expected.method || "GET").toUpperCase();
  const urlPath = requestTarget(expected.urlPath);
  const expectedActionId = String(actionId || "");
  const expectedCaseId = String(expected.caseId || expectedActionId.split(":")[0] || "");
  const correlationId = String(expected.correlationId || "");
  const correlationRequired = expected.correlationRequired !== false;
  const requestKind = String(expected.requestKind || "");
  const expectedInitiatorActionId = String(expected.initiatorActionId || "");
  const expectedRenderCycleId = String(expected.renderCycleId || "");
  const expectedCorrelationRouteState = String(expected.correlationRouteState || "");
  const expectedCorrelationRouteActionId = String(expected.correlationRouteActionId || "");
  const values = Array.isArray(entries) ? entries : [];
  const requests = values.filter(entry => entry?.phase === "request-start");
  const responses = values.filter(entry => entry?.phase === "response");
  const exactRequestCandidates = requests.filter(entry =>
    String(entry?.method || "").toUpperCase() === method &&
    requestTarget(entry?.url) === urlPath);
  const exactResponseCandidates = responses.filter(entry =>
    String(entry?.method || "").toUpperCase() === method &&
    requestTarget(entry?.url) === urlPath);
  const requestIdentityPresent = entry =>
    typeof entry?.requestId === "string" && Boolean(entry.requestId) &&
    typeof entry?.caseRequestIdentity === "string" && Boolean(entry.caseRequestIdentity) &&
    Number.isInteger(entry?.caseRequestSequence) && entry.caseRequestSequence > 0;
  const requestIdentityOwnedByCase = entry =>
    Boolean(expectedCaseId) &&
    entry?.caseRequestIdentity ===
      `${expectedCaseId}:request-${entry?.caseRequestSequence}`;
  const matchedRequests = exactRequestCandidates.filter(entry =>
    entry?.correlationSource === "request-header" &&
    entry?.correlationId === correlationId &&
    (!expectedInitiatorActionId ||
      entry?.initiatorActionId === expectedInitiatorActionId) &&
    (!expectedRenderCycleId ||
      entry?.renderCycleId === expectedRenderCycleId) &&
    requestIdentityPresent(entry) &&
    requestIdentityOwnedByCase(entry));
  const matchedRequest = matchedRequests.length === 1 ? matchedRequests[0] : null;
  const matchedResponses = exactResponseCandidates.filter(entry =>
    entry?.responseRequestObjectObserved === true &&
    trustedResponseRequestIdentitySources.has(entry?.requestIdentitySource) &&
    entry?.responseCorrelationSource === "initiating-request-identity" &&
    entry?.correlationSource === "request-header" &&
    entry?.correlationId === correlationId &&
    (!expectedInitiatorActionId ||
      entry?.initiatorActionId === expectedInitiatorActionId) &&
    (!expectedRenderCycleId ||
      entry?.renderCycleId === expectedRenderCycleId) &&
    requestIdentityPresent(entry) &&
    requestIdentityOwnedByCase(entry) &&
    matchedRequest &&
    entry.requestId === matchedRequest.requestId &&
    entry.caseRequestIdentity === matchedRequest.caseRequestIdentity &&
    entry.caseRequestSequence === matchedRequest.caseRequestSequence &&
    (expected.allowedStatuses || [200]).includes(Number(entry.status)));
  const matchedResponse = matchedResponses.length === 1 ? matchedResponses[0] : null;
  const requestResponseBound = matchedRequests.length === 1 &&
    matchedResponses.length === 1 &&
    matchedResponse.requestId === matchedRequest.requestId &&
    matchedResponse.caseRequestIdentity === matchedRequest.caseRequestIdentity &&
    matchedResponse.caseRequestSequence === matchedRequest.caseRequestSequence;
  const correlationGenerated = Boolean(correlationId);
  const correlationAttached = exactRequestCandidates.some(entry =>
    entry?.correlationSource === "request-header" && Boolean(entry?.correlationId));
  const correlationObserved = [...exactRequestCandidates, ...exactResponseCandidates].some(entry =>
    typeof entry?.correlationId === "string" && entry.correlationId);
  const requestAttemptCount = Number(requestResult?.requestAttemptCount || 0);
  let failureCode = "";
  if (requestKind !== "application-fetch") failureCode = "REQUEST_KIND_INVALID";
  else if (!expectedActionId || requestResult?.actionId !== expectedActionId) failureCode = "ACTION_ID_MISMATCH";
  else if (requestAttemptCount !== 1 || requestResult?.requestReissued === true) failureCode = "REQUEST_REISSUED";
  else if (!listenerInstalledBeforeRequest) failureCode = "LISTENER_INSTALLED_AFTER_REQUEST";
  else if (correlationRequired && !correlationGenerated) failureCode = "CORRELATION_NOT_GENERATED";
  else if (exactRequestCandidates.length === 0) {
    const methodCandidates = requests.filter(entry => requestTarget(entry?.url) === urlPath);
    const pathCandidates = requests.filter(entry =>
      String(entry?.method || "").toUpperCase() === method);
    failureCode = methodCandidates.length > 0
      ? "REQUEST_METHOD_MISMATCH"
      : (pathCandidates.length > 0 ? "REQUEST_PATH_MISMATCH" : "REQUEST_NOT_OBSERVED");
  } else if (exactRequestCandidates.length !== 1) failureCode = "DUPLICATE_REQUEST";
  else if (correlationRequired && !correlationAttached) failureCode = "CORRELATION_NOT_ATTACHED";
  else if (correlationRequired && !correlationObserved) failureCode = "CORRELATION_NOT_OBSERVED";
  else if (!requestIdentityPresent(exactRequestCandidates[0])) failureCode = "REQUEST_IDENTITY_MISSING";
  else if (!requestIdentityOwnedByCase(exactRequestCandidates[0])) {
    failureCode = "REQUEST_CASE_OWNERSHIP_MISMATCH";
  }
  else if (expectedInitiatorActionId &&
      exactRequestCandidates[0]?.initiatorActionId !== expectedInitiatorActionId) {
    failureCode = "REQUEST_ACTION_ID_MISMATCH";
  }
  else if (expectedRenderCycleId &&
      exactRequestCandidates[0]?.renderCycleId !== expectedRenderCycleId) {
    failureCode = "REQUEST_RENDER_CYCLE_MISMATCH";
  }
  else if (expectedCorrelationRouteState &&
      exactRequestCandidates[0]?.correlationRouteState !== expectedCorrelationRouteState) {
    failureCode = "CORRELATION_ROUTE_STATE_MISMATCH";
  }
  else if (expectedCorrelationRouteActionId &&
      exactRequestCandidates[0]?.correlationRouteActionId !==
        expectedCorrelationRouteActionId) {
    failureCode = "CORRELATION_ROUTE_ACTION_MISMATCH";
  }
  else if (expectedCorrelationRouteState &&
      exactRequestCandidates[0]?.correlationRouteDigest !==
        crypto.createHash("sha256").update(correlationId).digest("hex")) {
    failureCode = "CORRELATION_ROUTE_DIGEST_MISMATCH";
  }
  else if (matchedRequests.length === 0) failureCode = "CORRELATION_MISMATCH";
  else if (matchedRequests.length !== 1) failureCode = "DUPLICATE_REQUEST";
  else if (exactResponseCandidates.length === 0) failureCode = "RESPONSE_NOT_OBSERVED";
  else if (exactResponseCandidates.length !== 1) failureCode = "DUPLICATE_RESPONSE";
  else if (exactResponseCandidates[0]?.responseRequestObjectObserved !== true ||
      !trustedResponseRequestIdentitySources.has(
        exactResponseCandidates[0]?.requestIdentitySource,
      )) {
    failureCode = "RESPONSE_REQUEST_OBJECT_MISSING";
  } else if (!requestIdentityPresent(exactResponseCandidates[0])) {
    failureCode = "RESPONSE_REQUEST_IDENTITY_MISSING";
  } else if (expectedInitiatorActionId &&
      exactResponseCandidates[0]?.initiatorActionId !== expectedInitiatorActionId) {
    failureCode = "RESPONSE_ACTION_ID_MISMATCH";
  } else if (expectedRenderCycleId &&
      exactResponseCandidates[0]?.renderCycleId !== expectedRenderCycleId) {
    failureCode = "RESPONSE_RENDER_CYCLE_MISMATCH";
  } else if (expectedCorrelationRouteState &&
      exactResponseCandidates[0]?.correlationRouteState !== expectedCorrelationRouteState) {
    failureCode = "RESPONSE_CORRELATION_ROUTE_STATE_MISMATCH";
  } else if (expectedCorrelationRouteActionId &&
      exactResponseCandidates[0]?.correlationRouteActionId !==
        expectedCorrelationRouteActionId) {
    failureCode = "RESPONSE_CORRELATION_ROUTE_ACTION_MISMATCH";
  } else if (expectedCorrelationRouteState &&
      exactResponseCandidates[0]?.correlationRouteDigest !==
        crypto.createHash("sha256").update(correlationId).digest("hex")) {
    failureCode = "RESPONSE_CORRELATION_ROUTE_DIGEST_MISMATCH";
  } else if (expected.responseEchoHeaderRequired === true &&
      (exactResponseCandidates[0]?.responseEchoHeaderContract !== "required" ||
        exactResponseCandidates[0]?.responseEchoHeaderObserved !== true ||
        exactResponseCandidates[0]?.responseEchoCorrelationId !== correlationId)) {
    failureCode = "RESPONSE_ECHO_MISMATCH";
  } else if (!(expected.allowedStatuses || [200]).includes(Number(exactResponseCandidates[0]?.status))) {
    failureCode = "RESPONSE_STATUS_MISMATCH";
  } else if (matchedResponses.length !== 1 || !requestResponseBound) {
    failureCode = "RESPONSE_BINDING_MISMATCH";
  }
  const expectedCorrelationDigest = correlationId
    ? crypto.createHash("sha256").update(correlationId).digest("hex")
    : "";
  const initiatingRequestCorrelationDigest = matchedRequest?.correlationId
    ? crypto.createHash("sha256").update(matchedRequest.correlationId).digest("hex")
    : "";
  const responseCandidate = exactResponseCandidates.length === 1
    ? exactResponseCandidates[0]
    : null;
  const responseRequestCorrelationDigest = responseCandidate?.correlationId
    ? crypto.createHash("sha256").update(responseCandidate.correlationId).digest("hex")
    : "";
  return {
    schema: "media-server.v390-ui-request-correlation-evidence.v1",
    pass: failureCode === "",
    requestExpected: true,
    requestObserved: exactRequestCandidates.length > 0,
    requestKind,
    expectedMethod: method,
    expectedPath: urlPath,
    expectedActionId,
    expectedCaseId,
    expectedInitiatorActionId,
    expectedRenderCycleId,
    expectedCorrelationRouteState,
    expectedCorrelationRouteActionId,
    observedMethod: exactRequestCandidates.length === 1
      ? String(exactRequestCandidates[0].method || "").toUpperCase()
      : "",
    observedPath: exactRequestCandidates.length === 1
      ? requestTarget(exactRequestCandidates[0].url)
      : "",
    listenerInstalledBeforeRequest: listenerInstalledBeforeRequest === true,
    correlationRequired,
    correlationGenerated,
    correlationAttached,
    correlationObserved,
    correlationMatched: requestResponseBound,
    correlationDigest: expectedCorrelationDigest,
    expectedCorrelationDigest,
    initiatingRequestCorrelationDigest,
    responseRequestCorrelationDigest,
    caseRequestIdentity: matchedRequest?.caseRequestIdentity || "",
    caseRequestSequence: matchedRequest?.caseRequestSequence || null,
    responseRequestIdentity: responseCandidate?.caseRequestIdentity || "",
    responseRequestSequence: responseCandidate?.caseRequestSequence || null,
    requestIdentityMatched: requestResponseBound,
    initiatingRequestActionId: matchedRequest?.initiatorActionId || "",
    responseRequestActionId: responseCandidate?.initiatorActionId || "",
    initiatingRequestRenderCycleId: matchedRequest?.renderCycleId || "",
    responseRequestRenderCycleId: responseCandidate?.renderCycleId || "",
    initiatingRequestCorrelationRouteState:
      exactRequestCandidates.length === 1
        ? String(exactRequestCandidates[0]?.correlationRouteState || "")
        : "",
    responseRequestCorrelationRouteState:
      exactResponseCandidates.length === 1
        ? String(exactResponseCandidates[0]?.correlationRouteState || "")
        : "",
    initiatingRequestCorrelationRouteActionId:
      exactRequestCandidates.length === 1
        ? String(exactRequestCandidates[0]?.correlationRouteActionId || "")
        : "",
    responseRequestCorrelationRouteActionId:
      exactResponseCandidates.length === 1
        ? String(exactResponseCandidates[0]?.correlationRouteActionId || "")
        : "",
    initiatingRequestCorrelationRouteDigest:
      exactRequestCandidates.length === 1
        ? String(exactRequestCandidates[0]?.correlationRouteDigest || "")
        : "",
    responseRequestCorrelationRouteDigest:
      exactResponseCandidates.length === 1
        ? String(exactResponseCandidates[0]?.correlationRouteDigest || "")
        : "",
    responseRequestObjectObserved:
      exactResponseCandidates.length === 1 &&
      exactResponseCandidates[0]?.responseRequestObjectObserved === true,
    responseRequestMethod: exactResponseCandidates.length === 1
      ? String(exactResponseCandidates[0]?.method || "").toUpperCase()
      : "",
    responseRequestPath: exactResponseCandidates.length === 1
      ? requestTarget(exactResponseCandidates[0]?.url)
      : "",
    responseRequestHeaderDigest: exactResponseCandidates.length === 1
      ? String(exactResponseCandidates[0]?.requestHeaderDigest || "")
      : "",
    responseStatus: exactResponseCandidates.length === 1
      ? Number(exactResponseCandidates[0]?.status || 0)
      : 0,
    responseEchoHeaderRequired: expected.responseEchoHeaderRequired === true,
    responseEchoHeaderObserved:
      exactResponseCandidates.length === 1 &&
      exactResponseCandidates[0]?.responseEchoHeaderObserved === true,
    requestCandidateCount: exactRequestCandidates.length,
    matchedRequestCount: matchedRequests.length,
    responseCandidateCount: exactResponseCandidates.length,
    matchedResponseCount: matchedResponses.length,
    requestAttemptCount,
    requestReissued: requestResult?.requestReissued === true,
    failurePhase: failureCode ? "application-fetch-correlation" : "",
    failureCode,
  };
}

export function buildNavigationTrustEvidence({ navigation = {}, expected = {} } = {}) {
  navigation = navigation && typeof navigation === "object" ? navigation : {};
  const expectedPath = requestTarget(expected.requestedPath);
  const expectedObservedPath = requestTarget(
    expected.expectedObservedPath || expected.expectedCanonicalRoute,
  );
  const orderedDocumentNavigations = Array.isArray(navigation.orderedDocumentNavigations)
    ? navigation.orderedDocumentNavigations
    : [];
  const invocationDocumentNavigations = orderedDocumentNavigations.filter(entry =>
    entry?.invocationId === expected.invocationId);
  const exactLedgerBindings = orderedDocumentNavigations.filter(entry =>
    entry?.responseBound === true &&
    entry?.invocationId === expected.invocationId &&
    requestTarget(entry?.path) === expectedPath &&
    String(entry?.method || "").toUpperCase() === String(expected.method || "GET").toUpperCase());
  const ledgerBinding = exactLedgerBindings.length === 1 &&
      Number(exactLedgerBindings[0]?.responseStatus || 0) === 404 &&
      (expected.allowedStatuses || []).includes(404)
    ? exactLedgerBindings[0]
    : null;
  const observedPath = requestTarget(ledgerBinding?.path || navigation.observedPath || navigation.url);
  const requestCandidateCount = Number(navigation.requestCandidateCount || 0);
  const responseCandidateCount = Number(navigation.responseCandidateCount || 0);
  const requestAttemptCount = Number(navigation.requestAttemptCount || 0);
  const redirectCount = Number(navigation.redirectCount || 0);
  const retryCount = Number(navigation.retryCount || 0);
  const reloadCount = Number(navigation.reloadCount || 0);
  const unownedNavigationCount = Number(navigation.unownedNavigationCount || 0);
  const additionalFetchCount = Number(navigation.additionalFetchCount || 0);
  const expectedLifecycle = Array.isArray(expected.caseLifecycleNavigationSequence)
    ? expected.caseLifecycleNavigationSequence
    : null;
  const totalDocumentNavigationCount =
    Number(navigation.totalDocumentNavigationCount || orderedDocumentNavigations.length || 0);
  const listenerStartSequence = Number(navigation.listenerStartSequence || 0);
  const listenerEndSequence = navigation.listenerEndSequence === null ||
      navigation.listenerEndSequence === undefined
    ? null
    : Number(navigation.listenerEndSequence);
  const listenerActive = navigation.listenerActive === true;
  const navigationAfterListenerEndCount =
    Number(navigation.navigationAfterListenerEndCount || 0);
  const lifecycleMatches = expectedLifecycle
    ? expectedLifecycle.length === orderedDocumentNavigations.length &&
      expectedLifecycle.every((entry, index) => {
        const observed = orderedDocumentNavigations[index] || {};
        return String(entry.method || "").toUpperCase() ===
            String(observed.method || "").toUpperCase() &&
          requestTarget(entry.path) === requestTarget(observed.path) &&
          entry.resourceType === observed.resourceType &&
          entry.sameOrigin === observed.sameOrigin &&
          entry.correlationRequired === false &&
          observed.correlationPresent !== true &&
          (entry.redirected === undefined ||
            entry.redirected === observed.redirected) &&
          (entry.responseStatus === undefined ||
            Number(entry.responseStatus) === Number(observed.responseStatus)) &&
          observed.responseBound === true;
      })
    : invocationDocumentNavigations.length === 1;
  const lastNavigationSequence = orderedDocumentNavigations.reduce(
    (maximum, entry) => Math.max(maximum, Number(entry?.responseSequence || entry?.sequence || 0)),
    0,
  );
  let failureCode = "";
  if (expected.schema !== "media-server.v390-ui-navigation-trust-binding.v1" ||
      expected.requestKind !== "document-navigation") {
    failureCode = "NAVIGATION_KIND_INVALID";
  }
  else if (expected.correlationRequired !== false) failureCode = "NAVIGATION_CORRELATION_FORBIDDEN";
  else if (expected.exactRequestSequence !== 1) failureCode = "NAVIGATION_SEQUENCE_INVALID";
  else if (navigation.listenerInstalledBeforeFirstNavigation !== true ||
      listenerStartSequence <= 0 ||
      orderedDocumentNavigations.some(entry => Number(entry?.sequence || 0) <= listenerStartSequence)) {
    failureCode = "LISTENER_INSTALLED_AFTER_NAVIGATION";
  } else if (navigationAfterListenerEndCount !== 0 ||
      (!listenerActive && (listenerEndSequence === null ||
        listenerEndSequence <= lastNavigationSequence))) {
    failureCode = "NAVIGATION_AFTER_LISTENER_END";
  } else if (reloadCount !== 0) {
    failureCode = "NAVIGATION_RELOADED";
  } else if (unownedNavigationCount !== 0) {
    failureCode = "NAVIGATION_UNOWNED";
  } else if (!lifecycleMatches) {
    failureCode = "NAVIGATION_LIFECYCLE_MISMATCH";
  }
  else if (!expected.invocationId ||
      String(ledgerBinding?.invocationId || navigation.invocationId || "") !== expected.invocationId) {
    failureCode = "NAVIGATION_INVOCATION_MISMATCH";
  } else if (navigation.requestKind !== "document-navigation" ||
      navigation.resourceType !== "document") {
    failureCode = "NAVIGATION_RESOURCE_TYPE_MISMATCH";
  } else if (navigation.sameOrigin !== true) {
    failureCode = "NAVIGATION_ORIGIN_MISMATCH";
  } else if (String(expected.method || "").toUpperCase() !== "GET" ||
      String(navigation.method || "").toUpperCase() !== "GET") {
    failureCode = "NAVIGATION_METHOD_MISMATCH";
  } else if (!expectedPath ||
      requestTarget(expected.expectedCanonicalRoute) !== expectedPath ||
      !expectedObservedPath ||
      observedPath !== expectedObservedPath ||
      requestTarget(ledgerBinding?.path || navigation.requestedPath) !== expectedPath) {
    failureCode = "NAVIGATION_ROUTE_MISMATCH";
  } else if (requestAttemptCount !== 1 ||
      navigation.requestReissued === true ||
      retryCount !== 0 ||
      additionalFetchCount !== 0) {
    failureCode = "NAVIGATION_REQUEST_REISSUED";
  } else if (redirectCount !== Number(expected.exactRedirectCount || 0)) {
    failureCode = "NAVIGATION_REDIRECTED";
  } else if (requestCandidateCount !== 1) {
    failureCode = requestCandidateCount === 0
      ? "NAVIGATION_REQUEST_MISSING"
      : "NAVIGATION_REQUEST_REISSUED";
  } else if (responseCandidateCount !== 1) {
    failureCode = responseCandidateCount === 0
      ? "NAVIGATION_RESPONSE_MISSING"
      : "NAVIGATION_RESPONSE_DUPLICATE";
  } else if (navigation.requestResponseBound !== true) {
    failureCode = "NAVIGATION_REQUEST_RESPONSE_MISMATCH";
  } else if (navigation.correlationObserved === true) {
    failureCode = "NAVIGATION_CORRELATION_FORBIDDEN";
  }
  return {
    schema: "media-server.v390-ui-navigation-trust-evidence.v1",
    pass: failureCode === "",
    requestKind: String(expected.requestKind || ""),
    invocationId: String(expected.invocationId || ""),
    method: "GET",
    resourceType: String(navigation.resourceType || ""),
    sameOrigin: navigation.sameOrigin === true,
    requestedPath: expectedPath,
    expectedObservedPath,
    observedPath,
    correlationRequired: false,
    correlationObserved: navigation.correlationObserved === true,
    requestAttemptCount,
    requestCandidateCount,
    responseCandidateCount,
    requestResponseBound: navigation.requestResponseBound === true,
    redirectCount,
    retryCount,
    reloadCount,
    unownedNavigationCount,
    additionalFetchCount,
    requestReissued: navigation.requestReissued === true ||
      requestAttemptCount !== 1 ||
      requestCandidateCount > 1 ||
      retryCount !== 0 ||
      additionalFetchCount !== 0,
    totalDocumentNavigationCount,
    orderedDocumentNavigations: structuredClone(orderedDocumentNavigations),
    listenerStartSequence,
    listenerEndSequence,
    listenerActive,
    listenerInstalledBeforeFirstNavigation:
      navigation.listenerInstalledBeforeFirstNavigation === true,
    navigationAfterListenerEndCount,
    expectedLifecycleNavigationCount: expectedLifecycle?.length || 1,
    failurePhase: failureCode ? "document-navigation-binding" : "",
    failureCode,
  };
}

export function buildEndpointActionSemanticReadback({
  action,
  actionEvidence,
  runtimeReadback,
  networkResponses = [],
}) {
  const actual = canonicalEndpointActionObservation({
    action,
    actionEvidence,
    runtimeReadback,
    networkResponses,
  });
  const observation = { actual };
  return {
    schema: "media-server.v390-ui-semantic-readback.v2",
    identity: action.semanticCompletion.readbackIdentity,
    correlationId: actionEvidence.correlationId,
    actionId: actionEvidence.actionId,
    expectedBehaviorSha256: action.semanticCompletion.expectedBehaviorSha256,
    observationSource: "readback-request",
    selector: actionEvidence.controlSelector,
    observation,
    observationSha256: domSnapshotDigest(observation),
  };
}

export function canonicalEndpointActionObservation({
  action,
  actionEvidence,
  runtimeReadback,
  networkResponses = [],
}) {
  requireEndpointCondition(action?.kind === "execute-endpoint-action",
    "endpoint-action-kind-mismatch");
  requireEndpointCondition(action?.semanticCompletion?.phase === "primary-action",
    "endpoint-action-completion-phase-mismatch");
  requireEndpointCondition(runtimeReadback?.schema === "media-server.v390-ui-endpoint-action-readback.v1",
    "endpoint-action-readback-shape-missing");
  const request = action.semanticCompletion.request;
  requireEndpointCondition(request && request.method && request.urlPathTemplate && request.urlPath,
    "endpoint-action-request-binding-missing");
  requireEndpointCondition(action.endpoint?.method === request.method &&
    action.endpoint?.path === request.urlPathTemplate,
  "endpoint-action-template-binding-mismatch");
  const expandedPath = expandEndpointTemplate(request.urlPathTemplate, request.pathParameters || {});
  requireEndpointCondition(expandedPath === request.urlPath,
    "endpoint-action-fixture-binding-mismatch");
  requireEndpointCondition(actionEvidence?.actionId === action.semanticCompletion.actionId &&
    actionEvidence?.correlationId === request.correlationId &&
    actionEvidence?.expectedEndpoint?.method === request.method &&
    actionEvidence?.expectedEndpoint?.urlPathTemplate === request.urlPathTemplate &&
    actionEvidence?.expectedEndpoint?.urlPath === request.urlPath,
  "endpoint-action-evidence-binding-mismatch");
  requireEndpointCondition(runtimeReadback.method === request.method &&
    runtimeReadback.path === request.urlPath,
  "endpoint-action-method-path-mismatch");
  requireEndpointCondition(runtimeReadback.correlationId === request.correlationId &&
    typeof runtimeReadback.requestId === "string" && runtimeReadback.requestId,
  "endpoint-action-correlation-request-id-missing");
  requireEndpointCondition(Array.isArray(request.allowedStatuses) &&
    request.allowedStatuses.includes(Number(runtimeReadback.status)),
  "endpoint-action-status-mismatch");
  requireEndpointCondition(runtimeReadback.safeResponse &&
    typeof runtimeReadback.safeResponse === "object" && !Array.isArray(runtimeReadback.safeResponse),
  "endpoint-action-safe-response-missing");
  requireEndpointCondition(runtimeReadback.actualBrowserRequestObserved === true &&
    runtimeReadback.responseSynthesized === false && runtimeReadback.authoritative === true &&
    typeof runtimeReadback.readbackKind === "string" && runtimeReadback.readbackKind,
  "endpoint-action-authoritative-readback-missing");
  if (Object.hasOwn(request.pathParameters || {}, "fixtureId")) {
    requireEndpointCondition(runtimeReadback.fixtureId === request.pathParameters.fixtureId,
      "endpoint-action-runtime-fixture-binding-mismatch");
  }
  const responses = (Array.isArray(networkResponses) ? networkResponses : []).filter(entry => {
    if (entry?.phase && entry.phase !== "response") return false;
    if (entry?.requestId !== runtimeReadback.requestId ||
        entry?.correlationSource !== "request-header" ||
        entry?.correlationId !== request.correlationId ||
        entry?.method !== request.method || Number(entry?.status) !== Number(runtimeReadback.status)) return false;
    try { return new URL(String(entry.url), "http://localhost").pathname === request.urlPath; } catch { return false; }
  });
  requireEndpointCondition(responses.length === 1,
    responses.length === 0 ? "endpoint-action-network-response-missing" : "endpoint-action-network-response-ambiguous");
  const response = responses[0];
  requireEndpointCondition(response.safeResponseProjectionSource === "playwright-response-json" &&
    stableStringify(response.safeResponseBody) === stableStringify(runtimeReadback.safeResponse),
  "endpoint-action-safe-response-mismatch");
  return {
    endpointActionObserved: true,
    method: request.method,
    path: request.urlPathTemplate,
    actualPath: request.urlPath,
    fixtureBinding: {
      pathTemplate: request.urlPathTemplate,
      actualPath: request.urlPath,
      pathParameters: structuredClone(request.pathParameters || {}),
      verified: true,
    },
    correlationRequired: true,
    independentReadbackRequired: true,
    correlationId: request.correlationId,
    requestId: runtimeReadback.requestId,
    status: Number(runtimeReadback.status),
    safeResponse: structuredClone(runtimeReadback.safeResponse),
    authoritativeReadback: structuredClone(runtimeReadback),
  };
}

export function evaluateCompletionOracle({
  action,
  before = null,
  after = null,
  navigation = null,
  allowedStatuses = [200],
  networkResponses = [],
  persistedReadback = null,
  eventRecord = null,
  serverLog = null,
  semanticReadback = null,
}) {
  const beforeDigest = domSnapshotDigest(before);
  const afterDigest = domSnapshotDigest(after);
  const base = {
    pass: false,
    source: "",
    reason: "",
    correlationId: action?.correlationId || "",
    beforeDigest,
    afterDigest,
    networkResponses: Array.isArray(networkResponses) ? networkResponses : [],
    completionRequest: null,
    semanticReadback,
    expectedEndpoint: action?.expectedEndpoint || null,
    expectedNavigationBinding: action?.expectedNavigationBinding || null,
    completionMode: completionBindingMode(action).mode,
    completionPhase: action?.completionPhase || "legacy",
    actionId: action?.actionId || "",
    actionKind: action?.actionKind || action?.kind || "",
    controlSelector: action?.controlSelector ?? null,
  };
  if (!action?.executed) return { ...base, reason: "action-not-executed" };
  if (action.dispatch !== "playwright-native") return { ...base, reason: "untrusted-action-dispatch" };
  const actionBound = action.completionPhase === "primary-action";
  if (actionBound) {
    if (!action.actionId || !action.correlationId) return { ...base, reason: "primary-action-identity-missing" };
    if (!(action.controlSelector === null || (typeof action.controlSelector === "string" && action.controlSelector))) {
      return { ...base, reason: "primary-action-control-selector-invalid" };
    }
    if (action.expectedEndpoint && action.expectedEndpoint.correlationId !== action.correlationId) {
      return { ...base, reason: "action-request-correlation-mismatch" };
    }
  }
  if (action.semanticCompletionRequired && action.completionPhase !== "independent-readback") {
    const binding = completionBindingMode(action);
    if (binding.count === 0) return { ...base, reason: "completion-binding-missing" };
    if (binding.count !== 1) return { ...base, reason: "completion-binding-ambiguous" };
  }

  const actualKind = action.executedKind || action.kind;
  if (actualKind === "navigate" || action.kind === "navigate-negative") {
    if (!navigation || !allowedStatuses.includes(Number(navigation.status))) {
      return { ...base, reason: "navigation-status-mismatch" };
    }
    if (action.kind === "navigate-negative") {
      if (action.semanticCompletionRequired && action.expectedNavigationBinding) {
        const navigationTrustEvidence = buildNavigationTrustEvidence({
          navigation,
          expected: action.expectedNavigationBinding,
        });
        if (!navigationTrustEvidence.pass) {
          return { ...base, reason: navigationTrustEvidence.failureCode };
        }
        return {
          ...base,
          pass: true,
          source: "negative-route-status",
          reason: "",
          navigationTrustEvidence,
        };
      }
      const requestMatch = action.semanticCompletionRequired
        ? findCorrelatedEndpoint(base.networkResponses, action, semanticReadback)
        : { match: null, reason: "" };
      if (action.semanticCompletionRequired && !requestMatch.match) {
        return { ...base, reason: requestMatch.reason };
      }
      return {
        ...base,
        pass: true,
        source: "negative-route-status",
        reason: "",
        completionRequest: requestMatch.match,
        networkResponses: requestMatch.match ? [requestMatch.match] : base.networkResponses,
      };
    }
    if (!hasVisibleDom(after)) return { ...base, reason: "navigation-dom-missing" };
    if (action.semanticCompletionRequired) {
      const readbackReason = validateSemanticReadback(semanticReadback, action, actionBound);
      if (readbackReason) {
        return { ...base, reason: readbackReason };
      }
      if (action.expectedNavigationBinding) {
        const navigationTrustEvidence = buildNavigationTrustEvidence({
          navigation,
          expected: action.expectedNavigationBinding,
        });
        if (!navigationTrustEvidence.pass) {
          return { ...base, reason: navigationTrustEvidence.failureCode };
        }
        return allowedResult(base, action, "navigation-network-dom", { navigationTrustEvidence });
      }
      const requestMatch = findCorrelatedEndpoint(base.networkResponses, action, semanticReadback);
      if (!requestMatch.match) {
        return { ...base, reason: requestMatch.reason };
      }
      return allowedResult(base, action, "endpoint-dom", { completionRequest: requestMatch.match });
    }
    return { ...base, pass: true, source: "navigation-network-dom", reason: "" };
  }

  if (action.semanticCompletionRequired) {
    const readbackReason = validateSemanticReadback(semanticReadback, action, actionBound);
    if (actionBound && action.expectedNavigationBinding) {
      const navigationTrustEvidence = buildNavigationTrustEvidence({
        navigation,
        expected: action.expectedNavigationBinding,
      });
      if (!navigationTrustEvidence.pass) {
        return { ...base, reason: navigationTrustEvidence.failureCode };
      }
      const authoritativeContract =
        action.expectedNavigationBinding.authoritativeReadback;
      let authoritativeReadback = { pass: true, reason: "", evidence: null };
      if (authoritativeContract) {
        authoritativeReadback = catalogRuntimeAuthoritativeReadback(
          semanticReadback,
          authoritativeContract,
        );
        if (!authoritativeReadback.pass) {
          return { ...base, reason: authoritativeReadback.reason };
        }
      }
      if (!readbackReason) {
        const navigationResult = {
          navigationTrustEvidence,
          ...(authoritativeReadback.evidence
            ? { authoritativeReadbackEvidence: authoritativeReadback.evidence }
            : {}),
        };
        return allowedResult(base, action, "navigation-network-dom", navigationResult);
      }
      const alternative = actionBoundAlternative(base, action, persistedReadback, eventRecord, serverLog);
      return alternative || { ...base, reason: readbackReason };
    }
    if (actionBound && action.expectedLocalTransition) {
      const transitionReason = validateLocalTransition(before, after, action);
      if (transitionReason) return { ...base, reason: transitionReason };
      const localNetwork = validateLocalNetworkContract(base.networkResponses, action.expectedLocalTransition, action);
      if (localNetwork.reason) return { ...base, reason: localNetwork.reason };
      const localBase = localNetwork.matches.length > 0
        ? { ...base, networkResponses: localNetwork.matches }
        : base;
      if (!readbackReason) return allowedResult(localBase, action, "local-transition-readback");
      const alternative = actionBoundAlternative(localBase, action, persistedReadback, eventRecord, serverLog);
      return alternative || { ...base, reason: readbackReason };
    }
    if (actionBound && action.expectedEndpoint) {
      const requestMatch = findCorrelatedEndpoint(base.networkResponses, action, semanticReadback);
      if (!requestMatch.match) {
        return { ...base, reason: requestMatch.reason };
      }
      const requestBase = {
        ...base,
        completionRequest: requestMatch.match,
        networkResponses: [requestMatch.match],
      };
      if (!readbackReason) return allowedResult(requestBase, action, "endpoint-dom");
      const alternative = actionBoundAlternative(requestBase, action, persistedReadback, eventRecord, serverLog);
      return alternative || { ...base, reason: readbackReason };
    }
    if (readbackReason) {
      return { ...base, reason: readbackReason };
    }
    const requestMatch = findCorrelatedEndpoint(base.networkResponses, action, semanticReadback);
    if (requestMatch.match) {
      return allowedResult(base, action, "endpoint-dom", { completionRequest: requestMatch.match });
    }
    if (matchesPersistedReadback(persistedReadback, action)) {
      return allowedResult(base, action, "persisted-readback");
    }
    if (matchesEventRecord(eventRecord, action)) {
      return allowedResult(base, action, "event-record");
    }
    if (matchesServerLog(serverLog, action)) {
      return allowedResult(base, action, "server-log");
    }
    return { ...base, reason: "no-correlated-semantic-completion" };
  }
  if (!trustedUserActions.has(actualKind)) return { ...base, reason: "unsupported-completion-action" };
  if (beforeDigest && afterDigest && beforeDigest !== afterDigest) {
    return { ...base, pass: true, source: "dom-transition", reason: "" };
  }

  const correlationId = action.correlationId || "";
  const expectedNetworkUrlIncludes = Array.isArray(action.expectedNetworkUrlIncludes)
    ? action.expectedNetworkUrlIncludes.filter(Boolean)
    : [];
  const correlatedNetwork = base.networkResponses.filter(item =>
    correlationId &&
    item?.correlationId === correlationId &&
    Number(item.status) >= 200 &&
    Number(item.status) < 400 &&
    expectedNetworkUrlIncludes.some(pattern => String(item.url || "").includes(pattern)),
  );
  if (correlatedNetwork.length > 0 && hasVisibleDom(after)) {
    return { ...base, pass: true, source: "network-dom", reason: "", networkResponses: correlatedNetwork };
  }
  if (matchesCorrelation(persistedReadback, correlationId) &&
      persistedReadback.beforeDigest && persistedReadback.afterDigest &&
      persistedReadback.beforeDigest !== persistedReadback.afterDigest) {
    return { ...base, pass: true, source: "persisted-readback", reason: "" };
  }
  if (matchesCorrelation(eventRecord, correlationId) && eventRecord.observed === true) {
    return { ...base, pass: true, source: "event-record", reason: "" };
  }
  if (matchesCorrelation(serverLog, correlationId) && serverLog.matched === true) {
    return { ...base, pass: true, source: "server-log", reason: "" };
  }
  return { ...base, reason: "no-correlated-completion" };
}

function actionBoundAlternative(base, action, persistedReadback, eventRecord, serverLog) {
  if (matchesPersistedReadback(persistedReadback, action)) {
    return allowedResult(base, action, "persisted-readback");
  }
  if (matchesEventRecord(eventRecord, action)) return allowedResult(base, action, "event-record");
  if (matchesServerLog(serverLog, action)) return allowedResult(base, action, "server-log");
  return null;
}

function expandEndpointTemplate(template, parameters) {
  return String(template).replace(/\{([^}]+)\}/g, (_match, key) => {
    requireEndpointCondition(Object.hasOwn(parameters, key),
      "endpoint-action-fixture-parameter-missing");
    return encodeURIComponent(String(parameters[key]));
  });
}

function requireEndpointCondition(condition, reason) {
  if (!condition) throw new Error(reason);
}

function allowedResult(base, action, source, additions = {}) {
  const allowed = Array.isArray(action.allowedCompletionSources) ? action.allowedCompletionSources : [];
  if (allowed.length > 0 && !allowed.includes(source)) {
    return { ...base, reason: "completion-source-not-allowed" };
  }
  const completionRequest = additions.completionRequest || base.completionRequest || null;
  return {
    ...base,
    ...additions,
    pass: true,
    source,
    reason: "",
    completionRequest,
    networkResponses: completionRequest ? [completionRequest] : base.networkResponses,
  };
}

export function validateSemanticReadback(value, action, actionBound) {
  if (!actionBound) {
    if (value?.schema !== "media-server.v390-ui-semantic-readback.v1" ||
        !action.expectedReadbackIdentity || value.identity !== action.expectedReadbackIdentity ||
        value.correlationId !== action.correlationId || value.expected === undefined ||
        stableStringify(value.expected) !== stableStringify(value.observed)) {
      return "semantic-readback-mismatch";
    }
    return "";
  }
  if (value?.schema !== "media-server.v390-ui-semantic-readback.v2" ||
      !action.expectedReadbackIdentity || value.identity !== action.expectedReadbackIdentity ||
      value.correlationId !== action.correlationId ||
      value.expectedBehaviorSha256 !== action.expectedBehaviorSha256 ||
      !/^[a-f0-9]{64}$/.test(String(value.expectedBehaviorSha256 || "")) ||
      value.expected !== undefined || value.observed !== undefined ||
      value.observation === undefined ||
      value.observationSha256 !== domSnapshotDigest(value.observation)) {
    return "semantic-readback-mismatch";
  }
  if (!["browser-dom", "readback-request", "event-record", "server-log"].includes(value.observationSource)) {
    return "untrusted-readback-observation-source";
  }
  if (value.actionId !== action.actionId) return "readback-action-id-mismatch";
  const mutation=value.observation?.runtimeMutationReadback || value.observation?.actual?.runtimeMutationReadback;
  const owner=String(action.actionId).split(":")[0];
  if (mutation && /^EVT-(021|037|061|068)$/.test(owner) &&
      (!validReviewChain(owner,mutation.reviewChain) || mutation.fixtureId!==mutation.reviewChain.eventId ||
       mutation.reviewChain.correlationId!==action.correlationId)) return "review-chain-owner-mismatch";
  if (value.observationSource === "browser-dom") {
    if (value.selector !== action.controlSelector) return "readback-control-selector-mismatch";
    const executedSelector = action.executedControlSelector || action.controlSelector;
    const snapshots = [value.observation?.before, value.observation?.after].filter(Boolean);
    if (executedSelector !== null && snapshots.some(snapshot => snapshot.selector !== executedSelector)) {
      return "readback-control-selector-mismatch";
    }
  }
  if (evaluateSemanticExpectation(action.expectedReadbackExpectation, value.observation) !== true) {
    return "semantic-readback-observation-mismatch";
  }
  return "";
}

// 원래 송수신 객체에서 지정 필드만 읽는다. 메모·별칭·사용자·주소 원문은 trace에 넣지 않는다.
export const incidentStates = Object.freeze(["new","review-needed","acknowledged","in-progress","closed","false-positive"]);
const reviewKeys = ["reviewStatus","classification","incidentId","incidentStatus","actionTarget","note",
  "correctedFeatureLabel","featureAliases","reanalysisRequested","reanalysisReason"];
// 검토 파일은 같은 사건의 갱신을 줄 단위로 추가한다. 이전 행을 덮어쓰거나 재사용할 수 없다.
export function appendedReview(before,after,eventId) {
  if(!Buffer.isBuffer(before) || !Buffer.isBuffer(after) ||
      (before.length && before.at(-1)!==10) || !after.subarray(0,before.length).equals(before))
    throw new Error("event review history changed");
  const tail=after.subarray(before.length);
  if(tail.length<3 || tail.indexOf(10)!==tail.length-1)throw new Error("expected a single appended review");
  const row=JSON.parse(tail.toString("utf8"));
  if(row?.eventId!==eventId || !eventId || row.present!==true ||
      !Number.isSafeInteger(row.updatedAtMs) || row.updatedAtMs<=0)throw new Error("appended review owner differs");
  return row;
}

export function reviewFields(value) {
  const result = {};
  for (const key of reviewKeys) if (Object.hasOwn(value,key)) {
    result[key] = crypto.createHash("sha256").update(JSON.stringify(value[key])).digest("hex");
  }
  return result;
}

// 전체 프로파일(모델·경로 포함)을 남기지 않고, 실제로 편집한 필드만 비교한다.
export function profileSelection(id,row) {
  const result={id:String(row.id??row.profileId??"")};
  const keys={"RULE-026":["detector"],"RULE-027":["detector"],"RULE-028":["fps"],"RULE-029":["maxQueue"],
    "RULE-030":["confidence"],"RULE-031":["nms"],"RULE-032":["inputWidth","inputHeight"],"RULE-033":["trackingClasses"]};
  for(const key of keys[id]) {
    result[key]=key==="confidence" ? row.confidence??row.minConfidence : row[key];
    if(result[key]==null)throw new Error(id+" missing profile selection");
  }
  return result;
}
export function validReviewChain(id, chain) {
  const status = {"EVT-037":"in-progress","EVT-068":"closed"}[id];
  const required = ["reviewStatus", ...(status ? ["incidentStatus","incidentId","actionTarget","note"]
    : id==="EVT-061" ? ["correctedFeatureLabel","featureAliases","reanalysisRequested","reanalysisReason"] : ["note"])];
  const digest = x => typeof x==="string" && /^[a-f0-9]{64}$/.test(x);
  const expected = chain?.expected;
  return !!(chain && chain.caseId===id && chain.eventId===id.toLowerCase()+"-review4-fixture" &&
    /^EVT-(021|037|061|068)$/.test(id) && chain.role==="operator" && chain.requestId && chain.correlationId &&
    chain.caseRequestIdentity?.startsWith(id+":request-") && chain.actionInvocationId && chain.status===200 &&
    chain.method==="PUT" && chain.path==="/ops/api/events/reviews/"+chain.eventId &&
    expected?.reviewStatus===reviewFields({reviewStatus:"reviewing"}).reviewStatus &&
    (!status || (chain.beforeStatus!==status && incidentStates.includes(chain.beforeStatus) &&
      expected.incidentStatus===reviewFields({incidentStatus:status}).incidentStatus)) &&
    // 요청에 함께 실린 기존 분류·메모·교정 상태도 응답, 독립 재조회, 파일, 감사에서 보존되어야 한다.
    reviewKeys.every(key=>digest(chain.request?.[key]) &&
      ["response","storage","file","audit"].every(stage=>chain[stage]?.[key]===chain.request[key])) &&
    required.every(key=>digest(expected[key]) &&
      ["selected","submitted","request","response","storage","file","audit"].every(stage=>chain[stage]?.[key]===expected[key])) &&
    chain.auditAction===(id==="EVT-061"?"operator-feature-correction-update":
      id==="EVT-068"?"operator-resolution-flow-update":status?"incident-action-update":"event-review-update") &&
    digest(chain.auditIdSha256) && digest(chain.eventBefore) && chain.eventBefore===chain.eventAfter &&
    (id!=="EVT-068" || (chain.resolution==="resolved" && chain.close===false && chain.reopen===true)));
}

export function validatesPersistedMutationReadback(readback) {
  if (readback?.schema === "media-server.v390-ui-runtime-mutation-readback.v1") {
    const event = /^evt-(021|037|061|068)-review4-fixture$/.exec(readback.fixtureId || "");
    if (event || readback.reviewChain || readback.mode==="event-review-joined-record" ||
        readback.endpoint?.startsWith("/ops/api/events/reviews/")) {
      if (!event || readback.method!=="PUT" || readback.mode!=="event-review-joined-record" ||
          !validReviewChain("EVT-"+event[1], readback.reviewChain) || readback.endpoint!==readback.reviewChain.path) return false;
    }
    const deleteReadback = readback.method === "DELETE";
    return readback.persistedMutationObserved === true &&
      readback.changed === true &&
      /^[a-f0-9]{64}$/.test(String(readback.beforeSha256 || "")) &&
      /^[a-f0-9]{64}$/.test(String(readback.observedSha256 || "")) &&
      readback.beforeSha256 !== readback.observedSha256 &&
      (deleteReadback ? readback.observedPresent === false : readback.observedPresent === true);
  }
  if (readback?.schema === "media-server.v390-ui-alert-delivery-dry-run-readback.v1") {
    return typeof readback.fixtureId === "string" && readback.fixtureId.length > 0 &&
      readback.persistedMutationObserved === true &&
      readback.responseBound === true &&
      readback.attemptBound === true &&
      readback.auditBound === true &&
      readback.domBound === true &&
      [
        readback.eventIdSha256,
        readback.responseSha256,
        readback.attemptSha256,
        readback.auditSha256,
        readback.domSha256,
      ].every(value => /^[a-f0-9]{64}$/.test(String(value || "")));
  }
  return false;
}

export function evaluateSemanticExpectation(expected, observation) {
  if (!expected || typeof expected !== "object" || !observation || typeof observation !== "object") return false;
  const before = observation.before || null;
  const after = observation.after || observation.actual || null;
  if (expected.changedProperty) {
    return expected.changed === true && before && after &&
      stableStringify(before[expected.changedProperty]) !== stableStringify(after[expected.changedProperty]);
  }
  if (expected.property) {
    return after && stableStringify(after[expected.property]) === stableStringify(expected.value);
  }
  if (expected.hrefKind) {
    return after?.tag === expected.tag && expected.hrefKind === "same-origin-path" &&
      String(after?.href || "").startsWith("/");
  }
  if (expected.minimumNonEmptyOptions !== undefined) {
    return after?.tag === expected.tag &&
      Number(after?.nonEmptyOptionCount ?? after?.optionValues?.filter(Boolean)?.length ?? 0) >=
        Number(expected.minimumNonEmptyOptions);
  }
  if (Array.isArray(expected.textIncludesAll) && expected.textIncludesAll.length > 0) {
    let required = expected.textIncludesAll;
    if (expected.englishTextIncludesAll) {
      if (!["ko", "en"].includes(after?.lang) || !Array.isArray(expected.englishTextIncludesAll) ||
          expected.englishTextIncludesAll.length !== required.length) return false;
      if (after.lang === "en") required = expected.englishTextIncludesAll;
    }
    return required.every(value => String(after?.text || "").includes(String(value)));
  }
  if (Array.isArray(expected.postconditions) && expected.postconditions.length > 0) {
    const beforeSnapshots = observation.beforeSnapshots || {};
    const snapshots = observation.snapshots || {};
    const afterMatches = expected.postconditions.every(condition =>
      matchesPostcondition(snapshots[condition.selector], condition));
    const transitioned = expected.postconditions.some(condition =>
      !matchesPostcondition(beforeSnapshots[condition.selector], condition) &&
      matchesPostcondition(snapshots[condition.selector], condition));
    const observationMode = expected.postconditionObservationMode || "transition-required";
    if (!["transition-required", "after-action-exact"].includes(observationMode)) return false;
    if (!afterMatches || (observationMode === "transition-required" && !transitioned)) return false;
    if (expected.independentRejectedReadbackRequired !== true) return true;
  }
  if (expected.independentRejectedReadbackRequired === true) {
    const readback = observation.rejectedActionReadback;
    const expectedErrors = Array.isArray(expected.independentProductErrors)
      ? expected.independentProductErrors
      : [];
    return readback?.schema === "media-server.v390-ui-rejected-action-readback.v1" &&
      readback.runtimeProductResponseObserved === true &&
      readback.registryUnchanged === true &&
      expectedErrors.length > 0 &&
      Array.isArray(readback.productErrors) &&
      stableStringify(readback.productErrors) === stableStringify(expectedErrors);
  }
  if (expected.persistedMutationObserved !== undefined) {
    const readback = observation.runtimeMutationReadback || observation.actual?.runtimeMutationReadback;
    return expected.persistedMutationObserved === true &&
      validatesPersistedMutationReadback(readback);
  }
  if (expected.navigationStatus !== undefined) {
    const observedStatus = observation.navigation?.status ??
      observation.actual?.navigation?.status ??
      observation.actual?.navigationStatus;
    return Number(observedStatus) === Number(expected.navigationStatus);
  }
  const actual = after || observation.actual || observation;
  return Object.entries(expected).every(([key, value]) =>
    stableStringify(actual?.[key]) === stableStringify(value));
}

function validateLocalTransition(before, after, action) {
  const expected = action.expectedLocalTransition;
  if (!expected || expected.selector !== action.controlSelector ||
      (!expected.property && !(Array.isArray(expected.postconditions) && expected.postconditions.length > 0))) {
    return "local-transition-contract-invalid";
  }
  if (before?.selector !== action.controlSelector || after?.selector !== action.controlSelector) {
    return "local-transition-selector-mismatch";
  }
  if (expected.property && stableStringify(before?.[expected.property]) === stableStringify(after?.[expected.property])) {
    return "local-transition-not-observed";
  }
  return "";
}

// 클릭 이전의 동일 케이스 응답만 별도로 결속한다. 클릭이 만든 요청으로 재분류하지 않는다.
export function prerequisiteResponses(entries, requirements, caseId) {
  return requirements.flatMap(request => {
    const matches = entries.filter(entry => ["request-start", "response"].includes(entry.phase) &&
      entry.method === request.method && requestPathname(entry.url) === request.urlPath);
    const [start, response] = matches;
    if (matches.length !== 2 || start.phase !== "request-start" || response.phase !== "response" ||
        !Number.isSafeInteger(start.caseRequestSequence) || start.caseRequestSequence < 1 ||
        start.caseRequestIdentity !== `${caseId}:request-${start.caseRequestSequence}` ||
        start.caseRequestIdentity !== response.caseRequestIdentity ||
        start.caseRequestSequence !== response.caseRequestSequence ||
        !request.allowedStatuses.includes(response.status) || start.sameOrigin !== true ||
        response.sameOrigin !== true || response.responseRequestObjectObserved !== true ||
        response.requestIdentitySource !== "playwright-response-request") {
      throw new Error("local prerequisite response missing or ambiguous");
    }
    const project = entry => ({ phase: entry.phase, method: entry.method, url: request.urlPath,
      sameOrigin: entry.sameOrigin, caseRequestIdentity: entry.caseRequestIdentity,
      caseRequestSequence: entry.caseRequestSequence });
    return [project(start), { ...project(response), status: response.status,
      responseRequestObjectObserved: response.responseRequestObjectObserved,
      requestIdentitySource: response.requestIdentitySource }];
  });
}

function validateLocalNetworkContract(entries, expected, action) {
  if (expected.prerequisiteRequests) {
    try {
      prerequisiteResponses(action.prerequisiteResponses || [], expected.prerequisiteRequests, action.actionId.split(":")[0]);
    } catch {
      return { matches: [], reason: "local-prerequisite-response-invalid" };
    }
  }
  const values = Array.isArray(entries) ? entries : [];
  for (const forbidden of expected.forbiddenRequests || []) {
    const found = values.some(entry => {
      if (entry?.phase !== "request-start") return false;
      const pathname = requestPathname(entry?.url);
      return (forbidden.methods || []).includes(String(entry?.method || "").toUpperCase()) &&
        pathname.startsWith(forbidden.pathPrefix);
    });
    if (found) return { matches: [], reason: "forbidden-action-request-observed" };
  }
  const matches = [];
  let previousIndex = -1;
  for (const request of expected.requiredRequests || []) {
    const candidates = values
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry, index }) => index > previousIndex &&
        entry?.correlationSource === "request-header" &&
        entry?.correlationId === action.correlationId &&
        typeof entry?.requestId === "string" && entry.requestId &&
        String(entry.method || "").toUpperCase() === request.method &&
        requestPathname(entry.url) === request.urlPath &&
        request.allowedStatuses.includes(Number(entry.status)));
    if (candidates.length !== 1) {
      return { matches: [], reason: candidates.length === 0 ? "required-action-request-missing" : "ambiguous-exact-request" };
    }
    previousIndex = candidates[0].index;
    matches.push(structuredClone(candidates[0].entry));
  }
  return { matches, reason: "" };
}

function matchesPostcondition(snapshot, condition) {
  if (!snapshot || snapshot.selector !== condition.selector) return false;
  const actual = snapshot[condition.property];
  if (condition.operator === "equals") return stableStringify(actual) === stableStringify(condition.value);
  if (condition.operator === "includes") return String(actual || "").includes(String(condition.value));
  if (condition.operator === "startsWith") return String(actual || "").startsWith(String(condition.value));
  if (condition.operator === "in") return Array.isArray(condition.values) && condition.values.includes(actual);
  return false;
}

function requestPathname(rawUrl) {
  try {
    return new URL(String(rawUrl || ""), "http://localhost").pathname;
  } catch {
    return "";
  }
}

function completionBindingMode(action) {
  const modes = [
    ["requestBinding", Boolean(action?.expectedEndpoint)],
    ["localTransitionBinding", Boolean(action?.expectedLocalTransition)],
    ["navigationBinding", Boolean(action?.expectedNavigationBinding)],
  ].filter(([, present]) => present);
  return {
    count: modes.length,
    mode: modes.length === 1 ? modes[0][0] : "",
  };
}

function requestTarget(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ""), "http://localhost");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return "";
  }
}

function findCorrelatedEndpoint(entries, action, semanticReadback = null) {
  const expected = action.expectedEndpoint;
  if (!expected || !Array.isArray(entries)) return { match: null, reason: "request-correlation-missing" };
  const documentForm = findDocumentFormSubmission(entries, action);
  if (documentForm.present) {
    return documentForm.match
      ? { match: documentForm.match, reason: "" }
      : { match: null, reason: documentForm.reason };
  }
  const catalog = catalogRuntimeCompletionRequest(semanticReadback, action);
  if (catalog.present) {
    return catalog.match
      ? { match: catalog.match, reason: "" }
      : { match: null, reason: catalog.reason };
  }
  const matches = entries.filter(item =>
    item?.correlationSource === "request-header" &&
    item?.correlationId === expected.correlationId &&
    typeof item?.requestId === "string" && item.requestId &&
    String(item.method || "").toUpperCase() === String(expected.method || "GET").toUpperCase() &&
    Number(item.status) >= 200 && Number(item.status) < 600 &&
    (expected.allowedStatuses || [200]).includes(Number(item.status)) &&
    endpointUrlMatches(item.url, expected),
  );
  if (matches.length === 0) return { match: null, reason: "request-correlation-missing" };
  if (matches.length !== 1) return { match: null, reason: "ambiguous-exact-request" };
  return { match: structuredClone(matches[0]), reason: "" };
}

function findDocumentFormSubmission(entries, action) {
  const expected = action.expectedEndpoint;
  const binding = action?.formResponseIdentity;
  if (!binding || binding.schema !== "media-server.v390-ui-document-form-submit-binding.v1") {
    return { present: false, match: null, reason: "" };
  }
  if (
      binding.requestKind !== "document-navigation" ||
      binding.resourceType !== "document" ||
      binding.sameOrigin !== true ||
      binding.correlationObserved !== false ||
      binding.responseRequestObjectObserved !== true ||
      binding.requestAttemptCount !== 1 ||
      binding.responseCandidateCount !== 1 ||
      binding.reissueCount !== 0 ||
      typeof binding.requestId !== "string" || !binding.requestId ||
      typeof binding.caseRequestIdentity !== "string" || !binding.caseRequestIdentity ||
      !Number.isInteger(binding.caseRequestSequence) || binding.caseRequestSequence < 1 ||
      binding.initiatorActionId !== action.actionId ||
      binding.requestOwnershipKind !== "primary-action" ||
      String(binding.method || "").toUpperCase() !== String(expected?.method || "").toUpperCase() ||
      requestTarget(binding.path) !== requestTarget(expected?.urlPath) ||
      !(expected?.allowedStatuses || []).includes(Number(binding.status))) {
    return { present: true, match: null, reason: "document-form-binding-invalid" };
  }
  const requestEntries = entries.filter(entry =>
    entry?.phase === "request-start" &&
    entry.requestId === binding.requestId &&
    entry.caseRequestIdentity === binding.caseRequestIdentity &&
    entry.caseRequestSequence === binding.caseRequestSequence &&
    entry.requestKind === "document-navigation" &&
    entry.resourceType === "document" &&
    entry.sameOrigin === true &&
    entry.initiatorActionId === action.actionId &&
    entry.requestOwnershipKind === "primary-action" &&
    entry.correlationId === "" &&
    String(entry.method || "").toUpperCase() === String(expected.method || "").toUpperCase() &&
    requestTarget(entry.url) === requestTarget(expected.urlPath),
  );
  const responseEntries = entries.filter(entry =>
    entry?.phase === "response" &&
    entry.requestId === binding.requestId &&
    entry.caseRequestIdentity === binding.caseRequestIdentity &&
    entry.caseRequestSequence === binding.caseRequestSequence &&
    entry.requestKind === "document-navigation" &&
    entry.resourceType === "document" &&
    entry.sameOrigin === true &&
    entry.initiatorActionId === action.actionId &&
    entry.requestOwnershipKind === "primary-action" &&
    entry.correlationId === "" &&
    entry.responseRequestObjectObserved === true &&
    String(entry.method || "").toUpperCase() === String(expected.method || "").toUpperCase() &&
    requestTarget(entry.url) === requestTarget(expected.urlPath) &&
    Number(entry.status) === Number(binding.status),
  );
  if (requestEntries.length !== 1 || responseEntries.length !== 1) {
    return { present: true, match: null, reason: "document-form-request-response-mismatch" };
  }
  return {
    present: true,
    match: {
      ...structuredClone(responseEntries[0]),
      correlationId: action.correlationId,
      correlationSource: "document-form-request-response-identity",
      documentFormResponseIdentity: structuredClone(binding),
    },
    reason: "",
  };
}

function catalogRuntimeAuthoritativeReadback(semanticReadback, expected) {
  if (!expected || expected.source !== "catalog-runtime-fresh-browser-fetch") {
    return { pass: false, reason: "catalog-authoritative-readback-contract-missing", evidence: null };
  }
  const exactRuntimeOracle = semanticReadback?.observation?.actual?.exactRuntimeOracle;
  if (exactRuntimeOracle?.schema !== "media-server.v390-ui-exact-runtime-observation.v1" ||
      !Array.isArray(exactRuntimeOracle.responses)) {
    return { pass: false, reason: "catalog-authoritative-readback-missing", evidence: null };
  }
  if (exactRuntimeOracle.responses.length !== 1) {
    return {
      pass: false,
      reason: exactRuntimeOracle.responses.length === 0
        ? "catalog-authoritative-readback-request-missing"
        : "catalog-authoritative-readback-request-duplicate",
      evidence: null,
    };
  }
  const matches = exactRuntimeOracle.responses.filter(response =>
    String(response?.method || "").toUpperCase() === String(expected.method || "").toUpperCase() &&
    requestTarget(response?.urlPath) === requestTarget(expected.urlPath) &&
    (expected.allowedStatuses || [200]).includes(Number(response?.status)));
  if (matches.length !== 1) {
    return {
      pass: false,
      reason: matches.length === 0
        ? "catalog-authoritative-readback-request-missing"
        : "catalog-authoritative-readback-request-duplicate",
      evidence: null,
    };
  }
  const evidence = matches[0].requestCorrelationEvidence;
  const expectedDigest = crypto.createHash("sha256")
    .update(String(expected.correlationId || ""))
    .digest("hex");
  if (evidence?.schema !== "media-server.v390-ui-request-correlation-evidence.v1" ||
      evidence.pass !== true ||
      evidence.requestKind !== "application-fetch" ||
      evidence.expectedActionId !== expected.actionId ||
      evidence.expectedMethod !== String(expected.method || "").toUpperCase() ||
      requestTarget(evidence.expectedPath) !== requestTarget(expected.urlPath) ||
      evidence.correlationDigest !== expectedDigest ||
      evidence.requestAttemptCount !== 1 ||
      evidence.requestReissued !== false ||
      evidence.requestCandidateCount !== 1 ||
      evidence.matchedRequestCount !== 1 ||
      evidence.responseCandidateCount !== 1 ||
      evidence.matchedResponseCount !== 1) {
    return { pass: false, reason: "catalog-authoritative-correlation-invalid", evidence: evidence || null };
  }
  return { pass: true, reason: "", evidence: structuredClone(evidence) };
}

function catalogRuntimeCompletionRequest(semanticReadback, action) {
  const exactRuntimeOracle = semanticReadback?.observation?.actual?.exactRuntimeOracle;
  if (exactRuntimeOracle === undefined) return { present: false, match: null, reason: "" };
  if (exactRuntimeOracle?.schema !== "media-server.v390-ui-exact-runtime-observation.v1" ||
      exactRuntimeOracle.caseId !== String(action.actionId || "").split(":")[0] ||
      !Array.isArray(exactRuntimeOracle.responses) ||
      !Array.isArray(exactRuntimeOracle.dom) ||
      typeof exactRuntimeOracle.requestedRoute !== "string" ||
      typeof exactRuntimeOracle.observedRoute !== "string") {
    return { present: true, match: null, reason: "catalog-runtime-readback-invalid" };
  }
  const expected = action.expectedEndpoint;
  const allowedStatuses = Array.isArray(expected?.allowedStatuses) ? expected.allowedStatuses : [200];
  const responses = exactRuntimeOracle.responses;
  if (responses.length === 0) {
    return { present: true, match: null, reason: "catalog-runtime-response-invalid:empty" };
  }
  const invalidResponse = responses.map((response, index) => {
    const defects = [];
    if (!response || typeof response !== "object") defects.push("shape");
    if (![
      "fresh-browser-fetch",
      "correlated-browser-network",
      "case-owned-refresh-render-response",
    ].includes(response?.source)) defects.push("source");
    if (!/^[a-f0-9]{64}$/.test(String(response?.bodyDigest || ""))) defects.push("bodyDigest");
    if (typeof response?.method !== "string" || !response.method) defects.push("method");
    if (typeof response?.urlPath !== "string" || !response.urlPath) defects.push("urlPath");
    if (!Number.isInteger(Number(response?.status))) defects.push("status");
    return defects.length > 0 ? { index, defects } : null;
  }).find(Boolean);
  if (invalidResponse) {
    return {
      present: true,
      match: null,
      reason: `catalog-runtime-response-invalid:${invalidResponse.index}:${invalidResponse.defects.join("+")}`,
    };
  }
  const exactResponses = responses.filter(response =>
    String(response.method).toUpperCase() === String(expected.method || "GET").toUpperCase() &&
    requestTarget(response.urlPath) === requestTarget(expected.urlPath) &&
    allowedStatuses.includes(Number(response.status)));
  if (exactResponses.length > 1) {
    return { present: true, match: null, reason: "ambiguous-exact-request" };
  }
  const expectedCorrelationDigest = crypto.createHash("sha256")
    .update(String(action.correlationId || ""))
    .digest("hex");
  const correlatedResponses = exactResponses.length === 0
    ? responses.filter(response => {
      const evidence = response?.requestCorrelationEvidence;
      const correlationDigests = [
        evidence?.correlationDigest,
        evidence?.expectedCorrelationDigest,
        evidence?.initiatingRequestCorrelationDigest,
        evidence?.responseRequestCorrelationDigest,
        evidence?.initiatingRequestCorrelationRouteDigest,
        evidence?.responseRequestCorrelationRouteDigest,
      ];
      return String(response.method).toUpperCase() === String(expected.method || "GET").toUpperCase() &&
        requestPathname(response.urlPath) === requestPathname(expected.urlPath) &&
        requestTarget(response.urlPath) !== requestTarget(expected.urlPath) &&
        allowedStatuses.includes(Number(response.status)) &&
        evidence?.schema === "media-server.v390-ui-request-correlation-evidence.v1" &&
        evidence.pass === true &&
        evidence.requestKind === "application-fetch" &&
        evidence.expectedCaseId === String(action.actionId || "").split(":")[0] &&
        evidence.expectedActionId === action.actionId &&
        evidence.expectedMethod === String(expected.method || "GET").toUpperCase() &&
        requestTarget(evidence.expectedPath) === requestTarget(response.urlPath) &&
        evidence.observedMethod === String(response.method).toUpperCase() &&
        requestTarget(evidence.observedPath) === requestTarget(response.urlPath) &&
        evidence.responseRequestObjectObserved === true &&
        evidence.responseRequestMethod === String(response.method).toUpperCase() &&
        requestTarget(evidence.responseRequestPath) === requestTarget(response.urlPath) &&
        Number(evidence.responseStatus) === Number(response.status) &&
        typeof evidence.caseRequestIdentity === "string" && evidence.caseRequestIdentity.length > 0 &&
        evidence.caseRequestIdentity === evidence.responseRequestIdentity &&
        evidence.requestIdentityMatched === true &&
        correlationDigests.every(digest => digest === expectedCorrelationDigest) &&
        evidence.requestCandidateCount === 1 &&
        evidence.matchedRequestCount === 1 &&
        evidence.responseCandidateCount === 1 &&
        evidence.matchedResponseCount === 1 &&
        evidence.requestAttemptCount === 1 &&
        evidence.requestReissued === false;
    })
    : [];
  if (correlatedResponses.length > 1) {
    return { present: true, match: null, reason: "ambiguous-correlated-request" };
  }
  const routeBound = String(expected.method || "GET").toUpperCase() === "GET" &&
    !/^\/(?:ops|client)\/api(?:\/|$)/.test(expected.urlPath) &&
    requestPathname(exactRuntimeOracle.requestedRoute) === expected.urlPath &&
    requestPathname(exactRuntimeOracle.observedRoute).startsWith("/");
  if (exactResponses.length === 0 && correlatedResponses.length === 0 && !routeBound) {
    return { present: true, match: null, reason: "request-correlation-missing" };
  }
  const exactResponse = exactResponses[0] || correlatedResponses[0] || null;
  const attestation = {
    schema: exactRuntimeOracle.schema,
    caseId: exactRuntimeOracle.caseId,
    requestedRoute: exactRuntimeOracle.requestedRoute,
    observedRoute: exactRuntimeOracle.observedRoute,
    responses,
    dom: exactRuntimeOracle.dom,
  };
  const attestationSha256 = crypto.createHash("sha256")
    .update(stableStringify(attestation))
    .digest("hex");
  return {
    present: true,
    reason: "",
    match: {
      phase: "response",
      requestId: `catalog-runtime-${attestationSha256.slice(0, 24)}`,
      correlationId: action.correlationId,
      correlationSource: "semantic-readback-catalog-runtime",
      method: String(expected.method || "GET").toUpperCase(),
      status: Number(exactResponse?.status ?? responses[0].status),
      url: expected.urlPath,
      source: exactResponse?.source || responses[0].source,
      bodyDigest: exactResponse?.bodyDigest || attestationSha256,
      catalogRuntimeAttestationSha256: attestationSha256,
      catalogRuntimeResponseCount: responses.length,
      actualBrowserRequestObserved: true,
    },
  };
}

function endpointUrlMatches(rawUrl, expected) {
  if (expected.urlPath) {
    try {
      const pathname = new URL(String(rawUrl), "http://localhost").pathname;
      return !String(expected.urlPath).includes("{") && pathname === expected.urlPath;
    } catch {
      return false;
    }
  }
  return String(rawUrl || "").includes(String(expected.urlIncludes || ""));
}

function matchesPersistedReadback(value, action) {
  return Boolean(
    value?.schema === "media-server.v390-ui-persisted-readback.v1" &&
    value.correlationSource === "readback-request" &&
    value.correlationId === action.correlationId &&
    value.identity === action.expectedReadbackIdentity &&
    value.actionId === action.actionId &&
    value.expectedBehaviorSha256 === action.expectedBehaviorSha256 &&
    typeof value.readbackRequestId === "string" && value.readbackRequestId &&
    value.beforeDigest && value.afterDigest && value.beforeDigest !== value.afterDigest,
  );
}

function matchesEventRecord(value, action) {
  return Boolean(
    value?.schema === "media-server.v390-ui-event-record-completion.v1" &&
    value.correlationSource === "event-record-field" &&
    value.correlationId === action.correlationId &&
    value.identity === action.expectedReadbackIdentity &&
    value.actionId === action.actionId &&
    value.expectedBehaviorSha256 === action.expectedBehaviorSha256 &&
    value.observed === true &&
    typeof value.eventId === "string" && value.eventId &&
    /^[a-f0-9]{64}$/.test(String(value.recordSha256 || "")),
  );
}

function matchesServerLog(value, action) {
  return Boolean(
    value?.schema === "media-server.v390-ui-server-log-completion.v1" &&
    value.correlationSource === "server-log-field" &&
    value.correlationId === action.correlationId &&
    value.identity === action.expectedReadbackIdentity &&
    value.actionId === action.actionId &&
    value.expectedBehaviorSha256 === action.expectedBehaviorSha256 &&
    value.matched === true &&
    Number.isInteger(value.byteStart) && Number.isInteger(value.byteEnd) && value.byteEnd > value.byteStart &&
    /^[a-f0-9]{64}$/.test(String(value.lineSha256 || "")),
  );
}

function hasVisibleDom(value) {
  if (Array.isArray(value)) return value.some(item => item?.exists === true && item?.visible === true);
  return value?.exists === true && value?.visible === true;
}

function matchesCorrelation(value, correlationId) {
  return Boolean(correlationId && value?.correlationId === correlationId);
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableStringify(value[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}
