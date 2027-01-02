// 파일 용도: V450-E03/U02 출력 격리·조기 소스 결속·실패 전파의 모델 없는 반례.
import test from 'node:test';
import {EventEmitter} from 'node:events';
import {recorder, reviewAccessSettled} from './va_review_ui_trace.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawn,spawnSync,execFileSync} from 'node:child_process';
import {createReviewTestArtifacts,verifyReviewTestArtifacts,verifyFailedReviewCleanup,createStabilizationRoot,stabilizationArtifactRoot,stabilizationRunIdentity,recordReviewCleanup} from './va_review_test_artifacts.mjs';
import {runReviewSeed} from './va_review_seed_process.mjs';
import {v450ReleaseCommands,withV450ArtifactOutput} from './v450_release_checks.mjs';
import {collectSourceProvenanceWithAllowedArtifacts as collect} from './evidence_integrity_lib.mjs';
const repo=fs.realpathSync(new URL('../../',import.meta.url).pathname);
const parentSource=fs.readFileSync(path.join(repo,'scripts/internal/verify_v390_test_acceptance_bundle.mjs'),'utf8');
function fixture(fn){const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'media-server-artifact-contract-'));try{return fn(root);}finally{fs.rmSync(root,{recursive:true});}}
async function asyncFixture(fn){const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'media-server-artifact-contract-'));try{return await fn(root);}finally{fs.rmSync(root,{recursive:true});}}
function env(root,name='check'){return {MEDIA_SERVER_TEST_ARTIFACT_ROOT:root,MEDIA_SERVER_TEST_OUTPUT_DIR:path.join(root,name)};}
function success(output,extra={}){const r={status:'PASS',exit:0,cleanup:{rootAbsent:true},browser:{screenshots:[]},...extra};output.checkpoint(r);return r;}
const png=Buffer.from('89504e470d0a1a0a0000000d494844520000000200000003','hex');
for(const outcome of ['success','failure','signal','timeout','spawn-error','throw'])test('seed single-call output retained before cleanup: '+outcome,()=>fixture(root=>{
 const fake=path.join(root,'repo');fs.mkdirSync(path.join(fake,'build-gst-onnx'),{recursive:true});
 fs.writeFileSync(path.join(fake,'build-gst-onnx/libmedia_server_runtime.a'),'runtime');
 const binary=path.join(root,'fixture');fs.writeFileSync(binary,'fixture');
 const store=path.join(root,'store');fs.mkdirSync(store);const output=createReviewTestArtifacts(repo,env(root));let calls=0;
 const launch=(command,args,options)=>{++calls;assert.equal(command,binary);assert.deepEqual(args,[store,'--confirmed-seed','unused']);
  assert.equal(options.cwd,fake);assert.equal(options.timeout,10000);assert.equal(options.maxBuffer,1024*1024);
  fs.writeFileSync(path.join(store,'partial.evp'),'incomplete');
  const error=Object.assign(new Error('seed '+store),{code:outcome==='timeout'?'ETIMEDOUT':'ENOENT'});
  if(outcome==='throw')throw error;
  return {status:outcome==='success'?0:outcome==='failure'?1:null,signal:outcome==='signal'?'SIGTERM':null,
   error:['timeout','spawn-error'].includes(outcome)?error:undefined,stdout:Buffer.from('created=0 error="actual-builder-error"'),stderr:Buffer.from('rtsp://test.invalid/source '+store)};};
 const call=()=>runReviewSeed({fixture:binary,root:store,mode:'--confirmed-seed',repo:fake,artifacts:output},launch);
 if(outcome==='success')call();else assert.throws(call,/preparation failed/);
 assert.equal(calls,1);const record=JSON.parse(fs.readFileSync(path.join(output.outputDir,'confirmed-seed.json')));
 assert(record.final.files.some(x=>x.path==='partial.evp'));assert.equal(record.initial.files.length,0);
 assert(fs.existsSync(path.join(store,'partial.evp')),'diagnostic helper never removes failure root');
 assert.equal(record.exitCode,outcome==='success'?0:outcome==='failure'?1:null);
 const stderr=fs.readFileSync(path.join(output.outputDir,'confirmed-seed.stderr'),'utf8');assert(!stderr.includes('rtsp://')&&!stderr.includes(store));
 if(outcome!=='throw')assert(fs.readFileSync(path.join(output.outputDir,'confirmed-seed.stdout'),'utf8').includes('actual-builder-error'));
 assert.throws(()=>output.write('../escape','x'));assert.throws(()=>output.write('confirmed-seed.json','overwrite'));
 assert.throws(()=>output.write('oversize.txt','x'.repeat(1024*1024+1)),/limit/);
}));
for(const kind of ['maxBuffer-chunk','redaction-expansion'])test('seed output limit preserves both streams and exit cause: '+kind,()=>fixture(root=>{
 const fake=path.join(root,'repo');fs.mkdirSync(path.join(fake,'build-gst-onnx'),{recursive:true});
 fs.writeFileSync(path.join(fake,'build-gst-onnx/libmedia_server_runtime.a'),'runtime');
 const binary=path.join(root,'fixture');fs.writeFileSync(binary,'fixture');
 const store=path.join(root,'store');fs.mkdirSync(store);const output=createReviewTestArtifacts(repo,env(root));let calls=0;
 const raw=Buffer.from(kind==='maxBuffer-chunk'?'x'.repeat(1024*1024+65536):'/Users/a '.repeat(110000));
 const launch=()=>{++calls;return {status:kind==='maxBuffer-chunk'?null:0,signal:kind==='maxBuffer-chunk'?'SIGTERM':null,
  error:kind==='maxBuffer-chunk'?Object.assign(new Error('maxBuffer exceeded'),{code:'ENOBUFS'}):undefined,
  stdout:raw,stderr:Buffer.from('original failure details')};};
 assert.throws(()=>runReviewSeed({fixture:binary,root:store,mode:'--seed',repo:fake,artifacts:output},launch),/preparation failed/);
 const record=JSON.parse(fs.readFileSync(path.join(output.outputDir,'seed.json')));assert.equal(calls,1);
 assert.equal(record.stdout.originalBytes,raw.length);assert.equal(record.stdout.bytes,1024*1024);assert(record.stdout.truncated);
 assert.equal(record.stderr.truncated,false);assert.equal(fs.readFileSync(path.join(output.outputDir,'seed.stderr'),'utf8'),'original failure details');
 assert.equal(record.spawnError?.code??null,kind==='maxBuffer-chunk'?'ENOBUFS':null);
 assert.equal(record.signal,kind==='maxBuffer-chunk'?'SIGTERM':null);assert(fs.existsSync(store));
}));
test('parent allocates distinct run/check roots and native screenshots/checkpoints keep bytes',()=>asyncFixture(async root=>{
  const runDir=path.join(root,'runs','current');fs.mkdirSync(runDir,{recursive:true});
  const specs=v450ReleaseCommands().map(s=>withV450ArtifactOutput(s,{artifactRoot:root,runDir})).filter(s=>s.env.MEDIA_SERVER_TEST_OUTPUT_DIR);
  assert.equal(specs.length,2);assert.notEqual(specs[0].env.MEDIA_SERVER_TEST_OUTPUT_DIR,specs[1].env.MEDIA_SERVER_TEST_OUTPUT_DIR);
  for(const spec of specs){const output=createReviewTestArtifacts(repo,spec.env);const shot=await output.screenshot({screenshot:async()=>png},'panel.png',{theme:'dark'});success(output,{browser:{screenshots:[shot]}});assert.equal(verifyReviewTestArtifacts(output.outputDir).screenshots,1);assert.equal(shot.pixelWidth,2);assert.equal(shot.pixelHeight,3);
    output.checkpoint({status:'RUNNING',progress:1});assert.throws(()=>verifyReviewTestArtifacts(output.outputDir),/child failed/);success(output);}
}));
test('standalone output is owned temporary and survives runtime cleanup',()=>{
 const output=createReviewTestArtifacts(repo,{});try{assert(output.outputDir.startsWith(fs.realpathSync(os.tmpdir())+'/media-server-review-artifacts-'));success(output);verifyReviewTestArtifacts(output.outputDir);}finally{fs.rmSync(output.outputDir,{recursive:true});}
});
for(const kind of ['missing-root','missing-output','traversal','outside','repository-source','version-root','collision','symlink-parent','write-failure'])test('reject before runner launch: '+kind,()=>fixture(root=>{
 const e=env(root);
 if(kind==='missing-root')delete e.MEDIA_SERVER_TEST_ARTIFACT_ROOT;
 if(kind==='missing-output')delete e.MEDIA_SERVER_TEST_OUTPUT_DIR;
 if(kind==='traversal')e.MEDIA_SERVER_TEST_OUTPUT_DIR=root+'/nested/../escape';
 if(kind==='outside')e.MEDIA_SERVER_TEST_OUTPUT_DIR=root+'-outside';
 if(kind==='repository-source'){e.MEDIA_SERVER_TEST_ARTIFACT_ROOT=repo;e.MEDIA_SERVER_TEST_OUTPUT_DIR=repo+'/src/should-not-exist';}
 if(kind==='version-root'){e.MEDIA_SERVER_TEST_ARTIFACT_ROOT=repo+'/docs/release-artifacts/v4.5.0';e.MEDIA_SERVER_TEST_OUTPUT_DIR=e.MEDIA_SERVER_TEST_ARTIFACT_ROOT+'/should-not-exist';}
 if(kind==='collision')fs.mkdirSync(e.MEDIA_SERVER_TEST_OUTPUT_DIR);
 if(kind==='symlink-parent'){fs.symlinkSync(root,path.join(root,'link'));e.MEDIA_SERVER_TEST_OUTPUT_DIR=root+'/link/check';}
 if(kind==='write-failure')fs.chmodSync(root,0o500);
 try{assert.throws(()=>createReviewTestArtifacts(repo,e));}finally{fs.chmodSync(root,0o700);}
}));
test('each observation captures its surface and identical PNG bytes share one owner file',()=>asyncFixture(async root=>{
  const output=createReviewTestArtifacts(repo,env(root));let captures=0;
  const surface={screenshot:async()=>{captures++;return png;}};
  const initial=await output.screenshot(surface,'initial.png');
  const action=await output.detailScreenshot(surface,'other-action.png');
  assert.equal(captures,2);assert.equal(action.file,'../'+initial.file);
  assert.equal(fs.readdirSync(output.outputDir).filter(name=>name.endsWith('.png')).length,1);
  const distinct=Buffer.from(png);distinct[distinct.length-1]^=1;
  const changed=await output.screenshot({screenshot:async()=>distinct},'other-state.png');
  assert.notEqual(changed.sha256,initial.sha256);
  fs.appendFileSync(path.join(output.outputDir,initial.file),'tampered');
  await assert.rejects(output.detailScreenshot(surface,'later.png'),/identity or bytes changed/);
}));
test('file escape, overwrite, symlink replacement and screenshot tamper rejected',()=>asyncFixture(async root=>{
 const o=createReviewTestArtifacts(repo,env(root));await assert.rejects(o.screenshot({screenshot:async()=>png},'../out.png'));
 const shot=await o.screenshot({screenshot:async()=>png},'panel.png');await assert.rejects(o.screenshot({screenshot:async()=>png},'panel.png'),/collision/);
 success(o,{browser:{screenshots:[shot]}});fs.appendFileSync(path.join(o.outputDir,shot.file),'tamper');assert.throws(()=>verifyReviewTestArtifacts(o.outputDir),/hash mismatch/);
 fs.unlinkSync(path.join(o.outputDir,'report.json'));fs.symlinkSync(path.join(root,'external'),path.join(o.outputDir,'report.json'));assert.throws(()=>success(o));assert(!fs.existsSync(path.join(root,'external')));
}));
for(const state of [{status:'FAIL',exit:1},{cleanup:{rootAbsent:false}},{failure:'SIGTERM',status:'FAIL',exit:1}])test('child failure/signal/cleanup cannot become success '+JSON.stringify(state),()=>fixture(root=>{
 const o=createReviewTestArtifacts(repo,env(root));success(o,state);assert.throws(()=>verifyReviewTestArtifacts(o.outputDir),/child failed/);
}));
test('real runners reject invalid output before runtime/server/browser',()=>fixture(root=>{
 for(const file of ['va_review_confirmed_http.mjs','va_review_http_checks.mjs','visual_search_ui_fixture.mjs']){
  const r=spawnSync(process.execPath,[path.join(repo,'scripts/internal',file)],{env:{...process.env,...env(root),MEDIA_SERVER_TEST_OUTPUT_DIR:root+'/../escape'},encoding:'utf8',timeout:5000});
  assert.equal(r.status,1);assert.match(r.stderr,/output outside parent artifact root/);assert(!r.stdout.includes('[artifacts]'));
 }
}));
test('visual preparation rejects ambiguous parent and legacy report before startup',()=>fixture(root=>{
 const r=spawnSync(process.execPath,[path.join(repo,'scripts/internal/visual_search_ui_fixture.mjs'),'--report',path.join(root,'legacy.json')],
  {env:{...process.env,...env(root)},encoding:'utf8',timeout:5000});
 assert.equal(r.status,1);assert.match(r.stderr,/parent output and legacy report are exclusive/);
 assert(!fs.existsSync(path.join(root,'check'))&&!fs.existsSync(path.join(root,'legacy.json')));
}));
test('same existing provenance detects outside PNG/JSON/product/test/fixture and checkpoint-only escape; early gate prevents longrun/UI',()=>asyncFixture(async root=>{
 const git=args=>execFileSync('git',args,{cwd:root,stdio:'pipe'});git(['init','-q']);git(['config','user.name','fixture']);git(['config','user.email','fixture@example.invalid']);
 for(const dir of ['src','scripts','test','allowed'])fs.mkdirSync(path.join(root,dir));
 for(const file of ['src/product.cpp','scripts/check.mjs','test/fixture.json'])fs.writeFileSync(path.join(root,file),'original\n');
 git(['add','.']);git(['commit','-qm','fixture']);const allowed=path.join(root,'allowed'),initial=collect(root,allowed);
 const body=parentSource.slice(parentSource.indexOf('function verifyFeatureSourceBinding()'),parentSource.indexOf('function runCommand(spec,'));
 const gate=()=>{const stages=[{id:'feature-gates',status:'PASS'}],ctx=vm.createContext({path,rootDir:root,outputDir:allowed,runDir:allowed,sourceProvenance:initial,stages,failedStage:'',collectSourceProvenanceWithAllowedArtifacts:collect,writeJson:(f,r)=>fs.writeFileSync(f,JSON.stringify(r)),replaceStageWithValidationFailure:(id,m)=>{ctx.failedStage=id;stages[0].status='FAIL';stages[0].message=m;}});vm.runInContext(body,ctx);ctx.verifyFeatureSourceBinding();return ctx;};
 fs.writeFileSync(path.join(allowed,'panel.png'),png);assert.equal(gate().failedStage,'');assert.equal(collect(root,allowed).sourcePatchSha256,initial.sourcePatchSha256);
 for(const file of ['outside.png','outside.json','checkpoint.json','src/product.cpp','scripts/check.mjs','test/fixture.json']){
  const target=path.join(root,file),previous=fs.existsSync(target)?fs.readFileSync(target):null;fs.writeFileSync(target,'changed');
  const ctx=gate();assert.equal(ctx.failedStage,'feature-gates');assert.match(ctx.stages[0].message,new RegExp(file.replaceAll('.','\\.')));
  // 원 parent loop를 사용한다. feature만 이미 수행한 상태로 제한하며 후속 실제 명령은 호출하지 않는다.
  const loop=parentSource.slice(parentSource.indexOf('async function runActualBundle()'),parentSource.indexOf('function assertFirstFailureClosure('));
  const calls=[];Object.assign(ctx,{stageStatus:id=>ctx.stages.find(row=>row.id===id)?.status,stageIds:['server-longrun-30','ui-exact-424','server-longrun-120'],stageSelectedForSuite:()=>true,longrun120Decision:{executionDecision:'run'},notRunStage:(id,reason)=>({id,status:'not-run',reason}),printProgress:()=>{},normalizeTextArtifacts:()=>{},finalizeRetainedArtifactSecretScanner:async()=>({result:'FAIL'}),printSummary:()=>{},fixtureMode:false,runRealStage:async id=>calls.push(id),recordFailure:()=>{throw Error('unexpected');}});
  vm.runInContext(loop,ctx);await ctx.runActualBundle();assert.equal(calls.length,0);assert(ctx.stages.slice(1).every(x=>x.status==='not-run'));
  if(previous)fs.writeFileSync(target,previous);else fs.unlinkSync(target);
 }
}));
test('parent rejects lost wrapper output and propagates actual signal exit; real wrappers preserve env',()=>asyncFixture(async root=>{
 for(const file of ['verify_va_review_confirmed.py','verify_va_review.sh'])assert.match(fs.readFileSync(path.join(repo,'scripts/internal',file),'utf8'),/dict\(os.environ,MEDIA_SERVER_VA_REVIEW_FIXTURE_BIN/);
 const begin=parentSource.indexOf('async function runCommandListStage('),end=parentSource.indexOf('function childProcessEnv(');
 const ctx=vm.createContext({fs,path,Date,Number,Promise,spawn,process,runDir:root,rootDir:repo,failedStage:'',failedCommand:'',stages:[],commandText:s=>s.id,makeStage:x=>x,tailLines:s=>s.split(/\r?\n/).slice(-40),verifyReviewTestArtifacts,childProcessEnv:x=>({...process.env,...x})});vm.runInContext(parentSource.slice(begin,end),ctx);
 await ctx.runCommandListStage('feature-gates',[{id:'lost-output',file:process.execPath,args:['-e','process.exit(0)'],env:env(root,'missing')},{id:'after',file:process.execPath,args:['-e','process.exit(0)'],env:{}}]);
 assert.equal(ctx.stages[0].checks[0].status,'FAIL');assert.equal(ctx.stages[0].checks[1].status,'PASS');assert.match(ctx.stages[0].checks[0].tail.join(' '),/child artifact binding/);
 ctx.failedStage='';ctx.stages=[];await ctx.runCommandListStage('feature-gates',[{id:'signal',file:process.execPath,args:['-e',"process.kill(process.pid,'SIGTERM')"],env:{}}]);assert.equal(ctx.stages[0].status,'FAIL');assert.equal(ctx.stages[0].checks[0].exitCode,1);
}));
test('failed review may release the next runtime only with owned measured cleanup',()=>fixture(root=>{
 const output=createReviewTestArtifacts(repo,env(root));
 const port={closed:true,evidence:'ECONNREFUSED'};
 const cleanup={http:port,rtsp:port,provider:port,udpClosed:true,browserClosed:true,rootAbsent:true,
   process:{exited:true,forced:false,exitCode:0,signalCode:null}};
 const verify=(log='[cleanup] owned temporary root absent')=>verifyFailedReviewCleanup(path.join(root,'check'),undefined,repo,'v450-A-http',log);
 output.checkpoint({status:'FAIL',exit:1,cleanup,interruption:'SIGINT'});
 assert.throws(()=>verify(),/interrupted/);
 output.checkpoint({status:'FAIL',exit:1,cleanup});
 assert.throws(()=>verify(''),/outer fixture/);
 assert.equal(verify().status,'PASS');
 for(const change of [{errors:[{}]},{http:null},{udpClosed:false},{browserClosed:false},{rootAbsent:false},{process:{exited:true,forced:true}}]){
   output.checkpoint({status:'FAIL',exit:1,cleanup:{...cleanup,...change}});
   assert.throws(verify);
 }
}));
test('actual stage ordering wires early check once after feature-gates; final source policy remains',()=>{
 assert.match(parentSource,/else await runRealStage\(stageId\);\s*if \(stageId === "feature-gates" && !fixtureMode\) verifyFeatureSourceBinding\(\);/);
 // VLM 보고서 옵션을 붙이는 분기와 기존 두 HTTP 자식의 소유 경로를 함께 확인한다.
 const start=parentSource.indexOf('const featureCommands = '),end=parentSource.indexOf('const finalAcceptanceCommandSet =',start);
 assert(start>=0 && end>start);
 const outputDir='/fixture',runDir='/fixture/runs/owned';
 const vlm={id:'v230-vlm-opt-in-operational-evidence',args:['verify']};
 const mapped=vm.runInNewContext(parentSource.slice(start,end)+'featureCommands',
   {path,outputDir,runDir,withV450ArtifactOutput,buildFeatureCommands:()=>[...v450ReleaseCommands(),vlm]});
 assert.deepEqual(mapped.filter(s=>s.env?.MEDIA_SERVER_TEST_OUTPUT_DIR).map(s=>s.env.MEDIA_SERVER_TEST_OUTPUT_DIR),
   ['v450-A-http','v450-release-http'].map(id=>path.join(runDir,id)));
 assert.deepEqual([...mapped.at(-1).args],['verify','--json-report',path.join(runDir,'vlm-operational.json')]);
 assert.match(parentSource,/currentUiIntegritySource = collectSourceProvenanceWithAllowedArtifacts\(rootDir, outputDir\)/);
 for(const file of ['va_review_confirmed_http.mjs','va_review_http_checks.mjs','va_review_release_ui.mjs','va_review_material_http.mjs'])assert(!fs.readFileSync(path.join(repo,'scripts/internal',file),'utf8').includes('docs/release-artifacts/'),'fixed output remains '+file);
});

test('stabilization binds both HTTP children to the fresh parent run and preserves its reports',()=>fixture(repo=>{
  fs.writeFileSync(path.join(repo,'VERSION'),'4.5.0');
  const root=stabilizationArtifactRoot(repo,'v4.5.0');
  createStabilizationRoot(repo,'v4.5.0',root);
  const run=path.join(root,'runs','v390-test-acceptance-20261129010000-1234');
  fs.mkdirSync(run,{recursive:true,mode:0o700});
  const binding=stabilizationRunIdentity(root,run);
  const specs=v450ReleaseCommands().map(spec=>withV450ArtifactOutput(spec,{artifactRoot:root,runDir:run}))
    .filter(spec=>spec.env.MEDIA_SERVER_TEST_OUTPUT_DIR);
  assert.deepEqual(specs.map(spec=>spec.id),['v450-A-http','v450-release-http']);
  for(const spec of specs){
    const childEnv={...spec.env,MEDIA_SERVER_STABILIZATION_RUN:binding};
    assert.throws(()=>createReviewTestArtifacts(repo,spec.env,spec.id));
    assert.throws(()=>createReviewTestArtifacts(repo,childEnv,specs.find(other=>other!==spec).id));
    const out=createReviewTestArtifacts(repo,childEnv,spec.id);
    success(out);
    assert.equal(verifyReviewTestArtifacts(out.outputDir,binding,repo,spec.id).outputDir,out.outputDir);
    assert.throws(()=>createReviewTestArtifacts(repo,childEnv,spec.id));
  }
  assert.throws(()=>createStabilizationRoot(repo,'v4.5.0',root));
  const saved=run+'-saved';
  fs.renameSync(run,saved);fs.mkdirSync(run,{mode:0o700});
  assert.throws(()=>createReviewTestArtifacts(repo,{...specs[0].env,MEDIA_SERVER_STABILIZATION_RUN:binding},specs[0].id),/identity mismatch/);
  fs.rmdirSync(run);fs.symlinkSync(saved,run);
  assert.throws(()=>stabilizationRunIdentity(root,run),/symlink/);
}));
test('stabilization rejects linked or writable scope without creating child artifacts',()=>fixture(repo=>{
  const folder=path.join(repo,'.media_server.test'),tag='v4.5.0',root=stabilizationArtifactRoot(repo,tag);
  const target=path.join(repo,'outside');fs.mkdirSync(target);fs.symlinkSync(target,folder);
  assert.throws(()=>createStabilizationRoot(repo,tag,root));assert.deepEqual(fs.readdirSync(target),[]);
  fs.unlinkSync(folder);fs.mkdirSync(folder);fs.chmodSync(folder,0o777);
  try{assert.throws(()=>createStabilizationRoot(repo,tag,root),/permissions/);assert.deepEqual(fs.readdirSync(folder),[]);}
  finally{fs.chmodSync(folder,0o700);}
}));

test('independent cleanup steps preserve the first check failure',async()=>{
  const report={failure:'HTTP assertion',cleanup:{}},attempts=[];
  for(const step of ['browser','server','evidence']){
    await recordReviewCleanup(report,step,async()=>{attempts.push(step);if(step!=='server')throw Error(step);});
  }
  assert.deepEqual(attempts,['browser','server','evidence']);
  assert.deepEqual(report.cleanup.errors.map(row=>row.step),['browser','evidence']);
  assert.equal(report.failure,'HTTP assertion');
});

test('two bound HTTP observations resolve to one PNG within their parent run',()=>asyncFixture(async repo=>{
  fs.writeFileSync(path.join(repo,'VERSION'),'4.5.0');
  const root=stabilizationArtifactRoot(repo,'v4.5.0');
  createStabilizationRoot(repo,'v4.5.0',root);
  const run=path.join(root,'runs','v390-test-acceptance-20261129010000-1234');
  fs.mkdirSync(run,{recursive:true,mode:0o700});
  const binding=stabilizationRunIdentity(root,run);
  const captures=[];
  for(const id of ['v450-A-http','v450-release-http']){
    const output=createReviewTestArtifacts(repo,{MEDIA_SERVER_TEST_OUTPUT_DIR:path.join(run,id),
      MEDIA_SERVER_TEST_ARTIFACT_ROOT:root,MEDIA_SERVER_STABILIZATION_RUN:binding},id);
    const shot=await output.screenshot({screenshot:async()=>{captures.push(id);return png;}},id+'.png');
    success(output,{browser:{screenshots:[shot]}});
    verifyReviewTestArtifacts(output.outputDir,binding,repo,id);
    assert.equal(shot.capture,id+'.png');
    assert.equal(path.dirname(path.resolve(output.outputDir,shot.file)),run);
  }
  assert.deepEqual(captures,['v450-A-http','v450-release-http']);
  const files=fs.readdirSync(run).filter(name=>name.endsWith('.png'));
  assert.equal(files.length,1);
  assert.deepEqual(fs.readFileSync(path.join(run,files[0])),png);
  fs.appendFileSync(path.join(run,files[0]),'changed');
  for(const id of captures)assert.throws(()=>verifyReviewTestArtifacts(path.join(run,id),binding,repo,id),/hash mismatch/);
}));

test('playback session checks retain the request path and the same response body', () => asyncFixture(async root => {
  const detail=path.join(root,'browser-detail');
  const evidence=recorder(detail,'playback-login');
  const context=Object.assign(new EventEmitter(),{pages:()=>[],exposeBinding(){},addInitScript(){}});
  const browser={version:()=>'fixture',newContext:async()=>context};
  await evidence.attachBrowser(browser);
  await browser.newContext();
  const frame={page:()=>page},page={mainFrame:()=>frame};
  for(const route of ['/auth/whoami','/auth/session','/unrelated']){
    const request={url:()=>'http://localhost'+route,method:()=>'GET',serviceWorker:()=>null,
      frame:()=>frame,isNavigationRequest:()=>false,resourceType:()=>'fetch',timing:()=>({})};
    context.emit('request',request);
    context.emit('response',{request:()=>request,status:()=>200,url:request.url,
      headers:()=>({'content-type':'application/json'}),body:async()=>Buffer.from('{"authenticated":true}')});
    context.emit('requestfinished',request);
  }
  context.emit('close');
  await evidence.close();
  const {requests}=JSON.parse(fs.readFileSync(path.join(detail,'network-events.json')));
  assert.deepEqual(requests.map(r=>[new URL(r.url).pathname,r.bodyEvidence.status,r.body?.authenticated]),[
    ['/auth/whoami','CAPTURED',true],['/auth/session','CAPTURED',true],['/unrelated','NOT_REQUESTED',undefined]]);
}));

test('review browser evidence reaches the artifact verifier with all ten viewport and theme pairs', () => asyncFixture(async root => {
  const output = createReviewTestArtifacts(repo, env(root));
  const detail = path.join(output.outputDir, 'browser-detail');
  const evidence = recorder(detail, 'V450-U02/U03', output.detailScreenshot);
  const context = Object.assign(new EventEmitter(), {
    pages: () => [], exposeBinding() {}, addInitScript() {},
  });
  const browser = {version: () => 'fixture', newContext: async () => context};
  await evidence.attachBrowser(browser);
  await browser.newContext();
  let width, theme = 'light', overflow = 0;
  const panel = {
    screenshot: async () => png,
    scrollIntoViewIfNeeded() {},
    evaluate: async () => ({documentWidth: width + overflow, viewport: width}),
  };
  const page = {
    context: () => context,
    screenshot: async () => png,
    locator(selector) {
      if (selector === '#opsAReviewPanel') return panel;
      if (selector === 'html') return {getAttribute: () => theme};
      if (selector === 'header.app-chrome #themeToggleBtn') {
        return {click() { theme = theme === 'light' ? 'dark' : 'light'; }};
      }
      return {waitFor() { assert.equal(selector, 'html[data-theme="' + theme + '"]'); }};
    },
    setViewportSize(size) { width = size.width; },
    evaluate() { return {viewport: {width}, theme}; },
  };
  await evidence.mark(page, 'review visible', true);
  const matrix = await evidence.matrix(page, '#opsAReviewPanel', 'A-record-review');
  const expected = [320, 390, 760, 1180, 1440].flatMap(size => [[size, 'light'], [size, 'dark']]);
  assert.deepEqual(matrix.map(row => [row.width, row.theme]), expected);
  context.emit('close');
  await evidence.close();
  success(output, {browser: {checks: ['review visible'], detailMatrix: 'A-record-review-matrix.json'}});
  verifyReviewTestArtifacts(output.outputDir);
  const read = name => JSON.parse(fs.readFileSync(path.join(detail, name), 'utf8'));
  const {collection, checks} = read('browser-evidence.json');
  assert.deepEqual(collection.checks, checks);
  assert.deepEqual(checks.slice(1).map(row => [row.dom.viewport.width, row.dom.theme]), expected);
  assert.equal(collection.contexts[0].listenersReady, true);
  assert.equal(collection.contexts[0].closed, true);
  assert.equal(read('console-events.json').runId, collection.runId);
  assert.equal(read('network-events.json').runId, collection.runId);

  const failed = createReviewTestArtifacts(repo, env(root, 'overflow'));
  const other = recorder(path.join(failed.outputDir, 'browser-detail'), 'V450-U03', failed.detailScreenshot);
  overflow = 2;
  await assert.rejects(other.matrix(page, '#opsAReviewPanel', 'A-record-review'), /horizontal overflow/);
  await other.close();
}));

test('review roles require the denied response or the completed empty camera list', async () => {
  let ready = false, channels = 0;
  const page = {
    locator(selector) {
      if (selector === '#opsEvidenceChannel option') return {count: () => channels};
      assert.equal(selector, '#opsEvidenceStatus');
      return {filter({hasText}) {
        assert.equal(hasText, '조회 가능한 카메라가 없습니다.');
        return {waitFor() { assert(ready, 'still loading'); }};
      }};
    },
  };
  const ok = {status: () => 200}, denied = {status: () => 403};
  assert.equal(await reviewAccessSettled(page, denied, true), true);
  assert.equal(await reviewAccessSettled(page, ok, true), false);
  assert.equal(await reviewAccessSettled(page, denied, false), false);
  await assert.rejects(reviewAccessSettled(page, ok, false), /still loading/);
  ready = true;
  assert.equal(await reviewAccessSettled(page, ok, false), true);
  channels = 1;
  assert.equal(await reviewAccessSettled(page, ok, false), false);
});

test('HTTP 준비 관측은 연결·응답·본문 실패와 성공 시점을 분리하고 원문 비밀을 남기지 않는다',async()=>{
 const source=fs.readFileSync(path.join(repo,'scripts/internal/va_review_confirmed_http.mjs'),'utf8');
 const body=source.slice(source.indexOf('  const start=async(enabled)=>'),source.indexOf('  await start(true);'));
 const child=Object.assign(new EventEmitter(),{pid:123,stdout:new EventEmitter(),stderr:new EventEmitter(),exitCode:null,signalCode:null});
 const report={},saved=[];
 let n=0;
 const ctx=vm.createContext({report,Buffer,crypto:await import('node:crypto'),assert,repo,env:{},child,
  diagnostics:'',failed:false,expired:false,spawn:()=>child,setTimeout:()=>0,started:Date.now(),
  checkpoint:()=>saved.push(structuredClone(report)),pause:async()=>{},call:async route=>{
   assert.equal(route,'/health');
   if(++n===1)throw Object.assign(Error('private-value'),{cause:{code:'ECONNREFUSED'}});
   if(n===2)return {status:503,arrayBuffer:async()=>Buffer.from('private-value')};
   if(n===3)return {status:200,arrayBuffer:async()=>{throw Error('private-value')}};
   child.stdout.emit('data',Buffer.from('webrtc http server started: yes'));
   return {status:200,arrayBuffer:async()=>Buffer.from('{"status":"ok"}')};
  }});
 await vm.runInContext(body+';start(true)',ctx);
 const {attempts,events}=report.readiness[0];
 assert.equal(saved.length,4);assert.equal(attempts[0].error.cause,'ECONNREFUSED');
 assert.equal(attempts[1].status,503);assert.equal(attempts[2].phase,'body');
 assert.equal(attempts[3].standardBody,true);assert.equal(events.length,1);
 assert(attempts.every(a=>a.endMs>=a.ms));assert(!JSON.stringify(saved).includes('private-value'));
 ctx.call=async()=>({status:503,arrayBuffer:async()=>Buffer.alloc(0)});
 await assert.rejects(vm.runInContext('start(false)',ctx),/readiness/);
 assert.equal(report.readiness[1].attempts.length,60);
});
