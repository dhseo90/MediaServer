// 파일 용도: parent/child diagnostic runner가 공유하는 selection mode와 selection binding을 검증한다.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

export const diagnosticSelectionModes = Object.freeze({
  fixedRemainingSweep: "fixed-remaining-sweep",
  explicitPositiveCase: "explicit-positive-case",
  sharedAdapterImpactSweep: "shared-adapter-impact-sweep",
  diagnosticFailureCensusSweep: "diagnostic-failure-census-sweep",
  diagnosticFailureClosureSweep: "diagnostic-failure-closure-sweep",
  eventRecordOwnerImpactSweep: "event-record-owner-impact-sweep",
  eventRecordOptionalTemplateClosureSweep: "event-record-optional-template-closure-sweep",
  remainingActualCensusSweep: "remaining-actual-census-sweep",
  responseImpact: "v460-response-impact",
  harnessImpact: "v460-harness-impact",
  closureImpact: "v460-closure-impact",
  startupImpact: "v460-startup-impact",
  integratedImpact: "v460-integrated-impact",
});

export const diagnosticSelectionModeRegistry = Object.freeze([
  Object.freeze({
    mode: diagnosticSelectionModes.fixedRemainingSweep,
    artifactSchema: null,
    selectionKind: "canonical-fixed-suffix",
    expectedCount: 125,
    expectedStartCaseId: "EVT-023",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.explicitPositiveCase,
    artifactSchema: null,
    selectionKind: "single-positive",
    expectedCount: 1,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.sharedAdapterImpactSweep,
    artifactSchema: "media-server.v390-ui-shared-adapter-impact.v1",
    selectionKind: "canonical-full-manifest",
    expectedCount: 424,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.diagnosticFailureCensusSweep,
    artifactSchema: "media-server.v390-ui-diagnostic-failure-census.v1",
    selectionKind: "immutable-failure-census",
    expectedCount: 99,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.diagnosticFailureClosureSweep,
    artifactSchema: "media-server.v390-ui-diagnostic-failure-closure.v1",
    selectionKind: "immutable-failure-closure",
    expectedCount: 7,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.eventRecordOwnerImpactSweep,
    artifactSchema: "media-server.v390-ui-event-record-owner-impact.v1",
    selectionKind: "immutable-event-record-owner-impact",
    expectedCount: 6,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.eventRecordOptionalTemplateClosureSweep,
    artifactSchema: "media-server.v390-ui-event-record-optional-template-closure.v1",
    selectionKind: "immutable-event-record-optional-template-closure",
    expectedCount: 2,
    expectedStartCaseId: null,
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.remainingActualCensusSweep,
    artifactSchema: "media-server.v390-ui-remaining-actual-census-selection.v1",
    selectionKind: "immutable-remaining-actual-census",
    expectedCount: 133,
    expectedStartCaseId: "EVT-007",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.responseImpact,
    artifactSchema: "media-server.v460-ui-response-impact.v1",
    selectionKind: "immutable-response-impact",
    expectedCount: 23,
    expectedStartCaseId: "UI-036",
    idsSha256: "e9fa473e3f11c3ee2587b27ad2610d51c8d2fd35e56b5dc6ecd2e46861be36be",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.harnessImpact,
    artifactSchema: "media-server.v460-ui-harness-impact.v1",
    selectionKind: "immutable-harness-impact",
    expectedCount: 1,
    expectedStartCaseId: "EVT-007",
    idsSha256: "e8b7514dbde2689cedae2e50679eae1ffe5e2fbb1387aecd64432ffe0bef1371",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.closureImpact,
    artifactSchema: "media-server.v460-ui-closure-impact.v1",
    selectionKind: "immutable-closure-impact",
    expectedCount: 3,
    expectedStartCaseId: "EVT-007",
    idsSha256: "51e70ea33bb6f977baf97f7ab0b19fd40ae5b8347c5f63bda01d5d928f04f708",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.startupImpact,
    artifactSchema: "media-server.v460-ui-startup-impact.v1",
    selectionKind: "immutable-startup-impact",
    expectedCount: 17,
    expectedStartCaseId: "UI-001",
    idsSha256: "76bc10e158cf045cff5a91d5d23850d001dbed0fea71d4367ef23e501570a981",
  }),
  Object.freeze({
    mode: diagnosticSelectionModes.integratedImpact,
    artifactSchema: "media-server.v460-ui-integrated-impact.v1",
    selectionKind: "immutable-integrated-impact",
    expectedCount: 36,
    expectedStartCaseId: "UI-001",
    idsSha256: "c7e625941325fe77e6627f6ff23322a2b193b8ab01230190e85909cba3d18b4d",
  }),
]);

const selectionContractSchema = "media-server.v390-ui-diagnostic-selection.v1";
const registryByMode = new Map(diagnosticSelectionModeRegistry.map(entry => [entry.mode, entry]));
const registryByArtifactSchema = new Map(diagnosticSelectionModeRegistry
  .filter(entry => entry.artifactSchema)
  .map(entry => [entry.artifactSchema, entry]));

export function validateDiagnosticSelectionMode(mode) {
  assert(typeof mode === "string" && mode.length > 0,
    "diagnostic selection mode must be non-empty");
  const entry = registryByMode.get(mode);
  assert(entry, `unsupported diagnostic selection mode: ${mode}`);
  return entry;
}

export function diagnosticSelectionModeForArtifactSchema(schema) {
  assert(typeof schema === "string" && schema.length > 0,
    "diagnostic selection artifact schema must be non-empty");
  const entry = registryByArtifactSchema.get(schema);
  assert(entry, `unsupported diagnostic selection artifact schema: ${schema}`);
  return entry.mode;
}

export function buildDiagnosticSelectionContract({ mode, selectedIds }) {
  validateDiagnosticSelectionMode(mode);
  validateSelectedIds(selectedIds);
  const payload = {
    schema: selectionContractSchema,
    mode,
    startCaseId: selectedIds[0],
    endCaseId: selectedIds.at(-1),
    selectedIds: [...selectedIds],
    targetCaseCount: selectedIds.length,
    targetCaseIdsSha256: sha256(selectedIds.join("\n")),
  };
  return Object.freeze({
    ...payload,
    selectedIds: Object.freeze(payload.selectedIds),
    digest: sha256(stableJson(payload)),
  });
}

export function validateDiagnosticSelectionContract(
  value,
  { expectedMode = "", manifestCaseIds = [] } = {},
) {
  assert(value && typeof value === "object" && !Array.isArray(value),
    "diagnostic selection contract must be an object");
  assert(JSON.stringify(Object.keys(value).sort()) === JSON.stringify([
    "digest",
    "endCaseId",
    "mode",
    "schema",
    "selectedIds",
    "startCaseId",
    "targetCaseCount",
    "targetCaseIdsSha256",
  ]), "diagnostic selection contract shape mismatch");
  assert(value.schema === selectionContractSchema,
    "diagnostic selection contract schema mismatch");
  const entry = validateDiagnosticSelectionMode(value.mode);
  if (expectedMode) {
    assert(value.mode === expectedMode,
      "diagnostic selection contract mode mismatch");
  }
  validateSelectedIds(value.selectedIds);
  assert(value.startCaseId === value.selectedIds[0] &&
    value.endCaseId === value.selectedIds.at(-1) &&
    value.targetCaseCount === value.selectedIds.length &&
    value.targetCaseIdsSha256 === sha256(value.selectedIds.join("\n")),
  "diagnostic selection contract ID binding mismatch");
  if (entry.idsSha256) assert(value.targetCaseIdsSha256 === entry.idsSha256,
    "diagnostic integrated impact selection drift");
  const { digest, ...payload } = value;
  assert(/^[0-9a-f]{64}$/.test(digest) && digest === sha256(stableJson(payload)),
    "diagnostic selection contract digest mismatch");

  if (manifestCaseIds.length > 0) {
    validateSelectedIds(manifestCaseIds);
    const indexById = new Map(manifestCaseIds.map((caseId, index) => [caseId, index]));
    const indexes = value.selectedIds.map(caseId => indexById.get(caseId));
    assert(indexes.every(Number.isInteger),
      "diagnostic selection contract contains an unknown case ID");
    assert(indexes.every((index, position) => position === 0 || indexes[position - 1] < index),
      "diagnostic selection contract case order mismatch");
    assert(value.targetCaseCount === entry.expectedCount,
      `diagnostic selection contract count mismatch for ${value.mode}`);
    if (entry.selectionKind === "canonical-fixed-suffix") {
      const expectedStartIndex = manifestCaseIds.indexOf(entry.expectedStartCaseId);
      assert(expectedStartIndex >= 0 &&
        JSON.stringify(value.selectedIds) ===
          JSON.stringify(manifestCaseIds.slice(expectedStartIndex)),
      "fixed remaining diagnostic selection contract drift");
    } else if (entry.selectionKind === "canonical-full-manifest") {
      assert(JSON.stringify(value.selectedIds) === JSON.stringify(manifestCaseIds),
        "shared adapter diagnostic selection contract drift");
    }
  }
  return value;
}

function validateSelectedIds(selectedIds) {
  assert(Array.isArray(selectedIds) && selectedIds.length > 0,
    "diagnostic selection IDs must be non-empty");
  assert(selectedIds.every(caseId => typeof caseId === "string" && /^[A-Z]+-\d{3}$/.test(caseId)),
    "diagnostic selection contains an invalid case ID");
  assert(new Set(selectedIds).size === selectedIds.length,
    "diagnostic selection contains duplicate case IDs");
}

function sha256(value) {
  return createHash("sha256").update(String(value)).digest("hex");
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


// 기존 133건은 당시 Git 원본과 순서를 계획 단계에서 대조한다.
// 실행 시에는 현재 파일의 바이트 일치까지 요구한다.
export function verifyRemainingCensusSource(root, binding, currentIds) {
  const source = "54468725f67bd83d0691e60ef90906cae4b19c2d";
  const file = "test/fixtures/ui_fulltest_case_manifest_policy_v4.json";
  assert(binding.canonicalSummarySourceCommit === source && binding.canonicalManifestPath === file,
    "historical census source mismatch");
  const raw = execFileSync("git", ["--no-replace-objects","show",source + ":" + file],
    {cwd:root,maxBuffer:16*1024*1024});
  const ids = JSON.parse(raw).cases.map(item => item.testId);
  return sha256(raw) === binding.canonicalManifestSha256 && stableJson(ids) === stableJson(currentIds);
}
