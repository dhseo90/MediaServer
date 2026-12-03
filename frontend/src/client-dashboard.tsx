// 파일 용도: 허용 채널의 선택·재조회와 대시보드 비교, 기존 이벤트 상세 이동을 관리한다.
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { Presets, type PresetConfig } from './client-presets';
import { eligibleViews, projectSummary, viewerText, type Page, type Summary, type View } from './client-dashboard-data';
import './client-dashboard.css';

type Comparison = {view: View; ok: boolean; payload?: Summary};
type Renderer = {
  renderDashboard: (host: HTMLElement, payload: Summary, assigned: View) => (items: Comparison[]) => void;
  renderEventPage: (host: HTMLElement, payload: Summary) => void;
  loadPresets: (display: typeof viewerText) => void;
  presets: () => PresetConfig;
  save: (config: PresetConfig | null) => void;
};
type State = {views: View[]; hasEvents?: boolean; selected?: View; payload?: Summary; status: 'loading' | 'empty' | 'missing' | 'failed' | 'ready'};

class SignedOut extends Error {}

async function read(path: string, signal: AbortSignal) {
  const response = await fetch(path, {signal, cache: 'no-store'});
  if (response.status === 401 || response.redirected) throw new SignedOut();
  if (!response.ok) throw new Error('Unavailable');
  return response.json();
}

async function readSummary(view: View, page: Page, signal: AbortSignal) {
  const resource = page === 'events' ? 'events?limit=20' : 'dashboard';
  const data = await read('/client/api/views/' + encodeURIComponent(view.viewId) + '/' + resource, signal);
  return projectSummary(data, view, page);
}

function Detail({renderer, page, selected, payload, views, signedOut}: {
  renderer: Renderer; page: Page; selected: View; payload: Summary; views: View[]; signedOut: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [editor, setEditor] = useState<HTMLElement | null>(null);
  const [failed, setFailed] = useState(false);
  const english = useEnglish();
  useLayoutEffect(() => {
    const target = host.current!;
    const controller = new AbortController();
    const {signal} = controller;
    try {
      if (page === 'events') renderer.renderEventPage(target, payload);
      else {
        const update = renderer.renderDashboard(target, payload, selected);
        setEditor(target.querySelector<HTMLElement>('#clientDashboardPresetConfigInput'));
        const peers = views.filter(view => view.viewId !== selected.viewId).slice(0, 5);
        const items: Comparison[] = [{view: selected, ok: true, payload}];
        update(items);
        peers.forEach(async view => {
          let item: Comparison;
          try {
            item = {view, ok: true, payload: await readSummary(view, page, signal)};
          } catch (error) {
            if (signal.aborted) return;
            if (error instanceof SignedOut) return signedOut();
            item = {view, ok: false};
          }
          if (signal.aborted) return;
          items.push(item);
          update(items);
        });
      }
    } catch {
      setFailed(true);
    }
    return () => {
      controller.abort();
      target.replaceChildren();
    };
  }, [renderer, page, selected, payload, views, signedOut]);
  if (failed) return <p role="alert">{english ? 'Could not display this channel.' : '채널을 표시하지 못했습니다.'}</p>;
  return <><div ref={host} />{editor && createPortal(<Presets initial={renderer.presets()} save={renderer.save} />, editor)}</>;
}

function Workspace({renderer, page, detail, refresh}: {
  renderer: Renderer; page: Page; detail: HTMLElement; refresh: HTMLElement;
}) {
  const english = useEnglish();
  const t = (ko: string, en: string) => english ? en : ko;
  const preview = document.body.dataset.clientPreview === 'true';
  const [state, setState] = useState<State>({views: [], status: 'loading'});
  const signedOut = useCallback(() => setState({views: [], status: 'failed'}), []);
  useLayoutEffect(() => {
    let request: AbortController | undefined;
    function clear() {
      request?.abort();
      setState({views: [], status: 'loading'});
    }
    async function load() {
      clear();
      request = new AbortController();
      const {signal} = request;
      const wanted = new URLSearchParams(location.hash.slice(1)).get('view');
      let views: View[] = [];
      let selected: View | undefined;
      let hasEvents = false;
      const restoreFocus = document.activeElement?.closest('#views .view, [data-compare-results] a');
      try {
        const list = await read('/client/api/views', signal);
        if (signal.aborted) return;
        views = eligibleViews(list, page);
        hasEvents = page === 'dashboard' && eligibleViews(list, 'events').length > 0;
        selected = wanted ? views.find(view => view.viewId === wanted) : views[0];
        if (!selected) {
          setState({views, hasEvents, status: views.length ? 'missing' : 'empty'});
          return;
        }
        setState({views, hasEvents, selected, status: 'loading'});
        const payload = await readSummary(selected, page, signal);
        if (signal.aborted) return;
        setState({views, hasEvents, selected, payload, status: 'ready'});
        if (restoreFocus && document.activeElement === document.body) {
          detail.tabIndex = -1;
          detail.focus();
        }
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof SignedOut) signedOut();
        else setState({views, hasEvents, selected, status: 'failed'});
      }
    }
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void load(); };
    const leave = () => flushSync(clear);
    refresh.addEventListener('click', load);
    window.addEventListener('hashchange', load);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', restore);
    void load();
    return () => {
      request?.abort();
      refresh.removeEventListener('click', load);
      window.removeEventListener('hashchange', load);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', restore);
    };
  }, [page, refresh, signedOut, detail]);
  const {views, selected, payload, status} = state;
  const message = {
    loading: t('현장 상태 불러오는 중', 'Loading channel status…'),
    empty: page === 'events' ? t('이벤트 채널이 없습니다', 'No event channels available.') : t('대시보드 채널이 없습니다', 'No dashboard channels available.'),
    missing: t('선택한 채널을 사용할 수 없습니다. 다른 채널을 선택하세요.', 'This channel is unavailable. Select another channel.'),
    failed: t('상태를 불러오지 못했습니다. 권한과 연결을 확인하고 새로고침하세요.', 'Could not load this channel. Check access and connectivity, then refresh.'),
    ready: '',
  }[status];
  return <>
    {views.map(view => <button key={view.viewId} className={'view' + (selected === view ? ' active' : '')}
      data-view-id={view.viewId} aria-pressed={selected === view} type="button" onClick={() => {
        const hash = '#' + new URLSearchParams({view: view.viewId});
        if (location.hash === hash) refresh.click();
        else location.hash = hash;
      }}>
      <strong data-i18n-skip="">{view.displayName || view.viewId}</strong>
      <span className="meta" data-i18n-skip="">
        {view.showDashboard && <span className="chip">{t('대시보드', 'Dashboard')}</span>}
        {view.showEvents && <span className="chip">{t('이벤트', 'Events')}</span>}
        <span className="chip">{t('최대', 'Up to')} {Math.min(preview ? 9 : 4, view.maxTiles || 1)}</span>
      </span>
    </button>)}
    {state.hasEvents && <a data-i18n-skip="" href="/client/events">{t('이벤트 채널 보기', 'Browse event channels')}</a>}
    <a className="client-access-link" data-i18n-skip="" href={preview ? '/ops/sources' : '/client/request-access'}>
      {preview ? t('채널 관리', 'Manage channels') : t('접근 요청', 'Request access')}
    </a>
    {createPortal(selected && payload
      ? <Detail key={selected.viewId} {...{renderer, page, selected, payload, views, signedOut}} />
      : <p className="empty" data-i18n-skip="" role={status === 'failed' || status === 'missing' ? 'alert' : 'status'}>{message}</p>, detail)}
  </>;
}

export function mountClientDashboard() {
  const page = document.body.dataset.clientActive;
  if (page !== 'dashboard' && page !== 'events') return;
  const host = document.querySelector<HTMLElement>('#views');
  const detail = document.querySelector<HTMLElement>('#detail');
  const refresh = document.querySelector<HTMLElement>('#refresh');
  const renderer = (window as Window & {clientSummary?: Renderer}).clientSummary;
  if (!host || !detail || !refresh || !renderer) return;
  renderer.loadPresets(viewerText);
  detail.replaceChildren();
  createRoot(host).render(<Workspace {...{renderer, page, detail, refresh}} />);
}
