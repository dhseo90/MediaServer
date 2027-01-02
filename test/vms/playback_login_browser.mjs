// 파일 용도: 실제 원본을 멈춘 두 화면에서 수동 조회와 자동 로그인 확인의 유휴 만료·정리 경계를 대조한다.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {ownedUiChromeArgs,secretStrippedProcessEnv} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';
import {openRecordingSearch,submit} from './search_detail_browser.mjs';
import {queryTimeline} from './timeline_browser.mjs';

const session='/auth/session',whoami='/auth/whoami';
const access='/ops/api/events/media?kind=access&channelId=9001';
const marker={'X-VMS-Playback-Probe':'1'};
const routes=['/ops/search','/ops/recordings'];
const probe=r=>new URL(r.url()).pathname===session;

async function together(tasks) {
  const errors=(await Promise.allSettled(tasks)).filter(x=>x.status==='rejected').map(x=>x.reason);
  if(errors.length)throw new AggregateError(errors,'playback login checks failed');
}

async function checkIdentity(client,base,expected,headers={}) {
  const response=await client.get(base+session,{headers,maxRedirects:0});
  assert.equal(response.status(),expected?200:401,'GET /auth/session');
  assert.equal(response.headers()['cache-control'],'no-store');
  assert(!('set-cookie' in response.headers()));
  const data=await response.json();
  if(!expected)assert.deepEqual(data,{authenticated:false});
  else assert.deepEqual(data,{authenticated:true,username:expected.username,role:expected.role});
}

async function idleBoundary(signIn,base) {
  const checks=[
    [session,{},false],[access,marker,false],[whoami,{},true],[access,{},true],[whoami,marker,true]
  ];
  await together(checks.map(async ([path,headers,renews])=>{
    const {request}=await signIn();
    const identity=await (await request.get(base+whoami)).json();
    assert.equal(identity.role,'admin');
    const start=performance.now();
    for(let i=1;i<=8;i++){
      await delay(Math.max(0,start+i*1000-performance.now()));
      const response=await request.get(base+path,{headers,maxRedirects:0});
      if(i<=5||renews||i>=7)assert.equal(response.status(),renews||i<=5?200:401,path+' second '+i);
    }
    await checkIdentity(request,base,renews?identity:null);
    console.log('PASS idle',path,Object.keys(headers).length?'marked':'ordinary',renews?'renewed':'expired');
  }));
}

async function pauseOriginal(context,base,route,input,withPhoto=true) {
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.name));
  const search=route===routes[0];
  const segment=search||withPhoto?input.segment:input.timeline.segment;
  if(search){
    // 원본과 검색 결과는 실서버에서 읽고 사진 연결에 필요한 이벤트 ID만 지정한다.
    if(withPhoto)await page.route(u=>u.pathname==='/ops/api/recordings/search',async intercept=>{
      const response=await intercept.fetch(),data=await response.json();
      data.items[0].eventIds=['search-derived'];
      await intercept.fulfill({response,json:data});
    });
    await openRecordingSearch(page,base+route);
    await submit(page,{control:'#opsSearchSubmit'},input);
    await page.locator('[data-search-results="structured"] button[data-hit-id]').first().click();
    await page.locator('[data-search-detail] [data-play-original]').click();
  }else{
    assert.equal((await page.goto(base+route)).status(),200);
    await page.locator('#opsRecordingChannelFilter option[value="9001"]').waitFor({state:'attached'});
    await queryTimeline(page,input.anchor,segment,undefined,withPhoto?'9001':'9002');
    await page.locator('#opsRecordingOriginalView').check();
    await page.locator('#opsRecordingTimelineRows button').filter({hasText:/상시녹화|Continuous/}).first().click();
  }
  const video=page.locator(search?'[data-search-detail] video':'#opsRecordingPlayer');
  if(withPhoto){
    const row=page.locator(search?'[data-search-results="structured"] button[data-hit-id]':'#recordingEvents button').first();
    await row.evaluate(n=>n.scrollIntoView({block:'center'}));
    await page.waitForFunction(()=>document.querySelector('[data-ops-scene-photo]')?.naturalWidth>0);
  }
  const movie=await video.elementHandle();
  assert.equal(await movie.getAttribute('src'),'/ops/api/recordings/media/'+segment);
  const before=await movie.evaluate(async v=>{v.muted=true;await v.play();return v.currentTime;});
  await page.waitForFunction(([v,t])=>v.videoWidth>0&&v.currentTime>t,[movie,before]);
  await movie.evaluate(v=>v.pause());
  await page.waitForLoadState('networkidle');
  assert(await movie.evaluate(v=>v.videoWidth>0&&v.paused&&!v.ended&&v.currentTime>0));
  assert.deepEqual(errors,[]);
  return {page,movie,route,errors};
}

async function ended({page,movie,route,errors},base,when,reason) {
  const limit=when+15000;
  const button=page.getByRole('button',{name:'다시 로그인',exact:true});
  await button.waitFor({timeout:Math.max(1,limit-performance.now())});
  assert(performance.now()<=limit);
  assert.equal(await page.getByRole('alert').innerText(),'로그인이 끝났습니다.');
  assert(await button.evaluate(b=>b===document.activeElement));
  assert.equal(await page.locator('header,video,canvas,img,input,textarea,select,form,[data-hit-id],#recordingFiles,#recordingEvents,#opsRecordingTimelineRows').count(),0);
  assert(await movie.evaluate(v=>!v.isConnected&&v.paused&&!v.srcObject&&!v.hasAttribute('src')));
  if(reason==='switch')assert.equal(await page.evaluate(()=>window.pendingRead),'AbortError');
  assert.deepEqual(errors,[]);
  const [navigation]=await Promise.all([page.waitForRequest(r=>r.isNavigationRequest()&&r.url()===base+'/login'),
    page.keyboard.press('Enter')]);
  assert.equal(navigation.method(),'GET');
  const target=reason==='viewer'?'/client/live':['role','switch'].includes(reason)?'/ops/home':'/login';
  await page.waitForURL(base+target);
  console.log('PASS',route,reason,'cleared and keyboard login');
}

export async function checkPlaybackLogin(browser,handle,isolate,input,suite,build,directory) {
  const {runtime}=handle,base=runtime.httpBase,headers={Origin:base};
  const secrets=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
  const contexts=[];
  const signIn=async (username=runtime.auth.usernames.admin,password=secrets.admin)=>{
    const context=await browser.newContext({locale:'ko-KR',serviceWorkers:'block',timezoneId:'UTC',viewport:{width:1440,height:900}});
    contexts.push({context,blocked:await isolate(context,base)});
    const login=await context.request.post(base+'/login',{form:{username,password},maxRedirects:0});
    assert.equal(login.status(),302);
    return context;
  };
  async function idle(route,withPhoto) {
    const context=await signIn();
    const state=await pauseOriginal(context,base,route,input,withPhoto);
    const reads=[];
    state.page.on('request',r=>reads.push([new URL(r.url()).pathname,r.headers()['x-vms-playback-probe']]));
    const when=performance.now();
    assert.equal((await context.request.get(base+whoami)).status(),200);
    try{
      await ended(state,base,when+6000,withPhoto?'idle with photo':'idle without photo');
      assert(reads.some(([p])=>p===session));
      assert.equal(reads.some(([p,h])=>p==='/ops/api/events/media'&&h==='1'),withPhoto);
    }catch(error){console.log(route,'background paths',reads);throw error;}
  }
  try{
    if(suite==='playback-idle')await together([idleBoundary(signIn,base),...routes.flatMap(route=>[idle(route,true),idle(route,false)])]);
    else await checkChanges({browser,base,headers,signIn,runtime,secrets,input,build,directory,
      chrome:handle.attestation.dependency.browserExecutable});
    for(const {blocked} of contexts)assert.deepEqual(blocked,[]);
  }finally{await Promise.all(contexts.map(({context})=>context.close()));}
}

// 실제 8초 주기를 세 번 관찰한 뒤, 복원과 가시성 복귀에만 오류를 주입한다.
async function stable(state,base) {
  const {page,route,movie,errors}=state;
  const search=route===routes[0];
  const draft=page.locator(search?'#opsSearchObject':'#opsRecordingUtc');
  if(!search)await draft.fill('2027-01-');
  await draft.focus();
  await draft.evaluate(n=>n.setSelectionRange(1,3));
  const snapshot=()=>draft.evaluate(n=>({
    value:n.value,focus:document.activeElement===n,selection:[n.selectionStart,n.selectionEnd],
    scroll:[window.scrollX,window.scrollY],
    rows:[...document.querySelectorAll('[data-hit-id],#opsRecordingTimelineRows button')].map(b=>[b.innerText,b.ariaPressed]),
  }));
  const before=await snapshot(),time=await movie.evaluate(v=>v.currentTime);
  assert(before.focus&&before.value&&before.rows.some(([,selected])=>selected==='true'));
  const unchanged=async()=>{
    assert.deepEqual(await snapshot(),before);
    assert(await movie.evaluate((v,t)=>v.isConnected&&v.paused&&v.currentTime===t,time));
    assert.deepEqual(errors,[]);
  };
  let previous;
  for(let i=0;i<3;i++){
    const response=await page.waitForResponse(probe,{timeout:10000});
    const at=performance.now();
    assert.equal(response.status(),200);
    if(previous)assert(Math.abs(at-previous-8000)<1000,'wrong session interval');
    previous=at;
    await unchanged();
  }
  const wake=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  const restore=()=>page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  for(const fault of ['503','offline','invalid','missing','timeout']){
    let count=0;
    const release=Promise.withResolvers();
    await page.route(base+session,async r=>{
      count++;
      if(fault==='offline')return r.abort();
      if(fault==='timeout')return release.promise; // 브라우저가 이미 취소한 요청에는 응답하지 않는다.
      if(fault==='503')return r.fulfill({status:503});
      if(fault==='invalid')return r.fulfill({body:'{'});
      return r.fulfill({json:{authenticated:true,username:'different'}});
    });
    try{
      const finished=page.waitForEvent(['offline','timeout'].includes(fault)?'requestfailed':'requestfinished',
        {predicate:probe,timeout:5000});
      const requested=page.waitForRequest(probe);
      await wake();
      await requested;
      if(fault==='timeout'){
        await restore();
        await wake();
        await unchanged();
      }
      await finished;
      await unchanged();
      assert.equal(count,1);
    }finally{release.resolve();await page.unroute(base+session);}
    const [ok]=await Promise.all([page.waitForResponse(probe),restore()]);
    assert.equal(ok.status(),200);
    await unchanged();
  }
  // 창 복귀 때 기존 권한 확인이 오프라인이어도 정상 재생 상태를 지우지 않는다.
  await page.route(base+whoami,r=>r.fulfill({status:503}));
  const [failed]=await Promise.all([page.waitForResponse(r=>r.url()===base+whoami),
    page.evaluate(()=>window.dispatchEvent(new Event('focus')))]);
  assert.equal(failed.status(),503);
  await page.unroute(base+whoami);
  await unchanged();
  await draft.fill('draft-123');
  const [ok]=await Promise.all([page.waitForResponse(probe),wake()]);
  assert.equal(ok.status(),200);
  assert.equal(await draft.inputValue(),'draft-123');
  assert(await draft.evaluate(n=>n===document.activeElement));
  console.log('PASS',route,'3 intervals, visibility, restore, single flight, errors and recovery');
}

async function checkChanges({browser,base,headers,signIn,runtime,secrets,input,build,directory,chrome}) {
  const admin=await signIn(),users=base+'/ops/api/users';
  const create=async(username,mustChangePassword=false,password=generateTestPassword(username))=>{
    const response=await admin.request.post(users,{headers,data:{username,password,role:'admin',mustChangePassword}});
    assert.equal(response.status(),201);
    return signIn(username,password);
  };
  const required=await create('playback-change',true);
  const current=await required.request.get(base+whoami);
  assert.equal(current.status(),200);
  const identity=await current.json();
  assert.equal(identity.passwordChangeRequired,true);
  await checkIdentity(required.request,base,identity);
  const reset=await create('playback-reset');
  const resetResult=await admin.request.post(users+'/playback-reset/reset-password',
    {headers,data:{password:generateTestPassword('playback-reset')}});
  assert.equal(resetResult.status(),200);
  await checkIdentity(reset.request,base,null);

  async function change(route,reason) {
    const username='paused-'+reason+'-'+route.split('/').at(-1);
    const password=generateTestPassword(username);
    const client=['logout','stable','restore'].includes(reason)?await signIn():await create(username,false,password);
    const release=Promise.withResolvers();
    try{
      const state=await pauseOriginal(client,base,route,input);
      if(reason==='stable')return await stable(state,base);
      const {page}=state;
      if(reason==='switch'){
        // 새 계정의 정상 응답이 먼저 도착해도 이전 문서의 진행 중인 조회는 취소되어야 한다.
        const url=base+'/ops/api/recordings/status';
        await page.route(url,()=>release.promise);
        const held=page.waitForRequest(url);
        await page.evaluate(url=>{
          window.pendingRead=fetch(url).then(()=>'returned',error=>error.name);
        },url);
        await held;
      }
      const when=performance.now();
      if(reason==='restore'){
        await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
        assert.equal((await client.request.post(base+'/logout',{headers,maxRedirects:0})).status(),302);
        const [expired]=await Promise.all([page.waitForResponse(probe),
          page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})))]);
        assert.equal(expired.status(),401);
      }else if(reason==='disable'){
        assert.equal((await admin.request.post(users+'/'+username+'/disable',{headers,data:{}})).status(),200);
      }else if(reason==='role'){
        assert.equal((await admin.request.put(users+'/'+username,{headers,data:{role:'operator'}})).status(),200);
        // 역할 편집은 기존 쿠키를 회수한다. 즉시 같은 사용자로 다시 로그인해 역할만 바뀐 200을 확인한다.
        await checkIdentity(client.request,base,null);
        const again=await client.request.post(base+'/login',{form:{username,password},maxRedirects:0});
        assert.equal(again.status(),302);
        await checkIdentity(client.request,base,{username,role:'operator'});
      }else{
        const other=await client.newPage();
        if(reason==='logout'){
          await other.goto(base+'/ops/home');
          await other.locator('form[action="/logout"] button').click();
          await other.waitForURL(base+'/login');
        }else{
          const role=reason==='viewer'?'viewer':'admin';
          const username=runtime.auth.usernames[role];
          const login=await other.request.post(base+'/login',{maxRedirects:0,form:{username,password:secrets[role]}});
          assert.equal(login.status(),302);
          await checkIdentity(client.request,base,{username,role});
        }
      }
      await ended(state,base,when,reason);
    }catch(e){console.log(route,reason,e.message.split('\n')[0]);throw e;}finally{release.resolve();await client.close();}
  }
  await together([checkModes(browser,build,directory,chrome).catch(e=>{console.log('auth mode check',e.message.split('\n')[0]);throw e;}),...routes.map(async route=>{
    await together([change(route,'stable'),change(route,'viewer'),(async()=>{
      for(const reason of ['restore','logout','switch','disable','role'])await change(route,reason);
    })()]);
  })]);
}

// 세션 서버의 설정·포트를 건드리지 않고 동일 바이너리로 off와 token을 각각 확인한다.
async function port() {
  const socket=net.createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const selected=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  return String(selected);
}

async function checkModes(browser,build,directory,chrome) {
  for(const mode of ['off','token']){
    const cwd=fs.mkdtempSync(path.join(directory,mode)),token=randomUUID();
    const http=await port(),rtsp=await port(),base='http://127.0.0.1:'+http;
    fs.symlinkSync(path.resolve('video'),path.join(cwd,'video'),'dir');
    // 브라우저의 외부 통신 차단을 유지하면서 인증 모드별 자체 서버 포트만 허용한다.
    const owned=mode==='off'?await browser.browserType().launch({headless:true,chromiumSandbox:true,
      executablePath:chrome,args:ownedUiChromeArgs(Number(http)),env:secretStrippedProcessEnv()}):null;
    const context=await (owned||browser).newContext({serviceWorkers:'block'});
    const child=spawn(build,[],{cwd,stdio:'ignore',env:{...secretStrippedProcessEnv(),
      MEDIA_SERVER_HTTP_LISTEN_ADDRESS:'127.0.0.1',MEDIA_SERVER_LISTEN_ADDRESS:'127.0.0.1',
      MEDIA_SERVER_HTTP_LISTEN_PORT:http,MEDIA_SERVER_LISTEN_PORT:rtsp,MEDIA_SERVER_AUTH_MODE:mode,
      MEDIA_SERVER_RECORDING_ENABLED:'0',MEDIA_SERVER_GST_CACHE_DIR:path.join(cwd,'cache'),
      ...(mode==='token'?{MEDIA_SERVER_AUTH_ADMIN_TOKEN:token}:{})}});
    const stopped=once(child,'exit');
    try{
      for(let attempt=0;attempt<100;attempt++){
        assert.equal(child.exitCode,null,'auth mode server exited');
        if((await fetch(base+'/health').catch(()=>null))?.ok)break;
        await delay(100);
      }
      const api=context.request;
      const headers=mode==='token'?{Authorization:'Bearer '+token}:{};
      if(mode==='token'){
        assert.equal((await api.get(base+whoami)).status(),401);
        await checkIdentity(api,base,null);
      }
      const who=await api.get(base+whoami,{headers});
      assert.equal(who.status(),200);
      const identity=await who.json();
      assert.equal(identity.authMode,mode);
      await checkIdentity(api,base,identity,headers);
      if(mode==='off'){
        for(const route of routes){
          const page=await context.newPage();
          const response=await page.goto(base+route);
          assert.equal(response.status(),200,mode+' '+route);
          const probeResult=await page.waitForResponse(probe,{timeout:12000});
          assert.equal(probeResult.status(),200);
          await page.locator(route===routes[0]?'#opsSearchForm':'#opsRecordingChannelFilter').waitFor();
          assert.equal(await page.locator('.live-login-ended').count(),0);
          await page.close();
        }
      }
      console.log('PASS',mode);
    }finally{
      child.kill('SIGTERM');
      await stopped;
      await context.close();
      await owned?.close();
    }
  }
}
