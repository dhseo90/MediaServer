#!/usr/bin/env node
// 파일 용도: 네 검증 기능의 독립 successor가 원본 승인·현행 입력·기능 경계를 지키는지 오프라인 반례로 검사한다.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { parseFeatureRows } from "./feature_implementation_manifest_lib.mjs";
import { inspectReview4CurrentSource, validateSemanticItem,
  validateReview4CurrentSourceSuccessor } from "./feature_semantic_evidence_lib.mjs";
import { sha256 } from "./feature_semantic_review4_trust_lib.mjs";
import { validateReleaseRecordDocumentation } from "./documentation_contract_lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// P0-2의 결정·아래 최초 계약은 보존한다. 새 후보가 있으면 별도 후계 검사가 현재 입력을 대조한다.
if (fs.existsSync(path.join(root, "test/fixtures/v460_lifecycle_source_review.json"))) {
  const successor = spawnSync(process.execPath,
    [path.join(root, "scripts/internal/verify_v460_lifecycle_source_successor_contract.mjs")],
    {cwd: root, stdio: "inherit"});
  process.exit(successor.status ?? 1);
}
const reviewFile = "test/fixtures/v460_validation_scope_review.json";
const manifestFile = "test/fixtures/project_feature_implementation_evidence.json";
const priorFile = "test/fixtures/ops179_current_verifier_review_v1.json";
const review = JSON.parse(fs.readFileSync(path.join(root, reviewFile), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestFile), "utf8"));
const rows = parseFeatureRows(fs.readFileSync(path.join(root, "docs/project-feature-test-inventory.md"), "utf8"));
const ids = ["SAFE-201", "SAFE-212", "OPS-179", "OPS-168"];
const inputs = new Map();
const checks = [];
let failures = 0;

function check(name, run) {
  try { run(); checks.push(name); console.log("[pass] " + name); }
  catch (error) { failures += 1; console.log("[fail] " + name + ": " + error.message); }
}
function inspect(id) {
  const item = manifest.items.find(entry => entry.id === id);
  const historicalProof = item.semanticEvidence.review4Proof;
  const result = inspectReview4CurrentSource({rootDir:root, id, historicalProof});
  assert.deepEqual(result.errors, []);
  return {id, historicalProof, currentItem:result.currentItem};
}
function reject(rootDir, input, fragment) {
  const result = validateReview4CurrentSourceSuccessor({rootDir, ...input});
  assert.equal(result.selected, true);
  assert(result.errors.some(error => error.includes(fragment)), JSON.stringify(result));
}

check("four reviewed features retain all original 986 manifest rows", () => {
  assert.equal(manifest.items.length, 986);
  assert.equal(rows.length, 986);
  assert.equal(sha256(fs.readFileSync(path.join(root, manifestFile))), "849b41f73e18ed2cc2f5115f61db919940b9b2c260db2381a89eada1924ddab8");
  assert.equal(sha256(fs.readFileSync(path.join(root, priorFile))), "9901c0e535e5cfe8d25b2ff4ec0e90b848093e0b52bd7262863fdf2875c2ac1e");
  assert.deepEqual(review.features.map(item => item.id), ids);
  assert.equal(manifest.items.filter(item => !ids.includes(item.id)).length, 982);
});
for (const id of ids) check(id + " current source passes existing semantic validation", () => {
  const input = inspect(id);
  inputs.set(id, input);
  assert.deepEqual(validateSemanticItem({rootDir:root, row:rows.find(row => row.id === id),
    item:manifest.items.find(item => item.id === id)}), []);
});

// 등록된 원본과 이번 입력만 복사해 작업 트리를 변경하지 않고 바이트 변조를 검사한다.
const library = fs.readFileSync(path.join(root, "scripts/internal/feature_semantic_evidence_lib.mjs"), "utf8");
const registrationStart = library.indexOf("const currentLedgerRegistration = ") + "const currentLedgerRegistration = ".length;
const registrationEnd = library.indexOf("\n};", registrationStart) + 2;
const registration = JSON.parse(library.slice(registrationStart, registrationEnd));
const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "v460-successor-contract-"));
try {
  for (const file of new Set([...Object.keys(registration.files), ...Object.keys(review.inputs),
    ...Object.keys(review.reviewedReferences), reviewFile, priorFile])) {
    const target = path.join(temporary, file);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.copyFileSync(path.join(root, file), target);
  }
  const mutate = (file, action) => {
    const target = path.join(temporary, file);
    const original = fs.readFileSync(target);
    try { action(target, original); }
    finally { fs.rmSync(target, {force:true}); fs.writeFileSync(target, original); }
  };
  check("successor survives an exact isolated copy", () => {
    for (const input of inputs.values()) {
      assert.deepEqual(validateReview4CurrentSourceSuccessor({rootDir:temporary, ...input}), {selected:true, errors:[]});
    }
  });
  check("historical proof mutation is rejected before successor", () => {
    const input = structuredClone(inputs.get("SAFE-201"));
    input.historicalProof.approval.reason += " changed";
    reject(temporary, input, "enrolled predecessor proof drift");
  });
  check("historical manifest mutation cannot be hidden by a new decision", () => mutate(manifestFile, target => {
    fs.appendFileSync(target, " ");
    reject(temporary, inputs.get("SAFE-212"), "ledger");
  }));
  check("previous OPS-179 approval remains mandatory", () => mutate(priorFile, target => {
    fs.appendFileSync(target, " ");
    reject(temporary, inputs.get("OPS-179"), "verifier predecessor artifact drift");
  }));
  check("successor artifact mutation is rejected", () => mutate(reviewFile, target => {
    fs.appendFileSync(target, " ");
    reject(temporary, inputs.get("SAFE-201"), "review artifact drift");
  }));
  check("missing successor falls back to the original trust rejection", () => mutate(reviewFile, target => {
    fs.rmSync(target);
    reject(temporary, inputs.get("SAFE-201"), "enrolled current proof drift");
  }));
  check("current trust mutation is rejected", () => {
    const input = structuredClone(inputs.get("OPS-179"));
    input.currentItem.trustBindings.verifierFileSha256 = "0".repeat(64);
    reject(temporary, input, "current proof drift");
  });
  check("reviewed runtime input mutation is rejected", () => mutate("scripts/internal/validation_scope_lib.mjs", target => {
    fs.appendFileSync(target, "\n// changed after review\n");
    reject(temporary, inputs.get("SAFE-201"), "input drift");
  }));
  check("reviewed input symlink is rejected", () => mutate("scripts/internal/validation_scope_lib.mjs", target => {
    fs.rmSync(target);
    fs.symlinkSync(path.join(root, "scripts/internal/validation_scope_lib.mjs"), target);
    reject(temporary, inputs.get("SAFE-201"), "symlink rejected");
  }));
  check("unrelated policy prose retains the source approval and documentation contract", () => mutate("docs/release-policy.md", target => {
    fs.appendFileSync(target, "\n검토 메모: 이 문장은 실행 계약을 변경하지 않는다.\n");
    for (const input of inputs.values()) {
      assert.deepEqual(validateReview4CurrentSourceSuccessor({rootDir:temporary, ...input}), {selected:true, errors:[]});
    }
    for (const kind of ["records", "index"]) {
      assert.deepEqual(validateReleaseRecordDocumentation({kind,
        read:file => fs.readFileSync(path.join(temporary, file), "utf8")}), []);
    }
  }));
  check("policy contract changes remain rejected by the existing documentation consumer", () => mutate("docs/release-policy.md", (target, original) => {
    fs.writeFileSync(target, original.toString("utf8").replaceAll("stdout/stderr", "removed-marker"));
    assert(validateReleaseRecordDocumentation({kind:"records",
      read:file => fs.readFileSync(path.join(temporary, file), "utf8")}).some(error => error.includes("stdout/stderr")));
  }));
  check("an unrelated feature cannot reuse a reviewed successor", () => {
    const other = inspect("UI-002");
    other.currentItem = structuredClone(inputs.get("OPS-179").currentItem);
    other.currentItem.id = "UI-002";
    reject(temporary, other, "enrolled current proof drift");
  });
} finally {
  fs.rmSync(temporary, {recursive:true, force:true});
}
console.log(JSON.stringify({pass:checks.length, fail:failures, runtimeExecutions:0, cleanup:!fs.existsSync(temporary)}));
process.exitCode = failures ? 1 : 0;
