#!/usr/bin/env node
import { readWebRtcHttpServerBundle } from "./webrtc_http_server_source_bundle.mjs";
// 파일 용도: /client/dashboard polish(다중 view 비교, 상태 문구, 로딩/오류/빈 상태)를 정적 검증한다.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const checks = [];

check("client dashboard script renders field summary", () => {
  const script = readText("src/ingress/product_ui_client_scripts.cpp");
  const required = [
    "dashboardFieldState",
    "clientHealthSummaryLabel",
    'data-testid="client-dashboard-field-summary"',
    "현장 요약",
    "정상 관제 중",
    "신호 확인 중",
    "상태 요약",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client dashboard field summary is missing snippet: ${snippet}`);
  }
});

check("client dashboard script renders comparison", () => {
  const script = readText("src/ingress/product_ui_client_scripts.cpp");
  const workspace = readText("frontend/src/client-dashboard.tsx");
  const editor = readText("frontend/src/client-presets.tsx");
  for (const marker of ["readSummary(view, page, signal)", "slice(0, 5)", "renderer.renderDashboard"]) {
    assert(workspace.includes(marker), "missing comparison read " + marker);
  }
  for (const id of ["clientDashboardPresetApply", "clientDashboardPresetReset", "clientDashboardPresetStatus"]) {
    assert(editor.includes(id), "missing preset control " + id);
  }
  assert(!script.includes('<textarea id="clientDashboardPresetConfigInput"'), "raw preset editor remains");
  const required = [
    "renderDashboardCompare",
    "data-compare-results",
    "clientDashboardCompareFilter",
    "clientDashboardCompareSort",
    "clientDashboardComparePriority",
    "clientDashboardComparePreset",
    "clientDashboardPresetConfigKey",
    "clientDashboardPresetPolicy",
    "clientDashboardDefaultPlacePresets",
    "clientDashboardDefaultEventPresets",
    "normalizeClientDashboardPresetList",
    "mediaServerClientDashboardPresetConfig.v1",
    "clientDashboardPlacePreset",
    "clientDashboardEventPreset",
    "sourceTags",
    "ownerGroup",
    'data-testid="client-dashboard-compare"',
    'data-testid="client-dashboard-preset-config"',
    'id="clientDashboardCompareFilter"',
    'id="clientDashboardCompareSort"',
    'id="clientDashboardPresetConfigInput"',
    "window.clientSummary =",
    "현장 요약",
    "채널 비교",
    "프리셋 설정",
    "경고 우선",
    "활성 이벤트 많은 순",
    "활성 이벤트 있음",
    "활성 이벤트 수",
    "기본 현장",
    "모니터링",
    "라인 통과",
    "출입구",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client dashboard comparison is missing snippet: ${snippet}`);
  }
});

check("client dashboard script renders copy controls", () => {
  const script = readText("src/ingress/product_ui_client_scripts.cpp");
  const required = [
    "copyClientText",
    "clientStatusSummaryText",
    "clientEventSummaryText",
    'data-client-copy="status"',
    'data-client-copy="events"',
    "상태 복사",
    "이벤트 복사",
    "상태 요약 복사 완료",
    "이벤트 요약 복사 완료",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client dashboard copy control is missing snippet: ${snippet}`);
  }
});

check("client dashboard has loading empty error wording", () => {
  const script = readText("src/ingress/product_ui_client_scripts.cpp");
  const workspace = readText("frontend/src/client-dashboard.tsx");
  for (const marker of ["현장 상태 불러오는 중", "상태를 불러오지 못했습니다", "대시보드 채널이 없습니다",
                        "이벤트 채널이 없습니다", "/client/request-access", "접근 요청"]) {
    assert(workspace.includes(marker), "missing client state or recovery " + marker);
  }
  const required = [
    "현재 이벤트 기록을 제공할 수 없습니다",
    "최근 이벤트 없음",
    "비교할 채널이 없습니다",
    "필터에 맞는 채널이 없습니다",
    "/client/request-access",
    "접근 요청",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client dashboard state wording is missing snippet: ${snippet}`);
  }
});

check("client live empty state is present", () => {
  const script = readText("frontend/src/client-live/LiveWorkspace.tsx");
  const required = [
    "시청 가능한 채널이 없습니다",
    "라이브를 시청하려면 관리자에게 채널 접근 권한을 요청하세요.",
    "/client/request-access",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client live empty state is missing snippet: ${snippet}`);
  }
});

check("client live reduced workspace controls are present", () => {
  const script = readText("frontend/src/client-live/LiveWorkspace.tsx");
  const required = [
    'data-testid="client-live-action-reduction"',
    "workspace-actions",
    'id="liveAllStop"',
    "전체 연결 해제",
    'tabIndex={0}',
    'role="group"',
    "tileRefs.current[clamped]?.focus",
    "ArrowRight",
    "타일 ${tile.index + 1} 재생",
  ];
  for (const snippet of required) {
    assert(script.includes(snippet), `client live polish is missing snippet: ${snippet}`);
  }
});

check("client dashboard comparison is responsive", () => {
  const css = readText("src/ingress/product_ui_client_css.cpp");
  const required = [
    ".client-dashboard-compare",
    ".client-compare-toolbar",
    ".client-preset-config",
    ".client-compare-grid",
    ".client-compare-card",
    ".client-compare-preset",
    ".client-compare-metrics",
    ".client-loading-state",
    "@media (max-width: 560px)",
  ];
  for (const snippet of required) {
    assert(css.includes(snippet), `client dashboard CSS is missing snippet: ${snippet}`);
  }
});

check("client dashboard and live render client-safe event/status summary", () => {
  const script = readText("src/ingress/product_ui_client_scripts.cpp");
  const live = readText("frontend/src/client-live/LiveWorkspace.tsx");
  const summaries = readText("frontend/src/client-live/LiveSummaries.tsx");
  assert(live.includes("<LiveSummaries payload={activeChannelPayload}") &&
    summaries.includes("buildViewerSummaryCards(payload, en)") && summaries.includes('data-testid="client-live-status-summaries"'),
    "live selected channel must render viewer safe summaries");
  const css = readText("src/ingress/product_ui_client_css.cpp");
  const requiredScript = [
    "clientIncidentStatusSummary",
    "clientSafeStatusSummaryHtml",
    'data-testid="${escapeHtml(testId)}"',
    "viewer-safe-event-source-health-incident",
    "client-dashboard-safe-summary",
    "Viewer-safe event/status summary",
    "인시던트 상태",
    "Source health",
    "최근 이벤트",
  ];
  for (const snippet of requiredScript) {
    assert(script.includes(snippet), `client-safe summary is missing script snippet: ${snippet}`);
  }
  const requiredCss = [
    ".client-safe-status-summary",
    ".client-incident-banner",
    ".client-status-evidence",
  ];
  for (const snippet of requiredCss) {
    assert(css.includes(snippet), `client-safe summary is missing CSS snippet: ${snippet}`);
  }
});

check("client dashboard API exposes sanitized field preset inputs", () => {
  const server = readWebRtcHttpServerBundle(readText);
  const required = [
    "\\\"sourceTags\\\"",
    "\\\"ownerGroup\\\"",
    "\\\"warningLevel\\\"",
    "\\\"summary\\\"",
    "waiting-signal",
    "metadata-delay",
    "AppendClientViewIdentityJson",
    "ClientViewDashboardJson",
  ];
  for (const snippet of required) {
    assert(server.includes(snippet), `client dashboard API is missing snippet: ${snippet}`);
  }
});

let failCount = 0;
for (const item of checks) {
  try {
    item.run();
    console.log(`[pass] ${item.name}`);
  } catch (error) {
    failCount += 1;
    const message = error instanceof Error ? error.message : String(error);
    console.log(`[fail] ${item.name}: ${message}`);
  }
}

console.log("");
console.log("== Client dashboard polish verification summary ==");
console.log(`- pass: ${checks.length - failCount}`);
console.log(`- fail: ${failCount}`);

if (failCount > 0) process.exit(1);

function check(name, run) {
  checks.push({ name, run });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function readText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}
