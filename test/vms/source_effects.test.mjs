// 파일 용도: 추가 소스 관측이 등록 범위, 소유 경로, 실제 상태 차이를 유지하는지 오프라인에서 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import {assertDiagnosticRedaction,loopbackWhepPath,observeSourceReliability,prepareIncidentSourceEffects,
  sourceEffectGroups,sourceEffectIds,validateSourceEffects,verifyFieldGates,verifyIncidentSample} from './source_effects_browser.mjs';

test('group order and prior registered actions are required',()=>{
  const script='test/vms/source_effects_browser.mjs';
  assert.equal(sourceEffectIds.length,16);
  assert.equal(new Set(sourceEffectIds).size,16);
  for(const [mode,ids] of Object.entries(sourceEffectGroups)) {
    const features=ids.map(id=>({id,files:{[script]:'supplement',existing:'original'},
      definition:{oracles:[script,'existing'],runners:[script],expect:{normal:'normal',error:'error',boundary:'boundary'},
        uiCases:[{id,role:'operator',route:mode==='--source-incident'?'/ops/events':'/ops/sources',oracle:'existing'}]}}));
    assert.equal(validateSourceEffects(features),mode);
    assert.throws(()=>validateSourceEffects(features.slice(1)));
    assert.throws(()=>validateSourceEffects(features.toReversed()));
    delete features[0].files.existing;
    assert.throws(()=>validateSourceEffects(features));
  }
});

test('the WHEP relay accepts an owned route, exact methods and owned session IDs',()=>{
  const endpoint='/owned/whep', session='/owned/session/0';
  const sessions=new Map([[session,'/whep/session/test']]);
  assert.equal(loopbackWhepPath(endpoint,'POST',endpoint,sessions),'/whep?file=sample_h264.mp4');
  for(const method of ['PATCH','DELETE']) assert.equal(loopbackWhepPath(session,method,endpoint,sessions),'/whep/session/test');
  for(const [route,method] of [[endpoint+'?file=other','POST'],['/owned/session/other','DELETE'],
    [session,'POST'],['http://127.0.0.1/owned/whep','POST'],[endpoint,'GET']]) {
    assert.equal(loopbackWhepPath(route,method,endpoint,sessions),null);
  }
});

test('redaction and field conditions reject real material and simulated field success',()=>{
  assertDiagnosticRedaction({redaction:{rawLocator:false},messages:['source locator excluded']});
  for(const value of [{rtspUrl:'rtsp://127.0.0.1/a'},{credentialValue:'private'},{rawLocator:''},
    {message:'Authorization: Bearer secret'}]) assert.throws(()=>assertDiagnosticRedaction(value));
  const gates={fieldBridgeConditionGates:['onvif-real-device','external-whep-turn','real-cloud-vlm-provider'].map(gateKey=>({
    gateKey,fieldSmokeStatus:'field-smoke-needed',executionStatus:'not-run',endpointRequired:true,credentialRequired:true,
    operatorApprovalRequired:true,fieldSmokeExecuted:false,
  })),sourceOnlyPassPolicy:{sourceOnlyPassAccepted:false},
  boundaries:{fieldSmokeExecuted:false,endpointProbePerformed:false,credentialProbePerformed:false,vlmProviderCalled:false}};
  verifyFieldGates(gates);
  gates.fieldBridgeConditionGates[0].executionStatus='pass';
  assert.throws(()=>verifyFieldGates(gates));
});

test('incident setup binds exactly three cases and never overwrites an existing seed',()=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'source-effects-')));
  try {
    const file=path.join(root,'events.jsonl');
    fs.writeFileSync(file,'',{mode:0o600});
    const sources=[{sourceId:'1',file:'sample_h264.mp4',kind:'file',enabled:true}];
    const setup=prepareIncidentSourceEffects(root,sources);
    const rows=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(rows.map(r=>r.channelId),Object.values(setup.sources));
    assert.equal(new Set(rows.map(r=>r.eventId)).size,3);
    const attached=rows.filter(row=>row.snapshotPath || row.clipPath);
    assert.deepEqual(attached.map(row=>row.eventId),['source-effects-1']);
    assert.equal(attached[0].snapshotPath,setup.snapshot);
    assert.match(fs.readFileSync(setup.snapshot,'utf8'),/^P3/);
    assert.throws(()=>prepareIncidentSourceEffects(root,sources));
    assert.throws(()=>verifyIncidentSample({operatorRecheckRecoveryQueueSummary:{
      itemCount:3,queuedForRecheck:3,retryCandidates:3,cleared:0,dryRunReady:0,dryRunNotRun:3
    }},[],setup.sources,true));
  } finally {fs.rmSync(root,{recursive:true});}
});

test('canonical source reliability context and event ownership',()=>{
  const file=new URL('../../scripts/internal/verify_v320_source_reliability_context.mjs',import.meta.url);
  const output=execFileSync(process.execPath,[file.pathname],{encoding:'utf8'});
  assert.match(output,/^- schema: media-server\.ops\.v320-source-reliability-context\.v1$/m);
  assert.match(output,/^- pass: [1-9]\d*$/m);
  assert.match(output,/^- fail: 0$/m);
});

test('supplement reads the owned incident and rejects drift, exposure and missing boundary flags',async t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'source-reliability-')));
  t.after(()=>fs.rmSync(root,{recursive:true}));
  fs.writeFileSync(path.join(root,'events.jsonl'),'');
  const seed=prepareIncidentSourceEffects(root,[{sourceId:'1',file:'sample_h264.mp4',kind:'file',enabled:true}]);
  const summary={schema:'media-server.ops.v320-source-reliability-context.v1',sourceRegistryWritePerformed:false,
    sourceUrlExposed:false,rawJsonExposed:false,debugMaterialExposed:false};
  const reliability={...summary,sourceId:'1',sourceHealthPresent:true,sourceHealthStatus:'offline',
    sourceHealthReason:'no-subscriber',operatorRecheckRoute:'/ops/api/source-health',operatorRecheckHint:'Check source',
    opsOnly:true,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,
    wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false,ruleProfilePayloadChanged:false,
    viewerClientExposureAdded:false};
  const item={eventId:'source-effects-1',sourceReliability:reliability};
  const workspace={schema:'media-server.ops.v320-unified-events-workspace.v1',sourceReliabilityContextImplemented:true,
    sourceReliabilitySummary:summary,resolutionQueue:[item]};
  const response={unifiedResolutionWorkspace:workspace};
  const route='/ops/api/events/reviews?eventId=source-effects-1&limit=5&evidence=any&includeArchives=1';
  const storage={enabled:true,activePath:seed.path};
  const bodies={'/health':{status:'ok'},'/lab/analysis/event-storage/status':storage,[route]:response};
  const calls=[];
  const get=async(method,url)=>{
    assert.equal(method,'GET');
    calls.push(url);
    return {status:200,body:bodies[url],sha256:'observed-'+url};
  };
  const sample=await observeSourceReliability(get,seed);
  assert.deepEqual(calls,Object.keys(bodies));
  assert.equal(sample.supplementaryFor,'SAFE-106');
  assert.equal(sample.sha256,'observed-'+route);
  assert.deepEqual(sample.reliability,reliability);
  for(const [target,key,value] of [[storage,'enabled',false],[storage,'activePath','other'],
    [summary,'debugMaterialExposed',true],[reliability,'wsMetadataSchemaChanged',undefined],
    [item,'eventId','source-effects-2'],[reliability,'sourceId','2'],[response,'extra','fixture-token'],[workspace,'resolutionQueue',[item,item]]]) {
    const previous=target[key];
    target[key]=value;
    await assert.rejects(observeSourceReliability(get,seed));
    target[key]=previous;
  }
  fs.appendFileSync(seed.path,'changed');
  await assert.rejects(observeSourceReliability(get,seed));
});

test('incident readback checks actual queue identities, flags and recheck kind',()=>{
  const ids={live:'1',disabled:'2',missing:'3'};
  const rows=(live)=>Object.entries(ids).map(([role,sourceId])=>{
    const eventId='source-effects-'+sourceId;
    const clear=live && role==='live';
    const sourceHealthStatus=role==='missing'?'not-registered':clear?'live':'offline';
    const sourceHealthReason=role==='missing'?'source-health-missing':clear?'receiving':role==='disabled'?'disabled':'no-subscriber';
    const noWrite={eventRecordWritePerformed:false,sourceRegistryWritePerformed:false,publishedViewWritePerformed:false,
      viewerClientExposureAdded:false,sourceUrlExposed:false,rawJsonExposed:false};
    return {sourceId,eventId,sourceReliability:{sourceId,sourceHealthPresent:role!=='missing',
      sourceHealthStatus,sourceHealthReason,recentFailureContext:'deterministic'},
    incidentSourceCorrelation:{...noWrite,sourceId,eventId,schema:'media-server.ops.v330-incident-source-correlation.v1',
      sourceHealthStatus,sourceHealthReason,recentFailureContext:'deterministic',sourceHealthAuditLinked:true,
      sourceAuditRoute:'/ops/sources#auditArea=channels&auditPreset=source-health-state-change',
      sourceCauseCategory:role==='missing'?'source-context-missing':clear?'source-clear':'source-health-degraded',
      sourceRecheckRequired:!clear},
    operatorRecheckRecoveryQueue:{...noWrite,sourceId,eventId,schema:'media-server.ops.v330-operator-recheck-recovery-queue.v1',
      failedOnlyRecheck:true,recheckStatus:clear?'not-required':'required',queueStatus:clear?'cleared':'queued-operator-note-required',
      retryCandidate:clear?'none':role==='missing'?'source-mapping-recheck':'source-health-recheck',
      retryCandidateAvailable:!clear,dryRunResultStatus:clear?'not-required':'blocked-not-run',
      recoveryQueueWritePerformed:false,persistentRecoveryQueueCreated:false,autoRecoveryApplied:false,externalRecoveryPerformed:false}};
  });
  for(const live of [false,true]) {
    const wanted=live?2:3;
    const workspace={resolutionQueue:rows(live),
      operatorRecheckRecoveryQueueSummary:{itemCount:3,queuedForRecheck:wanted,retryCandidates:wanted,cleared:3-wanted,
        dryRunReady:0,dryRunNotRun:wanted},incidentSourceCorrelationSummary:{itemCount:3,sourceRecheckRequired:wanted,sourceClear:3-wanted}};
    const health=[{sourceId:'1',status:live?'live':'offline',reason:live?'receiving':'no-subscriber',warnings:[]},
      {sourceId:'2',status:'offline',reason:'disabled',warnings:[]}];
    const sample=verifyIncidentSample(workspace,health,ids,live);
    assert.equal(sample.queued,wanted);
    for(const [target,field,newValue] of [[0,'eventId','source-effects-2'],
      [1,'retryCandidate','source-mapping-recheck'],[2,'recoveryQueueWritePerformed',true]]) {
      const changed=structuredClone(workspace);
      changed.resolutionQueue[target].operatorRecheckRecoveryQueue[field]=newValue;
      assert.throws(()=>verifyIncidentSample(changed,health,ids,live));
    }
  }
});

test('진단 요청 실패 시 이전 성공을 지우고 같은 세대의 뒤쪽 영역도 갱신한다',async()=>{
  const source=fs.readFileSync(new URL('../../src/ingress/product_ui_ops_sources_script.cpp',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('async function loadDiagnostics('),source.indexOf('function refreshDiagnostics('));
  const context={refreshGeneration:2,requestJson:async()=>{throw Error('503')}};
  for (const [,name] of source.matchAll(/const (\w+) = document.querySelector/g)) {
    context[name]={textContent:'ready',replaceChildren(){this.cleared=true;}};
  }
  vm.runInNewContext(body,context);
  await context.loadDiagnostics(1);
  assert.equal(context.sourceRecoveryChecklistStatus.textContent,'ready');
  await context.loadDiagnostics(2);
  for (const key of ['sourceRecoveryChecklistStatus','sourceDrillEvidenceManifestStatus','sourceFieldBridgeGateStatus']) {
    assert.equal(context[key].textContent,'진단 자료를 불러오지 못했습니다.');
  }
  for (const key of ['sourceRecoveryChecklistList','sourceDrillEvidenceArtifactList','sourceDrillEvidenceCleanupList',
    'sourceDrillEvidenceScanList','sourceFieldBridgeGateList']) assert(context[key].cleared,key);
});
