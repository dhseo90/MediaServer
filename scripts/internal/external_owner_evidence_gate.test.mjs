// 파일 용도: 외부 소유자의 수집 결과와 증거 거부 조건을 검사한다.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {ownerKinds,sameProcess,bindExecutable,readProcess,rssState,collectStreams,snapshotStreams,qualifyExternalEvidence as gate} from './external_owner_evidence_gate.mjs';
const R=process.argv[2],out=process.argv[3],B=path.join(R,'build-candidate'),results=[];fs.mkdirSync(out,{recursive:true});
const clone=x=>structuredClone(x),hash=x=>crypto.createHash('sha256').update(x).digest('hex'),run='11111111-1111-4111-8111-111111111111';
const identity={valid:true,pid:101,startIdentity:'macos:100:1',ppid:100,parentStartIdentity:'macos:99:1',pgid:101,processStatus:2,executableHex:Buffer.from('/synthetic/product').toString('hex'),device:'1',inode:'2',fileSize:'3',mtimeSeconds:'4',mtimeNanos:'5',error:0};
function stream(i=identity,r=run,start=1000,finish=1500){const id=`${r}-${i.pid}-${i.startIdentity.split(':').slice(1).join('-')}`;const empty=Object.fromEntries(ownerKinds.map(k=>[k,{acquired:0,released:0,live:0,peak:0}]));const final=Object.fromEntries(ownerKinds.map(k=>[k,{acquired:k==='session'?2:1,released:k==='session'?2:1,live:0,peak:k==='session'?2:1}]));const row=(seq,stage,t,owners)=>({runId:r,streamId:id,identity:clone(i),timestampMs:t,pid:i.pid,seq,stage,collectorErrors:0,errors:0,envOrderErrors:0,runs:seq?5:0,sqlErrors:0,owners});const rawText=[row(0,'start',start,empty),row(1,'final',finish,final)].map(JSON.stringify).join('\n')+'\n';return {source:id+'.jsonl',rawText,sha256:hash(rawText),executableBinding:{identity:clone(i),executable:'/synthetic/product',sha256:'a'.repeat(64)}};}
function fixture(){const exit={closed:true,identity:clone(identity),code:0,signal:null,atMs:1600};const sampled=rssState({state:'SAMPLED',identity:clone(identity),atMs:1400,rssBytes:419430400},identity);const ended=rssState({state:'ABSENT',identity:{pid:101,valid:false},atMs:1700,rssBytes:null},identity,exit);return {runId:run,product:clone(identity),productSha256:'a'.repeat(64),startedAt:900,exit,streams:[stream()],observedEventCount:2,collector:{initialized:true,closed:true,errors:[]},cleanup:{pass:true},functionalPass:true,followingGatesReached:true,resourcePass:true,diagnosticsPass:true,samples:[sampled,ended],foreignProofs:[]};}
function edit(x,fn,index=0){const s=x.streams[index],rows=s.rawText.trim().split('\n').map(JSON.parse);fn(rows);s.rawText=rows.map(JSON.stringify).join('\n')+'\n';s.sha256=hash(s.rawText);}
async function test(id,type,fn){try{const detail=await fn();results.push({id,type,status:'PASS',detail});}catch(e){results.push({id,type,status:'FAIL',error:e.stack});}}
function expectPass(x){const r=gate(x);assert.equal(r.pass,true,JSON.stringify(r.failures));return {gate:'PASS',events:r.rawEventCount,classes:r.streams.map(s=>s.classification)};}
function expectFail(x,code){const r=gate(x);assert.equal(r.pass,false,'unexpected gate PASS');assert(r.failures.some(f=>f.code===code),JSON.stringify(r.failures));return {gate:'FAIL',expectedReason:code,actualReasons:r.failures.map(f=>f.code)};}
const positives=[
 ['P01',()=>fixture()],['P02',()=>fixture()],['P03',()=>{const x=fixture();edit(x,rows=>{const mid=clone(rows[1]);mid.stage='session-create';mid.timestampMs=1200;mid.owners.session={acquired:2,released:0,live:2,peak:2};rows[1].seq=2;rows.splice(1,0,mid);});x.observedEventCount=3;return x;}],
 ['P04',()=>{const x=fixture(),child={...identity,pid:102,ppid:101,parentStartIdentity:identity.startIdentity,startIdentity:'macos:101:1',inode:'6'};x.streams.push(stream(child,run,1100,1450));x.observedEventCount=4;return x;}],
 ['P05',()=>{const x=fixture(),r='22222222-2222-4222-8222-222222222222',i={...identity,pid:202,ppid:201,pgid:202,startIdentity:'macos:102:2'},s=stream(i,r);x.streams.push(s);x.observedEventCount=4;x.foreignProofs.push({runId:r,identity:i,sourceSha256:s.sha256,executableSha256:s.executableBinding.sha256,spawnObserved:true,closed:true,exitCode:0,parentPid:201,startedAt:900,closedAt:1600});return x;}],
 ['P06',()=>{const x=fixture();for(const pid of [102,103])x.streams.push(stream({...identity,pid,ppid:101,parentStartIdentity:identity.startIdentity,startIdentity:`macos:101:${pid}`},run,1100,1450));x.observedEventCount=6;return x;}],
 ...['P07','P08','P09','P10','P11','P12'].map(id=>[id,()=>fixture()])];
for(const [id,make]of positives)await test(id,'Positive',()=>expectPass(make()));
const negatives=[
 ['N01','UNKNOWN_ORIGIN',x=>{edit(x,r=>r.forEach(e=>{e.pid=102;e.identity.pid=102;}));}],
 ['N02','UNKNOWN_ORIGIN',x=>{x.streams[0].executableBinding=null;}],
 ['N03','STREAM_IDENTITY_CHANGED',x=>edit(x,r=>r[1].runId='22222222-2222-4222-8222-222222222222')],
 ['N04','STREAM_IDENTITY_CHANGED',x=>edit(x,r=>r[1].identity.startIdentity='macos:200:1')],
 ['N05','UNKNOWN_ORIGIN',x=>{const i={...identity,pid:202,pgid:202};x.streams.push(stream(i,'22222222-2222-4222-8222-222222222222'));x.observedEventCount=4;}],
 ['N06','SEQUENCE_NOT_CONTIGUOUS',x=>edit(x,r=>r[1].seq=2)],['N07','SEQUENCE_NOT_CONTIGUOUS',x=>edit(x,r=>r[1].seq=0)],['N08','SEQUENCE_NOT_CONTIGUOUS',x=>edit(x,r=>r.reverse())],
 ['N09','STREAM_IDENTITY_INVALID',x=>edit(x,r=>r.forEach(e=>delete e.streamId))],
 ['N10','COLLECTOR_NOT_INITIALIZED',x=>x.collector.initialized=false],['N11','COLLECTOR_INTERNAL_ERROR',x=>x.collector.errors.push({type:'TypeError',message:'synthetic internal failure'})],['N12','COLLECTION_INCOMPLETE',x=>x.collector.closed=false],
 ['N13','FINAL_BOUNDARY_MISSING',x=>{edit(x,r=>r.pop());x.observedEventCount=1;}],
 ['N14','OWNER_COUNTER_INVALID',x=>edit(x,r=>r[1].owners.value.released=0)],
 ['N15','RSS_SAMPLE_INVALID',x=>{x.samples[0].rssBytes=0;x.samples[0].raw.rssBytes=0;}],
 ['N16','RSS_EXIT_UNCONFIRMED',x=>x.exit.closed=false],
 ['N17','RSS_IDENTITY_MISMATCH',x=>x.samples[0].pid=202],
 ['N18','RSS_SAMPLE_INVALID',x=>x.samples[0].raw.identity.startIdentity='macos:200:1'],
 ['N19','PRODUCT_EXIT_FAILED',x=>x.exit.code=1],
 ['N20','OWNER_RETAINED',x=>{edit(x,r=>{r[1].owners.session.live=1;r[1].owners.session.released=1;});}],
 ['N21','EXIT_IDENTITY_UNCONFIRMED',x=>delete x.exit.closed],
 ['N22','FOLLOWING_GATES_NOT_PASSED',x=>x.followingGatesReached=false],
 ['N23','FUNCTIONAL_CONTRACT_NOT_MET',x=>{x.functionalPass=false;x.collector.closed=false;}],
 ['N24','EVENT_COUNT_MISMATCH',x=>{edit(x,r=>r.pop());}],
];
for(const [id,code,mutate]of negatives)await test(id,'Negative',()=>{const x=fixture();mutate(x);return expectFail(x,code);});
await test('H01','Historical',()=>{const x=fixture(),rawText=fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),'fixtures/external-owner-mixed-sdk.jsonl'),'utf8');x.streams=[{source:'historical.jsonl',rawText,sha256:hash(rawText),executableBinding:null}];x.observedEventCount=rawText.trim().split('\n').length;return expectFail(x,'UNKNOWN_ORIGIN');});
await test('R01','RSS State',()=>{assert.equal(rssState({state:'SAMPLED',identity,atMs:1,rssBytes:0},identity).state,'UNKNOWN');assert.equal(rssState({state:'ABSENT',identity:{pid:101},atMs:1,rssBytes:null},identity).state,'UNKNOWN');assert.equal(rssState({state:'SAMPLED',identity:{...identity,pid:202},atMs:1,rssBytes:10},identity).state,'IDENTITY_MISMATCH');return 'zero, absent without exit, different process rejected';});
await test('R02','Parser',()=>{const x=fixture();x.streams[0].rawText='{malformed}\n';x.streams[0].sha256=hash(x.streams[0].rawText);return expectFail(x,'LOG_PARSER_INTERNAL_ERROR');});
await test('R03','Final boundary',()=>{const x=fixture();edit(x,r=>{const e=clone(r[1]);e.seq=2;r.push(e);});x.observedEventCount=3;return expectFail(x,'EVENT_AFTER_FINAL');});
// 합성 정책 사례와 별개로 네이티브 수집기의 실제 수명을 검사한다. 제품은 기동하지 않는다.
await test('L01','Native collector',async()=>{
 const directory=path.join(out,'native-streams');fs.mkdirSync(directory);const runId=crypto.randomUUID(),reader=path.join(B,'external-owner-process-reader');const executable=path.join(B,'external-owner-collector-probe');
 const child=spawn('/bin/bash',['-c','export DYLD_INSERT_LIBRARIES="$1"; exec "$2"','probe',path.join(B,'external-owner-observer.dylib'),executable],{env:{PATH:process.env.PATH,MEDIA_SERVER_TEST_EXTERNAL_OWNER_RUN:runId,MEDIA_SERVER_TEST_EXTERNAL_OWNER_LOG:directory},stdio:['pipe','pipe','pipe'],detached:true});
 let stdout='',stderr='';child.stderr.on('data',b=>stderr+=b);let code;const closed=new Promise(resolve=>child.once('close',c=>{code=c;resolve();}));const limit=setTimeout(()=>child.kill('SIGTERM'),10000);try{
  await new Promise((resolve,reject)=>{child.stdout.on('data',b=>{stdout+=b;if(stdout.includes('READY'))resolve();});child.once('error',reject);child.once('close',()=>reject(Error('native premature exit')));});
  const sampled=readProcess(reader,child.pid);assert.equal(sampled.state,'SAMPLED');const binding=bindExecutable(sampled.identity);assert.equal(binding.sha256,hash(fs.readFileSync(executable)));const registry={};snapshotStreams(directory,registry);child.stdin.end('x');await closed;assert.equal(code,0);assert.equal(stderr,'');
  const streams=collectStreams(directory,registry);assert.equal(streams.length,2);const parsed=streams.map(s=>s.rawText.trim().split('\n').map(JSON.parse)),main=parsed.find(r=>r[0].pid===child.pid),sub=parsed.find(r=>r[0].pid!==child.pid);assert(sameProcess(main[0].identity,sampled.identity));assert.equal(sub[0].identity.ppid,child.pid);assert.equal(sub[0].identity.parentStartIdentity,sampled.identity.startIdentity);assert.equal(sub[0].identity.pgid,sampled.identity.pgid);
  for(const rows of parsed){assert.equal(rows[0].stage,'start');assert.equal(rows.at(-1).stage,'final');for(const [i,e]of rows.entries()){assert.equal(e.seq,i);assert.equal(e.runId,runId);assert.equal(e.collectorErrors,0);}for(const v of Object.values(rows.at(-1).owners)){assert.equal(v.live,0);assert.equal(v.acquired,v.released);}assert.equal(rows.at(-1).owners.connection.acquired,1);assert.equal(rows.at(-1).owners.lower.acquired,1);}
  const exit={closed:true,identity:sampled.identity,atMs:Date.now(),code:0,signal:null};const after=rssState(readProcess(reader,child.pid),sampled.identity,exit);assert.equal(after.state,'EXITED_UNAVAILABLE');assert.equal(after.rssBytes,null);
  fs.writeFileSync(path.join(out,'native-identity-rss.json'),JSON.stringify({runId,pid:child.pid,stdout,stderr,sampled,binding,exit,after,streams:streams.map(s=>({...s,rawText:undefined}))},null,2));return {actualProcesses:2,streams:2,sequence:'each starts at zero, contiguous and final',ownerFinal:0,rssFinal:after.state};
 }finally{clearTimeout(limit);if(child.exitCode===null&&child.signalCode===null){child.kill('SIGTERM');await closed;}}
});
await test('L02','Collection integrity',()=>{const dir=path.join(out,'synthetic-collection');fs.mkdirSync(dir);const x=fixture(),s=x.streams[0],f=path.join(dir,s.source);fs.writeFileSync(f,s.rawText);const registry={};snapshotStreams(dir,registry);fs.writeFileSync(f,'');assert.throws(()=>snapshotStreams(dir,registry),/LOG_HISTORY_REWRITTEN/);fs.unlinkSync(f);assert.throws(()=>collectStreams(dir,registry),/LOG_STREAM_DELETED/);return 'actual source truncation and deletion rejected';});
const summary={status:results.every(x=>x.status==='PASS')?'PASS':'FAIL',passed:results.filter(x=>x.status==='PASS').length,failed:results.filter(x=>x.status==='FAIL').length,notRun:0,byType:Object.fromEntries([...new Set(results.map(x=>x.type))].map(t=>[t,{pass:results.filter(x=>x.type===t&&x.status==='PASS').length,fail:results.filter(x=>x.type===t&&x.status==='FAIL').length}])),results};fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));process.exitCode=summary.failed?1:0;
