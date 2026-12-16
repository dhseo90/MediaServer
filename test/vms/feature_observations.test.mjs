// 파일 용도: 변경된 원본 좌표의 생산·재판독 계약을 합성 데이터로 확인한다. 제품 판정에는 쓰지 않는다.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {uiWindows,gateWindows,gateTargets,modelFields,publicFields,assertionFields,
  renderedFields,verifyWindow} from '../../scripts/internal/feature_observations.mjs';
import {roleCoordinates,digest,intakePrimary,primaryCoordinate,attachMeasurementReferences} from '../../scripts/internal/current_feature_registry.mjs';
import {verifyIntegrationForm} from './integrations_browser.mjs';

const read=file=>JSON.parse(fs.readFileSync(new URL('../fixtures/'+file+'.json',import.meta.url)));
const registry=read('current_feature_registry').features;
const cases=new Map(read('v390_ui_native_exact_cases').cases.map(row=>[row.caseId,row]));
const hash='7'.repeat(64);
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
test('mutation requires one original request and response, the submitted control and persisted field',()=>{
  const id='RULE-069',child=observation(id),o=child.observed;
  const endpoint='/lab/analysis/rules/3920069',input={eventMode:'scenario',eventType:'intrusion-dwell',cooldownMs:6000};
  const record={scenario:{type:input.eventType,cooldownMs:6000}};
  const owner={method:'PUT',url:'http://localhost'+endpoint,initiatorActionId:child.actionId,requestId:'r',correlationId:'c'};
  const fields={request:publicFields(record),response:publicFields({rule:record})};
  o.networkEntries.push({...owner,phase:'request-start'},{...owner,phase:'response',status:200,responseRequestObjectObserved:true,fields});
  o.featureWindow.writes.push({method:'PUT',path:endpoint,requestId:'r',correlationId:'c',status:200,...structuredClone(fields)});
  o.semanticReadback.observation.runtimeMutationReadback={method:'PUT',endpoint,observedPresent:true,changed:true,
    values:{input:publicFields(input),before:publicFields(null),readback:publicFields(record),
      controls:[{selector:'#cooldown',expected:6000,observed:'6000'}]}};
  verifyWindow(id,child);
  for(const edit of [x=>x.networkEntries.reverse(),x=>x.networkEntries.pop(),x=>x.networkEntries.push(x.networkEntries[0]),
    x=>{x.featureWindow.writes[0].response.selected={};},x=>{x.featureWindow.after.started='1';},
    x=>{x.semanticReadback.observation.runtimeMutationReadback.values.readback.selected.scenario.cooldownMs=0;},
    x=>{x.semanticReadback.observation.runtimeMutationReadback.values.controls[0].observed='0';}]){
    const altered=structuredClone(child);edit(altered.observed);assert.throws(()=>verifyWindow(id,altered));
  }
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
    }else o.semanticReadback.observation.actual={exactRuntimeOracle:{caseId:id,
      responses:[{fields:[],responseValues:{},sampleCount:1,sampleDigests:[hash],urlPath:'/ops/sources',method:'GET',status:200,
        bodyDigest:hash,measurement:{type:'text',length:100,pageIds:['ops-sources-page']}}],
      dom:[{responseCount:1,displayed:[],terms:[],count:1,visibleCount:1,selector:'main',
        screen:{path:'/ops/sources',count:1,visible:1,textLength:10,controls:[],geometry:[{bounds:[1,1,10,10],
          foreground:'black',background:'white'}],required:[1],forbidden:[0],sensitive:[]}}]}};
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
