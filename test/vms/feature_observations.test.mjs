// 파일 용도: 변경된 원본 좌표의 생산·재판독 계약을 합성 데이터로 확인한다. 제품 판정에는 쓰지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runInNewContext} from 'node:vm';
import {stageUnpublishedMedia,pendingEventCases,verifyPublicationWindow,uiWindows,gateWindows,incidentViews,gateTargets,modelFields,publicFields,verifyRetainedEventFields,verifyMeasuredSelection,verifyViewerProjection,assertionFields,bodyMeasurement,
  fixtureViewerScopes,mutationFields,mutationSourceWitness,mutationTextDigest,renderedFields,screenMeasurement,
  checkControlObservation,numericRuleFields,registeredRuleForm,requireRuleControl,ruleControls,ruleControlFixture,
  ruleSavedDisplayPlan,verifyRuleSavedDisplay,integrationMutationSurface,verifyIntegrationMutationSurface,
  verifyEventProjection,resolutionScreens,resolutionDisplay,resolutionDigests,verifyWindow} from '../../scripts/internal/feature_observations.mjs';
import {createV390UiCaseRuntime,seedEventRecordFixture,eventExactSeedMaterializerRegistry,eventReadinessSeedProfile,
  observeGeneratedRuleId,observeRuleInputRecovery,observeRuleCategorySummary,observeRuleNumericControls,observeRuleOutputs,
  observeRuleReferenceReload,observeRuleReferenceWarning,observeRuleSavedDisplay,
  observeIntegrationMutationSurface} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {exactRuntimeOracleFor} from '../../scripts/internal/v390_ui_exact_oracle_catalog.mjs';
import {measureExactDomText} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {roleCoordinates,digest,intakePrimary,primaryCoordinate,attachMeasurementReferences,compareSupplement,
  verifyAvailabilityLinks} from '../../scripts/internal/current_feature_registry.mjs';
import {verifyIntegrationForm} from './integrations_browser.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('../fixtures/'+file+'.json',import.meta.url)));
const registry=read('current_feature_registry').features;
const cases=new Map(read('v390_ui_native_exact_cases').cases.map(row=>[row.caseId,row]));
const hash='7'.repeat(64);

// 실제 파일 생산·재조회·반환을 사용한다. HTTP 응답만 고정하며 브라우저나 제품을 시작하지 않는다.
function publicationReply(event,points){
  const frame=points>0,clip=points===40;
  const evidenceQuality={snapshotPathPresent:frame,eventFramePresent:frame,encodedClipPresent:clip,
    frameBundlePresent:false,evidenceManifestPresent:false,bboxCropPresent:false,completenessScore:points,
    evidenceCompleteness:frame?'partial':'missing',replayCoverage:clip?'encoded-clip':frame?'event-frame-only':'missing'};
  return {records:[{event}],unifiedResolutionWorkspace:{resolutionQueue:[
    {eventId:event.eventId,sourceId:event.channelId,evidenceQuality}]}};
}

test('선택한 사건의 원장과 게시 전 파일을 두 관측에 결속하고 소유 파일만 반환한다',async t=>{
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'media_server_v390_ui-')));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const put=(name,value)=>{
    const file=path.join(root,name);
    fs.writeFileSync(file,JSON.stringify(value));
    return file;
  };
  const state=role=>put(role,{cookies:[{name:'fixture',value:role}]});
  const operator=state('operator'),admin=state('admin'),httpBase='http://127.0.0.1:19090';
  const roleStateMapPath=put('roles',{schema:'media-server.v390-ui-role-state-map.v1',roles:{operator}});
  const eventStoragePath=path.join(root,'events.jsonl'),snapshots=path.join(root,'snapshots');
  fs.mkdirSync(snapshots);
  const sentinel=put('snapshots/unrelated.jpg','retained');
  const runtimeDescriptorPath=put('runtime',{schema:'media-server.v390-ui-runtime-descriptor.v1',
    temporaryRoot:root,httpBase,httpPort:19090,roleStateMapPath,serverLogPath:put('log',{}),eventStoragePath,
    artifactPaths:{snapshots,clips:path.join(root,'clips')},auth:{usersFile:put('users',{}),storageStatePaths:{operator}},
    registrySeedPayloadPaths:{sources:put('sources',{}),views:put('views',{}),analysis:put('analysis',{})}});
  const runtime=createV390UiCaseRuntime({rootDir:process.cwd(),httpBase,runtimeDescriptorPath,roleStateMapPath,roleSecretsJson:''});
  const route='/ops/api/events/reviews';
  let answer,reads=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.method,'GET');
    const endpoint=new URL(url).pathname;
    assert.equal(new Headers(options.headers).get('cookie'),'fixture='+(endpoint===route?'operator':'admin'));
    let value;
    if(endpoint===route){reads++;value=answer;}
    else if(endpoint==='/ops/api/runtime/status')value={sessionManager:{activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps:0},
      debugCounters:{analysisTapCreatedCount:0,sharedStreamSubscriberAddedCount:0,rtspEgressSessionCreatedCount:0}};
    else {assert.equal(endpoint,'/lab/analysis/event-post/status');value={queueSize:0,enqueuedCount:0,sentCount:0,failedCount:0,droppedCount:0};}
    return new Response(JSON.stringify(value));
  });
  const selected=registry.filter(d=>d.id.startsWith('EVT-') && d.areas.includes('actual-ui') &&
    d.expect.boundary.endsWith('저장 대기·중단 중에도 미완료 매체를 완료 근거로 사용하지 않는다.'));
  assert.deepEqual(new Set(selected.map(d=>d.id)),pendingEventCases);
  for(const {id} of selected){
    const item=cases.get(id),kind=exactRuntimeOracleFor(id).seed.kind;
    const eventId=item.workflow.setup.find(x=>x.kind==='seed-reviewed-state').fixtureId;
    const plan=eventExactSeedMaterializerRegistry[kind],profile=eventReadinessSeedProfile(kind,0,eventId);
    fs.writeFileSync(eventStoragePath,'');
    const event=seedEventRecordFixture(eventStoragePath,{eventId,status:'open',
      snapshotPath:profile?.snapshotPath??(plan.evidence?'snapshots/'+eventId+'.jpg':''),
      clipPath:plan.evidence?'clips/'+eventId+'.mp4':''});
    const context={caseId:id,primaryRoleStatePath:operator,observerState:admin};
    answer=publicationReply(event,id==='EVT-065'?40:id==='EVT-055'?20:0);
    const before=await runtime.observeEffects(item,context);
    assert.equal(fs.readdirSync(snapshots).length,4);
    const after=await runtime.observeEffects(item,context);
    const window={caseId:id,role:item.accountRole,actionId:item.oracle.primaryActionId,origin:item.workflow.primaryControl.route,before,after};
    verifyPublicationWindow(id,window);
    assert.deepEqual(fs.readdirSync(snapshots),['unrelated.jpg']);
    for(const [damage,reason] of [
      [w=>w.after.publication.owner.eventId+='other',/foreign media owner/],
      [w=>w.before.publication.routes[0][2]='other',/foreign pending/],
      [w=>w.after.publication.selected[2]++,/response identity/],
      [w=>w.after.publication.response.completenessScore=100,/counted/],
      [w=>w.before.publication.routes.pop(),/foreign pending/],
      [w=>w.before.publication.request[0]='admin',/request/],
      [w=>w.after.files.events.sha256=hash,/ledger/],
      [w=>delete w.after.publication.returned,/return/],
      [w=>w.after.started=w.before.started,/order/],
    ]){
      const changed=structuredClone(window);
      damage(changed);
      assert.throws(()=>verifyPublicationWindow(id,changed),reason);
    }
  }
  assert.equal(reads,selected.length*2);
  const item=cases.get('EVT-041'),context={caseId:item.caseId,primaryRoleStatePath:operator,observerState:admin};
  const eventId=item.workflow.setup.find(x=>x.kind==='seed-reviewed-state').fixtureId;
  fs.writeFileSync(eventStoragePath,'');
  answer=publicationReply(seedEventRecordFixture(eventStoragePath,{eventId}),0);
  await runtime.observeEffects(item,context);
  answer.records[0].event.updateTime++;
  await assert.rejects(runtime.observeEffects(item,context),/response updateTime/);
  assert.deepEqual(fs.readdirSync(snapshots),['unrelated.jpg']);
  answer.records[0].event.updateTime--;
  const image=path.join(snapshots,eventId+'.snapshot.jpg');
  const hook=path.join(snapshots,eventId+'.snapshot.json');
  fs.writeFileSync(hook,'other owner');
  assert.throws(()=>stageUnpublishedMedia(item.caseId,eventStoragePath),{code:'EEXIST'});
  assert.equal(fs.readFileSync(hook,'utf8'),'other owner');
  fs.unlinkSync(hook);
  assert.deepEqual(fs.readdirSync(snapshots),['unrelated.jpg']);
  await runtime.observeEffects(item,context);
  fs.unlinkSync(image);
  await assert.rejects(runtime.observeEffects(item,context),error=>
    error instanceof AggregateError && /ownership changed/.test(error.errors[0].message) &&
    /cleanup failed/.test(error.errors[1].message));
  assert.deepEqual(fs.readdirSync(snapshots),['unrelated.jpg']);
  await runtime.observeEffects(item,context);
  fs.renameSync(image,image+'.saved');
  fs.writeFileSync(image,'other owner');
  await assert.rejects(runtime.observeEffects(item,context),/observation and cleanup failed/);
  assert.equal(fs.readFileSync(image,'utf8'),'other owner');
  assert.deepEqual(fs.readdirSync(snapshots).sort(),[eventId+'.snapshot.jpg',eventId+'.snapshot.jpg.saved','unrelated.jpg']);
  assert.equal(fs.readFileSync(sentinel,'utf8'),'"retained"');
});

// 콜백은 실제 실행기 코드다. 어댑터는 DOM, 네트워크 기록과 사용자 조작만 흉내 낸다.
function ruleBrowser(document,other={}){
  return {
    observeRequestedObservedState:async()=>({accountRole:'operator',screenRoute:'/ops/rules'}),
    async evaluate(callback,arg){
      const expr=typeof callback==='function'?'('+callback.toString()+')(argument)':callback;
      return structuredClone(runInNewContext(expr,{document,argument:arg,...other}));
    },
  };
}

const page=fs.readFileSync(new URL('../../src/ingress/product_ui_server_pages.cpp',import.meta.url),'utf8');
function numericAdapter(fields,fault){
  const dom=new Map(),requests=[],calls=[];
  let lastField,status={innerText:'',visible:false};
  for(const field of fields){
    const html=page.match(new RegExp('<input id="'+field.selector.slice(1)+'"[^>]*>'))?.[0];
    assert(html,'missing product input '+field.selector);
    const attr=name=>html.match(new RegExp(' '+name+'="([^"]+)"'))?.[1]??'';
    const input={...field,tagName:'INPUT',type:attr('type'),min:attr('min'),max:attr('max'),step:attr('step'),value:field.original};
    Object.defineProperty(input,'validity',{get(){
      const value=Number(this.value),step=Number(this.step);
      const q=(value-Number(this.min))/step;
      return {valid:value>=Number(this.min) && (!this.max||value<=Number(this.max)) && Math.abs(q-Math.round(q))<1e-8};
    }});
    if(fault==='foreign-dom')input.value='irrelevant';
    dom.set(field.selector,input);
  }
  const document={
    querySelectorAll:selector=>dom.has(selector)?[dom.get(selector)]:[],
    querySelector:selector=>{assert.equal(selector,'#opsRulesStatus');return status;},
  };
  const browser={
    ...ruleBrowser(document),
    snapshot:async selector=>{assert.equal(selector,'#opsRulesStatus');return status;},
    fill:async (selector,value)=>{
      assert(dom.has(selector),'unowned numeric Rule input');
      calls.push(['fill',selector,value]);
      lastField=dom.get(selector);
      status={innerText:'',visible:false};
      if(fault!=='no-invalid-input'||!lastField.invalid.includes(value))lastField.value=value;
    },
    click:async selector=>{
      assert.equal(selector,'#opsRulesComposerSave');
      calls.push(['click',selector,lastField.value]);
      if(fault==='no-submit')return;
      if(!lastField.validity.valid){
        const label=lastField.value==='2.5'?lastField.label+'은(는) 정수여야 합니다.':lastField.label;
        status={innerText:label,visible:fault!=='api-only'};
      }
    },
    confirmField:async (selector,value)=>{
      calls.push(['confirm',selector,value]);
      assert.equal(dom.get(selector).value,value,'restoration not confirmed');
      if(fault==='lost-restore')dom.get(selector).value='-1';
    },
    waitForNetworkQuiet:async()=>{
      if(fault==='delayed-write')requests.push({phase:'request-start',method:'PUT',requestId:'unexpected'});
    },
    networkEntries:()=>requests,
  };
  if(fault==='viewer')browser.observeRequestedObservedState=async()=>({accountRole:'viewer',screenRoute:'/ops/rules'});
  if(fault==='wrong-route')browser.observeRequestedObservedState=async()=>({accountRole:'operator',screenRoute:'/ops/events'});
  return {browser,calls};
}

for(const id of Object.keys(ruleControls).filter(id=>ruleControls[id].kind==='numeric-validation')){
  test(id+' drives numeric editor bounds, rejection, absence of writes and restoration',async()=>{
    const item=cases.get(id),owner=registry.find(row=>row.id===id).uiCases[0];
    requireRuleControl(owner,item);
    const fields=numericRuleFields(id,item);
    const {browser,calls}=numericAdapter(fields);
    checkControlObservation(id,await observeRuleNumericControls(browser,item));
    const order=fields.flatMap(({selector,original,min,max,invalid})=>[
      ...[min,...(max?[max]:[])].map(value=>['fill',selector,value]),
      ...invalid.flatMap(value=>[['fill',selector,value],['click','#opsRulesComposerSave',value]]),
      ['fill',selector,original],['confirm',selector,original],
    ]);
    assert.deepEqual(calls,order);
    for(const [fault,reason] of [
      ['foreign-dom',/differs before validation/],
      ['no-invalid-input',/missing numeric Rule rejection/],['no-submit',/missing numeric Rule rejection/],
      ['api-only',/missing numeric Rule rejection/],['delayed-write',/issued a write/],
      ['lost-restore',/was not restored/],['viewer',/wrong Rules observation role/],['wrong-route',/wrong Rules observation role/],
    ])await assert.rejects(observeRuleNumericControls(numericAdapter(fields,fault).browser,item),reason);
  });
}

test('RULE-017 reads the generated VA ID and its sibling display',async()=>{
  const item=cases.get('RULE-017'),parent={};
  const field={tagName:'INPUT',type:'hidden',isContentEditable:false,parentElement:parent,getClientRects:()=>[]};
  const label={tagName:'SPAN',dataset:{generatedId:'va-rule'},isContentEditable:false,parentElement:parent};
  const selectors=new Map([['#opsVaRuleIdInput',[field]],['#opsVaRuleIdDisplay',[label]],['#opsEventRuleIdInput',[field]]]);
  const browser=ruleBrowser({querySelectorAll:selector=>selectors.get(selector)??[]});
  checkControlObservation(item.caseId,await observeGeneratedRuleId(browser,item));
  label.parentElement={};
  await assert.rejects(observeGeneratedRuleId(browser,item),/sameControl/);
  selectors.delete('#opsVaRuleIdInput');
  await assert.rejects(observeGeneratedRuleId(browser,item),/missing or ambiguous VA ID/);
});

test('RULE-033 reads selected categories and visible UI summary separately from saved values',async()=>{
  const item=cases.get('RULE-033'),input=item.workflow.inputs.find(i=>i.kind==='reversible-fixture-record').actualValue;
  const domSummary={innerText:'사람, 차량',checkVisibility:()=>true};
  const selected=new Set(['person','vehicle']),activation=[];
  const labelled=['사람','차량'].map((label,i)=>({value:['person','vehicle'][i],closest:selector=>{
    assert.equal(selector,'label');
    return {querySelector:selector=>{assert.equal(selector,'.ops-category-title');return {innerText:label};}};
  }}));
  const browser=ruleBrowser({querySelectorAll:selector=>{
    if(selector==='#opsProfileClassChecks input:checked')return labelled.filter(input=>selected.has(input.value));
    if(selector==='#opsProfileClassesSummary')return [domSummary];
    throw Error('unowned category observation selector');
  }});
  const options=['person','vehicle','bicycle'];
  const selectorOf=name=>'#opsProfileClassChecks input[type="checkbox"][value='+JSON.stringify(name)+']';
  const names=new Map(options.map(name=>[selectorOf(name),name]));
  let fault;
  browser.click=async selector=>{
    activation.push(selector);
    if(selector==='#opsProfileClassesClearBtn'){
      if(fault!=='no-clear')selected.clear();
    } else {
      assert(names.has(selector),'unowned category control');
      if(fault!=='no-toggle')selected.add(names.get(selector));
    }
  };
  browser.snapshot=async selector=>({checked:selected.has(names.get(selector))});
  browser.confirmField=async (selector,value)=>assert.equal(selected.has(names.get(selector)),value,'category toggle did not take effect');
  const raw={semanticReadback:{observation:{runtimeMutationReadback:{values:{readback:{selected:{
    id:input.id,trackingClasses:['person','vehicle'],
  }}}}}}};
  const capture=()=>observeRuleCategorySummary(browser,item,input.id,input.trackingClasses,options,new Map());
  checkControlObservation(item.caseId,await capture(),raw);
  assert.deepEqual(activation,['#opsProfileClassesClearBtn',selectorOf('person'),selectorOf('vehicle')]);
  fault='no-clear';
  await assert.rejects(capture(),/categories not cleared/);
  fault='no-toggle';
  await assert.rejects(capture(),/toggle did not take effect/);
  fault=undefined;
  domSummary.innerText='차량';
  await assert.rejects(capture(),/tracking category summary differs/);
  domSummary.innerText='사람, 차량';
  domSummary.checkVisibility=()=>false;
  assert.throws(()=>checkControlObservation(item.caseId,undefined,raw),/missing category summary/);
  const hidden=await capture();
  assert.throws(()=>checkControlObservation(item.caseId,hidden,raw),/missing category summary/);
});

for(const id of ['RULE-020','RULE-024']){
  test(id+' reads the retained reference warning before deletion, after deletion and after refresh',async()=>{
    const item=cases.get(id),target=ruleControls[id],fixture=ruleControlFixture(id,item);
    const profile=id==='RULE-024',fixtureId=profile?fixture.profileId:fixture.templateId;
    const label=profile?'프로파일':'템플릿';
    const title='채널 분석 설정 '+fixture.vaRuleId+'의 '+label+' '+fixtureId+'을 찾을 수 없습니다.';
    let removed=false,fault,refreshes=0;
    const warnings=[{kind:'elsewhere',title:'다른 규칙',visible:true}];
    const browser=ruleBrowser({querySelectorAll(selector){
      assert.equal(selector,'#opsRulesValidationList article.validation-item');
      const rows=[...warnings];
      if(removed && !(fault==='no-retained-warning'&&refreshes>0))rows.push({kind:target.warning,title,visible:true});
      return rows.map(row=>({querySelector:name=>({textContent:name==='strong'?row.title:row.kind}),
        checkVisibility:()=>row.visible}));
    }});
    const traffic=[];
    browser.waitForSelector=async selector=>assert(selector.includes(title),'wrong retained warning locator');
    browser.networkEntries=()=>traffic;
    browser.click=async selector=>{
      assert.equal(selector,'#opsRulesRefresh');
      refreshes++;
      if(fault!=='no-refresh')traffic.push({phase:'response',method:'GET',url:'http://fixture.invalid/ops/api/rules/catalog',status:200});
    };
    browser.waitForNetworkQuiet=async()=>{};
    const context={relationshipFixture:fixture,ruleReferenceBefore:await observeRuleReferenceWarning(browser,id,fixture)};
    assert.deepEqual(context.ruleReferenceBefore,[]);
    removed=true;
    const raw={semanticReadback:{observation:{runtimeMutationReadback:{fixtureId,method:'DELETE',
      observedPresent:false,ruleReference:{id:fixture.vaRuleId,profileId:fixture.profileId,templateId:fixture.templateId}}}}};
    const verify=async()=>{
      const control=await observeRuleReferenceReload(browser,item,context);
      checkControlObservation(id,control,raw);
    };
    await verify();
    assert.equal(refreshes,1);
    removed=false;
    await assert.rejects(verify(),/warning/);
    removed=true;
    fault='no-refresh';
    await assert.rejects(verify(),/reload|refresh|catalog/);
    fault='no-retained-warning';
    await assert.rejects(verify(),/warning/);
  });
}

test('RULE-014 operates three owned copy controls and restores capture state on failure',async()=>{
  const item=cases.get('RULE-014'),fixture=ruleControlFixture(item.caseId,item),window={};
  const expected={
    rtsp:'rtsp://127.0.0.1:8554/main?vaRule=98014',whep:'http://localhost/whep?vaRule=98014',
    client:'http://localhost/client/live#view=94014&mode=va-rule&rule=98014',
  };
  const nodes=new Map(Object.keys(expected).map(kind=>[
    '[data-ops-rule-copy-kind][data-ops-rule-copy-kind="'+kind+'"][data-ops-rule-copy-id="98014"]',
    {dataset:{opsRuleCopyKind:kind,opsRuleCopyId:'98014',opsRuleCopyView:'94014'},innerText:{rtsp:'RTSP',whep:'WHEP',client:'WebRTC'}[kind]},
  ]));
  class CopyEvent{
    preventDefault(){this.defaultPrevented=true;}
  }
  let pending, fault, denied=0;
  const originalClipboard={writeText(){}};
  const navigator={clipboard:originalClipboard};
  const document={querySelector:selector=>nodes.get(selector),dispatchEvent(event){
    if(fault!=='copy-omitted')event.clipboardData.setData('text/plain',fault==='other-view'?expected.client:expected[pending]);
    event.preventDefault();
  }};
  const browser=ruleBrowser(document,{window,navigator,Event:CopyEvent,URLSearchParams,
    location:{hostname:'localhost',origin:'http://localhost'},opsStreamRoute:'main',opsRtspPort:8554});
  browser.click=async selector=>{
    if(selector==='#opsAddVaRuleBtn')return;
    pending=nodes.get(selector).dataset.opsRuleCopyKind;
    document.execCommand('copy');
  };
  browser.waitForSelector=async selector=>{
    const node=[...nodes].find(([key,n])=>selector===key+'[data-ops-rule-copy-view="'+n.dataset.opsRuleCopyView+'"]')?.[1];
    assert(node,'unowned copy selector');
    assert.equal(node,document.querySelector(selector.slice(0,selector.lastIndexOf('['))));
  };
  browser.snapshot=async selector=>({visible:nodes.has(selector),candidateCount:fault==='ambiguous'?2:1,disabled:false});
  const runtime={observeRuleViewerDenial:async()=>{
    denied++;
    return {role:'viewer',path:'/ops/rules',status:fault==='viewer-allowed'?200:403,outputControls:false};
  }};
  const verify=async()=>{
    const observed=await observeRuleOutputs(browser,runtime,item,{relationshipFixture:fixture});
    checkControlObservation(item.caseId,observed);
  };
  await verify();
  assert.equal(denied,1);
  const client=[...nodes.values()].find(n=>n.dataset.opsRuleCopyKind==='client');
  for(const [f,reason] of [['wrong-view',/unowned copy selector/],['copy-omitted',/captured/],['other-view',/urlMatched/],
    ['ambiguous',/ambiguous Rule output/],['viewer-allowed',/status/]]){
    fault=f;
    client.dataset.opsRuleCopyView=f==='wrong-view'?'94114':'94014';
    await assert.rejects(verify(),reason);
    assert.equal(navigator.clipboard,originalClipboard);
    assert(!Object.hasOwn(document,'execCommand')&&!Object.hasOwn(window,'ruleOutputCapture'));
    client.dataset.opsRuleCopyView='94014'; fault=undefined;
    await verify();
  }
});

test('saved Rule list and detail must display the owned record after the product save completes',async()=>{
  const fixtureStates={
    'rule-va-save':{
      row:'#opsVaRuleRows button[data-ops-rule-action="view-va"]',badge:'.table-identity-id',
      record:{analysis:{profileId:'9101'},templateStart:{ruleId:'9201'},
        event:{region:{type:'line',points:[{x:0.2,y:0.4},{x:0.8,y:0.7}]}}},
      form:{'#opsVaRuleProfileSelect':'9101','#opsVaRuleTemplateSeedSelect':'9201','#opsVaRuleGeometryPointsInput':'0.2,0.4\n0.8,0.7'},
    },
    'rule-event-save':{
      row:'#opsEventRuleRows button[data-ops-rule-action="view-event-template"]',badge:'.table-identity-template',
      record:{scenario:{type:'wrong-direction',allowedDirection:'forward'}},
      form:{'#opsEventRuleModeSelect':'scenario','#opsEventRuleTypeSelect':'wrong-direction'},
    },
    'rule-profile-save':{
      row:'#opsProfileRows button[data-ops-rule-action="view-profile"]',badge:'.table-identity-profile',
      record:{detector:'yolo',fps:6,maxQueue:2,confidence:0.66,nms:0.45,inputWidth:640,inputHeight:480},
      form:{'#opsProfileDetectorSelect':'yolo','#opsProfileFpsInput':'6','#opsProfileQueueInput':'2',
        '#opsProfileConfidenceInput':'0.66','#opsProfileNmsInput':'0.45','#opsProfileInputWidthInput':'640','#opsProfileInputHeightInput':'480'},
    },
  };
  for(const id of ['RULE-004','RULE-005','RULE-008','RULE-011','RULE-012','RULE-016','RULE-018','RULE-022','RULE-074']){
    const item=cases.get(id),action=item.actions.find(a=>a.actionId===item.oracle.primaryActionId);
    const {adapter,fixtureBinding:{fixtureId}}=action.uiLifecycle;
    const {row,badge,record,form}=structuredClone(fixtureStates[adapter]);
    const state={...form};
    if(id==='RULE-008'){record.enabled=false;state['#opsVaRuleEnabledInput']='false';}
    if(id==='RULE-074')state['#opsEventRuleLineDirectionSelect']='forward';
    let fault;
    const visible=()=>true;
    const productRow={checkVisibility:visible,querySelectorAll:selector=>{
      assert.equal(selector,badge);
      return [{checkVisibility:visible,innerText:fault==='wrong-row'?'other-id':fixtureId}];
    }};
    const panel={checkVisibility:visible,querySelectorAll:selector=>{
      if(selector==='#opsRulesDetailId')return [{innerText:fault==='wrong-detail'?'other-id':fixtureId,checkVisibility:visible}];
      if(selector==='#opsRulesComposerSave')return [{hidden:fault!=='unsaved'}];
      if(selector==='#opsRuleSaveProgress')return [{dataset:{stage:fault==='unsaved'?'checking':'complete'}}];
      assert(Object.hasOwn(state,selector),'wrong persisted control '+selector);
      return [{value:fault==='wrong-field'?'foreign':state[selector]}];
    }};
    const target={dataset:{opsRuleId:fixtureId},closest:selector=>{assert.equal(selector,'tr');return productRow;}};
    const browser=ruleBrowser({querySelectorAll:selector=>{
      if(selector==='#opsRulesDetailPanel')return fault==='api-only'?[]:[panel];
      assert.equal(selector,row);
      return fault==='wrong-owner'?[{...target,dataset:{opsRuleId:'other-id'}}]:[target];
    }});
    const waits=[];
    browser.waitForSelector=async (selector,options)=>waits.push([selector,options?.state]);
    const plan=ruleSavedDisplayPlan(id,adapter);
    const verify=async()=>{
      const observation=await observeRuleSavedDisplay(browser,item,fixtureId,plan);
      verifyRuleSavedDisplay(id,adapter,fixtureId,record,observation);
    };
    await verify();
    assert.deepEqual(waits,[['#opsRuleSaveProgress[data-stage="complete"]','attached'],['#opsRulesDetailPanel',undefined]]);
    assert.throws(()=>verifyRuleSavedDisplay(id,adapter,fixtureId,record,undefined),/missing saved Rule detail/);
    for(const [f,reason] of [['api-only',/missing or ambiguous saved Rule control/],['unsaved',/missing saved Rule detail/],
      ['wrong-row',/missing saved Rule list/],['wrong-owner',/missing saved Rule list/],
      ['wrong-detail',/missing saved Rule detail/],['wrong-field',/screen differs from authoritative fields/]]){
      fault=f;
      await assert.rejects(verify(),reason);
    }
  }
});

test('integration changes require the owned fixture row, actual display and post-delete absence',async()=>{
  for(const id of ['EVT-018','UI-023','UI-029']){
    const item=cases.get(id);
    const fixtureId=item.workflow.inputs.find(input=>input.kind==='reversible-fixture-record').actualValue.id;
    const plan=integrationMutationSurface(id);
    const readiness='[data-vms-integrations="'+plan.area+'"][data-state="ready"]';
    let fault;
    const expected={selectedOptionId:'local-qwen3-vl-8b',evaluation:{status:'not-run'},activation:{status:'pending-evaluation'}};
    const row={
      getAttribute:attr=>{assert.equal(attr,plan.attribute);return fault==='foreign'?'other-id':fixtureId;},
      checkVisibility:()=>fault!=='hidden',
      cells:[{get innerText(){return fault==='unmasked'?'unmasked':'webhook · [redacted-alert-target]';},
        querySelector:selector=>({innerText:selector==='strong'?fixtureId:fault==='wrong-option'?'other':expected.selectedOptionId})},
      {},{get innerText(){return fault==='wrong-state'?'passed enabled':'not-run pending-evaluation';}}],
      querySelector:selector=>{
        if(selector==='.table-cell-note')return {innerText:fault==='stale-attempt'?'old · dry-run':'delivered · fixture · 외부 전송 없음'};
        assert.equal(selector,'button[data-delete-vlm-profile]');
        return {dataset:{deleteVlmProfile:fixtureId},disabled:fault==='disabled'};
      },
    };
    const browser=ruleBrowser({querySelectorAll:selector=>{
      if(selector===readiness)return fault==='no-readback'?[]:[{}];
      assert.equal(selector,'tr['+plan.attribute+']');
      return plan.absent&&fault!=='retained'?[]:[row];
    }});
    let technical=false;
    browser.snapshot=async selector=>{
      assert.equal(plan.area,'vlm');assert(!plan.absent);
      assert.equal(selector,'#vlm-tech');
      return {open:technical};
    };
    browser.click=async selector=>{assert.equal(selector,'#vlm-tech > summary');technical=!technical;};
    browser.observeRequestedObservedState=async()=>({accountRole:fault==='viewer'?'viewer':'operator',screenRoute:item.screenRoute});
    const waits=[];
    browser.waitForSelector=async(selector,options)=>{
      if(plan.area==='vlm'&&selector!==readiness)assert(technical,'profile table is still collapsed');
      assert(!plan.absent || selector===readiness,'native reveal requires an attached row');
      waits.push([selector,options.state]);
    };
    const verify=async()=>{
      const observation=await observeIntegrationMutationSurface(browser,item,fixtureId,plan);
      verifyIntegrationMutationSurface(id,fixtureId,observation,expected);
    };
    await verify();
    assert.deepEqual(waits,plan.absent?[[readiness,'attached']]:[[readiness,'attached'],
      ['tr['+plan.attribute+'='+JSON.stringify(fixtureId)+']','visible']]);
    const negatives=plan.absent?[['retained',/wrong row cardinality/]]:
      plan.area==='alerts'?[['foreign',/wrong row cardinality/],['stale-attempt',/fixture delivery status/],['unmasked',/endpoint mask/]]:
        [['disabled',/operator deletion control/],['wrong-option',/screen option differs/],['wrong-state',/activation differs/]];
    for(const [error,reason] of [...negatives,['no-readback',/missing integration list/],['viewer',/wrong integration screen role/]]){
      fault=error;
      await assert.rejects(verify(),reason);
    }
  }
});
test('Rules output and referenced deletions require registered semantic controls before execution',()=>{
  for(const id of ['RULE-014','RULE-020','RULE-024']){
    const owner=registry.find(row=>row.id===id).uiCases[0];
    assert.doesNotThrow(()=>requireRuleControl(owner,cases.get(id)));
    assert.throws(()=>requireRuleControl({...owner,observation:undefined},cases.get(id)),/registered control/);
    assert.throws(()=>requireRuleControl({...owner,role:'viewer'},cases.get(id)),/wrong rule screen or role/);
    const item=structuredClone(cases.get(id));
    const action=item.actions.find(row=>row.actionId===item.oracle.primaryActionId);
    if(id==='RULE-014')action.semanticCompletion.request.method='POST';
    else action.endpoint.method='PUT';
    assert.throws(()=>requireRuleControl(owner,item));
  }
});

function ruleOutputSample(){
  return {selector:'[data-ops-rule-copy-kind]',role:'operator',outputs:[
    {kind:'rtsp',label:'RTSP'},{kind:'whep',label:'WHEP'},{kind:'client',label:'WebRTC'},
  ].map(row=>({...row,ruleId:'98014',viewId:'94014',visible:true,enabled:true,captured:1,urlMatched:true})),
  viewer:{role:'viewer',path:'/ops/rules',status:403,outputControls:false}};
}

test('RULE-014 viewer reads actual forbidden page structure without matching inert product CSS',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'viewer-rule-'));
  t.after(()=>fs.rmSync(root,{recursive:true}));
  const put=(name,value)=>{
    const file=path.join(root,name);
    fs.writeFileSync(file,JSON.stringify(value));return file;
  };
  const viewer=put('viewer',{cookies:[{name:'fixture',value:'viewer'}]});
  const roleStateMapPath=put('roles',{schema:'media-server.v390-ui-role-state-map.v1',roles:{viewer}});
  const httpBase='http://127.0.0.1:19090';
  const runtime=createV390UiCaseRuntime({rootDir:root,httpBase,roleStateMapPath,roleSecretsJson:''});
  const source=name=>fs.readFileSync(new URL('../../src/ingress/'+name+'.cpp',import.meta.url),'utf8');
  const page=source('product_ui_auth_pages'),server=source('webrtc_http_server');
  assert.match(server,/ForbiddenPageResponse\(const std::string& message\)\s*\{\s*return StatusPageResponse\(403,/);
  assert.match(server,/return AuthStatusPageHtml\(title, message, action_href, action_label\)/);
  assert.match(page,/AuthStatusPageHtml\([\s\S]*?AppendAuthShellStart\(out, title\)[\s\S]*?auth-return/);
  const [tokens,opening,styles]=[...source('product_ui_css').matchAll(/R"CSS\(([\s\S]*?)\)CSS"/g)].map(m=>m[1]);
  const css=opening+tokens+styles;
  assert.match(css,/\[data-ops-rule-copy-kind\]/);
  const shell=page.split('void AppendAuthShellStart')[1].split('void AppendAuthShellEnd')[0];
  assert.match(shell,/ProductUiCss\(\).*ProductAuthUiScript\(\)/);
  const html=shell.split('R"(')[1].split(')"')[0]+'접근 거부</title>'+css+
    shell.split('R"AUTH(')[1].split(')AUTH"')[0]+'</div></header><main class="auth-card auth-responsive-card">'+
    '<h1>접근 거부</h1><p>현재 계정으로 운영 화면을 열 수 없습니다.</p><a class="auth-return" href="/">내 화면으로 돌아가기</a>';
  let status=403,extra='',role='viewer';
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'manual');
    assert.equal(new Headers(options.headers).get('cookie'),'fixture=viewer');
    if(url===httpBase+'/auth/whoami')return Response.json({role,authenticated:true});
    assert.equal(url,httpBase+'/ops/rules');
    return new Response(html+extra+'</main></body></html>',{status});
  });
  const observe=()=>runtime.observeRuleViewerDenial(cases.get('RULE-014'),{});
  const normal=await observe();
  assert.deepEqual(normal,{role:'viewer',path:'/ops/rules',status:403,outputControls:false});
  for(extra of ['<button hidden data-ops-rule-copy-kind="rtsp">copy</button>',
    '<div id=opsVaRuleRows></div>',"<section data-testid='ops-rules-page'></section>",
    '<span onclick="copy(secret)">action</span>','<a href="java&#x73;cript:copy()">x</a>',
    '<script>document.querySelector("[data-ops-rule-copy-kind]")</script>',
    '<input value="/whep?vaRule=secret">','rtsp://secret/?vaRule=98014',
    '<style>span:before{content:"/client/live#view=secret&amp;mode=va-rule"}</style>',
    '<a href="/client/live#view=94014&amp;mode=va-rule&amp;rule=secret">x</a>']){
    const observed=await observe();
    assert(observed.outputControls && observed.exposure.line>0 && observed.exposure.column>=0);
    assert(!JSON.stringify(observed).includes('secret'));
    assert.throws(()=>checkControlObservation('RULE-014',{...ruleOutputSample(),viewer:observed}));
  }
  extra='';status=200;
  const awaited=await observe();
  assert.throws(()=>checkControlObservation('RULE-014',{...ruleOutputSample(),viewer:awaited}));
  role='operator';
  await assert.rejects(observe(),/missing viewer role/);
});

test('Rules output requires each owned copied URL and the viewer denial',()=>{
  const baseline=ruleOutputSample();
  assert.doesNotThrow(()=>checkControlObservation('RULE-014',baseline));
  for(const mutate of [row=>row.outputs.pop(),row=>row.outputs[0].urlMatched=false,
    row=>row.outputs[1].viewId='other',row=>row.outputs[2].enabled=false,
    row=>row.viewer.status=200,row=>row.viewer.outputControls=true]){
    const changed=structuredClone(baseline);
    mutate(changed);
    assert.throws(()=>checkControlObservation('RULE-014',changed));
  }
});

test('Missing references after deletion require visible retained warnings and fresh authoritative fixtures',()=>{
  for(const [id,fixtureId,warning,reference,title] of [
    ['RULE-020','3920020','missing-template',{id:'98020',profileId:'96020',templateId:'3920020'},
      '채널 분석 설정 98020의 템플릿 3920020을 찾을 수 없습니다.'],
    ['RULE-024','3920024','missing-profile',{id:'98024',profileId:'3920024',templateId:'97024'},
      '채널 분석 설정 98024의 프로파일 3920024을 찾을 수 없습니다.'],
  ]){
    const after=[{kind:warning,title,visible:true}];
    const control={selector:'#opsRulesValidationList',before:[],after,reloaded:structuredClone(after),
      reload:[{method:'GET',path:'/ops/api/rules/catalog',status:200}]};
    const runtimeMutationReadback={fixtureId,method:'DELETE',observedPresent:false,ruleReference:reference};
    const primary={semanticReadback:{observation:{runtimeMutationReadback}}};
    assert.doesNotThrow(()=>checkControlObservation(id,control,primary));
    for(const patch of [{before:after},{after:[]},{reloaded:[]},{reload:[]},
      {after:[{...after[0],visible:false}]},{reloaded:[{...after[0],title:'저장 전 확인이 필요한 항목 1개'}]}])
      assert.throws(()=>checkControlObservation(id,{...control,...patch},primary));
    assert.throws(()=>checkControlObservation(id,undefined,primary));
    assert.throws(()=>checkControlObservation(id,control,{semanticReadback:{observation:{runtimeMutationReadback:
      {...runtimeMutationReadback,ruleReference:{...reference,id:'other'}}}}}),/another fixture/);
  }
});

test('each observation has a registered action owner or a stabilization gate owner',()=>{
  assert.equal(uiWindows.size,270);
  const edits=[...uiWindows].filter(([id,kind])=>id.startsWith('RULE-') && kind==='mutation' &&
    registry.find(d=>d.id===id).areas.includes('stabilization'));
  for(const [id] of edits)assert.equal(gateWindows.get(id),'rules');
  assert.equal(gateWindows.get('EVT-022'),'role');
  for(const id of ['EVT-001','SRC-024'])assert.equal(gateWindows.get(id),'role');
  assert.equal(gateWindows.get('EVT-046'),'incident');
  assert.equal(gateWindows.size,140+1+15+34+42+2+1+edits.length);
  for(const [id,kind] of uiWindows){
    const item=cases.get(id),definition=registry.find(f=>f.id===id);
    assert(definition.areas.includes('actual-ui'));
    const [control]=definition.uiCases.filter(c=>c.id===id);
    assert.equal(item.accountRole,control.role);
    assert.equal(item.screenRoute,control.route);
    assert.equal(item.workflow.primaryControl.route,kind==='draft'?'/ops/events':control.route);
    assert.equal(item.workflow.workflowClass==='persisted-mutation',kind==='mutation');
    assert(item.oracle.primaryActionId);
  }
  for(const id of gateWindows.keys())assert(registry.find(f=>f.id===id).areas.includes('stabilization'));
});

test('EVT-048 keeps public status and assertions without entering private response containers',()=>{
  const value={status:'ready',activeSessions:2,passwordExposed:false,debugCounters:{sentCount:13},
    rows:[{status:'disabled',debugCounters:[{activeSessions:91}],tokenHash:{size:4},sourceUrl:['private'],
      passwordHash:42,credentials:[{count:7}],secret:{retry:6},sessionId:'private'}]};
  const before=structuredClone(value);
  const fields=assertionFields(value,[{path:'rows[].status'},{path:'rows[].debugCounters[].activeSessions'}]);
  const projected=publicFields(value), sample=bodyMeasurement(value);
  assert.deepEqual(projected.selected,{status:'ready',activeSessions:2,passwordExposed:false,rows:[{status:'disabled'}]});
  assert.deepEqual(fields.map(row=>row.selected),[['disabled'],[]]);
  assert.deepEqual(sample.fields.map(f=>[f.owner,f.key]),
    [['root','status'],['root','activeSessions'],['root','rows'],['rows','status']]);
  assert(!/debugCounters|sourceUrl|passwordHash|tokenHash/.test(JSON.stringify({projected,sample})));
  assert.deepEqual(value,before);
});

test('excluded secrets, missing values, truncation and absent screen values remain distinguishable',()=>{
  const payload={items:[{status:'ready',password:'sample',sessionId:12,sourceUrl:'rtsp://example.invalid'},
    {status:'disabled',note:'private'}],empty:[]};
  const sample=publicFields(payload);
  assert.equal(sample.omitted,4);
  assert.deepEqual(sample.selected,{items:[{status:'ready'},{status:'disabled'}],empty:[]});
  const fields=assertionFields(payload,[{path:'items[].status'},{path:'unknown'},{path:'empty'}]);
  assert.deepEqual(fields.map(x=>x.count),[2,0,1]);
  assert.deepEqual(renderedFields('already disabled',fields),[{value:'ready',present:false},{value:'disabled',present:true}]);
  assert(assertionFields({rows:Array(33).fill({id:'1'})},[{path:'rows[].id'}])[0].truncated);
  assert(publicFields(payload,'',1).omitted>0);
});

function reviewInbox(contract){
  const nodes=[],edges=[],briefs=[];
  const stages=['source-state','event-record','operator-action','alert-dry-run','close-state'];
  for(const n of ['1','900000','999999']){
    const eventId='source-proof-'+n;
    const ids=stages.map(s=>'incident-timeline:'+eventId+':'+s);
    stages.forEach((stage,i)=>{
      nodes.push({id:ids[i],stage});
      if(i)edges.push({from:ids[i-1],to:ids[i],label:stages[i-1]+'->'+stage});
    });
    const slot=(key,value,evidence)=>({key,value,evidence});
    briefs.push({eventId,actionSlot:slot('action','operator-triage','review action target or event type'),
      objectSlot:slot('object','tracked object','redacted EventRecord object/category'),
      contextSlot:slot('context','source '+n+' rule unmapped-rule status active','source/rule/status identifiers only'),
      environmentSlot:slot('environment','local EventRecord/review state only; VLM enrichment default-off','provider-free local brief')});
  }
  const model=(kind,body)=>({schema:'media-server.ops.'+kind+'.v1',status:'ops-'+kind,...body});
  const shared={eventPostPayloadChanged:false,viewerClientExposureAdded:false};
  const owners=briefs.map(({eventId},i)=>({eventId,sourceId:eventId.slice(13),i}));
  const rows=fn=>owners.map(({eventId,sourceId,i})=>({eventId,sourceId,...fn(eventId,sourceId,i)}));
  const counts={
    'operator-outcome-memory':{aggregateOutcomeCounts:{acceptedCount:0,dismissedCount:0,reviewNeededCount:0,notReviewedCount:3}},
    'incident-action-readiness-queue':{readinessCounts:{ready:0,blocked:0,fieldSmokeNeeded:0,notRun:3}},
    'approval-gated-rule-draft-readiness':{readinessCounts:{readyForApproval:0,blocked:3,notRun:0}},
    'evidence-intake-field-readiness':{readinessCounts:{passed:0,failed:0,blocked:3,notRun:6}},
    'runtime-evidence-window':{windowCounts:{bounded:3,blocked:0,notRun:0}},
  };
  const items=(kind,fn)=>model(kind,{contract,itemCount:3,items:rows(fn),...counts[kind]});
  const health=n=>n==='999999'?'not-registered':'offline';
  const eventType='intrusion-dwell',eventTimeMs=31000;
  const lifecycle={status:'open',reason:'unreviewed',closedAtMs:0,reopenedAtMs:0,
    closeReopenLifecycle:{canClose:true,canReopen:false,reasonRequired:true}};
  const queue=rows((eventId,sourceId)=>{
    const sourceHealthStatus=health(sourceId);
    return {eventType,resolutionState:lifecycle,closeReopenLifecycle:lifecycle,
      evidenceQuality:{eventFramePresent:false,encodedClipPresent:false,evidenceManifestPresent:false,
        frameBundlePresent:false,bboxCropPresent:false,vlmEvidenceRefsPresent:false,completenessScore:0,
        confidenceScore:20,opsOnly:true,fullReplayEngineExecuted:false},
      sourceReliability:{sourceId,sourceHealthStatus,sourceHealthPresent:sourceId!=='999999',sourceRegistryWritePerformed:false,warnings:[]},
      detailSections:[{status:'new'},{status:'open'}],timelineMarkers:[{status:'new'},{status:'open'}],
      incidentSourceCorrelation:{eventId,sourceId,sourceHealthStatus,sourceRecheckRequired:true,
        resolutionDetailAttached:true,sourceHealthAuditLinked:true,sourceReliabilityContextReused:true},
      operatorRecheckRecoveryQueue:{eventId,sourceId,failedOnlyRecheck:true,retryCandidateAvailable:true,
        operatorNotePresent:false,persistentRecoveryQueueCreated:false,autoRecoveryApplied:false},
      aiReviewQuality:{qualityScore:35,reviewStatus:'new',correctedFeatureLabelPresent:false,
        reanalysisRequested:false,runtimeProviderCallPerformed:false},
      operatorResolutionFlow:{closeActionAvailable:true,reopenActionAvailable:false,operatorNotePresent:false,
        resolutionNotePresent:false,auditTrailRequired:true},
      actionReadinessChecklist:{evidenceBundleReady:false,notificationReady:false,ruleDraftReady:false,
        autoActionApplied:false,notificationSent:false},
      resolutionSearchMetrics:{eventId,sourceId,eventTimeMs,eventType,sourceHealthStatus,reviewStatus:'new',
        sourceRecheckRequired:true,readyForApproval:false,reviewRequired:true},
      incidentCommandHandoff:{eventId,sourceId,boundaries:{commandPlanExecuted:false,sourceRecheckExecuted:false,
        recoveryExecuted:false,clientNoticeSent:false,readOnly:true,draftOnly:true}}};
  });
  return {
    records:owners.map(({eventId,i})=>({event:{eventId,eventType,trackId:i+1,status:'active',startTime:30000,
      updateTime:eventTimeMs,endTime:0},review:{present:false},vlmReview:{eventRecordPresent:true},
      incidentRuleSuggestionReview:{schema:'media-server.ops.incident-rule-suggestion-review.v1',eventId,observationQueryOk:true}})),
    timelineGraph:model('incident-timeline-graph',{...shared,graphCount:3,nodeCount:15,edgeCount:12,edges,
      auditLinkage:{separateFromEventPostPayload:true},
      nodes:nodes.map((row,i)=>({...row,timeMs:0,status:['scoped','active','new','pending','new'][i%5]}))}),
    incidentBrief:model('explainable-incident-brief',{...shared,briefs,briefCount:3,
      defaultVlmEnrichmentEnabled:false,modelProviderDependency:false}),
    similarIncidents:model('similar-incident-lookup',{...shared,deterministicScoring:true,modelProviderDependency:false,
      scoreWeights:{rule:35,scenario:25,source:20},
      candidateCount:3,groupCount:3,groups:owners.map(({eventId:baseEventId})=>({baseEventId,
        related:owners.filter(r=>r.eventId!==baseEventId).map(({eventId,sourceId})=>({eventId,sourceId,score:41,
          explanationTerms:['scenario','event-status','incident-status']}))}))}),
    incidentTriageBoard:model('incident-triage-board',{contract,cardCount:3,cards:rows(()=>({
      priorityRank:55,priorityReasons:['lane:needs-triage'],eventTimeMs,reviewUpdatedAtMs:0}))}),
    incidentDecisionScorecard:model('incident-decision-scorecard',{contract,scorecardCount:3,
      scorecards:rows((id,sourceId,i)=>({eventRecordBasis:{eventType,eventTimeMs,status:'active'},
        sourceHealthBasis:{sourceId,status:health(sourceId)},similarIncidentBasis:{score:41},
        scoreRank:i+1,score:76,operatorReviewAgeMs:-1,vlmSummaryCandidateCount:0}))}),
    operationalActionPack:items('operational-action-pack',(eventId,sourceId)=>({actions:{
      releaseSafeEvidenceBundle:{available:false,rawEvidenceIncluded:false,releaseSafe:true,bundlePayload:{eventId}},
      ruleDraftRoute:{available:true,mode:'manual-draft-only',ruleRegistryWritePerformed:false},
      alertDryRunRoute:{available:true,externalDeliveryPerformed:false},
      sourceHealthRecheck:{available:true,sourceId,dryRunOnly:true,sourceHealthWritePerformed:false}}})),
    ruleWhatIfPreview:items('rule-what-if-preview',(eventId,sourceId)=>({preview:{eventId,sourceId,
      matchingRuleSuggestionPresent:false,draftOnly:true,manualSaveRequired:true,ruleRegistryWritePerformed:false,
      autoRuleApplied:false,conditionPreview:{eventType,classes:['person'],minConfidence:null,minDurationMs:null}}})),
    operatorOutcomeMemory:items('operator-outcome-memory',()=>({
      reviewStateBasis:{reviewStatus:'new',updatedAtMs:0,operatorNoteIncluded:false},
      outcomeCounts:{acceptedCount:0,dismissedCount:0,reviewNeededCount:0,notReviewedCount:1},
      auditActionRefs:{rawAuditBodyIncluded:false}})),
    incidentActionReadinessQueue:items('incident-action-readiness-queue',()=>({
      reviewStatus:'new',manualApprovalRequired:true,autoActionWritePerformed:false,externalDeliveryPerformed:false,
      followUps:['release-safe-evidence-bundle','manual-rule-draft','alert-dry-run','source-health-recheck'].map((type,i)=>({
        type,status:i?'ready':'blocked',operatorApprovalRequired:true,externalDeliveryPerformed:false,autoActionWritePerformed:false}))})),
    approvalGatedRuleDraftReadiness:items('approval-gated-rule-draft-readiness',()=>({
      approvalState:'blocked',validationState:'blocked',noAutoSave:true,noAutoApply:true,ruleRegistryWritePerformed:false,
      profileRegistryWritePerformed:false,validationSummary:{status:'blocked',matchingRuleSuggestionPresent:false,issues:['rule-suggestion-candidate-missing']}})),
    evidenceIntakeFieldReadiness:items('evidence-intake-field-readiness',()=>({
      evidenceIntakeStatus:'blocked',endpointCredentialRequired:false,releaseSafeEvidenceIntake:{
        rawEvidenceIncluded:false,credentialMaterialExposed:false,sourceUrlMaterialExposed:false},
      preconditions:['redacted-evidence-intake','source-health-recheck','field-smoke-precondition'].map((type,i)=>({
        type,status:i?'not-run':'blocked',operatorFollowUpRequired:i!==2}))})),
    runtimeEvidenceWindow:items('runtime-evidence-window',()=>({runtimeEvidencePacket:{eventRecordPresent:true,
      eventWindowMs:15000,eventTimeMs,windowStartMs:16000,windowEndMs:46000,boundedLocalBuffer:true,pageSessionOnly:true,
      persistentArchiveCreated:false,longrunSubstitute:false,thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false}})),
    unifiedResolutionWorkspace:model('v320-unified-events-workspace',{opsOnly:true,...shared,resolutionQueue:queue,
      selectedDetail:structuredClone(queue[0]),resolutionTimeline:[structuredClone(queue[0])]}),
  };
}

function roleLog(){
  const definitions=registry.filter(d=>gateWindows.has(d.id));
  const requests=new Map(definitions.flatMap(d=>gateTargets(d).map(r=>[r.join(' '),r])));
  const measured={auditCount:0,auditSha256:hash,files:{sources:hash},sessions:{active:0},activity:{created:1},post:{sent:0},storage:{count:1}};
  const rows=[{roleWindow:'before',sample:measured}];
  for(const [role,route] of requests.values()){
    const denied=role==='viewer' && (/^\/(ops\/api|lab)\//.test(route)||route.endsWith('/search'));
    const auth=role==='anonymous' && (route==='/auth/whoami'||route.endsWith('/search'));
    const schema='media-server.ops.fixture.v1';
    const contract={eventPostPayloadChanged:false,opsOnly:true,viewerClientExposureAdded:false,ruleRegistryWritePerformed:false,
      externalDeliveryPerformed:false,operatorOutcomeMemoryPersistentWrite:false,
      autoActionApplied:false,autoLearningApplied:false,autoActionWritePerformed:false,manualApprovalRequired:true,
      eventRecordSchemaChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,
      wsMetadataSchemaChanged:false,sourceHealthWritePerformed:false,profileRegistryWritePerformed:false,
      draftOnly:true,stagedOnly:true,noAutoSave:true,noAutoApply:true,autoRuleApplied:false,autoProfileApplied:false,
      fullReplayEngineExecuted:false,credentialMaterialExposed:false,sourceUrlMaterialExposed:false,
      rawEvidenceMaterialExposed:false,debugMaterialExposed:false,providerMaterialExposed:false,
      releaseSafeEvidenceIntake:true,rawJsonExposed:false,sourceUrlExposed:false,
      boundedLocalBuffer:true,pageSessionOnly:true,persistentArchiveCreated:false,longrunSubstitute:false,
      thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false,
      runtimeVlmCallPerformed:false,cloudProviderApiCalled:false,manualSaveRequired:true};
    const digest={schema:'media-server.client.fixture.v1',viewerSafe:true,previewOnly:true,
      clientNoticeSent:false,actionExecutionPerformed:false};
    const body={role,authenticated:!auth,schema,ok:true,profiles:[],sourceCandidateReport:{},defaultOff:true,
      viewerSafeClientNoticePreview:true,viewerSafeClientNoticeBySiteViewGroup:true,clientNoticeDraftQueue:{contractOnly:true},
      reliabilityTimeline:[],events:{maintenanceDigest:digest,clientOperationsNotice:digest,clientActionNoticePreview:digest},
      ...(route==='/ops/api/events/reviews' && !denied && reviewInbox(contract)),
      memorySearch:{schema:'media-server.ops.incident-memory-search-view.v1',status:'ops-incident-memory-search',
        documentCount:3,modelProviderDependency:false,viewerClientExposureAdded:false,hits:[],hitCount:0,
        vlmSummaryCandidateReview:{schema:'media-server.ops.vlm-summary-candidate-review.v1',
          status:'ops-vlm-summary-candidate-review',opsOnly:true,sourceCandidateReport:null,
          contract:{eventRecordSchemaChanged:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,
            sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,viewerClientExposureAdded:false,
            runtimeVlmCallPerformed:false,cloudProviderApiCalled:false,autoRuleApplied:false}}}};
    if(role==='viewer' && ['/client/api/views/1/dashboard','/client/api/views/1/events'].includes(route))
      Object.assign(body,{ok:true,view:{viewId:'1',sourceId:'1',showDashboard:true,showEvents:true},
        health:{live:false},events:{...body.events,provided:true}});
    if(role==='viewer' && route==='/client/api/views')Object.assign(body,{status:'clientViews',
      views:['1','2'].map(viewId=>({viewId,sourceId:viewId,allowedOverlayModes:['raw','va-overlay'],
        showMetadataSummary:true,maxTiles:2,defaultRuleId:viewId==='1'?'12':'',allowedRuleIds:viewId==='1'?['12','13']:[]}))});
    if(role==='integrator' && route.endsWith('/search'))Object.assign(body,{
      schema:'media-server.integrator.scoped-event-search.v1',integratorOnly:true,publishedViewScoped:true});
    rows.push({roleWindow:'response',sample:{role,route,method:'GET',status:auth?401:denied?403:200,
      ...(role==='operator' && route==='/ops/rules' && {generatedId:{count:1,labels:1,hidden:true,generated:true}}),
      type:'application/json',bytes:53,sha256:hash,exposed:false,data:publicFields(body,"",2048),models:modelFields(route,body)}});
  }
  rows.push({roleWindow:'after',sample:structuredClone(measured)});
  return {rows,definitions};
}
test('incident detail and timeline use the complete first queue item before projection',()=>{
  const body=reviewInbox({}),workspace=body.unifiedResolutionWorkspace;
  const observe=()=>modelFields('/ops/api/events/reviews',body);
  observe();
  workspace.selectedDetail.privateNote='unexpected';
  assert.throws(observe,/different selected incident/);
  workspace.selectedDetail=structuredClone(workspace.resolutionQueue[0]);
  workspace.resolutionTimeline[0].aiReviewQuality.qualityScore++;
  assert.throws(observe,/different incident timeline/);
});

test('role log binds each incident projection to its own operation, source and state',()=>{
  const {rows,definitions}=roleLog();
  const edits={
    timelineGraph:m=>m.links.edges[0].reverse(),
    incidentBrief:m=>m.slots[2].reverse(),
    similarIncidents:m=>m.selected.groups[0].related[1].score++,
    memorySearch:m=>m.selected.vlmSummaryCandidateReview.contract.eventPostPayloadChanged=true,
    incidentTriageBoard:m=>m.selected.cards[2].priorityReasons=['default-watch'],
    incidentDecisionScorecard:m=>m.selected.scorecards[1].score++,
    operationalActionPack:m=>m.selected.items[1].actions.sourceHealthRecheck.sourceHealthWritePerformed=true,
    ruleWhatIfPreview:m=>m.selected.items[0].preview.autoRuleApplied=true,
    operatorOutcomeMemory:m=>m.selected.items[0].outcomeCounts.acceptedCount++,
    incidentActionReadinessQueue:m=>m.selected.items[1].followUps[2].externalDeliveryPerformed=true,
    approvalGatedRuleDraftReadiness:m=>m.selected.items[0].validationSummary.issues=['event-id-missing'],
    evidenceIntakeFieldReadiness:m=>m.selected.items[2].preconditions.pop(),
    runtimeEvidenceWindow:m=>m.selected.items[0].runtimeEvidencePacket.eventTimeMs++,
    unifiedResolutionWorkspace:m=>m.selected.resolutionQueue[0].resolutionState.status='resolved',
  };
  assert.deepEqual(new Set(incidentViews.values()),new Set(Object.keys(edits)));
  for(const [id,name] of incidentViews){
    const changed=structuredClone(rows);
    const {models,data}=changed.find(r=>r.sample.role==='operator' && r.sample.route==='/ops/api/events/reviews').sample;
    edits[name](models[name]??{selected:data.selected[name]});
    const bytes=Buffer.from(changed.map(r=>JSON.stringify(r)).join('\n'));
    assert.throws(()=>roleCoordinates('gates.log',digest(bytes),bytes,[definitions.find(d=>d.id===id)]),
      {name:'AssertionError'},id);
  }
  for(const change of [m=>m.selectedDetail.resolutionState.status='resolved',
    m=>m.selectedDetail.sourceReliability.warnings.push({excluded:true}),
    m=>m.selectedDetail.detailSections[1].status='resolved',
    m=>m.resolutionTimeline[0].timelineMarkers.reverse(),
    m=>m.resolutionTimeline[0].aiReviewQuality.qualityScore++,
    m=>{m.selectedDetail=m.resolutionQueue[1];m.resolutionTimeline=[m.selectedDetail];}]){
    const altered=structuredClone(rows);
    change(altered.find(r=>r.sample.role==='operator' && r.sample.route==='/ops/api/events/reviews')
      .sample.models.unifiedResolutionWorkspace.selected);
    const bytes=Buffer.from(altered.map(r=>JSON.stringify(r)).join('\n'));
    assert.throws(()=>roleCoordinates('gates.log',digest(bytes),bytes,definitions),/wrong selected resolution/);
  }
});

test('sealed shared gate lines retain per-role ownership and unchanged side effects',()=>{
  const {rows,definitions}=roleLog();
  const read=(entries,forced)=>{
    const bytes=Buffer.from(entries.map(r=>JSON.stringify(r)).join('\n'));
    return roleCoordinates('gates.log',forced??digest(bytes),bytes,definitions);
  };
  const result=read(rows);
  assert.equal(result.size,gateWindows.size);
  for(const page of ['events','dashboard']){
    const wrong=structuredClone(rows);
    wrong.find(r=>r.sample.role==='viewer' && r.sample.route==='/client/api/views/1/'+page).sample.data.selected.view.sourceId='2';
    assert.throws(()=>read(wrong),/wrong assigned view/);
  }
  for(const change of [views=>views.pop(),views=>views[1].sourceId='1',views=>views[0].allowedRuleIds.pop(),
    views=>views[1].allowedOverlayModes.push('private')]){
    const wrong=structuredClone(rows);
    change(wrong.find(row=>row.sample.role==='viewer' && row.sample.route==='/client/api/views').sample.data.selected.views);
    assert.throws(()=>read(wrong),/viewer scope or media options/);
  }
  for(const d of definitions)assert.equal(result.get(d.id).length,gateTargets(d).length+2);
  const denied=r=>r.sample.role==='viewer' && r.sample.status===403;
  for(const edit of [list=>list.splice(1,1),list=>list.splice(2,0,list[1]),list=>list.reverse(),
    list=>{list.find(denied).sample.status=200;},list=>{list.at(-1).sample.sessions.active++;},
    list=>{list[1].sample.exposed=true;},list=>{list[1].sample.role='forged';},
    list=>{list.find(r=>r.sample.role==='operator' && r.sample.route==='/ops/api/events/reviews').sample.models={};}]){
    const altered=structuredClone(rows);edit(altered);assert.throws(()=>read(altered));
  }
  assert.throws(()=>read(rows,hash));
  for(const generatedId of [undefined,{count:1,labels:1,hidden:false,generated:true},
    {count:1,labels:1,hidden:true,generated:false},{count:2,labels:1,hidden:true,generated:true}]){
    const altered=structuredClone(rows);
    altered.find(row=>row.sample.role==='operator' && row.sample.route==='/ops/rules').sample.generatedId=generatedId;
    assert.throws(()=>read(altered));
  }
  for(const edit of [x=>{delete x.similarIncidents;},x=>{x.similarIncidents.selected.groups[0].related[0].score=0;},
    x=>{x.operatorOutcomeMemory.selected.aggregateOutcomeCounts.notReviewedCount++;},
    x=>{x.approvalGatedRuleDraftReadiness.selected.readinessCounts.blocked++;},
    x=>{x.timelineGraph.selected.auditLinkage.separateFromEventPostPayload=false;},
    x=>{x.timelineGraph.selected.nodes[1].timeMs=12345;},
    x=>{x.similarIncidents.selected.groups[0].related[0].sourceId='999999';},
    x=>Object.assign(x.similarIncidents.selected.groups[0].related[0],{score:35,explanationTerms:['rule']}),
    x=>{x.similarIncidents.selected.groups[0].related[0].score=48;},
    x=>{x.similarIncidents.selected.groups[0].related[0].explanationTerms=['unobserved'];},
    x=>{x.unifiedResolutionWorkspace.selected.eventPostPayloadChanged=true;}]){
    const altered=structuredClone(rows);
    edit(altered.find(r=>r.sample.role==='operator' && r.sample.route==='/ops/api/events/reviews').sample.models);
    assert.throws(()=>read(altered));
  }
  const audited=structuredClone(rows);audited.at(-1).sample.auditCount++;assert.throws(()=>read(audited));
  const definition=definitions.find(f=>f.id==='UI-001');
  const checks=Object.fromEntries(['normal','error','boundary'].map(k=>[k,{observed:k}]));
  const uiObservations=Buffer.from(JSON.stringify({checks}));
  const receipt={commit:'a',tree:'b'},uiReceipt={...receipt,area:'actual-ui',id:definition.id,observations:{sha256:digest(uiObservations)}};
  const draft=attachMeasurementReferences({checks},definition,'stabilization',{sealed:{roles:result},uiObservations,uiReceipt,receipt});
  assert.equal(draft.checks.normal.supplements[0].observed,'normal');
  assert.deepEqual(draft.roleSources,result.get(definition.id));
  assert(!('result' in draft) && !('supplements' in checks.normal));
});

test('RULE-096 commits original UI and SRC-022 bytes before attaching stabilization conditions',()=>{
  const id='RULE-096',definition=registry.find(row=>row.id===id);
  const candidate={commit:'a'.repeat(40),tree:'b'.repeat(40)};
  const checks=prefix=>Object.fromEntries(['normal','error','boundary'].map(kind=>[kind,{observed:prefix+' '+kind}]));
  const encode=value=>Buffer.from(JSON.stringify(value)+'\n');
  const qualify=raw=>({sha256:digest(raw),checks:JSON.parse(raw).checks});
  // 독립적으로 봉인한 실제 UI 두 종류를 먼저 준비한다. 여기서는 원본의 직렬화만 재현한다.
  const ui=encode({checks:checks('rule UI')});
  const support=encode({checks:checks('source UI')});
  const uiReceipt={...candidate,id,area:'actual-ui',observations:{sha256:digest(ui)}};
  const stageChecks={normal:{observed:'role response',sources:[{file:'offline-gate.log',path:['normal']}]},
    error:{},boundary:{}};
  stageChecks.normal.supplements=[{id:'SRC-022',area:'actual-ui',kind:'boundary',observationsSha256:digest(support),
    observed:JSON.parse(support).checks.boundary.observed,reason:'비활성 소스와 View의 독립 경계를 대조한다.'}];
  const inputs={receipt:{...candidate,id,area:'stabilization'},uiReceipt,uiObservations:ui,
    sealed:{roles:new Map([[id,[{file:'offline-gate.log'}]]])}};
  const attachment=attachMeasurementReferences({checks:stageChecks},definition,'stabilization',inputs);
  for(const kind of ['error','boundary']){
    assert.equal(attachment.checks[kind].observed,JSON.parse(ui).checks[kind].observed);
    const substitute=structuredClone(stageChecks);
    substitute[kind].sources=stageChecks.normal.sources;
    assert.throws(()=>attachMeasurementReferences({checks:substitute},definition,'stabilization',inputs),
      /UI condition cannot use a substitute gate log/);
  }
  const stage=encode(attachment);
  const [stageKey,uiKey,supportKey]=[id+'/stabilization',id+'/actual-ui','SRC-022/actual-ui'];
  const qualified=new Map([[stageKey,qualify(stage)],[uiKey,qualify(ui)],[supportKey,qualify(support)]]);
  for(const [key,name,area,focused] of [[uiKey,id,'actual-ui',false],[supportKey,'SRC-022','actual-ui',true],
    [stageKey,id,'stabilization',false]]){
    Object.assign(qualified.get(key),{focused,receipt:{...candidate,id:name,area,binary:hash,sdk:hash,
      platform:focused?'darwin 27 arm64':'darwin-arm64',invocationId:key,cases:[{id:name,role:'operator'}]}});
  }
  verifyAvailabilityLinks(id,qualified);
  for(const [kind,check] of Object.entries(attachment.checks)){
    const [ownUi]=check.supplements.filter(link=>link.id===id && link.area==='actual-ui' && link.kind===kind);
    compareSupplement(ownUi,qualified);
  }

  for(const patch of [{commit:'f'.repeat(40)},{tree:'f'.repeat(40)},{id:'SRC-020'},{area:'stabilization'}]){
    assert.throws(()=>attachMeasurementReferences({checks:stageChecks},definition,'stabilization',
      {...inputs,uiReceipt:{...uiReceipt,...patch}}));
  }
  const trailingSpace=raw=>Buffer.concat([raw,Buffer.from(' ')]);
  assert.throws(()=>attachMeasurementReferences({checks:stageChecks},definition,'stabilization',
    {...inputs,uiObservations:trailingSpace(ui)}));
  for(const [key,original] of [[uiKey,ui],[supportKey,support]]){
    const changed=new Map(qualified).set(key,qualify(trailingSpace(original)));
    assert.throws(()=>verifyAvailabilityLinks(id,changed),/unqualified supplemental observations/);
    const unapproved=new Map(qualified);
    unapproved.delete(key);
    assert.throws(()=>verifyAvailabilityLinks(id,unapproved),/unqualified supplemental observations/);
  }
  for(const index of [0,1]){
    const links=attachment.checks.normal.supplements;
    const [link,other]=[links[index],links[1-index]];
    for(const broken of [[],[link,link],[{...link,id:'other'}],[{...link,kind:'error'}],[{...link,observed:'changed'}]]){
      const changed=structuredClone(attachment);
      changed.checks.normal.supplements=[other,...broken];
      assert.throws(()=>verifyAvailabilityLinks(id,new Map(qualified).set(stageKey,qualify(encode(changed)))));
    }
  }
});

function observation(id){
  const item=cases.get(id),role=item.accountRole,route=item.workflow.primaryControl.route,actionId=item.oracle.primaryActionId;
  const sample={files:{sources:null,views:null,analysis:null,events:null},media:{clips:null,snapshots:null},
    counters:Object.fromEntries(['activeSessions','resourceActiveSessions','activeAnalysisTaps','analysisTapCreatedCount',
      'sharedStreamSubscriberAddedCount','rtspEgressSessionCreatedCount','queueSize','enqueuedCount','sentCount','failedCount',
      'droppedCount'].map(key=>[key,0]))};
  const featureWindow={caseId:id,kind:uiWindows.get(id),role,origin:route,arrival:route,actionId,writes:[],
    before:{...sample,started:'1',ended:'2'},after:{...structuredClone(sample),started:'3',ended:'4'}};
  return {role,route,actionId,sha256:hash,traceSha256:hash,observed:{action:{actionId,correlationId:'c'},
    networkEntries:[],featureWindow,semanticReadback:{observation:{}}}};
}
function observeScreen(id, child, text, formControls=[]){
  const {dom}=exactRuntimeOracleFor(id);
  child.observed.semanticReadback.observation.actual={exactRuntimeOracle:{
    caseId:id,
    responses:[{fields:[],responseValues:{},sampleCount:1,sampleDigests:[hash],urlPath:child.route,method:'GET',
      status:200,bodyDigest:hash,measurement:{type:'text',length:100,pageIds:[]}}],
    dom:dom.map(contract=>{
      const actual={locationPath:child.route,count:1,visibleCount:1,text,formControls,windowControls:[],
        windowGeometry:[{bounds:[1,1,10,10],foreground:'black',background:'white'}]};
      return {selector:contract.selector,responseCount:1,displayed:[],terms:[],count:1,visibleCount:1,
        screen:screenMeasurement(actual,measureExactDomText(actual,contract.requiredTextTokens??[],
          contract.forbiddenTextTokens??[],contract.forbiddenMaterialTokens??[]))};
    }),
  }};
}
test('screen coordinates retain exact literal and structured observations for every registered selector',()=>{
  for(const [id,text] of [['UI-067','autoActionWritePerformed false'],['UI-093','device credential is required']]){
    const child=observation(id);
    observeScreen(id,child,text);
    verifyWindow(id,child);
    const dom=child.observed.semanticReadback.observation.actual.exactRuntimeOracle.dom;
    dom[0].screen.textChecks.sensitive.pop();
    assert.throws(()=>verifyWindow(id,child),/text checks/);
    observeScreen(id,child,text);
    child.observed.semanticReadback.observation.actual.exactRuntimeOracle.dom[0].selector='main';
    assert.throws(()=>verifyWindow(id,child),/selector differs/);
  }
  const child=observation('UI-093');
  observeScreen('UI-093',child,'credential: fixture-secret');
  assert.throws(()=>verifyWindow('UI-093',child),/text checks/);
  observeScreen('UI-093',child,'credential guidance',[{id:'fixture-credential',value:'fixture-secret'}]);
  assert.throws(()=>verifyWindow('UI-093',child),/text checks/);
  observeScreen('UI-093',child,'credential guidance',[{id:'fixture-credential',value:'masked'}]);
  verifyWindow('UI-093',child);
  assert.deepEqual(measureExactDomText({text:'literal-key exists'},[],['literal-key'],['literal-key']),
    {required:[],forbidden:[true],sensitive:[false]});
});
test('mutation requires one original request and response, the submitted control and persisted field',()=>{
  const id='RULE-069',child=observation(id),o=child.observed;
  const endpoint='/lab/analysis/rules/3920069';
  const input=cases.get(id).workflow.inputs.find(row=>row.kind==='reversible-fixture-record').actualValue;
  const record={id:input.id,analysis:{classes:['person']},
    scenario:{type:input.eventType,presetId:input.preset,cooldownMs:6000,restrictedZoneIds:input.restrictedZoneIds}};
  const owner={method:'PUT',url:'http://localhost'+endpoint,initiatorActionId:child.actionId,requestId:'r',correlationId:'c'};
  const fields={request:publicFields(record),response:publicFields({rule:record})};
  o.networkEntries.push({...owner,phase:'request-start'},{...owner,phase:'response',status:200,responseRequestObjectObserved:true,fields});
  o.featureWindow.writes.push({method:'PUT',path:endpoint,requestId:'r',correlationId:'c',status:200,...structuredClone(fields)});
  const controls=[
    ['#opsEventRuleModeSelect','scenario'],
    ['#opsEventRuleTypeSelect','intrusion-dwell'],
    ['#opsEventRulePresetSelect','custom'],
    ['#opsEventRuleCooldownInput',6000],
    ['#opsEventRuleRestrictedZonesInput','rule-069-zone'],
    ['#opsEventRuleClassChecks input[type="checkbox"][value="person"]',true],
  ].map(([selector,expected])=>({selector,expected,observed:typeof expected==='boolean'?expected:String(expected)}));
  const before={...record,scenario:{...record.scenario,cooldownMs:5000}};
  o.semanticReadback.observation.runtimeMutationReadback={schema:'media-server.v390-ui-runtime-mutation-readback.v1',
    method:'PUT',endpoint,fixtureId:input.id,observedPresent:true,changed:true,persistedMutationObserved:true,
    beforeSha256:hash,observedSha256:'8'.repeat(64),
    values:{input:publicFields(input),before:publicFields(before),readback:publicFields(record),controls}};
  verifyWindow(id,child);
  for(const edit of [x=>x.networkEntries.reverse(),x=>x.networkEntries.pop(),x=>x.networkEntries.push(x.networkEntries[0]),
    x=>{x.featureWindow.writes[0].response.selected={};},x=>{x.featureWindow.after.started='1';},
    x=>{x.semanticReadback.observation.runtimeMutationReadback.values.readback.selected.scenario.cooldownMs=0;},
    x=>{x.semanticReadback.observation.runtimeMutationReadback.values.controls[0].observed='0';}]){
    const altered=structuredClone(child);edit(altered.observed);assert.throws(()=>verifyWindow(id,altered));
  }
  const values=x=>x.semanticReadback.observation.runtimeMutationReadback.values;
  const cooldown=x=>values(x).controls.find(c=>c.selector==='#opsEventRuleCooldownInput');
  for(const [reason,edit] of [
    ['empty controls',x=>{values(x).controls=[];}],
    ['unrelated selector',x=>{cooldown(x).selector='#other-cooldown';}],
    ['paired control drift',x=>{Object.assign(cooldown(x),{expected:0,observed:'0'});}],
    ['paired network drift',x=>{
      for(const row of [x.networkEntries[1].fields,x.featureWindow.writes[0]]){
        row.request.selected.scenario.cooldownMs=0;
        row.response.selected.rule.scenario.cooldownMs=0;
      }
    }],
    ['paired omission',x=>{
      delete values(x).input.selected.cooldownMs;
      delete values(x).readback.selected.scenario.cooldownMs;
    }],
  ]){
    const altered=structuredClone(child);edit(altered.observed);
    assert.throws(()=>verifyWindow(id,altered),undefined,reason);
  }
});
function witnessedMutation(id,{request,response,readback,before,selection,controls=[],rendered,inputRecovery}){
  const child=observation(id),o=child.observed;
  const item=cases.get(id);
  const action=item.workflow.controlSequence.find(row=>row.actionId===child.actionId);
  const input=item.workflow.inputs.find(row=>row.inputId===action.inputId).actualValue;
  const {method}=action.endpoint,status=action.endpoint.allowedStatuses[0];
  const endpoint=action.endpoint.path.replace('{fixtureId}',input.id);
  const fields={request:mutationFields(id,request,endpoint,'request'),response:mutationFields(id,response,endpoint,'response')};
  const owner={method,url:'http://localhost'+endpoint,initiatorActionId:child.actionId,requestId:'r',correlationId:'c'};
  o.networkEntries.push({...owner,phase:'request-start'},{...owner,phase:'response',status,responseRequestObjectObserved:true,fields});
  o.featureWindow.writes.push({method,path:endpoint,requestId:'r',correlationId:'c',status,...structuredClone(fields)});
  o.semanticReadback.observation.runtimeMutationReadback={schema:'media-server.v390-ui-runtime-mutation-readback.v1',
    method,endpoint,fixtureId:input.id,observedPresent:readback!==null,changed:true,persistedMutationObserved:true,
    beforeSha256:hash,observedSha256:'8'.repeat(64),selection,rendered,inputRecovery,
    values:{input:publicFields(input),before:mutationFields(id,before,endpoint,'readback'),
      readback:mutationFields(id,readback,endpoint,'readback'),controls}};
  return child;
}
test('template edit needs its own presence baseline, selected type and condition through the saved record',()=>{
  const id='RULE-019',input=cases.get(id).workflow.inputs.find(row=>row.kind==='reversible-fixture-record').actualValue;
  const fields=registeredRuleForm('rule-event-save',input);
  assert.deepEqual(fields.map(f=>f.path),[null,'scenario.type','scenario.presetId','scenario.restrictedZoneIds']);
  const controls=fields.map(f=>({selector:f.selector,observed:String(f.value)}));
  controls.push({selector:'#opsEventRuleClassChecks input[type="checkbox"][value="person"]',observed:true});
  const before={id:'3920019',analysis:{classes:['person']},event:{type:'presence'}};
  const rule={...before,event:{type:'intrusion-dwell'},scenario:{type:'intrusion-dwell',
    enabled:true,presetId:'default',restrictedZoneIds:['rule-3920019-zone']}};
  const evidence={before,request:rule,response:{rule},readback:rule,controls};
  verifyWindow(id,witnessedMutation(id,evidence));
  const foreign={...rule,scenario:{...rule.scenario,restrictedZoneIds:['rule-054-zone']}};
  for(const patch of [{before:rule},{controls:controls.slice(-1)},{readback:before},{response:{rule:before}},
    {request:before,response:{rule:before},readback:before},{request:foreign,response:{rule:foreign},readback:foreign}]){
    assert.throws(()=>verifyWindow(id,witnessedMutation(id,{...evidence,...patch})));
  }
});
test('negative navigation retains /lab and four real operator responses and rendered states',()=>{
  const primary={navigation:{method:'GET',status:404,observedPath:'/lab',sameOrigin:true},
    after:{visible:true,text:'not found'}};
  const routes=['/lab/rules','/lab/import','/webrtc/test','/missing-product-ui-route'].map(path=>({
    path,screenRoute:path,accountRole:'operator',method:'GET',status:404,sameOrigin:true,
    redirected:false,contentType:'text/plain',bodySha256:mutationTextDigest('not found'),visible:true,
    text:'not found',interactive:0,requests:['GET '+path,'GET /auth/whoami']}));
  const consume=rows=>checkControlObservation('UI-018',rows,primary);
  consume(routes);
  assert.throws(()=>consume(routes.slice(0,3)));
  for(const patch of [{status:200},{accountRole:'viewer'},{redirected:true},{text:'login'},
    {interactive:1},{screenRoute:'/lab'},{bodySha256:hash},{requests:['POST /ops/api/']}]){
    const changed=structuredClone(routes);Object.assign(changed[2],patch);assert.throws(()=>consume(changed));
  }
  primary.navigation.status=200;assert.throws(()=>consume(routes));
});
test('anonymous setup and administrator invite creation are different role observations',()=>{
  const entry={path:'/invite/setup',accountRole:'anonymous',status:200,count:1,visible:true,
    selector:'[data-testid="auth-invite-setup-form"]',action:'/invite/setup',method:'post'};
  const submission={path:'/ops/users',accountRole:'admin',switched:true};
  const actual={submitted:true,authoritative:true,action:'/ops/api/invites',method:'POST',responseStatus:201,
    responseRequestId:'r',correlationId:'c',checks:{inviteCreatedStatus:true,responseTokenBound:true,
      issuedTokenRegistered:true,storeHasHashOnly:true,listIdentity:true,listRedacted:true,uiRedacted:true}};
  const primary={action:{correlationId:'c'},semanticReadback:{observation:{actual}}};
  const consume=data=>checkControlObservation('AUTH-033',data,primary);
  consume({entry,submission});
  assert.throws(()=>consume({entry:{...entry,accountRole:'admin'},submission}));
  assert.throws(()=>consume({entry,submission:{...submission,switched:false}}));
  actual.responseStatus=400;assert.throws(()=>consume({entry,submission}));
});
test('server rejection must match the actual readback and priority conflict must also be displayed',()=>{
  const check=(id,control,result,after)=>checkControlObservation(id,control,
    {after,semanticReadback:{observation:{rejectedActionReadback:result}}});
  const rejection={schema:'media-server.v390-ui-rejected-action-readback.v1',httpStatuses:[400],
    registryUnchanged:true,errorMatched:true};
  const viewer={...rejection,fixtureId:'9898',viewId:'94098',role:'viewer',allowlistUnchanged:true,
    responseSha256:mutationTextDigest('{"error":"allowed vaRule is required for va-rule mode"}'),
    sessionCreated:false,errorSha256:mutationTextDigest('allowed vaRule is required for va-rule mode')};
  const after={selector:'#opsRulesValidationList',visible:true,
    text:'view-rule-not-allowed PublishedView 허용 룰 목록에 9898가 없습니다.'};
  check('RULE-098',null,viewer,after);
  const {role,responseSha256,errorSha256,...missing}=viewer;
  assert.throws(()=>check('RULE-098',null,missing,after),/response differs/);
  for(const patch of [{errorMatched:false},{errorSha256:hash},{role:'operator'},{sessionCreated:true},{responseSha256:hash}]){
    assert.throws(()=>check('RULE-098',null,{...viewer,...patch},after));
  }
  const ruleIds=['9890','98902'];
  const conflict={...rejection,validRuleId:'9890',fixtureId:'3920100',rejectedRuleAbsent:true,priority:9890,
    responseSha256:mutationTextDigest('{"error":"vaRule priority conflicts with existing rule on same source"}'),
    runtimeProductResponseObserved:true,productErrors:['vaRule priority conflicts with existing rule on same source'],
    matrix:{viewId:'94100',ruleIds,rules:ruleIds.map((id,i)=>({id,priority:9890,enabled:true,
      source:mutationSourceWitness({kind:'file',file:i?'93102.mp4':'93100.mp4'})}))}};
  const issue={visible:true,kind:'priority-conflict',title:'PublishedView 94100의 룰 priority 9890가 중복됩니다.',
    detail:'중복 룰: 9890, 98902. 저장 전 우선순위를 분리하세요.'};
  check('RULE-100',issue,conflict);
  assert.throws(()=>check('RULE-100',null,conflict));
  assert.throws(()=>check('RULE-100',{...issue,visible:false},conflict));
  for(const edit of [r=>r.matrix.ruleIds.pop(),r=>r.matrix.rules[1].enabled=false,
    r=>r.matrix.rules[1].priority=0,r=>r.matrix.viewId='94101',r=>r.rejectedRuleAbsent=false]){
    const changed=structuredClone(conflict);edit(changed);assert.throws(()=>check('RULE-100',issue,changed));
  }
});
test('direction rejection and polygon clear must precede the saved Rule observation',async()=>{
  const source=fs.readFileSync('src/ingress/product_ui_page_scripts.cpp','utf8');
  const part=name=>{
    const start=source.indexOf('      function '+name+'(');
    assert(start>0);
    return source.slice(start,source.indexOf('\n      }',start)+8);
  };
  const id='RULE-074',fixtureId='3920074',selector='#opsEventRuleLineDirectionSelect';
  let direction='forward',ignore=false;
  const browser={
    snapshot:async s=>{assert.equal(s,selector);return {value:direction};},
    select:async(s,v)=>{assert.equal(s,selector);if(!ignore)direction=v;},
    confirmField:async(s,v)=>assert.equal(direction,v,'missing direction selection'),
    evaluate:async code=>structuredClone(runInNewContext(part('opsRulesValidateEventTemplatePayload')+'\n'+code,{
      opsRulesReadEventTemplateForm:()=>({id:fixtureId,event:{region:{direction}},
        scenario:{type:'wrong-direction',allowedDirection:direction}}),
      opsRulesIsLineEventType:t=>t==='wrong-direction',opsRulesAssertNumberRange(){},
    })),
  };
  const inputRecovery=await observeRuleInputRecovery(browser,id,fixtureId);
  assert.equal(direction,'forward');
  const rule={id:fixtureId,event:{type:'wrong-direction',region:{direction}},analysis:{classes:['person']},
    scenario:{enabled:true,type:'wrong-direction',presetId:'custom',allowedDirection:direction}};
  const fields={'#opsEventRuleModeSelect':'scenario','#opsEventRuleTypeSelect':'wrong-direction',[selector]:direction};
  const controls=Object.entries({...fields,'#opsEventRulePresetSelect':'custom',
    '#opsEventRuleClassChecks input[type="checkbox"][value="person"]':true}).map(([selector,observed])=>({selector,observed}));
  const rendered={detail:{id:fixtureId,visible:true,viewMode:true,saveComplete:true},
    list:{id:fixtureId,count:1,visible:true},fields};
  const verify=recovery=>verifyWindow(id,witnessedMutation(id,{request:rule,response:{rule},readback:rule,
    before:{id:fixtureId},controls,rendered,inputRecovery:recovery}));
  verify(inputRecovery);
  for(const key of ['invalid','restored']){
    const changed=structuredClone(inputRecovery);
    changed[key].reason=key==='invalid'?null:'wrong';
    assert.throws(()=>verify(changed),/wrong-direction rejection/);
  }
  assert.throws(()=>verify(undefined),/wrong-direction rejection/);
  ignore=true;
  await assert.rejects(observeRuleInputRecovery(browser,id,fixtureId),/missing direction selection/);
});

test('VA edit requires an explicit disable and the registered profile across request, response, readback and screen',async()=>{
  for(const id of ['RULE-008','RULE-011','RULE-012']){
    const input=cases.get(id).workflow.inputs.find(v=>v.kind==='reversible-fixture-record').actualValue;
    const source={kind:'file',file:'sample_h264.mp4'},profile='9101',name='REVIEW4 '+id;
    const points=(id==='RULE-012'?[[.1,.1],[.7,.1],[.7,.7],[.1,.7]]:[[0,0],[1,0],[1,1],[0,1]]).map(([x,y])=>({x,y}));
    const rule={id:input.id,enabled:id!=='RULE-008',name,source,analysis:{profileId:profile},
      templateStart:{ruleId:'9201'},event:{region:{type:'polygon',points}}};
    const fields={'#opsVaRuleProfileSelect':profile,'#opsVaRuleTemplateSeedSelect':'9201',
      '#opsVaRuleGeometryPointsInput':points.map(p=>p.x+','+p.y).join('\n')};
    if(id==='RULE-008')fields['#opsVaRuleEnabledInput']='false';
    const controls=Object.entries({...fields,'#opsVaRuleNameInput':name,'#opsVaRuleChannelSelect':'9001'})
      .map(([selector,observed])=>({selector,observed}));
    const evidence={request:rule,response:{vaRule:rule},readback:rule,before:{id:input.id,enabled:true},controls,
      selection:{sourceId:'9001',source:mutationSourceWitness(source)},
      rendered:{detail:{id:input.id,visible:true,viewMode:true,saveComplete:true},
        list:{id:input.id,count:1,visible:true},fields}};
    const verify=data=>verifyWindow(id,witnessedMutation(id,data));
    if(id==='RULE-012'){
      const selector='#opsVaRuleGeometryPointsInput';
      let value=fields[selector],skip=true;
      const browser={
        snapshot:async s=>{assert.equal(s,selector);return {value};},
        click:async s=>{assert.equal(s,'#opsVaRuleGeometryClearBtn');if(!skip)value='';},
        evaluate:async code=>code.includes('#opsVaRuleGeometryClearBtn') && value==='',
        fill:async(s,v)=>{assert.equal(s,selector);value=v;},confirmField:async(s,v)=>assert.equal(v,value),
      };
      await assert.rejects(observeRuleInputRecovery(browser,id,input.id),/no empty state/);
      skip=false;
      evidence.inputRecovery=await observeRuleInputRecovery(browser,id,input.id);
      assert.throws(()=>verify({...evidence,inputRecovery:undefined}),/polygon clear/);
      const bad=structuredClone(evidence);
      bad.inputRecovery.restored='0,0';
      assert.throws(()=>verify(bad),/polygon clear/);
    }
    verify(evidence);
    for(const altered of [undefined,id==='RULE-008'?true:'9999']){
      const copy=structuredClone(evidence);
      if(id==='RULE-008')copy.readback.enabled=altered;
      else copy.readback.analysis.profileId=altered;
      assert.throws(()=>verify(copy),/VA rule did not persist|VA rule profile differs/);
    }
    const bad=structuredClone(evidence);
    bad.rendered.fields['#opsVaRuleProfileSelect']='another';
    assert.throws(()=>verify(bad),/screen differs/);
    if(id==='RULE-011'){
      bad.controls.find(c=>c.selector==='#opsVaRuleProfileSelect').observed='9999';
      bad.request.analysis.profileId=bad.rendered.fields['#opsVaRuleProfileSelect']='9999';
      assert.throws(()=>verify(bad),/submitted rule control differs/);
    }
  }
});
test('VA save binds the selected channel to its authoritative locator and exact rule name without copying either value',()=>{
  const name='REVIEW4 RULE-004';
  const source={kind:'rtsp',url:'rtsp://fixture.invalid/private-input'};
  const rule={id:'3920004',name,source,analysis:{profileId:'3920003'},templateStart:{ruleId:'3920002'},
    event:{region:{type:'line',points:[{x:0.2,y:0.4},{x:0.8,y:0.7}]}}};
  const controls=Object.entries({NameInput:name,ChannelSelect:'9001',ProfileSelect:'3920003',TemplateSeedSelect:'3920002'})
    .map(([key,observed])=>({selector:'#opsVaRule'+key,observed}));
  const selection={sourceId:'9001',source:mutationSourceWitness({kind:'rtsp',rtspUrl:source.url})};
  const rendered={detail:{id:rule.id,visible:true,viewMode:true,saveComplete:true},
    list:{id:rule.id,count:1,visible:true},fields:{'#opsVaRuleProfileSelect':'3920003',
      '#opsVaRuleTemplateSeedSelect':'3920002','#opsVaRuleGeometryPointsInput':'0.2,0.4\n0.8,0.7'}};
  const evidence={request:rule,response:{vaRule:rule},readback:rule,before:null,selection,controls,rendered};
  const child=witnessedMutation('RULE-004',evidence);
  verifyWindow('RULE-004',child);
  assert(!JSON.stringify(child).includes('private-input'));
  assert(!JSON.stringify(mutationFields('RULE-004',rule,'/lab/analysis/va-rules/3920004','request')).includes(name));
  for(const edit of [
    {rendered:undefined},
    {selection:{...selection,sourceId:'9999'}},
    {request:{...rule,source:{...source,url:'rtsp://fixture.invalid/another'}}},
    {response:{vaRule:{...rule,name:'another'}}},
    {readback:{...rule,source:{...source,url:'rtsp://fixture.invalid/another'}}},
  ])assert.throws(()=>verifyWindow('RULE-004',witnessedMutation('RULE-004',{...evidence,...edit})));
  const extra=structuredClone(child),{networkEntries,featureWindow}=extra.observed;
  const primary=featureWindow.writes[0],start=networkEntries.find(e=>e.phase==='request-start');
  const end=networkEntries.find(e=>e.phase==='response');
  networkEntries.push({...start,requestId:'other-transaction'},{...end,requestId:'other-transaction'});
  featureWindow.writes.push({...primary,requestId:'other-transaction'});
  assert.throws(()=>verifyWindow('RULE-004',extra),/repeated primary write|unexpected write outside registered mutation/);
});
test('auth create ties the chosen fixture view, actual account and granted scopes across the three product boundaries',()=>{
  const username='auth-018-review4-fixture',displayName='REVIEW4 AUTH-018 fixture',viewId='9001';
  const user={username,displayName,role:'viewer',enabled:true,scopes:fixtureViewerScopes(viewId)};
  const request={...user,viewId,password:'fixture-secret',confirmPassword:'fixture-secret'};
  const selection={username:mutationTextDigest(username),displayName:mutationTextDigest(displayName),role:'viewer',viewId};
  const evidence={request,response:{user},readback:user,before:null,selection};
  const child=witnessedMutation('AUTH-018',evidence);
  verifyWindow('AUTH-018',child);
  assert(!JSON.stringify(child).includes('fixture-secret'));
  assert(!JSON.stringify(child.observed.featureWindow.writes).includes(username));
  const foreign={...user,scopes:fixtureViewerScopes('9002')};
  for(const edit of [{selection:{...selection,viewId:'9002'}},{request:{...request,viewId:'9002'}},
    {response:{user:foreign},readback:foreign},{readback:{...user,username:'another'}}]){
    assert.throws(()=>verifyWindow('AUTH-018',witnessedMutation('AUTH-018',{...evidence,...edit})));
  }
});
test('account edit observes role, explicit scope and enabled change from the fixture viewer through list readback',()=>{
  const username='auth-019-review4-fixture',displayName='REVIEW4 AUTH-019 fixture updated';
  const before={username,displayName:username,role:'viewer',scopes:fixtureViewerScopes('9001'),enabled:true};
  const updated={username,displayName,role:'operator',scopes:['ops:read'],enabled:false};
  const selection={...updated,username:mutationTextDigest(username),displayName:mutationTextDigest(displayName)};
  const evidence={request:updated,response:{user:updated},readback:updated,before,selection};
  verifyWindow('AUTH-019',witnessedMutation('AUTH-019',evidence));
  const nameOnly={...before,displayName};
  for(const edit of [
    {selection:{...selection,enabled:true}}, {before:updated},
    {request:nameOnly,response:{user:nameOnly},readback:nameOnly},
    {request:{...updated,scopes:[]},response:{user:{...updated,scopes:[]}}},
    {readback:{...updated,scopes:['ops:read','source:write']}},
  ])assert.throws(()=>verifyWindow('AUTH-019',witnessedMutation('AUTH-019',{...evidence,...edit})));
});
test('draft link and source intake need the original action on the same candidate in a separate run',()=>{
  for(const id of ['RULE-104','SRC-032']){
    const child=observation(id),o=child.observed;
    if(id==='RULE-104'){
      const href='/ops/rules?draftEventId=1';
      o.before={visible:true,href};
      Object.assign(o.action,{controlSelector:'[data-approval-gated-rule-draft-route]',executedKind:'click'});
      Object.assign(o.featureWindow,{link:{href,eventId:'1'},arrival:'/ops/rules',
        panel:{visible:true,selector:'[data-testid="ops-rules-page"]',count:1}});
      o.semanticReadback.observation.exactRuntimeReadback={route:href,eventId:'1',approvalState:'approval-required',
        noAutoApply:true,noAutoSave:true,ruleWrite:false,profileWrite:false,replay:false};
    }else observeScreen(id,child,'ready');
    const receipt={commit:'a',tree:'b',configuration:hash,binary:hash,sdk:hash,platform:'darwin 27.2.0 arm64',invocationId:'another'};
    const collection={...receipt,id:'original',platform:'darwin-arm64',children:new Map([[id,child]])};
    assert.throws(()=>intakePrimary(id,collection,{...receipt,binary:'8'.repeat(64)}),'different valid product binary');
    assert.throws(()=>intakePrimary(id,undefined,receipt));
    const otherSdk=intakePrimary(id,collection,{...receipt,sdk:'9'.repeat(64)});
    assert.equal(otherSdk.sdk,collection.sdk);
    assert.equal(otherSdk.supportingRun.sdk,'9'.repeat(64));
    const coord=intakePrimary(id,collection,receipt);
    assert.deepEqual(coord.action,primaryCoordinate(collection.children,{id,role:child.role,route:child.route},['featureWindow']));
    for(const key of ['commit','tree','binary','sdk','platform','invocationId'])
      assert.throws(()=>intakePrimary(id,collection,{...receipt,[key]:'original'}));
    const def=registry.find(d=>d.id===id);
    assert.deepEqual(attachMeasurementReferences({},def,'actual-ui',{collection,receipt}),{primary:coord});
    assert.throws(()=>attachMeasurementReferences({primary:{id:'foreign'}},def,'actual-ui',{collection,receipt}));
    if(id==='SRC-032'){
      const absent=structuredClone(collection);
      delete absent.children.get(id).observed.semanticReadback.observation.actual.exactRuntimeOracle.dom[0].screen;
      assert.throws(()=>intakePrimary(id,absent,receipt));
    }
    o.featureWindow.after.counters.sentCount++;
    assert.throws(()=>intakePrimary(id,collection,receipt));
  }
});
test('form submission and persisted fixture attempt cannot be replaced by the row test',()=>{
  const item={deliveryId:'a',eventId:'e',status:'delivered',transport:'fixture',externalDeliveryPerformed:false,
    retryPolicy:{bounded:true,backoffMs:750,maxAttempts:2}};
  const value={control:'#alertDeliveryTest',selected:'a',submitted:{deliveryId:'a'},status:200,changed:false,
    image:{geometry:{visible:true,text:true}},returned:[item],stored:[item,item,{...item,dryRun:true,transport:'dry-run'}]};
  verifyIntegrationForm(value,'a');
  for(const altered of [{control:'[data-alert-delivery-test]'},{selected:'b'},{stored:[item]},{changed:true}])
    assert.throws(()=>verifyIntegrationForm({...value,...altered},'a'));
});

test('reviewer recomputes wide frame collisions and checks narrow text overflow',async()=>{
  const {checkWorkspace}=await import('./shell_browser.mjs');
  const row=(kind,box)=>({kind,box,parents:[],color:'black',background:'white',font:'16px',width:40,content:40});
  const sample={route:'/ops/home',width:1180,height:900,viewport:1180,documentWidth:1180,theme:'dark',
    rows:[row('nav',[0,0,1100,40]),row('form',[0,50,200,120]),row('button',[20,70,60,100])],
    tokens:{text:[12,12,12,255],bg:[245,245,245,255],warning:[80,40,10,255],'warning-bg':[255,249,200,255],
      danger:[160,30,40,255],'danger-bg':[255,230,230,255],info:[0,0,140,255],'info-bg':[220,220,255,255],
      'primary-weak-text':[10,70,80,255],'primary-weak-bg':[210,230,230,255]},collisions:[]};
  const status={...row('status',[8,120,100,144]),state:'warning',weight:'600',hasText:true,
    paint:{ink:[80,40,10,255],layers:[[255,249,200,255]]}};
  status.paint.badge='badge';
  status.paint.local={warning:sample.tokens.warning,'warning-bg':sample.tokens['warning-bg']};
  sample.rows.push(status);
  const check=()=>checkWorkspace(sample,'/ops/home',sample.width,'dark');
  check();
  const chip={...status,state:'primary-weak-text',paint:{badge:'chip',ink:sample.tokens['primary-weak-text'],
    layers:[[218,241,230,255]],local:{'primary-weak-text':sample.tokens['primary-weak-text'],'--accent-soft':[218,241,230,255]}}};
  const client={...sample,route:'/client/live',rows:[...sample.rows.slice(0,-1),chip]};
  checkWorkspace(client,client.route,client.width,client.theme);
  chip.paint.local['--accent-soft']=sample.tokens['primary-weak-bg'];
  assert.throws(()=>checkWorkspace(client,client.route,client.width,client.theme));
  checkWorkspace(client,client.route,client.width,client.theme,false);
  for(const change of [{tokens:{}},
    {rows:[...sample.rows.slice(0,-1),{...status,paint:{...status.paint,local:{...status.paint.local,warning:sample.tokens.danger}}}]},
    {rows:[...sample.rows.slice(0,-1),{...status,state:'danger'}]},
    {rows:[...sample.rows.slice(0,-1),{...status,state:'message',paint:{ink:sample.tokens.bg,layers:[sample.tokens.bg]}}]}])
    assert.throws(()=>checkWorkspace({...sample,...change},sample.route,sample.width,sample.theme));
  sample.rows[1].box[1]=30;
  assert.throws(check);
  sample.collisions=[{i:0,j:1,x:200,y:10}];
  assert.throws(check,/overlap/);
  sample.rows[1].box[1]=50;
  sample.rows[0].box[2]=300;
  sample.width=sample.viewport=sample.documentWidth=320;
  sample.collisions=[];
  check();
  sample.rows[2].content=60;
  assert.throws(check,/overflow/);
});

test('VA deletion removes the seeded view reference and rejects a fresh viewer session',async()=>{
  const {prepareRuleView,observeDetachedRule}=await import('../../scripts/internal/v390_ui_case_runtime.mjs');
  const id='RULE-006',key=cases.get(id).workflow.inputs.find(x=>x.kind==='reversible-fixture-record').actualValue.id;
  const owned=[],calls=[],db={sources:[],views:[]};
  const transport=async(method,url,payload,role,status)=>{
    calls.push([method,url,role,status]);
    if(role==='viewer'){
      assert.deepEqual([method,url,status,payload],['POST','/client/api/views/'+key+'/webrtc/session',400,
        {ruleId:key,overlayMode:'va-rule'}]);
      return {status:400,json:{error:'allowed vaRule is required for va-rule mode'}};
    }
    assert.equal(role,'operator');
    const name=url.split('/').at(-1);
    if(method==='GET')return {json:{[name]:structuredClone(db[name])}};
    assert.equal(method,'POST');assert.equal(status,201);
    db[name].push(structuredClone(payload));
    return {json:{[name.slice(0,-1)]:payload}};
  };
  const start=await prepareRuleView(key,transport,path=>owned.push(path));
  assert.deepEqual(owned,['/ops/api/sources/'+key,'/ops/api/views/'+key]);
  await assert.rejects(prepareRuleView(key,transport,()=>assert.fail()),/foreign rule deletion fixture/);
  const child=witnessedMutation(id,{request:null,response:{deleted:key},before:{id:key},readback:null});
  const o=child.observed,url='/ops/api/views/'+key,view=db.views[0];
  Object.assign(view,{allowedRuleIds:[],defaultRuleId:''});
  const fields={request:mutationFields(id,view,url,'request'),response:mutationFields(id,{view},url,'response')};
  const owner={method:'PUT',url:'http://localhost'+url,initiatorActionId:child.actionId,requestId:'view',correlationId:'c'};
  o.networkEntries.push({...owner,phase:'request-start'},{...owner,phase:'response',status:200,responseRequestObjectObserved:true,fields});
  o.featureWindow.writes.push({method:'PUT',path:url,requestId:'view',correlationId:'c',status:200,...structuredClone(fields)});
  const readback=c=>c.observed.semanticReadback.observation.runtimeMutationReadback;
  readback(child).detachment=await observeDetachedRule(key,start,transport);
  assert.deepEqual(calls.slice(-3).map(r=>r[2]),['operator','viewer','operator']);
  verifyWindow(id,child);
  for(const [edit,reason] of [
    [x=>x.observed.featureWindow.writes.reverse(),/request order/],
    [x=>readback(x).detachment.before.allowedRuleIds=[],/original VA/],
    [x=>readback(x).detachment.after.allowedRuleIds=[key],/VA reference/],
    [x=>readback(x).detachment.returned.defaultRuleId=key,/VA reference/],
    [x=>readback(x).detachment.denial.role='operator',/session denial/],
    [x=>readback(x).detachment.denial.created=true,/session denial/],
    [x=>readback(x).detachment.denial.reason='scope required',/session denial/],
  ]){
    const altered=structuredClone(child);edit(altered);assert.throws(()=>verifyWindow(id,altered),reason);
  }
});

test('partially hidden event rows retain their seeded owner and side-effect boundary',()=>{
  const path='operationalActionPack.items';
  const body={operationalActionPack:{items:[{sourceId:'9001',note:'private',actions:{
    alertDryRunRoute:{externalDeliveryPerformed:false},sourceHealthRecheck:{sourceId:'9001',dryRunOnly:true}}}]}};
  const project=b=>assertionFields(b,[{path}])[0];
  assert(project(body).omitted>0);
  verifyRetainedEventFields(project(body),bodyMeasurement(body));
  for(const [change,reason] of [[row=>row.sourceId='2',/wrong event source/],
    [row=>row.actions.alertDryRunRoute.externalDeliveryPerformed=true,/forbidden event effect/],
    [row=>row.actions.sourceHealthRecheck.sourceId='3',/unrelated nested/],
    [row=>row.actions.sourceHealthRecheck.dryRunOnly=false,/missing event constraint/]]){
    const copy=structuredClone(body);change(copy.operationalActionPack.items[0]);
    assert.throws(()=>verifyRetainedEventFields(project(copy),bodyMeasurement(copy)),reason);
  }
});
test('the assigned viewer response, URL and measured fields refer to one view',()=>{
  const read=viewId=>{
    const body={ok:true,view:{viewId,sourceId:'9001',showDashboard:true,showEvents:true,showMetadataSummary:true},
      events:{provided:true,storageEnabled:true}};
    return {urlPath:'/client/api/views/'+viewId+'/events',responseValues:publicFields(body),measurement:bodyMeasurement(body)};
  };
  const original=read('9001');
  verifyViewerProjection(original);
  assert.throws(()=>verifyViewerProjection(read('9999')),/wrong assigned viewer request/);
  original.measurement=read('9999').measurement;
  assert.throws(()=>verifyViewerProjection(original),/wrong measured viewer field/);
});

test('summary figures follow the event fixture even when text was withheld',()=>{
  const checks=[
    ['evidenceQuality',{eventFramePresent:true,encodedClipPresent:true,evidenceManifestPresent:false,
      frameBundlePresent:false,bboxCropPresent:false,vlmEvidenceRefsPresent:false,completenessScore:40,
      confidenceScore:60,opsOnly:true,fullReplayEngineExecuted:false}],
    ['aiReviewQuality',{reviewStatus:'reviewing',opsOnly:true,runtimeProviderCallPerformed:false,
      correctedFeatureLabelPresent:false,reanalysisRequested:false,qualityScore:35}],
    ['actionReadinessChecklist',{ruleDraftReady:false,ruleDraftCreated:false,evidenceBundleReady:false,
      notificationReady:false,notificationDryRunRequired:true,notificationSent:false,autoActionApplied:false,
      externalDeliveryPerformed:false,manualApprovalRequired:true,autoActionWritePerformed:false}],
    ['operatorRecheckRecoveryQueue',{sourceId:'9001',failedOnlyRecheck:true,operatorNoteLinked:true,
      retryCandidateAvailable:true,operatorNotePresent:true,recoveryQueueReadModelCreated:true,persistentRecoveryQueueCreated:false}],
  ];
  for(const [name,expected] of checks){
    const path='unifiedResolutionWorkspace.resolutionQueue[].'+name;
    function read(value){
      const body={unifiedResolutionWorkspace:{resolutionQueue:[{[name]:{...value,note:'private'}}]}};
      const field=assertionFields(body,[{path}])[0];
      assert(field.omitted>0);
      verifyRetainedEventFields(field,bodyMeasurement(body));
    }
    read(expected);
    for(const [key,value] of Object.entries(expected)){
      const changed={...expected,[key]:typeof value==='boolean'?!value:typeof value==='number'?value+1:'other'};
      assert.throws(()=>read(changed),/seeded|missing|wrong|forbidden|unrelated/);
      delete changed[key];
      assert.throws(()=>read(changed),/seeded|missing|wrong|forbidden|unrelated/);
    }
  }
});

test('masked selection keeps the original owner, sequence and sampled times',()=>{
  const item=t=>({sourceId:'9001',note:'private',runtimeEvidencePacket:{eventTimeMs:t,windowStartMs:t-15000,
    windowEndMs:t+15000,eventWindowMs:15000,boundedLocalBuffer:true}});
  const path='runtimeEvidenceWindow.items';
  const body={runtimeEvidenceWindow:{items:[item(21000),item(40000)]},other:{eventTimeMs:52000}};
  const sample={measurement:bodyMeasurement(body),fields:assertionFields(body,[{path}])};
  const read=items=>verifyMeasuredSelection({...sample,fields:assertionFields({runtimeEvidenceWindow:{items}},[{path}])});
  verifyMeasuredSelection(sample);
  for(const key of ['scenarioPhase','note','token']){
    const extra=structuredClone(sample);
    extra.fields[0].selected[0][0][key]='absent';
    assert.throws(()=>verifyMeasuredSelection(extra),/outside measured projection/);
  }
  read([item(40000)]);
  for(const items of [[item(52000)],[item(40000),item(21000)],[item(21000),item(21000)],
    [item(21000+86400000),item(40000+86400000)]])assert.throws(()=>read(items),/selected field differs/);
  const changed=structuredClone(sample);
  changed.measurement.fields.find(r=>r.key==='boundedLocalBuffer').value=false;
  assert.throws(()=>verifyMeasuredSelection(changed),/selected field differs/);
});

test('body prefix distinguishes paths, row boundaries and numeric leaves',()=>{
  const path='runtimeEvidenceWindow.items';
  const item=n=>({sourceId:'9001',runtimeEvidencePacket:{eventTimeMs:n,windowStartMs:n-15000,
    windowEndMs:n+15000,eventWindowMs:15000,boundedLocalBuffer:true}});
  const rows=Array.from({length:70},(_,i)=>item(21000+i*100));
  const body=items=>({runtimeEvidenceWindow:{items}});
  const read=(source,selection,leaf=path)=>verifyMeasuredSelection({
    measurement:bodyMeasurement(source),fields:assertionFields(body(selection),[{path:leaf}])});
  const two=rows.slice(0,2),mixed=structuredClone(two[0]);
  mixed.runtimeEvidencePacket.windowStartMs=two[1].runtimeEvidencePacket.windowStartMs;
  const padding=Array.from({length:400},(_,count)=>({count}));
  const history={items:[two[0]]};
  for(const n of [63,64,65,70])read(body(rows.slice(0,n)),[rows[n-1]]);
  const malformed=structuredClone(rows[63]);malformed.runtimeEvidencePacket.eventTimeMs++;
  assert.throws(()=>read(body(rows.slice(0,64)),[malformed]),/selected field differs/);
  read({history,padding,...body([two[1]])},[two[1]]);
  assert.throws(()=>read(body(two),[mixed]),/selected field differs/);
  assert.throws(()=>read({history,...body([two[1]])},[two[0]]),/selected field differs/);
  assert.throws(()=>read({...body([two[0]]),padding},[two[0],two[0]]),/wrong selected row count/);
  read(body([{qualityScore:35}]),[{qualityScore:35}],path+'[].qualityScore');
  assert.throws(()=>read(body([{qualityScore:35}]),[{qualityScore:36}],path+'[].qualityScore'),/selected scalar/);
});

test('retained prefix validates whole selections and nested fields on both sides of the cap',()=>{
  for(const legacy of [true,false])for(const n of [19,20,21,24,26,32,65,70]){
    const body={records:Array.from({length:n},(_,index)=>({eventTimeMs:100+index,
      vlmReview:{observationPresent:index%2===0},items:[{qualityScore:index}],
      ...Object.fromEntries(Array.from({length:16},(_,i)=>['counter'+i,i]))}))};
    const measurement=bodyMeasurement(body);
    if(legacy)for(const item of measurement.fields)delete item.at;
    const read=value=>verifyMeasuredSelection({measurement,fields:assertionFields(value,
      [{path:'records'},{path:'records[].vlmReview.observationPresent'},{path:'records[].items[].qualityScore'}])});
    read(body);
    const pair=structuredClone(body);
    [pair.records[0],pair.records[1]]=[pair.records[1],pair.records[0]];
    assert.throws(()=>read(pair),/selected field differs/);
    const altered=structuredClone(body);
    altered.records[0].eventTimeMs++;
    assert.throws(()=>read(altered),/selected field differs/);
    const leaf=assertionFields(body,[{path:'records[].vlmReview.observationPresent'}]);
    leaf[0].selected[0]=false;
    assert.throws(()=>verifyMeasuredSelection({measurement,fields:leaf}),/selected scalar/);
  }
});

test('flattened assertions retain the first selected row at the independent 32-value limit',()=>{
  const path='records[].vlmReview.observationPresent';
  for(const legacy of [true,false])for(const count of [31,32,33,40,70]){
    const records=Array.from({length:count},(_,i)=>({vlmReview:{observationPresent:i===0}}));
    const measurement=bodyMeasurement({records});
    if(legacy)for(const item of measurement.fields)delete item.at;
    for(const target of [path,'records[].vlmReview']){
      const read=rows=>verifyMeasuredSelection({measurement,fields:assertionFields({records:rows},[{path:target}])});
      read(records);
      const changed=structuredClone(records);
      changed[0].vlmReview.observationPresent=false;
      assert.throws(()=>read(changed),/selected (scalar|field) differs/);
      if(target===path)for(const replacement of [null,{excluded:true},[],0,'false']){
        const fields=assertionFields({records},[{path}]);
        fields[0].selected[2]=replacement;
        const replay=()=>verifyMeasuredSelection({measurement,fields});
        const reason=replacement==='false'?/selected field outside measured projection/:/selected scalar differs/;
        assert.throws(replay,reason);
        fields[0].selected.fill(replacement);
        assert.throws(replay,reason);
      }
    }
  }
  const rows={records:[{sourceId:'9001'},{status:'open'},{status:'closed'}]};
  const measurement=bodyMeasurement(rows),fields=assertionFields(rows,[{path:'records'}]);
  for(const item of measurement.fields)delete item.at;
  delete fields[0].rowCount;
  verifyMeasuredSelection({measurement,fields});
});

test('sibling readiness counts preserve their own path independent of object order',()=>{
  const path='incidentActionReadinessQueue.readinessCounts.notRun';
  const body={evidenceIntakeFieldReadiness:{readinessCounts:{notRun:7}},
    incidentActionReadinessQueue:{readinessCounts:{notRun:1}}};
  for(const legacy of [false,true]){
    const measurement=bodyMeasurement(body),fields=assertionFields(body,[{path}]);
    if(legacy)for(const f of measurement.fields)delete f.at;
    const read=()=>verifyMeasuredSelection({measurement,fields});
    read();
    fields[0].selected[0]=8;
    assert.throws(read,/selected scalar differs/);
    fields[0].selected[0]=7;
    if(!legacy)assert.throws(read,/selected scalar differs/);
  }
});

test('review models retain ordered timeline endpoints and the four brief slots without clear text',()=>{
  const route='/ops/api/events/reviews';
  const body={records:[],timelineGraph:{nodes:[{id:'evt:a',stage:'source-state'}],
    edges:[{from:'evt:a',to:'evt:b',label:'next'}]},incidentBrief:{briefs:[{}]}};
  const slots=['action','object','context','environment'];
  for(const key of slots)body.incidentBrief.briefs[0][key+'Slot']={key,value:key+' private',evidence:key+' basis'};
  const observed=modelFields(route,body);
  assert.deepEqual(observed.timelineGraph.links,{nodes:[['evt:a','source-state'].map(mutationTextDigest)],
    edges:[['evt:a','evt:b','next'].map(mutationTextDigest)]});
  assert.deepEqual(observed.incidentBrief.slots,[slots.map(k=>[k,k+' private',k+' basis'].map(mutationTextDigest))]);
  assert(!JSON.stringify(observed).includes(' private'));
  delete body.incidentBrief.briefs[0].objectSlot;
  assert.deepEqual(modelFields(route,body).incidentBrief.slots[0][1],[null,null,null]);
});

// 실제 렌더러에 넘기는 제품 응답과 페이지에 렌더된 노드에 서로 다른 변경을 주입한다.
import {responseDerivedDomProjectionContractFor} from '../../scripts/internal/v390_ui_exact_event_oracle_evaluator.mjs';

test('resolution queue rejects a mutually consistent but unseeded response and display',()=>{
  const id='EVT-064';
  const contract=responseDerivedDomProjectionContractFor({caseId:id,operator:'queue-fields-equal-response',target:'status/reason'});
  const field=value=>{
    const hash=mutationTextDigest(JSON.stringify([value]));
    return {rawObservedValueCount:1,observedValueCount:1,rawObservedValueDigest:hash,observedValueDigest:hash};
  };
  const read=fields=>verifyEventProjection({fieldEvidence:fields},contract,'two-resolution-states','event-id',id,[]);
  const original=[field('triaged'),field('unreviewed')];
  read(original);
  for(const i of [0,1]){
    const changed=structuredClone(original);
    changed[i].rawObservedValueDigest=field('different').rawObservedValueDigest;
    assert.throws(()=>read(changed),/raw DOM value/);
    changed[i]=field('different');
    assert.throws(()=>read(changed),/unexpected seeded field/);
  }
  assert.throws(()=>read(original.slice(1)),/missing event projection field/);
});

function resolutionFixture(id){
  const eventId=id.toLowerCase()+'-review4-fixture';
  const schema=name=>'media-server.ops.v320-'+name+'.v1';
  const event={eventId},resolution={status:'open',reason:'unreviewed'};
  const suffix=['ai-review-quality','operator-resolution-flow','action-readiness-checklist'];
  const auditActions=['event-review-update','incident-action-update','resolution-state-update','operator-resolution-flow-update'];
  const savedViewMatches=['open-resolution','source-recheck','review-required'];
  const detail={eventId,sourceId:'9001',queueStatus:'needs-resolution',resolutionState:resolution,
    resolutionSearchMetrics:{savedViewMatches},
    detailSections:['event','review','resolution','evidence-quality','source-reliability','incident-source-correlation',
      'operator-recheck-recovery-queue','incident-command-handoff',...suffix].map(key=>({key})),
    timelineMarkers:['event-record','review-state','resolution-state','evidence-quality','source-reliability',
      ...suffix].map((key,i)=>({key,status:['recorded','new','open','low','offline','uncertain','triage-lane','needs-evidence-bundle'][i]})),
    evidenceQuality:{schema:schema('evidence-quality'),evidenceCompleteness:'missing',evidenceConfidence:'low',
      replayCoverage:'missing',replayCoverageHint:'no event evidence reference is available',
      fullReplayEngineExecuted:false,rawEvidenceMaterialExposed:false},
    sourceReliability:{schema:schema('source-reliability-context'),sourceHealthStatus:'offline',recentFailureContext:'offline:no-subscriber',
      operatorRecheckRoute:'/ops/api/source-health',operatorRecheckHint:'run source health recheck and inspect /ops/sources before final closure',
      sourceRegistryWritePerformed:false},
    aiReviewQuality:{schema:schema('ai-review-quality-context'),correctionReviewSignal:'evidence-uncertain',
      uncertaintyReason:'low-evidence-confidence',qualityBadge:'uncertain',runtimeProviderCallPerformed:false},
    operatorResolutionFlow:{schema:schema('operator-resolution-flow'),assignmentTarget:'operator-triage',operatorNotePresent:false,
      resolutionNotePresent:false,closeActionAvailable:true,reopenActionAvailable:false,auditTrailRequired:true,auditActions}};
  const savedViews=['open-resolution','ready-for-approval','source-recheck','review-required'].map((id,i)=>({
    id,label:['Open resolutions','Ready for approval','Source recheck','Review required'][i]}));
  const counters={matchedQueueCount:1,readyForApprovalCount:0,blockedActionCount:1,sourceRecheckCount:1,reviewRequiredCount:1};
  const metrics={schema:schema('resolution-search-metrics'),activeResolutionFilters:{queryApplied:false,includeArchives:false,limit:'25'},
    savedViews,savedViewsPersisted:false,savedViewWritePerformed:false,operationsMetricSummary:{...counters,metricWritePerformed:false}};
  const records=[{event,review:{resolution}}];
  const inbox={records,unifiedResolutionWorkspace:{schema:schema('unified-events-workspace'),status:'ops-v320-unified-events-workspace',
    opsOnly:true,viewerClientExposureAdded:false,sourceUrlExposed:false,rawJsonExposed:false,debugMaterialExposed:false,
    selectedDetail:detail,resolutionQueue:[detail],resolutionTimeline:[detail],resolutionSearchMetricsSummary:metrics}};
  const page={state:'ready',reviewError:false,reviews:structuredClone(records)};
  function node(innerText,attrs={},nodes={}){
    return {innerText,attrs,nodes,classList:{contains:k=>k==='is-active'},
      getBoundingClientRect:()=>({width:20,height:10}),getAttribute:k=>attrs[k],querySelectorAll:k=>nodes[k]??[]};
  }
  const owner={'data-event-semantic-event-id':eventId};
  const card=node('queue',{...owner,'data-v320-resolution-event':eventId,'data-event-semantic-status':'open',
    'data-event-semantic-reason':'unreviewed'},{'.table-cell-main span':[node(eventId+' · 9001')],
    '.badge-row .chip':['needs-resolution','open','unreviewed'].map(x=>node(x))});
  const selected=node('detail',{...owner,'data-v320-resolution-detail':eventId},{
    ':scope > .table-cell-main strong':[node(eventId)],
    '[data-v320-resolution-detail-section]':detail.detailSections.map(({key})=>node(key,{'data-v320-resolution-detail-section':key}))});
  const root=node('events',{},{
    '#opsV320ResolutionQueue [data-v320-resolution-event]':[card],
    '#opsV320ResolutionDetail [data-v320-resolution-detail]':[selected],
    '#opsV320ResolutionTimeline [data-v320-resolution-timeline-marker]':detail.timelineMarkers.map(({key,status})=>
      node(key,{...owner,'data-v320-resolution-timeline-marker':key},{strong:[node(status)]}))});
  for(const [name,key,rows,hint] of [
    ['EvidenceQuality','evidence-quality',['missing','low','missing'],detail.evidenceQuality.replayCoverageHint],
    ['SourceReliability','source-reliability',['offline','offline:no-subscriber','/ops/api/source-health'],detail.sourceReliability.operatorRecheckHint],
    ['AiReviewQuality','ai-review-quality',['evidence-uncertain','low-evidence-confidence','uncertain']],
    ['OperatorResolutionFlow','operator-resolution-flow',['operator-triage','missing','close available · reopen locked','required']]]){
    const attr='data-v320-'+key;
    const grid=node(name,name==='OperatorResolutionFlow'?{[attr]:schema(key)}:
      {[attr]:eventId,[attr+'-schema']:schema(key+(name==='EvidenceQuality'?'':'-context'))},{
      'p > span':rows.map(v=>node(v)),'p > small':[null,null,node(hint)],
      '[data-v320-operator-resolution-audit]':auditActions.map(v=>node(v,{'data-v320-operator-resolution-audit':v}))});
    selected.nodes['#v320'+name+'Grid']=[grid];
  }
  selected.nodes['#v320ResolutionSearchMetricsGrid']=[node('metrics',{'data-v320-resolution-search-metrics':eventId,
    'data-v320-resolution-search-metrics-schema':metrics.schema},{
    '[data-v320-resolution-filter]':[['includeArchives','false'],['limit','25']].map(([name,value])=>
      node(name,{'data-v320-resolution-filter':name},{'[data-event-semantic-field="activeFilters"]':[node(value)]})),
    '[data-v320-saved-view]':[...savedViews.map(({id,label})=>node(label,{'data-v320-saved-view':id})),
      ...savedViewMatches.map(key=>node(key,{'data-v320-saved-view':key,'data-event-semantic-field':'savedViewMatches'}))],
    '[data-v320-resolution-metric]':Object.entries(counters).map(([key,n])=>
      node(key,{'data-v320-resolution-metric':key},{strong:[node(String(n))]}))})];
  const style=node=>({visibility:node?.hidden?'hidden':'visible',opacity:1});
  return {root,card,selected,inbox,page,style};
}
function resolutionChild(id,fixture){
  const {root,inbox,page,style}=fixture;
  const child=observation(id);
  observeScreen(id,child,'Ops events');
  const window=child.observed.featureWindow;
  for(const side of [window.before,window.after])side.files.events={length:520,sha256:hash};
  const [d]=child.observed.semanticReadback.observation.actual.exactRuntimeOracle.dom;
  d.resolution=resolutionDigests(resolutionDisplay(root,inbox,page,style));
  return child;
}

test('resolution screen binds the selected fixture, actual chips, hints, actions and filters',()=>{
  const ids=['UI-062','UI-063','UI-064','UI-065','UI-066','UI-069'];
  assert.deepEqual([...resolutionScreens],ids);
  for(const id of ids){
    const valid=resolutionChild(id,resolutionFixture(id));
    verifyWindow(id,valid);
    const fail=(alter,reason)=>{
      const fixture=resolutionFixture(id);
      alter(fixture);
      assert.throws(()=>verifyWindow(id,resolutionChild(id,fixture)),reason);
    };
    fail(x=>x.card.hidden=true,/hidden resolution control/);
    fail(x=>x.page.reviews[0].event.eventId='other',/different screen review rows/);
    fail(x=>x.selected.nodes['#v320EvidenceQualityGrid'][0].nodes['p > small'][2].innerText='stale',/wrong visible incident hint/);
    fail(x=>x.selected.nodes['#v320SourceReliabilityGrid'][0].nodes['p > span'][1].innerText='none',/displayed incident values/);
    fail(x=>x.inbox.unifiedResolutionWorkspace.selectedDetail.aiReviewQuality.runtimeProviderCallPerformed=true,/side effect/);
    fail(x=>x.selected.nodes['#v320OperatorResolutionFlowGrid'][0].nodes['p > span'][1].innerText='present',/resolution controls/);
    fail(x=>x.selected.nodes['#v320ResolutionSearchMetricsGrid'][0].nodes['[data-v320-saved-view]'][4].innerText='ready-for-approval',
      /visible match chips/);
    fail(x=>x.inbox.unifiedResolutionWorkspace.selectedDetail.resolutionSearchMetrics.savedViewMatches.push('ready-for-approval'),
      /saved view membership/);
    for(let i=0;i<4;i++){
      fail(x=>x.selected.nodes['#v320ResolutionSearchMetricsGrid'][0].nodes['[data-v320-saved-view]'].splice(i,1),
        /visible saved views/);
    }
    fail(x=>x.root.nodes['#opsV320ResolutionTimeline [data-v320-resolution-timeline-marker]'].shift(),/rendered timeline/);
    fail(x=>x.card.attrs['data-v320-resolution-event']='other',/visible resolution queue/);
    const dom=valid.observed.semanticReadback.observation.actual.exactRuntimeOracle.dom[0];
    const paired=(alter,reason)=>{
      const copy=structuredClone(valid);
      alter(copy.observed.semanticReadback.observation.actual.exactRuntimeOracle.dom[0].resolution);
      assert.throws(()=>verifyWindow(id,copy),reason);
    };
    paired(r=>r.panels[1].fields[0]=r.panels[1].values[0]=mutationTextDigest('live'),/wrong incident source/);
    paired(r=>r.panels[1].hint=r.panels[1].caption=mutationTextDigest('other'),/incident recheck hint/);
    paired(r=>r.series[6][2]=r.markers[6][2]=mutationTextDigest('assigned'),/wrong seeded timeline/);
    paired(r=>r.search.saved[1][1]=r.search.displayed[1][1]=mutationTextDigest('unknown'),/saved view labels/);
    paired(r=>{
      r.totals=[1,1,0,0,0];
      r.counts.forEach((row,i)=>row[1]=mutationTextDigest(String(r.totals[i])));
    },/wrong summary totals/);
    dom.resolution=resolutionChild(id==='UI-062'?'UI-063':'UI-062',
      resolutionFixture(id==='UI-062'?'UI-063':'UI-062')).observed.semanticReadback.observation.actual.exactRuntimeOracle.dom[0].resolution;
    assert.throws(()=>verifyWindow(id,valid),/wrong seeded resolution/);
    delete dom.resolution;
    assert.throws(()=>verifyWindow(id,valid),/missing incident screen response/);
  }
});
