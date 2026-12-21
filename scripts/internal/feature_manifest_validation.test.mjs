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
    const {definitionsFile,projectRoot,inventoryFile,compareChecks,readMeasurement}=await import('./current_feature_registry.mjs');
    const defs=JSON.parse(fs.readFileSync(path.join(projectRoot,definitionsFile))).features;
    const inventoryPath=path.join(projectRoot,inventoryFile);
    const module=fs.readFileSync(path.join(source,gates[1][1]),'utf8');
    const historical=module.slice(module.indexOf('function historicalReadback('),module.indexOf('check("summary counts'));
    const helper='import assert from "node:assert/strict";import fs from "node:fs";'+
      'const currentTag='+JSON.stringify(defs.find(d=>d.id==='SAFE-064').version)+
      ',inventory=fs.readFileSync('+JSON.stringify(inventoryPath)+',"utf8"),check=(_,fn)=>fn();\n';
    const coverage=[
      {rejectedCoverage:'manifest missing feature ID UI-019'},
      {rejectedCoverage:'manifest contains duplicate feature IDs'},
      {rejectedCoverage:'UI-001 REVIEW4 verifier evidence compatibility binding drift'},
      {inventoryCheck:'SAFE-200',total:12,covered:12,missing:0,execution:false},
    ].map(row=>JSON.stringify(row)).join('\n');
    fs.appendFileSync(path.join(scripts,gates[2][1]),'\nconsole.log('+JSON.stringify(coverage)+');');
    const bundle = fs.readFileSync(path.join(source,'verify_v390_test_acceptance_bundle.mjs'),'utf8');
    const body = bundle.slice(bundle.indexOf('async function runInventoryCommands('),bundle.indexOf('function childProcessEnv('));
    for (const [name, action, expected] of [
      ['complete','','PASS,PASS,PASS'],
      ['failure','process.exitCode=7','PASS,FAIL,PASS'],
      ['limit','process.exit(137)','PASS,FAIL,not-run'],
      ['premature','process.exit(0)','PASS,FAIL,PASS'],
    ]) {
      fs.writeFileSync(path.join(scripts,gates[1][1]),helper+historical+action);
      const runDir = path.join(root,name);
      fs.mkdirSync(runDir);
      const context = vm.createContext({fs,path,spawn,process,rootDir:root,runDir,stages:[],failedStage:'',failedCommand:'',
        sha256File:file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
        command:(file,args)=>({file,args}), commandText:spec=>[spec.file,...spec.args].join(' '), childProcessEnv:()=>process.env,
        makeStage:value=>value,tailLines:text=>text.split('\n')});
      vm.runInContext(body,context);
      await context.runCommandListStage('feature-gates',gates.map(([name])=>({file:'./server.sh',args:[name],id:name.slice(7)})));
      const checks = context.stages[0].checks;
      assert.equal(checks.map(check=>check.status).join(','),expected);
      if(name==='complete')for(const [index,check] of checks.entries()){
        assert.equal(check.actualExitCode,null);
        assert.equal(check.batchCompletion.index,index);
        assert.equal(check.batchCompletion.command,gates[index][0]);
        assert.equal(check.batchCompletion.logSha256,context.sha256File(check.logPath));
        assert.equal(check.batchPid,check.batchCompletion.pid);
        assert.equal(check.batchExitCode,0);
      }
      // 실제 IPC 완료와 세 원본을 함께 읽는다. 다른 형제의 종료·PID·로그 이식도 거부한다.
      if(name==='complete'){
        const files=new Map(checks.map(g=>[path.basename(g.logPath),context.sha256File(g.logPath)]));
        const read=file=>fs.readFileSync(path.join(runDir,file));
        for(const id of ['SAFE-064','SAFE-071','SAFE-200']){
          const def=defs.find(d=>d.id===id),file=path.basename(checks[id==='SAFE-200'?2:1].logPath);
          const list=String(read(file)).trim().split(/\r?\n/),first=list.findIndex(l=>l.includes(id))+1;
          const source={file,sha256:files.get(file),lines:id==='SAFE-200'?[2,list.length]:[first,first]};
          const samples=Object.fromEntries(Object.keys(def.expect).map(k=>[k,{expected:def.expect[k],
            sources:[source],observed:JSON.stringify([readMeasurement(read,source)])}]));
          const consume=(change=()=>{},inventoryTotal=12)=>{
            const stages=structuredClone(context.stages);
            change(stages[0].checks);
            compareChecks(read,files,{featureId:id,area:'stabilization',checks:samples},
              {area:'stabilization',raw:JSON.stringify({stages}),inventoryTotal},def);
          };
          consume();
          for(const change of [g=>g[0].batchCompletion.pid++,g=>g[1].batchExitCode=1,
            g=>g[2].batchCompletion.logSha256=g[0].batchCompletion.logSha256,g=>g.reverse()]){
            assert.throws(()=>consume(change),/missing assigned completed gate/);
          }
          if(id==='SAFE-200')assert.throws(()=>consume(undefined,11),/incomplete coverage/);
        }
      }
      assert.match(fs.readFileSync(checks[0].logPath,'utf8'),/observed verify_feature_implementation/);
      if (name === 'failure') assert.equal(checks[1].exitCode,7);
      if(name==='limit'){assert.equal(checks[1].actualExitCode,137);assert.match(checks[2].reason,/interrupted/);continue;}
      assert.match(fs.readFileSync(checks[2].logPath,'utf8'),/observed verify_feature_inventory_coverage/);
    }
  } finally {
    fs.rmSync(root,{recursive:true,force:true});
  }
});
