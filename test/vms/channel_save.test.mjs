// 파일 용도: 채널 저장의 실제 단계 판정과 편집 변환을 독립적인 요청 순서와 대조한다.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import {reconcile} from '../../frontend/src/channel-save.ts';

const source = {sourceId:'7', kind:'file', file:'a.mp4', enabled:true, displayName:'Camera', tags:['west'],
  ownerGroup:'owners', group:'operators', site:'', floor:'', zone:'',
  recording:{enabled:false, revision:3, continuousMaxBytes:12, continuousMaxAgeMs:86400000,
    eventMaxBytes:43, eventMaxAgeMs:50, storagePath:''}};
const view = {viewId:'7', sourceId:'7', enabled:true, displayName:'Entrance', defaultRuleId:'4',
  allowedRuleIds:['4'], allowedOverlayModes:['raw'], clientGroups:['entry'], maxTiles:4,
  showDashboard:false, showEvents:false, showMetadataSummary:false};

// 네트워크 경계만 대체한다. 쓰기 뒤 별도 목록을 읽기 전에는 성공을 관측할 수 없다.
function setup(t) {
  const plan = {before:{source:null,view:null},target:{source,view},attempted:new Set()};
  const db = {sources:[],views:[]};
  const writes = [], states = [];
  const controller = new AbortController();
  const hooks = {};
  t.mock.method(globalThis,'fetch',async (path, init) => {
    assert.equal(init.cache,'no-store');
    const key = path.split('/')[3];
    if (init.method === 'GET') {
      if (hooks.read) await hooks.read(path);
      return Response.json(path === '/auth/whoami' ? {role:'operator',scopes:hooks.denied ? [] : ['source:write']} : {[key]:db[key]});
    }
    writes.push(init.method + ' ' + path);
    const body = init.body && JSON.parse(init.body);
    const outcome = hooks.write?.(path,body);
    if (outcome) return outcome;
    if (key === 'onvif') {
      db.sources = [body.source];
      db.views = [body.publishedView];
    } else if (init.method === 'DELETE') db[key] = [{...db[key][0],enabled:false}];
    else db[key] = [body];
    if (hooks.lost === key) throw Error('reply lost');
    return Response.json({ok:true});
  });
  const run = async () => (await reconcile(plan,controller.signal,p => states.push(p))).state;
  return {plan,db,writes,states,controller,hooks,run};
}

test('partial create reads back, retries only the missing view and accepts a lost final reply',async t => {
  const {hooks,run,writes,states,db} = setup(t);
  hooks.write = path => { if (path.endsWith('/views')) throw Error('offline'); };
  assert.equal(await run(),'partial');
  assert.deepEqual(states.at(-1),{id:'7',viewId:'7',state:'partial',source:true,view:false});
  hooks.write = null;
  hooks.lost = 'views';
  assert.equal(await run(),'confirmed');
  assert.equal(await run(),'confirmed');
  assert.deepEqual(writes,['POST /ops/api/sources','POST /ops/api/views','POST /ops/api/views']);
  assert.deepEqual(db,{sources:[source],views:[view]});
});

test('a lost source reply and unavailable readback cannot advance or duplicate the source',async t => {
  const {hooks,run,writes} = setup(t);
  hooks.lost = 'sources';
  hooks.read = () => { if (writes.length) throw Error('read unavailable'); };
  assert.equal(await run(),'unknown');
  assert.equal(writes.length,1);
  hooks.read = null;
  assert.equal(await run(),'confirmed');
  assert.deepEqual(writes,['POST /ops/api/sources','POST /ops/api/views']);
});

test('authorization is checked again before connecting a view',async t => {
  const {hooks,run,writes} = setup(t);
  hooks.write = () => { hooks.denied = true; };
  assert.equal(await run(),'denied');
  assert.deepEqual(writes,['POST /ops/api/sources']);
});

test('occupied source, unrelated view and changed policy are conflicts before writes',async t => {
  const {db,run,writes,plan} = setup(t);
  db.sources = [source];
  assert.equal(await run(),'conflict');
  db.sources = [];
  db.views = [{...view,sourceId:'8'}];
  assert.equal(await run(),'conflict');
  plan.before = {source,view};
  db.sources = [source];
  db.views = [{...view,maxTiles:2}];
  assert.equal(await run(),'conflict');
  assert.deepEqual(writes,[]);
});

test('409 is retained even if another creator supplied identical values',async t => {
  const {db,hooks,run,writes} = setup(t);
  hooks.write = () => { db.sources = [source]; return Response.json({ok:false},{status:409}); };
  assert.equal(await run(),'conflict');
  assert.equal(await run(),'conflict');
  assert.equal(writes.length,1);
});

test('the actual view ID is used and an unchanged input is skipped',async t => {
  const {db,plan,run,writes} = setup(t);
  const other = {...view,viewId:'19'};
  db.sources = [{...source,canonicalSourceKey:'derived'}];
  db.views = [other];
  plan.before = {source,view:other};
  plan.target.view = {...other,displayName:'Updated'};
  assert.equal(await run(),'confirmed');
  assert.deepEqual(writes,['PUT /ops/api/views/19']);
});

test('partial disable keeps its direction and refuses to recreate a verified row',async t => {
  const {db,plan,hooks,run,writes} = setup(t);
  db.sources = [source]; db.views = [view];
  plan.before = {source,view};
  plan.target = {source:{...source,enabled:false},view:{...view,enabled:false}};
  hooks.write = path => { if (path.includes('/views/')) throw Error('offline'); };
  assert.equal(await run(),'partial');
  db.sources = [source];
  assert.equal(await run(),'conflict');
  assert.deepEqual(writes,['PUT /ops/api/sources/7','PUT /ops/api/views/7']);
});

test('delete disables the actual linked view first and does not repeat it',async t => {
  const {db,plan,hooks,run,writes} = setup(t);
  const other = {...view,viewId:'19'};
  db.sources = [source]; db.views = [other];
  plan.before = {source,view:other};
  plan.target = {source:{...source,enabled:false},view:{...other,enabled:false}};
  plan.deleting = true;
  hooks.write = path => { if (path.includes('/sources/')) throw Error('offline'); };
  assert.equal(await run(),'partial');
  hooks.write = null;
  assert.equal(await run(),'confirmed');
  assert.deepEqual(writes,['DELETE /ops/api/views/19','DELETE /ops/api/sources/7','DELETE /ops/api/sources/7']);
});

test('ONVIF form hands both records to one paired PUT and verifies independent readback',async t => {
  const {hooks,controller,writes,states} = setup(t);
  const code = readFileSync(new URL('../../src/ingress/product_ui_ops_sources_script.cpp',import.meta.url),'utf8');
  const tags = code.slice(code.indexOf('const hasSourceTag ='),code.indexOf('const isOnvifSource ='));
  const save = code.slice(code.indexOf('async function saveChannelSourceViewPair('),code.indexOf('async function finishChannelSave('));
  const camera = {sourceId:'7',kind:'rtsp',rtspUrl:'rtsp://192.0.2.40/live',tags:['onvif','live'],
    displayName:'Camera',enabled:true,recording:source.recording};
  const bodies = [];
  const readback = [];
  hooks.write = (path,body) => { bodies.push(body); };
  hooks.read = path => { if (writes.length) readback.push(path); };
  // DOM을 다루는 finishChannelSave 대신 폼이 만든 계획을 실제 전송기에 전달한다.
  const editor = {baseline:{source:null,view:null},editorMode:'new',pendingSave:null};
  editor.finishChannelSave = () => reconcile(editor.pendingSave,controller.signal,p => states.push(p));
  const submit = vm.runInNewContext(tags + save + '\nsaveChannelSourceViewPair',editor);
  await submit('7',camera,view);
  assert.deepEqual(writes,['PUT /ops/api/onvif/channels/7']);
  assert.deepEqual(bodies,[{source:camera,publishedView:view}]);
  assert.deepEqual(readback,['/auth/whoami','/ops/api/sources','/ops/api/views']);
  assert.equal(states.at(-1).state,'confirmed');
});

test('one-sided paired readback requires recovery and never retries separate writes',async t => {
  const {plan,db,hooks,run,writes} = setup(t);
  plan.pairedUrl = '/ops/api/onvif/channels/7';
  hooks.write = () => {
    db.sources = [source];
    return Response.json({ok:true});
  };
  assert.equal(await run(),'recovery');
  assert.equal(await run(),'recovery');
  assert.deepEqual(writes,['PUT /ops/api/onvif/channels/7']);
});

test('failed paired rollback remains unresolved even with a matching memory cache',async t => {
  const {plan,db,hooks,run,writes} = setup(t);
  plan.pairedUrl = '/ops/api/onvif/channels/7';
  hooks.write = () => {
    db.sources = [source]; db.views = [view];
    return Response.json({transactionStatus:'rollback-failed',consistencyStatus:'manual-recovery-required'},{status:500});
  };
  assert.equal(await run(),'recovery');
  assert.equal(await run(),'recovery');
  assert.equal(writes.length,1);
});

test('selection cancellation discards late results and prevents subsequent writes',async t => {
  const {controller,hooks,run,writes,states} = setup(t);
  hooks.write = () => { controller.abort(); };
  await assert.rejects(run(),{name:'AbortError'});
  assert.equal(writes.length,1);
  assert.equal(states.at(-1).state,'pending');
});

test('native editor keeps distinct IDs, names, visibility, ownership and event retention',() => {
  const code = readFileSync(new URL('../../src/ingress/product_ui_ops_sources_script.cpp',import.meta.url),'utf8');
  const fragment = (a,b) => code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
  const other = {...view,viewId:'19',enabled:false};
  const result = vm.runInNewContext([
    fragment('const isNumericChannelId =','function channelRows'),
    fragment('function viewPayloadFromRecord','async function resetChannelForm'),
    fragment('function channelListText','async function saveChannelSourceViewPair'),
    '({id:nextChannelId(), ...channelPayloadsFromFormData(data)})'
  ].join('\n'),{loadedSources:[source],loadedViews:[other],baseline:{source,view:other},currentRecordingPolicy:source.recording,
    currentChannelEnabled:false,data:{channelId:'7',kind:'file',file:source.file,displayName:other.displayName,group:source.group,
      recordingQuotaBytes:12,recordingRetentionDays:1,allowedRuleIds:'4',clientGroups:'entry'}});
  assert.deepEqual(JSON.parse(JSON.stringify(result)),{id:'20',channelId:'7',
    sourcePayload:{...source,recording:{...source.recording,revision:4}},viewPayload:other});
});

test('reopening a saved input without its view does not bump revision or resubmit that input',async t => {
  const {db,plan,run,writes} = setup(t);
  db.sources = [source];
  plan.before.source = source;
  plan.target.source = {...source,recording:{...source.recording,revision:4}};
  assert.equal(await run(),'confirmed');
  assert.deepEqual(writes,['POST /ops/api/views']);
  assert.equal(db.sources[0].recording.revision,3);
});

test('list edits preserve multiword scopes, commas and default IDs, including zero and fractional retention',() => {
  const code = readFileSync(new URL('../../src/ingress/product_ui_ops_sources_script.cpp',import.meta.url),'utf8');
  const api = vm.runInNewContext(code.slice(code.indexOf('function channelListText'),code.indexOf('function channelPayloadsFromFormData')) +
    '({channelListText,channelList,retentionMs})');
  const list = ['North Wing','Dock, West','[Gate]'];
  assert.deepEqual([...api.channelList(api.channelListText(list),list)],list);
  assert.deepEqual([...api.channelList('["North Wing","Dock, West"]',list)],list.slice(0,2));
  assert.deepEqual([...api.channelList('4, 7 9')],['4','7','9']);
  assert.throws(() => api.channelList('["bad",null]'));
  assert.throws(() => api.channelList('["unfinished"'));
  for (const ms of [0,1,1234567,86400001,Number.MAX_SAFE_INTEGER]) {
    assert.equal(api.retentionMs(String(ms / 86400000),ms),ms);
  }
  assert.equal(api.retentionMs('0.5',0),43200000);
});

test('late probe success, failure and revoked permissions cannot replace a newer draft',async () => {
  const code = readFileSync(new URL('../../src/ingress/product_ui_ops_sources_script.cpp',import.meta.url),'utf8');
  const requests = [], applied = [], errors = [];
  const api = vm.runInNewContext("const canWriteSources = () => opsPrincipal.role === 'admin';\n" + code.slice(code.indexOf('let probeRequest;'),code.indexOf('let baseline =')) +
    code.slice(code.indexOf('async function applyOnvifProbeDraft'),code.indexOf('function openChannel(')) +
    '({start:applyOnvifProbeDraft, cancel:cancelProbe})',{
      AbortController, pendingSave:null, saving:false, opsPrincipal:{role:'admin'}, onvifProbeDraftInput:{value:'{}'},
      renderOnvifProbeProfiles(){}, fixtureWithSelectedProbeProfile:x=>x,
      applySourceWriteAccessUi(){},
      applyOnvifDraftToChannelForm:value=>applied.push(value), setOnvifProbeDraftStatus:message=>errors.push(message),
      requestJson:(path,{signal})=>new Promise((resolve,reject)=>requests.push({path,signal,resolve,reject})),
    });
  const first = api.start();
  const second = api.start();
  assert(requests[0].signal.aborted);
  requests[0].resolve('stale');
  await first;
  api.cancel();
  requests[1].reject(Error('late'));
  await second;
  const third = api.start();
  requests[2].resolve('cancelled during scope check');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[3].path,'/auth/whoami');
  api.cancel();
  requests[3].resolve({role:'admin'});
  await third;
  const fourth = api.start();
  requests[4].resolve('revoked');
  await new Promise(resolve => setImmediate(resolve));
  requests[5].resolve({role:'viewer'});
  await fourth;
  assert.deepEqual(applied,[]);
  assert.deepEqual(errors,[]);
});
