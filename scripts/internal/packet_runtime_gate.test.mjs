// 파일 용도: 패킷 캐시의 종료와 예약 반환 판정 조건을 검사한다.
import assert from 'node:assert/strict';
import {verifyPacketCacheClosure as verify} from './packet_runtime_gate.mjs';
const row={videoBytes:0,videoCapacity:0,videoPeak:16939,audioBytes:0,audioCapacity:0,audioPeak:0,invalidatedGops:0,valid:1};
const options={configuredSources:1,productExit:0,ownedProcessesGone:true};
const cases=[];
function run(id,type,fn){try{fn();cases.push({id,type,status:'PASS'});}catch(e){cases.push({id,type,status:'FAIL',error:e.message});}}
run('single-source-one-close','positive',()=>assert.equal(verify([row],options).zero,true));
run('six-subscriptions-shared-source-two-close-reports','positive',()=>assert.equal(verify([row,row],options).reports,2));
run('source-scope-missing','negative',()=>assert.throws(()=>verify([row],{...options,configuredSources:undefined}),/fixture-source-scope/));
run('multiple-source-identity-not-proven','negative',()=>assert.throws(()=>verify([row],{...options,configuredSources:2}),/fixture-source-scope/));
run('missing-cache-record','negative',()=>assert.throws(()=>verify([],options),/cache-closure-missing/));
for(const k of ['videoBytes','videoCapacity','audioBytes','audioCapacity'])run('residue-'+k,'negative',()=>assert.throws(()=>verify([{...row,[k]:1}],options),/cache-retained-bytes/));
run('invalid-ledger','negative',()=>assert.throws(()=>verify([{...row,valid:0}],options),/cache-accounting-invalid/));
run('missing-field','negative',()=>assert.throws(()=>verify([{...row,videoPeak:undefined}],options),/cache-row-invalid/));
run('negative-field','negative',()=>assert.throws(()=>verify([{...row,audioPeak:-1}],options),/cache-row-invalid/));
run('nonfinite-field','negative',()=>assert.throws(()=>verify([{...row,videoPeak:NaN}],options),/cache-row-invalid/));
run('failed-product','negative',()=>assert.throws(()=>verify([row],{...options,productExit:1}),/source-termination-unconfirmed/));
run('process-not-cleared','negative',()=>assert.throws(()=>verify([row],{...options,ownedProcessesGone:false}),/source-termination-unconfirmed/));
run('one-good-one-bad','negative',()=>assert.throws(()=>verify([row,{...row,videoCapacity:1}],options),/cache-retained-bytes/));

// 새 수명 집계의 합성 반례. 제품 실행/과거 Runtime 재판정은 하지 않는다.
const {verifyPacketRuntimeLifecycle: lifecycle}=await import('./packet_runtime_gate.mjs');
const key='file::/synthetic/input/owner.mp4',opts={expectedKey:key,productExit:0,ownedProcessesGone:true};
function fixture(){const x=[];for(let i=0;i<6;i++){
 x.push(`[session] auxiliary acquire key=${key} created=${i?'no':'yes'} source_running=${i?'yes':'no'} client=recording:9101`);
 if(i===0)x.push(`[session] auxiliary started source worker key=${key}`);
 x.push('[runtime-debug-counter] shared.subscriber.added role=recorder','[runtime-debug-counter] shared.subscriber.removed role=recorder','[packet-owner] role=recorder queuedBytes=0 queuedCapacity=0 peakBytes=10 peakCapacity=10 acquiredBytes=100 releasedBytes=100 discardedBytes=0 rejectedBytes=0 callbackBytes=0 callbackCapacity=0 valid=1',`[recorder-stop] channel=9101 stopId=${i+1} result=Completed joined=1 unfinished=0 enqueued=10 dequeued=10 overflow=0 cancelled=0 accepted=10 finalized=1 ready=0 catalogApplied=1 reservationRetained=0 ownerReleased=1 acceptedKnown=1 durableStateKnown=1 admitted=10 rejectedBeforeAccept=0 failedAfterAccept=0`);
 }let time=100;const event=(stage,edge,id,beginNs)=>'[shutdown] '+JSON.stringify({ns:time++,stage,edge,id,beginNs});x.push(event('source-worker-stop','begin',100,100));for(let i=0;i<3;i++)x.push(event('source-branch-join','begin',101+i,101+i),event('source-branch-join','end',101+i,101+i));x.push(event('source-worker-stop','end',100,100));x.push('[packet-cache] videoBytes=0 videoCapacity=0 videoPeak=100 audioBytes=0 audioCapacity=0 audioPeak=0 invalidatedGops=0 valid=1','[packet-cache] videoBytes=0 videoCapacity=0 videoPeak=100 audioBytes=0 audioCapacity=0 audioPeak=0 invalidatedGops=0 valid=1');return x.join('\n');}
const base=fixture();
run('actual-one-source-six-subscriptions','positive',()=>{const x=lifecycle(base,opts);assert.equal(x.source.created,1);assert.equal(x.source.reused,5);assert.equal(x.source.branchJoinPairs,3);assert.equal(x.subscriptions.length,6);});
const bad=(id,mutate,reason)=>run(id,'negative',()=>assert.throws(()=>lifecycle(mutate(base),opts),e=>e instanceof Error&&e.message===reason));
bad('source-acquire-missing',s=>s.replace(/^\[session\] auxiliary acquire[^\n]+\n/,''),'source-acquire-count');
bad('source-recreated',s=>s.replace('created=no source_running=yes','created=yes source_running=no'),'source-create-reuse');
bad('source-key-mismatch',s=>s.replace(key,key+'-other'),'source-key-binding');
bad('source-worker-start-missing',s=>s.replace(/^\[session\] auxiliary started[^\n]+\n/m,''),'source-worker-start');
bad('source-stop-end-missing',s=>s.split('\n').filter(x=>!x.includes('"stage":"source-worker-stop","edge":"end"')).join('\n'),'source-worker-stop-count');
bad('source-stop-end-other-id',s=>s.replace('"edge":"end","id":100','"edge":"end","id":999'),'source-worker-stop-unmatched');
bad('source-branch-join-missing',s=>s.split('\n').filter(x=>!x.includes('"edge":"end","id":103')).join('\n'),'source-branch-join-count');
bad('subscription-release-missing',s=>s.replace('[runtime-debug-counter] shared.subscriber.removed role=recorder\n',''),'subscription-lifetime');
bad('subscription-double-release',s=>s+'\n[runtime-debug-counter] shared.subscriber.removed role=recorder','subscription-lifetime');
bad('owner-terminal-missing',s=>s.replace(/^\[packet-owner\][^\n]+\n/m,''),'subscription-terminal-count');
bad('callback-retained',s=>s.replace('callbackBytes=0','callbackBytes=1'),'owner-accounting');
bad('queue-retained',s=>s.replace('queuedBytes=0','queuedBytes=1'),'owner-accounting');
bad('duplicate-byte-release',s=>s.replace('releasedBytes=100','releasedBytes=200'),'owner-accounting');
bad('release-accounting-invalid',s=>s.replace('valid=1','valid=0'),'owner-accounting');
bad('worker-not-joined',s=>s.replace('joined=1','joined=0'),'recorder-owner-retained');
bad('pending-recording-reservation',s=>s.replace('reservationRetained=0','reservationRetained=1'),'recorder-owner-retained');
bad('stop-id-duplicate',s=>s.replace('stopId=2','stopId=1'),'recorder-stop-duplicate');
bad('stop-summary-missing',s=>s.replace(/^\[recorder-stop\][^\n]+\n/m,''),'subscription-terminal-count');
bad('dequeue-accounting-mismatch',s=>s.replace('dequeued=10','dequeued=9'),'recorder-terminal-accounting');
bad('gop-cache-retained',s=>s.replace('videoBytes=0','videoBytes=1'),'cache-retained-bytes');
bad('trace-collection-loss',s=>s+'\n[shutdown-loss] cap','lifecycle-trace-loss');
run('process-exit-unconfirmed','negative',()=>assert.throws(()=>lifecycle(base,{...opts,productExit:null}),/lifecycle-product-termination/));
run('process-remains','negative',()=>assert.throws(()=>lifecycle(base,{...opts,ownedProcessesGone:false}),/lifecycle-product-termination/));

const failed=cases.filter(x=>x.status==='FAIL');console.log(JSON.stringify({cases,pass:cases.length-failed.length,fail:failed.length,positive:cases.filter(x=>x.type==='positive').length,negative:cases.filter(x=>x.type==='negative').length},null,2));process.exitCode=failed.length?1:0;
