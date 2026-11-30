#!/usr/bin/env node
// 파일 용도: LGPL/GPL 계열 runtime을 포함하는 배포 전 source offer 준비 항목을 Markdown으로 정리한다.

import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Third-party source offer checklist writer

Usage:
  ./server.sh source-offer-checklist [options]

Options:
  --inventory <path>             third-party attribution inventory JSON입니다. 기본 config/third_party_attribution.json.
  --bundle-policy-report <path>  공식 배포 정책의 v2 검사 보고서입니다. 생략하면 미판정 양식을 생성합니다.
  --output <path>                생성할 Markdown 파일입니다. 기본 /tmp/media_server_source_offer_checklist.md.
  --stable                       generatedAt을 고정해 CI diff를 안정화합니다.
  -h, --help                     도움말 출력
`);
}
assertKnownOptions(rawArgs, [
  "inventory",
  "bundle-policy-report",
  "output",
  "stable",
  "h",
  "help",
]);

const args = parseArgs(rawArgs);
const inventoryPath = path.resolve(rootDir, args.inventory || "config/third_party_attribution.json");
const outputPath = path.resolve(rootDir, args.output || "/tmp/media_server_source_offer_checklist.md");
const supplied = Object.hasOwn(args, "bundlePolicyReport");
const reportPath = supplied ? path.resolve(rootDir, args.bundlePolicyReport) : "";
const inventory = readJson(inventoryPath);
let report;
let status = "template-only";
if (supplied) {
  try {
    report = readJson(reportPath);
    status = releaseStatus(report);
  } catch (error) {
    console.error("[invalid-report]", error.message);
    status = "invalid-report";
  }
}
const generatedAt = args.stable ? "stable" : new Date().toISOString();

const checklist = buildChecklist({ inventoryPath, inventory, reportPath, report, generatedAt });
writeText(outputPath, checklist);
const qualified = status === "default-bundle-no-runtime-hit";
if (supplied && !qualified) process.exitCode = 1;
console.log(`[${qualified ? "pass" : status}] source offer checklist written: ${path.relative(rootDir, outputPath) || outputPath}`);

function buildChecklist({ inventoryPath: sourceInventoryPath, inventory: inventoryPayload, reportPath: sourceReportPath, report: bundleReport, generatedAt: snapshotTime }) {
  const riskyDeps = (inventoryPayload.dependencies || []).filter(isSourceOfferRelevant);
  const hits = Array.isArray(bundleReport?.hits) ? bundleReport.hits.filter(hit => hit && typeof hit === "object") : [];
  const lines = [
    "# Third-party Source Offer Checklist",
    "",
    "<!-- 이 파일은 ./server.sh source-offer-checklist 명령으로 생성합니다. -->",
    "",
    `- schema: media-server.source-offer-checklist.v1`,
    `- generatedAt: ${snapshotTime}`,
    `- status: ${status}`,
    `- inventory: ${relativePath(sourceInventoryPath)}`,
    `- bundlePolicyReport: ${sourceReportPath ? relativePath(sourceReportPath) : "(not provided)"}`,
    "",
    "기본 소스 배포에는 MPL-2.0 Rust 소스와 upstream 패치가 포함됩니다. 실행 파일을 제공할 때에는 포함된 구성별 대응 소스와 고지 전달 방법을 확인합니다.",
    "FFmpeg, libav*, x264/x265, GStreamer GPL-risk plugin, LGPL runtime library를 bundle/container/offline package에 포함하는 배포에서는 아래 항목을 추가로 확인합니다.",
    "",
    "## Release Gate",
    "",
    "- [ ] `./server.sh verify-bundle-policy --bundle-dir <release_bundle_dir> --json-output /tmp/media_server_bundle_policy.json` 결과를 보관했습니다.",
    "- [ ] 포함된 binary와 정확히 대응되는 upstream source URL, tag, package version을 기록했습니다.",
    "- [ ] configure/build flag, patch/diff, local rebuild 절차를 보관했습니다.",
    "- [ ] license text, NOTICE, attribution, source offer 문구를 bundle과 release note에 포함했습니다.",
    "- [ ] LGPL/GPL과 충돌하는 EULA 문구가 없는지 확인했습니다.",
    "- [ ] container image 또는 offline package라면 image/rootfs 파일 목록과 checksum manifest를 보관했습니다.",
    "",
    "## Bundle Policy Hits",
    "",
    "| 결과 | Rule | 종류 | 파일 | 상세 | 사유 |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  if (status !== "default-bundle-no-runtime-hit") lines.push(`| ${status} | - | - | - | - | 출시용 무적중 판정이 없습니다. |`);
  if (status === "default-bundle-no-runtime-hit") {
    lines.push("| PASS | - | - | - | - | 기본 bundle policy 위반 후보가 없습니다. |");
  } else {
    for (const hit of hits) {
      lines.push(`| REVIEW | ${cell(hit.ruleId)} | ${cell(hit.kind)} | ${cell(hit.file)} | ${cell(hit.line || "-")} | ${cell(hit.reason)} |`);
    }
  }
  lines.push(
    "",
    "## Source Offer 대상 후보",
    "",
    "| 구성요소 | License | 배포 형태 | Source | 확인 기준 |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const dep of riskyDeps) {
    lines.push([
      `| ${cell(dep.name || dep.id)}`,
      cell(dep.license || "-"),
      cell(dep.distribution || "-"),
      cell(dep.source || "-"),
      `${cell(dep.bundlePolicy || dep.versionPolicy || "-")} |`,
    ].join(" | "));
  }
  if (riskyDeps.length === 0) {
    lines.push("| - | - | - | - | inventory에 source offer 대상 후보가 없습니다. |");
  }
  return `${lines.join("\n")}\n`;
}

// 발행자가 기록한 완결성, 개별 판독 결과, 집계와 최종 상태가 서로 맞아야 한다.
function releaseStatus(value) {
  const count = n => Number.isSafeInteger(n) && n >= 0;
  const policy = fs.readFileSync(path.join(rootDir, "config/bundle_distribution_policy.json"));
  if (value?.policySha256 !== createHash("sha256").update(policy).digest("hex") || value?.schema !== "media-server.bundle-policy-report.v2" ||
      typeof value.policy !== "string" || !value.policy || typeof value.bundleDir !== "string" || !value.bundleDir ||
      !Number.isFinite(Date.parse(value.generatedAt)) || typeof value.complete !== "boolean" ||
      typeof value.scanLinkedLibraries !== "boolean" || typeof value.allowRiskyRuntime !== "boolean" ||
      !count(value.filesScanned) || !count(value.binaryCount) || value.binaryCount > value.filesScanned ||
      !Array.isArray(value.inspections) || value.inspections.length !== value.binaryCount ||
      !Array.isArray(value.hits) || !count(value.pathHitCount) || !count(value.linkedHitCount)) return "invalid-report";
  const inspected = new Set();
  for (const item of value.inspections) {
    if (!item?.file || typeof item.file !== "string" || inspected.has(item.file) ||
        !["ok", "unsupported", "error"].includes(item.status) ||
        (item.status === "ok" && !["ELF", "Mach-O"].includes(item.format))) return "invalid-report";
    inspected.add(item.file);
  }
  if (value.hits.some(hit => !hit?.ruleId || !hit.file || !["path", "linked"].includes(hit.kind) ||
      (hit.kind === "linked" && (!hit.line || !inspected.has(hit.file))))) return "invalid-report";
  if (value.pathHitCount !== value.hits.filter(hit => hit.kind === "path").length ||
      value.linkedHitCount !== value.hits.length - value.pathHitCount) return "invalid-report";
  const complete = value.filesScanned > 0 && value.scanLinkedLibraries && value.inspections.every(item => item.status === "ok");
  const expected = !complete ? "incomplete" : value.hits.length ? (value.allowRiskyRuntime ? "warn" : "fail") : "pass";
  if (value.complete !== complete || value.status !== expected) return "invalid-report";
  if (!complete) return "incomplete";
  return value.hits.length ? "requires-license-review" : "default-bundle-no-runtime-hit";
}

function isSourceOfferRelevant(dep) {
  const text = [
    dep.license,
    dep.bundlePolicy,
    dep.distribution,
    dep.usage,
  ].join(" ").toLowerCase();
  return /(mpl|gpl|lgpl|ffmpeg|libav|x264|x265|runtime|plugin)/.test(text);
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`file not found: ${filePath}`);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeText(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, "utf8");
}

function relativePath(filePath) {
  return path.relative(rootDir, filePath).replaceAll(path.sep, "/") || ".";
}

function cell(value) {
  return String(value || "-").replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const raw = token.slice(2);
    const eq = raw.indexOf("=");
    if (eq >= 0) {
      parsed[toCamel(raw.slice(0, eq))] = raw.slice(eq + 1);
      continue;
    }
    if (raw === "stable") {
      parsed.stable = true;
      continue;
    }
    const next = argv[index + 1];
    if (next && !next.startsWith("--")) {
      parsed[toCamel(raw)] = next;
      index += 1;
    } else {
      parsed[toCamel(raw)] = "1";
    }
  }
  return parsed;
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_match, chr) => chr.toUpperCase());
}
