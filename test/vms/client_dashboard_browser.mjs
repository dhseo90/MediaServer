// 파일 용도: 허용 뷰 응답, 저장 이벤트, 접근 요청과 관리자 미리보기를 실제 브라우저에서 대조한다.
import {openLiveStatusPanel} from '../../scripts/internal/v460_client_live_digest_oracle.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';
import {fixtureViewerScopes} from '../../scripts/internal/feature_observations.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {exactRuntimeOracleFor} from '../../scripts/internal/v390_ui_exact_oracle_catalog.mjs';
import {measureExactDomText,containsForbiddenResponseMaterial} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {roleContext} from './live_browser.mjs';
import {consoleAppearance} from './ui_observation.mjs';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';

const read=file=>JSON.parse(fs.readFileSync(file));
const cases=read(new URL('client_dashboard_cases.json',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
const list='/client/api/views',home='/client/dashboard',events='/client/events',access='/client/request-access';
const detail='#detail',panel='[data-testid="client-dashboard-shell"]',cards='.client-compare-card';
const eventButton='button[data-client-event]',rowButton='#views .camera-row button.view';
const eventRows='#views '+eventButton;
const presetKey='mediaServerClientDashboardPresetConfig.v1';
const route=(id,leaf='dashboard')=>list+'/'+encodeURIComponent(id)+'/'+leaf;
const link=(page,view,event)=>page+'#'+new URLSearchParams({view,...(event && {event})});
const match=(base,pathname)=>url=>url.origin===base && url.pathname===pathname;
const byView=(page,name)=>page.locator(rowButton).and(page.getByRole('button',{name,exact:true,includeHidden:true}));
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
  return {...(runtime.durationIteration && {requestUsername:"summary_"+hash(runtime.runId).slice(0,12)}),time:event.updateTime,id:first.viewId,name:first.displayName,second:other.viewId,other:other.displayName,event:event.eventId,
    files:sources.filter(s=>s.file).map(s=>s.file),privateIds:[source.sourceId,source.canonicalSourceKey]};
}
async function get(context,base,url,status=200){
  const response=await context.request.get(base+url,{maxRedirects:0});
  assert.equal(response.status(),status,url);
  return response.json();
}
async function observe(page,base,path,action,status=200,raw=false){
  const [response]=await Promise.all([page.waitForResponse(r=>match(base,path)(new URL(r.url())) && r.status()===status),action()]);
  return raw?response:response.json();
}
async function selected(page,name){
  await byView(page,name).and(page.locator('[aria-pressed="true"]')).waitFor({state:'attached'});
  await page.locator(panel).waitFor();
}

async function openCompare(page){
  const filter=page.locator('#clientDashboardCompareFilter');
  if(!await filter.isVisible())await page.click('#compare-open');
  await filter.waitFor();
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
    verifyViewerWords(text,f);
    assert.match(text,kind==='status'?/상태 요약|Status summary/i:/이벤트 요약|Event summary/i);
    result[kind]=hash(text);
  }
  return result;
}
async function capture(page,dir,name,selector,width,lang,theme){
  await page.setViewportSize({width,height:1000});
  await consoleAppearance(page,lang,theme);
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
  await page.reload();await selected(page,f.name);
  await page.click(open);
  assert.equal(await page.inputValue(input('label')),prior.label);
  await page.fill(input('label'),'North hall');
  await page.fill(input('terms'),'north, lobby');
  await page.click('#clientDashboardPresetApply');
  assert.match(await page.locator('#clientDashboardPresetStatus').innerText(),/저장됨|Saved/);
  const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  assert.deepEqual(stored.placePresets,[{...prior,label:'North hall',terms:['north','lobby']}]);
  const image=await capture(page,dir,'preset',input('label'),320,'en','dark');
  await page.reload();await selected(page,f.name);await page.click(open);
  assert.equal(await page.inputValue(input('label')),'North hall');
  await page.click('#clientDashboardPresetReset');
  assert.match(await page.locator('#clientDashboardPresetStatus').innerText(),/초기화됨|Reset/);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null);
  await openCompare(page);
  await page.selectOption('#clientDashboardCompareFilter','live');
  assert.equal(await page.locator(cards).count(),0);
  await page.selectOption('#clientDashboardCompareFilter','all');
  await page.selectOption('#clientDashboardCompareSort','events');
  await page.reload();await selected(page,f.name);await openCompare(page);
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
  await observe(page,base,route(f.id),refresh);await selected(page,f.name);
  const row=eventButton;
  await page.locator(row).waitFor();
  await page.route(target,async r=>{
    const original=await r.fetch({maxRedirects:0}),json=await original.json();
    json.events.provided=false;
    await r.fulfill({response:original,json});
  });
  try{
    await observe(page,base,route(f.id),refresh);await selected(page,f.name);
    await page.locator(detail).getByText(/현재 이벤트 기록을 제공할 수 없습니다|Event records are unavailable/i).first().waitFor();
    assert.equal(await page.locator(row).count(),0);
  }finally{await page.unroute(target);}
  await observe(page,base,route(f.id),refresh);await page.locator(row).waitFor();
  await page.goto(base+link(home,f.second));await failure(page);
  assert.equal(await byView(page,f.other).count(),0);
  await safe(page,f);
  await observe(page,base,route(f.id),()=>byView(page,f.name).click());await selected(page,f.name);
  return {injected503:true,injectedUnavailable:true,restored:f.event,unassignedHashRejected:true};
}
// 격리된 단일 사건과 offline 파일 소스를 기준으로 세 화면을 각각 대조한다.
// API는 관측 대상이다. 기대 텍스트와 상태는 seed에서 결정한다.
// 노출 검사는 현행 Exact Oracle의 selector와 literal/structured 구분을 사용한다.
// 폼 값이나 서버 응답 원문을 공개 관측에 옮기지 않는다.
const restrictionIds=['CLIENT-012','CLIENT-013','CLIENT-014','CLIENT-015','CLIENT-016','CLIENT-017',
  'SAFE-015','SAFE-019','SAFE-031'];
const contracts=restrictionIds.map(exactRuntimeOracleFor);
const forbiddenSelectors=[...new Set(contracts.flatMap(c=>c.dom.flatMap(d=>d.cardinality?.value===0?[d.selector]:[])))];
const restrictedKeys=[...new Set(contracts.flatMap(c=>c.forbiddenFields))];
export async function observeViewerScope(page,payload,f){
  const sample=await page.evaluate(selectors=>{
    const formControls=Array.from(document.querySelectorAll('input,select,textarea'),el=>({
      id:el.id,name:el.name,dataTestid:el.dataset.testid,ariaLabel:el.getAttribute('aria-label'),value:el.value
    }));
    const labels=Array.from(document.querySelectorAll('[title],[aria-label]'),el=>
      [el.title,el.getAttribute('aria-label')].join(' '));
    return {text:[document.body.innerText,...labels].join('\n'),formControls,
      menu:Array.from(document.querySelectorAll('nav.image-nav-tabs a[href]'),a=>a.getAttribute('href')),
      preview:document.body.getAttribute('data-client-preview'),
      counts:selectors.map(s=>[s,document.querySelectorAll(s).length])};
  },forbiddenSelectors);
  const values=sample.formControls.map(c=>c.value);
  safeText([sample.text,...values].join('\n'),f);
  const strings=[];
  function collect(node){
    if(typeof node==='string')strings.push(node);
    else if(node && typeof node==='object')Object.values(node).forEach(collect);
  }
  collect(payload);
  safeText(strings.join('\n'),f);
  const material=measureExactDomText(sample,[],[],restrictedKeys);
  return {menu:sample.menu,preview:sample.preview,counts:sample.counts,
    fields:restrictedKeys.map((k,i)=>[k,material.sensitive[i],containsForbiddenResponseMaterial(payload,k,'application/json')]),
    textSha256:hash(sample.text),responseSha256:hash(JSON.stringify(payload))};
}
export function verifyViewerScope(scope){
  assert(scope?.preview==='false' && /^[0-9a-f]{64}$/.test(scope.textSha256) &&
    /^[0-9a-f]{64}$/.test(scope.responseSha256),'missing viewer scope observations');
  assert.deepEqual(scope.menu,['/client/live','/client/dashboard'],'unexpected client navigation');
  assert.deepEqual(scope.counts,forbiddenSelectors.map(s=>[s,0]),'viewer editor, diagnostic or navigation exposed');
  assert.deepEqual(scope.fields,restrictedKeys.map(k=>[k,false,false]),'viewer form or response exposed');
}

const surfaces={
  incidentDigest:'client-safe-incident-digest',followUpDigest:'client-safe-followup-digest',
  eventDigest:'client-safe-event-digest',resolutionDigest:'client-safe-resolution-digest',
  sourceStatusDigest:'client-safe-source-status-digest',maintenanceDigest:'client-safe-maintenance-digest',
  clientImpactForecast:'client-impact-forecast',clientOperationsNotice:'client-operations-notice',
  clientActionNoticePreview:'client-action-notice-preview'
};
const hidden='sourceUrlIncluded rawEvidenceIncluded debugMaterialIncluded providerMaterialIncluded ruleEditorIncluded actionControlsIncluded eventPostPayloadChanged eventSchemaChanged mediaPathChanged';
const audit='sourceUrlIncluded rawLocatorIncluded rawJsonIncluded debugMaterialIncluded credentialMaterialIncluded operatorMaterialIncluded eventRecordWritePerformed eventPostPayloadChanged eventSchemaChanged webrtcDataChannelSchemaChanged sseMetadataSchemaChanged wsMetadataSchemaChanged rtspOrWebrtcMediaPathChanged ruleProfilePayloadChanged';
const neutral=audit+' sourceRegistryWritePerformed publishedViewWritePerformed searchMetricsChanged';
const forecast=neutral+' commandPlanDetailsIncluded actionControlsIncluded';
const provenance=hidden+' featureProvenanceIncluded internalEvidenceIncluded';
const summary='Dashboard observation';
const severity='attention';
function offlineView(time){
  const signal={sourceStatus:'offline',connectionStatus:'disconnected',videoFrameStatus:'unavailable',
    metadataStatus:'unavailable',summaryText:'source offline / disconnected',severity,timelineHint:'source unavailable',
    lastFrameAgeMs:null,metadataAgeMs:null};
  const forecastItem={sourceImpact:'source may affect live view',viewImpact:'published view available',
    commandPlanImpact:'command plan impact is summarized without command plan details',
    liveImpact:'client live may show degraded signal',dashboardImpact:'dashboard shows degraded or recovering summary',
    eventDigestImpact:'event digest remains viewer-safe',
    summaryText:'viewer-safe forecast: client surfaces may show unavailable status.',severity,timelineHint:'unavailable'};
  const notice={noticeStatus:'degraded',viewerSafeTitle:'Degraded notice',
    viewerSafeBody:'Some live views may be degraded while operators review service status.',timelineHint:'degraded'};
  const event={eventType:'presence',status:'recorded',severity,time};
  return {
    incidentDigest:['incident-digest','incident','sourceLocatorIncluded rawEvidenceIncluded debugMaterialIncluded providerMaterialIncluded eventPostPayloadChanged',
      {...event,summaryText:summary+' / recorded'}],
    followUpDigest:['follow-up-digest','follow-up',hidden,{followUpStatus:'recorded',severity,time}],
    eventDigest:['event-digest','event',provenance+' encodedClipPathIncluded',
      {...event,summaryText:summary+' / presence / recorded',timelineHint:'active event'}],
    resolutionDigest:['resolution-digest','resolution',provenance+' operatorNotesIncluded resolutionStateWritePerformed',
      {resolutionStatus:'review-needed',resolutionLabel:'review needed',summaryText:summary+' / review needed',
        timelineHint:'updated resolution',severity,time}],
    sourceStatusDigest:['source-status-digest','source-status',neutral+' ruleEditorIncluded actionControlsIncluded',signal],
    maintenanceDigest:['v340-maintenance-digest','maintenance',neutral+' opsAuditLinkageIncluded dryRunResultIncluded approvalChecklistIncluded recoveryActionIncluded',
      {maintenanceState:'unavailable',summaryText:'service unavailable summary',severity,timelineHint:'unavailable'}],
    clientImpactForecast:['v350-impact-forecast','impact-forecast',forecast,forecastItem],
    clientOperationsNotice:['v350-operations-notice','operations-notice',forecast+' incidentDetailsIncluded',
      {operationsStatus:'degraded',timelineHint:'degraded'}],
    clientActionNoticePreview:['v380-action-notice-preview','action-notice-preview',
      audit+' operatorOnlyBlockerDetailIncluded approvalDecisionDetailIncluded readinessBlockerDetailIncluded actionControlsIncluded actionExecutionPerformed clientNoticeSent noticeDraftPersisted noticeQueueWritePerformed',notice]
  };
}

function normalized(value){
  return value.replace(/\s+/gu,' ').trim();
}

const presentationWords={
  ko:{condition:'대기',event:'감지',status:'기록됨',notices:[
    '이벤트 검토가 필요합니다.','이벤트가 기록되었습니다.']},
  en:{condition:'Standby',event:'Detection',status:'Recorded',notices:[
    'An event needs review.','An event was recorded.']},
};
const internalWords=/viewer[- ]safe|client[- ]safe|Dashboard observation|\bpresence\b|\breview-needed\b|\bactive event(?!s\b)\b|updated resolution|source offline \/ disconnected|video unavailable|metadata unavailable|source unavailable|service unavailable summary|source may affect live view|published view available|command plan|event digest|degraded notice|operators review service status|클라이언트 범위|\bclient scope\b|\bVA 룰\b|\bVA rule\b|photoPath|clipPath/i;

export function verifyViewerWords(text,f){
  assert(!internalWords.test(text),'internal viewer wording exposed');
  for(const value of [f.id,f.second,f.event,...(f.privateIds??[])].filter(Boolean)){
    const literal=String(value).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    assert(!new RegExp('(?<![\\p{L}\\p{N}_])'+literal+'(?![\\p{L}\\p{N}_])','u').test(text),
      'internal viewer identifier exposed');
  }
}

export function verifyViewerPresentation(dom,{time,language,zone,name,dashboard}){
  const words=presentationWords[language];
  assert(words,'wrong viewer language');
  assert.equal(dom.noticeCount,1,'wrong viewer notice area count');
  assert.equal(dom.noticeVisible,true,'viewer notices hidden');
  assert.equal(dom.listCount,1,'wrong viewer notice list count');
  assert.equal(dom.noticeTitle,language==='en'?'Notices':'안내','wrong viewer notice title');
  assert.equal(dom.controls,0,'viewer notice controls exposed');
  assert.deepEqual(dom.notices,words.notices,'wrong or repeated viewer notices');
  if(dashboard)assert.equal(dom.condition,words.condition,'wrong camera condition');
  assert.equal(dom.eventCount,1,'wrong viewer event row count');
  assert.equal(dom.eventAttribute,'','internal event number exposed');
  assert.equal(dom.iso,new Date(time).toISOString(),'wrong viewer event instant');
  assert.equal(dom.time,viewerClock(time,language==='en'?'en-US':'ko-KR',zone,dom.time),'wrong displayed event time');
  for(const value of [words.event,words.status,name])assert(dom.eventText.includes(value),'wrong viewer event wording');
}

async function recordViewerPresentation(page,f){
  const rows=new URL(page.url()).pathname===home?detail+' '+eventButton:eventRows;
  await page.locator(rows).first().waitFor();
  const observation=await page.evaluate(({detail,rows})=>{
    const getText=node=>node?.textContent?.replace(/\s+/gu,' ').trim()??null;
    const visible=el=>el?.getClientRects().length>0 && getComputedStyle(el).visibility==='visible' &&
      !el.closest('[aria-hidden="true"],[hidden]') && getComputedStyle(el).opacity!=='0';
    const panels=document.querySelectorAll(detail+' .client-digests'),notice=panels[0];
    const items=Array.from(notice?.querySelectorAll('li')??[]);
    const events=document.querySelectorAll(rows),event=events[0],time=event.querySelector('time');
    const hosts=Array.from(document.querySelectorAll('#views,#detail'));
    const {timeZone:zone}=Intl.DateTimeFormat().resolvedOptions();
    return {language:document.documentElement.lang.split('-')[0],zone,
      dom:{noticeCount:panels.length,noticeVisible:visible(notice)&&items.every(visible),notices:items.map(getText),
        noticeTitle:getText(notice?.querySelector('h3')),listCount:notice?.querySelectorAll('ul').length??0,
        controls:notice?.querySelectorAll('button,input,select,textarea,a,[role=button]').length??0,
        condition:getText(document.querySelector(detail+' .viewer-condition')),eventCount:events.length,
        eventAttribute:event.getAttribute('data-client-event'),iso:time?.getAttribute('datetime'),
        time:getText(time),eventText:getText(event)},
      text:hosts.map(node=>node.textContent).join('\n'),
      attributes:hosts.flatMap(host=>[host,...host.querySelectorAll('*')].flatMap(el=>
        Array.from(el.attributes,attr=>attr.value))).join('\n')};
  },{detail,rows});
  safeText(observation.text,f);
  safeText(observation.attributes,f);
  verifyViewerWords(observation.text,f);
  verifyViewerWords(observation.attributes,f);
  return {dom:observation.dom,zone:observation.zone,language:observation.language};
}

// 브라우저와 Node의 ICU가 한국어 오전·오후 표기를 다르게 제공할 수 있다.
// 날짜, 시분초, 시간대와 해당 위치의 오전/오후 의미는 모두 같은 경우만 허용한다.
export function viewerClock(time,locale,zone,observed){
  const options={timeZone:zone};
  const clock=new Intl.DateTimeFormat(locale,options);
  const value=normalized(new Date(time).toLocaleString(locale,options));
  if(!/^ko(?:-|$)/i.test(locale))return value;
  const labels={오전:'AM',오후:'PM',AM:'오전',PM:'오후'};
  const parts=new Intl.DateTimeFormat(locale,{...options,year:'numeric',month:'numeric',day:'numeric',
    hour:'numeric',minute:'numeric',second:'numeric'}).formatToParts(time);
  const period=parts.find(p=>p.type==='dayPeriod')?.value;
  if(!Object.hasOwn(labels,period)||normalized(parts.map(p=>p.value).join(''))!==value)return value;
  const alternate=normalized(parts.map(p=>p.type==='dayPeriod'?labels[period]:p.value).join(''));
  return observed===alternate?alternate:value;
}

// React 라이브의 상태 패널은 서버의 원문과 독립된 한영 문구를 판독한다.
function livePanelWords(time,language,zone,observedTime){
  const en=language==='en';
  assert(en || language==='ko');
  const local=new Date(time).toLocaleTimeString(language,{timeZone:zone});
  const other=en?local:local.replace(/^오전(?= |$)/,'AM').replace(/^오후(?= |$)/,'PM');
  const at=observedTime===other?other:local;
  const shared=[en?'Detection':'감지',en?'Recorded':'기록됨'];
  const attention=en?'Attention':'주의';
  const unavailable=en?'Unavailable':'미제공';
  const standby=en?'Standby':'대기';
  const review=en?'Review needed':'검토 필요';
  return {
    incidentDigest:[summary+' / recorded',...shared,attention,at],
    eventDigest:[summary+' / presence / recorded',...shared,en?'Active event':'진행 중인 이벤트',at,attention],
    followUpDigest:[shared[1],attention,at],
    resolutionDigest:[summary+' / '+review,review,en?'Resolution updated':'처리 상태 갱신',at,attention],
    sourceStatusDigest:en?['Analysis stream standby · disconnected',standby,'Disconnected','Video standby',
      'Metadata unavailable','Analysis standby',attention]:
      ['분석 스트림 대기 · 미연결',standby,'미연결','영상 대기','메타데이터 미제공','분석 탭 대기',attention],
    maintenanceDigest:[en?'No active maintenance alerts':'등록된 점검 이슈 없음 (대기)',unavailable,attention],
    clientImpactForecast:en?['Summary status may show standby until an analysis tap connects.','Analysis on standby','View enabled',
      'Planned work is summarized','Live stream on standby','Dashboard in standby/recovery','Event summary available',unavailable,attention]:
      ['분석 탭 연결 전까지 요약 상태가 대기로 표시될 수 있습니다.','분석 대기 상태','시청 허용됨','예정된 작업 영향 요약',
        '라이브 연결 대기 가능','대시보드 대기·복구 표시','이벤트 요약 제공 중',unavailable,attention],
    clientOperationsNotice:[standby],
    clientActionNoticePreview:en?['Standby notice','Analysis stream is on standby or under operational review.',standby]:
      ['분석 대기 안내','분석 탭 연결 전이거나 운영 상태 확인 중입니다.',standby],
  };
}

export function verifyViewerDigests(samples,seed){
  const {time,event,view,name}=seed;
  assert(Number.isSafeInteger(time) && time>1e12 && view==='9001' && event.startsWith('client-summary-'),'wrong event seed');
  assert.deepEqual(samples.map(s=>s.route),[home,events,'/client/live'],'missing viewer screen');
  for(const sample of samples){
    const {api,dom,route:path,zone,language}=sample;
    const live=path==='/client/live',leaf=path===home?'dashboard':live?'events?limit=6':'events?limit=20';
    assert(sample.role==='viewer' && sample.view===view && sample.event===event && sample.status===200 &&
      sample.method==='GET' && sample.endpoint===route(view,leaf) && Array.isArray(sample.writes) && sample.writes.length===0,'wrong viewer request or write');
    assert.deepEqual(api.recent,[{eventId:event,eventType:'presence',status:'recorded',className:'person',trackId:1,
      startTime:time,updateTime:time,endTime:time,zoneId:'',lineId:'',scenarioName:summary,scenarioPhase:''}],'wrong scoped event');
    verifyViewerScope(sample.scope);
    const expected=offlineView(time);
    const liveWords=live?livePanelWords(time,language,zone,dom.followUpDigest?.rows?.[0]?.at(-1)):null;
    assert.deepEqual(Object.keys(api).sort(),['recent',...Object.keys(expected)].sort(),'wrong scoped client fields');
    if(live)assert.deepEqual(Object.keys(dom).sort(),Object.keys(expected).sort(),'missing client panel');
    else verifyViewerPresentation(dom,{time,language,zone,name,dashboard:path===home});
    for(const [key,[schema,id,denied,fields]] of Object.entries(expected)){
      const isNotice=key.includes('Notice'),preview=key==='clientActionNoticePreview';
      const item={...fields,[isNotice?'noticeId':'digestId']:'client-'+id+'-1'};
      const model={schema:'media-server.client.'+schema+'.v1',provided:true,viewerSafe:true,
        ...(key!=='incidentDigest' && {publishedViewScoped:true}),
        ...(preview && {viewerSafeActionNoticePreview:true,previewOnly:true,statusTimelineOnly:true,
          noticeStatusCatalog:['maintenance','degraded','recovering','available']}),
        ...Object.fromEntries(denied.split(' ').map(k=>[k,false])),
        itemCount:1,[isNotice?'noticeItems':'digestItems']:[item]};
      assert.deepEqual(api[key],model,'wrong scoped client model: '+key);
      if(live)assert.deepEqual(dom[key],{id:surfaces[key],visible:true,controls:0,rows:[liveWords[key]]},'wrong viewer display: '+key);
    }
  }
}

// 3개 화면의 브라우저 응답과 표시를 이동 전에 보존한다. 다른 네트워크 응답은 섞지 않는다.
export async function recordViewerPanel(page,response,f,writes){
  const url=new URL(response.url()),payload=await response.json(),path=new URL(page.url()).pathname;
  assert.equal(url.origin,new URL(page.url()).origin);
  const live=path==='/client/live';
  const readLive=async()=>{
    await openLiveStatusPanel(page);
    const panel=page.locator('#liveSelectedDetail');
    await panel.locator('[data-testid="client-safe-event-digest"] .live-summary-item strong').first().waitFor();
    return panel.evaluate((host,markers)=>{
      const visible=el=>el.getClientRects().length>0 && getComputedStyle(el).visibility==='visible' &&
        !el.closest('[aria-hidden="true"],[hidden]') && getComputedStyle(el).opacity!=='0';
      const dom={};
      for(const [name,id] of Object.entries(markers)){
        const nodes=host.querySelectorAll('[data-testid="'+id+'"]');
        if(nodes.length!==1)continue;
        const node=nodes[0];
        const leaves=Array.from(node.querySelectorAll('.live-summary-item'),item=>Array.from(item.querySelectorAll('strong,span,small')));
        dom[name]={id:node.dataset.testid,visible:visible(node)&&leaves.every(row=>row.every(visible)),
          controls:node.querySelectorAll('button,input,select,textarea,a,[role=button]').length,
          rows:leaves.map(row=>row.map(el=>el.textContent.replace(/\s+/gu,' ').trim()))};
      }
      const {locale,timeZone}=Intl.DateTimeFormat().resolvedOptions();
      return {dom,locale,zone:timeZone,language:document.documentElement.lang.split('-')[0]};
    },surfaces);
  };
  const evidence=live?await readLive():await recordViewerPresentation(page,f);
  const who=await get(page.context(),url.origin,'/auth/whoami');
  assert(who.authenticated);
  assert(payload.events.provided===true && payload.view.showEvents===true);
  const api=Object.fromEntries(['recent',...Object.keys(surfaces)].map(k=>[k,payload.events[k]]));
  for(const record of Object.values(api)){
    assert(!/(?:rtsp|https?|wss?):\/\/|passwordHash|tokenHash|sessionId/i.test(JSON.stringify(record)));
  }
  const locator=live?'#liveDockEvents .live-dock-event a[href*="event='+f.event+'"]':path===home?detail+' '+eventButton:eventRows;
  await page.locator(locator).first().waitFor();
  const scope=await observeViewerScope(page,payload,f);
  return {scope,role:who.role,view:payload.view.viewId,event:f.event,route:path,api,...evidence,
    status:response.status(),method:response.request().method(),endpoint:url.pathname+url.search,writes:[...writes]};
}

// 다른 한 뷰에만 범위를 가진 별도 로그인으로 첫 계정의 사건이 넘어오지 않는지 확인한다.
async function isolatedViewer(browser,runtime,admin,isolate,f){
  const base=runtime.httpBase,name='dashboard-peer',users='/ops/api/users';
  const password=generateTestPassword(name);
  const fields={username:name,role:'viewer',displayName:'Dashboard peer',viewId:f.second,
    scopes:fixtureViewerScopes(f.second),enabled:true,mustChangePassword:false};
  const getUser=async()=>(await get(admin,base,users)).users.find(u=>u.username===name);
  assert.equal(await getUser(),undefined);
  let role,result;
  const created=await admin.request.post(base+users,{data:{...fields,password},headers:{Origin:base},maxRedirects:0});
  assert.equal(created.status(),201);
  try{
    role=await roleContext(browser,runtime,'viewer',isolate,password,name);
    const {context}=role;
    const assigned=(await get(context,base,list)).views.map(v=>v.viewId);
    assert.deepEqual(assigned,[f.second]);
    const denied=[];
    for(const path of [route(f.id),route(f.id,'events?limit=20')]){
      const response=await context.request.get(base+path,{maxRedirects:0});
      const body=await response.text();
      assert.equal(response.status(),403);
      assert(!body.includes(f.event) && !body.includes(summary));
      denied.push([path,response.status(),hash(body)]);
    }
    const page=await context.newPage();
    const next=await observe(page,base,route(f.second),()=>page.goto(base+link(home,f.second)));
    await selected(page,f.other);
    assert.equal(next.view.viewId,f.second);
    assert(!JSON.stringify(next).includes(f.event) && !JSON.stringify(next).includes(summary));
    const text=await page.locator('body').innerText();
    safeText(text,{...f,other:f.name});
    assert(!text.includes(summary) && !text.includes(f.event));
    assert.deepEqual(role.blocked,[]);
    result={role:role.role,assigned,denied,view:next.view.viewId,events:next.events.recent.map(r=>r.eventId),
      cards:await page.locator(eventButton).evaluateAll(nodes=>nodes.map(n=>n.dataset.clientEvent)),pageSha256:hash(text)};
  }finally{
    try{await role?.context.close();}
    finally{
      const disabled=await admin.request.post(base+users+'/'+name+'/disable',{headers:{Origin:base},maxRedirects:0});
      assert.equal(disabled.status(),200);
      assert.equal((await getUser()).enabled,false);
    }
  }
  return {...result,disabled:true};
}

// 페이지 요청과 격리 계정의 API 호출은 발생 지점이 다르다. 자동 갱신 GET은
// 허용하되 실패·복원·접근 요청·미리보기·로그아웃의 순서와 응답은 각각 한정한다.
export function verifyDashboardRequests(samples,raw){
  const rows=raw.toString().trim().split('\n').map(line=>JSON.parse(line))
    .filter(r=>!r.route.startsWith('/client/assets/'));
  const form='/client/api/access-requests',first=route('9001'),second=route('9002');
  const point=r=>[r.role,r.route,r.status];
  const viewer=(url,status=200)=>['viewer',url,status],admin=(url,status=200)=>['admin',url,status];
  const critical=rows.filter(r=>r.status!==200 || r.route===form);
  assert.deepEqual(critical.map(point),[viewer(first,503),viewer(form,400),viewer(form,201),
    admin(second,503),admin(list,401)],'wrong dashboard error or access response');
  let at=-1;
  function next(point){
    const [role,url,status]=point;
    at=rows.findIndex((r,i)=>i>at && r.role===role && r.route===url && r.status===status);
    assert(at>=0,'missing viewer request order');
  }
  for(const [index,item] of samples.entries()){
    next(viewer(item.route));
    next(viewer(item.endpoint.split('?')[0]));
    if(index===0){
      next(viewer(first,503));
      // 복원, 제공 불가 주입, 원래 사건 복원
      for(let i=0;i<3;i++)next(viewer(first));
    }
  }
  for(const step of [viewer(events),viewer(route('9001','events')),viewer(home),viewer(first),viewer(access),
    viewer(form,400),viewer(form,201),admin(home),admin(second,503),admin(second),admin(home),admin(first),admin(list,401)])
    next(step);
  assert(at===rows.length-1 && rows.every((r,i)=>r.role===(i<=rows.indexOf(critical[2])?'viewer':'admin') &&
    !(r.role==='viewer' && r.route.startsWith(list+'/') && !r.route.startsWith(list+'/9001/'))),
    'unexpected client access or response after logout');
}

export function verifyDashboardEvidence(rows,invocation,http){
  const key=({id,role,route,control})=>[id,role,route,control];
  assert.deepEqual(rows.map(key),cases.map(key),'wrong client action or principal');
  assert(rows.every(r=>r.result==='PASS'),'failed client action');
  verifyDashboardRequests(rows[0].normal.samples,http);
  const [one,pending,preview]=rows,n=one.normal,b=one.boundary,e=one.error;
  const event='client-summary-'+invocation,view='9001',other='9002',peer=e.isolated;
  assert(one.role==='viewer' && one.route===home && one.id===cases[0].id &&
    n.assigned.length===1 && n.assigned[0]===view && n.event===event && n.health==='offline' &&
    n.digestRows===1 && n.disclosure?.exposed===false && /^[a-f0-9]{64}$/.test(n.disclosure.sha256),'wrong viewer or view');
  verifyViewerDigests(n.samples,{time:n.seedTime,event,view,name:n.camera});
  assert(e.otherDashboard===403 && e.otherEvents===403 && e.recovery?.injected503===true && e.recovery.injectedUnavailable===true &&
    e.recovery.restored===event && e.recovery.unassignedHashRejected===true && b.focusedEvent===true &&
    b.liveReturn===link('/client/live',view) && b.returned===true,'missing dashboard refusal or return');
  assert(peer?.role==='viewer' && peer.assigned.length===1 && peer.assigned[0]===other && peer.view===other &&
    peer.events.length===0 && peer.cards.length===0 && peer.disabled===true && /^[a-f0-9]{64}$/.test(peer.pageSha256),
    'wrong isolated viewer or retained account');
  assert.deepEqual(peer.denied.map(([url,status,sha])=>[url,status,/^[a-f0-9]{64}$/.test(sha)]),
    [[route(view),403,true],[route(view,'events?limit=20'),403,true]],'wrong isolated refusal');
  assert(pending.id===cases[1].id && pending.normal.pending===1 && pending.normal.readback===true &&
    pending.error.invalid===400 && pending.error.unassigned===403 && pending.boundary.injectedEmptyList===true &&
    pending.boundary.unchanged===true && pending.boundary.newAccount===false &&
    /^released$|request is already canceled/i.test(preview.boundary.settled) && preview.id===cases[2].id &&
    preview.role==='admin' && preview.boundary.selected===other && preview.normal.preview===true && preview.normal.returned===true &&
    preview.error.injectedPeer===503 && preview.error.logout===401,'wrong dashboard preview or pending access');
}

async function viewer(page,base,f,dir){
  const writes=[],samples=[];
  const collect=!f.requestUsername;
  const monitor=r=>{
    const path=new URL(r.url()).pathname;
    if(!['GET','HEAD','OPTIONS'].includes(r.method()))
      writes.push([r.method(),path]);
  };
  if(collect)page.on('request',monitor);
  const context=page.context();
  const assigned=(await get(context,base,list)).views.map(v=>v.viewId);
  assert.deepEqual(assigned,[f.id]);
  await observe(page,base,list,()=>page.goto(base+home));
  const first=byView(page,f.name);
  await first.waitFor();
  assert.equal(await first.getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator(panel).count(),0);
  assert.deepEqual(await page.locator(rowButton).allInnerTexts(),[f.name]);
  assert(await page.locator('#views .camera-row button[data-open-live]').isVisible());
  const captureNative=async name=>{
    if(process.env.W9_OUTPUT&&collect)await (await import('./workspace_frames.mjs')).frames(page,'native-'+name);
  };
  await captureNative('list');
  const initial=await observe(page,base,route(f.id),()=>first.click(),200,true);
  await page.waitForURL(base+link(home,f.id));
  const data=await initial.json();
  await selected(page,f.name);
  assert.equal(data.view.viewId,f.id);assert.equal(data.health.status,'offline');
  assert.equal(data.events.provided,true);
  assert(data.events.recent.some(row=>row.eventId===f.event));
  const digest=data.events.eventDigest;
  assert(digest.viewerSafe && digest.digestItems.length>0);
  assert.equal(await page.locator(panel+' h2').first().innerText(),f.name);
  const row=detail+' '+eventButton,href=link(events,f.id,f.event);
  await page.locator(row).waitFor();
  assert(await page.locator(panel+' button[data-open-live]').isVisible());
  const disclosure=await safe(page,f);
  if(collect)samples.push(await recordViewerPanel(page,initial,f,writes));
  await captureNative('notices');
  const copies=await copy(page,f),files=[];
  const settings=await presets(page,f,dir);
  const recovery=await recover(page,base,f);
  await openCompare(page);
  for(const layout of layouts){
    for(const [name,selector] of [['summary',panel+' h2'],['compare','#clientDashboardCompareFilter'],['event',row]])
      files.push(await capture(page,dir,name,selector,...layout));
    // 저장 이력이 있어도 현재 분석 건수는 미제공일 수 있다. 두 표시를 같은 화면에서 대조한다.
    const english=layout[1]==='en';
    assert.equal(data.analysis.activeEventCount,null);
    assert.equal(await page.locator('[data-active-event-count]').count(),0);
    assert.match(await page.locator(cards).innerText(),english?/\bStandby\b/:/대기/);
    assert.equal(await page.locator('#clientDashboardCompareFilter option[value=events]').textContent(),english?'Has active events':'활성 이벤트 있음');
    assert.equal(await page.locator('#clientDashboardCompareSort option[value=events]').textContent(),english?'Most active events':'활성 이벤트 많은 순');
    assert(await page.locator(row).isVisible());
    files.push(await capture(page,dir,'active',cards,...layout));
    await safe(page,f);
    const presentation=await recordViewerPresentation(page,f);
    verifyViewerPresentation(presentation.dom,{...presentation,name:f.name,time:f.time,dashboard:true});
  }
  const target=page.locator(row);
  const detailResponse=await observe(page,base,route(f.id,'events'),()=>target.click(),200,true);
  const dataEvents=await detailResponse.json();
  await page.waitForURL(base+href);
  assert(dataEvents.events.recent.some(item=>item.eventId===f.event));
  const active=page.locator(eventRows+'[aria-current=true]');
  await active.waitFor();
  assert(await active.evaluate(el=>document.activeElement===el));
  assert.deepEqual(await page.locator(eventRows).evaluateAll(nodes=>nodes.map(n=>[
    n.getAttribute('data-client-event'),n.querySelector('time')?.getAttribute('datetime')
  ])),dataEvents.events.recent.map(item=>['',new Date(item.updateTime).toISOString()]));
  await safe(page,f);
  await captureNative('event-detail');
  if(process.env.W9_OUTPUT&&collect){
    const listing=await context.newPage();
    try{
      await listing.goto(base+events);
      await listing.locator(eventRows).first().waitFor();
      await (await import('./workspace_frames.mjs')).frames(listing,'native-events');
    }finally{await listing.close();}
  }
  if(collect)samples.push(await recordViewerPanel(page,detailResponse,f,writes));
  for(const layout of layouts){
    files.push(await capture(page,dir,'detail',eventRows,...layout));
    const presentation=await recordViewerPresentation(page,f);
    verifyViewerPresentation(presentation.dom,{...presentation,name:f.name,time:f.time,dashboard:false});
  }
  const back=link('/client/live',f.id);
  const live=page.locator('#views .client-events-head button[data-open-live]');
  const dock=collect?await observe(page,base,route(f.id,'events'),()=>live.press('Enter'),200,true):await live.press('Enter');
  await page.waitForURL(base+back);
  await page.locator('[data-source-view="'+f.id+'"][aria-selected="true"]').waitFor();
  if(collect){
    samples.push(await recordViewerPanel(page,dock,f,writes));
  }
  await page.goto(base+href);await active.waitFor();
  await page.locator(detail+' button[data-open-dashboard]').click();
  await page.waitForURL(base+link(home,f.id));
  await selected(page,f.name);
  await get(context,base,route(f.second),403);
  await get(context,base,route(f.second,'events?limit=20'),403);
  if(collect){
    page.off('request',monitor);
    assert.deepEqual(writes,[],'viewer write before dashboard return');
    verifyViewerDigests(samples,{view:f.id,time:f.time,event:f.event,name:f.name});
  }
  return {normal:{assigned,disclosure,...(collect && {samples,seedTime:f.time,camera:f.name}),health:data.health.status,event:f.event,digestRows:digest.digestItems.length,copies,settings},
    error:{recovery,otherDashboard:403,otherEvents:403},boundary:{files,focusedEvent:true,liveReturn:back,returned:true}};
}

async function requestAccess(page,admin,base,f){
  const target=match(base,list);
  await page.route(target,r=>r.fulfill({json:{ok:true,views:[]}}));
  try{
    await observe(page,base,list,()=>page.click('#refresh'));
    const empty=page.locator('#detail [role=alert]');
    await empty.waitFor();
    assert.match(await empty.innerText(),/볼 수 있는 카메라가 없습니다|No cameras available/);
    assert.equal(await page.locator('#views .view,'+panel).count(),0);
    await page.locator('#views a[href="'+access+'"]').click();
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
    await selected(page,f.name);
    assert.equal(await page.locator('#vms-main-content a.client-access-link').getAttribute('href'),'/client/request-access');
    await openCompare(page);
    assert.equal(await page.locator('body').getAttribute('data-client-preview'),'true');
    assert.equal(await page.locator('#vms-main-content a[href^="/ops/"]').count(),0);
    assert.match(await page.locator('.brand-copy').innerText(),/관리자 클라이언트 미리보기|Client Preview as admin/i);
    const partial=page.locator(cards).filter({hasText:f.other});
    await partial.waitFor();
    assert.match(await partial.innerText(),/조회 실패|failed|unavailable/i);
    assert(!(await page.innerText(detail)).includes('private-error-marker'));
    assert(await page.locator(detail+' '+eventButton).isVisible());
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
    const second=await observe(page,base,route(f.second),()=>byView(page,f.other).click());
    assert.equal(second.view.viewId,f.second);
    await selected(page,f.other);
    release.resolve();settled=await bounded(done.promise);
    assert.match(settled,/^released$|request is already canceled/i);
    await openCompare(page);
    await page.locator(cards).filter({hasText:f.name}).waitFor();
    assert.equal(await page.locator(panel+' h2').first().innerText(),f.other);
    assert.equal(await page.locator(eventButton).count(),0);
  }finally{release.resolve();await page.unroute(first);}
  await page.click('.account-menu .account-shortcut[href="/ops/home"]');await page.waitForURL(base+'/ops/home');
  await page.goto(base+link(home,f.id));await selected(page,f.name);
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
    if(!runtime.durationIteration)viewing.error.isolated=await isolatedViewer(browser,runtime,admin.context,isolate,f);
    save('step-0',viewing);
    const pending=await requestAccess(current,admin.context,base,f);
    save('step-1',pending);
    current=await open(admin);
    const management=await preview(current,base,f);
    assert.deepEqual([...user.blocked,...admin.blocked,...errors],[]);
    const rows=[viewing,pending,management].map((data,i)=>({...cases[i],result:'PASS',oracleSha256:feature.files[cases[i].oracle],...data}));
    if(!runtime.durationIteration)verifyDashboardEvidence(rows,runtime.runId,
      fs.readFileSync(path.join(dir,'client_dashboard-http.jsonl')));
    return rows;
  }catch(error){
    const state=await current?.locator('body').innerText({timeout:1000}).then(s=>s.slice(0,2400)).catch(()=>null);
    save('failure',{message:error.message,stack:error.stack,state,errors});
    await current?.screenshot({path:path.join(dir,'client_dashboard-failure.png'),timeout:1500}).catch(()=>{});
    throw error;
  }finally{await user?.context.close();await admin.context.close();}
}
