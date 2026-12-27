#!/usr/bin/env node
// 파일 용도: 격리 서버에서 SourceRegistry/PublishedView API의 CRUD, soft-disable, projection을 직접 검증한다.

import { stageUnpublishedMedia, generatedIdFields, gateWindows, gateTargets, readGateWindow, publicFields, modelFields } from "./feature_observations.mjs";
import { activeInvocation } from "./official_run_binding.mjs";
import { isDeepStrictEqual } from "node:util";
import { prepareSourceRegistryFixture, observeResolution, observeReviewAction, retainedPostPath, observeBundleAssets, observeResponse, captureOwnedOutput, finishOwnedApi } from "./managed_api_observations.mjs";
import { createHash, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rawArgs = process.argv.slice(2);
if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Ops source registry API direct verification

Usage:
  ./server.sh verify-ops-source-registry-api [--timeout-ms <ms>]

The verifier owns an isolated server, token credentials, registry files, random ports, and cleanup.
It exercises product HTTP/storage flows without running the UI full suite or a long-run test.
`);
}
assertKnownOptions(rawArgs, ["timeout-ms", "h", "help"]);

const timeoutMs = numberOption(rawArgs, "timeout-ms", 20000);
const runId = `ops-source-registry-api-${Date.now()}-${process.pid}`;
const stateDir = fs.mkdtempSync(path.join("/tmp", `media_server_${runId}-`));
let sourceFile, viewFile, usersFile, eventFile;
const analysisFile = path.join(stateDir, "analysis.json");
const observeIncidents = process.env.MEDIA_SERVER_API_OBSERVATIONS === "1";
const incidentSources = ["1", "900000", "999999"];
const managedSourceIds = new Set(["1", "2", "3", "4", "5"]);
const managedViewIds = new Set(["1", "2"]);
const adminToken = `admin-${randomUUID()}`;
const viewerToken = `viewer-${randomUUID()}`;
const integratorToken = "integrator-"+randomUUID();
const operatorToken = `operator-${randomUUID()}`;
let httpPort = 0;
let rtspPort = 0;
let httpBase = "";
let server = null;
let output = Promise.resolve([]);
let completed = false;
let managedPostOriginal;
const serverLogs = [];

try {
  ({sourceFile, viewFile, usersFile, eventFile} = prepareSourceRegistryFixture(stateDir, observeIncidents ? incidentSources : []));
  if (observeIncidents) {
    const configured = process.env.MEDIA_SERVER_MANAGED_POST_ORIGINAL;
    // 공개 release 묶음은 소유 상태 안에 보관한다. 단독·안정화 원본은 정리 구역 밖에서 발행한다.
    const releaseChild = configured === "" && process.env.MEDIA_SERVER_OFFICIAL_RUN;
    managedPostOriginal = releaseChild ? path.join(stateDir,"managed-post-originals.json") : retainedPostPath(stateDir, configured || undefined);
    if (!releaseChild) console.log(JSON.stringify({managedPostOriginal}));
  }
  httpPort = await freePort();
  rtspPort = await freePort();
  while (rtspPort === httpPort) rtspPort = await freePort();
  httpBase = `http://127.0.0.1:${httpPort}`;
  server = startServer();
  output = captureOwnedOutput(server,stateDir);
  await waitForServer();
  await runSourceRegistryContract();
  completed = true;
} catch (error) {
  console.error("source registry first failure", error);
  throw error;
} finally {
  await finishOwnedApi(server, [httpPort, rtspPort], 5000, output);
  if (observeIncidents && !completed) console.error("retained failed source observations",stateDir);
  else {
    fs.rmSync(stateDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    assert(!fs.existsSync(stateDir), "managed source registry state directory cleanup failed");
    console.log("[pass] managed source registry server/port/temp cleanup");
  }
  if (completed) console.log("[summary] ops-source-registry-api complete");
}

async function runSourceRegistryContract() {
  const sources = sourceFixtures();
  const created = [];
  for (const source of sources) {
    const response = await requestJson("/ops/api/sources", {
      method: "POST",
      headers: opsJsonHeaders(),
      body: JSON.stringify(source),
    }, 201);
    created.push({ ...response.source, mutationStatus: response.status });
  }
  const sourceList = await opsJson("/ops/api/sources");
  const storedSources = readJson(sourceFile).sources || [];
  assertSourceKindCreateReadback(created, sourceList.sources || [], storedSources);
  assertSourceListReadback(sourceList, storedSources);
  assertSourceDetailProjectionReadback(sourceList.sources || []);

  const invalidResponse = await requestJsonWithStatus("/ops/api/sources", {
    method: "POST",
    headers: opsJsonHeaders(),
    body: JSON.stringify({ sourceId: "", displayName: "" }),
  }, 400);
  assertSourceCreateValidationReadback(invalidResponse.status, invalidResponse.payload, sourceList.sources || []);

  const updatedPayload = { ...sources[0], displayName: "File Source Updated", zone: "South" };
  const updated = await requestJson("/ops/api/sources/1", {
    method: "PUT",
    headers: opsJsonHeaders(),
    body: JSON.stringify(updatedPayload),
  }, 200);
  const updatedList = await opsJson("/ops/api/sources");
  assertSourceUpdateReadback(updated, updatedList, readJson(sourceFile));

  const viewOne = viewFixture("1", "1", { displayName: "View One", allowedRuleIds: ["12", "13"], defaultRuleId: "12" });
  const viewTwo = viewFixture("2", "2", { displayName: "View Two" });
  const createdViewOne = await requestJson("/ops/api/views", {
    method: "POST", headers: opsJsonHeaders(), body: JSON.stringify(viewOne),
  }, 201);
  const createdViewTwo = await requestJson("/ops/api/views", {
    method: "POST", headers: opsJsonHeaders(), body: JSON.stringify(viewTwo),
  }, 201);
  const viewList = await opsJson("/ops/api/views");
  const clientList = await clientJson("/client/api/views");
  assertPublishedViewListReadback(viewList, readJson(viewFile));
  assertPublishedViewCreateReadback(createdViewOne, createdViewTwo, clientList);

  const changedView = viewFixture("1", "2", {
    displayName: "View One Updated",
    allowedRuleIds: ["13", "14"],
    defaultRuleId: "13",
    showDashboard: true,
  });
  const updatedView = await requestJson("/ops/api/views/1", {
    method: "PUT", headers: opsJsonHeaders(), body: JSON.stringify(changedView),
  }, 200);
  const changedClientDetail = await clientJson("/client/api/views/1");
  assertPublishedViewUpdateReadback(updatedView, changedClientDetail, readJson(viewFile));
  assertViewSourceMappingReadback(changedClientDetail, "2");
  assertAllowedRuleListReadback(changedClientDetail, ["13", "14"]);

  await requestJson("/ops/api/views/1", {
    method: "PUT", headers: opsJsonHeaders(), body: JSON.stringify(viewOne),
  }, 200);
  const disabledSource = await requestJson("/ops/api/sources/1", {
    method: "DELETE", headers: opsHeaders(),
  }, 200);
  const disabledSourceList = await opsJson("/ops/api/sources");
  const disabledSourceClient = await requestText("/client/api/views/1", { headers: clientHeaders() }, 404);
  const disabledSourceSession = await requestText("/client/api/views/1/webrtc/session", {
    method: "POST", headers: clientJsonHeaders(), body: '{"overlayMode":"raw"}',
  }, 404);
  assertSourceSoftDisableReadback(disabledSource, disabledSourceList, readJson(sourceFile), disabledSourceClient, disabledSourceSession);
  assertSourceEnabledBoundaryReadback(disabledSourceList, disabledSourceClient);
  await requestJson("/ops/api/sources/1", {
    method: "PUT", headers: opsJsonHeaders(), body: JSON.stringify(updatedPayload),
  }, 200);
  const enabledClient = await clientJson("/client/api/views/1");
  assertSourceReenableReadback(enabledClient, readJson(sourceFile));

  const disabledView = await requestJson("/ops/api/views/1", {
    method: "DELETE", headers: opsHeaders(),
  }, 200);
  const disabledViewList = await opsJson("/ops/api/views");
  const disabledViewClient = await requestText("/client/api/views/1", { headers: clientHeaders() }, 404);
  const disabledViewSession = await requestText("/client/api/views/1/webrtc/session", {
    method: "POST", headers: clientJsonHeaders(), body: '{"overlayMode":"raw"}',
  }, 404);
  assertPublishedViewSoftDisableReadback(disabledView, disabledViewList, readJson(viewFile), disabledViewClient, disabledViewSession);
  assertPublishedViewEnabledBoundaryReadback(disabledViewList, disabledViewClient);
  await requestJson("/ops/api/views/1", {
    method: "PUT", headers: opsJsonHeaders(), body: JSON.stringify(viewOne),
  }, 200);

  const projectionList = await clientJson("/client/api/views");
  const projectionDetail = await clientJson("/client/api/views/1");
  assertClientViewScopeProjectionReadback(projectionList, projectionDetail);
  assertViewDashboardReadback(await clientJson("/client/api/views/1/dashboard"), projectionDetail);

  let clientSessionId = "";
  try {
    const session = await requestJson("/client/api/views/1/webrtc/session", {
      method: "POST", headers: clientJsonHeaders(), body: '{"overlayMode":"raw"}',
    }, 200);
    clientSessionId = String(session.sessionId || "");
    assertWebRtcWrapperCreateReadback(session);
  } finally {
    if (clientSessionId) {
      const closed = await requestJson(`/client/api/views/1/webrtc/session/${encodeURIComponent(clientSessionId)}`, {
        method: "DELETE", headers: clientHeaders(),
      }, 200);
      assertWebRtcWrapperDeleteReadback(closed, clientSessionId);
    }
  }
  await assertWebRtcSignalingDeleteRaceReadback();

  const sourceHealth = await opsJson("/ops/api/source-health");
  assertSourceHealthReadback(sourceHealth);
  const healthBulk = await requestJson("/ops/api/source-health/bulk", {
    method: "POST", headers: opsJsonHeaders(), body: '{"operation":"check","sourceIds":["1","999999"]}',
  }, 200);
  assertSourceHealthBulkReadback(healthBulk);

  const sourceCountBeforeDraft = (await opsJson("/ops/api/sources")).sources.length;
  const onvifFixture = fs.readFileSync(path.join(rootDir, "test/fixtures/onvif_live_import_stub.json"), "utf8");
  const onvifDraftText = await requestText("/ops/api/onvif/import-draft", {
    method: "POST", headers: opsJsonHeaders(), body: onvifFixture,
  }, 200);
  const onvifDraft = JSON.parse(onvifDraftText);
  const sourceCountAfterDraft = (await opsJson("/ops/api/sources")).sources.length;
  assertOnvifDraftReadback(onvifDraft, onvifDraftText, sourceCountBeforeDraft, sourceCountAfterDraft);

  const dryRunBefore = observeIncidents ? [readJson(sourceFile),readJson(viewFile)] : null;
  const bulk = await requestJson("/ops/api/channels/bulk", {
    method: "POST",
    headers: opsJsonHeaders(),
    body: JSON.stringify({
      operation: "validate",
      dryRun: true,
      items: [
        { sourceId: "1", source: updatedPayload, view: viewOne },
        { sourceId: "", source: {}, view: {} },
      ],
    }),
  }, 200);
  if (observeIncidents) {
    requireSame([readJson(sourceFile),readJson(viewFile)],dryRunBefore,"bulk dry-run persistence");
    requireSame(bulk.results.map(row => [row.sourceId,row.ok,row.retryable,row.message]),
      [["1",true,false,"validated"],["",false,true,"sourceId is required"]],"bulk dry-run order and reasons");
  }
  const bulkContractCommand = "verify-ops-channel-bulk";
  const bulkContractResult = spawnSync("./server.sh", [bulkContractCommand], { cwd: rootDir, encoding: "utf8" });
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    console.log(JSON.stringify({command:bulkContractCommand, exit:bulkContractResult.status,
      signal:bulkContractResult.signal, stdout:bulkContractResult.stdout, stderr:bulkContractResult.stderr}));
  }
  const bulkContract = { command: bulkContractCommand, status: bulkContractResult.status };
  assertChannelBulkReadback(bulk, await opsJson("/ops/api/sources"), await opsJson("/ops/api/views"), bulkContract);
  await assertRemainingSourceReadModels(onvifDraft, sourceCountBeforeDraft, sourceCountAfterDraft);
  if (observeIncidents) {
    const publication=stageUnpublishedMedia('source-proof-1',eventFile);
    try{await observeRoleWindows(publication);}finally{publication.close();}
    await observeIncidentRecovery();
    const resolutionLifecycle=await observeResolution({eventFile,request:(method,route,body)=>
      method==='GET'?opsJson(route):requestJson(route,{method,headers:opsJsonHeaders(),body:JSON.stringify(body)})});
    console.log(JSON.stringify({resolutionLifecycle}));
    const earlier=await effectSample();
    const reviewAction=await observeReviewAction({eventFile,request:(method,route,body)=>
      method==='GET'?opsJson(route):requestJson(route,{method,headers:opsJsonHeaders(),body:JSON.stringify(body)})});
    const later=await effectSample();
    console.log(JSON.stringify({reviewAction:{...reviewAction,earlier,later}}));
    const {observeManagedPost} = await import("./managed_post_observations.mjs");
    await observeManagedPost({base:httpBase,headers:opsHeaders(),eventFile,stateDir,
      originalFile:managedPostOriginal,between:registryAssetWindow,
      report:row=>console.log(JSON.stringify(row))});
    await observeBulkRecovery();
  }
}

function requireSame(actual, expected, label) {
  // 원문에 위치·인증 정보가 포함될 수 있어 차이의 위치만 보고한다.
  if (!isDeepStrictEqual(actual, expected)) throw new Error(label + " differs");
}

async function requireViewerDenial(route, options = {}) {
  const response = await fetch(httpBase + route, {
    ...options, redirect:"error", signal:AbortSignal.timeout(timeoutMs),
    headers:{...viewerHeaders(), "Content-Type":"application/json"},
  });
  const mime = response.headers.get("content-type");
  const bytes = Buffer.from(await response.arrayBuffer());
  const error = (route.startsWith("/lab/") || route==="/ws/va-metadata") ? "lab scope required" : "operator role and ops:read scope required";
  // 거부 응답이 예상 밖의 내용을 담아도 본문이나 인증 자료를 실패 로그에 남기지 않는다.
  console.log(JSON.stringify({viewerCheck:route.split("?")[0],status:response.status,length:bytes.length}));
  requireSame([response.status,mime?.split(";")[0]],[403,"application/json"],route + " viewer denial");
  let denied;
  try { denied = JSON.parse(bytes.toString()); } catch { throw new Error("invalid denial JSON"); }
  requireSame(denied,{error},route + " denial body");
  observeResponse(options.method || "GET",route,response.status,bytes,{mime,role:"viewer",request:options.body});
  console.log(JSON.stringify({viewerDenied:route.split("?")[0],error,fields:Object.keys(denied)}));
}

async function observeViewerScope(tapRoute) {
  // 서버에 설정한 역할과 실제 응답을 대조한다. 토큰 계정과 세션 계정을 혼합하지 않는다.
  const viewerScopes=["view:read:*","event:read:*","metadata:read:*","dashboard:read:*"];
  const adminScopes=[...viewerScopes,"source:read:*","rule:read:*","debug:read","rule:write","source:write","ops:read","lab:read"];
  for(const [role,headers,scopes] of [["",{},[]],["viewer",viewerHeaders(),viewerScopes],["admin",opsHeaders(),adminScopes]]) {
    const route="/auth/whoami";
    const response=await fetch(httpBase+route,{headers,redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
    const body=await response.text();
    observeHttp(route,{headers},response,body);
    requireSame(response.status,role?200:401,"token identity status");
    let who;
    try { who=JSON.parse(body); } catch { throw new Error("invalid identity JSON"); }
    requireSame([who.authMode,who.authenticated,who.isAuthenticated,who.role,who.scopes.slice().sort()],
      ["token",!!role,!!role,role,scopes.slice().sort()],"token role and scopes");
    if (runtimeCredentialMaterialExposed(who)) throw new Error("identity credential exposure");
    console.log(JSON.stringify({identityRole:who.role,authenticated:who.authenticated,scopes:who.scopes}));
  }
  const visible = await requestJson("/client/api/views",{headers:viewerHeaders()});
  requireSame(visible.views.map(row => row.viewId).sort(),["1","2"],"viewer positive control");
  if (runtimeSourceMaterialExposed(visible) || runtimeSourceUrlExposed(visible) || runtimeCredentialMaterialExposed(visible)) {
    throw new Error("private viewer material");
  }
  const routes = ["/lab/files","/lab/reports","/lab/reports/content","/lab/analysis/metadata","/lab/analysis/image","/lab/analysis/metadata/stream","/ws/va-metadata","/lab/runtime/status","/lab/analysis/capabilities","/lab/analysis/profiles",
    "/lab/analysis/bbox-diagnostics","/lab/analysis/state-dump","/lab/analysis/metrics-dump",
    "/lab/analysis/rules","/lab/analysis/va-rules","/lab/analysis/taps","/lab/analysis/events/records",
    "/lab/analysis/event-post/status","/lab/analysis/event-storage/status","/ops/api/vlm/profiles",
    "/ops/api/vlm/install-connection/dry-run","/ops/api/vlm/rule-suggestion-drafts","/ops/api/events/reviews"];
  for (const suffix of ["","/metadata","/metadata/stream","/bbox-diagnostics","/state-dump","/metrics-dump",
    "/events","/snapshot.jpg","/overlay.jpg"]) routes.push(tapRoute + suffix);
  const before = await effectSample();
  routes.push("/lab/analysis/events/evidence","/lab/analysis/events/evidence/bundle-token");
  for (const route of routes) await requireViewerDenial(route);
  requireSame(await effectSample(),before,"viewer reads");
  requireSame((await opsJson(tapRoute)).tap.hasLatestFrame,true,"live tap after viewer reads");
}

async function observeBulkRecovery() {
  const route = "/ops/api/channels/bulk";
  const initial = {sources:readJson(sourceFile).sources, views:readJson(viewFile).views};
  const items = ["1","2"].map(sourceId => ({
    sourceId, source:initial.sources.find(row => row.sourceId === sourceId),
    view:initial.views.find(row => row.viewId === sourceId),
  }));
  async function readback(stage, disabled) {
    const disk = {sources:readJson(sourceFile).sources, views:readJson(viewFile).views};
    const sources = (await opsJson("/ops/api/sources")).sources;
    const views = (await opsJson("/ops/api/views")).views;
    const links = rows => rows.map(({sourceId,viewId,enabled}) => ({sourceId,viewId,enabled}));
    for (const [key, rows] of Object.entries({sources,views})) {
      const expected = links(initial[key]).map(row => disabled.includes(row.sourceId) ? {...row,enabled:false} : row);
      requireSame(links(rows), expected, stage + " API " + key);
      requireSame(links(disk[key]), expected, stage + " persisted " + key);
      requireSame(disk[key].filter(row => !disabled.includes(row.sourceId)),
        initial[key].filter(row => !disabled.includes(row.sourceId)), stage + " unaffected " + key);
    }
    const visible = (await clientJson("/client/api/views")).views.map(row => row.viewId).sort();
    requireSame(visible, ["1","2"].filter(id => !disabled.includes(id)), stage + " client links");
    console.log(JSON.stringify({bulkStage:stage,sources:links(disk.sources),views:links(disk.views),visible}));
  }
  async function submit(operation, batch, messages) {
    const body = JSON.stringify({operation,dryRun:false,items:batch});
    const result = await requestJson(route,{method:"POST",headers:opsJsonHeaders(),body});
    const expected = batch.map(({sourceId}, index) => {
      const message = messages[index];
      const ok = message !== "source locator is missing";
      return {sourceId,resultSourceId:sourceId,resultViewId:sourceId,ok,retryable:!ok,message,
        rollbackMode:"restore",rollbackSourceId:sourceId,auditTarget:"channel:" + sourceId};
    });
    const failed = expected.filter(row => !row.ok).length;
    requireSame(result.results, expected, operation + " ordered bulk outcomes");
    requireSame(result.auditTargets, expected.map(row => row.auditTarget), operation + " audit targets");
    requireSame([result.operation,result.dryRun,result.okCount,result.failCount,result.partialFailure],
      [operation,false,batch.length-failed,failed,failed > 0 && failed < batch.length], operation + " totals");
    console.log(JSON.stringify({bulkOperation:operation,results:result.results}));
  }
  await requireViewerDenial(route,{method:"POST",body:JSON.stringify({operation:"disable",dryRun:false,items})});
  await readback("denied",[]);
  await submit("disable",[items[0],{...items[1],source:{}}],["disabled","source locator is missing"]);
  await readback("partial",["1"]);
  await submit("disable",[items[1]],["disabled"]);
  await readback("retry",["1","2"]);
  await submit("rollback",items,["rollback-restored","rollback-restored"]);
  await readback("restored",[]);
}

// 저장된 소스·뷰에서 후보 분모와 그룹을 재구성한다. 미실행과 승인 대기를 구별한다.
function verifyReadiness(models) {
  const live = name => models.get("/ops/api/live-operations/" + name);
  const impact = live("simulation/impact-diff");
  const local = live("simulation/safe-apply-readiness");
  const cross = models.get("/ops/api/site-operations/cross-site-safe-apply-readiness");
  const sources = readJson(sourceFile).sources;
  const views = readJson(viewFile).views;
  const states = {sourceRecheck:"approval-needed",recovery:"blocked",maintenance:"field-needed",
    clientNotice:"ready",ruleFollowUp:"not-run"};
  const count = sources.length * Object.keys(states).length;
  const lists = [live("command-plan").commandPlanCandidates,live("simulation/command-plan-dry-run").commandPlanDryRunResults,
    impact.sourceRuleImpactDiffs,local.safeApplyReadinessItems,cross.crossSiteSafeApplyReadinessItems];
  for (const rows of lists) requireSame(rows.length,count,"candidate denominator");
  const evidence = [];
  for (const source of sources) {
    const group = sources.filter(row => row.site === source.site).map(row => row.sourceId).sort();
    const refs = views.filter(row => group.includes(row.sourceId)).map(row => "PublishedView:" + row.viewId).sort();
    for (const [type,state] of Object.entries(states)) {
      const label = source.sourceId + "/" + type;
      const [plan,dry,diff,gate,site] = lists.map(rows => {
        const matches = rows.filter(row => row.sourceId === source.sourceId && row.candidateType === type);
        requireSame(matches.length,1,label + " membership");
        return matches[0];
      });
      if (!plan.candidateId || !plan.blockedReason) throw new Error(label + " missing candidate or reason");
      for (const row of [dry,diff,gate,site]) requireSame(row.candidateId,plan.candidateId,label + " linkage");
      const health = ["sourceRecheck","recovery"].includes(type);
      const risk = type === "ruleFollowUp";
      const notice = type === "clientNotice";
      requireSame([diff.sourceHealthDiff,diff.eventRiskDiff,diff.clientImpactDiff],[
        health ? "sourceHealthDiff: simulated health may improve after operator action" : "sourceHealthDiff: no source health change",
        risk ? "eventRiskDiff: simulated rule follow-up may reduce repeat event risk" : "eventRiskDiff: no EventRecord payload change",
        notice ? "clientImpactDiff: viewer-safe notice candidate" : "clientImpactDiff: viewer-safe summary only",
      ],label + " impact");
      requireSame(dry.blockers,[plan.blockedReason],label + " dry run");
      requireSame([dry.dryRunComputed,dry.sourceRecheckExecuted,dry.recoveryExecuted,dry.maintenanceStarted,
        dry.clientNoticeSent,dry.ruleFollowUpApplied],[true,false,false,false,false,false],label + " dry run effects");
      requireSame(diff.blockers,dry.blockers,label + " diff reasons");
      const field = type === "maintenance";
      const blockers = notice ? [] : [plan.blockedReason];
      if (field) blockers.push("field-evidence-required");
      if (risk) blockers.push("dry-run-not-run");
      for (const row of [gate,site]) requireSame([row.readinessState,row.operatorApprovalRequired,row.fieldEvidenceRequired],
        [state,!notice,field],label + " gate");
      requireSame(gate.blockers,blockers,label + " local blockers");
      const siteReasons = [...blockers];
      if (!notice) siteReasons.push("operator-approval-required");
      if (field) siteReasons.push("field-evidence-required");
      requireSame(site.blockers,siteReasons,label + " site blockers");
      requireSame([...site.affectedSourceIds].sort(),group,label + " site sources");
      requireSame([...site.affectedClientRefs].sort(),refs,label + " site views");
      requireSame(site.crossSiteReviewRequired,refs.length > 1 || field,label + " site review");
      evidence.push({sourceId:source.sourceId,type,health:diff.sourceHealthDiff,risk:diff.eventRiskDiff,
        client:diff.clientImpactDiff,state:gate.readinessState,blockers:gate.blockers,siteReasons:site.blockers});
    }
  }
  const n = sources.length;
  const summary = impact.sourceRuleImpactDiffSummary;
  requireSame([summary.diffCount,summary.sourceHealthDiffCount,summary.eventRiskDiffCount,summary.clientImpactDiffCount,
    summary.ruleChangeCandidateCount,summary.blockedCount],[count,2*n,n,count,n,count],"impact totals");
  for (const [model,totals,rows] of [[local,local.safeApplyReadinessSummary,local.safeApplyReadinessItems],
    [cross,cross.crossSiteSafeApplyReadinessSummary,cross.crossSiteSafeApplyReadinessItems]]) {
    requireSame([...model.readinessStateCatalog].sort(),Object.values(states).sort(),"readiness catalog");
    requireSame([totals.itemCount,totals.readyCount,totals.blockedCount,totals.approvalNeededCount,totals.fieldNeededCount,
      totals.notRunCount,totals.blockerCount],[count,n,n,n,n,n,rows.reduce((sum,row) => sum + row.blockers.length,0)],"gate totals");
  }
  for (const model of [impact,local,cross]) {
    const flags = ["automaticApplyPerformed","sourceRegistryWritePerformed","publishedViewWritePerformed",
      "ruleRegistryWritePerformed","eventRecordWritePerformed","opsAuditWritePerformed"];
    if (model === impact) {
      requireSame(model.boundaries.diffOnly,true,"impact diff only");
      flags.push("sourceHealthChangedPersisted","eventRiskChangedPersisted","clientImpactChangedPersisted","sourceChangeApplied","ruleFollowUpApplied");
    } else flags.push("safeApplyPerformed","clientNoticeSent","fieldSmokeExecuted");
    requireSame([model.boundaries.opsOnly,model.boundaries.readOnly],[true,true],"projection scope");
    for (const flag of flags) requireSame(model.boundaries[flag],false,flag);
    if (runtimeSourceMaterialExposed(model) || runtimeSourceUrlExposed(model) || runtimeCredentialMaterialExposed(model)) {
      throw new Error("private projection material");
    }
  }
  console.log(JSON.stringify({readinessCandidates:count,sourceCount:n,evidence}));
}

// 전송 실패와 회복 사이에 실제로 저장된 분석 규칙이 있다. 같은 서버에서 권한별 자산을 읽는다.
async function registryAssetWindow() {
  const pin=data=>createHash("sha256").update(data).digest("hex");
  const snapshot=async()=>{
    const bytes=fs.readFileSync(analysisFile);
    const result={file:pin(bytes),responses:[]};
    if(!bytes.length || !fs.lstatSync(analysisFile).isFile())throw new Error("missing committed registry");
    for(const route of ["/lab/analysis/profiles","/lab/analysis/rules","/lab/analysis/va-rules","/ops/api/vlm/profiles"]){
      const response=await fetch(httpBase+route,{headers:opsHeaders(),redirect:"error",signal:AbortSignal.timeout(timeoutMs)});
      const raw=Buffer.from(await response.arrayBuffer());
      if(response.status!==200 || !JSON.parse(raw))throw new Error("missing registry response");
      result.responses.push({route,status:response.status,sha256:pin(raw)});
    }
    return result;
  };
  const before=await snapshot(),start=Date.now();
  const requests=await observeBundleAssets(httpBase,rootDir,{headers:opsHeaders(),role:"admin"});
  const after=await snapshot();
  requireSame(after,before,"persisted analysis registry");
  return {before,start,requests,end:Date.now(),after};
}

async function effectSample() {
  const files = {};
  for (const file of [sourceFile,viewFile,eventFile,analysisFile]) {
    files[path.basename(file)] = fs.existsSync(file) ? createHash("sha256").update(fs.readFileSync(file)).digest("hex") : null;
  }
  const audit = await opsJson("/ops/api/audit?limit=200");
  if (audit.hasMore || audit.entries.length !== audit.total) throw new Error("incomplete audit denominator");
  const runtime = await opsJson("/ops/api/runtime/status");
  const post = await opsJson("/lab/analysis/event-post/status");
  const storage = await opsJson("/lab/analysis/event-storage/status");
  const counts = (row, names) => Object.fromEntries(names.map(name => {
    if (!Number.isSafeInteger(row[name]) || row[name] < 0) throw new Error("invalid effect counter " + name);
    return [name,row[name]];
  }));
  // 감사 엔트리 전체를 검사한다. 미기록 동작을 이 수치만으로 입증하지 않는다.
  if(audit.entries.some(row=>typeof row.action!=="string" || !row.action))throw new Error("unidentified audit action");
  const exports=audit.entries.filter(row=>row.action==="export-bundle");
  if(exports.some(row=>row.area!=="events" || typeof row.after?.releaseSafe!=="boolean"))
    throw new Error("unidentified export scope");
  const sample = {files,exportCount:exports.length,publishCount:exports.filter(row=>row.after.releaseSafe).length,
    auditCount:audit.total,auditSha256:createHash("sha256").update(JSON.stringify(audit.entries)).digest("hex"),
    sessions:counts(runtime.sessionManager,["activeSessions","resourceActiveSessions","activeAnalysisTaps"]),
    activity:counts(runtime.debugCounters,["analysisTapCreatedCount","sharedStreamSubscriberAddedCount","rtspEgressSessionCreatedCount"]),
    post:counts(post,["queueSize","enqueuedCount","sentCount","failedCount","droppedCount"]),
    storage:counts(storage,["queueSize","enqueuedCount","storedCount","writeFailedCount","droppedCount"])};
  console.log(JSON.stringify({effects:sample,monotonicNs:String(process.hrtime.bigint())}));
  return sample;
}

async function compareBundleProjections(models, baseline) {
  const additional = [
    "source-registry/continuity-drill/contract","live-operations/simulation/client-notice-preview",
    "live-operations/simulation/rule-va-what-if-replay-pack","site-operations/client-notice-by-site-view-group",
    "site-operations/rule-va-what-if-by-site","actions/route-boundary","actions/capability-contract",
    "actions/request-ledger","actions/approval-decision-gate","actions/readiness-preflight",
    "actions/source-recheck-pilot","actions/client-notice-draft-queue","actions/rule-draft-package",
    "actions/outcome-reconciliation","actions/receipt-bundle","actions/execution-deferral-decision",
  ];
  for (const suffix of additional) {
    const route = "/ops/api/" + suffix;
    models.set(route,await opsJson(route));
  }
  const identities = models.get("/ops/api/source-registry/snapshot").sourceIdentity;
  const views = readJson(viewFile).views;
  requireSame(identities.map(row => [row.sourceId,row.enabled,row.publishedViews.map(view => view.viewId).sort()]),
    readJson(sourceFile).sources.map(row => [row.sourceId,row.enabled,
      views.filter(view => view.sourceId === row.sourceId).map(view => view.viewId).sort()]),"stored registry links");
  verifyReadiness(models);
  for (const route of models.keys()) await requireViewerDenial(route);
  const before = await effectSample();
  requireSame(before,baseline,"projection and viewer read effects");
  const assets = await observeBundleAssets(httpBase,rootDir,{headers:opsHeaders(),role:"admin"});
  requireSame(await effectSample(),before,"bundle effects");
  const after = new Map();
  const changed = [];
  for (const [route,original] of models) {
    const current = await opsJson(route);
    after.set(route,current);
    // 생성·확인 시각만 정규화하고 필드 존재, null, 순서와 나머지 원본 값을 대조한다.
    const normalize = value => JSON.stringify(value,function(key,item) {
      const sampled = key === "generatedAt" || key === "checkedAt" || (key === "at" && this.type === "current-health");
      return sampled && typeof item === "string" ? "[clock]" : item;
    });
    const left = normalize(original);
    const right = normalize(current);
    const previous = createHash("sha256").update(left).digest("hex");
    const next = createHash("sha256").update(right).digest("hex");
    console.log(JSON.stringify({comparedProjection:route,previous,next}));
    if (left !== right) changed.push({route,fields:differences(JSON.parse(right),JSON.parse(left))});
  }
  if (changed.length) throw new Error("bundle projection drift " + JSON.stringify(changed));
  verifyReadiness(after);
  requireSame(await effectSample(),before,"projection readback effects");
  console.log(JSON.stringify({bundleRequests:assets,comparedProjections:models.size,viewerDenials:models.size}));
}

// 같은 사건을 두 번 읽는다. 파일 소스만 실제 탭으로 복구하고 비활성·미등록 대조군은 유지한다.
// token 모드의 실제 응답만 담는다. 계정 생성·세션 전환과 화면 효과는 별도 UI 조작에 결속한다.
async function observeRoleWindows(publication) {
  const {features}=readJson(path.join(rootDir,"test/fixtures/current_feature_registry.json"));
  const definitions=features.filter(f=>gateWindows.has(f.id));
  assert(definitions.length===gateWindows.size,"missing stabilization registration");
  const targets=new Map(definitions.flatMap(f=>gateTargets(f).map(row=>[row.join(" "),row])));
  const actors={anonymous:{},admin:opsHeaders(),viewer:viewerHeaders(),integrator:{Authorization:"Bearer "+integratorToken},operator:{Authorization:"Bearer "+operatorToken}};
  const rows=[];
  const before=await effectSample();
  console.log(JSON.stringify({roleWindow:"before",sample:before}));
  for(const [role,route] of targets.values()){
    assert(Object.hasOwn(actors,role) && /^\/[a-zA-Z0-9/-]*$/.test(route) && !route.startsWith("//"),"invalid observation path");
    const response=await fetch(httpBase+route,{headers:actors[role],redirect:"manual",signal:AbortSignal.timeout(timeoutMs)});
    const body=Buffer.from(await response.arrayBuffer());
    const text=body.toString("utf8");
    const type=response.headers.get("content-type")?.split(";")[0];
    const value=type==="application/json"?JSON.parse(text):null;
    const location=response.headers.get("location");
    const exposed=runtimeCredentialMaterialExposed(text) || !!(value &&
      (/"(?:passwordHash|passwordHistory|tokenHash)"\s*:/.test(text) ||
        ["viewer","integrator"].includes(role) && (runtimeSourceMaterialExposed(value)||runtimeSourceUrlExposed(value))));
    const entry={role,route,method:"GET",status:response.status,type,bytes:body.length,exposed,
      location:location?.match(/^\/[a-zA-Z/-]*$/)?.[0]??null,sha256:createHash("sha256").update(body).digest("hex"),
      data:publicFields(value,"",2048),models:modelFields(route,value)};
    if(role==="operator" && route==="/ops/rules")entry.generatedId=generatedIdFields(text);
    if(role==="operator" && route==="/ops/api/events/reviews"){
      entry.publication=publication.observe([role,entry.method,route,response.status],text);
      entry.publication.returned=publication.close();
    }
    console.log(JSON.stringify({roleWindow:"response",sample:entry}));
    rows.push(entry);
  }
  const after=await effectSample();
  console.log(JSON.stringify({roleWindow:"after",sample:after}));
  for(const key of ["files","post","storage","sessions","activity"])requireSame(after[key],before[key],"role reads "+key);
  requireSame([before.auditCount,before.auditSha256],[after.auditCount,after.auditSha256],"role audit");
  for(const definition of definitions)readGateWindow(rows,definition);
}

async function observeIncidentRecovery() {
  const hashes = () => [eventFile, sourceFile, viewFile].map(file =>
    createHash("sha256").update(fs.readFileSync(file)).digest("hex"));
  const before = hashes();
  const health = async () => (await opsJson("/ops/api/source-health")).sourceHealth;
  const audit = async () => (await opsJson("/ops/api/audit?area=channels&action=source-health-state-change&target=source%3A1")).entries;
  const offline = await incidentSample(await health(), false);
  const previous = new Set((await audit()).map(row => row.id));
  const tap = await requestJson("/lab/analysis/taps?file=sample_h264.mp4&va=1&detector=dummy&fps=4&maxQueue=1",
    {method:"POST",headers:opsHeaders()}, 200);
  assert(typeof tap.tapId === "string" && tap.tapId.length > 0, "SRC-036 managed file tap missing");
  const route = "/lab/analysis/taps/" + encodeURIComponent(tap.tapId);
  let live, changes;
  try {
    const deadline = Date.now() + timeoutMs;
    // 첫 상태 조회 전에 프레임을 기다려 감사 기록의 출발점과 도착점을 고정한다.
    while (true) {
      const sample = (await opsJson(route)).tap;
      if (sample?.tapId === tap.tapId && sample.decodedFrames > 0 && sample.hasLatestFrame === true) break;
      if (Date.now() >= deadline) throw new Error("SRC-036 file tap did not decode");
      await delay(100);
    }
    live = await incidentSample(await health(), true);
    await observeViewerScope(route);
    changes = (await audit()).filter(row => !previous.has(row.id));
    assert(changes.length === 1 && changes[0].area === "channels" &&
      changes[0].action === "source-health-state-change" && changes[0].target === "source:1" &&
      changes[0].before?.status === "offline" && changes[0].before.reason === "no-subscriber" &&
      changes[0].after?.status === "live" && changes[0].after.reason === "receiving",
      "SRC-036 health transition audit differs");
  } catch (error) {
    console.error("incident observation first failure", error);
    throw error;
  } finally {
    await requestJson(route, {method:"DELETE",headers:opsHeaders()}, 200);
  }
  assert(!(await opsJson("/lab/analysis/taps")).taps.some(item => item.tapId === tap.tapId),
    "SRC-036 managed tap not released");
  const after = hashes();
  assert(before.every((hash,index) => hash === after[index]), "SRC-036/037 event or registry bytes changed");
  const {action,target,before:from,after:to} = changes[0];
  console.log(JSON.stringify({incidentRecovery:{offline,live,before,after,
    audit:{action,target,from:[from.status,from.reason],to:[to.status,to.reason]}}}));
}

async function incidentSample(health, live) {
  const workspace = (await opsJson("/ops/api/events/reviews")).unifiedResolutionWorkspace;
  const summary = workspace.operatorRecheckRecoveryQueueSummary;
  const correlation = workspace.incidentSourceCorrelationSummary;
  const queued = live ? 2 : 3;
  assert(workspace.resolutionQueue.length === 3 && correlation.itemCount === 3 &&
    correlation.sourceRecheckRequired === queued && correlation.sourceClear === 3 - queued &&
    summary.itemCount === 3 && summary.queuedForRecheck === queued && summary.retryCandidates === queued &&
    summary.cleared === 3 - queued && summary.dryRunReady === 0 && summary.dryRunNotRun === queued,
    "SRC-036/037 incident and failed-only queue totals differ");
  const rows = incidentSources.map(sourceId => {
    const eventId = "source-proof-" + sourceId;
    const item = workspace.resolutionQueue.find(row => row.eventId === eventId);
    const actual = health.find(row => row.sourceId === sourceId);
    const missing = sourceId === "999999";
    const clear = sourceId === "1" && live;
    const status = missing ? "not-registered" : clear ? "live" : "offline";
    const reason = missing ? "source-health-missing" : clear ? "receiving" : sourceId === "1" ? "no-subscriber" : "disabled";
    assert(missing ? !actual : actual?.status === status && actual.reason === reason && !actual.warnings.length,
      "SRC-036 isolated source state differs");
    const r = item?.sourceReliability, c = item?.incidentSourceCorrelation, q = item?.operatorRecheckRecoveryQueue;
    assert(item?.sourceId === sourceId && c?.schema === "media-server.ops.v330-incident-source-correlation.v1" &&
      q?.schema === "media-server.ops.v330-operator-recheck-recovery-queue.v1" && [r,c,q].every(row => row?.sourceId === sourceId) &&
      c.eventId === eventId && q.eventId === eventId && r.sourceHealthPresent === !missing &&
      [r,c].every(row => row.sourceHealthStatus === status && row.sourceHealthReason === reason) &&
      c.recentFailureContext === r.recentFailureContext && c.sourceHealthAuditLinked === true &&
      c.sourceAuditRoute === "/ops/sources#auditArea=channels&auditPreset=source-health-state-change" &&
      c.sourceCauseCategory === (missing ? "source-context-missing" : clear ? "source-clear" : "source-health-degraded") &&
      c.sourceRecheckRequired === !clear, "SRC-036 incident/source reliability or audit link differs");
    assert(q.failedOnlyRecheck === true && q.recheckStatus === (clear ? "not-required" : "required") &&
      q.queueStatus === (clear ? "cleared" : "queued-operator-note-required") &&
      q.retryCandidate === (clear ? "none" : missing ? "source-mapping-recheck" : "source-health-recheck") &&
      q.retryCandidateAvailable === !clear && q.dryRunResultStatus === (clear ? "not-required" : "blocked-not-run") &&
      q.recoveryQueueWritePerformed === false && q.persistentRecoveryQueueCreated === false &&
      q.autoRecoveryApplied === false && q.externalRecoveryPerformed === false &&
      [c,q].every(row => row.eventRecordWritePerformed === false && row.sourceRegistryWritePerformed === false &&
        row.publishedViewWritePerformed === false && row.viewerClientExposureAdded === false &&
        row.sourceUrlExposed === false && row.rawJsonExposed === false),
      "SRC-037 failed-only selection or read-only boundary differs");
    return {eventId:c.eventId, sourceId:c.sourceId, health:c.sourceHealthStatus, reason:c.sourceHealthReason,
      present:r.sourceHealthPresent, cause:c.sourceCauseCategory, required:c.sourceRecheckRequired,
      queue:q.queueStatus, retry:q.retryCandidate, available:q.retryCandidateAvailable, dryRun:q.dryRunResultStatus};
  });
  return {rows,queued:summary.queuedForRecheck,cleared:summary.cleared,retries:summary.retryCandidates,
    recheckRequired:correlation.sourceRecheckRequired,sourceClear:correlation.sourceClear};
}

function assertSourceKindCreateReadback(created, listed, stored) {
  const byId = new Map(created.map(item => [String(item.sourceId), item]));
  const listedIds = new Set(listed.map(item => String(item.sourceId)));
  const storedIds = new Set(stored.map(item => String(item.sourceId)));
  assert(byId.get("1")?.mutationStatus === "created" && byId.get("1")?.kind === "file" && byId.get("1")?.file === "sample_h264.mp4" && listedIds.has("1") && storedIds.has("1"), "SRC-001 file source API/list/storage readback failed");
  assert(byId.get("2")?.kind?.toUpperCase() === "RTSP" && byId.get("2")?.rtspUrl?.startsWith("rtsp://") && listedIds.has("2") && storedIds.has("2"), "SRC-002 rtsp source API/list/storage readback failed");
  assert(byId.get("3")?.kind === "hls" && byId.get("3")?.httpUrl?.endsWith(".m3u8") && listedIds.has("3") && storedIds.has("3"), "SRC-003 hls source API/list/storage readback failed");
  assert(byId.get("4")?.kind === "whep" && byId.get("4")?.whepUrl?.includes("/whep") && listedIds.has("4") && storedIds.has("4"), "SRC-004 whep source API/list/storage readback failed");
  assert(byId.get("5")?.kind === "webrtc" && byId.get("5")?.webrtcSourceId === "whip-published-5" && listedIds.has("5") && storedIds.has("5"), "SRC-005 webrtc WHIP-published source API/list/storage readback failed");
}

function assertSourceListReadback(payload, stored) {
  const listedManaged = (payload.sources || []).filter(item => managedSourceIds.has(String(item.sourceId)));
  const storedManaged = stored.filter(item => managedSourceIds.has(String(item.sourceId)));
  assert(payload.status === "registry" && Array.isArray(payload.sources) && listedManaged.length === storedManaged.length && listedManaged.length === 5, "SRC-006 source list count/status API-storage readback failed");
}

function assertSourceDetailProjectionReadback(sources) {
  const source = sources.find(item => String(item.sourceId) === "1");
  assert(source?.displayName === "File Source" && source?.kind === "file" && source?.enabled === true && source?.zone === "North", "SRC-007 source field projection readback failed");
}

function assertSourceCreateValidationReadback(invalidStatus, invalid, sources) {
  assert(invalidStatus === 400 && Boolean(invalid.error) && !sources.some(item => String(item.sourceId) === ""), "SRC-008 invalid source create rejection and successful row preservation failed");
}

function assertSourceUpdateReadback(response, listed, stored) {
  const api = (listed.sources || []).find(item => String(item.sourceId) === "1");
  const disk = (stored.sources || []).find(item => String(item.sourceId) === "1");
  const sourcePayloadReadback = api;
  assert(response.status === "updated" && sourcePayloadReadback?.displayName === "File Source Updated" && sourcePayloadReadback?.zone === "South" && disk?.displayName === sourcePayloadReadback.displayName && disk?.zone === sourcePayloadReadback.zone, "SRC-009 source PUT/list/storage update readback failed");
}

function assertSourceSoftDisableReadback(response, listed, stored, clientBody, sessionBody) {
  const api = (listed.sources || []).find(item => String(item.sourceId) === "1");
  const disk = (stored.sources || []).find(item => String(item.sourceId) === "1");
  assert(response.status === "disabled" && api?.enabled === false && disk?.enabled === false && clientBody.includes("not available") && sessionBody.includes("not available"), "SRC-010 source DELETE soft-disable and client/session blocked readback failed");
}

function assertSourceEnabledBoundaryReadback(listed, clientBody) {
  const api = (listed.sources || []).find(item => String(item.sourceId) === "1");
  assert(api?.enabled === false && clientBody.includes("PublishedView source is not available"), "SRC-011 disabled source client forbidden boundary readback failed");
}

function assertSourceReenableReadback(clientDetail, stored) {
  const disk = (stored.sources || []).find(item => String(item.sourceId) === "1");
  assert(clientDetail.ok === true && clientDetail.view?.sourceId === "1" && disk?.enabled === true, "SRC-011 source re-enable API/storage/client readback failed");
}

function assertSourceHealthReadback(payload) {
  assert(payload.ok === true && payload.schema === "media-server.ops.source-health.v1" && Array.isArray(payload.sourceHealth) && typeof payload.summary === "object", "SRC-012 source health API schema/status readback failed");
}

function assertSourceHealthBulkReadback(payload) {
  assert(payload.ok === true && payload.schema === "media-server.ops.source-health.bulk.v1" && payload.requestedCount === 2 && Array.isArray(payload.results) && payload.results.some(item => item.sourceId === "999999" && item.reason === "not-found"), "SRC-013 source health bulk schema/count/status readback failed");
}

function assertOnvifDraftReadback(payload, raw, beforeCount, afterCount) {
  const forbidden = ["\"credentialRef\":", "operator-entered-secret", "/onvif/device_service"];
  assert(payload.ok === true && payload.status === "onvifImportDraft" && payload.notSaved === true && beforeCount === afterCount && forbidden.every(token => !raw.includes(token)), "SRC-014 ONVIF draft no-save/redaction readback failed");
}

function assertChannelBulkReadback(payload, sources, views, bulkContract) {
  const managedSources = (sources.sources || []).filter(item => managedSourceIds.has(String(item.sourceId)));
  const managedViews = (views.views || []).filter(item => managedViewIds.has(String(item.viewId)));
  assert(bulkContract.command === "verify-ops-channel-bulk" && bulkContract.status === 0 && payload.status === "ops-channel-bulk" && payload.dryRun === true && payload.partialFailure === true && payload.okCount === 1 && payload.failCount === 1 && Array.isArray(payload.results) && managedSources.length === 5 && managedViews.length === 2, "SRC-015 channel bulk dry-run partial-failure/no-mutation readback failed");
}

function assertPublishedViewListReadback(payload, stored) {
  const listedManaged = (payload.views || []).filter(item => managedViewIds.has(String(item.viewId)));
  const storedManaged = (stored.views || []).filter(item => managedViewIds.has(String(item.viewId)));
  assert(payload.status === "registry" && Array.isArray(payload.views) && listedManaged.length === 2 && listedManaged.length === storedManaged.length, "SRC-016 PublishedView list count/storage readback failed");
}

function assertPublishedViewCreateReadback(first, second, clientList) {
  const ids = new Set((clientList.views || []).map(item => String(item.viewId)));
  assert(first.status === "created" && second.status === "created" && ids.has("1") && ids.has("2"), "SRC-017 PublishedView create/client selection readback failed");
}

function assertPublishedViewUpdateReadback(response, clientDetail, stored) {
  const disk = (stored.views || []).find(item => String(item.viewId) === "1");
  assert(response.status === "updated" && clientDetail.view?.displayName === "View One Updated" && clientDetail.view?.sourceId === "2" && disk?.sourceId === "2" && disk?.defaultRuleId === "13", "SRC-018 PublishedView PUT/source/rule/storage readback failed");
}

function assertPublishedViewSoftDisableReadback(response, listed, stored, clientBody, sessionBody) {
  const api = (listed.views || []).find(item => String(item.viewId) === "1");
  const disk = (stored.views || []).find(item => String(item.viewId) === "1");
  assert(response.status === "disabled" && api?.enabled === false && disk?.enabled === false && clientBody.includes("PublishedView not found") && sessionBody.includes("PublishedView not found"), "SRC-019 PublishedView DELETE soft-disable and client/session blocked readback failed");
}

function assertPublishedViewEnabledBoundaryReadback(listed, clientBody) {
  const api = (listed.views || []).find(item => String(item.viewId) === "1");
  assert(api?.enabled === false && clientBody.includes("PublishedView not found"), "SRC-020 inactive PublishedView client forbidden boundary readback failed");
}

function assertViewSourceMappingReadback(clientDetail, expectedSourceId) {
  assert(clientDetail.ok === true && clientDetail.view?.viewId === "1" && clientDetail.view?.sourceId === expectedSourceId, "SRC-021 view-source mapping client readback failed");
}

function assertAllowedRuleListReadback(clientDetail, expectedRuleIds) {
  assert(JSON.stringify(clientDetail.view?.allowedRuleIds || []) === JSON.stringify(expectedRuleIds), "SRC-022 PublishedView allowedRuleIds client detail readback failed");
}

function assertClientViewScopeProjectionReadback(list, detail) {
  const listIds = new Set((list.views || []).map(item => String(item.viewId)));
  assert(listIds.has("1") && listIds.has("2") && detail.view?.viewId === "1" && !JSON.stringify(list).includes("rtspUrl") && !JSON.stringify(detail).includes('"file":'), "SRC-023 client view scope projection and locator redaction readback failed");
}

function assertWebRtcWrapperCreateReadback(session) {
  assert(typeof session.sessionId === "string" && session.sessionId.length > 0 && typeof session.offer === "string" && session.offer.includes("v=0"), "SRC-024 WebRTC client wrapper session create readback failed");
}

function assertWebRtcWrapperDeleteReadback(closed, sessionId) {
  assert(closed.ok === true && sessionId.length > 0, "SRC-024 WebRTC client wrapper session delete readback failed");
}

async function assertWebRtcSignalingDeleteRaceReadback() {
  const raceStatuses = [];
  let acceptedIceRequests = 0;
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const session = await requestJson("/client/api/views/1/webrtc/session", {
      method: "POST", headers: clientJsonHeaders(), body: '{"overlayMode":"raw"}',
    }, 200);
    const sessionId = String(session.sessionId || "");
    assertWebRtcWrapperCreateReadback(session);
    const sessionPath = `/client/api/views/1/webrtc/session/${encodeURIComponent(sessionId)}`;
    const iceRequests = Array.from({ length: 8 }, (_, candidateIndex) =>
      requestJsonAllowStatuses(sessionPath, {
        method: "POST",
        headers: clientJsonHeaders(),
        body: JSON.stringify({
          candidate: `candidate:${candidateIndex} 1 UDP 2122252543 127.0.0.1 ${9 + candidateIndex} typ host`,
          sdpMLineIndex: 0,
        }),
      }, new Set([200, 404])),
    );
    await delay(0);
    const closedRequest = requestJsonAllowStatuses(sessionPath, {
      method: "DELETE", headers: clientHeaders(),
    }, new Set([200]));
    const [iceResults, closed] = await Promise.all([Promise.all(iceRequests), closedRequest]);
    acceptedIceRequests += iceResults.filter(result => result.status === 200).length;
    assert(closed.payload?.ok === true, `MEDIA-026 concurrent signaling/delete close iteration ${iteration}`);
    raceStatuses.push(`${iceResults.map(result => result.status).join("+")}/${closed.status}`);
  }
  const views = await clientJson("/client/api/views");
  assert(acceptedIceRequests > 0, "MEDIA-026 signaling operation entered before concurrent delete");
  assert(Array.isArray(views.views), "MEDIA-026 server health readback after signaling/delete race");
  console.log(`[pass] MEDIA-026 WebRTC signaling/delete race acceptedIce=${acceptedIceRequests} ${raceStatuses.join(",")}`);
}

function assertViewDashboardReadback(dashboard, detail) {
  assert(dashboard.ok === true && dashboard.view?.viewId === "1" && detail.view?.viewId === "1" && detail.view?.showDashboard === true, "SRC-025 view-scoped Dashboard assigned-view readback failed");
}

async function assertRemainingSourceReadModels(onvifDraft, sourceCountBeforeDraft, sourceCountAfterDraft) {
  const sourceRegistryBefore = fs.readFileSync(sourceFile, "utf8");
  const publishedViewRegistryBefore = fs.readFileSync(viewFile, "utf8");
  const clientEventsRoute = "/client/api/views/{id}/events";
  // 단독 호출은 기존 명령을 직접 실행한다. 공식 실행에서는 같은 소유자의 실제 세 로그만 공유한다.
  const shared=new Map();
  if(observeIncidents && process.env.MEDIA_SERVER_SOURCE_CHECKS){
    const output=path.dirname(process.env.MEDIA_SERVER_MANAGED_POST_ORIGINAL);
    const active=activeInvocation(rootDir,output);
    assert(active.suite==='stabilization' && active.root===output,'foreign source check owner');
    const refs=JSON.parse(process.env.MEDIA_SERVER_SOURCE_CHECKS);
    for(const command of ['verify-v390-onvif-credential-provider-status','verify-v390-backup-recovery-handoff-validation','verify-v390-conditional-field-ai-decisions']){
      const ref=refs[command],file=ref.logPath;
      assert(path.dirname(path.dirname(file))===path.join(output,'runs') && fs.realpathSync(file)===file &&
        path.basename(file).endsWith('-'+command.slice(7)+'.log') && Number.isInteger(ref.exit) &&
        createHash('sha256').update(fs.readFileSync(file)).digest('hex')===ref.sha256,'unbound source check');
      shared.set(command,ref);
    }
  }
  const canonicalCommands = new Map([
    "verify-v340-recovery-candidate-package",
    "verify-v340-source-health-replay-drift-diff",
    "verify-v350-live-operations-graph-contract",
    "verify-v350-operations-command-plan-contract",
    "verify-v350-staged-change-plan-impact-preview",
    "verify-v360-simulation-input-contract",
    "verify-v360-command-plan-dry-run-simulator",
    "verify-v360-source-rule-impact-diff",
    "verify-v360-safe-apply-readiness-gate",
    "verify-v360-field-evidence-simulation-adapter",
    "verify-v360-vlm-assisted-simulation-explanation",
    "verify-v370-site-source-group-contract",
    "verify-v370-site-aware-source-registry-projection",
    "verify-v370-site-health-rollup",
    "verify-v370-site-impact-graph",
    "verify-v370-site-simulation-input-pack",
    "verify-v370-cross-site-safe-apply-readiness",
    "verify-v370-field-evidence-attachment",
    "verify-v370-limited-safe-execution-pilot",
    "verify-v370-outcome-reconciliation",
    "verify-v380-field-connector-evidence-package",
    "verify-v380-default-off-action-explanation",
    "verify-v390-onvif-credential-provider-status",
    "verify-v390-backup-recovery-handoff-validation",
    "verify-v390-conditional-field-ai-decisions",
  ].map(command => {
    if(shared.has(command)){
      const ref=shared.get(command);
      console.log(JSON.stringify({command,shared:ref}));
      return [command,{command,status:ref.exit}];
    }
    const result = spawnSync("./server.sh", [command], { cwd: rootDir, encoding: "utf8" });
    if (process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
      console.log(JSON.stringify({command, exit:result.status, signal:result.signal, stdout:result.stdout, stderr:result.stderr}));
    }
    return [command, { command, status: result.status }];
  }));
  const projections = new Map();
  const baseline = observeIncidents ? await effectSample() : null;
  async function projection(route) {
    const result = await opsJson(route);
    if (observeIncidents) projections.set(route, result);
    return result;
  }
  const [
    clientEvents,
    clientMetadata,
    clientShell,
    clientViews,
    eventReviews,
    snapshotIdentity,
    onboardingQuality,
    reliabilityTimeline,
    reliabilitySearchMetrics,
    backupRecoveryHandoff,
    recoveryCandidatePackage,
    sourceHealthReplayDriftDiff,
    fieldBridgeConditionGates,
    liveOperationsGraph,
    commandPlan,
    stagedChangePlanImpactPreview,
    fieldEvidenceIntake,
    vlmAssistedExplanation,
    simulationInputPack,
    commandPlanDryRun,
    sourceRuleImpactDiff,
    safeApplyReadiness,
    fieldEvidenceSimulationAdapter,
    vlmAssistedSimulationExplanation,
    siteSourceGroupContract,
    siteAwareSourceRegistryProjection,
    siteHealthRollup,
    siteImpactGraph,
    siteSimulationInputPack,
    crossSiteSafeApplyReadiness,
    siteFieldEvidenceAttachment,
    limitedSafeExecutionPilot,
    outcomeReconciliation,
    fieldConnectorEvidencePackage,
    defaultOffActionExplanation,
    onvifCredentialProviderStatus,
    stagingRestoreValidationHandoff,
    fieldEvidenceBridgeDecision,
  ] = await Promise.all([
    clientJson(`${clientEventsRoute.replace("{id}", "1")}?limit=6`),
    clientJson("/client/api/views/1/metadata"),
    requestText("/client/live", { headers: clientHeaders() }),
    clientJson("/client/api/views"),
    opsJson("/ops/api/events/reviews"),
    projection("/ops/api/source-registry/snapshot"),
    projection("/ops/api/source-registry/onboarding-quality"),
    projection("/ops/api/source-registry/reliability-timeline"),
    projection("/ops/api/source-registry/reliability-search-metrics"),
    projection("/ops/api/source-registry/backup-recovery-handoff"),
    projection("/ops/api/source-registry/recovery-candidate-package"),
    projection("/ops/api/source-registry/source-health-replay-drift-diff"),
    projection("/ops/api/source-registry/field-bridge-condition-gates"),
    projection("/ops/api/live-operations/graph"),
    projection("/ops/api/live-operations/command-plan"),
    projection("/ops/api/live-operations/staged-change-plan-impact-preview"),
    projection("/ops/api/live-operations/field-evidence-intake"),
    projection("/ops/api/live-operations/vlm-assisted-explanation"),
    projection("/ops/api/live-operations/simulation/input-pack"),
    projection("/ops/api/live-operations/simulation/command-plan-dry-run"),
    projection("/ops/api/live-operations/simulation/impact-diff"),
    projection("/ops/api/live-operations/simulation/safe-apply-readiness"),
    projection("/ops/api/live-operations/simulation/field-evidence-adapter"),
    projection("/ops/api/live-operations/simulation/vlm-assisted-explanation"),
    projection("/ops/api/site-operations/source-group-contract"),
    projection("/ops/api/site-operations/source-registry-projection"),
    projection("/ops/api/site-operations/health-rollup"),
    projection("/ops/api/site-operations/impact-graph"),
    projection("/ops/api/site-operations/simulation-input-pack"),
    projection("/ops/api/site-operations/cross-site-safe-apply-readiness"),
    projection("/ops/api/site-operations/field-evidence-attachment"),
    projection("/ops/api/site-operations/limited-safe-execution-pilot"),
    projection("/ops/api/site-operations/outcome-reconciliation"),
    projection("/ops/api/actions/field-connector-evidence-package"),
    projection("/ops/api/actions/default-off-explanation"),
    projection("/ops/api/onvif/credential-provider-status"),
    projection("/ops/api/source-registry/staging-restore-validation-handoff"),
    projection("/ops/api/field-evidence/bridge-decision"),
  ]);
  if (observeIncidents) await compareBundleProjections(projections,baseline);
  const sourceRegistryWritePerformed = fs.readFileSync(sourceFile, "utf8") !== sourceRegistryBefore;
  const publishedViewWritePerformed = fs.readFileSync(viewFile, "utf8") !== publishedViewRegistryBefore;
  assertRemainingV360V390SourceReadModels({
    canonicalCommands,
    sourceRegistryWritePerformed,
    publishedViewWritePerformed,
    sourceRuleImpactDiff,
    safeApplyReadiness,
    fieldEvidenceSimulationAdapter,
    vlmAssistedSimulationExplanation,
    siteSourceGroupContract,
    siteAwareSourceRegistryProjection,
    siteHealthRollup,
    siteImpactGraph,
    siteSimulationInputPack,
    crossSiteSafeApplyReadiness,
    siteFieldEvidenceAttachment,
    limitedSafeExecutionPilot,
    outcomeReconciliation,
    fieldConnectorEvidencePackage,
    defaultOffActionExplanation,
    onvifCredentialProviderStatus,
    stagingRestoreValidationHandoff,
    fieldEvidenceBridgeDecision,
  });
  const clientProjectionRaw = JSON.stringify(clientViews);
  const sourceUrlExposed = ["sample_h264.mp4", "rtsp://", ".m3u8", "/whep", "whip-published-5"].some(token => clientProjectionRaw.includes(token));
  const rawLocatorExposed = clientProjectionRaw.includes('"canonicalSourceKey":') || clientProjectionRaw.includes('"rawLocator":');
  const credentialMaterialExposed = clientProjectionRaw.includes("operator-entered-secret") || clientProjectionRaw.includes('"credentialRef":');

  assert(clientEventsRoute === "/client/api/views/{id}/events" && clientEvents.ok === true && clientEvents.view?.viewId === "1" && clientEvents.view?.sourceId === "1" && Array.isArray(clientEvents.events?.recent) && Array.isArray(clientEvents.events?.countsByType), "SRC-026 ClientEventStreamCandidates assigned-view events runtime readback failed");
  assert(clientMetadata.ok === true && clientMetadata.view?.viewId === "1" && clientMetadata.view?.sourceId === "1" && clientMetadata.metadata?.schema === "media-server.client.metadata-summary.v1", "SRC-027 media-server.client.metadata-summary.v1 view scope runtime readback failed");
  assert(clientShell.includes('data-client-preview="true"') && clientShell.includes('data-client-preview-boundary="admin-preview-viewer-safe"') && clientShell.includes("관리자 클라이언트 미리보기"), "SRC-028 data-client-preview admin affordance runtime readback failed");
  assert(clientProjectionRaw.includes('"sourceKind":') && sourceUrlExposed === false && rawLocatorExposed === false && credentialMaterialExposed === false, "SRC-029 ClientViewsJson sourceKind client projection source URL redaction runtime readback failed");
  assert(clientShell.includes('data-client-redaction-review="viewer-safe-no-locator-debug"') && !clientShell.includes("Developer URL") && !clientShell.includes("rtsp://127.0.0.1"), "SRC-030 data-client-redaction-review Developer URL redaction runtime readback failed");
  assert(onvifDraft.credentialGate?.schema === "media-server.onvif-credential-binding-gate.v1" && onvifDraft.credentialGate?.requiredScope === "source:write" && onvifDraft.credentialGate?.redactionGuard?.urlCredentialsRejected === true && onvifDraft.credentialGate?.secretMaterialStored === false && sourceCountBeforeDraft === sourceCountAfterDraft, "SRC-031 credentialGate source:write/no-secret-store runtime readback failed");

  const evidenceReadiness = eventReviews.evidenceIntakeFieldReadiness;
  const WebRTC = evidenceReadiness?.contract?.webrtcDataChannelSchemaChanged;
  assert(WebRTC === false && evidenceReadiness?.schema === "media-server.ops.evidence-intake-field-readiness.v1" && evidenceReadiness.contract?.endpointCredentialFieldPassClaimed === false && evidenceReadiness.contract?.credentialMaterialExposed === false && evidenceReadiness.contract?.runtimeVlmCallPerformed === false && evidenceReadiness.contract?.eventPostPayloadChanged === false && evidenceReadiness.contract?.rtspOrWebrtcMediaPathChanged === false && sourceRegistryWritePerformed === false, "SRC-032 evidenceIntakeFieldReadiness no-write/no-external-success runtime readback failed");
  const managedSourceIdentity = (snapshotIdentity.sourceIdentity || []).filter(item => managedSourceIds.has(String(item.sourceId)));
  assert(snapshotIdentity.schema === "media-server.ops.v330-source-registry-snapshot-identity.v1" && Array.isArray(snapshotIdentity.sourceIdentity) && managedSourceIdentity.length === 5 && snapshotIdentity.boundaries?.sourceRegistryWritePerformed === false && snapshotIdentity.boundaries?.publishedViewWritePerformed === false && snapshotIdentity.boundaries?.viewerClientExposureAdded === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-033 sourceIdentity snapshot independent no-write runtime readback failed");
  assert(onboardingQuality.schema === "media-server.ops.v330-source-onboarding-quality-summary.v1" && Array.isArray(onboardingQuality.sourceOnboardingQuality) && onboardingQuality.boundaries?.sourceRegistryWritePerformed === false && onboardingQuality.boundaries?.rawLocatorExposedToClient === false && onboardingQuality.boundaries?.credentialMaterialExposed === false && onboardingQuality.boundaries?.viewerClientExposureAdded === false && sourceRegistryWritePerformed === false, "SRC-034 sourceOnboardingQuality redacted no-write runtime readback failed");
  assert(reliabilityTimeline.schema === "media-server.ops.v330-reliability-timeline-health-history.v1" && Array.isArray(reliabilityTimeline.reliabilityTimeline) && reliabilityTimeline.auditLinkage?.action === "source-health-state-change" && reliabilityTimeline.boundaries?.sourceRegistryWritePerformed === false && reliabilityTimeline.boundaries?.rawLocatorExposedToClient === false && reliabilityTimeline.boundaries?.credentialMaterialExposed === false && sourceRegistryWritePerformed === false, "SRC-035 reliabilityTimeline health-history no-write runtime readback failed");

  const correlation = eventReviews.unifiedResolutionWorkspace?.incidentSourceCorrelationSummary;
  const recoveryQueue = eventReviews.unifiedResolutionWorkspace?.operatorRecheckRecoveryQueueSummary;
  assert(correlation?.schema === "media-server.ops.v330-incident-source-correlation.v1" && correlation.sourceHealthAuditLinked === true && correlation.sourceRegistryWritePerformed === false && correlation.viewerClientExposureAdded === false && correlation.sourceUrlExposed === false && correlation.rawJsonExposed === false && sourceRegistryWritePerformed === false, "SRC-036 incidentSourceCorrelation source-health audit readback failed");
  assert(recoveryQueue?.schema === "media-server.ops.v330-operator-recheck-recovery-queue.v1" && recoveryQueue.failedOnlyRecheck === true && recoveryQueue.recoveryQueueWritePerformed === false && recoveryQueue.sourceRegistryWritePerformed === false && recoveryQueue.viewerClientExposureAdded === false && recoveryQueue.sourceUrlExposed === false && recoveryQueue.rawJsonExposed === false && sourceRegistryWritePerformed === false, "SRC-037 operatorRecheckRecoveryQueue failed-only no-write readback failed");

  const sourceStatusDigest = clientEvents.events?.sourceStatusDigest;
  assert(sourceStatusDigest?.schema === "media-server.client.source-status-digest.v1" && sourceStatusDigest.viewerSafe === true && sourceStatusDigest.publishedViewScoped === true && sourceStatusDigest.sourceUrlIncluded === false && sourceStatusDigest.rawLocatorIncluded === false && sourceStatusDigest.credentialMaterialIncluded === false && sourceStatusDigest.sourceRegistryWritePerformed === false && sourceRegistryWritePerformed === false, "SRC-038 sourceStatusDigest PublishedView-scoped redacted runtime readback failed");
  assert(reliabilitySearchMetrics.schema === "media-server.ops.v330-source-reliability-search-metrics.v1" && Array.isArray(reliabilitySearchMetrics.sourceHealthFilters) && Array.isArray(reliabilitySearchMetrics.savedReliabilityViews) && reliabilitySearchMetrics.boundaries?.sourceRegistryWritePerformed === false && reliabilitySearchMetrics.boundaries?.savedViewWritePerformed === false && reliabilitySearchMetrics.boundaries?.rawLocatorExposedToClient === false && reliabilitySearchMetrics.boundaries?.credentialMaterialExposed === false && sourceRegistryWritePerformed === false, "SRC-039 sourceReliabilitySearchMetrics read-only metrics runtime readback failed");
  assert(backupRecoveryHandoff.schema === "media-server.ops.v330-backup-recovery-source-handoff.v1" && Array.isArray(backupRecoveryHandoff.recoveryValidationPlan) && backupRecoveryHandoff.boundaries?.sourceRegistryWritePerformed === false && backupRecoveryHandoff.boundaries?.publishedViewWritePerformed === false && backupRecoveryHandoff.boundaries?.realBackupPerformed === false && backupRecoveryHandoff.boundaries?.rawLocatorExposedToClient === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-040 backupRecoverySourceHandoff no-persistence runtime readback failed");
  assert(canonicalCommands.get("verify-v340-recovery-candidate-package")?.status === 0 && recoveryCandidatePackage.schema === "media-server.ops.v340-recovery-candidate-package.v1" && Array.isArray(recoveryCandidatePackage.recoveryCandidates) && recoveryCandidatePackage.redactionPolicy?.sourceLocatorIncluded === false && recoveryCandidatePackage.redactionPolicy?.credentialMaterialIncluded === false && recoveryCandidatePackage.boundaries?.sourceRegistryWritePerformed === false && recoveryCandidatePackage.boundaries?.publishedViewWritePerformed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-041 recoveryCandidatePackage redacted no-write runtime readback failed");
  assert(canonicalCommands.get("verify-v340-source-health-replay-drift-diff")?.status === 0 && sourceHealthReplayDriftDiff.schema === "media-server.ops.v340-source-health-replay-drift-diff.v1" && Array.isArray(sourceHealthReplayDriftDiff.sourceHealthReplayDriftItems) && sourceHealthReplayDriftDiff.driftPolicy?.staleOfflineReconnectWarningCompared === true && sourceHealthReplayDriftDiff.boundaries?.sourceRegistryWritePerformed === false && sourceHealthReplayDriftDiff.boundaries?.publishedViewWritePerformed === false && sourceHealthReplayDriftDiff.boundaries?.rawLocatorExposedToClient === false && sourceRegistryWritePerformed === false, "SRC-042 sourceHealthReplayDriftDiff independent comparison runtime readback failed");
  assert(fieldBridgeConditionGates.schema === "media-server.ops.v340-field-bridge-condition-gates.v1" && fieldBridgeConditionGates.sourceOnlyPassPolicy?.sourceOnlyPassAccepted === false && fieldBridgeConditionGates.sourceOnlyPassPolicy?.localVerifierPassSubstitutesFieldSmoke === false && fieldBridgeConditionGates.boundaries?.fieldSmokeExecuted === false && fieldBridgeConditionGates.boundaries?.credentialProbePerformed === false && fieldBridgeConditionGates.redactionPolicy?.credentialMaterialIncluded === false && sourceRegistryWritePerformed === false, "SRC-043 fieldBridgeConditionGates real-device not-run runtime readback failed");
  assert(canonicalCommands.get("verify-v350-live-operations-graph-contract")?.status === 0 && liveOperationsGraph.schema === "media-server.ops.v350-live-operations-graph.v1" && Array.isArray(liveOperationsGraph.graphNodes) && Array.isArray(liveOperationsGraph.graphEdges) && liveOperationsGraph.boundaries?.sourceRegistryWritePerformed === false && liveOperationsGraph.boundaries?.publishedViewWritePerformed === false && liveOperationsGraph.boundaries?.rawLocatorExposedToClient === false && liveOperationsGraph.boundaries?.credentialMaterialExposed === false && sourceRegistryWritePerformed === false, "SRC-044 liveOperationsGraph redacted no-write runtime readback failed");
  assert(canonicalCommands.get("verify-v350-operations-command-plan-contract")?.status === 0 && commandPlan.schema === "media-server.ops.v350-command-plan.v1" && Array.isArray(commandPlan.commandPlanCandidates) && commandPlan.contractPolicy?.sourceRecheck === "draft-only" && commandPlan.boundaries?.sourceRecheckExecuted === false && commandPlan.boundaries?.recoveryExecuted === false && commandPlan.boundaries?.sourceRegistryWritePerformed === false && commandPlan.boundaries?.publishedViewWritePerformed === false && sourceRegistryWritePerformed === false, "SRC-045 commandPlan draft-only no-execution runtime readback failed");
  assert(canonicalCommands.get("verify-v350-staged-change-plan-impact-preview")?.status === 0 && stagedChangePlanImpactPreview.schema === "media-server.ops.v350-staged-change-plan-impact-preview.v1" && Array.isArray(stagedChangePlanImpactPreview.stagedChangePlans) && stagedChangePlanImpactPreview.impactPreview?.stagingOnly === true && stagedChangePlanImpactPreview.boundaries?.sourceChangeApplied === false && stagedChangePlanImpactPreview.boundaries?.publishedViewChangeApplied === false && stagedChangePlanImpactPreview.boundaries?.sourceRegistryWritePerformed === false && stagedChangePlanImpactPreview.boundaries?.rawLocatorExposedToClient === false && sourceRegistryWritePerformed === false, "SRC-046 stagedChangePlanImpactPreview no-apply runtime readback failed");
  assert(fieldEvidenceIntake.schema === "media-server.ops.v350-field-evidence-intake.v1" && fieldEvidenceIntake.evidenceIntakePolicy?.executionStatus === "not-run" && fieldEvidenceIntake.boundaries?.endpointProbePerformed === false && fieldEvidenceIntake.boundaries?.credentialProbePerformed === false && fieldEvidenceIntake.boundaries?.sourceRegistryWritePerformed === false && fieldEvidenceIntake.redactionPolicy?.rawLocatorIncluded === false && fieldEvidenceIntake.redactionPolicy?.credentialMaterialIncluded === false && sourceRegistryWritePerformed === false, "SRC-047 fieldEvidenceIntake redacted not-run runtime readback failed");
  assert(vlmAssistedExplanation.schema === "media-server.ops.v350-vlm-assisted-explanation.v1" && vlmAssistedExplanation.defaultOff === true && vlmAssistedExplanation.boundaries?.vlmProviderCallPerformed === false && vlmAssistedExplanation.boundaries?.vlmRuntimeCallPerformed === false && vlmAssistedExplanation.boundaries?.sourceRegistryWritePerformed === false && vlmAssistedExplanation.boundaries?.publishedViewWritePerformed === false && sourceRegistryWritePerformed === false, "SRC-048 vlmAssistedExplanation default-off provider no-call runtime readback failed");
  assert(canonicalCommands.get("verify-v360-simulation-input-contract")?.status === 0 && simulationInputPack.schema === "media-server.ops.v360-simulation-input-pack.v1" && simulationInputPack.readOnlySimulationInputPack === true && Array.isArray(simulationInputPack.simulationInputPackItems) && simulationInputPack.boundaries?.sourceRegistryWritePerformed === false && simulationInputPack.boundaries?.publishedViewWritePerformed === false && simulationInputPack.boundaries?.rawLocatorExposedToClient === false && simulationInputPack.boundaries?.credentialMaterialExposed === false && simulationInputPack.boundaries?.eventPostPayloadChanged === false && simulationInputPack.boundaries?.rtspOrWebrtcMediaPathChanged === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-049 simulationInputPack read-only no-mutation runtime readback failed");
  assert(canonicalCommands.get("verify-v360-command-plan-dry-run-simulator")?.status === 0 && commandPlanDryRun.schema === "media-server.ops.v360-command-plan-dry-run.v1" && Array.isArray(commandPlanDryRun.commandPlanDryRunResults) && commandPlanDryRun.boundaries?.dryRunOnly === true && commandPlanDryRun.boundaries?.sourceRecheckExecuted === false && commandPlanDryRun.boundaries?.recoveryExecuted === false && commandPlanDryRun.boundaries?.sourceRegistryWritePerformed === false && commandPlanDryRun.boundaries?.publishedViewWritePerformed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-050 commandPlanDryRun dry-run-only no-execution runtime readback failed");
}

function assertRemainingV360V390SourceReadModels({
  canonicalCommands,
  sourceRegistryWritePerformed,
  publishedViewWritePerformed,
  sourceRuleImpactDiff,
  safeApplyReadiness,
  fieldEvidenceSimulationAdapter,
  vlmAssistedSimulationExplanation,
  siteSourceGroupContract,
  siteAwareSourceRegistryProjection,
  siteHealthRollup,
  siteImpactGraph,
  siteSimulationInputPack,
  crossSiteSafeApplyReadiness,
  siteFieldEvidenceAttachment,
  limitedSafeExecutionPilot,
  outcomeReconciliation,
  fieldConnectorEvidencePackage,
  defaultOffActionExplanation,
  onvifCredentialProviderStatus,
  stagingRestoreValidationHandoff,
  fieldEvidenceBridgeDecision,
}) {
  for (const command of [
    "verify-v360-source-rule-impact-diff",
    "verify-v360-safe-apply-readiness-gate",
    "verify-v360-field-evidence-simulation-adapter",
    "verify-v360-vlm-assisted-simulation-explanation",
    "verify-v370-site-source-group-contract",
    "verify-v370-site-aware-source-registry-projection",
    "verify-v370-site-health-rollup",
    "verify-v370-site-impact-graph",
    "verify-v370-site-simulation-input-pack",
    "verify-v370-cross-site-safe-apply-readiness",
    "verify-v370-field-evidence-attachment",
    "verify-v370-limited-safe-execution-pilot",
    "verify-v370-outcome-reconciliation",
    "verify-v380-field-connector-evidence-package",
    "verify-v380-default-off-action-explanation",
    "verify-v390-onvif-credential-provider-status",
    "verify-v390-backup-recovery-handoff-validation",
    "verify-v390-conditional-field-ai-decisions",
  ]) {
    assert(canonicalCommands.get(command)?.status === 0, `canonical verifier direct/scoped: ${command}`);
  }

  const src051CredentialMaterialExposed = runtimeCredentialMaterialExposed(sourceRuleImpactDiff);
  assert(sourceRuleImpactDiff.schema === "media-server.ops.v360-source-rule-impact-diff.v1" && Array.isArray(sourceRuleImpactDiff.sourceRuleImpactDiffs) && runtimeFlagValue(sourceRuleImpactDiff, "sourceRegistryWritePerformed") === false && runtimeFlagValue(sourceRuleImpactDiff, "publishedViewWritePerformed") === false && src051CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-051 source/rule impact diff independent no-write/redaction runtime readback failed");

  const ops120AutoApplyPerformed = runtimeFlagValue(safeApplyReadiness, "automaticApplyPerformed");
  assert(safeApplyReadiness.schema === "media-server.ops.v360-safe-apply-readiness.v1" && ops120AutoApplyPerformed === false, "OPS-120 actual GET autoApply boundary readback failed");
  assert(canonicalCommands.get("verify-v360-safe-apply-readiness-gate")?.status === 0 && safeApplyReadiness.schema === "media-server.ops.v360-safe-apply-readiness.v1" && Array.isArray(safeApplyReadiness.safeApplyReadinessItems) && ops120AutoApplyPerformed === false && runtimeFlagValue(safeApplyReadiness, "safeApplyPerformed") === false && runtimeFlagValue(safeApplyReadiness, "sourceRegistryWritePerformed") === false && runtimeFlagValue(safeApplyReadiness, "publishedViewWritePerformed") === false && runtimeFlagValue(safeApplyReadiness, "sourceChangeApplied") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "OPS-120 safe apply readiness independent GET and registry before/after readback failed");

  assert(fieldEvidenceSimulationAdapter.schema === "media-server.ops.v360-field-evidence-simulation-adapter.v1" && Array.isArray(fieldEvidenceSimulationAdapter.fieldEvidenceSimulationAdapters) && runtimeFlagValue(fieldEvidenceSimulationAdapter, "fieldSmokeExecuted") === false && runtimeFlagValue(fieldEvidenceSimulationAdapter, "endpointProbePerformed") === false && runtimeFlagValue(fieldEvidenceSimulationAdapter, "credentialProbePerformed") === false && runtimeFlagValue(fieldEvidenceSimulationAdapter, "sourceRegistryWritePerformed") === false && runtimeFlagValue(fieldEvidenceSimulationAdapter, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false, "SRC-052 field evidence adapter independent conditional-not-run runtime readback failed");

  assert(vlmAssistedSimulationExplanation.schema === "media-server.ops.v360-vlm-assisted-simulation-explanation.v1" && Array.isArray(vlmAssistedSimulationExplanation.vlmAssistedSimulationExplanations) && runtimeFlagValue(vlmAssistedSimulationExplanation, "vlmProviderCallPerformed") === false && runtimeFlagValue(vlmAssistedSimulationExplanation, "vlmRuntimeCallPerformed") === false && runtimeFlagValue(vlmAssistedSimulationExplanation, "sourceRegistryWritePerformed") === false && runtimeFlagValue(vlmAssistedSimulationExplanation, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false, "SRC-053 VLM-assisted simulation explanation independent default-off provider runtime readback failed");

  assert(siteSourceGroupContract.schema === "media-server.ops.v370-site-source-group-contract.v1" && Array.isArray(siteSourceGroupContract.siteSourceGroupContract) && runtimeFlagValue(siteSourceGroupContract, "sourceRegistryWritePerformed") === false && runtimeFlagValue(siteSourceGroupContract, "publishedViewWritePerformed") === false && runtimeFlagValue(siteSourceGroupContract, "viewerClientExposureAdded") === false && runtimeFlagValue(siteSourceGroupContract, "credentialMaterialExposed") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-054 site/source-group contract independent no-auto-write runtime readback failed");

  assert(siteAwareSourceRegistryProjection.schema === "media-server.ops.v370-site-aware-source-registry-projection.v1" && Array.isArray(siteAwareSourceRegistryProjection.siteRegistryProjection) && runtimeFlagValue(siteAwareSourceRegistryProjection, "sourceRegistryWritePerformed") === false && runtimeFlagValue(siteAwareSourceRegistryProjection, "publishedViewWritePerformed") === false && runtimeFlagValue(siteAwareSourceRegistryProjection, "rawLocatorIncluded") === false && runtimeFlagValue(siteAwareSourceRegistryProjection, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-055 site-aware registry projection independent redacted no-write runtime readback failed");

  assert(siteHealthRollup.schema === "media-server.ops.v370-site-health-rollup.v1" && Array.isArray(siteHealthRollup.siteHealthRollup) && runtimeFlagValue(siteHealthRollup, "sourceHealthPersisted") === false && runtimeFlagValue(siteHealthRollup, "automaticRecoveryPerformed") === false && runtimeFlagValue(siteHealthRollup, "fieldSmokeExecuted") === false && runtimeFlagValue(siteHealthRollup, "sourceRegistryWritePerformed") === false && sourceRegistryWritePerformed === false, "SRC-056 site health rollup independent no-persistence/no-field runtime readback failed");

  const src057EventPostPayloadChanged = runtimeFlagValue(siteImpactGraph, "eventPostPayloadChanged");
  const src057DebugMaterialExposed = runtimeFlagValue(siteImpactGraph, "rawDiagnosticJsonIncluded");
  assert(src057DebugMaterialExposed === false, "SRC-057 site impact graph independent debug-redaction runtime readback failed");
  assert(src057EventPostPayloadChanged === false && siteImpactGraph.schema === "media-server.ops.v370-site-impact-graph.v1" && Array.isArray(siteImpactGraph.siteImpactGraphNodes) && Array.isArray(siteImpactGraph.siteImpactGraphEdges) && runtimeFlagValue(siteImpactGraph, "sourceRegistryWritePerformed") === false && runtimeFlagValue(siteImpactGraph, "rawLocatorIncluded") === false && runtimeFlagValue(siteImpactGraph, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-057 site impact graph independent no-mutation/redaction runtime readback failed");

  assert(siteSimulationInputPack.schema === "media-server.ops.v370-site-simulation-input-pack.v1" && Array.isArray(siteSimulationInputPack.siteSimulationInputPackItems) && runtimeFlagValue(siteSimulationInputPack, "simulationRunExecuted") === false && runtimeFlagValue(siteSimulationInputPack, "sourceRegistryWritePerformed") === false && runtimeFlagValue(siteSimulationInputPack, "publishedViewWritePerformed") === false && runtimeFlagValue(siteSimulationInputPack, "rawLocatorIncluded") === false && runtimeFlagValue(siteSimulationInputPack, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-058 site simulation input pack independent no-run/no-write runtime readback failed");

  const src059SourceRegistryWritePerformed = runtimeFlagValue(crossSiteSafeApplyReadiness, "sourceRegistryWritePerformed");
  assert(crossSiteSafeApplyReadiness.schema === "media-server.ops.v370-cross-site-safe-apply-readiness.v1" && Array.isArray(crossSiteSafeApplyReadiness.crossSiteSafeApplyReadinessItems) && src059SourceRegistryWritePerformed === false && runtimeFlagValue(crossSiteSafeApplyReadiness, "publishedViewWritePerformed") === false && runtimeFlagValue(crossSiteSafeApplyReadiness, "sourceChangeApplied") === false && runtimeFlagValue(crossSiteSafeApplyReadiness, "rawLocatorIncluded") === false && runtimeFlagValue(crossSiteSafeApplyReadiness, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-059 cross-site readiness independent no-write/redaction runtime readback failed");

  assert(siteFieldEvidenceAttachment.schema === "media-server.ops.v370-field-evidence-attachment.v1" && Array.isArray(siteFieldEvidenceAttachment.fieldEvidenceAttachments) && runtimeFlagValue(siteFieldEvidenceAttachment, "fieldSmokeExecuted") === false && runtimeFlagValue(siteFieldEvidenceAttachment, "endpointProbePerformed") === false && runtimeFlagValue(siteFieldEvidenceAttachment, "credentialProbePerformed") === false && runtimeFlagValue(siteFieldEvidenceAttachment, "sourceRegistryWritePerformed") === false && runtimeFlagValue(siteFieldEvidenceAttachment, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-060 field evidence attachment independent not-run/no-write runtime readback failed");

  assert(limitedSafeExecutionPilot.schema === "media-server.ops.v370-limited-safe-execution-pilot.v1" && Array.isArray(limitedSafeExecutionPilot.limitedSafeExecutionPilotActions) && runtimeFlagValue(limitedSafeExecutionPilot, "sourceRecheckExecuted") === false && runtimeFlagValue(limitedSafeExecutionPilot, "sourceRegistryWritePerformed") === false && runtimeFlagValue(limitedSafeExecutionPilot, "publishedViewWritePerformed") === false && runtimeFlagValue(limitedSafeExecutionPilot, "rawLocatorIncluded") === false && runtimeFlagValue(limitedSafeExecutionPilot, "credentialMaterialIncluded") === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-061 limited safe execution pilot independent approval-gated no-execution runtime readback failed");

  const src062RawMaterialExposed = runtimeSourceMaterialExposed(outcomeReconciliation);
  const src062SourceUrlExposed = runtimeSourceUrlExposed(outcomeReconciliation);
  const src062CredentialMaterialExposed = runtimeCredentialMaterialExposed(outcomeReconciliation);
  assert(outcomeReconciliation.schema === "media-server.ops.v370-outcome-reconciliation.v1" && Array.isArray(outcomeReconciliation.outcomeReconciliationItems) && runtimeFlagValue(outcomeReconciliation, "sourceRecheckExecuted") === false && runtimeFlagValue(outcomeReconciliation, "sourceRegistryWritePerformed") === false && runtimeFlagValue(outcomeReconciliation, "publishedViewWritePerformed") === false && src062RawMaterialExposed === false && src062SourceUrlExposed === false && src062CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-062 outcome reconciliation independent not-run/no-write runtime readback failed");

  const src063SourceRegistryWritePerformed = runtimeFlagValue(fieldConnectorEvidencePackage, "sourceRegistryWritePerformed");
  const src063RawMaterialExposed = runtimeSourceMaterialExposed(fieldConnectorEvidencePackage);
  const src063SourceUrlExposed = runtimeSourceUrlExposed(fieldConnectorEvidencePackage);
  const src063CredentialMaterialExposed = runtimeCredentialMaterialExposed(fieldConnectorEvidencePackage);
  assert(fieldConnectorEvidencePackage.schema === "media-server.ops.v380-field-connector-evidence-package.v1" && Array.isArray(fieldConnectorEvidencePackage.fieldConnectorEvidenceItems) && src063SourceRegistryWritePerformed === false && runtimeFlagValue(fieldConnectorEvidencePackage, "publishedViewWritePerformed") === false && runtimeFlagValue(fieldConnectorEvidencePackage, "onvifDeviceContacted") === false && runtimeFlagValue(fieldConnectorEvidencePackage, "endpointProbePerformed") === false && runtimeFlagValue(fieldConnectorEvidencePackage, "credentialProbePerformed") === false && src063RawMaterialExposed === false && src063SourceUrlExposed === false && src063CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-063 field connector evidence independent no-write/redaction/not-run runtime readback failed");

  const src064RawMaterialExposed = runtimeSourceMaterialExposed(defaultOffActionExplanation);
  const src064SourceUrlExposed = runtimeSourceUrlExposed(defaultOffActionExplanation);
  const src064CredentialMaterialExposed = runtimeCredentialMaterialExposed(defaultOffActionExplanation);
  assert(defaultOffActionExplanation.schema === "media-server.ops.v380-default-off-action-explanation.v1" && Array.isArray(defaultOffActionExplanation.defaultOffActionExplanations) && runtimeFlagValue(defaultOffActionExplanation, "sourceRecheckExecuted") === false && runtimeFlagValue(defaultOffActionExplanation, "sourceRegistryWritePerformed") === false && runtimeFlagValue(defaultOffActionExplanation, "publishedViewWritePerformed") === false && runtimeFlagValue(defaultOffActionExplanation, "vlmProviderCallPerformed") === false && src064RawMaterialExposed === false && src064SourceUrlExposed === false && src064CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-064 source readiness explanation independent default-off/redaction runtime readback failed");

  const src065RawMaterialExposed = runtimeSourceMaterialExposed(onvifCredentialProviderStatus);
  const src065SourceUrlExposed = runtimeSourceUrlExposed(onvifCredentialProviderStatus);
  const src065CredentialMaterialExposed = runtimeFlagValue(onvifCredentialProviderStatus, "credentialMaterialExposed");
  assert(onvifCredentialProviderStatus.schema === "media-server.ops.v390-onvif-credential-provider-status.v1" && onvifCredentialProviderStatus.decision?.primarySelection === "none" && onvifCredentialProviderStatus.decision?.fallbackSelection === "in-memory-fixture" && runtimeFlagValue(onvifCredentialProviderStatus, "credentialReferenceValueIncluded") === false && src065RawMaterialExposed === false && src065SourceUrlExposed === false && src065CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-065 ONVIF provider readiness independent sanitized status runtime readback failed");

  const src067SourceRegistryWritePerformed = runtimeFlagValue(stagingRestoreValidationHandoff, "sourceRegistryWritePerformed");
  const src067RawMaterialExposed = runtimeSourceMaterialExposed(stagingRestoreValidationHandoff);
  const src067SourceUrlExposed = runtimeSourceUrlExposed(stagingRestoreValidationHandoff);
  const src067CredentialMaterialExposed = runtimeFlagValue(stagingRestoreValidationHandoff, "credentialMaterialExposed");
  assert(stagingRestoreValidationHandoff.schema === "media-server.ops.v390-staging-restore-validation-handoff.v1" && Array.isArray(stagingRestoreValidationHandoff.stagingRestoreValidationChecklist) && src067SourceRegistryWritePerformed === false && runtimeFlagValue(stagingRestoreValidationHandoff, "publishedViewWritePerformed") === false && runtimeFlagValue(stagingRestoreValidationHandoff, "productionRestorePerformed") === false && src067RawMaterialExposed === false && src067SourceUrlExposed === false && src067CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-067 staging restore handoff independent no-write/redaction runtime readback failed");

  const src068SourceRegistryWritePerformed = runtimeFlagValue(fieldEvidenceBridgeDecision, "sourceRegistryWritePerformed");
  const src068RawMaterialExposed = runtimeSourceMaterialExposed(fieldEvidenceBridgeDecision);
  const src068SourceUrlExposed = runtimeSourceUrlExposed(fieldEvidenceBridgeDecision);
  const src068CredentialMaterialExposed = runtimeFlagValue(fieldEvidenceBridgeDecision, "rawCredentialMaterialIncluded");
  assert(fieldEvidenceBridgeDecision.schema === "media-server.ops.v390-field-evidence-bridge-decision.v1" && Array.isArray(fieldEvidenceBridgeDecision.fieldEvidenceBridgeDecisions) && src068SourceRegistryWritePerformed === false && runtimeFlagValue(fieldEvidenceBridgeDecision, "publishedViewWritePerformed") === false && runtimeFlagValue(fieldEvidenceBridgeDecision, "endpointProbePerformed") === false && runtimeFlagValue(fieldEvidenceBridgeDecision, "credentialProbePerformed") === false && runtimeFlagValue(fieldEvidenceBridgeDecision, "fieldPassClaimed") === false && runtimeFlagValue(fieldEvidenceBridgeDecision, "releasePassClaimed") === false && src068RawMaterialExposed === false && src068SourceUrlExposed === false && src068CredentialMaterialExposed === false && sourceRegistryWritePerformed === false && publishedViewWritePerformed === false, "SRC-068 field evidence approval boundary independent no-write/redaction/not-run runtime readback failed");
}

function sourceFixtures() {
  return [
    { sourceId: "1", displayName: "File Source", kind: "file", file: "sample_h264.mp4", enabled: true, site: "Site A", floor: "1F", zone: "North" },
    { sourceId: "2", displayName: "RTSP Source", kind: "rtsp", rtspUrl: `rtsp://127.0.0.1:${rtspPort}/dhseo?file=sample_h264.mp4`, enabled: true },
    { sourceId: "3", displayName: "HLS Source", kind: "hls", httpUrl: "https://example.test/live/master.m3u8", enabled: true },
    { sourceId: "4", displayName: "WHEP Source", kind: "whep", whepUrl: `${httpBase}/whep?file=sample_h264.mp4`, enabled: true },
    { sourceId: "5", displayName: "WHIP Published Source", kind: "webrtc", webrtcSourceId: "whip-published-5", enabled: true },
  ];
}

function runtimeFlagValue(payload, field) {
  const values = [];
  const visit = value => {
    if (!value || typeof value !== "object") return;
    if (Object.prototype.hasOwnProperty.call(value, field)) values.push(value[field]);
    for (const nested of Array.isArray(value) ? value : Object.values(value)) visit(nested);
  };
  visit(payload);
  if (values.length === 0) throw new Error(`runtime response boundary flag missing: ${field}`);
  if (!values.every(value => typeof value === "boolean")) throw new Error(`runtime response boundary flag is not boolean: ${field}`);
  return values.some(Boolean);
}

function runtimeSourceMaterialExposed(payload) {
  const text = JSON.stringify(payload);
  return ["__review4_managed_sentinel__.mp4", "sample_h264.mp4", "whip-published-5"].some(token => text.includes(token));
}

function runtimeSourceUrlExposed(payload) {
  const text = JSON.stringify(payload);
  return ["rtsp://127.0.0.1:", "https://example.test/live/master.m3u8", "/whep?file=sample_h264.mp4"].some(token => text.includes(token));
}

function runtimeCredentialMaterialExposed(payload) {
  const text = JSON.stringify(payload);
  return [adminToken, operatorToken, viewerToken, integratorToken, "operator-entered-secret"].some(token => text.includes(token));
}

function viewFixture(viewId, sourceId, overrides = {}) {
  return {
    viewId,
    sourceId,
    displayName: `View ${viewId}`,
    defaultRuleId: "",
    allowedRuleIds: [],
    allowedOverlayModes: ["raw", "va-overlay"],
    showDashboard: true,
    showEvents: true,
    showMetadataSummary: true,
    maxTiles: 2,
    enabled: true,
    ...overrides,
  };
}

function startServer() {
  const child = spawn("./server.sh", ["foreground"], {
    cwd: rootDir,
    env: {
      ...process.env,
      MEDIA_SERVER_SKIP_LOCAL_ENV: "1",
      MEDIA_SERVER_SKIP_BUILD: "1",
      MEDIA_SERVER_AUTH_MODE: "token",
      MEDIA_SERVER_AUTH_ADMIN_TOKEN: adminToken,
      ...(observeIncidents ? {MEDIA_SERVER_AUTH_VIEWER_TOKEN: viewerToken,MEDIA_SERVER_AUTH_INTEGRATOR_TOKEN:integratorToken} : {}),
      MEDIA_SERVER_AUTH_OPERATOR_TOKEN: operatorToken,
      MEDIA_SERVER_RECORDING_STORAGE_ROOT: path.join(stateDir, "recordings"),
      MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR: path.join(stateDir,"snapshots"),
      MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR: path.join(stateDir,"clips"),
      MEDIA_SERVER_SOURCE_REGISTRY: sourceFile,
      MEDIA_SERVER_PUBLISHED_VIEWS: viewFile,
      MEDIA_SERVER_ANALYSIS_REGISTRY: analysisFile,
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED: observeIncidents ? "1" : "0",
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH: eventFile,
      ...(observeIncidents ? {MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED:"1",
        MEDIA_SERVER_ANALYSIS_EVENT_POST_COOLDOWN_MS:"2000",MEDIA_SERVER_ANALYSIS_EVENT_POST_TIMEOUT_MS:"3000",
        NO_PROXY:"127.0.0.1,localhost",no_proxy:"127.0.0.1,localhost"} : {}),
      MEDIA_SERVER_AUTH_USERS_FILE: usersFile,
      MEDIA_SERVER_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_HTTP_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_LISTEN_PORT: String(rtspPort),
      MEDIA_SERVER_HTTP_LISTEN_PORT: String(httpPort),
      MEDIA_SERVER_FORCE_RTSP_TCP: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", rememberLog);
  child.stderr.on("data", rememberLog);
  return child;
}

function rememberLog(chunk) {
  for (const line of String(chunk || "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    serverLogs.push(line.slice(0, 300));
    if (serverLogs.length > 100) serverLogs.shift();
  }
}

async function waitForServer() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (server.exitCode !== null) throw new Error(`managed server exited: ${serverLogs.slice(-20).join(" | ")}`);
    try {
      const response = await fetch(`${httpBase}/health`);
      if (response.ok) {
        console.log(`[pass] managed source registry server ready ${httpBase}`);
        return;
      }
    } catch {}
    await delay(100);
  }
  throw new Error(`managed server readiness timeout: ${serverLogs.slice(-20).join(" | ")}`);
}

async function requestJson(urlPath, options = {}, expectedStatus = 200) {
  const text = await requestText(urlPath, options, expectedStatus);
  try { return JSON.parse(text); } catch { throw new Error(`${urlPath} returned non-JSON: ${text.slice(0, 220)}`); }
}

async function requestJsonWithStatus(urlPath, options = {}, expectedStatus = 200) {
  const response = await fetch(`${httpBase}${urlPath}`, options);
  const text = await response.text();
  observeHttp(urlPath, options, response, text);
  if (response.status !== expectedStatus) {
    throw new Error(`${options.method || "GET"} ${urlPath} expected ${expectedStatus}, got ${response.status}: ${text.slice(0, 240)}`);
  }
  try {
    return { status: response.status, payload: JSON.parse(text) };
  } catch {
    throw new Error(`${urlPath} returned non-JSON: ${text.slice(0, 220)}`);
  }
}

async function requestJsonAllowStatuses(urlPath, options, allowedStatuses) {
  let response;
  try {
    response = await fetch(`${httpBase}${urlPath}`, options);
  } catch (error) {
    const recentLogs = serverLogs.slice(-20).join(" | ")
      .replaceAll(adminToken, "<redacted-admin-token>")
      .replaceAll(integratorToken, "<redacted-integrator-token>")
      .replaceAll(viewerToken, "<redacted-viewer-token>")
      .replaceAll(operatorToken, "<redacted-operator-token>");
    throw new Error(
      `${options.method || "GET"} ${urlPath} transport failed during lifecycle race; ` +
      `serverExit=${server?.exitCode ?? "null"} serverSignal=${server?.signalCode ?? "null"}; ` +
      `logs=${recentLogs || "<empty>"}`,
      { cause: error },
    );
  }
  const text = await response.text();
  observeHttp(urlPath, options, response, text);
  if (!allowedStatuses.has(response.status)) {
    throw new Error(
      `${options.method || "GET"} ${urlPath} expected one of ${[...allowedStatuses].join(",")}, ` +
      `got ${response.status}: ${text.slice(0, 240)}`,
    );
  }
  try {
    return { status: response.status, payload: JSON.parse(text) };
  } catch {
    throw new Error(`${urlPath} returned non-JSON: ${text.slice(0, 220)}`);
  }
}

async function requestText(urlPath, options = {}, expectedStatus = 200) {
  let response;
  try {
    response = await fetch(`${httpBase}${urlPath}`, options);
  } catch (error) {
    const recentLogs = serverLogs.slice(-20).join(" | ")
      .replaceAll(adminToken, "<redacted-admin-token>")
      .replaceAll(integratorToken, "<redacted-integrator-token>")
      .replaceAll(viewerToken, "<redacted-viewer-token>")
      .replaceAll(operatorToken, "<redacted-operator-token>");
    throw new Error(
      `${options.method || "GET"} ${urlPath} transport failed; ` +
      `serverExit=${server?.exitCode ?? "null"} serverSignal=${server?.signalCode ?? "null"}; ` +
      `logs=${recentLogs || "<empty>"}`,
      { cause: error },
    );
  }
  const text = await response.text();
  observeHttp(urlPath, options, response, text);
  if (response.status !== expectedStatus) {
    throw new Error(`${options.method || "GET"} ${urlPath} expected ${expectedStatus}, got ${response.status}: ${text.slice(0, 240)}`);
  }
  return text;
}

function viewerHeaders() { return {Authorization: `Bearer ${viewerToken}`}; }

function observeHttp(route, options, response, text) {
  const role = options.headers?.Authorization === viewerHeaders().Authorization ? "viewer"
    : options.headers?.Authorization === opsHeaders().Authorization ? "admin" : "anonymous";
  observeResponse(options.method || "GET", route, response.status, text, {
    mime:response.headers.get("content-type"), role, request:options.body, fixturePorts:{httpPort,rtspPort},
    cacheControl:response.headers.get("cache-control"),
  });
}

function opsJson(urlPath) { return requestJson(urlPath, { headers: opsHeaders() }); }
function clientJson(urlPath) { return requestJson(urlPath, { headers: clientHeaders() }); }
function opsHeaders() { return { Authorization: `Bearer ${adminToken}` }; }
function clientHeaders() { return { Authorization: `Bearer ${adminToken}` }; }
function opsJsonHeaders() { return { ...opsHeaders(), "Content-Type": "application/json" }; }
function clientJsonHeaders() { return { ...clientHeaders(), "Content-Type": "application/json" }; }
function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8")); }
function assert(condition, message) { if (!condition) throw new Error(message); console.log(`[pass] ${message.replace(/ failed$/, "")}`); }

function numberOption(args, name, fallback) {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = Number(args[index + 1]);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be a positive number`);
  return value;
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}
