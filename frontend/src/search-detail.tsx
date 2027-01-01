// 파일 용도: 운영 검색의 목록, 선택 상세, 증거 작업과 파일 재생의 수명을 연결한다.
import { useLayoutEffect, useRef, useState } from 'react';
import { useEnglish } from './skip-link';
import {eventTime} from './event-time';
import {observeStoredEvents,type StoredEvent} from './stored-events';
import {SceneThumbnail} from './ops-scene-thumbnail';
import { attachVideo, hitQuery, resolveTarget, type Batch, type Hit, type Phase, type Target } from './search-playback';
import './search-detail.css';

type Selection = { batch: Batch; hit: Hit; trigger: HTMLButtonElement };
type Request = { original: boolean; serial: number };
const messages: Record<Phase, [string, string]> = {
  loading: ['파일과 재생 위치를 확인하고 있습니다.', 'Checking the file and playback position.'],
  exact: ['검색 위치', 'Search position'],
  start: ['검색 위치를 확인할 수 없어 파일 처음부터 재생합니다.', 'Position unavailable. Playback starts at the beginning.'],
  failed: ['영상을 열거나 해당 위치로 이동하지 못했습니다. 다시 시도하세요.', 'Could not load or position the video. Try again.'],
  unavailable: ['현재 이 파일을 재생할 수 없습니다. 다시 검색하세요.', 'This file is unavailable. Run the search again.'],
  expired: ['결과가 만료됐습니다. 다시 검색하세요.', 'These results expired. Run the search again.'],
};

function utc(ns?: string) {
  if (!ns || !/^\d+$/.test(ns)) return null;
  const ms = Number(BigInt(ns) / 1000000n);
  return ms <= 8640000000000000 ? new Date(ms).toISOString().replace('T', ' ').replace('Z', ' UTC') : null;
}

function clock(ns:string|undefined,en:boolean) {
  if (!utc(ns)) return en?'Unknown time':'시각 미확인';
  return new Date(Number(BigInt(ns!)/1000000n)).toLocaleTimeString(en?'en-GB':'ko-KR',
    {hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
}

function detection(object:string|undefined,en:boolean) {
  const labels:Record<string,[string,string]>={person:['사람 감지','Person detected'],ball:['공 감지','Ball detected'],car:['차량 감지','Vehicle detected']};
  return object && (labels[object]?.[en ? 1 : 0] ?? object);
}

function Playback({ selection, visual, request, playing }: {
  selection: Selection; visual: boolean; request: Request; playing:(original:boolean)=>void;
}) {
  const en = useEnglish();
  const [phase, setPhase] = useState<Phase>('loading');
  const [target, setTarget] = useState<Target | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const { batch, hit } = selection;
    const params = hitQuery(batch, hit, visual);
    if (request.original && !visual) params.set('originalOnly', '1');
    const path = visual ? 'visual-search' : 'search';
    void (async () => {
      try {
        const response = await fetch('/ops/api/recordings/' + path + '/seek?' + params,
          { credentials: 'same-origin', cache: 'no-store', signal });
        if (signal.aborted) return;
        if (response.status === 401 || response.status === 403) {
          window.dispatchEvent(new Event('search-access-denied'));
          return;
        }
        if (response.status === 410) return setPhase('expired');
        if (!response.ok) throw Error('seek');
        const result = resolveTarget(hit, visual, request.original, await response.json());
        if (signal.aborted) return;
        if (result) setTarget(result);
        else setPhase('unavailable');
      } catch { if (!signal.aborted) setPhase('failed'); }
    })();
    return () => controller.abort();
  }, [selection, visual, request]);
  const active = target && phase !== 'failed' ? target : null;
  useLayoutEffect(() => {
    if (active && video.current) return attachVideo(video.current, active, setPhase);
  }, [active]);
  useLayoutEffect(()=>{ if (!active) playing(false); },[active,playing]);
  const label = active?.original ? (en ? 'Original recording' : '원본 녹화') : (en ? 'Event video' : '이벤트 영상');
  return <div className="search-stage-shell" data-search-stage={phase}>
    <p className={phase==='exact'?'sr-only':'search-stage-status'} role="status" data-playback-state={phase}>
      {active && <strong>{label} · </strong>}{messages[phase][en ? 1 : 0]}
    </p>
    {active && <div className="search-video-frame">
      <video ref={video} playsInline onPlaying={()=>playing(active.original)}
        onPause={()=>playing(false)} onEnded={()=>playing(false)} preload="auto" controls={phase === 'exact' || phase === 'start'} aria-label={label} />
    </div>}
  </div>;
}

function Detail({ selection, name, when, visual, close }: { when:string; selection: Selection; name:string; visual: boolean; close: () => void }) {
  const en = useEnglish();
  const t = (ko: string, english: string) => en ? english : ko;
  const { batch, hit } = selection;
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const review = useRef<HTMLDivElement>(null);
  const [playingOriginal,setPlayingOriginal]=useState(false);
  const [request, setRequest] = useState<Request | null>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (matchMedia('(max-width:600px)').matches) window.scrollTo(0,0);
    else heading.current?.scrollIntoView({ block: 'start' });
    const node = actions.current!;
    const secondary=review.current!;
    const [preserve,analyse] = batch.actions(hit, hitQuery(batch, hit, visual));
    if (preserve) {
      preserve.className='button-primary';
      node.replaceChildren(preserve);
    }
    if (analyse) secondary.replaceChildren(analyse);
    return () => {node.replaceChildren();secondary.replaceChildren();};
  }, [batch, hit, visual]);
  useLayoutEffect(() => {
    const primary=actions.current?.firstElementChild, secondary=review.current?.firstElementChild;
    if (primary) primary.textContent=en?'Preserve as evidence':'증거로 보존';
    if (secondary) secondary.textContent=en?'Save for tracking review':'추적 기록 검토용으로 보존';
  }, [batch,hit,en]);
  const play = (original: boolean) => setRequest(old => ({ original, serial: (old?.serial ?? 0) + 1 }));
  const basis = new Map([
    ['source-capture', t('원본 시각', 'Source capture')], ['server-observed', t('서버 관측', 'Server observation')],
    ['estimated', t('추정 시각', 'Estimate')],
  ]).get(hit.timeProvenance ?? '');
  const fields = [
    [t('시각', 'Time'), utc(hit.timeNs ?? hit.startTimeNs) ?? t('미확인 · 조회 시간 포함 여부 미확인', 'Unknown · inclusion in the time range is uncertain')],
    [t('종료', 'End'), utc(hit.endTimeNs)], [t('시간 근거', 'Time basis'), visual ? null : basis ?? t('미확인', 'Unknown')],
    [t('조회 당시 선택', 'Source at search time'), visual ? null :
      hit.selectionReason === 'event-priority' ? t('이벤트 우선', 'Event preferred') :
      hit.selectionReason === 'original-fallback' ? t('원본 대체', 'Original fallback') : t('원본', 'Original')],
    [t('시간 오차', 'Uncertainty'), hit.uncertaintyNs && hit.uncertaintyNs + ' ns'],
    [t('대상', 'Object'), hit.object], ['Track', hit.track], [t('이벤트', 'Events'), hit.eventIds?.join(', ')],
    [t('구역', 'Zones'), hit.zoneIds?.join(', ')], [t('규칙', 'Rules'), hit.ruleIds?.join(', ')],
    [t('원본 구간', 'Original segment'), hit.segmentId],
    [t('유사도', 'Similarity'), hit.score?.toFixed(3)],
  ];
  const facts = [
    [t('감지','Detection'), detection(hit.object,en)],
    [t('이벤트','Events'), hit.eventIds?.join(', ')],
    [t('구역','Zones'), hit.zoneIds?.join(', ')],
    [t('영상','Video'), hit.playable ? hit.selectionReason==='event-priority' ?
      t('이벤트 영상 · 원본 녹화','Event video · Original recording') : t('원본 녹화','Original recording')
      : t('재생 불가','Unavailable')],
  ];
  return <section className="search-detail-card" data-search-detail="" onKeyDown={event => {
    if (event.key === 'Escape' && !document.fullscreenElement) close();
  }}>
    {request ? <Playback key={request.serial} selection={selection} visual={visual} request={request} playing={setPlayingOriginal} />
      : <div className="search-stage-shell search-stage-idle" data-search-stage="idle" />}
    <div className="search-tools search-detail-head">
      <h3 ref={heading} tabIndex={-1}>{name} · {when}</h3>
      <div className="search-evidence-actions" ref={actions} />
      <button type="button" className="button-secondary" data-close-detail="" onClick={close}>{t('닫기', 'Close')}</button>
    </div>
    <div className="search-tools search-play-bar">
      {!playingOriginal && <button type="button" className="button-primary" data-play-original="" onClick={() => play(true)}>{t('원본 재생', 'Play original')}</button>}
      <details className="search-more"><summary>{t('더보기','More')}</summary>
        {hit.selectionReason === 'event-priority' && <button type="button" className="button-secondary" onClick={() => play(false)}>{t('이벤트 우선 재생', 'Prefer event video')}</button>}
        <div ref={review} />
      </details>
    </div>
    <dl className="review-facts">{facts.map(([label,value])=>value &&
      <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <details className="search-technical"><summary>{t('기술 정보','Technical details')}</summary>
    <dl className="search-meta-grid"><div><dt>{t('채널 번호','Channel ID')}</dt><dd>{hit.channelId}</dd></div>
    {fields.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl></details>
  </section>;
}

export function Results({ batch, visual, cameras, children }: { children: React.ReactNode; batch: Batch; visual: boolean; cameras:{id:string;name:string}[] }) {
  const en = useEnglish();
  const t = (ko: string, english: string) => en ? english : ko;
  const [selected, select] = useState<Selection | null>(null);
  const [records,setRecords]=useState(new Map<Hit,StoredEvent|null>());
  useLayoutEffect(()=>{
    const groups=new Map<string,Set<string>>();
    const rows=new Map<Hit,StoredEvent|null>();
    setRecords(new Map());
    for(const {channelId,eventIds} of batch.items){
      if(eventIds?.length!==1 || !eventIds[0])continue;
      if(!groups.has(channelId))groups.set(channelId,new Set());
      groups.get(channelId)!.add(eventIds[0]);
    }
    const releases=Array.from(groups,([channel,ids])=>observeStoredEvents(channel,ids,(id,row)=>{
      for(const hit of batch.items){
        if(hit.channelId===channel && hit.eventIds?.length===1 && hit.eventIds[0]===id)rows.set(hit,row);
      }
      setRecords(new Map(rows));
    }));
    return ()=>releases.forEach(release=>release());
  },[batch]);
  const when=(hit:Hit)=>{
    if(hit.eventIds?.length!==1 || !hit.eventIds[0])return clock(hit.timeNs ?? hit.startTimeNs,en);
    const record=records.get(hit);
    const time=record && eventTime(record);
    return time ? new Date(time.ms).toTimeString().slice(0,8) : t('시각 미확인','Unknown time');
  };
  const photo=(hit:Hit)=>{
    const record=records.get(hit);
    return record?.snapshotPath && <SceneThumbnail match={{channelId:hit.channelId,eventChannel:record.channelId,
      eventId:record.eventId,updateTime:record.updateTime,photoKey:record.photoKey}}/>;
  };
  useLayoutEffect(() => {
    const clear = () => select(null);
    window.addEventListener('search-selection', clear);
    return () => window.removeEventListener('search-selection', clear);
  }, []);
  if (!batch.items.length) return null;
  const name=(hit:Hit)=>cameras.find(c=>c.id===hit.channelId)?.name || t('이름 없는 카메라','Unnamed camera');
  const current = selected?.batch === batch ? selected : null;
  return <div className="search-review">
    <div className="search-list-column"><div className="search-hits" role="group" aria-label={t('검색 결과', 'Search results')}>
      {batch.items.map(hit => <button type="button" className="button-secondary search-hit-row" key={hit.id} data-hit-id={hit.id}
        data-playable={hit.playable ? 'true' : 'false'} aria-pressed={current?.hit === hit} onClick={event => {
          if (current?.hit === hit) {
            event.currentTarget.closest('.search-review')?.querySelector<HTMLElement>('[data-search-detail] h3')?.focus();
            return;
          }
          window.dispatchEvent(new Event('search-selection'));
          select({ batch, hit, trigger: event.currentTarget });
        }}>
        <span className="search-hit-time">{when(hit)}</span>
        <span className="search-hit-copy"><strong className="search-hit-title">{name(hit)}</strong>
          <span className="search-hit-meta">{detection(hit.object,en) || (visual?t('장면','Scene'):t('녹화','Recording'))}</span>
        </span>
        {photo(hit)}
      </button>)}
    </div>{children}</div>
    {current ? <Detail when={when(current.hit)} name={name(current.hit)} key={current.hit.id} selection={current} visual={visual} close={() => {
      select(null);
      current.trigger.focus({ preventScroll: true });
      current.trigger.scrollIntoView({ block: 'nearest' });
    }} /> : null}
  </div>;
}
