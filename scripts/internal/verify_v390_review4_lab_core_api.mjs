#!/usr/bin/env node
// 파일 용도: REVIEW4-53 LAB core API의 실제 HTTP mutation/readback/cleanup oracle을 검증한다.

import { retainedPostPath, checkWebRtcPackages, bundleDispatch, observeVlmRefusals, observeEvidenceAccess, observeDraftSelection, videoStarts, metadataWriteErrors, metadataShape, rejectedTrackerObservation, observeBundleAssets, observeResponse, captureOwnedOutput, finishOwnedApi } from "./managed_api_observations.mjs";
import { promisify } from "node:util";
import { spawn, execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const rawArgs = process.argv.slice(2);
if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`V390 REVIEW4 LAB core API verification

Usage:
  ./server.sh verify-v390-review4-lab-core-api [--http-base <url>] [--file <token>]

Checks analysis registry, tap metadata/diagnostics/images, report path guards, and VLM Ops contracts
with exact HTTP readback and cleanup. The command owns a throwaway local server by default and does
not perform external WHEP/TURN, UI, or long-run checks.
`);
}
const userMode=/^--(user-(?:media|cameras|people|rules|incidents|dashboard|access))-only$/.exec(rawArgs[0])?.[1];
assertKnownOptions(rawArgs, [...(userMode?[userMode+"-only"]:[]),"h", "help", "http-base", "file", "webrtc-va-metadata-only","safe-029-only","duration-screens-only","src-004-only"]);
const assetsOnly=rawArgs.includes("--safe-029-only");
const whepOnly=rawArgs.includes("--src-004-only");
const screensOnly=!!userMode || whepOnly || rawArgs.includes("--duration-screens-only");
const metadataOnly=assetsOnly || screensOnly || rawArgs.includes("--webrtc-va-metadata-only");
const diagnostic={plan:process.env.MEDIA_SERVER_METADATA_DIAGNOSTIC};
if(metadataOnly && (rawArgs.length!==1 || !/^[a-f0-9]{64}$/.test(diagnostic.plan??"") ||
   !process.env.MEDIA_SERVER_METADATA_ORIGINAL || process.env.MEDIA_SERVER_API_OBSERVATIONS!=="1"))
  throw Error("missing owned metadata diagnostic");

let httpBase = process.env.MEDIA_SERVER_VERIFY_LAB_CORE_HTTP_BASE || "";
let externalServerRequested = Boolean(process.env.MEDIA_SERVER_VERIFY_LAB_CORE_HTTP_BASE);
let fileToken = process.env.MEDIA_SERVER_VERIFY_LAB_CORE_FILE || "sample_h264.mp4";
for (let index = 0; index < rawArgs.length; index += 1) {
  const value = rawArgs[index];
  if (value === "--http-base") { httpBase = rawArgs[++index] || httpBase; externalServerRequested = true; }
  else if (value.startsWith("--http-base=")) { httpBase = value.slice("--http-base=".length) || httpBase; externalServerRequested = true; }
  else if (value === "--file") fileToken = rawArgs[++index] || fileToken;
  else if (value.startsWith("--file=")) fileToken = value.slice("--file=".length) || fileToken;
}

if (process.env.MEDIA_SERVER_API_OBSERVATIONS === "1" && externalServerRequested) {
  throw new Error("acceptance observations require the owned loopback server");
}
// 동일한 정적 선행 오류는 서버·포트·임시 저장소를 소유하기 전에 반환한다.
if(process.env.MEDIA_SERVER_API_OBSERVATIONS==="1"){
  try { checkWebRtcPackages(fs.readFileSync("CMakeLists.txt","utf8")); }
  catch(error){
    process.send?.({stage:"lab-package-rejected-before-acquisition",pid:process.pid});
    throw error;
  }
}
const suffix = `${Date.now()}${process.pid}`.slice(-9);
const profileId = `6${suffix.slice(-8)}`;
const ruleId = `7${suffix.slice(-8)}`;
const vaRuleId = `8${suffix.slice(-8)}`;
const vlmProfileId = `review4-${suffix}`;
const reportPath = path.join("/tmp", `media_server_review4_lab_core_${process.pid}.json`);
const reportMarker = `review4-lab-report-${suffix}`;
let tapId = "";
let managedServer = null;
let ownedPorts = [];
let reportCreated = false;
let ready = false;
let completed = false;
let output = Promise.resolve([]);
let eventInput;
const outsideReport = metadataOnly?"":fs.mkdtempSync(path.join(os.tmpdir(), "unlisted-report-"));
const unlisted = path.join(outsideReport, "unlisted.json");
let managedWorkDir = "";
const managedLogs = [];

if(metadataOnly){
  await diagnoseMetadata();
}else try {
  const reportBytes = Buffer.from(JSON.stringify({schema:"media-server.review4-lab-report.v1", marker:reportMarker}));
  fs.writeFileSync(reportPath, reportBytes, {mode:0o600,flag:"wx"});
  reportCreated = true;
  fs.writeFileSync(unlisted, JSON.stringify({marker:reportMarker}), {mode:0o600,flag:"wx"});
  const reportResolvedPath = fs.realpathSync(reportPath);
  await ensureServerReady();
  ready = true;
  if (managedServer && process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    // 같은 서버에서 변경 전 자산 요청과 이벤트 저장 관측을 얻고 정리 전에 원본을 로그에 결속한다.
    const build = process.env.MEDIA_SERVER_BUILD_DIR || "build-gst-onnx";
    const {stdout} = await promisify(execFile)("python3", ["-B", "scripts/internal/duration_observations.py",
      String(ownedPorts[0]), build, managedWorkDir]);
    const raw = fs.readFileSync(path.join(managedWorkDir, "duration-observations", "observed.json"));
    const hash = crypto.createHash("sha256").update(raw).digest("hex");
    assert(stdout.split(/\r?\n/).includes("duration-observations-sha256=" + hash), "observation digest differs");
    console.log(JSON.stringify({durationObservations:JSON.parse(raw),sha256:hash}));
    await observeCompaction(eventInput);
    const evidenceAccess=await observeEvidenceAccess(eventInput,(route,method)=>
      fetch(new URL(route,httpBase),{method,redirect:"error",signal:AbortSignal.timeout(10000)}));
    console.log(JSON.stringify({evidenceAccess}));
  }
  const capabilitiesResponse = await request("GET", "/lab/analysis/capabilities", undefined, 200);
  const capabilities = capabilitiesResponse.json;
  const trackingCategoriesBytes = extractJsonArrayMember(capabilitiesResponse.text, "trackingCategories");
  assert(Array.isArray(capabilities.detectors) && Array.isArray(capabilities.outputs), "LAB-001 detectors/outputs schema missing");
  assert(Array.isArray(capabilities.trackingCategories) && capabilities.trackingCategories.length === 10 &&
    capabilities.trackingCategories.every(item =>
      JSON.stringify(Object.keys(item)) === JSON.stringify([
        "value", "label", "hint", "group", "aliases", "labels", "displayLabels",
      ])) &&
    crypto.createHash("sha256").update(trackingCategoriesBytes).digest("hex") ===
      "5acfa1e522bc627763073d208b3b71be5c02f19f7ebfd6eadc2773ade5ed43fe",
  "LAB-001 trackingCategories ordered byte schema drift");

  const initialProfiles = (await request("GET", "/lab/analysis/profiles", undefined, 200)).json;
  assert(Array.isArray(initialProfiles.builtInProfiles) && Array.isArray(initialProfiles.profiles), "LAB-002 profiles schema missing");

  const initialRules = (await request("GET", "/lab/analysis/rules", undefined, 200)).json;
  assert(Array.isArray(initialRules.rules), "LAB-006 rules schema missing");

  const initialVaRules = (await request("GET", "/lab/analysis/va-rules", undefined, 200)).json;
  assert(Array.isArray(initialVaRules.vaRules), "LAB-010 vaRules schema missing");

  const createdProfile = await request("POST", "/lab/analysis/profiles", profilePayload(profileId, 5), 201);
  const duplicateProfile = await request("POST", "/lab/analysis/profiles", profilePayload(profileId, 5), 400);
  const profilesAfterCreate = (await request("GET", "/lab/analysis/profiles", undefined, 200)).json;
  assert(createdProfile.json?.profile?.id === profileId && duplicateProfile.status === 400 && profilesAfterCreate.profiles.some(item => item?.id === profileId), "LAB-003 profile create/validation/readback failed");

  const updatedProfile = await request("PUT", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, profilePayload(profileId, 7), 200);
  const invalidProfile = await request("PUT", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, profilePayload(`${profileId}-wrong`, 9), 400);
  const profileReadback = (await request("GET", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, undefined, 200)).json;
  assert(updatedProfile.json?.profile?.fps === 7 && invalidProfile.status === 400 && profileReadback.profile?.fps === 7, "LAB-004 profile update/validation/readback failed");

  const createdRule = await request("POST", "/lab/analysis/rules", rulePayload(ruleId, "created"), 201);
  const duplicateRule = await request("POST", "/lab/analysis/rules", rulePayload(ruleId, "duplicate"), 400);
  const rulesAfterCreate = (await request("GET", "/lab/analysis/rules", undefined, 200)).json;
  assert(createdRule.json?.rule?.id === ruleId && duplicateRule.status === 400 && rulesAfterCreate.rules.some(item => item?.id === ruleId), "LAB-007 rule create/validation/readback failed");

  const updatedRule = await request("PUT", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, rulePayload(ruleId, "updated"), 200);
  const invalidRule = await request("PUT", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, rulePayload(`${ruleId}-wrong`, "invalid"), 400);
  const ruleReadback = (await request("GET", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, undefined, 200)).json;
  assert(updatedRule.json?.rule?.name === "review4-updated" && invalidRule.status === 400 && ruleReadback.rule?.name === "review4-updated", "LAB-008 rule update/validation/readback failed");

  const createdVaRule = await request("POST", "/lab/analysis/va-rules", vaRulePayload(vaRuleId, profileId, ruleId, 10), 201);
  const duplicateVaRule = await request("POST", "/lab/analysis/va-rules", vaRulePayload(vaRuleId, profileId, ruleId, 10), 400);
  const vaRulesAfterCreate = (await request("GET", "/lab/analysis/va-rules", undefined, 200)).json;
  assert(createdVaRule.json?.vaRule?.id === vaRuleId && duplicateVaRule.status === 400 && vaRulesAfterCreate.vaRules.some(item => item?.id === vaRuleId), "LAB-011 vaRule create/validation/readback failed");

  const acceptedVaRule = vaRulePayload(vaRuleId, profileId, ruleId, 20);
  const updatedVaRule = await request("PUT", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, acceptedVaRule, 200);
  const invalidVaRule = await request("PUT", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, vaRulePayload(`${vaRuleId}-wrong`, profileId, ruleId, 30), 400);
  const vaRuleReadback = (await request("GET", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, undefined, 200)).json;
  assert(updatedVaRule.json?.vaRule?.priority === 20 && invalidVaRule.status === 400 && vaRuleReadback.vaRule?.priority === 20, "LAB-012 vaRule update/validation/readback failed");

  if (managedServer && process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    // 기존 기동의 소유 VA Rule과 같은 입력에서 추적 조합만 바꾸고 재조회한다.
    const input=structuredClone(acceptedVaRule);
    input.analysis.trackingPolicy={tracker:"none",reid:"assist"};
    const route="/lab/analysis/va-rules/"+encodeURIComponent(vaRuleId);
    const refused=await request("PUT",route,input,400);
    const readback=await request("GET",route,undefined,200);
    console.log(JSON.stringify({rejectedTracker:rejectedTrackerObservation(
      vaRuleId,acceptedVaRule,vaRuleReadback.vaRule,input,refused,readback.json.vaRule)}));
  }

  const tapListBefore = (await request("GET", "/lab/analysis/taps", undefined, 200)).json;
  assert(Array.isArray(tapListBefore.taps), "LAB-017 tap list schema missing");

  // 일반 파일 스트림은 명시 tap이 존재하기 전에 독립 요청한다.
  if (eventInput) await readSseMetadata(`/lab/analysis/metadata/stream?file=${encodeURIComponent(fileToken)}&va=1&intervalMs=100&maxMessages=30&streamMaxDurationMs=7000`);
  const createdTap = (await request("POST", `/lab/analysis/taps?file=${encodeURIComponent(fileToken)}&va=1`, undefined, 200)).json;
  tapId = String(createdTap.tapId || "");
  const tapListAfterCreate = (await request("GET", "/lab/analysis/taps", undefined, 200)).json;
  assert(Boolean(tapId) && tapListAfterCreate.taps.some(item => item?.tapId === tapId), "LAB-018 tap create/source/readback failed");

  const listedTap = tapListAfterCreate.taps.find(item => item.tapId === tapId);
  assert(createdTap.streamKey && listedTap.streamKey === createdTap.streamKey &&
    createdTap.reuseKey && listedTap.reuseKey === createdTap.reuseKey && listedTap.refCount > 0,
    "LAB-018 created tap source and analysis binding differs");
  if (eventInput) console.log(JSON.stringify({tapId,refCount:listedTap.refCount,
    streamSha256:crypto.createHash("sha256").update(listedTap.streamKey).digest("hex"),
    reuseSha256:crypto.createHash("sha256").update(listedTap.reuseKey).digest("hex")}));

  const metadata = await waitForTapMetadata(tapId);
  assert(metadata.tapId === tapId && metadata.hasResult === true && Number.isFinite(Number(metadata.result?.pts)) && Array.isArray(metadata.result?.detections), "LAB-021 tap metadata authoritative readback failed");

  const streamMetadata = await readSseMetadata(`/lab/analysis/taps/${encodeURIComponent(tapId)}/metadata/stream`);
  assert(streamMetadata.schema === "media-server.va.runtime-metadata.v1" && Array.isArray(streamMetadata.tracks) && Array.isArray(streamMetadata.events), "LAB-020 tap metadata stream independent SSE readback failed");

  const ptsMs = Math.trunc(Number(metadata.result.pts) / 1_000_000);
  const bbox = (await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/bbox-diagnostics?ptsMs=${ptsMs}&toleranceMs=1200`, undefined, 200)).json;
  assert(bbox.schema === "media-server.lab.bbox-diagnostics.v1" && bbox.tapId === tapId && bbox.matched === true && Array.isArray(bbox.detectorDetections) && !/(credential|rawFrameBytes)/i.test(JSON.stringify(bbox)), "LAB-022 bbox diagnostics PTS/redaction readback failed");

  const stateDump = (await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/state-dump`, undefined, 200)).json;
  assert(stateDump.tapId === tapId && stateDump.analyticsState && typeof stateDump.analyticsState === "object" && !/(credential|sourceUrl|rawFrameBytes)/i.test(JSON.stringify(stateDump)), "LAB-023 tap state dump authoritative/redacted readback failed");

  const metricsDump = (await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/metrics-dump`, undefined, 200)).json;
  assert(metricsDump.tapId === tapId && metricsDump.tapState && typeof metricsDump.tapState === "object" && Object.hasOwn(metricsDump, "metricsReport"), "LAB-024 tap metrics dump authoritative readback failed");

  const events = (await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/events`, undefined, 200)).json;
  assert(events.tapId === tapId && Array.isArray(events.events) && events.result && typeof events.result === "object", "LAB-025 tap event evaluation readback failed");

  const snapshot = await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/snapshot.jpg?quality=70`, undefined, 200);
  assert(snapshot.contentType.startsWith("image/jpeg") && snapshot.byteLength > 0, "LAB-026 tap snapshot JPEG readback failed");

  const overlay = await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}/overlay.jpg?quality=70`, undefined, 200);
  assert(overlay.contentType.startsWith("image/jpeg") && overlay.byteLength > 0, "LAB-027 tap overlay JPEG readback failed");

  const labFiles = (await request("GET", "/lab/files", undefined, 200)).json;
  assert(Array.isArray(labFiles.files) && Array.isArray(labFiles.imageFiles) && Array.isArray(labFiles.assetImages), "LAB-032 lab files authoritative inventory readback failed");

  await verifyGlobalAnalysisEndpoints();

  const labReports = (await request("GET", "/lab/reports", undefined, 200)).json;
  assert(Array.isArray(labReports.reports) && labReports.reports.some(item => item?.path === reportResolvedPath && Number(item?.sizeBytes) > 0), "LAB-033 lab reports authoritative inventory readback failed");

  const reportContent = (await request("GET", `/lab/reports/content?path=${encodeURIComponent(reportPath)}`, undefined, 200)).json;
  const rejectedReportPath = await request("GET", `/lab/reports/content?path=${encodeURIComponent(unlisted)}`, undefined, 400);
  assert(reportContent.path === reportResolvedPath && String(reportContent.content || "").includes(reportMarker) && rejectedReportPath.status === 400, "LAB-034 lab report content/path guard readback failed");

  if (managedServer && process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    // 임시 경로와 본문 대신 서버가 실제로 나열하고 읽은 소유 파일의 지문만 남긴다.
    const row = labReports.reports.find(item => item.path === reportResolvedPath);
    const hash = data => crypto.createHash("sha256").update(data).digest("hex");
    const original = fs.readFileSync(reportResolvedPath);
    assert(original.equals(reportBytes), "owned report changed during readback");
    assert(row.kind === "artifact" && reportContent.kind === row.kind && labReports.reports.filter(item =>
      item.path === reportResolvedPath).length === 1, "wrong report kind or duplicate fixture");
    const reportReadback = {fixture:hash(reportResolvedPath),listed:hash(row.path),index:labReports.reports.indexOf(row),body:hash(reportContent.path),
      bytes:row.sizeBytes,expected:hash(original),actual:hash(reportContent.content),outside:hash(unlisted)};
    assert(row.sizeBytes === original.length && reportReadback.actual === reportReadback.expected,
      "returned report differs from the owned fixture");
    console.log(JSON.stringify({reportReadback}));
  }

  const dryRun = (await request("GET", "/ops/api/vlm/install-connection/dry-run?hardwareClass=local-standard&privacyMode=local-only&cloudOptIn=not-acknowledged&runtimeReadiness=ready", undefined, 200)).json;
  assert(dryRun.sourceRecommendation?.schema === "media-server.vlm-recommendation.v1" && dryRun.pcCapability?.hardwareClass === "local-standard" && dryRun.decision?.status === "ready-for-user-selection" && dryRun.options.some(item => item?.selectable === true && item?.impact?.resourceEstimate), "LAB-036 VLM recommendation decision/resource readback failed");
  const invalidDryRun = await request("GET", "/ops/api/vlm/install-connection/dry-run?hardwareClass=invalid", undefined, 400);
  assert(dryRun.schema === "media-server.vlm-install-connection-dry-run.v1" && dryRun.contractInvariants?.installPerformed === false && dryRun.contractInvariants?.connectionPerformed === false && invalidDryRun.status === 400, "LAB-037 VLM install/connection dry-run contract readback failed");

  const createdVlmProfile = await request("POST", "/ops/api/vlm/profiles", vlmProfilePayload(vlmProfileId, "created"), 201);
  const invalidVlmProfile = await request("PUT", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, {...vlmProfilePayload(vlmProfileId, "invalid"), schema:"invalid"}, 400);
  const updatedVlmProfile = await request("PUT", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, vlmProfilePayload(vlmProfileId, "updated"), 200);
  const vlmProfileReadback = (await request("GET", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, undefined, 200)).json;
  assert(createdVlmProfile.json?.vlmProfile?.id === vlmProfileId && invalidVlmProfile.status === 400 && updatedVlmProfile.json?.vlmProfile?.activation?.disabledReason === "review4-updated" && vlmProfileReadback.vlmProfile?.schema === "media-server.vlm-profile.v1", "LAB-038 VLM profile create/validation/update/readback failed");

  const cloudBlocked = (await request("GET", "/ops/api/vlm/install-connection/dry-run?hardwareClass=local-standard&privacyMode=cloud-allowed&cloudOptIn=not-acknowledged&runtimeReadiness=ready", undefined, 200)).json;
  assert(dryRun.privacyTransferGuard?.schema === "media-server.vlm-privacy-transfer-guard.v1" && dryRun.privacyTransferGuard?.gate?.status === "pass" && cloudBlocked.privacyTransferGuard?.gate?.status === "blocked" && cloudBlocked.privacyTransferGuard?.gate?.providerCallAllowed === false, "LAB-042 VLM privacy transfer guard local/cloud readback failed");

  if(eventInput)await observeVlmRefusals(request,vlmProfilePayload(vlmProfileId,"updated"));
  const summaryReview = (await request("GET", "/ops/api/events/reviews?q=review4", undefined, 200)).json;
  assert(summaryReview.memorySearch?.vlmSummaryCandidateReview?.sourceCandidateReport?.schema === "media-server.vlm-summary-search-candidates.v1" && Array.isArray(summaryReview.memorySearch.vlmSummaryCandidateReview.sourceCandidateReport.candidates), "LAB-043 VLM summary search candidate HTTP readback failed");

  if (eventInput) {
    // 같은 출처의 두 사건에서 검색어만 바꿔 각 요약과 사건 ID의 대응 및 제외를 대조한다.
    const readReview = async q => (await request("GET", "/ops/api/events/reviews?q="+q, undefined, 200))
      .json.memorySearch.vlmSummaryCandidateReview;
    const reviews = [summaryReview.memorySearch.vlmSummaryCandidateReview,
      await readReview("orchard"),await readReview("unmatchedterm")];
    for (const [index,review] of reviews.entries()) {
      const report = review.sourceCandidateReport;
      const expected = eventInput.rows[index] ? [eventInput.rows[index].eventId] : [];
      const actual = report.candidates.map(item => item.eventId);
      const inputs = fs.readFileSync(path.join(managedWorkDir,"events.vlm-observations.jsonl"),"utf8")
        .trim().split(/\r?\n/).map(line => JSON.parse(line));
      assert(inputs.length === 2 && inputs.every((item,i) => item.eventId === eventInput.rows[i].eventId &&
        item.summary === ["review4","orchard"][i]) && review.query === ["review4","orchard","unmatchedterm"][index],
        "LAB-043 source or query differs");
      const candidates = inputs.map(item => ({eventId:item.eventId,exactTerm:item.summary === review.query,
        included:actual.includes(item.eventId)}));
      console.log(JSON.stringify({query:review.query,expected,actual,candidates,terms:report.queryTerms,contract:report.contract}));
      assert(review.opsOnly === true && report.correlationKey === "eventId" && report.fileExists &&
        report.searchMode === "sidecar-summary-token-candidate" && report.skippedCorruptLines === 0 &&
        report.matchedCandidates === expected.length && JSON.stringify(actual) === JSON.stringify(expected) &&
        ["runtimeVlmCallPerformed","cloudProviderApiCalled","autoRuleApplied","viewerClientExposureAdded",
          "eventRecordSchemaChanged","eventPostPayloadChanged","rtspOrWebrtcMediaPathChanged",
          "webrtcDataChannelSchemaChanged","sseMetadataSchemaChanged","wsMetadataSchemaChanged"]
          .every(key => report.contract[key] === false && review.contract[key] === false),
        "LAB-043 summary inclusion, exclusion or read-only contract differs");
    }
  }

  const readSuggestions=async()=> (await request("GET", "/ops/api/vlm/rule-suggestion-drafts?limit=5", undefined, 200)).json;
  const {body:suggestionWorkflow,draftSelection}=eventInput ? await observeDraftSelection(eventInput,readSuggestions) :
    {body:await readSuggestions()};
  if(draftSelection)console.log(JSON.stringify({draftSelection}));
  assert(suggestionWorkflow.sourceCandidateReport?.schema === "media-server.vlm-rule-suggestion-candidates.v1" && Array.isArray(suggestionWorkflow.sourceCandidateReport.candidates) && suggestionWorkflow.workflowContract?.ruleRegistryWritePerformed === false && suggestionWorkflow.workflowContract?.autoRuleApplied === false, "LAB-044 VLM rule suggestion candidate HTTP readback failed");

  await request("DELETE", `/lab/analysis/taps/${encodeURIComponent(tapId)}`, undefined, 200);
  const deletedTapReadback = await request("GET", `/lab/analysis/taps/${encodeURIComponent(tapId)}`, undefined, 404);
  const tapListAfterDelete = (await request("GET", "/lab/analysis/taps", undefined, 200)).json;
  assert(deletedTapReadback.status === 404 && !tapListAfterDelete.taps.some(item => item?.tapId === tapId), "LAB-019 tap detach/cleanup readback failed");
  tapId = "";
  if (eventInput) await observeSelectedTap();

  await request("DELETE", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, undefined, 200);
  const deletedVlmProfile = await request("GET", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, undefined, 404);
  const vlmProfilesAfterDelete = (await request("GET", "/ops/api/vlm/profiles", undefined, 200)).json;
  assert(deletedVlmProfile.status === 404 && !vlmProfilesAfterDelete.profiles.some(item => item?.id === vlmProfileId), "LAB-038 VLM profile delete/cleanup readback failed");

  await request("DELETE", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, undefined, 200);
  const deletedVaRule = await request("GET", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, undefined, 404);
  const vaRulesAfterDelete = (await request("GET", "/lab/analysis/va-rules", undefined, 200)).json;
  assert(deletedVaRule.status === 404 && !vaRulesAfterDelete.vaRules.some(item => item?.id === vaRuleId), "LAB-013 vaRule delete/cleanup readback failed");

  await request("DELETE", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, undefined, 200);
  const deletedRule = await request("GET", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, undefined, 404);
  const rulesAfterDelete = (await request("GET", "/lab/analysis/rules", undefined, 200)).json;
  assert(deletedRule.status === 404 && !rulesAfterDelete.rules.some(item => item?.id === ruleId), "LAB-009 rule delete/cleanup readback failed");

  await request("DELETE", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, undefined, 200);
  const deletedProfile = await request("GET", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, undefined, 404);
  const profilesAfterDelete = (await request("GET", "/lab/analysis/profiles", undefined, 200)).json;
  assert(deletedProfile.status === 404 && !profilesAfterDelete.profiles.some(item => item?.id === profileId), "LAB-005 profile delete/cleanup readback failed");

  if (managedServer && process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    // 이미 소유한 동일 서버·파일에서만 검사한다. 정적 자산 기준과 Tap 검사를 먼저 끝낸다.
    const {stdout}=await promisify(execFile)("python3",["-B","scripts/internal/duration_observations.py",
      "codec-session",httpBase,"file="+encodeURIComponent(fileToken),"10",""]);
    const [owner,detail]=stdout.trimEnd().split("\n");
    const signaling=JSON.parse(detail);
    assert(signaling.ownerSha256===owner && !signaling.errors.length, "generic WebRTC ownership differs");
    console.log(JSON.stringify({signaling}));
    // 다른 서버의 기본 포트·저장소를 사용하지 않는다. 실제 표본과 복구 결과는 이 게이트에 봉인한다.
    const storage=(await request("GET","/lab/analysis/event-storage/status",undefined,200)).json;
    for(const [file,local] of [[storage.activePath||storage.path,"events.jsonl"],
        [storage.snapshotHook?.directory,"snapshots"],[storage.clipHook?.directory,"clips"]]){
      assert(file && path.resolve(file)===path.join(managedWorkDir,local),"unowned reliability fixture path");
    }
    const command="verify-v320-source-reliability-runtime-sample";
    const before=crypto.createHash("sha256").update(fs.readFileSync(path.join(managedWorkDir,"events.jsonl"))).digest("hex");
    try{
      const sample=await promisify(execFile)("./server.sh",[command,"--http-base",httpBase]);
      assert(before===crypto.createHash("sha256").update(fs.readFileSync(path.join(managedWorkDir,"events.jsonl"))).digest("hex"),
        "reliability fixture not restored");
      console.log(JSON.stringify({command,exit:0,signal:null,stdout:sample.stdout,stderr:sample.stderr,before}));
    }catch(error){
      console.error(JSON.stringify({command,exit:error.code,signal:error.signal,stdout:error.stdout,stderr:error.stderr}));
      throw error;
    }
    const handoff=await observeMediaTransports();
    await observeOwnedPlayback(handoff);

  }
  completed = true;
} catch (error) {
  console.error("LAB first failure", error);
  throw error;
} finally {
  if (ready) {
    if (tapId) await request("DELETE", `/lab/analysis/taps/${encodeURIComponent(tapId)}`, undefined, [200, 404], true);
    await request("DELETE", `/ops/api/vlm/profiles/${encodeURIComponent(vlmProfileId)}`, undefined, [200, 404], true);
    await request("DELETE", `/lab/analysis/va-rules/${encodeURIComponent(vaRuleId)}`, undefined, [200, 404], true);
    await request("DELETE", `/lab/analysis/rules/${encodeURIComponent(ruleId)}`, undefined, [200, 404], true);
    await request("DELETE", `/lab/analysis/profiles/${encodeURIComponent(profileId)}`, undefined, [200, 404], true);
  }
  await finishOwnedApi(managedServer, ownedPorts, 3000, output);
  fs.rmSync(outsideReport, {recursive:true,force:true});
  if (reportCreated) fs.rmSync(reportPath, {force:true});
  if (!completed && eventInput) console.error("retained failed LAB observations",managedWorkDir);
  else if (managedWorkDir) fs.rmSync(managedWorkDir, {recursive:true,force:true});
  if (completed) console.log("[pass] V390 REVIEW4 LAB core API contracts");
}

// 두 합성 사건은 격리 서버의 입력이다. 압축·조회·삭제 결과는 실제 API와 디스크 양쪽에서 읽는다.
function seedEvents(dir) {
  const active = path.join(dir,"events.jsonl");
  const snapshots = path.join(dir,"snapshots");
  fs.mkdirSync(snapshots);
  const now = Date.now();
  const rows = [1,2].map(trackId => {
    const eventId = "compaction-" + suffix + "-" + trackId;
    const snapshotPath = path.join(snapshots,eventId + ".ppm");
    fs.writeFileSync(snapshotPath,"P3\n1 1\n255\n255 0 0\n",{flag:"wx",mode:0o600});
    return {schema:"media-server.va.event-record.v1",eventId,eventType:"intrusion-dwell",
      streamId:"test",channelId:"test",trackId,classId:0,className:"person",startTime:now-3000,
      updateTime:now,endTime:0,status:"active",zoneId:"zone-a",lineId:"",scenarioName:"test",
      scenarioPhase:"dwell",confidence:0.92,snapshotPath,clipPath:"",preEventMs:0,postEventMs:0,
      metadata:{schema:"media-server.va.event-record.metadata.v1"}};
  });
  fs.writeFileSync(active,rows.map(row => JSON.stringify(row) + "\n").join(""),{flag:"wx",mode:0o600});
  // 기존 후보 계약의 수동 초안과 자동 적용 제외 입력을 같은 두 검색 사건에 결속한다.
  const candidate={kind:"line-crossing",candidateId:"line-crossing-manual-review",targetRoute:"/ops/rules",
    suggestedAction:"manual-save-in-ops-rules",manualReviewRequired:true,autoApply:false,
    draftRule:{eventType:"line-crossing",regionType:"line",direction:"forward",classes:["person"],minConfidence:0.55}};
  const observations = rows.map(({eventId},index) => ({
    ruleSuggestion:index ? {...candidate,autoApply:true} : candidate,
    schema:"media-server.vlm-observation.v1",eventId,observationId:"observation-"+index,
    sourceId:"test",privacyMode:"local-only",summary:index ? "orchard" : "review4",
  }));
  fs.writeFileSync(path.join(dir,"events.vlm-observations.jsonl"),
    observations.map(row => JSON.stringify(row)+"\n").join(""),{flag:"wx",mode:0o600});
  return {active,rows};
}

async function observeCompaction({active,rows}) {
  const base = "/lab/analysis/events/records";
  const list = base + "/compactions";
  const read = async route => (await request("GET",route,undefined,200)).json;
  const sha = file => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  const originals = () => [active,...rows.map(row => row.snapshotPath)].map(sha);
  const before = originals();
  const policy = (await read("/lab/analysis/event-storage/status")).evidencePolicy.deletePolicy;
  assert(policy.compactionDelete === true && policy.evidenceFileDelete === false &&
    policy.evidenceFileDeletePermission === "blocked-for-all-roles","unexpected deletion policy");
  const ids = rows.map(row => row.eventId);
  const selected = ids[0];
  const compact = (await request("POST",base+"/compact?eventId="+selected+"&limit=10",undefined,200)).json;
  assert(compact.schema === "media-server.va.event-record-compaction.v1" && compact.retainedRecords === 1,
    "compaction must retain only the selected event");
  const file = fs.realpathSync(compact.compactedPath);
  assert(file.startsWith(fs.realpathSync(managedWorkDir)+path.sep),"foreign compaction file");
  const name = path.basename(file);
  const listed = await read(list);
  assert(listed.schema === "media-server.va.event-record-compacted-list.v1" &&
    listed.files.length === 1 && listed.files[0].fileName === name,"compaction list differs");
  const route = list+"/"+encodeURIComponent(name);
  const text = (await request("GET",route,undefined,200)).text;
  const records = text.trim().split(/\r?\n/).map(line => JSON.parse(line));
  assert(text === fs.readFileSync(file,"utf8") && records.length === 1 && records[0].eventId === selected,
    "compaction disk and HTTP selection differ");
  const compactSha256 = sha(file);
  const removed = (await request("DELETE",route,undefined,200)).json;
  const remaining = await read(list);
  const retained = (await read(base+"?limit=10&evidence=any&includeArchives=1")).records.map(row => row.eventId);
  const after = originals();
  console.log(JSON.stringify({selected,ids,name,compactSha256,removed:removed.fileName,
    remaining:remaining.files.map(item => item.fileName),retained,before,after,policy}));
  assert(removed.schema === "media-server.va.event-record-compacted-delete.v1" &&
    removed.deleted === true && removed.fileName === name && !fs.existsSync(file) &&
    remaining.files.length === 0 && retained.length === ids.length && ids.every(id => retained.includes(id)) &&
    before.every((hash,index) => hash === after[index]),"compaction removal or original preservation failed");
}

function profilePayload(id, fps) {
  return {id, enabled:true, detector:"dummy", fps, maxQueue:1, trackingClasses:["person"], analysis:{classes:["person"]}};
}

function rulePayload(id, revision) {
  return {id, name:`review4-${revision}`, enabled:true, ruleKind:"basic", analysis:{classes:["person"],trackingPolicy:{tracker:"lite",reid:"off"}}, event:{type:"presence",region:{type:"polygon",points:[{x:0.1,y:0.1},{x:0.9,y:0.1},{x:0.9,y:0.9}]}}};
}

function vaRulePayload(id, profileIdValue, ruleIdValue, priority) {
  return {id, name:`review4-${id}`, enabled:true, priority, source:{kind:"file",file:fileToken}, analysis:{profileId:profileIdValue,classes:["person"],trackingPolicy:{tracker:"lite",reid:"off"}}, templateStart:{ruleId:ruleIdValue}, event:rulePayload(ruleIdValue,"va").event};
}

function vlmProfilePayload(id, revision) {
  return {
    schema:"media-server.vlm-profile.v1", id, selectedOptionId:"local-qwen3-vl-8b",
    provider:"user-supplied-local-runtime", model:"Qwen/Qwen3-VL-8B-Instruct", runtime:"not-configured",
    privacyMode:"local-only", cloudOptInAcknowledged:false,
    promptProfile:{id:"event-review-default",version:"v1",language:"ko-en"},
    evaluation:{candidateId:"",expectedCatalogRevision:"",expectedProvenanceDigest:""},
    activation:{enabled:false,status:"disabled",fallbackProfileId:"",disabledReason:`review4-${revision}`},
    runtimeContract:{schema:"media-server.vlm-runtime-opt-in-contract.v1",targetStep:"V210-S01",mode:"disabled",status:"disabled",defaultEnabled:false,operatorOptInRequired:true,operatorOptInAcknowledged:false,runtimeCallAllowed:false,providerCallAllowed:false,providerFieldSmokeRequired:false,sideEffects:falseInvariantSet({modelArtifactDownloaded:false,modelArtifactBundled:false})},
    sourceStep:"V390-REVIEW4-53",storageScope:"profile-storage-only",contractInvariants:falseInvariantSet(),
  };
}

function falseInvariantSet(extra = {}) {
  return {runtimeVlmCallPerformed:false,sidecarStored:false,cloudProviderApiCalled:false,credentialStored:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false,viewerClientExposureAdded:false,...extra};
}

async function request(method, path, body, expectedStatus, bestEffort = false) {
  try {
    const response = await fetch(new URL(path, httpBase), {method, headers:body === undefined ? {} : {"Content-Type":"application/json"}, body:body === undefined ? undefined : JSON.stringify(body)});
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (managedServer) observeResponse(method, path, response.status, bytes,
      {mime:response.headers.get("content-type"),role:"development-off",request:body});
    const text = new TextDecoder().decode(bytes);
    let json = {};
    try { json = JSON.parse(text); } catch {}
    const expected = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
    if (!expected.includes(response.status)) throw new Error(`${method} ${path}: expected ${expected.join("/")}, got ${response.status}: ${text.slice(0,240)}`);
    return {status:response.status,text,json,byteLength:bytes.byteLength,contentType:response.headers.get("content-type") || ""};
  } catch (error) {
    if (bestEffort) return {status:0,text:"",json:{}};
    throw error;
  }
}

async function waitForTapMetadata(id) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const response = await request("GET", `/lab/analysis/taps/${encodeURIComponent(id)}/metadata`, undefined, 200);
    if (response.json?.hasResult === true && response.json?.result) return response.json;
    await delay(100);
  }
  throw new Error(`LAB-021 tap metadata result timeout: ${id}`);
}

async function verifyGlobalAnalysisEndpoints() {
  const metadata = (await request("GET", "/lab/analysis/metadata", undefined, 200)).json;
  assert(metadata.schema === "media-server.lab.analysis-metadata.v1" && metadata.activeTaps >= 1 && Array.isArray(metadata.taps), "LAB-028 global metadata schema/readback failed");

  const bbox = (await request("GET", "/lab/analysis/bbox-diagnostics", undefined, 200)).json;
  assert(bbox.schema === "media-server.lab.bbox-diagnostics-collection.v1" && Array.isArray(bbox.diagnostics) && !/(credential|sourceUrl|rawFrameBytes)/i.test(JSON.stringify(bbox)), "LAB-029 global bbox diagnostics schema/redaction failed");

  const state = (await request("GET", "/lab/analysis/state-dump", undefined, 200)).json;
  assert(state.schema === "media-server.lab.analysis-state-dump.v1" && Array.isArray(state.states) && !/(credential|sourceUrl|rawFrameBytes)/i.test(JSON.stringify(state)), "LAB-030 global state dump schema/redaction failed");

  const metrics = (await request("GET", "/lab/analysis/metrics-dump", undefined, 200)).json;
  assert(metrics.schema === "media-server.lab.analysis-metrics-dump.v1" && Array.isArray(metrics.metrics), "LAB-031 global metrics dump schema/readback failed");
}

// 기존 파일 탭을 반환한 뒤 저장한 규칙으로 새 탭을 만든다. 실패와 정적 읽기의 영향도 같은 서버에서 대조한다.
async function observeSelectedTap() {
  const base = "/lab/analysis/taps";
  const read = async route => (await request("GET",route,undefined,200)).json;
  const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
  const registry = () => digest(fs.readFileSync(path.join(managedWorkDir,"analysis.json")));
  const original = registry();
  const missing = "missing-" + suffix;
  const rejected = await request("POST",base+"?vaRule="+missing,undefined,400);
  const empty = await read(base);
  assert(rejected.json.error === "vaRule not found: "+missing && empty.activeTaps === 0 && empty.taps.length === 0 &&
    registry() === original,"LAB-018 failed creation changed state");
  const selected = (await read("/lab/analysis/va-rules/"+vaRuleId)).vaRule;
  assert(selected.id === vaRuleId && selected.source.file === fileToken && selected.analysis.profileId === profileId,
    "LAB-018 selected rule input differs");
  const created = (await request("POST",base+"?vaRule="+vaRuleId,undefined,200)).json;
  tapId = created.tapId;
  assert(typeof tapId === "string" && tapId.length > 0,"LAB-018 no selected tap");
  const route = base+"/"+encodeURIComponent(tapId);
  const metadata = await waitForTapMetadata(tapId);
  assert(metadata.tapId === tapId && metadata.hasResult === true,"LAB-018 selected metadata absent");
  const state = async () => {
    const list = await read(base);
    const {tap} = await read(route);
    assert(list.activeTaps === 1 && list.taps.length === 1 && [list.taps[0],tap].every(item =>
      item.tapId === tapId && item.streamKey === created.streamKey && item.reuseKey === created.reuseKey &&
      item.refCount === 1 && item.profileSelection.ruleId === vaRuleId && item.profileSelection.priority === 20 &&
      item.targetFps === 7),"LAB-018 selected rule or detail differs");
    const runtime = await read("/lab/runtime/status");
    const counts = {};
    for (const [object,keys] of [[runtime.sessionManager,["activeSessions","resourceActiveSessions","resourceActiveStreams",
      "registryActiveStreams","activeAnalysisTaps"]],[runtime.debugCounters,["rtspEgressSessionCreatedCount",
      "rtspEgressSessionDestroyedCount","analysisTapCreatedCount","analysisTapAttachedCount","analysisTapDetachedCount"]],
      [runtime.webrtcHttp,["egressSessions","publishSessions"]]]) {
      for (const key of keys) {
        assert(Number.isSafeInteger(object[key]) && object[key] >= 0,"missing runtime counter "+key);
        counts[key] = object[key];
      }
    }
    const documents = [];
    for (const kind of ["profiles","rules","va-rules"]) {
      documents.push(digest(JSON.stringify(await read("/lab/analysis/"+kind))));
    }
    return {tapId,vaRuleId,profileId,selection:tap.profileSelection,fps:tap.targetFps,refs:tap.refCount,
      stream:digest(tap.streamKey),reuse:digest(tap.reuseKey),documents,registry:registry(),counts};
  };
  const stream = () => readSseMetadata(route + "/metadata/stream");
  const project = row => ({metadata:metadataShape(row),frameId:row.frameId,pts:row.pts,
    stream:digest(row.streamId),schema:row.schema});
  const first = project(await stream());
  // 같은 탭의 번들 요청을 공유하고 프로필, 사건 원장과 소유 sidecar의 변경을 따로 확인한다.
  const vlmState=async()=>{
    const profile=(await read("/ops/api/vlm/profiles/"+vlmProfileId)).vlmProfile;
    const scoped=fs.readdirSync(managedWorkDir).filter(n=>/^(?:events\.jsonl|.*(?:vlm|sidecar))/i.test(n))
      .sort().map(n=>path.join(managedWorkDir,n)).filter(p=>fs.lstatSync(p).isFile());
    return {id:profile.id,profile:digest(JSON.stringify(profile)),files:scoped.map(p=>digest(fs.readFileSync(p))),
      registry:registry(),runtime:profile.runtimeContract};
  };
  const prior=await vlmState();
  const before = await state();
  const requests = await observeBundleAssets(httpBase,process.cwd());
  const after = await state();
  const returnedProfile=await vlmState();
  console.log(JSON.stringify({vlmBundle:{prior,requests,returnedProfile,dispatch:bundleDispatch(process.cwd())}}));
  assert(JSON.stringify(prior)===JSON.stringify(returnedProfile),"VLM state changed during bundle requests");
  const last = project(await stream());
  console.log(JSON.stringify({activeTapAssets:{before,requests,after,first,last}}));
  assert(requests === 12 && before.registry === original && JSON.stringify(before) === JSON.stringify(after),
    "LAB-020 asset request changed active state");
  await request("DELETE",route,undefined,200);
  await request("GET",route,undefined,404);
  const returned = await read(base);
  assert(returned.activeTaps === 0 && returned.taps.length === 0 && registry() === original,
    "LAB-019 selected tap was not returned independently");
  tapId = "";
}

// 자식이 시작 시 tap을 정리하므로 격리 서버의 기존 작업이 모두 반환된 뒤에만 호출한다.
// 공식 LAB의 격리 서버를 공유한다. 디코더·프로브·규칙 대조를 별도 서버나 브라우저 없이 수행한다.
async function observeOwnedPlayback(handoff) {
  const server=managedServer;
  const [httpPort,rtspPort]=ownedPorts;
  const {observeReviewRtsp}=await import("../../test/vms/events_browser.mjs");
  const reader={get:async (url,options)=>{
    assert(new URL(url).origin===httpBase,"outside owned RTSP server");
    const res=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(options.timeout)});
    return {status:()=>res.status,json:()=>res.json(),body:async()=>Buffer.from(await res.arrayBuffer())};
  }};
  const sample=await observeReviewRtsp(reader,{rtspPort,httpBase,handoff,pid:server.pid,
    alive:()=>managedServer===server && server.exitCode===null && server.signalCode===null},"lab",
    (phase,result)=>console.error(JSON.stringify({phase,result})));
  console.log(JSON.stringify({playback:{httpPort,rtspPort,sample}}));
  const run=async (cmd,args,env={})=>{
    try{
      const {stdout,stderr}=await promisify(execFile)("./server.sh",[cmd,...args],{env:{...process.env,...env}});
      return {command:cmd,args,httpPort,rtspPort,stdout,stderr,exit:0};
    }catch(e){
      console.error(JSON.stringify({command:cmd,args,exit:e.code,signal:e.signal,stdout:e.stdout,stderr:e.stderr}));
      throw e;
    }
  };
  console.log(JSON.stringify(await run("verify-codecs",["--owned-rtsp",String(rtspPort)])));
  const state=async()=>Promise.all(["rules","taps"].map(async key=>{
    const list=(await request("GET","/lab/analysis/"+key,undefined,200)).json[key];
    return list.map(item=>key==="rules"?item.id:item.tapId).sort();
  }));
  const before=await state();
  assert(before.every(list=>list.length===0),"nonempty tracking fixture");
  const line=await run("verify-va-events",[],{MEDIA_SERVER_VERIFY_VA_HTTP_BASE:httpBase,
    MEDIA_SERVER_VERIFY_VA_EVENTS_FILE:"imports/va_tracking_event_1280x720_30fps_h264.mp4",
    MEDIA_SERVER_VERIFY_VA_EVENTS_DISPATCH_RECORDS:"0",MEDIA_SERVER_LONGRUN_DETAIL:"1",MEDIA_SERVER_LAB_LINE_SAMPLE:"1"});
  const after=await state();
  console.log(JSON.stringify({...line,before,after}));
  assert(JSON.stringify(before)===JSON.stringify(after),"tracking fixture retained");
}

// 공식 검사와 같은 선택 규칙과 저장 프로필을 이 진단의 빈 격리 저장소에만 만든다.
async function diagnoseSelectedTap(){
  const entries=[
    ["/lab/analysis/profiles",profilePayload(profileId,7)],
    ["/lab/analysis/rules",rulePayload(ruleId,"updated")],
    ["/lab/analysis/va-rules",vaRulePayload(vaRuleId,profileId,ruleId,20)],
    ["/ops/api/vlm/profiles",vlmProfilePayload(vlmProfileId,"updated")]
  ];
  for(const [route,value] of entries)await request("POST",route,value,201);
  await observeSelectedTap();
  for(const [route,value] of entries.reverse()){
    await request("DELETE",route+"/"+value.id,undefined,200);
    await request("GET",route+"/"+value.id,undefined,404);
  }
}

// 선택 탭을 반환한 뒤 동일 서버에서 별도 전송 규칙과 루프백 수신기를 사용한다.
async function diagnosePost(dir){
  const {observeManagedPost}=await import("./managed_post_observations.mjs");
  const pin=data=>crypto.createHash("sha256").update(data).digest("hex");
  const snapshot=async()=>{
    const file=pin(fs.readFileSync(path.join(managedWorkDir,"analysis.json"))),responses=[];
    for(const route of ["/lab/analysis/profiles","/lab/analysis/rules","/lab/analysis/va-rules","/ops/api/vlm/profiles"]){
      const result=await request("GET",route,undefined,200);
      responses.push({route,status:200,sha256:pin(result.text)});
    }
    return {file,responses};
  };
  console.log(JSON.stringify({postWindowStart:managedServer.pid}));
  const originalFile=retainedPostPath(managedWorkDir,path.join(dir,"managed-post-originals.json"));
  await observeManagedPost({base:httpBase,headers:{},eventFile:path.join(managedWorkDir,"events.jsonl"),
    stateDir:managedWorkDir,originalFile,report:row=>console.log(JSON.stringify(row)),between:async()=>{
      const before=await snapshot(),start=Date.now();
      const requests=await observeBundleAssets(httpBase,process.cwd());
      const after=await snapshot();
      return {before,start,requests,end:Date.now(),after};
    }});
}

// 동일한 화면 환경과 상류 서버를 유지한다. 두 회차 원본을 공식 영수증으로 발급하지 않는다.
async function diagnoseScreens(dir,row){
  const {openLocalIce}=await import("../../test/vms/live_browser.mjs");
  const {openDurationScreens}=await import("../../test/vms/bundle_browser.mjs");
  const {readDurationScreen,compareDurationScreenCases}=await import("./current_feature_registry.mjs");
  const approval=JSON.parse(fs.readFileSync(path.join(path.dirname(dir),"approval.json")));
  const ids=approval.conditional[row.mode],trace=[],invocation=crypto.randomUUID().replaceAll("-","");
  const store=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value),{flag:"wx",mode:0o600});
  const proof={plan:row.plan,invocation,cycles:[]},errors=[];
  const release=async fn=>{try{await fn();}catch(error){errors.push(error);}};
  let ice,screens;
  try{
    ice=await openLocalIce(trace);
    proof.icePort=ice.port;
    await ensureServerReady(ice.port);
    proof.primaryPid=managedServer.pid;
    const [http,rtsp]=ownedPorts;
    const user=userMode?(await import("../../test/vms/user_path.mjs")).userSession(path.dirname(dir),userMode):undefined;
    screens=await openDurationScreens(invocation,ice.port,{http:httpBase,rtsp},trace,process.env.MEDIA_SERVER_BIN_PATH,user);
    proof.identity=screens.identity;
    for(const iteration of (user||whepOnly)?[1]:[1,2,3]){
      const cycleDir=path.join(dir,"cycle-"+iteration);
      fs.mkdirSync(cycleDir,{mode:0o700});
      const sample=user?await screens.collect(cycleDir,managedServer.pid):whepOnly?await screens.whepDiagnostic(managedServer.pid,cycleDir):
        await screens.diagnosticCycle(iteration,managedServer.pid,cycleDir);
      const selected=iteration===3?ids.slice(0,1):ids;
      assert(JSON.stringify(Object.keys(sample.features))===JSON.stringify(selected),"wrong diagnostic suite");
      store("cycle-"+iteration+".json",sample);
      if(iteration===3)proof.nextEntry=selected[0];
      else proof.cycles.push(iteration);
    }
  }catch(error){
    // 화면 환경을 넘겨받기 전에 실패하면 생산자가 확인한 실제 반환과 획득 범위만 기록한다.
    const combined=userMode && !screens && error instanceof AggregateError &&
      error.errors.length===2 && error.errors[0]?.screenPhase==="screen-browser";
    const first=combined?error.errors[0]:error;
    if(!screens && first.cleanup && first.uiEnvironment?.runtimeDescriptor){
      const {runId,serverPid,httpPort,rtspPort,temporaryRoot}=first.uiEnvironment.runtimeDescriptor;
      proof.startup={runId,serverPid,httpPort,rtspPort,temporaryRoot};
      proof.cleanup=first.cleanup;
    }
    proof.failure={stage:first.screenPhase,feature:first.screenFeature,child:first.screenChild,
      reason:crypto.createHash("sha256").update(String(first.message)).digest("hex")};
    if(combined)proof.closeFailure={stage:"screen-close",
      reason:crypto.createHash("sha256").update(String(error.errors[1]?.message)).digest("hex")};
    errors.push(error);
  }finally{
    if(screens)await release(async()=>{
      try{
        proof.cleanup=await screens.close(cleanup=>{proof.cleanup=cleanup;});
      }catch(error){
        // 수집 단계에서 이미 실패했더라도 종료 검사 오류와 확보된 반환 원본을 함께 보존한다.
        proof.closeFailure={stage:"screen-close",reason:crypto.createHash("sha256").update(String(error.message)).digest("hex")};
        proof.failure??=proof.closeFailure;
        throw error;
      }
    });
    if(ice)await release(async()=>{await ice.close();proof.iceReturned=true;});
    await release(async()=>{
      await finishOwnedApi(managedServer,ownedPorts,3000,output);
      proof.serverReturned=true;
      for(const name of ["stdout.log","stderr.log"])
        fs.copyFileSync(path.join(managedWorkDir,name),path.join(dir,name),fs.constants.COPYFILE_EXCL);
      fs.rmSync(managedWorkDir,{recursive:true});
      proof.directoryReturned=true;
    });
    store("screen-return.json",proof);
  }
  if(errors.length)throw new AggregateError(errors,"screen diagnostic failed");
  const {deepStrictEqual}=await import("node:assert/strict");
  const returned=JSON.parse(fs.readFileSync(path.join(dir,"screen-return.json")));
  deepStrictEqual(returned,JSON.parse(JSON.stringify(proof)));
  if(userMode){
    const {readCollection}=await import("../../test/vms/user_path.mjs");
    readCollection(dir,returned,userMode);
    console.log(JSON.stringify({screenReadback:{ids,cycles:proof.cycles,invocation}}));
    return;
  }
  const owners=new Map(ids.map(id=>[id,new Set()])),previous=new Map();
  for(const iteration of proof.cycles){
    const sample=JSON.parse(fs.readFileSync(path.join(dir,"cycle-"+iteration+".json")));
    const c={screens:sample,iteration,pid:proof.primaryPid,port:ownedPorts[0],invocation};
    // 단독 진단에는 라이브 사건이나 공식 회차 자격을 부여하지 않는다.
    if(whepOnly){
      deepStrictEqual(ids,["SRC-004"]);
      deepStrictEqual(proof.cycles,[1]);
      for(const [k,v] of Object.entries(returned.identity))deepStrictEqual(sample[k],v);
      deepStrictEqual(Object.keys(sample.features),ids);
      deepStrictEqual(sample.beforeSeeds,[]);
      deepStrictEqual(sample.afterSeeds,[]);
      const feature=sample.features[ids[0]];
      for(const state of [feature.before,feature.after])deepStrictEqual(state,{aliases:0,peers:0,sessions:0,resources:0,taps:0});
      const raw=fs.readFileSync(path.join(dir,"cycle-1","SRC-004.json"));
      assert(sample.iteration===1 && sample.invocation===invocation && sample.primaryPid===proof.primaryPid &&
        [feature.startNs,feature.finishNs].every(t=>typeof t==="string" && /^[1-9]\d*$/.test(t)) &&
        BigInt(feature.finishNs)>BigInt(feature.startNs) && crypto.createHash("sha256").update(raw).digest("hex")===feature.rawSha256,
        "foreign WHEP entry");
      compareDurationScreenCases(ids[0],JSON.parse(raw),{...sample,primaryHttpPort:c.port,primaryRtspPort:ownedPorts[1]},owners.get(ids[0]));
      console.log(JSON.stringify({screenReadback:{ids,cycles:proof.cycles,invocation}}));
      return;
    }
    for(const id of ids){
      const raw=fs.readFileSync(path.join(dir,"cycle-"+iteration,id+".json"));
      const file="measurements/soak-"+iteration+"-va-events-"+id+".json";
      const pins=new Map([[file,crypto.createHash("sha256").update(raw).digest("hex")]]);
      const screen=readDurationScreen(id,c,{durationScreens:returned,ports:{rtsp:ownedPorts[1]}},previous.get(id),
        owners.get(id),name=>name===file?raw:null,pins);
      assert(screen,"unregistered duration screen");
      previous.set(id,{screen});
    }
  }
  // 진입 관측에는 뒤의 라이브 화면이 만들 사건을 요구하지 않는다. 앞의 두 회차는 전체를 판독한다.
  const third=JSON.parse(fs.readFileSync(path.join(dir,"cycle-3.json")));
  const entry=third.features[ids[0]],last=previous.get(ids.at(-1)).screen;
  const raw=fs.readFileSync(path.join(dir,"cycle-3",ids[0]+".json"));
  for(const [k,v] of Object.entries(returned.identity))deepStrictEqual(third[k],v);
  deepStrictEqual(Object.keys(third.features),[ids[0]]);
  deepStrictEqual(third.beforeSeeds,last.afterSeeds);
  deepStrictEqual(third.afterSeeds,third.beforeSeeds);
  for(const state of [entry.before,entry.after])deepStrictEqual(state,{aliases:0,peers:0,sessions:0,resources:0,taps:0});
  assert(third.iteration===3 && third.invocation===invocation && third.primaryPid===proof.primaryPid &&
    [entry.startNs,entry.finishNs].every(t=>typeof t==="string" && /^[1-9]\d*$/.test(t)) &&
    BigInt(entry.startNs)>BigInt(last.cycleFinishNs) &&
    BigInt(entry.finishNs)>BigInt(entry.startNs) && crypto.createHash("sha256").update(raw).digest("hex")===entry.rawSha256,
    "foreign third entry");
  compareDurationScreenCases(ids[0],JSON.parse(raw),third,owners.get(ids[0]));
  console.log(JSON.stringify({screenReadback:{ids,cycles:proof.cycles,invocation,nextEntry:proof.nextEntry}}));
}

// 각 진단의 승인에 지정한 자식만 실행한다. 종료와 원본 보존은 관측 실패에도 수행한다.
async function diagnoseMetadata(){
  const target=process.env.MEDIA_SERVER_METADATA_ORIGINAL,dir=path.dirname(target);
  const hash=bytes=>crypto.createHash("sha256").update(bytes).digest("hex");
  const read=name=>fs.readFileSync(path.join(dir,name));
  assert(fileToken==="sample_h264.mp4" && path.basename(target)==="managed-metadata-originals.json","wrong diagnostic input");
  const privateRoot=path.dirname(dir);
  const plan=path.join(privateRoot,"plan.json");
  const {row}=JSON.parse(fs.readFileSync(path.join(privateRoot,"pending-reservation.json")));
  assert(hash(fs.readFileSync(plan))===diagnostic.plan && row.plan===diagnostic.plan && row.kind==="diagnostic" &&
    row.mode===(userMode?userMode:assetsOnly?"safe-029":whepOnly?"src-004":screensOnly?"duration-screens":"webrtc-va-metadata") && row.state==="reserved-start" && row.output===dir &&
    path.basename(dir)===row.mode && row.binarySha256===hash(fs.readFileSync(process.env.MEDIA_SERVER_BIN_PATH)),
    "missing matching metadata reservation");
  if(screensOnly)return diagnoseScreens(dir,row);
  let first;
  try{
    await ensureServerReady();
    if(assetsOnly){
      diagnostic.phase="selected-tap";
      await diagnoseSelectedTap();
      diagnostic.phase="ws";
    }
    await observeMediaTransports();
    if(assetsOnly)await diagnosePost(dir);
  }catch(error){
    first=error;
    diagnostic.firstError=error.message;
    console.error("metadata first failure",error);
  }
  try{
    await finishOwnedApi(managedServer,ownedPorts,3000,output);
    diagnostic.serverReturned=true;
  }finally{
    // 출력 스트림이 닫힌 뒤 증거만 복사한다. 미반환 시 작업 경로와 예약을 보존한다.
    diagnostic.files={};
    if(assetsOnly && fs.existsSync(path.join(dir,"managed-post-originals.json")))
      diagnostic.files["managed-post-originals.json"]=hash(read("managed-post-originals.json"));
    for(const name of ["stdout.log","stderr.log","chrome.log","webrtc-metadata.json"]){
      const file=path.join(managedWorkDir,name);
      if(!managedWorkDir || !fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())continue;
      fs.copyFileSync(file,path.join(dir,name),fs.constants.COPYFILE_EXCL);
      diagnostic.files[name]=hash(read(name));
    }
    if(fs.existsSync(target))diagnostic.files[path.basename(target)]=hash(read(path.basename(target)));
    if(diagnostic.serverReturned && managedWorkDir){
      const report=diagnostic.files["webrtc-metadata.json"] && JSON.parse(read("webrtc-metadata.json"));
      const owner=report?.browserOwner;
      // 송신 검사 전에 중단된 경우 시작하지 않은 브라우저의 종료를 만들지 않는다.
      const early=assetsOnly && first && ["selected-tap","ws"].includes(diagnostic.phase) &&
        !diagnostic.child && !report && !diagnostic.files["chrome.log"] && ownedPorts.length===2;
      if(early || (owner && !report.cleanupError && owner.plan===diagnostic.plan &&
          path.dirname(owner.userDataDir)===managedWorkDir && !fs.existsSync(owner.userDataDir))){
        fs.rmSync(managedWorkDir,{recursive:true});
        diagnostic.directoryReturned=true;
      }
    }
    console.log(JSON.stringify({metadataReturn:diagnostic}));
  }
  if(first)throw first;
  assert(diagnostic.directoryReturned,"metadata work directory not returned");
  const {checkMediaCondition,verifyReceiverOriginal,selectedTapInterval,verifyAssetTransports}=await import("./current_feature_registry.mjs");
  const sample=diagnostic.sample,rtc=sample.observed,probe=rtc.isolation.probe;
  const log=read("stderr.log").toString("utf8");
  verifyReceiverOriginal(rtc,new Map(Object.entries(diagnostic.files)),read);
  for(const owner of [rtc,probe]){
    const tracks=videoStarts(log).filter(t=>t.session===owner.ownerSha256);
    assert(tracks.length===1 && JSON.stringify(tracks[0])===JSON.stringify(owner.productVideo),"different video owner");
  }
  const report=JSON.parse(read("webrtc-metadata.json")),peer=report.receiverObservation;
  // 거부 이후의 추가 수신은 구분해 보관한다. 등록된 진척 조건은 같은 연결에서 영상이 전진하는 것이다.
  const received=peer.received??[];
  const sizes={};
  for(const sample of received){
    assert(sample.session===peer.session && Number.isSafeInteger(sample.bytes) && sample.bytes>0 &&
      sample.bytes<=peer.limit && Number.isFinite(sample.atMs),"foreign diagnostic message");
    sizes[sample.bytes]=(sizes[sample.bytes]??0)+1;
  }
  assert(received.some(m=>m.sequence===probe.receivedMessage?.sequence && m.bytes===probe.receivedMessage.bytes &&
    m.atMs===probe.receivedMessage.atMs) && JSON.stringify(sizes)===JSON.stringify(peer.sizes),"unbound received message");
  assert(hash(peer.session)===probe.ownerSha256 && peer.limit===probe.limit && report.receiverLimit===peer.limit &&
    peer.sizes[probe.receivedMessage.bytes]>0 && peer.maximum===Math.max(...Object.keys(peer.sizes).map(Number)) &&
    peer.maximum<=peer.limit && JSON.stringify(metadataWriteErrors(log).filter(e=>e.session===probe.ownerSha256))===
    JSON.stringify(probe.writeErrors),"different diagnostic receiver or final trace");
  if(assetsOnly){
    // 부모가 연 실행별 로그에서 직전 두 자식과 선택 탭의 실제 요청을 다시 읽는다.
    const rows=fs.readFileSync(path.join(privateRoot,row.mode+"-launcher.log"),"utf8").split(/\r?\n/).map(line=>line.startsWith("{")?JSON.parse(line):{});
    const at=rows.findIndex(r=>r.postWindowStart===sample.pid);
    const posts=rows.filter(r=>r.managedPost);
    assert(at>0 && posts.length===1 && rows.indexOf(posts[0])>at &&
      posts[0].managedPost.registryAssets?.requests===12,"missing owned POST interval");
    const {verifyManagedPostObservation}=await import("./managed_post_observations.mjs");
    verifyManagedPostObservation(posts[0].managedPost,read("managed-post-originals.json"));
    const points=selectedTapInterval(rows.slice(0,at));
    verifyAssetTransports([...points.map(i=>rows[i]),...rows.filter(r=>r.command)]);
    console.log(JSON.stringify({assetEndpoints:points.map(i=>i+1)}));
    return;
  }
  const conditions=[];
  for(const id of ["MEDIA-018","MEDIA-020"])for(const kind of ["normal","error","boundary"]){
    try{ conditions.push({id,kind,evidence:checkMediaCondition(id,kind,[sample])}); }
    catch(error){ conditions.push({id,kind,error:error.message}); }
  }
  console.log(JSON.stringify({metadataConditions:conditions}));
  assert(conditions.every(row=>row.evidence?.length),"incomplete diagnostic observations");
}

async function observeStaticRedaction(){
  // 정적 redaction의 원본 쌍과 픽셀 비교를 그대로 사용한다. 다른 서버나 공용 결과 경로는 금지한다.
  const directory=path.join(managedWorkDir,"redaction");
  const report=path.join(managedWorkDir,"redaction.json");
  const asset="va-four-scene-sample.png";
  const env={...process.env,MEDIA_SERVER_SKIP_LOCAL_ENV:"1",MEDIA_SERVER_VERIFY_REDACTION_HTTP_BASE:httpBase,
    MEDIA_SERVER_VERIFY_REDACTION_WORK_DIR:directory,MEDIA_SERVER_VERIFY_REDACTION_IMAGE_FILE:"",
    MEDIA_SERVER_VERIFY_REDACTION_MIN_INSIDE_DIFF:"2.0",MEDIA_SERVER_VERIFY_REDACTION_REQUIRE_IDLE_PRECHECK:"1"};
  await promisify(execFile)("./server.sh",["verify-redaction","--static-only","--asset",asset,"--summary-file",report],{env});
  const summary=JSON.parse(fs.readFileSync(report));
  assert(summary.status==="pass" && summary.httpBase===httpBase && summary.workDir===directory &&
    summary.imageAsset===asset && !summary.imageFile,"wrong redaction input");
  const file=name=>fs.readFileSync(path.join(directory,"static_"+name));
  const readback=JSON.parse(file("metadata.json")), pixels=JSON.parse(file("pixel_diff.json"));
  const {normalOverlay,redactedOverlay,...comparison}=pixels;
  const dimensions=name=>{
    const raw=file(name);
    assert(raw[0]===255 && raw[1]===216,"expected JPEG");
    // JPEG의 실제 SOF에서 차원을 읽는다. 압축 데이터의 marker 유사 바이트는 검색하지 않는다.
    for(let at=2;at+9<raw.length && raw[at]===255;){
      const type=raw[at+1],size=raw.readUInt16BE(at+2);
      if(type===218 || size<2 || at+2+size>raw.length)break;
      if([192,193,194].includes(type)){
        return {height:raw.readUInt16BE(at+5),width:raw.readUInt16BE(at+7),
          sha256:crypto.createHash("sha256").update(raw).digest("hex")};
      }
      at+=size+2;
    }
    throw new Error("redaction image has no dimensions");
  };
  const images=["snapshot.jpg","overlay.jpg","redaction_overlay.jpg"].map(dimensions);
  assert(images.every(img=>img.width===readback.image.width && img.height===readback.image.height) &&
    Array.isArray(readback.result.detections),"LAB-014 image content differs");
  console.log(JSON.stringify({command:"verify-redaction",exit:0,signal:null,asset,images,comparison,
    role:"development-off",detections:readback.result.detections.length}));
}

async function observeMediaTransports() {
  const root="/lab/analysis/taps";
  const idle=async()=>{
    const state=(await request("GET",root,undefined,200)).json;
    assert(state.activeTaps===0 && state.taps.length===0,"unreturned transport tap");
  };
  await idle();
  if(!metadataOnly) await observeStaticRedaction();
  const {observeHandoff}=await import("../../test/vms/events_browser.mjs");
  const server=managedServer, pid=server.pid;
  const ws="verify-ws-metadata",rtc="verify-webrtc-va-metadata";
  for(const command of metadataOnly && !assetsOnly?[rtc]:[ws,rtc]){
    const launched=process.hrtime.bigint();
    const args=[command,"--http-base",httpBase,"--file",fileToken];
    const summary=path.join(managedWorkDir,"webrtc-metadata.json");
    let port;
    if(command===rtc){
      if(assetsOnly)diagnostic.phase="webrtc";
      port=await freePort();
      ownedPorts.push(port);
      args.push("--debug-port",String(port),"--summary-file",summary,"--log-file",path.join(managedWorkDir,"chrome.log"));
    }
    try {
      const running=promisify(execFile)("./server.sh",args,{env:{...process.env,
        ...(metadataOnly?{MEDIA_SERVER_GST_CACHE_DIR:path.join(managedWorkDir,"gst")} : {}),
        MEDIA_SERVER_SKIP_LOCAL_ENV:"1",TMPDIR:managedWorkDir,MEDIA_SERVER_OBSERVE_WS_ASSETS:command===ws?"1":"0"}});
      if(metadataOnly){
        const child={pid:running.child.pid,args};
        if(command===rtc)diagnostic.child=child;
        else diagnostic.ws=child;
        running.child.once("exit",(exitCode,signal)=>Object.assign(child,{exitCode,signal}));
      }
      const {stdout,stderr}=await running;
      let observed;
      if(command===ws){
        const rows=stdout.split(/\r?\n/).filter(line=>line.startsWith('{"webSocket":'));
        assert(rows.length===1,"missing WS progression");
        observed=JSON.parse(rows[0]).webSocket;
      }else{
        observed=JSON.parse(fs.readFileSync(summary,"utf8"));
        assert(observed.ok && !observed.cleanupError && observed.httpBase===httpBase &&
          observed.file===fileToken && observed.debugPort===port && observed.deleteStatus===200 &&
          observed.retiredStatus===404 && observed.decodedFrames>0 && observed.acceptedIce>0,
          "missing WebRTC decode, ICE or retirement");
      }
      // SDP·세션 ID와 파일 경로가 포함된 원문을 gate에 복사하지 않는다.
      const digest=value=>crypto.createHash("sha256").update(value).digest("hex");
      // 동일 세션의 제품 트랙을 조회한다. 브라우저가 별도로 발급한 트랙 ID와 혼동하지 않는다.
      if(command===rtc){
        const log=fs.readFileSync(path.join(managedWorkDir,"stderr.log"),"utf8");
        observed.ownerSha256=digest(observed.sessionId);
        for(const key of ["before","failure","closed","after"]){
          const point=observed.isolation?.[key];
          if(!point)continue;
          assert(point.session===observed.sessionId,"foreign metadata failure");
          point.ownerSha256=digest(point.session);
          delete point.session;
        }
        const starts=videoStarts(log).filter(x=>x.session===observed.ownerSha256);
        assert(observed.sessionId && starts.length===1,"unbound product video track");
        observed.productVideo=starts[0];
        const probe=observed.isolation.probe;
        assert(probe && probe.ownerSha256!==observed.ownerSha256,"missing independent receiver");
        const tracks=videoStarts(log).filter(x=>x.session===probe.ownerSha256);
        assert(tracks.length===1,"unbound receiver video");
        probe.productVideo=tracks[0];
        // 자식의 표본과 부모가 소유한 stderr 원문을 독립 대조한다.
        const errors=metadataWriteErrors(log).filter(e=>e.session===probe.ownerSha256);
        assert(JSON.stringify(errors)===JSON.stringify(probe.writeErrors),"changed receiver trace");
        observed.isolation.writeErrors=errors;
        probe.childNs=String(process.hrtime.bigint()-launched);
        const report=fs.readFileSync(summary,"utf8");
        probe.reportSha256=digest(report);
        // 원문은 공식 비공개 출력에만 남긴다. 공개 릴리즈 로그에는 세션 ID를 쓰지 않는다.
        if(process.env.MEDIA_SERVER_METADATA_ORIGINAL){
          const target=retainedPostPath(managedWorkDir,process.env.MEDIA_SERVER_METADATA_ORIGINAL);
          const lines=log.split(/\r?\n/);
          const original=JSON.stringify({report,errors:errors.map(e=>({number:e.number,raw:lines[e.number-1]}))});
          fs.writeFileSync(target,original,{mode:0o600,flag:"wx"});
          observed.isolation.originalSha256=digest(original);
        }
      }
      const fields=["metadataShape","metadataStreamStable","metadataFrameFirst","metadataFrameLast","ownerSha256","trackKinds","productVideo","tracksCount","eventsCount",
        "metadataSequenceFirst","metadataSequenceLast","offerVideo","offerH264","answerVideo","answerAccepted","acceptedIce","decodedFrames","videoCodec",
        "offerH264Pts","answerH264Pts","videoPayloadType","missingAnswer","emptyAnswer",
        "videoTrack","connectionState","iceConnectionState","deleteStatus","retiredStatus","dataChannelLabel",
        "metadataMessageCount","metadataSequence","metadataSchema","metadataFieldTypes","metadataStalled","postedIce","invalidIce","isolation"];
      const release=BigInt(observed.releaseNs);
      assert(release>=launched && release<=process.hrtime.bigint() && observed.retiredStatus===404,
        "unbound media retirement");
      const handoff=await observeHandoff(command,pid,httpBase,digest(fileToken),release,
        ()=>managedServer===server && server.pid===pid && server.exitCode===null && server.signalCode===null,
        (phase,result)=>console.error(JSON.stringify({phase,pid,result})));
      const sample={command,exit:0,signal:null,httpBase,role:"development-off",pid,handoff,
        inputSha256:digest(fileToken),stdoutSha256:digest(stdout),stderrSha256:digest(stderr),
        observed:command===ws?observed:Object.fromEntries(fields.map(key=>[key,observed[key]]))};
      if(metadataOnly)diagnostic.sample=sample;
      console.log(JSON.stringify(sample));
      await idle();
      if(command===rtc)return handoff;
    }catch(error){
      console.error(JSON.stringify({command,exit:error.code,signal:error.signal,stdout:error.stdout,stderr:error.stderr}));
      throw error;
    }
  }
}

async function readSseMetadata(route) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(new URL(route, httpBase), {signal:controller.signal});
    assert(response.status === 200 && String(response.headers.get("content-type") || "").includes("text/event-stream"), "LAB-020 metadata stream response contract failed");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let first;
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream:true});
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() || "";
      for (const block of blocks) {
        const event = block.split(/\r?\n/).find(line => line.startsWith("event:"))?.slice(6).trim();
        const data = block.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
        if (event === "metadata" && data) {
          if (managedServer) {
            const url = new URL(route, httpBase);
            const request = url.pathname === "/lab/analysis/metadata/stream" ? {
              inputSha256:crypto.createHash("sha256").update(url.searchParams.get("file")).digest("hex"),
              va:url.searchParams.get("va") === "1"
            } : undefined;
            observeResponse("SSE", route, response.status, data,
              {mime:response.headers.get("content-type"),role:"development-off",request});
          }
          const sample = JSON.parse(data);
          if (metadataShape(sample).forbidden) throw new Error("private material in SSE metadata");
          if (eventInput) {
            assert(sample.schema === "media-server.va.runtime-metadata.v1" && Array.isArray(sample.tracks) &&
              Array.isArray(sample.events) && Number.isSafeInteger(sample.frameId) && Number.isFinite(sample.pts),
              "LAB-020 incomplete stream sample");
            if (!first) { first = sample; continue; }
            if (sample.frameId === first.frameId && sample.pts === first.pts) continue;
            assert(sample.frameId > first.frameId && sample.pts > first.pts, "LAB-020 stream did not advance");
            console.log(JSON.stringify({streamFrames:[first.frameId,sample.frameId],pts:[first.pts,sample.pts]}));
          }
          await reader.cancel();
          return sample;
        }
      }
    }
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
  throw new Error("LAB-020 metadata SSE event not observed");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
  if (managedServer && process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    console.log(JSON.stringify({assertion:message,matched:true}));
  }
}

function extractJsonArrayMember(text, key) {
  const keyIndex = text.indexOf(`"${key}"`);
  if (keyIndex < 0) throw new Error(`JSON member missing: ${key}`);
  const colon = text.indexOf(":", keyIndex + key.length + 2);
  let start = colon + 1;
  while (/\s/.test(text[start] || "")) start += 1;
  if (colon < 0 || text[start] !== "[") throw new Error(`JSON array member malformed: ${key}`);
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === "[") depth += 1;
    else if (char === "]" && --depth === 0) return text.slice(start, index + 1);
  }
  throw new Error(`JSON array member unterminated: ${key}`);
}

async function ensureServerReady(icePort) {
  if (externalServerRequested) {
    if (!httpBase) throw new Error("explicit external HTTP base is empty");
    const response = await fetch(new URL("/health", httpBase));
    if (!response.ok) throw new Error(`external server health failed: HTTP ${response.status}`);
    return;
  }
  const httpPort = await freePort();
  let rtspPort = await freePort();
  while (rtspPort === httpPort) rtspPort = await freePort();
  httpBase = `http://127.0.0.1:${httpPort}`;
  // 증거 URL과 내보낸 manifest가 사용하는 실경로로 일치시킨다.
  managedWorkDir = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "media-server-review4-lab-core-"));
  ownedPorts = [httpPort, rtspPort];
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") eventInput = seedEvents(managedWorkDir);
  managedServer = spawn("./server.sh", ["foreground"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      MEDIA_SERVER_SKIP_LOCAL_ENV:"1",
      MEDIA_SERVER_SKIP_BUILD:"1",
      MEDIA_SERVER_BUILD_DIR:process.env.MEDIA_SERVER_BUILD_DIR || path.join(process.cwd(), "build-gst-onnx"),
      MEDIA_SERVER_AUTH_MODE:"off",
      ...(icePort?{MEDIA_SERVER_WEBRTC_STUN_SERVER:"stun://127.0.0.1:"+icePort,MEDIA_SERVER_WEBRTC_TURN_SERVER:""}:{}),
      ...(eventInput?{MEDIA_SERVER_WEBRTC_TRACE:"1"}:{}),
      ...(assetsOnly?{MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED:"1",
        MEDIA_SERVER_ANALYSIS_EVENT_POST_COOLDOWN_MS:"2000",MEDIA_SERVER_ANALYSIS_EVENT_POST_TIMEOUT_MS:"3000",
        NO_PROXY:"127.0.0.1,localhost",no_proxy:"127.0.0.1,localhost"}:{}),
      ...(metadataOnly?{MEDIA_SERVER_GST_CACHE_DIR:path.join(managedWorkDir,"gst")} : {}),
      MEDIA_SERVER_LISTEN_ADDRESS:"127.0.0.1",
      MEDIA_SERVER_HTTP_LISTEN_ADDRESS:"127.0.0.1",
      MEDIA_SERVER_LISTEN_PORT:String(rtspPort),
      MEDIA_SERVER_HTTP_LISTEN_PORT:String(httpPort),
      MEDIA_SERVER_ANALYSIS_REGISTRY:path.join(managedWorkDir,"analysis.json"),
      MEDIA_SERVER_SOURCE_REGISTRY:path.join(managedWorkDir,"sources.json"),
      MEDIA_SERVER_PUBLISHED_VIEWS:path.join(managedWorkDir,"views.json"),
      MEDIA_SERVER_AUTH_USERS_FILE:path.join(managedWorkDir,"users.json"),
      MEDIA_SERVER_RECORDING_STORAGE_ROOT:path.join(managedWorkDir,"recordings"),
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED:eventInput ? "1" : "0",
      MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR:path.join(managedWorkDir,"snapshots"),
      MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR:path.join(managedWorkDir,"clips"),
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH:path.join(managedWorkDir,"events.jsonl"),
    },
    stdio:["ignore","pipe","pipe"],
  });
  const remember = chunk => {
    for (const line of String(chunk || "").split(/\r?\n/)) if (line.trim()) managedLogs.push(line.slice(0,300));
    if (managedLogs.length > 120) managedLogs.splice(0,managedLogs.length-120);
  };
  output = captureOwnedOutput(managedServer,managedWorkDir);
  managedServer.stdout.on("data",remember);
  managedServer.stderr.on("data",remember);
  const deadline=Date.now()+30000;
  while(Date.now()<deadline){
    if(managedServer.exitCode!==null) throw new Error(`managed server exited: ${managedLogs.slice(-20).join(" | ")}`);
    try{const response=await fetch(new URL("/health",httpBase));if(response.ok)return;}catch{}
    await delay(100);
  }
  throw new Error(`managed server health timeout: ${managedLogs.slice(-20).join(" | ")}`);
}

function freePort(){
  return new Promise((resolve,reject)=>{
    const server=net.createServer();
    server.once("error",reject);
    server.listen(0,"127.0.0.1",()=>{
      const address=server.address();
      const port=typeof address==="object"&&address?address.port:0;
      server.close(error=>error?reject(error):resolve(port));
    });
  });
}

function delay(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
