// 파일 용도: 운영 현황의 조회 수명과 카메라·조치·시간대별 기록·최근 사진을 표시한다.
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useEnglish} from './skip-link';
import {object} from './ops-summary-data';
import {overview,type Camera,type Issue,type Overview} from './ops-overview-data';
import {SceneThumbnail} from './ops-scene-thumbnail';
import {eventLabel} from './event-names';
import './ops-overview.css';

type Label=(ko:string,en:string)=>string;
function clock(date:Date) {
  return date.toTimeString().slice(0,8);
}

function useOverview(active:boolean,home:boolean){
  const [data,setData]=useState<Overview|'failed'|null>(null);
  const principal=useRef<string|null>(null);
  useEffect(()=>{
    if(!active)setData(null);
    const end=()=>window.dispatchEvent(new Event('vms-dashboard-access-ended'));
    let current:AbortController|undefined;
    let timer=0;
    let away=false;
    const stop=()=>{
      current?.abort();
      window.clearTimeout(timer);
      setData(null);
    };
    const deny=()=>{
      stop();
      end();
    };
    const unavailable=()=>{
      stop();
      if(!active)end();
      setData('failed');
      if(active && !away)timer=window.setTimeout(refresh,15000);
    };
    const mediaFailure=(event:Event)=>{
      if((event as CustomEvent<boolean>).detail)deny();
    };
    const refresh=async()=>{
      if(document.hidden||away)return;
      current?.abort();
      window.clearTimeout(timer);
      current=new AbortController();
      const {signal}=current;
      const read=async(path:string)=>{
        try{
          const response=await fetch(path.startsWith('/')?path:'/ops/api/'+path,{cache:'no-store',credentials:'same-origin',
            signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
          if(signal.aborted)return {};
          if(response.status===401||response.redirected||response.status===403){
            deny();
            if(response.status!==403)window.location.replace('/login');
            return {};
          }
          if(response.ok){
            const body=object(await response.json());
            if(body.ok!==false && !body.error)return body;
          }
        }catch{/* 다른 영역의 정상 응답은 계속 표시한다. */}
        return {};
      };
      const date=new Date();
      const hours=Array.from({length:25},(_,i)=>new Date(date.getFullYear(),date.getMonth(),date.getDate(),i).getTime());
      const newest='events/status?order=newest&includeArchives=1';
      // 최근 행만 따로 읽는다. 날짜 집계는 매번 채널별 24개 수치만 전송한다.
      const [who,sources={},health={},events={},recording={},bindings,daily={}]=await Promise.all([
        read('/auth/whoami'),...(active?[read('sources'),read('source-health'),
          read(newest+'&limit=12'),read('recordings/status'),
          home?read('/client/api/views'):undefined,
          home?undefined:read(newest+'&hourBoundsMs='+hours.join(','))]:[]),
      ]);
      if(signal.aborted)return;
      const {username,role,authenticated,scopes,setupRequired,passwordChangeRequired,authMode}=object(who);
      if(!Array.isArray(scopes)||scopes.some(scope=>typeof scope!=='string'))return unavailable();
      const key=JSON.stringify([authMode,username,role,[...scopes].sort()]);
      // 같은 역할로 계정이나 허용 범위가 바뀌어도 이전 진단과 사진을 재사용하지 않는다.
      const allows=(permission:string)=>role==='admin'||scopes.some(scope=>scope==='*'||scope===permission||
        (scope.endsWith(':*')&&permission.startsWith(scope.slice(0,-1))));
      if(!authenticated || setupRequired || passwordChangeRequired || (role!=='admin'&&role!=='operator') ||
          !allows('ops:read') || (principal.current!==null && principal.current!==key)){
        end();
        return;
      }
      principal.current=key;
      if(active){
        const summarize=(recent:Record<string,unknown>)=>overview(sources,health,recent,recording,new Date(),
          id=>allows('source:read:'+id),bindings,home?undefined:{events:daily,start:hours[0],end:hours[24]});
        let current=summarize(events);
        // 권한 밖 행에 가려진 경우에만 기존 조회 폭까지 확장한다. 두 응답을 이어 붙이지 않는다.
        if(!home && current.recent.length<7 && object(events.records).hasMore===true){
          const wider=await read(newest+'&limit=499');
          if(signal.aborted)return;
          current=summarize(wider);
        }
        setData(current);
      }
      timer=window.setTimeout(refresh,15000);
    };
    const hide=()=>{away=true;stop();};
    const show=()=>{away=false;void refresh();};
    const toggle=()=>document.hidden?stop():void refresh();
    const restore=(event:PageTransitionEvent)=>{if(event.persisted)show();};
    const button=active?document.getElementById(home?'opsHomeRefresh':'opsDashboardRefresh'):null;
    button?.addEventListener('click',refresh);
    document.addEventListener('visibilitychange',toggle);
    window.addEventListener('pagehide',hide);
    window.addEventListener('pageshow',restore);
    window.addEventListener('ops-camera-access-ended',mediaFailure);
    void refresh();
    return ()=>{
      hide();
      button?.removeEventListener('click',refresh);
      document.removeEventListener('visibilitychange',toggle);
      window.removeEventListener('pagehide',hide);
      window.removeEventListener('pageshow',restore);
      window.removeEventListener('ops-camera-access-ended',mediaFailure);
    };
  },[active,home]);
  return data;
}

function State({camera,t}:{camera:Camera;t:Label}){
  const text={live:t('정상','Live'),waiting:t('대기','Idle'),lost:t('끊김','Disconnected'),
    late:t('지연','Delayed'),disabled:t('사용 안 함','Disabled'),unknown:t('확인 불가','Unknown')};
  return <span className="overview-state" data-state={camera.status}>{text[camera.status]}</span>;
}
function issueText({kind,camera}:Issue,t:Label){
  const name=camera?camera+' ':'';
  switch(kind){
    case 'lost':return t(name+'연결이 끊겼습니다',name+'disconnected');
    case 'late':return t(name+'데이터 수신이 지연되고 있습니다',name+'data is delayed');
    case 'blocked':return t(name+'녹화 저장이 차단됐습니다',name+'recording storage is blocked');
    case 'storage':return t('녹화 목록의 저장 상태를 확인하세요','Check the recording catalog');
  }
}
function attention(data:Overview,t:Label){
  const n=data.issues.length;
  if(n)return t(`확인할 일이 ${n}건 있습니다`,`${n} ${n===1?'item needs':'items need'} attention`);
  return data.partial?t('일부 상태를 확인할 수 없습니다','Some checks are unavailable'):t('확인할 일이 없습니다','No issues found');
}
function Recents({data,t,en}:{data:Overview;t:Label;en:boolean}){
  return <section className="overview-feed">
    <h3>{t('최근 이벤트','Recent events')}</h3>
    {data.recent.slice(0,7).map(row=><a key={row.href} href={row.href}>
      {row.photo && <SceneThumbnail match={row.photo} refreshed={data.at}/>}
      <span className="overview-event"><strong>{eventLabel(row.event.eventType??'',en)}</strong><span>{row.camera}</span></span>
      <time dateTime={row.time!==undefined?new Date(row.time).toISOString():undefined}>{row.time!==undefined?clock(new Date(row.time)):'—'}</time>
    </a>)}
    {!data.recent.length && <p>{!data.recentEmpty?t('최근 이벤트를 확인할 수 없습니다.','Recent events unavailable.'):t('최근 이벤트가 없습니다.','No recent events.')}</p>}
  </section>;
}
function Dashboard({data,t,en}:{data:Overview;t:Label;en:boolean}){
  const max=Math.max(1,...data.hourly??[]);
  const count=(n:number)=>(data.lowerBound?'≥':'')+n;
  const limited=t('일부 기록만 확인해 오늘 합계를 표시할 수 없습니다.','Only part of the event history is available. Today’s totals are unavailable.');
  return <div className="ops-overview">
    <div className="overview-main">
      <section data-attention="" aria-live="polite">
        <h2>{attention(data,t)}</h2>
        {data.partial && !!data.issues.length && <p>{t('일부 상태를 확인할 수 없습니다.','Some checks are unavailable.')}</p>}
        {data.issues.map((issue,i)=>{
          const recording=issue.kind==='blocked'||issue.kind==='storage';
          return <div key={i} className="overview-action">
            <strong>{issueText(issue,t)}</strong>
            <a href={recording?'/ops/recordings':'/ops/sources'}>{recording?t('녹화 보기','Recordings'):t('채널 보기','Channels')}</a>
          </div>;
        })}
      </section>
      <section>
        <h3>{t('카메라','Cameras')}</h3>
        {data.cameras.length>0 && <table>
          <thead><tr><th>{t('이름','Name')}</th><th>{t('상태','Status')}</th><th>{t('영상','Video')}</th><th>{t('오늘 이벤트','Events today')}</th></tr></thead>
          <tbody>{data.cameras.map(camera=><tr data-camera="" key={camera.sourceId}>
            <td>{camera.name}</td><td><State camera={camera} t={t}/></td>
            <td>{camera.fps?camera.fps+' fps':'—'}</td><td>{data.today?count(data.today.get(camera.sourceId)??0):'—'}</td>
          </tr>)}</tbody>
        </table>}
        {data.cameraError?<p>{t('카메라를 확인할 수 없습니다.','Camera list unavailable.')}</p>:
          !data.cameras.length && <p>{t('등록된 카메라가 없습니다.','No cameras registered.')}</p>}
      </section>
      <section data-hourly="">
        <h3>{t('시간대별 이벤트','Events by hour')}</h3>
        {data.hourly?<><svg viewBox="0 0 720 110" preserveAspectRatio="none" role="img"
          aria-label={data.hourly.map((n,i)=>t(`${i}시 ${count(n)}건`,`${i}:00 · ${count(n)}`)).join(', ')}>
          {data.hourly.map((n,i)=><rect key={i} x={i*30} y={109-100*n/max} width="25" height={100*n/max}>
            <title>{t(`${i}시 ${count(n)}건`,`${i}:00 · ${count(n)}`)}</title></rect>)}
        </svg><div className="overview-hours">{['00','06','12','18','23'].map(h=><span key={h}>{h+t('시',':00')}</span>)}</div></>:
          <p>{data.eventError||data.dayError?t('오늘 이벤트를 확인할 수 없습니다.','Events for today unavailable.'):limited}</p>}
        {data.skipped>0 && <p data-skipped-lines="">{t(`손상된 기록 ${data.skipped}줄 제외`,
          `${data.skipped} corrupt line${data.skipped===1?'':'s'} excluded`)}</p>}
      </section>
    </div>
    <Recents data={data} t={t} en={en}/>
  </div>;
}

function Home({data,t,en}:{data:Overview;t:Label;en:boolean}){
  const empty=!data.cameraError && !data.cameras.length;
  return <div className="ops-home">
    {(data.issues.length>0 || data.partial) && <div data-attention="" className="home-notice">
      <a href="/ops/dashboard">{attention(data,t)} <span aria-hidden="true">→</span></a>
    </div>}
    <section className="overview-feed home-feed">
      <div className="home-heading"><h3>{t('최근 이벤트','Recent events')}</h3>
        <a href="/ops/events">{t('전체 보기','View all')}</a>
      </div>
      {empty?<div data-home-empty="">
        <h3>{t('첫 카메라를 등록하세요','Add your first camera')}</h3>
        <a href="/ops/sources">{t('채널에서 등록하기','Add a camera in Channels')} →</a>
      </div>:data.recent.length?data.recent.map((row,index)=>{
        const time=row.time!==undefined?new Date(row.time):null;
        const date=time && time.toDateString()!==data.at.toDateString()?time.toLocaleDateString(en?'en-US':'ko-KR')+' ':'';
        return <a data-home-event="" key={row.href} href={row.href}>
          {row.photo && <SceneThumbnail match={row.photo} refreshed={data.at} loading={index===0?t('사진 확인 중','Loading photo'):undefined}/>}
          <span className="overview-event"><strong>{eventLabel(row.event.eventType??'',en)}</strong><span>{row.camera}</span></span>
          <time dateTime={time?.toISOString()}>{time?date+clock(time):'—'}</time>
        </a>;
      }):<p>{!data.recentEmpty||data.cameraError?t('최근 이벤트를 확인할 수 없습니다.','Recent events unavailable.'):t('최근 이벤트가 없습니다.','No recent events.')}</p>}
    </section>
    <section className="home-cameras">
      <div className="home-heading"><h3>{t('등록 카메라','Registered cameras')} <span id="homeChannelCount">{data.registered??'—'}</span></h3>
        <a href="/ops/dashboard">{t('상태 보기','View status')}</a>
      </div>
      {data.cameras.map(camera=>{
        const contents=<><strong>{camera.name}</strong><State camera={camera} t={t}/></>;
        return camera.live?<a key={camera.sourceId} href={camera.live} data-home-camera="">{contents}<span aria-hidden="true">›</span></a>:
          <div key={camera.sourceId} data-home-camera="">{contents}<small>{data.viewError?t('라이브 확인 불가','Live status unavailable'):t('라이브 없음','No live view')}</small></div>;
      })}
      {data.registered && !data.cameras.length?<p>{t('카메라를 보려면 조회 권한이 필요합니다.','Camera access required.')}</p>:
        data.cameraError?<p>{t('일부 카메라를 확인할 수 없습니다.','Camera list unavailable.')}</p>:
        empty && <p>{t('등록된 카메라가 없습니다.','No cameras registered.')}</p>}
    </section>
  </div>;
}

export function OverviewPage({home,diagnostics,onToggle,children}:{home:boolean;diagnostics:boolean;onToggle:()=>void;children:ReactNode}){
  const en=useEnglish();
  const t:Label=(ko,english)=>en?english:ko;
  const data=useOverview(!diagnostics,home);
  const host=document.getElementById('console-toolbar-host');
  const actions=<div className="overview-bar" data-i18n-skip>
    <h2>{home?t('홈','Home'):t('대시보드','Dashboard')}</h2>
    {!diagnostics && data && typeof data==='object' && <time dateTime={data.at.toISOString()}>{clock(data.at).slice(0,5)}{t(' 기준','')}</time>}
    <button type="button" id={home?"opsHomeRefresh":"opsDashboardRefresh"} aria-label={t('새로고침','Refresh')} title={t('새로고침','Refresh')}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 4v6h-6M21 10a9 9 0 1 0 0 5"/>
      </svg>
    </button>
    {home?<details className="event-toolbar-more home-more">
      <summary>{t('더보기','More')}</summary>
      <div>
        <a href="/ops/live">{t('라이브 열기','Open live')}</a>
        <a href="/ops/dashboard#configuration">{t('운영 구성','Configuration')}</a>
        <a data-testid="ops-home-vlm-entry" href="/ops/vlm">{t('VLM 준비','VLM setup')}</a>
      </div>
    </details>:<button type="button" id="opsOpenDiagnostics" aria-expanded={diagnostics} onClick={onToggle}>
      {diagnostics?t('돌아가기','Back'):t('진단','Diagnostics')}
    </button>}
  </div>;
  return <>
    {host?createPortal(actions,host):actions}
    {diagnostics?children:data && typeof data==='object'?home?<Home data={data} t={t} en={en}/>:<Dashboard data={data} t={t} en={en}/>:
      <p data-attention="" className="overview-message" role="status">{data==='failed'?t('접근 상태를 확인할 수 없습니다. 잠시 후 다시 확인합니다.','Unable to verify access. Retrying shortly.'):t('불러오는 중입니다.','Loading…')}</p>}
  </>;
}
