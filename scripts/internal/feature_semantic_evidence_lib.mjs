// 파일 용도: feature row를 exact handler/route/action/state/assertion locator와 reviewer 승인으로 연결한다.

import {historicalInventoryBytes,createLegacyInputReviewer,ledgerHistory} from './current_feature_registry.mjs';
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import {
  REVIEW4_APPROVAL_REVIEWER_SOURCE,
  REVIEW4_APPROVAL_SOURCE,
  review4GenerationBoundaryDigest,
  review4InventoryDigest,
  buildReview4SemanticObligation,
  buildReview4TrustBindings,
  review4LocatorMatchesApprovedBody,
  parseVerifiedReview4Dispatch,
  review4SourceFlowDigest,
  stableStringify,
  validateReview4SemanticProof,
  validateReview4TrustBindings,
} from "./feature_semantic_review4_trust_lib.mjs";

export const SEMANTIC_CLOSURE_SCHEMA =
  "media-server.feature-semantic-implementation-closure.v2";
export const REVIEW3_CALL_CHAIN_SCHEMA =
  "media-server.feature-reviewed-call-chain.v1";
export const SEMANTIC_REVIEW_STATUS = "semantic-reviewed";

const repositoryCache = new Map();
const semanticMatchCache = new Map();
const symbolTimelineCache = new Map();
const newlineOffsetCache = new Map();
const review3SourceCache = new Map();
const validationTextCache = new Map();
const genericAnchors = new Set([
  "analysis", "condition", "event", "events", "metadata", "session", "client",
  "viewer", "runtime", "state", "status", "result", "response", "validation",
  "feature", "release", "current", "source", "route", "profile", "rule",
  "dashboard", "operator", "external", "health", "reference", "deterministic",
]);
const weakWords = new Set([
  "with", "from", "into", "only", "true", "false", "none", "default", "existing",
  "required", "selected", "current", "actual", "final", "pass", "fail", "not",
  "run", "media", "server", "source", "state", "status", "result", "route", "test",
]);
const reviewedUiScreenRouteOverrides = new Map([
  ["MEDIA-017", "/client/live"],
  ["SAFE-018", "/client/live"],
  ["SAFE-031", "/client/live"],
]);

export function buildSemanticEvidence({ rootDir, row, legacyItem }) {
  void rootDir;
  void row;
  void legacyItem;
  throw new Error("automatic semantic owner selection is forbidden; use an individually reviewed v2 call chain");
}

export function bindSemanticEvidence(item, semanticEvidence) {
  item.semanticEvidence = semanticEvidence;
  item.sourceEvidence = {
    file: semanticEvidence.handler.file,
    anchor: semanticEvidence.handler.anchor,
    anchorKind: "semantic-handler-token",
  };
  if (item.uiEvidence) {
    const controlLocator = semanticEvidence.controlSelector?.applicability === "product-control"
      ? semanticEvidence.controlSelector.locator
      : semanticEvidence.actionHandler;
    item.uiEvidence = {
      file: controlLocator.file,
      anchor: controlLocator.anchor,
      anchorKind: semanticEvidence.controlSelector?.applicability === "product-control"
        ? "exact-control-selector"
        : "semantic-action-handler",
      screenRoute: semanticEvidence.controlSelector?.screenRoute ||
        semanticEvidence.route?.value || item.uiEvidence.screenRoute,
    };
  }
  return item;
}

export function semanticDigest(row, semanticEvidence) {
  const canonical = structuredClone(semanticEvidence || {});
  if (canonical.verifierAssertion) {
    delete canonical.verifierAssertion.assertedSemanticDigest;
  }
  return sha256(JSON.stringify({
    id: row.id,
    feature: row.feature,
    uiNeed: row.uiNeed,
    testNeed: row.testNeed,
    testAreas: Array.isArray(row.testAreas) ? row.testAreas : splitAreas(row.area),
    semanticEvidence: canonical,
  }));
}

export function validateSemanticItem({ rootDir, row, item }) {
  const errors = [];
  const evidence = item?.semanticEvidence;
  if (evidence?.schema !== SEMANTIC_CLOSURE_SCHEMA) {
    errors.push(`${row.id} semantic evidence schema drift`);
    return errors;
  }
  if (item.status !== SEMANTIC_REVIEW_STATUS) {
    errors.push(`${row.id} status must be ${SEMANTIC_REVIEW_STATUS}`);
  }
  if (item.review?.decision !== "approved") {
    errors.push(`${row.id} semantic review is not approved`);
  }
  if (item.review?.approvalSource === REVIEW4_APPROVAL_SOURCE) {
    return validateReview4AppliedItem({ rootDir, row, item, evidence, errors });
  }
  validateReview3CallChain({ rootDir, row, item, errors });

  validateLocator(rootDir, row.id, "handler", evidence.handler, errors);
  validateLocator(rootDir, row.id, "actionHandler", evidence.actionHandler, errors);
  validateLocator(rootDir, row.id, "stateOracle", evidence.stateOracle?.locator, errors);

  const expectedBehaviorSha = sha256(normalize(`${row.feature}\n${row.pass}`));
  if (evidence.stateOracle?.expectedBehaviorSha256 !== expectedBehaviorSha) {
    errors.push(`${row.id} state oracle behavior drift`);
  }
  if (evidence.stateOracle?.expectedBehavior !== normalize(row.pass)) {
    errors.push(`${row.id} state oracle contract text drift`);
  }

  const expectedRoute = semanticRoute(row, item);
  if (expectedRoute) {
    if (evidence.route?.applicability !== "http-or-product-route" ||
        evidence.route?.value !== expectedRoute) {
      errors.push(`${row.id} route drift`);
    } else {
      const handlerText = readText(rootDir, evidence.route.handlerFile, errors, `${row.id} route`);
      if (handlerText !== null && !handlerText.includes(evidence.route.dispatchAnchor)) {
        errors.push(`${row.id} route dispatch anchor missing`);
      }
      if (evidence.route.handlerSymbol !== evidence.handler.symbol) {
        errors.push(`${row.id} route handler relation drift`);
      }
      if (evidence.route.dispatchAnchor !== evidence.handler.anchor ||
          evidence.route.contextSha256 !== evidence.handler.contextSha256) {
        errors.push(`${row.id} route dispatch locator drift`);
      }
    }
  } else if (evidence.route?.applicability !== "not-applicable") {
    errors.push(`${row.id} non-route feature invented route evidence`);
  }

  validateControlSelector(rootDir, row, evidence.controlSelector, errors);
  if (evidence.relation?.handlerSymbol !== evidence.handler?.symbol ||
      evidence.relation?.actionSymbol !== evidence.actionHandler?.symbol ||
      evidence.relation?.stateSymbol !== evidence.stateOracle?.locator?.symbol) {
    errors.push(`${row.id} handler/action/state relation drift`);
  }
  const expectedKey = `${row.id}:${expectedBehaviorSha.slice(0, 24)}`;
  if (evidence.relation?.semanticKey !== expectedKey) {
    errors.push(`${row.id} semantic relation key drift`);
  }

  const assertion = evidence.verifierAssertion || {};
  if (assertion.file !== "scripts/internal/feature_semantic_evidence_lib.mjs" ||
      assertion.symbol !== "validateReview3CallChain" ||
      assertion.assertionAnchor !== "validateReview3CallChain" ||
      assertion.assertionAnchor === row.id ||
      assertion.assertionKind !== "reviewed-owner-route-control-action-state-readback-chain" ||
      assertion.command !== "verify-feature-implementation-evidence") {
    errors.push(`${row.id} verifier assertion must validate semantics, not an ID string`);
  }
  const assertionSource = readText(rootDir, assertion.file, errors, `${row.id} verifier assertion`);
  if (assertionSource !== null && !assertionSource.includes("export function validateReview3CallChain")) {
    errors.push(`${row.id} semantic verifier assertion symbol missing`);
  }

  const digest = semanticDigest(row, evidence);
  if (assertion.assertedSemanticDigest !== digest || item.review?.semanticDigest !== digest) {
    errors.push(`${row.id} semantic review digest drift`);
  }
  return errors;
}

export function review4EvidenceBindingErrors(item, proof) {
  const errors = [];
  if (item.sourceEvidence?.file !== proof.roles?.owner?.file ||
      item.sourceEvidence?.anchor !== proof.roles?.owner?.anchor) {
    errors.push(`${item.id} REVIEW4 source evidence compatibility binding drift`);
  }
  if (item.verifierEvidence?.file !== proof.roles?.readback?.file ||
      item.verifierEvidence?.anchor !== proof.roles?.readback?.anchor ||
      item.verifierEvidence?.command !== proof.verifier?.command) {
    errors.push(`${item.id} REVIEW4 verifier evidence compatibility binding drift`);
  }
  return errors;
}

export function validateReview4AppliedManifest({ rows, manifest }) {
  const review4Items = (manifest?.items || []).filter(item => item.review?.approvalSource === REVIEW4_APPROVAL_SOURCE);
  if (review4Items.length === 0) return [];
  const errors = [];
  const envelope = manifest.review4ApprovalEnvelope;
  const orderedIds = rows.map(row => row.id);
  if (review4Items.length !== rows.length || stableStringify(review4Items.map(item => item.id)) !== stableStringify(orderedIds)) errors.push('REVIEW4 applied manifest ordered ID coverage drift');
  if (!envelope || envelope.approvedCount !== rows.length || envelope.orderedIdsSha256 !== sha256(stableStringify(orderedIds))) errors.push('REVIEW4 applied manifest approval envelope coverage drift');
  if (envelope?.inventoryDigest !== review4InventoryDigest(rows) || envelope?.generationBoundarySha256 !== review4GenerationBoundaryDigest()) errors.push('REVIEW4 applied manifest inventory/generation boundary drift');
  if (!String(envelope?.reviewerActor || '').trim() || envelope?.reviewerSource !== REVIEW4_APPROVAL_REVIEWER_SOURCE || !/^[a-f0-9]{64}$/.test(String(envelope?.decisionArtifactSha256 || ''))) errors.push('REVIEW4 applied manifest reviewer/decision artifact drift');
  const approvals = [];
  const candidateDigests = new Set();
  const generationDigests = new Set();
  for (let index = 0; index < review4Items.length; index += 1) {
    const item = review4Items[index];
    const row = rows[index];
    const proof = item.semanticEvidence?.review4Proof;
    const approval = proof?.approval;
    approvals.push(approval);
    candidateDigests.add(proof?.candidateDigest);
    generationDigests.add(proof?.generationBoundarySha256);
    if (!proof || !approval || item.id !== row?.id || proof.featureContractSha256 !== sha256(`${row.feature}\n${row.pass}`) || approval.featureContractSha256 !== proof.featureContractSha256 ||
        approval.sourceFlowDigest !== proof.sourceFlowDigest || approval.verifierCommand !== proof.verifier?.command || approval.evidenceToken !== proof.evidenceToken ||
        approval.actionSymbol !== proof.roles?.action?.symbol || approval.stateSymbol !== proof.roles?.state?.symbol || approval.reviewedOn !== envelope?.reviewedOn ||
        approval.reviewerSource !== REVIEW4_APPROVAL_REVIEWER_SOURCE || approval.reviewerActor !== envelope?.reviewerActor || approval.reasonSha256 !== sha256(String(approval.reason || ''))) {
      errors.push(`${item.id} REVIEW4 applied embedded approval field drift`);
      continue;
    }
    const tokens = [item.id, row.feature, row.pass, proof.verifier?.command, proof.evidenceToken, proof.roles?.action?.symbol, proof.roles?.state?.symbol, proof.sourceFlowDigest].filter(Boolean);
    if (!tokens.every(token => String(approval.reason || '').includes(token))) errors.push(`${item.id} REVIEW4 applied embedded approval reason drift`);
  }
  if (candidateDigests.size !== 1 || !candidateDigests.has(envelope?.candidateDigest)) errors.push('REVIEW4 applied manifest mixed candidate digest');
  if (generationDigests.size !== 1 || !generationDigests.has(envelope?.generationBoundarySha256)) errors.push('REVIEW4 applied manifest mixed generation boundary digest');
  const approvalsSha256 = sha256(stableStringify(approvals));
  if (envelope?.approvalsDigest !== approvalsSha256 || envelope?.approvalsSha256 !== approvalsSha256) errors.push('REVIEW4 applied manifest approvals digest drift');
  return errors;
}

export function assertReview4AppliedManifestValid({ rows, manifest }) {
  const errors = validateReview4AppliedManifest({ rows, manifest });
  if (errors.length) throw new Error(`REVIEW4 applied manifest global validation failed: ${errors.join('; ')}`);
}

function validateReview4AppliedItem({ rootDir, row, item, evidence, errors }) {
  const proof = evidence.review4Proof;
  if (proof?.schema !== "media-server.feature-reviewed-source-flow.v1") {
    errors.push(`${row.id} REVIEW4 source proof schema drift`);
    return errors;
  }
  const compatibilityChain = evidence.callChain;
  const compatibilityRoles = [
    ["owner", "owner"],
    ["routeControl", "dispatch"],
    ["action", "action"],
    ["state", "state"],
    ["readback", "readback"],
  ];
  if (compatibilityChain?.schema !== REVIEW3_CALL_CHAIN_SCHEMA ||
      compatibilityChain?.digest !== proof.sourceFlowDigest ||
      compatibilityChain?.routeControlKind !== "review4-actual-dispatch-or-control") {
    errors.push(`${row.id} REVIEW4 compatibility call chain drift`);
  }
  for (const [compatibilityRole, proofRole] of compatibilityRoles) {
    const projected = compatibilityChain?.roles?.[compatibilityRole];
    const authoritative = proof.roles?.[proofRole];
    if (!projected || !authoritative ||
        projected.file !== authoritative.file ||
        projected.symbol !== authoritative.symbol ||
        projected.anchor !== authoritative.anchor ||
        projected.line !== authoritative.line ||
        projected.contextSha256 !== authoritative.contextSha256) {
      errors.push(`${row.id} REVIEW4 compatibility ${compatibilityRole} binding drift`);
    }
  }
  const expectedCompatibilityPairs = [
    ["owner", "routeControl"],
    ["routeControl", "action"],
    ["action", "state"],
    ["state", "readback"],
    ["readback", "verifierAssertion"],
  ];
  if (!Array.isArray(compatibilityChain?.edges) ||
      compatibilityChain.edges.length !== expectedCompatibilityPairs.length) {
    errors.push(`${row.id} REVIEW4 compatibility edge count drift`);
  } else {
    expectedCompatibilityPairs.forEach(([from, to], index) => {
      const edge = compatibilityChain.edges[index];
      if (edge.from !== from || edge.to !== to ||
          stableStringify(edge.proof) !== stableStringify(proof.edges?.[index])) {
        errors.push(`${row.id} REVIEW4 compatibility edge binding drift`);
      }
    });
  }
  errors.push(...review4EvidenceBindingErrors(item, proof));
  if (item.status !== SEMANTIC_REVIEW_STATUS ||
      item.review?.reviewer !== REVIEW4_APPROVAL_REVIEWER_SOURCE ||
      item.review?.sourceFlowDigest !== proof.sourceFlowDigest ||
      item.review?.approvalDigest !== proof.approvalDigest ||
      !/^[a-f0-9]{64}$/.test(String(proof.sourceFlowDigest)) ||
      !/^[a-f0-9]{64}$/.test(String(proof.approvalDigest))) {
    errors.push(`${row.id} REVIEW4 approval binding drift`);
  }
  const expectedFeatureContractSha256 = sha256(`${row.feature}\n${row.pass}`);
  const expectedSemanticObligation = buildReview4SemanticObligation(row, { rootDir });
  if (stableStringify(proof.semanticObligation) !== stableStringify(expectedSemanticObligation)) {
    errors.push(`${row.id} REVIEW4 typed semantic obligation drift`);
  }
  const expectedSourceFlowDigest = review4SourceFlowDigest({
    id: row.id,
    featureContractSha256: proof.featureContractSha256,
    flowKind: proof.flowKind,
    requirement: proof.requirement,
    evidenceMode: proof.evidenceMode,
    evidenceToken: proof.evidenceToken,
    sharedContract: proof.sharedContract,
    semanticObligation: proof.semanticObligation,
    verifier: proof.verifier,
    roles: proof.roles,
    edges: proof.edges,
    trustBindings: proof.trustBindings,
  });
  if (proof.featureContractSha256 !== expectedFeatureContractSha256 ||
      proof.sourceFlowDigest !== expectedSourceFlowDigest) {
    errors.push(`${row.id} REVIEW4 source-flow digest drift`);
  }
  if (proof.approval?.id !== row.id ||
      proof.approval?.decision !== "approved-source-flow" ||
      proof.approval?.reviewerSource !== REVIEW4_APPROVAL_REVIEWER_SOURCE ||
      proof.approval?.sourceFlowDigest !== proof.sourceFlowDigest ||
      !String(proof.approval?.reason || "").includes(row.id) ||
      !String(proof.approval?.reason || "").includes(proof.verifier?.command || "__missing__") ||
      !String(proof.approval?.reason || "").includes(proof.evidenceToken || "__missing__") ||
      !/^\d{4}-\d{2}-\d{2}$/.test(String(proof.approval?.reviewedOn || "")) ||
      sha256(JSON.stringify(proof.approval)) !== proof.approvalDigest) {
    errors.push(`${row.id} REVIEW4 embedded approval drift`);
  }
  const trustItem = resolveReview4TrustItem(rootDir, row.id, proof, errors);
  const resolvedRoles = trustItem.roles;
  const review4Dispatch = parseVerifiedReview4Dispatch(rootDir);
  // 승인된 edge의 결속은 원본 위치로 검사한다. 현재 읽기 view에만 좌표를 옮기며
  // 승인 proof/digest나 hard trust를 현행 값으로 덮어써서는 안 된다.
  for (const [index, edge] of (proof.edges || []).entries()) {
    for (const [field, role] of [["source", edge.from], ["target", edge.to]]) {
      if (edge[field] && edge[field] !== `${proof.roles?.[role]?.file}:${proof.roles?.[role]?.line}`) {
        errors.push(`${row.id} REVIEW4 edge-${index}:${field}-locator-unbound`);
      }
    }
  }
  if (Object.values(resolvedRoles).every(Boolean)) {
    const historicalTrustErrors = validateReview4TrustBindings(rootDir, trustItem, review4Dispatch);
    try {
      const currentItem = buildReview4CurrentItem(rootDir, trustItem, review4Dispatch);
      const successor = validateReview4CurrentSourceSuccessor({ rootDir, id: row.id, historicalProof: proof, currentItem });
      if (!successor.selected || successor.errors.length) errors.push(...historicalTrustErrors);
      errors.push(...successor.errors);
      errors.push(...validateReview4SemanticProof({ item: currentItem, dispatchIndex: review4Dispatch, rootDir }).map(error => `${row.id} REVIEW4 ${error}`));
    } catch (error) {
      errors.push(...historicalTrustErrors);
      errors.push(`${row.id} REVIEW4 current source unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (!/^[a-f0-9]{64}$/.test(String(proof.candidateDigest || ""))) {
    errors.push(`${row.id} REVIEW4 candidate digest missing from applied proof`);
  }
  const expectedPairs = [["owner", "dispatch"], ["dispatch", "action"], ["action", "state"], ["state", "readback"], ["readback", "verifier"]];
  if (!Array.isArray(proof.edges) || proof.edges.length !== expectedPairs.length) {
    errors.push(`${row.id} REVIEW4 edge count drift`);
  } else {
    expectedPairs.forEach(([from, to], index) => {
      const edge = proof.edges[index];
      if (edge.from !== from || edge.to !== to || !edge.kind || !edge.witness) {
        errors.push(`${row.id} REVIEW4 ${from}->${to} edge drift`);
      }
    });
  }
  if (proof.roles?.action?.file === proof.roles?.state?.file &&
      proof.roles?.action?.anchor === proof.roles?.state?.anchor) {
    errors.push(`${row.id} REVIEW4 action/state self comparison`);
  }
  if (proof.roles?.verifier?.file !== "server.sh" ||
      !String(proof.roles.verifier.anchor).includes(proof.verifier?.command || "__missing__")) {
    errors.push(`${row.id} REVIEW4 verifier dispatch drift`);
  }
  const expectedBehaviorSha = sha256(normalize(`${row.feature}\n${row.pass}`));
  if (evidence.stateOracle?.expectedBehaviorSha256 !== expectedBehaviorSha ||
      evidence.stateOracle?.expectedBehavior !== normalize(row.pass)) {
    errors.push(`${row.id} REVIEW4 state oracle drift`);
  }
  const assertion = evidence.verifierAssertion || {};
  if (assertion.file !== proof.roles.readback.file ||
      assertion.assertionAnchor !== proof.roles.readback.anchor ||
      assertion.command !== proof.verifier.command) {
    errors.push(`${row.id} REVIEW4 independent assertion drift`);
  }
  const digest = semanticDigest(row, evidence);
  if (assertion.assertedSemanticDigest !== digest || item.review?.semanticDigest !== digest) {
    errors.push(`${row.id} REVIEW4 semantic digest drift`);
  }
  return errors;
}

function resolveReview4TrustItem(rootDir, id, proof, errors) {
  const roles = Object.create(null);
  const names = new Set(["owner", "dispatch", "action", "state", "readback", "verifier", ...Object.keys(proof.roles || {})]);
  for (const role of names) {
    roles[role] = validateReview4DirectLocator(rootDir, id, role, proof.roles?.[role], errors, proof.trustBindings?.roles?.[role]);
  }
  return { id, status: "source-resolved-candidate", featureContractSha256: proof.featureContractSha256,
    flowKind: proof.flowKind, requirement: proof.requirement, evidenceMode: proof.evidenceMode,
    evidenceToken: proof.evidenceToken, sharedContract: proof.sharedContract, semanticObligation: proof.semanticObligation,
    verifier: proof.verifier, roles, edges: proof.edges, trustBindings: proof.trustBindings };
}

function buildReview4CurrentItem(rootDir, trustItem, dispatch) {
  const roles = trustItem.roles;
  return { ...trustItem, trustBindings: buildReview4TrustBindings(rootDir, trustItem, dispatch),
    edges: (trustItem.edges || []).map(edge => ({ ...edge,
      ...(edge.source ? { source: `${roles[edge.from]?.file}:${roles[edge.from]?.line}` } : {}),
      ...(edge.target ? { target: `${roles[edge.to]?.file}:${roles[edge.to]?.line}` } : {}),
    })) };
}

// 검토자는 본 검증기와 같은 locator·trust 해석을 사용한다. 이 조회는 승인을 만들지 않는다.
export function inspectReview4CurrentSource({ rootDir, id, historicalProof }) {
  const errors = [];
  const item = resolveReview4TrustItem(rootDir, id, historicalProof, errors);
  if (errors.length || !Object.values(item.roles).every(Boolean)) return { errors, currentItem: null };
  const dispatch = parseVerifiedReview4Dispatch(rootDir);
  const currentItem = buildReview4CurrentItem(rootDir, item, dispatch);
  errors.push(...validateReview4SemanticProof({ item: currentItem, dispatchIndex: dispatch, rootDir }));
  return { errors, currentItem };
}

// 현행 독립 승인은 과거 proof를 대체하지 않고 각 기록에 명시된 기능과 소스 바이트에만 적용한다.
// 승인 파일이 없는 과거 트리는 기존 hard-trust 검사를 그대로 사용한다.
// 독립 원장의 실제 발급 후 별도 등록하는 content-addressed 신뢰점이다.
// 등록 전에는 모든 기존 successor 검사를 원래 승인 바이트에 그대로 적용한다.
const currentLedgerRegistration = {
  "candidateDigest": "5f496d1bff206ea2779ce4e5662409b442a1740122f146daa64b03b1a6b4a063",
  "reviewedTree": "84cf1bafd8f4d81f3d417a2de69040c5e4607c8f",
  "priorAudit": "4c69bd3a6bf77a6f5212a807ec01c1e1f684b2db36c9e5fbecae56806cd731f5",
  "priorApproval": "b26f1a9b449f55d350367d80b12ac19586e42671541792c857785444705e12d5",
  "files": {
    "docs/project-feature-test-inventory.md": "4fcaf8e5e1a3fd5e62fd4c4975229fa225e814b8ae61adfc491c06cb36381c78",
    "include/analysis/analysis_manager.h": "2848a30238103504f0403123f259eed04f4df1e90ae8bb3fadc8096c9f42d92e",
    "include/app_config.h": "127b0350d89fbf7d11c92ccc4c00bd7f02e3cff35f5cb7b45511e67a092f6e48",
    "include/application/media_server_application.h": "e65e23fa6ffd5a921974a337fece515a7f312b33a1593c46c2aca1fcf3581c07",
    "include/core/packet_admission_options.h": "d2cfba045573dc07539afb4c7dc792bcd9dbd3932919d636b3e3f3452b26246e",
    "include/core/packet_admission_service.h": "a603630c2ea19772ce0a5c379efb48816393ff88a5e6d2b9a04fb92960cf9f58",
    "include/core/shared_stream.h": "ba402d306851800018a3b33a3db45b575fb0e2230a357193612a26c7b0d67c8b",
    "include/core/stop_context.h": "0a5090c10cb9ec08397d3799d6fbd3d26dbb1cbfba4039be775b56811ca94eb7",
    "include/ingress/http_auth.h": "b25ad169b07054bce69fc4a109b7d37522cd92308216112ec257795c69fce012",
    "include/ingress/recording_http_observation.h": "06b717108bca0047f46019b2bbeeb868d1532a11008c239b5dec697e6de41a45",
    "include/ingress/recording_request_gate.h": "eb55c42986d10349d3463d46b90987ddbff409ae17ec0c5177737c30bfb53539",
    "include/media_types.h": "8b4a1b35ddf9b87272cede89664212447f3e9da3f0a552a6a3c3158688fe60af",
    "include/recording/recording_blocker_observation.h": "98a8986332db095c2c2eb181b94fa1caad1881e62ed821fd5a25ab12dc484d4a",
    "include/recording/recording_dts_evidence_v2.h": "75fe465df4621554163e0bf97414c45470401e64906ce9b29699b155b9bb7780",
    "include/recording/recording_latency_trace.h": "b6af75006db76436fcb3fa4e230de23e57fb7a018aaaaa324653a0ee226ba723",
    "include/recording/recording_operation_trace.h": "6fcff4e4372394d0e2a7460c2db7ba14f535898170f180091684862839b8fb79",
    "include/recording/recording_search_capture_test_hooks.h": "eabd3de7dd38e578bcd40b26a2c0b900df0d4a9a1a281a5abac780b5e9a90992",
    "include/recording/recording_search_diagnostic.h": "256f5979234a11956d71418bb71ab38fe47200b5e4865972bbf41f77b557a39f",
    "include/recording/recording_search_reader.h": "17ec2f77f4ecc8a7290001d608d8cfc7b18fd6a6ff386d5e39083e55bddb16b4",
    "include/recording/recording_shutdown_phase.h": "acca1b7426373fdea51946d07b71eb8fbd2a2541546a658a3ff4b5113f4ff40d",
    "include/recording/recording_state_trace.h": "c8c243814dc412af6f2251250b7307be1f3c4a27843948085508f89b5e8af9d1",
    "include/recording/recording_stop.h": "39858be8e8c61fb984221065807a2de82923febb16c13a912d58f36796ae166f",
    "include/recording/shutdown_diagnostic.h": "1ac597bd3de315a0063c784f4371d9b255b6784a0d87f3490edd2fbee04c5ffe",
    "packaging/native-memory/binary-binding.cmake": "d7e9805cb598e6a639868273e885adaea7b11904bd7fd43181605fa84f9fb20c",
    "packaging/native-memory/cargo-host.sh": "32a7e6447bb794b85f1d01704a1caffa23b5969d5406b6f2b887964ce9ecf85c",
    "packaging/native-memory/pkgconfig_path.py": "4953d006fb6550f8a4fa80cfbbc40f2fb1004f59fff6ff62faa3aa694ab4f90e",
    "scripts/internal/env_common.sh": "c93ad810ff235f4e7513fa6399c5f54962b6f808d257cec8b55826a0eca39db1",
    "scripts/internal/official_sdk_child.keys": "f1416048db3b8234fd900c0965c6b5097a1560678d4bd3278ce4002d1fc95e4a",
    "scripts/internal/official_sdk_child.mjs": "b81887ea0e3abf86e8e7afaa05b55a2ed959fa27183fd76806e4230d9f231173",
    "scripts/internal/official_test_browser.mjs": "b197194c90843e0561a19920e6a3061b349e73aa4ee6644fe19cf37947ce9eb8",
    "scripts/internal/official_test_environment.sh": "b787fdd34656b822792023eae33f98e2d0eeab6e2a867acd73618037384875d0",
    "scripts/internal/produce_v390_review4_migration_aware_approvals.mjs": "dd2a0ffe5f82285aa778b7919713f715162af5f86ebf126e464e49eee80bdab8",
    "scripts/internal/run_v390_ui_native_exact_cases.mjs": "71565dbfbac9a75a721e7d1bb4c4945e7376ac0b1ce9f7fce824eeca8591d2ae",
    "scripts/internal/v390_ui_case_runtime.mjs": "c0dc8664dfd22bd84b448ca10ae2d1c07b8d000a92497d7e5e2f8a364fd684b0",
    "scripts/internal/v390_ui_exact_core_oracles.mjs": "69059a07d34c383741239410f0eedeb8564bd7b45c28ef546fe73d86c805aa59",
    "scripts/internal/v390_ui_native_exact_cases_lib.mjs": "bb9a6ef62a2b9afd42a4aa1864b1341d3ed23d9be0780e1b009af8e2d57bc617",
    "scripts/internal/verify_auth_bootstrap.sh": "6ac817601fe41f74929ae35421999bf88e37ac66e10a9e4e7f3f4be853ec4c6c",
    "scripts/internal/verify_auth_routes.sh": "0710b1abd85b87252cba4aa79975542c0a0552727dbbdd1bf643702803a6fb2c",
    "scripts/internal/verify_auth_users.sh": "100f58f7a5aac3dc67fd8cb0b7f2e9329e34d78f55ca06ef9dacbde119f8bbd4",
    "scripts/internal/verify_auth_workflow.sh": "99ab664aed51ab9947ef5449694a7db5dbdbbb2fbb1c11da6eca0f6ab92e6b92",
    "scripts/internal/verify_codec_matrix.sh": "e82b91a1fafb85b29300e6d34103deeee090d4fa789325899eea89ac86d72b8f",
    "scripts/internal/verify_ops_source_lifecycle.mjs": "7d258b50c23c3fa143cdfc8f60cff3fda78d4a4388fa99004b8cd57fe7f5766c",
    "scripts/internal/verify_ops_source_registry_api.mjs": "1f4402eb7efe106857ea38ff9a1aaf7b4ea5cc56732d11d094648ddcfe4a774f",
    "scripts/internal/verify_ops_ui_click_e2e.mjs": "b1bcda68156019e0fda10f254aa043a35b91ded87f6727d378fd715f3e008dca",
    "scripts/internal/verify_v390_backup_recovery_handoff_validation.mjs": "1c1d06bae07055d9ed51053a683c910388dac87491f4cb90c80116ba4f94a6f8",
    "scripts/internal/verify_v390_reid_readiness_consistency.mjs": "3cb66c9b3c3f5d06a709f6a2059db552934c9dba4ad046d3dbb66636e0c2c3ea",
    "scripts/internal/verify_v390_review4_lab_core_api.mjs": "f8a115e01984b928b88f6564c932bcb9d44a658496f9a42eed93e465bb892a1d",
    "scripts/internal/verify_v390_ui_exact_core_oracles_contract.mjs": "df74a35ea362070afdad00b512ebb0344a0f8f41d10027c33773592a6f315eb3",
    "scripts/internal/verify_webrtc_va_metadata.mjs": "677d410dbd37a81c07d5482be4fb2eff3bc938ab7a33b233b92fd36812dbca2f",
    "scripts/internal/verify_whep_local_signaling.mjs": "021ff6be71cabfc2d3ecfcb4fc41263e01f9a546e7603a635413737dd3c5cafa",
    "server.sh": "ee5d64e93c1091c43f50961b7ebe191cb59a5809116e13fff510d44725ec63d7",
    "src/analysis/analysis_manager.cpp": "657b619f9c7f72f873d09ca397e071d075f55203063f0aba032943b99fbe071a",
    "src/analysis/raw_video_decoder.cpp": "3e11d269d36b235c2aef067615812a5467059371104b89712dff56551322732a",
    "src/analysis/siglip2_encoder.cpp": "b5b51afc452153bbbf43778a7595de56361cb756e8dcef9c39ababce2db7a366",
    "src/core/shared_stream.cpp": "97d877948184db310c3ddffddb23b4a446d9ec6f83ea4092ff590eab389e7b70",
    "src/core/source_factory.cpp": "4586889744423516ec0f4d5217c76456176a2cd78eeb6315798359308fbe7df2",
    "src/ingress/http_auth.cpp": "fcf6c9066015f59fd8fd7fcba477f9b4a572f74fc858b575941c9f05765a2ce0",
    "src/ingress/product_ui_auth_pages.cpp": "258316da5bb317e557794e290b6bfe611050914121bf5e73eb46ac35a65f9cfe",
    "src/ingress/product_ui_ops_sources_script.cpp": "4e3c965ad5a9c6cf42ca79693ea5ee8461617b95f048b4868e0a3e45b933fb04",
    "src/ingress/recording_search_application_service.cpp": "ce1acac37e72e1747f555b1a9e6a7dfab0d22e492cfe4f9bca0f541304c0ac9a",
    "src/ingress/visual_search_application_service.cpp": "0ebfd495bab19ec67e9988032514ccf31bafe9fd9e95a8827e017da88ed68232",
    "src/ingress/webrtc_http_server.cpp": "a814586e533d174a584661b975279bfb8fb3175e4994433513c6f5c410554d37",
    "src/ingress/webrtc_http_server_ops_foundation.cpp": "9d50fbae07a2255a7fb2d4204851f4f84b48193e9da7285b21aa4f4f62dd8a60",
    "src/ingress/webrtc_http_server_ops_incidents.cpp": "5657d650f0b0caad2947adf7c515e94a82c62d8802eda9656ffdccd98084da36",
    "src/ingress/webrtc_http_server_runtime.cpp": "a612f82f9b55b8e1e676ca5d1903420f7f03bd47448c5c1553d074d8e68ff8bf",
    "src/ingress/webrtc_source_session.cpp": "dc71912933dc4ee8398e3de247e497f4f2a021723c81ddca85a4852efe1680f2",
    "src/recording/analysis_observation_projector.cpp": "6db89be1d4ece2118ccdc9ec64634f6acf2871fda889e89ff394d8e208f9d378",
    "src/recording/event_recording_bridge.cpp": "3c8ff674156ddfc24fa849227e5d2b73a0f190e2660560fa1a4ff1ca9b8888b5",
    "src/recording/evidence_package_builder.cpp": "b8581dcf07269edae64f3dfe761948831fad92913ad9a56f409a12713ab73272",
    "src/recording/gstreamer_segment_writer.cpp": "69ea8400a8be777092c055d2d672203e62983ada22c7892572e340d07962e4dc",
    "src/recording/recording_catalog.cpp": "69ca17fa475100f6b0b251d2249650c7ee77b4ac1ffa73f7e9f1f3e674ad52cd",
    "src/recording/recording_read_service.cpp": "ab2a490bafa905e2e1c9f9adab44f683043c4494451b0cf837d2122ae82fefa3",
    "src/recording/recording_search_reader.cpp": "19244395814056772797daec2f0664f2e5b3989eafe8fdd40cd70e07cdfadb25",
    "src/recording/recording_search_snapshots.cpp": "c119acfa52c79fdd9d4dd79857ad05af6468c7867d722c2250918fe01cf4bb49",
    "src/recording/recording_search_source.cpp": "91459060e1ed5b5512ac94a18109bfe0d5312ac209b6e3dc039bee5ec0731be6",
    "src/recording/recording_session_service.cpp": "8c55bb849cdaa546f7f592c608917c137f3356762c67bcd79cc92a9bfd3398c2",
    "src/recording/recording_supervisor.cpp": "0d6361ab35382b9283dc04238b24a97f68a28a301af5f3bae9f001f175757fbc",
    "src/recording/recording_visual_source.cpp": "821853faf8482a70c9f982558ead4760d60f131423986f1aee1d337772c713c1",
    "src/recording/retention_coordinator.cpp": "f58c6ee91eaa3ddbb6eca121698544fe60d4ebe90440cda628005cedf765ffa8",
    "src/recording/visual_index_worker.cpp": "fb9dde4dd3033e253084e7ee8a67c1270a5affd478faac44c899f2f77cbb57ed",
    "src/recording/visual_search_index.cpp": "28de64c748eff608f3ed34413b306c1d506b50e5406a695b2e7d36233774cbbb",
    "test/fixtures/ci296_current_source_review_v1.json": "472bfb89bed6070011c6bf6582fcb40e64d2837ba3805f065314ece73e3ca677",
    "test/fixtures/ops174_current_source_review_v1.json": "b9d07c162651c8c7b820233ebadbbc09aa373d73d8054bda685b09a22658c53e",
    "test/fixtures/project_feature_implementation_evidence.json": "849b41f73e18ed2cc2f5115f61db919940b9b2c260db2381a89eada1924ddab8",
    "test/fixtures/v390_review4_feature_semantic_source_approvals.json": "b1ccf59e86ef24600af5a3aa9b21cdceaf333672a6ae9b568c7af8a5ca733b96",
    "test/fixtures/v390_review4_feature_semantic_source_audit.json": "7269f29dab3696859088109a2eeb334084b836f518f29f4e41b491c25d14a9d5",
    "test/fixtures/v390_ui_native_exact_cases.json": "816571ecaafe122fc795038f18664003dda509b10e32e047a429bea84a9fbebd",
    "test/fixtures/v450_review4_independent_package.json": "06f2919e76fa5b98081412080dc14771bf1aced368f75b4c1c08e2056ebc42ac",
    "test/fixtures/v450_review4_scoped_decision.json": "4e8091a332986147b2bfcac92165d30dce3d5a9795e0bebdeb471d7205ef279f",
    "test/fixtures/v450_review4_source_proof_migration.json": "57118df8e87cca02a58f72da52e27755ddf7ca459537273ad6242b2bfa4ae9e0"
  }
};
// 등록된 digest 집합의 파싱 결과만 보존한다. 현재 파일의 신뢰 판정은 호출마다 새로 한다.
const parsedLedgers = new WeakMap();

function ledgerVersion(rootDir, file) {
  requireCi296(path.isAbsolute(rootDir) && fs.realpathSync(rootDir) === rootDir, "invalid ledger root");
  requireCi296(!path.isAbsolute(file) && file.split("/").every(part => part && part !== "." && part !== ".."), "invalid ledger file");
  let cursor = rootDir;
  for (const part of file.split("/")) {
    cursor = path.join(cursor, part);
    const meta = fs.lstatSync(cursor, { bigint: true, throwIfNoEntry: false });
    if (!meta) return null;
    requireCi296(cursor === path.join(rootDir, file) ? meta.isFile() : meta.isDirectory(), "invalid ledger input type: " + file);
    if (cursor === path.join(rootDir, file)) return [meta.dev, meta.ino, meta.size, meta.mtimeNs, meta.ctimeNs].join("/");
  }
}

// 기능 986행의 원래 승인은 당시 문서 바이트에 귀속된다. 출시 결과를 연결한 단일 문장만 역대조한다.
export function matchesReleaseInventorySuccessor(content, expected) {
  content = historicalInventoryBytes(content);
  if (sha256(content) === expected && expected === currentLedgerRegistration.files["docs/project-feature-test-inventory.md"]) return true;
  if (expected !== currentLedgerRegistration.files["docs/project-feature-test-inventory.md"] ||
      sha256(content) !== "4fcaf8e5e1a3fd5e62fd4c4975229fa225e814b8ae61adfc491c06cb36381c78") return false;
  const historical = content.toString().replace(
    "그대로 보존한다. 이후 동결 제품의 [일반 미디어120분 실행 결과](release-notes-v4.5.0.md#검증과-배포-경계)는 63회 반복·exit 0이다. 아래 E03 계획의 NOT_RUN과 모델 채택 전 Q01/N03 보류를 유지한다.",
    "그대로 보존한다. 일반120분 미실행·모델 활성 Gate 보류·현재 거부 검사 결과를 서로 대체하지 않는다.");
  return sha256(historical) === expected;
}

function ownerAnchor(owners,file) {
  if (!Object.hasOwn(currentLedgerRegistration.files, file)) return [];
  const impact = owners[file];
  const original = currentLedgerRegistration.files[file];
  if (!impact) return {original,features:[]};
  if (impact.previous !== original || typeof impact.rationale !== 'string' || !impact.rationale.trim()) return [];
  return {original,current:impact.current,features:impact.features};
}

// 게시 초안은 직전 독립 결정에 고정된 소유자로 대조한다. 새 코드의 최종 승인과는 구분한다.
export function publicationOwners(root) {
  const raw=readCi296BoundFile(root,'test/fixtures/feature-reviews/'+successorDigest+'.json');
  requireCi296(sha256(raw)===successorDigest,'publication ledger owner digest differs');
  const decision=JSON.parse(raw);
  requireCi296(decision.decision==='approved','publication ledger owners not reviewed');
  return file=>ownerAnchor(decision.ledgerOwners??{},file);
}

// 원장 단독 파일의 영향 집합은 구현자가 제출한 기능 목록과 독립적으로 결속한다.
export function ledgerInputReviewer(root) {
  let reviewedOwners;
  const review = createLegacyInputReviewer(root, (file, actualHash) => {
    if (!reviewedOwners) reviewedOwners = validateProductReviewPolicy(root).current.ledgerOwners ?? {};
    return ownerAnchor(reviewedOwners,file);
  });
  const assertRegistry = review.assertCurrent;
  review.assertCurrent = () => {
    assertRegistry();
    if (reviewedOwners) validateProductReviewPolicy(root);
  };
  return review;
}

// 한 묶음의 현행 변경 결정만 공유한다. 사용된 결정은 반환 직전 새 판독으로 재확인한다.
const batchReviewers = new Map();
export function withLegacySourceReviews(root, validate) {
  if (batchReviewers.has(root)) throw new Error('nested source review batch');
  const first = ledgerInputReviewer(root);
  const history = ledgerHistory(root);
  const used = new Map(), rejected = new Map();
  const review = (file, hash) => {
    // 같은 동기 검사에서 이미 거부한 파일은 뒤 행에서도 실패를 유지한다.
    if (rejected.has(file)) {
      const failure = rejected.get(file);
      if (failure) throw failure;
      return false;
    }
    // 같은 묶음의 같은 파일·해시에 성공한 이력만 재사용한다.
    // 누락(null)도 하나의 입력이며 변경된 해시로 이전 결정을 덮어쓰지 않는다.
    if (used.has(file)) return used.get(file) === hash;
    let approved;
    try { approved = first(file, hash); }
    catch (error) { rejected.set(file, error); throw error; }
    if (approved) used.set(file, hash);
    else rejected.set(file, null);
    return approved;
  };
  const batch = {review,history,assertCurrent:first.assertCurrent};
  batchReviewers.set(root,batch);
  try {
    const result = validate();
    // 마지막 행과 반환 사이의 변경도 실제 파일을 다시 열어 확인한다.
    if (batch.ledger) {
      const final = verifiedLedgerSnapshot(root, currentLedgerRegistration, batch.ledger);
      requireCi296(final.versionKey === batch.ledger.versionKey, "ledger input changed during validation");
    }
    requireCi296(ledgerHistory(root).head===history.head,"ledger history changed during validation");
    const finalRead = ledgerInputReviewer(root);
    for (const [file, hash] of used) {
      requireCi296(finalRead(file, hash), 'source review changed during validation: ' + file);
    }
    history.assertHead();
    return result;
  } finally {
    batchReviewers.delete(root);
  }
}

// 변경·누락은 파싱 캐시가 있더라도 거절한다. 해시와 JSON 해석에 같은 바이트를 쓴다.
function verifiedLedgerSnapshot(rootDir, pin, previous) {
  const batch = batchReviewers.get(rootDir);
  const {review:reviewedInput,history} = batch ?? {review:ledgerInputReviewer(rootDir),history:ledgerHistory(rootDir)};
  if (batch) history.assertHead();
  readLifecycleSourceReview(rootDir);
  const versions = new Map();
  const bytes = new Map();
  for (const file of Object.keys(pin.files)) versions.set(file, ledgerVersion(rootDir, file));
  const versionKey = JSON.stringify([rootDir, ...versions]);
  const retainBytes = previous?.versionKey !== versionKey;
  for (const [file, digest] of Object.entries(pin.files)) {
    if (versions.get(file) === null) {
      requireCi296(reviewedInput(file, null), "missing enrolled ledger input: " + file);
      continue;
    }
    const fd = fs.openSync(path.join(rootDir, file), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
      const meta = fs.fstatSync(fd, { bigint: true });
      requireCi296(meta.isFile() && [meta.dev, meta.ino, meta.size, meta.mtimeNs, meta.ctimeNs].join("/") === versions.get(file), "ledger input replaced: " + file);
      const content = fs.readFileSync(fd);
      const actualHash = sha256(content);
      requireCi296(history.unchanged(file,actualHash,meta.mode & 0o100n ? "100755" : "100644") || (file === "docs/project-feature-test-inventory.md" &&
        matchesReleaseInventorySuccessor(content, digest)) || reviewedInput(file,actualHash), "enrolled ledger input drift: " + file);
      if (retainBytes) bytes.set(file, content);
    } finally { fs.closeSync(fd); }
  }
  for (const [file, version] of versions) requireCi296(ledgerVersion(rootDir, file) === version, "ledger input changed during validation: " + file);
  // 원장 밖의 등록·검토 원문과 제품 입력도 현재 바이트·경로·모드로 대조한다.
  if (batch) {
    batch.assertCurrent();
    history.assertHead();
  }
  return { versionKey, bytes };
}

// 모든 제품 역할을 이관한 경우에도 현행 checkout의 역사 원장과 승인 입력은 대조한다.
export function validateCurrentSourceLedger(rootDir) {
  verifiedLedgerSnapshot(rootDir, currentLedgerRegistration, null);
}

function enrolledCurrentSource(rootDir, id, proof, currentItem) {
  const pin = currentLedgerRegistration;
  if (!pin || pin.candidateDigest !== proof?.candidateDigest) return null;
  try {
    const previous = parsedLedgers.get(pin);
    // 같은 동기 검사 안에서 승인 원장을 한 번 읽고 반환 전에 전체 바이트와 신원을 재대조한다.
    const batch = batchReviewers.get(rootDir);
    const snapshot = batch?.ledger ?? verifiedLedgerSnapshot(rootDir, pin, batch ? null : previous);
    if (batch) batch.ledger = snapshot;
    const { versionKey, bytes } = snapshot;
    let enrolled = previous?.rows;
    if (previous?.versionKey !== versionKey) {
      const read = name => JSON.parse(bytes.get("test/fixtures/" + name).toString("utf8"));
      const audit = read("v390_review4_feature_semantic_source_audit.json");
      const approvals = read("v390_review4_feature_semantic_source_approvals.json");
      const manifest = read("project_feature_implementation_evidence.json");
      const decision = read("v450_review4_scoped_decision.json");
      const pkg = read("v450_review4_independent_package.json");
      const prefix = "test/fixtures/";
      requireCi296(audit.candidateDigest === pin.candidateDigest && approvals.candidateDigest === pin.candidateDigest &&
        approvals.reviewPackageSha256 === pin.files[prefix + "v450_review4_independent_package.json"] &&
        approvals.decisionArtifactSha256 === (pin.originalDecisionSha256 ?? pin.files[prefix + "v450_review4_scoped_decision.json"]) &&
        manifest.review4ApprovalEnvelope?.decisionArtifactSha256 === approvals.decisionArtifactSha256 &&
        decision.verdict === "approved" && decision.reviewerIsCandidateGenerator === false &&
        decision.reviewPackage?.sha256 === approvals.reviewPackageSha256 && pkg.candidate?.candidateDigest === pin.candidateDigest &&
        pkg.bindings?.stagedEquivalentTreeOid === pin.reviewedTree && approvals.priorAuditSha256 === pin.priorAudit &&
        approvals.priorApprovalLedgerSha256 === pin.priorApproval, "enrolled independent authority or predecessor drift");
      requireCi296(audit.items.length === 986 && manifest.items.length === 986 && approvals.approvals.length === 986, "enrolled ledger coverage drift");
      enrolled = new Map();
      for (const [index, item] of manifest.items.entries()) {
        const approved = item.semanticEvidence?.review4Proof;
        requireCi296(approved?.candidateDigest === pin.candidateDigest && item.id === audit.items[index].id &&
          item.id === approvals.approvals[index].id && !enrolled.has(item.id), "enrolled proof order drift");
        enrolled.set(item.id, sha256(stableStringify(approved)));
      }
      parsedLedgers.set(pin, { versionKey, rows: enrolled });
    }
    requireCi296(enrolled.get(id) === sha256(stableStringify(proof)), "enrolled predecessor proof drift");
    if (id === 'SAFE-200' && fs.existsSync(path.join(rootDir,'test/fixtures/v460_feature_registry_source_review.json'))) {
      const bytes = readCi296BoundFile(rootDir,'test/fixtures/v460_feature_registry_source_review.json');
      const decision = JSON.parse(bytes);
      requireCi296(sha256(bytes) === registryReviewDigest && decision.id === id && decision.kind === 'independent-verifier-only' &&
        decision.predecessor === sha256(stableStringify(proof)) && decision.current === sha256(stableStringify(currentItem)),
        'registry coverage source decision drift');
      validateProductReviewPolicy(rootDir);
      for (const [file, hash] of Object.entries(decision.files)) {
        requireCi296(matchesReviewedFile(rootDir,file,hash),'registry coverage input drift: '+file);
      }
    } else if (validateLifecycleSourceSuccessor(rootDir, id, proof, currentItem)) {
      // P0-3의 별도 결정은 원본 986행과 P0-2 결정을 보존한 네 현행 흐름만 승인한다.
    } else if (validateValidationScopeSuccessor(rootDir, id, proof, currentItem)) {
      // 원장 및 해당 predecessor proof 검증을 통과한 네 기능만 현행 승인으로 전이한다.
    } else if (id === "OPS-179") {
      validateOps179VerifierSuccessor(rootDir, id, proof, currentItem);
    } else if (Object.values(proof.trustBindings.roles).some(role => role.file === SEARCH_SCOPE_UI_SOURCE)) {
      validateSearchScopeDisplaySuccessor(rootDir, id, proof, currentItem);
    } else {
      requireCi296(review4SourceFlowDigest(currentItem) === proof.sourceFlowDigest &&
        stableStringify(currentItem.trustBindings) === stableStringify(proof.trustBindings), "enrolled current proof drift");
    }
    return { selected: true, errors: [] };
  } catch (error) {
    parsedLedgers.delete(pin);
    return { selected: true, errors: [id + " enrolled ledger: " + error.message] };
  }
}

const registryReviewDigest = '2e74d6666b0c71b2f22510b64faae70e8c6e3a4963cde59c21e77b8901ff461b';
const ciReviewDigest = '1ba9568d2c87a9a12eaf68bf359d550c5651f7733f4d4e79c1742cd21125e488';
const ciReviewFile = "test/fixtures/v460_ci_source_review.json";
const policyReviewFile = 'test/fixtures/v460_product_review_policy_decision.json';
const policyReviewDigest = 'ed6b530ebed60c05b9495c4ba76833d95e0e8a5a2ae34d55434cddfa68c932b1';
const successorFile = 'test/fixtures/v460_product_review_successor.json';
const firstSuccessorDigest = 'b64579ab47fec3a0dadfe63797ea7ccdc96cb25aaff3fc7b2b325c297ef268c9';
const successorDigest = '4ec533eebb1f4ce97ec28259323fd00570dbe93e3709e8c6c2e6d55da5de0cae';

// 최초 반환 원본과 이후 내용 지문으로 저장한 독립 결정을 같은 선행 관계로 확인한다.
export function validateProductReviewPolicy(rootDir) {
  const previousRaw = readCi296BoundFile(rootDir, policyReviewFile);
  requireCi296(sha256(previousRaw) === policyReviewDigest, 'product review policy decision drift');
  const previous = JSON.parse(previousRaw);
  requireCi296(previous.decision === 'approved' && previous.registryPredecessor === registryReviewDigest &&
    previous.ciPredecessor === ciReviewDigest, 'product review policy predecessor drift');

  const steps = [], decisionFiles = [], visited = new Set();
  let pin = successorDigest;
  while (pin !== policyReviewDigest) {
    requireCi296(/^[0-9a-f]{64}$/.test(pin) && !visited.has(pin), 'product review predecessor chain drift');
    visited.add(pin);
    const file = pin === firstSuccessorDigest ? successorFile : 'test/fixtures/feature-reviews/' + pin + '.json';
    const raw = readCi296BoundFile(rootDir, file);
    requireCi296(sha256(raw) === pin, 'product review successor decision drift');
    const decision = JSON.parse(raw);
    requireCi296(decision.schema === 'media-server.product-review-policy-source-successor.v1' &&
      decision.decision === 'approved', 'product review successor approval drift');
    decisionFiles.push(file);
    steps.unshift(decision);
    pin = decision.predecessor;
  }
  requireCi296(decisionFiles.at(-1) === successorFile, 'product review first successor drift');
  const inputs = {...previous.inputs};
  let frozen = previous.ledgerOwners || {};
  for (const step of steps) {
    for (const [file,owner] of Object.entries(frozen)) {
      requireCi296(JSON.stringify(step.ledgerOwners?.[file])===JSON.stringify(owner),'frozen ledger owner drift: '+file);
    }
    frozen=step.ledgerOwners || {};
    requireCi296(Object.keys(step.previous).every(file => Object.hasOwn(step.inputs,file)),
      'product review predecessor input set drift');
    for (const [file, hash] of Object.entries(step.inputs)) {
      requireCi296(/^[0-9a-f]{64}$/.test(hash) && (!Object.hasOwn(step.previous,file) || /^[0-9a-f]{64}$/.test(step.previous[file])) &&
        (!Object.hasOwn(inputs,file) || inputs[file] === step.previous[file]), 'product review input predecessor drift: ' + file);
      inputs[file] = hash;
    }
  }
  const current = steps.at(-1);
  const code = readCi296BoundFile(rootDir, 'scripts/internal/feature_semantic_evidence_lib.mjs').toString('utf8');
  const normalized = code.replace("const successorDigest = '" + successorDigest + "';",
    "const successorDigest = 'PENDING_INDEPENDENT_REVIEW';");
  requireCi296(sha256(normalized) === current.normalizedTrustCode, 'product policy trust code input drift');
  for (const [file, hash] of Object.entries(inputs)) {
    requireCi296(sha256(readCi296BoundFile(rootDir, file)) === hash, 'product policy input drift: ' + file);
  }
  return {previous, current, steps, decisionFiles, inputs};
}

function matchesPolicyTransition(rootDir, file, expected, actual, policy) {
  const {previous, steps, inputs} = policy ?? validateProductReviewPolicy(rootDir);
  if (inputs[file] !== actual) return false;
  let hash = expected;
  for (const decision of [previous, ...steps]) {
    if (Object.hasOwn(decision.inputs,file) && decision.previous[file] === hash) hash = decision.inputs[file];
  }
  return hash === actual;
}
// 역사 승인에 들어간 파일의 정확한 이전·현재 바이트만 새 독립 결정으로 연결한다.
function matchesCiReview(rootDir,file,previous,actual,policy) {
  if (!fs.existsSync(path.join(rootDir,ciReviewFile))) return false;
  const raw=readCi296BoundFile(rootDir,ciReviewFile);
  requireCi296(sha256(raw)===ciReviewDigest,"CI source independent review artifact drift");
  const review=JSON.parse(raw);
  const transition = review.transitions[file];
  if (transition?.previous!==previous) return false;
  if (transition.current!==actual && !matchesPolicyTransition(rootDir,file,transition.current,actual,policy)) return false;
  requireCi296(review.base==="d6d92c4f262e03ad8072f48b4f6f93303457fd97" && review.decision==="approve" &&
    review.predecessor===LIFECYCLE_SOURCE_REVIEW_SHA256 && review.registryDecision===registryReviewDigest,
    "CI source review predecessor differs");
  return Object.entries(review.inputs).every(([input,expected])=>{
    const observed = sha256(readCi296BoundFile(rootDir,input));
    return observed===expected || matchesPolicyTransition(rootDir,input,expected,observed,policy);
  });
}
function matchesReviewedFile(rootDir,file,expected,policy) {
  const actual=sha256(readCi296BoundFile(rootDir,file));
  return actual===expected || matchesCiReview(rootDir,file,expected,actual,policy) || matchesPolicyTransition(rootDir,file,expected,actual,policy);
}
const SEARCH_SCOPE_UI_SOURCE = "src/ingress/product_ui_page_scripts.cpp";

const LIFECYCLE_SOURCE_REVIEW_FILE = "test/fixtures/v460_lifecycle_source_review.json";
// 고정 후보를 독립 검토한 뒤 등록한 결정의 정확한 바이트만 허용한다.
const LIFECYCLE_SOURCE_REVIEW_SHA256 = "8e72372aa18d20e494ef48e9d0c03c55448784e31316cd62449fa0ecfac562b2";

function readLifecycleSourceReview(rootDir) {
  if (!fs.existsSync(path.join(rootDir, LIFECYCLE_SOURCE_REVIEW_FILE))) return null;
  const bytes = readCi296BoundFile(rootDir, LIFECYCLE_SOURCE_REVIEW_FILE);
  requireCi296(/^[a-f0-9]{64}$/.test(LIFECYCLE_SOURCE_REVIEW_SHA256) &&
    sha256(bytes) === LIFECYCLE_SOURCE_REVIEW_SHA256, "lifecycle source review artifact drift");
  const review = JSON.parse(bytes.toString("utf8"));
  requireCi296(review.schema === "media-server.lifecycle-source-independent-review.v1" &&
    review.decision === "approve" && review.approvalKind === "current-source-flow-only" &&
    review.reviewer?.independentFromImplementer === true && review.scope?.executionEvidence === false &&
    review.reviewedBaseCommit === "f63d54a21c78d3d90296225ffe8e2a6e2fbd8a2f" &&
    review.scope?.originalManifestRows === 986 && review.scope?.unchangedOtherRows === 982 &&
    stableStringify(review.scope?.featureIds) === stableStringify(VALIDATION_SCOPE_FEATURE_IDS) &&
    stableStringify(review.features?.map(feature => feature.id)) === stableStringify(VALIDATION_SCOPE_FEATURE_IDS),
    "lifecycle source independent decision invalid");
  const priorBytes = readCi296BoundFile(rootDir, VALIDATION_SCOPE_REVIEW_FILE);
  requireCi296(sha256(priorBytes) === VALIDATION_SCOPE_REVIEW_SHA256 &&
    review.predecessorReview?.file === VALIDATION_SCOPE_REVIEW_FILE &&
    review.predecessorReview?.sha256 === VALIDATION_SCOPE_REVIEW_SHA256,
    "lifecycle source validation scope predecessor artifact drift");
  const prior = JSON.parse(priorBytes.toString("utf8"));
  for (const feature of review.features) {
    const previous = prior.features.find(item => item.id === feature.id);
    requireCi296(stableStringify(feature.predecessor) === stableStringify(previous?.predecessor) &&
      stableStringify(feature.previousCurrent) === stableStringify(previous?.current),
      "lifecycle source predecessor decision drift");
  }
  requireCi296(review.inputs && Object.keys(review.inputs).length > 0 &&
    review.reviewedInputDigest === sha256(stableStringify(review.inputs)), "lifecycle source input digest drift");
  // 이 행의 모든 전이에 같은 독립 정책 원본을 적용하고 다음 행에서는 다시 읽는다.
  let policy;
  for (const [file, digest] of Object.entries(review.inputs)) {
    const currentHash = sha256(readCi296BoundFile(rootDir, file));
    if (currentHash !== digest) policy ??= validateProductReviewPolicy(rootDir);
    let matches = currentHash === digest || matchesCiReview(rootDir,file,digest,currentHash,policy) ||
      matchesPolicyTransition(rootDir,file,digest,currentHash,policy);
    if (!matches && ["scripts/internal/validation_scope_lib.mjs","scripts/internal/verify_v460_lifecycle_source_successor_contract.mjs"].includes(file)) {
      const decisionBytes = readCi296BoundFile(rootDir, "test/fixtures/v460_feature_registry_source_review.json");
      const transition = JSON.parse(decisionBytes);
      matches = sha256(decisionBytes) === registryReviewDigest && transition.previousInputs[file] === digest &&
        matchesReviewedFile(rootDir,file,transition.files[file],policy) && Object.entries(transition.files).every(([input,expected]) =>
          matchesReviewedFile(rootDir,input,expected,policy));
    }
    requireCi296(/^[a-f0-9]{64}$/.test(digest) && matches, "lifecycle source input drift: " + file);
  }
  requireCi296(Object.keys(review.ledgerTransitions || {}).length === 0,
    "lifecycle source cannot change historical ledger inputs");
  const verifierBytes = readCi296BoundFile(rootDir, "test/fixtures/ops179_current_verifier_review_v1.json");
  requireCi296(sha256(verifierBytes) === "9901c0e535e5cfe8d25b2ff4ec0e90b848093e0b52bd7262863fdf2875c2ac1e",
    "lifecycle source validation scope verifier predecessor artifact drift");
  return review;
}

function validateLifecycleSourceSuccessor(rootDir, id, proof, currentItem) {
  if (!VALIDATION_SCOPE_FEATURE_IDS.includes(id)) return false;
  const review = readLifecycleSourceReview(rootDir);
  if (!review) return false;
  const feature = review.features.find(item => item.id === id);
  requireCi296(sha256(stableStringify(proof)) === feature.predecessor.proofSha256 &&
    proof.sourceFlowDigest === feature.predecessor.sourceFlowDigest && proof.approvalDigest === feature.predecessor.approvalDigest,
    "lifecycle source predecessor proof drift");
  requireCi296(currentItem.id === id && sha256(stableStringify(currentItem)) === feature.current.proofSha256 &&
    review4SourceFlowDigest(currentItem) === feature.current.sourceFlowDigest &&
    sha256(stableStringify(currentItem.trustBindings)) === feature.current.trustBindingsSha256,
    "lifecycle source validation scope current proof drift");
  return true;
}

const VALIDATION_SCOPE_REVIEW_FILE = "test/fixtures/v460_validation_scope_review.json";
const VALIDATION_SCOPE_REVIEW_SHA256 = "442a2de106a08220919f9ec68f8e23c8aa1fb90f75b8b54efdf7df19b69278a4";
const VALIDATION_SCOPE_FEATURE_IDS = ["SAFE-201", "SAFE-212", "OPS-179", "OPS-168"];

function validateValidationScopeSuccessor(rootDir, id, proof, currentItem) {
  if (!VALIDATION_SCOPE_FEATURE_IDS.includes(id) || !fs.existsSync(path.join(rootDir, VALIDATION_SCOPE_REVIEW_FILE))) return false;
  const bytes = readCi296BoundFile(rootDir, VALIDATION_SCOPE_REVIEW_FILE);
  requireCi296(sha256(bytes) === VALIDATION_SCOPE_REVIEW_SHA256, "validation scope review artifact drift");
  const review = JSON.parse(bytes.toString("utf8"));
  requireCi296(review.schema === "media-server.validation-scope-independent-review.v1" &&
    review.decision === "approve" && review.reviewer.independentFromImplementer === true &&
    stableStringify(review.features.map(feature => feature.id)) === stableStringify(VALIDATION_SCOPE_FEATURE_IDS),
    "validation scope independent decision invalid");
  const feature = review.features.find(item => item.id === id);
  requireCi296(sha256(stableStringify(proof)) === feature.predecessor.proofSha256 &&
    proof.sourceFlowDigest === feature.predecessor.sourceFlowDigest && proof.approvalDigest === feature.predecessor.approvalDigest,
    "validation scope predecessor proof drift");
  if (id === "OPS-179") {
    const predecessorBytes = readCi296BoundFile(rootDir, "test/fixtures/ops179_current_verifier_review_v1.json");
    requireCi296(sha256(predecessorBytes) === "9901c0e535e5cfe8d25b2ff4ec0e90b848093e0b52bd7262863fdf2875c2ac1e" &&
      sha256(predecessorBytes) === feature.predecessor.reviewSha256, "validation scope verifier predecessor artifact drift");
    const predecessor = JSON.parse(predecessorBytes.toString("utf8"));
    requireCi296(predecessor.predecessorProofSha256 === feature.predecessor.proofSha256 &&
      predecessor.currentSourceFlowDigest === feature.predecessor.currentSourceFlowDigest &&
      predecessor.currentTrustBindingsSha256 === feature.predecessor.currentTrustBindingsSha256,
      "validation scope verifier predecessor decision drift");
  }
  requireCi296(currentItem.id === id && sha256(stableStringify(currentItem)) === feature.current.proofSha256 &&
    review4SourceFlowDigest(currentItem) === feature.current.sourceFlowDigest &&
    sha256(stableStringify(currentItem.trustBindings)) === feature.current.trustBindingsSha256,
    "validation scope current proof drift");
  for (const [file, digest] of Object.entries(review.inputs)) {
    requireCi296(sha256(readCi296BoundFile(rootDir, file)) === digest, "validation scope input drift: " + file);
  }
  return true;
}

// 독립 심의된 UI 파일의 전체 지문만 전이한다. 함수 본문·흐름·검사기·dispatch는 원승인을 따른다.
function validateSearchScopeDisplaySuccessor(rootDir, id, proof, currentItem) {
  const bytes = readCi296BoundFile(rootDir, "test/fixtures/v450_search_scope_display_review.json");
  requireCi296(sha256(bytes) === "5b92029348ef942f10f3f7f74cd4843c8ab1e3140444e53db7ec9a695e2fb1bb", "search scope review artifact drift");
  const review = JSON.parse(bytes.toString("utf8"));
  requireCi296(review.decision === "approved" && review.reviewerIsCandidateGenerator === false &&
    review.predecessorCandidateDigest === proof.candidateDigest && review.featureIds.includes(id) &&
    currentItem.id === id && review.sourceFile === SEARCH_SCOPE_UI_SOURCE, "search scope successor not approved");
  const expected = structuredClone(proof.trustBindings);
  for (const role of Object.values(expected.roles)) {
    if (role.file !== review.sourceFile) continue;
    requireCi296(role.trackedBlobSha256 === review.previousSourceSha256, "search scope predecessor drift");
    role.trackedBlobSha256 = review.currentSourceSha256;
  }
  const sourceDigest = sha256(readCi296BoundFile(rootDir, review.sourceFile));
  if (sourceDigest === review.currentSourceSha256) {
    requireCi296(sha256(readCi296BoundFile(rootDir, review.testFile)) === review.testSha256, "search scope successor input drift");
    requireCi296(stableStringify(expected) === stableStringify(currentItem.trustBindings) &&
      review4SourceFlowDigest(currentItem) === proof.sourceFlowDigest, "search scope current proof drift");
    return;
  }
  // 이전 독립 결정의 파일·기능별 근거에서 새 결정의 정확한 흐름 및 파일 결속으로만 전이한다.
  const decisionBytes = readCi296BoundFile(rootDir, "test/fixtures/v450_events_access_review.json");
  requireCi296(sha256(decisionBytes) === "20aaa08fa7f3bc33cea8ba7dff378e318e9076220aec1cb9b62342c96bfc1010", "search scope review artifact drift");
  const decision = JSON.parse(decisionBytes.toString("utf8"));
  requireCi296(decision.decision === "approved" && decision.reviewerIsCandidateGenerator === false &&
    decision.predecessorReviewSha256 === sha256(bytes) && decision.sourceFile === review.sourceFile &&
    decision.previousSourceSha256 === review.currentSourceSha256 && decision.currentSourceSha256 === sourceDigest,
    "search scope successor input drift");
  for (const input of decision.inputs) {
    requireCi296(sha256(readCi296BoundFile(rootDir, input.file)) === input.currentSha256, "search scope successor input drift: " + input.file);
  }
  const tuple = [proof.sourceFlowDigest, review4SourceFlowDigest(currentItem), sha256(stableStringify(expected)),
    sha256(stableStringify(currentItem.trustBindings))];
  requireCi296(stableStringify(tuple) === stableStringify(decision.bindings[id]), "search scope current proof drift");
}

// 기존 원장의 predecessor를 확인한 뒤 이 기능에만 독립 심의된 검사기 바이트를 적용한다.
function validateOps179VerifierSuccessor(rootDir, id, proof, currentItem) {
  const bytes = readCi296BoundFile(rootDir, "test/fixtures/ops179_current_verifier_review_v1.json");
  requireCi296(sha256(bytes) === "9901c0e535e5cfe8d25b2ff4ec0e90b848093e0b52bd7262863fdf2875c2ac1e", "independent verifier successor artifact drift");
  const review = JSON.parse(bytes.toString("utf8"));
  requireCi296(review.featureId === id && currentItem.id === id && review.decision === "approve" &&
    review.approvalKind === "verifier-only-successor" && review.reviewer.independentFromImplementer === true,
    "independent verifier successor decision invalid");
  requireCi296(sha256(stableStringify(proof)) === review.predecessorProofSha256 &&
    proof.trustBindings.verifierFileSha256 === review.previousVerifierSha256, "verifier successor predecessor drift");
  requireCi296(currentItem.trustBindings.verifierFileSha256 === review.currentVerifierSha256 &&
    sha256(stableStringify(currentItem.trustBindings)) === review.currentTrustBindingsSha256 &&
    review4SourceFlowDigest(currentItem) === review.currentSourceFlowDigest, "current verifier successor proof drift");
  for (const [file, digest] of Object.entries(review.checkedFiles)) {
    requireCi296(sha256(readCi296BoundFile(rootDir, file)) === digest, "verifier successor source drift: " + file);
  }
}

export function validateReview4CurrentSourceSuccessor({ rootDir, id, historicalProof, currentItem }) {
  const current = enrolledCurrentSource(rootDir, id, historicalProof, currentItem);
  if (current) return current;
  if (id !== "OPS-174") return validateCi296CurrentSourceSuccessor({ rootDir, id, historicalProof, currentItem });
  const relative = "test/fixtures/ops174_current_source_review_v1.json";
  const target = path.join(rootDir, relative);
  if (!fs.existsSync(target)) return { selected: false, errors: [] };
  const errors = [];
  const requireExact = (condition, message) => { if (!condition) throw new Error(message); };
  const readBoundFile = file => {
    requireExact(typeof file === "string" && file.length > 0 && !path.isAbsolute(file) &&
      file.split("/").every(part => part && part !== "." && part !== ".."), "unsafe successor source path");
    let cursor = rootDir;
    for (const part of file.split("/")) {
      cursor = path.join(cursor, part);
      requireExact(!fs.lstatSync(cursor).isSymbolicLink(), "successor source symlink rejected");
    }
    requireExact(fs.statSync(cursor).isFile(), "successor source is not a regular file");
    return fs.readFileSync(cursor);
  };
  try {
    const bytes = readBoundFile(relative);
    requireExact(sha256(bytes) === "b9d07c162651c8c7b820233ebadbbc09aa373d73d8054bda685b09a22658c53e", "independent successor artifact drift");
    const decision = JSON.parse(bytes.toString("utf8"));
    requireExact(decision.schema === "media-server.ops174-independent-current-source-review.v1" &&
      decision.featureId === id && decision.decision === "approve" && decision.approvalKind === "current-source-flow-only" &&
      decision.reviewer.independentFromImplementer === true, "independent successor decision invalid");
    requireExact(sha256(stableStringify(historicalProof)) === decision.historical.appliedProofSha256 &&
      historicalProof.sourceFlowDigest === decision.historical.sourceFlowDigest &&
      historicalProof.approvalDigest === decision.historical.approvalDigest, "historical predecessor proof drift");
    const approved = decision.currentProof;
    requireExact(currentItem.id === id && review4SourceFlowDigest(currentItem) === approved.sourceFlowDigest, "current successor source-flow drift");
    for (const [key, expected] of Object.entries(approved)) {
      if (key !== "sourceFlowDigest") requireExact(stableStringify(currentItem[key]) === stableStringify(expected), `current successor ${key} drift`);
    }
    // 검토 도구의 과거 해시는 provenance다. 제품·권한·UI·dispatch 입력 12개는 현행 바이트로 검사한다.
    for (const input of decision.currentSourceBindingFiles) {
      requireExact(sha256(readBoundFile(input.file)) === input.sha256, `current successor source drift: ${input.file}`);
    }
  } catch (error) {
    errors.push(`${id} REVIEW4 successor ${error instanceof Error ? error.message : String(error)}`);
  }
  return { selected: true, errors };
}

// 독립 검토가 지정한 296개 현행 proof만 선택한다. 과거 승인과 다른 항목은 갱신하지 않는다.
const CI296_SUCCESSOR_FILE = "test/fixtures/ci296_current_source_review_v1.json";
const CI296_SUCCESSOR_SHA256 = "472bfb89bed6070011c6bf6582fcb40e64d2837ba3805f065314ece73e3ca677";
function requireCi296(condition, message) { if (!condition) throw new Error(message); }
function readCi296BoundFile(rootDir, file) {
  requireCi296(typeof rootDir === "string" && rootDir.length > 0, "explicit source root required");
  requireCi296(typeof file === "string" && file.length > 0 && !path.isAbsolute(file) &&
    file.split("/").every(part => part && part !== "." && part !== ".."), "unsafe successor source path");
  let cursor = rootDir;
  for (const part of file.split("/")) {
    cursor = path.join(cursor, part);
    requireCi296(!fs.lstatSync(cursor).isSymbolicLink(), "successor source symlink rejected");
  }
  requireCi296(fs.statSync(cursor).isFile(), "successor source is not a regular file");
  return fs.readFileSync(cursor);
}
function readCi296Successor(rootDir) {
  if (!rootDir || !fs.existsSync(path.join(rootDir, CI296_SUCCESSOR_FILE))) return null;
  const bytes = readCi296BoundFile(rootDir, CI296_SUCCESSOR_FILE);
  requireCi296(sha256(bytes) === CI296_SUCCESSOR_SHA256, "independent successor artifact drift");
  const review = JSON.parse(bytes.toString("utf8"));
  requireCi296(review.schema === "media-server.ci296-independent-current-source-review.v1" && review.decision === "approve" &&
    review.approvalKind === "current-source-flow-and-exact-inventory-transition-only" &&
    review.reviewer.independentFromImplementer === true && review.features.length === 296 &&
    new Set(review.features.map(item => item.id)).size === 296, "independent successor decision invalid");
  return review;
}
function validateCi296CurrentSourceSuccessor({ rootDir, id, historicalProof, currentItem }) {
  try {
    const review = readCi296Successor(rootDir);
    const approved = review?.features.find(item => item.id === id);
    if (!approved) return { selected: false, errors: [] };
    requireCi296(approved.decision === "approve" && approved.approvalKind === "current-source-flow-only",
      "independent feature decision invalid");
    requireCi296(sha256(stableStringify(historicalProof)) === approved.historical.appliedProofSha256 &&
      historicalProof.sourceFlowDigest === approved.historical.sourceFlowDigest &&
      historicalProof.approvalDigest === approved.historical.approvalDigest, "historical predecessor proof drift");
    requireCi296(currentItem.id === id && sha256(stableStringify(currentItem)) === approved.current.proofStableSha256 &&
      review4SourceFlowDigest(currentItem) === approved.current.sourceFlowDigest, "current successor proof drift");
    for (const input of review.currentSourceBindingFiles) {
      requireCi296(sha256(readCi296BoundFile(rootDir, input.file)) === input.sha256,
        `current successor source drift: ${input.file}`);
    }
    return { selected: true, errors: [] };
  } catch (error) {
    return { selected: true, errors: [`${id} REVIEW4 successor ${error instanceof Error ? error.message : String(error)}`] };
  }
}

// 전체 문서 hash의 정확한 승인 전이만 인정한다. 기능 행·원본 manifest 검사도 유지한다.
export function validateReview4InventorySuccessor({ rootDir, inventoryText, rows, manifest }) {
  try {
    const review = readCi296Successor(rootDir);
    const approved = review?.inventoryTransition;
    if (!approved || approved.decision !== "approve" ||
        approved.approvalKind !== "exact-inventory-document-successor-only") return false;
    return manifest.inventorySha256 === approved.historicalSha256 &&
      sha256(inventoryText) === approved.currentSha256 && rows.length === approved.rowCount &&
      sha256(stableStringify(rows)) === approved.parsedRowsStableSha256 &&
      sha256(readCi296BoundFile(rootDir, "test/fixtures/project_feature_implementation_evidence.json")) === approved.manifestSha256;
  } catch { return false; }
}

function validateReview4DirectLocator(rootDir, id, role, locator, errors, approvedBinding) {
  if (!locator?.file || !locator?.anchor || !Number.isInteger(locator?.line) || !locator?.contextSha256) {
    errors.push(`${id} REVIEW4 ${role} locator missing`);
    return;
  }
  let source;
  try { source = review3Source(rootDir, locator.file); }
  catch { errors.push(`${id} REVIEW4 ${role} file missing: ${locator.file}`); return; }
  const lineText = (source.lines[locator.line - 1] || "").trim();
  const anchor = String(locator.anchor).trim();

  // 줄 삽입/삭제만으로 동일한 승인 anchor가 이동한 경우에는 절대 line 번호를
  // semantic 변경으로 취급하지 않는다. anchor와 로컬 context가 함께 일치하는
  // 위치가 단 하나이거나 승인 enclosing body로 구별되는 단 하나일 때만 해석한다.
  // 승인 함수 자체의 복제/동일 함수 내부 중복은 위치를 추측하지 않고 FAIL한다.
  const relocatedLines = [];
  for (let index = 0; index < source.lines.length; index += 1) {
    if (source.lines[index].trim() !== anchor) continue;
    if (sha256(review3ContextAtLine(source.lines, index + 1)) === locator.contextSha256) {
      relocatedLines.push(index + 1);
    }
  }
  if (relocatedLines.length === 1) return { ...locator, line: relocatedLines[0] };
  if (relocatedLines.length > 1) {
    const bound = relocatedLines.filter(line => review4LocatorMatchesApprovedBody(rootDir, { ...locator, line }, approvedBinding));
    if (bound.length === 1) return { ...locator, line: bound[0] };
  }
  if (lineText !== anchor) errors.push(`${id} REVIEW4 ${role} line drift`);
  errors.push(`${id} REVIEW4 ${role} context drift`);
}

export function summarizeSemanticClosure({ rows, manifest }) {
  const items = Array.isArray(manifest?.items) ? manifest.items : [];
  return {
    inventoryRows: rows.length,
    semanticReviewedRows: items.filter(item =>
      item.status === SEMANTIC_REVIEW_STATUS && item.review?.decision === "approved").length,
    uniqueSemanticDigests: new Set(items.map(item => item.review?.semanticDigest).filter(Boolean)).size,
  };
}

export function runSemanticClosureContract({ rootDir, rows, manifest }) {
  const rowById = new Map(rows.map(row => [row.id, row]));
  const itemById = new Map((manifest.items || []).map(item => [item.id, item]));
  const base = itemById.get("UI-002");
  const safe140 = itemById.get("SAFE-140");
  const rule017 = itemById.get("RULE-017");
  const cases = [];
  const summary = summarizeSemanticClosure({ rows, manifest });
  cases.push(resultCase(
    "all-986-reviewed-semantic-closures",
    summary.semanticReviewedRows === rows.length && summary.uniqueSemanticDigests === rows.length,
    `reviewed=${summary.semanticReviewedRows} unique=${summary.uniqueSemanticDigests}`,
  ));
  cases.push(resultCase(
    "ui-002-exact-setup-handler",
    base?.semanticEvidence?.route?.value === "/setup" &&
      base?.semanticEvidence?.handler?.anchor.includes("/setup") &&
      !base?.semanticEvidence?.handler?.anchor.includes("/password"),
    base?.semanticEvidence?.handler?.anchor || "missing",
  ));
  cases.push(resultCase(
    "all-986-feature-specific-review-reasons",
    new Set((manifest.items || []).map(item => item.review?.reason)).size === rows.length &&
      (manifest.items || []).every(item => item.review?.reason?.includes(item.id)),
    "review reasons must be unique and ID-bound",
  ));
  cases.push(resultCase(
    "safe-140-command-workspace-owner-corrected",
    safe140?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "renderV350OpsCommandWorkspace" &&
      safe140?.semanticEvidence?.review4Proof?.roles?.action?.anchor === "const commandPlan = payload.commandPlan || {};" &&
      safe140?.semanticEvidence?.review4Proof?.roles?.state?.anchor === "const boundaryOk = liveOperationsGraph.boundaries?.readOnly === true &&" &&
      safe140?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "canonical-safe-140-readback",
    JSON.stringify(safe140?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "rule-017-generated-id-owner-corrected",
    rule017?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "AppendOpsRulesPage" &&
      rule017?.semanticEvidence?.review4Proof?.roles?.action?.anchor === '<input id="opsVaRuleIdInput" type="hidden" />' &&
      rule017?.semanticEvidence?.review4Proof?.roles?.state?.anchor.includes('data-generated-id="va-rule"') &&
      rule017?.verifierEvidence?.command === "verify-ops-rules-roundtrip",
    JSON.stringify(rule017?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  const safe217 = itemById.get("SAFE-217");
  const ops184 = itemById.get("OPS-184");
  const ops173 = itemById.get("OPS-173");
  const ops180 = itemById.get("OPS-180");
  const ops168 = itemById.get("OPS-168");
  const safe201 = itemById.get("SAFE-201");
  cases.push(resultCase(
    "safe-217-persist-before-publish-chain",
    safe217?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "WriteAnalysisRegistryFileAtomically" &&
      safe217?.semanticEvidence?.review4Proof?.roles?.action?.anchor.includes("::rename") &&
      safe217?.semanticEvidence?.review4Proof?.roles?.state?.anchor.includes("failed to replace analysis registry file") &&
      safe217?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "runFailureStage",
    JSON.stringify(safe217?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "ops-184-crash-recovery-chain",
    ops184?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "RecoverAnalysisRegistryTemporaryFiles" &&
      ops184?.semanticEvidence?.review4Proof?.roles?.action?.anchor.includes("directory_fd") &&
      ops184?.semanticEvidence?.review4Proof?.roles?.state?.anchor.includes("marker_path") &&
      ops184?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "runCrashCase",
    JSON.stringify(ops184?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "ops-173-structural-profile-integrity-chain",
    ops173?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "PrepareVlmProfileDocumentLocked" &&
      ops173?.semanticEvidence?.review4Proof?.roles?.action?.symbol === "ValidateVlmEvaluationPromotion" &&
      ops173?.semanticEvidence?.review4Proof?.roles?.state?.symbol === "CanonicalEvaluationJson" &&
      ops173?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "runCase",
    JSON.stringify(ops173?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "ops-180-reload-provenance-integrity-chain",
    ops180?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "opsRulesReadEventTemplateForm" &&
      ops180?.semanticEvidence?.review4Proof?.roles?.action?.anchor === "if (draftProvenance) {" &&
      ops180?.semanticEvidence?.review4Proof?.roles?.state?.anchor === "payload.vlmProvenance = {" &&
      ops180?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "readPersistedRuleProvenance",
    JSON.stringify(ops180?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "ops-168-delegated-exact-ledger-chain",
    ops168?.semanticEvidence?.review4Proof?.roles?.owner?.symbol === "check:predev summary fixture preserves delegated first failure step" &&
      ops168?.semanticEvidence?.review4Proof?.roles?.action?.anchor === "const summary = readJson(run.summaryPath);" &&
      ops168?.semanticEvidence?.review4Proof?.roles?.state?.anchor.includes('"soak-case-loop", "not-run"') &&
      ops168?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "assertPhaseStatus",
    JSON.stringify(ops168?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  cases.push(resultCase(
    "safe-201-delegated-ledger-rejection-chain",
    safe201?.semanticEvidence?.review4Proof?.roles?.owner?.anchor.startsWith("function projectDelegatedPhaseLedger") &&
      safe201?.semanticEvidence?.review4Proof?.roles?.action?.anchor === "delegatedPhaseLedger = validation.evidence;" &&
      safe201?.semanticEvidence?.review4Proof?.roles?.state?.anchor.includes("delegatedPhaseLedger.phases.find") &&
      safe201?.semanticEvidence?.review4Proof?.roles?.readback?.symbol === "readback:SAFE-201",
    JSON.stringify(safe201?.semanticEvidence?.review4Proof?.roles || {}),
  ));
  const manifestLib = fs.readFileSync(path.join(rootDir, "scripts/internal/feature_implementation_manifest_lib.mjs"), "utf8");
  const semanticLib = fs.readFileSync(path.join(rootDir, "scripts/internal/feature_semantic_evidence_lib.mjs"), "utf8");
  cases.push(resultCase(
    "token-scoring-and-bulk-approval-removed",
    !manifestLib.includes(["function", "bestEvidence"].join(" ")) &&
      !manifestLib.includes(["function", "ownerScore"].join(" ")) &&
      !manifestLib.includes(["approve", "SemanticReview"].join("")) &&
      !semanticLib.includes(["score: token", "score"].join(".")) &&
      !semanticLib.includes(["function", "ownerScore"].join(" ")) &&
      semanticLib.includes("automatic semantic owner selection is forbidden; use an individually reviewed v2 call chain"),
    "legacy automatic selector or bulk approval remains",
  ));
  if (!base) return cases;

  const negatives = [
    ["wrong-handler-symbol-negative", copy => { copy.semanticEvidence.handler.symbol = "WrongHandler"; }, "REVIEW4 semantic digest drift"],
    ["same-file-unrelated-anchor-negative", copy => { copy.semanticEvidence.handler.anchor = "/password"; }, "REVIEW4 semantic digest drift"],
    ["route-drift-negative", copy => { copy.semanticEvidence.route.value = "/password"; }, "REVIEW4 semantic digest drift"],
    ["action-drift-negative", copy => { copy.semanticEvidence.actionHandler.symbol = "WrongAction"; }, "REVIEW4 semantic digest drift"],
    ["state-drift-negative", copy => { copy.semanticEvidence.stateOracle.expectedBehaviorSha256 = "0".repeat(64); }, "REVIEW4 state oracle drift"],
    ["generic-anchor-alone-negative", copy => {
      copy.semanticEvidence.handler.anchor = "analysis";
      copy.semanticEvidence.handler.anchorStrength = "generic-alone";
    }, "REVIEW4 semantic digest drift"],
    ["id-only-verifier-negative", copy => { copy.semanticEvidence.verifierAssertion.assertionAnchor = copy.id; }, "REVIEW4 independent assertion drift"],
    ["unapproved-review-negative", copy => { copy.review.decision = "pending"; }, "not approved"],
    ["missing-reviewed-edge-negative", copy => { copy.semanticEvidence.callChain.edges.pop(); }, "REVIEW4 compatibility edge count drift"],
    ["generic-owner-negative", copy => {
      copy.semanticEvidence.callChain.roles.owner.anchor = "state";
      copy.semanticEvidence.callChain.roles.owner.anchorStrength = "generic-alone";
    }, "REVIEW4 compatibility owner binding drift"],
    ["call-chain-digest-negative", copy => { copy.semanticEvidence.callChain.digest = "0".repeat(64); }, "REVIEW4 compatibility call chain drift"],
  ];
  for (const [name, mutate, expected] of negatives) {
    const copy = structuredClone(base);
    mutate(copy);
    const errors = validateSemanticItem({ rootDir, row: rowById.get(copy.id), item: copy });
    cases.push(resultCase(name, errors.some(error => error.includes(expected)), errors.join("; ")));
  }
  for (const [name, source, rowId, mutate, expected] of [
    ["safe-140-unrelated-owner-negative", safe140, "SAFE-140", copy => {
      copy.semanticEvidence.callChain.roles.action.symbol = "OpsV380ClientNoticeDraftQueueJson";
    }, "REVIEW4 compatibility action binding drift"],
    ["rule-017-generic-json-owner-negative", rule017, "RULE-017", copy => {
      copy.semanticEvidence.callChain.roles.owner.symbol = "ExtractObjectField";
    }, "REVIEW4 compatibility owner binding drift"],
    ["safe-217-wrong-publish-state-negative", safe217, "SAFE-217", copy => {
      copy.semanticEvidence.callChain.roles.state.symbol = "PersistAndPublishLocked";
    }, "REVIEW4 compatibility state binding drift"],
    ["ops-184-wrong-recovery-readback-negative", ops184, "OPS-184", copy => {
      copy.semanticEvidence.callChain.roles.readback.symbol = "runFailureStage";
    }, "REVIEW4 compatibility readback binding drift"],
    ["ops-173-wrong-structural-readback-negative", ops173, "OPS-173", copy => {
      copy.semanticEvidence.callChain.roles.readback.symbol = "verifyReloadQuarantine";
    }, "REVIEW4 compatibility readback binding drift"],
    ["ops-180-wrong-provenance-state-negative", ops180, "OPS-180", copy => {
      copy.semanticEvidence.callChain.roles.state.symbol = "PersistAndPublishLocked";
    }, "REVIEW4 compatibility state binding drift"],
    ["ops-168-wrong-ledger-action-negative", ops168, "OPS-168", copy => {
      copy.semanticEvidence.callChain.roles.action.symbol = "delegatedProjectionStatus";
    }, "REVIEW4 compatibility action binding drift"],
    ["safe-201-wrong-ledger-readback-negative", safe201, "SAFE-201", copy => {
      copy.semanticEvidence.callChain.roles.readback.symbol = "delegatedProjectionContract";
    }, "REVIEW4 compatibility readback binding drift"],
  ]) {
    const copy = structuredClone(source);
    mutate(copy);
    const errors = validateSemanticItem({ rootDir, row: rowById.get(rowId), item: copy });
    cases.push(resultCase(name, errors.some(error => error.includes(expected)), errors.join("; ")));
  }
  return cases;
}

export function migrateReview3SemanticClosure({ rootDir, rows, manifest, selectedIds = null }) {
  void rootDir;
  void rows;
  void manifest;
  void selectedIds;
  throw new Error("REVIEW3 semantic migration is retired: it generated candidates, edges, digests, and approvals in one trust domain");
}

export function validateReview3CallChain({ rootDir, row, item, errors = [] }) {
  const chain = item?.semanticEvidence?.callChain;
  if (chain?.schema !== REVIEW3_CALL_CHAIN_SCHEMA) {
    errors.push(`${row.id} reviewed call chain schema drift`);
    return errors;
  }
  const roleNames = ["owner", "routeControl", "action", "state", "readback"];
  for (const role of roleNames) {
    const locator = chain.roles?.[role];
    validateLocator(rootDir, row.id, `callChain.${role}`, locator, errors);
    if (locator?.anchorStrength === "generic-alone" || genericAnchors.has(String(locator?.anchor).toLowerCase())) {
      errors.push(`${row.id} generic ${role} is not a reviewed semantic owner`);
    }
    if (locator?.anchor === row.id) errors.push(`${row.id} ID-only ${role} locator is forbidden`);
  }
  const expectedPairs = [
    ["owner", "routeControl"],
    ["routeControl", "action"],
    ["action", "state"],
    ["state", "readback"],
    ["readback", "verifierAssertion"],
  ];
  if (!Array.isArray(chain.edges) || chain.edges.length !== expectedPairs.length) {
    errors.push(`${row.id} reviewed edge sequence drift`);
  } else {
    expectedPairs.forEach(([from, to], index) => {
      const edge = chain.edges[index];
      if (edge.from !== from || edge.to !== to) errors.push(`${row.id} reviewed edge sequence drift`);
      const expected = review3EdgeDigest(from, to, edge.relationKind, chain.roles);
      if (edge.digest !== expected) errors.push(`${row.id} ${from}->${to} edge digest drift`);
    });
  }
  const expectedDigest = review3CallChainDigest(row, chain);
  if (chain.digest !== expectedDigest) errors.push(`${row.id} call chain digest drift`);
  if (!item.review?.reason?.includes(row.id) ||
      !item.review?.reason?.includes(normalize(row.feature)) ||
      !item.review?.reason?.includes(chain.digest.slice(0, 16))) {
    errors.push(`${row.id} review reason is not feature-specific`);
  }
  if (row.id === "SAFE-140") {
    if (chain.roles.owner.symbol !== "AppendOpsDashboardPage" ||
        chain.roles.action.symbol !== "OpsV350CommandPlanJson" ||
        chain.roles.state.symbol !== "OpsV350StagedChangePlanImpactPreviewJson" ||
        chain.roles.action.symbol === "OpsV380ClientNoticeDraftQueueJson") {
      errors.push("SAFE-140 unrelated command workspace owner");
    }
  }
  if (row.id === "RULE-017") {
    if (chain.roles.owner.symbol !== "AppendOpsRulesPage" ||
        chain.roles.action.symbol !== "opsRulesSaveNativeRecord" ||
        chain.roles.state.symbol !== "setOpsGeneratedId" ||
        item.verifierEvidence?.command !== "verify-ops-client-ui" ||
        chain.roles.owner.symbol === "ExtractObjectField") {
      errors.push("RULE-017 unrelated generated-id owner");
    }
  }
  if (row.id === "SAFE-217") {
    if (chain.roles.owner.symbol !== "PersistAndPublishLocked" ||
        chain.roles.action.symbol !== "PersistAndPublishLocked" ||
        chain.roles.state.symbol !== "PersistAndPublishLocked" ||
        chain.roles.readback.symbol !== "runFailureStage") {
      errors.push("SAFE-217 durable no-publish chain drift");
    }
  }
  if (row.id === "OPS-184") {
    if (chain.roles.owner.symbol !== "AnalysisRegistryMutationErrorResponse" ||
        chain.roles.action.symbol !== "PersistAndPublishLocked" ||
        chain.roles.state.symbol !== "EnsureLoadedLocked" ||
        chain.roles.readback.symbol !== "runCrashCase") {
      errors.push("OPS-184 crash recovery chain drift");
    }
  }
  if (row.id === "OPS-173") {
    if (chain.roles.owner.symbol !== "PrepareVlmProfileDocumentLocked" ||
        chain.roles.action.symbol !== "PrepareVlmProfileDocumentLocked" ||
        chain.roles.state.symbol !== "CanonicalizeStoredVlmProfileLocked" ||
        chain.roles.readback.symbol !== "verifyStructuralProfileRejection") {
      errors.push("OPS-173 structural profile integrity chain drift");
    }
  }
  if (row.id === "OPS-180") {
    if (chain.roles.owner.symbol !== "ValidateVlmIncidentRuleProvenanceContract" ||
        chain.roles.action.symbol !== "ValidateVlmIncidentRuleProvenanceServerRecords" ||
        chain.roles.state.symbol !== "EnsureLoadedLocked" ||
        chain.roles.readback.symbol !== "provenanceRestartReadback") {
      errors.push("OPS-180 reload provenance integrity chain drift");
    }
  }
  if (row.id === "OPS-168") {
    if (chain.roles.owner.symbol !== "projectDelegatedPhaseLedger" ||
        chain.roles.action.symbol !== "validateDelegatedPhaseLedger" ||
        chain.roles.state.symbol !== "projectDelegatedPhaseLedger" ||
        chain.roles.readback.symbol !== "delegatedProjectionContract") {
      errors.push("OPS-168 delegated exact ledger chain drift");
    }
  }
  if (row.id === "SAFE-201") {
    if (chain.roles.owner.symbol !== "validateDelegatedPhaseLedger" ||
        chain.roles.action.symbol !== "projectDelegatedPhaseLedger" ||
        chain.roles.state.symbol !== "projectDelegatedPhaseLedger" ||
        chain.roles.readback.symbol !== "delegatedInvalidLedgerContract") {
      errors.push("SAFE-201 delegated ledger rejection chain drift");
    }
  }
  return errors;
}

function review3EdgeDigest(from, to, relationKind, roles) {
  const fromLocator = roles[from] || roles.readback;
  const toLocator = roles[to] || roles.readback;
  return sha256(JSON.stringify({
    from,
    to,
    relationKind,
    fromContext: fromLocator?.contextSha256,
    toContext: toLocator?.contextSha256,
    fromSymbol: fromLocator?.symbol,
    toSymbol: toLocator?.symbol,
  }));
}

function review3CallChainDigest(row, chain) {
  const copy = structuredClone(chain);
  delete copy.digest;
  return sha256(JSON.stringify({
    id: row.id,
    feature: normalize(row.feature),
    expectedBehavior: normalize(row.pass),
    chain: copy,
  }));
}

function review3Source(rootDir, file) {
  const key = `${rootDir}:${file}`;
  const text = fs.readFileSync(path.join(rootDir, file), "utf8");
  if (review3SourceCache.get(key)?.text !== text) {
    review3SourceCache.set(key, { text, lines: text.split(/\r?\n/) });
  }
  return review3SourceCache.get(key);
}

function review3ContextAtLine(lines, lineNumber) {
  const start = Math.max(0, lineNumber - 2);
  return lines.slice(start, Math.min(lines.length, lineNumber + 1)).join("\n");
}

function review3Override(rootDir, row, item) {
  if (row.id === "OPS-168") {
    return {
      reviewStep: "V390-REVIEW3-40",
      routeControlKind: "delegated-summary-to-parent-phase-projection",
      roles: {
        owner: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "function projectDelegatedPhaseLedger(predevSummary, commandEvidence) {", "projectDelegatedPhaseLedger"),
        routeControl: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "projectDelegatedPhaseLedger(readPredevSummary(options.fixturePredevSummary), {", "runDelegatedFixturePhase"),
        action: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "function validateDelegatedPhaseLedger(predevSummary, durationMinutes) {", "validateDelegatedPhaseLedger"),
        state: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "delegatedPhaseLedger = validation.evidence;", "projectDelegatedPhaseLedger"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun_runner_contract.mjs", 'check("delegated phase projection maps start, runtime, and successful ledgers without synthetic PASS", () => {', "delegatedProjectionContract"),
      },
    };
  }
  if (row.id === "SAFE-201") {
    return {
      reviewStep: "V390-REVIEW3-40",
      routeControlKind: "invalid-delegated-ledger-hard-failure",
      roles: {
        owner: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "function validateDelegatedPhaseLedger(predevSummary, durationMinutes) {", "validateDelegatedPhaseLedger"),
        routeControl: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "const phaseLedger = delegatedPhaseLedger.phases.find(item => item.parentPhase === projection.id);", "projectDelegatedPhaseLedger"),
        action: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "if (!priorFailure && phaseLedger && !phaseLedger.valid) status = \"FAIL\";", "projectDelegatedPhaseLedger"),
        state: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun.mjs", "delegatedPhaseLedger = validation.evidence;", "projectDelegatedPhaseLedger"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_server_longrun_runner_contract.mjs", 'check("delegated exact ledger rejects partial missing duplicate reordered unknown result and counter summaries", () => {', "delegatedInvalidLedgerContract"),
      },
    };
  }
  if (row.id === "UI-018" || row.id === "SAFE-017") {
    const readbackToken = row.id === "UI-018"
      ? 'assert(item?.disposition === "negative-route", "UI-018 negative disposition missing");'
      : 'assert(negativeAction?.route === "/lab", "SAFE-017 /lab negative action missing");';
    return {
      reviewStep: "V390-REVIEW3-39",
      routeControlKind: "negative-route-dispatch",
      verifierEvidence: {
        file: "scripts/internal/verify_v390_ui_native_exact_cases_contract.mjs",
        anchor: readbackToken,
        anchorKind: "negative-route-readback",
        command: "verify-v390-ui-native-exact-cases-contract",
      },
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "bool WebRtcHttpServer::Start(const std::string& listen_address", "WebRtcHttpServer::Start"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'return HttpResponse{404, "Not Found", "text/plain; charset=utf-8", {}, "not found"};', "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'return HttpResponse{404, "Not Found", "text/plain; charset=utf-8", {}, "not found"};', "WebRtcHttpServer::Start"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'return HttpResponse{404, "Not Found", "text/plain; charset=utf-8", {}, "not found"};', "WebRtcHttpServer::Start"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_ui_native_exact_cases_contract.mjs", readbackToken, row.id === "UI-018" ? "negativeRouteCase" : "crossRouteNegativeCase"),
      },
    };
  }
  if (row.id === "AUTH-041") {
    return {
      reviewStep: "V390-REVIEW3-39",
      routeControlKind: "auth-scope-guard",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "auto require_scope_principal =", "WebRtcHttpServer::Start"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "auto require_scope_principal =", "require_scope_principal"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "if (!auth::RequireScope(principal_result.principal, scope)) {", "require_scope_principal"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", '"{\\"error\\":\\"" + JsonEscape(error) + "\\"}"', "require_scope_principal"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_auth_regression_matrix.mjs", 'check("role and scope guard rows are covered", () => {', "roleAndScopeGuardRows"),
      },
    };
  }
  if (row.id === "MEDIA-005") {
    return {
      reviewStep: "V390-REVIEW3-39",
      routeControlKind: "webrtc-session-offer-flow",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_egress_session.cpp", "bool WebRtcEgressSession::CreateOffer(std::string* sdp_offer", "WebRtcEgressSession::CreateOffer"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'if (request.method == "POST" && request.path == "/webrtc/session") {', "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_egress_session.cpp", 'g_signal_emit_by_name(webrtcbin_, "create-offer", nullptr, promise);', "WebRtcEgressSession::CreateOffer"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_egress_session.cpp", "generated_offer = *local_offer_;", "WebRtcEgressSession::CreateOffer"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_webrtc_va_metadata.mjs", "assertOk(state.sessionId && session.offer, 'WebRTC session response missing sessionId/offer');", "webrtcOfferReadback"),
      },
    };
  }
  if (row.id === "LAB-126" || row.id === "SAFE-213" || row.id === "OPS-180") {
    const readbackToken = row.id === "LAB-126"
      ? 'assert(JSON.stringify(restartReadback.json?.rule?.vlmProvenance) === JSON.stringify(valid.vlmProvenance),'
      : row.id === "SAFE-213"
        ? 'assert((await request(baseUrl, "GET", `/lab/analysis/rules/${id}`)).status === 404,'
        : 'assert(restartReadback.status === 200, `restart readback HTTP ${restartReadback.status}`);';
    const readbackSymbol = row.id === "LAB-126"
      ? "canonicalProvenanceRestartReadback"
      : row.id === "SAFE-213"
        ? "provenanceReloadMatrixSummary"
        : "provenanceRestartReadback";
    return {
      reviewStep: "V390-REVIEW3-39",
      routeControlKind: "strict-provenance-save-and-reload-boundary",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "bool ValidateVlmIncidentRuleProvenanceContract(const std::string& body", "ValidateVlmIncidentRuleProvenanceContract"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'const std::string expected_route = "/lab/analysis/rules/" + rule_id;', "ValidateVlmIncidentRuleProvenanceContract"),
        action: locatorFromToken(rootDir, "src/analysis/vlm_observation_store.cpp", "bool ValidateVlmIncidentRuleProvenanceServerRecords(", "ValidateVlmIncidentRuleProvenanceServerRecords"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'std::cerr << "[analysis-registry] rule provenance reload quarantine id="', "EnsureLoadedLocked"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_vlm_incident_rule_provenance.mjs", readbackToken, readbackSymbol),
      },
    };
  }
  if (row.id === "OPS-173") {
    return {
      reviewStep: "V390-REVIEW3-39",
      routeControlKind: "strict-profile-save-and-reload-boundary",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "std::optional<Document> PrepareVlmProfileDocumentLocked(", "PrepareVlmProfileDocumentLocked"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", 'const auto ops_vlm_profile_prefix = std::string("/ops/api/vlm/profiles/");', "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "if (!ParseStrictJsonObjectDocument(body, &profile_document, &parse_error)) {", "PrepareVlmProfileDocumentLocked"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "static std::optional<Document> CanonicalizeStoredVlmProfileLocked(const Document& document) {", "CanonicalizeStoredVlmProfileLocked"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_vlm_promotion_trust_boundary.mjs", "async function verifyStructuralProfileRejection(baseUrl) {", "verifyStructuralProfileRejection"),
      },
    };
  }
  if (row.id === "SAFE-140") {
    return {
      routeControlKind: "route-dispatch",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "void AppendOpsDashboardPage", "AppendOpsDashboardPage"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "AppendOpsDashboardPage(out);", "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "std::string OpsV350CommandPlanJson(", "OpsV350CommandPlanJson"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "std::string OpsV350StagedChangePlanImpactPreviewJson(", "OpsV350StagedChangePlanImpactPreviewJson"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v350_ops_command_workspace_ui.mjs", "dashboard refresh wires the command workspace read model", "check:dashboard command workspace read model"),
      },
    };
  }
  if (row.id === "RULE-017") {
    return {
      routeControlKind: "hidden-generated-id-state-control",
      controlValue: "#opsEventRuleIdInput",
      verifierEvidence: {
        file: "scripts/internal/verify_ops_client_ui_smoke.mjs",
        anchor: "opsEventRuleIdInput",
        anchorKind: "generated-id-readback",
        command: "verify-ops-client-ui",
      },
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "<input id=\"opsEventRuleIdInput\" type=\"hidden\" />", "AppendOpsRulesPage"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "<input id=\"opsEventRuleIdInput\" type=\"hidden\" />", "AppendOpsRulesPage"),
        action: locatorFromToken(rootDir, "src/ingress/product_ui_page_scripts.cpp", "async function opsRulesSaveNativeRecord(mode)", "opsRulesSaveNativeRecord"),
        state: locatorFromToken(rootDir, "src/ingress/product_ui_page_scripts.cpp", "setOpsGeneratedId('opsEventRuleIdInput', 'opsEventRuleIdDisplay', forcedId);", "setOpsGeneratedId"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_ops_client_ui_smoke.mjs", "const eventHidden = document.getElementById('opsEventRuleIdInput');", "opsRulesGeneratedIdExpression"),
      },
    };
  }
  if (row.id === "SAFE-215") {
    return {
      reviewStep: "V390-REVIEW4-51",
      routeControlKind: "approved-refactor-contract-preservation-boundary",
      verifierEvidence: {
        file: "scripts/internal/verify_v390_structure_stabilization_readiness.mjs",
        anchor: "approved-scheduled-after-review4-50-63",
        anchorKind: "review4-structure-readiness-status",
        command: "verify-v390-structure-stabilization-readiness",
      },
      roles: {
        owner: locatorFromToken(rootDir, "scripts/internal/verify_v390_structure_stabilization_readiness.mjs", 'check("machine-readable readiness contract is complete", () => {', "structureReadinessContract"),
        routeControl: locatorFromToken(rootDir, "scripts/internal/verify_v390_structure_stabilization_readiness.mjs", 'const expectedContracts = [', "expectedContracts"),
        action: locatorFromToken(rootDir, "scripts/internal/verify_v390_structure_stabilization_readiness.mjs", 'assert(contract.changeAllowed === false', "preservedContractHardGate"),
        state: locatorFromToken(rootDir, "scripts/internal/verify_v390_structure_stabilization_readiness.mjs", 'assert(fixture.status === "approved-scheduled-after-review4-50-63"', "approvedScheduledState"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("50..63, six slices, preserved contracts, and final acceptance order are fixed", () => {', "review4PreservedContractReadback"),
      },
    };
  }
  if (row.id === "OPS-182") {
    return {
      reviewStep: "V390-REVIEW4-51",
      routeControlKind: "current-v390-refactor-approval-and-readiness-gate",
      verifierEvidence: {
        file: "scripts/internal/verify_v390_review4_structure_scope_decision.mjs",
        anchor: "latest user decision selects v3.9 execution and disables v4 transfer",
        anchorKind: "review4-scope-decision-contract",
        command: "verify-v390-review4-structure-scope-decision",
      },
      roles: {
        owner: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("latest user decision selects v3.9 execution and disables v4 transfer", () => {', "review4StructureScopeDecision"),
        routeControl: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("base commit and current v3.9 branch boundary are exact", () => {', "review4ExecutionBase"),
        action: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("actual high-risk graph is bound without pretending threshold compliance", () => {', "review4RiskAcceptance"),
        state: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("readiness and decision sources expose the same approved but not-executed state", () => {', "review4ReadinessState"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_review4_structure_scope_decision.mjs", 'check("negative decision mutations are rejected", () => {', "review4DecisionNegativeContract"),
      },
    };
  }
  if (row.id === "SAFE-217") {
    return {
      routeControlKind: "persist-before-publish-boundary",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "AnalysisRegistryMutationResult PersistAndPublishLocked(", "PersistAndPublishLocked"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "return AnalysisRegistryMutationErrorResponse(result,", "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "const AnalysisRegistryWriteResult write_result = WriteAnalysisRegistryFileAtomically(", "PersistAndPublishLocked"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "if (write_result.target_replaced) {", "PersistAndPublishLocked"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_analysis_registry_durable_write.mjs", "async function runFailureStage(stage, cases, baseline)", "runFailureStage"),
      },
    };
  }
  if (row.id === "OPS-184") {
    return {
      routeControlKind: "http-error-and-restart-durability-gate",
      roles: {
        owner: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "HttpResponse AnalysisRegistryMutationErrorResponse(", "AnalysisRegistryMutationErrorResponse"),
        routeControl: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "return AnalysisRegistryMutationErrorResponse(result,", "WebRtcHttpServer::Start"),
        action: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "const AnalysisRegistryWriteResult write_result = WriteAnalysisRegistryFileAtomically(", "PersistAndPublishLocked"),
        state: locatorFromToken(rootDir, "src/ingress/webrtc_http_server.cpp", "RecoverAnalysisRegistryTemporaryFiles(storage_path_);", "EnsureLoadedLocked"),
        readback: locatorFromToken(rootDir, "scripts/internal/verify_v390_analysis_registry_durable_write.mjs", "async function runCrashCase(crash, item, baseline)", "runCrashCase"),
      },
    };
  }
  return null;
}

function selectSemanticLocator({ row, entries, preferredFile, legacyAnchor, excludedAnchors = new Set() }) {
  void row;
  void entries;
  void preferredFile;
  void legacyAnchor;
  void excludedAnchors;
  throw new Error("automatic semantic locator selection is forbidden");
}

function selectRouteMatch(routeValue, entries, preferredFile = "", preferDispatch = true) {
  void routeValue;
  void entries;
  void preferredFile;
  void preferDispatch;
  throw new Error("automatic route owner selection is forbidden");
}

function locatorFromMatch(match) {
  const before = match.text.slice(0, match.index);
  const line = before.split(/\r?\n/).length;
  const occurrence = occurrenceNumber(match.text, match.anchor, match.index);
  const context = contextAtLine(match.text, line);
  return {
    file: match.file,
    symbol: deriveSymbol(match.text, line, match.file, match.anchorKind),
    symbolKind: symbolKind(match.text, line),
    anchor: match.anchor,
    anchorKind: match.anchorKind,
    anchorStrength: match.anchorStrength,
    occurrence,
    line,
    contextSha256: sha256(context),
  };
}

function buildControlSelector(actionHandler, repository, screenRoute) {
  const text = repository.textByFile.get(actionHandler.file) || "";
  const anchorIndex = nthIndex(text, actionHandler.anchor, actionHandler.occurrence);
  const start = Math.max(0, anchorIndex - 2400);
  const end = Math.min(text.length, anchorIndex + actionHandler.anchor.length + 2400);
  const window = text.slice(start, end);
  const candidates = [];
  for (const pattern of [
    /data-testid=["']([^"']+)["']/g,
    /\bid=["']([^"']+)["']/g,
    /getElementById\(["']([^"']+)["']\)/g,
  ]) {
    for (const match of window.matchAll(pattern)) {
      if (pattern.source.startsWith("\\bid=") && !/^[A-Za-z_][\w:-]*$/.test(match[1])) continue;
      candidates.push({
        id: match[1],
        index: start + (match.index || 0),
        kind: pattern.source.startsWith("data-testid") ? "data-testid" : "id",
      });
    }
  }
  candidates.sort((a, b) => Math.abs(a.index - anchorIndex) - Math.abs(b.index - anchorIndex));
  const selected = candidates[0];
  if (!selected) {
    return {
      applicability: "not-applicable",
      value: null,
      reason: "route/read-only state has no dedicated control selector in the owner block",
      screenRoute: screenRoute || null,
    };
  }
  const sourceAnchor = selected.id;
  const match = {
    file: actionHandler.file,
    text,
    anchor: sourceAnchor,
    index: text.indexOf(sourceAnchor, Math.max(0, selected.index - 32)),
    anchorKind: selected.kind,
    anchorStrength: "exact-control-selector",
  };
  return {
    applicability: "product-control",
    value: selected.kind === "data-testid"
      ? `[data-testid="${selected.id}"]`
      : `#${selected.id}`,
    screenRoute: screenRoute || null,
    locator: locatorFromMatch(match),
  };
}

function validateLocator(rootDir, id, label, locator, errors) {
  if (!locator || typeof locator !== "object") {
    errors.push(`${id} ${label} locator missing`);
    return;
  }
  let source;
  try { source = review3Source(rootDir, locator.file); }
  catch { errors.push(`${id} ${label} file missing: ${locator.file}`); return; }
  const { text, lines } = source;
  if (genericAnchors.has(String(locator.anchor).toLowerCase()) &&
      locator.anchorStrength === "generic-alone") {
    errors.push(`${id} ${label} generic anchor cannot stand alone`);
  }
  const index = nthIndex(text, locator.anchor, locator.occurrence);
  if (index < 0) {
    errors.push(`${id} ${label} exact anchor occurrence missing`);
    return;
  }
  const line = text.slice(0, index).split(/\r?\n/).length;
  if (!Number.isInteger(locator.line) || locator.line < 1) errors.push(`${id} ${label} line hint missing`);
  if (sha256(review3ContextAtLine(lines, line)) !== locator.contextSha256) {
    errors.push(`${id} ${label} context drift`);
  }
  if (locator.symbolKind === "reviewed-owner-or-readback") {
    if (!locator.symbol || locator.symbol.startsWith("file-scope:")) {
      errors.push(`${id} ${label} reviewed symbol missing`);
    }
  } else {
    const symbol = deriveSymbol(text, line, locator.file, locator.anchorKind);
    if (symbol !== locator.symbol) errors.push(`${id} ${label} symbol drift`);
  }
}

function validateControlSelector(rootDir, row, control, errors) {
  const uiRequired = splitAreas(row.area).includes("UI");
  if (!uiRequired) {
    if (control?.applicability !== "not-applicable") {
      errors.push(`${row.id} non-UI feature invented control selector`);
    }
    return;
  }
  if (control?.applicability === "not-applicable") {
    if (!control.reason || !Object.hasOwn(control, "screenRoute")) {
      errors.push(`${row.id} control selector N/A reason missing`);
    }
    return;
  }
  if (control?.applicability !== "product-control" || !control.value) {
    errors.push(`${row.id} control selector shape invalid`);
    return;
  }
  validateLocator(rootDir, row.id, "controlSelector", control.locator, errors);
  if (!/^#[A-Za-z_][\w:-]*$/.test(control.value) &&
      !/^\[data-testid="[^"]+"\]$/.test(control.value)) {
    errors.push(`${row.id} control selector is not exact`);
  }
}

function repositoryFor(rootDir) {
  if (repositoryCache.has(rootDir)) return repositoryCache.get(rootDir);
  const trackedFiles = execFileSync("git", ["ls-files"], {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  }).trim().split("\n").filter(Boolean);
  const tracked = new Set(trackedFiles);
  const textByFile = new Map();
  for (const file of trackedFiles) {
    if (/\.(?:png|jpe?g|gif|mp4|mov|zip|gz|pdf|woff2?|ttf|dylib|so|a|o)$/i.test(file)) continue;
    try { textByFile.set(file, fs.readFileSync(path.join(rootDir, file), "utf8")); } catch { /* binary */ }
  }
  const repository = { tracked, textByFile, entries: [...textByFile.entries()] };
  repositoryCache.set(rootDir, repository);
  return repository;
}

function sourceEntriesFor(repository, prefix) {
  return repository.entries.filter(([file]) => {
    if (file === "test/fixtures/project_feature_implementation_evidence.json") return false;
    if (/^(SAFE|OPS)$/.test(prefix)) {
      return /^(?:src|include|config|scripts\/internal|test\/fixtures)\//.test(file) &&
        !/feature_(?:implementation|semantic)_evidence/.test(file);
    }
    return /^(?:src|include|config)\//.test(file);
  });
}

function semanticTokens(row, legacyAnchor) {
  void row;
  void legacyAnchor;
  throw new Error("semantic token scoring is forbidden");
}

function semanticRoute(row, legacyItem) {
  if (featurePrefix(row.id) === "UI" && legacyItem?.uiEvidence?.screenRoute) {
    return legacyItem.uiEvidence.screenRoute;
  }
  const text = `${row.feature} ${row.pass}`;
  const routes = [...text.matchAll(/`(\/(?:ops|client|lab|setup|login|logout|password|invite|webrtc|ws|auth)[^`\s,]*)`/g)]
    .map(match => match[1]);
  return routes[0] || null;
}

function uiScreenRoute(row, legacyItem) {
  if (row.uiNeed === "비대상" && !splitAreas(row.area).includes("UI")) return null;
  const reviewedOverride = reviewedUiScreenRouteOverrides.get(row.id);
  if (reviewedOverride) return reviewedOverride;
  const explicit = semanticRoute(row, legacyItem);
  if (explicit) return explicit;
  const prefix = featurePrefix(row.id);
  const text = `${row.feature} ${row.pass}`.toLowerCase();
  if (prefix === "AUTH") {
    if (/invite|초대/.test(text)) return "/invite/setup";
    if (/password change|비밀번호 변경/.test(text)) return "/password/change";
    if (/setup|최초 관리자/.test(text)) return "/setup";
    if (/user|사용자|role|scope/.test(text)) return "/ops/users";
    return "/login";
  }
  if (prefix === "SRC") return "/ops/sources";
  if (prefix === "RULE") return "/ops/rules";
  if (prefix === "EVT") return /dashboard|runtime|health/.test(text) ? "/ops/dashboard" : "/ops/events";
  if (prefix === "CLIENT") {
    if (/dashboard/.test(text)) return "/client/dashboard";
    if (/event/.test(text)) return "/client/events";
    return "/client/live";
  }
  if (prefix === "MEDIA") return /source|channel|ingress|rtsp/.test(text) ? "/ops/sources" : "/client/live";
  if (prefix === "LAB") {
    if (/vlm|model|prompt|provider/.test(text)) return "/ops/vlm";
    if (/rule|profile|scenario|tracker|re-id/.test(text)) return "/ops/rules";
    if (/event|incident|evidence/.test(text)) return "/ops/events";
    return "/ops/dashboard";
  }
  if (prefix === "SAFE") return "/ops";
  return legacyItem?.uiEvidence?.screenRoute || null;
}

function preferredUiOwner(screenRoute, row) {
  if (!screenRoute) return "";
  if (/^\/(?:setup|login|logout|password|invite)/.test(screenRoute)) {
    return "src/ingress/product_ui_auth_pages.cpp";
  }
  if (screenRoute === "/ops/sources") return "src/ingress/product_ui_ops_sources_script.cpp";
  if (screenRoute.startsWith("/client")) return "src/ingress/product_ui_client_scripts.cpp";
  if (screenRoute === "/ops/users") return "src/ingress/product_ui_ops_users_script.cpp";
  if (/^\/ops\/(?:rules|events|dashboard|vlm)/.test(screenRoute)) {
    return "src/ingress/product_ui_page_scripts.cpp";
  }
  return featurePrefix(row.id) === "UI" ? "src/ingress/product_ui_js.cpp" : "";
}

function routeSourceValues(value) {
  if (value === "/") return ["/"];
  const brace = value.indexOf("{");
  const query = value.indexOf("?");
  const cut = [brace, query].filter(index => index > 0).sort((a, b) => a - b)[0];
  const base = cut ? value.slice(0, cut) : value;
  return [...new Set([value, base].filter(item => item.length > 1))];
}

function usefulToken(value) {
  const normalized = normalize(value);
  if (normalized.length < 3 || normalized.length > 220) return false;
  if (normalized.startsWith("verify-")) return false;
  if (/^v\d/i.test(normalized) || /^\d+$/.test(normalized)) return false;
  if (weakWords.has(normalized.toLowerCase())) return false;
  return true;
}

function containsExact(text, token) {
  return exactIndex(text, token) >= 0;
}

function exactIndex(text, token) {
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token)) {
    const pattern = new RegExp(`(?:^|[^A-Za-z0-9_])(${escapeRegExp(token)})(?=$|[^A-Za-z0-9_])`);
    const match = pattern.exec(text);
    return match ? match.index + match[0].indexOf(match[1]) : -1;
  }
  return text.indexOf(token);
}

function bestExactIndex(text, token) {
  let cursor = 0;
  while (cursor < text.length) {
    const relative = exactIndex(text.slice(cursor), token);
    if (relative < 0) break;
    const index = cursor + relative;
    const lineStart = text.lastIndexOf("\n", index - 1) + 1;
    const lineEnd = text.indexOf("\n", index);
    const line = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd).trim();
    if (!/^(?:\/\/|\/\*|\*|#include|#pragma)/.test(line)) return index;
    cursor = index + Math.max(token.length, 1);
  }
  return -1;
}

function bestRowSemanticIndex(text, token, row, file, fallback) {
  const words = [...`${row.feature} ${row.pass}`.matchAll(/[A-Za-z_][A-Za-z0-9_:-]{3,}/g)]
    .map(match => match[0].toLowerCase())
    .filter(word => !weakWords.has(word) && !word.startsWith("verify-"));
  const actionPatterns = [];
  const contract = `${row.feature} ${row.pass}`;
  if (/생성|등록|추가|create|insert/i.test(contract)) actionPatterns.push(/create|add|insert|append|upsert/i);
  if (/수정|변경|저장|update|save|apply/i.test(contract)) actionPatterns.push(/update|save|apply|upsert|set/i);
  if (/삭제|delete|remove/i.test(contract)) actionPatterns.push(/delete|remove|erase/i);
  if (/조회|목록|상세|read|list|get|find/i.test(contract)) actionPatterns.push(/get|list|find|read|load|build|json/i);

  let best = { index: fallback, score: -1 };
  let cursor = 0;
  let inspected = 0;
  while (cursor < text.length && inspected < 96) {
    const index = text.indexOf(token, cursor);
    if (index < 0) break;
    inspected += 1;
    cursor = index + Math.max(token.length, 1);
    const line = lineNumberAt(text, index, file);
    const lineStart = text.lastIndexOf("\n", index - 1) + 1;
    const lineEnd = text.indexOf("\n", index);
    const sourceLine = text.slice(lineStart, lineEnd < 0 ? text.length : lineEnd).trim();
    if (/^(?:\/\/|\/\*|\*|#include|#pragma)/.test(sourceLine)) continue;
    const symbol = deriveSymbol(text, line, file, "semantic-token");
    const lowered = symbol.toLowerCase();
    const context = text.slice(Math.max(0, index - 600), Math.min(text.length, index + token.length + 600)).toLowerCase();
    let score = words.reduce((sum, word) => sum + (lowered.includes(word) ? 70 : context.includes(word) ? 8 : 0), 0);
    score += actionPatterns.reduce((sum, pattern) => sum + (pattern.test(symbol) ? 180 : 0), 0);
    if (!symbol.startsWith("file-scope:")) score += 45;
    if (score > best.score) best = { index, score };
  }
  return best.index;
}

function deriveSymbol(text, lineNumber, file, anchorKind = "") {
  const lines = text.split(/\r?\n/);
  if (file === "src/ingress/webrtc_http_server.cpp" && anchorKind === "exact-route") {
    const before = lines.slice(0, lineNumber).join("\n");
    if (before.lastIndexOf("WebRtcHttpServer::Start") >= 0) return "WebRtcHttpServer::Start";
  }
  const cacheKey = `${file}:${anchorKind === "exact-route" ? "route" : "default"}`;
  let timeline = symbolTimelineCache.get(cacheKey);
  if (!timeline) {
    let className = "";
    let candidate = "";
    timeline = [];
    for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const classMatch = line.match(/\b(?:class|struct)\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (classMatch) className = classMatch[1];
    const checkMatch = line.match(/\bcheck\(["'`]([^"'`]+)/);
    if (checkMatch) candidate = `check:${checkMatch[1]}`;
    const shellMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*\(\)\s*\{/);
    if (shellMatch) candidate = shellMatch[1];
    const cppMatch = line.match(/^(?:(?:static|inline|constexpr|virtual|explicit)\s+)*(?:[A-Za-z_][A-Za-z0-9_:<>,*&]*\s+)+([A-Za-z_~][A-Za-z0-9_:~]*)\s*\([^;{}]*\)\s*(?:const\s*)?(?:noexcept\s*)?\{/);
    if (cppMatch) candidate = cppMatch[1];
    if (!(anchorKind === "exact-route" && file.startsWith("src/ingress/product_ui_"))) {
      const jsMatch = line.match(/\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/);
      if (jsMatch) candidate = jsMatch[1];
      const arrowMatch = line.match(/\b(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=.*=>/);
      if (arrowMatch) candidate = arrowMatch[1];
    }
      timeline.push(candidate || (className ? `${className}::file-scope` : `file-scope:${path.basename(file)}:L${index + 1}`));
    }
    symbolTimelineCache.set(cacheKey, timeline);
  }
  const candidate = timeline[Math.max(0, Math.min(lineNumber - 1, timeline.length - 1))];
  if (candidate && !candidate.startsWith("file-scope:") && !candidate.endsWith("::file-scope")) return candidate;
  const current = lines[Math.max(0, lineNumber - 1)] || "";
  const member = current.match(/([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(|[;=])/);
  if (member) return member[1];
  return candidate || `file-scope:${path.basename(file)}:L${lineNumber}`;
}

function lineNumberAt(text, index, file) {
  let offsets = newlineOffsetCache.get(file);
  if (!offsets) {
    offsets = [];
    for (let cursor = text.indexOf("\n"); cursor >= 0; cursor = text.indexOf("\n", cursor + 1)) {
      offsets.push(cursor);
    }
    newlineOffsetCache.set(file, offsets);
  }
  let low = 0;
  let high = offsets.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (offsets[mid] < index) low = mid + 1;
    else high = mid;
  }
  return low + 1;
}

function symbolKind(text, lineNumber) {
  const line = text.split(/\r?\n/)[Math.max(0, lineNumber - 1)] || "";
  if (/\bfunction\b|=>/.test(line)) return "javascript-function";
  if (/\bcheck\(/.test(line)) return "verifier-check";
  if (/\(\)\s*\{/.test(line)) return "shell-function";
  if (/\([^;]*\)/.test(line)) return "function-or-method";
  return "declaration-or-file-scope";
}

function contextAtLine(text, lineNumber) {
  const lines = text.split(/\r?\n/);
  const start = Math.max(0, lineNumber - 2);
  return lines.slice(start, Math.min(lines.length, lineNumber + 1)).join("\n");
}

function occurrenceNumber(text, anchor, index) {
  let count = 0;
  let cursor = 0;
  while (cursor < index) {
    const found = text.indexOf(anchor, cursor);
    if (found < 0 || found >= index) break;
    count += 1;
    cursor = found + Math.max(anchor.length, 1);
  }
  return count;
}

function nthIndex(text, anchor, occurrence) {
  if (!anchor || !Number.isInteger(occurrence) || occurrence < 0) return -1;
  let cursor = 0;
  for (let index = 0; index <= occurrence; index += 1) {
    const found = text.indexOf(anchor, cursor);
    if (found < 0) return -1;
    if (index === occurrence) return found;
    cursor = found + Math.max(anchor.length, 1);
  }
  return -1;
}

function oracleKind(row) {
  const text = `${row.feature} ${row.pass}`;
  if (/삭제|delete|remove/i.test(text)) return "delete-no-stale-state";
  if (/생성|create|등록|추가/i.test(text)) return "create-readback-state";
  if (/수정|update|변경|save|저장|apply/i.test(text)) return "update-transition-readback";
  if (/금지|거부|차단|no-|false|불변|유지/i.test(text)) return "negative-invariant-state";
  return "read-or-rendered-state";
}

function readText(rootDir, relative, errors, label) {
  if (!relative || path.isAbsolute(relative) || relative.includes("..")) {
    errors.push(`${label} file path invalid`);
    return null;
  }
  const target = path.join(rootDir, relative);
  if (!fs.existsSync(target)) {
    errors.push(`${label} file missing: ${relative}`);
    return null;
  }
  const key = `${rootDir}:${relative}`;
  if (validationTextCache.has(key)) return validationTextCache.get(key);
  try {
    const text = fs.readFileSync(target, "utf8");
    validationTextCache.set(key, text);
    return text;
  }
  catch { errors.push(`${label} file unreadable: ${relative}`); return null; }
}

function usableLegacyFile(file) {
  return typeof file === "string" && file.length > 0 &&
    file !== "test/fixtures/project_feature_implementation_evidence.json" &&
    !/feature_(?:implementation|semantic)_evidence/.test(file);
}

function featurePrefix(id) { return id.replace(/-\d+$/, ""); }
function splitAreas(value) { return String(value || "").split(",").map(item => item.trim()).filter(Boolean); }
function normalize(value) { return String(value || "").trim().replace(/\s+/g, " "); }
function sha256(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
function escapeRegExp(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function resultCase(name, pass, detail) { return { name, pass, detail: pass ? "" : detail }; }
