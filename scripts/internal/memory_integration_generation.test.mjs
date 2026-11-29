// 파일 용도: 제품 서버 기동 없이 실제 Writer와 세대를 다시 읽고 수집기 실패 계약을 검사한다.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import vm from 'node:vm';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';
import {recordingEvidenceGate,finalizeRecordingEvidence,finalizeOwnedRuntime} from './memory_integration_evidence.mjs';import {integrationGate} from './memory_integration_gate.mjs';
const [R,O,buildArg]=process.argv.slice(2),C=path.join(R,'candidate'),B=path.resolve(buildArg??process.env.MEDIA_INTEGRATION_BUILD??path.join(R,'build-candidate'));fs.mkdirSync(O,{recursive:true});const checks=[],commands=[];const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');const need=(v,m)=>{if(!v)throw Error(m);};
const tmp=path.join(O,'real-writer');fs.mkdirSync(tmp);fs.mkdirSync(path.join(O,'tmp'));const env={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:path.join(O,'tmp'),GST_REGISTRY:path.join(O,'gst-registry.bin'),GST_REGISTRY_1_0:path.join(O,'gst-registry.bin'),MEDIA_SERVER_GST_PLUGIN_PROFILE:'headless'};
function call(name,cmd){const p=spawnSync(cmd[0],cmd.slice(1),{encoding:'utf8',env,timeout:30000});const rec={name,command:cmd,exit:p.status,signal:p.signal,error:p.error?.code??null,stdout:p.stdout??'',stderr:p.stderr??''};commands.push(rec);fs.writeFileSync(path.join(O,name+'.json'),JSON.stringify(rec,null,2));assert(!p.error&&!p.signal,'test engine subprocess failure');return p;}
function check(name,fn){fn();checks.push({name,pass:true});}
const hashes=root=>Object.fromEntries(fs.readdirSync(root,{recursive:true,withFileTypes:true}).filter(x=>x.isFile()).map(x=>{const p=path.join(x.parentPath??x.path,x.name);return [path.relative(root,p),sha(p)];}));
let firstFailure=null;
try{
 const p=call('actual-writer',['/bin/bash','-c','source "$1"; media_server_apply_homebrew_gst_env || exit $?; exec "$2" "$3"','writer',path.join(C,'scripts/internal/env_common.sh'),path.join(B,'memory-integration-generation-writer'),path.join(tmp,'recordings')]);
 check('actual-writer-generation-publish-and-finish',()=>{assert.equal(p.status,0,p.stderr);const x=JSON.parse(p.stdout.trim());assert.equal(x.inputPackets,30);assert.equal(x.publishedSegments,1);assert(x.writerComplete&&x.storeFinished);assert.equal(x.finalRam+x.finalScratch+x.finalFd,0);assert(!/WARNING|CRITICAL/.test(p.stderr));});
 const runner=fs.readFileSync(path.join(C,'scripts/internal/memory_integration_runtime.mjs'),'utf8');const fragment=runner.slice(runner.indexOf('function recordingEvidence(){'),runner.indexOf('async function until'));
 const before=hashes(path.join(tmp,'recordings')),result={},context=vm.createContext({tmp,out:O,B,fs,path,spawnSync,sha,need,recordingEvidenceGate,result});const collect=vm.runInContext('('+fragment.trim()+')',context);
 check('actual-reader-full-source-generation-media-binding',()=>{assert(finalizeRecordingEvidence(result,collect),result.firstFailure);assert.equal(result.recordingEvidence.rows.length,1);assert.equal(result.recordingEvidence.rows[0].generation.storeId,result.recordingEvidence.rows[0].catalog.segment.store_id);});
 const good=JSON.parse(JSON.stringify(result.recordingEvidence.rows));
 check('real-media-thirty-decoded-frames',()=>assert.equal(Number(good[0].probe.body.streams[0].nb_read_frames),30));
 check('readonly-durable-bytes-unchanged',()=>assert.deepEqual(hashes(path.join(tmp,'recordings')),before));
 check('reader-lease-released-and-reopen',()=>{const q=call('reader-reopen',[path.join(B,'memory-integration-catalog-reader'),path.join(tmp,'recordings'),'1']);assert.equal(q.status,0,q.stderr);assert.deepEqual(JSON.parse(q.stdout).rows,good.map(x=>x.catalog));});
 const manifest=JSON.parse(fs.readFileSync(path.join(tmp,'recordings/recording-generation.json')));
 const cases=[
 ['generation-absent',d=>fs.unlinkSync(path.join(d,'recording-generation.json')),'1','managed generation files absent'],
 ['legacy-only',d=>{fs.unlinkSync(path.join(d,'recording-generation.json'));fs.unlinkSync(path.join(d,'.recording-store-format'));},'1','managed generation files absent'],
 ['no-segment',()=>{},'missing-channel','segments: no finalized V2 segment'],
 ['metadata-corrupt',d=>fs.appendFileSync(path.join(d,manifest.snapshot.name),'corrupt'),'1','CATALOG_REJECT:'],
 ['generation-store-mismatch',d=>{const m=JSON.parse(fs.readFileSync(path.join(d,'recording-generation.json')));m.storeId='another-store';fs.writeFileSync(path.join(d,'recording-generation.json'),JSON.stringify(m)+'\n');},'1','CATALOG_REJECT: journal:'],
 ['unpublished-generation',d=>fs.renameSync(path.join(d,'recording-generation.json'),path.join(d,'recording-generation.pending')),'1','managed generation files absent'],
 ['missing-active-component',d=>fs.unlinkSync(path.join(d,manifest.active.name)),'1','CATALOG_REJECT: journal:'],
 ['invalid-channel-query',()=>{},'bad/channel','CATALOG_REJECT: locations:']
 ];
 for(const [name,change,channel,reason]of cases){const d=path.join(O,name);fs.cpSync(path.join(tmp,'recordings'),d,{recursive:true});change(d);check(name,()=>{const q=call('reader-'+name,[path.join(B,'memory-integration-catalog-reader'),d,channel]);assert.equal(q.status,3,q.stderr);assert.equal(q.stdout,'');assert(q.stderr.includes(reason),q.stderr);assert(!q.stderr.includes('ENGINE_ERROR'));});}
 for(const [name,mutate,reason]of [
 ['wrong-recording-id',x=>x[0].catalog.sourceBinding.segment_id='other','SEGMENT_IDENTITY_MISMATCH'],
 ['wrong-generation',x=>x[0].generation.storeId='other','GENERATION_IDENTITY_MISMATCH'],
 ['partial-metadata',x=>delete x[0].catalog.sourceBinding,'SEGMENT_IDENTITY_MISMATCH'],
 ['wrong-real-bytes',x=>x[0].actualSize++,'MEDIA_BYTES_MISMATCH'],
 ['empty-reader-result',x=>x.pop(),'NO_FINALIZED_MEDIA']])check(name,()=>{const x=structuredClone(good);mutate(x);const g=recordingEvidenceGate(x,'1');assert.equal(g.pass,false);assert(g.failures.includes(reason),JSON.stringify(g));});
 check('reader-internal-exception-fails-closed',()=>{const x={exitCode:0};assert.equal(finalizeRecordingEvidence(x,()=>{throw new TypeError('synthetic reader engine');}),false);assert.equal(x.recordingFinalization.error,'synthetic reader engine');assert.equal(x.exitCode,0);assert.equal(x.recordingFinalization.status,'FAIL');});
 check('first-failure-preserved',()=>{const x={firstFailure:'earlier failure'};finalizeRecordingEvidence(x,()=>{throw Error('later reader');});assert.equal(x.firstFailure,'earlier failure');assert.equal(x.recordingFinalization.error,'later reader');});
 check('duplicate-finalization-rejected',()=>{const x={};assert(finalizeRecordingEvidence(x,()=>x.recordingEvidence={gate:{pass:true}}));let calls=0;assert.equal(finalizeRecordingEvidence(x,()=>calls++),false);assert.equal(calls,0);assert.equal(x.recordingFinalization.status,'FAIL');});
 check('cleanup-error-fails-and-keeps-first',()=>{const x={pass:true,firstFailure:'first'};assert.equal(finalizeOwnedRuntime(x,()=>{throw Error('cleanup denied');}),false);assert.equal(x.pass,false);assert.equal(x.firstFailure,'first');assert.equal(x.cleanupFailure,'cleanup denied');});
 check('metadata-failure-retains-completed-rtsp',()=>{const x={rtspCycles:[{pass:true},{pass:true}]};finalizeRecordingEvidence(x,()=>{throw Error('metadata rejected');});assert(x.rtspCycles.every(y=>y.pass));assert.equal(x.recordingFinalization.status,'FAIL');assert(integrationGate({...x,recordingEvidence:{gate:{pass:false}}}).failures.includes('SEGMENT_EVIDENCE_NOT_QUALIFIED'));});
 check('real-runner-order-and-failure-binding',()=>{assert(runner.indexOf('for(let i=0;i<2;i++)')<runner.indexOf('finalizeRecordingEvidence(result,recordingEvidence)'));assert(runner.indexOf('result.stop=await stopServer')<runner.indexOf('finalizeRecordingEvidence(result,recordingEvidence)'));assert(runner.includes("result.firstFailure??=scrub(e.message)")&&runner.includes('rtspNotRun:2-rtspCycles.length'));assert(runner.includes('!result.firstFailure&&!result.cleanupFailure'));});
}catch(e){firstFailure=e.stack??String(e);}
const summary={status:firstFailure?'FAIL':'PASS',pass:checks.length,fail:firstFailure?1:0,firstFailure,checks,productRuntimeCount:0,scope:'actual Writer and Catalog native direct execution, real files and encoded packets; not media_server Runtime',testOnlySigkill:commands.filter(x=>x.signal==='SIGKILL').length};fs.writeFileSync(path.join(O,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));process.exitCode=firstFailure?1:0;
