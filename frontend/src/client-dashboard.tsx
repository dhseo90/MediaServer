// 파일 용도: 시청 가능한 카메라와 공개 이벤트를 조회하고 목록·비교·상세 사이를 이동한다.
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { Presets, type PresetConfig } from './client-presets';
import { eligibleViews, projectSummary, viewerText, type Page, type Summary, type View } from './client-dashboard-data';
import { eventLabel } from './event-names';
import './client-dashboard.css';

type Item = {view: View; ok?: boolean; payload?: Summary};
type Entry = Summary['events']['recent'][number];
type Settings = {
  priority: (item: Item) => number;
  loadPresets: (display: typeof viewerText) => void;
  presets: () => PresetConfig;
  save: (config: PresetConfig | null) => void;
};
type Translate = (ko:string,en:string)=>string;
type Result = {items:Item[]; hasEvents?:boolean; status:'loading'|'ready'|'denied'|'failed'|'missing'};
const initial:Result={items:[],status:'loading'};
class SignedOut extends Error {}

async function read(path: string, signal: AbortSignal) {
  const response = await fetch(path, {signal, cache: 'no-store'});
  if ([401,403].includes(response.status) || response.redirected) throw new SignedOut();
  if (!response.ok) throw new Error('Unavailable');
  return response.json();
}

function useCameras(page:Page, wanted:string, revision:number){
  const [state,set]=useState<Result>(initial);
  useLayoutEffect(()=>{
    let controller:AbortController;
    let allowed:View[]=[];
    const clear=()=>{controller?.abort();set(initial);};
    const deny=()=>{controller.abort();set({items:[],status:'denied'});};
    async function load(){
      clear();
      controller=new AbortController();
      const {signal}=controller;
      try{
        const response=await read('/client/api/views',signal);
        if(signal.aborted)return;
        const views=eligibleViews(response,page);
        allowed=views;
        const hasEvents=eligibleViews(response,'events').length>0;
        const items:Item[]=views.map(view=>({view}));
        const selected=items.find(item=>item.view.viewId===wanted);
        if(items.length&&wanted&&!selected){set({items,hasEvents,status:'missing'});return;}
        const publish=()=>set({items:[...items],hasEvents,status:'ready'});
        publish();
        // 선택한 카메라부터 읽고 느린 응답이 전체 목록이나 새 선택을 덮지 않게 한다.
        const queue=selected?[selected,...items.filter(i=>i!==selected)]:[...items];
        const resource=page==='events'?'events?limit=20':'dashboard';
        async function next(){
          while(!signal.aborted&&queue.length){
            const item=queue.shift()!,view=item.view;
            let updated:Item;
            try{
              const raw=await read('/client/api/views/'+encodeURIComponent(view.viewId)+'/'+resource,signal);
              updated={view,ok:true,payload:projectSummary(raw,view,page)};
            }catch(error){
              if(signal.aborted)return;
              if(error instanceof SignedOut)return deny();
              updated={view,ok:false};
            }
            if(signal.aborted)return;
            items[items.indexOf(item)]=updated;
            publish();
          }
        }
        await Promise.all(Array.from({length:Math.min(queue.length,6)},next));
      }catch(error){
        if(!signal.aborted)set({items:[],status:error instanceof SignedOut?'denied':'failed'});
      }
    }
    const leave=()=>flushSync(clear);
    const restore=(e:PageTransitionEvent)=>{if(e.persisted)void load();};
    const check=async()=>{
      const {signal}=controller;
      if(signal.aborted||document.hidden)return;
      try{
        const list=await read('/client/api/views',signal);
        if(signal.aborted)return;
        const views=eligibleViews(list,page);
        if(allowed.some(view=>!views.some(v=>v.viewId===view.viewId&&
          (!view.showEvents||v.showEvents)&&(!view.showMetadataSummary||v.showMetadataSummary))))deny();
      }catch(error){if(!signal.aborted&&error instanceof SignedOut)deny();}
    };
    void load();
    const timer=setInterval(check,5000);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    document.addEventListener('visibilitychange',check);
    return ()=>{
      clearInterval(timer);controller.abort();
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
      document.removeEventListener('visibilitychange',check);
    };
  },[page,wanted,revision]);
  return state;
}

const disconnected=(data?:Summary)=>data?.health?.disconnected===true;

function condition(item:Item,t:Translate){
  const data=item.payload,h=data?.health;
  const status=h?.status??data?.events.digests.sourceStatusDigest?.[0]?.sourceStatus;
  if(item.ok===false)return {text:t('조회 실패','Lookup failed'),tone:'warn'};
  if(!data)return {text:t('조회 중','Loading'),tone:''};
  if(disconnected(data))return {text:t('연결 끊김','Disconnected'),tone:'bad'};
  if(h?.reason==='no-subscriber'||h?.reason==='no-egress-session'||status==='standby')
    return {text:t('대기','Standby'),tone:''};
  // 분석 탭이 없는 응답만으로 연결 장애를 판정하지 않는다.
  switch(status){
    case 'stale':return {text:t('지연','Delayed'),tone:'warn'};
    case 'error':case 'failed':return {text:t('오류','Error'),tone:'bad'};
    case 'offline':return {text:t('대기','Standby'),tone:''};
    case 'connecting':return {text:t('연결 중','Connecting'),tone:''};
    case 'live':return {text:t('활성','Active'),tone:'live'};
    default:return {text:t('확인 필요','Check status'),tone:'warn'};
  }
}

// 공개 상태값만 해석한다. 서버의 설명이나 진단 원문을 그대로 붙이지 않는다.
function notices(data:Summary,t:Translate){
  const {events:{digests:d},health}=data;
  const status=health?.status??d.sourceStatusDigest?.[0]?.sourceStatus;
  const standby=status==='offline'||status==='standby'||health?.reason==='no-subscriber'||health?.reason==='no-egress-session';
  const result=new Set<string>();
  if(disconnected(data))result.add(t('카메라 연결이 끊겼습니다.','The camera is disconnected.'));
  for(const item of [...d.clientOperationsNotice??[],...d.clientActionNoticePreview??[],...d.maintenanceDigest??[],...d.clientImpactForecast??[]]){
    const state=item.noticeStatus??item.operationsStatus??item.maintenanceState??item.timelineHint;
    // 서버의 정비 요약은 정상 영상에도 항상 있고, 미구독 시의 제약 안내도 자동 생성된다.
    if(disconnected(data)||standby||state==='maintenance')continue;
    else if(state==='recovering')result.add(t('영상을 복구하고 있습니다.','Video is being restored.'));
    else if(state==='degraded'||state==='unavailable'||item.severity==='attention')
      result.add(t('일부 영상을 보지 못할 수 있습니다.','Some video may be unavailable.'));
    else if(state==='available')result.add(t('영상을 볼 수 있습니다.','Video is available.'));
    else if(state==='standby')result.add(t('영상 연결을 기다리고 있습니다.','Waiting for video.'));
  }
  for(const item of [...d.resolutionDigest??[],...d.eventDigest??[],...d.incidentDigest??[],...d.followUpDigest??[]]){
    const state=item.resolutionStatus??item.followUpStatus??item.status;
    if(state==='review-needed')result.add(t('이벤트 검토가 필요합니다.','An event needs review.'));
    else if(state==='recorded')result.add(t('이벤트가 기록되었습니다.','An event was recorded.'));
    else if(state==='resolved')result.add(t('이벤트 처리가 끝났습니다.','An event was resolved.'));
    else if(state==='active')result.add(t('진행 중인 이벤트가 있습니다.','An event is in progress.'));
  }
  return [...result];
}
function when(event:Entry){
  const ms=event.updateTime??event.startTime;
  return typeof ms==='number'&&ms>0&&Number.isFinite(new Date(ms).getTime())?new Date(ms):null;
}
const link=(path:string,view:View,event?:Entry)=>'/client/'+path+'#'+new URLSearchParams({
  view:view.viewId,...(event?.eventId?{event:String(event.eventId)}:{})
});
const storeKey='mediaServerClientDashboardCompare';

function Workspace({settings,page}:{settings:Settings;page:Page}){
  const en=useEnglish(),t:Translate=(ko,english)=>en?english:ko;
  const dashboard=page==='dashboard';
  const [hash,setHash]=useState(location.hash);
  const [revision,refresh]=useState(0);
  const [compare,showCompare]=useState(false);
  const [filter,filterBy]=useState(localStorage.getItem(storeKey+'Filter')||'all');
  const [sort,sortBy]=useState(localStorage.getItem(storeKey+'Sort')||'priority');
  const [dirty,setDirty]=useState(false);
  const discard=()=>!dirty||confirm(t('저장하지 않은 변경을 버릴까요?','Discard unsaved changes?'));
  useEffect(()=>{
    const warn=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=true;}};
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[dirty]);
  const [,settingsChanged]=useState(0);
  const [copyMessage,copied]=useState('');
  const params=new URLSearchParams(hash.slice(1)),wanted=params.get('view')||'',target=params.get('event');
  const {items,status,hasEvents}=useCameras(page,wanted,revision);
  const picked=items.find(i=>i.view.viewId===wanted);
  const data=picked?.payload;
  const event=target?data?.events.recent.find(e=>e.eventId===target):undefined;
  const selected=dashboard?picked:target?picked:undefined;
  const name=(v:View)=>v.displayName&&v.displayName!==v.viewId?v.displayName:t('카메라','Camera');
  const title=(e:Entry)=>eventLabel(String(e.eventType),en);
  const date=(e:Entry)=>when(e)?.toLocaleString(en?'en-US':'ko-KR')??t('시각 미상','Time unknown');
  const recorded=(e:Entry)=>e.status==='active'?t('진행 중','Active'):e.status==='recorded'?t('기록됨','Recorded'):t('이벤트','Event');
  const state=(i:Item)=>condition(i,t);
  const attention=(i:Item)=>['bad','warn'].includes(state(i).tone)||!!i.payload?.events.warning;
  const count=(i:Item)=>Number(i.payload?.analysis.activeEventCount??0);
  const urgent=(a:Item,b:Item)=>Number(disconnected(b.payload))-Number(disconnected(a.payload));
  const cameraRows=[...items].sort((a,b)=>urgent(a,b)||Number(attention(b))-Number(attention(a)));
  const candidates=[...items].sort(urgent);
  const comparisons=(picked?[picked,...candidates.filter(i=>i!==picked)]:candidates).slice(0,6)
    .filter(i=>filter==='warnings'?attention(i):filter==='events'?count(i)>0:filter==='live'?state(i).tone==='live':true)
    .sort((a,b)=>sort==='name'?name(a.view).localeCompare(name(b.view)):sort==='events'?count(b)-count(a):urgent(a,b)||settings.priority(b)-settings.priority(a));
  const entries=(dashboard?(picked?[picked]:[]):wanted&&picked?[picked]:items)
    .flatMap(item=>(item.payload?.events.recent??[]).map(entry=>({item,entry})));
  if(!dashboard&&!wanted)entries.sort((a,b)=>(when(b.entry)?.getTime()??0)-(when(a.entry)?.getTime()??0));
  useLayoutEffect(()=>{
    const sync=()=>{
      if(!discard()){window.history.replaceState(null,'',location.pathname+location.search+hash);return;}
      setDirty(false);setHash(location.hash);copied('');
    };
    window.addEventListener('hashchange',sync);
    return ()=>window.removeEventListener('hashchange',sync);
  },[hash,dirty,en]);
  useEffect(()=>{
    if(selected&&data&&innerWidth<=950)document.querySelector('#detail')?.scrollIntoView({block:'start'});
    if(event)document.querySelector<HTMLElement>('[data-client-event][aria-current=true]')?.focus({preventScroll:true});
  },[event,data]);
  const go=(v?:View,e?:Entry)=>{location.hash=v?new URLSearchParams({view:v.viewId,...(e?{event:String(e.eventId)}:{})}).toString():'';};
  const badge=(i:Item)=><span className="viewer-condition" data-tone={state(i).tone}>{state(i).text}</span>;
  const live=(v:View)=><button data-open-live="" onClick={()=>location.assign(link('live',v))}>{t('라이브 열기','Open live')}</button>;
  const missing=t('현재 이벤트 기록을 제공할 수 없습니다.','Event records are unavailable.');
  const unavailable=t('조회하지 못했습니다. 다시 시도하세요.','Lookup failed. Try again.');
  const message=status==='denied'?t('볼 권한이 없습니다.','Access denied.'):status==='failed'||picked?.ok===false?unavailable:
    status==='missing'?t('이 카메라를 볼 수 없습니다.','Camera unavailable.'):status==='ready'&&!items.length?t('볼 수 있는 카메라가 없습니다.','No cameras available.'):
    target&&data&&!event?t('이 이벤트를 찾을 수 없습니다.','Event not found.'):'';
  const noEvents=t('최근 이벤트가 없습니다.','No events yet.');
  const history=(i:Item)=>!i.view.showEvents?t('이벤트 권한 없음','Event access unavailable'):!i.payload?.events.provided?missing:noEvents;
  const noticesList=data?notices(data,t):[];
  const scope=picked?[picked]:items;
  const incomplete=scope.some(i=>i.ok===false);
  const list=<div className="viewer-history">
    {entries.map(({item,entry},index)=><button className="event-row" key={index} data-client-event="" aria-current={entry===event}
      onClick={()=>dashboard?location.assign(link('events',item.view,entry)):go(item.view,entry)}>
      <time dateTime={when(entry)?.toISOString()}>{date(entry)}</time><strong>{title(entry)}</strong>
      <span>{name(item.view)}</span><span>{recorded(entry)}</span>
    </button>)}
    {incomplete&&!message&&<p role="alert">{unavailable}</p>}
    {!incomplete&&!entries.length&&!message&&status==='ready'&&<p>{scope.some(i=>i.ok===undefined)?t('조회 중','Loading'):picked?history(picked):items.some(i=>!i.payload?.events.provided)?missing:noEvents}</p>}
  </div>;
  async function copy(kind:'status'|'events'){
    if(!picked||!data)return;
    const text=kind==='status'?[t('상태 요약','Status summary'),name(picked.view),state(picked).text,...noticesList]:
      [t('이벤트 요약','Event summary'),name(picked.view),...data.events.recent.map(e=>date(e)+' '+title(e)+' '+recorded(e))];
    try{await navigator.clipboard.writeText(text.join('\n'));copied(t('복사했습니다.','Copied.'));}
    catch{copied(t('복사하지 못했습니다.','Could not copy.'));}
  }
  const bar=document.getElementById('console-toolbar-host')!;
  return <div className="viewer-page" data-i18n-skip="" data-selected={!!selected&&!!data}>
    {createPortal(<div data-i18n-skip="" className="viewer-top"><h2>{dashboard?t('대시보드','Dashboard'):t('이벤트','Events')}</h2>
      {dashboard&&<span>{items.length}</span>}
      {dashboard&&hasEvents&&<a href="/client/events">{t('이벤트','Events')}</a>}
      {!dashboard&&<a href="/client/dashboard">{t('대시보드','Dashboard')}</a>}
      <button id="refresh" onClick={()=>{if(discard()){setDirty(false);copied('');refresh(v=>v+1);}}}>{t('새로고침','Refresh')}</button>
    </div>,bar)}
    <div className="viewer-content">
      <div id="views">
        {status==='loading'&&<p role="status">{t('조회 중','Loading')}</p>}
        {dashboard&&status==='ready'&&!items.length&&<div className="viewer-tools">
          <a className="client-access-link" href="/client/request-access">{t('접근 요청','Request access')}</a>
        </div>}
        {dashboard&&items.length>0&&<>
          <div className="viewer-tools">
            <button id="compare-open" aria-expanded={compare} onClick={()=>showCompare(!compare)}>{t('카메라 비교','Compare cameras')}</button>
            <details data-testid="client-dashboard-preset-config"><summary>{t('저장된 보기','Saved views')}</summary>
              <div id="clientDashboardPresetConfigInput"><Presets onDirty={setDirty} initial={settings.presets()} save={value=>{settings.save(value);setDirty(false);settingsChanged(x=>x+1);}}/></div>
            </details>
            <a className="client-access-link" href="/client/request-access">{t('접근 요청','Request access')}</a>
          </div>
          {compare&&<div className="viewer-compare">
            <div className="viewer-actions">
              <select id="clientDashboardCompareFilter" aria-label={t('필터','Filter')} value={filter} onChange={e=>{filterBy(e.target.value);localStorage.setItem(storeKey+'Filter',e.target.value);}}>
                <option value="all">{t('전체','All')}</option><option value="warnings">{t('확인 필요','Needs attention')}</option>
                <option value="events">{t('활성 이벤트 있음','Has active events')}</option><option value="live">{t('라이브','Live')}</option></select>
              <select id="clientDashboardCompareSort" aria-label={t('정렬','Sort')} value={sort} onChange={e=>{sortBy(e.target.value);localStorage.setItem(storeKey+'Sort',e.target.value);}}>
                <option value="priority">{t('경고 우선','Alerts first')}</option><option value="events">{t('활성 이벤트 많은 순','Most active events')}</option><option value="name">{t('이름순','Name')}</option></select>
            </div>
            {comparisons.map(i=><div key={i.view.viewId} className="client-compare-card">
              <button onClick={()=>go(i.view)}>{name(i.view)}</button>{badge(i)}
              {typeof i.payload?.analysis.activeEventCount==='number'&&<span data-active-event-count="">{t('활성 이벤트','Active events')} {count(i)}</span>}
            </div>)}
          </div>}
          {cameraRows.map(i=>{
            const last=i.payload?.events.recent[0];
            return <div className="camera-row" key={i.view.viewId}>
              <button className="view" aria-pressed={i===picked} onClick={()=>go(i.view)}>{name(i.view)}</button>
              {badge(i)}<span>{last?title(last)+' · '+date(last):i.payload?history(i):''}</span>{live(i.view)}
            </div>;
          })}
        </>}
        {!dashboard&&<>
          <div className="viewer-tools client-events-head">
            <select aria-label={t('카메라','Camera')} value={picked?items.indexOf(picked)+1:0} onChange={e=>go(items[Number(e.target.value)-1]?.view)}>
              <option value="0">{t('모든 카메라','All cameras')}</option>
              {items.map(({view},i)=><option key={view.viewId} value={i+1}>{name(view)}</option>)}
            </select>{picked&&!target&&badge(picked)}{picked&&live(picked.view)}
          </div>
          {list}
        </>}
      </div>
      <div id="detail">
        {message&&<p role="alert">{message}</p>}
        {selected&&data&&!message&&<section className={dashboard?'viewer-detail':'viewer-detail client-viewer-events'}
          data-testid={dashboard?'client-dashboard-shell':undefined} data-event-detail={event?'':undefined}>
          <div className="viewer-actions"><h2>{name(selected.view)}</h2>
            <button onClick={()=>go()}>{t('닫기','Close')}</button></div>
          <p>{t('영상 상태','Video status')}　{badge(selected)}</p>
          {event&&<div className="event-focus"><strong>{title(event)}</strong> · {recorded(event)}<br/><time dateTime={when(event)?.toISOString()}>{date(event)}</time></div>}
          <div className="viewer-actions">
            {dashboard?live(selected.view):<button data-open-dashboard="" onClick={()=>location.assign(link('dashboard',selected.view))}>{t('대시보드','Dashboard')}</button>}
            {dashboard&&selected.view.showEvents&&<button onClick={()=>location.assign(link('events',selected.view))}>{t('최근 이벤트','Recent events')}</button>}
            <button data-client-copy="status" onClick={()=>copy('status')}>{t('상태 복사','Copy status')}</button>
            {selected.view.showEvents&&<button data-client-copy="events" onClick={()=>copy('events')}>{t('이벤트 복사','Copy events')}</button>}
          </div>
          {copyMessage&&<span role="status">{copyMessage}</span>}
          {noticesList.length>0&&<div className="client-digests"><h3>{t('안내','Notices')}</h3><ul>{noticesList.map(line=><li key={line}>{line}</li>)}</ul></div>}
          {dashboard&&selected.view.showEvents&&(entries.length?<><h3>{t('최근 이벤트','Recent events')}</h3>{list}</>:list)}
          {dashboard&&!selected.view.showEvents&&!noticesList.length&&<p>{t('새 안내가 없습니다.','No new notices.')}</p>}
        </section>}
      </div>
    </div>
  </div>;
}

export function mountClientDashboard(){
  const page=document.body.dataset.clientActive;
  const root=document.getElementById('vms-main-content');
  const settings=(window as Window & {clientSummary?:Settings}).clientSummary;
  if((page!=='dashboard'&&page!=='events')||!root||!settings)return;
  settings.loadPresets(viewerText);
  root.classList.add('viewer-workspace');
  createRoot(root).render(<Workspace {...{settings,page}}/>);
}
