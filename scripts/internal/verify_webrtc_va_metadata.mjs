#!/usr/bin/env node
import { isolatedChromeArgs, stopOwnedChrome, bindChromeCleanup, browserEnvironment, finishBrowserCheck } from "./official_test_browser.mjs";
// 파일 용도: WebRTC VA metadata DataChannel을 브라우저 RTCPeerConnection으로 자동 검증한다.
// 동작 요약: vaMetadata=1 세션에서 video track, ICE 연결, DataChannel open, metadata schema를 확인한다.

import {assetProgress,metadataShape,checkWebRtcPackages,receiverBytes,receiverAnswer,metadataWriteErrors} from "./managed_api_observations.mjs";
import {assertLocalIceConfig} from "./verify_local_ice_guard.mjs";
import {validateOffer, validateCreated, validateIce, validateDeleted, validateMalformed} from './verify_whep_local_signaling.mjs';
import fs from "node:fs";
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import { assertKnownOptions } from "./script_arg_utils.mjs";

const rawArgs = process.argv.slice(2);
assertKnownOptions(rawArgs, [
  "http-base",
  "file",
  "timeout-ms",
  "hold-ms",
  "stall-after-ms",
  "interval-ms",
  "max-buffered-bytes",
  "debug-port",
  "chrome-path",
  "summary-file",
  "log-file",
  "h",
  "help",
]);
const args = parseArgs(rawArgs);
const httpBase = (args.httpBase || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_HTTP_BASE || "http://127.0.0.1:8080").replace(/\/+$/, "");
const fileToken = args.file || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_FILE || "sample_h264.mp4";
const timeoutMs = Number(args.timeoutMs || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_TIMEOUT_MS || 45000);
const holdMs = Number(args.holdMs || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_HOLD_MS || 0);
const stallAfterMs = Number(args.stallAfterMs || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_STALL_AFTER_MS || 10000);
const intervalMs = Number(args.intervalMs || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_INTERVAL_MS || 100);
const maxBufferedBytes = Number(args.maxBufferedBytes || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_MAX_BUFFERED_BYTES || 0);
const debugPort = Number(args.debugPort || process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_DEBUG_PORT || 9233);
const chromePath = args.chromePath || process.env.CHROME_PATH || findChrome();
const summaryFile =
  args.summaryFile ||
  process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_SUMMARY ||
  path.join(os.tmpdir(), `media_server_webrtc_va_metadata_summary_${Date.now()}.json`);
const logFile =
  args.logFile ||
  process.env.MEDIA_SERVER_VERIFY_WEBRTC_VA_METADATA_LOG ||
  path.join(os.tmpdir(), `media_server_webrtc_va_metadata_chrome_${Date.now()}.log`);

const egressSource = fs.readFileSync("src/ingress/webrtc_egress_session.cpp", "utf8");
const egressHeader = fs.readFileSync("include/ingress/webrtc_egress_session.h", "utf8");
const cmakeSource = fs.readFileSync("CMakeLists.txt", "utf8");
const readmeKo = fs.readFileSync("README.md", "utf8");
const readmeEn = fs.readFileSync("README.en.md", "utf8");
const setRemoteAnswerSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::SetRemoteAnswer(");
const applyNegotiatedPayloadTypesSource = extractFunctionBody(egressSource, "void WebRtcEgressSession::ApplyNegotiatedPayloadTypes(");
const publishMetadataSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::PublishAnalysisMetadata(");
const iceStateSource = extractFunctionBody(egressSource, "void WebRtcEgressSession::HandleIceConnectionStateChanged()");
const startSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::Start(");
const stopSource = extractFunctionBody(egressSource, "void WebRtcEgressSession::Stop()");
const createOfferSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::CreateOffer(");
const createAnswerSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::CreateAnswer(");
const setRemoteOfferLifecycleSource = extractFunctionBody(egressSource, "bool WebRtcEgressSession::SetRemoteOffer(");
const addRemoteIceSource = extractFunctionBody(egressSource, "void WebRtcEgressSession::AddRemoteIceCandidate(");
const boundedPromiseSource = extractFunctionBody(egressSource, "GstPromiseResult WaitForBoundedPromise(");
const quarantineCleanupSource = extractFunctionBody(egressSource, "void QuarantineFailedWebRtcCleanup(");
const shutdownSource = fs.readFileSync("include/ingress/webrtc_transport_shutdown.h", "utf8");
const stateCompletionSource = extractFunctionBody(shutdownSource, "inline bool SettleElementState(");
const finalNullCall = "detail::SettleElementState(pipeline_, GST_STATE_NULL, 5 * GST_SECOND)";
assertSourceContract(
  setRemoteAnswerSource.includes("ApplyNegotiatedPayloadTypes(sdp_answer)") &&
    applyNegotiatedPayloadTypesSource.includes('ExtractPrimaryPayloadType(sdp_text, "video")') &&
    applyNegotiatedPayloadTypesSource.includes('OwnSdk<gst_object_unref>(gst_bin_get_by_name_recurse_up(GST_BIN(pipeline_), "video_pay"))') &&
    applyNegotiatedPayloadTypesSource.includes("encoding-name=H264") &&
    applyNegotiatedPayloadTypesSource.includes('g_object_set(video_pay.get(), "pt", *video_pt, nullptr)'),
  "MEDIA-015 exact H264 negotiation state missing from SetRemoteAnswer",
);
assertSourceContract(
  stopSource.includes("peer_close_complete = " + finalNullCall) &&
    stopSource.indexOf(finalNullCall) < stopSource.indexOf("if (peer_close_complete) {") &&
    stateCompletionSource.includes("gst_element_set_state(element, target) == GST_STATE_CHANGE_FAILURE") &&
    stateCompletionSource.includes("gst_element_get_state(element, &current, &pending, timeout)") &&
    stateCompletionSource.includes("settled == GST_STATE_CHANGE_SUCCESS && current == target && pending == GST_STATE_VOID_PENDING"),
  "SAFE-009 final teardown must confirm a settled NULL before releasing SDK references",
);
assertSourceContract(publishMetadataSource.includes("++metadata_send_failures_") && !publishMetadataSource.includes("StopMediaOutput") && iceStateSource.includes('StartMediaOutputIfReady("ice-connected")'), "MEDIA-018 metadata failure must remain isolated from media output readiness");
// 닫힌 채널의 즉시 반환과 열린 채널의 SDK 실패를 각 분기 안에서 확인한다.
assertSourceContract(/!metadata_channel_open_\)\s*\{\s*\+\+metadata_messages_skipped_;\s*return false;\s*\}/.test(publishMetadataSource) &&
  /queued = gst_webrtc_data_channel_send_string_full\([^;]+;[\s\S]*?if \(queued == TRUE\)\s*\{[^}]*return true;\s*\}\s*\{[^{}]*\+\+metadata_send_failures_;\s*\+\+metadata_messages_dropped_;\s*\}/.test(publishMetadataSource) &&
  /send failed session=[\s\S]*?return false;\s*#else/.test(publishMetadataSource),
  "MEDIA-020 closed guard and SDK write failure must both return false");
assertSourceContract(
  stopSource.includes("metadata_data_channel = metadata_data_channel_") &&
    stopSource.includes("metadata_data_channel_ = nullptr") &&
    stopSource.includes("disconnect_handler(metadata_data_channel, &metadata_open_handler_id_)") &&
    stopSource.includes("disconnect_handler(metadata_data_channel, &metadata_close_handler_id_)") &&
    stopSource.includes("disconnect_handler(metadata_data_channel, &metadata_error_handler_id_)") &&
    stopSource.includes("gst_webrtc_data_channel_close(metadata_data_channel)") &&
    stopSource.indexOf("disconnect_handler(metadata_data_channel, &metadata_open_handler_id_)") <
      stopSource.indexOf("gst_webrtc_data_channel_close(metadata_data_channel)") &&
    stopSource.indexOf("gst_webrtc_data_channel_close(metadata_data_channel)") <
      stopSource.indexOf(finalNullCall),
  "MEDIA-025 DataChannel close must precede pipeline NULL teardown",
);
assertSourceContract(
  checkWebRtcPackages(cmakeSource) &&
    readmeKo.includes("GStreamer 1.28+") &&
    readmeEn.includes("GStreamer 1.28+") &&
    stopSource.includes('g_signal_lookup("close", G_OBJECT_TYPE(webrtcbin_))') &&
    /if \(close_signal == 0\) \{[\s\S]*?close signal unavailable; quarantining pipeline cleanup[\s\S]*?peer_close_complete = false;\s*\}/.test(stopSource) &&
    stopSource.includes('g_signal_emit_by_name(webrtcbin_, "close", close_promise.promise)') &&
    stopSource.includes("WaitForBoundedPromise(close_promise, std::chrono::seconds(5))") &&
    /if \(close_result != GST_PROMISE_RESULT_REPLIED\) \{[\s\S]*?close did not complete; quarantining pipeline cleanup[\s\S]*?peer_close_complete = false;\s*\}/.test(stopSource) &&
    stopSource.includes("if (peer_close_complete && pipeline_ != nullptr)") &&
    !stopSource.includes("gst_promise_wait(") &&
    stopSource.indexOf('g_signal_emit_by_name(webrtcbin_, "close", close_promise.promise)') <
      stopSource.indexOf("WaitForBoundedPromise(close_promise, std::chrono::seconds(5))") &&
    stopSource.indexOf("WaitForBoundedPromise(close_promise, std::chrono::seconds(5))") <
      stopSource.indexOf("if (close_result != GST_PROMISE_RESULT_REPLIED)") &&
    stopSource.indexOf("if (close_result != GST_PROMISE_RESULT_REPLIED)") <
      stopSource.indexOf(finalNullCall),
  "MEDIA-025 GStreamer 1.28 PeerConnection close must reply before pipeline NULL teardown",
);
const signalingLockAnchor = "std::lock_guard lifecycle_lock(signaling_lifecycle_mu_)";
assertSourceContract(
  egressHeader.includes("std::mutex signaling_lifecycle_mu_;") &&
    ["started_", "negotiation_ready_", "ice_connected_", "media_output_ready_"].every((field) =>
      egressHeader.includes(`std::atomic_bool ${field}`),
    ) &&
    [stopSource, createOfferSource, createAnswerSource, setRemoteOfferLifecycleSource, setRemoteAnswerSource, addRemoteIceSource].every(
      (body) => body.includes(signalingLockAnchor),
    ),
  "MEDIA-025 external signaling and Stop must serialize while callback-visible lifecycle flags remain atomic",
);
assertSourceContract(
  egressHeader.includes("public std::enable_shared_from_this<WebRtcEgressSession>") &&
    !egressHeader.includes("GstElement* webrtcbin() const") &&
    egressSource.includes("struct SessionCallbackBinding") &&
    egressSource.includes("std::weak_ptr<WebRtcEgressSession> session") &&
    egressSource.includes("class ScopedGStreamerCallback final") &&
    !egressSource.includes("static_cast<WebRtcEgressSession*>(user_data)") &&
    !egressSource.includes("gst_promise_new_with_change_func(OnOfferCreated, this") &&
    !egressSource.includes("gst_promise_new_with_change_func(OnAnswerCreated, this") &&
    createOfferSource.includes("NewSessionCallbackBinding(shared_from_this(), webrtcbin_)") &&
    createAnswerSource.includes("NewSessionCallbackBinding(shared_from_this(), webrtcbin_)") &&
    stopSource.includes("stopping_gstreamer_callbacks_ = true") &&
    stopSource.includes("active_gstreamer_callbacks_ == 0") &&
    stopSource.indexOf("active_gstreamer_callbacks_ == 0") <
      stopSource.indexOf("disconnect_handler(webrtcbin_, &ice_candidate_handler_id_)") &&
    stopSource.indexOf("disconnect_handler(webrtcbin_, &ice_candidate_handler_id_)") <
      stopSource.indexOf("gst_webrtc_data_channel_close(metadata_data_channel)") &&
    stopSource.indexOf("gst_webrtc_data_channel_close(metadata_data_channel)") <
      stopSource.indexOf('g_signal_emit_by_name(webrtcbin_, "close", close_promise.promise)'),
  "MEDIA-025 weak callback ownership and active-callback drain must precede peer teardown",
);
assertSourceContract(
  boundedPromiseSource.includes("cv.wait_for(lock, timeout") &&
    boundedPromiseSource.includes("gst_promise_interrupt(bounded.promise)") &&
    boundedPromiseSource.includes("std::chrono::milliseconds(100)") &&
    setRemoteOfferLifecycleSource.includes("WaitForBoundedPromise(promise, std::chrono::seconds(5))") &&
    setRemoteOfferLifecycleSource.includes("promise_result != GST_PROMISE_RESULT_REPLIED") &&
    setRemoteAnswerSource.includes("WaitForBoundedPromise(promise, std::chrono::seconds(5))") &&
    setRemoteAnswerSource.includes("promise_result != GST_PROMISE_RESULT_REPLIED") &&
    !setRemoteOfferLifecycleSource.includes("gst_promise_wait(") &&
    !setRemoteAnswerSource.includes("gst_promise_wait("),
  "MEDIA-025 close and remote-description promise waits must be bounded and fail closed",
);
assertSourceContract(
  stopSource.includes("std::exchange(webrtcbin_, nullptr)") &&
    stopSource.includes("std::exchange(pipeline_, nullptr)") &&
    stopSource.includes("QuarantineFailedWebRtcCleanup(std::move(cleanup))") &&
    stopSource.indexOf("std::exchange(webrtcbin_, nullptr)") <
      stopSource.indexOf("QuarantineFailedWebRtcCleanup(std::move(cleanup))") &&
    stopSource.indexOf("std::exchange(pipeline_, nullptr)") <
      stopSource.indexOf("QuarantineFailedWebRtcCleanup(std::move(cleanup))") &&
    startSource.indexOf("cleanup_reserve_ = std::make_unique<QuarantinedWebRtcCleanup>()") >= 0 &&
    startSource.indexOf("cleanup_reserve_ = std::make_unique<QuarantinedWebRtcCleanup>()") < startSource.indexOf("gst_parse_launch(") &&
    stopSource.includes("auto cleanup = std::move(cleanup_reserve_)") &&
    quarantineCleanupSource.includes("cleanup->next = std::move(quarantine.first)") &&
    quarantineCleanupSource.includes("quarantine.first = std::move(cleanup)") &&
    egressSource.includes("static auto* quarantine = new WebRtcCleanupQuarantine()") &&
    egressSource.includes("std::recursive_mutex& WebRtcStartQuarantineMutex()") &&
    quarantineCleanupSource.includes("std::lock_guard<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") &&
    startSource.includes("std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") &&
    stopSource.includes("std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") &&
    startSource.indexOf("std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") <
      startSource.indexOf("HasQuarantinedWebRtcCleanup()") &&
    startSource.indexOf("std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") <
      startSource.indexOf("started_ = true") &&
    stopSource.indexOf("std::unique_lock<std::recursive_mutex> start_quarantine_lock(WebRtcStartQuarantineMutex())") <
      stopSource.indexOf("std::lock_guard lifecycle_lock(signaling_lifecycle_mu_)") &&
    startSource.includes("HasQuarantinedWebRtcCleanup()") &&
    startSource.includes("WebRTC cleanup quarantine active; restart required") &&
    !startSource.includes("start_quarantine_lock.unlock()") &&
    !startSource.includes("start_quarantine_lock.release()") &&
    !stopSource.includes("start_quarantine_lock.unlock()") &&
    !stopSource.includes("start_quarantine_lock.release()") &&
    !quarantineCleanupSource.includes("start_quarantine_lock.unlock()") &&
    !quarantineCleanupSource.includes("start_quarantine_lock.release()") &&
    !egressSource.includes("ScheduleDeferredWebRtcCleanup") &&
    !quarantineCleanupSource.includes("std::thread") &&
    !quarantineCleanupSource.includes(".detach()") &&
    !quarantineCleanupSource.includes("WaitForBoundedPromise") &&
    !quarantineCleanupSource.includes("g_signal_emit_by_name"),
  "MEDIA-025 non-replied peer cleanup must transfer to process-lifetime quarantine and block new starts",
);

if (args.help || args.h) {
  console.log(`WebRTC VA metadata DataChannel smoke

Usage:
  ./server.sh verify-webrtc-va-metadata [--http-base <url>] [--file <token>] [--timeout-ms <ms>]
    [--hold-ms <ms>] [--stall-after-ms <ms>] [--interval-ms <ms>] [--max-buffered-bytes <bytes>]

Summary JSON:
  ${summaryFile}
`);
  process.exit(0);
}

const summary = {
  ok: false,
  kind: "webrtc-va-metadata",
  httpBase,
  file: fileToken,
  timeoutMs,
  holdMs,
  stallAfterMs,
  intervalMs,
  maxBufferedBytes,
  debugPort,
  logFile,
  checks: [
    "webrtcSessionCreated",
    "videoTrackOnTrack",
    "iceConnected",
    "dataChannelOpen",
    "metadataMessageReceived",
    "metadataSchemaParse",
    "tracksEventsArrays",
    "syncDiagnostics",
  ],
};

const diagnosticPlan=process.env.MEDIA_SERVER_METADATA_DIAGNOSTIC;
let browser = null;
try {
  if (!chromePath) {
    throw new Error("Chrome executable not found. Set CHROME_PATH or install Chrome/Chromium.");
  }
  await fetchJson("/health");
  logPass("HTTP health ok");

  if(process.env.MEDIA_SERVER_DURATION_TRANSPORT === "1"){
    assertLocalIceConfig(await fetchJson("/webrtc/config"),Number(process.env.MEDIA_SERVER_LONGRUN_ICE_PORT));
  }
  browser = await launchBrowser(debugPort);
  // 브라우저의 경과만 사용한다. 왕복 지연만큼 앞선 보수적 시작점이다.
  const before=process.hrtime.bigint();
  const browserStart=await browser.evaluate("performance.now()",timeoutMs);
  const result = await browser.evaluate(buildBrowserVerificationExpression(), timeoutMs + holdMs + 5000);
  if(diagnosticPlan && result?.diagnosticFailure){
    summary.partial=result;
    throw Error(result.diagnosticFailure);
  }
  result.releaseNs=String(before+BigInt(Math.floor((result.releaseMs-browserStart)*1e6)));
  if(result.isolation?.probe){
    const probe=result.isolation.probe;
    const owner=value=>crypto.createHash("sha256").update(value).digest("hex");
    probe.ownerSha256=owner(probe.session);
    probe.closedGuard={sourceSha256:owner(egressSource),staticReturn:false};
    for(const key of ['receivedMessage','before','failure','progress','after']){
      const point=probe[key];
      if(!point)continue;
      if(point.session!==probe.session)throw Error("foreign receiver sample");
      point.ownerSha256=probe.ownerSha256;
      delete point.session;
    }
    const log=process.env.MEDIA_SERVER_DURATION_TRANSPORT==="1"
      ?path.join(process.env.MEDIA_SERVER_PREDEV_OWNED_WORK,"product-256.log")
      :path.join(process.env.TMPDIR,"stderr.log");
    probe.writeErrors=metadataWriteErrors(fs.readFileSync(log)).filter(e=>e.session===probe.ownerSha256);
    probe.traceSha256=owner(JSON.stringify(probe.writeErrors));
    probe.elapsedMs=probe.releaseMs-browserStart;
    delete probe.session;
  }
  if(process.env.MEDIA_SERVER_DURATION_TRANSPORT === "1"){
    const run=await browser.evaluate(`(${durationWhep.toString()})(${JSON.stringify(httpBase)},${JSON.stringify("sample_h264_video_only.mp4")})`,25000);
    const offer=validateOffer(run.offer);
    const {location}=validateCreated(run.created,offer);
    validateMalformed(run.malformed);
    validateDeleted(run.deleted,false);
    validateDeleted(run.repeated,true);
    const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
    result.whep={file:"sample_h264_video_only.mp4",owner:hash(location),offerSha256:hash(run.offer),
      answerSha256:hash(run.created.body),offer,created:run.created.status,
      before:validateIce(run.before),after:validateIce(run.after),malformed:run.malformed.status,
      deleted:run.deleted.status,repeated:run.repeated.status};
  }
  if(diagnosticPlan) Object.assign(summary,result);
  validateResult(result);
  Object.assign(summary, result, { ok: true, pass: 8, fail: 0 });
  logPass("WebRTC video track 수신 확인");
  logPass("WebRTC ICE connected 확인");
  logPass("WebRTC DataChannel open 확인");
  logPass("WebRTC DataChannel label va-metadata 확인");
  logPass("WebRTC metadata message 수신 확인");
  logPass("WebRTC metadata schema 확인");
  logPass("WebRTC metadata tracks array 확인");
  logPass("WebRTC metadata events array 확인");
  logPass("WebRTC metadata sync diagnostics 확인");
  process.exitCode = 0;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  summary.error = message;
  summary.ok = false;
  summary.pass = 0;
  summary.fail = 1;
  console.error(`[fail] ${message}`);
  console.error(`[log] ${logFile}`);
  process.exitCode = 1;
} finally {
  await finishBrowserCheck(browser, summary);
  if (summary.cleanupError) console.error(`[cleanup] ${summary.cleanupError}`);
  process.exitCode = summary.ok ? 0 : 1;
  console.log(`[summary] pass=${summary.pass} fail=${summary.fail}`);
  writeSummary(summaryFile, summary);
}

// 브라우저의 recvonly 제안과 실제 장시간 서버에서 얻은 소유 Location만 사용한다.
async function durationWhep(base,file) {
  const peer=new RTCPeerConnection({iceServers:[],bundlePolicy:'max-bundle'});
  const result={};
  let location;
  async function call(route,options={}){
    const response=await fetch(new URL(route,base),{...options,redirect:'error',signal:AbortSignal.timeout(4000)});
    const body=await response.text();
    if(body.length>65536)throw Error('oversized WHEP response');
    return {status:response.status,location:response.headers.get('location'),
      contentType:response.headers.get('content-type'),body};
  }
  try{
    const transceiver=peer.addTransceiver('video',{direction:'recvonly'});
    const codec=RTCRtpReceiver.getCapabilities('video').codecs.find(codec=>
      codec.mimeType.toLowerCase()==='video/h264' && /packetization-mode=1/.test(codec.sdpFmtpLine));
    if(!codec)throw Error('missing browser H264 receiver');
    transceiver.setCodecPreferences([codec]);
    result.offer=(await peer.createOffer()).sdp;
    const route='/whep?'+new URLSearchParams({file});
    const post=body=>call(route,{method:'POST',headers:{'Content-Type':'application/sdp'},body});
    result.created=await post(result.offer);
    if(!/^\/whep\/session\/[A-Za-z0-9_-]{1,160}$/.test(result.created.location))throw Error('missing owned WHEP location');
    location=result.created.location;
    result.before=await call(location+'/ice');
    result.malformed=await post('invalid-local-offer');
    result.after=await call(location+'/ice');
  }finally{
    peer.close();
    if(location){
      result.deleted=await call(location,{method:'DELETE'});
      result.repeated=await call(location,{method:'DELETE'});
    }
  }
  return result;
}

function buildBrowserVerificationExpression() {
  return `
    (async () => {
      const assetProgress = ${assetProgress.toString()};
      const metadataShape = ${metadataShape.toString()};
      const receiverBytes = ${receiverBytes.toString()};
      const receiverAnswer = ${receiverAnswer.toString()};
      const diagnostic = ${Boolean(process.env.MEDIA_SERVER_METADATA_DIAGNOSTIC)};
      const startedAt = Date.now();
      const timeoutMs = ${JSON.stringify(timeoutMs)};
      // 두 연결은 원래 기한 하나를 공유한다. 첫 연결의 자산·정상 관측은 두 번째 연결의 성공 근거가 아니다.
      const run = async limit => {
      let firstMetadataStream,lastShape,stage="session";
      const state = {
        sessionId: '',
        videoTrack: false,
        postedIce: 0,
        acceptedIce: 0,
        decodedFrames: 0,
        trackKinds: [],
        iceConnectionState: '',
        connectionState: '',
        dataChannelLabel: '',
        dataChannelState: 'disabled',
        dataChannelOpened: false,
        metadataMessageCount: 0,
        latestMetadataTimestampMs: 0,
        metadataStalled: false,
        fetchRetryCount: 0,
        tracksCount: 0,
        eventsCount: 0,
        scenariosCount: 0,
        metadataSchema: '',
        syncStatus: '',
        syncDeltaMs: null,
        syncToleranceMs: null,
        metadataSequence: 0,
        sentAtMs: 0,
        videoFramePtsMs: null,
        analysisPtsMs: null,
        frameWidth: 0,
        frameHeight: 0,
        coordinateSpace: '',
        syncDeltaSamples: 0,
        syncDeltaSum: 0,
        syncDeltaAbsSum: 0,
        maxSyncDeltaMs: null,
        maxAbsSyncDeltaMs: null,
        avgSyncDeltaMs: null,
        avgAbsSyncDeltaMs: null,
        syncStatusCounts: {},
        metadataSequenceFirst: 0,
        metadataSequenceLast: 0,
        sequenceGapDropCount: 0,
        messageBytesMax: 0,
        interMessageGapSamples: 0,
        interMessageGapMinMs: null,
        interMessageGapMaxMs: null,
        interMessageGapAvgMs: null,
        interMessageGapSumMs: 0,
        clientBufferedAmountMax: 0,
        parseErrors: [],
        metadataFieldTypes: {},
      };
      let pc = null;
      let iceTimer = null;
      let metadataChannel = null;
      const baseUrl = ${JSON.stringify(httpBase)};
      const endpoint = (path) => new URL(path, baseUrl).toString();
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const stillWaiting = () => Date.now() - startedAt < timeoutMs;
      const assertOk = (condition, message) => {
        if (!condition) throw new Error(message);
      };
      const fetchJson = async (path, init = {}, options = {}) => {
        const attempts = limit ? 1 : Math.max(1, Number(options.attempts || 8));
        let lastError = '';
        for (let attempt = 1; attempt <= attempts && stillWaiting(); attempt += 1) {
          try {
            const response = await fetch(endpoint(path), { cache: 'no-store', ...init });
            const text = await response.text();
            if (response.ok) {
              return JSON.parse(text || '{}');
            }
            lastError = path + ' HTTP ' + response.status + ': ' + text;
            if (![408, 409, 425, 429, 500, 502, 503, 504].includes(response.status)) {
              break;
            }
          } catch (error) {
            lastError = path + ' fetch failed: ' + (error && error.message ? error.message : String(error));
          }
          if (attempt < attempts) {
            state.fetchRetryCount += 1;
            await wait(Math.min(250 * attempt, 1500));
          }
        }
        throw new Error(lastError || (path + ' fetch failed'));
      };
      const pollIce = async () => {
        if (!state.sessionId || !pc) return;
        const payload = await fetchJson('/webrtc/session/' + encodeURIComponent(state.sessionId) + '/ice').catch(() => null);
        const candidates = Array.isArray(payload?.candidates) ? payload.candidates : [];
        for (const candidate of candidates) {
          try {
            await pc.addIceCandidate(candidate);
            state.acceptedIce++;
          } catch (_) {
          }
        }
      };

      try {
        const config = await fetchJson('/webrtc/config', { cache: 'no-store' }).catch(() => ({ peerConnectionConfig: { iceServers: [] } }));
        pc = new RTCPeerConnection(config.peerConnectionConfig || { iceServers: [] });
        pc.onconnectionstatechange = () => { state.connectionState = pc.connectionState || ''; };
        pc.oniceconnectionstatechange = () => { state.iceConnectionState = pc.iceConnectionState || ''; };
        pc.ontrack = (event) => {
          state.videoTrack = state.videoTrack || event.track.kind === 'video';
          if (!state.trackKinds.includes(event.track.kind)) state.trackKinds.push(event.track.kind);
        };
        pc.ondatachannel = (event) => {
          metadataChannel = event.channel;
          state.dataChannelLabel = metadataChannel.label || '';
          state.dataChannelState = metadataChannel.readyState || 'connecting';
          metadataChannel.onopen = () => {
            state.dataChannelOpened = true;
            state.dataChannelState = 'open';
          };
          metadataChannel.onclose = () => { state.dataChannelState = 'closed'; };
          metadataChannel.onerror = () => { state.dataChannelState = 'error'; };
          metadataChannel.onmessage = (messageEvent) => {
            state.dataChannelOpened = true;
            state.dataChannelState = 'receiving';
            state.metadataMessageCount += 1;
            const receivedAtMs = Date.now();
            if (state.latestMetadataTimestampMs > 0) {
              const gapMs = receivedAtMs - state.latestMetadataTimestampMs;
              state.interMessageGapSamples += 1;
              state.interMessageGapSumMs += gapMs;
              state.interMessageGapMinMs = state.interMessageGapMinMs === null ? gapMs : Math.min(state.interMessageGapMinMs, gapMs);
              state.interMessageGapMaxMs = state.interMessageGapMaxMs === null ? gapMs : Math.max(state.interMessageGapMaxMs, gapMs);
              state.interMessageGapAvgMs = Number((state.interMessageGapSumMs / state.interMessageGapSamples).toFixed(2));
            }
            state.latestMetadataTimestampMs = receivedAtMs;
            state.clientBufferedAmountMax = Math.max(state.clientBufferedAmountMax, Number(metadataChannel.bufferedAmount || 0));
            try {
              const rawMessage = String(messageEvent.data || '');
              state.messageBytesMax = Math.max(state.messageBytesMax, new TextEncoder().encode(rawMessage).length);
              if (diagnostic) {
                const size=new TextEncoder().encode(rawMessage).length;
                state.receivedSizes??={};
                state.receivedSizes[size]=(state.receivedSizes[size]||0)+1;
              }
              const payload = JSON.parse(rawMessage);
              const observedShape=lastShape=metadataShape(payload);
              if(!limit && payload.syncStatus!=='missing')state.receiverLimit=receiverBytes(payload);
              state.lastReceived={session:state.sessionId,bytes:new TextEncoder().encode(rawMessage).length,sequence:payload.metadataSequence,
                schema:payload.schema,toleranceMs:payload.syncToleranceMs,atMs:performance.now()};
              if(diagnostic){
                state.received??=[];
                state.received.push({...state.lastReceived});
              }
              // 최초 전송과 같은 스트림에 속한 수신 표본만 마지막 진척으로 기록한다.
              if (!state.metadataShape) {
                state.metadataShape=observedShape;
                firstMetadataStream=JSON.stringify([payload.streamId,payload.channelId,payload.profileKey]);
                state.metadataFrameFirst=payload.frameId;
                state.metadataStreamStable=true;
              }
              state.metadataFrameLast=payload.frameId;
              state.metadataPtsLast=payload.pts;
              if (observedShape.invalid || JSON.stringify([payload.streamId,payload.channelId,payload.profileKey])!==firstMetadataStream ||
                  payload.schema!=='media-server.webrtc.va-metadata.v1') state.metadataStreamStable=false;
              if (observedShape.forbidden || observedShape.keys.join(',')!==state.metadataShape.keys.join(',')) {
                state.parseErrors.push('private or changing metadata fields');
              }
              state.metadataFieldTypes = {
                schema: typeof payload.schema,
                tracks: Array.isArray(payload.tracks) ? 'array' : typeof payload.tracks,
                events: Array.isArray(payload.events) ? 'array' : typeof payload.events,
                syncStatus: typeof payload.syncStatus,
                metadataSequence: typeof payload.metadataSequence,
                sentAtMs: typeof payload.sentAtMs,
                videoFramePtsMs: typeof payload.videoFramePtsMs,
                analysisPtsMs: typeof payload.analysisPtsMs,
                syncDeltaMs: typeof payload.syncDeltaMs,
                syncToleranceMs: typeof payload.syncToleranceMs,
                coordinateSpace: typeof payload.coordinateSpace,
              };
              state.metadataSchema = payload.schema || '';
              state.tracksCount = Array.isArray(payload.tracks) ? payload.tracks.length : -1;
              state.eventsCount = Array.isArray(payload.events) ? payload.events.length : -1;
              state.scenariosCount = Array.isArray(payload.scenarios) ? payload.scenarios.length : 0;
              state.syncStatus = payload.syncStatus || '';
              state.syncDeltaMs = Number.isFinite(Number(payload.syncDeltaMs)) ? Number(payload.syncDeltaMs) : null;
              state.syncToleranceMs = Number.isFinite(Number(payload.syncToleranceMs)) ? Number(payload.syncToleranceMs) : null;
              state.metadataSequence = Number.isFinite(Number(payload.metadataSequence)) ? Number(payload.metadataSequence) : 0;
              if (state.metadataSequence > 0) {
                if (state.metadataSequenceFirst <= 0) {
                  state.metadataSequenceFirst = state.metadataSequence;
                }
                if (state.metadataSequenceLast > 0 && state.metadataSequence > state.metadataSequenceLast + 1) {
                  state.sequenceGapDropCount += state.metadataSequence - state.metadataSequenceLast - 1;
                }
                state.metadataSequenceLast = Math.max(state.metadataSequenceLast, state.metadataSequence);
              }
              state.sentAtMs = Number.isFinite(Number(payload.sentAtMs)) ? Number(payload.sentAtMs) : 0;
              state.videoFramePtsMs = Number.isFinite(Number(payload.videoFramePtsMs)) ? Number(payload.videoFramePtsMs) : null;
              state.analysisPtsMs = Number.isFinite(Number(payload.analysisPtsMs)) ? Number(payload.analysisPtsMs) : null;
              state.frameWidth = Number.isFinite(Number(payload.frameWidth)) ? Number(payload.frameWidth) : 0;
              state.frameHeight = Number.isFinite(Number(payload.frameHeight)) ? Number(payload.frameHeight) : 0;
              state.coordinateSpace = payload.coordinateSpace || '';
              const status = state.syncStatus || 'unknown';
              state.syncStatusCounts[status] = (state.syncStatusCounts[status] || 0) + 1;
              if (state.syncDeltaMs !== null) {
                const deltaMs = Number(state.syncDeltaMs);
                const absDeltaMs = Math.abs(deltaMs);
                state.syncDeltaSamples += 1;
                state.syncDeltaSum += deltaMs;
                state.syncDeltaAbsSum += absDeltaMs;
                state.maxSyncDeltaMs = state.maxSyncDeltaMs === null ? deltaMs : Math.max(state.maxSyncDeltaMs, deltaMs);
                state.maxAbsSyncDeltaMs = state.maxAbsSyncDeltaMs === null ? absDeltaMs : Math.max(state.maxAbsSyncDeltaMs, absDeltaMs);
                state.avgSyncDeltaMs = Number((state.syncDeltaSum / state.syncDeltaSamples).toFixed(2));
                state.avgAbsSyncDeltaMs = Number((state.syncDeltaAbsSum / state.syncDeltaSamples).toFixed(2));
              }
              if (!Array.isArray(payload.tracks) || !Array.isArray(payload.events)) {
                state.parseErrors.push('tracks/events arrays missing');
              }
              const allowedSyncStatuses = ['exact', 'near', 'fallback-latest', 'missing', 'stale'];
              if (!allowedSyncStatuses.includes(state.syncStatus)) {
                state.parseErrors.push('syncStatus missing or invalid');
              }
              if (state.videoFramePtsMs === null || state.analysisPtsMs === null || state.syncDeltaMs === null || state.syncToleranceMs === null) {
                state.parseErrors.push('sync timing fields missing or invalid');
              }
              if (state.metadataSequence <= 0 || state.sentAtMs <= 0) {
                state.parseErrors.push('metadataSequence/sentAtMs missing or invalid');
              }
              if (state.coordinateSpace !== 'normalized-frame') {
                state.parseErrors.push('coordinateSpace missing or invalid');
              }
            } catch (error) {
              state.parseErrors.push(error && error.message ? error.message : String(error));
            }
          };
        };
        pc.onicecandidate = async (event) => {
          if (!state.sessionId || !event.candidate) return;
          const received = await fetch(endpoint('/webrtc/session/' + encodeURIComponent(state.sessionId) + '/ice'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sdpMLineIndex: event.candidate.sdpMLineIndex,
              candidate: event.candidate.candidate,
            }),
          }).catch(() => null);
          if (received?.status === 200 && (await received.json().catch(() => null))?.ok === true) state.postedIce++;
        };

        const params = new URLSearchParams();
        params.set('file', ${JSON.stringify(fileToken)});
        params.set('va', '1');
        params.set('vaMetadata', '1');
        params.set('vaMetadataIntervalMs', ${JSON.stringify(String(intervalMs))});
        params.set('vaMetadataMaxMessageBytes', '65536');
        if(limit){
          params.set('vaMetadataIntervalMs','0');
          params.set('overlaySyncToleranceMs','0');
        }
        if (${JSON.stringify(maxBufferedBytes)} > 0) {
          params.set('vaMetadataMaxBufferedBytes', ${JSON.stringify(String(maxBufferedBytes))});
        }
        const ownedProbe = ${JSON.stringify(process.env.MEDIA_SERVER_API_OBSERVATIONS === "1")};
        if(ownedProbe && !limit){
          const missing=await fetch(endpoint('/webrtc/session/'+crypto.randomUUID()+'/answer'),{
            method:'POST',headers:{'Content-Type':'application/sdp'},body:''});
          state.missingAnswer={status:missing.status,error:await missing.text()};
        }
        const session = await fetchJson('/webrtc/session?' + params.toString(), { method: 'POST' }, { attempts: 6 });
        state.sessionId = session.sessionId || '';
        stage="signaling";
        assertOk(state.sessionId && session.offer, 'CreateOffer WebRTC session response missing sessionId/offer');
        assertOk(/H264/i.test(String(session.offer || '')), 'MEDIA-015 WebRTC offer missing H264 codec capability');
        await pc.setRemoteDescription({ type: 'offer', sdp: session.offer });
        state.offerVideo = session.offer.split('m=video ').length - 1;
        state.offerH264 = /H264/i.test(session.offer);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if(ownedProbe && !limit){
          const empty=await fetch(endpoint('/webrtc/session/'+encodeURIComponent(state.sessionId)+'/answer'),{
            method:'POST',headers:{'Content-Type':'application/sdp'},body:''});
          state.emptyAnswer={status:empty.status,error:(await empty.json()).error};
          const videoPts=sdp=>{
            const video=sdp.split(/^m=/m).find(block=>block.startsWith('video '));
            const lines=video.trim().split(/\\r?\\n/);
            const offered=lines[0].split(/\\s+/).slice(3);
            return lines.flatMap(line=>{
              const map=/^a=rtpmap:(\\d+) H264\\/90000$/i.exec(line);
              return map && offered.includes(map[1])?[Number(map[1])]:[];
            });
          };
          state.offerH264Pts=videoPts(session.offer);
          state.answerH264Pts=videoPts(answer.sdp);
        }
        const signaled=limit?receiverAnswer(answer.sdp,limit):answer.sdp;
        if(limit){
          const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(signaled));
          state.signaledMs=performance.now();
          state.answerSha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
        }
        const answerReadback = await fetchJson('/webrtc/session/' + encodeURIComponent(state.sessionId) + '/answer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/sdp' },
          body: signaled,
        });
        assertOk(answerReadback?.ok === true, 'set-remote-answer response was not accepted');
        state.answerAccepted = answerReadback.ok;
        state.answerVideo = answer.sdp.split('m=video ').length - 1;
        if (ownedProbe && !limit) {
          const invalid = await fetch(endpoint('/webrtc/session/' + encodeURIComponent(state.sessionId) + '/ice'), {
            method:'POST', headers:{'Content-Type':'application/json'}, body:'{}',
          });
          state.invalidIce = {status:invalid.status, error:(await invalid.json()).error};
        }
        stage="metadata";
        iceTimer = setInterval(() => { pollIce().catch(() => {}); }, 500);

        while (stillWaiting()) {
          state.iceConnectionState = pc.iceConnectionState || state.iceConnectionState;
          state.connectionState = pc.connectionState || state.connectionState;
          const iceConnected = ['connected', 'completed'].includes(state.iceConnectionState) || state.connectionState === 'connected';
          const channelOpen = state.dataChannelOpened || (metadataChannel && ['open', 'receiving'].includes(metadataChannel.readyState || state.dataChannelState));
          if (state.videoTrack && iceConnected && channelOpen && state.metadataMessageCount > 0) {
            const stats = await pc.getStats();
            for (const report of stats.values()) {
              if (report.type === 'inbound-rtp' && report.kind === 'video') {
                state.decodedFrames = Math.max(state.decodedFrames, report.framesDecoded || 0);
                state.videoCodec = stats.get(report.codecId)?.mimeType;
                state.videoPayloadType = stats.get(report.codecId)?.payloadType;
              }
            }
            if (!ownedProbe || (state.decodedFrames > 0 && state.acceptedIce > 0 && state.postedIce > 0)) break;
          }
          await wait(250);
        }
        const holdStartedAt = Date.now();
        const holdMs = limit ? 0 : ${JSON.stringify(holdMs)};
        const stallAfterMs = ${JSON.stringify(stallAfterMs)};
        while (holdMs > 0 && Date.now() - holdStartedAt < holdMs && stillWaiting()) {
          state.iceConnectionState = pc.iceConnectionState || state.iceConnectionState;
          state.connectionState = pc.connectionState || state.connectionState;
          state.dataChannelState = metadataChannel ? (metadataChannel.readyState || state.dataChannelState) : state.dataChannelState;
          if (state.latestMetadataTimestampMs > 0 && Date.now() - state.latestMetadataTimestampMs > stallAfterMs) {
            state.metadataStalled = true;
            break;
          }
          await wait(1000);
        }
        state.iceConnectionState = pc.iceConnectionState || state.iceConnectionState;
        state.connectionState = pc.connectionState || state.connectionState;
        state.dataChannelState = metadataChannel ? (metadataChannel.readyState || state.dataChannelState) : state.dataChannelState;
        if (ownedProbe && metadataChannel && state.metadataMessageCount > 0) {
          // 동일 DataChannel의 진척 표본 사이에서 후보의 실제 엔트리를 읽는다. 기존 기한을 공유한다.
          const entry = ${JSON.stringify(process.env.MEDIA_SERVER_API_OBSERVATIONS === "1" ? (() => {
            const base="frontend/dist/ops/", [item]=Object.values(JSON.parse(fs.readFileSync(base+".vite/manifest.json")));
            return {url:"/ops/assets/vms/"+path.basename(item.file),
              sha256:crypto.createHash("sha256").update(fs.readFileSync(base+item.file)).digest("hex")};
          })() : null)};
          const frame=()=>({frameId:state.metadataFrameLast,pts:state.metadataPtsLast,sequence:state.metadataSequence,shape:lastShape});
          const point = async () => {
            const runtime = await fetchJson('/lab/runtime/status', {}, {attempts:1});
            const channel = runtime.webrtcHttp.metadataDataChannel.sessions.find(item => item.sessionId === state.sessionId);
            assertOk(channel && channel.label === 'va-metadata', 'wrong metadata channel');
            const stats = await pc.getStats();
            const video = [...stats.values()].find(r=>r.type==='inbound-rtp' && r.kind==='video');
            return {session:channel.sessionId,atMs:performance.now(),maxBytes:channel.maxMessageBytes,
              peak:channel.maxMessageBytesObserved,intervalMs:channel.intervalMs,open:channel.open,sent:channel.sentCount,failed:channel.sendFailureCount,
              skipped:channel.skippedCount,dropped:channel.droppedCount,interval:channel.intervalSkippedCount,
              oversized:channel.oversizedDropCount,buffered:channel.bufferedDropCount,
              frames:video?.framesDecoded,connection:pc.connectionState};
          };
          stage=limit?"receiver-sampling":"reference-sampling";
          const receivedMessage=state.lastReceived;
          const before = await point();
          if(limit){
            // 닫기 전에 같은 열린 채널의 실제 오류와 그 뒤의 영상 진척을 차례로 읽는다.
            const writes=p=>p.dropped-p.interval-p.oversized-p.buffered;
            let failure,progress,after;
            if(diagnostic)state.receiverBefore=before;
            while(stillWaiting()){
              await wait(250);
              if(!stillWaiting())break;
              const sample=await point();
              if(!sample.open || sample.connection!=='connected')break;
              if(diagnostic)state.lastOpen=sample;
              if(!failure && writes(sample)>writes(before))failure=sample;
              else if(failure && sample.frames>failure.frames){progress=sample;break;}
            }
            stage="receiver-close";
            metadataChannel.close();
            while(stillWaiting()){
              after=await point();
              if(!after.open)break;
              await wait(250);
            }
            state.probe={limit,receivedMessage,before,failure,progress,after};
            return state;
          }
          const first=frame();
          const response=await fetch(endpoint(entry.url),{cache:"no-store",redirect:"error",
            signal:AbortSignal.timeout(Math.max(1,timeoutMs-(Date.now()-startedAt)))});
          const hash=await crypto.subtle.digest("SHA-256",await response.arrayBuffer());
          const sha256=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
          assertOk(response.status===200 && sha256===entry.sha256,"different DataChannel asset");
          const received=frame();
          // 동일 분석 프레임이 재전송되면 순번만 바뀐다. 원래 기한 내 실제 프레임 진척을 기다린다.
          while(stillWaiting() && !assetProgress(received,frame()))await wait(${JSON.stringify(intervalMs)});
          const assetWindow={first,url:entry.url,sha256,received,last:frame()};
          assertOk(stillWaiting() && assetProgress(received,assetWindow.last),"missing asset frame progression");
          // 닫힌 뒤에는 제품이 호출 전에 걸러낼 수 있다. 종료는 후속 영상으로 확인하고 쓰기 실패는 별도 연결로 판정한다.
          const active=await point();
          metadataChannel.close();
          let after;
          while(stillWaiting()){
            after=await point();
            if(!after.open && after.frames>active.frames)break;
            await wait(250);
          }
          assertOk(after && !after.open && after.frames>active.frames,'missing reference close or video progress');
          state.isolation={before,after,assetWindow};
        }
        return state;
      } catch(error) {
        if(!diagnostic)throw error;
        state.failureStage=stage;
        state.diagnosticFailure=String(error?.message||error);
        return state;
      } finally {
        state.releaseMs=performance.now();
        if (iceTimer) clearInterval(iceTimer);
        if (metadataChannel) {
          try { metadataChannel.close(); } catch (_) {}
        }
        if (pc) {
          try {
            for (const sender of pc.getSenders ? pc.getSenders() : []) {
              if (sender.track) sender.track.stop();
            }
            for (const receiver of pc.getReceivers ? pc.getReceivers() : []) {
              if (receiver.track) receiver.track.stop();
            }
            pc.close();
          } catch (_) {}
        }
        if (state.sessionId) {
          const owner = '/webrtc/session/' + encodeURIComponent(state.sessionId);
          const deleted = await fetch(endpoint(owner), { method: 'DELETE' }).catch(() => null);
          state.deleteStatus = deleted?.status;
          const retired = await fetch(endpoint(owner + '/ice'), {cache:'no-store'}).catch(() => null);
          state.retiredStatus = retired?.status;
        }
      }
      };
      const primary=await run(0);
      // CDP 예외는 이미 관측한 세션 상태를 버리므로 진단은 회수 결과까지 호스트로 전달한 뒤 실패시킨다.
      const reject=(reason,stage,peer)=>{
        if(!diagnostic)throw Error(reason);
        return {primary,peer,diagnosticFailure:reason,failureStage:(peer?"receiver/":"reference/")+stage};
      };
      if(primary.diagnosticFailure)return reject(primary.diagnosticFailure,primary.failureStage);
      if(${JSON.stringify(process.env.MEDIA_SERVER_API_OBSERVATIONS==="1" &&
        (process.env.MEDIA_SERVER_DURATION_TRANSPORT!=="1" || process.env.MEDIA_SERVER_DURATION_MINUTES==="30"))}){
        if(!primary.receiverLimit || primary.deleteStatus!==200 || primary.retiredStatus!==404)
          return reject('missing reference frame or retirement',primary.deleteStatus!==200?'delete':primary.retiredStatus!==404?'retired':'reference-limit');
        const peer=await run(primary.receiverLimit);
        if(peer.diagnosticFailure)return reject(peer.diagnosticFailure,peer.failureStage,peer);
        if(diagnostic)primary.receiverObservation={session:peer.sessionId,limit:primary.receiverLimit,
          received:peer.received,sizes:peer.receivedSizes,maximum:peer.messageBytesMax,lastOpen:peer.lastOpen};
        if(peer.deleteStatus!==200 || peer.retiredStatus!==404 || peer.sessionId===primary.sessionId ||
            peer.parseErrors.length || !peer.metadataStreamStable || peer.dataChannelLabel!=='va-metadata')
          return reject('invalid receiver channel or retirement',
            !peer.metadataMessageCount?'no-message':peer.deleteStatus!==200?'delete':peer.retiredStatus!==404?'retired':'channel',peer);
        const referenceReleaseMs=primary.releaseMs;
        primary.releaseMs=peer.releaseMs;
        primary.isolation.probe={...peer.probe,session:peer.sessionId,answerSha256:peer.answerSha256,
          referenceReleaseMs,signaledMs:peer.signaledMs,videoCodec:peer.videoCodec,videoTrack:peer.videoTrack,
          accepted:peer.answerAccepted,postedIce:peer.postedIce,acceptedIce:peer.acceptedIce,
          deleteStatus:peer.deleteStatus,retiredStatus:peer.retiredStatus,releaseMs:peer.releaseMs};
      }
      return primary;
    })()
  `;
}

function validateResult(result) {
  if (!result || typeof result !== "object") {
    throw new Error("browser verification returned no result");
  }
  if (!result.videoTrack || !Array.isArray(result.trackKinds) || !result.trackKinds.includes("video")) {
    throw new Error(`bridge->Start video ontrack was not observed: ${JSON.stringify(result)}`);
  }
  const iceConnected =
    ["connected", "completed"].includes(result.iceConnectionState) || result.connectionState === "connected";
  if (!iceConnected) {
    throw new Error(`add-ice-candidate ICE did not connect: ${JSON.stringify(result)}`);
  }
  if (!result.dataChannelOpened && Number(result.metadataMessageCount || 0) <= 0) {
    throw new Error(`DataChannel did not open: ${JSON.stringify(result)}`);
  }
  if ((result.dataChannelLabel || "") !== "va-metadata") {
    throw new Error(`unexpected DataChannel label: ${result.dataChannelLabel}`);
  }
  if (Number(result.metadataMessageCount || 0) <= 0) {
    throw new Error(`metadata message was not received: ${JSON.stringify(result)}`);
  }
  if (result.metadataSchema !== "media-server.webrtc.va-metadata.v1") {
    throw new Error(`PublishAnalysisMetadata unexpected WebRTC metadata schema: ${result.metadataSchema}`);
  }
  const metadataProjectionSha256 = crypto.createHash("sha256").update(JSON.stringify(result.metadataFieldTypes || {})).digest("hex");
  if (metadataProjectionSha256 !== "e11c527612491bf82f60f64015b9e4aadac7b96d81af51e475f8559bc008a76d") {
    throw new Error(`WebRTC metadata field/type frozen baseline SHA-256 mismatch: ${metadataProjectionSha256}`);
  }
  if (Number(result.tracksCount) < 0 || Number(result.eventsCount) < 0) {
    throw new Error(`tracks/events arrays are missing: ${JSON.stringify(result)}`);
  }
  const allowedSyncStatuses = ["exact", "near", "fallback-latest", "missing", "stale"];
  if (!allowedSyncStatuses.includes(result.syncStatus || "")) {
    throw new Error(`syncStatus is missing or invalid: ${JSON.stringify(result)}`);
  }
  if (
    !Number.isFinite(Number(result.videoFramePtsMs)) ||
    !Number.isFinite(Number(result.analysisPtsMs)) ||
    !Number.isFinite(Number(result.syncDeltaMs)) ||
    !Number.isFinite(Number(result.syncToleranceMs)) ||
    Number(result.metadataSequence || 0) <= 0 ||
    Number(result.sentAtMs || 0) <= 0 ||
    result.coordinateSpace !== "normalized-frame"
  ) {
    throw new Error(`sync diagnostic fields are missing or invalid: ${JSON.stringify(result)}`);
  }
  if (Array.isArray(result.parseErrors) && result.parseErrors.length > 0) {
    throw new Error(`metadata parse errors: ${result.parseErrors.join(", ")}`);
  }
  if (result.metadataStalled) {
    throw new Error(`metadata DataChannel stalled: ${JSON.stringify(result)}`);
  }
}

function extractFunctionBody(source, signature) {
  const start = source.indexOf(signature);
  assertSourceContract(start >= 0, `function signature missing: ${signature}`);
  const open = source.indexOf("{", start);
  assertSourceContract(open >= 0, `function body missing: ${signature}`);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") depth -= 1;
    if (depth === 0) return source.slice(start, index + 1);
  }
  throw new Error(`unterminated function body: ${signature}`);
}

function assertSourceContract(condition, message) {
  if (!condition) throw new Error(message);
}

async function launchBrowser(port) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "media-server-chrome-"));
  const targetUrl = `${httpBase}/health?verify-webrtc-va-metadata=${Date.now()}`;
  const pending = new Map();
  let messageId = 0;
  let ws = null;
  const logStream = fs.createWriteStream(logFile, { flags: "a" });
  const chrome = spawn(
    chromePath,
    [
      ...isolatedChromeArgs(),
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${port}`,
      "--headless=new",
      "--autoplay-policy=no-user-gesture-required",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--no-first-run",
      "--no-default-browser-check",
      targetUrl,
    ],
    { env: browserEnvironment(), stdio: ["ignore", "pipe", "pipe"] },
  );
  if(diagnosticPlan) summary.browserOwner={plan:diagnosticPlan,pid:chrome.pid,userDataDir};
  chrome.once("error", error => process.stderr.write(`Chrome start error: ${error.message}\n`));
  chrome.stdout.on("data", (chunk) => logStream.write(chunk));
  chrome.stderr.on("data", (chunk) => logStream.write(chunk));

  const cdp = (method, params = {}) => {
    const id = ++messageId;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
    });
  };

  const close = bindChromeCleanup(async () => {
    for (const [id, entry] of pending.entries()) {
      entry.reject(new Error(`CDP closed before response for message ${id}`));
    }
    pending.clear();
    if (ws) {
      try {
        ws.close();
      } catch (_) {}
    }
    await stopOwnedChrome(chrome);
    if(diagnosticPlan) Object.assign(summary.browserOwner,{exitCode:chrome.exitCode,signal:chrome.signalCode});
    logStream.end();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  });

  try {
    const pageTarget = await waitForTarget(port, targetUrl, timeoutMs);
    ws = await connectWebSocket(pageTarget.webSocketDebuggerUrl, pending);
    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await waitForDocumentReady((expr, ms) => evaluateWithCdp(cdp, expr, ms), timeoutMs);
    await delay(1000);
    return {
      evaluate: (expr, ms) => evaluateWithCdp(cdp, expr, ms),
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

async function fetchJson(pathname, init = undefined) {
  const response = await fetch(new URL(pathname, httpBase), init);
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${pathname} HTTP ${response.status}: ${text}`);
  }
  return JSON.parse(text);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) {
      continue;
    }
    const rawKey = token.slice(2);
    const key = rawKey.replace(/-([a-z])/g, (_match, chr) => chr.toUpperCase());
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      out[key] = "1";
      continue;
    }
    out[key] = next;
    i += 1;
  }
  return out;
}

function findChrome() {
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) || "";
}

async function waitForTarget(port, urlPrefix, waitTimeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < waitTimeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) {
        const targets = await response.json();
        const page = targets.find((item) => item.type === "page" && String(item.url || "").startsWith(urlPrefix));
        if (page && page.webSocketDebuggerUrl) {
          return page;
        }
      }
    } catch (_) {}
    await delay(250);
  }
  throw new Error(`timed out waiting for Chrome target: ${urlPrefix}`);
}

async function connectWebSocket(url, pending) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", () => resolve(), { once: true });
    socket.addEventListener("error", (event) => reject(event.error || new Error("WebSocket open failed")), { once: true });
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (typeof message.id !== "number") {
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) {
      return;
    }
    pending.delete(message.id);
    if (message.error) {
      entry.reject(new Error(message.error.message || JSON.stringify(message.error)));
    } else {
      entry.resolve(message.result);
    }
  });
  socket.addEventListener("close", () => {
    for (const [id, entry] of pending.entries()) {
      pending.delete(id);
      entry.reject(new Error("CDP socket closed"));
    }
  });
  return socket;
}

async function waitForDocumentReady(evaluate, waitTimeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < waitTimeoutMs) {
    try {
      const state = await evaluate("document.readyState", 5000);
      if (state === "complete") {
        return;
      }
    } catch (_) {}
    await delay(250);
  }
  throw new Error("timed out waiting for document.readyState=complete");
}

async function evaluateWithCdp(cdp, expression, evalTimeoutMs) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out evaluating expression after ${evalTimeoutMs}ms`)), evalTimeoutMs);
  });
  const result = await Promise.race([
    cdp("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    }),
    timeout,
  ]).finally(() => {
    if (timer !== null) {
      clearTimeout(timer);
    }
  });
  if (!result || !result.result) {
    return undefined;
  }
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "Runtime.evaluate exception");
  }
  return result.result.value;
}


function logPass(message) {
  console.log(`[pass] ${message}`);
}

function writeSummary(target, payload) {
  if (!target) {
    return;
  }
  fs.writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`[summary-json] ${target}`);
}
