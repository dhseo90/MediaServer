// 파일 용도: 격리 서버에서 같은 계정의 별도 로그인과 다른 계정이 시청 중인 영상의 수명을 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {eventually,resources,roleContext,observeLocalMedia,observeStart,releasedSubscriptions} from './live_browser.mjs';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';

export async function checkMediaLogins(browser,handle,isolate,port,suite){
  const {runtime}=handle,base=runtime.httpBase,headers={Origin:base};
  const observer=await roleContext(browser,runtime,'admin',isolate);
  const admin=observer.context.request,clients=[];
  const view='9001',endpoint=base+'/client/api/views/'+view+'/webrtc/session';
  const password=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
  async function login(role){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900}});
    clients.push(context);
    const blocked=await isolate(context,base);
    const res=await context.request.post(base+'/login',{maxRedirects:0,
      form:{username:runtime.auth.usernames[role],password:password[role]}});
    assert.equal(res.status(),302);
    return {context,blocked};
  }
  async function start(role){
    const {context,blocked}=await login(role);
    await observeLocalMedia(context,runtime,port,blocked);
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(base+'/client/live');
    const alias=await observeStart(page,{view},()=>page.locator('[data-source-view="'+view+'"]').click());
    const frames=async()=>page.evaluate(()=>Math.max(0,...[...document.querySelectorAll('video')]
      .filter(v=>v.videoWidth).map(v=>v.getVideoPlaybackQuality().totalVideoFrames)));
    await eventually(async()=>await frames()>1,'first video frames');
    assert.deepEqual(blocked,[]);
    return {context,alias,frames};
  }
  const observe=async n=>{
    const counts=await resources(admin,base);
    return counts.aliases===n && counts.peers===n;
  };
  const count=async n=>eventually(()=>observe(n),'expected '+n+' video sessions and aliases',3500);
  const logout=async context=>{
    const begin=performance.now();
    const result=await context.request.post(base+'/logout',{headers,maxRedirects:0});
    assert.equal(result.status(),302);
    const elapsed=Math.round(performance.now()-begin);
    assert(elapsed<3500);
    assert.equal((await context.request.get(base+'/auth/whoami')).status(),401);
    console.log('logout ms',elapsed);
  };
  try{
    await count(0);
    if(suite==='media-pending'){
      const dir=process.env.VMS_START_BARRIER;
      assert(dir);
      const {context}=await login('admin');
      const pending=context.request.post(endpoint,{headers,data:{overlayMode:'va-overlay'}});
      try{
        await eventually(()=>fs.existsSync(dir+'/ready'),'creation has not reached publish boundary');
        await count(0);
        await logout(context);
      }finally{fs.writeFileSync(dir+'/resume','');}
      const response=await pending;
      console.log('after resume',response.status(),await resources(admin,base));
      await count(0);
      assert.equal(response.status(),401);
    }else if(suite==='media-expiry'){
      const {context}=await login('admin');
      const r=await context.request.post(endpoint,{headers,data:{overlayMode:'va-overlay'}});
      assert.equal(r.status(),200);
      const generic=base+'/webrtc/session';
      const sources=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources,'utf8')).sources;
      const file=sources.find(s=>s.sourceId===view).file;
      assert(file);
      const direct=await context.request.post(generic+'?file='+encodeURIComponent(file),{headers});
      assert.equal(direct.status(),200);
      const {sessionId,sessionToken}=await direct.json();
      assert(sessionId && sessionToken);
      // 이 조회에는 쿠키가 없다. 새 로그인이나 쿠키 조회가 만료 처리를 대신할 수 없다.
      const probe=await browser.newContext();
      clients.push(probe);
      const read=()=>probe.request.get(generic+'/'+encodeURIComponent(sessionId)+'/ice',{
        headers:{'X-Session-Capability':sessionToken},maxRedirects:0});
      assert.deepEqual(await resources(context.request,base),{aliases:1,peers:2});
      assert.equal((await read()).status(),200);
      await delay(4500);
      assert.equal((await read()).status(),404);
      console.log('cookie-free probe before re-login 200 -> 404');
      const fresh=await login('admin');
      assert.deepEqual(await resources(fresh.context.request,base),{aliases:0,peers:0});
      assert.equal((await context.request.get(base+'/auth/whoami')).status(),401);
      await releasedSubscriptions(fresh.context.request,base);
      console.log('expired with no traffic PASS');
      return;
    }else{
      const a=await start('admin'),b=await start('admin'),c=await start('viewer');
      await count(3);
      await logout(a.context);
      await count(2);
      assert.equal((await b.context.request.get(base+a.alias+'/ice')).status(),404);
      for(const active of [b,c]){
        const before=await active.frames();
        assert.equal((await active.context.request.get(base+active.alias+'/ice')).status(),200);
        await eventually(async()=>await active.frames()>before+2,'other login lost playback');
      }
      console.log('two retained logins decoding PASS');
      const name=runtime.auth.usernames.viewer;
      const change=async(action,data={})=>{
        assert.equal((await admin.post(base+'/ops/api/users/'+encodeURIComponent(name)+'/'+action,{data,headers})).status(),200);
      };
      await change('disable');
      await count(1);
      assert.equal((await c.context.request.get(base+'/auth/whoami')).status(),401);
      await change('enable');
      const d=await start('viewer');
      await count(2);
      await change('reset-password',{password:generateTestPassword(name)});
      await count(1);
      assert.equal((await d.context.request.get(base+'/auth/whoami')).status(),401);
      console.log('disabled and reset sessions returned PASS');
      await logout(b.context);
      await count(0);
    }
    await eventually(async()=>{try{await releasedSubscriptions(admin,base);return true;}catch{return false;}},
      'subscription or analysis tap remains');
    assert.deepEqual(observer.blocked,[]);
  }finally{
    await Promise.all(clients.map(c=>c.close()));
    await observer.context.close();
  }
}
