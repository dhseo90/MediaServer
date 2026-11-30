#!/usr/bin/env node
// 파일 용도: public 전환 전 secret, history, 추적 asset, 필수 문서 기준을 정적 검증한다.

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import {
  isDeniedArtifactPath,
  loadReviewedHistoricalAssets,
  scanTrackedTextFile,
} from "./public_repo_readiness_lib.mjs";

// Git·파일·JSON 오류에는 검사 대상 문자열이 들어갈 수 있다.
process.on("uncaughtException", () => {
  console.error("[fail] public readiness input or output unavailable");
  process.exit(1);
});

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = fs.realpathSync(path.resolve(scriptDir, "../.."));
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Public repo readiness verification

Usage:
  ./server.sh verify-public-repo-readiness [options]

Options:
  --policy <path>       public repo policy JSON입니다. 기본 config/public_repo_policy.json.
  --report <path>       Markdown 점검 리포트를 저장합니다.
  --max-history <n>     history secret scan 최대 commit 수입니다. 기본 500.
  --no-history          git history secret scan을 생략합니다.
  -h, --help            도움말 출력
`);
}

assertKnownOptions(rawArgs, ["policy", "report", "max-history", "no-history", "h", "help"],
  { redactInvalidArguments: true });

const args = parseArgs(rawArgs);
const policyPath = path.resolve(rootDir, args.policy || "config/public_repo_policy.json");
const policy = readJson(policyPath);
const reportPath = args.report ? path.resolve(rootDir, args.report) : "";
const includeHistory = args.noHistory !== true;
const maxHistory = Number(args.maxHistory || 500);

if (!Number.isSafeInteger(maxHistory) || maxHistory < 1) throw new Error();
let currentHits;
class PolicyFinding extends Error {
  constructor(count) { super("policy findings"); this.count = count; }
}

const checks = [];
const report = {
  schema: "media-server.public-repo-readiness-report.v1",
  generatedAt: new Date().toISOString(),
  policy: "public-repo-readiness",
  checks: [],
};

check("required public docs exist", () => {
  const missing = (policy.requiredDocs || []).filter((file) => !fs.existsSync(path.join(rootDir, file)));
  requireZero(missing.length);
  return { count: policy.requiredDocs.length };
});

check("tracked denied paths are absent", () => {
  const files = gitLsFiles();
  const denied = files.filter((file) => matchesAny(file, policy.deniedTrackedPathPatterns || []));
  requireZero(denied.length);
  return { trackedFiles: files.length };
});

check("tracked release artifacts are bounded", () => {
  const denied = gitLsFiles().filter((file) => isDeniedArtifactPath(file, policy));
  requireZero(denied.length);
  return { trackedArtifacts: gitLsFiles().filter((file) => file.startsWith("docs/release-artifacts/")).length };
});

check("tracked content has no personal or ephemeral paths", () => {
  const deniedIds = new Set((policy.deniedTrackedContentPatterns || []).map((item) => item.id));
  const hits = scanCurrentText().filter((hit) => deniedIds.has(hit.id));
  requireZero(hits.length);
  return { patterns: deniedIds.size };
});

check("tracked file sizes stay public-friendly", () => {
  const maxBytes = Number(policy.maxTrackedFileBytes || 25 * 1024 * 1024);
  const oversized = gitLsFiles().map((file) => {
    const full = path.join(rootDir, file);
    return { file, bytes: fs.lstatSync(full).size };
  }).filter((item) => item.bytes > maxBytes);
  requireZero(oversized.length);
  return { maxBytes };
});

check("tracked media assets are allowlisted", () => {
  const reviewed = loadReviewedHistoricalAssets(rootDir, policy);
  const media = gitLsFiles().filter((file) => /\.(mp4|mov|mkv|avi|onnx|jpg|jpeg|png)$/i.test(file));
  const unexpected = media.filter((file) => !matchesAny(file, policy.allowedTrackedAssetPatterns || []) && !reviewed.has(file));
  requireZero(unexpected.length);
  return { assetCount: media.length, reviewedHistoricalAssets: reviewed.size };
});

check("current tracked content has no high-confidence secrets", () => {
  const hits = scanCurrentSecrets();
  requireZero(hits.length);
  return { patterns: policy.secretPatterns.length };
});

check("git history has no high-confidence secrets", () => {
  if (!includeHistory) return { skipped: true };
  return scanHistorySecrets(maxHistory);
});

let pass = 0;
let fail = 0;
let skipped = 0;
for (const item of checks) {
  try {
    const detail = item.fn() || {};
    if (detail.skipped) {
      skipped += 1;
      report.checks.push({ name: item.name, status: "skipped", detail });
      console.log(`[skipped] ${item.name}`);
      continue;
    }
    pass += 1;
    report.checks.push({ name: item.name, status: "pass", detail });
    console.log(`[pass] ${item.name}`);
  } catch (error) {
    fail += 1;
    const message = error instanceof PolicyFinding ? (error.count === undefined ? "history match detected" : "policy findings: " + error.count) : "inspection incomplete";
    report.checks.push({ name: item.name, status: "fail", message });
    console.log(`[fail] ${item.name}: ${message}`);
  }
}

console.log("");
console.log("== Public repo readiness summary ==");
console.log(`- pass: ${pass}`);
console.log(`- fail: ${fail}`);
console.log(`- skipped: ${skipped}`);
console.log(`- history scan: ${includeHistory ? `enabled max=${maxHistory}` : "skipped"}`);
if (reportPath) writeText(reportPath, renderMarkdown(report));
if (fail > 0) process.exit(1);

function check(name, fn) {
  checks.push({ name, fn });
}

function requireZero(count) {
  if (count) throw new PolicyFinding(count);
}

function scanCurrentSecrets() {
  const secretIds = new Set((policy.secretPatterns || []).map((item) => item.id));
  return scanCurrentText()
    .filter((hit) => secretIds.has(hit.id));
}

function scanCurrentText() {
  if (currentHits) return currentHits;
  const hits = [];
  for (const file of gitLsFiles()) {
    const full = path.join(rootDir, file);
    if (!fs.lstatSync(full).isFile() || fs.realpathSync(full) !== full) throw new Error();
    hits.push(...scanTrackedTextFile(full, file, policy));
  }
  currentHits = hits;
  return hits;
}

function scanHistorySecrets(maxCommits) {
  const regex = (policy.secretPatterns || []).map((item) => `(${item.pattern})`).join("|");
  if (!regex) throw new Error();
  const revs = runGit(["rev-list", "--max-count=" + maxCommits, "--all"]).stdout.trim().split(/\n/).filter(Boolean);
  if (!revs.length || revs.some(rev => !/^[0-9a-f]{40,64}$/.test(rev))) throw new Error();
  const shallow = runGit(["rev-parse", "--is-shallow-repository"]).stdout.trim();
  if (!["true", "false"].includes(shallow)) throw new Error();
  const result = runGit(["grep", "--quiet", "-I", "-E", regex, ...revs, "--", "."], { allowExitOne: true });
  if (result.status === 0) throw new PolicyFinding();
  return { commitsScanned: revs.length, maxHistory: maxCommits, shallow: shallow === "true" };
}

function gitLsFiles() {
  return runGit(["ls-files", "-z"]).stdout.split("\0").filter(Boolean);
}

function matchesAny(file, patterns) {
  return patterns.some((pattern) => new RegExp(pattern).test(file));
}

function readJson(filePath) {
  if (!fs.existsSync(filePath)) throw new Error(`file not found: ${filePath}`);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function runGit(argsForGit, options = {}) {
  const result = spawnSync("git", argsForGit, {
    cwd: rootDir,
    encoding: "utf8",
    maxBuffer: options.maxBuffer || 2 * 1024 * 1024,
  });
  if (result.error || result.stderr?.trim()) throw new Error();
  if (result.status !== 0 && !(options.allowExitOne && result.status === 1)) {
    throw new Error();
  }
  return { stdout: result.stdout || "", stderr: result.stderr || "", status: result.status };
}

function renderMarkdown(payload) {
  const lines = [
    "# Public Repo Readiness Report",
    "",
    `- schema: ${payload.schema}`,
    `- generatedAt: ${payload.generatedAt}`,
    `- policy: ${payload.policy}`,
    "",
    "| 결과 | 검사 | 상세 |",
    "| --- | --- | --- |",
  ];
  for (const item of payload.checks) {
    const detail = item.message || JSON.stringify(item.detail || {});
    lines.push(`| ${item.status.toUpperCase()} | ${cell(item.name)} | ${cell(detail)} |`);
  }
  return `${lines.join("\n")}\n`;
}

function writeText(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, "utf8");
}

function cell(value) {
  return String(value || "-").replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--no-history") {
      parsed.noHistory = true;
      continue;
    }
    const option = /^--(policy|report|max-history)(?:=(.+))?$/.exec(token);
    if (!option) throw new Error();
    const value = option[2] ?? argv[++index];
    if (!value || value.startsWith("--")) throw new Error();
    parsed[toCamel(option[1])] = value;
  }
  return parsed;
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_match, chr) => chr.toUpperCase());
}
