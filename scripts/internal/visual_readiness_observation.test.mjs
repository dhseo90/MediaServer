// 파일 용도: 시각 검증의 준비 상태와 관측 누락을 구분하는지 검사한다.
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import crypto from 'node:crypto';import {spawnSync} from 'node:child_process';
import {verifyVisualAssets,cacheMatchesSeed,evaluateVisualObservation,causeVerdict,preflightVerdict} from './visual_readiness_observation.mjs';
const seed={channelId:'1',segmentId:'test-segment',mediaSha256:'a'.repeat(64),anchorUtcMs:1000,representativePtsNs:Array.from({length:8},(_,i)=>i*1e9)};
const good=()=>({alive:true,health:200,sentMs:10,receivedMs:20,status:{http:200,body:{enabled:true,state:'ready',searchAvailable:true,
 index:{origin:'rebuild',generation:1,publishedAtMs:1001},refresh:{attemptState:'succeeded',usingPreviousPublication:false},channels:[{channelId:'1',indexedFrames:8}]}},
 cache:{product:{loaded:true,documents:seed.representativePtsNs.map(mediaPts=>({channelId:'1',segmentId:seed.segmentId,mediaSha256:seed.mediaSha256,eventId:'',mediaPts,timeBaseNum:1,timeBaseDen:1e9,dimensions:768,finite:true,norm:1}))}}});
const evaluate=o=>evaluateVisualObservation(o,seed);
const cleanup={process:{exited:true,exitCode:0,signalCode:null,forced:false},rootAbsent:true,http:{closed:true},rtsp:{closed:true},udpClosed:true};
test('VR01 missing/invalid model assets are preflight failures, not model execution failures',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'visual-assets-'));try{
 const spec={file:'model',bytes:3,sha256:crypto.createHash('sha256').update('abc').digest('hex')};
 assert.throws(()=>verifyVisualAssets(root,[spec]),/model-asset-missing/);fs.writeFileSync(path.join(root,'model'),'abc');
 assert.equal(verifyVisualAssets(root,[spec]).length,1);fs.writeFileSync(path.join(root,'model'),'abd');assert.throws(()=>verifyVisualAssets(root,[spec]),/model-asset-hash/);
 }finally{fs.rmSync(root,{recursive:true});assert(!fs.existsSync(root));}
});
test('VR02 constructor/loader failure observable only as status503; never invent a loaded state',()=>{
 const o=good();o.status={http:503,body:{error:'visual-search-unavailable'}};assert.equal(evaluate(o).observedReady,false);
});
test('VR03 Health200 without embeddings is not ready',()=>{const o=good();o.cache.product.loaded=false;assert.equal(evaluate(o).observedReady,false);});
test('VR04 complete embeddings without published index is not ready',()=>{const o=good();o.status.body.index=null;assert.equal(evaluate(o).observedReady,false);});
test('VR05 ready API plus exact current seed/finite normalized eight vectors accepted',()=>assert.equal(evaluate(good()).acceptedWithin60s,true));
test('VR06 response arriving at/after deadline never retroactively passes',()=>{
 for(const receivedMs of [60000,60001,180000]){const o=good();o.sentMs=59999;o.receivedMs=receivedMs;assert.equal(evaluate(o).acceptedWithin60s,false);assert.equal(evaluate(o).observedReady,true);}
});
test('VR07 stale source, wrong index, partial/nonfinite/non-normalized vector rejected',()=>{
 for(const alter of [o=>o.cache.product.documents[0].segmentId='prior',o=>o.cache.product.documents[0].mediaSha256='b'.repeat(64),
 o=>o.cache.product.documents[0].dimensions=767,o=>o.cache.product.documents[0].norm=.5,o=>o.cache.product.documents[0].finite=false,o=>o.cache.product.documents.pop(),
 o=>o.cache.product.documents[0].mediaPts=7e9,o=>o.status.body.index.origin='cache',o=>o.status.body.index.publishedAtMs=999,
 o=>o.status.body.channels[0].channelId='2',o=>o.status.body.refresh.usingPreviousPublication=true]){const o=good();alter(o);assert.equal(evaluate(o).observedReady,false);}
});
test('VR08 deadline exceeded at request admission is never accepted',()=>{const o=good();o.sentMs=60001;o.receivedMs=60002;assert.equal(evaluate(o).acceptedWithin60s,false);});
test('VR09 early product exit rejects apparently ready response',()=>{const o=good();o.alive=false;assert.equal(evaluate(o).reason,'product-premature-exit');});
test('VR10 cleanup failure blocks the final diagnostic verdict',()=>{
 assert.equal(causeVerdict(evaluate(good()),3,cleanup),'V450_VISUAL_READINESS_ORACLE_DEFECT_CONFIRMED');
 for(const alter of [c=>c.rootAbsent=false,c=>c.http.closed=false,c=>c.udpClosed=false,c=>c.process.forced=true,c=>c.process.exitCode=1]){
 const c=structuredClone(cleanup);alter(c);assert.equal(causeVerdict(evaluate(good()),3,c),'CLEANUP_FAILED');}
});
test('VR11 actual native product-policy cache read versus legacy oracle; no model invocation',()=>{
 const tool=process.env.VISUAL_READINESS_PROBE;assert(tool,'explicit compiled probe required');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'visual-native-cache-'));fs.chmodSync(root,0o700);
 try{const built=spawnSync(tool,['--cache-probe-test',root],{encoding:'utf8',timeout:5000});assert.equal(built.status,0,built.stderr);
 const probe=JSON.parse(built.stdout);assert.equal(cacheMatchesSeed(probe,seed),true);
 const legacy=spawnSync(tool,['--cache-check',root],{encoding:'utf8',timeout:5000});
 assert.equal(legacy.status,0);assert.equal(probe.automatic.loaded,process.platform!=='darwin');
 if(process.platform==='darwin')assert.equal(probe.automatic.error,'visual-cache-missing');
 const actual=spawnSync(tool,['--cache-diagnostic',root],{encoding:'utf8',timeout:5000});assert.equal(actual.status,0);assert.equal(cacheMatchesSeed(JSON.parse(actual.stdout),seed),true);
 }finally{fs.rmSync(root,{recursive:true});assert(!fs.existsSync(root));}
});

test('VR12 corrected native oracle rejects absent, corrupt and wrong-policy cache',()=>{
 const tool=process.env.VISUAL_READINESS_PROBE;assert(tool);const root=fs.mkdtempSync(path.join(os.tmpdir(),'visual-policy-negative-'));fs.chmodSync(root,0o700);
 const run=mode=>spawnSync(tool,[mode,root],{encoding:'utf8',timeout:5000});
 try{
 assert.equal(run('--cache-check').status,3);assert.equal(run('--cache-probe-test').status,0);
 const file=fs.readdirSync(root).find(x=>x.endsWith('.v1'));assert(file);const target=path.join(root,file),bytes=fs.readFileSync(target);
 const bad=Buffer.from(bytes);bad[0]^=1;fs.writeFileSync(target,bad);assert.equal(run('--cache-check').status,3);fs.writeFileSync(target,bytes);
 const wrong=file.startsWith('visual-software-v1-')?file.replace('visual-software-v1-','visual-'):file.replace('visual-','visual-software-v1-');
 fs.renameSync(target,path.join(root,wrong));assert.equal(run('--cache-check').status,3);fs.renameSync(path.join(root,wrong),target);
 assert.equal(run('--cache-check').status,0);
 }finally{fs.rmSync(root,{recursive:true});assert(!fs.existsSync(root));}
});
test('VR13 preflight requires timely current readiness and complete cleanup',()=>{
 assert.equal(preflightVerdict(evaluate(good()),cleanup),'V450_VISUAL_READINESS_ORACLE_TARGETED_VERIFIED');
 for(const o of [{...good(),receivedMs:60001},{...good(),alive:false}])assert.equal(preflightVerdict(evaluate(o),cleanup),'V450_VISUAL_READINESS_ORACLE_PREFLIGHT_FAILED');
 assert.equal(preflightVerdict(evaluate(good()),{...cleanup,rootAbsent:false}),'V450_VISUAL_READINESS_ORACLE_PREFLIGHT_FAILED');
});
