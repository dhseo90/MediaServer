// 파일 용도: 단일 file-source fixture: 구독 6회와 source 종료 횟수는 서로 다른 수명이다.
// StopSource 및 destructor의 반복 0-byte 보고는 허용하되 missing/잔존/invalid는 거부한다.
export function verifyPacketCacheClosure(rows,{configuredSources,productExit,ownedProcessesGone}) {
 if(configuredSources!==1) throw Error('fixture-source-scope');
 if(productExit!==0||ownedProcessesGone!==true) throw Error('source-termination-unconfirmed');
 if(!Array.isArray(rows)||rows.length===0) throw Error('cache-closure-missing');
 const fields=['videoBytes','videoCapacity','videoPeak','audioBytes','audioCapacity','audioPeak','invalidatedGops','valid'];
 for(const row of rows){
  if(!row||fields.some(k=>!Number.isSafeInteger(row[k])||row[k]<0)) throw Error('cache-row-invalid');
  if(row.valid!==1) throw Error('cache-accounting-invalid');
  if(row.videoBytes||row.videoCapacity||row.audioBytes||row.audioCapacity) throw Error('cache-retained-bytes');
 }
 return {scope:'one configured source only; repeated termination reports allowed',reports:rows.length,zero:true};
}

// 기존 session/shutdown 진단으로 단일 file Source의 실제 생성/재사용/Worker 종료를 결속한다.
// 익명 cache row 수를 Source 수로 사용하지 않는다. 이 fixture 밖의 다중 Source 추론은 거부한다.
export function verifyPacketRuntimeLifecycle(raw,{expectedKey,productExit,ownedProcessesGone}) {
 const need=(ok,why)=>{if(!ok)throw Error(why);};
 need(typeof raw==='string'&&typeof expectedKey==='string'&&expectedKey.startsWith('file::'),'lifecycle-input');
 need(productExit===0&&ownedProcessesGone===true,'lifecycle-product-termination');
 const lines=raw.split('\n'), find=prefix=>lines.map((line,index)=>({line,index})).filter(x=>x.line.startsWith(prefix));
 const numbers=line=>Object.fromEntries([...line.matchAll(/(\w+)=(\d+)/g)].map(x=>[x[1],Number(x[2])]));
 need(!raw.includes('[shutdown-loss]'),'lifecycle-trace-loss');
 const acquired=find('[session] auxiliary acquire ');
 need(acquired.length===6,'source-acquire-count');
 const keys=acquired.map(({line},i)=>{const m=line.match(/^\[session\] auxiliary acquire key=(.+) created=(yes|no) source_running=(yes|no) client=recording:9101$/);need(!!m,'source-acquire-row');need(m[1]===expectedKey,'source-key-binding');need(m[2]===(i===0?'yes':'no')&&m[3]===(i===0?'no':'yes'),'source-create-reuse');return m[1];});
 const started=find('[session] auxiliary started source worker key=');
 need(started.length===1&&started[0].line==='[session] auxiliary started source worker key='+expectedKey,'source-worker-start');
 need(find('[session] auxiliary reused source worker key=').length===0&&find('[session] acquire key=').length===0,'source-unexpected-worker');
 const add=find('[runtime-debug-counter] shared.subscriber.added '),remove=find('[runtime-debug-counter] shared.subscriber.removed '),owners=find('[packet-owner]'),stops=find('[recorder-stop]');
 need(add.length===6&&remove.length===6&&add.every(x=>x.line.endsWith('role=recorder'))&&remove.every(x=>x.line.endsWith('role=recorder')),'subscription-lifetime');
 need(owners.length===6&&stops.length===6,'subscription-terminal-count');
 const stopIds=new Set(),terminal=[];
 for(let i=0;i<6;i++){
  need(acquired[i].index<add[i].index&&add[i].index<remove[i].index&&remove[i].index<owners[i].index&&owners[i].index<stops[i].index&&(i===0||stops[i-1].index<acquired[i].index),'subscription-order');
  const a=numbers(owners[i].line),s=numbers(stops[i].line);
  const fields=['queuedBytes','queuedCapacity','peakBytes','peakCapacity','acquiredBytes','releasedBytes','discardedBytes','rejectedBytes','callbackBytes','callbackCapacity','valid'];
  need(fields.every(k=>Number.isSafeInteger(a[k])&&a[k]>=0)&&owners[i].line.includes('role=recorder'),'owner-row-invalid');
  need(a.valid===1&&a.queuedBytes===0&&a.queuedCapacity===0&&a.callbackBytes===0&&a.callbackCapacity===0&&a.acquiredBytes>0&&a.acquiredBytes===a.releasedBytes&&a.peakCapacity>=a.peakBytes,'owner-accounting');
  need(/^\[recorder-stop\] channel=9101 stopId=\d+ result=Completed /.test(stops[i].line),'recorder-stop-result');
  need(Number.isSafeInteger(s.stopId)&&s.stopId>0&&!stopIds.has(s.stopId),'recorder-stop-duplicate');stopIds.add(s.stopId);
  need(['enqueued','dequeued','overflow','cancelled','accepted','finalized','admitted','rejectedBeforeAccept','failedAfterAccept'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0),'recorder-stop-fields');
  need(s.joined===1&&s.unfinished===0&&s.ownerReleased===1&&s.reservationRetained===0&&s.acceptedKnown===1&&s.durableStateKnown===1&&s.catalogApplied===1&&s.ready===0,'recorder-owner-retained');
  need(s.enqueued>0&&s.enqueued===s.dequeued+s.overflow+s.cancelled&&s.accepted===s.admitted&&s.rejectedBeforeAccept===0&&s.failedAfterAccept===0&&s.finalized>0,'recorder-terminal-accounting');
  terminal.push({stopId:s.stopId,joined:s.joined,ownerReleased:s.ownerReleased,queue:a,stop:s});
 }
 const probe=find('[shutdown] ').map(({line,index})=>({event:JSON.parse(line.slice('[shutdown] '.length)),index}));
 const paired=(stage,count)=>{const rows=probe.filter(x=>x.event.stage===stage),byId=new Map();need(rows.length===count*2,stage+'-count');for(const x of rows){const e=x.event;need(Number.isSafeInteger(e.id)&&e.id>0&&Number.isSafeInteger(e.ns)&&Number.isSafeInteger(e.beginNs),'shutdown-row-invalid');if(e.edge==='begin'){need(!byId.has(e.id),stage+'-duplicate');byId.set(e.id,{begin:x});}else{need(e.edge==='end'&&byId.has(e.id)&&!byId.get(e.id).end,stage+'-unmatched');byId.get(e.id).end=x;}}need(byId.size===count,stage+'-identity');for(const v of byId.values())need(v.end&&v.begin.index<v.end.index&&v.begin.event.ns<=v.end.event.ns&&v.begin.event.beginNs===v.end.event.beginNs,stage+'-incomplete');return [...byId.values()];};
 const workers=paired('source-worker-stop',1),branches=paired('source-branch-join',3),w=workers[0];
 need(w.begin.index>stops.at(-1).index&&started[0].index<w.begin.index,'source-stop-order');
 need(branches.every(b=>w.begin.index<b.begin.index&&b.end.index<w.end.index),'source-branch-ownership');
 const caches=find('[packet-cache]');need(caches.length>0&&caches.every(x=>x.index>w.end.index),'cache-after-worker-stop');
 const cacheRows=caches.map(x=>numbers(x.line));verifyPacketCacheClosure(cacheRows,{configuredSources:new Set(keys).size,productExit,ownedProcessesGone});
 return {status:'PASS',source:{key:expectedKey,created:1,acquired:6,reused:5,workerStarted:1,workerStopPairs:1,branchJoinPairs:3,stopScopeId:w.begin.event.id,scope:'unique actual StreamRegistry created=yes key, subsequent created=no/source_running=yes; worker Stop and three joins before cache closure'},subscriptions:terminal,cacheReports:cacheRows.length,pendingPacketReservation:'NOT_IMPLEMENTED; not falsely counted as zero',recordingReservationRetained:0,sourceWorkerPublicationAfterJoined:'producer joined before final cache closure; closed-queue negative verified by reused native regression'};
}
