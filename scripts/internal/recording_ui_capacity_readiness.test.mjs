#!/usr/bin/env node
// 파일 용도: M03 용량 재시작의 시각·소유권·종료 계약을 제품 없이 직접 검사한다.
import assert from 'node:assert/strict';
import {EventEmitter,once} from 'node:events';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {waitReady,waitCapacityRestartReady,selectCapacityReadinessProfile,capacityListenerOwnership,classifyUiStop,stopServer,reservePort,assertPortClosed,cleanupHarnessResources} from './verify_v410_recording_ui_contract.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'media-server-m03-contract-'));
const rows=[],children=[],readiness=[];
const fake=()=>Object.assign(new EventEmitter(),{pid:91001,exitCode:null,signalCode:null,uiReady:false,uiObserve:r=>readiness.push(r)});
const state=()=>({epoch:2,expectedHttpPort:19001,lineCount:0,processErrorCode:''});
const refused=()=>Object.assign(new Error('fixture refused'),{cause:{code:'ECONNREFUSED'}});
function virtual({readyAt=0,status=200,bodyAt=null,start=0,owned=true}={}){
 let time=start;const child=fake(),s=state(),requests=[],delays=[];
 const controls={now:()=>time,delay:async ms=>{assert(ms<=100&&ms<=20000-time);delays.push(ms);time+=ms;},
 request:async(_url,options)=>{assert(options.timeoutMs<=500&&options.timeoutMs<=20000-time);requests.push(options.timeoutMs);
   if(time<readyAt){if(readyAt-time<=options.timeoutMs)time=readyAt;else throw refused();}
   return {status,arrayBuffer:async()=>{if(bodyAt!==null)time=bodyAt;return new ArrayBuffer(0);}};},
 owner:async(_pid,_port,ms)=>{assert(ms<=500&&ms<=20000-time);return {owned,pids:owned?[child.pid]:[91999]};}};
 return {child,s,requests,delays,controls,run:()=>waitCapacityRestartReady('http://127.0.0.1:19001',child,s,0,controls)};
}
async function mock(mode='normal'){
 const script=`const http=require('node:http');const mode=process.argv[1];const s=http.createServer((q,r)=>{r.writeHead(200);r.end('fixture');});s.listen(0,'127.0.0.1',()=>console.log(s.address().port));if(mode!=='signal')process.on('SIGTERM',()=>{s.closeAllConnections();s.close(()=>process.exit(0));});`;
 const child=spawn(process.execPath,['-e',script,mode],{cwd:root,stdio:['ignore','pipe','pipe']});children.push(child);
 const port=await new Promise((resolve,reject)=>{child.once('error',reject);child.stdout.once('data',b=>resolve(Number(b.toString().trim())));});
 assert(port>0);child.uiObserve=r=>readiness.push(r);return {child,port};
}
async function check(id,fn){const start=performance.now();try{const detail=await fn();rows.push({id,pass:true,elapsedMs:performance.now()-start,detail});console.log('PASS '+id);}catch(e){rows.push({id,pass:false,error:e.message,elapsedMs:performance.now()-start});console.log('FAIL '+id+': '+e.message);}}
try {
 await check('R01',async()=>{const original={fetch:globalThis.fetch,setTimeout:globalThis.setTimeout,timeout:AbortSignal.timeout};const requests=[],delays=[];const child=fake(),s=state();
  try {globalThis.fetch=async()=>{requests.push(1);throw refused();};globalThis.setTimeout=(fn,ms)=>{delays.push(ms);queueMicrotask(fn);return 0;};const times=[];AbortSignal.timeout=ms=>{times.push(ms);return new AbortController().signal;};
   await assert.rejects(()=>waitReady('http://127.0.0.1:19001',child,s),/서버 준비 시간 초과/);assert.equal(requests.length,80);assert.deepEqual(times,Array(80).fill(500));assert.deepEqual(delays,Array(80).fill(100));assert.equal(s.lastReadiness.connectionRefused,80);
  }finally{globalThis.fetch=original.fetch;globalThis.setTimeout=original.setTimeout;AbortSignal.timeout=original.timeout;}return {polls:80,requestMs:500,delayMs:100};});
 await check('R02',async()=>{const v=virtual({readyAt:9145});const r=await v.run();assert.equal(r.health200AtMs,9145);assert.equal(r.elapsedMs,9145);assert.equal(v.child.uiReady,true);return r;});
 await check('R03',async()=>{const v=virtual({start:19900,readyAt:19999});const r=await v.run();assert.equal(r.health200AtMs,19999);assert.equal(v.requests[0],100);return r;});
 await check('R04',async()=>{const v=virtual({start:19900,bodyAt:20001});await assert.rejects(v.run,/deadline-exceeded/);assert.equal(v.s.lastReadiness.responseCompletedAtMs,20001);assert.equal(v.child.uiReady,false);
  // 소유권 조회도 동일 절대시각에 포함한다.
  let clock=19999;const c=fake(),s=state();await assert.rejects(()=>waitCapacityRestartReady('http://127.0.0.1:19001',c,s,0,{now:()=>clock,request:async()=>({status:200,arrayBuffer:async()=>new ArrayBuffer(0)}),owner:async()=>{clock=20001;return {owned:true};}}),/deadline-exceeded/);return v.s.lastReadiness;});
 await check('R05',async()=>{const v=virtual({readyAt:Infinity});await assert.rejects(v.run,/deadline-exceeded/);assert.equal(v.s.lastReadiness.elapsedMs,20000);assert.equal(v.child.uiReady,false);return v.s.lastReadiness;});
 await check('R06',async()=>{for(const status of [500,503,204]){const v=virtual({status});await assert.rejects(v.run,/deadline-exceeded/);assert.equal(v.s.lastReadiness.lastStatus,status);assert.equal(v.s.lastReadiness.health200AtMs,null);}return {statuses:[500,503,204],accepted:0};});
 await check('R07',async()=>{const a=await mock(),b=await mock();try{assert.equal((await capacityListenerOwnership(b.child.pid,b.port,500)).owned,true);assert.equal((await capacityListenerOwnership(a.child.pid,b.port,500)).owned,false);
  const s={...state(),expectedHttpPort:b.port};await assert.rejects(()=>waitCapacityRestartReady('http://127.0.0.1:'+b.port,a.child,s,performance.now()),/listener-owner-mismatch/);assert.equal(s.lastReadiness.httpResponses,1);
  await assert.rejects(()=>waitCapacityRestartReady('http://127.0.0.1:'+a.port,a.child,s,performance.now()),/expected endpoint/);
 }finally{for(const x of [a,b]){await stopServer(x.child);await assertPortClosed(x.port);}}return {actualNodeMocks:2,wrongPidRejected:true,wrongPortRejected:true};});
 await check('R08',async()=>{const child=spawn(process.execPath,['-e',"process.stdin.resume();process.stdin.once('data',()=>process.exit(7));"],{cwd:root,stdio:['pipe','ignore','ignore']});children.push(child);const s=state(),begin=performance.now();
  await assert.rejects(()=>waitCapacityRestartReady('http://127.0.0.1:19001',child,s,begin,{request:async(_u,{signal})=>{child.stdin.write('exit');return await new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(signal.reason),{once:true});});}}),/process-exited/);
  assert.equal(child.exitCode,7);assert(performance.now()-begin<500);assert.equal(s.lastReadiness.polls,1);
  const v=virtual();v.controls.signal=AbortSignal.abort();await assert.rejects(v.run,/cancelled/);assert.equal(v.requests.length,0);
  const env=virtual();env.s.processErrorCode='ENOENT';await assert.rejects(env.run,/environment-error/);assert.equal(env.requests.length,0);return {exit:7,elapsedMs:performance.now()-begin,cancelAndEnvironmentRejected:true};});
 await check('R09',async()=>{const {child,port}=await mock('signal');child.uiReady=false;const owned=fs.mkdtempSync(path.join(root,'pre-ready-'));let report;
  await assert.rejects(()=>cleanupHarnessResources({child,httpPort:port,root:owned}),e=>{report=e.cleanupReport;return e instanceof AggregateError;});
  const c=classifyUiStop(child,report);assert.equal(c.osReaped,true);assert.equal(c.exit0Observed,false);assert.equal(c.normalProductShutdown,false);assert.equal(c.normalCleanupPass,false);assert.equal(c.preReadySignalReap,true);assert.equal(child.signalCode,'SIGTERM');assert(report.rootAbsent);await assertPortClosed(port);return {classification:c,cleanupFailures:report.failureCount};});
 await check('R10',async()=>{const {child,port}=await mock();child.uiReady=true;const owned=fs.mkdtempSync(path.join(root,'after-ready-')),rtsp=await reservePort();const report=await cleanupHarnessResources({child,httpPort:port,rtspPort:rtsp,root:owned});const c=classifyUiStop(child,report);assert.equal(c.normalProductShutdown,true);assert.equal(c.normalCleanupPass,true);assert.equal(report.rootAbsent,true);assert(report.ports.every(p=>p.closed));return {classification:c,cleanup:report};});
 await check('R11',async()=>{const {child,port}=await mock();child.uiReady=true;const owned=fs.mkdtempSync(path.join(root,'failed-cleanup-'));let report;
  await assert.rejects(()=>cleanupHarnessResources({child,httpPort:port,root:owned},{assertPortClosed:async()=>{throw new Error('injected port evidence failure');}}),e=>{report=e.cleanupReport;return e instanceof AggregateError&&e.message.includes('injected port evidence failure');});
  assert.equal(report.failureCount,1);assert.equal(report.rootAbsent,true);assert.equal(classifyUiStop(child,report).normalCleanupPass,false);await assertPortClosed(port);return {exit:child.exitCode,cleanupFailures:1,aggregatePropagated:true};});
 await check('R12',async()=>{const current={store:{dev:1,ino:2},pid:12,epoch:2};const valid={profile:'capacity-restart',caseId:'M03-capacity',action:'capacity',mutationExit:0,oracle:{refresh:false,outputNull:true,error:'search-capacity-exceeded',maxBytes:67108864,maxDocuments:100000},store:{dev:1,ino:2},previousPid:11,previousEpoch:1};
  assert.equal(selectCapacityReadinessProfile(valid,current),'capacity-restart');for(const request of [null,{}, {caseId:'L01-add-restart'},{action:'restart'}])assert.equal(selectCapacityReadinessProfile(request,current),'default');
  for(const change of [{caseId:'other'},{action:'restart'},{profile:'unapproved'},{mutationExit:1},{store:{dev:1,ino:3}},{previousPid:12},{previousEpoch:0},{oracle:{...valid.oracle,maxBytes:67108865}}])assert.throws(()=>selectCapacityReadinessProfile({...valid,...change},current));
  return {defaultSelections:4,invalidBindingsRejected:8};});
} finally {
 for(const child of children){if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await once(child,'exit');}}
 fs.rmSync(root,{recursive:true,force:true});
}
const result={pass:rows.filter(r=>r.pass).length,fail:rows.filter(r=>!r.pass).length,actualProduct:false,actualUi:false,mockChildren:children.map(c=>({pid:c.pid,exit:c.exitCode,signal:c.signalCode,reaped:c.exitCode!==null||c.signalCode!==null})),rootAbsent:!fs.existsSync(root),rows,readiness};
if(process.env.M03_CONTRACT_RESULTS)fs.writeFileSync(process.env.M03_CONTRACT_RESULTS,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({pass:result.pass,fail:result.fail,mockChildren:children.length,actualProduct:false}));process.exitCode=result.fail?1:0;
