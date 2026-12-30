// 파일 용도: 브라우저·제품 기동 없이 응답 수명, 채널 라우팅과 실제 증거 판독기 경계를 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {registeredResponseAudit,observeErrorResponseConsumption} from '../../scripts/internal/v390_ui_native_adapter.mjs';

function observe(status=200,type='application/json',body=async()=>Buffer.from('{}'),method='GET'){
  const audit=registeredResponseAudit(['passwordHash']);
  const request={},row={method,status};
  audit.observe(request,{headers:()=>({'content-type':type}),body},row);
  return {audit,row,end:(state='finished')=>audit.terminal(request,state)};
}

test('필수 본문은 요청 종료 뒤 한 번 판독하고 거부 응답도 동일하게 검사한다',async()=>{
  for(const status of [200,400,401,403,500]){
    let reads=0;
    const {audit,row,end}=observe(status,'application/problem+json; charset=utf-8',async()=>{
      reads++;return Buffer.from('{"error":"absent"}');
    });
    assert.equal(reads,0);
    assert(!audit.ready());
    assert.throws(()=>audit.verify());
    await Promise.all([end(),end()]);
    assert.equal(reads,1);
    assert(audit.ready());
    audit.verify();
    assert.equal(row.state,'inspected');
    audit.close();
    audit.verify();
    for(const body of ['', '{"nested":{"passwordHash":"x"}}','invalid',Buffer.from([255]),null]){
      const bad=observe(status,'application/json',async()=>Buffer.from(body));
      await bad.end();
      assert.throws(()=>bad.audit.verify());
    }
  }
});

test('전송 실패, 미완료, 페이지 종료와 지연 판독을 구분한다',async()=>{
  const cancelled=observe(403);
  await cancelled.end('failed');
  assert.equal(cancelled.row.state,'cancelled');
  assert.throws(()=>cancelled.audit.verify());
  const waiting=observe();
  waiting.audit.close();
  assert.equal(waiting.row.terminal,'page-closed');
  assert.throws(()=>waiting.audit.verify());
  let release;
  const pending=observe(401,'application/json',()=>new Promise(resolve=>{release=resolve;}));
  const reading=pending.end();
  assert.equal(pending.row.state,'reading');
  assert(!pending.audit.ready());
  pending.audit.close();
  release(Buffer.from('{}'));
  await reading;
  assert.equal(pending.row.state,'unavailable');
  assert.throws(()=>pending.audit.verify());
  const unknown=observe(403,'text/plain');
  await unknown.end();
  assert.throws(()=>unknown.audit.verify());
});

test('본문 없는 상태, 리디렉션과 스트리밍의 본문을 대기하지 않는다',async()=>{
  for(const [status,method,state] of [[200,'HEAD','bodyless'],[204,'GET','bodyless'],[304,'GET','bodyless'],
    [302,'GET','redirect'],[307,'GET','redirect'],[200,'GET','stream']]){
    let reads=0;
    const o=observe(status,state==='stream'?'text/event-stream':'application/json',()=>{reads++;},method);
    assert(o.audit.ready());
    if(state!=='stream')await o.end();
    assert.equal(reads,0);
    assert.equal(o.row.state,state);
    o.audit.verify();
    o.audit.close();
  }
});

test('같은 출처 오류 응답의 복사본만 소비하고 실제 fetch 반환값을 유지한다',async()=>{
  const origin='https://example.invalid';
  for(const [url,status,expected] of [[origin,401,1],[origin,403,1],[origin,200,0],['https://other.invalid',401,0]]){
    let copies=0,requests=0;
    const res={status,url,headers:{get:()=> 'application/json'},clone:()=>({arrayBuffer:async()=>{copies++;}})};
    const original=Promise.resolve(res);
    const window={fetch:()=>{requests++;return original;}};
    vm.runInNewContext('('+observeErrorResponseConsumption.toString()+')()',{window,location:{origin},URL});
    assert.equal(window.fetch(),original);
    await original;
    assert.equal(copies,expected);
    assert.equal(requests,1);
  }
});

const source=name=>fs.readFileSync(new URL('../../src/ingress/'+name,import.meta.url),'utf8');
function section(text,start,stop){
  const i=text.indexOf(start),j=text.indexOf(stop,i+start.length);
  assert(i>=0 && j>i);
  return text.slice(i,j);
}

test('동일 문서 전환은 이전 요청을 무효화하며 없는 채널과 미인증 범위를 거부한다',async()=>{
  const ui=source('product_ui_ops_sources_script.cpp');
  const noop=()=>{},location={pathname:'/ops/channels',search:'?x=1',hash:'#channel=a'};
  let resets=0;
  const opened=[],errors=[],changes=[],deferred=[];
  const context=vm.createContext({
    location,history:{pushState:(_a,_b,url)=>changes.push(url)},hashParams:()=>new URLSearchParams(location.hash.slice(1)),
    selectPair:()=>{resets++;},channelForm:{reset:noop,elements:{}},setSelectOptions:noop,setOpsDetailPanelOpen:noop,
    channelPanel:{},renderChannels:noop,reportRefreshError:assert.fail,refreshGeneration:0,saving:false,
    applySourceWriteAccessUi:noop,renderOpsAuditTrail:noop,setStatus:(message,failed)=>{if(failed)errors.push(message);},
    refreshDiagnostics:noop,findSource:id=>['a','b'].includes(id),openChannel:id=>opened.push(id),
    requestJson:route=>new Promise(resolve=>deferred.push({route,resolve})),
  });
  vm.runInContext([section(ui,'function restoreChannelRoute()', "window.addEventListener('hashchange'"),
    section(ui,'function setChannelRoute(', 'function openChannel('),
    section(ui,'async function loadAll()', "channelForm.addEventListener('submit'")].join('\n'),context);
  const route=hash=>{location.hash=hash;context.restoreChannelRoute();return deferred.splice(0);};
  const complete=async(batch,principal={})=>{
    assert.equal(batch.length,3);
    for(const {resolve,route} of batch)resolve(route==='/auth/whoami'?principal:{sources:[],views:[]});
    await new Promise(resolve=>setImmediate(resolve));
  };
  const old=route('#channel=a');
  await complete(route('#channel=b'));
  await complete(old);
  assert.deepEqual(opened,['b']);
  for(const hash of ['#channel=missing','#channel=a&channel=b'])await complete(route(hash));
  await complete(route('#channel=a'),null);
  assert.equal(errors.length,3);
  assert.deepEqual(opened,['b']);
  assert.equal(resets,5);
  context.setChannelRoute('a');
  assert.equal(changes.length,0);
  context.setChannelRoute('b');
  context.setChannelRoute('');
  assert.deepEqual(changes,['/ops/channels?x=1#channel=b','/ops/channels?x=1']);
});

test('저장기의 문자열과 중첩 참조, 타 사건·중복 키·미기록 표식을 실제 파서로 구분한다',()=>{
  const ops=source('webrtc_http_server_ops_incidents.cpp');
  const reader=section(source('event_storage_application_service.cpp'),
    'std::string ReadEventEvidenceReferenceForApplication(', 'void DispatchEventRecordsForApplication(');
  assert(!ops.includes('"domain/strict_json.h"'));
  const code=section(ops,'std::string OpsV300NestedRefPath(', '// WEBRTC_HTTP_SERVER_LOGICAL_ORIGIN 30864');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ops-ref-'));
  try{
    const records=[
      ['{"snapshotPath":"a.jpg","metadata":{"path":"no"}}','snapshotPath','a.jpg'],
      ['{"metadata":{"path":"no"},"snapshotPath":{"path":"ok"}}','snapshotPath','ok'],
      ['{"eventId":"a","metadata":{"vlmEvidenceRefs":{"eventFrame":{"eventId":"a","path":"yes"}}}}','snapshotPath','yes'],
      ['{"metadata":{"vlmEvidenceRefs":{"temporalContext":{"available":true,"frameBundleManifest":"frames.json"}}}}','frameBundleManifest','frames.json'],
      ['{"vlmEvidenceRefs":{"bboxCrop":{"path":"crop.jpg"}}}','bboxCrop','crop.jpg'],
      ['{"clipPath":"ok.json"}','clipPath','ok.json'],
      ['{"eventId":"a","clipPath":{"eventId":"a","available":true,"path":"q/manifest.json"}}','clipPath','q/manifest.json'],
      ['{"eventId":"a","vlmEvidenceRefs":{"temporalContext":{"eventId":"b","frameBundleManifest":"wrong"}}}','frameBundleManifest',''],
      ['{"clipPath":{"available":"true","path":"wrong"}}','clipPath',''],
      ['{"snapshotPath":"","vlmEvidenceRefs":{"eventFrame":{"path":"v.jpg"}}}','snapshotPath','v.jpg'],
      ['{"eventId":"a","metadata":{"eventId":"b","vlmEvidenceRefs":{"eventFrame":"wrong"}}}','snapshotPath',''],
      ['{"snapshotPath":{"path":"x\\u0000.jpg"}}','snapshotPath',''],
      ['{"snapshotPath":{"path":"x","path":"y"}}','snapshotPath',''],
      ['{"snapshotPath":"x"} trailing','snapshotPath',''],
      ...['{"metadata":{"snapshotPath":"wrong"}}','{"snapshotPath":{"available":false,"path":"x"}}',
        '{"snapshotPath":{"path":3}}','{"snapshotPath":"x","snapshotPath":"y"}','{"snapshotPath":"x.snapshot.json"}',
        '{"snapshotPath":{"path":"x","eventId":"b"},"eventId":"a"}','{"snapshotPath":"bad\\u0000name"}',
        '{"snapshotPath":null,"metadata":{"vlmEvidenceRefs":{"eventFrame":{"path":"x"}}}}','{'].map(s=>[s,'snapshotPath',''])
    ];
    const calls=records.map(([s,k,v])=>'assert(OpsV300EvidenceRefPath(R"json('+s+')json","'+k+'")=="'+v+'");').join('\n');
    const program='#include "ingress/event_storage_application_service.h"\n#include "domain/strict_json.h"\n#include <cassert>\n#include <filesystem>\nusing namespace ingress;\n'+
      'namespace ingress {\n'+reader+'}\nstd::string Trim(std::string s){return s;}\n'+code+'\nint main(){\n'+calls+'\n}';
    const exe=path.join(temp,'probe');
    execFileSync('c++',['-std=c++17','-Iinclude','src/domain/strict_json.cpp','-x','c++','-','-o',exe],{input:program});
    execFileSync(exe,[],{cwd:temp});
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});

test('duration media children, two complete screen cycles and returned invocation cache',async t=>{
  const {createHash}=await import('node:crypto');
  const {registerDirectory,ownsDirectory}=await import('../../scripts/internal/official_run_binding.mjs');
  const {sdkChildCommand}=await import('../../scripts/internal/official_sdk_child.mjs');
  const ui=await import('../../scripts/internal/v390_acceptance_ui_environment.mjs');
  const digest=b=>createHash('sha256').update(b).digest('hex');
  const root=process.cwd(),read=f=>JSON.parse(fs.readFileSync(f));
  const work=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'screen-offline-')));
  t.after(()=>fs.rmSync(work,{recursive:true}));
  const script=file=>fs.readFileSync(path.join(root,file),'utf8');
  const stage=script('scripts/internal/v390_acceptance_ui_environment.mjs');
  const bundle=script('test/vms/bundle_browser.mjs');
  const official=script('scripts/internal/official_run.py');
  const filter=section(official,'        sdk = Path(__file__)','        if run.root != Path');
  const env=JSON.parse(execFileSync('python3',['-IB','-c',`from pathlib import Path
import os,json
__file__="scripts/internal/official_run.py"
if True:
${filter}
print(json.dumps({k:v for k,v in os.environ.items() if k in allowed}))`],
    {env:{PATH:process.env.PATH,MEDIA_SERVER_NATIVE_MEMORY_PREFIX:work,MEDIA_SERVER_GST_CACHE_DIR:'foreign'}}));
  assert.equal(env.MEDIA_SERVER_GST_CACHE_DIR,undefined);
  fs.mkdirSync(path.join(work,'lib/pkgconfig'),{recursive:true});
  const packages=execFileSync('python3',['-IB','-c','import runpy;print(*runpy.run_path("packaging/native-memory/pkgconfig_path.py")["PACKAGES"])'],{encoding:'utf8'});
  for(const name of packages.trim().split(' '))fs.writeFileSync(path.join(work,'lib/pkgconfig',name+'.pc'),'offline');
  const binary=path.join(work,'media_server');
  for(const file of [binary,path.join(work,'libmedia_server_runtime.a')])fs.writeFileSync(file,'not executable');
  const load=(code,name,scope)=>vm.compileFunction(code.replaceAll('export function','function')
    .replaceAll('export async function','async function')+'\nreturn '+name,Object.keys(scope))(...Object.values(scope));
  const defs=read('test/fixtures/current_feature_registry.json').features;
  const hash=file=>digest(fs.readFileSync(file));
  const registry=defs.filter(f=>f.uiCases?.length).map(definition=>({id:definition.id,definition,
    files:Object.fromEntries(definition.uiCases.map(c=>[c.oracle,hash(c.oracle)]))}));
  const expected=['VMS-INTEGRATIONS','VMS-CLIENT-DASHBOARD','VMS-EVIDENCE','VMS-REVIEW','VMS-EVENTS',
    'VMS-CHANNELS','VMS-RULES','VMS-LIVE','VMS-OPS-DASHBOARD','VMS-TIMELINE','VMS-SEARCH','VMS-SEARCH-DETAIL',
    'SRC-002','SRC-003','SRC-004','SRC-005'];
  let cache,live,fault,solo=false,now=100n;
  const calls=[],dirs=[],fakeProcess={env,getuid:process.getuid,hrtime:{bigint:()=>++now}};
  function media(name,child){
    assert.equal(child.MEDIA_SERVER_RECORDING_ENABLED,'1');
    assert.equal(child.MEDIA_SERVER_NATIVE_MEMORY_PREFIX,work);
    assert.equal(child.MEDIA_SERVER_GST_CACHE_DIR,cache);
    assert(fs.statSync(cache).isDirectory());
    calls.push(name);
    fs.writeFileSync(path.join(cache,'offline.cache'),'offline');
    if(fault===name && name!=='screen-server')throw Object.assign(Error('child stopped'),{status:name==='review-seed'?null:64,
      signal:name==='review-seed'?'SIGTERM':null});
  }
  function seed(command,args,options){
    if(command==='python3'){
      assert.equal(options.env.MEDIA_SERVER_GST_CACHE_DIR,undefined);
      fs.writeFileSync(args.at(-1),'tool');return;
    }
    assert.equal(command,'/bin/bash');
    assert.equal(args[1],'--private-media-child');
    assert.match(script(args[0].slice(root.length+1)),/MEDIA_SERVER_GST_CACHE_DIR.*exit 64/);
    const [,,tool,storage]=args;
    media(path.basename(tool),options.env);
    if(tool.endsWith('search-seed')){
      assert.equal(args.at(-1),'duration');
      fs.mkdirSync(storage);
      const original=path.join(storage,'original');
      fs.writeFileSync(original,'recording');
      const dir=path.dirname(storage);
      fs.writeFileSync(path.join(dir,'snapshots/desk-both.snapshot.jpg'),'image');
      fs.mkdirSync(path.join(dir,'clips/desk-both.clip/encoded'),{recursive:true});
      fs.writeFileSync(path.join(dir,'clips/desk-both.clip/encoded/event-clip.webm'),'clip');
      const page=(channelId,segmentId,events=0)=>({total:1+events,unplacedTotal:0,
        items:[{kind:'continuous',channelId,segmentId,playable:true},...Array.from({length:events},
          ()=>({kind:'event',channelId,segmentId:'derived',eventId:'search-derived',playable:true}))]});
      return JSON.stringify({segment:'offline',original,sha256:hash(original),
        page9001:page('9001','offline',30),page9002:page('9002','second'),
        timeline:{channelId:'9002',segment:'second',anchor:Number(args[4]),sha256:hash(original),
          mixed:{channelId:'9001',segment:'offline',sha256:hash(original),derived:'derived'}}});
    }
    const packs=path.join(storage,'evidence-packages');fs.mkdirSync(packs);
    function pack(trackId){
      const frames=Array.from({length:8},(_,index)=>({ptsNs:index,segmentId:'s'}));
      const observationSnapshots=frames.map((_,i)=>({state:trackId==='track-77'&&[0,7].includes(i)?'matched':'missing'}));
      const manifest=Buffer.from(JSON.stringify({channelId:'9001',analysisNamespace:'synthetic-analysis-tap',
        trackId,frames,observationSnapshots}));
      const header=Buffer.alloc(16);header.write('MSEVP01\n');header.writeBigUInt64LE(BigInt(manifest.length),8);
      const bytes=Buffer.concat([header,manifest]),id='ep-'+digest(bytes);
      fs.writeFileSync(path.join(packs,id+'.evp'),bytes);return id;
    }
    fs.writeFileSync(path.join(storage,'confirmed-seed.json'),JSON.stringify({packageId:pack('track-77'),missingId:pack('track-999')}));
  }
  const modules={};
  for(const [,name] of bundle.slice(bundle.indexOf('export async function openDurationScreens'),bundle.indexOf('async function runBrowser('))
    .matchAll(/import\('(.+?\.mjs)'\)/g)){
    const actual=await import(name);
    modules[name]={...actual};
    if(['./review_browser.mjs','./search_detail_browser.mjs'].includes(name)){
      const text=script('test/vms/'+name.slice(2)),review=name.startsWith('./review');
      modules[name].prepareRecordingInput=load(section(text,review?'function original(':'export function prepareRecordingInput(',
        review?'async function click(':'export async function roleContext('),'prepareRecordingInput',
        {root,read,hash:digest,fs,path,assert,sdkChildCommand,originals:new WeakMap(),process:fakeProcess,execFileSync:seed});
    }
    for(const key of Object.keys(actual).filter(k=>k.startsWith('check')))modules[name][key]=async(_browser,handle,f,_restrict,...args)=>{
      const id=f.id;
      assert.equal(id,solo?'SRC-004':expected[calls.filter(v=>expected.includes(v)).length%16]);
      calls.push(id);
      if(solo && fault==='foreign')return [{id:'SRC-005'}];
      if(id===fault)throw Error('screen failed');
      if(id==='VMS-EVENTS')assert.equal(args[0].conflicting.length,2);
      if(id==='VMS-REVIEW')assert(args[0].missing.id!==args[0].normal.id);
      if(id==='VMS-SEARCH-DETAIL')fs.writeFileSync(path.join(args.at(-1),'search-detail-expiry.jsonl'),'offline');
      if(id==='VMS-LIVE')for(let n=0;n<4;n++)fs.appendFileSync(handle.runtime.eventStoragePath,
        JSON.stringify({eventId:'vms-live-'+handle.runtime.runId+'-'+n})+'\n');
      return f.definition.uiCases.map(c=>({id:c.id,normal:{structured:{id:'a'},scene:{id:'b'}},error:{}}));
    };
  }
  const idle={sessions:0,resources:0,taps:0,peers:0,aliases:0};
  Object.assign(modules['./live_browser.mjs'],{liveChromeArgs:()=>[],resources:()=>idle,releasedSubscriptions:()=>({})});
  const browser={close(){},version:()=>'offline',contexts:()=>[],newContext:()=>({close(){},request:{get:()=>({
    status:()=>200,json:()=>({authenticated:true,role:'admin',username:'owner'})})}})};
  const spawn=(file,args,{env})=>{
    assert.equal(file,'./server.sh');assert.deepEqual(args,['foreground']);
    media('screen-server',env);live=true;
    return {pid:82,exitCode:null,signalCode:null,once(){}};
  };
  const scope={fs,path,os,assert,registerDirectory,ownsDirectory,roles:['admin'],process:fakeProcess,
    secretStrippedProcessEnv:()=>ui.secretStrippedProcessEnv(env),clientLiveLayoutPreferenceStoragePath:ui.clientLiveLayoutPreferenceStoragePath,
    discardInheritedAcceptanceSecrets:ui.discardInheritedAcceptanceSecrets,assertLocalIceEnvironment:()=>{},readJson:read,
    bootstrapPlaywrightDependency:()=>({attestation:{browserVersion:'offline'}}),
    prepareRegistrySeed:state=>fs.writeFileSync(state.sourcesPath,JSON.stringify({sources:[{enabled:true,sourceId:'9001',
      kind:'file',file:'example',canonicalSourceKey:'file:example'},{enabled:true,sourceId:'9002',kind:'file',file:'second',canonicalSourceKey:'file:second'}]})),
    startOwnedServerWithBoundedRetry:state=>{
      Object.assign(state,{httpPort:12111,rtspPort:12112});
      assert.equal(fs.readdirSync(path.join(state.temporaryRoot,'recordings/evidence-packages')).length,2);
      const record=spawnOwnedServer(state,1);
      if(fault==='screen-server'){
        state.server=record;record.child.exitCode=9;live=false;throw Error('server exited');
      }
      return record;
    },
    bootstrapAuthAndStorageStates:state=>{
      if(fault==='screen-auth')throw Error('account setup failed');
      state.browser=browser;
    },assertGeneratedSecretsAbsentFromDisk:()=>{},
    writeRuntimeDescriptor:()=>{},buildEnvironmentAttestation:state=>({actualRuntimeEvidence:true,
      dependency:state.dependency,portAllocation:{attempts:[{readiness:{commandIdentity:binary}}]}}),
    buildHandle:(state,attestation)=>({attestation,releaseSecrets(){},
      exactCaseEnv:{MEDIA_SERVER_V390_UI_ROLE_SECRETS:'{"roles":{"operator":"offline"}}'},
      runtime:{runId:state.runId,eventStoragePath:state.eventPath,serverPid:82,httpPort:12111,rtspPort:12112,
        auth:{usernames:{admin:'owner'},storageStatePaths:{admin:'state'}}},cleanup:()=>cleanupState(state,{requireRuntimeMeasurement:true})}),
    cleanupSchema:'offline',redactMessage:v=>v,spawn,processIsAlive:()=>live,listListenerPids:()=>live?[82]:[],
    readCommandIdentity:()=>binary,canListenPort:()=>!live,readShutdownTrace:()=>null,stopOwnedChild:record=>{
      record.exited=true;live=false;record.child.exitCode??=0;return true;
    },closeLog:()=>{}};
  const spawnOwnedServer=load(section(stage,'function spawnOwnedServer(','export function secretStrippedProcessEnv('),'spawnOwnedServer',scope);
  const cleanupState=load(section(stage,'async function cleanupState(','const shutdownStages')+
    section(stage,'function isAllowedTemporaryRoot(','function generatePassword('),'cleanupState',scope);
  const start=load(section(stage,'export async function startSelfContainedUiEnvironment(','export async function stopSelfContainedUiEnvironment(')
    +section(stage,'function createState(','export function clientLiveLayoutPreferenceStoragePath('),'startSelfContainedUiEnvironment',
    {...scope,cleanupState,fs:{...fs,mkdtempSync(prefix){const result=fs.mkdtempSync(prefix);
      if(prefix.endsWith('gst-cache-')){cache=result;dirs.push(cache);}return result;}}});
  const open=load(section(bundle,'export async function openDurationScreens(','async function runBrowser(').replaceAll('await import(','await moduleFor('),
    'openDurationScreens',{...scope,root,hash,digest,currentRegistry:()=>registry,moduleFor:n=>modules[n],
      resolveAcceptanceRoleSecrets:()=>({viewer:'offline'}),startSelfContainedUiEnvironment:start,
      stopSelfContainedUiEnvironment:ui.stopSelfContainedUiEnvironment,verifyProductShutdown:c=>{
        assert.equal(c.status,'PASS');
        if(fault==='shutdown-proof'||fault==='both-failed')throw Error('incomplete shutdown');
      },
      resolvePlaywrightModule:()=>({playwright:{chromium:{launch:({env})=>{
        assert(!env.MEDIA_SERVER_GST_CACHE_DIR);
        if(fault==='both-failed')throw Error('browser unavailable');
        return browser;
      }}}}),
      ownedUiChromeArgs:()=>[],restrictNetwork:()=>{},fs:{...fs,realpathSync:file=>file===path.join(root,'build-gst-onnx/media_server')?binary:fs.realpathSync(file)}});
  // 표본을 요청하는 실제 부모의 pipe 처리와 정리 판정까지 실행한다. 자식의 종료만 대역으로 전달한다.
  const {EventEmitter}=await import('node:events');
  const runner=script('scripts/internal/verify_v390_server_longrun.mjs');
  const parent=section(runner,'async function runRealPhase(','function projectDelegatedPhaseLedger(')+
    section(runner,'function runCommandPhase(','function writePhaseLog(')+
    section(runner,'function tailLines(','function escapeCell(')+section(runner,'function makeFailure(','function printFirstFailure(');
  async function failAtParent(error,delegated,phase){
    const outputDir=fs.mkdtempSync(path.join(work,'pipe-'));
    const pipe=new EventEmitter(),child=Object.assign(new EventEmitter(),{stdio:[,,,pipe],stdout:new EventEmitter(),stderr:new EventEmitter()});
    const ctx=vm.createContext({path,createHash,process,assert,deepStrictEqual:assert.deepStrictEqual,rootDir:root,
      fs:{...fs,realpathSync:()=>binary},ownedWork:{directory:outputDir},ownsDirectory:()=>true,outputDir,
      spawn:()=>child,createInterface:()=>pipe,ports:{http:12111,rtsp:12112},
      execFileSync:()=>binary,options:{},invocation:{id:'offline'},fixtureMode:false,
      firstScreenFailure:null,delegatedExit:null,durationStunTrace:[],localIce:{port:18111,close(){}},
      durationScreens:null,durationScreenCleanup:null,longrunChildEnv:()=>({}),cleanup:null,
      phases:[],failedPhase:'',failedCase:'',predevSummaryPath:'',exitCode:0,failure:null,printFirstFailure(){},
      readDelegatedFailure:()=>null,writePhaseLog:()=>'',measureAndApplyCleanup:()=>({status:'PASS',checks:[]}),
      moduleFor:()=>({openDurationScreens:async()=>{
        if(phase!=='cycle')throw error;
        return {cycle(){throw error;},close:()=>({status:'PASS'})};
      }})});
    vm.runInContext('const listListenerPids=()=>[81];\n'+parent.replaceAll('await import(', 'await moduleFor('),ctx);
    const run=ctx.runCommandPhase('soak-case-loop',['offline']);
    pipe.write=line=>{assert.equal(line,'failed\n');child.emit('close',...delegated);};
    pipe.emit('line','1 81');
    await run;
    assert.equal(ctx.failure.exitCode,delegated[0] || 1);
    assert.equal(ctx.firstScreenFailure.phase,phase);
    assert.equal(ctx.delegatedExit.exitCode,delegated[0]);
    assert.equal(ctx.delegatedExit.signal,delegated[1]);
    await ctx.runRealPhase('cleanup');
    assert.equal(ctx.cleanup.status,error.cleanup?.status ?? 'PASS');
    assert.equal(ctx.failedPhase,'soak-case-loop');
    const logged=fs.readFileSync(path.join(outputDir,'soak-case-loop.log'),'utf8');
    assert(logged.includes(JSON.stringify(ctx.firstScreenFailure)));
    return ctx.firstScreenFailure;
  }
  for(fault of ['search-seed','review-seed','screen-server','screen-auth','VMS-CHANNELS','VMS-REVIEW',null]){
    calls.length=0;live=false;
    const invocation=String(dirs.length+1).repeat(32);
    const ready=open(invocation,18111,{},[]);
    if(fault && !fault.startsWith('VMS-')){
      const error=await ready.then(()=>assert.fail('expected failed preparation'),error=>error);
      assert.equal(error.cleanup?.status,'PASS',error.stack);
      const failure=await failAtParent(error,[7,null],fault);
      if(fault==='screen-auth'){
        assert.equal(failure.child,null);
        assert.equal(failure.serverExit.exitCode,0);
        const partial=Object.assign(Error('partial'),{screenPhase:fault,cleanup:{status:'FAIL'}});
        assert.equal((await failAtParent(partial,[null,'SIGTERM'],fault)).cleanup,'FAIL');
      }else{
        assert.equal(error.screenChild?.phase,fault,error.stack);
        if(fault==='review-seed')assert.equal(error.screenChild.signal,'SIGTERM');
        else assert.equal(error.screenChild.exitCode,fault==='search-seed'?64:9);
        assert.equal(failure.child,error.screenChild);
      }
    }else{
      const screens=await ready;
      try{
        const cycle=i=>{
          const dir=path.join(work,invocation+'-'+i);fs.mkdirSync(dir);
          return screens.cycle(i,81,dir);
        };
        if(fault){
          const error=await cycle(1).then(()=>assert.fail('missing cycle failure'),error=>error);
          assert.match(error.message,/screen failed/);
          assert.equal((await failAtParent(error,[0,null],'cycle')).feature,fault);
        }
        else{
          const first=await cycle(1);now+=7200_000_000_000n;
          const last=await cycle(2);
          assert.deepEqual(calls,['search-seed','review-seed','screen-server',...expected,...expected]);
          assert.deepEqual(last.beforeSeeds,first.afterSeeds);assert.equal(last.afterSeeds.length,8);
          execFileSync('python3',['-IB','-c',`import sys,json
sys.path.insert(0,"scripts/internal")
from duration_observations import screen_span
a,b=json.load(sys.stdin)
for minutes in (30,120):
    assert not screen_span(a,a,minutes,1,81,a["invocation"])
    assert screen_span(a,b,minutes,2,81,a["invocation"])
    short=json.loads(json.dumps(b))
    key=next(iter(b["features"]))
    short["features"][key]["finishNs"]=short["features"][key]["startNs"]=str(int(a["features"][key]["startNs"])+minutes*60000000000-1)
    assert not screen_span(a,short,minutes,2,81,a["invocation"])`],{input:JSON.stringify([first,last])});
        }
      }finally{await screens.close();}
    }
    assert(!live && cache && !fs.existsSync(cache) && !env.MEDIA_SERVER_GST_CACHE_DIR);
  }
  // 단독 선택은 전체 순번과 다르므로 실행 기능과 직렬화 대상이 같은지 함께 검사한다.
  solo=true;
  for(fault of [null,'foreign']){
    calls.length=0;
    const invocation=String(dirs.length+1).repeat(32);
    const screens=await open(invocation,18111,{},[],binary);
    const dir=path.join(work,invocation+'-solo');fs.mkdirSync(dir);
    const file=path.join(dir,'SRC-004.json');
    try{
      const result=screens.whepDiagnostic(81,dir);
      if(fault){
        await assert.rejects(result,{code:'ERR_ASSERTION',screenFeature:'SRC-004'});
        assert(!fs.existsSync(file));
      }else{
        const sample=await result;
        assert.deepEqual(Object.keys(sample.features),['SRC-004']);
        assert.equal(sample.features['SRC-004'].rawSha256,hash(file));
        assert.deepEqual(read(file).map(row=>row.id),['SRC-004']);
      }
      assert.deepEqual(calls,['search-seed','review-seed','screen-server','SRC-004']);
    }finally{await screens.close();}
    assert(!live && !fs.existsSync(cache));
  }
  assert.equal(new Set(dirs).size,9);
  // 실측 종료 검사가 실패해도 검사 전에 얻은 물리 반환 원본은 동일 실행에 남긴다.
  fault='shutdown-proof';
  const proof={},screens=await open('a'.repeat(32),18111,{},[],binary,{prepareFiles(){}});
  await assert.rejects(screens.close(row=>{proof.cleanup=row;}),/incomplete shutdown/);
  assert.equal(proof.cleanup.status,'PASS');
  assert.equal(proof.cleanup.temporaryArtifactsRemoved,true);
  assert(!live && !fs.existsSync(cache));
  assert.equal(new Set(dirs).size,10);
  // 브라우저 준비와 제품 종료가 모두 실패했을 때도 최초 오류와 확보한 반환 원본을 잃지 않는다.
  fault='both-failed';
  await assert.rejects(open('b'.repeat(32),18111,{},[],binary,{prepareFiles(){}}),error=>{
    assert(error instanceof AggregateError);
    const [first,stop]=error.errors;
    assert.equal(first.message,'browser unavailable');
    assert.equal(first.screenPhase,'screen-browser');
    assert.equal(first.cleanup.status,'PASS');
    assert(first.uiEnvironment.actualRuntimeEvidence&&first.cleanup.temporaryArtifactsRemoved);
    assert.equal(stop.message,'incomplete shutdown');
    return true;
  });
  assert(!live && !fs.existsSync(cache));
  assert.equal(new Set(dirs).size,11);
});

test('duration 등록·복사·재조회와 비활성 원본을 두 회차와 부분 실패에서 보존한다',async t=>{
  const {prepareDurationFiles,cycleFiles,register,durationChannelState,retireDurationChannels}=await import('./channels_browser.mjs');
  const {durationFiles}=await import('./live_browser.mjs');
  const {seed}=await import('./rules_browser.mjs');
  const {checkRuleChannel,api}=await import('./source_effects_browser.mjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'screen-state-')),env={},base='http://127.0.0.1:12345';
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  const folder=prepareDurationFiles(dir,env);
  const db={sources:[],views:[]},docs=new Map();
  function reply(status,data){
    const body=JSON.stringify(data);
    return {status:()=>status,json:async()=>JSON.parse(body),body:async()=>Buffer.from(body),dispose(){}};
  }
  function http(url,{method,data}){
    const route=url.slice(base.length);
    if(route==='/ops/api/rules/catalog')return reply(200,{rules:[],profiles:[],vaRules:[]});
    if(route.startsWith('/lab/analysis/')){
      if(method==='POST'){
        const key={'va-rules':'vaRule',rules:'rule',profiles:'profile'}[route.split('/').at(-1)];
        const doc=key==='vaRule'?{match:{sourceKind:'*',route:'*',vaRule:data.id},...data}:data;
        const out={ok:true,status:'created',[key]:doc};
        docs.set(route+'/'+data.id,out);return reply(201,out);
      }
      if(method==='DELETE')return reply(200,{ok:docs.delete(route),deleted:route.split('/').at(-1)});
      return docs.has(route)?reply(200,docs.get(route)):reply(404,{ok:false});
    }
    const [,,,group,id]=route.split('/'),rows=db[group],key=group==='sources'?'sourceId':'viewId';
    if(method==='GET')return reply(200,{[group]:rows});
    if(method==='DELETE'){rows.find(r=>r[key]===id).enabled=false;return reply(200,{ok:true,status:'disabled'});}
    assert.equal(method,'POST');
    const same=group==='sources' && rows.find(row=>row.file===data.file);
    if(same)return reply(409,{error:'duplicate source',duplicateSourceId:same.sourceId});
    assert(!rows.some(row=>row[key]===data[key]));
    rows.push({...data,...(group==='sources'?{canonicalSourceKey:'file:'+data.file}:{})});
    return reply(201,{ok:true});
  }
  const request={fetch:http,get:url=>http(url,{method:'GET'}),post:(url,opt)=>http(url,{...opt,method:'POST'}),
    delete:url=>http(url,{method:'DELETE'})};
  const prior=await durationChannelState(request,base);
  const old=await seed(request,base);
  await retireDurationChannels(request,base,prior,[old]);
  await assert.rejects(seed(request,base,'9801','9802',undefined,dir),/409/);
  const conflict=JSON.parse(fs.readFileSync(path.join(dir,'registration-conflicts.jsonl')));
  assert.equal(conflict.reason,'duplicate source');assert.match(conflict.duplicateSha256,/^[a-f0-9]{64}$/);
  assert(!JSON.stringify(conflict).includes('"9611"'));
  // 페이지만 대체한다. 실제 등록 함수가 쓰기 순서, 재시도, 독립 GET과 편집 값 보존을 대조한다.
  function page(id){
    let response,route,english=true,name,file,verified=false;
    const notify=async(group,method,data)=>{
      const url=base+'/ops/api/'+group;
      if(method==='POST')await route({request:()=>({method:()=>method,url:()=>url}),abort(){},continue(){
        assert.equal(http(url,{method,data}).status(),201);
      }});
      else await response({url:()=>url,request:()=>({method:()=>method}),status:()=>200});
    };
    const fields=()=>({viewId:id,sourceId:id,enabled:true,displayName:name,allowedOverlayModes:['va-overlay']});
    const locator=selector=>({locator,click(){},focus(){},waitFor(){},scrollIntoViewIfNeeded(){},
      selectOption(x){if(selector.includes('language'))english=x==='en';else file=x;},
      getAttribute:()=>english?'Separate with commas or spaces':'쉼표 또는 공백으로 구분',
      innerText:()=>selector.includes('intro')?(english?'External WHEP takes a URL':'외부 WHEP'):(english?'New channel':'새 채널'),
      inputValue:()=>selector.includes('displayName')?name:id,fill:v=>{name=v;},count:()=>0,
      allTextContents:()=>['Verified',verified?'Verified':'Unverified'],
      async press(){assert(fs.existsSync(path.join(folder,file)));await notify('sources','POST',{...fields(),file,recording:{revision:1}});
        await notify('views','POST',fields());await notify('views','GET');await notify('sources','GET');},
      async evaluate(fn){
        if(fn.toString().includes('button.click')){
          await notify('views','POST',fields());verified=true;
          await notify('views','GET');await notify('sources','GET');return;
        }
        return {overflow:0,left:0,right:20,height:30,width:390,label:'Save'};
      }});
    return {locator,goto(){},setViewportSize(){},waitForFunction(){},on:(_,cb)=>{response=cb;},route:(_,cb)=>{route=cb;},screenshot(){}};
  }
  const admin=api(request,base,dir,'admin');
  for(const i of [1,2])await durationFiles.run(folder,async()=>{
    const files=cycleFiles(folder,i),id=String(9900+i*10);
    assert.throws(()=>cycleFiles(folder,i),/EEXIST/);
    let before=await durationChannelState(request,base);
    const result=await register(page(id),request,base,{route:'/ops/sources',control:'#save'},dir,files.channels);
    assert.equal(result.confirmed,'confirmed');
    await retireDurationChannels(request,base,before,[{sourceId:id,viewId:id}]);
    before=await durationChannelState(request,base);
    const view=await seed(request,base,String(+id+1),String(+id+2),files.rules,dir);
    await retireDurationChannels(request,base,before,[view]);
    // 실제 모델과 미디어를 여는 경계에서 실패시킨 뒤 등록된 규칙과 입력의 반환까지 검사한다.
    await assert.rejects(checkRuleChannel({goto(){throw Error('preview boundary');}},base,admin,admin,dir,true,
      String(+id+3),files.binding),/preview boundary/);
    assert.equal(docs.size,0);
    assert.equal(db.sources.length,1+3*i);
    for(const rows of Object.values(db))assert(rows.every(row=>row.enabled===false));
    assert.equal(new Set(db.sources.map(r=>r.file)).size,db.sources.length);
  });
  const refused={...request,post:(url,options)=>url.endsWith('/views')?
    reply(409,{error:'viewId already exists'}):request.post(url,options)};
  await assert.rejects(seed(refused,base,'9971','9972','duration-partial.mp4',dir),/409/);
  assert.equal(db.sources.at(-1).enabled,false);
  assert.equal(db.views.some(v=>v.viewId==='9972'),false);
});
