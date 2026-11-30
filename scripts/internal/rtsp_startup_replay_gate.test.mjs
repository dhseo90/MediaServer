// 파일 용도: RTSP 시작 재생 증거의 수락과 거부 조건을 검사한다.
import fs from 'node:fs';import path from 'node:path';import vm from 'node:vm';import assert from 'node:assert/strict';import {nativeReplayGate} from './rtsp_startup_replay_gate.mjs';
const normal=JSON.parse(fs.readFileSync(process.argv[2])),failure=JSON.parse(fs.readFileSync(process.argv[3]));const checks=[];
const check=(name,fn)=>{fn();checks.push({name,pass:true});};
check('actual-two-generation-native-consume',()=>assert(nativeReplayGate(normal).pass));
check('actual-publication-failure-no-consume',()=>assert(nativeReplayGate(failure,{publicationFailure:true}).pass));
for(const [name,mutate] of [
 ['schema',d=>d.schema='synthetic'],['RTSP-overclaim',d=>d.actualRtspReplayClaim=true],['owners-missing',d=>d.owners=[]],
 ['callback-missing',d=>d.owners[0].callbacks=[]],['pre-callback-too-late',d=>d.owners[0].callbacks[0].phase=2],
 ['duplicate-callback-receipt',d=>d.owners[0].callbacks[1]=structuredClone(d.owners[0].callbacks[0])],
 ['duplicate-consume',d=>d.owners[0].consumed[1]=structuredClone(d.owners[0].consumed[0])],
 ['foreign-generation',d=>d.owners[0].consumed[0]=structuredClone(d.owners[1].consumed[0])],
 ['replay-incomplete',d=>d.owners[0].flushed=1],['consume-missing',d=>d.owners[0].consumed.pop()],
 ['wrong-payload',d=>d.owners[0].consumed[0].bytes='00'],['wrong-PTS',d=>d.owners[0].consumed[0].pts=1],
 ['same-thread-callback',d=>d.owners[0].callbacks[0].thread=d.owners[0].mainThread],
 ['publication-order',d=>d.owners[0].startReturn=d.owners[0].startBegin],['owner-live',d=>d.owners[0].weakOwnerExpired=0],
 ['pending-residue',d=>d.owners[0].pendingAtDestroyZero=0],['rejected-callback-ran',d=>d.owners[0].rejectedCallbackCalls=1],
 ['repeat-Start-accepted',d=>d.owners[0].repeatedStartRejected=0]
])check(name+'-rejected',()=>{const d=structuredClone(normal);mutate(d);assert(!nativeReplayGate(d).pass);});
check('failure-consume-rejected',()=>{const d=structuredClone(failure);d.owners[0].consumed=normal.owners[0].consumed;assert(!nativeReplayGate(d,{publicationFailure:true}).pass);});
check('failure-publication-accepted-rejected',()=>{const d=structuredClone(failure);d.owners[0].publicationAccepted=1;assert(!nativeReplayGate(d,{publicationFailure:true}).pass);});
const runner=fs.readFileSync(new URL('./memory_integration_runtime.mjs',import.meta.url),'utf8');const block=runner.slice(runner.indexOf('// Startup scope contract:'),runner.indexOf("fs.writeFileSync(path.join(out,'plan.json')"));
const context=()=>({R:'/run',path,process:{env:{MEDIA_INTEGRATION_STARTUP_CONTRACT:'native-plus-runtime-v1'}},need:(v,m)=>assert(v,m),build:{productSourceFingerprint:'source',archiveSha256:'archive'},direct:{startupReplay:{qualified:true,productSourceFingerprint:'source',archiveSha256:'archive',tracePath:'direct/native.json',traceSha256:'trace'}},sha:p=>p==='/run/direct/native.json'?'trace':'other',fs:{readFileSync:()=>JSON.stringify(normal)},nativeReplayGate,plan:{}});
check('actual-Runtime-preflight-accept',()=>vm.runInNewContext(block,context()));
for(const [name,mutate] of [['unqualified',c=>c.direct.startupReplay.qualified=false],['source',c=>c.direct.startupReplay.productSourceFingerprint='wrong'],['archive',c=>c.direct.startupReplay.archiveSha256='wrong'],['trace-hash',c=>c.direct.startupReplay.traceSha256='wrong'],['external-proof',c=>c.direct.startupReplay.tracePath='../foreign'],['contract-missing',c=>delete c.process.env.MEDIA_INTEGRATION_STARTUP_CONTRACT],['missing-proof',c=>delete c.direct.startupReplay],['consume-incomplete',c=>c.fs.readFileSync=()=>JSON.stringify({...normal,owners:[]})]])check('Runtime-'+name+'-rejected',()=>{const c=context();mutate(c);assert.throws(()=>vm.runInNewContext(block,c));});
check('strict-historical-oracle-retained',()=>assert(runner.includes("if(process.env.MEDIA_INTEGRATION_REQUIRE_STARTUP_PENDING==='1')need(result.finalRuntime.debugCounters.rtspPendingQueueFlushedCount>0,'changed startup pending handoff not observed')")));
console.log(JSON.stringify({status:'PASS',pass:checks.length,fail:0,checks}));
