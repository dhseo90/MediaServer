// 파일 용도: 운영 홈의 이벤트 키와 카메라별 실시간 이동, 빈 목록과 부분 조회, 자동 갱신 및 접근 종료를 검증한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {measureOperatorHome} from './shell_browser.mjs';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {roleContext,observeLocalMedia,observeStart,selectedPair,released} from './live_browser.mjs';

export async function checkHome(browser,{runtime},isolate,port){
  const operator=await roleContext(browser,runtime,'operator',isolate);
  try{
    const page=await operator.context.newPage();
    await page.goto(runtime.httpBase+'/ops/home');
    const home=await measureOperatorHome(page);
    assert.deepEqual(home.sizes.map(s=>s.width),[320,390,760,1180]);
    const sources=await (await operator.context.request.get(runtime.httpBase+'/ops/api/sources')).json();
    assert(sources.sources.length>0);
    assert.equal(await page.locator('#homeChannelCount').innerText(),String(sources.sources.length));
    assert.equal(await page.locator('[data-home-camera],[data-home-event],[data-ops-scene-photo]').count(),0);
    assert.match(await page.locator('.home-cameras').innerText(),/조회 권한/);
    assert.deepEqual(operator.blocked,[]);
    // 홈의 수치만 바뀐 반례를 원본 진단 수치와 비교한다. 이동 오류나 자체 단언 실패는 거부로 세지 않는다.
    await page.locator('#homeChannelCount').evaluate(node=>{node.textContent='99999';});
    await assert.rejects(measureOperatorHome(page),error=>error.code==='ERR_ASSERTION' &&
      error.actual===String(sources.sources.length) && error.expected==='99999');
    console.log('PASS operator home layout, diagnostic counts and mismatched count rejection');
  }finally{await operator.context.close();}
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const base=runtime.httpBase,file=runtime.eventStoragePath,original=fs.readFileSync(file);
  const record=seedEventRecordFixture(file,{sourceId:'9001',eventId:'east-entry'});
  const now=Date.now();
  fs.writeFileSync(file,Array.from({length:20},(_,index)=>JSON.stringify({...record,eventId:'front-'+index,
    eventType:'Intrusion',timeBasis:'utc-ms',startTime:now+index,endTime:now+index,updateTime:now+index})).join('\n')+'\n');
  await observeLocalMedia(context,runtime,port,blocked);
  const page=await context.newPage(),calls=[],errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith('/ops/api/'))calls.push(u);});
  const url=base+'/ops/home';
  let mode='idle',visits=0;
  const id=runtime.auth.defaultViewId;
  const load=async key=>{
    mode=key;calls.length=0;
    await page.goto(url+'?visit='+(++visits),{waitUntil:'networkidle'});
    return page.locator('[data-ops-panel=home]').innerText();
  };
  await page.route('**/ops/api/sources',route=>mode==='failure'||mode==='denied'?
    route.fulfill({status:mode==='failure'?503:403,json:{}}):
    route.fulfill({json:{sources:mode==='empty'?[]:[{sourceId:'9001',displayName:'동문',enabled:true}]}}));
  await page.route('**/ops/api/source-health',route=>route.fulfill({json:{sourceHealth:mode==='empty'?[]:[{
    sourceId:'9001',status:'offline',reason:mode==='fault'?'unreachable':'no-subscriber'}]}}));
  await page.route('**/client/api/views',route=>mode==='viewsFailed'?route.fulfill({status:503,json:{}}):
    mode==='noView'?route.fulfill({json:{views:[]}}):route.continue());
  await page.route('**/ops/api/recordings/status',route=>route.fulfill({json:{enabled:true,degraded:false,channels:[]}}));
  try{
    const first=await load('idle');
    assert.equal(await page.locator('[data-home-event]').count(),12,'latest twelve rows');
    assert(!/활성 세션|VA 룰|사용자 수|VLM 준비|확인할 일이/.test(first));
    assert.equal(await page.locator('[data-home-event] .ops-scene-slot').count(),0);
    const latest=page.locator('[data-home-event]').first(),live=page.locator('a[data-home-camera]');
    assert.equal(await latest.getAttribute('href'),'/ops/events#channel=9001&eventId=front-19&updateTime='+(now+19));
    assert.match(await live.innerText(),/동문\s*대기/);
    assert.equal(await live.getAttribute('href'),'/ops/live#view='+encodeURIComponent(id)+'&start=1');
    assert(!calls.some(u=>/runtime|catalog|users|diagnostics/.test(u.pathname)));
    assert.deepEqual(calls.filter(u=>u.pathname.endsWith('/events/status')).map(u=>[u.searchParams.get('order'),u.searchParams.get('limit')]),[['newest','12']]);
    await page.locator('.home-more summary').click();
    assert(await page.locator('.home-more a[href="/ops/vlm"]').isVisible());
    await page.locator('.home-more summary').click();
    await latest.click();
    await page.waitForURL(u=>u.pathname==='/ops/events'&&u.hash.includes('eventId=front-19'));
    await page.locator('.event-detail[data-event-id="front-19"][data-event-channel="9001"][data-event-update-time="'+(now+19)+'"]').waitFor();
    // 사진 경로만 있고 파일이 없으면 확인 중인 자리까지 사라져야 한다.
    const records=fs.readFileSync(file,'utf8');
    const lines=records.trimEnd().split('\n');
    lines[lines.length-1]=JSON.stringify({...JSON.parse(lines.at(-1)),snapshotPath:'absent.jpg'});
    fs.writeFileSync(file,lines.join('\n')+'\n');
    const photoRoute='**/ops/api/events/media?*';
    let finish;
    const release=new Promise(resolve=>finish=resolve);
    await page.route(photoRoute,async route=>{
      if(new URL(route.request().url()).searchParams.get('kind')==='access')return route.fulfill({json:{allowed:true}});
      await release;
      return route.fulfill({status:404,json:{}});
    });
    try{
      await Promise.all([page.waitForRequest(r=>new URL(r.url()).searchParams.get('kind')==='snapshot'),page.goto(url)]);
      assert.match(await latest.innerText(),/사진 확인 중/);
      finish();
      await latest.locator('.ops-scene-slot').waitFor({state:'hidden'});
      assert.doesNotMatch(await latest.innerText(),/사진 확인 중/);
    }finally{finish();await page.unroute(photoRoute);fs.writeFileSync(file,records);}
    assert.match(await load('fault'),/확인할 일이 1건/);
    await page.locator('[data-attention] a[href="/ops/dashboard"]').click();
    await page.waitForURL(base+'/ops/dashboard');
    assert.match(await load('empty'),/첫 카메라/);
    assert(await page.locator('[data-home-empty] a[href="/ops/sources"]').isVisible());
    assert.equal(await page.locator('[data-home-event]').count(),0);
    assert.doesNotMatch(await load('failure'),/첫 카메라|확인할 일이 없습니다|등록된 카메라가 없습니다/);
    assert.match(await page.locator('[data-attention]').innerText(),/일부 상태를 확인할 수 없습니다/);
    await page.route('**/auth/whoami',route=>route.fulfill({json:{authenticated:true,role:'operator',
      username:'observer',scopes:['ops:read','source:read:9001','view:read:other']}}));
    await load('restricted');
    assert.equal(await page.locator('[data-home-camera]').count(),1);
    assert.equal(await live.count(),1,'operator can open a view returned by the live service');
    assert.equal(await live.getAttribute('href'),'/ops/live#view='+encodeURIComponent(id)+'&start=1');
    await page.unroute('**/auth/whoami');
    assert.match(await load('noView'),/라이브 없음/);
    assert.equal(await live.count(),0);
    const unavailable=await load('viewsFailed');
    assert.match(unavailable,/라이브 확인 불가/);
    assert.doesNotMatch(unavailable,/라이브 없음/);
    assert.equal(await live.count(),0);
    await load('idle');
    mode='denied';
    await page.click('#opsHomeRefresh');
    await page.locator('.overview-message[role=alert]').waitFor();
    assert.equal(await page.locator('[data-ops-scene-photo],[data-home-camera],[data-home-event]').count(),0);
    assert(!((await page.locator('body').innerText()).includes('동문')));
    console.log('PASS home events, limited read, fault, empty, partial, permission');
    // 실제 게시 목록에서 첫 타일과 다른 영상으로 이동한다. 조회 실패용 대체 응답을 라이브에 전달하지 않는다.
    for(const path of ['sources','source-health','recordings/status'])await page.unroute('**/ops/api/'+path);
    await page.unroute('**/client/api/views');
    const {sources}=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources,'utf8'));
    const {views}=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.views,'utf8'));
    const other=sources.find(s=>s.enabled && s.kind==='file' && s.file==='va_four_scene_sample.mp4');
    const target=views.find(v=>v.enabled && v.sourceId===other.sourceId);
    assert(target.viewId!==id && target.allowedOverlayModes.includes('va-overlay'));
    await load('real');
    const link=page.locator('a[data-home-camera][href="/ops/live#view='+encodeURIComponent(target.viewId)+'&start=1"]');
    const session=await observeStart(page,{view:target.viewId},()=>link.click());
    const video=page.locator('[data-tile][aria-current=true] video');
    await video.waitFor();await video.scrollIntoViewIfNeeded();
    assert(await selectedPair(video,Date.now()+17000,target.viewId));
    assert.equal(await page.locator('[data-source-view="'+target.viewId+'"]').getAttribute('aria-selected'),'true');
    await page.locator('nav a[href="/ops/home"]').click();
    await released(context,base,session);
    assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
    console.log('PASS home to selected live camera, frame and release');
  }finally{fs.writeFileSync(file,original);await context.close();}
}
