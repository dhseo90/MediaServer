// 파일 용도: 두 검색의 입력과 조회 수명을 분리하고 선택한 결과를 원본 재생과 증거 보존에 연결한다.
import { useLayoutEffect, useRef, useState } from 'react';
import {createPortal} from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { Results } from './search-detail';
import type { Batch } from './search-playback';
import { cameras, denied, failure, filters, keys, local, page, query, read, scope, type Label, type Translate } from './search-query';

type Host = HTMLElement & {
  evidenceButton?: (kind: string, params: URLSearchParams, analysis?: boolean, hit?: Batch['items'][number]) => HTMLButtonElement;
};
type Listing = ReturnType<typeof page> & { batch: Batch; params: URLSearchParams; cursors: string[] };
const notices = {
  idle: ['조건을 선택하고 검색하세요.', 'Choose filters and run the search.'],
  changed: ['조건이 변경됐습니다. 다시 검색하세요.', 'Filters changed. Run the search again.'],
  copied: ['카메라와 시간만 복사했습니다. 다른 조건을 확인하고 검색하세요.', 'Copied cameras and times only. Check the remaining filters and search.'],
  loading: ['검색 중…', 'Searching…'],
  cancelled: ['검색을 취소했습니다.', 'Search cancelled.'],
} as const;
const presets: readonly { key: string; minutes: number; label: Label }[] = [
  { key: '15m', minutes: 15, label: ['15분', '15m'] },
  { key: '1h', minutes: 60, label: ['1시간', '1h'] },
  { key: '6h', minutes: 360, label: ['6시간', '6h'] },
  { key: '24h', minutes: 1440, label: ['24시간', '24h'] },
];
type Notice = keyof typeof notices | Label;
const prefix = (visual: boolean) => visual ? 'opsVisual' : 'opsSearch';

function WorkspaceNav() {
  const en = useEnglish();
  const t: Translate = (ko, english) => en ? english : ko;
  return <nav className="search-workspace-nav" data-search-workspace-nav="" aria-label={t('검색 작업 영역', 'Search workspace')}>
    <div className="search-workspace-links">
      <a href="#opsSearchTitle">{t('구조화 검색', 'Metadata search')}</a>
      <a href="#opsVisualTitle">{t('장면 검색', 'Scene search')}</a>
      <details><summary>{t('더보기','More')}</summary><a href="#opsEvidenceWorkspace">{t('보존 증거', 'Evidence')}</a></details>
    </div>
  </nav>;
}

type Camera = {id:string; name:string};
function Panel({ visual, host, active, names, share }: { visual: boolean; host: Host; active:boolean;
  names:Camera[];share:(list:Camera[])=>void }) {
  const en = useEnglish();
  const t: Translate = (ko, english) => en ? english : ko;
  const id = (name: string) => prefix(visual) + name;
  const form = useRef<HTMLFormElement>(null);
  const [now] = useState(Date.now);
  const [available, setAvailable] = useState<ReturnType<typeof cameras> | null>(null);
  const [statusError, setStatusError] = useState<Label | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<Notice>('idle');
  const [listing, setListing] = useState<Listing | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const allowed = useRef<string[] | null>(null);
  const statusRequest = useRef<AbortController | null>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const busy = notice === 'loading';
  const reset = (value: Notice) => {
    searchRequest.current?.abort();
    setListing(null);
    setNotice(value);
    setCopyError(false);
  };
  const retire = () => {
    statusRequest.current?.abort();
    allowed.current = null;
    setSelected([]);
    setAvailable(null);
    if(!visual)share([]);
    setRefreshing(false);
    setStatusError(null);
    reset(denied);
  };
  const refresh = async () => {
    statusRequest.current?.abort();
    const { signal } = statusRequest.current = new AbortController();
    setRefreshing(true);
    setStatusError(null);
    try {
      const data = cameras(await read(visual ? 'visual-search/status' : 'status', signal), visual);
      if (signal.aborted) return;
      const ids = data.options.map(o => o.id);
      const old = allowed.current;
      if (!old || ids.length !== old.length || ids.some(i => !old.includes(i))) {
        if (old) reset('changed');
        setSelected(prev => old ? prev.filter(i => ids.includes(i)) : ids.slice(0, 1));
        allowed.current = ids;
      }
      setAvailable(data);
      if(!visual)share(data.options);
      setNotice(value => value === denied ? 'idle' : value);
    } catch (error) {
      if (signal.aborted) return;
      const label = failure(error);
      if (label === denied) window.dispatchEvent(new Event('search-access-denied'));
      setStatusError(label);
    } finally {
      if (!signal.aborted) setRefreshing(false);
    }
  };
  useLayoutEffect(() => {
    window.addEventListener('search-access-denied', retire);
    window.addEventListener('events-access-ended', retire);
    window.addEventListener('pagehide', retire);
    void refresh();
    return () => {
      searchRequest.current?.abort();
      statusRequest.current?.abort();
      window.removeEventListener('search-access-denied', retire);
      window.removeEventListener('events-access-ended', retire);
      window.removeEventListener('pagehide', retire);
    };
  }, [visual]);

  // 첫 페이지에는 돌아갈 cursor가 없다. 새 조회임을 표시하고 이후 페이지에서만 같은 snapshot을 요구한다.
  const load = async (cursors = ['']) => {
    window.dispatchEvent(new Event('search-selection'));
    reset('loading');
    const { signal } = searchRequest.current = new AbortController();
    try {
      const cursor = cursors[cursors.length - 1];
      const params = cursor && listing ? listing.params : query(new FormData(form.current!), visual);
      const request = new URLSearchParams(params);
      if (cursor) request.set('cursor', cursor);
      const raw = await read((visual ? 'visual-search?' : 'search?') + request, signal);
      if (signal.aborted) return;
      const result = page(raw, params, visual, cursor ? listing!.bound.get('snapshotId')! : '');
      if (result.next && cursors.includes(result.next)) throw Error('cursor');
      const batch: Batch = { items: result.items, params: result.bound, actions: (hit, target) => {
        const button = host.evidenceButton;
        if (!button) return [];
        if (visual) return [button('visual-search', target, false, hit)];
        const actions = [button('search', target, false, hit)];
        if (hit.kind === 'observation' && hit.track) actions.push(button('search', target, true, hit));
        return actions;
      }};
      setListing({ ...result, batch, params, cursors });
      setNotice('idle');
    } catch (error) {
      if (signal.aborted) return;
      const label = failure(error);
      if (label === denied) window.dispatchEvent(new Event('search-access-denied'));
      else setNotice(label);
    }
  };

  // 빠른 시간 프리셋은 현재 브라우저 시각 기준으로 시작·종료 입력을 즉시 채운다.
  const applyPreset = (minutes: number) => {
    const target = form.current;
    if (!target) return;
    const endMs = Date.now();
    const startInput = target.elements.namedItem('start') as HTMLInputElement | null;
    const endInput = target.elements.namedItem('end') as HTMLInputElement | null;
    if (startInput) startInput.value = local(endMs - minutes * 60000);
    if (endInput) endInput.value = local(endMs);
    reset('changed');
  };

  // 받는 폼의 고유 조건은 유지한다. 전체 범위를 옮길 수 있을 때만 선택과 결과를 교체한다.
  const copy = () => {
    const target = document.getElementById(prefix(!visual) + 'Form') as HTMLFormElement;
    const fields = target.elements;
    const channels = fields.namedItem('channels') as HTMLSelectElement;
    const values = new FormData(form.current!);
    const ids = values.getAll('channels').map(String);
    const options = Array.from(channels.options);
    try { scope(values, false); } catch { setCopyError(true); return; }
    if (ids.some(i => !options.some(o => o.value === i))) return setCopyError(true);
    for (const option of options) option.selected = ids.includes(option.value);
    for (const name of ['start', 'end']) (fields.namedItem(name) as HTMLInputElement).value = String(values.get(name));
    target.dispatchEvent(new CustomEvent('input', { bubbles: true, detail: 'copy' }));
    window.dispatchEvent(new Event('search-selection'));
    setCopyError(false);
    location.hash=prefix(!visual)+'Title';
    requestAnimationFrame(()=>channels.focus({preventScroll:true}));
    target.scrollIntoView({ block: 'start' });
  };

  const message: Label = typeof notice === 'string' ? notices[notice] : notice;
  const coverage = available?.coverage?.(t);
  const title = visual ? t('장면 검색', 'Scene search') : t('구조화 검색', 'Metadata search');
  const number = listing?.cursors.length ?? 1;
  const state = listing ? 'ready' : typeof notice === 'string' ? notice : 'error';
  const channels=(available?.options ?? []).map(c=>({...c,name:c.name || names.find(other=>other.id===c.id)?.name || ''}));
  const toolbar=document.getElementById('console-toolbar-host');
  const inputFor=(key:typeof keys[number])=><label key={key}>{t(...filters[key])}
    <input name={key} id={id(key[0].toUpperCase()+key.slice(1))} /></label>;
  return <section className="search-panel" hidden={!active} data-testid={visual ? 'ops-visual-search' : 'ops-recording-search'}
    data-search-layout="control-room" aria-labelledby={id('Title')}>
    {active && toolbar && createPortal(<div className="search-titlebar"><h2 id={id('Title')} tabIndex={-1}>{t('검색','Search')}</h2>
      {listing && <span>{t('결과','Results')} {listing.count}</span>}</div>,toolbar)}
    <div className="search-console-grid">
      <div className="search-rail">
        <WorkspaceNav/>
        <form id={id('Form')} ref={form} onSubmit={event => { event.preventDefault(); void load(); }}
          onInput={event => {
            const copied = event.nativeEvent instanceof CustomEvent && event.nativeEvent.detail === 'copy';
            if (copied || event.target instanceof HTMLSelectElement) setSelected(new FormData(event.currentTarget).getAll('channels').map(String));
            reset(copied ? 'copied' : 'changed');
          }} onChange={() => reset('changed')}>
          <div className="search-section">
            <div className="search-section-head">
              <span>{t('카메라 및 기간', 'Cameras & Time Range')}</span>
              <div className="search-presets" role="group" aria-label={t('빠른 기간 선택', 'Quick time range')}>
                {presets.map(preset => <button key={preset.key} type="button" className="search-preset-btn"
                  data-time-preset={preset.key} onClick={() => applyPreset(preset.minutes)}>{t(...preset.label)}</button>)}
              </div>
            </div>
            <div className="search-fields">
              <label className="search-field-full">{t('카메라', 'Cameras')}
                <select multiple required size={3} name="channels" id={id('Channels')} aria-describedby={id('ChannelHelp')}
                  value={selected} onChange={event => setSelected(Array.from(event.target.selectedOptions, o => o.value))}>
                  {channels.map(o => <option key={o.id} value={o.id}>{o.name || o.id}</option>)}
                </select>
              </label>
              <label className="search-field-full">{t('시작 · 현지 시간', 'Start · local time')}<input name="start" type="datetime-local" required={!visual}
                id={id('Start')} defaultValue={visual ? '' : local(now - 3600000)} /></label>
              <label className="search-field-full">{t('종료 · 현지 시간', 'End · local time')}<input name="end" type="datetime-local" required={!visual}
                id={id('End')} defaultValue={visual ? '' : local(now)} /></label>
            </div>
          </div>

          <div className="search-section">
            <div className="search-section-head">
              <span>{visual ? t('장면 조건', 'Scene Query') : t('관측 필터', 'Observation Filters')}</span>
            </div>
            <div className="search-fields">
              {visual ? <>
                <label className="search-description">{t('장면 설명', 'Scene description')}
                  <input id={id('Text')} name="text" required maxLength={16384} placeholder={t('공원에서 공을 가지고 노는 사람', 'A person playing ball in a park')} /></label>
                <label>{t('최소 유사도', 'Minimum similarity')}<input id={id('Threshold')} name="threshold" type="number" min="-1" max="1" step="0.01" defaultValue="-1" required /></label>
              </> : (['object','event'] as const).map(inputFor)}
              <details className="search-extra"><summary>{t('조건 더 보기','More filters')}</summary>
              {!visual && keys.filter(k=>k!=='object' && k!=='event').map(inputFor)}
              <label>{visual ? t('최대 결과 수', 'Result limit') : t('페이지당 결과', 'Results per page')}
                <select name="limit" id={id('Limit')} defaultValue={visual ? '20' : '50'}>
                  {(visual ? [10, 20, 50] : [20, 50, 100, 200]).map(n => <option key={n}>{n}</option>)}
                </select></label>
              {!visual && <label className="search-check search-field-full"><input type="checkbox" name="unplaced" id={id('Unplaced')} />
                {t('시각 미확인 자료 포함', 'Include unknown times')}</label>}</details>
            </div>
          </div>

          <div className="search-actions-primary">
            <button type="submit" className="button-primary" id={id('Submit')} disabled={busy || refreshing || !available?.enabled || !!statusError}>{title}</button>
            <button type="button" className="button-secondary" id={id('Cancel')} disabled={!busy} onClick={() => reset('cancelled')}>{t('검색 취소', 'Cancel search')}</button>
          </div>
          <div className="search-actions-secondary">
            <button type="button" className="button-secondary" id={id(visual ? 'ToSearch' : 'ToVisual')} onClick={copy}>
              {visual ? t('카메라·시간을 구조화 검색에 복사', 'Copy cameras and times to metadata search') : t('카메라·시간을 장면 검색에 복사', 'Copy cameras and times to scene search')}
            </button>
            <button type="button" className="button-secondary" id={id('Refresh')} onClick={refresh}>
              {visual ? t('색인 상태 새로고침', 'Refresh index status') : t('카메라 새로고침', 'Refresh cameras')}
            </button>
          </div>
        </form>

        <details className="search-guide">
          <summary>{t('조회 기준 안내', 'Search scope notes')}</summary>
          <p id={id('ChannelHelp')}>{t('카메라 1~32개 · 시작 포함, 종료 제외 · 적용 시간은 UTC로 표시합니다.',
            'Select 1–32 cameras. The start is inclusive and the end exclusive. Applied times are shown in UTC.')} {visual ?
            t('시간은 둘 다 비울 수 있습니다. 기간을 지정하면 시각이 확인된 표본만 검색합니다.', 'Leave both times blank for all samples. A time range excludes samples with unknown times.') :
            t('최대 31일입니다.', 'Maximum 31 days.')}</p>
          <p>{visual ? t('본문 최대 63토큰입니다. 설명 속 시간과 카메라는 필터에 자동 적용되지 않으며 유사도만으로 사건 발생을 확정하지 않습니다.',
            'Up to 63 body tokens. Set camera and time filters separately and review the footage to confirm an incident.')
            : t('같은 조건의 값은 쉼표로 구분하고 서로 다른 조건은 모두 충족해야 합니다.',
              'Separate values in the same field with commas; different filter groups are combined with AND.')}</p>
        </details>

        {visual && !refreshing && !statusError && coverage && <details className="search-index">
          <summary>{t('현재 색인', 'Current index')} · {coverage.split('\n')[0]}</summary>
          <p id={id('Coverage')}>{coverage}</p>
        </details>}
      </div>

      <div className="search-stage-column">
        <div className="search-status-strip">
          <div className="search-status-copy">
            <p id={id('Status')} role={state === 'error' ? 'alert' : 'status'} data-state={state} data-search-denied={notice === denied ? '' : undefined}>
              <span>{listing ? listing.status(t) : t(...message)}</span>
            </p>
            {copyError && <p role="alert">{t('양쪽에서 사용할 카메라와 31일 이내의 시작·종료 시간이 필요합니다.',
              'Copy requires cameras available in both searches and a start and end within 31 days.')}</p>}
            {refreshing && <p role="status">{t('조회 범위를 확인하고 있습니다.', 'Checking available scope…')}</p>}
            {statusError && <p role="alert">{t(...statusError)}</p>}
            {!refreshing && !statusError && available && !available.options.length && <p>{t('선택 가능한 카메라가 없습니다.', 'No cameras available.')}</p>}
          </div>
          {!visual && <div className="search-pages">
            <button type="button" className="button-secondary" id={id('Prev')} disabled={refreshing || !!statusError || !listing || number < 2}
              onClick={() => listing && void load(listing.cursors.slice(0, -1))}>
              {number === 2 ? t('첫 페이지 다시 조회', 'Reload first page') : t('이전 페이지', 'Previous page')}</button>
            <span className="search-page-indicator">{t('페이지', 'Page')} <strong id={id('Page')}>{number}</strong></span>
            <button type="button" className="button-secondary" id={id('Next')} disabled={refreshing || !!statusError || !listing?.next}
              onClick={() => listing?.next && void load([...listing.cursors, listing.next])}>{t('다음 페이지', 'Next page')}</button>
          </div>}
        </div>

        <details className="search-applied-details" hidden={!listing}>
          <summary>{t('적용한 검색 조건', 'Applied search filters')}</summary>
          <p className="search-applied" id={id('Applied')}>{listing?.applied(t)}</p>
        </details>
        {visual && listing?.used && <details className="search-index" open>
          <summary>{t('이 검색이 사용한 색인', 'Index used for these results')}</summary>
          <p id={id('UsedIndex')}>{listing.used(t)}</p>
        </details>}

        <div id={id('Rows')} data-search-results={visual ? 'visual' : 'structured'}>
          {listing ? active && <Results batch={listing.batch} visual={visual} cameras={channels} /> : <div className="search-detail-empty">
            <p>{visual
              ? t('왼쪽에서 카메라와 장면 설명을 입력하고 장면 검색을 실행하면 유사 프레임과 원본 영상이 여기에 표시됩니다.',
                  'Enter a scene description and run Scene search on the left to inspect ranked frames and original video here.')
              : t('왼쪽에서 카메라·기간·필터를 선택하고 구조화 검색을 실행하면 결과 목록과 원본 재생 스테이지가 여기에 표시됩니다.',
                  'Select cameras, time range, and filters on the left to inspect matching results and verified playback here.')}</p>
          </div>}
        </div>
      </div>
    </div>
  </section>;
}

function Workspace({host}:{host:Host}) {
  const [names,share]=useState<Camera[]>([]);
  const [hash,setHash]=useState(location.hash);
  useLayoutEffect(()=>{
    const change=()=>setHash(location.hash);
    window.addEventListener('hashchange',change);
    return ()=>window.removeEventListener('hashchange',change);
  },[]);
  const visual=hash.startsWith('#opsVisual');
  const evidence=hash==='#opsEvidenceWorkspace';
  useLayoutEffect(()=>{
    const section=document.getElementById('opsEvidenceWorkspace');
    if(section)section.hidden=!evidence;
  },[evidence]);
  return <>{evidence && <WorkspaceNav/>}<Panel names={names} share={share} host={host} visual={false} active={!visual && !evidence}/>
    <Panel names={names} share={share} host={host} visual active={visual && !evidence}/></>;
}
export function mountSearchWorkspace() {
  if (location.pathname !== '/ops/search') return;
  const host = document.getElementById('opsSearchWorkspace');
  if (host) createRoot(host).render(<Workspace host={host}/>);
}
