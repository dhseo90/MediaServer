// 파일 용도: AFD01 고정 원장·전이·Workspace 동등성의 제품 없는 집중 검증.
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {ANONYMOUS_FORENSIC as limits,validateAnonymousDetail,encodeAnonymousRecord,decodeAnonymousRecord,anonymousTransitions,AnonymousForensicWriter} from './recording_anonymous_forensic.mjs';
import {admitWorkspaceSnapshot,freezeCurrentWorkspace,measureCurrentWorkspace,createWorkspaceFailureCapture} from './recording_current_observer.mjs';
import {collectProcess} from './recording_foundation_observer.mjs';
let passed=0;const check=(name,fn)=>{fn();++passed;console.log('[pass] AFD01 '+name);};
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'media-server-anonymous-forensic-test-')));
const row=(fd=8,ino='99',logical=8192,allocated=4096)=>[fd,'16777232',ino,'1794110000',123456,logical,allocated,32768,0,1002];
const sample=(files=[row()])=>{const map=new Map();for(const r of files){const k=r[1]+':'+r[2],p=map.get(k)||[0,0];map.set(k,[Math.max(p[0],r[5]),Math.max(p[1],r[6])]);}
return {pid:123,startIdentity:'macos:1794110000:123456',valid:true,error:null,sampledAt:1003,anonymousFileBytes:[...map.values()].reduce((s,r)=>s+r[0],0),anonymousAllocatedBytes:[...map.values()].reduce((s,r)=>s+r[1],0),anonymousFiles:map.size,anonymousDetail:{schema:1,complete:true,saturated:false,files},fdObservation:{scope:'complete-round-sequential-v1',complete:true,startIdentity:'macos:1794110000:123456',startedAt:1000,completedAt:1003,roundStartedAt:1001,roundCompletedAt:1002,rounds:1,capacityRetries:0,closedRetries:0,detailCalls:files.length,failures:[]}};};
const reject=(name,mutate)=>check(name,()=>{const m=sample();mutate(m);assert.throws(()=>validateAnonymousDetail(m),/anonymous-forensic-/);});
try{
 check('single inode exact binary roundtrip',()=>{const m=sample(),d=decodeAnonymousRecord(encodeAnonymousRecord(m,1));assert.deepEqual(d.files,m.anonymousDetail.files);assert.equal(d.logical,m.anonymousFileBytes);assert.equal(d.allocated,m.anonymousAllocatedBytes);});
 check('duplicate descriptors retain rows, aggregate once',()=>{const m=sample([row(),row(9,'99',16384,8192)]);assert.equal(validateAnonymousDetail(m).length,2);assert.equal(m.anonymousFileBytes,16384);});
 check('12+ simultaneous files',()=>assert.equal(validateAnonymousDetail(sample(Array.from({length:13},(_,i)=>row(i+3,String(i+1))))).length,13));
 check('maximum uint64 identities preserved',()=>{const r=row();r[1]='18446744073709551615';r[2]='18446744073709551614';assert.equal(decodeAnonymousRecord(encodeAnonymousRecord(sample([r]),1)).files[0][1],r[1]);});
 const transitions=(a,b)=>anonymousTransitions(decodeAnonymousRecord(encodeAnonymousRecord(a,1)),decodeAnonymousRecord(encodeAnonymousRecord(b,2)));
 check('FD reuse is disappearance plus new inode',()=>{const t=transitions(sample(),sample([row(8,'100')]));assert.equal(t.newlyObserved.length,1);assert.equal(t.disappeared.length,1);});
 check('birth change separates same dev/inode reuse',()=>{const r=row();r[3]='1794110001';const t=transitions(sample(),sample([r]));assert.equal(t.newlyObserved.length,1);assert.equal(t.disappeared.length,1);});
 check('growth and release distinguished',()=>{const t=transitions(sample(),sample([row(8,'99',16384,8192)]));assert.equal(t.changed[0].allocatedDelta,4096);assert.equal(transitions(sample(),sample([])).disappeared.length,1);});
 check('reappearance after absence is newly observed',()=>assert.equal(transitions(sample([]),sample()).newlyObserved.length,1));
 check('process identity replacement rejected',()=>{const b=decodeAnonymousRecord(encodeAnonymousRecord(sample(),2));b.startIdentity='macos:2:1';assert.throws(()=>anonymousTransitions(decodeAnonymousRecord(encodeAnonymousRecord(sample(),1)),b),/process-changed/);});
 reject('missing detail',m=>delete m.anonymousDetail);
 reject('incomplete FD round',m=>m.fdObservation.complete=false);
 reject('detail incomplete',m=>m.anonymousDetail.complete=false);
 reject('saturated detail',m=>m.anonymousDetail.saturated=true);
 reject('33 rows rejected',m=>m.anonymousDetail.files=Array.from({length:33},(_,i)=>row(i,String(i))));
 reject('aggregate discrepancy',m=>m.anonymousAllocatedBytes++);
 reject('duplicate descriptor rejected',m=>m.anonymousDetail.files.push(row()));
 reject('named vnode rejected',m=>m.anonymousDetail.files[0][8]=1);
 reject('nonregular vnode rejected',m=>m.anonymousDetail.files[0][7]=4096);
 reject('unsigned overflow rejected',m=>m.anonymousDetail.files[0][2]='18446744073709551616');
 reject('detail outside completed round',m=>m.anonymousDetail.files[0][9]=1004);
 reject('inode replaced within same round',m=>{const r=row(9);r[3]='1794110001';m.anonymousDetail.files.push(r);});
 check('truncated or modified record rejected',()=>{const b=encodeAnonymousRecord(sample(),1);assert.throws(()=>decodeAnonymousRecord(b.subarray(0,-1)),/truncated/);b[161]^=1;assert.throws(()=>decodeAnonymousRecord(b),/record-hash/);});
 check('fixed size, bounded slots, exact reread',()=>{const p=path.join(root,'full.bin'),w=new AnonymousForensicWriter(p);for(let i=1;i<=576;i++)w.append(sample(),i);const r=w.close();assert.equal(r.records,576);assert.equal(fs.statSync(p).size,limits.bytes);const all=fs.readFileSync(p);for(let i=0;i<576;i++)assert.equal(decodeAnonymousRecord(all.subarray(4096+i*2208,4096+(i+1)*2208)).index,i+1);});
 check('sample saturation recorded as failure',()=>{const p=path.join(root,'saturated.bin'),w=new AnonymousForensicWriter(p);w.count=576;assert.throws(()=>w.append(sample(),577),/sample-cap/);assert.throws(()=>w.close(),/recording-failed/);assert.equal(fs.statSync(p).size,limits.bytes);});
 check('sequence/PID mismatch is sticky failure',()=>{const w=new AnonymousForensicWriter(path.join(root,'identity.bin'));w.append(sample(),1);const m=sample();m.pid++;assert.throws(()=>w.append(m,2),/process-changed/);assert.throws(()=>w.close(),/recording-failed/);});
 check('short write cannot become complete',()=>{const w=new AnonymousForensicWriter(path.join(root,'short.bin')),write=fs.writeSync;fs.writeSync=()=>0;try{assert.throws(()=>w.append(sample(),1),/short-write/);}finally{fs.writeSync=write;}assert.throws(()=>w.close(),/recording-failed/);});
 check('Workspace original aggregate exact with/without diagnostic',()=>{const m=sample(),plain={...m};delete plain.anonymousDetail;const input={storage:{totalBytes:100000,copyBytes:0},baseline:{fixedBytes:10,capBytes:448*1024*1024},expectedPid:123,expectedStart:m.startIdentity};assert.deepEqual(admitWorkspaceSnapshot({...input,metrics:m}),admitWorkspaceSnapshot({...input,metrics:plain}));});
 check('status-write failure preserves bounded per-inode evidence',()=>{const d=path.join(root,'capture');fs.mkdirSync(d,{mode:0o700});const m=sample(Array.from({length:32},(_,i)=>row(i+3,String(i+1)))),capture=createWorkspaceFailureCapture(d);assert.throws(()=>admitWorkspaceSnapshot({storage:{totalBytes:448*1024*1024,copyBytes:0},baseline:{fixedBytes:0,capBytes:448*1024*1024},metrics:m,expectedPid:123,expectedStart:m.startIdentity,context:{kind:'status-write-admission',sampleIndex:1}},capture),/workspace-variable-cap/);capture.close();const result=JSON.parse(fs.readFileSync(path.join(d,'workspace-first-failure.json')));assert.equal(result.decision.context.metrics.anonymousDetail.files.length,32);assert.equal(fs.statSync(path.join(d,'workspace-first-failure.json')).size,32768);});
 const helper=path.join(root,'collector-mock');
 const writeHelper=m=>{fs.writeFileSync(helper,'#!/bin/sh\n[ "$2" = --anonymous-detail ] || exit 2\ncat <<\'JSON\'\n'+JSON.stringify(m)+'\nJSON\n',{mode:0o700});};
 writeHelper(sample());assert.deepEqual((await collectProcess(helper,123,{anonymousDetail:true})).anonymousDetail,sample().anonymousDetail);++passed;console.log('[pass] AFD01 direct consumer forwards opt-in and complete result');
 const missing=sample();delete missing.anonymousDetail;writeHelper(missing);await assert.rejects(collectProcess(helper,123,{anonymousDetail:true}),/collector-unavailable/);++passed;console.log('[pass] AFD01 direct consumer missing detail rejects');
 check('trace is variable, not frozen fixed exclusion',()=>{const d=path.join(root,'workspace');fs.mkdirSync(d,{mode:0o700});fs.mkdirSync(path.join(d,'input'));for(const n of ['retention-9101.mp4','retention-9201.mp4'])fs.writeFileSync(path.join(d,'input',n),'x');for(const n of ['normalize','process-metrics','catalog-instrumented.cpp'])fs.writeFileSync(path.join(d,n),'x');const before=freezeCurrentWorkspace(d);const w=new AnonymousForensicWriter(path.join(d,'anonymous-fd-observations.bin'));w.append(sample(),1);w.close();const after=freezeCurrentWorkspace(d);assert.equal(after.fixedBytes,before.fixedBytes);assert.equal(measureCurrentWorkspace(d,after).variableBytes,limits.bytes);});
 console.log(JSON.stringify({passed,failed:0,productSpawns:0,bytes:limits.bytes}));
}finally{fs.rmSync(root,{recursive:true});assert.equal(fs.existsSync(root),false);console.log('[cleanup] forensic fixture absent');}
