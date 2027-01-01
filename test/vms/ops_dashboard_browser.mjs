// 파일 용도: 운영 요약을 실제 응답·시청·진단 이동과 대조하고 독립 실패와 권한 종료를 관찰한다.
import {diagnosticView} from './dashboard_navigation.mjs';
import {consoleAppearance,checkPresentation} from './ui_observation.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {roleContext,observeLocalMedia,observeStart,selectedPair,released,resources,releasedSubscriptions,eventually} from './live_browser.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';

const read=file=>JSON.parse(fs.readFileSync(file));
const cases=read(new URL('ops_dashboard_cases.json',import.meta.url));
const api='/ops/api/',runtimePath=api+'runtime/status',health=api+'source-health',events=api+'events/status';
const home='/ops/home',dashboard='/ops/dashboard',summary='.vms-summary';
const pathname=r=>new URL(r.url()).pathname;
const hash=b=>createHash('sha256').update(b).digest('hex');
export function validateDashboardCases(feature){assert.deepEqual(feature.definition.uiCases,cases);}

async function metric(page,id,expected){
  assert(Number.isSafeInteger(expected) && expected>=0,id+' requires a real count');
  const displayed=(await page.locator('#'+id).innerText()).trim();
  assert.equal(displayed,String(expected),id);
  return Number(displayed);
}
async function unavailable(page,id,denied=false){
  assert.match((await page.locator('#'+id).innerText()).trim(),denied?/^(권한 없음|Access denied)$/:/^(확인 불가|Unavailable)$/);
}
// 응답의 집계 입력과 DOM 숫자를 따로 보존한다. 개별 사건·계정·원본 경로는 포함하지 않는다.
export async function snapshot(page,isHome,action,phase='ready',failed=''){
  const start=process.hrtime.bigint().toString();
  const routes=isHome?[runtimePath,api+'sources',api+'rules/catalog',api+'users']:[runtimePath,health,events,api+'rules/catalog'];
  if(isHome){
    const [eventsRead]=await Promise.all([page.waitForResponse(r=>pathname(r)===events &&
      new URL(r.url()).searchParams.get('limit')==='12'),action()]);
    assert.equal(eventsRead.status(),200);
    await page.locator('.ops-home').waitFor();
    assert.equal(await page.locator('#homeActiveSessions,#homeUserCount,#homeVaRuleCount,#homeEventRuleCount').count(),0);
    await page.locator('.home-more summary').click();
  }
  const open=async()=>{
    if(isHome){
      await page.locator('.home-more a[href="/ops/dashboard#configuration"]').click();
      assert.equal(await page.locator('#opsDiagnosticSection').inputValue(),'configuration');
    }else{
      await action();
      await diagnosticView(page);
    }
  };
  const received=await Promise.all([...routes.map(url=>page.waitForResponse(r=>pathname(r)===url &&
    (url!==events || new URL(r.url()).searchParams.get('limit')==='5'))),open()]);
  const values={};
  for(const [i,url] of routes.entries()){
    const response=received[i];
    assert.equal(response.status(),url===failed?(url===api+'users'?403:503):200,url);
    if(url!==failed)values[url]=await response.json();
  }
  await page.locator(summary+'[data-state="'+phase+'"]'+(isHome?'':'[data-diagnostics="'+(failed?'failed':'ready')+'"]')).waitFor();
  const actual={},prefix=isHome?'home':'dash';
  if(failed!==runtimePath){
    const {sessionManager:s,analysisMatching:m,webrtcHttp:w}=values[runtimePath];
    actual.sessions=await metric(page,prefix+'ActiveSessions',s.activeSessions);
    actual.streams=await metric(page,prefix+'ActiveStreams',s.registryActiveStreams??s.resourceActiveStreams);
    actual.taps=await metric(page,isHome?'homeAnalysisTaps':'dashActiveTaps',s.activeAnalysisTaps??m.activeTapCount);
    if(isHome)actual.stale=await metric(page,'homeStaleTaps',m.activeTaps.filter(t=>t.lastUsedAgeMs>5000).length);
    else actual.published=await metric(page,'dashPublishSources',w.publishSources.length);
  }else await unavailable(page,prefix+'ActiveSessions');
  if(isHome){
    const catalog=values[api+'rules/catalog'];
    actual.channels=await metric(page,'homeChannelCount',values[api+'sources'].sources.length);
    actual.va=await metric(page,'homeVaRuleCount',catalog.vaRules.length);
    actual.rules=await metric(page,'homeEventRuleCount',catalog.rules.length);
    if(failed===api+'users')await unavailable(page,'homeUserCount',true);
    else actual.users=await metric(page,'homeUserCount',values[api+'users'].users.length);
  }else{
    if(failed===events)await unavailable(page,'dashRecentEvents');
    else actual.events=await metric(page,'dashRecentEvents',values[events].records.records.length);
    const items=values[health].sourceHealth;
    actual.sources=items.length;
    actual.live=items.filter(s=>s.status==='live').length;
    assert.equal((await page.locator('#dashHealthBadges dd').first().innerText()).trim(),actual.live+'/'+items.length);
    if(!failed){
      await diagnosticView(page,'dashRuntimeTrendSparkline',true);
      assert(await page.locator('#dashRuntimeTrendBaseline').isVisible());
      assert((await page.locator('#dashRuntimeTrendBaseline').innerText())
        .includes('latest '+actual.sessions+'/'+actual.streams+'/'+actual.taps+' '));
      await diagnosticView(page);
    }
    actual.offline=await metric(page,'dashOfflineSources',items.filter(s=>s.status==='offline').length);
    actual.stale=await metric(page,'dashStaleSources',items.filter(s=>s.status==='stale').length);
    assert.equal(await page.locator('#dashHealthBadges').getAttribute('data-event-semantic-source-health-count'),String(items.length));
    assert(await page.locator(summary+' a[href="/ops/events"]').isVisible());
    for(const id of ['ops-root-cause','ops-incident-timeline']){
      await diagnosticView(page,id);
      assert(await page.locator('#'+id).isVisible());
      assert.equal(await page.locator('#'+id+' > [data-ops-diagnostic-content]').isVisible(),!failed,id);
    }
    await diagnosticView(page);
  }
  const r=values[runtimePath],sm=r?.sessionManager;
  actual.sample={start,end:process.hrtime.bigint().toString(),failed,
    responses:routes.map((route,i)=>({route,status:received[i].status(),...(values[route] && {sha256:hash(JSON.stringify(values[route]))})})),
    ...(r && {runtime:{sessions:sm.activeSessions,registry:sm.registryActiveStreams,resources:sm.resourceActiveStreams,
      taps:sm.activeAnalysisTaps,fallback:r.analysisMatching?.activeTapCount,
      ...(isHome?{ages:r.analysisMatching.activeTaps.map(t=>t.lastUsedAgeMs)}:{published:r.webrtcHttp.publishSources.length})}}),
    ...(isHome?{channels:values[api+'sources'].sources.length,rules:values[api+'rules/catalog'].rules.length,
      va:values[api+'rules/catalog'].vaRules.length,users:values[api+'users']?.users.length}:
      {states:values[health].sourceHealth.map(s=>s.status),eventCount:values[events]?.records.records.length,
       badge:(await page.locator('#dashHealthBadges dd').first().innerText()).trim()})};
  return actual;
}

// 수명주기 표본과 집중 화면 모두에서 실제 응답의 필드 우선순위·권한·실패 후 복원을 재판독한다.
export function assertDashboardSamples(rows){
  const [admin,operator,viewer]=rows;
  assert.deepEqual(viewer.error.denied,[home,dashboard,'/ops/events',runtimePath,health,events+'?limit=5&includeArchives=1']
    .map(route=>({route,status:403})),'wrong viewer denial route');
  const owners=new Map();
  let last=0n;
  const sample=(row,isHome,failed='')=>{
    const p=row?.sample,r=p?.runtime;
    assert(p && p.failed===failed && /^\d+$/.test(p.start) && /^\d+$/.test(p.end) &&
      BigInt(p.start)>last && BigInt(p.end)>BigInt(p.start),'missing or reordered dashboard refresh');
    last=BigInt(p.end);
    const routes=isHome?[runtimePath,api+'sources',api+'rules/catalog',api+'users']:[runtimePath,health,events,api+'rules/catalog'];
    assert.deepEqual(p.responses.map(x=>x.route),routes,'wrong dashboard endpoint');
    for(const x of p.responses)assert(x.route===failed?x.status===(isHome?403:503) && !x.sha256:
      x.status===200 && /^[a-f0-9]{64}$/.test(x.sha256),'wrong dashboard response');
    for(const response of p.responses){
      if(response.route===failed)continue;
      const prior=owners.get(response.sha256);
      assert(!prior || prior===response.route,'response belongs to another dashboard endpoint');
      owners.set(response.sha256,response.route);
    }
    const number=(key,n)=>assert(Number.isSafeInteger(n) && n>=0 && row[key]===n,'dashboard count differs: '+key);
    if(failed===runtimePath){
      assert(!r && ['sessions','streams','taps','published'].every(k=>!Object.hasOwn(row,k)),'stale runtime displayed');
    }else{
      number('sessions',r.sessions);number('streams',r.registry??r.resources);number('taps',r.taps??r.fallback);
      if(isHome)number('stale',r.ages.filter(n=>n>5000).length);
      else number('published',r.published);
    }
    if(isHome){
      for(const k of ['channels','va','rules'])number(k,p[k]);
      if(failed)assert(!Object.hasOwn(row,'users') && p.users===undefined,'forbidden user count');
      else number('users',p.users);
    }else{
      assert(Array.isArray(p.states) && p.states.every(s=>typeof s==='string' && s.length),'missing source health');
      for(const key of ['live','offline','stale'])number(key,p.states.filter(s=>s===key).length);
      number('sources',p.states.length);
      assert.equal(p.badge,row.live+'/'+row.sources,'health badge differs');
      if(failed===events)assert(!Object.hasOwn(row,'events') && p.eventCount===undefined,'stale events displayed');
      else number('events',p.eventCount);
    }
  };
  // 수집은 operator, viewer, admin 순서다. 영수증에서는 등록 순서로 재배치한다.
  sample(operator.boundary.limited,true,api+'users');
  sample(operator.normal.direct,false);sample(operator.normal.refreshed,false);
  const a=admin.normal,recovery=admin.error.recovery;
  for(const home of [a.initial,a.preview.during,a.after])sample(home,true);
  sample(a.direct,false);
  sample(recovery.injectedEmpty,false);sample(recovery.injectedZero,false);
  assert(recovery.injectedEmpty.events===0 && recovery.injectedEmpty.sources===0 &&
    recovery.injectedZero.streams===0 && recovery.injectedZero.taps===0 &&
    recovery.injectedZero.sample.runtime.resources===4 && recovery.injectedZero.sample.runtime.fallback===3,
    'missing dashboard zero controls');
  for(const path of [events,runtimePath,api+'rules/catalog'])sample(recovery.injected503[path],false,path);
  sample(recovery.latest,false);
  assert.match(recovery.superseded,/^released$|request is already canceled/i);
}

async function monitor(page,context,runtime,port){
  const base=runtime.httpBase,request=context.request;
  assertLocalIceConfig(await (await request.get(base+'/webrtc/config')).json(),port);

  assert.deepEqual(await resources(request,base),{aliases:0,peers:0});
  const {views}=read(runtime.registrySeedPayloadPaths.views);
  const camera=views.find(v=>v.viewId===runtime.auth.defaultViewId && v.enabled && v.allowedOverlayModes.includes('va-overlay'));
  assert(camera,'owned preview missing');
  const view=camera.viewId;
  const homePage=await context.newPage();
  try {
  await homePage.goto(base+home);
  await page.locator('nav a[href="/ops/live"]').click();
  const button=page.locator('[data-vms-ops-live] [data-source-view="'+view+'"]');
  const session=await observeStart(page,{view},()=>button.click());
  const video=page.locator('[data-tile][aria-current=true] video');
  await video.waitFor();await video.scrollIntoViewIfNeeded();
  const pair=await selectedPair(video,Date.now()+17000,view);
  const before=await video.evaluate(el=>el.currentTime);
  const during=await snapshot(homePage,true,()=>homePage.click('#opsHomeRefresh'));
  await eventually(async()=>video.evaluate((el,t)=>el.videoWidth>0 && el.currentTime>t && !el.paused,before),'preview stopped on refresh');
  assert.equal(await button.getAttribute('aria-selected'),'true');
  assert.deepEqual(await resources(request,base),{aliases:1,peers:1});
  await page.locator('nav a[href="/ops/home"]').click();
  const retired=await released(context,base,session);
  await eventually(async()=>{
    const response=await request.get(base+runtimePath);assert.equal(response.status(),200);
    const life=(await response.json()).sourceLifecycle;
    return ['clientSessionAliases','httpEgressSessions','activeSessions','resourceActiveSessions','activeAnalysisTaps']
      .every(key=>life[key]===0);
  },'owned preview not returned');
  const subscriptions=await releasedSubscriptions(request,base);
  return {during,view,pairConfirmed:Boolean(pair),retired,subscriptions};
  } finally { await homePage.close(); }
}

async function capture(page,dir,name,width,language,theme,anchor=summary){
  await page.setViewportSize({width,height:1000});
  await consoleAppearance(page,language,theme);
  const target=page.locator(anchor).first();
  await checkPresentation(target,width,language,theme);
  assert(await page.locator(summary).evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
    [...el.querySelectorAll('dt,dd,a,button')].every(n=>n.scrollWidth<=n.clientWidth+1 && n.scrollHeight<=n.clientHeight+1)),
    name+' clipped summary '+width);
  const file='ops_dashboard-'+name+'-'+width+'-'+language+'.png';
  const url=new URL(page.url());
  const route=url.pathname+url.hash;
  if(name.startsWith('home-'))assert.equal(route,'/ops/dashboard#configuration');
  return {file,route,width,language,theme,sha256:hash(await page.screenshot({path:path.join(dir,file),animations:'disabled'}))};
}

// 정상 응답 대조와 별개로 빈 목록, 단일 실패, 앞선 요청의 늦은 종료를 재현한다.
async function interruptions(page,base){
  const refresh=()=>page.click('#opsDashboardRefresh');
  const match=path=>url=>url.origin===base && url.pathname===path;
  const emptyHealth=match(health),emptyEvents=match(events);
  await page.route(emptyHealth,r=>r.fulfill({json:{ok:true,sourceHealth:[]}}));
  await page.route(emptyEvents,r=>r.fulfill({json:{ok:true,records:{records:[]}}}));
  let empty;
  try{
    empty=await snapshot(page,false,refresh);
    assert.equal(empty.sources,0);assert.equal(empty.events,0);
    const text=await page.locator(summary).innerText();
    assert.match(text,/No sources to report|표시할 소스가 없습니다/);
    assert.match(text,/No recent events|최근 이벤트가 없습니다/);
  }finally{await page.unroute(emptyHealth);await page.unroute(emptyEvents);}
  const primary=match(runtimePath);
  await page.route(primary,async route=>{
    const original=await route.fetch({maxRedirects:0});
    const json=await original.json();
    Object.assign(json.sessionManager,{registryActiveStreams:0,resourceActiveStreams:4,activeAnalysisTaps:0});
    json.analysisMatching.activeTapCount=3;
    await route.fulfill({response:original,json});
  });
  let zero;
  try{
    zero=await snapshot(page,false,refresh);
    assert.equal(zero.streams,0);assert.equal(zero.taps,0);
  }finally{await page.unroute(primary);}
  const partial={};
  for(const path of [events,runtimePath,api+'rules/catalog']){
    const target=match(path);
    await page.route(target,r=>r.fulfill({status:503,json:{error:'unavailable'}}));
    try{partial[path]=await snapshot(page,false,refresh,path===api+'rules/catalog'?'ready':'partial',path);}
    finally{await page.unroute(target);}
    await snapshot(page,false,refresh);
  }
  const seen=Promise.withResolvers(),release=Promise.withResolvers(),done=Promise.withResolvers();
  let first=true;
  await page.route(emptyEvents,async route=>{
    if(!first)return route.fallback();
    first=false;
    seen.resolve();
    await release.promise;
    try{await route.fulfill({status:503,json:{error:'superseded'}});done.resolve('released');}
    catch(error){done.resolve(String(error));}
  });
  const bounded=async promise=>{
    let timer;
    try{return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('held event request missing')),9000);
    })]);}finally{clearTimeout(timer);}
  };
  try{
    await refresh();await bounded(seen.promise);
    await page.locator(summary+'[data-state="loading"]').waitFor();
    assert(!(await page.locator('#ops-root-cause').isVisible()));
    const latest=await snapshot(page,false,refresh);
    release.resolve();
    const settled=await bounded(done.promise);
    assert.match(settled,/^released$|request is already canceled/i);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert(await page.locator(summary+'[data-state="ready"][data-diagnostics="ready"]').isVisible());
    await metric(page,'dashRecentEvents',latest.events);
    return {injectedZero:zero,injectedEmpty:empty,injected503:partial,superseded:settled,latest};
  }finally{release.resolve();await page.unroute(emptyEvents);}
}

// 링크 복사 요청은 해당 페이지에서만 관찰한다. 호스트 클립보드로 시험 주소를 보내지 않는다.
// 제품의 순서와 실제 쓰기 인자를 보존하고 호스트의 두 클립보드 진입점만 페이지 메모리로 격리한다.
export function isolateDashboardCopy() {
  const writes=[], attempts=[];
  const command=Object.getOwnPropertyDescriptor(document,'execCommand');
  const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
  function restore(object,key,prior){
    if(prior)Object.defineProperty(object,key,prior);
    else delete object[key];
  }
  const dispose=()=>{
    restore(document,'execCommand',command);
    restore(navigator,'clipboard',clipboard);
    delete window.__dashboardCopy;
  };
  const save=(path,text)=>{
    if(typeof text!=='string'||!text.length)return false;
    writes.push({path,text});
    return true;
  };
  try{
    Object.defineProperty(document,'execCommand',{configurable:true,value:name=>{
      if(name!=='copy')throw Error('unexpected clipboard command');
      const target=document.activeElement;
      const selected=target instanceof HTMLTextAreaElement && target.isConnected;
      attempts.push(selected?'textarea':'event');
      const data=new DataTransfer();
      const event=new ClipboardEvent('copy',{clipboardData:data,cancelable:true,bubbles:true});
      (target??document).dispatchEvent(event);
      if(event.defaultPrevented)return save('event',data.getData('text/plain'));
      if(!selected)return false;
      return save('textarea',target.value.slice(target.selectionStart,target.selectionEnd));
    }});
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{
      attempts.push('writeText');
      if(!save('writeText',text))throw Error('empty clipboard write');
    }},configurable:true});
    window.__dashboardCopy={writes,attempts,dispose};
  }catch(error){dispose();throw error;}
}

export function checkCopiedFilter(value,expected) {
  assert.equal(value.writes.length,1);
  const [{text,path}]=value.writes;
  const order=['event','textarea','writeText'];
  assert(order.includes(path));
  assert.deepEqual(value.attempts,order.slice(0,order.indexOf(path)+1));
  assert(typeof text==='string' && text===expected,'copied filter differs');
  return {method:path,attempts:value.attempts,copiedSha256:hash(text),expectedSha256:hash(expected)};
}

async function operatorFilters(page,base){
  const query=page.locator('#dashIncidentTimelineSearch'), source=page.locator('#dashIncidentTimelineSource');
  const share=page.locator('#dashIncidentTimelineShare');
  const selectors=['.ops-workspace-dashboard .ops-workspace-diagnostic-grid','#ops-root-cause',
    '#dashRuntimeText','#ops-incident-timeline'];
  for(const [i,id] of ['ops-root-cause','ops-root-cause','dashRuntimeRows','ops-incident-timeline'].entries()){
    await diagnosticView(page,id,id==='dashRuntimeRows');
    await page.locator(selectors[i]).first().waitFor({state:'visible'});
  }
  await query.fill('__no_match__');
  await page.waitForURL(url=>new URLSearchParams(url.hash.slice(1)).get('incidentQ')==='__no_match__');
  await page.locator('#dashIncidentTimelineText').filter({hasText:/필터에 맞는|no (matching|results)|match (the|this) filter/i}).waitFor();
  await query.fill('');
  await page.waitForURL(url=>!new URLSearchParams(url.hash.slice(1)).has('incidentQ'));
  assert.deepEqual(await source.selectOption('event-record'),['event-record']);
  assert.equal(await source.inputValue(),'event-record');
  await query.fill('event');
  await page.waitForURL(url=>{
    const filter=new URLSearchParams(url.hash.slice(1));
    return filter.get('incidentQ')==='event' && filter.get('incidentSource')==='event-record';
  });
  const expected=page.url();
  assert.equal(new URL(expected).origin,base);
  assert.equal(new URL(expected).pathname,dashboard);
  await page.evaluate(isolateDashboardCopy);
  try{
    await share.click();
    const target=await share.getAttribute('data-incident-share-url');
    assert.equal(target,expected);
    const copied=await page.evaluate(()=>{
      const {attempts,writes}=window.__dashboardCopy;
      return {attempts,writes};
    });
    const proof=checkCopiedFilter(copied,expected);
    const url=new URL(copied.writes[0].text);
    assert.equal(url.origin+url.pathname,base+dashboard);
    const params=new URLSearchParams(url.hash.slice(1));
    assert.equal(params.get('incidentQ'),'event');
    assert.equal(params.get('incidentSource'),'event-record');
    await page.goto(base+home);
    assert.equal(page.url(),base+home);
    await page.goto(url.href);
    await eventually(async()=>await source.inputValue()==='event-record' && await query.inputValue()==='event',
      'copied filter was not restored');
    assert.equal(page.url(),url.href);
    return {route:dashboard,query:'event',source:'event-record',...proof,restoredSha256:hash(page.url()),
      panels:selectors,empty:true,restored:true};
  }finally{
    await page.evaluate(()=>window.__dashboardCopy?.dispose());
  }
}

async function jumps(page,base){
  const input=page.locator('#dashIncidentTimelineSearch');
  await diagnosticView(page,'ops-incident-timeline');
  await input.fill('camera');
  await page.waitForURL(url=>new URLSearchParams(url.hash.slice(1)).get('incidentQ')==='camera');
  const original=page.url(),targets=['ops-root-cause','ops-incident-timeline'];
  for(const [index,id] of targets.entries()){
    await diagnosticView(page);
    await page.locator(summary+' button').nth(index).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),id);
    assert.equal(page.url(),original);assert.equal(await input.inputValue(),'camera');
  }
  await diagnosticView(page);
  await page.locator(summary+' a[href="/ops/events"]').click();
  await page.waitForURL(url=>url.origin===base && url.pathname==='/ops/events');
  return {targets,filter:'camera',direct:'/ops/events'};
}

async function layouts(page,dir,name){
  const files=[];
  for(const [width,lang,theme] of [[320,'ko','light'],[320,'en','dark'],[390,'ko','dark'],
    [760,'en','light'],[1180,'ko','light'],[1600,'en','dark']]){
    for(const [part,anchor] of [['counts','.vms-summary-grid section:first-child'],...(width<=760?[['status','.vms-summary-grid section:last-child']]:[]),['actions','.vms-summary-actions']])
      files.push(await capture(page,dir,name+'-'+part,width,lang,theme,anchor));
  }
  return files;
}

export async function checkDashboard(browser,handle,feature,isolateContext,localIcePort,dir){
  const {runtime}=handle,base=runtime.httpBase;
  const save=(file,data)=>fs.writeFileSync(path.join(dir,'ops_dashboard-'+file+'.json'),JSON.stringify(data),{mode:0o600,flag:'wx'});
  const results=[];
  for(const role of ['operator','viewer','admin']){
    const {context,blocked}=await roleContext(browser,runtime,role,isolateContext);
    const errors=[];
    let page;
    try{
      if(role==='admin')await observeLocalMedia(context,runtime,localIcePort,blocked);
      page=await context.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{
        if(pathname(r).startsWith('/ops/'))fs.appendFileSync(path.join(dir,'ops_dashboard-http.jsonl'),
          JSON.stringify({role,route:pathname(r),status:r.status()})+'\n',{mode:0o600});
      });
      let observation;
      if(role==='viewer'){
        const denied=[];
        for(const route of [home,dashboard,'/ops/events',runtimePath,health,events+'?limit=5&includeArchives=1']){
          const response=await context.request.get(base+route,{maxRedirects:0});
          assert.equal(response.status(),403,route);
          assert(!(await response.text()).includes('data-vms-ops-summary'));
          denied.push({route,status:403});
        }
        observation={normal:{role},error:{denied},boundary:{noSummary:true}};
      }else if(role==='operator'){
        const limited=await snapshot(page,true,()=>page.goto(base+home),'partial',api+'users');
        const direct=await snapshot(page,false,()=>page.goto(base+dashboard));
        const refreshed=await snapshot(page,false,()=>page.click('#opsDashboardRefresh'));
        const filters=await operatorFilters(page,base);
        observation={normal:{direct,refreshed,filters},error:{users:403},boundary:{limited}};
      }else{
        const initial=await snapshot(page,true,()=>page.goto(base+home));
        assert(initial.channels>0 && initial.users>0);
        const homeFiles=await layouts(page,dir,'home');
        const preview=await monitor(page,context,runtime,localIcePort);
        const after=await snapshot(page,true,()=>page.click('#opsHomeRefresh'));
        assert.equal(after.sessions,0);
        const operator=results.find(r=>r.role==='operator');
        save('step-0',{initial,preview,after,homeFiles,operator:[operator.boundary.limited,operator.normal.direct,operator.normal.refreshed]});
        const direct=await snapshot(page,false,()=>page.locator(summary+' a[href="/ops/dashboard"]').click());
        const files=await layouts(page,dir,'dashboard');
        const recovery=await interruptions(page,base);
        const links=await jumps(page,base);
        save('step-1',{direct,files,recovery,links});
        await snapshot(page,false,()=>page.goto(base+dashboard));
        const logout=await context.request.post(base+'/logout',{headers:{Origin:base},maxRedirects:0});
        assert.equal(logout.status(),302);
        await Promise.all([page.waitForResponse(r=>pathname(r).startsWith(api) && r.status()===401),
          page.waitForURL(url=>url.pathname==='/login'),page.click('#opsDashboardRefresh')]);
        assert.equal(await page.locator(summary).count(),0);
        observation={normal:{initial,preview,after,direct,links},error:{recovery,logout:401},boundary:{homeFiles,files}};
      }
      assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
      const item=cases.find(c=>c.role===role);
      results.push({...item,result:'PASS',oracleSha256:feature.files[item.oracle],...observation});
    }catch(error){
      const state=await page?.locator(summary).innerText({timeout:1000}).catch(()=>null);
      save('failure',{role,message:error.message,stack:error.stack,state,errors,blocked});
      await page?.screenshot({path:path.join(dir,'ops_dashboard-failure.png'),timeout:1500}).catch(()=>{});
      throw error;
    }finally{await context.close();}
  }
  return cases.map(item=>results.find(result=>result.id===item.id));
}
