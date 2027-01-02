// 파일 용도: 실제 UI script의 비동기 응답 순서를 제어해 stale 검색/seek 차단을 검증한다.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
const source=fs.readFileSync(new URL('../../src/ingress/product_ui_page_scripts.cpp',import.meta.url),'utf8');
const start=source.indexOf("        if (window.location.pathname === '/ops/events' && document.getElementById('opsSearchForm')) {");
const end=source.indexOf("        if (window.location.pathname === '/ops/events' && document.getElementById('opsVisualForm')) {",start);
assert(start>=0&&end>start);
const script=source.slice(start,end);
class Element {
  constructor(){this.value='';this.checked=false;this.children=[];this.attrs={};this.dataset={};this.events=new Map();this.selectedOptions=[{value:'1'}];this.options=[];this.duration=10;this.readyState=0;this.currentTime=0;this.seeking=false;this.error=null;this.paused=true;}
  addEventListener(name,fn){const list=this.events.get(name)||[];list.push(fn);this.events.set(name,list);}
  dispatchEvent(event){return this.fire(event.type);}
  fire(name){return Promise.all((this.events.get(name)||[]).map(fn=>fn({preventDefault(){}})));}
  setAttribute(name,value){this.attrs[name]=value;}
  getAttribute(name){return this.attrs[name]??null;}
  removeAttribute(name){delete this.attrs[name];}
  set src(value){this.attrs.src=value;this.readyState=0;}
  get src(){return this.attrs.src||'';}
  cloneNode(){const copy=new Element();copy.replaceHook=this.replaceHook;return copy;}
  replaceWith(copy){this.replaceHook(copy);}
  pause(){this.paused=true;}
  load(){}
  append(...values){this.children.push(...values);}
  replaceChildren(...values){this.children=values;this.options=values;}
  querySelectorAll(){return this.children;}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,new Element());elements.get(id).replaceHook=copy=>elements.set(id,copy);return elements.get(id);};
  const pending=[], lifecycle=new EventTarget();
  const context={window:{location:{pathname:'/ops/events'},addEventListener:lifecycle.addEventListener.bind(lifecycle)},document:{getElementById:el,createElement:()=>new Element()},URLSearchParams,Date,Number,BigInt,Error,Event,fetch:url=>new Promise(resolve=>pending.push({url,resolve}))};
  context.evidenceUi=null; // 공통 증거 workspace는 별도 상태 검사에서 검증한다.
  vm.runInNewContext(script,context);
  const answer=(entry,data,status=200)=>entry.resolve({ok:status===200,status,json:async()=>data});
  answer(pending.shift(),{channels:[{channelId:'1'}]});
  el('opsSearchStart').value='2026-09-11T00:00';el('opsSearchEnd').value='2026-09-11T01:00';el('opsSearchLimit').value='20';
  return {el,pending,answer,retire:()=>lifecycle.dispatchEvent(new Event("events-access-ended"))};
}
const hit=id=>({id,channelId:'1',kind:'recording',startTimeNs:'1789084800000000000',endTimeNs:'1789084801000000000',playable:true,selectionReason:'original'});
const page=(id,items)=>({appliedQuery:{channelIds:['1'],startTimeMs:1000,endTimeMs:2000,limit:20,includeUnplaced:false,object:[],track:[],event:[],zone:[],rule:[],behaviour:[]},searchBasis:{snapshotId:id},snapshotId:id,items,knownCount:items.length,unplacedCount:0,nextCursor:null});
test('late search response cannot replace newer query or revive invalidated results',async()=>{
  const {el,pending,answer}=fixture();await flush();
  await el('opsSearchForm').fire('submit');const old=pending.shift();
  el('opsSearchObject').value='person';await el('opsSearchForm').fire('input');
  await el('opsSearchForm').fire('submit');const current=pending.shift();
  answer(current,page('new',[hit('new-hit')]));await flush();
  answer(old,page('old',[hit('old-hit')]));await flush();
  assert.equal(el('opsSearchRows').children[0].dataset.hit,'new-hit');
  await el('opsSearchForm').fire('input');assert.equal(el('opsSearchRows').children.length,0);assert.equal(el('opsSearchPlayer').src,'');
});
test('late seek and metadata cannot move a newer selected file',async()=>{
  const {el,pending,answer}=fixture();await flush();await el('opsSearchForm').fire('submit');answer(pending.shift(),page('s',[hit('a'),hit('b')]));await flush();
  const a=el('opsSearchRows').children[0].fire('click');const older=pending.shift();
  const b=el('opsSearchRows').children[1].fire('click');const newer=pending.shift();
  answer(newer,{playable:true,playbackUrl:'/ops/api/recordings/media/b',seekAvailable:true,targetSeconds:4,frameDurationSeconds:1/30});await b;
  answer(older,{playable:true,playbackUrl:'/ops/api/recordings/media/a',seekAvailable:true,targetSeconds:8,frameDurationSeconds:1/30});await a;
  assert.equal(el('opsSearchPlayer').src,'/ops/api/recordings/media/b');el('opsSearchPlayer').readyState=4;
  await el('opsSearchPlayer').fire('loadedmetadata');assert.equal(el('opsSearchPlayer').currentTime,4);
  await el('opsSearchForm').fire('input');el('opsSearchPlayer').currentTime=0;await el('opsSearchPlayer').fire('loadedmetadata');assert.equal(el('opsSearchPlayer').currentTime,0);assert.equal(el('opsSearchPlayer').src,'');
});
test('expired snapshot asks for new search and never loads a file',async()=>{
  const {el,pending,answer}=fixture();await flush();await el('opsSearchForm').fire('submit');answer(pending.shift(),page('s',[hit('a')]));await flush();
  const selected=el('opsSearchRows').children[0].fire('click');answer(pending.shift(),{},410);await selected;
  assert.match(el('opsSearchPlayback').textContent,/만료/);assert.equal(el('opsSearchPlayer').src,'');
});

test('setting currentTime is seeking, only current media completion succeeds',async()=>{
  const {el,pending,answer}=fixture();await flush();await el('opsSearchForm').fire('submit');answer(pending.shift(),page('s',[hit('a')]));await flush();
  const selected=el('opsSearchRows').children[0].fire('click');
  answer(pending.shift(),{playable:true,playbackUrl:'/ops/api/recordings/media/a',seekAvailable:true,targetSeconds:4,frameDurationSeconds:1/30});await selected;
  const player=el('opsSearchPlayer');player.readyState=4;player.seeking=true;
  await player.fire('loadedmetadata');assert.match(el('opsSearchPlayback').textContent,/탐색 중/);
  player.seeking=false;await player.fire('seeked');assert.match(el('opsSearchPlayback').textContent,/이동했습니다/);
});

async function selectedFixture(target=4,available=true){
  const f=fixture();await flush();await f.el('opsSearchForm').fire('submit');f.answer(f.pending.shift(),page('s',[hit('a'),hit('b')]));await flush();
  f.choose=async(index,seconds=target,seekAvailable=available)=>{const task=f.el('opsSearchRows').children[index].fire('click');f.answer(f.pending.shift(),{playable:true,playbackUrl:'/ops/api/recordings/media/same',seekAvailable,targetSeconds:seconds,frameDurationSeconds:1/30});await task;return f.el('opsSearchPlayer');};
  return f;
}
test('same URL new selection rejects old metadata seeked and error events',async()=>{
  const f=await selectedFixture();const old=await f.choose(0);old.readyState=4;old.seeking=true;await old.fire('loadedmetadata');
  const current=await f.choose(1,6);assert.notEqual(old,current);current.readyState=4;current.seeking=true;await current.fire('loadedmetadata');
  old.currentTime=4;old.seeking=false;old.error={code:3};await old.fire('loadedmetadata');await old.fire('seeked');await old.fire('error');
  assert.equal(current.currentTime,6);assert.match(f.el('opsSearchPlayback').textContent,/탐색 중/);
  current.seeking=false;await current.fire('seeked');assert.match(f.el('opsSearchPlayback').textContent,/이동했습니다/);
  await f.el('opsSearchForm').fire('input');const text=f.el('opsSearchPlayback').textContent;
  current.error={code:3};await current.fire('seeked');await current.fire('error');assert.equal(f.el('opsSearchPlayback').textContent,text);
});
test('completion requires data, no pending seek, no media error, and target within frame tolerance',async()=>{
  const f=await selectedFixture();const p=await f.choose(0);p.readyState=1;p.seeking=true;await p.fire('loadedmetadata');
  await p.fire('seeked');assert.match(f.el('opsSearchPlayback').textContent,/탐색 중/);
  p.readyState=4;p.seeking=false;p.currentTime=3;await p.fire('seeked');assert.match(f.el('opsSearchPlayback').textContent,/완료하지 못/);
});
test('same current position waits for current data without needing seeked',async()=>{
  const f=await selectedFixture();const p=await f.choose(0,0);p.readyState=1;await p.fire('loadedmetadata');assert.match(f.el('opsSearchPlayback').textContent,/탐색 중/);
  p.readyState=2;await p.fire('loadeddata');assert.match(f.el('opsSearchPlayback').textContent,/이동했습니다/);
});
test('bounds invalid response unsupported position and media failure remain distinct',async()=>{
  const f=await selectedFixture();let p=await f.choose(0,11);p.readyState=4;await p.fire('loadedmetadata');assert.match(f.el('opsSearchPlayback').textContent,/범위/);
  p=await f.choose(0,-1);assert.match(f.el('opsSearchPlayback').textContent,/올바르지/);assert.equal(p.src,'');
  p=await f.choose(0,0,false);p.readyState=4;await p.fire('loadedmetadata');assert.match(f.el('opsSearchPlayback').textContent,/파일 시작/);
  p.error={code:3};await p.fire('error');assert.match(f.el('opsSearchPlayback').textContent,/읽지 못/);
});
test('incomplete evidence is not empty success',async()=>{
  const f=fixture();await flush();await f.el('opsSearchForm').fire('submit');f.answer(f.pending.shift(),{error:'search-event-evidence-incomplete'},503);await flush();
  assert.match(f.el('opsSearchStatus').textContent,/근거가 부족/);assert.doesNotMatch(f.el('opsSearchStatus').textContent,/일치하는 결과가 없/);assert.equal(f.el('opsSearchRows').children.length,0);
});

test('seeked before current data stays pending until loadeddata',async()=>{
  const f=await selectedFixture();const p=await f.choose(0);p.readyState=1;await p.fire('loadedmetadata');
  p.seeking=false;await p.fire('seeked');assert.match(f.el('opsSearchPlayback').textContent,/탐색 중/);
  p.readyState=2;await p.fire('loadeddata');assert.match(f.el('opsSearchPlayback').textContent,/이동했습니다/);
});

test('restart MAC error400 and same-pool expiry410 clear results with distinct guidance',async()=>{
  for(const [status,error,message] of [[400,'search-invalid-cursor','검색 조건이 올바르지 않습니다.'],[410,'search-snapshot-expired','검색이 만료됐습니다. 다시 검색하세요.']]){
    const {el,pending,answer}=fixture();await flush();await el('opsSearchForm').fire('submit');answer(pending.shift(),{...page('old',[hit('a')]),nextCursor:'old-cursor'});await flush();
    el('opsSearchPlayer').src='/ops/api/recordings/media/a';
    const next=el('opsSearchNext').fire('click');answer(pending.shift(),{error},status);await next;await flush();
    assert.equal(el('opsSearchStatus').textContent,message);assert.equal(el('opsSearchRows').children.length,0);assert.equal(el('opsSearchPlayer').src,'');assert(el('opsSearchPlayer').paused);
    await el('opsSearchForm').fire('submit');const fresh=pending.shift();assert(!new URLSearchParams(fresh.url.split('?')[1]).has('cursor'));answer(fresh,{...page('new',[hit('b')]),nextCursor:'new-cursor'});await flush();
    const resume=el('opsSearchNext').fire('click');const request=pending.shift();assert.equal(new URLSearchParams(request.url.split('?')[1]).get('cursor'),'new-cursor');answer(request,page('new',[hit('c')]));await resume;await flush();assert.equal(el('opsSearchRows').children[0].dataset.hit,'c');
  }
});

test('explicit copy preserves visual filters and structured changes invalidate cursor and applied snapshot',async()=>{
  const f=fixture();await flush();const e=f.el;
  e('opsVisualChannels').options=[{value:'1',selected:false}];e('opsVisualText').value='red';e('opsVisualThreshold').value='.2';e('opsVisualLimit').value='10';
  let changes=0;e('opsVisualForm').addEventListener('input',()=>++changes);
  await e('opsSearchToVisual').fire('click');assert.equal(changes,1);assert.equal(e('opsVisualStart').value,e('opsSearchStart').value);assert.equal(e('opsVisualText').value,'red');assert.equal(e('opsVisualThreshold').value,'.2');assert.equal(e('opsVisualLimit').value,'10');
  await e('opsSearchForm').fire('submit');f.answer(f.pending.shift(),{...page('owned',[hit('h')]),nextCursor:'old-cursor'});await flush();assert.match(e('opsSearchApplied').textContent,/owned/);
  await e('opsSearchForm').fire('input');assert.equal(e('opsSearchApplied').textContent,'');assert.equal(e('opsSearchNext').disabled,true);await e('opsSearchNext').fire('click');assert.equal(f.pending.length,0);
});

test('권한 거부 직후 이전 결과를 비우고 현재 허용된 채널만 다시 표시한다', async () => {
  for (const status of [401, 403]) {
    const { el, pending, answer } = fixture();
    await flush();
    await el('opsSearchForm').fire('submit');
    answer(pending.shift(), { ...page('previous', [hit('previous-hit')]), nextCursor: 'previous-page' });
    await flush();
    const denied = el('opsSearchRows').children[0].fire('click');
    answer(pending.shift(), {}, status);
    await denied;
    assert.equal(el('opsSearchRows').children.length, 0);
    assert.equal(el('opsSearchApplied').textContent, '');
    assert.equal(el('opsSearchNext').disabled, true);
    assert.equal(el('opsSearchChannels').options.length, 0);
    assert.equal(el('opsSearchPlayer').src, '');
    assert.match(el('opsSearchStatus').textContent, /권한/);
    assert.match(el('opsSearchPlayback').textContent, /권한/);
    const refresh = pending.shift();
    assert.equal(refresh.url, '/ops/api/recordings/status');
    if (status === 403) answer(refresh, { channels: [{ channelId: '2' }] });
    else answer(refresh, {}, 401);
    await flush();
    assert.deepEqual(el('opsSearchChannels').options.map(channel => channel.value), status === 403 ? ['2'] : []);
    assert.equal(pending.length, 0);
  }
});

test('retiring access invalidates the snapshot and a pending recording selection',async()=>{
  const f=await selectedFixture(); const work=f.el('opsSearchRows').children[0].fire('click');
  const pending=f.pending.shift(); f.retire();
  f.answer(pending,{playable:true,seekAvailable:true,playbackUrl:'/ops/api/recordings/media/a',targetSeconds:0,frameDurationSeconds:1/30});
  await work; assert.equal(f.el('opsSearchPlayer').src,''); assert.equal(f.el('opsSearchRows').children.length,0);
  assert.equal(f.el('opsSearchNext').disabled,true);
});

// 실제 문서 진입점에서 권한 회수·일반 쓰기 거부 및 모든 이전 media 수명을 구분한다.
test('access retirement clears media and offers the localized current path after a language change',async()=>{
  const begin=source.indexOf('function bindEventsAccess()');
  const end=source.indexOf("const requiresRecordingAccess = ",begin);
  assert.ok(begin>=0&&end>begin);
  const shared=fs.readFileSync(new URL('../../src/ingress/product_ui_js.cpp',import.meta.url),'utf8');
  const login=fs.readFileSync(new URL('../../frontend/src/login-ended.ts',import.meta.url),'utf8');
  const ko=['접근 권한이 변경되었거나 확인할 수 없습니다.','현재 권한으로 다시 열기'];
  const en=['Access changed or could not be verified.','Reopen with current permissions'];
  // 공통 번역과 문서 폐기 시 즉시 표시하는 안내를 같은 기대값에 대조한다.
  ko.forEach((label,i)=>assert(shared.includes(`'${label}': '${en[i]}'`)));
  for (const route of ['/ops/events','/ops/search','/ops/recordings','/ops/vlm']) {
    for (const [reason,lang] of [['recording channel forbidden','ko'],['recording-channel-forbidden','en'],
      ['logout','ko'],['logout','en-US']]) {
      class Media extends Element {
        constructor(){super();this.src='/private-test-frame';this.setAttribute('poster','still');this.srcObject={};this.loads=0;}
        load(){this.loads++;}
      }
      const media=Array.from({length:4},()=>new Media()),doc=new EventTarget(),win=new EventTarget();
      const body=new Element();body.append(new Element());let retired=0,signal;
      const loc=new URL(route+'?selected=previous#detail','https://example.invalid');
      const redirects=[];loc.replace=url=>redirects.push(url);
      Object.assign(doc,{documentElement:{lang:lang==='ko'?'en':'ko'},getElementById:()=>null,body,querySelectorAll:()=>media,createElement:tag=>Object.assign(new Element(),{tag,focus(){doc.activeElement=this;}})});
      Object.assign(win,{location:loc,setInterval:()=>1,clearInterval:()=>{},fetch:async(url,options)=>{
        if(url==='/auth/whoami')return Response.json({authenticated:true,role:'operator',username:'test',scopes:['ops:read','source:read:1']});
        if(url.endsWith('/write')) return Response.json({error:'ops-write-required'},{status:403});
        if(url.endsWith('/status')){signal=options.signal;return Response.json({channels:[{channelId:'1'}]});}
        return Response.json({error:reason},{status:reason==='logout'?401:403});
      }});
      win.addEventListener('events-access-ended',()=>retired++);
      vm.runInNewContext(source.slice(begin,end)+'\nbindEventsAccess();',{window:win,document:doc,HTMLMediaElement:Media,HTMLImageElement:Element,Event,AbortController,AbortSignal,Request,URL,DOMException});
      await win.fetch('/ops/api/recordings/status');assert.equal((await win.fetch('/ops/api/write')).status,403);
      doc.documentElement.lang=lang;
      assert.equal(retired,0);await assert.rejects(win.fetch('/ops/api/recordings/timeline'),{name:'AbortError'});
      assert.equal(retired,1);assert.equal(signal.aborted,true);
      assert.equal(body.children.length,1);
      const notice=body.children[0];
      if(reason==='logout'&&['/ops/search','/ops/recordings'].includes(route)){
        assert.equal(notice.tag,'vms-login-ended');
        vm.runInNewContext(login.slice(login.indexOf('function showLogin()'))+'\nshowLogin();',{document:doc,location:loc});
        const [heading,button]=body.children[0].children;
        assert.equal(heading.attrs.role,'alert');
        assert.equal(heading.textContent,lang==='ko'?'로그인이 끝났습니다.':'Your session has ended.');
        assert.equal(button.textContent,lang==='ko'?'다시 로그인':'Sign in again');
        assert.equal(doc.activeElement,button);
        await button.fire('click');
        assert.deepEqual(redirects,['/login']);
      }else{
        const [warning,label]=lang==='ko'?ko:en;
        assert.equal(notice.attrs.role,'alert');
        assert.equal(notice.textContent,warning+' ');
        assert.equal(notice.children.length,1);
        assert.equal(notice.children[0].href,route);
        assert.equal(notice.children[0].textContent,label);
        assert.deepEqual(redirects,reason==='logout'?[]:[route+'?access=changed']);
      }
      for(const node of media){assert.ok(node.paused);assert.equal(node.src,'');assert.equal(node.srcObject,null);assert.equal(node.getAttribute('poster'),null);assert.equal(node.loads,1);}
      await assert.rejects(win.fetch('/ops/api/recordings/status'),{name:'AbortError'});
      assert.equal(retired,1);
    }
  }
});

// 새 거부를 판단하는 whoami는 거부 이전에 시작된 focus 조회를 재사용하지 않는다.
test('an older focus check cannot authorize a newer ambiguous denial',async()=>{
  const start=source.indexOf('function bindEventsAccess()');
  const end=source.indexOf("const requiresRecordingAccess = ",start);
  for(const entry of ['fetch','media-error','play']) {
  const win=new EventTarget(),doc=new EventTarget(),queries=[];
  const location=new URL('https://example.invalid/ops/events');let reloads=0;location.replace=()=>reloads++;
  Object.assign(doc,{documentElement:{lang:'ko'},getElementById:()=>null,body:new Element(),querySelectorAll:()=>[],createElement:()=>new Element()});
  Object.assign(win,{location,fetch:url=>url==='/auth/whoami'?new Promise(resolve=>queries.push(resolve)):Promise.resolve(Response.json({error:'review-forbidden'},{status:403}))});
  const who=c=>Response.json({authenticated:true,username:'operator',role:'operator',scopes:['ops:read','source:read:'+c]});
  vm.runInNewContext(source.slice(start,end)+'\nbindEventsAccess();',{window:win,document:doc,HTMLMediaElement:Element,HTMLImageElement:Element,Event,Request,URL,AbortController,AbortSignal,DOMException});
  queries.shift()(who('1'));await flush();win.dispatchEvent(new Event('focus'));
  const old=queries.shift();let pending;
  if(entry==='fetch')pending=win.fetch('/ops/api/recordings/va-reviews');
  else {
    const e=new Event(entry==='play'?'play':'error');if(entry==='media-error')Object.defineProperty(e,'target',{value:new Element()});
    doc.dispatchEvent(e);
  }
  await flush();await flush();assert.equal(queries.length,1);queries.shift()(who('2'));
  if(pending)await assert.rejects(pending,{name:'AbortError'});old(who('1'));await flush();assert.equal(reloads,1);
  }
});
