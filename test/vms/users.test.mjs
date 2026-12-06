// 파일 용도: 사용자 목록의 응답 순서, 실패 복구와 변경 중복 차단을 실제 화면 함수로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../src/ingress/product_ui_ops_users_script.cpp', import.meta.url), 'utf8');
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
    const state = {
      editorMode:'view',userDetailPanel:panel,form:{elements:{username:{value:'sample'}}},
      resetPasswordInput:{value:'fixture'},resetPasswordConfirmInput:{value:'fixture'},
      findLoadedUser:() => null,requestJson:async () => ({}),loadAll:async () => {},
      hideUserEditor:() => {panel.hidden=true;},recordOpsAudit:async entry => audit.push(entry),
      renderOpsAuditTrail() {},setStatus:(message,failed) => feedback.push({message,failed}),
      setResetPasswordStatus:() => assert.fail('stale editor')
    };
    const start = source.indexOf('    async function setEnabled');
    const end = source.indexOf('    function approveViewIdFor',start);
    assert(start >= 0 && end > start);
    const api = vm.runInNewContext(source.slice(start,end) + '\n({setEnabled,resetUserPassword})',state);
    if (operation === 'disable') await api.setEnabled('sample',false);
    else await api.resetUserPassword('sample');
    assert.equal(audit.length,1);
    assert.equal(audit[0].action,operation);
    assert.equal(audit[0].after.readback,'unconfirmed');
    assert(!JSON.stringify(audit).includes('fixture'));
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
  for (const [observeShutdown,localIcePort,direct] of [[false,undefined,false],[true,undefined,true],[false,53000,true]]) {
    let options;
    const state = {temporaryRoot:'/fixture'};
    const stream = {on() {},write() {}};
    const context = {assert,state,observeShutdown,localIcePort,fixtureMode:false,assertLocalIceEnvironment() {},
      localSceneIndex:false,localEvidence:false,localRecordReview:false,preserveShutdown:undefined,
      path:{join:(...parts) => parts.join('/')},secretStrippedProcessEnv:() => ({}),
      fs:{openSync:() => 7,writeSync() {},closeSync() {},createWriteStream:() => stream},
      spawn:(_cmd,_args,value) => {options=value;return {once() {},stdout:stream,stderr:stream};}};
    vm.runInNewContext(setup + spawn + '\nspawnOwnedServer(state,1);',context);
    assert.equal(state.observeShutdown,direct);
    assert.equal(options.env.MEDIA_SERVER_SHUTDOWN_PROBE,direct ? 'stop' : undefined);
    assert.equal(options.env.MEDIA_SERVER_TEST_LOOPBACK_ICE_PORT,localIcePort?.toString());
    assert.deepEqual(Array.from(options.stdio),direct ? ['ignore',7,7] : ['ignore','pipe','pipe']);
    if (direct) assert.throws(() => vm.runInNewContext(setup,{...context,fixtureMode:true}));
  }
});
