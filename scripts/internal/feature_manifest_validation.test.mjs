// 파일 용도: manifest 검증의 집합/개별 항목 분리 자체검사. 실제 986개 소스 검증을 대체하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawn} from 'node:child_process';import {createHash} from 'node:crypto';
import * as validation from './feature_implementation_manifest_lib.mjs';
const inventoryText = '# 격리 검증 입력\n';
function input() {
  const rows = Array.from({length: 986}, (_, index) => ({id: `OPS-${index + 1}`, feature: '격리 항목', uiNeed: '비대상', testNeed: '필요', area: '안정화', pass: '정해진 응답 확인'}));
  const manifest = {
    schema: 'media-server.feature-implementation-evidence.v2',
    semanticClosureSchema: 'media-server.feature-semantic-implementation-closure.v2',
    expectedFeatureRows: 986, inventorySha256: createHash('sha256').update(inventoryText).digest('hex'),
    items: rows.map(row => ({id: row.id, section: 'J', surfaceKind: 'ops-evidence-release-gate',
      feature: row.feature, uiNeed: row.uiNeed, testNeed: row.testNeed, testAreas: ['안정화'],
      review: {reason: row.id}, sourceEvidence: {file: 'src/owner.cpp', anchor: 'OwnerMarker'},
      verifierEvidence: {file: 'scripts/internal/verify_fixture.mjs', anchor: 'assertExpected', command: 'verify-fixture'},
      uiEvidence: null, manualUiCaseId: null})),
  };
  return {rows, manifest, inventoryText};
}
function fixture(run) {
  const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-server-manifest-validation-'));
  try {
    for (const [file, text] of Object.entries({
      'server.sh': '  verify-fixture)\n    require_internal verify_fixture.mjs\n    exec "$INTERNAL_DIR/verify_fixture.mjs"\n    ;;\n',
      'src/owner.cpp': 'OwnerMarker\n', 'scripts/internal/verify_fixture.mjs': 'assertExpected\n',
    })) {fs.mkdirSync(path.dirname(path.join(rootDir, file)), {recursive: true});fs.writeFileSync(path.join(rootDir, file), text);}
    execFileSync('git', ['init', '-q', rootDir]);execFileSync('git', ['-C', rootDir, 'add', 'server.sh', 'src/owner.cpp', 'scripts/internal/verify_fixture.mjs']);
    run(rootDir);
  } finally {fs.rmSync(rootDir, {recursive: true, force: true});assert(!fs.existsSync(rootDir));}
}
test('MANIFEST-SPLIT-01 집합 검증은 전체 ID·해시·승인 사유를 검사', () => {
  assert.equal(typeof validation.validateImplementationManifestStructure, 'function');
  assert.deepEqual(validation.validateImplementationManifestStructure(input()), []);
});
test('MANIFEST-SPLIT-02 누락·중복·해시·승인 사유 반례 유지', () => {
  for (const [mutate, expected] of [
    [m => m.items.pop(), 'manifest missing feature ID OPS-986'],
    [m => m.items[1].id = m.items[0].id, 'manifest contains duplicate feature IDs'],
    [m => m.inventorySha256 = '0'.repeat(64), 'inventorySha256 drift'],
    [m => m.items[1].review.reason = m.items[0].review.reason, 'bulk or duplicate semantic review reason detected'],
    [m => delete m.items[0].review.reason, 'every feature requires a review reason'],
    [m => m.items = null, 'items must be an array'],
  ]) {const args = input();mutate(args.manifest);assert(validation.validateImplementationManifestStructure(args).some(e => e.includes(expected)), expected);}
});
test('MANIFEST-SPLIT-03 전체 검증은 집합·모든 항목 검사를 빠짐없이 합성', () => fixture(rootDir => {
  const args = {...input(), rootDir};const before = JSON.stringify(args);
  const whole = validation.validateImplementationManifest(args);
  const individual = validation.validateImplementationManifestEntries({...args, items: args.manifest.items});
  const structure = validation.validateImplementationManifestStructure(args);
  assert.deepEqual(whole.errors, [...structure, ...individual]);
  assert.equal(whole.ok, false);assert.equal(individual.length, 986);
  assert(individual.every(e => e.includes('semantic evidence schema drift')));
  assert.equal(JSON.stringify(args), before);
}));
test('MANIFEST-SPLIT-04 변경된 항목의 실제 검사와 원본 불변', () => fixture(rootDir => {
  const args = input();const before = JSON.stringify(args);
  const item = structuredClone(args.manifest.items[0]);item.sourceEvidence.file = 'src/missing.cpp';
  const errors = validation.validateImplementationManifestEntries({rootDir, rows: args.rows, items: [item]});
  assert(errors.some(e => e.includes('OPS-1 sourceEvidence file is not tracked')));
  assert(errors.every(e => e.startsWith('OPS-1 ')));assert.equal(JSON.stringify(args), before);
}));

test('MANIFEST-SPLIT-05 정상 검사 진입점이 원장 접근 전 누락·중복·오연결을 구별', () => {
  for (const [mutate, expected] of [
    [items => items.pop(), ['manifest item count must stay 986, got 985', 'manifest missing feature ID OPS-986']],
    [items => {items[1].id = items[0].id;}, ['manifest contains duplicate feature IDs', 'manifest missing feature ID OPS-2']],
    [items => {
      const item = items[0];
      item.review.approvalSource = 'review4-independent-source-audit';
      item.semanticEvidence = {review4Proof:{
        roles:{owner:item.sourceEvidence, readback:item.verifierEvidence},
        verifier:{command:'verify-other'},
      }};
    }, ['OPS-1 REVIEW4 verifier evidence compatibility binding drift']],
  ]) {
    const args = input();
    mutate(args.manifest.items);
    // 존재하지 않는 checkout을 지정해 비용이 큰 Git·원장 접근 여부도 검사한다.
    const result = validation.validateImplementationManifest({...args, rootDir:'/missing-manifest-checkout'});
    assert.equal(result.ok, false);
    assert.deepEqual(result.errors, expected);
  }
});

test('MANIFEST-SPLIT-06 묶음 안의 바이트·모드·동일 Tree의 HEAD 변경과 반환 직전 변경을 거부', async () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'inventory-identity-'));
  const git = (...args) => execFileSync('git', ['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null', ...args], {cwd:root});
  try {
    git('init','-q');
    const file = path.join(root,'owner');
    fs.writeFileSync(file,'original',{mode:0o600});
    git('add','owner');
    git('commit','-qm','initial');
    for (const change of [
      () => fs.writeFileSync(file,'modified'),
      () => fs.chmodSync(file,0o700),
      () => git('commit','--allow-empty','-qm','same tree'),
    ]) {
      await assert.rejects(validation.withInventoryBatch(root, check => {
        check();
        change();
      }), /inventory inputs changed/);
    }
    await validation.withInventoryBatch(root, check => check());
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
});

test('MANIFEST-SPLIT-07 실제 묶음 자식의 개별 로그·중간 실패·독립 후속 실행·완료 통지 누락', async () => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'inventory-child-'));
  const source = fileURLToPath(new URL('.', import.meta.url));
  const scripts = path.join(root,'scripts/internal');
  const gates = [
    ['verify-feature-implementation-evidence','verify_feature_implementation_evidence.mjs'],
    ['verify-project-inventory','verify_project_feature_test_inventory.mjs'],
    ['verify-feature-inventory-coverage','verify_feature_inventory_coverage.mjs'],
  ];
  const git = (...args) => execFileSync('git', ['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',
    '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null', ...args], {cwd:root});
  try {
    fs.mkdirSync(scripts,{recursive:true});
    for (const file of ['feature_implementation_manifest_lib.mjs','script_dispatch_parser.mjs']) {
      fs.symlinkSync(path.join(source,file),path.join(scripts,file));
    }
    fs.copyFileSync(path.join(source,'inventory_gate_batch.mjs'),path.join(scripts,'inventory_gate_batch.mjs'));
    fs.writeFileSync(path.join(root,'server.sh'),'#!/bin/sh\nINTERNAL_DIR=scripts/internal\nrequire_internal(){ :; }\ncmd=$1; shift\ncase $cmd in\n'+gates.map(([name,file]) =>
      '  '+name+')\n    require_internal '+file+'\n    exec "${INTERNAL_DIR}/'+file+'" "$@"\n    ;;\n').join('')+'esac\n',{mode:0o700});
    for (const [,file] of gates) fs.writeFileSync(path.join(scripts,file),'#!/usr/bin/env node\nconsole.log("observed '+file+'");',{mode:0o700});
    git('init','-q');
    git('add','server.sh',...gates.map(([,file]) => 'scripts/internal/'+file));
    git('commit','-qm','fixture');
    const bundle = fs.readFileSync(path.join(source,'verify_v390_test_acceptance_bundle.mjs'),'utf8');
    const body = bundle.slice(bundle.indexOf('async function runInventoryCommands('),bundle.indexOf('function childProcessEnv('));
    for (const [name, action, expected] of [
      ['complete','','PASS,PASS,PASS'],
      ['failure','process.exitCode=7','PASS,FAIL,PASS'],
      ['limit','process.exit(137)','PASS,FAIL,not-run'],
      ['premature','process.exit(0)','PASS,FAIL,PASS'],
    ]) {
      fs.writeFileSync(path.join(scripts,gates[1][1]),'console.log("observed middle");'+action);
      const runDir = path.join(root,name);
      fs.mkdirSync(runDir);
      const context = vm.createContext({fs,path,spawn,process,rootDir:root,runDir,stages:[],failedStage:'',failedCommand:'',
        command:(file,args)=>({file,args}), commandText:spec=>spec.args.join(' '), childProcessEnv:()=>process.env,
        makeStage:value=>value,tailLines:text=>text.split('\n')});
      vm.runInContext(body,context);
      await context.runCommandListStage('feature-gates',gates.map(([name])=>({file:'./server.sh',args:[name],id:name.slice(7)})));
      const checks = context.stages[0].checks;
      assert.equal(checks.map(check=>check.status).join(','),expected);
      assert.match(fs.readFileSync(checks[0].logPath,'utf8'),/observed verify_feature_implementation/);
      if (name === 'failure') assert.equal(checks[1].exitCode,7);
      if(name==='limit'){assert.equal(checks[1].actualExitCode,137);assert.match(checks[2].reason,/interrupted/);continue;}
      assert.match(fs.readFileSync(checks[2].logPath,'utf8'),/observed verify_feature_inventory_coverage/);
    }
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
});
