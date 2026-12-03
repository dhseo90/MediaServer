// 파일 용도: V450-U02 R55-F1의 지연·취소·권한 반례를 실제 A 상태 관리 코드에 적용한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {RecordReviewSession} from '../../frontend/src/record-review.ts';

const id='ep-'+'1'.repeat(64), revision='2'.repeat(64), past='vr-'+'3'.repeat(64), next='vr-'+'4'.repeat(64);
const pack={id,channelId:'9001',targetKey:'5'.repeat(64),targetLabel:'track-77',analysisNamespace:'fixture',canExecute:true,
  frames:[{index:0,ptsNs:'10',imageUrl:'/ops/api/recordings/a-record-packages/'+id+'/assets/0',observationState:'matched'}]};
const claim={relation:'endpoint-right',requiredColor:'red',requiredVisible:true,frames:[0]};
const spec={packageId:id,targetLabel:pack.targetLabel,analysisNamespace:pack.analysisNamespace,scope:'analysis-record-consistency',
  question:'record',engineEpisodes:['1'],claims:[{...claim,id:'c0',ptsNs:['10']}]};
const draft={...spec,submissionKey:'7'.repeat(64),id:'ad-'+revision,revision,state:'awaiting-confirmation',expiresAtMs:200,limitation:'record only'};
const confirmed={id:draft.id,revision,state:'confirmed'};
const rows={jobs:[],items:[past,next].map(id=>({id,question:'record',createdAtMs:1}))};
const result=id=>({...spec,id,confirmedBy:'fixture',confirmedAtMs:1,projectionStatus:'available',evidenceAvailability:'available',
  questionsState:'not-generated',modelQuality:'not-evaluated',decisions:[{claimId:'c0',verdict:'supported',evidenceFrames:[0],gaps:[]}],
  materialRequests:{origin:'server-rule',rendererVersion:'1',status:'none',items:[],unsupportedClaims:[]}});
const job={id:'vj-'+'6'.repeat(32)+'-1',packageId:id,state:'running',error:'',reviewId:'',canCancel:true};
const done={...job,state:'completed',reviewId:next,canCancel:false};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

async function fixture(t,p=pack) {
  const queue=[],timers=new Set();
  let denied=0;
  t.mock.method(globalThis,'fetch',(url,options)=>new Promise(resolve=>queue.push({url,options,
    reply:(body,status=200)=>resolve(Response.json(body,{status}))})));
  t.mock.method(globalThis,'setTimeout',fn=>{timers.add(fn);return fn;});
  t.mock.method(globalThis,'clearTimeout',fn=>timers.delete(fn));
  const s=new RecordReviewSession({id,channel:'9001'},()=>{},()=>++denied);
  t.after(()=>s.dispose());
  const take=suffix=>{
    const i=queue.findIndex(r=>r.url.endsWith(suffix));
    assert(i>=0,'missing '+suffix+' in '+queue.map(r=>r.url));
    return queue.splice(i,1)[0];
  };
  const list=()=>take('?packageId='+id);
  const tick=()=>{assert.equal(timers.size,1);const [fn]=timers;timers.delete(fn);fn();return take('/jobs/'+s.state.job.id);};
  const start=s.start();take('/'+id).reply(p);await flush();
  if(queue.length) list().reply(rows);
  await start;
  const prepare=async()=>{const w=s.prepare('record',claim);take('/drafts').reply(draft,201);await w;assert(s.state.draft);};
  const confirm=async()=>{await prepare();const w=s.confirm();take('/confirm').reply(confirmed);await w;assert(s.state.confirmed);};
  const run=async(value=job)=>{await confirm();const w=s.execute();take('/execute').reply(value,202);await w;assert.equal(s.state.job.id,value.id);};
  const history=async()=>{const w=s.show(past);take('/'+past).reply(result(past));await w;assert.equal(s.state.result?.id,past);};
  return {s,queue,timers,take,list,tick,prepare,confirm,run,history,denied:()=>denied};
}
test('V450-U02 R55-F1 history during polling preserves one timer, completion and selected result',async t=>{
  const f=await fixture(t);await f.run();const poll=f.tick();await f.history();poll.reply(job);await flush();
  const refresh=f.s.refresh();f.list().reply(rows);await refresh;assert.equal(f.queue.length,0);
  f.tick().reply(done);await flush();f.list().reply(rows);await flush();
  assert.equal(f.s.state.status,'completed');assert.equal(f.s.state.result.id,past);assert.equal(f.timers.size,0);
});
test('history is independent during prepare, confirm and execute, including duplicate clicks',async t=>{
  const f=await fixture(t);
  for(const [action,path,answer] of [[()=>f.s.prepare('record',claim),'/drafts',draft],[()=>f.s.confirm(),'/confirm',confirmed],[()=>f.s.execute(),'/execute',job]]){
    const w=action();await action();await f.history();f.take(path).reply(answer);await w;assert.equal(f.queue.length,0);
  }
  assert.equal(f.s.state.job.id,job.id);assert.equal(f.timers.size,1);
});
test('late history detail and list cannot overwrite newer responses',async t=>{
  const f=await fixture(t),a=f.s.show(next),b=f.s.refresh(),old=f.list();
  await f.history();const latest=f.s.refresh();f.list().reply(rows);await latest;
  old.reply({items:[]});f.take('/'+next).reply(result(next));await Promise.all([a,b]);
  assert.equal(f.s.state.result.id,past);assert.deepEqual(f.s.state.rows,rows.items);
});
test('cancel aborts GET and duplicate cancellation, late completion cannot replace next job',async t=>{
  const f=await fixture(t);await f.run();const old=f.tick(),w=f.s.cancel();await f.s.cancel();
  assert(old.options.signal.aborted);const cancel=f.take(job.id);assert.equal(cancel.options.method,'DELETE');
  cancel.reply({...job,state:'cancelled',canCancel:false});await w;assert.equal(f.timers.size,0);
  const newer={...job,id:job.id.slice(0,-1)+'2'};await f.run(newer);old.reply(done);await flush();
  assert.equal(f.s.state.job.id,newer.id);assert.equal(f.timers.size,1);assert.equal(f.queue.length,0);
});
for(const state of ['failed','cancelled']) test(state+' unlocks editing and keeps selected history',async t=>{
  const f=await fixture(t);await f.run();await f.history();f.tick().reply({...job,state,canCancel:false});await flush();
  assert.equal(f.s.state.result.id,past);assert.equal(f.timers.size,0);await f.prepare();
});
test('completion wins cancellation without replacing history',async t=>{
  const f=await fixture(t);await f.run();await f.history();const w=f.s.cancel();f.take(job.id).reply(done);await w;
  f.list().reply(rows);await flush();assert.equal(f.s.state.status,'completed');assert.equal(f.s.state.result.id,past);
});
test('retry after failed GET has one outstanding poll and one timer',async t=>{
  const f=await fixture(t);await f.run();f.tick().reply({error:'temporary'},503);await flush();
  const a=f.s.refresh(),b=f.s.refresh();f.list().reply(rows);f.list().reply(rows);f.take(job.id).reply(job);
  await Promise.all([a,b]);assert.equal(f.queue.length,0);assert.equal(f.timers.size,1);
});
for(const mode of ['denied','channel','page']) test(mode+' retires poll and timers',async t=>{
  const f=await fixture(t);await f.run();const held=f.tick();
  if(mode==='denied')held.reply({},403);
  else {f.s.dispose();assert(held.options.signal.aborted);held.reply(done);}
  await flush();assert.equal(f.denied(),Number(mode==='denied'));assert.equal(f.timers.size,0);assert.equal(f.queue.length,0);
});
for(const mode of ['edit','denied']) test(mode+' invalidates pending confirmation',async t=>{
  const f=await fixture(t);await f.prepare();const w=f.s.confirm(),held=f.take('/confirm');
  if(mode==='edit')f.s.edit();
  else {const h=f.s.show(past);f.take(past).reply({},403);await h;assert(held.options.signal.aborted);assert.equal(f.denied(),1);}
  held.reply(confirmed);await w;await f.s.execute();assert(!f.s.state.confirmed);assert.equal(f.queue.length,0);
});
test('package mismatch, read-only, mismatched draft PTS and foreign result cannot authorize actions',async t=>{
  for(const p of [{...pack,channelId:'other'},{...pack,canExecute:false}]){
    const f=await fixture(t,p);await f.s.prepare('record',claim);assert.equal(f.queue.length,0);f.s.dispose();t.mock.restoreAll();
  }
  const f=await fixture(t),w=f.s.prepare('record',claim);
  f.take('/drafts').reply({...draft,claims:[{...draft.claims[0],ptsNs:['99']}]});await w;assert(!f.s.state.draft);
  const h=f.s.show(past);f.take(past).reply({...result(past),packageId:'other'});await h;assert(!f.s.state.result);
});
test('reentry recovers running work, switches observation and rechecks permission',async t=>{
  const f=await fixture(t);await f.run();const held=f.tick();f.s.dispose();assert(held.options.signal.aborted);
  const s=new RecordReviewSession({id,channel:'9001'},()=>{},()=>{});
  t.after(()=>s.dispose());
  const start=s.start();f.take(id).reply(pack);await flush();
  const other={...job,id:job.id.slice(0,-1)+'2'};
  f.list().reply({...rows,jobs:[other,job]});await start;
  assert.equal(s.state.job.id,other.id);assert(!s.canStart);
  s.watch(job.id);assert.equal(s.state.job.id,job.id);assert.equal(f.timers.size,1);
  held.reply(done);await flush();assert.equal(s.state.job.id,job.id);
  const w=s.cancel();f.take(job.id).reply({},403);await w;
  assert.deepEqual(s.state.jobs,[]);assert(!s.state.pack);assert.equal(f.timers.size,0);
});
test('only the matching submission can supersede a delayed execute response',async t=>{
  const f=await fixture(t);await f.confirm();const w=f.s.execute(),held=f.take('/execute');
  for(const match of [false,true]){
    const load=f.s.refresh();
    f.list().reply({...rows,jobs:[{...job,submissionKey:match?draft.submissionKey:'8'.repeat(64)}]});
    await load;assert.equal(f.s.state.busy,!match);assert.equal(f.s.state.job?.id,match?job.id:undefined);
  }
  held.reply(done);await w;assert.equal(f.s.state.job.state,'running');assert.equal(f.timers.size,1);
});
test('uncertain submission recovers from list, failed lookup blocks another execution',async t=>{
  const f=await fixture(t);await f.confirm();const w=f.s.execute();f.take('/execute').reply({},503);await w;
  assert(!f.s.canStart);f.list().reply({},503);await flush();assert(!f.s.canStart);
  const retry=f.s.refresh();f.list().reply({...rows,jobs:[job]});await retry;
  assert.equal(f.s.state.job.id,job.id);assert(!f.s.canStart);assert.equal(f.timers.size,1);
});
test('job for a different package cannot be observed or cancelled',async t=>{
  const f=await fixture(t),w=f.s.refresh();f.list().reply({...rows,jobs:[{...job,packageId:'other'}]});await w;
  assert(!f.s.canStart);assert(!f.s.state.job);await f.s.cancel();assert.equal(f.queue.length,0);
});
