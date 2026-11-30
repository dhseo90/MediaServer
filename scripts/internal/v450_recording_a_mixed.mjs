// 파일 용도: 기존 혼합 실행기에 인증된 A 확인·저장 부하만 연결한 제한 관측. 짧은 준비 실행은 장시간/자원/UI PASS가 아니다.
import {sdkChildEnvironment} from './official_sdk_child.mjs';
import {AnonymousForensicWriter,validateAnonymousDetail} from './recording_anonymous_forensic.mjs';
import {selectSmokeBuild,smokeProductEnvironment} from './recording_smoke_build.mjs';
import {completionCollection} from './recording_completion_collection.mjs';
import {selectStateInputProfile,requireStateInputExecutable,validateQualifiedStateInput} from './recording_state_input_profile.mjs';
import {memoryObservationMode,memoryAttributionCollector,collectMemoryAttribution,memoryAttributionSnapshot,finishMemoryAttribution} from './recording_memory_attribution.mjs';
import {catalogHolderSummary} from './recording_latency_trace.mjs';
import {resourceTraceCollector,collectResourceTrace,currentResourceTrace,finishResourceTrace} from './recording_resource_trace.mjs';
import {createReviewTestArtifacts} from './va_review_test_artifacts.mjs';
import {runReviewSeed,resolveReviewRuntimeArchive} from './va_review_seed_process.mjs';
import {MixedALoad,requireMixedWindows} from './v450_recording_a_load.mjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import dgram from 'node:dgram';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {CurrentRecordingObserver,CurrentLongrunProgress,CurrentObservationBudget,summarizeCurrentSamples,closedJournalComplete,disabledChannelsExact,measureCurrentRootStable,rootCollectionEntry,summarizeFixtureGeneration,captureRetentionFixture,freezeCurrentWorkspace,measureCurrentWorkspace,createWorkspaceFailureCapture,admitWorkspaceSnapshot,workspaceAnonymousBytes,runCurrentRecovery} from "./recording_current_observer.mjs";
import {collectProcess,newLaunchIdentity,captureLaunchIdentity,failLaunchIdentity,assertLaunchMetrics,recordLaunchMetricsFailure,launchIdentityCoverage} from "./recording_foundation_observer.mjs";
import {mixedPreparationContract,mixedRecordingProfile,mixedRecordingSettings,assertMixedRecordingRegistry,assertMixedFixtureInput,visualRequestSummary,searchFailureSummary,visualPhaseSummary,parseLongrunArgs,sampleContinuity,nextRecordingSettings,mediaAbsent,assertSampleStep,summarizeAvailableSamples,slowTraceSummary,nextSampleDelay,frameTraceSummary,captureBoundedProcessLog,processLogCaptureComplete,assertMixedFrameTraceMode} from "./recording_longrun_progress.mjs";
import {measuredHttpResponse,createRecordingStatusCapture,recordingStateSummary} from "./recording_current_app_helpers.mjs";
import {reservePort,stopServer,assertPortClosed,bootstrapRecordingUiAuth,createUiAuthPasswords} from "./verify_v410_recording_ui_contract.mjs";
import {createProcessCleanup} from "./recording_process_cleanup.mjs";
import {assertLocalIceConfig} from "./verify_local_ice_guard.mjs";
import {summarizeSpawnDiagnostic,validatedPhaseReceipt,snapshotTree,copyVerified,receiptTree,diagnosticRootIdentity,sourceManifest,preserveDiagnosticReceipt} from "./recording_archive_diagnostic_profile.mjs";
import {removeDiagnosticRoot} from "./recording_failure_capture.mjs";
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const root=process.argv[2],args=process.argv.slice(3),short=args.length===1&&args[0]==='--app-observe';
// 명시 State opt-in은 보존된 실제 Writer 증거와 실행 자산을 제품 시작 전에 결속한다.
const blockerMode=process.env.MEDIA_SERVER_BLOCKER_RESOLUTION==='1';
if(blockerMode&&!short)throw Error('blocker-short-only');
const stateExecution=requireStateInputExecutable(selectStateInputProfile(args,process.env.MEDIA_SERVER_STATE_INPUT_PROFILE));
const smokeBuild=selectSmokeBuild(repo);
if(smokeBuild&&(!short||stateExecution))throw Error('smoke-short-only');
const executionArchive=resolveReviewRuntimeArchive({repo,stateExecution:smokeBuild??stateExecution});
const qualificationRunId=process.env.MEDIA_SERVER_STATE_V2_SMOKE_RUN_ID;
let qualification=null;
if(qualificationRunId!==undefined){
  if(!blockerMode||!short||stateExecution||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(qualificationRunId))throw Error('v2-smoke-mode');
  const input=process.env.MEDIA_SERVER_STATE_V2_SMOKE_INPUT,modelDirectory=process.env.MEDIA_SERVER_STATE_V2_SMOKE_MODELS;
  if(!input||!modelDirectory||fs.realpathSync(input)!==input||fs.realpathSync(modelDirectory)!==modelDirectory)throw Error('v2-smoke-path');
  const bytes=fs.readFileSync(input);validateQualifiedStateInput(bytes);
  qualification={contract:'v2',runId:qualificationRunId,input:{path:input,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length},modelDirectory};
}
const stateDiagnose=args.length===1&&args[0]==='--state-diagnostic';
const contentionDiagnose=args.length===1&&args[0]==='--contention-diagnostic';
const memoryDiagnose=args.length===1&&args[0]==='--memory-attribution-diagnostic';
const memoryObserve=memoryObservationMode(args); // 관측만 공유하며 state의 기능/삭제/지연 gate는 유지한다.
const diagnose=memoryDiagnose||contentionDiagnose||stateDiagnose||(args.length===1&&args[0]==='--frame-diagnostic');
const frameTraceMode='bounded';
const preparationContract=mixedPreparationContract(args);
const fixtureProfile=mixedRecordingProfile('continuous-r114');
console.log('[fixture-profile] '+JSON.stringify(fixtureProfile));
const duration=short?30000:contentionDiagnose?900000:stateDiagnose?2700000:diagnose?600000:parseLongrunArgs(args);
if(!path.isAbsolute(root)||fs.realpathSync(root)!==root||!path.basename(root).startsWith('media-server-current-observer-')||(fs.statSync(root).mode&0o777)!==0o700)throw Error('owned-run-root');
const artifacts=createReviewTestArtifacts(repo);
const workspaceFailure=createWorkspaceFailureCapture(artifacts.outputDir);
let statusAdmissionMetrics=null;
const statusCapture=createRecordingStatusCapture(artifacts.outputDir,{admit:async bytes=>{
 const storage=await storageNow(null,{asyncRetry:true,purpose:'status'}),last=statusAdmissionMetrics;
 if(!last){const error=Error('workspace-status-measurement-missing');workspaceFailure.capture(error,{kind:'status-write-admission'});throw error;}
 admitWorkspaceSnapshot({storage,baseline:workspace??{fixedBytes:0,capBytes:448*1024*1024},
  metrics:last??null,expectedPid:last.expectedPid,...(short?{expectedStart:last.expectedStart}:{}),additionalBytes:bytes,
  context:{kind:'status-write-admission',sampleIndex:samples.length,metricsCoverage:'status request collection; sequential with filesystem scan',productOwner:last?.productOwner??null}},workspaceFailure);
}});
let aLoad=null,auth=null,seedInfo=null;const passwords=createUiAuthPasswords();
const start=performance.now(),deadline=start+(short?180000:contentionDiagnose?1080000:stateDiagnose?2880000:diagnose?780000:7380000),processes=[],samples=[],ports=[];
const native=path.join(root,'normalize'),collector=path.join(root,'process-metrics');
const anonymousForensic=stateDiagnose?new AnonymousForensicWriter(path.join(root,'anonymous-fd-observations.bin')):null;let anonymousForensicSummary=null;
let workspace=null,fixtureGenerationEvidence=null;
// 부모의 새 로그/receipt도 가변 비용이다. 복구 copy만 기존 별도 C 예산으로 센다.
function storageNow(copy=null,{asyncRetry=false,purpose='cleanup'}={}){
 const measuredAt=performance.now(),attemptId=(storageNow.attemptSerial=(storageNow.attemptSerial??0)+1);let scope='Root';
 const options={asyncRetry,purpose,lastCompleteSample:samples.length,
   deadlineAt:Math.min(deadline,observationStart===null?deadline:(samples.at(-1)?.phaseAt??observationStart)+15000),
   cancelled:()=>purpose!=='cleanup'&&cancelled};
 const capture=error=>{
   error.rootCollection??={schema:'root-collection-failure-v1',purpose,scope,attemptId,attempt:1,retries:{missing:0,generation:0,publication:0},lastCompleteSample:samples.length,
     startedAt:measuredAt,failedAt:performance.now(),first:rootCollectionEntry(scope==='Parent'?artifacts.allowedRoot:root,error.path,error),
     last:rootCollectionEntry(scope==='Parent'?artifacts.allowedRoot:root,error.path,error),partialDiscarded:true,complete:false};
   if(error.code)error.message='root-collection-'+(/^[A-Z0-9_]{1,24}$/.test(error.code)?error.code:'UNKNOWN');
   workspaceFailure.capture(error,{kind:'root-measurement',purpose,scope,measurementStartedAt:measuredAt,measurementFailedAt:performance.now()});throw error;
 };
 const finish=storage=>{
  scope='Parent';const parentStartedAt=performance.now(),extra=fs.readdirSync(artifacts.allowedRoot).filter(n=>!n.startsWith('media-server-current-observer-')).reduce((sum,n)=>sum+size(path.join(artifacts.allowedRoot,n)),0);
  const parentCompletedAt=performance.now(),combined={...storage,totalBytes:storage.totalBytes+extra,parentOutputBytes:extra,
    measurementStartedAt:storage.measurementStartedAt??measuredAt,measurementCompletedAt:parentCompletedAt,parentStartedAt,parentCompletedAt};
  const bounds=admitWorkspaceSnapshot({storage:combined,baseline:workspace??{fixedBytes:0,capBytes:448*1024*1024},context:{kind:'root-parent-copy'}},workspaceFailure);
  return {...combined,...bounds,capExceeded:false};
 };
 try{const measured=workspace?measureCurrentWorkspace(root,workspace,copy,options):measureCurrentRootStable(root,options);
   return asyncRetry?measured.then(finish).catch(capture):finish(measured);
 }catch(error){return capture(error);}
}

let cancelled=false,failed=0,passed=0,observer,progress,phaseResult,summary,udp,udpClosed=false,observationStart=null;
process.on('SIGTERM',()=>{cancelled=true;});process.on('SIGINT',()=>{cancelled=true;});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function check(ok,label){if(!ok)throw Error(label);passed++;console.log('[pass] '+label);}
function size(dir){let bytes=0,entries=0;function visit(p){const s=fs.lstatSync(p);if(++entries>100000)throw Error('root-entry-bound');
  if(s.isSymbolicLink()){if(!p.startsWith(path.join(root,'gst-cache')+path.sep))throw Error('root-unsafe-symlink');bytes+=s.size;return;}
  if(s.isDirectory())for(const n of fs.readdirSync(p))visit(path.join(p,n));else{if(!s.isFile()||s.nlink!==1)throw Error('root-unsafe-file');bytes+=s.size;}}visit(dir);return bytes;}
// live SQLite에 별도 reader lock을 만들지 않는다. page PRAGMA는 writer 종료 뒤 post-stop에서만 실행한다.
function rootDiagnostic(reason,measurement=storageNow(),final=false){const journalMutationTypes=observer?{...observer.typeCounts}:null;
  const journalMutationTypesCoverage=observer?'drained-prefix-only; unread-or-partial-tail-excluded':'observer-unavailable';
  console.log('[root-storage] '+JSON.stringify({reason,final,elapsedMs:Math.round(performance.now()-start),journalMutationTypes,journalMutationTypesCoverage,...measurement}));return measurement;}
function cadence(){if(observationStart!==null){const now=performance.now(),previous=samples.at(-1)?.phaseAt??observationStart;
  if(now-previous>15000){console.log('[sample-gap] '+JSON.stringify({previousAt:previous,observedAt:now,gapMs:now-previous,limitMs:15000}));throw Error('sample-gap');}}}
async function budget(){if(cancelled)throw Error('observation-cancelled');if(performance.now()>deadline)throw Error('observation-deadline');cadence();const storage=await storageNow(null,{asyncRetry:true,purpose:'budget'});if(storage.capExceeded){rootDiagnostic('root-cap');throw Error('observation-root-cap');}const traceFailure=processes.find(p=>p.completionTrace?.error||p.resourceTrace?.error||(memoryObserve&&p.memoryTrace?.error));if(traceFailure)throw Error('resource-trace-collection:'+(traceFailure.completionTrace.error||traceFailure.resourceTrace.error||traceFailure.memoryTrace.error));if(processes.some(p=>p.overflow))throw Error('private-log-cap');cadence();}
async function until(fn,ms=15000){const end=performance.now()+ms;while(performance.now()<end){await budget();const v=await fn();if(v)return v;await pause(100);}throw Error('observation-wait-timeout');}
function environment(http,rtsp,stun){const env={...sdkChildEnvironment(),PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:path.join(root,'tmp')};
  const values={SKIP_LOCAL_ENV:1,SKIP_BUILD:1,SKIP_ENV_CHECK:1,BUILD_DIR:path.join(repo,'build-gst-onnx'),BIN_PATH:path.join(repo,'build-gst-onnx/media_server'),AUTH_MODE:'auto',ENABLE_AI:0,ENABLE_LAB:0,ENABLE_OPS:1,ENABLE_CLIENT:0,ENABLE_YOUTUBE_SOURCE:0,
    LISTEN_ADDRESS:'127.0.0.1',HTTP_LISTEN_ADDRESS:'127.0.0.1',LISTEN_PORT:rtsp,HTTP_LISTEN_PORT:http,FORCE_RTSP_TCP:1,
    FILE_ROOT:path.join(root,'input'),DEFAULT_FILE:path.join(root,'input/retention-9101.mp4'),STATE_DIR:path.join(root,'state'),AUTH_USERS_FILE:path.join(root,'state/users.json'),
    SOURCE_REGISTRY:path.join(root,'state/sources.json'),PUBLISHED_VIEWS:path.join(root,'state/views.json'),ANALYSIS_REGISTRY:path.join(root,'state/analysis.json'),
    ANALYSIS_EVENT_STORAGE_ENABLED:0,ANALYSIS_EVENT_STORAGE_PATH:path.join(root,'events/events.jsonl'),ANALYSIS_EVENT_POST_ENABLED:0,
    ANALYSIS_EVENT_CLIP_HOOK_ENABLED:0,ANALYSIS_EVENT_CLIP_DIR:path.join(root,'events/clips'),ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED:0,ANALYSIS_EVENT_SNAPSHOT_DIR:path.join(root,'events/snapshots'),
    VA_REVIEW_ENABLED:1,VA_REVIEW_LOCAL_ENDPOINT:'http://127.0.0.1:1',VISUAL_SEARCH_ENABLED:1,VISUAL_SEARCH_MODEL_DIRECTORY:stateExecution?.modelDirectory??qualification?.modelDirectory??path.join(repo,'models/v430-siglip2'),VISUAL_SEARCH_SCAN_SECONDS:1,VISUAL_SEARCH_SAMPLE_SECONDS:1,EVIDENCE_ENABLED:1,RECORDING_ENABLED:1,RECORDING_STORAGE_ROOT:path.join(root,'recordings'),RECORDING_SEGMENT_DURATION_SECONDS:2,RECORDING_RESERVED_FREE_BYTES:0,RECORDING_RETENTION_INTERVAL_MS:1000,
    VERIFY_RECORDING_STATE_TRACE:1,VERIFY_CATALOG_HOLDER_TRACE:diagnose&&!stateDiagnose?1:0,VERIFY_VISUAL_REQUEST_TRACE:1,VERIFY_RECORDING_SEARCH_TRACE:1,VERIFY_VISUAL_LATENCY_TRACE:short?1:0,VERIFY_RECORDING_RESOURCE_TRACE:1,VERIFY_FRAME_TRACE:frameTraceMode,VERIFY_RECORDING_LATENCY_TRACE:1,VERIFY_RECORDING_LATENCY_SLOW_ONLY:1,
    GST_CACHE_DIR:path.join(root,'gst-cache'),GST_PLUGIN_PROFILE:'headless',WEBRTC_STUN_SERVER:`stun://127.0.0.1:${stun}`,WEBRTC_TURN_SERVER:''};
  Object.assign(values,smokeProductEnvironment(smokeBuild));
  if(stateExecution){values.BIN_PATH=stateExecution.product;values.BUILD_DIR=path.dirname(stateExecution.runtime);}
  if(memoryObserve||blockerMode)values.VERIFY_MEMORY_ATTRIBUTION=1;
  if(blockerMode)values.VERIFY_MULTIFINALIZE_BLOCKERS=1;
  if(stateDiagnose)values.VERIFY_MEMORY_COMPACT=1;
  if(stateDiagnose||blockerMode)values.SHUTDOWN_PROBE="stop";
  if(memoryDiagnose)values.VERIFY_CATALOG_SUBCOSTS=1;
  if(contentionDiagnose||memoryDiagnose)values.VERIFY_CATALOG_HOLDER_WHOLE_REQUESTS='slow-first';
  for(const [k,v] of Object.entries(values))env['MEDIA_SERVER_'+k]=String(v);return env;
}
async function request(app,method,route,body,observeStatus=false){const begin=performance.now();await budget();console.log('[request-budget] '+JSON.stringify({elapsedMs:Math.round(performance.now()-begin)}));
  const response=await measuredHttpResponse({route,method,correlateSearch:true,maxBytes:4*1024*1024,report:value=>console.log('[http-timing] '+JSON.stringify(value)),
    request:diagnosticHeaders=>fetch(app.base+route,{method,redirect:'error',signal:AbortSignal.timeout(4000),headers:{...diagnosticHeaders,...(app.cookie?{Cookie:app.cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined})});
  if(response.status!==200&&response.status!==201){console.log('[http-failed-response] '+JSON.stringify({method,route,status:response.status,body:response.bytes.toString()}));throw Error('http-status-'+response.status);}
  if(observeStatus){const receivedAt=performance.now(),metricBegin=receivedAt;let metricError=null;statusAdmissionMetrics=null;
    try{statusAdmissionMetrics={...await collectProcess(collector,app.child.pid,{anonymousDetail:stateDiagnose}),expectedPid:app.child.pid,measurementStartedAt:metricBegin,measurementCompletedAt:performance.now(),productOwner:{...currentResourceTrace(app.resourceTrace),receivedAt:app.resourceTrace.receivedAt}};if(short){assertLaunchMetrics(app.identity,statusAdmissionMetrics);statusAdmissionMetrics.expectedStart=app.identity.startIdentity;app.identityStatusSamples++;}workspaceAnonymousBytes(statusAdmissionMetrics,app.child.pid);if(stateDiagnose)validateAnonymousDetail(statusAdmissionMetrics);}
    catch(error){if(short)recordLaunchMetricsFailure(app.identity,error);workspaceFailure.capture(error,{kind:'status-metrics',pid:app.child.pid,measurementStartedAt:metricBegin,failedAt:performance.now()});metricError=error;}
    const judged=await statusCapture.inspectAsync(response,{startedAt:begin,receivedAt});
    console.log('[recording-status-judgment] '+JSON.stringify(judged.summary));
    if(!judged.summary.passed)console.log('[recording-status-failure] '+JSON.stringify(statusCapture.failure()));
    if(judged.summary.parseFailure)throw Error('recording-status-json-parse');
    for(const row of judged.summary.rows)check(row.passed,'LP26-O05 active '+row.channelId);
    if(!judged.summary.passed)throw Error('recording-status-channels-shape');
    if(metricError)throw metricError;
    return judged.parsed;}
  return JSON.parse(response.bytes.toString());}
const mixed={windows:Array.from({length:3},()=>({structured:0,visual:0,evidence:0,visualEvidence:0})),cycles:0,searchSuccess:0,searchUnavailable:0,searchSuccessByClient:[0,0,0,0],createComplete:0,createPartial:0,createSuccess:0,createBusy:0,retainedChecks:0,deletedSourceObserved:false,searchLatencyMs:[],createLatencyMs:[],visualResults:0,visualCreated:0,visualExpired:0,visualIndexObservations:[]};let nextEvidence=0,savedEvidence=null,savedStructuredEvidence=null;
async function evidenceFetch(app,route,method='GET',body){
 const started=performance.now();
 const routeKind=route.split('?')[0].replace(/\/(?:ep-|vr-|vj-|ad-)[^/]+/g,'/owned-id');
 const result=await measuredHttpResponse({route,method,correlateSearch:true,maxBytes:4*1024*1024,
  report:value=>console.log('[mixed-http-timing] '+JSON.stringify({...value,routeKind})),
  request:diagnosticHeaders=>fetch(app.base+route,{method,redirect:'error',signal:AbortSignal.timeout(5000),headers:{...diagnosticHeaders,Cookie:app.cookie,...(method==='POST'?{'Content-Type':'application/json'}:{})},body:method==='POST'?JSON.stringify(body??{}):undefined})});
 return {...result,elapsedMs:performance.now()-started};
}
async function verifySavedEvidence(app,afterRestart=false){
 const globalSavedEvidence=savedEvidence;
 for(const savedEvidence of [globalSavedEvidence,savedStructuredEvidence].filter(Boolean)){const result=await evidenceFetch(app,'/ops/api/recordings/evidence/'+savedEvidence.id);check(result.status===200,'V440 saved detail remains readable');const detail=JSON.parse(result.bytes);
 check(JSON.stringify(detail.manifest)===savedEvidence.manifest,'V440 immutable manifest');
 const file=await evidenceFetch(app,'/ops/api/recordings/evidence/'+savedEvidence.id+'/assets/0');
 check(file.status===200&&crypto.createHash('sha256').update(file.bytes).digest('hex')===savedEvidence.sha256,'V440 preserved PNG bytes');
 console.log('[saved-evidence-sources] '+JSON.stringify({atMs:Date.now(),id:savedEvidence.id,afterRestart,currentSources:detail.currentSources}));mixed.deletedSourceObserved ||= detail.currentSources.some(v=>v.state==='deleted');mixed.retainedChecks++;}
 if(afterRestart&&preparationContract.requiresDeletion)check(mixed.deletedSourceObserved,'V440 original actually deleted before restart readback');
}
async function evidenceLoad(app){
 if(performance.now()<nextEvidence)return;nextEvidence+=15000;const window=observationStart===null?null:mixed.windows[Math.min(2,Math.floor((performance.now()-observationStart)/(duration/3)))];
 const query=new URLSearchParams({channelIds:'9101',startTimeMs:String(Date.now()-3600000),endTimeMs:String(Date.now()+60000),includeUnplaced:'true',limit:'20'});
 const routes=[0,1].map(()=>'/ops/api/recordings/search?'+query).concat([0,1].map(()=>'/ops/api/recordings/visual-search?'+new URLSearchParams({channelIds:'9101,9201',text:'ball',threshold:'-1',limit:'20'})));
 const all=await Promise.all(routes.map(route=>evidenceFetch(app,route)));
 const pages=all.slice(0,2),visual=all.slice(2);
 const index=await evidenceFetch(app,'/ops/api/recordings/visual-search/status');check(index.status===200,'PR77 visual worker status');const state=JSON.parse(index.bytes);check(state.enabled===true,'PR77 visual worker enabled');mixed.visualIndexObservations.push({cycle:mixed.cycles,state:state.state,error:state.error,channels:state.channels.map(c=>({channelId:c.channelId,indexedFrames:c.indexedFrames}))});
 for(const [i,result] of visual.entries()){
  check(result.status===200||result.status===503,'PR77 bounded visual status');
  if(result.status===503){console.log('[visual-query-error] '+JSON.stringify({atMs:Date.now(),client:i+2,status:503,elapsedMs:result.elapsedMs,code:['visual-index-not-ready','visual-search-unavailable','visual-search-busy','visual-source-unavailable','visual-source-changed'].includes(JSON.parse(result.bytes).error)?JSON.parse(result.bytes).error:'unrecognized'}));check(['visual-index-not-ready','visual-search-unavailable','visual-search-busy','visual-source-unavailable','visual-source-changed'].includes(JSON.parse(result.bytes).error),'PR77 explicit visual unavailability');mixed.searchUnavailable++;continue;}
  const found=JSON.parse(result.bytes);check(found.index&&found.appliedQuery&&found.index.identityScope==='worker-instance','V450-R02 query bound used index');check(found.kind==='visual-frame'&&Array.isArray(found.items)&&found.items.every(v=>['9101','9201'].includes(v.channelId)&&Number.isFinite(v.score)),'PR77 actual visual results');console.log('[visual-query-observation] '+JSON.stringify({atMs:Date.now(),client:i+2,status:result.status,elapsedMs:result.elapsedMs,usedIndex:found.index,appliedQuery:found.appliedQuery,items:found.items.map(v=>({id:v.id,channelId:v.channelId,segmentId:v.playbackUrl.split('/').at(-1)}))}));if(window)window.visual+=found.items.length;mixed.visualResults+=found.items.length;mixed.searchSuccess++;mixed.searchSuccessByClient[i+2]++;mixed.searchLatencyMs.push(result.elapsedMs);
 }
 const chosen=visual.find(v=>v.status===200&&JSON.parse(v.bytes).items.length);
 if(chosen){const candidates=JSON.parse(chosen.bytes).items.filter(v=>progress.records.get(v.playbackUrl.split('/').at(-1))?.state==='finalized');
  candidates.sort((a,b)=>{const x=BigInt(progress.records.get(a.playbackUrl.split('/').at(-1)).order),y=BigInt(progress.records.get(b.playbackUrl.split('/').at(-1)).order);return x<y?-1:x>y?1:0;});check(candidates.length>0,'PR77 observed live visual source');const hit=candidates[0];const saved=await evidenceFetch(app,'/ops/api/recordings/visual-search/evidence?'+new URLSearchParams({channelId:hit.channelId,hitId:hit.id}),'POST');
  check([201,410,503].includes(saved.status),'PR77 visual evidence bounded status');const body=JSON.parse(saved.bytes);
  if(saved.status===201){check(['complete','partial'].includes(body.status),'PR77 visual preservation status');mixed.visualCreated++;if(window)window.visualEvidence++;
   if(!savedEvidence){const detail=await evidenceFetch(app,'/ops/api/recordings/evidence/'+body.id);check(detail.status===200,'PR77 visual detail200');const value=JSON.parse(detail.bytes);check(value.manifest.frames.length>0,'PR77 actual visual PNG');savedEvidence={id:body.id,manifest:JSON.stringify(value.manifest),sha256:value.manifest.assets[0].sha256};}
   console.log('[visual-preserved] '+JSON.stringify({atMs:Date.now(),hitId:hit.id,segmentId:hit.playbackUrl.split('/').at(-1),packageId:body.id,status:body.status}));}
  else if(saved.status===410){check(body.error==='visual-hit-unavailable','PR77 refreshed/deleted hit rejects explicitly');mixed.visualExpired++;}
  else{check(['evidence-busy','visual-index-not-ready','visual-search-busy'].includes(body.error),'PR77 concurrent visual preservation busy');mixed.createBusy++;}
 }

 for(const [client,result] of pages.entries()){check(result.status===200||result.status===503,'V440 bounded parallel search status');if(result.status===503){check(['recording-search-unavailable','search-capacity-exceeded'].includes(JSON.parse(result.bytes).error),'V440 explicit search unavailability');mixed.searchUnavailable++;continue;}mixed.searchSuccess++;mixed.searchSuccessByClient[client]++;mixed.searchLatencyMs.push(result.elapsedMs);}
 const successful=pages.find(v=>v.status===200);if(!successful)return;const page=JSON.parse(successful.bytes);if(!page.items.length){check(!mixed.cycles,'V440 search retains current recordings');return;}
 if(window)window.structured+=page.items.length;query.set('snapshotId',page.snapshotId);query.set('hitId',page.items[0].id);
 const created=await Promise.all([0,1].map(()=>evidenceFetch(app,'/ops/api/recordings/search/evidence?'+query,'POST')));
 console.log('[evidence-create-responses] '+JSON.stringify(created.map(v=>({status:v.status,elapsedMs:v.elapsedMs,body:JSON.parse(v.bytes)}))));
 check(created.some(v=>v.status===201),'V440 concurrent creation admits a request');
 for(const r of created){check(r.status===201||r.status===503,'V440 bounded creation status');if(r.status===503){check(JSON.parse(r.bytes).error==='evidence-busy','V440 concurrent busy explicit');mixed.createBusy++;continue;}
  mixed.createSuccess++;if(window)window.evidence++;mixed.createLatencyMs.push(r.elapsedMs);const saved=JSON.parse(r.bytes);const detail=await evidenceFetch(app,'/ops/api/recordings/evidence/'+saved.id);check(detail.status===200,'V440 new detail200');const value=JSON.parse(detail.bytes);
  check(['complete','partial'].includes(value.manifest.status)&&value.manifest.frames.length<=8,'V440 bounded preserved frame sequence');if(value.manifest.status==='partial'){mixed.createPartial++;check(value.manifest.references.some(v=>['deleted','missing','unsupported'].includes(v.state)),'V440 explicit partial reason');}else{mixed.createComplete++;check(value.manifest.frames.length>=1,'V440 complete contains actual PNG');}
  if(!savedStructuredEvidence&&value.manifest.status==='complete')savedStructuredEvidence={id:saved.id,manifest:JSON.stringify(value.manifest),sha256:value.manifest.assets[0].sha256};
 }
 mixed.cycles++;console.log('[mixed-cycle-progress] '+JSON.stringify({elapsedMs:observationStart===null?null:performance.now()-observationStart,searchClients:mixed.searchSuccessByClient,evidenceCreated:mixed.createSuccess,visualCreated:mixed.visualCreated}));await verifySavedEvidence(app);console.log('[evidence-load] '+JSON.stringify({cycles:mixed.cycles,searchSuccess:mixed.searchSuccess,createSuccess:mixed.createSuccess,createBusy:mixed.createBusy,retainedChecks:mixed.retainedChecks,deletedSourceObserved:mixed.deletedSourceObserved}));
}
// R184-B: 기존 인증된 제품 fixture를 사용하는 focused case다.
let blockerResults={...(qualification?{qualification}:{}),scope:'three blockers only; no State45/startup-suite claim',requests:[],auth:null,retention:null};
let blockerSequence=0;
async function bfetch(app,label,route,{cookie=app.cookie,method='GET',body,range}={}) {
 const id='mfb-'+(++blockerSequence),started=performance.now();
 const headers={'X-Media-Search-Request-Id':id,...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{}),...(range?{Range:range}:{})};
 try{
  const response=await fetch(app.base+route,{method,headers,body:body?JSON.stringify(body):undefined,redirect:'manual',signal:AbortSignal.timeout(5000)});
  const bytes=Buffer.from(await response.arrayBuffer());check(bytes.length<=4*1024*1024,'R184-B response bound');
  const selected={};for(const k of ['content-type','content-length','content-range','cache-control','www-authenticate','x-content-type-options'])if(response.headers.has(k))selected[k]=response.headers.get(k);
  const json=selected['content-type']?.includes('json');const value={id,label,pid:app.child.pid,method,route,status:response.status,elapsedMs:performance.now()-started,headers:selected,bytes:bytes.length,body:json?bytes.toString():null,bodySha256:crypto.createHash('sha256').update(bytes).digest('hex'),clientError:null};
  console.log('[blocker-response] '+JSON.stringify(value));blockerResults.requests.push({id,label,pid:value.pid,status:value.status,elapsedMs:value.elapsedMs});return {...value,json:json?JSON.parse(bytes):null};
 }catch(error){console.log('[blocker-client-error] '+JSON.stringify({id,label,pid:app.child.pid,method,route,elapsedMs:performance.now()-started,name:error.name,code:error.cause?.code??null,status:null}));throw error;}
}
async function blogin(app,index) {
 const account=auth.accounts[index],response=await fetch(app.base+'/login',{method:'POST',body:new URLSearchParams({username:account.username,password:account.password}),redirect:'manual',signal:AbortSignal.timeout(5000)});
 const cookie=response.headers.getSetCookie().map(v=>v.split(';',1)[0]).join('; ');await response.arrayBuffer();
 console.log('[blocker-login] '+JSON.stringify({pid:app.child.pid,accountIndex:index,status:response.status,cookiePresent:!!cookie}));check(response.status===302&&cookie,'R184-B fresh session login');auth.cookies[index]=cookie;return cookie;
}
async function bpage(app,label,query,{first=null}={}) {
 let initial=first,items=first?[...first.items]:[],cursor=first?.nextCursor??null;
 for(let i=0;i<32;++i){const q=new URLSearchParams(query);if(cursor)q.set('cursor',cursor);
  if(first&&!cursor)break;
  const r=await bfetch(app,label+'-page-'+i,'/ops/api/recordings/search?'+q);check(r.status===200,'R184-B '+label+' status200');const p=r.json;
  check(Array.isArray(p.items)&&p.integrity.membership==='authenticated'&&p.searchBasis&&p.appliedQuery,'R184-B response consumer contract');
  if(!initial)initial=p;else check(p.snapshotId===initial.snapshotId&&p.knownCount===initial.knownCount&&p.unplacedCount===initial.unplacedCount,'R184-B cursor binding');
  items.push(...p.items);cursor=p.nextCursor;if(!cursor)break;
 }
 check(!cursor&&items.length===initial.knownCount+initial.unplacedCount&&new Set(items.map(x=>x.id)).size===items.length,'R184-B complete unique membership');
 console.log('[blocker-membership] '+JSON.stringify({label,pid:app.child.pid,snapshotId:initial.snapshotId,items:items.length,segments:[...new Set(items.map(x=>x.segmentId))]}));return {...initial,items};
}
async function bvisual(app,label,channelIds='9101,9201') {
 const r=await bfetch(app,label,'/ops/api/recordings/visual-search?'+new URLSearchParams({channelIds,text:'ball',threshold:'-1',limit:'200'}));
 check(r.status===200&&r.json.kind==='visual-frame'&&r.json.items.length>0&&r.json.items.every(x=>Number.isFinite(x.score)),'R184-B actual Visual200');return r.json;
}
async function bmetrics(app,label){const m=await collectProcess(collector,app.child.pid);assertLaunchMetrics(app.identity,m);console.log('[blocker-metrics] '+JSON.stringify({label,...m,owner:currentResourceTrace(app.resourceTrace),workspace:storageNow()}));}
async function bdisable(app){await settings(app,false);await until(async()=>{const v=await request(app,'GET','/ops/api/recordings/status');return ['9101','9201'].every(id=>v.channels.some(x=>x.channelId===id&&!x.active));});progress.setActive(performance.now(),false);await drain(performance.now());}
function bexact(page,label){const expected=[...progress.records.values()].filter(x=>['9101','9201'].includes(x.channel)&&x.state==='finalized').map(x=>x.id).sort();const actual=[...new Set(page.items.map(x=>x.segmentId))].sort();console.log('[blocker-oracle] '+JSON.stringify({label,expected,actual,records:[...progress.records.values()].map(x=>({id:x.id,channel:x.channel,order:x.order,state:x.state,knownMappings:x.knownMappings,unknownMappings:x.unknownMappings}))}));check(JSON.stringify(expected)===JSON.stringify(actual),'R184-B '+label+' exact journal membership');}
async function bauth(app,label,route,media){
 for(const [role,cookie,status] of [['owner',app.cookie,200],['scoped-operator',auth.cookies[1],403],['viewer',auth.cookies[2],403],['anonymous',null,401]]){const r=await bfetch(app,label+'-'+role,route,{cookie});check(r.status===status,'R184-B '+label+' '+role+' expected '+status+' actual '+r.status);}
 if(media)for(const [role,cookie,status] of [['owner',app.cookie,206],['scoped-operator',auth.cookies[1],404],['anonymous',null,401]]){const r=await bfetch(app,label+'-media-'+role,media,{cookie,range:'bytes=0-31'});check(r.status===status&&(status!==206||r.bytes===32),'R184-B '+label+' media '+role+' expected '+status+' actual '+r.status);}
}
async function runBlockers(stun){
 const query=new URLSearchParams({channelIds:'9101,9201',startTimeMs:String(Date.now()-3600000),endTimeMs:String(Date.now()+3600000),includeUnplaced:'true',limit:'200'}),route='/ops/api/recordings/search?'+query;
 const first=await launch(stun);for(const id of ['9101','9201'])await request(first,'POST','/ops/api/sources',source(id));
 const began=performance.now(),ob=new CurrentObservationBudget();progress=new CurrentLongrunProgress(began,['9101','9201'],ob);observer=new CurrentRecordingObserver(path.join(root,'recordings'),native,ob);
 await until(async()=>{await drain(performance.now());return Object.values(progress.channels).every(c=>c.finalized>=2);});
 await request(first,'GET','/ops/api/recordings/status',undefined,true);await bmetrics(first,'first-ready');
 const prime=await bpage(first,'initial-strict',query);await bvisual(first,'visual-before-restart');
 const beforeCounts=Object.fromEntries(Object.entries(progress.channels).map(([id,c])=>[id,c.finalized]));
 await until(async()=>{await drain(performance.now());return Object.entries(progress.channels).every(([id,c])=>c.finalized>=beforeCounts[id]+2);});
 const pair=await Promise.all([bpage(first,'multi-pair-0',query),bpage(first,'multi-pair-1',query)]);
 check(pair.every(p=>new Set(p.items.map(x=>x.segmentId)).size>new Set(prime.items.map(x=>x.segmentId)).size),'R184-B multi finalize both requests');
 await bdisable(first);const stable=await bpage(first,'before-restart-stable',query);bexact(stable,'before-restart');const media=stable.items.find(x=>x.playable).playbackUrl;
 await bauth(first,'before-restart',route,media);const staleCookies=[...auth.cookies];await bmetrics(first,'before-restart-stop');await stop(first);
 const second=await launch(stun,false);
 // launch는 이전 harness와 동일하게 의도적으로 admin만 다시 인증한다.
 const oldOwner=await bfetch(second,'after-restart-stale-owner',route,{cookie:staleCookies[0]});
 const oldOperator=await bfetch(second,'after-restart-stale-operator',route,{cookie:staleCookies[1]});
 check(oldOwner.status===401&&oldOperator.status===401,'R184-B restarted process rejects old sessions401');
 await blogin(second,1);await blogin(second,2);await bauth(second,'after-restart-fresh',route,media);
 blockerResults.auth={classification:'AUTH_FIXTURE_OR_RESTART_STATE_MISMATCH',secondary:'AUTH_TEST_HARNESS_DEFECT missing status before assertion',staleOwnerStatus:oldOwner.status,staleOperatorStatus:oldOperator.status,freshOperatorStatus:403};
 const recovered=await bpage(second,'restart-strict',query);bexact(recovered,'after-restart');check(new Set(stable.items.map(x=>x.segmentId)).size===new Set(recovered.items.map(x=>x.segmentId)).size,'R184-B stable recovered membership');
 // 실제 과거 snapshot을 유지하고 retention 뒤 현재 항목별 media를 검증한다.
 const one=new URLSearchParams(query);one.set('limit','50');const oldPage=await bfetch(second,'old-snapshot-prime','/ops/api/recordings/search?'+one);check(oldPage.status===200&&oldPage.json.nextCursor,'R184-B old snapshot cursor exists');
 const visualBefore=await bvisual(second,'visual-before-retention','9101');const visualCandidates=new Set(visualBefore.items.map(x=>x.playbackUrl.split('/').at(-1)));
 const candidates=[...progress.records.values()].filter(x=>x.channel==='9101'&&x.state==='finalized'&&visualCandidates.has(x.id));check(candidates.length>=2,'R184-B actual Visual deletion candidates');
 const survivor=recovered.items.find(x=>x.channelId==='9201'&&x.playable);check(survivor,'R184-B survivor channelB exists');
 const registry=await request(second,'GET','/ops/api/sources'),body=source('9101');body.recording=nextRecordingSettings(registry,'9101',true,fixtureProfile.name);body.recording.continuousMaxBytes=64*1024*1024+65536;
 const policy=await request(second,'PUT','/ops/api/sources/9101',body);check(policy.source.recording.continuousMaxBytes===body.recording.continuousMaxBytes,'R184-B bounded capacity retention setting');
 let victim;await until(async()=>{await drain(performance.now());victim=candidates.find(x=>progress.records.get(x.id)?.state==='deleted');return victim;},10000);
 // 원래 profile을 복구하고 중지한 뒤 정확한 구성원을 비교하며 Catalog·파일을 편집하지 않는다.
 await bdisable(second);const deleted=await bfetch(second,'retention-deleted-media','/ops/api/recordings/media/'+victim.id,{range:'bytes=0-31'});check(deleted.status===404,'R184-B durable deleted media404');
 const live=await bfetch(second,'retention-surviving-media',survivor.playbackUrl,{range:'bytes=0-31'});check(live.status===206&&live.bytes===32,'R184-B surviving media206');
 const after=await bpage(second,'after-delete-strict',query);bexact(after,'after-delete');check(!after.items.some(x=>x.segmentId===victim.id),'R184-B latest excludes deleted');
 const old=await bpage(second,'old-snapshot-after-delete',one,{first:oldPage.json});const oldVictim=old.items.filter(x=>x.segmentId===victim.id);check(old.snapshotId===oldPage.json.snapshotId&&oldVictim.length,'R184-B historical snapshot retained membership');
 const seek=new URLSearchParams(one);seek.set('snapshotId',oldPage.json.snapshotId);seek.set('hitId',oldVictim[0].id);const oldSeek=await bfetch(second,'old-snapshot-deleted-seek','/ops/api/recordings/search/seek?'+seek);check(oldSeek.status===200&&!oldSeek.json.playable&&!oldSeek.json.playbackUrl,'R184-B historical membership never grants deleted playback');
 check(old.items.slice(oldPage.json.items.length).filter(x=>x.segmentId===victim.id).every(x=>!x.playable&&!x.playbackUrl),'R184-B resumed historical page current media check');
 const visualAfter=await bvisual(second,'visual-after-delete','9101,9201');check(!visualAfter.items.some(x=>x.playbackUrl.split('/').at(-1)===victim.id),'R184-B Visual excludes formerly returned deleted media');
 const known=Object.fromEntries(Object.entries(progress.channels).map(([id,c])=>[id,c.finalized]));await settings(second,true);progress.setActive(performance.now(),true);
 await until(async()=>{await drain(performance.now());return Object.entries(progress.channels).every(([id,c])=>c.finalized>=known[id]+1);});
 await bdisable(second);const resumed=await bpage(second,'new-finalize-after-strict',query);bexact(resumed,'new-finalize-after-strict');
 blockerResults.retention={status:'VERIFIED',explicitDeleteApi:'NOT_APPLICABLE no public Segment DELETE route',victim:victim.id,victimJournalState:progress.records.get(victim.id).state,deletedMediaStatus:deleted.status,survivorMediaStatus:live.status,visualTargetPreviouslyReturned:true,oldSnapshotDeniedPlayback:true,channels:progress.status(performance.now()).channels};
 await bmetrics(second,'before-final-stop');await stop(second);check(closedJournalComplete(await drain(performance.now())),'R184-B durable journal complete after stop');
 const third=await launch(stun,false);const again=await bfetch(third,'restart-after-delete-media','/ops/api/recordings/media/'+victim.id,{range:'bytes=0-31'});check(again.status===404,'R184-B deletion survives restart');const last=await bpage(third,'restart-after-delete-strict',query);bexact(last,'restart-after-delete');await bvisual(third,'visual-final-restart');await bmetrics(third,'final-restart');await stop(third);
 console.log('[blocker-complete] '+JSON.stringify(blockerResults));
}

async function launch(stun,requiresFrameTrace=true){const http=await reservePort(),rtsp=await reservePort();ports.push(http,rtsp);
  const childEnv=environment(http,rtsp,stun);assertMixedFrameTraceMode(childEnv,frameTraceMode);
  if(smokeBuild&&processes.length>=3)throw Error('smoke-spawn-limit');
  const child=spawn(path.join(repo,'server.sh'),['foreground'],{cwd:repo,env:childEnv,stdio:['ignore','pipe','pipe']});
  const spawnObservedAt=short?new Date().toISOString():null;
  console.log('[decoder-trace-settings] '+JSON.stringify({pid:child.pid,generatedMode:childEnv.MEDIA_SERVER_VERIFY_FRAME_TRACE,expectedMode:frameTraceMode,observationMs:blockerMode?null:duration}));
  const log=path.join(root,`server-${processes.length+1}.private.log`);
  const app={child,http,rtsp,base:`http://127.0.0.1:${http}`,bytes:0,log,logFd:null,requiresFrameTrace,completionTrace:completionCollection(),memoryTrace:memoryAttributionCollector(child.pid,{strict:stateDiagnose}),resourceTrace:resourceTraceCollector(child.pid)};processes.push(app);
  app.cleanup=createProcessCleanup({child,ports:[{kind:'http',port:http},{kind:'rtsp',port:rtsp}],stopServer:(child)=>diagnosedStop(child),assertPortClosed});
  child.on('error',()=>{app.error=true;});child.on('close',()=>{app.closed=true;});
  app.logFd=fs.openSync(log,'wx',0o600);
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{captureBoundedProcessLog(app,chunk,bytes=>fs.writeSync(app.logFd,bytes),()=>child.kill('SIGTERM'));app.completionTrace.append(chunk,stream===child.stdout?'stdout':'stderr');if(stream===child.stderr){collectResourceTrace(app.resourceTrace,chunk);if(memoryObserve)collectMemoryAttribution(app.memoryTrace,chunk);}if(app.completionTrace.error||app.resourceTrace.error||(memoryObserve&&app.memoryTrace.error))child.kill('SIGTERM');});
  if(short){app.identity=newLaunchIdentity({launchId:crypto.randomUUID(),launchIndex:processes.length,phase:['initial','disabled-restart','reactivated-restart'][processes.length-1],pid:child.pid,spawnObservedAt,logFile:path.basename(log)});app.identityStatusSamples=0;app.identitySampleIndexes=[];}
  try{await until(async()=>{if(app.closed||app.error)throw Error('server-start-failed');try{return !!await request(app,'GET','/health');}catch{return false;}});}
  catch(error){if(short){try{failLaunchIdentity(app.identity,app.closed||app.error?'identity-process-exited':'identity-health-failed',artifacts.write);}catch{console.log('[fail] identity-artifact-write-failed');}}throw error;}
  if(short)await captureLaunchIdentity(app.identity,{collect:pid=>collectProcess(collector,pid),
    isRunning:()=>!app.closed&&!app.error&&child.exitCode===null&&child.signalCode===null,write:artifacts.write});
  if(smokeBuild){const observed=spawnSync('/usr/sbin/lsof',['-a','-p',String(child.pid),'-d','txt','-Fn'],{encoding:'utf8',timeout:3000});
    const executable=observed.stdout.split('\n').filter(v=>v.startsWith('n')).map(v=>v.slice(1));
    check(observed.status===0&&executable.includes(smokeBuild.product),'external Smoke actual executable');
    console.log('[smoke-product-identity] '+JSON.stringify({pid:child.pid,path:smokeBuild.product,sha256:crypto.createHash('sha256').update(fs.readFileSync(smokeBuild.product)).digest('hex')}));}
  if(!auth)auth=await bootstrapRecordingUiAuth(app.base,passwords, path.join(root,'state/users.json'));
  else{const response=await fetch(app.base+'/login',{method:'POST',body:new URLSearchParams({username:'admin',password:passwords[0]}),redirect:'manual',signal:AbortSignal.timeout(5000)});check(response.status===302,'A restart authenticated login');auth.cookies[0]=response.headers.getSetCookie().map(v=>v.split(';',1)[0]).join('; ');await response.arrayBuffer();}
  app.cookie=auth.cookies[0];assertLocalIceConfig(await request(app,'GET','/webrtc/config'),stun);check(true,'LP26-O05 isolated server healthy');return app;
}
async function diagnosedStop(child){
 if(!stateDiagnose&&!blockerMode)return stopServer(child);
 const timers=[],samples=[];const mark=v=>console.log('[shutdown-supervisor] '+JSON.stringify({pid:child.pid,ns:String(process.hrtime.bigint()),...v}));
 try{return await stopServer(child,{onSignal:(signal,edge,sent)=>{mark({signal,edge,sent:sent??null});if(signal==='SIGTERM'&&edge==='after'&&sent){for(const ms of [1000,3000,4800])timers.push(setTimeout(()=>{const exited=child.exitCode!==null||child.signalCode!==null;mark({targetMs:ms,exited,exitCode:child.exitCode,signalCode:child.signalCode});if(ms===3000&&!exited&&process.platform==='darwin'){const file=path.join(root,`shutdown-stack-${child.pid}.txt`);const p=spawn('/usr/bin/sample',[String(child.pid),'1','1','-file',file],{stdio:'ignore'});samples.push(new Promise(resolve=>p.on('close',code=>{mark({stackExit:code,collectorPid:p.pid,intrusive:true,bytes:fs.existsSync(file)?fs.statSync(file).size:null});resolve();})));}},ms));}}});}
 finally{for(const timer of timers)clearTimeout(timer);mark({edge:'exit-observed',exitCode:child.exitCode,signalCode:child.signalCode});await Promise.all(samples);}
}
async function stop(app){if(!app.stopPromise){app.stopStarted=performance.now();console.log('[blocker-stop-request] '+JSON.stringify({pid:app.child.pid,atNs:Number(process.hrtime.bigint()),graceMs:5000}));}if(!app.stopPromise)app.stopPromise=app.cleanup().then(r=>{console.log('[blocker-stop-result] '+JSON.stringify({pid:app.child.pid,elapsedMs:performance.now()-app.stopStarted,exitCode:r.exitCode,normalShutdownPass:r.normalShutdownPass}));app.result=r;console.log('[process-cleanup] '+JSON.stringify(r));if(!r.normalShutdownPass)throw Error('server-stop-failed');return r;});return app.stopPromise;}
function source(id){return {sourceId:id,displayName:`S11 recording ${id}`,kind:'file',file:`retention-${id}.mp4`,enabled:true,
  recording:mixedRecordingSettings(fixtureProfile.name,1,true)};}
async function settings(app,enabled){const registry=await request(app,'GET','/ops/api/sources');for(const id of ['9101','9201']){const body=source(id);body.recording=nextRecordingSettings(registry,id,enabled,fixtureProfile.name);
  const r=await request(app,'PUT','/ops/api/sources/'+id,body);check(r.source?.recording?.enabled===enabled&&r.source.recording.revision===body.recording.revision,'LP26-O05 setting '+id+' '+enabled);}
  assertMixedRecordingRegistry(await request(app,'GET','/ops/api/sources'),fixtureProfile.name,enabled);}
async function drain(now){
  try{let result;for(let i=0;i<128;i++){
    const drainStartedAt=stateDiagnose?performance.now():null;
    result=await observer.pollAsync();
    const receipt=stateDiagnose?{mutationCount:result.mutationCount,generation:observer.generation??null,rotations:result.rotations,
      busy:result.busy===true,backlog:result.backlog,partialBytes:result.partialBytes,drainStartedAt,drainCompletedAt:performance.now()}:undefined;
    for(const row of result.rows)if(row.segment?.continuous&&['9101','9201'].includes(row.segment.channel)&&BigInt(row.segment.sizeBytes)>BigInt(fixtureProfile.segmentBytes))throw Error('mixed-fixture-segment-bound');
    for(const d of progress.consume(result.rows,now,receipt)){const file=path.resolve(root,'recordings',d.mediaRelpath);check(file.startsWith(path.join(root,'recordings')+path.sep)&&mediaAbsent(()=>fs.lstatSync(file)),'LP26-O03 deleted media absent');}
    if(!result.backlog)return result;
  }throw Error('observer-backlog-cap');
  }catch(error){if(stateDiagnose)progress.invalidateActiveHistory();throw error;}
}
async function sample(app){const sampleStartNs=Number(process.hrtime.bigint());const begin=performance.now();let metricsMs=null,drainMs=null,storageMs=null;
  try{const collected=await collectProcess(collector,app.child.pid,{anonymousDetail:stateDiagnose});if(anonymousForensic)anonymousForensic.append(collected,samples.length+1);const {anonymousDetail:detailNotLogged,...m}=collected;const processCapturedNs=Number(process.hrtime.bigint());metricsMs=performance.now()-begin;if(short)assertLaunchMetrics(app.identity,m);if(m.valid!==true||m.error!==null)throw Error('process-metrics-invalid');check(m.rssBytes<=4*1024**3,'V440 peak RSS budget');const phaseAt=performance.now();
  if(samples.length>=10000)throw Error('sample-cap');const cpu=spawnSync('ps',['-axo','pid=,ppid=,pcpu='],{encoding:'utf8',timeout:3000,maxBuffer:1024*1024});if(cpu.status!==0)throw Error('cpu-observation');const rows=cpu.stdout.trim().split('\n').map(x=>x.trim().split(/\s+/).map(Number)),own=rows.find(x=>x[0]===app.child.pid);if(!own||!Number.isFinite(own[2]))throw Error('cpu-observation');const children=new Set();let more=true;while(more){more=false;for(const row of rows)if((row[1]===app.child.pid||children.has(row[1]))&&!children.has(row[0])){children.add(row[0]);more=true;}}const previous=samples.at(-1),point={...m,cpuPercent:own[2],childPids:[...children],footprintBytes:m.footprintBytes,productOwner:{...currentResourceTrace(app.resourceTrace),receivedAt:app.resourceTrace.receivedAt},measurementStartedAt:begin,measurementCompletedAt:begin+metricsMs,phaseAt,mutationCount:observer.prefix.length};
  assertSampleStep(previous,point,observationStart,app.child.pid);

  const drainStart=performance.now();let r;try{r=await drain(phaseAt);point.mutationCount=r.mutationCount;}finally{drainMs=performance.now()-drainStart;}
  const storageStart=performance.now();try{const storage=rootDiagnostic('sample',await storageNow(null,{asyncRetry:true,purpose:'sample'}));
    if(memoryObserve)console.log('[memory-attribution-cycle] '+JSON.stringify({...(stateDiagnose?{sampleIndex:samples.length+1}:{}),sampleStartNs,owner:memoryAttributionSnapshot(app.memoryTrace),processCapturedNs,sampleEndNs:Number(process.hrtime.bigint()),metrics:m,workspace:{variableBytes:storage.variableBytes,totalBytes:storage.totalBytes},mutationCount:r.mutationCount,typeCounts:r.typeCounts}));
    admitWorkspaceSnapshot({storage,baseline:workspace??{fixedBytes:0,capBytes:448*1024*1024},metrics:point,
      expectedPid:app.child.pid,expectedStart:short?app.identity.startIdentity:previous?.pid===app.child.pid?previous.startIdentity:null,
      context:{kind:'sample',sampleIndex:samples.length+1,runStartedAt:start,drainStartedAt:drainStart,drainCompletedAt:storageStart,productOwner:point.productOwner}},workspaceFailure);
  }finally{storageMs=performance.now()-storageStart;}
  samples.push(point);if(short)app.identitySampleIndexes.push(samples.length-1);
  console.log('[current-observation] '+JSON.stringify({pid:m.pid,startIdentity:m.startIdentity,sampledAt:m.sampledAt,phaseAt,rssBytes:m.rssBytes,threadCount:m.threadCount,fdCount:m.fdCount,cpuPercent:point.cpuPercent,childPids:point.childPids,footprintBytes:m.footprintBytes,footprintState:m.footprintBytes===null?"not-measured":"proc-pid-rusage",anonymousFileBytes:m.anonymousFileBytes,anonymousAllocatedBytes:m.anonymousAllocatedBytes,anonymousFiles:m.anonymousFiles,fdObservation:m.fdObservation,productOwner:point.productOwner,
    mutationCount:r.mutationCount,typeCounts:r.typeCounts,identityBytes:r.identityBytes,combinedLogicalIds:observer.budget.ids,combinedLogicalBytes:observer.budget.bytes,
    rotations:r.rotations,partialBytes:r.partialBytes,progress:progress.status(phaseAt),resourceTrendPass:false,
    ...(stateDiagnose?{activeHistory:{...progress.activeHistorySnapshot(),sampleIndex:samples.length,sampleStartNs,processCapturedNs,
      metricsStartedAt:begin,metricsCompletedAt:begin+metricsMs,drainStartedAt:drainStart,drainCompletedAt:storageStart,productOwnerSeq:point.productOwner.seq}}:{})}));cadence();return r;
  }catch(error){if(/collector|process-metrics|anonymous|sample-identity/.test(error.message)||(short&&/^identity-/.test(error.message))){if(short)recordLaunchMetricsFailure(app.identity,error);workspaceFailure.capture(error,{kind:'sample-collection',pid:app.child.pid,sampleIndex:samples.length,measurementStartedAt:begin,failedAt:performance.now()});}throw error;}finally{console.log('[sample-timing] '+JSON.stringify({sampleIndex:samples.length,metricsMs,drainMs,storageMs,totalMs:performance.now()-begin}));}
}
function fileHash(file){const h=crypto.createHash('sha256'),fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const chunk=Buffer.alloc(65536);let n;while((n=fs.readSync(fd,chunk,0,chunk.length,null)))h.update(chunk.subarray(0,n));return h.digest('hex');}finally{fs.closeSync(fd);}}
function snapshotEnvironment(){const env={...sdkChildEnvironment(),PATH:process.env.PATH,MEDIA_SERVER_ARCHIVE_PHASE_TRACE:'1'},allowed=['GST_REGISTRY','GST_REGISTRY_1_0','GST_PLUGIN_PATH','GST_PLUGIN_PATH_1_0','GST_PLUGIN_SYSTEM_PATH','GST_PLUGIN_SYSTEM_PATH_1_0','GST_PLUGIN_SCANNER','GST_PLUGIN_SCANNER_1_0','DYLD_LIBRARY_PATH','DYLD_FALLBACK_LIBRARY_PATH','MEDIA_SERVER_GST_CACHE_DIR','MEDIA_SERVER_GST_PLUGIN_PROFILE'];if (env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX) return env;for(const key of allowed)if(typeof process.env[key]==='string')env[key]=process.env[key];return env;}
function verifyStatusUsage(status){
  const mediaRoot=path.join(root,'recordings'),expected=new Map(['9101','9201'].map(id=>[id,{alive:0n,history:0n,deleted:0}]));
  for(const record of progress.records.values()){
    const usage=expected.get(record.channel);if(!usage)continue;
    const bytes=BigInt(record.sizeBytes);usage.history+=bytes;
    const file=path.resolve(mediaRoot,record.mediaRelpath);
    if(!file.startsWith(mediaRoot+path.sep))throw Error('status-media-containment');
    if(record.state==='deleted'){
      usage.deleted++;if(fs.existsSync(file))throw Error('status-deleted-media-present');continue;
    }
    if(record.state!=='finalized')throw Error('status-unsettled-segment');
    const stat=fs.lstatSync(file,{bigint:true});
    if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1n||stat.size!==bytes)throw Error('status-physical-size-mismatch');
    usage.alive+=bytes;
  }
  for(const [id,usage] of expected){
    const rows=status.channels?.filter(channel=>channel.channelId===id),row=rows?.[0];
    console.log('[status-usage] '+JSON.stringify({channelId:id,aliveBytes:String(usage.alive),historicalBytes:String(usage.history),deleted:usage.deleted,
      apiContinuousBytes:row?.continuousBytes??null,apiEventBytes:row?.eventBytes??null,physicalFilesChecked:true}));
    check(rows?.length===1&&Number.isSafeInteger(row.continuousBytes)&&row.continuousBytes===Number(usage.alive)&&
      row.eventBytes===0&&(!preparationContract.requiresDeletion||(usage.deleted>0&&usage.history>usage.alive)),'LP26-O11 independent status usage '+id);
  }
}
async function snapshot(){
  if(processes.some(p=>!p.result?.archiveSafe))throw Error('snapshot-live-owner');
  const original=path.join(root,'recordings'),sourceTree=snapshotTree(original);
  if(sourceTree.bytes>=448*1024*1024)throw Error('snapshot-byte-cap');
  const copyParent=fs.realpathSync(process.env.MEDIA_SERVER_TEST_ARTIFACT_ROOT),copyRoot=fs.realpathSync(fs.mkdtempSync(path.join(copyParent,'media-server-current-observer-copy-')));fs.chmodSync(copyRoot,0o700);
  const copyIdentity=diagnosticRootIdentity(copyRoot,copyParent,'current-observer-snapshot'),copy=path.join(copyRoot,'recordings');
  let copied=false,primary=null,result,copyTree=null,receiptPreserved=false,originalUnchanged=false,manifestUnchanged=false,groupClosed=false,childSuccess=false;
  try{
    const admitted=storageNow();admitWorkspaceSnapshot({storage:{...admitted,copyBytes:sourceTree.bytes},baseline:workspace,context:{kind:'copy-create'}},workspaceFailure);
    copyTree=copyVerified(original,copy,sourceTree,n=>admitWorkspaceSnapshot({storage:{...admitted,copyBytes:n},baseline:workspace,context:{kind:'copy-write'}},workspaceFailure));copied=true;if(copyTree.bytes>=448*1024*1024)throw Error('snapshot-byte-cap');
    const manifestEntries=[
      {name:'catalog-source',file:path.join(repo,'src/recording/recording_catalog.cpp')},{name:'catalog-instrumented',file:path.join(root,'catalog-instrumented.cpp')},
      {name:'runtime-archive',file:executionArchive},{name:'native-source',file:path.join(repo,'scripts/internal/recording_current_observer_native.cpp')},
      {name:'trace-header',file:path.join(repo,'scripts/internal/recording_archive_phase_trace.h')},{name:'generation-observation',file:path.join(repo,'scripts/internal/recording_generation_observation.h')},{name:'native-binary',file:native}],manifest=sourceManifest(manifestEntries);
    const childStart=performance.now(),copyStat=fs.lstatSync(copyRoot);
    let recoverySamples=0,recoveryAnonymousPeak=0,recoveryIdentity=null;
    const r=await runCurrentRecovery({command:native,args:['--snapshot',copy],env:{...snapshotEnvironment(),TMPDIR:copyRoot,HOME:copyRoot,MEDIA_SERVER_VERIFY_RECORDING_RESOURCE_TRACE:'1'},
      onGroup:event=>{const file=process.env.MEDIA_SERVER_OWNED_RECOVERY_GROUPS;if(!file)throw Error('recovery-owner-registry');fs.appendFileSync(file,JSON.stringify(event)+'\n');},
      observe:({pid,running})=>{try{
        const storage=storageNow({root:copyRoot,identity:{dev:copyStat.dev,ino:copyStat.ino}});
        if(!running)return {...storage,anonymousState:'process-not-running'};
        const metricsStartedAt=performance.now(),observed=spawnSync(collector,[String(pid)],{encoding:'utf8',timeout:3000,maxBuffer:16384,env:{PATH:process.env.PATH}});
        if(observed.error||observed.signal)throw Error('recovery-resource-collector');
        const m={...JSON.parse(observed.stdout),measurementStartedAt:metricsStartedAt,measurementCompletedAt:performance.now()};
        if(!m.valid&&m.error==='process-exited-or-absent')return {...storage,anonymousState:'process-exited-between-samples'};
        if(observed.status!==0||!m.valid||m.pid!==pid||![m.anonymousFileBytes,m.anonymousAllocatedBytes].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('recovery-resource-incomplete');
        if(recoveryIdentity&&recoveryIdentity!==m.startIdentity)throw Error('recovery-resource-identity');recoveryIdentity=m.startIdentity;
        const anonymous=Math.max(m.anonymousFileBytes,m.anonymousAllocatedBytes);recoveryAnonymousPeak=Math.max(recoveryAnonymousPeak,anonymous);recoverySamples++;
        return {...storage,...admitWorkspaceSnapshot({storage,baseline:workspace,metrics:m,expectedPid:pid,expectedStart:recoveryIdentity,anonymousInCopy:true,context:{kind:'recovery-sample',sampleIndex:recoverySamples}},workspaceFailure),anonymousState:'sampled',nativeResource:m};
      }catch(error){workspaceFailure.capture(error,{kind:'recovery-resource',pid,running,failedAt:performance.now()});throw error;}}});
    const recoveryOwner=resourceTraceCollector(r.pid);collectResourceTrace(recoveryOwner,Buffer.from(r.stderr));
    let resourceResult=null;try{resourceResult=finishResourceTrace(recoveryOwner);}catch(e){r.monitor.failure??=e.message;}
    if(recoverySamples===0)r.monitor.failure??='recovery-resource-unobserved';
    console.log('[recovery-resource] '+JSON.stringify({owner:resourceResult,samples:recoverySamples,anonymousPeak:recoveryAnonymousPeak,scope:'sampled native PID anonymous inodes plus copy; not instantaneous peak'}));
    for(const [stream,text] of [['stdout',r.stdout],['stderr',r.stderr]])fs.writeFileSync(path.join(process.env.MEDIA_SERVER_RECORDING_RECEIPT_DIR,`recovery-${r.pid}.${stream}`),text,{flag:'wx',mode:0o600});
    console.log('[workspace-copy-monitor] '+JSON.stringify(r.monitor));
    const child=summarizeSpawnDiagnostic(r,{elapsedMs:performance.now()-childStart}),trace=validatedPhaseReceipt(r.stderr);console.log('[snapshot-process] '+JSON.stringify(child));
    groupClosed=r.groupClosed;childSuccess=groupClosed&&!r.error&&!r.signal&&r.status===0&&!r.monitor.failure;
    try{const after=snapshotTree(original);originalUnchanged=after.sha256===sourceTree.sha256&&after.bytes===sourceTree.bytes&&after.count===sourceTree.count;}catch{}
    try{manifestUnchanged=JSON.stringify(sourceManifest(manifestEntries))===JSON.stringify(manifest);}catch{}
    const receiptPath=path.join(process.env.MEDIA_SERVER_RECORDING_RECEIPT_DIR??'',`o28-current-snapshot-${crypto.randomUUID()}.json`);
    const receipt=preserveDiagnosticReceipt({evidencePath:receiptPath,receipt:{schema:'media-server.recording-diagnostic-receipt.v1',profile:'current-observer-snapshot',child,trace,
      command:{name:'recording-current-observer-native',args:['--snapshot','owned-copy'],timeoutMs:15000,maxBuffer:16384},sourceTree:receiptTree(sourceTree),
      copyTree:receiptTree(copyTree),originalUnchanged,manifestUnchanged,groupClosed,limits:{treeBytes:448*1024*1024,treeEntries:4096},manifest,rawPathsPublished:false}});
    receiptPreserved=receipt.preserved;console.log('[snapshot-receipt] '+JSON.stringify({...receipt,rawPathsPublished:false}));
    check(childSuccess,'LP26-O05 stopped copy native catalog recovery');
    result=JSON.parse(r.stdout);check(result.catalogRecovered===true&&result.available>0&&Number.isSafeInteger(result.deleted)&&result.deleted>=0&&(!preparationContract.requiresDeletion||result.deleted>0),'LP26-O05 native surviving and deleted states');
    // 이름 하나가 아닌 원본 전체 파일의 경로·크기·해시를 대조한다(B/legacy 모두).
    check(originalUnchanged,'LP26-O05 original journal bytes unchanged');
  }catch(error){primary=error;
  }finally{let bytes=null,reason=null,absent=false;try{bytes=size(copyRoot);}catch{reason='size-unavailable';}
    if(!primary&&childSuccess&&receiptPreserved&&originalUnchanged&&manifestUnchanged&&groupClosed)try{removeDiagnosticRoot(copyRoot,copyIdentity,true);absent=!fs.existsSync(copyRoot);}catch{reason='remove-failed';}
    else reason='preserved-for-diagnostic';
    console.log('[copy-cleanup] '+JSON.stringify({root:copyRoot,bytes,copied,absent,reason,receiptPreserved,originalUnchanged,manifestUnchanged,groupClosed}));
    if(!absent){fs.writeFileSync(path.join(root,'cleanup-blocked'),'recovery copy or evidence cleanup unresolved\n',{mode:0o600});if(!primary)primary=Error('snapshot-preserved');}
    if(absent&&reason===null)check(true,'LP26-O05 recovery copy cleanup');else if(primary){failed++;console.log('[fail] LP26-O05 recovery copy cleanup');}else check(false,'LP26-O05 recovery copy cleanup');}
  if(primary)throw primary;return result;
}
try{
  if(stateExecution)check((fs.statSync(stateExecution.product).mode&0o111)!==0,'qualified State executable');
  else check(fs.statSync(smokeBuild?.product??path.join(repo,'build-gst-onnx/media_server')).isFile()&&(fs.statSync(smokeBuild?.product??path.join(repo,'build-gst-onnx/media_server')).mode&0o111)!==0,'LP26-O05 fixed current executable');
  for(const d of ['input','state','events/clips','events/snapshots','recordings','tmp'])fs.mkdirSync(path.join(root,d),{recursive:true,mode:0o700});
  const seedOptions={fixture:process.env.MEDIA_SERVER_VA_REVIEW_FIXTURE_BIN,repo,artifacts,stateExecution:smokeBuild??stateExecution};
  runReviewSeed({...seedOptions,root,mode:'--seed'});
  runReviewSeed({...seedOptions,root:path.join(root,'recordings'),mode:'--confirmed-seed'});
  seedInfo=JSON.parse(fs.readFileSync(path.join(root,'recordings/confirmed-seed.json')));
  const seededMedia=[];function collectSeeded(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())collectSeeded(file);else if(entry.isFile()&&entry.name.endsWith('.mp4'))seededMedia.push(file);}}collectSeeded(path.join(root,'recordings'));check(seededMedia.length===1,'A one original seeded media');fs.copyFileSync(seededMedia[0],path.join(root,'input/a-seed.mp4'),fs.constants.COPYFILE_EXCL);
  const generationStart=performance.now();let generationElapsedMs=null;
  const generate=(command,argv,options)=>{
    if(!short)return spawnSync(command,argv,options);
    const capture=captureRetentionFixture({command,argv,options,root,repo,output:path.join(root,'input/retention.mp4'),artifacts,
      admit:additionalBytes=>admitWorkspaceSnapshot({storage:storageNow(),baseline:workspace??{fixedBytes:0,capBytes:448*1024*1024},
        additionalBytes,context:{kind:'fixture-evidence-write'}},workspaceFailure)});
    fixtureGenerationEvidence={...capture.evidence,ok:capture.ok};generationElapsedMs=capture.elapsedMs;
    return capture.result??{status:null,signal:null,stdout:null,stderr:null};
  };
  let generated;
  if(stateExecution||qualification){
    const bytes=fs.readFileSync(stateExecution?.input??qualification.input.path);validateQualifiedStateInput(bytes);
    fs.writeFileSync(path.join(root,'input/retention.mp4'),bytes,{flag:'wx',mode:0o600});
    validateQualifiedStateInput(fs.readFileSync(path.join(root,'input/retention.mp4')));
    generated={status:0,error:null,signal:null};
    if(qualification)fixtureGenerationEvidence={ok:true,kind:'qualified-input-reuse-v2',input:qualification.input,regenerated:false};
  }else generated=generate('gst-launch-1.0',['-q','-e','videotestsrc','num-buffers=120','pattern=ball','!','video/x-raw,format=I420,width=160,height=90,framerate=30/1','!','x264enc','tune=zerolatency','speed-preset=ultrafast','pass=quant','quantizer=0','key-int-max=30','!','h264parse','!','mp4mux','!','filesink',`location=${path.join(root,'input/retention.mp4')}`],{encoding:'utf8',timeout:30000,maxBuffer:65536,env:{...process.env,TMPDIR:path.join(root,'tmp')}});
  let generatedBytes=null;try{const s=fs.lstatSync(path.join(root,'input/retention.mp4'));if(s.isFile()&&s.nlink===1)generatedBytes=s.size;}catch{}
  if(stateExecution||qualification)console.log('[fixture-input-reuse] '+JSON.stringify({profile:stateExecution?.profile??'state-early-cbr224-v1',regenerated:false,outputBytes:generatedBytes}));
  else console.log('[fixture-generation] '+JSON.stringify(summarizeFixtureGeneration(generated,{elapsedMs:short?generationElapsedMs:Math.round(performance.now()-generationStart),outputBytes:generatedBytes})));
  if(short){console.log('[fixture-evidence] '+JSON.stringify(fixtureGenerationEvidence));if(!fixtureGenerationEvidence.ok)throw Error(fixtureGenerationEvidence.fixtureFailure??'fixture-evidence-failed');}
  check(generated.status===0&&!generated.error&&!generated.signal&&generatedBytes!==null&&generatedBytes>0&&generatedBytes<96*1024*1024,'LP26-O05 original bounded retention fixture');
  console.log('[fixture-input] '+JSON.stringify(stateExecution?validateQualifiedStateInput(fs.readFileSync(path.join(root,'input/retention.mp4'))):qualification?validateQualifiedStateInput(fs.readFileSync(path.join(root,'input/retention.mp4'))):assertMixedFixtureInput(fs.readFileSync(path.join(root,'input/retention.mp4')),fixtureProfile.name)));
  await budget();
  for(const id of ['9101','9201']){fs.copyFileSync(path.join(root,'input/retention.mp4'),path.join(root,'input',source(id).file),fs.constants.COPYFILE_EXCL);await budget();}
  fs.unlinkSync(path.join(root,'input/retention.mp4'));
  if(!diagnose||stateDiagnose||contentionDiagnose){workspace=freezeCurrentWorkspace(root);console.log('[workspace-fixed] '+JSON.stringify(workspace));}
  check(new Set(['9101','9201'].map(id=>fs.realpathSync(path.join(root,'input',source(id).file)))).size===2,'LP26-O05 distinct canonical sources');
  fs.writeFileSync(path.join(root,'state/sources.json'),JSON.stringify({sources:[{sourceId:'1',displayName:'Synthetic A observations',kind:'file',file:'a-seed.mp4',enabled:false,recording:{enabled:false}}]}));fs.writeFileSync(path.join(root,'state/views.json'),JSON.stringify({views:[]}));
  udp=dgram.createSocket('udp4');await new Promise((resolve,reject)=>{udp.once('error',reject);udp.bind(0,'127.0.0.1',resolve);});const stun=udp.address().port;
  if(blockerMode){await runBlockers(stun);}else{
  const first=await launch(stun),initial=await request(first,'GET','/ops/api/recordings/status');
  const initialIds=initial.channels?.map(c=>c.channelId);
  check(Array.isArray(initialIds)&&initialIds.every(id=>/^[A-Za-z0-9_-]+$/.test(id)&&!['9101','9201'].includes(id))&&
    (initialIds.length===0||disabledChannelsExact(initial,initialIds)),'LP26-O05 independent initial channels');
  const expectedIds=[...initialIds,'9101','9201'];
  for(const id of ['9101','9201'])await request(first,'POST','/ops/api/sources',source(id));
  assertMixedRecordingRegistry(await request(first,'GET','/ops/api/sources'),fixtureProfile.name,true);
  // 등록 응답은 비동기 녹화 worker의 활성 완료 응답이 아니다. 동일 총예산 안에서 기존15초 readiness를 관측한다.
  await until(async()=>{const status=await request(first,'GET','/ops/api/recordings/status');const rows=['9101','9201'].map(id=>status.channels?.find(c=>c.channelId===id));
    console.log('[channel-readiness] '+JSON.stringify(rows.map(c=>c?{channelId:c.channelId,enabled:c.enabled,active:c.active,storageBlocked:c.storageBlocked}:null)));
    if(rows.some(c=>c?.storageBlocked))throw Error('recording-readiness-blocked');return rows.every(c=>c?.enabled&&c.active);});
  aLoad=new MixedALoad({root,seedInfo,request:evidenceFetch,check,budget});
  const begin=performance.now(),observationBudget=new CurrentObservationBudget();observationStart=begin;nextEvidence=begin;progress=new CurrentLongrunProgress(begin,['9101','9201'],observationBudget,{observeActiveHistory:stateDiagnose});observer=new CurrentRecordingObserver(path.join(root,'recordings'),native,observationBudget);
  aLoad.start(begin,duration);
  while(performance.now()-begin<duration){
    await sample(first);await request(first,'GET','/ops/api/recordings/status',undefined,true);
    await evidenceLoad(first);await aLoad.tick(first);cadence();
    const sleepMs=nextSampleDelay(samples.at(-1).phaseAt,performance.now(),begin+duration);
    if(sleepMs>0)await pause(sleepMs);cadence();}
  await aLoad.finish(first);if(!short)requireMixedWindows(mixed.windows);
  check(mixed.cycles>0&&mixed.createComplete>0&&mixed.searchSuccessByClient.every(n=>n>0)&&mixed.visualResults>0&&mixed.visualCreated>0,"V440 actual mixed work occurred");const orderedLatencies=[...mixed.searchLatencyMs].sort((a,b)=>a-b);if(!memoryDiagnose)check(orderedLatencies.at(Math.ceil(orderedLatencies.length*.95)-1)<=2000&&orderedLatencies.at(-1)<=5000,"V440 successful search latency");else console.log('[memory-latency-diagnostic] '+JSON.stringify({count:orderedLatencies.length,p95:orderedLatencies.at(Math.ceil(orderedLatencies.length*.95)-1),max:orderedLatencies.at(-1),gate:false}));await sample(first);const end=performance.now();check(sampleContinuity(samples,begin,end,first.child.pid,samples[0].startIdentity),'LP26-O04 sample coverage');
  phaseResult=progress.status(end);if(!short&&!diagnose)check(phaseResult.elapsedMs>=7200000,"V440 actual120 duration");
  check(Object.values(phaseResult.channels).every(c=>c.finalized>0&&(!preparationContract.requiresDeletion||c.deleted>0)),'LP26-O05 both channels retained and progressed');
  summary=summarizeCurrentSamples(samples);observationStart=null;if(!diagnose)await aLoad.controls(first,passwords[1]);progress.setActive(performance.now(),false);
  if(memoryObserve)console.log('[memory-attribution-boundary] '+JSON.stringify({phase:'before-disable',atNs:Number(process.hrtime.bigint()),nearestOwner:memoryAttributionSnapshot(first.memoryTrace)}));
  await settings(first,false);
  if(memoryObserve)console.log('[memory-attribution-boundary] '+JSON.stringify({phase:'after-disable',atNs:Number(process.hrtime.bigint()),nearestOwner:memoryAttributionSnapshot(first.memoryTrace)}));
  await stop(first);
  const tail=await drain(performance.now());check(closedJournalComplete(tail),'LP26-O02 closed journal no partial tail');
  if(!diagnose){const before=await snapshot();
  const second=await launch(stun,false);const s=await request(second,'GET','/ops/api/recordings/status');
  assertMixedRecordingRegistry(await request(second,'GET','/ops/api/sources'),fixtureProfile.name,false);
  verifyStatusUsage(s);
  console.log('[channel-observation] '+JSON.stringify({expectedIds,channels:s.channels?.map(c=>({id:c.channelId,enabled:c.enabled,active:c.active}))}));
  check(disabledChannelsExact(s,expectedIds),'LP26-O05 disabled restart');
  await verifySavedEvidence(second,true);await aLoad.readback(second);await stop(second);const after=await snapshot();check(JSON.stringify(before)===JSON.stringify(after),'LP26-O05 restart exact catalog media state');
  const third=await launch(stun);const known=Object.fromEntries(Object.entries(progress.channels).map(([id,c])=>[id,c.finalized]));await settings(third,true);progress.setActive(performance.now(),true);
  await until(async()=>{await drain(performance.now());return Object.entries(progress.channels).every(([id,c])=>c.finalized>known[id]);},30000);check(true,'LP26-O05 reenabled recording after restart');await evidenceLoad(third);await aLoad.reactivate(third);await stop(third);
  check(closedJournalComplete(await drain(performance.now())),'LP26-O02 final restart closed journal no partial tail');await snapshot();}
  }
  }catch(error){failed++;if(error.workspaceDecision)workspaceFailure.capture(error);console.log('[workspace-first-failure] '+JSON.stringify(workspaceFailure.summary()));try{rootDiagnostic('failure-live',storageNow(),true);}catch{console.log('[root-storage] '+JSON.stringify({reason:'failure-live',final:true,measurementAvailable:false,journalMutationTypes:observer?{...observer.typeCounts}:null,journalMutationTypesCoverage:observer?'drained-prefix-only; unread-or-partial-tail-excluded':'observer-unavailable',rawPathsPublished:false}));}console.error('[fail] current observation: '+(error?.message?.match(/^[a-zA-Z0-9 .:-]+$/)?error.message:'redacted-error'));}
finally{
  observationStart=null;summary=summarizeAvailableSamples(samples);
  try{rootDiagnostic('final-live',storageNow(),true);}catch{console.log('[root-storage] '+JSON.stringify({reason:'final-live',final:true,measurementAvailable:false,journalMutationTypes:observer?{...observer.typeCounts}:null,journalMutationTypesCoverage:observer?'drained-prefix-only; unread-or-partial-tail-excluded':'observer-unavailable',rawPathsPublished:false}));}
  for(const app of processes)try{await stop(app);}catch{failed++;}
  try{rootDiagnostic('post-stop',{...measureCurrentRootStable(root,{sqlitePages:true}),...storageNow()},true);}catch{failed++;console.log('[root-storage] '+JSON.stringify({reason:'post-stop',final:true,measurementAvailable:false,journalMutationTypes:observer?{...observer.typeCounts}:null,journalMutationTypesCoverage:observer?'drained-prefix-only; unread-or-partial-tail-excluded':'observer-unavailable',rawPathsPublished:false}));}
  for(const app of processes){try{fs.closeSync(app.logFd);const text=fs.readFileSync(app.log,'utf8');const stateTrace=recordingStateSummary(text,app.requiresFrameTrace);console.log('[recording-state-summary] '+JSON.stringify(stateTrace));if(stateTrace.status==='incomplete')throw Error('recording-state-capture-incomplete');
    const categories=['file evidence unavailable','storageBlocked','shutdown','ERROR','WARNING'].map(code=>({code,count:text.split(code).length-1}));
    const blocked=fs.existsSync(path.join(root,'cleanup-blocked'));
    const logSha256=fileHash(app.log);
    console.log('[server-diagnostic] '+JSON.stringify({pid:app.child.pid,bytes:app.bytes,capturedBytes:Buffer.byteLength(text),sha256:logSha256,overflow:!!app.overflow,captureError:app.captureError??null,categories,rawBodyPublished:false,privateCaptureDisposition:blocked?'preserved-with-owned-root':'eligible-for-wrapper-cleanup'}));
    if(short)app.identityLog={file:path.basename(app.log),bytes:Buffer.byteLength(text),sha256:logSha256,complete:processLogCaptureComplete(app,Buffer.byteLength(text))};
    if(!processLogCaptureComplete(app,Buffer.byteLength(text))){failed++;console.log('[fail] process-log-collection');}
    const completion=app.completionTrace.finish();console.log('[completion-collection-summary] '+JSON.stringify(completion));
    if(short)app.identityCompletion=completion;
    if(completion.status!=='captured'){failed++;console.log('[fail] completion-evidence-collection');}
    const resource=finishResourceTrace(app.resourceTrace);console.log('[resource-trace-summary] '+JSON.stringify(resource));if(short)app.identityResource=resource;
    if(memoryObserve)console.log('[memory-attribution-summary] '+JSON.stringify(finishMemoryAttribution(app.memoryTrace)));
    const searchFailure=searchFailureSummary(text,app.requiresFrameTrace);console.log('[search-failure-summary] '+JSON.stringify(searchFailure));
    if(searchFailure.status==='incomplete'){failed++;console.log('[fail] structured-failure-collection');}
    if(diagnose&&!stateDiagnose){const holders=catalogHolderSummary(text,app.requiresFrameTrace,contentionDiagnose||memoryDiagnose?'slow-first':null);fs.writeFileSync(path.join(root,`catalog-holders-${app.child.pid}.json`),JSON.stringify(holders),{flag:'wx',mode:0o600});if(holders.status==='incomplete'){failed++;console.log('[fail] catalog-holder-collection '+holders.code);}}
    const requests=visualRequestSummary(text,app.requiresFrameTrace);console.log('[visual-request-summary] '+JSON.stringify(requests));if(requests.status==='incomplete'){failed++;console.log('[fail] visual-request-collection');}
    const frameTrace=frameTraceSummary(text,frameTraceMode,app.requiresFrameTrace);console.log('[frame-trace-summary] '+JSON.stringify(frameTrace));
    if(frameTrace.status!=='captured'&&!(frameTrace.status==='not-observed'&&!app.requiresFrameTrace)){failed++;console.log('[fail] frame-trace-incomplete');}
    if(short){const visual=visualPhaseSummary(text,app.requiresFrameTrace);console.log('[visual-phase-summary] '+JSON.stringify(visual));if(visual.status==='incomplete'){failed++;console.log('[fail] visual-phase-collection');}}
    const slow=slowTraceSummary(text,app.result?.normalShutdownPass===true);console.log('[server-slow-diagnostic] '+JSON.stringify(slow));
    if(slow.status!=='captured'){failed++;console.log('[fail] slow-diagnostic-unavailable');}
  }catch(e){failed++;console.log('[fail] server-diagnostic-capture '+e.message);}}
  try{if(observer)await observer.closeAsync();}catch{failed++;try{fs.writeFileSync(path.join(root,'cleanup-blocked'),'observer transport cleanup unresolved\n',{mode:0o600});}catch{}}if(udp)try{await new Promise(r=>udp.close(r));udpClosed=true;}catch{failed++;}else udpClosed=true;
  if(!udpClosed||processes.some(p=>!p.result?.archiveSafe)){fs.writeFileSync(path.join(root,'cleanup-blocked'),'process or port safety unresolved\n',{mode:0o600});failed++;}
  try{workspaceFailure.close();}catch{failed++;console.log('[fail] workspace-evidence-close');}
  try{if(anonymousForensic)anonymousForensicSummary=anonymousForensic.close();}catch{failed++;console.log('[fail] anonymous-forensic-close');}
  const identityCoverage=short?launchIdentityCoverage(processes.map(app=>({identity:app.identity??null,log:app.identityLog??null,
    completion:app.identityCompletion??null,resource:app.identityResource??null,sampleIndexes:app.identitySampleIndexes??[],
    statusSamples:app.identityStatusSamples??0,cleanup:app.result??null})),artifacts.outputDir):null;
  const resultFailed=failed>0||(short&&identityCoverage.status!=='PASS');
  const final={...(blockerMode?{blockerResults,verificationScope:'focused blocker resolution; not original mixed startup suite'}:{}),anonymousForensic:anonymousForensicSummary,workspaceFailure:workspaceFailure.summary(),decoderTraceMode:frameTraceMode,preparationContract,mode:blockerMode?'multifinalize-blocker-resolution':memoryDiagnose?'v450-memory-attribution-diagnostic':short?'v450-startup-preparation-v2':contentionDiagnose?'v450-contention-diagnostic':stateDiagnose?'v450-state-diagnostic':diagnose?'v450-frame-diagnostic':'v450-recording-search-evidence-A-mixed-120',passed,failed,elapsedMs:Math.round(performance.now()-start),verifiedDurationMs:phaseResult?.elapsedMs??null,
    longrunObservationCompleted:!short&&!diagnose&&failed===0&&!!phaseResult,shortPreparationPass:false,startupPreparationPass:short&&!blockerMode&&failed===0,cyclicRecoveryStatus:short?'not-run-in-this-process':null,contentionDiagnosticPass:contentionDiagnose&&failed===0&&!!phaseResult,memoryAttributionDiagnosticCompleted:memoryDiagnose&&failed===0&&!!phaseResult,frameDiagnosticPass:diagnose&&!memoryDiagnose&&!stateDiagnose&&!contentionDiagnose&&failed===0&&!!phaseResult,stateDiagnosticPass:stateDiagnose&&failed===0&&!!phaseResult,fixtureProfile,resourceTrendPass:false,reviewRequired:true,uiFulltestPass:false,
    recordingStatusFailure:statusCapture.failure(),evidenceLoad:mixed,aLoad:aLoad?.report()??null,phase:phaseResult??null,resources:summary??null,processCount:processes.length,processesClosed:processes.every(p=>p.result?.normalShutdownPass),udpClosed,
    ...(stateDiagnose?{activeHistory:progress?.activeHistorySnapshot()??null}:{}),
    ...(short?{fixtureGenerationEvidence,processIdentityEvidencePass:identityCoverage.status==='PASS',identityCoverage}:{}),
    footprintState:samples.every(s=>Number.isSafeInteger(s.footprintBytes))?'proc-pid-rusage':'partially-or-not-measured',cpu:{maxPercent:samples.length?Math.max(...samples.map(s=>s.cpuPercent)):null},tokenStart:null,tokenEnd:null,tokenConsumed:null,tokenSource:'전용 집계 없음'};try{artifacts.checkpoint({...final,status:resultFailed?'FAIL':'PASS',exit:resultFailed?1:0});}catch(error){if(short){console.log('[fail] report-artifact-write-failed');console.log(JSON.stringify(final));}throw error;}console.log(JSON.stringify(final));process.exitCode=resultFailed?1:0;
}
