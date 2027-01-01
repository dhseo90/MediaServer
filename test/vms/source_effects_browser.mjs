// 파일 용도: 실제 채널 UI의 진단, 소유 입력과 사건 상태 전이를 독립적으로 판독한다.
import assert from 'node:assert/strict';
import {createCipheriv,createHash,randomBytes,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';
import {recordConflict,mediaPath,eventually, observeLocalMedia, released, releasedSubscriptions, resources, roleContext, selectedPair} from './live_browser.mjs';

export const sourceEffectGroups = Object.freeze({
  '--source-read': Object.freeze(['UI-076','UI-078','UI-079','UI-108','UI-109','UI-112','SAFE-129']),
  '--source-media': Object.freeze(['SRC-002','SRC-003','SRC-004','SRC-005','SRC-007','SRC-021','SRC-022']),
  '--source-incident': Object.freeze(['SRC-036','SRC-037']),
});
export const sourceEffectIds = Object.freeze(Object.values(sourceEffectGroups).flat());

const script = 'test/vms/source_effects_browser.mjs';
const ops = '/ops/sources';
const events = '/ops/events';
const sourceRoute = '/ops/api/sources';
const viewRoute = '/ops/api/views';
const diagnostic = '/ops/api/source-registry/';
const mediaFile = 'sample_h264.mp4';
const disabledId = '881036';
const missingId = '881037';
const digest = value => createHash('sha256').update(value).digest('hex');
const rootFile = filename => new URL('../../'+filename,import.meta.url);
const read = (file) => JSON.parse(fs.readFileSync(file,'utf8'));
const journal = (dir,row) => fs.appendFileSync(path.join(dir,'source-effects.jsonl'),
  JSON.stringify({at:new Date().toISOString(),...row})+'\n',{mode:0o600});
const objectFields = (object,expected) => {
  for (const [key,value] of Object.entries(expected)) assert.deepEqual(object?.[key],value,key);
};
const keyChanged = (left,right) => JSON.stringify(left) !== JSON.stringify(right);
const safeRoute = route => new URL(route,'http://127.0.0.1').pathname;

// 개발 진단은 옵션과 정확한 등록 행을 모두 요구한다. 정식 그룹 목록은 바뀌지 않는다.
export function validateSourceEffects(features,selection) {
  const ids = features.map(f => f.id);
  const entry = selection==='--source-rule-only' && !keyChanged(ids,['SRC-022'])
    ? [selection] : Object.entries(sourceEffectGroups).find(([,group]) => !keyChanged(group,ids));
  assert(entry,'unknown source evidence group or order');
  const [mode] = entry;
  if(selection!==undefined)assert.equal(mode,selection,'source plan differs from worker');
  const inputs = mode === '--source-read' ? ['test/fixtures/onvif_probe_result_stub.json'] :
    mode === '--source-rule-only' ? ['video/sample_h264_video_only.mp4','models/yolo11n.onnx','models/coco.names'] :
    mode === '--source-media' ? ['video/sample_h264.mp4','video/sample_h264_video_only.mp4','models/yolo11n.onnx','models/coco.names'] : ['video/sample_h264.mp4'];
  for (const file of inputs) {
    const stat = fs.statSync(rootFile(file));
    assert(stat.isFile() && stat.size>0,'source evidence input unavailable '+file);
  }
  for (const feature of features) {
    const def = feature.definition, [c] = def.uiCases;
    assert.equal(def.uiCases.length,1);
    objectFields(c,{id:feature.id,role:'operator',route:mode==='--source-incident'?events:ops});
    assert(def.runners.includes(script) && def.oracles.includes(script));
    assert(feature.files[script] && feature.files[c.oracle]);
    for (const key of ['normal','error','boundary']) assert(def.expect[key].trim());
  }
  return mode;
}

// 원본은 실행 소유 디렉터리에만 두고 요청 본문·인증 자료·세션 별칭은 요약에 싣지 않는다.
export function api(request,base,dir,role) {
  const raw=path.join(dir,'source-http');
  fs.mkdirSync(raw,{recursive:true,mode:0o700});
  // 인증·협상 자료를 포함할 수 있는 원본은 암호화한다. 키와 원본 모두 비공개 보존하며 영수증에는 포함하지 않는다.
  const key=randomBytes(32),keyId=randomUUID();
  fs.writeFileSync(path.join(dir,'source-key-'+keyId),key,{flag:'wx',mode:0o600});
  return async (method,route,expected=200,data,observe) => {
    assert(route.startsWith('/') && !route.startsWith('//'));
    const id=randomUUID();
    const record={phase:'source-http',id,role,method,expected,
      path:safeRoute(route).replace(/(\/webrtc\/session\/)[^/]+/,'$1:alias'),
      targetSha256:digest(route),inputSha256:digest(data===undefined?'':JSON.stringify(data)),
      inputPresent:data!==undefined,status:null,format:'no-response'};
    const alias=/^\/client\/api\/views\/[^/]+\/webrtc\/session\/([^/]+)(?:\/ice)?$/.exec(safeRoute(route));
    if (alias) record.aliasSha256=digest(alias[1]);
    let response,body;
    const errors=[];
    const startedMs=performance.now();
    try {
      response=await request.fetch(base+route,{method,maxRedirects:0,data,timeout:8000});
      record.status=response.status();
      record.format='unreadable';
      const bytes=await response.body();
      record.bytes=bytes.length;
      record.sha256=digest(bytes);
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
      const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
      fs.writeFileSync(path.join(raw,id),Buffer.concat([iv,cipher.getAuthTag(),encrypted]),{flag:'wx',mode:0o600});
      record.keyId=keyId;
      record.raw='source-http/'+id;
      record.format=bytes.length?'non-json':'empty';
      if(bytes.length) {
        try {body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));record.format='json';}
        catch { /* 원본을 보존한 뒤 아래에서 상태와 형식을 별도로 판정한다. */ }
      }
      if(record.status===409 && data)recordConflict(dir,'source-'+method+'-'+digest(route).slice(0,16),body,data);
      if(typeof body?.error==='string')record.errorSha256=digest(body.error);
    } catch(error) {
      record.readFailure=error.name;
      errors.push(new Error(record.path+' '+record.format+' '+id));
    } finally {
      record.mismatch=record.status!==expected;
      record.completedMs=performance.now();
      record.startedMs=startedMs;
      if(record.mismatch)errors.push(new Error(method+' '+record.path+' expected '+expected+' received '+record.status+' '+id));
      if(!record.readFailure&&!(record.format==='json'&&body!==null&&typeof body==='object'||
        expected===204&&record.format==='empty'))errors.push(new Error(record.path+' invalid '+record.format+' response '+id));
      if(response) {
        try {await response.dispose();record.disposed=true;}
        catch {record.disposed=false;errors.push(new Error('response dispose failed '+id));}
      }
      // 생성 확인은 오류 본문이나 응답 해제 실패와 관계없이 소유권 정리에 전달한다.
      try {observe?.(record.status,body);}
      catch(error){record.observerFailure=error.name;errors.push(error);}
      try {journal(dir,record);} catch(error){errors.push(error);}
    }
    throwFailures(errors);
    return {status:record.status,body,sha256:record.sha256,requestId:id,generation:keyId,startedMs,completedMs:record.completedMs};
  };
}

function row(feature,observed) {
  const test = feature.definition.uiCases[0];
  return [{...test,oracleSha256:feature.files[test.oracle],result:'PASS',...observed}];
}

async function waitText(page,selector,value) {
  await page.waitForFunction(({selector,value}) => document.querySelector(selector)?.textContent?.includes(value),
    {selector,value});
  const loc = page.locator(selector);
  assert(await loc.isVisible(),selector);
  return loc.innerText();
}

function diskState(files) {
  return files.map(file => [path.basename(file),fs.existsSync(file)?digest(fs.readFileSync(file)):null]);
}

function treeNames(root) {
  return fs.readdirSync(root,{recursive:true}).sort();
}

function pathNamed(runtime,file) {
  const files = runtime.stateFiles.filter(p => path.basename(p) === file);
  assert.equal(files.length,1,file);
  return files[0];
}

function diagnosticFiles(runtime) {
  const {sources,views,analysis} = runtime.registrySeedPayloadPaths;
  return [sources,views,analysis,runtime.eventStoragePath,pathNamed(runtime,'.media_server.ops_audit.jsonl')];
}

// 중립 문구의 필드명과 false 표시는 허용하고 실제 주소·인증 값이나 원문 필드는 거부한다.
export function assertDiagnosticRedaction(value, forbiddenValues=[]) {
  if (typeof value === 'string') {
    assert(!/(?:rtsps?:\/\/|Authorization:\s*(?:Basic|Bearer)|Developer URL)/i.test(value),'source or credential in presentation');
    for (const forbidden of forbiddenValues) assert(!value.includes(forbidden),'fixture locator or reference exposed');
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key,child] of Object.entries(value)) {
    if (/^(?:rawLocator|rawJson|rawAuditBody|sourceUrl|sourceLocator|rtspUrl|whepUrl|httpUrl|passwordHash|tokenHash|credentialRefValue|credentialValue|providerMaterial)$/i.test(key)) {
      assert.equal(child,false,'forbidden material field '+key);
    }
    assertDiagnosticRedaction(child,forbiddenValues);
  }
}

const readContracts = {
  'UI-076': {endpoint:diagnostic+'approval-gated-recovery-checklist',status:'#source-recovery-checklist-status',
    list:'#source-recovery-checklist-list',schema:'media-server.ops.v340-approval-gated-recovery-checklist.v1',order:10},
  'UI-078': {endpoint:diagnostic+'drill-evidence-export-cleanup-manifest',status:'#source-drill-evidence-manifest-status',
    list:'#source-drill-evidence-artifact-list',schema:'media-server.ops.v340-drill-evidence-export-cleanup-manifest.v1',order:8},
  'UI-079': {endpoint:diagnostic+'field-bridge-condition-gates',status:'#source-field-bridge-gate-status',
    list:'#source-field-bridge-gate-list',schema:'media-server.ops.v340-field-bridge-condition-gates.v1',order:8},
  'UI-108': {endpoint:'/ops/api/onvif/credential-provider-status',status:'#onvifCredentialGateStatus',
    schema:'media-server.ops.v390-onvif-credential-provider-status.v1'},
  'UI-112': {endpoint:diagnostic+'staging-restore-validation-handoff',status:'#sourceStagingRestoreValidationStatus',
    list:'#source-staging-restore-checklist-list',schema:'media-server.ops.v390-staging-restore-validation-handoff.v1'},
  'SAFE-129': {endpoint:diagnostic+'recovery-candidate-package',status:'#source-continuity-drill-status',
    list:'#source-continuity-drill-package-list',schema:'media-server.ops.v340-recovery-candidate-package.v1',order:8},
};

async function compareCards(page,selector,models,attribute,identity,textFields) {
  assert(models.length,selector+' requires real response rows');
  const cards = page.locator(selector+' article['+attribute+']');
  await cards.first().waitFor();
  assert.equal(await cards.count(),models.length,selector);
  return Promise.all(models.map(async (model,index) => {
    const actual = cards.nth(index);
    assert.equal(await actual.getAttribute(attribute),identity(model),selector);
    const text = await actual.innerText();
    const expected = textFields(model);
    for (const value of expected) {
      assert(typeof value==='string' && value.trim() && text.includes(value),selector+' visible response detail differs');
    }
    assertDiagnosticRedaction(text);
    return {identity:identity(model),values:expected};
  }));
}

async function observeNormalDiagnostic(page,id,payload) {
  const contract = readContracts[id];
  assert.equal(payload.schema,contract.schema);
  assert.equal(payload.ok,true);
  assertDiagnosticRedaction(payload);
  const {status,list,order} = contract;
  const boundary = payload.boundaries;
  let observations;
  if (id === 'UI-076') {
    objectFields(boundary,{automaticRecoveryPerformed:false,sourceRegistryWritePerformed:false,opsAuditWritePerformed:false});
    const items = payload.approvalGatedRecoveryChecklistItems.slice(0,order);
    observations = await compareCards(page,list,items,'data-source-recovery-checklist-item',
      item=>item.sourceId,item=>[item.operatorNote,item.dryRunResult,item.readinessStatus]);
    for (const [i,item] of items.entries()) {
      assert(['ready','blocked','field-smoke-needed','not-run'].includes(item.readinessStatus));
      assert.equal(await page.locator(list+' article').nth(i).locator('a').getAttribute('href'),item.opsAuditLinkage.auditRoute);
    }
  } else if (id === 'UI-078') {
    objectFields(payload.redactedDrillArtifactManifest,{manifestOnly:true,artifactExportExecuted:false});
    objectFields(payload.tmpCleanupManifest,{dryRunOnly:true,cleanupExecutionPerformed:false,temporaryCleanupExecuted:false});
    assert.deepEqual(payload.minimumRetainedEvidence,payload.redactedDrillArtifactManifest.artifactItems);
    observations = {
      retained:await compareCards(page,list,payload.minimumRetainedEvidence.slice(0,order),
        'data-source-drill-evidence-artifact',item=>item.artifactKey,item=>[item.label,item.retained?'retained':'not-retained']),
      proposed:await compareCards(page,'#source-drill-evidence-cleanup-list',payload.tmpCleanupManifest.cleanupCandidates.slice(0,order),
        'data-source-drill-evidence-cleanup',item=>item.cleanupKey,item=>[item.status,item.scope,item.reason]),
      scan:await compareCards(page,'#source-drill-evidence-scan-list',payload.sensitiveMaterialScanBoundary.scanPatterns.slice(0,order),
        'data-source-drill-evidence-scan',item=>item,item=>[item]),
    };
  } else if (id === 'UI-079') {
    verifyFieldGates(payload);
    observations = await compareCards(page,list,payload.fieldBridgeConditionGates,'data-source-field-bridge-gate',
      item=>item.gateKey,item=>[item.label,item.fieldSmokeStatus,item.executionStatus,'endpointRequired: true',
        'credentialRequired: true','operatorApprovalRequired: true']);
    await waitText(page,'#source-field-bridge-boundary-list','sourceOnlyPassAccepted: false');
  } else if (id === 'UI-108') {
    objectFields(payload.decision,{primarySelection:'none',fallbackSelection:'in-memory-fixture'});
    objectFields(payload.providerReadiness,{primaryProviderReady:false,productPersistentSecretStoreEnabled:false});
    objectFields(payload.redactionSummary,{referenceValueExposed:false,credentialMaterialExposed:false});
    observations = await waitText(page,status,
      'primarySelection=none / fallback=in-memory-fixture / persistent store deferred / referenceValueExposed=false / credentialMaterialExposed=false');
  } else if (id === 'UI-112') {
    objectFields(boundary,{resultArtifactPersistedByRoute:false,productionRestorePerformed:false,automaticRecoveryPerformed:false});
    observations = await compareCards(page,list,payload.stagingRestoreValidationChecklist,
      'data-source-staging-restore-checklist',item=>item.key,item=>[item.label,item.status]);
    await waitText(page,'#source-staging-restore-result-artifact-list',payload.resultArtifactContract.schema);
    await waitText(page,status,'resultArtifactPersistedByRoute=false / productionRestorePerformed=false / automaticRecoveryPerformed=false');
  } else {
    objectFields(boundary,{automaticRecoveryPerformed:false,sourceRegistryWritePerformed:false,publishedViewWritePerformed:false,opsAuditWritePerformed:false});
    observations = await compareCards(page,list,payload.recoveryCandidates.slice(0,order),'data-source-continuity-drill-package',
      item=>item.recoveryReadiness,item=>[item.displayName,item.recoveryReadiness,item.sourceHealth.status]);
    await waitText(page,status,'drill package sources / ready');
    assert((await page.locator('#source-continuity-drill-validation-list [data-source-continuity-drill-validation]').count())>0);
    assert((await page.locator('#source-continuity-drill-drift-list [data-source-continuity-drill-drift]').count())>0);
  }
  return {schema:payload.schema,observations,boundary};
}

export function verifyFieldGates(payload) {
  assert.deepEqual(payload.fieldBridgeConditionGates.map(g=>g.gateKey).sort(),
    ['external-whep-turn','onvif-real-device','real-cloud-vlm-provider']);
  assert.equal(payload.sourceOnlyPassPolicy.sourceOnlyPassAccepted,false);
  for (const gate of payload.fieldBridgeConditionGates) objectFields(gate,{fieldSmokeStatus:'field-smoke-needed',
    executionStatus:'not-run',endpointRequired:true,credentialRequired:true,operatorApprovalRequired:true,fieldSmokeExecuted:false});
  objectFields(payload.boundaries,{fieldSmokeExecuted:false,endpointProbePerformed:false,credentialProbePerformed:false,vlmProviderCalled:false});
}

function trackRequests(page,base) {
  const requests = [];
  page.on('request',req => {
    const url = new URL(req.url());
    requests.push({external:url.origin!==base,method:req.method(),route:url.pathname});
  });
  return requests;
}

const mutations = rows => rows.filter(row => !['GET','HEAD','OPTIONS'].includes(row.method));

async function waitProgress(page,state) {
  await page.locator('[data-channel-progress][data-state="'+state+'"]').waitFor();
  return state;
}

async function readPair(get,id,viewId=id) {
  const {body:sources} = await get('GET',sourceRoute);
  const {body:views} = await get('GET',viewRoute);
  return {source:sources.sources.find(x=>x.sourceId===id),view:views.views.find(x=>x.viewId===viewId)};
}

async function openNew(page,kind) {
  await page.locator('#add-channel').click();
  const form = page.locator('#channel-form');
  if(kind) await form.locator('[name=kind]').selectOption(kind);
  const id = await form.locator('[name=channelId]').inputValue();
  assert.match(id,/^[1-9][0-9]*$/);
  return {form,id};
}

const probeFile = 'test/fixtures/onvif_probe_result_stub.json';
function onvifDraft(runtime) {
  const fixture = read(rootFile(probeFile));
  const base = 'rtsp://127.0.0.1:'+runtime.rtspPort+'/dhseo?file='+mediaFile;
  fixture.probe.endpoint = runtime.httpBase+'/onvif/device_service';
  fixture.mediaProfiles.forEach((row,index)=>{row.streamUri=base+'&profile='+index;});
  fixture.draftDecision.expectedSourceDraft.rtspUrl=fixture.mediaProfiles[0].streamUri;
  return fixture;
}

async function checkOnvif(page,runtime,get,owned,dir) {
  const base = runtime.httpBase;
  const writes = trackRequests(page,base);
  await page.goto(base+ops);
  const {form,id} = await openNew(page,'onvif');
  const {body:decision,sha256} = await get('GET','/ops/api/onvif/live-import-persist-decision');
  const status = await waitText(page,'#onvifPersistDecisionStatus',
    'importDraftNotSaved=true / oneShotPersist=false / sourceWriteRequired=true');
  assert(status.includes('/ops/api/onvif/channels/{channelId}') && status.includes('rollback='));
  const before = await readPair(get,id);
  assert.deepEqual(before,{source:undefined,view:undefined});
  const draft = onvifDraft(runtime);
  await page.locator('#onvifProbeDraftInput').fill(JSON.stringify(draft));
  const probe = page.waitForResponse(r=>safeRoute(r.url())==='/ops/api/onvif/import-draft');
  await page.locator('#onvifProbeDraftApply').click();
  assert.equal((await probe).status(),200);
  await waitText(page,'#onvifProbeDraftStatus','Probe draft 적용');
  assert.equal(await form.locator('[name=onvifStreamUrl]').inputValue(),draft.mediaProfiles[0].streamUri);
  assert.deepEqual(await readPair(get,id),before);
  assert.deepEqual(mutations(writes).map(x=>x.route),['/ops/api/onvif/import-draft']);

  // 결과를 잃은 쌍 저장과 서버가 보고한 복구 실패를 구분한다.
  const paired = '/ops/api/onvif/channels/'+id;
  const save = page.locator('#channel-save-selected');
  owned.push({id,viewId:id});
  await save.click();
  await waitProgress(page,'confirmed');
  const saved = await readPair(get,id);
  assert(saved.source.tags.includes('onvif'));
  assert.equal(saved.source.rtspUrl,draft.mediaProfiles[0].streamUri);
  assert.equal(saved.view.sourceId,id);
  await page.locator('#channel-more > summary').click();
  await page.locator('[data-toggle-channel="'+id+'"]').click();
  await waitProgress(page,'confirmed');
  const toggled = await readPair(get,id);
  assert.equal(toggled.source.enabled,!saved.source.enabled);
  assert.equal(toggled.view.enabled,!saved.view.enabled);
  const pairWrites = mutations(writes).filter(x=>x.route.startsWith(sourceRoute)||x.route.startsWith(viewRoute)||x.route===paired);
  assert.deepEqual(pairWrites.map(x=>x.method+' '+x.route),['PUT '+paired,'PUT '+paired]);

  await page.locator('[data-view-channel="'+id+'"]').click();
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  await form.locator('[name=displayName]').fill('Owned rollback fixture');
  await page.route(base+paired, route=>route.fulfill({status:500,json:{ok:false,transactionStatus:'rollback-failed',
    consistencyStatus:'manual-recovery-required'}}),{times:1});
  await save.click();
  await waitProgress(page,'recovery');
  const observedWrites = mutations(writes).filter(x=>x.route===paired).length;
  assert(await save.isHidden());
  page.once('dialog',d=>d.accept());
  await page.locator('[data-view-channel="'+id+'"]').click();
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  await waitProgress(page,'recovery');
  assert.equal(mutations(writes).filter(x=>x.route===paired).length,observedWrites);
  assert.deepEqual(await readPair(get,id),toggled);

  // 실제 역할 API의 권한 변경이 현재 브라우저 초안의 쓰기를 중단하는지 확인한다.
  const deniedPage = await page.context().newPage();
  try {
    const deniedWrites = trackRequests(deniedPage,base);
    await deniedPage.goto(base+ops+'#channel='+id);
    await deniedPage.locator('#channel-form [name=displayName]:enabled').waitFor();
    await deniedPage.locator('#channel-form [name=displayName]').fill('Owned denied draft');
    const logout = await page.context().request.post(base+'/logout',{maxRedirects:0});
    assert.equal(logout.headers().location,'/login');
    assert.equal((await page.context().request.get(base+'/auth/whoami',{maxRedirects:0})).status(),401);
    await deniedPage.locator('#channel-save-selected').click();
    await waitProgress(deniedPage,'denied');
    assert.deepEqual(mutations(deniedWrites),[]);
    assert.deepEqual(await readPair(get,id),toggled);
  } finally { await deniedPage.close(); }
  const observed = {normal:{id,status,schema:decision.schema,sha256,saved:true,toggled:true},
    error:{rollbackStatus:500,recovery:'recovery',additionalWrites:0,revokedStatus:401,denied:true},
    boundary:{draftRegistryWrites:0,pairWrites:pairWrites.map(w=>w.method+' '+w.route),unchangedAfterErrors:true}};
  journal(dir,{id:'UI-109',...observed});
  return observed;
}

// 조회 자체에는 세션 생성도 허용하지 않는다. 입력 편집을 확인할 때도 영상을 끈다.
async function openDiagnostic(page,id) {
  if(id==='UI-108'){
    await openNew(page,'onvif');
    return;
  }
  if(!await page.locator('#camera-diagnostic-view').isVisible())await page.locator('#channel-diagnostics').click();
  const picker=page.locator('#camera-diagnostic-picker');
  await picker.selectOption({'UI-076':'5','UI-078':'6','UI-079':'7','UI-112':'3','SAFE-129':'4'}[id]);
  const technical=page.locator('#camera-technical');
  if(!await technical.evaluate(el=>el.open))await technical.locator('summary').click();
  await page.locator(readContracts[id].status).waitFor();
}

async function checkDiagnostics(page,runtime,get,owned,dir) {
  const base=runtime.httpBase, requests = trackRequests(page,base);
  const contracts = Object.entries(readContracts);
  const matching = item => response=>safeRoute(response.url())===item.endpoint && response.request().method()==='GET';
  // 각 응답의 원래 만료 시각과 예외를 보존하고, 다른 항목의 판독 중에도 즉시 처리기를 연결한다.
  const pending = ([,contract])=>{
    const response=page.waitForResponse(matching(contract));
    response.catch(()=>{});
    return response;
  };
  await page.goto(base+ops);
  const input = page.locator('#channels-body [data-view-channel]').first();
  await input.waitFor();
  const settle = Object.values(readContracts).map(c=>c.status);
  for (const selector of settle) await page.locator(selector).waitFor({state:'attached'});
  // 첫 상태 샘플이 쓰는 기존 건강 감사와 진단 자체의 부작용을 구분한다.
  await get('GET','/ops/api/source-health');
  const files = diagnosticFiles(runtime);
  const before = diskState(files), names = treeNames(runtime.temporaryRoot);
  let requestMark = requests.length;
  const responses = contracts.map(pending);
  await page.reload();
  const observations = new Map();
  for (const [index,[id,contract]] of contracts.entries()) {
    await openDiagnostic(page,id);
    const res = await responses[index];
    assert.equal(res.status(),200,id);
    const payload = await res.json();
    const normal = await observeNormalDiagnostic(page,id,payload);
    observations.set(id,{normal:{...normal,status:res.status(),sha256:digest(await res.body())}});
    assertDiagnosticRedaction(await page.locator(contract.list??contract.status).innerText());
  }
  const readRequests = requests.slice(requestMark);
  assert.deepEqual(mutations(readRequests),[]);
  assert(!readRequests.some(row=>row.external));
  assert.deepEqual(diskState(files),before);
  assert.deepEqual(treeNames(runtime.temporaryRoot),names);

  const unavailable = contracts.filter(([id])=>id!=='UI-079');
  const routes = unavailable.map(([,contract])=>base+contract.endpoint);
  for (const route of routes) await page.route(route, req=>req.fulfill({status:503,json:{error:'owned diagnostic unavailable'}}),{times:1});
  requestMark = requests.length;
  const failed = unavailable.map(pending);
  await page.reload();
  const testedChannel = await input.getAttribute('data-view-channel');
  for (const [index,[id,contract]] of unavailable.entries()) {
    await openDiagnostic(page,id);
    assert.equal((await failed[index]).status(),503,id);
    const text = await waitText(page,contract.status,id==='UI-108'?'providerReadiness 불러오기 실패':'진단 자료를 불러오지 못했습니다.');
    if (contract.list) assert.equal(await page.locator(contract.list+' > *').count(),0);
    assert(!/ready\s+[1-9]|복구 완료|정리 완료|인증 성공|restore complete|cutover complete|primarySelection=none/.test(text));
    observations.get(id).error={failedStatus:503,text,testedChannel};
  }
  await page.locator('#channel-diagnostics').click();
  await page.locator('#camera-auto').uncheck();
  page.once('dialog',d=>d.accept());
  await input.click();
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  assert.equal(await page.locator('#channel-form [name=channelId]').inputValue(),testedChannel);
  assert(await page.locator('#channel-save-selected').isEnabled());
  assert.deepEqual(mutations(requests.slice(requestMark)),[]);
  assert(!requests.slice(requestMark).some(row=>row.external));
  assert.deepEqual(diskState(files),before);
  assert.deepEqual(treeNames(runtime.temporaryRoot),names);
  const gates = observations.get('UI-079');
  gates.error={execution:gates.normal.observations.map(o=>o.values.slice(1,3)),sourceOnlyPassAccepted:false};

  for (const [id,observed] of observations) {
    observed.boundary={registryBefore:before,registryAfter:diskState(files),ownedPathsSha256:digest(JSON.stringify(names)),
      writeRequests:0,externalBrowserRequests:0};
    journal(dir,{id,...observed});
  }
  const paired = await page.context().newPage();
  try { observations.set('UI-109',await checkOnvif(paired,runtime,get,owned,dir)); }
  finally { await paired.close(); }
  return observations;
}

// 시작 전에 사건 원본을 한 번만 쓴다. 활성·비활성·미등록 입력은 별도 좌표로 남긴다.
export function prepareIncidentSourceEffects(directory,sources) {
  assert.equal(fs.realpathSync(directory),directory);
  const file = mediaFile;
  const target = sources.filter(s=>s.kind==='file' && s.file===file && s.enabled);
  assert.equal(target.length,1,'need one file input for the health transition');
  const seed = {live:target[0].sourceId,disabled:disabledId,missing:missingId};
  assert(sources.every(s=>s.sourceId!==disabledId && s.sourceId!==missingId));
  const eventPath = path.join(directory,'events.jsonl');
  assert(fs.lstatSync(eventPath).isFile() && fs.statSync(eventPath).size===0);
  // evidence=any 조회에도 같은 사건이 포함되도록 격리된 표본 이미지를 실제로 저장한다.
  const snapshots=path.join(directory,'snapshots');
  fs.mkdirSync(snapshots,{recursive:true,mode:0o700});
  assert.equal(fs.realpathSync(snapshots),snapshots);
  const snapshot=path.join(snapshots,'source-effects-'+seed.live+'.ppm');
  fs.writeFileSync(snapshot,'P3\n2 1\n255\n255 0 0 0 0 255\n',{flag:'wx',mode:0o600});
  const now=Date.now();
  const records=Object.values(seed).map((source,index)=>({
    schema:'media-server.va.event-record.v1',eventId:'source-effects-'+source,eventType:'intrusion-dwell',
    streamId:source,channelId:source,trackId:index+1,classId:0,className:'person',startTime:now-1000,
    updateTime:now,endTime:0,status:'active',zoneId:'source-fixture',lineId:'',scenarioName:'fixture',scenarioPhase:'dwell',
    confidence:0.9,snapshotPath:source===seed.live?snapshot:'',clipPath:'',preEventMs:0,postEventMs:0,
    metadata:{schema:'media-server.va.event-record.metadata.v1'}
  }));
  const bytes=records.map(item=>JSON.stringify(item)+'\n').join('');
  fs.writeFileSync(eventPath,bytes,{flag:'r+',mode:0o600});
  return {path:eventPath,sha256:digest(bytes),sources:seed,file,snapshot,snapshotSha256:digest(fs.readFileSync(snapshot))};
}

export function verifyIncidentSample(workspace,health,sources,live) {
  const summary=workspace.operatorRecheckRecoveryQueueSummary;
  const correlation=workspace.incidentSourceCorrelationSummary;
  const queued=live?2:3;
  objectFields(summary,{itemCount:3,queuedForRecheck:queued,retryCandidates:queued,cleared:3-queued,
    dryRunReady:0,dryRunNotRun:queued});
  objectFields(correlation,{itemCount:3,sourceRecheckRequired:queued,sourceClear:3-queued});
  assert.equal(workspace.resolutionQueue.length,3);
  const rows=Object.entries(sources).map(([role,sourceId])=>{
    const eventId='source-effects-'+sourceId;
    const matches=workspace.resolutionQueue.filter(row=>row.eventId===eventId);
    assert.equal(matches.length,1,eventId);
    const [item]=matches;
    const current=health.find(row=>row.sourceId===sourceId);
    const clear=live && role==='live';
    const status=role==='missing'?'not-registered':clear?'live':'offline';
    const reason=role==='missing'?'source-health-missing':clear?'receiving':role==='disabled'?'disabled':'no-subscriber';
    if (role==='missing') assert.equal(current,undefined);
    else objectFields(current,{status,reason,warnings:[]});
    const {sourceReliability:reliability,incidentSourceCorrelation:c,operatorRecheckRecoveryQueue:q}=item;
    objectFields(item,{sourceId});
    objectFields(reliability,{sourceId,sourceHealthPresent:role!=='missing',sourceHealthStatus:status,sourceHealthReason:reason});
    objectFields(c,{sourceId,eventId,schema:'media-server.ops.v330-incident-source-correlation.v1',
      sourceHealthStatus:status,sourceHealthReason:reason,recentFailureContext:reliability.recentFailureContext,
      sourceHealthAuditLinked:true,sourceAuditRoute:'/ops/sources#auditArea=channels&auditPreset=source-health-state-change',
      sourceCauseCategory:role==='missing'?'source-context-missing':clear?'source-clear':'source-health-degraded',
      sourceRecheckRequired:!clear});
    objectFields(q,{sourceId,eventId,schema:'media-server.ops.v330-operator-recheck-recovery-queue.v1',
      failedOnlyRecheck:true,recheckStatus:clear?'not-required':'required',
      queueStatus:clear?'cleared':'queued-operator-note-required',
      retryCandidate:clear?'none':role==='missing'?'source-mapping-recheck':'source-health-recheck',
      retryCandidateAvailable:!clear,dryRunResultStatus:clear?'not-required':'blocked-not-run',
      recoveryQueueWritePerformed:false,persistentRecoveryQueueCreated:false,autoRecoveryApplied:false,externalRecoveryPerformed:false});
    for (const read of [c,q]) objectFields(read,{eventRecordWritePerformed:false,sourceRegistryWritePerformed:false,
      publishedViewWritePerformed:false,viewerClientExposureAdded:false,sourceUrlExposed:false,rawJsonExposed:false});
    return {eventId,sourceId,status,reason,category:c.sourceCauseCategory,queue:q.queueStatus,
      retry:q.retryCandidate,dryRun:q.dryRunResultStatus};
  });
  return {queued:summary.queuedForRecheck,cleared:summary.cleared,retries:summary.retryCandidates,rows};
}

// 기동 전 만든 사건을 인증된 관리자 세션에서 읽는다. 공식 UI 조작은 별도로 판정한다.
export async function observeSourceReliability(get,seed) {
  const {sourceReliabilityReviewRoute,verifySourceReliabilityResponse} =
    await import('../../scripts/internal/verify_v320_source_reliability_runtime_sample.mjs');
  const health=await get('GET','/health');
  assert.equal(health.body.status,'ok');
  const storage=await get('GET','/lab/analysis/event-storage/status');
  assert.equal(storage.body.enabled,true);
  assert.equal(storage.body.activePath,seed.path);
  const sourceId=seed.sources.live;
  const eventId='source-effects-'+sourceId;
  assert.equal(digest(fs.readFileSync(seed.snapshot)),seed.snapshotSha256);
  const route=sourceReliabilityReviewRoute(eventId);
  const response=await get('GET',route);
  const reliability=verifySourceReliabilityResponse(response.body,{eventId,sourceId});
  const workspace=response.body.unifiedResolutionWorkspace;
  assert.equal(workspace.resolutionQueue.filter(row=>row.eventId===eventId).length,1);
  objectFields(reliability,{sourceHealthPresent:true,sourceHealthStatus:'offline',sourceHealthReason:'no-subscriber'});
  assertDiagnosticRedaction(workspace);
  assert.equal(digest(fs.readFileSync(seed.path)),seed.sha256);
  return {supplementaryFor:'SAFE-106',role:'admin',eventId,sourceId,seedSha256:seed.sha256,snapshotSha256:seed.snapshotSha256,
    healthSha256:health.sha256,storageSha256:storage.sha256,storageEnabled:storage.body.enabled,
    route,status:response.status,sha256:response.sha256,schema:workspace.schema,
    implemented:workspace.sourceReliabilityContextImplemented,summary:workspace.sourceReliabilitySummary,reliability};
}

async function observeIncidents(page,runtime,get,viewer,seed,owned,dir) {
  assert(seed && seed.path===runtime.eventStoragePath && digest(fs.readFileSync(seed.path))===seed.sha256);
  assert.equal(seed.file,mediaFile);
  const base=runtime.httpBase;
  assert(!read(runtime.registrySeedPayloadPaths.sources).sources.some(row=>[disabledId,missingId].includes(row.sourceId)));
  owned.push({id:disabledId});
  await get('POST',sourceRoute,201,{sourceId:disabledId,kind:'rtsp',rtspUrl:'rtsp://127.0.0.1:'+runtime.rtspPort+'/unopened',
    displayName:'Owned disabled source',enabled:false});
  const filePaths=[seed.path,runtime.registrySeedPayloadPaths.sources,runtime.registrySeedPayloadPaths.views];
  const before=diskState(filePaths);
  const requests=trackRequests(page,base);
  const reviewRoute='/ops/api/events/reviews';
  const auditRoute='/ops/api/audit?area=channels&action=source-health-state-change&target='+encodeURIComponent('source:'+seed.sources.live);
  async function sample(live) {
    const health=(await get('GET','/ops/api/source-health')).body.sourceHealth;
    const response=page.waitForResponse(r=>safeRoute(r.url())===reviewRoute && r.request().method()==='GET');
    const nav=await page.goto(base+events);
    assert.equal(nav.status(),200);
    const result=await response;
    assert.equal(result.status(),200);
    const bytes=await result.body(), data=JSON.parse(bytes);
    assertDiagnosticRedaction(data.unifiedResolutionWorkspace);
    const observed=verifyIncidentSample(data.unifiedResolutionWorkspace,health,seed.sources,live);
    for (const row of observed.rows) {
      const card=page.locator('[data-v320-resolution-event="'+row.eventId+'"]');
      await card.waitFor();
      const text=await card.innerText();
      assert(text.includes(row.status) && text.includes(row.queue),row.eventId);
      assertDiagnosticRedaction(text);
    }
    return {...observed,sha256:digest(bytes),status:result.status()};
  }
  const offline=await sample(false);
  journal(dir,{ids:sourceEffectGroups['--source-incident'],phase:'offline',sample:offline});
  const sourceReliability=await observeSourceReliability(get,seed);
  journal(dir,{phase:'source-reliability',...sourceReliability});
  const beforeAudit=(await get('GET',auditRoute)).body.entries.map(row=>row.id);
  const tap=(await get('POST','/lab/analysis/taps?file='+encodeURIComponent(seed.file)+'&va=1&detector=dummy&fps=4&maxQueue=1')).body;
  assert.match(tap.tapId,/^[a-zA-Z0-9_-]+$/);
  const tapRoute='/lab/analysis/taps/'+tap.tapId;
  let live, audit;
  try {
    const frames=await eventually(async()=>{
      const {tap:row}=(await get('GET',tapRoute)).body;
      return row?.tapId===tap.tapId && row.decodedFrames>0 && row.hasLatestFrame && row.decodedFrames;
    },'incident tap emitted no decoded frames',12000);
    live={...await sample(true),frames};
    const entries=(await get('GET',auditRoute)).body.entries.filter(row=>!beforeAudit.includes(row.id));
    assert.equal(entries.length,1);
    const [change]=entries;
    objectFields(change,{area:'channels',action:'source-health-state-change',target:'source:'+seed.sources.live});
    objectFields(change.before,{status:'offline',reason:'no-subscriber'});
    objectFields(change.after,{status:'live',reason:'receiving'});
    audit={id:change.id,action:change.action,target:change.target,
      before:{status:change.before.status,reason:change.before.reason},after:{status:change.after.status,reason:change.after.reason}};
    journal(dir,{ids:sourceEffectGroups['--source-incident'],phase:'live',sample:live,audit});
  } finally { await get('DELETE',tapRoute); }
  assert(!(await get('GET','/lab/analysis/taps')).body.taps.some(x=>x.tapId===tap.tapId));
  const viewerGet=api(viewer.request,base,dir,'viewer');
  const denials=[];
  for (const route of [reviewRoute,'/ops/api/source-health',auditRoute,tapRoute]) {
    const response=await viewerGet('GET',route,403);
    assertDiagnosticRedaction(response.body);
    denials.push({route:safeRoute(route),status:response.status,sha256:response.sha256});
  }
  const vp=await viewer.newPage();
  try {
    const response=await vp.goto(base+'/client/live');
    assert.equal(response.status(),200);
    assertDiagnosticRedaction(await vp.locator('body').innerText());
    for (const event of live.rows) assert(!(await vp.locator('body').innerText()).includes(event.eventId));
  } finally { await vp.close(); }
  assert.deepEqual(mutations(requests),[]);
  assert(!requests.some(row=>row.external));
  const after=diskState(filePaths);
  assert.deepEqual(before,after);
  const error={denials,operatorResponseRedacted:true,viewerScreenRedacted:true};
  const boundary={offlineQueue:offline.queued,liveQueue:live.queued,offlineClear:offline.cleared,liveClear:live.cleared,
    audit,before,after,tabReleased:true,readOnlyBrowserRequests:requests.length};
  const observations=new Map([
    ['SRC-036',{normal:{events:live.rows,audit},error,boundary:{...boundary,sourceReliability}}],
    ['SRC-037',{normal:{queued:live.queued,retries:live.retries,events:live.rows},error,boundary}]
  ]);
  for (const [id,observed] of observations) journal(dir,{id,...observed});
  return observations;
}

// 고정 소유 경로 외에는 제품 인증 맥락에 전달하지 않는다.
export function loopbackWhepPath(pathname,method,endpoint,sessions) {
  if (pathname===endpoint && method==='POST') return '/whep?file='+encodeURIComponent(mediaFile);
  if (sessions.has(pathname) && ['PATCH','DELETE'].includes(method)) return sessions.get(pathname);
  return null;
}

// 하나의 양성 WHEP 입력만 소유한다. 비상 정리는 정상 반환 근거가 아니다.
export function confirmedWhep(requests) {
  const rows=requests.filter(r=>r.route==='whep');
  const posts=rows.filter(r=>r.method==='POST');
  const deletes=rows.filter(r=>r.method==='DELETE');
  if(posts.length!==1 || deletes.length!==1) return false;
  const [start]=posts,[end]=deletes;
  return start.status===201 && !!start.owner && start.owner===end.owner &&
    rows.indexOf(start)<rows.indexOf(end) && [200,204].includes(end.status) && end.absent===404 &&
    end.completed===true && !rows.some(r=>r.emergency);
}

async function openOwnedInput(operator,base,fileOnly=false) {
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const bytes=fs.readFileSync(rootFile('video/'+mediaFile));
  const prefix='/source-effects-'+randomUUID();
  const endpoint=prefix+'/whep', filePath=prefix+'/file.mp4';
  const sessions=new Map(),requests=[],faults=[];
  let fileAvailable=true, pending=0;
  const server=http.createServer(async (req,res)=>{
    ++pending;
    try {
      const pathname=req.url;
      assert(typeof pathname==='string' && pathname.startsWith('/'));
      if (pathname===filePath && ['HEAD','GET'].includes(req.method)) {
        if (!fileAvailable) {
          requests.push({route:'file',status:503});
          res.writeHead(503).end();
          return;
        }
        const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        const start=range?Number(range[1]):0;
        const end=range?.[2]?Math.min(Number(range[2]),bytes.length-1):bytes.length-1;
        if (!(Number.isSafeInteger(start) && Number.isSafeInteger(end) && start<=end && end<bytes.length)) {
          res.writeHead(416,{'content-range':'bytes */'+bytes.length}).end();
          return;
        }
        const status=range?206:200;
        requests.push({route:'file',status,method:req.method,bytes:end-start+1});
        res.writeHead(status,{'content-type':'video/mp4','accept-ranges':'bytes','content-length':end-start+1,
          ...(range?{'content-range':'bytes '+start+'-'+end+'/'+bytes.length}:{})});
        res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));
        return;
      }
      if(fileOnly){res.writeHead(404).end();return;}
      if (pathname===endpoint && req.method==='OPTIONS') {
        res.writeHead(204,{'accept-post':'application/sdp','allow':'OPTIONS, POST'}).end();
        return;
      }
      if (pathname===prefix+'/no-samples' && ['OPTIONS','POST'].includes(req.method)) {
        requests.push({route:'no-samples',status:503});
        res.writeHead(503).end();
        return;
      }
      const target=loopbackWhepPath(pathname,req.method,endpoint,sessions);
      if (!target) {res.writeHead(404).end();return;}
      const data=[];
      let length=0;
      for await(const chunk of req){
        length+=chunk.length;
        assert(length<=256*1024,'oversize owned input');
        data.push(chunk);
      }
      const method=req.method;
      const contentType=method==='POST'?'application/sdp':'application/trickle-ice-sdpfrag';
      const upstream=await operator.fetch(base+target,{method,maxRedirects:0,timeout:8000,
        ...(data.length?{data:Buffer.concat(data),headers:{'content-type':contentType}}:{})});
      const status=upstream.status();
      assert(status<300 || status>=400,'owned input cannot redirect');
      const headers={};
      const receipt={route:'whep',method,status,at:Date.now()};
      requests.push(receipt);
      if (status===201 && method==='POST') {
        const location=upstream.headers().location;
        assert.match(location,/^\/whep\/session\/[a-zA-Z0-9_-]+$/);
        const alias=prefix+'/session/'+randomUUID();
        receipt.owner=digest(location);
        sessions.set(alias,location);
        headers.location=alias;
        headers['content-type']='application/sdp';
        headers['accept-patch']='application/trickle-ice-sdpfrag';
        const etag=upstream.headers().etag;
        if(etag && /^"[^"\r\n]+"$/.test(etag)) headers.etag=etag;
      }
      const response=await upstream.body();
      await upstream.dispose();
      if (status===201 && method==='POST') {
        // 실제 원본에서만 결속한다. SDP나 세션 권한은 조사 로그에 남기지 않는다.
        const offer=Buffer.concat(data);
        const media=bytes=>/^v=0\r?$/m.test(bytes.toString()) && /^m=video /m.test(bytes.toString());
        receipt.sdp={offerSha256:digest(offer),answerSha256:digest(response),
          videoOffer:media(offer),videoAnswer:media(response)};
      }
      res.writeHead(status,headers).end(status<300?response:undefined);
      if (method==='DELETE' && [200,204].includes(status)) {
        receipt.owner=digest(target);
        // 실제 DELETE를 전달한 다음에만 같은 상류 소유자의 상태를 독립 확인한다.
        const gone=await operator.get(base+target+'/ice',{maxRedirects:0,timeout:8000});
        receipt.absent=gone.status();
        await gone.dispose();
        assert.equal(receipt.absent,404);
        assert.equal(sessions.get(pathname),target);
        sessions.delete(pathname);
        receipt.completed=true;
      }
    } catch {
      faults.push('owned-input-request-failed');
      if (!res.headersSent) res.writeHead(502);
      res.end();
    } finally { --pending; }
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const address=server.address();
  assert.equal(address.address,'127.0.0.1');
  const own='http://127.0.0.1:'+address.port;
  return {whep:own+endpoint,http:own+filePath,failedWhep:own+prefix+'/no-samples',fileSha256:digest(bytes),
    setFileAvailable:value=>{fileAvailable=value;},requests,
    returned:()=>!pending && sessions.size===0 && !faults.length && confirmedWhep(requests),
    close:async()=>{
      let outstanding;
      try {
        await eventually(()=>!pending && !sessions.size, 'upstream callbacks or sessions outstanding',8000);
      } catch (error) { faults.push(error.message); }
      outstanding=sessions.size;
      try {
        for(const route of sessions.values()) {
          const result=await operator.delete(base+route,{maxRedirects:0,timeout:8000});
          requests.push({route:'whep',method:'DELETE',emergency:true,owner:digest(route),status:result.status()});
          assert([200,404].includes(result.status()));
          await result.dispose();
        }
      } finally {
        await new Promise((resolve,reject)=>server.close(err=>err?reject(err):resolve()));
      }
      assert.equal(server.listening,false);
      assert.equal(pending,0);
      assert.equal(sessions.size,outstanding);
      assert.deepEqual(faults,[]);
      assert.equal(outstanding,0,'upstream WHEP producer failed to release its session');
    }};
}

function viewBody(sourceId,viewId=sourceId,override={}) {
  return {viewId,sourceId,displayName:'Owned view '+viewId,enabled:true,allowedOverlayModes:['raw','va-overlay','va-rule'],
    allowedRuleIds:[],defaultRuleId:'',showDashboard:true,showEvents:true,showMetadataSummary:true,maxTiles:1,clientGroups:[],...override};
}

const fieldsByKind={rtsp:'rtspUrl',http:'httpUrl',whep:'whepUrl',webrtc:'webrtcSourceId'};

async function createInput(page,base,get,owned,kind,locator,onSave) {
  const field=fieldsByKind[kind];
  const requests=trackRequests(page,base);
  await page.goto(base+ops);
  const {form,id}=await openNew(page,kind);
  await form.locator('[name=displayName]').fill('Owned '+kind+' '+id);
  const validation=page.locator('#channel-validation');
  const save=page.locator('#channel-save-selected');
  await save.click();
  await validation.waitFor();
  assert((await validation.innerText()).trim());
  assert.deepEqual(mutations(requests),[]);
  const absent=await readPair(get,id);
  assert.deepEqual(absent,{source:undefined,view:undefined});
  await form.locator('[name='+field+']').fill(locator);
  owned.push({id,viewId:id});
  if (onSave) await onSave({id,form,save,requests});
  else await save.click();
  await waitProgress(page,'confirmed');
  const saved=await readPair(get,id);
  objectFields(saved.source,{sourceId:id,kind,[field]:locator});
  objectFields(saved.view,{viewId:id,sourceId:id});
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  await form.locator('[name=zone]').fill('Owned '+kind+' checked');
  const writesBefore=mutations(requests).length;
  await save.click();
  await waitProgress(page,'confirmed');
  const modified=await readPair(get,id);
  objectFields(modified.source,{sourceId:id,kind,[field]:locator,zone:'Owned '+kind+' checked'});
  assert.deepEqual(modified.view,saved.view);
  const updated=mutations(requests).slice(writesBefore).filter(r=>r.route.startsWith(sourceRoute)||r.route.startsWith(viewRoute));
  assert.deepEqual(updated.map(r=>r.method+' '+r.route),['PUT '+sourceRoute+'/'+id]);
  return {id,field,sourceDigest:digest(JSON.stringify(modified.source)),viewDigest:digest(JSON.stringify(modified.view)),
    mutations:mutations(requests).filter(r=>r.route.startsWith(sourceRoute)||r.route.startsWith(viewRoute))};
}

// 동일 응답 바이트의 지문과 의미를 남긴다. SDP, capability 및 세션 식별자는 평문으로 기록하지 않는다.
export async function inspectPlaybackResponse(response,observation) {
  observation.status=response.status();
  const bytes=await response.body();
  observation.bytes=bytes.length;
  observation.sha256=digest(bytes);
  const body=JSON.parse(bytes.toString('utf8'));
  if(!body || typeof body!=='object'||Array.isArray(body))throw Error('invalid playback response');
  if(body.sessionId)observation.alias=digest(String(body.sessionId));
  if(body.offer)observation.offer=digest(String(body.offer));
  if(typeof body.error==='string'){
    observation.errorSha256=digest(body.error);
    observation.error=/^[a-zA-Z0-9 .,()_-]{1,192}$/.test(body.error)&&
      !/password|session|secret|token|credential|key|bearer/i.test(body.error)?body.error:'[redacted]';
  }
  return body;
}

// 실제 게시자·격리 피어·Client에서 동일한 판독기를 해당 문서에만 설치한다.
export function installSignalOracle(){
  function statistic(value){
    if(value===null)return {state:'null'};
    if(value===undefined)return {state:'undefined'};
    if(!Number.isFinite(value))return {state:String(value)};
    return {state:value===0?'zero':'finite',value};
  }
  // 440Hz 성분의 직교 투영이 나머지 성분의 합보다 큰지 확인한다.
  // 신호 크기와 위상은 자유롭고, 기준 주파수의 양옆 한 구간도 대조한다.
  function analyse(pcm,rate){
    if(pcm.length!==4096||!pcm.every(Number.isFinite)||!(rate>880))throw Error('invalid PCM');
    let power=0;
    for(const x of pcm)power+=x*x;
    const share=hz=>{
      let re=0,im=0;
      for(let i=0;i<pcm.length;++i){
        const angle=i*2*Math.PI*hz/rate;
        re+=pcm[i]*Math.cos(angle); im+=pcm[i]*Math.sin(angle);
      }
      return power?2*(re*re+im*im)/(pcm.length*power):0;
    };
    const tone=share(440),lo=share(440-rate/pcm.length),hi=share(440+rate/pcm.length);
    return {rms:Math.sqrt(power/pcm.length),tone,lo,hi,match:tone>0.5&&tone>lo&&tone>hi};
  }
  function meter(context,track,report){
    if(track?.kind!=='audio'||!track.id||track.readyState!=='live'||!track.enabled)
      throw Error('missing actual audio track');
    Object.assign(report,{track:track.id,rate:context.sampleRate,windows:[],closed:false});
    const nodes=[];
    function close(){
      const errors=[];
      for(const n of nodes)try{n.disconnect();}catch(e){errors.push(e);}
      if(errors.length)throw new AggregateError(errors,'audio monitor disconnect');
      report.closed=true;
    }
    let analyser;
    try{
      const source=context.createMediaStreamSource(new MediaStream([track]));
      nodes.push(source);
      analyser=context.createAnalyser();nodes.push(analyser);analyser.fftSize=4096;
      const mute=context.createGain();nodes.push(mute);mute.gain.value=0;
      source.connect(analyser);analyser.connect(mute);mute.connect(context.destination);
      report.outputGain=mute.gain.value;
    }catch(e){close();throw e;}
    function sample(){
      report.context=context.state;
      if(report.closed||context.state!=='running'||track.readyState!=='live'||!track.enabled)
        throw Error('inactive signal path');
      if(report.windows.length===2)return;
      const time=context.currentTime,prior=report.windows.at(-1);
      if(!Number.isFinite(time)||time<(prior?.time??0)+4096/context.sampleRate)return;
      const pcm=new Float32Array(4096);
      analyser.getFloatTimeDomainData(pcm);
      const point={time,muted:track.muted,...analyse(pcm,context.sampleRate)};
      report.last=point;
      if(!point.match||point.muted)return;
      const bytes=btoa(String.fromCharCode(...new Uint8Array(pcm.buffer)));
      if(prior?.float32===bytes)return;
      report.windows.push({...point,float32:bytes});
    }
    return {sample,close};
  }
  // 각 누적값의 첫 유효 표본과 증가 시점을 따로 둔다. 통계 객체나 트랙이 바뀌면 결합하지 않는다.
  function progress(out){
    const bindings=new Map();
    Object.assign(out,{streams:{},first:{},progress:{},advancedAt:{},statistics:[]});
    function observe(label,pc,tx,item,stats){
      const rx=item.type==='inbound-rtp';
      const track=(rx?tx?.receiver:tx?.sender)?.track;
      const codec=stats.get(item.codecId)?.mimeType?.toLowerCase();
      const identity={id:item.id,ssrc:item.ssrc,mid:item.mid,kind:item.kind,codec,track:track?.id,
        transport:item.transportId};
      if(!track?.id||!track.enabled||track.readyState!=='live'||track.kind!==item.kind||!item.id||
        !Number.isInteger(item.ssrc)||!item.transportId||!item.mid||tx.mid!==item.mid||
        codec!==(item.kind==='audio'?'audio/opus':'video/h264')||
        (rx&&item.trackIdentifier!==track.id))
        throw Error('unbound '+label+' RTP track');
      const prior=bindings.get(label);
      if(!prior){
        bindings.set(label,{pc,tx,track});
        out.streams[label]=identity;
      }else if(prior.pc!==pc||prior.tx!==tx||prior.track!==track||
        JSON.stringify(identity)!==JSON.stringify(out.streams[label]))throw Error('changed '+label+' generation');
      if(!Number.isFinite(item.timestamp))throw Error('missing RTP timestamp');
      const state=bindings.get(label);
      if(item.timestamp<state.at)throw Error('stale RTP report');
      if(item.timestamp===state.at)return;
      state.at=item.timestamp;
      const video=item.kind==='video';
      const values=rx?(video?{decoded:item.framesDecoded,videoReceived:item.packetsReceived,videoInBytes:item.bytesReceived}:
        {receivedAudio:item.totalSamplesReceived,audioReceived:item.packetsReceived,audioInBytes:item.bytesReceived}):
        (video?{frames:item.framesEncoded,videoPackets:item.packetsSent,bytes:item.bytesSent}:
          {audioPackets:item.packetsSent,audioBytes:item.bytesSent});
      if(!video){
        const point={label,at:item.timestamp};
        const source=rx?item:stats.get(item.mediaSourceId);
        if(!rx&&source?.trackIdentifier&&source.trackIdentifier!==track.id)throw Error('changed sender source');
        for(const k of ['totalAudioEnergy','audioLevel','totalSamplesDuration'])point[k]=statistic(source?.[k]);
        if(rx){
          for(const k of ['totalSamplesReceived','concealedSamples','silentConcealedSamples','packetsLost'])
            point[k]=statistic(item[k]);
          if(Number.isFinite(item.concealedSamples)&&Number.isFinite(item.totalSamplesReceived))
            values.unconcealed=item.totalSamplesReceived-item.concealedSamples;
        }
        out.statistics.push(point);
      }
      for(const [key,value] of Object.entries(values)){
        if(!Number.isFinite(value))continue;
        if(value<0||value<out.progress[key])throw Error('regressed '+key);
        out.first[key]??=value;
        out.progress[key]=value;
        if(value>out.first[key])out.advancedAt[key]??=item.timestamp;
      }
    }
    function pending(send,receive){
      const keys=[];
      if(send)keys.push('videoPackets','bytes','frames','audioPackets','audioBytes');
      if(receive)keys.push('videoReceived','videoInBytes','audioReceived','audioInBytes','decoded','receivedAudio');
      if('unconcealed' in out.first)keys.push('unconcealed');
      return keys.filter(k=>!(k in out.advancedAt));
    }
    return {observe,pending};
  }
  window.__u7Signal={statistic,analyse,meter,progress};
}

// 실제 표시 영상의 peer에서 오디오 수신기를 선택한다. 제품 트랙과 출력 설정은 건드리지 않는다.
export async function clientSignal(node){
  const report={signal:{},muted:node.muted};
  const until=Date.now()+6000;
  let context,meter;
  try{
    const video=node.srcObject?.getVideoTracks()[0];
    const peers=[...window.__vmsObservedPeers].filter(p=>p.getReceivers().some(r=>r.track===video));
    if(!video||peers.length!==1)throw Error('missing or ambiguous WHIP consumer peer');
    const [pc]=peers;
    const vt=pc.getTransceivers().find(t=>t.receiver.track===video);
    const sounds=pc.getTransceivers().filter(t=>t.receiver.track.kind==='audio'&&
      ['recvonly','sendrecv'].includes(t.currentDirection));
    if(!vt||sounds.length!==1)throw Error('missing or ambiguous audio receiver');
    const [at]=sounds;
    const oracle=window.__u7Signal;
    const counts=oracle.progress(report);
    context=new AudioContext({sampleRate:48000});
    if(context.state==='suspended'){
      let timer;
      try{await Promise.race([context.resume(),new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(Error('client audio suspended')),Math.min(1500,until-Date.now()));
      })]);}finally{clearTimeout(timer);}
    }
    meter=oracle.meter(context,at.receiver.track,report.signal);
    do {
      if(pc.connectionState!=='connected'||node.srcObject?.getVideoTracks()[0]!==video||node.muted!==report.muted)
        throw Error('changed Client connection, output or video');
      const stats=await pc.getStats();
      for(const [label,tx] of [['video',vt],['audio',at]]){
        const rows=[...stats.values()].filter(r=>r.type==='inbound-rtp'&&r.kind===label&&r.mid===tx.mid);
        if(rows.length>1)throw Error('ambiguous '+label+' SSRC');
        if(rows.length)counts.observe(label,pc,tx,rows[0],stats);
      }
      meter.sample();
      report.pending=counts.pending(false,true);
      if(!report.pending.length&&report.signal.windows.length===2){report.complete=true;break;}
      await new Promise(resolve=>setTimeout(resolve,100));
    }while(Date.now()<until);
    if(!report.complete)throw Error('Client incomplete '+(report.pending.join(',')||'440Hz audio'));
  }catch(error){report.error=error.message;}
  finally{
    try{meter?.close();}catch(e){report.disconnectError=e.message;}
    try{await context?.close();}catch(e){report.contextError=e.message;}
    report.returned=context?.state;
  }
  return report;
}

async function receivedAV(video,record){
  await video.page().evaluate(installSignalOracle);
  const report=await video.evaluate(clientSignal);
  record({phase:'client-signal',report});
  assert(report.complete&&!report.error,report.error||'missing Client signal');
  assert(report.signal.closed&&report.returned==='closed'&&!report.disconnectError&&!report.contextError,'Client analyser cleanup');
  return report;
}

async function viewVideo(page,base,admin,view,open,observe,record,flow,requireAV,progress=false) {
  const before=await resources(admin,base);
  assert.deepEqual(before,{aliases:0,peers:0});
  await open();
  await page.waitForURL(base+'/client/live#view='+view);
  const selected=page.locator('[data-source-view="'+view+'"][aria-selected="true"]');
  await selected.waitFor();
  const endpoint='/client/api/views/'+view+'/webrtc/session';
  const matches=r=>safeRoute(r.url())===endpoint && r.request().method()==='POST';
  const start=Date.now(), requests=new Map(), outcome={}, errors=[];
  const oldSessions=new Set(flow.sessions.keys());
  const deletions=new Map();
  // 소유 세션의 실제 DELETE 응답만 수집한다. 추가 삭제 요청을 만들지 않는다.
  const onDelete=response=>{
    const request=response.request(), url=new URL(request.url());
    const alias=url.pathname;
    if(request.method()!=='DELETE'||url.origin!==base||url.search||
       flow.sessions.get(alias)?.pathname!==endpoint||oldSessions.has(alias))return;
    if(deletions.has(alias))errors.push(Error('duplicate playback retirement'));
    deletions.set(alias,{alias:digest(alias),status:response.status(),elapsed:Date.now()-start});
  };
  page.context().on('response',onDelete);
  const requestStarted=request=>{
    if(request.method()==='POST'&&request.url()===base+endpoint)
      requests.set(request,{start:Date.now()-start,requestSha256:digest(request.postData()||'')});
  };
  const listener=response=>{
    const request=response.request(), info=requests.get(request);
    if(!info)return;
    info.elapsed=Date.now()-start;
    info.body=inspectPlaybackResponse(response,info).catch(error=>{info.bodyError=error.message;return null;});
  };
  const finished=r=>{const v=requests.get(r);if(v)v.finished=Date.now()-start;};
  const failed=r=>{const v=requests.get(r);if(v)v.failed=r.failure()?.errorText||'request failed';};
  const hooks={request:requestStarted,response:listener,requestfinished:finished,requestfailed:failed};
  for(const [k,v] of Object.entries(hooks))page.on(k,v);
  try {
    const [response]=await Promise.all([page.waitForResponse(matches),selected.press('Enter')]);
    const info=requests.get(response.request());
    const body=await info.body;
    assert(body,info.bodyError||'playback body unavailable');
    assert.equal(response.status(),200);
    assert.match(body.sessionId,/^[a-zA-Z0-9_-]+$/);
    const video=page.locator('[data-tile="0"] video');
    await video.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-tile="0"] video')?.getVideoPlaybackQuality().totalVideoFrames>1);
    const observed=await video.evaluate(v=>({width:v.videoWidth,height:v.videoHeight,
      frames:v.getVideoPlaybackQuality().totalVideoFrames,mediaTime:v.currentTime}));
    assert(observed.width>0 && observed.height>0 && observed.frames>1);
    const deadline=Date.now()+6000;
    if(progress){
      // 같은 재생 객체에서 화면 표시와 재생 시각이 함께 전진해야 한다.
      const next=await page.waitForFunction(({v,first})=>{
        const frames=v.getVideoPlaybackQuality().totalVideoFrames;
        const track=v.srcObject?.getVideoTracks()[0];
        if(v.isConnected && track?.readyState==='live' && !track.muted &&
           frames>first.frames && v.currentTime>first.mediaTime)return {frames,mediaTime:v.currentTime};
      },{v:await video.elementHandle(),first:observed},{timeout:Math.max(1,deadline-Date.now())});
      observed.next=await next.jsonValue();
      await next.dispose();
    }
    const pair=await selectedPair(video,deadline,view);
    const active=await resources(admin,base);
    assert(active.aliases===1 && active.peers>=1);
    const health=await observe();
    const av=requireAV?await receivedAV(video,record):null;
    Object.assign(outcome,{av,sessionStatus:response.status(),observed,pair,active,health});
  } catch(error){errors.push(error);outcome.waitExpired=error.name==='TimeoutError';}
  // 재생 단언의 만료는 확정된 실패다. 동일 POST의 지연 응답과 취소는 별도 반환 구간에서 관측한다.
  try{
    await eventually(()=>[...requests.values()].every(v=>v.finished!==undefined||v.failed),
      'original playback POST did not terminate');
    await Promise.all([...requests.values()].map(v=>v.body));
  }catch(error){errors.push(error);}
  try{
    await page.locator('.account-menu .account-shortcut').click();
    await page.waitForURL(base+'/ops/home');
  }catch(error){errors.push(error);}
  try{
    const aliases=new Set();
    for(const info of requests.values()){
      const body=await info.body;
      if(info.finished===undefined||!body||info.failed)errors.push(Error(info.failed||info.bodyError||'incomplete playback response'));
      if(body?.sessionId && /^[a-zA-Z0-9_-]+$/.test(body.sessionId))
        aliases.add(endpoint+'/'+body.sessionId);
    }
    for(const [alias,offer] of flow.sessions)
      if(offer.pathname===endpoint&&!oldSessions.has(alias))aliases.add(alias);
    outcome.created=aliases.size;
    for(const alias of aliases){
      try{
        const retired=await released(page.context(),base,alias);
        const reply=await eventually(()=>deletions.get(alias),'DELETE response missing');
        assert.equal(reply.status,200);
        outcome.returned={...retired,status:reply.status};
      }catch(error){errors.push(error);}
    }
    const successful=[...requests.values()].some(i=>i.status===200);
    if(requests.size!==1||aliases.size>1||(successful&&!aliases.size))
      errors.push(Error('playback request or created session count differs'));
    await eventually(async()=>!keyChanged(before,await resources(admin,base)),'consumer resources remain');
  }catch(error){errors.push(error);}
  finally {
    for(const [k,v] of Object.entries(hooks))page.off(k,v);
    page.context().off('response',onDelete);
    const exchanges=[...requests.values()].map(({body,...info})=>info);
    record({phase:'live-retirement',view,deletions:[...deletions.values()],posts:exchanges.map(r=>[r.status,r.elapsed]),exchanges,
      playback:!!outcome.observed,created:outcome.created,returned:outcome.returned,
      waitExpired:outcome.waitExpired,errors:errors.map(e=>e.message)});
  }
  if(errors.length)throw new AggregateError(errors,errors.map(e=>e.message).join(' / '));
  return outcome;
}

async function expectMissingVideo(request,base,view,admin,dir) {
  const before=await resources(admin,base);
  const endpoint='/client/api/views/'+view+'/webrtc/session';
  const response=await request.post(base+endpoint,{maxRedirects:0,timeout:12000,data:{overlayMode:'raw'}});
  const result={status:response.status(),sessionCount:before.aliases};
  try {
    const body=await inspectPlaybackResponse(response,result);
    if(body.sessionId){
      assert.match(body.sessionId,/^[a-zA-Z0-9_-]+$/);
      const url=base+endpoint+'/'+body.sessionId;
      result.deleted=(await request.delete(url,{maxRedirects:0})).status();
      result.absent=(await request.get(url+'/ice',{maxRedirects:0})).status();
      assert.equal(result.deleted,200);assert.equal(result.absent,404);
      throw Error('missing source unexpectedly opened a playback session');
    }
    assert(result.status>=400&&result.status<600&&result.errorSha256,'missing source rejection not evidenced');
    await eventually(async()=>!keyChanged(before,await resources(admin,base)),'failed session did not return');
    return result;
  }finally{
    journal(dir,{phase:'missing-source',view,result});await response.dispose();
  }
}

// 로컬 STUN이 되돌린 endpoint와 관련 인터페이스를 구분한다. 소유 host는
// 출처 대조에만 쓴다. 외부 주소나 다른 소켓의 매핑을 전송하지 않는다.
export function publisherProjection(raw,interfaces) {
  assert(Array.isArray(raw) && raw.length<=128);
  return raw.map(c=>{
    if(!['127.0.0.1','::1'].includes(c.address)||
       !Number.isInteger(c.port)||c.port<1||c.port>65535||!['udp','tcp'].includes(c.protocol)) return 'drop';
    if(!['host','srflx'].includes(c.type))return 'drop';
    if(!c.related||['127.0.0.1','::1','0.0.0.0','::'].includes(c.related))return 'keep';
    if(c.type!=='srflx'||c.address!=='127.0.0.1'||c.protocol!=='udp'||!interfaces.has(c.related))return 'drop';
    const sources=raw.filter(h=>h.type==='host'&&h.protocol===c.protocol&&
      h.port===c.port&&h.address===c.related&&!h.related);
    return sources.length===1?'mask':'drop';
  });
}

export async function bindPublisherProjection(page){
  await page.evaluate(installSignalOracle);
  const interfaces=new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map(i=>i.address.split('%')[0]));
  await page.exposeFunction('__projectPublisherIce',raw=>publisherProjection(raw,interfaces));
}

// UDP 송신 완료 자체는 수신 증거가 아니다. 같은 소켓의 실제 후보 이벤트와
// 수집된 SDP, 선택 쌍의 끝점까지 대조한다. 기간이 겹치는 거래는 포트로 구별한다.
export function publisherBindings(audit, trace, generation = {
  start: performance.timeOrigin, end: performance.timeOrigin + performance.now(),
}) {
  assert(trace?.length && !trace[0].overflow, 'missing or truncated STUN trace');
  const {start,end}=generation;
  assert(Number.isFinite(start)&&Number.isFinite(end)&&start>0&&end>=start,'invalid STUN generation');
  const ids=new Set();
  const owners=new Set();
  const roles=audit.receiver ? [audit,audit.receiver] : [audit];
  return roles.map(row=>{
    const ep=row.pair.local;
    assert(ep.protocol==='udp'&&ep.address==='127.0.0.1'&&!owners.has(ep.port),'unbound ICE socket');
    owners.add(ep.port);
    const match=c=>c.protocol===ep.protocol&&c.address===ep.address&&c.port===ep.port&&c.type==='srflx';
    assert(row.events.some(c=>match(c)&&c.mid===row.sections[0].mid&&c.index===0)&&
      row.raw.some(c=>match(c)&&c.index===0)&&row.offered.some(match),'candidate provenance differs');
    // 브라우저 수집 창과 공급자의 at은 Date.now()다. 소켓 처리 순서는
    // 같은 Node 프로세스에서 기록한 고해상도 수신·완료 시각만 대조한다.
    assert(Number.isSafeInteger(row.opened)&&Number.isSafeInteger(row.collected)&&
      row.opened>0&&row.opened<=row.collected,'invalid gathering window');
    const tx=trace.filter(t=>t.port===ep.port&&t.server===audit.port&&t.address===ep.address&&
      Number.isSafeInteger(t.at)&&t.at>=row.opened&&t.at<=row.collected);
    assert(tx.length,'STUN transaction missing or invalid');
    for(const t of tx) {
      assert(t.accepted===true&&typeof t.id==='string'&&/^[0-9a-f]{24}$/.test(t.id)&&t.id===t.responseId&&!ids.has(t.id)&&
        t.type===257&&t.bytes===32&&t.mappedPort===ep.port&&t.mappedIp===0x7f000001&&
        !t.error&&t.sent===32&&Number.isFinite(t.received)&&Number.isFinite(t.completed)&&
        t.received>=start&&t.completed>=t.received&&t.completed<=end,'STUN transaction missing or invalid');
      ids.add(t.id);
    }
    return {role:row.role,port:ep.port,ids:tx.map(t=>t.id)};
  });
}

// 실제 게시와 제품 없는 사전검사에서 같은 트랙·협상·후보 투영·통계 판독을 사용한다.
export async function publisherPeer({sourceId,port,server,probe=false}) {
    if(!Number.isInteger(port)||port<1||port>65535||server!=='stun:127.0.0.1:'+port)
      throw Error('invalid publisher ICE provider');
    const codecs={video:'video/h264',audio:'audio/opus'};
    const kinds=Object.keys(codecs);
    const tracks=[],senders=[],received=[];
    const config={iceServers:[{urls:server}],bundlePolicy:'max-bundle'};
    const audit=window.__publisherAudit={port,raw:[],offered:[],remote:[]};
    let peer,sink,monitor,osc,gain,audio,canvas,timer,route,closing;
    const oracle=window.__u7Signal;
    const counts=oracle.progress(audit.metrics={});
    let transmit,receive;
    const headers={};
    const candidateLine=sdp=>sdp.split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
    // BUNDLE의 첫 MID가 공유 전송을 소유한다. port=0은 종속 bundle-only 제안에만 허용한다.
    function description(sdp,direction) {
      const [session,...parts]=sdp.split(/^m=/m);
      const groups=[...session.matchAll(/^a=group:BUNDLE\s+([^\r\n]+)/gm)];
      const mids=groups[0]?.[1].trim().split(/\s+/);
      if(groups.length!==1||parts.length!==2||mids.length!==2||new Set(mids).size!==2)
        throw Error('invalid A/V BUNDLE');
      return parts.map((text,i)=>{
        const lines=text.trim().split(/\r?\n/);
        const [kind,portText,,...pts]=lines[0].split(/\s+/);
        const payloads=lines.filter(l=>l.startsWith('a=rtpmap:')).map(l=>l.slice(9).split(' '));
        const dir=lines.filter(l=>/^a=(sendrecv|inactive|sendonly|recvonly)$/.test(l));
        const mid=lines.filter(l=>l.startsWith('a=mid:'));
        if(kind!==kinds[i]||mid.length!==1||mid[0]!=='a=mid:'+mids[i]||
           dir.length!==1||dir[0]!=='a='+direction||
           !(Number(portText)>0|| (direction==='sendonly'&&i>0&&portText==='0'&&lines.includes('a=bundle-only')))||
           !payloads.some(([pt,c])=>pts.includes(pt)&&c?.toLowerCase()===(i?'opus/48000/2':'h264/90000')))
          throw Error('invalid negotiated section '+kinds[i]);
        return {kind,mid:mids[i],direction,codec:codecs[kind],candidates:candidateLine(text).length};
      });
    }
    window.__sourceEffectsPublisherClose=()=>closing??=(async()=>{
      const errors=[];
      const release=fn=>{try{fn();}catch(error){errors.push(error);}};
      clearInterval(timer);
      release(()=>receive?.close());
      release(()=>transmit?.close());
      release(()=>osc?.stop());
      release(()=>osc?.disconnect());
      release(()=>gain?.disconnect());
      for(const t of tracks) release(()=>t.stop());
      for(const t of received) release(()=>t.stop());
      release(()=>peer?.close());
      release(()=>sink?.close());
      release(()=>{if(monitor){monitor.pause();monitor.srcObject=null;monitor.remove();}});
      release(()=>canvas?.remove());
      try {if(audio && audio.state!=='closed')await audio.close();}catch(error){errors.push(error);}
      if(probe) audit.receivedTracks=received.map(t=>({kind:t.kind,state:t.readyState}));
      if(received.some(t=>t.readyState!=='ended'))errors.push(Error('receiver tracks remain'));
      audit.returned={tracks:tracks.map(t=>t.readyState),peer:peer?.signalingState,
        receiver:sink?.signalingState,audio:audio?.state};
      if(tracks.some(t=>t.readyState!=='ended')||peer&&peer.signalingState!=='closed'||
         sink&&sink.signalingState!=='closed'||audio&&audio.state!=='closed')errors.push(Error('local A/V resources remain'));
      if(route) {
        try {
          const result=await fetch(route,{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(5000)});
          audit.deleted=result.status;
          if(result.status!==200) throw Error('publisher session cleanup HTTP '+result.status);
        } catch(error){errors.push(error);}
        try {
          const gone=await fetch(route+'/ice',{headers,redirect:'error',signal:AbortSignal.timeout(1500)});
          audit.absent=gone.status;
          if(gone.status!==404) throw Error('publisher retirement unconfirmed');
        } catch(error){errors.push(error);}
      }
      if(errors.length)throw new AggregateError(errors,errors.map(e=>e.message).join(' / '));
      return audit;
    })();
    try {
      const preferences=kinds.map(kind=>{
        const selected=RTCRtpSender.getCapabilities(kind)?.codecs.filter(c=>c.mimeType.toLowerCase()===codecs[kind]);
        if(!selected?.length)throw Error('missing '+codecs[kind]+' sender');
        return selected;
      });
      canvas=document.createElement('canvas');
      canvas.width=320;canvas.height=180;
      document.body.append(canvas);
      const draw=canvas.getContext('2d');
      let frame=0;
      const paint=()=>{
        draw.fillStyle='#033b68';draw.fillRect(0,0,320,180);
        draw.fillStyle='#f7cb50';draw.fillRect(frame++ % 280,30,40,60);
      };
      paint();timer=setInterval(paint,100);
      const media=canvas.captureStream(10);
      tracks.push(...media.getVideoTracks());
      audio=new AudioContext({sampleRate:48000});
      const dest=audio.createMediaStreamDestination();
      tracks.push(...dest.stream.getAudioTracks());
      if(tracks.length!==2||tracks.some((t,i)=>t.kind!==kinds[i]||t.readyState!=='live'||!t.enabled))
        throw Error('missing live A/V track');
      media.addTrack(tracks[1]);
      osc=audio.createOscillator();gain=audio.createGain();gain.gain.value=0.14;
      osc.frequency.value=440;osc.connect(gain);gain.connect(dest);osc.start();
      if(audio.state==='suspended') {
        let timeout;
        try {await Promise.race([audio.resume(),new Promise((_,reject)=>{
          timeout=setTimeout(()=>reject(Error('audio resume timeout')),1500);
        })]);} finally { clearTimeout(timeout); }
      }
      if(audio.state!=='running')throw Error('inactive audio context');
      transmit=oracle.meter(audio,tracks[1],audit.transmit={});
      const now=()=>Date.now();
      const makePeer=(out,role)=>{
        Object.assign(out,{role,opened:now(),events:[],errors:[],states:[]});
        const pc=new RTCPeerConnection(config);
        const actual=pc.getConfiguration();
        const servers=actual.iceServers;
        const urls=servers.flatMap(s=>s.urls);
        if(servers.length!==1||urls.length!==1||urls[0]!==server){pc.close();throw Error('publisher ICE configuration drift');}
        if(actual.bundlePolicy!=='max-bundle'){pc.close();throw Error('publisher BUNDLE configuration drift');}
        out.urls=urls;
        out.config={urls,bundlePolicy:actual.bundlePolicy,policy:actual.iceTransportPolicy,pool:actual.iceCandidatePoolSize};
        const state=()=>out.states.push({at:now(),gather:pc.iceGatheringState,ice:pc.iceConnectionState,
          signaling:pc.signalingState,connection:pc.connectionState});
        state();
        for(const name of ['icegatheringstatechange','iceconnectionstatechange','signalingstatechange','connectionstatechange'])
          pc.addEventListener(name,state);
        pc.addEventListener('icecandidateerror',e=>out.errors.push({at:now(),url:e.url,
          address:e.address,port:e.port,code:e.errorCode,text:e.errorText}));
        pc.addEventListener('icecandidate',e=>{
          const c=e.candidate;
          out.events.push(c?.candidate ? {at:now(),mid:c.sdpMid,index:c.sdpMLineIndex,type:c.type,
            address:c.address,port:c.port,protocol:c.protocol,related:c.relatedAddress,basePort:c.relatedPort,url:c.url}
            : {at:now(),end:true,mid:c?.sdpMid});
        });
        return pc;
      };
      peer=makePeer(audit,'sender');
      for(const [i,t] of tracks.entries()){
        const tx=peer.addTransceiver(t,{direction:'sendonly',streams:[media]});
        tx.setCodecPreferences(preferences[i]);
        senders.push(tx);
      }
      async function gather(pc,desc){
        const out=pc===peer?audit:audit.receiver;
        out.settingLocal=now();
        await pc.setLocalDescription(desc);
        if(pc.iceGatheringState!=='complete')await new Promise((resolve,reject)=>{
          const done=()=>{
            if(pc.iceGatheringState!=='complete')return;
            clearTimeout(timeout);pc.removeEventListener('icegatheringstatechange',done);resolve();
          };
          const timeout=setTimeout(()=>reject(Error('publisher ICE gathering timeout')),6000);
          pc.addEventListener('icegatheringstatechange',done);
          done();
        });
      }
      const loop=address=>['127.0.0.1','::1'].includes(address);
      const parse=line=>{
        const parts=line.trim().split(/\s+/);
        const [foundation,component,protocol,,address,rawPort,typ,type]=parts;
        const candidatePort=Number(rawPort);
        if(!/^a=candidate:\S+$/.test(foundation)||!['1','2'].includes(component)||
          !/^(udp|tcp)$/i.test(protocol)||typ!=='typ'||!['srflx','host','prflx'].includes(type)||
          !Number.isInteger(candidatePort)||candidatePort<1||candidatePort>65535)
          throw Error('invalid publisher ICE candidate');
        if(parts.length%2 || /[\r\n]/.test(line) || !/^\d+$/.test(parts[3])) throw Error('invalid ICE fields');
        const keys=parts.slice(8).filter((_,i)=>!(i%2));
        if(new Set(keys).size!==keys.length||keys.some(k=>!['raddr','rport','generation','ufrag','network-id','network-cost','tcptype'].includes(k)) ||
          keys.includes('raddr')!==keys.includes('rport') ||
          keys.includes('rport')&&!/^\d+$/.test(parts[parts.indexOf('rport')+1]))
          throw Error('invalid ICE extensions');
        return {address,port:candidatePort,protocol:protocol.toLowerCase(),type,
          related:parts.includes('raddr')?parts[parts.indexOf('raddr')+1]:null};
      };
      const ownedCandidate=line=>{
        const c=parse(line);
        return loop(c.address)&&(!c.related||loop(c.related)||['0.0.0.0','::'].includes(c.related));
      };
      async function project(pc,out){
        const lines=pc.localDescription.sdp.split(/\r?\n/);
        out.gathering=pc.iceGatheringState;
        out.collected=now();
        const [, ...sections]=pc.localDescription.sdp.split(/^m=/m);
        out.sections=sections.map((part,index)=>({index,mid:part.match(/^a=mid:(\S+)/m)?.[1],
          candidates:candidateLine(part).length}));
        out.raw=sections.flatMap((part,index)=>candidateLine(part).map(line=>({
          ...parse(line),mid:out.sections[index].mid,index})));
        if(out.raw.length!==candidateLine(pc.localDescription.sdp).length)
          throw Error('unscoped ICE candidate');
        // 기본 주소도 비소유 인터페이스를 광고하지 않도록 ICE의 미지정 주소를 쓴다.
        const decisions=await window.__projectPublisherIce(out.raw);
        out.decisions=decisions;
        out.reasons=decisions.map((d,i)=>d==='mask'?'owned socket, redact related address':
          d==='keep'?'loopback':!loop(out.raw[i].address)?'non-loopback':'unsupported or unbound base');
        let ordinal=0;
        const offer=lines.flatMap(line=>{
          if(!line.startsWith('a=candidate:'))return [line];
          const decision=decisions[ordinal++];
          if(decision==='drop')return [];
          if(decision==='mask'){
            const parts=line.trim().split(/\s+/);
            const i=parts.indexOf('raddr'), j=parts.indexOf('rport');
            if(i<8||j<8||Number(parts[j+1])!==Number(parts[5]))throw Error('mismatched publisher base port');
            parts[i+1]='0.0.0.0';parts[j+1]='0';
            line=parts.join(' ');
          } else if(decision!=='keep') throw Error('invalid publisher projection');
          if(!ownedCandidate(line)) throw Error('unsafe publisher projection');
          return [line];
        })
          .map(line=>/^(?:c=|a=rtcp:|o=)/.test(line)?line.replace(/IN IP(4|6) \S+$/,(_,v)=>v==='4'?'IN IP4 0.0.0.0':'IN IP6 ::'):line)
          .join('\r\n');
        out.offered=candidateLine(offer).map(parse);
        if (!out.offered.length || out.gathering!=='complete') throw Error(out.role+' has no loopback candidate');
        return offer;
      }
      await gather(peer,await peer.createOffer());
      const offer=await project(peer,audit);
      audit.offer=description(offer,'sendonly');
      if(!audit.offer[0].candidates)throw Error('unbound BUNDLE transport');
      let answer;
      const deferred=[];
      if(probe){
        // 이 분기는 WHIP 신호를 만들지 않고 소유 피어 간의 실제 RTP만 확인한다.
        const receiver=audit.receiver={};
        sink=makePeer(receiver,'receiver');
        monitor=document.createElement('video');
        monitor.muted=true;monitor.autoplay=true;
        document.body.append(monitor);
        sink.ontrack=event=>{received.push(event.track);monitor.srcObject=event.streams[0];};
        // 수집이 끝나기 전에 원격 후보로 연결 검사가 시작되지 않게 한다.
        // 소유 피어에만 실제 후보를 원래 MID와 순서대로 나중에 전달한다.
        let index=-1;
        const pending=offer.split('\r\n').filter(line=>{
          if(line.startsWith('m='))index++;
          if(line==='a=end-of-candidates')return false;
          if(!line.startsWith('a=candidate:'))return true;
          if(index!==0 || !ownedCandidate(line))throw Error('unbound probe BUNDLE candidate');
          deferred.push({candidate:line.slice(2),sdpMLineIndex:index,sdpMid:audit.offer[index].mid});
          return false;
        }).join('\r\n');
        if(!deferred.length||candidateLine(pending).length||!/^a=ice-options:.*\btrickle\b/m.test(pending))
          throw Error('invalid deferred ICE offer');
        receiver.deferred=deferred.length;
        await sink.setRemoteDescription({type:'offer',sdp:pending});
        if(!sink.canTrickleIceCandidates)throw Error('receiver cannot accept trickle ICE');
        await gather(sink,await sink.createAnswer());
        answer=await project(sink,receiver);
        if(!receiver.offered.length||receiver.offered.some(c=>c.protocol!=='udp')||
          !receiver.sections[0].candidates||receiver.sections[1].candidates)
          throw Error('unbound receiver BUNDLE candidate');
      } else {
        const created=await fetch('/whip/publish?sourceId='+encodeURIComponent(sourceId),
          {method:'POST',headers:{'content-type':'application/sdp'},body:offer,redirect:'error',signal:AbortSignal.timeout(8000)});
        if(created.status!==201) throw Error('publisher signaling HTTP '+created.status);
        audit.created=created.status;
        const location=created.headers.get('location');
        if(!/^\/whip\/publish\/session\/[A-Za-z0-9_-]+$/.test(location)) throw Error('invalid WHIP location');
        const body=await created.json();
        if(body.sourceId!==sourceId || location!=='/whip/publish/session/'+body.sessionId) throw Error('publisher ownership differs');
        route=location;
        if(body.sessionToken) headers['X-Session-Capability']=body.sessionToken;
        audit.locationBound=true;
          answer=body.answer;
      }
      if(!candidateLine(answer).every(ownedCandidate))throw Error('non-loopback publisher answer');
      audit.answer=description(answer,'recvonly');
      audit.remote.push(...candidateLine(answer).map(parse));
      await peer.setRemoteDescription({type:'answer',sdp:answer});
      if(probe){
        audit.receiver.delivery=[];
        for(const item of deferred){
          await sink.addIceCandidate(item);
          audit.receiver.delivery.push({at:now(),mid:item.sdpMid,index:item.sdpMLineIndex,...parse('a='+item.candidate)});
        }
        await sink.addIceCandidate(null);
        audit.receiver.end=now();
      }
      if(senders.some((tx,i)=>tx.mid!==audit.offer[i].mid||tx.mid!==audit.answer[i].mid||tx.currentDirection!=='sendonly'))
        throw Error('sender MID or direction differs');
      const deadline=Date.now()+8000;
      const accepted=new Set();
      audit.pending=['ICE connection'];
      do {
        if(!probe){
          const ice=await fetch(route+'/ice',{headers,redirect:'error',signal:AbortSignal.timeout(1500)});
          if(!ice.ok) throw Error('publisher ICE HTTP '+ice.status);
          const payload=await ice.json();
          for(const candidate of payload.candidates) {
            if(!candidate.candidate) continue;
            if(!Number.isInteger(candidate.sdpMLineIndex)||!audit.answer[candidate.sdpMLineIndex])
              throw Error('unbound publisher candidate');
            if(!ownedCandidate('a='+candidate.candidate)) throw Error('non-loopback publisher candidate');
            const key=JSON.stringify(candidate);
            if(!accepted.has(key)){
              accepted.add(key);
              audit.remote.push(parse('a='+candidate.candidate));
              await peer.addIceCandidate(candidate);
            }
          }
          }
        audit.last={connection:peer.connectionState,ice:peer.iceConnectionState,audio:audio.state,
          tracks:tracks.map(t=>[t.kind,t.readyState,t.enabled])};
        if(peer.connectionState==='connected') {
          if(audio.state!=='running'||tracks.some(t=>t.readyState!=='live'||!t.enabled))
            throw Error('publisher media stopped');
          audit.pending=['outbound RTP or selected pair'];
          const stats=await peer.getStats();
          audit.last.outbound=[...stats.values()].filter(r=>r.type==='outbound-rtp').map(r=>({
            kind:r.kind,mid:r.mid,codec:stats.get(r.codecId)?.mimeType,packets:r.packetsSent,bytes:r.bytesSent,
            frames:r.framesEncoded,transport:r.transportId}));
          const [sent,sound]=kinds.map((kind,i)=>[...stats.values()].find(r=>r.type==='outbound-rtp'&&
            r.kind===kind&&r.mid===senders[i].mid&&r.packetsSent>0&&r.bytesSent>0));
          const pair=stats.get(stats.get(sent?.transportId)?.selectedCandidatePairId);
          if(pair)audit.last.endpoints=[pair.localCandidateId,pair.remoteCandidateId].map(id=>{
            const c=stats.get(id);return {address:c?.address,port:c?.port,type:c?.candidateType,protocol:c?.protocol};
          });
          if(pair?.state==='succeeded'&&sent?.framesEncoded>0&&sound){
            if(sent.transportId!==sound.transportId||
              [sent,sound].some(r=>stats.get(r.codecId)?.mimeType?.toLowerCase()!==codecs[r.kind]))
              throw Error('unexpected A/V transport or codec');
            const endpoint=(id,allowed)=>{
              const c=stats.get(id);
              if(!c||!loop(c.address)||!allowed.some(e=>e.address===c.address&&e.port===c.port&&e.protocol===c.protocol))
                throw Error('unconfirmed publisher selected candidate');
              return {address:c.address,port:c.port,protocol:c.protocol,type:c.candidateType};
            };
            audit.pair={local:endpoint(pair.localCandidateId,audit.offered),remote:endpoint(pair.remoteCandidateId,audit.remote)};
            if(senders.some((tx,i)=>tx.sender.track!==tracks[i]))throw Error('publisher track replaced');
            counts.observe('sendVideo',peer,senders[0],sent,stats);
            counts.observe('sendAudio',peer,senders[1],sound,stats);
            transmit.sample();
            audit.pending=['receiver connection or inbound RTP'];
            if(probe){
              const rx=await sink.getStats();
              const inbound=[...rx.values()].filter(r=>r.type==='inbound-rtp');
              const [v,a]=kinds.map(kind=>inbound.find(r=>r.kind===kind));
              const selected=rx.get(rx.get(v?.transportId)?.selectedCandidatePairId);
              const endpointAt=id=>{
                const c=rx.get(id);
                return {address:c?.address,port:c?.port,protocol:c?.protocol,type:c?.candidateType};
              };
              const receiver=audit.receiver;
              receiver.last={state:selected?.state,connection:sink.connectionState,
                local:endpointAt(selected?.localCandidateId),remote:endpointAt(selected?.remoteCandidateId),
                inbound:inbound.map(r=>({kind:r.kind,mid:r.mid,codec:rx.get(r.codecId)?.mimeType,
                  packets:r.packetsReceived,bytes:r.bytesReceived}))};
              if(selected?.state==='succeeded'&&v?.packetsReceived>0&&a?.packetsReceived>0){
                const same=(x,y)=>x.address===y.address&&x.port===y.port&&x.protocol===y.protocol;
                const {local,remote}=receiver.last;
                if(!same(local,audit.pair.remote)||!same(remote,audit.pair.local))
                  throw Error('unconfirmed reciprocal receiver pair');
                if(v.transportId!==a.transportId||[v,a].some((r,i)=>r.mid!==audit.answer[i].mid||
                  rx.get(r.codecId)?.mimeType?.toLowerCase()!==codecs[r.kind]))
                  throw Error('unexpected inbound A/V transport or codec');
                if(received.length!==2||kinds.some(kind=>!received.some(t=>t.kind===kind&&t.readyState==='live')))
                  throw Error('missing live receiver track');
                receiver.pair={local,remote};
                for(const item of [v,a]){
                  const tx=sink.getTransceivers().find(t=>t.mid===item.mid);
                  if(!received.includes(tx?.receiver.track))throw Error('unowned received track');
                  counts.observe('receive-'+item.kind,sink,tx,item,rx);
                }
                receive??=oracle.meter(audio,received.find(t=>t.kind==='audio'),audit.receive={});
                audit.muted=monitor.muted;
                receive.sample();
              } else {
                await new Promise(resolve=>setTimeout(resolve,100));
                continue;
              }
            }
            audit.last.sample={...audit.metrics.progress,clock:audio.currentTime};
            audit.first??={...audit.metrics.first,clock:audio.currentTime};
            audit.pending=counts.pending(true,probe);
            if(audio.currentTime<=audit.first.clock)audit.pending.push('audio clock');
            if(audit.transmit.windows.length<2)audit.pending.push('transmitted 440Hz');
            if(probe&&audit.receive.windows.length<2)audit.pending.push('received 440Hz');
            if(!audit.pending.length){
              audit.first={...audit.metrics.first,clock:audit.first.clock};
              audit.progress=audit.last.sample;
              audit.tracks=tracks.map((t,i)=>({kind:t.kind,state:t.readyState,mid:senders[i].mid,codec:codecs[t.kind]}));
              if(probe)return await window.__sourceEffectsPublisherClose();
              return audit;
            }
          }
        }
        await new Promise(resolve=>setTimeout(resolve,100));
      } while(Date.now()<deadline);
      throw Error('publisher incomplete: '+audit.pending.join(', '));
    } catch(error) {
      audit.firstFailure=error.message;
      try {await window.__sourceEffectsPublisherClose();}
      catch(cleanup){audit.cleanupFailure=cleanup.message;}
      throw error;
    }
}

// 두 종류가 서로 다른 게시자에서 관측되면 준비로 인정하지 않는다.
export function readyPublisher(status,id) {
  const rows=status.webrtcHttp.publishSources.filter(row=>row.sourceId===id);
  return rows.length===1 && rows[0].active && rows[0].hasDescriptor &&
    rows[0].hasVideo && rows[0].hasAudio && rows[0];
}

async function startPublisher(page,base,id,admin,port,dir,stunTrace) {
  const response=await page.goto(base+'/ops/home');
  assert.equal(response.status(),200);
  const config=await page.evaluate(async()=> (await fetch('/webrtc/config',{redirect:'error'})).json());
  assertLocalIceConfig(config,port);
  const server=config.peerConnectionConfig.iceServers[0].urls;
  await bindPublisherProjection(page);
  try {
    const audit=await page.evaluate(publisherPeer,{sourceId:id,port,server});
    try {audit.bindings=publisherBindings(audit,stunTrace);}
    catch(error){
      await page.evaluate(()=>window.__sourceEffectsPublisherClose()).catch(e=>journal(dir,{phase:'publisher-cleanup-failed',cleanup:e.message}));
      throw error;
    }
    journal(dir,{phase:'publisher-connected',audit});
  } catch(error) {
    journal(dir,{phase:'publisher-failed',audit:await page.evaluate(()=>window.__publisherAudit).catch(()=>null)});
    throw error;
  }
  const close=async()=>{
    const audit=await page.evaluate(()=>window.__sourceEffectsPublisherClose());
    journal(dir,{phase:'publisher-returned',audit});
    return audit;
  };
  try {
    const state=await eventually(async()=>{
      const status=(await admin('GET','/ops/api/runtime/status')).body;
      return readyPublisher(status,id);
    },'owned publisher did not provide A/V',10000);
    journal(dir,{phase:'publisher-ready',state});
    return {state,close};
  } catch (error) {
    try {await close();}
    catch(cleanup){journal(dir,{phase:'publisher-cleanup-failed',first:error.message,cleanup:cleanup.message});}
    throw error;
  }
}

async function sourceDetailBoundary(page,base,get,a,b) {
  const selector='[data-view-channel="'+a.id+'"]';
  await page.goto(base+ops);
  await page.locator(selector).click();
  await page.waitForURL(base+ops+'#channel='+a.id);
  const form=page.locator('#channel-form');
  assert.equal(await form.locator('[name=channelId]').inputValue(),a.id);
  assert.equal(await form.locator('[name=zone]').inputValue(),'Owned rtsp checked');
  assert.equal(digest(await form.locator('[name=rtspUrl]').inputValue()),a.locatorSha256);
  assert.equal(await form.locator('[name=recordingEnabled]').isChecked(),false);
  await page.reload();
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  assert.equal(await form.locator('[name=channelId]').inputValue(),a.id);

  let start, release, done, delayed, failure;
  const started=new Promise(resolve=>{start=resolve;});
  const unblocked=new Promise(resolve=>{release=resolve;});
  const delivered=new Promise(resolve=>{done=resolve;});
  await page.route(base+'/lab/files',async route=>{
    const req=route.request();
    start();await unblocked;
    try {
      await route.fulfill({status:200,json:{files:['late-owned-a.mp4']}});
      delayed='released';
    }catch(error){
      if(/aborted|cancel/i.test(req.failure()?.errorText||''))delayed='aborted';
      else failure=error;
    }
    finally {done();}
  },{times:1});
  // A를 편집하며 시작된 오래된 요청이 B의 상태에 적용되는지 본다.
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  try {
    await Promise.race([started,new Promise((_,reject)=>setTimeout(()=>reject(Error('A file observation missing')),3500))]);
    await page.locator('[data-view-channel="'+b.id+'"]').click();
    await page.waitForURL(base+ops+'#channel='+b.id);
    await page.waitForFunction(id=>document.querySelector('#channel-form [name=channelId]')?.value===id,b.id);
    assert.equal(await form.locator('[name=channelId]').inputValue(),b.id);
    const file=form.locator('[name=displayName]');
    const prior=await file.inputValue();
    release();await delivered;
    if(failure)throw failure;
    assert(delayed);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    assert.equal(await form.locator('[name=channelId]').inputValue(),b.id);
    assert.equal(await file.inputValue(),prior);
    assert.equal(await form.locator('[name=file] option[value="late-owned-a.mp4"]').count(),0);
  } finally {release();}
  const after=await readPair(get,a.id);
  assert.equal(digest(JSON.stringify(after.source)),a.sourceDigest);
  return {id:a.id,hashReentry:true,selected:b.id,delayed,lateFileApplied:false,sourceDigest:a.sourceDigest};
}

const allowed='882202',refused='882203';

// 130회와 같은 YOLO·person 정책을 사용한다. 등록 충돌을 피하되 실제 선택은 명시한 vaRule로 검증한다.
export function sourceRuleFixture(file,catalog) {
  const profile='882200',rule='882201';
  const ids=new Set([...catalog.profiles,...catalog.rules,...catalog.vaRules].map(r=>String(r.id??r.profileId)));
  for(const id of [profile,rule,allowed,refused]) assert(!ids.has(id),'occupied fixture id '+id);
  const priorities=new Set(catalog.vaRules.filter(r=>r.enabled!==false &&
    r.source?.kind?.trim()==='file' && r.source.file?.trim()===file).map(r=>Number(r.priority??0)));
  let priority=1;
  const event={type:'presence',minConfidence:0.2,minDurationMs:0,region:{type:'polygon',
    points:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]}};
  return [
    ['profiles','profile',{id:profile,displayName:'Owned source effects profile',enabled:true,detector:'yolo',
      fps:6,maxQueue:1,confidence:0.25,nms:0.45,inputWidth:640,inputHeight:640,trackingClasses:['person']}],
    ['rules','rule',{id:rule,displayName:'Owned event template',enabled:true,analysis:{classes:['person']},ruleKind:'basic',event}],
    ...[allowed,refused].map(id=>{
      while(priorities.has(priority)) priority++;
      return ['va-rules','vaRule',{id,displayName:'Owned source rule '+id,enabled:true,priority:priority++,
        source:{kind:'file',file},analysis:{profileId:profile,classes:['person'],trackingPolicy:{tracker:'lite',reid:'off'}},
        templateStart:{ruleId:rule},binding:{urlMode:'vaRule='+id,sourceLocked:true,sourceOverrideAllowed:false},event}];
    })
  ];
}

export async function registerSourceRules(admin,ownedRules,file) {
  const catalog=(await admin('GET','/ops/api/rules/catalog')).body;
  for(const [kind,key,input] of sourceRuleFixture(file,catalog)) {
    const collection='/lab/analysis/'+kind,route=collection+'/'+input.id;
    const expected=key==='vaRule'?{match:{sourceKind:'*',route:'*',vaRule:input.id},...input}:input;
    await admin('GET',route,404);
    // 생성 전용 POST의 201부터 소유한다. 본문 판독이 실패해도 정리 전 저장 내용을 다시 대조한다.
    const {body}=await admin('POST',collection,201,input,status=>{
      if(status===201)ownedRules.push({route,key,expected});
    });
    objectFields(body,{ok:true,status:'created',[key]:expected});
    objectFields((await admin('GET',route)).body,{[key]:expected});
  }
}

export async function retireSourceRules(admin,ownedRules,cleanup) {
  for(const {route,key,expected} of [...ownedRules].reverse()) {
    try {
      objectFields((await admin('GET',route)).body,{[key]:expected});
      objectFields((await admin('DELETE',route)).body,{ok:true,deleted:expected.id});
      await admin('GET',route,404);
    } catch(error) {cleanup.push({route,message:error.message});}
  }
}

const sessionCounters=['clientSessionAliases','httpEgressSessions','activeAnalysisTaps','resourceActiveSessions','activeSessions'];
const streamCounters=['registryActiveStreams','resourceActiveStreams'];
function ruleCounts(state) {
  const counts={};
  for(const key of [...sessionCounters,...streamCounters])counts[key]=state.sourceLifecycle[key];
  const sessions=state.webrtcHttp.metadataDataChannel.sessions;
  const taps=state.analysisMatching.activeTaps;
  assert(Array.isArray(sessions)&&Array.isArray(taps),'missing rule references');
  counts.metadata=sessions.length;
  counts.references=taps.reduce((n,t)=>{
    assert(Number.isSafeInteger(t.refCount)&&t.refCount>=0,'invalid Tap reference');
    return n+t.refCount;
  },0);
  assert(Object.values(counts).every(v=>Number.isSafeInteger(v)&&v>=0),'invalid rule lifecycle counters');
  return counts;
}

export function ruleIdle(state) {
  return Object.values(ruleCounts(state)).every(v=>v===0);
}

// 같은 DELETE 시작점에서 두 기한을 판독한다. 파일 유휴 유예는 마지막 구독·lease 이후의
// 제품 정책이다. 외부 카운터로 내부 해제 시각을 추정하거나 유예를 다시 더하지 않는다.
function subscribers(state) {
  const {sharedStreamSubscriberAddedCount:added,sharedStreamSubscriberRemovedCount:removed}=state.debugCounters;
  assert(Number.isSafeInteger(added)&&Number.isSafeInteger(removed)&&added>=removed&&removed>=0,'invalid subscriber evidence');
  return {added,removed};
}

// 실패 뒤 독립 입력을 여는 안전 조건에도 같은 구독 반환 근거를 적용한다.
export function ruleResourcesReturned(state) {
  const totals=subscribers(state);
  return ruleIdle(state)&&totals.added===totals.removed;
}

export function ruleRetirement(owner,startMs,baseline) {
  assert(typeof owner==='string'&&owner&&Number.isFinite(startMs)&&startMs>=0);
  let last=startMs,previous,logicalMs,streamsMs;
  let previousTotals=subscribers(baseline);
  assert.equal(previousTotals.added,previousTotals.removed,'subscriptions before rule session');
  const seen=new Set();
  return ({generation,requestId,unit,atMs,state})=>{
    assert(generation===owner&&unit==='ms'&&Number.isFinite(atMs)&&atMs>last,'foreign or stale retirement sample');
    assert(typeof requestId==='string'&&requestId&&!seen.has(requestId),'missing or repeated status request');
    const counts=ruleCounts(state);
    const totals=subscribers(state);
    assert(totals.added>=previousTotals.added&&totals.removed>=previousTotals.removed,'stale subscription totals');
    counts.subscriptions=totals.added-totals.removed;
    previousTotals=totals;
    const elapsedMs=atMs-startMs;
    for(const [key,value] of Object.entries(counts)) {
      assert(!previous||value<=previous[key],'rule resource reappeared: '+key);
    }
    if(logicalMs===undefined) {
      assert(elapsedMs<=9000,'rule sessions, aliases or taps exceeded 9s');
      if([...sessionCounters,'metadata','references'].every(k=>counts[k]===0))logicalMs=elapsedMs;
    }
    if(streamsMs===undefined) {
      assert(elapsedMs<=12000,'rule streams exceeded 12s');
      if(streamCounters.every(k=>counts[k]===0)&&counts.subscriptions===0)streamsMs=elapsedMs;
    }
    seen.add(requestId);
    previous=counts;
    last=atMs;
    const complete=logicalMs!==undefined&&streamsMs!==undefined;
    return {generation,requestId,elapsedMs,counts,logicalMs,streamsMs,complete};
  };
}

// 별칭 부재 조회까지 같은 시간 예산에 포함한다. 실패 뒤의 안전 정리는 합격 판정을 갱신하지 않는다.
async function waitForRuleReturn(admin,dir,owner,startMs,baseline) {
  const read=ruleRetirement(owner,startMs,baseline);
  for(;;) {
    const {body,requestId,generation}=await admin('GET','/ops/api/runtime/status');
    const atMs=performance.now();
    const result=read({generation,requestId,atMs,unit:'ms',state:body});
    journal(dir,{phase:'rule-return-sample',startMs,atMs,...result});
    if(result.complete)return result;
    const remaining=(result.logicalMs===undefined?9000:12000)-result.elapsedMs;
    assert(remaining>0,'rule resource deadline expired');
    await new Promise(resolve=>setTimeout(resolve,Math.min(100,remaining)));
  }
}

export function selectedSourceTap(state,file) {
  const sessions=state.webrtcHttp.metadataDataChannel.sessions;
  const active=state.analysisMatching.activeTaps.filter(t=>t.refCount>0);
  objectFields(state.sourceLifecycle,{httpEgressSessions:1,clientSessionAliases:1,activeAnalysisTaps:1});
  assert(sessions.length===1 && sessions[0].enabled===true && sessions[0].sessionId);
  assert.equal(active.length,1);
  const [tap]=active;
  assert(tap.tapId && tap.profileKey && tap.clientId===sessions[0].sessionId+'-ingress-analysis');
  objectFields(tap,{sourceKind:'file',route:'webrtc',selectedRuleId:allowed,profileSelectionSource:'query'});
  objectFields(tap.trackingPolicy,{ruleId:allowed,source:'rule',specified:true,tracker:'lite',effectiveTracker:'lite',reid:'off'});
  assert(tap.streamKey.startsWith('file::') &&
    path.resolve(tap.streamKey.slice(6))===fs.realpathSync(mediaPath(file)),'wrong analysis file');
  return tap;
}

// 양쪽에서 읽은 동일 Tap의 실제 분석 시각으로 Client 요약을 감싼다. POST 직전에는 결과가 없어야 한다.
export function sourceRuleSample(id,tap,left,summary,right) {
  objectFields(summary.view,{viewId:id,sourceId:id,sourceKind:'file'});
  const m=summary.metadata;
  assert.equal(m.schema,'media-server.client.metadata-summary.v1');
  for(const item of [left,right]) {
    assert.equal(item.tapId,tap.tapId);
    if(!item.hasResult) return null;
    const r=item.result;
    assert(r.sourceKey===tap.streamKey && r.profileKey===tap.profileKey && r.context.clientId===tap.clientId);
    objectFields(r.context,{sourceKind:tap.sourceKind,route:tap.route});
  }
  if(m.provided!==true || m.status!=='fresh')return null;
  const time=r=>r.metricsReport?.timestampMs??Math.trunc(r.pts/1e6);
  const from=time(left.result),to=time(right.result);
  assert([from,m.timestampMs,to].every(Number.isSafeInteger) && Number.isFinite(m.ageMs) && m.ageMs>=0);
  assert(from<=m.timestampMs && m.timestampMs<=to,'summary outside owned tap interval');
  return {from,to,time:m.timestampMs,age:m.ageMs};
}

// 실제 편집기는 연결된 채널을 저장할 때 녹화 정책의 revision도 올린다.
export function verifyRuleEdit(before,after,zone) {
  const {revision}=before.recording;
  assert(Number.isSafeInteger(revision));
  assert.deepEqual(after,{...before,zone,recording:{...before.recording,revision:revision+1}});
}

export function verifyRuleConflict(edited,competing,after) {
  assert.notEqual(edited.view.maxTiles,competing.maxTiles);
  assert.deepEqual(edited.view.allowedRuleIds,[allowed]);
  assert.deepEqual(after,{source:edited.source,view:{...edited.view,maxTiles:competing.maxTiles}});
}

// 전체 채널 세션에서만 기존 연결로 RULE-099를 확인한다. 별도 재생을 시작하지 않는다.
export async function observeRuleRemoval({admin,operator,id,saved,file,alias,remember}) {
  const status=async()=> (await admin('GET','/ops/api/runtime/status')).body;
  const snapshot=state=>{
    const tap=selectedSourceTap(state,file);
    return {tap:tap.tapId,session:digest(tap.clientId),counts:ruleCounts(state),subscriptions:subscribers(state)};
  };
  const before=snapshot(await status());
  const removed={...saved.view,allowedRuleIds:[]};
  const change=await admin('PUT',viewRoute+'/'+id,200,removed);
  assert.deepEqual(await readPair(admin,id),{source:saved.source,view:removed});
  const endpoint='/client/api/views/'+id+'/webrtc/session';
  const ice=endpoint+'/'+alias+'/ice';
  const post=await operator('POST',ice,200,{candidate:'candidate:1 1 UDP 1 127.0.0.1 9 typ host',sdpMLineIndex:0});
  assert.equal(post.body.ok,true);
  const get=await operator('GET',ice);
  assert(Array.isArray(get.body.candidates));
  const denied=await operator('POST',endpoint,400,{overlayMode:'va-rule',ruleId:allowed},remember);
  assert.equal(denied.body.error,'allowed vaRule is required for va-rule mode');
  assert(!denied.body.sessionId&&!denied.body.clientSessionId);
  const after=snapshot(await status());
  assert.deepEqual(after,before,'existing session changed after denial');
  const request=row=>({id:row.requestId,sha256:row.sha256,status:row.status});
  return {view:id,rule:allowed,aliasSha256:digest(alias),before,after,
    removed:request(change),icePost:request(post),iceGet:request(get),denied:request(denied)};
}

// 검증용 소스·뷰의 활성 여부만 바꾸고 매번 원상 복구한다. 거부와 실제 허용 요청에서
// 계정, 규칙, 대상, payload를 공유한다. 예상 밖에 생성된 별칭도 호출자의 반환 경로로 넘긴다.
export async function observeRuleAvailability({admin,operator,id,saved,generation,remember}) {
  const prefix='/client/api/views/'+id;
  const request={overlayMode:'va-rule',ruleId:allowed};
  const submit=expected=>operator('POST',prefix+'/webrtc/session',expected,request,remember);
  const ref=r=>{
    assert.equal(r.generation,generation);
    return {id:r.requestId,status:r.status,sha256:r.sha256};
  };
  const idle=async()=>{
    const state=(await admin('GET','/ops/api/runtime/status')).body;
    assert(ruleResourcesReturned(state),'inactive rule request left resources');
    return {counts:ruleCounts(state),subscriptions:subscribers(state)};
  };
  objectFields(saved.source,{sourceId:id,enabled:true});
  objectFields(saved.view,{sourceId:id,viewId:id,enabled:true,allowedRuleIds:[allowed]});
  assert(saved.view.allowedOverlayModes.includes(request.overlayMode));
  const refused=[];
  for(const [kind,route,reason] of [
    ['source',sourceRoute,'PublishedView source is not available'],['view',viewRoute,'PublishedView not found']]) {
    assert.deepEqual(await readPair(admin,id),saved);
    const disabled={...saved,[kind]:{...saved[kind],enabled:false}};
    const failures=[];
    try {
      await admin('PUT',route+'/'+id,200,disabled[kind]);
      assert.deepEqual(await readPair(admin,id),disabled);
      const before=await idle();
      const list=await operator('GET','/client/api/views');
      assert(Array.isArray(list.body.views)&&!list.body.views.some(view=>view.viewId===id));
      const detail=await operator('GET',prefix,404);
      const denied=await submit(404);
      for(const row of [detail,denied]) {
        assert.equal(row.status,404);
        assert.equal(row.body.error,reason);
        assert(!row.body.sessionId&&!row.body.clientSessionId);
      }
      const after=await idle();
      assert.deepEqual(after,before);
      refused.push({kind,reason,list:ref(list),detail:ref(detail),denied:ref(denied),before,after});
    } catch(error){failures.push(error);}
    try {
      const current=await readPair(admin,id);
      if(keyChanged(current,saved)){
        assert.deepEqual(current,disabled,'unexpected change before rule availability restore');
        await admin('PUT',route+'/'+id,200,saved[kind]);
      }
      assert.deepEqual(await readPair(admin,id),saved);
    } catch(error){failures.push(error);}
    throwFailures(failures);
  }
  const accepted=await submit(200);
  assert.equal(accepted.status,200);
  return {body:accepted.body,availability:{id,request,refused,accepted:ref(accepted)}};
}

async function verifyAllowedRules(page,base,operator,admin,ownedRules,id,file,dir,fullSession) {
  await registerSourceRules(admin,ownedRules,file);
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  const form=page.locator('#channel-form');
  const save=page.locator('#channel-save-selected');
  const original=await readPair(admin,id);
  objectFields(original.source,{sourceId:id,kind:'file',file,enabled:true,canonicalSourceKey:'file:'+file});
  objectFields(original.view,{sourceId:id,viewId:id,allowedRuleIds:[],defaultRuleId:'',showMetadataSummary:true});
  await form.locator('[name=allowedRuleIds]').fill(allowed);
  await save.click();await waitProgress(page,'confirmed');
  const saved=await readPair(admin,id);
  objectFields(saved.view,{sourceId:id,viewId:id,allowedRuleIds:[allowed],defaultRuleId:original.view.defaultRuleId});
  verifyRuleEdit(original.source,saved.source,original.source.zone);
  const prefix='/client/api/views/'+saved.view.viewId;
  const listed=(await operator('GET','/client/api/views')).body.views.find(v=>v.viewId===saved.view.viewId);
  const detail=(await operator('GET',prefix)).body.view;
  for(const view of [listed,detail]) objectFields(view,{viewId:saved.view.viewId,sourceId:id,allowedRuleIds:[allowed]});
  const endpoint=prefix+'/webrtc/session';
  const status=async()=> (await admin('GET','/ops/api/runtime/status')).body;
  const summary=async()=> (await operator('GET',prefix+'/metadata')).body;
  const {body:baseline,generation}=await eventually(async()=>{
    const sample=await admin('GET','/ops/api/runtime/status');
    return ruleIdle(sample.body)&&sample;
  },'prior media resources remain');
  const beforeSubscriptions=subscribers(baseline);
  assert.equal(beforeSubscriptions.added,beforeSubscriptions.removed,'prior subscriptions remain');
  const before=await summary();
  objectFields(before.view,{viewId:id,sourceId:id,sourceKind:'file'});
  objectFields(before.metadata,{provided:false,status:'unavailable',timestampMs:null});
  const sessions=new Set(),faults=[];
  const remember=(_,body)=>{
    if(typeof body?.sessionId==='string' && /^[a-zA-Z0-9_-]+$/.test(body.sessionId)) sessions.add(body.sessionId);
  };
  let applied,blocked,retirement,removal,availability,restore=false;
  try {
    blocked=await operator('POST',endpoint,400,{overlayMode:'va-rule',ruleId:refused},remember);
    journal(dir,{phase:'rule-refusal',status:blocked.status,sha256:blocked.sha256});
    assert.equal(blocked.body.error,'allowed vaRule is required for va-rule mode');
    const rejected=await status();
    assert(!sessions.size && ruleIdle(rejected));
    assert.deepEqual(subscribers(rejected),beforeSubscriptions,'refused request changed subscriptions');
    const priorIds=baseline.analysisMatching.activeTaps.map(t=>t.tapId);
    assert.deepEqual(rejected.analysisMatching.activeTaps.map(t=>t.tapId),priorIds);
    assert.equal((await summary()).metadata.provided,false);
    const success=fullSession
      ? await observeRuleAvailability({admin,operator,id,saved,generation:blocked.generation,remember})
      : await operator('POST',endpoint,200,{overlayMode:'va-rule',ruleId:allowed},remember);
    const {body}=success;
    availability=success.availability;
    if(availability)journal(dir,{phase:'rule-availability',...availability});
    assert(sessions.has(body.sessionId)&&body.clientSessionId===body.sessionId&&body.offer);
    assert(Array.isArray((await operator('GET',endpoint+'/'+body.sessionId+'/ice')).body.candidates));
    const samples=[];
    let initial;
    applied=await eventually(async()=>{
      const tap=selectedSourceTap(await status(),file);
      assert(!priorIds.includes(tap.tapId));
      initial??=tap;
      assert(tap.tapId===initial.tapId && tap.clientId===initial.clientId && tap.profileKey===initial.profileKey);
      const result=async()=> (await admin('GET','/lab/analysis/taps/'+encodeURIComponent(tap.tapId)+'/metadata')).body;
      const left=await result(),client=await summary(),right=await result();
      const sample=sourceRuleSample(id,tap,left,client,right);
      if(!sample || samples.length && sample.time<=samples.at(-1).time)return false;
      samples.push(sample);
      journal(dir,{phase:'allowed-metadata',source:id,view:saved.view.viewId,tap:tap.tapId,rule:allowed,
        ...sample,refCount:tap.refCount,clientSha256:digest(tap.clientId),aliasSha256:digest(body.sessionId)});
      return samples.length===2 && {ruleId:tap.trackingPolicy.ruleId,tap:tap.tapId,metadata:client.metadata,samples};
    },'allowed rule did not produce live metadata',10000);
    if(fullSession) {
      restore=true;
      removal=await observeRuleRemoval({admin,operator,id,saved,file,alias:body.sessionId,remember});
      assert.equal(sessions.size,1);
      journal(dir,{phase:'existing-rule-removed',...removal});
    }
  } catch(error){journal(dir,{phase:'allowed-rule-failure',error:error.message});faults.push(error);}
  finally {
    const startMs=performance.now();
    journal(dir,{phase:'rule-return-start',generation,startMs,unit:'ms',aliases:[...sessions].map(digest)});
    for(const sessionId of sessions) {
      const alias=endpoint+'/'+sessionId;
      try {
        const deleted=await operator('DELETE',alias);
        assert.equal(deleted.body.ok,true);
        if(removal?.aliasSha256===digest(sessionId))
          removal.deleted={id:deleted.requestId,status:deleted.status,sha256:deleted.sha256};
      }
      catch(error){faults.push(error);}
      try {
        const gone=await operator('GET',alias+'/ice',404);
        assert.equal(gone.body.error,'unknown client WebRTC session');
        if(removal?.aliasSha256===digest(sessionId))
          removal.absent={id:gone.requestId,status:gone.status,sha256:gone.sha256};
        journal(dir,{phase:'rule-alias-absent',absent:gone.status,aliasSha256:digest(sessionId)});
      } catch(error){faults.push(error);}
    }
    try {retirement=await waitForRuleReturn(admin,dir,generation,startMs,baseline);}
    catch(error){faults.push(error);}
    if(restore) {
      try {
        // 세션 종료 때까지 제거 상태를 유지한다. 경합으로 바뀐 값을 덮어쓰지 않는다.
        const pair=await readPair(admin,id);
        if(keyChanged(pair.view,saved.view)) {
          assert.deepEqual(pair,{source:saved.source,view:{...saved.view,allowedRuleIds:[]}});
          await admin('PUT',viewRoute+'/'+id,200,saved.view);
        }
        assert.deepEqual(await readPair(admin,id),saved);
        if(removal) {
          assert(removal.deleted&&removal.absent);
          removal.restored=true;
          journal(dir,{phase:'existing-rule-return',...removal});
        }
      } catch(error){faults.push(error);}
    }
    journal(dir,{phase:'rule-retirement',created:sessions.size,failures:faults.map(e=>e.message)});
  }
  if(faults.length)throw new AggregateError(faults,faults.map(e=>e.message).join(' / '));
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  await form.locator('[name=zone]').fill('Owned unrelated zone');
  await save.click();await waitProgress(page,'confirmed');
  const edited=await readPair(admin,id);
  verifyRuleEdit(saved.source,edited.source,'Owned unrelated zone');
  assert.deepEqual(edited.view,saved.view);
  assert.equal(edited.view.defaultRuleId,original.view.defaultRuleId);
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-form [name=displayName]:enabled').waitFor();
  await form.locator('[name=allowedRuleIds]').fill(refused);
  const competing={...edited.view,maxTiles:3};
  await admin('PUT',viewRoute+'/'+edited.view.viewId,200,competing);
  verifyRuleConflict(edited,competing,await readPair(admin,id));
  await save.click();await waitProgress(page,'conflict');
  const after=await readPair(admin,id);
  verifyRuleConflict(edited,competing,after);
  assert(ruleResourcesReturned(await status()),'rule resources reappeared after retirement');
  return {normal:{allowed:[allowed],applied,listed:true,detail:true,retirement},error:{refused,status:blocked.status,conflict:true},
    boundary:{retained:edited.view,competingPolicyRetained:after.view.maxTiles,...(removal?{ruleRemoval:removal,availability}:{})}};
}

// 6개 후속 조작의 진입 전까지 이번 생성 응답으로 증명한 자원만 반환한다.
export async function checkRuleChannel(page,base,operator,admin,dir,fullSession=false,ruleInput='882220',file='sample_h264_video_only.mp4') {
  assert.match(ruleInput,/^[1-9]\d*$/);
  const item={},ownedRules=[],cleanup=[];
  let observation,first;
  try {
    const ruleInputs=[
      ['video/'+file,digest(fs.readFileSync(mediaPath(file)))],
      ['models/yolo11n.onnx',digest(fs.readFileSync(rootFile('models/yolo11n.onnx')))],
      ['models/coco.names',digest(fs.readFileSync(rootFile('models/coco.names')))]];
    journal(dir,{phase:'rule-inputs',inputs:Object.fromEntries(ruleInputs)});
    assert.deepEqual(await readPair(admin,ruleInput),{source:undefined,view:undefined});

    await admin('POST',sourceRoute,201,{sourceId:ruleInput,displayName:'Owned rule source',kind:'file',file,enabled:true},
      status=>{if(status===201){item.id=ruleInput;}});
    await admin('POST',viewRoute,201,viewBody(ruleInput),status=>{if(status===201)item.viewId=ruleInput;});
    observation=await verifyAllowedRules(page,base,operator,admin,ownedRules,ruleInput,file,dir,fullSession);
  } catch(error) {
    first=error;
    journal(dir,{phase:'rule-first-failure',error:error.message});
  }
  for(const [kind,key,collection] of [['view',item.viewId,viewRoute],['source',item.id,sourceRoute]]) {
    if(!key)continue;
    try {
      const pair=await readPair(admin,item.id,item.viewId);
      if(kind==='view')objectFields(pair.view,{viewId:key,sourceId:item.id});
      else objectFields(pair.source,{sourceId:key,kind:'file',file});
      const {body}=await admin('DELETE',collection+'/'+key);
      objectFields(body,{ok:true,status:'disabled'});
      assert.equal((await readPair(admin,item.id,item.viewId))[kind]?.enabled,false);
    } catch(error){cleanup.push({kind,message:error.message});}
  }
  await retireSourceRules(admin,ownedRules,cleanup);
  journal(dir,{phase:'rule-cleanup',item,documents:ownedRules.map(r=>r.route),cleanup});
  const errors=[first,...cleanup.map(row=>new Error(row.message))].filter(Boolean);
  if(cleanup.length) {
    const unsafe=new AggregateError(errors,errors.map(e=>e.message).join(' / '));
    unsafe.unsafe=true;
    throw unsafe;
  }
  throwFailures(errors);
  return observation;
}

export function throwFailures(errors) {
  if(errors.length===1)throw errors[0];
  if(errors.length)throw new AggregateError(errors,errors.map(e=>e.message).join(' / '));
}

async function checkMedia(page,runtime,browser,contexts,admin,operator,isolateContext,owned,dir,localIcePort,stunTrace) {
  assert(Number.isInteger(localIcePort) && localIcePort>0,'missing owned ICE fixture');
  const base=runtime.httpBase;
  const flow=await observeLocalMedia(page.context(),runtime,localIcePort,contexts[1].blocked);
  let input;
  const failures=[];
  const observations=new Map();
  const save=(id,observation)=>{observations.set(id,observation);journal(dir,{id,...observation});};
  const rtsp='rtsp://127.0.0.1:'+runtime.rtspPort+'/dhseo?file='+mediaFile+'&owner=source-effects';
  const watchFor=view=>page.locator('[data-channel-watch][href="/client/live#view='+view+'"]');
  const confirmView=async (id,view)=>{
    await page.goto(base+ops+'#channel='+id);
    const watch=watchFor(view);
    await watch.waitFor();
    return watch;
  };
  const status=()=>admin('GET','/ops/api/runtime/status').then(r=>r.body);
  async function play(id,view=id,type) {
    const link=await confirmView(id,view);
    assert.equal(await link.getAttribute('href'),'/client/live#view='+view);
    const observed=await viewVideo(page,base,contexts[0].context.request,view,()=>link.click(),async()=>{
      if (!type) return null;
      return eventually(async()=>{
        const {body}=await admin('GET','/ops/api/source-health');
        const found=body.sourceHealth.find(row=>row.sourceId===id);
        return found?.status==='live' && {sourceId:found.sourceId,status:found.status,reason:found.reason};
      },'source did not become live '+type,5000);
    },row=>journal(dir,row),flow,type==='WHIP');
    return observed;
  }
  try {
    let a,b,collision;
    const attempt=async(id,work,available=true)=>{
      if(!available){
        journal(dir,{phase:'blocked',id});
        failures.push(Error(id+' missing owned input'));return;
      }
      try{await work();}
      catch(error){
        failures.push(error);
        journal(dir,{phase:'operation-failure',id,error:error.message});
        // 소유권이나 격리가 불명확하면 다음 조작을 시작하지 않는다.
        if(page.isClosed()||contexts.some(c=>c.blocked.length)||error.unsafe)throw error;
        await eventually(async()=>{
          const row=await status();
          return ruleResourcesReturned(row)&&row.webrtcHttp.publishSessions===0;
        },'channel safety gate: resources remain',12000);
      }
    };
    // 이 작업은 다른 여섯 조작의 생성물에 의존하지 않는다. 동일 후보의 한 묶음만 영수증을 발행할 수 있다.
    await attempt('SRC-022',async()=>{
      save('SRC-022',await checkRuleChannel(page,base,operator,admin,dir,true));
    });
    // 등록 계약 자체의 실패는 뒤의 독립 입력을 막지 않는다. 미반환·격리 위반은 위에서 중단한다.
    input=await openOwnedInput(page.context().request,base);
    await attempt('SRC-002',async()=>{
      a=await createInput(page,base,admin,owned,'rtsp',rtsp,async({id,save,requests})=>{
        // 저장 전 조회와 다른 채널의 요청은 원래 격리 경로로 전달한다.
        let interrupted = 0;
        const interruptView = route => {
          const request = route.request();
          if (request.method() !== 'POST' || request.postDataJSON()?.viewId !== id || interrupted) {
            return route.fallback();
          }
          interrupted++;
          return route.abort('failed');
        };
        const beforeSave = requests.length;
        await page.route(base+viewRoute,interruptView);
        try {
          await save.click();
          await waitProgress(page,'partial');
          assert.equal(interrupted,1);
          assert.deepEqual(mutations(requests.slice(beforeSave)).map(r=>r.method+' '+r.route),
            ['POST '+sourceRoute,'POST '+viewRoute]);
        } finally {
          await page.unroute(base+viewRoute,interruptView);
        }
        const partial=await readPair(admin,id);
        assert.equal(partial.source.rtspUrl,rtsp);
        assert.equal(partial.view,undefined);
        const mark=mutations(requests).length;
        await save.click();
        await waitProgress(page,'confirmed');
        const writes=mutations(requests).slice(mark).filter(r=>[sourceRoute,viewRoute].includes(r.route));
        assert.deepEqual(writes.map(r=>r.method+' '+r.route),['POST '+viewRoute]);
        journal(dir,{id:'SRC-002',phase:'partial-return',source:digest(JSON.stringify(partial.source)),writes});
      });
      a.locatorSha256=digest(rtsp);
      const first=await readPair(admin,a.id);
      await page.goto(base+ops);
      const {form:dupe,id:unused}=await openNew(page,'rtsp');
      await dupe.locator('[name=displayName]').fill('Owned duplicate');
      await dupe.locator('[name=rtspUrl]').fill(rtsp);
      await page.locator('#channel-save-selected').click();
      await waitProgress(page,'conflict');
      assert.deepEqual(await readPair(admin,unused),{source:undefined,view:undefined});
      assert.deepEqual(await readPair(admin,a.id),first);
      const documentId=await page.evaluate(()=>performance.timeOrigin);
      await confirmView(a.id,a.id);
      await page.goto(base+ops+'#channel='+unused);
      await watchFor(a.id).waitFor({state:'detached'});
      await page.getByText('채널을 열 수 없습니다.',{exact:true}).waitFor();
      await page.goBack();
      await watchFor(a.id).waitFor();
      await page.goForward();
      await page.getByText('채널을 열 수 없습니다.',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>performance.timeOrigin),documentId);
      const rtspVideo=await play(a.id,a.id,'RTSP');
      assert.equal(digest(JSON.stringify((await readPair(admin,a.id)).source)),a.sourceDigest);
      save('SRC-002',{normal:{input:a,video:rtspVideo},error:{blankNoWrites:true,duplicate:'conflict',priorPreserved:true},
        boundary:{missingViewRecovered:true,statePersisted:true}});

    });
    await attempt('SRC-003',async()=>{
      b=await createInput(page,base,admin,owned,'http',input.http);
      const httpVideo=await play(b.id,b.id,'HTTP');
      input.setFileAvailable(false);
      // 이전 스트림의 유휴 반환을 본 뒤 같은 URI가 새 요청에서 준비될 수 없는지 확인한다.
      await eventually(async()=>{const v=(await status()).sourceLifecycle;return v.registryActiveStreams===0;},
        'HTTP input did not return',12000);
      const unavailable=await expectMissingVideo(page.context().request,base,b.id,contexts[0].context.request,dir);
      assert(input.requests.some(r=>r.route==='file' && r.status===503));
      assert.equal(digest(JSON.stringify((await readPair(admin,b.id)).source)),b.sourceDigest);
      save('SRC-003',{normal:{input:b,video:httpVideo},error:{blankNoWrites:true,unavailable,savedAfterFailure:true},
        boundary:{mediaSha256:input.fileSha256,successfulSamples:input.requests.filter(r=>r.route==='file' && r.status<300).length}});

    });
    await attempt('SRC-004',async()=>{
      const whepStart=fs.statSync(runtime.serverLogPath).size;
      const c=await createInput(page,base,admin,owned,'whep',input.whep);
      const whepVideo=await play(c.id,c.id,'WHEP');
      await eventually(input.returned,'WHEP DELETE or owner absence unconfirmed',12000);
      const exchange=input.requests.filter(r=>r.route==='whep');
      journal(dir,{phase:'whep-retirement',requests:exchange});
      const {sdp}=exchange.find(row=>row.method==='POST');
      assert(sdp.videoOffer && sdp.videoAnswer,'missing WHEP SDP evidence');
      const log=fs.readFileSync(runtime.serverLogPath).subarray(whepStart).toString('utf8');
      assert(/\[whep-source\] sample ready kind=video/.test(log));
      const failures=await createInput(page,base,admin,owned,'whep',input.failedWhep);
      const noSamples=await expectMissingVideo(page.context().request,base,failures.id,contexts[0].context.request,dir);
      assert(input.requests.some(r=>r.route==='no-samples' && r.status===503));
      const username='source-effects-'+randomUUID(),password=resolveAcceptanceRoleSecrets().viewer;
      const viewerContext=await browser.newContext({serviceWorkers:'block'});
      let blocked=[],created=false;
      try {
        blocked=await isolateContext(viewerContext,base);
        await admin('POST','/ops/api/users',201,{username,password,displayName:'Owned WHEP scope',
          enabled:true,mustChangePassword:false,role:'viewer',viewId:c.id});
        created=true;
        const login=await viewerContext.request.post(base+'/login',{form:{username,password},maxRedirects:0});
        assert.equal(login.headers().location,'/client/live');
        const viewer=api(viewerContext.request,base,dir,'viewer');
        const list=await viewer('GET','/client/api/views');
        assert.deepEqual(list.body.views.map(row=>row.viewId),[c.id]);
        assertDiagnosticRedaction(list.body,[input.whep]);
        const detail=await viewer('GET','/client/api/views/'+c.id);
        assertDiagnosticRedaction(detail.body,[input.whep]);
        const vp=await viewerContext.newPage();
        await vp.goto(base+'/client/live#view='+c.id);
        await vp.locator('[data-source-view="'+c.id+'"][aria-selected="true"]').waitFor();
        assertDiagnosticRedaction(await vp.locator('body').innerText(),[input.whep]);
        save('SRC-004',{normal:{input:c,video:whepVideo,sampleReady:true,exchange},error:{blankNoWrites:true,noSamples},
          boundary:{viewerScope:[c.id],listSha256:list.sha256,detailSha256:detail.sha256,viewerLocatorAbsent:true}});
      } finally {
        try {if (created) await admin('POST','/ops/api/users/'+username+'/disable');}
        finally {await viewerContext.close();assert.deepEqual(blocked,[]);}
      }
      await eventually(async()=>{const l=(await status()).sourceLifecycle;return l.httpEgressSessions===0;},
        'local WHEP sender did not retire',12000);

    });
    await attempt('SRC-005',async()=>{
      const publishPage=await page.context().newPage();
      const label='owned-publish-'+randomUUID();
      let publisher;
      try {
        publisher=await startPublisher(publishPage,base,label,admin,localIcePort,dir,stunTrace);
        const d=await createInput(page,base,admin,owned,'webrtc',label);
        assert.notEqual(d.id,label);
        const published=await play(d.id,d.id,'WHIP');
        const state=publisher.state;
        const {pair,first,progress,created,deleted,absent,returned,tracks}=await publisher.close();publisher=null;
        const publishers=await eventually(async()=>{
          const row=await status();
          return row.webrtcHttp.publishSessions===0 && !row.webrtcHttp.publishSources.some(s=>s.sourceId===label&&s.active) &&
            {sessions:row.webrtcHttp.publishSessions,activeSources:row.sourceLifecycle.activePublishSources};
        },'published input survived publisher shutdown');
        const notPublished=await createInput(page,base,admin,owned,'webrtc',label+'-absent');
        const denied=await expectMissingVideo(page.context().request,base,notPublished.id,contexts[0].context.request,dir);
        save('SRC-005',{normal:{input:d,published},error:{blankNoWrites:true,denied},
          boundary:{channel:d.id,publishSourceId:label,return:publishers,pair,first,progress,created,deleted,absent,state,returned,tracks}});
      } catch(error) {
        journal(dir,{phase:'publisher-scenario-failed',first:error.message});
        if(publisher){
          try {await publisher.close();}
          catch(cleanup){journal(dir,{phase:'publisher-cleanup-failed',cleanup:cleanup.message});}
        }
        throw error;
      } finally {await publishPage.close();}

      // 동명 뷰가 다른 입력을 가리킬 때 그 뷰를 표시하거나 변경할 수 없다.
    });
    const unlinked='882211', linked='882212', other='882213', unrelated='882214';
    await attempt('SRC-021',async()=>{
      const maps=[{id:unlinked,viewId:undefined},{id:linked,viewId:other},{id:unrelated}];
      for (const pair of maps) {
        const existing=await readPair(admin,pair.id,pair.viewId);
        assert.deepEqual(existing,{source:undefined,view:undefined});
        owned.push(pair);
        const url=rtsp+'&branch='+pair.id;
        await admin('POST',sourceRoute,201,{sourceId:pair.id,displayName:'Owned '+pair.id,kind:'rtsp',rtspUrl:url,enabled:true});
      }
      const colliding=viewBody(unrelated,unlinked,{maxTiles:2,showDashboard:false});
      await admin('POST',viewRoute,201,colliding);
      owned.push({viewId:unlinked});
      await page.goto(base+ops+'#channel='+unlinked);
      await page.locator('#channel-form [name=displayName]:enabled').waitFor();
      assert.equal(await page.locator('[data-channel-watch]').count(),0);
      const before=await readPair(admin,unlinked,unlinked);
      await page.locator('#channel-form [name=displayName]:enabled').waitFor();
      await page.locator('#channel-form [name=displayName]').fill('Collision attempt');
      await page.locator('#channel-save-selected').click();
      await waitProgress(page,'conflict');
      assert.deepEqual(await readPair(admin,unlinked,unlinked),before);
      collision=true;
      await admin('POST',viewRoute,201,viewBody(linked,other));
      // 직전 충돌을 판독한 문서에는 독립적으로 만든 별도 view가 아직 없다.
      await page.goto(base+ops);
      await page.locator('[data-view-channel="'+linked+'"]').waitFor();
      await page.goto(base+ops+'#channel='+linked);
      await page.locator('#channel-form [name=displayName]:enabled').waitFor();
      await page.locator('#channel-form [name=zone]').fill('Separate view source');
      await page.locator('#channel-save-selected').click();
      await waitProgress(page,'confirmed');
      const mapping=(await operator('GET','/client/api/views/'+other)).body.view;
      objectFields(mapping,{viewId:other,sourceId:linked});
      const mapped=await play(linked,other);
      assert.deepEqual((await readPair(admin,unlinked,unlinked)).view,before.view);
      save('SRC-021',{normal:{sourceId:linked,viewId:other,video:mapped},error:{unlinkedWatchCount:0,conflict:true},
        boundary:{mapping,otherViewUnchanged:true}});
    });
    await attempt('SRC-007',async()=>{
      const detail=await sourceDetailBoundary(page,base,admin,a,b);
      save('SRC-007',{normal:{sourceId:a.id,detail},error:{unlinked:unlinked,linkedViewAbsent:true},
        boundary:{hashReentry:detail.hashReentry,lateFileApplied:false,selection:detail.selected}});
    },Boolean(a&&b&&collision));
  } catch(error) {
    if(!failures.includes(error))failures.push(error);
  }
  try {
    await eventually(async()=>{const l=(await status()).sourceLifecycle;return l.registryActiveStreams===0 && l.httpEgressSessions===0;},
      'owned source workers did not return',12000);
  } catch(error){failures.push(error);}
  if(input) {
    try {await input.close();}
    catch(error){failures.push(error);}
    journal(dir,{phase:'owned-input',requests:input.requests,fileSha256:input.fileSha256});
  }
  if(failures.length)journal(dir,{phase:'media-first-failure',name:failures[0].name,message:failures[0].message,
    following:failures.slice(1).map(e=>e.message)});
  throwFailures(failures);
  return observations;
}

// 같은 장시간 감독기의 실제 입력·공개 뷰를 UI에서 만들고 수정한 후 이 회차 소유자만 비활성화한다.
export async function checkDurationInput(browser,{runtime},feature,isolate,localIcePort,dir){
  const kinds={'SRC-002':'rtsp','SRC-003':'http','SRC-004':'whep','SRC-005':'webrtc'};
  const kind=kinds[feature.id],base=runtime.httpBase,upstream=runtime.durationPrimary;
  assert(kind && runtime.durationIteration && /^http:\/\/127\.0\.0\.1:\d+$/.test(upstream.http));
  const owner=await roleContext(browser,runtime,'operator',isolate);
  let admin,publisher,input,proof,logOffset;
  const owned=[],failures=[];
  try{
    admin=await roleContext(browser,runtime,'admin',isolate);
    const get=api(admin.context.request,base,dir,'admin');
    const page=await owner.context.newPage();
    const flow=await observeLocalMedia(owner.context,runtime,localIcePort,owner.blocked);
    let locator;
    const label='duration-'+runtime.runId;
    if(kind==='whep')logOffset=fs.statSync(runtime.serverLogPath).size;
    if(kind==='rtsp')locator='rtsp://127.0.0.1:'+upstream.rtsp+'/dhseo?file='+mediaFile+'&owner='+label;
    if(kind==='http'){input=await openOwnedInput(owner.context.request,base,true);locator=input.http;}
    if(kind==='whep')locator=upstream.http+'/whep?file=sample_h264_video_only.mp4&owner='+label;
    if(kind==='webrtc'){
      const publisherPage=await owner.context.newPage();
      runtime.durationStunTrace.length=0;
      publisher=await startPublisher(publisherPage,base,label,get,localIcePort,dir,runtime.durationStunTrace);
      locator=label;
    }
    const registered=await createInput(page,base,get,owned,kind,locator);
    const id=registered.id;
    const {source,view}=await readPair(get,id);
    const saved={sourceId:source.sourceId,viewId:view.viewId,viewSource:view.sourceId,kind:source.kind,
      enabled:source.enabled && view.enabled,locatorSha256:digest(source[registered.field])};
    const link=page.locator('[data-channel-watch][href="/client/live#view='+id+'"]');
    await page.goto(base+ops+'#channel='+id);
    const trace=[];
    const video=await viewVideo(page,base,admin.context.request,id,()=>link.click(),async()=>{
      return eventually(async()=>{
        const {body}=await get('GET','/ops/api/source-health');
        const item=body.sourceHealth.find(x=>x.sourceId===id);
        return item?.status==='live' && {sourceId:id,status:item.status};
      },'owned source never became live',5000);
    },r=>{journal(dir,r);if(r.phase==='live-retirement')trace.push(r);},flow,kind==='webrtc',true);
    assert.equal(trace.length,1);
    proof={kind,registered,saved,locatorSha256:digest(locator),primaryHttp:upstream.http,primaryRtsp:upstream.rtsp,
      video,retirement:trace[0].deletions};
    if(publisher){
      const {sourceId,active,hasDescriptor,hasVideo,hasAudio}=publisher.state;
      const state=await publisher.close();publisher=null;
      proof.publisher={sourceId,active,hasDescriptor,hasVideo,hasAudio,created:state.created,deleted:state.deleted,
        absent:state.absent,first:state.first,progress:state.progress,tracks:state.tracks,returned:state.returned};
      await eventually(async()=>!(await get('GET','/ops/api/runtime/status')).body.webrtcHttp.publishSources.some(
        item=>item.sourceId===label && item.active),'publisher remained active');
    }
    if(input)proof.file={sha256:input.fileSha256,requests:input.requests};
    if(kind==='whep'){
      const log=fs.readFileSync(runtime.serverLogPath).subarray(logOffset).toString('utf8');
      const records=Array.from(log.matchAll(/\[whep-source\] negotiated pad=(\w+) payload=(\d+) clock=(\d+) media=(\w+) encoding=(\w+)/g));
      assert.equal(records.length,1);
      const [[line,pad,pt,rate,media,encoding]]=records;
      const ready='[whep-source] sample ready kind=video codec=h264';
      assert(log.indexOf(ready)>log.indexOf(line) && !log.includes('inferred-caps=1'));
      proof.rtp={pad,payload:Number(pt),clock:Number(rate),media,encoding,sourceSha256:digest(line),
        sample:'video/h264',view:id,alias:video.pair.aliasSha256};
      journal(dir,{phase:'negotiated',...proof.rtp});
    }
    await releasedSubscriptions(admin.context.request,base);
  }catch(error){failures.push(error);}
  finally{
    const safely=async fn=>{try{await fn();}catch(error){failures.push(error);}};
    if(publisher)await safely(()=>publisher.close());
    if(input)await safely(()=>input.close());
    if(admin){
      const get=api(admin.context.request,base,dir,'admin');
      for(const item of owned.reverse())await safely(async()=>{
        for(const [route,key] of [[viewRoute,'view'],[sourceRoute,'source']]){
          const current=(await readPair(get,item.id))[key];
          if(!current)continue;
          assert.equal(current.sourceId,item.id);
          if(current.enabled)await get('DELETE',route+'/'+item.id);
          assert.equal((await readPair(get,item.id))[key].enabled,false);
        }
        if(proof)proof.disabled=Object.fromEntries(Object.entries(await readPair(get,item.id)).map(([k,v])=>[k,v.enabled===false]));
      });
      await safely(()=>admin.context.close());await safely(()=>assert.deepEqual(admin.blocked,[]));
    }
    await safely(()=>owner.context.close());await safely(()=>assert.deepEqual(owner.blocked,[]));
  }
  if(failures.length)throw new AggregateError(failures,failures.map(e=>e.message).join(' / '));
  return row(feature,{normal:proof,error:{emptyLocatorWrites:0},boundary:{disabled:proof.disabled}});
}

export async function checkSourceEffects(browser,{runtime},features,isolateContext,dir,{localIcePort,stunTrace,incidentInput,selection}={}) {
  const mode=validateSourceEffects(features,selection);
  const base=runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  fs.writeFileSync(path.join(dir,'source-effects.jsonl'),'',{flag:'wx',mode:0o600});
  const contexts=[],owned=[],faults=[],cleanup=[];
  let observer,observations,firstFailure;
  try {
    for(const name of (mode==='--source-incident'?['admin','operator','viewer']:['admin','operator'])) {
      const entry=await roleContext(browser,runtime,name,isolateContext);
      contexts.push(entry);
      entry.context.on('page',p=>{
        p.setDefaultTimeout(6500);
        p.on('pageerror',e=>faults.push(e.name));
      });
    }
    observer=api(contexts[0].context.request,base,dir,'admin');
    const request=api(contexts[1].context.request,base,dir,'operator');
    const page=await contexts[1].context.newPage();
    if (mode==='--source-read') observations=await checkDiagnostics(page,runtime,observer,owned,dir);
    if (mode==='--source-incident') observations=await observeIncidents(page,runtime,observer,
      contexts[2].context,incidentInput,owned,dir);
    if (mode==='--source-rule-only') {
      const observed=await checkRuleChannel(page,base,request,observer,dir);
      journal(dir,{id:'SRC-022',...observed});
      observations=new Map([['SRC-022',observed]]);
    }
    if (mode==='--source-media') observations=await checkMedia(page,runtime,browser,contexts,
      observer,request,isolateContext,owned,dir,localIcePort,stunTrace);
    assert.deepEqual([...observations.keys()].sort(),features.map(f=>f.id).sort());
  } catch(error) {
    firstFailure=error;
    journal(dir,{phase:'first-failure',mode,name:error.name,message:error.message});
    if(mode==='--source-media') {
      const reached=new Set(fs.readFileSync(path.join(dir,'source-effects.jsonl'),'utf8').trim().split('\n')
        .map(line=>JSON.parse(line)).map(row=>row.id));
      journal(dir,{phase:'not-run',ids:features.map(f=>f.id).filter(id=>!reached.has(id))});
    }
  } finally {
    for(const {id,viewId} of owned.reverse()) {
      try {
        if (viewId) {
          const pair=await readPair(observer,id,viewId);
          if (pair.view?.enabled) await observer('DELETE',viewRoute+'/'+viewId);
          assert(!(await readPair(observer,id,viewId)).view?.enabled);
        }
        if (id) {
          const pair=await readPair(observer,id);
          if (pair.source?.enabled) await observer('DELETE',sourceRoute+'/'+id);
          assert(!(await readPair(observer,id)).source?.enabled);
        }
      } catch(error) {cleanup.push({id,viewId,message:error.message});}
    }
    if(observer) {
      try {
        await eventually(async()=>{
          const final=(await observer('GET','/ops/api/runtime/status')).body;
          if(mode==='--source-rule-only'||mode==='--source-media')return ruleResourcesReturned(final);
          const l=final.sourceLifecycle;
          return l.registryActiveStreams===0 && l.httpEgressSessions===0;
        },'source worker did not return',12000);
        await releasedSubscriptions(contexts[0].context.request,base);
      } catch(error) {cleanup.push({mode,message:error.message});}
    }
    for(const entry of contexts.reverse()) {
      try {await entry.context.close();assert.deepEqual(entry.blocked,[]);}
      catch(error) {cleanup.push({context:entry.role,message:error.message});}
    }
    journal(dir,{phase:'cleanup',mode,owned,cleanup,faults});
  }
  if(firstFailure&&(cleanup.length||faults.length))throw new AggregateError([firstFailure,
    Error(JSON.stringify({cleanup,faults}))],firstFailure.message+' / source cleanup or page failure');
  if(firstFailure) throw firstFailure;
  assert.deepEqual(cleanup,[]);
  assert.deepEqual(faults,[]);
  return features.map(feature=>row(feature,observations.get(feature.id)));
}
