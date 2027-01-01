// 파일 용도: 운영 홈과 대시보드의 응답별 가용 수치와 진단 이동을 표시한다.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useEnglish } from './skip-link';
import { object, project, type Counts, type Source } from './ops-summary-data';
import './ops-summary.css';
import {useDiagnostics,DiagnosticSections} from './ops-diagnostics';
import {OverviewPage} from './ops-overview';

type Snapshot = Partial<Record<Source, Counts | 'denied' | 'failed'>>;
type Diagnostics = 'loading' | 'ready' | 'failed';

function useSummary(host: HTMLElement, dashboard: boolean) {
  const [snapshot, setSnapshot] = useState<Snapshot>({});
  const [diagnostics, setDiagnostics] = useState<Diagnostics>('loading');
  useEffect(() => {
    let current: AbortController | undefined;
    function refresh() {
      current?.abort();
      current = new AbortController();
      const { signal } = current;
      setSnapshot({});
      setDiagnostics('loading');
      function report(status: Diagnostics) {
        if (!signal.aborted) setDiagnostics(status);
      }
      async function load(source: Source, url: string) {
        function publish(result: Snapshot[Source]) {
          if (!signal.aborted) setSnapshot(previous => ({ ...previous, [source]: result }));
        }
        try {
          const response = await fetch(url, { signal, cache: 'no-store', credentials: 'same-origin' });
          if (signal.aborted) return null;
          if (response.status === 401 || (response.redirected && new URL(response.url).pathname === '/login')) {
            current?.abort();
            setSnapshot({});
            setDiagnostics('failed');
            window.location.replace('/login');
            return null;
          }
          if (dashboard && response.status === 403 && ['events','health','runtime'].includes(source)) {
            window.dispatchEvent(new Event('vms-dashboard-access-ended'));
            return null;
          }
          if (!response.ok || response.redirected) {
            publish(response.status === 403 ? 'denied' : 'failed');
            return null;
          }
          const data = object(await response.json());
          if (data.ok === false || data.error) throw new Error();
          const counts = project(source, data);
          publish(counts);
          const values = Object.values(counts);
          return values.length && values.every(value => value !== undefined) ? data : null;
        } catch {
          publish('failed');
          return null;
        }
      }
      if (dashboard) {
        // 기존 진단은 추세 표본과 인시던트 필터를 소유한다.
        host.dispatchEvent(new CustomEvent('vms-dashboard-load', { detail: {
          signal, load, ready: () => report('ready'), failed: () => report('failed'),
        }}));
      } else {
        void load('sources', '/ops/api/sources');
        void load('catalog', '/ops/api/rules/catalog');
        void load('users', '/ops/api/users');
        void load('runtime', '/ops/api/runtime/status');
      }
    }
    const button = document.getElementById('opsDashboardRefresh');
    const leave = () => current?.abort();
    const restore = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    button?.addEventListener('click', refresh);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', restore);
    refresh();
    return () => {
      leave();
      button?.removeEventListener('click', refresh);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', restore);
    };
  }, [host, dashboard]);
  return { snapshot, diagnostics };
}

function Summary({ host, jump, dashboard }: { host: HTMLElement; dashboard:boolean; jump:(id:string)=>void }) {
  const { snapshot, diagnostics } = useSummary(host, dashboard);
  const english = useEnglish();
  const t = (ko: string, en: string) => english ? en : ko;
  function value(source: Source, key: string) {
    const result = snapshot[source];
    return typeof result === 'object' ? result[key] : undefined;
  }
  function display(source: Source, key: string) {
    if (!snapshot[source]) return t('조회 중', 'Loading');
    if (snapshot[source] === 'denied') return t('권한 없음', 'Access denied');
    return value(source, key) ?? t('확인 불가', 'Unavailable');
  }
  function metric(id: string, label: string, source: Source, key: string) {
    const result = display(source, key);
    return <div><dt>{label}</dt><dd id={id} className={typeof result === 'number' ? undefined : 'vms-missing'}>{result}</dd></div>;
  }
  const required: [Source, string][] = [['runtime', 'sessions'], ['runtime', 'streams'], ['runtime', 'taps']];
  if (dashboard) required.push(['runtime', 'published'], ['health', 'total'], ['events', 'events']);
  else required.push(['runtime', 'stale'], ['sources', 'channels'], ['catalog', 'va'], ['catalog', 'rules'], ['users', 'users']);
  const available = required.filter(([source, key]) => value(source, key) !== undefined).length;
  const pending = required.some(([source]) => !snapshot[source]);
  const phase = pending ? 'loading' : available === required.length ? 'ready' : available ? 'partial' : 'unavailable';
  const status = {
    loading: t('운영 현황을 불러오는 중입니다.', 'Loading operations data.'),
    ready: t('운영 현황을 갱신했습니다.', 'Operations data refreshed.'),
    partial: t('일부 항목만 확인했습니다. 새로고침으로 다시 확인하세요.', 'Some figures are unavailable. Refresh to try again.'),
    unavailable: t('현황을 확인할 수 없습니다. 새로고침으로 다시 시도하세요.', 'Operations data is unavailable. Refresh to try again.'),
  };
  const total = value('health', 'total');
  const prefix = dashboard ? 'dash' : 'home';
  const runtime = <section>
    <h3>{t('런타임', 'Runtime')}</h3>
    <dl>
      {metric(prefix + 'ActiveSessions', t('활성 세션', 'Active sessions'), 'runtime', 'sessions')}
      {metric(prefix + 'ActiveStreams', t('활성 스트림', 'Active streams'), 'runtime', 'streams')}
      {metric(dashboard ? 'dashActiveTaps' : 'homeAnalysisTaps', t('분석 탭', 'Analysis taps'), 'runtime', 'taps')}
      {dashboard ? metric('dashPublishSources', t('WHIP 소스', 'WHIP sources'), 'runtime', 'published') :
        metric('homeStaleTaps', t('5초 초과 지연 탭', 'Taps delayed over 5 s'), 'runtime', 'stale')}
    </dl>
  </section>;
  return <div className="vms-summary" data-state={phase} data-diagnostics={diagnostics}>
    <div className="vms-summary-grid">
      {!dashboard && <section>
        <h3>{t('운영 구성', 'Configuration')}</h3>
        <dl>
          {metric('homeChannelCount', t('등록 채널', 'Channels'), 'sources', 'channels')}
          {metric('homeVaRuleCount', t('VA 룰', 'VA rules'), 'catalog', 'va')}
          {metric('homeEventRuleCount', t('이벤트 룰', 'Event rules'), 'catalog', 'rules')}
          {metric('homeUserCount', t('사용자', 'Users'), 'users', 'users')}
        </dl>
        {value('sources', 'channels') === 0 && <p>{t('등록된 채널이 없습니다.', 'No registered channels.')}</p>}
      </section>}
      {runtime}
      {dashboard && <section id="dashHealthBadges" data-event-semantic-publish-source-count={value('runtime', 'published')}
        data-event-semantic-source-health-count={total}>
        <h3>{t('소스와 이벤트', 'Sources and events')}</h3>
        <dl>
          <div><dt>{t('라이브 소스', 'Live sources')}</dt><dd className={total === undefined ? 'vms-missing' : undefined}>
            {total === undefined ? display('health', 'total') : value('health', 'live') + '/' + total}</dd></div>
          {metric('dashStaleSources', t('지연', 'Stale'), 'health', 'stale')}
          {metric('dashOfflineSources', t('미수신 (대기 포함)', 'Offline (includes idle)'), 'health', 'offline')}
          {metric('dashRecentEvents', t('최근 이벤트 (최대 5건)', 'Recent events (up to 5)'), 'events', 'events')}
        </dl>
        {total === 0 && <p>{t('상태를 표시할 소스가 없습니다.', 'No sources to report.')}</p>}
        {value('events', 'events') === 0 && <p>{t('최근 이벤트가 없습니다.', 'No recent events.')}</p>}
      </section>}
    </div>
    <div className="vms-summary-actions">
      <p role="status" id={dashboard ? 'dashHealthText' : 'homeRuntimeText'}>{status[phase]}
        {dashboard && diagnostics !== 'ready' && ' ' + (diagnostics === 'failed' ?
          t('원인과 인시던트 분석에 필요한 자료가 부족합니다.', 'Root causes and the incident timeline need more data.') :
          t('상세 진단 준비 중입니다.', 'Loading diagnostics.'))}</p>
      {!dashboard && <a href="/ops/dashboard">{t('운영 대시보드', 'Ops dashboard')}</a>}
      {dashboard && diagnostics === 'ready' && <>
        <button type="button" onClick={() => jump('ops-root-cause')}>{t('문제 원인', 'Root causes')}</button>
        <button type="button" onClick={() => jump('ops-incident-timeline')}>{t('인시던트 흐름', 'Incident timeline')}</button>
      </>}
      <a href="/ops/events">{t('이벤트 진단', 'Event diagnostics')}</a>
    </div>
  </div>;
}

function Dashboard({host}:{host:HTMLElement}){
  const home=host.dataset.vmsOpsSummary==='home';
  const {active,configuration,open,close}=useDiagnostics(host);
  const [expired,setExpired]=useState(false);
  const en=useEnglish();
  useEffect(()=>{
    const retire=()=>{
      document.getElementById('opsDiagnostics')?.replaceChildren();
      setExpired(true);
    };
    window.addEventListener('vms-dashboard-access-ended',retire);
    return ()=>window.removeEventListener('vms-dashboard-access-ended',retire);
  },[]);
  if(expired)return <p data-attention="" className="overview-message" role="alert">
    {en?'Access changed or could not be verified. ':'접근 권한이 변경되었거나 확인할 수 없습니다. '}
    <a href={location.pathname}>{en?'Reopen':'다시 열기'}</a>
  </p>;
  return <OverviewPage home={home} diagnostics={!home && active} onToggle={()=>active?close():open()}>
    {active && <DiagnosticSections host={host}><Summary key={String(configuration)} host={host} dashboard={!configuration} jump={open}/></DiagnosticSections>}
  </OverviewPage>;
}

export function mountOpsSummary() {
  const host = document.querySelector<HTMLElement>('[data-vms-ops-summary]');
  if (host) createRoot(host).render(<Dashboard host={host}/>);
}
