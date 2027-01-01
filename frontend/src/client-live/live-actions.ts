// 파일 용도: 라이브 레이아웃 쓰기를 요청 순서대로 처리하고 허용된 채널 자료로 복사 문구를 만든다.
import {buildViewerSummaryCards, formatEventTime, humanizeViewerSummaryText, resolveClientEventTimestamp,
  safeViewerText, type ClientEventsPayload} from './live-types.ts';

export function createLayoutSaveQueue<T, R>(write: (value: T) => Promise<R>) {
  let tail = Promise.resolve();
  let latest = 0;
  return async (value: T) => {
    const id = ++latest;
    const work = tail.then(() => write(value));
    tail = work.then(() => {}, () => {});
    try {
      const saved = await work;
      return {current: id === latest, value: saved, ok: true} as const;
    } catch {
      return {current: id === latest, ok: false} as const;
    }
  };
}

export function liveCopyText(kind: 'status' | 'events', payload: ClientEventsPayload | null, en: boolean): string {
  const t = (ko: string, english: string) => en ? english : ko;
  const none = t('미제공', 'Unavailable');
  const label = (value?: string) => humanizeViewerSummaryText(safeViewerText(value, none), en);
  const count = (value?: number, unit = '') => Number.isFinite(value) ? String(value) + unit : none;
  const {view, health = {}, analysis = {}, connection = {}, events = {}} = payload ?? {};
  const recent = events.recent ?? [];
  const types = events.countsByType ?? [];
  const lines: string[] = [];
  const add = (ko: string, english: string, value: string) => lines.push(t(ko, english) + ': ' + value);
  if (kind === 'status') {
    let field = t('정상 관제 중', 'Operating normally');
    if (events.warning) field = t('현장 확인 필요', 'Check the site');
    else if (health.status === 'live' && ['stale', 'warning'].includes(health.metadataStatus ?? '')) field = t('메타데이터 지연', 'Delayed metadata');
    else if (health.warningLevel === 'warning' || ['offline','disconnected','stale','warning'].includes(health.status ?? '')) field = t('영상 상태 확인', 'Check video');
    else if (health.warningLevel === 'info' || health.status === 'connecting') field = t('신호 확인 중', 'Checking signal');
    else if (health.status !== 'live') field = t('신호 미제공', 'Signal unavailable');
    add('채널', 'Channel', safeViewerText(view?.displayName || view?.viewId, none));
    add('현장 상태', 'Site status', field);
    const active = analysis.activeEventCount ?? 0;
    const incident = active > 0 || recent.length > 0 || events.warning;
    add('인시던트', 'Incident', events.provided === false || !payload?.events ? none : events.warning
      ? t('확인 필요','Review needed') : incident ? t('최근 이벤트 있음','Recent events') : field);
    add('인시던트 근거', 'Incident details', events.provided === false || !payload?.events ? none : incident
      ? [label(recent[0]?.eventType || types[0]?.eventType), active ? t('활성','Active') : t('최근','Recent'), active || recent.length].join(' · ') : field);
    add('상태 요약', 'Health', label(health.summary || health.status));
    add('연결', 'Connection', label(health.connectionStatus || health.status));
    add('영상', 'Video', label(health.videoFrameStatus || health.status));
    add('메타데이터', 'Metadata', label(health.metadataStatus));
    add('메타데이터 지연', 'Metadata age', count(health.metadataAgeMs, ' ms'));
    add('마지막 프레임', 'Last frame age', count(connection.lastFrameAgeMs ?? health.lastFrameAgeMs, ' ms'));
    add('트랙', 'Tracks', count(analysis.trackCount));
    add('활성 이벤트', 'Active events', count(analysis.activeEventCount));
    add('시나리오', 'Scenarios', count(analysis.scenarioCount));
  } else {
    lines.push(t('이벤트 요약','Event summary'));
    const available = Boolean(payload?.events && events.provided !== false);
    add('유형','Types', available ? types.map(i=>label(i.eventType || i.type) + ' ' + count(i.count)).join(', ') || t('없음','None') : none);
    add('경고','Warning', available ? events.warning ? t('있음','Yes') : t('없음','No') : none);
    if (available) {
      if (!recent.length) add('최근','Recent',t('없음','None'));
      for (const item of recent.slice(0,3)) add('최근','Recent',[
        label(item.scenarioName || item.className || item.eventType),label(item.eventType),label(item.status),
        formatEventTime(resolveClientEventTimestamp(item),en),
      ].join(' / '));
    }
    for (const card of buildViewerSummaryCards(payload,en)) {
      for (const item of card.items.slice(0,3)) lines.push(card.title + ': ' + [item.headline,item.body,...item.meta].filter(Boolean).join(' / '));
    }
  }
  return lines.join('\n');
}
