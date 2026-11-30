// 파일 용도: 격리 후보 1회: 기존 API/진단 계약으로 Recorder 구독 생성·종료를 관측한다.
import fs from 'node:fs';
import {verifyPacketCacheClosure,verifyPacketRuntimeLifecycle} from './packet_runtime_gate.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
// 이전 단회 실행은 명시한 격리 evidence 디렉터리에서만 재현한다.
const evidenceRoot=process.env.MEDIA_SERVER_EVIDENCE_ROOT;
if(!evidenceRoot || !path.isAbsolute(evidenceRoot))throw new Error("MEDIA_SERVER_EVIDENCE_ROOT must be absolute");
const R=path.join(evidenceRoot,"v450-packet-runtime-final-wzlfmbm8"),C=path.join(R,'candidate');
const {reservePort,waitReady,bootstrapRecordingUiAuth,createUiAuthPasswords,stopServer,assertPortClosed}=await import(pathToFileURL(path.join(C,'scripts/internal/verify_v410_recording_ui_contract.mjs')));
const {resourceTraceCollector,collectResourceTrace,finishResourceTrace}=await import(pathToFileURL(path.join(C,'scripts/internal/recording_resource_trace.mjs')));
const out=path.join(R,'runtime');fs.mkdirSync(out);
const tmp=fs.mkdtempSync('/private/tmp/v450-packet-run-');fs.chmodSync(tmp,0o700);
for(const p of ['input','state','recordings','events','tmp','gst-cache'])fs.mkdirSync(path.join(tmp,p));
fs.copyFileSync(path.join(R,'direct/bundle-1/writer-fixture/mixed-input.mp4'),path.join(tmp,'input/owner.mp4'));
const binary=path.join(R,'build-candidate/media_server'),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const plan={productLaunchLimit:1,budgetMs:300000,absoluteUserCapMs:600000,normalStopGraceMs:5000,cycles:6,activeDurationMs:3500,perConditionDeadlineMs:15000,fixtureSha256:sha(path.join(tmp,'input/owner.mp4')),binarySha256:sha(binary),scope:'Packet owner and Recorder SharedStream lifecycle; actual Gst source/writer; payload-vector ledger, common logical reservation and sampled single PID RSS; no SDK/all-queue byte cap, UI, model or stability proof',assertions:['health200 / actual executable','six enabled->active->recording bytes->disabled cycles','six recorder subscriber add/remove balanced','queue diagnostic counters observed, depth<=existing256','packet owner snapshots six, valid, queue/callback payload/capacity zero, acquired=released', 'source cache snapshots valid and zero payload/capacity', 'actual one StreamRegistry create, five reuses, one worker start/stop, three branch joins; six unique Recorder terminal results', 'no CRITICAL, memory engine errors or recording evidence rejection', 'resource trace complete and final shared ram/scratch/fd=0','RSS samples<=existing observed4GiB criterion only','product Exit0, owned PID/PGID/listeners absent, temporary runtime removed'],notCovered:['actual low-memory injection in product runtime','new byte admission','SDK heap/RSS hard cap','45min/120min stability','all descendants historical absence']};
fs.writeFileSync(path.join(out,'plan.json'),JSON.stringify(plan,null,2));
let child,closed,cookie='',raw='',sampleTimer,watchdog,forceTimer,resource,expired=false;const passwords=createUiAuthPasswords(),secrets=[...passwords],signals=[],samples=[],requests=[],cycles=[];const started=performance.now();
const result={plan,startedAt:new Date().toISOString(),runtimeCount:0,signals,cycles,pass:false};
function check(v,m){if(!v)throw Error(m);}
function scrub(s){for(const secret of secrets)if(secret)s=s.split(secret).join('[REDACTED]');return s;}
function snapshotProcesses(){const p=spawnSync('/bin/ps',['-axo','pid=,ppid=,pgid='],{encoding:'utf8',timeout:2000});check(p.status===0,'process inventory');return p.stdout.trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number));}
async function request(method,route,body){
 check(!expired,'runtime budget exceeded');const response=await fetch(`http://127.0.0.1:${result.http}`+route,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
 const text=await response.text();requests.push({ms:performance.now()-started,method,route,status:response.status,response:JSON.parse(text)});check(response.ok,`API ${method} ${route} status ${response.status}`);return JSON.parse(text);
}
async function until(fn,label){const deadline=performance.now()+15000;while(performance.now()<deadline){if(await fn())return;check(child.exitCode===null&&child.signalCode===null,'product exited during '+label);await pause(100);}throw Error('condition timeout: '+label);}
function sample(){if(!child||child.exitCode!==null||child.signalCode!==null)return;const p=spawnSync('/bin/ps',['-o','pid=,rss=','-p',String(child.pid)],{encoding:'utf8',timeout:2000});if(p.status!==0){samples.push({ms:performance.now()-started,error:'ps failed'});return;}const v=p.stdout.trim().split(/\s+/).map(Number);samples.push({ms:performance.now()-started,pid:v[0],rssBytes:v[1]*1024});}
try {
 result.http=await reservePort();result.rtsp=await reservePort();const stun=await reservePort();result.stun=stun;
 const values={AUTH_MODE:'auto',ENABLE_AI:0,ENABLE_LAB:1,ENABLE_OPS:1,ENABLE_CLIENT:0,ENABLE_YOUTUBE_SOURCE:0,LISTEN_ADDRESS:'127.0.0.1',HTTP_LISTEN_ADDRESS:'127.0.0.1',LISTEN_PORT:result.rtsp,HTTP_LISTEN_PORT:result.http,FORCE_RTSP_TCP:1,FILE_ROOT:path.join(tmp,'input'),DEFAULT_FILE:path.join(tmp,'input/owner.mp4'),STATE_DIR:path.join(tmp,'state'),AUTH_USERS_FILE:path.join(tmp,'state/users.json'),SOURCE_REGISTRY:path.join(tmp,'state/sources.json'),PUBLISHED_VIEWS:path.join(tmp,'state/views.json'),ANALYSIS_REGISTRY:path.join(tmp,'state/analysis.json'),ANALYSIS_EVENT_STORAGE_ENABLED:0,ANALYSIS_EVENT_STORAGE_PATH:path.join(tmp,'events/events.jsonl'),ANALYSIS_EVENT_POST_ENABLED:0,ANALYSIS_EVENT_CLIP_HOOK_ENABLED:0,ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED:0,VA_REVIEW_ENABLED:0,VISUAL_SEARCH_ENABLED:0,EVIDENCE_ENABLED:0,RECORDING_ENABLED:1,RECORDING_STORAGE_ROOT:path.join(tmp,'recordings'),RECORDING_SEGMENT_DURATION_SECONDS:2,RECORDING_RESERVED_FREE_BYTES:0,VERIFY_RECORDING_RESOURCE_TRACE:1,VERIFY_MEMORY_ATTRIBUTION:1,VERIFY_MEMORY_COMPACT:1,VERIFY_CATALOG_SUBCOSTS:1,RUNTIME_DEBUG_COUNTER_TRACE:1,SESSION_TRACE:1,SHUTDOWN_PROBE:1,GST_CACHE_DIR:path.join(tmp,'gst-cache'),GST_PLUGIN_PROFILE:'headless',WEBRTC_STUN_SERVER:`stun://127.0.0.1:${stun}`,WEBRTC_TURN_SERVER:''};
 const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:path.join(tmp,'tmp'),GST_REGISTRY:path.join(tmp,'gst-cache/registry.bin'),GST_REGISTRY_1_0:path.join(tmp,'gst-cache/registry.bin')};for(const [k,v] of Object.entries(values))env['MEDIA_SERVER_'+k]=String(v);
 fs.writeFileSync(path.join(out,'environment.json'),JSON.stringify(values,null,2));
 child=spawn('/bin/bash',['-c','source "$1"; media_server_apply_homebrew_gst_env || exit $?; exec "$2"','packet-runtime',path.join(C,'scripts/internal/env_common.sh'),binary],{cwd:C,env,detached:true,stdio:['ignore','pipe','pipe']});closed=new Promise(resolve=>child.once('close',resolve));result.runtimeCount=1;result.pid=child.pid;result.pgid=child.pid;resource=resourceTraceCollector(child.pid);const state={lineCount:0};
 child.on('error',e=>{state.processErrorCode=e.code;result.processError=e.code;});
 for(const pipe of [child.stdout,child.stderr])pipe.on('data',b=>{raw+=b.toString();state.lineCount+=b.toString().split('\n').length-1;if(pipe===child.stderr)collectResourceTrace(resource,b);if(raw.length>20*1024*1024){expired=true;child.kill('SIGTERM');}});
 // 환경 셸을 제외하고 실제 실행 파일을 확인한 뒤 RSS 표본 수집을 시작한다.
 watchdog=setTimeout(()=>{expired=true;signals.push({signal:'SIGTERM',reason:'300s runtime deadline'});child.kill('SIGTERM');forceTimer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null){signals.push({signal:'SIGKILL',reason:'deadline cleanup'});child.kill('SIGKILL');}},5000);},300000);
 await waitReady(`http://127.0.0.1:${result.http}`,child,state);result.readiness=state.lastReadiness;
 const image=spawnSync('/usr/sbin/lsof',['-a','-p',String(child.pid),'-d','txt','-Fn'],{encoding:'utf8',timeout:3000});check(image.status===0&&image.stdout.split('\n').includes('n'+binary),'actual executable binding');result.executableBound=true;result.executableBoundMs=performance.now()-started;sampleTimer=setInterval(sample,1000);sample();
 const auth=await bootstrapRecordingUiAuth(`http://127.0.0.1:${result.http}`,passwords, path.join(tmp,'state/users.json'));cookie=auth.cookies[0];secrets.push(...auth.cookies);
 const source={sourceId:'9101',displayName:'Memory Owner fixture',kind:'file',file:'owner.mp4',enabled:true,recording:{enabled:false,revision:1,continuousMaxBytes:128*1024*1024,eventMaxBytes:128*1024*1024,continuousMaxAgeMs:3600000,eventMaxAgeMs:3600000}};
 await request('POST','/ops/api/sources',source);result.initialStatus=await request('GET','/ops/api/recordings/status');
 for(let i=0;i<6;i++){
  const entry={cycle:i+1,beginMs:performance.now()-started};cycles.push(entry);source.recording={...source.recording,enabled:true,revision:source.recording.revision+1};await request('PUT','/ops/api/sources/9101',source);
  await until(async()=>{const s=await request('GET','/ops/api/recordings/status');return s.channels.some(x=>x.channelId==='9101'&&x.active);},'recording active');
  await pause(3500);source.recording={...source.recording,enabled:false,revision:source.recording.revision+1};await request('PUT','/ops/api/sources/9101',source);
  await until(async()=>{const s=await request('GET','/ops/api/recordings/status');const ch=s.channels.find(x=>x.channelId==='9101');if(ch&&!ch.active){entry.status=s;check(ch.continuousBytes>0,'recording media bytes');return true;}return false;},'recording disabled');
  entry.endMs=performance.now()-started;entry.pass=true;sample();await pause(250);
 }
 result.finalStatus=await request('GET','/ops/api/recordings/status');result.processesBeforeStop=snapshotProcesses().filter(x=>x[2]===child.pid);result.functionalPass=true;
}catch(e){result.firstFailure=scrub(e.message);result.failureStack=scrub(e.stack??'');}
finally {
 if(watchdog)clearTimeout(watchdog);if(forceTimer)clearTimeout(forceTimer);
 if(child){try{result.stop=await stopServer(child,{onSignal:(signal,edge,sent)=>{if(edge==='after')signals.push({signal,sent,reason:'normal cleanup'});}});}catch(e){result.cleanupFailure=scrub(e.message);}result.exitCode=child.exitCode;result.signalCode=child.signalCode;if(child.exitCode!==null||child.signalCode!==null)await closed;}
 if(sampleTimer)clearInterval(sampleTimer);
 try {
  if(child){result.ownedProcessesRemaining=snapshotProcesses().filter(x=>x[0]===child.pid||x[2]===child.pid);check(result.ownedProcessesRemaining.length===0,'owned PID/PGID remains');}
  result.ports={};for(const p of [result.http,result.rtsp].filter(Boolean))result.ports[p]=await assertPortClosed(p);
  result.allDescendants='UNKNOWN: sampled group/PID absent; detached unseen descendants not proven';
  result.resource=finishResourceTrace(resource);
  const added=(raw.match(/shared\.subscriber\.added role=recorder/g)||[]).length,removed=(raw.match(/shared\.subscriber\.removed role=recorder/g)||[]).length;
  result.subscribers={added,removed};check(added===6&&removed===6,'recorder lifecycle imbalance');
  result.queueCosts=raw.split('\n').filter(x=>x.startsWith('[recorder-cost]')).map(x=>Object.fromEntries([...x.matchAll(/(\w+)=(\d+)/g)].map(m=>[m[1],Number(m[2])])));
  check(result.queueCosts.length===6&&result.queueCosts.every(x=>x.enqueued>0&&x.dequeued>0&&x.maxDepth<=256&&x.maxBytes<=x.payloadBytes),'queue evidence missing/invalid');
  check(samples.length>0&&samples.every(x=>!x.error&&x.pid===child.pid&&Number.isFinite(x.rssBytes)&&x.rssBytes>0&&x.rssBytes<=4*1024**3),'RSS observation invalid/over existing criterion');
  result.rss={samples:samples.length,first:samples[0].rssBytes,last:samples.at(-1).rssBytes,peakObserved:Math.max(...samples.map(x=>x.rssBytes)),enforcement:'NONE; sampled single product PID'};
  const rows=prefix=>raw.split('\n').filter(x=>x.startsWith(prefix)).map(x=>({role:x.match(/role=(\w+)/)?.[1],...Object.fromEntries([...x.matchAll(/(\w+)=(\d+)/g)].map(m=>[m[1],Number(m[2])]))}));
  result.packetOwners=rows('[packet-owner]');result.packetCaches=rows('[packet-cache]');
  check(result.packetOwners.length===6&&result.packetOwners.every(x=>x.role==='recorder'&&x.valid===1&&x.queuedBytes===0&&x.queuedCapacity===0&&x.callbackBytes===0&&x.callbackCapacity===0&&x.acquiredBytes>0&&x.acquiredBytes===x.releasedBytes&&x.peakCapacity>=x.peakBytes),'packet owner lifetime/accounting');
  result.cacheClosure=verifyPacketCacheClosure(result.packetCaches,{configuredSources:1,productExit:result.exitCode,ownedProcessesGone:result.ownedProcessesRemaining.length===0});
  result.lifecycle=verifyPacketRuntimeLifecycle(raw,{expectedKey:'file::'+path.join(tmp,'input/owner.mp4'),productExit:result.exitCode,ownedProcessesGone:result.ownedProcessesRemaining.length===0});
  result.productDiagnostics={critical:raw.split('\n').filter(x=>/CRITICAL/.test(x)),evidenceRejected:raw.split('\n').filter(x=>/file evidence unavailable/.test(x)),memoryEngineErrors:raw.split('\n').filter(x=>/bad_alloc|out of memory|TEST_ENGINE_FAILURE|libc\+\+abi: terminating/.test(x))};
  check(!result.productDiagnostics.critical.length&&!result.productDiagnostics.memoryEngineErrors.length&&!result.productDiagnostics.evidenceRejected.length,'product CRITICAL/memory/evidence error');
  result.trend={firstToLastRssBytes:result.rss.last-result.rss.first,conclusion:'Short single-PID sample only; no leak/stability decision; prior resourceTrendPass=false unchanged'};
  result.elapsedMs=performance.now()-started;check(result.elapsedMs<=600000&&!expired,'runtime deadline exceeded');
  check(result.functionalPass&&result.exitCode===0&&!result.signalCode&&!result.cleanupFailure,'product execution not qualified');result.pass=true;
 }catch(e){result.firstFailure??=scrub(e.message);result.gateFailure=scrub(e.message);result.pass=false;}
 const sanitized=scrub(raw);check(secrets.every(s=>!s||!sanitized.includes(s)),'secret retained in log');fs.writeFileSync(path.join(out,'product.log'),sanitized,{mode:0o600});fs.writeFileSync(path.join(out,'requests.json'),JSON.stringify(requests,null,2));fs.writeFileSync(path.join(out,'rss-samples.json'),JSON.stringify(samples,null,2));
 if(!child||result.ownedProcessesRemaining?.length===0){check(tmp.startsWith('/private/tmp/v450-packet-run-')&&!fs.lstatSync(tmp).isSymbolicLink(),'runtime ownership');fs.rmSync(tmp,{recursive:true});result.temporaryRuntime={path:tmp,removed:!fs.existsSync(tmp)};check(result.temporaryRuntime.removed,'temporary runtime remains');}else result.temporaryRuntime={path:tmp,removed:false};
 result.elapsedMs??=performance.now()-started;result.sigkillCount=signals.filter(x=>x.signal==='SIGKILL').length;result.secretScan={knownSyntheticCredentialsAbsent:true,rawTraceCreated:false};fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2));
 console.log(JSON.stringify({pass:result.pass,firstFailure:result.firstFailure,cycles:cycles.filter(x=>x.pass).length,exitCode:result.exitCode,elapsedMs:result.elapsedMs,rss:result.rss,subscribers:result.subscribers,cleanup:result.temporaryRuntime,sigkill:result.sigkillCount}));
}
process.exitCode=result.pass?0:1;
