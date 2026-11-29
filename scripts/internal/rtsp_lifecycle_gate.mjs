// 파일 용도: 세션 종료와 프레임 진행에 필요한 RTSP 수명 증거를 판정한다.
import fs from 'node:fs';import path from 'node:path';
export const E={client:1,media:2,app:3,play:4,teardown:5,target:6,prepared:7,unprepared:8,destroyed:9,push:10,returned:11,unlock:12,unlockStop:13,start:14,stop:15,reject:16,output:17,closed:18,unprepareEnter:19,unprepareReturn:20};
export function readLifecycle(root,final=false,runId,pid){
 const p=path.join(root,'events.jsonl');if(!fs.existsSync(p)){if(final)throw Error('RTSP observer final events missing');return {events:[],complete:false};}
 const raw=fs.readFileSync(p,'utf8'),last=raw.lastIndexOf('\n');const events=raw.slice(0,last+1).split('\n').filter(Boolean).map(x=>JSON.parse(x));
 let summary=null;if(final){summary=JSON.parse(fs.readFileSync(path.join(root,'summary.json'),'utf8'));if(!summary.complete||summary.errors!==0||summary.events!==events.length||summary.written!==events.length||summary.runId!==runId||summary.pid!==pid||!raw.endsWith('\n'))throw Error('RTSP observer incomplete/identity mismatch');}
 return {events,summary,complete:!!summary};
}
export function frame75Gate(entry){
 const failures=[];
 if(entry.frames!==75||entry.frameRows?.length!==75||entry.progressEnd!==true)failures.push('CLIENT_FRAME75_NOT_COMPLETE');
 if(entry.code!==0||entry.signal||entry.spawnError||entry.deadlineExceeded)failures.push('CLIENT_EXIT');
 if(entry.dupFrames!==0||entry.dropFrames!==0)failures.push('CLIENT_DUP_DROP');
 if(entry.timebase!=='1/30'||entry.frameRows?.some((x,i,a)=>x.stream!==0||!Number.isSafeInteger(x.pts)||x.dts!==x.pts||x.duration!==1||!Number.isSafeInteger(x.bytes)||x.bytes<=0||!/^[0-9a-f]{64}$/.test(x.hash)||i>0&&x.pts!==a[i-1].pts+1))failures.push('CLIENT_FRAME_SEQUENCE');
 return {pass:failures.length===0,failures};
}
export function parseClient(progress,framehash,done){
 const numbers=key=>[...progress.matchAll(new RegExp('^'+key+'=(\\d+)','gm'))].map(m=>Number(m[1]));
 const frameRows=framehash.split('\n').filter(x=>/^\d+,/.test(x.trim())).map(line=>{const v=line.split(',').map(x=>x.trim());return {stream:Number(v[0]),dts:Number(v[1]),pts:Number(v[2]),duration:Number(v[3]),bytes:Number(v[4]),hash:v[5]};});
 const last=key=>numbers(key).length?numbers(key).at(-1):null;
 return {...done,frames:last('frame'),frameRows,timebase:framehash.match(/^#tb 0: (\d+\/\d+)$/m)?.[1]??null,progressEnd:progress.trimEnd().endsWith('progress=end')&&(progress.match(/^progress=end$/gm)??[]).length===1,dupFrames:numbers('dup_frames').length?Math.max(...numbers('dup_frames')):null,dropFrames:numbers('drop_frames').length?Math.max(...numbers('drop_frames')):null};
}
// SDK 증거, 별도 검증된 큐와 참조의 소스 계약, 실제 집계 반환을 함께 확인한다.
// 개별 내부 큐 콜백을 모두 관측하는 검사는 아니다.
export function lifecycleGate(events,cycle,counters,{nativeLifetimeQualified=false}={}){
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
 const d=counters??{};
 need(d.appsrcPushAfterStopCount===0&&d.rtspPendingQueueSizeAtDestroy===0,'QUEUE_CALLBACK_TERMINAL');
 for(const name of ['rtspMediaConfiguredCount','rtspMediaUnpreparedCount','rtspEgressSessionCreatedCount','rtspEgressSessionStoppedCount','rtspEgressSessionDestroyedCount','rtspPipelineNullTransitionCount'])need(d[name]===cycle,'OWNER_CLOSURE:'+name);
 need(d.sharedStreamSubscriberAddedCount===cycle+1&&d.sharedStreamSubscriberRemovedCount===cycle+1,'SUBSCRIPTION_LIVE');
 const allErrors=events.filter(e=>e.event===E.returned&&e.a!==0).length;
 need(d.rtspAppsrcFlowErrorDuringActiveCount===allErrors,'ACTIVE_ERROR_ACCOUNTING');
 return {pass:failures.length===0&&unknown.length===0,failures:[...new Set(failures)],unknown:[...new Set(unknown)],mediaId:m.id,clientId:m.client,cycle,allowedFlushing,pushCount,outputCount,scope:'SDK causal evidence + native/source lifecycle proof + aggregate product closure'};
}
