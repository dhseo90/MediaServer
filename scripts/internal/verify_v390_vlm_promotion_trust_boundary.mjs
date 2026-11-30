#!/usr/bin/env node
import { readWebRtcHttpServerBundle } from "./webrtc_http_server_source_bundle.mjs";
// 파일 용도: V390-REVIEW3-39 VLM 구조 JSON과 reload 신뢰 경계를 actual HTTP로 검증한다.

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import { extractCppFunctionBlock } from "./source_block_assertion_utils.mjs";

import { stopServer as stopOwnedServer, assertPortClosed } from "./verify_v410_recording_ui_contract.mjs";
import { createProcessCleanup } from "./recording_process_cleanup.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`v3.9.0 VLM promotion trust boundary verification

Usage:
  ./server.sh verify-v390-vlm-promotion-trust-boundary

Checks:
  - strict structural JSON rejects duplicate keys and nested top-level shadow fields.
  - evaluation result API and profile save share the server-owned catalog revision/digests.
  - profile save accepts candidate reference fields only and stores server-canonical result/provenance.
  - forged passed, unknown/stale candidate, option/model/prompt mismatch, failed/review promotion are rejected.
  - rejected updates leave the original registry document unchanged.
  - restart revalidates the same structural/canonical envelope before exposing profiles.
  - runtime/provider/sidecar/event/metadata/media boundaries remain false.
`);
}

assertKnownOptions(rawArgs, ["h", "help"]);

const fixturePath = path.join(rootDir, "test/fixtures/v390_vlm_promotion_trust_boundary/cases.json");
const fixture = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
const featureIds = ["UI-111", "LAB-123", "SAFE-206", "OPS-173"];
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `media-server-v390-vlm-promotion-${process.pid}-`));
const registryPath = path.join(workDir, "analysis-registry.json");
const serverLog = [];
let serverProcess = null;
let verificationFailure = null;
const serverShutdownResults = [];

try {
  validateFixture();
  verifySourceContract();
  const ports = { http: await freePort(), rtsp: await freePort() };
  serverProcess = startServer(ports);
  const baseUrl = `http://127.0.0.1:${ports.http}`;
  await waitForHealth(baseUrl);
  await verifyCatalogApi(baseUrl);
  for (const item of fixture.cases) {
    await runCase(baseUrl, item);
    console.log(`[pass] ${item.id}`);
  }
  await verifyStructuralProfileRejection(baseUrl);
  await verifyReloadQuarantine(baseUrl, ports);
  console.log("[pass] tampered-reload-profile-quarantined");
  console.log("");
  console.log("== v3.9.0 VLM promotion trust boundary ==");
  console.log(`- schema: ${fixture.schema}`);
  console.log(`- catalog revision: ${fixture.catalogRevision}`);
  console.log(`- HTTP cases: ${fixture.cases.length}`);
  console.log(`- structural save rejection cases: ${fixture.structuralSaveCases}`);
  console.log(`- reload quarantine cases: ${fixture.reloadCases}`);
  console.log("- client declared passed accepted: false");
  console.log("- server canonical provenance stored: true");
} catch (error) {
  verificationFailure = error;
} finally {
  await finishVerification(verificationFailure);
}
console.log("- failures: 0");

function validateFixture() {
  assert(fixture.schema === "media-server.v390-vlm-promotion-trust-boundary-fixtures.v2", "fixture schema mismatch");
  assert(fixture.targetStep === "V390-REVIEW3-39", "fixture targetStep mismatch");
  assert(fixture.catalogRevision === "v390-add1-03-2026-07-10", "catalog revision mismatch");
  assert(Array.isArray(fixture.cases) && fixture.cases.length >= 14, "expected at least 14 trust boundary cases");
  assert(fixture.structuralSaveCases === 7, "expected seven structural save cases");
  assert(fixture.reloadCases === 13, "expected thirteen reload quarantine cases");
  for (const [key, value] of Object.entries(fixture.contractInvariants || {})) {
    assert(value === false, `contract invariant must remain false: ${key}`);
  }
  for (const name of ["passed", "review", "failed"]) {
    const candidate = fixture.candidates?.[name];
    assert(candidate?.id && candidate?.digest && candidate?.selectedOptionId, `missing ${name} candidate evidence`);
  }
  assert(featureIds.length === 4, "V390-ADD1-03 feature mapping mismatch");
}

function verifySourceContract() {
  const moduleSource = read("src/ingress/vlm_evaluation_promotion.cpp");
  const promotionBlock = extractCppFunctionBlock(moduleSource, "VlmEvaluationPromotionResult ValidateVlmEvaluationPromotion(");
  assert(promotionBlock.includes("result.accepted = true;"), "LAB-123 server-owned promotion result.accepted block readback mismatch");
  const server = readWebRtcHttpServerBundle(read);
  const strictJson = read("src/domain/strict_json.cpp");
  const profileJsonDocument = read("src/ingress/vlm_profile_json_document.cpp");
  const client = read("src/ingress/product_ui_page_scripts.cpp");
  const shell = read("src/ingress/product_ui_server_pages.cpp");
  const opsShellRouteBlock = extractCppFunctionBlock(server, "bool IsOpsOverviewShellRoute(");
  const opsVlmRoutePresent = opsShellRouteBlock.includes('path == "/ops/vlm"');
  for (const snippet of [
    "ValidateVlmEvaluationPromotion",
    "server-candidate-option-model-prompt-revision-digest-binding",
    "profileSaveAcceptsCandidateReferenceOnly",
    "serverDerivesEvaluationAndProvenance",
    fixture.catalogRevision,
    fixture.candidates.passed.digest,
    fixture.candidates.review.digest,
    fixture.candidates.failed.digest,
  ]) assert(moduleSource.includes(snippet), `promotion module missing ${snippet}`);
  for (const snippet of [
    "client_declared_result_fields",
    "expectedCatalogRevision",
    "expectedProvenanceDigest",
    "evaluation_promotion.canonical_evaluation_json",
    "ReplaceObjectField(&normalized, \"evaluation\"",
    "CanonicalizeStoredVlmProfileLocked",
    "ValidateCanonicalVlmProfileEnvelopeLocked",
    "quarantinedProfileCount",
    "VlmProfileJsonDocument::Parse",
    ".StringField(",
  ]) assert(server.includes(snippet), `server validator missing ${snippet}`);
  assert(strictJson.includes("duplicate JSON key"), "strict JSON parser does not reject duplicate keys");
  assert(profileJsonDocument.includes("ParseStrictJsonObjectDocument") &&
    profileJsonDocument.includes("StrictJsonStringField"),
  "VLM profile JSON boundary does not preserve the strict parser delegation");
  assert(opsVlmRoutePresent, "server verified promotion UI route /ops/vlm is missing");
  assert(!/evaluation:\s*\{\s*status:/s.test(client), "client profile payload must not declare evaluation.status");
  assert(client.includes("expectedCatalogRevision"), "client candidate request missing catalog revision");
  assert(client.includes("expectedProvenanceDigest"), "client candidate request missing provenance digest");
  const evaluationControl = shell.match(/<label>Evaluation \(server verified\)[\s\S]*?<\/label>/)?.[0] || "";
  assert(evaluationControl.includes("readonly"), "evaluation status control must be read-only");
  assert(!evaluationControl.includes("<select"), "evaluation status must not be a selectable field");
  for (const forbidden of ["<option value=\"passed\"", "evaluationStatus = opsVlmControlValue('opsVlmEvaluationStatus'"]) {
    assert(!`${evaluationControl}\n${client}`.includes(forbidden), `client authority remains: ${forbidden}`);
  }
}

async function verifyStructuralProfileRejection(baseUrl) {
  const profile = buildProfile({
    id: "trust-structural-base", candidateName: "none", activation: "disabled",
  });
  const canonical = JSON.stringify(profile);
  const cases = [
    ["duplicate-top-level-schema", canonical.replace(
      '"schema":"media-server.vlm-profile.v1"',
      '"schema":"media-server.vlm-profile.v1","schema":"media-server.vlm-profile.v1"')],
    ["duplicate-prompt-id", canonical.replace(
      '"id":"event-review-default"',
      '"id":"event-review-default","id":"shadow-prompt"')],
    ["escaped-duplicate-schema", canonical.replace(
      '"schema":"media-server.vlm-profile.v1"',
      '"schema":"media-server.vlm-profile.v1","sch\\u0065ma":"media-server.vlm-profile.v1"')],
    ["nested-shadow-schema", `{"shadow":{"schema":"media-server.vlm-profile.v1"},${JSON.stringify({
      ...profile, id: "trust-structural-shadow", schema: "media-server.vlm-profile.v2",
    }).slice(1)}`],
    ["duplicate-activation-enabled", canonical.replace(
      '"enabled":false,"status":"disabled"',
      '"enabled":false,"enabled":true,"status":"disabled"')],
    ["malformed-object", canonical.slice(0, -1)],
    ["trailing-bytes", `${canonical} null`],
  ];
  for (const [label, raw] of cases) {
    const id = label === "nested-shadow-schema" ? "trust-structural-shadow" : "trust-structural-base";
    assert(raw !== canonical, `${label}: fixture body did not change`);
    const response = await requestJsonText(baseUrl, "PUT", `/ops/api/vlm/profiles/${id}`, raw);
    const errorText = label === "nested-shadow-schema"
      ? "VLM profile schema must be media-server.vlm-profile.v1"
      : label === "trailing-bytes" ? "trailing bytes"
      : label === "malformed-object" ? "VLM profile JSON is invalid"
      : "duplicate JSON key";
    assert(response.status === 400 && response.text.includes(errorText),
      `${label}: structurally invalid profile was not rejected: ${response.status} ${response.text}`);
    assert((await request(baseUrl, "GET", `/ops/api/vlm/profiles/${id}`)).status === 404,
      `${label}: structurally invalid profile persisted`);
  }
}

async function verifyReloadQuarantine(baseUrl, ports) {
  await stopServer();
  const registry = JSON.parse(fs.readFileSync(registryPath, "utf8"));
  const canonical = registry.vlmProfiles?.find(profile => profile?.evaluation?.status === "passed");
  assert(canonical, "reload quarantine setup missing canonical passed profile");
  const tamperedProfiles = [];
  const addTampered = (suffix, mutate) => {
    const profile = structuredClone(canonical);
    profile.id = `trust-tampered-${suffix}`;
    mutate(profile);
    tamperedProfiles.push(profile);
  };
  addTampered("digest", profile => { profile.evaluation.provenance.candidateDigest = "0".repeat(64); });
  addTampered("activation", profile => { profile.activation.enabled = false; profile.activation.status = "active"; });
  addTampered("privacy", profile => { profile.privacyMode = "cloud-allowed"; });
  addTampered("forbidden", profile => { profile.rawPrompt = "must-never-reload"; });
  addTampered("runtime-side-effect", profile => { profile.runtimeContract.sideEffects.runtimeVlmCallPerformed = true; });
  addTampered("invariant", profile => { profile.contractInvariants.runtimeVlmCallPerformed = true; });
  addTampered("schema", profile => { profile.schema = "media-server.vlm-profile.v2"; });
  addTampered("provider-model", profile => { profile.provider = "cloud-provider-api"; });
  addTampered("unsafe/id", () => {});
  registry.vlmProfiles.push(...tamperedProfiles);
  const structuralProfiles = [];
  const structuralProfile = (id, mutateRaw) => {
    const profile = structuredClone(canonical);
    profile.id = id;
    structuralProfiles.push({ id, raw: mutateRaw(JSON.stringify(profile)) });
  };
  structuralProfile("trust-tampered-duplicate-schema", raw => raw.replace(
    '"schema":"media-server.vlm-profile.v1"',
    '"schema":"media-server.vlm-profile.v1","schema":"media-server.vlm-profile.v1"'));
  structuralProfile("trust-tampered-duplicate-prompt", raw => raw.replace(
    `"id":"${canonical.promptProfile.id}"`,
    `"id":"${canonical.promptProfile.id}","id":"shadow-prompt"`));
  structuralProfile("trust-tampered-escaped-duplicate-schema", raw => raw.replace(
    '"schema":"media-server.vlm-profile.v1"',
    '"schema":"media-server.vlm-profile.v1","sch\\u0065ma":"media-server.vlm-profile.v1"'));
  structuralProfile("trust-tampered-shadow-schema", raw => {
    const forged = JSON.parse(raw);
    forged.schema = "media-server.vlm-profile.v2";
    return `{"shadow":{"schema":"media-server.vlm-profile.v1"},${JSON.stringify(forged).slice(1)}`;
  });
  let registryText = `${JSON.stringify(registry, null, 2)}\n`;
  registryText = registryText.replace(
    '"vlmProfiles": [',
    `"vlmProfiles": [\n${structuralProfiles.map(item => item.raw).join(",\n")},`);
  fs.writeFileSync(registryPath, registryText);

  serverProcess = startServer(ports);
  await waitForHealth(baseUrl);
  const list = await request(baseUrl, "GET", "/ops/api/vlm/profiles");
  assert(list.status === 200, `reload quarantine list HTTP ${list.status}`);
  const tamperedIds = [...tamperedProfiles.map(profile => profile.id), ...structuralProfiles.map(item => item.id)];
  assert(list.json.quarantinedProfileCount === tamperedIds.length,
    `tampered reload profile quarantine count mismatch: ${list.json.quarantinedProfileCount}; profiles=${(list.json.profiles || []).map(profile => profile.id).join(",")}; logs=${serverLog.slice(-20).join(" | ")}`);
  for (const id of tamperedIds) {
    assert(!(list.json.profiles || []).some(profile => profile.id === id), `${id} remained visible`);
    const absent = await request(baseUrl, "GET", `/ops/api/vlm/profiles/${encodeURIComponent(id)}`);
    assert(absent.status === 404, `${id} remained addressable`);
  }
}

async function verifyCatalogApi(baseUrl) {
  const response = await request(baseUrl, "GET", "/ops/api/vlm/evaluation-results");
  assert(response.status === 200, `evaluation catalog HTTP ${response.status}`);
  assert(response.json.catalogRevision === fixture.catalogRevision, "evaluation catalog revision response mismatch");
  assert(response.json.selectionPolicy?.profileDraftMayCopyEvaluationStatus === false, "catalog must forbid client status copy");
  assert(response.json.selectionPolicy?.serverDerivesEvaluationAndProvenance === true, "catalog must mark server derivation");
  for (const candidate of Object.values(fixture.candidates)) {
    const actual = response.json.profileCandidates?.find(item => item.id === candidate.id);
    assert(actual, `catalog response missing ${candidate.id}`);
    assert(actual.evaluation?.status === candidate.status, `${candidate.id}: status mismatch`);
    assert(actual.selectedOptionId === candidate.selectedOptionId, `${candidate.id}: selectedOptionId mismatch`);
    assert(actual.provenanceRef?.catalogRevision === fixture.catalogRevision, `${candidate.id}: revision ref mismatch`);
    assert(actual.provenanceRef?.candidateDigest === candidate.digest, `${candidate.id}: digest ref mismatch`);
  }
}

async function runCase(baseUrl, item) {
  const profileId = `trust-${item.id}`;
  if (item.mutation === "rejected-update") {
    const original = buildProfile({ id: profileId, candidateName: "none", activation: "disabled" });
    const created = await request(baseUrl, "PUT", `/ops/api/vlm/profiles/${profileId}`, original);
    assert(created.status === 200, `${item.id}: setup write HTTP ${created.status}`);
    const beforeRejectedWrite = JSON.stringify(created.json.vlmProfile);
    const forged = buildProfile({ id: profileId, candidateName: "none", activation: "active", mutation: "declare-passed" });
    const rejected = await request(baseUrl, "PUT", `/ops/api/vlm/profiles/${profileId}`, forged);
    assertRejected(item, rejected);
    const clientDeclaredPassedRejected = rejected.status === item.expectedHttp;
    const rejectedUpdateBoundaryObserved = clientDeclaredPassedRejected && rejected.status >= 400;
    assert(rejectedUpdateBoundaryObserved && clientDeclaredPassedRejected,
      `${item.id}: client-declared passed result was not rejected`);
    const readback = await request(baseUrl, "GET", `/ops/api/vlm/profiles/${profileId}`);
    assert(readback.status === 200, `${item.id}: original profile missing after rejected update`);
    const profileWritePerformedAfterReject = JSON.stringify(readback.json.vlmProfile) !== beforeRejectedWrite;
    assert(profileWritePerformedAfterReject === false &&
      readback.json.vlmProfile?.evaluation?.status === item.expectedStoredStatus,
    `${item.id}: rejected update changed persisted profile`);
    assert(readback.json.vlmProfile?.activation?.status === "disabled", `${item.id}: rejected update changed activation`);
    return;
  }
  const profile = buildProfile({
    id: profileId,
    candidateName: item.candidate,
    activation: item.activation,
    mutation: item.mutation,
  });
  const response = await request(baseUrl, "PUT", `/ops/api/vlm/profiles/${profileId}`, profile);
  assert(response.status === item.expectedHttp, `${item.id}: expected HTTP ${item.expectedHttp}, got ${response.status}: ${response.text}`);
  if (item.expectedHttp !== 200) {
    assertRejected(item, response);
    const absent = await request(baseUrl, "GET", `/ops/api/vlm/profiles/${profileId}`);
    const profileWritePerformedAfterReject = absent.status !== 404;
    assert(profileWritePerformedAfterReject === false, `${item.id}: rejected profile was persisted`);
    return;
  }
  const stored = response.json.vlmProfile;
  assert(stored?.evaluation?.status === item.expectedStoredStatus, `${item.id}: canonical status mismatch`);
  assert(stored?.evaluation?.source === "server-verified-evaluation-catalog", `${item.id}: source is not server canonical`);
  assert(stored?.evaluation?.provenance?.authority === "media-server", `${item.id}: provenance authority mismatch`);
  assert(stored?.evaluation?.provenance?.catalogRevision === fixture.catalogRevision, `${item.id}: provenance revision mismatch`);
  assert(stored?.evaluation?.provenance?.verification, `${item.id}: provenance verification missing`);
  assert(stored.evaluation.expectedCatalogRevision === undefined, `${item.id}: request revision leaked into canonical result`);
  assert(stored.evaluation.expectedProvenanceDigest === undefined, `${item.id}: request digest leaked into canonical result`);
  const readback = await request(baseUrl, "GET", `/ops/api/vlm/profiles/${profileId}`);
  assert(readback.status === 200, `${item.id}: stored profile readback failed`);
  const providerCallAllowed = readback.json.vlmProfile?.runtimeContract?.providerCallAllowed;
  assert(readback.json.vlmProfile?.evaluation?.source === "server-verified-evaluation-catalog" && providerCallAllowed === false &&
    readback.json.vlmProfile?.evaluation?.status === item.expectedStoredStatus,
  `${item.id}: persisted canonical evaluation or provider boundary mismatch`);
}

function assertRejected(item, response) {
  assert(response.status === item.expectedHttp, `${item.id}: expected HTTP ${item.expectedHttp}, got ${response.status}`);
  assert(response.text.includes(item.expectedError), `${item.id}: error missing '${item.expectedError}': ${response.text}`);
}

function buildProfile({ id, candidateName, activation, mutation = "" }) {
  const candidate = candidateName === "none" ? null : fixture.candidates[candidateName];
  const active = activation === "active";
  const disabled = activation === "disabled";
  const profile = {
    schema: "media-server.vlm-profile.v1",
    id,
    selectedOptionId: candidate?.selectedOptionId || "local-qwen3-vl-8b",
    provider: "user-supplied-local-runtime",
    model: candidate?.model || "Qwen/Qwen3-VL-8B-Instruct",
    runtime: active ? "ollama" : "not-configured",
    privacyMode: "local-only",
    cloudOptInAcknowledged: false,
    promptProfile: candidate?.promptProfile || { id: "event-review-default", version: "v1", language: "ko-en" },
    evaluation: {
      candidateId: candidate?.id || "",
      expectedCatalogRevision: candidate ? fixture.catalogRevision : "",
      expectedProvenanceDigest: candidate?.digest || "",
    },
    activation: {
      enabled: active,
      status: active ? "active" : (disabled ? "disabled" : "pending-evaluation"),
      fallbackProfileId: "",
      disabledReason: active ? "" : (disabled ? "operator-disabled" : "operator-pending-activation"),
    },
    runtimeContract: runtimeContract({ active, disabled }),
    sourceStep: "V390-ADD1-03",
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
  if (mutation === "declare-passed") profile.evaluation.status = "passed";
  if (mutation === "unknown-candidate") profile.evaluation.candidateId = "eval-attacker-passed";
  if (mutation === "stale-revision") profile.evaluation.expectedCatalogRevision = "v390-stale";
  if (mutation === "stale-digest") profile.evaluation.expectedProvenanceDigest = "0".repeat(64);
  if (mutation === "wrong-option") profile.selectedOptionId = "local-qwen3-vl-4b";
  if (mutation === "wrong-model") profile.model = "Qwen/Qwen3-VL-4B-Instruct";
  if (mutation === "wrong-prompt") profile.promptProfile.id = "false-positive-review";
  return profile;
}

function runtimeContract({ active, disabled }) {
  const mode = disabled ? "disabled" : "local-runtime";
  const status = disabled ? "disabled" : (active ? "local-runtime" : "missing-model");
  return {
    schema: "media-server.vlm-runtime-opt-in-contract.v1",
    targetStep: "V210-S01",
    mode,
    status,
    defaultEnabled: false,
    operatorOptInRequired: true,
    operatorOptInAcknowledged: active,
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
  };
}

function startServer(ports) {
  // 재시작은 같은 소유 저장소를 사용하며 외부 경로·symlink는 서버 실행 전에 거부한다.
  const recordingRoot = path.join(workDir, "recordings");
  assert(path.isAbsolute(recordingRoot) && recordingRoot === path.join(workDir, "recordings") &&
    fs.lstatSync(workDir).isDirectory() && !fs.lstatSync(workDir).isSymbolicLink(), "recording root must be test-owned");
  if (!fs.existsSync(recordingRoot)) fs.mkdirSync(recordingRoot, { mode: 0o700 });
  assert(fs.lstatSync(recordingRoot).isDirectory() && !fs.lstatSync(recordingRoot).isSymbolicLink() &&
    fs.realpathSync(recordingRoot) === path.join(fs.realpathSync(workDir), "recordings"), "recording root must be a real owned directory");
  const child = spawn("./server.sh", ["foreground"], {
    cwd: rootDir,
    env: {
      ...process.env,
      MEDIA_SERVER_RECORDING_STORAGE_ROOT: recordingRoot,
      MEDIA_SERVER_SKIP_LOCAL_ENV: "1",
      MEDIA_SERVER_AUTH_MODE: "off",
      MEDIA_SERVER_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_HTTP_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_LISTEN_PORT: String(ports.rtsp),
      MEDIA_SERVER_HTTP_LISTEN_PORT: String(ports.http),
      MEDIA_SERVER_ANALYSIS_REGISTRY: registryPath,
      MEDIA_SERVER_SOURCE_REGISTRY: path.join(workDir, "sources.json"),
      MEDIA_SERVER_PUBLISHED_VIEWS: path.join(workDir, "views.json"),
      MEDIA_SERVER_AUTH_USERS_FILE: path.join(workDir, "users.json"),
      MEDIA_SERVER_BUILD_DIR: process.env.MEDIA_SERVER_BUILD_DIR || path.join(rootDir, "build-gst-onnx"),
      MEDIA_SERVER_SKIP_BUILD: process.env.MEDIA_SERVER_SKIP_BUILD || "0",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.verificationPorts = ports;
  console.log('[lifecycle] ' + JSON.stringify({phase: 'start', pid: child.pid, ports}));
  child.once('exit', (code, signal) => console.log('[lifecycle] ' + JSON.stringify({phase: 'exit', pid: child.pid, code, signal})));
  child.once('error', error => { child.verificationStartError = error.code || 'unknown'; });
  child.stdout.on("data", rememberLog);
  child.stderr.on("data", rememberLog);
  return child;
}

function rememberLog(chunk) {
  for (const line of String(chunk || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    serverLog.push(line.slice(0, 300));
    if (serverLog.length > 120) serverLog.shift();
  }
}

async function waitForHealth(baseUrl) {
  const child = serverProcess;
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline) {
    if (child.verificationStartError || child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`server exited before health: pid=${child.pid}, exit=${child.exitCode}, signal=${child.signalCode}, spawn=${child.verificationStartError || 'none'}`);
    }
    try {
      const response = await fetch(`${baseUrl}/health`, {signal: AbortSignal.timeout(Math.min(1000, Math.max(1, deadline - Date.now())))});
      if (response.ok) {
        console.log('[lifecycle] ' + JSON.stringify({phase: 'health', pid: child.pid, status: response.status}));
        return;
      }
    } catch {}
    await delay(200);
  }
  throw new Error(`server health timeout: ${serverLog.slice(-30).join(" | ")}`);
}

async function stopServer() {
  const child = serverProcess;
  if (!child) return;
  // 종료 타이머는 이 자식만 소유하며 exit 때 해제한다. 다음 기동을 참조하지 않는다.
  child.verificationCleanup ??= createProcessCleanup({
    child, ports: Object.entries(child.verificationPorts).map(([kind, port]) => ({kind, port})),
    stopServer: owned => stopOwnedServer(owned, {graceMs: 5000, forceWaitMs: 5000}), assertPortClosed,
  });
  const result = await child.verificationCleanup();
  if (!serverShutdownResults.includes(result)) {
    serverShutdownResults.push(result);
    console.log('[lifecycle] ' + JSON.stringify({phase: 'cleanup', ...result}));
  }
  if (!result.normalShutdownPass) {
    child.verificationCleanupError ??= new Error(`VLM 종료/포트 확인 실패: ${result.stopCode}`);
    throw child.verificationCleanupError;
  }
  if (serverProcess === child) serverProcess = null;
}

async function finishVerification(primaryFailure) {
  const errors = primaryFailure ? [primaryFailure] : [];
  try { await stopServer(); }
  catch (error) { if (!errors.includes(error)) errors.push(error); }
  // 실패한 종료를 재시도하거나 정상으로 승격하지 않는다. 관측된 종료와 포트 확인은
  // 정상 종료 판정과 별개이며, 미관측 프로세스가 있으면 자료에 접근해 삭제하지 않는다.
  const safe = serverShutdownResults.every(result => result.archiveSafe) &&
    (!serverProcess || serverShutdownResults.some(result => result.pid === serverProcess.pid && result.archiveSafe));
  let artifactStatus = safe ? 'retained-for-failure' : 'retained-unsafe';
  if (safe && errors.length === 0) {
    try {
      fs.rmSync(workDir, {recursive: true, force: true});
      if (fs.existsSync(workDir)) throw new Error('VLM 임시 자료 삭제 후 부재 확인 실패');
      artifactStatus = 'removed';
    } catch (error) { artifactStatus = 'remove-failed'; errors.push(error); }
  }
  if (!safe && errors.length === 0) errors.push(new Error('VLM 자료 정리 안전성 미확인'));
  console.log('[lifecycle] ' + JSON.stringify({phase: 'artifacts', status: artifactStatus,
    shutdownConfirmed: safe, ...(artifactStatus === 'removed' ? {} : {retainedPath: workDir})}));
  // 실패 자료는 지정 임시 경로에 유지한다. 호출자가 원출력을 보존한 뒤 정리할 수 있다.
  if (errors.length) throw new AggregateError(errors, 'VLM 검사/정리 실패', {cause: primaryFailure || errors[0]});
}

function request(baseUrl, method, route, body) {
  return requestJsonText(baseUrl, method, route, body === undefined ? undefined : JSON.stringify(body));
}

async function requestJsonText(baseUrl, method, route, body) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body,
  });
  const text = await response.text();
  let json = {};
  try { json = JSON.parse(text); } catch {}
  return { status: response.status, text, json };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function read(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
