#!/usr/bin/env node
// 파일 용도: GitHub Actions static/guardrail gate와 로컬 release 명령의 parity를 검증한다.

import fs from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, "../..");
const rawArgs = process.argv.slice(2);

if (hasHelpFlag(rawArgs)) {
  printUsageAndExit(`CI/local gate parity verification

Usage:
  ./server.sh verify-ci-local-gate-parity

Checks:
  - Preflight static gates include the local release/static gate commands.
  - Licensing and Artifact Guardrails include source-only release guard commands.
  - RC Release Gate keeps longrun commands workflow_dispatch-only and artifact-backed.
  - Docs describe the CI/local matrix and the parity verifier.
  - A missing workflow command negative fixture fails.
`);
}

assertKnownOptions(rawArgs, ["h", "help"]);

const checks = [];
const workflowPaths = {
  preflight: ".github/workflows/preflight.yml",
  guardrails: ".github/workflows/licensing-artifact-guardrails.yml",
  rc: ".github/workflows/rc-release-gate.yml",
};

const expected = {
  preflight: [
    "verify-script-inventory",
    "verify-feature-inventory-coverage",
    "verify-actions-security",
    "verify-ci-local-gate-parity",
    "verify-v390-user-test-launchers-contract",
    "verify-v390-test-acceptance-bundle-contract",
    "verify-code-comments",
    "verify-docs-links",
    "verify-docs-ui-assets",
    "verify-release-closeout-helper",
    "verify-ui-release-baseline-approval-log",
    "verify-ui-visual-artifact-index",
    "write-ui-visual-baseline-comment",
    "ui-visual-artifact-maintenance",
  ],
  guardrails: [
    "write-dependency-notice",
    "verify-public-repo-readiness",
    "dependency-snapshot",
    "verify-bundle-policy",
    "source-offer-checklist",
  ],
  rc: [
    "verify-v390-server-longrun",
    "verify-va-runtime-console-longrun",
    "rc-release-checklist",
    "rc-artifact-archive",
  ],
};

check("workflow command parity matrix is complete", () => {
  const workflows = readWorkflows();
  for (const [name, commands] of Object.entries(expected)) {
    const present = collectServerCommands(workflows[name]);
    const missing = commands.filter(command => !present.has(command));
    assert(missing.length === 0, `${name} workflow missing command(s): ${missing.join(", ")}`);
  }
});

check("preflight keeps shell/node syntax gates local and CI-visible", () => {
  const shellSyntax = 'for file in server.sh scripts/internal/*.sh; do bash -n "$file" || exit 1; done';
  assert(readText('scripts/internal/test_all.sh').includes("'" + shellSyntax + "'"), 'local shell gate must propagate each file failure');
  const preflight = readText(workflowPaths.preflight);
  for (const snippet of [
    shellSyntax,
    "for file in scripts/internal/*.mjs; do",
    "node --check \"$file\"",
    "./server.sh verify-v390-test-acceptance-bundle-contract --public-ui-preflight",
    "actions/checkout@v5",
    "actions/upload-artifact@v6",
  ]) {
    assert(preflight.includes(snippet), `preflight missing snippet: ${snippet}`);
  }
});

check("release entry points distinguish failures, templates, hits and completed zero-hit scans", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mediaserver-gate-"));
  try {
    const bundle = path.join(tmp, "bundle");
    const json = path.join(tmp, "inspection.json");
    const offer = path.join(tmp, "offer.md");
    const run = (command, argv, cwd, expected) => {
      const child = spawnSync(command, argv, { cwd, encoding: "utf8", env: { ...process.env, TMPDIR: tmp } });
      assert(!child.error && child.status === expected, [command, argv[0], child.status, child.stderr, child.stdout].join(" "));
    };
    const cli = (argv, code) => run(path.join(rootDir, "server.sh"), argv, rootDir, code);
    const scan = (expected, ...options) => cli(["verify-bundle-policy", "--bundle-dir", bundle, "--json-output", json, ...options], expected);
    const checklist = (expected, status, ...options) => {
      cli(["source-offer-checklist", "--output", offer, ...options], expected);
      assert(fs.readFileSync(offer, "utf8").includes("- status: " + status + "\n"), status);
    };
    const withReport = ["--bundle-policy-report", json];
    fs.mkdirSync(path.join(tmp, "scripts/internal"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "server.sh"), ":\n");
    fs.writeFileSync(path.join(tmp, "scripts/internal/a.sh"), "if then\n");
    fs.writeFileSync(path.join(tmp, "scripts/internal/z.sh"), ":\n");
    const shellStep = readText(workflowPaths.preflight).split("\n").find(line => line.includes("for file in server.sh")).trim();
    run("bash", ["-c", shellStep], tmp, 1);
    fs.mkdirSync(bundle);
    fs.writeFileSync(path.join(bundle, "README"), "fixture\n");
    checklist(0, "template-only");
    checklist(1, "invalid-report", ...withReport);
    for (const invalid of ["{", "{}", '{"schema":"media-server.bundle-policy-report.v1","status":"pass","hits":[]}']) {
      fs.writeFileSync(json, invalid);
      checklist(1, "invalid-report", ...withReport);
    }
    scan(1, "--no-scan-linked-libs");
    checklist(1, "incomplete", ...withReport);
    const binary = path.join(bundle, "reader");
    fs.writeFileSync(binary, Buffer.from("7f454c46", "hex"));
    scan(1);
    checklist(1, "incomplete", ...withReport);
    fs.writeFileSync(binary, Buffer.from("4d5a", "hex"));
    scan(1);
    checklist(1, "incomplete", ...withReport);
    fs.unlinkSync(binary);
    scan(0);
    checklist(0, "default-bundle-no-runtime-hit", ...withReport);
    const clean = fs.readFileSync(json, "utf8");
    const otherPolicy = JSON.parse(clean);
    otherPolicy.policySha256 = "0".repeat(64);
    fs.writeFileSync(json, JSON.stringify(otherPolicy));
    checklist(1, "invalid-report", ...withReport);
    const inconsistent = JSON.parse(clean);
    inconsistent.binaryCount = 1;
    fs.writeFileSync(json, JSON.stringify(inconsistent));
    checklist(1, "invalid-report", ...withReport);
    fs.writeFileSync(path.join(bundle, "ffmpeg"), "path hit\n");
    scan(1);
    checklist(1, "requires-license-review", ...withReport);
    scan(0, "--allow-risky-runtime");
    checklist(1, "requires-license-review", ...withReport);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

check("preflight checks existing comment policy on every development branch push", () => {
  const text = readText(workflowPaths.preflight);
  const allBranches = value => /^  push:\n    branches:\n      - ["']\*\*["']\s*$/m.test(value);
  assert(allBranches(text), "preflight must include every branch push");
  for (const option of ["", " --exact-findings", " --python-comments", " --selected-files"]) {
    assert(text.includes(`          node scripts/internal/recording_preserved_header.test.mjs${option}\n`), `comment regression missing from CI: ${option || "PH"}`);
  }
  const mainOnly = text.replace(/- ["']\*\*["']/, "- main");
  assert(!allBranches(mainOnly), "main-only negative fixture must be rejected");
});

check("guardrail workflow publishes source-only release evidence", () => {
  const guardrails = readText(workflowPaths.guardrails);
  for (const snippet of [
    "media-server-licensing-artifact-guardrails",
    "/tmp/media_server_dependency_snapshot.md",
    "/tmp/media_server_bundle_policy.md",
    "/tmp/media_server_source_offer_checklist.md",
    "/tmp/media_server_public_repo_readiness.md",
  ]) {
    assert(guardrails.includes(snippet), `guardrails missing snippet: ${snippet}`);
  }
  const upload = guardrails.split("uses: actions/upload-artifact@v6");
  assert(upload.length === 2 && /^          path: \$\{\{ runner\.temp \}\}\/guardrail-outcomes\.txt$/m.test(upload[1]) &&
    !upload[1].includes("/tmp/media_server_"), "guardrails may publish only the outcome file");
  const summary = guardrails.split("      - name: Summarize guardrail outcomes")[1]
    .split("        run: |\n")[1].split("\n      - name:")[0];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guardrail-outcomes-"));
  try {
    const env = { ...process.env, RUNNER_TEMP: tmp, NOTICE: "success", READINESS: "failure",
      SNAPSHOT: "skipped", BUNDLE: "cancelled", OFFER: "success" };
    const project = () => spawnSync("bash", ["-e", "-o", "pipefail", "-c", summary], { env, encoding: "utf8" });
    const output = path.join(tmp, "guardrail-outcomes.txt");
    const valid = project();
    assert(valid.status === 0 && fs.readFileSync(output, "utf8") ===
      "NOTICE success\nREADINESS failure\nSNAPSHOT skipped\nBUNDLE cancelled\nOFFER success\n", "outcomes lost");
    const marker = "untrusted-output-marker";
    env.BUNDLE = marker;
    const invalid = project();
    assert(invalid.status !== 0 && !(invalid.stdout + invalid.stderr + fs.readFileSync(output, "utf8")).includes(marker),
      "invalid outcome escaped the public projection");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

check("rc workflow keeps longrun gates explicit and artifact-backed", () => {
  const rc = readText(workflowPaths.rc);
  for (const snippet of [
    "workflow_dispatch",
    "run_predev_120",
    "run_va_runtime_120",
    "timeout-minutes: 300",
    "media-server-rc-gate",
    "retention-days: ${{ inputs.artifact_retention_days }}",
  ]) {
    assert(rc.includes(snippet), `rc workflow missing snippet: ${snippet}`);
  }
});

check("server and docs expose CI/local parity verifier", () => {
  const server = readText("server.sh");
  const inventory = readText("scripts/internal/verify_script_inventory.mjs");
  const docs = [
    readText("docs/stream-verification.md"),
    readText("docs/public-repo-final-review.md"),
    readText("docs/release-policy.md"),
  ].join("\n");
  for (const snippet of [
    "verify-ci-local-gate-parity",
    "verify_ci_local_gate_parity.mjs",
  ]) {
    assert(server.includes(snippet), `server missing snippet: ${snippet}`);
  }
  assert(inventory.includes("verify_ci_local_gate_parity.mjs"), "script inventory missing parity verifier script");
  for (const snippet of [
    "media-server.ci-local-gate-parity.v1",
    "./server.sh verify-ci-local-gate-parity",
  ]) {
    assert(docs.includes(snippet), `docs missing snippet: ${snippet}`);
  }
});

check("negative missing workflow command fixture fails", () => {
  const preflight = readText(workflowPaths.preflight).replace("./server.sh verify-actions-security", "# removed verify-actions-security");
  const present = collectServerCommands(preflight);
  const missing = expected.preflight.filter(command => !present.has(command));
  assert(missing.includes("verify-actions-security"), "negative fixture must report missing verify-actions-security");
});

let pass = 0;
let fail = 0;
const failures = [];
for (const item of checks) {
  try {
    item.fn();
    pass += 1;
    console.log(`[pass] ${item.name}`);
  } catch (error) {
    fail += 1;
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`[${item.name}] ${message}`);
    console.log(`[fail] ${item.name}: ${message}`);
  }
}

console.log("");
console.log("== CI/local gate parity summary ==");
console.log("- schema: media-server.ci-local-gate-parity.v1");
console.log(`- preflightCommands: ${expected.preflight.length}`);
console.log(`- guardrailCommands: ${expected.guardrails.length}`);
console.log(`- rcCommands: ${expected.rc.length}`);
console.log(`- pass: ${pass}`);
console.log(`- fail: ${fail}`);
if (failures.length > 0) {
  console.log("- failures:");
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

function readWorkflows() {
  return Object.fromEntries(Object.entries(workflowPaths).map(([name, file]) => [name, readText(file)]));
}

function collectServerCommands(text) {
  const commands = new Set();
  const regex = /\.\/server\.sh\s+([A-Za-z0-9_-]+)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    commands.add(match[1]);
  }
  return commands;
}

function check(name, fn) {
  checks.push({ name, fn });
}

function readText(relativePath) {
  return fs.readFileSync(path.join(rootDir, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
