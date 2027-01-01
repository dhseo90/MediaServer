// 파일 용도: Ops의 기존 이벤트 조회와 검토 양식을 연결하고 선택한 미디어의 수명을 관리한다.
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {useEnglish} from './skip-link';
import {SceneThumbnail} from './ops-scene-thumbnail';
import './events.css';

type Row = {eventId:string; channelId:string; updateTime:number; timeBasis?:string; eventType?:string; scenarioName?:string;
  snapshotPath?:string; clipPath?:string; status?:string; className?:string; zoneId?:string; lineId?:string};
type Review = {event?:Row; review?:{reviewStatus?:string; classification?:string}};
type Page = {state:'loading'|'error'|'closed'} | {state:'ready';items:Row[];reviews:Review[];
  evidence:string;offset:number;more:boolean;reviewError:boolean;requested?:Pick<Row,'channelId'|'eventId'|'updateTime'>};
type Host = HTMLElement & {page?:Page};
type FileItem = {kind:'original'|'clip';segmentId:string};
type State = 'loading'|'ready'|'missing'|'error'|'denied';
type Preview = {eventMs?:number;url:string;image:boolean;channel:string;owner:AbortController};
type Label = (ko:string,en:string)=>string;
type Words = [string,string];
type Source = {sourceId:string;canonicalSourceKey?:string;displayName?:string;enabled?:boolean};
const byId = (id:string) => document.getElementById(id);
const keyOf = (row:Pick<Row,'channelId'|'eventId'|'updateTime'>) => JSON.stringify([row.eventId,row.channelId,row.updateTime]);
const valid = (row:Row) => Boolean(row.eventId && row.channelId && Number.isSafeInteger(row.updateTime));
const params = (row:Row) => new URLSearchParams({eventId:row.eventId,channelId:row.channelId,updateTime:String(row.updateTime)});
const media = '/ops/api/events/media?';
const get = (url:string,signal:AbortSignal) => fetch(url,{signal,cache:'no-store',redirect:'error',credentials:'same-origin'});
const problem = (r:Response):State => [401,403].includes(r.status)?'denied':r.status===404?'missing':'error';
const hasPhoto = (row:Row) => row.snapshotPath?.endsWith('.snapshot.jpg') === true;
const hasClip = (row:Row) => row.clipPath?.endsWith('.clip/manifest.json') === true;
const release = (video:HTMLVideoElement|null) => {
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
};
const eventNames: Record<string,Words> = {
  intrusion:['침입','Intrusion'],linecrossing:['선 통과','Line crossing'],presence:['감지','Detection'],
  entry:['진입','Entry'],exit:['이탈','Exit'],dwell:['체류','Dwell'],intrusiondwell:['침입 후 체류','Intrusion and dwell'],
  linecrossingthenintrusion:['선 통과 후 침입','Intrusion after line crossing'],reentry:['재진입','Re-entry'],
  wrongdirection:['역방향 이동','Wrong direction'],loitering:['배회','Loitering'],zoneoccupancy:['구역 점유','Zone occupancy'],
};
const subjects: Record<string,Words> = {
  person:['사람','Person'],vehicle:['차량','Vehicle'],car:['차량','Vehicle'],truck:['트럭','Truck'],
  bus:['버스','Bus'],bicycle:['자전거','Bicycle'],motorcycle:['오토바이','Motorcycle'],
};
const reviewNames: Record<string,Words> = {
  new:['검토 전','Not reviewed'],reviewing:['검토 중','Under review'],confirmed:['확인됨','Confirmed'],
  dismissed:['기각됨','Dismissed'],'needs-follow-up':['후속 조치 필요','Follow-up needed'],
  unclassified:['분류 전','Unclassified'],'true-positive':['정상 감지','Valid detection'],
  'false-positive':['오탐','False alarm'],duplicate:['중복','Duplicate'],'needs-tuning':['설정 조정 필요','Tuning needed'],
};
const translated = (names:Record<string,Words>,key:string) => Object.hasOwn(names,key) ? names[key] : undefined;
const eventName = (row:Row,label:Label) => label(...(translated(eventNames,(row.eventType || '').toLowerCase().replace(/[-_]/g,'')) || ['이벤트','Event']));
const subjectName = (row:Row,label:Label) => {
  const words=translated(subjects,(row.className || '').toLowerCase());
  return words && label(...words);
};
const reviewName = (value:string|undefined,fallback:string,label:Label) => label(...(translated(reviewNames,value || fallback) || ['상태 미확인','Unknown status']));
const evidenceName = (row:Row,label:Label) => hasPhoto(row) && hasClip(row) ? label('사진과 영상','Snapshot and video') :
  hasPhoto(row) ? label('사진','Snapshot') : hasClip(row) ? label('영상','Video') : label('저장 자료 없음','No saved media');

function time(row:Row,en:boolean,details=false) {
  if (row.timeBasis!=='utc-ms' || !Number.isSafeInteger(row.updateTime) || Math.abs(row.updateTime)>8640000000000000) {
    return en?'Unknown time':'시각 미확인';
  }
  return new Intl.DateTimeFormat(en?'en-GB':'ko-KR',{
    ...(details && {year:'numeric',month:'short',day:'numeric'}),hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',
  }).format(row.updateTime);
}

function cameraNames(sources:Source[]) {
  const names = new Map<string,{name:string;sourceId:string}>();
  const ambiguous = new Set<string>();
  for (const source of sources) {
    if (source.enabled!==true || !source.sourceId) continue;
    for (const key of new Set([source.sourceId,source.canonicalSourceKey])) {
      if (!key || ambiguous.has(key)) continue;
      if (names.has(key)) { names.delete(key); ambiguous.add(key); }
      else names.set(key,{name:source.displayName?.trim() || '',sourceId:source.sourceId});
    }
  }
  return names;
}

function Detail({row,camera,review,label,en,close}:{row:Row;camera:string;review?:Review;label:Label;en:boolean;close:()=>void}) {
  const [files,setFiles] = useState<FileItem[]>([]);
  const [channel,setChannel] = useState(row.channelId);
  const [partial,setPartial] = useState(false);
  const [state,setState] = useState<State>('loading');
  const [message,say] = useState<State|'idle'>('idle');
  const [preview,show] = useState<Preview|null>(null);
  const owner = useRef<AbortController|null>(null);
  const blob = useRef('');
  const video = useRef<HTMLVideoElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  function stop() {
    owner.current?.abort();
    owner.current=null;
    release(video.current);
    if (blob.current) URL.revokeObjectURL(blob.current);
    blob.current='';
    show(null);
    say('idle');
  }
  useLayoutEffect(()=>{
    heading.current?.focus({preventScroll:true});
    stage.current?.scrollIntoView({block:'nearest'});
    return stop;
  },[]);
  useEffect(()=>{
    const request=new AbortController();
    const {signal}=request;
    void (async()=>{
      const r=await get('/ops/api/recordings/event-files?'+params(row),signal);
      if (!r.ok) { if (!signal.aborted) setState(problem(r)); return; }
      const data=await r.json();
      if (signal.aborted) return;
      if (!Array.isArray(data.items) || data.items.some((f:FileItem)=>!['original','clip'].includes(f.kind) ||
          typeof f.segmentId!=='string' || !/^[a-zA-Z0-9_.:-]{1,128}$/.test(f.segmentId) || f.segmentId==='.' || f.segmentId.includes('..'))) throw Error();
      setChannel(data.channelId || row.channelId);
      setFiles(data.items);
      setPartial(data.incomplete===true);
      setState(data.items.length?'ready':'missing');
    })().catch(()=>{if (!signal.aborted) setState('error');});
    return ()=>request.abort();
  },[row]);
  function fail(current:AbortController,reason:State) {
    if (owner.current!==current) return;
    stop();
    say(reason);
  }
  // 이미지와 짧은 클립은 객체 URL을 사용한다. 이미 받은 바이트도 권한 확인 실패 시 즉시 해제한다.
  useEffect(()=>{
    if (!preview) return;
    const {owner:current,channel}=preview;
    let timer=0;
    async function check() {
      try {
        const signal=AbortSignal.any([current.signal,AbortSignal.timeout(4000)]);
        const r=await get(media+new URLSearchParams({kind:'access',channelId:channel}),signal);
        if (!r.ok || (await r.json()).allowed!==true) return fail(current,'denied');
        if (!current.signal.aborted) timer=window.setTimeout(check,4000);
      } catch { fail(current,'denied'); }
    }
    void check();
    return ()=>window.clearTimeout(timer);
  },[preview]);
  async function open(asset:'snapshot'|'clip'|FileItem) {
    if (typeof asset!=='string' && preview?.url==='/ops/api/recordings/media/'+asset.segmentId &&
        owner.current===preview.owner) { video.current?.focus(); return; }
    stop();
    const current=new AbortController();
    owner.current=current;
    say('loading');
    if (typeof asset!=='string') {
      show({url:'/ops/api/recordings/media/'+asset.segmentId,image:false,channel,owner:current});
      return;
    }
    try {
      const r=await get(media+params(row)+'&kind='+asset,current.signal);
      if (!r.ok) return fail(current,problem(r)==='denied'?'denied':'error');
      const bytes=await r.blob();
      if (current.signal.aborted) return;
      if (!bytes.size || bytes.type!==(asset==='snapshot'?'image/jpeg':'video/webm')) throw Error();
      blob.current=URL.createObjectURL(bytes);
      const stamp = asset === 'clip' ? r.headers.get('X-Event-Clip-Pts-Ms') : null;
      const eventMs = stamp && /^[0-9]+$/.test(stamp) && Number.isSafeInteger(Number(stamp))
        ? Number(stamp) : undefined;
      show({url:blob.current,image:asset==='snapshot',channel:row.channelId,owner:current,eventMs});
    } catch { fail(current,'error'); }
  }
  function jump() {
    const rows=Array.from(document.querySelectorAll<HTMLElement>('#eventReviewRows [data-event-review-row]'))
      .filter(node=>node.dataset.eventId===row.eventId);
    const control=rows.length===1 && rows[0].querySelector<HTMLElement>('[data-event-review-field="reviewStatus"]');
    if (!control) { say('error'); return; }
    stop();
    control.focus({preventScroll:true});
    control.scrollIntoView({block:'center',inline:'nearest'});
  }
  const denied=label('접근 권한을 확인한 뒤 다시 조회하세요.','Check access and refresh the list.');
  const loaded=()=>{if (owner.current===preview?.owner) say('ready');};
  const failed=()=>{if (preview) fail(preview.owner,'error');};
  return <article className="event-detail search-detail-card" data-event-id={row.eventId}
    data-event-channel={row.channelId} data-event-update-time={row.updateTime} onKeyDown={event=>{
      if (event.key==='Escape' && !document.fullscreenElement) close();
    }}>
    <div id="eventPreview" ref={stage}>{preview ? (preview.image
      ? <img src={preview.url} alt={label('선택한 이벤트 사진','Selected event snapshot')} onLoad={loaded} onError={failed}/>
      : <video key={preview.url} ref={video} src={preview.url} controls playsInline preload="auto" onLoadedData={loaded} onError={failed}/>)
      : <span>{state==='denied' ? denied : message==='idle' ? evidenceName(row,label) : null}</span>}
      <p id="eventMessage" role="status" data-state={message}>{{
        idle:'',missing:'',loading:label('불러오는 중','Loading…'),ready:label('열었습니다.','Ready.'),
        denied,error:label('열 수 없습니다. 파일, 형식과 접근 권한을 확인하세요.','Cannot open media. Check the file, format and access.')
      }[message]}</p>
    </div>
    <div className="search-tools search-detail-head event-detail-head">
      <div><h4 ref={heading} tabIndex={-1}>{eventName(row,label)}</h4><p>{camera} · {time(row,en,true)}</p></div>
      <button id="eventClose" className="button-secondary" type="button" onClick={close}>{label('닫기','Close')}</button>
    </div>
    <div className="search-tools">
      <button id="eventSnapshot" className="button-secondary" type="button" disabled={!hasPhoto(row)} onClick={()=>open('snapshot')}>{label('사진','Snapshot')}</button>
      <button id="eventClip" className="button-secondary" type="button" disabled={!hasClip(row)} onClick={()=>open('clip')}>{label('저장 영상','Saved clip')}</button>
      {files.map((file,i)=><button className="button-secondary" type="button" key={file.segmentId} data-recording-kind={file.kind}
        onClick={()=>open(file)}>{file.kind==='original'?label('원본 재생','Play original'):label('녹화 클립','Recorded clip')}{files.length>1?' '+(i+1):''}</button>)}
      {preview && <button className="button-secondary" type="button" onClick={stop}>{label('미디어 닫기','Close media')}</button>}
      {preview?.eventMs !== undefined && <button className="button-secondary" type="button" disabled={message !== 'ready'}
        onClick={() => {
          const player = video.current;
          if (!player || owner.current !== preview.owner || preview.eventMs === undefined) return;
          const target = preview.eventMs / 1000;
          if (target >= player.duration) return failed();
          try { player.currentTime = target; } catch { failed(); }
        }}>{label('사건 시점으로 이동','Go to event')} · {(preview.eventMs / 1000).toFixed(3)}s</button>}
    </div>
    <dl className="review-facts">
      {subjectName(row,label) && <div><dt>{label('감지 대상','Subject')}</dt><dd>{subjectName(row,label)}</dd></div>}
      {(row.zoneId || row.lineId) && <div><dt>{label('감지 위치','Detection area')}</dt><dd>{[row.zoneId,row.lineId].filter(Boolean).join(' · ')}</dd></div>}
      <div><dt>{label('연결된 녹화','Linked recordings')}</dt><dd id="eventFilesState" data-state={state} role="status">{{
        loading:label('연결 확인 중','Checking links…'),denied,
        missing:label('확인된 연결이 없습니다.','No verified links.'),
        error:label('연결을 조회하지 못했습니다.','Could not load linked recordings.'),
        ready:partial?label('일부 연결만 확인했습니다.','Only some links could be verified.'):
          label('파일 시작부터 재생합니다.','Playback starts at the beginning of the file.')
      }[state]}</dd></div>
      <div><dt>{label('검토','Review')}</dt><dd className="event-review-fact">{review?<>
        <span>{reviewName(review.review?.reviewStatus,'new',label)} · {reviewName(review.review?.classification,'unclassified',label)}</span>
        <button id="eventReviewJump" className="button-secondary" type="button" onClick={jump}>{label('검토 및 메모 편집','Edit review and notes')}</button>
      </>:<span>{label('검토 목록에 이 이벤트가 없습니다.','This event is absent from the review list.')}</span>}</dd></div>
    </dl>
    <details className="search-technical"><summary>{label('기술 정보','Technical details')}</summary>
      <dl className="search-meta-grid">
        <div><dt>{label('이벤트 ID','Event ID')}</dt><dd>{row.eventId}</dd></div>
        <div><dt>{label('채널 ID','Channel ID')}</dt><dd>{row.channelId}</dd></div>
        <div><dt>{label('기록 시각','Record time')}</dt><dd data-event-record-time>{stamp(row,label)}</dd></div>
        <div><dt>{label('미리보기 형식','Preview formats')}</dt><dd>{label('사진 JPEG · 영상 WebM','Snapshot JPEG · Video WebM')}</dd></div>
      </dl>
    </details>
  </article>;
}
function stamp(row:Row,label:Label) {
  const ms=row.updateTime;
  if (!Number.isSafeInteger(ms)) return '–';
  if (row.timeBasis==='utc-ms' && Math.abs(ms)<=8640000000000000) return new Date(ms).toISOString();
  return (row.timeBasis==='media-pts-ms'?label('영상 기준','Media clock'):label('기준 미확인','Unknown clock'))+' · '+ms+' ms';
}

function Toolbar({label,count}:{label:Label;count:number|null}) {
  const refreshHost=useRef<HTMLSpanElement>(null);
  const menu=useRef<HTMLDetailsElement>(null);
  const refreshTitle=label('새로고침','Refresh');
  const diagnosticsTitle=label('이벤트 진단','Event diagnostics');
  useLayoutEffect(()=>{
    const button=byId('opsEventsRefresh');
    if (button && refreshHost.current) {
      if (button.parentElement!==refreshHost.current) refreshHost.current.append(button);
      button.title=refreshTitle;
      button.setAttribute('aria-label',refreshTitle);
    }
    byId('eventDiagnostics')?.setAttribute('aria-label',diagnosticsTitle);
  },[refreshTitle,diagnosticsTitle]);
  const go=(id:string)=>{
    const target=byId(id);
    if (menu.current) menu.current.open=false;
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start'});
  };
  return <div className="search-titlebar event-toolbar" data-i18n-skip>
    <h2>{label('이벤트','Events')}</h2>
    {count!==null && <span role="status">{label(`${count}개`,`${count} ${count===1?'event':'events'}`)}</span>}
    <span ref={refreshHost}/>
    <details ref={menu} className="event-toolbar-more">
      <summary>{label('더보기','More')}</summary>
      <div>
        <button type="button" onClick={()=>go('eventReviewWorkspace')}>{label('검토 목록','Review list')}</button>
        <button type="button" onClick={()=>go('eventDiagnostics')}>{diagnosticsTitle}</button>
        <a href="/ops/dashboard">{label('대시보드','Dashboard')}</a>
        <a href="/ops/rules">{label('룰','Rules')}</a>
      </div>
    </details>
  </div>;
}

function Desk({host}:{host:Host}) {
  const en=useEnglish();
  const label:Label=(ko,english)=>en?english:ko;
  const [page,setPage]=useState<Page>(host.page || {state:'loading'});
  const [filter,search]=useState('');
  const [selected,select]=useState<Row|null>(null);
  const [names,setNames]=useState<ReturnType<typeof cameraNames>>(new Map());
  const trigger=useRef<HTMLButtonElement|null>(null);
  const toolbar=byId('console-toolbar-host');
  useEffect(()=>{
    if (page.state!=='ready') return;
    const request=new AbortController();
    const {signal}=request;
    void (async()=>{
      const response=await get('/ops/api/sources',signal);
      if (!response.ok) throw Error('camera names');
      const {sources}=await response.json();
      if (!signal.aborted) setNames(cameraNames(Array.isArray(sources)?sources:[]));
    })().catch(()=>{if (!signal.aborted) setNames(new Map());});
    return ()=>request.abort();
  },[page]);
  useLayoutEffect(()=>{
    const update=()=>{
      const next=host.page || {state:'error'};
      const matches=next.state==='ready' && next.requested
        ? next.items.filter(row=>valid(row) && keyOf(row)===keyOf(next.requested!)) : [];
      trigger.current=null;
      setNames(new Map());
      setPage(next);
      select(matches.length===1?matches[0]:null);
    };
    host.addEventListener('event-page',update);
    update();
    return ()=>host.removeEventListener('event-page',update);
  },[host]);
  const camera = (row:Row) => names.get(row.channelId)?.name || label('이름 없는 카메라','Unnamed camera');
  const rows=page.state==='ready'?page.items.filter(row=>[row.eventId,row.channelId,row.eventType,row.scenarioName,row.status,
    camera(row),eventName(row,label),subjectName(row,label)].join(' ').toLowerCase().includes(filter.trim().toLowerCase())):[];
  const matches=selected && page.state==='ready' && !page.reviewError
    ?page.reviews.filter(r=>r.event?.eventId===selected.eventId && r.event.channelId===selected.channelId):[];
  const actions=<Toolbar label={label} count={page.state==='ready'?rows.length:null}/>;
  return <>
    {toolbar?createPortal(actions,toolbar):actions}
    <div className={`search-review event-workspace${page.state==='ready'?' event-columns':''}`}>
      <div className="search-list-column">
        <div className="event-filters">
          <label><span>{label('현재 페이지에서 찾기','Find on this page')}</span>
            <small id="event-filter-hint">{label('카메라, 이벤트 유형 또는 시나리오','Camera, event type or scenario')}</small>
            <input id="eventFilter" type="search" value={filter} aria-describedby="event-filter-hint"
              onChange={e=>{select(null);search(e.target.value);}}/>
          </label>
          <label>{label('저장 자료','Saved evidence')}
            <select id="eventEvidenceFilter" disabled={page.state!=='ready'} value={page.state==='ready'?page.evidence:''}
              onChange={e=>{
                const source=byId('eventRecordsEvidenceSelect') as HTMLSelectElement;
                source.value=e.target.value;
                source.dispatchEvent(new Event('change',{bubbles:true}));
              }}>
              {[['','전체','All'],['any','자료 있음','With evidence'],['both','사진과 클립','Snapshot and clip'],
                ['snapshot','사진','Snapshot'],['clip','클립','Clip'],['missing','자료 없음','No evidence']]
                .map(([value,ko,english])=><option key={value} value={value}>{label(ko,english)}</option>)}
            </select>
          </label>
        </div>
        {page.state!=='ready'?<p className="event-list-status" role="status">{page.state==='error'?label('조회 실패. 권한을 확인하고 다시 시도하세요.','Could not load events. Check access and retry.'):label('조회 중','Loading…')}</p>:<>
          <ul className="search-hits event-hits" aria-label={label('이벤트 목록','Event list')}>
            {rows.map((row,i)=><li key={keyOf(row)+i}>
              <button type="button" className="search-hit-row" data-open-event={row.eventId} aria-pressed={row===selected}
                disabled={!valid(row)} onClick={e=>{trigger.current=e.currentTarget;select(row);}}>
                {valid(row) && hasPhoto(row) && names.has(row.channelId) &&
                  <SceneThumbnail match={{channelId:names.get(row.channelId)!.sourceId,eventChannel:row.channelId,
                    eventId:row.eventId,updateTime:row.updateTime}}/>}
                <span className="search-hit-copy"><strong>{eventName(row,label)}</strong><span className="search-hit-meta">{camera(row)}</span></span>
                <span className="event-row-meta"><span className="search-hit-time" data-event-time>{time(row,en)}</span>
                  <span className="search-hit-meta">{evidenceName(row,label)}</span></span>
              </button>
            </li>)}
          </ul>
          {!rows.length && <p className="event-list-status" role="status">{label('표시할 이벤트가 없습니다.','No events to display.')}</p>}
          {Boolean(page.offset || page.more) && <div className="search-pages">
            <button type="button" className="button-secondary" disabled={!page.offset} onClick={()=>byId('eventRecordsPrev')?.click()}>{label('이전','Previous')}</button>
            <span>{rows.length} / {page.items.length}</span>
            <button type="button" className="button-secondary" disabled={!page.more} onClick={()=>byId('eventRecordsNext')?.click()}>{label('다음','Next')}</button>
          </div>}
        </>}
      </div>
      {page.state==='ready' && (selected?<Detail key={keyOf(selected)} row={selected} camera={camera(selected)} review={matches.length===1?matches[0]:undefined}
        label={label} en={en} close={()=>{
          select(null);
          const focus=trigger.current || byId('eventFilter');
          focus?.focus({preventScroll:true});
          focus?.scrollIntoView({block:'nearest'});
        }}/>:<div className="event-empty-stage">{label('이벤트를 선택하세요.','Select an event.')}</div>)}
    </div>
  </>;
}

export function mountEvents() {
  const host=byId('eventDesk');
  if (!host || location.pathname!=='/ops/events') return;
  const root=createRoot(host);
  // 공통 권한 감시기가 본문 전체를 교체하기 전에 요청과 객체 URL까지 반환한다.
  window.addEventListener('events-access-ended',()=>root.unmount(),{once:true});
  root.render(<Desk host={host}/>);
}
