// 파일 용도: 격리 GStreamer 후보 1회: RTSP Media 2회 생성/해제와 Recorder 1회 수명. 기존 Packet Runtime 재실행이 아니다.
import fs from 'node:fs';
import {mediaOwnerGate} from './gstreamer_media_gate.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
// 이전 단회 실행은 명시한 격리 evidence 디렉터리에서만 재현한다.
const evidenceRoot=process.env.MEDIA_SERVER_EVIDENCE_ROOT;
if(!evidenceRoot || !path.isAbsolute(evidenceRoot))throw new Error("MEDIA_SERVER_EVIDENCE_ROOT must be absolute");
const R=path.join(evidenceRoot,"v450-rtsp-lifetime-qspojbib"),C=path.join(R,'candidate');
const {reservePort,waitReady,bootstrapRecordingUiAuth,createUiAuthPasswords,stopServer,assertPortClosed}=await import(pathToFileURL(path.join(C,'scripts/internal/verify_v410_recording_ui_contract.mjs')));
const {resourceTraceCollector,collectResourceTrace,finishResourceTrace}=await import(pathToFileURL(path.join(C,'scripts/internal/recording_resource_trace.mjs')));
const out=path.join(R,'runtime');
const tmp=fs.mkdtempSync('/private/tmp/v450-gst-run-');fs.chmodSync(tmp,0o700);
for(const p of ['input','state','recordings','events','tmp','gst-cache'])fs.mkdirSync(path.join(tmp,p));
fs.copyFileSync(path.join(evidenceRoot,"v450-gstreamer-lifetime-u976_0oo/direct/bundle-2/writer-fixture/mixed-input.mp4"),path.join(tmp,'input/owner.mp4'));
const binary=path.join(R,'build-candidate/media_server'),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const plan={"productLaunchLimit": 1, "budgetMs": 300000, "absoluteUserCapMs": 600000, "normalStopGraceMs": 5000, "cycles": 1, "rtspCycles": 2, "activeDurationMs": 3500, "perConditionDeadlineMs": 15000, "ffmpegDeadlineMs": 20000, "scope": "RTSP Media signal lifetime; unchanged writer fixture and source connection; local FileSource SampleLoop and SharedStream connection; no prior Packet Runtime rerun", "assertions": ["actual product binary binding and health200", "one real recording start/bytes/stop without marker contract change", "two sequential RTSP playback/TEARDOWN cycles, decoded video > 0 each", "per-cycle Media configured/unprepared, Egress created/stopped/destroyed, product Bus Watch 0/0, Media signal closed, SDK Pipeline NULL", "no push after stop, active-flow errors or pending packets at destruction", "all source workers/subscribers stopped after product shutdown", "current/peak sampled RSS recorded, no hard-cap or long-run claim", "no CRITICAL, sanitizer, memory engine errors", "resource trace complete and final shared logical reservations zero", "product Exit0, owned PID/PGID/ports absent, temporary runtime removed"], "notCovered": ["WebRTC quarantine internals", "Visual SDK decoder internals", "GStreamer allocator/pool total resident memory", "OS hard RSS", "45min/120min/UI", "historically unobserved detached descendants"]};plan.fixtureSha256=sha(path.join(tmp,'input/owner.mp4'));plan.binarySha256=sha(binary);
fs.writeFileSync(path.join(out,'plan.json'),JSON.stringify(plan,null,2));
let child,closed,cookie='',raw='',sampleTimer,watchdog,forceTimer,resource,expired=false;const passwords=createUiAuthPasswords(),secrets=[...passwords],signals=[],samples=[],requests=[],cycles=[],rtspCycles=[];const started=performance.now();
const result={plan,startedAt:new Date().toISOString(),runtimeCount:0,signals,cycles,rtspCycles,pass:false};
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
 const values={ROUTE:'gst-lifetime',AUTH_MODE:'auto',ENABLE_AI:0,ENABLE_LAB:1,ENABLE_OPS:1,ENABLE_CLIENT:0,ENABLE_YOUTUBE_SOURCE:0,LISTEN_ADDRESS:'127.0.0.1',HTTP_LISTEN_ADDRESS:'127.0.0.1',LISTEN_PORT:result.rtsp,HTTP_LISTEN_PORT:result.http,FORCE_RTSP_TCP:1,FILE_ROOT:path.join(tmp,'input'),DEFAULT_FILE:path.join(tmp,'input/owner.mp4'),STATE_DIR:path.join(tmp,'state'),AUTH_USERS_FILE:path.join(tmp,'state/users.json'),SOURCE_REGISTRY:path.join(tmp,'state/sources.json'),PUBLISHED_VIEWS:path.join(tmp,'state/views.json'),ANALYSIS_REGISTRY:path.join(tmp,'state/analysis.json'),ANALYSIS_EVENT_STORAGE_ENABLED:0,ANALYSIS_EVENT_STORAGE_PATH:path.join(tmp,'events/events.jsonl'),ANALYSIS_EVENT_POST_ENABLED:0,ANALYSIS_EVENT_CLIP_HOOK_ENABLED:0,ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED:0,VA_REVIEW_ENABLED:0,VISUAL_SEARCH_ENABLED:0,EVIDENCE_ENABLED:0,RECORDING_ENABLED:1,RECORDING_STORAGE_ROOT:path.join(tmp,'recordings'),RECORDING_SEGMENT_DURATION_SECONDS:2,RECORDING_RESERVED_FREE_BYTES:0,VERIFY_RECORDING_RESOURCE_TRACE:1,VERIFY_MEMORY_ATTRIBUTION:1,VERIFY_MEMORY_COMPACT:1,VERIFY_CATALOG_SUBCOSTS:1,RUNTIME_DEBUG_COUNTER_TRACE:1,SESSION_TRACE:1,SHUTDOWN_PROBE:1,GST_CACHE_DIR:path.join(tmp,'gst-cache'),GST_PLUGIN_PROFILE:'headless',WEBRTC_STUN_SERVER:`stun://127.0.0.1:${stun}`,WEBRTC_TURN_SERVER:''};
 const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:path.join(tmp,'tmp'),GST_REGISTRY:path.join(tmp,'gst-cache/registry.bin'),GST_REGISTRY_1_0:path.join(tmp,'gst-cache/registry.bin')};for(const [k,v] of Object.entries(values))env['MEDIA_SERVER_'+k]=String(v);
 fs.writeFileSync(path.join(out,'environment.json'),JSON.stringify(values,null,2));
 child=spawn('/bin/bash',['-c','source "$1"; media_server_apply_homebrew_gst_env || exit $?; exec "$2"','gstreamer-runtime',path.join(C,'scripts/internal/env_common.sh'),binary],{cwd:C,env,detached:true,stdio:['ignore','pipe','pipe']});closed=new Promise(resolve=>child.once('close',resolve));result.runtimeCount=1;result.pid=child.pid;result.pgid=child.pid;resource=resourceTraceCollector(child.pid);const state={lineCount:0};
 child.on('error',e=>{state.processErrorCode=e.code;result.processError=e.code;});
 for(const pipe of [child.stdout,child.stderr])pipe.on('data',b=>{raw+=b.toString();state.lineCount+=b.toString().split('\n').length-1;if(pipe===child.stderr)collectResourceTrace(resource,b);if(raw.length>20*1024*1024){expired=true;child.kill('SIGTERM');}});
 // 환경 셸을 제외하고 실제 실행 파일을 확인한 뒤 RSS 표본 수집을 시작한다.
 watchdog=setTimeout(()=>{expired=true;signals.push({signal:'SIGTERM',reason:'300s runtime deadline'});child.kill('SIGTERM');forceTimer=setTimeout(()=>{if(child.exitCode===null&&child.signalCode===null){signals.push({signal:'SIGKILL',reason:'deadline cleanup'});child.kill('SIGKILL');}},5000);},300000);
 await waitReady(`http://127.0.0.1:${result.http}`,child,state);result.readiness=state.lastReadiness;
 const image=spawnSync('/usr/sbin/lsof',['-a','-p',String(child.pid),'-d','txt','-Fn'],{encoding:'utf8',timeout:3000});check(image.status===0&&image.stdout.split('\n').includes('n'+binary),'actual executable binding');result.executableBound=true;result.executableBoundMs=performance.now()-started;sampleTimer=setInterval(sample,1000);sample();
 const auth=await bootstrapRecordingUiAuth(`http://127.0.0.1:${result.http}`,passwords, path.join(tmp,'state/users.json'));cookie=auth.cookies[0];secrets.push(...auth.cookies);
 const source={sourceId:'9101',displayName:'Memory Owner fixture',kind:'file',file:'owner.mp4',enabled:true,recording:{enabled:false,revision:1,continuousMaxBytes:128*1024*1024,eventMaxBytes:128*1024*1024,continuousMaxAgeMs:3600000,eventMaxAgeMs:3600000}};
 await request('POST','/ops/api/sources',source);result.initialStatus=await request('GET','/ops/api/recordings/status');
 for(let i=0;i<1;i++){
  const entry={cycle:i+1,beginMs:performance.now()-started};cycles.push(entry);source.recording={...source.recording,enabled:true,revision:source.recording.revision+1};await request('PUT','/ops/api/sources/9101',source);
  await until(async()=>{const s=await request('GET','/ops/api/recordings/status');return s.channels.some(x=>x.channelId==='9101'&&x.active);},'recording active');
  await pause(3500);source.recording={...source.recording,enabled:false,revision:source.recording.revision+1};await request('PUT','/ops/api/sources/9101',source);
  await until(async()=>{const s=await request('GET','/ops/api/recordings/status');const ch=s.channels.find(x=>x.channelId==='9101');if(ch&&!ch.active){entry.status=s;check(ch.continuousBytes>0,'recording media bytes');return true;}return false;},'recording disabled');
  entry.endMs=performance.now()-started;entry.pass=true;sample();await pause(250);
 }

 result.beforeRtsp=await request('GET','/lab/runtime/status');
 for(let i=0;i<2;i++){
  const entry={cycle:i+1,beginMs:performance.now()-started};rtspCycles.push(entry);
  const url=`rtsp://127.0.0.1:${result.rtsp}/gst-lifetime?file=owner.mp4`;
  const argv=['-hide_banner','-nostdin','-loglevel','warning','-rtsp_transport','tcp','-i',url,'-t','2.5','-map','0:v:0','-an','-progress','pipe:1','-f','null','-'];
  const decoder=spawn('/opt/homebrew/bin/ffmpeg',argv,{cwd:tmp,env:{PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:path.join(tmp,'tmp')},stdio:['ignore','pipe','pipe']});entry.pid=decoder.pid;entry.command=['/opt/homebrew/bin/ffmpeg',...argv];let stdout='',stderr='';
  const decoderDone=new Promise(resolve=>{decoder.once('error',e=>{entry.spawnError=e.code;});decoder.once('close',(code,signal)=>resolve({code,signal}));});
  decoder.stdout.on('data',b=>{stdout+=b.toString();});decoder.stderr.on('data',b=>{stderr+=b.toString();});
  let forced;const deadline=setTimeout(()=>{entry.deadlineExceeded=true;signals.push({owner:'ffmpeg',pid:decoder.pid,signal:'SIGTERM',reason:'20s client deadline'});decoder.kill('SIGTERM');forced=setTimeout(()=>{if(decoder.exitCode===null&&decoder.signalCode===null){signals.push({owner:'ffmpeg',pid:decoder.pid,signal:'SIGKILL',reason:'client cleanup'});decoder.kill('SIGKILL');}},2000);},20000);
  const done=await decoderDone;clearTimeout(deadline);clearTimeout(forced);Object.assign(entry,done);entry.frames=Math.max(0,...[...stdout.matchAll(/^frame=(\d+)/gm)].map(m=>Number(m[1])));entry.stdout=stdout;entry.stderr=stderr;
  check(done.code===0&&!done.signal&&!entry.spawnError&&!entry.deadlineExceeded&&entry.frames>0,'RTSP playback/normal client exit');
  await until(async()=>{const v=await request('GET','/lab/runtime/status');entry.closure=v;const d=v.debugCounters;check(d&&Number.isFinite(d.busWatchCreatedCount),'missing Gst counters');const gate=mediaOwnerGate(raw,i+1);entry.mediaOwnerGate=gate;check(!raw.includes('CRITICAL'),'GStreamer CRITICAL');return gate.pass&& d.rtspMediaConfiguredCount===i+1&&d.rtspMediaUnpreparedCount===i+1&&d.rtspEgressSessionCreatedCount===i+1&&d.rtspEgressSessionStoppedCount===i+1&&d.rtspEgressSessionDestroyedCount===i+1&&d.busWatchCreatedCount===0&&d.busWatchDestroyedCount===0&&d.rtspPipelineNullTransitionCount===i+1;},'RTSP Media signal owner closure');
  const d=entry.closure.debugCounters;check(d.appsrcPushAfterStopCount===0&&d.rtspAppsrcFlowErrorDuringActiveCount===0&&d.rtspPendingQueueSizeAtDestroy===0,'RTSP callback/queue terminal state');
  entry.endMs=performance.now()-started;entry.pass=true;sample();
 }
 result.finalRuntime=await request('GET','/lab/runtime/status');
 result.finalStatus=await request('GET','/ops/api/recordings/status');result.processesBeforeStop=snapshotProcesses().filter(x=>x[2]===child.pid);result.functionalPass=true;
}catch(e){result.firstFailure=scrub(e.message);result.failureStack=scrub(e.stack??'');}
finally {
 if(watchdog)clearTimeout(watchdog);if(forceTimer)clearTimeout(forceTimer);
 if(child){try{result.stop=await stopServer(child,{onSignal:(signal,edge,sent)=>{if(edge==='after')signals.push({owner:'product',signal,sent,reason:'normal cleanup'});}});}catch(e){result.cleanupFailure=scrub(e.message);}result.exitCode=child.exitCode;result.signalCode=child.signalCode;if(child.exitCode!==null||child.signalCode!==null)await closed;}
 if(sampleTimer)clearInterval(sampleTimer);
 try {
  if(child){result.ownedProcessesRemaining=snapshotProcesses().filter(x=>x[0]===child.pid||x[2]===child.pid||rtspCycles.some(c=>c.pid===x[0]));check(result.ownedProcessesRemaining.length===0,'owned PID/PGID remains');}
  result.ports={};for(const p of [result.http,result.rtsp].filter(Boolean))result.ports[p]=await assertPortClosed(p);
  result.allDescendants='UNKNOWN: sampled group/PID absent; detached unseen descendants not proven';
  result.resource=finishResourceTrace(resource);
  const added=(raw.match(/shared\.subscriber\.added role=recorder/g)||[]).length,removed=(raw.match(/shared\.subscriber\.removed role=recorder/g)||[]).length;
  result.subscribers={added,removed};check(added===1&&removed===1,'recorder lifecycle imbalance');
  result.queueCosts=raw.split('\n').filter(x=>x.startsWith('[recorder-cost]')).map(x=>Object.fromEntries([...x.matchAll(/(\w+)=(\d+)/g)].map(m=>[m[1],Number(m[2])])));
  check(result.queueCosts.length===1&&result.queueCosts.every(x=>x.enqueued>0&&x.dequeued>0&&x.maxDepth<=256&&x.maxBytes<=x.payloadBytes),'queue evidence missing/invalid');
  check(samples.length>0&&samples.every(x=>!x.error&&x.pid===child.pid&&Number.isFinite(x.rssBytes)&&x.rssBytes>0&&x.rssBytes<=4*1024**3),'RSS observation invalid/over existing criterion');
  result.rss={samples:samples.length,first:samples[0].rssBytes,last:samples.at(-1).rssBytes,peakObserved:Math.max(...samples.map(x=>x.rssBytes)),enforcement:'NONE; sampled single product PID'};
  const rows=prefix=>raw.split('\n').filter(x=>x.startsWith(prefix)).map(x=>({role:x.match(/role=(\w+)/)?.[1],...Object.fromEntries([...x.matchAll(/(\w+)=(\d+)/g)].map(m=>[m[1],Number(m[2])]))}));
  result.packetOwners=rows('[packet-owner]');result.packetCaches=rows('[packet-cache]');
  check(result.packetOwners.filter(x=>x.role==='recorder').length===1&&result.packetOwners.every(x=>x.valid===1&&x.queuedBytes===0&&x.queuedCapacity===0&&x.callbackBytes===0&&x.callbackCapacity===0&&x.acquiredBytes>0&&x.acquiredBytes===x.releasedBytes&&x.peakCapacity>=x.peakBytes),'packet owner lifetime/accounting');
  const probes=raw.split('\n').filter(x=>x.startsWith('[shutdown] ')).map(x=>JSON.parse(x.slice(11)));
  const stagePairs=stage=>{const e=probes.filter(x=>x.stage===stage),begin=e.filter(x=>x.edge==='begin'),end=e.filter(x=>x.edge==='end');check(begin.length===end.length&&begin.every(b=>end.filter(x=>x.id===b.id&&x.beginNs===b.beginNs&&x.ns>=b.ns).length===1),'incomplete shutdown stage '+stage);return end.length;};
  result.sourceClosure={workerStarts:raw.split('\n').filter(x=>x.startsWith('[session] auxiliary started source worker key=')).length,workerStops:stagePairs('source-worker-stop'),branchJoins:stagePairs('source-branch-join')};
  check(!raw.includes('[shutdown-loss]')&&result.sourceClosure.workerStarts===1&&result.sourceClosure.workerStops===1&&result.sourceClosure.branchJoins===3,'source worker/join closure');
  check(result.packetCaches.length>0&&result.packetCaches.every(x=>x.valid===1&&x.videoBytes===0&&x.videoCapacity===0&&x.audioBytes===0&&x.audioCapacity===0),'source GOP cache closure');
  const terminal=result.finalRuntime?.debugCounters;check(terminal&&terminal.sharedStreamSubscriberAddedCount===3&&terminal.sharedStreamSubscriberRemovedCount===3,'all subscriber closure');
  const lifecycleCount=event=>raw.split('\n').filter(x=>x.includes('[runtime-debug-counter] '+event)).length;
  result.gstClosure={busCreated:lifecycleCount('rtsp.bus-watch.created'),busDestroyed:lifecycleCount('rtsp.bus-watch.destroyed'),pipelineNull:lifecycleCount('rtsp.pipeline.null')};
  result.mediaOwnerGate=mediaOwnerGate(raw,2);check(result.mediaOwnerGate.pass,'RTSP Media owner: '+result.mediaOwnerGate.reason);
  check(result.gstClosure.busCreated===0&&result.gstClosure.busDestroyed===0&&result.gstClosure.pipelineNull===2,'RTSP Gst owner closure');
  check(rtspCycles.length===2&&rtspCycles.every(x=>x.pass),'RTSP cycle incomplete');
  result.productDiagnostics={warnings:raw.split('\n').filter(x=>/GStreamer.*WARNING|GLib.*WARNING|\[gst\] pipeline error:|\[gst\] failed to install media message owner|\[gst\] media message owner allocation failed/.test(x)),critical:raw.split('\n').filter(x=>/CRITICAL/.test(x)),evidenceRejected:raw.split('\n').filter(x=>/file evidence unavailable/.test(x)),memoryEngineErrors:raw.split('\n').filter(x=>/bad_alloc|out of memory|TEST_ENGINE_FAILURE|libc\+\+abi: terminating/.test(x))};
  check(!result.productDiagnostics.warnings.length&&!result.productDiagnostics.critical.length&&!result.productDiagnostics.memoryEngineErrors.length&&!result.productDiagnostics.evidenceRejected.length,'product CRITICAL/memory/evidence error');
  result.trend={firstToLastRssBytes:result.rss.last-result.rss.first,conclusion:'Short single-PID sample only; no leak/stability decision; prior resourceTrendPass=false unchanged'};
  result.elapsedMs=performance.now()-started;check(result.elapsedMs<=600000&&!expired,'runtime deadline exceeded');
  check(result.functionalPass&&result.exitCode===0&&!result.signalCode&&!result.cleanupFailure,'product execution not qualified');result.pass=true;
 }catch(e){result.firstFailure??=scrub(e.message);result.gateFailure=scrub(e.message);result.pass=false;}
 const sanitized=scrub(raw);check(secrets.every(s=>!s||!sanitized.includes(s)),'secret retained in log');fs.writeFileSync(path.join(out,'product.log'),sanitized,{mode:0o600});fs.writeFileSync(path.join(out,'requests.json'),scrub(JSON.stringify(requests,null,2)));fs.writeFileSync(path.join(out,'rss-samples.json'),JSON.stringify(samples,null,2));
 if(!child||result.ownedProcessesRemaining?.length===0){check(tmp.startsWith('/private/tmp/v450-gst-run-')&&!fs.lstatSync(tmp).isSymbolicLink(),'runtime ownership');fs.rmSync(tmp,{recursive:true});result.temporaryRuntime={path:tmp,removed:!fs.existsSync(tmp)};check(result.temporaryRuntime.removed,'temporary runtime remains');}else result.temporaryRuntime={path:tmp,removed:false};
 result.elapsedMs??=performance.now()-started;result.sigkillCount=signals.filter(x=>x.signal==='SIGKILL').length;result.productSigkillCount=signals.filter(x=>x.signal==='SIGKILL'&&x.owner!=='ffmpeg').length;result.testOnlySigkillCount=signals.filter(x=>x.signal==='SIGKILL'&&x.owner==='ffmpeg').length;result.secretScan={knownSyntheticCredentialsAbsent:true,rawTraceCreated:false};result.elapsedWithCleanupMs=performance.now()-started;result.pass=result.pass&&result.temporaryRuntime.removed&&result.sigkillCount===0&&result.elapsedWithCleanupMs<=600000;const serialized=scrub(JSON.stringify(result,null,2));check(secrets.every(s=>!s||!serialized.includes(s)),'secret retained in result');fs.writeFileSync(path.join(out,'result.json'),serialized);
 console.log(JSON.stringify({pass:result.pass,firstFailure:result.firstFailure,recordingCycles:cycles.filter(x=>x.pass).length,rtspCycles:rtspCycles.filter(x=>x.pass).length,exitCode:result.exitCode,elapsedMs:result.elapsedMs,rss:result.rss,subscribers:result.subscribers,cleanup:result.temporaryRuntime,sigkill:result.sigkillCount}));
}
process.exitCode=result.pass?0:1;
