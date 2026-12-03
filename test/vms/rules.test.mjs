// 파일 용도: 실제 편집기의 저장 단계, 좌표 변환과 지연된 미디어 응답의 소유권을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { videoFrame } from '../../frontend/src/rule-frame.ts';

const source = fs.readFileSync(new URL('../../src/ingress/product_ui_page_scripts.cpp', import.meta.url), 'utf8');
function section(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  assert(a >= 0 && b > a);
  return source.slice(a,b);
}

test('contained video excludes bars on either axis and uses the preview ratio before metadata', () => {
  assert.deepEqual(videoFrame(640,360,400,300), {left:80,top:0,width:480,height:360});
  assert.deepEqual(videoFrame(320,320,1280,720), {left:0,top:70,width:320,height:180});
  assert.deepEqual(videoFrame(360,640,900,1600), {left:0,top:0,width:360,height:640});
  assert.deepEqual(videoFrame(320,180,0,0), {left:0,top:0,width:320,height:180});
});

function editor() {
  const calls = [];
  const data = {rule:null,source:{sourceId:'s',file:'first.mp4'},view:{viewId:'v',sourceId:'s',allowedRuleIds:['old'],defaultRuleId:'old',
    allowedOverlayModes:['raw'],clientGroups:['group'],maxTiles:2,enabled:false}};
  const catalog = () => data.rule ? [structuredClone(data.rule)] : [];
  const context = vm.createContext({
    opsRulesCurrentRecord:{detailMode:'new'}, opsCatalogProfiles:[],opsCatalogEventTemplates:[],
    document:{getElementById:() => null}, renderOpsAuditTrail() {},
    recordOpsAudit:async item => calls.push(item.action),
    requestJson:async (path, options) => {
      if (path === '/ops/api/sources') return {sources:[data.source]};
      if (!options) return path.endsWith('catalog') ? {vaRules:catalog()} : {views:[structuredClone(data.view)]};
      calls.push(path);
      const body = JSON.parse(options.body);
      if (path === '/rules/7') {
        if (!data.reject) data.rule = body;
        if (data.lost || data.reject) throw Error('rule response');
        return {vaRule:structuredClone(body)};
      }
      assert.equal(path,'/ops/api/views/v');
      if (data.fail) throw Error('view rejected');
      data.view = body;
      if (data.lostView) throw Error('view response');
    },
    refreshRules:async () => {
      context.opsCatalogVaRules = catalog();
      context.opsRulesViews = [data.view];
    },
  });
  vm.runInContext(section('function opsRulesSourcePayload','function opsRulesHasSourceTag') +
    section('function opsRulesSourceMatches','function opsRulesBuildChannels') +
    section('function opsRuleLinked','async function opsRulesDetachVaRuleFromViews') +
    section('let pendingRuleSave =','async function triggerOpsRulesSave'),context);
  const save = () => context.persistOpsRule('/rules','vaRule','vaRules',{target:'va-rule:7'},{id:'7',points:[1,2]},
    {id:'7'},{view:{viewId:'v'},sourceId:'s',source:{file:'first.mp4'}});
  return {data,calls,save,verify:()=>vm.runInContext('verifyOpsRuleSave(pendingRuleSave)',context),
    pending:()=>vm.runInContext('Boolean(pendingRuleSave)',context)};
}

test('partial save retries only the missing link using the latest view policy', async () => {
  const e = editor();
  await e.save();
  e.data.fail = true;
  await assert.rejects(e.verify(),/view rejected/);
  e.data.fail = false;
  e.data.view.maxTiles = 3;
  await e.verify();
  assert.deepEqual(e.calls,['/rules/7','create','/ops/api/views/v','/ops/api/views/v']);
  assert.equal(e.data.view.maxTiles,3);
  assert.equal(e.data.view.enabled,false);
  assert.equal(e.data.view.defaultRuleId,'old');
  assert.deepEqual(e.data.view.allowedRuleIds,['old','7']);
  assert.deepEqual(e.data.view.clientGroups,['group']);
});

test('lost replies are read back without repeating writes or audit', async () => {
  const e = editor();
  e.data.lost = e.data.lostView = true;
  await assert.rejects(e.save(),/rule response/);
  await assert.rejects(e.verify(),/view response/);
  await e.verify();
  assert.deepEqual(e.calls,['/rules/7','create','/ops/api/views/v']);
});

test('unchanged readback after rejection unlocks the draft', async () => {
  const e = editor();
  e.data.reject = true;
  await assert.rejects(e.save());
  await assert.rejects(e.verify(),/반영되지/);
  assert.equal(e.pending(),false);
  assert.deepEqual(e.calls,['/rules/7']);
});

test('occupied ID, changed rule and reassigned view cannot receive a stale link', async () => {
  const e = editor();
  e.data.rule = {id:'7'};
  await assert.rejects(e.save(),/목록/);
  e.data.rule = null;
  await e.save();
  e.data.rule.points.reverse();
  await assert.rejects(e.verify(),/설정이 달라/);
  e.data.rule.points.reverse();
  e.data.source.file = 'changed.mp4';
  await assert.rejects(e.verify(),/대상/);
  e.data.source.file = 'first.mp4';
  e.data.view.sourceId = 'other';
  await assert.rejects(e.verify(),/대상/);
  assert(!e.calls.includes('/ops/api/views/v'));
});

test('an offer arriving after close releases only its original view and session', async () => {
  let offer, started;
  const ready = new Promise(resolve => { started = resolve; });
  const deletes = [];
  const state = {};
  const pc = {close() { this.closed = true; }};
  const context = vm.createContext({
    opsVaRulePreviewState:state,document:{getElementById:()=>null}, updateOpsVaRulePreviewUi() {},
    opsRulesCurrentVaPreviewViewId:()=>'original', createOpsVaRulePeerConnection:async()=>pc,
    allowedOverlayModes:()=>['raw'],opsRulesCurrentVaOutputContext:()=>({}),window:{},
    fetch:async (path, options) => {
      if (options.method === 'DELETE') { deletes.push(path); return {ok:true}; }
      started();
      return new Promise(resolve => { offer = resolve; });
    },
  });
  vm.runInContext(section('let previewGeneration =','async function pollOpsVaRulePreviewIce') +
    section('async function startOpsVaRulePreview','function opsRulesVaOutputUrl'),context);
  const pending = context.startOpsVaRulePreview();
  await ready;
  await context.stopOpsVaRulePreview();
  Object.assign(state,{viewId:'next',sessionId:'new'});
  offer({ok:true,json:async()=>({sessionId:'late',offer:'unused'})});
  await pending;
  assert.equal(pc.closed,true);
  assert.deepEqual(deletes,['/client/api/views/original/webrtc/session/late']);
  assert.equal(state.sessionId,'new');
});

test('switching from polygon seeds two points but existing multi-point lines survive edits', () => {
  const points = [{x:0.12345,y:0.2},{x:0.75,y:0.3},{x:0.8,y:0.9}];
  const defaults = [{x:0,y:0},{x:1,y:1}];
  const build = vm.runInNewContext(section('function opsRulesRuleBasePayload','function opsRulesDefaultOutputs') +
    'opsRulesRuleBasePayload', {opsRulesIsLineEventType:()=>true,opsRulesClone:structuredClone,
      opsRulesScenarioBaseline:()=>({}),opsRulesDefaultLinePoints:()=>defaults});
  assert.deepEqual(build('line-crossing',{region:{type:'polygon',points}}).event.region.points,defaults);
  assert.deepEqual(build('line-crossing',{region:{type:'line',points}}).event.region.points,points);
});

test('an asymmetric four-point edit and untouched precision survive save and reopening', () => {
  const nodes = {opsVaRuleGeometryPointsInput:{},opsVaRuleGeometryKindText:{}};
  const points = [{x:0.22,y:0.21345},{x:0.8,y:0.21345},{x:0.8,y:0.8},{x:0.2,y:0.8}];
  const context = vm.createContext({
    document:{getElementById:id=>nodes[id]},opsRulesVaGeometryTypeFromItem:()=> 'polygon',
    opsRulesClearGeometryUndo(){},opsRulesRenderVaGeometryPreview(){},opsRulesGeometryIsLineMode:()=>false,
    opsRulesClone:structuredClone,opsRulesFindChannelById:()=>null,opsRulesPreferredProfileId:()=> 'p',
    opsRulesCurrentTrackingPolicy:()=>({}),
  });
  vm.runInContext(section('function opsRulesClampGeometryPoint','function opsRulesClearGeometryUndo') +
    section('function opsRulesFillVaGeometryForm','function opsRulesPrereqState') +
    section('function opsRulesReadVaRuleForm','function opsRulesReadProfileForm'),context);
  const item = {source:{kind:'file'},event:{region:{type:'polygon',points}}};
  nodes.opsVaRuleGeometryPointsInput.value = context.opsRulesFormatGeometryPoints(points);
  const saved = context.opsRulesReadVaRuleForm(item,'7').payload;
  assert.deepEqual(structuredClone(saved.event.region.points),points);
  context.opsRulesFillVaGeometryForm(item);
  assert.deepEqual(structuredClone(context.opsRulesCurrentGeometryPoints()),points);
});

test('failed preview release remains owned until a later stop confirms absence', async () => {
  const calls = [];
  const state = {viewId:'first',sessionId:'owned'};
  const context = vm.createContext({
    opsVaRulePreviewState:state,document:{getElementById:()=>null},updateOpsVaRulePreviewUi(){},opsRulesEditorStatus(){},
    fetch:async (path,options) => { calls.push([path,options.keepalive]); return {status:calls.length===1 ? 503 : 404}; },
  });
  vm.runInContext(section('let previewGeneration =','async function pollOpsVaRulePreviewIce'),context);
  await context.stopOpsVaRulePreview().catch(()=>{});
  await context.stopOpsVaRulePreview({keepalive:true});
  await context.stopOpsVaRulePreview();
  const path = '/client/api/views/first/webrtc/session/owned';
  assert.deepEqual(calls,[[path,false],[path,true]]);
});

test('only a confirmed release and one complete zero sample qualify', async () => {
  const {ruleResourceCounts,verifyRuleRelease} = await import('./rules_browser.mjs');
  const sample = {clientSessionAliases:0,httpEgressSessions:0,activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps:0};
  const empty = ruleResourceCounts(sample);
  verifyRuleRelease(200,{ok:true},empty);
  assert.throws(()=>verifyRuleRelease(404,{ok:true},empty));
  assert.throws(()=>verifyRuleRelease(200,{ok:false},empty));
  for (const key of Object.keys(sample)) {
    assert.throws(()=>ruleResourceCounts({...sample,[key]:undefined}));
    assert.throws(()=>verifyRuleRelease(200,{ok:true},ruleResourceCounts({...sample,[key]:1})));
  }
});
