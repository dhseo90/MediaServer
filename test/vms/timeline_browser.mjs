// 파일 용도: 격리 녹화의 UTC와 표시 프레임, 선택 취소·반환, 운영 권한을 실제 화면에서 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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

async function query(page,anchor,snapshot) {
  // datetime-local은 브라우저 시간대, 선택 입력은 UTC다.
  const [start,end] = await page.evaluate(ms => [ms,ms+60000].map(value =>
    new Date(value-new Date(value).getTimezoneOffset()*60000).toISOString().slice(0,16)),anchor);
  await page.locator('#opsRecordingStartTime').fill(start);
  await page.locator('#opsRecordingEndTime').fill(end);
  const [response] = await Promise.all([page.waitForResponse(matches(timeline)),
    page.locator('#opsRecordingChannelFilter').selectOption('9001')]);
  assert.equal(response.status(),200);
  const params = new URL(response.url()).searchParams;
  assert.equal(params.get('channelId'),'9001');
  assert.equal(params.get('startTimeMs'),String(anchor));
  assert.equal(params.get('endTimeMs'),String(anchor+60000));
  if(snapshot)Object.assign(snapshot,await response.json());
  await page.locator('#opsRecordingTimelineRows button').first().waitFor();
  return response.url();
}

async function refusal(page,ms,reason) {
  const [response] = await Promise.all([page.waitForResponse(matches(seek)),page.locator(submit).press('Enter')]);
  assert.equal(response.status(),200);
  assert.equal(new URL(response.url()).searchParams.get('utcNs'),nanos(ms));
  assert.deepEqual(await response.json(),{seekAvailable:false,reason});
  const status = page.locator('[data-timeline-phase="'+reason+'"]');
  await status.waitFor();
  assert.equal(await page.locator(player).count(),0);
  const notice = await status.innerText();
  assert.match(notice,reason==='timeline-gap' ? /원본이 없습니다|No original covers/ : /오차 범위|uncertainty interval/);
  return {reason,notice};
}

// 보류한 실제 성공 응답을 새 선택 뒤에 돌려준다. 첫 요청 취소와 뒤늦은 미디어 요청을 함께 확인한다.
async function supersede(page,anchor) {
  const held = Promise.withResolvers(), release = Promise.withResolvers(), done = Promise.withResolvers();
  const origin = new URL(page.url()).origin;
  const match = url => url.origin === origin && url.pathname === seek && url.searchParams.get('utcNs') === nanos(anchor+1016);
  await page.route(match,async route => {
    try {
      const response = await route.fetch({maxRedirects:0});
      assert.equal(response.status(),200);
      assert.equal((await response.json()).seekAvailable,true);
      held.resolve();
      await release.promise;
      await route.fulfill({response});
      done.resolve();
    } catch (error) { held.reject(error); done.resolve(error); }
  });
  try {
    await page.locator(utc).fill(iso(anchor+1016));
    await Promise.all([held.promise,page.waitForRequest(r => match(new URL(r.url()))),page.locator(submit).click()]);
    await page.locator('#opsRecordingOriginalView').click();
    assert.equal(await page.locator('[data-timeline-phase="loading"]').count(),1);
    const cancelled = page.waitForEvent('requestfailed',r => match(new URL(r.url())));
    await page.locator(utc).fill(iso(anchor+1000));
    const uncertain = await refusal(page,anchor+1000,'timeline-uncertain');
    release.resolve();
    const [request,error] = await Promise.all([cancelled,done.promise]);
    assert.match(request.failure()?.errorText || '',/ABORTED|CANCEL/i);
    if (error && !/abort|cancel|interception/i.test(error.message)) throw error;
    assert.equal(await page.locator('[data-timeline-phase="timeline-uncertain"]').count(),1);
    assert.equal(await page.locator(player).count(),0);
    return {uncertain,cancelled:true};
  } finally {
    release.resolve();
    await page.unroute(match);
  }
}

async function boundaries(page,anchor,items) {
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
  assert.deepEqual(await page.locator('.recording-axis time').allTextContents(),[iso(anchor),iso(anchor+60000)]);
  let opened = 0;
  const count = request => { if (matches(media)(request)) opened++; };
  page.on('request',count);
  try {
    await page.locator(utc).fill(iso(anchor+60000));
    assert(await page.locator(submit).isDisabled());
    assert.equal(await page.locator(utc).getAttribute('aria-invalid'),'true');
    await page.locator('.recording-band.continuous').click();
    const selected = Date.parse(await page.locator(utc).inputValue());
    assert(Math.abs(selected-anchor-30000)<500);
    const gap = await refusal(page,selected,'timeline-gap');
    // 정수 경계와 겹치는 소수점 입력도 원본 선택으로 대체하지 않아야 한다.
    const utcNs=nanos(selected)+'.5';
    const reject=await page.request.get(new URL(seek,page.url()).href,
      {params:{channelId:'9001',utcNs},maxRedirects:0});
    const raw=await reject.body();
    const fractional={utcNs,status:reject.status(),bodySha256:createHash('sha256').update(raw).digest('hex')};
    assert.equal(fractional.status,400);
    assert.equal(JSON.parse(raw).error,'timeline-query');
    const stale = await supersede(page,anchor);
    assert.equal(opened,0);
    return {endExcluded:true,gap,stale,opened,fractional};
  } finally { page.off('request',count); }
}

// currentTime만으로는 인접 프레임을 구분할 수 없어 마지막으로 화면에 제출된 프레임의 PTS를 읽는다.
async function observeFrames(page) {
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

async function exact(page,input) {
  const ms = input.anchor+1016;
  await page.locator(utc).fill(iso(ms));
  const [response,transfer] = await Promise.all([page.waitForResponse(matches(seek)),
    page.waitForResponse(r => matches(media)(r) && r.request().resourceType()==='media'),
    page.locator(submit).press('Enter')]);
  assert.equal(response.status(),200);
  const answer = await response.json();
  assert.equal(answer.seekAvailable,true);
  assert.equal(answer.channelId,'9001');
  assert.equal(answer.utcNs,nanos(ms));
  assert.equal(answer.segmentId,input.segment);
  assert.equal(answer.provenance,'estimated');
  assert.equal(answer.uncertaintyNs,'2001000');
  assert.equal(answer.targetSeconds,1);
  assert(Math.abs(answer.frameDurationSeconds-1/30)<1e-6);
  assert.match(answer.binding,/^[a-f0-9]{64}$/);
  const url = new URL(transfer.url());
  assert.equal(url.origin,new URL(page.url()).origin);
  assert.deepEqual(Object.fromEntries(url.searchParams),{channelId:'9001',utcNs:nanos(ms),binding:answer.binding});
  assert.equal(transfer.status(),206);
  assert.equal(transfer.headers()['cache-control'],'no-store');
  const range = transfer.headers()['content-range'];
  assert.match(range,/^bytes \d+-\d+\/\d+$/);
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
  return {seekUrl:response.url(),mediaUrl:url.href,frame,range,sha256:input.sha256,uncertaintyNs:answer.uncertaintyNs};
}

async function layout(page,dir,width,language,theme) {
  await page.setViewportSize({width,height:1000});
  const header = page.locator('header.app-chrome');
  await header.locator('.language-select').selectOption(language);
  if (await page.locator('html').getAttribute('data-theme')!==theme) await header.locator('#themeToggleBtn').click();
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
    assert(!body.includes(input.segment));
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
  return {normal:{role:'viewer',routeStatus:response.status()},error:statuses,boundary:{noPlayer:true,noRecordingData:true}};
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
    assert.equal((await page.goto(base+test.route)).status(),200);
    const window=runtime.durationIteration?{}:null;
    const list = await query(page,recordingInput.anchor,window);
    const refusals = await boundaries(page,recordingInput.anchor,window?.items);
    const {seekUrl,mediaUrl,...normal} = await exact(page,recordingInput);
    const captures = [];
    for (const width of [320,390,1600]) {
      for (const language of ['ko','en']) {
        for (const theme of ['light','dark']) captures.push(await layout(page,dir,width,language,theme));
      }
    }
    const switched = await switchToFile(page,recordingInput);
    assert.equal((await page.goto(base+'/ops/events')).status(),200);
    await query(page,recordingInput.anchor);
    assert.equal(await page.locator('#opsRecordingSeek, .recording-clock').count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(admin.blocked,[]);
    const viewer = await roleContext(browser,runtime,denied.role,isolateContext);
    let refusal;
    try {
      refusal = await deniedViewer(viewer.context,base,denied.route,[list,seekUrl,mediaUrl],recordingInput);
      assert.deepEqual(viewer.blocked,[]);
    } finally { await viewer.context.close(); }
    const result = (definition,observations) => ({...definition,result:'PASS',
      oracleSha256:feature.files[definition.oracle],...observations});
    return [result(test,{normal,error:refusals,boundary:{captures,switched,eventsWithoutClock:true}}),result(denied,refusal)];
  } finally { await admin.context.close(); }
}
