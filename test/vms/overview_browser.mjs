// 파일 용도: 실제 운영 화면에서 상태별 조치와 불완전한 자료, 진단의 지연 로드와 공유 주소를 대조한다.
import assert from 'node:assert/strict';
import {checkOverviewPhotos} from './overview_photos.mjs';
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
  let mode='idle',visit=0,extra=false;
  const url=base+'/ops/dashboard';
  await page.route('**/ops/api/recordings/status',route=>route.fulfill({json:{enabled:true,degraded:false,channels:[]}}));
  await page.route('**/ops/api/sources',route=>route.fulfill({json:{sources:[{sourceId:'9001',displayName:'서문 홀',enabled:true},...(extra?[{sourceId:'9002',displayName:'로비',enabled:true}]:[])]}}));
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
    const past=Array.from({length:600},(_,i)=>JSON.stringify({...seed,eventId:'old-'+i,timeBasis:'utc-ms',
      startTime:now-5*86400000,updateTime:now-5*86400000,endTime:now-5*86400000})).join('\n')+'\n';
    const totals=async(n,prefix='')=>{
      assert.equal(await page.locator('[data-camera] td').last().innerText(),prefix+String(n));
      const bars=page.locator('[data-hourly] rect title');
      assert.equal(await bars.count(),24);
      assert.deepEqual(await bars.allTextContents(),Array.from({length:24},(_,i)=>i+'시 '+prefix+(i===new Date(now).getHours()?n:0)+'건'));
    };
    const history=(name,days)=>Array.from({length:20},(_,i)=>{
      const stamp=days?now-days*86400000:42;
      return JSON.stringify({...seed,eventId:name+i,startTime:stamp,updateTime:stamp,endTime:stamp,
        timeBasis:days?'utc-ms':'media-pts-ms',timeAnchorUtcMs:0});
    }).join('\n')+'\n';
    const unknown=history('unknown',0),older=history('older',3),yesterday=history('yesterday',1);
    for(const archived of [false,true])await check('older unknown records before yesterday, archive '+archived,async()=>{
      const archive=file.replace(/\.jsonl$/,'.'+(now-3*86400000)+'.73.jsonl');
      assert.notEqual(archive,file);
      if(archived)fs.writeFileSync(archive,unknown,{flag:'wx'});
      try{
        extra=true;
        fs.writeFileSync(file,(archived?'':unknown)+older+yesterday+data(5));
        await load('good');
        assert.deepEqual(await page.locator('[data-camera] td:last-child').allTextContents(),['5','0']);
        assert.deepEqual(await page.locator('[data-hourly] rect title').allTextContents(),
          Array.from({length:24},(_,i)=>i+'시 '+(i===new Date(now).getHours()?5:0)+'건'));
      }finally{extra=false;if(archived)fs.unlinkSync(archive);}
    });
    for(const [label,rows] of [['adjacent',yesterday+unknown],['reversed',unknown+yesterday+older],
      ['unknown at tail',older+unknown+yesterday+unknown]])await check('uncertain order '+label,async()=>{
      fs.writeFileSync(file,rows+data(5));await load('good');await totals(5,'≥');
    });
    await check('no trustworthy count and a confirmed zero are distinct',async()=>{
      const summary=u=>u.searchParams.has('hourBoundsMs');
      fs.writeFileSync(file,data(5));
      await page.route(summary,async route=>{
        const response=await route.fetch(),body=await response.json();
        Object.assign(body.records,{truncated:true,records:[],matchedRecords:0});
        await route.fulfill({response,json:body});
      });
      try{
        await load('good');
        assert.equal(await page.locator('[data-camera] td').last().innerText(),'—');
        assert.match(await page.locator('[data-hourly]').innerText(),/오늘 이벤트를 확인할 수 없습니다/);
        assert.equal(await page.locator('[data-hourly] rect').count(),0);
      }finally{await page.unroute(summary);}
      fs.writeFileSync(file,yesterday);await load('good');await totals(0);
    });
    await check('600 older records plus 5 today and unfiltered recents',async()=>{
      fs.writeFileSync(file,past+data(5));
      await load('good');
      await totals(5);
      assert.equal(await page.locator('.overview-feed a').count(),7);
      assert.match(await page.locator('.overview-feed a').last().getAttribute('href'),/eventId=old-598/);
    });
    await check('500 today is complete',async()=>{
      fs.writeFileSync(file,data(500)+past);
      await load('good');await totals(500);
    });
    await check('one corrupt line only marks the graph',async()=>{
      fs.writeFileSync(file,'corrupt\n'+past+data(5));
      await load('idle');
      assert.equal(await page.locator('[data-attention]').innerText(),'확인할 일이 없습니다');
      await totals(5);
      assert.match(await page.locator('[data-hourly]').innerText(),/손상.*1.*제외/);
    });
    await check('corruption never creates a home alert',async()=>{
      fs.writeFileSync(file,'corrupt\n'+data(5));
      await page.goto(base+'/ops/home',{waitUntil:'networkidle'});
      assert.equal(await page.locator('[data-home-camera]').count(),1);
      assert.equal(await page.locator('[data-attention]').count(),0);
    });
    for(const behind of [false,true])await check('mixed media clock, hidden in storage '+behind,async()=>{
      const pts={...seed,eventId:'pts',startTime:10,updateTime:20,endTime:20,timeBasis:'media-pts-ms',
        timeAnchorUtcMs:now-10,timeAnchorPtsMs:10};
      fs.writeFileSync(file,JSON.stringify(pts)+'\n'+(behind?past:'')+data(5));
      await load('good');await totals(6);
    });
    await check('explicit UTC before the absolute clock threshold',async()=>{
      const early={...seed,eventId:'old-utc',timeBasis:'utc-ms',startTime:100,updateTime:100,endTime:100};
      fs.writeFileSync(file,JSON.stringify(early)+'\n'+data(5));
      await load('good');await totals(5,'');
    });
    await check('anchored epoch-sized media outside the recent list still counts',async()=>{
      const old=now-5*86400000;
      const pts={...seed,eventId:'old-pts',timeBasis:'media-pts-ms',startTime:old,updateTime:old,endTime:old,
        timeAnchorUtcMs:now,timeAnchorPtsMs:old};
      fs.writeFileSync(file,JSON.stringify(pts)+'\n'+past+data(5));
      await load('good');await totals(6);
    });
    await check('hidden older events are not an empty home list',async()=>{
      const removed=Array.from({length:12},(_,i)=>JSON.stringify({...seed,eventId:'former-'+i,channelId:'gone',timeBasis:'utc-ms',
        startTime:now,updateTime:now,endTime:now})).join('\n')+'\n';
      fs.writeFileSync(file,data(1)+removed);
      await page.goto(base+'/ops/home',{waitUntil:'networkidle'});
      assert.match(await page.locator('.home-feed').innerText(),/최근 이벤트를 확인할 수 없습니다/);
      fs.writeFileSync(file,'');
      await page.goto(base+'/ops/home',{waitUntil:'networkidle'});
      assert.match(await page.locator('.home-feed').innerText(),/최근 이벤트가 없습니다/);
    });
    await check('dashboard scans past inaccessible recent rows',async()=>{
      const hidden=data(12).replaceAll('"9001"','"gone"');
      fs.writeFileSync(file,data(7)+hidden);
      await load('good');
      assert.equal(await page.locator('.overview-feed a').count(),7);
    });
    for(const field of ['updateTime','channelId'])await check('duplicate '+field+' lowers confidence',async()=>{
      const value=field==='updateTime'?now-3*86400000:'"9001"';
      fs.writeFileSync(file,'{"'+field+'":'+value+','+data(1).slice(1)+data(2));
      await load('good');await totals(2,'≥');
    });
    await check('midnight daylight saving gap uses the next local midnight',async()=>{
      const zone=await roleContext(browser,runtime,'admin',isolate);
      const dst=await zone.context.newPage();
      try{
        const cdp=await zone.context.newCDPSession(dst);
        await cdp.send('Emulation.setTimezoneOverride',{timezoneId:'America/Sao_Paulo'});
        await dst.clock.setFixedTime(new Date('2018-11-04T12:00:00Z'));
        const [request]=await Promise.all([dst.waitForRequest(r=>new URL(r.url()).searchParams.has('hourBoundsMs')),
          dst.goto(url)]);
        const query=new URL(request.url()).searchParams;
        assert.equal(Number(query.get('hourBoundsMs').split(',')[0]),Date.parse('2018-11-04T03:00:00Z'));
        assert.equal(Number(query.get('hourBoundsMs').split(',')[24]),Date.parse('2018-11-05T02:00:00Z'));
        assert.deepEqual(zone.blocked,[]);
      }finally{await zone.context.close();}
    });
    await check('unknown old time, storage fallback and anchored event mixed',async()=>{
      const pts={...seed,startTime:10,updateTime:20,endTime:20,timeBasis:'media-pts-ms',timeAnchorUtcMs:0,timeAnchorPtsMs:0};
      const mixed=[pts,{...pts,eventId:'stored',recordedAtMs:now},
        {...pts,eventId:'anchored',timeAnchorUtcMs:now-20,recordedAtMs:now-3*86400000}];
      fs.writeFileSync(file,mixed.map(r=>JSON.stringify(r)).join('\n')+'\n'+past+data(5));
      const before=fs.readFileSync(file);
      await load('good');await totals(7,'≥');
      assert.deepEqual(fs.readFileSync(file),before);
    });
    await check('midnight limits, clock reversal and storage order',async()=>{
      const start=new Date(now).setHours(0,0,0,0);
      const end=new Date(new Date(now).setDate(new Date(now).getDate()+1)).setHours(0,0,0,0);
      const records=[start-1,end-1,end,start].map((recordedAtMs,i)=>({...seed,eventId:'edge-'+i,timeBasis:'media-pts-ms',
        startTime:20+i,updateTime:20+i,endTime:20+i,timeAnchorUtcMs:0,recordedAtMs}));
      fs.writeFileSync(file,records.map(r=>JSON.stringify(r)).join('\n')+'\n');
      await load('good');
      assert.equal(await page.locator('[data-camera] td').last().innerText(),'2');
      const bars=await page.locator('[data-hourly] rect title').allTextContents();
      assert.deepEqual(bars,Array.from({length:24},(_,i)=>i+'시 '+(i===0||i===23?1:0)+'건'));
      assert.deepEqual(await page.locator('.overview-feed a time').evaluateAll(ns=>ns.map(n=>n.dateTime)),
        records.toReversed().map(r=>new Date(r.recordedAtMs).toISOString()));
    });
    await check('one summary across appends without paging the day',async()=>{
      fs.writeFileSync(file,past+data(1100));
      let appended=false;
      const match=u=>u.searchParams.has('hourBoundsMs');
      await page.route(match,async route=>{
        const res=await route.fetch();
        if(!appended){
          fs.appendFileSync(file,data(1).replace('watch-0','between-reads'));
          appended=true;
        }
        await route.fulfill({response:res});
      });
      try{
        await load('good');await totals(1100);
        assert(appended);
        await page.click('#opsDashboardRefresh');
        await page.waitForFunction(()=>document.querySelector('[data-camera] td:last-child')?.textContent==='1101');
        await totals(1101);
        assert.equal(calls.filter(match).length,2);
      }finally{await page.unroute(match);}
    });
    for(const n of [2000,2001])await check('exact threshold '+n,async()=>{
      fs.writeFileSync(file,data(n)+past);
      await load('good');await totals(2000,n>2000?'≥':'');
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
        assert.equal(await page.locator('[data-attention]').innerText(),'확인할 일이 없습니다');
        assert.equal(await page.locator('[data-ops-scene-photo]').count(),0);
        assert.match(await page.locator('[data-camera]').innerText(),/서문 홀/);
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
    await checkOverviewPhotos(context,base,file,seed,check);
    assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.deepEqual(failures,[]);
  }finally{fs.writeFileSync(file,original);await context.close();}
}
