// 파일 용도: 변경된 원본 좌표의 생산·재판독 계약을 합성 데이터로 확인한다. 제품 판정에는 쓰지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {uiWindows,gateWindows,gateTargets,modelFields,publicFields,assertionFields,bodyMeasurement,
  fixtureViewerScopes,mutationFields,mutationSourceWitness,mutationTextDigest,renderedFields,screenMeasurement,
  checkControlObservation,registeredRuleForm,requireRuleControl,verifyWindow} from '../../scripts/internal/feature_observations.mjs';
import {exactRuntimeOracleFor} from '../../scripts/internal/v390_ui_exact_oracle_catalog.mjs';
import {measureExactDomText} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {roleCoordinates,digest,intakePrimary,primaryCoordinate,attachMeasurementReferences,compareSupplement,
  verifyAvailabilityLinks} from '../../scripts/internal/current_feature_registry.mjs';
import {verifyIntegrationForm} from './integrations_browser.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('../fixtures/'+file+'.json',import.meta.url)));
const registry=read('current_feature_registry').features;
const cases=new Map(read('v390_ui_native_exact_cases').cases.map(row=>[row.caseId,row]));
const hash='7'.repeat(64);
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

test('Rules output requires each owned copied URL and the viewer denial',()=>{
  const baseline={selector:'[data-ops-rule-copy-kind]',role:'operator',outputs:[
    {kind:'rtsp',label:'RTSP'},{kind:'whep',label:'WHEP'},{kind:'client',label:'WebRTC'},
  ].map(row=>({...row,ruleId:'98014',viewId:'94014',visible:true,enabled:true,captured:1,urlMatched:true})),
  viewer:{role:'viewer',path:'/ops/rules',status:403,outputControls:false}};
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
  assert.equal(uiWindows.size,267);
  assert.equal(gateWindows.size,140);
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

function roleLog(){
  const definitions=registry.filter(d=>gateWindows.has(d.id));
  const requests=new Map(definitions.flatMap(d=>gateTargets(d).map(r=>[r.join(' '),r])));
  const measured={auditCount:0,auditSha256:hash,files:{sources:hash},sessions:{active:0},activity:{created:1},post:{sent:0},storage:{count:1}};
  const rows=[{roleWindow:'before',sample:measured}];
  for(const [role,route] of requests.values()){
    const denied=role==='viewer' && (/^\/(ops\/api|lab)\//.test(route)||route.endsWith('/search'));
    const auth=role==='anonymous' && (route==='/auth/whoami'||route.endsWith('/search'));
    const eventId='source-proof-1',schema='media-server.ops.fixture.v1';
    const contract={opsOnly:true,viewerClientExposureAdded:false,ruleRegistryWritePerformed:false,
      externalDeliveryPerformed:false,operatorOutcomeMemoryPersistentWrite:false,
      runtimeVlmCallPerformed:false,cloudProviderApiCalled:false,manualSaveRequired:true};
    const action={schema,contract,items:[{eventId}]};
    const digest={schema:'media-server.client.fixture.v1',viewerSafe:true,previewOnly:true,
      clientNoticeSent:false,actionExecutionPerformed:false};
    const body={role,authenticated:!auth,schema,ok:true,profiles:[],sourceCandidateReport:{},defaultOff:true,
      viewerSafeClientNoticePreview:true,viewerSafeClientNoticeBySiteViewGroup:true,clientNoticeDraftQueue:{contractOnly:true},
      reliabilityTimeline:[],events:{maintenanceDigest:digest,clientOperationsNotice:digest,clientActionNoticePreview:digest},
      records:[{event:{eventId},incidentRuleSuggestionReview:{schema:'media-server.ops.incident-rule-suggestion-review.v1',
        eventId,observationQueryOk:true},vlmReview:{eventRecordPresent:true}}],
      similarIncidents:{schema,deterministicScoring:true,modelProviderDependency:false,groupCount:1,
        groups:[{baseEventId:eventId,related:[{eventId:'source-proof-2',score:35,explanationTerms:['rule']}]}]},
      incidentBrief:{schema,briefs:[{eventId}],defaultVlmEnrichmentEnabled:false,viewerClientExposureAdded:false},
      incidentTriageBoard:{schema,contract,cards:[{eventId}]},incidentDecisionScorecard:{schema,contract,scorecards:[{eventId}]},
      operationalActionPack:action,ruleWhatIfPreview:action,operatorOutcomeMemory:action,
      unifiedResolutionWorkspace:{schema,opsOnly:true,viewerClientExposureAdded:false,eventPostPayloadChanged:false,resolutionQueue:[{eventId}]},
      memorySearch:{schema,documentCount:1,modelProviderDependency:false,viewerClientExposureAdded:false,hits:[]}};
    if(role==='integrator' && route.endsWith('/search'))Object.assign(body,{
      schema:'media-server.integrator.scoped-event-search.v1',integratorOnly:true,publishedViewScoped:true});
    rows.push({roleWindow:'response',sample:{role,route,method:'GET',status:auth?401:denied?403:200,
      ...(role==='operator' && route==='/ops/rules' && {generatedId:{count:1,labels:1,hidden:true,generated:true}}),
      type:'application/json',bytes:53,sha256:hash,exposed:false,data:publicFields(body),models:modelFields(route,body)}});
  }
  rows.push({roleWindow:'after',sample:structuredClone(measured)});
  return {rows,definitions};
}
test('sealed shared gate lines retain per-role ownership and unchanged side effects',()=>{
  const {rows,definitions}=roleLog();
  const read=(entries,forced)=>{
    const bytes=Buffer.from(entries.map(r=>JSON.stringify(r)).join('\n'));
    return roleCoordinates('gates.log',forced??digest(bytes),bytes,definitions);
  };
  const result=read(rows);
  assert.equal(result.size,140);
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
  const stageChecks=checks('role response');
  for(const [kind,check] of Object.entries(stageChecks))check.sources=[{file:'offline-gate.log',path:[kind]}];
  stageChecks.normal.supplements=[{id:'SRC-022',area:'actual-ui',kind:'boundary',observationsSha256:digest(support),
    observed:JSON.parse(support).checks.boundary.observed,reason:'비활성 소스와 View의 독립 경계를 대조한다.'}];
  const inputs={receipt:{...candidate,id,area:'stabilization'},uiReceipt,uiObservations:ui,
    sealed:{roles:new Map([[id,[{file:'offline-gate.log'}]]])}};
  const attachment=attachMeasurementReferences({checks:stageChecks},definition,'stabilization',inputs);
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
function witnessedMutation(id,{request,response,readback,before,selection,controls=[]}){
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
    beforeSha256:hash,observedSha256:'8'.repeat(64),selection,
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
test('VA save binds the selected channel to its authoritative locator and exact rule name without copying either value',()=>{
  const name='REVIEW4 RULE-004';
  const source={kind:'rtsp',url:'rtsp://fixture.invalid/private-input'};
  const rule={id:'3920004',name,source,analysis:{profileId:'3920003'},templateStart:{ruleId:'3920002'}};
  const controls=Object.entries({NameInput:name,ChannelSelect:'9001',ProfileSelect:'3920003',TemplateSeedSelect:'3920002'})
    .map(([key,observed])=>({selector:'#opsVaRule'+key,observed}));
  const selection={sourceId:'9001',source:mutationSourceWitness({kind:'rtsp',rtspUrl:source.url})};
  const evidence={request:rule,response:{vaRule:rule},readback:rule,before:null,selection,controls};
  const child=witnessedMutation('RULE-004',evidence);
  verifyWindow('RULE-004',child);
  assert(!JSON.stringify(child).includes('private-input'));
  assert(!JSON.stringify(mutationFields('RULE-004',rule,'/lab/analysis/va-rules/3920004','request')).includes(name));
  for(const edit of [
    {selection:{...selection,sourceId:'9999'}},
    {request:{...rule,source:{...source,url:'rtsp://fixture.invalid/another'}}},
    {response:{vaRule:{...rule,name:'another'}}},
    {readback:{...rule,source:{...source,url:'rtsp://fixture.invalid/another'}}},
  ])assert.throws(()=>verifyWindow('RULE-004',witnessedMutation('RULE-004',{...evidence,...edit})));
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
