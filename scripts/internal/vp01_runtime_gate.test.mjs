// 파일 용도: VP01 판정에 필요한 사례, 사전 조건과 정리 결과를 검사한다.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {requiredDirectCases,preflight,frame75Vp01,phaseGate,finalGate,manifest,closeGstCacheLinks} from './vp01_runtime_gate.mjs';
let passed=0;function test(label,f){f();++passed;console.log('PASS',label);}
const valid={build:{status:'PASS',productSourceFingerprint:'x',binarySha256:'b',archiveSha256:'a'},direct:{status:'PASS',nativeLifetimeQualified:true,results:requiredDirectCases.map(name=>({name,status:'PASS'})),identity:{productSourceFingerprint:'x',binarySha256:'b',archiveSha256:'a'}},protection:{status:'PASS'},limits:{runtimeRuns:0,diagnosticRuns:0,diagnosticMax:0,finalRuntimeRuns:0,finalRuntimeMax:1,runtimeMax:1,runtimeSecondsMax:600,runtimeSecondsUsed:0,directBundles:3},compiled:{status:'PASS',source:'x',archive:'a'}};
test('complete preflight accepted',()=>preflight(valid));
for(const [k,patch] of [['direct',{status:'FAIL'}],['protection',{status:'FAIL'}],['compiled',{status:'NOT_RUN'}],['limits',{runtimeRuns:1,runtimeMax:1,runtimeSecondsMax:600,directBundles:3}]])test('reject '+k,()=>assert.throws(()=>preflight({...valid,[k]:patch})));
const rows=[];for(let p=1;p<=13;++p)rows.push({phase:p,status:'RUNNING'},{phase:p,status:'PASS'});rows.push({phase:14,status:'RUNNING'});
test('phase14 waits for external cleanup',()=>assert.equal(phaseGate(rows).pass,true));test('phase reorder rejected',()=>assert.throws(()=>phaseGate(rows.slice(2))));test('first failure cannot advance',()=>assert.throws(()=>phaseGate([{phase:1,status:'RUNNING'},{phase:1,status:'FAIL'},{phase:1,status:'PASS'}])));
const f={frames:75,frameRows:Array.from({length:75},(_,i)=>({stream:0,dts:i,pts:i,duration:1,bytes:100,hash:'a'.repeat(64)})),progressEnd:true,code:0,dupFrames:0,dropFrames:0,timebase:'1/15'};
test('VP01 actual 75/15fps contract',()=>assert(frame75Vp01(f).pass));for(const patch of [{frames:74},{timebase:'1/30'},{dropFrames:1},{progressEnd:false},{code:1},{deadlineExceeded:true}])test('reject frame boundary '+JSON.stringify(patch),()=>assert(!frame75Vp01({...f,...patch}).pass));
const good={exitCode:0,controllerPass:true,sdkPass:true,rtspPass:true,warningCount:0,cleanupPass:true,manifestPass:true,elapsedMs:599999};test('final gate',()=>assert(finalGate(good)));for(const patch of [{elapsedMs:600001},{sdkPass:false},{cleanupPass:false},{warningCount:1},{firstFailure:'first'}])test('reject final boundary '+JSON.stringify(patch),()=>assert(!finalGate({...good,...patch})));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'vp01-manifest-'));try{fs.writeFileSync(path.join(dir,'input'),'original');const before=manifest(dir);fs.writeFileSync(path.join(dir,'input'),'changed');test('independent manifest detects mutation',()=>assert.notDeepEqual(manifest(dir),before));fs.symlinkSync(path.join(dir,'input'),path.join(dir,'link'));test('manifest rejects symlink',()=>assert.throws(()=>manifest(dir)));fs.unlinkSync(path.join(dir,'link'));}finally{fs.unlinkSync(path.join(dir,'input'));fs.rmdirSync(dir);}


for(const [label,direct] of [['missing',{...valid.direct,results:valid.direct.results.slice(1)}],['duplicate',{...valid.direct,results:[...valid.direct.results,valid.direct.results[0]]}],['stale-binary',{...valid.direct,identity:{...valid.direct.identity,binarySha256:'old'}}],['unqualified',{...valid.direct,nativeLifetimeQualified:false}]])test('reject direct '+label,()=>assert.throws(()=>preflight({...valid,direct})));

console.log('PASS total='+passed);

const owned=fs.mkdtempSync(path.join(os.tmpdir(),'vp01-cache-'));
try{const cache=path.join(owned,'cache'),sdk=path.join(owned,'sdk');fs.mkdirSync(cache);fs.mkdirSync(sdk);const target=path.join(sdk,'plugin.so');fs.writeFileSync(target,'unchanged');fs.symlinkSync(target,path.join(cache,'plugin.so'));
 test('cleanup unlinks cache only, preserves SDK bytes',()=>{assert.equal(closeGstCacheLinks(cache,sdk).length,1);assert.equal(fs.readFileSync(target,'utf8'),'unchanged');assert.deepEqual(manifest(cache),{});});
 fs.symlinkSync('/dev/null',path.join(cache,'foreign'));test('cleanup rejects foreign cache link',()=>assert.throws(()=>closeGstCacheLinks(cache,sdk)));fs.unlinkSync(path.join(cache,'foreign'));fs.unlinkSync(target);fs.rmdirSync(cache);fs.rmdirSync(sdk);
}finally{fs.rmdirSync(owned);}

for(const patch of [{runtimeRuns:2},{diagnosticRuns:2},{finalRuntimeRuns:1},{runtimeSecondsUsed:601}])test('R06 execution limit '+JSON.stringify(patch),()=>assert.throws(()=>preflight({...valid,limits:{...valid.limits,...patch}})));
test('R06 rejects diagnostic Application execution',()=>assert.throws(()=>preflight({...valid,limits:{...valid.limits,runtimeRuns:1,diagnosticRuns:1,runtimeSecondsUsed:600}})));
for(const patch of [{diagnosticMax:1},{runtimeMax:2},{runtimeSecondsMax:1200},{directBundles:4},{directBundles:0},{runtimeSecondsUsed:0.01}])test('R06 exact approval '+JSON.stringify(patch),()=>assert.throws(()=>preflight({...valid,limits:{...valid.limits,...patch}})));
console.log('PASS final total='+passed);
