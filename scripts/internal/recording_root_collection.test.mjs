// 파일 용도: STATE45 Root 수집 전이·오류·자원 반환의 회귀를 제품 실행 없이 검증한다.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import {spawn,spawnSync} from 'node:child_process';import {once} from 'node:events';
import {MixedALoad} from './v450_recording_a_load.mjs';
import {createRecordingStatusCapture} from './recording_current_app_helpers.mjs';
import {measureCurrentRootStable,measureCurrentRoot,freezeCurrentWorkspace,measureCurrentWorkspace,createWorkspaceFailureCapture} from './recording_current_observer.mjs';
const fixtures=[];function fixture(){const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'media-server-root-closeout-')));fs.chmodSync(root,0o700);fs.mkdirSync(path.join(root,'recordings'));fixtures.push(root);return root;}
function write(root,name,data=17){const f=path.join(root,name);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,typeof data==='number'?Buffer.alloc(data):data,{mode:0o600});return f;}
const opts=()=>({asyncRetry:true,purpose:'sample',lastCompleteSample:203,deadlineAt:performance.now()+15000});
const scan=(root,options={})=>measureCurrentRootStable(root,{...opts(),...options});
const statProxy=(s,values)=>new Proxy(s,{get:(t,k)=>k in values?values[k]:Reflect.get(t,k,t)});
const sum=root=>{const s=fs.lstatSync(root);return s.isDirectory()?fs.readdirSync(root).reduce((n,k)=>n+sum(path.join(root,k)),0):s.size;};
const deferred=fn=>new Promise((resolve,reject)=>setImmediate(()=>{try{fn();resolve();}catch(e){reject(e);}}));
const matchFailure=e=>{assert(e.rootCollection);assert.equal(e.rootCollection.complete,false);assert.equal(e.rootCollection.partialDiscarded,true);assert.equal(e.rootCollection.lastCompleteSample,203);assert(e.rootCollection.failedAt>=e.rootCollection.startedAt);return true;};

test('C01 publication completion runs between full scans without sleep or larger retry budget',async()=>{
 const root=fixture(),final=write(root,'recordings/valid.mp4'),partial=final+'.partial.12345678-1234-1234-1234-123456789abc';fs.linkSync(final,partial);
 let turn=false;const completed=deferred(()=>{fs.unlinkSync(partial);turn=true;});const value=await scan(root);await completed;
 assert(turn);assert(value.transientTreeRetries>=1&&value.transientTreeRetries<=31);assert.equal(value.totalBytes,17);assert.equal(value.totalBytes,sum(root));
});
for(const mode of ['rename','unlink','nlink-zero','stage-subdirectory'])test('C02 full rescan after actual '+mode,async()=>{
 const root=fixture();write(root,'unchanged',31);const rel=mode==='stage-subdirectory'?'recordings/.recording-generation-prepare-'+ 'a'.repeat(32)+'/snapshot-3.jsonl':'recordings/old.mp4';const target=write(root,rel,19);let done=false,held=null;
 const value=await scan(root,{lstat:file=>{if(file===(mode==='stage-subdirectory'?path.dirname(target):target)&&!done){done=true;
   if(mode==='rename'){fs.renameSync(target,path.join(root,'recordings/new.mp4'));}
   else if(mode==='nlink-zero'){held=fs.openSync(target,'r');fs.unlinkSync(target);return fs.fstatSync(held);}
   else if(mode==='stage-subdirectory'){const s=fs.lstatSync(file);fs.unlinkSync(target);fs.rmdirSync(file);return s;}
   else fs.unlinkSync(target);
  }return fs.lstatSync(file);}});
 if(held!==null)fs.closeSync(held);assert(done);assert(value.transientTreeRetries>0);assert.equal(value.totalBytes,sum(root));assert.equal(value.totalBytes,mode==='rename'?50:31);
});
test('C03 Generation stage link/fsync/unlink and old snapshot removal',async()=>{
 const root=fixture(),stage='recordings/.recording-generation-prepare-'+ 'a'.repeat(32),staged=write(root,stage+'/snapshot-3.jsonl',29),final=path.join(root,'recordings/snapshot-3.jsonl');fs.linkSync(staged,final);
 const receipt=write(root,'recordings/.recording-generation-transaction.json',7),old=write(root,'recordings/snapshot-2.jsonl',13);
 const done=deferred(()=>{fs.unlinkSync(staged);fs.rmdirSync(path.dirname(staged));fs.unlinkSync(receipt);fs.unlinkSync(old);});const value=await scan(root);await done;
 assert(value.transientTreeRetries>0);assert.equal(value.totalBytes,29);assert.equal(value.totalBytes,sum(root));
});
test('C04 Review content/inode-bound publication and SQLite narrow journal exception',async()=>{
 const root=fixture(),data=Buffer.from('MSVAR03\nverified fixture bytes'),pending=write(root,'recordings/va-reviews/.pending-review-v1',data),final=path.join(path.dirname(pending),'vr-'+crypto.createHash('sha256').update(data).digest('hex')+'.review');fs.linkSync(pending,final);
 const done=deferred(()=>fs.unlinkSync(pending));const value=await scan(root);await done;assert.equal(value.totalBytes,data.length);
 const journal=write(root,'recordings/recording-generation-catalog.sqlite3-journal',9);let removed=false;
 const next=await scan(root,{lstat:p=>{if(p===journal&&!removed){removed=true;fs.unlinkSync(journal);}return fs.lstatSync(p);}});assert.equal(next.transientJournalMisses,1);assert.equal(next.totalBytes,data.length);
});
test('C05 independent OS process completes overlapping publications; exact stable oracle',async()=>{
 const root=fixture();for(let i=0;i<600;i++)write(root,'0-stable/file-'+i,23);
 const final=write(root,'recordings/video.mp4',37),partial=final+'.partial.12345678-1234-1234-1234-123456789abc';fs.linkSync(final,partial);
 const pending=write(root,'recordings/va-reviews/.pending-review-v1','MSVAR03\ncontent'),review=path.join(path.dirname(pending),'vr-'+crypto.createHash('sha256').update(fs.readFileSync(pending)).digest('hex')+'.review');fs.linkSync(pending,review);
 const code=`const fs=require('fs');process.send('ready');process.on('message',()=>{for(const p of process.argv.slice(1))fs.unlinkSync(p);process.send('done');process.disconnect();});`;
 const child=spawn(process.execPath,['-e',code,partial,pending],{stdio:['ignore','pipe','pipe','ipc']});const close=once(child,'close');const guard=setTimeout(()=>child.kill('SIGTERM'),5000);await once(child,'message');let sent=false;
 const value=await scan(root,{lstat:p=>{const st=fs.lstatSync(p);if((p===final||p===pending)&&!sent){sent=true;child.send('go');}return st;}});const [exit,signal]=await close;clearTimeout(guard);
 assert(sent);assert.equal(exit,0);assert.equal(signal,null);assert.equal(value.totalBytes,sum(root));assert.equal(value.totalBytes,600*23+37+15);assert(value.transientTreeRetries>=1);
});
for(const mode of ['missing','publication'])test('C06 persistent '+mode+' fails in original exact retry allowance',async()=>{
 const root=fixture(),final=write(root,'recordings/persist.mp4',19);write(root,'0-partial-sum',111);
 if(mode==='publication')fs.linkSync(final,final+'.partial.12345678-1234-1234-1234-123456789abc');let reads=0;
 await assert.rejects(scan(root,{lstat:p=>{if(mode==='missing'&&p===final){reads++;throw Object.assign(Error('private path omitted'),{code:'ENOENT',errno:-2,syscall:'lstat',path:p});}return fs.lstatSync(p);}}),e=>{
  matchFailure(e);assert.match(e.message,/retry-exhausted/);assert.equal(e.rootCollection.attempt,mode==='missing'?3:32);assert.equal(e.rootCollection.last.code,mode==='missing'?'ENOENT':'EAGAIN');assert(!('totalBytes' in e));return true;
 });if(mode==='missing')assert.equal(reads,3);
});
for(const code of ['EACCES','EPERM','EIO'])test('C07 '+code+' is not retried and preserves original OS fields',async()=>{
 const root=fixture(),f=write(root,'recordings/file',11);let n=0;
 await assert.rejects(scan(root,{lstat:p=>{if(p===f){n++;throw Object.assign(Error('private original'),{code,errno:-5,syscall:'lstat',path:p});}return fs.lstatSync(p);}}),e=>{matchFailure(e);assert.equal(e.code,code);assert.equal(e.rootCollection.last.syscall,'lstat');assert.equal(e.rootCollection.last.relativePath,'recordings/file');assert.equal(e.rootCollection.attempt,1);return true;});assert.equal(n,1);
});
test('C08 actual OS permission denial is retained',async()=>{const root=fixture(),dir=path.join(root,'denied');fs.mkdirSync(dir);write(root,'denied/file',10);fs.chmodSync(dir,0);try{await assert.rejects(scan(root),e=>e.code==='EACCES'&&e.rootCollection.last.syscall==='scandir');}finally{fs.chmodSync(dir,0o700);}});
for(const mode of ['symlink','hardlink','inode-replace','root-replace'])test('C09 unsafe '+mode+' rejected',async()=>{
 const root=fixture(),file=write(root,'recordings/a.mp4',17);let replaced=false;const options={};
 if(mode==='symlink')fs.symlinkSync('/private/tmp',path.join(root,'escape'));
 if(mode==='hardlink')fs.linkSync(file,path.join(root,'other-link'));
 if(mode==='inode-replace'){const partial=file+'.partial.12345678-1234-1234-1234-123456789abc';fs.linkSync(file,partial);let n=0;options.lstat=p=>{if(p===file&&++n===2){fs.unlinkSync(file);write(root,'recordings/a.mp4',19);}return fs.lstatSync(p);};}
 if(mode==='root-replace'){options.lstat=p=>{if(p===root&&!replaced){replaced=true;const old=root+'-old';fs.renameSync(root,old);fixtures.push(old);fs.mkdirSync(root,{mode:0o700});write(root,'new',7);}return fs.lstatSync(p);};}
 await assert.rejects(scan(root,options),e=>{matchFailure(e);assert.match(e.message,/unsafe|replaced|root-changed/);return true;});
});
for(const mode of ['missing','replaced','changed'])test('C10 fixed input '+mode+' rejected, never rebased',async()=>{
 const root=fixture();for(const name of ['input/retention-9101.mp4','input/retention-9201.mp4','normalize','process-metrics','catalog-instrumented.cpp'])write(root,name,5);
 const frozen=freezeCurrentWorkspace(root),f=path.join(root,'normalize');if(mode==='changed')fs.appendFileSync(f,'x');else{fs.renameSync(f,f+'.old');if(mode==='replaced')write(root,'normalize',5);}
 await assert.rejects(measureCurrentWorkspace(root,frozen,null,opts()),e=>matchFailure(e));
});
for(const mode of ['cancel','deadline','after-scan'])test('C11 '+mode+' aborts without sleeping or successful partial result',async()=>{
 const root=fixture();write(root,'data',13);let stop=false;
 const options=mode==='cancel'?{cancelled:()=>true}:mode==='deadline'?{deadlineAt:performance.now()-1}:{cancelled:()=>stop,lstat:p=>{const s=fs.lstatSync(p);stop=true;return s;}};
 await assert.rejects(scan(root,options),e=>{matchFailure(e);assert.match(e.message,/cancelled|deadline/);return true;});
});
test('C12 size/entry upper bounds remain failures',async()=>{const root=fixture(),f=write(root,'data',13);await assert.rejects(scan(root,{lstat:p=>p===f?statProxy(fs.lstatSync(p),{size:Number.MAX_SAFE_INTEGER+1}):fs.lstatSync(p)}),/root-size-bound/);
 // Exact entry boundary is injected by enumeration, no 100001-file fixture or altered production cap. — 파일 열거 결과로 경계를 주입하며 실제 파일 100001개 생성이나 제품 상한 변경은 하지 않는다.
 const original=fs.readdirSync;try{fs.readdirSync=(p,...args)=>p===root?Array(100001).fill('data'):original(p,...args);await assert.rejects(scan(root),/root-entry-bound/);}finally{fs.readdirSync=original;}
});
test('C13 first error immutable, redacted public summary, fixed-size slot and write failure separate',async()=>{
 const root=fixture(),f=write(root,'recordings/private-name',19),artifacts=path.join(root,'artifacts');fs.mkdirSync(artifacts);const sink=createWorkspaceFailureCapture(artifacts);let error;
 try{await scan(root,{lstat:p=>{if(p===f)throw Object.assign(Error('secret'),{code:'ENOENT',errno:-2,syscall:'lstat',path:p});return fs.lstatSync(p);}});}catch(e){error=e;sink.capture(e,{kind:'budget'});}
 sink.capture(Error('cleanup-failure'));const publicText=JSON.stringify(sink.summary());assert(!publicText.includes('private-name'));assert(!publicText.includes('relativePath'));sink.close();
 const slot=path.join(artifacts,'workspace-first-failure.json'),saved=JSON.parse(fs.readFileSync(slot));assert.equal(fs.statSync(slot).size,32768);assert.equal(saved.rootCollection.first.relativePath,'recordings/private-name');assert.equal(saved.primary,error.message);
 for(const mode of ['short','full','io']){const dir=path.join(root,mode);fs.mkdirSync(dir);let writes=0;const broken=createWorkspaceFailureCapture(dir,{write:(...a)=>{if(++writes===1)return fs.writeSync(...a);if(mode==='short')return 1;throw Object.assign(Error(mode),{code:'EIO'});}});const original=Error('original-collection');if(mode==='full')original.rootCollection={unbounded:'x'.repeat(32768)};broken.capture(original);assert.equal(broken.summary().primary,'original-collection');assert(broken.summary().collectionError);assert.throws(()=>broken.close());}
});
for(const purpose of ['sample','budget','status'])test('C14 actual storageNow '+purpose+' -> first slot -> official supervisor Receipt, no product',async()=>{
 const root=fixture(),artifacts=path.join(root,'artifacts');fs.mkdirSync(artifacts);write(root,'normalize',17);
 const source=fs.readFileSync(new URL('./v450_recording_a_mixed.mjs',import.meta.url),'utf8'),body=source.slice(source.indexOf('function storageNow('),source.indexOf('\n\nlet cancelled'));
 const module=new URL('./recording_current_observer.mjs',import.meta.url).href;
 const script=`import fs from 'node:fs';import path from 'node:path';import {measureCurrentWorkspace,measureCurrentRootStable,rootCollectionEntry,createWorkspaceFailureCapture,admitWorkspaceSnapshot} from ${JSON.stringify(module)};
 const root=process.argv[1],artifacts={allowedRoot:root},samples=[],workspace=null,cancelled=false,observationStart=null,deadline=performance.now()+15000,workspaceFailure=createWorkspaceFailureCapture(path.join(root,'artifacts'));function size(){throw Object.assign(Error('original parent IO'),{code:'EIO',errno:-5,syscall:'lstat',path:path.join(root,'normalize')});}
 ${body}
 try{await storageNow(null,{asyncRetry:true,purpose:${JSON.stringify(purpose)}});}catch(e){workspaceFailure.capture(Error('cleanup-error'));console.log(JSON.stringify({workspaceFailure:workspaceFailure.summary(),samples:samples.length,exit:1}));process.exitCode=1;}workspaceFailure.close();`;
 const child=spawnSync(process.execPath,['--input-type=module','-e',script,root],{encoding:'utf8',timeout:5000,maxBuffer:32768});assert.equal(child.status,1);assert.equal(child.signal,null);const output=JSON.parse(child.stdout);assert.equal(output.samples,0);assert.equal(output.workspaceFailure.rootCollection.scope,'Parent');
 const supervisor=new URL('./run_v450_recording_a_mixed.py',import.meta.url).pathname;
 const py=`import importlib.util,json,pathlib,sys\ns=importlib.util.spec_from_file_location('official',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)\nr=m.collect_workspace_failure(pathlib.Path(sys.argv[2]));m.save_final_record(pathlib.Path(sys.argv[2])/'final.json',dict(exit=1,workspaceFailure=r));print(json.dumps(r))`;
 const receipt=spawnSync('/opt/homebrew/opt/python@3.14/bin/python3.14',['-B','-c',py,supervisor,root],{encoding:'utf8',timeout:5000,maxBuffer:32768});assert.equal(receipt.status,0,receipt.stderr);const final=JSON.parse(receipt.stdout);assert.equal(final.rootCollection.first.code,'EIO');assert.equal(final.rootCollection.purpose,purpose);assert.equal(final.primary,'root-collection-EIO');assert(!receipt.stdout.includes('relativePath'));assert.equal(JSON.parse(fs.readFileSync(path.join(root,'final.json'))).exit,1);
});
test('C15 asynchronous status evidence waits for admission; failure does not write',async()=>{
 const root=fixture();let writes=0,admitted=0;const capture=createRecordingStatusCapture(root,{admit:async()=>{await deferred(()=>{});admitted++;},write:()=>{assert(admitted>writes);writes++;}});
 const result=await capture.inspectAsync({status:200,bytes:Buffer.from('{"channels":[]}')});assert.equal(result.summary.passed,false);assert.equal(writes,2);
 const denied=createRecordingStatusCapture(root,{admit:async()=>{throw Object.assign(Error('blocked'),{code:'EIO'});},write:()=>assert.fail('denied write')});
 await denied.inspectAsync({status:200,bytes:Buffer.from('{}')});assert.equal(denied.failure().collectionErrors.length,2);
});
test('C16 A request is never dispatched before failed asynchronous budget',async()=>{
 let sent=0;const instance={budget:async()=>{await deferred(()=>{});throw Error('root-collection-EIO');},request:async()=>{sent++;}};
 await assert.rejects(MixedALoad.prototype.req.call(instance,{},'/owned'),/root-collection-EIO/);assert.equal(sent,0);
});
test('C17 official failure slot truncation/invalid schema cannot become success',()=>{
 const root=fixture(),dir=path.join(root,'artifacts');fs.mkdirSync(dir);const file=path.join(dir,'workspace-first-failure.json');fs.writeFileSync(file,'{}');
 const supervisor=new URL('./run_v450_recording_a_mixed.py',import.meta.url).pathname;
 const py=`import importlib.util,json,sys,pathlib\ns=importlib.util.spec_from_file_location('official',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(json.dumps(m.collect_workspace_failure(pathlib.Path(sys.argv[2]))))`;
 for(const content of ['{}',' '.repeat(32768),JSON.stringify({schema:'wrong',status:'reserved'}).padEnd(32768)]){fs.writeFileSync(file,content);const r=spawnSync('/opt/homebrew/opt/python@3.14/bin/python3.14',['-B','-c',py,supervisor,root],{encoding:'utf8',timeout:5000});assert.equal(r.status,0);assert.equal(JSON.parse(r.stdout).status,'collection-evidence-failed');}
});
test.after(()=>{for(const root of fixtures.reverse())if(fs.existsSync(root))fs.rmSync(root,{recursive:true});assert(fixtures.every(r=>!fs.existsSync(r)));});
