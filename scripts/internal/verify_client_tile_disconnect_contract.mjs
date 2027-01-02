#!/usr/bin/env node
// 파일 용도: Client Live 타일/워크스페이스 연결 해제 계약을 검증한다.

import fs from "node:fs";
import process from "node:process";
import assert from "node:assert/strict";

import { findChrome, openBrowserPage } from "./ui_visual_smoke_lib.mjs";

const reactLive = [
  "frontend/src/client-live/LiveWorkspace.tsx",
  "frontend/src/client-live/webrtc-session.ts",
].map(filePath => fs.readFileSync(filePath, "utf8")).join("\n");
const reactCss = fs.readFileSync("frontend/src/client-live/live-console.css", "utf8");
const i18n = fs.readFileSync("src/ingress/product_ui_js.cpp", "utf8");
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
  "disconnect labels are localized",
  i18n.includes("'연결 해제': 'Disconnect'") &&
    i18n.includes("'전체 연결 해제': 'Disconnect all'") &&
    i18n.includes("연결 해제|채널 선택"),
);
check(
  "ops client UI smoke tracks tile disconnect contract",
  uiSmoke.includes('data-disconnect-contract="tile-disconnect-clears-slot,workspace-disconnect-keeps-layout"') &&
    uiSmoke.includes('data-disconnect-scope="tile"') &&
    uiSmoke.includes('data-action="stop"') &&
    i18n.includes("'연결 해제': 'Disconnect'"),
);
check(
  "active React live workspace separates single-tile slot clear from workspace stopAll and constrains narrow menu width",
  reactLive.includes('data-disconnect-contract="tile-disconnect-clears-slot,workspace-disconnect-keeps-layout"') &&
    reactLive.includes('data-disconnect-scope="tile"') &&
    reactLive.includes("stopTile(index, { clearSlot: true })") &&
    reactLive.includes("소스 없음") &&
    reactLive.includes('id="liveAllStop"') &&
    reactLive.includes("controller.stopAll()") &&
    reactCss.includes("width: min(245px, calc(100vw - 20px));"),
);

// 전송 계층이 취소를 무시해도 늦은 자료가 현재 화면을 갱신할 수 없어야 한다.
async function checkGridRequestOwnership() {
  const { createChannelDataPoller, LiveSessionController } = await import('../../frontend/src/client-live/webrtc-session.ts');
  const replies = [], seen = [], stopped = [];
  const poller = createChannelDataPoller({
    onState: snapshot => seen.push(snapshot),
    fetchImpl: (url, { signal }) => {
      const reply = Promise.withResolvers();
      replies.push({ url, signal, ...reply });
      return reply.promise;
    },
  });
  const original = globalThis.fetch;
  const controller = new LiveSessionController(4, ['0','1','2','3'], {
    onChange() {}, onMetadata() {}, getVideo: () => null, isEnglish: () => false,
  });
  for (const tile of controller.tiles) {
    tile.sessionViewId = tile.viewId;
    tile.sessionId = 'session-' + tile.index;
  }
  const view = viewId => ({viewId, showEvents:false, showDashboard:true});
  globalThis.fetch = async (url, init) => {
    stopped.push([url, init.method, init.keepalive]);
    return new Response('{}');
  };
  try {
    const first = poller.setView(view('0'));
    await Promise.all(controller.tiles.slice(1).map(tile => controller.stopTile(tile.index)));
    assert.deepEqual(stopped, [1,2,3].map(i => ['/client/api/views/'+i+'/webrtc/session/session-'+i,'DELETE',true]));
    assert.equal(controller.tiles[0].sessionId, 'session-0');
    const same = poller.setView(view('0'));
    assert.equal(replies.length, 1);
    assert.equal(replies[0].url, '/client/api/views/0/dashboard');
    assert.equal(replies[0].signal.aborted, false);
    replies[0].resolve(Response.json({view:view('0'),dashboard:{marker:'current'}}));
    await Promise.all([first,same]);
    assert.equal(seen.at(-1).payload.dashboard.marker, 'current');

    const previous = poller.setView(view('3'));
    const latest = poller.setView(view('0'));
    assert.equal(replies.length, 3);
    assert.equal(replies[1].signal.aborted, true);
    assert.equal(replies[2].signal.aborted, false);
    const count = seen.length;
    replies[1].resolve(Response.json({view:view('3'),dashboard:{marker:'obsolete'}}));
    await previous;
    assert.equal(seen.length, count);
    assert.equal(seen.at(-1).payload, null);
    replies[2].reject(new Error('network failure'));
    await latest;
    assert.equal(seen.at(-1).state, 'error');
    assert.equal(seen.at(-1).payload, null);
    const retry = poller.refresh();
    assert.equal(replies.length, 4);
    replies[3].resolve(Response.json({view:view('0'),dashboard:{marker:'recovered'}}));
    await retry;
    assert.equal(seen.at(-1).payload.dashboard.marker, 'recovered');
  } finally {
    globalThis.fetch = original;
    poller.dispose();
  }
}

await checkGridRequestOwnership();

if (args.browserSmoke) {
  await runBrowserDisconnectSmoke();
}

if (failures.length > 0) {
  console.log("");
  console.log("== Client tile disconnect 실패 ==");
  for (const failure of failures) console.log(`- ${failure}`);
  process.exit(1);
}

console.log("");
console.log("== Client tile disconnect 통과 ==");

function parseArgs(rawArgs) {
  const parsed = {
    browserSmoke: false,
    httpBase: "http://127.0.0.1:8081",
    timeoutMs: 10000,
    chromePath: "",
    debugPort: 9930,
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

async function runBrowserDisconnectSmoke() {
  const browser = await openBrowserPage({
    httpBase: args.httpBase,
    pagePath: "/client/live",
    timeoutMs: args.timeoutMs,
    chromePath: args.chromePath || findChrome(),
    debugPort: args.debugPort,
    width: 1180,
    height: 900,
  });
  try {
    const result = await browser.evaluate(
      `
        (async () => {
          const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
          await wait(400);
          const first = document.querySelector('.live-drop-tile[data-tile="0"]');
          const second = document.querySelector('.live-drop-tile[data-tile="1"]');
          const disconnect = first?.querySelector('[data-action="stop"][data-disconnect-scope="tile"]');
          const workspaceDisconnect = document.querySelector('#liveAllStop');
          const before = {
            firstView: first?.dataset.viewId || '',
            secondView: second?.dataset.viewId || '',
            firstAssignment: first?.querySelector('[data-role="view-label"]')?.textContent || '',
            secondAssignment: second?.querySelector('[data-role="view-label"]')?.textContent || '',
          };
          workspaceDisconnect?.click();
          await wait(250);
          const afterWorkspace = {
            firstView: first?.dataset.viewId || '',
            secondView: second?.dataset.viewId || '',
            firstAssignment: first?.querySelector('[data-role="view-label"]')?.textContent || '',
            secondAssignment: second?.querySelector('[data-role="view-label"]')?.textContent || '',
          };
          disconnect?.click();
          await wait(500);
          const after = {
            firstView: first?.dataset.viewId || '',
            secondView: second?.dataset.viewId || '',
            firstAssignment: first?.querySelector('[data-role="view-label"]')?.textContent || '',
            secondAssignment: second?.querySelector('[data-role="view-label"]')?.textContent || '',
            workspaceText: document.querySelector('#liveAllStop')?.textContent || '',
            contract: document.querySelector('[data-disconnect-contract]')?.dataset.disconnectContract || '',
            forbidden: ['rtsp://', 'source URL', 'Developer URL', 'raw JSON', 'debugCounters', 'BBox diagnostics']
              .filter(item => document.body.innerText.includes(item)),
            overflowX: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
          };
          return {
            ok: before.firstView &&
              before.firstView === afterWorkspace.firstView && before.secondView === afterWorkspace.secondView &&
              before.firstAssignment === afterWorkspace.firstAssignment && before.secondAssignment === afterWorkspace.secondAssignment &&
              !after.firstView && after.firstAssignment.includes('소스 없음') &&
              before.secondView === after.secondView && before.secondAssignment === after.secondAssignment &&
              after.workspaceText.includes('전체 연결 해제') && after.forbidden.length === 0 && after.overflowX <= 2,
            before,
            afterWorkspace,
            after,
          };
        })()
      `,
      args.timeoutMs,
    );
    check("browser tile disconnect clears selected slot", Boolean(result?.after?.firstView === "" && result?.after?.firstAssignment?.includes("소스 없음")));
    check("browser tile disconnect preserves adjacent tile", Boolean(result?.before?.secondView === result?.after?.secondView && result?.before?.secondAssignment === result?.after?.secondAssignment));
    check("browser workspace disconnect preserves tile assignments", Boolean(result?.before?.firstView === result?.afterWorkspace?.firstView && result?.before?.secondView === result?.afterWorkspace?.secondView));
    check("browser tile disconnect hides restricted viewer material", Boolean(result?.after?.forbidden?.length === 0));
    check("browser tile disconnect avoids horizontal overflow", Boolean(Number(result?.after?.overflowX || 0) <= 2));
    if (!result?.ok) console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }

  const mobileBrowser = await openBrowserPage({
    httpBase: args.httpBase,
    pagePath: "/client/live",
    timeoutMs: args.timeoutMs,
    chromePath: args.chromePath || findChrome(),
    debugPort: args.debugPort + 1,
    width: 320,
    height: 900,
  });
  try {
    const mobileResult = await mobileBrowser.evaluate(
      `
        (async () => {
          const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
          await wait(400);
          const details = document.querySelector('.workspace-actions');
          const summary = details?.querySelector('summary');
          summary?.click();
          await wait(150);
          const viewportWidth = window.innerWidth;
          const menuItems = Array.from(document.querySelectorAll('.live-layout-presets, .live-layout-presets *, #liveAllStop'))
            .filter(item => {
              const rect = item.getBoundingClientRect();
              const style = getComputedStyle(item);
              return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
            })
            .map(item => {
              const rect = item.getBoundingClientRect();
              return {
                tag: item.tagName.toLowerCase(),
                id: item.id || '',
                text: (item.innerText || item.getAttribute('aria-label') || '').trim(),
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                width: Math.round(rect.width),
              };
            });
          const clipped = menuItems.filter(item => item.left < -1 || item.right > viewportWidth + 1);
          return {
            ok: Boolean(details?.open) && menuItems.length >= 4 && clipped.length === 0,
            open: Boolean(details?.open),
            viewportWidth,
            menuItems,
            clipped,
          };
        })()
      `,
      args.timeoutMs,
    );
    check("browser mobile workspace action menu is not clipped", Boolean(mobileResult?.ok));
    if (!mobileResult?.ok) console.log(JSON.stringify(mobileResult, null, 2));
  } finally {
    await mobileBrowser.close();
  }
}
