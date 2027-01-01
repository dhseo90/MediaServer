// 파일 용도: 격리된 원본의 페이지 순서와 실제 장면 색인, 취소·복구·원본 디코드를 함께 대조한다.
import {consoleAppearance} from './ui_observation.mjs';
import {captureConsole} from './console_capture.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {prepareRecordingInput as seed, recordingResponse, checkRecordingRequest, openRecordingSearch, refreshVisualIndex,
  checkSearchQuery, checkSearchRows, checkOriginalSeek, roleContext, observeVideo} from './search_detail_browser.mjs';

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
  const [r] = await Promise.all([recordingResponse(page,api+suffix),page.locator(button).click()]);
  assert.equal(r.status(),200,suffix);
  return {body:await r.json(),query:new URL(r.url()).searchParams};
}

async function listing(page,visual,action,input,cursor) {
  const id = prefix(visual);
  const {body,query} = await response(page,id+action,endpoint(visual));
  await state(page,visual,'ready');
  checkSearchQuery(query,input,{visual,pages:true,cursor});
  const applied=await checkSearchRows(page,visual,body,input,true);
  return {body,query,applied};
}

// 보류한 실제 응답은 취소 뒤에만 풀고 브라우저의 요청 종료와 빈 결과를 모두 확인한다.
async function interrupt(page,visual,input) {
  const id = prefix(visual), route = match(endpoint(visual));
  const held = Promise.withResolvers(), release = Promise.withResolvers(), finished = Promise.withResolvers();
  const handler = async intercepted => {
    try {
      const product = await intercepted.fetch({maxRedirects:0});
      assert.equal(product.status(),200);
      held.resolve(intercepted.request());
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
    const [request,intercepted] = await Promise.all([page.waitForRequest(r=>route(new URL(r.url()))),
      held.promise,page.locator(id+'Submit').click()]);
    checkRecordingRequest(page,request,intercepted);
    checkSearchQuery(new URL(request.url()).searchParams,input,{visual,pages:true});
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
  const [failed] = await Promise.all([recordingResponse(page,api+endpoint(visual)),page.locator(id+'Submit').click()]);
  assert.equal(failed.status(),503);
  checkSearchQuery(new URL(failed.url()).searchParams,input,{visual,pages:true});
  await state(page,visual,'error');
  assert.equal(await page.locator(hits(visual)).count(),0);
  assert((await page.locator(id+'Status').innerText()).trim());
  return {cancelled:true,injectedStatus:503};
}

export async function checkWorkspacePlayback(page,visual,listing,index,input) {
  const scope = visual ? '#opsVisualRows' : '#opsSearchRows';
  const {items,snapshotId}=listing.body,item=items[index];
  const row=page.locator(hits(visual)).nth(index);
  assert.equal(await row.getAttribute('data-hit-id'),item.id);
  await row.click();
  await page.locator(hits(visual)+'[aria-pressed="true"]').waitFor();
  assert.equal(await row.getAttribute('aria-pressed'),'true');
  const {body,query} = await response(page,scope+' [data-play-original]',endpoint(visual)+'/seek');
  checkOriginalSeek(query,{query:listing.query,snapshot:snapshotId,items},index,visual);
  assert.equal(body.hitId,item.id);
  assert.equal(body.playable,true);
  assert.equal(body.seekAvailable,true);
  assert.equal(body.playbackUrl,api+'media/'+input.segment);
  const expected = visual ? Number(BigInt(item.timeNs)-BigInt(input.anchor)*1000000n)/1e9
    : Number(/^search-frame-(\d+)$/.exec(item.observationId)?.[1])/30;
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

// 선택 행과 제목의 실제 글자 범위를 기록한다. 화면 밖이나 고정 탐색에 가린 위치는 표시 근거가 아니다.
async function geometry(panel,settle) {
  return panel.evaluate(async (root,settle)=>{
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    const read=()=>{
      const selected=root.querySelector('button[aria-pressed="true"][data-hit-id]');
      const heading=root.querySelector('[data-search-detail] h3');
      const video=root.querySelector('video');
      const box=node=>{
        const range=document.createRange();
        range.selectNodeContents(node);
        const r=range.getBoundingClientRect(),style=getComputedStyle(node);
        const points=[0.1,0.5,0.9].flatMap(x=>[0.1,0.5,0.9].map(y=>
          node.contains(document.elementFromPoint(r.left+x*r.width,r.top+y*r.height))));
        return {text:node.textContent,x:Math.floor(r.left),y:Math.floor(r.top),
          w:Math.ceil(r.width),h:Math.ceil(r.height),color:style.color,visibility:style.visibility,
          clear:r.width>0 && r.height>0 && r.left>=0 && r.right<=innerWidth &&
            r.top>=document.querySelector('header.app-chrome').getBoundingClientRect().bottom &&
            r.bottom<=innerHeight && points.every(Boolean)};
      };
      return {cameraName:document.querySelector('#opsSearchChannels option[value="9001"]').textContent,id:selected.dataset.hitId,scrollY,listScroll:selected.parentElement.scrollTop,
        row:box(selected.querySelector('strong')),heading:box(heading),video:video.currentSrc,
        ready:video.readyState,labels:[...root.querySelectorAll('dt')].map(n=>n.textContent)};
    };
    let last=read();
    if (!settle) return last;
    await document.fonts.ready;
    for (let same=0,n=0;n<60;n++) {
      await frame();
      const next=read();
      same=JSON.stringify(last)===JSON.stringify(next) ? same+1 : 0;
      if (same>=3) return next;
      last=next;
    }
    throw Error('Search result geometry did not settle');
  },settle);
}

// PNG의 글자 영역에 실제 명암 차이가 있어야 한다. 최종 내용·가독성은 원본을 별도 검토한다.
async function pixels(page,bytes,boxes) {
  return page.evaluate(async ({png,boxes})=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'}));
    try {
      const canvas=document.createElement('canvas');
      canvas.width=bitmap.width; canvas.height=bitmap.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(bitmap,0,0);
      return boxes.map(({x,y,w,h,clear})=>{
        if (!clear) return null;
        const data=ctx.getImageData(x,y,w,h).data;
        let low=255,high=0;
        for (let i=0;i<data.length;i+=4) {
          const l=(data[i]*3+data[i+1]*6+data[i+2])/10;
          low=Math.min(low,l); high=Math.max(high,l);
        }
        return Math.round(high-low);
      });
    } finally { bitmap.close(); }
  },{png:bytes.toString('base64'),boxes});
}

// 실제 캡처와 종료 후 판독은 같은 화면 배치와 명암 기준을 적용한다.
export function assertSearchCapture({view,contrast},id,source,width,settle,required) {
  assert.equal(view.id,id,'wrong visible search hit');
  assert.equal(view.video,source,'wrong visible search hit');
  assert(view.ready>=2 && [view.row,view.heading].every(box=>Object.hasOwn(view,'cameraName') ? view.cameraName==='UI Fulltest Sample H264' && box.text.includes(view.cameraName) : /\b9001\b/.test(box.text)),'wrong search caption: '+JSON.stringify([view.cameraName,view.row.text,view.heading.text]));
  if (required) assert(view[required].clear===true,required+' obscured at '+width);
  assert.equal(contrast.length,2,'missing search contrast');
  for (const [index,box] of [view.row,view.heading].entries()) {
    const value=contrast[index];
    if (!box.clear) { assert.equal(value,null); continue; }
    assert([box.x,box.y,box.w,box.h].every(Number.isFinite) && box.w>0 && box.h>0 &&
      box.x>=0 && box.x+box.w<=width+1 && box.y>=0 && box.y+box.h<=1001,'invalid visible search bounds');
    assert(Number.isFinite(value) && value>=0 && value<=255 && (!settle || value>=45),'blank search text');
  }
}

async function capture(page,dir,visual) {
  const files=[],panel=page.locator(prefix(visual)+'Rows');
  const id=await panel.locator('[data-hit-id][aria-pressed="true"]').getAttribute('data-hit-id');
  const source=await panel.locator('video').evaluate(v=>v.currentSrc);
  for (const [width,language,theme] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]) {
    await page.setViewportSize({width,height:1000});
    await consoleAppearance(page,language,theme);
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const save=async (name,settle,required)=>{
      const file='search-'+endpoint(visual)+'-'+width+'-'+name+'.png';
      const view=await geometry(panel,settle);
      assert.equal(view.cameraName, 'UI Fulltest Sample H264', 'capture camera name');
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const bytes=await page.screenshot({path:path.join(dir,file)});
      const contrast=await pixels(page,bytes,[view.row,view.heading]);
      const record={file,language,theme,view,contrast,sha256:createHash('sha256').update(bytes).digest('hex')};
      fs.writeFileSync(path.join(dir,file+'.json'),JSON.stringify(record),{flag:'wx',mode:0o600});
      files.push(record);
      assertSearchCapture(record,id,source,width,settle,required);
    };
    await page.locator(prefix(visual)+'Form').evaluate(el=>el.scrollIntoView({block:'center'}));
    await save('Form',false);
    await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
    await save('Rows',false);
    await save('Settled',true);
    const immediate=files.at(-2).view, settled=files.at(-1).view;
    assert.deepEqual([settled.scrollY,settled.listScroll],[immediate.scrollY,immediate.listScroll]);
    await panel.locator('[data-hit-id][aria-pressed="true"]').evaluate(el=>el.scrollIntoView({block:'center'}));
    await save('Selected',true,'row');
    await panel.locator('h3').evaluate(el=>el.scrollIntoView({block:'start'}));
    await save('Detail',true,'heading');
  }
  return files;
}

async function pages(page,input,dir) {
  await page.locator('#opsSearchChannels').selectOption('9001');
  await page.locator('#opsSearchStart').fill(stamp(input.anchor));
  await page.locator('#opsSearchEnd').fill(stamp(input.anchor+60000));
  const object=page.locator('#opsSearchObject');
  for(const button of ['Cancel','ToVisual','Refresh','Event'])assert.equal(await page.locator('#opsSearch'+button).isVisible(),false,button);
  assert.equal(await page.locator('#opsSearchSubmit').innerText(),'검색');
  assert.equal(await page.locator('#opsSearchForm [data-time-preset]').evaluateAll(nodes=>new Set(nodes.map(n=>n.offsetTop)).size),1);
  await object.fill('person');
  await object.blur();
  assert.equal(await object.inputValue(),'사람');
  await object.fill('ball');
  const advanced=page.locator('#opsSearchForm details.search-extra');
  assert.equal(await advanced.count(),1,'advanced search filters need a disclosure');
  assert.equal(await advanced.evaluate(el=>el.open),false);
  await advanced.locator(':scope > summary').click();
  await page.locator('#opsSearchTrack').fill('track-pages');
  await page.locator('#opsSearchLimit').selectOption('20');
  const error=await interrupt(page,false,input);
  const first=await listing(page,false,'Submit',input);
  assert.equal(first.body.knownCount,21);
  assert.equal(first.body.items.length,20);
  assert(first.body.nextCursor && first.body.snapshotId && first.applied.includes('track-pages'));
  if(process.env.VMS_CONSOLE_CAPTURES){
    await checkWorkspacePlayback(page,false,first,0,input);
    await captureConsole(page,'ops-search');
  }
  const last=await listing(page,false,'Next',input,first.body.nextCursor);
  assert.equal(last.query.get('cursor'),first.body.nextCursor);
  assert.equal(last.body.snapshotId,first.body.snapshotId);
  assert.equal(last.body.items.length,1);
  assert(await page.locator('#opsSearchNext').isDisabled());
  const expected=Array.from({length:23},(_,i)=>69-3*i).filter(n=>n!==30 && n!==60).map(n=>'search-frame-'+n);
  assert.deepEqual([...first.body.items,...last.body.items].map(i=>i.observationId),expected);
  const decoded=await checkWorkspacePlayback(page,false,last,0,input);
  const files=await capture(page,dir,false);
  const old=await page.locator('#opsSearchRows video').elementHandle();
  // 같은 ID의 이름만 바꾼 상태 응답으로 재생 중 상세의 최신화를 확인한다.
  await old.evaluate(v=>{v.loop=true;return v.play();});
  await page.locator('#opsSearchRows [data-play-original]').waitFor({state:'hidden'});
  const name='새 카메라 이름';
  await page.route(match('status'),async route=>{
    const response=await route.fetch(),dto=await response.json();
    dto.channels.find(c=>c.channelId==='9001').displayName=name;
    await route.fulfill({response,json:dto});
  },{times:1});
  await page.locator('#opsSearchRefresh').click();
  const selected=page.locator('#opsSearchRows [data-hit-id][aria-pressed="true"]');
  await selected.getByText(name,{exact:true}).waitFor();
  assert.equal(await selected.getAttribute('data-hit-id'),last.body.items[0].id);
  assert((await page.locator('#opsSearchRows h3').innerText()).startsWith(name+' · '));
  assert(await old.evaluate(v=>v===document.querySelector('#opsSearchRows video') && !v.paused && v.isConnected));
  await page.locator('#opsSearchRefresh').click();
  await selected.getByText('UI Fulltest Sample H264',{exact:true}).waitFor();
  assert((await page.locator('#opsSearchRows h3').innerText()).startsWith('UI Fulltest Sample H264 · '));
  await page.locator('a[href="#opsVisualTitle"]:visible').click();
  await page.locator('#opsVisualForm').waitFor();
  assert(await old.evaluate(v=>!v.isConnected && v.paused && !v.getAttribute('src')), 'inactive search retained its player');
  await page.locator('a[href="#opsSearchTitle"]:visible').click();
  const back=await listing(page,false,'Prev',input);
  assert(!back.query.has('cursor'));
  assert.deepEqual(back.body.items.map(i=>i.observationId),expected.slice(0,20));
  assert(await old.evaluate(v=>!v.isConnected && v.paused && !v.getAttribute('src')));
  // 다음 페이지는 같은 snapshot을 이어가고 첫 페이지 복귀는 다시 조회한다.
  const pages=[first,last,back].map(({body,query,applied})=>({
    snapshot:body.snapshotId,cursor:query.get('cursor'),nextCursor:body.nextCursor,applied,
    hits:body.items.map(item=>item.observationId)}));
  return {normal:{expected,decoded},error,boundary:{files,pages,sameSnapshot:true,previous:true}};
}

async function scenes(page,input,dir) {
  // 표본이 실제로 게시된 뒤에만 검색한다. 준비 실패나 빈 색인은 성공으로 간주하지 않는다.
  const until=Date.now()+30000;
  let status;
  do {
    status=await refreshVisualIndex(page);
    if (status.searchAvailable && status.index?.channels.some(c=>c.channelId==='9001' && c.indexedFrames>0)) break;
    await delay(300);
  } while (Date.now()<until);
  assert(status.searchAvailable && status.index?.channels.some(c=>c.channelId==='9001' && c.indexedFrames>0),JSON.stringify(status));
  await page.locator('a[href="#opsSearchTitle"]:visible').click();
  await page.locator('#opsSearchToVisual').click();
  await state(page,true,'copied');
  await page.locator('#opsVisualText').fill('A moving ball');
  await page.locator('#opsVisualThreshold').fill('-1');
  await page.locator('#opsVisualEnd').fill(stamp(input.anchor));
  await page.locator('#opsVisualSubmit').click();
  await state(page,true,'error');
  await page.locator('#opsVisualEnd').fill(stamp(input.anchor+60000));
  const error=await interrupt(page,true,input);
  const scene=await listing(page,true,'Submit',input),{body,applied}=scene;
  assert.equal(body.appliedQuery.text,'A moving ball');
  assert(applied.includes('A moving ball') && body.items.length>0);
  const usedIndex=page.locator('#opsVisualUsedIndex');
  assert.equal(await usedIndex.isVisible(),false);
  await usedIndex.locator('..').locator('summary').click();
  await usedIndex.waitFor();
  const used=await usedIndex.innerText();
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
  const decoded=await checkWorkspacePlayback(page,true,scene,index,input);
  // 현재 상태 조회가 실패해도 이미 사용한 색인의 출처는 보존한다.
  const refresh=match('visual-search/status');
  await page.route(refresh,r=>r.fulfill({status:503,json:{error:'unavailable'}}),{times:1});
  const [failed]=await Promise.all([recordingResponse(page,api+'visual-search/status'),page.locator('#opsVisualRefresh').click()]);
  assert.equal(failed.status(),503);
  assert.equal(new URL(failed.url()).search,'');
  await page.locator('[data-testid="ops-visual-search"] [role="alert"]').first().waitFor();
  assert.equal(await page.locator('#opsVisualCoverage').count(),0);
  assert(await page.locator('#opsVisualSubmit').isDisabled());
  assert.equal(await page.locator('#opsVisualUsedIndex').innerText(),used);
  await refreshVisualIndex(page);
  await page.locator('#opsVisualSubmit:enabled').waitFor();
  assert.equal(await page.locator('#opsVisualUsedIndex').innerText(),used);
  const files=await capture(page,dir,true);
  const hits=body.items.map(({id,timeNs,kind,score,channelId})=>({id,timeNs,kind,score,channelId}));
  return {normal:{decoded,applied,used,index:body.index.instanceId,hits},
    error:{...error,invalidRange:true,refreshFailureRecovered:true},boundary:{files,count:body.items.length}};
}

export async function checkWorkspace(browser,handle,feature,isolate,input,dir) {
  const admin=await roleContext(browser,handle.runtime,'admin',isolate);
  try {
    const page=await admin.context.newPage();
    await observeVideo(page);
    await openRecordingSearch(page,handle.runtime.httpBase+cases[0].route);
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
