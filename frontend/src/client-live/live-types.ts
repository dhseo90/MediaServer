// 파일 용도: 클라이언트 라이브 관제 화면의 데이터 모델, 역할별 타일 상한, 딥링크·레이아웃 정규화, 9종 요약과 비노출 검증을 제공한다.

export type OverlayMode = 'raw' | 'va-overlay' | 'va-rule';

export interface ClientView {
  viewId: string;
  displayName?: string;
  sourceDisplayName?: string;
  sourceKind?: string;
  sourceTags?: string[];
  site?: string;
  siteName?: string;
  group?: string;
  groupName?: string;
  ownerGroup?: string;
  locationName?: string;
  floor?: string;
  floorName?: string;
  zone?: string;
  zoneName?: string;
  allowedOverlayModes?: string[];
  allowedRuleIds?: string[];
  defaultRuleId?: string;
  maxLiveTiles?: number;
  maxTiles?: number;
  showEvents?: boolean;
  showDashboard?: boolean;
  showMetadataSummary?: boolean;
  published?: boolean;
  status?: string;
}

export interface PlaybackStats {
  fps: number | null;
  bitrateKbps: number | null;
  droppedFrames: number | null;
  freezeCount: number;
  lastBytesReceived: number | null;
  lastFramesDecoded: number | null;
  lastTimestamp: number | null;
}

export interface TileSnapshot {
  index: number;
  viewId: string;
  overlayMode: OverlayMode | '';
  requestedRuleId: string;
  sessionId: string;
  pendingStart: number;
  status: 'offline' | 'connecting' | 'live' | 'error';
  connectionStatus: string;
  trackCount: number | null;
  eventCount: number | null;
  lastMetadataAt: number;
  lastError: string;
  restartCount: number;
  stale: boolean;
  playbackStats: PlaybackStats;
}

export interface LiveDeepLink {
  viewId: string;
  overlayMode: OverlayMode | '';
  ruleId: string;
}

export interface LiveLayoutAssignment {
  slot: number;
  viewId: string;
  overlayMode: OverlayMode | '';
}

export interface LiveLayoutPreference {
  schema?: string;
  presetType?: string;
  gridSize?: number;
  workspaceLayout?: {
    gridSize?: number;
    density?: string;
    dockSide?: string;
  };
  overlayDefaults?: {
    infoOverlayEnabled?: boolean;
  };
  filters?: {
    eventFeed?: string;
    selectedTileIndex?: number;
    selectedTile?: number;
    selectedViewId?: string;
    [key: string]: unknown;
  };
  tiles?: Array<{ slot?: number; index?: number; viewId?: string; overlayMode?: string; selected?: boolean }>;
  selectedSources?: Array<{ slot?: number; index?: number; viewId?: string; overlayMode?: string } | string>;
}

export interface ClientEventItem {
  eventId?: string;
  type?: string;
  eventType?: string;
  className?: string;
  scenarioName?: string;
  ruleName?: string;
  status?: string;
  severity?: string;
  updateTime?: number | string;
  startTime?: number | string;
  time?: number | string;
  timestampMs?: number;
  occurredAtMs?: number;
  summaryText?: string;
}

export interface DigestItem {
  summaryText?: string;
  severity?: string;
  timelineHint?: string;
  time?: number | string;
  eventType?: string;
  status?: string;
  resolutionStatus?: string;
  resolutionLabel?: string;
  sourceStatus?: string;
  connectionStatus?: string;
  videoFrameStatus?: string;
  metadataStatus?: string;
  maintenanceState?: string;
  sourceImpact?: string;
  viewImpact?: string;
  commandPlanImpact?: string;
  liveImpact?: string;
  dashboardImpact?: string;
  eventDigestImpact?: string;
  operationsStatus?: string;
  noticeStatus?: string;
  viewerSafeTitle?: string;
  viewerSafeBody?: string;
  noticeTitle?: string;
  noticeBody?: string;
  actionWindow?: string;
  followUpStatus?: string;
  statusLabel?: string;
}

export interface DigestPayload {
  schema?: string;
  viewerSafe?: boolean;
  publishedViewScoped?: boolean;
  previewOnly?: boolean;
  digestItems?: DigestItem[];
  noticeItems?: DigestItem[];
  summaryText?: string;
  status?: string;
}

export interface ClientDashboardHealth {
  status?: string;
  summary?: string;
  warningLevel?: string;
  connectionStatus?: string;
  videoFrameStatus?: string;
  metadataStatus?: string;
  metadataAgeMs?: number;
  lastFrameAgeMs?: number;
}

export interface ClientDashboardAnalysis {
  trackCount?: number;
  activeEventCount?: number;
  scenarioCount?: number;
  latestEventTime?: number | string;
}

export interface ClientEventsPayload {
  view?: ClientView;
  health?: ClientDashboardHealth;
  analysis?: ClientDashboardAnalysis;
  connection?: {
    lastFrameAgeMs?: number;
  };
  events?: {
    provided?: boolean;
    warning?: boolean;
    latestEventTime?: number | string;
    recent?: ClientEventItem[];
    countsByType?: Array<{ type?: string; eventType?: string; count?: number }>;
    incidentDigest?: DigestPayload;
    eventDigest?: DigestPayload;
    resolutionDigest?: DigestPayload;
    sourceStatusDigest?: DigestPayload;
    maintenanceDigest?: DigestPayload;
    clientImpactForecast?: DigestPayload;
    clientOperationsNotice?: DigestPayload;
    clientActionNoticePreview?: DigestPayload;
    followUpDigest?: DigestPayload;
  };
  dashboard?: Record<string, unknown>;
}

export interface ViewerSummaryCardItem {
  states?: Partial<Record<keyof DigestItem, string>>;
  headline: string;
  body: string;
  meta: string[];
}

export interface ViewerSummaryCardModel {
  testId: string;
  viewerSafeAttrName: string;
  schema: string;
  ariaLabel: string;
  title: string;
  subtitle: string;
  emptyText: string;
  items: ViewerSummaryCardItem[];
}

export const LIVE_LAYOUT_SCHEMA = 'media-server.client-live-layout.v1';
export const LIVE_LAYOUT_ENDPOINT = '/client/api/preferences/live-layout';
export const VIEWER_MAX_LIVE_TILES = 4;
export const PREVIEW_MAX_LIVE_TILES = 9;
export const MAX_LIVE_TILES = PREVIEW_MAX_LIVE_TILES;
const ALL_GRID_OPTIONS = [1, 2, 4, 6, 9] as const;

export function maxLiveTilesForRole(isPreviewMode: boolean): number {
  return isPreviewMode ? PREVIEW_MAX_LIVE_TILES : VIEWER_MAX_LIVE_TILES;
}

export function allowedGridOptions(isPreviewMode: boolean): number[] {
  const cap = maxLiveTilesForRole(isPreviewMode);
  return ALL_GRID_OPTIONS.filter(count => count <= cap);
}

export function emptyPlaybackStats(): PlaybackStats {
  return {
    fps: null,
    bitrateKbps: null,
    droppedFrames: null,
    freezeCount: 0,
    lastBytesReceived: null,
    lastFramesDecoded: null,
    lastTimestamp: null,
  };
}

export function normalizeOverlayMode(value: unknown): OverlayMode | '' {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (['raw', 'none', 'video', 'live'].includes(raw)) return 'raw';
  if (['va-overlay', 'va', 'overlay', 'metadata', 'server-overlay'].includes(raw)) return 'va-overlay';
  if (['va-rule', 'rule', 'varule'].includes(raw)) return 'va-rule';
  return '';
}

export function defaultTileRuleId(view?: ClientView | null): string {
  if (!view) return '';
  if (typeof view.defaultRuleId === 'string' && view.defaultRuleId.trim()) return view.defaultRuleId.trim();
  if (Array.isArray(view.allowedRuleIds)) {
    const found = view.allowedRuleIds.find(item => typeof item === 'string' && item.trim());
    if (found) return found.trim();
  }
  return '';
}

export function resolveTileRuleId(view?: ClientView | null, requestedRuleId = ''): string {
  if (!view) return '';
  const fallback = defaultTileRuleId(view);
  const requested = String(requestedRuleId ?? '').trim();
  if (!requested) return fallback;
  if (Array.isArray(view.allowedRuleIds) && view.allowedRuleIds.length > 0) {
    const allowed = view.allowedRuleIds.map(item => String(item ?? '').trim()).filter(Boolean);
    if (allowed.includes(requested) || String(view.defaultRuleId ?? '').trim() === requested) {
      return requested;
    }
    return fallback;
  }
  if (typeof view.defaultRuleId === 'string' && view.defaultRuleId.trim() && view.defaultRuleId.trim() !== requested) {
    return fallback;
  }
  return requested;
}

export function tileRuleId(view?: ClientView | null, requestedRuleId = ''): string {
  return resolveTileRuleId(view, requestedRuleId);
}

export function allowedOverlayModes(view?: ClientView | null, requestedRuleId = ''): OverlayMode[] {
  if (!view) return [];
  const raw = Array.isArray(view.allowedOverlayModes) && view.allowedOverlayModes.length
    ? view.allowedOverlayModes
    : ['raw'];
  const ruleId = resolveTileRuleId(view, requestedRuleId);
  const modes: OverlayMode[] = [];
  for (const item of raw) {
    const mode = normalizeOverlayMode(item);
    if (!mode || modes.includes(mode)) continue;
    if (mode === 'va-rule' && !ruleId) continue;
    modes.push(mode);
  }
  return modes.length ? modes : ['raw'];
}

export function defaultOverlayModeForView(view?: ClientView | null, requestedRuleId = ''): OverlayMode | '' {
  const modes = allowedOverlayModes(view, requestedRuleId);
  if (modes.includes('va-overlay')) return 'va-overlay';
  if (modes.includes('raw')) return 'raw';
  return modes[0] ?? '';
}

export function parseLiveDeepLink(hash: string): LiveDeepLink {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const viewId = String(params.get('view') ?? '').trim();
  const rawMode = params.get('mode');
  const overlayMode = rawMode === null ? '' : normalizeOverlayMode(rawMode);
  const ruleId = String(params.get('rule') ?? '').trim();
  return { viewId, overlayMode, ruleId };
}

// 부모 문서 realm의 HTMLIFrameElement는 자식 window의 HTMLIFrameElement와 생성자가 다르므로 matches 메서드로 판별한다.
export function isEmbeddedMonitorFrame(
  frameElement: { matches?: (selector: string) => boolean } | null | undefined,
  locationSearch: string,
  isPreviewMode: boolean,
): boolean {
  if (!isPreviewMode || !frameElement || typeof frameElement.matches !== 'function') return false;
  if (!frameElement.matches('iframe[data-vms-live-frame]')) return false;
  return new URLSearchParams(locationSearch).get('monitor') === '1';
}

export function applyDeepLinkToTile(
  tile: { viewId: string; overlayMode: OverlayMode | ''; requestedRuleId?: string },
  view: ClientView,
  link: LiveDeepLink,
): void {
  tile.viewId = view.viewId;
  const resolvedRule = resolveTileRuleId(view, link.ruleId);
  const matchedRule = link.ruleId && resolvedRule === link.ruleId ? link.ruleId : '';
  tile.requestedRuleId = matchedRule;
  const modes = allowedOverlayModes(view, matchedRule);
  tile.overlayMode = link.overlayMode && modes.includes(link.overlayMode)
    ? link.overlayMode
    : defaultOverlayModeForView(view, matchedRule);
}

// 서버 SourceViewRegistry::max_tiles 기본값(1)과 동일하게 미지정 시 1로 제한한다.
export function viewMaxTiles(view?: ClientView | null, cap = VIEWER_MAX_LIVE_TILES): number {
  const safeCap = Math.max(1, Math.floor(Number.isFinite(cap) ? cap : VIEWER_MAX_LIVE_TILES));
  const raw = Number(view?.maxTiles ?? view?.maxLiveTiles);
  const limit = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  return Math.max(1, Math.min(safeCap, limit));
}

export function defaultViewSlots(views: ClientView[], roleCap: number): string[] {
  const safeCap = Math.max(1, Math.min(MAX_LIVE_TILES, Math.floor(roleCap)));
  const ids: string[] = [];
  for (const view of views) {
    const perView = viewMaxTiles(view, safeCap);
    for (let i = 0; i < perView && ids.length < safeCap; i += 1) {
      ids.push(view.viewId);
    }
  }
  return ids;
}

export function clampLiveTileCount(value: unknown, cap = VIEWER_MAX_LIVE_TILES): number {
  const safeCap = Math.max(1, Math.floor(Number.isFinite(cap) ? cap : VIEWER_MAX_LIVE_TILES));
  const parsed = Number(value);
  return Math.min(safeCap, Math.max(1, Number.isFinite(parsed) ? Math.floor(parsed) : Math.min(4, safeCap)));
}

export function normalizeLiveLayoutPreference(value: unknown): LiveLayoutPreference | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as LiveLayoutPreference;
  if (candidate.schema && candidate.schema !== LIVE_LAYOUT_SCHEMA) return null;
  return candidate;
}

export function buildLiveLayoutPreferencePayload(input: {
  gridSize: number;
  density: 'comfortable' | 'compact';
  dockSide: 'left' | 'right';
  infoOverlay: boolean;
  selectedTile: number | null;
  selectedViewId: string;
  tiles: Array<{ index: number; viewId: string; overlayMode: OverlayMode | '' }>;
}): LiveLayoutPreference {
  const selectedIndex = input.selectedTile === null ? 0 : input.selectedTile;
  return {
    schema: LIVE_LAYOUT_SCHEMA,
    presetType: 'user',
    workspaceLayout: {
      gridSize: input.gridSize,
      density: input.density,
      dockSide: input.dockSide,
    },
    filters: {
      eventFeed: 'selected-tile',
      selectedTileIndex: selectedIndex,
      selectedViewId: input.selectedViewId || '',
    },
    overlayDefaults: {
      infoOverlayEnabled: Boolean(input.infoOverlay),
    },
    selectedSources: input.tiles.map(tile => ({
      slot: tile.index,
      viewId: tile.viewId || '',
      overlayMode: tile.overlayMode || '',
    })),
    tiles: input.tiles.map(tile => ({
      slot: tile.index,
      viewId: tile.viewId || '',
      overlayMode: tile.overlayMode || '',
      selected: selectedIndex === tile.index,
    })),
  };
}

export function extractLayoutAssignments(preference: LiveLayoutPreference | null): LiveLayoutAssignment[] {
  if (!preference) return [];
  if (Array.isArray(preference.tiles)) {
    return preference.tiles
      .map((item, idx) => ({
        slot: Number(item?.slot ?? item?.index ?? idx),
        viewId: String(item?.viewId ?? ''),
        overlayMode: normalizeOverlayMode(item?.overlayMode),
      }))
      .filter(item => Number.isFinite(item.slot) && item.slot >= 0);
  }
  if (Array.isArray(preference.selectedSources)) {
    return preference.selectedSources
      .map((item, idx) => {
        if (typeof item === 'string') return { slot: idx, viewId: item, overlayMode: '' as const };
        return {
          slot: Number(item?.slot ?? item?.index ?? idx),
          viewId: String(item?.viewId ?? ''),
          overlayMode: normalizeOverlayMode(item?.overlayMode),
        };
      })
      .filter(item => Number.isFinite(item.slot) && item.slot >= 0);
  }
  return [];
}

// 시청자 화면에 소스 경로, 개발자 URL, 내부 진단 필드가 노출되지 않도록 차단한다.
const FORBIDDEN_VIEWER_PATTERN = /(?:https?|rtsp|rtsps|whep|wheps|file):\/\/|\/lab\/|\/ops\/api\/|debugcounters|sourceurl|developerurl|passwordhash|tokenhash|rawlocator|rawjson|\/users\/|\/private\/|\/tmp\//i;

export function isSafeViewerText(value: unknown): boolean {
  const text = String(value ?? '').trim();
  if (!text) return true;
  return !FORBIDDEN_VIEWER_PATTERN.test(text);
}

export function safeViewerText(value: unknown, fallback = ''): string {
  const text = String(value ?? '').trim();
  if (!text) return fallback;
  return isSafeViewerText(text) ? text : fallback;
}

export function parseTimestampValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  const text = String(raw).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    const num = Number(text);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function resolveClientEventTimestamp(item?: ClientEventItem | null): number | null {
  if (!item) return null;
  const candidates = [item.updateTime, item.startTime, item.occurredAtMs, item.timestampMs, item.time];
  for (const candidate of candidates) {
    const resolved = parseTimestampValue(candidate);
    if (resolved !== null) return resolved;
  }
  return null;
}

export function formatEventTime(value?: unknown, en = false): string {
  const numeric = parseTimestampValue(value);
  if (numeric === null) return en ? 'Time unavailable' : '시각 미확인';
  if (numeric <= 1_000_000_000_000) return `${Math.round(numeric)}ms`;
  try {
    return new Date(numeric).toLocaleTimeString(en ? 'en' : 'ko');
  } catch {
    return en ? 'Time unavailable' : '시각 미확인';
  }
}

function formatOptionalMetaTime(value: unknown, en: boolean): string {
  const numeric = parseTimestampValue(value);
  if (numeric === null) return '';
  return formatEventTime(numeric, en);
}

function digestRecords(digest?: DigestPayload, preferNotices = false): DigestItem[] {
  if (!digest) return [];
  if (preferNotices) {
    if (Array.isArray(digest.noticeItems)) return digest.noticeItems;
    if (Array.isArray(digest.digestItems)) return digest.digestItems;
    return [];
  }
  if (Array.isArray(digest.digestItems)) return digest.digestItems;
  if (Array.isArray(digest.noticeItems)) return digest.noticeItems;
  return [];
}

function mapSummaryItems(
  list: DigestItem[],
  fallbackHeadline: string,
  en: boolean,
  projector: (item: DigestItem) => { headline?: string; body?: string; meta: string[]; stateKeys?: (keyof DigestItem)[] },
): ViewerSummaryCardItem[] {
  return list.map(item => {
    const projected = projector(item);
    const headline = humanizeViewerSummaryText(safeViewerText(projected.headline, fallbackHeadline), en) || fallbackHeadline;
    const body = humanizeViewerSummaryText(safeViewerText(projected.body ?? ''), en);
    const meta = [...new Set(projected.meta.map(entry => humanizeViewerSummaryText(safeViewerText(entry), en)))];
    return {
      states: Object.fromEntries((projected.stateKeys ?? [])
        .filter(key => item[key] && isSafeViewerText(item[key]))
        .map(key => [key, item[key]])),
      headline,
      body: body === headline ? '' : body,
      meta: meta.filter(entry => entry && entry !== headline && entry !== body),
    };
  });
}

// 서버가 기본값으로 내려주는 내부 영문 표식(viewer-safe forecast, source offline 등)을 사용자 친화 문구로 정제한다.
export function humanizeViewerSummaryText(raw: string, en: boolean): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const exactMap: Record<string, [string, string]> = {
    'viewer-safe forecast: live, dashboard, and event digest remain available.': [
      '라이브 영상·대시보드·이벤트 요약을 정상 이용할 수 있습니다.',
      'Live video, dashboard, and event summaries are available.',
    ],
    'viewer-safe forecast: client surfaces may show degraded or recovering status.': [
      '신호 지연 또는 복구 중 상태가 일시적으로 표시될 수 있습니다.',
      'Client views may temporarily report degraded or recovering status.',
    ],
    'viewer-safe forecast: client surfaces may show unavailable status.': [
      '분석 탭 연결 전까지 요약 상태가 대기로 표시될 수 있습니다.',
      'Summary status may show standby until an analysis tap connects.',
    ],
    'event digest remains viewer-safe': ['이벤트 요약 제공 중', 'Event summary available'],
    'event digest unavailable for this view': ['이벤트 요약 비활성', 'Event summary disabled'],
    'viewer-safe source status summary': ['채널 연결 상태 요약', 'Channel status summary'],
    'viewer-safe event summary': ['감지 이벤트 요약', 'Detected event summary'],
    'viewer-safe resolution summary': ['이벤트 처리 상태 요약', 'Resolution status summary'],
    'viewer-safe maintenance summary': ['채널 정비 상태 요약', 'Maintenance status summary'],
    'viewer-safe client impact forecast': ['시청 영향 요약', 'Viewing impact summary'],
    'source live / connected': ['분석 스트림 활성 · 연결됨', 'Analysis stream active · connected'],
    'source signal stale / connected': ['신호 지연 · 연결됨', 'Signal delayed · connected'],
    'source connecting / connecting': ['분석 스트림 연결 중', 'Analysis stream connecting'],
    'source offline / disconnected': ['분석 스트림 대기 · 미연결', 'Analysis stream standby · disconnected'],
    'signal fresh': ['신호 정상', 'Signal normal'],
    'signal delay': ['신호 지연', 'Signal delayed'],
    'waiting for signal': ['신호 대기', 'Waiting for signal'],
    'source unavailable': ['분석 탭 대기', 'Analysis standby'],
    'maintenance summary available': ['정상 운영 중', 'Operating normally'],
    'recovering signal summary': ['신호 복구 중', 'Signal recovering'],
    'service unavailable summary': ['등록된 점검 이슈 없음 (대기)', 'No active maintenance alerts'],
    'maintenance watch': ['운영 감시 중', 'Monitoring'],
    'maintenance window': ['정기 점검 구간', 'Maintenance window'],
    'recovering signal': ['신호 복구 진행 중', 'Recovering signal'],
    'source available': ['채널 활성', 'Source active'],
    'source may affect live view': ['분석 대기 상태', 'Analysis on standby'],
    'published view available': ['시청 허용됨', 'View enabled'],
    'published view unavailable': ['시청 비활성', 'View disabled'],
    'client live remains available': ['라이브 시청 가능', 'Live viewing available'],
    'client live may show degraded signal': ['라이브 연결 대기 가능', 'Live stream on standby'],
    'dashboard shows available maintenance summary': ['대시보드 요약 정상', 'Dashboard summary normal'],
    'dashboard shows degraded or recovering summary': ['대시보드 대기·복구 표시', 'Dashboard in standby/recovery'],
    'Maintenance notice': ['점검 안내', 'Maintenance notice'],
    'Recovering notice': ['복구 진행 안내', 'Recovery notice'],
    'Available notice': ['정상 운영 안내', 'Service available'],
    'Degraded notice': ['분석 대기 안내', 'Standby notice'],
    'A maintenance window may affect this view.': [
      '점검 일정으로 인해 시청 상태가 변동될 수 있습니다.',
      'A maintenance window may affect this view.',
    ],
    'Service is recovering and should stabilize shortly.': [
      '신호를 복구 중이며 곧 안정화됩니다.',
      'Service is recovering and should stabilize shortly.',
    ],
    'Service is available for this view.': [
      '현재 채널을 정상 시청할 수 있습니다.',
      'Service is available for this view.',
    ],
    'Some live views may be degraded while operators review service status.': [
      '분석 탭 연결 전이거나 운영 상태 확인 중입니다.',
      'Analysis stream is on standby or under operational review.',
    ],
    normal: ['정상', 'Normal'],
    attention: ['주의', 'Attention'],
    info: ['안내', 'Info'],
    closed: ['처리 완료', 'Closed'],
    open: ['진행 중', 'Open'],
    'review-needed': ['검토 필요', 'Review needed'],
    'review needed': ['검토 필요', 'Review needed'],
    'follow-up-needed': ['후속 조치 필요', 'Follow-up needed'],
    'closed event': ['종료된 이벤트', 'Closed event'],
    'closed summary': ['처리 완료 요약', 'Closed summary'],
    'updated resolution': ['처리 상태 갱신', 'Resolution updated'],
    'active resolution': ['처리 진행 중', 'Resolution in progress'],
    'active event': ['진행 중인 이벤트', 'Active event'],
    'ended event': ['종료된 이벤트', 'Ended event'],
    'updated event': ['변경된 이벤트', 'Updated event'],
    'recorded event': ['기록된 이벤트', 'Recorded event'],
    'command plan impact is summarized without command plan details': ['예정된 작업 영향 요약', 'Planned work is summarized'],
    live: ['활성', 'Active'],
    offline: ['대기', 'Standby'],
    connecting: ['연결 중', 'Connecting'],
    stale: ['지연', 'Delayed'],
    connected: ['연결됨', 'Connected'],
    disconnected: ['미연결', 'Disconnected'],
    available: ['정상', 'Available'],
    unavailable: ['미제공', 'Unavailable'],
    degraded: ['대기', 'Standby'],
    recovering: ['복구 중', 'Recovering'],
    maintenance: ['점검', 'Maintenance'],
    recorded: ['기록됨', 'Recorded'],
    'video receiving': ['영상 수신 중', 'Video receiving'],
    'video connecting': ['영상 연결 중', 'Video connecting'],
    'video stale': ['영상 지연', 'Video delayed'],
    'video unavailable': ['영상 대기', 'Video standby'],
    'metadata fresh': ['메타데이터 정상', 'Metadata active'],
    'metadata connecting': ['메타데이터 연결 중', 'Metadata connecting'],
    'metadata stale': ['메타데이터 지연', 'Metadata delayed'],
    'metadata unavailable': ['메타데이터 미제공', 'Metadata unavailable'],
  };
  // 이벤트 이름은 원문을 유지하고 서버가 덧붙인 상태만 번역한다.
  const suffix = /^(.*) \/ (closed|open|review needed)$/.exec(text);
  if (suffix) return suffix[1] + ' / ' + exactMap[suffix[2]][en ? 1 : 0];
  const found = Object.hasOwn(exactMap, text) ? exactMap[text] : undefined;
  if (found) return en ? found[1] : found[0];
  return text.replace(/\bviewer-safe\b\s*:?\s*/gi, '').trim();
}

// 서버가 제공하는 9종 viewer-safe 요약(digestItems 및 noticeItems)을 내부 용어 없이 정규화한다.
export function buildViewerSummaryCards(payload: ClientEventsPayload | null, en: boolean): ViewerSummaryCardModel[] {
  const t = (ko: string, english: string) => (en ? english : ko);
  const events = payload?.events;
  const eventType = (kind?: string) => {
    if (kind === 'presence') return t('감지', 'Detection');
    if (kind === 'Intrusion') return t('구역 침입', 'Intrusion');
    if (kind === 'LineCrossing') return t('선 통과', 'Line crossing');
    return kind ?? '';
  };

  const allowedActionStatus = (raw?: string) =>
    ['maintenance', 'degraded', 'recovering', 'available'].includes(String(raw ?? '')) ? String(raw) : 'degraded';

  return [
    {
      testId: 'client-safe-source-status-digest',
      viewerSafeAttrName: 'data-client-source-status-digest',
      schema: 'media-server.client.source-status-digest.v1',
      ariaLabel: t('채널 연결 상태', 'Channel connection status'),
      title: t('채널 연결 상태', 'Channel connection status'),
      subtitle: t('허용된 채널의 영상 및 메타데이터 연결 상태입니다.', 'Connection health for this permitted channel.'),
      emptyText: t('표시할 채널 상태 정보가 없습니다.', 'No channel status updates yet.'),
      items: mapSummaryItems(
        digestRecords(events?.sourceStatusDigest),
        t('채널 연결 상태', 'Channel connection status'),
        en,
        item => ({
          headline: item.summaryText || item.statusLabel,
          stateKeys: ['sourceStatus', 'connectionStatus', 'videoFrameStatus', 'metadataStatus', 'severity'],
          meta: [
            item.sourceStatus ?? '',
            item.connectionStatus ?? '',
            item.videoFrameStatus ? `video ${item.videoFrameStatus}` : '',
            item.metadataStatus ? `metadata ${item.metadataStatus}` : '',
            item.timelineHint ?? '',
            item.severity ?? '',
          ],
        }),
      ),
    },
    {
      testId: 'client-safe-resolution-digest',
      viewerSafeAttrName: 'data-client-resolution-digest',
      schema: 'media-server.client.resolution-digest.v1',
      ariaLabel: t('처리 상태 요약', 'Resolution summary'),
      title: t('처리 상태 요약', 'Resolution summary'),
      subtitle: t('허용된 이벤트의 처리 결과 요약입니다.', 'Summary of resolved events for this channel.'),
      emptyText: t('최근 처리 완료된 항목이 없습니다.', 'No resolved items yet.'),
      items: mapSummaryItems(
        digestRecords(events?.resolutionDigest),
        t('처리 상태 요약', 'Resolution summary'),
        en,
        item => ({
          headline: item.summaryText || item.resolutionLabel || item.resolutionStatus,
          stateKeys: ['resolutionStatus', 'resolutionLabel', 'severity'],
          meta: [
            item.resolutionStatus ?? '',
            item.resolutionLabel ?? '',
            item.timelineHint ?? '',
            formatOptionalMetaTime(item.time, en),
            item.severity ?? '',
          ],
        }),
      ),
    },
    {
      testId: 'client-safe-maintenance-digest',
      viewerSafeAttrName: 'data-client-maintenance-digest',
      schema: 'media-server.client.v340-maintenance-digest.v1',
      ariaLabel: t('정비 안내', 'Maintenance status'),
      title: t('정비 안내', 'Maintenance status'),
      subtitle: t('채널 점검 및 복구 상태 안내입니다.', 'Channel maintenance and recovery notices.'),
      emptyText: t('예정된 정비 안내가 없습니다.', 'No maintenance notices.'),
      items: mapSummaryItems(
        digestRecords(events?.maintenanceDigest),
        t('정비 안내', 'Maintenance status'),
        en,
        item => ({
          headline: item.summaryText || item.maintenanceState,
          meta: [item.maintenanceState ?? '', item.timelineHint ?? '', item.severity ?? ''],
        }),
      ),
    },
    {
      testId: 'client-impact-forecast',
      viewerSafeAttrName: 'data-client-impact-forecast',
      schema: 'media-server.client.v350-impact-forecast.v1',
      ariaLabel: t('시청 영향 안내', 'Service impact'),
      title: t('시청 영향 안내', 'Service impact'),
      subtitle: t('실시간 영상과 이벤트 표시에 예상되는 영향입니다.', 'Expected impact on live viewing and events.'),
      emptyText: t('예상되는 시청 영향이 없습니다.', 'No viewing impact expected.'),
      items: mapSummaryItems(
        digestRecords(events?.clientImpactForecast),
        t('시청 영향 안내', 'Service impact'),
        en,
        item => ({
          headline: item.summaryText || item.liveImpact,
          meta: [
            item.sourceImpact ?? '',
            item.viewImpact ?? '',
            item.commandPlanImpact ?? '',
            item.liveImpact ?? '',
            item.dashboardImpact ?? '',
            item.eventDigestImpact ?? '',
            item.timelineHint ?? '',
            item.severity ?? '',
          ],
        }),
      ),
    },
    {
      testId: 'client-operations-notice',
      viewerSafeAttrName: 'data-client-operations-notice',
      schema: 'media-server.client.v350-operations-notice.v1',
      ariaLabel: t('운영 안내', 'Operations notice'),
      title: t('운영 안내', 'Operations notice'),
      subtitle: t('현재 채널의 운영 상태 및 일정 안내입니다.', 'Operational status and schedule for this channel.'),
      emptyText: t('등록된 운영 안내가 없습니다.', 'No active operational notices.'),
      items: mapSummaryItems(
        digestRecords(events?.clientOperationsNotice, true),
        t('운영 안내', 'Operations notice'),
        en,
        item => ({
          headline: item.operationsStatus || item.noticeTitle || item.summaryText || 'degraded',
          meta: [item.timelineHint ?? ''],
        }),
      ),
    },
    {
      testId: 'client-action-notice-preview',
      viewerSafeAttrName: 'data-client-action-notice-preview',
      schema: 'media-server.client.v380-action-notice-preview.v1',
      ariaLabel: t('조치 예정 안내', 'Upcoming actions'),
      title: t('조치 예정 안내', 'Upcoming actions'),
      subtitle: t('예정된 운영 조치의 일정 안내입니다.', 'Scheduled operational updates.'),
      emptyText: t('예정된 조치 안내가 없습니다.', 'No scheduled updates.'),
      items: mapSummaryItems(
        digestRecords(events?.clientActionNoticePreview, true),
        t('조치 예정 안내', 'Upcoming actions'),
        en,
        item => {
          const status = allowedActionStatus(item.noticeStatus);
          return {
            headline: item.viewerSafeTitle || item.noticeTitle || item.summaryText || status,
            body: item.viewerSafeBody || item.noticeBody || '',
            meta: [status, item.timelineHint || item.actionWindow || status],
          };
        },
      ),
    },
    {
      testId: 'client-safe-event-digest',
      viewerSafeAttrName: 'data-client-event-digest',
      schema: 'media-server.client.event-digest.v1',
      ariaLabel: t('이벤트 요약', 'Event summary'),
      title: t('이벤트 요약', 'Event summary'),
      subtitle: t('허용된 채널의 최근 감지 이벤트 요약입니다.', 'Recent event summary for this permitted channel.'),
      emptyText: t('최근 이벤트 요약이 없습니다.', 'No recent event summaries.'),
      items: mapSummaryItems(
        digestRecords(events?.eventDigest),
        t('이벤트 요약', 'Event summary'),
        en,
        item => ({
          headline: item.summaryText || eventType(item.eventType),
          meta: [
            eventType(item.eventType),
            item.status ?? '',
            item.timelineHint ?? '',
            formatOptionalMetaTime(item.time, en),
            item.severity ?? '',
          ],
        }),
      ),
    },
    {
      testId: 'client-safe-incident-digest',
      viewerSafeAttrName: 'data-client-incident-digest',
      schema: 'media-server.client.incident-digest.v1',
      ariaLabel: t('주요 상황 요약', 'Incident summary'),
      title: t('주요 상황 요약', 'Incident summary'),
      subtitle: t('주의가 필요한 주요 감지 상황 요약입니다.', 'Key detected situations for this channel.'),
      emptyText: t('진행 중인 주요 상황이 없습니다.', 'No active incident summaries.'),
      items: mapSummaryItems(
        digestRecords(events?.incidentDigest),
        t('주요 상황 요약', 'Incident summary'),
        en,
        item => ({
          headline: item.summaryText || eventType(item.eventType),
          meta: [
            eventType(item.eventType),
            item.status ?? '',
            item.severity ?? '',
            formatOptionalMetaTime(item.time, en),
          ],
        }),
      ),
    },
    {
      testId: 'client-safe-followup-digest',
      viewerSafeAttrName: 'data-client-followup-digest',
      schema: 'media-server.client.follow-up-digest.v1',
      ariaLabel: t('후속 조치 상태', 'Follow-up status'),
      title: t('후속 조치 상태', 'Follow-up status'),
      subtitle: t('이벤트 후속 조치 기록 상태입니다.', 'Follow-up status for recorded events.'),
      emptyText: t('후속 조치 기록이 없습니다.', 'No follow-up records.'),
      items: mapSummaryItems(
        digestRecords(events?.followUpDigest),
        t('후속 조치 상태', 'Follow-up status'),
        en,
        item => ({
          headline: item.followUpStatus || item.summaryText || 'recorded',
          meta: [item.severity ?? '', formatOptionalMetaTime(item.time, en)],
        }),
      ),
    },
  ];
}

export function sourceKindLabel(kind: unknown, en: boolean, view?: ClientView | null): string {
  const hasOnvifTag =
    Array.isArray(view?.sourceTags) &&
    view.sourceTags.some(tag => String(tag ?? '').trim().toLowerCase() === 'onvif');
  if (hasOnvifTag) return 'ONVIF';
  const raw = String(kind ?? '').trim().toLowerCase();
  const koMap: Record<string, string> = {
    file: '파일',
    onvif: 'ONVIF',
    rtsp: 'RTSP',
    whep: '외부 WHEP',
    webrtc: '발행 WebRTC',
    http: 'HTTP/HLS',
    hls: 'HTTP/HLS',
  };
  const enMap: Record<string, string> = {
    file: 'File',
    onvif: 'ONVIF',
    rtsp: 'RTSP',
    whep: 'External WHEP',
    webrtc: 'Published WebRTC',
    http: 'HTTP/HLS',
    hls: 'HTTP/HLS',
  };
  return (en ? enMap : koMap)[raw] ?? (en ? 'Channel' : '채널');
}

export function overlayModeLabel(mode: OverlayMode | '', en: boolean): string {
  if (mode === 'va-overlay') return en ? 'VA overlay' : 'VA 오버레이';
  if (mode === 'va-rule') return en ? 'VA rule' : 'VA 룰';
  return en ? 'Original' : '원본';
}

export function groupViewsBySite(views: ClientView[], en: boolean) {
  const siteMap = new Map<string, Map<string, ClientView[]>>();
  for (const view of views) {
    const site = safeViewerText(
      view.site || view.siteName || view.group || view.groupName || view.locationName,
      en ? 'Default site' : '기본 사이트',
    );
    const floor = safeViewerText(
      view.floor || view.floorName || view.zone || view.zoneName,
      sourceKindLabel(view.sourceKind, en, view),
    );
    let floors = siteMap.get(site);
    if (!floors) {
      floors = new Map();
      siteMap.set(site, floors);
    }
    let items = floors.get(floor);
    if (!items) {
      items = [];
      floors.set(floor, items);
    }
    items.push(view);
  }
  return Array.from(siteMap.entries()).map(([site, floors]) => ({
    site,
    floors: Array.from(floors.entries()).map(([floor, items]) => ({ floor, items })),
  }));
}
