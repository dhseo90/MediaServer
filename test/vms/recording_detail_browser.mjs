// 파일 용도: 실제 파생 녹화와 같은 사건의 장면, 자료 중복·부재·권한 회수와 접힌 상태의 조작을 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {roleContext} from './live_browser.mjs';
import {prepareRecordingInput as seed} from './search_detail_browser.mjs';
import {prepareRecordingInput as evidence} from './events_browser.mjs';
import {consoleAppearance} from './ui_observation.mjs';
import {checkBandSelection,observeFrames} from './timeline_browser.mjs';

const id='search-derived';
export function prepareRecordingDetail(dir,sources,binary){
  // 두 채널·파생 파일을 만드는 기존 입력만 사용한다. 장시간 검사 실행과는 별개다.
  const input=evidence(dir,sources,binary,{input:seed(dir,sources,binary,'duration')});
  const file=path.join(dir,'events.jsonl');
  const original=fs.readFileSync(file,'utf8');
  const row=original.trim().split('\n').map(line=>JSON.parse(line)).find(r=>r.eventId==='desk-both');
  const snapshotPath=path.join(path.dirname(row.snapshotPath),id+'.snapshot.jpg');
  const manifest=file=>file.replace(/\.jpg$/,'.json');
  const hook=JSON.parse(fs.readFileSync(manifest(row.snapshotPath)));
  fs.copyFileSync(row.snapshotPath,snapshotPath,fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(manifest(snapshotPath),JSON.stringify({...hook,eventId:id,mediaPath:snapshotPath}),{flag:'wx'});
  const record={...row,timeBasis:'media-pts-ms',timeAnchorUtcMs:0,recordedAtMs:input.anchor+33000,eventId:id,snapshotPath,clipPath:'',recordingLinkId:'event-reference-search'};
  const foreign={...record,channelId:'9002',eventType:'LineCrossing',snapshotPath:''};
  const missing=original+JSON.stringify(foreign)+'\n';
  const aliasRow={...record,channelId:sources.find(s=>s.sourceId==='9001').canonicalSourceKey,snapshotPath:''};
  assert(aliasRow.channelId && aliasRow.channelId!=='9001');
  const alias=missing+JSON.stringify(aliasRow)+'\n';
  const conflict=alias+JSON.stringify(record)+'\n';
  const unique=missing+JSON.stringify(record)+'\n';
  const duplicate=unique+JSON.stringify({...record,updateTime:record.updateTime+1})+'\n';
  fs.writeFileSync(file,unique);
  return {input,missing,alias,conflict,unique,duplicate};
}

export async function checkRecordingDetail(browser,{runtime},isolate,fixture){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const {input}=fixture;
  const page=await context.newPage(),errors=[],failures=[];
  page.on('pageerror',e=>errors.push(e.name));
  const files=page.locator('#recordingFiles'),precise=page.locator('.recording-clock details');
  const row=page.locator('#recordingEvents button'),photo=row.locator('[data-ops-scene-photo]');
  const channel=page.locator('#opsRecordingChannelFilter');
  const load=async value=>{
    const [response]=await Promise.all([page.waitForResponse(r=>{
      const u=new URL(r.url());
      return u.pathname==='/ops/api/recordings/timeline' && u.searchParams.get('channelId')===value &&
        u.searchParams.get('startTimeMs')===String(input.anchor);
    }),channel.selectOption(value)]);
    assert.equal(response.status(),200);
    const rows=(await response.json()).items.filter(item=>item.kind==='event');
    assert.equal(rows.length,value==='9001'?30:0);
    assert(rows.every(r=>r.eventId===id && r.channelId===value));
    await page.waitForFunction(count=>document.querySelectorAll('#recordingEvents button').length===count,value==='9001'?1:0);
  };
  async function check(name,action){
    try{await action();console.log('PASS',name);}
    catch(error){failures.push(name);console.error('FAIL',name,error.message.slice(0,280));}
  }
  try{
    await page.route('**/ops/api/recordings/status',async route=>{
      const response=await route.fetch();
      const data=await response.json();
      data.degraded=true;
      data.channels[0].active=false;
      data.channels[0].storageBlocked=true;
      await route.fulfill({response,json:data});
    });
    await observeFrames(page);
    await page.goto(runtime.httpBase+'/ops/recordings');
    await channel.locator('option[value="9002"]').waitFor({state:'attached'});
    const [start,end]=await page.evaluate(t=>[t,t+60000].map(ms=>new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)),input.anchor);
    await page.locator('#opsRecordingStartTime').fill(start);
    await page.locator('#opsRecordingEndTime').fill(end);
    await load('9001');
    await consoleAppearance(page,'ko','dark');
    await check('folded files and precise UTC',async()=>{
      for(const selector of ['#opsRecordingOriginalView','#opsRecordingListStatus','#opsRecordingTimelineRows button','#opsRecordingUtc','#opsRecordingSeek','#recording-clock-help']){
        const control=page.locator(selector).first();
        assert.equal(await control.count(),1,selector);
        assert(!await control.isVisible(),selector);
      }
      assert.equal(await files.locator('summary').count(),1);
      assert.equal(await precise.locator('summary').count(),1);
      const legend=page.locator('.recording-key');
      assert.equal(await legend.locator('i').count(),3);
      assert((await legend.innerText()).length<42);
      await precise.locator('summary').click();
      assert.match(await page.locator('#recording-clock-help').innerText(),/원본 프레임.*파일 처음/);
      await precise.locator('summary').click();
    });
    await check('storage and channel warnings outside files',async()=>{
      const status=await page.locator('.recording-rail').innerText();
      for(const text of ['저장소 복구 중 또는 성능 저하','녹화 중 아님','저장 공간 차단'])assert(status.includes(text),text);
    });
    await check('invalid interval visible while folded',async()=>{
      await page.locator('#opsRecordingEndTime').fill(await page.evaluate(t=>new Date(t-60000-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),input.anchor));
      await page.locator('#opsRecordingLoad').click();
      assert.match(await page.locator('.recording-rail').innerText(),/올바른 시작·종료 시간을 선택/);
      assert(!await files.evaluate(d=>d.open));
    });
    await page.locator('#opsRecordingEndTime').fill(end);
    const timeline=url=>url.pathname==='/ops/api/recordings/timeline';
    await page.route(timeline,r=>r.fulfill({status:503,json:{error:'unavailable'}}));
    try{
      const [failed]=await Promise.all([page.waitForResponse(r=>timeline(new URL(r.url()))),
        page.locator('#opsRecordingLoad').click()]);
      assert.equal(failed.status(),503);
      await page.waitForFunction(()=>!document.querySelector('#opsRecordingLoad').disabled);
      await check('query failure visible while folded',async()=>{
        assert.match(await page.locator('.recording-rail').innerText(),/녹화 구간을 불러오지 못했습니다/);
        assert(!await files.evaluate(d=>d.open));
      });
    }finally{await page.unroute(timeline);}
    await load('9001');
    assert.doesNotMatch(await page.locator('.recording-rail').innerText(),/올바른 시작·종료|녹화 구간을 불러오지/);
    await check('no placeholder after successful query',async()=>{
      assert.equal(await page.locator('#recordingQueryNotice').textContent(),'');
    });
    await check('unique stored event and JPEG',async()=>{
      await row.filter({hasText:'구역 침입'}).waitFor({timeout:5000});
      const bytes=await photo.evaluate(async img=>{
        await img.decode();
        if(!img.naturalWidth)throw Error('no decoded image');
        return Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()));
      });
      assert.equal(createHash('sha256').update(Buffer.from(bytes)).digest('hex'),input.snapshot);
      await row.click();
      assert.equal(await page.locator('#opsRecordingPlayer').getAttribute('src'),'/ops/api/recordings/media/'+input.timeline.mixed.derived);
      assert(!await files.evaluate(d=>d.open));
    });
    await load('9002');
    assert.equal(await photo.count(),0);
    assert(!(await page.locator('#recordingEvents').innerText()).includes('구역 침입'));
    await check('pointer and keyboard verified seek',()=>checkBandSelection(page,input.timeline));
    if(!failures.includes('unique stored event and JPEG')){
      const held=Promise.withResolvers(),release=Promise.withResolvers(),finished=Promise.withResolvers();
      const exact=url=>url.pathname==='/ops/api/events/status' && url.searchParams.get('eventId')===id;
      await page.route(exact,async route=>{
        try{
          const response=await route.fetch();
          assert.equal(response.status(),200);
          held.resolve(route.request());
          await release.promise;
          await route.fulfill({response});
          finished.resolve();
        }catch(e){held.reject(e);finished.resolve(e);}
      });
      try{
        await load('9001');
        const issued=await held.promise;
        const aborted=page.waitForEvent('requestfailed',r=>r===issued);
        await load('9002');
        release.resolve();
        const [request,error]=await Promise.all([aborted,finished.promise]);
        assert.match(request.failure().errorText,/ABORTED|CANCEL/i);
        if(error && !/abort|cancel|interception/i.test(error.message))throw error;
        assert.equal(await row.count(),0);
        assert.equal(await photo.count(),0);
        console.log('PASS retired response during camera change');
      }finally{release.resolve();await page.unroute(exact);}
      for(const state of ['missing','duplicate','alias','conflict','unique']){
        fs.writeFileSync(runtime.eventStoragePath,fixture[state]);
        const response=page.waitForResponse(r=>{
          const u=new URL(r.url());
          return u.pathname==='/ops/api/events/status' && u.searchParams.get('eventId')===id && u.searchParams.get('channelId')==='9001';
        });
        await load('9001');
        const answer=await response;
        assert.equal(answer.status(),200);
        assert.equal((await answer.json()).records.records.length,{missing:0,duplicate:2,alias:0,conflict:1,unique:1}[state]);
        if(state==='alias'||state==='conflict'){
          await check('recording '+state,async()=>{
            await page.waitForFunction(()=>document.querySelector('#recordingEvents button')?.getAttribute('aria-busy')==='false');
            if(state==='alias'){
              assert.match(await row.innerText(),/구역 침입/);
              assert.equal(await row.locator('time').innerText(),new Date(input.anchor+33000).toTimeString().slice(0,8));
            }else assert.match(await row.innerText(),/이벤트 녹화/);
          });
        }else if(state==='unique'){
          await photo.waitFor();
          await check('event display changes without moving the recording',async()=>{
            assert.equal(await row.locator('time').innerText(),new Date(input.anchor+33000).toTimeString().slice(0,8));
          });
        }
        else{
          await page.waitForFunction(()=>document.querySelector('#recordingEvents button')?.getAttribute('aria-busy')==='false');
          assert.match(await row.innerText(),/이벤트 녹화/);
          assert.equal(await photo.count(),0);
        }
        console.log('PASS',state);
      }
      const access=url=>url.pathname==='/ops/api/events/media' && url.searchParams.get('kind')==='access' &&
        url.searchParams.get('channelId')==='9001';
      await page.route(access,route=>route.fulfill({status:403,json:{error:'forbidden'}}));
      await page.waitForResponse(r=>access(new URL(r.url())) && r.status()===403);
      await photo.waitFor({state:'detached'});
      await check('camera access withdrawn with session still active',async()=>{
        assert.match(await row.innerText(),/이벤트 녹화/);
        assert(!(await row.innerText()).includes('구역 침입'));
      });
      await page.unroute(access);
      await load('9002');await load('9001');
      await photo.waitFor();
      const image=await photo.elementHandle();
      await context.clearCookies();
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      const login=page.getByRole('button',{name:'다시 로그인',exact:true});
      await login.waitFor();
      assert.equal(await page.getByRole('alert').innerText(),'로그인이 끝났습니다.');
      assert(await login.evaluate(b=>document.activeElement===b));
      assert(await image.evaluate(img=>!img.isConnected && !img.hasAttribute('src')));
      assert(!(await page.locator('body').innerText()).includes('구역 침입'));
      await page.keyboard.press('Enter');
      await page.waitForURL(runtime.httpBase+'/login');
      console.log('PASS access retired');
    }
    assert.deepEqual(failures,[]);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
