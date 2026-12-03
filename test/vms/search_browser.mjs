// 파일 용도: 격리된 원본의 페이지 순서와 실제 장면 색인, 취소·복구·원본 디코드를 함께 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {prepareRecordingInput as seed, roleContext, observeVideo} from './search_detail_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('search_cases.json', import.meta.url)));
const api = '/ops/api/recordings/';
const match = suffix => url => url.pathname === api + suffix;
const stamp = ms => new Date(ms).toISOString().slice(0,16);
const prefix = visual => visual ? '#opsVisual' : '#opsSearch';
const endpoint = visual => visual ? 'visual-search' : 'search';
const hits = visual => (visual ? '#opsVisualRows' : '#opsSearchRows') + ' button[data-hit-id]';
const state = (page,visual,value) => page.locator(prefix(visual)+'Status[data-state="'+value+'"]').waitFor();

export function validateWorkspaceCases(feature) {
  assert.deepEqual(feature.definition.uiCases,cases);
}

export function prepareRecordingInput(directory,sources,binary) {
  return seed(directory,sources,binary,'pages');
}

async function response(page,button,suffix) {
  const [r] = await Promise.all([page.waitForResponse(r=>match(suffix)(new URL(r.url()))),page.locator(button).click()]);
  assert.equal(r.status(),200,suffix);
  return {body:await r.json(),query:new URL(r.url()).searchParams};
}

async function listing(page,visual,action,input) {
  const id = prefix(visual);
  const {body,query} = await response(page,id+action,endpoint(visual));
  await state(page,visual,'ready');
  for (const [key,value] of Object.entries({channelIds:'9001',startTimeMs:input.anchor,endTimeMs:input.anchor+60000})) {
    assert.equal(query.get(key),String(value));
  }
  assert.deepEqual(body.appliedQuery.channelIds,['9001']);
  const applied = await page.locator(id+'Applied').innerText();
  for (const part of ['9001',new Date(input.anchor).toISOString(),new Date(input.anchor+60000).toISOString()]) assert(applied.includes(part));
  assert.deepEqual(await page.locator(hits(visual)).evaluateAll(rows=>rows.map(r=>r.dataset.hitId)),body.items.map(i=>i.id));
  return {body,query,applied};
}

// 보류한 실제 응답은 취소 뒤에만 풀고 브라우저의 요청 종료와 빈 결과를 모두 확인한다.
async function interrupt(page,visual) {
  const id = prefix(visual), route = match(endpoint(visual));
  const held = Promise.withResolvers(), release = Promise.withResolvers(), finished = Promise.withResolvers();
  const handler = async intercepted => {
    try {
      const product = await intercepted.fetch();
      assert.equal(product.status(),200);
      held.resolve();
      await release.promise;
      await intercepted.fulfill({response:product});
      finished.resolve();
    } catch (error) {
      held.reject(error);
      finished.resolve(error);
    }
  };
  await page.route(route,handler);
  try {
    const [request] = await Promise.all([page.waitForRequest(r=>route(new URL(r.url()))),page.locator(id+'Submit').click()]);
    await held.promise;
    await state(page,visual,'loading');
    const aborted = page.waitForEvent('requestfailed',r=>r===request);
    await page.locator(id+'Cancel').click();
    release.resolve();
    assert.match((await aborted).failure().errorText,/ABORTED|CANCEL/i);
    const error=await finished.promise;
    if (error && !/abort|cancel|closed|interception/i.test(error.message)) throw error;
    await state(page,visual,'cancelled');
  } finally {
    release.resolve();
    await page.unroute(route,handler);
  }
  assert.equal(await page.locator(hits(visual)).count(),0);
  await page.route(route,r=>r.fulfill({status:503,json:{error:'temporarily-unavailable'}}),{times:1});
  const [failed] = await Promise.all([page.waitForResponse(r=>route(new URL(r.url()))),page.locator(id+'Submit').click()]);
  assert.equal(failed.status(),503);
  await state(page,visual,'error');
  assert.equal(await page.locator(hits(visual)).count(),0);
  assert((await page.locator(id+'Status').innerText()).trim());
  return {cancelled:true,injectedStatus:503};
}

async function playback(page,visual,item,index,input) {
  const scope = visual ? '#opsVisualRows' : '#opsSearchRows';
  await page.locator(hits(visual)).nth(index).click();
  const {body,query} = await response(page,scope+' [data-play-original]',endpoint(visual)+'/seek');
  assert.equal(query.get('hitId'),item.id);
  assert.equal(body.playable,true);
  assert.equal(body.seekAvailable,true);
  assert.equal(body.playbackUrl,api+'media/'+input.segment);
  const expected = visual ? Number(BigInt(item.timeNs)-BigInt(input.anchor)*1000000n)/1e9 : 0.1;
  assert(expected>=0 && expected<4 && Math.abs(body.targetSeconds-expected)<1/30);
  const selector = scope+' video';
  await page.waitForFunction(({selector,expected})=>{
    const v=document.querySelector(selector);
    return v && !v.error && !v.seeking && v.readyState>=2 && Math.abs(v.currentTime-expected)<=1/30 &&
      window.searchReadback(v)?.mediaTimes.some(t=>Math.abs(t-expected)<=1/30);
  },{selector,expected});
  const video = page.locator(selector);
  const seen = await video.evaluate(v=>({url:v.currentSrc,time:v.currentTime,decoded:window.searchReadback(v).mediaTimes}));
  assert.equal(seen.url,new URL(body.playbackUrl,page.url()).href);
  const file = await page.request.get(seen.url,{maxRedirects:0});
  assert.equal(file.status(),200);
  assert.equal(createHash('sha256').update(await file.body()).digest('hex'),input.sha256);
  return {expected,seen,sha256:input.sha256};
}

async function capture(page,dir,visual) {
  const files=[];
  for (const [width,language,theme] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]) {
    await page.setViewportSize({width,height:1000});
    const header=page.locator('header.app-chrome');
    await header.locator('.language-select').selectOption(language);
    if (await page.locator('html').getAttribute('data-theme')!==theme) await header.locator('#themeToggleBtn').click();
    await page.locator('html[lang="'+language+'"][data-theme="'+theme+'"]').waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for (const area of ['Form','Rows']) {
      const panel=page.locator(prefix(visual)+area);
      await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
      const file='search-'+endpoint(visual)+'-'+width+'-'+area+'.png';
      await page.screenshot({path:path.join(dir,file)});
      files.push(file);
    }
  }
  return files;
}

async function pages(page,input,dir) {
  await page.locator('#opsSearchChannels').selectOption('9001');
  await page.locator('#opsSearchStart').fill(stamp(input.anchor));
  await page.locator('#opsSearchEnd').fill(stamp(input.anchor+60000));
  await page.locator('#opsSearchObject').fill('ball');
  await page.locator('#opsSearchTrack').fill('track-pages');
  await page.locator('#opsSearchLimit').selectOption('20');
  const error=await interrupt(page,false);
  const first=await listing(page,false,'Submit',input);
  assert.equal(first.body.knownCount,21);
  assert.equal(first.body.items.length,20);
  assert(first.body.nextCursor && first.body.snapshotId && first.applied.includes('track-pages'));
  const last=await listing(page,false,'Next',input);
  assert.equal(last.query.get('cursor'),first.body.nextCursor);
  assert.equal(last.body.snapshotId,first.body.snapshotId);
  assert.equal(last.body.items.length,1);
  assert(await page.locator('#opsSearchNext').isDisabled());
  const expected=Array.from({length:23},(_,i)=>69-3*i).filter(n=>n!==30 && n!==60).map(n=>'search-frame-'+n);
  assert.deepEqual([...first.body.items,...last.body.items].map(i=>i.observationId),expected);
  const decoded=await playback(page,false,last.body.items[0],0,input);
  const files=await capture(page,dir,false);
  const old=await page.locator('#opsSearchRows video').elementHandle();
  const back=await listing(page,false,'Prev',input);
  assert(!back.query.has('cursor'));
  assert.deepEqual(back.body.items.map(i=>i.observationId),expected.slice(0,20));
  assert(await old.evaluate(v=>!v.isConnected && v.paused && !v.getAttribute('src')));
  return {normal:{expected,decoded},error,boundary:{files,sameSnapshot:true,previous:true}};
}

async function scenes(page,input,dir) {
  // 표본이 실제로 게시된 뒤에만 검색한다. 준비 실패나 빈 색인은 성공으로 간주하지 않는다.
  const until=Date.now()+30000;
  let status;
  do {
    status=(await response(page,'#opsVisualRefresh','visual-search/status')).body;
    if (status.searchAvailable && status.index?.channels.some(c=>c.channelId==='9001' && c.indexedFrames>0)) break;
    await delay(300);
  } while (Date.now()<until);
  assert(status.searchAvailable && status.index?.channels.some(c=>c.channelId==='9001' && c.indexedFrames>0),JSON.stringify(status));
  await page.locator('#opsSearchToVisual').click();
  await state(page,true,'copied');
  await page.locator('#opsVisualText').fill('A moving ball');
  await page.locator('#opsVisualThreshold').fill('-1');
  await page.locator('#opsVisualEnd').fill(stamp(input.anchor));
  await page.locator('#opsVisualSubmit').click();
  await state(page,true,'error');
  await page.locator('#opsVisualEnd').fill(stamp(input.anchor+60000));
  const error=await interrupt(page,true);
  const {body,applied}=await listing(page,true,'Submit',input);
  assert.equal(body.appliedQuery.text,'A moving ball');
  assert(applied.includes('A moving ball') && body.items.length>0);
  const used=await page.locator('#opsVisualUsedIndex').innerText();
  assert(body.index.instanceId && used.includes(body.index.instanceId));
  for (const hit of body.items) assert(hit.channelId==='9001' && hit.kind==='representative-frame' && Number.isFinite(hit.score));
  // 작성기가 앵커부터 30fps 120장을 기록한다. 1초 간격이면 순위와 무관하게 네 원본만 남는다.
  const times=body.items.map(hit=>BigInt(hit.timeNs)).sort();
  assert.deepEqual(times,[0,1,2,3].map(seconds=>BigInt(input.anchor+seconds*1000)*1000000n));
  for (const hit of body.items) {
    const pts=BigInt(hit.timeNs)-BigInt(input.anchor)*1000000n;
    assert.equal(hit.id,'frame:'+input.segment.length+':'+input.segment+':'+pts);
  }
  const index=body.items.findIndex(hit=>BigInt(hit.timeNs)>BigInt(input.anchor)*1000000n);
  assert(index>=0);
  const decoded=await playback(page,true,body.items[index],index,input);
  // 현재 상태 조회가 실패해도 이미 사용한 색인의 출처는 보존한다.
  const refresh=match('visual-search/status');
  await page.route(refresh,r=>r.fulfill({status:503,json:{error:'unavailable'}}),{times:1});
  const [failed]=await Promise.all([page.waitForResponse(r=>refresh(new URL(r.url()))),page.locator('#opsVisualRefresh').click()]);
  assert.equal(failed.status(),503);
  await page.locator('[data-testid="ops-visual-search"] [role="alert"]').first().waitFor();
  assert.equal(await page.locator('#opsVisualCoverage').count(),0);
  assert(await page.locator('#opsVisualSubmit').isDisabled());
  assert.equal(await page.locator('#opsVisualUsedIndex').innerText(),used);
  await response(page,'#opsVisualRefresh','visual-search/status');
  await page.locator('#opsVisualSubmit:enabled').waitFor();
  assert.equal(await page.locator('#opsVisualUsedIndex').innerText(),used);
  const files=await capture(page,dir,true);
  return {normal:{decoded,applied,used},error:{...error,invalidRange:true,refreshFailureRecovered:true},boundary:{files,count:body.items.length}};
}

export async function checkWorkspace(browser,handle,feature,isolate,input,dir) {
  const admin=await roleContext(browser,handle.runtime,'admin',isolate);
  try {
    const page=await admin.context.newPage();
    await observeVideo(page);
    assert.equal((await page.goto(handle.runtime.httpBase+cases[0].route)).status(),200);
    const outcomes=[];
    for (const [i,run] of [pages,scenes].entries()) {
      const observations=await run(page,input,dir);
      outcomes.push({...cases[i],result:'PASS',oracleSha256:feature.files[cases[i].oracle],...observations});
      fs.writeFileSync(path.join(dir,'search-step-'+i+'.json'),JSON.stringify(observations),{flag:'wx'});
    }
    admin.clean();
    return outcomes;
  } finally { await admin.context.close(); }
}
