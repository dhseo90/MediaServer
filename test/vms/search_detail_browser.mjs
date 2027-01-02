// 파일 용도: 소유한 검색 원본과 제품 응답, 선택한 영상 프레임·권한·반환을 실제 브라우저에서 대조한다.
import {consoleAppearance} from './ui_observation.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {sdkChildCommand} from '../../scripts/internal/official_sdk_child.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cases = read(new URL('search_detail_cases.json', import.meta.url));
const search = '/ops/api/recordings/search';
const seek = search + '/seek';
const rows = '[data-search-results="structured"] button[data-hit-id]';
const detail = '[data-search-detail]';
const play = detail + ' button[data-play-original]';
const player = detail + ' video';
// 실제 저장 경로는 공개 관측·설정에 직렬화하지 않는다.
const originals = new WeakMap();
// 같은 준비 객체로 등록한 소유 원본의 위치만 일시 부재 실험에 넘긴다.
export function ownedSearchOriginal(input) {
  assert(originals.has(input));
  return {...originals.get(input)};
}
const widths = [[1600,'ko','light'],[320,'ko','dark'],[390,'en','light'],[760,'ko','light'],[1180,'en','dark'],[1600,'en','dark']];

export function validateSearchCases(feature) {
  assert.deepEqual(feature.definition.uiCases, cases);
}

// 후보의 SDK·컴파일 정의·아카이브로 같은 작성기를 연결한다. 서버 기동 전에만 빈 소유 경로를 사용한다.
export function prepareRecordingInput(directory, sources, binary, mode, media) {
  assert.equal((media ?? process.env).MEDIA_SERVER_RECORDING_ENABLED, '1');
  assert.equal(sources.filter(s => s.enabled && s.sourceId === '9001').length, 1);
  if (mode==='duration') assert.equal(sources.filter(s=>s.enabled && s.sourceId==='9002').length,1);
  const archive = path.join(path.dirname(binary), 'libmedia_server_runtime.a');
  const source = path.join(root, 'test/vms/search_detail_seed.cpp');
  const tool = path.join(directory, 'search-seed');
  const storage = path.join(directory, 'recordings');
  assert(!fs.existsSync(tool) && !fs.existsSync(storage));
  // 대량 조회의 초기 범위가 시드에 닿아 먼저 사진을 읽지 않게 한다.
  const anchor = Math.floor(Date.now() / 60000) * 60000 + (mode==='event-scale'?120000:0);
  const env = {...process.env, CLANG_MODULE_CACHE_PATH:path.join(directory,'modules')};
  execFileSync('python3', ['-B', path.join(root,'scripts/internal/recording_archive_fixture.py'), source, archive, '-o', tool],
    {cwd:directory, env, stdio:['ignore','inherit','inherit']});
  if(media)Object.assign(env,media);
  const [command, args] = sdkChildCommand(tool, [storage, String(anchor), ...(['events','pages','duration','event-scale'].includes(mode) ? [mode] : [])], env);
  const result = JSON.parse(execFileSync(command, args, {cwd:root, env, encoding:'utf8', stdio:['ignore','pipe','inherit']}));
  assert.match(result.segment, /^[a-zA-Z0-9._:-]+$/);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  if (mode==='duration') {
    const t=result.timeline;
    assert(t.channelId==='9002' && t.anchor===anchor && t.mixed.channelId==='9001' &&
      t.mixed.segment===result.segment && t.mixed.sha256===result.sha256 &&
      new Set([t.segment,t.mixed.segment,t.mixed.derived]).size===3);
    assert.match(t.sha256,/^[a-f0-9]{64}$/);
    for(const [channel,page,id] of [['9001',result.page9001,result.segment],['9002',result.page9002,t.segment]]){
      assert(page.total===page.items.length && page.unplacedTotal===0 &&
        page.items.every(i=>i.playable && i.channelId===channel));
      assert.deepEqual(page.items.filter(i=>i.kind==='continuous').map(i=>i.segmentId),[id]);
      const clips=page.items.filter(i=>i.kind==='event');
      assert.equal(clips.length,channel==='9001'?30:0);
      assert(clips.every(i=>i.eventId==='search-derived' && i.segmentId===t.mixed.derived));
    }
  }
  const {original,page9001,page9002,...identity} = result;
  const input = {...identity, anchor, sourceSha256:hash(fs.readFileSync(source)), toolSha256:hash(fs.readFileSync(tool)),
    archiveSha256:hash(fs.readFileSync(archive))};
  if (mode === 'pages' || mode==='duration') {
    const file = fs.realpathSync(original);
    assert(file === original && file.startsWith(fs.realpathSync(storage) + path.sep));
    const stat = fs.lstatSync(file);
    assert(stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid());
    assert.equal(hash(fs.readFileSync(file)), input.sha256);
    originals.set(input,{file,dev:stat.dev,ino:stat.ino});
  }
  return input;
}

export async function roleContext(browser, runtime, role, isolate) {
  const context = await browser.newContext({storageState:read(runtime.roleStateMapPath).roles[role],
    serviceWorkers:'block', timezoneId:'UTC', viewport:{width:1600,height:1000}});
  try {
    const blocked = await isolate(context, runtime.httpBase);
    const who = await context.request.get(runtime.httpBase + '/auth/whoami', {maxRedirects:0});
    assert.equal(who.status(), 200);
    const principal = await who.json();
    assert(principal.authenticated && principal.role === role);
    const errors = [];
    context.on('page', page => page.on('pageerror', error => errors.push(error.name)));
    return {context, clean() { assert.deepEqual(blocked, []); assert.deepEqual(errors, []); }};
  } catch (error) { await context.close(); throw error; }
}

// 진단 중에만 요청 객체별 순번을 보존한다. 원문 URL과 세션 값은 남기지 않는다.
const recordingMarks=new WeakMap();
export function markRecordingRequest(request,action){
  recordingMarks.get(request)?.(action);
}
export function traceRecordingRequests(context,write){
  let ordinal=0;
  context.on('request',request=>{
    const url=new URL(request.url());
    if(!url.pathname.startsWith('/ops/api/recordings/'))return;
    const query=Object.fromEntries([...url.searchParams].filter(([name,v])=>
      ['channelId','startTimeMs','endTimeMs','limit','offset','utcNs'].includes(name) && /^\d+$/.test(v)));
    const id=++ordinal;
    const mark=(phase,status)=>write({id,phase,status,atNs:process.hrtime.bigint().toString()});
    recordingMarks.set(request,mark);
    write({id,phase:'issued',atNs:process.hrtime.bigint().toString(),method:request.method(),
      route:url.pathname.split('/').slice(0,url.pathname.startsWith('/ops/api/recordings/timeline/')?6:5).join('/'),urlDigest:hash(url.href),query});
  });
  context.on('response',response=>recordingMarks.get(response.request())?.('response',response.status()));
  context.on('requestfailed',request=>markRecordingRequest(request,'failed'));
}

// 보류한 경로와 브라우저가 보고한 요청은 같은 객체여야 한다.
export function checkRecordingRequest(page,issued,observed,method='GET',type='fetch'){
  assert(issued && issued===observed && issued.frame()===page.mainFrame() &&
    issued.method()===method && issued.resourceType()===type && !issued.redirectedFrom() && !issued.redirectedTo() &&
    new URL(issued.url()).origin===new URL(page.url()).origin,'unbound recording response');
}

// 조작 직전에 등록한 첫 요청 객체만 기다린다. 같은 주소의 과거 응답이나
// 리다이렉트 결과, 다른 프레임의 응답으로 대체하지 않는다.
export async function recordingResponse(page,pathname,method='GET',type='fetch',timeout){
  const frame=page.mainFrame(),origin=new URL(page.url()).origin;
  let issued,ambiguous=false;
  const begin=request=>{
    if(new URL(request.url()).pathname!==pathname)return;
    // 동시 요청이 둘이면 어느 조회가 수동 조작인지 추론하지 않는다. 영상은 여러 구간을 요청할 수 있다.
    if(issued && type==='fetch' && request!==issued)ambiguous=true;
    issued??=request;
  };
  page.on('request',begin);
  try{
    const response=await page.waitForResponse(r=>issued!==undefined && r.request()===issued,{timeout});
    checkRecordingRequest(page,issued,response.request(),method,type);
    markRecordingRequest(issued,'action-response');
    assert(!ambiguous && page.mainFrame()===frame &&
      new URL(issued.url()).origin===origin && issued.url()===response.url() &&
      (response.status()<300 || response.status()>=400),'unbound recording response');
    return response;
  }finally{page.off('request',begin);}
}

const visualStatus='/ops/api/recordings/visual-search/status';
// 자동 조회의 요청을 먼저 구분한다. 그 응답은 수동 새로고침보다 늦게 올 수 있다.
export async function openRecordingSearch(page,url){
  const [initial,navigation]=await Promise.all([
    page.waitForRequest(r=>new URL(r.url()).pathname===visualStatus),page.goto(url)]);
  assert(navigation.status()===200 && navigation.url()===url && page.url()===url &&
    initial.url()===new URL(visualStatus,url).href && initial.method()==='GET' &&
    initial.frame()===page.mainFrame() && initial.resourceType()==='fetch' && !initial.redirectedFrom(),
    'foreign automatic visual status');
  markRecordingRequest(initial,'automatic-status');
}

export async function refreshVisualIndex(page){
  if(!await page.locator('#opsVisualRefresh').isVisible())await page.locator('a[href="#opsVisualTitle"]:visible').click();
  if(!await page.locator('#opsVisualRefresh').isVisible())await page.locator('#opsVisualForm .search-extra > summary').click();
  const [response]=await Promise.all([recordingResponse(page,visualStatus),page.locator('#opsVisualRefresh').click()]);
  assert.equal(response.status(),200);
  assert.equal(response.url(),new URL(visualStatus,page.url()).href);
  const data=await response.json(),index=data.index;
  const coverage=page.locator('#opsVisualCoverage');
  // 접힌 상세의 본문도 새 응답과 대조한다. 검색에 사용한 이전 색인 표시는 별개다.
  await coverage.waitFor({state:'attached'});
  const lines=(await coverage.textContent()).split('\n');
  if(index){
    assert(index.instanceId && lines.some(s=>[['Instance','Generation'],['실행','세대']].some(([label,gen])=>
      s.startsWith(label+' '+index.instanceId+' · '+gen+' '+(index.generation??'—')+' · '))),'different displayed index');
    assert.deepEqual(index.channels.map(c=>c.channelId),data.channels.map(c=>c.channelId));
    for(const c of index.channels)assert(lines.some(s=>s.startsWith(c.channelId+' · ') &&
      s.includes(' '+(c.indexedFrames??'—')+' / '+(c.unknownTimeFrames??'—')+' · UTC ')),'different channel count');
  }else assert(!data.searchAvailable && lines.some(l=>['게시 색인 없음','No published index'].includes(l)));
  assert.deepEqual(await page.locator('#opsVisualChannels option').evaluateAll(nodes=>nodes.map(n=>n.value)),
    data.channels.map(c=>c.channelId));
  return data;
}

export function checkSearchQuery(query,input,{visual=false,pages=false,cursor}={}){
  const expected=new URLSearchParams({channelIds:'9001',startTimeMs:String(input.anchor),endTimeMs:String(input.anchor+60000),
    limit:visual||pages?'20':'50',...(visual?{text:'A moving ball',threshold:'-1'}:
      {includeUnplaced:'false',object:'ball',track:pages?'track-pages':'track-ui'})});
  if(cursor)expected.set('cursor',cursor);
  assert.deepEqual([...query].sort(),[...expected].sort(),'wrong recording query');
}

export async function checkSearchRows(page,visual,data,input,pages=false){
  const id=visual?'#opsVisual':'#opsSearch',q=data.appliedQuery;
  assert(q.startTimeMs===input.anchor && q.endTimeMs===input.anchor+60000);
  assert.deepEqual(q.channelIds,['9001']);
  const appliedNode=page.locator(id+'Applied');
  const disclosure=appliedNode.locator('..');
  const opened=await disclosure.evaluate(node=>!node.open);
  if(opened)await disclosure.locator('summary').click();
  await appliedNode.waitFor({state:'visible'});
  const applied=await appliedNode.innerText();
  if(opened)await disclosure.locator('summary').click();
  for(const part of ['9001',new Date(input.anchor).toISOString(),new Date(input.anchor+60000).toISOString()])assert(applied.includes(part));
  assert.equal(q.limit,visual||pages?20:50);
  if(visual)assert(q.text==='A moving ball' && q.threshold===-1 && applied.includes(q.text));
  else{
    const track=pages?'track-pages':'track-ui';
    assert.deepEqual(q.object,['ball']);
    assert.deepEqual(q.track,[track]);
    assert(q.includeUnplaced===false && applied.includes(track) && applied.includes('ball') &&
      data.snapshotId && data.snapshotId===data.searchBasis?.snapshotId && applied.includes(data.snapshotId),
      'wrong displayed search snapshot');
  }
  const hits=data.items.map(i=>i.id);
  assert(hits.length && hits.every(Boolean) && new Set(hits).size===hits.length && data.items.every(i=>i.channelId==='9001'));
  assert.deepEqual(await page.locator(id+'Rows button[data-hit-id]').evaluateAll(nodes=>nodes.map(n=>n.dataset.hitId)),hits);
  return applied;
}

export async function submit(page, test, input) {
  const local = ms => new Date(ms).toISOString().slice(0,16);
  await page.locator('#opsSearchChannels').selectOption('9001');
  await page.locator('#opsSearchStart').fill(local(input.anchor));
  await page.locator('#opsSearchEnd').fill(local(input.anchor + 60000));
  await page.locator('#opsSearchObject').fill('ball');
  const extra=page.locator('#opsSearchForm details.search-extra');
  if(!await extra.evaluate(el=>el.open))await extra.locator(':scope > summary').click();
  await page.locator('#opsSearchTrack').fill('track-ui');
  return submitQuery(page,test,input);
}

async function submitQuery(page, test, input) {
  const [response] = await Promise.all([recordingResponse(page,search),
    page.locator(test.control).press('Enter')]);
  assert.equal(response.status(), 200);
  const data = await response.json();
  assert.equal(data.knownCount, 2);
  assert.deepEqual(data.items.map(x => x.observationId), ['search-frame-60','search-frame-30']);
  assert(data.snapshotId && data.items.every(x => x.channelId === '9001' && x.segmentId === input.segment && x.playable));
  const query = new URL(response.url()).searchParams;
  checkSearchQuery(query,input);
  await page.locator(rows).nth(1).waitFor();
  await checkSearchRows(page,false,data,input);
  return {query, snapshot:data.snapshotId, items:data.items};
}

async function select(page, batch, index) {
  const row = page.locator(rows).nth(index);
  assert.equal(await row.getAttribute('data-hit-id'), batch.items[index].id);
  await row.press('Enter');
  const heading = page.locator(detail + ' h3:focus');
  await heading.waitFor();
  assert(await heading.evaluate(node => {
    const top = node.getBoundingClientRect().top;
    return top >= Math.max(0, document.querySelector('header.app-chrome').getBoundingClientRect().bottom) - 1 &&
      node.getBoundingClientRect().bottom <= innerHeight;
  }), 'keyboard focus must remain visible below navigation');
  assert.equal(await row.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator(rows + '[aria-pressed="true"]').count(), 1);
}

async function released(element, record, options) {
  try {
    await element.waitForElementState('hidden',options);
    const result = await element.evaluate(v => ({removed:!v.isConnected, paused:v.paused, noSource:!v.hasAttribute('src') && !v.srcObject}));
    record?.('returned',result);
    assert.deepEqual(result, {removed:true, paused:true, noSource:true});
    return result;
  } finally { await element.dispose(); }
}

async function closeSelection(page, index) {
  const video = await page.locator(player).elementHandle();
  await page.locator(detail + ' button[data-close-detail]').press('Enter');
  await page.locator(detail).waitFor({state:'detached'});
  assert(await page.locator(rows).nth(index).evaluate(n => n === document.activeElement));
  return released(video);
}

// 브라우저가 표시한 프레임 시각은 응답과 독립적인 입력 sample 번호에 대조한다.
export async function observeVideo(page) {
  await page.addInitScript(() => {
    const states = new WeakMap();
    window.searchReadback = video => states.get(video);
    document.addEventListener('loadedmetadata', event => {
      const video = event.target;
      if (!(video instanceof HTMLVideoElement) || !video.closest('[data-search-detail]')) return;
      const state = {loaded:true, seeked:false, mediaTimes:[]};
      states.set(video,state);
      video.addEventListener('seeked', () => { state.seeked = true; }, {once:true});
      function frame(_, metadata) {
        state.mediaTimes.push(metadata.mediaTime);
        if (video.isConnected && state.mediaTimes.length < 30) video.requestVideoFrameCallback(frame);
      }
      video.requestVideoFrameCallback(frame);
    }, true);
  });
}

export function checkOriginalSeek(params,batch,index,visual=false){
  const wanted=visual?new URLSearchParams({channelId:'9001'}):new URLSearchParams(batch.query);
  wanted.delete('cursor');
  if(!visual){
    assert(batch.snapshot);
    wanted.set('snapshotId',batch.snapshot);
    wanted.set('originalOnly','1');
  }
  wanted.set('hitId',batch.items[index].id);
  assert.deepEqual([...params].sort(),[...wanted].sort());
}

async function exact(page, batch, index, input) {
  const expected = index === 0 ? 2 : 1;
  const media = '/ops/api/recordings/media/' + input.segment;
  const [response, transfer] = await Promise.all([
    recordingResponse(page,seek),
    recordingResponse(page,media,'GET','media'),
    page.locator(play).press('Enter'),
  ]);
  const params = new URL(response.url()).searchParams;
  checkOriginalSeek(params,batch,index);
  assert.equal(response.status(), 200);
  const answer = await response.json();
  assert(answer.playable && answer.seekAvailable && answer.hitId === batch.items[index].id && answer.playbackUrl === media);
  assert.equal(answer.timeBasis, 'verified-native-file-presentation');
  assert(Math.abs(answer.frameDurationSeconds - 1/30) < 0.00001 && Math.abs(answer.targetSeconds - expected) <= 1/30);
  assert.equal(transfer.url(),new URL(media,page.url()).href);
  assert.equal(transfer.status(), 206);
  assertSearchRange(transfer.headers()['content-range']);
  assert.equal(transfer.headers()['cache-control'], 'no-store');
  await page.locator('[data-playback-state="exact"]').waitFor();
  const video = page.locator(player);
  await video.scrollIntoViewIfNeeded();
  await page.waitForFunction(({selector,expected}) => {
    const v = document.querySelector(selector), state = window.searchReadback(v);
    return state?.loaded && state.seeked && state.mediaTimes.some(t => Math.abs(t-expected) <= 1/30) &&
      v.readyState >= 2 && !v.seeking && !v.error && v.getVideoPlaybackQuality().totalVideoFrames > 0;
  }, {selector:player, expected});
  const before = await video.evaluate(v => ({url:v.currentSrc, time:v.currentTime, frames:v.getVideoPlaybackQuality().totalVideoFrames,
    paused:v.paused, controls:v.controls, width:v.videoWidth, height:v.videoHeight, ...window.searchReadback(v)}));
  assert.equal(before.url, new URL(media,page.url()).href);
  assert(before.paused && before.controls && before.width === 640 && before.height === 360 && Math.abs(before.time-expected) <= 1/30);
  await video.press('Space');
  await page.waitForFunction(({selector,time,frames}) => {
    const v = document.querySelector(selector);
    return !v.paused && !v.error && v.currentTime >= time + 0.1 && v.getVideoPlaybackQuality().totalVideoFrames > frames;
  }, {selector:player,time:before.time,frames:before.frames});
  const advanced = await video.evaluate(v => v.currentTime);
  assert.equal(await page.locator(play).isVisible(),false,'playing original must not offer a second play action');
  return {sample:expected*30, before, advanced, range:transfer.headers()['content-range'], seekUrl:response.url()};
}

// 동일 snapshot의 정상 원본을 재생한 뒤 그 파일만 잠시 격리한다. API 대조는 화면 요청에 포함하지 않는다.
async function missingOriginal(page, batch, input, first) {
  const hit = batch.items[1];
  const expected = new URL(first.seekUrl);
  assert.equal(expected.searchParams.get('snapshotId'), batch.snapshot);
  assert.equal(expected.searchParams.get('hitId'), hit.id);
  assert.equal(expected.searchParams.get('originalOnly'), '1');
  assert.equal(hit.selectionReason, 'event-priority');
  assert.match(hit.playbackUrl, /^\/ops\/api\/recordings\/media\/[a-zA-Z0-9._:-]+$/);
  assert.notEqual(hit.playbackUrl, new URL(first.before.url).pathname);
  const {file,dev,ino} = originals.get(input);
  const same = name => {
    const info = fs.lstatSync(name);
    assert(info.isFile() && info.dev === dev && info.ino === ino && info.nlink === 1);
    assert.equal(hash(fs.readFileSync(name)),input.sha256);
  };
  same(file);
  const held = file+'.held';
  assert(!fs.lstatSync(held,{throwIfNoEntry:false}));
  const requested = [];
  const watch = request => {
    const route = new URL(request.url()).pathname;
    if (request.resourceType() === 'media' || route.startsWith('/ops/api/recordings/media/')) requested.push(route);
  };
  const api = page.context().request;
  fs.renameSync(file,held);
  try {
    same(held);
    const ordinary = new URL(expected);
    ordinary.searchParams.delete('originalOnly');
    const response = await api.get(ordinary.href,{maxRedirects:0});
    assert.equal(response.status(),200);
    const derived = await response.json();
    assert(derived.hitId === hit.id && derived.playable === true && derived.playbackUrl === hit.playbackUrl);
    assert(derived.seekAvailable === true && derived.timeBasis === 'verified-derived-file-presentation');
    const clip = await api.get(new URL(hit.playbackUrl,expected).href,{maxRedirects:0});
    assert.equal(clip.status(),200);
    const bytes = await clip.body();
    assert(bytes.length && hash(bytes) !== input.sha256);
    assert.equal(await page.locator(player).count(),0);
    page.on('request',watch);
    const [missing] = await Promise.all([
      recordingResponse(page,seek),
      page.locator(play).press('Enter'),
    ]);
    const actual = new URL(missing.url());
    assert.equal(actual.origin,expected.origin);
    assert.deepEqual([...actual.searchParams].sort(),[...expected.searchParams].sort());
    assert.equal(missing.status(),200);
    const {hitId,playable,seekAvailable,playbackUrl,reason} = await missing.json();
    assert.deepEqual({hitId,playable,seekAvailable,playbackUrl,reason},
      {hitId:hit.id,playable:false,seekAvailable:false,playbackUrl:'',reason:'media-unavailable'});
    const state = page.locator(detail+' [data-playback-state="unavailable"]');
    await state.waitFor({state:'visible'});
    assert.equal(await page.locator(player).count(),0);
    assert.equal(await page.locator(rows+'[aria-pressed="true"]').getAttribute('data-hit-id'),hit.id);
    assert(!fs.existsSync(file));
    const phase = await state.getAttribute('data-playback-state');
    assert.equal(phase,'unavailable');
    assert.deepEqual(requested,[]);
    return {snapshotId:batch.snapshot,hitId,query:actual.search,derived:derived.playbackUrl,
      derivedStatus:clip.status(),derivedSha256:hash(bytes),derivedTimeBasis:derived.timeBasis,
      status:missing.status(),playable,seekAvailable,playbackUrl,reason,state:phase,requested};
  } finally {
    page.off('request',watch);
    assert(!fs.lstatSync(file,{throwIfNoEntry:false}));
    fs.renameSync(held,file);
    same(file);
  }
}

async function expiryResponse(page, expectedUrl, record, timeout) {
  const terminal = new WeakMap();
  const completion = Promise.withResolvers();
  let owner;
  const end = (request,state) => {
    terminal.set(request,state);
    if (request === owner) completion.resolve(state);
  };
  const finished = request => end(request,'finished');
  const failed = request => end(request,'failed');
  page.on('requestfinished',finished);
  page.on('requestfailed',failed);
  let timer;
  try {
    const response = await recordingResponse(page,seek,'GET','fetch',timeout);
    const request = response.request();
    const header = {request:response.url(), method:request.method(), status:response.status()};
    record('response',header);
    assert.equal(header.method,'GET');
    assert.equal(header.request,expectedUrl);
    assert.equal(header.status,410);
    // Playwright의 본문 판독에는 기한이 없다. 같은 응답의 실제 바이트만 판정한다.
    owner = request;
    const readBody = async () => {
      const state = terminal.get(request) ?? await completion.promise;
      if (state === 'failed') return {state:'request-failed'};
      try { return {bytes:await response.body()}; }
      catch { return {state:'read-failed'}; }
    };
    const body = await Promise.race([
      readBody(),
      new Promise(resolve=>{ timer=setTimeout(()=>resolve({state:'incomplete'}),timeout); }),
    ]);
    const transport = terminal.get(request) ?? 'pending';
    if (!body.bytes) {
      record('body',{state:body.state,transport});
      throw Error('Search expiry response body: '+body.state);
    }
    // 원본 바이트는 실행 전용 비공개 기록에만 보존한다.
    const bodySha256 = hash(body.bytes);
    record('body',{state:'received',transport,bodySha256,base64:body.bytes.toString('base64')});
    const decoded = JSON.parse(body.bytes.toString('utf8'));
    assert.deepEqual(decoded,{error:'search-snapshot-expired'});
    return {...header,error:decoded.error,bodySha256};
  } finally {
    clearTimeout(timer);
    page.off('requestfinished',finished);
    page.off('requestfailed',failed);
  }
}

function observedValues(outcomes) {
  const errors = outcomes.filter(row=>row.status==='rejected').map(row=>row.reason);
  if (errors.length === 1) throw errors[0];
  if (errors.length) throw new AggregateError(errors,'Search expiry observations failed');
  return outcomes.map(row=>row.value);
}

export async function observeExpiry(page, expectedUrl, inspectPage, recover, record, timeout=5000) {
  const observe = async (stage, action) => {
    try { return await action(); }
    catch (error) { record(stage,{state:'failed'}); throw error; }
  };
  // 응답과 화면 판독은 독립적으로 종료한다. 만료 UI를 기다리는 동안에도 복구 예산을 남긴다.
  const inspect = async () => {
    const controller=new AbortController();
    let timer;
    try {
      return await Promise.race([inspectPage(timeout,controller.signal),new Promise((_,reject)=>{
        timer=setTimeout(()=>{ controller.abort();reject(Error('Search expiry page: incomplete')); },timeout);
      })]);
    } finally { clearTimeout(timer); }
  };
  const outcomes = await Promise.allSettled([
    observe('wire',()=>expiryResponse(page,expectedUrl,record,timeout)),
    observe('page',inspect),
  ]);
  // 재조회는 이전 선택의 fetch를 취소한다. 본문 판독 기한 뒤에는 결과와 관계없이 복구를 관측한다.
  outcomes.push(...await Promise.allSettled([observe('recovery',recover)]));
  return observedValues(outcomes);
}

// 같은 선택이 7개 추가 발급 뒤에도 재생되고 8번째에 퇴출되는지 확인한다. 시간 만료는 전용 검색에서 관측한다.
// 제품은 410 상태에서 본문을 읽지 않는다. 바로 그 요청의 복제 스트림만 소비한다.
// 별도 GET, 합성 응답, 상태만으로의 대체 없이 아래 wire 판독이 실제 본문과 종료를 확인한다.
export function observeSeekBody(expectedUrl){
  const original=window.fetch;
  function observed(input,init){
    const reply=original.call(this,input,init);
    const url=new URL(input?.url ?? input,window.location.href);
    if(url.href===expectedUrl && (init?.method??input?.method??'GET').toUpperCase()==='GET'){
      reply.then(response=>{
        if(response.url===expectedUrl && response.status===410)return response.clone().arrayBuffer();
      }).catch(()=>{}); // 복제 실패는 성공 증거가 아니다. 실제 응답 판독과 기한은 그대로 적용한다.
    }
    return reply;
  }
  window.fetch=observed;
  return ()=>{if(window.fetch===observed)window.fetch=original;};
}

async function evictedSelection(page, test, input, record) {
  const started = performance.now();
  const batch = await submit(page,test,input);
  const hit = batch.items[1];
  assert.equal(hit.selectionReason,'event-priority');
  assert(!batch.query.has('cursor'));
  await select(page,batch,1);
  const issued = [];
  const url = new URL(search,page.url());
  url.search = batch.query.toString();
  async function issue() {
    const response = await page.context().request.get(url.href,{maxRedirects:0});
    assert.equal(response.status(),200);
    const data = await response.json();
    assert.match(data.snapshotId,/^[0-9a-f]{32}$/);
    assert.equal(data.searchBasis.snapshotId,data.snapshotId);
    assert(data.snapshotId !== batch.snapshot && !issued.includes(data.snapshotId));
    assert.deepEqual(data.items.map(row=>row.id),batch.items.map(row=>row.id));
    issued.push(data.snapshotId);
  }
  for (let i=0; i<7; ++i) await issue();
  const valid = await exact(page,batch,1,input);
  await page.locator(player).press('Space');
  await page.locator(play).waitFor();
  await issue();
  record('boundary',{snapshotId:batch.snapshot,hitId:hit.id,issued,valid});

  // 기존 재생 요소의 반환과 새 미디어 요청·재생 부재를 각각 관측한다.
  const seeks = [], media = [];
  const watch = request => {
    const path = new URL(request.url()).pathname;
    if (path === seek) seeks.push(request.url());
    if (request.resourceType()==='media' || path.startsWith('/ops/api/recordings/media/')) media.push(path);
  };
  const playback = await page.evaluateHandle(() => {
    let count = 0;
    const record = () => { count++; };
    document.addEventListener('play',record,true);
    return () => { document.removeEventListener('play',record,true); return count; };
  });
  let watching = true;
  const stopWatching = async () => {
    if (!watching) return;
    watching = false;
    page.off('request',watch);
    try {
      record('replacement-requests',{seeks,media});
      const plays = await playback.evaluate(finish=>finish());
      record('replacement-playback',{plays});
      return plays;
    }
    finally { await playback.dispose(); }
  };
  const inspectPage = async (timeout,signal) => {
    const previous = await page.locator(player).elementHandle({timeout});
    try { signal.throwIfAborted();await page.locator(play).press('Enter',{timeout}); }
    catch (error) { await previous.dispose(); throw error; }
    const dom = async () => {
      const state = page.locator(detail+' [role="status"][data-playback-state="expired"]');
      await state.waitFor({state:'visible',timeout});
      const phase = await state.getAttribute('data-playback-state',{timeout});
      const message = await state.innerText({timeout});
      const selected = await page.locator(rows+'[aria-pressed="true"]').getAttribute('data-hit-id',{timeout});
      const videos = await page.locator(player).count();
      signal.throwIfAborted();
      record('dom',{phase,message,selected,videos});
      assert.equal(phase,'expired');
      assert.equal(message,'These results expired. Run the search again.');
      assert.equal(selected,hit.id);
      assert.equal(videos,0);
      return {state:phase,message};
    };
    const outcomes = await Promise.allSettled([dom(),released(previous,(...args)=>{if(!signal.aborted)record(...args);},{timeout})]);
    signal.throwIfAborted();
    const [domOutcome,releaseOutcome] = outcomes;
    if (domOutcome.status==='rejected') record('dom',{state:'failed'});
    if (releaseOutcome.status==='rejected') record('returned',{state:'failed'});
    const [state,returned] = observedValues(outcomes);
    return {...state,returned};
  };
  // 로그인 이동은 기존 문서를 폐기한다. 410 판독을 마친 관찰자는 이동 전에 원복한다.
  let observer;
  const restoreObserver = async () => {
    const current = observer;
    if (!current) return;
    observer = undefined;
    try { await current.evaluate(restore=>restore()); } finally { await current.dispose(); }
  };
  const recover = async () => {
    await restoreObserver();
    const latest = await submitQuery(page,test,input);
    const details = await page.locator(detail).count();
    record('requery',{query:latest.query.toString(),snapshotId:latest.snapshot,hitId:latest.items[1].id,details});
    const plays = await stopWatching();
    const logout = await checkSearchLogout(page,test,latest,input,record);
    assert.equal(latest.query.toString(),batch.query.toString());
    assert(latest.snapshot !== batch.snapshot && !issued.includes(latest.snapshot));
    assert.equal(latest.items[1].id,hit.id);
    assert.equal(details,0);
    assert.deepEqual(seeks,[valid.seekUrl]);
    assert.deepEqual(media,[]);
    assert.equal(plays,0);
    return {nextSnapshotId:latest.snapshot,media,plays,logout};
  };
  let elapsedMs;
  const checkpoint = (stage, fields) => {
    if (stage === 'response') elapsedMs = performance.now()-started;
    record(stage,stage === 'response' ? {...fields,elapsedMs} : fields);
  };
  const run=async()=>{
    observer=await page.evaluateHandle(observeSeekBody,valid.seekUrl);
    try {
      page.on('request',watch);
      return await observeExpiry(page,valid.seekUrl,inspectPage,recover,checkpoint);
    } finally {
      await restoreObserver();
    }
  };
  const outcomes = await Promise.allSettled([run()]);
  outcomes.push(...await Promise.allSettled([stopWatching()]));
  const [[wire, state, {logout,...recovery}]] = observedValues(outcomes);
  assert(elapsedMs<300000);
  return {logout,expiry:{snapshotId:batch.snapshot,hitId:hit.id,issued,valid,elapsedMs,...wire,...state,...recovery}};
}

// 206의 범위 끝은 마지막 유효 바이트 이하다. 범위는 실제 응답에서 읽는다.
export function assertSearchRange(value) {
  const range=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(value);
  assert(range && BigInt(range[1])<=BigInt(range[2]) && BigInt(range[2])<BigInt(range[3]),'wrong search byte range');
}

export function assertDetailBounds(bounds,width) {
  assert(bounds && Number.isFinite(bounds.scroll),'missing detail bounds');
  for (const key of ['header','panel','selected','heading','close','video']) {
    const box=bounds[key];
    assert(box && [box.top,box.bottom,box.left,box.right].every(Number.isFinite) &&
      box.right>box.left && box.bottom>box.top,'invalid detail bounds');
  }
  assert(bounds.width === width && bounds.scroll <= width + 1);
  for (const box of [bounds.panel,bounds.video,bounds.selected]) {
    assert(box.right > box.left && box.bottom > box.top && box.left >= -1 && box.right <= width + 1);
  }
  for (const box of [bounds.heading,bounds.close]) {
    assert(box.top >= Math.max(0,bounds.header.bottom) - 1 && box.bottom <= 1001, 'sticky header covers detail controls');
  }
  const {panel:box,selected:button} = bounds;
  if (width === 1600) assert(button.right <= box.left + 1, 'wide layout must show results beside detail');
  else if (bounds.detailFirst && width<=600) assert(box.bottom<=button.top+1, 'mobile detail must precede results');
  else assert(button.right <= box.left + 1 || button.bottom <= box.top + 1);
  assert(bounds.video.top >= 0 && bounds.video.bottom <= 1001, 'capture must include the player');
}

async function layout(page, batch, width, language, theme, index, dir) {
  await page.setViewportSize({width,height:1000});
  await consoleAppearance(page,language,theme);
  const selected = page.locator(rows + '[aria-pressed="true"]');
  assert.equal(await selected.getAttribute('data-hit-id'), batch.items[index].id);
  const heading = page.locator(detail + ' h3');
  await heading.filter({hasText:'UI Fulltest Sample H264'}).waitFor();
  if (!await page.locator(player).evaluate(v=>v.paused)) await page.locator(player).press('Space');
  await page.locator(play).waitFor();
  assert.equal(await page.locator(play).innerText(),language === 'en' ? 'Play original' : '원본 재생');
  assert.equal(await page.locator(detail+' [data-evidence-create="v1"]').innerText(),language==='en'?'Preserve as evidence':'증거로 보존');
  assert.equal(await page.locator(detail+' [data-evidence-create="A"]').isVisible(),false);
  const panel = page.locator(detail);
  const technical=panel.locator('.search-technical');
  if(!await technical.evaluate(el=>el.open))await technical.locator('summary').click();
  const text = await panel.innerText();
  assert(text.includes('track-ui') && text.includes(batch.items[index].segmentId));
  await panel.locator('video').evaluate(n => innerWidth<=600 ? window.scrollTo(0,0) : n.scrollIntoView({block:'start'}));
  const bounds = await panel.evaluate(n => {
    const rect = node => {
      const r = node.getBoundingClientRect();
      return {left:r.left, right:r.right, top:r.top, bottom:r.bottom};
    };
    return {detailFirst:true, width:innerWidth, scroll:document.documentElement.scrollWidth, panel:rect(n),
      header:rect(document.querySelector('header.app-chrome')), heading:rect(n.querySelector('h3')),
      close:rect(n.querySelector('[data-close-detail]')),
      video:rect(n.querySelector('video')), selected:rect(document.querySelector('[data-hit-id][aria-pressed="true"]'))};
  });
  const file = 'search-' + width + '-' + language + '-' + theme + '.png';
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const bytes = await page.screenshot({animations:'disabled'});
  fs.writeFileSync(path.join(dir,file), bytes, {flag:'wx',mode:0o600});
  fs.writeFileSync(path.join(dir,file + '.json'), JSON.stringify(bounds), {flag:'wx',mode:0o600});
  assertDetailBounds(bounds,width);
  return {width,language,theme,bounds,file,sha256:hash(bytes)};
}

// 첫 선택의 실제 응답을 보류한 동안 두 번째 결과로 이동한다. 취소된 요청은 브라우저에서 실패로 관측한다.
async function supersede(page, batch) {
  await select(page,batch,0);
  const held = Promise.withResolvers(), release = Promise.withResolvers(), finished = Promise.withResolvers();
  const match = url => url.pathname === seek && url.searchParams.get('hitId') === batch.items[0].id;
  const media = [];
  const observe = r => { if (r.resourceType() === 'media') media.push(new URL(r.url()).pathname); };
  page.on('request',observe);
  await page.route(match, async route => {
    try {
      const response = await route.fetch({maxRedirects:0});
      assert.equal(response.status(),200);
      held.resolve(route.request());
      await release.promise;
      await route.fulfill({response});
      finished.resolve();
    } catch (error) { held.reject(error); finished.resolve(error); }
  });
  try {
    const [issued,intercepted] = await Promise.all([page.waitForRequest(r => match(new URL(r.url()))),
      held.promise,page.locator(play).press('Enter')]);
    checkRecordingRequest(page,issued,intercepted);
    checkOriginalSeek(new URL(issued.url()).searchParams,batch,0);
    const cancelled = page.waitForEvent('requestfailed', r => r===issued);
    await select(page,batch,1);
    release.resolve();
    const [request,error] = await Promise.all([cancelled,finished.promise]);
    assert.match(request.failure()?.errorText || '', /ABORTED|CANCEL/i);
    if (error && !/abort|cancel|closed|interception/i.test(error.message)) throw error;
    assert.equal(await page.locator(player).count(),0);
    assert.deepEqual(media,[]);
    return {aborted:true, lateMediaRequests:media.length};
  } finally {
    release.resolve();
    await page.unroute(match);
    page.off('request',observe);
  }
}

async function leavePlayingPage(page, base) {
  // pagehide의 제품 종료 처리 뒤 기존 요소의 연결·재생 상태를 같은 출처의 다음 문서에서 읽는다.
  await page.evaluate(selector => {
    const video = document.querySelector(selector);
    window.addEventListener('pagehide', () => {
      sessionStorage.setItem('search-test-release', JSON.stringify({
        paused:video.paused, noSource:!video.hasAttribute('src') && !video.srcObject,
      }));
    }, {once:true});
  }, player);
  await Promise.all([page.waitForURL(base + '/ops/home'),page.locator('nav.image-nav-tabs a[href="/ops/home"]').click()]);
  const result = await page.evaluate(() => {
    const value = sessionStorage.getItem('search-test-release');
    sessionStorage.removeItem('search-test-release');
    return JSON.parse(value);
  });
  assert.deepEqual(result,{paused:true,noSource:true});
  return result;
}

async function deniedViewer(context, base, test, urls, input) {
  const page = await context.newPage();
  const response = await page.goto(base + test.route);
  assert.equal(response.status(),403);
  assert.equal(new URL(page.url()).pathname,test.route);
  assert.equal(await page.locator('#opsSearchForm, [data-search-detail], video').count(),0);
  const privateContent = /passwordHash|tokenHash|debugCounters|mediaRelpath|sourceUrl|rtsp:\/\/|search-frame-|track-ui/i;
  const visible = await page.locator('body').innerText();
  assert(!privateContent.test(visible) && !visible.includes(input.segment));
  const statuses = [];
  for (const url of urls) {
    assert.equal(new URL(url).origin,base);
    const result = await context.request.get(url,{maxRedirects:0});
    assert.equal(result.status(),403);
    const body = await result.text();
    assert(!privateContent.test(body) && !body.includes(input.segment) && !body.includes('playbackUrl'));
    statuses.push({path:new URL(url).pathname,status:result.status()});
  }
  return {normal:{role:'viewer',routeStatus:response.status()},error:statuses,boundary:{noPlayer:true,noSearchData:true}};
}

// 같은 브라우저의 아직 열린 상세가 로그아웃 뒤 다음 요청에서 폐기되는지 확인한다.
async function checkSearchLogout(page, test, latest, input, record) {
  const base = new URL(test.route,page.url()).origin;
  await page.locator('#opsSearchStatus').getByText('Known time 2 · Unknown time 0 · This page 2', {exact:true}).waitFor();
  assert.equal(await page.locator('.search-titlebar span').innerText(),'Results 2');
  assert.equal(await page.locator('#opsSearchNext').isVisible(),false);
  await select(page,latest,0);
  const logout = await page.context().request.post(base + '/logout',{headers:{Origin:base},maxRedirects:0});
  record('logout',{status:logout.status()});
  assert.equal(logout.status(),302);
  const [loggedOut] = await Promise.all([recordingResponse(page,seek),
    page.locator(play).press('Enter')]);
  record('logout-seek',{status:loggedOut.status()});
  assert.equal(loggedOut.status(),401);
  checkOriginalSeek(new URL(loggedOut.url()).searchParams,latest,0);
  const notice = page.getByRole('alert');
  const login = page.getByRole('button',{name:'Sign in again',exact:true});
  await login.waitFor({state:'visible'});
  assert(await login.evaluate(n=>n===document.activeElement));
  const restricted = await page.locator('#opsSearchForm, [data-search-detail], video, img, [data-hit-id]').count();
  const leaksSegment = (await page.locator('body').innerText()).includes(input.segment);
  const recovery = {label:await login.innerText(), warning:await notice.innerText(),
    language:await page.locator('html').getAttribute('lang')};
  assert.equal(recovery.label, 'Sign in again');
  assert.equal(recovery.warning, 'Your session has ended.');
  assert.match(recovery.language, /^en(?:-|$)/);
  assert.equal(restricted,0);
  assert(!leaksSegment);
  await page.keyboard.press('Enter');
  await page.waitForURL(base+'/login');
  recovery.href=new URL(page.url()).pathname;
  record('logout-dom',{...recovery,restricted,leaksSegment});
  assert.equal(recovery.href,'/login');
  return {logout:loggedOut.status(),recovery};
}

// 검색의 재생·프레임 근거를 바꾸지 않고, 단일 이벤트에 대응하는 표시 시각만 대조한다.
async function checkEventClock(context,base,test,input){
  const page=await context.newPage();
  try{
    await page.route(u=>u.pathname===search,async route=>{
      const response=await route.fetch(),data=await response.json();
      data.items[0].eventIds=['stored-clock'];
      data.items[1].eventIds=['canonical-clock'];
      await route.fulfill({response,json:data});
    });
    const sources=await (await context.request.get(base+'/ops/api/sources')).json();
    const alias=sources.sources.find(s=>s.sourceId==='9001').canonicalSourceKey;
    assert(alias && alias!=='9001');
    await page.route(u=>u.pathname==='/ops/api/events/status' && u.searchParams.has('eventId'),route=>{
      const params=new URL(route.request().url()).searchParams,eventId=params.get('eventId');
      const direct=eventId==='stored-clock',channelId=direct?'9001':alias;
      const records=params.has('channelId') && params.get('channelId')!==channelId?[]:[
        {channelId,eventId,eventType:'presence',timeBasis:'media-pts-ms',
          updateTime:500,timeAnchorUtcMs:0,recordedAtMs:input.anchor+(direct?43000:47000)}];
      return route.fulfill({json:{records:{hasMore:false,truncated:false,records}}});
    });
    await page.goto(base+test.route);
    const batch=await submit(page,test,input);
    const expected=new Date(input.anchor+43000).toISOString().slice(11,19);
    const first=page.locator(rows).first();
    await first.locator('.search-hit-time').filter({hasText:expected}).waitFor({timeout:5000});
    await first.click();
    await page.locator(detail+' h3').filter({hasText:expected}).waitFor({timeout:5000});
    assert.equal(await first.getAttribute('data-hit-id'),batch.items[0].id);
    console.log('PASS search event storage clock in list and detail');
    const second=page.locator(rows).nth(1).locator('.search-hit-time');
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('ops-camera-access-ended',{detail:false})));
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    assert.deepEqual(await page.locator(rows+' .search-hit-time').allInnerTexts(),
      [expected,new Date(input.anchor+47000).toISOString().slice(11,19)]);
    assert.equal(await second.isVisible(),true);
    console.log('PASS canonical binding and unrelated photo access failure');
  }finally{await page.close();}
}

export async function checkSearch(browser, handle, feature, isolate, input, dir) {
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const [test,denied] = cases;
  const admin = await roleContext(browser,runtime,test.role,isolate);
  let actionError;
  try {
    const {context} = admin;
    await checkEventClock(context,base,test,input);
    const page = await context.newPage();
    await observeVideo(page);
    assert.equal((await page.goto(base + test.route)).status(),200);
    const batch = await submit(page,test,input);
    const stale = await supersede(page,batch);
    const first = await exact(page,batch,1,input);
    const media = await context.request.get(first.before.url,{maxRedirects:0});
    assert.equal(media.status(),200);
    assert.equal(hash(await media.body()),input.sha256);
    const old = await page.locator(player).elementHandle();
    await select(page,batch,0);
    const switched = await released(old);
    const second = await exact(page,batch,0,input);
    assert.equal(first.before.url,second.before.url);
    const captures = [];
    for (const [width,language,theme] of widths) captures.push(await layout(page,batch,width,language,theme,0,dir));
    const closed = await closeSelection(page,0);
    await select(page,batch,1);
    const missing = await missingOriginal(page,batch,input,first);
    const restored = await exact(page,batch,1,input);
    assert.equal(restored.seekUrl, first.seekUrl);
    const edited = await page.locator(player).elementHandle();
    await page.locator('#opsSearchTrack').fill('changed');
    const filtered = await released(edited);
    assert.equal(await page.locator(rows).count(),0);
    const departing = await submit(page,test,input);
    await select(page,departing,0);
    await exact(page,departing,0,input);
    const left = await leavePlayingPage(page,base);
    const viewer = await roleContext(browser,runtime,denied.role,isolate);
    let refusal;
    try {
      refusal = await deniedViewer(viewer.context,base,denied,[base + search + '?' + batch.query,first.seekUrl,first.before.url],input);
      viewer.clean();
    } finally { await viewer.context.close(); }

    assert.equal((await page.goto(base + test.route)).status(),200);
    await page.locator('header.app-chrome .language-select').selectOption('en');
    await page.locator('html[lang="en"]').waitFor();
    const evidence = fs.openSync(path.join(dir,'search-detail-expiry.jsonl'),'wx',0o600);
    const record = (stage, fields) => fs.writeSync(evidence,JSON.stringify({at:new Date().toISOString(),stage,...fields})+'\n');
    let expiryResult;
    try { expiryResult = await evictedSelection(page,test,input,record); }
    finally { fs.closeSync(evidence); }
    const {expiry,logout} = expiryResult;
    admin.clean();
    const result = (definition, observations) => ({...definition,result:'PASS',
      oracleSha256:feature.files[definition.oracle],...observations});
    return [result(test,{normal:{first,second,sha256:input.sha256},error:{...logout,missing,restored,expiry},
      boundary:{stale,switched,closed,filtered,left,captures}}),result(denied,refusal)];
  } catch (error) { actionError = error; throw error; }
  finally {
    try { await admin.context.close(); }
    catch (error) {
      if (actionError) throw new AggregateError([actionError,error],'Search detail observation and context cleanup failed');
      throw error;
    }
  }
}
