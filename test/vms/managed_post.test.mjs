// 파일 용도: 관리 Event POST의 원문 결속, 실패 및 자원 반환 판독을 오프라인에서 확인한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {observeManagedPost,verifyManagedPostObservation} from '../../scripts/internal/managed_post_observations.mjs';

const sha = value=>createHash('sha256').update(value).digest('hex');
const pack = value=>Buffer.from(JSON.stringify(value));
const identity = bytes=>({bytes:bytes.length,sha256:sha(bytes)});
const encode = bytes=>bytes.toString('base64');
const decode = value=>Buffer.from(value,'base64');
const tapId = 'tap_owned';
const asset = 'imports/va_tracking_event_1280x720_30fps_h264.mp4';
const privateSource = {key:'file::/private/fixture/'+asset,profileKey:'private-profile',clientId:'private-client'};
const source = {key:sha(privateSource.key),profileKey:sha(privateSource.profileKey),sourceKind:'file',route:'http',clientId:sha(privateSource.clientId)};
const receiverUrl = 'http://127.0.0.1:45123/managed-event-post';
const action = {highlight:{enabled:true,mode:'blink',color:'#ff0000',durationMs:100},
  post:{enabled:true,method:'POST',payloadFormat:'media-server.va.event.v1'}};
const bbox = {x:0.25,y:0.25,width:0.5,height:0.5};

function fixture() {
  const original={version:1,receiverUrl,samples:{},phases:{}};
  const sample = (body,value)=>{
    const bytes=pack(body);
    const sha256=sha(bytes);
    original.samples[sha256]=encode(bytes);
    return {...value,sha256};
  };
  const status = (enqueuedCount,sentCount,failedCount,errorHttp)=>{
    const projected={enabled:true,queueSize:0,suppressedCount:0,droppedCount:0,enqueuedCount,sentCount,failedCount,errorHttp};
    return sample({...projected,lastError:errorHttp?'curl: (22) The requested URL returned error: 500':''},projected);
  };
  const media = (at,decodedFrames)=>{
    const tap={tapId,decodedFrames,receivedVideoPackets:decodedFrames+3,decoderErrors:0,hasLatestFrame:true};
    return sample({tap},{...tap,at});
  };
  const resources = activeAnalysisTaps=>{
    const sessionManager={activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps};
    return sample({sessionManager},sessionManager);
  };
  let beforeLedger=Buffer.from('{"eventId":"seed","otherField":"private seed value"}\n');
  function phase(name,startedMs,before,after) {
    const failed=name==='failed';
    const pts=(startedMs+10)*1000000;
    const wire=[],records=[],rawWire=[],events=[];
    const ledgerBefore=beforeLedger;
    const lines=[ledgerBefore];
    let offset=ledgerBefore.length;
    for (const trackId of [1,2]) {
      const timestampMs=startedMs+5;
      const object={trackId,classId:0,class:'person',confidence:0.875,bbox};
      const payload={schema:'media-server.va.event.v1',eventId:'evt_'+timestampMs+'_'+(trackId+(failed?0:2)),
        timestamp:new Date(timestampMs).toISOString(),timestampMs,source:{...source,pts},rule:{id:'9761',type:'presence'},object,action};
      const bytes=pack({...payload,source:{...payload.source,...privateSource}});
      rawWire.push(encode(bytes));
      wire.push({payload,ordinal:trackId,method:'POST',path:'/managed-event-post',status:failed?500:204,...identity(bytes),
        publicSha256:sha(pack(payload)),receivedMs:startedMs+(trackId===1?20:65),sentMs:startedMs+(trackId===1?60:66),
        finished:true,holdExpired:false});
      const value={eventId:'stored-'+startedMs+'-'+trackId,updateTime:Math.trunc(pts/1000000),eventType:'presence',trackId,
        classId:0,className:'person',confidence:0.875,streamId:source.key,metadata:{ruleId:'9761',bbox}};
      const line=Buffer.concat([pack({...value,streamId:privateSource.key,privateRecordField:'keep this raw value'}),Buffer.from('  \n')]);
      lines.push(line);
      records.push({offset,...identity(line),value});
      offset+=line.length;
      events.push({ruleId:'9761',type:'presence',object:{trackId,classId:0,label:'person',score:0.875,box:bbox},
        action:{highlight:action.highlight,post:{enabled:true,path:'/managed-event-post'}}});
    }
    const result={sourceKey:source.key,profileKey:source.profileKey,pts,context:{sourceKind:'file',route:'http',clientId:source.clientId}};
    const body={tapId,hasResult:true,result,events};
    const dispatch=pack({...body,result:{...result,sourceKey:privateSource.key,profileKey:privateSource.profileKey,
      context:{...result.context,clientId:privateSource.clientId}},events:events.map(event=>({...event,
        action:{highlight:event.action.highlight,post:{...action.post,url:receiverUrl}}}))});
    const ledgerAfter=Buffer.concat(lines);
    original.phases[name]={wire:rawWire,dispatch:encode(dispatch),ledger:{before:encode(ledgerBefore),after:encode(ledgerAfter)}};
    beforeLedger=ledgerAfter;
    return {before,after,dispatch:{startedMs,endedMs:startedMs+10,status:200,...identity(dispatch),body},wire,
      media:{before:media(startedMs-5,10),...(failed && {heldStart:media(startedMs+25,11),heldProgress:media(startedMs+40,12)}),
        after:media(startedMs+70,13)},
      ledger:{before:sha(ledgerBefore),beforeBytes:ledgerBefore.length,after:sha(ledgerAfter),afterBytes:ledgerAfter.length,prefixMatched:true,records}};
  }
  const failed=status(2,0,2,500);
  const proof={version:2,asset,ruleId:'9761',tapId,firstFailure:null,
    ownership:{ruleAbsent:404,ruleCreated:200,tapCreated:200,storageOwned:true},receiverRejected:[],
    cleanup:{tap:404,rule:404,receiverClosed:true,portRebound:true,baselineTaps:true},
    resourcesBefore:resources(0),resourcesActive:resources(1),resourcesAfter:resources(0),
    phases:{failed:phase('failed',1000,status(0,0,0,0),failed),recovered:phase('recovered',3200,failed,status(4,2,2,500))}};
  return {proof,original,bytes:reseal(proof,original)};
}

function reseal(proof,original) {
  const bytes=pack(original);
  proof.original=identity(bytes);
  return bytes;
}

test('500, simultaneous decode progress and a fresh 204 with normal returns are required',()=>{
  const {proof,bytes}=fixture();
  assert.deepEqual(verifyManagedPostObservation(proof,bytes),{payload:true,recovery:true,decoderProgress:true});
  for(const mutate of [
    proof=>{proof.firstFailure={stage:'missing source'};},proof=>{proof.cleanup.tap=200;},
    proof=>{proof.cleanupErrors=[{label:'receiver'}];},proof=>{proof.ownership.storageOwned=false;},
    proof=>{proof.receiverRejected.push('unrelated receiver');},proof=>{delete proof.phases.recovered;},
    proof=>{proof.resourcesAfter.activeAnalysisTaps=1;},
    proof=>{proof.phases.failed.wire[0].status=204;},proof=>{proof.phases.failed.wire[0].holdExpired=true;},
    proof=>{proof.phases.failed.wire[0].finished=false;},proof=>{proof.phases.failed.media.heldProgress.decodedFrames=11;},
    proof=>{proof.phases.failed.media.heldProgress.at=1100;},proof=>{proof.phases.recovered.after.sentCount=0;},
    proof=>{proof.phases.recovered.dispatch.startedMs=2500;},proof=>{proof.phases.recovered.ledger.records[0].value.trackId=7;},
    proof=>{proof.phases.recovered.wire[0].payload.object.confidence=0.5;},
    proof=>{const wire=proof.phases.recovered.wire[0]; wire.payload.object.extra=true; wire.publicSha256=sha(pack(wire.payload));},
  ]) {
    const {proof,bytes}=fixture();
    mutate(proof);
    assert.throws(()=>verifyManagedPostObservation(proof,bytes));
  }
});

test('well-formed replacement digests, lengths and missing originals are rejected',()=>{
  const {proof,bytes}=fixture();
  assert.throws(()=>verifyManagedPostObservation(proof));
  assert.throws(()=>verifyManagedPostObservation(proof,bytes.toString()));
  assert.throws(()=>verifyManagedPostObservation(proof,Buffer.concat([bytes,Buffer.from('\n')])));
  for(const mutate of [
    proof=>{proof.phases.failed.dispatch.sha256='0'.repeat(64);},
    proof=>{proof.phases.failed.dispatch.bytes++;},
    proof=>{proof.phases.failed.wire[0].sha256='0'.repeat(64);},
    proof=>{proof.phases.failed.wire[0].bytes++;},
    proof=>{proof.phases.failed.ledger.records[0].sha256='0'.repeat(64);},
    proof=>{proof.phases.failed.ledger.records[0].bytes--;},
    proof=>{proof.phases.failed.ledger.records[0].offset++;},
    proof=>{proof.phases.failed.ledger.beforeBytes++;},
    proof=>{proof.phases.failed.ledger.after='0'.repeat(64);},
    proof=>{proof.phases.failed.media.heldStart.sha256='0'.repeat(64);},
    proof=>{proof.resourcesActive.sha256='0'.repeat(64);},
  ]) {
    const {proof,bytes}=fixture();
    mutate(proof);
    assert.throws(()=>verifyManagedPostObservation(proof,bytes));
  }
});

test('receiver and projection cannot jointly reorder admissions after a 500',()=>{
  const {proof,original}=fixture();
  const row=proof.phases.recovered;
  const raw=original.phases.recovered;
  const body={...JSON.parse(decode(raw.wire[0])),eventId:'evt_'+row.wire[0].payload.timestampMs+'_1'};
  raw.wire[0]=encode(pack(body));
  const item=row.wire[0];
  Object.assign(item,identity(pack(body)));
  item.payload.eventId=body.eventId;
  item.publicSha256=sha(pack(item.payload));
  assert.throws(()=>verifyManagedPostObservation(proof,reseal(proof,original)),/POST sequence or timestamp/);
});

test('resealed file still requires exact wire and ledger bytes, order, source and projections',()=>{
  for(const mutate of [
    (proof,original)=>{original.phases.failed.wire.reverse();},
    (proof,original)=>{original.phases.failed.wire[0]+='=';},
    (proof,original)=>{original.phases.failed.ledger.before=original.phases.recovered.ledger.before;},
    (proof,original)=>{const row=original.phases.recovered.ledger;
      row.after=encode(Buffer.from(decode(row.after).toString().replace('keep this raw value','keep that raw value')));},
    (proof,original)=>{const row=original.phases.recovered.ledger;
      const reversed=decode(row.after).subarray(decode(row.before).length).toString().trimEnd().split('\n').reverse().join('\n')+'\n';
      row.after=encode(Buffer.concat([decode(row.before),Buffer.from(reversed)]));
      Object.assign(proof.phases.recovered.ledger,{after:sha(decode(row.after)),afterBytes:decode(row.after).length});},
    (proof,original)=>{const row=original.phases.failed;
      const changed=pack({...JSON.parse(decode(row.wire[0])),source:{...privateSource,key:'file::/other/'+asset,
        sourceKind:'file',route:'http',pts:1010000000}});
      row.wire[0]=encode(changed); Object.assign(proof.phases.failed.wire[0],identity(changed));},
    (proof,original)=>{const row=original.phases.failed;
      const changed=JSON.parse(decode(row.dispatch)); changed.events[0].action.post.url='http://127.0.0.1:54321/managed-event-post';
      row.dispatch=encode(pack(changed)); Object.assign(proof.phases.failed.dispatch,identity(pack(changed)));},
  ]) {
    const {proof,original}=fixture();
    mutate(proof,original);
    assert.throws(()=>verifyManagedPostObservation(proof,reseal(proof,original)));
  }
});

test('private evidence uses an exclusive 0600 file and failure logs omit returned private content',async t=>{
  const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'managed-post-offline-'));
  t.after(()=>fs.rmSync(stateDir,{recursive:true,force:true}));
  const eventFile=path.join(stateDir,'events.jsonl');
  const originalFile=path.join(stateDir,'private.json');
  fs.writeFileSync(eventFile,'');
  const output=[];
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('{"private":"secret-locator"}',{status:403}));
  const options={base:'http://127.0.0.1:12345',headers:{Authorization:'Bearer fixture-private'},eventFile,stateDir,originalFile,
    report:row=>output.push(JSON.stringify(row))};
  await assert.rejects(()=>observeManagedPost(options),/owned preconditions/);
  assert.equal(fs.statSync(originalFile).mode&0o777,0o600);
  const bytes=fs.readFileSync(originalFile);
  const original=JSON.parse(bytes);
  assert.equal(original.version,1);
  assert.equal(JSON.parse(decode(original.firstHttpFailure.bodyBase64)).private,'secret-locator');
  assert.equal(JSON.parse(output.at(-1)).managedPost.original.sha256,sha(bytes));
  assert.equal(JSON.parse(output[0]).managedPostFailure.firstFailure.lastHttp.status,403);
  assert.doesNotMatch(output.join('\n'),/secret-locator|fixture-private|127\.0\.0\.1/);
  await assert.rejects(()=>observeManagedPost(options),/open private original/);
  assert.deepEqual(fs.readFileSync(originalFile),bytes);
  assert.equal(fetch.mock.callCount(),1);
});
