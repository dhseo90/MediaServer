#!/usr/bin/env node
// 파일 용도: P0-3의 현행 소스 결정과 역사 원장·P0-2 승인 경계를 오프라인 반례로 대조한다.
import assert from "node:assert/strict";
import fs from "node:fs";
import {execFileSync} from "node:child_process";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {parseFeatureRows} from "./feature_implementation_manifest_lib.mjs";
import {inspectReview4CurrentSource, validateSemanticItem,
  validateReview4CurrentSourceSuccessor} from "./feature_semantic_evidence_lib.mjs";
import {sha256} from "./feature_semantic_review4_trust_lib.mjs";
import {validateReleaseRecordDocumentation} from "./documentation_contract_lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const reviewFile = "test/fixtures/v460_lifecycle_source_review.json";
const previousFile = "test/fixtures/v460_validation_scope_review.json";
const manifestFile = "test/fixtures/project_feature_implementation_evidence.json";
const verifierFile = "test/fixtures/ops179_current_verifier_review_v1.json";
const review = JSON.parse(fs.readFileSync(path.join(root, reviewFile), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(root, manifestFile), "utf8"));
const rows = parseFeatureRows(fs.readFileSync(path.join(root, "docs/project-feature-test-inventory.md"), "utf8"));
const ids = ["SAFE-201", "SAFE-212", "OPS-179", "OPS-168"];
const inputs = new Map();
let passed = 0;
let failed = 0;
function check(name, action) {
  try { action(); passed++; console.log("[pass] " + name); }
  catch (error) { failed++; console.log("[fail] " + name + ": " + error.message); }
}
function inspect(id) {
  const historicalProof = manifest.items.find(item => item.id === id).semanticEvidence.review4Proof;
  const result = inspectReview4CurrentSource({rootDir: root, id, historicalProof});
  assert.deepEqual(result.errors, []);
  return {id, historicalProof, currentItem: result.currentItem};
}
function reject(rootDir, input, pattern) {
  const result = validateReview4CurrentSourceSuccessor({rootDir, ...input});
  assert.equal(result.selected, true);
  assert.match(result.errors.join("\n"), pattern);
}

check("original 986 rows and both predecessor decisions retain exact bytes", () => {
  assert.equal(manifest.items.length, 986);
  assert.equal(rows.length, 986);
  assert.equal(sha256(fs.readFileSync(path.join(root, manifestFile))), "849b41f73e18ed2cc2f5115f61db919940b9b2c260db2381a89eada1924ddab8");
  assert.equal(sha256(fs.readFileSync(path.join(root, previousFile))), "442a2de106a08220919f9ec68f8e23c8aa1fb90f75b8b54efdf7df19b69278a4");
  assert.equal(sha256(fs.readFileSync(path.join(root, verifierFile))), "9901c0e535e5cfe8d25b2ff4ec0e90b848093e0b52bd7262863fdf2875c2ac1e");
  assert.deepEqual(review.features.map(item => item.id), ids);
  assert.equal(review.scope.executionEvidence, false);
});
for (const id of ids) check(id + " independently reviewed current source validates", () => {
  inputs.set(id, inspect(id));
  assert.deepEqual(validateSemanticItem({rootDir: root, row: rows.find(row => row.id === id),
    item: manifest.items.find(item => item.id === id)}), []);
});

const source = fs.readFileSync(path.join(root, "scripts/internal/feature_semantic_evidence_lib.mjs"), "utf8");
const begin = source.indexOf("const currentLedgerRegistration = ") + "const currentLedgerRegistration = ".length;
const end = source.indexOf("\n};", begin) + 2;
const registration = JSON.parse(source.slice(begin, end));
const temporary = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "v460-lifecycle-source-"));
try {
  const currentFile = "test/fixtures/v460_feature_registry_source_review.json";
  const extra = fs.existsSync(path.join(root,currentFile)) ? [currentFile,...Object.keys(JSON.parse(fs.readFileSync(path.join(root,currentFile))).files)] : [];
  const ciFile = "test/fixtures/v460_ci_source_review.json";
  if (fs.existsSync(path.join(root,ciFile))) {
    const decision = JSON.parse(fs.readFileSync(path.join(root,ciFile)));
    extra.push(ciFile,...Object.keys(decision.inputs));
  }
  const policyFile = "test/fixtures/v460_product_review_policy_decision.json";
  const policy = JSON.parse(fs.readFileSync(path.join(root,policyFile)));
  extra.push(policyFile,"scripts/internal/feature_semantic_evidence_lib.mjs",...Object.keys(policy.inputs));
  for (const file of new Set([...extra,...Object.keys(registration.files), ...Object.keys(review.inputs),
    ...Object.keys(review.reviewedReferences),
    reviewFile, previousFile, verifierFile])) {
    const target = path.join(temporary, file);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.copyFileSync(path.join(root, file), target);
    // 실 checkout은 위 inspect에서 검증한다. 변이용 과거 원장에는 검토 당시 제품 바이트를 넣는다.
    const expected=registration.files[file];
    if (expected && /^(src|include)\//.test(file) && sha256(fs.readFileSync(target))!==expected) {
      const historical=execFileSync('git',['show','cb295d85753819495aa10b953af563405454f1b7:'+file],
        {cwd:root,maxBuffer:64*1024*1024});
      assert.equal(sha256(historical),expected,'isolated historical input differs: '+file);
      fs.writeFileSync(target,historical);
    }
  }
  const mutate = (file, action) => {
    const target = path.join(temporary, file);
    const original = fs.readFileSync(target);
    try { action(target, original); }
    finally { fs.rmSync(target, {force: true}); fs.writeFileSync(target, original); }
  };
  check("exact isolated inputs retain the four current decisions", () => {
    assert.equal(inputs.size, ids.length);
    for (const input of inputs.values()) {
      assert.deepEqual(validateReview4CurrentSourceSuccessor({rootDir: temporary, ...input}), {selected: true, errors: []});
    }
  });
  check("historical proof cannot inherit a new decision after mutation", () => {
    const input = structuredClone(inputs.get("SAFE-201"));
    input.historicalProof.approval.reason += " changed";
    reject(temporary, input, /enrolled predecessor proof drift/);
  });
  for (const [file, pattern] of [
    [manifestFile, /ledger/], [previousFile, /predecessor artifact drift/],
    [verifierFile, /verifier predecessor artifact drift/], [reviewFile, /review artifact drift/],
  ]) check(file + " mutation is rejected", () => mutate(file, target => {
    fs.appendFileSync(target, " ");
    reject(temporary, inputs.get("OPS-179"), pattern);
  }));
  check("missing successor cannot reuse a stale P0-2 approval", () => mutate(reviewFile, target => {
    fs.rmSync(target);
    reject(temporary, inputs.get("SAFE-201"), /(?:input|proof) drift/);
  }));
  check("candidate proof is not replaceable by old trust bindings", () => {
    const input = structuredClone(inputs.get("OPS-179"));
    input.currentItem.trustBindings = input.historicalProof.trustBindings;
    reject(temporary, input, /current proof drift/);
  });
  check("candidate evidence token mutation is rejected", () => {
    const input = structuredClone(inputs.get("SAFE-212"));
    input.currentItem.evidenceToken = "different";
    reject(temporary, input, /current proof drift/);
  });
  for (const file of Object.keys(review.inputs)) check(file + " reviewed input mutation is rejected", () => mutate(file, target => {
    fs.appendFileSync(target, "\n");
    reject(temporary, inputs.get("SAFE-201"), /input drift/);
  }));
  if (fs.existsSync(path.join(root,ciFile))) {
    check("CI decision mutation cannot inherit historical approval", () => mutate(ciFile, target => {
      fs.appendFileSync(target," ");
      reject(temporary,inputs.get("OPS-179"),/CI source independent review artifact drift/);
    }));
    check("CI outcome classifier mutation invalidates the revised workflow", () =>
      mutate("scripts/internal/ci_checkpoint_policy.mjs", target => {
        fs.appendFileSync(target," ");
        reject(temporary,inputs.get("SAFE-201"),/input drift/);
      }));
  }
  for (const file of [policyFile, "scripts/internal/current_feature_registry.mjs", "scripts/internal/feature_semantic_evidence_lib.mjs"]) {
    check(file + " changed trust policy cannot inherit the source review", () => mutate(file, target => {
      fs.appendFileSync(target," ");
      reject(temporary, inputs.get("SAFE-201"), /(?:decision|input) drift/);
    }));
  }
  const boundInput = Object.keys(review.inputs)[0];
  check("reviewed source input symlink is rejected", () => mutate(boundInput, target => {
    fs.rmSync(target);
    fs.symlinkSync(path.join(root, boundInput), target);
    reject(temporary, inputs.get("SAFE-201"), /symlink rejected/);
  }));
  check("unrelated feature retains its original current proof", () => {
    const input = inspect("UI-002");
    assert.deepEqual(validateReview4CurrentSourceSuccessor({rootDir: temporary, ...input}), {selected: true, errors: []});
  });
  check("an unrelated feature cannot reuse one of the four new proofs", () => {
    const input = inspect("UI-002");
    input.currentItem = structuredClone(inputs.get("OPS-179").currentItem);
    input.currentItem.id = input.id;
    reject(temporary, input, /enrolled current proof drift/);
  });
  check("unrelated policy prose retains source approval and the existing documentation contract", () => mutate("docs/release-policy.md", target => {
    fs.appendFileSync(target, "\n검토 메모: 이 문장은 실행 계약을 변경하지 않는다.\n");
    for (const input of inputs.values()) {
      assert.deepEqual(validateReview4CurrentSourceSuccessor({rootDir: temporary, ...input}), {selected: true, errors: []});
    }
    for (const kind of ["records", "index"]) {
      assert.deepEqual(validateReleaseRecordDocumentation({kind,
        read: file => fs.readFileSync(path.join(temporary, file), "utf8")}), []);
    }
  }));
  check("policy contract changes remain rejected by the documentation consumer", () => mutate("docs/release-policy.md", (target, original) => {
    fs.writeFileSync(target, original.toString("utf8").replaceAll("stdout/stderr", "removed-marker"));
    assert(validateReleaseRecordDocumentation({kind: "records",
      read: file => fs.readFileSync(path.join(temporary, file), "utf8")}).some(error => error.includes("stdout/stderr")));
  }));
} finally {
  fs.rmSync(temporary, {recursive: true, force: true});
}
console.log(JSON.stringify({pass: passed, fail: failed, runtimeExecutions: 0, cleanup: !fs.existsSync(temporary)}));
process.exitCode = failed ? 1 : 0;
