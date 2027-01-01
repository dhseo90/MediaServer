// 파일 용도: 기존 대시보드 진단을 선택한 영역만 보여 주고 직접 링크를 복원한다.
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react';
import { useEnglish } from './skip-link';
import './ops-diagnostics.css';

type Bilingual = readonly [ko: string, en: string];
type Panel = {
  title: Bilingual;
  description: Bilingual;
  ready: 'runtime' | 'incidents' | 'panels' | 'events';
  testId?: boolean;
  direct?: boolean;
};

const summaryTitle: Bilingual = ['운영 수치', 'Operations figures'];
const technicalTitle: Bilingual = ['기술 정보', 'Technical information'];
const panels: Record<string, Panel> = {
  'ops-root-cause': {
    title: ['문제 원인', 'Root causes'],
    description: ['연결, 리소스 정리, 분석 지연과 접근 문제를 점검합니다.', 'Check connections, resource cleanup, analysis delays and access.'],
    ready: 'incidents', direct: true,
  },
  'ops-incident-timeline': {
    title: ['최근 인시던트 흐름', 'Recent incidents'],
    description: ['이벤트, 카메라 상태와 시스템 기록을 출처별로 확인합니다.', 'Review events, camera health and system records by source.'],
    ready: 'incidents', direct: true,
  },
  dashRuntimeTrendSparkline: {
    title: ['런타임 추세', 'Runtime trends'],
    description: ['이 화면에서 새로고침한 시점의 세션, 영상과 분석 수치를 비교합니다.', 'Compare session, stream and analysis figures from refreshes on this page.'],
    ready: 'incidents',
  },
  dashRuntimeRows: {
    title: ['분석 재사용', 'Shared analysis'],
    description: ['영상 발행·송출과 여러 세션에서 공유하는 분석 구성을 확인합니다.', 'Review incoming and outgoing streams and analysis shared across sessions.'],
    ready: 'runtime',
  },
  dashBackpressureRows: {
    title: ['메타데이터 전송', 'Metadata delivery'],
    description: ['영상에 연결된 분석 정보의 전송 채널을 확인합니다.', 'Review the channels that deliver analysis metadata with video.'],
    ready: 'runtime',
  },
  dashCleanupRows: {
    title: ['리소스 정리', 'Resource cleanup'],
    description: ['종료된 연결의 리소스 정리 요청과 완료 수를 확인합니다.', 'Compare requested and completed cleanup after connections end.'],
    ready: 'runtime',
  },
  dashDetailText: {
    title: ['전송 및 재사용 수치', 'Delivery and reuse figures'],
    description: ['송출, 발행, 공유 분석과 전송 연결 수를 확인합니다.', 'Review outgoing and incoming streams, shared analysis and delivery connections.'],
    ready: 'runtime', direct: true,
  },
  'ops-runtime-operations-console': {
    title: ['운영 데이터 점검', 'Runtime diagnostics'],
    description: ['현재 분석의 시나리오, 추적 상태와 관련 이벤트를 확인합니다.', 'Review scenarios, tracking and related events from current analysis.'],
    ready: 'events', testId: true,
  },
  'ops-va-quality-panel': {
    title: ['영상 분석 품질', 'Video analysis quality'],
    description: ['시나리오 진행과 객체 추적 문제를 검색합니다.', 'Search scenario activity and object tracking issues.'],
    ready: 'events', testId: true,
  },
  'ops-command-workspace': {
    title: ['대응 계획', 'Response plans'],
    description: ['대응 계획, 훈련 이력, 현장 확인과 시청자 영향을 검토합니다.', 'Review response plans, drill history, field checks and viewer impact.'],
    ready: 'panels', testId: true,
  },
  'ops-simulation-workspace': {
    title: ['변경 모의 검토', 'Change simulations'],
    description: ['모의 실행 기록과 변경에 따른 영향 및 준비 상태를 확인합니다.', 'Review simulation records, potential impact and readiness.'],
    ready: 'panels', testId: true,
  },
  'ops-site-operations-workspace': {
    title: ['현장 운영 상태', 'Site operations'],
    description: ['현장별 카메라 상태, 대응 절차와 영향을 확인합니다.', 'Review camera health, response procedures and impact by site.'],
    ready: 'panels', testId: true,
  },
  'ops-action-control-workspace': {
    title: ['조치 요청과 승인', 'Action requests and approvals'],
    description: ['요청, 승인, 준비 상태와 검토 중인 조치를 확인합니다.', 'Review requests, approvals, readiness and proposed actions.'],
    ready: 'panels', testId: true,
  },
  'ops-action-outcome-observer': {
    title: ['조치 결과 비교', 'Action outcomes'],
    description: ['조치의 준비 상태와 소스, 이벤트, 시청자에 대한 영향을 비교합니다.', 'Compare action readiness with source, event and viewer impact.'],
    ready: 'panels', testId: true,
  },
  'ops-action-receipt-bundle': {
    title: ['조치 기록과 인계', 'Action records and handoff'],
    description: ['조치 기록, 인계 대상과 비공개 항목을 검토합니다.', 'Review action records, handoff references and redaction.'],
    ready: 'panels', testId: true,
  },
  'ops-field-connector-evidence-package': {
    title: ['현장 연동 확인', 'Field connectivity'],
    description: ['현장 연동을 확인한 자료와 승인 조건을 검토합니다.', 'Review field connectivity evidence and approval conditions.'],
    ready: 'panels', testId: true,
  },
  'ops-default-off-action-explanation': {
    title: ['조치 보조 설명', 'Action guidance'],
    description: ['운영자가 조치 전에 검토할 참고 설명을 확인합니다.', 'Review guidance for operators preparing an action.'],
    ready: 'panels', testId: true,
  },
  'ops-action-execution-deferral-decision': {
    title: ['실행 보류', 'Deferred actions'],
    description: ['카메라 재확인, 공지 발송과 룰 적용이 보류된 상태를 확인합니다.', 'Review deferred camera checks, notices and rule changes.'],
    ready: 'panels', testId: true,
  },
  'ops-field-evidence-bridge-decision': {
    title: ['현장 확인 자료 연결', 'Field evidence review'],
    description: ['현장 확인 자료를 운영 기록에 연결할 조건을 검토합니다.', 'Review conditions for linking field evidence to operations records.'],
    ready: 'panels', testId: true,
  },
  'ops-reid-assist-decision': {
    title: ['객체 재식별 검토', 'Object re-identification'],
    description: ['영상 간 객체 재식별 보조 기능의 적용 조건을 확인합니다.', 'Review conditions for matching objects across video streams.'],
    ready: 'panels', testId: true,
  },
  'ops-site-client-notice-workspace': {
    title: ['현장별 시청자 공지', 'Viewer notices by site'],
    description: ['현장과 시청 그룹별 공지 미리보기와 준비 상태를 확인합니다.', 'Preview notices and review readiness by site and viewer group.'],
    ready: 'panels', testId: true,
  },
  'ops-site-rule-va-what-if-workspace': {
    title: ['현장별 분석 변경 검토', 'Analysis changes by site'],
    description: ['현장별 룰과 분석을 변경했을 때의 영향 및 관련 이벤트를 검토합니다.', 'Review potential effects of changing rules and analysis by site.'],
    ready: 'panels', testId: true,
  },
  'ops-site-field-evidence-attachment-workspace': {
    title: ['현장 자료 첨부 상태', 'Site evidence attachments'],
    description: ['현장과 대응 절차에 연결된 자료 및 확인 조건을 검토합니다.', 'Review materials linked to sites and procedures and their verification conditions.'],
    ready: 'panels', testId: true,
  },
  'ops-site-limited-safe-execution-pilot-workspace': {
    title: ['제한 실행 검토', 'Action pilot review'],
    description: ['제한된 시험 조치의 후보와 승인 조건을 확인합니다.', 'Review proposed pilot actions and approval conditions.'],
    ready: 'panels', testId: true,
  },
  'ops-site-outcome-reconciliation-workspace': {
    title: ['현장 영향 비교', 'Site impact comparison'],
    description: ['현장의 카메라, 이벤트 및 시청자 영향 차이를 비교합니다.', 'Compare changes in cameras, events and viewer impact by site.'],
    ready: 'panels', testId: true,
  },
  'ops-site-export-handoff-bundle-workspace': {
    title: ['현장 결과 인계', 'Site handoff records'],
    description: ['현장 운영의 인계 자료와 비공개 항목 검토를 확인합니다.', 'Review site operations handoff materials and redaction.'],
    ready: 'panels', testId: true,
  },
};

function legacyPane(root: HTMLElement, id: string, panel: Panel) {
  const anchor = panel.testId ? root.querySelector(`[data-testid="${id}"]`) : document.getElementById(id);
  const section = anchor?.closest<HTMLElement>('section');
  return section && root.contains(section) ? section : null;
}

function hashSelection() {
  const fragment = window.location.hash.slice(1);
  const params = new URLSearchParams(fragment);
  if (params.has('incidentQ') || params.has('incidentSource')) return 'ops-incident-timeline';
  // 이전 주소에서 내부 조작 또는 표시 요소에 직접 연결한 경우도 그 영역을 연다.
  let id: string;
  try { id = decodeURIComponent(fragment); } catch { return null; }
  if (id==='configuration' || Object.hasOwn(panels, id)) return id;
  const target = document.getElementById(id);
  const root = document.getElementById('opsDiagnostics');
  if (!target || !root?.contains(target)) return null;
  return Object.entries(panels).find(([key, panel]) => legacyPane(root, key, panel)?.contains(target))?.[0] ?? null;
}

function createSelection(host: HTMLElement) {
  let selected: string | null = hashSelection();
  const listeners = new Set<() => void>();
  function set(next: string | null) {
    if (selected === next) return;
    selected = next;
    if (!next) {
      const root = document.getElementById('opsDiagnostics');
      if (root) root.hidden = true;
      host.dispatchEvent(new Event('vms-dashboard-diagnostic-close'));
    }
    for (const listener of listeners) listener();
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    get: () => selected,
    open: (id = 'summary') => set(id==='configuration' || Object.hasOwn(panels, id) ? id : 'summary'),
    close: () => set(null),
  };
}

const selections = new WeakMap<HTMLElement, ReturnType<typeof createSelection>>();
function selectionFor(host: HTMLElement) {
  let selection = selections.get(host);
  if (!selection) {
    selection = createSelection(host);
    selections.set(host, selection);
  }
  return selection;
}

export function useDiagnostics(host: HTMLElement) {
  const selection = selectionFor(host);
  const current = useSyncExternalStore(selection.subscribe, selection.get);
  useLayoutEffect(() => {
    const onHash = () => {
      const id = hashSelection();
      if (id) selection.open(id);
    };
    const onOpen = (event: Event) => selection.open((event as CustomEvent<string>).detail);
    host.addEventListener('vms-dashboard-diagnostic-open', onOpen);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('pagehide', selection.close);
    window.addEventListener('vms-dashboard-access-ended', selection.close);
    return () => {
      host.removeEventListener('vms-dashboard-diagnostic-open', onOpen);
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('pagehide', selection.close);
      window.removeEventListener('vms-dashboard-access-ended', selection.close);
    };
  }, [host, selection]);
  return { active: current !== null, configuration: current === 'configuration', open: selection.open, close: selection.close };
}

function preparePane(section: HTMLElement, id: string, panel: Panel) {
  if (section.hasAttribute('data-ops-diagnostic-section')) return;
  section.dataset.opsDiagnosticSection = id;
  section.dataset.opsDiagnosticReady = panel.ready;
  const heading = section.firstElementChild!;
  heading.classList.add('ops-diagnostic-heading');
  const title = heading.querySelector('h3')!;
  title.id = `ops-diagnostic-title-${id}`;
  section.setAttribute('aria-labelledby', title.id);
  if (!heading.querySelector('p')) title.after(document.createElement('p'));
  title.setAttribute('data-i18n-skip', '');
  heading.querySelector('p')?.setAttribute('data-i18n-skip', '');

  const content = document.createElement('div');
  content.dataset.opsDiagnosticContent = '';
  content.append(...Array.from(section.childNodes).filter(node => node !== heading));
  const loading = document.createElement('p');
  loading.dataset.opsDiagnosticLoading = '';
  loading.setAttribute('role', 'status');
  const unavailable = document.createElement('p');
  unavailable.dataset.opsDiagnosticUnavailable = '';
  unavailable.setAttribute('role', 'status');
  section.append(loading, unavailable, content);
  if (panel.direct) return;

  const details = document.createElement('details');
  details.dataset.opsDiagnosticTechnical = '';
  const summary = document.createElement('summary');
  summary.setAttribute('data-i18n-skip', '');
  details.append(summary);
  const trend = id === 'dashRuntimeTrendSparkline' ? document.getElementById(id) : null;
  const technicalNodes = Array.from(content.childNodes).filter(node => node !== trend);
  details.append(...technicalNodes);
  content.append(details);
}

function localizeControls(section: HTMLElement, english: boolean) {
  const index = english ? 1 : 0;
  const trend = section.querySelector('#dashRuntimeTrendSparkline');
  if (trend) {
    trend.setAttribute('role', 'img');
    trend.setAttribute('aria-label', ['이 화면의 런타임 추세', 'Runtime trend for this page'][index]);
    trend.setAttribute('data-i18n-skip', '');
  }
  const stats: [string, Bilingual][] = [
    ['dashEgressCount', ['송출', 'Outgoing streams']],
    ['dashPublishCount', ['발행', 'Incoming streams']],
    ['dashReuseGroupCount', ['재사용 그룹', 'Shared analysis groups']],
    ['dashMetadataChannelCount', ['메타데이터 채널', 'Metadata channels']],
    ['dashSseClientCount', ['서버 이벤트 연결', 'Server-sent event connections']],
    ['dashWsClientCount', ['웹소켓 연결', 'WebSocket connections']],
  ];
  for (const [id, labels] of stats) {
    const label = section.querySelector(`#${id}`)?.previousElementSibling;
    if (label) {
      label.setAttribute('data-i18n-skip', '');
      label.textContent = labels[index];
    }
  }
  const search = section.querySelector<HTMLInputElement>('#dashIncidentTimelineSearch');
  if (search) {
    const label = search.closest('label')?.firstChild;
    if (label) label.nodeValue = ['인시던트 검색 ', 'Search incidents '][index];
    search.placeholder = ['제목, 출처 또는 식별자', 'Title, source or identifier'][index];
  }
  const source = section.querySelector<HTMLSelectElement>('#dashIncidentTimelineSource');
  if (source) {
    const label = source.closest('label')?.firstChild;
    const labels = ['출처', 'Source'];
    if (label) label.nodeValue = labels[index] + ' ';
    source.setAttribute('aria-label', labels[index]);
    const options: Record<string, Bilingual> = {
      '': ['전체 출처', 'All sources'],
      'root-cause': ['문제 원인', 'Root causes'],
      'event-record': ['이벤트 기록', 'Event records'],
      'source-health': ['카메라 상태', 'Camera health'],
      'rule-warning': ['룰 경고', 'Rule warnings'],
      'runtime-status': ['런타임 상태', 'Runtime status'],
      'log-tail': ['최근 로그', 'Recent logs'],
    };
    for (const option of Array.from(source.options)) option.textContent = options[option.value]?.[index] ?? option.textContent;
  }
  const share = section.querySelector('#dashIncidentTimelineShare');
  if (share) {
    share.textContent = ['링크 복사', 'Copy link'][index];
    const label = ['현재 인시던트 필터 링크 복사', 'Copy link to these incident filters'][index];
    share.setAttribute('title', label);
    share.setAttribute('aria-label', label);
  }
  const quality = section.querySelector<HTMLInputElement>('#dashVaQualityFilterInput');
  if (quality) {
    quality.placeholder = ['시나리오, 룰, 트랙, 단계, 문제', 'Scenario, rule, track, step or issue'][index];
    quality.setAttribute('aria-label', ['영상 분석 품질 검색', 'Search video analysis quality'][index]);
  }
}

export function DiagnosticSections({ host, children }: { host: HTMLElement; children: ReactNode }) {
  const selection = selectionFor(host);
  const selected = useSyncExternalStore(selection.subscribe, selection.get);
  const english = useEnglish();
  const lang = english ? 1 : 0;

  useLayoutEffect(() => {
    const root = document.getElementById('opsDiagnostics');
    if (!root) return;
    for (const [id, panel] of Object.entries(panels)) {
      const section = legacyPane(root, id, panel);
      if (!section) continue;
      preparePane(section, id, panel);
      section.hidden = selected !== id;
      if (section.hidden) section.querySelectorAll('details[open]').forEach(node => node.removeAttribute('open'));
    }
    root.hidden = !selected || selected === 'summary' || selected === 'configuration';
    if (selected === 'ops-root-cause' || selected === 'ops-incident-timeline') {
      const section = document.getElementById(selected);
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: 'nearest' });
    }
    return () => { root.hidden = true; };
  }, [selected]);

  useLayoutEffect(() => {
    const root = document.getElementById('opsDiagnostics');
    if (!root) return;
    for (const [id, panel] of Object.entries(panels)) {
      const section = legacyPane(root, id, panel);
      if (!section) continue;
      const heading = section.querySelector('.ops-diagnostic-heading')!;
      heading.querySelector('h3')!.textContent = panel.title[lang];
      heading.querySelector('p')!.textContent = panel.description[lang];
      const loading = section.querySelector('[data-ops-diagnostic-loading]')!;
      const unavailable = section.querySelector('[data-ops-diagnostic-unavailable]')!;
      loading.textContent = ['진단 자료를 불러오는 중입니다.', 'Loading diagnostics.'][lang];
      unavailable.textContent = ['진단 자료를 확인할 수 없습니다. 새로고침으로 다시 시도하세요.', 'Diagnostics are unavailable. Refresh to try again.'][lang];
      loading.setAttribute('data-i18n-skip', '');
      unavailable.setAttribute('data-i18n-skip', '');
      const summary = section.querySelector(':scope > [data-ops-diagnostic-content] > details > summary');
      if (summary) summary.textContent = technicalTitle[lang];
      localizeControls(section, english);
    }
  }, [english, lang]);

  return <div className="ops-diagnostic-navigation">
    <label htmlFor="opsDiagnosticSection">{['진단 영역', 'Diagnostic section'][lang]}</label>
    <select id="opsDiagnosticSection" value={selected ?? 'summary'} onChange={event => selection.open(event.target.value)}>
      <option value="summary">{summaryTitle[lang]}</option>
      <option value="configuration">{['운영 구성', 'Configuration'][lang]}</option>
      {Object.entries(panels).map(([id, panel]) => <option key={id} value={id}>{panel.title[lang]}</option>)}
    </select>
    <div className="ops-diagnostic-summary" hidden={selected !== 'summary' && selected !== 'configuration'}>{children}</div>
  </div>;
}
