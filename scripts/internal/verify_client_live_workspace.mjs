#!/usr/bin/env node
// 파일 용도: Client Live가 source tree와 drag/drop workspace 계약을 유지하는지 정적으로 검증한다.

import fs from "node:fs";
import process from "node:process";

import {
  findChrome,
  openBrowserPage,
} from "./ui_visual_smoke_lib.mjs";

const reactLive = [
  "frontend/src/client-live/LiveWorkspace.tsx",
  "frontend/src/client-live/live-types.ts",
  "frontend/src/client-live/webrtc-session.ts",
  "frontend/src/client-live/LiveSummaries.tsx",
].map(filePath => fs.readFileSync(filePath, "utf8")).join("\n");
const reactCss = fs.readFileSync("frontend/src/client-live/live-console.css", "utf8");
const css = [
  "src/ingress/product_ui_css.cpp",
  "src/ingress/product_ui_client_css.cpp",
].map(filePath => fs.readFileSync(filePath, "utf8")).join("\n");
const uiSmoke = fs.readFileSync("scripts/internal/verify_ops_client_ui_smoke.mjs", "utf8");
const args = parseArgs(process.argv.slice(2));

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
  "client live uses only permitted view IDs for assignment and drag/drop",
  reactLive.includes('draggable={!disabled}') &&
    reactLive.includes('data-source-view={view.viewId}') &&
    reactLive.includes("event.dataTransfer.setData('text/plain', view.viewId)") &&
    reactLive.includes("event.dataTransfer.getData('text/plain')") &&
    reactLive.includes('data-role="view-label"') &&
    !/sourceUrl|rtspUrl/i.test(reactLive.split('className="live-source-dock')[1].split('className="live-selected-header"')[0]) &&
    reactCss.includes('.tile[data-drop-state="over"]') &&
    reactCss.includes('.live-source-dock') &&
    reactCss.includes('@media (max-width: 860px)'),
);
check(
  "VA controls and default mode are checked in the mounted workspace",
  reactLive.includes('data-testid="client-live-va-overlay-toggle"') &&
    reactLive.includes('data-mode-action={mode}') &&
    reactLive.includes('data-role="tile-playback-icon"') &&
    /\.tile-stage video\s*\{[^}]*object-fit:\s*contain/.test(reactCss) &&
    !/\.tile-stage video\s*\{[^}]*object-fit:\s*cover/.test(reactCss) &&
    uiSmoke.includes("first tile default VA overlay mode is not active") &&
    uiSmoke.includes("transfer.getData('text/plain')"),
);
check(
  "client header account controls have screenshot overlap smoke",
  uiSmoke.includes("client account controls overlap") &&
    uiSmoke.includes("client account item outside menu") &&
    uiSmoke.includes("account controls overlap") &&
    uiSmoke.includes("Shell account header smoke") &&
    uiSmoke.includes("client header is not stable while scrolling") &&
    css.includes("body.client-shell .account-copy") &&
    css.includes("body.client-shell .account-controls") &&
    css.includes("position: sticky;"),
);
check(
  "product shell uses formal brand mark with client nav label",
  uiSmoke.includes('class="brand-mark"') &&
    uiSmoke.includes("'클라이언트'") &&
    css.includes("body.product-shell .brand-mark") &&
    !css.includes('body.product-shell .brand-mark::before'),
);
check(
  "active React live workspace preserves source tree, drag-drop, 16:9 contain, rule deep-link, and dashboard permission gate",
  reactLive.includes('data-testid="client-live-workspace"') &&
    reactLive.includes('data-workspace-model="source-tree,drag-drop-grid,multi-source"') &&
    reactLive.includes('data-testid="client-live-drop-grid"') &&
    reactLive.includes('data-testid="client-live-source-tree"') &&
    reactLive.includes('role="tree"') &&
    reactLive.includes('role="treeitem"') &&
    reactLive.includes("assignViewToTile") &&
    reactLive.includes("parseLiveDeepLink") &&
    reactLive.includes("const dashboardDenied = view.showDashboard === false;") &&
    reactLive.includes("data-dashboard-access={dashboardDenied ? 'denied' : 'granted'}") &&
    reactCss.includes("aspect-ratio: 16 / 9;") &&
    reactCss.includes("object-fit: contain;") &&
    !reactLive.includes("rtspUrl"),
);

if (failures.length > 0) {
  console.log("");
  console.log("== Client Live workspace 실패 ==");
  for (const failure of failures) {
    console.log(`- ${failure}`);
  }
  process.exit(1);
}

if (args.browserSmoke) {
  await runBrowserDragDropSmoke();
}

if (failures.length > 0) {
  console.log("");
  console.log("== Client Live workspace 실패 ==");
  for (const failure of failures) {
    console.log(`- ${failure}`);
  }
  process.exit(1);
}

console.log("");
console.log("== Client Live workspace 통과 ==");

function parseArgs(rawArgs) {
  const parsed = {
    browserSmoke: false,
    httpBase: "http://127.0.0.1:8081",
    timeoutMs: 10000,
    chromePath: "",
    debugPort: 9877,
  };
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index];
    if (arg === "--browser-smoke") {
      parsed.browserSmoke = true;
    } else if (arg === "--http-base") {
      parsed.httpBase = rawArgs[++index] || parsed.httpBase;
    } else if (arg === "--timeout-ms") {
      parsed.timeoutMs = Number(rawArgs[++index] || parsed.timeoutMs);
    } else if (arg === "--chrome-path") {
      parsed.chromePath = rawArgs[++index] || "";
    } else if (arg === "--debug-port") {
      parsed.debugPort = Number(rawArgs[++index] || parsed.debugPort);
    } else {
      failures.push(`unknown option: ${arg}`);
      console.log(`[fail] unknown option: ${arg}`);
    }
  }
  return parsed;
}

async function runBrowserDragDropSmoke() {
  const chromePath = args.chromePath || findChrome();
  const browser = await openBrowserPage({
    httpBase: args.httpBase,
    pagePath: "/client/live",
    timeoutMs: args.timeoutMs,
    chromePath,
    debugPort: args.debugPort,
    width: 1180,
    height: 900,
  });
  try {
    const result = await browser.evaluate(
      `
        (async () => {
          const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
          const sourceNodes = Array.from(document.querySelectorAll('[data-source-view]'));
          const targetTile = document.querySelector('.live-drop-tile[data-tile="0"]');
          if (!targetTile) return { ok: false, reason: 'target tile missing' };
          const beforeView = targetTile.dataset.viewId || '';
          const source = sourceNodes.find(node => node.dataset.sourceView !== beforeView &&
            node.getAttribute('aria-disabled') !== 'true');
          if (!source) return {ok:false,reason:'different permitted camera missing'};
          const nextView = source.dataset.sourceView || '';
          const dataTransfer = new DataTransfer();
          source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer }));
          targetTile.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer }));
          targetTile.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
          targetTile.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
          source.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer }));
          await wait(1200);
          const forbidden = ['rtsp://', 'source URL', 'Developer URL', 'raw JSON', 'debugCounters', 'BBox diagnostics']
            .filter(text => document.body.innerText.includes(text));
          const afterView = targetTile.dataset.viewId || '';
          const overflowX = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
          return {
            ok: afterView === nextView && beforeView !== afterView && forbidden.length === 0 && overflowX <= 2,
            beforeView,
            afterView,
            nextView,
            assignment: targetTile.querySelector('[data-role="view-label"]')?.textContent || '',
            sourceCounts: sourceNodes.map(node => ({
              view: node.dataset.sourceView || '',
              count: node.querySelector('[data-role="assigned-count"]')?.textContent || '',
            })),
            forbidden,
            overflowX,
          };
        })()
      `,
      args.timeoutMs,
    );
    check("browser drag drop assigns selected source", result?.afterView === result?.nextView);
    check("browser drag drop changes target tile", Boolean(result?.beforeView !== result?.afterView));
    check("browser drag drop hides restricted viewer material", Boolean(result?.forbidden?.length === 0));
    check("browser drag drop avoids horizontal overflow", Boolean(Number(result?.overflowX || 0) <= 2));
    if (!result?.ok) {
      console.log(JSON.stringify(result, null, 2));
    }
  } finally {
    await browser.close();
  }
}
