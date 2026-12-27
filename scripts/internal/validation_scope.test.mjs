// 파일 용도: 임시 Git 원격·합성 receipt·오프라인 runner로 변경 범위와 실행 권한을 대조한다.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {approvedReservation, longrunDispatch, assessEvidence, delegatedAuthority, resolveValidationScope, scopeDigest, verifyRecordedLongrun120} from './validation_scope_lib.mjs';
import {readOfficialArea,compareChecks} from './current_feature_registry.mjs';
import {buildMonotonicDurationEvidence,evaluateLongrun120Decision} from './v390_longrun_evidence_measurement_lib.mjs';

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
  write(root,'scripts/internal/verify_v390_server_longrun.mjs','offline runner');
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

test('independent 120-minute reservation, dispatch and final area readback agree on one offline fixture', t => {
  const f = fixture(t);
  const scope = authorize({...workScope(f.second,f.third,[f.auth,f.resource]),release:f.release,releaseGate:true});
  const direct = runner(f,'direct','verify_v390_server_longrun.mjs',
    ['--duration-minutes','120','--user-launcher','test_server_120min','--fixture-pass'],scope,{protectRuntime:true});
  assert.equal(direct.status,0,direct.stderr);
  assert.equal(direct.summary.authorization.candidate,f.third);
  assert.equal(direct.summary.realDurationEvidence,false);
  const stopped=runner(f,'stopped','verify_v390_server_longrun.mjs',
    ['--duration-minutes','30','--fixture-fail-phase','integrated-smoke'],scope,{protectRuntime:true});
  assert.notEqual(stopped.status,0);
  const failure=stopped.summary;
  assert.equal(failure.failedPhase,'integrated-smoke');
  assert.equal(failure.failedCase,'fixture-integrated-smoke');
  assert.equal(failure.failure.context,'fixture phase integrated-smoke failed');
  assert.deepEqual(failure.phases.slice(-5).map(p=>[p.id,p.status]),[
    ['integrated-smoke','FAIL'],['soak-case-loop','not-run'],['runtime-idle','not-run'],['cleanup','PASS'],['report','PASS']]);
  const invocationId = '1'.repeat(32);
  const owner = {id:invocationId,directory:f.directory,root:path.join(f.directory,'result')};
  const scopeBytes = JSON.stringify(scope);
  const scopeFile = write(f.directory,'scope.json',scopeBytes);
  const previous = process.env.MEDIA_SERVER_VALIDATION_SCOPE;
  process.env.MEDIA_SERVER_VALIDATION_SCOPE = scopeFile;
  t.after(() => {
    if (previous === undefined) delete process.env.MEDIA_SERVER_VALIDATION_SCOPE;
    else process.env.MEDIA_SERVER_VALIDATION_SCOPE = previous;
  });
  const source = {area:'120min',head:f.third,tree:f.release.tree,ref:f.release.ref,scopeSha256:hash(scopeBytes)};
  const claim = {invocationId,work:'fixture',unit:'offline',featureFile:'offline/feature-run.json',
    approval:{...source,decision:'synthetic decision',at:'2026-01-01T00:00:00Z',cap:1},
    reservation:{...source,run:'offline',plan:'synthetic',approval:'synthetic decision',number:1,
      started:'2026-01-01T00:01:00Z',status:'reserved'}};
  const approval = writeReceipt(f.directory,'independent.json',claim);
  const key = hash(JSON.stringify([claim.work,claim.unit,claim.reservation.run]));
  const approvalFile = path.join('development-units',hash('fixture'),'approval-120-'+key+'.json');
  const privateRoot = path.join(fs.realpathSync(f.directory),'primary');
  const originalApproval = write(privateRoot,approvalFile,JSON.stringify(claim));
  const identity = writeReceipt(f.directory,'identity.json',{id:invocationId,suite:'server-120',output:owner.root,
    approvalFile,approvalSha256:approval.sha256,scopeSha256:source.scopeSha256});
  const files = {};
  function retain(file,record) {
    files[file] = writeReceipt(owner.root,file,record).sha256;
  }
  retain('scope-120.json',scope);
  const approve = candidate => approvedReservation(f.root,owner,candidate);
  assert.throws(() => approve(f.third),/ENOENT/);
  retain('approval-120.json',claim);
  assert.throws(() => approve(f.initial),/candidate differs/);
  const authorization = {status:'approved',source:'direct-user-entrypoint-120',...approve(f.third)};
  assert.equal(authorization.candidate,f.third);
  const command = 'offline fixture', ports = {http:18000,rtsp:19000};
  const dispatch = (settings=[]) => longrunDispatch(f.root,owner,authorization,command,ports,settings);
  assert.throws(dispatch,/ENOENT/);
  write(f.root,'.git/info/exclude','build-gst-onnx/\n');
  const binary = write(f.root,'build-gst-onnx/media_server','offline build');
  writeReceipt(f.directory,'sdk.json',{digest:hash('offline SDK')});
  const start = dispatch();
  assert.notDeepEqual(dispatch([['PATH','changed']]),start);
  retain('dispatch-120.json',start);
  fs.writeFileSync(scopeFile,scopeBytes+' ');
  assert.throws(dispatch,/scope bytes changed/);
  fs.writeFileSync(scopeFile,scopeBytes);
  fs.writeFileSync(binary,'changed build');
  assert.notDeepEqual(dispatch(),start);
  fs.writeFileSync(binary,'offline build');
  assert.deepEqual(dispatch(),start);

  // 합성 시간·단계·종료 자료는 격리된 판독기에만 전달한다.
  const monotonicDuration = {schema:'media-server.predev-monotonic-duration.v1',clockSource:'bash-SECONDS-monotonic',
    startedSeconds:0,endedSeconds:7200,elapsedSeconds:7200,durationSec:7200,requestedSoakSeconds:7200};
  const steps = ['va-events','event-post-schema','event-post-recovery','redaction','runtime-idle']
    .map(name=>({name:'soak-1-'+name,result:'pass'}));
  const ledger = {schema:'media-server.predev-soak-iteration-ledger.v1',source:'explicit-step-ledger-not-max-inference',
    observedIterations:1,iterations:[{iteration:1,cases:steps.map(({name,result})=>({caseId:name,result}))}]};
  const processes = [{pid:42,commandIdentity:'media_server',aliveBefore:true,aliveAfter:false,ownedPorts:[18000]}];
  const exit = {pid:42,pgid:42,exitCode:0,groupAbsent:true,errors:[],signals:['SIGTERM']};
  const original = JSON.stringify(exit);
  const raw=text=>({text,sha256:hash(text)});
  const pidFile=raw(String(exit.pid));
  const stage={pid:exit.pid,bound:true,execRequested:true,productObserved:true,'pid.json':pidFile.sha256};
  const phases={
    start:raw(JSON.stringify({...stage,stage:'start',reason:'ready',elapsedSeconds:2})),
    cleanup:raw(JSON.stringify({...stage,stage:'cleanup',reason:'stop',elapsedSeconds:3,
      'exit.json':hash(original),groupReturned:true,exitCode:0,signal:null,signals:exit.signals})),
  };
  const measurement = {schema:'media-server.v390-cleanup-measurement.v1',processes,
    lifecycle:[{pid:exit.pid,pidFile,exitFile:raw(original),phases}],
    exits:[{...exit,original,sourceSha256:hash(original)}],
    ports:[{port:18000,listenerPidsBefore:[42],listenerPidsAfter:[],bindableAfter:true}],
    artifacts:[{path:'/tmp/media_server_predev-offline',contained:true,existedBefore:true,existsAfter:false,
      bytesBefore:1,bytesAfter:0,removedBytes:1}]};
  retain('predev-summary.json',{monotonicDuration,steps,soakIterationLedger:ledger,serverProcessLedger:{processes}});
  // 승인 판독의 합성 파일도 요약과 같은 경로·바이트에 결속한다.
  const recovery='event-storage-recovery-evtpost-11-1';
  const hashes = {};
  for (const file of [recovery,recovery+'.case',recovery+'.records.json',recovery+'.status.json','trace','events.jsonl','product-256.log','product-2.log','idle-1.json','final.json',
    'storage-256.json','storage-2.json','post-256.json','post-2.json']) {
    write(f.directory,'result/storage/'+file,'offline '+file);
    hashes[file]=hash('offline '+file);
  }
  const storageEvidence={stored:2,generations:[{stored:1},{stored:1}],recoveryFixtures:1,
    cycles:1,detailed:['idle-1','final'],platform:'linux',hashes};
  const wallSample=(ms,raw)=>({
    rawBeforeNs:String(raw),rawAfterNs:String(raw+1n),utcNs:String(BigInt(ms)*1000000n),
    beforeNs:String(BigInt(ms)*1000000n-1n),afterNs:String(BigInt(ms)*1000000n+1n),
  });
  const samples=shift=>({
    start:wallSample(Date.parse('2026-01-01T00:02:00Z')+shift,20n),
    end:wallSample(Date.parse('2026-01-01T02:02:00Z')+shift,7200000000022n),
  });
  const producer = {result:'PASS',storageEvidence,authorization,command,ports,invocationId,outputDir:owner.root,
    wallSamples:samples(0),
    runStartedAt:'2026-01-01T00:02:00Z',runEndedAt:'2026-01-01T02:02:00Z',
    sourceProvenance:{commitSha:f.third,branch:'fixture',worktreeClean:true},dispatchSha256:files['dispatch-120.json'],
    exitCode:0,failure:null,stopOnFirstFail:true,delegatedSteps:steps,iterationEvidence:{ledger},
    durationEvidence:buildMonotonicDurationEvidence({requestedMinutes:120,fixtureMode:false,runnerStartedNs:'0',
      runnerEndedNs:'7200000000000',delegated:monotonicDuration}),
    phases:['preflight','build','seed','start-server','integrated-smoke','soak-case-loop','runtime-idle','cleanup','report']
      .map(id=>({id,status:'PASS',exitCode:0})),
    cleanup:{status:'PASS',serverStopped:true,portsClean:true,temporaryArtifactsRemoved:true,checks:[{status:'PASS'}],
      verificationSource:'pid-port-artifact-before-after-observation',measurement}};
  const environment = {binary:start.binary,sdk:start.sdk,platform:'offline',configuration:producer.dispatchSha256};
  const summary = writeReceipt(f.directory,'result/summary.json',producer);
  const receipt = {area:'120min',invocationId,identity,approval,summary,commit:f.third,tree:f.release.tree,...environment};
  const outcome = {id:invocationId,result:'PASS',firstFailure:null,reportedCleanup:'PASS',resourceHold:false,
    summarySha256:summary.sha256,summaryErrors:[],publishProducer:true,
    cleanup:{residualAtFinish:0,exitCode:0,groupAbsent:true,errors:[],signals:[]},
    areaEvidence:{files,...environment}};
  receipt.outcome=writeReceipt(f.directory,'outcome.json',outcome);
  const evidence={invocation:invocationId,status:'collected',cleanup:'returned',sourceVerified:true,firstFailure:null,
    identitySha256:identity.sha256,summarySha256:summary.sha256,sha256:receipt.outcome.sha256};
  const closed={...claim.reservation,status:'collected',cleanup:'returned',ended:'2026-01-01T02:03:00Z',
    invocation:invocationId,evidence};
  const writeLedger=(rows,extra={})=>writeReceipt(privateRoot,claim.featureFile,{feature:claim.unit,
    executionApprovals:[claim.approval],acceptanceRuns:rows,ownedRun:null,...extra});
  const read = (r=receipt,p=producer,o=outcome) => readOfficialArea(fs.realpathSync(f.directory),r,o,p,start.runner,privateRoot);
  fs.mkdirSync(path.dirname(path.join(privateRoot,claim.featureFile)),{recursive:true});
  assert.throws(()=>read(),err=>err.code==='ENOENT' && err.path===path.join(privateRoot,claim.featureFile));
  writeLedger([closed,closed]);
  assert.throws(()=>read(),/missing or duplicate 120 minute completion/);
  writeLedger([closed]);
  for(const [change,error] of [
    [m=>delete m.lifecycle,/missing controller lifecycle/],
    [m=>m.lifecycle[0].pidFile.text+=' ',/changed controller input/],
    [m=>m.lifecycle[0].exitFile.text+=' ',/unbound controller exit/],
    [m=>m.lifecycle[0].phases.start.text+=' ',/changed controller input/],
    [m=>m.lifecycle[0].phases.cleanup.text+=' ',/changed controller input/],
    [m=>m.lifecycle[0].phases.start=raw(JSON.stringify({...JSON.parse(phases.start.text),pid:43})),/foreign controller stage/],
    [m=>m.lifecycle[0].phases.cleanup=raw(JSON.stringify({...JSON.parse(phases.cleanup.text),groupReturned:false})),/abnormal cleanup/],
  ]){
    const bad=structuredClone(producer);
    change(bad.cleanup.measurement);
    assert.throws(()=>read(receipt,bad),error);
  }
  for (const rows of [[claim.reservation],[{...closed,status:'failed'}],[{...closed,ended:null}],
    [{...closed,cleanup:'unconfirmed'}],[{...closed,evidence:{...evidence,firstFailure:{stage:'failed'}}}],
    ...['identitySha256','summarySha256','sha256'].map(key=>[{...closed,evidence:{...evidence,[key]:hash('other')}}])]) {
    writeLedger(rows);
    assert.throws(()=>read());
  }
  writeLedger([closed],{executionApprovals:[]});
  assert.throws(()=>read(),/decision differs/);
  writeLedger([closed]);
  const qualified=read();
  assert.equal(qualified.files.has('approval-120.json'),false);
  assert(!qualified.files.has('storage/product-256.log'));
  const measures={checks:Object.fromEntries(['normal','error','boundary'].map((kind,i)=>{
    const name=['final.json','idle-1.json','post-2.json'][i];
    return [kind,{sources:[{file:'storage/'+name,sha256:hashes[name],lines:[1,1]}],
      observed:JSON.stringify(['offline '+name])}];
  }))};
  compareChecks(qualified.read,qualified.files,measures);
  const forged=structuredClone(measures);
  forged.checks.boundary.sources[0].sha256=hashes['final.json'];
  assert.throws(()=>compareChecks(qualified.read,qualified.files,forged),/unbound measurement/);
  assert.throws(()=>read(receipt,producer,{...outcome,cleanup:{residualAtFinish:1}}));
  assert.throws(()=>read(receipt,producer,{...outcome,failures:['first failure']}),/retained failures/);
  const trace = path.join(owner.root,'storage/trace');
  fs.appendFileSync(trace,' ');
  assert.throws(()=>qualified.read('storage/trace'),/storage changed after seal/);
  assert.throws(()=>read(),/changed storage evidence/);
  fs.writeFileSync(trace,'offline trace');
  // 결과와 영수증을 함께 다시 봉인해도 독립 종료 행과 달라진다.
  // 단조시간과 충돌하는 구간은 시간 대조에서, 길이가 같은 구간 이동은 독립 종료 원문에서 검출한다.
  assert.throws(()=>read(receipt,{...producer,runEndedAt:'2026-01-01T00:02:10Z'}),/runner wall interval/);
  const altered={...producer,wallSamples:samples(1000),runStartedAt:'2026-01-01T00:02:01Z',runEndedAt:'2026-01-01T02:02:01Z'};
  const replacement=writeReceipt(f.directory,'altered/summary.json',altered);
  const rewritten={...outcome,summarySha256:replacement.sha256};
  const rewrittenReceipt={...receipt,summary:replacement,outcome:writeReceipt(f.directory,'altered-outcome.json',rewritten)};
  for (const file of Object.keys(files)) fs.copyFileSync(path.join(owner.root,file),
    path.join(f.directory,'altered',file));
  assert.throws(()=>read(rewrittenReceipt,altered,rewritten),/completed summary differs/);
  // 원본·종료 결과·예약의 지문을 함께 갱신해도 시계 표본의 의미 오류는 거부한다.
  for(const omit of [true,false]){
    const bad=structuredClone(producer);
    if(omit)delete bad.wallSamples;
    else bad.wallSamples.end.beforeNs=bad.wallSamples.start.beforeNs;
    const summary=writeReceipt(f.directory,'altered/summary.json',bad);
    const result={...outcome,summarySha256:summary.sha256};
    const updated={...receipt,summary,outcome:writeReceipt(f.directory,'altered-outcome.json',result)};
    writeLedger([{...closed,evidence:{...evidence,summarySha256:summary.sha256,sha256:updated.outcome.sha256}}]);
    assert.throws(()=>read(updated,bad,result),omit?/missing runner wall samples/:/overlapping runner wall samples/);
  }
  writeLedger([closed]);
  assert.throws(()=>read({...receipt,approval:undefined}));
  assert.throws(()=>read({...receipt,tree:f.initial}));
  assert.throws(()=>read(receipt,{...producer,authorization:{...authorization,candidate:undefined}}),/candidate differs/);
  assert.throws(()=>read(receipt,{...producer,ports:{http:1}}),/foreign 120 minute artifact/);
  fs.appendFileSync(originalApproval,' ');
  assert.throws(()=>read(),/original reservation differs/);
  fs.writeFileSync(originalApproval,JSON.stringify(claim));
  for (const file of ['independent.json','identity.json','outcome.json','result/summary.json',
    ...Object.keys(files).map(name=>'result/'+name)]) {
    const target = path.join(f.directory,file);
    const raw = fs.readFileSync(target);
    fs.appendFileSync(target,' ');
    assert.throws(()=>read());
    fs.writeFileSync(target,raw);
  }
  console.log('longrun-contract-only',JSON.stringify({fixture:true,first:failure.failedCase,
    phases:failure.phases.map(({id,status})=>[id,status]),exit:stopped.status,
    rejected:['reservation','failed','unconfirmed-cleanup','lost-approval','wrong-candidate','changed-bytes','residual','storage-substitution']}));
});

test('a restored input and a forwarded approval cannot become original observations',t=>{
  const f=fixture(t);
  const identity=Object.fromEntries(['source','binary','sdk','model','configuration','runner','fixture','oracle'].map(k=>[k,hash(k)]));
  identity.platform='fixture-platform';
  const claims=[{id:'packet',inputs:[packet],identity,result:'PASS'}],runId='first';
  const measured=writeReceipt(f.directory,'first.json',{commit:f.initial,claims,runId});
  function check(commit,change={}){
    const current=writeReceipt(f.directory,'today.json',{commit,claims,runId,...change});
    return assessEvidence(f.root,{runId,measured,current,claimIds:['packet']},commit,f.directory);
  }
  assert.equal(check(f.second).disposition,'retained');
  assert.equal(check(f.second,{inheritedFrom:'previous'}).disposition,'undetermined');
  assert.equal(check(f.second,{claims:[{...claims[0],result:'FAIL'}]}).disposition,'invalidated');
  write(f.root,packet,'initial\n');
  git(f.root,'commit','-am','Restore original bytes');
  const reverted=git(f.root,'rev-parse','HEAD');
  assert.deepEqual(check(reverted).claims[0].changedInputs,[packet]);
  assert.equal(check(reverted).disposition,'invalidated');
});

test('focused reservations match inherited claims before replacing the canonical build',()=>{
  const source=String.raw`
import runpy,sys
decide=runpy.run_path(sys.argv[1])['focused_scope']
origin={'commit':'a'*40,'tree':'b'*40}
grant={'candidate':origin['commit'],'tree':origin['tree'],'noRetry':True,'official':[3,3],
       'media':[],'browser':['live'],'conditional':{},'focused':[7,8],'inheritedFocused':['v420-search']}
plan=dict(origin,order=['live'],official=0,priorL2=7,maxL2=8)
scope={'evidence':[dict(runId='first',campaign='p',claimIds=['v420-search','cleanMacOS'])],
       'inherit':['first/v420-search','first/cleanMacOS']}
def invoke(g,sc):
    return decide(plan,g,dict(officialExecutions=3,finalAcceptanceFocused=[]),
                  dict(executions={'L2':7},processOwnership=[],finalAcceptanceFocused=[]),'live','plan','grant',sc)
assert invoke(grant,scope)==(origin,8)
for g,sc in [(dict(grant,inheritedFocused=[]),scope),(dict(grant,searchReference={}),scope),
             (dict(grant,inheritedFocused=['unknown']),scope),(grant,dict(scope,inherit=[])),
             (dict(grant,inheritedFocused=['live']),dict(scope,inherit=['first/live'],
                 evidence=[dict(runId='first',campaign='p',claimIds=['live'])]))]:
    try: invoke(g,sc)
    except ValueError as error: assert 'inherited' in str(error)
    else: raise AssertionError('invalid inherited selection')
`;
  execFileSync('python3',['-IB','-c',source,path.join(scripts,'official_run.py')]);
});
