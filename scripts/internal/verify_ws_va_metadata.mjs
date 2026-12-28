#!/usr/bin/env node
// 파일 용도: VA metadata WebSocket side-channel의 handshake, control ack, metadata payload를 검증한다.
// 동작 요약: 실행 중인 서버에 WebSocket으로 접속해 schema, 제어 ack, 임시 tap cleanup을 확인한다.

import crypto from "node:crypto";
import {metadataShape,observeBundleAssets} from "./managed_api_observations.mjs";

import { assertKnownOptions } from "./script_arg_utils.mjs";

const args = process.argv.slice(2);
assertKnownOptions(args, ["http-base", "file", "timeout-ms", "h", "help"]);
let httpBase = process.env.MEDIA_SERVER_VERIFY_WS_METADATA_HTTP_BASE || "http://127.0.0.1:8080";
let fileToken = process.env.MEDIA_SERVER_VERIFY_WS_METADATA_FILE || "sample_h264.mp4";
let timeoutMs = Number(process.env.MEDIA_SERVER_VERIFY_WS_METADATA_TIMEOUT_MS || 8000);

for (let i = 0; i < args.length; i += 1) {
  const arg = args[i];
  const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
  const name = eq >= 0 ? arg.slice(0, eq) : arg;
  const inlineValue = eq >= 0 ? arg.slice(eq + 1) : undefined;
  const nextValue = () => inlineValue ?? args[++i];
  if (name === "--http-base") {
    httpBase = nextValue() || httpBase;
  } else if (name === "--file") {
    fileToken = nextValue() || fileToken;
  } else if (name === "--timeout-ms") {
    timeoutMs = Number(nextValue() || timeoutMs);
  } else if (arg === "-h" || arg === "--help") {
    console.log(`VA metadata WebSocket smoke

Usage:
  ./server.sh verify-ws-metadata [--http-base <url>] [--file <token>] [--timeout-ms <ms>]
`);
    process.exit(0);
  } else {
    throw new Error(`unknown option: ${arg}`);
  }
}

const base = new URL(httpBase);
const wsBase = new URL(httpBase);
wsBase.protocol = wsBase.protocol === "https:" ? "wss:" : "ws:";
const tempPath =
  `/ws/va-metadata?file=${encodeURIComponent(fileToken)}` +
  `&va=1&intervalMs=100&maxMessages=1&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 1000)}`;

function logPass(message) {
  console.log(`[pass] ${message}`);
}

function fail(message) {
  throw new Error(message);
}

async function fetchJson(pathname, init = undefined) {
  const response = await fetch(new URL(pathname, base), init);
  const text = await response.text();
  if (!response.ok) {
    fail(`${pathname} HTTP ${response.status}: ${text}`);
  }
  return JSON.parse(text);
}

async function waitForTapCleanup(timeout = 2000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    const taps = await fetchJson("/lab/analysis/taps");
    if (Number(taps.activeTaps || 0) === 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const taps = await fetchJson("/lab/analysis/taps");
  fail(`temporary WebSocket tap was not cleaned up: activeTaps=${taps.activeTaps}`);
}

function assertRuntimeMetadata(payload, label) {
  if (payload.schema !== "media-server.va.runtime-metadata.v1") {
    throw new Error(`${label}: WebSocket metadata unexpected schema: ${payload.schema}`);
  }
  if (!Array.isArray(payload.tracks) || !Array.isArray(payload.events) || !Array.isArray(payload.scenarios)) {
    fail(`${label}: runtime metadata arrays are missing`);
  }
  const projection = {
    schema: typeof payload.schema,
    tracks: Array.isArray(payload.tracks) ? "array" : typeof payload.tracks,
    events: Array.isArray(payload.events) ? "array" : typeof payload.events,
    scenarios: Array.isArray(payload.scenarios) ? "array" : typeof payload.scenarios,
    metrics: payload.metrics && typeof payload.metrics === "object" && !Array.isArray(payload.metrics) ? "object" : typeof payload.metrics,
  };
  const projectionSha256 = crypto.createHash("sha256").update(JSON.stringify(projection)).digest("hex");
  if (projectionSha256 !== "1557306a1200965a2f15e3003e033d7a49cccc1daa9d6d2d2298ca07900cbece") {
    fail(`${label}: WS metadata field/type frozen baseline SHA-256 mismatch: ${projectionSha256}`);
  }
}

async function readWebSocketSession(pathname, options = {}) {
  const wsUrl = new URL(pathname, wsBase).toString();
  return await new Promise((resolve, reject) => {
    const controls = [];
    let metadata = null, first = null;
    let settled = false;
    let opened = false;
    const expectedControlCount = Number(options.expectedControlCount || 0);
    const expectMetadata = options.expectMetadata !== false;
    const commandDelayMs = Number(options.commandDelayMs || 0);
    const timer = setTimeout(() => {
      finishReject(new Error("WebSocket metadata smoke timed out"));
    }, timeoutMs);
    const socket = new WebSocket(wsUrl);

    function finishResolve(value) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {}
      resolve(value);
    }

    function finishReject(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {}
      reject(error);
    }

    function maybeResolve() {
      if (expectedControlCount > 0 && controls.length < expectedControlCount) {
        return;
      }
      if (expectMetadata && (metadata == null || (options.progress && metadata === first))) {
        return;
      }
      finishResolve({
        controls,
        first,metadata,
      });
    }

    socket.addEventListener("open", () => {
      opened = true;
      logPass("WebSocket handshake 확인");
      logPass("WebSocket open 확인");
      const commands = Array.isArray(options.commands)
        ? options.commands
        : (options.command ? [options.command] : []);
      if (commands.length === 0) {
        return;
      }
      setTimeout(() => {
        for (const command of commands) {
          socket.send(JSON.stringify(command));
        }
      }, commandDelayMs);
    });

    socket.addEventListener("message", (event) => {
      try {
        const payload = JSON.parse(String(event.data));
        // 제어 응답과 재전송을 포함해 요약에서 사라질 수 있는 필드도 먼저 검사한다.
        if (metadataShape(payload).forbidden) throw new Error("private material in WebSocket metadata");
        if (payload.schema === "media-server.va.metadata-control.v1") {
          controls.push(payload);
        } else {
          if (options.progress) {
            assertRuntimeMetadata(payload,"continuing tap");
            if (!first) first=payload;
            else if (payload.frameId===first.frameId && payload.pts===first.pts) return;
            else if (!(payload.frameId>first.frameId && payload.pts>first.pts)) fail("WS metadata regressed");
          }
          metadata = payload;
        }
        maybeResolve();
      } catch (error) {
        finishReject(error instanceof Error ? error : new Error(String(error)));
      }
    });

    socket.addEventListener("error", () => {
      if (opened && expectedControlCount > 0 && controls.length >= expectedControlCount && (!expectMetadata || metadata != null)) {
        maybeResolve();
        return;
      }
      finishReject(new Error("WebSocket client error"));
    });

    socket.addEventListener("close", () => {
      if (settled) {
        return;
      }
      if (expectedControlCount > 0 && controls.length >= expectedControlCount && (!expectMetadata || metadata != null)) {
        maybeResolve();
        return;
      }
      if (!expectMetadata && expectedControlCount === 0) {
        finishResolve({ controls, metadata });
        return;
      }
      finishReject(new Error("WebSocket closed before expected payloads arrived"));
    });
  });
}

await fetchJson("/health");
logPass("HTTP health ok");
await waitForTapCleanup();

const temp = await readWebSocketSession(tempPath, { expectMetadata: true });
assertRuntimeMetadata(temp.metadata, "temporary source WebSocket");
if (!temp.metadata.metrics || typeof temp.metadata.metrics !== "object") {
  fail("temporary source WebSocket: runtime metrics summary is missing");
}
logPass("WebSocket 임시 source metadata schema 확인");
logPass("WebSocket 임시 source metadata tracks array 확인");
logPass("WebSocket 임시 source metadata events array 확인");
logPass("WebSocket 임시 source metadata scenarios array 확인");
logPass("WebSocket 임시 source metadata metrics object 확인");

await waitForTapCleanup();
logPass("WebSocket 임시 analysis tap cleanup 확인");

const created = await fetchJson(`/lab/analysis/taps?file=${encodeURIComponent(fileToken)}&va=1`, {
  method: "POST",
});
const tapId = created.tapId;
if (!tapId) fail("failed to create explicit analysis tap");

let observation;
try {
  const readTap = () => readWebSocketSession(
    `/ws/va-metadata?tapId=${encodeURIComponent(tapId)}&intervalMs=100&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 1000)}`,
    { expectMetadata: true, progress:true }
  );
  const tapPayload = await readTap();
  // 공식 LAB 소유 tap만 사용한다. 다른 세션이나 장시간 부하의 tap은 변경하지 않는다.
  let assetWindow;
  if (process.env.MEDIA_SERVER_OBSERVE_WS_ASSETS === "1") {
    const requests=await observeBundleAssets(httpBase,process.cwd());
    const readback=await readTap();
    assertRuntimeMetadata(readback.metadata,"tap after bundle");
    assetWindow={requests,target:tapId,after:readback.metadata};
  }
  assertRuntimeMetadata(tapPayload.metadata, "tapId WebSocket");
  logPass("WebSocket tapId 재사용 metadata schema 확인");
  logPass("WebSocket tapId 재사용 metadata tracks array 확인");
  logPass("WebSocket tapId 재사용 metadata events array 확인");
  logPass("WebSocket tapId 재사용 metadata scenarios array 확인");

  const subscribed = await readWebSocketSession(
    `/ws/va-metadata?tapId=${encodeURIComponent(tapId)}&intervalMs=1000&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 2000)}`,
    {
      command: {
        type: "subscribe",
        eventType: "loitering",
        includeMetrics: false,
        maxEvents: 3,
        staleAfterMs: 300,
        maxMessages: 2,
      },
      expectedControlCount: 1,
      expectMetadata: false,
    }
  );
  const subscribeAck = subscribed.controls?.[0];
  if (!Array.isArray(subscribeAck?.filter?.eventTypes) ||
      subscribeAck.filter.eventTypes[0] !== "loitering" ||
      subscribeAck.includeMetrics !== false ||
      Number(subscribeAck.maxEvents) !== 3 ||
      Number(subscribeAck.staleAfterMs) !== 1000 ||
      Number(subscribeAck.maxMessages) !== 2) {
    fail(`WebSocket subscribe ack mismatch: ${JSON.stringify(subscribeAck)}`);
  }
  logPass("WebSocket subscribe control ack 확인");

  const paused = await readWebSocketSession(
    `/ws/va-metadata?tapId=${encodeURIComponent(tapId)}&intervalMs=1000&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 2000)}`,
    {
      commands: [{ type: "unsubscribe" }, { type: "status" }],
      expectedControlCount: 2,
      expectMetadata: false,
      commandDelayMs: 50,
    }
  );
  const unsubscribeAck = paused.controls?.[0];
  const statusAck = paused.controls?.[1];
  if (unsubscribeAck?.subscribed !== false || statusAck?.subscribed !== false || statusAck?.action !== "status") {
    fail(`WebSocket unsubscribe/status subscribed state mismatch: ${JSON.stringify(paused.controls)}`);
  }
  logPass("WebSocket unsubscribe control ack 확인");
  logPass("WebSocket status control ack 확인");

  const resumed = await readWebSocketSession(
    `/ws/va-metadata?tapId=${encodeURIComponent(tapId)}&intervalMs=1000&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 2000)}`,
    {
      commands: [{ type: "unsubscribe" }, { type: "resume" }],
      expectedControlCount: 2,
      expectMetadata: false,
      commandDelayMs: 50,
    }
  );
  const resumeAck = resumed.controls?.[1];
  if (resumeAck?.subscribed !== true || resumeAck?.action !== "resume") {
    fail(`WebSocket resume ack mismatch: ${JSON.stringify(resumed.controls)}`);
  }
  logPass("WebSocket resume control ack 확인");

  const reset = await readWebSocketSession(
    `/ws/va-metadata?tapId=${encodeURIComponent(tapId)}&intervalMs=1000&streamMaxDurationMs=${Math.max(timeoutMs - 1000, 2000)}`,
    {
      commands: [
        { type: "subscribe", eventType: "loitering", includeMetrics: false, maxMessages: 2 },
        { type: "reset" },
      ],
      expectedControlCount: 2,
      expectMetadata: false,
      commandDelayMs: 50,
    }
  );
  const resetAck = reset.controls?.[1];
  if (!Array.isArray(resetAck?.filter?.eventTypes) ||
      resetAck.filter.eventTypes.length !== 0 ||
      resetAck.includeMetrics !== true ||
      Number(resetAck.maxMessages) !== 0 ||
      resetAck.action !== "reset") {
    fail(`WebSocket reset ack mismatch: ${JSON.stringify(reset.controls)}`);
  }
  logPass("WebSocket reset control ack 확인");
  logPass("WebSocket reset 기본값 복원 확인");

  if (process.env.MEDIA_SERVER_API_OBSERVATIONS === "1") {
    const projection = row => ({metadata:metadataShape(row),schema:row.schema,frameId:row.frameId,pts:row.pts,
      stream:crypto.createHash("sha256").update(row.streamId).digest("hex"),
      tracks:row.tracks.length,events:row.events.length,scenarios:row.scenarios.length});
    observation = {temporary:projection(temp.metadata),first:projection(tapPayload.first),selected:projection(tapPayload.metadata),
      assetWindow:assetWindow && {...assetWindow,after:projection(assetWindow.after)},
      target:tapId,filter:subscribeAck.filter.eventTypes,paused:unsubscribeAck.subscribed,status:statusAck.subscribed,
      resumed:resumeAck.subscribed,reset:resetAck.filter.eventTypes,metrics:resetAck.includeMetrics};
  }
} finally {
  if(observation) observation.releaseNs=String(process.hrtime.bigint());
  await fetchJson(`/lab/analysis/taps/${encodeURIComponent(tapId)}`, {method:"DELETE"});
  const absent = await fetch(new URL(`/lab/analysis/taps/${encodeURIComponent(tapId)}`, base));
  if (absent.status !== 404) fail("owned tap still present");
  await absent.arrayBuffer();
  await waitForTapCleanup();
  if (observation) observation.retiredStatus = absent.status;
}
if (observation) console.log(JSON.stringify({webSocket:observation}));
console.log("[summary] pass=9 fail=0");
