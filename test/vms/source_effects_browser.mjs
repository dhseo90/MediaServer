// 파일 용도: 실제 채널 UI의 진단, 소유 입력과 사건 상태 전이를 독립적으로 판독한다.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';
import {eventually, observeLocalMedia, released, releasedSubscriptions, resources, roleContext, selectedPair} from './live_browser.mjs';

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

export function validateSourceEffects(features) {
  const ids = features.map(f => f.id);
  const entry = Object.entries(sourceEffectGroups).find(([,group]) => !keyChanged(group,ids));
  assert(entry,'unknown source evidence group or order');
  const [mode] = entry;
  const inputs = mode === '--source-read' ? ['test/fixtures/onvif_probe_result_stub.json'] :
    mode === '--source-media' ? ['video/sample_h264.mp4','video/sample_h264_video_only.mp4','models/yolo11n.onnx'] : ['video/sample_h264.mp4'];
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

function api(request,base) {
  return async (method,route,expected=200,data) => {
    assert(route.startsWith('/') && !route.startsWith('//'));
    const response = await request.fetch(base+route,{method,maxRedirects:0,data,timeout:8000});
    try {
      assert.equal(response.status(),expected,method+' '+safeRoute(route));
      const text = await response.text();
      return {status:response.status(),body:text && JSON.parse(text),sha256:digest(text)};
    } finally { await response.dispose(); }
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
  await page.locator('[data-toggle-channel="'+id+'"]').click();
  await waitProgress(page,'confirmed');
  const toggled = await readPair(get,id);
  assert.equal(toggled.source.enabled,!saved.source.enabled);
  assert.equal(toggled.view.enabled,!saved.view.enabled);
  const pairWrites = mutations(writes).filter(x=>x.route.startsWith(sourceRoute)||x.route.startsWith(viewRoute)||x.route===paired);
  assert.deepEqual(pairWrites.map(x=>x.method+' '+x.route),['PUT '+paired,'PUT '+paired]);

  await page.locator('[data-view-channel="'+id+'"]').click();
  await page.locator('#channel-edit-selected').click();
  await form.locator('[name=displayName]').fill('Owned rollback fixture');
  await page.route(base+paired, route=>route.fulfill({status:500,json:{ok:false,transactionStatus:'rollback-failed',
    consistencyStatus:'manual-recovery-required'}}),{times:1});
  await save.click();
  await waitProgress(page,'recovery');
  const observedWrites = mutations(writes).filter(x=>x.route===paired).length;
  assert(await save.isHidden());
  await page.locator('[data-view-channel="'+id+'"]').click();
  await page.locator('#channel-edit-selected').click();
  await waitProgress(page,'recovery');
  assert.equal(mutations(writes).filter(x=>x.route===paired).length,observedWrites);
  assert.deepEqual(await readPair(get,id),toggled);

  // 실제 역할 API의 권한 변경이 현재 브라우저 초안의 쓰기를 중단하는지 확인한다.
  const deniedPage = await page.context().newPage();
  try {
    const deniedWrites = trackRequests(deniedPage,base);
    await deniedPage.goto(base+ops+'#channel='+id);
    await deniedPage.locator('#channel-edit-selected').click();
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

async function checkDiagnostics(page,runtime,get,owned,dir) {
  const base=runtime.httpBase, requests = trackRequests(page,base);
  const contracts = Object.entries(readContracts);
  const matching = item => response=>safeRoute(response.url())===item.endpoint && response.request().method()==='GET';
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
  const responses = contracts.map(([,contract])=>page.waitForResponse(matching(contract)));
  await page.reload();
  const observations = new Map();
  for (const [index,[id,contract]] of contracts.entries()) {
    const res = await responses[index];
    assert.equal(res.status(),200,id);
    const payload = await res.json();
    if (id === 'UI-108') await openNew(page,'onvif');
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
  const failed = unavailable.map(([,contract])=>page.waitForResponse(matching(contract)));
  await page.reload();
  const testedChannel = await input.getAttribute('data-view-channel');
  for (const [index,[id,contract]] of unavailable.entries()) {
    assert.equal((await failed[index]).status(),503,id);
    if (id === 'UI-108') await openNew(page,'onvif');
    const text = await waitText(page,contract.status,id==='UI-108'?'providerReadiness 불러오기 실패':'진단 자료를 불러오지 못했습니다.');
    if (contract.list) assert.equal(await page.locator(contract.list+' > *').count(),0);
    assert(!/ready\s+[1-9]|복구 완료|정리 완료|인증 성공|restore complete|cutover complete|primarySelection=none/.test(text));
    observations.get(id).error={failedStatus:503,text,testedChannel};
  }
  await input.click();
  await page.locator('#channel-edit-selected').click();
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
  const viewerGet=api(viewer.request,base);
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

async function openOwnedInput(operator,base) {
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
  await page.locator('#channel-edit-selected').click();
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

async function viewVideo(page,base,admin,view,open,observe,record) {
  const before=await resources(admin,base);
  assert.deepEqual(before,{aliases:0,peers:0});
  await open();
  await page.waitForURL(base+'/client/live#view='+view);
  const selected=page.locator('[data-source-view="'+view+'"][aria-selected="true"]');
  await selected.waitFor();
  const endpoint='/client/api/views/'+view+'/webrtc/session';
  const matches=r=>safeRoute(r.url())===endpoint && r.request().method()==='POST';
  const responses=[], start=Date.now();
  const listener=r=>{
    if(matches(r)) responses.push({response:r,elapsed:Date.now()-start,
      body:r.status()===200 ? r.json().catch(()=>null) : null});
  };
  page.on('response',listener);
  const result={view};
  let failure;
  try {
    const created=page.waitForResponse(matches);
    // 응답 제한은 그대로 둔다. 관측 만료가 브라우저 POST를 취소하지 않는다.
    const [response]=await Promise.all([created,selected.press('Enter')]);
    const body=await response.json();
    assert.equal(response.status(),200);
    assert.match(body.sessionId,/^[a-zA-Z0-9_-]+$/);
    const video=page.locator('[data-tile="0"] video');
    await video.waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-tile="0"] video')?.getVideoPlaybackQuality().totalVideoFrames>1);
    const observed=await video.evaluate(v=>({width:v.videoWidth,height:v.videoHeight,
      frames:v.getVideoPlaybackQuality().totalVideoFrames,mediaTime:v.currentTime}));
    assert(observed.width>0 && observed.height>0 && observed.frames>1);
    const pair=await selectedPair(video,Date.now()+6000,view);
    const active=await resources(admin,base);
    assert(active.aliases===1 && active.peers>=1);
    const health=await observe();
    Object.assign(result,{sessionStatus:response.status(),observed,pair,active,health});
  } catch(error) { failure=error; }
  try {
    // Live 이탈이 늦은 생성을 회수할 수 있도록 listener와 상류 서비스를 모두 유지한다.
    await page.locator('.account-menu .account-shortcut').click();
    await page.waitForURL(base+'/ops/home');
    for(const {response,body} of responses) {
      if(response.status()!==200) continue;
      const {sessionId}=await body;
      assert.match(sessionId,/^[a-zA-Z0-9_-]+$/);
      result.returned=await released(page.context(),base,endpoint+'/'+sessionId);
    }
    assert.equal(responses.length,1);
    assert(result.returned);
  } catch(error) {
    result.returnError=error.message;
    failure=failure ? new AggregateError([failure,error],failure.message+' / '+error.message) : error;
  } finally {
    page.off('response',listener);
    record({phase:'live-retirement',view,posts:responses.map(r=>[r.response.status(),r.elapsed]),
      playback:!!result.observed,returned:result.returned,error:failure?.message});
  }
  if(failure)throw failure;
  return result;
}

async function expectMissingVideo(request,base,view,admin) {
  const before=await resources(admin,base);
  const endpoint='/client/api/views/'+view+'/webrtc/session';
  const response=await request.post(base+endpoint,{maxRedirects:0,timeout:12000,data:{overlayMode:'raw'}});
  const status=response.status();
  // 예기치 않게 열린 소유 세션은 먼저 반환한 뒤 실패하도록 한다.
  if (response.ok()) {
    const opened=await response.json();
    if (opened.sessionId) await request.delete(base+endpoint+'/'+encodeURIComponent(opened.sessionId),{maxRedirects:0});
  }
  assert(status>=400 && status<600,'missing source unexpectedly opened a playback session');
  await eventually(async()=>!keyChanged(before,await resources(admin,base)),'failed session did not return');
  return {status,sessionCount:before.aliases};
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
  const interfaces=new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map(i=>i.address.split('%')[0]));
  await page.exposeFunction('__projectPublisherIce',raw=>publisherProjection(raw,interfaces));
}

// 제품이 없는 브라우저 사전검사도 같은 게시자와 필터를 거쳐 POST 직전에 멈춘다.
export async function publisherPeer({sourceId,port,server,probe=false}) {
    if(!Number.isInteger(port)||port<1||port>65535||server!=='stun:127.0.0.1:'+port)
      throw Error('invalid publisher ICE provider');
    const encoding=RTCRtpSender.getCapabilities('video').codecs.filter(c=>c.mimeType.toLowerCase()==='video/h264');
    if (!encoding.length) throw Error('H264 encoder unavailable for local publisher');
    const canvas=document.createElement('canvas');
    canvas.width=320;canvas.height=180;
    document.body.append(canvas);
    const draw=canvas.getContext('2d');
    let frame=0;
    const timer=setInterval(()=>{
      draw.fillStyle='#033b68';draw.fillRect(0,0,320,180);
      draw.fillStyle='#f7cb50';draw.fillRect(frame++ % 280,30,40,60);
    },100);
    const media=canvas.captureStream(10);
    const peer=new RTCPeerConnection({iceServers:[{urls:server}]});
    const servers=peer.getConfiguration().iceServers;
    const urls=servers.flatMap(s=>s.urls);
    const audit=window.__publisherAudit={port,urls,raw:[],offered:[],remote:[]};
    const tx=peer.addTransceiver(media.getVideoTracks()[0],{direction:'sendonly',streams:[media]});
    tx.setCodecPreferences(encoding);
    const candidateLine=(sdp)=>sdp.split(/\r?\n/).filter(line=>line.startsWith('a=candidate:'));
    let route,closing;
    const headers={};
    window.__sourceEffectsPublisherClose=()=>closing??=(async()=>{

      clearInterval(timer);
      for(const track of media.getTracks()) track.stop();
      peer.close();
      if (route) {
        const result=await fetch(route,{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(5000)});
        audit.deleted=result.status;
        if (result.status!==200) throw Error('publisher session cleanup HTTP '+result.status);
        const gone=await fetch(route+'/ice',{headers,redirect:'error',signal:AbortSignal.timeout(1500)});
        audit.absent=gone.status;
        if(gone.status!==404) throw Error('publisher retirement unconfirmed');
      }
      return audit;
    })();
    try {
      if(servers.length!==1||urls.length!==1||urls[0]!==server) throw Error('publisher ICE configuration drift');
      await peer.setLocalDescription(await peer.createOffer());
      await new Promise((resolve,reject)=>{
        if(peer.iceGatheringState==='complete'){resolve();return;}
        const onChange=()=>{
          if(peer.iceGatheringState!=='complete')return;
          clearTimeout(timeout);resolve();
        };
        const timeout=setTimeout(()=>reject(Error('publisher ICE gathering timeout')),6000);
        peer.addEventListener('icegatheringstatechange',onChange);
      });
      const lines=peer.localDescription.sdp.split(/\r?\n/);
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
      audit.gathering=peer.iceGatheringState;
      audit.raw=candidateLine(peer.localDescription.sdp).map(parse);
      // 기본 주소도 비소유 인터페이스를 광고하지 않도록 ICE의 미지정 주소를 쓴다.
      const decisions=await window.__projectPublisherIce(audit.raw);
      audit.decisions=decisions;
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
      audit.offered=candidateLine(offer).map(parse);
      if (!audit.offered.length || audit.gathering!=='complete') throw Error('publisher has no loopback candidate');
      if(probe) return await window.__sourceEffectsPublisherClose();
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
      if(!candidateLine(body.answer).every(ownedCandidate)) throw Error('non-loopback publisher answer');
      audit.remote.push(...candidateLine(body.answer).map(parse));
      await peer.setRemoteDescription({type:'answer',sdp:body.answer});
      const deadline=Date.now()+8000;
      const accepted=new Set();
      do {
        const ice=await fetch(route+'/ice',{headers,redirect:'error',signal:AbortSignal.timeout(1500)});
        if(!ice.ok) throw Error('publisher ICE HTTP '+ice.status);
        const payload=await ice.json();
        for(const candidate of payload.candidates) {
          if(!candidate.candidate) continue;
          if(!ownedCandidate('a='+candidate.candidate)) throw Error('non-loopback publisher candidate');
          const key=JSON.stringify(candidate);
          if(!accepted.has(key)){
            accepted.add(key);
            audit.remote.push(parse('a='+candidate.candidate));
            await peer.addIceCandidate(candidate);
          }
        }
        if(peer.connectionState==='connected') {
          const stats=await peer.getStats();
          const sent=[...stats.values()].find(r=>r.type==='outbound-rtp'&&r.kind==='video'&&r.framesEncoded>0);
          const pair=stats.get(stats.get(sent?.transportId)?.selectedCandidatePairId);
          if(pair?.state==='succeeded'&&sent.bytesSent>0){
            const endpoint=(id,allowed)=>{
              const c=stats.get(id);
              if(!c||!loop(c.address)||!allowed.some(e=>e.address===c.address&&e.port===c.port&&e.protocol===c.protocol))
                throw Error('unconfirmed publisher selected candidate');
              return {address:c.address,port:c.port,protocol:c.protocol,type:c.candidateType};
            };
            audit.pair={local:endpoint(pair.localCandidateId,audit.offered),remote:endpoint(pair.remoteCandidateId,audit.remote)};
            const sample={frames:sent.framesEncoded,bytes:sent.bytesSent};
            if(!audit.first)audit.first=sample;
            else if(sample.frames>audit.first.frames&&sample.bytes>audit.first.bytes){
              audit.progress=sample;
              return audit;
            }
          }
        }
        await new Promise(resolve=>setTimeout(resolve,100));
      } while(Date.now()<deadline);
      throw Error('publisher did not connect');
    } catch(error) {
      audit.firstFailure=error.message;
      try {await window.__sourceEffectsPublisherClose();}
      catch(cleanup){audit.cleanupFailure=cleanup.message;}
      throw error;
    }
}

async function startPublisher(page,base,id,admin,port,dir) {
  const response=await page.goto(base+'/ops/home');
  assert.equal(response.status(),200);
  const config=await page.evaluate(async()=> (await fetch('/webrtc/config',{redirect:'error'})).json());
  assertLocalIceConfig(config,port);
  const server=config.peerConnectionConfig.iceServers[0].urls;
  await bindPublisherProjection(page);
  try {
    const audit=await page.evaluate(publisherPeer,{sourceId:id,port,server});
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
      return status.webrtcHttp.publishSources.find(row=>row.sourceId===id && row.active && row.hasVideo);
    },'owned publisher has no video',10000);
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
  await page.locator('#channel-edit-selected').waitFor();
  assert.equal(await form.locator('[name=channelId]').inputValue(),a.id);

  let start, release, done;
  const started=new Promise(resolve=>{start=resolve;});
  const unblocked=new Promise(resolve=>{release=resolve;});
  const delivered=new Promise(resolve=>{done=resolve;});
  await page.route(base+'/lab/files',async route=>{
    start();await unblocked;
    try {await route.fulfill({status:200,json:{files:['late-owned-a.mp4']}});}
    catch { /* 선택 해제로 취소된 소유 A 요청이다. */ }
    finally {done();}
  },{times:1});
  // A를 편집하며 시작된 오래된 요청이 B의 상태에 적용되는지 본다.
  await page.locator('#channel-edit-selected').click();
  try {
    await Promise.race([started,new Promise((_,reject)=>setTimeout(()=>reject(Error('A file observation missing')),3500))]);
    await page.locator('[data-view-channel="'+b.id+'"]').click();
    await page.waitForURL(base+ops+'#channel='+b.id);
    assert.equal(await form.locator('[name=channelId]').inputValue(),b.id);
    const file=form.locator('[name=displayName]');
    const prior=await file.inputValue();
    release();await delivered;
    assert.equal(await form.locator('[name=channelId]').inputValue(),b.id);
    assert.equal(await file.inputValue(),prior);
    assert.equal(await form.locator('[name=file] option[value="late-owned-a.mp4"]').count(),0);
  } finally {release();}
  const after=await readPair(get,a.id);
  assert.equal(digest(JSON.stringify(after.source)),a.sourceDigest);
  return {id:a.id,hashReentry:true,selected:b.id,lateFileApplied:false,sourceDigest:a.sourceDigest};
}

async function verifyAllowedRules(page,base,operator,admin,ownedRules,id,file) {
  const profile='882200', rule='882201', allowed='882202', refused='882203';
  const lab='/lab/analysis/';
  const setup=async (kind,key,body)=>{
    await admin('PUT',lab+kind+'/'+key,200,body);
    ownedRules.push(lab+kind+'/'+key);
  };
  const catalog=(await admin('GET','/ops/api/rules/catalog')).body;
  const existing=[...catalog.profiles,...catalog.rules,...catalog.vaRules].map(row=>row.id||row.profileId);
  assert([profile,rule,allowed,refused].every(key=>!existing.includes(key)));
  await setup('profiles',profile,{id:profile,displayName:'Owned source effects profile',enabled:true,detector:'yolo',
    fps:6,maxQueue:1,confidence:0.25,nms:0.45,inputWidth:640,inputHeight:640,trackingClasses:['person']});
  const event={type:'presence',minConfidence:0.2,minDurationMs:0,
    region:{type:'polygon',points:[[0,0],[1,0],[1,1],[0,1]]}};
  await setup('rules',rule,{id:rule,displayName:'Owned event template',enabled:true,ruleKind:'basic',event});
  for(const key of [allowed,refused]) await setup('va-rules',key,{id:key,displayName:'Owned source rule '+key,enabled:true,
    source:{kind:'file',file},analysis:{profileId:profile,classes:['person'],trackingPolicy:{tracker:'lite',reid:'off'}},
    templateStart:{ruleId:rule},binding:{urlMode:'vaRule='+key,sourceLocked:true,sourceOverrideAllowed:false},event});
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-edit-selected').click();
  const form=page.locator('#channel-form');
  const save=page.locator('#channel-save-selected');
  const original=await readPair(admin,id);
  await form.locator('[name=allowedRuleIds]').fill(allowed);
  await save.click();await waitProgress(page,'confirmed');
  const saved=await readPair(admin,id);
  assert.deepEqual(saved.view.allowedRuleIds,[allowed]);
  const prefix='/client/api/views/'+saved.view.viewId;
  const listed=(await operator('GET','/client/api/views')).body.views.find(v=>v.viewId===saved.view.viewId);
  const detail=(await operator('GET',prefix)).body.view;
  for(const view of [listed,detail]) objectFields(view,{viewId:saved.view.viewId,allowedRuleIds:[allowed]});
  const endpoint=prefix+'/webrtc/session';
  const blocked=await operator('POST',endpoint,400,{overlayMode:'va-rule',ruleId:refused});
  assert(/not allowed|allowedRuleIds/i.test(blocked.body.error));
  const {sessionId}=(await operator('POST',endpoint,200,{overlayMode:'va-rule',ruleId:allowed})).body;
  assert.match(sessionId,/^[a-zA-Z0-9_-]+$/);
  let applied;
  try {
    applied=await eventually(async()=>{
      const runtime=(await admin('GET','/ops/api/runtime/status')).body;
      const taps=runtime.analysisMatching.activeTaps.filter(t=>t.refCount>0 && t.trackingPolicy.ruleId===allowed);
      const metadata=(await operator('GET',prefix+'/metadata')).body;
      assert(!runtime.analysisMatching.activeTaps.some(t=>t.refCount>0 && t.trackingPolicy.ruleId===refused));
      if (taps.length!==1 || !metadata.metadata.provided || metadata.metadata.status!=='fresh') return false;
      objectFields(metadata.view,{viewId:saved.view.viewId});
      return {ruleId:taps[0].trackingPolicy.ruleId,tap:taps[0].tapId,metadata:metadata.metadata};
    },'allowed rule did not produce live metadata',10000);
  } finally { await operator('DELETE',endpoint+'/'+sessionId); }
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-edit-selected').click();
  await form.locator('[name=zone]').fill('Owned unrelated zone');
  await save.click();await waitProgress(page,'confirmed');
  const edited=await readPair(admin,id);
  assert.deepEqual(edited.view,saved.view);
  assert.equal(edited.view.defaultRuleId,original.view.defaultRuleId);
  await page.goto(base+ops+'#channel='+id);
  await page.locator('#channel-edit-selected').click();
  await form.locator('[name=allowedRuleIds]').fill(refused);
  const competing={...edited.view,maxTiles:3};
  await admin('PUT',viewRoute+'/'+edited.view.viewId,200,competing);
  await save.click();await waitProgress(page,'conflict');
  const after=await readPair(admin,id);
  assert.deepEqual(after,{source:edited.source,view:competing});
  return {normal:{allowed:[allowed],applied,listed:true,detail:true},error:{refused,status:blocked.status,conflict:true},
    boundary:{retained:edited.view,competingPolicyRetained:after.view.maxTiles}};
}

async function checkMedia(page,runtime,browser,contexts,admin,operator,isolateContext,owned,ownedRules,dir,localIcePort) {
  assert(Number.isInteger(localIcePort) && localIcePort>0,'missing owned ICE fixture');
  const base=runtime.httpBase;
  await observeLocalMedia(page.context(),runtime,localIcePort,contexts[1].blocked);
  const input=await openOwnedInput(page.context().request,base);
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
    },row=>journal(dir,row));
    return observed;
  }
  try {
    const a=await createInput(page,base,admin,owned,'rtsp',rtsp,async({id,save,requests})=>{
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

    const b=await createInput(page,base,admin,owned,'http',input.http);
    const httpVideo=await play(b.id,b.id,'HTTP');
    input.setFileAvailable(false);
    // 이전 스트림의 유휴 반환을 본 뒤 같은 URI가 새 요청에서 준비될 수 없는지 확인한다.
    await eventually(async()=>{const v=(await status()).sourceLifecycle;return v.registryActiveStreams===0;},
      'HTTP input did not return',12000);
    const unavailable=await expectMissingVideo(page.context().request,base,b.id,contexts[0].context.request);
    assert(input.requests.some(r=>r.route==='file' && r.status===503));
    assert.equal(digest(JSON.stringify((await readPair(admin,b.id)).source)),b.sourceDigest);
    save('SRC-003',{normal:{input:b,video:httpVideo},error:{blankNoWrites:true,unavailable,savedAfterFailure:true},
      boundary:{mediaSha256:input.fileSha256,successfulSamples:input.requests.filter(r=>r.route==='file' && r.status<300).length}});

    const whepStart=fs.statSync(runtime.serverLogPath).size;
    const c=await createInput(page,base,admin,owned,'whep',input.whep);
    const whepVideo=await play(c.id,c.id,'WHEP');
    await eventually(input.returned,'WHEP DELETE or owner absence unconfirmed',12000);
    journal(dir,{phase:'whep-retirement',requests:input.requests.filter(r=>r.route==='whep')});
    const log=fs.readFileSync(runtime.serverLogPath).subarray(whepStart).toString('utf8');
    assert(/\[whep-source\] sample ready kind=video/.test(log));
    const failures=await createInput(page,base,admin,owned,'whep',input.failedWhep);
    const noSamples=await expectMissingVideo(page.context().request,base,failures.id,contexts[0].context.request);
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
      const viewer=api(viewerContext.request,base);
      const list=await viewer('GET','/client/api/views');
      assert.deepEqual(list.body.views.map(row=>row.viewId),[c.id]);
      assertDiagnosticRedaction(list.body,[input.whep]);
      const detail=await viewer('GET','/client/api/views/'+c.id);
      assertDiagnosticRedaction(detail.body,[input.whep]);
      const vp=await viewerContext.newPage();
      await vp.goto(base+'/client/live#view='+c.id);
      await vp.locator('[data-source-view="'+c.id+'"][aria-selected="true"]').waitFor();
      assertDiagnosticRedaction(await vp.locator('body').innerText(),[input.whep]);
      save('SRC-004',{normal:{input:c,video:whepVideo,sampleReady:true},error:{blankNoWrites:true,noSamples},
        boundary:{viewerScope:[c.id],listSha256:list.sha256,detailSha256:detail.sha256,viewerLocatorAbsent:true}});
    } finally {
      try {if (created) await admin('POST','/ops/api/users/'+username+'/disable');}
      finally {await viewerContext.close();assert.deepEqual(blocked,[]);}
    }
    await eventually(async()=>{const l=(await status()).sourceLifecycle;return l.httpEgressSessions===0;},
      'local WHEP sender did not retire',12000);

    const publishPage=await page.context().newPage();
    const label='owned-publish-'+randomUUID();
    let publisher;
    try {
      publisher=await startPublisher(publishPage,base,label,admin,localIcePort,dir);
      const d=await createInput(page,base,admin,owned,'webrtc',label);
      assert.notEqual(d.id,label);
      const published=await play(d.id,d.id,'WHIP');
      const {pair,first,progress,created,deleted,absent}=await publisher.close();publisher=null;
      const publishers=await eventually(async()=>{
        const row=await status();
        return row.webrtcHttp.publishSessions===0 && !row.webrtcHttp.publishSources.some(s=>s.sourceId===label&&s.active) &&
          {sessions:row.webrtcHttp.publishSessions,activeSources:row.sourceLifecycle.activePublishSources};
      },'published input survived publisher shutdown');
      const notPublished=await createInput(page,base,admin,owned,'webrtc',label+'-absent');
      const denied=await expectMissingVideo(page.context().request,base,notPublished.id,contexts[0].context.request);
      save('SRC-005',{normal:{input:d,published},error:{blankNoWrites:true,denied},
        boundary:{channel:d.id,publishSourceId:label,return:publishers,pair,first,progress,created,deleted,absent}});
    } catch(error) {
      journal(dir,{phase:'publisher-scenario-failed',first:error.message});
      if(publisher){
        try {await publisher.close();}
        catch(cleanup){journal(dir,{phase:'publisher-cleanup-failed',cleanup:cleanup.message});}
      }
      throw error;
    } finally {await publishPage.close();}

    // 동명 뷰가 다른 입력을 가리킬 때 그 뷰를 표시하거나 변경할 수 없다.
    const unlinked='882211', linked='882212', other='882213', unrelated='882214';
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
    await page.locator('#channel-edit-selected').waitFor();
    assert.equal(await page.locator('[data-channel-watch]').count(),0);
    const before=await readPair(admin,unlinked,unlinked);
    await page.locator('#channel-edit-selected').click();
    await page.locator('#channel-form [name=displayName]').fill('Collision attempt');
    await page.locator('#channel-save-selected').click();
    await waitProgress(page,'conflict');
    assert.deepEqual(await readPair(admin,unlinked,unlinked),before);
    await admin('POST',viewRoute,201,viewBody(linked,other));
    await page.goto(base+ops+'#channel='+linked);
    await page.locator('#channel-edit-selected').click();
    await page.locator('#channel-form [name=zone]').fill('Separate view source');
    await page.locator('#channel-save-selected').click();
    await waitProgress(page,'confirmed');
    const mapping=(await operator('GET','/client/api/views/'+other)).body.view;
    objectFields(mapping,{viewId:other,sourceId:linked});
    const mapped=await play(linked,other);
    assert.deepEqual((await readPair(admin,unlinked,unlinked)).view,before.view);
    save('SRC-021',{normal:{sourceId:linked,viewId:other,video:mapped},error:{unlinkedWatchCount:0,conflict:true},
      boundary:{mapping,otherViewUnchanged:true}});
    const detail=await sourceDetailBoundary(page,base,admin,a,b);
    save('SRC-007',{normal:{sourceId:a.id,detail},error:{unlinked:unlinked,linkedViewAbsent:true},
      boundary:{hashReentry:detail.hashReentry,lateFileApplied:false,selection:detail.selected}});

    // 고유 격리 파일에만 룰을 결속한다. 기존 기본 소스와 규칙은 보존한다.
    const ruleInput='882220',file='sample_h264_video_only.mp4';
    const ruleInputs=[
      ['video/'+file,digest(fs.readFileSync(rootFile('video/'+file)))],
      ['models/yolo11n.onnx',digest(fs.readFileSync(rootFile('models/yolo11n.onnx')))]];
    journal(dir,{phase:'rule-inputs',inputs:Object.fromEntries(ruleInputs)});
    assert.deepEqual(await readPair(admin,ruleInput),{source:undefined,view:undefined});
    owned.push({id:ruleInput,viewId:ruleInput});
    await admin('POST',sourceRoute,201,{sourceId:ruleInput,displayName:'Owned rule source',kind:'file',file,enabled:true});
    await admin('POST',viewRoute,201,viewBody(ruleInput));
    save('SRC-022',await verifyAllowedRules(page,base,operator,admin,ownedRules,ruleInput,file));
    return observations;
  } catch (error) {
    journal(dir,{phase:'media-first-failure',name:error.name,message:error.message});
    throw error;
  } finally {
    try {
      await eventually(async()=>{const l=(await status()).sourceLifecycle;return l.registryActiveStreams===0 && l.httpEgressSessions===0;},
        'owned source workers did not return',12000);
    } finally {
      try {await input.close();}
      finally {journal(dir,{phase:'owned-input',requests:input.requests,fileSha256:input.fileSha256});}
    }
  }
}

export async function checkSourceEffects(browser,{runtime},features,isolateContext,dir,{localIcePort,incidentInput}={}) {
  const mode=validateSourceEffects(features);
  const base=runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  fs.writeFileSync(path.join(dir,'source-effects.jsonl'),'',{flag:'wx',mode:0o600});
  const contexts=[],owned=[],ownedRules=[],faults=[],cleanup=[];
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
    observer=api(contexts[0].context.request,base);
    const request=api(contexts[1].context.request,base);
    const page=await contexts[1].context.newPage();
    if (mode==='--source-read') observations=await checkDiagnostics(page,runtime,observer,owned,dir);
    if (mode==='--source-incident') observations=await observeIncidents(page,runtime,observer,
      contexts[2].context,incidentInput,owned,dir);
    if (mode==='--source-media') observations=await checkMedia(page,runtime,browser,contexts,
      observer,request,isolateContext,owned,ownedRules,dir,localIcePort);
    assert.deepEqual([...observations.keys()].sort(),features.map(f=>f.id).sort());
  } catch(error) {
    firstFailure=error;
    journal(dir,{phase:'first-failure',mode,name:error.name,message:error.message});
  } finally {
    for (const route of ownedRules.reverse()) {
      try {await observer('DELETE',route);}
      catch(error) {cleanup.push({route,message:error.message});}
    }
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
          const l=(await observer('GET','/ops/api/runtime/status')).body.sourceLifecycle;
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
  if(firstFailure) throw firstFailure;
  assert.deepEqual(cleanup,[]);
  assert.deepEqual(faults,[]);
  return features.map(feature=>row(feature,observations.get(feature.id)));
}
