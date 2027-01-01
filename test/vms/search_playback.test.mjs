// 파일 용도: 선택과 다른 파일, 늦은 미디어 이벤트와 검증되지 않은 위치를 성공에서 배제한다.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { verifyProductShutdown } from './product_shutdown.mjs';
import { assertDetailBounds, observeExpiry, observeSeekBody } from './search_detail_browser.mjs';
import { attachVideo, hitQuery, resolveTarget } from '../../frontend/src/search-playback.ts';

const prefix = '/ops/api/recordings/media/';
const hit = { id: 'observation', channelId: 'one', segmentId: 'source', playbackUrl: prefix + 'event', selectionReason: 'event-priority' };
const answer = { hitId: hit.id, playable: true, playbackUrl: prefix + 'source', seekAvailable: true, targetSeconds: 2, frameDurationSeconds: 1/32 };
const target = { url: answer.playbackUrl, original: true, seconds: 2, tolerance: 1/32 };

test('원래 조건을 바꾸지 않고 구조화 snapshot과 장면 채널을 구분한다', () => {
  const batch = { params: new URLSearchParams('snapshotId=a&track=b') };
  assert.equal(hitQuery(batch, hit, false).toString(), 'snapshotId=a&track=b&hitId=observation');
  assert.equal(hitQuery(batch, hit, true).toString(), 'channelId=one&hitId=observation');
  assert.equal(batch.params.toString(), 'snapshotId=a&track=b');
});

test('이벤트 우선, 원본 대체, 명시한 원본, 장면 원본을 구별한다', () => {
  const event = { ...answer, playbackUrl: hit.playbackUrl };
  assert.deepEqual(resolveTarget(hit, false, true, answer), target);
  assert.deepEqual(resolveTarget(hit, false, false, answer), target);
  assert.equal(resolveTarget(hit, false, false, event).original, false);
  assert.throws(() => resolveTarget(hit, false, true, event));
  assert.equal(resolveTarget(hit, true, true, event).original, true);
  assert.throws(() => resolveTarget(hit, true, true, answer));
  assert.equal(resolveTarget(hit, false, true, { ...answer, playable: false }), null);
  assert.equal(resolveTarget(hit, false, true, { ...answer, seekAvailable: false }).seconds, null);
  assert.throws(() => resolveTarget(hit, true, true, { ...event, seekAvailable: false }));
});

test('다른 결과와 잘못된 주소·시각은 재생 전에 거부한다', () => {
  for (const change of [{ hitId: 'other' }, { targetSeconds: -1 }, { targetSeconds: Infinity },
    { frameDurationSeconds: 0 }, { frameDurationSeconds: null }, { seekAvailable: 1 }]) {
    assert.throws(() => resolveTarget(hit, false, true, { ...answer, ...change }));
  }
  for (const url of ['//example.invalid/x', prefix + '..', prefix + '.', prefix + 'a/b', prefix + '%2e', prefix + 'a?q']) {
    assert.throws(() => resolveTarget({ ...hit, playbackUrl: url }, true, true, { ...answer, playbackUrl: url }));
  }
});

class Video extends EventTarget {
  readyState = 0; currentTime = 0; duration = 5; seeking = false; paused = false; loads = 0;
  pause() { this.paused = true; }
  removeAttribute(key) { delete this[key]; }
  load() { this.loads++; }
  emit(type) { this.dispatchEvent(new Event(type)); }
}

test('실제 이동과 데이터가 모두 필요하며 반환 뒤 늦은 이벤트는 무시한다', () => {
  const v = new Video(), phases = [];
  const close = attachVideo(v, target, phase => phases.push(phase));
  v.emit('seeked'); v.emit('loadedmetadata');
  assert.equal(v.currentTime, 2);
  v.readyState = 2; v.emit('loadeddata');
  assert.deepEqual(phases, []);
  v.seeking = true; v.emit('seeked');
  assert.deepEqual(phases, []);
  v.seeking = false; v.currentTime += 1/32; v.emit('canplay');
  assert.deepEqual(phases, ['exact']);
  v.emit('error');
  close(); v.emit('error'); v.emit('seeked');
  assert.deepEqual(phases, ['exact', 'failed']);
  assert(v.paused && !v.src && v.loads === 2);
});

test('파일 시작, 첫 프레임, 범위 밖과 한 프레임 초과를 구분한다', () => {
  for (const [seconds, actual, expected] of [[null, 0, 'start'], [0, 0, 'exact'], [5, 5, 'failed'], [2, 2.04, 'failed']]) {
    const v = new Video(), phases = [];
    const close = attachVideo(v, { ...target, seconds }, phase => phases.push(phase));
    v.emit('loadedmetadata'); v.currentTime = actual; v.readyState = 2;
    v.emit('seeked'); v.emit('loadeddata');
    assert.deepEqual(phases, [expected]);
    close();
  }
});

const seekUrl = 'http://127.0.0.1:1/ops/api/recordings/search/seek?snapshotId=fixture&hitId=observation&originalOnly=1';
const expiryBytes = Buffer.from('{"error":"search-snapshot-expired"}\n');

function expiryFixture({terminal='requestfinished', afterHeaders=false, body=async()=>expiryBytes, url=seekUrl}={}) {
  const page = new EventEmitter();
  page.url=()=>seekUrl;
  page.mainFrame=()=>page;
  const request = {method:()=> 'GET',frame:()=>page,resourceType:()=>'fetch',url:()=>url,redirectedFrom:()=>null,redirectedTo:()=>null};
  page.waitForResponse = async predicate => {
    const response = {url:()=>url, status:()=>410, request:()=>request, body};
    page.emit('request',request);
    assert(predicate(response));
    if (terminal && afterHeaders) setImmediate(()=>page.emit(terminal,request));
    else if (terminal) page.emit(terminal,request);
    return response;
  };
  const stages = [];
  const record = (stage,fields) => stages.push({stage,...fields});
  const run = () => observeExpiry(page,seekUrl,async()=>{
    page.emit('requestfinished',{method:request.method});
    record('dom',{state:'expired'});
    record('returned',{removed:true,paused:true,noSource:true});
    return 'page';
  },async()=>{
    record('requery',{state:'observed'});
    record('logout',{status:401});
    return 'recovery';
  },record,20);
  return {page,stages,run};
}

test('동일 410 응답의 수신 바이트와 만료 의미를 확인한 뒤 복구까지 판정한다', {timeout:1000}, async () => {
  for (const afterHeaders of [false,true]) {
    const {page,stages,run} = expiryFixture({afterHeaders});
    const [response,ui,recovery] = await run();
    assert.deepEqual({status:response.status,request:response.request,error:response.error},
      {status:410,request:seekUrl,error:'search-snapshot-expired'});
    assert.equal(ui,'page');
    assert.equal(recovery,'recovery');
    const body = stages.find(({stage})=>stage==='body');
    assert.equal(body.state,'received');
    assert.equal(body.transport,'finished');
    assert.deepEqual(Buffer.from(body.base64,'base64'),expiryBytes);
    assert.equal(body.bodySha256,response.bodySha256);
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('종료가 없거나 본문 판독이 멈춘 410에서 독립 관측을 보존하고 실패한다', {timeout:1000}, async () => {
  for (const terminal of [null,'requestfinished']) {
    let bodyReads = 0;
    const {page,stages,run} = expiryFixture({terminal,body:()=>{ bodyReads++; return new Promise(()=>{}); }});
    await assert.rejects(run(),/response body: incomplete/);
    assert.equal(bodyReads,terminal ? 1 : 0);
    const names = stages.map(({stage})=>stage);
    assert(names.indexOf('dom') < names.indexOf('body'));
    assert(names.indexOf('returned') < names.indexOf('body'));
    assert.deepEqual(names.slice(-2),['requery','logout']);
    assert.deepEqual(stages.find(({stage})=>stage==='body'),
      {stage:'body',state:'incomplete',transport:terminal ? 'finished' : 'pending'});
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('만료 화면과 응답 종료가 모두 없을 때에도 재조회와 로그아웃을 시도한다', {timeout:1000},async()=>{
  const {page}=expiryFixture({terminal:null});
  const records=[];
  await assert.rejects(observeExpiry(page,seekUrl,async()=>new Promise(()=>{}),async()=>{
    records.push('requery','logout');
  },stage=>records.push(stage),20),error=>error instanceof AggregateError &&
    error.errors.length===2 && /response body: incomplete/.test(error.errors[0].message) &&
    /page: incomplete/.test(error.errors[1].message));
  assert.deepEqual(records.slice(-2),['requery','logout']);
  assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
});

test('같은 410의 다른 의미, 잘못된 본문과 요청, 전송 실패를 다시 거부한다', {timeout:1000}, async () => {
  for (const [change,expected,state] of [
    [{body:async()=>Buffer.from('{"error":"search-hit-unavailable"}')},/search-snapshot-expired/,'received'],
    [{body:async()=>Buffer.from('{"error":')},SyntaxError,'received'],
    [{url:seekUrl.replace('hitId=observation','hitId=other')},/hitId=observation/,undefined],
    [{terminal:'requestfailed'},/response body: request-failed/,'request-failed'],
    [{body:async()=>{ throw Error('body unavailable'); }},/response body: read-failed/,'read-failed'],
  ]) {
    const {page,stages,run} = expiryFixture(change);
    await assert.rejects(run(),expected);
    assert.deepEqual(stages.slice(-2).map(({stage})=>stage),['requery','logout']);
    assert.equal(stages.find(({stage})=>stage==='body')?.state,state);
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('첫 신호의 기한과 실제 종료를 함께 판정한다', () => {
  const result = {
    status:'PASS', serverExit:{exitCode:0, signalCode:null, stopError:null},
    shutdown:{truncated:false, events:[{signal:15, ns:100}, {signal:15, ns:200},
      {stage:'storage-finish', edge:'end', ns:5_000_000_099}]},
  };
  verifyProductShutdown(result);
  for (const serverExit of [{exitCode:1}, {exitCode:null}, {signalCode:'SIGKILL'}, {stopError:'forced-termination'}]) {
    assert.throws(() => verifyProductShutdown({...result, serverExit:{...result.serverExit,...serverExit}}));
  }
  assert.throws(() => verifyProductShutdown({...result,status:'FAIL'}));
  assert.throws(() => verifyProductShutdown({...result,shutdown:{...result.shutdown,truncated:true}}));
  result.shutdown.events[2].ns++;
  assert.throws(() => verifyProductShutdown(result));
  result.shutdown.events.pop();
  assert.throws(() => verifyProductShutdown(result));
});

test('a single seek response is consumed without replacing the reply or refetching',async()=>{
  const url='http://localhost/seek?snapshot=1';
  const bodies=[],calls=[];
  const original=async input=>{
    const href=new URL(input,url).href;
    calls.push(href);
    return {url:href,status:410,clone:()=>({arrayBuffer:async()=>bodies.push(href)})};
  };
  const {runInNewContext}=await import('node:vm');
  const window={fetch:original,location:{href:url}};
  const restore=runInNewContext('('+observeSeekBody.toString()+')(url)',{window,url,URL});
  try{
    assert.equal((await window.fetch('/seek?snapshot=1')).url,url);
    await window.fetch('/seek?snapshot=2');
    await window.fetch(url,{method:'POST'});
    assert.deepEqual(bodies,[url]);
    assert.equal(calls.length,3);
  }finally{restore();}
  assert.equal(window.fetch,original);
});

test('자동 색인과 같은 주소의 수동 조회는 요청 객체와 실제 표시 세대 및 표본이 일치해야 한다',async()=>{
  const {openRecordingSearch,refreshVisualIndex}=await import('./search_detail_browser.mjs');
  const url='http://127.0.0.1:9000/ops/search',statusUrl=url.replace('/search','/api/recordings/visual-search/status');
  async function run(edit=()=>{},reverse=false){
    const page=new EventEmitter(),frame={},make=()=>({frame:()=>frame,method:()=>'GET',resourceType:()=>'fetch',
      url:()=>statusUrl,redirectedFrom:()=>null,redirectedTo:()=>null});
    const automatic=make(),manual=make(),stage={coverage:'Instance run-a · Generation 4 · Published 10\n9001 · Samples / unknown time 4 / 0 · UTC — – —',
      channels:['9001'],body:{channels:[{channelId:'9001'}],searchAvailable:true,index:{instanceId:'run-a',generation:4,
        channels:[{channelId:'9001',indexedFrames:4,unknownTimeFrames:0}]}}};
    edit(stage,manual);
    const requested=Promise.withResolvers(),loaded=Promise.withResolvers();
    let visual=false;
    Object.assign(page,{url:()=>url,mainFrame:()=>frame,waitForRequest:async filter=>{
      const request=await requested.promise;assert(filter(request));return request;
    },goto:async()=>{page.emit('request',automatic);requested.resolve(automatic);return {status:()=>200,url:()=>url};},
    waitForResponse:async predicate=>{
      await loaded.promise;
      const ordered=reverse?[manual,automatic]:[automatic,manual];
      return ordered.map(r=>({request:()=>r,status:()=>200,url:r.url,json:async()=>r===manual?stage.body:null})).find(predicate);
    },locator:selector=>({
      isVisible:async()=>{assert.equal(selector,'#opsVisualRefresh');return visual;},
      click:async()=>{if(selector==='a[href="#opsVisualTitle"]:visible'){visual=true;return;}
        assert(visual);assert.equal(selector,'#opsVisualRefresh');page.emit('request',manual);
        if(stage.duplicate)page.emit('request',make());loaded.resolve();},
      waitFor:async()=>assert.equal(selector,'#opsVisualCoverage'),textContent:async()=>stage.coverage,
      evaluateAll:fn=>fn(stage.channels.map(value=>({value})))
    })});
    await openRecordingSearch(page,url);
    try{assert.equal(await refreshVisualIndex(page),stage.body);}
    finally{assert.equal(page.listenerCount('request'),0);}
  }
  for(const reverse of [true,false]){
    await run(undefined,reverse);
    for(const edit of [s=>s.duplicate=true,s=>s.body.index.generation=5,s=>s.body.index.channels[0].indexedFrames=3,
      s=>s.channels=['9002'],s=>s.coverage='',(_,r)=>r.method=()=>'POST',(_,r)=>r.frame=()=>({}),
      (_,r)=>r.url=()=>statusUrl+'?old=1',(_,r)=>r.redirectedFrom=()=>({})])await assert.rejects(run(edit,reverse));
  }
});

test('검색과 증거 화면의 질의와 적용 범위·선택 행·스냅샷을 함께 확인한다',async()=>{
  const {checkSearchRows,checkSearchQuery}=await import('./search_detail_browser.mjs');
  const input={anchor:1800000000000},end=input.anchor+60000;
  for(const pages of [false,true])for(const visual of [false,true]){
    const track=pages?'track-pages':'track-ui',cursor=pages&&!visual?'next':undefined;
    const limit=visual||pages?20:50,opts={pages,visual,cursor};
    const query=new URLSearchParams({channelIds:'9001',startTimeMs:String(input.anchor),endTimeMs:String(end),limit:String(limit),
      ...(visual?{text:'A moving ball',threshold:'-1'}:{object:'ball',track,includeUnplaced:'false'}),...(cursor?{cursor}:{})});
    checkSearchQuery(query,input,opts);
    for(const key of query.keys()){
      const changed=new URLSearchParams(query);
      changed.append(key,query.get(key));
      assert.throws(()=>checkSearchQuery(changed,input,opts));
      changed.set(key,'different');
      assert.throws(()=>checkSearchQuery(changed,input,opts));
    }
    const data={appliedQuery:{channelIds:['9001'],startTimeMs:input.anchor,endTimeMs:end,limit,
      ...(visual?{text:'A moving ball',threshold:-1}:{object:['ball'],track:[track],includeUnplaced:false})},
      snapshotId:'snapshot-a',searchBasis:{snapshotId:'snapshot-a'},items:['one','two'].map(id=>({id,channelId:'9001'}))};
    const title=['9001',new Date(input.anchor).toISOString(),new Date(end).toISOString(),
      visual?'A moving ball':'ball '+track+' snapshot-a'].join(' ');
    const read=async(text=title,ids=['one','two'],result=data)=>{
      let open=false;
      const disclosure={evaluate:fn=>fn({open}),locator:()=>({click:()=>{open=!open;}})};
      const applied={locator:()=>disclosure,waitFor:()=>assert(open),innerText:()=>open?text:''};
      const rows={evaluateAll:fn=>fn(ids.map(hitId=>({dataset:{hitId}})))};
      const value=await checkSearchRows({locator:id=>id.endsWith('Applied')?applied:rows},visual,result,input,pages);
      assert.equal(open,false);
      return value;
    };
    await read();
    await assert.rejects(read(title,['two','one']));
    await assert.rejects(read(title,['one']));
    await assert.rejects(read(title.replace(visual?'ball':'snapshot-a','stale')));
    await assert.rejects(read(title,undefined,{...data,appliedQuery:{...data.appliedQuery,startTimeMs:0}}));
  }
});

test('발급 거부 뒤 정상 빈 화면과 후속 회차의 전체 패키지 목록을 구별한다',async()=>{
  const {checkEvidenceList}=await import('./evidence_browser.mjs');
  async function run(count,edit=()=>{}){
    const expected=Array.from({length:count},(_,n)=>({id:'ep-'+String(n).padStart(64,'0'),channelId:'9001'}));
    const page=new EventEmitter(),base='http://127.0.0.1:9000/ops/api/recordings/evidence';
    let index=0,shown,pending;
    Object.assign(page,{mainFrame:()=>page,url:()=>base,waitForResponse:predicate=>{
      pending=Promise.withResolvers();return pending.promise.then(pair=>pair.find(predicate));
    },locator:selector=>({selectOption:()=>{},inputValue:()=>'v1',click:()=>{
      if(selector==='#opsEvidenceRefresh')index=0;
      else{assert.equal(selector,'#opsEvidenceNext');index+=20;}
      const items=expected.slice(index,index+20),after=index?expected[index-1].id:null;
      shown={items,nextAfter:index+20<count?items.at(-1).id:null,ids:items.map(i=>i.id),empty:'보존한 증거가 없습니다.',
        url:base+'?channelId=9001'+(after?'&after='+after:'')};
      edit(shown,index);
      const req={method:()=>'GET',resourceType:()=>'fetch',frame:()=>page,url:()=>shown.url,redirectedFrom:()=>null,redirectedTo:()=>null};
      page.emit('request',req);
      const response={request:()=>req,status:()=>200,url:req.url,json:async()=>shown};
      pending.resolve([{...response,request:()=>({...req}),status:()=>500},response]);
    },filter:({hasText})=>({waitFor:()=>{assert.equal(selector,'#opsEvidenceStatus');assert.match(shown.empty,hasText);}}),
    waitFor:()=>assert(selector.includes(shown.ids[0])),isDisabled:()=>shown.nextAfter===null,
    evaluateAll:fn=>fn(shown.ids.map(packageId=>({dataset:{packageId}})))})});
    try{
      const show=await checkEvidenceList(page,expected);
      if(count>20)for(const item of [expected.at(-1),expected[0],expected.at(-1)]){
        await show(item.id);
        assert(shown.ids.includes(item.id));
      }
    }finally{assert.equal(page.listenerCount('request'),0);}
  }
  for(const n of [0,1,20,21,42])await run(n);
  await assert.rejects(run(0,s=>s.empty='Loading packages…'));
  await assert.rejects(run(0,s=>s.ids=['stale']));
  await assert.rejects(run(0,s=>delete s.nextAfter));
  await assert.rejects(run(1,s=>s.items=[]));
  await assert.rejects(run(2,s=>s.ids.reverse()));
  await assert.rejects(run(21,(s,n)=>{if(n)s.url+='&after=other';}));
});

test('보류와 취소, 원본 영상 전송은 동일 요청 객체와 프레임에 결속한다',async()=>{
  const {checkRecordingRequest,recordingResponse}=await import('./search_detail_browser.mjs');
  const page=new EventEmitter(),url=()=> 'http://localhost:8090/ops/api/recordings/media/selected';
  const request={url,method:()=>'GET',frame:()=>page,resourceType:()=>'fetch',redirectedFrom:()=>null,redirectedTo:()=>null};
  Object.assign(page,{mainFrame:()=>page,url});
  checkRecordingRequest(page,request,request);
  assert.throws(()=>checkRecordingRequest(page,request,{...request}));
  const media={...request,resourceType:()=>'media'};
  for(const change of [null,{frame:()=>({})},{redirectedTo:()=>({})},{method:()=>'POST'},{resourceType:()=>'fetch'}]){
    const owned={...media,...change};
    page.waitForResponse=async predicate=>{
      page.emit('request',owned);
      const pairs=[media,owned].map(r=>({request:()=>r,url,status:()=>206}));
      return pairs.find(predicate);
    };
    const result=recordingResponse(page,new URL(url()).pathname,'GET','media');
    if(change)await assert.rejects(result,/unbound recording/);
    else assert((await result).request()===owned);
    assert.equal(page.listenerCount('request'),0);
  }
});

test('재생할 행과 현재 조회의 원본 요청, 응답의 hit 및 거부된 목록의 채널을 고정한다',async()=>{
  const {checkWorkspacePlayback}=await import('./search_browser.mjs');
  const {checkPackageQuery}=await import('./evidence_browser.mjs');
  const {createHash}=await import('node:crypto');
  const base='http://127.0.0.1:9020/ops/api/recordings/',file=Buffer.from('original');
  const input={anchor:1800000000000,segment:'segment',sha256:createHash('sha256').update(file).digest('hex')};
  const item={id:'selected',observationId:'search-frame-3',channelId:'9001',timeNs:String(BigInt(input.anchor+1000)*1000000n)};
  const batch={query:new URLSearchParams('channelIds=9001&track=track-pages&cursor=cursor1'),
    body:{snapshotId:'fresh',items:[item]}};
  const packages=qs=>({url:()=>base+'evidence?'+qs});
  checkPackageQuery(packages('channelId=9001'));
  for(const params of ['channelId=9002','channelId=9001&after=old','channelId=9001&channelId=9001'])
    assert.throws(()=>checkPackageQuery(packages(params)));
  for(const visual of [false,true]){
    const query=visual?'channelId=9001&hitId=selected':
      'channelIds=9001&track=track-pages&snapshotId=fresh&hitId=selected&originalOnly=1';
    async function run(edit=()=>{}){
      const page=new EventEmitter(),pending=Promise.withResolvers(),target=visual?1:0.1;
      const wire={params:new URLSearchParams(query),row:item.id,selected:'true',
        body:{hitId:item.id,seekAvailable:true,playable:true,playbackUrl:prefix+input.segment,targetSeconds:target}};
      edit(wire);
      const url=()=>base+(visual?'visual-search':'search')+'/seek?'+wire.params;
      const req={url,method:()=>'GET',resourceType:()=>'fetch',frame:()=>page,redirectedFrom:()=>null,redirectedTo:()=>null};
      Object.assign(page,{mainFrame:()=>page,url:()=>base,waitForResponse:async fn=>{
        const r=await pending.promise;assert(fn(r));return r;
      },waitForFunction:()=>{},request:{get:()=>({status:()=>200,body:()=>file})},
      locator:()=>({nth:()=>({getAttribute:k=>k==='data-hit-id'?wire.row:wire.selected,click:()=>{}}),
        click:()=>{page.emit('request',req);pending.resolve({url,request:()=>req,status:()=>200,json:()=>wire.body});},
        waitFor:()=>{},evaluate:()=>({url:base+'media/'+input.segment,time:target,decoded:[target]})})});
      return checkWorkspacePlayback(page,visual,batch,0,input);
    }
    await run();
    for(const key of new URLSearchParams(query).keys())await assert.rejects(run(w=>w.params.set(key,'other')));
    for(const extra of ['cursor','snapshotId','channelId','hitId'])
      await assert.rejects(run(w=>w.params.append(extra,'other')));
    await assert.rejects(run(w=>w.body.hitId='other'));
    await assert.rejects(run(w=>w.row='other'));
    await assert.rejects(run(w=>w.selected='false'));
  }
});


test('모바일 검색은 상세 아래에 목록을 두고 영상과 주요 조작이 화면 안에 보인다',()=>{
  const rect=(top,bottom)=>({top,bottom,left:0,right:390});
  const value={width:390,scroll:390,detailFirst:true,header:rect(0,90),panel:rect(90,570),
    heading:rect(370,400),close:rect(370,405),video:rect(90,310),selected:rect(570,620)};
  assert.doesNotThrow(()=>assertDetailBounds(value,390));
  for(const change of [{selected:rect(525,580)},{video:rect(-60,160)},{heading:rect(45,85)}]){
    assert.throws(()=>assertDetailBounds({...value,...change},390));
  }
});
