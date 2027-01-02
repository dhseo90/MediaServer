#!/usr/bin/env node
// 파일 용도: Client Live action reduction baseline이 반복 text button UI로 되돌아가지 않는지 검증한다.

import fs from "node:fs";
import process from "node:process";

const css = fs.readFileSync("frontend/src/client-live/live-console.css", "utf8");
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
  "contextual playback controls on the mounted workspace",
  reactWorkspace.includes('data-testid="client-live-action-reduction"') &&
    reactWorkspace.includes('data-action-model="source-drag,tile-selection,icon-actions,keyboard-shortcuts"') &&
    reactWorkspace.includes('icon-button tile-action-primary') &&
    reactWorkspace.includes('data-role="tile-playback-icon"') &&
    css.includes(".tile:hover .tile-actions") &&
    css.includes(":focus-within") && css.includes("visibility: hidden") &&
    uiSmoke.includes('data-testid="client-live-action-reduction"') &&
    uiSmoke.includes('data-action="toggle-playback"') &&
    uiSmoke.includes('data-disconnect-scope="tile"'),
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
