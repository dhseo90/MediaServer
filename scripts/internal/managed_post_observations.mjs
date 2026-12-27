// 파일 용도: 관리 서버의 Event POST 실패·회복 및 디코더 진척을 수집하고 재판독한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {createServer} from 'node:http';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';
import {bindReviewEventPost,verifyReviewEventWire} from '../../test/vms/events_browser.mjs';

const api = '/lab/analysis/';
const ruleId = '9761';
const ruleRoute = api+'rules/'+ruleId;
const asset = 'imports/va_tracking_event_1280x720_30fps_h264.mp4';
const sinkPath = '/managed-event-post';
const phases = [['failed',500],['recovered',204]];
const digest = bytes=>createHash('sha256').update(bytes).digest('hex');
const sha = value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);
const count = value=>Number.isSafeInteger(value) && value>=0;
const counterNames = ['enqueuedCount','sentCount','failedCount','droppedCount','suppressedCount','queueSize'];
const resourceNames = ['activeSessions','resourceActiveSessions','activeAnalysisTaps'];
const interesting = (body,names)=>Object.fromEntries(names.map(name=>[name,body[name]]));
const listen = (server,port)=>new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve));
const close = server=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
const byteIdentity = bytes=>({bytes:bytes.length,sha256:digest(bytes)});
const encode = bytes=>bytes.toString('base64');
const decode = text=>{
  assert(typeof text==='string','missing original bytes');
  const bytes=Buffer.from(text,'base64');
  assert(encode(bytes)===text,'invalid original encoding');
  return bytes;
};
const parse = bytes=>{
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { throw new Error('invalid managed POST original JSON'); }
};
const same = (actual,expected,label)=>assert(isDeepStrictEqual(actual,expected),label+' differs');
const mediaNames = ['tapId','decodedFrames','receivedVideoPackets','decoderErrors','hasLatestFrame'];
const expectedHighlight = {enabled:true,mode:'blink',color:'#ff0000',durationMs:100};

function statusFields(body) {
  assert(typeof body.enabled==='boolean' && counterNames.every(key=>count(body[key])),'invalid Event POST status');
  return {...interesting(body,['enabled',...counterNames]),errorHttp:Number(body.lastError.match(/returned error:\s*(500)\b/)?.[1]??0)};
}

function mediaFields(body) {
  const {tap}=body;
  assert(typeof tap.tapId==='string' && /^[\w-]+$/.test(tap.tapId) && typeof tap.hasLatestFrame==='boolean' &&
    ['decodedFrames','receivedVideoPackets','decoderErrors'].every(key=>count(tap[key])),'invalid Event POST tap status');
  return interesting(tap,mediaNames);
}

function resourceFields(body) {
  assert(resourceNames.every(key=>count(body.sessionManager[key])),'invalid Event POST runtime status');
  return interesting(body.sessionManager,resourceNames);
}

function checkBox(box) {
  assert(Object.keys(box).length===4 && ['x','y','width','height'].every(key=>Number.isFinite(box[key])),
    'invalid managed Event POST bounding box');
}

function publicWire(wire) {
  const {source} = wire;
  assert(typeof source.key==='string' && source.key.startsWith('file::') && source.key.endsWith('/'+asset),'unexpected POST source');
  assert(source.sourceKind==='file' && source.route==='http' && wire.rule.type==='presence' && wire.object.class==='person',
    'unexpected managed POST identity');
  same(wire.action.highlight,expectedHighlight,'POST highlight');
  return {...wire,source:{...source,key:digest(source.key),profileKey:digest(source.profileKey),clientId:digest(source.clientId)}};
}

function projectDispatch(body,url) {
  assert(body.hasResult && Array.isArray(body.events),'missing eligible POST analysis result');
  const events = body.events.filter(event=>event.action.post.enabled);
  assert(events.length>0 && events.every(event=>event.ruleId===ruleId && event.action.post.url===url &&
    event.action.post.method==='POST' && event.action.post.payloadFormat==='media-server.va.event.v1'),'unexpected dispatch sender');
  const {sourceKey,profileKey,pts,context} = body.result;
  assert(typeof sourceKey==='string' && sourceKey.startsWith('file::') && sourceKey.endsWith('/'+asset),'unexpected dispatch source');
  assert(/^[\w-]+$/.test(body.tapId) && count(pts) && context.sourceKind==='file' && context.route==='http','unexpected dispatch identity');
  return {tapId:body.tapId,hasResult:true,
    result:{sourceKey:digest(sourceKey),profileKey:digest(profileKey),pts,
      context:{sourceKind:context.sourceKind,route:context.route,clientId:digest(context.clientId)}},
    events:events.map(({ruleId,type,object,action})=>{
      assert(type==='presence' && object.label==='person' && count(object.classId) && count(object.trackId) &&
        Number.isFinite(object.score),'unexpected dispatch event');
      checkBox(object.box);
      same(action.highlight,expectedHighlight,'dispatch highlight');
      return {ruleId,type,object:interesting(object,['trackId','classId','label','score','box']),
        action:{highlight:action.highlight,post:{enabled:true,path:sinkPath}}};
    })};
}

function projectRecord(body) {
  const metadata = {ruleId:body.metadata?.ruleId,bbox:body.metadata?.bbox ?? body.metadata?.vlmEvidenceRefs?.bboxCrop?.bbox};
  assert(typeof body.eventId==='string' && /^[\w.:-]+$/.test(body.eventId) && body.eventType==='presence' && body.className==='person' &&
    [body.updateTime,body.classId,body.trackId].every(count) && Number.isFinite(body.confidence),'unexpected stored event');
  checkBox(metadata.bbox);
  return {...interesting(body,['eventId','updateTime','eventType','trackId','classId','className','confidence']),
    streamId:digest(body.streamId),metadata};
}

// 새 행의 개행을 포함한 원문 위치와 길이를 유지한다. 대상 외 행도 앞선 원장 바이트에 남는다.
function appendedRecords(before,after) {
  assert((!before.length || before.at(-1)===10) && after.subarray(0,before.length).equals(before),
    'EventRecord pre-dispatch prefix changed');
  assert(after.at(-1)===10,'incomplete EventRecord append');
  const rows=[];
  for(let offset=before.length;offset<after.length;){
    const next=after.indexOf(10,offset)+1;
    const line=after.subarray(offset,next);
    const row=parse(line);
    if(row.metadata?.ruleId===ruleId) rows.push({offset,...byteIdentity(line),value:projectRecord(row)});
    offset=next;
  }
  return rows;
}

function checkedWire(bytes) {
  try { return publicWire(verifyReviewEventWire(bytes,[])); }
  catch { throw new Error('invalid managed Event POST wire'); }
}

function sampleReferences(proof) {
  return [proof.resourcesBefore,proof.resourcesActive,proof.resourcesAfter,
    ...Object.values(proof.phases).flatMap(phase=>[phase.before,phase.after,...Object.values(phase.media)])].filter(Boolean);
}

function sameMedia(a,b) {
  return a.tapId===b.tapId && a.hasLatestFrame===true && b.hasLatestFrame===true &&
    a.decoderErrors===b.decoderErrors && b.decodedFrames>a.decodedFrames && b.receivedVideoPackets>a.receivedVideoPackets;
}

// 재판독은 브라우저나 HTTP 연결 없이 동일 수신 본문의 필드·타입과 시간·저장 대응을 검사한다.
export function verifyManagedPostObservation(proof,originalBytes) {
  assert.equal(proof.version,2);
  assert(Buffer.isBuffer(originalBytes),'managed POST original Buffer required');
  same(byteIdentity(originalBytes),proof.original,'managed POST original file');
  const original=parse(originalBytes);
  assert.equal(original.version,1);
  assert(/^http:\/\/127\.0\.0\.1:[1-9]\d*\/managed-event-post$/.test(original.receiverUrl),'invalid original receiver');
  assert.deepEqual(Object.keys(original.phases),phases.map(([name])=>name));
  if(proof.registryAssets || original.registryAssets){
    assert.deepEqual(proof.registryAssets,original.registryAssets,'unsealed registry window');
    const {before,after,start,end,requests}=proof.registryAssets;
    assert.deepEqual(before,after,'registry changed during assets');
    assert(sha(before.file) && Number.isSafeInteger(requests) && requests>=12 && requests%2===0 && Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
      start<=end && start>=Math.max(...proof.phases.failed.wire.map(w=>w.sentMs)) &&
      end<=proof.phases.recovered.dispatch.startedMs,'foreign asset interval');
    assert.deepEqual(before.responses.map(r=>r.route),['/lab/analysis/profiles','/lab/analysis/rules',
      '/lab/analysis/va-rules','/ops/api/vlm/profiles']);
    assert(before.responses.every(row=>row.status===200 && sha(row.sha256)));
  }
  const referenceKeys=[...new Set(sampleReferences(proof).map(row=>row.sha256))].sort();
  same(Object.keys(original.samples).sort(),referenceKeys,'original sample set');
  const verifySample=(sample,project,extra={})=>{
    assert(sha(sample.sha256),'invalid sample digest');
    const bytes=decode(original.samples[sample.sha256]);
    assert.equal(digest(bytes),sample.sha256);
    same(sample,{...project(parse(bytes)),sha256:sample.sha256,...extra},'original status projection');
  };
  assert.equal(proof.asset,asset);
  assert.equal(proof.ruleId,ruleId);
  assert.match(proof.tapId,/^[\w-]+$/);
  assert.equal(proof.firstFailure,null);
  assert(!Object.hasOwn(proof,'cleanupErrors'));
  assert.deepEqual(proof.cleanup,{tap:404,rule:404,receiverClosed:true,portRebound:true,baselineTaps:true});
  assert.deepEqual(proof.ownership,{ruleAbsent:404,ruleCreated:200,tapCreated:200,storageOwned:true});
  assert.deepEqual(proof.receiverRejected,[]);
  for(const snapshot of [proof.resourcesBefore,proof.resourcesActive,proof.resourcesAfter]) {
    verifySample(snapshot,resourceFields);
  }
  assert.equal(proof.resourcesBefore.activeAnalysisTaps,0);
  assert.equal(proof.resourcesActive.activeAnalysisTaps,1);
  assert.deepEqual(interesting(proof.resourcesAfter,resourceNames),interesting(proof.resourcesBefore,resourceNames));
  assert.deepEqual(Object.keys(proof.phases),phases.map(([name])=>name));
  let prior,priorLedger,priorSequence=0n;
  const wireIds = new Set(), storedIds = new Set();
  for (const [name,status] of phases) {
    const row = proof.phases[name];
    const {before,after,dispatch,wire,ledger,media} = row;
    const raw=original.phases[name];
    const dispatchOriginal=decode(raw.dispatch);
    same(interesting(dispatch,['bytes','sha256']),byteIdentity(dispatchOriginal),'dispatch original');
    same(dispatch.body,projectDispatch(parse(dispatchOriginal),original.receiverUrl),'dispatch projection');
    assert(dispatch.status===200 && dispatch.startedMs<=dispatch.endedMs);
    assert(dispatch.body.tapId===proof.tapId && dispatch.body.hasResult===true);
    assert(sha(dispatch.body.result.sourceKey) && sha(dispatch.body.result.profileKey) && sha(dispatch.body.result.context.clientId));
    assert.equal(dispatch.body.events.length,wire.length);
    assert(wire.length>0 && ledger.records.length===wire.length && raw.wire.length===wire.length);
    const beforeLedger=decode(raw.ledger.before),afterLedger=decode(raw.ledger.after);
    assert(beforeLedger.length===ledger.beforeBytes && afterLedger.length===ledger.afterBytes);
    assert(digest(beforeLedger)===ledger.before && digest(afterLedger)===ledger.after);
    assert(ledger.after!==ledger.before && ledger.prefixMatched===true);
    same(ledger.records,appendedRecords(beforeLedger,afterLedger),'appended EventRecord originals');
    verifySample(before,statusFields);
    verifySample(after,statusFields);
    assert(before.enabled===true && after.enabled===true);
    assert(counterNames.every(key=>count(before[key]) && count(after[key])));
    assert(before.queueSize===0 && after.queueSize===0);
    assert.equal(after.enqueuedCount-before.enqueuedCount,wire.length);
    assert.equal(after.sentCount-before.sentCount,status===204?wire.length:0);
    assert.equal(after.failedCount-before.failedCount,status===500?wire.length:0);
    assert.equal(after.droppedCount,before.droppedCount);
    assert.equal(after.suppressedCount,before.suppressedCount);
    assert.equal(after.errorHttp,500);
    if (prior) {
      assert.deepEqual(before,prior.after);
      assert.equal(ledger.before,prior.ledger.after);
      assert(beforeLedger.equals(priorLedger),'previous phase ledger changed');
      assert(dispatch.startedMs>=Math.max(...prior.wire.map(item=>item.payload.timestampMs))+2100);
    }
    const matched = new Set();
    for (const [index,item] of wire.entries()) {
      assert.equal(item.ordinal,index+1);
      assert(item.status===status && item.path===sinkPath && item.method==='POST' && item.finished===true);
      const bytes=decode(raw.wire[index]);
      assert(bytes.length>0 && bytes.length<=65536);
      same(interesting(item,['bytes','sha256']),byteIdentity(bytes),'received POST original');
      const payload=checkedWire(bytes);
      same(item.payload,payload,'received POST projection');
      assert.equal(digest(JSON.stringify(item.payload)),item.publicSha256);
      assert(sha(payload.source.key) && sha(payload.source.profileKey) && sha(payload.source.clientId));
      assert(dispatch.startedMs<=payload.timestampMs && payload.timestampMs<=dispatch.endedMs &&
        payload.timestampMs<=item.receivedMs && item.receivedMs<=item.sentMs);
      assert(!wireIds.has(payload.eventId));
      wireIds.add(payload.eventId);
      // 한 제품의 발급 순번은 두 접수 창에 걸쳐 증가한다. 다른 작업·억제의 빈 번호는 허용한다.
      const identity=/^evt_(\d+)_([1-9]\d*)$/.exec(payload.eventId);
      assert(identity && identity[1]===String(payload.timestampMs) && BigInt(identity[2])>priorSequence,
        'POST sequence or timestamp differs');
      priorSequence=BigInt(identity[2]);
      const record=ledger.records[index];
      assert(sha(record.sha256) && record.value.eventId && !storedIds.has(record.value.eventId));
      storedIds.add(record.value.eventId);
      matched.add(record.value.eventId);
      // 전송과 파일 저장은 동일 events 벡터의 순서다. 동일 PTS와 객체의 다음 접수도 구분한다.
      bindReviewEventPost({...dispatch.body,events:[dispatch.body.events[index]]},payload,record.value);
    }
    assert.equal(matched.size,ledger.records.length);
    for (const sample of [media.before,media.after,...(name==='failed'?[media.heldStart,media.heldProgress]:[])]) {
      verifySample(sample,mediaFields,{at:sample.at});
      assert.equal(sample.tapId,proof.tapId);
      assert(count(sample.at));
      assert(sample.hasLatestFrame===true && sha(sample.sha256));
    }
    assert(sameMedia(media.before,media.after) && media.before.at<=dispatch.startedMs);
    assert(media.after.at>=Math.max(...wire.map(item=>item.sentMs)));
    if (name==='failed') {
      const first = wire[0];
      assert(first.holdExpired===false && first.receivedMs<=media.heldStart.at &&
        dispatch.endedMs<=media.heldStart.at && media.heldStart.at<media.heldProgress.at && media.heldProgress.at<first.sentMs);
      assert(sameMedia(media.heldStart,media.heldProgress));
    }
    prior = row;
    priorLedger=afterLedger;
  }
  return {payload:true,recovery:true,decoderProgress:true};
}

async function receiver() {
  const rejected = [];
  let current, release;
  const server = createServer((request,response)=>{
    if (request.socket.remoteAddress!=='127.0.0.1' || request.method!=='POST' || request.url!==sinkPath || !current) {
      rejected.push('unexpected receiver request');
      response.writeHead(404).end();
      return;
    }
    const phase = current;
    let size = 0;
    const chunks = [];
    request.on('data',chunk=>{size+=chunk.length; if(size<=65536)chunks.push(chunk);});
    request.once('error',()=>rejected.push('incomplete receiver request'));
    request.once('end',()=>{
      try {
        assert(size>0 && size<=65536);
        const bytes = Buffer.concat(chunks);
        phase.originals.push(encode(bytes));
        assert(/^application\/json(?:;|$)/i.test(request.headers['content-type']??''));
        const payload = checkedWire(bytes);
        const receipt = {ordinal:phase.rows.length+1,method:'POST',path:sinkPath,status:phase.status,bytes:size,
          sha256:digest(bytes),publicSha256:digest(JSON.stringify(payload)),payload,receivedMs:Date.now()};
        phase.rows.push(receipt);
        const finish = holdExpired=>{
          receipt.holdExpired = holdExpired;
          receipt.sentMs = Date.now();
          response.once('finish',()=>{receipt.finished=true;});
          response.once('close',()=>{if(!response.writableFinished)rejected.push('incomplete receiver response');});
          response.writeHead(phase.status).end();
        };
        if (phase.status===500 && receipt.ordinal===1) {
          const timer = setTimeout(()=>{release=null; finish(true);},1500);
          release = ()=>{clearTimeout(timer); release=null; finish(false);};
        } else finish(false);
      } catch {
        rejected.push('invalid receiver payload');
        response.writeHead(400).end();
      }
    });
  });
  server.requestTimeout=3000;
  await listen(server,0);
  server.on('error',()=>rejected.push('receiver error'));
  const {port} = server.address();
  return {url:'http://127.0.0.1:'+port+sinkPath,rejected,release:()=>release?.(),
    phase(status,rows,originals){current={status,rows,originals};},
    async close(cleanup){
      release?.();
      const closing=close(server);
      server.closeAllConnections();
      await closing;
      cleanup.receiverClosed=true;
      const probe=createServer();
      await listen(probe,port);
      await close(probe);
      cleanup.portRebound=true;
    }};
}

const inputRule = url=>({id:ruleId,enabled:true,priority:100,match:{sourceKind:'file',route:'http'},analysis:{classes:['person']},
  event:{type:'presence',minConfidence:0.25,region:{type:'polygon',points:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]}},
  eventActions:{highlight:{enabled:true,mode:'blink',target:'matched-object',durationMs:100,color:'#ff0000'},
    post:{enabled:true,method:'POST',url,payloadFormat:'media-server.va.event.v1'}}});

export async function observeManagedPost({base,headers,eventFile,stateDir,report,originalFile,between}) {
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(path.dirname(fs.realpathSync(eventFile)),fs.realpathSync(stateDir));
  assert(typeof originalFile==='string' && path.isAbsolute(originalFile),'absolute managed POST original path required');
  const proof = {version:2,asset,ruleId,firstFailure:null,ownership:{},phases:{},receiverRejected:[],cleanup:{}};
  const originals={version:1,phases:{},samples:{}};
  const samples=new Map();
  let ownedRule=false, tapRoute, sink, baselineTaps, stage='initial', first, lastHttp;
  let originalFd, currentOriginal, sealed;
  const fetchJson = async(route,method='GET',expected=200,data,observe)=>{
    const startedMs=Date.now();
    const response=await fetch(base+route,{method,headers:{...headers,'Content-Type':'application/json'},
      ...(data && {body:JSON.stringify(data)}),redirect:'error',signal:AbortSignal.timeout(2500)});
    const bytes=Buffer.from(await response.arrayBuffer());
    lastHttp={route,method,status:response.status,...byteIdentity(bytes),startedMs,endedMs:Date.now()};
    if (observe) observe(bytes);
    try {
      assert.equal(response.status,expected,'unexpected managed POST HTTP status');
      return {...lastHttp,body:parse(bytes)};
    } catch (error) {
      originals.firstHttpFailure??={...lastHttp,bodyBase64:encode(bytes)};
      throw error;
    }
  };
  const poll = async(read,ms=2500)=>{
    const deadline=Date.now()+ms;
    do {
      const answer=await read();
      if (answer) return answer;
      await delay(35);
    } while(Date.now()<deadline);
    throw new Error('managed POST observation deadline');
  };
  const sample = route=>fetchJson(route,'GET',200,undefined,bytes=>samples.set(digest(bytes),bytes));
  const status = async()=>{
    const {body,sha256}=await sample(api+'event-post/status');
    return {...statusFields(body),sha256};
  };
  const media = async()=>{
    const {body,sha256,endedMs}=await sample(tapRoute);
    return {...mediaFields(body),at:endedMs,sha256};
  };
  const resources = async()=>{
    const {body,sha256}=await sample('/ops/api/runtime/status');
    return {...resourceFields(body),sha256};
  };
  const listTaps = async()=> (await fetchJson(api+'taps')).body.taps.map(row=>row.tapId).sort();
  const postRules = async()=>[
    ...(await fetchJson(api+'rules')).body.rules,
    ...(await fetchJson(api+'va-rules')).body.vaRules,
  ].filter(rule=>rule.eventActions?.post?.enabled===true);
  const ledger = ()=>fs.readFileSync(eventFile);
  try {
    stage='open private original';
    originalFd=fs.openSync(originalFile,'wx',0o600);
    fs.fchmodSync(originalFd,0o600);
    stage='owned preconditions';
    baselineTaps = await listTaps();
    assert.equal(baselineTaps.length,0,'another analysis tap is active');
    proof.resourcesBefore=await resources();
    assert.equal((await postRules()).length,0,'unowned Event POST rule');
    proof.ownership.ruleAbsent = (await fetchJson(ruleRoute,'GET',404)).status;
    const {body:storage}=await fetchJson(api+'event-storage/status');
    assert(storage.enabled===true && path.resolve(storage.path)===eventFile && path.resolve(storage.activePath)===eventFile,
      'unowned EventRecord storage');
    proof.ownership.storageOwned=true;
    sink=await receiver();
    originals.receiverUrl=sink.url;
    proof.receiverRejected=sink.rejected;
    stage='create owned rule';
    const creation=await fetchJson(ruleRoute,'PUT',200,inputRule(sink.url));
    ownedRule=creation.body.status==='created' && creation.body.rule?.id===ruleId;
    assert(ownedRule,'owned rule creation was not acknowledged');
    proof.ownership.ruleCreated=creation.status;
    stage='create owned tap';
    const input=new URLSearchParams({file:asset,va:'1',fps:'8',maxQueue:'1',trackIds:'1',trackTrails:'1'});
    const created=await fetchJson(api+'taps?'+input,'POST');
    assert.match(created.body.tapId??'',/^[\w-]+$/);
    proof.tapId=created.body.tapId;
    tapRoute=api+'taps/'+encodeURIComponent(proof.tapId);
    proof.ownership.tapCreated=created.status;
    proof.resourcesActive=await poll(async()=>{
      const sample=await resources();
      return sample.activeAnalysisTaps===1 && sample;
    });
    for(const [name,httpStatus] of phases){
      const row=proof.phases[name]={wire:[],media:{},ledger:{}};
      currentOriginal=originals.phases[name]={wire:[],ledger:{}};
      stage=name+' preconditions';
      const destinations=await postRules();
      assert(destinations.length===1 && destinations[0].id===ruleId && destinations[0].eventActions.post.url===sink.url,
        'unowned Event POST destination');
      sink.phase(httpStatus,row.wire,currentOriginal.wire);
      row.before=await status();
      assert(row.before.enabled && row.before.queueSize===0,'Event POST is disabled or busy');
      const before=ledger();
      row.ledger.before=digest(before);
      row.ledger.beforeBytes=before.length;
      currentOriginal.ledger.before=encode(before);
      const events=tapRoute+'/events';
      await poll(async()=>{
        const {body}=await fetchJson(events);
        return body.hasResult && body.events.some(event=>event.action.post.enabled) && projectDispatch(body,sink.url);
      });
      row.media.before=await media();
      stage=name+' dispatch and receiver';
      const dispatch=await fetchJson(events+'?dispatch=1','GET',200,undefined,bytes=>{currentOriginal.dispatch=encode(bytes);});
      row.dispatch={...dispatch,body:projectDispatch(dispatch.body,sink.url)};
      if (name==='failed') {
        const wire=await poll(()=>row.wire[0]);
        row.media.heldStart=await media();
        stage='decoder progress during held POST';
        row.media.heldProgress=await poll(async()=>{
          assert(!wire.sentMs,'receiver hold ended before decoder progress');
          const sample=await media();
          return sameMedia(row.media.heldStart,sample) && sample;
        },1100);
        // 수신 응답 시각과 마지막 디코더 표본 시각을 밀리초 경계에서도 구별한다.
        await delay(5);
        sink.release();
      }
      stage=name+' dispatcher drain and storage';
      row.after=await poll(async()=>{
        const current=await status();
        const n=row.dispatch.body.events.length;
        return current.queueSize===0 && current.sentCount+current.failedCount===row.before.sentCount+row.before.failedCount+n &&
          row.wire.length===n && row.wire.every(item=>item.finished) && current;
      });
      const records=await poll(()=>{
        const bytes=ledger();
        currentOriginal.ledger.after=encode(bytes);
        row.ledger.after=digest(bytes);
        row.ledger.afterBytes=bytes.length;
        row.ledger.prefixMatched=bytes.subarray(0,before.length).equals(before);
        assert(row.ledger.prefixMatched,'EventRecord pre-dispatch prefix changed');
        if (bytes.at(-1)!==10 || bytes.length===before.length) return false;
        row.ledger.records=appendedRecords(before,bytes);
        return row.ledger.records.length===row.wire.length;
      });
      assert(records);
      stage=name+' decoder return';
      row.media.after=await poll(async()=>{
        const sample=await media();
        return sameMedia(row.media.before,sample) && sample;
      });
      if (name==='failed') {
        assert(row.after.errorHttp===500 && row.after.failedCount-row.before.failedCount===row.wire.length,
          'first receiver HTTP 500 was not counted');
        // 기존 대기 구간을 사용하고 회복 전송이 시작되기 전에 동일한 소유자의 실물 원본을 봉인한다.
        if(between){
          stage='registry asset comparison';
          proof.registryAssets=await between();
          originals.registryAssets=proof.registryAssets;
        }
        await delay(Math.max(0,Math.max(...row.wire.map(item=>item.payload.timestampMs))+2120-Date.now()));
      }
    }
  } catch (error) {
    first=error;
    proof.firstFailure={stage,error:error.name,assertion:error.code??null,lastHttp};
  }
  const cleanupErrors=[];
  const cleanup = async (label,action)=>{
    try { await action(); }
    catch (error) { cleanupErrors.push({label,error:error.name,lastHttp}); }
  };
  if (first) {
    if (currentOriginal && Object.hasOwn(currentOriginal.ledger,'before') && !Object.hasOwn(currentOriginal.ledger,'after')) {
      await cleanup('failed ledger snapshot',()=>{currentOriginal.ledger.after=encode(ledger());});
    }
    await cleanup('report first failure',()=>report({managedPostFailure:proof}));
  }
  if (tapRoute) await cleanup('tap',async()=>{
    await fetchJson(tapRoute,'DELETE');
    proof.cleanup.tap=(await fetchJson(tapRoute,'GET',404)).status;
  });
  if (ownedRule) await cleanup('rule',async()=>{
    const current=await fetchJson(ruleRoute);
    assert(current.body.rule?.id===ruleId && current.body.rule.eventActions?.post?.url===sink.url,'rule ownership changed');
    await fetchJson(ruleRoute,'DELETE');
    proof.cleanup.rule=(await fetchJson(ruleRoute,'GET',404)).status;
  });
  if (sink) await cleanup('receiver',()=>sink.close(proof.cleanup));
  if (baselineTaps) await cleanup('baseline taps',async()=>{
    assert.deepEqual(await listTaps(),baselineTaps);
    if (proof.resourcesBefore) {
      proof.resourcesAfter=await poll(async()=>{
        const sample=await resources();
        return resourceNames.every(key=>sample[key]===proof.resourcesBefore[key]) && sample;
      });
    }
    proof.cleanup.baselineTaps=true;
  });
  if (originalFd!==undefined) {
    await cleanup('seal private original',()=>{
      try {
        for(const {sha256} of sampleReferences(proof)) originals.samples[sha256]=encode(samples.get(sha256));
        sealed=Buffer.from(JSON.stringify(originals)+'\n');
        fs.writeFileSync(originalFd,sealed);
        proof.original=byteIdentity(sealed);
      } finally { fs.closeSync(originalFd); }
    });
  }
  if (cleanupErrors.length) proof.cleanupErrors=cleanupErrors;
  if (!first && !cleanupErrors.length) {
    try { verifyManagedPostObservation(proof,sealed); }
    catch(error) { first=error; proof.firstFailure={stage:'replay',error:error.name,assertion:error.code??null}; }
  }
  report({managedPost:proof});
  if(first || cleanupErrors.length) throw new Error('managed POST observation or cleanup failed: '+(proof.firstFailure?.stage??cleanupErrors[0].label));
}
