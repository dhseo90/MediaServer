#!/usr/bin/env node
// 파일 용도: RC gate artifact를 S3/NAS 등 외부 마운트 디렉터리에 checksum manifest와 함께 보관한다.

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const rawArgs = process.argv.slice(2);
if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`RC artifact archive

Usage:
  ./server.sh rc-artifact-archive --destination-dir <path> [options]

Options:
  --source-dir <path>        복사할 RC artifact 디렉터리입니다. 기본 artifacts/rc-gate.
  --destination-dir <path>   외부 보관 디렉터리입니다. 필수.
  --run-id <id>              보관 run id입니다. 기본 GITHUB_RUN_ID 또는 local timestamp.
  --retention-days <n>       오래된 archive pruning 기준입니다. 0이면 pruning하지 않습니다.
  -h, --help                 도움말 출력
`);
}
assertKnownOptions(rawArgs, [
  "source-dir",
  "destination-dir",
  "run-id",
  "retention-days",
  "h",
  "help",
]);
const args = parseArgs(rawArgs);
const sourcePath = path.resolve(args.sourceDir || "artifacts/rc-gate");
const destinationPath = path.resolve(args.destinationDir || "");
const runId = String(args.runId || process.env.GITHUB_RUN_ID || `local-${Date.now()}-${process.pid}`);
const retentionDays = Number(args.retentionDays || 0);

if (!args.destinationDir || destinationPath === path.resolve("")) {
  throw new Error("--destination-dir is required");
}
if (!fs.existsSync(sourcePath) || !fs.lstatSync(sourcePath).isDirectory()) {
  throw new Error(`source artifact dir not found: ${sourcePath}`);
}
if (!Number.isInteger(retentionDays) || retentionDays < 0 || retentionDays > 90) {
  throw new Error("--retention-days must be an integer from 0 to 90");
}

if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(runId)) throw new Error("invalid run identifier");
fs.mkdirSync(destinationPath, { recursive: true });
if (!fs.lstatSync(destinationPath).isDirectory()) throw new Error("invalid RC archive directory");
const destinationDir = fs.realpathSync(destinationPath);
const sourceDir = fs.realpathSync(sourcePath);
const archiveDir = path.join(destinationDir, runId);
if (
    destinationDir === sourceDir || destinationDir.startsWith(sourceDir + path.sep) ||
    sourceDir.startsWith(destinationDir + path.sep)) throw new Error("invalid RC archive boundary");
fs.mkdirSync(archiveDir);
copyDir(sourceDir, archiveDir);

const files = walkFiles(archiveDir)
  .map(filePath => ({
    path: path.relative(archiveDir, filePath),
    sizeBytes: fs.statSync(filePath).size,
    sha256: sha256(filePath),
  }))
  .sort((a, b) => a.path.localeCompare(b.path));

const manifest = {
  schema: "media-server.rc-external-artifact.v1",
  generatedAt: new Date().toISOString(),
  runId,
  sourceDir,
  archiveDir,
  retentionDays,
  fileCount: files.length,
  totalBytes: files.reduce((sum, file) => sum + file.sizeBytes, 0),
  files,
};

writeText(path.join(archiveDir, "external-artifact-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
writeText(path.join(archiveDir, "SHA256SUMS"), `${files.map(file => `${file.sha256}  ${file.path}`).join("\n")}\n`);

const pruned = pruneOldArchives(destinationDir, runId, retentionDays);
writeIndex(destinationDir, { ...manifest, pruned });

console.log(`[pass] rc external artifact archive: ${archiveDir}`);
console.log(`[pass] files: ${files.length}`);
console.log(`[pass] bytes: ${manifest.totalBytes}`);
console.log(`[pass] pruned: ${pruned.length}`);

function pruneOldArchives(root, currentRunId, days) {
  if (days <= 0) return [];
  const cutoff = Date.now() - Math.round(days * 24 * 60 * 60 * 1000);
  const pruned = [];
  for (const name of fs.readdirSync(root)) {
    if (name === currentRunId) continue;
    const candidate = path.join(root, name);
    if (!fs.lstatSync(candidate).isDirectory()) continue;
    const manifestPath = path.join(candidate, "external-artifact-manifest.json");
    if (!fs.existsSync(manifestPath) || !fs.lstatSync(manifestPath).isFile()) continue;
    let generatedAt;
    try {
      const record = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (record.schema !== "media-server.rc-external-artifact.v1" || record.runId !== name ||
          record.archiveDir !== candidate) continue;
      generatedAt = Date.parse(record.generatedAt);
    } catch {
      continue;
    }
    if (generatedAt < cutoff) {
      fs.rmSync(candidate, { recursive: true, force: true });
      pruned.push(name);
    }
  }
  return pruned;
}

function writeIndex(root, latest) {
  const records = [];
  for (const name of fs.readdirSync(root).sort()) {
    if (!fs.lstatSync(path.join(root, name)).isDirectory()) continue;
    const manifestPath = path.join(root, name, "external-artifact-manifest.json");
    if (!fs.existsSync(manifestPath) || !fs.lstatSync(manifestPath).isFile()) continue;
    try {
      const payload = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      records.push({
        runId: payload.runId || name,
        generatedAt: payload.generatedAt || "",
        archiveDir: payload.archiveDir || path.join(root, name),
        fileCount: payload.fileCount || 0,
        totalBytes: payload.totalBytes || 0,
      });
    } catch {
      // 주요 동작: 깨진 archive record는 index에서 제외하고 원본 디렉터리는 그대로 둔다.
    }
  }
  records.sort((a, b) => String(b.generatedAt).localeCompare(String(a.generatedAt)));
  writeText(path.join(root, "index.json"), `${JSON.stringify({
    schema: "media-server.rc-external-artifact-index.v1",
    generatedAt: new Date().toISOString(),
    latestRunId: latest.runId,
    records,
  }, null, 2)}\n`);
  writeText(path.join(root, "index.md"), buildIndexMarkdown(records, latest.pruned || []));
}

function buildIndexMarkdown(records, pruned) {
  const lines = [
    "# RC External Artifact Index",
    "",
    `- generatedAt: ${new Date().toISOString()}`,
    `- records: ${records.length}`,
    `- pruned: ${pruned.length}`,
    "",
    "| Run | Generated | Files | Bytes | Path |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const record of records) {
    lines.push(`| ${escapeMarkdown(record.runId)} | ${escapeMarkdown(record.generatedAt)} | ${record.fileCount} | ${record.totalBytes} | \`${record.archiveDir}\` |`);
  }
  return `${lines.join("\n")}\n`;
}

function copyDir(source, destination) {
  fs.mkdirSync(destination, { recursive: true });
  for (const name of fs.readdirSync(source)) {
    const sourcePath = path.join(source, name);
    const destinationPath = path.join(destination, name);
    const stat = fs.lstatSync(sourcePath);
    if (!stat.isDirectory() && !stat.isFile()) throw new Error("unsupported RC artifact file type");
    if (stat.isDirectory()) {
      copyDir(sourcePath, destinationPath);
    } else {
      fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
      fs.copyFileSync(sourcePath, destinationPath);
      fs.chmodSync(destinationPath, stat.mode & 0o777);
    }
  }
}

function walkFiles(root) {
  const result = [];
  if (!fs.existsSync(root)) return result;
  for (const name of fs.readdirSync(root).sort()) {
    const current = path.join(root, name);
    if (fs.statSync(current).isDirectory()) {
      result.push(...walkFiles(current));
    } else {
      result.push(current);
    }
  }
  return result;
}

function sha256(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function writeText(filePath, text) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = filePath + "." + crypto.randomUUID() + ".tmp";
  fs.writeFileSync(temporary, text, { flag: "wx", mode: 0o600 });
  try { fs.renameSync(temporary, filePath); } finally { fs.rmSync(temporary, {force:true}); }
}

function escapeMarkdown(value) {
  return String(value ?? "").replaceAll("|", "\\|");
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
