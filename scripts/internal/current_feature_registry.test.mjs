// 파일 용도: 격리 저장소에서 정상 등록·변조·실행 권한·현행 판정을 실제 소비자로 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {generateKeyPairSync,sign} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {attestationsFile,definitionsFile,digest,inventoryFile,manifestFile,projectRoot,splitInventory} from './current_feature_registry.mjs';
import {resolveValidationScope,delegatedAuthority,scopeDigest} from './validation_scope_lib.mjs';
import {evaluateLongrun120Decision} from './v390_longrun_evidence_measurement_lib.mjs';
import {parseFeatureRows} from './feature_implementation_manifest_lib.mjs';
import {validateReview4AppliedManifest} from './feature_semantic_evidence_lib.mjs';

const policyFile='test/fixtures/ui_fulltest_case_manifest_policy_v4.json';
const seed=fs.readFileSync(path.join(projectRoot,inventoryFile),'utf8');
const base=JSON.parse(fs.readFileSync(path.join(projectRoot,manifestFile)));
const canonical=JSON.parse(fs.readFileSync(path.join(projectRoot,policyFile))).cases.map(c=>c.testId);
const fixtureOwner='fixture-implementer',reviewer='fixture-reviewer';
const keys=generateKeyPairSync('ed25519');
const pem=keys.publicKey.export({type:'spki',format:'pem'});
const fingerprint=digest(keys.publicKey.export({type:'spki',format:'der'}));
const scenarios=new Map();
function scenario(id,run) {scenarios.set(id,run);}
function write(root,file,data) {
  const dest=path.join(root,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,typeof data==='string'?data:JSON.stringify(data));
}
function copy(root,file) {
  const dest=path.join(root,file);
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.copyFileSync(path.join(projectRoot,file),dest,fs.constants.COPYFILE_FICLONE);
}
function git(root,...args) {
  return execFileSync('git',args,{cwd:root,encoding:'utf8',env:{...process.env,GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:'/dev/null',GIT_AUTHOR_NAME:'Fixture',GIT_AUTHOR_EMAIL:'fixture@example.invalid',
    GIT_COMMITTER_NAME:'Fixture',GIT_COMMITTER_EMAIL:'fixture@example.invalid'}}).trim();
}
function proposed(id,ui=false) {
  return {id,version:'v4.6.0',owner:fixtureOwner,implemented:true,sources:['product/owner'],consumers:['product/reader'],
    runners:['tests/runner'],fixtures:['tests/fixture'],oracles:['tests/oracle'],action:'execute example readback',
    expect:{normal:'observed selected output',error:'observed refusal',boundary:'observed empty value'},
    areas:[ui?'actual-ui':'stabilization'],levels:['L0','L1','L3'],impacts:[ui?'ui':'contract'],changedPaths:[],
    uiCases:ui?[{id:id+'-CASE',role:'viewer',route:'/example',control:'submit',action:'read',oracle:'tests/oracle'}]:[]};
}
function scope(def,kind='new') {
  return {id:def.id,version:def.version,kind,longrun120:def.areas.includes('120min'),scope:'approved fixture operation',excluded:'all other operations'};
}
function inventory(scopes) {
  return seed+scopes.map(s=>'| `'+s.id+'` | '+s.version+' | '+s.kind+' | '+(s.longrun120?'필수':'비대상')+' | '+s.scope+' | '+s.excluded+' |\n').join('');
}
function store(root,defs,scopes=defs.map(d=>scope(d)),decisions=[]) {
  write(root,inventoryFile,inventory(scopes));
  write(root,definitionsFile,{schema:'media-server.current-feature-registry.v1',features:defs});
  write(root,attestationsFile,{schema:'media-server.current-feature-attestations.v1',decisions});
}
function approve(root,feature,evidence={}) {
  const {definition,scope,files}=feature;
  const review={schema:'media-server.current-feature-review.v1',id:feature.id,reviewer,decision:'approved',
    rationale:'Independent synthetic expected readback for registration tests',files,
    definitionSha256:digest(JSON.stringify({scope,definition}))};
  const raw=JSON.stringify(review);
  write(root,'test/fixtures/feature-reviews/'+feature.id+'.json',raw);
  const signed={id:feature.id,review:digest(raw),evidence,reviewer};
  return {...signed,signature:sign(null,Buffer.from(JSON.stringify(signed)),keys.privateKey).toString('base64')};
}
function passingBaseline(){
  return {schema:'media-server.ui-fulltest-evidence-policy-evaluation.v4',policyValidationResult:'PASS',
    sourceEvidenceSchema:'media-server.ui-automation-evidence.v4',uiFulltestPass:true,sourceSummarySha256:'a'.repeat(64),
    qualification:{qualifiedCaseIds:canonical,qualifiedCaseCount:424,evidenceEligibility:'eligible',uiFulltestPass:true},
    suiteClosure:{requestedExactCases:424,actualBrowserExecution:true,pass:424,fail:0,notRun:0,unsupported:0,unapprovedExclusions:0,manualIntervention:0}};
}
scenario('A',({registry,root})=>{
  assert.deepEqual(registry(root),[]);
  assert.equal(base.items.length,986);
  assert.deepEqual(validateReview4AppliedManifest({rows:parseFeatureRows(seed),manifest:base}),[]);
  assert.equal(digest(splitInventory(seed).historical),'4fcaf8e5e1a3fd5e62fd4c4975229fa225e814b8ae61adfc491c06cb36381c78');
});
for (const [name,ui] of [['B',false],['C',true]]) scenario(name,({root,registry})=>{
  const def=proposed('TEST-'+name,ui);
  store(root,[def]);const [pending]=registry(root);
  const att=approve(root,pending);store(root,[def],[pending.scope],[att]);
  const [f]=registry(root);assert(f.reviewed && f.coverageComplete);assert.equal(f.definition.uiCases.length,ui?1:0);
  assert.deepEqual(f.evidence,{});
});
scenario('D',({root,registry,readiness})=>{
  const def=proposed('TEST-D');def.implemented=false;def.sources=['product/future'];
  store(root,[def]);assert(!registry(root)[0].coverageComplete);assert.match(readiness(root,registry(root)).join(),/unimplemented/);
  def.implemented=true;def.sources=['product/owner'];store(root,[def]);assert.match(readiness(root,registry(root)).join(),/review-pending/);
  const f=registry(root)[0];store(root,[def],[f.scope],[approve(root,f)]);assert.match(readiness(root,registry(root)).join(),/not-run/);
});
scenario('E',({root,registry})=>{
  const d=proposed('TEST-E'),old=proposed('UI-020');
  for (const [defs,scopes] of [[[d,d],[scope(d)]],[[old],[scope(old)]],[[d],[]],[[],[scope(d)]],[[d],[scope(d),scope(d)]]]){
    store(root,defs,scopes);assert.throws(()=>registry(root));
  }
});
scenario('F',({root,registry})=>{
  const rows=parseFeatureRows(seed);
  assert(validateReview4AppliedManifest({rows:rows.slice(1),manifest:base}).length);
  const damaged={...base,review4ApprovalEnvelope:{...base.review4ApprovalEnvelope,approvalsDigest:'0'.repeat(64)}};
  assert(validateReview4AppliedManifest({rows,manifest:damaged}).length);
  write(root,inventoryFile,seed.replace('| UI-020 |','| UI-99999 |'));assert.throws(()=>registry(root),/historical inventory/);
});
scenario('G',({root,registry})=>{
  const shared='src/ingress/product_ui_css.cpp';
  const affected=['UI-020','UI-021'].map(id=>proposed(id,true));
  for (const d of affected) {
    d.sources.push(shared);d.changedPaths=[shared];
    const old=base.items.find(i=>i.id===d.id), proof=old.semanticEvidence.review4Proof;
    const paths=new Set([proof.verifier.file,...Object.values(proof.roles).map(r=>r.file),...(proof.trustBindings.dispatch.connectedFiles || []),
      old.sourceEvidence.file,old.uiEvidence?.file,old.verifierEvidence.file].filter(Boolean));
    for (const file of paths) if (!fs.existsSync(path.join(root,file))) copy(root,file);
  }
  // 격리 복제본에서 공유 소비자 한 개의 바이트를 교체한다.
  fs.unlinkSync(path.join(root,shared));write(root,shared,'synthetic changed shared source');
  const scopes=affected.map(d=>scope(d,'change'));
  store(root,[affected[0]],[scopes[0]]);assert.throws(()=>registry(root),/affected historical review UI-021/);
  store(root,affected,scopes);assert.deepEqual(registry(root).map(f=>[f.id,f.reviewed]),[['UI-020',false],['UI-021',false]]);
  affected[0].changedPaths=['product/owner'];store(root,affected,scopes);assert.throws(()=>registry(root),/historical change omitted/);
  assert.equal(base.items.filter(i=>!affected.some(d=>d.id===i.id)).length,984);
});
scenario('H',({root,registry,readiness})=>{
  const def=proposed('TEST-H');store(root,[def]);const f=registry(root)[0];
  const forged={...approve(root,f),signature:Buffer.alloc(64).toString('base64')};
  store(root,[def],[f.scope],[forged]);assert.throws(()=>registry(root),/signature invalid/);
  const raw=JSON.stringify({id:def.id,area:'stabilization',mode:'fixture',result:'PASS',fixture:true});
  write(root,'evidence/'+def.id+'/stabilization.json',raw);
  const signed=approve(root,f,{stabilization:digest(raw)});store(root,[def],[f.scope],[signed]);
  assert.match(readiness(root,registry(root),{evidenceRoot:path.join(root,'evidence')}).join(),/ineligible run/);
  write(root,'product/reader','altered consumer');assert.throws(()=>registry(root),/reviewed inputs changed/);
});
scenario('I',({root,registry,eligibility})=>{
  const d=proposed('TEST-I',true);store(root,[d]);const f=registry(root)[0];
  git(root,'init','-q');git(root,'add','product','tests');git(root,'commit','-qm','Synthetic focused inputs');
  const commit=git(root,'rev-parse','HEAD'),tree=git(root,'rev-parse','HEAD^{tree}'),invocationId='a'.repeat(32);
  const artifact=(file,data)=>{
    const raw=JSON.stringify(data);write(root,'evidence/'+file,raw);return {file,sha256:digest(raw)};
  };
  const evaluate=()=>eligibility({registryRoot:root,executionPassed:true,executionMode:'actual',canonicalCaseIds:canonical,policyEvaluation:passingBaseline()});
  assert.equal(evaluate().uiFulltestPass,false);
  const identity=artifact('identity.json',{id:invocationId,suite:'feature-ui',pid:17});
  const outcome=artifact('exit.json',{pid:17,pgid:17,exitCode:0,groupAbsent:true,errors:[],signals:[]});
  const checks=Object.fromEntries(Object.entries(d.expect).map(([k,v])=>[k,{result:'PASS',expected:v,observed:'synthetic observation '+k,
    oracle:d.oracles[0],oracleSha256:f.files[d.oracles[0]]}]));
  // 격리된 일회용 신뢰점에서만 적격 판정 알고리즘의 양성·음성 경계를 비교한다.
  for (const state of ['NOT_RUN','FAIL','PASS']) {
    const cases=d.uiCases.map(c=>({...c,result:state,oracleSha256:f.files[c.oracle]}));
    const observations=artifact('observations.json',{invocationId,featureId:d.id,fixture:false,mode:'actual-product',area:'actual-ui',result:'PASS',checks,cases});
    const summary=artifact('summary.json',{schema:'media-server.current-feature-ui-run.v1',featureId:d.id,mode:'actual-product',fixture:false,
      invocationId,result:'PASS',cleanup:{status:'PASS'},sourceProvenance:{commitSha:commit},actualBrowserExecution:true,
      runner:d.runners[0],runnerSha256:f.files[d.runners[0]],ownerOutcomeSha256:outcome.sha256,observationsSha256:observations.sha256});
    const receipt={id:d.id,area:'actual-ui',schema:'media-server.current-feature-execution.v1',mode:'actual-product',fixture:false,result:'PASS',
      cleanup:'PASS',firstFailure:null,commit,tree,invocationId,files:f.files,binary:'a'.repeat(64),sdk:'b'.repeat(64),configuration:'c'.repeat(64),
      platform:'synthetic-machine',expect:d.expect,outcomes:{normal:'PASS',error:'PASS',boundary:'PASS'},actualBrowserExecution:true,cases,
      identity,outcome,summary,observations};
    const pin=artifact(d.id+'/actual-ui.json',receipt);
    store(root,[d],[f.scope],[approve(root,f,{'actual-ui':pin.sha256})]);
    const result=evaluate();assert.equal(result.qualifiedCaseCount,424);
    assert.equal(result.uiFulltestPass,state==='PASS',result.reasons.join());
    assert.equal(result.finalEvidenceEligible,state==='PASS',result.reasons.join());
  }
});
scenario('J',({root})=>{
  const d=proposed('TEST-J');d.impacts=['lifetime'];d.areas=['stabilization','120min'];
  store(root,[d]);git(root,'init','-q');
  write(root,'.git/info/exclude','*\n');write(root,'VERSION','4.6.0\n');
  const snapshot=()=>{git(root,'add','-f',inventoryFile,definitionsFile,'product/owner','product/reader','VERSION');git(root,'commit','-qm','Synthetic fixture');return git(root,'rev-parse','HEAD');};
  const before=snapshot();write(root,'product/owner','changed fixture resource');const candidate=snapshot();
  const mapping={id:d.id,files:['product/owner'],consumers:d.consumers,longrun120:true};
  const input={schema:'media-server.validation-scope.v1',base:before,candidate,features:[mapping],evidence:[],inherit:[],releaseGate:false,userDirective:false,approval120:null};
  const plan=resolveValidationScope(root,input);
  assert(plan.mappedFeatureIds.includes(d.id));
  assert.equal(evaluateLongrun120Decision({scope:plan,runRequested:false}).executionDecision,'hold-awaiting-approval');
  const ref='refs/heads/fixture';git(root,'update-ref',ref,candidate);git(root,'remote','add','origin',root);
  input.release={base:before,head:candidate,ref,inspectionCommit:candidate,tree:git(root,'rev-parse','HEAD^{tree}')};
  write(root,'approval.json',input);let dispatches=0;
  assert.throws(()=>{delegatedAuthority(root,path.join(root,'approval.json'),scopeDigest(input));dispatches++;},/delegated 120-minute approval missing/);
  assert.equal(dispatches,0);
  for(const wrong of [{...mapping,id:'SAFE-212'},{...mapping,longrun120:false},{...mapping,consumers:['product/owner']}]){
    assert.throws(()=>resolveValidationScope(root,{...input,features:[wrong]}));
  }
});
scenario('K',({root,registry})=>{
  const d=proposed('TEST-K');store(root,[],[scope(d)]);
  assert.throws(()=>registry(root),/missing approved registration/);
  for(const file of ['scripts/internal/verify_feature_scope_decision_gate.mjs','scripts/internal/documentation_contract_lib.mjs',
    'scripts/internal/script_arg_utils.mjs','scripts/internal/script_dispatch_parser.mjs','docs/development-backlog.md','docs/stream-verification.md',
    'server.sh','scripts/internal/verify_script_inventory.mjs']){
    if (!fs.existsSync(path.join(root,file))) copy(root,file);
  }
  const cli=spawnSync(process.execPath,[path.join(root,'scripts/internal/verify_feature_scope_decision_gate.mjs')],{cwd:root,encoding:'utf8'});
  assert.equal(cli.status,1);assert.match(cli.stdout,/missing approved registration TEST-K/);
  const ci=fs.readFileSync(path.join(projectRoot,'.github/workflows/preflight.yml'),'utf8');
  assert(ci.includes('./server.sh verify-feature-inventory-coverage'));
  const consumers=['verify_feature_inventory_coverage','verify_project_feature_test_inventory','verify_feature_implementation_evidence'];
  for(const name of consumers) assert(fs.readFileSync(path.join(projectRoot,'scripts/internal/'+name+'.mjs'),'utf8').includes('validateImplementationManifest({'));
  for(const name of ['verify_v390_test_acceptance_bundle','verify_v390_final_evidence_integrity']) {
    assert(fs.readFileSync(path.join(projectRoot,'scripts/internal/'+name+'.mjs'),'utf8').includes('evaluateV390FullSuiteEligibility({'));
  }
});
for (const [name,run] of scenarios) test('P1-4 '+name,async()=>{
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'media-server-feature-registry-'));
  const previous=process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;
  try {
    copy(root,manifestFile);copy(root,policyFile);copy(root,'test/fixtures/feature_registration_base_blobs.json');
    const verifier='scripts/internal/current_feature_registry.mjs';
    const src=fs.readFileSync(path.join(projectRoot,verifier),'utf8');
    const trust='const enrolledReviewerKeys = Object.freeze({});';
    // 격리 설치본의 신뢰점에만 일회용 서명키를 올린다. 운영 파일과 키에는 접근하지 않는다.
    const pattern=/const enrolledReviewerKeys = Object\.freeze\(\{[^;]*?\}\);/s;
    assert(pattern.test(src));
    write(root,verifier,src.replace(pattern,trust.replace('{}',JSON.stringify({[reviewer]:fingerprint}))));
    copy(root,'scripts/internal/v390_full_suite_eligibility_lib.mjs');
    write(root,'test/fixtures/current_feature_reviewers.json',{schema:'media-server.current-feature-reviewers.v1',reviewers:[{id:reviewer,publicKey:pem}]});
    store(root,[]);
    for(const file of ['product/owner','product/reader','tests/runner','tests/fixture','tests/oracle'])write(root,file,'synthetic input '+file);
    process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT=path.join(root,'evidence');
    const {currentRegistry:registry,currentReadiness:readiness}=await import(pathToFileURL(path.join(root,verifier)));
    const {evaluateV390FullSuiteEligibility:eligibility}=await import(pathToFileURL(path.join(root,'scripts/internal/v390_full_suite_eligibility_lib.mjs')));
    await run({root,registry,readiness,eligibility});
  } finally {
    if(previous===undefined)delete process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT;else process.env.MEDIA_SERVER_VALIDATION_EVIDENCE_ROOT=previous;
    fs.rmSync(root,{recursive:true});assert(!fs.existsSync(root));
  }
});
