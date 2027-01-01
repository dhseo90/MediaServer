// 파일 용도: 실제 편집기의 저장 단계, 좌표 변환과 지연된 미디어 응답의 소유권을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { videoFrame } from '../../frontend/src/rule-frame.ts';
import {assertRuleResponseSafe} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';

test('Rule review rejects credentials in nested responses, markup and displayed controls without logging values',()=>{
  const json = value=>assertRuleResponseSafe(value,'application/json');
  const html = value=>assertRuleResponseSafe(value,'text/html; charset=utf-8');
  json({password:'****',credential:'[redacted]',tokenHash:'••••',passwordReset:true});
  html('<input type="password" name="password" value=""><span>password: masked</span>');
  html('<script>const fields = {password: data.password || "", token: undefined, credentials:"same-origin"};</script>');
  const rejected = error=>/Rule review exposed/.test(error.message) && !error.message.includes('private-example');
  for(const item of [{password:'private-example'},{passwordHistory:['private-example']},
    {invite:{tokenHash:'private-example'}},{credentialValue:'private-example'},
    'passwordHash=private-example','rtsp://user:private-example@camera/live','Bearer private-example',
    {text:'credential: private-example'},{controls:[{password:'private-example'}]}]) {
    assert.throws(()=>json({rows:[item]}),rejected);
  }
  for(const item of ['<script type="application/json">{"password":"private-example"}</script>',
    '<script>window.config = {tokenHash:"private-example"}</script>',
    '<span data-token-hash="private-example"></span>',
    '<input value="private-example" type=password>',
    '<p>password: <b>private-example</b></p>',
    '<dl><dt>tokenHash</dt><dd>private-example</dd></dl>',
    '<pre>{&quot;credential&quot;:&quot;private-example&quot;}</pre>']) {
    assert.throws(()=>html(item),rejected);
  }
});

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
    opsRulesCurrentTrackingPolicy:()=>({}),opsRulesInferTemplateForVaRule:()=>({templateId:''}),
  });
  vm.runInContext(section('const OPS_RULES_POLYGON_MAX_POINTS','const OPS_RULES_GEOMETRY_HIT_RADIUS_PX') +
    section('function opsRulesStoredVaGeometry','function opsRulesVaGeometryTypeFromItem') +
    section('function opsVaRuleStartMeta','const opsScenarioTypes') +
    section('function opsRulesClampGeometryPoint','function opsRulesClearGeometryUndo') +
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

// 판독기 반례용으로 생성한 화면은 실제 브라우저 관측이나 승인 근거에 넣지 않는다.
test('review evidence binds independent role, draft, response and screen observations', async () => {
  const {verifyRuleReview,digest} = await import('../../scripts/internal/current_feature_registry.mjs');
  const {crc32,deflateSync} = await import('node:zlib');
  const uint = n => { const bytes=Buffer.alloc(4); bytes.writeUInt32BE(n); return bytes; };
  const chunk = (name,data) => {
    const bytes=Buffer.concat([Buffer.from(name),data]);
    return Buffer.concat([uint(data.length),bytes,uint(crc32(bytes))]);
  };
  const images = new Map();
  const navigation=['/ops/rules','/ops/users','/ops/rules','/ops/sources'];
  const screens=['profile','event','va','invalid','ready','scenario','events','admin','users','return','sources'].map((name,i)=>{
    const file='rule-review-'+name+'.png';
    const data=Buffer.alloc(1601*900);
    data[1]=i;
    const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
      chunk('IHDR',Buffer.concat([uint(1600),uint(900),Buffer.from([8,0,0,0,0])])),
      chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))]);
    images.set(file,bytes);
    return {file,sha256:digest(bytes),role:i<7?'operator':'admin',route:i<6?'/ops/rules':i===6?'/ops/events':navigation[i-7],
      width:1600,height:900,overflow:0,visible:true};
  });
  const review = type => {
    const href='/ops/events#eventType='+type+'&from=ops-rules-review';
    return {href,coverage:href+' verify-va-event-coverage-report',summary:'EventRecord coverage',
      event:'저장 후 EventRecord eventType 후보는 '+type+'입니다.',conflicts:'0개',missingCount:'0개',conflict:'충돌이 없습니다'};
  };
  const control='[data-testid="ops-rules-page"]';
  const normal={source:'playwright-chromium',browserVersion:'1.2.3',navigation,screens,
    interactions:['ops-rules-generated-id-displays','v240-s05-rule-scenario-review-loop'],
    ids:{profile:'1',template:'1',rule:'1'},generated:['Profile','EventRule','VaRule'].map(kind=>({
      kind,value:'2',display:'2',visible:true,type:'hidden'})),
    ready:{...review('line-crossing'),missing:'PublishedView 참조가 준비됐습니다',preset:'preset line 2점'},
    scenario:{...review('loitering'),missing:'참조 누락이 없습니다',preset:'문 앞 정체 preset 15000ms 0.05 경로점 3',
      presetId:'doorway',dwell:'15000',radius:'0.05',points:'3',cooldown:'8000'}};
  const denied=[{role:'operator',path:'/ops/users',status:403,exposed:false},{role:'viewer',path:'/ops/rules',status:403,exposed:false}];
  const responses=[...['/ops/rules','/ops/api/rules/catalog','/ops/events'].map(path=>({role:'operator',path,status:200})),
    ...denied,...navigation.map(path=>({role:'admin',path,status:200}))].map(r=>({...r,method:'GET',sha256:digest(r.path),
      excluded:['literalPassword','plaintextCredential','unredactedTokenHash','genericPassSubstitution']}));
  const error={denied,responses,requests:responses.map(({role,method,path})=>({role,method,path})),before:digest('same'),after:digest('same'),
    invalid:{conflicts:'1개',missingCount:'1개',conflict:'이벤트 템플릿 찾을 수 없습니다',missing:'이벤트 템플릿 reference 없음',
      saveError:'이벤트 템플릿을 선택하세요'}};
  const row={id:'RULE-102',result:'PASS',role:'operator',route:'/ops/rules',control,normal,error,
    boundary:{role:'operator',status:200,visible:true,control}};
  const check=value=>verifyRuleReview(value,name=>images.get(name));
  check(row);
  const {verifyRelatedUiAction}=await import('../../scripts/internal/current_feature_registry.mjs');
  const verifier='scripts/internal/verify_ops_rule_validation_matrix.mjs';
  const candidate={commit:'a'.repeat(40),tree:'b'.repeat(40)};
  const matrix={...candidate,invocationId:'test',verifier,sha256:digest(verifier),exitCode:0,
    output:'- fixtures: 13\n- pass: 5\n- fail: 0'};
  const bytes=value=>Buffer.from(JSON.stringify(value));
  images.set('rule-validation-matrix.json',bytes(matrix));
  const observationInputs=Object.fromEntries([...images].map(([name,data])=>[name,digest(data)]));
  const config=bytes({auth:'auto',playwrightVersion:'1.2.3',browserExecutableSha256:digest('chromium'),
    browserVersion:normal.browserVersion,observationInputs});
  images.set('configuration.json',config);
  const registered={id:row.id,role:row.role,route:row.route,control,action:'review',oracle:'review.mjs'};
  const action='VMS-RULES-EDIT';
  const observed={id:action,result:'PASS',role:'admin',normal:{ids:normal.ids},
    boundary:{ruleReviewLoop:{...row,...registered,oracleSha256:digest('oracle')}}};
  const receipt={...candidate,id:'VMS-RULES',invocationId:'test',configuration:digest(config),observations:{file:'test.json'}};
  const support={focused:true,receipt,observations:{cases:[observed]},sha256:digest(bytes(receipt))};
  const related={file:'VMS-RULES/actual-ui.json',sha256:support.sha256,observations:receipt.observations,
    action,valueSha256:digest(bytes(observed))};
  const primary={collected:true,definition:{uiCases:[registered]},observations:{related:[related]},
    receipt:{...candidate,files:{[verifier]:matrix.sha256,'review.mjs':digest('oracle')}}};
  const read=file=>{
    assert(file.startsWith('VMS-BUNDLE/test/'));
    return images.get(file.slice('VMS-BUNDLE/test/'.length));
  };
  const verify=(other,reader=read)=>verifyRelatedUiAction(row.id,primary,other,reader);
  verify(support);
  assert.throws(()=>verify({...support,focused:false}));
  assert.throws(()=>verify({...support,receipt:{...receipt,tree:'c'.repeat(40)}}));
  assert.throws(()=>verify({...support,sha256:digest('other')}));
  for (const name of ['configuration.json','rule-validation-matrix.json',screens[0].file]) {
    assert.throws(()=>verify(support,file=>file.endsWith('/'+name)?Buffer.from('{}'):read(file)));
  }
  for (const change of [
    r=>r.normal.source='iab',r=>r.normal.generated[0].display='1',r=>r.normal.scenario.dwell='1',
    r=>r.normal.ready.href='/ops/events',r=>r.error.invalid.missingCount='0개',r=>r.error.after=digest('changed'),
    r=>r.error.requests.push({role:'operator',method:'PUT',path:'/lab/analysis/rules/2'}),
    r=>r.error.responses.pop(),r=>r.error.responses[0].excluded.pop(),r=>r.error.denied[0].exposed=true,
    r=>r.normal.screens[0].sha256=digest('replacement'),r=>r.normal.screens.pop(),r=>r.normal.navigation.reverse(),
  ]) {
    const changed=structuredClone(row);
    change(changed);
    assert.throws(()=>check(changed),undefined,String(change));
  }
});
