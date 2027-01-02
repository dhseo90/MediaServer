// 파일 용도: 라이브 관제 화면의 저장·복원·딥링크·채널 격리·폴링 기아 방지·9종 요약·CSS 가시성 동작 계약을 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('클라이언트 진입점이 React 라이브 관제 앱을 마운트하고 레거시 라이브 분기와 충돌하지 않는다', () => {
  const clientEntry = read('frontend/src/client.tsx');
  assert(clientEntry.includes('mountClientLive'), 'client.tsx는 mountClientLive를 호출해야 합니다');
  assert(fs.existsSync(path.join(root, 'frontend/src/client-live/LiveWorkspace.tsx')),
    'frontend/src/client-live/LiveWorkspace.tsx가 필요합니다');
  assert(fs.existsSync(path.join(root, 'frontend/src/client-live/webrtc-session.ts')),
    'frontend/src/client-live/webrtc-session.ts가 필요합니다');
  const legacy = read('src/ingress/product_ui_client_scripts.cpp');
  assert.doesNotMatch(legacy, /activePage === 'live'\) \{|vmsReactLive|\bliveTiles\b|defaultLiveViewIds/);
  assert.match(legacy, /if \(activePage !== 'live'\) \{\s*window.clientSummary =/);
  assert.match(read('src/ingress/webrtc_http_server.cpp'), /active == "live" \? R"\( data-vms-react-live="true"/);
});

test('라이브 관제 스타일은 관제실 토큰만 사용하고 상세 패널 가시성과 320px 메뉴 폭을 보장한다', () => {
  for (const file of ['frontend/src/client-live/live-console.css', 'frontend/src/live-workspace.css']) {
    const abs = path.join(root, file);
    assert(fs.existsSync(abs), `${file} 파일이 필요합니다`);
    const css = fs.readFileSync(abs, 'utf8');
    assert(css.includes('--vms-'), `${file}에 관제실 디자인 토큰(--vms-*)이 적용되어야 합니다`);
    const rawColors = css.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^;\n]*\)/g) ?? [];
    assert.deepEqual(rawColors, [], `${file}에 직접 작성한 색상이 남아 있습니다: ${rawColors.join(', ')}`);
    assert(!css.includes('!important'), `${file}에 !important를 사용하지 않습니다`);
  }
  const liveCss = read('frontend/src/client-live/live-console.css');
  assert(
    /body\[data-vms-react-live="true"\] \.live-console-shell \.live-selected-detail\s*\{[^}]*display:\s*grid\s*;/.test(liveCss),
    '레거시 body.client-shell .live-selected-detail { display: none }을 덮어쓰는 높은 특이도 선택자가 필요합니다',
  );
  assert(
    liveCss.includes('calc(100vw - 24px)') || liveCss.includes('calc(100vw - 20px)'),
    '320px 모바일 뷰포트에서 작업 메뉴가 잘리지 않도록 최대 폭 제한이 필요합니다',
  );
});

test('레이아웃 저장 요청 본문이 서버 필수 필드(workspaceLayout, filters, overlayDefaults)를 모두 포함한다', async () => {
  const mod = await import('../../frontend/src/client-live/live-types.ts');
  assert.equal(typeof mod.buildLiveLayoutPreferencePayload, 'function', 'buildLiveLayoutPreferencePayload 함수가 필요합니다');
  const payload = mod.buildLiveLayoutPreferencePayload({
    gridSize: 2,
    density: 'compact',
    dockSide: 'right',
    infoOverlay: true,
    selectedTile: 1,
    selectedViewId: 'cam-b',
    tiles: [
      { index: 0, viewId: 'cam-a', overlayMode: 'raw' },
      { index: 1, viewId: 'cam-b', overlayMode: 'va-overlay' },
    ],
  });
  assert.equal(payload.schema, 'media-server.client-live-layout.v1');
  assert.equal(payload.presetType, 'user');
  assert.deepEqual(payload.workspaceLayout, { gridSize: 2, density: 'compact', dockSide: 'right' });
  assert.deepEqual(payload.filters, {
    eventFeed: 'selected-tile',
    selectedTileIndex: 1,
    selectedViewId: 'cam-b',
  });
  assert.deepEqual(payload.overlayDefaults, { infoOverlayEnabled: true });
  assert.equal(payload.selectedSources.length, 2);
  assert.equal(payload.tiles[1].selected, true);
});

test('재생 중 프리셋을 복원하거나 그리드를 줄이면 타일 채널 변경 전에 원래 채널 경로로 세션을 종료한다', async () => {
  const typesMod = await import('../../frontend/src/client-live/live-types.ts');
  const sessionMod = await import('../../frontend/src/client-live/webrtc-session.ts');
  assert.equal(typeof sessionMod.restoreLayoutOnController, 'function', 'restoreLayoutOnController 함수가 필요합니다');

  const views = [
    { viewId: 'cam-a', displayName: '카메라 A', allowedOverlayModes: ['raw', 'va-overlay'], maxTiles: 2 },
    { viewId: 'cam-b', displayName: '카메라 B', allowedOverlayModes: ['raw', 'va-overlay'], maxTiles: 2 },
    { viewId: 'cam-c', displayName: '카메라 C', allowedOverlayModes: ['raw'], maxTiles: 1 },
  ];
  const deleted = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'DELETE') {
      deleted.push(String(url));
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    const controller = new sessionMod.LiveSessionController(4, ['cam-a', 'cam-c', 'cam-a', ''], {
      onChange: () => {},
      onMetadata: () => {},
      getVideo: () => null,
      isEnglish: () => false,
    });
    // 타일 0에서 cam-a, 타일 2에서 cam-a 세션이 재생 중인 상태를 모사한다.
    controller.tiles[0].sessionViewId = 'cam-a';
    controller.tiles[0].sessionId = 'sess-a0';
    controller.tiles[0].status = 'live';
    controller.tiles[2].sessionViewId = 'cam-a';
    controller.tiles[2].sessionId = 'sess-a2';
    controller.tiles[2].status = 'live';

    const preset = typesMod.normalizeLiveLayoutPreference({
      schema: 'media-server.client-live-layout.v1',
      workspaceLayout: { gridSize: 1, density: 'compact', dockSide: 'right' },
      filters: { eventFeed: 'selected-tile', selectedTileIndex: 0, selectedViewId: 'cam-b' },
      overlayDefaults: { infoOverlayEnabled: true },
      tiles: [{ slot: 0, viewId: 'cam-b', overlayMode: 'raw' }],
    });

    const applied = await sessionMod.restoreLayoutOnController({
      controller,
      preference: preset,
      views,
      roleMaxTiles: 4,
      useRoleDefaults: false,
    });

    assert.ok(applied, '프리셋 복원이 성공해야 합니다');
    // 핵심 단언: DELETE 요청이 바뀐 cam-b가 아니라 원래 소유 채널 cam-a로 전송되었어야 한다.
    assert.deepEqual(
      deleted.sort(),
      [
        '/client/api/views/cam-a/webrtc/session/sess-a0',
        '/client/api/views/cam-a/webrtc/session/sess-a2',
      ],
    );
    assert.equal(controller.tiles[0].viewId, 'cam-b');
    assert.equal(controller.tiles[0].overlayMode, 'raw');
    assert.equal(controller.tiles[0].sessionId, '');
    assert.equal(applied.gridSize, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Ops Rules 해시 링크(#view=...&mode=va-rule&rule=...)로 진입하면 해당 룰과 오버레이 모드로 세션을 협상한다', async () => {
  const typesMod = await import('../../frontend/src/client-live/live-types.ts');
  const sessionMod = await import('../../frontend/src/client-live/webrtc-session.ts');
  assert.equal(typeof typesMod.parseLiveDeepLink, 'function', 'parseLiveDeepLink 함수가 필요합니다');

  const link = typesMod.parseLiveDeepLink('#view=cam-rule&mode=va-rule&rule=chosen-rule');
  assert.deepEqual(link, { viewId: 'cam-rule', overlayMode: 'va-rule', ruleId: 'chosen-rule' });

  const view = {
    viewId: 'cam-rule',
    displayName: '룰 카메라',
    allowedOverlayModes: ['raw', 'va-overlay', 'va-rule'],
    allowedRuleIds: ['default-rule', 'chosen-rule'],
    defaultRuleId: 'default-rule',
  };
  assert.equal(typesMod.resolveTileRuleId(view, 'chosen-rule'), 'chosen-rule');
  assert.equal(typesMod.resolveTileRuleId(view, 'forbidden-rule'), 'default-rule');

  const postedBodies = [];
  const config = {iceServers:[{urls:'stun:fixture.invalid'}],iceTransportPolicy:'relay'};
  const received = [];
  const origFetch = globalThis.fetch;
  const origPc = globalThis.RTCPeerConnection;
  globalThis.RTCPeerConnection = class MockPc {
    constructor(options) { received.push(options); }
    connectionState = 'connected';
    iceConnectionState = 'connected';
    async setRemoteDescription() {}
    async createAnswer() { return { type: 'answer', sdp: 'v=0\r\n' }; }
    async setLocalDescription() {}
    close() {}
  };
  globalThis.fetch = async (url, init) => {
    const pathStr = String(url);
    if (pathStr === '/webrtc/config') {
      return new Response(JSON.stringify({ peerConnectionConfig: config }), { status: 200 });
    }
    if (pathStr.endsWith('/webrtc/session') && init?.method === 'POST') {
      postedBodies.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ sessionId: 'sess-rule', offer: 'v=0\r\n' }), { status: 200 });
    }
    if (pathStr.endsWith('/answer')) {
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    return new Response(JSON.stringify({ candidates: [] }), { status: 200 });
  };
  try {
    const controller = new sessionMod.LiveSessionController(4, ['cam-rule'], {
      onChange: () => {},
      onMetadata: () => {},
      getVideo: () => null,
      isEnglish: () => false,
    });
    typesMod.applyDeepLinkToTile(controller.tiles[0], view, link);
    await controller.startTile(0, view, 4);
    assert.deepEqual(received, [config]);
    assert.equal(postedBodies.length, 1);
    assert.deepEqual(postedBodies[0], {
      overlayMode: 'va-rule',
      labelLang: 'ko',
      ruleId: 'chosen-rule',
    });
    await controller.stopAll();
  } finally {
    globalThis.fetch = origFetch;
    globalThis.RTCPeerConnection = origPc;
  }
});

test('채널 전환 시 이전 이벤트가 즉시 격리되고, 고빈도 메타데이터 도착 중에도 진행 중 HTTP 조회가 취소되지 않는다', async () => {
  const sessionMod = await import('../../frontend/src/client-live/webrtc-session.ts');
  assert.equal(typeof sessionMod.createChannelDataPoller, 'function', 'createChannelDataPoller 함수가 필요합니다');

  const snapshots = [];
  const pendingRequests = [];
  const mockFetch = (url, init) =>
    new Promise((resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
      pendingRequests.push({ url: String(url), signal: init?.signal, resolve, reject });
    });

  const viewA = { viewId: 'A', displayName: '카메라 A', showEvents: true, showDashboard: true };
  const viewB = { viewId: 'B', displayName: '카메라 B', showEvents: true, showDashboard: false };

  const poller = sessionMod.createChannelDataPoller({
    fetchImpl: mockFetch,
    minMetadataRefreshMs: 2500,
    onState: state => snapshots.push(structuredClone(state)),
  });

  // 1. A 채널 선택 및 메타데이터 20회 연속 도착 시에도 진행 중인 A 조회가 abort되지 않아야 한다.
  const firstRun = poller.setView(viewA, 1000);
  assert.equal(pendingRequests.length, 2, 'A의 events와 dashboard 요청이 각각 1회만 시작되어야 합니다');
  for (let i = 0; i < 20; i += 1) {
    poller.notifyMetadata(1000 + i * 30);
  }
  assert.equal(pendingRequests.length, 2, '진행 중 요청이 있을 때 메타데이터 알림이 요청을 취소·재발사하면 안 됩니다');
  assert.equal(pendingRequests[0].signal.aborted, false);
  assert.equal(pendingRequests[1].signal.aborted, false);

  pendingRequests[0].resolve(new Response(JSON.stringify({
    view: viewA,
    events: { provided: true, recent: [{ eventId: 'event-A', scenarioName: '침입 A', updateTime: 1700000000000 }] },
  }), { status: 200 }));
  pendingRequests[1].resolve(new Response(JSON.stringify({
    view: viewA,
    health: { status: 'live' },
  }), { status: 200 }));
  await firstRun;
  assert.equal(snapshots.at(-1).viewId, 'A');
  assert.equal(snapshots.at(-1).payload?.events?.recent?.[0]?.eventId, 'event-A');

  // 2. B 채널(showDashboard: false)로 전환하는 즉시 이전 A 페이로드가 제거되고, dashboard 요청은 발사되지 않아야 한다.
  const secondRun = poller.setView(viewB, 5000);
  assert.equal(snapshots.at(-1).viewId, 'B');
  assert.equal(snapshots.at(-1).payload, null, '채널 전환 즉시 이전 채널의 이벤트가 비워져야 합니다');
  assert.equal(pendingRequests.length, 3, 'showDashboard === false인 B는 events 요청 1개만 발사해야 합니다');
  assert(pendingRequests[2].url.includes('/client/api/views/B/events'));

  // 3. B 조회가 실패해도 A의 이벤트가 남아 있지 않아야 한다.
  pendingRequests[2].resolve(new Response('error', { status: 500 }));
  await secondRun;
  assert.equal(snapshots.at(-1).state, 'error');
  assert.equal(snapshots.at(-1).payload, null);
  poller.dispose();
});

test('viewer 타일 상한(최대 4), viewMaxTiles 기본값(1), 공지 noticeItems·이벤트 시각·9종 요약 스키마를 정확히 정규화한다', async () => {
  const mod = await import('../../frontend/src/client-live/live-types.ts');
  assert.equal(mod.maxLiveTilesForRole(false), 4, '일반 viewer는 최대 4타일이어야 합니다');
  assert.equal(mod.maxLiveTilesForRole(true), 9, '관리자 미리보기는 최대 9타일을 허용합니다');
  assert.deepEqual(mod.allowedGridOptions(false), [1, 2, 4]);
  assert.deepEqual(mod.allowedGridOptions(true), [1, 2, 4, 6, 9]);
  assert.equal(mod.viewMaxTiles({ viewId: 'v1' }, 4), 1, 'maxTiles 미지정 뷰의 기본 타일 상한은 서버와 동일한 1이어야 합니다');
  assert.equal(mod.viewMaxTiles({ viewId: 'v1', maxTiles: 3 }, 4), 3);

  // 부모 창 realm의 iframe 객체(자식 window.HTMLIFrameElement 인스턴스가 아님)에서도 임베디드 모니터를 인식해야 한다.
  const crossRealmIframe = { matches: sel => sel === 'iframe[data-vms-live-frame]' };
  assert.equal(mod.isEmbeddedMonitorFrame(crossRealmIframe, '?monitor=1', true), true);
  assert.equal(mod.isEmbeddedMonitorFrame(crossRealmIframe, '?monitor=1', false), false);
  assert.equal(mod.isEmbeddedMonitorFrame(crossRealmIframe, '', true), false);

  // 서버 이벤트의 updateTime / startTime 판독 확인
  const ts = mod.resolveClientEventTimestamp({ updateTime: 1735689600000 });
  assert.equal(ts, 1735689600000);
  const isoTs = mod.resolveClientEventTimestamp({ startTime: '2026-12-27T18:03:00Z' });
  assert.equal(isoTs, Date.parse('2026-12-27T18:03:00Z'));

  // 서버 9종 요약(digestItems + noticeItems) 정규화 및 스키마 확인
  assert.equal(typeof mod.buildViewerSummaryCards, 'function', 'buildViewerSummaryCards 함수가 필요합니다');
  const cards = mod.buildViewerSummaryCards({
    events: {
      sourceStatusDigest: { digestItems: [{ summaryText: 'source offline / disconnected', sourceStatus: 'offline', connectionStatus: 'disconnected', videoFrameStatus: 'unavailable', metadataStatus: 'unavailable' }] },
      resolutionDigest: { digestItems: [{ summaryText: '검토 완료', resolutionStatus: 'closed', resolutionLabel: 'closed event', timelineHint: '2m ago' }] },
      maintenanceDigest: { digestItems: [{ summaryText: 'service unavailable summary', maintenanceState: 'unavailable', timelineHint: 'unavailable' }] },
      clientImpactForecast: { digestItems: [{ summaryText: 'viewer-safe forecast: client surfaces may show unavailable status.', liveImpact: 'unchanged', eventDigestImpact: 'event digest remains viewer-safe' }] },
      clientOperationsNotice: { noticeItems: [{ operationsStatus: 'available', timelineHint: '정상 운영 중' }] },
      clientActionNoticePreview: { noticeItems: [{ viewerSafeTitle: '야간 점검 안내', viewerSafeBody: '자정 점검 예정', noticeStatus: 'maintenance', timelineHint: '00:00' }] },
      eventDigest: { digestItems: [{ summaryText: '침입 감지 요약', eventType: 'intrusion', status: 'open', timelineHint: '방금' }] },
      incidentDigest: { digestItems: [{ summaryText: '주의 사건 1건', eventType: 'intrusion', status: 'open', severity: 'attention' }] },
      followUpDigest: { digestItems: [{ followUpStatus: 'recorded', severity: 'normal', time: 1735689600000 }] },
    },
  }, false);

  assert.equal(cards.length, 9, '기존 9종 요약 카드를 모두 제공해야 합니다');
  const byTestId = new Map(cards.map(c => [c.testId, c]));
  assert.equal(byTestId.get('client-safe-maintenance-digest')?.schema, 'media-server.client.v340-maintenance-digest.v1');
  assert.equal(byTestId.get('client-impact-forecast')?.schema, 'media-server.client.v350-impact-forecast.v1');
  assert.equal(byTestId.get('client-operations-notice')?.schema, 'media-server.client.v350-operations-notice.v1');
  assert.equal(byTestId.get('client-action-notice-preview')?.schema, 'media-server.client.v380-action-notice-preview.v1');
  assert.equal(byTestId.get('client-safe-followup-digest')?.viewerSafeAttrName, 'data-client-followup-digest');

  // 서버 기본 영문 요약(source offline / disconnected, service unavailable summary) 한글 정제 검증
  assert.equal(byTestId.get('client-safe-source-status-digest')?.items[0].headline, '분석 스트림 대기 · 미연결');
  assert.equal(byTestId.get('client-safe-maintenance-digest')?.items[0].headline, '등록된 점검 이슈 없음 (대기)');

  // noticeItems 판독 검증 (기존에 빈 배열로 빠지던 회귀 검출)
  assert.equal(byTestId.get('client-operations-notice')?.items.length, 1);
  assert.equal(byTestId.get('client-operations-notice')?.items[0].headline, '정상');
  assert.equal(byTestId.get('client-action-notice-preview')?.items.length, 1);
  assert.equal(byTestId.get('client-action-notice-preview')?.items[0].headline, '야간 점검 안내');

  // 카드 제목·부제·항목 본문에 서버 내부 검증 용어(viewer-safe 등) 및 미번역 기본 영문 부재 단언
  for (const card of cards) {
    const renderedText = [
      card.title,
      card.subtitle,
      ...card.items.flatMap(i => [i.headline, i.body, ...i.meta]),
    ].join(' ');
    for (const jargon of [
      'viewer-safe',
      '판정 digest',
      '소스 상태 digest',
      'locator 숨김',
      'operator note 숨김',
      'view scope',
      'source offline / disconnected',
      'service unavailable summary',
    ]) {
      assert(!renderedText.includes(jargon), `${card.testId}에 내부 용어 "${jargon}" 노출: ${renderedText}`);
    }
  }
});

// 채널 전환 및 로그아웃의 실제 경쟁 순서를 지연 가능한 DELETE로 재현한다.
test('수동 중지 중 이탈은 원래 채널의 DELETE 응답까지 대기한다', async t => {
  const {LiveSessionController} = await import('../../frontend/src/client-live/webrtc-session.ts');
  const deletion = Promise.withResolvers();
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => { requests.push(url); return deletion.promise; });
  const c = new LiveSessionController(1, ['current'], {onChange(){}, onMetadata(){}, getVideo:()=>null, isEnglish:()=>false});
  Object.assign(c.tiles[0], {sessionId:'owned', sessionViewId:'original'});
  const stopping = c.stopTile(0);
  const busy = c.hasActiveWork();
  let left = false;
  const leaving = c.leaveLivePage().then(() => { left = true; });
  await new Promise(resolve => setImmediate(resolve));
  const premature = left;
  deletion.resolve(new Response('{}'));
  await Promise.all([stopping, leaving]);
  assert.deepEqual([requests, busy, premature], [['/client/api/views/original/webrtc/session/owned'], true, false]);
});

test('이전 레이아웃 복원은 나중에 선택한 채널을 덮지 않는다', async t => {
  const {LiveSessionController,restoreLayoutOnController} = await import('../../frontend/src/client-live/webrtc-session.ts');
  const deletion = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', () => deletion.promise);
  const c = new LiveSessionController(1, ['A'], {onChange(){}, onMetadata(){}, getVideo:()=>null, isEnglish:()=>false});
  Object.assign(c.tiles[0], {sessionId:'owned',sessionViewId:'A'});
  const views = ['A','B','C'].map(viewId=>({viewId}));
  const restore = id => restoreLayoutOnController({controller:c,views,roleMaxTiles:1,
    preference:{workspaceLayout:{gridSize:1},tiles:[{slot:0,viewId:id}]}});
  const first = restore('B'), last = restore('C');
  deletion.resolve(new Response('{}'));
  assert.equal(await first,null);
  assert.equal((await last).selectedViewId,'C');
  assert.equal(c.tiles[0].viewId,'C');
});

test('중복 저장은 호출 순서대로 쓰고 마지막 저장만 표시한다', async () => {
  const {createLayoutSaveQueue} = await import('../../frontend/src/client-live/live-actions.ts');
  const writes=[], displayed=[], first=Promise.withResolvers();
  const save=createLayoutSaveQueue(async id=>{ writes.push(id); if (id==='one') await first.promise; return id; });
  const pending=['one','two'].map(id=>save(id).then(result=>{if(result.current) displayed.push(result.value);}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(writes,['one']);
  first.resolve();
  await Promise.all(pending);
  assert.deepEqual(writes,['one','two']);
  assert.deepEqual(displayed,['two']);
});

test('복사 문구는 허용된 채널 건강·시각·분석 수치와 이벤트를 보존한다', async () => {
  const {liveCopyText} = await import('../../frontend/src/client-live/live-actions.ts');
  const payload={view:{viewId:'v',displayName:'로비'},health:{status:'live',metadataAgeMs:231,lastFrameAgeMs:56},
    analysis:{trackCount:3,activeEventCount:7,scenarioCount:2},events:{warning:true,countsByType:[{eventType:'presence',count:5}],
      recent:[{scenarioName:'통로',eventType:'presence',status:'ended',updateTime:1750000000000}]}};
  const status=liveCopyText('status',payload,false), events=liveCopyText('events',payload,false);
  for (const value of ['로비','231','56','트랙: 3','활성 이벤트: 7','시나리오: 2']) assert(status.includes(value),value);
  for (const value of ['presence','5','경고','통로']) assert(events.includes(value),value);
});

test('권한 회수 응답은 해당 자료만 즉시 비우고 일시 장애는 마지막 자료를 보존한다', async () => {
  const {createChannelDataPoller}=await import('../../frontend/src/client-live/webrtc-session.ts');
  for(const failure of [401,403,404,503,'network']){
    for(const failed of ['events','dashboard']){
      const view={viewId:'A'}, seen=[];
      let next=false;
      const poller=createChannelDataPoller({onState:s=>seen.push(s),fetchImpl:async url=>{
        const kind=url.endsWith('dashboard')?'dashboard':'events';
        if(next && kind===failed){
          if(failure==='network')throw Error('offline');
          return new Response('',{status:failure});
        }
        return Response.json(kind==='events'?{view,events:{recent:[{eventId:'one'}]}}:{view,dashboard:{healthSummary:'valid'},events:{sourceStatusDigest:{status:'offline'},maintenanceDigest:{status:'ready'}}});
      }});
      await poller.setView(view);
      next=true;await poller.poll();
      const row=seen.at(-1), transient=failure===503 || failure==='network';
      assert.equal(Boolean(row.payload?.events?.recent?.length),failed!=='events'||transient,[failed,failure]);
      assert.equal(Boolean(row.payload?.dashboard?.healthSummary),failed!=='dashboard'||transient,[failed,failure]);
      assert.equal(row.payload?.events?.sourceStatusDigest?.status,failed!=='dashboard'||transient?'offline':undefined);
      assert.equal(row.payload?.events?.maintenanceDigest?.status,failed!=='dashboard'||transient?'ready':undefined);
      assert.equal(row.state,'error');
      poller.dispose();
    }
  }
});

// 제품 브라우저가 사용하는 동일 판독기에 각 결함 관측을 하나씩 재주입한다.
test('일곱 라이브 회귀 조건은 해당 관측 하나가 달라져도 거부한다', async()=>{
  const {verifyLiveLayout}=await import('./live_browser.mjs');
  const expected={session:'/client/api/views/A/webrtc/session/123',rule:'rule-2'};
  const good={viewerOptions:['1','2','4'],detailVisible:true,visibleCards:9,viewerText:'로비',
    savedStatus:200,saved:true,deletedStatus:200,deletedPath:expected.session,mode:'va-rule',
    ruleId:expected.rule,ruleStatus:200,headers:[32,32,32,32]};
  verifyLiveLayout(good,expected);
  for(const change of [{viewerOptions:['1','2','4','9']},{detailVisible:false},{visibleCards:8},{viewerText:'view scope'},
    {savedStatus:400},{deletedPath:'/client/api/views/B/webrtc/session/123'},{deletedStatus:404},{ruleId:'default'},{headers:[32,62,32,32]}]){
    assert.throws(()=>verifyLiveLayout({...good,...change},expected));
  }
});

test('같은 타일에서 종료 대기 중 B와 C를 누르면 마지막 C만 시작한다',async t=>{
  const {LiveSessionController}=await import('../../frontend/src/client-live/webrtc-session.ts');
  const gate=Promise.withResolvers(),stopped=[];
  t.mock.method(globalThis,'fetch',async url=>{stopped.push(url);return gate.promise;});
  const c=new LiveSessionController(1,['A'],{onChange(){},onMetadata(){},getVideo:()=>null,isEnglish:()=>false});
  Object.assign(c.tiles[0],{sessionId:'owned',sessionViewId:'A'});
  const applied=[];
  const change=view=>c.afterStop(0,()=>{c.tiles[0].viewId=view;applied.push(view);});
  const old=change('B'),latest=change('C');
  gate.resolve(new Response('{}'));await Promise.all([old,latest]);
  assert.deepEqual(stopped,['/client/api/views/A/webrtc/session/owned']);
  assert.deepEqual(applied,['C']);
  assert.equal(c.tiles[0].viewId,'C');
});

test('수동 새로고침은 기존 조회의 응답을 기다린 후 선택 채널을 다시 읽는다',async()=>{
  const {createChannelDataPoller}=await import('../../frontend/src/client-live/webrtc-session.ts');
  const gate=Promise.withResolvers(), urls=[];
  const view={viewId:'A',showDashboard:false};
  const poller=createChannelDataPoller({onState(){},fetchImpl:async url=>{
    urls.push(url);if(urls.length===1)await gate.promise;return Response.json({view,events:{}});
  }});
  const first=poller.setView(view);
  try {
    const manual=poller.refresh();
    gate.resolve();
    await Promise.all([first,manual]);
    assert.deepEqual(urls,['/client/api/views/A/events?limit=6','/client/api/views/A/events?limit=6']);
  }finally{gate.resolve();poller.dispose();}
});

test('복원 대기 중 새 레이아웃 조작은 프리셋의 적용을 취소한다', async t => {
  const {LiveSessionController,restoreLayoutOnController}=await import('../../frontend/src/client-live/webrtc-session.ts');
  const deletion=Promise.withResolvers();
  t.mock.method(globalThis,'fetch',()=>deletion.promise);
  const controller=new LiveSessionController(1,['A'],{onChange(){},onMetadata(){},getVideo:()=>null,isEnglish:()=>false});
  Object.assign(controller.tiles[0],{sessionId:'owned',sessionViewId:'A'});
  let current=true;
  const pending=restoreLayoutOnController({controller,views:[{viewId:'A'},{viewId:'B'}],roleMaxTiles:1,
    isCurrent:()=>current,preference:{workspaceLayout:{gridSize:1},tiles:[{slot:0,viewId:'B'}]}});
  current=false;
  deletion.resolve(new Response('{}'));
  assert.equal(await pending,null);
  assert.equal(controller.tiles[0].viewId,'A');
});

test('시청자 표시·저장 자료에서 신호·주소·내부 상태가 하나라도 노출되면 거부한다', async () => {
  const {assertViewerProjection} = await import('./live_browser.mjs');
  const clean = {viewId:'A',overlayMode:'va-overlay',label:'Gate',status:'live'};
  assertViewerProjection(clean);
  for (const value of ['rtsp://private','https://host','sourceUrl','Developer URL','raw JSON','SDP',
    'ICE','candidate:1','debugCounters','BBox diagnostics','passwordHash','tokenHash','reasonCode',
    'no-subscriber','source-unreachable','internalReason','/private/test.mp4']) {
    assert.throws(() => assertViewerProjection({...clean,items:[{value}]},['/private/test.mp4']),/private/);
  }
});

test('사이트·층의 모든 별칭을 뷰별로 묶고 주소를 그룹 제목으로 표시하지 않는다', async () => {
  const {groupViewsBySite} = await import('../../frontend/src/client-live/live-types.ts');
  for (const site of ['site','siteName','group','groupName','locationName']) {
    for (const floor of ['floor','floorName','zone','zoneName']) {
      const a = {viewId:'A',[site]:'Gate',[floor]:'Lobby'};
      const b = {...a,viewId:'B',[floor]:'Office'};
      assert.deepEqual(groupViewsBySite([a,b],true),[
        {site:'Gate',floors:[{floor:'Lobby',items:[a]},{floor:'Office',items:[b]}]},
      ]);
    }
  }
  const [hidden] = groupViewsBySite([{viewId:'A',site:'rtsp://private',floor:'https://private'}],true);
  assert.equal(hidden.site,'Default site');
  assert.doesNotMatch(hidden.floors[0].floor,/private/);
});

test('영상 정보는 현재 수신 영상 통계만 쓰고 교체한 피어의 늦은 결과를 버린다', async () => {
  const {LiveSessionController}=await import('../../frontend/src/client-live/webrtc-session.ts');
  const controller=new LiveSessionController(1,['A'],{
    onChange(){},onMetadata(){},getVideo:()=>null,isEnglish:()=>false,
  });
  const tile=controller.tiles[0];
  const video={type:'inbound-rtp',kind:'video',timestamp:1000,bytesReceived:500,framesDecoded:25};
  const report=[{...video,kind:'audio',framesPerSecond:99},{...video,type:'outbound-rtp',framesPerSecond:98},video];
  tile.sessionId='fixture';
  tile.pc={getStats:async()=>report};
  await controller.refreshStats(1);
  Object.assign(video,{timestamp:2000,bytesReceived:100500,framesDecoded:54,framesDropped:2});
  await controller.refreshStats(1);
  const stats=tile.playbackStats;
  assert.deepEqual([stats.fps,stats.bitrateKbps,stats.droppedFrames],[29,800,2]);
  const pending=Promise.withResolvers();
  tile.pc={getStats:()=>pending.promise};
  const old=controller.refreshStats(1);
  tile.pc={getStats:async()=>[{...video,framesPerSecond:24}]};
  await controller.refreshStats(1);
  pending.resolve([{...video,framesPerSecond:99,framesDropped:999}]);
  await old;
  assert.deepEqual([stats.fps,stats.droppedFrames],[24,2]);
});
