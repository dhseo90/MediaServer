// 파일 용도: 실제 운영 화면에서 상태별 조치와 불완전한 자료, 진단의 지연 로드와 공유 주소를 대조한다.
import assert from 'node:assert/strict';
import {dashboardTarget} from './dashboard_navigation.mjs';
import {roleContext} from './live_browser.mjs';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import fs from 'node:fs';

const api='/ops/api/';
export async function checkOverview(browser,{runtime},isolate){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const base=runtime.httpBase,page=await context.newPage();
  const errors=[],failures=[],calls=[];
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith(api))calls.push(u);});
  const file=runtime.eventStoragePath,original=fs.readFileSync(file);
  const seed=seedEventRecordFixture(file,{sourceId:'9001',eventId:'watch'});
  const now=Date.now();
  const data=n=>Array.from({length:n},(_,i)=>JSON.stringify({...seed,eventId:'watch-'+i,eventType:'Intrusion',
    startTime:now,updateTime:now,endTime:now,timeBasis:'utc-ms'})).join('\n')+'\n';
  const check=async(name,fn)=>{
    try{await fn();console.log('PASS',name);}
    catch(e){failures.push(name);console.error('FAIL',name,e.message.slice(0,185));}
  };
  let mode='idle',visit=0;
  const url=base+'/ops/dashboard';
  await page.route('**/ops/api/recordings/status',route=>route.fulfill({json:{enabled:true,degraded:false,channels:[]}}));
  await page.route('**/ops/api/sources',route=>route.fulfill({json:{sources:[{sourceId:'9001',displayName:'서문 홀',enabled:true}]}}));
  await page.route('**/ops/api/source-health',route=>{
    if(mode==='failure'||mode==='denied')return route.fulfill({status:mode==='failure'?503:403,json:{ok:false}});
    const [status,reason]=({idle:['offline','no-subscriber'],fault:['offline','unreachable'],late:['stale','last-frame-aged'],
      good:['live','receiving'],unknown:['offline','other']})[mode];
    return route.fulfill({json:{sourceHealth:[{sourceId:'9001',status,reason,codec:{fps:25}}]}});
  });
  async function load(next,hash=''){
    mode=next;calls.length=0;
    await page.goto(url+'?check='+next+'&visit='+(++visit)+hash,{waitUntil:'networkidle'});
    return page.locator('[data-ops-panel=dashboard]').innerText();
  }
  try{
    fs.writeFileSync(file,data(3));
    await check('no diagnostics before opening',async()=>{
      await load('idle');
      const diagnostic=calls.filter(u=>/runtime|diagnostic|rules|command|site-operations|actions|simulation/.test(u.pathname));
      assert.deepEqual(diagnostic.map(u=>u.pathname),[]);
    });
    await check('idle is not a failure',async()=>{
      const text=await load('idle');
      assert.match(text,/확인할 일이 없습니다/);
      assert.match(text,/서문 홀\s+대기/);
      assert.equal(await page.locator('[data-attention] a').count(),0);
      assert.equal(await page.locator('[data-hourly] rect').count(),24);
      assert.equal(await page.locator('[data-camera] td').last().innerText(),'3');
    });
    for(const [key,title] of [['fault','끊김'],['late','지연']])await check('action '+key,async()=>{
      const text=await load(key);assert(text.includes(title) && /확인할 일이 1건/.test(text));
      assert.equal(await page.locator('[data-attention] a').count(),1);
    });
    for(const key of ['failure','denied','unknown'])await check('partial '+key,async()=>{
      const text=await load(key);
      assert.equal(await page.locator('[data-attention]').count(),1);
      if(key==='denied')assert(!text.includes('서문 홀'));
      assert(!text.includes('확인할 일이 없습니다'));assert.match(text,/확인 불가|확인할 수 없|권한|불러오지 못/);
    });
    await check('38 events fit in one read beyond the live feed size',async()=>{
      fs.writeFileSync(file,data(38));
      await load('good');
      assert.equal(await page.locator('[data-camera] td').last().innerText(),'38');
      assert.equal(await page.locator('[data-hourly] rect').count(),24);
      assert.equal(await page.locator('.overview-feed a').count(),7);
      mode='denied';
      await page.click('#opsDashboardRefresh');
      await page.locator('[data-attention]').filter({hasText:'권한'}).waitFor();
      assert.equal(await page.getByText('서문 홀',{exact:true}).count(),0);
      assert.equal(await page.locator('[data-ops-scene-photo]').count(),0);
    });
    await check('limited scan is not a day total',async()=>{
      fs.writeFileSync(file,data(1100));
      const text=await load('good');assert.match(text,/일부/);
      assert.equal(await page.locator('[data-hourly] rect').count(),0);
      assert.equal(await page.locator('[data-camera] td').last().innerText(),'—');
      const reads=calls.filter(u=>u.pathname===api+'events/status' && !u.searchParams.has('eventId'));
      assert(reads.length>0 && reads.length<=3 && reads.every(u=>u.searchParams.get('order')==='newest'));
      assert(reads.reduce((n,u)=>n+Number(u.searchParams.get('limit')),0)<=1000);
    });
    fs.writeFileSync(file,data(3));
    for(const [hash,id] of [['#ops-root-cause','ops-root-cause'],['#incidentQ=event&incidentSource=event-record','ops-incident-timeline']]){
      await check('share '+id,async()=>{
        const text=await load('idle',hash);
        assert.equal(await page.locator('#opsDiagnosticSection').count(),1);
        assert.equal(await page.locator('#opsDiagnosticSection').inputValue(),id);
        assert(await page.locator('#'+id).isVisible());
        if(id==='ops-incident-timeline')assert.equal(await page.locator('#dashIncidentTimelineSearch').inputValue(),'event');
        assert(!/longrun evidence|sample \d+\/12|media-server\.|=false|\bcid\b/i.test(text));
      });
    }
    await check('all diagnostic sections and technical details',async()=>{
      await load('idle');
      await page.click('#opsOpenDiagnostics');
      await page.locator('.vms-summary[data-diagnostics=ready]').waitFor();
      const menu=page.locator('#opsDiagnosticSection');
      const options=await menu.locator('option').evaluateAll(items=>items.map(item=>item.value));
      assert.equal(options.length,28);
      assert.deepEqual(options.slice(0,2),['summary','configuration']);
      for(const id of options.slice(2)){
        await menu.selectOption(id);
        const shown=page.locator('#opsDiagnostics [data-ops-diagnostic-section]:visible');
        assert.equal(await shown.count(),1,id);
        assert.equal(await shown.getAttribute('data-ops-diagnostic-section'),id);
        if(id==='ops-root-cause'){
          const raw=page.locator('#dashRootCauseList [data-ops-diagnostic-technical]').first();
          assert.match(await raw.textContent(),/#9001 오프라인:구독 세션 없음/);
          assert.equal(await raw.getAttribute('open'),null);
          assert.doesNotMatch(await shown.innerText(),/구독 세션 없음/);
        }
        assert.doesNotMatch(await shown.innerText(),/longrun evidence|sample \d+\/12|media-server\.|=false|\bcid\b|Command Workspace|Simulation Workspace|Action Receipt Bundle/i);
      }
      for(const selector of ['#dashRootCauseList','#dashIncidentTimeline','#dashRuntimeTrendSparkline','#dashCommandWorkspaceFlow']){
        await dashboardTarget(page,selector);
        assert(await page.locator(selector).isVisible(),selector);
      }
      await page.click('#opsOpenDiagnostics');
      await page.locator('[data-camera]').first().waitFor();
      assert(!await menu.isVisible());
      assert(!await page.locator('#opsDiagnostics').isVisible());
      mode='denied';
      await page.click('#opsDashboardRefresh');
      await page.locator('.overview-message[role=alert]').waitFor();
      assert.equal(await page.locator('#opsDiagnostics > *').count(),0);
    });
    await check('photo failure recovers and an idle camera obeys its source scope',async()=>{
      await page.clock.install();
      let allowed=true,fail=true;
      const principal='**/auth/whoami',media='**/ops/api/events/media?*';
      await page.route(principal,route=>route.fulfill({json:{authenticated:true,username:'observer',role:'operator',
        scopes:allowed?['ops:read','source:read:9001']:['ops:read','source:read:9002']}}));
      await page.route(media,route=>fail?route.fulfill({status:503,json:{}}):route.continue());
      try{
        fs.writeFileSync(file,JSON.stringify({...JSON.parse(data(1)),snapshotPath:'fixture.jpg'})+'\n');
        await load('idle');
        assert.match(await page.locator('[data-attention]').innerText(),/다시 확인합니다/);
        fs.writeFileSync(file,data(3));fail=false;
        await page.clock.fastForward(15100);
        await page.locator('[data-camera]').waitFor();
        assert.match(await page.locator('[data-camera]').innerText(),/서문 홀/);
        allowed=false;
        await page.clock.fastForward(15100);
        await page.locator('.overview-message[role=alert]').waitFor();
        assert.equal(await page.getByText('서문 홀',{exact:true}).count(),0);
        await load('idle');
        assert.equal(await page.getByText('서문 홀',{exact:true}).count(),0);
        const message=await page.locator('[data-attention]').innerText();
        assert.equal(message,'일부 상태를 확인할 수 없습니다');
        assert(!message.includes('확인할 일이 없습니다'));
        const before=calls.length;
        await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
        await page.clock.fastForward(31000);
        assert.equal(calls.length,before);
      }finally{await page.unroute(principal);await page.unroute(media);}
    });
    await check('scope revoked with unchanged role retires diagnostics',async()=>{
      let changed=false;
      await page.route('**/auth/whoami',async route=>{
        const response=await route.fetch(),json=await response.json();
        if(changed)json.scopes=['view:read:9001'];
        await route.fulfill({response,json});
      });
      await load('idle','#ops-incident-timeline');
      await page.locator('#dashIncidentTimeline [data-incident-unit]').first().waitFor();
      changed=true;
      const guard=page.waitForResponse(r=>new URL(r.url()).pathname==='/auth/whoami');
      await page.clock.fastForward(15100);
      await guard;
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      assert.equal(await page.locator('#dashIncidentTimeline [data-incident-unit]').count(),0);
      assert(!await page.locator('#opsDiagnostics').isVisible());
    });
    assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.deepEqual(failures,[]);
  }finally{fs.writeFileSync(file,original);await context.close();}
}
