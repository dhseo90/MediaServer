#!/usr/bin/env node
// 파일 용도: 녹화 UI driver callback의 메모리 전달, 취소, 오류 전파 경계를 단위 검증한다.
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {runRecordingUiDriverBoundary,runVerifier,waitReady,stopServer,reservePort,assertPortClosed,cleanupHarnessResources} from './verify_v410_recording_ui_contract.mjs';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'media-server-ui-driver-boundary-'));
const secret='A!aa-b7-driver-secret';
let pass=0,fail=0;
async function check(title,run){try{await run();pass++;console.log(`PASS: ${title}`);}catch(error){fail++;console.log(`FAIL: ${title}: ${error.message}`);}}

// 제품 대신 실제 Node HTTP 자식을 사용해 같은 준비/종료 함수의 상태 전이를 검사한다.
const readinessRows=[];
async function mockProduct(mode='ok'){
  const code=`const http=require('node:http');const mode=process.argv[1];
    const server=http.createServer((req,res)=>{if(mode==='timeout')return;res.writeHead(mode==='non200'?503:200);res.end('fixture');});
    server.listen(0,'127.0.0.1',()=>console.log(server.address().port));
    if(mode!=='signal')process.on('SIGTERM',()=>{server.closeAllConnections();server.close(()=>process.exit(0));});`;
  const child=spawn(process.execPath,['-e',code,mode],{cwd:root,stdio:['ignore','pipe','pipe']});
  const port=await new Promise((resolve,reject)=>{child.once('error',reject);child.stdout.once('data',b=>resolve(Number(b.toString().trim())));});
  assert(Number.isInteger(port)&&port>0);child.uiObserve=row=>readinessRows.push({...row,testMode:mode});
  return {child,port};
}
async function normalReturn(child,port){const stopped=await stopServer(child);assert.equal(stopped.exitCode,0);assert.equal(stopped.signalCode,null);assert.equal(stopped.forced,false);await assertPortClosed(port);assert.notEqual(child.exitCode,null);}
async function readinessCase(mode,expected){
  const {child,port}=await mockProduct(mode);const state={lineCount:0,processErrorCode:'',epoch:2};
  try {await assert.rejects(()=>waitReady('http://127.0.0.1:'+port,child,state),/서버 준비 시간 초과/);
    assert.equal(state.lastReadiness.polls,80);assert.equal(state.lastReadiness.lastOutcome,expected);
    assert.equal(state.lastReadiness[mode==='timeout'?'requestTimeout':'httpResponses'],80);
    assert.equal(state.lastReadiness.otherErrors,0);assert.equal(child.exitCode,null);
  } finally {await normalReturn(child,port);}
}

try {
  await check('DB01 성공 driver는 비밀을 파일 없이 메모리 context로만 받는다',async()=>{
    const seen=[];
    const originalLog=console.log,originalError=console.error;
    console.log=(...values)=>seen.push(values.join(' '));console.error=(...values)=>seen.push(values.join(' '));
    try {
      await runRecordingUiDriverBoundary(async context=>{
        assert.equal(context.accounts[0].password,secret);
        assert.equal(context.signal.aborted,false);
        assert.equal(Object.isFrozen(context),true);
      },{baseUrl:'http://127.0.0.1:1',root,seed:{id:'seed'},accounts:[{username:'driver',password:secret}],observationPath:path.join(root,'observe.ndjson'),serverLogPath:path.join(root,'server-private.log')},100);
    } finally {console.log=originalLog;console.error=originalError;}
    assert.equal(fs.existsSync(path.join(root,'ui-login-once.json')),false);
    assert.equal(seen.some(line=>line.includes(secret)),false);
  });
  await check('DB02 driver 오류는 성공으로 바꾸지 않고 비밀 없는 오류로 caller에게 전파한다',async()=>{
    await assert.rejects(()=>runRecordingUiDriverBoundary(async()=>{throw new Error(`driver-failure ${secret}`);},{accounts:[]},100),/UI driver failed/);
  });
  await check('DB03 timeout은 AbortSignal을 전달하고 browser cleanup 완료를 기다린다',async()=>{
    let aborted=false,cleaned=false;
    await assert.rejects(()=>runRecordingUiDriverBoundary(context=>new Promise(resolve=>{
      context.signal.addEventListener('abort',()=>{aborted=true;setTimeout(()=>{cleaned=true;resolve();},5);},{once:true});
    }),{accounts:[]},10),/UI driver timeout/);
    assert.equal(aborted,true);assert.equal(cleaned,true);
  });
  await check('DB04 UI 외 mode와 비함수 driver는 시작 전에 거부한다',async()=>{
    await assert.rejects(()=>runVerifier('--full',{uiDriver:async()=>{}}),/UI driver는 ui-direct\/ui-auth-direct mode에서만 허용됨/);
    await assert.rejects(()=>runVerifier('--ui-direct',{uiArgs:[],uiDriver:'invalid'}),/UI driver는 ui-direct\/ui-auth-direct mode에서만 허용됨/);
  });
  await check('DB05 driver 경로는 handoff 없이 공통 cleanup try 범위에서 실행된다',async()=>{
    const source=fs.readFileSync(path.join(repo,'scripts/internal/verify_v410_recording_ui_contract.mjs'),'utf8');
    const driverBranch=source.slice(source.indexOf('if (uiDriver) {'),source.indexOf("} else if (mode === '--http-auth')"));
    assert(driverBranch.includes('runRecordingUiDriverBoundary(uiDriver'));
    assert.equal(driverBranch.includes('writeUiLoginHandoff('),true);
    assert(driverBranch.indexOf('writeUiLoginHandoff(')>driverBranch.indexOf('} else {'));
    assert(source.includes('finishRecordingUiProxy(uiProxy, () => cleanupHarnessResources({ child, rtspPort, httpPort, root }))'));
    assert(source.includes("uiAuth ? {MEDIA_SERVER_ENABLE_LAB:'1',MEDIA_SERVER_WEBRTC_STUN_SERVER:"));
  });
  await check('DB06 관측 실패는 driver를 취소하고 정리 후 실패로 남긴다',async()=>{
    let cleaned=false;
    await assert.rejects(()=>runRecordingUiDriverBoundary(context=>new Promise(resolve=>{
      context.signal.addEventListener('abort',()=>{cleaned=true;resolve();},{once:true});
    }),{},2000,()=>false),/UI observation unavailable/);
    assert(cleaned);
    await assert.rejects(()=>runRecordingUiDriverBoundary(async()=>{}, {},100,()=>false),/UI driver failed/);
  });
  await check('RD01 실제 자식 첫 시작과 재시작 Health200 및 정상 반환',async()=>{
    for(const epoch of [1,2]){const {child,port}=await mockProduct();const state={lineCount:0,processErrorCode:'',epoch};
      try{await waitReady('http://127.0.0.1:'+port,child,state);assert.equal(state.lastReadiness.lastStatus,200);assert.equal(state.lastReadiness.lastOutcome,'ready');assert.equal(state.lastReadiness.pid,child.pid);assert.equal(state.lastReadiness.epoch,epoch);assert.equal(state.lastReadiness.httpResponses,1);}
      finally{await normalReturn(child,port);}}
  });
  await check('RD02 준비 전 실제 자식 Exit7은 Health 성공으로 바꾸지 않는다',async()=>{
    const child=spawn(process.execPath,['-e','process.exit(7)'],{cwd:root,stdio:'ignore'});await once(child,'exit');
    child.uiObserve=row=>readinessRows.push({...row,testMode:'pre-exit'});const state={lineCount:0,processErrorCode:'',epoch:2};
    await assert.rejects(()=>waitReady('http://127.0.0.1:1',child,state),/서버가 준비 전에 종료됨/);
    assert.equal(state.lastReadiness.polls,0);assert.equal(state.lastReadiness.exitCode,7);assert.equal(state.lastReadiness.lastOutcome,'process-exited');
    await assert.rejects(()=>stopServer(child),/서버 비정상 종료/);
  });
  await check('RD03 실제 Health503 80회와 기존 대기 소진',()=>readinessCase('non200','http-non200'));
  await check('RD04 실제 미응답 Health500ms 80회와 기존 대기 소진',()=>readinessCase('timeout','request-timeout'));
  await check('RD05 실제 Ready 포트와 다른 포트는 connection refused로 거부',async()=>{
    const {child,port}=await mockProduct();const wrong=await reservePort();const state={lineCount:0,processErrorCode:'',epoch:2};
    try{await assert.rejects(()=>waitReady('http://127.0.0.1:'+wrong,child,state),/서버 준비 시간 초과/);assert.equal(state.lastReadiness.port,wrong);assert.equal(state.lastReadiness.connectionRefused,80);assert.equal(state.lastReadiness.httpResponses,0);assert.equal(state.lastReadiness.requestTimeout,0);}
    finally{await normalReturn(child,port);await assertPortClosed(wrong);}
  });
  await check('RD06 SIGTERM 기본 종료를 정상 Exit0으로 승격하지 않는다',async()=>{
    const {child,port}=await mockProduct('signal');await assert.rejects(()=>stopServer(child),/서버 비정상 종료/);assert.equal(child.exitCode,null);assert.equal(child.signalCode,'SIGTERM');await assertPortClosed(port);
  });
  await check('RD07 준비 실패 뒤 공통 cleanup은 실제 자식·두 포트·소유 root를 반환',async()=>{
    const {child,port}=await mockProduct();const second=await reservePort();const owned=fs.mkdtempSync(path.join(root,'owned-'));fs.mkdirSync(path.join(owned,'recordings'));fs.writeFileSync(path.join(owned,'search-server-stopped'),'owned fixture');
    const report=await cleanupHarnessResources({child,rtspPort:second,httpPort:port,root:owned});assert.equal(report.failureCount,0);assert.equal(report.process.exitCode,0);assert.equal(report.process.graceful,true);assert.equal(report.rootAbsent,true);assert(report.ports.every(p=>p.closed));
  });
  await check('RD08 기존 Native mutation은 잘못된 소유 root·누락 marker를 Store Open 전에 거부',async()=>{
    const tool=process.env.M03_EXISTING_FIXTURE_TOOL;assert(tool&&fs.statSync(tool).isFile());
    const invalid=path.join(root,'unowned');fs.mkdirSync(invalid);
    const missing=fs.mkdtempSync(path.join(root,'media-server-v410-s06-'));fs.mkdirSync(path.join(missing,'recordings'));
    for(const parent of [invalid,missing]){const result=spawnSync(tool,['--search-mutate',path.join(parent,'recordings'),'capacity'],{encoding:'utf8',timeout:10000});assert.equal(result.status,1);assert.equal(result.signal,null);assert.equal(result.stderr.trim(),'search-mutation-owner');assert.equal(fs.existsSync(path.join(parent,'recordings/recording-generation.json')),false);}
  });
  const reportPath=process.env.M03_READINESS_RESULTS;
  if(reportPath)fs.writeFileSync(reportPath,JSON.stringify({pass,fail,actualProduct:false,actualUi:false,readinessRows},null,2)+'\n',{flag:'wx',mode:0o600});

} finally {
  fs.rmSync(root,{recursive:true,force:true});
}
console.log(JSON.stringify({pass,fail,actualUi:false,scope:'recording-ui-driver-boundary'}));
process.exitCode=fail?1:0;
