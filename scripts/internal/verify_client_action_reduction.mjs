#!/usr/bin/env node
// 파일 용도: Client Live action reduction baseline이 반복 text button UI로 되돌아가지 않는지 검증한다.

import fs from "node:fs";
import process from "node:process";

const script = [
  "src/ingress/product_ui_page_scripts.cpp",
  "src/ingress/product_ui_client_scripts.cpp",
  "frontend/src/client-live/LiveWorkspace.tsx",
].map(filePath => fs.readFileSync(filePath, "utf8")).join("\n");
const css = [
  "src/ingress/product_ui_css.cpp",
  "src/ingress/product_ui_client_css.cpp",
  "frontend/src/client-live/live-console.css",
].map(filePath => fs.readFileSync(filePath, "utf8")).join("\n");
const reactWorkspace = fs.readFileSync("frontend/src/client-live/LiveWorkspace.tsx", "utf8");
const uiSmoke = fs.readFileSync("scripts/internal/verify_ops_client_ui_smoke.mjs", "utf8");

const failures = [];

function check(name, condition) {
  if (condition) {
    console.log(`[pass] ${name}`);
  } else {
    failures.push(name);
    console.log(`[fail] ${name}`);
  }
}

check(
  "client-live action model is declared",
  script.includes('data-testid="client-live-action-reduction"') &&
    script.includes('data-action-model="source-drag,tile-selection,icon-actions,keyboard-shortcuts"'),
);
check(
  "tile actions use icon-only contextual buttons",
  script.includes('class="icon-button tile-action-primary"') &&
    script.includes('aria-label="타일 ${tile.index + 1} 재생"') &&
    script.includes('<span data-role="tile-playback-icon" aria-hidden="true">▶</span>') &&
    css.includes(".tile:hover .tile-actions") &&
    css.includes(".tile:focus-within .tile-actions") &&
    css.includes("opacity: 0;"),
);
check(
  "keyboard shortcuts cover start reconnect stop",
    script.includes("event.key === 's'") &&
    script.includes("event.key === 'R'") &&
    script.includes("event.key === 'Delete'") &&
    script.includes("toggleLiveTilePlayback(tile.index)") &&
    script.includes("restartLiveTile(tile.index)") &&
    script.includes("disconnectLiveTile(tile.index)"),
);
check(
  "bulk start/reconnect are not always-visible toolbar buttons",
  !reactWorkspace.includes('id="liveAllStart"') &&
    !reactWorkspace.includes('id="liveAllRestart"') &&
    reactWorkspace.includes('className="workspace-actions"') &&
    reactWorkspace.includes('id="liveAllStop"') &&
    reactWorkspace.includes("event.key === 's'") &&
    reactWorkspace.includes("event.key === 'R'") &&
    reactWorkspace.includes("event.key === 'Delete'") &&
    reactWorkspace.includes("togglePlayback(tile.index)") &&
    reactWorkspace.includes("restartTile(tile.index)") &&
    reactWorkspace.includes("disconnectTile(tile.index)"),
);
check(
  "ops/client UI smoke tracks the action contract",
  uiSmoke.includes('data-testid="client-live-action-reduction"') &&
    uiSmoke.includes('data-action="toggle-playback"') &&
    uiSmoke.includes('data-disconnect-scope="tile"') &&
    uiSmoke.includes("event.key === 'Delete'"),
);

if (failures.length > 0) {
  console.log("");
  console.log("== Client action reduction 실패 ==");
  for (const failure of failures) {
    console.log(`- ${failure}`);
  }
  process.exit(1);
}

console.log("");
console.log("== Client action reduction 통과 ==");
