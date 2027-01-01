// 파일 용도: 클라이언트 라이브 타일의 WebRTC 협상, 프리셋 안전 복원, 채널별 폴링 격리와 이탈 자원 반환을 관리한다.
import {
  MAX_LIVE_TILES,
  allowedOverlayModes,
  clampLiveTileCount,
  defaultOverlayModeForView,
  defaultViewSlots,
  emptyPlaybackStats,
  extractLayoutAssignments,
  normalizeLiveLayoutPreference,
  resolveTileRuleId,
  viewMaxTiles,
  type ClientEventsPayload,
  type ClientView,
  type LiveLayoutPreference,
  type OverlayMode,
  type PlaybackStats,
  type TileSnapshot,
} from './live-types.ts';

export interface TileRuntime {
  index: number;
  viewId: string;
  overlayMode: OverlayMode | '';
  requestedRuleId: string;
  sessionId: string;
  sessionViewId: string;
  intent: number;
  pc: RTCPeerConnection | null;
  dataChannel: RTCDataChannel | null;
  iceTimer: ReturnType<typeof setInterval> | null;
  startNonce: number;
  pendingStart: number;
  stream: MediaStream | null;
  status: 'offline' | 'connecting' | 'live' | 'error';
  connectionStatus: string;
  trackCount: number | null;
  eventCount: number | null;
  lastMetadataAt: number;
  lastError: string;
  restartCount: number;
  stale: boolean;
  staleNotified: boolean;
  playbackStats: PlaybackStats;
}

let cachedWebRtcConfig: Promise<Record<string, unknown>> | null = null;

async function loadWebRtcConfig(): Promise<Record<string, unknown>> {
  if (!cachedWebRtcConfig) {
    cachedWebRtcConfig = fetch('/webrtc/config', {
      cache: 'no-store',
      credentials: 'same-origin',
    }).then(async response => {
      if (!response.ok) throw new Error(`/webrtc/config HTTP ${response.status}`);
      return (await response.json()) as Record<string, unknown>;
    });
  }
  return cachedWebRtcConfig;
}

function peerConnectionConfig(payload: Record<string, unknown>): RTCConfiguration {
  const raw = payload.peerConnectionConfig && typeof payload.peerConnectionConfig === 'object'
    ? (payload.peerConnectionConfig as Record<string, unknown>)
    : {};
  const config: RTCConfiguration = {};
  if (Array.isArray(raw.iceServers)) config.iceServers = raw.iceServers as RTCIceServer[];
  if (raw.iceTransportPolicy === 'relay' || raw.iceTransportPolicy === 'all') {
    config.iceTransportPolicy = raw.iceTransportPolicy;
  }
  return config;
}

async function createPeerConnection(): Promise<RTCPeerConnection> {
  try {
    return new RTCPeerConnection(peerConnectionConfig(await loadWebRtcConfig()));
  } catch {
    return new RTCPeerConnection();
  }
}

export function sessionUrl(viewId: string, sessionId: string, suffix = ''): string {
  return `/client/api/views/${encodeURIComponent(viewId)}/webrtc/session/${encodeURIComponent(sessionId)}${suffix}`;
}

export async function deleteLiveSession(viewId: string, sessionId: string): Promise<void> {
  if (!viewId || !sessionId) return;
  await fetch(sessionUrl(viewId, sessionId), {
    method: 'DELETE',
    credentials: 'same-origin',
    keepalive: true,
  }).catch(() => {});
}

export function createInitialRuntime(index: number, viewId = ''): TileRuntime {
  return {
    index,
    viewId,
    overlayMode: '',
    requestedRuleId: '',
    sessionId: '',
    sessionViewId: '',
    intent: 0,
    pc: null,
    dataChannel: null,
    iceTimer: null,
    startNonce: 0,
    pendingStart: 0,
    stream: null,
    status: 'offline',
    connectionStatus: 'offline',
    trackCount: null,
    eventCount: null,
    lastMetadataAt: 0,
    lastError: '',
    restartCount: 0,
    stale: false,
    staleNotified: false,
    playbackStats: emptyPlaybackStats(),
  };
}

export function snapshotTile(tile: TileRuntime): TileSnapshot {
  const stale = Boolean(tile.lastMetadataAt && Date.now() - tile.lastMetadataAt > 5000);
  if (stale && !tile.staleNotified) {
    tile.playbackStats.freezeCount += 1;
  }
  tile.staleNotified = stale;
  tile.stale = stale;
  return {
    index: tile.index,
    viewId: tile.viewId,
    overlayMode: tile.overlayMode,
    requestedRuleId: tile.requestedRuleId,
    sessionId: tile.sessionId,
    pendingStart: tile.pendingStart,
    status: tile.status,
    connectionStatus: tile.connectionStatus,
    trackCount: tile.trackCount,
    eventCount: tile.eventCount,
    lastMetadataAt: tile.lastMetadataAt,
    lastError: tile.lastError,
    restartCount: tile.restartCount,
    stale,
    playbackStats: { ...tile.playbackStats },
  };
}

export class LiveSessionController {
  readonly tiles: TileRuntime[];
  private readonly creations = new Set<Promise<void>>();
  private readonly releases = new Map<number, Set<Promise<void>>>();
  private ended = false;
  private cleanupPromise: Promise<unknown> | null = null;
  private readonly onChange: () => void;
  private readonly onSessionCreated?: (viewId:string, sessionId:string) => void;
  private readonly onMetadata: (tileIndex: number) => void;
  private readonly getVideo: (tileIndex: number) => HTMLVideoElement | null;
  private readonly isEnglish: () => boolean;

  constructor(
    tileCount: number,
    initialViewIds: string[],
    hooks: {
      onChange: () => void;
      onSessionCreated?: (viewId:string, sessionId:string) => void;
      onMetadata: (tileIndex: number) => void;
      getVideo: (tileIndex: number) => HTMLVideoElement | null;
      isEnglish: () => boolean;
    },
  ) {
    this.tiles = Array.from({ length: tileCount }, (_, i) => createInitialRuntime(i, initialViewIds[i] ?? ''));
    this.onChange = hooks.onChange;
    this.onSessionCreated = hooks.onSessionCreated;
    this.onMetadata = hooks.onMetadata;
    this.getVideo = hooks.getVideo;
    this.isEnglish = hooks.isEnglish;
  }

  get isEnded(): boolean {
    return this.ended;
  }

  isReleasing(index: number): boolean {
    return this.releases.has(index);
  }

  hasActiveWork(): boolean {
    return this.releases.size > 0 || this.creations.size > 0 || this.tiles.some(t => Boolean(t.sessionId || t.pendingStart));
  }

  resetForPageShow(): void {
    this.ended = false;
    this.cleanupPromise = null;
  }

  attachVideoElement(index: number, element: HTMLVideoElement | null): void {
    const tile = this.tiles[index];
    if (!tile || !element) return;
    if (tile.stream && element.srcObject !== tile.stream) {
      element.srcObject = tile.stream;
      element.muted = true;
      element.play().catch(() => {});
    }
  }

  private isStartCurrent(tile: TileRuntime, startNonce: number, pc?: RTCPeerConnection | null): boolean {
    return !this.ended && tile.startNonce === startNonce && (!pc || tile.pc === pc);
  }

  private parseMetadata(tile: TileRuntime, raw: string): void {
    let payload: Record<string, unknown> | null = null;
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    tile.lastMetadataAt = Date.now();
    const result = (payload?.result || payload?.metadata || payload?.analysis || payload) as Record<string, unknown>;
    const metrics = ((result?.metricsReport || payload?.metricsReport || {}) as Record<string, unknown>);
    const tracks = Array.isArray(result?.tracks) ? result.tracks : Array.isArray(payload?.tracks) ? payload.tracks : [];
    const events = Array.isArray(payload?.events) ? payload.events : Array.isArray(result?.events) ? result.events : [];
    const totalTracks = metrics.totalTrackCount ?? metrics.activeTrackCount ?? tracks.length;
    const totalEvents = metrics.activeEventStateCount ?? events.length;
    if (typeof totalTracks === 'number' && Number.isFinite(totalTracks)) tile.trackCount = totalTracks;
    if (typeof totalEvents === 'number' && Number.isFinite(totalEvents)) tile.eventCount = totalEvents;
    this.onChange();
    this.onMetadata(tile.index);
  }

  private async pollIce(tile: TileRuntime): Promise<void> {
    if (!tile.sessionId || !tile.pc) return;
    const pc = tile.pc;
    const response = await fetch(sessionUrl(tile.sessionViewId, tile.sessionId, '/ice'), {
      credentials: 'same-origin',
    }).catch(() => null);
    if (!response || !response.ok) return;
    const payload = (await response.json().catch(() => ({}))) as { candidates?: RTCIceCandidateInit[] };
    for (const item of payload.candidates ?? []) {
      if (pc !== tile.pc) return;
      try {
        await pc.addIceCandidate(item);
      } catch {
        // 원격 후보 적용 실패는 다음 후보 수집을 막지 않는다.
      }
    }
  }

  async refreshStats(visibleCount: number): Promise<void> {
    for (const tile of this.tiles.slice(0, visibleCount)) {
      if (!tile.sessionId || !tile.pc || typeof tile.pc.getStats !== 'function') continue;
      const pc = tile.pc;
      const report = await pc.getStats().catch(() => null);
      if (!report || tile.pc !== pc) continue;
      let inbound: Record<string, unknown> | null = null;
      report.forEach((stat: Record<string, unknown>) => {
        if (!inbound && stat.type === 'inbound-rtp' && (stat.kind === 'video' || stat.mediaType === 'video')) {
          inbound = stat;
        }
      });
      if (!inbound) continue;
      const videoInbound = inbound as Record<string, number | undefined>;
      const stats = tile.playbackStats;
      const ts = Number(videoInbound.timestamp ?? 0);
      const bytes = Number(videoInbound.bytesReceived ?? 0);
      const frames = Number(videoInbound.framesDecoded ?? 0);
      if (Number.isFinite(videoInbound.framesPerSecond)) {
        stats.fps = Number(videoInbound.framesPerSecond);
      } else if (
        Number.isFinite(frames) &&
        stats.lastFramesDecoded !== null &&
        stats.lastTimestamp !== null &&
        ts > stats.lastTimestamp
      ) {
        stats.fps = ((frames - stats.lastFramesDecoded) * 1000) / (ts - stats.lastTimestamp);
      }
      if (
        Number.isFinite(bytes) &&
        stats.lastBytesReceived !== null &&
        stats.lastTimestamp !== null &&
        ts > stats.lastTimestamp
      ) {
        stats.bitrateKbps = ((bytes - stats.lastBytesReceived) * 8) / (ts - stats.lastTimestamp);
      }
      if (Number.isFinite(videoInbound.framesDropped)) {
        stats.droppedFrames = Number(videoInbound.framesDropped);
      }
      if (Number.isFinite(bytes)) stats.lastBytesReceived = bytes;
      if (Number.isFinite(frames)) stats.lastFramesDecoded = frames;
      if (Number.isFinite(ts)) stats.lastTimestamp = ts;
    }
    this.onChange();
  }

  async startTile(index: number, view: ClientView | null, visibleCount: number): Promise<void> {
    const tile = this.tiles[index];
    if (!tile || !view || tile.viewId !== view.viewId || tile.sessionId || tile.pendingStart || this.ended || index >= visibleCount) return;
    const mode = tile.overlayMode || defaultOverlayModeForView(view, tile.requestedRuleId);
    if (!mode) {
      tile.status = 'error';
      tile.connectionStatus = 'unavailable';
      this.onChange();
      return;
    }
    tile.intent++;
    tile.overlayMode = mode;
    const startNonce = tile.startNonce + 1;
    tile.startNonce = startNonce;
    tile.pendingStart = startNonce;
    tile.status = 'connecting';
    tile.connectionStatus = 'connecting';
    tile.trackCount = null;
    tile.eventCount = null;
    tile.lastMetadataAt = 0;
    tile.lastError = '';
    this.onChange();

    let pc: RTCPeerConnection | null = null;
    let createdSessionId = '';
    let finishCreation!: () => void;
    const pending = new Promise<void>(resolve => {
      finishCreation = resolve;
    });
    this.creations.add(pending);

    try {
      pc = await createPeerConnection();
      if (!this.isStartCurrent(tile, startNonce)) {
        try { pc.close(); } catch { /* 닫힘 무시 */ }
        return;
      }
      tile.pc = pc;
      pc.onconnectionstatechange = () => {
        if (!this.isStartCurrent(tile, startNonce, pc)) return;
        tile.connectionStatus = pc!.connectionState || 'connecting';
        if (['connected', 'completed'].includes(tile.connectionStatus)) tile.status = 'live';
        if (['failed', 'disconnected', 'closed'].includes(tile.connectionStatus)) {
          tile.status = pc!.connectionState === 'failed' ? 'error' : 'offline';
        }
        this.onChange();
      };
      pc.oniceconnectionstatechange = () => {
        if (!this.isStartCurrent(tile, startNonce, pc)) return;
        tile.connectionStatus = pc!.iceConnectionState || tile.connectionStatus;
        this.onChange();
      };
      pc.ondatachannel = event => {
        if (!this.isStartCurrent(tile, startNonce, pc)) return;
        const channel = event.channel;
        tile.dataChannel = channel;
        channel.onopen = () => {
          if (tile.dataChannel !== channel) return;
          tile.connectionStatus = 'metadata';
          this.onChange();
        };
        channel.onmessage = msg => {
          if (tile.dataChannel === channel && typeof msg.data === 'string') {
            this.parseMetadata(tile, msg.data);
          }
        };
        channel.onclose = () => {
          if (tile.dataChannel === channel) tile.dataChannel = null;
          this.onChange();
        };
        channel.onerror = () => {
          if (tile.dataChannel === channel) tile.connectionStatus = 'metadata-error';
          this.onChange();
        };
      };
      pc.ontrack = event => {
        if (!this.isStartCurrent(tile, startNonce, pc)) return;
        tile.stream = event.streams[0] || new MediaStream([event.track]);
        const video = this.getVideo(tile.index);
        if (video) {
          video.srcObject = tile.stream;
          video.muted = true;
          video.play().catch(() => {});
        }
        tile.status = 'live';
        this.onChange();
      };
      pc.onicecandidate = event => {
        if (!this.isStartCurrent(tile, startNonce, pc)) return;
        if (!tile.sessionId || !event.candidate) return;
        fetch(sessionUrl(tile.sessionViewId, tile.sessionId, '/ice'), {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sdpMLineIndex: event.candidate.sdpMLineIndex,
            candidate: event.candidate.candidate,
          }),
        }).catch(() => {});
      };

      const body: Record<string, string> = {
        overlayMode: mode,
        labelLang: this.isEnglish() ? 'en' : 'ko',
      };
      const ruleId = resolveTileRuleId(view, tile.requestedRuleId);
      if (mode === 'va-rule' && ruleId) body.ruleId = ruleId;

      const response = await fetch(`/client/api/views/${encodeURIComponent(view.viewId)}/webrtc/session`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as { sessionId?: string; offer?: string };
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      createdSessionId = payload.sessionId ?? '';
      // 선택을 취소한 뒤 도착한 세션도 편집 화면이 반환 여부를 확인할 수 있게 한다.
      if (createdSessionId) this.onSessionCreated?.(view.viewId,createdSessionId);
      if (!createdSessionId || !payload.offer) {
        await deleteLiveSession(view.viewId, createdSessionId);
        throw new Error('invalid-offer');
      }
      if (!this.isStartCurrent(tile, startNonce, pc)) {
        try { pc.close(); } catch { /* 닫힘 무시 */ }
        await deleteLiveSession(view.viewId, createdSessionId);
        return;
      }
      tile.sessionViewId = view.viewId;
      tile.sessionId = createdSessionId;
      createdSessionId = ''; // 이후 세션 반환은 타일을 중지한 호출이 소유한다.
      await pc.setRemoteDescription({ type: 'offer', sdp: payload.offer });
      if (!this.isStartCurrent(tile, startNonce, pc)) {
        await deleteLiveSession(view.viewId, createdSessionId);
        return;
      }
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (!this.isStartCurrent(tile, startNonce, pc)) {
        await deleteLiveSession(view.viewId, createdSessionId);
        return;
      }
      const answered = await fetch(sessionUrl(tile.sessionViewId, tile.sessionId, '/answer'), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/sdp' },
        body: answer.sdp ?? '',
      });
      if (!answered.ok) throw new Error(`HTTP ${answered.status}`);
      if (!this.isStartCurrent(tile, startNonce, pc)) {
        await deleteLiveSession(view.viewId, createdSessionId);
        return;
      }
      tile.iceTimer = setInterval(() => {
        void this.pollIce(tile);
      }, 1000);
      this.onChange();
    } catch {
      if (!this.isStartCurrent(tile, startNonce, pc)) {
        await deleteLiveSession(view.viewId, createdSessionId);
        return;
      }
      tile.status = 'error';
      tile.connectionStatus = 'error';
      tile.lastError = this.isEnglish()
        ? 'Unable to connect. Select the camera to retry.'
        : '영상을 연결하지 못했습니다. 채널을 다시 선택하세요.';
      await this.stopTile(index, { keepError: true });
      this.onChange();
    } finally {
      this.creations.delete(pending);
      finishCreation();
      if (tile.pendingStart === startNonce) {
        tile.pendingStart = 0;
        this.onChange();
      }
    }
  }

  async stopTile(index: number, options: { keepError?: boolean; clearSlot?: boolean } = {}): Promise<void> {
    const tile = this.tiles[index];
    if (!tile) return;
    tile.intent++;
    tile.startNonce += 1;
    tile.pendingStart = 0;
    if (tile.iceTimer) {
      clearInterval(tile.iceTimer);
      tile.iceTimer = null;
    }
    if (tile.dataChannel) {
      try { tile.dataChannel.close(); } catch { /* 닫힘 무시 */ }
      tile.dataChannel = null;
    }
    if (tile.pc) {
      try { tile.pc.close(); } catch { /* 닫힘 무시 */ }
      tile.pc = null;
    }
    if (tile.stream) {
      for (const track of tile.stream.getTracks()) track.stop();
      tile.stream = null;
    }
    const video = this.getVideo(index);
    if (video) video.srcObject = null;

    const sessionId = tile.sessionId;
    const ownedView = tile.sessionViewId;
    tile.sessionViewId = '';
    tile.sessionId = '';
    if (options.clearSlot) {
      tile.viewId = '';
      tile.overlayMode = '';
      tile.requestedRuleId = '';
    }
    if (!options.keepError) {
      tile.status = 'offline';
      tile.connectionStatus = 'offline';
      tile.lastError = '';
    }
    tile.trackCount = null;
    tile.eventCount = null;
    tile.lastMetadataAt = 0;
    tile.stale = false;
    tile.staleNotified = false;
    tile.playbackStats = emptyPlaybackStats();
    let pending = this.releases.get(index);
    if (ownedView && sessionId) {
      pending ??= new Set();
      this.releases.set(index, pending);
      const releases = pending;
      const work = deleteLiveSession(ownedView, sessionId).finally(() => {
        releases.delete(work);
        if (!releases.size) this.releases.delete(index);
      });
      releases.add(work);
    }
    this.onChange();
    if (pending) await Promise.all(pending);
  }

  async stopAll(): Promise<boolean> {
    const pending = this.tiles.map(tile => this.stopTile(tile.index));
    const intents = this.tiles.map(tile => tile.intent);
    await Promise.all(pending);
    return this.tiles.every((tile, i) => tile.intent === intents[i]);
  }

  // 느린 종료 뒤 재개하는 콜백은 같은 슬롯에서 가장 최근에 선택한 동작만 수행한다.
  async afterStop(index: number, apply: () => void, keepError = false): Promise<void> {
    const pending = this.stopTile(index, {keepError});
    const tile = this.tiles[index];
    const intent = tile.intent;
    await pending;
    if (!this.ended && tile.intent === intent) apply();
  }

  leaveLivePage(): Promise<unknown> {
    if (this.cleanupPromise) return this.cleanupPromise;
    this.ended = true;
    this.cleanupPromise = Promise.all([this.stopAll(), ...this.creations]);
    return this.cleanupPromise;
  }

  sendKeepaliveDeletes(): void {
    void this.stopAll();
  }
}

// 프리셋 복원 시 반드시 모든 활성 세션을 먼저 종료해 원래 소유 채널로 DELETE를 보낸 뒤 슬롯을 재배정한다.
export async function restoreLayoutOnController(options: {
  controller: LiveSessionController;
  preference: LiveLayoutPreference | null;
  views: ClientView[];
  roleMaxTiles: number;
  currentGridSize?: number;
  isCurrent?: () => boolean;
  useRoleDefaults?: boolean;
  embeddedViewId?: string;
}): Promise<{
  gridSize: number;
  density: 'comfortable' | 'compact';
  dockSide: 'left' | 'right';
  infoOverlay: boolean;
  selectedTile: number;
  selectedViewId: string;
} | null> {
  const normalized = normalizeLiveLayoutPreference(options.preference);
  if (!normalized) return null;

  const current = await options.controller.stopAll();
  if (!current || options.controller.isEnded || options.isCurrent?.() === false) return null;

  const viewMap = new Map(options.views.map(view => [view.viewId, view]));
  const fallbackSlots = defaultViewSlots(options.views, options.roleMaxTiles);
  const layout = normalized.workspaceLayout ?? {};
  const filters = normalized.filters ?? {};
  const gridSize = options.embeddedViewId
    ? 1
    : clampLiveTileCount(
        layout.gridSize ?? normalized.gridSize ?? options.currentGridSize ?? Math.min(4, options.roleMaxTiles),
        options.roleMaxTiles,
      );
  const density: 'comfortable' | 'compact' = layout.density === 'compact' ? 'compact' : 'comfortable';
  const dockSide: 'left' | 'right' = layout.dockSide === 'right' ? 'right' : 'left';
  const infoOverlay = Boolean(normalized.overlayDefaults?.infoOverlayEnabled);

  const assignments = extractLayoutAssignments(normalized);
  const bySlot = new Map<number, { viewId: string; overlayMode: OverlayMode | '' }>();
  for (const item of assignments) {
    if (item.slot >= 0 && item.slot < MAX_LIVE_TILES) {
      bySlot.set(item.slot, { viewId: item.viewId, overlayMode: item.overlayMode });
    }
  }
  const useRoleDefaults = options.useRoleDefaults === true || assignments.length === 0;
  const assignedCounts = new Map<string, number>();

  for (const tile of options.controller.tiles) {
    const saved = bySlot.get(tile.index);
    const wantedId = String(saved?.viewId || (useRoleDefaults ? fallbackSlots[tile.index] ?? '' : '') || '');
    const view = wantedId ? viewMap.get(wantedId) ?? null : null;
    let nextViewId = '';
    if (view && tile.index < options.roleMaxTiles) {
      const count = assignedCounts.get(view.viewId) ?? 0;
      if (count < viewMaxTiles(view, options.roleMaxTiles)) {
        nextViewId = view.viewId;
        assignedCounts.set(view.viewId, count + 1);
      }
    }
    const assignedView = nextViewId ? viewMap.get(nextViewId) ?? null : null;
    tile.viewId = nextViewId;
    tile.requestedRuleId = '';
    const modes = allowedOverlayModes(assignedView);
    tile.overlayMode =
      assignedView && saved?.overlayMode && modes.includes(saved.overlayMode)
        ? saved.overlayMode
        : defaultOverlayModeForView(assignedView);
  }

  const rawSelected = Number(filters.selectedTileIndex ?? filters.selectedTile ?? 0);
  const selectedTile = Math.max(0, Math.min(gridSize - 1, Number.isFinite(rawSelected) ? Math.floor(rawSelected) : 0));
  const wantedView = String(filters.selectedViewId || options.controller.tiles[selectedTile]?.viewId || '');
  const selectedViewId =
    (wantedView && viewMap.get(wantedView)?.viewId) ||
    options.controller.tiles[selectedTile]?.viewId ||
    options.views[0]?.viewId ||
    '';

  return {
    gridSize,
    density,
    dockSide,
    infoOverlay,
    selectedTile,
    selectedViewId,
  };
}

export interface ChannelPollerSnapshot {
  viewId: string;
  state: 'idle' | 'loading' | 'ready' | 'error';
  dashboardDenied: boolean;
  eventsHidden: boolean;
  payload: ClientEventsPayload | null;
}

// 선택 채널의 이벤트·대시보드 조회를 격리하고, 메타데이터 연속 수신 시 진행 중 요청을 취소하지 않는다.
export function createChannelDataPoller(options: {
  fetchImpl?: typeof fetch;
  minMetadataRefreshMs?: number;
  onState: (snapshot: ChannelPollerSnapshot) => void;
}) {
  const fetchFn = options.fetchImpl ?? fetch;
  const minRefreshMs = options.minMetadataRefreshMs ?? 2500;
  let currentView: ClientView | null = null;
  type Feed = 'events' | 'dashboard';
  type Result = {data: ClientEventsPayload | null; error: boolean; denied: boolean};
  const empty = (): Result => ({data: null, error: false, denied: false});
  let feeds: Record<Feed, Result> = {events: empty(), dashboard: empty()};
  let activeAbort: AbortController | null = null;
  let inFlight: Promise<void> | null = null;
  let lastCompletedAt = 0;
  let generation = 0;
  let disposed = false;

  const emit = (snapshot: ChannelPollerSnapshot) => {
    if (!disposed) options.onState(snapshot);
  };

  const poll = (now = Date.now()): Promise<void> => {
    if (disposed || !currentView?.viewId) return Promise.resolve();
    if (inFlight) return inFlight;

    const view = currentView;
    const viewId = view.viewId;
    const eventsHidden = view.showEvents === false;
    const dashboardDenied = view.showDashboard === false;
    const token = ++generation;
    const abort = new AbortController();
    activeAbort = abort;
    const current = () => !disposed && !abort.signal.aborted && generation === token;
    const publish = () => {
      const events = feeds.events.data;
      const dashboard = feeds.dashboard.data;
      const hideEvents = eventsHidden || feeds.events.denied;
      const hideDashboard = dashboardDenied || feeds.dashboard.denied;
      emit({
        viewId,
        state: feeds.events.error || feeds.dashboard.error ? 'error' : 'ready',
        eventsHidden: hideEvents,
        dashboardDenied: hideDashboard,
        payload: events || dashboard || (eventsHidden && dashboardDenied) ? {
          view,
          events: hideEvents ? {
            provided: false, recent: [], countsByType: [],
            sourceStatusDigest: dashboard?.events?.sourceStatusDigest,
            maintenanceDigest: dashboard?.events?.maintenanceDigest,
          } : {
            ...dashboard?.events, ...events?.events,
          },
          health: hideDashboard ? undefined : dashboard?.health ?? events?.health,
          analysis: hideDashboard ? undefined : dashboard?.analysis ?? events?.analysis,
          connection: hideDashboard ? undefined : dashboard?.connection ?? events?.connection,
          dashboard: hideDashboard ? undefined : dashboard?.dashboard ?? events?.dashboard,
        } : null,
      });
    };
    const read = async (kind: Feed) => {
      const url = kind === 'events' ? `/client/api/views/${encodeURIComponent(viewId)}/events?limit=6`
        : `/client/api/views/${encodeURIComponent(viewId)}/dashboard`;
      let result: Result;
      let received = false;
      try {
        const response = await fetchFn(url, {
          credentials: 'same-origin', cache: 'no-store', signal: abort.signal,
        });
        received = true;
        if (response.ok) {
          const data = await response.json() as ClientEventsPayload;
          result = data?.view?.viewId === viewId ? {data, error: false, denied: false}
            : {data: null, error: true, denied: true};
        } else if (response.status >= 500) {
          result = {...feeds[kind], error: true};
        } else {
          result = {data: null, error: true, denied: true};
        }
      } catch {
        result = received ? {data: null, error: true, denied: true} : {...feeds[kind], error: true};
      }
      if (!current()) return;
      feeds[kind] = result;
      // 권한 철회는 다른 엔드포인트가 아직 응답하지 않아도 즉시 화면에서 제거한다.
      publish();
    };
    const task = Promise.all([
      eventsHidden ? undefined : read('events'),
      dashboardDenied ? undefined : read('dashboard'),
    ]).then(() => {
      if (!current()) return;
      lastCompletedAt = Date.now();
      if (eventsHidden && dashboardDenied) publish();
      activeAbort = null;
      inFlight = null;
    });
    inFlight = task;
    return task;
  };

  return {
    setView(view: ClientView | null, now = Date.now()): Promise<void> {
      if (disposed) return Promise.resolve();
      const nextId = view?.viewId ?? '';
      const prevId = currentView?.viewId ?? '';
      if (!nextId) {
        generation += 1;
        activeAbort?.abort();
        activeAbort = null;
        inFlight = null;
        currentView = null;
        feeds = {events: empty(), dashboard: empty()};
        emit({
          viewId: '',
          state: 'idle',
          dashboardDenied: false,
          eventsHidden: false,
          payload: null,
        });
        return Promise.resolve();
      }
      if (nextId !== prevId || view?.showEvents !== currentView?.showEvents || view?.showDashboard !== currentView?.showDashboard) {
        generation += 1;
        activeAbort?.abort();
        activeAbort = null;
        inFlight = null;
        currentView = view;
        feeds = {events: empty(), dashboard: empty()};
        lastCompletedAt = 0;
        emit({
          viewId: nextId,
          state: view?.showEvents === false && view?.showDashboard === false ? 'ready' : 'loading',
          dashboardDenied: view?.showDashboard === false,
          eventsHidden: view?.showEvents === false,
          payload: null,
        });
      } else {
        currentView = view;
      }
      return poll(now);
    },
    poll,
    async refresh(): Promise<void> {
      const selected = currentView;
      if (inFlight) await inFlight;
      if (currentView === selected) await poll();
    },
    notifyMetadata(now = Date.now()): void {
      if (disposed || !currentView?.viewId || inFlight) return;
      if (lastCompletedAt > 0 && now - lastCompletedAt < minRefreshMs) return;
      void poll(now);
    },
    dispose(): void {
      disposed = true;
      generation += 1;
      activeAbort?.abort();
      activeAbort = null;
      inFlight = null;
    },
  };
}
