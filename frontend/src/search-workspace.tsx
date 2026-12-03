// 파일 용도: 두 검색의 입력과 조회 수명을 분리하고 선택한 결과를 원본 재생과 증거 보존에 연결한다.
import { useLayoutEffect, useRef, useState } from 'react';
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
type Notice = keyof typeof notices | Label;
const prefix = (visual: boolean) => visual ? 'opsVisual' : 'opsSearch';

function Panel({ visual, host }: { visual: boolean; host: Host }) {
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
    for (const name of ['start','end']) (fields.namedItem(name) as HTMLInputElement).value = String(values.get(name));
    target.dispatchEvent(new CustomEvent('input', { bubbles: true, detail: 'copy' }));
    window.dispatchEvent(new Event('search-selection'));
    setCopyError(false);
    channels.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  };

  const message: Label = typeof notice === 'string' ? notices[notice] : notice;
  const coverage = available?.coverage?.(t);
  const title = visual ? t('장면 검색', 'Scene search') : t('구조화 검색', 'Metadata search');
  const number = listing?.cursors.length ?? 1;
  const state = listing ? 'ready' : typeof notice === 'string' ? notice : 'error';
  return <section className="section-card search-panel" data-testid={visual ? 'ops-visual-search' : 'ops-recording-search'}
    aria-labelledby={id('Title')}>
    <div className="search-bar">
      <h2 id={id('Title')} tabIndex={-1}>{title}</h2>
      <a href={'#' + prefix(!visual) + 'Title'}>{visual ? t('구조화 검색으로', 'Go to metadata search') : t('장면 검색으로', 'Go to scene search')}</a>
    </div>
    <p>{visual ? t('한국어 또는 영어로 장면을 설명하세요. 대표 프레임과 원본이 확인된 이벤트 스냅샷을 유사도순으로 표시합니다. 점수만으로 사건 발생을 판단할 수 없습니다.',
      'Describe the scene in Korean or English. Sample frames and verified event snapshots are ranked by similarity. Review the footage to confirm an incident.')
      : t('녹화와 저장된 관측을 검색합니다. 같은 조건의 값은 쉼표로 구분하세요. 서로 다른 조건은 모두 충족해야 합니다.',
        'Search recordings and stored observations. Separate alternatives with commas. Results must match every filter group.')}</p>
    <form id={id('Form')} ref={form} onSubmit={event => { event.preventDefault(); void load(); }}
      onInput={event => {
        const copied = event.nativeEvent instanceof CustomEvent && event.nativeEvent.detail === 'copy';
        if (copied || event.target instanceof HTMLSelectElement) setSelected(new FormData(event.currentTarget).getAll('channels').map(String));
        reset(copied ? 'copied' : 'changed');
      }} onChange={() => reset('changed')}>
      <div className="search-fields">
        <label>{t('카메라', 'Cameras')}
          <select multiple required size={3} name="channels" id={id('Channels')} aria-describedby={id('ChannelHelp')}
            value={selected} onChange={event => setSelected(Array.from(event.target.selectedOptions, o => o.value))}>
            {available?.options.map(o => <option key={o.id} value={o.id}>{o.name && o.name !== o.id ? o.name + ' · ' : ''}{o.id}</option>)}
          </select>
        </label>
        <label>{t('시작 · 현지 시간', 'Start · local time')}<input name="start" type="datetime-local" required={!visual}
          id={id('Start')} defaultValue={visual ? '' : local(now - 3600000)} /></label>
        <label>{t('종료 · 현지 시간', 'End · local time')}<input name="end" type="datetime-local" required={!visual}
          id={id('End')} defaultValue={visual ? '' : local(now)} /></label>
      </div>
      <p id={id('ChannelHelp')}>{t('카메라 1~32개 · 시작 포함, 종료 제외 · 적용 시간은 UTC로 표시합니다.',
        'Select 1–32 cameras. The start is inclusive and the end exclusive. Applied times are shown in UTC.')} {visual ?
        t('시간은 둘 다 비울 수 있습니다. 기간을 지정하면 시각이 확인된 표본만 검색합니다.', 'Leave both times blank for all samples. A time range excludes samples with unknown times.') :
        t('최대 31일입니다.', 'Maximum 31 days.')}</p>
      <div className="search-fields">
        {visual ? <>
          <label className="search-description">{t('장면 설명', 'Scene description')}
            <input id={id('Text')} name="text" required maxLength={16384} placeholder={t('공원에서 공을 가지고 노는 사람', 'A person playing ball in a park')} /></label>
          <label>{t('최소 유사도', 'Minimum similarity')}<input id={id('Threshold')} name="threshold" type="number" min="-1" max="1" step="0.01" defaultValue="-1" required /></label>
        </> : keys.map(key => <label key={key}>{t(...filters[key])}
          <input name={key} id={id(key[0].toUpperCase() + key.slice(1))} placeholder={key === 'behaviour' ? 'event:Intrusion, scenario:loitering' : key === 'object' ? 'person, car' : undefined} />
        </label>)}
        <label>{visual ? t('최대 결과 수', 'Result limit') : t('페이지당 결과', 'Results per page')}
          <select name="limit" id={id('Limit')} defaultValue={visual ? '20' : '50'}>
            {(visual ? [10,20,50] : [20,50,100,200]).map(n => <option key={n}>{n}</option>)}
          </select></label>
        {!visual && <label className="search-check"><input type="checkbox" name="unplaced" id={id('Unplaced')} />
          {t('시각 미확인 자료 포함', 'Include unknown times')}</label>}
      </div>
      {visual && <p>{t('본문 최대 63토큰입니다. 설명 속 시간과 카메라는 필터에 자동 적용되지 않습니다. 표본 사이의 장면과 미지원 파일은 빠질 수 있습니다.',
        'Up to 63 body tokens. Set camera and time filters separately. Scenes between samples and unsupported files may be missed.')}</p>}
      <div className="search-bar">
        <button type="submit" id={id('Submit')} disabled={busy || refreshing || !available?.enabled || !!statusError}>{title}</button>
        <button type="button" className="button-secondary" id={id('Cancel')} disabled={!busy} onClick={() => reset('cancelled')}>{t('검색 취소', 'Cancel search')}</button>
        <button type="button" className="button-secondary" id={id(visual ? 'ToSearch' : 'ToVisual')} onClick={copy}>
          {visual ? t('카메라·시간을 구조화 검색에 복사', 'Copy cameras and times to metadata search') : t('카메라·시간을 장면 검색에 복사', 'Copy cameras and times to scene search')}
        </button>
        <button type="button" className="button-secondary" id={id('Refresh')} onClick={refresh}>
          {visual ? t('색인 상태 새로고침', 'Refresh index status') : t('카메라 새로고침', 'Refresh cameras')}
        </button>
      </div>
    </form>
    {copyError && <p role="alert">{t('양쪽에서 사용할 카메라와 31일 이내의 시작·종료 시간이 필요합니다.',
      'Copy requires cameras available in both searches and a start and end within 31 days.')}</p>}
    {refreshing && <p role="status">{t('조회 범위를 확인하고 있습니다.', 'Checking available scope…')}</p>}
    {statusError && <p role="alert">{t(...statusError)}</p>}
    {!refreshing && !statusError && available && !available.options.length && <p>{t('선택 가능한 카메라가 없습니다.', 'No cameras available.')}</p>}
    {visual && !refreshing && !statusError && coverage && <details className="search-index"><summary>{t('현재 색인', 'Current index')} · {coverage?.split('\n')[0]}</summary>
      <p id={id('Coverage')}>{coverage}</p></details>}
    <p id={id('Status')} role={state === 'error' ? 'alert' : 'status'} data-state={state} data-search-denied={notice === denied ? '' : undefined}>
      <span>{listing ? listing.status(t) : t(...message)}</span>
    </p>
    <p className="search-applied" id={id('Applied')}>{listing?.applied(t)}</p>
    {visual && listing?.used && <details className="search-index" open><summary>{t('이 검색이 사용한 색인', 'Index used for these results')}</summary>
      <p id={id('UsedIndex')}>{listing.used(t)}</p></details>}
    {!visual && <div className="search-bar search-pages">
      <button type="button" className="button-secondary" id={id('Prev')} disabled={refreshing || !!statusError || !listing || number < 2}
        onClick={() => listing && void load(listing.cursors.slice(0, -1))}>
        {number === 2 ? t('첫 페이지 다시 조회', 'Reload first page') : t('이전 페이지', 'Previous page')}</button>
      <span>{t('페이지', 'Page')} <strong id={id('Page')}>{number}</strong></span>
      <button type="button" className="button-secondary" id={id('Next')} disabled={refreshing || !!statusError || !listing?.next}
        onClick={() => listing?.next && void load([...listing.cursors, listing.next])}>{t('다음 페이지', 'Next page')}</button>
    </div>}
    <div id={id('Rows')} data-search-results={visual ? 'visual' : 'structured'}>
      {listing && <Results batch={listing.batch} visual={visual} />}
    </div>
  </section>;
}

export function mountSearchWorkspace() {
  if (location.pathname !== '/ops/search') return;
  const host = document.getElementById('opsSearchWorkspace');
  if (host) createRoot(host).render(<><Panel host={host} visual={false} /><Panel host={host} visual /></>);
}
