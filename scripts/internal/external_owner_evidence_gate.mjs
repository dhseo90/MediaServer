// 파일 용도: 외부 소유자 검증의 원본 스트림을 보존하고 출처를 확인할 수 없으면 실패 처리한다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
export const ownerKinds=['env','session','value','connection','statement','blob','lower','digest','error'];
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const sameProcess=(a,b)=>!!a&&!!b&&a.pid===b.pid&&a.startIdentity===b.startIdentity&&a.executableHex===b.executableHex&&a.device===b.device&&a.inode===b.inode&&a.fileSize===b.fileSize&&a.mtimeSeconds===b.mtimeSeconds&&a.mtimeNanos===b.mtimeNanos;
export function bindExecutable(identity){
 if(!identity?.valid||!identity.executableHex||!/^(?:[0-9a-f]{2})+$/.test(identity.executableHex))throw Error('EXECUTABLE_UNKNOWN');
 const executable=Buffer.from(identity.executableHex,'hex').toString('utf8');if(!path.isAbsolute(executable))throw Error('EXECUTABLE_UNKNOWN');
 const a=fs.statSync(executable,{bigint:true});const fields={device:a.dev.toString(),inode:a.ino.toString(),fileSize:a.size.toString(),mtimeSeconds:(a.mtimeNs/1000000000n).toString(),mtimeNanos:(a.mtimeNs%1000000000n).toString()};
 if(!a.isFile()||Object.entries(fields).some(([k,v])=>identity[k]!==v))throw Error('EXECUTABLE_IDENTITY_MISMATCH');
 const sha256=digest(fs.readFileSync(executable)),b=fs.statSync(executable,{bigint:true});if(a.dev!==b.dev||a.ino!==b.ino||a.size!==b.size||a.mtimeNs!==b.mtimeNs)throw Error('EXECUTABLE_CHANGED_DURING_HASH');
 return {identity,executable,sha256};
}
export function readProcess(reader,pid){
 const p=spawnSync(reader,[String(pid)],{encoding:'utf8',timeout:2000});
 if(p.status!==0||p.error)return {state:'SAMPLE_FAILED',identity:{pid},rssBytes:null,atMs:Date.now(),readerError:p.error?.code??`Exit ${p.status}`};
 try{return JSON.parse(p.stdout);}catch{return {state:'SAMPLE_FAILED',identity:{pid},rssBytes:null,atMs:Date.now(),readerError:'PARSER_INTERNAL_ERROR'};}
}
export function rssState(raw,expected,exit){
 const common={raw,state:'UNKNOWN',pid:expected.pid,startIdentity:expected.startIdentity,atMs:raw.atMs,rssBytes:null};
 if(raw.state==='SAMPLED'){
  if(!sameProcess(raw.identity,expected))return {...common,state:'IDENTITY_MISMATCH'};
  return Number.isSafeInteger(raw.rssBytes)&&raw.rssBytes>0?{...common,state:'SAMPLED',rssBytes:raw.rssBytes}:common;
 }
 if(raw.state==='ABSENT'&&raw.identity?.pid===expected.pid&&exit?.closed===true&&sameProcess(exit.identity,expected)&&Number.isFinite(exit.atMs)&&raw.atMs>=exit.atMs)return {...common,state:'EXITED_UNAVAILABLE'};
 if(raw.state==='IDENTITY_MISMATCH')return {...common,state:'IDENTITY_MISMATCH'};
 if(raw.state==='SAMPLE_FAILED')return {...common,state:'SAMPLE_FAILED'};
 return common;
}
export function collectStreams(directory,registry){
 const streams=[];for(const name of fs.readdirSync(directory).sort()){
  const p=path.join(directory,name);if(!name.endsWith('.jsonl')||fs.lstatSync(p).isSymbolicLink()||!fs.statSync(p).isFile())throw Error('LOG_SOURCE_INVALID');
  const rawText=fs.readFileSync(p,'utf8');let executableBinding=null;let bindingError=null;
  try{executableBinding=bindExecutable(JSON.parse(rawText.split('\n')[0]).identity);}catch(e){bindingError=e.message;}
  streams.push({source:name,rawText,sha256:digest(rawText),executableBinding,bindingError});
 }
 const seen=Object.keys(registry).sort(),current=streams.map(x=>x.source).sort();if(seen.some(x=>!current.includes(x)))throw Error('LOG_STREAM_DELETED');
 for(const s of streams){const earlier=registry[s.source];if(earlier&&!s.rawText.startsWith(earlier.rawText))throw Error('LOG_HISTORY_REWRITTEN');}
 return streams;
}
export function snapshotStreams(directory,registry){
 for(const name of fs.readdirSync(directory)){
  if(!name.endsWith('.jsonl'))throw Error('LOG_SOURCE_INVALID');const p=path.join(directory,name);if(fs.lstatSync(p).isSymbolicLink())throw Error('LOG_SOURCE_INVALID');const rawText=fs.readFileSync(p,'utf8');
  if(registry[name]&&!rawText.startsWith(registry[name].rawText))throw Error('LOG_HISTORY_REWRITTEN');registry[name]={rawText};
 }
 for(const name of Object.keys(registry))if(!fs.existsSync(path.join(directory,name)))throw Error('LOG_STREAM_DELETED');
}
export function qualifyExternalEvidence(input){
 const failures=[],classified=[];const fail=(code,detail)=>failures.push({code,detail});
 if(!input?.collector?.initialized)fail('COLLECTOR_NOT_INITIALIZED');
 if(input?.collector?.errors?.length)fail('COLLECTOR_INTERNAL_ERROR',input.collector.errors);
 if(input?.collector?.closed!==true)fail('COLLECTION_INCOMPLETE');
 const product=input?.product;const validIdentity=i=>i?.valid===true&&Number.isSafeInteger(i.pid)&&i.pid>0&&/^macos:[1-9][0-9]*:[0-9]+$/.test(i.startIdentity??'')&&i.executableHex&&i.executableHex!=='UNKNOWN';
 if(!validIdentity(product))fail('PRODUCT_IDENTITY_INVALID');
 if(typeof input?.runId!=='string'||!/^[0-9a-f-]{36}$/.test(input.runId))fail('RUN_IDENTITY_INVALID');
 let count=0;const ids=new Set(),sources=new Set(),parsed=[];
 for(const s of input?.streams??[]){
  if(typeof s.rawText!=='string'||!s.rawText.endsWith('\n')){fail('LOG_PARTIAL_WRITE',s.source);continue;}
  if(sources.has(s.source)){fail('LOG_SOURCE_DUPLICATE',s.source);continue;}sources.add(s.source);
  if(digest(s.rawText)!==s.sha256){fail('LOG_SOURCE_HASH_MISMATCH',s.source);continue;}
  let rows;try{rows=s.rawText.trimEnd().split('\n').map(JSON.parse);}catch(e){fail('LOG_PARSER_INTERNAL_ERROR',s.source);continue;}
  count+=rows.length;const first=rows[0],identity=first?.identity;
  if(!validIdentity(identity)||!s.executableBinding||!sameProcess(s.executableBinding.identity,identity)||!/^[0-9a-f]{64}$/.test(s.executableBinding.sha256??'')){fail('UNKNOWN_ORIGIN',s.source);continue;}
  const streamId=first.streamId;if(!streamId||ids.has(streamId)||s.source!==streamId+'.jsonl'){fail('STREAM_IDENTITY_INVALID',s.source);continue;}ids.add(streamId);
  if(streamId!==`${first.runId}-${identity.pid}-${identity.startIdentity.split(':').slice(1).join('-')}`)fail('STREAM_PROCESS_MISMATCH',s.source);
  let prior=null;for(let i=0;i<rows.length;i++){
   const e=rows[i];if(e.seq!==i)fail('SEQUENCE_NOT_CONTIGUOUS',{source:s.source,index:i,observed:e.seq});
   if(e.pid!==identity.pid||!equal(e.identity,identity)||e.streamId!==streamId||e.runId!==first.runId)fail('STREAM_IDENTITY_CHANGED',s.source);
   if(!Number.isFinite(e.timestampMs)||(prior&&e.timestampMs<prior.timestampMs))fail('TIMESTAMP_INVALID',s.source);
   if(i===0?e.stage!=='start':e.stage==='start')fail('START_BOUNDARY_INVALID',s.source);
   if(e.stage==='final'&&i!==rows.length-1)fail('EVENT_AFTER_FINAL',s.source);
   if(e.collectorErrors!==0)fail('COLLECTOR_INTERNAL_ERROR',s.source);
   if(e.errors!==0||e.envOrderErrors!==0||e.sqlErrors!==0)fail('SDK_OWNER_ERROR',s.source);
   for(const k of ownerKinds){const v=e.owners?.[k],old=prior?.owners?.[k];if(!v||!['acquired','released','live','peak'].every(n=>Number.isSafeInteger(v[n])&&v[n]>=0)||v.live!==v.acquired-v.released||v.peak<v.live||old&&(v.acquired<old.acquired||v.released<old.released||v.peak<old.peak))fail('OWNER_COUNTER_INVALID',{source:s.source,owner:k});}
   prior=e;
  }
  const final=rows.at(-1);if(rows.length<2||final.stage!=='final')fail('FINAL_BOUNDARY_MISSING',s.source);
  for(const k of ownerKinds)if(final.owners?.[k]?.live!==0||final.owners?.[k]?.acquired!==final.owners?.[k]?.released)fail('OWNER_RETAINED',{source:s.source,owner:k});
  parsed.push({source:s.source,runId:first.runId,identity,sha256:s.sha256,first,final,events:rows.length,executable:s.executableBinding});
 }
 if(count!==input?.observedEventCount)fail('EVENT_COUNT_MISMATCH',{raw:count,observed:input?.observedEventCount});
 const owned=[];for(const s of parsed){
  if(s.runId===input.runId&&sameProcess(s.identity,product)&&s.executable.sha256===input.productSha256){s.classification='PRODUCT';owned.push(s);}
 }
 if(owned.length!==1)fail('PRODUCT_STREAM_MISSING_OR_AMBIGUOUS');
 let pending=parsed.filter(s=>!owned.includes(s)),progress=true;
 while(progress){progress=false;pending=pending.filter(s=>{
  const parent=owned.find(p=>s.identity.ppid===p.identity.pid&&s.identity.parentStartIdentity===p.identity.startIdentity&&s.identity.pgid===p.identity.pgid&&s.first.timestampMs>=p.first.timestampMs&&s.final.timestampMs<=p.final.timestampMs);
  if(s.runId===input.runId&&parent){s.classification='OWNED_CHILD';s.parentStream=parent.source;owned.push(s);progress=true;return false;}return true;
 });}
 for(const s of pending){
  const proof=(input.foreignProofs??[]).find(p=>p.runId===s.runId&&s.runId!==input.runId&&sameProcess(p.identity,s.identity)&&p.sourceSha256===s.sha256&&p.executableSha256===s.executable.sha256&&p.spawnObserved===true&&p.closed===true&&p.exitCode===0&&p.parentPid!==product?.pid&&s.identity.pgid!==product?.pgid&&p.startedAt<=s.first.timestampMs&&p.closedAt>=s.final.timestampMs);
  if(proof)s.classification='PROVEN_FOREIGN';else{s.classification='UNKNOWN_ORIGIN';fail('UNKNOWN_ORIGIN',s.source);}
 }
 classified.push(...parsed);
 for(const s of owned)if(s.first.timestampMs<input.startedAt||s.final.timestampMs>input.exit?.atMs)fail('RUN_TIME_BOUNDARY_INVALID',s.source);
 const main=owned.find(s=>s.classification==='PRODUCT');if(main){
  for(const k of ['env','session','value','connection','statement','lower','digest'])if(!(main.final.owners?.[k]?.acquired>0))fail('REQUIRED_OWNER_NOT_OBSERVED',k);
  if(!(main.final.owners?.session?.acquired>=2&&main.final.runs>=5))fail('INFERENCE_CONTRACT_NOT_MET');
 }
 if(input.exit?.closed!==true||!sameProcess(input.exit?.identity,product))fail('EXIT_IDENTITY_UNCONFIRMED');
 if(input.exit?.code!==0||input.exit?.signal!==null)fail('PRODUCT_EXIT_FAILED');
 if(input.cleanup?.pass!==true)fail('CLEANUP_INCOMPLETE');
 if(input.functionalPass!==true)fail('FUNCTIONAL_CONTRACT_NOT_MET');
 if(input.followingGatesReached!==true||input.resourcePass!==true||input.diagnosticsPass!==true)fail('FOLLOWING_GATES_NOT_PASSED');
 const samples=input.samples??[];let sampled=0;for(const s of samples){
  if(s.pid!==product?.pid||s.startIdentity!==product?.startIdentity)fail('RSS_IDENTITY_MISMATCH');
  if(s.state==='SAMPLED'){if(!sameProcess(s.raw?.identity,product)||!(Number.isSafeInteger(s.rssBytes)&&s.rssBytes>0)||s.raw?.rssBytes!==s.rssBytes||s.atMs>input.exit?.atMs)fail('RSS_SAMPLE_INVALID');else sampled++;}
  else if(s.state==='EXITED_UNAVAILABLE'){
   if(s.rssBytes!==null||s.raw?.state!=='ABSENT'||s.raw?.identity?.pid!==product?.pid||input.exit?.closed!==true||!sameProcess(input.exit?.identity,product)||!(s.atMs>=input.exit.atMs))fail('RSS_EXIT_UNCONFIRMED');
  }else fail('RSS_STATE_UNRESOLVED',s.state);
 }
 if(!sampled)fail('RSS_NO_VALID_SAMPLE');if(samples.at(-1)?.state!=='EXITED_UNAVAILABLE')fail('RSS_FINALIZATION_UNCONFIRMED');
 return {pass:failures.length===0,failures,rawEventCount:count,classifiedEventCount:classified.reduce((n,s)=>n+s.events,0),unknownEventCount:classified.filter(s=>s.classification==='UNKNOWN_ORIGIN').reduce((n,s)=>n+s.events,0),excludedForeignEventCount:classified.filter(s=>s.classification==='PROVEN_FOREIGN').reduce((n,s)=>n+s.events,0),streams:classified,productFinal:main?.final,rss:{validSamples:sampled,peakObserved:Math.max(0,...samples.filter(x=>x.state==='SAMPLED').map(x=>x.rssBytes)),lastSample:samples.filter(x=>x.state==='SAMPLED').at(-1)??null,finalization:samples.at(-1)??null}};
}
