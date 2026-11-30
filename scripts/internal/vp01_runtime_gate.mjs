// 파일 용도: VP01 실행의 입력·단계별 증거·종료 조건을 확인한다.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
export const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
export function requireGate(value,reason){if(!value)throw Error(reason);}
export const requiredDirectCases=['r07-progression','r07-allocator','r06-readiness','r06-source-recovery','r06-external','r05-consumer','r05-recording','application-startup','phase-order','runner-gates','admission-config','admission-legacy-disabled','admission-client','admission-analysis','admission-recorder','admission-cache','admission-callback','writer-prefix','capture-v1','file-v2','dts-v2','source-idr','media-owner-two-cycles','media-owner-concurrent','envelope-negative','analysis-live','recorder-live','webrtc-live','topology','source-input'];
export function preflight({build,direct,protection,limits,compiled}){
 requireGate(build.status==='PASS'&&direct.status==='PASS'&&direct.identity.productSourceFingerprint===build.productSourceFingerprint,'DIRECT_BUILD_GATE');
 requireGate(direct.identity.binarySha256===build.binarySha256&&direct.identity.archiveSha256===build.archiveSha256&&compiled.source===build.productSourceFingerprint&&compiled.archive===build.archiveSha256,'DIRECT_BINARY_IDENTITY');
 const names=direct.results?.map(r=>r.name)??[];requireGate(new Set(names).size===names.length&&requiredDirectCases.every(name=>direct.results.some(r=>r.name===name&&r.status==='PASS'))&&direct.nativeLifetimeQualified===true,'DIRECT_REQUIRED_COVERAGE');
 requireGate(protection.status==='PASS','ORIGINAL_PROTECTION_GATE');requireGate(compiled.status==='PASS','CONTROLLER_COMPILE_GATE');
 requireGate(limits.runtimeRuns===0&&limits.diagnosticRuns===0&&limits.diagnosticMax===0&&limits.finalRuntimeRuns===0&&limits.finalRuntimeMax===1&&limits.runtimeMax===1&&limits.runtimeSecondsMax===600&&limits.runtimeSecondsUsed===0&&limits.directBundles>=1&&limits.directBundles<=3,'EXECUTION_LIMIT');
}
export function frame75Vp01(e){const failures=[];if(e.frames!==75||e.frameRows?.length!==75||!e.progressEnd)failures.push('FRAME75_INCOMPLETE');if(e.code!==0||e.signal||e.spawnError||e.deadlineExceeded)failures.push('CLIENT_EXIT');if(e.dupFrames!==0||e.dropFrames!==0)failures.push('DUP_DROP');
 if(e.timebase!=='1/15'||e.frameRows?.some((r,i,a)=>r.stream!==0||!Number.isSafeInteger(r.pts)||r.dts!==r.pts||r.duration!==1||r.bytes<=0||!/^[0-9a-f]{64}$/.test(r.hash)||i&&r.pts!==a[i-1].pts+1))failures.push('FRAME_SEQUENCE');return {pass:!failures.length,failures};}
export function phaseGate(rows){let next=1,active=false,firstFailure=null;for(const r of rows){if(r.status==='RUNNING'){requireGate(!firstFailure&&!active&&r.phase===next,'PHASE_ORDER');active=true;}else if(r.status==='PASS'){requireGate(!firstFailure&&active&&r.phase===next,'PHASE_PASS_ORDER');active=false;++next;}else if(r.status==='FAIL'){firstFailure??=r;}}
 return {next,active,firstFailure,pass:next===14&&active&&!firstFailure};}
export function finalGate(r){return r.exitCode===0&&!r.signalCode&&!r.expired&&!r.firstFailure&&r.controllerPass&&r.sdkPass&&r.rtspPass&&r.warningCount===0&&r.cleanupPass&&r.manifestPass&&r.elapsedMs<=600000;}
export function manifest(root){let files={};function visit(dir){for(const ent of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const p=path.join(dir,ent.name);requireGate(!ent.isSymbolicLink(),'MANIFEST_SYMLINK');if(ent.isDirectory())visit(p);else if(ent.isFile()&&!['manifest.json','manifest-readback.json'].includes(path.basename(p)))files[path.relative(root,p)]={bytes:fs.statSync(p).size,sha256:sha(p)};}}visit(root);return files;}

import {E} from './rtsp_lifecycle_gate.mjs';
export function vp01LifecycleGate(events,cycle,counters,baseline,{nativeLifetimeQualified=false}={}){
 const failures=[],unknown=[];const need=(v,k)=>{if(!v)failures.push(k);};
 const byseq=new Map();for(const e of events){if(!Number.isSafeInteger(e.seq)||byseq.has(e.seq))unknown.push('SEQUENCE_COLLISION');byseq.set(e.seq,e);}
 const medias=events.filter(e=>e.event===E.media),m=medias[cycle-1];
 if(!m)return {pass:false,failures:['MEDIA_NOT_OBSERVED'],unknown,allowedFlushing:0};
 const rows=events.filter(e=>e.media===m.id),apps=rows.filter(e=>e.event===E.app),own=events.filter(e=>e.id===m.client);
 need(m.a===0&&m.client>0,'MEDIA_NOT_EXCLUSIVE');
 need(medias.length===cycle,'MEDIA_CYCLE_COUNT');
 need(nativeLifetimeQualified,'NATIVE_LIFETIME_UNQUALIFIED');
 for(const other of medias.slice(0,cycle-1))need(events.some(e=>e.event===E.destroyed&&e.id===other.id&&e.seq<m.seq),'PREVIOUS_MEDIA_LIVE');
 need(rows.some(e=>e.event===E.prepared)&&rows.some(e=>e.event===E.play&&e.a===m.client),'PLAY_NOT_OBSERVED');
 need(rows.filter(e=>[E.play,E.teardown].includes(e.event)).every(e=>e.a===m.client),'FOREIGN_CLIENT');
 const teardown=rows.find(e=>e.event===E.teardown&&e.a===m.client);
 const target=rows.find(e=>e.event===E.target&&e.a===1&&teardown&&e.seq>teardown.seq);
 need(!!teardown&&!!target,'TERMINAL_TRANSITION_MISSING');
 if(!apps.every(a=>rows.some(e=>e.id===a.id&&e.event===E.start)&&rows.some(e=>e.id===a.id&&e.event===E.stop)))unknown.push('SDK_LIFECYCLE_MISSING');
 need(rows.some(e=>e.event===E.unprepared&&target&&e.seq>target.seq),'UNPREPARED_MISSING');
 need(rows.some(e=>e.event===E.destroyed&&e.id===m.id)&&apps.length>0&&apps.every(a=>rows.some(e=>e.event===E.destroyed&&e.id===a.id)),'OBJECT_LIVE');
 need(own.some(e=>e.event===E.closed)&&own.some(e=>e.event===E.destroyed),'CLIENT_LIVE');
 let allowedFlushing=0,pushCount=0,outputCount=rows.filter(e=>e.event===E.output&&e.kind===1).length;
 const pairs=new Map();for(const e of rows)if(e.push){if(!pairs.has(e.push))pairs.set(e.push,[]);pairs.get(e.push).push(e);}
 for(const p of pairs.values()){
  const starts=p.filter(e=>e.event===E.push),returns=p.filter(e=>e.event===E.returned);pushCount++;
  if(starts.length!==1||returns.length!==1){unknown.push('PUSH_PAIR_MISSING');continue;}
  const a=starts[0],b=returns[0];
  if(a.seq>=b.seq||['id','media','client','cycle','thread','kind'].some(k=>a[k]!==b[k])){unknown.push('PUSH_IDENTITY');continue;}
  if(rows.some(e=>e.event===E.destroyed&&e.id===a.id&&e.seq<b.seq)){failures.push('PUSH_AFTER_RELEASE');continue;}
  if(b.a===0)continue;
  if(b.a!==-2){failures.push('ACTIVE_NON_FLUSHING_ERROR');continue;}
  const rejected=p.filter(e=>e.event===E.reject),j=rejected[0],setter=j&&byseq.get(j.a);
  if(rejected.length!==1||!setter){unknown.push('SDK_STATE_MISSING');continue;}
  if(j.id!==a.id||j.media!==a.media||j.cycle!==a.cycle||j.thread!==a.thread||!(a.seq<j.seq&&j.seq<b.seq)||setter.id!==a.id||setter.media!==a.media||setter.cycle!==a.cycle){unknown.push('SDK_IDENTITY_MISMATCH');continue;}
  const actualLast=rows.filter(e=>e.id===a.id&&[E.unlock,E.unlockStop,E.start,E.stop].includes(e.event)&&e.seq<j.seq).at(-1);
  if(actualLast?.seq!==setter.seq||![E.unlock,E.stop].includes(setter.event)){unknown.push('SDK_SETTER_NOT_CURRENT');continue;}
  if(!teardown||!target||!(teardown.seq<target.seq&&target.seq<setter.seq&&setter.seq<j.seq)||teardown.thread!==target.thread||target.thread!==setter.thread){failures.push('ACTIVE_FLUSHING_WITHOUT_SAME_MEDIA_TERMINATION');continue;}
  allowedFlushing++;
 }
 need(pushCount>0&&outputCount>0,'NO_VIDEO_OUTPUT');
 const d=counters??{};const delta=name=>d[name]-baseline[name];
 need(d.appsrcPushAfterStopCount===0&&d.rtspPendingQueueSizeAtDestroy===0,'QUEUE_CALLBACK_TERMINAL');
 for(const name of ['rtspMediaConfiguredCount','rtspMediaUnpreparedCount','rtspEgressSessionCreatedCount','rtspEgressSessionStoppedCount','rtspEgressSessionDestroyedCount','rtspPipelineNullTransitionCount'])need(delta(name)===cycle,'OWNER_CLOSURE:'+name);
 need(delta('sharedStreamSubscriberAddedCount')===cycle&&delta('sharedStreamSubscriberRemovedCount')===cycle,'SUBSCRIPTION_LIVE');
 const allErrors=events.filter(e=>e.event===E.returned&&e.a!==0).length;
 need(delta('rtspAppsrcFlowErrorDuringActiveCount')===allErrors,'ACTIVE_ERROR_ACCOUNTING');
 return {pass:failures.length===0&&unknown.length===0,failures:[...new Set(failures)],unknown:[...new Set(unknown)],mediaId:m.id,clientId:m.client,cycle,allowedFlushing,pushCount,outputCount,scope:'SDK causal evidence + native/source lifecycle proof + aggregate product closure'};
}

// 소유한 애플리케이션 종료 후에만 캐시 링크를 제거한다.
// 외부 플러그인 바이트와 캐시의 일반 출처 기록 파일은 보존한다.
export function closeGstCacheLinks(root,allowedRoot='/opt/homebrew') {
 const removed=[];const allowed=path.resolve(allowedRoot);
 function visit(dir){requireGate(!fs.lstatSync(dir).isSymbolicLink(),'CACHE_ROOT_SYMLINK');for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.join(dir,entry.name);if(entry.isSymbolicLink()){const target=path.resolve(path.dirname(p),fs.readlinkSync(p));const rel=path.relative(allowed,target);
   requireGate(rel!==''&&!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel)&&fs.statSync(target).isFile(),'CACHE_FOREIGN_LINK');
   const hash=sha(target);fs.unlinkSync(p);requireGate(sha(target)===hash,'CACHE_TARGET_CHANGED');removed.push({path:path.relative(root,p),target,sha256:hash});
  }else if(entry.isDirectory())visit(p);
 }}visit(root);return removed;
}
