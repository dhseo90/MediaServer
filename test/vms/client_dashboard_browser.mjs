// 파일 용도: 허용 뷰 응답, 저장 이벤트, 접근 요청과 관리자 미리보기를 실제 브라우저에서 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {roleContext} from './live_browser.mjs';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';

const read=file=>JSON.parse(fs.readFileSync(file));
const cases=read(new URL('client_dashboard_cases.json',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
const list='/client/api/views',home='/client/dashboard',events='/client/events',access='/client/request-access';
const detail='#detail',panel='[data-testid="client-dashboard-shell"]',cards='.client-compare-card';
const presetKey='mediaServerClientDashboardPresetConfig.v1';
const route=(id,leaf='dashboard')=>list+'/'+encodeURIComponent(id)+'/'+leaf;
const link=(page,view,event)=>page+'#'+new URLSearchParams({view,...(event && {event})});
const match=(base,pathname)=>url=>url.origin===base && url.pathname===pathname;
const byView=id=>'#views .view[data-view-id="'+id+'"]';
export function validateClientCases(feature){assert.deepEqual(feature.definition.uiCases,cases);}

function owned(runtime){
  const root=fs.realpathSync(runtime.temporaryRoot);
  assert.equal(path.dirname(fs.realpathSync(runtime.eventStoragePath)),root);
  assert(fs.lstatSync(runtime.eventStoragePath).isFile());
  const {views}=read(runtime.registrySeedPayloadPaths.views),{sources}=read(runtime.registrySeedPayloadPaths.sources);
  const eligible=views.filter(v=>v.enabled && v.showDashboard && v.showEvents);
  const first=eligible.find(v=>v.viewId===runtime.auth.defaultViewId);
  const other=eligible.find(v=>v.sourceId!==first.sourceId);
  const source=sources.find(s=>s.sourceId===first.sourceId);
  assert(source.enabled && source.kind==='file' && other);
  const event=seedEventRecordFixture(runtime.eventStoragePath,{eventId:'client-summary-'+runtime.runId,
    sourceId:source.sourceId,streamId:source.canonicalSourceKey,scenarioName:'Dashboard observation'});
  return {...(runtime.durationIteration && {requestUsername:"summary_"+hash(runtime.runId).slice(0,12)}),id:first.viewId,name:first.displayName,second:other.viewId,other:other.displayName,event:event.eventId,
    files:sources.filter(s=>s.file).map(s=>s.file)};
}
async function get(context,base,url,status=200){
  const response=await context.request.get(base+url,{maxRedirects:0});
  assert.equal(response.status(),status,url);
  return response.json();
}
async function observe(page,base,path,action,status=200){
  const [response]=await Promise.all([page.waitForResponse(r=>match(base,path)(new URL(r.url())) && r.status()===status),action()]);
  return response.json();
}
async function selected(page,id){
  await page.locator(byView(id)+'[aria-pressed="true"]').waitFor();
  await page.locator(panel).waitFor();
}
async function failure(page){
  await page.locator(detail+' [role=alert]').waitFor();
  assert.equal(await page.locator(panel+', [data-client-event], [data-client-copy]').count(),0);
}
function safeText(text,f){
  assert(!/(?:rtsp|https?|wss?):\/\/|\/(?:ops|lab|webrtc)\/|debugCounters|passwordHash|tokenHash|sessionId|\bbbox\b|\{\s*"|private-error-marker/i.test(text),'unexpected viewer material');
  for(const value of [...f.files,f.other])assert(!text.includes(value),'unassigned or private value');
}
async function safe(page,f){
  assert.equal(await page.locator('body').getAttribute('data-client-preview'),'false');
  assert.equal(await page.locator('a[href^="/ops"],a[href^="/lab"],#ruleEditor,#profileEditor,#clientDashboardPresetConfigInput textarea').count(),0);
  const text=await page.locator('body').innerText();
  const fields=await page.locator('#views,#detail').evaluateAll(nodes=>nodes.flatMap(n=>[n.textContent,
    ...Array.from(n.querySelectorAll('[title],[aria-label],input'),e=>[e.title,e.getAttribute('aria-label'),e.value].join(' '))]).join(' '));
  safeText(text,f);
  safeText(fields,f);
  return {exposed:false,sha256:createHash('sha256').update(JSON.stringify([text,fields])).digest('hex')};
}

// 복사 내용은 브라우저 안에서만 판독하며 운영체제 클립보드에는 쓰지 않는다.
async function copy(page,f){
  await page.evaluate(()=>{
    document.execCommand=()=>false;
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}});
  });
  const result={};
  for(const kind of ['status','events']){
    await page.evaluate(()=>{window.copied=null;});
    await page.locator('[data-client-copy="'+kind+'"]').first().click();
    await page.waitForFunction(()=>typeof window.copied==='string');
    const text=await page.evaluate(()=>window.copied);
    safeText(text,f);
    assert.match(text,kind==='status'?/상태 요약|Status summary/i:/이벤트 요약|Event summary/i);
    result[kind]=hash(text);
  }
  return result;
}
async function capture(page,dir,name,selector,width,lang,theme){
  await page.setViewportSize({width,height:1000});
  const header=page.locator('header.app-chrome');
  await header.locator('.language-select').selectOption(lang);
  if(await page.locator('html').getAttribute('data-theme')!==theme)await header.locator('#themeToggleBtn').click();
  await page.locator('html[lang="'+lang+'"][data-theme="'+theme+'"]').waitFor();
  const target=page.locator(selector).first();
  await target.waitFor();
  await target.evaluate(async el=>{
    await document.fonts.ready;el.scrollIntoView({block:'center'});
    for(let i=0;i<4;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  });
  const geometry=await target.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {width:innerWidth,document:document.documentElement.scrollWidth,left:r.left,right:r.right,
      visible:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),text:el.scrollWidth<=el.clientWidth+1};
  });
  assert(geometry.visible && geometry.text && geometry.left>=-1 && geometry.right<=width+1 && geometry.document<=width+1,
    name+' '+JSON.stringify(geometry));
  const file='client_dashboard-'+name+'-'+width+'-'+lang+'.png';
  return {file,width,lang,theme,geometry,sha256:hash(await page.screenshot({path:path.join(dir,file),animations:'disabled'}))};
}
const layouts=[[320,'ko','light'],[320,'en','dark'],[390,'ko','dark'],[760,'en','light'],[1180,'ko','light'],[1600,'en','dark']];
async function presets(page,f,dir){
  const key=presetKey,open='[data-testid="client-dashboard-preset-config"] summary';
  const group='[data-preset-group="placePresets"]',input=name=>group+' input[name="'+name+'"]';
  const prior={key:'hall',label:'Hall',weight:81,terms:['hall','lobby']};
  await page.evaluate(({key,prior})=>localStorage.setItem(key,JSON.stringify({placePresets:[prior],eventPresets:[]})),{key,prior});
  await page.reload();await selected(page,f.id);
  await page.click(open);
  assert.equal(await page.inputValue(input('label')),prior.label);
  await page.fill(input('label'),'North hall');
  await page.fill(input('terms'),'north, lobby');
  await page.click('#clientDashboardPresetApply');
  assert.match(await page.locator('#clientDashboardPresetStatus').innerText(),/저장됨|Saved/);
  const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual(stored.placePresets,[{...prior,label:'North hall',terms:['north','lobby']}]);
  const image=await capture(page,dir,'preset',input('label'),320,'en','dark');
  await page.reload();await selected(page,f.id);await page.click(open);
  assert.equal(await page.inputValue(input('label')),'North hall');
  await page.click('#clientDashboardPresetReset');
  assert.match(await page.locator('#clientDashboardPresetStatus').innerText(),/초기화됨|Reset/);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
  await page.selectOption('#clientDashboardCompareFilter','live');
  assert.equal(await page.locator(cards).count(),0);
  await page.selectOption('#clientDashboardCompareFilter','all');
  await page.selectOption('#clientDashboardCompareSort','events');
  await page.reload();await selected(page,f.id);
  assert.equal(await page.inputValue('#clientDashboardCompareSort'),'events');
  assert.equal(await page.locator(cards).count(),1);
  return {prior,stored,reset:true,sort:'events',image};
}

async function recover(page,base,f){
  const target=match(base,route(f.id)),refresh=()=>page.click('#refresh');
  await page.route(target,r=>r.fulfill({status:503,json:{error:'private-error-marker'}}));
  try{
    await observe(page,base,route(f.id),refresh,503);await failure(page);await safe(page,f);
  }finally{await page.unroute(target);}
  await observe(page,base,route(f.id),refresh);await selected(page,f.id);
  const row='[data-client-event="'+f.event+'"]';
  await page.locator(row).waitFor();
  await page.route(target,async r=>{
    const original=await r.fetch({maxRedirects:0}),json=await original.json();
    json.events.provided=false;
    await r.fulfill({response:original,json});
  });
  try{
    await observe(page,base,route(f.id),refresh);await selected(page,f.id);
    await page.locator(detail).getByText(/현재 이벤트 기록을 제공할 수 없습니다|Event records are unavailable/i).first().waitFor();
    assert.equal(await page.locator(row).count(),0);
  }finally{await page.unroute(target);}
  await observe(page,base,route(f.id),refresh);await page.locator(row).waitFor();
  await page.goto(base+link(home,f.second));await failure(page);
  assert.equal(await page.locator(byView(f.second)).count(),0);
  await safe(page,f);
  await page.click(byView(f.id));await selected(page,f.id);
  return {injected503:true,injectedUnavailable:true,restored:f.event,unassignedHashRejected:true};
}
async function viewer(page,base,f,dir){
  const context=page.context();
  const assigned=(await get(context,base,list)).views.map(v=>v.viewId);
  assert.deepEqual(assigned,[f.id]);
  const data=await observe(page,base,route(f.id),()=>page.goto(base+home));
  await selected(page,f.id);
  assert.equal(data.view.viewId,f.id);assert.equal(data.health.status,'offline');
  assert.equal(data.events.provided,true);
  assert(data.events.recent.some(row=>row.eventId===f.event));
  const digest=data.events.eventDigest;
  assert(digest.viewerSafe && digest.digestItems.length>0);
  assert.deepEqual(await page.locator('[data-testid="client-safe-event-digest"] article strong').allInnerTexts(),
    digest.digestItems.map(item=>item.summaryText));
  assert.equal(await page.locator(panel+' h2').first().innerText(),f.name);
  assert.match(await page.locator(panel).innerText(),/오프라인|offline/i);
  assert.deepEqual(await page.locator('#views .view').evaluateAll(nodes=>nodes.map(n=>n.dataset.viewId)),assigned);
  const row='[data-client-event="'+f.event+'"]',href=link(events,f.id,f.event);
  await page.locator(row).waitFor();
  assert(await page.locator(panel+' a[href="'+link('/client/live',f.id)+'"]').isVisible());
  const disclosure=await safe(page,f);
  const copies=await copy(page,f),files=[];
  const settings=await presets(page,f,dir);
  const recovery=await recover(page,base,f);
  for(const layout of layouts){
    for(const [name,selector] of [['summary',panel+' h2'],['compare','#clientDashboardCompareFilter'],['event',row+' a']])
      files.push(await capture(page,dir,name,selector,...layout));
    // 저장 이력이 있어도 현재 분석 건수는 미제공일 수 있다. 두 표시를 같은 화면에서 대조한다.
    const english=layout[1]==='en';
    assert.equal(data.analysis.activeEventCount,null);
    const labels=await page.locator('[data-active-event-count] bdi').allInnerTexts();
    assert.deepEqual(labels,english?['Active events','Not provided']:['활성 이벤트 수','미제공']);
    assert.equal(await page.locator('#clientDashboardCompareFilter option[value=events]').textContent(),english?'Has active events':'활성 이벤트 있음');
    assert.equal(await page.locator('#clientDashboardCompareSort option[value=events]').textContent(),english?'Most active events':'활성 이벤트 많은 순');
    assert(await page.locator(row).isVisible());
    files.push(await capture(page,dir,'active','[data-active-event-count]',...layout));
    await safe(page,f);
  }
  const target=page.locator(row+' a[href="'+href+'"]');
  const dataEvents=await observe(page,base,route(f.id,'events'),()=>target.click());
  await page.waitForURL(base+href);
  assert(dataEvents.events.recent.some(item=>item.eventId===f.event));
  const active=page.locator(row+'[aria-current=true]');
  await active.waitFor();
  assert(await active.evaluate(el=>document.activeElement===el));
  assert.deepEqual(await page.locator('[data-client-event]').evaluateAll(nodes=>nodes.map(n=>n.dataset.clientEvent)),
    dataEvents.events.recent.map(item=>item.eventId));
  await safe(page,f);
  for(const layout of layouts)files.push(await capture(page,dir,'detail',row,...layout));
  const back=link('/client/live',f.id);
  const live=page.locator('.client-events-head a[href^="/client/live"]');
  assert.equal(await live.getAttribute('href'),back);
  await live.press('Enter');await page.waitForURL(base+back);
  await page.locator('[data-source-view="'+f.id+'"][aria-selected="true"]').waitFor();
  await page.goto(base+href);await active.waitFor();
  await page.locator(detail+' a[href="'+link(home,f.id)+'"]').click();
  await selected(page,f.id);
  await get(context,base,route(f.second),403);
  await get(context,base,route(f.second,'events?limit=20'),403);
  return {normal:{assigned,disclosure,health:data.health.status,event:f.event,digestRows:digest.digestItems.length,copies,settings},
    error:{recovery,otherDashboard:403,otherEvents:403},boundary:{files,focusedEvent:true,liveReturn:back,returned:true}};
}

async function requestAccess(page,admin,base,f){
  const target=match(base,list);
  await page.route(target,r=>r.fulfill({json:{ok:true,views:[]}}));
  try{
    await observe(page,base,list,()=>page.click('#refresh'));
    await page.locator('#detail [role=status]').waitFor();
    assert.equal(await page.locator('#views .view,'+panel).count(),0);
    await page.locator('.client-access-link[href="'+access+'"]').click();
    await page.waitForURL(base+access);
  }finally{await page.unroute(target);}
  const username=f.requestUsername ?? 'summary_request',submit=()=>page.click('#request-form button[type=submit]');
  await page.fill('[name=username]','invalid viewer name');
  await page.fill('[name=viewId]',f.second);
  await page.fill('[name=reason]','Client summary fixture');
  const endpoint='/client/api/access-requests';
  await observe(page,base,endpoint,submit,400);
  await page.locator('#message[role=alert]').waitFor();
  await page.fill('[name=username]',username);
  const result=await observe(page,base,endpoint,submit,201);
  assert.equal(result.status,'pending');
  const id=result.accessRequest.requestId;assert(id);
  await page.locator('#message[role=status]').waitFor();
  assert((await page.innerText('#message')).includes(id));
  const records=(await get(admin,base,'/ops/api/access-requests')).accessRequests.filter(item=>item.requestId===id);
  assert.equal(records.length,1);
  assert(records[0].username===username && records[0].status==='pending' && records[0].viewId===f.second && !records[0].inviteId);
  assert(!(await get(admin,base,'/ops/api/users')).users.some(item=>item.username===username));
  assert.deepEqual((await get(page.context(),base,list)).views.map(v=>v.viewId),[f.id]);
  await get(page.context(),base,route(f.second),403);
  return {normal:{pending:1,readback:true,...(f.requestUsername && {requestId:id,requestUsername:username,viewId:f.second})},error:{invalid:400,unassigned:403},boundary:{injectedEmptyList:true,newAccount:false,unchanged:true}};
}

async function bounded(promise){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Error('held dashboard read missing')),9000);
  })]);}finally{clearTimeout(timer);}
}
async function preview(page,base,f){
  const context=page.context(),target=match(base,route(f.second));
  await page.route(target,r=>r.fulfill({status:503,json:{error:'private-error-marker'}}));
  try{
    await observe(page,base,route(f.second),()=>page.goto(base+link(home,f.id)),503);
    await selected(page,f.id);
    assert.equal(await page.locator('body').getAttribute('data-client-preview'),'true');
    assert.match(await page.locator('.brand-copy').innerText(),/관리자 클라이언트 미리보기|Client Preview as admin/i);
    const partial=page.locator(cards).filter({hasText:f.other});
    await partial.waitFor();
    assert.match(await partial.innerText(),/조회 실패|failed|unavailable/i);
    assert(!(await page.innerText(detail)).includes('private-error-marker'));
    assert(await page.locator('[data-client-event="'+f.event+'"]').isVisible());
  }finally{await page.unroute(target);}
  const first=match(base,route(f.id)),seen=Promise.withResolvers(),release=Promise.withResolvers(),done=Promise.withResolvers();
  let hold=true;
  await page.route(first,async r=>{
    if(!hold)return r.fallback();
    hold=false;
    try{
      const response=await r.fetch({maxRedirects:0});
      assert.equal(response.status(),200);
      seen.resolve();
      await release.promise;
      await r.fulfill({response});done.resolve('released');
    }catch(error){done.resolve(String(error));}
  });
  let settled;
  try{
    await page.click('#refresh');await bounded(seen.promise);
    assert.equal(await page.locator(panel).count(),0);
    const second=await observe(page,base,route(f.second),()=>page.click(byView(f.second)));
    assert.equal(second.view.viewId,f.second);
    await selected(page,f.second);
    release.resolve();settled=await bounded(done.promise);
    assert.match(settled,/^released$|request is already canceled/i);
    await page.locator(cards).filter({hasText:f.name}).waitFor();
    assert.equal(await page.locator(panel+' h2').first().innerText(),f.other);
    assert.equal(await page.locator('[data-client-event="'+f.event+'"]').count(),0);
  }finally{release.resolve();await page.unroute(first);}
  await page.click('.account-menu .account-shortcut[href="/ops/home"]');await page.waitForURL(base+'/ops/home');
  await page.goto(base+link(home,f.id));await selected(page,f.id);
  const logout=await context.request.post(base+'/logout',{headers:{Origin:base},maxRedirects:0});
  assert.equal(logout.status(),302);
  await observe(page,base,list,()=>page.click('#refresh'),401);
  await failure(page);
  assert.equal(await page.locator('#views .view').count(),0);
  return {normal:{preview:true,returned:true},error:{injectedPeer:503,logout:401},boundary:{settled,selected:f.second}};
}

export async function checkClient(browser,handle,feature,isolate,dir){
  const {runtime}=handle,base=runtime.httpBase,f=owned(runtime);
  const save=(file,value)=>fs.writeFileSync(path.join(dir,'client_dashboard-'+file+'.json'),JSON.stringify(value),{mode:0o600,flag:'wx'});
  const admin=await roleContext(browser,runtime,'admin',isolate);
  const errors=[];
  let user,current;
  async function open(owner){
    const page=await owner.context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    page.on('response',r=>{
      const route=new URL(r.url()).pathname;
      if(route.startsWith('/client/'))fs.appendFileSync(path.join(dir,'client_dashboard-http.jsonl'),
        JSON.stringify({role:owner.role,route,status:r.status()})+'\n',{mode:0o600});
    });
    return page;
  }
  try{
    user=await roleContext(browser,runtime,'viewer',isolate);
    current=await open(user);
    const viewing=await viewer(current,base,f,dir);
    save('step-0',viewing);
    const pending=await requestAccess(current,admin.context,base,f);
    save('step-1',pending);
    current=await open(admin);
    const management=await preview(current,base,f);
    assert.deepEqual([...user.blocked,...admin.blocked,...errors],[]);
    return [viewing,pending,management].map((data,i)=>({...cases[i],result:'PASS',oracleSha256:feature.files[cases[i].oracle],...data}));
  }catch(error){
    const state=await current?.locator('body').innerText({timeout:1000}).then(s=>s.slice(0,2400)).catch(()=>null);
    save('failure',{message:error.message,stack:error.stack,state,errors});
    await current?.screenshot({path:path.join(dir,'client_dashboard-failure.png'),timeout:1500}).catch(()=>{});
    throw error;
  }finally{await user?.context.close();await admin.context.close();}
}
