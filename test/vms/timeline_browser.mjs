// 파일 용도: 격리 녹화의 UTC와 표시 프레임, 선택 취소·반환, 운영 권한을 실제 화면에서 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {recordingResponse,checkRecordingRequest,assertSearchRange,markRecordingRequest} from './search_detail_browser.mjs';
import {consoleAppearance} from './ui_observation.mjs';
import {roleContext} from './live_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./timeline_cases.json',import.meta.url)));
const timeline = '/ops/api/recordings/timeline';
const seek = timeline + '/seek';
const media = timeline + '/media';
const clock = '.recording-clock';
const player = clock + ' video';
const utc = '#opsRecordingUtc';
const submit = '#opsRecordingSeek';
const iso = ms => new Date(ms).toISOString();
const nanos = ms => String(BigInt(ms)*1000000n);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const matches = endpoint => response => new URL(response.url()).pathname === endpoint;

export function validateTimelineCases(feature) {
  assert.deepEqual(feature.definition.uiCases,cases);
  assert.deepEqual(cases.map(test => test.id),['VMS-TIMELINE-SEEK','VMS-TIMELINE-DENY']);
}

// 상태 조회가 채널을 채운 뒤 발생시키는 자동 요청은 응답 도착 순서와 무관하게 분리한다.
async function openTimeline(page,url,duration){
  const status=duration?page.waitForRequest(matches('/ops/api/recordings/status')):null;
  const [initial,response]=await Promise.all([page.waitForRequest(matches(timeline)),page.goto(url)]);
  assert.equal(response.status(),200);
  assert(page.url()===url && response.url()===url && !response.request().redirectedFrom() &&
    initial.frame()===page.mainFrame() && new URL(initial.url()).origin===new URL(url).origin &&
    initial.method()==='GET' && !initial.redirectedFrom());
  markRecordingRequest(initial,'automatic-timeline');
  if(!duration)return;
  const request=await status,answer=await request.response();
  checkRecordingRequest(page,request,answer.request());
  assert(answer.status()===200 && answer.url()===new URL('/ops/api/recordings/status',url).href);
  const ids=(await answer.json()).channels.map(c=>c.channelId);
  assert.deepEqual(await page.locator('#opsRecordingChannelFilter option').evaluateAll(nodes=>nodes.map(n=>n.value)),ids);
  const selected=ids.filter(id=>['9001','9002'].includes(id)).sort();
  assert.deepEqual(selected,['9001','9002']);
  return {channels:selected,total:ids.length,sha256:hash(await answer.body())};
}

export async function queryTimeline(page,anchor,segment,snapshot,channelId='9001') {
  // datetime-local은 브라우저 시간대, 선택 입력은 UTC다.
  const [start,end] = await page.evaluate(ms => [ms,ms+60000].map(value =>
    new Date(value-new Date(value).getTimezoneOffset()*60000).toISOString().slice(0,16)),anchor);
  await page.locator('#opsRecordingStartTime').fill(start);
  await page.locator('#opsRecordingEndTime').fill(end);
  const [response]=await Promise.all([recordingResponse(page,timeline),
    page.locator('#opsRecordingChannelFilter').selectOption(channelId)]);
  assert.equal(response.status(),200);
  const params=new URL(response.url()).searchParams;
  assert.deepEqual([...params].sort(),Object.entries({channelId,startTimeMs:String(anchor),
    endTimeMs:String(anchor+60000),offset:'0',limit:'100'}).sort());
  const data=await response.json(),{items,unplacedItems,total,unplacedTotal}=data;
  assert(data.offset===0 && data.limit===100 && Array.isArray(items) && Array.isArray(unplacedItems) && Number.isSafeInteger(total) && total>=0 &&
    Number.isSafeInteger(unplacedTotal) && unplacedTotal>=0 &&
    items.length===Math.min(100,total) && unplacedItems.length===Math.min(100,unplacedTotal));
  const all=items.concat(unplacedItems);
  assert(all.every(i=>i.channelId===channelId && i.itemId && ['event','continuous'].includes(i.kind)) &&
    new Set(all.map(i=>i.itemId)).size===all.length,'foreign or duplicate recording');
  const file=items.filter(i=>i.segmentId===segment && i.kind==='continuous');
  assert(file.length===1 && file[0].playable===true && file[0].playbackUrl==='/ops/api/recordings/media/'+segment,
    'wrong timeline original');
  if(new URL(page.url()).pathname==='/ops/recordings'){
    const files=page.locator('#recordingFiles');
    if(!await files.evaluate(d=>d.open))await files.locator('summary').click();
    const precision=page.locator('#recordingPrecision');
    await precision.locator('summary').waitFor();
    if(!await precision.evaluate(d=>d.open))await precision.locator('summary').click();
  }
  await page.locator('#opsRecordingTimelineRows button').first().waitFor();
  const original=await page.locator('#opsRecordingOriginalView').isChecked();
  const visible=items.filter(i=>original || i.kind==='event' || i.hideByEvent!==true);
  const selected=visible.find(i=>i.kind==='event' && i.playable) ?? visible.find(i=>i.playable);
  for(const [selector,list] of [['Timeline',visible],['Unplaced',unplacedItems]]){
    const nodes=page.locator('#opsRecording'+selector+'Rows button');
    const rendered=await nodes.evaluateAll(buttons=>buttons.map(b=>[b.textContent,b.getAttribute('aria-pressed')]));
    assert.equal(rendered.length,list.length);
    const labels=await page.evaluate(rows=>rows.map(r=>[r.startTimeMs,r.endTimeMs].map(v=>new Date(Number(v)).toLocaleString())),list);
    for(const [i,row] of list.entries()){
      const [text,pressed]=rendered[i];
      assert.match(text,row.kind==='event'?/이벤트|Event/i:/상시녹화|Continuous/i);
      if(selector==='Timeline'){
        assert(Number(row.startTimeMs)<anchor+60000 && Number(row.endTimeMs)>anchor && Number(row.endTimeMs)>Number(row.startTimeMs));
        assert(labels[i].every(value=>text.includes(value)),'wrong displayed timeline range');
      }
      assert.equal(pressed,String(row===selected));
    }
  }
  assert.equal(await page.locator('#opsRecordingPlayer').getAttribute('src'),selected?.playbackUrl??null);
  if(snapshot)Object.assign(snapshot,{items,range:{page:new URL(page.url()).pathname,url:response.url(),
    count:visible.length,unplaced:unplacedItems.length,segment:file[0].segmentId,
    original:file[0].playbackUrl,selected:selected?.playbackUrl??null,bodySha256:hash(await response.body())}});
  return response.url();
}

async function refusal(page,ms,reason,channelId) {
  const [response] = await Promise.all([recordingResponse(page,seek),page.locator(submit).press('Enter')]);
  assert.equal(response.status(),200);
  assert.deepEqual([...new URL(response.url()).searchParams].sort(),[['channelId',channelId],['utcNs',nanos(ms)]]);
  assert.deepEqual(await response.json(),{seekAvailable:false,reason});
  const status = page.locator('[data-timeline-phase="'+reason+'"]');
  await status.waitFor();
  assert.equal(await page.locator(player).count(),0);
  const notice = await status.innerText();
  assert.match(notice,reason==='timeline-unknown' ? /시각이나 구간 대응을 알 수 없습니다|The time mapping is incomplete/ :
    reason==='timeline-gap' ? /원본이 없습니다|No original covers/ : /오차 범위|uncertainty interval/);
  return {channelId,utcNs:nanos(ms),reason,notice};
}

// 보류한 실제 성공 응답을 새 선택 뒤에 돌려준다. 첫 요청 취소와 뒤늦은 미디어 요청을 함께 확인한다.
async function supersede(page,anchor,input) {
  const channelId=input.channelId??'9001';
  const held = Promise.withResolvers(), release = Promise.withResolvers(), done = Promise.withResolvers();
  const origin = new URL(page.url()).origin;
  const match = url => url.origin === origin && url.pathname === seek && url.searchParams.get('utcNs') === nanos(anchor+1016);
  await page.route(match,async route => {
    try {
      const response = await route.fetch({maxRedirects:0});
      assert.equal(response.status(),200);
      const answer=await response.json();
      assert(answer.seekAvailable===true && answer.channelId===channelId && answer.segmentId===input.segment &&
        answer.utcNs===nanos(anchor+1016) && answer.targetSeconds===1);
      held.resolve(route.request());
      await release.promise;
      await route.fulfill({response});
      done.resolve();
    } catch (error) { held.reject(error); done.resolve(error); }
  });
  try {
    await page.locator(utc).fill(iso(anchor+1016));
    const [intercepted,issued]=await Promise.all([held.promise,page.waitForRequest(r => match(new URL(r.url()))),page.locator(submit).click()]);
    checkRecordingRequest(page,issued,intercepted);
    assert.deepEqual([...new URL(issued.url()).searchParams].sort(),[['channelId',channelId],['utcNs',nanos(anchor+1016)]]);
    await page.locator('#opsRecordingOriginalView').click();
    assert.equal(await page.locator('[data-timeline-phase="loading"]').count(),1);
    const cancelled = page.waitForEvent('requestfailed',r => r===issued);
    await page.locator(utc).fill(iso(anchor+1000));
    const uncertain = await refusal(page,anchor+1000,'timeline-uncertain',channelId);
    release.resolve();
    const [request,error] = await Promise.all([cancelled,done.promise]);
    assert.match(request.failure()?.errorText || '',/ABORTED|CANCEL/i);
    if (error && !/abort|cancel|interception/i.test(error.message)) throw error;
    assert.equal(await page.locator('[data-timeline-phase="timeline-uncertain"]').count(),1);
    assert.equal(await page.locator(player).count(),0);
    return {uncertain,cancelled:true,segment:input.segment,channelId,utcNs:nanos(anchor+1016)};
  } finally {
    release.resolve();
    await page.unroute(match);
  }
}

async function verifyBands(page,anchor,items) {
  const bar = page.locator('.recording-band.continuous i:not(.uncertain)');
  await bar.waitFor();
  const fraction = await bar.evaluate(node => node.getBoundingClientRect().width/node.parentElement.clientWidth);
  assert(Math.abs(fraction-4/60)<0.002);
  const expected=(items??[]).filter(r=>r.kind==='event' && Number(r.endTimeMs)>Math.max(anchor,Number(r.startTimeMs)) &&
    Number(r.startTimeMs)<anchor+60000);
  const bars=page.locator('.recording-band.event i');
  assert.equal(await bars.count(),expected.length);
  for(const [i,r] of expected.entries()){
    assert(['desk-both','search-derived'].includes(r.eventId),'event interval from another fixture');
    const width=await bars.nth(i).evaluate(e=>parseFloat(e.style.width));
    assert(Math.abs(width-100*(Math.min(anchor+60000,Number(r.endTimeMs))-Math.max(anchor,Number(r.startTimeMs)))/60000)<0.01);
  }
  // 양 끝의 정확한 UTC와 각 눈금의 현지 표시를 독립적으로 대조한다.
  const ticks=await page.locator('.recording-axis time').evaluateAll(nodes=>nodes.map(n=>[n.dateTime,n.title,n.textContent]));
  const offset=await page.evaluate(ms=>new Date(ms).getTimezoneOffset(),anchor);
  assertTimelineTicks(ticks,anchor,offset);
}

export function assertTimelineTicks(ticks,anchor,offset) {
  assert.deepEqual(ticks,[0,15000,30000,45000,60000].map(delta=>{
    const t=anchor+delta;
    return [iso(t),iso(t),iso(t-offset*60000).slice(11,19)];
  }));
}

async function boundaries(page,input,items) {
  const {anchor,channelId='9001'}=input;
  await verifyBands(page,anchor,items);
  let opened = 0;
  const count = request => { if (matches(media)(request)) opened++; };
  page.on('request',count);
  try {
    await page.locator(utc).fill(iso(anchor+60000));
    assert(await page.locator(submit).isDisabled());
    assert.equal(await page.locator(utc).getAttribute('aria-invalid'),'true');
    // 띠 자체가 탐색을 시작한다. 이어지는 UTC 입력 전에 이 응답의 귀속과 거부를 확인한다.
    const [direct]=await Promise.all([recordingResponse(page,seek),page.locator('.recording-band.continuous').click()]);
    const selected = Date.parse(await page.locator(utc).inputValue());
    assert(Math.abs(selected-anchor-30000)<500);
    assert.equal(direct.status(),200);
    assert.deepEqual([...new URL(direct.url()).searchParams].sort(),[['channelId',channelId],['utcNs',nanos(selected)]]);
    assert.deepEqual(await direct.json(),{seekAvailable:false,reason:'timeline-gap'});
    await page.locator('[data-timeline-phase="timeline-gap"]').waitFor();
    await page.locator(utc).fill(iso(anchor+30000));
    const gap = await refusal(page,anchor+30000,'timeline-gap',channelId);
    // 정수 경계와 겹치는 소수점 입력도 원본 선택으로 대체하지 않아야 한다.
    const utcNs=nanos(selected)+'.5';
    const reject=await page.request.get(new URL(seek,page.url()).href,
      {params:{channelId,utcNs},maxRedirects:0});
    const raw=await reject.body();
    const fractional={channelId,utcNs,status:reject.status(),bodySha256:createHash('sha256').update(raw).digest('hex')};
    assert.equal(fractional.status,400);
    assert.equal(JSON.parse(raw).error,'timeline-query');
    const stale = await supersede(page,anchor,input);
    assert.equal(opened,0);
    return {endExcluded:true,gap,stale,opened,fractional};
  } finally { page.off('request',count); }
}

// currentTime만으로는 인접 프레임을 구분할 수 없어 마지막으로 화면에 제출된 프레임의 PTS를 읽는다.
export async function observeFrames(page) {
  await page.addInitScript(() => {
    const presented = new WeakMap();
    window.timelineFrame = video => presented.get(video);
    document.addEventListener('loadedmetadata',event => {
      const video = event.target;
      if (!video.matches?.('.recording-clock video')) return;
      function frame(_,metadata) {
        presented.set(video,metadata.mediaTime);
        if (video.isConnected) video.requestVideoFrameCallback(frame);
      }
      video.requestVideoFrameCallback(frame);
    },true);
  });
}

async function exact(page,input,keyboard=false) {
  const channelId=input.channelId??'9001';
  const ms = input.anchor+1016;
  const band=page.locator('.recording-band.event');
  if(keyboard){
    await band.press('Home');
    await band.press('ArrowRight');
    for(let i=0;i<16;i++)await band.press('Shift+ArrowRight');
    assert.equal(await page.locator(utc).inputValue(),iso(ms));
  }else await page.locator(utc).fill(iso(ms));
  const [response,transfer] = await Promise.all([recordingResponse(page,seek),
    recordingResponse(page,media,'GET','media'),
    (keyboard?band:page.locator(submit)).press('Enter')]);
  assert.equal(response.status(),200);
  assert.deepEqual([...new URL(response.url()).searchParams].sort(),[['channelId',channelId],['utcNs',nanos(ms)]]);
  const answer = await response.json();
  assert.equal(answer.seekAvailable,true);
  assert.equal(answer.channelId,channelId);
  assert.equal(answer.utcNs,nanos(ms));
  assert.equal(answer.segmentId,input.segment);
  assert.equal(answer.provenance,'estimated');
  assert.equal(answer.uncertaintyNs,'2001000');
  assert.equal(answer.targetSeconds,1);
  assert(Math.abs(answer.frameDurationSeconds-1/30)<1e-6);
  assert.match(answer.binding,/^[a-f0-9]{64}$/);
  const url = new URL(transfer.url());
  assert.equal(url.origin,new URL(page.url()).origin);
  assert.deepEqual([...url.searchParams].sort(),Object.entries({channelId,utcNs:nanos(ms),binding:answer.binding}).sort());
  assert.equal(transfer.status(),206);
  assert.equal(transfer.headers()['cache-control'],'no-store');
  const range = transfer.headers()['content-range'];
  assertSearchRange(range);
  await page.locator('[data-timeline-phase="exact"]').waitFor();
  assert((await page.locator(clock).innerText()).includes('± 2001000 ns'));
  assert.equal(await page.locator('#opsRecordingPlayer').getAttribute('src'),null);
  await page.locator(player).scrollIntoViewIfNeeded();
  await page.waitForFunction(selector => {
    const video = document.querySelector(selector);
    return video?.paused && video.controls && !video.seeking && !video.error && video.readyState>=2 &&
      video.getVideoPlaybackQuality().totalVideoFrames>0 && Math.abs(window.timelineFrame(video)-1)<0.001;
  },player);
  const frame = await page.locator(player).evaluate(video => ({
    pts:window.timelineFrame(video),time:video.currentTime,width:video.videoWidth,height:video.videoHeight
  }));
  assert.equal(Math.round(frame.pts*30),30);
  assert(Math.abs(frame.time-1)<0.001 && frame.width===640 && frame.height===360);
  const file = await page.request.get(url.href,{maxRedirects:0});
  assert.equal(file.status(),200);
  assert.equal(hash(await file.body()),input.sha256);
  return {seekUrl:response.url(),mediaUrl:url.href,frame,range,sha256:input.sha256,uncertaintyNs:answer.uncertaintyNs,
    selection:{channelId,utcNs:answer.utcNs,segment:answer.segmentId,binding:answer.binding,frame:Math.round(frame.pts*30),
      seekSha256:hash(response.url()),mediaSha256:hash(url.href)}};
}

async function layout(page,dir,width,language,theme) {
  await page.setViewportSize({width,height:1000});
  await consoleAppearance(page,language,theme);
  await page.waitForFunction(([lang,mode]) => document.documentElement.lang===lang &&
    document.documentElement.dataset.theme===mode,[language,theme]);
  const panel = page.locator(clock);
  await panel.locator('h4').filter({hasText:language==='en'?'Find the original by time':'시각으로 원본 찾기'}).waitFor();
  await panel.locator('[data-timeline-phase="exact"]').waitFor();
  assert((await panel.innerText()).includes(language==='en'?'Estimated time':'추정 시각'));
  const bounds = await panel.evaluate(node => {
    const controls = [...node.querySelectorAll('.recording-band,input,button,video')].map(control => {
      const {left,right,height} = control.getBoundingClientRect();
      return {left,right,height};
    });
    return {overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,controls};
  });
  assert(bounds.overflow<=1,JSON.stringify(bounds));
  assert.equal(bounds.controls.length,6);
  for (const box of bounds.controls) assert(box.left>=-1 && box.right<=width+1 && box.right>box.left && box.height>0);
  await page.locator(submit).click({trial:true});
  const file = ['timeline',width,language,theme].join('-')+'.png';
  const bytes = await panel.screenshot({path:path.join(dir,file)});
  return {width,language,theme,bounds,file,sha256:hash(bytes)};
}

async function switchToFile(page,input) {
  const video = await page.locator(player).elementHandle();
  await page.locator('#opsRecordingOriginalView').click();
  assert(await video.evaluate(v => v.isConnected && v.readyState>=2 && !v.error));
  assert.equal(await page.locator('#opsRecordingPlayer').getAttribute('src'),null);
  await video.press('Space');
  await page.waitForFunction(selector => {
    const v = document.querySelector(selector);
    return !v.paused && !v.error && v.currentTime>1.1 && window.timelineFrame(v)>1;
  },player);
  await page.locator('#opsRecordingTimelineRows button').filter({hasText:/상시녹화|Continuous/i}).click();
  await page.locator(player).waitFor({state:'detached'});
  const released = await video.evaluate(v => !v.isConnected && v.paused && !v.hasAttribute('src') && !v.srcObject);
  await video.dispose();
  assert(released);
  await page.waitForFunction(() => document.querySelector('#opsRecordingPlayer').readyState>=1);
  const file = await page.locator('#opsRecordingPlayer').evaluate(v => ({
    path:new URL(v.currentSrc).pathname,time:v.currentTime,paused:v.paused
  }));
  assert.deepEqual(file,{path:'/ops/api/recordings/media/'+input.segment,time:0,paused:true});
  return {released,file};
}

async function deniedViewer(context,base,route,urls,input) {
  const page = await context.newPage();
  const response = await page.goto(base+route);
  assert.equal(response.status(),403);
  assert.equal(new URL(page.url()).pathname,route);
  assert.equal(await page.locator('#opsRecordingFilterForm, .recording-clock, video').count(),0);
  function check(body) {
    for(const id of [input.segment,input.timeline?.segment,input.timeline?.mixed.derived])if(id)assert(!body.includes(id));
    assert(!/passwordHash|tokenHash|debugCounters|mediaRelpath|sourceUrl|rtsp:\/\/|playbackUrl|seekAvailable/i.test(body));
  }
  check(await page.locator('body').innerText());
  const statuses = [];
  for (const url of urls) {
    assert.equal(new URL(url).origin,base);
    const result = await context.request.get(url,{maxRedirects:0});
    assert.equal(result.status(),403);
    check(await result.text());
    statuses.push({path:new URL(url).pathname,status:result.status()});
  }
  const boundary={noPlayer:true,noRecordingData:true};
  if(input.timeline)boundary.denials=urls.map(url=>hash(url));
  return {normal:{role:'viewer',routeStatus:response.status()},error:statuses.slice(0,3),boundary};
}

export async function checkTimeline(browser,handle,feature,isolateContext,recordingInput,dir) {
  validateTimelineCases(feature);
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const [test,denied] = cases;
  const admin = await roleContext(browser,runtime,test.role,isolateContext);
  try {
    const page = await admin.context.newPage();
    const errors = [];
    page.on('pageerror',error => errors.push(error.name));
    await observeFrames(page);
    const duration=!!runtime.durationIteration;
    const target=duration?recordingInput.timeline:recordingInput;
    const {anchor}=recordingInput;
    assert(target && target.anchor===anchor);
    const note=(phase,value)=>{
      if(runtime.screenDiagnostic)fs.appendFileSync(path.join(dir,'timeline.jsonl'),
        JSON.stringify({phase,iteration:runtime.durationIteration,atNs:process.hrtime.bigint().toString(),value})+'\n',{mode:0o600});
    };
    const ranges=[],dedicated=[],statuses=[],mixedUrls=[];
    async function lists(route){
      const status=await openTimeline(page,base+route,duration);
      const mixed={},clean={};
      const url=await queryTimeline(page,anchor,recordingInput.segment,duration?mixed:null);
      if(!duration)return {url};
      statuses.push(status);
      ranges.push(mixed.range);
      note('mixed',{status,...mixed.range});
      assert.equal(mixed.range.selected,'/ops/api/recordings/media/'+target.mixed.derived);
      if(route===test.route){
        await verifyBands(page,anchor,mixed.items);
        await page.locator(utc).fill(iso(anchor+1016));
        mixedUrls.push(url,base+seek+'?channelId=9001&utcNs='+nanos(anchor+1016));
        unknown=await refusal(page,anchor+1016,'timeline-unknown','9001');
        note('unknown',unknown);
      }else assert.equal(await page.locator('#opsRecordingSeek, .recording-clock').count(),0);
      const selected=await queryTimeline(page,anchor,target.segment,clean,target.channelId);
      assert.equal(clean.range.selected,clean.range.original);
      dedicated.push(clean.range);
      note('original',clean.range);
      return {url:selected,items:clean.items};
    }
    let unknown;
    const {url:list,items}=await lists(test.route);
    const refusals = await boundaries(page,target,items);
    // 일반 조회의 기본 파일과 같은 카메라를 크게 표시하고, 그 아래에서 시각을 고른다.
    const layoutState=await page.evaluate(()=>{
      const rect=selector=>document.querySelector(selector)?.getBoundingClientRect();
      const cameras=rect('#opsRecordingChannelFilter'), movie=rect('#opsRecordingPlayer'), band=rect('.recording-band');
      return {side:cameras.right<=movie.left,large:movie.width>innerWidth*.6,below:band.top>=movie.bottom,
        camera:document.querySelector('#console-toolbar-host')?.textContent.includes(
          document.querySelector('#opsRecordingChannelFilter').selectedOptions[0].text)??false,
        controls:document.querySelectorAll('#recordingTransport button').length};
    });
    assert.deepEqual(layoutState,{side:true,large:true,below:true,camera:true,controls:3});
    if(duration)refusals.unknown=unknown;
    note('refusals',refusals);
    const {seekUrl,mediaUrl,...normal} = await exact(page,target);
    note('selection',normal);
    const captures = [];
    for (const width of [320,390,1600]) {
      for (const language of ['ko','en']) {
        for (const theme of ['light','dark']) captures.push(await layout(page,dir,width,language,theme));
      }
    }
    const switched = await switchToFile(page,target);
    await lists('/ops/events');
    if(duration)Object.assign(normal,{ranges,dedicated,statuses});
    assert.equal(await page.locator('#opsRecordingSeek, .recording-clock').count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(admin.blocked,[]);
    const viewer = await roleContext(browser,runtime,denied.role,isolateContext);
    let viewerDenial;
    try {
      viewerDenial = await deniedViewer(viewer.context,base,denied.route,[list,seekUrl,mediaUrl,...mixedUrls],recordingInput);
      assert.deepEqual(viewer.blocked,[]);
    } finally { await viewer.context.close(); }
    const result = (definition,observations) => ({...definition,result:'PASS',
      oracleSha256:feature.files[definition.oracle],...observations});
    return [result(test,{normal,error:refusals,boundary:{captures,switched,eventsWithoutClock:true}}),result(denied,viewerDenial)];
  } finally { await admin.context.close(); }
}

// 집중 진단의 격리 컨텍스트만 로그아웃해 본문 교체 시 재생기와 포털의 동시 해제를 확인한다.
export async function checkRecordingRetirement(browser,handle,isolate,input) {
  const {runtime}=handle;
  const grant=await roleContext(browser,runtime,'admin',isolate);
  try {
    const page=await grant.context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await openTimeline(page,runtime.httpBase+'/ops/recordings',false);
    await queryTimeline(page,input.anchor,input.segment);
    await page.waitForFunction(()=>document.getElementById('opsRecordingPlayer')?.readyState>=1);
    const movie=await page.locator('#opsRecordingPlayer').elementHandle();
    const transport=page.locator('#recordingTransport');
    assert.match(await transport.innerText(),/(추정 시각|Estimated time) ± 2\.001 ms/);
    const buttons=transport.locator('button');
    await buttons.first().click();
    await page.waitForFunction(()=>!document.getElementById('opsRecordingPlayer').paused);
    await buttons.first().click();
    assert(await movie.evaluate(v=>v.paused));
    await buttons.nth(2).click();
    assert(await movie.evaluate(v=>v.currentTime===v.duration && v.duration===4));
    await buttons.nth(1).click();
    assert.equal(await movie.evaluate(v=>v.currentTime),0);
    await grant.context.clearCookies();
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const login=page.getByRole('button',{name:'다시 로그인',exact:true});
    await login.waitFor();
    assert.equal(await page.getByRole('alert').innerText(),'로그인이 끝났습니다.');
    assert(await login.evaluate(b=>document.activeElement===b));
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    assert(await movie.evaluate(v=>!v.isConnected && !v.srcObject && v.paused && !v.getAttribute('src')));
    await page.keyboard.press('Enter');
    await page.waitForURL(runtime.httpBase+'/login');
    assert.deepEqual(errors,[]);
    assert.deepEqual(grant.blocked,[]);
  } finally { await grant.context.close(); }
}

// 실제 시간 띠에서 발생한 조회와 키보드 이동을 수동 UTC와 같은 프레임 판정으로 대조한다.
export async function checkBandSelection(page,input){
  const band=page.locator('.recording-band.continuous');
  assert.equal(await band.getAttribute('role'),'slider');
  const [response]=await Promise.all([recordingResponse(page,seek),band.click()]);
  const ms=Date.parse(await page.locator(utc).inputValue());
  assert(Math.abs(ms-input.anchor-30000)<500);
  assert.equal(new URL(response.url()).searchParams.get('utcNs'),nanos(ms));
  assert.deepEqual(await response.json(),{seekAvailable:false,reason:'timeline-gap'});
  await page.locator('[data-timeline-phase="timeline-gap"]').waitFor();
  await exact(page,input,true);
  assert(!await page.locator(utc).isVisible());
}
