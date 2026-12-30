import {registerDirectory, ownsDirectory} from "./official_run_binding.mjs";
import {sdkChildEnvironment} from "./official_sdk_child.mjs";
import {stopServer} from "./verify_v410_recording_ui_contract.mjs";
import { isolatedChromeArgs } from "./official_test_browser.mjs";
import { assertLocalIceEnvironment } from "./verify_local_ice_guard.mjs";
// 파일 용도: v3.9.0 acceptance가 throwaway UI server/auth/browser/storage-state/cleanup을 자체 소유하게 한다.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import crypto, { createHash, randomBytes } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

import {
  resolveNativeBrowserExecutable,
  resolvePlaywrightModule,
} from "./v390_ui_native_adapter.mjs";

const descriptorSchema = "media-server.v390-ui-runtime-descriptor.v1";
const environmentSchema = "media-server.v390-acceptance-ui-environment.v1";
const cleanupSchema = "media-server.v390-cleanup-measurement.v1";
const roleStateSchema = "media-server.v390-ui-role-state-map.v1";
const roles = ["admin", "operator", "viewer", "integrator"];
const usernames = {
  admin: "admin",
  operator: "ui_operator",
  viewer: "ui_viewer",
  integrator: "ui_integrator",
};
const legacyAdminPasswordEnv = "MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD";
const exactRoleSecretsEnv = "MEDIA_SERVER_V390_UI_ROLE_SECRETS";

export async function startSelfContainedUiEnvironment({
  rootDir,
  runId,
  fixtureMode = false,
  playwrightModulePath = "",
  chromePath = "",
  buildPath = "build-gst-onnx/media_server",
  timeoutMs = 30000,
  maxPortAttempts = 8,
  contractFixtureSecretValues = [],
  performLocalSetup,
  explicitSession = false,
  localIcePort,
  observeShutdown = false,
  observeEventDrain = false,
  preserveShutdown,
  localSceneIndex = false,
  localEvidence = false,
  localRecordReview = false,
  localEventPost = false,
  prepareRecordingInput,
  durationRecording = false,
} = {}) {
  discardInheritedAcceptanceSecrets(process.env);
  assert(rootDir && path.isAbsolute(rootDir), "self-contained UI rootDir must be absolute");
  assert(runId, "self-contained UI runId is required");
  assert(Number.isInteger(maxPortAttempts) && maxPortAttempts >= 1 && maxPortAttempts <= 32,
    "self-contained UI maxPortAttempts must be 1..32");
  assert(Array.isArray(contractFixtureSecretValues) &&
    contractFixtureSecretValues.every(value => typeof value === "string" && value.length > 0),
  "contract fixture secret values must be non-empty strings");
  assert(fixtureMode || contractFixtureSecretValues.length === 0,
    "contract fixture secret values require fixture mode");

  assert(performLocalSetup === undefined || (!fixtureMode && typeof performLocalSetup === "function"),
    "local UI setup requires a real owned runtime and a callback");
  assert(prepareRecordingInput === undefined || (!fixtureMode && typeof prepareRecordingInput === "function"),
    "recording input requires the owned product runtime");
  const state = createState({ rootDir, runId, fixtureMode, buildPath, timeoutMs, maxPortAttempts });
  // 명시적인 세션 인증이 필요한 격리 실사용 경로에만 적용하고 기본 기동 선택은 유지한다.
  assert(typeof explicitSession === "boolean" && (!explicitSession ||
    (!fixtureMode && performLocalSetup && prepareRecordingInput && observeShutdown && durationRecording &&
      Number.isInteger(localIcePort) && localIcePort > 0 && maxPortAttempts === 1)),
  "explicit session requires an isolated user path");
  state.explicitSession = explicitSession;
  // 미디어를 열지 않는 집중 실행도 동일한 자식 로그와 종료 기한을 판독한다.
  assert(typeof observeShutdown === "boolean" && !(fixtureMode && observeShutdown),
    "shutdown observation requires the owned product runtime");
  // 검색 전용 실행만 저장소의 기존 모델로 임시 녹화를 색인한다. 상속 환경과 외부 모델은 사용하지 않는다.
  assert(typeof localSceneIndex === "boolean" && (!localSceneIndex || (!fixtureMode && prepareRecordingInput)),
    "scene index requires owned recordings");
  if (localSceneIndex) state.sceneIndex = {
    MEDIA_SERVER_VISUAL_SEARCH_ENABLED: "1",
    MEDIA_SERVER_VISUAL_SEARCH_MODEL_DIRECTORY: fs.realpathSync(path.join(rootDir, "models/v430-siglip2")),
    MEDIA_SERVER_VISUAL_SEARCH_SCAN_SECONDS: "1",
    MEDIA_SERVER_VISUAL_SEARCH_SAMPLE_SECONDS: "1",
  };
  // 패키지는 이 실행의 녹화 루트에만 기록한다. 외부 검토 제공자는 활성화하지 않는다.
  assert(typeof localEvidence === "boolean" && (!localEvidence || (!fixtureMode && prepareRecordingInput)),
    "evidence requires owned recordings");
  assert(typeof localRecordReview === "boolean" && (!localRecordReview || localEvidence), "record review requires owned evidence input");
  state.localRecordReview = localRecordReview;
  state.localEvidence = localEvidence;
  assert(typeof localEventPost === "boolean" && (!localEventPost || (!fixtureMode && typeof prepareRecordingInput === "function")),
    "event POST observation requires owned runtime input");
  state.localEventPost = localEventPost;
  state.observeShutdown = observeShutdown || localIcePort !== undefined;
  assert(preserveShutdown === undefined || (state.observeShutdown && typeof preserveShutdown === "function"));
  state.preserveShutdown = preserveShutdown;
  assert(typeof observeEventDrain==='boolean' && (!observeEventDrain || (observeShutdown && preserveShutdown)));
  state.observeEventDrain=observeEventDrain;
  if (localIcePort !== undefined) {
    assert(!fixtureMode, "local ICE requires the owned product runtime");
    assert(Number.isInteger(localIcePort) && localIcePort > 0 && localIcePort <= 65535, "owned ICE port required");
    state.localIce = {
      MEDIA_SERVER_WEBRTC_STUN_SERVER: "stun://127.0.0.1:" + localIcePort,
      MEDIA_SERVER_WEBRTC_TURN_SERVER: "",
      MEDIA_SERVER_TEST_LOOPBACK_ICE_PORT: String(localIcePort),
    };
    assertLocalIceEnvironment(state.localIce, localIcePort);
  }
  state.secretValues = [...new Set(contractFixtureSecretValues)];
  let preparation = "dependencies";
  try {
    prepareTemporaryState(state);
    if (fixtureMode) return await startFixtureEnvironment(state);

    const startRuntime = async () => {
      prepareRegistrySeed(state);
      // 실행별 소유 루트 안에서만 생성한다. 미디어 자식과 서버가 끝나면 cleanupAcquired가 함께 회수한다.
      if (durationRecording) {
        assert(prepareRecordingInput && ownsDirectory(state.acquisition) && state.observeShutdown);
        const cache = fs.mkdtempSync(path.join(state.acquisition.real, "gst-cache-"));
        state.durationMedia = {MEDIA_SERVER_GST_CACHE_DIR:cache, MEDIA_SERVER_RECORDING_ENABLED:"1"};
      }
      if (prepareRecordingInput) await prepareRecordingInput(fs.realpathSync(state.temporaryRoot),
        readJson(state.sourcesPath).sources, state.durationMedia);
      if (localEventPost) {
        const {rules, vaRules} = readJson(state.analysisPath);
        assert([...rules, ...vaRules].every(rule =>
          rule.eventActions?.post?.enabled === undefined || rule.eventActions.post.enabled === false),
        "event POST fixture must start with no configured senders");
      }
      preparation = "screen-server";
      state.server = await startOwnedServerWithBoundedRetry(state);
      preparation = "dependencies";
      state.runtimeAcquired = true;
      return state.httpPort;
    };
    // 폼을 여는 브라우저는 실행 파일을 확인한 뒤 소유 HTTP 포트를 확정하고 그 포트만 허용한다.
    const dependency = await bootstrapPlaywrightDependency(state, {
      playwrightModulePath, chromePath, probeUi:Boolean(preserveShutdown), acquireHttpPort: performLocalSetup ? startRuntime : undefined
    });
    state.dependency = dependency.attestation;
    state.playwright = dependency.playwright;
    state.browserExecutable = dependency.browserExecutable;
    if (!state.runtimeAcquired) await startRuntime();
    preparation = "screen-auth";
    await bootstrapAuthAndStorageStates(state, performLocalSetup);
    preparation = "attestation";
    await state.browser.close();
    state.browser = null;
    assertGeneratedSecretsAbsentFromDisk(state);
    writeRuntimeDescriptor(state);

    const attestation = buildEnvironmentAttestation(state, "PASS");
    return buildHandle(state, attestation);
  } catch (error) {
    const reason = redactMessage(error instanceof Error ? error.message : String(error), state.secretValues);
    const cleanup = await cleanupState(state, {requireRuntimeMeasurement:false}).catch(() =>
      ({status:"FAIL", serversStopped:false, portsClean:false, temporaryArtifactsRemoved:false, errors:["cleanup-observation-failed"]}));
    const wrapped = new Error(reason);
    // 원문에 포함될 수 있는 인증 자료는 복사하지 않고 최초 실패 위치만 보존한다.
    const frames = String(error?.stack ?? "").match(/(?:scripts\/internal|test\/vms)\/[a-z0-9_]+\.mjs:\d+:\d+/g);
    if (frames) wrapped.stack = [wrapped.toString(), ...frames.map(frame => "    at " + frame)].join("\n");
    wrapped.uiEnvironment = buildEnvironmentAttestation(state, "FAIL", reason);
    wrapped.cleanup = cleanup;
    if (durationRecording) {
      wrapped.screenPhase = error.screenChild ?? preparation;
      if (error.screenChild) {
        wrapped.screenChild = {phase:error.screenChild, exitCode:error.status ?? null, signal:error.signal ?? null};
      } else if (preparation === "screen-server" && cleanup.serverExit) {
        wrapped.screenChild = {phase:preparation, exitCode:cleanup.serverExit.exitCode, signal:cleanup.serverExit.signalCode};
      }
    }
    throw wrapped;
  }
}

export async function stopSelfContainedUiEnvironment(handle) {
  if (!handle || typeof handle.cleanup !== "function") return noEnvironmentCleanup();
  return handle.cleanup();
}

export function resolveAcceptanceRoleSecrets(generator = generatePassword) {
  assert(typeof generator === "function", "acceptance role secret generator is required");
  const generated = Object.fromEntries(roles.map(role => [role, generator(usernames[role])]));
  for (const role of roles) {
    assert(typeof generated[role] === "string" && generated[role].length > 0,
      `${role} acceptance secret generator returned an empty value`);
  }
  assert(new Set(Object.values(generated)).size === roles.length,
    "acceptance role secrets must be unique per role");
  return generated;
}

export function discardInheritedAcceptanceSecrets(sourceEnv = process.env) {
  const discarded = [legacyAdminPasswordEnv, exactRoleSecretsEnv]
    .filter(name => Object.prototype.hasOwnProperty.call(sourceEnv, name));
  delete sourceEnv[legacyAdminPasswordEnv];
  delete sourceEnv[exactRoleSecretsEnv];
  return {
    status: "PASS",
    discardedVariableCount: discarded.length,
    lifecycle: "inherited-secret-inputs-ignored-and-unset-before-provenance",
  };
}

export function listListenerPids(port) {
  if (!Number.isInteger(Number(port)) || Number(port) <= 0 || Number(port) > 65535) return [];
  try {
    return parseListenerPidOutput(execFileSync("lsof", [
      "-nP",
      `-iTCP:${Number(port)}`,
      "-sTCP:LISTEN",
      "-t",
    ], { encoding: "utf8", env: secretStrippedProcessEnv() }));
  } catch (error) {
    if (error.status === 1 && !String(error.stderr || "").trim()) return [];
    throw Error("listener-observation-unavailable");
  }
}

export function parseListenerPidOutput(output) {
  return [...new Set(String(output || "")
    .split(/\r?\n/)
    .map(value => value.trim())
    .filter(Boolean)
    .map(Number)
    .filter(value => Number.isInteger(value) && value > 0))];
}

function createState({ rootDir, runId, fixtureMode, buildPath, timeoutMs, maxPortAttempts }) {
  return {
    rootDir,
    runId,
    fixtureMode,
    buildPath: path.resolve(rootDir, buildPath),
    timeoutMs,
    maxPortAttempts,
    temporaryRoot: "",
    registryDir: "",
    seedPlanPath: "",
    seedTargetSelection: null,
    seedPreconditionsPath: "",
    usersPath: "",
    sourcesPath: "",
    viewsPath: "",
    analysisPath: "",
    eventPath: "",
    preferencesPath: "",
    snapshotDir: "",
    clipDir: "",
    serverLogPath: "",
    roleStateMapPath: "",
    runtimeDescriptorPath: "",
    roleStatePaths: {},
    viewId: "",
    httpPort: 0,
    rtspPort: 0,
    httpBase: "",
    server: null,
    browser: null,
    playwright: null,
    browserExecutable: "",
    dependency: null,
    attempts: [],
    runtimeAcquired: false,
    cleaned: false,
    cleanupEvidence: null,
    secretValues: [],
    roleSecretsJson: "",
    roleSecretsGenerated: false,
    roleSecretsReleased: false,
  };
}

function prepareTemporaryState(state) {
  state.temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "media_server_v390_ui-"));
  state.acquisition = registerDirectory(state.temporaryRoot);
  fs.chmodSync(state.temporaryRoot, 0o700);
  state.registryDir = path.join(state.temporaryRoot, "registry");
  state.seedPlanPath = path.join(state.temporaryRoot, "seed-plan.json");
  state.seedPreconditionsPath = path.join(state.registryDir, "preconditions.json");
  state.usersPath = path.join(state.temporaryRoot, "auth-users.json");
  state.sourcesPath = path.join(state.registryDir, "sources.json");
  state.viewsPath = path.join(state.registryDir, "views.json");
  state.analysisPath = path.join(state.registryDir, "analysis.json");
  state.eventPath = path.join(state.temporaryRoot, "events.jsonl");
  state.preferencesPath = clientLiveLayoutPreferenceStoragePath(state.sourcesPath);
  state.snapshotDir = path.join(state.temporaryRoot, "snapshots");
  state.clipDir = path.join(state.temporaryRoot, "clips");
  state.serverLogPath = path.join(state.temporaryRoot, "media-server.log");
  state.roleStateMapPath = path.join(state.temporaryRoot, "role-state-map.json");
  state.runtimeDescriptorPath = path.join(state.temporaryRoot, "runtime-descriptor.json");
  state.roleStatePaths = Object.fromEntries(roles.map(role => [
    role,
    path.join(state.temporaryRoot, `storage-state-${role}.json`),
  ]));
  fs.mkdirSync(state.registryDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(state.snapshotDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(state.clipDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(state.eventPath, "", { mode: 0o600 });
  if(state.observeEventDrain){
    state.eventTrace=path.join(state.temporaryRoot,'storage.trace');
    fs.writeFileSync(state.eventTrace,'',{flag:'wx',mode:0o600});
  }
}

export function clientLiveLayoutPreferenceStoragePath(sourceRegistryPath) {
  assert(sourceRegistryPath, "source registry path is required for client preference ownership");
  return path.join(
    path.dirname(path.resolve(sourceRegistryPath)),
    ".media_server.client_live_layout_preferences.jsonl",
  );
}

async function startFixtureEnvironment(state) {
  fs.mkdirSync(state.registryDir, { recursive: true, mode: 0o700 });
  writeSecureJson(state.sourcesPath, { sources: [] });
  writeSecureJson(state.viewsPath, { views: [] });
  writeSecureJson(state.analysisPath, { profiles: [], rules: [], vaRules: [] });
  writeSecureJson(state.usersPath, { users: [] });
  state.viewId = "9001";
  state.httpPort = 18000 + (process.pid % 1000);
  state.rtspPort = 19000 + (process.pid % 1000);
  state.httpBase = `http://127.0.0.1:${state.httpPort}`;
  for (const role of roles) writeSecureJson(state.roleStatePaths[role], { cookies: [], origins: [] });
  writeRoleStateMap(state);
  state.dependency = {
    status: "dependency-bootstrap-attestation",
    engine: "playwright-native",
    fixtureMode: true,
    modulePath: "fixture-not-loaded",
    moduleVersion: "not-run",
    modulePackageSha256: "",
    browserExecutable: "fixture-not-launched",
    browserVersion: "not-run",
    browserLaunchVerified: false,
    evidenceBoundary: "fixture contract wiring is not browser dependency execution evidence",
  };
  writeRuntimeDescriptor(state);
  return buildHandle(state, buildEnvironmentAttestation(state, "PASS"));
}

// 실제 화면과 최초 관리자 폼은 같은 외부 통신 제한을 적용한다.
export function ownedUiChromeArgs(httpPort) {
  assert(Number.isInteger(httpPort) && httpPort > 0 && httpPort <= 65535, "owned UI port required");
  return [...isolatedChromeArgs(), "--disable-background-networking", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--proxy-server=http://vms-isolation.invalid:9", "--host-resolver-rules=MAP vms-isolation.invalid ~NOTFOUND",
    "--proxy-bypass-list=<-loopback>;127.0.0.1:" + httpPort];
}

async function bootstrapPlaywrightDependency(state, { playwrightModulePath, chromePath, acquireHttpPort, probeUi }) {
  const resolved = resolvePlaywrightModule({
    modulePath: playwrightModulePath,
    requireExplicit: Boolean(playwrightModulePath),
  });
  const explicitExecutable = resolveNativeBrowserExecutable(chromePath);
  const managedExecutable = resolved.playwright.chromium.executablePath();
  const browserExecutable = explicitExecutable || managedExecutable;
  assert(browserExecutable && fs.existsSync(browserExecutable),
    `native Playwright browser executable unavailable: ${browserExecutable || "missing"}`);
  const launch = args => resolved.playwright.chromium.launch({
    headless: true,
    chromiumSandbox: true,
    args,
    env: secretStrippedProcessEnv(),
    ...(explicitExecutable ? { executablePath: explicitExecutable } : {}),
  });
  // 초기 설정 폼만 제품 포트에 묶인 두 번째 브라우저가 필요하다.
  // 기동 직후부터 바깥 정리 경로가 브라우저를 소유한다. 준비나 지문 판독 실패도 같은 경로로 반환한다.
  if (probeUi) {
    state.browser = await launch(isolatedChromeArgs());
    const context = await state.browser.newContext({serviceWorkers:"block"});
    assert(typeof context.routeWebSocket === "function", "Playwright context lacks routeWebSocket");
    const page = await context.newPage();
    const tag = await page.locator("html").evaluate(el => el.tagName);
    assert(tag === "HTML", "Playwright probe did not resolve the HTML root");
    await context.close();
    if (acquireHttpPort) {
      await state.browser.close();
      state.browser = null;
    }
  }
  state.browser ??= await launch(acquireHttpPort ? ownedUiChromeArgs(await acquireHttpPort()) : isolatedChromeArgs());
  const packagePath = path.join(resolved.modulePath, "package.json");
  return {
    playwright: resolved.playwright,
    browserExecutable: fs.realpathSync(browserExecutable),
    attestation: {
      status: "dependency-bootstrap-attestation",
      engine: "playwright-native",
      fixtureMode: false,
      modulePath: resolved.modulePath,
      moduleVersion: resolved.moduleVersion,
      modulePackageSha256: sha256File(packagePath),
      browserExecutable: fs.realpathSync(browserExecutable),
      browserVersion: state.browser.version(),
      browserLaunchVerified: true,
      fallbackUsed: false,
      resolutionAttempts: resolved.attempts.map(item => ({
        candidate: item.candidate,
        status: item.status,
        version: item.version || "",
        reason: item.reason || "",
      })),
    },
  };
}

function prepareRegistrySeed(state) {
  assert(fs.existsSync(state.buildPath), `acceptance UI build does not exist: ${state.buildPath}`);
  execFileSync(path.join(state.rootDir, "server.sh"), [
    "prepare-manual-ui-fulltest-seed",
    "--dry-run",
    "--published-seed-baseline",
    "--emit-plan", state.seedPlanPath,
    "--emit-registry-dir", state.registryDir,
  ], {
    cwd: state.rootDir,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...secretStrippedProcessEnv(), MEDIA_SERVER_SKIP_LOCAL_ENV: "1" },
  });
  for (const required of [state.seedPlanPath, state.sourcesPath, state.viewsPath, state.analysisPath, state.seedPreconditionsPath]) {
    assert(fs.existsSync(required), `acceptance UI seed output missing: ${required}`);
  }
  const seedPlan = readJson(state.seedPlanPath);
  state.seedTargetSelection = seedPlan.seedTargetSelection || null;
  assert(state.seedTargetSelection?.mode === "published-seed-baseline",
    "acceptance UI seed did not attest published baseline selection");
  const views = readJson(state.viewsPath).views || [];
  state.viewId = String(views.find(item => item?.enabled !== false)?.viewId || "");
  assert(state.viewId, "acceptance UI seed contains no enabled PublishedView");
}

async function startOwnedServerWithBoundedRetry(state) {
  let lastReason = "";
  for (let attempt = 1; attempt <= state.maxPortAttempts; attempt += 1) {
    state.httpPort = await probeEphemeralPort();
    state.rtspPort = await probeEphemeralPort();
    while (state.rtspPort === state.httpPort) state.rtspPort = await probeEphemeralPort();
    state.httpBase = `http://127.0.0.1:${state.httpPort}`;
    const record = spawnOwnedServer(state, attempt);
    state.server = record;
    try {
      const readiness = await waitForOwnedServer(record, state);
      state.attempts.push({
        attempt,
        httpPort: state.httpPort,
        rtspPort: state.rtspPort,
        pid: record.child.pid,
        status: "owned-ready",
        readiness,
      });
      return record;
    } catch (error) {
      lastReason = redactMessage(error instanceof Error ? error.message : String(error), state.secretValues);
      const listenerPids = {
        http: listListenerPids(state.httpPort),
        rtsp: listListenerPids(state.rtspPort),
      };
      const stopped = await stopOwnedChild(record);
      if (stopped) await closeLog(record);
      state.attempts.push({
        attempt,
        httpPort: state.httpPort,
        rtspPort: state.rtspPort,
        pid: record.child.pid,
        status: "retry-after-unowned-or-unready",
        listenerPids,
        reason: lastReason,
      });
      if (!stopped || record.stopError) {
        throw new Error(`self-contained UI retry child did not stop: pid=${record.child.pid}`);
      }
      // 마지막 실패의 PID·exit·신호를 정리 판독까지 유지한다.
      if (attempt < state.maxPortAttempts || (!state.preserveShutdown && !state.durationMedia)) state.server = null;
    }
  }
  throw new Error(`self-contained UI server failed after ${state.maxPortAttempts} bounded attempts: ${lastReason}`);
}

function spawnOwnedServer(state, attempt) {
  const options = {
    cwd: state.rootDir,
    env: {
      ...secretStrippedProcessEnv(),
      MEDIA_SERVER_SKIP_LOCAL_ENV: "1",
      MEDIA_SERVER_SKIP_BUILD: "1",
      MEDIA_SERVER_SKIP_ENV_CHECK: "1",
      MEDIA_SERVER_BIN_PATH: state.buildPath,
      MEDIA_SERVER_AUTH_MODE: state.explicitSession ? "session" : "auto",
      MEDIA_SERVER_AUTH_USERS_FILE: state.usersPath,
      MEDIA_SERVER_SOURCE_REGISTRY: state.sourcesPath,
      MEDIA_SERVER_PUBLISHED_VIEWS: state.viewsPath,
      MEDIA_SERVER_ANALYSIS_REGISTRY: state.analysisPath,
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED: "1",
      MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH: state.eventPath,
      MEDIA_SERVER_RECORDING_STORAGE_ROOT: path.join(state.temporaryRoot, "recordings"),
      MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED: "1",
      MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR: state.snapshotDir,
      MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED: "1",
      MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR: state.clipDir,
      MEDIA_SERVER_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_HTTP_LISTEN_ADDRESS: "127.0.0.1",
      MEDIA_SERVER_LISTEN_PORT: String(state.rtspPort),
      MEDIA_SERVER_HTTP_LISTEN_PORT: String(state.httpPort),
      MEDIA_SERVER_FORCE_RTSP_TCP: "1",
      ...state.localIce,
      ...state.durationMedia,
      ...state.sceneIndex,
      ...(state.localRecordReview && {MEDIA_SERVER_VA_REVIEW_ENABLED: "1"}),
      ...(state.localEvidence && {MEDIA_SERVER_EVIDENCE_ENABLED: "1"}),
      ...(state.localEventPost && {MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED: "1"}),
      ...(state.observeShutdown && {MEDIA_SERVER_SHUTDOWN_PROBE: "stop"}),
      ...(state.observeEventDrain && {MEDIA_SERVER_EVENT_STORAGE_TRACE:"1",
        MEDIA_SERVER_EVENT_STORAGE_TRACE_PATH:state.eventTrace}),
    },
    stdio: ["ignore", "pipe", "pipe"],
  };
  const header = `[acceptance-ui] server attempt=${attempt}\n`;
  let child, log;
  if (state.observeShutdown) {
    // exit 직후에도 마지막 종료 행이 파일에 있도록 자식이 소유 로그에 직접 쓴다.
    const fd = fs.openSync(state.serverLogPath, "a", 0o600);
    try {
      fs.writeSync(fd, header);
      child = spawn("./server.sh", ["foreground"], {...options, stdio:["ignore", fd, fd]});
    } finally { fs.closeSync(fd); }
  } else {
    log = fs.createWriteStream(state.serverLogPath, { flags: "a", mode: 0o600 });
    log.write(header);
    child = spawn("./server.sh", ["foreground"], options);
    child.stdout.on("data", chunk => log.write(chunk));
    child.stderr.on("data", chunk => log.write(chunk));
  }
  const record = {child, log, attempt};
  child.once("exit", () => { record.exitObservedAt = new Date().toISOString(); });
  child.once("error", () => { if (!child.pid) record.spawnFailed = true; });
  return record;
}

export function secretStrippedProcessEnv(sourceEnv = process.env) {
  const allowed = ["PATH","HOME","USER","LANG","LC_ALL","LC_CTYPE","TMPDIR","TZ","DISPLAY","XAUTHORITY",
    "MEDIA_SERVER_GST_CACHE_DIR","MEDIA_SERVER_RECORDING_ENABLED"];
  const env = {...Object.fromEntries(allowed.filter(k => sourceEnv[k]).map(k => [k,sourceEnv[k]])),
    ...sdkChildEnvironment(sourceEnv)};
  delete env[legacyAdminPasswordEnv];
  delete env[exactRoleSecretsEnv];
  return env;
}

async function waitForOwnedServer(record, state) {
  const deadline = Date.now() + state.timeoutMs;
  let lastReason = "health not ready";
  while (Date.now() < deadline) {
    if (record.child.exitCode !== null || record.child.signalCode !== null) {
      throw new Error(`owned server exited before readiness: exit=${record.child.exitCode} signal=${record.child.signalCode || ""}`);
    }
    try {
      const response = await fetch(`${state.httpBase}/health`, { cache: "no-store" });
      if (response.ok) {
        const httpOwners = listListenerPids(state.httpPort);
        const rtspOwners = listListenerPids(state.rtspPort);
        const pid = record.child.pid;
        const exactOwnership = httpOwners.length > 0 && rtspOwners.length > 0 &&
          httpOwners.every(owner => owner === pid) && rtspOwners.every(owner => owner === pid);
        const commandIdentity = readCommandIdentity(pid);
        if (exactOwnership && /(?:^|\/)media_server(?:\s|$)/.test(commandIdentity)) {
          return { status: response.status, httpOwners, rtspOwners, commandIdentity };
        }
        lastReason = `health ready without exact child ownership: pid=${pid} http=${httpOwners.join(",")} rtsp=${rtspOwners.join(",")}`;
      } else {
        lastReason = `health HTTP ${response.status}`;
      }
    } catch (error) {
      lastReason = error instanceof Error ? error.message : String(error);
    }
    await delay(100);
  }
  throw new Error(`owned server readiness timeout: ${lastReason}`);
}

async function bootstrapAuthAndStorageStates(state, performLocalSetup) {
  const secrets = resolveAcceptanceRoleSecrets();
  state.secretValues = [...Object.values(secrets)];
  state.roleSecretsGenerated = true;
  const fixturePassword = generatePassword();
  state.secretValues.push(fixturePassword);
  state.roleSecretsJson = JSON.stringify({ roles: secrets, refs: { fixturePassword } });

  const adminContext = await state.browser.newContext({serviceWorkers: "block"});
  try {
    await expectResponse(adminContext.request.get(`${state.httpBase}/setup`, {maxRedirects: 0}), 200, "fresh setup");
    const setupCode = fs.readFileSync(state.usersPath + ".setup-code", "utf8");
    state.secretValues.push(setupCode);
    const setupUrl = state.httpBase + "/setup";
    if (performLocalSetup) {
      // 콜백 결과를 같은 관리자 context에서 직접 관측한 유일한 설정 POST에 결속한다.
      const completed = [];
      const observeSetup = response => {
        if (response.url() === setupUrl && response.request().method() === "POST" &&
            response.request().isNavigationRequest() && response.status() === 302) completed.push(response);
      };
      adminContext.on("response", observeSetup);
      try {
        const result = await performLocalSetup({context: adminContext, httpBase: state.httpBase, setupCode,
          username: usernames.admin, password: secrets.admin});
        assert(completed.length === 1 && completed[0] === result &&
          (await completed[0].headerValue("location")) === "/login", "owned setup POST response differs");
      } finally {
        adminContext.off("response", observeSetup);
      }
    } else {
      const result = await expectResponse(adminContext.request.post(setupUrl, {
        form: { setupCode, username: usernames.admin, password: secrets.admin, confirm: secrets.admin },
        maxRedirects: 0,
      }), 302, "admin setup");
      assert(result.headers().location === "/login", "local admin setup landing differs");
    }
    await loginAndVerify(adminContext, state.httpBase, usernames.admin, secrets.admin, "admin", "/ops/home");
    await writeStorageState(adminContext, state.roleStatePaths.admin);

    for (const role of ["operator", "viewer", "integrator"]) {
      const payload = {
        username: usernames[role],
        displayName: `V390 Acceptance ${role}`,
        role,
        password: secrets[role],
        enabled: true,
        mustChangePassword: false,
        ...(["viewer", "integrator"].includes(role) ? { viewId: state.viewId } : {}),
      };
      const response = await expectResponse(adminContext.request.post(`${state.httpBase}/ops/api/users`, {
        data: payload,
      }), 201, `create ${role}`);
      const body = await response.json();
      assert(body?.user?.role === role && body?.user?.username === usernames[role], `${role} create readback mismatch`);
      assert(!/(?:passwordHash|passwordHistory|tokenHash)/.test(JSON.stringify(body)), `${role} create response leaked auth material`);
    }
    // 명시 세션 전용 격리 계정이다. 역할 준비가 끝나고 브라우저가 접근하기 전에 일회성 토큰의 해시만 심는다.
    if (state.explicitSession) {
      assert(ownsDirectory(state.acquisition) && state.usersPath === path.join(state.temporaryRoot, "auth-users.json"));
      assert(fs.lstatSync(state.usersPath).isFile());
      const raw = fs.readFileSync(state.usersPath);
      const store = JSON.parse(raw);
      const rows = store.users.filter(row => row.username === usernames.operator && row.role === "operator");
      assert(rows.length === 1 && !rows[0].tokenHash);
      const nonce = randomBytes(16), message = randomBytes(32);
      const encode = bytes => bytes.toString("base64").replace(/=+$/, "");
      try {
        const mark = crypto.argon2Sync("argon2id", {message, nonce, parallelism:1, tagLength:32, memory:65536, passes:2});
        rows[0].tokenHash = "$argon2id$v=19$m=65536,t=2,p=1$" + encode(nonce) + "$" + encode(mark);
      } finally {
        message.fill(0);
      }
      const scratch = path.join(state.temporaryRoot, "operator-seed.json");
      fs.writeFileSync(scratch, JSON.stringify(store), {mode:0o600, flag:"wx"});
      assert(fs.readFileSync(state.usersPath).equals(raw) && ownsDirectory(state.acquisition));
      fs.renameSync(scratch, state.usersPath);
    }
    state.rolesSeeded = true;
  } finally {
    await adminContext.close();
  }

  for (const role of ["operator", "viewer", "integrator"]) {
    const context = await state.browser.newContext();
    try {
      const expectedLanding = role === "operator" ? "/ops/home" : (role === "viewer" ? "/client/live" : "/auth/whoami");
      await loginAndVerify(context, state.httpBase, usernames[role], secrets[role], role, expectedLanding);
      await writeStorageState(context, state.roleStatePaths[role]);
    } finally {
      await context.close();
    }
  }
  writeRoleStateMap(state);
  state.storageStatesGenerated = true;
  const usersMode = fs.statSync(state.usersPath).mode & 0o777;
  assert(usersMode === 0o600, `auth users file mode must be 0600, observed ${usersMode.toString(8)}`);
}

async function loginAndVerify(context, httpBase, username, password, expectedRole, expectedLanding) {
  const login = await expectResponse(context.request.post(`${httpBase}/login`, {
    form: { username, password },
    maxRedirects: 0,
  }), 302, `${expectedRole} login`);
  const location = login.headers().location || "";
  assert(location === expectedLanding, `${expectedRole} login landing mismatch: ${location}`);
  const whoami = await expectResponse(context.request.get(`${httpBase}/auth/whoami`), 200, `${expectedRole} whoami`);
  const body = await whoami.json();
  assert(body?.authenticated === true && body?.username === username && body?.role === expectedRole,
    `${expectedRole} whoami principal mismatch`);
  assert(!/(?:passwordHash|passwordHistory|tokenHash|sessionId)/.test(JSON.stringify(body)),
    `${expectedRole} whoami leaked auth material`);
}

async function expectResponse(promise, expectedStatus, label) {
  const response = await promise;
  if (response.status() !== expectedStatus) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`${label} expected HTTP ${expectedStatus}, observed ${response.status()}: ${body}`);
  }
  return response;
}

async function writeStorageState(context, filePath) {
  await context.storageState({ path: filePath });
  fs.chmodSync(filePath, 0o600);
  const mode = fs.statSync(filePath).mode & 0o777;
  assert(mode === 0o600, `role storage-state mode must be 0600: ${filePath}`);
}

function writeRoleStateMap(state) {
  writeSecureJson(state.roleStateMapPath, {
    schema: roleStateSchema,
    generatedBy: "role-storage-state-generated-by-acceptance",
    roles: Object.fromEntries(roles.map(role => [role, state.roleStatePaths[role]])),
  });
}

function writeRuntimeDescriptor(state) {
  writeSecureJson(state.runtimeDescriptorPath, buildRuntimeDescriptor(state));
}

function buildRuntimeDescriptor(state) {
  return {
    schema: descriptorSchema,
    runId: state.runId,
    fixtureMode: state.fixtureMode,
    temporaryRoot: state.temporaryRoot,
    httpBase: state.httpBase,
    httpPort: state.httpPort,
    rtspPort: state.rtspPort,
    serverPid: state.server?.child?.pid || 0,
    serverLogPath: state.serverLogPath,
    roleStateMapPath: state.roleStateMapPath,
    stateFiles: [
      state.usersPath,
      state.sourcesPath,
      state.viewsPath,
      state.analysisPath,
      state.eventPath,
      state.preferencesPath,
      path.join(state.registryDir, ".media_server.event_reviews.jsonl"),
      path.join(state.registryDir, ".media_server.ops_audit.jsonl"),
      path.join(state.registryDir, ".media_server.alert_deliveries.jsonl"),
      path.join(state.registryDir, ".media_server.alert_delivery_attempts.jsonl"),
      path.join(state.temporaryRoot, "events.vlm-observations.jsonl"),
    ],
    auth: {
      usersFile: state.usersPath,
      defaultViewId: state.viewId,
      usernames: { ...usernames },
      storageStatePaths: { ...state.roleStatePaths },
      generatedBy: "role-storage-state-generated-by-acceptance",
    },
    registrySeedPayloadPaths: {
      plan: state.seedPlanPath,
      preconditions: state.seedPreconditionsPath,
      sources: state.sourcesPath,
      views: state.viewsPath,
      analysis: state.analysisPath,
    },
    seedTargetSelection: state.seedTargetSelection,
    eventStoragePath: state.eventPath,
    artifactPaths: {
      snapshots: state.snapshotDir,
      clips: state.clipDir,
    },
    ownership: "self-contained-pid-port-artifact-ownership",
  };
}

function buildEnvironmentAttestation(state, result, failureReason = "") {
  return {
    schema: environmentSchema,
    result,
    fixtureMode: state.fixtureMode,
    dependency: state.dependency || {
      status: "dependency-bootstrap-attestation",
      engine: "playwright-native",
      browserLaunchVerified: false,
      reason: "dependency bootstrap did not complete",
    },
    secretHandling: "all-role-secrets-generated-memory-only",
    roleSecretSource: "acceptance-crypto-random-generated-memory-only",
    roleSecretLifecycle: state.fixtureMode
      ? "fixture-not-generated"
      : (state.roleSecretsReleased
        ? "generated-scanned-and-released"
        : (state.roleSecretsGenerated ? "generated-held-for-exact-child" : "not-generated")),
    secretSerialization: false,
    ownership: {
      serverStartedByAcceptance: state.fixtureMode || Boolean(state.server?.child?.pid || state.attempts.some(a => a.pid)),
      portsAllocatedByAcceptance: state.fixtureMode || Boolean(state.httpPort && state.rtspPort),
      rolesSeededByAcceptance: state.fixtureMode || state.rolesSeeded === true,
      storageStatesGeneratedByAcceptance: state.fixtureMode || state.storageStatesGenerated === true,
      boundary: "self-contained-pid-port-artifact-ownership",
    },
    runtimeDescriptor: buildRuntimeDescriptor(state),
    runtimeDescriptorPath: state.runtimeDescriptorPath,
    seedTargetSelection: state.seedTargetSelection,
    roles: roles.map(role => ({
      role,
      username: usernames[role],
      storageStatePath: state.roleStatePaths[role],
      storageStateMode: fs.existsSync(state.roleStatePaths[role])
        ? (fs.statSync(state.roleStatePaths[role]).mode & 0o777).toString(8).padStart(4, "0")
        : "",
      status: state.fixtureMode ? "fixture-contract-only" : (fs.existsSync(state.roleStatePaths[role]) ? "actual-whoami-verified" : "not-generated"),
    })),
    portAllocation: {
      strategy: "ephemeral-probe-bounded-retry-with-exact-child-listener-ownership",
      maxAttempts: state.maxPortAttempts,
      attempts: state.attempts,
    },
    actualRuntimeEvidence: !state.fixtureMode && state.runtimeAcquired && result === "PASS",
    evidenceBoundary: state.fixtureMode
      ? "fixture orchestration attestation is not server, browser, exact-424, or Policy v4 execution evidence"
      : "runtime environment attestation does not substitute for exact-424 or Policy v4 case evidence",
    failureReason,
  };
}

function buildHandle(state, attestation) {
  return {
    attestation,
    runtime: buildRuntimeDescriptor(state),
    runtimeDescriptorPath: state.runtimeDescriptorPath,
    exactCaseEnv: state.fixtureMode ? {} : {
      MEDIA_SERVER_V390_UI_ROLE_SECRETS: state.roleSecretsJson,
    },
    releaseSecrets() {
      state.roleSecretsJson = "";
      state.secretValues = [];
      state.roleSecretsReleased = true;
      attestation.roleSecretLifecycle = state.fixtureMode
        ? "fixture-not-generated"
        : "generated-scanned-and-released";
      this.exactCaseEnv = {};
    },
    assertSecretsAbsentFromArtifacts(rootPath) {
      const exactArtifacts = assertSecretValuesAbsentFromTree(rootPath, state.secretValues);
      const runtimeArtifacts = assertSecretValuesAbsentFromTree(state.temporaryRoot, state.secretValues);
      return {
        status: "PASS",
        verificationSource: "exact-and-runtime-artifact-byte-scan-before-secret-release",
        scannedFiles: exactArtifacts.scannedFiles + runtimeArtifacts.scannedFiles,
        scannedBytes: exactArtifacts.scannedBytes + runtimeArtifacts.scannedBytes,
        roots: ["exact-output", "throwaway-runtime"],
      };
    },
    createRetainedArtifactSecretScanner() {
      const retained = [...new Set(state.secretValues.filter(Boolean))];
      assert(retained.length > 0, "retained acceptance secret scanner has no values");
      let released = false;
      return {
        assertSecretsAbsentFromArtifacts(rootPath) {
          assert(!released, "retained acceptance secret scanner was released");
          return assertSecretValuesAbsentFromTree(rootPath, retained);
        },
        assertSecretsAbsentFromSerializedValue(value) {
          assert(!released && typeof value === "string",
            "retained acceptance serialized scan requires an active string value");
          assert(!retained.some(secret => value.includes(secret)),
            "retained acceptance secret appears in serialized evidence");
          return { status: "PASS", scannedBytes: Buffer.byteLength(value) };
        },
        removeArtifactsContainingRetainedSecrets(rootPath) {
          assert(!released, "retained acceptance secret scanner was released");
          return removeSecretBearingArtifacts(rootPath, retained);
        },
        release() {
          assert(!released, "retained acceptance secret scanner released more than once");
          retained.fill("");
          released = true;
        },
      };
    },
    async cleanup() {
      const cleanup = await cleanupState(state, { requireRuntimeMeasurement: !state.fixtureMode && state.runtimeAcquired });
      this.releaseSecrets();
      return cleanup;
    },
  };
}

async function cleanupState(state, { requireRuntimeMeasurement }) {
  state.cleanupPromise ||= cleanupAcquired(state, requireRuntimeMeasurement);
  return state.cleanupPromise;
}

async function cleanupAcquired(state, requireRuntimeMeasurement) {
  const errors = [];
  if (state.browser) {
    let timer;
    try {
      await Promise.race([state.browser.close(), new Promise((_,reject) => {
        timer = setTimeout(() => reject(Error("browser-close-timeout")), 5000);
      })]);
      state.browser = null;
    } catch { errors.push("browser-close-unconfirmed"); }
    finally { clearTimeout(timer); }
  }
  function listeners(port) {
    try { return listListenerPids(port); }
    catch { errors.push("listener-observation-unavailable"); return []; }
  }
  if (!state.temporaryRoot) {
    state.cleaned = true;
    state.cleanupEvidence = noEnvironmentCleanup();
    return state.cleanupEvidence;
  }

  const existedBefore = fs.existsSync(state.temporaryRoot);
  let bytesBefore = 0;
  const pid = state.server?.child?.pid || 0;
  const childRunningBefore = Boolean(state.server && state.server.child.exitCode === null && state.server.child.signalCode === null);
  const aliveBefore = childRunningBefore && processIsAlive(pid);
  const commandIdentity = aliveBefore ? readCommandIdentity(pid) : "";
  const portsBefore = [state.httpPort, state.rtspPort]
    .filter(port => Number.isInteger(port) && port > 0)
    .map(port => ({ port, listenerPidsBefore: listeners(port) }));
  const exactOwnedBefore = aliveBefore && portsBefore.length === 2 && portsBefore.every(item =>
    item.listenerPidsBefore.length > 0 && item.listenerPidsBefore.every(owner => owner === pid));

  if (state.server) {
    const stopped = await stopOwnedChild(state.server);
    if (stopped) await closeLog(state.server);
  }
  const aliveAfter = state.server ? processIsAlive(pid) : false;
  const ports = [];
  for (const item of portsBefore) {
    ports.push({
      ...item,
      listenerPidsAfter: listeners(item.port),
      bindableAfter: await canListenPort(item.port),
    });
  }
  const owned = ownsDirectory(state.acquisition) && isAllowedTemporaryRoot(state.temporaryRoot);
  if (!owned) errors.push("temporary-root-owner-changed");
  if (state.server?.stopError) errors.push(state.server.stopError);
  // 감독 명령의 종료 코드와 제품 자식의 종료 결과를 구분한다. 미관측 값은 null로 둔다.
  const serverExit = state.server ? {
    exitCode: state.server.child.exitCode ?? null,
    signalCode: state.server.child.signalCode ?? null,
    stopError: state.server.stopError ?? null,
  } : null;
  // 강제 종료 때도 임시 로그 삭제 전에 이 실행의 종료 단계만 보존한다.
  const shutdown = state.observeShutdown && owned && state.server?.exited
    ? readShutdownTrace(state.serverLogPath, pid) : null;
  // 비공개 원장을 삭제하기 전에 접수·저장 순서와 행 지문만 보존한다. 파싱 실패도 정리를 막지 않는다.
  let eventDrain;
  if(state.observeEventDrain && owned && state.server?.exited){
    try {
      const lines=file=>{
        const text=fs.readFileSync(file,'utf8');
        assert(!text || text.endsWith('\n'));
        return text.split('\n').slice(0,-1);
      };
      // 제품과 같은 순서로 회전 파일을 먼저 읽는다. 실행 루트 외부 파일과 링크는 거부한다.
      const archives=fs.readdirSync(state.temporaryRoot).filter(name=>/^events\.\d+\.\d+\.jsonl$/.test(name))
        .map(name=>path.join(state.temporaryRoot,name));
      const inputs=[...archives,state.eventPath,state.eventTrace];
      const stamps=new Map(inputs.map(file=>{
        const stat=fs.lstatSync(file,{bigint:true});
        assert(stat.isFile() && stat.nlink===1n && stat.uid===BigInt(process.getuid()));
        return [file,stat.mtimeNs];
      }));
      archives.sort((a,b)=>Number(stamps.get(a)-stamps.get(b)) || (a<b?-1:1));
      const events=lines(state.eventTrace).map(line=>{
        assert(line.startsWith('[event-storage] '));
        const {sequence,ns,edge,id,accepted,stored,failed,dropped,queue,inFlight,stopping}=
          JSON.parse(line.slice('[event-storage] '.length));
        return {sequence,ns,edge,id,accepted,stored,failed,dropped,queue,inFlight,stopping};
      });
      const ledger=[...archives,state.eventPath].flatMap(file=>lines(file).map(line=>({id:JSON.parse(line).eventId,
        sha256:createHash('sha256').update(line).digest('hex')})));
      eventDrain={pid,events,ledger};
    }catch{errors.push('event-drain-preservation-failed');}
  }
  const lifecycle = state.observeShutdown ? {
    ...(eventDrain && {eventDrain}),
    shutdown, exitObservedAt:state.server?.exitObservedAt ?? null,
    stopRequestedAt:state.server?.stopRequestedAt ?? null,
  } : {};
  bytesBefore = owned ? directoryBytes(state.temporaryRoot) : 0;
  if (state.preserveShutdown) {
    try { await state.preserveShutdown({pid,ports,serverExit,temporaryBytes:owned ? bytesBefore : null,...lifecycle}); }
    catch { errors.push("shutdown-preservation-failed"); }
  }
  if (owned && !state.browser && !aliveAfter && (!state.server || state.server.exited)) fs.rmSync(state.temporaryRoot, { recursive: true, force: true });
  const existsAfter = fs.existsSync(state.temporaryRoot);
  const bytesAfter = existsAfter && owned ? directoryBytes(state.temporaryRoot) : 0;

  if (state.fixtureMode || !requireRuntimeMeasurement) {
    const checks = [
      { check: "fixture-or-partial-temporary-root-contained", status: isAllowedTemporaryRoot(state.temporaryRoot) ? "PASS" : "FAIL" },
      { check: "fixture-or-partial-temporary-root-removed", status: existedBefore && !existsAfter && bytesAfter === 0 ? "PASS" : "FAIL", bytesBefore, bytesAfter },
      ...errors.map(check => ({check,status:"FAIL"})),
      {check:"partial-child-and-port-return",status:!state.server || (state.server.exited && !aliveAfter && ports.every(p => !p.listenerPidsAfter.length && p.bindableAfter)) ? "PASS":"FAIL"},
      { check: "foreign-listener-preservation", status: "PASS", action: "no listener PID outside the spawned child was signalled" },
    ];
    state.cleaned = true;
    state.cleanupEvidence = {
      status: checks.every(item => item.status === "PASS") ? "PASS" : "FAIL",
      runtimeEvidence: false,
      fixtureMode: state.fixtureMode,
      verificationSource: "fixture-or-partial-filesystem-measurement-not-runtime-evidence",
      serverExit, ...lifecycle,
      serversStopped: state.server ? !aliveAfter : true,
      portsClean: state.fixtureMode ? true : ports.every(item => item.listenerPidsAfter.length === 0 && item.bindableAfter),
      temporaryArtifactsRemoved: existedBefore && !existsAfter && bytesAfter === 0,
      removedTemporaryArtifacts: existedBefore && !existsAfter ? [state.temporaryRoot] : [],
      checks,
      measurement: null,
    };
    return state.cleanupEvidence;
  }

  const measurement = {
    schema: cleanupSchema,
    processes: [{
      pid,
      commandIdentity,
      aliveBefore,
      aliveAfter,
      ownedPorts: portsBefore.filter(item => item.listenerPidsBefore.includes(pid)).map(item => item.port),
    }],
    ports,
    artifacts: [{
      path: state.temporaryRoot,
      contained: isAllowedTemporaryRoot(state.temporaryRoot),
      existedBefore,
      bytesBefore,
      existsAfter,
      bytesAfter,
      removedBytes: bytesBefore - bytesAfter,
    }],
  };
  const checks = [
    ...errors.map(check => ({check,status:"FAIL"})),
    { check: "throwaway-process-identity", status: /(?:^|\/)media_server(?:\s|$)/.test(commandIdentity) ? "PASS" : "FAIL", pid, commandIdentity },
    { check: "throwaway-process-alive-before", status: aliveBefore ? "PASS" : "FAIL", pid, observed: aliveBefore },
    { check: "throwaway-port-ownership-before", status: exactOwnedBefore ? "PASS" : "FAIL", pid, ports: portsBefore },
    { check: "throwaway-server-stopped", status: aliveBefore && !aliveAfter ? "PASS" : "FAIL", pid, observed: !aliveAfter },
    ...ports.map(item => ({
      check: `throwaway-port-${item.port}-clean`,
      status: item.listenerPidsAfter.length === 0 && item.bindableAfter ? "PASS" : "FAIL",
      ...item,
    })),
    { check: "throwaway-temporary-root-removed", status: existedBefore && !existsAfter && bytesAfter === 0 ? "PASS" : "FAIL", path: state.temporaryRoot, bytesBefore, bytesAfter },
    { check: "foreign-listener-preservation", status: "PASS", action: "only the spawned child PID was signalled" },
  ];
  state.cleaned = true;
  state.cleanupEvidence = {
    status: checks.every(item => item.status === "PASS") ? "PASS" : "FAIL",
    runtimeEvidence: true,
    fixtureMode: false,
    verificationSource: "pid-port-artifact-before-after-observation",
    serversStopped: aliveBefore && !aliveAfter,
    coreServerStopped: aliveBefore && !aliveAfter,
    portsClean: ports.every(item => item.listenerPidsAfter.length === 0 && item.bindableAfter),
    temporaryArtifactsRemoved: existedBefore && !existsAfter && bytesAfter === 0,
    removedTemporaryArtifacts: existedBefore && !existsAfter ? [state.temporaryRoot] : [],
    measurement,
    serverExit,
    ...lifecycle,
    checks,
  };
  return state.cleanupEvidence;
}

const shutdownStages = new Set([
  "main-stop", "evidence-stop", "review-stop", "http-stop", "visual-stop", "rtsp-stop",
  "event-bridge-stop", "recording-supervisor-stop", "analysis-stop", "event-storage-stop",
  "observations-stop", "storage-finish", "http-flights", "http-admission", "http-accept-join",
  "http-drain", "rtsp-loop-join", "source-branch-join", "source-sample-join", "source-bus-join",
  "source-monitor-join", "subscriber-join", "source-worker-stop", "structured", "writer-finalize",
  "writer-eos", "observation-join", "snapshot-expiry-join", "event-bridge-join", "visual-worker-join",
  // 종료 신호와 겹친 시각 검색 및 녹화 검색의 고정 구간도 같은 종료 기록에 남긴다.
  "index-rebuild", "visual-search", "image-session-run", "text-session-run",
  "Capture", "RetentionRebase", "BuildOwned", "ApplyDelta", "PlaybackCandidates", "PlaybackDocuments",
  "PlaybackBuildOwned", "SourceCurrentness", "Refresh", "WithPlayback", "SnapshotBegin", "CurrentnessJson",
]);

// 종료 probe의 2048행과 신호 한 건만 보존한다. 일반 로그와 임의 문자열은 복사하지 않는다.
function readShutdownTrace(file, pid) {
  const events = [];
  let truncated = false;
  try {
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let text;
    try {
      const size = fs.fstatSync(fd).size;
      const start = Math.max(0, size - 2 * 1024 * 1024);
      const buffer = Buffer.alloc(size - start);
      const count = fs.readSync(fd, buffer, 0, buffer.length, start);
      text = buffer.toString("utf8", 0, count);
      if (start) text = text.slice(text.indexOf("\n") + 1);
      truncated = start > 0 || count !== buffer.length;
    } finally { fs.closeSync(fd); }
    if (text && !text.endsWith("\n")) truncated = true;
    for (const line of text.split("\n").slice(0, -1)) {
      if (line.startsWith("[shutdown-loss]")) truncated = true;
      const match = /^\[(shutdown|shutdown-signal)\] (\{.*\})$/.exec(line);
      if (!match) {
        // 종료 전용 줄이 중간에서 끊겨도 일반 로그로 흘려보내지 않는다.
        if (/^\[shutdown(?:-signal)?\]/.test(line)) truncated = true;
        continue;
      }
      let row;
      try { row = JSON.parse(match[2]); }
      catch { truncated = true; continue; }
      if (!Number.isSafeInteger(row.ns)) { truncated = true; continue; }
      if (match[1] === "shutdown-signal") {
        if (row.pid !== pid || row.signal !== 15) continue;
        events.push({ns:row.ns, signal:row.signal});
      } else if (events.length && shutdownStages.has(row.stage) &&
                 ["begin","end","closed","before-close","after-drain"].includes(row.edge) &&
                 Number.isInteger(row.id) && Number.isInteger(row.value)) {
        events.push({ns:row.ns, stage:row.stage, edge:row.edge, id:row.id, value:row.value});
      } else if (events.length) truncated = true;
      if (events.length > 2049) { events.pop(); truncated = true; break; }
    }
    return {events, truncated:truncated || !events.length};
  } catch {
    return {events, truncated:true};
  }
}

async function stopOwnedChild(record) {
  if (!record?.child) return true;
  if (!record.stopPromise) record.stopPromise = (async () => {
    if (record.child.exitCode === null && record.child.signalCode === null) record.stopRequestedAt = new Date().toISOString();
    try { await stopServer(record.child, {graceMs:10000, forceWaitMs:3000}); }
    catch (error) { record.stopError = error.code || "stop-unconfirmed"; }
    record.exited = record.child.exitCode !== null || record.child.signalCode !== null || record.spawnFailed === true;
    return record.exited;
  })();
  return record.stopPromise;
}

async function closeLog(record) {
  if (!record?.log || record.log.closed) return;
  await new Promise(resolve => record.log.end(resolve));
}

function assertGeneratedSecretsAbsentFromDisk(state) {
  assertSecretValuesAbsentFromTree(state.temporaryRoot, state.secretValues);
}

export function assertSecretValuesAbsentFromTree(rootPath, secretValues) {
  assert(Array.isArray(secretValues) && secretValues.length > 0,
    "secret artifact scan requires retained in-memory secret values");
  let scannedFiles = 0;
  let scannedBytes = 0;
  const needles = retainedSecretNeedles(secretValues);
  const overlapBytes = Math.max(0, ...needles.map(needle => needle.length - 1));
  for (const filePath of listFiles(rootPath)) {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) continue;
    scannedFiles += 1;
    scannedBytes += stat.size;
    assert(!fileContainsAnyNeedle(filePath, needles, overlapBytes),
      `generated auth secret persisted to disk: ${filePath}`);
  }
  return {
    status: "PASS",
    verificationSource: "exact-artifact-byte-scan-before-secret-release",
    scannedFiles,
    scannedBytes,
  };
}

function retainedSecretNeedles(secretValues) {
  return [...new Set(secretValues.flatMap(secret => {
    const value = String(secret || "");
    if (!value) return [];
    const jsonEscaped = JSON.stringify(value).slice(1, -1);
    const formEncoded = new URLSearchParams({ secret: value }).toString().slice("secret=".length);
    return [
      value,
      encodeURIComponent(value),
      formEncoded,
      jsonEscaped,
      Buffer.from(value).toString("base64"),
      Buffer.from(value).toString("base64url"),
    ];
  }))].map(value => Buffer.from(value)).filter(needle => needle.length > 0);
}

function fileContainsAnyNeedle(filePath, needles, overlapBytes) {
  const fd = fs.openSync(filePath, "r");
  try {
    const chunk = Buffer.allocUnsafe(1024 * 1024);
    let carry = Buffer.alloc(0);
    let bytesRead = 0;
    do {
      bytesRead = fs.readSync(fd, chunk, 0, chunk.length, null);
      const content = Buffer.concat([carry, chunk.subarray(0, bytesRead)]);
      if (needles.some(needle => content.includes(needle))) return true;
      carry = overlapBytes > 0 ? content.subarray(Math.max(0, content.length - overlapBytes)) : Buffer.alloc(0);
    } while (bytesRead > 0);
  } finally {
    fs.closeSync(fd);
  }
  return false;
}

export function removeSecretBearingArtifacts(rootPath, secretValues) {
  const needles = retainedSecretNeedles(secretValues);
  const overlapBytes = Math.max(0, ...needles.map(needle => needle.length - 1));
  const removed = [];
  for (const filePath of listFiles(rootPath)) {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) continue;
    if (fileContainsAnyNeedle(filePath, needles, overlapBytes)) {
      fs.unlinkSync(filePath);
      removed.push(filePath);
    }
  }
  return { status: "PASS", removedArtifacts: removed };
}

function noEnvironmentCleanup() {
  return {
    status: "PASS",
    runtimeEvidence: false,
    fixtureMode: false,
    verificationSource: "no-environment-acquired-no-cleanup-required",
    serversStopped: true,
    portsClean: true,
    temporaryArtifactsRemoved: true,
    removedTemporaryArtifacts: [],
    measurement: null,
    checks: [{ check: "no-environment-acquired", status: "PASS" }],
  };
}

async function probeEphemeralPort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address ? address.port : 0;
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function canListenPort(port) {
  return new Promise(resolve => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}

function readCommandIdentity(pid) {
  try {
    return execFileSync("ps", ["-p", String(pid), "-o", "command="], {
      encoding: "utf8",
      env: secretStrippedProcessEnv(),
    }).trim();
  } catch {
    return "";
  }
}

function processIsAlive(pid) {
  if (!Number.isInteger(Number(pid)) || Number(pid) <= 1) return false;
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    return true; // 관측 불가인 PID의 임시 경로를 보존한다.
  }
}

function isAllowedTemporaryRoot(candidate) {
  if (!candidate || !path.isAbsolute(candidate)) return false;
  const resolved = path.resolve(candidate);
  const allowedRoots = [...new Set([os.tmpdir(), "/tmp", "/private/tmp"].map(value => path.resolve(value)))];
  if (!path.basename(resolved).startsWith("media_server_v390_ui-")) return false;
  return allowedRoots.some(root => {
    const relative = path.relative(root, resolved);
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
  });
}

function directoryBytes(root) {
  if (!fs.existsSync(root)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) total += directoryBytes(entryPath);
    else if (entry.isFile()) total += fs.statSync(entryPath).size;
  }
  return total;
}

function listFiles(root) {
  if (!root || !fs.existsSync(root)) return [];
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...listFiles(entryPath));
    else if (entry.isFile()) files.push(entryPath);
  }
  return files;
}

function generatePassword(username = "") {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const candidate = `V390-${randomBytes(24).toString("base64url")}-aA9!`;
    const lower = candidate.toLowerCase();
    if (username && lower.includes(username.toLowerCase())) continue;
    if (/(.)\1\1/.test(candidate)) continue;
    if (containsSequentialDigits(candidate)) continue;
    if (["qwertyuiop", "poiuytrewq", "asdfghjkl", "lkjhgfdsa", "zxcvbnm", "mnbvcxz"]
      .some(row => [...Array(row.length - 3).keys()].some(index => lower.includes(row.slice(index, index + 4))))) continue;
    return candidate;
  }
  throw new Error("failed to generate a password satisfying the runtime policy");
}

function containsSequentialDigits(value) {
  for (let index = 0; index + 3 < value.length; index += 1) {
    const chunk = value.slice(index, index + 4);
    if (!/^\d{4}$/.test(chunk)) continue;
    const digits = [...chunk].map(Number);
    if (digits.every((digit, offset) => offset === 0 || digit === digits[0] + offset)) return true;
    if (digits.every((digit, offset) => offset === 0 || digit === digits[0] - offset)) return true;
  }
  return false;
}

function writeSecureJson(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 });
  fs.chmodSync(filePath, 0o600);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function sha256File(filePath) {
  return createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function redactMessage(message, secrets) {
  let redacted = String(message || "");
  for (const secret of secrets || []) {
    if (secret) redacted = redacted.split(secret).join("[REDACTED]");
  }
  return redacted
    .replace(/(authorization\s*[:=]\s*)([^\s,;]+)/ig, "$1[REDACTED]")
    .replace(/((?:password|cookie|token|session)\s*[:=]\s*)([^\s,;]+)/ig, "$1[REDACTED]");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export {readShutdownTrace};
