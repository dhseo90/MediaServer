// 파일 용도: 제품 증거 workspace의 중복 보존·늦은 응답·권한·안전 렌더 상태 회귀.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const source=fs.readFileSync(new URL('../../src/ingress/product_ui_page_scripts.cpp',import.meta.url),'utf8');
const start=source.indexOf('        const evidenceUi = (() => {');
const end=source.indexOf("        if (window.location.pathname === '/ops/events' && document.getElementById('opsSearchForm')) {",start);
assert(start>=0&&end>start);
class Element{
  constructor(tag='div'){this.tag=tag;this.nodes=[];this.events=new Map();this.value=tag==='textarea'?'':'1';this.style={};this.textContent='';this.disabled=false;this.attrs={};this.dataset={};}
  set disabled(value){this.isDisabled=!!value;}
  get disabled(){return this.isDisabled;}
  addEventListener(name,fn){const list=this.events.get(name)||[];list.push(fn);this.events.set(name,list);}
  fire(name){return Promise.all((this.events.get(name)||[]).map(fn=>fn({preventDefault(){}})));}
  // 번역은 첫 텍스트 노드만 바꾼다. 요소 탐색과 입력 자식 보존을 DOM처럼 구분한다.
  set textContent(value){this.nodes=value?[{tag:'text',data:value}]:[];}
  get textContent(){return this.nodes.map(x=>x.data??x.textContent).join('');}
  get firstChild(){return this.nodes[0]??null;}
  get children(){return this.nodes.filter(x=>x.tag!=='text');}
  append(...items){this.nodes.push(...items);}
  replaceChildren(...items){this.nodes=items;}
  querySelectorAll(tag){return this.children.flatMap(x=>[...(tag==='*'||x.tag===tag?[x]:[]),...x.querySelectorAll(tag)]);}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  set innerHTML(_){throw Error('raw HTML forbidden');}
  pause(){}
  load(){}
  scrollIntoView(){this.scrolled=true;}
  focus(){this.focused=true;}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const id='ep-'+'a'.repeat(64);
function fixture(){
  const elements=new Map(),pending=[],timers=new Map(),windowEvents=new Map();let timerId=0;
  const el=name=>{const key=name.startsWith('opsEvidence')?name:'opsEvidence'+name;if(!elements.has(key))elements.set(key,new Element());return elements.get(key);};
  const host=el('Workspace');
  host.canPreserve=true;
  host.renderEvidence=view=>{
    host.view=view;
    el('Status').textContent=view.status?.[0]||'';
    el('CreateStatus').textContent=view.createStatus?.[0]||'';
    el('Rows').replaceChildren(...view.rows);
  };
  const context={window:{location:{pathname:'/ops/events'},addEventListener:(name,fn)=>windowEvents.set(name,fn)},document:{documentElement:{lang:'ko'},querySelectorAll:()=>[],getElementById:el,createElement:tag=>new Element(tag),createTextNode:data=>({tag:'text',data})},
    URLSearchParams,Date,Error,AbortController,TextEncoder,setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),
    fetch:(url,options)=>new Promise(resolve=>pending.push({url,options,resolve}))};
  vm.runInNewContext(source.slice(start,end)+'\nglobalThis.evidenceTest=evidenceUi;',context);
  const answer=(request,data,status=200)=>request.resolve({ok:status>=200&&status<300,status,json:async()=>structuredClone(data)});
  answer(pending.shift(),{channels:[{channelId:'1',displayName:'Camera'}]});
  const find=(node,id)=>node.id===id?node:node.children.map(child=>find(child,id)).find(Boolean);
  return {el,pending,answer,api:context.evidenceTest,timers,retire:()=>windowEvents.get('events-access-ended')(),leave:()=>windowEvents.get('pagehide')(),review:name=>find(el('Media'),'opsVaReview'+name),a:name=>find(el('Media'),'opsAReview'+name),
    tick:async()=>{const [id,fn]=timers.entries().next().value;timers.delete(id);return fn();}};
}
const summary={id,channelId:'1',status:'complete',createdAtMs:1,frames:1,assets:1};
const original={kind:'recording',id:'segment',state:'referenced'};
const detail=()=>({id,manifest:{schema:'media-server.evidence-package.v1',hitId:'h',queryKind:'structured',channelId:'1',status:'complete',createdAtMs:1,frames:[{}],references:[original],assets:[{contentType:'image/png'}]},currentSources:[{kind:'recording',id:'segment',state:'deleted'}]});
test('V440-U01 explicit POST preserves selected parameters and admits one creation',async()=>{
  const f=fixture();await flush();
  const a=f.api.button('search',{snapshotId:'snapshot-old',hitId:'selected',channelIds:'1'});
  const b=f.api.button('visual-search',{channelId:'1',hitId:'other'});
  const work=a.fire('click');await flush();await b.fire('click');
  assert.equal(f.pending.length,1);assert(a.disabled);
  const request=f.pending.shift();assert.equal(request.options.method,'POST');assert.equal(request.options.body,'{}');
  assert.equal(request.options.headers['Content-Type'],'application/json');
  assert.match(request.url,/snapshotId=snapshot-old/);assert.match(request.url,/hitId=selected/);
  f.answer(request,summary,201);await flush();assert.equal(f.pending[0].url,'/ops/api/recordings/evidence/'+id);
  const data=detail();data.manifest.hitId='selected';f.answer(f.pending.shift(),data);await work;
  assert.equal(f.el('Workspace').view.detail.currentSources[0].state,'deleted');
  const image=f.el('Media').querySelectorAll('img')[0];assert.equal(image.src,'/ops/api/recordings/evidence/'+id+'/assets/0');
  assert.equal(a.disabled,false);
});
test('V440-U01 channel change suppresses late detail and old media errors',async()=>{
  const f=fixture();await flush();const button=f.api.button('search',{snapshotId:'s',hitId:'h'});
  const work=button.fire('click');await flush();f.answer(f.pending.shift(),{...summary,status:'partial'},201);await flush();
  const old=f.pending.shift();await f.el('Channel').fire('change');f.answer(old,detail());await work;
  assert.equal(f.el('Media').children.length,0);assert.match(f.el('Status').textContent,/목록 조회/);
});
test('V440-U01 forbidden and disabled are explicit without success state',async()=>{
  for(const [status,error,pattern] of [[403,'forbidden',/권한/],[503,'evidence-disabled',/비활성/],[503,'evidence-capacity',/용량/],[410,'search-snapshot-expired',/만료/]]){
    const f=fixture();await flush();const button=f.api.button('search',{snapshotId:'s',hitId:'h'});
    const work=button.fire('click');await flush();f.answer(f.pending.shift(),{error},status);await work;
    assert.match(f.el('CreateStatus').textContent,pattern);assert.equal(f.el('Media').children.length,0);assert.equal(button.disabled,false);
  }
});
test('V440-U01 invalid artifact ID never becomes a fetch URL',async()=>{
  const f=fixture();await flush();const button=f.api.button('visual-search',{channelId:'1',hitId:'h'});
  const work=button.fire('click');await flush();f.answer(f.pending.shift(),{id:'https://external.invalid/private',status:'complete'},201);await work;
  assert.equal(f.pending.length,0);assert.equal(f.el('Media').children.length,0);
});
test('V440-U01 obsolete list does not repopulate changed channel',async()=>{
  const f=fixture();await flush();const work=f.el('Refresh').fire('click');await flush();
  const request=f.pending.shift();f.el('Channel').value='2';await f.el('Channel').fire('change');
  f.answer(request,{items:[{id,createdAtMs:1,frames:1,status:'complete'}],nextAfter:id});await work;
  assert.equal(f.el('Rows').children.length,0);assert.equal(f.el('Next').disabled,true);assert.equal(f.el('Refresh').disabled,false);
});
test('V440-U01 media loads sequentially within server admission; stale queue stops',async()=>{
  const f=fixture();await flush();const button=f.api.button('search',{snapshotId:'s',hitId:'h'});
  const work=button.fire('click');await flush();f.answer(f.pending.shift(),{...summary,assets:8},201);await flush();
  const data=detail();data.manifest.assets=Array.from({length:8},()=>({contentType:'image/png'}));
  f.answer(f.pending.shift(),data);await work;
  const images=f.el('Media').querySelectorAll('img');
  assert.equal(images.filter(x=>x.src).length,1);
  await images[0].fire('load');assert.equal(images.filter(x=>x.src).length,2);
  await images[1].fire('error');assert.equal(images.filter(x=>x.src).length,3);
  await f.el('Channel').fire('change');await images[2].fire('load');assert.equal(images.filter(x=>x.src).length,3);
});

// V450-U01 실행 전 고정한 기대: 정상 명시 POST→단일 polling→완료 결과/근거 이동,
// disabled/쓰기권한없음/빈 프레임/빈 질문/513바이트/미지원 provider는 API에서 거부.
// 중복 실행·취소는 각 1회, 오류는 안전 문구, 상세/채널/페이지 전환은 abort·timer 정리 및 늦은 응답 무시.
const reviewId='vr-'+'b'.repeat(64),jobId='vj-'+'c'.repeat(32)+'-1';
const job=(state='running',extra={})=>({id:jobId,packageId:id,state,error:'',reviewId:'',canCancel:true,...extra});
const listData=(extra={})=>({enabled:true,canExecute:true,items:[],...extra});
async function openReview(f,data=detail(),settings=listData()){
  await flush();const work=f.api.button('search',{snapshotId:'s',hitId:'h'}).fire('click');await flush();
  f.answer(f.pending.shift(),{...summary,assets:data.manifest.assets.length,frames:data.manifest.frames.length},201);await flush();f.answer(f.pending.shift(),data);await work;
  const request=f.pending.shift();assert.match(request.url,/va-reviews\?packageId=/);f.answer(request,settings);await flush();
}
async function input(f,text='A red square is visible.') {f.review('Question').value=text;await f.review('Question').fire('input');}
test('V450-U01 explicit review completes and frame indices resolve through references, not asset position',async()=>{
  const f=fixture(),data=detail();data.manifest.frames=[{segmentId:'s',ptsNs:10}];
  data.manifest.assets=[{contentType:'video/mp4'},{contentType:'image/png'}];data.manifest.references=[original,{kind:'frame',state:'preserved',id:'s:10',assetIndex:1}];
  await openReview(f,data);assert.equal(f.pending.length,0);await input(f);
  const submit=f.review('Execute').fire('click');await flush();await f.review('Execute').fire('click');assert.equal(f.pending.length,1);
  const request=f.pending.shift();assert.equal(request.options.method,'POST');assert.deepEqual(JSON.parse(request.options.body),{packageId:id,question:'A red square is visible.',provider:'ollama'});
  f.answer(request,job('queued'),202);await submit;assert(f.review('Execute').disabled);assert.equal(f.timers.size,1);
  const poll=f.tick();await flush();assert.equal(f.pending[0].url,'/ops/api/recordings/va-review-jobs/'+jobId);
  f.answer(f.pending.shift(),job('completed',{reviewId,canCancel:false}));await poll;assert.equal(f.timers.size,0);
  const requests=f.pending.splice(0);f.answer(requests.find(r=>r.url.includes('?')),listData({items:[{id:reviewId,question:'A red square is visible.',provider:'ollama',createdAtMs:1}]}));
  f.answer(requests.find(r=>r.url.endsWith(reviewId)),{id:reviewId,packageId:id,question:'A red square is visible.',output:{supports:[{text:'<script>literal</script>',frameIndices:[0,99]}],contradictions:[],questions:[],unclear:[],confidence:.8}});await flush();
  const result=f.review('Result'),row=result.children.find(n=>n.children.some(x=>x.tag==='button'));
  assert.equal(row.children[0].textContent,'<script>literal</script>');assert.equal(row.children.filter(n=>n.tag==='button').length,1);
  await row.children.find(n=>n.tag==='button').fire('click');const image=f.el('Media').querySelectorAll('img')[0];assert(image.scrolled&&image.focused);
  assert.match(f.review('Status').textContent,/완료/);assert.equal(f.review('Execute').disabled,false);
});
test('V450-U01 disabled, read-only, missing frames, byte boundaries cannot submit',async()=>{
  for(const [settings,frames] of [[listData({enabled:false}),[{}]],[listData({canExecute:false}),[{}]],[listData(),[]]]){
    const f=fixture(),data=detail();data.manifest.frames=frames;await openReview(f,data,settings);await input(f);await f.review('Execute').fire('click');assert(f.review('Execute').disabled);assert.equal(f.pending.length,0);
  }
  const f=fixture();await openReview(f);for(const text of ['', '   ','a'.repeat(513),'가'.repeat(171),'https://private.invalid','line\nbreak']){await input(f,text);assert(f.review('Execute').disabled);await f.review('Execute').fire('click');assert.equal(f.pending.length,0);}
  await input(f,'가'.repeat(170)+'aa');assert.equal(f.review('Execute').disabled,false);
  assert.equal(f.review('Provider'),undefined);assert.equal(f.review('TransferConsent'),undefined);assert.equal(f.review('ExternalNotice'),undefined);
});
test('V450-U01 API errors use safe messages; disabled/forbidden block execution and transient failures allow retry',async()=>{
  for(const [status,error,pattern] of [[503,'review-disabled',/비활성/],[503,'review-queue-full',/대기열/],[503,'review-tls-failed',/보안 연결/],[503,'review-provider-auth',/인증/],[503,'review-provider-rate-limit',/한도/],[403,'review-forbidden',/권한/],[400,'review-invalid-input',/질문/],[410,'unknown',/찾을 수/]]){
    const f=fixture();await openReview(f);await input(f);const submit=f.review('Execute').fire('click');await flush();
    f.answer(f.pending.shift(),{error,raw:'Bearer private https://private.invalid'},status);await submit;
    assert.match(f.review('Status').textContent,pattern);assert.doesNotMatch(f.review('Status').textContent,/Bearer|https|unknown/);assert.equal(f.review('Execute').disabled,error==='review-disabled'||status===403);assert.equal(f.timers.size,0);
  }
});
test('V450-U01 cancel aborts pending poll, admits one DELETE and suppresses its late running response',async()=>{
  const f=fixture();await openReview(f);await input(f);const submit=f.review('Execute').fire('click');await flush();f.answer(f.pending.shift(),job(),202);await submit;
  const poll=f.tick();await flush();const old=f.pending.shift();const cancel=f.review('Cancel').fire('click');await flush();await f.review('Cancel').fire('click');assert(old.options.signal.aborted);assert.equal(f.pending.length,1);
  const request=f.pending.shift();assert.equal(request.options.method,'DELETE');f.answer(request,job('cancelled',{error:'review-cancelled',canCancel:false}));await cancel;
  f.answer(old,job());await poll;assert.match(f.review('Status').textContent,/취소/);assert.equal(f.timers.size,0);assert(f.review('Cancel').disabled);
});
test('V450-U01 channel/page exit aborts local requests without cancelling the server job',async()=>{
  for(const page of [false,true]){
    const f=fixture();await openReview(f);await input(f);const status=f.review('Status');const submit=f.review('Execute').fire('click');await flush();const request=f.pending.shift();
    if(page)f.leave();else await f.el('Channel').fire('change');assert(request.options.signal.aborted);f.answer(request,job(),202);await submit;
    assert.equal(f.timers.size,0);assert.equal(f.pending.length,0);assert.equal(f.el('Media').children.length,0);assert.doesNotMatch(status.textContent,/대기 중/);
  }
});
test('V450-U01 existing read-only results render safely and late result/list responses stay detached',async()=>{
  const f=fixture();await openReview(f,detail(),listData({canExecute:false,items:[{id:reviewId,question:'old',provider:'ollama',createdAtMs:1},{id:'https://private.invalid',question:'bad'}]}));
  assert.equal(f.review('Rows').children.length,1);const status=f.review('Status');const result=f.review('Result');const work=f.review('Rows').children[0].fire('click');await flush();const old=f.pending.shift();
  const refresh=f.review('Refresh').fire('click');await flush();const oldList=f.pending.shift();await f.el('Channel').fire('change');assert(old.options.signal.aborted&&oldList.options.signal.aborted);
  f.answer(old,{id:reviewId,packageId:id,question:'late',output:{supports:[],contradictions:[],questions:[],unclear:[],confidence:null}});f.answer(oldList,listData());await work;await refresh;
  assert.equal(result.children.length,0);assert.match(status.textContent,/실행 권한/);assert.equal(f.el('Media').children.length,0);
});
test('V450-U01 failed jobs stop polling; unknown progress stays locked until an explicit recheck',async()=>{
  for(const error of ['review-timeout','review-invalid-output']){
    const f=fixture();await openReview(f);await input(f);const submit=f.review('Execute').fire('click');await flush();f.answer(f.pending.shift(),job(),202);await submit;
    const poll=f.tick();await flush();f.answer(f.pending.shift(),job('failed',{error,canCancel:false}));await poll;
    assert.match(f.review('Status').textContent,error==='review-timeout'?/제한 시간/:/검증/);assert.equal(f.timers.size,0);assert.equal(f.review('Execute').disabled,false);
  }
  const f=fixture();await openReview(f);await input(f);const submit=f.review('Execute').fire('click');await flush();f.answer(f.pending.shift(),job(),202);await submit;
  const poll=f.tick();await flush();f.answer(f.pending.shift(),{error:'unknown',raw:'private'},503);await poll;
  assert(f.review('Execute').disabled);assert.equal(f.timers.size,0);assert.match(f.review('Status').textContent,/다시 확인/);
  const refresh=f.review('Refresh').fire('click');await flush();assert.equal(f.pending.length,2);
  const requests=f.pending.splice(0);f.answer(requests.find(r=>r.url.includes('?')),listData());f.answer(requests.find(r=>r.url.includes('va-review-jobs')),job('cancelled',{error:'review-cancelled',canCancel:false}));await refresh;await flush();
  assert.equal(f.review('Execute').disabled,false);assert.match(f.review('Status').textContent,/취소/);
});
test('V450-U01 active timer is cleared on page exit and malformed IDs cannot become job URLs',async()=>{
  const f=fixture();await openReview(f);await input(f);const submit=f.review('Execute').fire('click');await flush();f.answer(f.pending.shift(),job(),202);await submit;
  assert.equal(f.timers.size,1);f.leave();assert.equal(f.timers.size,0);assert.equal(f.pending.length,0);
  const bad=fixture();await openReview(bad);await input(bad,'a');const work=bad.review('Execute').fire('click');await flush();bad.answer(bad.pending.shift(),job('running',{id:'https://private.invalid'}),202);await work;
  assert.equal(bad.timers.size,0);assert.equal(bad.pending.length,0);assert.match(bad.review('Status').textContent,/읽지 못/);
});

// V450-U02/R55-F1은 이 진입점을 통해 새 A 상태 관리 코드에도 실행한다.
import '../../test/vms/record_review.test.mjs';

test('retiring access stops outstanding evidence frame loads and review polling',async()=>{
  const f=fixture(); const data=detail(); data.manifest.assets=[{contentType:'image/png'},{contentType:'image/png'}];
  await openReview(f,data); const images=f.el('Media').querySelectorAll('img');
  assert.equal(images.length,2); assert.ok(images[0].src); assert.ok(!images[1].src);
  f.retire(); await images[0].fire('load');
  assert.ok(!images[1].src); assert.equal(f.el('Media').children.length,0); assert.equal(f.timers.size,0);
});

test('VMS-EVIDENCE mismatched readback cannot mount provenance, files or review',async()=>{
  for(const patch of [{hitId:'other'},{channelId:'2'},{queryKind:'visual'},{references:[{...original,id:'other'}]}]){
    const f=fixture();await flush();
    const button=f.api.button('search',{snapshotId:'s',hitId:'h'},false,{channelId:'1',segmentId:'segment'});
    const work=button.fire('click');await flush();f.answer(f.pending.shift(),summary,201);await flush();
    const data=detail();Object.assign(data.manifest,patch);f.answer(f.pending.shift(),data);await work;
    assert.equal(f.el('Workspace').view.detail,undefined);assert.equal(f.el('Media').children.length,0);
    assert.match(f.el('Status').textContent,/대조/);assert.equal(f.pending.length,0);
  }
});

test('VMS-EVIDENCE read-only and late creation after access ends',async()=>{
  const f=fixture();await flush();const host=f.el('Workspace');
  host.canPreserve=false;
  const denied=f.api.button('search',{hitId:'h'});assert(denied.disabled);
  await denied.fire('click');assert.equal(f.pending.length,0);
  host.canPreserve=true;
  const work=f.api.button('search',{hitId:'h'}).fire('click');await flush();
  const request=f.pending.shift();f.retire();assert(request.options.signal.aborted);
  f.answer(request,summary,201);await work;assert.equal(f.pending.length,0);
  assert.equal(host.view.createStatus,undefined);assert.equal(host.view.detail,undefined);
});

test('VMS-EVIDENCE next page uses the returned cursor and clears the old package selection',async()=>{
  const f=fixture();await flush();f.el('Kind').value='v1';
  const first=f.el('Refresh').fire('click');await flush();
  f.answer(f.pending.shift(),{items:[summary],nextAfter:id});await first;
  const row=f.el('Workspace').view.rows[0];assert.equal(row.id,id);assert(!f.el('Next').disabled);
  await f.el('Next').fire('click');await flush();
  const request=f.pending.shift();assert.equal(request.url,'/ops/api/recordings/evidence?channelId=1&after='+id);
  f.answer(request,{items:[],nextAfter:null});await flush();
  row.open();assert.equal(f.pending.length,0);assert(f.el('Next').disabled);
  assert.equal(f.el('Workspace').view.rows.length,0);
});

test('VMS-EVIDENCE partial package without playable files retains missing and deleted provenance',async()=>{
  const f=fixture();await flush();
  const work=f.api.button('search',{hitId:'h'}).fire('click');await flush();
  f.answer(f.pending.shift(),{...summary,status:'partial',frames:0,assets:0},201);await flush();
  const data=detail();
  Object.assign(data.manifest,{status:'partial',frames:[],assets:[],references:[
    {...original,state:'deleted'},{kind:'frame',id:'segment',state:'missing'}]});
  f.answer(f.pending.shift(),data);await work;
  const view=f.el('Workspace').view;
  assert.equal(view.detail.manifest.references[1].state,'missing');
  assert.equal(view.detail.currentSources[0].state,'deleted');
  assert.match(view.createStatus[1],/Partially preserved/);
  assert.equal(f.el('Media').querySelectorAll('img').length,0);
  f.answer(f.pending.shift(),listData());await flush();
  assert(f.review('Execute').disabled);
});

test('VMS-EVIDENCE preserves late creation identity across selection changes until access ends',async()=>{
  for (const status of [201,503]) {
    const f=fixture();await flush();
    const host=f.el('Workspace');
    const work=f.api.button('search',{hitId:'h'}).fire('click');await flush();
    const request=f.pending.shift();
    f.el('Channel').value='2';await f.el('Channel').fire('change');
    f.answer(request,status===201?summary:{error:'evidence-publication-uncertain',id},status);
    await work;
    assert(host.view.createStatus?.[1].includes(id),'late creation identity lost');
    assert.match(host.view.createStatus[1],status===201?/preserved/i:/before retrying/i);
    assert.equal(f.el('Channel').value,'2');
    assert.equal(host.view.detail,undefined);assert.equal(f.pending.length,0);
    f.retire();assert.equal(host.view.createStatus,undefined);
  }
});

test('검토 언어 왕복은 질문 입력과 기존 기록 원문을 유지하며 추가 요청을 보내지 않는다',async()=>{
  const f=fixture(),question='검토 실행';
  await openReview(f,detail(),listData({items:[{id:reviewId,question,provider:'ollama',createdAtMs:1}]}));
  await input(f,question);
  const section=f.el('Media').querySelectorAll('section').find(n=>n.dataset.reviewHistory==='');
  const field=f.review('Question');
  for(const [english,label] of [[true,'Run review'],[false,'검토 실행']]){
    section.translateLabel(english);
    assert.equal(f.review('Execute').textContent,label);
    assert.equal(f.review('Question'),field);assert.equal(field.value,question);
    assert(f.review('Rows').textContent.endsWith(question));
    assert.equal(f.pending.length,0);
  }
});
