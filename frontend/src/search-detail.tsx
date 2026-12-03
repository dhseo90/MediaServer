// 파일 용도: 운영 검색의 목록, 선택 상세, 증거 작업과 파일 재생의 수명을 연결한다.
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { attachVideo, hitQuery, resolveTarget, type Batch, type Hit, type Phase, type Target } from './search-playback';
import './search-detail.css';

type Source = HTMLElement & { searchBatch?: Batch };
type Selection = { batch: Batch; hit: Hit; trigger: HTMLButtonElement };
type Request = { original: boolean; serial: number };
const messages: Record<Phase, [string, string]> = {
  loading: ['파일과 재생 위치를 확인하고 있습니다.', 'Checking the file and playback position.'],
  exact: ['검색 위치로 이동했습니다. 재생을 눌러 확인하세요.', 'Reached the search position. Press play to review.'],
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

function Playback({ selection, visual, request }: { selection: Selection; visual: boolean; request: Request }) {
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
          window.dispatchEvent(new Event('search-denial-notice'));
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
  const label = active?.original ? (en ? 'Original recording' : '원본 녹화') : (en ? 'Event video' : '이벤트 영상');
  return <>
    <p role="status" data-playback-state={phase}>{active && <strong>{label} · </strong>}{messages[phase][en ? 1 : 0]}</p>
    {active && <video ref={video} playsInline preload="auto" controls={phase === 'exact' || phase === 'start'} aria-label={label} />}
  </>;
}

function Detail({ selection, visual, close }: { selection: Selection; visual: boolean; close: () => void }) {
  const en = useEnglish();
  const t = (ko: string, english: string) => en ? english : ko;
  const { batch, hit } = selection;
  const heading = useRef<HTMLHeadingElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const [request, setRequest] = useState<Request | null>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
    const node = actions.current!;
    const buttons = batch.actions(hit, hitQuery(batch, hit, visual));
    node.replaceChildren(...buttons);
    return () => node.replaceChildren();
  }, [batch, hit, visual]);
  useLayoutEffect(() => {
    const buttons = actions.current!.querySelectorAll('button');
    if (buttons[0]) buttons[0].textContent = en ? 'Preserve evidence' : '증거 보존';
    if (buttons[1]) buttons[1].textContent = en ? 'Preserve for A record review' : 'A 기록 검토용 보존';
  }, [batch, hit, en]);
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
    [t('객체', 'Object'), hit.object], ['Track', hit.track], [t('이벤트', 'Events'), hit.eventIds?.join(', ')],
    [t('구역', 'Zones'), hit.zoneIds?.join(', ')], [t('규칙', 'Rules'), hit.ruleIds?.join(', ')],
    [t('원본 구간', 'Original segment'), hit.segmentId],
    [t('유사도', 'Similarity'), hit.score?.toFixed(3)],
  ];
  return <section data-search-detail="" onKeyDown={event => {
    if (event.key === 'Escape' && !document.fullscreenElement) close();
  }}>
    <div className="search-tools">
      <h3 ref={heading} tabIndex={-1}>{t('결과 상세', 'Result details')} · {hit.channelId}</h3>
      <button type="button" className="button-secondary" data-close-detail="" onClick={close}>{t('닫기', 'Close')}</button>
    </div>
    <div className="search-tools">
      {hit.selectionReason === 'event-priority' && <button type="button" onClick={() => play(false)}>{t('이벤트 우선 재생', 'Prefer event video')}</button>}
      <button type="button" data-play-original="" onClick={() => play(true)}>{t('원본 재생', 'Play original')}</button>
    </div>
    {request && <Playback key={request.serial} selection={selection} visual={visual} request={request} />}
    <dl>{fields.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    <div className="search-tools" ref={actions} />
  </section>;
}

function Results({ source, visual }: { source: Source; visual: boolean }) {
  const en = useEnglish();
  const t = (ko: string, english: string) => en ? english : ko;
  const batch = useSyncExternalStore(notify => {
    source.addEventListener('search-results', notify);
    return () => source.removeEventListener('search-results', notify);
  }, () => source.searchBatch);
  const [selected, select] = useState<Selection | null>(null);
  const [denied, deny] = useState(false);
  useLayoutEffect(() => {
    const clear = () => select(null);
    const reset = () => { clear(); deny(false); };
    const reject = () => { clear(); deny(true); };
    source.addEventListener('search-results', reset);
    window.addEventListener('search-selection', clear);
    window.addEventListener('search-denial-notice', reject);
    window.addEventListener('pagehide', clear);
    return () => {
      source.removeEventListener('search-results', reset);
      window.removeEventListener('search-selection', clear);
      window.removeEventListener('search-denial-notice', reject);
      window.removeEventListener('pagehide', clear);
    };
  }, [source]);
  if (denied) return <p role="alert" data-search-denied="">{t('검색 권한을 확인하고 다시 조회하세요.', 'Check your search permissions and search again.')}</p>;
  if (!batch?.items.length) return null;
  const current = selected?.batch === batch ? selected : null;
  return <div className="search-review">
    <div className="search-hits" role="group" aria-label={t('검색 결과', 'Search results')}>
      {batch.items.map(hit => <button type="button" className="button-secondary" key={hit.id} data-hit-id={hit.id}
        aria-pressed={current?.hit === hit} onClick={event => {
          if (current?.hit === hit) {
            source.parentElement?.querySelector<HTMLElement>('[data-search-detail] h3')?.focus();
            return;
          }
          window.dispatchEvent(new Event('search-selection'));
          select({ batch, hit, trigger: event.currentTarget });
        }}>
        <strong>{hit.channelId} · {visual ? (hit.kind === 'event-snapshot' ? t('이벤트 장면', 'Event snapshot') : t('대표 장면', 'Sample frame'))
          : hit.kind === 'observation' ? t('분석 관측', 'Observation') : t('녹화 구간', 'Recording')}</strong>
        <span>{utc(hit.timeNs ?? hit.startTimeNs) ?? t('시각 미확인', 'Unknown time')}</span>
        <span>{[hit.object, hit.track && 'Track ' + hit.track, hit.score?.toFixed(3),
          hit.playable ? t('재생 가능', 'Playable') : t('재생 불가', 'Unavailable')].filter(Boolean).join(' · ')}</span>
      </button>)}
    </div>
    {current ? <Detail key={current.hit.id} selection={current} visual={visual} close={() => {
      select(null);
      current.trigger.focus({ preventScroll: true });
      current.trigger.scrollIntoView({ block: 'nearest' });
    }} /> : <p>{t('결과를 선택해 상세 정보와 원본 영상을 확인하세요.', 'Select a result to review its details and original recording.')}</p>}
  </div>;
}

export function mountSearchDetail() {
  if (location.pathname !== '/ops/search') return;
  for (const prefix of ['opsSearch', 'opsVisual']) {
    const source = document.getElementById(prefix + 'Rows');
    if (!source) continue;
    const visual = prefix === 'opsVisual';
    const host = document.createElement('div');
    host.dataset.searchResults = visual ? 'visual' : 'structured';
    host.dataset.i18nSkip = '';
    source.before(host);
    for (const suffix of ['Rows', 'Player', 'Playback']) document.getElementById(prefix + suffix)?.classList.add('search-legacy');
    createRoot(host).render(<Results source={source} visual={visual} />);
  }
}
