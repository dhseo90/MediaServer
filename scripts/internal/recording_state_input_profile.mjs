import {bindMultifinalizeStateProduct,MULTIFINALIZE_SCHEMA} from './recording_multifinalize_state_binding.mjs';
// 파일 용도: State 입력 후보를 결속하며 입력 Decode와 실제 Writer Segment 적격성을 별도 증거로 취급한다.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {mixedRecordingProfile} from './recording_longrun_progress.mjs';
import {instrumentCatalog} from './recording_archive_diagnostic_profile.mjs';

export const EARLY_STATE_INPUT = Object.freeze({
  name:'state-early-cbr224-v1', width:160, height:90, fps:30, frames:120,
  pattern:'smpte', bitrateKbit:224, keyIntMax:30, segmentSeconds:2,
  meanTargetBytes:Object.freeze([50*1024,60*1024]), maxSegmentBytes:71237,
  inputMaxBytes:1024*1024, timeoutMs:30000, maxBuffer:65536,
  stateSeconds:2700, launcherSeconds:2880, stateExecutable:false,
});
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const need=(ok,code)=>assert(ok,code);

export function selectStateInputProfile(args,name){
  if(name===undefined||name==='')return null;
  need(args.length===1&&args[0]==='--state-diagnostic','state-input-mode');
  need(name===EARLY_STATE_INPUT.name,'state-input-profile');
  return EARLY_STATE_INPUT;
}
// 승인된 실제 Writer Review의 immutable anchors. 합성 receipt는 이 경로에 사용하지 않는다.
export const STATE_BINDING_SHA=Object.freeze({
  input:'7c0109b496212b1e78a45e1e22d63f32247e70a903560306badeacb302cf5ee8',
  product:'ed42ee3c55a3e48c2b30d564aa0397bf15c9acd5a89ad2145f1accc10546f4a8',
  runtime:'d9081c27bd5a0966e19719136b51b92433a3e67f79f4c56cbf70666f95a194b4',
  writerPlan:'402afa1c6925499e49fb4c735b8e6854449cf8781e633e1366b047ed17a4ccdd',
  reviewManifest:'d7e26c25a880005c6cde4d1edcc699bb7953ba7c47225ad73d2527afe4a0305c',
  originalManifest:'b168d7e12698529ab31e9b22f61676b49de39b37903008b4b1a58c8cf4bdb674',
});
// Writer 입력 적격성은 위 과거 실측에 유지하고, 실행 제품만 검증된 Build/Smoke에 결속한다.
export const STATE_PRODUCT_SMOKE_SHA=Object.freeze({
  product:'3f40e4b6530e9c89922d31004dd9c9b758cf338ec165989835aff9f5d042bddc',
  runtime:'da42acfb1d41fe4690a1440999d44a485591ee9c9b814ddb9c1e357b35c6bf83',
  result:'63fe3e5c8971bd3c5eceedc42ab445aa7b3e15d1941a326640dbf71d1d211b96',
  source:'b2f10911c88126bc35db78f335a7d74c57b8538e3f98928266be5bcdfa21be33',
  models:'7ef5ad7417ceaf245652bb92b6883e78498daf761918430987ca1617e6d82228',
  catalogInstrumented:'03dba9c9c535f97202ac40e7c817aeea0c82aae72abe6478da99ec0a3fc00817',
});
export function stateHelperBytes(entry){
  if(entry.generator===undefined)return boundFile(entry.path,entry.sha256);
  need(entry.generator==='instrumentCatalog','state-helper-generator');
  const bytes=Buffer.from(instrumentCatalog(fs.readFileSync(entry.path,'utf8')));
  need(bytes.length===entry.bytes&&sha(bytes)===entry.sha256,'state-helper-generated-binding');
  return bytes;
}
function bindCurrentStateProduct(directory,product,runtime){
  need(typeof directory==='string'&&path.isAbsolute(directory),'state-product-smoke-path');
  const smoke=JSON.parse(boundFile(path.join(directory,'result.json'),STATE_PRODUCT_SMOKE_SHA.result));
  need(smoke.buildVerdict==='BUILD_LINK_VERIFIED'&&smoke.integrationVerdict==='HTTP_ONLY_PASS_RETENTION_UNPROVEN'&&
    smoke.actualExecution.launcherExit===0&&smoke.actualExecution.sourceBeginEndEqual===true,'state-product-smoke-status');
  const artifacts=smoke.binding.artifacts;
  need(product===artifacts.media_server.preserved&&runtime===artifacts['libmedia_server_runtime.a'].preserved,'state-product-smoke-selection');
  boundFile(product,STATE_PRODUCT_SMOKE_SHA.product);boundFile(runtime,STATE_PRODUCT_SMOKE_SHA.runtime);
  const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const currentScripts=new Set(['docs/project-feature-test-inventory.md','scripts/internal/recording_longrun_progress.test.mjs','scripts/internal/recording_accumulated_cost.test.mjs','scripts/internal/recording_state_input_profile.mjs','scripts/internal/recording_state_input_profile.test.mjs']);
  const changed=execFileSync('git',['diff','--name-only',smoke.head,'--'],{cwd:repo,encoding:'utf8'}).trim().split('\n').filter(Boolean);
  need(changed.every(p=>currentScripts.has(p)),'state-product-smoke-source-diff');
  let matched=0;
  for(const [manifest,digest] of [['source-manifest.json',STATE_PRODUCT_SMOKE_SHA.source],['model-sha256.json',STATE_PRODUCT_SMOKE_SHA.models]]){
    for(const [relative,expected] of Object.entries(JSON.parse(boundFile(path.join(directory,manifest),digest)))){
      if(currentScripts.has(relative))continue;
      need(!path.isAbsolute(relative)&&!relative.split('/').includes('..'),'state-product-smoke-source-path');
      need(sha(fs.readFileSync(path.join(repo,relative)))===expected,'state-source-asset-binding:'+relative);matched++;
    }
  }
  for(const [file,digest] of Object.entries(smoke.binding.dynamicLibrariesSHA256))
    need(sha(fs.readFileSync(file))===digest,'state-source-asset-binding:'+path.basename(file));
  // 기존 읽기 전용 target-aware Guard를 실제 빌드 그래프에 적용한다. 복사 산출물도 같은 SHA여야 한다.
  const freshness=JSON.parse(execFileSync('python3',[path.join(repo,'scripts/internal/recording_build_freshness.py'),
    '--repo',repo,'--build',path.dirname(artifacts.media_server.source)],{encoding:'utf8',timeout:20000,maxBuffer:65536}));
  need(freshness.status==='PASS_TARGET_AWARE_PREFLIGHT'&&freshness.graphSha256===smoke.freshness.graphSha256&&
    freshness.targets.media_server.artifactSha256===STATE_PRODUCT_SMOKE_SHA.product&&
    freshness.targets.media_server_runtime.artifactSha256===STATE_PRODUCT_SMOKE_SHA.runtime,'state-product-smoke-freshness');
  const helpers={};
  for(const name of ['normalize','process-metrics','review-seed']){
    const entry=smoke.helpers[name];boundFile(entry.preservedPath,entry.sha256);
    helpers[name]={path:entry.preservedPath,sha256:entry.sha256};
  }
  // Snapshot 실행 여부와 별개로 freezeCurrentWorkspace의 필수 고정 파일이다.
  // 기존 생성 함수를 재사용하고 Smoke 당시 검증된 바이트에 결속한다. 재컴파일하지 않는다.
  helpers['catalog-instrumented.cpp']={path:path.join(repo,'src/recording/recording_catalog.cpp'),
    generator:'instrumentCatalog',bytes:376755,sha256:STATE_PRODUCT_SMOKE_SHA.catalogInstrumented};
  stateHelperBytes(helpers['catalog-instrumented.cpp']);
  return {helpers,matched,sha256:{...STATE_BINDING_SHA,product:STATE_PRODUCT_SMOKE_SHA.product,runtime:STATE_PRODUCT_SMOKE_SHA.runtime},
    productSmoke:directory,productSmokeSha256:STATE_PRODUCT_SMOKE_SHA.result,freshness};
}
// 실제 Guard가 다시 읽은 TU/edge/target와, 외부 SHA로 인증한 빌드 당시 결과를 비교한다.
export function assertVerifiedStateFreshness(actual,expected,productSha,runtimeSha){
  for(const value of [actual,expected])need(value?.schema==='media-server.build-freshness.v1'&&
    value.status==='PASS_TARGET_AWARE_PREFLIGHT'&&hash(value.graphSha256),'state-verified-freshness-schema');
  need(actual.graphSha256===expected.graphSha256,'state-verified-graph');
  assert.deepEqual(actual.targets,expected.targets,'state-verified-targets');
  need(actual.targets?.media_server?.artifactSha256===productSha&&
    actual.targets?.media_server_runtime?.artifactSha256===runtimeSha,'state-verified-freshness');
}
// EP1은 dirty 검증 HEAD가 아니라 인증된 제품 입력 바이트를 현재 Commit에 결속한다.
// 이 함수는 이미 외부 SHA로 인증한 Result/하위 증거의 의미만 검사한다.
export function assertEP1StateEvidence(result,binding,execution,report){
  need(result.schema==='ep1-product-review-result-v1','state-verified-result-schema');
  need(result.verdict==='EP1_PRODUCT_SHORT_VERIFIED'&&result.review?.P0===0&&result.review?.P1===0&&
    Array.isArray(result.review.blockers)&&result.review.blockers.length===0&&
    Array.isArray(result.review.findings)&&result.review.findings.every(f=>f.blocking===false), 'state-ep1-review');
  need(result.build?.result?.exit===0&&result.build.linkErrors===0&&result.build.architecture==='arm64'&&
    result.build.sourceStartEndEqual===true,'state-ep1-build');
  const http=result.http;
  need(http?.exit===0&&http.fail===0&&http.pass>0&&http.observationSeconds>=30&&http.startupPreparationPass===true&&
    http.unexpectedSearchGETFailure===0&&http.productLaunchCount===3&&
    http.mixedGatePopulation?.structured===6&&http.mixedGatePopulation.visual===6&&
    http.mixedGatePopulation.success===12&&http.mixedGatePopulation.unavailable===0,'state-ep1-http');
  for(const route of ['/ops/api/recordings/search','/ops/api/recordings/visual-search']){
    const row=http.allSearchGETs?.[route];
    need(Number.isSafeInteger(row?.requests)&&row.requests>=6&&row.timeoutOrError===0&&
      Object.keys(row.statusCounts??{}).length===1&&row.statusCounts['200']===row.requests,'state-ep1-search');
  }
  need(execution.status==='PASS'&&execution.exit===0&&execution.childExit===0&&execution.timedOut===false&&
    execution.observationSeconds>=30&&execution.processGroupAbsent===true&&execution.registeredGroupsAbsent===true&&
    Array.isArray(execution.cleanupErrors)&&execution.cleanupErrors.length===0,'state-ep1-execution');
  need(report.failed===0&&report.passed===http.pass&&report.startupPreparationPass===true&&
    report.verifiedDurationMs>=30000&&report.workspaceFailure?.status==='no-workspace-failure'&&
    report.workspaceFailure.primary===null,'state-ep1-report');
  const begin=execution.source;
  need(/^[a-f0-9]{40}$/.test(binding.head??'')&&begin?.head===binding.head&&
    result.git?.head===binding.head&&hash(begin.sourceSha256)&&begin.sourceSha256===result.build.sourceSha256&&
    JSON.stringify(begin)===JSON.stringify(execution.sourceEnd),'state-ep1-source-binding');
  need(result.cleanup?.status==='PASS'&&result.cleanup.cacheRootsAbsent===true&&
    result.cleanup.externalTargetsUntouched===true&&Array.isArray(result.processCleanup)&&result.processCleanup.length===3&&
    result.processCleanup.every(c=>c.exitCode===0&&c.normalShutdownPass===true&&c.normalExitPass===true&&
      c.forcedTermination==='not-used'&&c.archiveSafe===true&&c.ports?.length===2&&c.ports.every(p=>p.closed===true)),
    'state-ep1-cleanup');
  need(result.resources?.finalPerProcess?.length===3&&result.resources.finalPerProcess.every(r=>
    r.phase==='after-storage-destruction'&&r.ram===0&&r.scratchDisk===0&&r.scratchFd===0&&
    r.preservedDisk===0&&r.preservedFd===0&&r.readerCleanupHealthy===true),'state-ep1-resource-return');
}
export function assertStateSourceBytes(relative,expected,working,committed){
  need(hash(expected)&&sha(working)===expected,'state-source-asset-binding:'+relative);
  need(sha(committed)===expected,'state-ep1-commit-binding:'+relative);
}
function bindEP1StateProduct(env,product,runtime,result,directory,digest){
  const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const evidence=name=>{
    const entry=result.evidenceArtifacts?.[name];
    need(hash(entry?.sha256)&&Number.isSafeInteger(entry.bytes)&&entry.bytes>0,'state-ep1-evidence:'+name);
    const bytes=boundFile(path.join(directory,name),entry.sha256);
    need(bytes.length===entry.bytes,'state-ep1-evidence-size:'+name);return JSON.parse(bytes);
  };
  const binding=evidence('build-binding.json'),execution=evidence('integration/execution.json'),
    report=evidence('integration/artifacts/report.json'),expectedFreshness=evidence('freshness.json');
  assertEP1StateEvidence(result,binding,execution,report);
  const artifacts=binding.artifacts,productSha=result.build.binary?.sha256,runtimeSha=result.build.runtime?.sha256;
  for(const [name,selected,entry] of [['media_server',product,result.build.binary],['libmedia_server_runtime.a',runtime,result.build.runtime]]){
    assert.deepEqual(artifacts?.[name],entry,'state-ep1-artifact-binding');
    need(selected===entry?.path,'state-verified-product-selection');
  }
  need(execution.source.binarySha256===productSha,'state-verified-source-product');
  const build=path.dirname(product),required=['media_server','libmedia_server_runtime.a','CMakeCache.txt',
    ...['media_server','media_server_runtime'].flatMap(t=>['flags.make','link.txt','DependInfo.cmake'].map(f=>`CMakeFiles/${t}.dir/${f}`))];
  assert.deepEqual(Object.keys(artifacts).sort(),required.sort(),'state-ep1-build-inputs');
  for(const [name,entry] of Object.entries(artifacts)){
    need(entry.path===path.join(build,name),'state-ep1-artifact-path');
    need(boundFile(entry.path,entry.sha256).length===entry.bytes,'state-ep1-artifact-size');
  }
  const sources=binding.sourceFiles,entries=Object.entries(sources??{}).sort(([a],[b])=>a<b?-1:a>b?1:0);
  need(entries.length===403&&sha(JSON.stringify(Object.fromEntries(entries)))===binding.sourceManifestSha256,'state-ep1-source-manifest');
  const committedPaths=execFileSync('git',['ls-tree','-r','--name-only','HEAD','--','CMakeLists.txt','src','include'],{cwd:repo,encoding:'utf8'}).trim().split('\n').sort();
  assert.deepEqual(entries.map(([p])=>p),committedPaths,'state-ep1-source-coverage');
  // cat-file --batch로 불변 HEAD blob을 읽어 자식 process 403개나 checkout을 만들지 않는다.
  const blobs=execFileSync('git',['cat-file','--batch'],{cwd:repo,input:entries.map(([p])=>`HEAD:${p}\n`).join(''),maxBuffer:32*1024*1024});
  let offset=0;
  for(const [relative,expected] of entries){
    need(!path.isAbsolute(relative)&&!relative.split('/').includes('..'),'state-ep1-source-path');
    const end=blobs.indexOf(10,offset),header=blobs.subarray(offset,end).toString(),match=/^[a-f0-9]{40} blob (\d+)$/.exec(header);
    need(end>=offset&&match,'state-ep1-commit-blob');const size=Number(match[1]);offset=end+1;
    assertStateSourceBytes(relative,expected,fs.readFileSync(path.join(repo,relative)),blobs.subarray(offset,offset+size));
    offset+=size;need(blobs[offset++]===10,'state-ep1-commit-blob');
  }
  need(offset===blobs.length,'state-ep1-commit-blob');
  const baselineDir=env.MEDIA_SERVER_STATE_PRODUCT_SMOKE;
  need(typeof baselineDir==='string'&&path.isAbsolute(baselineDir),'state-product-smoke-path');
  const baseline=JSON.parse(boundFile(path.join(baselineDir,'result.json'),STATE_PRODUCT_SMOKE_SHA.result));
  const models=JSON.parse(boundFile(path.join(baselineDir,'model-sha256.json'),STATE_PRODUCT_SMOKE_SHA.models));
  for(const [relative,expected] of Object.entries(models)){
    need(relative.startsWith('models/')&&!relative.split('/').includes('..'),'state-product-smoke-source-path');
    need(sha(fs.readFileSync(path.join(repo,relative)))===expected,'state-source-asset-binding:'+relative);
  }
  for(const [relative,entry] of Object.entries(result.build.modelArtifacts??{})){
    need(models[relative]===entry.sha256&&fs.statSync(path.join(repo,relative)).size===entry.bytes,'state-ep1-model-binding');
  }
  need(Object.keys(result.build.modelArtifacts??{}).length===2,'state-ep1-model-binding');
  assert.deepEqual(binding.dynamicLibrarySha256,baseline.binding.dynamicLibrariesSHA256,'state-ep1-library-binding');
  for(const [file,expected] of Object.entries(baseline.binding.dynamicLibrariesSHA256))
    need(sha(fs.readFileSync(file))===expected,'state-source-asset-binding:'+path.basename(file));
  // 추적 입력 403개에는 외부 SentencePiece header·library가 포함되지 않는다. 그 과거 hash는
  // 고정 Model manifest에 결속되며 현재 파일로 추정하지 않는다.
  const preparation='models/v430-siglip2/preparation.json';need(hash(models[preparation]),'state-ep1-model-preparation');
  const dependency=JSON.parse(boundFile(path.join(repo,preparation),models[preparation])).sentencepiece_cpp;
  const external={};
  for(const relative of ['sentencepiece/include/sentencepiece_processor.h','sentencepiece/lib/libsentencepiece.a']){
    const rows=dependency?.artifacts?.filter(a=>a.file===relative);need(rows?.length===1,'state-ep1-vendor-binding');
    const name='third_party/v430-embedding/'+relative;boundFile(path.join(repo,name),rows[0].sha256);external[name]=rows[0].sha256;
  }
  // 실제 번역 단위 의존성에 기존 Guard·parser를 재사용하며 별도 freshness 정책을 만들지 않는다.
  const checked=JSON.parse(execFileSync('python3',['-B','-c',`
import sys,json
from pathlib import Path
repo,build=map(Path,sys.argv[1:3]);sys.path.insert(0,str(repo/'scripts/internal'))
import recording_build_freshness as f
inputs=set()
fresh=f.check(repo,build,sys.argv[3],sys.argv[4],repository_inputs=inputs)
print(json.dumps({'freshness':fresh,'repoInputs':sorted(str(p.relative_to(repo)) for p in inputs)}))
`,repo,build,productSha,runtimeSha],{encoding:'utf8',timeout:20000,maxBuffer:65536}));
  need(checked.repoInputs.length>0&&checked.repoInputs.every(p=>hash(sources[p]??external[p])),'state-ep1-graph-source-coverage');
  for(const expected of [expectedFreshness,binding.freshness,result.build.targetAwareFreshness])
    assertVerifiedStateFreshness(checked.freshness,expected,productSha,runtimeSha);
  const baselineSources=JSON.parse(boundFile(path.join(baselineDir,'source-manifest.json'),STATE_PRODUCT_SMOKE_SHA.source));
  for(const name of ['recording_current_observer_native.cpp','recording_process_metrics.cpp','va_review_smoke.cpp','recording_archive_phase_trace.h']){
    const relative='scripts/internal/'+name;
    need(sha(fs.readFileSync(path.join(repo,relative)))===baselineSources[relative],'state-ep1-helper-source:'+name);
  }
  const helpers={};
  for(const name of ['normalize','process-metrics','review-seed']){
    const entry=baseline.helpers[name];need(boundFile(entry.preservedPath,entry.sha256).length===entry.bytes,'state-ep1-helper-size');
    helpers[name]={path:entry.preservedPath,sha256:entry.sha256};
  }
  helpers['catalog-instrumented.cpp']={path:path.join(repo,'src/recording/recording_catalog.cpp'),
    generator:'instrumentCatalog',bytes:376755,sha256:STATE_PRODUCT_SMOKE_SHA.catalogInstrumented};
  stateHelperBytes(helpers['catalog-instrumented.cpp']);
  return {helpers,matched:entries.length+Object.keys(models).length,sha256:{...STATE_BINDING_SHA,product:productSha,runtime:runtimeSha},
    verifiedResult:env.MEDIA_SERVER_STATE_VERIFIED_RESULT,verifiedResultSha256:digest,
    productSmoke:baselineDir,productSmokeSha256:STATE_PRODUCT_SMOKE_SHA.result,freshness:checked.freshness,
    sourceBinding:{manifestSha256:binding.sourceManifestSha256,committedFiles:entries.length,
      head:execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim(),repoInputs:checked.repoInputs.length,
      vendorInputs:external}};
}
// 명시적 외부 기대 SHA가 신뢰 기준이다. 결과 내부의 자기 선언 SHA로 최초 인증하지 않는다.
function bindVerifiedStateProduct(env,product,runtime){
  const resultPath=env.MEDIA_SERVER_STATE_VERIFIED_RESULT;
  const digest=env.MEDIA_SERVER_STATE_VERIFIED_RESULT_SHA256;
  need(hash(digest),'state-verified-result-expectation');
  const result=JSON.parse(boundFile(resultPath,digest)),directory=path.dirname(resultPath);
  if(result.schema===MULTIFINALIZE_SCHEMA)return bindMultifinalizeStateProduct(env,product,runtime,result,{repo:path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),assertVerifiedStateFreshness,stateHelperBytes,STATE_PRODUCT_SMOKE_SHA});
  if(result.schema==='ep1-product-review-result-v1')return bindEP1StateProduct(env,product,runtime,result,directory,digest);
  need(result.schema==='preparation-product-review-result-v1','state-verified-result-schema');
  need(result.verdicts?.review==='PREPARATION_REVIEW_VERIFIED'&&
    result.verdicts?.build==='PRODUCT_BUILD_LINK_VERIFIED'&&
    ['HTTP_CONCURRENCY_SMOKE_PASS','HTTP_SMOKE_LIMITED_UNPROVEN'].includes(result.verdicts?.http)&&
    result.build?.exit===0&&result.integration?.exit===0&&result.integration?.fail===0&&
    result.integration?.pass>0&&result.integration?.observationMs>=30000&&
    result.cleanup?.allPassed===true,'state-verified-result-status');
  const binding=result.binding,begin=result.integration.sourceStart,end=result.integration.sourceEnd;
  need(binding?.freshnessExit===0&&hash(binding.sourceManifestSHA256)&&
    /^[a-f0-9]{40}$/.test(binding.head??'')&&begin?.head===binding.head&&
    hash(begin.sourceSha256)&&/^[a-f0-9]{40}$/.test(begin.tree??'')&&
    JSON.stringify(begin)===JSON.stringify(end),'state-verified-source-binding');
  need(JSON.stringify(JSON.parse(fs.readFileSync(path.join(directory,'build-binding.json'))))===JSON.stringify(binding),
    'state-verified-build-binding');
  const artifacts=binding.artifacts;
  need(product===artifacts?.media_server?.preserved&&runtime===artifacts?.['libmedia_server_runtime.a']?.preserved,
    'state-verified-product-selection');
  const productSha=artifacts.media_server.sha256,runtimeSha=artifacts['libmedia_server_runtime.a'].sha256;
  need(begin.binarySha256===productSha,'state-verified-source-product');
  boundFile(product,productSha);boundFile(runtime,runtimeSha);
  boundFile(artifacts.media_server.source,productSha);boundFile(artifacts['libmedia_server_runtime.a'].source,runtimeSha);
  const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const currentScripts=new Set(['docs/project-feature-test-inventory.md','scripts/internal/recording_longrun_progress.test.mjs',
    'scripts/internal/recording_accumulated_cost.test.mjs','scripts/internal/recording_state_input_profile.mjs',
    'scripts/internal/recording_state_input_profile.test.mjs','scripts/internal/test_recording_build_freshness.py']);
  const changed=execFileSync('git',['diff','--name-only',binding.head,'--'],{cwd:repo,encoding:'utf8'}).trim().split('\n').filter(Boolean);
  need(changed.every(p=>currentScripts.has(p)),'state-verified-source-diff');
  let matched=0;
  const sources=JSON.parse(boundFile(path.join(directory,'source-manifest.json'),binding.sourceManifestSHA256));
  need(Object.keys(sources).length>0,'state-verified-source-manifest');
  for(const [relative,expected] of Object.entries(sources)){
    need(!path.isAbsolute(relative)&&!relative.split('/').includes('..')&&hash(expected),'state-verified-source-path');
    need(sha(fs.readFileSync(path.join(repo,relative)))===expected,'state-source-asset-binding:'+relative);matched++;
  }
  // 기존 고정 Smoke는 Model·동적 라이브러리의 독립 신뢰 기준으로만 사용한다.
  // 실행 제품과 C++ 입력은 위 최신 검증 결과에 결속한다.
  const baselineDir=env.MEDIA_SERVER_STATE_PRODUCT_SMOKE;
  need(typeof baselineDir==='string'&&path.isAbsolute(baselineDir),'state-product-smoke-path');
  const baseline=JSON.parse(boundFile(path.join(baselineDir,'result.json'),STATE_PRODUCT_SMOKE_SHA.result));
  const models=JSON.parse(boundFile(path.join(baselineDir,'model-sha256.json'),STATE_PRODUCT_SMOKE_SHA.models));
  for(const [relative,expected] of Object.entries(models)){
    need(!path.isAbsolute(relative)&&!relative.split('/').includes('..'),'state-product-smoke-source-path');
    need(sha(fs.readFileSync(path.join(repo,relative)))===expected,'state-source-asset-binding:'+relative);matched++;
  }
  for(const [file,expected] of Object.entries(baseline.binding.dynamicLibrariesSHA256))
    need(sha(fs.readFileSync(file))===expected,'state-source-asset-binding:'+path.basename(file));
  const freshness=JSON.parse(execFileSync('python3',[path.join(repo,'scripts/internal/recording_build_freshness.py'),
    '--repo',repo,'--build',path.dirname(artifacts.media_server.source),
    '--expected-product-sha256',productSha,'--expected-runtime-sha256',runtimeSha],{encoding:'utf8',timeout:20000,maxBuffer:65536}));
  if(binding.freshnessSHA256!==undefined){
    // 새 시스템/자동 최신값 선택이 아니다. 선택한 결과의 외부 기대 SHA ->
    // build-binding -> 기존 freshness.json -> 실제 depfile/compile/link Guard 결속이다.
    const expected=JSON.parse(boundFile(path.join(directory,'freshness.json'),binding.freshnessSHA256));
    assertVerifiedStateFreshness(freshness,expected,productSha,runtimeSha);
  }else{
    // 기존 결과 형식은 기존 고정 Smoke 그래프만 허용한다. 누락을 새 그래프 수락으로 바꾸지 않는다.
    need(freshness.status==='PASS_TARGET_AWARE_PREFLIGHT'&&freshness.graphSha256===baseline.freshness.graphSha256&&
      freshness.targets.media_server.artifactSha256===productSha&&freshness.targets.media_server_runtime.artifactSha256===runtimeSha,
      'state-verified-freshness');
  }
  const helperRoot=result.analysis?.fixedBinding?.[0]?.root,helpers={};
  need(typeof helperRoot==='string'&&path.isAbsolute(helperRoot),'state-verified-helper-root');
  for(const name of ['normalize','process-metrics','review-seed']){
    const entry=result.analysis?.helperHashes?.[name];need(hash(entry?.sha256)&&Number.isSafeInteger(entry?.bytes)&&entry.bytes>0,'state-verified-helper-field');
    const file=path.join(helperRoot,name),bytes=boundFile(file,entry.sha256);need(bytes.length===entry.bytes,'state-verified-helper-size');
    helpers[name]={path:file,sha256:entry.sha256};
  }
  const generated=result.analysis?.helperHashes?.['catalog-instrumented.cpp'];
  need(generated?.sha256===STATE_PRODUCT_SMOKE_SHA.catalogInstrumented&&generated?.bytes===376755,'state-verified-generated-helper');
  boundFile(path.join(helperRoot,'catalog-instrumented.cpp'),generated.sha256);
  helpers['catalog-instrumented.cpp']={path:path.join(repo,'src/recording/recording_catalog.cpp'),generator:'instrumentCatalog',bytes:generated.bytes,sha256:generated.sha256};
  stateHelperBytes(helpers['catalog-instrumented.cpp']);
  return {helpers,matched,sha256:{...STATE_BINDING_SHA,product:productSha,runtime:runtimeSha},
    verifiedResult:resultPath,verifiedResultSha256:digest,productSmoke:baselineDir,productSmokeSha256:STATE_PRODUCT_SMOKE_SHA.result,freshness};
}
export function validateQualifiedStateInput(bytes){
  need(Buffer.isBuffer(bytes)&&bytes.length===120647,'state-qualified-input-size');
  need(sha(bytes)===STATE_BINDING_SHA.input,'state-qualified-input-sha');
  return {profile:EARLY_STATE_INPUT.name,bytes:bytes.length,sha256:sha(bytes),origin:'preserved-input; not regenerated'};
}
function boundFile(file,digest){
  need(typeof file==='string'&&path.isAbsolute(file)&&fs.realpathSync(file)===file,'state-binding-path');
  const st=fs.lstatSync(file);need(st.isFile()&&st.nlink===1&&st.uid===process.getuid(),'state-binding-file');
  const bytes=fs.readFileSync(file);need(hash(digest)&&sha(bytes)===digest,'state-binding-sha:'+path.basename(file));return bytes;
}
function boundManifest(directory,expected){
  const entries=new Map(),bytes=boundFile(path.join(directory,'SHA256SUMS'),expected);
  for(const line of bytes.toString().trimEnd().split('\n')){
    const m=/^([a-f0-9]{64})  (.+)$/.exec(line);need(m&&!path.isAbsolute(m[2])&&!m[2].split('/').includes('..')&&!entries.has(m[2]),'state-binding-manifest');
    entries.set(m[2],boundFile(path.join(directory,m[2]),m[1]));
  }
  return entries;
}
export function assessQualifiedStateReview(review){
  need(review?.status==='STATE_WRITER_SEGMENT_MEASUREMENT_PASS'&&review.productExit===0&&review.actualProductExecutions===1,'state-writer-review-status');
  need(review.input?.sha256===STATE_BINDING_SHA.input&&review.input.bytes===120647&&review.maxBoundBytes===71237&&review.maxObservedSegmentBytes===64423,'state-writer-review-profile');
  need(review.fileBindingCount===132&&review.normalTwoSecondCount===130&&review.pendingOrIncompleteCatalogSegments===0&&review.unmappedMediaFiles===0,'state-writer-review-coverage');
  need(review.originalManifestSha256===STATE_BINDING_SHA.originalManifest,'state-writer-original-binding');
  for(const id of ['9101','9201']){
    const c=review.channels?.[id];need(c?.normalTwoSecond?.count===65&&c.normalTwoSecond.mean===3952839/65&&c.allFinalized.max===64423,'state-writer-channel-profile');
  }
  need(review.cleanup?.workAbsent===true&&review.cleanup.processGroupAbsent===true,'state-writer-cleanup');
}
export function requireStateInputExecutable(profile,env=process.env){
  const integrated='v2-search-integrated-1';
  if(env.MEDIA_SERVER_STATE_CONTRACT===integrated){
    need(profile===EARLY_STATE_INPUT,'integrated-profile');
    const keys=['MEDIA_SERVER_STATE_CONTRACT','MEDIA_SERVER_STATE_INPUT_PROFILE','MEDIA_SERVER_STATE_INTEGRATED_BUNDLE','MEDIA_SERVER_STATE_INTEGRATED_SHA256','MEDIA_SERVER_STATE_ACTIVE_RUN','MEDIA_SERVER_STATE_CLAIM_NONCE'];
    need(!Object.keys(env).some(k=>k.startsWith('MEDIA_SERVER_STATE_')&&!keys.includes(k)),'integrated-contract-mixed');
    const file=env.MEDIA_SERVER_STATE_INTEGRATED_BUNDLE,digest=env.MEDIA_SERVER_STATE_INTEGRATED_SHA256;
    need(typeof file==='string'&&path.isAbsolute(file)&&hash(digest),'integrated-bundle-required');
    const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
    const binding=JSON.parse(execFileSync('python3',['-B',path.join(repo,'scripts/internal/recording_state_binding_integrated.py'),'--binding',repo,file,digest],{encoding:'utf8',timeout:20000,maxBuffer:131072}));
    need(binding.contractVersion===integrated&&binding.profile===profile.name,'integrated-result');
    validateQualifiedStateInput(boundFile(binding.input,binding.sha256.input));return binding;
  }
  need(env.MEDIA_SERVER_STATE_INTEGRATED_BUNDLE===undefined&&env.MEDIA_SERVER_STATE_INTEGRATED_SHA256===undefined,'integrated-explicit-selection-required');

  const searchContract='v2-recorder-search-1';
  if(env.MEDIA_SERVER_STATE_CONTRACT===searchContract){
    need(profile===EARLY_STATE_INPUT,'search-profile');
    need(!Object.keys(env).some(k=>k.startsWith('MEDIA_SERVER_STATE_')&&!['MEDIA_SERVER_STATE_CONTRACT','MEDIA_SERVER_STATE_INPUT_PROFILE','MEDIA_SERVER_STATE_SEARCH_BUNDLE','MEDIA_SERVER_STATE_SEARCH_BUNDLE_SHA256'].includes(k)),'search-contract-mixed');
    const file=env.MEDIA_SERVER_STATE_SEARCH_BUNDLE,digest=env.MEDIA_SERVER_STATE_SEARCH_BUNDLE_SHA256;
    need(typeof file==='string'&&path.isAbsolute(file)&&hash(digest),'search-bundle-required');
    const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
    const binding=JSON.parse(execFileSync('python3',['-B',path.join(repo,'scripts/internal/recording_state_binding_search.py'),'--binding',repo,file,digest],{encoding:'utf8',timeout:20000,maxBuffer:131072}));
    need(binding.contractVersion===searchContract&&binding.profile===profile.name,'search-result');
    validateQualifiedStateInput(boundFile(binding.input,binding.sha256.input));return binding;
  }
  need(env.MEDIA_SERVER_STATE_SEARCH_BUNDLE===undefined&&env.MEDIA_SERVER_STATE_SEARCH_BUNDLE_SHA256===undefined,'search-explicit-selection-required');
  const recorderContract='v2-recorder-1';
  if(env.MEDIA_SERVER_STATE_CONTRACT===recorderContract){
    need(profile===EARLY_STATE_INPUT,'recorder-profile');
    need(!Object.keys(env).some(k=>k.startsWith('MEDIA_SERVER_STATE_')&&!['MEDIA_SERVER_STATE_CONTRACT','MEDIA_SERVER_STATE_INPUT_PROFILE','MEDIA_SERVER_STATE_RECORDER_BUNDLE','MEDIA_SERVER_STATE_RECORDER_BUNDLE_SHA256'].includes(k)),'recorder-contract-mixed');
    const file=env.MEDIA_SERVER_STATE_RECORDER_BUNDLE,digest=env.MEDIA_SERVER_STATE_RECORDER_BUNDLE_SHA256;
    need(typeof file==='string'&&path.isAbsolute(file)&&hash(digest),'recorder-bundle-required');
    const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
    const binding=JSON.parse(execFileSync('python3',['-B',path.join(repo,'scripts/internal/recording_state_binding_recorder.py'),'--binding',repo,file,digest],{encoding:'utf8',timeout:20000,maxBuffer:131072}));
    need(binding.contractVersion===recorderContract&&binding.profile===profile.name,'recorder-result');
    validateQualifiedStateInput(boundFile(binding.input,binding.sha256.input));return binding;
  }
  need(env.MEDIA_SERVER_STATE_RECORDER_BUNDLE===undefined&&env.MEDIA_SERVER_STATE_RECORDER_BUNDLE_SHA256===undefined,'recorder-explicit-selection-required');
  const contract=env.MEDIA_SERVER_STATE_CONTRACT??'v1';
  need(contract==='v1'||contract==='v2','state-contract-version');
  if(contract==='v2'){
    need(profile===EARLY_STATE_INPUT,'state-v2-profile');
    need(!['MEDIA_SERVER_STATE_WRITER_REVIEW','MEDIA_SERVER_STATE_INPUT_MEDIA','MEDIA_SERVER_STATE_PRODUCT','MEDIA_SERVER_STATE_RUNTIME','MEDIA_SERVER_STATE_PRODUCT_SMOKE','MEDIA_SERVER_STATE_VERIFIED_RESULT','MEDIA_SERVER_STATE_VERIFIED_RESULT_SHA256'].some(k=>env[k]!==undefined),'state-v1-v2-mixed');
    const file=env.MEDIA_SERVER_STATE_V2_BUNDLE,digest=env.MEDIA_SERVER_STATE_V2_BUNDLE_SHA256;
    need(typeof file==='string'&&path.isAbsolute(file)&&hash(digest),'state-v2-bundle-required');
    const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
    const binding=JSON.parse(execFileSync('python3',['-B',path.join(repo,'scripts/internal/recording_state_binding_v2.py'),'--binding',repo,file,digest],{encoding:'utf8',timeout:20000,maxBuffer:131072}));
    need(binding.contractVersion==='v2'&&binding.profile===profile.name,'state-v2-result');
    validateQualifiedStateInput(boundFile(binding.input,binding.sha256.input));return binding;
  }
  need(env.MEDIA_SERVER_STATE_V2_BUNDLE===undefined&&env.MEDIA_SERVER_STATE_V2_BUNDLE_SHA256===undefined,'state-v2-explicit-selection-required');
  if(!profile)return null;
  need(profile===EARLY_STATE_INPUT,'state-input-profile');
  const reviewDir=env.MEDIA_SERVER_STATE_WRITER_REVIEW,input=env.MEDIA_SERVER_STATE_INPUT_MEDIA,
    product=env.MEDIA_SERVER_STATE_PRODUCT,runtime=env.MEDIA_SERVER_STATE_RUNTIME;
  need([reviewDir,input,product,runtime].every(p=>typeof p==='string'&&path.isAbsolute(p)),'state-input-evidence-required');
  const parent=path.dirname(reviewDir),plan=JSON.parse(boundFile(path.join(parent,'plan.json'),STATE_BINDING_SHA.writerPlan));
  const reviewed=boundManifest(reviewDir,STATE_BINDING_SHA.reviewManifest);boundManifest(path.join(parent,'evidence'),STATE_BINDING_SHA.originalManifest);
  const review=JSON.parse(reviewed.get('result.json'));assessQualifiedStateReview(review);
  need((env.MEDIA_SERVER_STATE_VERIFIED_RESULT===undefined)===(env.MEDIA_SERVER_STATE_VERIFIED_RESULT_SHA256===undefined),'state-verified-result-input-pair');
  if(env.MEDIA_SERVER_STATE_PRODUCT_SMOKE!==undefined||env.MEDIA_SERVER_STATE_VERIFIED_RESULT!==undefined){
    need(plan.productSha===STATE_BINDING_SHA.product&&plan.inputSha===STATE_BINDING_SHA.input,'state-writer-plan-binding');
    validateQualifiedStateInput(boundFile(input,STATE_BINDING_SHA.input));
    return {contractVersion:'v1',profile:profile.name,input,product,runtime,writerReview:reviewDir,
      ...(env.MEDIA_SERVER_STATE_VERIFIED_RESULT!==undefined?bindVerifiedStateProduct(env,product,runtime):
        bindCurrentStateProduct(env.MEDIA_SERVER_STATE_PRODUCT_SMOKE,product,runtime))};
  }
  need(plan.product===product&&plan.productSha===STATE_BINDING_SHA.product&&plan.inputSha===STATE_BINDING_SHA.input,'state-product-plan-binding');
  validateQualifiedStateInput(boundFile(input,STATE_BINDING_SHA.input));
  boundFile(product,STATE_BINDING_SHA.product);boundFile(runtime,STATE_BINDING_SHA.runtime);
  need(plan.hashes[runtime]===STATE_BINDING_SHA.runtime,'state-runtime-plan-binding');
  // 현재 실행 스크립트는 Supervisor의 clean HEAD/source receipt에 결속한다.
  // 실측 뒤 수정한 비컴파일 소비자만 제외하고 C++/headers/Runtime/Helper/동적 의존성은 그대로 대조한다.
  const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
  const currentScripts=new Set(['docs/project-feature-test-inventory.md',...['recording_accumulated_cost.mjs','recording_accumulated_cost.py','recording_accumulated_cost.test.mjs','recording_current_observer.mjs','recording_current_fixture_generation.test.mjs','run_v450_recording_a_mixed.py','verify_v450_recording_a_mixed.sh','v450_recording_a_mixed.mjs','recording_state_input_profile.mjs','recording_state_input_profile.test.mjs'].map(n=>'scripts/internal/'+n)]);
  let matched=0;
  for(const [file,digest] of Object.entries(plan.hashes)){
    if(currentScripts.has(path.relative(repo,file)))continue;
    need(sha(fs.readFileSync(file))===digest,'state-source-asset-binding:'+path.basename(file));matched++;
  }
  const helpers={};
  for(const name of ['normalize','process-metrics','review-seed','catalog-instrumented.cpp']){
    const files=Object.keys(plan.hashes).filter(f=>f.includes('/artifacts/')&&path.basename(f)===name);need(files.length===1,'state-helper-binding');
    boundFile(files[0],plan.hashes[files[0]]);helpers[name]={path:files[0],sha256:plan.hashes[files[0]]};
  }
  return {contractVersion:'v1',profile:profile.name,input,product,runtime,helpers,matched,sha256:STATE_BINDING_SHA,writerReview:reviewDir};
}
// 기존 Wrapper의 opt-in 자산 설치만 담당한다. 프로세스/미디어 생성·감독 기능은 없다.
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  need(process.argv[2]==='--binding'||process.argv[2]==='--install-helpers','state-binding-command');
  const binding=requireStateInputExecutable(selectStateInputProfile(['--state-diagnostic'],process.env.MEDIA_SERVER_STATE_INPUT_PROFILE));
  need(binding,'state-binding-opt-in-required');
  if(process.argv[2]==='--install-helpers'){
    const root=process.argv[3];need(root&&path.isAbsolute(root)&&fs.realpathSync(root)===root,'state-helper-root');
    const st=fs.lstatSync(root);need(st.isDirectory()&&st.uid===process.getuid()&&(st.mode&0o777)===0o700,'state-helper-root');
    for(const [name,entry] of Object.entries(binding.helpers)){
      const bytes=stateHelperBytes(entry),target=path.join(root,name);
      fs.writeFileSync(target,bytes,{flag:'wx',mode:name.endsWith('.cpp')?0o600:0o700});boundFile(target,entry.sha256);
    }
  }
  console.log(JSON.stringify(binding));
}
export function stateInputArgs(output){
  need(typeof output==='string'&&output.startsWith('/')&&!output.includes('\0'),'state-input-output');
  return ['-q','-e','videotestsrc','num-buffers=120','pattern=smpte','!',
    'video/x-raw,format=I420,width=160,height=90,framerate=30/1','!',
    'x264enc','tune=zerolatency','speed-preset=ultrafast','pass=cbr','bitrate=224','key-int-max=30','!',
    'h264parse','!','mp4mux','!','filesink',`location=${output}`];
}
export function stateInputProbeArgs(input){
  need(typeof input==='string'&&input.startsWith('/')&&!input.includes('\0'),'state-input-source');
  return ['-v','error','-select_streams','v:0','-show_frames','-show_streams','-show_entries',
    'stream=codec_name,width,height,r_frame_rate,avg_frame_rate,time_base:frame=pts,width,height,key_frame',
    '-of','json',input];
}
export function validateStateInputMedia({bytes,copy,expectedSha,sourceSha,expectedSourceSha,probe}){
  need(hash(sourceSha)&&sourceSha===expectedSourceSha,'state-input-source-binding');
  need(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=EARLY_STATE_INPUT.inputMaxBytes,'state-input-size');
  need(hash(expectedSha)&&sha(bytes)===expectedSha,'state-input-media-binding');
  need(Buffer.isBuffer(copy)&&copy.equals(bytes),'state-input-copy-binding');
  need(probe?.streams?.length===1,'state-input-stream');const s=probe.streams[0];
  need(s.codec_name==='h264'&&s.width===160&&s.height===90&&s.r_frame_rate==='30/1'&&s.avg_frame_rate==='30/1','state-input-format');
  need(typeof s.time_base==='string'&&/^[1-9]\d*\/[1-9]\d*$/.test(s.time_base),'state-input-time-base');
  const [num,den]=s.time_base.split('/').map(BigInt);
  need(num<=1000000000n&&den<=1000000000n,'state-input-time-base-range');
  need(probe.frames?.length===120,'state-input-frame-count');
  for(const [i,f] of probe.frames.entries()){
    need(f.width===160&&f.height===90&&Number.isSafeInteger(f.pts)&&f.pts>=0,'state-input-frame');
    need(BigInt(f.pts)*num*30n===BigInt(i)*den,'state-input-pts-order');
    need(f.key_frame===0||f.key_frame===1,'state-input-keyframe');
  }
  need(probe.frames[0].key_frame===1,'state-input-first-keyframe');
  return {profile:EARLY_STATE_INPUT.name,bytes:bytes.length,sha256:expectedSha,sourceSha,
    width:160,height:90,fps:30,frames:120,durationSeconds:4,timeBase:s.time_base,
    firstPts:probe.frames[0].pts,lastPts:probe.frames.at(-1).pts,decode:'VERIFIED_INPUT_ONLY',
    actualSegmentSize:'NOT_TESTED',writerOrder:'NOT_TESTED',expectedDeletionWindow:'UNPROVEN',stateReady:false};
}
export function stateInputCapacity({inputBytes,copyBytes,otherVariableBytes=0,otherCopyBytes=0,
  fixedBytes=0,endReserveBytes=6*1024*1024}){
  for(const n of [inputBytes,copyBytes,otherVariableBytes,otherCopyBytes,fixedBytes,endReserveBytes])
    need(Number.isSafeInteger(n)&&n>=0,'state-input-capacity-integer');
  need(inputBytes<=EARLY_STATE_INPUT.inputMaxBytes&&copyBytes===inputBytes,'state-input-copy-size');
  const p=mixedRecordingProfile('continuous-r114'),protectedBytes=643*71237,additionalProtectedBytes=71237;
  need(p.E===67108864&&p.continuousMaxBytes===113246208&&p.protectedFiles===643&&p.segmentBytes===71237,'state-input-r114-contract');
  const marginBytes=p.continuousMaxBytes-p.E-protectedBytes-additionalProtectedBytes;
  // 미디어 보호량과 Workspace는 다른 예산. 사본/종료 증거를 Quota에 중복 합산하지 않는다.
  const variableBytes=inputBytes+otherVariableBytes+endReserveBytes,copyTotal=copyBytes+otherCopyBytes;
  const combinedBytes=fixedBytes+variableBytes+copyTotal,cap=448*1024*1024;
  need([variableBytes,copyTotal,combinedBytes,fixedBytes+cap,fixedBytes+2*cap].every(Number.isSafeInteger),'state-input-capacity-overflow');
  need(marginBytes>=0&&variableBytes<cap&&copyTotal<cap&&combinedBytes<fixedBytes+2*cap,'INPUT_CAPACITY_BLOCKED');
  return {protectedFiles:643,protectedBytes,additionalProtectedBytes,reservationBytes:p.E,
    quotaBytes:p.continuousMaxBytes,marginBytes,maxSegmentBytes:71237,
    variableBytes,copyBytes:copyTotal,combinedBytes,endReserveBytes,workspaceCapEach:cap,
    scope:'conditional R114 envelope; supplied Workspace costs only, not complete State capacity'};
}
// 합성 Mock 전용: 1/30, exclusive 끝 PTS(60 tick), 정확한 wall-clock 2000ms, Epoch 없는 단일 연속열.
// 실제 Writer의 1/1e9 timebase, inclusive 끝 PTS, Epoch 전환 receipt에는 적용하지 않는다.
// 실제 Writer 적격성은 별도 실측 증거로만 판정한다.
export function assessSyntheticStateWriterSegments(rows,{sourceSha,inputSha}={}){
  if(rows===null)return {actualSegmentSize:'NOT_TESTED',expectedDeletionWindow:'UNPROVEN',stateReady:false};
  need(hash(sourceSha)&&hash(inputSha)&&Array.isArray(rows),'state-input-segment-binding');
  const channels={};const ids=new Set();
  for(const r of rows){
    need(['9101','9201'].includes(r.channel)&&r.sourceSha===sourceSha&&r.inputSha===inputSha,'state-input-segment-source');
    need(r.writer==='GStreamerSegmentWriter'&&r.finalized===true&&r.fileVerified===true&&hash(r.fileSha), 'state-input-segment-evidence');
    need(typeof r.id==='string'&&r.id.length>0&&!ids.has(r.id),'state-input-segment-id');ids.add(r.id);
    need(typeof r.store==='string'&&r.store.length>0&&Number.isSafeInteger(r.order)&&r.order>0,'state-input-segment-order');
    need(Number.isSafeInteger(r.bytes)&&r.bytes>0&&r.bytes===r.catalogBytes&&r.bytes<=71237,'state-input-segment-size');
    need([r.startedMs,r.finishedMs,r.ptsStart,r.ptsEnd].every(Number.isSafeInteger)&&r.startedMs>=0&&r.ptsStart>=0&&r.ptsEnd>r.ptsStart&&r.timeBase=== '1/30','state-input-segment-time');
    need(r.finishedMs-r.startedMs===2000&&r.ptsEnd-r.ptsStart===60,'state-input-segment-duration');
    const c=channels[r.channel]??={rows:[]},prior=c.rows.at(-1);
    if(prior)need(r.order>prior.order&&r.store===prior.store&&r.startedMs>=prior.finishedMs&&r.ptsStart>=prior.ptsEnd,'state-input-segment-sequence');
    c.rows.push(r);
  }
  for(const channel of ['9101','9201']){
    const list=channels[channel]?.rows;need(list?.length>=2,'state-input-segment-coverage');
    const sizes=list.map(r=>r.bytes),sum=sizes.reduce((a,b)=>a+b,0);need(Number.isSafeInteger(sum),'state-input-byte-overflow');
    const min=Math.min(...sizes),max=Math.max(...sizes),mean=sum/list.length;
    const elapsedMs=list.at(-1).finishedMs-list[0].startedMs,rate=sum/(elapsedMs/1000),boundary=46137344;
    channels[channel]={count:list.length,bytes:sum,minBytes:min,meanBytes:mean,maxBytes:max,
      sizeDistribution:Object.fromEntries([...new Set(sizes)].sort((a,b)=>a-b).map(b=>[b,sizes.filter(v=>v===b).length])),
      elapsedMs,bytesPerSecond:rate,meanTargetMet:mean>=51200&&mean<=61440,
      conditionalDeletionSeconds:boundary/rate,continuousTwoSecondRange:[boundary/max*2,boundary/min*2]};
  }
  return {actualSegmentSize:'NOT_TESTED',syntheticReceipt:'VALIDATED',channels,expectedDeletionWindow:'SYNTHETIC_ESTIMATE',stateReady:false,
    limitations:'synthetic single-epoch mock only; no product receipt/file verification, Hold/Pin/Admission/deletion timing or long-run guarantee'};
}
