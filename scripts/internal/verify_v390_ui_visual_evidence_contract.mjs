#!/usr/bin/env node
// 파일 용도: 대표 route 10개×viewport/theme 8개와 /client/live 영상 증거의 positive/negative 계약을 검증한다.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import {
  browserMeasurementSchema,
  evaluateVisualArtifact,
  evaluateVisualMatrix,
  expandVisualMatrixPlan,
  validateVisualMatrixPlan,
  visualMatrixSchema,
} from "./v390_ui_visual_evidence.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const tempRoot = path.join(rootDir, ".tmp-v390-visual-contract");
const plan = readJson("test/fixtures/v390_ui_visual_matrix_plan.json");
const canonical = readJson("test/fixtures/ui_fulltest_case_manifest_policy_v4.json");
const native = readJson("test/fixtures/v390_ui_native_exact_cases.json");
const productCss = fs.readFileSync(path.join(rootDir, "src/ingress/product_ui_css.cpp"), "utf8");
const clientCss = fs.readFileSync(path.join(rootDir, "frontend/src/client-live/live-console.css"), "utf8");
const adapterSource = fs.readFileSync(path.join(rootDir, "scripts/internal/v390_ui_native_adapter.mjs"), "utf8");
const runnerSource = fs.readFileSync(path.join(rootDir, "scripts/internal/run_v390_ui_native_exact_cases.mjs"), "utf8");
const checks = [];
cleanup();
fs.mkdirSync(tempRoot, { recursive: true });
process.on("exit", cleanup);

check("대표 route plan은 canonical/native 10개 화면과 80개 조합에 결속된다", () => {
  const result = validateVisualMatrixPlan({ plan, canonical, native });
  assert(result.screenCount === 10, "representative screen count drift");
  assert(result.variantCount === 80, "visual variant count drift");
  assert(result.liveVariantCount === 8, "client/live variant count drift");
  assert(result.planSha256.length === 64, "plan digest missing");
});

check("light info chip token keeps WCAG small-text contrast above 4.5", () => {
  assert(productCss.includes("--color-info: #1d4ed8;"),
    "light info chip foreground is not the contrast-qualified source token");
  assert(productCss.includes("--color-info-bg: #dbeafe;"),
    "light info chip background token drifted");
});

check("light danger and disabled action tokens keep small-text contrast above 4.5", () => {
  const light = productCss.slice(0, productCss.indexOf('[data-theme="dark"]'));
  const token = name => light.match(new RegExp(`--${name}: (#[0-9a-f]{6});`, "i"))?.[1];
  const danger = token("color-danger");
  for (const background of ["#ffffff", token("color-danger-bg"), token("color-danger-weak-bg")]) {
    assert(danger && background && contrastRatio(danger, background) > 4.5,
      `light danger foreground is below the qualified contrast token: ${danger} on ${background}`);
  }
  // 기준 미달 색이 통과하지 않는지 같은 계산으로 확인한다.
  assert(contrastRatio("#e05a45", "#ffffff") < 4.5, "contrast calculation must reject a weak danger token");
  assert(productCss.includes("opacity: 1;") &&
    productCss.includes("background: var(--color-input-disabled-bg);") &&
    productCss.includes("color: var(--color-text-muted);"),
  "disabled action contrast is still produced by opacity blending");
});

check("primary hover, preview placeholder, and dark info tokens remain contrast-qualified", () => {
  assert(productCss.includes("--color-info: #63a8ff;"),
    "dark info token does not keep margin above the 4.5 contrast boundary");
  assert(productCss.includes(".button-primary:hover") &&
    productCss.includes("button.primary:hover") &&
    productCss.includes("background: var(--color-primary-hover);"),
  "primary hover can still combine on-primary text with a generic weak background");
  const previewRule = productCss.slice(
    productCss.indexOf(".ops-rule-preview-stage span"),
    productCss.indexOf(".ops-geometry-overlay"),
  );
  assert(previewRule.includes("color: var(--color-text);"),
    "preview placeholder still uses muted text on the dimmed media stage");
});

check("mobile live event feed does not clip fixture-owned digest cards", () => {
  // React에서는 제목 아래 목록이 스크롤을 소유하며 모바일 도크는 내용 높이만큼 늘어난다.
  function scrollableFeed(css) {
    const start = css.indexOf("@media (max-width: 860px)");
    const end = css.indexOf("@media", start + 1);
    const mobile = css.slice(start, end < 0 ? undefined : end);
    return start >= 0 &&
      /\.live-console-shell :is\(\.live-source-tree,\.live-dock-events-list\)\s*\{[^}]*overflow:\s*auto;/.test(css) &&
      /\.live-dock-event-feed\s*\{[^}]*grid-template-rows:\s*auto minmax\(0,\s*1fr\);/.test(css) &&
      /\.client-live-dock\s*\{[^}]*grid-template-rows:\s*auto auto;/.test(mobile) &&
      /\.live-dock-events-list\s*\{[^}]*max-height:\s*340px;/.test(mobile) &&
      !/\.live-dock-event(?:-feed|s-list)\s*\{[^}]*overflow(?:-y)?:\s*(?:hidden|clip);/.test(mobile);
  }
  assert(scrollableFeed(clientCss), "mobile live event feed must scroll without clipping");
  assert(!scrollableFeed(clientCss.replaceAll("overflow: auto;", "overflow: hidden;")),
    "a clipped event list must fail the mobile feed check");
});

check("malformed explicit regex는 browser 실행 전 digest-bound context로 거부된다", () => {
  const malformed = structuredClone(plan);
  malformed.liveVideoProbe.session.pathPattern = "[fixture-secret";
  let error = "";
  try { validateVisualMatrixPlan({ plan: malformed, canonical, native }); }
  catch (caught) { error = String(caught?.message || caught); }
  assert(error.includes("EXPLICIT_REGEX_COMPILE_INVALID") &&
    error.includes("case=CLIENT-019") &&
    error.includes("action=live-session-request") &&
    error.includes("phase=visual-plan-preflight") &&
    error.includes("callsite=v390_ui_visual_evidence:live-session-path") &&
    /patternDigest=[0-9a-f]{64}/.test(error) &&
    !error.includes("[fixture-secret"),
  `malformed explicit regex did not fail closed with safe context: ${error}`);
});

check("10 route×4 viewport×2 theme matrix만 exact PASS한다", () => {
  const probes = expandVisualMatrixPlan(plan).map((variant, index) => makeProbe(variant, index));
  const matrix = evaluateVisualMatrix(probes, { plan, canonical, native });
  assert(matrix.schema === visualMatrixSchema && matrix.status === "PASS", JSON.stringify(matrix));
  assert(matrix.requiredVariants.length === 80 && matrix.observedVariants.length === 80, "80-case matrix incomplete");
  assert(matrix.routeCount === 10 && matrix.liveVideoVariantCount === 8, "route/live counts drift");

  const missing = evaluateVisualMatrix(probes.slice(1), { plan, canonical, native });
  assert(missing.status === "FAIL" && missing.missingVariants.length === 1, "missing route variant passed");
  const duplicate = evaluateVisualMatrix([...probes, probes[0]], { plan, canonical, native });
  assert(duplicate.status === "FAIL" && duplicate.duplicateVariants.length === 1, "duplicate route variant passed");
});

check("case/route/role/target와 실제 적용 theme drift는 거부된다", () => {
  const variant = expandVisualMatrixPlan(plan)[0];
  const routeDrift = makeProbe(variant, 101, value => { value.route = "/ops/dashboard"; });
  assert(routeDrift.payload.failures.includes("screen-route-observation-mismatch"), "route drift passed");
  const themeDrift = makeProbe(variant, 102, value => { value.appliedTheme = variant.theme === "light" ? "dark" : "light"; });
  assert(themeDrift.payload.failures.includes("applied-theme-observation-mismatch"), "applied theme drift passed");
  const targetDrift = makeProbe(variant, 103, value => { value.target.selector = "body"; });
  assert(targetDrift.payload.failures.includes("target-selector-observation-mismatch"), "target selector drift passed");
  const roleDrift = makeProbe(variant, 104, value => { value.accountRole = "viewer"; });
  assert(roleDrift.payload.failures.includes("account-role-observation-mismatch"), "role drift passed");
});

check("빈 단색 PNG, clipping, 저대비, focus 누락은 계산된 FAIL이다", () => {
  const variant = expandVisualMatrixPlan(plan).find(item => item.screenId === "ops-home" && item.width === 390 && item.theme === "light");
  const blank = makeProbe(variant, 201, null, { blank: true });
  assert(blank.payload.failures.includes("blank-or-low-information-screenshot"), "blank screenshot passed");
  const clipping = makeProbe(variant, 202, value => { value.document.scrollWidth = 500; });
  assert(clipping.payload.failures.includes("horizontal-overflow"), "horizontal clipping passed");
  const contrast = makeProbe(variant, 203, value => {
    value.textSamples[0] = { foreground: "rgb(120, 120, 120)", background: "rgb(130, 130, 130)", fontSizePx: 14, fontWeight: "400" };
  });
  assert(contrast.payload.failures.includes("contrast-threshold-failed"), "low contrast passed");
  const focus = makeProbe(variant, 204, value => { value.focusSamples = []; });
  assert(focus.payload.failures.includes("focus-visible-missing"), "missing focus passed");
  const visuallyHidden = makeProbe(variant, 207, value => {
    value.textSamples = [{
      foreground: "rgb(120, 120, 120)",
      background: "rgb(130, 130, 130)",
      fontSizePx: 14,
      fontWeight: "400",
      rect: { left: 0, top: 0, right: 1, bottom: 1, width: 1, height: 1 },
    }, value.textSamples[0]];
  });
  assert(!visuallyHidden.payload.failures.includes("contrast-threshold-failed"),
    "screen-reader-only 1px text was treated as visible contrast evidence");
});

check("CSS Color 4 srgb 측정값은 contrast 계산과 browser background ownership에서 보존된다", () => {
  const variant = expandVisualMatrixPlan(plan).find(item =>
    item.screenId === "ops-home" && item.width === 390 && item.theme === "light");
  const srgb = makeProbe(variant, 208, value => {
    value.textSamples = [{
      foreground: "color(srgb 1 1 1)",
      background: "color(srgb 0 0.2 0.1)",
      fontSizePx: 14,
      fontWeight: "400",
    }];
  });
  assert(!srgb.payload.failures.includes("contrast-samples-missing") &&
    !srgb.payload.failures.includes("contrast-threshold-failed"),
  `opaque srgb contrast was not evaluated: ${srgb.payload.failures.join(",")}`);
  assert(adapterSource.includes("parseCssColorAlpha") &&
    adapterSource.includes("const srgb = value.match(/^color"),
  "browser measurement does not retain opaque color(srgb) background ownership");
});

check("viewport보다 큰 visible workspace는 교차를 요구하고 작은 control clipping은 거부한다", () => {
  const variant = expandVisualMatrixPlan(plan).find(item =>
    item.screenId === "client-live" && item.width === 390 && item.theme === "light");
  const workspace = makeProbe(variant, 205, value => {
    value.target.rect = { left: 8, top: 0, right: 382, bottom: 1600, width: 374, height: 1600 };
  });
  assert(!workspace.payload.failures.includes("target-clipped"),
    "visible oversized workspace was required to fit wholly inside the viewport");
  const clippedControl = makeProbe(variant, 206, value => {
    value.target.rect = { left: 8, top: 820, right: 382, bottom: 900, width: 374, height: 80 };
  });
  assert(clippedControl.payload.failures.includes("target-clipped"),
    "small clipped target control passed viewport containment");
});

check("client/live는 동일 tile의 VA session·live frame·contain·control 증거를 모든 8개 조합에서 요구한다", () => {
  const liveVariant = expandVisualMatrixPlan(plan).find(item => item.screenId === "client-live" && item.width === 390 && item.theme === "dark");
  const valid = makeProbe(liveVariant, 301);
  assert(valid.payload.status === "PASS", valid.payload.failures.join(","));
  const genericOverlay = makeProbe(liveVariant, 302, value => {
    value.liveVideo.mode.active = false;
    value.liveVideo.genericDomOverlays = [{ selector: "[data-testid=client-live-tile-info-overlay]", visible: true }];
  });
  assert(genericOverlay.payload.failures.includes("va-overlay-mode-not-active"), "generic overlay masquerade passed");
  const rawSession = makeProbe(liveVariant, 303, value => { value.liveVideo.session.requestBody.overlayMode = "raw"; });
  assert(rawSession.payload.failures.includes("va-overlay-session-request-mismatch"), "raw session passed");
  const stalled = makeProbe(liveVariant, 304, value => {
    value.liveVideo.playback.currentTimeAfter = value.liveVideo.playback.currentTimeBefore;
    value.liveVideo.playback.presentedFramesAfter = value.liveVideo.playback.presentedFramesBefore;
  });
  assert(stalled.payload.failures.includes("video-frame-progress-missing"), "stalled video passed");
  const cropped = makeProbe(liveVariant, 305, value => { value.liveVideo.rendering.objectFit = "cover"; });
  assert(cropped.payload.failures.includes("video-object-fit-mismatch"), "cropped video passed");
  const wrongTile = makeProbe(liveVariant, 306, value => { value.liveVideo.mode.tileIdentity = "tile-1:view-a"; });
  assert(wrongTile.payload.failures.includes("live-video-tile-identity-mismatch"), "mixed tile evidence passed");
  const clippedControl = makeProbe(liveVariant, 307, value => { value.liveVideo.controls[0].rect.right = liveVariant.width + 40; });
  assert(clippedControl.payload.failures.includes("live-video-controls-clipped"), "clipped controls passed");
  const wrongViewSession = makeProbe(liveVariant, 308, value => {
    value.liveVideo.session.requestPath = "/client/api/views/view-b/webrtc/session";
    value.liveVideo.session.answerPath = "/client/api/views/view-b/webrtc/session/session-a/answer";
  });
  assert(wrongViewSession.payload.failures.includes("va-overlay-session-view-mismatch"), "different-view session disguised as current tile passed");
  const wrongAnswerSession = makeProbe(liveVariant, 309, value => {
    value.liveVideo.session.answerPath = "/client/api/views/view-a/webrtc/session/session-b/answer";
  });
  assert(wrongAnswerSession.payload.failures.includes("va-overlay-session-id-mismatch"), "different answer session passed");
});

check("client/live visual probe owns session and answer requests with an explicit bounded action scope", () => {
  const start = runnerSource.indexOf("async function prepareLiveVisualProbe");
  const end = runnerSource.indexOf("async function cleanupLiveVisualProbe", start);
  const source = runnerSource.slice(start, end);
  assert(start >= 0 && end > start, "live visual probe implementation is missing");
  assert(source.includes("browser.attestInitialRouteSettling({") &&
    source.includes("browser.beginActionNavigationLedger({") &&
    source.includes("browser.beginRequestActionOwnership({") &&
    source.includes('phase: "primary-action"') &&
    source.includes("actionRequestEnvelopes:") &&
    source.includes("browser.waitForRequestActionResponses(") &&
    source.includes("browser.endRequestActionOwnership(") &&
    source.includes('phase: "independent-readback"') &&
    source.includes('ownershipMode: "not-applicable-live-visual-readback"'),
  "live visual session requests do not follow the canonical ownership lifecycle");
  assert(!source.includes('phase: "visual-matrix-live-session"'),
    "live visual probe still uses an unregistered ownership phase");
  assert(!source.includes("browser.setCorrelationId(correlationId)"),
    "live visual probe still relies on unowned global correlation injection");
});

check("client/live visual measurement closes the post-action ownership phase", () => {
  const start = runnerSource.indexOf("async function executeVisualMatrix");
  const end = runnerSource.indexOf("async function prepareLiveVisualProbe", start);
  const source = runnerSource.slice(start, end);
  assert(start >= 0 && end > start, "visual matrix implementation is missing");
  assert(source.includes("caseId: id") &&
    source.includes('navigationInvocationId: `${id}:navigation`'),
  "visual matrix browser bootstrap is not bound to a case-owned navigation invocation");
  assert(source.includes('phase: "post-action-observation"') &&
    source.includes('ownershipMode: "live-visual-measurement-complete"'),
  "live visual measurement does not attest post-action completion");
});

check("legacy 8-probe width/theme-only matrix는 80-probe current matrix를 대체하지 못한다", () => {
  const legacy = [320, 390, 760, 1180].flatMap((width, index) => ["light", "dark"].map((theme, themeIndex) => {
    const variant = { ...expandVisualMatrixPlan(plan)[0], width, theme };
    return makeProbe(variant, 400 + index * 2 + themeIndex);
  }));
  const result = evaluateVisualMatrix(legacy, { plan, canonical, native });
  assert(result.status === "FAIL" && result.missingVariants.length === 72, "legacy 8-probe matrix passed");
});

const failed = checks.filter(item => !item.ok);
for (const item of checks) console.log(`[${item.ok ? "pass" : "fail"}] ${item.name}${item.error ? `: ${item.error}` : ""}`);
console.log("\n== v3.9.0 representative visual matrix contract ==");
console.log(`- pass: ${checks.length - failed.length}`);
console.log(`- fail: ${failed.length}`);
console.log("- representativeScreens: 10");
console.log("- responsiveThemeVariants: 80");
console.log("- clientLiveVideoVariants: 8");
console.log("- actualBrowserUiFulltest: not-run-by-this-contract");
cleanup();
process.exit(failed.length === 0 ? 0 : 1);

function makeProbe(variant, seed, mutate = null, { blank = false } = {}) {
  const id = `visual-${variant.canonicalCaseId}-${variant.width}-${variant.theme}-${seed}`;
  const screenshotPath = path.join(tempRoot, `${id}.png`);
  fs.writeFileSync(screenshotPath, createPng(variant.width, variant.height, seed, blank));
  const measurement = makeMeasurement(variant);
  if (mutate) mutate(measurement);
  const payload = evaluateVisualArtifact({
    screenshotPath,
    measurement,
    caseId: id,
    correlationId: `corr-${id}`,
    expectedCase: variant,
    liveVideoSpec: variant.liveVideoRequired ? plan.liveVideoProbe : null,
  });
  return {
    id,
    canonicalCaseId: variant.canonicalCaseId,
    featureId: variant.featureId,
    screenId: variant.screenId,
    screenRoute: variant.screenRoute,
    role: variant.accountRole,
    width: variant.width,
    height: variant.height,
    theme: variant.theme,
    payload,
  };
}

function makeMeasurement(variant) {
  const targetRect = { left: 8, top: 8, right: variant.width - 8, bottom: 120, width: variant.width - 16, height: 112 };
  const measurement = {
    schema: browserMeasurementSchema,
    caseBinding: {
      canonicalCaseId: variant.canonicalCaseId,
      featureId: variant.featureId,
      screenId: variant.screenId,
      screenRoute: variant.screenRoute,
      accountRole: variant.accountRole,
      targetSelector: variant.targetSelector,
    },
    route: variant.screenRoute,
    accountRole: variant.accountRole,
    requestedTheme: variant.theme,
    appliedTheme: variant.theme,
    mediaTheme: variant.theme,
    viewport: { width: variant.width, height: variant.height, devicePixelRatio: 1 },
    document: { scrollWidth: variant.width, scrollHeight: variant.height, clientWidth: variant.width, clientHeight: variant.height },
    target: { selector: variant.targetSelector, visible: true, documentTarget: variant.targetSelector === "body", rect: targetRect },
    textSamples: [{ foreground: variant.theme === "dark" ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)", background: variant.theme === "dark" ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)", fontSizePx: 14, fontWeight: "400" }],
    focus: { applicable: true, focusableCount: 2 },
    focusSamples: [
      { index: 0, focusIdentity: "#a", tag: "button", id: "a", testId: "", visible: true, outlineStyle: "solid", outlineWidth: "2px", boxShadow: "none" },
      { index: 1, focusIdentity: "#b", tag: "a", id: "b", testId: "", visible: true, outlineStyle: "solid", outlineWidth: "2px", boxShadow: "none" }
    ],
    liveVideo: null,
  };
  if (variant.liveVideoRequired) measurement.liveVideo = makeLiveVideo(variant);
  return measurement;
}

function makeLiveVideo(variant) {
  const tileRect = { left: 8, top: 130, right: variant.width - 8, bottom: 730, width: variant.width - 16, height: 600 };
  const stageRect = { left: 8, top: 200, right: variant.width - 8, bottom: 650, width: variant.width - 16, height: 450 };
  const stageRatio = stageRect.width / stageRect.height;
  const contentWidth = stageRatio > 16 / 9 ? stageRect.height * 16 / 9 : stageRect.width;
  const contentHeight = stageRatio > 16 / 9 ? stageRect.height : stageRect.width * 9 / 16;
  const contentLeft = stageRect.left + (stageRect.width - contentWidth) / 2;
  const contentTop = stageRect.top + (stageRect.height - contentHeight) / 2;
  const contentRect = { left: contentLeft, top: contentTop, right: contentLeft + contentWidth, bottom: contentTop + contentHeight, width: contentWidth, height: contentHeight };
  const identity = "tile-0:view-a";
  return {
    tile: { selector: plan.liveVideoProbe.tileSelector, identity, viewId: "view-a", visible: true, rect: tileRect },
    stage: { selector: plan.liveVideoProbe.stageSelector, tileIdentity: identity, visible: true, rect: stageRect },
    video: { selector: plan.liveVideoProbe.videoSelector, tileIdentity: identity, visible: true, rect: stageRect },
    placeholder: { selector: plan.liveVideoProbe.placeholderSelector, tileIdentity: identity, hidden: true },
    modeControls: { selector: plan.liveVideoProbe.modeControlsSelector, tileIdentity: identity, visible: true },
    mode: { selector: plan.liveVideoProbe.modeSelector, tileIdentity: identity, active: true, value: "va-overlay" },
    session: {
      tileIdentity: identity,
      tileViewId: "view-a",
      requestViewId: "view-a",
      answerViewId: "view-a",
      correlationId: `visual-${variant.canonicalCaseId}-${variant.width}-${variant.theme}:live-session`,
      requestMethod: "POST",
      requestPath: "/client/api/views/view-a/webrtc/session",
      requestBody: { overlayMode: "va-overlay" },
      responseStatus: 200,
      sessionId: "session-a",
      responseSessionId: "session-a",
      answerSessionId: "session-a",
      offerReceived: true,
      answerMethod: "POST",
      answerPath: "/client/api/views/view-a/webrtc/session/session-a/answer",
      answerStatus: 200,
    },
    playback: {
      tileIdentity: identity,
      srcObject: true,
      liveVideoTracks: 1,
      readyState: 4,
      videoWidth: 1920,
      videoHeight: 1080,
      currentTimeBefore: 1,
      currentTimeAfter: 1.25,
      presentedFramesBefore: 10,
      presentedFramesAfter: 12,
    },
    rendering: { tileIdentity: identity, objectFit: "contain", stageRect, contentRect },
    controls: plan.liveVideoProbe.controlSelectors.map((selector, index) => ({
      selector,
      tileIdentity: identity,
      visible: true,
      rect: { left: 10 + index, top: 140, right: variant.width - 10, bottom: 190, width: variant.width - 20 - index, height: 50 },
    })),
    genericDomOverlays: [],
  };
}

function createPng(width, height, seed, blank) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rowBytes = width * 4 + 1;
  const rows = Buffer.alloc(height * rowBytes);
  for (let y = 0; y < height; y += 1) {
    rows[y * rowBytes] = 0;
    for (let x = 0; x < width; x += 1) {
      const offset = y * rowBytes + 1 + x * 4;
      const band = blank ? 0 : ((x >> 4) + (y >> 4) + seed) % 5;
      rows[offset] = blank ? 32 : 30 + band * 35;
      rows[offset + 1] = blank ? 32 : 20 + ((band + seed) % 5) * 40;
      rows[offset + 2] = blank ? 32 : 40 + ((band + y) % 5) * 30;
      rows[offset + 3] = 255;
    }
  }
  return Buffer.concat([signature, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const value = Buffer.alloc(data.length + 12);
  value.writeUInt32BE(data.length, 0);
  typeBytes.copy(value, 4);
  data.copy(value, 8);
  value.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), data.length + 8);
  return value;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// sRGB 불투명 색 두 개의 WCAG 명암비를 계산한다.
function contrastRatio(left, right) {
  const luminance = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
  const [high, low] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(rootDir, relativePath), "utf8"));
}

function check(name, fn) {
  try { fn(); checks.push({ name, ok: true }); }
  catch (error) { checks.push({ name, ok: false, error: error instanceof Error ? error.message : String(error) }); }
}

function cleanup() {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
