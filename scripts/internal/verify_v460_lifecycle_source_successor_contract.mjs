#!/usr/bin/env node
// 파일 용도: P0-3 역사 반례를 원래 checkout에서 실행하고 현재 후보의 검토·소스 결속을 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {currentRegistry, manifestFile, validateLedgerChanges} from './current_feature_registry.mjs';
import {parseFeatureRows} from './feature_implementation_manifest_lib.mjs';
import {validateCurrentSourceLedger, validateProductReviewPolicy, validateSemanticItem} from './feature_semantic_evidence_lib.mjs';
import {withProductReviewBaseline} from './product_review_baseline.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read(manifestFile));
const rows = parseFeatureRows(read('docs/project-feature-test-inventory.md'));
const lifecycle = JSON.parse(read('test/fixtures/v460_lifecycle_source_review.json'));
const current = currentRegistry(root);
const changes = new Map(current.filter(f => f.scope.kind === 'change').map(f => [f.id, f]));
const {current: decision} = validateProductReviewPolicy(root);
validateCurrentSourceLedger(path.resolve(root));
validateLedgerChanges(root);

// 원래 검사의 모든 양성·반례와 최초 실패 당시의 UI-002를 같은 소스·검사기에서 판독한다.
await withProductReviewBaseline(root, 'policy', historical => {
  const script = 'scripts/internal/verify_v460_lifecycle_source_successor_contract.mjs';
  execFileSync(process.execPath, [script], {cwd: historical, stdio: 'inherit'});

  // 현재 체계의 변조 반례에는 현재 검토 바이트를 복사한다. 원래 checkout과 실행 영수증은 건드리지 않는다.
  const trust = 'scripts/internal/feature_semantic_evidence_lib.mjs';
  const artifact = 'test/fixtures/v460_product_review_successor.json';
  const files = [trust, artifact, ...Object.keys(decision.inputs)];
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(historical, file)), {recursive: true});
    fs.copyFileSync(path.join(root, file), path.join(historical, file));
  }
  validateProductReviewPolicy(historical);
  for (const file of files) {
    const target = path.join(historical, file);
    const original = fs.readFileSync(target);
    fs.appendFileSync(target, '\n');
    assert.throws(() => validateProductReviewPolicy(historical), /drift/, file);
    fs.writeFileSync(target, original);
  }
});

// 현행 후보는 실제 checkout의 리뷰·정의를 읽는다. 실행 증거는 별도 인수에서 판정한다.
for (const id of new Set([...lifecycle.features.map(f => f.id), 'UI-002', ...changes.keys()])) {
  const replacement = changes.get(id);
  if (replacement) {
    assert(replacement.definition.implemented && replacement.reviewed && replacement.coverageComplete,
      id + ' current implementation or independent source review pending');
  } else {
    const row = rows.find(item => item.id === id);
    const item = manifest.items.find(item => item.id === id);
    assert.deepEqual(validateSemanticItem({rootDir: path.resolve(root), row, item}), [], id);
  }
}
console.log(JSON.stringify({historicalContract: 'PASS', currentSource: 'PASS', runtimeExecutions: 0, cleanup: true}));
