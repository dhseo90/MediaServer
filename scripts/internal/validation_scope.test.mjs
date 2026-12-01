// 파일 용도: 임시 Git 원격·합성 receipt·오프라인 runner로 변경 범위와 실행 권한을 대조한다.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {assessEvidence, delegatedAuthority, resolveValidationScope, scopeDigest, verifyRecordedLongrun120} from './validation_scope_lib.mjs';
import {evaluateLongrun120Decision} from './v390_longrun_evidence_measurement_lib.mjs';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const repository = path.resolve(scripts, '../..');
const inventory = 'docs/project-feature-test-inventory.md';
const ui = 'src/ui/role.cpp';
const viewer = 'src/ui/viewer.cpp';
const packet = 'src/core/packet_byte_budget.cpp';
const cleanup = 'scripts/internal/recording_process_cleanup.mjs';
const hash = value => createHash('sha256').update(value).digest('hex');
const git = (root, ...args) => execFileSync('git', args, {cwd:root, encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim();
const decide = scope => evaluateLongrun120Decision({scope, runRequested:false});

function write(root, file, content) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), {recursive:true});
  fs.writeFileSync(target, content);
  return target;
}

function workScope(base, candidate, features) {
  return {schema:'media-server.validation-scope.v1', base, candidate, features, evidence:[], inherit:[],
    releaseGate:false, userDirective:false, approval120:null};
}

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'media-validation-scope-'));
  t.after(() => fs.rmSync(directory, {recursive:true}));
  const root = path.join(directory, 'work');
  fs.mkdirSync(root);
  git(root, 'init', '-b', 'fixture');
  git(root, 'config', 'user.name', 'Scope Fixture');
  git(root, 'config', 'user.email', 'fixture@example.invalid');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.hooksPath', '/dev/null');
  const remote = path.join(directory, 'origin.git');
  git(root, 'init', '--bare', remote);
  git(root, 'remote', 'add', 'origin', remote);
  write(root, 'VERSION', '0.0.0\n');
  write(root, inventory, ['| AUTH-040 | role | 필요 | 필요 | 안정화, UI | route |',
    '| SAFE-212 | ownership | 간접 | 필요 | 안정화 | oracle |',
    '| MEDIA-001 | media | 간접 | 필요 | 안정화, 120분 | media |',
    '| 기능 ID | action | 안정화 | 30분 | 120분 | UI |','| V450-N03 | stop | local | 병행 | 필수 수명 | 취소 |'].join('\n'));
  for (const file of [ui,viewer,packet,cleanup]) write(root, file, 'initial\n');
  function snapshot(message) {
    git(root, 'add', '.');
    git(root, 'commit', '-m', message);
    return git(root, 'rev-parse', 'HEAD');
  }
  const initial = snapshot('Initial synthetic inputs');
  write(root, ui, 'role contract change\n');
  const second = snapshot('Synthetic role change');
  write(root, packet, 'resource ownership change\n');
  write(root, cleanup, 'owned cleanup change\n');
  const third = snapshot('Synthetic lifetime change');
  git(root, 'push', 'origin', 'fixture');
  const release = {base:initial, head:third, ref:'refs/heads/fixture', inspectionCommit:third,
    tree:git(root, 'rev-parse', third + '^{tree}')};
  const auth = {id:'AUTH-040', files:[ui], consumers:[viewer], longrun120:false};
  const resource = {id:'SAFE-212', files:[packet,cleanup], consumers:[packet], longrun120:false};
  return {directory, root, initial, second, third, auth, resource, release};
}

function writeReceipt(directory, file, record) {
  const bytes = Buffer.from(JSON.stringify(record));
  write(directory, file, bytes);
  return {file, sha256:hash(bytes)};
}

function authorize(input) {
  const release = input.release;
  return {...input, approval120:{minutes:120, base:input.base, candidate:input.candidate, tree:release.tree,
    ref:release.ref, releaseBase:release.base, scopeSha256:scopeDigest({...input, approval120:null})}};
}

test('A actual v4.5.0 release to development base and document consumers', t => {
  const base = '8424af6f28536569e8427e43e228aa15db14c5c1';
  const candidate = 'a569fcfb83a070590e2fcd3ed2275fc38f0dc57d';
  if (git(repository, 'rev-parse', '--is-shallow-repository') === 'true' &&
      [base,candidate].some(sha => spawnSync('git',['cat-file','-e',sha],{cwd:repository}).status !== 0)) {
    return t.skip('historical objects unavailable in shallow checkout');
  }
  assert.equal(git(repository, 'rev-parse', 'v4.5.0^{commit}'), base);
  const expected = ['README.en.md','README.md','docs/README.md','docs/assets/ui/README.md','docs/development-backlog.md',
    'docs/en/README.md','docs/release-notes-v4.5.0.md','docs/release-policy.md','docs/v410-v49-recording-search-roadmap.md',
    'docs/versioning-policy.md','docs/vlm-model-selection.md'];
  const docsCheck = 'scripts/internal/verify_docs_links.mjs';
  const releaseCheck = 'scripts/internal/verify_release_metadata_consistency.mjs';
  const input = workScope(base,candidate,[{id:'SAFE-195', files:expected, consumers:[docsCheck,releaseCheck], longrun120:false}]);
  const scope = resolveValidationScope(repository,input);
  assert.deepEqual(scope.source.workFiles, expected);
  assert.equal(decide(scope).executionDecision, 'not-required');
  assert.deepEqual(scope.inherit, []);
  assert.equal(assessEvidence(repository,{runId:'historical-without-receipt'},candidate).disposition, 'undetermined');
});

test('B scoped UI, shared consumer and unrelated claims retain their individual outcomes', t => {
  const f = fixture(t);
  const identity = Object.fromEntries(['source','binary','sdk','model','configuration','runner','fixture','oracle'].map(key => [key,hash('synthetic-' + key)]));
  identity.platform = 'fixture-platform';
  const claims = [{id:'viewer', inputs:[viewer]}, {id:'packet', inputs:[packet]}, {id:'prior-failure', inputs:[packet]},
    {id:'native-linux', inputs:[packet]}].map((claim,i) => ({...claim, identity, result:['PASS','PASS','FAIL','NOT_RUN'][i]}));
  const runId = 'synthetic-ui';
  const measured = writeReceipt(f.directory,'measured.json',{runId,commit:f.initial,claims});
  const current = writeReceipt(f.directory,'current.json',{runId,commit:f.second,claims});
  const run = {runId, measured, current, claimIds:claims.map(claim => claim.id)};
  const previous = process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
  process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT = f.directory;
  t.after(() => {
    if (previous === undefined) delete process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
    else process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT = previous;
  });
  const input = {...workScope(f.initial,f.second,[f.auth]), evidence:[run],inherit:[runId + '/packet']};
  const scope = resolveValidationScope(f.root,input);
  assert.equal(decide(scope).executionDecision,'not-required');
  const evidence = scope.evidence[0];
  assert.equal(evidence.disposition,'partially-invalidated');
  assert.deepEqual(evidence.claims.map(c => c.retained), [false,true,false,false]);
  assert.deepEqual(evidence.claims[0].affectedFeatures,['AUTH-040']);
  assert.deepEqual(evidence.claims.map(c => c.originalResult), ['PASS','PASS','FAIL','NOT_RUN']);
  assert.throws(() => resolveValidationScope(f.root,{...input,inherit:[runId + '/native-linux']}));
  assert.equal(assessEvidence(f.root,{...run,claimIds:['packet']},f.second,f.directory).disposition,'retained');
  const drifted = writeReceipt(f.directory,'different.json',{runId,commit:f.second,claims:claims.map(c =>
    ({...c,identity:{...identity,oracle:hash('changed-oracle')}}))});
  const changed = assessEvidence(f.root,{...run,current:drifted,claimIds:['packet']},f.second,f.directory);
  assert.equal(changed.disposition,'invalidated');
  assert.deepEqual(changed.claims[0].changedIdentity,['oracle']);
  const incomplete = writeReceipt(f.directory,'missing.json',{runId,commit:f.second,claims:claims.map(c => ({...c,identity:{}}))});
  assert.throws(() => resolveValidationScope(f.root,{...input,evidence:[{...run,current:incomplete}]}),/unresolved evidence/);
  const signal = writeReceipt(f.directory,'drift.json',{runId,commit:f.initial,claims:claims.map(c => ({...c,signal:'drift'}))});
  const prior = resolveValidationScope(f.root,{...input, evidence:[{...run,measured:signal}]});
  assert(decide(prior).triggerReasons.includes('upstream-signal:synthetic-ui/packet/drift'));
});

test('C work and release intervals cover resource ownership and cleanup independently', t => {
  const f = fixture(t);
  const input = {...workScope(f.second,f.third,[f.auth,f.resource]), release:f.release};
  const scope = resolveValidationScope(f.root,input,{official:true});
  assert.deepEqual(scope.source.workFiles, [cleanup,packet]);
  assert.deepEqual(scope.source.releaseFiles, [cleanup,packet,ui]);
  const policy = decide(scope);
  assert(policy.triggerReasons.includes('changed-area:media-resource-lifetime'));
  assert(policy.triggerReasons.includes('changed-area:cleanup-port-lifecycle'));
  const mapped = resolveValidationScope(f.root,workScope(f.initial,f.second,[{...f.auth,longrun120:true}]));
  assert.deepEqual(decide(mapped).triggerReasons,['feature-map:AUTH-040']);
});

function runner(f, name, script, args, input, {protectRuntime=false} = {}) {
  const scopeFile = write(f.directory,name + '.json',JSON.stringify(input));
  const output = path.join(f.directory, name + '-output');
  const env = {...process.env, MEDIA_SERVER_VALIDATION_SCOPE:scopeFile, GIT_DIR:path.join(f.root,'.git'), GIT_WORK_TREE:f.root};
  const guard = 'import net from "node:net"; import cp from "node:child_process"; import {syncBuiltinESMExports} from "node:module";' +
    'net.Server.prototype.listen = cp.spawn = () => {throw Error("unexpected runtime dispatch")}; syncBuiltinESMExports();';
  const options = protectRuntime ? ['--import','data:text/javascript,' + encodeURIComponent(guard)] : [];
  const scopeArgs = script === 'verify_v390_test_acceptance_bundle.mjs' ? ['--validation-scope',scopeFile] : [];
  const child = spawnSync(process.execPath,[...options,path.join(scripts,script),'--output-dir',output,...scopeArgs,...args],{env,encoding:'utf8'});
  assert.ifError(child.error);
  const summary = path.join(output,'summary.json');
  return {status:child.status,stderr:child.stderr,summary:fs.existsSync(summary) ? JSON.parse(fs.readFileSync(summary)) : null};
}

test('D release automatic selection and direct lower entry block unapproved dispatch', t => {
  const f = fixture(t);
  const input = {...workScope(f.second,f.third,[f.auth,f.resource]),release:f.release};
  const parent = runner(f,'hold','verify_v390_test_acceptance_bundle.mjs',['--fixture-pass','--auto-run-120'],input);
  assert.equal(parent.status,1,parent.stderr);
  assert.equal(parent.summary.longrun120.executionDecision,'hold-awaiting-approval');
  assert.equal(parent.summary.stages.find(s => s.id === 'server-longrun-120').status,'not-run');
  const child = runner(f,'blocked','verify_v390_server_longrun.mjs',['--duration-minutes','120'],input,{protectRuntime:true});
  assert.equal(child.status,1);
  assert.match(child.stderr,/explicit 120-minute authorization required before runtime/);
  assert.equal(child.summary,null);
});

test('E absent or contradictory references, inventory, receipt identities and authority fail closed', t => {
  const f = fixture(t);
  const input = {...workScope(f.second,f.third,[f.auth,f.resource]),release:f.release};
  for (const patch of [{base:undefined},{candidate:f.initial},{features:[]},{features:[f.auth,f.auth]},
    {features:[f.resource,{...f.auth,id:'UNKNOWN-123'}]},{features:[f.resource,{...f.auth,id:'MEDIA-001'}]},
    {features:[f.resource,{...f.auth,id:'V450-N03'}]},
    {features:[f.resource,{...f.auth,consumers:['missing.cpp']}]},{release:null},{releaseGate:undefined},
    {release:{...f.release,tree:f.release.head}},{release:{...f.release,head:f.initial}},
    {release:{...f.release,ref:'refs/heads/absent'}},{evidence:[{runId:'missing'}]},
    {approval120:undefined},{approval120:{minutes:120}},{inherit:['unobserved/claim']}]) {
    assert.throws(() => resolveValidationScope(f.root,{...input,...patch},{official:true}));
  }
  const approved = authorize(input);
  assert.throws(() => resolveValidationScope(f.root,{...approved,userDirective:true}));
  assert.throws(() => resolveValidationScope(f.root,{...approved,approval120:{...approved.approval120,tree:f.initial}}));
  const file = write(f.directory,'scope.json',JSON.stringify(approved));
  assert.throws(() => delegatedAuthority(f.root,file,hash('different')));
  const dirty = write(f.root,'unowned.txt','unapproved checkout input');
  assert.throws(() => delegatedAuthority(f.root,file,scopeDigest(approved)),/release checkout changed/);
  fs.unlinkSync(dirty);
  git(f.root,'--git-dir',path.join(f.directory,'origin.git'),'update-ref','refs/heads/fixture',f.second);
  assert.throws(() => delegatedAuthority(f.root,file,scopeDigest(approved)),/remote release head differs/);
});

test('F approved release fixture dispatch reaches the lower authority check without running a product', t => {
  const f = fixture(t);
  const input = authorize({...workScope(f.second,f.third,[f.auth,f.resource]),release:f.release,releaseGate:true});
  const parent = runner(f,'accepted','verify_v390_test_acceptance_bundle.mjs',['--fixture-pass','--auto-run-120'],input);
  assert.equal(parent.status,0,parent.stderr);
  assert.equal(parent.summary.longrun120.executionDecision,'run');
  assert(parent.summary.longrun120.decision.triggerReasons.includes('release-gate'));
  assert.equal(parent.summary.stages.find(s => s.id === 'server-longrun-120').status,'PASS');
  assert.equal(parent.summary.fixtureMode,true);
  const child = JSON.parse(fs.readFileSync(parent.summary.longrun120.summaryPath));
  assert.equal(child.authorization.candidate,f.third);
  assert.equal(child.authorization.scopeDigest,scopeDigest(input));
  assert.equal(child.realDurationEvidence,false);
  const evidence = parent.summary.longrun120;
  assert.throws(() => verifyRecordedLongrun120(f.root,input,evidence,() => child),/child duration or scope approval/);
  assert.throws(() => verifyRecordedLongrun120(f.root,input,{...evidence,status:'not-run'},() => child),/evidence missing/);
  assert.throws(() => verifyRecordedLongrun120(f.root,input,{...evidence,executionDecision:'not-required'},() => child),/disposition/);
  const noRun = {...workScope(f.third,f.third,[]),release:{...f.release,base:f.third}};
  const scope = resolveValidationScope(f.root,noRun,{official:true});
  verifyRecordedLongrun120(f.root,noRun,{scopeDigest:scopeDigest(noRun),scope,decision:decide(scope),
    executionDecision:'not-required',status:'not-run'},() => assert.fail('unexpected child read'));
});
