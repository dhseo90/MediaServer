// 파일 용도: 로컬 영상의 실제 룰·저장 결과를 운영 화면 및 시청자 응답과 대조한다.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {roleContext,mediaPath} from './live_browser.mjs';
import {consoleAppearance} from './ui_observation.mjs';

// 이전 회전 뒤 시계가 하루 되돌아가도 새 파일 두 개가 저장 순서대로 앞에 와야 한다.
export function checkRotation(tool,dir,file,channel){
  const root=fs.mkdtempSync(path.join(dir,'rollback-'));
  const previous='events.'+(Date.now()+86400000)+'.1.jsonl';
  const legacy=JSON.stringify({channelId:'retired',eventId:'legacy',eventType:'presence',
    timeBasis:'utc-ms',startTime:1,updateTime:1,endTime:1})+'\n';
  fs.writeFileSync(path.join(root,previous),legacy);
  execFileSync(tool,[file,channel],{stdio:'inherit',env:{...process.env,
    MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED:'1',MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH:path.join(root,'events.jsonl'),
    MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED:'1',MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR:path.join(root,'snapshots'),
    MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_FILE_BYTES:'1',MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED:'0'}});
  const files=fs.readdirSync(root),read=name=>fs.readFileSync(path.join(root,name),'utf8');
  const rotated=files.filter(f=>/^events\.\d+\.\d+\.jsonl$/.test(f)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  assert.equal(read(previous),legacy);
  assert.equal(rotated.length,3);
  assert.equal(rotated[0],previous);
  const original=[...rotated.slice(1),'events.jsonl'].map(name=>read(name).trim());
  assert.deepEqual(original.map(line=>JSON.parse(line).updateTime),[1000,2000,3000]);
  assert(original.every(line=>JSON.parse(line).recordedAtMs>0));
  assert.deepEqual(read(files.find(name=>name.includes('.compact.'))).trim().split('\n').sort(),original.sort());
  console.log('PASS rollback, rotation, recovery, byte-identical compaction');
}

export function prepareEventTime(dir,sources,binary){
  const tool=path.join(dir,'event-time');
  execFileSync('python3',['-B','scripts/internal/recording_archive_fixture.py','test/vms/event_time_seed.cpp',
    path.join(path.dirname(binary),'libmedia_server_runtime.a'),'-o',tool],{stdio:'inherit'});
  const camera=sources.find(s=>s.enabled && s.file==='sample_h264.mp4');
  checkRotation(tool,dir,mediaPath(camera.file),camera.canonicalSourceKey);
  const before=Date.now();
  execFileSync(tool,[mediaPath(camera.file),camera.canonicalSourceKey],{stdio:'inherit',env:{...process.env,
    MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED:'1',MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH:path.join(dir,'events.jsonl'),
    MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED:'1',MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR:path.join(dir,'snapshots'),
    MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED:'0'}});
  return {before,after:Date.now()};
}

export async function checkEventTime(browser,{runtime},isolate,input){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const base=runtime.httpBase,output=process.env.VMS_EVENT_TIME_CAPTURES;
  const rows=fs.readFileSync(runtime.eventStoragePath,'utf8').trim().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(rows.map(r=>[r.timeBasis,r.timeAnchorUtcMs,r.updateTime]),
    [1000,2000,3000].map(pts=>['media-pts-ms',0,pts]));
  const last=rows.at(-1),failures=[];
  async function check(name,fn){
    try{await fn();console.log('PASS',name);}
    catch(e){failures.push(name);console.error('FAIL',name,e.message.slice(0,175));}
  }
  const page=await context.newPage();
  page.setDefaultTimeout(6500);
  await page.setViewportSize({width:1440,height:900});
  const show=async route=>{
    await page.goto(base+'/ops/'+route);
    await consoleAppearance(page,'ko','dark');
  };
  const capture=async name=>{
    if(!output)return;
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));});
    await page.screenshot({path:path.join(output,name+'.png')});
  };
  try{
    await check('server builds new unanchored records with a real UTC creation time',async()=>{
      for(const r of rows){
        assert(Number.isSafeInteger(r.recordedAtMs) && r.recordedAtMs>=input.before && r.recordedAtMs<=input.after);
        assert.equal(r.timeAnchorPtsMs,0);
        assert(fs.statSync(r.snapshotPath).size>0);
      }
    });
    const expected=r=>new Date(r.recordedAtMs).toISOString();
    for(const route of ['home','dashboard'])await check(route+' recent storage clocks and exact totals',async()=>{
      await show(route);
      const links=page.locator('.overview-feed a[href*="/ops/events#"]');
      await links.first().waitFor();
      assert.equal(await links.count(),3);
      for(const [i,r] of rows.toReversed().entries()){
        const clock=links.nth(i).locator('time');
        assert.notEqual(await clock.innerText(),'—');
        assert.equal(await clock.getAttribute('datetime'),expected(r));
      }
      if(route==='dashboard'){
        const cells=await page.locator('[data-camera] td:last-child').allTextContents();
        assert(cells.includes('3') && cells.every(n=>/^(0|3)$/.test(n)));
        const bars=await page.locator('[data-hourly] rect title').allTextContents();
        assert.equal(bars.length,24);
        assert.equal(bars[new Date(last.recordedAtMs).getHours()],new Date(last.recordedAtMs).getHours()+'시 3건');
      }
      await page.waitForFunction(()=>[...document.querySelectorAll('.overview-feed a[href*="/ops/events#"]')].every(a=>a.querySelector('img')?.naturalWidth>0));
      await capture(route);
    });
    await check('event list and detail label storage time and keep original identity',async()=>{
      await show('events');
      const button=page.locator('[data-open-event="'+last.eventId+'"]');
      const label=await button.locator('[data-event-time]').innerText();
      assert.match(label,/^\d\d:\d\d:\d\d$/);
      assert.equal(label,new Date(last.recordedAtMs).toTimeString().slice(0,8));
      await button.click();
      const detail=page.locator('article.event-detail');
      assert.equal(await detail.getAttribute('data-event-update-time'),String(last.updateTime));
      assert((await detail.innerText()).includes(label));
      assert.match(await detail.innerText(),/저장 시각/);
      await page.click('#eventSnapshot');
      await page.locator('#eventMessage[data-state=ready]').waitFor();
      await capture('events');
    });
    await check('Ops live uses the same times in storage order',async()=>{
      await show('live');
      const cards=page.locator('#liveDockEvents .live-dock-event');
      await cards.first().waitFor();
      assert.equal(await cards.count(),3);
      for(const [i,r] of rows.toReversed().entries()){
        assert.equal(await cards.nth(i).locator('time').count(),1);
        assert.equal(await cards.nth(i).locator('time').getAttribute('datetime'),expected(r));
      }
    });
    await check('viewer sees its event without the storage field',async()=>{
      const viewer=await roleContext(browser,runtime,'viewer',isolate);
      try{
        const response=await viewer.context.request.get(base+'/client/api/views/'+runtime.auth.defaultViewId+'/events?limit=6');
        assert.equal(response.status(),200);
        const payload=await response.json();
        assert(payload.events.recent.some(r=>r.eventId===last.eventId));
        assert(!JSON.stringify(payload).includes('recordedAtMs'));
        assert.deepEqual(viewer.blocked,[]);
      }finally{await viewer.context.close();}
    });
    assert.deepEqual(blocked,[]);
    assert.deepEqual(failures,[]);
  }finally{await context.close();}
}
