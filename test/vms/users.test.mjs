// 파일 용도: 사용자 목록의 응답 순서, 실패 복구와 변경 중복 차단을 실제 화면 함수로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {startSelfContainedUiEnvironment} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';

const source = fs.readFileSync(new URL('../../src/ingress/product_ui_ops_users_script.cpp', import.meta.url), 'utf8');

// 실제 모듈의 지역 함수와 브라우저 준비 분기를 실행한다. 정상 준비 뒤에는 없는 빌드에서 멈춘다.
test('owned browser bootstrap checks both capabilities and returns ownership on every startup error', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'ui-probe-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const chromePath = path.join(dir,'index.cjs');
  fs.writeFileSync(path.join(dir,'package.json'),JSON.stringify({main:'index.cjs',version:'offline'}));
  fs.writeFileSync(chromePath,'module.exports = {};');
  const dependency = createRequire(import.meta.url)(dir);
  for (const [fault,expected] of [
    ['none',/acceptance UI build does not exist/],
    ['socket',/lacks routeWebSocket/],
    ['root',/did not resolve the HTML root/],
    ['version',/version unavailable/],
    ['close',/did not resolve the HTML root/],
  ]) {
    const calls = [];
    const context = {
      routeWebSocket:fault==='socket'?undefined:()=>{},
      async newPage() {
        calls.push('page');
        return {locator(selector) {
          assert.equal(selector,'html');
          return {evaluate:fn=>fn({tagName:['root','close'].includes(fault)?'BODY':'HTML'})};
        }};
      },
      async close() { calls.push('context-close'); },
    };
    dependency.chromium = {
      executablePath:()=>chromePath,
      async launch(options) {
        assert.equal(options.chromiumSandbox,true);
        return {
          async newContext(options) {
            assert.equal(options.serviceWorkers,'block');
            return context;
          },
          version() {
            if (fault==='version') throw Error('version unavailable');
            return 'offline';
          },
          async close() {
            calls.push('browser-close');
            if (fault==='close') throw Error('close unavailable');
          },
        };
      },
    };
    await assert.rejects(startSelfContainedUiEnvironment({
      rootDir:dir,runId:'offline-'+fault,buildPath:'missing',playwrightModulePath:dir,chromePath,
      observeShutdown:true,preserveShutdown:row=>assert.equal(row.pid,0),
    }),error=>{
      assert.match(error.message,expected);
      assert.match(error.stack,/v390_acceptance_ui_environment\.mjs:\d+:\d+/);
      assert.equal(error.uiEnvironment.ownership.serverStartedByAcceptance,false);
      assert.equal(error.cleanup.runtimeEvidence,false);
      const root=error.uiEnvironment.runtimeDescriptor.temporaryRoot;
      assert.equal(error.cleanup.status,fault==='close'?'FAIL':'PASS');
      assert.equal(fs.existsSync(root),fault==='close');
      if (fault==='close') {
        assert(error.cleanup.checks.some(c=>c.check==='browser-close-unconfirmed' && c.status==='FAIL'));
        // 종료 실패를 흉내 낸 대역에는 실제 프로세스가 없다. 이 호출의 임시 디렉터리만 회수한다.
        assert.equal(path.dirname(root),path.resolve(os.tmpdir()));
        assert(path.basename(root).startsWith('media_server_v390_ui-'));
        fs.rmSync(root,{recursive:true});
      }
      return true;
    });
    const expectedCalls = fault==='socket'?[]:['page'];
    if (['none','version'].includes(fault)) expectedCalls.push('context-close');
    assert.deepEqual(calls,[...expectedCalls,'browser-close']);
  }
});
function controller() {
  const calls = [];
  const dataset = {};
  const body = {closest:() => ({dataset}),setAttribute() {}};
  const handlers = {};
  const workspace = {addEventListener() {},dispatchEvent() {},setAttribute() {},removeAttribute() {}};
  const state = {
    workspace,AbortController,Event,usersBody:body,requestsBody:body,invitesBody:body,
    window:{addEventListener:(type,fn) => {handlers[type]=fn;}},
    requestJson:(url,{signal}) => new Promise((resolve,reject) => calls.push({url,signal,resolve,reject})),
    renderUsers() {},renderAccessRequests() {},renderInvites() {},setTableEmpty() {},
    setInviteOutput() {},setInviteCreateOutput() {},hideUserEditor() {},pendingUserDangerAction:'',
    loadedRequests:[],loadedUsers:[],loadedInvites:[]
  };
  const start = source.indexOf('    const lists = {');
  const end = source.indexOf('    async function setEnabled',start);
  assert(start >= 0 && end > start);
  const api = vm.runInNewContext(source.slice(start,end) + '\n({loadList,changeOnce})',state);
  return {calls,dataset,handlers,state,...api};
}

test('a superseded failure cannot erase a newer pending count', async () => {
  const c = controller();
  const old = c.loadList('requests');
  const now = c.loadList('requests');
  assert(c.calls[0].signal.aborted);
  c.calls[1].resolve({accessRequests:[{status:'approved'},{status:'pending'}]});
  await now;
  c.calls[0].reject(Error('late'));
  await old;
  assert.deepEqual(c.dataset,{state:'ready',count:'1'});
  assert.equal(c.state.loadedRequests.length,2);
});

test('missing list is unavailable, an observed empty list is zero', async () => {
  const c = controller();
  const first = c.loadList('invites');
  c.calls[0].resolve({});
  await first;
  assert.deepEqual(c.dataset,{state:'error'});
  const second = c.loadList('invites');
  c.calls[1].resolve({invites:[]});
  await second;
  assert.deepEqual(c.dataset,{state:'ready',count:'0'});
});

test('page exit cancels reads and ignores later success', async () => {
  const c = controller();
  const pending = c.loadList('users');
  c.handlers.pagehide();
  assert(c.calls[0].signal.aborted);
  c.calls[0].resolve({users:[{}]});
  await pending;
  assert.equal(c.state.loadedUsers.length,0);
});

test('duplicate change is ignored and rejection releases controls', async () => {
  const c = controller();
  const feedback = {hidden:true,closest:() => null};
  let calls = 0;
  let fail;
  const first = c.changeOnce(() => new Promise((_,reject) => {calls++;fail=reject;}),feedback);
  assert(c.state.workspace.inert);
  await c.changeOnce(() => {calls++;},feedback);
  assert.equal(calls,1);
  fail(Error('rejected'));
  await assert.rejects(first,/rejected/);
  assert.equal(c.state.workspace.inert,false);
  await c.changeOnce(() => {calls++;},feedback);
  assert.equal(calls,2);
});

// 서버가 변경을 수락한 뒤 목록 확인만 실패해도 감사 시도와 미확인 안내가 모두 필요하다.
for (const operation of ['disable','reset-password']) {
  test(operation + ' retains audit and reports unconfirmed readback', async () => {
    const audit = [];
    const feedback = [];
    const panel = {hidden:false};
    const originalUser={editVersion:'v1',username:'sample',role:'viewer',enabled:true,scopes:['view:read:1']};
    const writes=[];
    let confirmed=0;
    const state = {
      editorMode:'edit',accountChanged:()=>false,userDetailPanel:panel,form:{elements:{username:{value:'sample'}}},
      resetPasswordInput:{value:'fixture'},resetPasswordConfirmInput:{value:'fixture'},
      originalUser,document:{documentElement:{lang:'ko'}},window:{confirm:()=>{confirmed++;return true;}},
      findLoadedUser:() => null,requestJson:async (path,options) => {
        if(path==='/ops/api/users'&&!options)return {users:[originalUser]};
        assert.equal(JSON.parse(options.body).editVersion,originalUser.editVersion);
        writes.push([path,options.method]);
        return {};
      },loadAll:async () => {},
      hideUserEditor:() => {panel.hidden=true;},recordOpsAudit:async entry => audit.push(entry),
      renderOpsAuditTrail() {},setStatus:(message,failed) => feedback.push({message,failed}),
      setResetPasswordStatus:() => assert.fail('stale editor')
    };
    const start = source.indexOf('    async function checkAccount');
    const end = source.indexOf('    function approveViewIdFor',start);
    assert(start >= 0 && end > start);
    const api = vm.runInNewContext(source.slice(start,end) + '\n({setEnabled,resetUserPassword})',state);
    if (operation === 'disable') await api.setEnabled('sample',false);
    else await api.resetUserPassword('sample');
    assert.deepEqual(writes,[['/ops/api/users/sample/'+operation,'POST']]);
    assert.equal(confirmed,operation==='reset-password'?1:0);
    assert.equal(audit.length,1);
    assert.equal(audit[0].action,operation);
    assert.equal(audit[0].after.readback,'unconfirmed');
    assert(!JSON.stringify(audit).includes('fixture'));
    assert(!JSON.stringify(audit).includes('editVersion'));
    assert(panel.hidden);
    assert.equal(feedback.length,1);
    assert(feedback[0].failed && feedback[0].message.includes('확인하지 못했습니다'));
  });
}


test('each independently loaded list owns exactly one recovery region', () => {
  const html = fs.readFileSync(new URL('../../src/ingress/webrtc_http_server.cpp', import.meta.url),'utf8');
  for (const key of ['users','requests','invites']) {
    const start = html.indexOf('data-access-task="' + key + '"');
    const end = html.indexOf('</section>',start);
    assert(start >= 0 && end > start,key);
    assert.equal(html.slice(start,end).match(/data-users-recovery data-i18n-skip/g)?.length,1,key);
  }
});

// 자식 실행 대역에서 일반 환경, 미디어 환경, 관리 전용 종료 관측의 로그 전달 방식을 대조한다.
test('shutdown probe and direct child log follow the same opt-in with or without ICE', () => {
  const env = fs.readFileSync(new URL('../../scripts/internal/v390_acceptance_ui_environment.mjs',import.meta.url),'utf8');
  const setup = env.slice(env.indexOf('  assert(typeof observeShutdown'),env.indexOf('  state.secretValues ='));
  const spawn = env.slice(env.indexOf('function spawnOwnedServer('),env.indexOf('export function secretStrippedProcessEnv'));
  for (const [observeShutdown,localIcePort,direct,localEventPost=false] of [[false,undefined,false],[true,undefined,true],
    [false,53000,true],[true,53000,true,true]]) {
    let options;
    const state = {temporaryRoot:'/fixture'};
    const stream = {on() {},write() {}};
    const context = {assert,state,observeShutdown,localIcePort,fixtureMode:false,assertLocalIceEnvironment() {},
      localEventPost,prepareRecordingInput:localEventPost ? async()=>{} : undefined,
      localSceneIndex:false,localEvidence:false,localRecordReview:false,preserveShutdown:undefined,observeEventDrain:false,
      path:{join:(...parts) => parts.join('/')},secretStrippedProcessEnv:() => ({}),
      fs:{openSync:() => 7,writeSync() {},closeSync() {},createWriteStream:() => stream},
      spawn:(_cmd,_args,value) => {options=value;return {once() {},stdout:stream,stderr:stream};}};
    vm.runInNewContext(setup + spawn + '\nspawnOwnedServer(state,1);',context);
    assert.equal(state.observeShutdown,direct);
    assert.equal(options.env.MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED,localEventPost?'1':undefined);
    if(localEventPost) assert.throws(()=>vm.runInNewContext(setup,{...context,prepareRecordingInput:undefined}));
    assert.equal(options.env.MEDIA_SERVER_SHUTDOWN_PROBE,direct ? 'stop' : undefined);
    assert.equal(options.env.MEDIA_SERVER_TEST_LOOPBACK_ICE_PORT,localIcePort?.toString());
    assert.deepEqual(Array.from(options.stdio),direct ? ['ignore',7,7] : ['ignore','pipe','pipe']);
    if (direct) assert.throws(() => vm.runInNewContext(setup,{...context,fixtureMode:true}));
  }
});

// 원본 값이 잘못된 경우 오류나 정제 결과에서 비밀을 복원할 수 없어야 한다.
test('invite storage requires one pending hashed invite, absent subject and absent cleartext',async () => {
  const {inviteStorageProjection} = await import('./users_browser.mjs');
  const token = 'ab'.repeat(32), inviteId = 'invite-'+token.slice(0,16);
  const hash = '$argon2id$v=19$m=65536,t=2,p=1$ZXhhbXBsZQ$ZXhhbXBsZQ';
  const invite = {inviteId,username:'vms_applicant',used:false,tokenHash:hash};
  const store = {users:[{username:'test-admin'}],invites:[invite]};
  const read = raw => inviteStorageProjection(Buffer.from(raw),{token,inviteId});
  const projected = read(JSON.stringify(store));
  assert.equal(projected.algorithm,'argon2id');
  assert.equal(projected.targetCount,0);
  for (const secret of [token,inviteId,hash,'test-admin']) assert(!JSON.stringify(projected).includes(secret));
  const mutations = [
    s=>s.invites.push({...invite}), s=>s.invites.splice(0), s=>s.invites[0].used=true,
    s=>s.invites[0].tokenHash=token, s=>s.invites[0].tokenHash='plain', s=>s.users.push({username:'vms_applicant'}),
    s=>s.users[0].extra=token,
  ];
  for (const change of mutations) {
    const copy = structuredClone(store);
    change(copy);
    assert.throws(()=>read(JSON.stringify(copy)),error=>![token,hash,inviteId].some(value=>error.message.includes(value)));
  }
  const escaped = JSON.stringify({...store,extra:token}).replace(token,'\\u0061'+token.slice(1));
  assert.throws(()=>read(escaped),/material in store/);
});

test('scoped event search checks real result fields against persisted input and rejects leaked material',async t => {
  const {scopedProjection,seedScopedSearch} = await import('./users_browser.mjs');
  const view = {viewId:'1',showDashboard:true,showEvents:true,showMetadataSummary:true,displayName:'View'};
  const source = {sourceId:'10',kind:'file',displayName:'Input',tags:[],ownerGroup:''};
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'scoped-input-'));
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const file=path.join(directory,'events.jsonl');
  const event=seedScopedSearch(file,'direct-case',{...source,canonicalSourceKey:'scope-file'});
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),event);
  assert.deepEqual([event.scenarioName,event.className,event.eventType,event.status,event.streamId,event.sourceId],
    ['person','person','presence','ended','scope-file','10']);
  const result = {eventId:event.eventId,viewId:'1',digest:{digestId:'integrator-event-1',
    summaryText:'person / presence / ended',eventType:'presence',status:'ended',severity:'normal',timelineHint:'ended event',time:event.updateTime}};
  const response = {ok:true,schema:'media-server.integrator.scoped-event-search.v1',status:'integrator-scoped-event-search',
    route:'/client/api/views/{id}/events/search',role:'integrator',integratorOnly:true,publishedViewScoped:true,scopeGate:'event:read',
    scope:'event:read:1',query:'event:presence',limit:1,offset:0,searchDslValid:true,rejectionReason:'',
    featureSearchIndexBacked:true,indexedEntries:1,modelProviderDependency:false,runtimeProviderCallPerformed:false,
    vectorSearchPerformed:false,sourceUrlIncluded:false,rawEvidenceIncluded:false,debugMaterialIncluded:false,
    providerMaterialIncluded:false,featureProvenanceIncluded:false,internalEvidenceIncluded:false,encodedClipPathIncluded:false,
    ruleEditorIncluded:false,actionControlsIncluded:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,
    sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false,
    view:{...view,sourceId:'10',sourceDisplayName:'Input',sourceTags:[],ownerGroup:'',sourceKind:'file'},
    storage:{provided:true,storageEnabled:true,hasMore:false,error:''},hitCount:1,results:[result]};
  const project = body => scopedProjection(Buffer.from(JSON.stringify(body)),{event,view,source});
  const duplicate = JSON.stringify(response).replace('"summaryText":',
    '"summary\\u0054ext":"private-marker","summaryText":');
  assert.throws(()=>scopedProjection(Buffer.from(duplicate),{event,view,source}),/^Error: Invalid product JSON$/);
  const readback=project(response);
  assert.deepEqual(readback.result,result);
  assert.deepEqual(readback.disclosure.keys,Object.keys(response).sort());
  assert.deepEqual(readback.disclosure.viewKeys,Object.keys(response.view).sort());
  assert.equal(readback.disclosure.flags.rawEvidenceIncluded,false);
  const marker = 'private-leak-marker';
  for (const mutate of [r=>r.results.length=0,r=>r.results[0].eventId='wrong',r=>r.results[0].digest.time++,
    r=>r.results[0].digest.summaryText='presence / presence / ended',
    r=>r.results[0].digest.summaryText=marker,r=>r.results[0].digest.rawEvidence=marker,r=>r.results[0].sourceUrl=marker,
    r=>r.storage.debug=marker,r=>r.view.displayName=marker,r=>r.scope='event:read:*',r=>r.debugMaterialIncluded=true]) {
    const body = structuredClone(response);
    mutate(body);
    assert.throws(()=>project(body),error=>error.message.includes('scoped response') && !error.message.includes(marker));
  }
});

test('one invited principal keeps its password across revocation and promotion only inside its own run', async () => {
  const {withApplicant} = await import('./users_browser.mjs');
  const secrets = new Set();
  for (let index=0; index<2; index++) {
    let issued, transitioned=false;
    const value = await withApplicant(password=>{
      assert(password && !secrets.has(password));
      issued=password;
      secrets.add(password);
      return 302;
    },(...args)=>{
      assert.equal(args.length,0);
      transitioned=true;
      return 'integrator';
    },password=>{
      assert(transitioned && password===issued);
      return 200;
    });
    assert.deepEqual(value,{accessResult:302,roleResult:'integrator',search:200});
  }
  for (const stage of [0,1,2]) {
    const seen=[];
    const steps=[0,1,2].map(i=>async ()=>{
      seen.push(i);
      if (stage===i) throw new Error('fixture rejection');
    });
    await assert.rejects(withApplicant(...steps),/fixture rejection/);
    assert.deepEqual(seen,[0,1,2].slice(0,stage+1));
  }
});
