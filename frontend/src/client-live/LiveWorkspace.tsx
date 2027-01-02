// 파일 용도: 클라이언트 라이브 관제 화면의 전체 레이아웃, 카메라 트리, 비디오 월, 이벤트 도크와 수명을 소유한다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { mountLiveScreen } from './live-access';
import { eventLabel } from '../event-names';
import { useEnglish } from '../skip-link';
import {
  LIVE_LAYOUT_ENDPOINT,
  MAX_LIVE_TILES,
  allowedGridOptions,
  allowedOverlayModes,
  applyDeepLinkToTile,
  buildLiveLayoutPreferencePayload,
  clampLiveTileCount,
  defaultOverlayModeForView,
  defaultViewSlots,
  groupViewsBySite,
  isEmbeddedMonitorFrame,
  maxLiveTilesForRole,
  normalizeLiveLayoutPreference,
  overlayModeLabel,
  parseLiveDeepLink,
  resolveClientEventTimestamp,
  safeViewerText,
  sourceKindLabel,
  viewMaxTiles,
  type ClientEventItem,
  type ClientEventsPayload,
  type ClientView,
  type LiveLayoutPreference,
  type OverlayMode,
  type TileSnapshot,
} from './live-types.ts';
import {
  LiveSessionController,
  createChannelDataPoller,
  restoreLayoutOnController,
  snapshotTile,
} from './webrtc-session.ts';
import {createLayoutSaveQueue, liveCopyText} from './live-actions.ts';
import { LiveSummaries } from './LiveSummaries';
import './live-console.css';

function parseViewsFromBootstrap(): ClientView[] {
  const node = document.getElementById('views-data');
  if (!node?.textContent) return [];
  try {
    const parsed = JSON.parse(node.textContent) as { views?: unknown };
    return Array.isArray(parsed.views) ? (parsed.views as ClientView[]) : [];
  } catch {
    return [];
  }
}

function formatNumber(value: number | null, suffix = '', en = false): string {
  if (value === null || !Number.isFinite(value)) return en ? 'N/A' : '미제공';
  return `${Math.max(0, Math.round(value))}${suffix}`;
}

function statusLabel(tile: TileSnapshot, en: boolean): string {
  if (tile.stale) return en ? 'Stale' : '지연';
  const ko: Record<string, string> = {
    offline: '오프라인',
    connecting: '연결 중',
    live: '온라인',
    error: '오류',
  };
  const english: Record<string, string> = {
    offline: 'Offline',
    connecting: 'Connecting',
    live: 'Live',
    error: 'Error',
  };
  return (en ? english : ko)[tile.status] ?? tile.status;
}

function connectionLabel(tile: TileSnapshot, en: boolean): string {
  const raw = tile.connectionStatus || tile.status || 'offline';
  if (!tile.sessionId && ['offline', 'closed', 'disconnected'].includes(raw)) {
    return en ? 'Disconnected' : '연결 끊김';
  }
  if (en) return raw === 'metadata' ? 'Connected' : raw;
  const map: Record<string, string> = {
    offline: '연결 끊김',
    connecting: '연결 중',
    reconnecting: '재연결 중',
    connected: '연결됨',
    completed: '연결됨',
    metadata: '연결됨',
    'metadata-error': '메타데이터 오류',
    live: '온라인',
    error: '오류',
    failed: '실패',
    disconnected: '연결 끊김',
    closed: '종료됨',
  };
  return map[raw] ?? raw;
}

function liveEventLabel(eventType: string, en: boolean): string {
  const subject = eventType.replace(/[-_]/g, '');
  if (subject === 'person') return en ? 'Person detected' : '사람 감지';
  if (subject === 'vehicle') return en ? 'Vehicle detected' : '차량 감지';
  return eventLabel(eventType, en);
}

function gridOptionLabel(count: number, en: boolean): string {
  if (count === 1) return en ? '1x1' : '1개';
  if (count === 2) return '1x2';
  if (count === 4) return '2x2';
  if (count === 6) return '2x3';
  return '3x3';
}

export function LiveWorkspace({
  read,
  views,
  isPreviewMode,
  embeddedViewId,
  ops,
}: {
  read: typeof fetch;
  views: ClientView[];
  isPreviewMode: boolean;
  embeddedViewId: string;
  ops?: {
    preview: (viewId:string)=>string;
    events: {
      state:'loading'|'ready'|'error'|'partial';
      items:{event:ClientEventItem;camera:string;time?:number;href:string;photo?:ReactNode}[];
    };
    recording: (view:ClientView)=>ReactNode;
  };
}) {
  const en = useEnglish();
  const enRef = useRef(en);
  enRef.current = en;
  const t = (ko: string, english: string) => (en ? english : ko);

  const roleMaxTiles = maxLiveTilesForRole(isPreviewMode);
  const gridOptions = useMemo(() => allowedGridOptions(isPreviewMode), [isPreviewMode]);
  const viewMap = useMemo(() => new Map(views.map(v => [v.viewId, v])), [views]);
  const initialSlots = useMemo(() => defaultViewSlots(views, roleMaxTiles), [views, roleMaxTiles]);

  const [gridSize, setGridSize] = useState<number>(() => {
    if (embeddedViewId) return 1;
    return clampLiveTileCount(localStorage.getItem('mediaServerClientLiveGrid') || Math.min(4, roleMaxTiles), roleMaxTiles);
  });
  const [density, setDensity] = useState<'comfortable' | 'compact'>(() =>
    localStorage.getItem('mediaServerClientLiveDensity') === 'compact' ? 'compact' : 'comfortable',
  );
  const [dockSide, setDockSide] = useState<'left' | 'right'>(() =>
    localStorage.getItem('mediaServerClientLiveDockSide') === 'left' ? 'left'
      : localStorage.getItem('mediaServerClientLiveDockSide') === 'right' || !ops ? 'right' : 'left',
  );
  const [infoOverlay, setInfoOverlay] = useState<boolean>(
    () => localStorage.getItem('mediaServerClientLiveInfoOverlay') === 'on',
  );
  const [selectedTile, setSelectedTile] = useState<number | null>(() => (views.length > 0 ? 0 : null));
  const [searchTerm, setSearchTerm] = useState('');
  const [statusOpen, setStatusOpen] = useState(false);
  const statusToggle = useRef<HTMLButtonElement>(null);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (statusOpen) statusHeading.current?.focus({preventScroll:true});
  }, [statusOpen]);
  const closeStatus = () => {
    setStatusOpen(false);
    statusToggle.current?.focus();
  };
  const [dragViewId, setDragViewId] = useState('');
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [eventsPayload, setEventsPayload] = useState<ClientEventsPayload | null>(null);
  const [eventsState, setEventsState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [dashboardDenied, setDashboardDenied] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [copyFallbackText, setCopyFallbackText] = useState('');
  const copyGeneration = useRef(0);
  const layoutRevision = useRef(0);
  const savedRevision = useRef(0);
  const [prefStatus, setPrefStatus] = useState('');
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [userPref, setUserPref] = useState<LiveLayoutPreference | null>(null);
  const [rolePref, setRolePref] = useState<LiveLayoutPreference | null>(null);

  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const tileRefs = useRef<Array<HTMLElement | null>>([]);
  const selectedTileRef = useRef<number | null>(selectedTile);
  selectedTileRef.current = selectedTile;
  const gridSizeRef = useRef(gridSize);
  gridSizeRef.current = gridSize;
  const pollerRef = useRef<ReturnType<typeof createChannelDataPoller> | null>(null);

  const controllerRef = useRef<LiveSessionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new LiveSessionController(MAX_LIVE_TILES, initialSlots, {
      onChange: () => setTick(n => n + 1),
      onMetadata: tileIdx => {
        if (selectedTileRef.current === tileIdx) {
          pollerRef.current?.notifyMetadata();
        }
      },
      getVideo: tileIdx => videoRefs.current[tileIdx] ?? null,
      isEnglish: () => enRef.current,
    });
    for (const tile of controllerRef.current.tiles) {
      const view = viewMap.get(tile.viewId);
      if (view) tile.overlayMode = defaultOverlayModeForView(view);
    }
  }
  const controller = controllerRef.current;

  const tiles: TileSnapshot[] = useMemo(
    () => controller.tiles.slice(0, gridSize).map(snapshotTile),
    [controller, gridSize, tick],
  );

  const activeTile = selectedTile !== null && selectedTile < tiles.length ? tiles[selectedTile] : null;
  const selectedView = activeTile?.viewId ? viewMap.get(activeTile.viewId) ?? null : null;

  const problems = [
    {name:'error', count:tiles.filter(tile => tile.status === 'error').length, label:t('오류', 'Errors')},
    {name:'stale', count:tiles.filter(tile => tile.stale && tile.status !== 'error').length, label:t('지연', 'Delayed')},
  ];

  const applyPreferenceSafely = async (pref: LiveLayoutPreference | null, useRoleDefaults = false): Promise<boolean> => {
    const revision = layoutRevision.current;
    const isCurrent = () => revision === layoutRevision.current;
    const applied = await restoreLayoutOnController({
      isCurrent,
      controller,
      preference: pref,
      views,
      roleMaxTiles,
      currentGridSize: gridSizeRef.current,
      useRoleDefaults,
      embeddedViewId,
    });
    if (!applied || !isCurrent()) return false;
    setDensity(applied.density);
    localStorage.setItem('mediaServerClientLiveDensity', applied.density);
    setDockSide(applied.dockSide);
    localStorage.setItem('mediaServerClientLiveDockSide', applied.dockSide);
    setInfoOverlay(applied.infoOverlay);
    localStorage.setItem('mediaServerClientLiveInfoOverlay', applied.infoOverlay ? 'on' : 'off');
    if (!embeddedViewId) {
      setGridSize(applied.gridSize);
      gridSizeRef.current = applied.gridSize;
      localStorage.setItem('mediaServerClientLiveGrid', String(applied.gridSize));
    }
    setSelectedTile(applied.selectedTile);
    setTick(n => n + 1);
    return true;
  };

  const applyCurrentHashLink = async (autoStartEmbedded = false) => {
    const link = parseLiveDeepLink(location.hash);
    const linkedId = embeddedViewId || link.viewId;
    const linkedView = linkedId ? viewMap.get(linkedId) : undefined;
    if (!linkedView || controller.isEnded) return;
    const effectiveCount = embeddedViewId ? 1 : gridSizeRef.current;
    const existing = controller.tiles.slice(0, effectiveCount).find(tile => tile.viewId === linkedView.viewId);
    const targetIdx = existing ? existing.index : 0;
    const tile = controller.tiles[targetIdx];
    const switchingActiveTile = Boolean(
      (tile.sessionId || tile.pendingStart || controller.isReleasing(targetIdx)) &&
        (tile.viewId !== linkedView.viewId || (link.overlayMode && tile.overlayMode !== link.overlayMode) || (link.ruleId && tile.requestedRuleId !== link.ruleId)),
    );
    const apply = () => {
      if (targetIdx >= gridSizeRef.current) return;
      applyDeepLinkToTile(tile, linkedView, {
        viewId: linkedView.viewId,
        overlayMode: link.overlayMode,
        ruleId: link.ruleId,
      });
      setSelectedTile(targetIdx);
      setTick(n => n + 1);
      if (embeddedViewId && autoStartEmbedded) {
        void controller.startTile(0, linkedView, 1);
      } else if (switchingActiveTile || (ops && autoStartEmbedded &&
          new URLSearchParams(location.hash.slice(1)).get('start')==='1' && !tile.sessionId && !tile.pendingStart)) {
        void controller.startTile(targetIdx, linkedView, effectiveCount);
      }
    };
    if (switchingActiveTile) await controller.afterStop(targetIdx, apply);
    else { tile.intent++; apply(); }
  };

  // 초기 레이아웃 프리셋 로드 및 URL 해시(view/mode/rule) 연결
  useEffect(() => {
    let cancelled = false;
    const initialRevision = layoutRevision.current;
    const initialSavedRevision = savedRevision.current;
    const loadPrefs = async () => {
      if (embeddedViewId) {
        if (!cancelled && !controller.isEnded && initialRevision === layoutRevision.current) {
          await applyCurrentHashLink(true);
        }
        return;
      }
      let loaded = false;
      try {
        const res = await fetch(LIVE_LAYOUT_ENDPOINT, { credentials: 'same-origin', cache: 'no-store' });
        if (res.ok && !cancelled) {
          const data = (await res.json()) as {
            userPreference?: LiveLayoutPreference | null;
            rolePreset?: LiveLayoutPreference | null;
            activePreference?: LiveLayoutPreference | null;
          };
          loaded = true;
          const user = normalizeLiveLayoutPreference(data.userPreference ?? null);
          const role = normalizeLiveLayoutPreference(data.rolePreset ?? null);
          if (cancelled || initialSavedRevision !== savedRevision.current) return;
          setUserPref(user);
          setRolePref(role);
          if (initialRevision !== layoutRevision.current) return;
          const active = normalizeLiveLayoutPreference(data.activePreference ?? user ?? role);
          if (active && !embeddedViewId) {
            await applyPreferenceSafely(active, !user && Boolean(role));
          }
          if (!cancelled && initialRevision === layoutRevision.current) {
            setPrefStatus(user ? t('사용자 저장값', 'Saved') : role ? t('권한 기본값', 'Role preset') : t('브라우저 기본값', 'Default'));
          }
        }
      } catch {
        if (!cancelled && initialRevision === layoutRevision.current) setPrefStatus(t('로컬 설정', 'Default'));
      } finally {
        if (!cancelled && !controller.isEnded && initialRevision === layoutRevision.current) {
          await applyCurrentHashLink(true);
        }
        if (!cancelled && loaded) setPreferencesLoaded(true);
      }
    };
    const onHashChange = () => {
      if (!cancelled) { layoutRevision.current++; void applyCurrentHashLink(false); }
    };
    void loadPrefs();
    window.addEventListener('hashchange', onHashChange);
    return () => {
      cancelled = true;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  // 영상 DOM을 분리하기 전에 스트림·트랙을 끊고, 진행 중인 생성 응답도 무효화한다.
  useLayoutEffect(() => () => { void controller.leaveLivePage(); }, [controller]);

  // 선택 채널의 이벤트와 대시보드를 격리된 폴러로 조회한다.
  useEffect(() => {
    const poller = createChannelDataPoller({
      fetchImpl: read,
      minMetadataRefreshMs: 2500,
      onState: snapshot => {
        if (!snapshot.payload || snapshot.dashboardDenied || snapshot.eventsHidden) {
          ++copyGeneration.current;
          setCopyFallbackText('');
          setCopyFeedback('');
        }
        setEventsState(snapshot.state);
        setDashboardDenied(snapshot.dashboardDenied);
        setEventsPayload(snapshot.payload);
      },
    });
    pollerRef.current = poller;
    return () => {
      poller.dispose();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, []);

  useEffect(() => {
    void pollerRef.current?.setView(selectedView);
    if (!selectedView?.viewId) return;
    const timer = setInterval(() => {
      void pollerRef.current?.poll();
    }, 5000);
    return () => clearInterval(timer);
  }, [selectedView?.viewId, selectedView?.showDashboard, selectedView?.showEvents]);

  // 1초 주기로 WebRTC 통계와 메타데이터 지연을 갱신한다.
  useEffect(() => {
    const timer = setInterval(() => {
      void controller.refreshStats(gridSizeRef.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [controller]);

  // 이탈·로그아웃·임베디드 닫기 시 진행 중인 세션을 반드시 반환한다.
  useEffect(() => {
    const forms = Array.from(document.querySelectorAll<HTMLFormElement>('form[action="/logout"]'));
    const cleanups: Array<() => void> = [];
    for (const form of forms) {
      form.dataset.liveLogoutCleanupBound = '1';
      const onSubmit = (event: SubmitEvent) => {
        if (form.dataset.liveLogoutCleanupSubmitting === '1') return;
        event.preventDefault();
        form.dataset.liveLogoutCleanupSubmitting = '1';
        controller.leaveLivePage()
          .catch(() => {})
          .finally(() => HTMLFormElement.prototype.submit.call(form));
      };
      form.addEventListener('submit', onSubmit);
      cleanups.push(() => form.removeEventListener('submit', onSubmit));
    }

    const onMonitorClose = (event: Event) => {
      const detail = (event as CustomEvent<{ waitUntil?: (work: Promise<unknown>) => void }>).detail;
      detail?.waitUntil?.(controller.leaveLivePage());
    };
    if (embeddedViewId) {
      document.addEventListener('vms-monitor-close', onMonitorClose);
    }

    const onLinkClick = (event: MouseEvent) => {
      if (
        !controller.hasActiveWork() ||
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (
        !link ||
        link.origin !== location.origin ||
        link.pathname === location.pathname ||
        link.hasAttribute('download') ||
        (link.target && link.target !== '_self')
      ) {
        return;
      }
      event.preventDefault();
      void controller.leaveLivePage().then(() => location.assign(link.href));
    };

    const onVisibility = () => {
      if (document.hidden) void controller.stopAll();
    };
    const onBeforeUnload = () => controller.sendKeepaliveDeletes();
    const onPageHide = () => {
      void controller.leaveLivePage();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        controller.resetForPageShow();
        setTick(n => n + 1);
      }
    };

    document.addEventListener('click', onLinkClick);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      cleanups.forEach(fn => fn());
      if (embeddedViewId) document.removeEventListener('vms-monitor-close', onMonitorClose);
      document.removeEventListener('click', onLinkClick);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [controller, embeddedViewId]);

  const assignedCount = (viewId: string, excludeIdx = -1) =>
    controller.tiles.slice(0, gridSize).filter(tile => tile.index !== excludeIdx && tile.viewId === viewId).length;

  const activeCount = (viewId: string, excludeIdx = -1) =>
    controller.tiles
      .slice(0, gridSize)
      .filter(tile => tile.index !== excludeIdx && tile.viewId === viewId && (tile.sessionId || tile.pendingStart))
      .length;

  const assignViewToTile = async (index: number, viewId: string, start = true) => {
    layoutRevision.current++;
    const view = viewMap.get(viewId);
    const tile = controller.tiles[index];
    if (!view || !tile) return;
    const limit = viewMaxTiles(view, roleMaxTiles);
    if (tile.viewId !== view.viewId && assignedCount(view.viewId, index) >= limit) {
      tile.status = 'error';
      tile.connectionStatus = en ? `Max ${limit}` : `최대 ${limit}개`;
      setTick(n => n + 1);
      return;
    }
    await controller.afterStop(index, () => {
      if (index >= gridSizeRef.current || assignedCount(viewId, index) >= limit) return;
      tile.viewId = view.viewId;
      tile.requestedRuleId = '';
      tile.overlayMode = defaultOverlayModeForView(view);
      tile.status = 'offline';
      tile.connectionStatus = 'offline';
      tile.lastError = '';
      setSelectedTile(index);
      setPrefStatus(t('저장 안 됨', 'Unsaved'));
      setTick(n => n + 1);
      if (start) {
        void controller.startTile(index, view, gridSizeRef.current);
      }
    }, true);
  };

  const togglePlayback = async (index: number) => {
    layoutRevision.current++;
    const tile = controller.tiles[index];
    if (!tile) return;
    if (tile.sessionId || tile.pendingStart) {
      await controller.stopTile(index);
      return;
    }
    const view = viewMap.get(tile.viewId) ?? null;
    if (!view) return;
    const limit = viewMaxTiles(view, roleMaxTiles);
    if (activeCount(view.viewId, index) >= limit) {
      tile.status = 'error';
      tile.connectionStatus = en ? `Max ${limit}` : `최대 ${limit}개`;
      setTick(n => n + 1);
      return;
    }
    setSelectedTile(index);
    await controller.startTile(index, view, gridSizeRef.current);
  };

  const restartTile = async (index: number) => {
    layoutRevision.current++;
    const tile = controller.tiles[index];
    const view = tile ? viewMap.get(tile.viewId) ?? null : null;
    if (!tile || !view) return;
    tile.restartCount += 1;
    await controller.afterStop(index, () => {
      if (index < gridSizeRef.current) void controller.startTile(index, view, gridSizeRef.current);
    }, true);
  };

  const disconnectTile = async (index: number) => {
    layoutRevision.current++;
    await controller.stopTile(index, { clearSlot: true });
    setPrefStatus(t('저장 안 됨', 'Unsaved'));
  };

  const changeOverlayMode = async (index: number, mode: OverlayMode) => {
    layoutRevision.current++;
    const tile = controller.tiles[index];
    const view = tile ? viewMap.get(tile.viewId) ?? null : null;
    if (!tile || !view) return;
    const modes = allowedOverlayModes(view, tile.requestedRuleId);
    if (!modes.includes(mode) || tile.overlayMode === mode) return;
    const wasActive = Boolean(tile.sessionId || tile.pendingStart || controller.isReleasing(index));
    tile.overlayMode = mode;
    setPrefStatus(t('저장 안 됨', 'Unsaved'));
    setTick(n => n + 1);
    if (wasActive) await restartTile(index);
  };

  const changeGridSize = async (next: number) => {
    layoutRevision.current++;
    const clamped = clampLiveTileCount(next, roleMaxTiles);
    const removed = controller.tiles.slice(clamped, gridSize);
    setGridSize(clamped);
    gridSizeRef.current = clamped;
    localStorage.setItem('mediaServerClientLiveGrid', String(clamped));
    setPrefStatus(t('저장 안 됨', 'Unsaved'));
    if (selectedTile !== null && selectedTile >= clamped) {
      setSelectedTile(clamped > 0 ? 0 : null);
    }
    await Promise.all(removed.map(tile => controller.stopTile(tile.index)));
  };

  const saveQueue = useMemo(() => createLayoutSaveQueue(async (body: LiveLayoutPreference) => {
    const res = await fetch(LIVE_LAYOUT_ENDPOINT, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json().catch(() => null)) as {
      userPreference?: LiveLayoutPreference | null;
      rolePreset?: LiveLayoutPreference | null;
    } | null;
    return {user:normalizeLiveLayoutPreference(payload?.userPreference ?? body) ?? body,
      role:normalizeLiveLayoutPreference(payload?.rolePreset ?? null)};
  }), []);

  const saveLayout = async () => {
    layoutRevision.current++;
    setPrefStatus(t('저장 중', 'Saving…'));
    const body = buildLiveLayoutPreferencePayload({
      gridSize,
      density,
      dockSide,
      infoOverlay,
      selectedTile,
      selectedViewId: selectedView?.viewId ?? '',
      tiles: controller.tiles.slice(0, gridSize).map(tile => ({
        index: tile.index,
        viewId: tile.viewId,
        overlayMode: tile.overlayMode,
      })),
    });
    const result = await saveQueue(body);
    if (!result.current) return;
    if (result.ok) {
      savedRevision.current++;
      setUserPref(result.value.user);
      if (result.value.role) setRolePref(result.value.role);
    }
    setPrefStatus(previous => previous === t('저장 중', 'Saving…')
      ? result.ok ? t('저장됨', 'Saved') : t('저장 실패', 'Save failed') : previous);
  };

  const copySummary = async (kind: 'status' | 'events') => {
    const token = ++copyGeneration.current;
    const owned = eventsPayload?.view?.viewId === selectedView?.viewId ? eventsPayload : null;
    const text = liveCopyText(kind, owned ?? (selectedView ? {view:selectedView} : null), en);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard-unavailable');
      await navigator.clipboard.writeText(text);
      if (token !== copyGeneration.current) return;
      setCopyFallbackText('');
      setCopyFeedback(kind === 'status' ? t('상태 요약 복사 완료', 'Status copied.') : t('이벤트 요약 복사 완료', 'Events copied.'));
    } catch {
      if (token !== copyGeneration.current) return;
      setCopyFallbackText(text);
      setCopyFeedback(t('아래 텍스트를 선택해 직접 복사하세요.', 'Select the text below to copy manually.'));
    }
  };

  const focusTile = (nextIndex: number) => {
    const clamped = Math.max(0, Math.min(gridSize - 1, nextIndex));
    setSelectedTile(clamped);
    tileRefs.current[clamped]?.focus({ preventScroll: true });
  };

  const siteGroups = useMemo(() => groupViewsBySite(views, en), [views, en]);
  const term = searchTerm.trim().toLocaleLowerCase();
  const visibleCameraCount = useMemo(
    () =>
      siteGroups.reduce(
        (acc, site) =>
          acc +
          site.floors.reduce(
            (n, floor) =>
              n +
              floor.items.filter(v =>
                [v.viewId, v.displayName ?? '', sourceKindLabel(v.sourceKind, en, v), floor.floor, site.site].some(field =>
                  field.toLocaleLowerCase().includes(term),
                ),
              ).length,
            0,
          ),
        0,
      ),
    [siteGroups, term, en],
  );

  if (views.length === 0) {
    return (
      <div className="live-empty-panel" data-testid="client-live-action-reduction">
        {!ops && <h2 className="sr-only" aria-label={t('라이브', 'Live')} />}
        <h3>{t('시청 가능한 채널이 없습니다', 'No live channels available')}</h3>
        <p>
          {isPreviewMode
            ? t('미리보기할 채널이 없습니다. 운영 화면에서 채널을 등록하고 권한을 연결하세요.', 'No channels are available for preview. Register channels in Ops first.')
            : t('라이브를 시청하려면 관리자에게 채널 접근 권한을 요청하세요.', 'Request channel access from an administrator to watch live video.')}
        </p>
        <a className="button button-primary" href={isPreviewMode ? '/ops/sources' : '/client/request-access'}>
          {isPreviewMode ? t('채널 관리', 'Manage channels') : t('접근 요청', 'Request access')}
        </a>
      </div>
    );
  }

  // 현재 선택된 채널과 일치하는 페이로드만 화면에 노출해 채널 전환 중 교차 오염을 차단한다.
  const activeChannelPayload =
    selectedView && eventsPayload?.view?.viewId === selectedView.viewId ? eventsPayload : null;
  const selectedCamera=selectedView ? safeViewerText(selectedView.displayName,selectedView.viewId) : '';
  const recentEvents = ops?.events.items ?? (selectedView && selectedView.showEvents!==false
    ? (activeChannelPayload?.events?.recent ?? []).map(event=>({
      event,camera:selectedCamera,time:resolveClientEventTimestamp(event) ?? undefined,
      href:'/client/events#'+new URLSearchParams({view:selectedView.viewId,...(event.eventId?{event:event.eventId}:{})}),
      photo:null,
    })) : []);
  const feedState=ops?.events.state ?? eventsState;
  const feedDisabled=!ops && selectedView?.showEvents===false;
  const eventHeading=ops || !selectedCamera ? t('최근 이벤트','Recent events')
    : t(`${selectedCamera} 최근 이벤트`,`Recent events for ${selectedCamera}`);
  const infoToggleLabel = infoOverlay ? t('정보 오버레이 숨김', 'Hide info overlay') : t('정보 오버레이 표시', 'Show info overlay');

  const toolbar = (
    <div className="live-toolbar client-live-toolbar" data-i18n-skip="">
      <div className="live-toolbar-brand">
        {ops ? <h2>{t('라이브', 'Live')}</h2> : <h2 className="sr-only" aria-label={t('라이브', 'Live')} />}
        <div id="liveSummary" aria-live="polite">
          {problems.filter(problem => problem.count > 0).map(problem => <span key={problem.name} data-problem={problem.name}>
            {problem.label} <strong data-summary={problem.name}>{problem.count}</strong>
          </span>)}
        </div>
      </div>
      <div className="live-toolbar-controls">
        <label>
          {t('화면 분할', 'Layout')}
          <select
            id="liveGridSize"
            aria-label={t('화면 분할', 'Layout')}
            value={String(gridSize)}
            onChange={event => void changeGridSize(Number(event.target.value))}
          >
            {gridOptions.map(count => (
              <option key={count} value={String(count)}>
                {gridOptionLabel(count, en)}
              </option>
            ))}
          </select>
        </label>
        <button id="liveSaveLayoutPreference" data-layout-loaded={preferencesLoaded} type="button" onClick={() => void saveLayout()}>
          {t('배치 저장', 'Save layout')}
        </button>
        <span className="sr-only" aria-live="polite">{prefStatus}</span>
        <details className="workspace-actions" onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary>{t('더보기', 'More')}</summary>
          <div className="workspace-actions-menu">
            {ops && selectedView && <a className="live-preview-link" data-live-client-preview="" href={ops.preview(selectedView.viewId)}>
              {t('시청자 미리보기', 'Viewer preview')}
            </a>}
            <label>
              {t('밀도', 'Density')}
              <select
                id="liveDensity"
                aria-label={t('밀도', 'Density')}
                value={density}
                onChange={event => {
                  const next = event.target.value === 'compact' ? 'compact' : 'comfortable';
                  setDensity(next);
                  layoutRevision.current++;
                  setPrefStatus(t('저장 안 됨', 'Unsaved'));
                  localStorage.setItem('mediaServerClientLiveDensity', next);
                }}
              >
                <option value="comfortable">{t('표준', 'Standard')}</option>
                <option value="compact">{t('고밀도', 'Compact')}</option>
              </select>
            </label>
            <label>
              {t('도크', 'Dock')}
              <select
                id="liveDockSide"
                aria-label={t('소스 도크 위치', 'Camera dock position')}
                value={dockSide}
                onChange={event => {
                  const next = event.target.value === 'right' ? 'right' : 'left';
                  setDockSide(next);
                  layoutRevision.current++;
                  setPrefStatus(t('저장 안 됨', 'Unsaved'));
                  localStorage.setItem('mediaServerClientLiveDockSide', next);
                }}
              >
                <option value="left">{t('왼쪽', 'Left')}</option>
                <option value="right">{t('오른쪽', 'Right')}</option>
              </select>
            </label>
            <label className="live-info-toggle" title={infoToggleLabel}>
              <input
                id="liveInfoOverlayToggle"
                type="checkbox"
                aria-label={infoToggleLabel}
                checked={infoOverlay}
                onChange={event => {
                  const checked = event.target.checked;
                  setInfoOverlay(checked);
                  layoutRevision.current++;
                  setPrefStatus(t('저장 안 됨', 'Unsaved'));
                  localStorage.setItem('mediaServerClientLiveInfoOverlay', checked ? 'on' : 'off');
                }}
              />
              <span>{infoToggleLabel}</span>
            </label>
            <div id="liveCopyActions" className="client-copy-actions live-copy-actions" data-live-copy-actions="">
              <button id="liveRefresh" type="button" onClick={() => void pollerRef.current?.refresh()}>
                {t('새로고침', 'Refresh')}
              </button>
              <button type="button" data-client-copy="status" onClick={() => void copySummary('status')}>
                {t('상태 복사', 'Copy status')}
              </button>
              <button type="button" data-client-copy="events" onClick={() => void copySummary('events')}>
                {t('이벤트 복사', 'Copy events')}
              </button>
            </div>
            <div className="live-layout-presets" data-testid="client-live-layout-presets"
              data-preset-contract="user-preference,role-preset" data-preference-endpoint={LIVE_LAYOUT_ENDPOINT}>
              <span data-role="layout-preset-status" role="status">{prefStatus || t('기본 배치', 'Default layout')}</span>
                <button
                  id="liveApplyUserLayoutPreference"
                  type="button"
                  disabled={!userPref}
                  onClick={() => {
                    layoutRevision.current++;
                    void applyPreferenceSafely(userPref, false).then(ok => {
                      if (ok) setPrefStatus(t('사용자 저장값', 'Saved'));
                    });
                  }}
                >
                  {t('저장 복원', 'Restore saved')}
                </button>
                <button
                  id="liveApplyRoleLayoutPreset"
                  type="button"
                  disabled={!rolePref}
                  onClick={() => {
                    layoutRevision.current++;
                    void applyPreferenceSafely(rolePref, true).then(ok => {
                      if (ok) setPrefStatus(t('권한 기본값', 'Role default'));
                    });
                  }}
                >
                  {t('권한 기본', 'Role default')}
                </button>
            </div>
            <button
              id="liveAllStop"
              className="live-danger-btn"
                type="button"
              onClick={() => void controller.stopAll()}
            >
              {t('전체 연결 해제', 'Disconnect all')}
            </button>
          </div>
        </details>
      </div>
    </div>
  );
  const toolbarHost = document.getElementById('console-toolbar-host');

  return (
    <div
      className="live-console-shell client-live-workspace"
      data-live-surface={ops?'ops':'client'}
      data-testid="client-live-action-reduction"
      data-viewer-flow="video-first"
      data-client-redaction-review="viewer-safe-no-locator-debug"
      data-admin-preview-review="preview-aware"
      data-action-model="source-drag,tile-selection,icon-actions,keyboard-shortcuts"
      data-disconnect-contract="tile-disconnect-clears-slot,workspace-disconnect-keeps-layout"
      data-i18n-skip=""
    >
      {toolbarHost && !embeddedViewId ? createPortal(toolbar, toolbarHost) : toolbar}

      {copyFeedback && (
        <p className="live-copy-feedback" role="status">
          {copyFeedback}
        </p>
      )}
      {copyFallbackText && (
        <div className="clipboard-fallback" data-client-copy-fallback="true">
          <strong>{t('수동 복사용 텍스트', 'Manual copy text')}</strong>
          <textarea readOnly aria-label={t('수동 복사용 텍스트', 'Manual copy text')} value={copyFallbackText} />
          <button type="button" data-clipboard-fallback-close="" onClick={() => setCopyFallbackText('')}>
            {t('닫기', 'Close')}
          </button>
        </div>
      )}

      {/* 본문 분할: 독립 카메라/이벤트 도크 + 풀블리드 비디오 월 */}
      <div
        className="live-workspace-layout client-live-layout"
        data-testid="client-live-workspace"
        data-workspace-model="source-tree,drag-drop-grid,multi-source"
        data-dock-side={dockSide}
      >
        <aside
          className="live-source-dock client-live-dock"
          data-testid="client-live-source-tree"
          data-viewer-redaction="source-url-hidden"
          data-client-redaction-review="viewer-safe-no-locator-debug"
          data-admin-preview-review="preview-aware"
          aria-label={t('카메라 목록', 'Camera list')}
        >
          <div className="live-dock-section live-source-tree-wrap">
            <div className="live-source-dock-head">
              <h3>{t('카메라', 'Cameras')}</h3>
              {!ops && <button type="button" ref={statusToggle} disabled={!selectedView} aria-controls="liveSelectedDetail"
                aria-expanded={statusOpen} data-live-status-toggle="" onClick={() => statusOpen ? closeStatus() : setStatusOpen(true)}>
                {t('상태 보기', 'View status')}
              </button>}
            </div>
            <div className="live-source-search" role="search">
              <input
                id="liveSourceSearch"
                type="search"
                value={searchTerm}
                onChange={event => setSearchTerm(event.target.value)}
                placeholder={t('카메라 검색', 'Find a camera')}
                aria-label={t('카메라 검색', 'Find a camera')}
              />
            </div>
            {term && visibleCameraCount === 0 && (
              <p role="status" className="live-summary-empty">
                {t('검색한 카메라가 없습니다.', 'No matching cameras.')}
              </p>
            )}
            <div
              className="live-source-tree"
              role="tree"
              aria-label={t('카메라', 'Cameras')}
              data-tree-model="group/site/floor/source"
            >
              {siteGroups.map(site => (
                <details className="live-source-group" data-tree-level="site" open key={site.site}>
                  <summary>
                    {site.site} <span>{site.floors.reduce((n, floor) => n + floor.items.length, 0)}</span>
                  </summary>
                  {site.floors.map(floor => (
                    <details className="live-source-group live-source-floor" data-tree-level="floor" open key={floor.floor}>
                      <summary>
                        {floor.floor} <span>{floor.items.length}</span>
                      </summary>
                      <div className="live-source-leaves" role="group">
                        {floor.items.map(view => {
                          const assigned = assignedCount(view.viewId);
                          const limit = viewMaxTiles(view, roleMaxTiles);
                          const selected = activeTile?.viewId === view.viewId;
                          const atLimit = assigned >= limit;
                          const disabled = atLimit && !selected;
                          const cameraTile = tiles.find(tile => tile.viewId === view.viewId && (tile.sessionId || tile.pendingStart || tile.status === 'error'));
                          const cameraStatus = cameraTile?.stale ? 'stale' : cameraTile?.status ?? 'idle';
                          const cameraProblem = cameraTile && cameraStatus !== 'live' ? statusLabel(cameraTile, en) : '';
                          const visible = [
                            view.viewId,
                            view.displayName ?? '',
                            sourceKindLabel(view.sourceKind, en, view),
                            floor.floor,
                            site.site,
                          ].some(val => val.toLocaleLowerCase().includes(term));
                          return (
                            <button
                              key={view.viewId}
                              type="button"
                              role="treeitem"
                              draggable={!disabled}
                              hidden={!visible}
                              className={`live-source-node${selected ? ' active' : ''}${assigned ? ' assigned' : ''}`}
                              data-source-view={view.viewId}
                              title={atLimit ? t(`채널 제한: ${assigned}/${limit}`, `Camera limit: ${assigned}/${limit}`) : undefined}
                              aria-selected={selected}
                              aria-disabled={disabled}
                              onClick={() => {
                                if (disabled) return;
                                const targetIdx = selectedTile !== null && selectedTile < gridSize ? selectedTile : 0;
                                void assignViewToTile(targetIdx, view.viewId, true);
                              }}
                              onDragStart={event => {
                                event.dataTransfer.effectAllowed = 'copy';
                                event.dataTransfer.setData('text/plain', view.viewId);
                                event.dataTransfer.setData('application/x-media-server-view', view.viewId);
                                setDragViewId(view.viewId);
                              }}
                              onDragEnd={() => {
                                setDragViewId('');
                                setDropTarget(null);
                              }}
                            >
                              <span className="live-presence" data-signal={cameraStatus} aria-hidden="true" />
                              <span className="live-source-title">{safeViewerText(view.displayName, view.viewId)}</span>
                              {cameraProblem && <span className="live-camera-warning">{cameraProblem}</span>}
                              {atLimit && <span className="live-camera-limit" data-role="assigned-count">
                                {t(`한도 ${assigned}/${limit}`, `Limit ${assigned}/${limit}`)}
                              </span>}
                            </button>
                          );
                        })}
                      </div>
                    </details>
                  ))}
                </details>
              ))}
            </div>
          </div>

          <section
            className="live-dock-event-feed client-live-event-dock"
            data-testid="client-live-dock-event-feed"
            data-redaction="viewer-safe-events"
            data-client-redaction-review="viewer-safe-no-locator-debug"
            data-admin-preview-review="preview-aware"
            aria-live="polite"
          >
            <div className="live-dock-event-head">
              <h3>{eventHeading}</h3>
              <span className="live-count-chip" data-role="event-feed-status">
                {feedState === 'loading'
                  ? t('갱신 중', 'Updating')
                  : feedState === 'error'
                    ? t('오류', 'Error')
                    : feedState==='partial' ? t('일부 조회','Partial')
                    : feedDisabled
                      ? t('꺼짐', 'Off')
                      : recentEvents.length > 0
                        ? t(`${recentEvents.length}건`, `${recentEvents.length}`)
                        : t('대기', 'Idle')}
              </span>
            </div>
            <div id="liveDockEvents" className="live-dock-events-list">
              {!ops && !selectedView ? (
                <p className="live-summary-empty">{t('채널을 선택하면 최근 이벤트가 표시됩니다.', 'Select a channel to view recent events.')}</p>
              ) : feedDisabled ? (
                <p className="live-summary-empty">{t('이 채널은 이벤트 표시가 비활성화돼 있습니다.', 'Events are hidden for this channel.')}</p>
              ) : recentEvents.length === 0 ? (
                <p className="live-summary-empty">{feedState==='loading'
                  ? t('이벤트를 불러오는 중입니다.', 'Loading events…')
                  : feedState==='error'
                    ? t('이벤트를 불러오지 못했습니다. 연결 상태를 확인하세요.', 'Unable to load events.')
                    : feedState==='partial' ? t('최근 기록 일부만 확인했습니다.', 'Partial results from recent records.')
                    : ops ? t('최근 이벤트가 없습니다.', 'No recent events.')
                      : t('선택한 채널의 최근 이벤트가 없습니다.', 'No recent events for this channel.')}</p>
              ) : (
                recentEvents.map(({event:ev,camera,time,href,photo}, idx) => {
                  const kind = (ev.className || '').toLowerCase();
                  const rawType = ev.eventType || ev.type;
                  const eventType = typeof rawType === 'string' ? rawType.toLowerCase() : '';
                  const subject = (eventType === '' || eventType === 'presence') && (kind === 'person' || kind === 'vehicle');
                  const title = liveEventLabel(subject ? kind : eventType, en);
                  const when = time!==undefined && (ops || time > 1_000_000_000_000) && time <= 8_640_000_000_000_000 ? new Date(time) : null;
                  return (
                    <article key={ops ? href : JSON.stringify([href,ev.updateTime,idx])} className="live-dock-event"
                      data-alert={eventType === 'intrusion' ? '' : undefined}>
                      <a className="live-event-open" href={href}>
                        {photo}
                        <div className="live-event-copy">
                          <strong>{title}</strong>
                          <span className="live-event-camera">{camera}</span>
                        </div>
                        {when && <time className="live-dock-event-time" dateTime={when.toISOString()}>
                          {when.toLocaleTimeString(en ? 'en-GB' : 'ko', {hour:'2-digit',minute:'2-digit',hour12:false})}
                        </time>}
                      </a>
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </aside>

        <section className="live-workspace-main client-live-primary" aria-label={t('라이브 워크스페이스', 'Live workspace')}>
          <div
            className="live-grid client-live-video-grid"
            data-testid="client-live-drop-grid"
            data-grid-size={String(gridSize)}
            data-density={density}
          >
            {tiles.map(tile => {
              const view = tile.viewId ? viewMap.get(tile.viewId) ?? null : null;
              const isSelected = activeTile?.index === tile.index;
              const modes = allowedOverlayModes(view, tile.requestedRuleId);
              const playing = Boolean(tile.sessionId || tile.pendingStart);
              const limitReached = Boolean(view && !playing && activeCount(view.viewId, tile.index) >= viewMaxTiles(view, roleMaxTiles));
              const viewTitle = view
                ? safeViewerText(view.displayName, view.viewId)
                : tile.viewId
                  ? safeViewerText(tile.viewId, en ? 'No source' : '소스 없음')
                  : en
                    ? 'No source'
                    : '소스 없음';
              const labelStatus = statusLabel(tile, en);
              const connLabel = connectionLabel(tile, en);
              const metaLabel = tile.stale ? t('지연', 'Stale') : tile.sessionId ? t('정상', 'OK') : t('미제공', 'N/A');
              const playLabel = playing
                ? t(`타일 ${tile.index + 1} 정지`, `Stop tile ${tile.index + 1}`)
                : t(`타일 ${tile.index + 1} 재생`, `Play tile ${tile.index + 1}`);
              const clearLabel=t(`타일 ${tile.index + 1} 비우기`, `Clear tile ${tile.index + 1}`);

              return (
                <article
                  key={tile.index}
                  ref={el => {
                    tileRefs.current[tile.index] = el;
                  }}
                  className={`tile live-drop-tile${isSelected ? ' selected' : ''}`}
                  data-tile={String(tile.index)}
                  data-view-id={tile.viewId}
                  data-tile-status={tile.status}
                  data-signal={tile.stale ? 'stale' : tile.status}
                  data-drop-state={dropTarget === tile.index ? 'over' : 'idle'}
                  data-info-overlay={infoOverlay ? 'visible' : 'hidden'}
                  tabIndex={0}
                  role="group"
                  aria-label={t(`타일 ${tile.index + 1}: ${viewTitle} · ${labelStatus}`, `Tile ${tile.index + 1}: ${viewTitle} · ${labelStatus}`)}
                  aria-describedby={`liveTileStatus${tile.index}`}
                  aria-current={isSelected ? 'true' : 'false'}
                  onClick={event => {
                    if (!(event.target instanceof Element && event.target.closest('button, select'))) {
                      setSelectedTile(tile.index);
                    }
                  }}
                  onDragEnter={event => {
                    const id = event.dataTransfer.getData('text/plain') || dragViewId;
                    if (!id || !viewMap.has(id)) return;
                    event.preventDefault();
                    setDropTarget(tile.index);
                  }}
                  onDragOver={event => {
                    const id = event.dataTransfer.getData('text/plain') || dragViewId;
                    if (!id || !viewMap.has(id)) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'copy';
                    setDropTarget(tile.index);
                  }}
                  onDragLeave={event => {
                    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                    setDropTarget(prev => (prev === tile.index ? null : prev));
                  }}
                  onDrop={event => {
                    const id = event.dataTransfer.getData('text/plain') || dragViewId;
                    if (!id || !viewMap.has(id)) return;
                    event.preventDefault();
                    setDropTarget(null);
                    void assignViewToTile(tile.index, id, true);
                  }}
                  onKeyDown={event => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedTile(tile.index);
                    } else if (event.key === 's' || event.key === 'S') {
                      event.preventDefault();
                      void togglePlayback(tile.index);
                    } else if (event.key === 'r' || event.key === 'R') {
                      event.preventDefault();
                      void restartTile(tile.index);
                    } else if (event.key === 'Delete' || event.key === 'Backspace') {
                      event.preventDefault();
                      void disconnectTile(tile.index);
                    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                      event.preventDefault();
                      focusTile(tile.index + 1);
                    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      focusTile(tile.index - 1);
                    } else if (event.key === 'Home') {
                      event.preventDefault();
                      focusTile(0);
                    } else if (event.key === 'End') {
                      event.preventDefault();
                      focusTile(gridSize - 1);
                    }
                  }}
                >
                  <div className="tile-stage">
                    <video
                      ref={el => {
                        videoRefs.current[tile.index] = el;
                        controller.attachVideoElement(tile.index, el);
                      }}
                      playsInline
                      muted
                      autoPlay
                    />
                    <div className="tile-head">
                      <div className="tile-title">
                        <span className="live-presence" data-signal={tile.stale ? 'stale' : tile.status} aria-hidden="true" />
                        <h3 data-role="view-label">{viewTitle}</h3>
                        <span data-role="status" className={tile.status === 'live' && !tile.stale ? 'sr-only' : 'live-camera-warning'}>
                          {labelStatus}
                        </span>
                      </div>
                      <div className="tile-actions" aria-label={t(`타일 ${tile.index + 1} 작업`, `Tile ${tile.index + 1} controls`)}>
                        {modes.length > 1 && (
                          <div
                            className="tile-mode-controls"
                            data-testid="client-live-va-overlay-toggle"
                            data-role="mode-buttons"
                            aria-label={t(`타일 ${tile.index + 1} VA 오버레이`, `Tile ${tile.index + 1} VA overlay`)}
                          >
                            {(['raw', 'va-overlay', 'va-rule'] as const).map(mode => {
                              if (!modes.includes(mode)) return null;
                              const shortLabel = mode === 'raw' ? t('원본', 'Raw') : mode === 'va-overlay' ? 'VA' : t('VA 룰', 'Rule');
                              return (
                                <button
                                  key={mode}
                                  type="button"
                                  className="tile-mode-button"
                                  data-mode-action={mode}
                                  aria-pressed={tile.overlayMode === mode}
                                  title={overlayModeLabel(mode, en)}
                                  onClick={() => void changeOverlayMode(tile.index, mode)}
                                >
                                  {shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        <button
                          type="button"
                          className="tile-icon-btn icon-button tile-action-primary"
                          data-action="toggle-playback"
                          disabled={!view || limitReached}
                          title={playLabel}
                          aria-label={playLabel}
                          onClick={() => void togglePlayback(tile.index)}
                        >
                          <span data-role="tile-playback-icon" data-icon={playing ? 'stop' : 'play'} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="tile-icon-btn icon-button"
                          data-action="restart"
                          disabled={!view}
                          title={t(`타일 ${tile.index + 1} 새로고침`, `Restart tile ${tile.index + 1}`)}
                          aria-label={t(`타일 ${tile.index + 1} 새로고침`, `Restart tile ${tile.index + 1}`)}
                          onClick={() => void restartTile(tile.index)}
                        >
                          <span aria-hidden="true">↻</span>
                        </button>
                        <button
                          type="button"
                          className="tile-icon-btn icon-button"
                          data-action="stop"
                          data-disconnect-scope="tile"
                          disabled={!tile.viewId}
                          title={clearLabel}
                          aria-label={clearLabel}
                          onClick={() => void disconnectTile(tile.index)}
                        >
                          <span aria-hidden="true" data-icon="clear">×</span>
                        </button>
                      </div>
                    </div>

                    {!tile.sessionId && (
                      <span data-role="placeholder">{tile.lastError || (view ? labelStatus : t('채널을 선택하거나 드롭하세요', 'Select or drop a channel'))}</span>
                    )}

                    <div
                      className="tile-info-overlay"
                      data-testid="client-live-tile-info-overlay"
                      data-role="info-overlay"
                      data-overlay-trigger="info-toggle"
                      hidden={!infoOverlay}
                    >
                      <div className="tile-info-overlay-head">
                        <strong data-overlay="title">{viewTitle}</strong>
                        <span data-overlay="connection">{connLabel}</span>
                      </div>
                      <div className="tile-info-overlay-grid">
                        <span>
                          FPS <strong data-overlay="fps">{formatNumber(tile.playbackStats.fps, ' fps', en)}</strong>
                        </span>
                        <span>
                          {t('비트레이트', 'Bitrate')}{' '}
                          <strong data-overlay="bitrate">{formatNumber(tile.playbackStats.bitrateKbps, ' kbps', en)}</strong>
                        </span>
                        <span>
                          {t('드롭', 'Dropped')}{' '}
                          <strong data-overlay="dropped">{formatNumber(tile.playbackStats.droppedFrames, '', en)}</strong>
                        </span>
                        <span>
                          {t('프리즈', 'Freeze')}{' '}
                          <strong data-overlay="freeze">
                            {tile.stale ? t('지연', 'Stale') : formatNumber(tile.playbackStats.freezeCount, '', en)}
                          </strong>
                        </span>
                        <span>
                          {t('재연결', 'Reconnect')} <strong data-overlay="reconnect">{tile.restartCount}</strong>
                        </span>
                        <span>
                          {t('VA/이벤트', 'VA/Event')}{' '}
                          <strong data-overlay="badge">
                            {(tile.eventCount ?? 0) > 0 ? t('이벤트', 'Event') : (tile.trackCount ?? 0) > 0 ? 'VA' : t('대기', 'Idle')}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="tile-status" hidden>
                    <div className="metric">
                      <span>{t('연결', 'Link')}</span>
                      <strong data-role="connection">{connLabel}</strong>
                    </div>
                    <div className="metric">
                      <span>{t('트랙', 'Tracks')}</span>
                      <strong data-role="tracks">{tile.trackCount ?? '—'}</strong>
                    </div>
                    <div className="metric">
                      <span>{t('이벤트', 'Events')}</span>
                      <strong data-role="events">{tile.eventCount ?? '—'}</strong>
                    </div>
                    <div className="metric">
                      <span>{t('메타', 'Meta')}</span>
                      <strong data-role="stale">{metaLabel}</strong>
                    </div>
                    <div className="metric">
                      <span>{t('재시도', 'Retry')}</span>
                      <strong data-role="restarts">{tile.restartCount}</strong>
                    </div>
                  </div>

                  <p id={`liveTileStatus${tile.index}`} className="sr-only" data-role="a11y-status" aria-live="polite" aria-atomic="true">
                    {t(
                      `타일 ${tile.index + 1}: ${viewTitle} · 상태 ${labelStatus} · 연결 ${connLabel}`,
                      `Tile ${tile.index + 1}: ${viewTitle} · Status ${labelStatus} · Link ${connLabel}`,
                    )}
                  </p>
                </article>
              );
            })}
          </div>

          {ops && selectedView && ops.recording(selectedView)}
          {!ops && !embeddedViewId && <section className="live-selected-detail" id="liveSelectedDetail"
            aria-labelledby="liveStatusHeading" hidden={!statusOpen} onKeyDown={event => {
              if (event.key === 'Escape') closeStatus();
            }}>
            <header className="live-selected-header" data-dashboard-access={dashboardDenied ? 'denied' : 'granted'}>
              <h3 ref={statusHeading} id="liveStatusHeading" tabIndex={-1}>
                {selectedView ? safeViewerText(selectedView.displayName, selectedView.viewId) : t('채널 상태', 'Camera status')}
              </h3>
              <button type="button" onClick={closeStatus}>{t('닫기', 'Close')}</button>
            </header>
            <div className="live-detail-rows">
              {selectedView ? <LiveSummaries payload={activeChannelPayload} en={en} />
                : <p>{t('카메라를 선택하세요.', 'Select a camera.')}</p>}
            </div>
          </section>}
        </section>
      </div>
    </div>
  );
}

export function mountClientLive() {
  if (document.body.dataset.clientActive !== 'live') return;
  const workspace = document.querySelector<HTMLElement>('.workspace');
  const detail = document.getElementById('detail');
  if (!detail) return;
  workspace?.classList.add('live-workspace');
  const views = parseViewsFromBootstrap();
  const isPreviewMode = document.body.dataset.clientPreview === 'true';
  const embedded = isEmbeddedMonitorFrame(window.frameElement, location.search, isPreviewMode);
  const embeddedViewId = embedded ? parseLiveDeepLink(location.hash).viewId : '';
  if (embeddedViewId && views.some(v => v.viewId === embeddedViewId)) {
    document.body.classList.add('vms-embedded-monitor');
  }
  mountLiveScreen(detail, read =>
    <LiveWorkspace
      read={read}
      views={views}
      isPreviewMode={isPreviewMode}
      embeddedViewId={views.some(v => v.viewId === embeddedViewId) ? embeddedViewId : ''}
    />,
  );
}
