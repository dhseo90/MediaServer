// 파일 용도: Ops의 기존 이벤트 조회와 검토 양식을 연결하고 선택한 미디어의 수명을 관리한다.
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {useEnglish} from './skip-link';
import './events.css';

type Row = {eventId:string; channelId:string; updateTime:number; timeBasis?:string; eventType?:string; scenarioName?:string;
  snapshotPath?:string; clipPath?:string; status?:string};
type Review = {event?:Row; review?:{reviewStatus?:string; classification?:string}};
type Page = {state:'loading'|'error'|'closed'} | {state:'ready';items:Row[];reviews:Review[];
  evidence:string;offset:number;more:boolean;reviewError:boolean;requested?:Pick<Row,'channelId'|'eventId'|'updateTime'>};
type Host = HTMLElement & {page?:Page};
type FileItem = {kind:'original'|'clip';segmentId:string};
type State = 'loading'|'ready'|'missing'|'error'|'denied';
type Preview = {eventMs?:number;url:string;image:boolean;channel:string;owner:AbortController};
type Label = (ko:string,en:string)=>string;
const byId = (id:string) => document.getElementById(id);
const keyOf = (row:Pick<Row,'channelId'|'eventId'|'updateTime'>) => JSON.stringify([row.eventId,row.channelId,row.updateTime]);
const valid = (row:Row) => Boolean(row.eventId && row.channelId && Number.isSafeInteger(row.updateTime));
const params = (row:Row) => new URLSearchParams({eventId:row.eventId,channelId:row.channelId,updateTime:String(row.updateTime)});
const media = '/ops/api/events/media?';
const get = (url:string,signal:AbortSignal) => fetch(url,{signal,cache:'no-store',redirect:'error',credentials:'same-origin'});
const problem = (r:Response):State => [401,403].includes(r.status)?'denied':r.status===404?'missing':'error';
const release = (video:HTMLVideoElement|null) => {
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
};

function Detail({row,review,label,close}:{row:Row;review?:Review;label:Label;close:()=>void}) {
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
    heading.current?.scrollIntoView({block:'nearest'});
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
  return <article className="event-detail">
    <div className="event-line"><h4 ref={heading} tabIndex={-1}>{row.eventType || label('이벤트','Event')}</h4>
      <button id="eventClose" onClick={close}>{label('닫기','Close')}</button></div>
    <p>{row.eventId} · {row.channelId} · {row.scenarioName || row.status}</p>
    <p>{label('기록 갱신','Record updated')} · {stamp(row,label)}</p>
    <div className="event-line">
      <button id="eventSnapshot" disabled={!row.snapshotPath?.endsWith('.snapshot.jpg')} onClick={()=>open('snapshot')}>{label('사진','Snapshot')}</button>
      <button id="eventClip" disabled={!row.clipPath?.endsWith('.clip/manifest.json')} onClick={()=>open('clip')}>{label('저장 클립','Saved clip')}</button>
      {preview && <button onClick={stop}>{label('미디어 닫기','Close media')}</button>}
    </div>
    <p>{label('저장 사진은 JPEG, 저장 클립은 WebM 미리보기를 지원합니다. 녹화로 저장된 클립은 아래 연결 목록에서 확인하세요.',
      'Preview supports JPEG snapshots and WebM clips. For clips stored as recordings, check the links below.')}</p>
    <h5>{label('연결된 녹화 · 파일 시작부터 재생','Linked recordings · play from file start')}</h5>
    <p id="eventFilesState" data-state={state} role="status">{{
      loading:label('연결 확인 중','Checking links…'),denied,
      missing:label('확인된 연결이 없습니다.','No verified links.'),
      error:label('연결을 조회하지 못했습니다.','Could not load linked recordings.'),
      ready:partial?label('일부 연결만 확인했습니다.','Only some links could be verified.'):
        label('파일을 열 때 재생 가능 여부를 확인합니다.','Availability is checked when opening a file.')
    }[state]}</p>
    <div className="event-line">{files.map((file,i)=><button key={file.segmentId} data-recording-kind={file.kind}
      onClick={()=>open(file)}>{file.kind==='original'?label('원본','Original'):label('녹화 클립','Recorded clip')} {i+1}</button>)}</div>
    <p id="eventMessage" role="status" data-state={message}>{{
      idle:'',missing:'',loading:label('불러오는 중','Loading…'),ready:label('열었습니다.','Ready.'),
      denied,error:label('열 수 없습니다. 파일, 형식과 접근 권한을 확인하세요.','Cannot open media. Check the file, format and access.')
    }[message]}</p>
    <div id="eventPreview">{preview && (preview.image
      ? <img src={preview.url} alt={label('선택한 이벤트 사진','Selected event snapshot')} onLoad={loaded} onError={failed}/>
      : <video key={preview.url} ref={video} src={preview.url} controls playsInline preload="auto" onLoadedData={loaded} onError={failed}/>)}</div>
    {preview?.eventMs !== undefined && <button type="button" disabled={message !== 'ready'}
      onClick={() => {
        const player = video.current;
        if (!player || owner.current !== preview.owner || preview.eventMs === undefined) return;
        const target = preview.eventMs / 1000;
        if (target >= player.duration) return failed();
        try { player.currentTime = target; } catch { failed(); }
      }}>{label('사건 시점으로 이동','Go to event')} · {(preview.eventMs / 1000).toFixed(3)}s</button>}
    <h5>{label('이벤트 검토','Event review')}</h5>
    {review?<div className="event-line"><span>{review.review?.reviewStatus || 'new'} · {review.review?.classification || 'unclassified'}</span>
      <button id="eventReviewJump" onClick={jump}>{label('검토 및 메모 편집','Edit review and notes')}</button></div>:
      <p>{label('현재 검토 목록에 없습니다. 아래 검토 필터와 조회 상태를 확인하세요.','No matching review on this page. Check the review filters and status below.')}</p>}
  </article>;
}
function stamp(row:Row,label:Label) {
  const ms=row.updateTime;
  if (!Number.isSafeInteger(ms)) return '–';
  if (row.timeBasis==='utc-ms' && Math.abs(ms)<=8640000000000000) return new Date(ms).toISOString();
  return (row.timeBasis==='media-pts-ms'?'PTS':label('기준 미확인','Unknown clock'))+' · '+ms+' ms';
}

function Desk({host}:{host:Host}) {
  const en=useEnglish();
  const label:Label=(ko,english)=>en?english:ko;
  const [page,setPage]=useState<Page>(host.page || {state:'loading'});
  const [filter,search]=useState('');
  const [selected,select]=useState<Row|null>(null);
  const trigger=useRef<HTMLButtonElement|null>(null);
  useLayoutEffect(()=>{
    const update=()=>{
      const next=host.page || {state:'error'};
      const matches=next.state==='ready' && next.requested
        ? next.items.filter(row=>valid(row) && keyOf(row)===keyOf(next.requested!)) : [];
      trigger.current=null;
      setPage(next);
      select(matches.length===1?matches[0]:null);
    };
    host.addEventListener('event-page',update);
    update();
    return ()=>host.removeEventListener('event-page',update);
  },[host]);
  const rows=page.state==='ready'?page.items.filter(row=>[row.eventId,row.channelId,row.eventType,row.scenarioName,row.status]
    .join(' ').toLowerCase().includes(filter.trim().toLowerCase())):[];
  const matches=selected && page.state==='ready' && !page.reviewError
    ?page.reviews.filter(r=>r.event?.eventId===selected.eventId && r.event.channelId===selected.channelId):[];
  return <>
    <h3>{label('이벤트 상세','Event details')}</h3>
    <div className="event-line">
      <label><span>{label('현재 페이지에서 찾기','Find on this page')}</span>
        <small>{label('채널, 이벤트 또는 시나리오','Channel, event or scenario')}</small>
        <input id="eventFilter" type="search" value={filter}
        onChange={e=>{select(null);search(e.target.value);}}/></label>
      <label>{label('저장 자료','Saved evidence')}<select id="eventEvidenceFilter" disabled={page.state!=='ready'}
        value={page.state==='ready'?page.evidence:''} onChange={e=>{
          const source=byId('eventRecordsEvidenceSelect') as HTMLSelectElement;
          source.value=e.target.value;
          source.dispatchEvent(new Event('change',{bubbles:true}));
        }}>{[['','전체','All'],['any','자료 있음','With evidence'],['both','사진과 클립','Snapshot and clip'],
          ['snapshot','사진','Snapshot'],['clip','클립','Clip'],['missing','자료 없음','No evidence']]
          .map(([value,ko,english])=><option key={value} value={value}>{label(ko,english)}</option>)}</select></label>
      <button onClick={()=>byId('opsEventsRefresh')?.click()}>{label('새로고침','Refresh')}</button>
    </div>
    {page.state!=='ready'?<p role="status">{page.state==='error'?label('조회 실패. 권한을 확인하고 다시 시도하세요.','Could not load events. Check access and retry.'):label('조회 중','Loading…')}</p>:
    <div className="event-columns">
      <div><div className="event-line">
        <button disabled={!page.offset} onClick={()=>byId('eventRecordsPrev')?.click()}>{label('이전','Previous')}</button>
        <span role="status">{rows.length} / {page.items.length}</span>
        <button disabled={!page.more} onClick={()=>byId('eventRecordsNext')?.click()}>{label('다음','Next')}</button>
      </div>
      <ul>{rows.map((row,i)=><li key={i}><button data-open-event={row.eventId} aria-pressed={row===selected}
        disabled={!valid(row)} onClick={e=>{trigger.current=e.currentTarget;select(row);}}>
        <strong>{row.scenarioName || row.eventType || row.eventId}</strong>
        <span>{row.channelId} · {row.eventId}</span><span data-event-time>{stamp(row,label)}</span>
      </button></li>)}</ul>
      {!rows.length && <p>{label('표시할 이벤트가 없습니다.','No events to display.')}</p>}</div>
      {selected?<Detail key={keyOf(selected)} row={selected} review={matches.length===1?matches[0]:undefined} label={label}
        close={()=>{select(null);trigger.current?.focus();}}/>:<p>{label('이벤트를 선택해 저장 자료와 검토 상태를 확인하세요.','Select an event to see its evidence and review status.')}</p>}
    </div>}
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
