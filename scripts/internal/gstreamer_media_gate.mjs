// 파일 용도: V450 RTSP Media 전용 직접/Runtime Gate. SDK가 소유한 Watch를 제품 Watch로 세지 않는다.
export function parseMediaOwners(raw) {
 return raw.split('\n').filter(x=>x.startsWith('[rtsp-media-owner] ')).map((line,index)=>({index,line,...Object.fromEntries([...line.matchAll(/(\w+)=([^ ]+)/g)].map(m=>[m[1],m[2]]))}));
}
export function mediaOwnerGate(raw, expectedCycles) {
 const fail=reason=>({pass:false,reason});
 if(!Number.isInteger(expectedCycles)||expectedCycles<1||expectedCycles>2)return fail('INVALID_EXPECTED_CYCLES');
 if(/CRITICAL|\[gst\] pipeline error:|\[gst\] failed to install media message owner|\[gst\] media message owner allocation failed|bad_alloc|TEST_ENGINE_FAILURE|libc\+\+abi: terminating/.test(raw))return fail('PRODUCT_OR_ENGINE_ERROR');
 const rows=parseMediaOwners(raw);if(!rows.length)return fail('MEDIA_EVIDENCE_MISSING');
 const grouped=new Map();for(const row of rows){
  if(!/^\d+$/.test(row.id)||row.id==='0')return fail('INVALID_OWNER_ID');
  for(const k of ['active','messages','prepared','closing','null'])if(!/^\d+$/.test(row[k]??''))return fail('INVALID_COUNTER');
  if(!/^0x[0-9a-f]+$/i.test(row.media)||!/^0x[0-9a-f]+$/i.test(row.element))return fail('MEDIA_IDENTITY_MISSING');
  if(!grouped.has(row.id))grouped.set(row.id,[]);grouped.get(row.id).push(row);
 }
 if(grouped.size!==expectedCycles)return fail('OWNER_COUNT');
 const owners=[];for(const [id,events] of grouped){
  const first=events[0];if(first.event!=='registered')return fail('REGISTRATION_MISSING');
  for(const e of events)if(e.media!==first.media||e.element!==first.element)return fail('OWNER_IDENTITY_MISMATCH');
  for(const kind of ['registered','prepared','closing','disconnected','destroyed'])if(events.filter(e=>e.event===kind).length!==1)return fail('LIFECYCLE_EVENT_COUNT');
  const prep=events.find(e=>e.event==='prepared'),close=events.find(e=>e.event==='closing'),disc=events.find(e=>e.event==='disconnected'),end=events.at(-1);
  if(!(prep.index<close.index&&close.index<disc.index&&disc.index<end.index&&end.event==='destroyed'))return fail('LIFECYCLE_ORDER');
  if(!/^0x[0-9a-f]+$/i.test(prep.pipeline)||!/^0x[0-9a-f]+$/i.test(prep.bus)||prep.pipeline===prep.element)return fail('SDK_PIPELINE_BUS_IDENTITY');
  let active=0,messages=0;for(const e of events){
   if(e.index>close.index&&!['disconnected','destroyed'].includes(e.event))return fail('CALLBACK_AFTER_CLOSE');
   if(e.event==='message-enter'){if(active||Number(e.active)!==1||Number(e.messages)!==messages+1)return fail('MESSAGE_ENTRY');active=1;messages++;}
   else if(e.event==='message-leave'){if(!active||Number(e.active)!==0||Number(e.messages)!==messages)return fail('MESSAGE_EXIT');active=0;}
   else if(!['registered','prepared','closing','disconnected','destroyed'].includes(e.event))return fail('UNKNOWN_EVENT');
   if(e.event!=='message-enter'&&Number(e.active)!==active)return fail('ACTIVE_CALLBACK_COUNT');
   if(e.index>=prep.index&&(e.pipeline!==prep.pipeline||e.bus!==prep.bus))return fail('SDK_IDENTITY_CHANGED');
  }
  if(active||messages===0||Number(end.messages)!==messages)return fail('MESSAGE_ACCOUNTING');
  if([close,disc,end].some(e=>e.closing!=='1'||e.null!=='1'||e.active!=='0'||e.prepared!=='1'))return fail('TERMINAL_STATE');
  owners.push({id,media:first.media,element:first.element,pipeline:prep.pipeline,bus:prep.bus,preparedContext:prep.context,registered:1,prepared:1,disconnected:1,destroyed:1,messageCount:messages,activeAtEnd:0});
 }
 if(/\[runtime-debug-counter\] rtsp\.bus-watch\.(created|destroyed)/.test(raw))return fail('PRODUCT_WATCH_NOT_ALLOWED');
 return {pass:true,reason:'MEDIA_SIGNAL_OWNER_CLOSED',owners,productBusWatches:{created:0,destroyed:0},sdkBusOwner:'GstRTSPMedia (SDK source contract; native duplicate-watch rejection)'};
}
