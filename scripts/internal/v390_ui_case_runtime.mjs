import { dashboardTarget } from "../../test/vms/dashboard_navigation.mjs";
import { expectedLiveDigestRow, liveDigestLabel, readLiveDigestDisplay } from "./v460_client_live_digest_oracle.mjs";
// 파일 용도: exact 424 각 case의 fresh role session, runtime secret, persisted fixture snapshot/복구를 소유한다.

import { gateCells,operationDetails,decisionCases,decisionCells,decisionEvidence,operationRows,operationPanel,panelCell,providerRoute, scopeScreens, sourceDisplay, pendingEventCases, stageUnpublishedMedia, resolutionScreens, ruleViewBinding, assertRegisteredRuleFields, registeredExactCase, fixtureViewerScopes, expectedChannelInput, mutationFields, mutationSourceWitness, mutationTextDigest, ruleControls, ruleControlFixture, ruleReferenceWarning, numericRuleFields, checkControlObservation, ruleSavedDisplayPlan, verifyRuleSavedDisplay, deliveryFixtureAttempt, integrationMutationSurface, verifyIntegrationMutationSurface, uiWindows, publicFields } from "./feature_observations.mjs";
import { inspectEvidenceBundle, restrictedSnapshot } from "./managed_api_observations.mjs";
import crypto from "node:crypto";
import { appendedReview, domSnapshotDigest, profileSelection, reviewFields, validReviewChain } from "./v390_ui_completion_oracle_lib.mjs";
import { execFile, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { sdkChildCommand, sdkChildEnvironment } from "./official_sdk_child.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  assertSecretValuesAbsentFromTree,
  removeSecretBearingArtifacts,
} from "./v390_acceptance_ui_environment.mjs";
import { exactRuntimeOracleFor } from "./v390_ui_exact_oracle_catalog.mjs";
import {
  eventExactRuntimeBindingRequirements,
  eventExactValuesAtPath,
  validateFixtureSafeIncidentDigestReadback,
  materializeEventExactTemplate,
  validateIncidentMemorySearchResponseProjection,
} from "./v390_ui_exact_event_oracle_evaluator.mjs";
import { ruleRelationshipFixtureIdentity } from "./v390_ui_native_exact_cases_lib.mjs";
import { evaluateRegisteredBrowserCallback } from "./v390_ui_browser_callback_boundary.mjs";

const descriptorSchema = "media-server.v390-ui-runtime-descriptor.v1";
const roleMapSchema = "media-server.v390-ui-role-state-map.v1";
const evt004DashboardLogLimit = 80;
const evt004RendererLogWindow = 3;
const evt004OwnedNoiseCount = evt004DashboardLogLimit + 16;
const evt004OwnedNoisePrefix = "[review4-noise] EVT-004-OWNED-";

export const formReadbackProfiles = Object.freeze({
  "UI-008": profile("369115bd854774b2872b93c2c631149ca84758a1b153e4301716a85c6533d969", ["responsePending", "storePending", "listPending", "noUserOrInvite", "pendingLoginDenied", "uiPending"], readbackNavigation("/client/request-access")),
  "UI-002": profile("f44961be73ee6e07c913f79ddcf045a5efd06d60f2bea8ce1478ea1945f46ba0", ["weakRejected", "weakNoWrite", "adminStored", "plaintextAbsent", "adminWhoami"]),
  "UI-003": profile("60b1ba654195a63cc5c0d0b05446a304cf7979ded85d85872bac1450314512a8", ["stableAuthorization", "viewerWhoami", "viewerLanding"]),
  "UI-004": profile("d97d5f54966ab4dcc224d967fc5ff1820ebbdc7e2cddee8c625b219bccda1ab4", ["oldPasswordDenied", "newPasswordAccepted", "historyReuseDenied", "historyRotated", "plaintextAbsent"]),
  "UI-005": profile("2d64633de9cf710524302bac0f6ff1de06937e5d6c77fb86da7a151c52cde34e", ["browserAnonymous", "originalCookieRevoked", "protectedRouteBlocked", "storeUnchanged"]),
  "UI-007": profile("da98e84cf0f0acdff3d28f1fb9556a5688d7b731e3a2f1fd157454b34b2b1a5c", ["beforeLoginDenied", "beforeClientDenied", "inviteConsumed", "viewerWhoami", "viewerScope", "clientAllowed", "opsDenied"]),
  "AUTH-004": profile("1994311ad1baf7a0018e8321c2d6489b75441825b28502d0c1e19138fa96e7e4", ["stableAuthorization", "viewerWhoami", "clientAllowed", "opsDenied"]),
  "AUTH-005": profile("a3546c87b364001c5c22370212b1975fbab2ba77d08ca7de87238890c9d8a0aa", ["missingStoreGate", "hashlessStoreGate", "hashlessLoginDenied", "bootstrapToLogin", "adminWhoami"]),
  "AUTH-006": profile("726e4e6294571ed05474e620d5ce4158ae6c897773bc536f62b4193bfc035820", ["adminAllScope", "usersApiRedacted", "usersUiRedacted", "adminWhoami"], readbackNavigation("/login")),
  "AUTH-007": profile("f7f92112af1673336141c9ed6528b22e4b16e290f7167816ba1df749995a0358", ["emptyPasswordDenied", "hashlessAdminDenied", "browserAnonymous", "storeUnchanged"]),
  "AUTH-014": profile("57700666ee7e9d6abf223416c8399df6b5a226d025ba9a6b61d1121a7cbe0aa3", ["responseIdentity", "responseRedacted", "storeIdentity", "listIdentity", "listRedacted", "uiRedacted", "plaintextAbsent"]),
  "AUTH-015": profile("73569388823d0de8abe609397ebe0b9f5f6e99467415c5ad6c7b4f852c381485", ["responseTokenBound", "issuedTokenRegistered", "storeHasHashOnly", "listIdentity", "listRedacted", "uiRedacted"]),
  "AUTH-033": profile("574f65cd5a55b1adc442d6e00a6dbfaf50854affc6df2d7e8650936d14b4140d", ["inviteCreatedStatus", "responseTokenBound", "issuedTokenRegistered", "storeHasHashOnly", "listIdentity", "listRedacted", "uiRedacted"]),
  "AUTH-034": profile("6f20c9e17ceec760de6a91135f75cb74dd7a4e388c858a15730949398fcd490c", ["beforeLoginDenied", "beforeClientDenied", "inviteConsumed", "viewerWhoami", "viewerScope", "clientAllowed", "opsDenied"]),
  "AUTH-035": profile("3a88390b3e88ba317b05828c430e92ae5230f2f194137eb4c3ae6be2a273ad81", ["consumedSeeded", "consumedRejected", "expiredSeeded", "expiredRejected", "browserAnonymous", "storeUnchanged"]),
  "AUTH-036": profile("a7dcf49c1b91e2e3c96c6db48efcfb5776d5f8a2d50ad780896e5715bcc86cc3", ["responsePending", "storePending", "listPending", "noUserOrInvite", "pendingLoginDenied", "uiPending"], readbackNavigation("/client/request-access")),
});

export function assertInactiveOrEqualBeforeCleanup({ caseId, observed, expectedRecord } = {}) {
  if (expectedRecord !== null) {
    assert(stableJson(observed) === stableJson(expectedRecord),
      `${caseId} fresh authoritative cleanup readback differs from the original state`);
    return { mode: "equal-before" };
  }
  const sourceInactive = observed?.source === null || observed?.source?.enabled === false;
  const viewInactive = observed?.publishedView === null || observed?.publishedView?.enabled === false;
  assert(sourceInactive && viewInactive,
    `${caseId} suite-created source/view state was not disabled before isolated teardown`);
  return { mode: "inactive", sourceInactive, viewInactive };
}

export function validateAlertDeliveryDryRunReadback({
  caseId,
  fixtureId,
  response,
  deliveries,
  audit,
  dom,
} = {}) {
  const preview = response?.payloadPreview;
  const responseAttempt = response?.attempt;
  assert(response?.status === "ops-alert-delivery-dry-run" &&
    response?.schema === "media-server.ops.alert-delivery-dry-run.v1" &&
    response?.dryRun === true && response?.externalDeliveryPerformed === false &&
    response?.eventPostPayloadChanged === false &&
    response?.auditAction === "alert-delivery-dry-run",
  `${caseId} alert dry-run response contract mismatch`);
  assert(preview?.deliveryId === fixtureId && preview?.eventId &&
    preview?.schema === "media-server.ops.alert-delivery-payload-preview.v1" &&
    preview?.payloadRedacted === true,
  `${caseId} alert dry-run preview identity mismatch`);
  assert(responseAttempt?.schema === "media-server.ops.alert-delivery-attempt.v1" &&
    responseAttempt.deliveryId === preview.deliveryId &&
    responseAttempt.eventId === preview.eventId &&
    responseAttempt.eventType === preview.eventType &&
    responseAttempt.sourceId === preview.sourceId &&
    responseAttempt.status === "dry-run" && responseAttempt.transport === "dry-run" &&
    responseAttempt.dryRun === true && responseAttempt.externalDeliveryPerformed === false &&
    responseAttempt.eventPostPayloadChanged === false,
  `${caseId} alert dry-run response attempt mismatch`);
  const attempts = Array.isArray(deliveries?.attempts) ? deliveries.attempts : [];
  const matchingAttempts = attempts.filter(attempt =>
    attempt?.deliveryId === preview.deliveryId && attempt?.eventId === preview.eventId);
  assert(matchingAttempts.length === 1,
    `${caseId} alert dry-run authoritative attempt cardinality mismatch: ${matchingAttempts.length}`);
  const attempt = matchingAttempts[0];
  assert(attempt?.schema === "media-server.ops.alert-delivery-attempt.v1" &&
    attempt.eventType === preview.eventType && attempt.sourceId === preview.sourceId &&
    attempt.status === "dry-run" && attempt.transport === "dry-run" &&
    attempt.dryRun === true && attempt.externalDeliveryPerformed === false &&
    attempt.eventPostPayloadChanged === false,
  `${caseId} alert dry-run authoritative attempt projection mismatch`);
  const entries = Array.isArray(audit?.entries) ? audit.entries : [];
  const matchingAudit = entries.filter(entry =>
    entry?.action === "alert-delivery-dry-run" &&
    entry?.target === `alert-delivery:${fixtureId}` &&
    entry?.after?.eventId === preview.eventId);
  assert(matchingAudit.length === 1,
    `${caseId} alert dry-run authoritative audit cardinality mismatch: ${matchingAudit.length}`);
  assert(dom?.previewCount === 1 && dom?.resultCount === 1 &&
    dom.preview?.schema === preview.schema &&
    dom.preview?.deliveryId === preview.deliveryId &&
    dom.preview?.eventId === preview.eventId &&
    dom.preview?.eventType === preview.eventType &&
    dom.preview?.sourceId === preview.sourceId &&
    dom.preview?.payloadRedacted === "true" &&
    dom.result?.status === response.status && dom.result?.dryRun === "true" &&
    dom.result?.attemptCount === "1" &&
    dom.result?.externalDeliveryPerformed === "false" &&
    dom.result?.auditAction === "alert-delivery-dry-run",
  `${caseId} alert dry-run DOM projection mismatch`);
  return {
    schema: "media-server.v390-ui-alert-delivery-dry-run-readback.v1",
    fixtureId,
    eventIdSha256: sha256Text(preview.eventId),
    responseSha256: sha256Text(stableJson(response)),
    values:{preview:publicFields(preview),attempt:publicFields(attempt),audit:publicFields(matchingAudit[0]),
      dom:{previewCount:dom.previewCount,resultCount:dom.resultCount,status:dom.result.status,
        dryRun:dom.result.dryRun,attemptCount:dom.result.attemptCount,external:dom.result.externalDeliveryPerformed}},
    attemptSha256: sha256Text(stableJson(attempt)),
    auditSha256: sha256Text(stableJson(matchingAudit[0])),
    domSha256: sha256Text(stableJson(dom)),
    responseBound: true,
    attemptBound: true,
    auditBound: true,
    domBound: true,
    persistedMutationObserved: true,
  };
}

function profile(expectedBehaviorSha256, requiredChecks, navigationLifecycle = null) {
  return Object.freeze({
    expectedBehaviorSha256,
    requiredChecks: Object.freeze([...requiredChecks]),
    navigationLifecycle,
  });
}

function readbackNavigation(restoreRoute) {
  return Object.freeze({
    kind: "route-roundtrip",
    observationRoute: "/ops/users",
    restoreRoute,
  });
}

const ruleRelationshipFixtureCaseIds = new Set([
  "RULE-093", "RULE-094", "RULE-095", "RULE-096",
  "RULE-097", "RULE-098", "RULE-100", "RULE-101",
]);

const exactRuntimeFixturePlans = Object.freeze({
  "runtime-session-and-tap": Object.freeze(["viewer-va-overlay-session"]),
  "diagnostic-log-marker": Object.freeze(["diagnostic-log-marker"]),
  "published-view-event": Object.freeze(["event-record"]),
  "va-tap-and-event": Object.freeze(["event-record", "viewer-va-overlay-session"]),
  "dashboard-three-api-samples": Object.freeze(["event-record"]),
});

const eventExactRuntimeBindingCaseIds = new Set([
  "EVT-003", "EVT-004", "EVT-007", "EVT-016", "EVT-017", "EVT-019", "EVT-020",
  "EVT-022", "EVT-023", "EVT-024", "EVT-025", "EVT-026", "EVT-028", "EVT-030",
  "EVT-031", "EVT-036", "EVT-041", "EVT-042", "EVT-043", "EVT-044", "EVT-046",
  "EVT-047", "EVT-048", "EVT-049", "EVT-050", "EVT-051", "EVT-052", "EVT-053", "EVT-054",
  "EVT-055", "EVT-056", "EVT-057", "EVT-058", "EVT-064", "EVT-065", "EVT-066",
  "EVT-067", "EVT-069", "EVT-070", "EVT-071", "EVT-072", "EVT-075",
]);

const eventReviewMutationCaseIds = new Set([
  "EVT-021", "EVT-037", "EVT-038", "EVT-061", "EVT-068",
]);

// EVT catalog의 seed.kind는 제품 read model에 필요한 상태 조합을 선언한다. 이 registry는
// fixture 이름을 해석하는 heuristic을 금지하고, 각 kind가 어떤 저장소 join을 요구하는지
// runtime owner에 한 곳으로 고정한다.
export const eventExactSeedMaterializerRegistry = Object.freeze({
  "runtime-session-and-tap": { eventRecords: 0 },
  "source-health-state": { eventRecords: 0, sourceHealthReadback: true },
  "diagnostic-log-marker": { eventRecords: 0 },
  "active-and-archived-event-records": { eventRecords: 2, archivedRecord: true, review: true, evidence: true },
  "event-storage-status": { eventRecords: 1 },
  "alert-delivery-integrations": { eventRecords: 0, alert: true },
  "alert-delivery-form-input": { eventRecords: 0, alert: true, audit: true },
  "event-record-and-review": { eventRecords: 1, review: true },
  "event-review-with-evidence": { eventRecords: 1, review: true, evidence: true },
  "event-and-baseline-review": { eventRecords: 1, review: true, audit: true },
  "review-audit-actions": { eventRecords: 1, review: true, audit: true },
  "published-view-event": { eventRecords: 1, review: true },
  "stable-runtime-baseline": { eventRecords: 0 },
  "source-and-channel": { eventRecords: 1, sourceHealth: true },
  "va-tap-and-event": { eventRecords: 1 },
  "event-evidence-and-vlm-sidecar": { eventRecords: 1, review: true, vlm: true, evidence: true },
  "matching-and-missing-vlm-sidecars": { eventRecords: 2, review: true, vlm: true, related: true },
  "vlm-explanation": { eventRecords: 1, review: true, vlm: true },
  "vlm-rule-suggestion-sidecar": { eventRecords: 1, review: true, vlm: true },
  "alert-delivery-dry-run": { eventRecords: 1, review: true, alert: true, audit: true },
  "searchable-event-review": { eventRecords: 1, review: true },
  "five-stage-incident-timeline": { eventRecords: 1, review: true, alert: true, audit: true, sourceHealth: true },
  "incident-brief-slots": { eventRecords: 1, review: true },
  "base-related-and-unrelated-incidents": { eventRecords: 3, review: true, related: true },
  "vlm-summary-candidate-sidecar": { eventRecords: 1, review: true, vlm: true },
  "matching-rule-suggestion-sidecar": { eventRecords: 1, review: true, vlm: true },
  "dashboard-three-api-samples": { eventRecords: 1, sourceHealth: true },
  "cross-zone-track-timeline": { eventRecords: 1, review: true },
  "triage-lane-priority-fixtures": { eventRecords: 2, review: true, vlm: true, related: true },
  "decision-scorecard-evidence": { eventRecords: 1, review: true, vlm: true, sourceHealth: true },
  "action-pack-evidence": { eventRecords: 1, review: true, vlm: true, alert: true, sourceHealth: true },
  "matching-rule-suggestion": { eventRecords: 1, review: true, vlm: true },
  "review-outcome-history": { eventRecords: 2, review: true, audit: true, related: true },
  "four-readiness-states": { eventRecords: 4, review: true, vlm: true, related: true },
  "staged-rule-draft-candidate": { eventRecords: 1, review: true, vlm: true },
  "field-evidence-readiness-states": { eventRecords: 2, review: true, vlm: true, related: true },
  "incident-runtime-window": { eventRecords: 1, review: true },
  "two-resolution-states": { eventRecords: 2, review: true, related: true },
  "complete-and-incomplete-evidence": { eventRecords: 2, review: true, evidence: true, related: true },
  "healthy-and-failed-source-events": { eventRecords: 2, review: true, sourceHealth: true, related: true },
  "corrected-and-uncertain-review": { eventRecords: 1, review: true },
  "event-and-baseline-resolution": { eventRecords: 1, review: true, audit: true },
  "readiness-context-combinations": { eventRecords: 1, review: true, vlm: true, sourceHealth: true },
  "filtered-resolution-search": { eventRecords: 1, review: true },
  "source-failure-close-handoff": { eventRecords: 1, review: true, sourceHealth: true, audit: true },
  "failed-and-healthy-recheck-candidates": { eventRecords: 2, review: true, sourceHealth: true, related: true },
  "selected-command-handoff": { eventRecords: 1, review: true, sourceHealth: true, audit: true },
});

const eventTypedResponseCollections = Object.freeze([
  Object.freeze({
    pathPrefix: "records",
    collectionPath: "records",
    identityPaths: Object.freeze(["event.eventId", "review.eventId"]),
    identityPathMode: "all",
    identitySource: "fixtureId",
  }),
  Object.freeze({
    pathPrefix: "sourceHealth",
    collectionPath: "sourceHealth",
    identityPaths: Object.freeze(["sourceId", "id"]),
    identitySource: "sourceId",
  }),
  Object.freeze({
    pathPrefix: "records.records",
    collectionPath: "records.records",
    identityPaths: Object.freeze(["eventId"]),
    identitySource: "fixtureId",
  }),
  Object.freeze({
    pathPrefix: "memorySearch.hits",
    collectionPath: "memorySearch.hits",
    identityPaths: Object.freeze(["documentId"]),
    identitySource: "fixtureId",
    identityPrefix: "event-record:",
    strictIdentityType: "string",
    authoritativeValuePath: "sourceId",
  }),
  Object.freeze({
    pathPrefix: "similarIncidents.groups",
    collectionPath: "similarIncidents.groups",
    identityPaths: Object.freeze(["baseEventId"]),
    identitySource: "fixtureId",
  }),
  Object.freeze({
    pathPrefix: "unifiedResolutionWorkspace.resolutionQueue",
    collectionPath: "unifiedResolutionWorkspace.resolutionQueue",
    identityPaths: Object.freeze(["eventId"]),
    identitySource: "fixtureId",
  }),
]);

export function buildEventRequestQueryOwnerBaseline({
  method = "GET",
  requestPath = "",
  target = "",
} = {}) {
  const queryKeys = String(target).split("/").filter(Boolean);
  if (queryKeys.length === 0) return null;
  let endpointUrl;
  try {
    endpointUrl = new URL(String(requestPath), "http://runtime.invalid");
  } catch {
    return null;
  }
  if (!queryKeys.every(key => endpointUrl.searchParams.getAll(key).length === 1)) return null;
  return Object.freeze({
    schema: "media-server.v390-ui-event-owner-provenance-baseline.v1",
    provenance: "request",
    collectionPath: "networkEntries",
    fixtureIdentityPaths: Object.freeze([
      "caseRequestIdentity", "caseRequestSequence", "requestId",
    ]),
    valuePath: "url.searchParams",
    cardinality: Object.freeze({
      collectionOwner: 1,
      fixtureRow: 1,
      value: queryKeys.length,
    }),
    requestMethod: String(method).toUpperCase(),
    requestPathname: endpointUrl.pathname,
    expectedQuery: Object.freeze(Object.fromEntries(
      queryKeys.map(key => [key, endpointUrl.searchParams.get(key)]),
    )),
  });
}

function eventOwnerValueAtPath(owner, ownerPath) {
  const segments = String(ownerPath || "").split(".").filter(Boolean);
  let current = owner;
  for (const segment of segments) {
    if (!current || typeof current !== "object" ||
        !Object.prototype.hasOwnProperty.call(current, segment)) return undefined;
    current = current[segment];
  }
  return current;
}

export function resolveEventBoundResponseRows({
  caseId = "",
  binding = {},
  rows = [],
  fixtureOwners = [],
  identityValues = [],
} = {}) {
  const declaredOwners = binding.identitySource === "fixture-owner"
    ? fixtureOwners.filter(owner =>
        owner?.kind === binding.fixtureOwner?.kind &&
        owner?.role === binding.fixtureOwner?.role)
    : [];
  if (binding.identitySource === "fixture-owner") {
    assert(declaredOwners.length === 1,
      `${caseId} materialized fixture owner cardinality mismatch: ${declaredOwners.length}`);
  }
  const identityFields = Array.isArray(binding.identityFields)
    ? binding.identityFields
    : [];
  const identities = binding.identitySource === "fixture-owner"
    ? declaredOwners.map(owner => {
        if (identityFields.length === 0) {
          const identityValue = `${String(binding.identityPrefix || "")}${String(owner.identity)}`;
          return { identityValue, identityProjection: null };
        }
        const identityProjection = Object.fromEntries(identityFields.map(field => {
          const value = eventOwnerValueAtPath(owner, field.ownerPath);
          assert(value !== undefined && value !== null && String(value).length > 0,
            `${caseId} fixture owner identity field is missing: ${field.ownerPath}`);
          return [field.responsePath,
            `${String(field.prefix || "")}${String(value)}${String(field.suffix || "")}`];
        }));
        const identityValue = String(identityProjection[identityFields[0].responsePath]);
        return { identityValue, identityProjection };
      })
    : identityValues.map(value => ({ identityValue: String(value), identityProjection: null }));
  const expectedCardinality = binding.mode === "row-set-response"
    ? Number(binding.cardinality)
    : 1;
  assert(identities.length === expectedCardinality &&
    new Set(identities.map(identity => JSON.stringify(identity.identityProjection || identity.identityValue))).size ===
      expectedCardinality,
  `${caseId} DOM response identity set cardinality mismatch`);
  return identities.map(identity => {
    const matches = rows.filter(row => {
      if (identity.identityProjection) {
        return Object.entries(identity.identityProjection).every(([responsePath, expected]) => {
          const values = eventExactValuesAtPath(row, responsePath);
          return values.length === 1 && String(values[0]) === String(expected);
        });
      }
      const pathMatches = binding.identityPaths.map(identityPath => {
        const values = eventExactValuesAtPath(row, identityPath);
        return values.length === 1 && String(values[0]) === String(identity.identityValue);
      });
      return binding.identityPathMode === "any" ? pathMatches.some(Boolean) : pathMatches.every(Boolean);
    });
    const identityLabel = identity.identityProjection
      ? Object.values(identity.identityProjection).join("|")
      : identity.identityValue;
    assert(matches.length === 1,
      `${caseId} bound response row cardinality mismatch: ${identityLabel}/${matches.length}`);
    return { ...identity, row: matches[0] };
  });
}

function typedProjectionPath(assertionPath, collectionPath, operator) {
  if (operator.startsWith("contains-fixture")) return "$";
  const expandedPrefix = `${collectionPath}[]`;
  if (assertionPath === collectionPath || assertionPath === expandedPrefix) return "$";
  if (assertionPath.startsWith(`${expandedPrefix}.`)) {
    return assertionPath.slice(expandedPrefix.length + 1);
  }
  return "";
}

export function eventTypedResponseBinding({
  assertionPath = "",
  operator = "",
  fixtureId = "",
  sourceId = "",
  responseJson = null,
  comparisonProjectionPaths = [],
} = {}) {
  const rowLocalOperator = operator === "score-descending" ||
    operator === "matches-reentry" || operator === "equals" ||
    operator.includes("seed") || operator.startsWith("contains-fixture");
  if (!rowLocalOperator) return null;
  const descriptor = eventTypedResponseCollections.find(candidate =>
    assertionPath === candidate.pathPrefix ||
    assertionPath.startsWith(`${candidate.pathPrefix}[].`));
  if (!descriptor) return null;
  const rawIdentityValue = descriptor.identitySource === "sourceId" ? sourceId : fixtureId;
  const identityValue = descriptor.identityPrefix
    ? `${descriptor.identityPrefix}${rawIdentityValue}`
    : rawIdentityValue;
  assert(identityValue, `typed response identity is unavailable for ${assertionPath}`);
  const collectionOwners = eventExactValuesAtPath(responseJson, descriptor.collectionPath);
  assert(collectionOwners.length === 1 && Array.isArray(collectionOwners[0]),
    `typed response collection owner cardinality mismatch for ${assertionPath}: ${collectionOwners.length}`);
  const rows = collectionOwners
    .flatMap(value => Array.isArray(value) ? value : [value])
    .filter(value => value && typeof value === "object" && !Array.isArray(value));
  const matches = rows.filter(row => {
    const identityMatches = descriptor.identityPaths.map(identityPath =>
      eventExactValuesAtPath(row, identityPath).some(value =>
        descriptor.strictIdentityType
          ? typeof value === descriptor.strictIdentityType && value === identityValue
          : String(value) === String(identityValue)));
    return descriptor.identityPathMode === "all"
      ? identityMatches.every(Boolean)
      : identityMatches.some(Boolean);
  });
  assert(matches.length === 1,
    `typed response fixture cardinality mismatch for ${assertionPath}: ${matches.length}`);
  let authoritativeExpectedValue;
  if (descriptor.authoritativeValuePath) {
    const authoritativeValues = eventExactValuesAtPath(
      matches[0], descriptor.authoritativeValuePath);
    assert(authoritativeValues.length === 1 &&
      typeof authoritativeValues[0] === "string" &&
      authoritativeValues[0] === sourceId,
    `typed response authoritative value mismatch for ${assertionPath}:${descriptor.authoritativeValuePath}`);
    authoritativeExpectedValue = sourceId;
  }
  const projectionPath = typedProjectionPath(assertionPath, descriptor.collectionPath, operator);
  if (!projectionPath) return null;
  const projected = eventExactValuesAtPath(matches[0], projectionPath);
  assert(projected.length === 1,
    `typed response projection cardinality mismatch for ${assertionPath}: ${projected.length}`);
  assert(Array.isArray(comparisonProjectionPaths),
    `typed response comparison projection paths are invalid for ${assertionPath}`);
  const normalizedComparisonProjectionPaths = [...new Set(
    comparisonProjectionPaths.map(value => String(value || "")).filter(Boolean),
  )];
  const expectedComparisonProjection = normalizedComparisonProjectionPaths.length > 0
    ? Object.fromEntries(normalizedComparisonProjectionPaths.map(path => {
      const values = eventExactValuesAtPath(matches[0], path);
      assert(values.length === 1,
        `typed response comparison projection cardinality mismatch for ${assertionPath}:${path}: ${values.length}`);
      return [path, values[0]];
    }))
    : undefined;
  return Object.freeze({
    schema: "media-server.v390-ui-event-request-row-local-baseline.v1",
    provenance: "response",
    collectionPath: descriptor.collectionPath,
    identityPaths: descriptor.identityPaths,
    identityPathMode: descriptor.identityPathMode || "any",
    identityValue,
    projectionPath,
    expectedValue: projected[0],
    cardinality: Object.freeze({ collectionOwner: 1, fixtureRow: 1, value: 1 }),
    ...(descriptor.authoritativeValuePath
      ? {
          authoritativeValuePath: descriptor.authoritativeValuePath,
          authoritativeExpectedValue,
        }
      : {}),
    fixtureExpectedValue: operator === "contains-fixture-source" ? sourceId : fixtureId,
    ...(normalizedComparisonProjectionPaths.length > 0
      ? {
          comparisonProjectionPaths: Object.freeze(normalizedComparisonProjectionPaths),
          expectedComparisonProjection: Object.freeze(expectedComparisonProjection),
        }
      : {}),
  });
}

export function registerEventOwnerProvenanceBaseline({
  byAssertionKey,
  entries,
  baseline,
} = {}) {
  assert(byAssertionKey && typeof byAssertionKey === "object" && !Array.isArray(byAssertionKey) &&
    Array.isArray(entries), "event owner/provenance baseline registry is invalid");
  assert(baseline && typeof baseline === "object" && !Array.isArray(baseline) &&
    ["request", "response"].includes(baseline.provenance) &&
    typeof baseline.collectionPath === "string" && baseline.collectionPath &&
    baseline.cardinality?.collectionOwner === 1 &&
    baseline.cardinality?.fixtureRow === 1 &&
    Number.isInteger(baseline.cardinality?.value) && baseline.cardinality.value > 0,
  "event owner/provenance baseline is invalid");
  const assertionKey = `${String(baseline.requestMethod || "").toUpperCase()} ` +
    `${String(baseline.requestPathTemplate || "")}\n` +
    `${String(baseline.assertionOperator || "")}\n${String(baseline.assertionPath || "")}`;
  assert(!Object.prototype.hasOwnProperty.call(byAssertionKey, assertionKey),
    `duplicate owner/provenance baseline: ${assertionKey}`);
  const immutable = Object.freeze({ ...baseline });
  byAssertionKey[assertionKey] = immutable;
  entries.push(immutable);
  return immutable;
}

export function typedActiveResolutionFiltersFromRequest(query = {}) {
  const value = key => String(query?.[key] || "").trim();
  const includeArchives = ["1", "true", "yes", "on"].includes(
    (value("includeArchives") || value("archive")).toLowerCase(),
  );
  const filterKeys = [
    "eventId", "reviewStatus", "classification", "incidentStatus",
    "ruleId", "sourceId", "eventType", "q", "query",
  ];
  const filterCount = filterKeys.filter(key => value(key)).length + (includeArchives ? 1 : 0);
  return Object.freeze({
    eventId: value("eventId"),
    reviewStatus: value("reviewStatus"),
    classification: value("classification"),
    incidentStatus: value("incidentStatus"),
    ruleId: value("ruleId"),
    sourceId: value("sourceId"),
    eventType: value("eventType"),
    textQuery: value("q") || value("query"),
    includeArchives,
    limit: value("limit") || "25",
    filterCount,
    queryApplied: filterCount > 0,
  });
}

export function typedActiveResolutionFiltersFromUrl(urlPath) {
  const query = Object.fromEntries(
    new URL(String(urlPath || ""), "http://runtime.invalid").searchParams.entries(),
  );
  return typedActiveResolutionFiltersFromRequest(query);
}

export function authoritativeSourceHealthFixtureBinding({
  sources, views, sourceHealth, expectedSourceId,
} = {}) {
  assert(Array.isArray(sources) && Array.isArray(views) && Array.isArray(sourceHealth),
    "authoritative source-health fixture inputs are incomplete");
  const normalizedExpectedSourceId = String(expectedSourceId || "");
  assert(normalizedExpectedSourceId,
    "authoritative source-health expected source identity is missing");
  const matches = sourceHealth.flatMap(health => {
    const sourceId = String(health?.sourceId || "");
    if (sourceId !== normalizedExpectedSourceId) return [];
    const sourceOwners = sources.filter(candidate =>
      String(candidate?.sourceId || "") === sourceId && candidate?.enabled === true);
    const viewOwners = views.filter(candidate =>
      String(candidate?.sourceId || "") === sourceId && candidate?.enabled === true);
    const healthOwners = sourceHealth.filter(candidate =>
      String(candidate?.sourceId || "") === sourceId);
    return sourceId && sourceOwners.length === 1 && viewOwners.length === 1 &&
      healthOwners.length === 1
      ? [{ source: sourceOwners[0], view: viewOwners[0], health }]
      : [];
  });
  assert(matches.length === 1,
    `authoritative source-health fixture owner cardinality mismatch: ${matches.length}`);
  const selected = matches[0];
  const sourceId = String(selected.source.sourceId || "");
  const streamId = String(selected.source.canonicalSourceKey || selected.source.streamId || "");
  assert(sourceId && streamId, "authoritative source-health source identity is incomplete");
  return Object.freeze({
    sourceId,
    streamId,
    viewId: String(selected.view.viewId || ""),
    status: String(selected.health.status || ""),
    reason: String(selected.health.reason || ""),
  });
}

export function sourceHealthFixtureMaterializationPlan(seedKind) {
  if (seedKind !== "dashboard-three-api-samples") return null;
  return Object.freeze({
    seedKind,
    authoritativeReadEndpoints: Object.freeze([
      "/ops/api/sources",
      "/ops/api/views",
      "/ops/api/source-health",
    ]),
    joinIdentity: "sourceId",
    requiresEnabledSource: true,
    requiresEnabledView: true,
  });
}

export function canonicalEventRuntimeSeedBindings({ fixtureId, sourceId = "9001" } = {}) {
  assert(typeof fixtureId === "string" && fixtureId,
    "canonical event runtime fixture identity is required");
  assert(typeof sourceId === "string" && sourceId,
    "canonical event runtime source identity is required");
  return Object.freeze({
    q: fixtureId,
    ruleId: "1",
    sourceId,
    incidentStatus: "open",
  });
}

export function exactOracleRuntimeBindings({
  defaultViewId = "9001",
  fixtureId = "",
  relationshipFixture = {},
  catalogBindings = {},
} = {}) {
  const relationship = relationshipFixture || {};
  const catalog = catalogBindings || {};
  return Object.freeze({
    assignedViewId: relationship.viewId || catalog.viewId || defaultViewId,
    blockedViewId: relationship.blockedView?.viewId || "99002",
    viewId: catalog.viewId || relationship.viewId || defaultViewId,
    viewA: catalog.viewA || catalog.viewId || relationship.viewId || defaultViewId,
    viewB: catalog.viewB || catalog.viewId || relationship.viewId || defaultViewId,
    sourceId: catalog.sourceId || relationship.sourceId || defaultViewId,
    ruleId: catalog.ruleId || relationship.vaRuleId || "1",
    candidateId: catalog.candidateId || fixtureId,
    eventId: catalog.eventId || fixtureId,
    searchQuery: catalog.searchQuery || fixtureId,
    incidentStatus: catalog.incidentStatus || "",
    incidentMemoryHitSourceId: catalog.incidentMemoryHitSourceId || "",
    sessionId: catalog.sessionId || "",
    vaMetadataSampleId: catalog.vaMetadataSampleId || "",
    runtimeTrendBaseline: catalog.runtimeTrendBaseline || null,
    logMarker: catalog.logMarker || "",
    expectedFixtureIdentity: catalog.expectedFixtureIdentity || null,
    redactionCanary: catalog.redactionCanary || "",
  });
}

export function vlmRuleSuggestionDraftBinding(observation) {
  const candidateId = String(observation?.ruleSuggestion?.candidateId || "");
  assert(candidateId, "VLM rule-suggestion authoritative candidate identity is missing");
  return candidateId;
}

export function vlmRuleSuggestionCandidateId(eventId) {
  assert(typeof eventId === "string" && eventId,
    "VLM rule-suggestion event identity is required");
  return `${eventId}-candidate`;
}

export function eventTypedRecordFieldsForSeed(seedKind) {
  if (seedKind !== "cross-zone-track-timeline") return Object.freeze({});
  return Object.freeze({
    eventType: "re-entry",
    scenarioName: "re-entry",
    scenarioPhase: "confirmed",
  });
}

export function eventReadinessSeedProfile(seedKind, index, eventId) {
  if (seedKind !== "four-readiness-states") return null;
  assert(Number.isInteger(index) && index >= 0 && index < 4,
    "readiness seed index is outside the four-state fixture");
  const evidencePath = `snapshots/${eventId}.jpg`;
  const profiles = [
    { status: "ready", snapshotPath: evidencePath, review: { reviewStatus: "reviewing", incidentStatus: "new", actionTarget: "operator-triage" } },
    { status: "blocked", snapshotPath: "", review: { reviewStatus: "reviewing", incidentStatus: "new", actionTarget: "operator-triage" } },
    { status: "field-smoke-needed", snapshotPath: evidencePath, review: { reviewStatus: "reviewing", incidentStatus: "in-progress", actionTarget: "alert" } },
    { status: "not-run", snapshotPath: evidencePath, review: null },
  ];
  return Object.freeze(profiles[index]);
}

export const incidentMemorySearchContractCaseIds = Object.freeze([
  "EVT-041",
  "EVT-046",
  "SAFE-045",
]);

export function incidentMemorySearchSeedBinding({
  seedKind,
  fixtureId,
  sourceId,
  incidentMemoryHitSourceId,
} = {}) {
  assert(seedKind === "searchable-event-review", "incident memory searchable seed kind mismatch");
  assert(typeof fixtureId === "string" && fixtureId, "incident memory fixture identity is required");
  assert(typeof sourceId === "string" && sourceId, "incident memory source identity is required");
  const projectedHitSourceId = incidentMemoryHitSourceId || sourceId;
  assert(typeof projectedHitSourceId === "string" && projectedHitSourceId,
    "incident memory projected hit source identity is required");
  const queryTerms = [...new Set((fixtureId.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter(term => term.length >= 2))];
  assert(queryTerms.length > 0, "incident memory fixture query terms are required");
  return Object.freeze({
    seedKind,
    query: fixtureId,
    scenarioName: fixtureId,
    ruleId: "1",
    sourceId,
    incidentMemoryHitSourceId: projectedHitSourceId,
    incidentStatus: "new",
    incidentId: `incident:${fixtureId}`,
    queryTermCount: queryTerms.length,
    queryTermsSha256: crypto.createHash("sha256").update(JSON.stringify(queryTerms)).digest("hex"),
  });
}

export const eventRecordFixtureFamilyCaseIds = Object.freeze([
  "EVT-007", "EVT-020", "EVT-023", "EVT-026", "EVT-048", "EVT-049",
]);

const incidentTimelineExpectedFixtureDigestCaseIds = Object.freeze([
  "EVT-023", "EVT-026",
]);

const expectedFixtureDigestCaseIds = Object.freeze([
  ...incidentTimelineExpectedFixtureDigestCaseIds,
  "EVT-004",
]);

export function buildExpectedDiagnosticMarkerIdentity({ caseId, marker } = {}) {
  assert(caseId === "EVT-004", "diagnostic marker identity is limited to EVT-004");
  const canonicalMarker = String(marker || "").normalize("NFKC").trim();
  assert(canonicalMarker, "diagnostic marker identity requires a materialized marker");
  return Object.freeze({
    schema: "media-server.v390-ui-expected-fixture-identity.v1",
    source: "test-owned-diagnostic-log-marker-materializer",
    caseId,
    kind: "diagnostic-log-marker",
    markerIdentityDigest: sha256Text(canonicalMarker),
  });
}

export function assertExpectedFixtureDigestBeforeBrowser(item, caseContext) {
  const caseId = String(item?.caseId || "");
  if (!expectedFixtureDigestCaseIds.includes(caseId)) return;
  const expected = caseContext?.expectedFixtureIdentity;
  const propagated = caseContext?.catalogBindings?.eventExactRuntime?.expectedFixtureIdentity;
  const fail = (code, message) => {
    const error = new Error(`${code}: ${message}`);
    error.code = code;
    throw error;
  };
  const digestField = caseId === "EVT-004"
    ? "markerIdentityDigest"
    : "eventIdentityDigest";
  if (!expected?.[digestField] || !propagated?.[digestField]) {
    fail("EXPECTED_FIXTURE_DIGEST_MISSING", `${item.caseId} expected fixture digest is unavailable`);
  }
  if (expected.caseId !== item.caseId || propagated.caseId !== item.caseId) {
    fail("EXPECTED_FIXTURE_DIGEST_CASE_MISMATCH", `${item.caseId} expected fixture case binding drifted`);
  }
  const identityValue = caseId === "EVT-004" ? caseContext?.catalogBindings?.logMarker : expected.eventId;
  const expectedKind = caseId === "EVT-004" ? "diagnostic-log-marker" : "event-record";
  const digest = sha256Text(String(identityValue || "").normalize("NFKC").trim());
  if (expected.kind !== expectedKind || expected[digestField] !== digest ||
      stableJson(propagated) !== stableJson(expected)) {
    fail("EXPECTED_FIXTURE_DIGEST_MISMATCH", `${item.caseId} expected fixture digest drifted`);
  }
}

export const eventRecordFixtureFamilyExpectations = Object.freeze({
  "EVT-007": Object.freeze({
    route: "/ops/events",
    records: Object.freeze([
      Object.freeze({ eventIdSuffix: "", status: "open", evidence: "snapshot-and-clip" }),
      Object.freeze({ eventIdSuffix: "-state-1", status: "archived", evidence: "snapshot-and-clip" }),
    ]),
  }),
  "EVT-020": Object.freeze({
    route: "/ops/events",
    records: Object.freeze([
      Object.freeze({ eventIdSuffix: "", status: "open", evidence: "snapshot-and-clip" }),
    ]),
  }),
  "EVT-023": Object.freeze({
    route: "/ops/dashboard",
    records: Object.freeze([
      Object.freeze({
        eventIdSuffix: "",
        status: "open",
        evidence: "snapshot-and-clip",
        safeDigestIdentity: "event-id-as-scenario",
      }),
    ]),
  }),
  "EVT-026": Object.freeze({
    route: "/ops/dashboard",
    records: Object.freeze([
      Object.freeze({ eventIdSuffix: "", status: "open", evidence: "snapshot-and-clip" }),
    ]),
  }),
  "EVT-048": Object.freeze({
    route: "/ops/dashboard",
    records: Object.freeze([
      Object.freeze({ eventIdSuffix: "", status: "open", evidence: "snapshot-and-clip" }),
    ]),
  }),
  "EVT-049": Object.freeze({
    route: "/ops/events",
    records: Object.freeze([
      Object.freeze({ eventIdSuffix: "", status: "open", evidence: "snapshot-and-clip" }),
    ]),
  }),
});

export const eventReviewSeedSiblingCaseIds = Object.freeze([
  "EVT-019", "EVT-020", "EVT-021", "EVT-037", "EVT-061", "EVT-066", "EVT-068",
]);

export function buildEventReviewNoteDigestEvidence({
  caseId = "",
  eventId = "",
  requestNote,
  expectedNote,
  putNote,
  storageNote,
} = {}) {
  const stage = value => ({
    present: value !== undefined && value !== null,
    type: value === null ? "null" : Array.isArray(value) ? "array" : typeof value,
    sha256: typeof value === "string" ? sha256Text(value) : "",
  });
  const request = stage(requestNote);
  const expected = stage(expectedNote);
  const put = stage(putNote);
  const storage = stage(storageNote);
  return Object.freeze({
    schema: "media-server.v390-ui-event-review-note-digest-evidence.v1",
    caseId,
    eventId,
    request,
    expected,
    put,
    storage,
    matches: Object.freeze({
      requestExpected: request.sha256 !== "" && request.sha256 === expected.sha256,
      putExpected: put.sha256 !== "" && put.sha256 === expected.sha256,
      storageExpected: storage.sha256 !== "" && storage.sha256 === expected.sha256,
      putStorage: put.sha256 !== "" && put.sha256 === storage.sha256,
    }),
  });
}

export function reviewSeedReadbackPath(eventId, owner) {
  assert(owner?.kind === "event-record" && owner.identity === eventId &&
    ["archive","primary","related"].includes(owner.role), "review readback owner mismatch");
  return "/ops/api/events/reviews/" + encodeURIComponent(eventId) +
    (owner.role === "archive" ? "?includeArchives=1" : "?includeArchives=0");
}

export function validateEventReviewSeedWriteReceipt({
  caseId = "",
  eventId = "",
  requestedReview = null,
  putStatus = 0,
  putEnvelope = null,
  storageStatus = 0,
  storageEnvelope = null,
  eventRecordBeforeSha256 = "",
  eventRecordAfterSha256 = "",
} = {}) {
  const missingPaths = [];
  const requirePath = (condition, fieldPath) => {
    if (!condition) missingPaths.push(fieldPath);
  };
  const expected = requestedReview && typeof requestedReview === "object"
    ? requestedReview
    : {};
  const responseReview = putEnvelope?.review;
  const expectedNote = typeof expected.note === "string" ? expected.note : "";
  const responseNote = typeof responseReview?.note === "string" ? responseReview.note : null;

  requirePath(caseId.length > 0, "binding.caseId");
  requirePath(eventId.length > 0, "binding.eventId");
  requirePath([200, 201].includes(putStatus), "put.status");
  requirePath(putEnvelope?.status === "ops-event-review", "put.body.status");
  requirePath(putEnvelope?.persistent === true, "put.body.persistent");
  requirePath(putEnvelope?.audit?.action === "event-review-update",
    "put.body.audit.action");
  requirePath(responseReview && typeof responseReview === "object" && !Array.isArray(responseReview),
    "put.body.review");
  requirePath(responseReview?.eventId === eventId, "put.body.review.eventId");
  requirePath(responseReview?.reviewStatus === expected.reviewStatus,
    "put.body.review.reviewStatus");
  requirePath(responseReview?.classification === expected.classification,
    "put.body.review.classification");
  requirePath(responseNote !== null, "put.body.review.note[type]");
  requirePath(responseNote !== null && sha256Text(responseNote) === sha256Text(expectedNote),
    "put.body.review.note[digest]");
  requirePath(responseReview?.incidentStatus === expected.incidentStatus,
    "put.body.review.incidentStatus");
  if (typeof expected.actionTarget === "string") {
    requirePath(responseReview?.incidentWorkflow?.actionTarget === expected.actionTarget,
      "put.body.review.incidentWorkflow.actionTarget");
  }
  requirePath(Number.isInteger(responseReview?.updatedAtMs) && responseReview.updatedAtMs > 0,
    "put.body.review.updatedAtMs");
  requirePath(typeof responseReview?.actor === "string" && responseReview.actor.length > 0,
    "put.body.review.actor");
  requirePath(typeof responseReview?.role === "string" && responseReview.role.length > 0,
    "put.body.review.role");

  requirePath(storageStatus === 200, "storage.status");
  requirePath(storageEnvelope && typeof storageEnvelope === "object" &&
    !Array.isArray(storageEnvelope), "storage.body");
  requirePath(storageEnvelope?.status === "ops-event-review-inbox",
    "storage.body.status");
  requirePath(storageEnvelope?.schema === "media-server.ops.event-review-inbox.v1",
    "storage.body.schema");
  requirePath(Array.isArray(storageEnvelope?.records), "storage.body.records");

  const records = Array.isArray(storageEnvelope?.records) ? storageEnvelope.records : [];
  const joined = records.filter(row =>
    String(row?.event?.eventId || "") === eventId &&
    String(row?.review?.eventId || "") === eventId);
  requirePath(joined.length === 1, "storage.body.records[joined-identity]");
  const storedReview = joined.length === 1 ? joined[0]?.review : null;
  requirePath(storedReview?.reviewStatus === expected.reviewStatus,
    "storage.body.records[].review.reviewStatus");
  requirePath(storedReview?.classification === expected.classification,
    "storage.body.records[].review.classification");
  const storedNote = typeof storedReview?.note === "string" ? storedReview.note : null;
  requirePath(storedNote !== null, "storage.body.records[].review.note[type]");
  requirePath(storedNote !== null && sha256Text(storedNote) === sha256Text(expectedNote),
    "storage.body.records[].review.note[digest]");
  requirePath(storedReview?.incidentStatus === expected.incidentStatus,
    "storage.body.records[].review.incidentStatus");
  if (typeof expected.actionTarget === "string") {
    requirePath(storedReview?.incidentWorkflow?.actionTarget === expected.actionTarget,
      "storage.body.records[].review.incidentWorkflow.actionTarget");
  }
  requirePath(storedReview?.updatedAtMs === responseReview?.updatedAtMs,
    "storage.body.records[].review.updatedAtMs");
  requirePath(storedReview?.actor === responseReview?.actor,
    "storage.body.records[].review.actor");
  requirePath(storedReview?.role === responseReview?.role,
    "storage.body.records[].review.role");

  requirePath(/^[a-f0-9]{64}$/.test(eventRecordBeforeSha256),
    "eventRecord.beforeSha256");
  requirePath(/^[a-f0-9]{64}$/.test(eventRecordAfterSha256),
    "eventRecord.afterSha256");
  requirePath(eventRecordBeforeSha256 === eventRecordAfterSha256,
    "eventRecord.byteIdentity");

  const noteDigestEvidence = buildEventReviewNoteDigestEvidence({
    caseId,
    eventId,
    requestNote: requestedReview?.note,
    expectedNote,
    putNote: responseReview?.note,
    storageNote: storedReview?.note,
  });
  if (missingPaths.length > 0) {
    const error = new Error(
      `${caseId || "case"} exact review seed write receipt is incomplete: ` +
      `${eventId || "event"}; missingPaths=${[...new Set(missingPaths)].sort().join(",")}`,
    );
    error.eventReviewSeedWriteEvidence = noteDigestEvidence;
    throw error;
  }

  const responseObservation = {
    eventId: responseReview.eventId,
    reviewStatus: responseReview.reviewStatus,
    classification: responseReview.classification,
    notePresent: responseNote !== null && responseNote.length > 0,
    noteSha256: sha256Text(responseNote || ""),
    incidentStatus: responseReview.incidentStatus,
    updatedAtMs: responseReview.updatedAtMs,
    actor: responseReview.actor,
    role: responseReview.role,
  };
  const storageObservation = {
    eventId: storedReview.eventId,
    reviewStatus: storedReview.reviewStatus,
    classification: storedReview.classification,
    notePresent: storedNote !== null && storedNote.length > 0,
    noteSha256: sha256Text(storedNote || ""),
    incidentStatus: storedReview.incidentStatus,
    updatedAtMs: storedReview.updatedAtMs,
    actor: storedReview.actor,
    role: storedReview.role,
  };
  return Object.freeze({
    eventId,
    auditAction: String(putEnvelope.audit.action),
    reviewStatus: storageObservation.reviewStatus,
    classification: storageObservation.classification,
    notePresent: storageObservation.notePresent,
    noteSha256: storageObservation.noteSha256,
    noteDigestEvidence,
    incidentStatus: storageObservation.incidentStatus,
    updatedAtMs: storageObservation.updatedAtMs,
    actor: storageObservation.actor,
    role: storageObservation.role,
    putStatus,
    storageStatus,
    putResponseSha256: sha256Text(`put-response:${stableJson(responseObservation)}`),
    storageReadbackSha256: sha256Text(`storage-readback:${stableJson(storageObservation)}`),
    eventRecordBeforeSha256,
    eventRecordAfterSha256,
    eventRecordUnchanged: true,
  });
}

export function validateEventReviewCollectionAbsence({
  caseId = "",
  eventId = "",
  phase = "",
  status = 0,
  envelope = null,
} = {}) {
  assert(caseId && eventId && phase, "review collection absence binding is incomplete");
  assert(status === 200,
    `${caseId} ${phase} review collection status mismatch: ${status}`);
  assert(envelope && typeof envelope === "object" && !Array.isArray(envelope),
    `${caseId} ${phase} review collection envelope is malformed`);
  assert(envelope.status === "ops-event-review-inbox" &&
    envelope.schema === "media-server.ops.event-review-inbox.v1",
  `${caseId} ${phase} review collection identity is malformed`);
  assert(Array.isArray(envelope.records),
    `${caseId} ${phase} review collection records are missing`);
  assert(Number.isInteger(envelope.recordCount) &&
    envelope.recordCount === envelope.records.length,
  `${caseId} ${phase} review collection recordCount mismatch`);

  const identities = envelope.records.map((row, index) => {
    assert(row && typeof row === "object" && !Array.isArray(row),
      `${caseId} ${phase} review collection row ${index} is malformed`);
    const eventIdentity = String(row?.event?.eventId || "");
    const reviewIdentity = String(row?.review?.eventId || "");
    assert(eventIdentity || reviewIdentity,
      `${caseId} ${phase} review collection row ${index} identity is missing`);
    assert((!eventIdentity || eventIdentity === eventId) &&
      (!reviewIdentity || reviewIdentity === eventId) &&
      !(eventIdentity && reviewIdentity && eventIdentity !== reviewIdentity),
    `${caseId} ${phase} review collection row ${index} identity mismatch`);
    return { eventIdentity, reviewIdentity };
  });
  assert(identities.length <= 1,
    `${caseId} ${phase} review collection contains duplicate fixture rows`);
  assert(identities.length === 0,
    `${caseId} ${phase} review collection retains the acceptance-owned fixture`);
  return Object.freeze({
    status: "PASS",
    phase,
    eventId,
    recordCount: 0,
    fixtureAbsent: true,
  });
}

export function eventRecordFixtureFamilyExpectedRecords({
  caseId,
  fixtureId,
  sourceId,
  streamId,
} = {}) {
  const expectation = eventRecordFixtureFamilyExpectations[String(caseId || "")];
  assert(expectation, `${caseId} is not a records.records fixture family case`);
  assert(fixtureId && sourceId && streamId,
    `${caseId} records.records expected identity is incomplete`);
  return expectation.records.map(record => Object.freeze({
    eventId: `${fixtureId}${record.eventIdSuffix}`,
    sourceId,
    streamId,
    route: expectation.route,
    status: record.status,
    evidence: record.evidence,
    ...(record.safeDigestIdentity === "event-id-as-scenario"
      ? { scenarioName: `${fixtureId}${record.eventIdSuffix}` }
      : {}),
  }));
}

export function usesEventExactRuntimeBindings(caseId) {
  return eventExactRuntimeBindingCaseIds.has(String(caseId || ""));
}

export function eventExactUsesFixtureIdentityBaseline(operator) {
  const value = String(operator || "");
  return value.startsWith("contains-fixture") || value === "csv-contains-fixture";
}

// Oracle가 선언한 seed/fixture만 실제 runtime fixture로 물질화한다.
export function runtimeFixturePlanFor(spec) {
  if (!spec || typeof spec !== "object") return Object.freeze([]);
  const plan = new Set(exactRuntimeFixturePlans[String(spec.seed?.kind || "")] || []);
  const fixtures = Array.isArray(spec.setup?.fixtures)
    ? spec.setup.fixtures.map(value => String(value))
    : (Array.isArray(spec.fixtures) ? spec.fixtures.map(value => String(value)) : []);
  if (fixtures.includes("saved-layout-preference")) plan.add("viewer-live-layout-preference");
  if (fixtures.includes("va-metadata-sample")) {
    plan.add("event-record");
  }
  return Object.freeze([...plan]);
}

// 카드 검색어와 viewer 요약 식별자의 생산 경로를 분리한다.
export function materializeCatalogEvent(eventPath,{caseId,spec,fixtureId,source,searchQuery,existing}) {
  const card=caseId==="UI-032";
  const digest=!card && !decisionCases.has(caseId) && requiresFixtureSafeIncidentDigest(spec);
  if(!existing)seedEventRecordFixture(eventPath,{
    eventId:fixtureId,sourceId:source.sourceId,streamId:source.streamId,
    scenarioName:card ? searchQuery : digest ? fixtureId : "",
    timeline:decisionCases.get(caseId)==="graph",
  });
  if(!digest)return;
  return storedDigestEvent(eventPath,fixtureId,source,caseId);
}

export function storedDigestEvent(eventPath,fixtureId,source,caseId) {
  const matches=fs.readFileSync(eventPath,"utf8").split(/\r?\n/).filter(Boolean)
    .map(line=>JSON.parse(line)).filter(row=>row.eventId===fixtureId);
  const [record]=matches;
  // dispatch의 EventRecordJson은 metadata에 소스를 싣고, client seed는 최상위에도 쓴다.
  const dispatch=caseId==="EVT-023";
  assert(matches.length===1 && record.scenarioName===fixtureId && record.streamId===source.streamId &&
    record.metadata?.sourceId===source.sourceId && (dispatch
      ? record.metadata.route===eventRecordFixtureFamilyExpectations[caseId].route &&
        (!Object.hasOwn(record,"sourceId") || record.sourceId===source.sourceId)
      : record.sourceId===source.sourceId && record.channelId===source.sourceId) &&
    record.eventType==="presence" && record.status===(dispatch?"open":"recorded"),"wrong stored incident identity");
  return {eventId:fixtureId,scenarioName:record.scenarioName,eventType:record.eventType,status:record.status};
}

export function requiresFixtureSafeIncidentDigest(spec) {
  if (!spec || typeof spec !== "object") return false;
  const fixtures = Array.isArray(spec.setup?.fixtures)
    ? spec.setup.fixtures.map(value => String(value))
    : [];
  const fixtureOwned = String(spec.seed?.kind || "") === "published-view-event" ||
    fixtures.includes("scoped-event-record");
  const incidentDigestRequest = (spec.requests || []).find(request =>
    (request.requiredJsonPaths || []).includes("events.incidentDigest.digestItems") ||
    (request.requiredJsonPaths || []).includes("$.events.incidentDigest.digestItems"));
  if (!fixtureOwned || !incidentDigestRequest) return false;
  const eventAssertion = (incidentDigestRequest.assertions || []).some(assertion =>
    assertion.path === "events.incidentDigest.digestItems" &&
    assertion.operator === "contains-fixture-safe-summary");
  return eventAssertion || fixtures.includes("incidentDigest-projection-input") ||
    fixtures.includes("source-health");
}

export { validateFixtureSafeIncidentDigestReadback };

export function buildDiagnosticMarkerFileStageEvidence({
  invocationCount = 0,
  ownedLogPath = "",
  productLogPath = "",
  marker = "",
  lines = [],
  ownedNoisePrefix = "",
  analysisIsolationEvidence = null,
  timelineIsolationEvidence = null,
} = {}) {
  const normalizedMarker = String(marker).normalize("NFKC").trim();
  const normalizedLines = Array.isArray(lines)
    ? lines.map(value => String(value)).filter(Boolean)
    : [];
  const markerMatches = normalizedLines.filter(line =>
    line.split(/\s+/u).includes(normalizedMarker));
  const fileIdentityMatched = Boolean(ownedLogPath && productLogPath) &&
    path.resolve(ownedLogPath) === path.resolve(productLogPath);
  const markerPositionFromTail = markerMatches.length === 1
    ? normalizedLines.length - 1 - normalizedLines.lastIndexOf(markerMatches[0])
    : -1;
  const markerFileIndex = markerMatches.length === 1
    ? normalizedLines.lastIndexOf(markerMatches[0])
    : -1;
  const apiWindowStartIndex = Math.max(0, normalizedLines.length - evt004DashboardLogLimit);
  const markerApiWindowIndex = markerFileIndex >= apiWindowStartIndex
    ? markerFileIndex - apiWindowStartIndex
    : -1;
  const markerReverseIndex = markerApiWindowIndex >= 0
    ? Math.min(evt004DashboardLogLimit, normalizedLines.length) - 1 - markerApiWindowIndex
    : -1;
  const markerClassifierMatched = markerMatches.length === 1 &&
    /source health|cleanup|stale|event post|event storage|auth|ICE|TURN|relay|reconnect|WHIP/i
      .test(markerMatches[0]);
  const rendererLogSelectedIndex = markerClassifierMatched &&
    markerReverseIndex >= 0 && markerReverseIndex < evt004RendererLogWindow
    ? markerReverseIndex
    : -1;
  const ownedNoiseCount = ownedNoisePrefix
    ? normalizedLines.filter(line => line.startsWith(ownedNoisePrefix)).length
    : 0;
  let failureCode = "PASS";
  if (Number(invocationCount) !== 1) {
    failureCode = "MARKER_RELOCATION_HOOK_INVOCATION_MISMATCH";
  } else if (!fileIdentityMatched) {
    failureCode = "MARKER_LOG_FILE_IDENTITY_MISMATCH";
  } else if (!normalizedMarker || markerMatches.length === 0) {
    failureCode = "MARKER_LOG_FILE_MISSING";
  } else if (markerMatches.length > 1) {
    failureCode = "MARKER_LOG_FILE_DUPLICATE";
  } else if (markerPositionFromTail !== 0) {
    failureCode = "MARKER_LOG_FILE_NOT_AT_TAIL";
  } else if (!markerClassifierMatched) {
    failureCode = "MARKER_LOG_FILE_CLASSIFIER_MISMATCH";
  } else if (rendererLogSelectedIndex !== 0) {
    failureCode = "MARKER_LOG_RENDERER_WINDOW_MISMATCH";
  } else if (analysisIsolationEvidence && analysisIsolationEvidence.pass !== true) {
    failureCode = analysisIsolationEvidence.failureCode;
  } else if (timelineIsolationEvidence && timelineIsolationEvidence.pass !== true) {
    failureCode = timelineIsolationEvidence.failureCode;
  }
  return {
    schema: "media-server.v390-ui-marker-file-stage-evidence.v1",
    pass: failureCode === "PASS",
    failurePhase: "marker-file-relocation",
    failureCode,
    hookInvocationCount: Number(invocationCount || 0),
    fileOwner: "acceptance-owned-product-root-log",
    ownedPathDigest: crypto.createHash("sha256")
      .update(path.resolve(String(ownedLogPath || "."))).digest("hex"),
    productReadPathDigest: crypto.createHash("sha256")
      .update(path.resolve(String(productLogPath || "."))).digest("hex"),
    fileIdentityMatched,
    markerDigest: crypto.createHash("sha256").update(normalizedMarker).digest("hex"),
    markerCount: markerMatches.length,
    lineCount: normalizedLines.length,
    fileOrder: "oldest-to-newest",
    apiOrder: "oldest-to-newest",
    rendererLogOrder: "newest-matching-first",
    apiWindowLimit: evt004DashboardLogLimit,
    rendererLogWindow: evt004RendererLogWindow,
    apiWindowStartIndex,
    markerFileIndex,
    markerApiWindowIndex,
    markerReverseIndex,
    rendererLogSelectedIndex,
    markerClassifierMatched,
    ownedNoiseCount,
    markerPositionFromTail,
    lineDigest: crypto.createHash("sha256")
      .update(markerMatches.length === 1 ? markerMatches[0] : "").digest("hex"),
    analysisIsolationEvidence: analysisIsolationEvidence
      ? structuredClone(analysisIsolationEvidence)
      : null,
    timelineIsolationEvidence: timelineIsolationEvidence
      ? structuredClone(timelineIsolationEvidence)
      : null,
  };
}

export function buildEvt004TimelineOwnershipEvidence({
  rootCandidates = [],
  sourceCandidates = [],
  ruleCandidates = [],
  logCandidates = [],
  stateIdentityBefore = "",
  stateIdentityAfter = "",
} = {}) {
  const normalize = (value, expectedKind) => {
    const stableIdentity = String(value?.stableIdentity || "");
    const ownerLabel = String(value?.ownerLabel || "product-baseline");
    const firstCreatorCase = String(value?.firstCreatorCase || "baseline-server-start");
    assert(stableIdentity, `EVT-004 ${expectedKind} candidate identity is missing`);
    return {
      kind: expectedKind,
      owned: value?.owned === true,
      ownerLabel,
      firstCreatorCase,
      originRoute: String(value?.originRoute || ""),
      originService: String(value?.originService || ""),
      backingOwner: String(value?.backingOwner || ""),
      identityDigest: crypto.createHash("sha256").update(stableIdentity).digest("hex"),
      marker: value?.marker === true,
    };
  };
  const groups = {
    "root-cause": rootCandidates.map(value => normalize(value, "root-cause")),
    "source-health": sourceCandidates.map(value => normalize(value, "source-health")),
    "rule-warning": ruleCandidates.map(value => normalize(value, "rule-warning")),
    "log-tail": logCandidates.map(value => normalize(value, "log-tail")),
  };
  const before = [
    ...groups["root-cause"],
    ...groups["source-health"],
    ...groups["rule-warning"],
    ...groups["log-tail"],
  ];
  const removed = before.filter(value => value.owned);
  const preserved = before.filter(value => !value.owned);
  const invalidOwnership = before.some(value => value.owned &&
    (value.ownerLabel === "product-baseline" ||
      value.ownerLabel === "published-seed-baseline" ||
      value.firstCreatorCase === "baseline-server-start"));
  const after = [...preserved];
  const selectedBefore = before.slice(0, 8);
  const markerCandidates = after.filter(value => value.marker);
  const selectedAfter = [
    ...markerCandidates,
    ...after.filter(value => !value.marker),
  ].slice(0, 8);
  const countByKind = values => Object.fromEntries(
    Object.keys(groups).map(kind => [kind, values.filter(value => value.kind === kind).length]),
  );
  const digestIdentities = values => crypto.createHash("sha256")
    .update(JSON.stringify(values.map(value => value.identityDigest).sort())).digest("hex");
  const markerInitiallyDisplaced = before.some(value => value.marker) &&
    !selectedBefore.some(value => value.marker);
  const markerInitiallySelected = selectedBefore.some(value => value.marker);
  const markerSelectedAfterIsolation = selectedAfter.some(value => value.marker);
  const nonOwnedPreserved = preserved.every(value =>
    after.some(candidate => candidate.identityDigest === value.identityDigest));
  const stateRestored = Boolean(stateIdentityAfter) &&
    stateIdentityAfter === stateIdentityBefore;
  let failureCode = "PASS";
  if (invalidOwnership) {
    failureCode = "EVT004_NON_OWNED_CANDIDATE_MISCLASSIFIED";
  } else if (markerCandidates.length !== 1) {
    failureCode = "EVT004_MARKER_OWNER_CARDINALITY_MISMATCH";
  } else if (!markerInitiallyDisplaced && !markerInitiallySelected) {
    failureCode = "EVT004_MARKER_NOT_PRESENT_BEFORE_ISOLATION";
  } else if (!nonOwnedPreserved) {
    failureCode = "EVT004_NON_OWNED_CANDIDATE_REMOVED";
  } else if (!markerSelectedAfterIsolation) {
    failureCode = "EVT004_MARKER_NOT_SELECTED_AFTER_ISOLATION";
  } else if (!stateRestored) {
    failureCode = "EVT004_POST_ISOLATION_STATE_IDENTITY_MISMATCH";
  }
  return {
    schema: "media-server.v390-ui-evt004-timeline-ownership-evidence.v1",
    pass: failureCode === "PASS",
    failureCode,
    beforeKindCounts: countByKind(before),
    ownedKindCounts: countByKind(removed),
    nonOwnedKindCounts: countByKind(preserved),
    removedKindCounts: countByKind(removed),
    selectedBeforeKindCounts: countByKind(selectedBefore),
    selectedAfterKindCounts: countByKind(selectedAfter),
    candidateProvenance: before.map((value, index) => ({
      ordinal: index,
      kind: value.kind,
      owned: value.owned,
      ownerLabel: value.ownerLabel,
      firstCreatorCase: value.firstCreatorCase,
      originRoute: value.originRoute,
      originService: value.originService,
      backingOwner: value.backingOwner,
      identityDigest: value.identityDigest,
    })),
    markerInitiallyDisplaced,
    markerInitiallySelected,
    markerSelectedAfterIsolation,
    acceptanceOwnedResidueState: removed.length > 0 ? "removed" : "already-drained",
    postIsolationSelectionPolicy: "marker-first-with-non-owned-preservation",
    nonOwnedPreserved,
    invalidOwnership,
    removedIdentityDigest: digestIdentities(removed),
    restoredIdentityDigest: crypto.createHash("sha256")
      .update(String(stateIdentityAfter || "")).digest("hex"),
    postCleanupStateIdentityDigest: crypto.createHash("sha256")
      .update(String(stateIdentityAfter || "")).digest("hex"),
    stateRestored,
  };
}

// 같은 임시 루트와 서버 프로세스 세대 안에서만 전달한다. 세션 원문은 남기지 않는다.
const runtimeKeys = ["activeSessions", "resourceActiveStreams", "registryActiveStreams", "activeAnalysisTaps"];
function checkedRuntime(value) {
  assert(runtimeKeys.every(key => Number.isSafeInteger(value?.[key]) && value[key] >= 0),
    "EVT runtime counters missing or invalid");
  return Object.fromEntries(runtimeKeys.map(key => [key, value[key]]));
}

function runtimeGeneration(descriptor) {
  const { runId, serverPid, temporaryRoot, httpBase } = descriptor;
  assert(runId && Number.isSafeInteger(serverPid) && serverPid > 0, "EVT server identity missing");
  const start = execFileSync("ps", ["-p", String(serverPid), "-o", "lstart="], { encoding: "utf8" }).trim();
  assert(start, "EVT server generation missing");
  return sha256Text(stableJson({ runId, serverPid, start, temporaryRoot, httpBase }));
}

// 현재 상태 API는 기존 스트림의 개별 신원을 제공하지 않는다. 혼합 여부를 증명할 수 없으면 생성 전에 멈춘다.
export function requireIdentifiableBaseline(value) {
  const baseline = checkedRuntime(value);
  assert(!Object.values(baseline).some(Boolean), "EVT existing runtime identities unavailable");
  return baseline;
}

export function bindEvtSession(record, generation, key) {
  assert(key && record?.generation === generation && /^[a-f0-9]{64}$/.test(generation) &&
    record.owner === "EVT-001" && /^[a-f0-9]{64}$/.test(record.sessionDigest) &&
    record.created === 200 && [200, 404].includes(record.deleted) && record.absent === 404,
    "EVT session ownership evidence missing or mismatched");
  const baseline = requireIdentifiableBaseline(record.baseline), active = checkedRuntime(record.active);
  assert(active.activeSessions === baseline.activeSessions + 1 &&
    ["resourceActiveStreams", "registryActiveStreams", "activeAnalysisTaps"].every(k =>
      active[k] >= baseline[k] && active[k] <= baseline[k] + 1), "EVT session contribution ambiguous");
  return crypto.createHmac("sha256", key).update(stableJson(record)).digest("hex");
}

export async function waitForEvtReturn(record, first, observe, now = () => performance.now(),
  pause = ms => new Promise(resolve => setTimeout(resolve, ms)), samples = []) {
  const deadline = now() + 15000;
  let current = first, previous = record.active;
  for (;;) {
    const counts = checkedRuntime(current.json?.sourceLifecycle || current.json?.sessionManager);
    const elapsedMs = now() - (deadline - 15000);
    samples.push({ elapsedMs, counts });
    assert(elapsedMs <= 15000, "EVT owned runtime return deadline exceeded");
    assert(counts.activeSessions === record.baseline.activeSessions &&
      counts.activeAnalysisTaps === record.baseline.activeAnalysisTaps &&
      runtimeKeys.every(k => counts[k] >= record.baseline[k] && counts[k] <= previous[k]),
      "EVT runtime outside owned range");
    if (runtimeKeys.every(k => counts[k] === record.baseline[k])) return current;
    const remaining = deadline - now();
    assert(remaining > 0, "EVT owned runtime did not return to baseline");
    await pause(Math.min(100, remaining));
    previous = counts;
    const budget = Math.floor(deadline - now());
    assert(budget > 0, "EVT owned runtime did not return to baseline");
    current = await observe(AbortSignal.timeout(budget));
  }
}


// 동일한 격리 사용자 파일에서 일시적인 범위만 적용한다. 선택 실패나 창 종료 실패도 복원 후 전달한다.
export function secondViewFixtureId(id){
  assert(["MEDIA-017","SRC-011","SRC-020","SRC-023"].includes(id),"unregistered second view");
  return id==="MEDIA-017"?"39017002":"39018"+id.slice(-3);
}

export async function observeAssignedDashboard({file,assign,login,visit,username,assigned,target,blocked}){
  const snapshots=snapshotStateFiles([file]);
  const result=await runAuthoritativeReadbackWithSnapshotRestore({snapshots,label:"assigned dashboard",readback:async()=>{
    const inactive=blocked && assigned.includes(blocked);
    assign(assigned);
    const state=await login(assigned,inactive?blocked:undefined);
    return visit(state,"/client/dashboard#view="+assigned[0],async screen=>{
      const {page,calls}=screen;
      const buttonSelector="#views .camera-row button.view";
      const title='[data-testid="client-dashboard-shell"] h2';
      const dashboard=id=>"/client/api/views/"+id+"/dashboard";
      const initial=await screen.reply("/client/api/views");
      const names=new Map(initial.views.map(view=>[view.displayName,view.viewId]));
      assert(names.size===initial.views.length,"ambiguous assigned camera names");
      const button=id=>{
        const name=initial.views.find(view=>view.viewId===id)?.displayName;
        assert(name,"assigned camera is unnamed");
        return page.locator(buttonSelector).and(page.getByRole("button",{name,exact:true}));
      };
      const active=async()=>names.get((await page.locator(buttonSelector+'[aria-pressed="true"]').innerText()).trim());
      const first=await screen.reply(dashboard(assigned[0]));
      await page.locator(title).waitFor();
      const before=await active(),start=calls.length;
      let clicked;
      if(target!==assigned[0]){
        const control=button(target);
        clicked=names.get((await control.innerText()).trim());
        assert(clicked===target,"wrong assigned camera control");
        await control.click();
      }
      // 비교 카드도 다른 View의 dashboard를 미리 요청한다. 새 목록 요청 뒤의 선택 응답만 쓴다.
      const list=await screen.reply("/client/api/views",clicked?start:0);
      const since=clicked?calls.findLastIndex(c=>c.path==="/client/api/views")+1:0;
      const data=await screen.reply(dashboard(target),since);
      await button(target).and(page.locator('[aria-pressed="true"]')).waitFor();
      await page.waitForFunction(({title,name})=>document.querySelector(title)?.innerText.trim()===name,
        {title,name:data.view.displayName||target});
      const who=await page.evaluate(async()=>await (await fetch("/auth/whoami")).json());
      const request=calls.filter(c=>c.path===dashboard(target)).at(-1);
      const info={assigned,role:who.role,username:mutationTextDigest(username),principal:mutationTextDigest(who.username),
        scopes:[...who.scopes].sort(),route:new URL(page.url()).pathname,before,beforeDetail:first.view.viewId,
        selected:await active(),hash:new URLSearchParams(new URL(page.url()).hash.slice(1)).get("view"),
        visible:list.views.map(v=>v.viewId),buttons:(await page.locator(buttonSelector).allInnerTexts()).map(name=>names.get(name.trim())),
        title:mutationTextDigest((await page.locator(title).innerText()).trim()),
        detail:{viewId:data.view.viewId,name:mutationTextDigest(data.view.displayName||data.view.viewId)},
        listName:mutationTextDigest(list.views.find(v=>v.viewId===target)?.displayName||target),
        method:request.method,path:request.path,read:request.status,
        health:data.health?.status,healthReason:data.health?.reason??null,healthDisplayed:await page.locator("#detail .viewer-condition").evaluateAll(
          nodes=>nodes.map(n=>n.innerText.trim())),forbidden:await restrictedScreen(page),
        writes:calls.filter(c=>c.method!=="GET").length};
      if(clicked)info.clicked=clicked;
      if(blocked){
        info.deniedPath=dashboard(blocked);
        info.denied=await page.evaluate(async path=>(await fetch(path,{redirect:"manual"})).status,info.deniedPath);
      }
      return info;
    });
  }});
  return {...result,restored:stateSnapshotEqual(snapshots[0])};
}

// 화면에는 미포함 정책 이름도 표시된다. 정확한 부정 표기 한정으로 제외하고 원문·다른 값은 거부한다.
export function restrictedMaterial(text,extra){
  return extra.filter(key=>key && (key==="rawProviderResponse"?
    text.replace(/\brawProviderResponseIncluded=false(?=\s|$)/g,"").includes(key):text.includes(key))).length;
}
async function restrictedScreen(page,extra=[]){
  const text=await page.evaluate(()=>document.body.innerText+"\n"+
    Array.from(document.querySelectorAll("input,textarea"),v=>v.value).join("\n"));
  const client=new URL(page.url()).pathname.startsWith("/client/");
  return [/passwordHash|passwordHistory|tokenHash|Bearer\s+\S+|-----BEGIN PRIVATE KEY/i,
    ...(client? [/(?:rtsp|whep):\/\//i]:[])].filter(s=>s.test(text)).length+
    (client?extra.filter(s=>s && text.includes(s)).length:restrictedMaterial(text,extra));
}
function accountFields(v){
  return {username:mutationTextDigest(v.username),name:mutationTextDigest(v.displayName),
    role:v.role,scopes:[...v.scopes].sort(),enabled:v.enabled};
}
function sourceFields(v){
  return {sourceId:v.sourceId,name:mutationTextDigest(v.displayName),zone:mutationTextDigest(v.zone),kind:v.kind,enabled:v.enabled};
}
function viewFields(v){
  return {sourceId:v.sourceId,viewId:v.viewId,name:mutationTextDigest(v.displayName),enabled:v.enabled,
    groups:v.clientGroups??[],rules:v.allowedRuleIds??[]};
}

async function channelScreen(screen,target){
  const {page}=screen;
  const writes=[];
  for(const c of screen.calls.filter(c=>["POST","PUT"].includes(c.method) &&
    /^\/ops\/api\/(sources|views|onvif\/channels)(\/\d+)?$/.test(c.path))){
    const sent=c.request.postDataJSON(),response=await c.response.json();
    const value=sent.source||sent,record=response.source||response.view;
    assert(response.ok && record.displayName===value.displayName,"wrong channel write response");
    const row={method:c.method,path:c.path,status:c.status,id:value.viewId||value.sourceId,
      returned:record.viewId||record.sourceId,name:mutationTextDigest(value.displayName),zone:mutationTextDigest(value.zone)};
    if(sent.viewId){
      assert(sent.sourceId===target && record.sourceId===target,"wrong paired source");
      row.rules=sent.allowedRuleIds;row.groups=sent.clientGroups;
    }
    if(sent.publishedView){
      assert(sent.publishedView.viewId===target && sent.publishedView.sourceId===target &&
        response.transactionStatus==="committed" && response.partialSave===false && response.rollbackAttempted===false &&
        response.sourceWriteSucceeded && response.publishedViewWriteSucceeded &&
        response.publishedView.sourceId===target && response.publishedView.displayName===sent.publishedView.displayName,
      "incomplete paired write");
      row.paired=response.publishedView.viewId;
    }
    writes.push(row);
  }
  const selector='[data-view-channel="'+target+'"]';
  await page.locator(selector).waitFor({state:"attached"});
  const rows=await page.locator("#channels-body tr [data-view-channel]").evaluateAll(buttons=>buttons.map(b=>{
    const tr=b.closest("tr");
    return {id:b.dataset.viewChannel,name:tr.querySelector(".channel-name-stack strong").textContent.trim(),
      location:tr.querySelector(".channel-name-stack span")?.textContent??"",
      state:tr.querySelector(".channel-status-actions .chip").textContent.trim()};
  }));
  // 상세 버튼은 행의 메뉴 내부에 있다. 닫혀 있으면 같은 행의 메뉴를 먼저 연다.
  await openRow(page.locator(selector));
  const detail=await page.locator("#channel-form").evaluate(f=>{
    const fields=f.elements,list=k=>{
      const text=fields[k].value.trim();
      return text.startsWith("[")?JSON.parse(text):text.split(/[\s,]+/).filter(Boolean);
    };
    return {id:fields.channelId.value,name:fields.displayName.value,zone:fields.zone.value,kind:fields.kind.value,
      rules:list("allowedRuleIds"),groups:list("clientGroups")};
  });
  return {writes,rows:rows.map(row=>({id:row.id,name:mutationTextDigest(row.name),
      enabled:enabledChip(row.state),hasZone:!!detail.zone && row.location.split(" / ").includes(detail.zone)})),
    detail:{...detail,onvif:detail.kind==="onvif",kind:detail.kind==="onvif"?"rtsp":detail.kind,
      name:mutationTextDigest(detail.name),zone:mutationTextDigest(detail.zone)}};
}
function enabledChip(text){
  assert(["활성","비활성","Active","Inactive","Enabled","Disabled"].includes(text),"unknown enabled state");
  return ["활성","Active","Enabled"].includes(text);
}
async function openRow(button){
  if(!await button.isVisible()){
    const menu=button.locator('xpath=ancestor::details[1]/summary');
    if(await menu.count())await menu.click();
  }
  await button.click();
}

export async function readAccountRow(button) {
  return button.evaluate(b=>{
    const tr=b.closest("tr");
    const login=tr.querySelector(".user-name small").textContent.trim();
    if(!b.matches(".user-name") || !login.startsWith("@") || login.slice(1)!==b.dataset.userView ||
        b.dataset.userView!==b.dataset.userEdit)throw Error("account row identity mismatch");
    return {username:login.slice(1), name:tr.querySelector(".user-name span").textContent.trim(),
      role:tr.cells[1].textContent.trim(),enabled:tr.cells[3].querySelector('span').textContent.trim()};
  });
}

async function accountScreen(screen,target,stored,secrets){
  const {page}=screen;
  const list=await screen.reply("/ops/api/users");
  const user=list.users.find(u=>u.username===target);
  const button=page.locator('[data-user-view="'+target+'"]');
  await button.waitFor({state:"attached"});
  const row=await readAccountRow(button);
  const snapshot=()=>page.evaluate(()=>document.body.innerHTML+"\n"+
    Array.from(document.querySelectorAll("input,textarea"),v=>v.value).join("\n"));
  const initial=await snapshot();
  await openRow(button);
  await page.locator("#user-detail-panel").waitFor();
  await page.locator('#user-advanced > summary').click();
  const summary=page.locator('#user-saved-scopes');
  await summary.locator('strong').waitFor();
  row.scope=(await summary.locator('strong').innerText()).trim();
  row.note=await summary.evaluate(node=>node.querySelector('.user-note')?.textContent.trim()||'');
  const detail=await page.locator("#user-form").evaluate(f=>({username:f.elements.username.value,
    displayName:f.elements.displayName.value,role:f.elements.role.value,
    scopes:f.elements.scopes.value.split(/[\n,]+/).map(x=>x.trim()).filter(Boolean),enabled:f.elements.enabled.checked}));
  const content=[JSON.stringify(list),initial,await snapshot()];
  const keys=content.filter(s=>/passwordHash|passwordHistory|tokenHash/.test(s)).length;
  const values=content.filter(s=>secrets.some(secret=>secret && s.includes(secret))).length;
  return {row:{username:mutationTextDigest(row.username),name:mutationTextDigest(row.name),enabled:enabledChip(row.enabled),
    role:row.role,scope:row.scope,note:row.note},
    account:accountFields(user),detail:accountFields(detail),stored:accountFields(stored),
    hash:!!stored.passwordHash,history:stored.passwordHistory?.length||0,keys,values};
}

async function readSourceDisplay(id,screen){
  const {owner,path,summary,counters}=sourceDisplay(id),{page}=screen;
  const data=await screen.reply(path);
  const result={path,status:200,summary:data[summary],writes:screen.calls.filter(c=>c.method!=="GET").length};
  await page.waitForFunction(ids=>ids.every(id=>/^\d+$/.test(document.getElementById(id)?.textContent.trim())),counters);
  result.counters=await page.evaluate(ids=>ids.map(id=>[id,document.getElementById(id).textContent.trim()]),counters);
  const cards=(key,read)=>page.locator("["+key+"]:not(["+key+"=boundary])").evaluateAll(read);
  const name=item=>mutationTextDigest(item.displayName||item.sourceId);
  if(owner==="SRC-034"){
    result.items=data.sourceOnboardingQuality.map(x=>({key:x.sourceId,name:name(x),kind:x.inputQuality.kind,
      state:x.readinessStatus,ready:x.preSaveValidation.ready,issues:x.validationIssues.length,issueCount:x.preSaveValidation.issueCount,
      quality:[x.sourceKind,x.inputQuality.kind,x.inputQuality.locatorScheme].map(v=>v||"-").join(" / "),
      reason:mutationTextDigest(x.validationIssues.map(v=>v.message?.trim()||v.code?.trim()||"validation issue").join(" / ")||"review required")}));
    result.displayed=(await cards("data-source-onboarding-quality",nodes=>nodes.map(n=>
      [n.dataset.sourceOnboardingQuality,n.querySelector("strong").textContent,n.querySelector("span:last-of-type").textContent,
        n.querySelector("small").textContent]))).map(([s,n,q,t])=>[s,mutationTextDigest(n),q,mutationTextDigest(t)]);
  }else if(owner==="SRC-035"){
    result.items=data.reliabilityTimeline.map(x=>({key:x.sourceId,name:name(x),status:x.currentHealthStatus,
      audit:x.auditRoute,reconnect:x.reconnectCount,changes:x.statusTransitionCount,warnings:x.sourceWarningCount,history:x.healthHistory.map(h=>({
        type:h.type,at:h.at,sourceId:h.sourceId,status:h.status,summary:mutationTextDigest(h.summary),auditId:h.auditId,auditTarget:h.auditTarget}))}));
    result.displayed=(await cards("data-source-reliability-timeline",nodes=>nodes.map(n=>{
      const summary=n.querySelector("small").textContent;
      return [n.dataset.sourceReliabilityTimeline,n.querySelector("strong").textContent,
        Number(summary.match(/^history (\d+)/)?.[1]),summary.split(" · latest ").at(-1),
        n.querySelector("a")?.getAttribute("href"),Number(n.querySelector("p").textContent.match(/reconnect (\d+)$/)?.[1])];
    }))).map(([s,n,c,h,a,v])=>[s,mutationTextDigest(n),c,mutationTextDigest(h),a,v]);
  }else if(owner==="SRC-039"){
    result.items=data.sourceReliabilitySearchResults.map(x=>({key:x.sourceId,name:name(x),health:x.healthStatus,
      warnings:x.sourceWarningCount,reconnect:x.reconnectCount,audit:x.auditRoute}));
    result.reconnect=data.reconnectMetricSummary.sources;
    result.stale=data.staleMetricSummary.sources;
    result.offline=data.offlineMetricSummary.sources;
    const pair=x=>[x.key,x.matchedSourceCount];
    result.filters=data.sourceHealthFilters.map(pair);
    result.presets=data.savedReliabilityViews.map(x=>[...pair(x),x.route]);
    result.displayed=[await cards("data-source-reliability-filter",ns=>ns.map(n=>[n.dataset.sourceReliabilityFilter,
      parseInt(n.querySelector("span").textContent,10)])),
    await cards("data-source-reliability-saved-view",ns=>ns.map(n=>[n.dataset.sourceReliabilitySavedView,
      Number(n.querySelector("span").textContent.match(/(\d+) matches$/)?.[1]),n.getAttribute("href")]))];
    result.results=(await cards("data-source-reliability-metric",ns=>ns.map(n=>[n.querySelector(".chip").textContent,
      n.querySelector("strong").textContent,Number(n.querySelector("p").textContent.match(/reconnect (\d+)/)?.[1]),n.querySelector("a")?.getAttribute("href")])))
      .map(([s,n,c,a])=>[s,mutationTextDigest(n),c,a]);
  }else{
    result.items=data.sourceHandoffInputs.map(x=>({key:x.key,status:x.validationStatus,route:x.route,affected:x.affectedSourceCount}));
    result.plan=data.recoveryValidationPlan.map(x=>[x.key,x.status,x.route]);
    result.stale=data.sourceHealthSnapshotSummary.stale;
    result.offline=data.sourceHealthSnapshotSummary.offline;
    result.displayed=[await cards("data-source-backup-handoff-input",ns=>ns.map(n=>[n.dataset.sourceBackupHandoffInput,
      n.querySelector("span").textContent.split(" · ")[0],n.getAttribute("href"),
      Number(n.querySelector("small").textContent.match(/affected (\d+)$/)?.[1])])),
    await cards("data-source-recovery-validation-plan",ns=>ns.filter(n=>n.dataset.sourceRecoveryValidationPlan!=="boundary")
      .map(n=>[n.dataset.sourceRecoveryValidationPlan,n.querySelector("span").textContent,n.getAttribute("href")]))];
  }
  return result;
}

export async function clientStatus(screen,page,target,privateValues,assignedViews=[target]){
  const path="/client/api/views/"+target+(page==="dashboard"?"/dashboard":"/events");
  const data=await screen.reply(path),d=data.events.sourceStatusDigest;
  const selector='[data-testid="client-safe-source-status-digest"]';
  let displayed,items,presentation,controls;
  if(page==="live"){
    const read=await readLiveDigestDisplay(screen,selector,"sourceStatusDigest",target,data,privateValues,assignedViews);
    displayed=read.rows.map(row=>[row.states.sourceStatus,row.states.connectionStatus,row.states.videoFrameStatus,
      row.states.metadataStatus,row.headline,row.states.severity,row.meta[4]]);
    items=d.digestItems.map(x=>[x.sourceStatus,x.connectionStatus,x.videoFrameStatus,x.metadataStatus,
      liveDigestLabel(x.summaryText,read.lang),x.severity,liveDigestLabel(x.timelineHint,read.lang)]);
    controls=await screen.page.locator(selector+" :is(input,textarea,button,a,select)").count();
  }else{
    const badge=screen.page.locator(page==="dashboard"?"#detail .viewer-condition":".client-events-head .viewer-condition");
    await badge.waitFor({state:"visible"});
    const {language,label,internal}=await badge.evaluate(node=>{
      const hosts=[...document.querySelectorAll("#views,#detail")];
      const material=hosts.flatMap(host=>[host.textContent,...Array.from(host.querySelectorAll("*"),el=>
        Array.from(el.attributes,attr=>attr.value).join(" "))]).join("\n");
      const internal=/viewer[- ]safe|client[- ]safe|sourceStatus|connectionStatus|videoFrameStatus|metadataStatus|source unavailable|video unavailable|metadata unavailable|source offline \/ disconnected/i;
      return {language:document.documentElement.lang.split("-")[0],label:node.innerText.trim(),internal:internal.test(material)};
    });
    presentation={language,label,internal,status:data.health?.status??d.digestItems[0]?.sourceStatus,
      reason:data.health?.reason??null};
    controls=await screen.page.locator(page==="dashboard"?"#detail .client-digests :is(input,textarea,button,a,select)":
      ".client-events-head .viewer-condition :is(input,textarea,button,a,select)").count();
    items=d.digestItems.map(x=>[x.sourceStatus,x.connectionStatus,"video "+x.videoFrameStatus,"metadata "+x.metadataStatus,
      x.summaryText,x.severity,x.timelineHint]);
  }
  const project=row=>row.map(mutationTextDigest);
  return {page,path,target:data.view.viewId,status:200,forbidden:await restrictedScreen(screen.page,
    ["opsVlmRaw","vlmReview","/lab/analysis/","debugCounters","rawResponse",...privateValues]),
    controls,
    safe:d.schema==="media-server.client.source-status-digest.v1" && d.viewerSafe && d.publishedViewScoped &&
      ["sourceUrl","rawLocator","rawJson","debugMaterial","credentialMaterial","operatorMaterial","ruleEditor","actionControls"]
        .every(k=>d[k+"Included"]===false),
    ...(presentation?{presentation}:{displayed:displayed.map(project)}),items:items.map(project)};
}

function reviewCardValues(e){
  return [e.summary||"VLM explanation pending",
    e.eventExplanation||"EventRecord evidence와 matching observation이 있으면 설명을 표시합니다.",
    "오탐: "+(e.falsePositiveHints?.slice(0,2).join(" · ")||"오탐 힌트 없음"),
    "확인: "+(e.operatorReviewQuestions?.slice(0,2).join(" · ")||"운영자 질문 없음")];
}

async function readEventScreen(id,screen,context){
  const {page}=screen,path="/ops/api/events/reviews";
  const payload=await screen.reply(path);
  const result={path,status:200,writes:screen.calls.filter(c=>c.method!=="GET").length};
  if(id==="UI-032"){
    const selector='[data-testid="ops-vlm-event-review-card"]';
    const original=context.reviewExplanation;
    assert(original?.eventId===context.fixtureId,"unowned explanation");
    const card=page.locator('[data-event-review-row][data-event-id="'+original.eventId+'"] '+selector);
    await card.waitFor({state:"visible"});
    const {owner,values,tags}=await card.evaluate(n=>({owner:n.closest("[data-event-review-row]").dataset.eventId,
      values:["summary","eventExplanation","falsePositiveHints","operatorReviewQuestions"].map(k=>
        n.querySelector('[data-event-semantic-field="'+k+'"]').textContent),
      tags:Array.from(n.querySelectorAll(".badge-row .chip"),x=>x.textContent).slice(1,3)}));
    const entry=payload.records.find(e=>(e.review?.eventId||e.event?.eventId)===owner);
    const {explanation:e,evidence}=entry.vlmReview;
    assert(owner===original.eventId && entry.vlmReview.observationPresent===true &&
      ["summary","eventExplanation","falsePositiveHints","operatorReviewQuestions"].every(k=>
        JSON.stringify(e[k])===JSON.stringify(original[k])),"different owned VLM observation");
    const expected=reviewCardValues(e);
    return {...result,selector,owner,eventId:entry.event.eventId,values:values.map(mutationTextDigest),
      expected:expected.map(mutationTextDigest),tags,evidence:[evidence.snapshotPathPresent?"snapshot":"snapshot 없음",
        evidence.clipPathPresent?"short clip":"clip 없음"]};
  }
  const cause=id==="UI-070",key=cause?"incidentSourceCorrelation":"operatorRecheckRecoveryQueue";
  const selector=cause?"#v330IncidentSourceCorrelationGrid":"#v330OperatorRecheckRecoveryQueueGrid";
  const detail=payload.unifiedResolutionWorkspace.selectedDetail||payload.unifiedResolutionWorkspace.resolutionQueue[0];
  const q=detail[key],element=page.locator(selector);
  const fields=Object.fromEntries(["sourceUrlExposed","viewerClientExposureAdded","rawJsonExposed",
    "debugMaterialExposed","sourceCauseCategory","resolutionClosureImpact","sourceAuditRoute","sourceRecheckRoute",
    "resolutionDetailAttached","failedOnlyRecheck","retryCandidate","dryRunResultStatus","operatorNoteStatus",
    "operatorNoteRoute","operatorNoteLinked","autoRecoveryApplied","externalRecoveryPerformed","recoveryChecklist"]
    .filter(k=>k in q).map(k=>[k,q[k]]));
  return {...result,selector,fields,eventId:detail.eventId,
    owner:await element.getAttribute(cause?"data-v330-incident-source-correlation":"data-v330-operator-recheck-recovery-queue"),
    values:(await element.locator(":scope > p > span").allTextContents()).slice(0,4),
    handoff:(await element.textContent()).includes(cause?q.sourceRecheckRoute:q.operatorNoteRoute),
    checklist:await element.locator("[data-v330-recovery-checklist-item]").allTextContents(),
    noteLinked:!cause && (await element.textContent()).includes("linked "+String(q.operatorNoteLinked))};
}

// 응답과 실제 렌더링을 따로 수집한다. 보조 페이지에서는 읽기와 저장하지 않은 폼 조작만 허용한다.
export async function observeRulePanel(screen,id,generated,conflict){
  const {page}=screen,route="/ops/api/rules/catalog";
  const catalog=await screen.reply(route);
  const ids=rows=>rows.map(v=>v.id);
  const after=async()=>{
    const n=screen.calls.length;
    await page.evaluate(async path=>{
      const response=await fetch(path,{cache:"no-store"});
      if(!response.ok)throw Error("catalog reread failed");
      await response.json();
    },route);
    const fresh=await screen.reply(route,n);
    return stableJson(fresh)===stableJson(catalog);
  };
  const r={catalogRoute:route,va:ids(catalog.vaRules),events:ids(catalog.rules),profiles:ids(catalog.profiles)};
  const va=catalog.vaRules.find(v=>v.id==="9301");
  const profile=catalog.profiles.find(v=>v.id==="9101");
  const item=catalog.rules.find(v=>v.id==="9249");
  const region=va.event?.region||va.geometry;
  const point=p=>[p.x,p.y];
  const binding={file:va.source.file,profile:va.analysis.profileId,template:va.templateStart.ruleId,
    tracker:va.analysis.trackingPolicy.tracker,reid:va.analysis.trackingPolicy.reid,
    enabled:va.enabled!==false,shape:region.type,points:region.points.map(point)};
  const fields=p=>[p.detector,p.fps,p.maxQueue,p.inputWidth,p.inputHeight];
  if(["RULE-007","RULE-015","RULE-025"].includes(id))r.savedRows=catalog.vaRules.map(v=>
    [v.id,v.source.file,v.templateStart?.ruleId,v.analysis.profileId,v.analysis.trackingPolicy?.tracker,
      v.analysis.trackingPolicy?.reid,v.enabled!==false]);
  r.binding=binding;
  r.profile=fields(profile);
  r.types=catalog.rules.map(t=>[t.id,t.scenario?.type||t.event.type,t.scenario?.enabled===true]);
  if(generated)r.generated=generated;
  if(conflict)r.conflict=conflict;
  if(id==="RULE-022")r.saved=fields(catalog.profiles.find(x=>x.id==="3920022"));
  if(id==="SAFE-056"||id==="UI-049")r.scenario={id:item.id,type:item.scenario.type,
    mode:item.scenario.reEntryMode,window:item.scenario.reEntryWindowMs,from:item.scenario.restrictedZoneIds,to:item.scenario.reEntryZoneIds};
  await page.waitForFunction(()=>document.querySelector('#opsVaRuleRows [data-ops-rule-id="9301"]'));
  r.panel=await page.evaluate(async id=>{
    const el=x=>document.getElementById(x);
    const text=x=>el(x).textContent.trim();
    const visible=node=>Boolean(node?.getClientRects().length);
    const entries=(table,action)=>[...el(table).querySelectorAll('button[data-ops-rule-action="'+action+'"]')]
      .map(b=>[b.dataset.opsRuleId,...Array.from(b.closest("tr").cells,c=>c.textContent.trim().replace(/\s+/g," "))]);
    const rows=entries("opsVaRuleRows","view-va");
    const events=entries("opsEventRuleRows","view-event-template");
    const profiles=entries("opsProfileRows","view-profile");
    const result={va:rows.map(x=>x[0]),events:events.map(x=>x[0]),profiles:profiles.map(x=>x[0])};
    if(["RULE-007","RULE-015","RULE-025"].includes(id))result.table=rows.map(x=>x.slice(0,9));
    if(id==="RULE-002"){
      await openOpsRulesEditor("event-rule","view","9201");
      result.table=events.map(x=>x.slice(0,4));
      result.eventVisible=visible(el("opsEventRuleRows"));
    }else if(id==="RULE-092"){
      // 실제 카탈로그의 같은 행을 격리 페이지에만 한 번 더 공급한다. 제품의 충돌 계산·렌더러를 그대로 사용한다.
      const lists=[opsCatalogVaRules,opsCatalogEventTemplates,opsCatalogProfiles];
      const keys=["9301","9201","9101"];
      const originals=lists.map(a=>a.length);
      const read=()=>Array.from(el("opsRulesValidationList").querySelectorAll("article.validation-item.bad"))
        .filter(a=>a.querySelector(".chip")?.textContent==="duplicate")
        .map(a=>[a.querySelector("strong").textContent,visible(a)]);
      result.before=read();
      try{
        lists.forEach((a,i)=>a.push(structuredClone(a.find(x=>x.id===keys[i]))));
        opsRulesRenderValidationIssues(opsRulesBuildValidationIssues());
        result.duplicates=read();
      }finally{
        lists.forEach((a,i)=>a.length=originals[i]);
        opsRulesRenderValidationIssues(opsRulesBuildValidationIssues());
      }
      result.after=read();
    }else if(id==="SAFE-056"||id==="UI-049"){
      await openOpsRulesEditor("event-rule","edit","9249");
      const input=(key,value)=>{
        const node=el("opsEventRule"+key);
        node.value=value;
        node.dispatchEvent(new Event(node.tagName==="SELECT"?"change":"input",{bubbles:true}));
        return node.value;
      };
      const mode=input("ReEntryModeSelect","configured-zones");
      const from=input("RestrictedZonesInput","zone-a");
      const to=input("ReEntryZonesInput","zone-b");
      opsRulesUpdateReviewLoop();
      const draft=opsRulesBuildDraftReview("event-rule").payload;
      const s=draft.scenario;
      result.zone={mode,from,to,option:el("opsEventRuleReEntryModeSelect").selectedOptions[0].textContent,
        id:text("opsEventRuleIdDisplay"),draft:draft.id,kind:s.type,enabled:s.enabled,window:s.reEntryWindowMs,
        source:s.restrictedZoneIds,destination:s.reEntryZoneIds,basis:s.reEntryMode,
        shown:visible(el("opsEventRuleReEntryModeSelect"))&&visible(el("opsEventRuleReEntryZonesInput")),
        summary:text("opsEventRuleDetailSummary"),note:text("opsEventRulePresetSummary"),
        review:text("opsRulesReviewEventTypeDetail")};
    }else{
      await openOpsRulesEditor("va-rule",id==="RULE-040"?"edit":"view","9301");
      const val=k=>el("opsVaRule"+k).value;
      const channel=opsRulesFindChannelById(val("ChannelSelect"));
      result.row=rows.find(x=>x[0]==="9301").slice(1,9);
      result.detail={id:text("opsVaRuleIdDisplay"),shown:visible(el("opsVaRuleIdDisplay")),
        file:channel?.source.file,label:channel?.displayName,template:val("TemplateSeedSelect"),
        profile:val("ProfileSelect"),enabled:val("EnabledInput"),tracker:val("TrackerSelect"),
        reid:val("ReidSelect"),points:val("GeometryPointsInput")};
      if(id==="RULE-040"){
        const set=(name,value)=>{
          const n=el(name);n.value=value;n.dispatchEvent(new Event("change",{bubbles:true}));
        };
        set("opsVaRuleTrackerSelect","lite");set("opsVaRuleReidSelect","assist");
        result.initial=[val("TrackerSelect"),val("ReidSelect")];
        set("opsVaRuleTrackerSelect","none");
        const policy=opsRulesBuildDraftReview("va-rule").payload.analysis.trackingPolicy;
        result.normalized=[val("TrackerSelect"),val("ReidSelect"),el("opsVaRuleReidSelect").disabled,
          policy.tracker,policy.reid];
      }
      if(id==="RULE-025"||id==="RULE-022"){
        const target=id==="RULE-022"?"3920022":"9101";
        await openOpsRulesEditor("profile","view",target);
        result.policy={id:text("opsProfileIdDisplay"),shown:visible(el("opsProfileIdDisplay")),
          fields:["DetectorSelect","FpsInput","QueueInput","InputWidthInput","InputHeightInput"]
            .map(k=>el("opsProfile"+k).value)};
      }
    }
    return result;
  },id);
  r.unchanged=await after();
  r.writes=screen.calls.filter(c=>c.method!=="GET").length;
  return r;
}

// 실제 설정 화면이 소비한 응답과 동일 행을 함께 읽는다. 외부 전송·저장 없이 보조 탭에서만 후보를 바꾼다.
export async function observeVlmPanel(main,id,auxiliary){
  const {page}=main,route="/ops/api/vlm/install-connection/dry-run",list="/ops/api/vlm/profiles";
  const openTechnical=async screen=>{
    const details=screen.page.locator("#vlm-tech");
    if(await details.getAttribute("open")===null)await screen.page.locator("#vlm-tech > summary").click();
  };
  const model=async(screen,start=0)=>{
    const dry=await screen.reply(route,start);
    const {options,pcCapability,decision,contractInvariants}=dry;
    await openTechnical(screen);
    const cells=await screen.page.evaluate(()=>{
      const text=key=>document.getElementById("opsVlm"+key).innerText.trim();
      const rows=Array.from(document.querySelectorAll("#opsVlmOptionRows [data-vlm-option-row]"),tr=>{
        const b=tr.querySelector("[data-vlm-option-id]");
        return [tr.dataset.vlmOptionRow,b.dataset.vlmOptionId,tr.querySelector("strong").innerText.trim(),
          b.disabled,b.innerText.trim(),tr.cells[2].innerText,tr.cells[3].innerText,!!tr.getClientRects().length];
      });
      return {rows,disabled:Array.from(document.querySelectorAll("#opsVlmDisabledList article"),n=>
        [n.querySelector("strong").innerText,n.querySelector("p").innerText,n.innerText]),
        selection:text("SelectionSummary"),hardware:text("HardwareSummary"),transfer:text("TransferSummary"),
        runtime:["ProviderStatus","RuntimeConnectionStatus","LastEvaluationStatus","FailureReason","PrivacyModeStatus","DefaultOffStatus"].map(text)};
    });
    return {hardware:pcCapability.hardwareClass,privacy:dry.privacy.mode,optIn:dry.privacy.cloudOptInState,
      disabled:dry.disabledOptions.map(o=>[o.model,o.reason,o.disabledReason]),
      options:options.map(o=>[o.id,o.model,o.selectable,o.actionType,o.impact?.localRuntimeReadiness?.status??null]),
      single:decision.singleSelectionRequired,selectable:decision.selectableOptionIds,contractInvariants,cells};
  };
  const r={dry:await model(main)};
  if(["UI-022","UI-024","UI-027"].includes(id)){
    // 각 카드의 직접 배지만 기록한다. 안내문은 상태의 근거가 아니다.
    const guard=screen=>screen.page.evaluate(()=>{
      const control=key=>document.getElementById("opsVlm"+key);
      const visible=n=>!!n.getClientRects().length && getComputedStyle(n).visibility==="visible";
      const cards=Array.from(control("PrivacyGuardList").querySelectorAll(":scope > article"),n=>{
        const children=s=>Array.from(n.querySelectorAll(s),v=>visible(v)?v.innerText.trim():null);
        return [children(":scope > div > strong"),children(":scope > span"),visible(n),
          children(":scope > div > p")];
      });
      const buttons=Array.from(control("OptionRows").querySelectorAll("[data-vlm-option-id]"))
        .filter(b=>visible(b)&&b.innerText.trim()==="선택됨").map(b=>b.dataset.vlmOptionId);
      return {cards,buttons,mode:control("PrivacyMode").value,opt:control("CloudOptIn").value,
        checks:["ExternalTransferWarningAck","ProviderLoggingReviewed"].map(k=>[control(k).checked,control(k).disabled]),
        blocked:control("SaveProfile").disabled};
    });
    r.local=await guard(main);
    r.cloud=await auxiliary(async screen=>{
      const p=screen.page;
      const ready=()=>p.locator('[data-vms-integrations="vlm"][data-state="ready"]').waitFor({state:"attached"});
      await ready();
      await openTechnical(screen);
      const button=p.locator('[data-vlm-option-id="cloud-gemini-2-5-flash"]');
      const states=[];
      for(const opt of ["not-acknowledged","acknowledged"]){
        const start=screen.calls.length;
        if(!states.length)await p.selectOption("#opsVlmPrivacyMode","cloud-allowed");
        else await p.selectOption("#opsVlmCloudOptIn",opt);
        await ready();
        const current=screen.calls.slice(start).filter(x=>x.path===route);
        assert(current.length===1 && new URL(current[0].response.url()).searchParams.get("cloudOptIn")===opt &&
          new URL(current[0].response.url()).searchParams.get("privacyMode")==="cloud-allowed","wrong dry-run generation");
        await p.waitForFunction(locked=>document.querySelector('[data-vlm-option-id="cloud-gemini-2-5-flash"]')?.disabled===locked,
          opt==="not-acknowledged");
        states.push(await model(screen,start));
      }
      await button.click();
      const generation=screen.calls.filter(c=>c.path===route);
      const steps=[await guard(screen)];
      for(const key of ["ExternalTransferWarningAck","ProviderLoggingReviewed"]){
        await p.locator("#opsVlm"+key).check();
        steps.push(await guard(screen));
      }
      const selected=await model(screen);
      assert(generation.length===screen.calls.filter(c=>c.path===route).length,"privacy generation changed");
      return {states,steps,selected,writes:screen.calls.filter(x=>x.method!=="GET").length};
    });
  }
  if(["UI-030","UI-034","UI-111"].includes(id)){
    const catalog=await main.reply("/ops/api/vlm/evaluation-results");
    const selected="eval-qwen8b-event-review-default";
    const choice=catalog.profileCandidates.find(x=>x.id===selected);
    const guard=await main.reply("/ops/api/vlm/evaluation-promotion-guard");
    r.evaluation={revision:catalog.catalogRevision,digest:choice.provenanceRef.candidateDigest,
      verification:guard.workflowContract.serverVerificationRequired,
      catalog:catalog.profileCandidates.map(c=>[c.id,c.model,c.promptProfile.id,c.evaluation.status,c.dimensions,c.promptProfile.language,
        c.score.total,c.latencyMs.p50,c.latencyMs.p95,c.selection.reason])};
    // 평가 초안의 입력 변경 범위를 같은 화면에서 전후 대조한다. 자유 입력 원문은 저장하지 않는다.
    const draft=async()=> (await page.evaluate(()=>["ProfileId","FallbackProfileId","DisabledReason","ActivationStatus",
      "ProfileEnabled","HardwareClass","RuntimeReadiness","PrivacyMode","CloudOptIn",
      "ExternalTransferWarningAck","ProviderLoggingReviewed"].map(key=>{
      const control=document.getElementById("opsVlm"+key);
      return control.type==="checkbox"?control.checked:control.value;
    }))).map(v=>typeof v==="boolean"?v:mutationTextDigest(JSON.stringify(v)));
    if(id==="UI-034")r.evaluation.before=await draft();
    await page.locator('[data-vlm-evaluation-candidate-id="'+selected+'"]').click();
    if(id==="UI-034")r.evaluation.after=await draft();
    r.evaluation.view=await page.evaluate(()=>{
      const el=key=>document.getElementById("opsVlm"+key);
      const rows=Array.from(el("EvaluationRows").querySelectorAll("[data-vlm-evaluation-row]"),tr=>{
        const b=tr.querySelector("button");
        return [tr.dataset.vlmEvaluationRow,b.dataset.vlmEvaluationCandidateId,b.disabled,
          tr.querySelector("strong").innerText,tr.cells[1].innerText,tr.cells[2].innerText,tr.cells[3].innerText,
          Array.from(tr.cells[3].querySelectorAll(":scope > span:not(.ops-rule-note)"),n=>n.getClientRects().length?n.innerText:null),
          !!tr.getClientRects().length,tr.cells[0].innerText];
      });
      return {rows,selected:buildOpsVlmProfilePayload().selectedOptionId,prompt:el("PromptProfile").value,state:el("EvaluationStatus").value,
        readonly:el("EvaluationStatus").readOnly,summary:el("EvaluationSelectionSummary").innerText,
        guard:el("EvaluationPromotionGuardStatus").innerText,payload:buildOpsVlmProfilePayload().evaluation,
        enabled:el("ProfileEnabled").checked,activation:el("ActivationStatus").value};
    });
  }
  if(["UI-023","UI-029"].includes(id)){
    const key=id.toLowerCase()+"-review4-fixture",url=list+"/"+key;
    const writes=main.calls.filter(x=>x.path.startsWith(list)&&x.method!=="GET");
    const change=writes.find(x=>x.path===url);
    const first=await main.calls.find(x=>x.path===list&&x.method==="GET").response.json();
    const last=await main.reply(list,main.calls.indexOf(change)+1);
    const byId=rows=>rows.profiles.find(x=>x.id===key);
    const other=rows=>stableJson(rows.profiles.filter(x=>x.id!==key));
    const project=p=>p?[p.id,p.selectedOptionId,p.model,p.promptProfile?.id,p.promptProfile?.language,
      p.activation?.status,p.activation?.enabled,p.activation?.fallbackProfileId,p.activation?.disabledReason,
      p.runtimeContract?.runtimeCallAllowed,p.runtimeContract?.providerCallAllowed]:null;
    r.change={path:change.path,method:change.method,status:change.status,count:writes.length,others:other(first)===other(last),
      before:project(byId(first)),after:project(byId(last))};
    if(id==="UI-023"){
      const posted=change.request.postDataJSON(),stored=(await change.response.json()).vlmProfile;
      Object.assign(r.change,{request:project(posted),stored:project(stored),evaluation:stored.evaluation.status,
        row:await page.evaluate(key=>{
          const tr=document.querySelector('#opsVlmProfileRows [data-vlm-profile-row="'+key+'"]');
          return [tr.dataset.vlmProfileRow,...Array.from(tr.cells,c=>c.innerText.trim())];
        },key)});
    }
  }
  if(id==="UI-028"||id==="UI-030"){
    const profiles=(await main.reply(list)).profiles;
    r.display=[];
    for(const p of profiles.filter(v=>v.id.startsWith(id.toLowerCase()+"-"))){
      const detail=await page.evaluate(async url=>{
        const response=await fetch(url,{cache:"no-store"});
        if(!response.ok)throw Error("missing VLM profile");
        return (await response.json()).vlmProfile;
      },list+"/"+p.id);
      assert(stableJson(p)===stableJson(detail),"profile list and detail mismatch");
      const row=page.locator('#opsVlmProfileRows [data-vlm-profile-row="'+p.id+'"]');
      const cells=await row.locator("td").allInnerTexts();
      const a=p.activation;
      const planning=await row.locator("td:nth-child(3) [data-profile-plan]").evaluateAll(nodes=>
        nodes.map(n=>[n.dataset.profilePlan,n.innerText.trim(),n.checkVisibility()]));
      r.display.push({id:p.id,planning,visible:await row.count()===1&&await row.isVisible(),state:a.status,enabled:a.enabled,
        option:p.selectedOptionId,model:p.model,providerName:p.provider,engine:p.runtime,prompt:p.promptProfile.id,language:p.promptProfile.language,
        evaluation:p.evaluation.status,candidate:p.evaluation.candidateId,dimensions:p.evaluation.dimensions,reason:a.fallbackProfileId||a.disabledReason||"-",
        runtime:p.runtimeContract.runtimeCallAllowed,provider:p.runtimeContract.providerCallAllowed,cells});
    }
  }
  r.writes=main.calls.filter(x=>x.method!=="GET"&&x.path.startsWith("/ops/api/vlm/")).length;
  return r;
}

// 새로고침은 같은 문서에서, 재진입은 중간 Home을 거쳐 같은 탭의 새 문서에서 수집한다.
export async function observePageTrend({page,calls,reply}){
  const samples=[],origin=new URL(page.url()).origin;
  async function read(start,count){
    await dashboardTarget(page,"#dashRuntimeTrendSparkline");
    await page.locator("#dashRuntimeTrendSparkline .runtime-spark-bar").nth(count-1).waitFor({state:"visible"});
    const display=await page.evaluate(()=>{
      const node=k=>document.getElementById("dashRuntimeTrend"+k);
      return {time:performance.timeOrigin,route:location.pathname,
        bars:Array.from(node("Sparkline").children,b=>[b.getAttribute("aria-label"),b.style.height]),
        badges:Array.from(node("Badges").children,b=>b.innerText.trim()),
        delta:node("Text").innerText,baseline:node("Baseline").innerText};
    });
    const paths=["/ops/api/runtime/status","/ops/api/source-health","/ops/api/events/status"];
    const [runtime,health,status]=await Promise.all(paths.map(path=>reply(path,start)));
    const s=runtime.sessionManager,h=runtime.webrtcHttp,side=h.metadataSideChannel;
    const values=[s.activeSessions,s.registryActiveStreams??s.resourceActiveStreams,s.activeAnalysisTaps??runtime.analysisMatching?.activeTapCount,
      side?.activeSseClients??0,side?.activeWebSocketClients??0,h.metadataDataChannel?.channels?.length??0,
      status.records.records.length,health.summary.live,health.summary.total];
    const indices=paths.map(path=>calls.findLastIndex(c=>c.path===path && c.status===200 && c.method==="GET"));
    assert(indices.every(i=>i>=start),"missing current dashboard responses");
    samples.push({display,values,indices});
  }
  await read(0,1);
  const start=calls.length;
  await page.locator("#opsDashboardRefresh").click();
  await read(start,2);
  const navigate=async path=>{
    const response=await page.goto(origin+path,{waitUntil:"domcontentloaded"});
    assert(response?.status()===200 && new URL(page.url()).pathname===path,"trend navigation failed");
  };
  await navigate("/ops");
  await page.locator('[data-testid="ops-home-page"]').waitFor({state:"visible"});
  const away=await page.evaluate(()=>({time:performance.timeOrigin,route:location.pathname}));
  const next=calls.length;
  await navigate("/ops/dashboard");
  await read(next,1);
  return {samples,away,unexpected:calls.filter(c=>c.method!=="GET"||c.path.startsWith("/ops/api/runtime-trend")).length};
}

// 보조 UI 문맥은 저장 경로를 열지 않는다. 이 초안만 한 번 서버의 로컬 preview로 보낸다.
export async function observeDelivery({page,calls},id,storage){
  const draft=id.toLowerCase()+"-review4-fixture",endpoint="https://alerts.example.invalid/hook";
  const snapshot=()=>["alert_deliveries","events"].map(k=>crypto.createHash("sha256").update(storage(k)).digest("hex"));
  const before=snapshot(),attempts=storage("alert_delivery_attempts");
  await page.locator('[data-vms-integrations="alerts"][data-state="ready"]').waitFor({state:"attached"});
  await page.locator("#alertDeliveryId").fill(draft);
  await page.locator("#alertDeliveryLabel").fill("review4 preview");
  await page.locator("#alertDeliveryEndpoint").fill(endpoint);
  await page.locator("#alertDeliveryDryRun").click();
  await page.waitForFunction(()=>document.getElementById("alertDeliveryDryRunResult").innerText.includes("attempt log recorded"));
  const writes=calls.filter(c=>c.method!=="GET"),[write]=writes;
  assert(writes.length===1 && write.path==="/ops/api/alerts/deliveries/dry-run" &&
    write.status===200 && write.method==="POST","unexpected delivery request");
  const body=write.request.postDataJSON(),p=await write.response.json();
  const bytes=storage("alert_delivery_attempts");
  assert(bytes.subarray(0,attempts.length).equals(attempts),"overwritten delivery log");
  const appended=bytes.subarray(attempts.length).toString().trim().split("\n").map(JSON.parse);
  assert(appended.length===1 && p.attempts.length===1 && stableJson(appended[0])===stableJson(p.attempts[0]),
    "missing exact attempt");
  const preview=await page.locator("#alertDeliveryPayloadPreview").innerText();
  const result=await page.locator("#alertDeliveryDryRunResult").innerText();
  assert(!JSON.stringify([p,preview,result]).includes(endpoint),"delivery endpoint disclosure");
  const [v]=p.payloadPreviews,[a]=appended;
  assert(p.payloadPreviews.length===1 && stableJson(v)===stableJson(a.payloadPreview),"wrong attempt preview");
  return {before,after:snapshot(),body,method:write.method,path:write.path,status:write.status,preview,result,
    payload:[p.schema,p.dryRun,p.externalDeliveryPerformed,p.eventPostPayloadChanged,p.audit.action,p.contract.separateFromEventPostPayload],
    target:[v.schema,v.deliveryId,v.label,v.kind,v.endpointMasked,v.payloadRedacted,v.body.endpoint,v.externalDeliveryPerformed,
      v.eventPostPayloadChanged,v.event.eventType,v.event.sourceId],eventId:v.event.eventId,
    attempt:[a.deliveryId,a.eventId,a.status,a.transport,a.dryRun,a.externalDeliveryPerformed,a.eventPostPayloadChanged,a.attemptedAtMs]};
}

// 주 조작 전에 생성한 사건만 채택한다. 파일과 응답에서 공개 필드만 뽑아 같은 화면의 행과 묶는다.
const eventKey=e=>[e.eventId,e.sourceId,e.streamId,e.channelId,e.startTime,e.updateTime,e.eventType,e.status];
const historyCases=new Set(["UI-054","SAFE-062"]);
const bundleCases=new Set(["UI-043","SAFE-050","UI-044"]);
const searchCases=new Set(["UI-039","SAFE-045","UI-044"]);
const similarCases=new Set(["UI-042","SAFE-048","UI-044"]);
function ownedRow(rows,key,value){
  const matches=rows.filter(r=>r[key]===value);
  assert(matches.length===1,"missing or duplicate "+key+" "+value);
  return matches[0];
}

export async function prepareIncidentScope(item,context,descriptor,put){
  const id=item.caseId,key=context.fixtureId,file=descriptor.eventStoragePath;
  const source=defaultPublishedSourceIdentity(descriptor);
  assert(context.snapshots.some(s=>s.path===path.resolve(file)),"missing EventRecord restore owner");
  assert(/^[a-z0-9-]+$/.test(key),"invalid event key");
  context.transientStateSeeded=true;
  const events=fs.existsSync(file)?fs.readFileSync(file,"utf8").split("\n").filter(Boolean).map(JSON.parse):[];
  const snapshot=()=>{
    const dir=fs.realpathSync(descriptor.artifactPaths.snapshots);
    assert(dir.startsWith(fs.realpathSync(descriptor.temporaryRoot)+path.sep),"foreign evidence directory");
    const name=path.join(dir,key+".ppm");
    fs.writeFileSync(name,"P3\n1 1\n255\n255 0 0\n",{mode:0o600,flag:"wx"});
    context.eventRecordFixtureArtifacts.push(name);
    return name;
  };
  const count=historyCases.has(id)||similarCases.has(id)?3:1;
  for(let i=0;i<count;i++){
    const eventId=i?key+"-related-"+i:key;
    assert(!events.some(e=>e.eventId===eventId),"existing fixture owner");
    const review=historyCases.has(id)?["confirmed","dismissed","needs-follow-up"][i]:"reviewing";
    const proof=id==="UI-059"||id==="UI-060";
    const created=seedEventRecordFixture(file,{eventId,sourceId:source.sourceId,streamId:source.streamId,status:"open",
      eventType:i===2&&similarCases.has(id)?"enter":"presence",scenarioName:i===2&&similarCases.has(id)?"other-scenario":key,metadata:{ruleId:"1"},
      snapshotPath:!i&&(bundleCases.has(id)||proof)?snapshot():"",clipPath:proof?"clips/"+eventId+".mp4":""});
    if(!i && (proof||bundleCases.has(id)))context.evidenceOrigin=mutationTextDigest(stableJson(created));
    const response=await put("/ops/api/events/reviews/"+eventId,{reviewStatus:review,classification:"unclassified",
      incidentId:"incident:"+eventId,incidentStatus:"new",note:"REVIEW4 "+eventId});
    assert(response.status===200,"missing seed review");
  }
}

async function releaseEvidence(page,target,seed){
  const actions=await page.locator('#eventRecordRows tr[data-event-semantic-event-id="'+target+'"] .event-evidence-actions [data-evidence-bundle]').evaluateAll((nodes,id)=>nodes.map(n=>({
    label:n.innerText.trim(),visible:n.checkVisibility(),args:JSON.parse(n.dataset.evidenceBundle),
    release:n.hasAttribute("data-release-safe-evidence-bundle")})).filter(a=>a.args.eventId===id && a.visible),target);
  const raw=ownedRow(actions,"release",false),safe=ownedRow(actions,"release",true);
  for(const a of [raw,safe])assert(Object.keys(a.args).length===(a.release?5:4) && a.args.snapshotPath===seed.snapshotPath && !a.args.clipPath && a.args.download==="1" &&
    a.args.releaseSafe===(a.release?"1":undefined),"different evidence file");
  const root="/lab/analysis/events/evidence/bundle",origin=new URL(page.url()).origin;
  const button=page.locator('#eventRecordRows tr[data-event-semantic-event-id="'+target+
    '"] .event-evidence-actions [data-evidence-bundle][data-release-safe-evidence-bundle]');
  assert(await button.count()===1 && await button.isVisible(),"ambiguous release action");
  // 제품의 발급 GET과 location 이동에서 발생한 다운로드만 소비한다.
  const [response,download]=await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname===root+"-token"),page.waitForEvent("download"),button.click()]);
  try{
    const request=response.request(),url=new URL(response.url()),args=safe.args;
    const matches=(params,expected)=>params.size===Object.keys(expected).length &&
      Object.entries(expected).every(([k,v])=>params.get(k)===v);
    assert(url.origin===origin && request.method()==="GET" && response.status()===200 &&
      matches(url.searchParams,args),"different release request");
    const grant=await response.json(),link=new URL(grant.bundleUrl,origin),expiresAtMs=Number(args.expiresAtMs);
    assert(grant.status==="event-evidence-bundle-token" && grant.releaseSafe===true && grant.token &&
      grant.expiresAtMs===expiresAtMs && grant.cleanupPolicy==="token-expiry-no-server-file" &&
      link.origin===origin && link.pathname===root && matches(link.searchParams,{...args,token:grant.token}) &&
      download.url()===link.href && !await download.failure(),"different release download");
    const chunks=[];let size=0;
    for await(const chunk of await download.createReadStream()){
      size+=chunk.length;
      assert(size<=1048576,"oversized release");
      chunks.push(chunk);
    }
    const bytes=Buffer.concat(chunks),digest=crypto.createHash("sha256").update(bytes).digest("hex");
    const [manifest]=inspectEvidenceBundle(bytes,"",{eventId:target,expiresAtMs,streamId:seed.streamId,channelId:seed.channelId,restricted:restrictedSnapshot(seed.snapshotPath)});
    return {labels:[raw.label,safe.label],restricted:restrictedSnapshot(seed.snapshotPath),digest,expiresAtMs,manifest,zip:bytes.toString("base64"),
      clicked:[target,"release-safe",request.method(),response.status(),expiresAtMs,digest]};
  }finally{await download.delete();}
}

export async function observeIncident(screen,id,target,events,eventPath,reviewStore,context){
  const {page,calls}=screen,route="/ops/api/events/reviews",seed=ownedRow(events,"eventId",target);
  if(bundleCases.has(id)||id==="UI-059"||id==="UI-060")
    assert(context.evidenceOrigin===mutationTextDigest(stableJson(seed)) &&
      context.eventRecordFixtureArtifacts.includes(seed.snapshotPath),"different prepared evidence owner");
  const row=async selector=>{
    const node=page.locator(selector);
    await node.waitFor({state:"visible"});
    assert(await node.count()===1,"ambiguous incident row");
    return node;
  };
  const selected=key=>row('[data-event-review-row][data-event-id="'+key+'"]');
  await selected(target);
  // UI-044의 정확한 시각 필터는 이웃 사건을 제외한다. 필터 적용 전 같은 대상의 목록을 먼저 관측한다.
  const adjacent={};
  if(similarCases.has(id)){
    const payload=await screen.reply(route);
    ownedRow(payload.records.map(v=>v.event),"eventId",target);
    const result=adjacent;
    const group=ownedRow(payload.similarIncidents.groups,"baseEventId",target);
    const node=await row('[data-similar-incident-group="'+target+'"]');
    result.similar={id:group.baseEventId,source:group.baseSourceId,related:group.related.map(q=>[q.eventId,q.score,q.explanationTerms]),
      shown:await node.locator("[data-similar-incident-related]").evaluateAll(nodes=>nodes.map(n=>[n.dataset.similarIncidentRelated,
        n.querySelector(".similar-incident-score").innerText,Array.from(n.querySelectorAll(".chip"),c=>c.innerText)]))};
    if(id==="UI-044"){
      const brief=ownedRow(payload.incidentBrief.briefs,"eventId",target);
      const node=await row('[data-incident-brief-card="'+target+'"]');
      result.details={title:brief.title,shown:await node.locator(".table-cell-main strong").innerText(),
        span:payload.timelineGraph.nodes.map(n=>[n.id,n.stage,n.title||n.id]),
        timeline:await page.locator("[data-incident-timeline-node]").evaluateAll(nodes=>nodes.map(n=>[
          n.dataset.incidentTimelineNode,n.dataset.stage,n.querySelector("strong").innerText]))};
    }
  }
  let first=0,params;
  if(searchCases.has(id)){
    // 먼저 설정한 제약과 실제 마지막 검색 요청의 값을 함께 읽는다.
    const controls=["RuleFilter","SourceFilter","StatusFilter","StartTime","EndTime","Input"];
    const values=["1",seed.streamId,"new",String(seed.startTime-1),String(seed.startTime+1),target];
    for(const [i,k] of controls.entries()){
      const input=page.locator("#opsIncidentSearch"+k);
      if(k==="Input")first=calls.length;
      if(k==="StatusFilter")await input.selectOption(values[i]);else await input.fill(values[i]);
    }
    await row('[data-incident-memory-hit="event-record:'+target+'"]');
    const call=calls.slice(first).findLast(r=>r.path===route && r.method==="GET" && r.status===200);
    const query=new URL(call.response.url()).searchParams;
    params=["ruleId","sourceId","incidentStatus","startTimeMs","endTimeMs","q"].map(k=>query.get(k));
  }
  const payload=await screen.reply(route,first),status=await screen.reply("/ops/api/events/status",first);
  const records=payload.records.map(v=>({...v,eventId:v.event.eventId}));
  const record=ownedRow(records,"eventId",target);
  const owner=await (await selected(target)).getAttribute("data-event-id");
  const result={target,owner,path:route,seed:eventKey(seed),detail:eventKey(record.event),
    source:eventKey(ownedRow(status.records.records,"eventId",target)),writes:calls.filter(c=>c.method!=="GET").length};
  if(id==="EVT-028"||id==="EVT-030"){
    const originals=fs.readFileSync(vlmObservationStoragePath(eventPath),"utf8").split("\n").filter(Boolean).map(JSON.parse);
    result.cards=[];
    for(const key of id==="EVT-030"?[target,target+"-related-1"]:[target]){
      const {vlmReview:v,event}=ownedRow(records,"eventId",key),e=v.explanation;
      const card=(await selected(key)).locator('[data-testid="ops-vlm-event-review-card"]');
      const actual=await card.evaluate(n=>[...Array.from(n.querySelectorAll(".badge-row .chip"),x=>x.innerText),
        ...["summary","eventExplanation","falsePositiveHints","operatorReviewQuestions"].map(k=>
          n.querySelector('[data-event-semantic-field="'+k+'"]').innerText)]);
      const fields=[e.summary||"VLM explanation pending",e.eventExplanation||"EventRecord evidence와 matching observation이 있으면 설명을 표시합니다.",
        "오탐: "+(e.falsePositiveHints.slice(0,2).join(" · ")||"오탐 힌트 없음"),
        "확인: "+(e.operatorReviewQuestions.slice(0,2).join(" · ")||"운영자 질문 없음")];
      const sidecars=originals.filter(o=>o.eventId===key).map(o=>[o.eventId,o.sourceId,o.observationId,
        mutationTextDigest(o.summary),mutationTextDigest(o.eventExplanation),o.falsePositiveHints.map(mutationTextDigest),
        o.operatorReviewQuestions.map(mutationTextDigest)]);
      assert(e.falsePositiveHints.length===1 && e.operatorReviewQuestions.length===1,"mixed observation hints");
      result.cards.push({key,event:eventKey(event),seed:eventKey(ownedRow(events,"eventId",key)),labels:actual.slice(0,4),
        sidecars,query:[v.eventId,v.observationStoreExists,v.observationQueryOk,v.observationError],
        flags:[v.eventRecordPresent,v.observationPresent,v.evidence.snapshotPathPresent,v.evidence.clipPathPresent],
        explanation:[e.summary,e.eventExplanation,e.falsePositiveHints[0],e.operatorReviewQuestions[0]].map(mutationTextDigest),
        displayed:actual.slice(4).map(mutationTextDigest),expected:fields.map(mutationTextDigest)});
    }
  }
  if(id==="EVT-037"){
    result.review=reviewFields(record.review);
    result.extra=["incidentId","incidentStatus","actionTarget","vlmAction","incidentAction"].filter(k=>Object.hasOwn(record.event,k));
  }
  if(historyCases.has(id)){
    result.history=[];
    for(const key of [target,target+"-related-1",target+"-related-2"]){
      const v=ownedRow(payload.operatorOutcomeMemory.items,"eventId",key);
      const card=await row('[data-operator-outcome-memory-event="'+key+'"]');
      result.history.push({key,sourceId:v.sourceId,state:v.currentOutcome,basis:v.reviewStateBasis,counts:v.outcomeCounts,
        audit:v.auditActionRefs,hint:v.deterministicHistoryHint.deterministicHistoryHint,
        review:ownedRow(records,"eventId",key).review.reviewStatus,
        badges:await card.locator(".badge-row .chip").allInnerTexts(),
        hints:await card.locator(".operator-outcome-memory-hint span").allInnerTexts()});
    }
  }
  if(id==="UI-059"||id==="UI-060"){
    const search=id==="UI-059",model=search?payload.eventEvidenceSearch:payload.replayTimeline;
    const v=ownedRow(model.items,"eventId",target);
    const card=await row((search?'[data-v300-event-evidence-card="':'[data-v310-replay-event="')+target+'"]');
    const cols=(css,fields)=>card.locator(css).evaluateAll((nodes,fields)=>nodes.map(n=>fields.map(k=>n.querySelector(k).innerText)),fields);
    const saved=ownedRow(reviewStore().toString("utf8").split("\n").filter(Boolean).map(JSON.parse),"eventId",target);
    const identity=q=>[q.eventId,q.reviewStatus,q.incidentId,q.incidentStatus,q.classification,q.updatedAtMs];
    const frame=seed.snapshotPath;
    assert(path.basename(frame)===target+".ppm" && fs.readFileSync(frame,"utf8")==="P3\n1 1\n255\n255 0 0\n",
      "different evidence file");
    const facts=q=>[q.scenarioName,q.metadata?.ruleId,q.endTime,q.preEventMs,q.postEventMs,q.snapshotPath,q.clipPath];
    assert(JSON.stringify(facts(record.event))===JSON.stringify(facts(seed)),"wrong event storage");
    result.panel={stored:identity(saved),confirmed:identity(record.review),facts:facts(seed),type:v.eventType,
      evidence:search?[v.scenario,v.featureRevision,v.evidenceRefs]:v.evidenceManifestPath,
      id:v.eventId,source:v.sourceId,header:await card.locator(".table-cell-main span").innerText(),review:v.reviewState,
      timeline:search?v.evidenceTimeline:v.timelinePoints,
      points:await cols(search?"[data-v300-evidence-phase]":"[data-v310-replay-phase]",["span","strong","p"])};
    if(search)Object.assign(result.panel,{indexed:model.featureSearchIndexBacked,reasons:v.featureReasons,retry:v.retryActions,
      pin:v.pinStatus,retention:v.retentionStatus,shown:await cols("[data-v300-feature-reason]",["strong","span"]),
      states:await card.locator(".v300-retention-status-grid span").allInnerTexts()});
    else Object.assign(result.panel,{artifacts:["eventFrame","representativeImage","frameBundle","encodedClip"].map(k=>v[k]),
      shown:await cols("[data-v310-replay-artifact]",["strong","span","small"]),mapping:v.frameRefPtsMapping,
      note:await card.locator("p.ops-rule-note").innerText()});
  }
  if(searchCases.has(id)){
    const model=payload.memorySearch,hit=ownedRow(model.hits,"documentId","event-record:"+target);
    const node=await row('[data-incident-memory-hit="'+hit.documentId+'"]');
    result.search={params,query:model.query,hit,provider:model.modelProviderDependency,viewer:model.viewerClientExposureAdded,
      terms:await node.locator('[data-event-semantic-field="matchedTerms"]').allInnerTexts(),
      fragments:await node.locator(".incident-memory-fragments p").allInnerTexts(),marks:await node.locator("mark").allInnerTexts()};
  }
  Object.assign(result,adjacent);
  if(bundleCases.has(id))result.release=await releaseEvidence(page,target,seed);
  result.forbidden=await restrictedScreen(page,[]);
  return result;
}

// 주 화면을 소유한 브라우저 응답만 표시 근거로 사용한다. 재조회는 직접 관측과 별개다.

// 준비한 사건·검토·후보를 조작 전후 별도로 읽는다. 다른 사건의 첫 행을 대신 쓰지 않는다.
export function verifyPreparedReview(eventId,input,saved,persisted,confirmed){
  assert(input.reviewStatus==="reviewing" && input.classification==="unclassified","invalid review fixture input");
  assert(Number.isSafeInteger(persisted?.updatedAtMs)&&persisted.updatedAtMs>0,"missing review revision");
  for(const row of [saved,persisted,confirmed])
    assert(row?.eventId===eventId && row.reviewStatus==="reviewing" && row.classification==="unclassified" &&
      row.updatedAtMs===persisted.updatedAtMs,"different prepared review");
}

function decisionSource(descriptor,target,kind,reviews){
  const file=descriptor.eventStoragePath;
  const rows=p=>fs.readFileSync(p,"utf8").split("\n").filter(Boolean).map(JSON.parse);
  const event=ownedRow(rows(file),"eventId",target);
  const result={eventId:target,sourceId:event.sourceId,time:event.updateTime,event:mutationTextDigest(stableJson(event))};
  if(kind==="graph")result.graphTime=event.timestampMs??event.createdAtMs??event.receivedAtMs??0;
  if(kind==="handoff")return result;
  const review=ownedRow(reviews(),"eventId",target);
  const obs=ownedRow(rows(vlmObservationStoragePath(file)),"eventId",target);
  assert(review.reviewStatus==="reviewing" && review.classification==="unclassified" &&
    obs.sourceId===event.sourceId && obs.ruleSuggestion.candidateId===vlmRuleSuggestionCandidateId(target),"wrong stored decision");
  return {...result,updated:review.updatedAtMs,summary:obs.summary,review:mutationTextDigest(stableJson(review)),
    observation:mutationTextDigest(stableJson(obs))};
}

export async function observeDecision(screen,id,origin,read,visit){
  const {page,calls}=screen,kind=decisionCases.get(id),key=origin.eventId,route="/ops/api/events/reviews";
  const one=async selector=>{
    const node=page.locator(selector);
    await node.waitFor({state:"visible"});
    assert(await node.count()===1,"duplicate decision owner");
    return node;
  };
  const eventRow='[data-event-review-row][data-event-id="'+key+'"]';
  await one(eventRow);
  const search=kind==="summary"?registeredExactCase(id).actions.find(a=>a.kind==="fill-control").value:null;
  if(search){
    assert(await page.locator("#opsIncidentSearchInput").inputValue()===search,"different primary search");
    await one('[data-vlm-summary-candidate-event="'+key+'"]');
  }
  const result=await screen.reply(route);
  const response=calls.findLast(c=>c.path===route&&c.method==="GET"&&c.status===200);
  const url=new URL(response.response.url());
  assert(url.pathname===route&&(!search||url.searchParams.get("q")===search),"wrong case query");
  const when=Date.now(),first=decisionCells(id,origin,result,when);
  const displayed=[];
  for(const [css] of first){
    const nodes=page.locator(css);
    await nodes.first().waitFor({state:"visible"});
    displayed.push([css,await nodes.evaluateAll(nodes=>nodes.map(node=>{
      if(!node.checkVisibility())throw Error("hidden decision");
      return node.innerText;
    })).then(values=>values.map(panelCell))]);
  }
  const outcome={path:route,method:response.method,query:url.search,first,displayed,evidence:decisionEvidence(id,origin,result,when)};
  if(kind!=="handoff"){
    outcome.reviewFields=[];
    for(const field of ["reviewStatus","classification"]){
      const select=await one(eventRow+' select[data-event-review-field="'+field+'"]');
      outcome.reviewFields.push(await select.inputValue());
    }
  }
  if(kind==="approval"){
    const anchor=await one('[data-approval-gated-rule-draft-event="'+key+'"] [data-approval-gated-rule-draft-route]');
    const href=await anchor.getAttribute("href");
    assert(href==="/ops/rules?draftEventId="+key+"&whatIfPreview=1&approvalDraft=1&approvalState=approval-required","other approval route");
    outcome.draft=await visit(href,async({page})=>{
      const card=page.locator(".ops-approval-gated-rule-draft-card");
      await card.waitFor({state:"visible"});
      return [await card.getAttribute("data-approval-state"),await card.locator("strong").first().innerText(),
        ...await card.locator(".badge-row .chip").allInnerTexts()];
    });
  }
  if(kind==="form"){
    outcome.draft=await visit("/ops/rules",async view=>{
      const candidates=(await view.reply("/ops/api/vlm/rule-suggestion-drafts")).sourceCandidateReport.candidates;
      const selected=ownedRow(candidates,"eventId",key),s=selected.ruleSuggestion;
      assert(s.manualReviewRequired && s.autoApply===false && s.candidateId===vlmRuleSuggestionCandidateId(key),"foreign draft");
      const card=view.page.locator('[data-vlm-rule-draft-card="'+candidates.indexOf(selected)+'"]');
      assert((await card.locator(".chip").allInnerTexts())[1]===key,"wrong draft row");
      // 주 조작에서 이미 적용한 초안을 판독한다. 별도 클릭은 잘못된 선택을 가린다.
      await view.page.waitForFunction(key=>document.getElementById("opsRulesStatus").textContent.includes(key),key);
      const values=[];
      for(const control of ["TypeSelect","ConfidenceInput","MinDurationInput","LineDirectionSelect"])
        values.push(await view.page.locator("#opsEventRule"+control).inputValue());
      return [selected.eventId,...values];
    });
  }
  const latest=(await read("GET",route+url.search,null)).json;
  outcome.confirmed=decisionCells(id,origin,latest,Date.now());
  outcome.denied=(await read("GET",route,null,[403],{roleOverride:"viewer",freshRole:true})).status;
  outcome.writes=calls.filter(c=>c.method!=="GET").length;
  return outcome;
}


export async function observeOperation(screen,id,read){
  const {page,calls}=screen,{route:path,panel,attr}=operationPanel(id);
  const identity=await page.evaluate(async()=>await (await fetch("/auth/whoami")).json());
  const body=await screen.reply(path);
  const cellsFor=async (scope,key=attr)=>{
  const target=page.locator(scope+" > ["+key+"]");
  await target.first().waitFor({state:"visible"});
  const cells=await target.evaluateAll((nodes,key)=>nodes.map(node=>{
    const parts=Array.from(node.children);
    if(!node.checkVisibility() || parts.map(el=>el.tagName).join()!=="STRONG,SPAN,SMALL" ||
       parts.some(el=>!el.checkVisibility() || el.children.length) ||
       Array.from(node.childNodes).some(n=>n.nodeType===3 && n.textContent.trim()))throw Error("invalid operation cells");
    return [node.getAttribute(key),...parts.map(n=>n.innerText)];
  }),key);
  return cells.map(row=>row.map(panelCell));
  };
  const shown=await cellsFor(panel);
  const response=calls.findLast(c=>c.path===path && c.status===200);
  assert(identity.authenticated && identity.role==="operator" && response,"missing operation owner");
  const current=(await read("GET",path,null)).json;
  const reply=operationRows(id,body),confirmed=operationRows(id,current);
  const {field}=operationPanel(id),model={schema:body.schema,ok:body.ok,boundaries:body.boundaries,[field]:body[field]};
  for(const key of ["impactPreview","blockers","handoffMapEntries","simulationHandoffMapEntries","exportHandoffMapEntries","simulationResultEnvelope","reidAssistRuntimeGate","reidAssistDecisionSummary","fieldEvidenceBridgeDecisionSummary",
    "fieldConnectorEvidencePackageRoute","fieldEvidenceIntakeRoute","fieldEvidenceAttachmentRoute"])if(Object.hasOwn(body,key))model[key]=body[key];
  // 같은 dashboard 진입에서 조합된 입력만 사용한다. 부속 응답이 없으면 다른 실행의 API로 대체하지 않는다.
  const inputs=id==="UI-088"?[
    ["live-operations/simulation/input-pack","simulationInputPackItems"],
    ["live-operations/simulation/impact-diff","sourceRuleImpactDiffs"],
    ["live-operations/simulation/safe-apply-readiness","safeApplyReadinessItems"]
  ]:id==="UI-095"?[
    ["site-operations/health-rollup","siteHealthRollup"],
    ["site-operations/impact-graph","siteImpactGraphNodes"],
    ["site-operations/runbook-instance-ledger","runbookInstanceLedgerEntries"],
    ["site-operations/approval-ticket-workflow","approvalTicketWorkflowItems"]
  ]:[];
  for(const [suffix,key] of inputs){
    const other=await screen.reply("/ops/api/"+suffix);
    assert(other.ok && Array.isArray(other[key]) && other[key].length,"missing workspace "+key);
    model[key]=other[key];
  }
  if(id==="UI-081"){
    const graph=await screen.reply("/ops/api/live-operations/graph");
    const plan=await screen.reply("/ops/api/live-operations/command-plan");
    const reviews=await screen.reply("/ops/api/events/reviews");
    const review=(reviews.items||reviews.reviews||reviews.records?.records||[])[0]||{};
    const h=review.selectedDetail?.incidentCommandHandoff||review.incidentCommandHandoff||{};
    model.graphNodes=graph.graphNodes.map(({type,sourceId,id,label,summary})=>({type,sourceId,id,label,summary}));
    model.flow={reviewId:review.eventId||review.id,drillRoute:graph.continuityDrillRoute,
      handoff:{sourceCause:h.sourceCause,sourceCauseEvidence:h.sourceCauseEvidence,operatorNextAction:h.operatorNextAction,
        continuityDrillCandidate:h.continuityDrillCandidate},
      impact:graph.viewerSafeImpactSummary||graph.liveOperationsGraphSummary?.clientImpactSummary||
        plan.commandPlanSummary?.clientImpactSummary||body.impactPreview?.summary||"viewer-safe impact summary pending"};
  }
  // 대상 행, 하위 셀과 선행 자료의 소유자를 구분한다. 주 화면의 잘린 문자열로 재조회를 대체하지 않는다.
  const live="/ops/api/live-operations/",sim=live+"simulation/",site="/ops/api/site-operations/",act="/ops/api/actions/";
  const source=async(route,key,fields)=>{
    const doc=await screen.reply(route);
    assert(Array.isArray(doc[key]),"missing operations input "+key);
    return doc[key].map(row=>Object.fromEntries(fields.split(" ").filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]])));
  };
  const projection=()=>source(site+"source-registry-projection","siteRegistryProjection","siteId sourceGroup sourceIds viewIds");
  const graph=()=>source(site+"impact-graph","siteImpactGraphNodes","nodeId nodeType siteId sourceGroup sourceId viewerSafeImpactSummary");
  const impacts=()=>source(sim+"impact-diff","sourceRuleImpactDiffs","candidateId candidateType sourceId diffId beforeState afterState sourceHealthDiff eventRiskDiff clientImpactDiff");
  const attachments=()=>source(site+"field-evidence-attachment","fieldEvidenceAttachments",
    "fieldEvidenceAttachmentId siteId sourceGroup sourceId bridgeKind evidenceRefs conditionRefs redactedFieldEvidence fieldSmokeStatus");
  if(id==="UI-102"){
    const approval=await screen.reply(act+"approval-decision-gate"),preflight=await screen.reply(act+"readiness-preflight");
    const sourcePilot=await screen.reply(act+"source-recheck-pilot");
    model.flow=[body.actionRequestLedgerContract.idempotencyKey,approval.approvalDecisionGate.reason,
      preflight.readinessPreflight.defaultReadinessState,sourcePilot.sourceRecheckActionPilot.pilotCandidate];
  }
  if(["UI-085","UI-092","UI-095","UI-097","UI-098","UI-099","UI-100","UI-101","UI-102","UI-106"].includes(id)){
    for(const key of [field,"handoffMapEntries","simulationHandoffMapEntries","exportHandoffMapEntries","actionRequestLedgerContract"])
      assert(stableJson(current[key])===stableJson(body[key]),"different operation readback "+key);
  }
  const details={},gates={};
  for(const name of Object.keys(operationDetails(id,model)))details[name]=await cellsFor(...("#dash"+name).split("/"));
  for(const name of Object.keys(gateCells(id,body))){
    const text=page.locator("#dash"+name);
    await text.waitFor({state:"visible"});
    gates[name]=(await text.innerText()).trim();
  }
  assert(stableJson(operationDetails(id,{...model,...current}))===stableJson(details)&&stableJson(gateCells(id,current))===stableJson(gates),
    "different operation subpanel");
  let refs;
  if(id==="UI-085"){
    const plans=await screen.reply("/ops/api/live-operations/command-plan");
    refs={plans:plans.commandPlanCandidates.slice(0,8).map(p=>p.candidateId),
      drills:await source(live+"drill-run-ledger","drillRunLedgerEntries","drillRunId"),
      intake:await source(live+"field-evidence-intake","fieldEvidenceIntakeRecords","evidenceId executionStatus"),
      nodes:await source(live+"graph","graphNodes","nodeType nodeId sourceId")};
  }else if(id==="UI-092"){
    const contract=await screen.reply(sim+"run-contract");
    refs={run:contract.simulationRunSchema.simulationRunId,result:contract.simulationResultEnvelope,
      inputs:await source(sim+"input-pack","simulationInputPackItems","inputId sourceRoute"),
      ledger:await source(sim+"run-ledger","simulationRunLedgerEntries","simulationRunId"),
      dry:await source(sim+"command-plan-dry-run","commandPlanDryRunResults","resultId"),
      diffs:await impacts(),ready:await source(sim+"safe-apply-readiness","safeApplyReadinessItems","candidateId readinessId blockers readinessState operatorApprovalRequired fieldEvidenceRequired"),
      what:await source(sim+"rule-va-what-if-replay-pack","whatIfReplayCandidates","whatIfReplayId"),
      previews:await source(sim+"client-notice-preview","clientNoticePreviewItems","noticePreviewId")};
  }else if(id==="UI-097"){
    refs={sites:await projection(),graph:await graph(),diffs:await impacts(),
      dry:await source(sim+"command-plan-dry-run","commandPlanDryRunResults","sourceId candidateId candidateType"),
      ready:(await read("GET",site+"cross-site-safe-apply-readiness",null)).json.crossSiteSafeApplyReadinessItems};
  }else if(id==="UI-106"){
    refs=await attachments();
  }else if(id==="UI-090"){
    const dry=await screen.reply("/ops/api/live-operations/simulation/command-plan-dry-run");
    refs=dry.commandPlanDryRunResults.map(({candidateId,candidateType,sourceId})=>({candidateId,candidateType,sourceId}));
  }else if(id==="UI-098"||id==="UI-099"){
    const runs=await screen.reply("/ops/api/site-operations/runbook-instance-ledger");
    const tickets=await screen.reply("/ops/api/site-operations/approval-ticket-workflow");
    refs={runs:runs.runbookInstanceLedgerEntries.map(({runbookId,siteId,sourceGroup,status,statusHistory,evidenceRefs})=>({runbookId,siteId,sourceGroup,status,statusHistory,evidenceRefs})),
      tickets:tickets.approvalTicketWorkflowItems.map(({approvalTicketId,runbookId,siteId,sourceGroup,status})=>
        ({approvalTicketId,runbookId,siteId,sourceGroup,status}))};
    if(id==="UI-098"){
      const intake=await screen.reply(operationPanel("UI-086").route);
      refs.intake=intake.fieldEvidenceIntakeRecords;
      refs.bridges=refs.intake.map(p=>p.bridgeKind);
      refs.conditions=intake.fieldEvidenceExecutionConditions;
    }else{
      const evidence=await screen.reply(operationPanel("UI-098").route);
      const previews=await screen.reply(operationPanel("UI-096").route);
      refs.attachments=evidence.fieldEvidenceAttachments.map(({siteId,sourceGroup,sourceId,fieldEvidenceAttachmentId})=>({siteId,sourceGroup,sourceId,fieldEvidenceAttachmentId}));
      refs.notices=previews.clientNoticeBySiteViewGroupItems.map(({siteId,sourceGroup,viewGroup,noticePreviewId,evidenceRefs,deliveryQueueState,deliveryState})=>
        ({siteId,sourceGroup,viewGroup,noticePreviewId,evidenceRefs,deliveryQueueState,deliveryState}));
    }
  }else if(id==="UI-100"){
    refs={pilots:await source(site+"limited-safe-execution-pilot","limitedSafeExecutionPilotActions",
      "siteId sourceGroup sourceId pilotActionId actionKind sourceRecheckRef noticeQueueRef pilotExecutionStatus evidenceRefs"),
      packs:(await read("GET",site+"simulation-input-pack",null)).json.siteSimulationInputPackItems,
      graph:await graph(),diffs:await impacts(),
      notices:await source(site+"client-notice-by-site-view-group","clientNoticeBySiteViewGroupItems","siteId sourceGroup noticePreviewId")};
  }else if(id==="UI-101"){
    refs={sites:await projection(),attachments:await attachments(),
      runs:await source(site+"runbook-instance-ledger","runbookInstanceLedgerEntries","runbookId runbookTemplateId candidateId siteId sourceGroup evidenceRefs"),
      tickets:await source(site+"approval-ticket-workflow","approvalTicketWorkflowItems","approvalTicketId runbookId runbookTemplateId candidateId siteId sourceGroup reviewer reason evidenceRefs"),
      outcomes:await source(site+"outcome-reconciliation","outcomeReconciliationItems",
        "siteId sourceGroup reconciliationId preSimulationRef postExecutionRef reconciliationStatus pendingReason evidenceRefs")};
  }else if(id==="UI-096"){
    const projection=await screen.reply(operationPanel("UI-095").route);
    operationRows("UI-095",projection);
    refs=projection.siteRegistryProjection.map(({siteId,sourceGroup,viewGroups,viewIds})=>({siteId,sourceGroup,viewGroups,viewIds}));
  }
  const denied=(await read("GET",path,null,[403],{roleOverride:"viewer",freshRole:true})).status;
  return {path,panel,attr,origin:new URL(page.url()).pathname,method:response.method,role:identity.role,
    reply,confirmed,shown,model,details,gates,refs,denied,writes:calls.filter(c=>c.method!=="GET").length};
}

// Ops의 같은 사건에 한해 검색 후보에도 원래 요약 한 문단이 표시된다.
// 검토 질문·오탐 힌트, 다른 사건, viewer 노출에는 예외를 적용하지 않는다.
export function outsideReviewText({values,displays,query,wrapper}){
  const copy=document.body.cloneNode(true);
  for(const node of copy.querySelectorAll('script,style'))node.remove();
  const cards=Array.from(copy.querySelectorAll('[data-testid="ops-vlm-event-review-card"]'));
  const fields=["summary","eventExplanation","falsePositiveHints","operatorReviewQuestions"];
  const rows=Array.from(copy.querySelectorAll("#opsVlmSummaryCandidateRows > article.vlm-summary-candidate-card > p:not(.form-note)"));
  const candidates=wrapper?.sourceCandidateReport?.candidates;
  const manual=wrapper?.opsOnly===true && wrapper.manualReviewRoute==="/ops/events" &&
    wrapper.contract?.viewerClientExposureAdded===false && wrapper.query===query && query && Array.isArray(candidates);
  for(const {owner,sourceId,summary,expected} of displays){
    const card=cards.find(c=>c.closest("[data-event-review-row]")?.dataset.eventId===owner);
    fields.forEach((key,i)=>{
      const node=card?.querySelector(':scope > [data-event-semantic-field="'+key+'"]');
      if(node && node.textContent===expected[i])node.remove();
    });
    if(!manual || !summary || !sourceId)continue;
    const matches=candidates.filter(c=>c.eventId===owner);
    if(matches.length===1 && matches[0].sourceId===sourceId && matches[0].summary===summary){
      const paragraph=rows.find(p=>p.parentElement.dataset.vlmSummaryCandidateEvent===owner &&
        p.parentElement.dataset.eventSemanticEventId===owner && p.textContent===summary);
      paragraph?.remove();
    }
  }
  return values.filter(v=>typeof v==="string" && v.trim() && copy.textContent.includes(v)).length;
}

export async function observeScope(item,context,browser,observed,{descriptor,requestEndpoint,scopeRuntimeViewerToViews,freshRoleStorageState,roleSecrets,reviewBytes}){
  const id=item.caseId,group=scopeScreens.get(id),auth=descriptor.auth;
  const base=String(auth.defaultViewId),registry=descriptor.registrySeedPayloadPaths;
  const request=(method,path,payload,statuses=[200],options={})=>
    requestEndpoint(method,path,payload,item,context,statuses,options);
  const get=async path=>(await request("GET",path,null)).json;
  const mutation=observed.semanticReadback.observation.runtimeMutationReadback;
  const result=await browser.readCaseScreens(async(main,visit)=>{
    const role=await main.page.evaluate(async()=>await (await fetch("/auth/whoami")).json());
    assert(role.authenticated && role.username===auth.usernames[item.accountRole],"primary principal changed");
    const r={id,role:role.role,route:new URL(main.page.url()).pathname,action:observed.action.correlationId,
      forbidden:await restrictedScreen(main.page)};
    const viewer=(target,blocked)=>observeAssignedDashboard({file:auth.usersFile,
      assign:scopeRuntimeViewerToViews,username:auth.usernames.viewer,
      login:(ids,disabled)=>freshRoleStorageState("viewer",id+"-assigned",ids,disabled),visit,
      assigned:target!==base?[base,target]:blocked && id!=="SRC-023"?[base,blocked]:[base],target,blocked});
    if(group==="home"){
      const home=main.page.locator('[data-testid="ops-home-page"]');
      r.home=[await home.count(),await home.isVisible(),await main.page.locator("[data-client-action-control]").count()];
    }
    if(group==="decisions"){
      const target=context.fixtureId,kind=decisionCases.get(id);
      const current=()=>decisionSource(descriptor,target,kind,()=>reviewBytes("event_reviews").toString("utf8").split("\n").filter(Boolean).map(JSON.parse));
      const origin=current(),before=mutationTextDigest(stableJson(origin));
      assert(before===context.decisionOrigin,"stale decision fixture");
      const open=(route,fn)=>route===r.route?fn(main):visit(context.primaryRoleStatePath,route,fn);
      const decision=await open("/ops/events",p=>observeDecision(p,id,origin,request,open));
      if(id==="UI-046")decision.link=main.draftLink;
      r.decision={...decision,target,before,after:mutationTextDigest(stableJson(current()))};
    }
    if(group==="operations"){
      const readPanel=async screen=>{
        await dashboardTarget(screen.page,operationPanel(id).panel);
        return observeOperation(screen,id,request);
      };
      r.operation=r.route==="/ops/dashboard"?await readPanel(main):
        await visit(context.primaryRoleStatePath,"/ops/dashboard",readPanel);
    }
    if(group==="incidents"){
      const events=fs.readFileSync(descriptor.eventStoragePath,"utf8").split("\n").filter(Boolean).map(JSON.parse);
      r.incident=await visit(context.primaryRoleStatePath,"/ops/events",p=>observeIncident(p,id,context.fixtureId,events,descriptor.eventStoragePath,()=>reviewBytes("event_reviews"),context));
    }
    if(group==="trend")r.trend=await visit(context.primaryRoleStatePath,"/ops/dashboard",observePageTrend);
    if(group==="delivery"){
      const store=k=>k==="events"?(fs.existsSync(descriptor.eventStoragePath)?fs.readFileSync(descriptor.eventStoragePath):Buffer.alloc(0)):
        reviewBytes(k);
      r.preview=await visit(context.primaryRoleStatePath,"/ops/events",screen=>observeDelivery(screen,id,store));
    }
    if(group==="rules"){
      // 보조 페이지의 임시 draft와 중복 행은 원래 주 조작과 저장소에 영향을 주지 않는다.
      Object.assign(r,await visit(context.primaryRoleStatePath,"/ops/rules",
        screen=>observeRulePanel(screen,id,context.generatedRule,context.duplicateConflict)));
    }
    if(group==="vlm")Object.assign(r,await observeVlmPanel(main,id,
      callback=>visit(context.primaryRoleStatePath,"/ops/vlm",callback)));
    if(r.display && (id==="UI-028"||id==="UI-030")){
      const records=readJson(registry.analysis).vlmProfiles;
      for(const row of r.display){
        const p=ownedRow(records,"id",row.id);
        row.saved=[p.id,p.model,p.promptProfile.id,p.promptProfile.language,p.activation.status,p.activation.enabled,
          p.evaluation.status,p.evaluation.candidateId??null,p.evaluation.dimensions??{},p.activation.fallbackProfileId||p.activation.disabledReason||"-",
          p.selectedOptionId,p.provider,p.runtime];
      }
    }
    if(group==="channel"){
      const target=mutation?.fixtureId||base;
      const readPair=async()=>({sources:(await get("/ops/api/sources")).sources.map(sourceFields),
        views:(await get("/ops/api/views")).views.map(viewFields)});
      const listed=await readPair();
      Object.assign(r,{target},listed,await channelScreen(main,target));
      if(mutation){
        const saved=(key,field,project)=>{
          const rows=readJson(registry[key])[key].filter(row=>row[field]===target);
          assert(rows.length===1,"missing saved channel");
          return project(rows[0]);
        };
        r.stored={source:saved("sources","sourceId",sourceFields),view:saved("views","viewId",viewFields)};
      }
      if(id==="SRC-066"){
        const before=[registry.sources,registry.views].map(sha256FileOrMissing);
        const bad=buildOnvifPairPayload(item,target);
        bad.publishedView.sourceId=base;
        r.rejection=(await request("PUT","/ops/api/onvif/channels/"+target,bad,[400])).status;
        r.atomicUnchanged=stableJson(await readPair())===stableJson(listed) &&
          stableJson(before)===stableJson([registry.sources,registry.views].map(sha256FileOrMissing));
      }
      if(id==="SRC-017"){
        // 같은 viewer의 원래 배정에서는 방금 만든 대상에 접근할 수 없다.
        const path="/client/api/views/"+target+"/dashboard";
        r.unassigned={path,status:(await request("GET",path,null,[403],{roleOverride:"viewer",freshRole:true})).status};
      }
      if(id==="SRC-017" || context.blockedView){
        if(context.blockedView)r.blocked=context.blockedView;
        r.viewer=await viewer(target,r.blocked);
      }
    }
    if(group==="account"){
      const target=mutation?.fixtureId||auth.usernames.viewer;
      const records=readJson(auth.usersFile).users;
      const user=records.find(v=>v.username===target);
      const secrets=records.flatMap(u=>[u.passwordHash,...(u.passwordHistory||[])]).concat(Object.values(roleSecrets.roles));
      Object.assign(r,await accountScreen(main,target,user,secrets));
      if(!mutation)r.viewer=mutationTextDigest(auth.usernames.viewer);
      else{
        const create=id==="AUTH-018",path="/ops/api/users",before=sha256FileOrMissing(auth.usersFile);
        const method=create?"POST":"PUT";
        const rejection=await request(method,create?path:path+"/"+target,{username:target,displayName:"Rejected",
          role:"viewer",scopes:["ops:read"],enabled:true},[400]);
        const after=(await get(path)).users.find(u=>u.username===target);
        r.reject={method,target:mutationTextDigest(target),status:rejection.status,
          unchanged:before===sha256FileOrMissing(auth.usersFile) && stableJson(accountFields(after))===stableJson(r.account)};
      }
    }
    if(group==="health"){
      Object.assign(r,await readSourceDisplay(id,main));
      if(id==="SRC-012"){
        const mapping=(await get("/ops/api/views")).views.find(v=>v.viewId===base);
        const listed=(await get("/ops/api/sources")).sources.find(s=>s.sourceId===mapping.sourceId);
        r.target=base;r.source=listed.sourceId;r.viewSource=mapping.sourceId;r.kind=listed.kind;
        const sample=async()=>{
          const h=(await get("/ops/api/source-health")).sourceHealth.find(x=>x.sourceId===r.source);
          return {id:h.sourceId,status:h.status,reason:h.reason};
        };
        const first=await sample();
        const dashboard=await visit(context.primaryRoleStatePath,"/ops/dashboard",async p=>{
          await dashboardTarget(p.page,"#dashIncidentTimeline");
          const body=await p.reply("/ops/api/source-health");
          const h=body.sourceHealth.find(x=>x.sourceId===r.source);
          const label=({offline:"오프라인",stale:"지연",connecting:"연결 중",live:"수신"})[h.status];
          const population=body.sourceHealth.map(s=>[s.sourceId,s.status]);
          const shown=body.sourceHealth.filter(s=>s.status!=="live").slice(0,3).includes(h);
          const text=shown?"소스 #"+r.source+" "+label:
            "영상 수신 "+population.filter(([,s])=>s==="live").length+"/"+population.length;
          if(!shown)await dashboardTarget(p.page,"#dashRootCauseBadges");
          const panel=p.page.locator(shown?'#dashIncidentTimeline [data-incident-unit="source-health"] strong':
            '#dashRootCauseBadges .chip [data-ops-diagnostic-language=ko]').filter({hasText:text});
          await panel.first().waitFor({state:"visible"});
          return {population,dashboard:(await panel.count())===1,visibleStatus:h.status,caption:await panel.first().textContent()};
        });
        r.viewer=await viewer(base);
        r.ops={...first,...dashboard,sampled:mutationTextDigest(stableJson(first)),
          confirmed:mutationTextDigest(stableJson(await sample()))};
      }
    }
    if(group==="client" || group==="resolution-digest"){
      const assignedViews=role.scopes.filter(scope=>scope.startsWith("view:read:")).map(scope=>scope.slice("view:read:".length));
      const sources=readJson(registry.sources).sources;
      const notes=reviewBytes("event_reviews").toString("utf8").split("\n").filter(Boolean).map(JSON.parse);
      const privateValues=[...sources.flatMap(s=>[s.file,s.httpUrl,s.rtspUrl,s.whepUrl]),
        ...notes.flatMap(n=>[n.note,n.operatorNote,n.reviewNote])].filter(v=>typeof v==="string" && v.length);
      if(group==="resolution-digest"){
        const path="/client/api/views/"+base+"/events", data=await main.reply(path);
        const selector='[data-testid="client-safe-resolution-digest"]';
        const read=await readLiveDigestDisplay(main,selector,"resolutionDigest",base,data,privateValues,assignedViews);
        const closed=data.events.resolutionDigest.digestItems.some(x=>x.resolutionStatus==="closed" && x.timelineHint==="closed event");
        const fingerprint=row=>mutationTextDigest(stableJson({states:row.states,headline:row.headline,meta:row.meta}));
        r.resolution={path,target:data.view.viewId,assigned:read.selected,count:read.rows.length,closed,language:read.lang,
          allowed:[...read.allowed].sort(),scopes:[...assignedViews].sort(),
          displayed:read.rows.map(fingerprint),items:data.events.resolutionDigest.digestItems.map(item=>
            fingerprint(expectedLiveDigestRow("resolutionDigest",item,read.lang,read.zone)))};
      }else{
        r.target=base;
        const readClient=(screen,name)=>clientStatus(screen,name,base,privateValues,assignedViews);
        const visitClient=name=>visit(context.primaryRoleStatePath,"/client/"+name+"#view="+base,screen=>readClient(screen,name));
        r.pages=[id==="UI-072"?await readClient(main,"live"):await visitClient("events")];
        for(const name of id==="UI-072"?["dashboard","events"]:["dashboard"]){
          r.pages.push(await visitClient(name));
        }
      }
    }
    if(group==="event")Object.assign(r,await readEventScreen(id,main,context));
    if(group==="provider"){
      const read=async screen=>{
        const {page}=screen;
        const response=await screen.reply(providerRoute);
        await page.locator("#add-channel").click();
        const kind=page.locator("#channel-form [name=kind]");
        await kind.selectOption("onvif");
        const gate=page.locator('[data-testid="onvif-credential-gate"]');
        await gate.waitFor();
        await page.waitForFunction(()=>document.querySelector("#onvifCredentialGateStatus")?.textContent.startsWith("providerReadiness:"));
        const tool=page.locator('[data-testid="onvif-probe-draft-tool"]');
        await tool.waitFor({state:"attached"});
        const secretInputs=await tool.evaluate(n=>Array.from(n.querySelectorAll("input,textarea,select")).filter(
          e=>e.type==="password"||/password|username|authorization|secret|credential/i.test(e.name+" "+e.id)).length);
        return {provider:response,path:providerRoute,status:200,selection:await kind.inputValue(),secretInputs,
          writes:screen.calls.filter(c=>c.method!=="GET").length,
          gate:await gate.locator("#onvifCredentialGateStatus").innerText(),badges:await gate.locator(".chip").allTextContents()};
      };
      Object.assign(r,id==="UI-047"?await read(main):await visit(context.primaryRoleStatePath,"/ops/sources",read));
      r.viewer=(await request("GET",providerRoute,null,[403],{roleOverride:"viewer",freshRole:true})).status;
    }
    if(group==="diagnostics" || ["vlm","delivery","incidents","trend"].includes(group) || id==="UI-032"){
      const restricted=["rawResponse","rawPrompt","rawProviderResponse","credentialRef","frameBase64","rawFrameBytes","passwordHash"];
      const onlyOperator=[];
      if(id==="UI-032"){
        const {records,memorySearch}=await main.reply("/ops/api/events/reviews");
        const original=context.reviewExplanation,displays=[];
        for(const row of records){
          const e=row.vlmReview?.explanation,owner=row.event?.eventId;
          if(!e)continue;
          onlyOperator.push(e.summary,e.eventExplanation,...(e.falsePositiveHints||[]),...(e.operatorReviewQuestions||[]));
          if(!owner || (row.review?.eventId && row.review.eventId!==owner))continue;
          const input=owner===original.eventId?original:{...e,sourceId:row.event.sourceId};
          displays.push({owner,sourceId:input.sourceId,summary:input.summary,expected:reviewCardValues(input)});
        }
        const query=registeredExactCase(id).actions.find(a=>a.kind==="fill-control").value;
        r.outside=await main.page.evaluate(outsideReviewText,{values:onlyOperator,displays,query,
          wrapper:memorySearch?.vlmSummaryCandidateReview});
      }
      if(id==="UI-031"){
        const payload=await main.reply("/ops/api/vlm/install-connection/dry-run");
        onlyOperator.push(JSON.stringify(payload),JSON.stringify(payload,null,2));
      }
      const route=id==="UI-032"||group==="incidents"?"/ops/api/events/reviews":
        group==="delivery"?"/ops/api/alerts/deliveries":group==="trend"?"/ops/api/runtime/status":"/ops/api/vlm/install-connection/dry-run";
      if(group==="incidents")onlyOperator.push("opsIncidentSearchInput","deterministicHistoryHint","release-safe bundle");
      if(group==="trend")onlyOperator.push("page-session-only","longrun evidence");
      if(group==="delivery")onlyOperator.push("alert-delivery-dry-run","redacted-alert-target");
      if(id==="SAFE-028"||group==="vlm"){
        const dry=await get(route);
        const protection=dry.privacyTransferGuard?.redaction;
        r.privacy=Object.fromEntries(["credentialMaterialStored","promptStored","rawProviderResponseStored","sourceUrlStored","rawFrameBytesStored"]
          .map(key=>[key,protection?.[key]]));
        onlyOperator.push(JSON.stringify(dry),JSON.stringify(dry,null,2));
      }
      const storage=await freshRoleStorageState("viewer",id+"-diagnostic");
      r.exposed=await restrictedScreen(main.page,restricted.concat(group==="vlm"||group==="diagnostics"?onlyOperator:[]));
      r.viewer=await visit(storage,"/client/dashboard#view="+base,async p=>{
        const data=await p.reply("/client/api/views/"+base+"/dashboard");
        await p.page.locator('[data-testid="client-dashboard-shell"]').waitFor();
        const denied=await p.page.evaluate(async route=>(await fetch(route,{redirect:"manual"})).status,route);
        const exposed=await restrictedScreen(p.page,[...restricted,...onlyOperator.filter(Boolean),"vlmReview","opsVlmRaw","/lab/analysis/"]);
        return {target:data.view.viewId,role:await p.page.evaluate(async()=>(await (await fetch("/auth/whoami")).json()).role),
          path:new URL(p.page.url()).pathname,exposed:exposed+await p.page.locator("#opsVlmRaw,[data-testid=ops-vlm-event-review-card]").count(),
          denied,writes:p.calls.filter(c=>c.method!=="GET").length};
      });
      if(id==="UI-031"){
        const data=await main.reply(route);
        await main.page.waitForFunction(()=>document.getElementById("opsVlmRaw")?.textContent.length>2);
        const raw=await main.page.locator("#opsVlmRaw").evaluate(n=>({owner:n.closest("details")?.id,
          open:n.closest("details")?.open,visible:n.checkVisibility(),value:JSON.parse(n.textContent)}));
        const {value,...visibility}=raw;
        r.raw={...visibility,digest:mutationTextDigest(stableJson(value)),response:mutationTextDigest(stableJson(data))};
      }
    }
    if(group==="decisions"||group==="operations")assert(main.unexpected===0,"unexpected dashboard or incident request");
    return r;
  });
  return {...result,closed:true};
}


// 판독용 초기 상태도 제품 저장 API에 넣고 소유한 키만 기존 역순 정리에 등록한다.
const panelSeeds=new Set(["UI-028","UI-030","SAFE-056","UI-049"]);
export async function preparePanelRecords(id,request,context){
  const vlm=panelSeeds.has(id) && scopeScreens.get(id)==="vlm",zone=panelSeeds.has(id) && scopeScreens.get(id)==="rules";
  if(!vlm&&!zone)return;
  const base=vlm?"/ops/api/vlm/profiles":"/lab/analysis/rules";
  const api=async(method,url,value,status)=> (await request(method,url,value,status,{roleOverride:"operator"})).json;
  const seed=async payload=>{
    const endpoint=base+"/"+payload.id;
    await api("GET",endpoint,null,[404]);
    context.transientStateSeeded=true;
    context.transientApiCleanup.push(endpoint);
    await api("PUT",endpoint,payload,[200,201]);
    const detail=await api("GET",endpoint,null,[200]);
    const record=vlm?detail.vlmProfile:detail.rule;
    assert(record.id===payload.id,"different prepared record");
    return record;
  };
  if(zone){
    const entry=(await api("GET","/ops/api/rules/catalog",null,[200])).rules.find(r=>r.id==="9208");
    assert(entry?.scenario?.type==="re-entry" && entry.scenario.reEntryMode==="same-zone","wrong zone seed");
    const copy=await seed({...entry,id:"9249",ruleId:"9249",name:"review4 configured re-entry",
      scenario:{...entry.scenario,reEntryMode:"configured-zones",restrictedZoneIds:["zone-a"],reEntryZoneIds:["zone-b"]}});
    assert(copy.scenario.reEntryMode==="configured-zones","configured re-entry not stored");
    return;
  }
  const result=await api("GET","/ops/api/vlm/evaluation-results",null,[200]);
  const candidate=result.profileCandidates.find(c=>c.id==="eval-qwen8b-event-review-default");
  for(const status of id==="UI-028"?["active","fallback","disabled"]:["active"]){
    const key=id.toLowerCase()+"-"+status,active=status==="active";
    const profile=fixturePayload(registeredExactCase("UI-029"),key,{});
    Object.assign(profile.activation,{status,enabled:active,fallbackProfileId:status==="fallback"?"ui-028-active":"",
      disabledReason:status==="disabled"?"operator-disabled":""});
    if(active){
      profile.runtime="ollama";
      Object.assign(profile.runtimeContract,{mode:"local-runtime",status:"local-runtime",operatorOptInAcknowledged:true});
      profile.evaluation={candidateId:candidate.id,expectedCatalogRevision:result.catalogRevision,
        expectedProvenanceDigest:candidate.provenanceRef.candidateDigest};
    }
    const stored=await seed(profile);
    assert(stored.activation.status===status && stored.runtimeContract.runtimeCallAllowed===false &&
      stored.runtimeContract.providerCallAllowed===false,"wrong VLM display seed");
  }
}

// HTML 본문은 stdin에서만 처리한다. 선택자 문자열이 있는 공통 스타일과 실제 속성을 구분한다.
function ruleViewerExposure(html) {
  const inspect=String.raw`
import json, re, sys
from html.parser import HTMLParser
from urllib.parse import unquote

class Viewer(HTMLParser):
    def __init__(self):
        super().__init__()
        self.style = False
        self.first = None

    def check(self, text, location, *, css=False):
        value = unquote(text).lower()
        if self.first:
            return
        if re.search(r'rtsp[s]?://|/whep[?/#]|[?&#]varule\s*=|mode\s*=\s*va-rule|/client/live#view=', value):
            kind = 'output-url'
        elif not css and re.search(r'data-ops-rule-copy-|opsrulecopykind|opsvarulerows|ops-rules-page', value):
            kind = 'rule-control'
        else:
            return
        self.record(kind, location)

    def record(self, kind, location):
        line, column = self.getpos()
        if not self.first:
            self.first = dict(kind=kind, location=location, line=line, column=column)

    def handle_starttag(self, tag, attrs):
        self.style = tag == 'style'
        for key, value in attrs:
            value = value or ''
            if key.startswith('on') or key == 'srcdoc' or re.match(r'javascript:', ''.join(value.lower().split())):
                self.record('executable', 'attribute')
            self.check(key, 'attribute')
            self.check(value, 'attribute')

    def handle_endtag(self, tag):
        if tag == 'style':
            self.style = False

    def handle_data(self, text):
        self.check(text, 'style' if self.style else 'content', css=self.style)

    def handle_comment(self, text):
        self.check(text, 'comment')

viewer = Viewer()
viewer.feed(sys.stdin.buffer.read().decode('utf8'))
viewer.close()
print(json.dumps(viewer.first))
`;
  return JSON.parse(execFileSync("python3",["-IB","-c",inspect],{input:html,encoding:"utf8",stdio:["pipe","pipe","ignore"]}));
}

export function createV390UiCaseRuntime({
  rootDir,
  httpBase,
  parentRunId = "",
  isolatedDiagnostic = false,
  runtimeDescriptorPath = "",
  roleStateMapPath = "",
  roleSecretsJson = process.env.MEDIA_SERVER_V390_UI_ROLE_SECRETS || "",
} = {}) {
  const descriptor = runtimeDescriptorPath ? readJson(runtimeDescriptorPath) : null;
  if (descriptor) validateDescriptor(descriptor, { rootDir, httpBase, runtimeDescriptorPath, roleStateMapPath });
  const roleStateMap = roleStateMapPath ? readJson(roleStateMapPath) : { schema: roleMapSchema, roles: {} };
  assert(roleStateMap.schema === roleMapSchema, "unexpected role state map schema");
  if (descriptor) {
    assert(path.resolve(roleStateMapPath) === path.resolve(descriptor.roleStateMapPath),
      "CLI role state map does not match the runtime descriptor");
    for (const [role, statePath] of Object.entries(descriptor.auth?.storageStatePaths || {})) {
      assert(path.resolve(roleStateMap.roles?.[role] || "") === path.resolve(statePath),
        `runtime role state map mismatch for ${role}`);
    }
  }
  const roleSecrets = parseSecretEnvelope(roleSecretsJson);
  delete process.env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  const runtimeSecrets = new Map();
  const activeCases = new Map();
  // 실행 전용 디렉터리에 한 번만 기록한다. 다른 세대나 불완전한 전달은 복원 근거가 아니다.
  const sessionPath = descriptor && path.join(descriptor.temporaryRoot, "evt-session-return.json");
  let pendingReceipt;
  function sealSession(record) {
    assert(parentRunId && record?.parentRunId === parentRunId && record.pid === descriptor.serverPid &&
      record.rootDigest === sha256Text(path.resolve(descriptor.temporaryRoot)), "EVT session parent or server mismatch");
    return bindEvtSession(record, runtimeGeneration(descriptor), roleSecrets.roles.operator);
  }

  async function prepareCase(item) {
    assert(!activeCases.has(item.caseId), `${item.caseId} case runtime already active`);
    const context = {
      caseId: item.caseId,
      fixtureId: reviewedFixtureId(item),
      descriptorRequired: caseNeedsRuntimeOwner(item),
      snapshots: snapshotStateFiles(descriptor?.stateFiles || []),
      mutationBaselineRecord: null,
      cleanupOriginalRecord: null,
      cleanupOriginalRecordCaptured: false,
      beforeRecordEndpoint: "",
      primaryRoleStatePath: "",
      actionRoleStatePaths: {},
      cleanupResults: [],
      secretRefs: new Set(),
      preparedUsersSha256: "",
      preparedUsersStableAuthSha256: "",
      preFormReadback: {},
      transientStateSeeded: false,
      transientApiCleanup: [],
      transientFixtureIds: [],
      relationshipFixture: null,
      exactRuntimeFixture: null,
      endpointActionFixture: null,
      eventSourceHealthFixture: null,
      catalogBindings: {},
      transientSeedReadback: null,
      eventRecordFixtureArtifacts: [],
      eventRecordFixtureDispatches: [],
      fixtureSafeIncidentDigestReadback: null,
      expectedFixtureIdentity: null,
      eventExactSeedPrepared: false,
      prepared: false,
    };
    try {
      if (context.descriptorRequired) {
        assert(descriptor, `${item.caseId} requires a self-contained runtime descriptor`);
        await prepareAuthFixture(item, context);
        await prepareEndpointActionFixture(item, context);
        await captureEventReviewCleanupOriginal(item, context);
        if(scopeScreens.get(item.caseId)==="delivery")context.transientStateSeeded=true;
        if(scopeScreens.get(item.caseId)==="incidents"&&!item.caseId.startsWith("EVT-"))
          await prepareIncidentScope(item,context,descriptor,(url,data)=>requestEndpoint("PUT",url,data,item,context,[200]));
        if (item.caseId.startsWith("EVT-")) {
          await materializeEventExactSeed(item, context, exactRuntimeOracleFor(item.caseId));
        }
        await preparePersistedFixture(item, context);
        await preparePanelRecords(item.caseId,(method,url,value,status,options)=>
          requestEndpoint(method,url,value,item,context,status,options),context);
        if (/^RULE-0(2[6-9]|3[0-3])$/.test(item.caseId))
          context.auditBaseline = new Set(reviewLines("ops_audit").map(row => row.id));
        if (context.beforeRecordEndpoint.startsWith("/ops/api/events/reviews/")) {
          context.reviewPrefix = reviewBytes("event_reviews");
          context.auditBaseline = new Set(reviewLines("ops_audit").map(row => row.id));
          context.eventBaseline = sha256FileOrMissing(descriptor.eventStoragePath);
        }
        if (["RULE-001", "RULE-002", "RULE-003"].includes(item.caseId)) {
          await seedRuleCatalogFixturesViaApi(
            item,
            context,
            descriptor.auth?.defaultViewId || "9001",
          );
          context.transientStateSeeded = true;
        } else if (ruleRelationshipFixtureCaseIds.has(item.caseId) || ruleControlFixture(item.caseId,item)) {
          await seedRuleRelationshipFixturesViaApi(item, context);
          context.transientStateSeeded = true;
        } else if (decisionCases.has(item.caseId) && item.caseId!=="UI-080") {
          // 사건 화면과 규칙 화면 모두 아래의 기존 카탈로그 준비 경로 하나만 소유한다.
          context.transientStateSeeded=true;
        } else if (["RULE-104", "RULE-111"].includes(item.caseId)) {
          const observationPath = vlmObservationStoragePath(descriptor.eventStoragePath);
          context.snapshots.push(...snapshotStateFiles([observationPath]));
          if (["UI-046", "UI-053", "RULE-104"].includes(item.caseId)) {
            seedEventRecordFixture(descriptor.eventStoragePath, {
              eventId: context.fixtureId,
              sourceId: descriptor.auth?.defaultViewId || "9001",
            });
          }
          seedVlmRuleSuggestionFixture(observationPath, {
            eventId: context.fixtureId,
            sourceId: descriptor.auth?.defaultViewId || "9001",
          });
          context.transientStateSeeded = true;
        } else if (resolutionScreens.has(item.caseId) || ["UI-052", "UI-067", "UI-068", "UI-070", "UI-071", "UI-080"].includes(item.caseId)) {
          const sourceIdentity = item.caseId === "UI-068"
            ? { ...defaultPublishedSourceIdentity(descriptor), status: "closed" }
            : { sourceId: descriptor.auth?.defaultViewId || "9001" };
          seedEventRecordFixture(descriptor.eventStoragePath, {
            eventId: context.fixtureId,
            ...sourceIdentity,
          });
          context.transientStateSeeded = true;
        }
        await prepareCatalogRuntimeFixture(item, context);
        if(decisionCases.has(item.caseId)){
          const origin=decisionSource(descriptor,context.fixtureId,decisionCases.get(item.caseId),()=>reviewLines("event_reviews"));
          context.decisionOrigin=mutationTextDigest(stableJson(origin));
        }
      }
      for (const input of item.workflow.inputs || []) {
        for (const value of Object.values(input.actualValue || {})) {
          if (value && typeof value === "object" && value.secretRef) {
            context.secretRefs.add(value.secretRef);
          }
        }
      }
      if(["AUTH-012","AUTH-013"].includes(item.caseId)){
        // 비어 있는 이력으로 비노출을 입증하지 않는다. 이 격리 실행의 다른 해시를 시험 이력으로 사용한다.
        const file=descriptor.auth.usersFile,store=readJson(file);
        const viewer=store.users.find(u=>u.username===descriptor.auth.usernames.viewer);
        const other=store.users.find(u=>u.passwordHash && u.passwordHash!==viewer.passwordHash);
        assert(viewer.passwordHash && other && context.snapshots.some(s=>s.path===path.resolve(file)),
          "missing account redaction fixture");
        context.transientStateSeeded=true;
        if(!viewer.passwordHistory?.length)viewer.passwordHistory=[other.passwordHash];
        writePrivateJson(file,store);
      }
      context.primaryRoleStatePath = await freshRoleStorageState(
        item.accountRole,
        item.caseId,
        context.catalogBindings.viewIds || [],
      );
      if(["SRC-011","SRC-020","SRC-023"].includes(item.caseId)){
        await materializeTwoViewPlaybackFixture(item,context);
        const {viewA,viewB}=context.catalogBindings;
        scopeRuntimeViewerToView(viewA);
        context.catalogBindings.viewIds=[viewA];
        context.blockedView=viewB;
        if(item.caseId!=="SRC-023"){
          const path="/ops/api/"+(item.caseId==="SRC-011"?"sources/":"views/")+viewB;
          await requestEndpoint("DELETE",path,null,item,context,[200]);
        }
      }
      if (item.caseId === "RULE-103") {
        await seedRule103ReplayFixtures(item, context);
        context.transientStateSeeded = true;
      }
      if (["UI-036", "RULE-111", "SAFE-038"].includes(item.caseId)) {
        const response = await requestEndpoint(
          "GET",
          "/ops/api/vlm/rule-suggestion-drafts?limit=10",
          null,
          item,
          context,
          [200, 201],
        );
        const candidates = response.json?.sourceCandidateReport?.candidates;
        const candidate = Array.isArray(candidates)
          ? candidates.find(value => value?.eventId === context.fixtureId)
          : null;
        assert(candidate?.ruleSuggestion?.manualReviewRequired === true &&
          candidate?.ruleSuggestion?.autoApply === false,
        `${item.caseId} transient VLM rule draft seed is missing from the authoritative API readback`);
        context.catalogBindings = {
          ...context.catalogBindings,
          candidateId: vlmRuleSuggestionDraftBinding(candidate),
        };
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: true,
          candidateCount: candidates.length,
        };
        if (item.caseId === "RULE-111") {
          const bridge = await requestEndpoint("GET", "/ops/api/vlm/rule-suggestion-draft-bridge", null, item, context, [200]);
          const catalog = await requestEndpoint("GET", "/ops/api/rules/catalog", null, item, context, [200]);
          context.exactRuntimeFixture = {
            eventId: context.fixtureId,
            candidate,
            bridge: bridge.json,
            catalogBeforeUiAction: stableJson(catalog.json),
            eventStorageSha256: sha256FileOrMissing(descriptor.eventStoragePath),
          };
        }
      } else if (["UI-046", "RULE-104"].includes(item.caseId)) {
        const response = await requestEndpoint(
          "GET",
          `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=25`,
          null,
          item,
          context,
          [200],
        );
        const records = response.json?.records;
        const row = Array.isArray(records)
          ? records.find(value => value?.event?.eventId === context.fixtureId)
          : null;
        const review = row?.incidentRuleSuggestionReview;
        assert(review?.matchingRuleSuggestionPresent === true &&
          review?.manualDraftRoute === "/ops/rules" &&
          review?.contract?.ruleRegistryWritePerformed === false,
        `${item.caseId} transient incident rule suggestion is missing from the authoritative API readback`);
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: true,
          recordCount: records.length,
        };
        if (item.caseId === "RULE-104") {
          const readiness = response.json?.approvalGatedRuleDraftReadiness;
          const readinessItem = Array.isArray(readiness?.items)
            ? readiness.items.find(value => value?.eventId === context.fixtureId)
            : null;
          assert(readinessItem?.approvalState === "approval-required" &&
            readinessItem?.stagedDraft?.noAutoSave === true &&
            readinessItem?.stagedDraft?.ruleRegistryWritePerformed === false,
          `${item.caseId} approval-gated rule draft readiness seed is missing`);
          context.transientSeedReadback.approvalGatedRuleDraftReadiness = readinessItem;
          const catalog = await requestEndpoint("GET", "/ops/api/rules/catalog", null, item, context, [200]);
          context.exactRuntimeFixture = {
            eventId: context.fixtureId,
            readinessItem,
            catalogBeforeUiAction: stableJson(catalog.json),
            eventStorageSha256: sha256FileOrMissing(descriptor.eventStoragePath),
          };
        }
      } else if (item.caseId === "UI-052") {
        const response = await requestEndpoint(
          "GET",
          `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=25`,
          null,
          item,
          context,
          [200],
        );
        const actionPack = response.json?.operationalActionPack;
        const actionItem = Array.isArray(actionPack?.items)
          ? actionPack.items.find(value => value?.eventId === context.fixtureId)
          : null;
        assert(actionItem?.actions?.ruleDraftRoute?.mode === "manual-draft-only" &&
          actionItem?.actions?.ruleDraftRoute?.ruleRegistryWritePerformed === false &&
          actionItem?.actions?.alertDryRunRoute?.externalDeliveryPerformed === false &&
          actionItem?.actions?.sourceHealthRecheck?.dryRunOnly === true &&
          actionItem?.actions?.sourceHealthRecheck?.sourceHealthWritePerformed === false &&
          actionPack?.contract?.opsOnly === true &&
          actionPack?.contract?.externalDeliveryPerformed === false &&
          actionPack?.contract?.ruleRegistryWritePerformed === false &&
          actionPack?.contract?.sourceHealthWritePerformed === false,
        `${item.caseId} transient operational action pack is missing from the authoritative API readback`);
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: true,
          itemCount: actionPack.items.length,
        };
      } else if (item.caseId === "UI-053") {
        const response = await requestEndpoint(
          "GET",
          `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=25`,
          null,
          item,
          context,
          [200],
        );
        const preview = response.json?.ruleWhatIfPreview;
        const previewItem = Array.isArray(preview?.items)
          ? preview.items.find(value => value?.eventId === context.fixtureId)
          : null;
        assert(preview?.schema === "media-server.ops.rule-what-if-preview.v1" &&
          preview?.status === "ops-rule-what-if-preview" &&
          preview?.workflow === "selected-incident-draft-only" &&
          previewItem?.preview?.matchingRuleSuggestionPresent === true &&
          previewItem?.preview?.candidateStatus === "candidate-only-manual-rule-save" &&
          previewItem?.preview?.draftComparison?.comparisonResult === "candidate-ready" &&
          previewItem?.preview?.draftComparison?.fullReplayEngineExecuted === false &&
          previewItem?.preview?.conditionPreview?.eventType === "line-crossing" &&
          previewItem?.preview?.conditionPreview?.classes?.includes("person") &&
          previewItem?.preview?.conditionPreview?.minConfidence === 0.8 &&
          previewItem?.preview?.conditionPreview?.minDurationMs === 1000 &&
          previewItem?.preview?.manualDraftRoute ===
            `/ops/rules?draftEventId=${encodeURIComponent(context.fixtureId)}&whatIfPreview=1` &&
          previewItem?.preview?.draftOnly === true &&
          previewItem?.preview?.manualSaveRequired === true &&
          previewItem?.preview?.ruleRegistryWritePerformed === false &&
          previewItem?.preview?.autoRuleApplied === false &&
          preview?.contract?.opsOnly === true &&
          preview?.contract?.fullReplayEngineExecuted === false &&
          preview?.contract?.ruleRegistryWritePerformed === false &&
          preview?.contract?.autoRuleApplied === false &&
          preview?.contract?.autoProfileApplied === false &&
          preview?.contract?.eventRecordSchemaChanged === false &&
          preview?.contract?.rtspOrWebrtcMediaPathChanged === false &&
          preview?.contract?.runtimeVlmCallPerformed === false &&
          preview?.contract?.cloudProviderApiCalled === false,
        `${item.caseId} transient rule what-if preview is missing from the authoritative API readback`);
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: true,
          itemCount: preview.items.length,
        };
      } else if (resolutionScreens.has(item.caseId) || ["UI-067", "UI-070", "UI-071", "UI-080"].includes(item.caseId)) {
        const response = await requestEndpoint(
          "GET",
          `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=25`,
          null,
          item,
          context,
          [200],
        );
        const workspace = response.json?.unifiedResolutionWorkspace;
        const detail = Array.isArray(workspace?.resolutionQueue)
          ? workspace.resolutionQueue.find(value => value?.eventId === context.fixtureId)
          : null;
        const validation = validateUnifiedWorkspaceCaseReadback(item.caseId, {
          workspace,
          detail,
          sourceId: descriptor.auth?.defaultViewId || "9001",
        });
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: true,
          itemCount: validation.itemCount,
        };
      } else if (["UI-068", "UI-072"].includes(item.caseId)) {
        const viewId = descriptor.auth?.defaultViewId || "9001";
        const response = await requestEndpoint(
          "GET",
          `/client/api/views/${encodeURIComponent(viewId)}/events?limit=6`,
          null,
          item,
          context,
          [200],
        );
        const events = response.json?.events;
        if (item.caseId === "UI-068") {
          const digest = events?.resolutionDigest;
          const fixture = Array.isArray(events?.recent)
            ? events.recent.find(value => value?.eventId === context.fixtureId)
            : null;
          assert(response.json?.ok === true && String(response.json?.view?.viewId || "") === String(viewId),
            `${item.caseId} viewer event route is not bound to the requested PublishedView`);
          assert(fixture,
            `${item.caseId} transient EventRecord is missing from the viewer-scoped recent event readback`);
          assert(digest?.schema === "media-server.client.resolution-digest.v1" &&
            digest?.viewerSafe === true && digest?.publishedViewScoped === true &&
            digest?.itemCount >= 1 && Array.isArray(digest?.digestItems) && digest.digestItems.length >= 1,
          `${item.caseId} viewer-safe resolution digest schema or item projection is missing`);
          assert(digest.digestItems.some(value => value?.resolutionStatus === "closed" &&
              value?.resolutionLabel === "closed" && value?.timelineHint === "closed event"),
            `${item.caseId} transient closed EventRecord is not bound to the viewer-safe resolution digest`);
          assert(
            digest?.sourceUrlIncluded === false && digest?.rawEvidenceIncluded === false &&
            digest?.debugMaterialIncluded === false && digest?.providerMaterialIncluded === false &&
            digest?.featureProvenanceIncluded === false && digest?.internalEvidenceIncluded === false &&
            digest?.operatorNotesIncluded === false && digest?.ruleEditorIncluded === false &&
            digest?.actionControlsIncluded === false && digest?.eventPostPayloadChanged === false &&
            digest?.eventSchemaChanged === false && digest?.mediaPathChanged === false &&
            digest?.resolutionStateWritePerformed === false,
          `${item.caseId} viewer-safe resolution digest boundary is not closed`);
        } else {
          const digest = events?.sourceStatusDigest;
          assert(response.json?.ok === true && response.json?.view?.viewId === viewId &&
            digest?.schema === "media-server.client.source-status-digest.v1" &&
            digest?.viewerSafe === true && digest?.publishedViewScoped === true &&
            digest?.itemCount === 1 && Array.isArray(digest?.digestItems) && digest.digestItems.length === 1 &&
            typeof digest.digestItems[0]?.sourceStatus === "string" && digest.digestItems[0].sourceStatus &&
            typeof digest.digestItems[0]?.connectionStatus === "string" && digest.digestItems[0].connectionStatus &&
            digest?.sourceUrlIncluded === false && digest?.rawLocatorIncluded === false &&
            digest?.rawJsonIncluded === false && digest?.debugMaterialIncluded === false &&
            digest?.credentialMaterialIncluded === false && digest?.operatorMaterialIncluded === false &&
            digest?.ruleEditorIncluded === false && digest?.actionControlsIncluded === false &&
            digest?.sourceRegistryWritePerformed === false && digest?.publishedViewWritePerformed === false &&
            digest?.eventRecordWritePerformed === false && digest?.eventPostPayloadChanged === false &&
            digest?.eventSchemaChanged === false && digest?.webrtcDataChannelSchemaChanged === false &&
            digest?.sseMetadataSchemaChanged === false && digest?.wsMetadataSchemaChanged === false &&
            digest?.rtspOrWebrtcMediaPathChanged === false && digest?.ruleProfilePayloadChanged === false &&
            digest?.searchMetricsChanged === false,
          `${item.caseId} viewer-safe source status digest is missing from the authoritative API readback`);
        }
        context.transientSeedReadback = {
          status: response.status,
          matchedFixture: item.caseId === "UI-068",
          itemCount: item.caseId === "UI-068" ? events.resolutionDigest.itemCount : events.sourceStatusDigest.itemCount,
        };
      } else if (["UI-073", "UI-074", "UI-075"].includes(item.caseId)) {
        const validation = await validateOpsSourcesReadback(item.caseId, requestEndpoint, item, context);
        context.transientSeedReadback = validation;
      } else if (["UI-088", "UI-089", "UI-090", "UI-091"].includes(item.caseId)) {
        context.transientSeedReadback = await validateV360SimulationReadback(
          item.caseId,
          requestEndpoint,
          item,
          context,
        );
      } else if (["UI-092", "UI-093", "UI-094", "UI-095", "UI-096", "UI-097", "UI-098", "UI-099", "UI-100", "UI-101", "UI-102", "UI-103", "UI-104", "UI-105"].includes(item.caseId)) {
        context.transientSeedReadback = await validateV390Ui092To105Readback(
          item.caseId,
          requestEndpoint,
          item,
          context,
          descriptor,
        );
      }
      for (const setup of item.workflow.setup || []) {
        if (setup.kind !== "bind-action-role-session") continue;
        context.actionRoleStatePaths[setup.accountRole] = await freshRoleStorageState(
          setup.accountRole,
          `${item.caseId}-action`,
        );
      }
      context.preparedUsersSha256 = sha256FileOrMissing(descriptor?.auth?.usersFile || "");
      context.preparedUsersStableAuthSha256 = stableUsersAuthSha256(descriptor?.auth?.usersFile || "");
      context.prepared = true;
      activeCases.set(item.caseId, context);
      return context;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      const errors = [];
      const cleanup = async (stage, run) => {
        try { await run(); } catch (cause) { errors.push({stage, name:cause.name}); }
      };
      if (context.eventSourceHealthFixture) {
        await cleanup("event-source",()=>disableEvt003SourceHealthFixtureForTeardown(item, context));
      }
      if (context.transientApiCleanup.length > 0) {
        await cleanup("related-seeds",()=>cleanupTransientApiSeeds(item, context));
      }
      if (context.ownedReferenceTarget) {
        await cleanup("reference-target",()=>restoreProductMutationState(item, context));
      }
      await cleanup("event-files",()=>cleanupEventRecordFixtureArtifacts(context));
      const generated = item.workflow.controlSequence?.some(action =>
        action.uiLifecycle?.fixtureBinding?.channelIdSource === "next-registry-id");
      await cleanup("snapshots",()=>{
        failure.runtimeCleanup = restorePreparationFailure(context.snapshots, generated, descriptor?.registrySeedPayloadPaths);
      });
      if (errors.length) failure.runtimeCleanup = {...failure.runtimeCleanup,status:"FAIL",errors};
      throw failure;
    }
  }

  async function seedRuleCatalogFixturesViaApi(item, context, sourceId) {
    const fixtures = [
      {
        endpoint: "/lab/analysis/profiles/3920003",
        payload: {
          id: "3920003", profileId: "3920003", name: "REVIEW4 catalog profile",
          detector: "yolo", fps: 6, confidence: 0.25, nms: 0.45,
          inputWidth: 640, inputHeight: 640, trackingClasses: ["person"], enabled: true,
        },
      },
      {
        endpoint: "/lab/analysis/rules/3920002",
        payload: {
          id: "3920002", ruleId: "3920002", name: "REVIEW4 catalog event template",
          ruleKind: "basic", analysis: { classes: ["person"] },
          event: { type: "presence", region: { type: "polygon", points: [[0, 0], [1, 0], [1, 1], [0, 1]] } },
          enabled: true,
        },
      },
      {
        endpoint: "/lab/analysis/va-rules/3920001",
        payload: {
          id: "3920001", ruleId: "3920001", name: "REVIEW4 catalog channel analysis",
          source: { kind: "file", file: `review4-rule-catalog-${String(sourceId)}.mp4` },
          analysis: {
            profileId: "3920003", classes: ["person"],
            trackingPolicy: { tracker: "lite", reid: "off" },
          },
          templateStart: { ruleId: "3920002" },
          event: { type: "presence", region: { type: "polygon", points: [[0, 0], [1, 0], [1, 1], [0, 1]] } },
          priority: 1, enabled: true,
        },
      },
    ];
    for (const fixture of fixtures) {
      const write = await requestEndpoint("PUT", fixture.endpoint, fixture.payload, item, context, [200, 201], {
        roleOverride: "operator",
      });
      assert(write.json?.ok === true,
        `${item.caseId} transient rule catalog write did not return ok=true: ${fixture.endpoint}`);
      context.transientApiCleanup.push(fixture.endpoint);
      const detail = await requestEndpoint("GET", fixture.endpoint, null, item, context, [200], {
        roleOverride: "operator",
      });
      assert(detail.json?.profile || detail.json?.rule || detail.json?.vaRule,
        `${item.caseId} transient rule catalog detail readback is missing: ${fixture.endpoint}`);
    }
    const catalog = await requestEndpoint("GET", "/ops/api/rules/catalog", null, item, context, [200], {
      roleOverride: "operator",
    });
    const counts = {
      profiles: Array.isArray(catalog.json?.profiles) ? catalog.json.profiles.length : -1,
      rules: Array.isArray(catalog.json?.rules) ? catalog.json.rules.length : -1,
      vaRules: Array.isArray(catalog.json?.vaRules) ? catalog.json.vaRules.length : -1,
    };
    assert(counts.profiles > 0 && counts.rules > 0 && counts.vaRules > 0,
      `${item.caseId} transient rule catalog API seed is not visible: ${JSON.stringify(counts)}`);
  }

  async function seedRuleRelationshipFixturesViaApi(item, context) {
    const digit = item.caseId.slice(-1);
    const controlFixture = ruleControlFixture(item.caseId,item);
    const relationshipIdentity = controlFixture ?? ruleRelationshipFixtureIdentity(item.caseId);
    const profileId = controlFixture?.profileId ?? `969${digit}`;
    const templateId = controlFixture?.templateId ?? `979${digit}`;
    const vaRuleId = controlFixture?.vaRuleId ?? `989${digit}`;
    // SourceRegistry는 10진수 source identity를 요구하므로 충돌을 피하는 숫자 ID를 사용하고,
    // 사람이 읽을 수 있는 case 결속은 displayName과 file에 유지한다.
    const { sourceId, viewId } = relationshipIdentity;
    const profile = (id, enabled = true) => ({
      id, enabled, detector: "yolo", fps: 6, maxQueue: 1, confidence: 0.25, nms: 0.45,
      trackingClasses: ["person"], analysis: { classes: ["person"] },
    });
    const template = (id, enabled = true, classes = ["person"]) => ({
      id, enabled, ruleKind: "scenario", analysis: { classes },
      event: { type: "loitering", region: { type: "polygon", points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }] }, minConfidence: 0.35, minDurationMs: 0 },
      scenario: { type: "loitering", enabled: true, dwellTimeMs: 10000, cooldownMs: 20000, targetClasses: classes },
    });
    const source = {
      sourceId, displayName: `REVIEW4 ${item.caseId} source`, kind: "file", file: `${sourceId}.mp4`,
      enabled: item.caseId !== "RULE-096", tags: ["review4", "throwaway"], ownerGroup: "review4",
      site: "contract", group: "review4", floor: "", zone: "",
    };
    const ruleSource = item.caseId === "RULE-095"
      ? { kind: "file", file: "rule-095-unregistered-source.mp4" }
      : { kind: "file", file: source.file };
    const vaRuleFor = (id, priority, sourcePayload = ruleSource) => ({
      id, name: `REVIEW4 ${item.caseId} relationship ${id}`, enabled: true, priority,
      source: sourcePayload, analysis: { profileId, classes: ["person"] },
      event: template(templateId).event, scenario: template(templateId).scenario,
      templateStart: { ruleId: templateId },
    });
    const vaRule = vaRuleFor(vaRuleId, Number(vaRuleId));
    const view = {
      viewId, sourceId, displayName: `REVIEW4 ${item.caseId} view`, enabled: item.caseId !== "RULE-096",
      showDashboard: true, showEvents: true, showMetadataSummary: true,
      allowedOverlayModes: ["raw", "va-overlay", "va-rule"],
      defaultRuleId: controlFixture || ["RULE-095", "RULE-096", "RULE-097", "RULE-100"].includes(item.caseId) ? vaRuleId : "",
      allowedRuleIds: controlFixture || ["RULE-095", "RULE-096", "RULE-097", "RULE-100"].includes(item.caseId) ? [vaRuleId] : [],
      clientGroups: [], maxTiles: 1,
    };
    const fixtures = [
      {
        createMethod: "PUT",
        createEndpoint: `/lab/analysis/profiles/${profileId}`,
        readbackEndpoint: `/lab/analysis/profiles/${profileId}`,
        cleanupEndpoint: `/lab/analysis/profiles/${profileId}`,
        payload: profile(profileId, item.caseId !== "RULE-094"),
      },
      {
        createMethod: "PUT",
        createEndpoint: `/lab/analysis/rules/${templateId}`,
        readbackEndpoint: `/lab/analysis/rules/${templateId}`,
        cleanupEndpoint: `/lab/analysis/rules/${templateId}`,
        payload: template(
        templateId,
        item.caseId !== "RULE-094",
        item.caseId === "RULE-101" ? ["vehicle"] : ["person"],
        ),
      },
    ].filter(fixture=>ruleControls[item.caseId]?.kind!=="reference-warning" || fixture.payload.id!==context.fixtureId);
    if (["RULE-093", "RULE-094", "RULE-101"].includes(item.caseId)) {
      await requestEndpoint("GET", `/lab/analysis/va-rules/${vaRuleId}`, null, item, context, [404], {
        roleOverride: "operator",
      });
    }
    if (item.caseId === "RULE-100") {
      await requestEndpoint("GET", `/lab/analysis/va-rules/${context.fixtureId}`, null, item, context, [404], {
        roleOverride: "operator",
      });
    }
    if (item.caseId === "RULE-094") {
      fixtures.push(
        {
          createMethod: "PUT", createEndpoint: "/lab/analysis/profiles/9684",
          readbackEndpoint: "/lab/analysis/profiles/9684", cleanupEndpoint: "/lab/analysis/profiles/9684",
          payload: profile("9684", true),
        },
        {
          createMethod: "PUT", createEndpoint: "/lab/analysis/rules/9784",
          readbackEndpoint: "/lab/analysis/rules/9784", cleanupEndpoint: "/lab/analysis/rules/9784",
          payload: template("9784", true),
        },
      );
    }
    if (item.caseId === "RULE-101") {
      fixtures.push({
        createMethod: "PUT", createEndpoint: "/lab/analysis/profiles/9681",
        readbackEndpoint: "/lab/analysis/profiles/9681", cleanupEndpoint: "/lab/analysis/profiles/9681",
        payload: {
          ...profile("9681", true),
          trackingClasses: ["vehicle"],
          analysis: { classes: ["vehicle"] },
        },
      });
    }
    const sourceFixture = (value) => ({
      createMethod: "POST",
      createEndpoint: "/ops/api/sources",
      cleanupEndpoint: `/ops/api/sources/${encodeURIComponent(value.sourceId)}`,
      collectionEndpoint: "/ops/api/sources",
      collectionRecordsKey: "sources",
      recordIdField: "sourceId",
      expectedCreateStatuses: [201],
      responseField: "source",
      recordId: value.sourceId,
      payload: value,
    });
    const viewFixture = (value) => ({
      createMethod: "POST",
      createEndpoint: "/ops/api/views",
      cleanupEndpoint: `/ops/api/views/${encodeURIComponent(value.viewId)}`,
      collectionEndpoint: "/ops/api/views",
      collectionRecordsKey: "views",
      recordIdField: "viewId",
      expectedCreateStatuses: [201],
      responseField: "view",
      recordId: value.viewId,
      payload: value,
    });
    fixtures.push(sourceFixture(source));
    if(item.caseId==="RULE-100"){
      // View의 중복 우선순위는 별도 소스의 정상 등록 규칙으로만 만든다.
      // 새 편집기의 기본 우선순위 0과 등록된 API 저장 9890은 서로 다른 거부 관측이다.
      const second={...source,sourceId:"93102",file:"93102.mp4",displayName:"REVIEW4 RULE-100 secondary"};
      fixtures.push(sourceFixture(second));
      view.allowedRuleIds.push("98902");
      for(const rule of [vaRuleFor("98901",0),vaRuleFor("98902",vaRule.priority,{kind:"file",file:second.file})]){
        const endpoint="/lab/analysis/va-rules/"+rule.id;
        fixtures.push({createMethod:"PUT",createEndpoint:endpoint,readbackEndpoint:endpoint,
          cleanupEndpoint:endpoint,payload:rule});
      }
    }
    if (controlFixture || ["RULE-095", "RULE-096", "RULE-097", "RULE-098", "RULE-100"].includes(item.caseId)) {
      fixtures.push({
        createMethod: "PUT", createEndpoint: `/lab/analysis/va-rules/${vaRuleId}`,
        readbackEndpoint: `/lab/analysis/va-rules/${vaRuleId}`,
        cleanupEndpoint: `/lab/analysis/va-rules/${vaRuleId}`,
        payload: vaRule,
      });
    }
    let blockedSource = null;
    let blockedView = null;
    let disallowedVaRule = null;
    if (item.caseId === "RULE-097") {
      const disallowedRuleId = "98970";
      disallowedVaRule = vaRuleFor(disallowedRuleId, Number(disallowedRuleId), { kind: "file", file: source.file });
      blockedSource = {
        ...source,
        sourceId: relationshipIdentity.blockedSourceId,
        displayName: "REVIEW4 RULE-097 blocked source",
        file: "rule-097-blocked-source.mp4",
      };
      blockedView = {
        ...view,
        viewId: relationshipIdentity.blockedViewId,
        sourceId: blockedSource.sourceId,
        displayName: "REVIEW4 RULE-097 blocked view",
        defaultRuleId: "",
        allowedRuleIds: [],
      };
      fixtures.push(
        {
          createMethod: "PUT", createEndpoint: `/lab/analysis/va-rules/${disallowedRuleId}`,
          readbackEndpoint: `/lab/analysis/va-rules/${disallowedRuleId}`,
          cleanupEndpoint: `/lab/analysis/va-rules/${disallowedRuleId}`,
          payload: disallowedVaRule,
        },
        sourceFixture(blockedSource),
      );
    }
    fixtures.push(viewFixture(view));
    if (blockedView) fixtures.push(viewFixture(blockedView));
    for (const fixture of fixtures) {
      if (fixture.collectionEndpoint) {
        const before = await requestEndpoint("GET", fixture.collectionEndpoint, null, item, context, [200], {
          roleOverride: "operator",
        });
        const records = Array.isArray(before.json?.[fixture.collectionRecordsKey])
          ? before.json[fixture.collectionRecordsKey]
          : [];
        assert(!records.some(record => String(record?.[fixture.recordIdField] || "") === fixture.recordId),
          `${item.caseId} relationship fixture already exists: ${fixture.collectionEndpoint}/${fixture.recordId}`);
      } else {
        await requestEndpoint("GET", fixture.readbackEndpoint, null, item, context, [404], {
          roleOverride: "operator",
        });
      }
      const write = await requestEndpoint(
        fixture.createMethod,
        fixture.createEndpoint,
        fixture.payload,
        item,
        context,
        fixture.expectedCreateStatuses || [200, 201],
        { roleOverride: "operator" },
      );
      // 생성 성공 뒤 응답·readback 검증이 실패해도 API cleanup 대상은 즉시 등록한다.
      context.transientApiCleanup.push(fixture.collectionEndpoint
        ? {
          endpoint: fixture.cleanupEndpoint,
          collectionEndpoint: fixture.collectionEndpoint,
          collectionRecordsKey: fixture.collectionRecordsKey,
          recordIdField: fixture.recordIdField,
          recordId: fixture.recordId,
        }
        : fixture.cleanupEndpoint);
      assert(write.json?.ok === true,
        `${item.caseId} relationship fixture create did not return ok=true: ${fixture.createMethod} ${fixture.createEndpoint}`);
      if (fixture.responseField) {
        assert(String(write.json?.[fixture.responseField]?.[fixture.recordIdField] || "") === fixture.recordId,
          `${item.caseId} relationship fixture create response identity mismatch: ${fixture.createEndpoint}`);
      }
      const readback = await requestEndpoint("GET", fixture.collectionEndpoint || fixture.readbackEndpoint, null, item, context, [200], {
        roleOverride: "operator",
      });
      if (fixture.collectionEndpoint) {
        const records = Array.isArray(readback.json?.[fixture.collectionRecordsKey])
          ? readback.json[fixture.collectionRecordsKey]
          : [];
        const record = records.find(value => String(value?.[fixture.recordIdField] || "") === fixture.recordId);
        assert(record?.enabled === fixture.payload.enabled,
          `${item.caseId} relationship fixture collection readback mismatch: ${fixture.collectionEndpoint}/${fixture.recordId}`);
      }
    }
    context.transientFixtureIds.push(profileId, templateId,
      ...(controlFixture ? [vaRuleId] : []),
      ...(["RULE-095", "RULE-096", "RULE-097", "RULE-098", "RULE-100"].includes(item.caseId) ? [vaRuleId] : []),
      ...(["RULE-093", "RULE-094", "RULE-101"].includes(item.caseId) ? [vaRuleId] : []),
      ...(item.caseId === "RULE-100" ? [context.fixtureId,"98901","98902"] : []),
      ...(disallowedVaRule ? [disallowedVaRule.id] : []),
      ...(item.caseId === "RULE-101" ? ["9681"] : []),
      ...(item.caseId === "RULE-094" ? ["9684", "9784"] : []));
    context.relationshipFixture = {
      profileId, templateId, vaRuleId, sourceId, viewId, source, view, vaRule,
      blockedSource, blockedView, disallowedVaRule,
      conflictVaRuleId: item.caseId === "RULE-100" ? context.fixtureId : "",
    };
    if (["RULE-097", "RULE-098"].includes(item.caseId)) {
      scopeRuntimeViewerToView(viewId);
    }
  }

  function scopeRuntimeViewerToViews(viewIds) {
    const identities = [...new Set((Array.isArray(viewIds) ? viewIds : [viewIds])
      .map(String).filter(Boolean))];
    const usersFile = descriptor.auth?.usersFile;
    const username = descriptor.auth?.usernames?.viewer;
    assert(usersFile && username && identities.length > 0,
      "viewer scope fixture binding is incomplete");
    const store = JSON.parse(fs.readFileSync(usersFile, "utf8"));
    const viewer = (store.users || []).find(user => user.username === username);
    assert(viewer?.role === "viewer", "runtime viewer fixture account is unavailable");
    viewer.viewId = identities[0];
    viewer.scopes = [...new Set(identities.flatMap(fixtureViewerScopes))];
    writePrivateJson(usersFile, store);
  }

  function scopeRuntimeViewerToView(viewId) {
    scopeRuntimeViewerToViews([viewId]);
  }

  async function seedRule103ReplayFixtures(item, context) {
    const polygon = points => ({ type: "polygon", points });
    const destination = {
      id: "9915", enabled: true, ruleKind: "basic", analysis: { classes: ["person"] },
      event: { type: "presence", region: polygon([{ x: 0.7, y: 0.1 }, { x: 0.9, y: 0.1 }, { x: 0.9, y: 0.5 }, { x: 0.7, y: 0.5 }]), minConfidence: 0.99, minDurationMs: 0 },
    };
    const configured = {
      id: "9913", enabled: true, ruleKind: "scenario", analysis: { classes: ["person"] },
      event: { type: "re-entry", region: polygon([{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.1 }, { x: 0.4, y: 0.5 }, { x: 0.1, y: 0.5 }]), minConfidence: 0.1, minDurationMs: 0 },
      scenario: { type: "re-entry", enabled: true, reEntryWindowMs: 3000, reEntryMode: "configured-zones", reEntryZoneIds: ["9915"], cooldownMs: 1000, targetClasses: ["person"] },
    };
    const defaultRule = {
      id: "9914", enabled: true, ruleKind: "scenario", analysis: { classes: ["person"] },
      event: { type: "re-entry", region: polygon([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }, { x: 0.1, y: 0.5 }]), minConfidence: 0.1, minDurationMs: 0 },
      scenario: { type: "re-entry", enabled: true, reEntryWindowMs: 3000, cooldownMs: 1000, targetClasses: ["person"] },
    };
    for (const payload of [destination, configured, defaultRule]) {
      const endpoint = `/lab/analysis/rules/${payload.id}`;
      await requestEndpoint("GET", endpoint, null, item, context, [404], { roleOverride: "operator" });
      await requestEndpoint("PUT", endpoint, payload, item, context, [200, 201], { roleOverride: "operator" });
      const detail = await requestEndpoint("GET", endpoint, null, item, context, [200], { roleOverride: "operator" });
      assert(String(detail.json?.rule?.id || "") === payload.id &&
        String(detail.json?.rule?.event?.type || "") === payload.event.type,
      `${item.caseId} exact saved rule GET drift: ${payload.id}`);
      context.transientApiCleanup.push(endpoint);
      context.transientFixtureIds.push(payload.id);
    }
    const catalog = await requestEndpoint("GET", "/ops/api/rules/catalog", null, item, context, [200], { roleOverride: "operator" });
    context.exactRuntimeFixture = { configured, defaultRule, destination, seededCatalog: stableJson(catalog.json) };
  }

  async function cleanupTransientApiSeeds(item, context) {
    const cleanupEntries = [...context.transientApiCleanup].map(entry => typeof entry === "string" ? { endpoint: entry } : entry);
    for (const { endpoint, roleOverride = "operator" } of [...cleanupEntries].reverse()) {
      const deletion = await requestEndpoint("DELETE", endpoint, null, item, context, [200, 404], {
        freshRole: true,
        roleOverride,
      });
      if (context.sessionReturn?.sessionDigest === sha256Text(endpoint)) context.sessionReturn.deleted = deletion.status;
    }
    context.transientApiCleanup = [];
    for (const entry of cleanupEntries) {
      const { endpoint } = entry;
      const sourceKind = endpoint.startsWith("/ops/api/sources/") ? "source" :
        (endpoint.startsWith("/ops/api/views/") ? "view" : "");
      const sourceViewSoftDelete = Boolean(sourceKind);
      const collectionEndpoint = entry.collectionEndpoint || (sourceKind === "source"
        ? "/ops/api/sources"
        : (sourceKind === "view" ? "/ops/api/views" : ""));
      const collectionRecordsKey = entry.collectionRecordsKey || (sourceKind === "source" ? "sources" : "views");
      const recordIdField = entry.recordIdField || (sourceKind === "source" ? "sourceId" : "viewId");
      const recordId = entry.recordId || decodeURIComponent(endpoint.slice(endpoint.lastIndexOf("/") + 1));
      const readback = await requestEndpoint("GET", collectionEndpoint || endpoint, null, item, context,
        sourceViewSoftDelete ? [200] : [404], {
        freshRole: true,
        roleOverride: "operator",
      });
      if (context.sessionReturn?.sessionDigest === sha256Text(endpoint)) context.sessionReturn.absent = readback.status;
      if (sourceViewSoftDelete) {
        const records = Array.isArray(readback.json?.[collectionRecordsKey])
          ? readback.json[collectionRecordsKey]
          : [];
        const record = records.find(value => String(value?.[recordIdField] || "") === recordId);
        assert(record?.enabled === false,
          `${item.caseId} transient source/view fixture was not soft-disabled in collection readback before snapshot restoration`);
      }
    }
    const catalog = await requestEndpoint(
      "GET", "/ops/api/rules/catalog", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const fixtureIds = new Set(["3920001", "3920002", "3920003", ...context.transientFixtureIds].map(String));
    const leaked = [
      ...(catalog.json?.profiles || []),
      ...(catalog.json?.rules || []),
      ...(catalog.json?.vaRules || []),
    ].some(value => fixtureIds.has(String(value?.id || value?.ruleId || value?.profileId || "")));
    assert(!leaked, `${item.caseId} transient rule catalog fixture remained after API cleanup`);
  }

  async function freshRoleStorageState(role, label = "case", expectedViewIds = [], disabledPeer) {
    if (role === "anonymous") return "";
    if (!descriptor) {
      const existing = roleStateMap.roles?.[role];
      assert(existing, `role state missing for ${role}`);
      return resolvePath(rootDir, existing);
    }
    const username = descriptor.auth?.usernames?.[role];
    const password = roleSecrets.roles?.[role];
    assert(username && password, `fresh role credential missing for ${role}`);
    const usersFile = descriptor.auth?.usersFile || "";
    assert(usersFile && fs.existsSync(usersFile), `fresh ${role} users store is missing`);
    const login = await runAuthoritativeReadbackWithSnapshotRestore({
      snapshots: snapshotStateFiles([usersFile]),
      label: `fresh ${role} session login`,
      readback: async () => {
        const response = await postForm(`${httpBase}/login`, { username, password });
        assert(response.status === 302, `fresh ${role} login failed with HTTP ${response.status}`);
        const cookie = cookieFromResponse(response);
        const whoami = await requestJson(`${httpBase}/auth/whoami`, { cookie });
        return { cookie, whoami };
      },
    });
    const { cookie, whoami } = login;
    assert(whoami.status === 200 && whoami.json?.authenticated === true &&
      whoami.json?.username === username && whoami.json?.role === role,
    `fresh role whoami mismatch for ${role}: ${whoami.status}/${whoami.json?.role || ""}`);
    if (role === "viewer") {
      const usersStore = JSON.parse(fs.readFileSync(descriptor.auth.usersFile, "utf8"));
      const expectedViewer = (usersStore.users || []).find(user => user.username === username);
      assert(expectedViewer?.role === "viewer", "fresh viewer account is unavailable in the authoritative store");
      const expectedScopes = [...new Set((expectedViewer.scopes || []).map(String))].sort();
      const observedScopes = [...new Set((whoami.json?.scopes || []).map(String))].sort();
      assert(stableJson(observedScopes) === stableJson(expectedScopes),
        `fresh viewer principal scopes differ from the authoritative store`);
      const scopedViewIds = expectedScopes
        .filter(scope => scope.startsWith("view:read:"))
        .map(scope => scope.slice("view:read:".length))
        .filter(Boolean)
        .sort();
      const expectedIds = [...new Set((expectedViewIds || []).map(String).filter(Boolean))].sort();
      assert(scopedViewIds.length > 0,
        "fresh viewer requires at least one authoritative view scope");
      const storedViewId = String(expectedViewer.viewId || "");
      const expectedViewId = storedViewId || scopedViewIds[0];
      assert(!storedViewId || scopedViewIds.includes(storedViewId),
        "fresh viewer stored viewId is absent from the authoritative view scopes");
      if (expectedIds.length > 0) {
        assert(stableJson(scopedViewIds) === stableJson(expectedIds),
          "fresh viewer authoritative view scopes differ from the case fixture binding");
      } else {
        assert(scopedViewIds.length === 1,
          `fresh viewer requires exactly one default view scope: ${scopedViewIds.length}`);
      }
      const views = await requestJson(`${httpBase}/client/api/views`, { cookie });
      const visibleViews = Array.isArray(views.json?.views) ? views.json.views : [];
      const visibleViewIds = visibleViews.map(value => String(value?.viewId || "")).sort();
      if(disabledPeer)assert(expectedIds.length===2 && expectedIds.includes(disabledPeer) &&
        expectedViewId!==disabledPeer,"wrong disabled peer");
      const expectedVisibleIds = expectedIds.length > 0 ? expectedIds.filter(id=>id!==disabledPeer) : [expectedViewId];
      assert(views.status === 200 &&
        stableJson(visibleViewIds) === stableJson(expectedVisibleIds),
      `fresh viewer assigned view list mismatch for ${expectedVisibleIds.join(",")}`);
      const detail = await requestJson(
        `${httpBase}/client/api/views/${encodeURIComponent(expectedViewId)}`,
        { cookie },
      );
      assert(detail.status === 200 &&
        String(detail.json?.view?.viewId || "") === expectedViewId,
      `fresh viewer assigned view detail mismatch for ${expectedViewId}`);
    }
    const storagePath = path.join(descriptor.temporaryRoot, "role-states", `${safeName(label)}-${role}.json`);
    fs.mkdirSync(path.dirname(storagePath), { recursive: true });
    writePrivateJson(storagePath, storageStateForCookie(cookie, httpBase));
    return storagePath;
  }

  function resolveSecretRef(secretRef, { item, field, caseContext } = {}) {
    assert(typeof secretRef === "string" && secretRef, "runtime secretRef missing");
    if (secretRef === `${item?.caseId}:local-setup-code`) {
      assert(field === "setupCode" && caseContext?.localSetupCodeFile === descriptor.auth.usersFile + ".setup-code" &&
        activeCases.get(item.caseId) === caseContext, "setup credential outside the prepared case");
      const value = fs.readFileSync(caseContext.localSetupCodeFile, "utf8");
      registerObservedSecret(item, caseContext, "local-setup-code", value);
      return value;
    }
    if (runtimeSecrets.has(secretRef)) return runtimeSecrets.get(secretRef);
    let value = roleSecrets.refs?.[secretRef] || "";
    if (!value && secretRef.endsWith(":fixture-current-password")) {
      value = roleSecrets.roles?.[item?.accountRole] || "";
    }
    if (!value && secretRef.endsWith(":fixture-password")) {
      value = generatedPassword();
    }
    assert(value, `${item?.caseId || "case"} runtime secret was not produced for ${field || secretRef}`);
    runtimeSecrets.set(secretRef, value);
    if (caseContext) caseContext.secretRefs.add(secretRef);
    return value;
  }

  async function switchActionRoleSession(browser, item, action, caseContext) {
    const binding = (item.workflow.setup || []).find(setup =>
      setup.kind === "bind-action-role-session" && setup.route === action.route);
    if (!binding) return { switched: false, role: item.accountRole };
    const statePath = caseContext.actionRoleStatePaths[binding.accountRole] ??
      await freshRoleStorageState(binding.accountRole, `${item.caseId}-action-late`);
    await browser.replaceStorageState(statePath);
    return { switched: true, role: binding.accountRole, storageStatePath: statePath };
  }

  async function observeRuleViewerDenial(item, context) {
    const viewer = {pollState:await freshRoleStorageState("viewer",`${item.caseId}-output-role`),roleOverride:"viewer"};
    const principal = await requestEndpoint("GET","/auth/whoami",null,item,context,[200],viewer);
    assert(principal.json?.authenticated===true && principal.json.role==="viewer","missing viewer role");
    const route = "/ops/rules";
    const response = await fetch(`${httpBase}${route}`,{redirect:"manual",
      headers:{Cookie:cookieHeaderFromStorageState(viewer.pollState)}});
    const html=await response.text();
    assert(html.trim(),"empty viewer response");
    const exposure=ruleViewerExposure(html);
    return {role:principal.json.role,path:route,status:response.status,
      outputControls:Boolean(exposure),...(exposure && {exposure})};
  }

  async function restoreCase(item, caseContext, browser = null) {
    assert(caseContext?.prepared === true, `${item.caseId} case runtime was not prepared`);
    closePublication(caseContext);
    if (caseContext.eventSourceHealthFixture) {
      const readback = await disableEvt003SourceHealthFixtureForTeardown(item, caseContext);
      caseContext.cleanupResults.push({
        cleanupId: `${item.caseId}:source-health-registry-disable`,
        status: "PASS",
        source: "soft-disable-readback-before-isolated-runtime-teardown",
        readback,
      });
    }
    for (const cleanup of item.workflow.cleanup || []) {
      if (["no-op-cleanup", "reset-local-ui-route", "restore-local-control"].includes(cleanup.kind)) continue;
      assert(["restore-fixture-state", "delete-created-fixture"].includes(cleanup.kind),
        `${item.caseId} unsupported mutation cleanup kind: ${cleanup.kind}`);
      let result;
      if (cleanup.inverseAction?.endpoint) {
        result = await executeEndpointCleanup(item, cleanup, caseContext);
      } else {
        const restoreType = cleanup.inverseAction?.localAction?.type || "";
        try {
          if (restoreType === "restore-product-fixture-snapshot") {
            if (item.caseId === "RULE-006" || ruleControls[item.caseId]?.kind === "reference-warning") {
              const errors=[];
              try { await cleanupTransientApiSeeds(item, caseContext); } catch (error) { errors.push(error); }
              try { await restoreProductMutationState(item, caseContext); } catch (error) { errors.push(error); }
              if (errors.length) throw new AggregateError(errors,"reference cleanup failed");
            } else await restoreProductMutationState(item, caseContext);
          } else if (restoreType === "restore-source-view-snapshot") {
            await restoreSourceViewState(item, caseContext);
          } else {
            assert(["restore-auth-fixture-snapshot", "restore-file-backed-fixture-snapshot"].includes(restoreType),
              `${item.caseId} unsupported runtime snapshot restore type: ${restoreType}`);
          }
        } finally {
          // 소유가 불명확한 생성 실패에서는 파일 복원으로 다른 행을 덮어쓰지도 않는다.
          if (!caseContext.reviewedFixtureId || caseContext.channelCleanupVerified) restoreStateFiles(caseContext.snapshots);
        }
        result = {
          status: "PASS",
          source: restoreType === "restore-product-fixture-snapshot"
            ? "product-memory-and-file-snapshot-restore"
            : (restoreType === "restore-source-view-snapshot"
                ? "source-view-isolation-and-file-snapshot-restore"
                : "exact-file-snapshot-restore"),
        };
      }
      const readback = await verifyCleanupReadback(item, cleanup, caseContext, result);
      caseContext.cleanupResults.push({ cleanupId: cleanup.cleanupId, ...result, readback });
    }
    if (item.caseId === "UI-004") {
      const formInput = (item.workflow.inputs || []).find(input => input.kind === "form-values");
      const originalPassword = resolveSecretRef(formInput?.actualValue?.currentPassword?.secretRef, {
        item,
        field: "currentPassword",
        caseContext,
      });
      const username = descriptor.auth?.usernames?.[item.accountRole] || "";
      const restoredLogin = await runAuthoritativeReadbackWithSnapshotRestore({
        snapshots: caseContext.snapshots,
        label: `${item.caseId} original-password login`,
        readback: () => postForm(`${httpBase}/login`, {
          username,
          password: originalPassword,
        }),
      });
      assert(restoredLogin.status === 302,
        `${item.caseId} original password login failed after exact snapshot restoration`);
      caseContext.cleanupResults.push({
        cleanupId: `${item.caseId}:after-cleanup-original-login`,
        status: "PASS",
        source: "restored-auth-store-final-login",
        readback: {
          status: "PASS",
          loginStatus: restoredLogin.status,
          authoritativeStateRestoredAfterReadback: true,
        },
      });
    }
    if (caseContext.transientStateSeeded) {
      if (caseContext.transientApiCleanup.length > 0) {
        await cleanupTransientApiSeeds(item, caseContext);
      }
      restoreStateFiles(caseContext.snapshots);
      if (eventReviewMutationCaseIds.has(item.caseId)) {
        const eventSnapshot = caseContext.snapshots.find(snapshot =>
          snapshot.path === path.resolve(descriptor.eventStoragePath));
        const reviewSnapshot = caseContext.snapshots.find(snapshot =>
          path.basename(snapshot.path) === ".media_server.event_reviews.jsonl");
        assert(eventSnapshot && reviewSnapshot,
          `${item.caseId} mutation storage snapshots are incomplete`);
        assert(stateSnapshotEqual(eventSnapshot),
          `${item.caseId} EventRecord storage byte restoration failed`);
        assert(stateSnapshotEqual(reviewSnapshot),
          `${item.caseId} review storage byte restoration failed`);
        for (const eventId of caseContext.catalogBindings.eventIds || []) {
          const review = await requestEndpoint(
            "GET",
            `/ops/api/events/reviews/${encodeURIComponent(eventId)}`,
            null,
            item,
            caseContext,
            [200],
            { freshRole: true, roleOverride: "operator" },
          );
          validateEventReviewCollectionAbsence({
            caseId: item.caseId,
            eventId,
            phase: "after-restore",
            status: review.status,
            envelope: review.json,
          });
          const audit = await requestEndpoint(
            "GET",
            `/ops/api/audit?eventId=${encodeURIComponent(eventId)}`,
            null,
            item,
            caseContext,
            [200],
            { freshRole: true, roleOverride: "operator" },
          );
          const entries = Array.isArray(audit.json?.entries) ? audit.json.entries : [];
          assert(!entries.some(entry => String(entry?.eventId || entry?.targetId || "") === eventId),
            `${item.caseId} mutation audit fixture remains after snapshot cleanup`);
        }
        caseContext.cleanupResults.push({
          cleanupId: `${item.caseId}:mutation-api-readback`,
          status: "PASS",
          source: "fresh-review-and-audit-api-readback-after-snapshot-restore",
          readback: {
            reviewCollectionStatus: 200,
            fixtureAbsent: true,
            eventRecordBytesRestored: true,
            reviewStorageBytesRestored: true,
          },
        });
      }
      const alertIds = caseContext.catalogBindings.alertIds || [];
      if (alertIds.length > 0) {
        const alertReadback = await requestEndpoint(
          "GET",
          "/ops/api/alerts/deliveries",
          null,
          item,
          caseContext,
          [200],
          { freshRole: true, roleOverride: "operator" },
        );
        const integrations = Array.isArray(alertReadback.json?.integrations)
          ? alertReadback.json.integrations
          : [];
        const attempts = Array.isArray(alertReadback.json?.attempts)
          ? alertReadback.json.attempts
          : [];
        for (const alertId of alertIds) {
          assert(!integrations.some(value => String(value?.id || "") === alertId),
            `${item.caseId} alert delivery fixture remains after snapshot cleanup`);
          assert(!attempts.some(value => String(value?.deliveryId || value?.id || "") === alertId),
            `${item.caseId} alert delivery attempt remains after snapshot cleanup`);
        }
        caseContext.cleanupResults.push({
          cleanupId: `${item.caseId}:alert-api-readback`,
          status: "PASS",
          source: "fresh-alert-list-api-readback-after-snapshot-restore",
        });
      }
      cleanupEventRecordFixtureArtifacts(caseContext);
      caseContext.cleanupResults.push({
        cleanupId: `${item.caseId}:restore-transient-state`,
        status: "PASS",
        source: "test-owned-transient-api-delete-and-file-snapshot-restore",
      });
    }
    let returnFailure;
    if (item.caseId === "EVT-004") {
      try {
        assert(caseContext.timelineReturnRequired && caseContext.evt004TimelineIsolationEvidence?.pass &&
          (caseContext.isolatedDiagnostic || caseContext.sessionReceipt?.seal === sealSession(caseContext.sessionReceipt.record)),
        "EVT session return evidence incomplete");
        const runtime = await requestEndpoint(
          "GET", "/ops/api/runtime/status", null, item, caseContext, [200],
          { freshRole: true, roleOverride: "operator" },
        );
        const observedIdentity = evt004RuntimeStateIdentity(evt004RuntimeState(runtime.json));
        // 최초 복원과 대체 복원의 실제 카운터를 각각 남긴다. 불일치는 계속 실패다.
        (caseContext.timelineRestoreObservations ??= []).push({
          expected: JSON.parse(caseContext.evt004TimelineTargetStateIdentity),
          observed: JSON.parse(observedIdentity),
        });
        assert(observedIdentity === caseContext.evt004TimelineTargetStateIdentity,
          "EVT-004 post-cleanup runtime state identity differs from the isolated baseline");
        caseContext.cleanupResults.push({
          cleanupId: `${item.caseId}:timeline-residue-state-identity`,
          status: "PASS",
          source: "acceptance-owned-runtime-residue-scoped-isolation",
          readback: {
            ownedKindCounts: structuredClone(
              caseContext.evt004TimelineIsolationEvidence.ownedKindCounts),
            nonOwnedKindCounts: structuredClone(
              caseContext.evt004TimelineIsolationEvidence.nonOwnedKindCounts),
            removedIdentityDigest:
              caseContext.evt004TimelineIsolationEvidence.removedIdentityDigest,
            restoredIdentityDigest:
              caseContext.evt004TimelineIsolationEvidence.restoredIdentityDigest,
            receipt: caseContext.sessionReceipt,
            samples: caseContext.drainSamples,
            beforeDrain: caseContext.beforeDrain,
            afterDrain: caseContext.afterDrain,
            final: JSON.parse(observedIdentity),
            postCleanupStateIdentityDigest: crypto.createHash("sha256")
              .update(observedIdentity).digest("hex"),
            finalStateRestored: true,
          },
        });
      } catch (error) {
        returnFailure = error;
      }
    }
    try {
      const unexpectedStateChange = !stateFilesEqual(caseContext.snapshots);
      if (unexpectedStateChange) restoreStateFiles(caseContext.snapshots);
      const finalStateRestored = stateFilesEqual(caseContext.snapshots);
      caseContext.cleanupResults.push({
        cleanupId: `${item.caseId}:authoritative-state-boundary`,
        status: unexpectedStateChange ? "FAIL" : "PASS",
        source: "acceptance-owned-state-file-byte-readback",
        unexpectedStateChange,
        finalStateRestored,
      });
      if (item.caseId === "EVT-004") {
        // 경로나 인증 파일 원문을 공개하지 않고 생성 전과 최종 재판독을 독립 비교한다.
        const fingerprint = snapshots => crypto.createHmac("sha256", roleSecrets.roles.operator)
          .update(stableJson(snapshots.map(({ path, exists, bytes }) => ({ path, exists, bytes })))).digest("hex");
        const paths = caseContext.snapshots.map(snapshot => snapshot.path);
        const files = { count: paths.length, includesRootLog: paths.includes(path.resolve(rootDir, ".media_server.log")),
          expected: fingerprint(caseContext.snapshots), observed: fingerprint(snapshotStateFiles(paths)),
          unexpectedStateChange, finalStateRestored };
        (caseContext.fileReturnObservations ??= []).push(files);
        caseContext.cleanupResults.at(-1).files = files;

        assert(files.count > 0 && files.includesRootLog, "EVT file restoration evidence missing");
        assert(files.expected === files.observed, "EVT file restoration fingerprint differs");
      }
      assert(finalStateRestored, `${item.caseId} authoritative state cleanup restoration failed`);
      assert(!unexpectedStateChange,
        `${item.caseId} cleanup/readback left authoritative state changed`);
    } catch (error) {
      if (item.caseId === "EVT-004") caseContext.fileReturnFailed = true;
      throw returnFailure || error;
    }
    if (returnFailure) throw returnFailure;
    if (item.caseId === "EVT-001") {
      const record = caseContext.sessionReturn;
      const receipt = { record, seal: sealSession(record) };
      pendingReceipt = receipt;
      caseContext.cleanupResults.push({ cleanupId: "EVT-001:session-return", status: "PASS", receipt });
    }
    activeCases.delete(item.caseId);
    if (browser) await browser.setCorrelationId(`${item.caseId}:cleanup-complete`);
    return caseContext.cleanupResults;
  }

  async function verifyCleanupReadback(item, cleanup, caseContext, cleanupResult = {}) {
    assert(cleanup.afterReadback?.identity &&
      ["absent", "equal-before", "inactive-or-equal-before"].includes(cleanup.afterReadback.expectation),
      `${item.caseId} cleanup readback contract incomplete`);
    if (cleanup.inverseAction?.endpoint) {
      const endpoint = expandFixturePath(cleanup.inverseAction.endpoint.path, caseContext.fixtureId);
      const observed = await freshAuthoritativeReadback(endpoint, item, caseContext);
      if (cleanup.afterReadback.expectation === "absent") {
        assert(observed === null, `${item.caseId} cleanup fixture remains after delete`);
      } else {
        assert(stableJson(observed) === stableJson(caseContext.cleanupOriginalRecord),
          `${item.caseId} cleanup readback differs from before snapshot`);
      }
    } else {
      assert(stateFilesEqual(caseContext.snapshots), `${item.caseId} file snapshot cleanup readback mismatch`);
      if (caseContext.beforeRecordEndpoint) {
        const observed = await freshAuthoritativeReadback(
          caseContext.beforeRecordEndpoint,
          item,
          caseContext,
          { eventReviewMode: "cleanup-original" },
        );
        if (cleanup.afterReadback.expectation === "absent") {
          assert(observed === null,
            `${item.caseId} fresh authoritative cleanup readback expected an absent fixture`);
          if (item.caseId === "AUTH-020") {
            assertAuthFixtureAbsentFromUsersFile(
              descriptor.auth?.usersFile || "",
              caseContext.fixtureId,
            );
          }
        } else if (cleanup.afterReadback.expectation === "inactive-or-equal-before") {
          assertInactiveOrEqualBeforeCleanup({
            caseId: item.caseId,
            observed,
            expectedRecord: caseContext.cleanupOriginalRecord,
          });
        } else {
          assert(stableJson(observed) === stableJson(caseContext.cleanupOriginalRecord),
            `${item.caseId} fresh authoritative cleanup readback differs from the original state`);
        }
      }
    }
    return {
      status: "PASS",
      identity: cleanup.afterReadback.identity,
      expectation: cleanup.afterReadback.expectation,
      cleanupSource: cleanupResult.source || "runtime-owner",
    };
  }

  function assertSecretsAbsentFromArtifacts(outputRoot) {
    const secretValues = retainedSecretValues();
    assert(secretValues.length > 0, "case runtime secret artifact scan has no retained secret values");
    const roots = [...new Set([outputRoot, descriptor?.temporaryRoot]
      .filter(Boolean)
      .map(value => path.resolve(value)))];
    const scans = roots.map(root => assertSecretValuesAbsentFromTree(root, secretValues));
    return {
      status: "PASS",
      verificationSource: "case-runtime-exact-and-throwaway-byte-scan-before-secret-release",
      scannedFiles: scans.reduce((sum, item) => sum + item.scannedFiles, 0),
      scannedBytes: scans.reduce((sum, item) => sum + item.scannedBytes, 0),
      roots: roots.length,
    };
  }

  function assertRetainedSecretsAbsentFromSerializedValue(serializedValue) {
    assert(typeof serializedValue === "string",
      "serialized summary secret scan requires a string value");
    const secretValues = retainedSecretValues();
    assert(secretValues.length > 0,
      "serialized summary secret scan has no retained secret values");
    assert(!secretValues.some(secret => serializedValue.includes(secret)),
      "serialized value contains a retained runtime secret");
    return {
      status: "PASS",
      verificationSource: "case-runtime-retained-secret-exact-value-scan-before-secret-release",
      scannedBytes: Buffer.byteLength(serializedValue),
      retainedSecretCount: secretValues.length,
    };
  }

  function removeTaintedArtifacts(outputRoot) {
    const secretValues = retainedSecretValues();
    assert(secretValues.length > 0,
      "case runtime tainted artifact removal has no retained secret values");
    const roots = [...new Set([outputRoot, descriptor?.temporaryRoot]
      .filter(Boolean)
      .map(value => path.resolve(value)))];
    const removals = roots.map(root => removeSecretBearingArtifacts(root, secretValues));
    return {
      status: "PASS",
      removedArtifactCount: removals.reduce(
        (sum, item) => sum + item.removedArtifacts.length, 0),
      roots: roots.length,
    };
  }

  function retainedSecretValues() {
    return [...new Set([
      ...Object.values(roleSecrets.roles || {}),
      ...Object.values(roleSecrets.refs || {}),
      ...runtimeSecrets.values(),
    ].filter(Boolean))];
  }

  function releaseSecrets() {
    runtimeSecrets.clear();
    for (const values of [roleSecrets.roles || {}, roleSecrets.refs || {}]) {
      for (const key of Object.keys(values)) values[key] = "";
    }
    delete process.env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  }

  function registerObservedSecret(item, caseContext, kind, value) {
    assert(item?.caseId && caseContext?.caseId === item.caseId && activeCases.get(item.caseId) === caseContext,
      "runtime secret registration is not bound to the active exact case");
    assert(typeof kind === "string" && /^[a-z0-9-]+$/.test(kind),
      `${item.caseId} runtime secret kind is invalid`);
    assert(typeof value === "string" && value.length > 0,
      `${item.caseId} observed runtime secret is empty`);
    const secretRef = `${item.caseId}:${kind}`;
    const existing = runtimeSecrets.get(secretRef);
    assert(!existing || existing === value,
      `${item.caseId} observed runtime secret changed within one case`);
    runtimeSecrets.set(secretRef, value);
    caseContext.secretRefs.add(secretRef);
  }

  async function verifyRejectedActionReadback(item, context) {
    const input = (item.workflow.inputs || []).find(value => value.kind === "rejected-endpoint-fixture");
    assert(input, `${item.caseId} rejected endpoint fixture is missing`);
    if (["RULE-093", "RULE-094", "RULE-095", "RULE-096", "RULE-097", "RULE-098", "RULE-100", "RULE-101"].includes(item.caseId)) {
      return verifyRuleRelationshipRejectedReadback(item, context);
    }
    if (item.caseId !== "RULE-092") {
      throw new Error(`${item.caseId} rejected endpoint runtime adapter is not implemented`);
    }
    const duplicateId = String(input.actualValue?.body?.duplicateId || "9201");
    const detail = await requestEndpoint(
      "GET", `/lab/analysis/rules/${encodeURIComponent(duplicateId)}`, null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const payload = detail.json?.rule;
    assert(payload?.id === duplicateId, `${item.caseId} duplicate source rule is missing`);
    const before = await requestEndpoint(
      "GET", "/lab/analysis/rules", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const beforeRules = Array.isArray(before.json?.rules) ? before.json.rules : [];
    const beforeCount = beforeRules.filter(rule => String(rule?.id || "") === duplicateId).length;
    const rejected = await requestEndpoint(
      "POST", "/lab/analysis/rules", payload, item, context, [400],
      { freshRole: true, roleOverride: "operator" },
    );
    assert(String(rejected.json?.error || "").includes("already exists"),
      `${item.caseId} duplicate create did not return the exact rejection`);
    const after = await requestEndpoint(
      "GET", "/lab/analysis/rules", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const afterRules = Array.isArray(after.json?.rules) ? after.json.rules : [];
    const afterCount = afterRules.filter(rule => String(rule?.id || "") === duplicateId).length;
    assert(beforeCount === 1 && afterCount === beforeCount && stableJson(afterRules) === stableJson(beforeRules),
      `${item.caseId} duplicate rejection changed the authoritative registry`);
    return {
      schema: "media-server.v390-ui-rejected-action-readback.v1",
      fixtureId: duplicateId,
      method: "POST",
      endpoint: "/lab/analysis/rules",
      httpStatus: rejected.status,
      errorMatched: true,
      registryUnchanged: true,
      beforeCount,
      afterCount,
    };
  }

  async function verifyRuleRelationshipRejectedReadback(item, context) {
    const fixture = context.relationshipFixture;
    assert(fixture, `${item.caseId} relationship runtime fixture is missing`);
    const request = (method, endpoint, payload, statuses) => requestEndpoint(
      method, endpoint, payload, item, context, statuses,
      { freshRole: true, roleOverride: "operator" },
    );
    const viewerRequest = (method, endpoint, payload, statuses) => requestEndpoint(
      method, endpoint, payload, item, context, statuses,
      { freshRole: true, roleOverride: "viewer" },
    );
    const before = await request("GET", "/lab/analysis/va-rules", null, [200]);
    const beforeRules = Array.isArray(before.json?.vaRules) ? before.json.vaRules : [];
    const endpoint = `/lab/analysis/va-rules/${fixture.vaRuleId}`;
    const rejected = [];
    const productErrors = [];
    if (item.caseId === "RULE-101") {
      const analysisMismatch = structuredClone(fixture.vaRule);
      analysisMismatch.analysis.profileId = "9681";
      analysisMismatch.analysis.classes = ["person"];
      const analysisResponse = await request("PUT", endpoint, analysisMismatch, [400]);
      assert(String(analysisResponse.json?.error || "").includes("vaRule analysis.classes must include template analysis.classes"),
        `${item.caseId} analysis/template class rejection mismatch`);
      productErrors.push("vaRule analysis.classes must include template analysis.classes");
      const profileMismatch = structuredClone(fixture.vaRule);
      profileMismatch.analysis.profileId = "9691";
      profileMismatch.analysis.classes = ["vehicle"];
      const profileResponse = await request("PUT", endpoint, profileMismatch, [400]);
      assert(String(profileResponse.json?.error || "").includes("vaRule profile classes must include template analysis.classes"),
        `${item.caseId} profile/template class rejection mismatch`);
      productErrors.push("vaRule profile classes must include template analysis.classes");
      const afterRules = (await request("GET", "/lab/analysis/va-rules", null, [200])).json?.vaRules || [];
      assert(!afterRules.some(rule => String(rule?.id || "") === fixture.vaRuleId) &&
        stableJson(afterRules) === stableJson(beforeRules),
      `${item.caseId} rejected class mismatch reached the VA registry`);
      return {
        schema: "media-server.v390-ui-rejected-action-readback.v1",
        fixtureId: fixture.vaRuleId,
        variants: 2,
        httpStatuses: [analysisResponse.status, profileResponse.status],
        analysisTemplateMismatchRejected: true,
        profileTemplateMismatchRejected: true,
        rejectedRuleAbsent: true,
        registryUnchanged: true,
        runtimeProductResponseObserved: true,
        productErrors,
      };
    } else if (item.caseId === "RULE-097") {
      const assigned = await viewerRequest("GET", "/client/api/views", null, [200]);
      const assignedViews = Array.isArray(assigned.json?.views) ? assigned.json.views : [];
      assert(assignedViews.length === 1 && String(assignedViews[0]?.viewId || "") === fixture.viewId,
        `${item.caseId} viewer view list is not scoped to the assigned PublishedView`);
      const assignedDetail = await viewerRequest("GET", `/client/api/views/${fixture.viewId}`, null, [200]);
      assert(String(assignedDetail.json?.view?.viewId || "") === fixture.viewId &&
        (assignedDetail.json?.view?.allowedRuleIds || []).includes(fixture.vaRuleId),
      `${item.caseId} assigned PublishedView detail/allowlist mismatch`);
      const blockedDashboard = await viewerRequest(
        "GET", `/client/api/views/${fixture.blockedView.viewId}/dashboard`, null, [403, 404],
      );
      const blockedSession = await viewerRequest(
        "POST", `/client/api/views/${fixture.blockedView.viewId}/webrtc/session`, { overlayMode: "raw" }, [403, 404],
      );
      const disallowed = await viewerRequest(
        "POST", `/client/api/views/${fixture.viewId}/webrtc/session`,
        { overlayMode: "va-rule", ruleId: fixture.disallowedVaRule.id }, [400],
      );
      assert(String(disallowed.json?.error || "").includes("allowed vaRule is required for va-rule mode") &&
        !disallowed.json?.sessionId,
      `${item.caseId} assigned-view disallowed VA rule rejection mismatch`);
      rejected.push(blockedDashboard, blockedSession, disallowed);
      return {
        schema: "media-server.v390-ui-rejected-action-readback.v1",
        fixtureId: fixture.vaRuleId,
        assignedViewId: fixture.viewId,
        blockedViewId: fixture.blockedView.viewId,
        allowedRuleId: fixture.vaRuleId,
        disallowedRuleId: fixture.disallowedVaRule.id,
        visibleViewCount: assignedViews.length,
        httpStatuses: rejected.map(value => value.status),
        scopedViewerBoundaryObserved: true,
        sessionCreated: false,
      };
    } else if (item.caseId === "RULE-098") {
      const beforeViews = await viewerRequest("GET", "/client/api/views", null, [200]);
      const beforeView = (beforeViews.json?.views || []).find(value => String(value?.viewId || "") === fixture.viewId);
      assert(beforeView && !(beforeView.allowedRuleIds || []).includes(fixture.vaRuleId),
        `${item.caseId} precondition requires matching source with VA rule outside allowedRuleIds`);
      const response = await viewerRequest(
        "POST", `/client/api/views/${fixture.viewId}/webrtc/session`,
        { overlayMode: "va-rule", ruleId: fixture.vaRuleId }, [400],
      );
      assert(String(response.json?.error || "").includes("allowed vaRule is required for va-rule mode") &&
        !response.json?.sessionId,
      `${item.caseId} client VA rule allowlist rejection mismatch`);
      const afterViews = await viewerRequest("GET", "/client/api/views", null, [200]);
      const afterView = (afterViews.json?.views || []).find(value => String(value?.viewId || "") === fixture.viewId);
      assert(stableJson(afterView) === stableJson(beforeView),
        `${item.caseId} rejected client session changed the PublishedView readback`);
      const afterRules = (await request("GET", "/lab/analysis/va-rules", null, [200])).json?.vaRules || [];
      assert(stableJson(afterRules) === stableJson(beforeRules),
        `${item.caseId} rejected client session changed the VA registry`);
      return {
        schema: "media-server.v390-ui-rejected-action-readback.v1",
        fixtureId: fixture.vaRuleId,
        viewId: fixture.viewId,
        httpStatuses: [response.status],
        role: "viewer",
        responseSha256: sha256Text(response.text),
        errorSha256: sha256Text(response.json.error),
        errorMatched: true,
        allowlistUnchanged: true,
        registryUnchanged: true,
        sessionCreated: false,
      };
    } else if (item.caseId === "RULE-100") {
      const views=await request("GET","/ops/api/views",null,[200]);
      const view=views.json.views.find(row=>row.viewId===fixture.viewId);
      assert(view?.enabled && view.sourceId===fixture.sourceId && view.defaultRuleId===fixture.vaRuleId,
        "RULE-100 missing active View");
      const matrix={viewId:view.viewId,ruleIds:view.allowedRuleIds,rules:view.allowedRuleIds.map(id=>{
        const rule=beforeRules.find(row=>row.id===id);
        return {id:rule.id,enabled:rule.enabled,priority:rule.priority,source:mutationSourceWitness(rule.source)};
      })};
      const conflict = structuredClone(fixture.vaRule);
      conflict.id = fixture.conflictVaRuleId;
      conflict.name = "REVIEW4 RULE-100 priority conflict";
      conflict.priority = fixture.vaRule.priority;
      const response = await request(
        "PUT", `/lab/analysis/va-rules/${fixture.conflictVaRuleId}`, conflict, [400],
      );
      assert(String(response.json?.error || "").includes("vaRule priority conflicts with existing rule on same source"),
        `${item.caseId} same-source priority rejection mismatch`);
      productErrors.push(response.json.error);
      const afterRules = (await request("GET", "/lab/analysis/va-rules", null, [200])).json?.vaRules || [];
      assert(!afterRules.some(rule => String(rule?.id || "") === fixture.conflictVaRuleId) &&
        stableJson(afterRules) === stableJson(beforeRules),
      `${item.caseId} priority-conflict candidate reached the VA registry`);
      return {
        schema: "media-server.v390-ui-rejected-action-readback.v1",
        fixtureId: fixture.conflictVaRuleId,
        validRuleId: fixture.vaRuleId,
        httpStatuses: [response.status],
        matrix,
        priority:conflict.priority,
        responseSha256:sha256Text(response.text),
        errorMatched: true,
        rejectedRuleAbsent: true,
        registryUnchanged: true,
        runtimeProductResponseObserved: true,
        productErrors,
      };
    } else if (item.caseId === "RULE-093") {
      const missingProfile = structuredClone(fixture.vaRule);
      missingProfile.analysis.profileId = "9997";
      const profileResponse = await request("PUT", endpoint, missingProfile, [400]);
      assert(String(profileResponse.json?.error || "").includes("vaRule analysis.profileId does not exist"),
        `${item.caseId} missing-profile rejection mismatch`);
      productErrors.push("vaRule analysis.profileId does not exist");
      const missingTemplate = structuredClone(fixture.vaRule);
      missingTemplate.templateStart.ruleId = "9998";
      const templateResponse = await request("PUT", endpoint, missingTemplate, [400]);
      assert(String(templateResponse.json?.error || "").includes("vaRule templateStart.ruleId does not exist"),
        `${item.caseId} missing-template rejection mismatch`);
      productErrors.push("vaRule templateStart.ruleId does not exist");
      rejected.push(profileResponse, templateResponse);
    } else if (item.caseId === "RULE-094") {
      const inactiveProfile = structuredClone(fixture.vaRule);
      inactiveProfile.analysis.profileId = "9694";
      inactiveProfile.templateStart.ruleId = "9784";
      const profileResponse = await request("PUT", endpoint, inactiveProfile, [400]);
      assert(String(profileResponse.json?.error || "").includes("vaRule analysis.profileId is inactive"),
        `${item.caseId} inactive-profile rejection mismatch`);
      productErrors.push("vaRule analysis.profileId is inactive");
      const inactiveTemplate = structuredClone(fixture.vaRule);
      inactiveTemplate.analysis.profileId = "9684";
      inactiveTemplate.templateStart.ruleId = "9794";
      const templateResponse = await request("PUT", endpoint, inactiveTemplate, [400]);
      assert(String(templateResponse.json?.error || "").includes("vaRule templateStart.ruleId is inactive"),
        `${item.caseId} inactive-template rejection mismatch`);
      productErrors.push("vaRule templateStart.ruleId is inactive");
      rejected.push(profileResponse, templateResponse);
    } else if (item.caseId === "RULE-095") {
      const response = await request("POST", `/client/api/views/${fixture.viewId}/webrtc/session`,
        { overlayMode: "va-rule", ruleId: fixture.vaRuleId }, [400]);
      assert(String(response.json?.error || "").includes("vaRule source must match PublishedView source"),
        `${item.caseId} client source-mismatch rejection mismatch`);
      productErrors.push("vaRule source must match PublishedView source");
      rejected.push(response);
    } else {
      await request("PUT", `/ops/api/sources/${fixture.sourceId}`, { ...fixture.source, enabled: true }, [200]);
      await request("PUT", `/ops/api/views/${fixture.viewId}`, { ...fixture.view, enabled: false }, [200]);
      const inactiveView = await request("POST", `/client/api/views/${fixture.viewId}/webrtc/session`,
        { overlayMode: "va-rule", ruleId: fixture.vaRuleId }, [404]);
      assert(String(inactiveView.json?.error || "").includes("PublishedView not found"),
        `${item.caseId} inactive-view rejection mismatch`);
      productErrors.push("PublishedView not found");
      await request("PUT", `/ops/api/sources/${fixture.sourceId}`, { ...fixture.source, enabled: false }, [200]);
      await request("PUT", `/ops/api/views/${fixture.viewId}`, { ...fixture.view, enabled: true }, [200]);
      const inactiveChannel = await request("POST", `/client/api/views/${fixture.viewId}/webrtc/session`,
        { overlayMode: "va-rule", ruleId: fixture.vaRuleId }, [404]);
      assert(String(inactiveChannel.json?.error || "").includes("PublishedView source is not available"),
        `${item.caseId} inactive-channel rejection mismatch`);
      productErrors.push("PublishedView source is not available");
      await request("PUT", `/ops/api/views/${fixture.viewId}`, { ...fixture.view, enabled: false }, [200]);
      rejected.push(inactiveView, inactiveChannel);
    }
    const after = await request("GET", "/lab/analysis/va-rules", null, [200]);
    const afterRules = Array.isArray(after.json?.vaRules) ? after.json.vaRules : [];
    if (["RULE-093", "RULE-094"].includes(item.caseId)) {
      assert(!afterRules.some(rule => String(rule?.id || "") === fixture.vaRuleId),
        `${item.caseId} rejected VA rule was written`);
      assert(stableJson(afterRules) === stableJson(beforeRules),
        `${item.caseId} rejected relationship variants changed the VA registry`);
    } else {
      assert(stableJson(afterRules) === stableJson(beforeRules),
        `${item.caseId} client rejection changed the VA registry`);
    }
    return {
      schema: "media-server.v390-ui-rejected-action-readback.v1",
      fixtureId: fixture.vaRuleId,
      variants: rejected.length,
      httpStatuses: rejected.map(value => value.status),
      errorMatched: true,
      registryUnchanged: true,
      runtimeProductResponseObserved: true,
      productErrors,
      cleanupMode: "api-delete-source-view-soft-disable-plus-file-snapshot-restore",
    };
  }

  async function verifyExactRuntimeReadback(item, context) {
    const fixture = context.exactRuntimeFixture;
    assert(fixture, `${item.caseId} exact runtime fixture is missing`);
    const get = endpoint => requestEndpoint("GET", endpoint, null, item, context, [200], {
      freshRole: true, roleOverride: "operator",
    });
    if (item.caseId === "RULE-103") {
      const configured = (await get("/lab/analysis/rules/9913")).json?.rule;
      const defaultRule = (await get("/lab/analysis/rules/9914")).json?.rule;
      const destination = (await get("/lab/analysis/rules/9915")).json?.rule;
      assert(configured?.scenario?.reEntryMode === "configured-zones" &&
        stableJson(configured.scenario.reEntryZoneIds) === stableJson(["9915"]),
      `${item.caseId} configured re-entry GET readback mismatch`);
      assert(defaultRule?.event?.type === "re-entry" && !defaultRule?.scenario?.reEntryMode,
        `${item.caseId} default re-entry GET readback mismatch`);
      const replay = runRule103ExactReplay(configured, defaultRule, destination);
      const catalog = await get("/ops/api/rules/catalog");
      assert(stableJson(catalog.json) === fixture.seededCatalog, `${item.caseId} UI refresh changed the seeded rule catalog`);
      return { schema: "media-server.v390-rule-103-exact-runtime.v1", ...replay, exactGet: true };
    }
    const catalog = await get("/ops/api/rules/catalog");
    assert(stableJson(catalog.json) === fixture.catalogBeforeUiAction,
      `${item.caseId} UI action changed rule/profile registry state`);
    assert(sha256FileOrMissing(descriptor.eventStoragePath) === fixture.eventStorageSha256,
      `${item.caseId} UI action changed the EventRecord registry`);
    if (item.caseId === "RULE-104") {
      const reviews = await get(`/ops/api/events/reviews?eventId=${encodeURIComponent(fixture.eventId)}&limit=25`);
      const readiness = reviews.json?.approvalGatedRuleDraftReadiness;
      const row = readiness?.items?.find(value => value?.eventId === fixture.eventId);
      assert(row?.approvalState === "approval-required" &&
        row?.stagedDraft?.manualDraftRoute?.startsWith(`/ops/rules?draftEventId=${encodeURIComponent(fixture.eventId)}`) &&
        row?.stagedDraft?.noAutoSave === true &&
        row?.stagedDraft?.noAutoApply === true &&
        row?.stagedDraft?.ruleRegistryWritePerformed === false &&
        row?.stagedDraft?.profileRegistryWritePerformed === false &&
        row?.validationSummary?.fullReplayEngineExecuted === false &&
        readiness?.contract?.runtimeVlmCallPerformed === false &&
        readiness?.contract?.cloudProviderApiCalled === false,
      `${item.caseId} approval-gated readiness exact API readback mismatch`);
      return { schema: readiness.schema, eventId: fixture.eventId, approvalState: row.approvalState, registryUnchanged: true,
        noAutoSave:row.stagedDraft.noAutoSave,noAutoApply:row.stagedDraft.noAutoApply,
        replay:row.validationSummary.fullReplayEngineExecuted,ruleWrite:row.stagedDraft.ruleRegistryWritePerformed,
        profileWrite:row.stagedDraft.profileRegistryWritePerformed,route:row.stagedDraft.manualDraftRoute };
    }
    if (item.caseId === "RULE-111") {
      const bridge = (await get("/ops/api/vlm/rule-suggestion-draft-bridge")).json;
      const drafts = (await get("/ops/api/vlm/rule-suggestion-drafts?limit=10")).json;
      const candidate = drafts?.sourceCandidateReport?.candidates?.find(value => value?.eventId === fixture.eventId);
      assert(candidate?.ruleSuggestion?.manualReviewRequired === true &&
        candidate?.ruleSuggestion?.autoApply === false &&
        stableJson(candidate?.ruleSuggestion?.draftRule?.classes) === stableJson(["person"]) &&
        Number(candidate?.ruleSuggestion?.draftRule?.minConfidence) === 0.8 &&
        Number(candidate?.ruleSuggestion?.draftRule?.minDurationMs) === 1000 &&
        String(candidate?.ruleSuggestion?.draftRule?.direction || "") === "any" &&
        bridge?.workflowContract?.manualSaveRequired === true &&
        bridge?.workflowContract?.autoApplyEnabled === false &&
        bridge?.workflowContract?.ruleRegistryWritePerformedByBridge === false &&
        bridge?.workflowContract?.profileRegistryWritePerformedByBridge === false &&
        bridge?.workflowContract?.eventRecordWritePerformedByBridge === false &&
        bridge?.workflowContract?.runtimeVlmCallPerformed === false &&
        bridge?.workflowContract?.cloudProviderApiCalled === false,
      `${item.caseId} VLM bridge/draft exact no-write contract mismatch`);
      return { schema: bridge.schema, eventId: fixture.eventId, candidateAppliedToForm: true, registryUnchanged: true,
        candidate:publicFields(candidate.ruleSuggestion),policy:publicFields(bridge.workflowContract) };
    }
    throw new Error(`${item.caseId} exact runtime readback adapter is unavailable`);
  }

  function runRule103ExactReplay(configured, defaultRule, destination) {
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), `media-server-rule-103-replay-${process.pid}-`));
    const buildDir = path.join(outputDir, "build");
    const fixtureDir = path.join(rootDir, "test/fixtures/va_replay");
    let replayBinaryReady = false;
    const run = (name, rules, metadata) => {
      const rulesPath = path.join(outputDir, `${name}-rules.json`);
      const outputPath = path.join(outputDir, `${name}.json`);
      fs.writeFileSync(rulesPath, `${JSON.stringify(rules, null, 2)}\n`, { mode: 0o600 });
      const args = ["--input", path.join(fixtureDir, metadata), "--rules", rulesPath, "--output", outputPath, "--no-intrusion-dwell", "--enable-re-entry"];
      const env = { ...process.env, MEDIA_SERVER_VA_REPLAY_BUILD_DIR: buildDir };
      if (!replayBinaryReady) {
        execFileSync(path.join(rootDir, "scripts/internal/replay_va_metadata.sh"), args, { cwd: rootDir, env, stdio: "pipe" });
        replayBinaryReady = true;
      } else {
        execFileSync(path.join(buildDir, "va_metadata_replay"), args, { cwd: rootDir, env, stdio: "pipe" });
      }
      const payload = JSON.parse(fs.readFileSync(outputPath, "utf8"));
      return new Set((payload.events || []).map(value => String(value?.type || "")));
    };
    try {
      const configuredTypes = run("configured", [configured, destination], "re_entry_cross_zone_metadata.json");
      const defaultTypes = run("default", [defaultRule], "re_entry_metadata.json");
      const missingZone = structuredClone(configured);
      missingZone.scenario.reEntryZoneIds = ["missing-runtime-zone"];
      const missingZoneTypes = run("missing-zone", [missingZone, destination], "re_entry_cross_zone_metadata.json");
      assert(configuredTypes.has("re-entry") && defaultTypes.has("re-entry") && !missingZoneTypes.has("re-entry"),
        "RULE-103 actual replay positive/default/missing-zone RED mismatch");
      return { configuredReplayPositive: true, defaultReplayPositive: true, missingZoneReplayRed: true, temporaryOutputCleaned: true };
    } finally {
      fs.rmSync(outputDir, { recursive: true, force: true });
      assert(!fs.existsSync(outputDir), "RULE-103 replay temporary output cleanup failed");
    }
  }

  return {
    enabled: Boolean(descriptor),
    descriptor,
    prepareCase,
    observeRuleViewerDenial,
    refreshDiagnosticMarkerForDashboard,
    freshRoleStorageState,
    resolveSecretRef,
    registerObservedSecret,
    switchActionRoleSession,
    prepareDeferredFormFixture,
    restoreCase,
    verifyMutationReadback,
    observeMutationDependency,
    observeEffects,
    observeScope:(...args)=>observeScope(...args,{descriptor,requestEndpoint,scopeRuntimeViewerToViews,freshRoleStorageState,roleSecrets,reviewBytes}),
    endpointActionRequest,
    verifyEndpointActionReadback,
    verifyRejectedActionReadback,
    verifyExactRuntimeReadback,
    verifyFormSubmitReadback,
    verifyCleanupReadback,
    assertSecretsAbsentFromArtifacts,
    assertRetainedSecretsAbsentFromSerializedValue,
    removeTaintedArtifacts,
    publishSessionReturn() {
      assert(pendingReceipt, "EVT session receipt missing");
      fs.writeFileSync(sessionPath, JSON.stringify(pendingReceipt), { flag: "wx", mode: 0o600 });
    },
    releaseSecrets,
  };

  function evt004RuntimeState(runtime = {}) {
    return checkedRuntime(runtime?.sourceLifecycle || runtime?.sessionManager);
  }

  function evt004RuntimeStateIdentity(state = {}) {
    return stableJson({
      activeSessions: Number(state.activeSessions || 0),
      resourceActiveStreams: Number(state.resourceActiveStreams || 0),
      registryActiveStreams: Number(state.registryActiveStreams || 0),
      activeAnalysisTaps: Number(state.activeAnalysisTaps || 0),
    });
  }

  async function evt004TimelineCandidates(item, context, runtimeJson) {
    const sourceHealth = await requestEndpoint(
      "GET", "/ops/api/source-health", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const catalog = await requestEndpoint(
      "GET", "/ops/api/rules/catalog", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const sourcesPath = descriptor?.registrySeedPayloadPaths?.sources || "";
    const analysisPath = descriptor?.registrySeedPayloadPaths?.analysis || "";
    assert(sourcesPath && analysisPath,
      "EVT-004 published source/rule baseline paths are unavailable");
    const baselineSources = readJson(sourcesPath);
    const baselineAnalysis = readJson(analysisPath);
    const baselineSourceIds = new Set((baselineSources?.sources || [])
      .map(value => String(value?.sourceId || "")).filter(Boolean));
    const baselineRuleIds = new Set((baselineAnalysis?.vaRules || [])
      .map(value => String(value?.id || value?.ruleId || value?.vaRuleId || "")).filter(Boolean));
    const sourceItems = Array.isArray(sourceHealth.json?.sourceHealth)
      ? sourceHealth.json.sourceHealth
      : [];
    const degraded = sourceItems.filter(value => String(value?.status || "") !== "live");
    const rootCandidates = [];
    if (degraded.length > 0) {
      const first = degraded[0];
      const sourceId = String(first?.sourceId || "");
      rootCandidates.push({
        stableIdentity: `root-cause:source-health:${sourceId}:${String(first?.status || "")}:${String(first?.reason || "")}`,
        owned: !baselineSourceIds.has(sourceId),
        ownerLabel: baselineSourceIds.has(sourceId)
          ? "published-seed-baseline"
          : "review4-source-fixture",
        firstCreatorCase: baselineSourceIds.has(sourceId)
          ? "baseline-server-start"
          : evt004SourceOwnerCase(sourceId),
        originRoute: "/ops/api/source-health",
        originService: "BuildOpsSourceHealthSnapshot",
        backingOwner: "SourceViewApplicationService",
      });
    }
    const runtimeState = evt004RuntimeState(runtimeJson);
    const stalledRuntime = runtimeState.activeSessions === 0 &&
      (runtimeState.resourceActiveStreams > 0 ||
        runtimeState.registryActiveStreams > 0 ||
        runtimeState.activeAnalysisTaps > 0);
    // 상태 합계만으로 기존 자원을 시험 소유로 분류하지 않는다.
    if (stalledRuntime) {
      rootCandidates.push({
        stableIdentity: `root-cause:runtime-stalled:${evt004RuntimeStateIdentity(runtimeState)}`,
        owned: false,
        ownerLabel: "unowned-runtime-state",
        firstCreatorCase: "baseline-server-start",
        originRoute: "/ops/api/runtime/status",
        originService: "RuntimeStatusJson",
        backingOwner: "SessionManager/StreamRegistry",
      });
    }
    const sourceCandidates = degraded.slice(0, 3).map(value => {
      const sourceId = String(value?.sourceId || "");
      const baseline = baselineSourceIds.has(sourceId);
      return {
        stableIdentity: `source-health:${sourceId}:${String(value?.status || "")}:${String(value?.reason || "")}`,
        owned: !baseline,
        ownerLabel: baseline ? "published-seed-baseline" : "review4-source-fixture",
        firstCreatorCase: baseline ? "baseline-server-start" : evt004SourceOwnerCase(sourceId),
        originRoute: "/ops/api/source-health",
        originService: "BuildOpsSourceHealthSnapshot",
        backingOwner: "SourceViewApplicationService",
      };
    });
    const ruleCandidates = (catalog.json?.vaRules || []).slice(0, 3).map(value => {
      const ruleId = String(value?.id || value?.ruleId || value?.vaRuleId || "");
      const baseline = baselineRuleIds.has(ruleId);
      return {
        stableIdentity: `rule-warning:${ruleId}`,
        owned: !baseline,
        ownerLabel: baseline ? "published-seed-baseline" : "review4-rule-fixture",
        firstCreatorCase: baseline ? "baseline-server-start" : "prior-rule-case",
        originRoute: "/ops/api/rules/catalog",
        originService: "OpsRuleCatalogJson",
        backingOwner: "analysis registry file/in-memory catalog",
      };
    });
    return { rootCandidates, sourceCandidates, ruleCandidates, runtimeState };
  }

  function evt004SourceOwnerCase(sourceId) {
    return ({
      "3900008": "SRC-008",
      "3900010": "SRC-010",
      "3900019": "SRC-019",
    })[String(sourceId || "")] || "prior-exact-case";
  }

  async function isolateEvt004TimelineResidue(item, context) {
    const pollState = await freshRoleStorageState("operator", "EVT-004-return");
    const readRuntime = signal => requestEndpoint("GET", "/ops/api/runtime/status", null, item, context,
      [200], { pollState, signal, roleOverride: "operator" });
    const runtimeBefore = await readRuntime();
    context.timelineReturnRequired = true;
    let runtimeAfter;
    if (isolatedDiagnostic && !fs.existsSync(sessionPath)) {
      // 명시적으로 선행 생성자를 선택하지 않은 진단만 허용한다. 공식 소유 증거를 만들지 않는다.
      context.isolatedDiagnostic = true;
      context.beforeDrain = requireIdentifiableBaseline(evt004RuntimeState(runtimeBefore.json));
      context.afterDrain = context.beforeDrain;
      context.evt004TimelineTargetStateIdentity = evt004RuntimeStateIdentity(context.beforeDrain);
      runtimeAfter = runtimeBefore;
    } else {
      assert(fs.existsSync(sessionPath), "EVT session handoff missing");
      assert(fs.lstatSync(sessionPath).isFile(), "EVT session handoff missing");
      const { record, seal } = readJson(sessionPath);
      assert(seal === sealSession(record), "EVT session handoff invalid");
      context.evt004TimelineTargetStateIdentity = evt004RuntimeStateIdentity(record.baseline);
      context.sessionReceipt = { record, seal };
      context.beforeDrain = evt004RuntimeState(runtimeBefore.json);
      // 생성자가 이미 삭제와 부재를 확인했다. 소비자는 삭제하지 않고 기존 한도 안에서 반환만 관측한다.
      context.drainSamples = [];
      runtimeAfter = await waitForEvtReturn(record, runtimeBefore, readRuntime, undefined, undefined, context.drainSamples);
      context.afterDrain = evt004RuntimeState(runtimeAfter.json);
    }
    const baselineCandidates = await evt004TimelineCandidates(item, context, runtimeAfter.json);
    const marker = String(context?.catalogBindings?.logMarker || "");
    const evidence = buildEvt004TimelineOwnershipEvidence({
      rootCandidates: baselineCandidates.rootCandidates,
      sourceCandidates: baselineCandidates.sourceCandidates,
      ruleCandidates: baselineCandidates.ruleCandidates,
      logCandidates: [{
        stableIdentity: `log-tail:${crypto.createHash("sha256").update(marker).digest("hex")}`,
        owned: false,
        ownerLabel: "evt004-marker-fixture",
        firstCreatorCase: "EVT-004",
        originRoute: "/ops/api/diagnostics/log-tail?limit=80",
        originService: "OpsDiagnosticLogTailJson",
        backingOwner: "acceptance-owned product root log snapshot",
        marker: true,
      }],
      stateIdentityBefore: context.evt004TimelineTargetStateIdentity,
      stateIdentityAfter: evt004RuntimeStateIdentity(baselineCandidates.runtimeState),
    });
    context.evt004TimelineIsolationEvidence = evidence;

    assert(evidence.pass,
      `EVT-004 timeline residue isolation failed: ${evidence.failureCode}`);
    return evidence;
  }

  async function refreshDiagnosticMarkerForDashboard(item, context) {
    assert(item.caseId === "EVT-004",
      `${item.caseId} cannot refresh the EVT-004 diagnostic marker`);
    const marker = String(context?.catalogBindings?.logMarker || "");
    assert(marker, "EVT-004 diagnostic marker binding is missing before dashboard navigation");
    const logPath = path.join(rootDir, ".media_server.log");
    const productLogPath = path.resolve(process.cwd(), ".media_server.log");
    assert(path.resolve(logPath) === path.resolve(rootDir, ".media_server.log"),
      "EVT-004 diagnostic marker refresh escaped the product log boundary");
    context.markerRefreshInvocationCount =
      Number(context.markerRefreshInvocationCount || 0) + 1;
    assert(context.markerRefreshInvocationCount === 1,
      "EVT-004 diagnostic marker refresh hook must run exactly once");
    const analysisIsolationEvidence =
      await isolateEvt004LeakedAnalysisFixtures(item, context);
    const timelineIsolationEvidence =
      await isolateEvt004TimelineResidue(item, context);
    const raw = fs.readFileSync(logPath, "utf8");
    const lines = raw.split(/\r?\n/u);
    const matches = lines.filter(line => line.split(/\s+/u).includes(marker));
    assert(matches.length === 1,
      `EVT-004 diagnostic marker refresh requires one existing marker, got ${matches.length}`);
    const retained = lines.filter(line =>
      !line.split(/\s+/u).includes(marker) &&
      !line.startsWith(evt004OwnedNoisePrefix));
    while (retained.length > 0 && retained.at(-1) === "") retained.pop();
    for (let index = 0; index < evt004OwnedNoiseCount; index += 1) {
      retained.push(`${evt004OwnedNoisePrefix}${String(index).padStart(3, "0")}`);
    }
    retained.push(matches[0]);
    fs.writeFileSync(logPath, `${retained.join("\n")}\n`, { mode: 0o600 });
    fs.chmodSync(logPath, 0o600);
    const refreshedLines = fs.readFileSync(logPath, "utf8").split(/\r?\n/u)
      .filter(Boolean);
    const refreshed = refreshedLines
      .filter(line => line.split(/\s+/u).includes(marker));
    assert(refreshed.length === 1 && refreshed[0] === matches[0],
      "EVT-004 diagnostic marker refresh did not preserve one exact marker line");
    const fileStageEvidence = buildDiagnosticMarkerFileStageEvidence({
      invocationCount: context.markerRefreshInvocationCount,
      ownedLogPath: logPath,
      productLogPath,
      marker,
      lines: refreshedLines,
      ownedNoisePrefix: evt004OwnedNoisePrefix,
      analysisIsolationEvidence,
      timelineIsolationEvidence,
    });
    assert(fileStageEvidence.pass,
      `EVT-004 diagnostic marker file stage failed: ${fileStageEvidence.failureCode}`);
    return {
      status: "PASS",
      source: "test-owned-log-marker-tail-prioritization",
      markerDigest: crypto.createHash("sha256").update(marker).digest("hex"),
      fileStageEvidence,
    };
  }

  async function isolateEvt004LeakedAnalysisFixtures(item, context) {
    const analysisPath = descriptor?.registrySeedPayloadPaths?.analysis || "";
    assert(analysisPath, "EVT-004 analysis registry path is unavailable");
    const baseline = readJson(analysisPath);
    const catalog = await requestEndpoint(
      "GET", "/ops/api/rules/catalog", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const kinds = [
      ["vaRules", "/lab/analysis/va-rules/"],
      ["rules", "/lab/analysis/rules/"],
      ["profiles", "/lab/analysis/profiles/"],
    ];
    const idFor = value => String(value?.id || value?.ruleId ||
      value?.vaRuleId || value?.profileId || "");
    const baselineIds = Object.fromEntries(kinds.map(([kind]) => [
      kind,
      new Set((baseline?.[kind] || []).map(idFor).filter(Boolean)),
    ]));
    const extras = Object.fromEntries(kinds.map(([kind]) => [
      kind,
      (catalog.json?.[kind] || []).filter(value => {
        const id = idFor(value);
        return id && !baselineIds[kind].has(id);
      }),
    ]));
    const ownedVaRules = extras.vaRules.filter(value =>
      /review4/i.test(stableJson(value)));
    const referencedProfileIds = new Set(ownedVaRules.map(value =>
      String(value?.profileId || value?.analysis?.profileId || "")).filter(Boolean));
    const referencedRuleIds = new Set(ownedVaRules.map(value =>
      String(value?.eventRuleId || value?.templateRuleId ||
        value?.templateStart?.ruleId || "")).filter(Boolean));
    const owned = {
      vaRules: ownedVaRules,
      rules: extras.rules.filter(value =>
        /review4/i.test(stableJson(value)) || referencedRuleIds.has(idFor(value))),
      profiles: extras.profiles.filter(value =>
        /review4/i.test(stableJson(value)) || referencedProfileIds.has(idFor(value))),
    };
    const removedIds = [];
    for (const [kind, prefix] of kinds) {
      for (const value of owned[kind]) {
        const id = idFor(value);
        await requestEndpoint(
          "DELETE", `${prefix}${encodeURIComponent(id)}`, null,
          item, context, [200], { freshRole: true, roleOverride: "operator" },
        );
        removedIds.push(`${kind}:${id}`);
      }
    }
    const readback = await requestEndpoint(
      "GET", "/ops/api/rules/catalog", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const remainingOwned = kinds.flatMap(([kind]) =>
      (readback.json?.[kind] || []).map(idFor)
        .filter(id => owned[kind].some(value => idFor(value) === id))
        .map(id => `${kind}:${id}`));
    context.transientStateSeeded = context.transientStateSeeded ||
      removedIds.length > 0;
    const failureCode = remainingOwned.length > 0
      ? "EVT004_OWNED_ANALYSIS_ISOLATION_INCOMPLETE"
      : "PASS";
    return {
      schema: "media-server.v390-ui-evt004-analysis-isolation-evidence.v1",
      pass: failureCode === "PASS",
      failureCode,
      baselineCounts: Object.fromEntries(kinds.map(([kind]) =>
        [kind, baselineIds[kind].size])),
      extraCounts: Object.fromEntries(kinds.map(([kind]) =>
        [kind, extras[kind].length])),
      removedCounts: Object.fromEntries(kinds.map(([kind]) =>
        [kind, owned[kind].length])),
      remainingOwnedCount: remainingOwned.length,
      removedIdentityDigest: crypto.createHash("sha256")
        .update(JSON.stringify([...removedIds].sort())).digest("hex"),
      nonOwnedExtraCount: kinds.reduce((count, [kind]) =>
        count + extras[kind].length - owned[kind].length, 0),
    };
  }

  async function prepareCatalogRuntimeFixture(item, context) {
    const spec = exactRuntimeOracleFor(item.caseId);
    if (item.caseId.startsWith("EVT-") && !context.eventExactSeedPrepared) {
      await materializeEventExactSeed(item, context, spec);
    }
    const fixturePlan = runtimeFixturePlanFor(spec);
    if (fixturePlan.length > 0) {
      await materializeExactRuntimeFixturePlan(item, context, spec, fixturePlan);
      if (usesEventExactRuntimeBindings(item.caseId)) {
        await captureEventExactRuntimeBindings(item, context, spec);
      }
      return;
    }
    const fixtureNames = Array.isArray(spec?.setup?.fixtures) ? spec.setup.fixtures : [];
    if (item.caseId === "MEDIA-017") {
      await materializeTwoViewPlaybackFixture(item, context);
      return;
    }
    const eventFixture = item.caseId.startsWith("EVT-") || fixtureNames.some(name =>
      /(?:event|incident|review|rule-suggestion|vlm-summary|resolution)/i.test(String(name)));
    const decision=decisionCases.has(item.caseId)&&item.caseId!=="UI-080";
    const card=item.caseId==="UI-032";
    if (!card && !decision && (!spec || !eventFixture)) return;
    if (item.caseId.startsWith("EVT-")) {
      if (usesEventExactRuntimeBindings(item.caseId)) {
        await captureEventExactRuntimeBindings(item, context, spec);
      }
      return;
    }
    if (!card && !decision && !item.caseId.startsWith("EVT-") &&
        !["/ops/events", "/client/dashboard", "/client/events", "/client/live"].includes(spec.route)) return;
    const eventPath = descriptor?.eventStoragePath;
    assert(eventPath, `${item.caseId} catalog EventRecord storage is unavailable`);
    const observationPath = vlmObservationStoragePath(eventPath);
    if (!context.snapshots.some(snapshot => snapshot.path === path.resolve(observationPath))) {
      context.snapshots.push(...snapshotStateFiles([observationPath]));
    }
    const source = defaultPublishedSourceIdentity(descriptor);
    const searchQuery = String(((card || decision) && item.actions.find(a=>a.kind==="fill-control")?.value) ||
      (item.workflow.inputs || []).find(input =>
      input.kind === "literal-control-value" && typeof input.actualValue === "string")?.actualValue || context.fixtureId);
    const fixtureSafeIncidentDigestRequired = !decision && !card && requiresFixtureSafeIncidentDigest(spec);
    const existing = fs.existsSync(eventPath) &&
      fs.readFileSync(eventPath, "utf8").includes(`\"eventId\":\"${context.fixtureId}\"`);
    if(decision||card){
      const owned=filename=>fs.existsSync(filename)&&fs.readFileSync(filename,"utf8").split("\n")
        .filter(Boolean).some(line=>JSON.parse(line).eventId===context.fixtureId);
      assert(!owned(eventPath)&&!owned(observationPath)&&!reviewLines("event_reviews").some(v=>v.eventId===context.fixtureId),
        "existing decision owner");
    }
    const digestRecord = materializeCatalogEvent(eventPath, {
      caseId:item.caseId, spec, fixtureId:context.fixtureId, source, searchQuery, existing,
    });
    const observation = seedVlmRuleSuggestionFixture(observationPath, {
      eventId: context.fixtureId,
      sourceId: source.sourceId,
      searchTerm:card?"owned-explanation-"+context.fixtureId:decision?context.fixtureId+' '+searchQuery:searchQuery,
      reviewHints:card&&{hint:"reflection "+context.fixtureId,question:"confirm "+context.fixtureId+"?"},
    });
    let reviewStatus = 0;
    let readbackStatus = 0;
    let recordCount = 0;
    if (["operator", "admin"].includes(item.accountRole)) {
      const input={reviewStatus:"reviewing",classification:"unclassified",
        note:`REVIEW4 ${item.caseId} acceptance-owned review fixture`};
      const review = await requestEndpoint(
        "PUT",
        `/ops/api/events/reviews/${encodeURIComponent(context.fixtureId)}`,
        input,
        item,
        context,
        [200, 201],
      );
      const readback = await requestEndpoint(
        "GET",
        `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=25`,
        null,
        item,
        context,
        [200],
      );
      const records = Array.isArray(readback.json?.records) ? readback.json.records : [];
      assert(records.some(record => String(record?.event?.eventId || record?.eventId || "") === context.fixtureId),
        `${item.caseId} catalog EventRecord/review fixture readback is missing`);
      if(decision||card){
        const persisted=ownedRow(reviewLines("event_reviews"),"eventId",context.fixtureId);
        const match=ownedRow(records.map(v=>({eventId:v.event?.eventId,review:v.review})),"eventId",context.fixtureId);
        verifyPreparedReview(context.fixtureId,input,review.json?.review,persisted,match.review);
        if(card)context.reviewExplanation=observation;
      }
      reviewStatus = review.status;
      readbackStatus = readback.status;
      recordCount = records.length;
    } else {
      const viewId = descriptor.auth?.defaultViewId || "9001";
      const readback = await requestEndpoint(
        "GET",
        `/client/api/views/${encodeURIComponent(viewId)}/events?limit=25`,
        null,
        item,
        context,
        [200],
      );
      const recent = Array.isArray(readback.json?.events?.recent) ? readback.json.events.recent : [];
      assert(recent.some(record => String(record?.eventId || "") === context.fixtureId),
        `${item.caseId} viewer-scoped EventRecord fixture readback is missing`);
      const fixtureSafeIncidentDigest = fixtureSafeIncidentDigestRequired
        ? validateFixtureSafeIncidentDigestReadback({
            record: digestRecord,
            caseId: item.caseId,
            fixtureId: context.fixtureId,
            response: readback.json,
          })
        : null;
      readbackStatus = readback.status;
      recordCount = recent.length;
      context.fixtureSafeIncidentDigestReadback = fixtureSafeIncidentDigest;
    }
    context.catalogBindings = {
      eventId: context.fixtureId,
      candidateId: observation?.ruleSuggestion?.candidateId
        ? vlmRuleSuggestionDraftBinding(observation)
        : vlmRuleSuggestionCandidateId(context.fixtureId),
      searchQuery,
      sourceId: source.sourceId,
      viewId: descriptor.auth?.defaultViewId || "9001",
    };
    context.transientStateSeeded = true;
    context.transientSeedReadback = {
      status: readbackStatus,
      reviewStatus,
      matchedFixture: true,
      recordCount,
      ...(context.fixtureSafeIncidentDigestReadback
        ? { fixtureSafeIncidentDigest: context.fixtureSafeIncidentDigestReadback }
        : {}),
    };
    if (usesEventExactRuntimeBindings(item.caseId)) {
      await captureEventExactRuntimeBindings(item, context, spec);
    }
  }

  async function materializeTwoViewPlaybackFixture(item, context) {
    const defaultViewId = String(descriptor.auth?.defaultViewId || "");
    const views = readJson(descriptor.registrySeedPayloadPaths?.views || "").views || [];
    const sources = readJson(descriptor.registrySeedPayloadPaths?.sources || "").sources || [];
    const defaultView = views.find(value => String(value?.viewId || "") === defaultViewId);
    const defaultSource = sources.find(value =>
      String(value?.sourceId || "") === String(defaultView?.sourceId || ""));
    assert(defaultView?.enabled !== false && defaultSource?.enabled !== false &&
      defaultSource?.kind === "file" && defaultSource?.file,
    `${item.caseId} default playable source/view fixture is unavailable`);

    // 같은 서버의 DELETE는 행을 비활성화한다. 다른 자식의 원래 View와 ID를 공유하지 않는다.
    const sourceId = secondViewFixtureId(item.caseId);
    const viewId = sourceId;
    const sourceWrite = await requestEndpoint(
      "POST",
      "/ops/api/sources",
      {
        sourceId,
        displayName: `REVIEW4 ${item.caseId} source B`,
        kind: "file",
        file: defaultSource.file,
        enabled: true,
        allowDuplicateSource: true,
        tags: ["review4", "throwaway", "multi-view"],
        ownerGroup: "review4",
        site: "contract",
        group: "review4",
        floor: "",
        zone: "",
      },
      item,
      context,
      [201],
      { roleOverride: "operator" },
    );
    context.transientApiCleanup.push({
      endpoint: `/ops/api/sources/${sourceId}`,
      collectionEndpoint: "/ops/api/sources",
      collectionRecordsKey: "sources",
      recordIdField: "sourceId",
      recordId: sourceId,
    });
    assert(sourceWrite.json?.source?.sourceId === sourceId &&
      sourceWrite.json?.source?.enabled === true,
    `${item.caseId} second source response identity mismatch`);

    const viewWrite = await requestEndpoint(
      "POST",
      "/ops/api/views",
      {
        viewId,
        sourceId,
        displayName: `REVIEW4 ${item.caseId} view B`,
        enabled: true,
        ...(item.caseId==="MEDIA-017"?{showDashboard: false}:{showDashboard: true}),
        showEvents: true,
        showMetadataSummary: true,
        allowedOverlayModes: ["raw", "va-overlay", "va-rule"],
        defaultRuleId: "",
        allowedRuleIds: [],
        clientGroups: [],
        maxTiles: 1,
      },
      item,
      context,
      [201],
      { roleOverride: "operator" },
    );
    context.transientApiCleanup.push({
      endpoint: `/ops/api/views/${viewId}`,
      collectionEndpoint: "/ops/api/views",
      collectionRecordsKey: "views",
      recordIdField: "viewId",
      recordId: viewId,
    });
    assert(viewWrite.json?.view?.viewId === viewId &&
      viewWrite.json?.view?.sourceId === sourceId &&
      viewWrite.json?.view?.enabled === true,
    `${item.caseId} second view response identity mismatch`);

    scopeRuntimeViewerToViews([defaultViewId, viewId]);
    const viewIds = [defaultViewId, viewId];
    context.catalogBindings = {
      ...context.catalogBindings,
      sourceId: String(defaultSource.sourceId),
      viewId: defaultViewId,
      viewA: defaultViewId,
      viewB: viewId,
      viewIds,
    };
    context.transientStateSeeded = true;
    context.transientSeedReadback = {
      fixturePlan: ["two-view-playback"],
      viewIds,
      sourceIds: [String(defaultSource.sourceId), sourceId],
      status: "PASS",
    };
  }

  async function materializeEventExactSeed(item, context, spec) {
    assert(!context.eventExactSeedPrepared,
      `${item.caseId} exact event seed materializer ran more than once`);
    const kind = String(spec?.seed?.kind || "");
    const plan = eventExactSeedMaterializerRegistry[kind];
    assert(plan, `${item.caseId} exact event seed.kind is not registered: ${kind}`);
    const eventPath = descriptor?.eventStoragePath;
    assert(eventPath, `${item.caseId} EventRecord storage is unavailable`);
    const observationPath = vlmObservationStoragePath(eventPath);
    if (!context.snapshots.some(snapshot => snapshot.path === path.resolve(observationPath))) {
      context.snapshots.push(...snapshotStateFiles([observationPath]));
    }

    const source = plan.sourceHealthReadback
      ? await materializeEvt003SourceHealthFixture(item, context)
      : defaultPublishedSourceIdentity(descriptor);
    if (kind === "dashboard-three-api-samples") {
      const authoritativeSource = await materializeAuthoritativeSourceHealthFixture(item, context);
      assert(authoritativeSource.sourceId === source.sourceId &&
        authoritativeSource.streamId === source.streamId,
      `${item.caseId} authoritative source-health owner differs from the published fixture`);
    }
    const searchQuery = String((item.workflow.inputs || []).find(input =>
      input.kind === "literal-control-value" && typeof input.actualValue === "string")?.actualValue || context.fixtureId);
    const memorySearchSeed = kind === "searchable-event-review"
      ? incidentMemorySearchSeedBinding({
          caseId: item.caseId,
          seedKind: kind,
          fixtureId: context.fixtureId,
          sourceId: source.sourceId,
          incidentMemoryHitSourceId: source.streamId,
        })
      : null;
    const familyExpectedRecords = eventRecordFixtureFamilyCaseIds.includes(item.caseId)
      ? eventRecordFixtureFamilyExpectedRecords({
        caseId: item.caseId,
        fixtureId: context.fixtureId,
        sourceId: source.sourceId,
        streamId: source.streamId,
      })
      : [];
    if (familyExpectedRecords.length > 0) {
      assert(spec.route === eventRecordFixtureFamilyExpectations[item.caseId].route,
        `${item.caseId} records.records route contract drift`);
      assert(Number(plan.eventRecords || 0) === familyExpectedRecords.length,
        `${item.caseId} records.records cardinality contract drift`);
    }
    const eventCount = familyExpectedRecords.length || Number(plan.eventRecords || 0);
    if (plan.sourceHealthReadback) {
      assert(item.caseId === "EVT-003" && eventCount === 0 && plan.sourceHealth !== true,
        `${item.caseId} source-health readback cannot be represented by EventRecord metadata`);
    }
    const eventIds = Array.from({ length: eventCount }, (_, index) => {
      const familyRecord = familyExpectedRecords[index] || null;
      return familyRecord?.eventId || (index === 0
        ? context.fixtureId
        : `${context.fixtureId}-${plan.related ? "related" : "state"}-${index}`);
    });
    const fixtureOwners = eventIds.map((identity, index) => {
      const familyRecord = familyExpectedRecords[index] || null;
      const archived = familyRecord?.status === "archived" ||
        (!familyRecord && index === 1 && plan.archivedRecord === true);
      return Object.freeze({
        kind: "event-record",
        role: archived ? "archive" : (index === 0 ? "primary" : "related"),
        identity,
      });
    });
    if (incidentTimelineExpectedFixtureDigestCaseIds.includes(item.caseId)) {
      assert(String(spec?.seed?.fixtureId || "") === "{fixtureId}",
        `${item.caseId} canonical fixture seed template drifted`);
      const canonicalRecords = familyExpectedRecords.filter(record =>
        record.eventId === context.fixtureId);
      assert(canonicalRecords.length === 1 &&
        eventIds.filter(eventId => eventId === context.fixtureId).length === 1,
      `${item.caseId} canonical fixture identity is not materialized exactly once`);
      const canonicalFixtureId = canonicalRecords[0].eventId;
      assert(context.expectedFixtureIdentity === null,
        `${item.caseId} expected fixture identity was already bound`);
      context.expectedFixtureIdentity = Object.freeze({
        schema: "media-server.v390-ui-expected-fixture-identity.v1",
        source: "materialized-event-record-fixture",
        caseId: item.caseId,
        kind: "event-record",
        eventId: canonicalFixtureId,
        eventIdentityDigest: sha256Text(canonicalFixtureId),
      });
    }
    if (eventReviewMutationCaseIds.has(item.caseId)) {
      for (const eventId of eventIds) {
        const before = await requestEndpoint(
          "GET",
          `/ops/api/events/reviews/${encodeURIComponent(eventId)}`,
          null,
          item,
          context,
          [200],
          { freshRole: true, roleOverride: "operator" },
        );
        validateEventReviewCollectionAbsence({
          caseId: item.caseId,
          eventId,
          phase: "before-seed",
          status: before.status,
          envelope: before.json,
        });
      }
    }
    for (let index = 0; index < eventCount; index += 1) {
      const familyRecord = familyExpectedRecords[index] || null;
      const eventId = eventIds[index];
      const typedRecordFields = eventTypedRecordFieldsForSeed(kind);
      const readinessProfile = eventReadinessSeedProfile(kind, index, eventId);
      const existing = fs.existsSync(eventPath) &&
        fs.readFileSync(eventPath, "utf8").includes(`\"eventId\":\"${eventId}\"`);
      assert(!existing, `${item.caseId} exact event seed already exists: ${eventId}`);
      if (familyRecord) {
        const dispatch = await dispatchEventRecordFixtureViaProductStorage({
          rootDir,
          descriptor,
          context,
          eventId,
          sourceId: familyRecord.sourceId,
          streamId: familyRecord.streamId,
          status: familyRecord.status,
          eventType: typedRecordFields.eventType ||
            (index === 1 && plan.related ? "related-incident" : "presence"),
          route: familyRecord.route,
          scenarioPhase: typedRecordFields.scenarioPhase || "",
          scenarioName: typedRecordFields.scenarioName || familyRecord.scenarioName ||
            (plan.related ? "review4-related-incident" : "review4-exact"),
        });
        context.eventRecordFixtureDispatches.push(dispatch.identityEvidence);
      } else {
        seedEventRecordFixture(eventPath, {
          eventId,
          sourceId: source.sourceId,
          streamId: source.streamId,
          status: index === 1 && plan.archivedRecord ? "archived" : "open",
          eventType: typedRecordFields.eventType ||
            (index === 1 && plan.related ? "related-incident" : "presence"),
          scenarioName: typedRecordFields.scenarioName || memorySearchSeed?.scenarioName ||
            (plan.related ? "review4-related-incident" : "review4-exact"),
          scenarioPhase: typedRecordFields.scenarioPhase || "",
          snapshotPath: readinessProfile?.snapshotPath ?? (plan.evidence ? `snapshots/${eventId}.jpg` : ""),
          clipPath: plan.evidence ? `clips/${eventId}.mp4` : "",
          metadata: {
            sourceId: source.sourceId,
            seedKind: kind,
            relatedTo: index > 0 && plan.related ? context.fixtureId : "",
            sourceHealth: plan.sourceHealth ? "degraded" : "available",
            ...(memorySearchSeed ? { ruleId: memorySearchSeed.ruleId } : {}),
          },
        });
      }
    }

    const observations = [];
    if (plan.vlm) {
      for (const [index, eventId] of eventIds.entries()) {
        if (kind === "matching-and-missing-vlm-sidecars" && index === 1) continue;
        observations.push(seedVlmRuleSuggestionFixture(observationPath, {
          eventId,
          sourceId: source.sourceId,
          reviewHints: item.caseId === "EVT-028",
          searchTerm: searchQuery,
        }));
      }
    }

    const reviewPayload = {
      reviewStatus: item.caseId==="EVT-068" ? "new" : plan.audit ? "confirmed" : "reviewing",
      classification: plan.sourceHealth ? "needs-tuning" : "unclassified",
      note: `REVIEW4 ${item.caseId} ${kind} acceptance-owned review fixture`,
      incidentStatus: memorySearchSeed?.incidentStatus ||
        (plan.sourceHealth ? "in-progress" : "new"),
      ...(memorySearchSeed?.incidentId ? { incidentId: memorySearchSeed.incidentId } : {}),
    };
    const eventRecordBeforeReviewSha256 = fs.existsSync(eventPath)
      ? crypto.createHash("sha256").update(fs.readFileSync(eventPath)).digest("hex")
      : "";
    const reviewSeeds = {};
    let reviewStatus = 0;
    let recordCount = 0;
    if (plan.review && eventIds.length > 0) {
      for (const [index, eventId] of eventIds.entries()) {
        const readinessProfile = eventReadinessSeedProfile(kind, index, eventId);
        if (readinessProfile && readinessProfile.review === null) continue;
        const requestedReview = {
          ...reviewPayload,
          ...(readinessProfile?.review || {}),
          note: `${reviewPayload.note} ${eventId}`,
        };
        const eventRecordBeforePutSha256 = fs.existsSync(eventPath)
          ? crypto.createHash("sha256").update(fs.readFileSync(eventPath)).digest("hex")
          : "";
        const review = await requestEndpoint(
          "PUT",
          `/ops/api/events/reviews/${encodeURIComponent(eventId)}`,
          requestedReview,
          item,
          context,
          [200],
          { roleOverride: "operator" },
        );
        const storageReadback = await requestEndpoint(
          "GET",
          reviewSeedReadbackPath(eventId, fixtureOwners[index]),
          null,
          item,
          context,
          [200],
          { roleOverride: "operator" },
        );
        const eventRecordAfterPutSha256 = fs.existsSync(eventPath)
          ? crypto.createHash("sha256").update(fs.readFileSync(eventPath)).digest("hex")
          : "";
        const receipt = validateEventReviewSeedWriteReceipt({
          caseId: item.caseId,
          eventId,
          requestedReview,
          putStatus: review.status,
          putEnvelope: review.json,
          storageStatus: storageReadback.status,
          storageEnvelope: storageReadback.json,
          eventRecordBeforeSha256: eventRecordBeforePutSha256,
          eventRecordAfterSha256: eventRecordAfterPutSha256,
        });
        reviewSeeds[eventId] = receipt;
        reviewStatus = review.status;
      }
    }
    const eventRecordAfterReviewSha256 = fs.existsSync(eventPath)
      ? crypto.createHash("sha256").update(fs.readFileSync(eventPath)).digest("hex")
      : "";
    assert(eventRecordAfterReviewSha256 === eventRecordBeforeReviewSha256,
      `${item.caseId} review seed mutated the authoritative EventRecord storage`);

    let alertIds = [];
    if (plan.alert) {
      const deliveryId = `${context.fixtureId}-delivery`;
      const delivery = await requestEndpoint(
        "POST",
        "/ops/api/alerts/deliveries",
        {
          id: deliveryId,
          kind: "webhook",
          label: `REVIEW4 ${item.caseId} delivery`,
          enabled: true,
          endpoint: `https://invalid.example/${encodeURIComponent(deliveryId)}`,
          endpointToken: `REVIEW4-${context.fixtureId}-ENDPOINT-TOKEN`,
        },
        item,
        context,
        [200, 201],
        { roleOverride: "operator" },
      );
      assert(String(delivery.json?.delivery?.id || delivery.json?.id || "") === deliveryId,
        `${item.caseId} alert delivery seed identity is missing from the authoritative write response`);
      const deliveryReadback = await requestEndpoint(
        "GET",
        "/ops/api/alerts/deliveries",
        null,
        item,
        context,
        [200],
        { roleOverride: "operator" },
      );
      const deliveryRows = Array.isArray(deliveryReadback.json?.integrations)
        ? deliveryReadback.json.integrations.filter(row => String(row?.id || "") === deliveryId)
        : [];
      assert(deliveryRows.length === 1 &&
        deliveryRows[0]?.kind === "webhook" &&
        deliveryRows[0]?.enabled === true &&
        String(deliveryRows[0]?.label || "") === `REVIEW4 ${item.caseId} delivery`,
      `${item.caseId} alert delivery seed is missing from the authoritative collection readback`);
      alertIds = [deliveryId];
      fixtureOwners.push(Object.freeze({
        kind: "alert-delivery",
        role: "primary",
        identity: deliveryId,
      }));
    }

    if (["operator", "admin"].includes(item.accountRole) && eventIds.length > 0) {
      const readback = await requestEndpoint(
        "GET",
        `/ops/api/events/reviews?eventId=${encodeURIComponent(context.fixtureId)}&limit=100`,
        null,
        item,
        context,
        [200],
        { roleOverride: "operator" },
      );
      const records = Array.isArray(readback.json?.records) ? readback.json.records : [];
      const joined = records.filter(record =>
        String(record?.event?.eventId || "") === context.fixtureId);
      const expectedReview = reviewSeeds[context.fixtureId];
      assert(joined.length === 1,
        `${item.caseId} exact EventRecord identity is missing from the authoritative join readback`);
      if (plan.review) {
        assert(expectedReview &&
          String(joined[0]?.review?.eventId || "") === context.fixtureId &&
          joined[0]?.review?.reviewStatus === expectedReview.reviewStatus &&
          joined[0]?.review?.classification === expectedReview.classification &&
          typeof joined[0]?.review?.note === "string" &&
          sha256Text(joined[0].review.note) === expectedReview.noteSha256 &&
          joined[0]?.review?.updatedAtMs === expectedReview.updatedAtMs &&
          joined[0]?.review?.actor === expectedReview.actor &&
          joined[0]?.review?.role === expectedReview.role,
        `${item.caseId} exact review identity is missing from the authoritative join readback`);
      }
      recordCount = records.length;
    }
    if (eventRecordFixtureFamilyCaseIds.includes(item.caseId)) {
      const exactRecordRequest = spec.requests.find(request =>
        (request.assertions || []).some(assertion =>
          assertion.path === "records.records" &&
          String(assertion.operator || "").startsWith("contains-fixture")));
      assert(exactRecordRequest, `${item.caseId} records.records fixture readback request is missing`);
      const endpoint = materializeEventExactTemplate(exactRecordRequest.path, {
        fixtureId: context.fixtureId,
        eventId: context.fixtureId,
        sourceId: source.sourceId,
        evidence: "snapshot",
        limit: "100",
        offset: "0",
      });
      const readback = await requestEndpoint(
        exactRecordRequest.method,
        endpoint,
        null,
        item,
        context,
        exactRecordRequest.allowedStatuses,
        { roleOverride: "operator" },
      );
      if (item.caseId === "EVT-007") {
        const ids = response => response.json.records.records.map(row => row.eventId);
        const negative = context.fixtureId + "-unrecorded";
        const compare = async query => requestEndpoint("GET", "/ops/api/events/status?limit=100&" + query,
          null, item, context, [200], { roleOverride: "operator" });
        const all = ids(await compare("includeArchives=1"));
        const active = ids(await compare("includeArchives=0&evidence=snapshot"));
        const filtered = ids(readback);
        const [current, archive] = familyExpectedRecords.map(row => row.eventId);
        const pages=Array.from({length:24},(_,i)=>archive+"-page-"+i);
        assert(pages.every(id=>filtered.filter(x=>x===id).length===1 && !active.includes(id)),
          "EVT-007 archive pagination seed mismatch");
        assert([negative,current,archive].every(id => all.filter(x => x === id).length === 1) &&
          [current,archive].every(id => filtered.filter(x => x === id).length === 1) && !filtered.includes(negative) &&
          active.includes(current) && !active.includes(archive) && !active.includes(negative),
        "EVT-007 active, archive or uncaptured membership mismatch");
      }
      if (item.caseId === "EVT-049") {
        const rows = readback.json.records.records.filter(r => r.eventId === context.fixtureId);
        assert(rows.length === 1 && rows[0].eventType === "re-entry" &&
          rows[0].scenarioPhase === "confirmed" && rows[0].zoneId === "restricted-b" &&
          rows[0].trackId === 9 && rows[0].updateTime === 2500 &&
          rows[0].metadata?.ruleId === "re-entry:restricted-b", "cross-zone storage identity mismatch");
      }
      const expectedRecords = familyExpectedRecords;
      const exact = validateEventRecordFixtureFamilyReadback({
        caseId: item.caseId,
        fixtureId: context.fixtureId,
        expectedRecords,
        response: readback.json,
      });
      recordCount = exact.matchedCount;
    }

    const boundFixtureOwners = fixtureOwners.map(owner => {
      const auditAction = reviewSeeds[owner.identity]?.auditAction;
      return auditAction
        ? Object.freeze({ ...owner, auditAction })
        : owner;
    });
    context.catalogBindings = {
      ...context.catalogBindings,
      eventId: context.fixtureId,
      eventIds,
      seedKind: kind,
      candidateId: observations.length > 0
        ? vlmRuleSuggestionDraftBinding(observations[0])
        : vlmRuleSuggestionCandidateId(context.fixtureId),
      searchQuery,
      sourceId: source.sourceId,
      viewId: source.viewId || descriptor.auth?.defaultViewId || "9001",
      alertIds,
      fixtureOwners: Object.freeze(boundFixtureOwners),
      sourceHealth: plan.sourceHealthReadback
        ? source.status
        : (plan.sourceHealth ? "degraded" : "available"),
      eventReviewSeeds: reviewSeeds,
      incidentStatus: reviewSeeds[context.fixtureId]?.incidentStatus ||
        memorySearchSeed?.incidentStatus || reviewPayload.incidentStatus,
      eventReviewSeedByPath: reviewSeeds[context.fixtureId]
        ? {
            "records[].review.eventId": reviewSeeds[context.fixtureId].eventId,
            "records[].review.reviewStatus": reviewSeeds[context.fixtureId].reviewStatus,
            "records[].review.classification": reviewSeeds[context.fixtureId].classification,
            "records[].review.note": {
              sha256: reviewSeeds[context.fixtureId].noteSha256,
              present: reviewSeeds[context.fixtureId].notePresent,
            },
          }
        : {},
      eventReviewSeedEvidence: {
        writeReceiptValidated: !plan.review || Object.keys(reviewSeeds).length ===
          (kind === "four-readiness-states" ? 3 : eventIds.length),
        putResponseDigests: Object.fromEntries(
          Object.entries(reviewSeeds).map(([eventId, receipt]) =>
            [eventId, receipt.putResponseSha256]),
        ),
        storageReadbackDigests: Object.fromEntries(
          Object.entries(reviewSeeds).map(([eventId, receipt]) =>
            [eventId, receipt.storageReadbackSha256]),
        ),
        eventRecordBeforeReviewSha256,
        eventRecordAfterReviewSha256,
        eventRecordUnchanged: eventRecordAfterReviewSha256 === eventRecordBeforeReviewSha256,
      },
      ...(memorySearchSeed ? {
        q: memorySearchSeed.query,
        ruleId: memorySearchSeed.ruleId,
        incidentStatus: memorySearchSeed.incidentStatus,
        incidentMemoryHitSourceId: memorySearchSeed.incidentMemoryHitSourceId,
        memorySearchSeedEvidence: {
          schema: "media-server.v390-ui-incident-memory-search-seed-evidence.v1",
          queryTermCount: memorySearchSeed.queryTermCount,
          queryTermsSha256: memorySearchSeed.queryTermsSha256,
          fixtureIdentitySha256: crypto.createHash("sha256")
            .update(memorySearchSeed.query).digest("hex"),
          sourceIdentitySha256: crypto.createHash("sha256")
            .update(memorySearchSeed.sourceId).digest("hex"),
          ruleIdentitySha256: crypto.createHash("sha256")
            .update(memorySearchSeed.ruleId).digest("hex"),
          incidentStatusSha256: crypto.createHash("sha256")
            .update(memorySearchSeed.incidentStatus).digest("hex"),
        },
      } : {}),
      ...(plan.sourceHealthReadback ? {
        status: source.status,
        reason: source.reason,
        sourceHealthStatus: source.status,
        sourceHealthReason: source.reason,
      } : {}),
    };
    context.transientStateSeeded = context.transientStateSeeded || eventIds.length > 0 || observations.length > 0 || alertIds.length > 0;
    context.transientSeedReadback = {
      status: 200,
      reviewStatus,
      matchedFixture: eventIds.length === 0 || recordCount > 0,
      recordCount,
      seedKind: kind,
      joins: {
        eventRecords: eventIds.length,
        review: Boolean(plan.review),
        vlm: observations.length,
        audit: Boolean(plan.audit),
        alert: alertIds.length,
        sourceHealth: Boolean(plan.sourceHealth),
        sourceHealthReadback: Boolean(plan.sourceHealthReadback),
        related: Boolean(plan.related),
      },
    };
    context.eventExactSeedPrepared = true;
  }

  async function materializeEvt003SourceHealthFixture(item, context) {
    assert(item.caseId === "EVT-003", `${item.caseId} cannot own the EVT-003 source-health fixture`);
    const baseline = defaultPublishedSourceIdentity(descriptor);
    const defaultSourceId = String(baseline.sourceId || "");
    const defaultViewId = String(descriptor.auth?.defaultViewId || "");
    assert(descriptor.ownership === "self-contained-pid-port-artifact-ownership" &&
      path.basename(path.resolve(descriptor.temporaryRoot)).startsWith("media_server_v390_ui-"),
    "EVT-003 published-seed fixture requires isolated runtime teardown ownership");

    const sourceList = await requestEndpoint(
      "GET", "/ops/api/sources", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const viewList = await requestEndpoint(
      "GET", "/ops/api/views", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const sourcesBefore = Array.isArray(sourceList.json?.sources) ? sourceList.json.sources : [];
    const viewsBefore = Array.isArray(viewList.json?.views) ? viewList.json.views : [];
    const defaultSourceBefore = sourcesBefore.find(value =>
      String(value?.sourceId || "") === defaultSourceId);
    const defaultViewBefore = viewsBefore.find(value =>
      String(value?.viewId || "") === defaultViewId);
    assert(defaultSourceBefore && defaultViewBefore &&
      String(defaultViewBefore?.sourceId || "") === defaultSourceId,
    "EVT-003 default source/view baseline is absent from the authoritative registry");

    const health = await requestEndpoint(
      "GET", "/ops/api/source-health", null, item, context, [200],
      { freshRole: true, roleOverride: "operator" },
    );
    const healthItems = Array.isArray(health.json?.sourceHealth) ? health.json.sourceHealth : [];
    const displayedDegradedItems = healthItems
      .filter(value => String(value?.status || "") !== "live")
      .slice(0, 3);
    const healthItem = displayedDegradedItems.find(value => {
      const candidateSourceId = String(value?.sourceId || "");
      const sourceMatches = sourcesBefore.filter(source =>
        String(source?.sourceId || "") === candidateSourceId && source?.enabled === true);
      const viewMatches = viewsBefore.filter(view =>
        String(view?.sourceId || "") === candidateSourceId && view?.enabled === true);
      return sourceMatches.length === 1 && viewMatches.length === 1;
    });
    assert(healthItem,
      "EVT-003 throwaway published-seed fixture is absent from the dashboard top-three degraded rows");
    const sourceId = String(healthItem.sourceId || "").trim();
    const sourceMatches = sourcesBefore.filter(value => String(value?.sourceId || "") === sourceId);
    const viewMatches = viewsBefore.filter(value =>
      String(value?.sourceId || "") === sourceId && value?.enabled === true);
    const source = sourceMatches[0];
    const view = viewMatches[0];
    const displayIndex = displayedDegradedItems.findIndex(value =>
      String(value?.sourceId || "") === sourceId);
    assert(/^\d+$/.test(sourceId) && displayIndex >= 0 && displayIndex < 3 &&
      sourceMatches.length === 1 && viewMatches.length === 1 &&
      source?.enabled === true && view?.enabled === true,
    "EVT-003 published-seed fixture identity is not uniquely bound inside the dashboard top-three");
    const viewId = String(view.viewId || "").trim();
    assert(/^\d+$/.test(viewId),
      "EVT-003 published-seed fixture requires a deterministic numeric viewId");
    const healthMatches = healthItems.filter(value => String(value?.sourceId || "") === sourceId);
    const status = String(healthItem?.status || "").trim();
    const reason = String(healthItem?.reason || "").trim();
    assert(health.json?.status === "source-health" && healthMatches.length === 1 &&
      status && status !== "live" && reason,
    "EVT-003 source-health fixture lacks authoritative sourceId/status/reason readback");

    context.eventSourceHealthFixture = {
      sourceId,
      viewId,
      displayIndex,
      defaultSourceId,
      defaultViewId,
      sourcesBefore: structuredClone(sourcesBefore),
      viewsBefore: structuredClone(viewsBefore),
      sourceHealthBefore: structuredClone(healthItems),
      reusedPublishedSeed: true,
      disabledForTeardown: false,
    };
    context.transientStateSeeded = true;
    context.catalogBindings = {
      ...context.catalogBindings,
      sourceId,
      viewId,
      status,
      reason,
      sourceHealthStatus: status,
      sourceHealthReason: reason,
    };
    return { sourceId, streamId: baseline.streamId, viewId, status, reason };
  }

  async function materializeAuthoritativeSourceHealthFixture(item, context) {
    const plan = sourceHealthFixtureMaterializationPlan("dashboard-three-api-samples");
    assert(plan?.authoritativeReadEndpoints?.length === 3,
      `${item.caseId} source-health materialization plan is incomplete`);
    const responses = [];
    for (const endpoint of plan.authoritativeReadEndpoints) {
      responses.push(await requestEndpoint(
        "GET", endpoint, null, item, context, [200],
        { freshRole: true, roleOverride: "operator" }));
    }
    const [sourceList, viewList, health] = responses;
    const binding = authoritativeSourceHealthFixtureBinding({
      sources: sourceList.json?.sources,
      views: viewList.json?.views,
      sourceHealth: health.json?.sourceHealth,
      expectedSourceId: String(context.catalogBindings?.sourceId ||
        canonicalEventRuntimeSeedBindings({ fixtureId: context.fixtureId }).sourceId),
    });
    context.catalogBindings = { ...context.catalogBindings, ...binding };
    return binding;
  }

  async function disableEvt003SourceHealthFixtureForTeardown(item, context) {
    const fixture = context.eventSourceHealthFixture;
    if (!fixture || fixture.disabledForTeardown) return { status: "already-disabled-for-teardown" };
    assert(descriptor.ownership === "self-contained-pid-port-artifact-ownership" &&
      path.basename(path.resolve(descriptor.temporaryRoot)).startsWith("media_server_v390_ui-"),
    "EVT-003 fixture disposal requires isolated runtime teardown ownership");
    try {
      if (fixture.reusedPublishedSeed) {
        const sourceList = await requestEndpoint(
          "GET", "/ops/api/sources", null, item, context, [200],
          { freshRole: true, roleOverride: "operator" },
        );
        const viewList = await requestEndpoint(
          "GET", "/ops/api/views", null, item, context, [200],
          { freshRole: true, roleOverride: "operator" },
        );
        const health = await requestEndpoint(
          "GET", "/ops/api/source-health", null, item, context, [200],
          { freshRole: true, roleOverride: "operator" },
        );
        assert(stableJson(sourceList.json?.sources || []) === stableJson(fixture.sourcesBefore) &&
          stableJson(viewList.json?.views || []) === stableJson(fixture.viewsBefore),
        "EVT-003 published-seed registry changed before cleanup");
        const healthItems = Array.isArray(health.json?.sourceHealth) ? health.json.sourceHealth : [];
        const healthItem = healthItems.find(value =>
          String(value?.sourceId || "") === fixture.sourceId);
        const healthBefore = fixture.sourceHealthBefore.find(value =>
          String(value?.sourceId || "") === fixture.sourceId);
        assert(healthItem && healthBefore &&
          String(healthItem.status || "") === String(healthBefore.status || "") &&
          String(healthItem.reason || "") === String(healthBefore.reason || ""),
        "EVT-003 published-seed source-health identity changed before cleanup");
        fixture.disabledForTeardown = true;
        return {
          status: "published-seed-baseline-unchanged",
          sourceId: fixture.sourceId,
          viewId: fixture.viewId,
          displayIndex: fixture.displayIndex,
          sourceHealthStatus: healthItem.status,
          sourceHealthReason: healthItem.reason,
          registryOrderingUnchanged: true,
          physicalAbsenceClaimed: false,
          teardownOwnership: descriptor.ownership,
        };
      }
      if (fixture.viewCreated) {
        const disabledView = await requestEndpoint(
          "DELETE",
          `/ops/api/views/${encodeURIComponent(fixture.viewId)}`,
          null,
          item,
          context,
          [200],
          { freshRole: true, roleOverride: "operator" },
        );
        assert(disabledView.json?.status === "disabled" &&
          String(disabledView.json?.view?.viewId || "") === fixture.viewId &&
          disabledView.json?.view?.enabled === false,
        "EVT-003 acceptance-owned view soft-disable response mismatch");
      }
      if (fixture.sourceCreated) {
        const disabledSource = await requestEndpoint(
          "DELETE",
          `/ops/api/sources/${encodeURIComponent(fixture.sourceId)}`,
          null,
          item,
          context,
          [200],
          { freshRole: true, roleOverride: "operator" },
        );
        assert(disabledSource.json?.status === "disabled" &&
          String(disabledSource.json?.source?.sourceId || "") === fixture.sourceId &&
          disabledSource.json?.source?.enabled === false,
        "EVT-003 acceptance-owned source soft-disable response mismatch");
      }

      const sourceList = await requestEndpoint(
        "GET", "/ops/api/sources", null, item, context, [200],
        { freshRole: true, roleOverride: "operator" },
      );
      const viewList = await requestEndpoint(
        "GET", "/ops/api/views", null, item, context, [200],
        { freshRole: true, roleOverride: "operator" },
      );
      const source = (sourceList.json?.sources || []).find(value =>
        String(value?.sourceId || "") === fixture.sourceId);
      const view = (viewList.json?.views || []).find(value =>
        String(value?.viewId || "") === fixture.viewId);
      if (fixture.sourceCreated) {
        assert(source?.enabled === false,
          "EVT-003 acceptance-owned source is not disabled in collection readback");
      }
      if (fixture.viewCreated) {
        assert(view?.enabled === false && String(view?.sourceId || "") === fixture.sourceId,
          "EVT-003 acceptance-owned view is not disabled in collection readback");
      }
      const defaultSource = (sourceList.json?.sources || []).find(value =>
        String(value?.sourceId || "") === fixture.defaultSourceId);
      const defaultView = (viewList.json?.views || []).find(value =>
        String(value?.viewId || "") === fixture.defaultViewId);
      assert(stableJson(defaultSource) === stableJson(fixture.defaultSourceBefore) &&
        stableJson(defaultView) === stableJson(fixture.defaultViewBefore),
      "EVT-003 cleanup mutated the default source/view");

      const health = await requestEndpoint(
        "GET", "/ops/api/source-health", null, item, context, [200],
        { freshRole: true, roleOverride: "operator" },
      );
      const healthItem = (health.json?.sourceHealth || []).find(value =>
        String(value?.sourceId || "") === fixture.sourceId);
      if (fixture.sourceCreated) {
        assert(healthItem && typeof healthItem.status === "string" && healthItem.status &&
          healthItem.reason === "disabled",
        "EVT-003 disabled source-health API readback is incomplete");
      }
      fixture.disabledForTeardown = true;
      return {
        status: "disabled-until-isolated-runtime-teardown",
        sourceId: fixture.sourceId,
        viewId: fixture.viewId,
        sourceEnabled: source?.enabled ?? null,
        viewEnabled: view?.enabled ?? null,
        sourceHealthStatus: healthItem?.status || "",
        sourceHealthReason: healthItem?.reason || "",
        defaultSourceViewUnchanged: true,
        physicalAbsenceClaimed: false,
        teardownOwnership: descriptor.ownership,
      };
    } catch (error) {
      fixture.disabledForTeardown = false;
      throw error;
    }
  }

  async function captureEventExactRuntimeBindings(item, context, spec) {
    const requirements = eventExactRuntimeBindingRequirements(item.caseId);
    const valuesForKey = (value, wantedKey) => {
      const results = [];
      const visit = current => {
        if (Array.isArray(current)) {
          current.forEach(visit);
          return;
        }
        if (!current || typeof current !== "object") return;
        for (const [key, child] of Object.entries(current)) {
          if (key === wantedKey) results.push(child);
          visit(child);
        }
      };
      visit(value);
      return results;
    };
    const canonicalSeedBindings = canonicalEventRuntimeSeedBindings({
      fixtureId: context.fixtureId,
      sourceId: context.catalogBindings.sourceId || defaultPublishedSourceIdentity(descriptor).sourceId,
    });
    const templateValues = {
      fixtureId: context.fixtureId,
      eventId: context.fixtureId,
      id: context.fixtureId,
      viewId: context.catalogBindings.viewId || descriptor.auth?.defaultViewId || "9001",
      sourceId: canonicalSeedBindings.sourceId,
      ruleId: context.catalogBindings.ruleId || canonicalSeedBindings.ruleId,
      q: context.catalogBindings.q || context.catalogBindings.searchQuery || canonicalSeedBindings.q,
      evidence: "snapshot",
      incidentStatus: context.catalogBindings.incidentStatus || canonicalSeedBindings.incidentStatus,
      auditAction: context.catalogBindings.fixtureOwners?.find(owner =>
        owner?.kind === "event-record" && owner?.role === "primary")?.auditAction || "",
      incidentMemoryHitSourceId: context.catalogBindings.incidentMemoryHitSourceId ||
        canonicalSeedBindings.incidentMemoryHitSourceId || canonicalSeedBindings.sourceId,
      startTimeMs: "0",
      endTimeMs: String(Date.now()),
      limit: "100",
      offset: "0",
    };
    const responseByRequest = {};
    const responseSamplesByRequest = {};
    const responseByPath = {};
    const requestByPath = {};
    const seedByPath = {};
    const domResponseBaselineByTarget = {};
    const domResponseBaselineByAssertionKey = {};
    const domFixtureIdentityByTarget = {};
    const rowLocalResponseTargets = [];
    const requestRowLocalBaselineByAssertionKey = {};
    const requestRowLocalBaselines = [];
    const incidentMemorySearchEvidenceByRequest = {};
    const mergedQuery = {};
    const baselineBodies = [];
    const baselineResponses = [];
    const ownerBoundSeedByPath = {};
    for (const domContract of spec.dom || []) {
      for (const assertion of domContract.assertions || []) {
        const binding = assertion.binding;
        if (binding?.identitySource !== "fixture-owner" ||
            !Array.isArray(binding.identityFields)) continue;
        const owners = (context.catalogBindings.fixtureOwners || []).filter(owner =>
          owner?.kind === binding.fixtureOwner?.kind &&
          owner?.role === binding.fixtureOwner?.role);
        assert(owners.length === 1,
          `${item.caseId} owner-bound seed fixture cardinality mismatch: ${owners.length}`);
        for (const field of binding.identityFields) {
          if (!field.seedPath) continue;
          const value = eventOwnerValueAtPath(owners[0], field.ownerPath);
          assert(value !== undefined && value !== null && String(value).length > 0,
            `${item.caseId} owner-bound seed field is missing: ${field.ownerPath}`);
          assert(!Object.prototype.hasOwnProperty.call(ownerBoundSeedByPath, field.seedPath) ||
            stableJson(ownerBoundSeedByPath[field.seedPath]) === stableJson(value),
          `${item.caseId} owner-bound seed path is ambiguous: ${field.seedPath}`);
          ownerBoundSeedByPath[field.seedPath] = value;
        }
      }
    }
    for (const request of spec.requests) {
      assert(["GET", "HEAD"].includes(request.method),
        `${item.caseId} event runtime baseline cannot pre-dispatch a mutation: ${request.method} ${request.path}`);
      const endpoint = materializeEventExactTemplate(request.path, templateValues);
      const identity = `${request.method} ${endpoint}`;
      for (const target of requirements.requestPaths) {
        const baseline = buildEventRequestQueryOwnerBaseline({
          method: request.method,
          requestPath: endpoint,
          target,
        });
        if (!baseline) continue;
        assert(!Object.prototype.hasOwnProperty.call(domResponseBaselineByTarget, target),
          `duplicate request provenance owner for ${target}`);
        domResponseBaselineByTarget[target] = baseline;
      }
      Object.assign(mergedQuery,
        Object.fromEntries(new URL(endpoint, "http://runtime.invalid").searchParams.entries()));
      const roleOverride = endpoint.startsWith("/client/api/") ? "viewer" : "operator";
      const count = Number(request.repeat?.count || 1);
      const intervalMs = Number(request.repeat?.intervalMs || 0);
      const samples = [];
      for (let index = 0; index < count; index += 1) {
        const response = await requestEndpoint(
          request.method,
          endpoint,
          null,
          item,
          context,
          request.allowedStatuses,
          { freshRole: index === 0, roleOverride },
        );
        samples.push({
          status: response.status,
          json: response.json,
          text: response.text,
        });
        if (index + 1 < count && intervalMs > 0) {
          await new Promise(resolve => setTimeout(resolve, intervalMs));
        }
      }
      responseSamplesByRequest[identity] = samples;
      responseByRequest[identity] = samples.at(-1);
      const body = samples.at(-1)?.json ?? samples.at(-1)?.text ?? null;
      if(item.caseId==="EVT-023" && request.assertions.some(a=>a.operator==="contains-fixture-safe-summary")){
        const record=storedDigestEvent(descriptor.eventStoragePath,context.fixtureId,
          defaultPublishedSourceIdentity(descriptor),item.caseId);
        context.fixtureSafeIncidentDigestReadback=validateFixtureSafeIncidentDigestReadback({
          caseId:item.caseId,fixtureId:context.fixtureId,response:body,record,
        });
        seedByPath.storedDigestEvent=record;
      }
      baselineBodies.push(body);
      baselineResponses.push(Object.freeze({
        method: String(request.method).toUpperCase(),
        requestPathTemplate: String(request.path),
        requestPath: endpoint,
        body,
      }));
      if ((request.assertions || []).some(assertion =>
        assertion.path === "memorySearch.hits[].matchedTerms")) {
        incidentMemorySearchEvidenceByRequest[identity] =
          validateIncidentMemorySearchResponseProjection({
            caseId: item.caseId,
            responseJson: body,
            fixtureId: context.fixtureId,
            query: templateValues.q,
            sourceId: templateValues.incidentMemoryHitSourceId,
          });
      }
      for (const assertion of request.assertions) {
        const typedBinding = eventTypedResponseBinding({
          assertionPath: assertion.path,
          operator: assertion.operator,
          fixtureId: context.fixtureId,
          sourceId: assertion.path.startsWith("memorySearch.hits")
            ? templateValues.incidentMemoryHitSourceId
            : templateValues.sourceId,
          responseJson: body,
          comparisonProjectionPaths:
            sourceHealthFixtureMaterializationPlan(spec.seed?.kind) &&
            assertion.operator === "contains-fixture-source" &&
            assertion.path === "sourceHealth"
              ? ["status", "reason"]
              : [],
        });
        if (typedBinding) {
          registerEventOwnerProvenanceBaseline({
            byAssertionKey: requestRowLocalBaselineByAssertionKey,
            entries: requestRowLocalBaselines,
            baseline: {
            ...typedBinding,
            requestMethod: String(request.method).toUpperCase(),
            requestPathTemplate: String(request.path),
            assertionOperator: String(assertion.operator),
            assertionPath: String(assertion.path),
            },
          });
          if (assertion.operator.startsWith("contains-fixture")) {
            seedByPath[assertion.path] = typedBinding.fixtureExpectedValue;
          } else if (requirements.seedPaths.includes(assertion.path)) {
            seedByPath[assertion.path] = typedBinding.expectedValue;
          }
        }
        const values = eventExactValuesAtPath(body, assertion.path);
        const actual = values.length === 1 ? values[0] : values;
        const fixtureIdentityAssertion = eventExactUsesFixtureIdentityBaseline(assertion.operator);
        if (values.length > 0 ||
            ["$text", "$contentType", "$body"].includes(assertion.path)) {
          responseByPath[assertion.path] = actual;
        }
        if (fixtureIdentityAssertion &&
            !Object.prototype.hasOwnProperty.call(seedByPath, assertion.path)) {
          seedByPath[assertion.path] = context.fixtureId;
        }
        if (requirements.seedPaths.includes(assertion.path)) {
          const independentReviewSeeds = context.catalogBindings.eventReviewSeedByPath || {};
          if (Object.prototype.hasOwnProperty.call(ownerBoundSeedByPath, assertion.path)) {
            seedByPath[assertion.path] = ownerBoundSeedByPath[assertion.path];
          } else if (assertion.path.startsWith("records[].review.")) {
            assert(Object.prototype.hasOwnProperty.call(independentReviewSeeds, assertion.path),
              `${item.caseId} exact review seed binding is not independent: ${assertion.path}`);
            seedByPath[assertion.path] = independentReviewSeeds[assertion.path];
          } else if (!Object.prototype.hasOwnProperty.call(seedByPath, assertion.path)) {
            seedByPath[assertion.path] = actual;
          }
        }
        if (requirements.requestPaths.includes(assertion.path)) {
          requestByPath[assertion.path] = assertion.path.endsWith(".activeResolutionFilters")
            ? typedActiveResolutionFiltersFromUrl(endpoint)
            : { ...mergedQuery };
        }
      }
    }
    for (const target of requirements.requestPaths) {
      if (Object.prototype.hasOwnProperty.call(requestByPath, target)) continue;
      const keys = target.split("/").filter(Boolean);
      requestByPath[target] = keys.length === 1
        ? mergedQuery[keys[0]]
        : Object.fromEntries(keys.filter(key => key in mergedQuery).map(key => [key, mergedQuery[key]]));
    }
    for (const target of requirements.seedPaths) {
      if (Object.prototype.hasOwnProperty.call(seedByPath, target)) continue;
      const keys = target.split("/").filter(Boolean);
      const projection = Object.fromEntries(keys.map(key => {
        const values = baselineBodies.flatMap(body => valuesForKey(body, key));
        return [key, values.length === 1 ? values[0] : values];
      }));
      seedByPath[target] = keys.length === 1 ? projection[keys[0]] : projection;
    }
    // 단순 응답 기반 DOM 대상은 해당 대상에만 결속한다. 복합 대상은 명시적
    // semantic/row-local 계약을 계속 사용한다.
    for (const domContract of spec.dom || []) {
      for (const assertion of domContract.assertions || []) {
        const target = String(assertion.target || "");
        if (!/^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(target)) {
          continue;
        }
        const values = baselineBodies.flatMap(body =>
          eventExactValuesAtPath(body, target));
        if (values.length === 1) {
          domResponseBaselineByTarget[target] = values[0];
        }
      }
    }
    const assertionBindingKey = assertion =>
      `${String(assertion?.operator || "")}\n${String(assertion?.target || "")}`;
    const rowsAtPath = (bodies, collectionPath) => bodies
      .flatMap(body => eventExactValuesAtPath(body, collectionPath))
      .flatMap(value => Array.isArray(value) ? value : [value])
      .filter(value => value && typeof value === "object" && !Array.isArray(value));
    const projectBoundRow = (row, fields) => Object.fromEntries(fields.map(field => {
      const values = eventExactValuesAtPath(row, field.responsePath);
      assert(values.length === 1,
        `${item.caseId} bound response field cardinality mismatch: ${field.responsePath}/${values.length}`);
      return [field.responsePath, values[0]];
    }));
    for (const domContract of spec.dom || []) {
      for (const assertion of domContract.assertions || []) {
        const binding = assertion.binding;
        if (!binding || !["row-local-response", "row-set-response"].includes(binding.mode)) continue;
        assert(typeof binding.collectionPath === "string" && binding.collectionPath &&
          Array.isArray(binding.identityPaths) && binding.identityPaths.length > 0 &&
          ["all", "any"].includes(binding.identityPathMode) &&
          (!binding.responseSource || (binding.responseSource.method === "GET" &&
            typeof binding.responseSource.path === "string" && binding.responseSource.path)) &&
          Array.isArray(binding.fields) && binding.fields.length > 0,
        `${item.caseId} DOM response binding is incomplete: ${assertion.operator}/${assertion.target}`);
        const responsePath = binding.responseSource
          ? materializeEventExactTemplate(binding.responseSource.path, templateValues)
          : "";
        const responseOwners = binding.responseSource
          ? baselineResponses.filter(response =>
              response.method === binding.responseSource.method &&
              response.requestPathTemplate === binding.responseSource.path &&
              response.requestPath === responsePath)
          : baselineResponses;
        if (binding.responseSource) {
          assert(responseOwners.length === 1,
            `${item.caseId} DOM authoritative response owner cardinality mismatch: ${responseOwners.length}`);
        }
        const identityValues = binding.identitySource === "eventIds"
          ? (Array.isArray(context.catalogBindings.eventIds) ? context.catalogBindings.eventIds.map(String) : [])
          : binding.identitySource === "sourceId"
          ? [String(templateValues.sourceId)]
          : binding.identitySource === "fixture-owner"
          ? []
          : [String(context.fixtureId)];
        const rows = rowsAtPath(responseOwners.map(response => response.body), binding.collectionPath);
        const resolvedRows = resolveEventBoundResponseRows({
          caseId: item.caseId,
          binding,
          rows,
          fixtureOwners: context.catalogBindings.fixtureOwners || [],
          identityValues,
        });
        const expectedRows = resolvedRows.map(({ identityValue, identityProjection, row }) => ({
          identityValue,
          ...(identityProjection ? { identityProjection } : {}),
          projection: projectBoundRow(row, binding.fields),
        }));
        const resolvedIdentityValues = expectedRows.map(row => row.identityValue);
        const baseline = binding.mode === "row-set-response"
          ? {
              schema: "media-server.v390-ui-event-row-set-response-baseline.v1",
              collectionPath: binding.collectionPath,
              identityPaths: [...binding.identityPaths],
              identityPathMode: binding.identityPathMode,
              identityValues: resolvedIdentityValues,
              projectionPaths: binding.fields.map(field => field.responsePath),
              expectedRows,
              ...(binding.responseSource ? { responseSource: Object.freeze({
                method: responseOwners[0].method,
                pathTemplate: responseOwners[0].requestPathTemplate,
                path: responseOwners[0].requestPath,
              }) } : {}),
            }
          : {
              schema: "media-server.v390-ui-event-row-local-response-baseline.v1",
              identityKind: binding.domKind === "event-record-text"
                ? "event-record"
                : (binding.domKind === "source-health-text" ? "source-health" : "event-review"),
              collectionPath: binding.collectionPath,
              identityPaths: [...binding.identityPaths],
              identityPathMode: binding.identityPathMode,
              identityValue: resolvedIdentityValues[0],
              ...(expectedRows[0].identityProjection
                ? { identityProjection: expectedRows[0].identityProjection }
                : {}),
              projectionPaths: binding.fields.map(field => field.responsePath),
              expectedProjection: expectedRows[0].projection,
              ...(binding.responseSource ? { responseSource: Object.freeze({
                method: responseOwners[0].method,
                pathTemplate: responseOwners[0].requestPathTemplate,
                path: responseOwners[0].requestPath,
              }) } : {}),
            };
        domResponseBaselineByAssertionKey[assertionBindingKey(assertion)] = baseline;
        if (binding.domKind === "event-record-text") {
          const projection = expectedRows[0].projection;
          const eventType = String(projection.eventType || "").trim();
          const status = String(projection.status || "").trim();
          assert(eventType && status,
            `${item.caseId} bound EventRecord DOM projection is incomplete`);
          domFixtureIdentityByTarget[String(assertion.target)] = {
            schema: "media-server.v390-ui-event-dom-fixture-identity.v1",
            kind: "event-record",
            eventId: resolvedIdentityValues[0],
            eventType,
            status,
            expectedNodeTokens: [resolvedIdentityValues[0], eventType, status],
            apiExpectedProjection: Object.freeze({ ...projection }),
          };
        } else if (binding.domKind === "source-health-text") {
          const projection = expectedRows[0].projection;
          const status = String(projection.status || "").trim();
          const reason = String(projection.reason || "").trim();
          assert(status && reason,
            `${item.caseId} bound source-health DOM projection is incomplete`);
          domFixtureIdentityByTarget[String(assertion.target)] = {
            schema: "media-server.v390-ui-event-dom-fixture-identity.v1",
            kind: "source-health",
            sourceId: resolvedIdentityValues[0],
            status,
            reason,
            expectedNodeTokens: [resolvedIdentityValues[0], status, reason],
          };
        }
      }
    }
    if (eventRecordFixtureFamilyCaseIds.includes(item.caseId)) {
      const records = responseByPath["records.records"];
      assert(Array.isArray(records),
        `${item.caseId} authoritative EventRecord response baseline is unavailable`);
      const owners = records.filter(record =>
        String(record?.eventId || "") === String(context.fixtureId));
      assert(owners.length === 1,
        `${item.caseId} authoritative EventRecord response owner cardinality mismatch: ${owners.length}`);
      const owner = owners[0];
      const expectedProjection = {
        eventId: String(owner.eventId || ""),
        snapshotPath: String(owner.snapshotPath || ""),
        clipPath: String(owner.clipPath || ""),
      };
      assert(expectedProjection.eventId && expectedProjection.snapshotPath && expectedProjection.clipPath,
        `${item.caseId} authoritative EventRecord response baseline fields are incomplete`);
      const target = materializeEventExactTemplate("{fixtureId}", templateValues, {
        context: "semantic-target",
      });
      assert(!Object.prototype.hasOwnProperty.call(domResponseBaselineByTarget, target),
        `${item.caseId} duplicate fixture response baseline target`);
      domResponseBaselineByTarget[target] = Object.freeze({
        schema: "media-server.v390-ui-event-row-local-response-baseline.v1",
        identityKind: "event-record",
        collectionPath: "records.records",
        identityPaths: Object.freeze(["eventId"]),
        identityPathMode: "all",
        identityValue: target,
        projectionPaths: Object.freeze(["eventId", "snapshotPath", "clipPath"]),
        expectedProjection: Object.freeze(expectedProjection),
      });
      rowLocalResponseTargets.push(target);
      domFixtureIdentityByTarget[target] = Object.freeze({
        schema: "media-server.v390-ui-event-dom-fixture-identity.v1",
        kind: "event-record",
        eventId: target,
        eventType: String(owner.eventType || "event"),
        status: String(owner.status || "recorded"),
        expectedNodeTokens: Object.freeze([
          target,
          path.basename(expectedProjection.snapshotPath),
          path.basename(expectedProjection.clipPath),
        ]),
        apiExpectedProjection: Object.freeze(expectedProjection),
      });
    }
    if (item.caseId === "EVT-003" || item.caseId === "EVT-025") {
      const sourceId = templateValues.sourceId;
      const sourceHealth = responseByPath.sourceHealth;
      assert(Array.isArray(sourceHealth) &&
        sourceHealth.some(value => String(value?.sourceId || value?.id || "") === sourceId),
      `${item.caseId} source-health fixture was not materialized for runtime source ${sourceId}`);
      seedByPath.sourceHealth = sourceId;
      const healthItem = sourceHealth.find(value =>
        String(value?.sourceId || value?.id || "") === sourceId);
      const status = String(healthItem?.status || "").trim();
      const reason = String(healthItem?.reason || "").trim();
      assert(status && reason,
        `${item.caseId} source-health fixture status/reason is unavailable`);
      if (item.caseId === "EVT-003") {
        assert(context.catalogBindings.sourceId === sourceId &&
          context.catalogBindings.viewId === templateValues.viewId &&
          context.catalogBindings.status === status &&
          context.catalogBindings.reason === reason,
        "EVT-003 catalog sourceId/viewId/status/reason bindings drifted before runtime capture");
        const rowLocalBaseline = {
          schema: "media-server.v390-ui-event-row-local-response-baseline.v1",
          collectionPath: "sourceHealth",
          identityPaths: ["sourceId", "id"],
          identityValue: sourceId,
          projectionPaths: ["status", "reason"],
          expectedProjection: { status, reason },
        };
        domResponseBaselineByTarget.sourceHealth = rowLocalBaseline;
        domResponseBaselineByTarget["sourceHealth[].status"] = rowLocalBaseline;
        domResponseBaselineByTarget["sourceId/status/reason"] = rowLocalBaseline;
        rowLocalResponseTargets.push("sourceId/status/reason");
        domFixtureIdentityByTarget["sourceId/status/reason"] = {
          schema: "media-server.v390-ui-event-dom-fixture-identity.v1",
          sourceId,
          status,
          reason,
          expectedNodeTokens: [`#${sourceId}`, "오프라인", "구독 세션 없음"],
        };
      }
      seedByPath["sourceHealth[].status"] = status;
      seedByPath["sourceHealth[].reason"] = reason;
      templateValues.channelId = sourceId;
      templateValues.status = status;
      templateValues.reason = reason;
    }
    if (item.caseId === "EVT-023") {
      const eventId = context.fixtureId;
      const records = responseByPath["records.records"];
      assert(Array.isArray(records),
        "EVT-023 authoritative Ops event collection is unavailable");
      const fixtureRows = records.filter(record =>
        String(record?.eventId || "") === eventId);
      assert(fixtureRows.length === 1,
        `EVT-023 authoritative Ops event row cardinality mismatch: ${fixtureRows.length}`);
      const eventType = String(fixtureRows[0]?.eventType || "").trim();
      const status = String(fixtureRows[0]?.status || "").trim();
      assert(eventType && status,
        "EVT-023 authoritative Ops event type/status is unavailable");
      assert(seedByPath.storedDigestEvent?.eventType===eventType && seedByPath.storedDigestEvent.status===status,
        "EVT-023 inconsistent stored and Ops event projection");
      const rowLocalBaseline = {
        schema: "media-server.v390-ui-event-row-local-response-baseline.v1",
        identityKind: "event-record",
        collectionPath: "records.records",
        identityPaths: ["eventId"],
        identityValue: eventId,
        projectionPaths: ["eventType", "status"],
        expectedProjection: { eventType, status },
      };
      domResponseBaselineByTarget["eventId/eventType/status"] = rowLocalBaseline;
      rowLocalResponseTargets.push("eventId/eventType/status");
      domFixtureIdentityByTarget["eventId/eventType/status"] = {
        schema: "media-server.v390-ui-event-dom-fixture-identity.v1",
        kind: "event-record",
        eventId,
        eventType,
        status,
        expectedNodeTokens: [eventId, eventType, status],
        apiExpectedProjection: Object.freeze({ eventType, status }),
      };
    }
    const canaries = [
      context.catalogBindings.redactionCanary,
      context.catalogBindings.rawCanary ||
        (item.caseId === "EVT-031" ? `REVIEW4-${context.fixtureId}-RAW-CANARY` : ""),
      context.catalogBindings.credentialCanary ||
        (item.caseId === "EVT-057" ? `REVIEW4-${context.fixtureId}-CREDENTIAL-CANARY` : ""),
    ].filter(Boolean);
    context.catalogBindings = {
      ...context.catalogBindings,
      ...templateValues,
      eventExactRuntime: {
        schema: "media-server.v390-ui-event-runtime-bindings.v1",
        caseId: item.caseId,
        templateValues,
        seedByPath,
        requestByPath,
        priorResponseByPath: responseByPath,
        domResponseBaselineByTarget,
        domResponseBaselineByAssertionKey,
        domFixtureIdentityByTarget,
        expectedFixtureIdentity: context.expectedFixtureIdentity,
        rowLocalResponseTargets,
        responseByRequest,
        responseSamplesByRequest,
        sensitiveCanaries: canaries,
        repeatedRequests: requirements.repeatedRequests,
        requestRowLocalBaselineByAssertionKey,
        requestRowLocalBaselines: Object.freeze(requestRowLocalBaselines),
        fixtureOwners: Object.freeze([...(context.catalogBindings.fixtureOwners || [])]),
        incidentMemorySearchEvidenceByRequest,
      },
    };
  }

  async function materializeExactRuntimeFixturePlan(item, context, spec, fixturePlan) {
    const plan = new Set(fixturePlan);
    const source = defaultPublishedSourceIdentity(descriptor);
    const viewId = String(descriptor.auth?.defaultViewId || "");
    assert(viewId, `${item.caseId} default PublishedView is unavailable for runtime fixture setup`);
    const bindings = {
      ...context.catalogBindings,
      sourceId: source.sourceId,
      viewId,
    };

    if (plan.has("event-record")) {
      const eventPath = descriptor?.eventStoragePath;
      assert(eventPath, `${item.caseId} EventRecord storage is unavailable`);
      const existing = fs.existsSync(eventPath) &&
        fs.readFileSync(eventPath, "utf8").includes(`\"eventId\":\"${context.fixtureId}\"`);
      if (!existing) {
        seedEventRecordFixture(eventPath, {
          eventId: context.fixtureId,
          sourceId: source.sourceId,
          streamId: source.streamId,
          status: "open",
        });
      }
      bindings.eventId = context.fixtureId;
      if (Array.isArray(spec?.setup?.fixtures) && spec.setup.fixtures.includes("va-metadata-sample")) {
        // CLIENT-021 메타데이터 출처는 seed하지만 세션은 브라우저 타일이 직접 생성해야 한다.
        bindings.vaMetadataSampleId = context.fixtureId;
      }
    }

    if (plan.has("diagnostic-log-marker")) {
      const logPath = path.join(rootDir, ".media_server.log");
      assert(path.resolve(logPath) === path.resolve(rootDir, ".media_server.log"),
        `${item.caseId} diagnostic log fixture must target the product root log`);
      if (!context.snapshots.some(snapshot => snapshot.path === path.resolve(logPath))) {
        context.snapshots.push(...snapshotStateFiles([logPath]));
      }
      const marker = `REVIEW4-${context.fixtureId}-LOG-MARKER`;
      const redactionCanary = `REVIEW4-${context.fixtureId}-REDACTION-CANARY`;
      const noiseLines = Array.from({ length: evt004OwnedNoiseCount }, (_, index) =>
        `${evt004OwnedNoisePrefix}${String(index).padStart(3, "0")}`);
      fs.appendFileSync(
        logPath,
        `${noiseLines.join("\n")}\n[review4] auth incident ${marker} password=${redactionCanary}\n`,
        { mode: 0o600 },
      );
      fs.chmodSync(logPath, 0o600);
      const logTail = await requestEndpoint(
        "GET",
        "/ops/api/diagnostics/log-tail?limit=50",
        null,
        item,
        context,
        [200],
        { roleOverride: "operator" },
      );
      const lines = Array.isArray(logTail.json?.lines) ? logTail.json.lines.map(value => String(value)) : [];
      const markerLines = lines.filter(line => line.split(/\s+/u).includes(marker));
      assert(markerLines.length === 1,
        `${item.caseId} diagnostic marker is missing from the authoritative log-tail readback`);
      assert(!lines.some(line => line.includes(redactionCanary)),
        `${item.caseId} diagnostic log-tail did not redact the fixture canary`);
      assert(markerLines.every(line => line.includes("redacted")),
        `${item.caseId} diagnostic log-tail did not preserve the marker with redacted sensitive material`);
      bindings.logMarker = marker;
      assert(context.expectedFixtureIdentity === null,
        `${item.caseId} expected fixture identity was already bound`);
      context.expectedFixtureIdentity = buildExpectedDiagnosticMarkerIdentity({
        caseId: item.caseId,
        marker,
      });
      bindings.expectedFixtureIdentity = context.expectedFixtureIdentity;
      bindings.redactionCanary = redactionCanary;
      bindings.diagnosticNoisePrefix = evt004OwnedNoisePrefix;
    }

    if (plan.has("viewer-raw-session") || plan.has("viewer-va-overlay-session")) {
      const overlayMode = plan.has("viewer-va-overlay-session") ? "va-overlay" : "raw";
      const runtimeBefore = await requestEndpoint(
        "GET",
        "/ops/api/runtime/status",
        null,
        item,
        context,
        [200],
        { roleOverride: "operator" },
      );
      if (item.caseId === "EVT-001") requireIdentifiableBaseline(evt004RuntimeState(runtimeBefore.json));
      const created = await requestEndpoint(
        "POST",
        `/client/api/views/${encodeURIComponent(viewId)}/webrtc/session`,
        { overlayMode },
        item,
        context,
        [200],
        { freshRole: true, roleOverride: "viewer" },
      );
      const sessionId = String(created.json?.sessionId || "");
      assert(sessionId && created.json?.offer,
        `${item.caseId} ${overlayMode} runtime session seed is missing sessionId or offer`);
      context.transientApiCleanup.push({
        endpoint: `/client/api/views/${encodeURIComponent(viewId)}/webrtc/session/${encodeURIComponent(sessionId)}`,
        roleOverride: "viewer",
      });
      if (item.caseId === "EVT-001") {
        context.sessionReturn = {
          owner: item.caseId, generation: runtimeGeneration(descriptor), parentRunId,
          pid: descriptor.serverPid, rootDigest: sha256Text(path.resolve(descriptor.temporaryRoot)),
          stateFileCount: descriptor.stateFiles.length,
          sessionDigest: sha256Text(context.transientApiCleanup.at(-1).endpoint),
          baseline: evt004RuntimeState(runtimeBefore.json), created: created.status,
        };
      }
      const runtime = await requestEndpoint(
        "GET",
        "/ops/api/runtime/status",
        null,
        item,
        context,
        [200],
        { roleOverride: "operator" },
      );
      if (context.sessionReturn) context.sessionReturn.active = evt004RuntimeState(runtime.json);
      assert(Number(runtime.json?.sessionManager?.activeSessions || 0) >= 1,
        `${item.caseId} runtime session seed is absent from authoritative runtime status`);
      if (overlayMode === "va-overlay") {
        assert(Number(runtime.json?.sessionManager?.activeAnalysisTaps || 0) >= 1,
          `${item.caseId} VA overlay session seed is absent from authoritative runtime status`);
      }
      bindings.sessionId = sessionId;
      if (overlayMode === "va-overlay") bindings.vaMetadataSampleId = context.fixtureId;
    }

    if (plan.has("viewer-live-layout-preference")) {
      const layout = {
        schema: "media-server.client-live-layout.v1",
        presetType: "user",
        workspaceLayout: { gridSize: 2, density: "compact", dockSide: "right" },
        filters: { eventFeed: "selected-tile", selectedTileIndex: 1, selectedViewId: viewId },
        overlayDefaults: { infoOverlayEnabled: true },
        selectedSources: [{ slot: 0, viewId, overlayMode: "raw" }],
        tiles: [{ slot: 0, viewId, overlayMode: "raw", selected: true }],
      };
      const saved = await requestEndpoint(
        "PUT",
        "/client/api/preferences/live-layout",
        layout,
        item,
        context,
        [200, 201],
        { freshRole: true, roleOverride: "viewer" },
      );
      const preference = saved.json?.userPreference?.workspaceLayout;
      assert(saved.json?.saved === true && preference?.gridSize === 2 &&
        preference?.density === "compact" && preference?.dockSide === "right",
      `${item.caseId} saved layout preference response is incomplete`);
      const readback = await requestEndpoint(
        "GET",
        "/client/api/preferences/live-layout",
        null,
        item,
        context,
        [200],
        { freshRole: true, roleOverride: "viewer" },
      );
      const restored = readback.json?.userPreference?.workspaceLayout;
      assert(restored?.gridSize === 2 && restored?.density === "compact" && restored?.dockSide === "right",
        `${item.caseId} saved layout preference is missing from authoritative readback`);
    }

    context.catalogBindings = bindings;
    context.transientStateSeeded = true;
    context.transientSeedReadback = {
      fixturePlan: [...fixturePlan],
      sourceId: bindings.sourceId,
      viewId: bindings.viewId,
      eventId: bindings.eventId || "",
      sessionId: bindings.sessionId || "",
      status: "PASS",
    };
  }

  async function prepareAuthFixture(item, context) {
    const formInput = (item.workflow.inputs || []).find(input => input.kind === "form-values");
    if (!formInput) return;
    const values = formInput.actualValue || {};
    if (["UI-002", "AUTH-005", "AUTH-006", "AUTH-007"].includes(item.caseId)) {
      restoreStateFiles(context.snapshots);
      const usersFile = descriptor.auth?.usersFile;
      assert(usersFile, `${item.caseId} auth users file missing from runtime descriptor`);
      if (item.caseId === "AUTH-007") {
        const emptyPassword = await postForm(`${httpBase}/login`, {
          username: descriptor.auth?.usernames?.admin || "admin",
          password: "",
        });
        assert(emptyPassword.status === 401,
          `${item.caseId} hashed-admin empty-password boundary expected HTTP 401, got ${emptyPassword.status}`);
        context.preFormReadback = {
          hashedAdminEmptyPasswordStatus: emptyPassword.status,
          hashlessAdminUsername: "admin",
          hashlessMutationPending: true,
        };
      } else {
        fs.rmSync(usersFile, { force: true });
        fs.rmSync(`${usersFile}.tmp`, { force: true });
        context.snapshots.push(...snapshotStateFiles([usersFile + ".setup-code"]));
        const setupPage = await fetch(httpBase + "/setup", {redirect: "manual"});
        assert(setupPage.status === 200, "fresh local setup form unavailable");
        await setupPage.arrayBuffer();
        context.localSetupCodeFile = usersFile + ".setup-code";
        if (item.caseId === "UI-002") {
          const before = sha256FileOrMissing(usersFile);
          const weak = await postForm(`${httpBase}/setup`, {
            setupCode: fs.readFileSync(context.localSetupCodeFile, "utf8"),
            username: "admin",
            password: "weak",
            confirm: "weak",
          });
          assert(weak.status === 400 && sha256FileOrMissing(usersFile) === before && !fs.existsSync(usersFile),
            `${item.caseId} weak setup was not rejected without a store write`);
          context.preFormReadback = { weakPasswordStatus: weak.status, weakPasswordNoWrite: true };
        } else if (item.caseId === "AUTH-005") {
          const missingWhoami = await requestJson(`${httpBase}/auth/whoami`);
          const missingLogin = await requestStatus(`${httpBase}/login`);
          assert(missingWhoami.status === 200 && missingWhoami.json?.setupRequired === true &&
            missingLogin.status === 302 && missingLogin.location === "/setup",
          `${item.caseId} missing-store bootstrap gate mismatch`);
          writePrivateJson(usersFile, {
            users: [{ username: "admin", displayName: "Hashless Admin", role: "admin", scopes: ["*"], passwordHash: "", enabled: true }],
            invites: [], accessRequests: [],
          });
          const hashlessWhoami = await requestJson(`${httpBase}/auth/whoami`);
          const hashlessLogin = await postForm(`${httpBase}/login`, { username: "admin", password: "unusable" });
          assert(hashlessWhoami.status === 200 && hashlessWhoami.json?.setupRequired === true &&
            hashlessLogin.status === 403,
          `${item.caseId} hashless-admin bootstrap gate mismatch`);
          fs.rmSync(usersFile, { force: true });
          fs.rmSync(`${usersFile}.tmp`, { force: true });
          context.preFormReadback = {
            missingStoreSetupRequired: true,
            missingLoginStatus: missingLogin.status,
            hashlessStoreSetupRequired: true,
            hashlessLoginStatus: hashlessLogin.status,
          };
        }
      }
      return;
    }
    if (["UI-003", "AUTH-004"].includes(item.caseId)) {
      const passwordRef = Object.values(values).find(value => value?.secretRef)?.secretRef;
      const password = resolveSecretRef(passwordRef, { item, field: "password", caseContext: context });
      await createAuthUser(values.username, "viewer", password, descriptor.auth?.defaultViewId || "9001");
      return;
    }
    if (["UI-007", "AUTH-034"].includes(item.caseId)) {
      const tokenRef = values.token?.secretRef;
      const username = `${item.caseId.toLowerCase()}-invite`;
      const viewId = descriptor.auth?.defaultViewId || "9001";
      const invite = normalizeInviteSeedResponse(await createInvite(username, viewId), { username, viewId });
      assert(invite.token, `${item.caseId} invite API did not return a runtime token`);
      runtimeSecrets.set(tokenRef, invite.token);
      const password = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      const beforeLogin = await postForm(`${httpBase}/login`, { username, password });
      const beforeClient = await requestStatus(`${httpBase}/client/api/views`);
      assert(beforeLogin.status === 401 && beforeClient.status === 401,
        `${item.caseId} invite setup opened login/client access before completion`);
      context.preFormReadback = {
        beforeSetupLoginStatus: beforeLogin.status,
        beforeSetupClientStatus: beforeClient.status,
      };
      return;
    }
    if (item.caseId === "AUTH-035") {
      const viewId = descriptor.auth?.defaultViewId || "9001";
      const consumedUsername = "auth-035-consumed";
      const consumed = normalizeInviteSeedResponse(await createInvite(consumedUsername, viewId), {
        username: consumedUsername,
        viewId,
      });
      const consumedPassword = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      const consumedOnce = await postForm(`${httpBase}/invite/setup`, {
        token: consumed.token,
        password: consumedPassword,
        confirm: consumedPassword,
      });
      assert(consumedOnce.status === 302, `${item.caseId} consumed invite seed setup failed`);
      runtimeSecrets.set(values.token.secretRef, consumed.token);
      context.secretRefs.add(values.token.secretRef);

      const expiredUsername = "auth-035-expired";
      const expired = normalizeInviteSeedResponse(await createInvite(expiredUsername, viewId), {
        username: expiredUsername,
        viewId,
      });
      const expiredRef = `${item.caseId}:expired-invite-token`;
      runtimeSecrets.set(expiredRef, expired.token);
      context.secretRefs.add(expiredRef);
      const state = readUsersState(descriptor.auth?.usersFile || "");
      const store = JSON.parse(state.raw);
      const expiredRecord = store.invites.find(invite => invite.inviteId === expired.inviteId);
      assert(expiredRecord, `${item.caseId} expired invite seed record missing`);
      expiredRecord.expiresAt = "2000-01-01T00:00:00Z";
      writePrivateJson(descriptor.auth.usersFile, store);
      context.preFormReadback = {
        consumedInviteId: consumed.inviteId,
        expiredInviteId: expired.inviteId,
        consumedOnceStatus: consumedOnce.status,
      };
    }
  }

  async function prepareDeferredFormFixture(item, context) {
    if (item.caseId !== "AUTH-007") return { prepared: false };
    assert(context?.preFormReadback?.hashlessMutationPending === true,
      `${item.caseId} deferred hashless-admin fixture was not staged`);
    const usersFile = descriptor.auth?.usersFile;
    assert(usersFile, `${item.caseId} auth users file missing from runtime descriptor`);
    writePrivateJson(usersFile, {
      users: [{
        username: "admin",
        displayName: "Hashless Fixture",
        role: "admin",
        scopes: ["*"],
        passwordHash: "",
        enabled: true,
      }],
      invites: [],
      accessRequests: [],
    });
    const whoami = await requestJson(`${httpBase}/auth/whoami`);
    assert(whoami.status === 200 && whoami.json?.setupRequired === true,
      `${item.caseId} deferred hashless-admin bootstrap state is missing`);
    context.preFormReadback.hashlessUsersSha256 = sha256FileOrMissing(usersFile);
    context.preFormReadback.hashlessMutationPending = false;
    context.preFormReadback.hashlessMutationPrepared = true;
    return {
      prepared: true,
      source: "post-navigation-pre-submit-auth-store-fixture",
      setupRequired: true,
    };
  }

  async function preparePersistedFixture(item, context) {
    if (ruleRelationshipFixtureCaseIds.has(item.caseId)) return;
    if ((item.workflow.inputs || []).some(input => input.kind === "endpoint-action-fixture")) return;
    const setup = (item.workflow.setup || []).find(value =>
      value.kind === "seed-reviewed-state" && value.persistedMutation === true);
    if (!setup || item.workflow.workflowClass === "form-submit") return;
    const endpoint = item.workflow.productAction?.endpoint;
    if (!endpoint) return;
    const fixtureInput = (item.workflow.inputs || []).find(input => input.kind === "reversible-fixture-record");
    const operation = fixtureInput?.actualValue?.operation || "write";
    if (operation === "create" && ["/ops/api/sources", "/ops/api/views"].includes(endpoint.path)) {
      // 원래 사례 키를 보존하고, 화면에 배정될 실제 ID로 사전 상태·요청·복구를 결속한다.
      const sources = await requestEndpoint("GET", "/ops/api/sources", null, item, context, [200], { roleOverride:"operator" });
      const views = await requestEndpoint("GET", "/ops/api/views", null, item, context, [200], { roleOverride:"operator" });
      context.reviewedFixtureId = context.fixtureId;
      context.fixtureId = nextRegistryChannelId(sources.json, views.json);
    }
    const expanded = expandFixturePath(endpoint.path, context.fixtureId);
    context.beforeRecordEndpoint = expanded;
    context.mutationBaselineRecord = await readEndpointRecord(expanded, item, context);
    if (item.caseId === "RULE-006" || ruleControls[item.caseId]?.kind === "reference-warning") {
      assert(context.mutationBaselineRecord === null,`${item.caseId} owned delete fixture collides with product state`);
    }
    if (!context.cleanupOriginalRecordCaptured) {
      context.cleanupOriginalRecord = context.mutationBaselineRecord;
      context.cleanupOriginalRecordCaptured = true;
    }
    if (operation === "create") {
      assert(context.mutationBaselineRecord === null,
        `${item.caseId} reviewed create fixture collides with existing product state`);
      context.mutationBaselineRecord = null;
      return;
    }
    if (item.caseId === "AUTH-037" || item.caseId === "AUTH-038") {
      seedExactAccessRequestFixture(descriptor.auth?.usersFile, {
        requestId: context.fixtureId,
        username: context.fixtureId,
        displayName: `REVIEW4 ${item.caseId} fixture`,
        contact: `${context.fixtureId}@invalid.example`,
        reason: "v390 exact runtime fixture",
        viewId: descriptor.auth?.defaultViewId || "9001",
      });
      context.mutationBaselineRecord = await readEndpointRecord(expanded, item, context);
      return;
    }
    if (item.caseId === "AUTH-019" && context.mutationBaselineRecord === null) {
      const password = resolveSecretRef(`${item.caseId}:fixture-password`, {
        item,
        field: "password",
        caseContext: context,
      });
      await createAuthUser(
        context.fixtureId,
        "viewer",
        password,
        descriptor.auth?.defaultViewId || "9001",
      );
      context.mutationBaselineRecord = await readEndpointRecord(expanded, item, context);
      assert(context.mutationBaselineRecord !== null, `${item.caseId} auth user fixture seed readback missing`);
      return;
    }
    if (context.mutationBaselineRecord === null && ["PUT", "DELETE"].includes(endpoint.method)) {
      if (resolveAuthoritativeReadback(expanded, context.fixtureId).mode === "source-view-pair") {
        await seedSourceViewPair(item, context, fixtureInput?.actualValue || {});
      } else {
        const payload = fixturePayload(item, context.fixtureId, fixtureInput?.actualValue || {});
        await requestEndpoint("PUT", expanded, payload, item, context, [200, 201]);
        // 원래 없던 삭제 대상만 소유한다. 후속 참조 준비나 첫 재조회 실패에도 반환한다.
        if (item.caseId === "RULE-006" || ruleControls[item.caseId]?.kind === "reference-warning") context.ownedReferenceTarget = expanded;
      }
      context.mutationBaselineRecord = await readEndpointRecord(expanded, item, context);
      assert(context.mutationBaselineRecord !== null, `${item.caseId} authoritative fixture seed readback missing`);
      if (item.caseId === "RULE-006") {
        const id=context.fixtureId;
        const request=(method,url,body,role,status)=>requestEndpoint(method,url,body,item,context,[status],
          {roleOverride:role,freshRole:true});
        const own=endpoint=>context.transientApiCleanup.push({endpoint});
        context.attachedView=await prepareRuleView(id,request,own);
        scopeRuntimeViewerToView(id);
      }
      if (ruleControls[item.caseId]?.kind === "reference-warning") {
        assert(context.mutationBaselineRecord.id===context.fixtureId,`${item.caseId} seeded deletion fixture differs`);
      }
    }
  }

  async function captureEventReviewCleanupOriginal(item, context) {
    const endpoint = item.workflow?.productAction?.endpoint;
    if (item.workflow?.workflowClass !== "persisted-mutation" ||
        !endpoint?.path?.startsWith("/ops/api/events/reviews/")) return;
    assert(!context.cleanupOriginalRecordCaptured,
      `${item.caseId} cleanup original record was captured more than once`);
    const expanded = expandFixturePath(endpoint.path, context.fixtureId);
    const readback = resolveAuthoritativeReadback(expanded, context.fixtureId);
    assert(readback.mode === "event-review-joined-record",
      `${item.caseId} event-review cleanup original readback mode drift`);
    const response = await requestEndpoint(
      "GET",
      readback.endpoint,
      null,
      item,
      context,
      [200],
      { freshRole: true, roleOverride: readback.role },
    );
    const records = Array.isArray(response.json?.records) ? response.json.records : null;
    assert(records !== null,
      `${item.caseId} cleanup original review collection records are missing`);
    context.cleanupOriginalRecord = records.length === 0
      ? (validateEventReviewCollectionAbsence({
          caseId: item.caseId,
          eventId: context.fixtureId,
          phase: "before-seed",
          status: response.status,
          envelope: response.json,
        }), null)
      : selectEventReviewJoinedReview(response.json, context.fixtureId);
    context.cleanupOriginalRecordCaptured = true;
    context.beforeRecordEndpoint = expanded;
  }

  async function prepareEndpointActionFixture(item, context) {
    const input = (item.workflow.inputs || []).find(value => value.kind === "endpoint-action-fixture");
    if (!input) return;
    const value = input.actualValue || {};
    const setup = value.setup || {};
    const sourceListBefore = await requestEndpoint("GET", "/ops/api/sources", null, item, context, [200], {
      roleOverride: "operator",
    });
    const viewListBefore = await requestEndpoint("GET", "/ops/api/views", null, item, context, [200], {
      roleOverride: "operator",
    });
    context.endpointActionFixture = {
      sourceRegistryBefore: stableJson(sourceListBefore.json),
      viewRegistryBefore: stableJson(viewListBefore.json),
      setupKind: setup.kind,
      responseReadbackKind: value.readback?.kind || "",
      existingSessionCookie: "",
      loginPasswordRef: "",
    };
    if (item.caseId === "AUTH-020") {
      const passwordRef = `${item.caseId}:endpoint-user-password`;
      const password = generatedPassword();
      runtimeSecrets.set(passwordRef, password);
      context.secretRefs.add(passwordRef);
      await createAuthUser(
        context.fixtureId,
        "viewer",
        password,
        descriptor.auth?.defaultViewId || "9001",
      );
      const login = await postForm(`${httpBase}/login`, { username: context.fixtureId, password });
      assert(login.status === 302, `${item.caseId} active endpoint user login seed failed: ${login.status}`);
      const cookie = cookieFromResponse(login);
      const principal = await requestJson(`${httpBase}/auth/whoami`, { cookie });
      assert(principal.status === 200 && principal.json?.authenticated === true &&
        principal.json?.username === context.fixtureId,
      `${item.caseId} active endpoint user session seed readback failed`);
      context.endpointActionFixture.existingSessionCookie = cookie;
      context.endpointActionFixture.loginPasswordRef = passwordRef;
      context.beforeRecordEndpoint = `/ops/api/users/${encodeURIComponent(context.fixtureId)}/disable`;
      context.mutationBaselineRecord = await readEndpointRecord(context.beforeRecordEndpoint, item, context);
      context.cleanupOriginalRecord = null;
      context.cleanupOriginalRecordCaptured = true;
      assert(context.mutationBaselineRecord?.enabled === true,
        `${item.caseId} acceptance-owned active user seed is missing`);
      return;
    }
    if (item.caseId === "SRC-008") {
      const collision = (sourceListBefore.json?.sources || []).some(source =>
        String(source?.sourceId || "") === context.fixtureId);
      assert(!collision, `${item.caseId} acceptance-owned source fixture collides with existing state`);
      context.beforeRecordEndpoint = `/ops/api/sources/${encodeURIComponent(context.fixtureId)}`;
      context.mutationBaselineRecord = null;
      context.cleanupOriginalRecord = null;
      context.cleanupOriginalRecordCaptured = true;
      return;
    }
    if (["SRC-010", "SRC-019"].includes(item.caseId)) {
      assert(setup.kind === "source-view-pair" && setup.source?.sourceId === context.fixtureId &&
        setup.publishedView?.viewId === context.fixtureId &&
        setup.publishedView?.sourceId === context.fixtureId,
      `${item.caseId} source/view endpoint fixture setup binding mismatch`);
      const sourceCollision = (sourceListBefore.json?.sources || []).some(source =>
        String(source?.sourceId || "") === context.fixtureId);
      const viewCollision = (viewListBefore.json?.views || []).some(view =>
        String(view?.viewId || "") === context.fixtureId);
      assert(!sourceCollision && !viewCollision,
        `${item.caseId} acceptance-owned source/view fixture collides with existing state`);
      await requestEndpoint(
        "PUT", `/ops/api/sources/${encodeURIComponent(context.fixtureId)}`,
        setup.source, item, context, [200, 201], { roleOverride: "operator" },
      );
      await requestEndpoint(
        "PUT", `/ops/api/views/${encodeURIComponent(context.fixtureId)}`,
        setup.publishedView, item, context, [200, 201], { roleOverride: "operator" },
      );
      context.beforeRecordEndpoint = item.caseId === "SRC-010"
        ? `/ops/api/sources/${encodeURIComponent(context.fixtureId)}`
        : `/ops/api/views/${encodeURIComponent(context.fixtureId)}`;
      context.mutationBaselineRecord = await readEndpointRecord(context.beforeRecordEndpoint, item, context);
      context.cleanupOriginalRecord = null;
      context.cleanupOriginalRecordCaptured = true;
      assert(context.mutationBaselineRecord?.source?.enabled === true && context.mutationBaselineRecord?.publishedView?.enabled === true,
        `${item.caseId} acceptance-owned source/view seed readback failed`);
      return;
    }
    assert(item.caseId === "SRC-031" && setup.kind === "registry-equal-before",
      `${item.caseId} unsupported endpoint-owned fixture setup`);
  }

  function endpointActionRequest(item, context, input) {
    assert(context.endpointActionFixture && input?.kind === "endpoint-action-fixture",
      `${item.caseId} endpoint-owned runtime fixture is unavailable`);
    const value = input.actualValue || {};
    const endpoint = item.workflow.productAction?.endpoint;
    const path = expandFixturePath(String(value.path || ""), context.fixtureId);
    assert(endpoint?.method === value.method && endpoint.path === value.path,
      `${item.caseId} endpoint-owned manifest product action/input drift`);
    assert(path === expandFixturePath(endpoint.path, context.fixtureId),
      `${item.caseId} endpoint-owned runtime path drift`);
    return {
      method: value.method,
      path,
      body: value.body ?? null,
      allowedStatuses: [...endpoint.allowedStatuses],
    };
  }

  async function verifyEndpointActionReadback(item, context, {
    action,
    endpointResponse,
    networkResponses,
  } = {}) {
    const request = endpointActionRequest(
      item,
      context,
      (item.workflow.inputs || []).find(value => value.kind === "endpoint-action-fixture"),
    );
    assert(action?.kind === "execute-endpoint-action" && endpointResponse &&
      request.allowedStatuses.includes(endpointResponse.status),
    `${item.caseId} endpoint-owned response is not bound to the completed browser action`);
    const responses = (networkResponses || []).filter(entry => {
      if (entry.phase !== "response" || entry.method !== request.method ||
          entry.correlationId !== action.semanticCompletion.correlationId) return false;
      try { return new URL(entry.url).pathname === request.path; } catch { return false; }
    });
    assert(responses.length === 1 && responses[0].status === endpointResponse.status &&
      responses[0].safeResponseProjectionSource === "playwright-response-json" &&
      endpointResponse.projectionSource === "playwright-response-json",
      `${item.caseId} endpoint-owned network response readback mismatch`);
    const safeResponse = responses[0].safeResponseBody;
    assert(safeResponse && stableJson(safeResponse) === stableJson(endpointResponse.safeBody),
      `${item.caseId} endpoint-owned safe response projection drift`);
    const common = {
      schema: "media-server.v390-ui-endpoint-action-readback.v1",
      fixtureId: context.fixtureId,
      method: request.method,
      path: request.path,
      status: endpointResponse.status,
      correlationId: action.semanticCompletion.correlationId,
      actualBrowserRequestObserved: true,
      responseSynthesized: false,
      requestId: responses[0].requestId,
      safeResponse: structuredClone(safeResponse),
      authoritative: true,
    };
    if (item.caseId === "AUTH-020") {
      const state = readUsersState(descriptor.auth?.usersFile || "");
      const stored = state.users.find(user => user.username === context.fixtureId);
      const listedResponse = await requestEndpoint("GET", "/ops/api/users", null, item, context, [200], {
        freshRole: true, roleOverride: "admin",
      });
      const listed = (listedResponse.json?.users || []).find(user => user.username === context.fixtureId);
      const existingSession = await requestJson(`${httpBase}/auth/whoami`, {
        cookie: context.endpointActionFixture.existingSessionCookie,
      });
      const password = runtimeSecrets.get(context.endpointActionFixture.loginPasswordRef) || "";
      const newLogin = await postForm(`${httpBase}/login`, { username: context.fixtureId, password });
      assert(safeResponse.status === "disabled" &&
        safeResponse.user?.username === context.fixtureId && safeResponse.user?.enabled === false &&
        stored?.enabled === false && listed?.enabled === false &&
        existingSession.status === 401 && newLogin.status === 401,
      `${item.caseId} disabled user response/store/list/session/login readback failed`);
      return { ...common, readbackKind: "disabled-user-store-list-session-login", enabled: false,
        existingSessionStatus: existingSession.status, newLoginStatus: newLogin.status };
    }
    const sources = await requestEndpoint("GET", "/ops/api/sources", null, item, context, [200], {
      freshRole: true, roleOverride: "operator",
    });
    const views = await requestEndpoint("GET", "/ops/api/views", null, item, context, [200], {
      freshRole: true, roleOverride: "operator",
    });
    const source = (sources.json?.sources || []).find(value => String(value?.sourceId || "") === context.fixtureId);
    const view = (views.json?.views || []).find(value => String(value?.viewId || "") === context.fixtureId);
    if (item.caseId === "SRC-008") {
      assert(safeResponse.ok === true && safeResponse.source?.sourceId === context.fixtureId &&
        safeResponse.source?.enabled === true &&
        source?.enabled === true && source?.displayName === `REVIEW4 ${item.caseId} source`,
      `${item.caseId} created source response/registry readback failed`);
      return { ...common, readbackKind: "created-source-registry", sourcePresent: true, enabled: true };
    }
    if (item.caseId === "SRC-010") {
      const client = await requestFixtureScopedViewerReadback(
        "GET", `/client/api/views/${encodeURIComponent(context.fixtureId)}`,
        item, context, [404],
      );
      assert(safeResponse.status === "disabled" && safeResponse.source?.sourceId === context.fixtureId &&
        safeResponse.source?.enabled === false &&
        source?.enabled === false && view?.enabled === true && client.status === 404,
      `${item.caseId} disabled source response/registry/client boundary readback failed`);
      return { ...common, readbackKind: "disabled-source-and-client-boundary", sourceEnabled: false,
        viewEnabled: true, clientStatus: client.status,session:client.session };
    }
    if (item.caseId === "SRC-019") {
      const client = await requestFixtureScopedViewerReadback(
        "GET", `/client/api/views/${encodeURIComponent(context.fixtureId)}`,
        item, context, [404],
      );
      assert(safeResponse.status === "disabled" && safeResponse.view?.viewId === context.fixtureId &&
        safeResponse.view?.enabled === false &&
        source?.enabled === true && view?.enabled === false && client.status === 404,
      `${item.caseId} disabled view response/registry/client boundary readback failed`);
      return { ...common, readbackKind: "disabled-view-and-client-boundary", sourceEnabled: true,
        viewEnabled: false, clientStatus: client.status,session:client.session };
    }
    assert(item.caseId === "SRC-031" && safeResponse.ok === true &&
      safeResponse.credentialGate?.schema === "media-server.onvif-credential-binding-gate.v1" &&
      safeResponse.credentialGate?.requiredScope === "source:write" &&
      safeResponse.credentialGate?.urlCredentialsRejected === true &&
      safeResponse.credentialGate?.secretMaterialStored === false &&
      safeResponse.sourceDraft?.sourceId && safeResponse.sourceDraft?.enabled === true &&
      safeResponse.publishedViewDraft?.viewId &&
      safeResponse.publishedViewDraft?.sourceId === safeResponse.sourceDraft.sourceId &&
      safeResponse.publishedViewDraft?.enabled === true &&
      stableJson(sources.json) === context.endpointActionFixture.sourceRegistryBefore &&
      stableJson(views.json) === context.endpointActionFixture.viewRegistryBefore,
    `${item.caseId} ONVIF draft response/registry equal-before readback failed`);
    const injected=structuredClone(request.body);
    const selected=injected.profiles.find(p=>p.selected);
    assert(selected.streamUri.startsWith("rtsp://"),"missing owned ONVIF stream");
    selected.streamUri=selected.streamUri.replace("rtsp://","rtsp://fixture@");
    const denied=await requestEndpoint("POST",request.path,injected,item,context,[400]);
    assert(denied.json?.error?.includes("streamUri must not include credentials"),"wrong credential rejection");
    const forbidden=await requestEndpoint("POST",request.path,request.body,item,context,[403],{freshRole:true,roleOverride:"viewer"});
    for(const [name,baseline] of [["sources",sources],["views",views]]){
      const fresh=await requestEndpoint("GET","/ops/api/"+name,null,item,context,[200]);
      assert(stableJson(fresh.json)===stableJson(baseline.json),"rejected draft changed registry");
    }
    return { ...common, readbackKind: "onvif-draft-no-registry-mutation",
      credentialRejected:denied.status,viewerDenied:forbidden.status,
      sourceRegistryEqualBefore: true, viewRegistryEqualBefore: true };
  }

  async function seedSourceViewPair(item, context, value) {
    // 수정 전 이름을 목표와 구분해 양쪽 PUT과 실제 변경을 관측한다.
    const pair = buildOnvifPairPayload(item, context.fixtureId, { ...value, displayName: "Before " + item.caseId });
    const onvif = ["UI-109", "SRC-066"].includes(item.caseId);
    if (onvif) {
      await requestEndpoint(
        "PUT",
        `/ops/api/onvif/channels/${encodeURIComponent(context.fixtureId)}`,
        pair,
        item,
        context,
        [200, 201],
      );
      return;
    }
    await requestEndpoint(
      "PUT",
      `/ops/api/sources/${encodeURIComponent(context.fixtureId)}`,
      pair.source,
      item,
      context,
      [200, 201],
    );
    await requestEndpoint(
      "PUT",
      `/ops/api/views/${encodeURIComponent(context.fixtureId)}`,
      pair.publishedView,
      item,
      context,
      [200, 201],
    );
  }

  async function executeEndpointCleanup(item, cleanup, context) {
    const spec = cleanup.inverseAction.endpoint;
    const endpoint = expandFixturePath(spec.path, context.fixtureId);
    const payload = cleanup.kind === "restore-fixture-state"
      ? (context.cleanupOriginalRecord || fixturePayload(item, context.fixtureId, {}))
      : null;
    const response = await requestEndpoint(spec.method, endpoint, payload, item, context, spec.allowedStatuses);
    return { status: "PASS", source: "product-inverse-endpoint", method: spec.method, endpoint, httpStatus: response.status };
  }

  async function restoreProductMutationState(item, context) {
    const endpointSpec = item.workflow.productAction?.endpoint;
    assert(endpointSpec?.path?.includes("{fixtureId}"),
      `${item.caseId} product-memory restore requires a fixture-bound endpoint`);
    const endpoint = expandFixturePath(endpointSpec.path, context.fixtureId);
    assert(context.cleanupOriginalRecordCaptured,
      `${item.caseId} cleanup original record was not captured`);
    if (context.cleanupOriginalRecord === null) {
      if (ruleControls[item.caseId]?.kind === "reference-warning") {
        assert(context.ownedReferenceTarget===endpoint,"unowned reference target");
      }
      await requestEndpoint("DELETE", endpoint, null, item, context, [200, 204, 404], { freshRole: true });
      if (context.ownedReferenceTarget) {
        assert(await readEndpointRecord(endpoint,item,context,{freshRole:true})===null,"reference fixture was not returned");
        context.ownedReferenceTarget = null;
      }
      return;
    }
    await requestEndpoint("PUT", endpoint, context.cleanupOriginalRecord, item, context, [200, 201], { freshRole: true });
  }

  async function restoreSourceViewState(item, context) {
    const sourceEndpoint = `/ops/api/sources/${encodeURIComponent(context.fixtureId)}`;
    const viewEndpoint = `/ops/api/views/${encodeURIComponent(context.fixtureId)}`;
    assert(context.cleanupOriginalRecordCaptured,
      `${item.caseId} cleanup original source/view record was not captured`);
    if (context.cleanupOriginalRecord === null) {
      if (context.reviewedFixtureId) {
        const saved = await freshAuthoritativeReadback(context.beforeRecordEndpoint, item, context);
        const input = item.workflow.inputs.find(value => value.kind === "reversible-fixture-record").actualValue;
        requireChannelCleanupOwner(saved, item.caseId, context.fixtureId, input, context.ownedChannelCreates);
        context.channelCleanupVerified = true;
        if (saved?.publishedView) await requestEndpoint("DELETE", viewEndpoint, null, item, context, [200], { freshRole: true, roleOverride: "operator" });
        if (saved?.source) await requestEndpoint("DELETE", sourceEndpoint, null, item, context, [200], { freshRole: true, roleOverride: "operator" });
        return;
      }
      await requestEndpoint("DELETE", viewEndpoint, null, item, context, [200, 404], { freshRole: true, roleOverride: "operator" });
      await requestEndpoint("DELETE", sourceEndpoint, null, item, context, [200, 404], { freshRole: true, roleOverride: "operator" });
      return;
    }
    const pair = context.cleanupOriginalRecord;
    assert(pair?.source && pair?.publishedView,
      `${item.caseId} original source/view pair is incomplete`);
    if (["UI-109", "SRC-066"].includes(item.caseId)) {
      await requestEndpoint(
        "PUT",
        `/ops/api/onvif/channels/${encodeURIComponent(context.fixtureId)}`,
        pair,
        item,
        context,
        [200, 201],
        { freshRole: true, roleOverride: "operator" },
      );
      return;
    }
    await requestEndpoint("PUT", sourceEndpoint, pair.source, item, context, [200, 201], { freshRole: true, roleOverride: "operator" });
    await requestEndpoint("PUT", viewEndpoint, pair.publishedView, item, context, [200, 201], { freshRole: true, roleOverride: "operator" });
  }

  async function readEndpointRecord(endpoint, item, context, {
    freshRole = false,
    eventReviewMode = "strict-mutation",
  } = {}) {
    const readback = resolveAuthoritativeReadback(endpoint, context.fixtureId);
    if (readback.mode === "source-view-pair") {
      const sourceResponse = await requestEndpoint(
        "GET", readback.endpoint, null, item, context, [200], { freshRole, roleOverride: readback.role },
      );
      const viewResponse = await requestEndpoint(
        "GET", readback.secondaryEndpoint, null, item, context, [200], { freshRole, roleOverride: readback.role },
      );
      return selectChannelPair(sourceResponse.json, viewResponse.json, readback.fixtureId);
    }
    const direct = await requestEndpoint(
      "GET",
      readback.endpoint,
      null,
      item,
      context,
      [200, 404],
      { freshRole, roleOverride: readback.role },
    );
    if (direct.status === 404) return null;
    const payload = direct.json;
    if (readback.mode === "whole-response") return payload;
    if (readback.mode === "event-review-joined-record") {
      if (eventReviewMode === "cleanup-original") {
        assert(context.cleanupOriginalRecordCaptured,
          `${item.caseId} cleanup original event-review state was not captured`);
        return selectEventReviewJoinedCleanupRecord(payload, readback.fixtureId, {
          originalRecord: context.cleanupOriginalRecord,
        });
      }
      assert(eventReviewMode === "strict-mutation",
        `${item.caseId} unsupported event-review readback mode: ${eventReviewMode}`);
      return selectEventReviewJoinedReview(payload, readback.fixtureId);
    }
    return unwrapRecord(payload, readback.fixtureId, readback.matchFields);
  }

  async function freshAuthoritativeReadback(endpoint, item, context, options = {}) {
    return readEndpointRecord(endpoint, item, context, { ...options, freshRole: true });
  }

  function reviewBytes(name) {
    const files=descriptor.stateFiles.filter(file=>path.basename(file)===".media_server."+name+".jsonl");
    assert(files.length===1,"review store ownership");
    return fs.existsSync(files[0]) ? fs.readFileSync(files[0]) : Buffer.alloc(0);
  }

  function reviewLines(name) {
    return reviewBytes(name).toString("utf8").split("\n").filter(Boolean).map(JSON.parse);
  }

  // 제출한 요청 하나의 실제 응답, 새 역할 세션의 조회, 파일과 신규 감사 행을 함께 판독한다.
  async function reviewMutation(item,context,runtime,endpoint,observed,before) {
    const id=context.fixtureId, role=item.accountRole, actor=descriptor.auth.usernames[role];
    const single=(rows,label)=>{
      assert(rows.length===1,item.caseId+" ambiguous "+label);
      return rows[0];
    };
    const correlationId=runtime.action.semanticCompletion.correlationId;
    const writes=runtime.networkResponses.filter(r=>r.method==="PUT" &&
      new URL(r.url).pathname===endpoint);
    const start=single(writes.filter(r=>r.phase==="request-start"),"request");
    const end=single(writes.filter(r=>r.phase==="response"),"response");
    assert(start.requestId && start.requestId===end.requestId && start.caseRequestIdentity &&
      start.caseRequestIdentity===end.caseRequestIdentity && end.responseRequestObjectObserved &&
      start.correlationId===correlationId && end.correlationId===correlationId &&
      start.actionInvocationId && start.actionInvocationId===end.actionInvocationId &&
      end.reviewPut?.role===role && end.reviewPut.updatedAtMs===observed.updatedAtMs &&
      observed.eventId===id && observed.role===role && observed.actor===actor,
      "review request, generation or actor differs");
    const read=async route=>(await requestEndpoint("GET",route,null,item,context,[200],{freshRole:true})).json;
    const inbox=await read(endpoint);
    const stored=selectEventReviewJoinedReview(inbox,id);
    const disk=appendedReview(context.reviewPrefix,reviewBytes("event_reviews"),id);
    const same=(a,b)=>stableJson(a)===stableJson(b);
    assert(same(observed,stored) && same(disk,stored) && stored.present && stored.incidentWorkflow.status===stored.incidentStatus,
      "review join or disk owner differs");
    const auditAction=({"EVT-037":"incident-action-update","EVT-068":"operator-resolution-flow-update",
      "EVT-061":"operator-feature-correction-update"})[item.caseId] || "event-review-update";
    const target=auditAction==="incident-action-update"?stored.incidentId:"event:"+id;
    const audit=await read("/ops/api/audit?eventId="+encodeURIComponent(id));
    const entry=single(audit.entries.filter(e=>e.action===auditAction && e.target===target &&
      e.after?.eventId===id && !context.auditBaseline.has(e.id)),"new audit");
    assert(entry.id && entry.role===role && entry.actor===actor && same(entry.after,stored) &&
      same(entry.before,before?.present?before:null) &&
      same(entry,single(reviewLines("ops_audit").filter(e=>e.id===entry.id),"audit file")),
      "review audit mismatch");
    const chain={caseId:item.caseId,eventId:id,role,method:start.method,path:endpoint,correlationId,
      requestId:start.requestId,caseRequestIdentity:start.caseRequestIdentity,actionInvocationId:start.actionInvocationId,status:end.status,expected:reviewFields(item.workflow.inputs.find(
        i=>i.kind==="reversible-fixture-record").actualValue),
      beforeStatus:before?.incidentStatus,selected:context.selectedReviewFields,submitted:context.submittedReviewFields,
      request:start.requestBody?.reviewFields,response:end.reviewPut.fields,storage:reviewFields(stored),
      file:reviewFields(disk),audit:reviewFields(entry.after),auditAction,auditIdSha256:sha256Text(entry.id),
      eventBefore:context.eventBaseline,eventAfter:sha256FileOrMissing(descriptor.eventStoragePath)};
    if (item.caseId==="EVT-068") {
      const flow=single(inbox.unifiedResolutionWorkspace.resolutionQueue.filter(r=>r.eventId===id),"flow").operatorResolutionFlow;
      assert(before.resolutionStatus==="open" && before.resolutionReason==="unreviewed" &&
        domSnapshotDigest(flow)===end.reviewPut.flowSha256 && flow.assignmentTarget==="review4-operator" &&
        flow.operatorNotePresent && typeof flow.resolutionNotePresent==="boolean" &&
        flow.resolutionReason==="operator-confirmed" && flow.resolutionTransition==="close" &&
        same(flow.auditActions,["event-review-update","incident-action-update","resolution-state-update","operator-resolution-flow-update"]),
        "resolution projection differs");
      const grid='article[data-v320-resolution-detail="'+id+'"] #v320OperatorResolutionFlowGrid[data-v320-operator-resolution-flow="media-server.ops.v320-operator-resolution-flow.v1"]';
      for (const text of [flow.assignmentTarget,"close locked","reopen available","resolved","operator-confirmed",
        "operatorNotePresent true","resolutionNotePresent "+flow.resolutionNotePresent,...flow.auditActions]) {
        await runtime.browser.waitForText(grid,text);
      }
      Object.assign(chain,{resolution:flow.resolutionStatus,close:flow.closeActionAvailable,reopen:flow.reopenActionAvailable});
    }
    assert(validReviewChain(item.caseId,chain),"review input, request or persisted fields differ");
    return chain;
  }

  async function observeMutationDependency(item, context, selectedId, type) {
    if (type === 'va-source') {
      const result = await requestEndpoint("GET", "/ops/api/sources", null, item, context, [200],
        {freshRole:true, roleOverride:"operator"});
      const matches=result.json.sources.filter(source=>source.sourceId===selectedId && source.enabled!==false);
      assert(matches.length===1,'selected VA rule channel is missing or ambiguous');
      const source=mutationSourceWitness(matches[0]);
      assert(source,'selected VA rule channel source locator is unavailable');
      return {sourceId:selectedId,source};
    }
    const viewId=String(descriptor.auth?.defaultViewId||'');
    assert(type==='auth-view' && selectedId===viewId,'selected account view differs from the owned fixture');
    const result=await requestEndpoint("GET","/ops/api/views",null,item,context,[200],
      {freshRole:true,roleOverride:"admin"});
    assert(result.json.views.filter(view=>view.viewId===viewId && view.enabled!==false).length===1,
      'selected account view is missing or ambiguous');
    return {viewId};
  }

  // 브라우저와 분리한 관리자 조회는 보호 대상의 상태만 읽고 주 조작의 역할을 대신하지 않는다.

  async function observeEffects(item,context) {
    if(!pendingEventCases.has(item.caseId))return sampleEffects(item,context);
    const final=!!context.publication;
    try{
      assert(context.caseId===item.caseId && item.accountRole==='operator' && context.primaryRoleStatePath &&
        descriptor.artifactPaths.snapshots===path.join(path.dirname(descriptor.eventStoragePath),'snapshots'),
        'publication requires the prepared operator session');
      context.publication??=stageUnpublishedMedia(item.caseId,descriptor.eventStoragePath);
      const result=await sampleEffects(item,context);
      if(final)result.publication.returned=closePublication(context);
      return result;
    }catch(error){
      try{closePublication(context);}catch(cleanup){throw new AggregateError([error,cleanup],'publication observation and cleanup failed');}
      throw error;
    }
  }

  async function sampleEffects(item,context) {
    const started=String(process.hrtime.bigint());
    const registry=descriptor.registrySeedPayloadPaths;
    const files={};
    for(const [kind,file] of Object.entries({sources:registry.sources,views:registry.views,
      analysis:registry.analysis,events:descriptor.eventStoragePath})){
      files[kind]=fs.existsSync(file)?{length:fs.statSync(file).size,sha256:sha256FileOrMissing(file)}:null;
    }
    const media={};
    for(const [kind,dir] of Object.entries(descriptor.artifactPaths)){
      if(!fs.existsSync(dir)){media[kind]=null;continue;}
      const names=fs.readdirSync(dir).sort();
      media[kind]={entries:names.length,namesSha256:sha256Text(JSON.stringify(names))};
    }
    const result={started,files,media};
    if(context.publication){
      const route='/ops/api/events/reviews',method='GET';
      const r=await requestEndpoint(method,route,null,item,context,[200],
        {roleOverride:item.accountRole,pollState:context.primaryRoleStatePath,signal:AbortSignal.timeout(4000)});
      result.publication=context.publication.observe([item.accountRole,method,route,r.status],r.text);
    }
    if(["protected","draft","intake","supplement","display"].includes(uiWindows.get(item.caseId)) &&
        item.accountRole!=="anonymous"){
      context.observerState??=await freshRoleStorageState("admin",item.caseId+"-effect-observer");
      const read=async route=>(await requestEndpoint("GET",route,null,item,context,[200],
        {roleOverride:"admin",pollState:context.observerState,signal:AbortSignal.timeout(4000)})).json;
      const runtime=await read("/ops/api/runtime/status");
      const post=await read("/lab/analysis/event-post/status");
      const select=(source,names)=>Object.fromEntries(names.map(key=>{
        assert(Number.isSafeInteger(source?.[key]) && source[key]>=0,"missing effect counter "+key);
        return [key,source[key]];
      }));
      result.counters={
        ...select(runtime.sessionManager,["activeSessions","resourceActiveSessions","activeAnalysisTaps"]),
        ...select(runtime.debugCounters,["analysisTapCreatedCount","sharedStreamSubscriberAddedCount","rtspEgressSessionCreatedCount"]),
        ...select(post,["queueSize","enqueuedCount","sentCount","failedCount","droppedCount"]),
      };
    }
    return {...result,ended:String(process.hrtime.bigint())};
  }

  async function verifyMutationReadback(item, context, runtime = {}) {
    assert(item.workflow?.workflowClass === "persisted-mutation",
      `${item.caseId} mutation readback is only valid for persisted workflows`);
    const endpointSpec = item.workflow.productAction?.endpoint;
    assert(endpointSpec?.method && endpointSpec.path,
      `${item.caseId} mutation readback endpoint is unavailable`);
    const endpoint = expandFixturePath(endpointSpec.path, context.fixtureId);
    if (endpointSpec.method === "POST" && endpoint === "/ops/api/alerts/deliveries/dry-run") {
      const action = runtime.action;
      const correlationId = String(action?.semanticCompletion?.correlationId || "");
      const pathMatches = entry => {
        try { return new URL(entry?.url || "").pathname === endpoint; } catch { return false; }
      };
      const requestEntries = (runtime.networkResponses || []).filter(entry =>
        entry?.phase === "request-start" && entry?.method === "POST" &&
        entry?.correlationId === correlationId && pathMatches(entry));
      const responseEntries = (runtime.networkResponses || []).filter(entry =>
        entry?.phase === "response" && entry?.method === "POST" &&
        entry?.correlationId === correlationId && pathMatches(entry));
      assert(correlationId && requestEntries.length === 1 && responseEntries.length === 1,
        `${item.caseId} alert dry-run initiating request/response cardinality mismatch`);
      const requestEntry = requestEntries[0];
      const responseEntry = responseEntries[0];
      assert(responseEntry.status === 200 && responseEntry.responseRequestObjectObserved === true &&
        responseEntry.safeResponseProjectionSource === "playwright-response-json" &&
        responseEntry.safeResponseProjectionKind === "alert-delivery-dry-run" &&
        requestEntry.requestId === responseEntry.requestId &&
        requestEntry.caseRequestIdentity === responseEntry.caseRequestIdentity &&
        requestEntry.caseRequestSequence === responseEntry.caseRequestSequence,
      `${item.caseId} alert dry-run initiating response identity mismatch`);
      const response = responseEntry.safeResponseBody;
      assert(response?.payloadPreview?.deliveryId === context.fixtureId,
        `${item.caseId} alert dry-run response fixture binding mismatch`);
      const deliveries = await requestEndpoint(
        "GET", "/ops/api/alerts/deliveries", null, item, context, [200],
        { freshRole: true, roleOverride: "operator" },
      );
      const eventId = String(response.payloadPreview.eventId || "");
      const audit = await requestEndpoint(
        "GET", `/ops/api/audit?eventId=${encodeURIComponent(eventId)}&limit=25`,
        null, item, context, [200], { freshRole: true, roleOverride: "operator" },
      );
      assert(runtime.browser && typeof runtime.browser.evaluate === "function",
        `${item.caseId} alert dry-run browser readback is unavailable`);
      const dom = await evaluateRegisteredBrowserCallback(
        runtime.browser,
        "runtime.alert-delivery-dom",
      );
      return {...validateAlertDeliveryDryRunReadback({
        caseId: item.caseId,
        fixtureId: context.fixtureId,
        response,
        deliveries: deliveries.json,
        audit: audit.json,
        dom,
      }),selection:context.mutationSelection};
    }
    const observed = await freshAuthoritativeReadback(endpoint, item, context);
    const before = context.mutationBaselineRecord;
    const changed = stableJson(observed) !== stableJson(before);
    if (endpointSpec.method === "DELETE") {
      assert(observed === null,
        `${item.caseId} deleted mutation remains in authoritative product readback`);
    } else {
      assert(observed !== null,
        `${item.caseId} persisted mutation is missing from authoritative product readback`);
      assert(changed,
        `${item.caseId} persisted mutation did not change authoritative product state`);
    }
    const readback = resolveAuthoritativeReadback(endpoint, context.fixtureId);
    if (readback.mode === "source-view-pair" && endpointSpec.method !== "DELETE") {
      assert(observed?.source && observed?.publishedView,
        `${item.caseId} source/view mutation did not persist both transaction members`);
      const input = item.workflow.inputs.find(value => value.kind === "reversible-fixture-record").actualValue;
      const { source, publishedView } = observed;
      assert(source.enabled && publishedView.enabled && source.displayName === input.displayName &&
        publishedView.displayName === input.displayName && publishedView.sourceId === source.sourceId,
      `${item.caseId} saved channel name, enabled state or association differs`);
      const expected = expectedChannelInput(item.caseId, context.fixtureId, input);
      assert(expected && source.kind === expected[0] && source[expected[1]] === expected[2],
        `${item.caseId} saved input kind or locator differs`);
      if (["UI-109", "SRC-066"].includes(item.caseId)) {
        assert(source.tags.includes("onvif") && source.tags.includes("live"), "ONVIF pair lost its source tags");
      }
    }
    let profileChain;
    if (/^RULE-0(2[6-9]|3[0-3])$/.test(item.caseId)) {
      const select=row=>domSnapshotDigest(profileSelection(item.caseId,row));
      const expected=select(item.workflow.inputs.find(i=>i.kind==="reversible-fixture-record").actualValue);
      const writes=runtime.networkResponses.filter(r=>r.phase==="response" && r.method==="PUT" &&
        new URL(r.url).pathname===endpoint && r.correlationId===runtime.action.semanticCompletion.correlationId);
      const owner="profile:"+context.fixtureId;
      const entries=reviewLines("ops_audit").filter(e=>e.area==="rules" && e.target===owner &&
        e.action==="update" && !context.auditBaseline.has(e.id));
      assert(writes.length===1 && entries.length===1,"profile response or update audit is ambiguous");
      const [entry]=entries,[write]=writes;
      assert(entry.id && entry.actor===descriptor.auth.usernames[item.accountRole] && entry.role===item.accountRole &&
        write.responseRequestObjectObserved && write.profilePut?.submitted===expected && write.profilePut.returned===expected &&
        select(before)!==expected && select(observed)===expected && select(entry.before)===select(before) &&
        select(entry.after)===expected,"profile edit, audit or readback differs");
      profileChain={role:entry.role,target:owner,requestId:write.requestId,auditIdSha256:sha256Text(entry.id),
        previous:select(entry.before),audit:select(entry.after),readback:select(observed)};
    }
    const reviewChain=readback.mode==="event-review-joined-record"
      ? await reviewMutation(item,context,runtime,endpoint,observed,before) : null;
    let detachment;
    if (item.caseId === "RULE-006") {
      detachment=await observeDetachedRule(context.fixtureId,context.attachedView,
        (method,url,body,role,status)=>requestEndpoint(method,url,body,item,context,[status],
          {roleOverride:role,freshRole:true}));
    }
    let ruleReference;
    if (ruleControls[item.caseId]?.kind === "reference-warning") {
      const {vaRuleId,profileId,templateId} = context.relationshipFixture;
      const {json} = await requestEndpoint("GET",`/lab/analysis/va-rules/${vaRuleId}`,null,item,context,[200],
        {freshRole:true,roleOverride:"operator"});
      ruleReference = {id:json?.vaRule?.id,profileId:json?.vaRule?.analysis?.profileId,templateId:json?.vaRule?.templateStart?.ruleId};
      assert(ruleReference.id===vaRuleId && ruleReference.profileId===profileId && ruleReference.templateId===templateId,`${item.caseId} retained reference changed`);
    }
    assertReviewedMutationOutcome(item.caseId, observed, runtime.lifecycle,
      item.workflow.inputs.find(i=>i.kind==="reversible-fixture-record")?.actualValue);
    const adapter=runtime.lifecycle?.adapter;
    const plan=ruleSavedDisplayPlan(item.caseId,adapter);
    const rendered=plan?await observeRuleSavedDisplay(runtime.browser,item,context.fixtureId,plan):null;
    if(plan)verifyRuleSavedDisplay(item.caseId,adapter,context.fixtureId,observed,rendered);
    let fixtureAttempt;
    if(item.caseId==='EVT-018'){
      const {json}=await requestEndpoint('GET','/ops/api/alerts/deliveries',null,item,context,[200],
        {freshRole:true,roleOverride:'operator'});
      const attempts=json.attempts.filter(row=>row.deliveryId===context.fixtureId);
      assert(attempts.length===1,'independent fixture attempt is missing or ambiguous');
      fixtureAttempt=deliveryFixtureAttempt(attempts[0]);
    }
    const surface=integrationMutationSurface(item.caseId);
    const integrationSurface=surface?await observeIntegrationMutationSurface(runtime.browser,item,context.fixtureId,surface):null;
    if(surface)verifyIntegrationMutationSurface(item.caseId,context.fixtureId,integrationSurface,observed);

    return {
      schema: "media-server.v390-ui-runtime-mutation-readback.v1",
      ...(uiWindows.get(item.caseId)==="mutation" && {values:{
        input:publicFields(item.workflow.inputs.find(i=>i.kind==="reversible-fixture-record")?.actualValue),
        before:mutationFields(item.caseId,before,endpoint,"readback"),
        readback:mutationFields(item.caseId,observed,endpoint,"readback"),
        controls:context.selectedControls??[],
      }}),
      ...(context.mutationSelection && {selection:context.mutationSelection}),
      ...(context.ruleInputRecovery && {inputRecovery:context.ruleInputRecovery}),
      ...(reviewChain && {reviewChain}),
      ...(profileChain && {profileChain}),
      ...(ruleReference && {ruleReference}),
      ...(detachment && {detachment}),
      ...(rendered && {rendered}),
      ...(integrationSurface && {integrationSurface}),
      ...(fixtureAttempt && {fixtureAttempt}),
      fixtureId: context.fixtureId,
      ...(context.reviewedFixtureId && { reviewedFixtureId:context.reviewedFixtureId }),
      endpoint,
      method: endpointSpec.method,
      mode: readback.mode,
      changed,
      persistedMutationObserved: true,
      beforeSha256: crypto.createHash("sha256").update(stableJson(before)).digest("hex"),
      observedSha256: crypto.createHash("sha256").update(stableJson(observed)).digest("hex"),
      observedPresent: observed !== null,
    };
  }

  async function verifyFormSubmitReadback(item, context, runtime = {}) {
    const selected = formReadbackProfiles[item.caseId];
    assert(selected, `${item.caseId} form authoritative readback profile is not registered`);
    assert(item.oracle?.expectedBehaviorSha256 === selected.expectedBehaviorSha256,
      `${item.caseId} form readback profile expected-behavior digest drift`);
    const result = await verifyFormSubmitReadbackProfile(item, context, runtime);
    const observedChecks = Object.keys(result.checks || {}).sort();
    const expectedChecks = [...selected.requiredChecks].sort();
    assert(stableJson(observedChecks) === stableJson(expectedChecks),
      `${item.caseId} form readback evidence-key coverage drift`);
    assert(expectedChecks.every(key => result.checks[key] === true),
      `${item.caseId} form authoritative check failed`);
    return {
      ...result,
      profileId: `form-readback:${item.caseId}`,
      expectedBehaviorSha256: selected.expectedBehaviorSha256,
    };
  }

  async function verifyFormSubmitReadbackProfile(item, context, {
    action,
    formResponseIdentity,
    browser,
    originalSessionCookie = "",
  } = {}) {
    assert(item.workflow?.workflowClass === "form-submit",
      `${item.caseId} form readback is only valid for form-submit workflows`);
    assert(action?.kind === "submit-form" && formResponseIdentity?.status,
      `${item.caseId} form readback is not bound to a completed response`);
    const input = (item.workflow.inputs || []).find(value => value.kind === "form-values");
    assert(input?.submit === true, `${item.caseId} form readback input missing`);
    const values = input.actualValue || {};
    const common = {
      schema: "media-server.v390-ui-runtime-form-submit-readback.v1",
      submitted: true,
      method: action.method,
      action: action.action,
      fields: [...action.fields],
      responseStatus: formResponseIdentity.status,
      responseRequestId: formResponseIdentity.requestId,
      correlationId: formResponseIdentity.correlationId,
      authoritative: true,
    };
    const usersFile = descriptor.auth?.usersFile || "";
    const usersState = () => readUsersState(usersFile);
    const assertUsersChanged = state => assert(state.sha256 !== context.preparedUsersSha256,
      `${item.caseId} form submission did not change the authoritative users store`);
    const assertUsersUnchanged = state => assert(state.sha256 === context.preparedUsersSha256,
      `${item.caseId} rejected/session-only form changed the authoritative users store`);
    if (["UI-002", "AUTH-005", "AUTH-006"].includes(item.caseId)) {
      assert(usersFile && fs.existsSync(usersFile), `${item.caseId} setup users store was not created`);
      const state = usersState();
      assertUsersChanged(state);
      const admin = state.users.find(user => user.username === "admin");
      assert(admin?.role === "admin" && admin?.enabled === true &&
        typeof admin?.passwordHash === "string" && admin.passwordHash.length > 0,
      `${item.caseId} setup admin authoritative store readback failed`);
      const passwordRef = values.password?.secretRef;
      const password = resolveSecretRef(passwordRef, { item, field: "password", caseContext: context });
      assert(!state.raw.includes(password), `${item.caseId} setup store contains plaintext password`);
      const login = await postForm(`${httpBase}/login`, { username: "admin", password });
      assert(login.status === 302, `${item.caseId} setup admin login readback failed HTTP ${login.status}`);
      const loginCookie = cookieFromResponse(login);
      const whoami = await requestJson(`${httpBase}/auth/whoami`, { cookie: loginCookie });
      assert(whoami.status === 200 && whoami.json?.authenticated === true &&
        whoami.json?.username === "admin" && whoami.json?.role === "admin",
      `${item.caseId} setup admin principal readback mismatch`);
      const baseChecks = {
        adminStored: true,
        plaintextAbsent: true,
        adminWhoami: true,
      };
      if (item.caseId === "UI-002") {
        return {
          ...common,
          readbackKind: "setup-weak-strong-admin-store-login-whoami",
          principal: safePrincipal(whoami.json),
          usersStoreSha256: state.sha256,
          checks: {
            weakRejected: context.preFormReadback.weakPasswordStatus === 400,
            weakNoWrite: context.preFormReadback.weakPasswordNoWrite === true,
            ...baseChecks,
          },
        };
      }
      if (item.caseId === "AUTH-005") {
        const setupRoute = await requestStatus(`${httpBase}/setup`);
        const rootRoute = await requestStatus(`${httpBase}/`);
        return {
          ...common,
          readbackKind: "missing-hashless-bootstrap-to-login",
          principal: safePrincipal(whoami.json),
          usersStoreSha256: state.sha256,
          checks: {
            missingStoreGate: context.preFormReadback.missingStoreSetupRequired === true &&
              context.preFormReadback.missingLoginStatus === 302,
            hashlessStoreGate: context.preFormReadback.hashlessStoreSetupRequired === true,
            hashlessLoginDenied: context.preFormReadback.hashlessLoginStatus === 403,
            bootstrapToLogin: setupRoute.status === 302 && setupRoute.location === "/login" &&
              rootRoute.status === 302 && rootRoute.location === "/login",
            adminWhoami: true,
          },
        };
      }
      const usersApi = await requestJson(`${httpBase}/ops/api/users`, { cookie: loginCookie });
      const publicAdmin = usersApi.json?.users?.find(user => user.username === "admin");
      const ui = await inspectOpsUsersUiWithLogin(browser, {
        caseId: item.caseId,
        username: "admin",
        password,
        sectionSelector: "#users-body",
        identity: "admin",
        returnPath: "/login",
      });
      return {
        ...common,
        readbackKind: "setup-admin-policy-api-ui-readback",
        principal: safePrincipal(whoami.json),
        usersStoreSha256: state.sha256,
        checks: {
          adminAllScope: stableJson(admin.scopes) === stableJson(["*"]) &&
            stableJson(publicAdmin?.scopes) === stableJson(["*"]),
          usersApiRedacted: usersApi.status === 200 && !containsForbiddenAuthMaterial(usersApi.json),
          usersUiRedacted: ui.identityVisible && ui.forbiddenMarkersAbsent && ui.adminAllScopesVisible,
          adminWhoami: true,
        },
      };
    }
    if (["UI-003", "AUTH-004"].includes(item.caseId)) {
      const state = usersState();
      assertUsersChanged(state);
      assert(state.stableAuthSha256 === context.preparedUsersStableAuthSha256,
        `${item.caseId} login changed credential or authorization fields`);
      const principal = await observeBrowserWhoami(browser, item.caseId);
      assert(principal.status === 200 && principal.authenticated === true &&
        principal.username === values.username && principal.role === "viewer",
      `${item.caseId} login principal authoritative readback mismatch`);
      const landing = (await evaluateRegisteredBrowserCallback(
        browser,
        "runtime.location-pathname",
      )).pathname;
      const boundary = await observeBrowserRoleBoundary(browser);
      return {
        ...common,
        readbackKind: item.caseId === "UI-003"
          ? "viewer-login-role-landing"
          : "viewer-login-client-allow-ops-deny",
        principal,
        usersStoreSha256: state.sha256,
        checks: item.caseId === "UI-003" ? {
          stableAuthorization: true,
          viewerWhoami: true,
          viewerLanding: landing === "/client/live",
        } : {
          stableAuthorization: true,
          viewerWhoami: true,
          clientAllowed: boundary.clientStatus === 200,
          opsDenied: boundary.opsStatus === 403,
        },
      };
    }
    if (item.caseId === "UI-004") {
      const state = usersState();
      assertUsersChanged(state);
      const username = descriptor.auth?.usernames?.[item.accountRole] || "";
      const oldPassword = resolveSecretRef(values.currentPassword?.secretRef,
        { item, field: "currentPassword", caseContext: context });
      const newPassword = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      assert(!state.raw.includes(oldPassword) && !state.raw.includes(newPassword),
        `${item.caseId} password-change store contains plaintext auth material`);
      const oldLogin = await postForm(`${httpBase}/login`, { username, password: oldPassword });
      assert(oldLogin.status === 401, `${item.caseId} previous password remains valid`);
      const newLogin = await postForm(`${httpBase}/login`, { username, password: newPassword });
      assert(newLogin.status === 302, `${item.caseId} new password login failed HTTP ${newLogin.status}`);
      const newCookie = cookieFromResponse(newLogin);
      const whoami = await requestJson(`${httpBase}/auth/whoami`, { cookie: newCookie });
      assert(whoami.status === 200 && whoami.json?.authenticated === true &&
        whoami.json?.username === username && whoami.json?.role === item.accountRole,
      `${item.caseId} changed-password principal readback mismatch`);
      const historyReuse = await postForm(`${httpBase}/password/change`, {
        currentPassword: newPassword,
        password: oldPassword,
        confirm: oldPassword,
      }, { cookie: newCookie });
      const historyState = usersState();
      const changedUser = historyState.users.find(user => user.username === username);
      assert(historyReuse.status === 400 && Array.isArray(changedUser?.passwordHistory) &&
        changedUser.passwordHistory.length > 0,
      `${item.caseId} previous password reuse/history boundary failed`);
      return {
        ...common,
        readbackKind: "password-change-old-deny-new-history-reuse-deny",
        principal: { authenticated: true, username, role: item.accountRole },
        previousPasswordStatus: oldLogin.status,
        usersStoreSha256: historyState.sha256,
        checks: {
          oldPasswordDenied: oldLogin.status === 401,
          newPasswordAccepted: newLogin.status === 302 && whoami.status === 200,
          historyReuseDenied: historyReuse.status === 400,
          historyRotated: changedUser.passwordHistory.length > 0,
          plaintextAbsent: !historyState.raw.includes(oldPassword) && !historyState.raw.includes(newPassword),
        },
      };
    }
    if (item.caseId === "UI-005") {
      const state = usersState();
      assertUsersUnchanged(state);
      const principal = await observeBrowserWhoami(browser, item.caseId);
      assert(principal.status === 401 && principal.authenticated === false,
        `${item.caseId} logout session remains authenticated`);
      assert(originalSessionCookie, `${item.caseId} original session cookie readback missing`);
      const originalWhoami = await requestJson(`${httpBase}/auth/whoami`, { cookie: originalSessionCookie });
      const protectedRoute = await requestStatus(`${httpBase}/ops/home`, { cookie: originalSessionCookie });
      return {
        ...common,
        readbackKind: "browser-and-original-server-session-revoked",
        principal,
        usersStoreSha256: state.sha256,
        checks: {
          browserAnonymous: true,
          originalCookieRevoked: originalWhoami.status === 401 && originalWhoami.json?.authenticated === false,
          protectedRouteBlocked: protectedRoute.status === 302 && protectedRoute.location === "/login",
          storeUnchanged: true,
        },
      };
    }
    if (["UI-007", "AUTH-034"].includes(item.caseId)) {
      const state = usersState();
      assertUsersChanged(state);
      const username = `${item.caseId.toLowerCase()}-invite`;
      const user = state.users.find(candidate => candidate.username === username);
      const consumedInvite = state.invites.find(invite => invite.username === username);
      assert(user?.enabled === true && typeof user?.passwordHash === "string" && user.passwordHash.length > 0,
        `${item.caseId} invite completion user readback missing`);
      assert(consumedInvite?.used === true && typeof consumedInvite?.usedAt === "string" &&
        consumedInvite.usedAt.length > 0 && consumedInvite.tokenHash === "",
      `${item.caseId} invite consumption state readback mismatch`);
      const password = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      assert(!state.raw.includes(password), `${item.caseId} invite store contains plaintext password`);
      const login = await postForm(`${httpBase}/login`, { username, password });
      assert(login.status === 302, `${item.caseId} invited user login failed HTTP ${login.status}`);
      const whoami = await requestJson(`${httpBase}/auth/whoami`, { cookie: cookieFromResponse(login) });
      assert(whoami.status === 200 && whoami.json?.authenticated === true &&
        whoami.json?.username === username && whoami.json?.role === "viewer",
      `${item.caseId} invite principal readback mismatch`);
      const loginCookie = cookieFromResponse(login);
      const client = await requestStatus(`${httpBase}/client/api/views`, { cookie: loginCookie });
      const ops = await requestStatus(`${httpBase}/ops/api/users`, { cookie: loginCookie });
      const expectedScope = `view:read:${descriptor.auth?.defaultViewId || "9001"}`;
      return {
        ...common,
        readbackKind: "invite-consumed-viewer-scope-client-boundary",
        principal: safePrincipal(whoami.json),
        usersStoreSha256: state.sha256,
        checks: {
          beforeLoginDenied: context.preFormReadback.beforeSetupLoginStatus === 401,
          beforeClientDenied: context.preFormReadback.beforeSetupClientStatus === 401,
          inviteConsumed: true,
          viewerWhoami: true,
          viewerScope: Array.isArray(whoami.json?.scopes) && whoami.json.scopes.includes(expectedScope),
          clientAllowed: client.status === 200,
          opsDenied: ops.status === 403,
        },
      };
    }
    if (item.caseId === "AUTH-007") {
      const state = usersState();
      assert(context.preFormReadback.hashlessMutationPrepared === true &&
        state.sha256 === context.preFormReadback.hashlessUsersSha256,
      `${item.caseId} rejected hashless-admin login changed the submit-time users store`);
      const admin = state.users.find(user => user.username === "admin");
      assert(admin?.enabled === true && admin?.passwordHash === "",
        `${item.caseId} hashless-admin fixture readback drifted before verification`);
      const principal = await observeBrowserWhoami(browser, item.caseId);
      assert(principal.authenticated === false && principal.status === 200 &&
        principal.setupRequired === true,
      `${item.caseId} passwordless admin rejection authenticated a principal`);
      return {
        ...common,
        readbackKind: "empty-password-and-hashless-admin-denied",
        principal,
        usersStoreSha256: state.sha256,
        checks: {
          emptyPasswordDenied: context.preFormReadback.hashedAdminEmptyPasswordStatus === 401,
          hashlessAdminDenied: formResponseIdentity.status === 403 &&
            context.preFormReadback.hashlessAdminUsername === "admin",
          browserAnonymous: true,
          storeUnchanged: true,
        },
      };
    }
    if (item.caseId === "AUTH-035") {
      const state = usersState();
      assertUsersUnchanged(state);
      const principal = await observeBrowserWhoami(browser, item.caseId);
      assert(principal.authenticated === false && principal.status === 401,
        `${item.caseId} invalid invite authenticated a principal`);
      const expiredToken = resolveSecretRef(`${item.caseId}:expired-invite-token`, {
        item, field: "expiredInviteToken", caseContext: context,
      });
      const password = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      const expired = await postForm(`${httpBase}/invite/setup`, {
        token: expiredToken,
        password,
        confirm: password,
      });
      const afterExpired = usersState();
      assert(expired.status === 410 && afterExpired.sha256 === context.preparedUsersSha256,
        `${item.caseId} expired invite boundary changed state or missed HTTP 410`);
      return {
        ...common,
        readbackKind: "consumed-401-expired-410-no-write",
        principal,
        usersStoreSha256: afterExpired.sha256,
        checks: {
          consumedSeeded: context.preFormReadback.consumedOnceStatus === 302,
          consumedRejected: formResponseIdentity.status === 401,
          expiredSeeded: Boolean(context.preFormReadback.expiredInviteId),
          expiredRejected: expired.status === 410,
          browserAnonymous: true,
          storeUnchanged: true,
        },
      };
    }
    if (item.caseId === "AUTH-014") {
      const state = usersState();
      assertUsersChanged(state);
      const user = state.users.find(candidate => candidate.username === values.username);
      const password = resolveSecretRef(values.password?.secretRef,
        { item, field: "password", caseContext: context });
      assert(user?.role === values.role && user?.enabled === true &&
        typeof user?.passwordHash === "string" && user.passwordHash.length > 0 &&
        formResponseIdentity.productIdentity?.username === values.username,
      `${item.caseId} created user authoritative identity mismatch`);
      assert(!state.raw.includes(password), `${item.caseId} user store contains plaintext password`);
      const usersList = await requestEndpoint("GET", "/ops/api/users", null, item, context, [200], {
        roleOverride: "admin",
      });
      const listed = usersList.json?.users?.find(candidate => candidate.username === values.username);
      const ui = await observeCurrentOpsUsersUi(browser, {
        sectionSelector: "#users-body",
        identity: values.username,
      });
      return {
        ...common,
        readbackKind: "created-user-store-record",
        recordIdentity: { username: values.username, role: user.role, enabled: user.enabled },
        usersStoreSha256: state.sha256,
        checks: {
          responseIdentity: formResponseIdentity.productIdentity?.username === values.username,
          responseRedacted: formResponseIdentity.productIdentity?.persistentSecretFieldsPresent === false,
          storeIdentity: user.role === values.role && user.enabled === true,
          listIdentity: listed?.username === values.username && listed?.role === values.role,
          listRedacted: !containsForbiddenAuthMaterial(usersList.json),
          uiRedacted: ui.identityVisible && ui.forbiddenMarkersAbsent,
          plaintextAbsent: true,
        },
      };
    }
    if (["AUTH-015", "AUTH-033"].includes(item.caseId)) {
      const state = usersState();
      assertUsersChanged(state);
      const invite = state.invites.find(candidate => candidate.username === values.username);
      assert(invite?.inviteId && invite?.used === false && invite?.tokenHash &&
        Number.isFinite(Date.parse(invite?.expiresAt || "")) && Date.parse(invite.expiresAt) > Date.now() &&
        formResponseIdentity.productIdentity?.username === values.username &&
        formResponseIdentity.productIdentity?.inviteId === invite.inviteId &&
        formResponseIdentity.productIdentity?.tokenPresent === true &&
        formResponseIdentity.productIdentity?.setupUrlTokenBound === true,
      `${item.caseId} created invite authoritative identity mismatch`);
      const issuedToken = resolveSecretRef(`${item.caseId}:issued-invite-token`, {
        item, field: "issuedInviteToken", caseContext: context,
      });
      assert(!state.raw.includes(issuedToken) && invite.tokenHash !== issuedToken,
        `${item.caseId} raw issued invite token reached the authoritative store`);
      const inviteList = await requestEndpoint("GET", "/ops/api/invites", null, item, context, [200], {
        roleOverride: "admin",
      });
      const listed = inviteList.json?.invites?.find(candidate => candidate.inviteId === invite.inviteId);
      const serializedList = JSON.stringify(inviteList.json || {});
      const ui = await observeCurrentOpsUsersUi(browser, {
        sectionSelector: "#invite-list-body",
        identity: values.username,
        forbiddenSecret: issuedToken,
      });
      const checks = {
        responseTokenBound: formResponseIdentity.productIdentity?.tokenPresent === true &&
          formResponseIdentity.productIdentity?.setupUrlTokenBound === true,
        issuedTokenRegistered: Boolean(issuedToken),
        storeHasHashOnly: Boolean(invite.tokenHash) && !state.raw.includes(issuedToken),
        listIdentity: listed?.inviteId === invite.inviteId && listed?.username === values.username,
        listRedacted: !serializedList.includes(issuedToken) && !containsForbiddenAuthMaterial(inviteList.json) &&
          !objectHasAnyKey(inviteList.json, new Set(["token", "setupUrl"])),
        uiRedacted: ui.identityVisible && ui.forbiddenMarkersAbsent && ui.forbiddenSecretAbsent,
      };
      if (item.caseId === "AUTH-033") checks.inviteCreatedStatus =
        formResponseIdentity.productIdentity?.status === "inviteCreated";
      return {
        ...common,
        readbackKind: "created-invite-store-record",
        recordIdentity: { username: values.username, inviteId: invite.inviteId, status: "pending" },
        usersStoreSha256: state.sha256,
        checks,
      };
    }
    if (["UI-008", "AUTH-036"].includes(item.caseId)) {
      const state = usersState();
      assertUsersChanged(state);
      const request = state.accessRequests.find(candidate => candidate.username === values.username);
      assert(request?.requestId && request?.status === "pending" &&
        formResponseIdentity.productIdentity?.username === values.username &&
        formResponseIdentity.productIdentity?.requestId === request.requestId,
      `${item.caseId} access request authoritative identity mismatch`);
      const accessList = await requestEndpoint("GET", "/ops/api/access-requests", null, item, context, [200], {
        roleOverride: "admin",
      });
      const listed = accessList.json?.accessRequests?.find(candidate => candidate.requestId === request.requestId);
      const user = state.users.find(candidate => candidate.username === values.username);
      const invite = state.invites.find(candidate => candidate.username === values.username);
      const pendingPassword = resolveSecretRef(`${item.caseId}:fixture-password`, {
        item, field: "pendingLoginPassword", caseContext: context,
      });
      const pendingLogin = await postForm(`${httpBase}/login`, {
        username: values.username,
        password: pendingPassword,
      });
      const adminPassword = roleSecrets.roles?.admin || "";
      const ui = await inspectOpsUsersUiWithLogin(browser, {
        caseId: item.caseId,
        username: descriptor.auth?.usernames?.admin || "admin",
        password: adminPassword,
        sectionSelector: "#access-requests-body",
        identity: values.username,
        returnPath: "/client/request-access",
      });
      return {
        ...common,
        readbackKind: "created-access-request-store-record",
        recordIdentity: { username: values.username, requestId: request.requestId, status: request.status },
        usersStoreSha256: state.sha256,
        checks: {
          responsePending: formResponseIdentity.productIdentity?.status === "pending" &&
            formResponseIdentity.productIdentity?.requestId === request.requestId,
          storePending: request.status === "pending",
          listPending: listed?.status === "pending" && listed?.username === values.username,
          noUserOrInvite: !user && !invite,
          pendingLoginDenied: pendingLogin.status === 401,
          uiPending: ui.identityVisible && ui.pendingVisible,
        },
      };
    }
    throw new Error(`${item.caseId} form authoritative readback adapter is unavailable`);
  }

  async function requestEndpoint(
    method,
    endpoint,
    payload,
    item,
    context,
    allowedStatuses,
    { freshRole = false, roleOverride = "", pollState = "", signal } = {},
  ) {
    const role = roleOverride || actionRoleFor(item) || item.accountRole;
    const statePath = pollState || (freshRole
      ? await freshRoleStorageState(role, `${item.caseId}-fresh-authoritative-readback`)
      : context.actionRoleStatePaths[role] || context.primaryRoleStatePath ||
        await freshRoleStorageState(role, `${item.caseId}-api`));
    const cookie = statePath ? cookieHeaderFromStorageState(statePath) : "";
    const response = await fetch(`${httpBase}${endpoint}`, {
      method, signal,
      redirect: "manual",
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(payload !== null ? { "Content-Type": "application/json" } : {}),
      },
      ...(payload !== null ? { body: JSON.stringify(payload) } : {}),
    });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!allowedStatuses.includes(response.status)) {
      throw new Error(`${item.caseId} runtime ${method} ${endpoint} failed HTTP ${response.status}: ${text.slice(0, 160)}`);
    }
    return { status: response.status, json, text };
  }

  async function requestFixtureScopedViewerReadback(
    method,
    endpoint,
    item,
    context,
    allowedStatuses,
  ) {
    assert(["SRC-010", "SRC-019"].includes(item.caseId),
      `${item.caseId} fixture-scoped viewer readback is not allowed`);
    const usersFile = descriptor.auth?.usersFile || "";
    const username = descriptor.auth?.usernames?.viewer || "";
    const password = roleSecrets.roles?.viewer || "";
    assert(usersFile && fs.existsSync(usersFile) && username && password,
      `${item.caseId} fixture-scoped viewer identity is unavailable`);
    const snapshots = snapshotStateFiles([usersFile]);
    const scopes = fixtureViewerScopes(context.fixtureId);
    return runAuthoritativeReadbackWithSnapshotRestore({
      snapshots,
      label: `${item.caseId} fixture-scoped viewer readback`,
      readback: async () => {
        let cookie = "";
        try {
          scopeRuntimeViewerToView(context.fixtureId);
          const scopedStore = JSON.parse(fs.readFileSync(usersFile, "utf8"));
          const scopedViewer = (scopedStore.users || []).find(user => user.username === username);
          assert(scopedViewer?.viewId === context.fixtureId &&
            scopes.every(scope => scopedViewer.scopes?.includes(scope)),
          `${item.caseId} fixture-scoped viewer assignment mismatch`);

          const login = await postForm(`${httpBase}/login`, { username, password });
          assert(login.status === 302,
            `${item.caseId} fixture-scoped viewer fresh login failed HTTP ${login.status}`);
          cookie = cookieFromResponse(login);
          const principal = await requestJson(`${httpBase}/auth/whoami`, { cookie });
          assert(principal.status === 200 && principal.json?.authenticated === true &&
            principal.json?.username === username && principal.json?.role === "viewer" &&
            scopes.every(scope => principal.json?.scopes?.includes(scope)),
          `${item.caseId} fixture-scoped viewer principal readback mismatch`);

          const response = await fetch(`${httpBase}${endpoint}`, {
            method,
            redirect: "manual",
            headers: { Cookie: cookie },
          });
          const text = await response.text();
          let json = null;
          try { json = text ? JSON.parse(text) : null; } catch { json = null; }
          if (!allowedStatuses.includes(response.status)) {
            throw new Error(
              `${item.caseId} runtime ${method} ${endpoint} failed HTTP ${response.status}: ${text.slice(0, 160)}`,
            );
          }
          // 같은 scoped viewer로 실제 신규 세션 거부까지 확인한다.
          const offer=await fetch(httpBase+endpoint+"/webrtc/session",{method:"POST",redirect:"error",
            headers:{Cookie:cookie,"Content-Type":"application/json",Origin:httpBase},body:JSON.stringify({overlayMode:"raw"})});
          const answer=await offer.json();
          assert(offer.status===404 && !answer.sessionId && !answer.clientSessionId,"disabled channel admitted a session");
          return {
            status: response.status,
            session:{status:offer.status,viewId:context.fixtureId,role:principal.json.role,mode:"raw"},
            json,
            text,
            viewerScopeBinding: {
              viewId: context.fixtureId,
              scopes: [...scopes],
              freshLogin: true,
              operatorOrAdminBypass: false,
            },
          };
        } finally {
          if (cookie) {
            await postForm(`${httpBase}/logout`, {}, { cookie }).catch(() => {});
          }
        }
      },
    });
  }

  async function createAuthUser(username, role, password, viewId) {
    const admin = await adminCookie();
    const response = await fetch(`${httpBase}/ops/api/users`, {
      method: "POST", redirect: "manual",
      headers: { Cookie: admin, "Content-Type": "application/json" },
      body: JSON.stringify({ username, displayName: username, role, viewId, password, enabled: true, mustChangePassword: false }),
    });
    const text = await response.text();
    let error = "";
    try {
      const payload = text ? JSON.parse(text) : null;
      error = String(payload?.error || payload?.message || "");
    } catch {}
    assert([200, 201, 409].includes(response.status),
      `runtime user seed failed HTTP ${response.status}${error ? `: ${error}` : ""}`);
  }

  async function createInvite(username, viewId) {
    const admin = await adminCookie();
    const response = await fetch(`${httpBase}/ops/api/invites`, {
      method: "POST", redirect: "manual",
      headers: { Cookie: admin, "Content-Type": "application/json" },
      body: JSON.stringify({ username, displayName: username, role: "viewer", viewId, ttlSeconds: 3600 }),
    });
    const json = await response.json();
    assert([200, 201].includes(response.status), `runtime invite seed failed HTTP ${response.status}`);
    return json;
  }

  async function adminCookie() {
    const username = descriptor.auth?.usernames?.admin;
    const password = roleSecrets.roles?.admin;
    const response = await postForm(`${httpBase}/login`, { username, password });
    assert(response.status === 302, `runtime admin login failed HTTP ${response.status}`);
    return cookieFromResponse(response);
  }
}

// 실행 어댑터와 모의 어댑터 모두 실제 역할과 화면을 읽는다.
async function assertRuleObservationOwner(browser,item){
  const observed=await browser.observeRequestedObservedState();
  assert(observed.accountRole==='operator' && observed.accountRole===item.accountRole &&
    observed.screenRoute==='/ops/rules' && observed.screenRoute===item.screenRoute,
    'wrong Rules observation role or route');
  return observed;
}

export async function observeRuleSavedDisplay(browser,item,fixtureId,plan){
  await assertRuleObservationOwner(browser,item);
  await browser.waitForSelector('#opsRuleSaveProgress[data-stage="complete"]',{state:'attached'});
  await browser.waitForSelector('#opsRulesDetailPanel');
  return browser.evaluate(({fixtureId,plan})=>{
    const visible=node=>Boolean(node?.checkVisibility({visibilityProperty:true,opacityProperty:true}));
    const unique=(scope,selector)=>{
      const matches=scope.querySelectorAll(selector);
      if(matches.length!==1)throw Error('missing or ambiguous saved Rule control '+selector);
      return matches[0];
    };
    const panel=unique(document,'#opsRulesDetailPanel');
    const save=unique(panel,'#opsRulesComposerSave');
    const id=unique(panel,'#opsRulesDetailId');
    const buttons=[...document.querySelectorAll(plan.row+' button[data-ops-rule-action="'+plan.action+'"]')]
      .filter(button=>button.dataset.opsRuleId===fixtureId);
    const row=buttons[0]?.closest('tr');
    const badge=row&&unique(row,plan.badge);
    return {
      detail:{id:id.innerText.trim(),visible:visible(panel)&&visible(id),viewMode:save.hidden,
        saveComplete:unique(panel,'#opsRuleSaveProgress').dataset.stage==='complete'},
      list:{id:badge?.innerText.trim()??'',count:buttons.length,visible:visible(row)&&visible(badge)},
      fields:Object.fromEntries(Object.keys(plan.fields).map(selector=>[selector,unique(panel,selector).value])),
    };
  },{fixtureId,plan});
}

export async function observeIntegrationMutationSurface(browser,item,fixtureId,plan){
  const role=await browser.observeRequestedObservedState();
  assert(role.accountRole==='operator' && role.accountRole===item.accountRole && role.screenRoute===item.screenRoute,
    'wrong integration screen role or route');
  const host='[data-vms-integrations="'+plan.area+'"][data-state="ready"]';
  await browser.waitForSelector(host,{state:'attached'});
  if(plan.area==='vlm'&&!plan.absent){
    const technical=await browser.snapshot('#vlm-tech');
    if(!technical.open)await browser.click('#vlm-tech > summary');
  }
  // 어댑터의 상세 열기는 부착된 행을 전제한다. 삭제는 ready 목록에서 직접 부재를 확인한다.
  if(!plan.absent)await browser.waitForSelector('tr['+plan.attribute+'='+JSON.stringify(fixtureId)+']',{state:'visible'});
  const row=await browser.evaluate(({host,plan,fixtureId})=>{
    const match=[...document.querySelectorAll('tr['+plan.attribute+']')]
      .filter(row=>row.getAttribute(plan.attribute)===fixtureId);
    const base={ready:document.querySelectorAll(host).length===1,count:match.length};
    if(match.length!==1||plan.absent)return base;
    const node=match[0];
    const visible=node.checkVisibility({visibilityProperty:true,opacityProperty:true});
    if(plan.area==='alerts'){
      const latest=node.querySelector('.table-cell-note')?.innerText??'';
      return {...base,visible,delivered:/(?:^|\s)delivered\s*·\s*fixture(?:\s|$)/.test(latest),
        masked:node.cells[0].innerText.includes('[redacted-alert-target]')};
    }
    const cleanup=node.querySelector('button[data-delete-vlm-profile]');
    return {...base,visible,id:node.cells[0].querySelector('strong')?.innerText.trim(),
      selectedOptionId:node.cells[0].querySelector('span')?.innerText.trim(),
      states:node.cells[2].innerText.split(/\s+/).filter(word=>/^[a-z-]+$/.test(word)),
      deleteEnabled:cleanup?.dataset.deleteVlmProfile===fixtureId && !cleanup.disabled};
  },{host,plan,fixtureId});
  if(plan.area==='vlm'&&!plan.absent)return {...row,id:mutationTextDigest(row.id),selectedOptionId:mutationTextDigest(row.selectedOptionId)};
  return row;
}

export async function observeRuleNumericControls(browser,item){
  await assertRuleObservationOwner(browser,item);
  const controlObservation=[];
  for(const {selector,original,label,min,max,invalid} of numericRuleFields(item.caseId,item)){
    const start=browser.networkEntries().length;
    const sample=()=>browser.evaluate(selector=>{
      const fields=document.querySelectorAll(selector);
      if(fields.length!==1 || fields[0].tagName!=='INPUT' || fields[0].type!=='number')
        throw Error('missing or ambiguous numeric Rule input');
      const field=fields[0];
      return {value:field.value,min:field.min,max:field.max,step:field.step,valid:field.validity.valid};
    },selector);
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
      await browser.waitForNetworkQuiet({minimumObservationMs:0,quietMs:200});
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
  return controlObservation;
}

export async function observeGeneratedRuleId(browser,item){
  await assertRuleObservationOwner(browser,item);
  const controlObservation=await browser.evaluate(()=>{
    const selector='#opsVaRuleIdInput',display='#opsVaRuleIdDisplay';
    const fields=document.querySelectorAll(selector),labels=document.querySelectorAll(display);
    if(fields.length!==1 || labels.length!==1)throw Error('missing or ambiguous VA ID control and display');
    const field=fields[0],label=labels[0];
    return {selector,display,count:fields.length,labels:labels.length,tag:field.tagName,
      type:field.type,visible:field.getClientRects().length>0,editable:field.isContentEditable,
      generated:label.dataset.generatedId,labelEditable:label.isContentEditable,
      labelTag:label.tagName,sameControl:field.parentElement===label.parentElement};
  });
  checkControlObservation(item.caseId,controlObservation);
  return controlObservation;
}

// 저장 요청 전 실제 편집기의 초기화·유효성 검사와 원래 선택 복원을 관측한다.
export async function observeRuleInputRecovery(browser,id,fixtureId) {
  if(id==="RULE-012"){
    const selector="#opsVaRuleGeometryPointsInput";
    const before=(await browser.snapshot(selector)).value;
    assert(before,"polygon is absent before clear");
    await browser.click("#opsVaRuleGeometryClearBtn");
    const cleared=(await browser.snapshot(selector)).value;
    assert(cleared==="" && await browser.evaluate("document.querySelector('#opsVaRuleGeometryClearBtn').disabled"),
      "geometry clear produced no empty state");
    await browser.fill(selector,before);
    await browser.confirmField(selector,before);
    return {before,cleared,restored:(await browser.snapshot(selector)).value};
  }
  assert(id==="RULE-074","unexpected Rule input check");
  const selector="#opsEventRuleLineDirectionSelect";
  const before=(await browser.snapshot(selector)).value;
  // 양방향 옵션은 일반 라인과 공유한다. 역방향 시나리오에서는 실제 저장 전 검사로 배제한다.
  const validate=async value=>{
    await browser.select(selector,value);
    await browser.confirmField(selector,value);
    return browser.evaluate("(() => {"+
      "const p=opsRulesReadEventTemplateForm(); let reason=null;"+
      "try{opsRulesValidateEventTemplatePayload(p);}catch(e){reason=e.message;}"+
      "return {id:p.id,type:p.scenario?.type,allowed:p.scenario?.allowedDirection,direction:p.event?.region?.direction,reason};})()");
  };
  const invalid=await validate("any");
  assert(invalid.id===fixtureId && invalid.reason==="역방향 이동은 allowed direction을 forward 또는 reverse로 선택해야 합니다.",
    "wrong-direction did not reject any");
  const restored=await validate(before);
  assert(restored.id===fixtureId && restored.reason===null,"wrong-direction failed after restoration");
  return {before,invalid,restored};
}

export async function observeRuleCategorySummary(browser,item,fixtureId,desired,classes,fields){
  await assertRuleObservationOwner(browser,item);
  // 기본 선택과 목표가 일치해도 해제와 재선택을 관측한다.
  await browser.click('#opsProfileClassesClearBtn');
  const selectedCount=await browser.evaluate(()=>document.querySelectorAll('#opsProfileClassChecks input:checked').length);
  assert(selectedCount===0,'profile categories not cleared');
  for(const name of classes){
    const selector='#opsProfileClassChecks input[type="checkbox"][value='+JSON.stringify(name)+']';
    const checked=desired.includes(name);
    if((await browser.snapshot(selector)).checked!==checked)await browser.click(selector);
    await browser.confirmField(selector,checked);
    fields.set(selector,checked);
  }
  const rendered=await browser.evaluate(()=>{
    const inputs=Array.from(document.querySelectorAll('#opsProfileClassChecks input:checked'));
    const summaries=document.querySelectorAll("#opsProfileClassesSummary");
    if(summaries.length!==1)throw Error('missing or ambiguous profile category summary');
    const [summary]=summaries;
    return {selector:"#opsProfileClassesSummary",visible:summary.checkVisibility({visibilityProperty:true,opacityProperty:true}),
      selected:inputs.map(box=>box.value),
      labels:inputs.map(box=>box.closest("label").querySelector(".ops-category-title").innerText.trim()),
      summary:summary.innerText.trim()};
  });
  assert(JSON.stringify(rendered.selected)===JSON.stringify(desired) &&
    rendered.labels.every(Boolean) && rendered.summary===rendered.labels.join(", "),"tracking category summary differs");
  return {...rendered,fixtureId};
}

export async function observeRuleReferenceWarning(browser,id,fixture,wait=false){
  const selector=ruleControls[id].selector;
  const title=ruleReferenceWarning(id,fixture);
  if(wait)await browser.waitForSelector(`${selector} article:has(strong:text-is(${JSON.stringify(title)}))`);
  return browser.evaluate(({selector,title})=>
    [...document.querySelectorAll(selector+' article.validation-item')].filter(row=>row.querySelector('strong')?.textContent===title)
      .map(row=>({kind:row.querySelector('.chip')?.textContent,title:row.querySelector('strong').textContent,
        visible:row.checkVisibility({visibilityProperty:true,opacityProperty:true})})),{selector,title});
}

export async function observeRuleOutputs(browser,caseRuntime,item,context){
  const {accountRole:role}=await assertRuleObservationOwner(browser,item);
  const {selector,kinds}=ruleControls[item.caseId];
  const {vaRuleId,viewId}=context.relationshipFixture;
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
      await browser.waitForSelector(target+'[data-ops-rule-copy-view="'+viewId+'"]');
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

export async function observeRuleReferenceReload(browser,item,caseContext){
  await assertRuleObservationOwner(browser,item);
  const observe=()=>observeRuleReferenceWarning(browser,item.caseId,caseContext.relationshipFixture,true);
  const after=await observe();
  const start=browser.networkEntries().length;
  await browser.click('#opsRulesRefresh');
  await browser.waitForNetworkQuiet({minimumObservationMs:500,quietMs:250});
  const reload=browser.networkEntries().slice(start)
    .filter(row=>row.phase==='response' && row.method==='GET' && new URL(row.url).pathname==='/ops/api/rules/catalog')
    .map(row=>({method:row.method,path:new URL(row.url).pathname,status:row.status}));
  return {selector:ruleControls[item.caseId].selector,
    before:caseContext.ruleReferenceBefore,after,reloaded:await observe(),reload};
}

export {fixtureViewerScopes};

export async function runAuthoritativeReadbackWithSnapshotRestore({
  snapshots,
  readback,
  label = "authoritative readback",
} = {}) {
  assert(Array.isArray(snapshots), `${label} snapshots are missing`);
  assert(typeof readback === "function", `${label} callback is missing`);
  let result;
  let readbackFailure = null;
  try {
    result = await readback();
  } catch (error) {
    readbackFailure = error instanceof Error ? error : new Error(String(error));
  }

  let restorationFailure = null;
  try {
    restoreStateFiles(snapshots);
    assert(stateFilesEqual(snapshots), `${label} authoritative state restoration failed`);
  } catch (error) {
    restorationFailure = error instanceof Error ? error : new Error(String(error));
  }
  if (restorationFailure) {
    if (readbackFailure) restorationFailure.cause = readbackFailure;
    throw restorationFailure;
  }
  if (readbackFailure) throw readbackFailure;
  return result;
}

export function assertAuthFixtureAbsentFromUsersFile(usersFile, username) {
  const state = readUsersState(usersFile);
  assert(!state.users.some(user => String(user?.username || "") === String(username || "")),
    `auth fixture remains in the authoritative users file: ${username}`);
  return true;
}

function validateUnifiedWorkspaceCaseReadback(caseId, { workspace, detail, sourceId }) {
  assert(workspace?.schema === "media-server.ops.v320-unified-events-workspace.v1" &&
    workspace?.status === "ops-v320-unified-events-workspace" &&
    workspace?.opsOnly === true &&
    detail?.eventId === `${caseId.toLowerCase()}-review4-fixture`,
  `${caseId} transient unified workspace fixture is missing from the authoritative API readback`);
  const commonBoundary = value => value?.opsOnly === true &&
    value?.viewerClientExposureAdded === false &&
    value?.sourceUrlExposed === false &&
    value?.rawJsonExposed === false &&
    value?.debugMaterialExposed === false;
  if (caseId === "UI-062" || caseId === "UI-063") {
    const evidence=detail.evidenceQuality;
    assert(detail.sourceId===sourceId && workspace.selectedDetail?.eventId===detail.eventId &&
      workspace.resolutionTimeline?.[0]?.eventId===detail.eventId && commonBoundary(workspace) &&
      detail.resolutionState?.status==="open" && detail.resolutionState?.reason==="unreviewed" &&
      evidence?.schema==="media-server.ops.v320-evidence-quality.v1" &&
      evidence.evidenceCompleteness==="missing" && evidence.evidenceConfidence==="low" &&
      evidence.replayCoverage==="missing" && evidence.fullReplayEngineExecuted===false &&
      evidence.rawEvidenceMaterialExposed===false,
    `${caseId} transient resolution identity or empty event evidence mismatch`);
  } else if (caseId === "UI-064") {
    const value = detail.sourceReliability;
    const summary = workspace.sourceReliabilitySummary;
    assert(value?.schema === "media-server.ops.v320-source-reliability-context.v1" &&
      value?.sourceId === sourceId &&
      typeof value?.sourceHealthStatus === "string" && value.sourceHealthStatus &&
      value.sourceHealthStatus !== "source-missing" &&
      typeof value?.recentFailureContext === "string" && value.recentFailureContext &&
      typeof value?.operatorRecheckHint === "string" && value.operatorRecheckHint &&
      value?.operatorRecheckRoute === "/ops/api/source-health" &&
      value?.sourceRegistryWritePerformed === false &&
      value?.eventPostPayloadChanged === false &&
      value?.webrtcDataChannelSchemaChanged === false &&
      value?.sseMetadataSchemaChanged === false &&
      value?.wsMetadataSchemaChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      value?.ruleProfilePayloadChanged === false &&
      commonBoundary(value) &&
      summary?.schema === "media-server.ops.v320-source-reliability-context.v1" &&
      summary?.itemCount >= 1 &&
      summary?.sourceRegistryWritePerformed === false &&
      commonBoundary(summary),
    `${caseId} transient source reliability context is missing from the authoritative API readback`);
  } else if (caseId === "UI-065") {
    const value = detail.aiReviewQuality;
    const summary = workspace.aiReviewQualitySummary;
    assert(workspace?.aiReviewQualityContextImplemented === true &&
      value?.schema === "media-server.ops.v320-ai-review-quality-context.v1" &&
      value?.correctionReviewSignal === "evidence-uncertain" &&
      value?.uncertaintyReason === "low-evidence-confidence" &&
      value?.qualityBadge === "uncertain" &&
      value?.qualityScore === 35 &&
      Array.isArray(value?.signals) && value.signals.includes("low-evidence-confidence") &&
      value?.runtimeProviderCallPerformed === false &&
      value?.rawProviderMaterialExposed === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      commonBoundary(value) &&
      summary?.schema === "media-server.ops.v320-ai-review-quality-context.v1" &&
      summary?.itemCount >= 1 &&
      summary?.runtimeProviderCallPerformed === false &&
      summary?.rawProviderMaterialExposed === false &&
      commonBoundary(summary),
    `${caseId} transient AI review quality context is missing from the authoritative API readback`);
  } else if (caseId === "UI-066") {
    const value = detail.operatorResolutionFlow;
    assert(value?.schema === "media-server.ops.v320-operator-resolution-flow.v1" &&
      typeof value?.assignmentTarget === "string" && value.assignmentTarget &&
      typeof value?.assignmentFlowStatus === "string" && value.assignmentFlowStatus &&
      value?.auditTrailRequired === true && value?.auditTrailReady === true &&
      Array.isArray(value?.auditActions) && value.auditActions.length >= 1 &&
      value?.operatorResolutionFlowWritePath === "/ops/api/events/reviews/{eventId}" &&
      value?.autoActionApplied === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      commonBoundary(value),
    `${caseId} transient operator resolution flow is missing from the authoritative API readback`);
  } else if (caseId === "UI-067") {
    const value = detail.actionReadinessChecklist;
    assert(value?.schema === "media-server.ops.v320-action-readiness-checklist.v1" &&
      typeof value?.readinessStatus === "string" && value.readinessStatus &&
      Array.isArray(value?.readinessBlockers) && value.readinessBlockers.length >= 1 &&
      Array.isArray(value?.checklistItems) && value.checklistItems.length >= 1 &&
      value?.ruleDraftRoute === "/ops/rules" &&
      value?.notificationDryRunRoute === "/ops/api/alerts/deliveries/dry-run" &&
      value?.manualApprovalRequired === true &&
      value?.autoActionApplied === false &&
      value?.autoActionWritePerformed === false &&
      value?.externalDeliveryPerformed === false &&
      value?.ruleDraftCreated === false &&
      value?.notificationSent === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      commonBoundary(value),
    `${caseId} transient action readiness checklist is missing from the authoritative API readback`);
  } else if (caseId === "UI-069") {
    const value = workspace.resolutionSearchMetricsSummary;
    assert(value?.schema === "media-server.ops.v320-resolution-search-metrics.v1" &&
      value?.itemCount >= 1 &&
      Array.isArray(value?.savedViews) && value.savedViews.length >= 1 &&
      value?.operationsMetricSummary?.matchedQueueCount >= 1 &&
      value?.savedViewsPersisted === false &&
      value?.savedViewWritePerformed === false &&
      value?.operationsMetricSummary?.metricWritePerformed === false &&
      value?.clientDigestChanged === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      commonBoundary(value),
    `${caseId} transient resolution search metrics is missing from the authoritative API readback`);
  } else if (caseId === "UI-070") {
    const value = detail.incidentSourceCorrelation;
    assert(value?.schema === "media-server.ops.v330-incident-source-correlation.v1" &&
      value?.eventId === detail.eventId && value?.sourceId === sourceId &&
      typeof value?.sourceCauseCategory === "string" && value.sourceCauseCategory &&
      typeof value?.resolutionClosureImpact === "string" && value.resolutionClosureImpact &&
      value?.sourceAuditRoute?.startsWith("/ops/sources#") &&
      value?.sourceRecheckRoute === "/ops/api/source-health" &&
      value?.resolutionDetailAttached === true &&
      value?.sourceReliabilityContextReused === true &&
      value?.sourceHealthAuditLinked === true &&
      value?.sourceRegistryWritePerformed === false &&
      value?.publishedViewWritePerformed === false &&
      value?.eventRecordWritePerformed === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      commonBoundary(value),
    `${caseId} transient incident source correlation is missing from the authoritative API readback`);
  } else if (caseId === "UI-071") {
    const value = detail.operatorRecheckRecoveryQueue;
    assert(value?.schema === "media-server.ops.v330-operator-recheck-recovery-queue.v1" &&
      value?.eventId === detail.eventId && value?.sourceId === sourceId &&
      value?.failedOnlyRecheck === true &&
      Array.isArray(value?.recoveryChecklist) && value.recoveryChecklist.length >= 1 &&
      value?.operatorNoteRoute === "/ops/api/events/reviews/{eventId}" &&
      value?.sourceRecheckRoute === "/ops/api/source-health" &&
      value?.operatorNoteLinked === true &&
      value?.recoveryQueueReadModelCreated === true &&
      value?.persistentRecoveryQueueCreated === false &&
      value?.recoveryQueueWritePerformed === false &&
      value?.sourceRegistryWritePerformed === false &&
      value?.eventRecordWritePerformed === false &&
      value?.autoRecoveryApplied === false &&
      value?.externalRecoveryPerformed === false &&
      value?.eventPostPayloadChanged === false &&
      value?.rtspOrWebrtcMediaPathChanged === false &&
      value?.viewerClientExposureAdded === false &&
      value?.sourceUrlExposed === false &&
      value?.rawJsonExposed === false &&
      value?.debugMaterialExposed === false,
    `${caseId} transient operator recheck recovery queue is missing from the authoritative API readback`);
  } else if (caseId === "UI-080") {
    const value = detail.incidentCommandHandoff;
    const summary = workspace.incidentCommandHandoffSummary;
    const boundary = value?.boundaries;
    assert(workspace?.incidentCommandHandoffImplemented === true &&
      value?.schema === "media-server.ops.v350-incident-command-handoff.v1" &&
      value?.eventId === detail.eventId && value?.sourceId === sourceId &&
      typeof value?.sourceCause === "string" && value.sourceCause &&
      typeof value?.continuityDrillCandidate === "string" && value.continuityDrillCandidate &&
      value?.commandPlanDraft === "/ops/api/live-operations/command-plan" &&
      typeof value?.operatorNextAction === "string" && value.operatorNextAction &&
      boundary?.opsOnly === true && boundary?.readOnly === true && boundary?.draftOnly === true &&
      boundary?.operatorApprovalRequired === true && boundary?.commandPlanExecuted === false &&
      boundary?.sourceRecheckExecuted === false && boundary?.recoveryExecuted === false &&
      boundary?.clientNoticeSent === false && boundary?.ruleFollowUpApplied === false &&
      boundary?.sourceRegistryWritePerformed === false && boundary?.publishedViewWritePerformed === false &&
      boundary?.ruleRegistryWritePerformed === false && boundary?.eventRecordWritePerformed === false &&
      boundary?.opsAuditWritePerformed === false && boundary?.viewerClientExposureAdded === false &&
      boundary?.rawLocatorExposedToClient === false && boundary?.credentialMaterialExposed === false &&
      boundary?.rawDiagnosticJsonIncluded === false && boundary?.eventRecordSchemaChanged === false &&
      boundary?.eventPostPayloadChanged === false && boundary?.webrtcDataChannelSchemaChanged === false &&
      boundary?.sseMetadataSchemaChanged === false && boundary?.wsMetadataSchemaChanged === false &&
      boundary?.rtspOrWebrtcMediaPathChanged === false && boundary?.ruleProfilePayloadChanged === false &&
      summary?.schema === "media-server.ops.v350-incident-command-handoff.v1" &&
      summary?.itemCount >= 1 && summary?.viewerClientExposureAdded === false &&
      summary?.sourceRegistryWritePerformed === false && summary?.eventRecordWritePerformed === false,
    `${caseId} transient incident command handoff is missing from the authoritative API readback`);
  } else {
    throw new Error(`${caseId} unsupported unified workspace runtime readback`);
  }
  return { itemCount: workspace.itemCount };
}

async function validateOpsSourcesReadback(caseId, requestEndpoint, item, context) {
  const read = async route => requestEndpoint("GET", route, null, item, context, [200]);
  const commonBoundary = value => value?.opsOnly === true && value?.readOnly === true &&
    value?.sourceRegistryWritePerformed === false && value?.publishedViewWritePerformed === false &&
    value?.automaticRecoveryPerformed === false && value?.viewerClientExposureAdded === false &&
    value?.rawLocatorExposedToClient === false && value?.credentialMaterialExposed === false &&
    value?.eventRecordSchemaChanged === false && value?.eventPostPayloadChanged === false &&
    value?.webrtcDataChannelSchemaChanged === false && value?.sseMetadataSchemaChanged === false &&
    value?.wsMetadataSchemaChanged === false && value?.rtspOrWebrtcMediaPathChanged === false &&
    value?.ruleProfilePayloadChanged === false;
  if (caseId === "UI-073") {
    const response = await read("/ops/api/source-registry/reliability-search-metrics");
    const value = response.json;
    assert(value?.ok === true && value?.schema === "media-server.ops.v330-source-reliability-search-metrics.v1" &&
      Array.isArray(value?.sourceHealthFilters) && value.sourceHealthFilters.length >= 1 &&
      Array.isArray(value?.savedReliabilityViews) && value.savedReliabilityViews.length >= 1 &&
      Array.isArray(value?.sourceReliabilitySearchResults) && value.sourceReliabilitySearchResults.length >= 1 &&
      value?.sourceReliabilitySearchMetricsSummary?.sourceCount >= 1 &&
      value?.boundaries?.savedViewsPersisted === false && value?.boundaries?.savedViewWritePerformed === false &&
      commonBoundary(value?.boundaries),
    `${caseId} source reliability search metrics are missing from the authoritative API readback`);
    return { status: response.status, matchedFixture: true, itemCount: value.sourceReliabilitySearchResults.length };
  }
  if (caseId === "UI-074") {
    const response = await read("/ops/api/source-registry/backup-recovery-handoff");
    const value = response.json;
    assert(value?.ok === true && value?.schema === "media-server.ops.v330-backup-recovery-source-handoff.v1" &&
      Array.isArray(value?.sourceHandoffInputs) && value.sourceHandoffInputs.length >= 1 &&
      Array.isArray(value?.recoveryValidationPlan) && value.recoveryValidationPlan.length >= 1 &&
      value?.backupRecoverySourceHandoffSummary?.sourceCount >= 1 &&
      value?.boundaries?.sourceHealthSnapshotPersisted === false &&
      value?.boundaries?.recoveryValidationPlanPersisted === false &&
      value?.boundaries?.realBackupPerformed === false && value?.boundaries?.productionRestorePerformed === false &&
      commonBoundary(value?.boundaries),
    `${caseId} backup recovery source handoff is missing from the authoritative API readback`);
    return { status: response.status, matchedFixture: true, itemCount: value.sourceHandoffInputs.length };
  }
  const [contractResponse, packageResponse, driftResponse] = await Promise.all([
    read("/ops/api/source-registry/continuity-drill/contract"),
    read("/ops/api/source-registry/recovery-candidate-package"),
    read("/ops/api/source-registry/source-health-replay-drift-diff"),
  ]);
  const contract = contractResponse.json;
  const candidatePackage = packageResponse.json;
  const drift = driftResponse.json;
  assert(contract?.ok === true && contract?.schema === "media-server.ops.v340-continuity-drill-contract.v1" &&
    Array.isArray(contract?.v330HandoffInputs) && contract.v330HandoffInputs.length >= 1 &&
    contract?.drillBoundaries?.noWrite === true && contract?.drillBoundaries?.noSecret === true &&
    commonBoundary(contract?.drillBoundaries) &&
    candidatePackage?.ok === true && candidatePackage?.schema === "media-server.ops.v340-recovery-candidate-package.v1" &&
    Array.isArray(candidatePackage?.recoveryCandidates) && candidatePackage.recoveryCandidates.length >= 1 &&
    candidatePackage?.recoveryCandidatePackageSummary?.candidateCount >= 1 &&
    candidatePackage?.redactionPolicy?.sourceLocatorIncluded === false &&
    candidatePackage?.redactionPolicy?.credentialMaterialIncluded === false &&
    commonBoundary(candidatePackage?.boundaries) &&
    drift?.ok === true && drift?.schema === "media-server.ops.v340-source-health-replay-drift-diff.v1" &&
    Array.isArray(drift?.sourceHealthReplayDriftItems) && drift.sourceHealthReplayDriftItems.length >= 1 &&
    drift?.sourceHealthReplayDriftDiffSummary?.sourceCount >= 1 && commonBoundary(drift?.boundaries),
  `${caseId} continuity drill workspace inputs are missing from the authoritative API readback`);
  return {
    status: [contractResponse.status, packageResponse.status, driftResponse.status].join("/"),
    matchedFixture: true,
    itemCount: candidatePackage.recoveryCandidates.length,
  };
}

async function validateV360SimulationReadback(caseId, requestEndpoint, item, context) {
  const read = async route => requestEndpoint("GET", route, null, item, context, [200]);
  const noMutationBoundary = boundary => boundary?.opsOnly === true && boundary?.readOnly === true &&
    boundary?.sourceRegistryWritePerformed === false && boundary?.publishedViewWritePerformed === false &&
    boundary?.ruleRegistryWritePerformed === false && boundary?.eventRecordWritePerformed === false &&
    boundary?.opsAuditWritePerformed === false && boundary?.clientNoticeSent === false &&
    boundary?.eventPostPayloadChanged === false && boundary?.eventRecordSchemaChanged === false &&
    boundary?.webrtcDataChannelSchemaChanged === false && boundary?.sseMetadataSchemaChanged === false &&
    boundary?.wsMetadataSchemaChanged === false && boundary?.rtspOrWebrtcMediaPathChanged === false &&
    boundary?.ruleProfilePayloadChanged === false;

  if (caseId === "UI-089") {
    const response = await read("/ops/api/live-operations/simulation/run-ledger");
    const value = response.json;
    assert(value?.ok === true && value?.schema === "media-server.ops.v360-simulation-run-ledger.v1" &&
      Array.isArray(value?.simulationRunLedgerEntries) && value.simulationRunLedgerEntries.length >= 1 &&
      value.simulationRunLedgerEntries.some(entry => typeof entry?.simulationRunId === "string" &&
        entry.simulationRunId && typeof entry?.inputRef === "string" && entry.inputRef &&
        typeof entry?.resultDiff === "string" && entry.resultDiff &&
        typeof entry?.operatorNote === "string" && entry.operatorNote && entry?.readOnly === true) &&
      value?.simulationRunLedgerSummary?.runCount >= 1 &&
      value?.boundaries?.appendOnlyLedgerProjection === true &&
      value?.boundaries?.simulationRunPersisted === false &&
      value?.boundaries?.simulationRunExecuted === false &&
      value?.boundaries?.operatorNoteWritePerformed === false &&
      value?.boundaries?.resultDiffPersisted === false && noMutationBoundary(value?.boundaries),
    `${caseId} simulation run ledger is missing from the authoritative API readback`);
    return { status: response.status, matchedFixture: true, itemCount: value.simulationRunLedgerEntries.length };
  }

  if (caseId === "UI-090") {
    const response = await read("/ops/api/live-operations/simulation/client-notice-preview");
    const value = response.json;
    assert(value?.ok === true && value?.schema === "media-server.ops.v360-client-notice-preview.v1" &&
      value?.viewerSafeClientNoticePreview === true &&
      Array.isArray(value?.clientNoticePreviewItems) && value.clientNoticePreviewItems.length >= 1 &&
      value.clientNoticePreviewItems.every(entry => entry?.viewerSafe === true &&
        entry?.deliveryState === "preview-only" && typeof entry?.noticeStatus === "string" &&
        entry.noticeStatus && typeof entry?.viewerSafeTitle === "string" && entry.viewerSafeTitle) &&
      value?.deliveryPolicy?.deliveryState === "preview-only" && value?.deliveryPolicy?.actualSend === "not-run" &&
      value?.boundaries?.viewerSafe === true && value?.boundaries?.previewOnly === true &&
      value?.boundaries?.clientNoticePersisted === false &&
      value?.boundaries?.viewerClientPayloadChanged === false &&
      value?.boundaries?.sourceUrlIncluded === false && value?.boundaries?.rawLocatorIncluded === false &&
      value?.boundaries?.rawJsonIncluded === false && value?.boundaries?.debugMaterialIncluded === false &&
      value?.boundaries?.credentialMaterialIncluded === false &&
      value?.boundaries?.sourceRegistryWritePerformed === false &&
      value?.boundaries?.publishedViewWritePerformed === false &&
      value?.boundaries?.eventRecordWritePerformed === false &&
      value?.boundaries?.opsAuditWritePerformed === false &&
      value?.boundaries?.eventPostPayloadChanged === false &&
      value?.boundaries?.eventRecordSchemaChanged === false &&
      value?.boundaries?.webrtcDataChannelSchemaChanged === false &&
      value?.boundaries?.sseMetadataSchemaChanged === false &&
      value?.boundaries?.wsMetadataSchemaChanged === false &&
      value?.boundaries?.rtspOrWebrtcMediaPathChanged === false &&
      value?.boundaries?.ruleProfilePayloadChanged === false,
    `${caseId} client notice preview is missing from the authoritative API readback`);
    return { status: response.status, matchedFixture: true, itemCount: value.clientNoticePreviewItems.length };
  }

  if (caseId === "UI-091") {
    const response = await read("/ops/api/live-operations/simulation/rule-va-what-if-replay-pack");
    const value = response.json;
    assert(value?.ok === true && value?.schema === "media-server.ops.v360-rule-va-what-if-replay-pack.v1" &&
      value?.replayPolicy?.whatIfOnly === true &&
      Array.isArray(value?.whatIfReplayCandidates) && value.whatIfReplayCandidates.length >= 1 &&
      value.whatIfReplayCandidates.every(entry => entry?.readOnly === true &&
        typeof entry?.ruleThresholdCandidate === "string" && entry.ruleThresholdCandidate &&
        typeof entry?.presetCandidate === "string" && entry.presetCandidate &&
        typeof entry?.scenarioCandidate === "string" && entry.scenarioCandidate &&
        typeof entry?.eventRecordRef === "string" && entry.eventRecordRef &&
        typeof entry?.whatIfResultDelta === "string" && entry.whatIfResultDelta) &&
      value?.boundaries?.whatIfOnly === true && value?.boundaries?.ruleThresholdApplied === false &&
      value?.boundaries?.presetApplied === false && value?.boundaries?.scenarioApplied === false &&
      value?.boundaries?.viewerClientExposureAdded === false &&
      value?.boundaries?.rawDiagnosticJsonIncluded === false &&
      value?.boundaries?.ruleRegistryWritePerformed === false &&
      value?.boundaries?.eventRecordWritePerformed === false &&
      value?.boundaries?.eventPostPayloadChanged === false &&
      value?.boundaries?.eventRecordSchemaChanged === false &&
      value?.boundaries?.webrtcDataChannelSchemaChanged === false &&
      value?.boundaries?.sseMetadataSchemaChanged === false &&
      value?.boundaries?.wsMetadataSchemaChanged === false &&
      value?.boundaries?.rtspOrWebrtcMediaPathChanged === false &&
      value?.boundaries?.clientNoticeSent === false,
    `${caseId} Rule/VA what-if replay pack is missing from the authoritative API readback`);
    return { status: response.status, matchedFixture: true, itemCount: value.whatIfReplayCandidates.length };
  }

  const routes = [
    "/ops/api/live-operations/simulation/input-pack",
    "/ops/api/live-operations/simulation/run-contract",
    "/ops/api/live-operations/simulation/command-plan-dry-run",
    "/ops/api/live-operations/simulation/impact-diff",
    "/ops/api/live-operations/simulation/safe-apply-readiness",
  ];
  const responses = await Promise.all(routes.map(read));
  const [inputPack, runContract, dryRun, impactDiff, readiness] = responses.map(response => response.json);
  assert(inputPack?.ok === true && inputPack?.schema === "media-server.ops.v360-simulation-input-pack.v1" &&
    Array.isArray(inputPack?.simulationInputPackItems) && inputPack.simulationInputPackItems.length >= 1 &&
    inputPack?.boundaries?.readOnly === true &&
    runContract?.ok === true && runContract?.schema === "media-server.ops.v360-simulation-run-contract.v1" &&
    Array.isArray(runContract?.simulationRunSchema?.simulationRouteFamily) &&
    runContract.simulationRunSchema.simulationRouteFamily.length >= routes.length &&
    runContract?.simulationResultEnvelope?.resultStatus === "not-run" &&
    runContract?.boundaries?.simulationRunExecuted === false &&
    dryRun?.ok === true && dryRun?.schema === "media-server.ops.v360-command-plan-dry-run.v1" &&
    Array.isArray(dryRun?.commandPlanDryRunResults) && dryRun.commandPlanDryRunResults.length >= 1 &&
    dryRun?.boundaries?.commandPlanExecuted === false &&
    impactDiff?.ok === true && impactDiff?.schema === "media-server.ops.v360-source-rule-impact-diff.v1" &&
    Array.isArray(impactDiff?.sourceRuleImpactDiffs) && impactDiff.sourceRuleImpactDiffs.length >= 1 &&
    impactDiff?.boundaries?.sourceChangeApplied === false &&
    readiness?.ok === true && readiness?.schema === "media-server.ops.v360-safe-apply-readiness.v1" &&
    Array.isArray(readiness?.safeApplyReadinessItems) && readiness.safeApplyReadinessItems.length >= 1 &&
    readiness?.boundaries?.safeApplyPerformed === false && readiness?.boundaries?.clientNoticeSent === false,
  `${caseId} simulation workspace core read models are missing from the authoritative API readback`);
  return {
    status: responses.map(response => response.status).join("/"),
    matchedFixture: true,
    itemCount: inputPack.simulationInputPackItems.length + dryRun.commandPlanDryRunResults.length +
      impactDiff.sourceRuleImpactDiffs.length + readiness.safeApplyReadinessItems.length,
  };
}

async function validateV390Ui092To105Readback(
  caseId,
  requestEndpoint,
  item,
  context,
  descriptor,
) {
  const read = async route => requestEndpoint("GET", route, null, item, context, [200]);
  const assertBoundary = (value, { truthy = [], falsy = [] }, label) => {
    for (const field of truthy) {
      assert(value?.boundaries?.[field] === true, `${caseId} ${label} boundary ${field}=true missing`);
    }
    for (const field of falsy) {
      assert(value?.boundaries?.[field] === false, `${caseId} ${label} boundary ${field}=false missing`);
    }
  };
  const assertModel = (value, schema, arrayField, boundary, label) => {
    assert(value?.ok === true && value?.schema === schema &&
      Array.isArray(value?.[arrayField]) && value[arrayField].length >= 1,
    `${caseId} ${label} schema or non-empty read model is missing`);
    assertBoundary(value, boundary, label);
    return value[arrayField].length;
  };
  const protocolFalse = [
    "eventPostPayloadChanged",
    "webrtcDataChannelSchemaChanged",
    "sseMetadataSchemaChanged",
    "wsMetadataSchemaChanged",
    "rtspOrWebrtcMediaPathChanged",
  ];

  const singleModels = {
    "UI-092": {
      route: "/ops/api/live-operations/simulation/export-bundle",
      schema: "media-server.ops.v360-simulation-export-bundle.v1",
      array: "simulationExportBundleItems",
      truthy: ["readOnly", "releaseSafe", "redacted"],
      falsy: ["artifactExportExecuted", "bundlePersisted", "fileWritePerformed", "handoffWritePerformed", "simulationRunPersisted", "simulationRunExecuted", "clientNoticeSent", ...protocolFalse],
    },
    "UI-093": {
      route: "/ops/api/live-operations/simulation/field-evidence-adapter",
      schema: "media-server.ops.v360-field-evidence-simulation-adapter.v1",
      array: "fieldEvidenceSimulationAdapters",
      truthy: ["conditionalNotRunEvidence"],
      falsy: ["fieldEvidencePersisted", "fieldEvidenceWritePerformed", "fieldSmokeExecuted", "endpointProbePerformed", "credentialProbePerformed", "onvifDeviceContacted", "externalWhepTurnContacted", "cloudProviderContacted", "vlmProviderCalled", "simulationRunExecuted", "artifactExportExecuted", ...protocolFalse],
    },
    "UI-094": {
      route: "/ops/api/live-operations/simulation/vlm-assisted-explanation",
      schema: "media-server.ops.v360-vlm-assisted-simulation-explanation.v1",
      array: "vlmAssistedSimulationExplanations",
      truthy: ["defaultOff", "runtimeOptInRequired"],
      falsy: ["defaultEnabled", "vlmProviderCallPerformed", "vlmRuntimeCallPerformed", "simulationRunPersisted", "simulationRunExecuted", "fieldSmokeExecuted", "clientNoticeSent", ...protocolFalse],
    },
    "UI-096": {
      route: "/ops/api/site-operations/client-notice-by-site-view-group",
      schema: "media-server.ops.v370-client-notice-by-site-view-group.v1",
      array: "clientNoticeBySiteViewGroupItems",
      truthy: ["previewOnly", "siteViewGroupScoped"],
      falsy: ["clientNoticeSent", "clientNoticePersisted", "viewerClientPayloadChanged", "sourceRegistryWritePerformed", "publishedViewWritePerformed", "ruleRegistryWritePerformed", "eventRecordWritePerformed", "opsAuditWritePerformed", ...protocolFalse],
    },
    "UI-097": {
      route: "/ops/api/site-operations/rule-va-what-if-by-site",
      schema: "media-server.ops.v370-rule-va-what-if-by-site.v1",
      array: "ruleVaWhatIfBySiteItems",
      truthy: ["whatIfOnly", "siteScoped"],
      falsy: ["ruleRegistryWritePerformed", "ruleThresholdApplied", "presetApplied", "scenarioApplied", "eventRecordWritePerformed", "opsAuditWritePerformed", "simulationRunExecuted", "safeApplyPerformed", "clientNoticeSent", "viewerClientPayloadChanged", ...protocolFalse],
    },
    "UI-098": {
      route: "/ops/api/site-operations/field-evidence-attachment",
      schema: "media-server.ops.v370-field-evidence-attachment.v1",
      array: "fieldEvidenceAttachments",
      truthy: ["attachmentOnly", "conditionalNotRunOnly"],
      falsy: ["fieldSmokeExecuted", "endpointProbePerformed", "credentialProbePerformed", "providerCallPerformed", "sourceRegistryWritePerformed", "runbookInstancePersisted", "approvalTicketWritePerformed", "eventRecordWritePerformed", "clientNoticeSent", "viewerClientPayloadChanged", ...protocolFalse],
    },
    "UI-099": {
      route: "/ops/api/site-operations/limited-safe-execution-pilot",
      schema: "media-server.ops.v370-limited-safe-execution-pilot.v1",
      array: "limitedSafeExecutionPilotActions",
      truthy: ["executionPilotOnly", "lowestRiskOnly", "approvalGateRequired"],
      falsy: ["pilotExecutionPerformed", "sourceRecheckExecuted", "noticeQueueWritePerformed", "clientNoticeSent", "runbookInstancePersisted", "approvalTicketWritePerformed", "sourceRegistryWritePerformed", "eventRecordWritePerformed", "fieldSmokeExecuted", "endpointProbePerformed", ...protocolFalse],
    },
    "UI-100": {
      route: "/ops/api/site-operations/outcome-reconciliation",
      schema: "media-server.ops.v370-outcome-reconciliation.v1",
      array: "outcomeReconciliationItems",
      truthy: ["outcomeReconciliationOnly", "preSimulationCompared", "postExecutionCompared"],
      falsy: ["executionObserved", "pilotExecutionPerformed", "sourceRecheckExecuted", "noticeQueueWritePerformed", "clientNoticeSent", "sourceRegistryWritePerformed", "publishedViewWritePerformed", "eventRecordWritePerformed", "opsAuditWritePerformed", "viewerClientPayloadChanged", ...protocolFalse],
    },
    "UI-101": {
      route: "/ops/api/site-operations/export-handoff-bundle",
      schema: "media-server.ops.v370-export-handoff-bundle.v1",
      array: "exportHandoffBundleItems",
      truthy: ["releaseSafe", "redacted", "exportHandoffOnly"],
      falsy: ["artifactExportExecuted", "bundlePersisted", "fileWritePerformed", "handoffWritePerformed", "pilotExecutionPerformed", "sourceRecheckExecuted", "noticeQueueWritePerformed", "clientNoticeSent", "fieldSmokeExecuted", "endpointProbePerformed", "sourceRegistryWritePerformed", "eventRecordWritePerformed", ...protocolFalse],
    },
    "UI-104": {
      route: "/ops/api/actions/outcome-reconciliation",
      schema: "media-server.ops.v380-outcome-observer-reconciliation.v1",
      array: "outcomeObserverItems",
      truthy: ["outcomeObserverOnly", "readinessCompared", "candidateCompared", "observedOutcomeCompared"],
      falsy: ["executionObserved", "actionExecutionPerformed", "sourceRecheckExecuted", "clientNoticeSent", "noticeQueueWritePerformed", "ruleApplyPerformed", "ruleRegistryWritePerformed", "eventRecordWritePerformed", "actionResultPersisted", "viewerClientPayloadChanged", ...protocolFalse],
    },
    "UI-105": {
      route: "/ops/api/actions/receipt-bundle",
      schema: "media-server.ops.v380-action-receipt-bundle.v1",
      array: "receiptBundleItems",
      truthy: ["receiptBundleOnly", "redacted", "releaseSafe", "handoffMapOnly"],
      falsy: ["bundlePersisted", "artifactFileWritePerformed", "handoffWritePerformed", "actionExecutionPerformed", "sourceRecheckExecuted", "clientNoticeSent", "noticeQueueWritePerformed", "ruleApplyPerformed", "ruleRegistryWritePerformed", "eventRecordWritePerformed", "actionResultPersisted", "viewerClientPayloadChanged", "rawLocatorIncluded", "credentialMaterialIncluded", "rawDiagnosticJsonIncluded", ...protocolFalse],
    },
  };
  if (singleModels[caseId]) {
    const model = singleModels[caseId];
    const response = await read(model.route);
    const itemCount = assertModel(response.json, model.schema, model.array, model, model.route);
    if(caseId==="UI-093"){
      // DOM과 별도로 조회한 원래 공급자별 응답에서 공개된 표시 필드만 남긴다.
      context.providerReadback={path:model.route,status:response.status,responseSha256:sha256Text(response.text),
        items:response.json[model.array].map(({adapterId,bridgeKind,executionStatus,conditionalNotRunEvidence,
          simulationReadinessBlockerRef,notRunReason,conditionRefs})=>({adapterId,bridgeKind,executionStatus,
          conditionalNotRunEvidence,simulationReadinessBlockerRef,notRunReason,conditionRefs}))};
    }
    return { status: response.status, matchedFixture: true, itemCount };
  }

  if (caseId === "UI-095") {
    const models = [
      ["/ops/api/site-operations/source-registry-projection", "media-server.ops.v370-site-aware-source-registry-projection.v1", "siteRegistryProjection", ["sourceRegistryWritePerformed", "publishedViewWritePerformed"]],
      ["/ops/api/site-operations/health-rollup", "media-server.ops.v370-site-health-rollup.v1", "siteHealthRollup", ["sourceHealthPersisted", "automaticRecoveryPerformed", "fieldSmokeExecuted"]],
      ["/ops/api/site-operations/impact-graph", "media-server.ops.v370-site-impact-graph.v1", "siteImpactGraphNodes", ["sourceRegistryWritePerformed", "publishedViewWritePerformed", "eventRecordWritePerformed", "opsAuditWritePerformed"]],
      ["/ops/api/site-operations/runbook-instance-ledger", "media-server.ops.v370-runbook-instance-ledger.v1", "runbookInstanceLedgerEntries", ["runbookInstancePersisted", "operatorNoteWritePerformed", "resultDiffPersisted", "eventRecordWritePerformed", "clientNoticeSent"]],
      ["/ops/api/site-operations/approval-ticket-workflow", "media-server.ops.v370-approval-ticket-workflow.v1", "approvalTicketWorkflowItems", ["approvalTicketWritePerformed", "approvalDecisionPersisted", "operatorNoteWritePerformed", "eventRecordWritePerformed", "clientNoticeSent"]],
    ];
    const responses = await Promise.all(models.map(model => read(model[0])));
    let itemCount = 0;
    responses.forEach((response, index) => {
      const [route, schema, arrayField, falsy] = models[index];
      itemCount += assertModel(response.json, schema, arrayField, { falsy }, route);
    });
    return { status: responses.map(response => response.status).join("/"), matchedFixture: true, itemCount };
  }

  if (caseId === "UI-102") {
    const models = [
      ["/ops/api/actions/capability-contract", "media-server.ops.v380-action-capability-contract.v1", "allowedActionCatalog", ["actionExecutionPerformed"]],
      ["/ops/api/actions/request-ledger", "media-server.ops.v380-action-request-ledger-contract.v1", "ledgerFields", ["requestWritePerformed", "actionRequestPersisted", "actionExecutionPerformed"]],
      ["/ops/api/actions/approval-decision-gate", "media-server.ops.v380-approval-decision-gate.v1", "decisionStates", ["decisionWritePerformed", "approvalDecisionPersisted", "actionExecutionPerformed"]],
      ["/ops/api/actions/readiness-preflight", "media-server.ops.v380-action-readiness-preflight.v1", "preflightBlockers", ["readinessCheckExecuted", "readinessResultPersisted", "actionExecutionPerformed"]],
      ["/ops/api/actions/source-recheck-pilot", "media-server.ops.v380-source-recheck-action-pilot.v1", "pilotCandidate", ["sourceRecheckExecuted", "sourceHealthWritePerformed", "actionExecutionPerformed"]],
      ["/ops/api/actions/client-notice-draft-queue", "media-server.ops.v380-client-notice-draft-queue.v1", "viewerSafeNoticeDrafts", ["noticeDraftPersisted", "clientNoticeSent", "noticeQueueWritePerformed"]],
      ["/ops/api/actions/rule-draft-package", "media-server.ops.v380-rule-draft-action-package.v1", "draftPackage", ["ruleDraftPersisted", "ruleApplyPerformed", "scenarioApplyPerformed", "ruleRegistryWritePerformed", "profileRegistryWritePerformed"]],
    ];
    const responses = await Promise.all(models.map(model => read(model[0])));
    let itemCount = 0;
    responses.forEach((response, index) => {
      const [route, schema, arrayField, falsy] = models[index];
      itemCount += assertModel(response.json, schema, arrayField, { falsy }, route);
    });
    return { status: responses.map(response => response.status).join("/"), matchedFixture: true, itemCount };
  }

  const viewId = descriptor?.auth?.defaultViewId || "9001";
  const response = await read(`/client/api/views/${encodeURIComponent(viewId)}/events?limit=6`);
  const preview = response.json?.events?.clientActionNoticePreview;
  assert(response.json?.ok === true && response.json?.view?.viewId === viewId &&
    preview?.schema === "media-server.client.v380-action-notice-preview.v1" &&
    preview?.provided === true && preview?.viewerSafeActionNoticePreview === true &&
    preview?.viewerSafe === true && preview?.previewOnly === true &&
    preview?.statusTimelineOnly === true && preview?.publishedViewScoped === true &&
    preview?.itemCount === 1 && Array.isArray(preview?.noticeItems) && preview.noticeItems.length === 1 &&
    typeof preview.noticeItems[0]?.viewerSafeTitle === "string" && preview.noticeItems[0].viewerSafeTitle &&
    typeof preview.noticeItems[0]?.viewerSafeBody === "string" && preview.noticeItems[0].viewerSafeBody &&
    ["maintenance", "degraded", "recovering", "available"].includes(preview.noticeItems[0]?.noticeStatus) &&
    preview?.operatorOnlyBlockerDetailIncluded === false &&
    preview?.approvalDecisionDetailIncluded === false && preview?.readinessBlockerDetailIncluded === false &&
    preview?.sourceUrlIncluded === false && preview?.rawLocatorIncluded === false &&
    preview?.credentialMaterialIncluded === false && preview?.actionControlsIncluded === false &&
    preview?.actionExecutionPerformed === false && preview?.clientNoticeSent === false &&
    preview?.noticeDraftPersisted === false && preview?.noticeQueueWritePerformed === false &&
    preview?.eventRecordWritePerformed === false && preview?.eventPostPayloadChanged === false &&
    preview?.eventSchemaChanged === false && preview?.rtspOrWebrtcMediaPathChanged === false,
  `${caseId} viewer-safe action notice preview is missing from the authoritative API readback`);
  return { status: response.status, matchedFixture: true, itemCount: preview.itemCount };
}

function caseNeedsRuntimeOwner(item) {
  const exactSpec = exactRuntimeOracleFor(item.caseId);
  return scopeScreens.has(item.caseId) || panelSeeds.has(item.caseId) || resolutionScreens.has(item.caseId) || Boolean(exactSpec?.seed || exactSpec?.setup?.fixtures?.length || ruleControlFixture(item.caseId,item)) || ["RULE-103", "RULE-104", "RULE-111", "SAFE-038", "UI-036", "UI-046", "UI-052", "UI-053", "UI-064", "UI-065", "UI-066", "UI-067", "UI-068", "UI-069", "UI-070", "UI-071", "UI-072", "UI-073", "UI-074", "UI-075", "UI-080", "UI-088", "UI-089", "UI-090", "UI-091", "UI-092", "UI-093", "UI-094", "UI-095", "UI-096", "UI-097", "UI-098", "UI-099", "UI-100", "UI-101", "UI-102", "UI-103", "UI-104", "UI-105"].includes(item.caseId) ||
    (item.workflow.inputs || []).some(input => input.kind === "rejected-endpoint-fixture") ||
    (item.workflow.inputs || []).some(input => input.kind === "exact-runtime-fixture") ||
    (item.workflow.setup || []).some(setup => setup.kind === "bind-action-role-session" ||
    (setup.kind === "seed-reviewed-state" && setup.persistedMutation === true)) ||
    JSON.stringify(item.workflow.inputs || []).includes("secretRef") ||
    (item.workflow.cleanup || []).some(cleanup => ["restore-fixture-state", "delete-created-fixture"].includes(cleanup.kind));
}

function reviewedFixtureId(item) {
  return (item.workflow.setup || []).find(setup => setup.kind === "seed-reviewed-state")?.fixtureId || `${item.caseId.toLowerCase()}-fixture`;
}

function actionRoleFor(item) {
  return (item.workflow.setup || []).find(setup => setup.kind === "bind-action-role-session")?.accountRole || "";
}

function snapshotStateFiles(files) {
  return files.map(filePath => {
    const resolved = path.resolve(filePath);
    const exists = fs.existsSync(resolved);
    return {
      path: resolved,
      exists,
      mode: exists ? fs.statSync(resolved).mode & 0o777 : 0o600,
      bytes: exists ? fs.readFileSync(resolved).toString("base64") : "",
    };
  });
}

function restoreStateFiles(snapshots) {
  for (const snapshot of snapshots) {
    fs.mkdirSync(path.dirname(snapshot.path), { recursive: true });
    if (!snapshot.exists) {
      fs.rmSync(snapshot.path, { force: true });
      continue;
    }
    const temporary = `${snapshot.path}.v390-runtime-${process.pid}.tmp`;
    fs.writeFileSync(temporary, Buffer.from(snapshot.bytes, "base64"), { mode: snapshot.mode });
    fs.renameSync(temporary, snapshot.path);
    fs.chmodSync(snapshot.path, snapshot.mode);
  }
}

// 자동 ID를 준비하는 동안에는 두 저장소에 쓰지 않는다. 선점된 파일은 복원하지 않고 차이를 실패로 남긴다.
export function restorePreparationFailure(snapshots, generated, registry) {
  const source = generated ? "prepare-failure-registry-readback" : "prepare-failure-file-snapshot-restore";
  let owned = snapshots;
  if (generated) {
    if (!registry?.sources || !registry?.views) return { status:"FAIL", source };
    const protectedPaths = new Set([path.resolve(registry.sources), path.resolve(registry.views)]);
    owned = snapshots.filter(row => !protectedPaths.has(row.path));
    if (protectedPaths.size !== 2 || ![...protectedPaths].every(file => snapshots.some(row => row.path === file))) {
      return { status:"FAIL", source };
    }
  }
  restoreStateFiles(owned);
  return { status:stateFilesEqual(snapshots) ? "PASS" : "FAIL", source };
}

function stateFilesEqual(snapshots) {
  return snapshots.every(snapshot => {
    return stateSnapshotEqual(snapshot);
  });
}

function stateSnapshotEqual(snapshot) {
  if (fs.existsSync(snapshot.path) !== snapshot.exists) return false;
  if (!snapshot.exists) return true;
  return fs.readFileSync(snapshot.path).toString("base64") === snapshot.bytes;
}

function sha256FileOrMissing(filePath) {
  const value = filePath && fs.existsSync(filePath)
    ? fs.readFileSync(filePath)
    : Buffer.from("missing", "utf8");
  return crypto.createHash("sha256").update(value).digest("hex");
}

function readUsersState(usersFile) {
  assert(usersFile && fs.existsSync(usersFile), "authoritative users store is missing");
  const raw = fs.readFileSync(usersFile, "utf8");
  const parsed = JSON.parse(raw);
  return {
    raw,
    sha256: crypto.createHash("sha256").update(raw).digest("hex"),
    stableAuthSha256: stableUsersAuthSha256(usersFile),
    users: Array.isArray(parsed.users) ? parsed.users : [],
    invites: Array.isArray(parsed.invites) ? parsed.invites : [],
    accessRequests: Array.isArray(parsed.accessRequests) ? parsed.accessRequests : [],
  };
}

function stableUsersAuthSha256(usersFile) {
  if (!usersFile || !fs.existsSync(usersFile)) {
    return crypto.createHash("sha256").update("missing").digest("hex");
  }
  const parsed = JSON.parse(fs.readFileSync(usersFile, "utf8"));
  const normalized = structuredClone(parsed);
  for (const user of Array.isArray(normalized.users) ? normalized.users : []) {
    delete user.lastLoginAt;
    delete user.lastLoginIp;
  }
  return crypto.createHash("sha256").update(stableJson(normalized)).digest("hex");
}

async function observeBrowserWhoami(browser, caseId) {
  assert(browser?.evaluate, `${caseId} browser whoami readback adapter missing`);
  const principal = await evaluateRegisteredBrowserCallback(browser, "runtime.whoami");
  assert(principal && Number.isInteger(principal.status), `${caseId} browser whoami result invalid`);
  return principal;
}

function safePrincipal(value) {
  return {
    authenticated: value?.authenticated === true,
    username: typeof value?.username === "string" ? value.username : "",
    role: typeof value?.role === "string" ? value.role : "",
    scopes: Array.isArray(value?.scopes) ? value.scopes.map(item => String(item)) : [],
  };
}

async function observeBrowserRoleBoundary(browser) {
  return evaluateRegisteredBrowserCallback(browser, "runtime.role-boundary");
}

async function observeCurrentOpsUsersUi(browser, {
  sectionSelector,
  identity,
  forbiddenSecret = "",
} = {}) {
  assert(sectionSelector && identity, "ops users UI readback identity is incomplete");
  await browser.waitForSelector(`${sectionSelector} tr:has-text(${JSON.stringify(identity)})`);
  return evaluateRegisteredBrowserCallback(browser, "runtime.ops-users-dom", {
    selector: sectionSelector,
    expectedIdentity: identity,
    secret: forbiddenSecret,
  });
}

async function inspectOpsUsersUiWithLogin(browser, {
  caseId,
  username,
  password,
  sectionSelector,
  identity,
  returnPath,
} = {}) {
  assert(caseId && username && password && returnPath,
    "ops users isolated UI readback login binding is incomplete");
  browser.registerRuntimeSecret(password);
  let observation = null;
  try {
    const login = await evaluateRegisteredBrowserCallback(browser, "runtime.login", {
      username,
      password,
    });
    assert(login.status === 200 && login.pathname.startsWith("/ops/"),
      "ops users isolated UI readback login failed");
    const navigation = await browser.navigate("/ops/users", {
      invocationId: `${caseId}:form-readback-source-navigation`,
      kind: "form-readback-source-navigation",
    });
    assert(navigation.status === 200, "ops users isolated UI readback navigation failed");
    observation = await observeCurrentOpsUsersUi(browser, { sectionSelector, identity });
  } finally {
    await evaluateRegisteredBrowserCallback(browser, "runtime.logout");
    await browser.navigate(returnPath, {
      invocationId: `${caseId}:form-readback-restore-navigation`,
      kind: "form-readback-restore-navigation",
    });
  }
  return {
    ...observation,
    navigationLifecycle: {
      schema: "media-server.v390-ui-readback-navigation-declaration.v1",
      kind: "route-roundtrip",
      observationRoute: "/ops/users",
      restoreRoute: returnPath,
      invocationIds: [
        `${caseId}:form-readback-source-navigation`,
        `${caseId}:form-readback-restore-navigation`,
      ],
    },
  };
}

function objectHasAnyKey(value, forbidden) {
  if (Array.isArray(value)) return value.some(item => objectHasAnyKey(item, forbidden));
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, item]) =>
    forbidden.has(key) || objectHasAnyKey(item, forbidden));
}

function containsForbiddenAuthMaterial(value) {
  return objectHasAnyKey(value, new Set(["passwordHash", "passwordHistory", "tokenHash"]));
}

function fixturePayload(item, fixtureId, value) {
  const endpoint = item.workflow.productAction?.endpoint?.path || "";
  const base = { id: fixtureId, displayName: value.displayName || `REVIEW4 ${item.caseId} fixture`, enabled: true };
  if (endpoint.includes("/sources/")) return { ...base, sourceId: fixtureId, kind: "file", file: "sample_h264.mp4", tags: ["review4", "throwaway"] };
  if (endpoint.includes("/views/")) return { ...base, viewId: fixtureId, sourceId: "9001", allowedRuleIds: [], allowedOverlayModes: ["raw", "va-overlay"], showDashboard: true, showEvents: true, maxTiles: 1 };
  if (endpoint.includes("/vlm/profiles/")) {
    return {
      ...base,
      schema: "media-server.vlm-profile.v1",
      selectedOptionId: "local-qwen3-vl-8b",
      provider: "user-supplied-local-runtime",
      model: "Qwen/Qwen3-VL-8B-Instruct",
      runtime: "not-configured",
      privacyMode: "local-only",
      cloudOptInAcknowledged: false,
      promptProfile: { id: "event-review-default", version: "v1", language: "ko-en" },
      evaluation: {
        candidateId: "",
        expectedCatalogRevision: "",
        expectedProvenanceDigest: "",
      },
      activation: {
        enabled: false,
        status: "disabled",
        fallbackProfileId: "",
        disabledReason: "review4-runtime-fixture",
      },
      runtimeContract: {
        schema: "media-server.vlm-runtime-opt-in-contract.v1",
        targetStep: "V210-S01",
        mode: "disabled",
        status: "disabled",
        defaultEnabled: false,
        operatorOptInRequired: true,
        operatorOptInAcknowledged: false,
        runtimeCallAllowed: false,
        providerCallAllowed: false,
        providerFieldSmokeRequired: false,
        sideEffects: {
          runtimeVlmCallPerformed: false,
          cloudProviderApiCalled: false,
          modelArtifactDownloaded: false,
          modelArtifactBundled: false,
          credentialStored: false,
          sidecarStored: false,
          eventPostPayloadChanged: false,
          webrtcDataChannelSchemaChanged: false,
          sseMetadataSchemaChanged: false,
          wsMetadataSchemaChanged: false,
          rtspOrWebrtcMediaPathChanged: false,
          viewerClientExposureAdded: false,
        },
      },
      sourceStep: "V390-REVIEW4-65",
      storageScope: "profile-storage-only",
      contractInvariants: {
        runtimeVlmCallPerformed: false,
        sidecarStored: false,
        cloudProviderApiCalled: false,
        credentialStored: false,
        eventPostPayloadChanged: false,
        webrtcDataChannelSchemaChanged: false,
        sseMetadataSchemaChanged: false,
        wsMetadataSchemaChanged: false,
        rtspOrWebrtcMediaPathChanged: false,
        viewerClientExposureAdded: false,
      },
    };
  }
  if (endpoint.includes("/profiles/")) {
    return {
      ...base,
      name: base.displayName,
      detector: item.caseId === "RULE-026" ? "dummy" : "yolo",
      fps: 6,
      maxQueue: 1,
      confidence: 0.25,
      nms: 0.45,
      inputWidth: 640,
      inputHeight: 640,
      trackingClasses: ["person"],
      analysis: { classes: ["person"] },
    };
  }
  if (endpoint.includes("/va-rules/")) {
    const seedTrackingPolicy = {
      "RULE-034": { tracker: "lite", reid: "assist" },
      "RULE-035": { tracker: "kalman-lite", reid: "off" },
      "RULE-036": { tracker: "lite", reid: "off" },
      "RULE-037": { tracker: "lite", reid: "off" },
      "RULE-038": { tracker: "lite", reid: "assist" },
      "RULE-039": { tracker: "lite", reid: "off" },
    }[item.caseId] || { tracker: "lite", reid: "off" };
    return { ...base, name: base.displayName, source: { kind: "file", file: "sample_h264.mp4" }, analysis: { profileId: "9101", classes: ["person"], trackingPolicy: seedTrackingPolicy }, templateStart: { ruleId: "9201" }, event: { type: "presence", region: { type: "polygon", points: [[0,0],[1,0],[1,1],[0,1]] } }, priority: 1 };
  }
  if (endpoint.includes("/rules/")) {
    const seedType = item.caseId === "RULE-041" ? "enter" : "presence";
    return { ...base, name: base.displayName, ruleKind: "basic", analysis: { profileId: "9101", classes: ["person"], trackingPolicy: { tracker: "lite", reid: "off" } }, event: { type: seedType, region: { type: "polygon", points: [[0,0],[1,0],[1,1],[0,1]] } } };
  }
  if (endpoint.includes("/users")) return { username: fixtureId, displayName: base.displayName, role: "viewer", viewId: "9001", enabled: true };
  if (endpoint.includes("/events/reviews/")) return { eventId: fixtureId, reviewStatus: "pending", reviewNote: "review4 runtime baseline" };
  if (endpoint.includes("/onvif/channels/")) return { channelId: fixtureId, displayName: base.displayName, host: "127.0.0.1", port: 80, enabled: false };
  return base;
}

function buildOnvifPairPayload(item, fixtureId, value = {}) {
  const onvif = ["UI-109", "SRC-066"].includes(item.caseId);
  const kind = onvif ? "rtsp" : (value.kind || "file");
  const displayName = value.displayName || `REVIEW4 ${item.caseId} fixture`;
  const source = {
    sourceId: fixtureId,
    displayName,
    kind,
    enabled: true,
    tags: onvif ? ["onvif", "live", "review4"] : ["review4", "throwaway"],
    ownerGroup: "review4",
    site: "contract",
    group: "review4",
    floor: "",
    zone: "",
    ...(kind === "rtsp"
      ? { rtspUrl: `rtsp://127.0.0.1:${8554}/${fixtureId}` }
      : { file: value.file || "sample_h264.mp4" }),
  };
  const publishedView = {
    viewId: fixtureId,
    displayName,
    sourceId: fixtureId,
    defaultRuleId: "",
    allowedRuleIds: [],
    allowedOverlayModes: ["raw", "va-overlay", "va-rule"],
    showDashboard: true,
    showEvents: true,
    showMetadataSummary: true,
    clientGroups: [],
    maxTiles: 1,
    enabled: true,
  };
  return { source, publishedView };
}

function unwrapRecord(payload, fixtureId, matchFields = []) {
  if (payload === null || payload === undefined) return null;
  const matches = item => recordId(item) === fixtureId || matchFields.some(field => String(item?.[field] || "") === fixtureId);
  if (Array.isArray(payload)) return payload.find(matches) || null;
  for (const value of Object.values(payload)) {
    if (Array.isArray(value)) {
      const found = value.find(matches);
      if (found) return found;
    }
  }
  const direct = payload.source || payload.view || payload.profile || payload.rule || payload.vaRule || payload.user || payload.review || payload.channel;
  if (direct && typeof direct === "object") return direct;
  return recordId(payload) === fixtureId ? payload : null;
}

function recordId(value) {
  return String(value?.id || value?.sourceId || value?.viewId || value?.username || value?.eventId ||
    value?.channelId || value?.inviteId || value?.requestId || "");
}

export function selectEventReviewJoinedReview(payload, fixtureId) {
  const joined = eventReviewJoinedRows(payload, fixtureId);
  assert(joined.length === 1,
    `event review joined readback requires exactly one fixture row: ${joined.length}`);
  return joined[0].review;
}

export function selectEventReviewJoinedCleanupRecord(payload, fixtureId, {
  originalRecord,
} = {}) {
  assert(originalRecord === null ||
    (originalRecord && typeof originalRecord === "object" && !Array.isArray(originalRecord)),
  "event review cleanup original record binding is missing");
  const joined = eventReviewJoinedRows(payload, fixtureId);
  if (originalRecord === null) {
    assert(joined.length === 0,
      `event review cleanup expected the original absent state, found fixture rows: ${joined.length}`);
    return null;
  }
  assert(joined.length === 1,
    `event review cleanup requires exactly one original fixture row: ${joined.length}`);
  assert(stableJson(joined[0].review) === stableJson(originalRecord),
    "event review cleanup record differs from the captured original state");
  return joined[0].review;
}

function eventReviewJoinedRows(payload, fixtureId) {
  assert(typeof fixtureId === "string" && fixtureId.length > 0,
    "event review joined readback fixtureId is required");
  assert(payload && typeof payload === "object" && !Array.isArray(payload),
    "event review joined readback envelope must be an object");
  assert(payload.status === "ops-event-review-inbox" &&
    payload.schema === "media-server.ops.event-review-inbox.v1",
  "event review joined readback envelope contract mismatch");
  assert(Array.isArray(payload.records),
    "event review joined readback records are missing");

  const joined = [];
  for (const row of payload.records) {
    const eventId = String(row?.event?.eventId || "");
    const reviewEventId = String(row?.review?.eventId || "");
    if (eventId !== fixtureId && reviewEventId !== fixtureId) continue;
    assert(eventId === fixtureId && reviewEventId === fixtureId,
      "event review joined readback event/review identity mismatch");
    joined.push(row);
  }
  for (const row of joined) {
    assert(row?.review && typeof row.review === "object" &&
      !Array.isArray(row.review),
    "event review joined readback review record is missing");
  }
  return joined;
}

export function normalizeInviteSeedResponse(value, { username = "", viewId = "" } = {}) {
  assert(value && typeof value === "object", "runtime invite seed response must be an object");
  const invite = value.invite && typeof value.invite === "object" ? value.invite : value;
  assert(typeof invite.token === "string" && invite.token.length > 0,
    "runtime invite seed response did not contain invite.token");
  assert(typeof invite.setupUrl === "string" && invite.setupUrl.includes(encodeURIComponent(invite.token)),
    "runtime invite seed response did not bind setupUrl to the token");
  if (username) assert(invite.username === username, "runtime invite seed username mismatch");
  if (viewId) assert(invite.viewId === viewId, "runtime invite seed viewId mismatch");
  return invite;
}

export function seedExactAccessRequestFixture(usersFile, {
  requestId,
  username,
  displayName,
  contact,
  reason,
  viewId,
} = {}) {
  assert(usersFile && fs.existsSync(usersFile), "runtime auth users file is unavailable");
  assert(requestId && username, "runtime exact access-request identity is required");
  const store = readJson(usersFile);
  store.users = Array.isArray(store.users) ? store.users : [];
  store.invites = Array.isArray(store.invites) ? store.invites : [];
  store.accessRequests = Array.isArray(store.accessRequests) ? store.accessRequests : [];
  store.accessRequests = store.accessRequests.filter(item =>
    item?.requestId !== requestId && item?.username !== username);
  const record = {
    requestId,
    username,
    displayName: displayName || username,
    contact: contact || "",
    reason: reason || "v390 exact runtime fixture",
    viewId: viewId || "",
    status: "pending",
    createdAt: new Date().toISOString(),
    decidedAt: "",
    decidedBy: "",
    inviteId: "",
  };
  store.accessRequests.push(record);
  writePrivateJson(usersFile, store);
  return record;
}

// 주 조작이 실제로 제거할 참조 하나를 소유한다. POST 성공분만 역순 정리 대상에 넣는다.
export async function prepareRuleView(id,request,own){
  const source={sourceId:id,displayName:"REVIEW4 VA source",kind:"file",file:"sample_h264.mp4",
    enabled:true,allowDuplicateSource:true,tags:["review4"],ownerGroup:"review4"};
  const view={viewId:id,sourceId:id,displayName:"REVIEW4 VA view",enabled:true,
    allowedRuleIds:[id],defaultRuleId:id,allowedOverlayModes:["raw","va-rule"],clientGroups:[],maxTiles:1,
    showDashboard:true,showEvents:true,showMetadataSummary:true};
  for(const [name,payload] of [["source",source],["view",view]]){
    const path="/ops/api/"+name+"s",key=name+"Id";
    const existing=(await request("GET",path,null,"operator",200)).json[name+"s"];
    assert(Array.isArray(existing) && !existing.some(row=>row[key]===id || name==='view' &&
      (row.defaultRuleId===id || row.allowedRuleIds?.includes(id))),"foreign rule deletion fixture");
    const {json}=await request("POST",path,payload,"operator",201);
    assert(json[name]?.[key]===id,"wrong rule deletion seed");
    own(path+"/"+id);
    assert(json[name].enabled===true,"inactive rule deletion seed");
  }
  const before=await readRuleView(id,request);
  assert(stableJson(before)===stableJson(ruleViewBinding(view)),"missing VA reference at entry");
  return before;
}

async function readRuleView(id,request){
  const list=(await request("GET","/ops/api/views",null,"operator",200)).json?.views;
  const matches=list.filter(row=>row.viewId===id);
  assert(matches.length===1,"deleted or duplicated VA view");
  return ruleViewBinding(matches[0]);
}

export async function observeDetachedRule(id,before,request){
  const after=await readRuleView(id,request);
  const role="viewer",input={ruleId:id,overlayMode:"va-rule"};
  const {status,json}=await request("POST","/client/api/views/"+id+"/webrtc/session",input,role,400);
  const denial={viewId:id,role,...input,status,reason:json?.error,created:Boolean(json?.sessionId)};
  const returned=await readRuleView(id,request);
  return {before,after,denial,returned};
}

function defaultPublishedSourceIdentity(descriptor) {
  const viewId = String(descriptor.auth?.defaultViewId || "");
  const views = readJson(descriptor.registrySeedPayloadPaths?.views || "").views || [];
  const sources = readJson(descriptor.registrySeedPayloadPaths?.sources || "").sources || [];
  const view = views.find(value => String(value?.viewId || "") === viewId);
  const source = sources.find(value => String(value?.sourceId || "") === String(view?.sourceId || ""));
  const sourceId = String(source?.sourceId || "");
  const streamId = String(source?.canonicalSourceKey || "");
  assert(view && sourceId && streamId,
    "default PublishedView source identity is unavailable for viewer-scoped EventRecord seed");
  return { sourceId, streamId };
}

export function validateEventRecordFixtureFamilyReadback({
  caseId,
  fixtureId,
  expectedRecords = [],
  response,
} = {}) {
  assert(eventRecordFixtureFamilyCaseIds.includes(caseId),
    `${caseId} is not a records.records fixture family case`);
  assert(fixtureId && expectedRecords.length > 0,
    `${caseId} fixture readback identity is incomplete`);
  const records = response?.records?.records;
  assert(Array.isArray(records), `${caseId} authoritative records.records readback is missing`);
  assert(expectedRecords.every(record =>
    record &&
    typeof record.eventId === "string" && record.eventId.length > 0 &&
    typeof record.sourceId === "string" && record.sourceId.length > 0 &&
    typeof record.streamId === "string" && record.streamId.length > 0 &&
    typeof record.route === "string" && record.route.length > 0 &&
    typeof record.status === "string" && record.status.length > 0),
  `${caseId} fixture expected record structure is incomplete`);
  const expectedIds = new Set(expectedRecords.map(record => String(record.eventId || "")));
  const matches = records.filter(record => expectedIds.has(String(record?.eventId || "")));
  assert(matches.length === expectedRecords.length,
    `${caseId} fixture readback filtered or missing: expected ${expectedRecords.length}, got ${matches.length}`);
  assert(new Set(matches.map(record => String(record?.eventId || ""))).size === matches.length,
    `${caseId} duplicate fixture EventRecord observed`);
  const digest = value => crypto.createHash("sha256").update(String(value || "")).digest("hex");
  const assertField = (fieldPath, expectedValue, actualValue) => {
    assert(String(actualValue || "") === String(expectedValue || ""),
      `${caseId} fixture EventRecord field mismatch [${fieldPath}]: ` +
      `expectedSha256=${digest(expectedValue)} actualSha256=${digest(actualValue)}`);
  };
  for (const expected of expectedRecords) {
    const candidates = matches.filter(record => String(record?.eventId || "") === expected.eventId);
    assert(candidates.length === 1, `${caseId} wrong fixture EventRecord identity: ${expected.eventId}`);
    const record = candidates[0];
    assertField("eventId", expected.eventId, record?.eventId);
    assertField("streamId", expected.streamId, record?.streamId);
    assertField("metadata.sourceId", expected.sourceId, record?.metadata?.sourceId);
    assertField("metadata.route", expected.route, record?.metadata?.route);
    assertField("status", expected.status, record?.status);
    if (expected.scenarioName) {
      assertField("scenarioName", expected.scenarioName, record?.scenarioName);
    }
    if (expected.evidence === "snapshot-and-clip") {
      const snapshotPresent = record && Object.hasOwn(record, "snapshotPath") &&
        typeof record.snapshotPath === "string" && record.snapshotPath.length > 0 && !record.snapshotPath.endsWith(".snapshot.json");
      const clipPresent = record && Object.hasOwn(record, "clipPath") &&
        typeof record.clipPath === "string" && record.clipPath.length > 0 && !record.clipPath.endsWith(".clip.json");
      assert(snapshotPresent && clipPresent,
        `${caseId} fixture EventRecord evidence mismatch [snapshotPath/clipPath]: ` +
        `expected=non-empty actualSha256=${digest(`${record?.snapshotPath || ""}|${record?.clipPath || ""}`)}`);
    }
  }
  return {
    status: "PASS",
    fixtureId,
    expectedCount: expectedRecords.length,
    matchedCount: matches.length,
    identityEvidence: expectedRecords.map(expected => ({
      eventIdSha256: digest(expected.eventId),
      sourceIdFieldPath: "metadata.sourceId",
      sourceIdSha256: digest(expected.sourceId),
      streamIdFieldPath: "streamId",
      streamIdSha256: digest(expected.streamId),
      routeFieldPath: "metadata.route",
      routeSha256: digest(expected.route),
      statusFieldPath: "status",
      statusSha256: digest(expected.status),
      ...(expected.scenarioName
        ? {
            scenarioNameFieldPath: "scenarioName",
            scenarioNameSha256: digest(expected.scenarioName),
          }
        : {}),
      evidence: expected.evidence,
    })),
  };
}

async function dispatchEventRecordFixtureViaProductStorage({
  rootDir,
  descriptor,
  context,
  eventId,
  sourceId,
  streamId,
  status,
  eventType,
  route,
  scenarioName,
  scenarioPhase,
}) {
  assert(descriptor?.temporaryRoot && descriptor?.eventStoragePath,
    "product EventRecord fixture dispatch requires the isolated runtime descriptor");
  const helperSource = path.join(rootDir, "scripts/internal/v390_ui_event_record_fixture_dispatch.cpp");
  const helperRoot = path.join(descriptor.temporaryRoot, "fixture-tools");
  const helperBinary = path.join(helperRoot, "v390-ui-event-record-fixture-dispatch");
  fs.mkdirSync(helperRoot, { recursive: true, mode: 0o700 });
  const env = { ...sdkChildEnvironment(), PATH:process.env.PATH, HOME:helperRoot, TMPDIR:helperRoot,
    MEDIA_SERVER_GST_CACHE_DIR:path.join(helperRoot,"gst-cache"), NO_PROXY:"127.0.0.1", CURL_HOME:helperRoot };
  assert(env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX, "EventRecord media fixture requires bound SDK");
  if (!fs.existsSync(helperBinary)) {
    const compiler = process.env.CXX || "c++";
    const encoded = execFileSync("pkg-config", ["--cflags","--libs","gstreamer-app-1.0","gstreamer-video-1.0"], {env});
    // 공백이 있는 SDK 경로도 단일 인자로 복원한다. 셸은 실행하지 않는다.
    const flags = JSON.parse(execFileSync("python3", ["-IB", "-c",
      "import json,shlex,sys;print(json.dumps(shlex.split(sys.stdin.read())))"],
      {env,input:encoded,encoding:"utf8"}));
    assert(flags.includes("-I" + env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX + "/include/gstreamer-1.0") &&
      flags.includes("-L" + env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX + "/lib"), "unexpected media SDK flags");
    execFileSync(compiler, [
      "-std=c++17",
      "-pthread",
      "-DMEDIA_SERVER_USE_GSTREAMER=1",
      `-I${path.join(rootDir, "include")}`,
      helperSource,
      ...["category_tokens","event_manager","scenario_engine","re_entry_scenario","event_post_dispatcher"]
        .map(name => path.join(rootDir, "src/analysis/" + name + ".cpp")),
      path.join(rootDir, "src/core/command_runner.cpp"),
      path.join(rootDir, "src/ingress/event_storage_application_service.cpp"),
      path.join(rootDir, "src/analysis/event_storage.cpp"),
      path.join(rootDir, "src/analysis/snapshot_encoder.cpp"),
      path.join(rootDir, "src/analysis/event_snapshot_proof.cpp"),
      path.join(rootDir, "src/domain/strict_json.cpp"),
      ...flags,
      "-o",
      helperBinary,
    ], { cwd: rootDir, env, stdio: "pipe" });
    fs.chmodSync(helperBinary, 0o700);
  }
  const roots = [descriptor.artifactPaths.snapshots, descriptor.artifactPaths.clips];
  const beforeDirs = new Set(roots.flatMap(listFixtureDirectories));
  const beforeArtifacts = new Set([
    ...listFilesRecursively(descriptor.artifactPaths?.snapshots || ""),
    ...listFilesRecursively(descriptor.artifactPaths?.clips || ""),
  ]);
  const received = [];
  const receiver = eventType === "re-entry" ? createServer((request, response) => {
    if (request.url !== "/reentry" || request.method !== "POST") return response.writeHead(400).end();
    let payload = "";
    request.setEncoding("utf8");
    request.on("data", chunk => {
      payload += chunk;
      if (payload.length > 16384) request.destroy();
    });
    request.on("end", () => {
      received.push(payload);
      response.writeHead(204).end();
    });
  }) : null;
  let output = "";
  try {
    let target = descriptor.eventStoragePath;
    if (status === "archived") {
      const {dir,name,ext} = path.parse(target);
      target = path.join(dir, name + "." + crypto.randomUUID() + ext);
      fs.closeSync(fs.openSync(target, "wx", 0o600));
      context.eventRecordFixtureArtifacts.push(target);
    }
    if (receiver) await new Promise((resolve, reject) => {
      receiver.once("error",reject);
      receiver.listen(0,"127.0.0.1",resolve);
    });
    const [tool,args] = sdkChildCommand(helperBinary, [
      target,
      descriptor.artifactPaths.snapshots,
      descriptor.artifactPaths.clips,
      eventId,
      sourceId,
      streamId,
      status,
      eventType,
      route,
      scenarioName || "",
      scenarioPhase || "",
      ...(context.caseId === "EVT-007" && status === "open" ? ["with-negative"] : []),
      ...(context.caseId === "EVT-007" && status === "archived" ? ["with-page"] : []),
      ...(receiver ? [String(receiver.address().port)] : []),
    ], env);
    const run = await promisify(execFile)(tool,args,{cwd:rootDir,encoding:"utf8",env});
    output = run.stdout;
    if (receiver) {
      assert(received.length === 1, "cross-zone POST count mismatch");
      const post = JSON.parse(received[0]);
      assert(post.schema === "media-server.va.event.v1" && post.source?.key === streamId &&
        post.source?.route === route && post.source?.pts === 2500000000 &&
        post.rule?.id === "re-entry:restricted-b" && post.rule?.type === eventType &&
        post.object?.trackId === 9, "cross-zone POST identity mismatch");
    }
  } finally {
    if (receiver?.listening) await new Promise(resolve => { receiver.close(resolve); receiver.closeAllConnections(); });
    const dirs = roots.flatMap(listFixtureDirectories).filter(dir => !beforeDirs.has(dir));
    (context.eventRecordFixtureDirectories ??= []).push(...dirs);
    const afterArtifacts = [
      ...listFilesRecursively(descriptor.artifactPaths?.snapshots || ""),
      ...listFilesRecursively(descriptor.artifactPaths?.clips || ""),
    ];
    const created = afterArtifacts.filter(filePath => !beforeArtifacts.has(filePath));
    context.eventRecordFixtureArtifacts.push(...created);
  }
  const summary = JSON.parse(String(output || "").trim());
  assert(summary.schema === "media-server.v390-ui-event-record-fixture-dispatch.v1" &&
    summary.result === "PASS" &&
    summary.eventId === eventId &&
    summary.sourceId === sourceId &&
    summary.streamId === streamId &&
    summary.route === route &&
    summary.status === status &&
    summary.productDispatch?.observedEventId === eventId &&
    summary.productDispatch?.observedSourceId === sourceId &&
    summary.productDispatch?.observedStreamId === streamId &&
    summary.productDispatch?.observedRoute === route &&
    summary.productDispatch?.observedStatus === status &&
    summary.productDispatch?.storedDelta === 1 &&
    summary.productDispatch?.queueDrained === true &&
    summary.canonicalQuery?.observedEventId === eventId &&
    summary.canonicalQuery?.observedSourceId === sourceId &&
    summary.canonicalQuery?.observedStreamId === streamId &&
    summary.canonicalQuery?.observedRoute === route &&
    summary.canonicalQuery?.observedStatus === status &&
    summary.canonicalQuery?.snapshotPathPresent === true &&
    summary.canonicalQuery?.clipPathPresent === true &&
    summary.canonicalQuery?.queryMatched === 1 &&
    summary.storedDelta === 1 &&
    summary.queueDrained === true &&
    summary.queryMatched === 1 &&
    summary.processStateDisposed === true,
  `product EventRecord fixture dispatch evidence mismatch: ${eventId}`);
  const createdArtifacts = [...new Set(context.eventRecordFixtureArtifacts)]
    .filter(filePath => !beforeArtifacts.has(filePath));
  assert(createdArtifacts.length >= 2,
    `product EventRecord fixture evidence artifacts are missing: ${eventId}`);
  const digest = value => crypto.createHash("sha256").update(String(value || "")).digest("hex");
  const identityEvidence = {
    schema: "media-server.v390-ui-event-record-fixture-identity-evidence.v1",
    ...(receiver ? {reentry:{exitMs:1000,entryMs:2500,track:9,postSha256:digest(received[0])}} : {}),
    helperInput: {
      eventIdSha256: digest(eventId),
      sourceIdFieldPath: "metadata.sourceId",
      sourceIdSha256: digest(sourceId),
      streamIdFieldPath: "streamId",
      streamIdSha256: digest(streamId),
      routeFieldPath: "metadata.route",
      routeSha256: digest(route),
      statusFieldPath: "status",
      statusSha256: digest(status),
    },
    productDispatch: {
      eventIdSha256: digest(summary.productDispatch.observedEventId),
      sourceIdFieldPath: summary.productDispatch.sourceIdFieldPath,
      sourceIdSha256: digest(summary.productDispatch.observedSourceId),
      streamIdFieldPath: summary.productDispatch.streamIdFieldPath,
      streamIdSha256: digest(summary.productDispatch.observedStreamId),
      routeFieldPath: summary.productDispatch.routeFieldPath,
      routeSha256: digest(summary.productDispatch.observedRoute),
      statusFieldPath: summary.productDispatch.statusFieldPath,
      statusSha256: digest(summary.productDispatch.observedStatus),
      execution: {
        storedDelta: summary.productDispatch.storedDelta,
        queueDrained: summary.productDispatch.queueDrained,
      },
    },
    canonicalQuery: {
      eventIdSha256: digest(summary.canonicalQuery.observedEventId),
      sourceIdFieldPath: summary.canonicalQuery.sourceIdFieldPath,
      sourceIdSha256: digest(summary.canonicalQuery.observedSourceId),
      streamIdFieldPath: summary.canonicalQuery.streamIdFieldPath,
      streamIdSha256: digest(summary.canonicalQuery.observedStreamId),
      routeFieldPath: summary.canonicalQuery.routeFieldPath,
      routeSha256: digest(summary.canonicalQuery.observedRoute),
      statusFieldPath: summary.canonicalQuery.statusFieldPath,
      statusSha256: digest(summary.canonicalQuery.observedStatus),
      evidence: {
        snapshotPathPresent: summary.canonicalQuery.snapshotPathPresent,
        clipPathPresent: summary.canonicalQuery.clipPathPresent,
      },
      queryMatched: summary.canonicalQuery.queryMatched,
    },
  };
  return { summary, identityEvidence, createdArtifacts };
}

function listFixtureDirectories(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root,{withFileTypes:true}).filter(entry => entry.isDirectory()).flatMap(entry => {
    const dir = path.join(root,entry.name);
    return [dir,...listFixtureDirectories(dir)];
  });
}

function closePublication(context){
  const active=context.publication;
  delete context.publication;
  return active?.close();
}

function cleanupEventRecordFixtureArtifacts(context) {
  closePublication(context);
  const artifacts = [...new Set(context.eventRecordFixtureArtifacts || [])];
  for (const artifact of artifacts) fs.rmSync(artifact, { force: true });
  for (const dir of [...new Set(context.eventRecordFixtureDirectories || [])].sort((a,b)=>b.length-a.length)) {
    if (fs.existsSync(dir)) fs.rmdirSync(dir);
  }
  context.eventRecordFixtureDirectories = [];
  const residue = artifacts.filter(artifact => fs.existsSync(artifact));
  assert(residue.length === 0,
    `${context.caseId} product EventRecord fixture artifact cleanup residue remains`);
  context.eventRecordFixtureArtifacts = [];
  if (artifacts.length > 0) {
    context.cleanupResults.push({
      cleanupId: `${context.caseId}:event-record-fixture-artifacts`,
      status: "PASS",
      source: "product-dispatch-artifact-exact-removal",
      removedCount: artifacts.length,
    });
  }
}

function listFilesRecursively(rootPath) {
  if (!rootPath || !fs.existsSync(rootPath)) return [];
  const files = [];
  const visit = current => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const candidate = path.join(current, entry.name);
      if (entry.isDirectory()) visit(candidate);
      else if (entry.isFile()) files.push(path.resolve(candidate));
    }
  };
  visit(path.resolve(rootPath));
  return files.sort();
}

// 마지막 기존 행에 개행이 없어도 원본과 준비 행을 합치지 않는다. 종료 시 원래 바이트로 복원한다.
function appendOwnedRecord(file,record){
  const offset=fs.existsSync(file)?fs.statSync(file).size:0;
  let separator="";
  if(offset){
    const fd=fs.openSync(file,"r"),last=Buffer.alloc(1);
    try{
      assert(fs.readSync(fd,last,0,1,offset-1)===1,"missing last fixture byte");
      if(last[0]!==10)separator="\n";
    }finally{fs.closeSync(fd);}
  }
  fs.appendFileSync(file,separator+JSON.stringify(record)+"\n",{mode:0o600});
}

export function seedEventRecordFixture(eventStoragePath, {
  eventId,
  sourceId = "9001",
  streamId = sourceId,
  status = "recorded",
  eventType = "presence",
  className = "person",
  scenarioName = "",
  scenarioPhase = "",
  snapshotPath = "",
  clipPath = "",
  metadata = {},
  timeline = false,
} = {}) {
  assert(eventStoragePath, "runtime event storage path is unavailable");
  assert(eventId, "runtime EventRecord fixture ID is required");
  const timestampMs = Date.now();
  const record = {
    schema: "media-server.va.event-record.v1",
    eventId,
    streamId,
    sourceId,
    channelId: sourceId,
    trackId: 1,
    classId: 0,
    eventType,
    className,
    status,
    ...(timeline ? {timestampMs} : {}),
    startTime: timestampMs,
    updateTime: timestampMs,
    endTime: timestampMs,
    zoneId: "",
    lineId: "",
    scenarioName,
    scenarioPhase,
    confidence: 0.9,
    snapshotPath,
    clipPath,
    preEventMs: 0,
    postEventMs: 0,
    metadata: { sourceId, ...metadata },
    fixtureOwner: "v390-self-contained-acceptance",
  };
  appendOwnedRecord(eventStoragePath,record);
  fs.chmodSync(eventStoragePath, 0o600);
  return record;
}

function rewriteEventRecordFixtureFields(eventStoragePath, eventId, fields = {}) {
  const allowedFields = new Set(["scenarioPhase"]);
  assert(Object.keys(fields).length > 0 &&
    Object.keys(fields).every(field => allowedFields.has(field)),
  "typed EventRecord fixture rewrite contains an unsupported field");
  const lines = fs.readFileSync(eventStoragePath, "utf8").split("\n");
  let matched = 0;
  const rewritten = lines.map(line => {
    if (!line.trim()) return line;
    const record = JSON.parse(line);
    if (String(record?.eventId || "") !== String(eventId)) return line;
    matched += 1;
    return JSON.stringify({ ...record, ...fields });
  });
  assert(matched === 1,
    `typed EventRecord fixture rewrite cardinality mismatch: ${matched}`);
  fs.writeFileSync(eventStoragePath, rewritten.join("\n"), { mode: 0o600 });
  fs.chmodSync(eventStoragePath, 0o600);
}

export function seedVlmRuleSuggestionFixture(observationPath, { eventId, sourceId = "9001", searchTerm = "", reviewHints = false } = {}) {
  assert(observationPath, "runtime VLM observation path is unavailable");
  assert(eventId, "runtime VLM rule suggestion fixture ID is required");
  const record = {
    schema: "media-server.vlm-observation.v1",
    observationId: `${eventId}-observation`,
    eventId,
    sourceId,
    ruleId: "",
    scenarioId: "",
    inputType: "event-record",
    inputEvidenceRefs: {},
    summary: `REVIEW4 exact local rule draft candidate ${String(searchTerm || "").trim()}`.trim(),
    eventExplanation: `test-owned manual draft candidate ${String(searchTerm || "").trim()}`.trim(),
    falsePositiveHints: reviewHints ? [reviewHints===true?"tree":reviewHints.hint] : [],
    operatorReviewQuestions: reviewHints ? [reviewHints===true?"object?":reviewHints.question] : [],
    ruleSuggestion: {
      kind: "line-crossing",
      candidateId: vlmRuleSuggestionCandidateId(eventId),
      suggestedAction: "manual-save-in-ops-rules",
      targetRoute: "/ops/rules",
      manualReviewRequired: true,
      autoApply: false,
      rationale: "operator review required",
      draftRule: {
        eventType: "line-crossing",
        classes: ["person"],
        minConfidence: 0.8,
        minDurationMs: 1000,
        direction: "any",
      },
    },
    uncertainty: 0.1,
    provider: "test-owned-local-fixture",
    model: "none",
    promptProfile: "review4-exact",
    privacyMode: "local-only",
    latencyMs: 0,
    createdAt: Date.now(),
    storageScope: "vlm-observation-store-only",
  };
  fs.mkdirSync(path.dirname(observationPath), { recursive: true });
  appendOwnedRecord(observationPath,record);
  fs.chmodSync(observationPath, 0o600);
  return record;
}

function vlmObservationStoragePath(eventStoragePath) {
  const parsed = path.parse(eventStoragePath);
  return path.join(parsed.dir, `${parsed.name || "events"}.vlm-observations${parsed.ext || ".jsonl"}`);
}

// 정리 권한은 같은 조작에서 성공한 생성 응답과 현재 행이 모두 일치하는 단계에만 있다.
export function confirmedChannelCreates(entries, id, correlationId) {
  const owned = [];
  for (const collection of ["sources", "views"]) {
    const rows = entries.filter(entry => entry.method === "POST" &&
      ["request-start", "response"].includes(entry.phase) &&
      new URL(entry.url, "http://127.0.0.1").pathname === "/ops/api/" + collection);
    const [start, end] = rows;
    const identity = start?.requestBody?.identity;
    if (rows.length === 2 && start.phase === "request-start" && end.phase === "response" &&
        correlationId && start.correlationId === correlationId && end.correlationId === correlationId &&
        start.requestId && end.requestId === start.requestId && end.status === 201 &&
        identity?.sourceId === id && (collection === "sources" || identity.viewId === id)) owned.push(collection);
  }
  return owned;
}

export function requireChannelCleanupOwner(saved, caseId, id, input, owned = []) {
  const expected = expectedChannelInput(caseId, id, input);
  const source = saved?.source, view = saved?.publishedView;
  assert(!source || (owned.includes("sources") && source.sourceId === id && source.displayName === input.displayName &&
    expected && source.kind === expected[0] && source[expected[1]] === expected[2]), "unowned channel input");
  assert(!view || (owned.includes("views") && view.viewId === id && view.sourceId === id &&
    view.displayName === input.displayName), "unowned published view");
}

// 등록과 수정 모두 입력 응답 뒤에 공개 연결 요청이 시작되어야 한다.
export function orderedChannelWrites(entries, lifecycle, correlationId) {
  const { fixtureId, operation, requestBinding } = lifecycle;
  const creating = operation === "create";
  assert(creating || operation === "update", "unknown channel operation");
  const writes = entries.map((entry, index) => ({ entry, index })).filter(({ entry }) =>
    ["request-start", "response"].includes(entry.phase) && ["POST", "PUT", "DELETE"].includes(entry.method) &&
    /^\/ops\/api\/(sources|views|onvif\/channels)(\/|$)/.test(new URL(entry.url, "http://127.0.0.1").pathname));
  assert(writes.length === 4 && requestBinding.expectedRequests.length === 2, "unexpected channel write count");
  return requestBinding.expectedRequests.map((expected, index) => {
    const collection = index === 0 ? "sources" : "views";
    const method = creating ? "POST" : "PUT";
    const urlPath = "/ops/api/" + collection + (creating ? "" : "/" + encodeURIComponent(fixtureId));
    const start = writes[index * 2].entry;
    const { entry:response, index:responseIndex } = writes[index * 2 + 1];
    assert(expected.method === method && expected.pathTemplate.replaceAll("{fixtureId}", encodeURIComponent(fixtureId)) === urlPath &&
      start.phase === "request-start" && response.phase === "response" && start.requestId && start.requestId === response.requestId &&
      [start, response].every(entry => entry.method === method && entry.correlationId === correlationId &&
        new URL(entry.url, "http://127.0.0.1").pathname === urlPath) && response.status === (creating ? 201 : 200),
    "channel request order, ownership or status differs for " + collection);
    assert(correlationId && (index === 0 || start.requestId !== writes[0].entry.requestId), "channel request ownership differs");
    const identity = start.requestBody?.identity;
    assert(identity?.sourceId === fixtureId && (index === 0 || identity.viewId === fixtureId),
      "channel request body identity differs for " + collection);
    return { method, urlPath, status:response.status, requestId:start.requestId, responseIndex,
      requestBodyIdentity:structuredClone(identity) };
  });
}

export function nextRegistryChannelId(sourceList, viewList) {
  const ids = [...sourceList.sources.map(row => row.sourceId), ...viewList.views.map(row => row.viewId)];
  let largest = 0n;
  for (const id of ids) {
    assert(typeof id === "string" && /^[1-9]\d*$/.test(id), "unexpected registry ID");
    if (BigInt(id) > largest) largest = BigInt(id);
  }
  return String(largest + 1n);
}

export function selectChannelPair(sourceList, viewList, fixtureId) {
  assert(Array.isArray(sourceList?.sources) && Array.isArray(viewList?.views), "channel registry lists missing");
  const sources = sourceList.sources.filter(row => row.sourceId === fixtureId);
  const views = viewList.views.filter(row => row.viewId === fixtureId);
  assert(sources.length <= 1 && views.length <= 1, "duplicate channel fixture identity");
  if (!sources.length && !views.length) return null;
  return { source: sources[0] || null, publishedView: views[0] || null };
}

export function resolveAuthoritativeReadback(endpoint, fixtureId) {
  const value = String(endpoint || "");
  if (value === "/client/api/preferences/live-layout") {
    return { endpoint: value, fixtureId: "", mode: "whole-response", matchFields: [] };
  }
  if (value === "/client/api/access-requests") {
    return {
      endpoint: "/ops/api/access-requests",
      fixtureId,
      mode: "fixture-record",
      matchFields: ["requestId", "username"],
      role: "admin",
    };
  }
  if (["/ops/api/sources", "/ops/api/views"].includes(value) ||
      ["/ops/api/sources/", "/ops/api/views/", "/ops/api/onvif/channels/"].some(prefix => value.startsWith(prefix))) {
    return {
      endpoint: "/ops/api/sources",
      secondaryEndpoint: "/ops/api/views",
      fixtureId,
      mode: "source-view-pair",
      matchFields: ["sourceId", "viewId"],
      role: "operator",
    };
  }
  const authCollections = [
    ["/ops/api/users/", "/ops/api/users"],
    ["/ops/api/invites/", "/ops/api/invites"],
    ["/ops/api/access-requests/", "/ops/api/access-requests"],
  ];
  for (const [prefix, collection] of authCollections) {
    if (value.startsWith(prefix)) {
      return { endpoint: collection, fixtureId, mode: "fixture-record", matchFields: ["username", "inviteId", "requestId"], role: "admin" };
    }
  }
  if (value.startsWith("/ops/api/events/reviews/")) {
    return {
      endpoint: `/ops/api/events/reviews?eventId=${encodeURIComponent(fixtureId)}&limit=25`,
      fixtureId,
      mode: "event-review-joined-record",
      matchFields: [],
      role: "operator",
    };
  }
  const collectionMappings = [
    ["/ops/api/vlm/profiles/", "/ops/api/vlm/profiles"],
    ["/lab/analysis/va-rules/", "/lab/analysis/va-rules"],
    ["/lab/analysis/rules/", "/lab/analysis/rules"],
    ["/lab/analysis/profiles/", "/lab/analysis/profiles"],
  ];
  for (const [prefix, collection] of collectionMappings) {
    if (value.startsWith(prefix)) {
      return { endpoint: collection, fixtureId, mode: "fixture-record", matchFields: ["id", "ruleId", "profileId", "eventId"] };
    }
  }
  return { endpoint: value, fixtureId, mode: "fixture-record", matchFields: [] };
}

function expandFixturePath(value, fixtureId) {
  return String(value || "").replaceAll("{fixtureId}", encodeURIComponent(fixtureId));
}

function parseSecretEnvelope(raw) {
  if (!raw) return { roles: {}, refs: {} };
  const value = JSON.parse(raw);
  assert(value && typeof value === "object", "role secret envelope must be an object");
  return { roles: value.roles || {}, refs: value.refs || {} };
}

function generatedPassword() {
  const letters = "BDFKMNPRTVXYZ";
  const digits = "2749";
  const specials = "!@#$%";
  const entropy = crypto.randomBytes(36);
  let value = "V!";
  for (let index = 0; index < 12; index += 1) {
    value += letters[entropy[index * 3] % letters.length];
    value += digits[entropy[index * 3 + 1] % digits.length];
    value += specials[entropy[index * 3 + 2] % specials.length];
  }
  return `${value}aZ`;
}

async function postForm(url, values, { cookie = "" } = {}) {
  return fetch(url, {
    method: "POST",
    redirect: "manual",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: new URLSearchParams(values),
  });
}

async function requestStatus(url, { cookie = "", method = "GET" } = {}) {
  const response = await fetch(url, {
    method,
    redirect: "manual",
    headers: cookie ? { Cookie: cookie } : {},
  });
  return {
    status: response.status,
    location: response.headers.get("location") || "",
  };
}

async function requestJson(url, { cookie = "" } = {}) {
  const response = await fetch(url, { headers: cookie ? { Cookie: cookie } : {} });
  let json = null;
  try { json = await response.json(); } catch { json = null; }
  return { status: response.status, json };
}

function cookieFromResponse(response) {
  const raw = response.headers.get("set-cookie") || "";
  const pair = raw.split(";", 1)[0];
  assert(/^[^=]+=.+/.test(pair), "login response session cookie missing");
  return pair;
}

function storageStateForCookie(cookie, httpBase) {
  const [name, ...parts] = cookie.split("=");
  const url = new URL(httpBase);
  return {
    cookies: [{ name, value: parts.join("="), domain: url.hostname, path: "/", expires: -1, httpOnly: true, secure: url.protocol === "https:", sameSite: "Lax" }],
    origins: [],
  };
}

function cookieHeaderFromStorageState(filePath) {
  const state = readJson(filePath);
  return (state.cookies || []).map(cookie => `${cookie.name}=${cookie.value}`).join("; ");
}

function validateDescriptor(descriptor, { rootDir, httpBase, runtimeDescriptorPath, roleStateMapPath }) {
  assert(descriptor.schema === descriptorSchema, "unexpected self-contained runtime descriptor schema");
  assert(descriptor.httpBase === httpBase, "runtime descriptor HTTP base mismatch");
  const root = fs.realpathSync(descriptor.temporaryRoot);
  assert(path.basename(root).startsWith("media_server_v390_ui-"), "runtime temporary root name mismatch");
  const parsedHttpBase = new URL(httpBase);
  const loopbackHosts = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
  assert(parsedHttpBase.protocol === "http:" && loopbackHosts.has(parsedHttpBase.hostname),
    "runtime HTTP base must use a loopback HTTP endpoint");
  assert(Number(parsedHttpBase.port) === Number(descriptor.httpPort),
    "runtime descriptor HTTP port does not match httpBase");

  const containedFiles = [
    [runtimeDescriptorPath, "runtime descriptor"],
    [roleStateMapPath, "CLI roleStateMapPath"],
    [descriptor.roleStateMapPath, "descriptor roleStateMapPath"],
    [descriptor.serverLogPath, "serverLogPath"],
    [descriptor.eventStoragePath, "eventStoragePath"],
    [descriptor.auth?.usersFile, "auth usersFile"],
    ...Object.entries(descriptor.auth?.storageStatePaths || {}).map(([role, value]) => [value, `auth storageStatePaths.${role}`]),
    ...Object.entries(descriptor.registrySeedPayloadPaths || {}).map(([name, value]) => [value, `registrySeedPayloadPaths.${name}`]),
    ...(descriptor.stateFiles || []).map(value => [value, "stateFiles"]),
  ];
  for (const [candidate, label] of containedFiles) {
    assertContainedPath(root, candidate, label);
  }
  for (const [name, directoryPath] of Object.entries(descriptor.artifactPaths || {})) {
    assertContainedPath(root, directoryPath, `artifactPaths.${name}`);
  }
  assert(rootDir && path.isAbsolute(rootDir), "runtime repository root missing");
}

export function assertReviewedMutationOutcome(caseId, observed, lifecycle, input) {
  if (input && observed && caseId.startsWith("RULE-")) {
    const item = registeredExactCase(caseId);
    const primary = item?.workflow.controlSequence.find(row => row.actionId === item.oracle.primaryActionId);
    const adapter = primary?.uiLifecycle?.adapter;
    if (["rule-va-save","rule-event-save","rule-profile-save"].includes(adapter)) {
      if (lifecycle?.adapter) assert(lifecycle.adapter === adapter, caseId+" rule adapter differs from registration");
      assertRegisteredRuleFields(adapter,input,observed,caseId+" persisted rule",{formDefaults:Boolean(lifecycle?.adapter)});
    }
  }
  if (caseId === "SRC-009") {
    assert(observed?.source?.displayName === "File Source Updated" && observed?.source?.zone === "South",
      `${caseId} source displayName/zone update is missing from authoritative readback`);
  } else if (caseId === "SRC-018") {
    assert(observed?.publishedView?.displayName === "View One Updated" &&
      observed?.publishedView?.allowedRuleIds?.includes("13") &&
      observed?.publishedView?.clientGroups?.includes("review4-client"),
    `${caseId} published-view rule/scope update is missing from authoritative readback`);
  } else if (caseId === "RULE-008") {
    assert(observed?.enabled === false,
      `${caseId} enabled-state mutation is missing from authoritative readback`);
  } else if (caseId === "CLIENT-009") {
    const layout = observed?.userPreference?.workspaceLayout;
    assert(layout && lifecycle?.configuredLayout && ["gridSize","density","dockSide"].every(
      key=>layout[key]===lifecycle.configuredLayout[key]) && Number(layout.gridSize) > 0 &&
      ["compact", "comfortable"].includes(layout.density) &&
      ["left", "right"].includes(layout.dockSide),
    `${caseId} grid/density/dock preference is missing from authoritative readback`);
  }
}

function assertContainedPath(root, candidate, label) {
  assert(typeof candidate === "string" && candidate.length > 0, `${label} path missing`);
  const resolved = path.resolve(candidate);
  const existing = fs.existsSync(resolved) ? resolved : nearestExistingParent(resolved);
  const real = fs.realpathSync(existing);
  assert(isInside(root, real), `${label} escapes temporary root: ${candidate}`);
}

function nearestExistingParent(candidate) {
  let current = path.dirname(candidate);
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    assert(parent !== current, `no existing parent for runtime path: ${candidate}`);
    current = parent;
  }
  return current;
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function resolvePath(rootDir, value) {
  return path.isAbsolute(value) ? path.resolve(value) : path.resolve(rootDir, value);
}

function writePrivateJson(filePath, value) {
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(filePath, 0o600);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(path.resolve(filePath), "utf8"));
}

function safeName(value) {
  return String(value || "case").replace(/[^a-zA-Z0-9_.-]+/g, "-");
}

function stableJson(value) {
  return JSON.stringify(sortValue(value));
}

function sha256Text(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortValue(value[key])]));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
