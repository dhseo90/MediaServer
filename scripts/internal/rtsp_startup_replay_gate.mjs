// 파일 용도: 실제 네이티브 소유자와 앱 싱크를 확인한다. RTSP 재생의 종단 간 검증은 별개다.
export function nativeReplayGate(data,{publicationFailure=false}={}){
 const failures=[];const need=(v,k)=>{if(!v)failures.push(k);};
 need(data?.schema==='actual-owner-native-appsink-v1'&&typeof data?.runId==='string'&&data.runId.length>0,'IDENTITY');
 need(data?.actualRtspReplayClaim===false,'SCOPE');
 need(data?.scenario===(publicationFailure?'publication-failure':'replay-consume'),'SCENARIO');
 const owners=data?.owners??[];need(owners.length===(publicationFailure?1:2),'GENERATION_COUNT');
 const bytes=(g,id)=>'000001091050454e44'+g.toString(16).padStart(2,'0')+id.toString(16).padStart(2,'0');
 for(const [i,o] of owners.entries()){
  const generation=i+1;need(o.owner===generation&&o.generation===generation&&o.source==='native-packet-fixture-'+generation&&Number.isSafeInteger(o.pipeline)&&o.pipeline>0,'OWNER_GENERATION');
  const cb=o.callbacks??[],rx=o.consumed??[];need(cb.length===(publicationFailure?2:3),'CALLBACK_COUNT');need(rx.length===(publicationFailure?0:3),'CONSUME_COUNT');
  const seq=[o.startBegin,o.startReturn,...cb.map(x=>x.seq),...rx.map(x=>x.seq)];need(seq.every(x=>Number.isSafeInteger(x)&&x>0)&&new Set(seq).size===seq.length,'SEQUENCE');
  need(o.startBegin<o.startReturn,'PUBLICATION_ORDER');
  for(const [n,x] of cb.entries()){
   need(x.event===n+1&&x.bytes===bytes(generation,n+1),'CALLBACK_IDENTITY');
   need(Number.isSafeInteger(x.thread)&&x.thread>0&&x.thread!==o.mainThread,'ACTUAL_WORKER_THREAD');
   need(n<2?x.phase===0&&x.seq<o.startBegin:x.phase===2&&x.seq>o.startReturn,'CALLBACK_PUBLICATION_ORDER');
  }
  for(const [n,x] of rx.entries())need(x.event===n+1&&x.bytes===bytes(generation,n+1)&&x.pts===n*33333333&&x.seq>o.startReturn&&x.seq>(cb[n]?.seq??Infinity)&&x.thread===o.mainThread,'REPLAY_CONSUME_IDENTITY');
  need(o.beforePush===0&&o.afterStartPush===(publicationFailure?0:2)&&o.afterAllPush===(publicationFailure?0:3)&&o.flushed===(publicationFailure?0:2),'REPLAY_ACCOUNTING');
  need(o.publicationAccepted===(publicationFailure?0:1)&&(!publicationFailure||o.errorPropagated===1),'PUBLICATION_RESULT');
  need(o.duplicateRegistrationRejected===1&&o.rejectedCallbackCalls===0&&o.repeatedStartRejected===1,'DUPLICATE_REGISTRATION_OR_REPLAY');
  need(o.eos===1&&o.weakOwnerExpired===1&&o.weakStreamExpired===1&&o.gstOwnersDestroyed===3&&o.pendingAtDestroyZero===1,'OWNER_OR_QUEUE_LIVE');
 }
 return {pass:failures.length===0,failures:[...new Set(failures)],scope:'actual C++ Owner/worker plus SDK appsink; opaque packet fixture; no RTSP E2E replay claim',ownerGenerations:owners.length};
}
