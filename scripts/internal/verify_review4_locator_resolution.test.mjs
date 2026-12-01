// 파일 용도: REVIEW4 승인 원본은 메모리 fixture에만 두고 현재 source 위치 읽기를 검사한다.
import { fileURLToPath } from 'node:url';
import { loadImplementationManifest, parseFeatureRows, validateImplementationManifestEntries } from './feature_implementation_manifest_lib.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import * as trustLibrary from './feature_semantic_review4_trust_lib.mjs';
import { inspectReview4CurrentSource, validateReview4CurrentSourceSuccessor, validateReview4InventorySuccessor, validateSemanticItem, semanticDigest, SEMANTIC_CLOSURE_SCHEMA, REVIEW3_CALL_CHAIN_SCHEMA } from './feature_semantic_evidence_lib.mjs';
import { buildReview4SemanticObligation, buildReview4TrustBindings, parseVerifiedReview4Dispatch, review4SourceFlowDigest, sha256, REVIEW4_APPROVAL_SOURCE, REVIEW4_APPROVAL_REVIEWER_SOURCE } from './feature_semantic_review4_trust_lib.mjs';

function fixture(run, options = {}) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'review4-locator-'));
  fs.chmodSync(rootDir, 0o700);
  const write = (file, text) => { fs.mkdirSync(path.dirname(path.join(rootDir, file)), { recursive: true }); fs.writeFileSync(path.join(rootDir, file), text); };
  const product = '// padding\n'.repeat(40) + 'void Owner() {\n  Dispatch();\n  Action();\n  ScopedToken();\n\n\n  Unbound();\n}\n';
  let readback = '// padding\n'.repeat(40) + 'function Readback() {\n  const response = requestJson();\n  const ScopedToken = response.value;\n  if (ScopedToken !== 1) {\n\n\n    throw new Error("mismatch");\n  }\n}\n';
  if (options.duplicateWithin) readback = readback.replace('\n}\n', '\n  const ScopedToken = response.value;\n  if (ScopedToken !== 1) {\n\n    throw new Error("again");\n  }\n}\n');
  if (options.shellBody) readback = `Readback() {\n${options.shellBody}\n}\n`;
  const server = 'case "$command" in\n  verify-alpha)\n    require_internal alpha.mjs\n    exec "${INTERNAL_DIR}/alpha.mjs" "$@"\n    ;;\nesac\n';
  write('src/bound.cpp', product); write('scripts/internal/child.mjs', readback);
  write('scripts/internal/alpha.mjs', 'exec "${SCRIPT_DIR}/child.mjs" "$@"\n'); write('server.sh', server);
  const locator = (file, symbol, anchor) => {
    const lines = fs.readFileSync(path.join(rootDir, file), 'utf8').split('\n');
    const line = lines.findIndex(value => value.trim() === anchor) + 1;
    return { file, symbol, anchor, line, contextSha256: sha256(lines.slice(Math.max(0, line - 2), line + 1).join('\n')) };
  };
  const row = { id: 'UI-999', feature: 'ScopedToken read', pass: 'ScopedToken observed' };
  if (options.optional) row.feature += ' `/ops/optional-route`';
  const roles = {
    owner: locator('src/bound.cpp', 'Owner', 'void Owner() {'),
    dispatch: locator('src/bound.cpp', 'Owner', 'Dispatch();'),
    action: locator('src/bound.cpp', 'Owner', 'Action();'),
    state: locator('src/bound.cpp', 'ScopedToken', 'ScopedToken();'),
    readback: locator('scripts/internal/child.mjs', 'Readback', options.shellBody ? shellAnchor : 'if (ScopedToken !== 1) {'),
    verifier: locator('server.sh', 'server-dispatch:verify-alpha', 'verify-alpha)'),
  };
  const optional = 'void Optional() {\n  route("/ops/optional-route");\n  control();\n  controlReadback();\n\n\n  Other();\n}\n';
  if (options.optional) {
    write('src/optional.cpp', optional);
    for (const [name, anchor] of [['route', 'route("/ops/optional-route");'], ['control', 'control();'], ['controlReadback', 'controlReadback();']]) {
      roles[name] = locator('src/optional.cpp', 'Optional', anchor);
    }
  }
  const pairs = [['owner', 'dispatch', 'function-containment'], ['dispatch', 'action', 'function-containment'], ['action', 'state', 'function-containment'], ['state', 'readback', 'runtime-readback'], ['readback', 'verifier', 'verifier-dispatch']];
  const obligation = buildReview4SemanticObligation(row, { rootDir });
  const proof = { schema: 'media-server.feature-reviewed-source-flow.v1', id: row.id, featureContractSha256: sha256(`${row.feature}\n${row.pass}`), flowKind: 'read-model', requirement: obligation.requirement, evidenceMode: 'contract', evidenceToken: 'ScopedToken', sharedContract: null, semanticObligation: obligation, verifier: { command: 'verify-alpha', file: 'scripts/internal/alpha.mjs' }, roles,
    edges: pairs.map(([from, to, kind]) => ({ from, to, kind, witness: kind === 'verifier-dispatch' ? 'verify-alpha' : 'ScopedToken observed', source: `${roles[from].file}:${roles[from].line}`, target: `${roles[to].file}:${roles[to].line}` })), candidateDigest: 'a'.repeat(64) };
  proof.trustBindings = buildReview4TrustBindings(rootDir, proof, parseVerifiedReview4Dispatch(rootDir));
  proof.sourceFlowDigest = review4SourceFlowDigest(proof);
  proof.approval = { id: row.id, decision: 'approved-source-flow', reviewerSource: REVIEW4_APPROVAL_REVIEWER_SOURCE, sourceFlowDigest: proof.sourceFlowDigest, reason: 'UI-999 verify-alpha ScopedToken', reviewedOn: '2026-09-21' };
  proof.approvalDigest = sha256(JSON.stringify(proof.approval));
  const compatibility = name => name === 'dispatch' ? 'routeControl' : name;
  const evidence = { schema: SEMANTIC_CLOSURE_SCHEMA, review4Proof: proof,
    callChain: { schema: REVIEW3_CALL_CHAIN_SCHEMA, digest: proof.sourceFlowDigest, routeControlKind: 'review4-actual-dispatch-or-control', roles: Object.fromEntries(Object.entries(roles).filter(([name]) => name !== 'verifier').map(([name, value]) => [compatibility(name), structuredClone(value)])), edges: proof.edges.map(edge => ({ from: compatibility(edge.from), to: edge.to === 'verifier' ? 'verifierAssertion' : compatibility(edge.to), proof: structuredClone(edge) })) },
    stateOracle: { expectedBehavior: row.pass, expectedBehaviorSha256: sha256(`${row.feature} ${row.pass}`) }, verifierAssertion: { file: roles.readback.file, assertionAnchor: roles.readback.anchor, command: proof.verifier.command } };
  const digest = semanticDigest(row, evidence); evidence.verifierAssertion.assertedSemanticDigest = digest;
  const item = { status: 'semantic-reviewed', semanticEvidence: evidence, sourceEvidence: roles.owner, verifierEvidence: { ...roles.readback, command: proof.verifier.command }, review: { decision: 'approved', approvalSource: REVIEW4_APPROVAL_SOURCE, reviewer: REVIEW4_APPROVAL_REVIEWER_SOURCE, sourceFlowDigest: proof.sourceFlowDigest, approvalDigest: proof.approvalDigest, semanticDigest: digest } };
  try { run({ rootDir, write, product, readback, optional, item, check: () => validateSemanticItem({ rootDir, row, item }) }); }
  finally {
    const bytes = directoryBytes(rootDir);
    fs.rmSync(rootDir, { recursive: true, force: true });
    const absent = !fs.existsSync(rootDir);
    console.log(`[R4L13 cleanup] owned=true bytes=${bytes} removed=${absent}`);
    assert.equal(absent, true);
  }
}

function directoryBytes(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).reduce((sum, entry) => {
    const file = path.join(directory, entry.name);
    return sum + (entry.isDirectory() ? directoryBytes(file) : fs.statSync(file).size);
  }, 0);
}

test('R4L01 baseline exact source', () => fixture(f => assert.deepEqual(f.check(), [])));
test('R4L02 unique insertion relocation preserves approved semantics', () => fixture(f => { f.write('scripts/internal/child.mjs', '// inserted\n'.repeat(37) + f.readback); assert.deepEqual(f.check(), []); }));
test('R4L03 unique deletion relocation', () => fixture(f => { f.write('scripts/internal/child.mjs', f.readback.split('\n').slice(30).join('\n')); assert.deepEqual(f.check(), []); }));
test('R4L04 duplicate context even at original location rejected', () => fixture(f => { f.write('scripts/internal/child.mjs', f.readback + f.readback); assert.ok(f.check().some(e => /readback.*context|ambiguous/.test(e))); }));
test('R4L05 changed local context rejected', () => fixture(f => { f.write('scripts/internal/child.mjs', f.readback.replace('response.value', 'response.other')); assert.ok(f.check().some(e => /readback.*context/.test(e))); }));
test('R4L06 changed enclosing body rejected', () => fixture(f => { f.write('src/bound.cpp', f.product.replace('Unbound();', 'Changed();')); assert.ok(f.check().some(e => /trust binding drift/.test(e))); }));
test('R4L07 assertion removal rejected', () => fixture(f => { f.write('scripts/internal/child.mjs', f.readback.replace('if (ScopedToken !== 1) {', 'if (true) {')); assert.notDeepEqual(f.check(), []); }));
test('R4L08 verifier body change rejected', () => fixture(f => { f.write('scripts/internal/alpha.mjs', '// change\nexec "${SCRIPT_DIR}/child.mjs" "$@"\n'); assert.ok(f.check().some(e => /verifier file trust/.test(e))); }));
test('R4L09 same-process source relocation is fresh', () => fixture(f => { assert.deepEqual(f.check(), []); f.write('scripts/internal/child.mjs', '// moved\n'.repeat(37) + f.readback); assert.deepEqual(f.check(), []); }));
test('R4L10 same-process context and body mutation rejected', () => fixture(f => {
  assert.deepEqual(f.check(), []);
  f.write('scripts/internal/child.mjs', f.readback.replace('response.value', 'response.other'));
  assert.ok(f.check().some(e => /readback.*context/.test(e)));
  f.write('scripts/internal/child.mjs', f.readback);
  assert.deepEqual(f.check(), []);
  f.write('src/bound.cpp', f.product.replace('Unbound();', 'Changed();'));
  assert.ok(f.check().some(e => /trust binding drift/.test(e)));
}));
test('R4L11 validation never mutates proof or approval digests', () => fixture(f => { const original = structuredClone(f.item); f.write('scripts/internal/child.mjs', '// moved\n'.repeat(37) + f.readback); f.check(); assert.deepEqual(f.item, original); }));
test('R4L12 stale-range decoy cannot conceal actual readback mutation', () => fixture(f => {
  f.write('scripts/internal/child.mjs', f.readback.replace('if (ScopedToken !== 1) {', 'if (Decoy !== 1) {') + f.readback.replace('throw new Error("mismatch");', 'noop();'));
  const errors = f.check();
  assert.equal(errors.some(e => /readback.*context/.test(e)), false);
  assert.ok(errors.some(e => /readback-is-not-assertion/.test(e)));
  assert.ok(errors.some(e => /readback.*trust binding drift/.test(e)));
}));

test('R4L14 same-process corpus sees source token addition and removal', () => fixture(f => {
  const row = { id: 'UI-998', feature: '`FreshScopedToken` read', pass: 'FreshScopedToken observed' };
  const tokens = () => buildReview4SemanticObligation(row, { rootDir: f.rootDir }).fieldTokens;
  assert.equal(tokens().includes('FreshScopedToken'), false);
  f.write('src/fresh.cpp', 'FreshScopedToken();\n');
  assert.equal(tokens().includes('FreshScopedToken'), true);
  f.write('src/fresh.cpp', 'OtherScopedToken();\n');
  assert.equal(tokens().includes('FreshScopedToken'), false);
  f.write('src/fresh.cpp', 'FreshScopedToken();\n');
  assert.equal(tokens().includes('FreshScopedToken'), true);
  fs.unlinkSync(path.join(f.rootDir, 'src/fresh.cpp'));
  assert.equal(tokens().includes('FreshScopedToken'), false);
}));

test('R4L15 optional roles retained relocated and validated', () => fixture(f => {
  const original = structuredClone(f.item);
  assert.deepEqual(f.check(), []);
  f.write('src/optional.cpp', '// moved\n'.repeat(37) + f.optional);
  assert.deepEqual(f.check(), []);
  f.write('src/optional.cpp', f.optional.replace('Other();', 'Changed();'));
  assert.ok(f.check().some(e => /(?:route|control).*trust binding drift/.test(e)));
  f.write('src/optional.cpp', f.optional.replace('control();', 'changed();'));
  assert.ok(f.check().some(e => /control.*context/.test(e)));
  assert.deepEqual(f.item, original);
}, { optional: true }));

test('R4L16 duplicate statement in different function resolves approved body', () => fixture(f => {
  f.write('scripts/internal/child.mjs', f.readback.replace('Readback()', 'Different()') + f.readback);
  assert.deepEqual(f.check(), []);
}));

test('R4L17 same approved body with multiple candidates stays ambiguous', () => {
  fixture(f => assert.ok(f.check().some(e => /readback.*context/.test(e))), { duplicateWithin: true });
  fixture(f => { f.write('scripts/internal/child.mjs', f.readback + f.readback); assert.ok(f.check().some(e => /readback.*context/.test(e))); });
});

test('R4L18 no approved body match cannot fall back to stored line', () => fixture(f => {
  const original = structuredClone(f.item);
  const changed = f.readback.replace('requestJson()', 'changedRequest()');
  f.write('scripts/internal/child.mjs', changed + changed.replace('Readback()', 'Different()'));
  assert.ok(f.check().some(e => /readback.*context/.test(e)));
  assert.deepEqual(f.item, original);
}));

const shellAnchor = 'if ! output="$(probe_rtsp_url "${url}" "${timeout_us}" 2>&1)"; then';
const shellBranch = `${shellAnchor}\n  if [[ -n "${'${DIAG_DIR}'}" ]]; then\n    log_fail "diagnostic only"\n  else\n    log_fail "ScopedToken probe failure"\n  fi\n  echo "$output"\n  return 1\nfi`;
test('R4L19 nested shell failure branch preserves exact oracle', () => fixture(f => assert.deepEqual(f.check(), []), { shellBody: shellBranch }));
test('R4L20 closed fi excludes outside token and failure decoys', () => fixture(f => {
  const errors = f.check();
  assert.ok(errors.some(e => /readback-token-unbound/.test(e)));
  assert.ok(errors.some(e => /readback-is-not-assertion/.test(e)));
}, { shellBody: `${shellAnchor}\n  echo "no assertion"\nfi\nlog_fail "ScopedToken"\nreturn 1` }));
test('R4L21 incomplete bounded and success-only shell branches rejected', () => {
  for (const shellBody of [shellBranch.slice(0, -2), `${shellAnchor}\n${'# padding\n'.repeat(130)}log_fail "ScopedToken"\nreturn 1\nfi`, `${shellAnchor}\n#${'x'.repeat(32768)}\nreturn 1\nfi`, `${shellAnchor}\n${'if test 1; then\n'.repeat(16)}return 1\n${'fi\n'.repeat(17)}`, `${shellAnchor}\n  echo "failure unobserved"\nelse\n  log_fail "ScopedToken"\n  return 1\nfi`]) {
    fixture(f => assert.ok(f.check().some(e => /readback-is-not-assertion/.test(e))), { shellBody });
  }
});
test('R4L22 generator and consumer use same bounded branch reader', () => fixture(f => {
  const source = fs.readFileSync(new URL('./verify_v390_review4_feature_semantic_source_audit.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('function rawAssertionBranchText(role) {');
  const end = source.indexOf('\nfunction locatorContains(', start);
  assert.ok(start >= 0 && end > start);
  const role = f.item.semanticEvidence.review4Proof.roles.readback;
  const context = vm.createContext({ rootDir: f.rootDir, review4AssertionBranchText: trustLibrary.review4AssertionBranchText });
  vm.runInContext(source.slice(start, end), context);
  const generated = context.rawAssertionBranchText(role);
  assert.equal(generated, trustLibrary.review4AssertionBranchText(f.rootDir, role));
  assert.ok(generated.includes('ScopedToken'));
  assert.deepEqual(f.check(), []);
}, { shellBody: shellBranch }));

test('R4L23 Python heredoc condition retains non-shell branch reader', () => fixture(f => {
  const source = 'width = int(payload.get("width") or 0)\nheight = int(payload.get("height") or 0)\nif width <= 0 or height <= 0:\n    raise SystemExit("invalid image size")\n\n';
  f.write('scripts/internal/embedded.sh', source);
  const role = { file: 'scripts/internal/embedded.sh', line: 3, anchor: 'if width <= 0 or height <= 0:' };
  const branch = trustLibrary.review4AssertionBranchText(f.rootDir, role);
  assert.ok(branch.includes('raise SystemExit("invalid image size")'));
  assert.ok(branch.includes(role.anchor));
}));

// 독립 검토 기록의 현행 결속만 검사하며 실제 제품·HTTP·UI를 실행하지 않는다.
const currentRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const successorFile = "test/fixtures/ops174_current_source_review_v1.json";
const successorBytes = fs.readFileSync(path.join(currentRoot, successorFile));
const successorDecision = JSON.parse(successorBytes.toString("utf8"));
const successorManifest = loadImplementationManifest(currentRoot);
// 과거 두 전이의 원본 입력은 해당 심의 시점의 보존본에서 읽는다. 결정과 현행 등록은 이 checkout을 검사한다.
const historicalRoot = process.env.MEDIA_SERVER_REVIEW4_HISTORICAL_ROOT || currentRoot;
const historicalManifest = loadImplementationManifest(historicalRoot);
function verifyHistoricalInputs(inputs) {
  const root = fs.realpathSync(historicalRoot);
  for (const { file, sha256: expected } of inputs) {
    const full = path.join(root, file);
    assert.equal(fs.realpathSync(full), full);
    assert.equal(sha256(fs.readFileSync(full)), expected, 'historical fixture drift: ' + file);
  }
}
const successorEntry = successorManifest.items.find(item => item.id === "OPS-174");
const successorOldProof = historicalManifest.items.find(item => item.id === 'OPS-174').semanticEvidence.review4Proof;
function successorFixture(run, { sourceRoot = historicalRoot, temporaryParent = os.tmpdir() } = {}) {
  if (sourceRoot === historicalRoot) {
    verifyHistoricalInputs([...successorDecision.historical.immutableFixtures, ...successorDecision.currentSourceBindingFiles]);
  }
  const rootDir = fs.mkdtempSync(path.join(temporaryParent, "ops174-successor-"));
  try {
    fs.chmodSync(rootDir, 0o700);
    const copy = file => {
      const destination = path.join(rootDir, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(file === successorFile && sourceRoot === historicalRoot ? currentRoot : sourceRoot, file), destination);
    };
    copy(successorFile);
    for (const input of successorDecision.currentSourceBindingFiles) copy(input.file);
    const args = { rootDir, id: "OPS-174", historicalProof: structuredClone(successorOldProof), currentItem: structuredClone(successorDecision.currentProof) };
    run({ rootDir, args, check: () => validateReview4CurrentSourceSuccessor(args) });
  } finally { fs.rmSync(rootDir, { recursive: true }); assert.equal(fs.existsSync(rootDir), false); }
}

test('R4S01 actual OPS-174 entry selects independently reviewed current source', () => {
  const rows = parseFeatureRows(fs.readFileSync(path.join(currentRoot, 'docs/project-feature-test-inventory.md'), 'utf8'));
  const before = structuredClone(successorEntry);
  assert.deepEqual(validateImplementationManifestEntries({ rootDir: currentRoot, rows, items: [successorEntry] }), []);
  assert.deepEqual(successorEntry, before);
});
test('R4S02 historical fixtures and applied proof remain exact', () => {
  for (const input of successorDecision.historical.immutableFixtures) assert.equal(sha256(fs.readFileSync(path.join(historicalRoot, input.file))), input.sha256);
  assert.equal(sha256(trustLibrary.stableStringify(successorOldProof)), successorDecision.historical.appliedProofSha256);
});
test('R4S03 missing or modified independent approval cannot select the successor', () => successorFixture(f => {
  assert.deepEqual(f.check(), { selected: true, errors: [] });
  const file = path.join(f.rootDir, successorFile);
  fs.appendFileSync(file, ' ');
  assert.match(f.check().errors.join('\n'), /artifact drift/);
  fs.unlinkSync(file);
  assert.deepEqual(f.check(), { selected: false, errors: [] });
  const proof = { ...structuredClone(f.args.currentItem), trustBindings: successorOldProof.trustBindings };
  assert.ok(trustLibrary.validateReview4TrustBindings(f.rootDir, proof, parseVerifiedReview4Dispatch(f.rootDir)).length > 0);
}));
test('R4S04 changed product bytes and symlink inputs are rejected', () => successorFixture(f => {
  const file = path.join(f.rootDir, successorDecision.currentSourceBindingFiles[0].file);
  fs.appendFileSync(file, '\n');
  assert.match(f.check().errors.join('\n'), /source drift/);
  fs.unlinkSync(file);
  fs.symlinkSync(path.join(currentRoot, successorDecision.currentSourceBindingFiles[0].file), file);
  assert.match(f.check().errors.join('\n'), /symlink rejected/);
}));
test('R4S05 approval is confined to OPS-174 and cannot admit another feature', () => successorFixture(f => {
  f.args.id = 'OPS-175'; f.args.currentItem.id = 'OPS-175';
  assert.deepEqual(f.check(), { selected: false, errors: [] });
  const proof = { ...f.args.currentItem, trustBindings: successorOldProof.trustBindings };
  assert.ok(trustLibrary.validateReview4TrustBindings(f.rootDir, proof, parseVerifiedReview4Dispatch(f.rootDir)).length > 0);
}));
test('R4S06 modified historical proof cannot inherit current approval', () => successorFixture(f => {
  f.args.historicalProof.approval.reason += ' changed';
  assert.match(f.check().errors.join('\n'), /predecessor proof drift/);
}));
test('R4S07 stale locations, old bindings and changed edges are rejected', () => successorFixture(f => {
  const original = structuredClone(f.args.currentItem);
  f.args.currentItem.roles.owner.line = successorOldProof.roles.owner.line;
  assert.ok(f.check().errors.length > 0);
  f.args.currentItem = { ...structuredClone(original), trustBindings: successorOldProof.trustBindings };
  assert.ok(f.check().errors.length > 0);
  f.args.currentItem = structuredClone(original); f.args.currentItem.edges[0].witness += ' changed';
  assert.ok(f.check().errors.length > 0);
}));
test('R4S08 substitution with predecessor source identities is rejected', () => successorFixture(f => {
  f.args.currentItem.trustBindings.roles.owner.trackedBlobSha256 = successorDecision.historical.originalRuntime.blobSha256;
  assert.match(f.check().errors.join('\n'), /trustBindings drift/);
}));

test('R4S09 missing source during fixture preparation still removes its owned directory', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'ops174-prepare-failure-'));
  try {
    const sourceRoot = path.join(parent, 'source');
    fs.mkdirSync(path.dirname(path.join(sourceRoot, successorFile)), { recursive: true });
    fs.copyFileSync(path.join(currentRoot, successorFile), path.join(sourceRoot, successorFile));
    assert.throws(() => successorFixture(() => assert.fail('missing source reached validation'), { sourceRoot, temporaryParent: parent }), { code: 'ENOENT' });
    assert.deepEqual(fs.readdirSync(parent), ['source']);
  } finally { fs.rmSync(parent, { recursive: true }); assert.equal(fs.existsSync(parent), false); }
});

// 새 승인은 실제 독립 기록의 정확한 범위·바이트에만 적용하며 제품 실행 결과가 아니다.
const ci296File = 'test/fixtures/ci296_current_source_review_v1.json';
const ci296Bytes = fs.readFileSync(path.join(currentRoot, ci296File));
const ci296Decision = JSON.parse(ci296Bytes.toString('utf8'));
const ci296Id = 'AUTH-004';
const ci296Entry = historicalManifest.items.find(item => item.id === ci296Id);
const ci296OldProof = ci296Entry.semanticEvidence.review4Proof;
const ci296CurrentItem = (() => {
  const item = { id: ci296Id, status: 'source-resolved-candidate' };
  for (const key of ['featureContractSha256', 'flowKind', 'requirement', 'evidenceMode', 'evidenceToken',
    'sharedContract', 'semanticObligation', 'verifier', 'roles', 'edges', 'trustBindings']) {
    item[key] = structuredClone(ci296OldProof[key]);
  }
  // 독립 검토가 확인한 실제 여섯 위치다. 최종 기대값은 별도 승인 proof hash로 대조한다.
  const lines = { owner: 477, dispatch: 1304, action: 1749, state: 1804, readback: 615, verifier: 3391 };
  for (const [role, line] of Object.entries(lines)) item.roles[role].line = line;
  item.edges = item.edges.map(edge => ({ ...edge,
    ...(edge.source ? { source: `${item.roles[edge.from].file}:${item.roles[edge.from].line}` } : {}),
    ...(edge.target ? { target: `${item.roles[edge.to].file}:${item.roles[edge.to].line}` } : {}),
  }));
  item.trustBindings = buildReview4TrustBindings(historicalRoot, item, parseVerifiedReview4Dispatch(historicalRoot));
  return item;
})();
function ci296Fixture(run) {
  verifyHistoricalInputs([...ci296Decision.immutableHistoricalFiles, ...ci296Decision.currentSourceBindingFiles,
    { file: ci296Decision.inventoryTransition.file, sha256: ci296Decision.inventoryTransition.currentSha256 }]);
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci296-successor-'));
  try {
    fs.chmodSync(rootDir, 0o700);
    for (const file of [ci296File, 'test/fixtures/project_feature_implementation_evidence.json',
      ...ci296Decision.currentSourceBindingFiles.map(input => input.file)]) {
      const destination = path.join(rootDir, file);
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.copyFileSync(path.join(file === ci296File ? currentRoot : historicalRoot, file), destination);
    }
    const args = { rootDir, id: ci296Id, historicalProof: structuredClone(ci296OldProof), currentItem: structuredClone(ci296CurrentItem) };
    const inventoryText = fs.readFileSync(path.join(historicalRoot, 'docs/project-feature-test-inventory.md'), 'utf8');
    const inventory = { rootDir, inventoryText, rows: parseFeatureRows(inventoryText), manifest: historicalManifest };
    run({ rootDir, args, inventory, check: () => validateReview4CurrentSourceSuccessor(args),
      inventoryCheck: () => validateReview4InventorySuccessor(inventory) });
  } finally { fs.rmSync(rootDir, { recursive: true }); assert.equal(fs.existsSync(rootDir), false); }
}
test('R4C01 exact independent 296-ID set and current proof are selected', () => ci296Fixture(f => {
  assert.equal(ci296Decision.features.length, 296);
  assert.equal(new Set(ci296Decision.features.map(item => item.id)).size, 296);
  assert.equal(ci296Decision.features.some(item => item.id === 'OPS-174'), false);
  assert.equal(sha256(trustLibrary.stableStringify(ci296CurrentItem)), ci296Decision.features.find(item => item.id === ci296Id).current.proofStableSha256);
  assert.deepEqual(f.check(), { selected: true, errors: [] });
  f.args.id = 'OPS-999';
  assert.deepEqual(f.check(), { selected: false, errors: [] });
  f.args.id = ci296Decision.features.find(item => item.id !== ci296Id).id;
  assert.match(f.check().errors.join('\n'), /predecessor proof drift/);
}));
test('R4C02 missing, modified or linked approval cannot grant current source trust', () => ci296Fixture(f => {
  const file = path.join(f.rootDir, ci296File);
  fs.appendFileSync(file, ' ');
  assert.match(f.check().errors.join('\n'), /artifact drift/);
  fs.unlinkSync(file);
  assert.deepEqual(f.check(), { selected: false, errors: [] });
  fs.symlinkSync(path.join(currentRoot, ci296File), file);
  assert.match(f.check().errors.join('\n'), /symlink rejected/);
}));
test('R4C03 altered historical approval and current proof fail closed', () => ci296Fixture(f => {
  f.args.historicalProof.approval.reason += ' changed';
  assert.match(f.check().errors.join('\n'), /predecessor proof drift/);
  f.args.historicalProof = structuredClone(ci296OldProof);
  for (const mutate of [
    item => { item.roles.owner.line += 1; },
    item => { item.edges[0].witness += ' changed'; },
    item => { item.trustBindings = structuredClone(ci296OldProof.trustBindings); },
    item => { item.verifier.command = 'verify-unapproved'; },
  ]) {
    f.args.currentItem = structuredClone(ci296CurrentItem); mutate(f.args.currentItem);
    assert.match(f.check().errors.join('\n'), /current successor proof drift/);
  }
}));
test('R4C04 every common dependency remains bound including symlink rejection', () => ci296Fixture(f => {
  for (const input of ci296Decision.currentSourceBindingFiles) {
    const file = path.join(f.rootDir, input.file), bytes = fs.readFileSync(file);
    fs.appendFileSync(file, '\n');
    assert.match(f.check().errors.join('\n'), /source drift/);
    fs.writeFileSync(file, bytes);
  }
  const file = path.join(f.rootDir, ci296Decision.currentSourceBindingFiles[0].file);
  fs.unlinkSync(file); fs.symlinkSync(path.join(currentRoot, ci296Decision.currentSourceBindingFiles[0].file), file);
  assert.match(f.check().errors.join('\n'), /symlink rejected/);
}));
test('R4C05 exact inventory successor requires explicit root, document and row identity', () => ci296Fixture(f => {
  assert.equal(f.inventoryCheck(), true);
  assert.equal(validateReview4InventorySuccessor({ ...f.inventory, rootDir: undefined }), false);
  assert.equal(validateReview4InventorySuccessor({ ...f.inventory, inventoryText: f.inventory.inventoryText + '\n' }), false);
  const rows = structuredClone(f.inventory.rows); rows[0].pass += ' changed';
  assert.equal(validateReview4InventorySuccessor({ ...f.inventory, rows }), false);
  assert.equal(validateReview4InventorySuccessor({ ...f.inventory, manifest: { ...historicalManifest, inventorySha256: '0'.repeat(64) } }), false);
}));
test('R4C06 historical manifest and approval remain required for inventory transition', () => ci296Fixture(f => {
  for (const input of ci296Decision.immutableHistoricalFiles) {
    assert.equal(sha256(fs.readFileSync(path.join(historicalRoot, input.file))), input.sha256);
  }
  const file = path.join(f.rootDir, 'test/fixtures/project_feature_implementation_evidence.json');
  fs.appendFileSync(file, ' '); assert.equal(f.inventoryCheck(), false);
  fs.copyFileSync(path.join(historicalRoot, 'test/fixtures/project_feature_implementation_evidence.json'), file);
  fs.unlinkSync(path.join(f.rootDir, ci296File)); assert.equal(f.inventoryCheck(), false);
}));

// 현행 원장과 실제 검사기에서 값을 읽고 메모리에서만 위조 입력을 대조한다.
test('R4V01 enrolled OPS-179 verifier successor rejects changed bytes, decision and foreign proofs', t => {
  const id = 'OPS-179';
  const historicalProof = successorManifest.items.find(entry => entry.id === id).semanticEvidence.review4Proof;
  const inspected = inspectReview4CurrentSource({rootDir:currentRoot, id, historicalProof});
  assert.deepEqual(inspected.errors, []);
  const currentItem = inspected.currentItem;
  const verify = (override = {}) => validateReview4CurrentSourceSuccessor({
    rootDir: currentRoot, id, historicalProof, currentItem, ...override,
  });
  assert.deepEqual(verify(), { selected: true, errors: [] });
  assert.match(verify({ historicalProof: { ...historicalProof, approvalDigest: 'unapproved' } }).errors.join(), /predecessor proof drift/);
  assert.match(verify({ id: 'OPS-178' }).errors.join(), /predecessor proof drift/);
  assert.match(verify({ currentItem: { ...currentItem, trustBindings: historicalProof.trustBindings } }).errors.join(), /validation scope current proof drift/);
  assert.match(verify({ currentItem: { ...currentItem, evidenceToken: 'changed' } }).errors.join(), /validation scope current proof drift/);

  const read = fs.readFileSync;
  for (const [file, expected] of [
    ['test/fixtures/ops179_current_verifier_review_v1.json', /validation scope verifier predecessor artifact drift/],
    ['scripts/internal/verify_v390_test_acceptance_bundle_contract.mjs', /(?:validation scope|lifecycle source) input drift/],
  ]) {
    const altered = path.join(currentRoot, file);
    const replacement = t.mock.method(fs, 'readFileSync', (input, ...args) => {
      const bytes = read(input, ...args);
      return input === altered ? Buffer.concat([bytes, Buffer.from(' ')]) : bytes;
    });
    try { assert.match(verify().errors.join(), expected); }
    finally { replacement.mock.restore(); }
  }
});

test('검색 UI 후속 심의는 원승인에서 해당 파일 지문만 전이한다', t => {
  const id = 'UI-014';
  const historicalProof = successorManifest.items.find(row => row.id === id).semanticEvidence.review4Proof;
  const currentItem = { ...structuredClone(historicalProof), id };
  currentItem.trustBindings = buildReview4TrustBindings(currentRoot, currentItem, parseVerifiedReview4Dispatch(currentRoot));
  const verify = (args = {}) => validateReview4CurrentSourceSuccessor({ rootDir: currentRoot, id, historicalProof, currentItem, ...args });
  assert.deepEqual(verify(), { selected: true, errors: [] });
  assert.match(verify({ id: 'OPS-179' }).errors.join(), /predecessor proof drift/);
  assert.match(verify({ currentItem: { ...currentItem, trustBindings: historicalProof.trustBindings } }).errors.join(), /current proof drift/);
  assert.match(verify({ currentItem: { ...currentItem, evidenceToken: 'changed' } }).errors.join(), /current proof drift/);
  const read = fs.readFileSync;
  for (const file of ['test/fixtures/v450_events_access_review.json', 'test/fixtures/v450_search_scope_display_review.json', 'src/ingress/product_ui_page_scripts.cpp', 'scripts/internal/recording_search_ui_state.test.mjs']) {
    const changed = path.join(currentRoot, file);
    const mock = t.mock.method(fs, 'readFileSync', (input, ...args) => {
      const original = read(input, ...args);
      return input === changed ? Buffer.concat([original, Buffer.from(' ')]) : original;
    });
    try { assert.match(verify().errors.join(), /search scope (review artifact|successor input) drift/); }
    finally { mock.mock.restore(); }
  }
});
