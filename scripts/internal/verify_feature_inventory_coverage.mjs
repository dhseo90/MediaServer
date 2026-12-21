#!/usr/bin/env node
// 파일 용도: 모든 feature inventory ID가 verifier, 수동 UI 풀테스트, longrun gate, 제외 경계 중 하나에 연결되는지 검증한다.

import fs from "node:fs";
import {testV450ReleaseRegistration,validateV450ReleaseRegistration} from "./v450_release_checks.mjs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import { validateS05Registration } from "./v410_s05_inventory.mjs";
import {
  parseFeatureRows,
  loadImplementationManifest,
  validateImplementationManifest,
} from "./feature_implementation_manifest_lib.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Feature inventory coverage verification

Usage:
  ./server.sh verify-feature-inventory-coverage [options]

Options:
  --report <path>       Write a Markdown coverage report.
  --json-report <path>  Write a JSON coverage report.
  -h, --help            Show help.

Checks:
  - every feature ID has one exact implementation evidence manifest item
  - tracked source/UI/verifier anchors and dispatch commands exist
  - UI rows map to exact manual case IDs and product screen routes
  - 30/120-minute rows use the v3.9 canonical approval-only longrun runner
  - rows outside stability/30-minute/120-minute/UI are rejected
  - missing-ID and missing-anchor negative fixtures fail
`);
}

assertKnownOptions(rawArgs, ["report", "json-report", "v450-only", "h", "help"]);

if(rawArgs.includes("--v450-only")){testV450ReleaseRegistration(rootDir);process.exit(0);}
const args = parseArgs(rawArgs);
const inventory = readText("docs/project-feature-test-inventory.md");
const rows = parseFeatureRows(inventory);
const implementationManifest = loadImplementationManifest(rootDir);
const implementationValidation = validateImplementationManifest({
  rootDir,
  inventoryText: inventory,
  rows,
  manifest: implementationManifest,
});
const canonicalSourceSemanticClosureVerifiers = [
  "verify-v310-stabilization-release-readiness",
  "verify-v320-entry-baseline",
  "verify-v320-resolution-state-contract",
  "verify-v320-unified-ops-events-workspace",
  "verify-v320-evidence-quality-layer",
  "verify-v320-source-reliability-context",
  "verify-v320-ai-review-quality-context",
  "verify-v320-operator-resolution-flow",
  "verify-v320-action-readiness-checklist",
  "verify-v320-client-safe-resolution-digest",
  "verify-v320-resolution-search-metrics",
  "verify-v320-stabilization-release-readiness",
  "verify-v330-entry-baseline",
  "verify-v330-source-registry-snapshot-identity",
  "verify-v330-source-onboarding-quality-summary",
  "verify-v330-reliability-timeline-health-history",
  "verify-v330-incident-source-correlation-layer",
  "verify-v330-operator-recheck-recovery-queue",
  "verify-v330-client-safe-source-status-digest",
  "verify-v330-operator-runbook-reliability-handoff",
  "verify-v330-source-reliability-search-metrics",
  "verify-v330-ops-backup-recovery-source-handoff",
  "verify-v330-stabilization-release-readiness",
  "verify-v340-entry-baseline",
  "verify-v340-continuity-drill-contract",
  "verify-v340-recovery-candidate-package",
  "verify-v340-source-health-replay-drift-diff",
  "verify-v350-live-operations-graph-contract",
  "verify-v350-operations-command-plan-contract",
  "verify-v350-staged-change-plan-impact-preview",
  "verify-v360-simulation-input-contract",
  "verify-v360-command-plan-dry-run-simulator",
];
const checks = [];

check("V450 current ID/dispatch registration (not independent approval)",()=>validateV450ReleaseRegistration(rootDir));

check("S05 개별 동작 등록 exact 연결 (실행 증거 아님)", () => {
  validateS05Registration({ rootDir, inventoryText: inventory });
});

check("inventory row count is stable", () => {
  const declaredTotal = summaryCount(inventory, "전체 기능 항목");
  assert(rows.length === declaredTotal, `expected ${declaredTotal} feature rows, found ${rows.length}`);
  assert(new Set(rows.map(row => row.id)).size === rows.length, "duplicate feature ID exists");
});

check("inventory uses only the four approved test areas", () => {
  const allowedAreas = new Set(["안정화", "30분", "120분", "UI"]);
  for (const row of rows) {
    for (const area of splitAreas(row.area)) {
      assert(allowedAreas.has(area), `feature ${row.id} uses unsupported test area: ${area}`);
    }
  }
  const featureAreaText = rows.map(row => row.area).join("\n");
  for (const forbidden of ["필드 별도", "field 별도", "30분 조건부", "120분 조건부", "field-smoke-or-exclusion"]) {
    assert(!featureAreaText.includes(forbidden), `inventory must not contain unsupported test area wording: ${forbidden}`);
  }
});

check("coverage docs and server command are wired", () => {
  const docs = [
    readText("docs/project-feature-test-inventory.md"),
    readText("docs/stream-verification.md"),
  ].join("\n");
  const server = readText("server.sh");
for (const snippet of [
    "verify-feature-inventory-coverage",
    "verify-feature-implementation-evidence",
    "verify-ui-blocking-dialog-policy",
    "media-server.feature-inventory-coverage.v1",
    "media-server.feature-implementation-evidence.v2",
    "missing coverage target",
    "coverageStatus: covered/missing",
    "executionEvidenceStatus: not-execution-evidence",
    "누락 ID는 release gate에서 FAIL",
  ]) {
    assert(docs.includes(snippet), `docs missing coverage snippet: ${snippet}`);
  }
  assert(server.includes("verify-feature-inventory-coverage"), "server.sh missing coverage command");
  assert(server.includes("verify_feature_inventory_coverage.mjs"), "server.sh missing coverage script dispatch");
  assert(server.includes("verify-feature-implementation-evidence"), "server.sh missing implementation evidence command");
  assert(server.includes("verify-ui-blocking-dialog-policy"), "server.sh missing blocking dialog policy command");
  for (const command of canonicalSourceSemanticClosureVerifiers) {
    assert(server.includes(command), `server.sh missing canonical source semantic verifier: ${command}`);
  }
});

check("exact implementation evidence manifest is valid", () => {
  assert(implementationValidation.ok, implementationValidation.errors.slice(0, 5).join("; "));
  assert(implementationValidation.summary.manifestRows === rows.length, "manifest row count mismatch");
  assert(implementationValidation.summary.sourceEvidenceRows === rows.length, "source evidence coverage mismatch");
  assert(implementationValidation.summary.verifierEvidenceRows === rows.length, "verifier evidence coverage mismatch");
});

check("all feature IDs have exact coverage targets", () => {
  const report = buildCoverageReport(rows, implementationManifest);
  assert(report.summary.missing === 0, `missing coverage targets: ${report.summary.missing}`);
});

check("negative missing-ID fixture fails", () => {
  const original = implementationManifest.items;
  const first = original[0];
  const miswired = {...first, verifierEvidence:{...first.verifierEvidence, command:"verify-wrong-owner"}};
  for (const [items, expected] of [
    [original.filter(item => item.id !== "UI-019"), "manifest missing feature ID UI-019"],
    [[first, first, ...original.slice(2)], "manifest contains duplicate feature IDs"],
    [[miswired, ...original.slice(1)], first.id + " REVIEW4 verifier evidence compatibility binding drift"],
  ]) {
    const result = validateImplementationManifest({
      rootDir, inventoryText:inventory, rows, manifest:{...implementationManifest, items},
    });
    assert(!result.ok && result.errors.includes(expected), "negative fixture must identify " + expected);
    console.log(JSON.stringify({rejectedCoverage:result.errors.find(error=>error===expected)}));
  }
});

check("SAFE-200 canonical coverage wording truthfulness boundary", () => {
  const coverageReport = buildCoverageReport(rows, implementationManifest);
  const safe200BoundaryObserved = coverageReport.items.every((item) => ["covered", "missing"].includes(item.coverageStatus));
  const executionPassClaimed = coverageReport.items.some((item) => item.executionEvidenceStatus !== "not-execution-evidence");
  console.log(JSON.stringify({inventoryCheck:'SAFE-200',...coverageReport.summary,execution:executionPassClaimed}));
  assert(safe200BoundaryObserved && executionPassClaimed === false,
    "SAFE-200 coverageStatus covered missing must retain executionEvidenceStatus not-execution-evidence");
});

const report = buildCoverageReport(rows, implementationManifest);
if (args.report) writeText(args.report, renderMarkdown(report));
if (args.jsonReport) writeText(args.jsonReport, `${JSON.stringify(report, null, 2)}\n`);

let pass = 0;
let fail = 0;
for (const item of checks) {
  try {
    item.fn();
    pass += 1;
    console.log(`[pass] ${item.name}`);
  } catch (error) {
    fail += 1;
    console.log(`[fail] ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log("");
console.log("== Feature inventory coverage summary ==");
console.log(`- featureRows: ${report.summary.total}`);
console.log(`- covered: ${report.summary.covered}`);
console.log(`- missing: ${report.summary.missing}`);
console.log(`- pass: ${pass}`);
console.log(`- fail: ${fail}`);
if (fail > 0) process.exitCode = 1;

function parseArgs(argsList) {
  const parsed = {};
  for (let index = 0; index < argsList.length; index += 1) {
    const token = argsList[index];
    if (token.startsWith("--report=")) parsed.report = token.slice("--report=".length);
    else if (token === "--report") parsed.report = argsList[++index];
    else if (token.startsWith("--json-report=")) parsed.jsonReport = token.slice("--json-report=".length);
    else if (token === "--json-report") parsed.jsonReport = argsList[++index];
  }
  return parsed;
}

function buildCoverageReport(featureRows, manifest) {
  const manifestById = new Map((manifest.items || []).map(item => [item.id, item]));
  const items = featureRows.map(row => {
    const targets = coverageTargets(row, manifestById.get(row.id));
    return {
      id: row.id,
      feature: row.feature,
      area: row.area,
      targets,
      coverageStatus: targets.length > 0 ? "covered" : "missing",
      executionEvidenceStatus: "not-execution-evidence",
      reason: targets.length > 0 ? "" : "missing coverage target",
    };
  });
  for (const feature of implementationValidation.current || []) {
    const existing = items.find(item => item.id === feature.id);
    const item = existing || {id:feature.id};
    const targets = feature.definition.oracles.map(file => ({kind:'oracle',file}));
    const covered = feature.coverageComplete;
    Object.assign(item,{feature:feature.scope.scope,area:feature.definition.areas.join(', '),
      coverageStatus:covered?'covered':'missing',executionEvidenceStatus:'not-execution-evidence',
      reviewStatus:feature.reviewed?'approved':'pending',implementationStatus:feature.definition.implemented?'implemented':'planned',
      targets,reason:covered?'':'registered inputs unavailable'});
    if (!existing) items.push(item);
  }
  return {
    schema: "media-server.feature-inventory-coverage.v1",
    generatedAt: new Date().toISOString(),
    summary: {
      total: items.length,
      covered: items.filter(item => item.coverageStatus === "covered").length,
      missing: items.filter(item => item.coverageStatus === "missing").length,
    },
    items,
  };
}

function coverageTargets(row, item) {
  if (!item) return [];
  const semantic = item.semanticEvidence;
  if (item.status !== "semantic-reviewed" || item.review?.decision !== "approved" ||
      !semantic?.handler || !semantic?.actionHandler || !semantic?.stateOracle?.locator ||
      !semantic?.verifierAssertion ||
      (hasArea(row.area, "UI") && (!item.uiEvidence || !item.manualUiCaseId))) {
    return [];
  }
  const targets = [];
  targets.push({
    kind: "implementation",
    file: semantic.handler.file,
    anchor: semantic.handler.anchor,
    symbol: semantic.handler.symbol,
    semanticDigest: item.review.semanticDigest,
  });
  if (hasArea(row.area, "안정화")) {
    targets.push({
      kind: "stability",
      command: `./server.sh ${semantic.verifierAssertion.command}`,
      file: semantic.verifierAssertion.file,
      anchor: semantic.verifierAssertion.assertionAnchor,
      assertedSemanticDigest: semantic.verifierAssertion.assertedSemanticDigest,
    });
  }
  if (hasArea(row.area, "UI")) {
    targets.push({
      kind: "manual-ui-fulltest",
      screenRoute: semantic.controlSelector?.screenRoute || semantic.route?.value || item.uiEvidence.screenRoute,
      file: semantic.actionHandler.file,
      anchor: semantic.controlSelector?.value || semantic.actionHandler.anchor,
      actionSymbol: semantic.actionHandler.symbol,
      stateSymbol: semantic.stateOracle.locator.symbol,
      manualUiCaseId: item.manualUiCaseId,
    });
  }
  if (hasArea(row.area, "30분")) {
    targets.push({ kind: "30-minute", command: item.longrunEvidence.soak30, approval: "required" });
  }
  if (hasArea(row.area, "120분")) {
    targets.push({ kind: "120-minute", command: item.longrunEvidence.soak120, approval: "required" });
  }
  return targets;
}

function hasArea(area, token) {
  return splitAreas(area).includes(token);
}

function splitAreas(area) {
  return area.split(",").map(item => item.trim()).filter(Boolean);
}

function summaryCount(text, label) {
  const pattern = new RegExp(`^\\| ${escapeRegex(label)} \\| (\\d+) \\|$`, "m");
  const match = text.match(pattern);
  assert(match, `missing summary count for ${label}`);
  return Number(match[1]);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderMarkdown(report) {
  const lines = [
    "# Feature Inventory Coverage Report",
    "",
    `- schema: ${report.schema}`,
    `- generatedAt: ${report.generatedAt}`,
    `- total: ${report.summary.total}`,
    `- covered: ${report.summary.covered}`,
    `- missing: ${report.summary.missing}`,
    "",
    "| feature ID | feature | area | coverage status / execution evidence | targets | reason |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  for (const item of report.items) {
    const targets = item.targets.map(target => {
      const value = target.command || target.screenRoute || target.file || target.manualUiCaseId || "";
      const anchor = target.anchor ? `#${target.anchor}` : "";
      return `${target.kind}:${value}${anchor}`;
    }).join("<br>");
    lines.push(`| ${item.id} | ${escapeCell(item.feature)} | ${escapeCell(item.area)} | ${item.coverageStatus} / ${item.executionEvidenceStatus} | ${escapeCell(targets)} | ${escapeCell(item.reason)} |`);
  }
  return `${lines.join("\n")}\n`;
}

function escapeCell(value) {
  return String(value ?? "").replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function readText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function writeText(outputPath, content) {
  const resolved = path.resolve(rootDir, outputPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content);
}

function check(name, fn) {
  checks.push({ name, fn });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
