// 파일 용도: 이 Visual 준비 진단만의 판정 함수. 제품 상태 필드를 생성하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export function verifyVisualAssets(root,specs){
  return specs.map(spec=>{
    const file=path.join(root,spec.file);let stat;
    try{stat=fs.lstatSync(file);}catch{throw Error('model-asset-missing');}
    if(!stat.isFile()||stat.isSymbolicLink()||stat.uid!==process.getuid()||stat.size!==spec.bytes)throw Error('model-asset-invalid');
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW),hash=crypto.createHash('sha256'),buffer=Buffer.alloc(1024*1024);
    try{const opened=fs.fstatSync(fd);if(opened.dev!==stat.dev||opened.ino!==stat.ino)throw Error('model-asset-replaced');
      let size;while((size=fs.readSync(fd,buffer,0,buffer.length,null))>0)hash.update(buffer.subarray(0,size));
    }finally{fs.closeSync(fd);}
    const sha256=hash.digest('hex');if(sha256!==spec.sha256)throw Error('model-asset-hash');
    return {...spec,path:file,uid:stat.uid,mode:stat.mode&0o777,nlink:stat.nlink,sha256};
  });
}
export function cacheMatchesSeed(cache,seed){
  const docs=cache?.product?.documents;
  if(cache?.product?.loaded!==true||!Array.isArray(docs)||docs.length!==8||seed?.representativePtsNs?.length!==8)return false;
  if(new Set(docs.map(d=>d.mediaPts)).size!==8)return false;
  return docs.every(d=>d.channelId===seed.channelId&&d.segmentId===seed.segmentId&&d.mediaSha256===seed.mediaSha256&&d.eventId===''&&
    seed.representativePtsNs.includes(d.mediaPts)&&d.timeBaseNum===1&&d.timeBaseDen===1000000000&&
    d.dimensions===768&&d.finite===true&&Number.isFinite(d.norm)&&Math.abs(d.norm-1)<=1e-5);
}
export function evaluateVisualObservation({alive,health,status,cache,receivedMs,sentMs},seed){
  const result={observedReady:false,acceptedWithin60s:false,reason:'not-ready'};
  if(!alive)return {...result,reason:'product-premature-exit'};
  if(health!==200)return {...result,reason:'health-not-ready'};
  if(status?.http!==200)return {...result,reason:'visual-status-unavailable'};
  const b=status.body;
  if(b?.enabled!==true||b.state!=='ready'||b.searchAvailable!==true||b.index?.origin!=='rebuild'||
     !(b.index.generation>0)||!(b.index.publishedAtMs>=seed.anchorUtcMs)||b.refresh?.attemptState!=='succeeded'||
     b.refresh.usingPreviousPublication!==false)return {...result,reason:'index-not-published-current'};
  if(!Array.isArray(b.channels)||b.channels.length!==1||b.channels[0].channelId!==seed.channelId||b.channels[0].indexedFrames!==8)
    return {...result,reason:'index-channel-mismatch'};
  if(!cacheMatchesSeed(cache,seed))return {...result,reason:'cache-source-or-vector-mismatch'};
  const timely=Number.isFinite(sentMs)&&Number.isFinite(receivedMs)&&sentMs>=0&&receivedMs>=sentMs&&receivedMs<60000;
  return {observedReady:true,acceptedWithin60s:timely,reason:timely?'current-index-ready':'deadline-exceeded'};
}
function cleanupReady(cleanup){
  return cleanup?.process?.exited===true&&cleanup.process.exitCode===0&&cleanup.process.signalCode===null&&cleanup.process.forced===false&&
    cleanup.rootAbsent===true&&cleanup.http?.closed===true&&cleanup.rtsp?.closed===true&&cleanup.udpClosed===true;
}
export function causeVerdict(observation,legacyExit,cleanup){
  if(!cleanupReady(cleanup))return 'CLEANUP_FAILED';
  return observation?.acceptedWithin60s&&legacyExit===3?'V450_VISUAL_READINESS_ORACLE_DEFECT_CONFIRMED':'V450_VISUAL_EMBEDDING_CAUSE_UNPROVEN';
}
export function preflightVerdict(observation,cleanup){
  return observation?.acceptedWithin60s&&cleanupReady(cleanup)?'V450_VISUAL_READINESS_ORACLE_TARGETED_VERIFIED':'V450_VISUAL_READINESS_ORACLE_PREFLIGHT_FAILED';
}
