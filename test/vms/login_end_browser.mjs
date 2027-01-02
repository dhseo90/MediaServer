// 파일 용도: 실제 로그인 종료와 개별 조회 실패를 구분하고 재생·이벤트·후속 응답 정리를 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {eventually,observeLocalMedia,observeStart,resources,roleContext} from './live_browser.mjs';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';

async function capture(page,name){
  const output=process.env.W9_OUTPUT;
  if(!output)return;
  fs.mkdirSync(output,{recursive:true});
  for(const [width,height] of [[390,844],[1440,900]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.screenshot({path:output+'/'+name+'-'+width+'.png',animations:'disabled'});
  }
}

export async function checkLoginEnd(browser,handle,isolate,port,suite){
  const {runtime}=handle,base=runtime.httpBase,headers={Origin:base},view='9001';
  const secrets=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
  const ttl=suite==='login-expiry';
  const clients=[];
  const idle=suite==='login-idle';
  const admin=ttl||idle?null:(await roleContext(browser,runtime,'admin',isolate)).context;
  const users=base+'/ops/api/users';
  async function signIn(role,username=runtime.auth.usernames[role],password=secrets[role]){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
    clients.push(context);
    const blocked=await isolate(context,base);
    const login=await context.request.post(base+'/login',{form:{username,password},maxRedirects:0});
    const loginAt=performance.now();
    assert.equal(login.status(),302);
    return {context,loginAt,blocked};
  }
  async function dormant(path){
    const {context,blocked}=await signIn('admin');
    const page=await context.newPage();
    assert.equal((await page.goto(base+path,{waitUntil:'networkidle'})).status(),200);
    assert.equal(new URL(page.url()).pathname,path);
    const probes=[];
    page.on('request',request=>{
      if(new URL(request.url()).pathname==='/auth/whoami')probes.push(request.method());
    });
    assert.equal((await context.request.get(base+'/auth/whoami')).status(),200);
    await delay(11500);
    assert.deepEqual(probes,[]);
    assert.equal((await context.request.get(base+'/auth/whoami')).status(),401);
    assert.deepEqual(blocked,[]);
    console.log(path,'idle 6s expired without background login probes');
  }
  async function open(role,username,password,missed=false){
    const {context,loginAt,blocked}=await signIn(role,username,password);
    const flow=await observeLocalMedia(context,runtime,port,blocked);
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(9000);
    page.on('pageerror',e=>errors.push(e.name));
    let missedReads=0;
    if(missed)await page.route(base+'/auth/whoami',route=>{
      missedReads++;
      return route.fulfill({status:503,json:{error:'temporary'}});
    });
    await page.goto(base+(role==='admin'?'/ops/live':'/client/live'));
    if(missed){
      await page.waitForLoadState('networkidle');
      assert(missedReads>0);
      await pending(page);
      await page.evaluate(()=>{ window.priorVideos=[];window.priorTracks=[]; });
      return {context,page,loginAt,role,blocked,flow,errors};
    }
    await observeStart(page,{view},()=>page.locator('[data-source-view="'+view+'"]').click());
    await page.waitForFunction(()=>[...document.querySelectorAll('video')].some(v=>v.videoWidth&&v.currentTime>0));
    if(ttl&&role==='admin'){
      await page.locator('#liveGridSize').selectOption('2');
      await page.locator('[data-tile="1"]').click();
      await observeStart(page,{view:'9002'},()=>page.locator('[data-source-view="9002"]').click());
      await page.waitForFunction(()=>[...document.querySelectorAll('video')].filter(v=>v.srcObject&&v.videoWidth&&v.currentTime>0).length===2);
    }
    await page.evaluate(()=>{
      window.priorVideos=[...document.querySelectorAll('video')].filter(v=>v.srcObject);
      window.priorTracks=window.priorVideos.flatMap(v=>v.srcObject.getTracks());
    });
    assert(await page.evaluate(()=>window.priorTracks.length>0));
    return {context,page,loginAt,role,blocked,flow,errors};
  }
  async function ended(session,when,label,release=()=>{}){
    const {page,context,blocked,errors}=session;
    const button=page.getByRole('button',{name:'다시 로그인',exact:true});
    // 마감 시점은 실제 로그인이 끝난 시각에서 15초다. 대기 시작 시각으로 늘리지 않는다.
    const limit=when+15000;
    try{
      await button.waitFor({timeout:Math.max(1,limit-performance.now())});
    }catch{
      const observed=await page.evaluate(()=>({media:document.querySelectorAll('video').length,
        attached:window.priorVideos.filter(v=>v.srcObject).length,
        dock:!!document.getElementById('liveDockEvents')}));
      console.log(label,'missing notice',observed);
      if(ttl)await capture(page,label+'-after');
      assert.fail(label+' login notice absent within 15 seconds');
    }finally{await release();}
    const elapsed=performance.now()-when;
    console.log(label,'notice ms',Math.round(elapsed));
    assert(elapsed>=-100 && elapsed<=15000);
    const principal=await context.request.get(base+'/auth/whoami',{maxRedirects:0});
    if(session.replacement){
      assert.equal(principal.status(),200);
      assert.equal((await principal.json()).username,session.replacement);
    }else assert.equal(principal.status(),401);
    await delay(650);
    const alert=page.getByRole('alert');
    assert.match(await alert.innerText(),/로그인이 끝났습니다/);
    assert(await button.evaluate(n=>n===document.activeElement));
    const cleared=await page.evaluate(()=>({
      oldMedia:window.priorVideos.filter(v=>v.srcObject||v.isConnected).length,
      running:window.priorTracks.filter(t=>t.readyState!=='ended').length,
      peers:[...window.__vmsObservedPeers].filter(p=>p.signalingState!=='closed').length,
      remaining:document.querySelectorAll('header,video,img,canvas,[data-tile],#liveDockEvents,[data-ops-live-recording-strip],[data-source-view]').length,
      retained:document.body.innerText.includes('정문')
    }));
    assert.deepEqual(cleared,{oldMedia:0,running:0,peers:0,remaining:0,retained:false});
    assert.deepEqual(blocked,[]);
    assert.deepEqual(errors,[]);
    if(ttl)await capture(page,label+'-after');
  }
  async function expiry(role){
    const session=await open(role);
    const {page,loginAt}=session;
    await capture(page,role+'-playing');
    await ended(session,loginAt+20000,role);
    await page.keyboard.press('Enter');
    await page.waitForURL(base+'/login');
    await page.locator('[name=username]').fill(runtime.auth.usernames[role]);
    await page.locator('[name=password]').fill(secrets[role]);
    await page.locator('form[action="/login"] button[type=submit]').click();
    await page.waitForURL(base+(role==='viewer'?'/client/live':'/ops/home'));
    console.log(role,'keyboard login returned',new URL(page.url()).pathname);
  }
  async function revoke(action){
    const username='ending-'+action,password=generateTestPassword(username);
    const result=await admin.request.post(users,{headers,data:{username,password,role:'viewer',viewId:view,mustChangePassword:false}});
    assert.equal(result.status(),201);
    const session=await open('viewer',username,password);
    const change=await admin.request.post(users+'/'+username+'/'+action,
      {headers,data:action==='disable'?{}:{password:generateTestPassword(username)}});
    assert.equal(change.status(),200);
    await ended(session,performance.now(),action);
  }
  async function otherTab(){
    const session=await open('admin');
    const {context,flow,page}=session;
    const resume=Promise.withResolvers(),started=Promise.withResolvers();
    let delivered=false;
    flow.afterCreate=async()=>{started.resolve();await resume.promise;delivered=true;};
    try{
      await page.locator('[data-source-view="9002"]').click();
      await eventually(()=>flow.sessions.size===2,'second offer was not requested');
      await started.promise;
      const other=await context.newPage();
      await other.goto(base+'/ops/home');
      await other.locator('form[action="/logout"] button').click();
      await other.waitForURL(base+'/login');
      await ended(session,performance.now(),'other tab',resume.resolve);
      assert(delivered);
      console.log('late offer discarded');
    }finally{resume.resolve();}
  }
  async function switched(missed=false){
    const session=await open('admin',undefined,undefined,missed);
    const {context,page}=session;
    const replacement=runtime.auth.usernames.viewer;
    const when=performance.now();
    assert.equal((await context.request.post(base+'/logout',{headers,maxRedirects:0})).status(),302);
    const login=await context.request.post(base+'/login',{maxRedirects:0,
      form:{username:replacement,password:secrets.viewer}});
    assert.equal(login.status(),302);
    // 양쪽에 허용된 카메라는 새 계정에서도 정상이다. 이전 문서의 이름과 영상은 모두 내려야 한다.
    assert.equal((await context.request.get(base+'/client/api/views/'+view+'/dashboard')).status(),200);
    if(missed)await page.unroute(base+'/auth/whoami');
    await ended({...session,replacement},when,missed?'changed after initial 503':'changed account');
    assert.equal(await page.locator('[data-source-view]').count(),0);
  }
  async function pending(page){
    assert.equal(await page.locator('video,[data-source-view],.live-login-ended').count(),0);
    assert(!await page.locator('.account-name').isVisible());
    assert.equal(await page.locator('.account-name').textContent(),'');
    assert.equal(await page.locator('[data-live-checking][role=status]').count(),1);
  }
  async function staleDocument(missed,rename=false){
    // 표시 이름과 역할은 같아도 카메라가 다른 두 계정이다.
    const makeUser=async (suffix,viewId)=>{
      const username='switch-'+Number(missed)+'-'+Number(rename)+'-'+suffix;
      const password=generateTestPassword(username);
      const result=await admin.request.post(users,{headers,data:{username,password,displayName:rename&&suffix==='b'?'새 관제':'공용 관제',role:'viewer',viewId,mustChangePassword:false}});
      assert.equal(result.status(),201);
      return {username,password};
    };
    const original=await makeUser('a','9001'),replacement=await makeUser('b',rename?'9001':'9002');
    const {context,blocked}=await signIn('viewer',original.username,original.password);
    const page=await context.newPage();
    const uri=base+'/client/live';
    // 첫 로그인 확인 직전 쿠키가 바뀌는 경우와, 첫 조회가 실패한 뒤 바뀌는 경우를 나눈다.
    const replace=async()=>{
      assert.equal((await context.request.post(base+'/logout',{headers,maxRedirects:0})).status(),302);
      assert.equal((await context.request.post(base+'/login',{form:replacement,maxRedirects:0})).status(),302);
    };
    let attempts=0;
    if(missed){
      await page.route(base+'/auth/whoami',route=>{attempts++;return route.fulfill({status:503});});
      await page.goto(uri);
      await page.waitForLoadState('networkidle');
      assert(attempts);
      await pending(page);
      await replace();
      await page.unroute(base+'/auth/whoami');
    }else{
      await page.route(uri,async route=>{
        const response=await route.fetch();
        assert.equal(response.status(),200);
        assert((await response.text()).includes('공용 관제'));
        await replace();
        await route.fulfill({response});
      },{times:1});
      await page.goto(uri);
    }
    if(rename){
      // 기존 시청자 헤더의 이름은 CSS로 숨겨진다. 숨은 내용과 실제 표시를 모두 확인한다.
      await page.locator('[data-source-view="9001"]').waitFor({timeout:15000});
      const label=page.locator('.account-name');
      assert.equal(await label.textContent(),'새 관제');
      assert(!await label.isVisible());
      assert(!(await page.locator('body').textContent()).includes('공용 관제'));
      assert(!/공용 관제|새 관제/.test(await page.locator('body').innerText()));
      assert.deepEqual(blocked,[]);
      console.log('old header discarded, same cameras');
      return;
    }
    await page.locator('[data-source-view="9002"],.live-login-ended button').first().waitFor({timeout:15000});
    assert.equal(await page.locator('[data-source-view="9001"]').count(),0);
    assert(!((await page.locator('body').innerText()).includes('정문')));
    assert.deepEqual(blocked,[]);
    console.log('old document discarded, same name, initial 503',missed);
  }
  async function retryList(){
    const {context,blocked}=await signIn('viewer');
    const page=await context.newPage();
    const list=base+'/client/api/views';
    let reads=0,loads=0;
    page.on('framenavigated',frame=>{if(frame===page.mainFrame())loads++;});
    await page.route(list,route=>{
      reads++;
      return route.fulfill({status:503});
    });
    await page.goto(base+'/client/live');
    const camera=page.locator('[data-source-view="9001"]');
    await page.waitForLoadState('networkidle');
    assert(reads>0);
    await pending(page);
    await page.unroute(list);
    await delay(9500);
    assert.equal(loads,1,'temporary list error must not reload the screen');
    assert(await camera.isVisible());
    assert.deepEqual(blocked,[]);
    console.log('initial list 503 recovered without navigation');
  }
  async function delayedFeed(){
    const session=await open('viewer');
    const {context,page}=session;
    // 조회 응답을 이미 받았지만 호출자에게 전달하기 전에 로그인이 끝난 상황이다.
    await page.evaluate(()=>{
      const read=window.fetch;
      const gate=Promise.withResolvers();
      window.resumeFeed=gate.resolve;
      window.fetch=async(...args)=>{
        const response=await read(...args);
        if(response.ok&&new URL(response.url).pathname==='/client/api/views/9001/dashboard'){
          const copy=new Response(await response.text(),{headers:response.headers});
          window.holdingFeed=true;
          await gate.promise;
          window.deliveredFeed=true;
          return copy;
        }
        return response;
      };
    });
    await page.waitForFunction(()=>window.holdingFeed);
    const probe=page.waitForResponse(r=>new URL(r.url()).pathname==='/auth/whoami'&&r.status()===401,{timeout:15000});
    const when=performance.now();
    assert.equal((await context.request.post(base+'/logout',{headers,maxRedirects:0})).status(),302);
    await ended(session,when,'stalled feed',()=>page.evaluate(()=>window.resumeFeed()));
    await probe;
    assert(await page.evaluate(()=>window.deliveredFeed));
    console.log('late dashboard discarded');
  }
  async function recover(){
    const {page,blocked}=await open('viewer');
    const health=base+'/client/api/views/'+view+'/dashboard';
    const indicator=page.locator('[data-role="event-feed-status"]');
    const clean=()=>indicator.evaluate(n=>!(/오류|갱신 중|Error|Updating/.test(n.innerText)));
    await eventually(clean,'initial load');
    for(const status of [503,403,404,0]){
      let sent=false;
      await page.route(health,async route=>{
        sent=true;
        if(!status)return route.abort();
        return route.fulfill({status,json:{error:'temporary'}});
      });
      await eventually(async()=>sent&&!(await clean()),'feed error '+status);
      assert.equal(await page.getByRole('button',{name:'다시 로그인'}).count(),0);
      await page.unroute(health);
      await eventually(clean,'feed recovery '+status);
      const before=await page.evaluate(()=>window.priorVideos[0].currentTime);
      await eventually(()=>page.evaluate(time=>window.priorVideos[0].currentTime>time,before),'video stopped');
      console.log('feed failure and recovery',status||'network');
    }
    assert.deepEqual(blocked,[]);
    await page.goto(base+'/client/dashboard');
  }
  try{
    const checks=suite==='login-document'?[staleDocument(true),staleDocument(false),staleDocument(false,true),retryList()]:idle?['/ops/search','/ops/recordings','/ops/vlm'].map(dormant):
      ttl?[expiry('admin'),expiry('viewer')]:[switched(true),switched(),delayedFeed(),otherTab(),revoke('disable'),revoke('reset-password'),recover()];
    const outcomes=await Promise.allSettled(checks);
    const errors=outcomes.filter(o=>o.status==='rejected').map(o=>o.reason);
    if(errors.length)throw new AggregateError(errors,'live login checks failed');
    if(admin)await eventually(async()=>{
      const left=await resources(admin.request,base);
      return !left.peers&&!left.aliases;
    },'live sessions still present');
  }finally{
    await Promise.all(clients.map(c=>c.close()));
    await admin?.close();
  }
}
