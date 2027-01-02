// 파일 용도: 격리 이벤트의 실제 미디어, 원본 참조, 검토 저장과 역할 변경을 브라우저에서 대조한다.
import assert from 'node:assert/strict';
import {appendedReview,incidentStates} from '../../scripts/internal/v390_ui_completion_oracle_lib.mjs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {prepareRecordingInput as seedRecording} from './search_detail_browser.mjs';
import {eventually,observeStart,released as releasedLiveMedia,releasedSubscriptions,selectedPair} from './live_browser.mjs';
import {parseClient} from '../../scripts/internal/rtsp_lifecycle_gate.mjs';
import {consoleAppearance} from './ui_observation.mjs';

const read = file => JSON.parse(fs.readFileSync(file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cases = read(new URL('events_cases.json', import.meta.url));
const media = '/ops/api/events/media';
const files = '/ops/api/recordings/event-files';
const reviews = '/ops/api/events/reviews';
const original = input => '/ops/api/recordings/media/' + input.segment;
const snapshotRoots=new WeakMap();
const row = id => 'button[data-open-event="desk-' + id + '"]';
const preview = '#eventPreview img, #eventPreview video';
const write = (file,data) => fs.writeFileSync(file,data,{flag:'wx',mode:0o600});
const identity = input => ({eventId:'desk-both',channelId:'9001',updateTime:String(input.anchor + 1000)});

const reviewPostSchema = 'media-server.va.event.v1';
const reviewPostShape = 'a746b8c23e8966df900f5c43c5eef3c94d9b59611142d1e9df8486f086b55aa0';
const reviewPostRuleId = '9761';
const reviewDataRuleId = '9762';
const reviewPresenceRule = () => ({priority:100,enabled:true,match:{sourceKind:'file'},analysis:{classes:['person']},
  event:{type:'presence',minConfidence:0.25,region:{type:'polygon',
    points:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]}}});
const reviewPostFile = 'imports/va_tracking_event_1280x720_30fps_h264.mp4';
const reviewPostPath = '/review-event-post';
export const reviewPostFields = /^(?:incidentId|incidentStatus|incidentWorkflow|actionTarget|note|correctedFeatureLabel|featureAliases|reanalysisRequested|reanalysisReason|passwordHash|passwordHistory|tokenHash|dryRun|payloadPreviews?|attempts|externalDeliveryPerformed|eventPostPayloadChanged|deliveryAttemptLog|runtimeTrend|sparkline|dashRuntimeTrendSparkline)$/i;

export function assertReviewEventTransport(value, privateValues) {
  if (typeof value === 'string') {
    assert(!privateValues.some(secret => value.toLowerCase().includes(secret.toLowerCase())), 'review value sent in event transport');
  } else if (value && typeof value === 'object') {
    for (const [key,field] of Object.entries(value)) {
      assert(!reviewPostFields.test(key),'review field sent in event transport');
      assertReviewEventTransport(field,privateValues);
    }
  }
}

export function verifyReviewEventWire(bytes, privateValues) {
  const payload = JSON.parse(bytes);
  assertReviewEventTransport(payload,privateValues);
  const shape = (value, field) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key,shape(value[key],key)]));
    }
    if (typeof value === 'number') {
      assert(Number.isFinite(value));
      return !['confidence','x','y','width','height'].includes(field) && Number.isInteger(value) ? 'integer' : 'number';
    }
    assert(['boolean','string'].includes(typeof value), 'unexpected event POST value');
    return typeof value;
  };
  assert.equal(hash(JSON.stringify(shape(payload))),reviewPostShape,'event POST shape differs');
  assert.equal(payload.schema,reviewPostSchema);
  assert.match(payload.eventId,/^evt_\d+_\d+$/);
  assert.equal(payload.timestamp,new Date(payload.timestampMs).toISOString());
  assert.equal(payload.rule.id,reviewPostRuleId);
  assert.deepEqual(payload.action.post,{enabled:true,method:'POST',payloadFormat:reviewPostSchema});
  return payload;
}

export function verifyReviewMetadataTranscript(samples,{transport,sourceKey,privateValues,ruleId,tapId}) {
  const dataChannel = transport === 'datachannel';
  const schema = dataChannel ? 'media-server.webrtc.va-metadata.v1' : 'media-server.va.runtime-metadata.v1';
  assert(['sse','ws','datachannel'].includes(transport));
  assert(Array.isArray(samples) && samples.length >= 2 && samples.length <= 16,'empty or unbounded metadata transcript');
  let prior = -1, priorPts, sequence=0;
  const fresh=[];
  let eventObserved = false;
  const frames = samples.map((text,index) => {
    assert(typeof text === 'string' && Buffer.byteLength(text) <= 65536,'metadata frame byte bound');
    let body;
    try { body = JSON.parse(text); }
    catch { throw Error('invalid metadata JSON frame'); }
    assertReviewEventTransport(body,privateValues);
    assert(body.schema === schema,'unexpected metadata schema');
    const missing=dataChannel && body.syncStatus==='missing';
    if (dataChannel) {
      assert(typeof tapId==='string' && tapId && Number.isSafeInteger(body.metadataSequence) &&
        body.metadataSequence>sequence && ['missing','exact','near','fallback-latest'].includes(body.syncStatus));
      sequence=body.metadataSequence;
    }
    assert(body.streamId === (missing?tapId:sourceKey),'metadata frame belongs to another source');
    if (!dataChannel) {
      assert(body.source?.key === sourceKey && body.source?.sourceKind === 'file','tap metadata source differs');
      assert(Array.isArray(body.scenarios));
    }
    assert(Number.isSafeInteger(body.frameId) && body.frameId >= 0 && Number.isSafeInteger(body.pts) && body.pts >= 0);
    assert.equal(body.timestampMs,Math.trunc(body.pts/1000000));
    assert(Array.isArray(body.events) && Array.isArray(body.tracks));
    // 대기·같은 분석 프레임의 재전송도 원문과 비노출 검사를 유지하되 진척으로 세지 않는다.
    const repeated=dataChannel && !missing && body.frameId===prior && body.pts===priorPts;
    if (missing) {
      assert(body.frameId===0 && body.channelId===tapId && !body.events.length && !body.tracks.length &&
        body.analysisPtsMs===0 && body.syncDeltaMs===0);
    } else if (!repeated) {
      assert(body.frameId>prior,'metadata frame regressed or changed timestamp');
      fresh.push(index);
      prior=body.frameId;
      priorPts=body.pts;
    }
    if (ruleId) {
      for (const event of body.events.filter(event => event.ruleId === ruleId)) {
        // Runtime metadata는 별도 EventRecord/POST ID를 발급하지 않는다. 식별자는 원문대로 남긴다.
        assert(event.eventType === 'presence' && event.className === 'person' && event.classId===0 &&
          typeof event.eventId === 'string' && ['start','update','confirmed','cooldown','end','emitted'].includes(event.status) &&
          Number.isSafeInteger(event.trackId) && Number.isFinite(event.confidence) && event.confidence >= 0.25,
        'owned metadata event identity differs');
        if (!repeated) eventObserved = true;
      }
    }
    return {frameId:body.frameId,pts:body.pts,events:body.events.length,sha256:hash(text),
      bodyBase64:Buffer.from(text).toString('base64')};
  });
  assert(fresh.length>=2,'metadata lacks two distinct frames');
  if (ruleId) assert(eventObserved,'owned event absent from live metadata');
  return {transport,schema,sourceKeySha256:hash(sourceKey),frames,fresh,eventObserved};
}

const reviewMetadataQuery = 'intervalMs=100&streamMaxDurationMs=6000';
const sideChannels = status => status.webrtcHttp.metadataSideChannel;
const noSideChannels = {activeSseClients:0,activeWebSocketClients:0};

export async function observeReviewTapMetadata(admin,viewer,runtime,{tapId,sourceKey,privateValues,during}) {
  assert.match(tapId,/^[a-zA-Z0-9_-]+$/);
  assert.equal(new URL(admin.url()).origin,runtime.httpBase);
  const sse = '/lab/analysis/taps/'+tapId+'/metadata/stream?'+reviewMetadataQuery;
  const ws = '/ws/va-metadata?tapId='+tapId+'&'+reviewMetadataQuery;
  const denied = [];
  for (const route of [sse,ws]) {
    const response = await viewer.request.get(runtime.httpBase+route,{maxRedirects:0,timeout:2500});
    assert.equal(response.status(),403);
    const bytes = await response.body();
    assertReviewEventTransport(JSON.parse(bytes),privateValues);
    denied.push({path:new URL(response.url()).pathname,status:403,sha256:hash(bytes)});
  }
  const read = async () => {
    const response = await admin.request.get(runtime.httpBase+'/ops/api/runtime/status',{maxRedirects:0,timeout:2500});
    assert.equal(response.status(),200);
    return sideChannels(await response.json());
  };
  assert.deepEqual(await read(),noSideChannels);
  let observed, failure, returned;
  try {
    // 이미 열린 두 구독을 유지한 상태에서 원래 operator 세션으로 호출한다.
    if(during)await admin.exposeFunction('__reviewInterval',during);
    observed = await admin.evaluate(async ({sse,ws,ruleId,measure}) => {
      const source = new EventSource(sse);
      const target = new URL(ws,location.origin);
      target.protocol = 'ws:';
      const socket = new WebSocket(target);
      const frames = {sse:[],ws:[]};
      let fail = false;
      const capture = (kind,event) => {
        if (typeof event.data !== 'string' || event.data.length > 65536 || frames[kind].length >= 16) { fail = true; return; }
        frames[kind].push(event.data);
      };
      source.addEventListener('metadata',event => capture('sse',event));
      source.addEventListener('error',() => { fail = true; });
      socket.addEventListener('message',event => capture('ws',event));
      socket.addEventListener('error',() => { fail = true; });
      const eligible = samples => samples.length >= 2 && samples.some(text => {
        try { return JSON.parse(text).events?.some(event => event.ruleId === ruleId); }
        catch { throw Error('invalid live metadata frame'); }
      });
      try {
        const end = performance.now()+5000;
        while (performance.now() < end && !fail) {
          if (eligible(frames.sse) && eligible(frames.ws)) {
            const response = await fetch('/ops/api/runtime/status',{redirect:'error',signal:AbortSignal.timeout(1500)});
            if (response.status !== 200) throw Error('metadata activity HTTP status');
            const active = (await response.json()).webrtcHttp.metadataSideChannel;
            if (active.activeSseClients === 1 && active.activeWebSocketClients === 1) {
              if(!measure)return {frames,active};
              const counts=()=>({sse:frames.sse.length,ws:frames.ws.length});
              const start=counts();
              await window.__reviewInterval();
              const finish=counts();
              while(performance.now()<end && !fail && (frames.sse.length<=finish.sse || frames.ws.length<=finish.ws))
                await new Promise(resolve=>setTimeout(resolve,25));
              if(fail || source.readyState!==EventSource.OPEN || socket.readyState!==WebSocket.OPEN ||
                 frames.sse.length<=finish.sse || frames.ws.length<=finish.ws)throw Error('live transport interval lost');
              return {frames,active,start,finish};
            }
          }
          await new Promise(resolve => setTimeout(resolve,50));
        }
        throw Error('owned SSE and WS event frames were not observed');
      } finally { source.close(); socket.close(); }
    },{sse,ws,ruleId:during?reviewDataRuleId:reviewPostRuleId,measure:Boolean(during)});
  } catch (error) { failure = error; }
  try {
    returned = await eventually(async () => {
      const value = await read();
      return value.activeSseClients === 0 && value.activeWebSocketClients === 0 && value;
    },'owned SSE and WS clients did not return');
  } catch (error) {
    if (failure) throw new AggregateError([failure,error],'SSE and WS observation and cleanup',{cause:failure});
    throw error;
  }
  if (failure) throw failure;
  const ruleId=during?reviewDataRuleId:reviewPostRuleId;
  return {denied,active:observed.active,returned,...(during?{start:observed.start,finish:observed.finish}:{}),
    sse:verifyReviewMetadataTranscript(observed.frames.sse,{transport:'sse',sourceKey,privateValues,ruleId}),
    ws:verifyReviewMetadataTranscript(observed.frames.ws,{transport:'ws',sourceKey,privateValues,ruleId})};
}

export function installReviewDataChannelObservation({privateValues,forbidden}) {
  const privateKey=new RegExp(forbidden,'i');
  const permitted=value=>typeof value==='string'
    ? !privateValues.some(marker=>value.toLowerCase().includes(marker.toLowerCase()))
    : !value || typeof value!=='object' || Object.entries(value).every(([key,field])=>!privateKey.test(key) && permitted(field));
  const original = RTCPeerConnection.prototype.setRemoteDescription;
  const peers = new WeakMap();
  Object.defineProperty(window,'__reviewDataChannels',{value:peers});
  RTCPeerConnection.prototype.setRemoteDescription = function(...args) {
    if (!peers.has(this)) {
      const channels = [];
      peers.set(this,channels);
      this.addEventListener('datachannel',({channel}) => {
        const samples = [];
        const observation = {label:channel.label,samples,opened:channel.readyState === 'open',invalid:false};
        channels.push(observation);
        channel.addEventListener('open',() => { observation.opened = true; });
        channel.addEventListener('close',()=>{observation.closed=true;});
        channel.addEventListener('message',event => {
          if (typeof event.data !== 'string' || event.data.length > 65536) { observation.invalid = true; return; }
          try {
            const frame=JSON.parse(event.data);
            if (!Array.isArray(frame.events) || !permitted(frame)) throw Error('invalid metadata');
            if(observation.interval){
              if(observation.interval.length>=16)throw Error('transport interval overflow');
              observation.interval.push(event.data);
            }
            if (observation.matched) return;
            if (samples.length===16) samples.shift();
            samples.push(event.data);
            const ids=new Set();
            let owned=false;
            for (const text of samples) {
              const row=JSON.parse(text);
              if (row.syncStatus==='missing' || ids.has(row.frameId)) continue;
              ids.add(row.frameId);
              if (row.events.some(e=>e.ruleId==='9762')) owned=true;
            }
            observation.matched=owned && ids.size>=2;
          } catch { observation.invalid=true; }
        });
      });
    }
    return Reflect.apply(original,this,args);
  };
}

// WebRTC도 실제 규칙 사건을 보내야 한다. 이 규칙은 POST를 켜지 않아 수신기 거래와 섞이지 않는다.
// RTSP 파괴 카운터와 마지막 스트림의 유휴 만료를 같은 종료 시점으로 간주하지 않는다.
const logical = ['activeSessions','resourceActiveSessions','activeAnalysisTaps','httpEgressSessions',
  'clientSessionAliases','whipPublishSessions','activePublishSources','activeMetadataClients'];
const streams = ['resourceActiveStreams','registryActiveStreams'];
export function reviewReturnFields(sample) {
  assert(Number.isFinite(sample.elapsedMs) && sample.elapsedMs>=0 && typeof sample.idle==='boolean');
  for (const key of [...logical,...streams]) assert(Number.isSafeInteger(sample[key]) && sample[key]>=0,key);
  const busy = logical.filter(key=>sample[key]!==0);
  const remaining = streams.filter(key=>sample[key]!==0);
  if (!sample.idle) remaining.push('idle');
  return {busy,remaining};
}

export function verifyReviewReturn(proof,owner) {
  assert.equal(proof.owner,owner);
  assert(proof.samples.length>0);
  let last=-1, logicalAt=null, idleAt=null;
  for(const sample of proof.samples) {
    assert(sample.elapsedMs>last && idleAt===null && sample.elapsedMs<=12000);
    last=sample.elapsedMs;
    const {busy,remaining}=reviewReturnFields(sample);
    if(busy.length)assert(logicalAt===null && last<9000);
    else if(logicalAt===null){assert(last<=9000);logicalAt=last;}
    if(!remaining.length && !busy.length)idleAt=last;
  }
  assert(logicalAt!==null && idleAt!==null);
  assert.deepEqual([proof.logicalAt,proof.idleAt],[logicalAt,idleAt]);
}

// LAB과 장시간 부하의 선행 세션 종료를 같은 서버의 누적 카운터와 함께 읽는다.
const handoffCounters=['sharedStreamSubscriberAddedCount','sharedStreamSubscriberRemovedCount',
  'analysisTapCreatedCount','analysisTapAttachedCount','analysisTapDetachedCount'];
export function verifyHandoff(proof,owner,pid,base,invocation) {
  assert(proof,'missing media handoff');
  verifyReviewReturn(proof,owner);
  assert(pid>1 && Number.isSafeInteger(pid) && proof.pid===pid && proof.httpBase===base &&
    proof.invocation===invocation && proof.path==='/lab/runtime/status' &&
    Number.isSafeInteger(proof.idleGraceMs) && proof.idleGraceMs>=0,'foreign handoff');
  let previous;
  for(const sample of proof.samples){
    const {activity}=sample;
    assert(/^[a-f0-9]{64}$/.test(sample.sha256) && sample.pid===pid && sample.http===200);
    for(const key of handoffCounters){
      assert(Number.isSafeInteger(activity[key]) && activity[key]>=(previous?.activity[key]??0),key);
    }
    assert(activity.analysisTapDetachedCount<=activity.analysisTapAttachedCount &&
      activity.sharedStreamSubscriberRemovedCount<=activity.sharedStreamSubscriberAddedCount,'foreign detach');
    if(previous){
      for(const key of [...logical,...streams,'dataChannels'])assert(sample[key]<=previous[key],'reactivated '+key);
      for(const key of ['sharedStreamSubscriberAddedCount','analysisTapCreatedCount','analysisTapAttachedCount'])
        assert.equal(activity[key],previous.activity[key],'new media during return');
    }
    assert(Number.isSafeInteger(sample.dataChannels) && sample.dataChannels>=0);
    if(sample.elapsedMs>=proof.logicalAt)assert.equal(sample.dataChannels,0);
    previous=sample;
  }
  assert.equal(previous.activity.sharedStreamSubscriberAddedCount,previous.activity.sharedStreamSubscriberRemovedCount,
    'unreturned stream subscription');
  assert.equal(previous.activity.analysisTapAttachedCount,previous.activity.analysisTapDetachedCount,
    'unreturned analysis tap');
  return proof;
}

export async function observeHandoff(owner,pid,httpBase,invocation,releaseNs,alive,report) {
  const route='/lab/runtime/status';
  const start=performance.now()-Number(process.hrtime.bigint()-releaseNs)/1e6;
  const identity={owner,path:route,pid,httpBase,invocation,
    idleGraceMs:Number(process.env.MEDIA_SERVER_IDLE_GRACE_MS??10000)};
  let partial;
  const status=async()=>{
    assert(alive() && /^http:\/\/127\.0\.0\.1:\d+$/.test(httpBase),'lost server generation');
    const remaining=Math.ceil(12000-(performance.now()-start));
    assert(remaining>0,'expired media return');
    const response=await fetch(httpBase+route,{redirect:'error',signal:AbortSignal.timeout(remaining)});
    partial={pid,http:response.status,elapsedMs:performance.now()-start};
    const raw=Buffer.from(await response.arrayBuffer());
    partial.sha256=createHash('sha256').update(raw).digest('hex');
    const value=JSON.parse(raw);
    const life=value.sourceLifecycle, http=value.webrtcHttp, side=http?.metadataSideChannel;
    const channels=http?.metadataDataChannel?.sessions;
    const fields=(src,keys)=>Object.fromEntries(keys.filter(k=>Number.isSafeInteger(src?.[k])).map(k=>[k,src[k]]));
    Object.assign(partial,fields(life,[...logical,...streams]),{
      idle:typeof life?.idle==='boolean'?life.idle:null,activity:fields(value.debugCounters,handoffCounters),
      dataChannels:Array.isArray(channels)?channels.length:null});
    assert(alive() && response.status===200 && value.ok===true && Array.isArray(channels));
    for(const key of ['activeSessions','resourceActiveSessions','activeAnalysisTaps',...streams])
      assert.equal(life[key],value.sessionManager[key]);
    assert.equal(life.httpEgressSessions,http.egressSessions);
    assert.equal(life.whipPublishSessions,http.publishSessions);
    assert.equal(life.activeMetadataClients,side.activeSseClients+side.activeWebSocketClients);
    value.returnEvidence=partial;
    partial=undefined;
    return value;
  };
  const diagnostic=(phase,proof)=>report(phase,{...identity,...proof,partial});
  const proof=await observeReturn(status,start,owner,diagnostic);
  try {
    return verifyHandoff({...identity,...proof},owner,pid,httpBase,invocation);
  } catch(error) {
    diagnostic('lifecycle-'+owner,proof);
    throw error;
  }
}

async function observeReturn(status,start,owner,report) {
  const proof={owner,samples:[],logicalAt:null,idleAt:null};
  let pending=['status'];
  try {
    return await eventually(async()=>{
      const value=await status();
      const sample={...value.returnEvidence,elapsedMs:performance.now()-start,idle:value.sourceLifecycle.idle};
      for(const key of [...logical,...streams])sample[key]=value.sourceLifecycle[key];
      proof.samples.push(sample);
      const {busy,remaining}=reviewReturnFields(sample);
      pending=[...busy,...remaining];
      if(!busy.length && proof.logicalAt===null)proof.logicalAt=sample.elapsedMs;
      if(proof.logicalAt!==null && busy.length)throw Error('session recreated after return');
      if((proof.logicalAt??sample.elapsedMs)>9000 || sample.elapsedMs>12000)throw Error('media return deadline');
      if(pending.length)return false;
      proof.idleAt=sample.elapsedMs;
      verifyReviewReturn(proof,owner);
      return proof;
    },'owned media not returned',Math.max(0,12000-(performance.now()-start)));
  } catch(error) {
    try{report('lifecycle-'+owner,{...proof,pending,elapsedMs:performance.now()-start});}
    catch(write){throw new AggregateError([error,write],'lifecycle and journal failed',{cause:error});}
    throw error;
  }
}

// 종료 판독은 끝까지 기다리되 실패 순서는 작업 배열의 순서가 아니라 실제 거부가 도착한 때에 기록한다.
export async function collectReturns(tasks,errors) {
  return Promise.all(tasks.map(task=>Promise.resolve(task).catch(error=>{errors.push(error);return null;})));
}

export async function observeReviewWebRtc(page,runtime,view,sourceKey,privateValues,phase,report,interval) {
  const endpoint=runtime.httpBase+'/lab/analysis/rules/'+reviewDataRuleId;
  const journal=[];
  const query=async (method,expected,data)=>{
    const response=await page.request.fetch(endpoint,{method,data,timeout:2500,maxRedirects:0});
    const raw=await response.body();
    journal.push({method,status:response.status(),sha256:hash(raw)});
    assert.equal(response.status(),expected);
    return JSON.parse(raw);
  };
  await query('GET',404);
  const created=await query('PUT',200,{...reviewPresenceRule(),id:reviewDataRuleId});
  assert(created.status==='created' && created.rule.id===reviewDataRuleId);
  const errors=[];
  let observed;
  try {
    assert(created.rule.eventActions?.post?.enabled!==true);
    observed=await readReviewWebRtc(page,runtime,view,sourceKey,privateValues,phase,report,interval);
  } catch(error) {errors.push(error);}
  try {
    assert.deepEqual((await query('GET',200)).rule,created.rule);
    assert.equal((await query('DELETE',200)).deleted,reviewDataRuleId);
    await query('GET',404);
  } catch(error) {errors.push(error);}
  if(errors.length) throw new AggregateError(errors,'review media observation or cleanup failed',{cause:errors[0]});
  return {...observed,ruleId:reviewDataRuleId,journal};
}

async function readReviewWebRtc(page,runtime,view,sourceKey,privateValues,phase,report,interval) {
  assert.match(view,/^[1-9]\d*$/);
  const context = page.context();
  const base = runtime.httpBase;
  const status = async () => {
    const response = await context.request.get(base+'/ops/api/runtime/status',{maxRedirects:0,timeout:2500});
    assert.equal(response.status(),200);
    return response.json();
  };
  const before = (await status()).sourceLifecycle;
  const entry=reviewReturnFields({...before,elapsedMs:0});
  if(entry.busy.length||entry.remaining.length)report('entry-'+phase,{view,before,entry});
  assert.deepEqual(entry,{busy:[],remaining:[]});
  assert(before.idle && before.httpEgressSessions === 0 && before.clientSessionAliases === 0);
  assert.equal((await page.goto(base+'/client/live#view='+view)).status(),200);
  assert.equal(await page.locator('body').getAttribute('data-client-preview'),'true');
  const selected = page.locator('[data-source-view="'+view+'"][aria-selected="true"]');
  await selected.waitFor();
  let session, failure, observed, returned;
  try {
    session = await observeStart(page,{view},() => selected.press('Enter'));
    const video = page.locator('[data-tile][aria-current="true"] video');
    await video.waitFor({state:'visible'});
    const pair = await selectedPair(video,Date.now()+9000,view);
    const sample = await eventually(async () => video.evaluate(node => {
      const track = node.srcObject?.getVideoTracks()[0];
      const peer = [...window.__vmsObservedPeers].find(item => item.getReceivers().some(receiver => receiver.track === track));
      const channels = peer && window.__reviewDataChannels.get(peer);
      const player = {width:node.videoWidth,height:node.videoHeight,frames:node.getVideoPlaybackQuality().totalVideoFrames};
      if (channels?.some(channel => channel.invalid)) throw Error('invalid DataChannel browser message');
      if (channels?.length === 1 && channels[0].opened && channels[0].matched && channels[0].samples.length >= 2 &&
          player.width > 0 && player.height > 0 && player.frames > 1) return {channel:channels[0],player};
      return null;
    }),'owned WebRTC DataChannel frames were not observed');
    assert.equal(sample.channel.label,'va-metadata');
    const active = await status();
    assert.equal(active.sourceLifecycle.clientSessionAliases,1);
    assert.equal(active.sourceLifecycle.httpEgressSessions,1);
    const channels = active.webrtcHttp.metadataDataChannel.sessions;
    assert(channels.length === 1 && channels[0].enabled && channels[0].open && channels[0].sentCount >= sample.channel.samples.length);
    assert.equal(channels[0].label,sample.channel.label);
    const taps=active.analysisMatching.activeTaps.filter(tap => tap.streamKey === sourceKey && tap.refCount > 0);
    assert.equal(taps.length,1);
    const {tapId}=taps[0];
    const dataChannel = verifyReviewMetadataTranscript(sample.channel.samples,{transport:'datachannel',sourceKey,privateValues,ruleId:reviewDataRuleId,tapId});
    observed = {view,pair,before,player:sample.player,active:{tapId,aliases:1,peers:1,activeTaps:active.sourceLifecycle.activeAnalysisTaps,
      label:channels[0].label,sent:channels[0].sentCount},dataChannel};
    if(interval){
      // 조작 직전부터 종료 뒤 새 프레임까지 모두 남긴다. 일치 직후 고정한 초기 표본과 구분한다.
      const sampleInterval=mode=>video.evaluate((node,mode)=>{
        const track=node.srcObject.getVideoTracks()[0];
        const peer=[...window.__vmsObservedPeers].find(p=>p.getReceivers().some(r=>r.track===track));
        const [channel]=window.__reviewDataChannels.get(peer);
        if(!channel.matched || channel.invalid || channel.closed)throw Error('live data channel lost');
        if(mode==='start')channel.interval=[];
        if(mode==='stop'){
          const raw=channel.interval;
          delete channel.interval;
          return raw;
        }
        const fresh=channel.interval.map(JSON.parse).filter(row=>row.syncStatus!=='missing');
        return {count:channel.interval.length,frame:fresh.at(-1)?.frameId};
      },mode);
      observed.interval=await interval(tapId,sampleInterval);
    }
  } catch (error) { failure = error; }
  try {
    const start=performance.now();
    if (session) {
      await page.locator('.account-menu .account-shortcut').click({timeout:4000});
      await page.waitForURL(base+'/ops/home',{timeout:4000});
    }
    const errors=[];
    const [alias,lifecycle]=await collectReturns([
      session ? releasedLiveMedia(context,base,session) : null,observeReturn(status,start,'webrtc-'+phase,report)],errors);
    if(errors.length){
      try { report('peer-return-'+phase,{view,before,alias,lifecycle}); }catch(error){errors.push(error);}
      throw new AggregateError(errors,'media or alias return failed',{cause:errors[0]});
    }
    returned=alias;
    const final=await status();
    assert.deepEqual(reviewReturnFields({...final.sourceLifecycle,elapsedMs:0}),{busy:[],remaining:[]});
    assert.equal(final.webrtcHttp.metadataDataChannel.sessions.length,0);
    returned = {...returned,lifecycle,subscriptions:await releasedSubscriptions(context.request,base),remainingChannels:final.webrtcHttp.metadataDataChannel.sessions.length};
  } catch (error) {
    if (failure) throw new AggregateError([failure,error],'WebRTC observation and cleanup',{cause:failure});
    throw error;
  }
  if (failure) throw failure;
  return {...observed,returned};
}

export function verifyReviewRtspFrames(stdout) {
  const result = parseClient('',stdout,{code:0});
  assert.match(result.timebase,/^[1-9]\d*\/[1-9]\d*$/);
  assert.equal(result.frameRows.length,3);
  for (const [index,row] of result.frameRows.entries()) {
    assert(row.stream === 0 && Number.isSafeInteger(row.pts) && row.bytes > 0);
    if (index) assert(row.pts > result.frameRows[index-1].pts);
    assert.match(row.hash,/^[a-f0-9]{64}$/);
  }
  assert(new Set(result.frameRows.map(row => row.hash)).size >= 2,'RTSP decoded frames did not change');
  return {frames:result.frameRows,timebase:result.timebase};
}

export function verifyLabEntry(entry,proof,base) {
  verifyHandoff(proof,'verify-webrtc-va-metadata',entry.pid,base,entry.invocation);
  assert.equal(entry.path,'/ops/api/runtime/status');
  assert(entry.http===200 && /^[a-f0-9]{64}$/.test(entry.sha256) && /^[a-f0-9]{64}$/.test(entry.invocation));
  assert.deepEqual(entry.activity,proof.samples.at(-1).activity,'reactivated media before RTSP');
  assert.deepEqual(reviewReturnFields({...entry.initial,elapsedMs:0}),{busy:[],remaining:[]});
}

export async function observeReviewRtsp(request,runtime,phase,report) {
  assert(Number.isInteger(runtime.rtspPort) && runtime.rtspPort >= 1024 && runtime.rtspPort <= 65535);
  const sample = async () => {
    const response = await request.get(runtime.httpBase+'/lab/runtime/status',{maxRedirects:0,timeout:2500});
    assert.equal(response.status(),200);
    const debug = (await response.json()).debugCounters;
    return Object.fromEntries(['rtspEgressSessionStartedCount','rtspEgressSessionDestroyedCount','rtspAppsrcPushOkCount']
      .map(key => { assert(Number.isSafeInteger(debug[key])); return [key,debug[key]]; }));
  };
  const status=async()=>{
    const response=await request.get(runtime.httpBase+'/ops/api/runtime/status',{maxRedirects:0,timeout:2500});
    assert.equal(response.status(),200);
    return response.json();
  };
  let initial,predecessor;
  if(phase==='lab'){
    const {handoff,pid,httpBase,alive}=runtime;
    const boundary={pid,path:'/ops/api/runtime/status',invocation:handoff?.invocation};
    try {
      assert(alive() && handoff.pid===pid,'foreign LAB generation');
      const response=await request.get(httpBase+boundary.path,{maxRedirects:0,timeout:2500});
      boundary.http=response.status();
      const raw=await response.body();
      boundary.sha256=createHash('sha256').update(raw).digest('hex');
      const value=JSON.parse(raw);
      initial=boundary.initial=Object.fromEntries([...logical,...streams,'idle'].map(k=>[k,value.sourceLifecycle?.[k]]));
      boundary.activity=Object.fromEntries(handoffCounters.map(k=>[k,value.debugCounters?.[k]]));
      assert(alive(),'lost LAB generation');
      verifyLabEntry(boundary,handoff,httpBase);
      predecessor={boundary,handoff};
    } catch(error) {
      report('rtsp-entry-lab',boundary);
      throw error;
    }
  }else initial=(await status()).sourceLifecycle;
  const entry=reviewReturnFields({...initial,elapsedMs:0});
  if(entry.busy.length||entry.remaining.length)report('rtsp-entry-'+phase,{initial,entry});
  assert.deepEqual(entry,{busy:[],remaining:[]});
  const before = await sample();
  const url = 'rtsp://127.0.0.1:'+runtime.rtspPort+'/dhseo?'+new URLSearchParams({file:reviewPostFile});
  let stdout,frames;
  const errors=[];
  try {
    stdout = execFileSync('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-rtsp_transport','tcp',
      '-protocol_whitelist','rtsp,tcp','-i',url,'-map','0:v:0','-an','-frames:v','3','-f','framehash','-hash','sha256','-'],
    {encoding:'utf8',timeout:8500,killSignal:'SIGKILL',maxBuffer:65536,stdio:['ignore','pipe','pipe']});
  } catch (error) { errors.push(Error('owned RTSP decoder failed: '+(error.code ?? error.status ?? error.signal ?? 'unknown'))); }
  const start=performance.now();
  if(!errors.length){
    try {frames=verifyReviewRtspFrames(stdout);}catch(error){errors.push(error);}
  }
  const countersSeen=[];
  const countersReturned=eventually(async () => {
    const counters = await sample();
    const elapsedMs=performance.now()-start;
    countersSeen.push({elapsedMs,...counters});
    assert(elapsedMs<=9000);
    return counters.rtspEgressSessionStartedCount === before.rtspEgressSessionStartedCount+1 &&
      counters.rtspEgressSessionDestroyedCount === before.rtspEgressSessionDestroyedCount+1 &&
      counters.rtspAppsrcPushOkCount >= before.rtspAppsrcPushOkCount+3 && counters;
  },'owned RTSP session did not return');
  const [returned,lifecycle]=await collectReturns([countersReturned,
    observeReturn(status,start,'rtsp-'+phase,report)],errors);
  if(errors.length){
    try {
      report('rtsp-return-'+phase,{initial,before,countersSeen,lifecycle,decoded:Boolean(frames),
        first:errors[0].name,failures:errors.length});
    }catch(error){errors.push(error);}
    throw new AggregateError(errors,'RTSP decoding or return failed',{cause:errors[0]});
  }
  return {initial,...(predecessor?{predecessor}:{}),lifecycle,countersSeen,transport:'tcp',file:reviewPostFile,framehashSha256:hash(stdout),framehashBase64:Buffer.from(stdout).toString('base64'),
    ...frames,before,returned};
}

// 소유 루프백의 한 URL에서만 수신하며, 실패한 본문은 길이와 지문만 남긴다.
export async function openReviewEventPostReceiver(dir) {
  const destination = path.join(dir,'supplement-event-post-wire.jsonl');
  write(destination,'');
  const samples = [], rejected = [];
  let privateValues = [];
  const server = createServer((req,res) => {
    if (req.socket.remoteAddress !== '127.0.0.1' || req.url !== reviewPostPath || req.method !== 'POST') {
      rejected.push('unowned request');
      res.writeHead(404).end();
      return;
    }
    const chunks = [];
    let size = 0;
    let overflow = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size <= 65536) chunks.push(chunk);
      else overflow = true;
    });
    req.once('error',() => rejected.push('request body failed'));
    req.once('end',() => {
      const bytes = Buffer.concat(chunks);
      const receipt = {ordinal:samples.length+rejected.length+1,method:'POST',path:reviewPostPath,bytes:size,
        receivedMs:Date.now(),sha256:overflow ? null : hash(bytes)};
      try {
        assert(!overflow && /^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? ''));
        const payload = verifyReviewEventWire(bytes,privateValues);
        fs.appendFileSync(destination,JSON.stringify({...receipt,status:200,bodyBase64:bytes.toString('base64')})+'\n');
        samples.push({...receipt,status:200,payload});
        res.writeHead(200).end();
      } catch {
        rejected.push('invalid event POST');
        try { fs.appendFileSync(destination,JSON.stringify({...receipt,status:400})+'\n'); }
        catch { rejected.push('event POST evidence write failed'); }
        res.writeHead(400).end();
      }
    });
  });
  server.requestTimeout = 3000;
  const listen = listener => new Promise((resolve,reject) => {
    listener.once('error',reject).listen({host:'127.0.0.1',port:0,exclusive:true},resolve);
  });
  const close = listener => new Promise((resolve,reject) => listener.close(error => error ? reject(error) : resolve()));
  await listen(server);
  server.on('error',() => rejected.push('event POST listener failed'));
  const {port} = server.address();
  return {url:'http://127.0.0.1:'+port+reviewPostPath,samples,rejected,
    protect(values) { privateValues = [...values]; },
    async close() {
      const closing = close(server);
      server.closeAllConnections();
      await closing;
      const probe = createServer();
      await new Promise((resolve,reject) => probe.once('error',reject).listen(port,'127.0.0.1',resolve));
      await close(probe);
      assert.deepEqual(rejected,[]);
    }};
}

export function bindReviewEventPost(dispatched, wire, stored) {
  const {source,rule,object,action} = wire;
  const candidates = dispatched.events.filter(event => event.ruleId === rule.id && event.type === rule.type &&
    event.object.trackId === object.trackId && event.object.classId === object.classId && event.object.label === object.class);
  assert.equal(candidates.length,1,'event POST has no unique dispatch row');
  const [event] = candidates;
  assert.equal(source.key,dispatched.result?.sourceKey);
  assert.equal(source.pts,dispatched.result?.pts);
  assert.equal(source.profileKey,dispatched.result.profileKey);
  assert.deepEqual(dispatched.result.context,{sourceKind:'file',route:'http',clientId:source.clientId});
  assert.equal(source.sourceKind,'file');
  assert.equal(source.route,'http');
  assert.deepEqual(event.object.box,object.bbox);
  assert.equal(event.object.score,object.confidence);
  assert.deepEqual(event.action.highlight,action.highlight);
  assert.equal(event.action.post.enabled,true);
  if (stored) {
    assert.deepEqual([stored.streamId,stored.updateTime,stored.metadata?.ruleId,stored.eventType,
      stored.trackId,stored.classId,stored.className,stored.confidence,
      stored.metadata?.bbox ?? stored.metadata?.vlmEvidenceRefs?.bboxCrop?.bbox],
    [source.key,Math.trunc(source.pts/1000000),rule.id,rule.type,object.trackId,object.classId,object.class,object.confidence,object.bbox]);
  }
  return event;
}

export async function observeReviewEventPost(request, runtime, receiver, privateValues, saveReview, record, observeMetadata) {
  const base = runtime.httpBase;
  const api = '/lab/analysis/';
  const dispatcher = api+'event-post/status';
  const storage = api+'event-storage/status';
  const rule = api+'rules/'+reviewPostRuleId;
  const prefix = api+'taps';
  const ledger = () => fs.readFileSync(runtime.eventStoragePath);
  const rowsOf = bytes => bytes.toString('utf8').split('\n').filter(Boolean).map(line => ({line,row:JSON.parse(line)}));
  const originalLedger = bytes => ({sha256:hash(bytes),bodyBase64:bytes.toString('base64')});
  const dispatchLedgers = {};
  receiver.protect(privateValues);
  let firstHttpFailure = false;
  const get = async (route, method = 'GET', expect = 200, data) => {
    const response = await request.fetch(base+route,{method,maxRedirects:0,timeout:2500,...(data && {data})});
    const status = response.status();
    const bytes = await response.body();
    const evidence = {route,method,status,sha256:hash(bytes)};
    if (status !== expect && !firstHttpFailure) {
      firstHttpFailure = true;
      record('event-post-first-http-failure',evidence);
    }
    assert.equal(status,expect,method+' event POST fixture HTTP status');
    return {body:JSON.parse(bytes),...evidence,...(route.endsWith('/events?dispatch=1') && {bodyBase64:bytes.toString('base64')})};
  };
  const definition = {...reviewPresenceRule(),id:reviewPostRuleId,match:{sourceKind:'file',route:'http'},
    eventActions:{highlight:{enabled:true,mode:'blink',target:'matched-object',durationMs:100,color:'#ff0000'},
      post:{enabled:true,method:'POST',url:receiver.url,payloadFormat:reviewPostSchema}}};
  let ruleOwned = false, endpoint, failure, result, review;
  try {
    const ruleAbsent = await get(rule,'GET',404);
    const baseline = await get(dispatcher);
    assert.equal(baseline.body.enabled,true);
    assert.equal(baseline.body.queueSize,0);
    assert.equal(receiver.samples.length,0);
    const created = await get(rule,'PUT',200,definition);
    assert(created.body.ok === true && created.body.status === 'created' && created.body.rule?.id === reviewPostRuleId);
    ruleOwned = true;
    const query = new URLSearchParams({file:reviewPostFile,va:'1',fps:'8',maxQueue:'1',trackIds:'1',trackTrails:'1'});
    const tap = await get(prefix+'?'+query,'POST');
    assert.match(tap.body.tapId,/^[a-zA-Z0-9_-]+$/);
    endpoint = prefix+'/'+tap.body.tapId;
    const dispatch = async phase => {
      const previous = receiver.samples.length;
      const started = Date.now();
      const beforeStatus = await get(dispatcher);
      const beforeStorage = (await get(storage)).body;
      const beforeLedger = ledger();
      const proof = dispatchLedgers[phase] = {before:originalLedger(beforeLedger),wireMatches:[]};
      const templates = (await get(api+'rules')).body.rules;
      const vaRules = (await get(api+'va-rules')).body.vaRules;
      assert([...templates,...vaRules].every(rule => rule.eventActions?.post?.enabled !== true ||
        rule.id === reviewPostRuleId && rule.eventActions.post.url === receiver.url), 'unowned Event POST destination');
      await eventually(async () => {
        const ready = await get(endpoint+'/events');
        const senders = ready.body.events.filter(event => event.action.post.enabled);
        assert(senders.every(event => event.ruleId === reviewPostRuleId && event.action.post.url === receiver.url),
          'unowned Event POST evaluation destination');
        return ready.body.hasResult && senders.length > 0;
      },'no eligible review event POST frame');
      const emitted = await get(endpoint+'/events?dispatch=1');
      const eligible = emitted.body.events.filter(event => event.ruleId === reviewPostRuleId && event.action.post.enabled);
      assertReviewEventTransport(emitted.body,privateValues);
      record('event-post-dispatch-'+phase,{started,...emitted});
      assert(eligible.length > 0,'no dispatch for owned review rule');
      const settled = await eventually(async () => {
        assert.deepEqual(receiver.rejected,[]);
        const status = await get(dispatcher);
        assert.equal(status.body.failedCount,beforeStatus.body.failedCount);
        assert.equal(status.body.droppedCount,beforeStatus.body.droppedCount);
        const stored = (await get(storage)).body;
        assert.equal(stored.failedCount,beforeStorage.failedCount);
        assert.equal(stored.droppedCount,beforeStorage.droppedCount);
        return status.body.queueSize === 0 && stored.queueSize === 0 &&
          status.body.sentCount === beforeStatus.body.sentCount+eligible.length &&
          stored.storedCount >= beforeStorage.storedCount+eligible.length &&
          receiver.samples.length === previous+eligible.length && {status,stored};
      },'owned event POST and EventRecord did not arrive');
      const afterLedger = ledger();
      proof.after = originalLedger(afterLedger);
      assert(afterLedger.subarray(0,beforeLedger.length).equals(beforeLedger),'pre-dispatch ledger prefix changed');
      proof.orderedIds = rowsOf(afterLedger).map(({row})=>row.eventId);
      const added = rowsOf(afterLedger.subarray(beforeLedger.length)).filter(({row}) => row.metadata?.ruleId === reviewPostRuleId);
      proof.addedIds = added.map(({row})=>row.eventId);
      if (proof.addedIds.length) {
        proof.target = {eventId:proof.addedIds[0],ordinal:proof.orderedIds.indexOf(proof.addedIds[0])+1};
      }
      const wires = receiver.samples.slice(previous);
      assert.equal(added.length,wires.length);
      const matched = new Set();
      for (const wire of wires) {
        assert(wire.receivedMs >= started && wire.payload.timestampMs >= started && wire.payload.timestampMs <= wire.receivedMs);
        const match = added.filter(({row}) => row.updateTime === Math.trunc(wire.payload.source.pts/1000000) &&
          row.trackId === wire.payload.object.trackId && row.classId === wire.payload.object.classId);
        assert.equal(match.length,1,'event POST has no unique EventRecord row');
        proof.wireMatches.push({ordinal:wire.ordinal,wireEventId:wire.payload.eventId,eventRecordId:match[0].row.eventId});
        assert(!matched.has(match[0].row.eventId),'duplicate delivered EventRecord');
        assertReviewEventTransport(match[0].row,privateValues);
        bindReviewEventPost(emitted.body,wire.payload,match[0].row);
        matched.add(match[0].row.eventId);
      }
      const metadata = await observeMetadata({tapId:tap.body.tapId,sourceKey:emitted.body.result.sourceKey,privateValues});
      record('event-post-metadata-'+phase,metadata);
      return {dispatchSha256:emitted.sha256,postStatus:settled.status,storedStatus:settled.stored,
        ledger:proof,
        records:added.map(({row,line}) => ({eventId:row.eventId,sha256:hash(line),bodyBase64:Buffer.from(line).toString('base64'),record:row})),
        wireOrdinals:wires.map(wire => wire.ordinal),lastTimestamp:Math.max(...wires.map(wire => wire.payload.timestampMs))};
    };
    const before = await dispatch('before');
    const ledgerBeforeReview = ledger();
    const ruleBeforeReview = await get(rule);
    const sentBeforeReview = receiver.samples.length;
    review = await saveReview(before.records[0].eventId,before.ledger);
    assert(ledgerBeforeReview.equals(ledger()),'review changed the real EventRecord ledger');
    const ruleAfterReview = await get(rule);
    assert.equal(ruleAfterReview.sha256,ruleBeforeReview.sha256);
    assert.equal(receiver.samples.length,sentBeforeReview,'review sent an event POST');
    const reviewStatus = await get(dispatcher);
    assert.deepEqual(reviewStatus.body,before.postStatus.body);
    // 기본 제품 cooldown을 유지하고, 준비 조회에서는 dispatcher를 호출하지 않는다.
    await eventually(() => Date.now()-before.lastTimestamp >= 2100,'event POST cooldown observation');
    const after = await dispatch('after');
    assert.deepEqual(receiver.rejected,[]);
    assert.equal(new Set(receiver.samples.map(w => w.payload.eventId)).size,receiver.samples.length);
    result = {ruleAbsent,baseline,ruleBeforeReviewSha256:ruleBeforeReview.sha256,
      ruleAfterReviewSha256:ruleAfterReview.sha256,
      eventLedgerBeforeAfterReviewSha256:hash(ledgerBeforeReview),reviewStatus,review,before,after};
  } catch (error) {
    failure = error;
    try { record('event-post-dispatch-partial',{dispatchLedgers,review,currentLedger:originalLedger(ledger())}); }
    catch (writeError) { console.error('Event POST dispatch observation record failed',writeError); }
  }
  const cleanup = {};
  const errors = failure ? [failure] : [];
  if (endpoint) {
    try {
      const start=performance.now();
      const detached = await get(endpoint,'DELETE');
      assert(detached.body.ok === true && detached.body.activeTaps === 0);
      cleanup.tap = await get(endpoint,'GET',404);
      cleanup.lifecycle=await observeReturn(async()=>(await get('/ops/api/runtime/status')).body,
        start,'event-post',record);
    } catch (error) { errors.push(error); }
  }
  if (ruleOwned) {
    try {
      const current = await get(rule);
      assert(current.body.rule?.id === reviewPostRuleId && current.body.rule?.eventActions?.post?.url === receiver.url);
      const deleted = await get(rule,'DELETE');
      assert.equal(deleted.body.deleted,reviewPostRuleId);
      cleanup.rule = await get(rule,'GET',404);
    } catch (error) { errors.push(error); }
  }
  if (errors.length) {
    try { record('event-post-partial',{received:receiver.samples.map(({ordinal,sha256})=>({ordinal,sha256})),result,cleanup}); }
    catch (error) { errors.push(error); }
    throw new AggregateError(errors,'review event POST observation or cleanup failed',{cause:errors[0]});
  }
  record('event-post',{...result,cleanup});
}

export function validateEventsCases(feature) {
  assert.deepEqual(feature.definition.uiCases,cases);
}

// 서버 시작 전에만 합성 바이트와 동일한 행의 명세를 연결한다. 경로만 남은 행도 따로 둔다.
export function prepareRecordingInput(directory,sources,binary,{viewerStream=false,mismatch=false,input:seeded}={}) {
  const input = seeded ?? seedRecording(directory,sources,binary,'events');
  // 녹화 seed는 실경로를 요구하지만 저장 명세는 서버에 넘긴 루트 표기를 사용한다.
  const configured=path.join(os.tmpdir(),path.basename(directory));
  assert.equal(fs.realpathSync(configured),directory);
  const snapshotPath = path.join(configured,'snapshots/desk-both.snapshot.jpg');
  const clipPath = path.join(configured,'clips/desk-both.clip/manifest.json');
  const video = path.join(path.dirname(clipPath),'encoded/event-clip.webm');
  const updateTime = input.anchor + 1000;
  const common = {channelId:'9001',streamId:'9001'};
  // 보완 관측의 합성 행과 두 hook만 viewer 조회용 스트림 키를 공유한다.
  if (viewerStream) {
    const source = sources.find(item => item.enabled && item.sourceId === common.channelId);
    assert(source?.kind === 'file' && source.file && source.canonicalSourceKey === 'file:'+source.file);
    common.sourceId = source.sourceId;
    common.streamId = source.canonicalSourceKey;
  }
  const hook = {...common,eventId:'desk-both',timestampMs:updateTime,recorded:true,captureStatus:'recorded'};
  const asset = (mediaPath,contentType) => ({mediaPath,contentType,byteSize:fs.statSync(mediaPath).size});
  write(snapshotPath.replace(/\.jpg$/,'.json'),JSON.stringify({...hook,schema:'media-server.va.event-snapshot-hook.v1',
    ...asset(snapshotPath,'image/jpeg')}));
  write(clipPath,JSON.stringify({...hook,schema:'media-server.va.event-clip-hook.v1',encodedClip:{
    schema:'media-server.encoded-event-clip-contract.v1',status:'completed',...asset(video,'video/webm')}}));
  let conflicting,ledger;
  if (mismatch) {
    const folder=path.join(configured,'clips/wrong-time.clip');
    const root=path.dirname(snapshotPath);
    const pending=path.join(root,'.event-pending-desk-pending');
    fs.mkdirSync(pending,{mode:0o700});
    const legacy=Buffer.from('P3\n1 1\n255\n17 37 57\n');
    write(path.join(root,'desk-legacy.ppm'),legacy);
    ledger={legacy:hash(legacy)};
    for(const [id,folder] of [['orphan',root],['pending',pending]]) {
      const name=path.join(folder,'desk-'+id+'.snapshot.jpg');
      fs.copyFileSync(snapshotPath,name,fs.constants.COPYFILE_EXCL);
      write(name.replace(/\.jpg$/,'.json'),JSON.stringify({...hook,eventId:'desk-'+id,
        schema:'media-server.va.event-snapshot-hook.v1',...asset(name,'image/jpeg')}));
      ledger[id]=hash(fs.readFileSync(name));
    }
    fs.mkdirSync(folder,{mode:0o700});
    fs.mkdirSync(path.join(folder,'encoded'),{mode:0o700});
    const copy=path.join(folder,'encoded/event-clip.webm');
    fs.copyFileSync(video,copy,fs.constants.COPYFILE_EXCL);
    const file=path.join(folder,'manifest.json');
    const original=read(clipPath);
    write(file,JSON.stringify({...original,eventId:'desk-wrong-time',timestampMs:updateTime-1,
      encodedClip:{...original.encodedClip,mediaPath:copy}}));
    conflicting=[{kind:'snapshot',eventId:'desk-wrong-id',manifest:hook,asset:snapshotPath},
      {kind:'clip',eventId:'desk-wrong-time',manifest:read(file),asset:copy}].map(({kind,eventId,manifest,asset})=>({
        kind,eventId,storedTime:updateTime,hookId:manifest.eventId,hookTime:manifest.timestampMs,bytesSha256:hash(fs.readFileSync(asset))}));
  }
  const rows = [
    {eventId:'desk-missing',timeBasis:'media-pts-ms',updateTime:1500,endTime:1500,startTime:1000},
    {eventId:'desk-clip',timeBasis:undefined,clipPath:path.join(configured,'clips/expired.clip/manifest.json')},
    {eventId:'desk-stale',snapshotPath:path.join(configured,'snapshots/expired.snapshot.jpg')},
    // 실제로 존재하는 경로를 참조한다. 각각 id만, 시각만 hook과 다르다.
    ...(mismatch ? [{eventId:'desk-legacy',snapshotPath:path.join(configured,'snapshots/desk-legacy.ppm')},
      {eventId:'desk-wrong-id',snapshotPath},
      {eventId:'desk-wrong-time',clipPath:path.join(configured,'clips/wrong-time.clip/manifest.json')}] : []),
    {eventId:'desk-both',snapshotPath,clipPath,recordingLinkId:'event-reference-desk'},
  ].map((entry,index) => ({
    schema:'media-server.va.event-record.v1',...common,eventType:'Intrusion',trackId:1,classId:0,className:'person',
    startTime:input.anchor,updateTime,endTime:updateTime,status:'ended',zoneId:'zone-' + index,lineId:'',
    scenarioName:'',scenarioPhase:'',confidence:1,snapshotPath:'',clipPath:'',preEventMs:0,postEventMs:0,
    timeBasis:'utc-ms',metadata:{},...entry,
  }));
  const file = path.join(directory,'events.jsonl');
  assert(fs.lstatSync(file).isFile() && fs.statSync(file).size === 0);
  const lines = rows.map(entry => JSON.stringify(entry)).join('\n') + '\n';
  fs.appendFileSync(file,lines);
  const result={...input,...(mismatch && {conflicting,ledger}),eventsSha256:hash(lines),snapshot:hash(fs.readFileSync(snapshotPath)),clip:hash(fs.readFileSync(video))};
  if (mismatch) snapshotRoots.set(result,path.dirname(snapshotPath));
  return result;
}

async function actionResponse(page,match,action) {
  const [response] = await Promise.all([page.waitForResponse(r => match(new URL(r.url()),r)),action()]);
  return response;
}

async function expectRows(page,ids) {
  await page.waitForFunction(expected => {
    const actual = Array.from(document.querySelectorAll('button[data-open-event]'),n => n.dataset.openEvent).sort();
    return JSON.stringify(actual) === JSON.stringify(expected);
  },ids.map(id => 'desk-' + id).sort());
}

async function filters(page,prefix='') {
  const all = ['both','clip','missing','stale','wrong-id','wrong-time','legacy'];
  const search = page.locator(cases[0].control);
  if(prefix)await search.fill(prefix);
  await expectRows(page,all);
  await search.fill('desk-stale');
  await expectRows(page,['stale']);
  await search.fill('absent-record');
  await expectRows(page,[]);
  await search.fill(prefix);
  const expected = {both:['both'],snapshot:['both','stale','wrong-id','legacy'],clip:['both','clip','wrong-time'],any:['both','clip','stale','wrong-id','wrong-time','legacy'],missing:['missing'],'':all};
  for (const [value,ids] of Object.entries(expected)) {
    await page.locator('#eventEvidenceFilter').selectOption(value);
    await expectRows(page,ids);
  }
  // 검색 입력을 실제 렌더 결과와 대조한다. 디스크에만 존재하는 두 파일명은 사건이 아니다.
  const searches=[];
  for(const id of ['pending','orphan','both','legacy']){
    await search.fill('desk-'+id);
    await expectRows(page,['both','legacy'].includes(id)?[id]:[]);
    const visible=await page.locator('button[data-open-event]').evaluateAll(rows=>rows.map(r=>r.dataset.openEvent));
    searches.push({id,visible});
  }
  await search.fill(prefix);
  await expectRows(page,all);
  return {...expected,searches};
}

async function selectLinked(page,input) {
  const response = await actionResponse(page,url => url.pathname === files,() => page.locator(row('both')).press('Enter'));
  assert.equal(response.status(),200);
  assert.deepEqual(Object.fromEntries(new URL(response.url()).searchParams),identity(input));
  const body = await response.json();
  assert.deepEqual(body.items,[{kind:'original',segmentId:input.segment}]);
  await page.locator('#eventFilesState[data-state=ready]').waitFor();
  return body;
}

async function play(page,width,height) {
  const video = page.locator('#eventPreview video');
  await video.waitFor();
  await page.waitForFunction(() => document.querySelector('#eventPreview video')?.readyState >= 2);
  assert.deepEqual(await video.evaluate(v => [v.videoWidth,v.videoHeight,v.controls]),[width,height,true]);
  await video.evaluate(v => v.play());
  await page.waitForFunction(() => document.querySelector('#eventPreview video')?.currentTime > 0.1);
  return video.elementHandle();
}

// 보이는 행의 다른 사진 요청을 상세 단추의 응답으로 판독하지 않는다.
function detailMedia(url,input,kind,eventId='desk-both') {
  const expected={...identity(input),eventId,kind};
  return url.pathname===media && url.searchParams.size===Object.keys(expected).length &&
    Object.entries(expected).every(([key,value])=>url.searchParams.get(key)===value);
}

async function evidence(page,input,kind) {
  const button = kind === 'snapshot' ? cases[1].control : '#eventClip';
  const response = await actionResponse(page,url => detailMedia(url,input,kind),
    () => page.locator(button).click());
  assert.equal(response.status(),200);
  assert.deepEqual(Object.fromEntries(new URL(response.url()).searchParams),{...identity(input),kind});
  assert.equal(hash(await response.body()),input[kind]);
  await page.locator('#eventMessage[data-state=ready]').waitFor();
  if (kind === 'clip') return play(page,320,180);
  const image = page.locator('#eventPreview img');
  assert.deepEqual(await image.evaluate(async n => { await n.decode(); return [n.naturalWidth,n.naturalHeight]; }),[320,180]);
  return image.elementHandle();
}

async function released(element,blob) {
  await element.waitForElementState('hidden');
  assert(await element.evaluate(n => !n.isConnected && (!(n instanceof HTMLVideoElement) ||
    (n.paused && !n.hasAttribute('src') && !n.srcObject))));
  if (blob) {
    assert.match(blob,/^blob:/);
    assert(await element.evaluate(async (_,url) => {
      try { await fetch(url); return false; } catch { return true; }
    },blob),'previous object URL remains readable');
  }
  await element.dispose();
}

// 실제 응답의 전달만 지연한다. 다른 행을 연 뒤 이전 요청의 취소와 화면을 함께 관측한다.
export async function cancelSnapshot(page,input) {
  const origin = new URL(page.url()).origin;
  const match = url => url.origin === origin && detailMedia(url,input,'snapshot');
  const held = Promise.withResolvers(), release = Promise.withResolvers(), done = Promise.withResolvers();
  await page.route(match,async route => {
    try {
      const response = await route.fetch();
      assert.equal(response.status(),200);
      held.resolve(route.request());
      await release.promise;
      await route.fulfill({response});
      done.resolve();
    } catch (error) { held.reject(error); done.resolve(error); }
  });
  try {
    const [intercepted] = await Promise.all([held.promise,page.locator('#eventSnapshot').click()]);
    const failed = page.waitForEvent('requestfailed',r => r===intercepted && match(new URL(r.url())));
    await page.locator(row('missing')).click();
    release.resolve();
    const [request,error] = await Promise.all([failed,done.promise]);
    if (error && !/abort|cancel|closed|interception/i.test(error.message)) throw error;
    assert.match(request.failure()?.errorText || '',/ABORTED|CANCEL/i);
    await page.locator('#eventFilesState[data-state=missing]').waitFor();
    assert.equal(await page.locator(preview).count(),0);
    return request.failure().errorText;
  } finally {
    release.resolve();
    await page.unroute(match);
  }
}

async function readEventsConsole(page) {
  return page.locator('.event-detail').evaluate(detail => {
    const toolbar = document.querySelector('header #console-toolbar-host');
    const selected = document.querySelector('#eventDesk [aria-pressed=true]');
    return {
      title:toolbar?.querySelector('h2')?.textContent,
      refresh:toolbar?.querySelector('#opsEventsRefresh')?.getAttribute('aria-label'),
      detection:detail.querySelector('h4')?.textContent,
      selected:selected?.querySelector('strong')?.textContent,
      rowTime:selected?.querySelector('[data-event-time]')?.textContent,
      rowText:selected?.innerText,
      first:detail.firstElementChild?.id,
      visibleFacts:detail.innerText,
      formerIntroduction:/Primary nav에는 표시하지 않는|EventRecord list\/detail/.test(
        document.querySelector('[data-testid="ops-events-page"]')?.innerText ?? ''),
    };
  });
}

function assertEventsConsole(observed,lang) {
  const [title,refresh,detection]=lang==='ko'?['이벤트','새로고침','구역 침입']:['Events','Refresh','Intrusion'];
  assert.equal(observed.title,title);
  assert.equal(observed.refresh,refresh);
  assert.equal(observed.detection,detection,'event detail type label');
  assert.equal(observed.selected,detection,'event list type label');
  assert.equal(observed.first,'eventPreview');
  assert.equal(observed.formerIntroduction,false);
  assert.match(observed.rowTime,/^\d{2}:\d{2}:\d{2}$/);
  assert.doesNotMatch(observed.rowText+'\n'+observed.visibleFacts,/desk-both|\bIntrusion_[A-Za-z]|recordingLinkId|event-reference-desk|\d{4}-\d{2}-\d{2}T/);
}

async function verifyEventNameMutant(page,lang,selector,wrong) {
  const label=page.locator(selector);
  const original=await label.evaluate((node,text)=>{
    const before=node.textContent;
    node.textContent=text;
    return before;
  },wrong);
  try {
    const mutant=await readEventsConsole(page);
    assert.throws(()=>assertEventsConsole(mutant,lang),{code:'ERR_ASSERTION',actual:wrong});
  } finally {
    await label.evaluate((node,text)=>{node.textContent=text;},original);
  }
}

async function verifyMovedLinks(page) {
  const toolbar=page.locator('header #console-toolbar-host');
  const more=toolbar.locator('summary');
  await more.click();
  assert.equal(await toolbar.getByRole('link',{name:'Dashboard'}).getAttribute('href'),'/ops/dashboard');
  assert.equal(await toolbar.getByRole('link',{name:'Rules'}).getAttribute('href'),'/ops/rules');
  await toolbar.getByRole('button',{name:'Review list'}).click();
  assert(await page.locator('#eventReviewWorkspace').evaluate(node=>node===document.activeElement));
  assert(await toolbar.locator('details').evaluate(node=>!node.open));
  await more.click();
  await toolbar.getByRole('button',{name:'Event diagnostics'}).click();
  assert(await page.locator('#eventDiagnostics').evaluate(node=>node===document.activeElement));
  assert(await toolbar.locator('details').evaluate(node=>!node.open));
}

async function layout(page,dir) {
  const captures = [];
  const header = page.locator('header.app-chrome');
  for (const [width,lang,theme] of [
    [320,'ko','dark'],[320,'en','light'],[390,'ko','dark'],[390,'en','light'],
    [760,'ko','light'],[760,'en','dark'],[1180,'ko','light'],[1180,'en','dark'],
    [1600,'ko','light'],[1600,'en','dark'],
  ]) {
    await page.setViewportSize({width,height:1000});
    await consoleAppearance(page,lang,theme);
    await page.waitForFunction(([lang,theme]) => document.documentElement.lang === lang &&
      document.documentElement.dataset.theme === theme,[lang,theme]);
    await page.locator('#eventSnapshot').filter({hasText:lang === 'ko' ? '사진' : 'Snapshot'}).waitFor();
    await header.getByRole('button',{name:lang==='ko'?'새로고침':'Refresh',exact:true}).waitFor();
    const console=await readEventsConsole(page);
    assertEventsConsole(console,lang);
    const filter=page.locator('#eventFilter');
    const hint=page.locator('label:has(#eventFilter) small');
    assert.equal(await hint.innerText(),lang==='ko'?'카메라, 이벤트 유형 또는 시나리오':'Camera, event type or scenario');
    await filter.evaluate(n=>n.parentElement.scrollIntoView({block:'center'}));
    await filter.click({trial:true});
    const fit=await hint.evaluate(async node=>{
      await document.fonts.ready;
      const range=document.createRange();
      range.selectNodeContents(node);
      const box=node.getBoundingClientRect();
      const headerBottom=document.querySelector('header.app-chrome').getBoundingClientRect().bottom;
      const lines=Array.from(range.getClientRects()).map(r=>r.toJSON());
      return {width:box.width,lines,visible:lines.length>0 && lines.every(r=>r.width>0 && r.height>0 &&
        r.left>=Math.max(0,box.left)-1 && r.right<=Math.min(innerWidth,box.right)+1 &&
        r.top>=Math.max(headerBottom,box.top)-1 && r.bottom<=Math.min(innerHeight,box.bottom)+1)};
    });
    assert(fit.visible,JSON.stringify(fit));
    const hintFile=['events-hint',width,lang,theme].join('-')+'.png';
    const hintBytes=await page.locator('label:has(#eventFilter)').screenshot({animations:'disabled'});
    write(path.join(dir,hintFile),hintBytes);
    await page.locator('#eventPreview').evaluate(n => n.scrollIntoView({block:'start'}));
    const bounds = await page.locator('#eventDesk').evaluate(desk => {
      const box = selector => {
        const {left,right,top,bottom} = desk.querySelector(selector).getBoundingClientRect();
        return {left,right,top,bottom};
      };
      return {overflow:desk.scrollWidth - desk.clientWidth,header:document.querySelector('header.app-chrome').getBoundingClientRect().bottom,
        selected:box('[aria-pressed=true]'),detail:box('.event-detail'),
        close:box('#eventClose'),image:box('#eventPreview img')};
    });
    assert(bounds.overflow <= 1,JSON.stringify({width,lang,bounds}));
    assert(bounds.close.top >= Math.max(0,bounds.header) - 1 && bounds.close.bottom <= 1000);
    assert(bounds.image.top >= Math.max(0,bounds.header) - 1 && bounds.image.bottom <= 1000,JSON.stringify({width,lang,bounds}));
    for (const box of [bounds.selected,bounds.detail,bounds.close,bounds.image]) {
      assert(box.right > box.left && box.bottom > box.top && box.left >= -1 && box.right <= width + 1);
    }
    if (width === 1600) assert(bounds.selected.right <= bounds.detail.left + 1);
    const file = 'events-' + width + '-' + lang + '-' + theme + '.png';
    const bytes = await page.screenshot({animations:'disabled'});
    write(path.join(dir,file),bytes);
    captures.push({file,sha256:hash(bytes),bounds,console,hint:{file:hintFile,sha256:hash(hintBytes),fit}});
    if (width === 1600) {
      if (lang === 'ko') {
        await verifyEventNameMutant(page,lang,'.event-detail h4','침입');
        await verifyEventNameMutant(page,lang,'#eventDesk [aria-pressed=true] strong','침입');
      } else {
        await verifyEventNameMutant(page,lang,'.event-detail h4','Intrusion_raw');
      }
    }
  }
  await verifyMovedLinks(page);
  return captures;
}

async function review(page,suffix='') {
  const selector = '#eventReviewRows [data-event-id=desk-both]';
  const entry = page.locator(selector);
  const status = entry.locator('[data-event-review-field=reviewStatus]');
  const note = entry.locator('[data-event-review-field=note]');
  await page.locator('#eventReviewJump').press('Enter');
  assert(await status.evaluate(n => n === document.activeElement));
  await status.selectOption('reviewing');
  const text = 'Reviewed original and event clip'+suffix;
  await note.fill(text);
  const saved = await actionResponse(page,(url,r) => url.pathname === reviews + '/desk-both' && r.request().method() === 'PUT',
    () => entry.locator('[data-event-review-save]').click());
  assert.equal(saved.status(),200);
  await page.locator('#eventClose').waitFor({state:'detached'});
  const fresh = await actionResponse(page,url => url.pathname === reviews,() => page.reload());
  assert.equal(fresh.status(),200);
  const matches = (await fresh.json()).records.filter(item => item.event?.eventId === 'desk-both');
  assert.equal(matches.length,1);
  assert.equal(matches[0].review.reviewStatus,'reviewing');
  assert.equal(matches[0].review.note,text);
  assert.equal(await status.inputValue(),'reviewing');
  assert.equal(await note.inputValue(),text);
  return {saved:saved.status(),readback:fresh.status(),reviewStatus:'reviewing',noteMatched:true,...(suffix && {noteSha256:hash(text)})};
}

export function assertMediaConflicts(conflicts,normal) {
  assert.deepEqual(conflicts.map(c=>c.kind),['snapshot','clip']);
  for (const c of conflicts) {
    assert.equal(c.bytesSha256,normal[c.kind]);
    assert.match(c.bytesSha256,/^[a-f0-9]{64}$/);
    assert(Number.isSafeInteger(c.storedTime) && c.storedTime>0);
    const wrongId=c.kind==='snapshot';
    assert.equal(c.eventId,wrongId?'desk-wrong-id':'desk-wrong-time');
    assert.equal(c.hookId,wrongId?'desk-both':c.eventId);
    assert.equal(c.hookTime,c.storedTime-(wrongId?0:1));
    assert.deepEqual(c.query,{kind:c.kind,eventId:c.eventId,channelId:'9001',updateTime:String(c.storedTime)});
    assert.equal(c.status,404);
    assert.equal(c.error,'event media unavailable');
    assert.equal(c.method,'GET');
    assert.equal(c.requests,1);
    assert(!Object.hasOwn(c,'firstFailure') && c.fulfilled===true && c.disposed===true);
    assert.deepEqual(c.browser,{calls:1,query:c.query,steps:['fetch','response:404','abort:AbortError'],players:0});
    assert.deepEqual(c.transport,['request','response:404',c.terminal]);
    assert(c.terminal==='finished' && c.failure===null ||
      c.terminal==='failed' && c.failure==='net::ERR_ABORTED','unexplained media request termination');
    assert.equal(c.displayed,true);
    assert.equal(c.bodySha256,hash('{"error":"event media unavailable"}'));
    assert.equal(c.playerCount,0);
  }
  return conflicts;
}

// 원장의 대상과 바이트를 함께 확인한다. 임시 이름은 발급 단계에서,
// 다른 파일은 기존 사건에 연결한 내려받기 단계에서 거부되어야 한다.
export function assertLedgerMedia(rows,input,filtered) {
  assert.deepEqual(filtered.searches,['pending','orphan','both','legacy'].map(id=>({
    id,visible:['both','legacy'].includes(id)?['desk-'+id]:[]})));
  assert.deepEqual(filtered.snapshot,['both','stale','wrong-id','legacy']);
  assert.deepEqual(rows.map(r=>[r.id,r.event,r.play,r.issue,r.download]),[
    ['pending','both',404,400,null],['orphan','both',404,200,400],
    ['legacy','legacy',null,200,200],['both','both',200,200,200],
  ]);
  for (const row of rows) {
    assert.match(row.asset,/^[a-f0-9]{64}$/);
    assert.equal(row.asset,row.id==='both'?input.snapshot:input.ledger[row.id]);
    assert.equal(row.embedded,row.download===200);
    assert.equal(row.bound,row.embedded);
    if (row.download!==null) assert.match(row.digest,/^[a-f0-9]{64}$/);
  }
}

async function measureLedgerMedia(page,base,input,filtered) {
  const root=snapshotRoots.get(input);
  const api=page.request;
  const rows=[];
  for (const id of ['pending','orphan','legacy','both']) {
    const event=id==='legacy'?id:'both';
    const basename='desk-'+id+(id==='legacy'?'.ppm':'.snapshot.jpg');
    const file=path.join(root,id==='pending'?'.event-pending-desk-pending':'',basename);
    const bytes=fs.readFileSync(file);
    let play=null;
    if(id!=='legacy') {
      const query={...identity(input),eventId:'desk-'+id,kind:'snapshot'};
      const response=await api.get(base+media,{params:query,maxRedirects:0});
      play=response.status();
      if (id==='both') assert.equal(hash(await response.body()),input.snapshot);
      else assert.equal((await response.json()).error,'event media unavailable');
    }
    const issue=await api.get(base+'/lab/analysis/events/evidence/bundle-token',
      {params:{eventId:'desk-'+event,snapshotPath:file,expiresAtMs:String(Date.now()+60000)},maxRedirects:0});
    const row={id,event,asset:hash(bytes),play,issue:issue.status(),download:null,embedded:false,bound:false};
    if (row.issue===200) {
      const target=new URL((await issue.json()).bundleUrl,base);
      assert(target.origin===base && target.pathname==='/lab/analysis/events/evidence/bundle' &&
        target.searchParams.get('eventId')==='desk-'+event && target.searchParams.has('token'));
      const response=await api.get(target.href,{maxRedirects:0});
      const content=await response.body();
      row.download=response.status();
      row.digest=hash(content);
      row.embedded=content.includes(bytes);
      row.bound=content.includes(Buffer.from('event-record.json')) && content.includes(Buffer.from(basename));
      if (row.download===400) assert.equal((await response.json()).error,'evidence path differs from event record');
    }
    rows.push(row);
  }
  assertLedgerMedia(rows,input,filtered);
  return rows;
}

// 실제 화면 요청 한 건을 전달한다. 응답이 화면에 전달되기 전에 원문을 판독해 객체 폐기와 분리한다.
// 실제 fetch의 반환 Promise와 signal은 그대로 둔다. 404를 받은 동일 호출의 abort만 별도로 관찰한다.
function watchConflict({media,eventId}) {
  const original=window.fetch;
  const sample={calls:0,steps:[],players:0};
  const players=nodes=>{
    for(const n of nodes)if(n.nodeType===1)
      sample.players+=Number(n.matches('img,video'))+n.querySelectorAll('img,video').length;
  };
  const root=document.querySelector('#eventPreview');
  players(root.children);
  const collect=records=>records.forEach(r=>players(r.addedNodes));
  const observer=new MutationObserver(collect);
  observer.observe(root,{childList:true,subtree:true});
  let signal;
  const abort=()=>sample.steps.push('abort:'+signal.reason?.name);
  window.fetch=function(input,options) {
    const url=new URL(input instanceof Request?input.url:input,location.href);
    const result=original.apply(this,arguments);
    if(url.origin===location.origin && url.pathname===media && url.searchParams.get('eventId')===eventId &&
      ++sample.calls===1) {
      sample.query=Object.fromEntries(url.searchParams);
      sample.steps.push('fetch');
      signal=options?.signal;
      signal?.addEventListener('abort',abort,{once:true});
      result.then(r=>sample.steps.push('response:'+r.status),()=>sample.steps.push('rejected'));
    }
    return result;
  };
  window.finishConflict=()=>{
    window.fetch=original;
    signal?.removeEventListener('abort',abort);
    collect(observer.takeRecords());
    observer.disconnect();
    delete window.finishConflict;
    return sample;
  };
}

async function conflictResponse(page,base,fixture,dir) {
  const state={...fixture,requests:0,terminal:'pending',failure:null,displayed:false,transport:[]};
  const match=url=>url.origin===base && url.pathname===media && url.searchParams.get('eventId')===fixture.eventId;
  const pending=[],errors=[];
  const terminal=Promise.withResolvers();
  let owner,timer,watching=false;
  const request=req=>{
    if(!match(new URL(req.url())))return;
    ++state.requests;
    owner??=req;
    state.transport.push('request');
  };
  const response=r=>{
    if(r.request()===owner)state.transport.push('response:'+r.status());
  };
  const end=(req,kind)=>{
    if(req!==owner)return;
    state.transport.push(kind);
    state.terminal=kind;
    state.failure=req.failure()?.errorText??null;
    terminal.resolve();
  };
  const failed=req=>end(req,'failed');
  const finished=req=>end(req,'finished');
  const handler=route=>{
    const task=(async()=>{
      let upstream;
      try {
        const req=route.request();
        assert.equal(req,owner);
        assert.equal(state.requests,1);
        state.method=req.method();
        assert.equal(state.method,'GET');
        const query=new URL(req.url()).searchParams;
        assert.equal(query.size,4);
        state.query=Object.fromEntries(query);
        assert.deepEqual(state.query,{kind:fixture.kind,eventId:fixture.eventId,
          channelId:'9001',updateTime:String(fixture.storedTime)});
        upstream=await route.fetch({maxRetries:0,maxRedirects:0,timeout:5000});
        state.status=upstream.status();
        assert.equal(upstream.url(),req.url());
        const body=await upstream.body();
        state.bodySha256=hash(body);
        if(body.toString()==='{"error":"event media unavailable"}')state.error='event media unavailable';
        await route.fulfill({response:upstream,body});
        state.fulfilled=true;
      }catch(error){
        errors.push(error);
        try{await route.abort();}catch(cleanup){errors.push(cleanup);}
      }finally{
        try{await upstream?.dispose();state.disposed=!!upstream;}catch(cleanup){errors.push(cleanup);}
      }
    })();
    pending.push(task);
    return task;
  };
  const listeners={request,response,requestfailed:failed,requestfinished:finished};
  for(const [event,fn] of Object.entries(listeners))page.on(event,fn);
  try{
    await page.route(match,handler);
    await page.evaluate(watchConflict,{media,eventId:fixture.eventId});
    watching=true;
    assert.equal(await page.locator('#eventMessage').getAttribute('data-state'),'idle');
    await page.locator(fixture.kind==='clip'?'#eventClip':'#eventSnapshot').click({timeout:5000});
    await Promise.race([terminal.promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('media request did not terminate')),7000);
    })]);
    await page.locator('#eventMessage[data-state=error]').waitFor({timeout:4000});
    state.displayed=true;
    state.playerCount=await page.locator(preview).count();
  }catch(error){errors.push(error);}
  finally{
    clearTimeout(timer);
    try{await page.unroute(match,handler);}catch(error){errors.push(error);}
    // route.fetch의 전송 상한과 별개로 중단된 브라우저의 fulfill·dispose가 감독 종료를 막지 않게 한다.
    let drain;
    try{
      await Promise.race([Promise.all(pending),new Promise((_,reject)=>{
        drain=setTimeout(()=>reject(Error('media route cleanup incomplete')),5500);
      })]);
    }catch(error){errors.push(error);}
    finally{clearTimeout(drain);}
    for(const [event,fn] of Object.entries(listeners))page.off(event,fn);
    if(watching)try{state.browser=await page.evaluate(()=>window.finishConflict());}catch(error){errors.push(error);}
    if(errors.length)state.firstFailure=errors[0].name;
    try{fs.writeFileSync(path.join(dir,'conflict-'+fixture.kind+'.json'),JSON.stringify(state),{flag:'wx',mode:0o600});}
    catch(error){errors.push(error);}
  }
  if(errors.length)throw new AggregateError(errors,'event conflict failed',{cause:errors[0]});
  return state;
}

class IncompleteMedia extends Error {}
export function missingSnapshot(url,input) {
  return detailMedia(url,input,'snapshot','desk-stale');
}

async function adminCase(page,base,input,dir,cycle) {
  const filtered = await filters(page,cycle?'desk-':'');
  // 사진이 있는 행에서만 실제 JPEG를 읽는다. 목록 밖으로 나간 뒤 이전 URL은 폐기되어야 한다.
  const rowPhoto=page.locator(row('both')+' img[data-ops-scene-photo]');
  await rowPhoto.waitFor();
  assert.equal(await page.locator(row('missing')+' img, '+row('clip')+' img').count(),0);
  const thumb=await rowPhoto.elementHandle();
  const photo=await thumb.evaluate(async n=>{
    await n.decode();
    return {url:n.src,bytes:[...new Uint8Array(await (await fetch(n.src)).arrayBuffer())]};
  });
  assert.equal(hash(Buffer.from(photo.bytes)),input.snapshot);
  await page.locator('#eventDiagnostics').scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.getElementById('eventDiagnostics').scrollIntoView({block:'start'}));
  await released(thumb,photo.url);
  await page.locator(row('both')).scrollIntoViewIfNeeded();
  await rowPhoto.waitFor();
  const ledger=await measureLedgerMedia(page,base,input,filtered);
  const link = await selectLinked(page,input);
  const aborted = await cancelSnapshot(page,input);
  assert(await page.locator('#eventSnapshot').isDisabled() && await page.locator('#eventClip').isDisabled());
  await page.locator(row('stale')).click();
  const missing = await actionResponse(page,url => missingSnapshot(url,input),
    () => page.locator('#eventSnapshot').click());
  assert.equal(missing.status(),404);
  await page.locator('#eventMessage[data-state=error]').waitFor();
  assert.equal(await page.locator(preview).count(),0);
  const conflicts=[],issues=[];
  for(const fixture of input.conflicting) {
    try {
      await page.locator(row(fixture.eventId.slice(5))).click({timeout:5000});
      conflicts.push(await conflictResponse(page,base,fixture,dir));
    } catch(error) {issues.push(error);}
    if(page.isClosed())break;
  }
  try{assertMediaConflicts(conflicts,input);}catch(error){issues.push(error);}
  if(issues.length)throw new IncompleteMedia('administrator conflict evidence incomplete',{
    cause:new AggregateError(issues,'media conflict observations',{cause:issues[0]})});
  await selectLinked(page,input);
  const image = await evidence(page,input,'snapshot');
  const imageUrl = await image.evaluate(n => n.src);
  const captures = await layout(page,dir);
  const clip = await evidence(page,input,'clip');
  await released(image,imageUrl);
  const clipUrl = await clip.evaluate(n => n.src);
  const transfer = await actionResponse(page,(url,r) => url.pathname === original(input) && r.request().resourceType() === 'media',
    () => page.locator('button[data-recording-kind=original]').click());
  assert.equal(transfer.status(),206);
  assert.match(transfer.headers()['content-range'],/^bytes 0-\d+\/\d+$/);
  await released(clip,clipUrl);
  const player = await play(page,640,360);
  await page.locator('button[data-recording-kind=original]').click();
  assert(await player.evaluate(n => n.isConnected && n.readyState>=2 && !n.error && !!n.currentSrc));
  const source = await page.request.get(base + original(input),{maxRedirects:0});
  assert.equal(source.status(),200);
  assert.equal(hash(await source.body()),input.sha256);
  await page.locator('#eventClose').press('Enter');
  await released(player);
  assert(await page.locator(row('both')).evaluate(n => document.activeElement === n));
  const timeRows=['missing','clip'];
  for (const id of timeRows) {
    const item=page.locator(row(id));
    assert.equal(await item.locator('[data-event-time]').innerText(),'Unknown time');
    assert.doesNotMatch(await item.innerText(),/1500 ms|PTS|Unknown clock/);
    await item.click();
    await page.locator('.event-detail .search-technical > summary').click();
    const stored=await page.locator('[data-event-record-time]').innerText();
    if (id==='missing') assert.equal(stored,'Media clock · 1500 ms');
    else assert.match(stored,/^Unknown clock · \d+ ms$/);
  }
  await selectLinked(page,input);
  const filteredImage = await evidence(page,input,'snapshot');
  const filteredUrl = await filteredImage.evaluate(n => n.src);
  await page.locator('#eventFilter').fill('desk-missing');
  await expectRows(page,['missing']);
  await released(filteredImage,filteredUrl);
  await page.locator('#eventFilter').fill('');
  await selectLinked(page,input);
  const saved = await review(page,cycle?' '+cycle:'');
  return {normal:{link,filtered,saved,snapshot:input.snapshot,clip:input.clip,original:input.sha256,range:transfer.status()},
    error:{missing:missing.status(),conflicts},boundary:{aborted,captures,ledger,mediaReleased:true,filterReleased:true,focusReturned:true}};
}

// 운영자 계정은 이번 부트스트랩에서 생성한 사용자다. 관리 UI와 같은 변경 API로 비활성화와 복구를 수행한다.
// 기본 운영자의 거부와 명시적으로 한 채널만 부여한 운영자의 성공을 별개로 관측한다.
// 계정은 이 실행의 새 임시 저장소에서만 만들며 비밀번호는 증거에 기록하지 않는다.
async function operatorCase(browser,page,admin,base,input,isolate,errors,account) {
  const restricted=await actionResponse(page,url=>url.pathname===files,()=>page.locator(row('both')).click());
  assert.equal(restricted.status(),403);
  await page.locator('#eventFilesState[data-state=denied]').waitFor();
  const blocked=await actionResponse(page,url=>detailMedia(url,input,'snapshot'),()=>page.locator('#eventSnapshot').click());
  assert.equal(blocked.status(),403);
  await page.locator('#eventMessage[data-state=denied]').waitFor();
  assert.equal(await page.locator(preview).count(),0);

  assert(admin,'missing verified administrator for the scoped withdrawal');
  const username='event-reviewer';
  const password=account?.password ?? resolveAcceptanceRoleSecrets().operator;
  const scopes=['ops:read','source:read:9001'];
  if(account?.created){
    const list=await admin.request.get(base+'/ops/api/users',{maxRedirects:0});assert.equal(list.status(),200);
    const user=(await list.json()).users.find(u=>u.username===username);
    assert(user?.enabled && user.role==='operator');assert.deepEqual([...user.scopes].sort(),scopes);
  }else{
  const created=await admin.request.post(base+'/ops/api/users',{headers:{Origin:base},maxRedirects:0,
    data:{username,displayName:'Event reviewer',role:'operator',enabled:true,mustChangePassword:false,scopes,password}});
  assert.equal(created.status(),201);
  const saved=await created.json();
  assert(saved.status==='created' && saved.user.username===username && saved.user.enabled===true);
    if(account)account.created=true;
  }
  const scoped=await browser.newContext({serviceWorkers:'block',timezoneId:'UTC'});
  try {
    const rejected=await isolate(scoped,base);
    const login=await scoped.request.post(base+'/login',{form:{username,password},maxRedirects:0});
    assert.equal(login.status(),302);
    assert.equal(login.headers().location,'/ops/home');
    const who=await scoped.request.get(base+'/auth/whoami',{maxRedirects:0});
    assert.equal(who.status(),200);
    const principal=await who.json();
    assert(principal.authenticated && principal.role==='operator' && principal.username===username);
    assert.deepEqual([...principal.scopes].sort(),scopes);
    const allowed=await scoped.newPage();
    allowed.on('pageerror',error=>errors.push(error.name));
    assert.equal((await allowed.goto(base+'/ops/events')).status(),200);
    const result=await withdraw(allowed,admin,base,username,input);
    assert.deepEqual(rejected,[]);
    return {...result,error:{...result.error,defaultRecording:restricted.status(),defaultSnapshot:blocked.status()}};
  } finally {
    await scoped.close();
  }
}

async function withdraw(page,admin,base,name,input) {
  const change = async enabled => {
    const url = base + '/ops/api/users/' + encodeURIComponent(name) + (enabled ? '/enable' : '/disable');
    const response = await admin.request.post(url,{headers:{Origin:base},data:{},maxRedirects:0});
    assert.equal(response.status(),200);
    const saved=await response.json();
    assert(saved.status===(enabled?'enabled':'disabled') && saved.user.username===name && saved.user.enabled===enabled);
  };
  const thumbnail=page.locator(row('both')+' img[data-ops-scene-photo]');
  await thumbnail.waitFor();
  const picture=await thumbnail.elementHandle();
  const previous=await picture.evaluate(async img=>{await img.decode();return img.src;});
  await selectLinked(page,input);
  const [access,image] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname===media && new URL(r.url()).searchParams.get('kind')==='access'),
    evidence(page,input,'snapshot'),
  ]);
  assert.equal(access.status(),200);
  assert.deepEqual(await access.json(),{allowed:true});
  const blob = await image.evaluate(n => n.src);
  let denied;
  try {
    denied = await actionResponse(page,(url,r) => url.pathname === media &&
      url.searchParams.get('kind') === 'access' && [401,403].includes(r.status()),() => change(false));
    assert.equal(denied.status(),401);
    // 계정 비활성화는 공통 접근 감시기가 운영 화면 전체를 폐기한다.
    await page.locator('body > [role=alert] a[href="/ops/events"]').waitFor();
    assert.equal(await page.locator('#eventDesk, #eventReviewRows').count(),0);
    await released(image,blob);
    await released(picture,previous);
    assert.equal(await page.locator(preview).count(),0);
  } finally {
    await change(true);
  }
  const list = await admin.request.get(base + '/ops/api/users');
  assert.equal(list.status(),200);
  assert((await list.json()).users.some(user => user.username === name && user.enabled));
  return {normal:{opened:input.snapshot},error:{withdrawn:denied.status()},boundary:{released:true,restored:true}};
}

async function viewerCase(page,base,input) {
  const privateText = /desk-both|event-reference-desk|snapshotPath|clipPath|sourceUrl|debugCounters|rtsp:\/\/|passwordHash|tokenHash/i;
  const safe = text => assert(!privateText.test(text) && !text.includes(input.segment));
  safe(await page.locator('body').innerText());
  assert.equal(await page.locator('#eventDesk, #eventReviewRows, video').count(),0);
  const denied = [];
  const query = new URLSearchParams(identity(input));
  for (const endpoint of [reviews,files + '?' + query,media + '?' + query + '&kind=snapshot',
    media + '?' + query + '&kind=clip',original(input)]) {
    const response = await page.request.get(base + endpoint,{maxRedirects:0});
    assert.equal(response.status(),403);
    safe(await response.text());
    denied.push({path:new URL(response.url()).pathname,status:response.status()});
  }
  return {normal:{routeStatus:403},error:denied,boundary:{noEventData:true}};
}

export async function checkEvents(browser,handle,feature,isolate,input,dir) {
  validateEventsCases(feature);
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(runtime.fixtureMode,false);
  const {roles} = read(runtime.roleStateMapPath);
  const contexts = [];
  const errors = [];
  const results = [],failures=[];
  let verifiedAdmin;
  let stage='roles';
  const closeFailures=[];
  try {
    for (const test of cases) {
      // 각 역할의 독립 조회는 계속한다. 계정 쓰기는 확인한 관리자 컨텍스트에만 허용한다.
      const firstError=errors.length;
      try {
      const context = await browser.newContext({storageState:roles[test.role],serviceWorkers:'block',
        viewport:{width:1600,height:1000},timezoneId:'UTC'});
      contexts.push(context);
      const rejected = await isolate(context,base);
      const who = await context.request.get(base + '/auth/whoami',{maxRedirects:0});
      assert.equal(who.status(),200);
      const principal = await who.json();
      assert(principal.authenticated && principal.role === test.role && principal.username === runtime.auth.usernames[test.role]);
      const page = await context.newPage();
      page.on('pageerror',error => errors.push(error.name));
      const response = await page.goto(base + test.route);
      assert.equal(response.status(),test.role === 'viewer' ? 403 : 200);
      let observed;
      if (test.role === 'admin') {
        verifiedAdmin=context;
        try { observed = await adminCase(page,base,input,dir,runtime.durationIteration && runtime.runId); }
        catch(error) {
          if (!(error instanceof IncompleteMedia)) throw error;
          failures.push(error);
          assert.deepEqual(rejected,[]);
          assert.deepEqual(errors,[]);
          await page.close();
          continue;
        }
      }
      else if (test.role === 'operator') observed = await operatorCase(browser,page,verifiedAdmin,base,input,isolate,errors,runtime.durationEventAccount);
      else observed = await viewerCase(page,base,input);
      assert.deepEqual(rejected,[]);
      assert.deepEqual(errors.slice(firstError),[]);
      results.push({...test,result:'PASS',oracleSha256:feature.files[test.oracle],...observed});
      } catch(error) {failures.push(error);}
    }
    assert.deepEqual(errors,[]);
    // 기존 관리자 검토·철회·viewer 거부가 모두 끝난 다음 소유 사건 하나만 편집한다.
    if(!failures.length && !runtime.durationIteration){
      stage='operator-history';
      results[0].boundary.operatorWrites =
        await operatorHistory(browser,handle,isolate,input,dir,contexts,roles);
      stage='context-close';
    }
  } catch(error) {failures.push(error);}
  finally {
    const closed=await Promise.allSettled(contexts.map(context=>context.close()));
    for(const [index,item] of closed.entries())if(item.status==='rejected'){
      closeFailures.push({context:index+1,error:item.reason?.name ?? 'Error'});
      failures.push(item.reason);
    }
  }
  if(failures.length) {
    try {
      fs.writeFileSync(path.join(dir,'events-partial.json'),JSON.stringify({results,
        missing:cases.filter(t=>!results.some(r=>r.id===t.id)).map(t=>t.id),
        first:failures[0].name,stage:failures[0] instanceof IncompleteMedia?'admin-conflicts':stage,closeFailures,
        operatorHistory:results[0]?.boundary?.operatorWrites?'complete':'incomplete',cleanupOrLater:failures.slice(1).map(e=>e.name)}),{flag:'wx',mode:0o600});
    }catch(error){failures.push(error);}
    throw new AggregateError(failures,'event observations or cleanup failed',{cause:failures[0]});
  }
  return results;
}

// 운영자 저장은 관리자 최초 검토와 다른 창이다. 실제로 달라질 값만 지정한다.
const subject = 'desk-both';
const incident = 'incident:'+subject;
const steps = [
  ['UI-014',{reviewStatus:'needs-follow-up',classification:'false-positive',actionTarget:'operator-follow-up',note:'owned-operator-follow-up'}],
  ...['accept','dismiss','review-needed'].map(action=>['UI-035',{vlmAction:action,vlmActionTarget:'summary',vlmActionNote:'owned-vlm-'+action}]),
  ...[...incidentStates.slice(1),'new'].map(incidentStatus=>['UI-037',{incidentId:incident,incidentStatus,actionTarget:'operator-triage'}]),
  ['UI-061',{correctedFeatureLabel:'owned-correction',featureAliases:['owned-a','owned-b'],reanalysisRequested:true,reanalysisReason:'owned-recheck'}],
];
const actionFor = id => id==='UI-037'?'incident-action-update':
  id==='UI-061'?'operator-feature-correction-update':'event-review-update';
const unique = (items,match) => {
  const selected=items.filter(match);
  assert.equal(selected.length,1,'ambiguous operator event');
  return selected[0];
};
function projectedReview(row,fields) {
  const vlm={vlmAction:'action',vlmActionTarget:'target',vlmActionNote:'note'};
  return Object.fromEntries(Object.keys(fields).map(k=>[k,vlm[k]?row.vlmAction[vlm[k]]:row[k]]));
}
export function assertOperatorEvents(value) {
  assert.equal(value.role,'operator');
  assert.equal(value.scope,'event:read:*');
  assert.equal(value.route,'/ops/events');
  assert.match(value.actorSha256,/^[0-9a-f]{64}$/);
  assert.equal(value.eventId,subject);
  assert.equal(value.readWrites,0);
  assert.equal(value.viewerDenied,403);
  assert.match(value.viewerSha256,/^[0-9a-f]{64}$/);
  assert.equal(value.viewerSha256,value.finalViewerSha256);
  assert.equal(value.summaryLabel,'owned-correction');
  assert.equal(value.initialStatus,'new');
  assert.equal(value.detailStatus,403);
  assert.deepEqual(value.refs,['snapshot','clip']);
  assert.deepEqual(value.before,value.after);
  assert.deepEqual(Object.keys(value.before).sort(),['analysis','events','sources','views']);
  for (const v of Object.values(value.before)) assert.match(v,/^[a-f0-9]{64}$/);
  const audits=new Set();
  assert.equal(value.rows.length,steps.length);
  let status=value.initialStatus;
  for(const [index,[id,expected]] of steps.entries()) {
    const r=value.rows[index];
    assert.equal(r.id,id);
    assert.equal(r.ordinal,index+1);
    assert.equal(r.path,reviews+'/'+subject);
    assert.equal(r.method,'PUT');
    assert.equal(r.status,200);
    assert.equal(r.eventId,subject);
    assert.equal(r.actorSha256,value.actorSha256);
    for (const key of ['selected','submitted','request','response','fresh','file','reentry','auditAfter'])
      assert.deepEqual(r[key],expected,key);
    assert.equal(r.auditAction,actionFor(id));
    assert.equal(r.auditTarget,id==='UI-037'?incident:'event:'+subject);
    assert.match(r.auditIdSha256,/^[0-9a-f]{64}$/);
    assert(!audits.has(r.auditIdSha256)); audits.add(r.auditIdSha256);
    assert.equal(r.beforeStatus,status);
    if (id==='UI-037') {
      assert.notEqual(status,expected.incidentStatus);
      status=expected.incidentStatus;
      assert.equal(r.visibleStatus,status);
      assert.equal(r.visibleBefore,r.beforeStatus);
    }
    assert.equal(r.afterStatus,status);
    assert.equal(r.updatedAtMs,r.auditAtMs);
    assert(Number.isSafeInteger(r.updatedAtMs) && r.updatedAtMs>0);
  }
}

async function operatorHistory(browser,{runtime},isolate,input,dir,contexts,roles) {
  const base=runtime.httpBase;
  const context=await browser.newContext({storageState:roles.operator,serviceWorkers:'block',
    viewport:{width:1600,height:1000},locale:'ko-KR'});
  contexts.push(context);
  const rejected=await isolate(context,base);
  const get=async(request,route)=>{
    const response=await request.get(base+route,{maxRedirects:0});
    assert.equal(response.status(),200);
    return response.json();
  };
  const principal=await get(context.request,'/auth/whoami');
  assert(principal.authenticated && principal.role==='operator' && principal.username===runtime.auth.usernames.operator);
  assert(principal.scopes.includes('event:read:*'));
  const admin=contexts[cases.findIndex(c=>c.role==='admin')].request;
  const viewer=contexts[cases.findIndex(c=>c.role==='viewer')];
  const viewerPage=await viewer.newPage();
  const viewerRead=async()=>{
    const route='/client/api/views/9001/dashboard';
    await viewerPage.goto('about:blank');
    const response=await actionResponse(viewerPage,u=>u.pathname===route,
      ()=>viewerPage.goto(base+'/client/dashboard#view=9001'));
    assert.equal(response.status(),200);
    const data=await response.json();
    const event=unique(data.events.recent,e=>e.eventId===subject);
    const card=viewerPage.locator('button[data-client-event]').nth(data.events.recent.indexOf(event));
    await card.waitFor();
    assert.equal(await card.getAttribute('data-client-event'),'');
    assert.equal(await card.locator('time').getAttribute('datetime'),new Date(event.updateTime).toISOString());
    assert(!((await viewerPage.locator('main').innerHTML()).includes(subject)));
    const surface=await viewerPage.locator('body').evaluate(el=>[el,...el.querySelectorAll('*')]
      .filter(e=>!e.matches('style,script')).map(e=>[...Array.from(e.attributes,a=>a.value),
        ...Array.from(e.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent),e.value]));
    const forbidden=/owned-(operator|correction|recheck|vlm|a\b|b\b)|incident:desk-both|incidentStatus|vlmActionNote|correctedFeatureLabel|reanalysisReason|featureAliases|rtsp[s]?:\/\//i;
    assert(!forbidden.test(JSON.stringify([data,surface])),'viewer received operator fields');
    return hash(JSON.stringify(event));
  };
  const stores=()=>Object.fromEntries(['events','sources','views','analysis'].map(k=>[k,
    hash(fs.readFileSync(k==='events'?runtime.eventStoragePath:runtime.registrySeedPayloadPaths[k]))]));
  const lines=name=>{
    const file=unique(runtime.stateFiles,f=>path.basename(f)==='.media_server.'+name+'.jsonl');
    return fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  };
  const item=async()=>{
    const data=await get(admin,reviews+'/'+subject);
    return unique(data.records,r=>r.event.eventId===subject && r.review.eventId===subject);
  };
  const initial=await item();
  const protectedEvent=JSON.stringify(initial.event);
  const page=await context.newPage(), writes=[], errors=[];
  page.on('pageerror',err=>errors.push(err.name));
  page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method())) writes.push(r);});
  const entry=page.locator('[data-event-review-row][data-event-id="desk-both"]');
  const field=name=>entry.locator('[data-event-review-field="'+name+'"]');
  const open=async()=>{
    const result=await actionResponse(page,u=>u.pathname===reviews,()=>page.goto(base+'/ops/events'));
    assert.equal(result.status(),200);
    await entry.waitFor();
    assert.equal(new URL(page.url()).pathname,'/ops/events');
    assert.equal(await page.locator('nav a[href="/ops/events"]:visible').count(),0);
  };
  await open();
  const detail=await actionResponse(page,u=>u.pathname===files,()=>page.locator(row('both')).click());
  assert.equal(detail.status(),403);
  await page.locator('#eventFilesState[data-state=denied]').waitFor();
  const reference=unique(fs.readFileSync(runtime.eventStoragePath,'utf8').trim().split('\n').map(JSON.parse),e=>e.eventId===subject);
  assert(reference.snapshotPath && reference.clipPath);
  const observed={role:principal.role,scope:'event:read:*',actorSha256:hash(principal.username),route:new URL(page.url()).pathname,
    eventId:initial.event.eventId,initialStatus:initial.review.incidentStatus,readWrites:writes.length,
    detailStatus:detail.status(),refs:['snapshot','clip'],before:stores(),viewerSha256:await viewerRead(),rows:[]};
  assert.equal(observed.readWrites,0);
  const readField=async(name,expected)=>{
    const el=field(name);
    assert(await el.isVisible() && await el.isEnabled());
    if(typeof expected==='boolean')return el.isChecked();
    const value=await el.inputValue();
    return Array.isArray(expected)?value.split(',').map(v=>v.trim()):value;
  };
  const readAll=async fields=>Object.fromEntries(await Promise.all(Object.entries(fields).map(async ([k,v])=>[k,await readField(k,v)])));
  let previous=initial.review;
  for (const [index,[id,expected]] of steps.entries()) {
    const reviewFile=unique(runtime.stateFiles,f=>path.basename(f)==='.media_server.event_reviews.jsonl');
    const prefix=fs.readFileSync(reviewFile);
    const old=new Set(lines('ops_audit').map(e=>e.id));
    const selected={};
    for (const [name,v] of Object.entries(expected)) {
      const el=field(name);
      assert(await el.isVisible() && await el.isEnabled());
      if (typeof v==='boolean') await el.setChecked(v);
      else if(await el.evaluate(e=>e.tagName==='SELECT')) {
        assert.equal(await el.locator('option:enabled').evaluateAll((options,want)=>options.filter(o=>o.value===want).length,v),1);
        assert.deepEqual(await el.selectOption({value:v}),[v]);
      } else await el.fill(Array.isArray(v)?v.join(', '):v);
      selected[name]=await readField(name,v);
    }
    const submitted=await readAll(expected);
    assert.deepEqual(selected,expected); assert.deepEqual(submitted,expected);
    assert.equal(writes.length,index);
    const [put,refreshed]=await Promise.all([
      page.waitForResponse(r=>r.url()===base+reviews+'/'+subject && r.request().method()==='PUT'),
      page.waitForResponse(r=>new URL(r.url()).pathname===reviews && r.request().method()==='GET'),
      entry.locator('[data-event-review-save]').click(),
    ]);
    const body=await put.json();
    assert.equal(put.status(),200); assert.equal(refreshed.status(),200);
    assert.equal(writes.length,index+1); assert.equal(put.request(),writes[index]);
    const request=projectedReview(put.request().postDataJSON(),expected);
    assert.deepEqual(request,expected);
    assert(body.persistent===true && body.review.eventId===subject && body.review.role===principal.role &&
      body.review.actor===principal.username && body.review.incidentWorkflow.eventPostPayloadChanged===false &&
      body.review.vlmAction.eventPostPayloadChanged===false);
    const fresh=await item();
    assert.equal(JSON.stringify(fresh.event),protectedEvent);
    const disk=appendedReview(prefix,fs.readFileSync(reviewFile),subject);
    assert.deepEqual(fresh.review,body.review);
    assert.deepEqual(disk,body.review);
    assert.equal(disk.incidentWorkflow.status,disk.incidentStatus);
    const auditAction=actionFor(id);
    const target=id==='UI-037'?incident:'event:'+subject;
    const list=await get(admin,'/ops/api/audit?area=events&action='+auditAction+'&target='+encodeURIComponent(target));
    const audit=unique(list.entries,e=>!old.has(e.id) && e.action===auditAction && e.target===target);
    assert.equal(audit.role,principal.role); assert.equal(audit.actor,principal.username);
    assert.deepEqual(audit.before,previous); assert.deepEqual(audit.after,disk);
    assert.deepEqual(unique(lines('ops_audit'),e=>e.id===audit.id),audit);
    await open();
    const r={id,ordinal:index+1,eventId:disk.eventId,actorSha256:hash(audit.actor),path:new URL(put.url()).pathname,
      method:put.request().method(),status:put.status(),selected,submitted,request,response:projectedReview(body.review,expected),
      fresh:projectedReview(fresh.review,expected),file:projectedReview(disk,expected),reentry:await readAll(expected),
      auditAfter:projectedReview(audit.after,expected),auditTarget:audit.target,auditAction:audit.action,auditIdSha256:hash(String(audit.id)),
      beforeStatus:audit.before.incidentStatus,afterStatus:audit.after.incidentStatus,
      updatedAtMs:disk.updatedAtMs,auditAtMs:audit.after.updatedAtMs};
    if(id==='UI-037') {
      const panel=page.locator('#event-review-audit-list');
      await panel.locator('.audit-source-label').filter({hasText:/서버 감사 로그|Server audit log/i}).waitFor();
      const articles=panel.locator('article.audit-entry').filter({
        has:page.locator('[data-event-semantic-field="action"][data-event-semantic-value="incident-action-update"]'),
      });
      const matches=await articles.evaluateAll((nodes,owner)=>nodes.map(node=>({
        text:node.querySelector('.audit-entry-meta').innerText,
        changes:Array.from(node.querySelectorAll('.audit-diff-grid pre'),p=>JSON.parse(p.textContent)),
      })).filter(row=>row.text.includes(owner.target)&&row.text.includes(owner.actor)),{target,actor:audit.actor});
      const shown=unique(matches,e=>e.changes[1]?.eventId===subject && e.changes[1].updatedAtMs===disk.updatedAtMs);
      // 서버 원본은 위에서 전부 대조했다. 화면의 compactAuditValue가 깊은 필드를 가린다.
      assert.equal(shown.changes.length,2);
      for(const [i,state] of [previous,disk].entries()){
        for(const key of ['eventId','incidentId','incidentStatus','actionTarget','updatedAtMs'])
          assert.equal(shown.changes[i][key],state[key]);
      }
      r.visibleBefore=shown.changes[0].incidentStatus; r.visibleStatus=shown.changes[1].incidentStatus;
    }
    observed.rows.push(r);
    write(path.join(dir,'operator-event-'+index+'.json'),JSON.stringify(r));
    previous=disk;
  }
  const card=page.locator('[data-operator-feature-correction-event="desk-both"]');
  await card.filter({hasText:'owned-correction'}).waitFor();
  observed.summaryLabel=await field('correctedFeatureLabel').inputValue();
  observed.viewerDenied=(await viewer.request.get(base+reviews,{maxRedirects:0})).status();
  observed.finalViewerSha256=await viewerRead();
  observed.after=stores();
  assert.equal(writes.length,steps.length);
  assert.deepEqual(errors,[]); assert.deepEqual(rejected,[]);
  assertOperatorEvents(observed);
  return observed;
}
