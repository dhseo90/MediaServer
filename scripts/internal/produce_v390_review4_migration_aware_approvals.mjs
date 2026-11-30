#!/usr/bin/env node
// 파일 용도: REVIEW4 row-local trust migration에서만 이전 독립 승인을 안전하게 이관한다.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateCanonicalCaseInputs } from "./ui_fulltest_evidence_policy_v4_lib.mjs";

import { parseFeatureRows, loadImplementationManifest } from "./feature_implementation_manifest_lib.mjs";
import { matchesReleaseInventorySuccessor } from "./feature_semantic_evidence_lib.mjs";
import {
  applyApprovedReview4SemanticClosure,
  projectApprovedReview4SemanticClosure,
  validateAppliedRows,
  replaceJsonFixturesAtomically,
} from "./feature_semantic_review4_apply.mjs";
import { REVIEW4_APPROVAL_PRODUCER, REVIEW4_APPROVAL_REVIEWER_SOURCE, REVIEW4_APPROVAL_SCHEMA, REVIEW4_AUDIT_SCHEMA, REVIEW4_GENERATION_BOUNDARY, review4ApprovalReason, review4CandidateDigest, review4GenerationBoundaryDigest, review4HardCandidateItems, review4InventoryDigest, sha256, stableStringify, validateReview4ApprovalEnvelope } from "./feature_semantic_review4_trust_lib.mjs";
import { assertKnownOptions, hasHelpFlag, printUsageAndExit } from "./script_arg_utils.mjs";
import {
  buildNativeExactManifest,
  validateNativeExactManifest,
} from "./v390_ui_native_exact_cases_lib.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const auditRelative = "test/fixtures/v390_review4_feature_semantic_source_audit.json";
const approvalRelative = "test/fixtures/v390_review4_feature_semantic_source_approvals.json";
const manifestRelative = "test/fixtures/project_feature_implementation_evidence.json";
const nativeRelative = "test/fixtures/v390_ui_native_exact_cases.json";
const canonicalRelative = "test/fixtures/ui_fulltest_case_manifest_policy_v4.json";
const defaultMigrationRelative = "test/fixtures/v390_review4_semantic_migration_evidence_v1.json";

if (hasHelpFlag(args)) printUsageAndExit(`V390 REVIEW4 migration-aware approval producer

Usage:
  ./server.sh produce-v390-review4-migration-aware-approvals --write-ledger --prior-audit PATH --prior-approvals PATH --migration-evidence PATH --decisions PATH --review-package PATH

  --enroll-to ABSOLUTE_NEW_DIRECTORY --decision-sha256 REVIEWER_DIGEST prepares and validates a separate registered candidate before publication.

The producer generates a fresh candidate in a temporary path, verifies the old applied audit and
approval plus migration evidence, then derives and atomically replaces audit, approval, applied
manifest, and native exact manifest only after complete readback validation. It cannot create
approval without exact strict-equivalent prior approval coverage and independent decisions for
every changed row.`);
assertKnownOptions(args, ["h", "help", "write-ledger", "prior-audit", "prior-approvals", "migration-evidence", "decisions", "review-package", "enroll-to", "decision-sha256"]);
if (!args.includes("--write-ledger")) throw new Error("migration-aware producer requires --write-ledger");
const priorAuditPath = optionValue("prior-audit");
const priorApprovalsPath = optionValue("prior-approvals");
const migrationPath = optionValue("migration-evidence") || defaultMigrationRelative;
const decisionsPath = optionValue("decisions");
const packagePath = optionValue("review-package");
if (!priorAuditPath || !priorApprovalsPath || !decisionsPath || !packagePath) throw new Error("--write-ledger requires --prior-audit, --prior-approvals, --decisions, and --review-package");

const priorAuditInput = readInputJson("prior-audit", priorAuditPath);
const priorApprovalsInput = readInputJson("prior-approvals", priorApprovalsPath);
const migrationInput = readInputJson("migration-evidence", migrationPath);
const decisionsInput = readInputJson("decisions", decisionsPath);
const packageInput = readInputJson("review-package", packagePath);

const enrollment = optionValue("enroll-to");
if (enrollment && (!path.isAbsolute(enrollment) || !/^[0-9a-f]{64}$/.test(optionValue("decision-sha256") || "") ||
    sha256(fs.readFileSync(decisionsInput.absolute)) !== optionValue("decision-sha256"))) {
  throw new Error("explicit isolated destination and independently supplied decision digest required");
}
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "v390-review4-migration-producer-"));
try {
  const freshPath = path.join(tempDir, "fresh-audit.json");
  execFileSync(process.execPath, [path.join(rootDir, "scripts/internal/verify_v390_review4_feature_semantic_source_audit.mjs"), "--emit-candidate", freshPath], { cwd: rootDir, stdio: "pipe" });
  const freshAudit = readJson(freshPath);
  if (freshAudit.schema !== REVIEW4_AUDIT_SCHEMA || freshAudit.candidateDigest !== review4CandidateDigest(freshAudit.items) || freshAudit.items.length !== 986) {
    throw new Error("fresh REVIEW4 candidate is not the immutable reviewed 986-row candidate");
  }
  const inventoryText = fs.readFileSync(path.join(rootDir, "docs/project-feature-test-inventory.md"), "utf8");
  const rows = parseFeatureRows(inventoryText);
  const priorManifest = loadImplementationManifest(rootDir);
  const priorAuditAbsolute = priorAuditInput.absolute;
  const priorAudit = priorAuditInput.value;
  // 이전 audit과 approval은 같은 명시 checkpoint에서 받아야 한다. Git index를
  // 암묵적 approval 원본으로 사용하면 commit 전 연속 migration의 review snapshot이
  // staged 상태에 따라 달라질 수 있다.
  const priorApprovals = priorApprovalsInput.value;
  const migration = migrationInput.value;
  const migrationAbsolute = migrationInput.absolute;
  const decisionsAbsolute = decisionsInput.absolute;
  const packageAbsolute = packageInput.absolute;
  const decisions = decisionsInput.value;
  const reviewPackage = packageInput.value;
  const currentSnapshot = currentReviewSnapshotBindings(tempDir);
  const approvalInput = prevalidateMigrationApprovalInputs({
    freshAudit,
    migration,
    decisions,
    reviewPackage,
    decisionsAbsolute,
    packageAbsolute,
    currentSnapshot,
  });
  validateBindingOnlyRegistration(priorAudit, freshAudit, migration, reviewPackage, decisions, enrollment);
  const approval = buildMigrationApproval({ freshAudit, rows, priorAudit, priorAuditAbsolute, priorApprovals, migration, migrationAbsolute, decisions, reviewPackage, approvalInput });
  const project = enrollment ? projectApprovedReview4SemanticClosure : applyApprovedReview4SemanticClosure;
  const manifest = project({ rootDir, inventoryText, rows, manifest: priorManifest, audit: freshAudit, approvals: approval });
  const canonical = readJson(path.join(rootDir, canonicalRelative));
  const native = buildNativeExactManifest({ canonical, implementation: manifest });
  validateNativeExactManifest({ manifest: native, canonical, implementation: manifest });
  assertEnvelope(freshAudit, approval, rows);
  const replacements = [
    [path.join(rootDir, auditRelative), freshAudit],
    [path.join(rootDir, approvalRelative), approval],
    [path.join(rootDir, manifestRelative), manifest],
    [path.join(rootDir, nativeRelative), native],
  ];
  if (enrollment) {
    enrollReviewedCandidate({ destination: enrollment, currentSnapshot, replacements, freshAudit, approval, rows,
      packageInput, decisionsInput, priorAuditInput, priorApprovalsInput });
  } else replaceJsonFixturesAtomically({
    replacements,
    validateReadback: () => {
      const readbackAudit = readJson(path.join(rootDir, auditRelative));
      const readbackApproval = readJson(path.join(rootDir, approvalRelative));
      const readbackManifest = readJson(path.join(rootDir, manifestRelative));
      const readbackNative = readJson(path.join(rootDir, nativeRelative));
      const expected = [freshAudit, approval, manifest, native];
      const actual = [readbackAudit, readbackApproval, readbackManifest, readbackNative];
      if (actual.some((value, index) => stableStringify(value) !== stableStringify(expected[index]))) {
        throw new Error("atomic semantic/native fixture readback drift");
      }
      assertEnvelope(readbackAudit, readbackApproval, rows);
      validateNativeExactManifest({
        manifest: readbackNative,
        canonical,
        implementation: readbackManifest,
      });
      requireCanonicalPolicyInputs(rootDir);
    },
  });
  console.log("== V390 REVIEW4 migration-aware approval producer ==");
  console.log(`- candidate digest: ${freshAudit.candidateDigest}`);
  console.log(`- carry-forward: ${migration.carryForward.length}`);
  console.log(`- independent-review: ${migration.unapproved.map(item => item.id).join(",")}`);
  console.log("- atomic replacements: audit,approval,manifest,native");
  console.log("- failures: 0");
} finally { fs.rmSync(tempDir, { recursive: true, force: true }); }

// 등록 전용 사본을 검증한 뒤 한 번에 공개한다. 원래 원장의 네 파일은 쓰기 대상이 아니다.
function validateBindingOnlyRegistration(prior, fresh, migration, pkg, decision, destination) {
  const mode = "current-binding-only";
  const selected = [migration.registrationScope, pkg.reviewScope?.registrationScope, decision.reviewScope?.registrationScope];
  if (migration.unapproved?.length && selected.every(value => value === undefined)) return;
  if (!destination || !selected.every(value => value === mode) ||
      !Array.isArray(migration.unapproved) || migration.unapproved.length !== 0 ||
      !Array.isArray(migration.carryForward) || migration.carryForward.length !== 986 ||
      prior.schema !== REVIEW4_AUDIT_SCHEMA || prior.sourceRelease !== "v3.9.0" ||
      prior.summary?.resolvedCandidates !== 986 || prior.summary?.unresolvedCandidates !== 0 ||
      prior.items.length !== 986 || new Set(prior.items.map(row => row.id)).size !== 986 ||
      !prior.items.every(row => row.status === "source-resolved-candidate") ||
      stableStringify(prior) !== stableStringify(fresh) || prior.candidateDigest !== review4CandidateDigest(prior.items)) {
    throw new Error("binding-only registration requires exact independently reviewed subjects");
  }
  const files = pkg.bindings?.reboundFiles;
  const source = files?.[0]?.file;
  const supportingFiles = new Map([
    ["src/recording/recording_catalog.cpp", ["scripts/internal/verify_v390_review4_semantic_migration_contract.mjs"]],
    ["src/recording/recording_search_snapshots.cpp", [
      "scripts/internal/recording_search_cursor_smoke.cpp", "scripts/internal/verify_recording_search_lifetime.sh",
    ]],
  ]);
  const permitted = new Set([source, "scripts/internal/produce_v390_review4_migration_aware_approvals.mjs",
    ...(supportingFiles.get(source) || [])]);
  if (!Array.isArray(files) || files.length !== 1 || !supportingFiles.has(source) ||
      ![files[0].before, files[0].after].every(value => /^[0-9a-f]{64}$/.test(value)) ||
      files[0].before === files[0].after || stableStringify(decision.sourceRebind) !== stableStringify(files) ||
      stableStringify(pkg.bindings.additionalSourceFiles) !== "[]" || pkg.bindings.coreOracleProjection !== undefined ||
      !pkg.bindings.changedFiles.includes(source) || !pkg.bindings.changedFiles.every(file => permitted.has(file)) ||
      !decision.reviewer || decision.reviewerIsCandidateGenerator !== false || decision.verdict !== "approved") {
    throw new Error("binding-only independent recording source scope mismatch");
  }
}

// 선행 등록은 실제 조상 커밋과 당시 소비자의 전체 봉인 파일에서 확인한다.
function previousRegistration(staging, packageInput, priorAuditInput, priorApprovalsInput) {
  const consumerRelative = "scripts/internal/feature_semantic_evidence_lib.mjs";
  const consumer = path.join(staging, consumerRelative);
  const source = fs.readFileSync(consumer, "utf8");
  const pattern = /^const currentLedgerRegistration = (null|\{[\s\S]*?^\});$/gm;
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1) throw new Error("consumer registration point drift");
  const marker = matches[0][0], pin = JSON.parse(matches[0][1]);
  if (!pin && packageInput.value.reviewScope?.registrationScope === "current-binding-only") {
    throw new Error("binding-only registration requires a previously enrolled candidate");
  }
  if (!pin) return { consumer, source, marker, pin, dependencies: [] };

  // 기존 등록은 Git 기준 바이트, 독립 심의의 변경 목록, 현재 입력을 각각 확인한다.
  const transition = packageInput.value.bindings?.dispatchEnvironmentMigration;
  const bootstrap = packageInput.value.bindings?.bootstrapContractMigration;
  const predecessor = bootstrap?.predecessorCommit ?? transition?.predecessorCommit ?? "HEAD";
  if (transition || bootstrap) {
    if (!/^[0-9a-f]{40}$/.test(predecessor)) throw new Error("invalid registered predecessor");
    execFileSync("git", ["merge-base", "--is-ancestor", predecessor, "HEAD"], { cwd: staging });
  }
  const committed = relative => execFileSync("git", ["show", predecessor + ":" + relative], {
    cwd: staging, maxBuffer: 256 * 1024 * 1024,
  });
  if (!fs.readFileSync(consumer).equals(committed(consumerRelative))) throw new Error("predecessor consumer drift");
  const approved = packageInput.value.bindings?.reboundFiles;
  const dependencies = packageInput.value.bindings?.additionalSourceFiles;
  if (!Array.isArray(approved) || !Array.isArray(dependencies)) throw new Error("reviewed source bindings missing");
  // 검증 명령 진입 전 환경을 설정하는 단일 덧셈만 표현한다. 기존 명령 본문 전체를 대조한다.
  const dispatch = "server.sh";
  if (transition) {
    const before = committed(dispatch).toString("utf8");
    const point = "shift || true\n";
    const environment = ['case "$cmd" in', '  verify-*|test-*)',
      '    source "${INTERNAL_DIR}/official_test_environment.sh"', '    media_server_test_environment', "    ;;", "esac", ""].join("\n");
    const current = fs.readFileSync(path.join(staging, dispatch), "utf8");
    if (before.split(point).length !== 2 || before.replace(point, () => point + environment) !== current ||
        transition.before !== pin.files[dispatch] || transition.after !== sha256(current) ||
        !Array.isArray(transition.inputs) || transition.inputs.length === 0 ||
        new Set(transition.inputs.map(row => row.file)).size !== transition.inputs.length) {
      throw new Error("reviewed dispatcher entry or dependency binding invalid");
    }
    for (const row of transition.inputs) {
      // 새로 결속하는 읽기 전용 의존성은 기존 보호 파일을 교체할 수 없다.
      const relative = row.file;
      if (!/^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)+$/.test(relative) ||
          relative.split("/").some(part => part.startsWith(".")) || Object.hasOwn(pin.files, relative)) {
        throw new Error("unsafe additional dispatcher dependency");
      }
      const file = path.join(staging, relative);
      if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile() ||
          sha256(fs.readFileSync(file)) !== row.sha256) throw new Error("dispatcher dependency drift: " + relative);
    }
  }
  const changes = [];
  const reviewedTools = new Map([
    ["scripts/internal/produce_v390_review4_migration_aware_approvals.mjs", "9a83c1a2dc5cc84924698874142d703c4c58a91c61e3551f644af42ddc93cace"],
    ["test/fixtures/v450_review4_source_proof_migration.json", "2b3b2a15fb4ad8f624d754575027488012565348442adbe2927d4b5cd1f39056"],
  ]);
  if (bootstrap && (transition || predecessor !== "c6a520ad9f454a09827d0b6d126b9f8f3a9d8492" ||
      !packageInput.value.reviewScope?.changedIds?.includes("AUTH-006") ||
      ![...reviewedTools].every(([file, hash]) => pin.files[file] === hash))) {
    throw new Error("bootstrap migration predecessor or independent review scope mismatch");
  }
  for (const [file, before] of Object.entries(pin.files).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const target = path.join(staging, file);
    const predecessorBytes = committed(file);
    if (fs.realpathSync(target) !== target || !fs.statSync(target).isFile())
      throw new Error("unsafe predecessor input: " + file);
    if (bootstrap && file === "docs/project-feature-test-inventory.md" &&
        matchesReleaseInventorySuccessor(predecessorBytes, before) && fs.readFileSync(target).equals(predecessorBytes)) continue;
    if (sha256(predecessorBytes) !== before)
      throw new Error("predecessor input drift: " + file);
    const after = sha256(fs.readFileSync(target));
    if (after === before) continue;
    if (transition && file === dispatch && before === transition.before && after === transition.after) continue;
    if (!/^(src|include)\//.test(file) && !(bootstrap && reviewedTools.get(file) === before))
      throw new Error("unregistered change to existing ledger: " + file);
    changes.push({file, before, after});
  }
  if (stableStringify(changes) !== stableStringify(approved) ||
      sha256(fs.readFileSync(priorAuditInput.absolute)) !== pin.files[auditRelative] ||
      sha256(fs.readFileSync(priorApprovalsInput.absolute)) !== pin.files[approvalRelative])
    throw new Error("independent predecessor or current source scope mismatch");
  const bootstrapFiles = bootstrap ? [
    "scripts/internal/v390_ui_native_exact_cases_lib.mjs",
    "scripts/internal/run_v390_ui_native_exact_cases.mjs",
    "scripts/internal/v390_ui_case_runtime.mjs",
    "scripts/internal/verify_auth_workflow.sh",
    "scripts/internal/verify_ops_ui_click_e2e.mjs",
  ] : [];
  if (bootstrap && stableStringify(bootstrap.inputs) !== stableStringify(bootstrapFiles.map(file => {
    const target = path.join(staging, file);
    if (fs.realpathSync(target) !== target || !fs.statSync(target).isFile()) throw new Error("unsafe bootstrap input");
    return {file, sha256: sha256(fs.readFileSync(target))};
  }))) throw new Error("independently reviewed bootstrap consumer drift");
  for (const item of dependencies) {
    const target = path.join(staging, item.file);
    if (!/^(include|src)\/[a-zA-Z0-9_./-]+$/.test(item.file) || item.file.split("/").some(p => !p || p === "." || p === "..") ||
        target !== fs.realpathSync(target) || !fs.statSync(target).isFile() || sha256(fs.readFileSync(target)) !== item.sha256)
      throw new Error("additional reviewed source mismatch");
  }
  return { consumer, source, marker, pin, dependencies: [
    ...dependencies.map(item => item.file), ...(transition?.inputs || []).map(item => item.file), ...bootstrapFiles,
  ] };
}

// 독립 심의가 결속한 두 기대 지문만 등록 사본에 반영한다. 기존 oracle과 과거 원장은 보존한다.
function registerCoreOracleProjection(staging, transition, bound) {
  if (!transition) return;
  const owners = ["scripts/internal/v390_ui_exact_core_oracles.mjs", "scripts/internal/verify_v390_ui_exact_core_oracles_contract.mjs"];
  if (!/^[0-9a-f]{64}$/.test(transition.before) || !/^[0-9a-f]{64}$/.test(transition.after) ||
      transition.before === transition.after || stableStringify(Object.keys(transition.files || {}).sort()) !== stableStringify(owners))
    throw new Error("invalid reviewed core projection scope");
  for (const relative of owners) {
    const file = path.join(staging, relative);
    if (fs.realpathSync(file) !== file || !fs.statSync(file).isFile()) throw new Error("invalid core oracle input");
    const before = fs.readFileSync(file, "utf8"), expected = transition.files[relative];
    const literal = '"' + transition.before + '"';
    if (sha256(before) !== expected.before || before.split(literal).length !== 2)
      throw new Error("core oracle predecessor mismatch: " + relative);
    const after = before.replace(literal, '"' + transition.after + '"');
    if (sha256(after) !== expected.after) throw new Error("core oracle successor mismatch: " + relative);
    fs.writeFileSync(file, after, "utf8");
    bound.add(relative);
  }
}

function enrollReviewedCandidate({ destination, currentSnapshot, replacements, freshAudit, approval, rows,
  packageInput, decisionsInput, priorAuditInput, priorApprovalsInput }) {
  const parent = fs.realpathSync(path.dirname(destination));
  if (parent === rootDir || parent.startsWith(rootDir + path.sep) || fs.existsSync(destination) ||
      path.join(parent, path.basename(destination)) !== destination) throw new Error("unsafe enrollment destination");
  const staging = fs.mkdtempSync(path.join(parent, ".review4-stage-"));
  try {
    // 현재 Git 입력과 독립 인덱스만 격리하여 모델·녹화·빌드 출력 복제를 피한다.
    const paths = execFileSync("git", ["ls-files", "-c", "-o", "--exclude-standard", "-z"], { cwd: rootDir, encoding: "utf8" });
    const copy = { recursive: true, verbatimSymlinks: true, mode: fs.constants.COPYFILE_FICLONE };
    fs.cpSync(path.join(rootDir, ".git"), path.join(staging, ".git"), copy);
    for (const name of new Set(paths.split("\0").filter(Boolean))) {
      const input = path.join(rootDir, name), output = path.join(staging, name);
      if (!fs.existsSync(input) && !fs.lstatSync(input, { throwIfNoEntry: false })) continue;
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.cpSync(input, output, copy);
    }
    const stagedSnapshot = currentReviewSnapshotBindings(tempDir, staging);
    if (stableStringify(stagedSnapshot) !== stableStringify(currentSnapshot)) throw new Error("enrollment input snapshot drift");
    const prior = previousRegistration(staging, packageInput, priorAuditInput, priorApprovalsInput);
    const bound = new Set(["docs/project-feature-test-inventory.md", ...Object.keys(prior.pin?.files || {}), ...prior.dependencies]);
    for (const [target, value] of replacements) {
      const relative = path.relative(rootDir, target);
      bound.add(relative);
      const file = path.join(staging, relative);
      const text = JSON.stringify(value, null, relative === manifestRelative ? undefined : 2) + "\n";
      fs.writeFileSync(file, text);
      if (stableStringify(readJson(file)) !== stableStringify(value)) throw new Error("enrollment output readback: " + relative);
    }
    for (const [name, input, digest] of [
      ["v450_review4_scoped_decision.json", decisionsInput, approval.decisionArtifactSha256],
      ["v450_review4_independent_package.json", packageInput, approval.reviewPackageSha256]
    ]) {
      const relative = "test/fixtures/" + name;
      const bytes = fs.readFileSync(input.absolute);
      if (sha256(bytes) !== digest || stableStringify(JSON.parse(bytes)) !== stableStringify(input.value)) throw new Error("approval input changed");
      const target = path.join(staging, relative);
      if (prior.pin) {
        if (sha256(fs.readFileSync(target)) !== prior.pin.files[relative]) throw new Error("scoped predecessor approval drift");
        fs.unlinkSync(target);
      }
      fs.writeFileSync(target, bytes, { flag: "wx" });
      bound.add(relative);
    }
    for (const name of ["ci296_current_source_review_v1.json","ops174_current_source_review_v1.json"]) {
      const relative = "test/fixtures/" + name;
      bound.add(relative);
      for (const entry of readJson(path.join(staging, relative)).currentSourceBindingFiles) bound.add(entry.file);
    }
    const oracleTransition = packageInput.value.bindings?.coreOracleProjection;
    registerCoreOracleProjection(staging, oracleTransition, bound);
    const previousAudit = sha256(fs.readFileSync(priorAuditInput.absolute));
    const previousApproval = sha256(stableStringify(readJson(priorApprovalsInput.absolute)));
    if (previousAudit !== approval.priorAuditSha256 || previousApproval !== approval.priorApprovalLedgerSha256) throw new Error("predecessor drift");
    const pin = { candidateDigest: freshAudit.candidateDigest, reviewedTree: currentSnapshot.stagedEquivalentTreeOid,
      priorAudit: previousAudit, priorApproval: previousApproval, files: {} };
    for (const relative of [...bound].sort()) pin.files[relative] = sha256(fs.readFileSync(path.join(staging, relative)));
    fs.writeFileSync(prior.consumer, prior.source.replace(prior.marker, () => "const currentLedgerRegistration = " + JSON.stringify(pin, null, 2) + ";"));
    // 새 process가 실제 등록 지문과 네 파일을 열어 최종 소비 경로로 986행을 검증한다.
    execFileSync(process.execPath, ["--input-type=module", "-e", `
      import fs from "node:fs";
      import { validateSemanticItem, assertReview4AppliedManifestValid } from "./scripts/internal/feature_semantic_evidence_lib.mjs";
      ${validateAppliedRows.toString()}
      import { parseFeatureRows, loadImplementationManifest } from "./scripts/internal/feature_implementation_manifest_lib.mjs";
      const root=process.cwd(), rows=parseFeatureRows(fs.readFileSync("docs/project-feature-test-inventory.md","utf8"));
      import { validateNativeExactManifest } from "./scripts/internal/v390_ui_native_exact_cases_lib.mjs";
      import { validateCanonicalCaseInputs } from "./scripts/internal/ui_fulltest_evidence_policy_v4_lib.mjs";
      import path from "node:path";
      ${requireCanonicalPolicyInputs.toString()}
      const implementation = loadImplementationManifest(root);
      validateAppliedRows(root, rows, implementation);
      const readFixture = name => JSON.parse(fs.readFileSync("test/fixtures/" + name, "utf8"));
      validateNativeExactManifest({
        canonical: readFixture("ui_fulltest_case_manifest_policy_v4.json"),
        manifest: readFixture("v390_ui_native_exact_cases.json"),
        implementation,
      });
      requireCanonicalPolicyInputs(root);
    `], { cwd: staging, stdio: "inherit" });
    if (oracleTransition) execFileSync(process.execPath, ["scripts/internal/verify_v390_ui_exact_core_oracles_contract.mjs"], { cwd: staging, stdio: "inherit" });
    if (fs.existsSync(destination)) throw new Error("enrollment destination already exists");
    fs.renameSync(staging, destination);
  } finally {
    if (fs.existsSync(staging)) fs.rmSync(staging, {recursive:true,force:true});
  }
}

// 등록된 native 목록과 별개로 공식 UI 사전검사가 읽는 canonical·구현 간 결속을 확인한다.
function requireCanonicalPolicyInputs(rootDir) {
  const policy = JSON.parse(fs.readFileSync(path.join(rootDir, "test/fixtures/ui_fulltest_evidence_policy_v4.json"), "utf8"));
  const errors = validateCanonicalCaseInputs({ policy, rootDir });
  if (errors.length) throw new Error("canonical UI inputs invalid: " + errors.join("; "));
}

function prevalidateMigrationApprovalInputs({ freshAudit, migration, decisions, reviewPackage, decisionsAbsolute, packageAbsolute, currentSnapshot }) {
  const reviewedOn = normalizeReviewedOn(decisions.reviewedAt);
  const requiredIndependentIds = migration.unapproved?.map(item => item.id) || [];
  const packageSha256 = sha256(fs.readFileSync(packageAbsolute));
  const decisionSha256 = sha256(fs.readFileSync(decisionsAbsolute));
  if (reviewPackage.schema !== "media-server.v390-review4-semantic-independent-review-package.v1" ||
      reviewPackage.candidate?.candidateDigest !== freshAudit.candidateDigest ||
      reviewPackage.candidate?.rows !== 986 || reviewPackage.candidate?.unresolved !== 0 ||
      stableStringify(reviewPackage.reviewScope?.changedIds) !== stableStringify(requiredIndependentIds) ||
      decisions.reviewPackage?.sha256 !== packageSha256) throw new Error("review package binding invalid");
  validateReviewSnapshotBindings({
    reviewPackage,
    decisions,
    freshAudit,
    requiredIndependentIds,
    currentSnapshot,
  });
  if (decisions.schema !== "media-server.v390-review4-semantic-independent-scoped-decisions.v1" ||
      decisions.reviewerIsCandidateGenerator !== false || decisions.verdict !== "approved" ||
      decisions.candidate?.candidateDigest !== freshAudit.candidateDigest ||
      stableStringify(decisions.reviewScope?.ids) !== stableStringify(requiredIndependentIds)) {
    throw new Error("independent decision artifact binding invalid");
  }
  const freshById = new Map(freshAudit.items.map(item => [item.id, item]));
  const independentById = new Map(decisions.decisions?.map(item => [item.id, item]));
  if (independentById.size !== requiredIndependentIds.length ||
      stableStringify([...independentById.keys()]) !== stableStringify(requiredIndependentIds)) {
    throw new Error("independent artifact missing, rejected, or extra ID");
  }
  for (const id of requiredIndependentIds) {
    const item = freshById.get(id);
    const independent = independentById.get(id);
    if (!item || independent.decision !== "approved" ||
        independent.featureContractSha256 !== item.featureContractSha256 || independent.sourceFlowDigest !== item.sourceFlowDigest ||
        independent.verifierCommand !== item.verifier.command || independent.verifierFile !== item.verifier.file ||
        independent.dispatchArmSha256 !== item.trustBindings.dispatch.armSha256 ||
        independent.evidenceToken !== item.evidenceToken || independent.actionSymbol !== item.roles.action.symbol ||
        independent.stateSymbol !== item.roles.state.symbol || independent.justificationSha256 !== sha256(independent.justification)) {
      throw new Error(`${id} independent review binding invalid`);
    }
  }
  return { reviewedOn, requiredIndependentIds, packageSha256, decisionSha256, independentById };
}

function currentReviewSnapshotBindings(tempDir, sourceRoot = rootDir) {
  const indexPath = path.join(tempDir, "review-snapshot.index");
  const env = { ...process.env, GIT_INDEX_FILE: indexPath };
  execFileSync("git", ["read-tree", "HEAD"], { cwd: sourceRoot, env, stdio: "pipe" });
  execFileSync("git", ["add", "-A"], { cwd: sourceRoot, env, stdio: "pipe" });
  const stagedEquivalentTreeOid = execFileSync("git", ["write-tree"], {
    cwd: sourceRoot, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const trackedDiff = execFileSync("git", ["diff", "--binary"], {
    cwd: sourceRoot, encoding: null, maxBuffer: 256 * 1024 * 1024,
  });
  const changedFiles = execFileSync("git", ["diff", "--name-only"], {
    cwd: sourceRoot, encoding: "utf8",
  }).trim().split("\n").filter(Boolean);
  return {
    stagedEquivalentTreeOid,
    trackedWorktreeDiffSha256: sha256(trackedDiff),
    changedFiles,
  };
}

function validateReviewSnapshotBindings(input) {
  const { reviewPackage, decisions, freshAudit, requiredIndependentIds, currentSnapshot } = input;
  const bindings = reviewPackage?.bindings || {};
  const decisionCandidate = decisions?.candidate || {};
  if (!/^[0-9a-f]{40}$/.test(String(bindings.stagedEquivalentTreeOid || "")) ||
      !/^[0-9a-f]{64}$/.test(String(bindings.trackedWorktreeDiffSha256 || "")) ||
      bindings.stagedEquivalentTreeOid !== currentSnapshot.stagedEquivalentTreeOid ||
      bindings.trackedWorktreeDiffSha256 !== currentSnapshot.trackedWorktreeDiffSha256 ||
      stableStringify(bindings.changedFiles) !== stableStringify(currentSnapshot.changedFiles) ||
      decisionCandidate.stagedEquivalentTreeOid !== bindings.stagedEquivalentTreeOid ||
      decisionCandidate.trackedWorktreeDiffSha256 !== bindings.trackedWorktreeDiffSha256) {
    throw new Error("review package current tree/diff binding invalid");
  }
  const freshById = new Map(freshAudit.items.map(item => [item.id, item]));
  const trustRows = Array.isArray(reviewPackage.trustRebindRows)
    ? reviewPackage.trustRebindRows
    : [];
  if (trustRows.length !== requiredIndependentIds.length ||
      stableStringify(trustRows.map(item => item.id)) !== stableStringify(requiredIndependentIds)) {
    throw new Error("review package trust rebind coverage invalid");
  }
  for (const row of trustRows) {
    const current = freshById.get(row.id);
    if (!current || row.featureContractSha256 !== current.featureContractSha256 ||
        row.sourceFlowDigest !== current.sourceFlowDigest ||
        row.currentTrustBindingsSha256 !== sha256(stableStringify(current.trustBindings))) {
      throw new Error(`${row.id} review package current trust binding invalid`);
    }
  }
}

function buildMigrationApproval({ freshAudit, rows, priorAudit, priorAuditAbsolute, priorApprovals, migration, migrationAbsolute, decisions, reviewPackage, approvalInput }) {
  const orderedIds = rows.map(row => row.id);
  const { reviewedOn, requiredIndependentIds, packageSha256, decisionSha256, independentById } = approvalInput;
  if (priorApprovals.schema !== REVIEW4_APPROVAL_SCHEMA || priorApprovals.approvals?.length !== 986 || new Set(priorApprovals.approvals.map(x => x.id)).size !== 986) throw new Error("prior approval ledger coverage invalid");
  if (priorAudit.schema !== REVIEW4_AUDIT_SCHEMA || priorAudit.candidateDigest !== priorApprovals.candidateDigest || migration.baselineCandidateDigest !== review4CandidateDigest(priorAudit.items) || migration.freshCandidateDigest !== review4CandidateDigest(freshAudit.items) || priorAudit.items?.length !== 986 || stableStringify(priorAudit.items.map(x => x.id)) !== stableStringify(orderedIds) || priorAudit.items.some((item, index) => item.sourceFlowDigest !== priorApprovals.approvals[index]?.sourceFlowDigest)) throw new Error("prior audit/approval direct binding invalid");
  if (migration.schema !== "media-server.v390-review4-semantic-migration-evidence.v2" || migration.candidateGeneratorMayApprove !== false ||
      migration.carryForward?.length + requiredIndependentIds.length !== 986 ||
      new Set([...migration.carryForward.map(item => item.id), ...requiredIndependentIds]).size !== 986) {
    throw new Error("migration evidence coverage invalid");
  }
  const evidenceById = new Map(migration.carryForward.map(x => [x.id, x]));
  const priorAuditById = new Map(priorAudit.items.map(x => [x.id, x]));
  const priorApprovalById = new Map(priorApprovals.approvals.map(x => [x.id, x]));
  const freshById = new Map(freshAudit.items.map(x => [x.id, x]));
  const priorHardById = new Map(review4HardCandidateItems(priorAudit.items).map(item => [item.id, item]));
  const freshHardById = new Map(review4HardCandidateItems(freshAudit.items).map(item => [item.id, item]));
  const rowsById = new Map(rows.map(x => [x.id, x]));
  const approvals = orderedIds.map(id => {
    const item = freshById.get(id); const row = rowsById.get(id); const prior = priorApprovalById.get(id); const evidence = evidenceById.get(id); const independent = independentById.get(id);
    if (evidence) {
      const priorHard = priorHardById.get(id);
      const freshHard = freshHardById.get(id);
      if (!prior || evidence.oldSourceFlowDigest !== prior.sourceFlowDigest || evidence.oldSourceFlowDigest !== priorAuditById.get(id)?.sourceFlowDigest ||
          evidence.newSourceFlowDigest !== item.sourceFlowDigest || stableStringify(priorHard) !== stableStringify(freshHard) ||
          evidence.equivalenceDigest !== sha256(stableStringify(priorHard))) {
        throw new Error(`${id} non-equivalent carry-forward attempt`);
      }
      return { ...approvalFields(item, row), reviewerSource: REVIEW4_APPROVAL_REVIEWER_SOURCE, reviewerActor: "review4-migration-aware-ledger", reviewedOn, approvalBasis: "equivalent-flow-carry-forward", priorSourceFlowDigest: evidence.oldSourceFlowDigest, newSourceFlowDigest: evidence.newSourceFlowDigest, strictEquivalenceDigest: evidence.equivalenceDigest, priorApprovalDigest: sha256(stableStringify(prior)), reason: `${review4ApprovalReason(row, item)}|approvalBasis=equivalent-flow-carry-forward`, reasonSha256: "" };
    }
    if (!requiredIndependentIds.includes(id) || !independent || independent.decision !== "approved" ||
        independent.featureContractSha256 !== item.featureContractSha256 || independent.sourceFlowDigest !== item.sourceFlowDigest ||
        independent.verifierCommand !== item.verifier.command || independent.verifierFile !== item.verifier.file ||
        independent.dispatchArmSha256 !== item.trustBindings.dispatch.armSha256 ||
        independent.evidenceToken !== item.evidenceToken || independent.actionSymbol !== item.roles.action.symbol ||
        independent.stateSymbol !== item.roles.state.symbol || independent.justificationSha256 !== sha256(independent.justification)) {
      throw new Error(`${id} independent review binding invalid`);
    }
    return { ...approvalFields(item, row), reviewerSource: REVIEW4_APPROVAL_REVIEWER_SOURCE, reviewerActor: "review4-migration-aware-ledger", independentReviewerActor: decisions.reviewer, reviewedOn, approvalBasis: "independent-review", independentArtifactSha256: decisionSha256, reviewPackageSha256: packageSha256, reviewedSnapshotDigest: reviewPackage.bindings.trackedWorktreeDiffSha256, reason: `${review4ApprovalReason(row, item)}|approvalBasis=independent-review|independentReviewerActor=${decisions.reviewer}|independentArtifactSha256=${decisionSha256}|reviewPackageSha256=${packageSha256}|reviewedSnapshotDigest=${reviewPackage.bindings.trackedWorktreeDiffSha256}`, reasonSha256: "" };
  });
  for (const item of approvals) item.reasonSha256 = sha256(item.reason);
  if (new Set(approvals.map(x => x.id)).size !== 986 || stableStringify(approvals.map(x => x.id)) !== stableStringify(orderedIds)) throw new Error("approval coverage/order drift");
  const approval = { schema: REVIEW4_APPROVAL_SCHEMA, producer: REVIEW4_APPROVAL_PRODUCER, reviewerActor: "review4-migration-aware-ledger", reviewerSource: REVIEW4_APPROVAL_REVIEWER_SOURCE, candidateGeneratorMayApprove: false, candidateDigest: freshAudit.candidateDigest, reviewedOn, orderedIdsSha256: sha256(stableStringify(orderedIds)), inventoryDigest: review4InventoryDigest(rows), generationBoundarySha256: review4GenerationBoundaryDigest(), decisionArtifactSha256: decisionSha256, priorAuditSha256: sha256(fs.readFileSync(priorAuditAbsolute)), priorApprovalLedgerSha256: sha256(stableStringify(priorApprovals)), migrationEvidenceSha256: sha256(fs.readFileSync(migrationAbsolute)), reviewPackageSha256: packageSha256, reviewedSnapshotDigest: reviewPackage.bindings.trackedWorktreeDiffSha256, approvalsDigest: sha256(stableStringify(approvals)), approvals };
  assertNormalizedReviewedOn(approval, reviewedOn, orderedIds.length);
  return approval;
}

function approvalFields(item, row) { return { id: item.id, decision: "approved-source-flow", featureContractSha256: item.featureContractSha256, sourceFlowDigest: item.sourceFlowDigest, verifierCommand: item.verifier.command, evidenceToken: item.evidenceToken, actionSymbol: item.roles.action.symbol, stateSymbol: item.roles.state.symbol }; }
function normalizeReviewedOn(value) {
  const input = String(value ?? "").trim();
  if (!input) throw new Error("independent decision reviewedAt missing");
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const parsed = new Date(`${input}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== input) {
      throw new Error(`independent decision reviewedAt invalid: ${input}`);
    }
    return input;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(input)) {
    const parsed = new Date(input);
    const canonical = input.includes(".") ? input : input.replace(/Z$/, ".000Z");
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString() !== canonical) {
      throw new Error(`independent decision reviewedAt invalid: ${input}`);
    }
    return input.slice(0, 10);
  }
  throw new Error(`independent decision reviewedAt invalid: ${input}`);
}
function assertNormalizedReviewedOn(approval, reviewedOn, expectedRows) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reviewedOn) || approval.reviewedOn !== reviewedOn ||
      approval.approvals?.length !== expectedRows || approval.approvals.some(row => row.reviewedOn !== reviewedOn)) {
    throw new Error("normalized reviewedOn top-level/row mismatch");
  }
}
function assertEnvelope(audit, approvals, rows) { const errors = validateReview4ApprovalEnvelope({ audit, approvals, orderedIds: rows.map(x => x.id), rows }); if (errors.length) throw new Error(errors.join("; ")); }
function optionValue(name) { const i = args.findIndex(x => x === `--${name}` || x.startsWith(`--${name}=`)); return i < 0 ? "" : args[i].includes("=") ? args[i].slice(args[i].indexOf("=") + 1) : String(args[i + 1] || ""); }
function resolveInputPath(inputPath) {
  const requested = String(inputPath || "").trim();
  if (!requested) throw new Error("producer input path is empty");
  return path.normalize(path.isAbsolute(requested) ? requested : path.resolve(rootDir, requested));
}
function readInputJson(label, inputPath) {
  const absolute = resolveInputPath(inputPath);
  if (!fs.existsSync(absolute)) throw new Error(`${label} input missing: ${absolute}`);
  try {
    return { absolute, value: readJson(absolute) };
  } catch (error) {
    throw new Error(`${label} input invalid at ${absolute}: ${String(error?.message || error)}`);
  }
}
function readJson(file) { return JSON.parse(fs.readFileSync(file, "utf8")); }
