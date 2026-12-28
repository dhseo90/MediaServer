// 파일 용도: 외부 서버 없이 API 관측의 정보 경계와 종료 실패 전파를 확인한다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {assetProgress,checkWebRtcPackages,prepareSourceRegistryFixture,observeResolution,checkResolution,videoStarts,metadataShape,rejectedTrackerObservation,observeResponse,stopOwnedApi} from './managed_api_observations.mjs';

test('관측은 명시 실행에서만 순서와 공개 값을 남긴다', t => {
  const previous = process.env.MEDIA_SERVER_API_OBSERVATIONS;
  t.after(() => {
    if (previous === undefined) delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
    else process.env.MEDIA_SERVER_API_OBSERVATIONS = previous;
  });
  const output = t.mock.method(console,'log',() => {});
  const bytes = Buffer.from(JSON.stringify({items:[{sourceId:'2',enabled:false},{sourceId:'1'}],
    authorization:'PRIVATE',credentials:{id:'PRIVATE'},token:12,description:'PRIVATE'}));
  const record = () => observeResponse('POST','/session/PRIVATE?path=PRIVATE',403,bytes,{
    mime:'Application/JSON; boundary=PRIVATE',role:'development-off',
    request:JSON.stringify({sourceIds:['2','1'],dryRun:true,file:'PRIVATE',url:'PRIVATE',
      headers:{id:'PRIVATE'},description:'PRIVATE',credentials:{id:'PRIVATE'},candidate:'PRIVATE'}),
  });
  delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
  record();
  assert.equal(output.mock.callCount(),0);
  process.env.MEDIA_SERVER_API_OBSERVATIONS = '1';
  record();
  const text = output.mock.calls[0].arguments[0];
  assert(!text.includes('PRIVATE'));
  const row = JSON.parse(text);
  assert.deepEqual(row.observed,{items:[{sourceId:'2',enabled:false},{sourceId:'1'}]});
  assert.equal(row.status,403);
  assert.equal(row.mime,'application/json');
  assert.equal(row.role,'development-off');
  assert.deepEqual(row.request,{sourceIds:['2','1'],dryRun:true});
  assert.equal(row.length,bytes.length);
  assert.match(row.sha256,/^[a-f0-9]{64}$/);
});

test('자연스러운 정상 종료만 허용하고 강제 정리와 조기 종료를 거부한다', async () => {
  const child = (code,ignore) => Object.assign(new EventEmitter(),{
    exitCode:null,signalCode:null,signals:[],
    kill(signal) {
      this.signals.push(signal);
      if (ignore && signal === 'SIGTERM') return true;
      this.exitCode = code;
      this.signalCode = code === null ? signal : null;
      this.emit('exit',this.exitCode,this.signalCode);
      return true;
    },
  });
  await stopOwnedApi(child(0),[],1000);
  for (const code of [1,null]) await assert.rejects(stopOwnedApi(child(code),[],1000),/did not exit normally/);
  const early = child(0);
  early.exitCode = 0;
  await assert.rejects(stopOwnedApi(early,[],1000),/did not exit normally/);
  assert.deepEqual(early.signals,[]);
  const forced = child(0,true);
  await assert.rejects(stopOwnedApi(forced,[],5),/did not exit normally/);
  assert.deepEqual(forced.signals,['SIGTERM','SIGKILL']);
});

test('저장한 VA 규칙에서 tracker 조합만 바꾼 거부와 완전한 재조회를 대조한다',()=>{
  const prior={id:'812',priority:20,analysis:{classes:['person'],trackingPolicy:{tracker:'lite',reid:'off'}}};
  const changed=structuredClone(prior);
  changed.analysis.trackingPolicy={tracker:'none',reid:'assist'};
  const response={status:400,json:{error:'vaRule analysis.trackingPolicy.reid must be off when tracker is none'}};
  const check=(input,refused,after)=>rejectedTrackerObservation('812',prior,prior,input,refused,after);
  const record=check(changed,response,structuredClone(prior));
  assert.equal(record.priorSha256,record.readbackSha256);
  for(const input of [prior,{...changed,id:'813'},{...changed,priority:21}]) assert.throws(()=>check(input,response,prior));
  for(const after of [null,changed,{...prior,priority:30}]) assert.throws(()=>check(changed,response,after));
  for(const refused of [{...response,status:200},{status:400,json:{error:'other'}}]) {
    assert.throws(()=>check(changed,refused,prior));
  }
});

test('owned token fixture and retained POST original use separate roots', async t => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const {ensureAuthStoreExists, prepareSourceRegistryFixture, retainedPostPath} = await import('./managed_api_observations.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'owned-token-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const state = fs.mkdtempSync(path.join(root, 'state-'));
  const {usersFile:filePath,sourceFile,viewFile,eventFile} = prepareSourceRegistryFixture(state,['1','900000','999999']);
  assert.equal(filePath,path.join(state,'users.json'));
  assert.equal(JSON.parse(fs.readFileSync(sourceFile)).sources[0].enabled,false);
  assert.equal(JSON.parse(fs.readFileSync(viewFile)).views[0].sourceId,'900000');
  assert.deepEqual(fs.readFileSync(eventFile,'utf8').trim().split('\n').map(line=>JSON.parse(line).streamId),['1','900000','999999']);
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath)), {users:[], invites:[], accessRequests:[]});
  assert.equal(fs.statSync(filePath).mode & 0o777, 0o600);
  assert.throws(() => ensureAuthStoreExists({filePath, existed:false}), {code:'EEXIST'});
  const retained = retainedPostPath(state);
  assert.equal(fs.realpathSync(path.dirname(path.dirname(retained))), fs.realpathSync(root));
  assert.notEqual(fs.realpathSync(path.dirname(retained)), fs.realpathSync(state));
  assert.equal(fs.statSync(path.dirname(retained)).mode & 0o777, 0o700);
  assert.throws(() => retainedPostPath(state, path.join(state, 'original.json')));
  assert.throws(() => retainedPostPath(state, 'relative.json'));
  assert.equal(retainedPostPath(state, retained), retained);
  fs.writeFileSync(retained,'preserved first observation',{mode:0o600});
  assert.throws(() => retainedPostPath(state, retained), /already exists/);
  assert.equal(fs.readFileSync(retained,'utf8'),'preserved first observation');
});

test('wire metadata scans nested fields before projection and retains no values',()=>{
  const frame={tracks:[{label:'person'}],events:[],schema:'test'};
  assert.deepEqual(metadataShape(frame),{keys:['events','schema','tracks'],forbidden:0,invalid:true});
  const valid={...frame,streamId:'sample',channelId:'1',profileKey:'1',frameId:5,timestampMs:1000,pts:33};
  assert.equal(metadataShape(valid).invalid,false);
  for(const extra of [{vlmObservation:{}},{vlm_observations:[]},{schema:'media-server.vlm-observation.v1'},
    {type:'media-server.ops.vlm-review-action-state.v1'}]){
    assert(metadataShape({...valid,events:[{nested:[extra]}]}).forbidden>0);
  }
  assert.equal(metadataShape({...valid,tracks:[{label:'vlm'}]}).forbidden,0);
  for(const k of ['streamId','profileKey','channelId','events','frameId','pts','timestampMs'])
    assert.equal(metadataShape({...valid,[k]:null}).invalid,true);
  frame.tracks.push({headers:{authorization:'Bearer offline'},body:'<script>test</script>'});
  assert.deepEqual(metadataShape(frame),{keys:['events','schema','tracks'],forbidden:2,invalid:true});
});

test('제품 시작 순서와 중복을 보존하고 트랙 없는 타 세션은 사용할 수 없다',()=>{
  const row=(id,track)=>'[webrtc-egress] start session='+id+' video_track='+track+' audio_track=';
  const data=Buffer.from(['unrelated',row('s1','video1'),row('s2',''),row('s3','video1'),row('s1','video1')].join('\n'));
  const tracks=videoStarts(data);
  assert.equal(tracks.length,3);
  assert.deepEqual(tracks[0],tracks[2]);
  assert.equal(tracks[0].track,tracks[1].track);
  assert.notEqual(tracks[0].session,tracks[1].session);
  assert(!JSON.stringify(tracks).includes('video1'));
});

test('해결과 재개는 같은 격리 사건에 순서대로 기록하고 응답과 재조회를 대조한다',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'review-lifecycle-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const {eventFile}=prepareSourceRegistryFixture(directory,['1','900000','999999']);
  const log=path.join(directory,'.media_server.event_reviews.jsonl');
  const eventId=JSON.parse(fs.readFileSync(eventFile,'utf8').split('\n')[0]).eventId;
  const requests=[];
  function record(status,reason,transition,note,closedAtMs,reopenedAtMs) {
    return {eventId,present:status!=='open',schema:'media-server.ops.event-review-state.v1',
      resolutionStatus:status,resolutionReason:reason,resolutionTransition:transition,resolutionNote:note,
      resolutionClosedAtMs:closedAtMs,resolutionReopenedAtMs:reopenedAtMs,
      resolution:{schema:'media-server.ops.resolution-state.v1',status,reason,transition,note,closedAtMs,reopenedAtMs,
        closeReopenLifecycle:{canClose:status!=='resolved',canReopen:status!=='open',reasonRequired:true,
          resolutionTransition:transition},
        contract:{persistent:true,separateFromEventRecords:true,separateFromEventPostPayload:true,
          eventPostPayloadChanged:false,viewerClientExposureAdded:false}}};
  }
  let current=record('open','unreviewed','none','',0,0);
  function inbox(){
    const queue=['1','900000','999999'].map(sourceId=>{
      const id='source-proof-'+sourceId;
      const state=sourceId==='1'?current:record('open','unreviewed','none','',0,0);
      const {resolutionStatus,resolutionReason,resolutionTransition,resolution}=state;
      const closed=resolutionStatus==='resolved',open=resolutionStatus==='open';
      const reviewStatus=open?'new':'reviewing',queueStatus=open?'needs-resolution':closed?'closed':'reopened';
      const sourceHealthStatus=sourceId==='999999'?'not-registered':'offline';
      return {eventId:id,sourceId,resolutionState:resolution,operatorResolutionFlow:{
        assignmentTarget:'operator-triage',assignmentFlowStatus:'triage-lane',operatorNotePresent:false,
        resolutionNotePresent:!open,resolutionStatus,resolutionReason,resolutionTransition,
        closeActionAvailable:!closed,reopenActionAvailable:!open,auditTrailRequired:true},
        resolutionSearchMetrics:{eventId:id,sourceId,eventType:'intrusion-dwell',ruleId:'not-available',
          reviewStatus,queueStatus,resolutionStatus,resolutionReason,eventTimeMs:800,sourceHealthStatus,
          readyForApproval:false,sourceRecheckRequired:true,reviewRequired:true,
          classification:'unclassified',evidenceConfidence:'low',aiQualityBadge:'uncertain',actionReadinessStatus:'needs-evidence-bundle',
          filterTokens:['event:intrusion-dwell','source:'+sourceId,'rule:not-available','queue:'+queueStatus,
            'resolution:'+resolutionStatus,'reason:'+resolutionReason,'review:'+reviewStatus,'classification:unclassified',
            'evidence:low','source-health:'+sourceHealthStatus,'ai-quality:uncertain','action-readiness:needs-evidence-bundle'],
          savedViewMatches:closed?['source-recheck','review-required']:['open-resolution','source-recheck','review-required'],
          savedViewWritePerformed:false,eventPostPayloadChanged:false,viewerClientExposureAdded:false}};
    });
    const closed=current.resolutionStatus==='resolved';
    return {unifiedResolutionWorkspace:{resolutionQueue:queue,itemCount:3,selectedDetail:queue[0],resolutionTimeline:[queue[0]],
      resolutionSearchMetricsSummary:{itemCount:3,operationsMetricSummary:{matchedQueueCount:3,
        openResolutionCount:closed?2:3,closedResolutionCount:closed?1:0,metricWritePerformed:false}}}};
  }
  const request=async(method,route,input)=>{
    if(route==='/ops/api/events/reviews'){assert.equal(method,'GET');return inbox();}
    assert.equal(route,'/ops/api/events/reviews/source-proof-1');
    requests.push(method);
    if(method==='GET')return {records:[{event:{eventId},review:structuredClone(current)}]};
    assert.equal(method,'PUT');
    const closing=requests.length===2;
    current=closing?record('resolved','operator-confirmed','close','fixture-close',111,0):
      record('reopened','manual-reopen','reopen','fixture-reopen',111,222);
    assert.deepEqual(input,{resolutionStatus:current.resolutionStatus,resolutionReason:current.resolutionReason,
      resolutionTransition:current.resolutionTransition,resolutionNote:current.resolutionNote});
    fs.appendFileSync(log,JSON.stringify(current)+'\n');
    return {persistent:true,review:current};
  };
  const original=process.env.MEDIA_SERVER_API_OBSERVATIONS;
  const logOutput=t.mock.method(console,'log',()=>{});
  let result;
  try{
    process.env.MEDIA_SERVER_API_OBSERVATIONS='1';
    result=await observeResolution({eventFile,request:async(method,route,input)=>{
      const reply=await request(method,route,input);
      observeResponse(method,route,200,JSON.stringify(reply),{role:'admin',request:JSON.stringify(input)});
      return reply;
    }});
  }finally{
    logOutput.mock.restore();
    if(original===undefined)delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
    else process.env.MEDIA_SERVER_API_OBSERVATIONS=original;
  }
  const messages=logOutput.mock.calls.map(c=>JSON.parse(c.arguments[0]));
  const calls=messages.filter(row=>row.route===result.route);
  for(const [i,step] of result.steps.entries()){
    const write=calls[2*i+1],read=calls[2*i+2];
    assert.deepEqual(write.request,step.input);
    assert.equal(write.observed.review.resolutionNote,step.input.resolutionNote);
    assert.equal(read.observed.records[0].review.resolutionStatus,step.input.resolutionStatus);
  }
  const {verificationGateCommand,digest,compareChecks,definitionsFile,readMeasurement}=await import('./current_feature_registry.mjs');
  const def=JSON.parse(fs.readFileSync(definitionsFile)).features.find(d=>d.id==='EVT-063');
  const source='feature-gates-54-ops-source-registry-api.log',contract='feature-gates-151-v320-resolution-state-contract.log';
  const baseline={method:'GET',role:'admin',status:200,route:'/ops/api/events/reviews',
    observed:{unifiedResolutionWorkspace:{selectedDetail:{resolutionState:calls[0].observed.records[0].review.resolution}}}};
  const contractLog=execFileSync(process.execPath,['scripts/internal/verify_v320_resolution_state_contract.mjs']);
  const compare=(messages,kind)=>{
    const log=Buffer.from([baseline,...messages,{resolutionLifecycle:result}].map(v=>JSON.stringify(v)).join('\n'));
    const transcript=kind==='missing'?Buffer.from(contractLog.toString().replace(/^\[pass\].*\n/m,'')):contractLog;
    const get=file=>file===source?log:transcript;
    const map=new Map([source,contract].map(file=>[file,digest(get(file))]));
    const stage={id:'feature-gates',checks:[source,contract].map(file=>{
      const id=file.split('-').slice(3).join('-').replace(/\.log$/,'');
      return {id,logPath:file,status:'PASS',exitCode:0,actualExitCode:0,command:verificationGateCommand(id)};
    })};
    const ref=(first,last=first,file=source)=>({file,lines:[first,last],sha256:map.get(file)});
    const fact=(...sources)=>({sources,observed:JSON.stringify(sources.map(s=>readMeasurement(get,s)))});
    const checks={normal:fact(ref(1),ref(2,10),ref(1,transcript.toString().trimEnd().split('\n').length,contract)),error:fact(ref(kind==='wrong'?3:2)),boundary:fact(ref(10))};
    compareChecks(get,map,{featureId:def.id,checks},{area:'stabilization',raw:JSON.stringify({stages:[stage]})},def);
  };
  compare(messages);
  assert.throws(()=>compare(messages,'missing'),/incident assertions differ/);
  assert.throws(()=>compare(messages,'wrong'),/wrong resolution condition/);
  for(const [change,error] of [
    [r=>r[5].role='viewer',/wrong resolution call/],
    [r=>r[2].request.resolutionReason='manual-reopen',/different resolution input/],
    [r=>r[6].observed.records[0].review.resolutionStatus='resolved',/different review response/],
    [r=>r.splice(3,1,r[2]),/incomplete review readback/],
    [r=>r[4]=r[1],/wrong resolution list observation/],
    [r=>r[7].observed.unifiedResolutionWorkspace.resolutionQueue[1].sourceId='1',/wrong resolution list projection/],
  ]){
    const bad=structuredClone(messages);
    change(bad);
    assert.throws(()=>compare(bad),error);
  }
  assert.deepEqual(requests,['GET','PUT','GET','PUT','GET']);
  checkResolution(JSON.parse(JSON.stringify(result)));
  for(const [change,error] of [
    [m=>m.steps.reverse(),/invalid transition times|wrong review operation/],
    [m=>m.open.resolutionStatus='resolved',/wrong persisted state/],
    [m=>m.steps[0].readback.eventId='source-proof-999999',/readback differs/],
    [m=>m.steps[1].response.resolutionReason='operator-confirmed',/response differs/],
    [m=>m.steps[1].eventSha256='0'.repeat(64),/event store changed/],
    [m=>m.steps.pop(),/missing actual resolution/],
    [m=>m.windows.pop(),/missing resolution lists/],
    [m=>m.windows[1].rows[1].filters=m.windows[1].rows[0].filters,/wrong search filters/],
    [m=>m.windows[1].rows[2].assigned=digest('wrong'),/assignment changed/],
    [m=>m.windows[1].rows[1].eventTimeMs++,/other incident changed/],
    [m=>m.windows[2].totals[3]--,/wrong resolution totals/],
    [m=>m.windows[2].rows[0].views=m.windows[1].rows[0].views,/wrong resolution saved views/],
    [m=>m.windows[2].rows[0].writes[0]=true,/unexpected resolution effect/],
  ]){
    const broken=structuredClone(result);
    change(broken);
    assert.throws(()=>checkResolution(broken),error);
  }
  await assert.rejects(observeResolution({eventFile,request}),/review fixture already used/);
  assert.equal(requests.length,5);
  // 바꾸지 않은 사건의 값과 그 값에서 나온 검색 토큰을 함께 잘못 바꾸는 경우.
  const other=fs.mkdtempSync(path.join(directory,'other-'));
  const fixture=prepareSourceRegistryFixture(other,['1','900000','999999']);
  current=record('open','unreviewed','none','',0,0);
  await assert.rejects(observeResolution({eventFile:fixture.eventFile,request:async(method,route,input)=>{
    if(method==='PUT'){
      current=input.resolutionStatus==='resolved'?record('resolved','operator-confirmed','close','fixture-close',111,0):
        record('reopened','manual-reopen','reopen','fixture-reopen',111,222);
      fs.appendFileSync(path.join(other,'.media_server.event_reviews.jsonl'),JSON.stringify(current)+'\n');
      return {persistent:true,review:current};
    }
    if(route.endsWith('/'+eventId))return {records:[{event:{eventId},review:current}]};
    const reply=inbox();
    if(current.resolutionStatus==='resolved'){
      const m=reply.unifiedResolutionWorkspace.resolutionQueue[1].resolutionSearchMetrics;
      m.classification='true-positive';
      m.filterTokens[7]='classification:true-positive';
    }
    return reply;
  }}),/wrong search classification/);
});

test('WebRTC requires both generic and private GStreamer package selections',()=>{
  const cmake=fs.readFileSync('CMakeLists.txt','utf8');
  assert.equal(checkWebRtcPackages(cmake),true);
  for(const [token,wrong] of [['gstreamer-webrtc-1.0','gstreamer-webrtc-1.00'],['>=1.28','>=1.27'],
    ['=1.28.1','>=1.28.1'],['${package}${gst_version}','${package}'],['NO_CMAKE_PATH',''],
    ['IMPORTED_TARGET ${gst_requirements}','IMPORTED_TARGET gstreamer-1.0']]){
    assert.throws(()=>checkWebRtcPackages(cmake.replace(token,wrong)+'\n# '+token));
  }
});

test('메타데이터 메시지 순번만 전진하면 같은 프레임을 사용하지 않는다',()=>{
  const before={frameId:4,pts:13000000,sequence:16};
  assert(!assetProgress(before,{...before,sequence:19}));
  assert(assetProgress(before,{frameId:5,pts:14000000,sequence:20}));
  for(const change of [{pts:5},{sequence:15},{frameId:3},{pts:null},{frameId:5}])
    assert.throws(()=>assetProgress(before,{...before,...change}));
});
