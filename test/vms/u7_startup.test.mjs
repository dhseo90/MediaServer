// 파일 용도: 제품·브라우저 기동 없이 집중 SDK 결속, 응답·보관 판독과 미기동 정리를 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {checkRegistry,testOnlyDelta} from './focused_sdk.mjs';
import {registeredResponseAudit,registeredResponseFields} from '../../scripts/internal/v390_ui_native_adapter.mjs';
import {evaluateRegisteredBrowserCallback} from '../../scripts/internal/v390_ui_browser_callback_boundary.mjs';
import {reviewSeedReadbackPath} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {buildCaseCleanupAttestation} from '../../scripts/internal/v390_ui_diagnostic_lifecycle_lib.mjs';
import {buildDiagnosticSelectionContract,validateDiagnosticSelectionContract,
  diagnosticSelectionModeForArtifactSchema} from '../../scripts/internal/v390_ui_diagnostic_selection_registry.mjs';

const httpBase = 'http://127.0.0.1:8765';
const who = {role:'operator',authenticated:true,scopes:['ops:read']};
const endpoint = '/ops/api/runtime/status';
const status = {ok:true,debugCounters:{rtspMediaConfiguredCount:2,analysisTapReuseKey:''}};
const sourcesPath = '/owned/registry/sources.json';
const registry = {status:'registry',storagePath:sourcesPath,
  sources:[{recording:{enabled:false,storagePath:'owned/one'}}]};
function inspect(role='operator',caseId='EVT-023') {
  const audit = registeredResponseAudit(['debugCounters','storagePath','stackTrace','password'],
    {httpBase,role,caseId,sourcesPath});
  async function get(url,data,{code=200,method='GET',cookie='fixture',type='application/json'}={}) {
    const request = {headerValue:async () => cookie && 'media_server_session='+cookie};
    const row = {status:code,method};
    audit.observe(request,{url:()=>new URL(url,httpBase).href,headers:()=>({'content-type':type}),
      body:async()=>Buffer.from(typeof data==='string' ? data : JSON.stringify(data))},row);
    await audit.terminal(request,'finished');
    return row;
  }
  return {audit,get};
}

test('운영자 허용 필드는 동일 세션·scope·GET·성공 경로와 실제 직렬화 위치에 한정한다',async()=>{
  const {audit,get} = inspect();
  const row = await get(endpoint,status);
  await get('/ops/api/sources',registry);
  assert.throws(()=>audit.verify());
  await get('/auth/whoami',who);
  audit.verify();
  assert.equal(row.observation.scoped.field,'debugCounters');
  assert(!JSON.stringify(audit.responses).includes('fixture'));
  for (const [url,body,opts={},principal=who,role='operator'] of [
    [endpoint,status,{},who,'viewer'],[endpoint,status,{}, {...who,role:'viewer'}],
    [endpoint,status,{}, {...who,authenticated:false}],[endpoint,status,{}, {...who,scopes:[]}],
    [endpoint,status,{cookie:'other'}],[endpoint,status,{cookie:''}],[endpoint,status,{method:'POST'}],
    [endpoint,status,{code:403}],['https://example.invalid'+endpoint,status],['/ops/api/other',status],
    [endpoint,{...status,more:status}],[endpoint,{...status,debugCounters:{...status.debugCounters,secret:1}}],
    [endpoint,{...status,debugCounters:{rtspMediaConfiguredCount:'2'}}],
    [endpoint,{...status,error:{password:'fixture'}}],
    [endpoint,'{"password":1,"pass\\u0077ord":2}'],[endpoint,''],[endpoint,null,{code:403,type:'text/plain'}],
    ['/ops/api/sources',{...registry,storagePath:'/unowned'}],
    ['/ops/api/sources',{...registry,sources:[{recording:{storagePath:'../escape'}}]}],
    ['/ops/api/sources',{...registry,other:{storagePath:sourcesPath}}],
  ]) {
    const candidate = inspect(role);
    await candidate.get('/auth/whoami',principal);
    await candidate.get(url,body,opts);
    assert.throws(()=>candidate.audit.verify());
  }
});

test('목표 404는 운영자 준비 응답으로 대체할 수 없다',async()=>{
  for (const [code,text,pass] of [[404,'Not Found',true],[404,'storagePath',false],[404,'',false],[200,'OK',false]]) {
    const {audit,get} = inspect('operator','SAFE-016');
    await get('/auth/whoami',who);
    await get('/ops/api/sources',registry);
    assert.throws(()=>audit.verify());
    await get('/__v390-undefined-route__',text,{type:'text/plain',code});
    if (pass) audit.verify();
    else assert.throws(()=>audit.verify());
  }
});

test('리다이렉트 콜백은 fetch 한 번의 끝까지 기다리며 읽기 실패를 전파한다',async()=>{
  for (const kind of ['login','logout']) for (const success of [true,false]) {
    let requests = 0, reads = 0;
    const fetch = async () => {
      requests++;
      return {ok:true,status:200,redirected:true,url:httpBase+(kind==='login'?'/ops/home':'/login'),
        headers:{get:()=> 'text/html; charset=utf-8'},arrayBuffer:async()=>{
          reads++;
          if (!success) throw Error('unavailable');
          return Buffer.from('<html></html>');
        }};
    };
    const target = {evaluate:(fn,arg)=>vm.runInNewContext('('+fn.toString()+')(arg)',
      {arg,fetch,URL,URLSearchParams,location:{origin:httpBase}})};
    const reply = evaluateRegisteredBrowserCallback(target,'runtime.'+kind,
      kind==='login'?{username:'fixture',password:'fixture'}:{});
    if (success) assert.equal((await reply).status,200);
    else await assert.rejects(reply,/unavailable/);
    assert.deepEqual([requests,reads],[1,1]);
  }
});

test('보관 검토는 소유 사건으로만 조회하며 활성 검토는 범위를 확대하지 않는다',()=>{
  const owner = {kind:'event-record',identity:'one/two',role:'archive'};
  for (const role of ['archive','related','primary']) {
    assert.equal(reviewSeedReadbackPath(owner.identity,{...owner,role}),
      '/ops/api/events/reviews/one%2Ftwo?includeArchives='+(role==='archive'?1:0));
  }
  assert.throws(()=>reviewSeedReadbackPath('other',owner));
  assert.throws(()=>reviewSeedReadbackPath(owner.identity,{...owner,role:'unknown'}));
});

test('준비 실패의 미생성, 반환 실패, 기동 후 정상 반환을 구분한다',()=>{
  for (const [created,attempted,failed,pass] of [[false,false,false,true],[true,false,false,false],
    [true,true,true,false],[true,true,false,true]]) {
    const a = buildCaseCleanupAttestation({primaryFailure:Error('fixture'),caseRuntimeRestored:true,
      browserContextCreated:created,browserCloseAttempted:attempted,browserCloseFailure:failed});
    assert.equal(a.pass,pass);
    assert.equal(a.browserContextClosed,created && pass);
    assert(a.primaryFailurePreserved);
  }
});

test('집중 선별은 현재 manifest 순서를 고정하며 원래 36건과 구분한다',()=>{
  const read = name => JSON.parse(fs.readFileSync(new URL(name,import.meta.url)));
  const manifestCaseIds = read('../fixtures/v390_ui_native_exact_cases.json').cases.map(x=>x.caseId);
  for (const [name,n] of [['u7_response_impact.json',23],['u7_startup_impact.json',17],['u7_integrated_impact.json',36]]) {
    const {schema,caseIds} = read(name), mode = diagnosticSelectionModeForArtifactSchema(schema);
    assert.equal(caseIds.length,n);
    assert.deepEqual(manifestCaseIds.filter(i=>caseIds.includes(i)),caseIds);
    const check = selectedIds => validateDiagnosticSelectionContract(
      buildDiagnosticSelectionContract({mode,selectedIds}),{expectedMode:mode,manifestCaseIds});
    check(caseIds);
    assert.throws(()=>check([...caseIds].reverse()));
    assert.throws(()=>check(caseIds.slice(1)));
  }
});

test('집중 전이는 빌드와 SDK 변경, 등록 외 파일을 거부한다',()=>{
  assert(testOnlyDelta(['docs/development-backlog.md','test/vms/bundle_browser.mjs']));
  for (const other of ['frontend/dist/ops/app.js','CMakeLists.txt','src/example.cpp',
    'packaging/native-memory/example.patch','scripts/internal/env_common.sh','test/vms/unregistered.mjs']) {
    assert(!testOnlyDelta(['test/vms/bundle_browser.mjs',other]));
  }
});

test('지문을 고정한 캐시는 scanner·경로·아키텍처·플러그인·registry의 바뀐 입력을 거부한다',t=>{
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'registry-contract-')));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const sha = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const cache = temp+'/cache', prefix = temp+'/prefix', plugins = prefix+'/lib/gstreamer-1.0';
  const scanner = prefix+'/libexec/gstreamer-1.0/gst-plugin-scanner', plugin = plugins+'/test.so';
  for (const dir of [cache,plugins,path.dirname(scanner)]) fs.mkdirSync(dir,{recursive:true,mode:0o700});
  for (const f of [scanner,plugin]) fs.writeFileSync(f,'test');
  const identity = f => {
    const stat = fs.statSync(f,{bigint:true});
    return [f,4,Number(stat.mtimeNs),...(f===plugin?[Number(stat.ino)]:[]),sha(f)];
  };
  const repr = JSON.stringify({machine:os.machine(),schema:1,roots:[plugins],
    scanner:identity(scanner),plugins:{'0000/test.so':identity(plugin)}});
  const manifest = createHash('sha256').update(repr).digest('hex');
  const bundle = cache+'/v1-'+manifest, link = bundle+'/plugins/0000/test.so';
  fs.mkdirSync(path.dirname(link),{recursive:true,mode:0o700});
  fs.writeFileSync(bundle+'/manifest.json',repr);
  fs.writeFileSync(bundle+'/registry.bin','private');
  fs.symlinkSync(plugin,link);
  const stat = fs.statSync(cache);
  const proof = {prefix,cache,manifest,registry:sha(bundle+'/registry.bin'),arch:os.machine(),
    release:os.release(),platform:process.platform,profile:'headless',sdk:'sdk',owner:[stat.dev,stat.ino]};
  const verify = change => checkRegistry({...proof,...change},{prefix,sdk:'sdk'});
  assert.equal(verify(),cache);
  for (const key of ['owner','sdk','arch','prefix','release','cache','manifest','profile','registry']) {
    assert.throws(()=>verify({[key]:'changed'}));
  }
  fs.unlinkSync(link);
  fs.symlinkSync(scanner,link);
  assert.throws(()=>verify());
  fs.unlinkSync(link);
  fs.symlinkSync(plugin,link);
  fs.writeFileSync(scanner,'fake');
  assert.throws(()=>verify());
  fs.writeFileSync(scanner,'test');
  fs.writeFileSync(plugin,'fake');
  assert.throws(()=>verify());
});

test('소유 worker만 SDK 결속을 전달받고 제품과 브라우저에는 전달되지 않는다', async()=>{
  const {workerEnvironment} = await import('./bundle_browser.mjs');
  const {secretStrippedProcessEnv} = await import('../../scripts/internal/v390_acceptance_ui_environment.mjs');
  const proof = {MEDIA_SERVER_FOCUSED_SDK_RECEIPT:'/private/example',MEDIA_SERVER_FOCUSED_SDK_SHA256:'a'.repeat(64)};
  const child = workerEnvironment({...proof,UNRELATED:'ignored',GST_REGISTRY:'untrusted'});
  assert.deepEqual(child,proof);
  assert.deepEqual(secretStrippedProcessEnv(child),{});
  for (const key of Object.keys(proof)) {
    const partial = {...proof};
    delete partial[key];
    assert.notDeepEqual(workerEnvironment(partial),proof);
  }
});

test('초기 브라우저 획득 중 실패는 최초 오류와 각 반환 결과를 보존한다', async()=>{
  const {acquireNativePage} = await import('../../scripts/internal/v390_ui_native_adapter.mjs');
  for (const phase of ['launch','context','route','navigation','failed-close']) {
    const failure = new Error(phase), calls = [];
    await assert.rejects(acquireNativePage(async owner => {
      if (phase === 'launch') throw failure;
      owner.browser = {close:async()=>calls.push('browser')};
      if (phase === 'context') throw failure;
      owner.context = {close:async()=>{
        calls.push('context');
        if (phase === 'failed-close') throw Error('close failed');
      }};
      throw failure;
    }),error=>error === failure);
    const state = failure.openCleanup;
    assert.equal(state.launched,phase!=='launch');
    assert.equal(state.browserClosed,state.launched);
    assert.equal(state.contextCreated,!['launch','context'].includes(phase));
    assert.equal(state.contextClosed,state.contextCreated && phase!=='failed-close');
    assert.deepEqual(calls,state.contextCreated?['context','browser']:state.launched?['browser']:[]);
  }
});

const protectedKeys=['clientNoticeSent','cloudProviderContacted','vlmProviderCalled','username'];
test('registered response impact follows all canonical exclusions, not just prior failures',()=>{
  const read = name=>JSON.parse(fs.readFileSync(new URL(name,import.meta.url)));
  const definitions = new Map(read('../fixtures/current_feature_registry.json').features.map(f=>[f.id,f]));
  const cases = read('../fixtures/v390_ui_native_exact_cases.json').cases;
  assert.equal(cases.length,424);
  const selected = cases.filter(c=>registeredResponseFields(definitions.get(c.caseId)?.expect.error)
    .some(k=>protectedKeys.includes(k)));
  assert(selected.every(c=>c.accountRole==='operator'));
  assert.deepEqual(selected.map(c=>c.caseId),read('./u7_response_impact.json').caseIds);
});

const principal = {...who,isAuthenticated:true,username:'owned-principal'};
const command='/ops/api/live-operations/command-plan';
const plan={ok:true,schema:'media-server.ops.v350-command-plan.v1',
  commandPlanCandidates:[{clientNoticeSent:false}],boundaries:{clientNoticeSent:false}};
async function readPolicy({identity=principal,role='operator',cookie='owned',method='GET',status=200,
  target=command,payload=plan,owner='owned',generation='run-one'}={}) {
  const audit=registeredResponseAudit([...protectedKeys,'tokenHash','password','credential'],{
    httpBase,caseId:'fixture',role,username:principal.username,generation,
    ownerSession:createHash('sha256').update('media_server_session='+owner).digest('hex')});
  async function send(route,body,value,method,status) {
    const request={headerValue:async()=>'media_server_session='+value};
    const row={method,status};
    audit.observe(request,{url:()=>httpBase+route,headers:()=>({'content-type':'application/json'}),
      body:async()=>Buffer.from(typeof body==='string'?body:JSON.stringify(body))},row);
    await audit.terminal(request,'finished');
  }
  await send(target,payload,cookie,method,status);
  if (identity) await send('/auth/whoami',identity,'owned','GET',200);
  assert(!/owned-principal|other-principal|media_server_session|private-marker/.test(JSON.stringify(audit.responses)));
  return audit;
}

test('authenticated self and exact inactive locations require one observed operator session',async()=>{
  const good=await readPolicy();
  good.verify();
  assert.deepEqual(good.responses[0].observation.decisions.map(d=>d.value),[false,false]);
  assert.equal(good.responses[1].observation.decisions[0].result,'self');
  const target='/ops/api/live-operations/field-evidence-intake';
  const intake={ok:true,schema:'media-server.ops.v350-field-evidence-intake.v1',
    boundaries:{cloudProviderContacted:false,vlmProviderCalled:false}};
  (await readPolicy({target,payload:intake})).verify();
  for(const options of [{role:'viewer'},{role:'admin'},{owner:'foreign'},{generation:''},
    {cookie:'foreign'},{status:403},{method:'POST'},{target:command+'?changed=1'},
    {target:'/ops/api/another'}, {identity:null}, {identity:{...principal,authenticated:false}},
    {identity:{...principal,username:'other-principal'}},{identity:{...principal,scopes:[]}},
    {identity:{...principal,username:null}},{identity:{...principal,passwordHistory:['private-marker']}},{identity:{...principal,role:'viewer'}},
    {identity:{...principal,other:{username:principal.username}}},
    {payload:{...plan,schema:'other'}},{payload:{...plan,boundaries:{}}},
    {payload:{...plan,boundaries:{clientNoticeSent:true}}},
    {payload:{...plan,boundaries:{clientNoticeSent:'false'}}},
    {payload:{...plan,nested:{clientNoticeSent:false}}},
    {payload:{...plan,commandPlanCandidates:[{}]}},
    {payload:{...plan,credential:'private-marker'}},{payload:{...plan,data:{tokenHash:'private-marker'}}},
    {payload:'{"username":"private-marker","username":false}'},
    {target,payload:{...intake,boundaries:{cloudProviderContacted:false}}},
    {target,payload:{...intake,boundaries:{cloudProviderContacted:true,vlmProviderCalled:false}}},
    {target,payload:{...intake,boundaries:{cloudProviderContacted:false,vlmProviderCalled:true}}}]) {
    const bad=await readPolicy(options);
    assert.throws(()=>bad.verify(),/incomplete/);
  }
});

test('review projection checks each occurrence, including the repeated timeline and selected detail',async()=>{
  const target='/ops/api/events/reviews?limit=25&offset=0';
  const item={incidentCommandHandoff:{schema:'media-server.ops.v350-incident-command-handoff.v1',
    boundaries:{clientNoticeSent:false}}};
  const workspace={schema:'media-server.ops.v320-unified-events-workspace.v1',
    resolutionQueue:[item],selectedDetail:item,resolutionTimeline:[item]};
  const data=w=>({status:'ops-event-review-inbox',schema:'media-server.ops.event-review-inbox.v1',unifiedResolutionWorkspace:w});
  (await readPolicy({target,payload:data(workspace)})).verify();
  for(const change of [{selectedDetail:null},{resolutionQueue:[{}]},{resolutionTimeline:[{clientNoticeSent:false}]}]) {
    const audit=await readPolicy({target,payload:data({...workspace,...change})});
    assert.throws(()=>audit.verify());
  }
});
