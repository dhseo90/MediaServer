// 파일 용도: 현재 허용 목록과 응답의 채널을 대조하고 표시·복사에 필요한 공개 필드만 선택한다.
export type Page = 'dashboard' | 'events';
type Fields = Record<string, unknown>;

function record(value: unknown): value is Fields {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function viewerText(value: unknown) {
  if (typeof value !== 'string' || /(?:[a-z][\w+.-]*:\/\/|\/(?:ops|lab|webrtc|ws)\/|passwordHash|passwordHistory|tokenHash|sessionId|debugCounters|\bbbox\b|\{\s*"|\[\s*\{)/i.test(value)) return '';
  return value;
}

function strings(value: unknown) {
  return Array.isArray(value) ? value.map(viewerText).filter(Boolean) : [];
}

function fields(value: unknown, names: string[]): Fields {
  const result: Fields = {};
  if (record(value)) for (const name of names) {
    const item = value[name];
    if (typeof item === 'string') result[name] = viewerText(item);
    else if (typeof item === 'boolean' || Number.isFinite(item) || item === null) result[name] = item;
  }
  return result;
}

function channel(raw: Fields) {
  return {
    viewId: viewerText(raw.viewId), displayName: viewerText(raw.displayName), sourceDisplayName: viewerText(raw.sourceDisplayName),
    sourceKind: viewerText(raw.sourceKind), sourceTags: strings(raw.sourceTags), ownerGroup: viewerText(raw.ownerGroup),
    showDashboard: raw.showDashboard === true, showEvents: raw.showEvents === true,
    showMetadataSummary: raw.showMetadataSummary === true, maxTiles: Number(raw.maxTiles) || 1,
    allowedOverlayModes: strings(raw.allowedOverlayModes), defaultRuleId: viewerText(raw.defaultRuleId),
    allowedRuleIds: strings(raw.allowedRuleIds),
  };
}
export type View = ReturnType<typeof channel>;

export function eligibleViews(list: unknown, page: Page): View[] {
  if (!record(list) || !Array.isArray(list.views) || list.ok === false) throw new Error('Unavailable');
  return list.views.filter(record).map(channel).filter(view => view.viewId &&
    (page === 'dashboard' ? view.showDashboard : view.showEvents));
}

const digestFields = [
  'summaryText', 'severity', 'eventType', 'status', 'time', 'timelineHint', 'sourceStatus', 'connectionStatus',
  'videoFrameStatus', 'metadataStatus', 'maintenanceState', 'operationsStatus', 'noticeStatus', 'viewerSafeTitle',
  'viewerSafeBody', 'resolutionStatus', 'resolutionLabel', 'followUpStatus', 'sourceImpact', 'viewImpact',
  'commandPlanImpact', 'liveImpact', 'dashboardImpact', 'eventDigestImpact',
];

function eventSummary(raw: unknown, allowed: boolean) {
  const data = record(raw) ? raw : {};
  const recent = Array.isArray(data.recent) && data.recent.every(record) ? data.recent : null;
  const counts = Array.isArray(data.countsByType) && data.countsByType.every(record) ? data.countsByType : null;
  const provided = allowed && data.provided === true && !!recent && !!counts && !data.error;
  const warning = provided && data.warning === true;
  const digests: Record<string,Fields[]> = {};
  const summaries: Fields = {};
  // 영상 상태와 정비 공지는 이벤트 저장소가 비어 있어도 독립적으로 제공된다.
  const keys = ['sourceStatusDigest', 'maintenanceDigest', 'clientOperationsNotice', 'clientActionNoticePreview', 'clientImpactForecast'];
  if (provided) keys.push('eventDigest', 'resolutionDigest', 'incidentDigest', 'followUpDigest');
  for (const key of keys) {
    const digest = data[key];
    if (!record(digest) || digest.viewerSafe !== true || digest.rawEvidenceIncluded === true ||
        digest.sourceLocatorIncluded === true || digest.encodedClipPathIncluded === true) continue;
    const collection = key === 'clientOperationsNotice' || key === 'clientActionNoticePreview' ? 'noticeItems' : 'digestItems';
    const items = digest[collection];
    digests[key] = Array.isArray(items) ? items.filter(record).map(item => fields(item, digestFields)) : [];
    summaries[key] = {
      ...fields(digest, ['viewerSafe','publishedViewScoped','previewOnly','rawEvidenceIncluded','sourceLocatorIncluded','encodedClipPathIncluded']),
      [collection]: digests[key],
    };
  }
  return {
    ...summaries, digests, provided, warning, warningBadge: provided ? (warning ? 'warning' : 'normal') : 'unavailable',
    latestEventTime: provided ? fields(data, ['latestEventTime']).latestEventTime : null,
    recent: provided ? recent.map(item => fields(item, ['eventId', 'eventType', 'status', 'scenarioName', 'className', 'updateTime', 'startTime'])) : [],
    countsByType: provided ? counts.map(item => fields(item, ['eventType', 'count'])) : [],
  };
}

export function projectSummary(raw: unknown, assigned: View, page: Page) {
  if (!record(raw) || raw.ok !== true || !record(raw.view) || raw.view.viewId !== assigned.viewId) throw new Error('Unavailable');
  const view = channel(raw.view);
  view.showDashboard &&= assigned.showDashboard;
  view.showEvents &&= assigned.showEvents;
  view.showMetadataSummary &&= assigned.showMetadataSummary;
  const health = fields(raw.health, ['disconnected', 'status', 'reason', 'connectionStatus', 'videoFrameStatus', 'warningLevel', 'summary', 'lastFrameAgeMs']);
  if (page === 'dashboard' ? !view.showDashboard || !viewerText(health.status) : !view.showEvents || !record(raw.events)) throw new Error('Unavailable');
  const events = eventSummary(raw.events, view.showEvents);
  if (view.showMetadataSummary) Object.assign(health, fields(raw.health, ['metadataAgeMs', 'metadataStatus']));
  const analysis = view.showMetadataSummary ? fields(raw.analysis, ['trackCount', 'activeEventCount', 'scenarioCount']) : {};
  // 서버의 analysis.latestEventTime은 이벤트가 없을 때 분석 프레임 시각일 수 있다.
  return {view, health, events, analysis: {...analysis, activeEventCount:analysis.activeEventCount, latestEventTime: events.latestEventTime},
    connection: fields(raw.connection, ['lastFrameAgeMs'])};
}
export type Summary = ReturnType<typeof projectSummary>;
