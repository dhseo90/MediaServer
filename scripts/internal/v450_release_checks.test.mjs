// 파일 용도: 현행 inventory의 필수 범위와 실제 출시 dispatch의 양방향 결속 반례.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {v450ReleaseCommands,validateV450ReleaseRegistration,validateV450ReadinessScope} from './v450_release_checks.mjs';
const root=new URL('../../',import.meta.url).pathname;
const inventory=fs.readFileSync(root+'docs/project-feature-test-inventory.md','utf8');
test('V450-E03 R55-F2 current required IDs have executed dedicated scopes',()=>{
  const current=['current-product','safety-compat'].flatMap(kind=>inventory.match(new RegExp('<!-- v450-'+kind+': ([A-Z0-9 ]+) -->'))[1].split(' ').map(id=>'V450-'+id));
  const result=validateV450ReleaseRegistration(root);
  assert.deepEqual(current.filter(id=>!result.linkedIds.includes(id)),[],'missing mandatory dedicated regression');
});
for(const id of ['V450-K05','V450-K07','V450-K08','V450-U02','V450-E03','V450-M01']){
  test('V450-E03 rejects omitted dedicated command '+id,()=>{
    const plan=v450ReleaseCommands().filter(c=>!c.featureIds.includes(id));
    assert.throws(()=>validateV450ReleaseRegistration(root,inventory,plan),/missing mandatory scope/);
  });
  test('V450-E03 rejects kept ID with another existing command '+id,()=>{
    const plan=v450ReleaseCommands();const row=plan.find(c=>c.featureIds.includes(id));row.args=['scripts/internal/verify_va_review.sh'];row.file='bash';
    assert.throws(()=>validateV450ReleaseRegistration(root,inventory,plan),/missing dedicated command\/options/);
  });
}
for(const [id,option] of [['V450-M01','residency'],['V450-K07','--observations'],['V450-U02','--http'],['V450-E03','--v450-plan-only']])test('V450-E03 rejects missing '+option,()=>{
  const plan=v450ReleaseCommands();plan.find(c=>c.featureIds.includes(id)).args.pop();
  assert.throws(()=>validateV450ReleaseRegistration(root,inventory,plan),new RegExp('missing dedicated command/options '+id));
});
for(const [file,old,reason] of [
  ['verify_va_review_bound_record.py',"run([str(root / 'smoke'), str(root / 'core'), '--core-only', 'unused'])",'K05'],
  ['verify_va_review_bound_record.py','--bound-read','K08'],
  ['verify_evidence_package.sh',"subprocess.run([str(root/'evidence-smoke'), str(root), 'readback'], check=True",'K07'],
  ['verify_va_review_confirmed.py',"run(['node',str(repo/'scripts/internal/va_review_confirmed_http.mjs')],timeout=240,env=env)",'U02'],
  ['verify_v390_test_acceptance_bundle_contract.mjs','testV450ReleaseRegistration(rootDir);','E03']
])test('V450-E03 rejects removed actual subcall '+reason+' '+file,()=>{
  const read=path=>{const source=fs.readFileSync(root+path,'utf8');return path==='scripts/internal/'+file?source.replace(old,'removed-scope'):source;};
  assert.throws(()=>validateV450ReleaseRegistration(root,inventory,v450ReleaseCommands(),read),new RegExp('missing transitive scope '+reason));
});
const browserFile = 'scripts/internal/va_review_confirmed_http.mjs';
const browserLaunch = 'browser=await playwright.chromium.launch(';
for (const [name, remove, expected] of [
  ['initial missing', [0], /missing transitive scope U02 initial browser/],
  ['restart missing', [1], /missing transitive scope U02 restart browser/],
  ['both missing', [0, 1], /missing transitive scope U02 initial browser/],
]) {
  test('V450-E03 rejects U02 browser flow with ' + name, () => {
    const source = fs.readFileSync(root + browserFile, 'utf8');
    const parts = source.split(browserLaunch);
    assert.equal(parts.length, 3, 'fixture requires the initial and restart browser calls');
    const mutated = parts[0] + parts.slice(1).map((part, index) =>
      (remove.includes(index) ? 'browser=await removedBrowserCall(' : browserLaunch) + part).join('');
    const read = file => file === browserFile ? mutated : fs.readFileSync(root + file, 'utf8');
    assert.throws(() => validateV450ReleaseRegistration(root, inventory, v450ReleaseCommands(), read), expected);
  });
}
for(const change of ['undefined','duplicate','bad-reference'])test('V450-E03 rejects '+change,()=>{
  const plan=v450ReleaseCommands();if(change==='undefined')plan[0].featureIds.push('V450-Z99');else if(change==='duplicate')plan[0].featureIds.push(plan[0].featureIds[0]);else plan[0].proof='README.md';
  assert.throws(()=>validateV450ReleaseRegistration(root,inventory,plan));
});

// E03 범위 반례는 제품 없는 선언 검사이며 실제 장시간 PASS를 생성하지 않는다.
const scopePattern=/<!-- v450-readiness120: (\{[^\n]+\}) -->/;
const scopeFixture=change=>inventory.replace(scopePattern,(_,json)=>{
  const scope=JSON.parse(json);change(scope);return '<!-- v450-readiness120: '+JSON.stringify(scope)+' -->';
});
const scopeSource=file=>fs.readFileSync(root+file,'utf8');
test('V450-E03 release scope keeps inactive model and general120 separate',()=>{
  const result=validateV450ReleaseRegistration(root);
  assert.equal(result.readiness120.activeModel.disposition,'DEFERRED_UNTIL_MODEL_ADOPTION');
  assert.equal(result.readiness120.generalMedia.required,true);
  assert.equal(result.scope,'registration-not-independent-approval');
});
for(const [name,change,error] of [
  ['inactive model marked PASS',s=>{s.activeModel.status='PASS';},/cannot grant active model PASS/],
  ['general120 substituted for model',s=>{s.activeModel.evidenceKind='general-media-120min';},/cannot replace active model evidence/],
  ['inactive model waives general120',s=>{s.generalMedia.required=false;},/still require general120/],
  ['historical FAIL or NOT_RUN promoted',s=>{s.historyResultPolicy='convert-fail-and-not-run-to-pass';},/must not be reclassified/],
  ['scope declaration grants general PASS',s=>{s.generalMedia.status='PASS';},/cannot grant general120 PASS/],
])test('V450-E03 rejects '+name,()=>assert.throws(()=>validateV450ReleaseRegistration(root,scopeFixture(change)),error));
test('V450-E03 future product adoption requires the original active gate',()=>{
  const adopted=file=>scopeSource(file).replace('ModelExecutionRestriction(){return "review-model-not-adopted";}','ModelExecutionRestriction(){return "";}');
  const fixture=scopeFixture(s=>{s.modelExecution='adopted';s.activeModel.disposition='REQUIRED';});
  assert.equal(validateV450ReadinessScope(fixture,adopted).activeModel.requiredOnAdoption,true);
  const missing=fixture.replace('"requiredOnAdoption":true','"requiredOnAdoption":false');
  assert.throws(()=>validateV450ReadinessScope(missing,adopted),/mandatory active model gate/);
});
