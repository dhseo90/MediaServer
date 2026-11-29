#!/usr/bin/env node
// 파일 용도: 배포 bundle 안에 기본 정책상 제외해야 하는 FFmpeg/GStreamer GPL-risk runtime 바이너리가 포함됐는지 검사한다.

import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`Bundle distribution policy verification

Usage:
  ./server.sh verify-bundle-policy [options]

Options:
  --bundle-dir <path>       검사할 bundle/root 디렉터리입니다. 기본은 현재 저장소입니다.
  --policy <path>           bundle distribution policy JSON입니다. 기본 config/bundle_distribution_policy.json.
  --output <path>           Markdown 리포트를 저장합니다.
  --json-output <path>      JSON 리포트를 저장합니다.
  --allow-risky-runtime     발견 항목을 실패가 아니라 경고로만 보고합니다.
  --scan-linked-libs        Mach-O/ELF의 동적 의존성을 판독합니다. PE는 미지원으로 보고합니다.
  --no-scan-linked-libs     링크 판독을 생략하고 incomplete 및 실패 코드를 반환합니다.
  -h, --help                도움말 출력
`);
}
assertKnownOptions(rawArgs, [
  "bundle-dir",
  "policy",
  "output",
  "json-output",
  "allow-risky-runtime",
  "scan-linked-libs",
  "no-scan-linked-libs",
  "h",
  "help",
]);

const args = parseArgs(rawArgs);
const policyPath = path.resolve(rootDir, args.policy || "config/bundle_distribution_policy.json");
const policyBytes = fs.readFileSync(policyPath);
const policy = readPolicy(policyBytes);
const bundleDir = path.resolve(rootDir, args.bundleDir || ".");
const scanLinkedLibraries = args.noScanLinkedLibs !== true;
const allowRiskyRuntime = args.allowRiskyRuntime === true;
const outputPath = args.output ? path.resolve(rootDir, args.output) : "";
const jsonOutputPath = args.jsonOutput ? path.resolve(rootDir, args.jsonOutput) : "";

if (!fs.existsSync(bundleDir) || !fs.statSync(bundleDir).isDirectory()) {
  fail(`bundle directory not found: ${path.relative(rootDir, bundleDir)}`);
}

const rules = compileRules(policy.rules || []);
const files = walkBundle(bundleDir, policy);
const pathHits = [];
const linkedHits = [];
const inspections = [];

for (const file of files) {
  const relative = toBundleRelative(bundleDir, file);
  const normalized = normalizePath(relative);
  for (const rule of rules) {
    if (rule.pathPatterns.some((pattern) => pattern.test(normalized))) {
        pathHits.push(hitPayload({ rule, file: relative, kind: "path" }));
    }
  }
  if (scanLinkedLibraries) {
    let linked;
    try {
      linked = inspectLinkedLibraries(file, bundleDir);
    } catch (error) {
      linked = { status: "error", detail: error.message, lines: [] };
    }
    if (!linked) continue;
    const { lines, ...inspection } = linked;
    inspections.push({ file: relative, ...inspection });
    for (const line of lines) {
      const normalizedLine = normalizePath(line);
      for (const rule of rules) {
        if (rule.linkedPatterns.some((pattern) => pattern.test(normalizedLine))) {
          linkedHits.push(hitPayload({ rule, file: relative, kind: "linked", line }));
        }
      }
    }
  }
}

const allHits = [...pathHits, ...linkedHits];
const complete = scanLinkedLibraries && files.length > 0 && inspections.every(item => item.status === "ok");
const status = !complete ? "incomplete" : allHits.length ? (allowRiskyRuntime ? "warn" : "fail") : "pass";
const report = buildReport({ policyPath, bundleDir, files, pathHits, linkedHits, allHits, status });
writeReports(report);
printReport(report);

if (!complete || (allHits.length > 0 && !allowRiskyRuntime)) {
  process.exit(1);
}

function buildReport({ policyPath: reportPolicyPath, bundleDir: reportBundleDir, files: reportFiles, pathHits: reportPathHits, linkedHits: reportLinkedHits, allHits: reportAllHits, status: reportStatus }) {
  return {
    schema: "media-server.bundle-policy-report.v2",
    generatedAt: new Date().toISOString(),
    status: reportStatus,
    allowRiskyRuntime,
    scanLinkedLibraries,
    complete,
    inspections,
    binaryCount: inspections.length,
    policySha256: createHash("sha256").update(policyBytes).digest("hex"),
    policy: path.relative(rootDir, reportPolicyPath).replaceAll(path.sep, "/"),
    bundleDir: path.relative(rootDir, reportBundleDir).replaceAll(path.sep, "/") || ".",
    filesScanned: reportFiles.length,
    pathHitCount: reportPathHits.length,
    linkedHitCount: reportLinkedHits.length,
    hits: reportAllHits,
  };
}

function printReport(report) {
  console.log("");
  console.log("== Bundle distribution policy summary ==");
  console.log(`- policy: ${report.policy}`);
  console.log(`- bundleDir: ${report.bundleDir}`);
  console.log(`- files scanned: ${report.filesScanned}`);
  console.log(`- path hits: ${report.pathHitCount}`);
  console.log(`- linked hits: ${report.linkedHitCount}`);
  for (const hit of report.hits) {
    const prefix = report.allowRiskyRuntime ? "warn" : "fail";
    const detail = hit.kind === "linked" ? `${hit.file} -> ${hit.line}` : hit.file;
    console.log(`[${prefix}] ${hit.ruleId}: ${detail}`);
    console.log(`       ${hit.reason}`);
  }
  for (const item of inspections.filter(item => item.status !== "ok")) console.error("[incomplete]", item.file, item.detail);
  if (!complete) {
    console.error("[incomplete] 필수 파일 또는 동적 링크 검사를 완료하지 못했습니다.");
  } else if (report.hits.length > 0 && !report.allowRiskyRuntime) {
    console.log("");
    console.log("[결론] 기본 bundle 정책을 위반하는 runtime 후보가 있습니다.");
    console.log("       의도적으로 포함하는 배포라면 --allow-risky-runtime과 별도 license 검토 기록을 사용하세요.");
  } else if (report.hits.length > 0) {
    console.log("[결론] risky runtime 후보가 있지만 allow 옵션으로 경고 처리했습니다.");
  } else {
    console.log("[결론] 기본 bundle 정책 위반 항목이 없습니다.");
  }
}

function writeReports(report) {
  if (outputPath) writeText(outputPath, renderMarkdown(report));
  if (jsonOutputPath) writeText(jsonOutputPath, `${JSON.stringify(report, null, 2)}\n`);
}

function renderMarkdown(report) {
  const lines = [
    "# Bundle Distribution Policy Report",
    "",
    `- schema: ${report.schema}`,
    `- generatedAt: ${report.generatedAt}`,
    `- status: ${report.status}`,
    `- policy: ${report.policy}`,
    `- bundleDir: ${report.bundleDir}`,
    `- filesScanned: ${report.filesScanned}`,
    `- pathHits: ${report.pathHitCount}`,
    `- linkedHits: ${report.linkedHitCount}`,
    `- allowRiskyRuntime: ${report.allowRiskyRuntime}`,
    `- scanLinkedLibraries: ${report.scanLinkedLibraries}`,
    "",
    "| 결과 | Rule | 종류 | 파일 | 상세 | 사유 |",
    "| --- | --- | --- | --- | --- | --- |",
  ];
  if (!report.complete) lines.push("| INCOMPLETE | - | - | - | - | 필수 검사가 불완전합니다. |");
  if (report.status === "pass") {
    lines.push("| PASS | - | - | - | - | 기본 bundle 정책 위반 항목이 없습니다. |");
  } else {
    const verdict = report.allowRiskyRuntime ? "WARN" : "FAIL";
    for (const hit of report.hits) {
      lines.push(`| ${verdict} | ${cell(hit.ruleId)} | ${cell(hit.kind)} | ${cell(hit.file)} | ${cell(hit.line || "-")} | ${cell(hit.reason)} |`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function hitPayload({ rule, file, kind, line = "" }) {
  return {
    ruleId: rule.id,
    title: rule.title || rule.id,
    severity: rule.severity || "block",
    kind,
    file,
    line,
    reason: rule.reason || "",
  };
}

function readPolicy(bytes) {
  const payload = JSON.parse(bytes.toString("utf8"));
  if (payload.schema !== "media-server.bundle-distribution-policy.v1" || !Array.isArray(payload.rules) ||
      !payload.rules.length || payload.rules.some(rule => !rule.id || !Array.isArray(rule.pathPatterns) ||
        !Array.isArray(rule.linkedPatterns) || !rule.pathPatterns.length && !rule.linkedPatterns.length)) {
    throw new Error("invalid bundle distribution policy");
  }
  return payload;
}

function compileRules(rawRules) {
  return rawRules.map((rule) => ({
    ...rule,
    pathPatterns: (rule.pathPatterns || []).map((pattern) => new RegExp(pattern, "i")),
    linkedPatterns: (rule.linkedPatterns || []).map((pattern) => new RegExp(pattern, "i")),
  }));
}

function walkBundle(dir, policyPayload) {
  const result = [];
  const sourceTreeMode = path.resolve(dir) === rootDir;
  const sourceTreeExcludes = sourceTreeMode ? (policyPayload.sourceTreeExcludes || []) : [];
  const alwaysExcludeNames = new Set(policyPayload.alwaysExcludeNames || []);
  walk(dir);
  return result;

  function walk(currentDir) {
    for (const name of fs.readdirSync(currentDir)) {
      if (alwaysExcludeNames.has(name)) continue;
      const current = path.join(currentDir, name);
      const relative = normalizePath(path.relative(dir, current));
      if (sourceTreeExcludes.some((prefix) => relative === prefix || relative.startsWith(`${prefix}/`))) continue;
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) {
        result.push(current);
        continue;
      }
      if (stat.isDirectory()) {
        walk(current);
      } else {
        result.push(current);
      }
    }
  }
}

// 실행 파일을 시작하지 않고 형식에 맞는 도구로 링크 표를 읽는다. 판독 실패는 무적중과 구분한다.
function inspectLinkedLibraries(filePath, bundleRoot) {
  const target = fs.realpathSync(filePath);
  const relative = path.relative(fs.realpathSync(bundleRoot), target);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw new Error("target outside bundle");
  const stat = fs.statSync(target);
  if (!stat.isFile()) throw new Error("expected regular file");
  const fd = fs.openSync(target, "r");
  const header = Buffer.alloc(64);
  let length;
  try { length = fs.readSync(fd, header, 0, header.length, 0); } finally { fs.closeSync(fd); }
  const magic = header.subarray(0, 4).toString("hex");
  let command, options, format;
  if (magic === "7f454c46") {
    format = "ELF";
    command = "readelf";
    options = ["--wide", "--file-header", "--dynamic", target];
  } else if (["feedface","cefaedfe","feedfacf","cffaedfe","cafebabe","bebafeca","cafebabf","bfbafeca"].includes(magic)) {
    format = "Mach-O";
    command = "otool";
    options = ["-arch", "all", "-l", target];
  } else if (magic.startsWith("4d5a")) {
    return { status: "unsupported", detail: "PE import inspection unavailable", lines: [] };
  } else {
    if (/\.(?:dylib|dll|exe|so(?:\.\d+)*)$/i.test(filePath)) throw new Error("unrecognized library or executable header");
    if ((stat.mode & 0o111) && header.subarray(0, length).includes(0)) return { status: "unsupported", detail: "unknown executable format", lines: [] };
    return null;
  }
  const result = spawnSync(command, options, {
    encoding: "utf8", timeout: 5000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" },
  });
  if (result.error || result.status !== 0 || result.stderr.trim()) {
    throw new Error(result.error?.message || result.stderr.trim() || command + " exit " + result.status);
  }
  const output = result.stdout;
  if (format === "ELF") {
    if (!output.includes("ELF Header:") || !/Dynamic section at offset|There is no dynamic section/.test(output)) throw new Error("incomplete readelf output");
    const entries = output.split("\n").filter(line => /\((NEEDED|FILTER|AUXILIARY)\)/.test(line));
    const lines = entries.map(line => {
      const name = line.match(/\[([^\]]+)\]/);
      if (!name) throw new Error("unreadable ELF dependency");
      return name[1];
    });
    return { format, status: "ok", lines };
  }
  if (!/^Load command \d+/m.test(output)) throw new Error("missing Mach-O load commands");
  const loads = output.split(/^Load command \d+$/m).filter(block => /^\s*cmd LC_(?:LOAD(?:_WEAK|_UPWARD)?_DYLIB|REEXPORT_DYLIB|LAZY_LOAD_DYLIB)\s*$/m.test(block));
  const lines = loads.map(block => {
    const name = block.match(/^\s*name (.+) \(offset \d+\)$/m);
    if (!name) throw new Error("unreadable Mach-O dependency");
    return name[1];
  });
  return { format, status: "ok", lines };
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
    if (raw === "allow-risky-runtime" || raw === "scan-linked-libs" || raw === "no-scan-linked-libs") {
      parsed[toCamel(raw)] = true;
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

function toBundleRelative(bundleRoot, filePath) {
  return path.relative(bundleRoot, filePath).replaceAll(path.sep, "/");
}

function normalizePath(value) {
  return String(value || "").replaceAll("\\", "/").toLowerCase();
}

function writeText(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, text, "utf8");
}

function cell(value) {
  return String(value || "-").replaceAll("|", "\\|").replace(/\s+/g, " ").trim();
}

function toCamel(value) {
  return value.replace(/-([a-z])/g, (_match, chr) => chr.toUpperCase());
}

function fail(message) {
  console.error(`[fail] ${message}`);
  process.exit(1);
}
