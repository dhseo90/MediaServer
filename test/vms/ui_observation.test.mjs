// 파일 용도: 제품 없이 최종 판독 입력, 응답 수명, 화면 판독과 비밀값 제외 경계를 검증한다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {observationPlan,supplementalPlan,checkSupplementRows,observeContext,checkPresentation,visibleState} from './ui_observation.mjs';

const bytes = file => fs.readFileSync(new URL('../../'+file,import.meta.url));
const read = file => JSON.parse(bytes(file));
const hash = file => createHash('sha256').update(bytes(file)).digest('hex');

test('registered VMS case fixtures supply the same final oracle and roles', () => {
  const definitions = read('test/fixtures/current_feature_registry.json').features
    .filter(x => x.id.startsWith('VMS-') && x.uiCases.length);
  assert(definitions.length);
  for (const definition of definitions) {
    const files = Object.fromEntries([...definition.fixtures,definition.uiCases[0].oracle].map(f => [f,hash(f)]));
    const feature = {id:definition.id,definition,files};
    assert.equal(observationPlan(feature,read,hash).cases.length,definition.uiCases.length);
    assert.throws(() => observationPlan(feature,read,() => 'changed'));
    const wrong = structuredClone(feature);
    wrong.definition.uiCases[0].role = 'unknown';
    assert.throws(() => observationPlan(wrong,read,hash));
    assert.throws(() => observationPlan(feature,() => [],hash));
    assert.throws(() => observationPlan({...feature,definition:{...definition,oracles:[]}},read,hash));
  }
});

test('request completion, cancellation and unavailable DOM survive close without credentials', async () => {
  const rows = [], context = new EventEmitter(), page = new EventEmitter();
  context.pages = () => [page];
  context.close = async () => rows.push('closed');
  page.close = async () => {};
  page.screenshot = async () => 'bytes';
  page.locator = () => ({evaluate:async () => {throw Error('private');}});
  observeContext(context,row => rows.push(row));
  const request = {method:() => 'GET',url:() => 'http://localhost/ops/api/recordings/private?session=private'};
  context.emit('request',request);
  context.emit('response',{request:() => request,status:() => 403,headers:() => ({cookie:'private'})});
  context.emit('requestfinished',request);
  context.emit('requestfailed',{method:() => 'private'});
  assert.equal(await page.screenshot(),'bytes');
  await context.close();
  assert.deepEqual(rows.slice(0,4).map(r => r.request),[1,1,1,2]);
  assert.deepEqual(rows.slice(0,4).map(r => r.event),['request','response','requestfinished','requestfailed']);
  assert.equal(rows[1].area,'/ops/api/recordings');
  assert.equal(rows[1].status,403);
  assert.deepEqual(rows.slice(4).map(r => r.stage ?? r),['screenshot','context-close','closed']);
  assert.equal(rows[5].state,null);
  assert(!JSON.stringify(rows).includes('private'));
});

test('wrong viewport, language, theme or obscured representative content fails', async () => {
  const state = {width:320,language:'ko',theme:'dark',visible:true};
  const check = patch => checkPresentation({evaluate:async () => ({...state,...patch})},320,'ko','dark');
  await check({});
  for (const patch of [{width:390},{language:'en'},{theme:'light'},{visible:false}]) await assert.rejects(check(patch));
});

test('DOM projection keeps measurements and drops arbitrary displayed values', () => {
  const node = {tagName:'TD',innerText:'private',getClientRects:() => [1],
    getBoundingClientRect:() => ({x:0,y:0,width:60,height:20}),scrollWidth:80,clientWidth:60,scrollHeight:20,clientHeight:20};
  const document = {documentElement:{lang:'ko',dataset:{theme:'dark'},scrollWidth:320,clientWidth:320},
    querySelectorAll:selector => selector.startsWith('button') ? [node] : []};
  const result = Function('document','getComputedStyle','innerWidth','innerHeight','return ('+visibleState+')()')(
    document,() => ({visibility:'visible',fontSize:'14px'}),320,800);
  assert.deepEqual(result.items[0].overflow,[20,0]);
  assert.equal(result.items[0].characters,7);
  assert(!JSON.stringify(result).includes('private'));
});

test('supplement preserves the registered action, both oracles and every observation', () => {
  const c = {id:'A',role:'operator',route:'/ops/rules',control:'#editor',action:'read',oracle:'read'};
  const feature = {id:'A',reviewed:true,coverageComplete:true,files:{read:'a',effect:'b',fixture:'c'},
    definition:{uiCases:[c],runners:['effect'],fixtures:['fixture'],oracles:['read','effect'],areas:['actual-ui']}};
  const lookup = file => feature.files[file];
  assert.deepEqual(supplementalPlan(feature,'effect',lookup).inputs,feature.files);
  assert.throws(() => supplementalPlan({...feature,reviewed:false},'effect',lookup));
  assert.throws(() => supplementalPlan(feature,'other',lookup));
  for (const file of Object.keys(feature.files)) {
    assert.throws(() => supplementalPlan(feature,'effect',name => name === file ? 'changed' : lookup(name)));
  }
  const row = {...c,result:'PASS',oracleSha256:'a',normal:{saved:true},error:{writes:0},boundary:{restored:true}};
  checkSupplementRows(feature,[row]);
  for (const patch of [{role:'admin'},{route:'/ops'},{oracleSha256:'b'},{result:'NOT_RUN'},{error:{}},{boundary:null}]) {
    assert.throws(() => checkSupplementRows(feature,[{...row,...patch}]));
  }
  assert.throws(() => checkSupplementRows(feature,[row,row]));
});

test('response inspection binds unprojected bytes without recording sensitive values', async () => {
  const {registeredResponseFields,inspectRegisteredResponse} =
    await import('../../scripts/internal/v390_ui_native_adapter.mjs');
  const fields = ['tokenHash','rawEvidenceIncluded'];
  for (const error of ['응답에서 제외 (tokenHash, rawEvidenceIncluded)',
    '응답에서 제외: tokenHash, rawEvidenceIncluded','응답에서 제외할 필드 tokenHash, rawEvidenceIncluded.']) {
    assert.deepEqual(registeredResponseFields(error),fields);
  }
  const inspect = (type,text) => inspectRegisteredResponse({
    headers:()=>({'content-type':type}),body:async()=>Buffer.from(text),
  },fields);
  const text = '{"nested":{"tokenHash":"private-value","rawEvidenceIncluded":false}}';
  const result = await inspect('application/json; charset=utf-8',text);
  assert.deepEqual(result.matches,['tokenHash']);
  assert.equal(result.sha256,createHash('sha256').update(text).digest('hex'));
  assert(!JSON.stringify(result).includes('private-value'));
  assert.deepEqual((await inspect('text/html','<script type="application/json">'+text+'</script>')).matches,['tokenHash']);
  await assert.rejects(inspect('application/json','{'));
  assert.equal(await inspect('video/mp4',''),null);
});

import {qualifiesProfileWrite,qualifiesReviewWrite} from '../../scripts/internal/v390_ui_policy_v4_independent_qualifier.mjs';
import {assertOperatorChannels} from './channels_browser.mjs';
import {assertOperatorRules} from './rules_browser.mjs';
import {assertOperatorEvents} from './events_browser.mjs';
import {assertRoleChange} from './users_browser.mjs';
import {assertReviewedMutationOutcome} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {domSnapshotDigest,appendedReview,validatesPersistedMutationReadback,reviewFields} from '../../scripts/internal/v390_ui_completion_oracle_lib.mjs';
import {operatorPlan,operatorActions,verifyRelatedUiAction,verifyAccountObservation,digest} from '../../scripts/internal/current_feature_registry.mjs';

test('owned operators require request, response, independent readback, audit and cleanup',()=>{
  const hash='a'.repeat(64),id='7',role='operator';
  const names=['U7 operator channel','U7 operator channel edited'];
  function pair(index,enabled,withFile=true) {
    const common={sourceId:id,displayName:names[index],enabled};
    return {source:{...common,...(withFile?{file:'sample_h264.mp4'}:{})},view:{...common,viewId:id}};
  }
  const channels={id,role,scope:'source:write',actorSha256:hash,route:'/ops/sources',
    validation:{blank:'   ',feedback:'Enter a channel name.',writes:0,source:null,view:null},
    protectedBefore:hash,protectedAfter:hash,cancellation:{writes:0,readback:pair(1,true)}};
  channels.phases=['create','update','delete'].map((action,index)=>{
    const enabled=index<2, readback=pair(Math.min(index,1),enabled);
    const method=['POST','PUT','DELETE'][index];
    return {action,readback,input:enabled?{id,displayName:names[index],file:'sample_h264.mp4'}:{id,confirmationWrites:0},
      requests:(enabled?['source','view']:['view','source']).map(kind=>({method,
        path:'/ops/api/'+kind+'s'+(index===0?'':'/'+id),status:index===0?201:200,responseSha256:hash,
        submitted:enabled?readback[kind]:null,returned:readback[kind]})),
      audit:{id:'audit-c'+index,area:'channels',action,target:'channel:'+id,role,actorSha256:hash,responseSha256:hash,
        before:index?pair(index-1,true,false):null,after:enabled?pair(index,true,false):null}};
  });
  const source={sourceId:'9701',displayName:'U7 separate input',enabled:false};
  const initialView={sourceId:'9701',viewId:'9702',displayName:'U7 separate view',enabled:true};
  const editedView={...initialView,displayName:'U7 separate view edited'};
  const before={source,view:initialView}, readback={source,view:editedView};
  channels.distinct={
    input:{sourceId:'9701',viewId:'9702',displayName:editedView.displayName},before,readback,
    requests:['source','view'].map((kind,index)=>({method:'PUT',path:'/ops/api/'+kind+'s/'+(index?'9702':'9701'),
      status:200,responseSha256:hash,submitted:readback[kind],returned:readback[kind]})),
    audit:{id:'audit-distinct',area:'channels',action:'update',target:'channel:9701',role,actorSha256:hash,
      before,after:readback,responseSha256:hash},
    cleanup:{status:200,source,view:{...editedView,enabled:false}},
  };
  assert.equal(assertOperatorChannels(channels),channels);

  const ids={profile:'7',template:'10',va:'20'};
  const paths={profile:'profiles',template:'rules',va:'va-rules'};
  const targets={profile:'profile',template:'event-template',va:'va-rule'};
  const inputs={profile:['7','8'],template:['0.31','0.37'],va:['U7 operator line','U7 operator line edited']};
  const points=[{x:0.25,y:0.3},{x:0.75,y:0.7}];
  const link={sourceId:'9621',viewId:'9622',defaultRuleId:'20',allowedRuleIds:['20']};
  const detach={...link,defaultRuleId:'',allowedRuleIds:[]};
  const counts={aliases:0,peers:0,sessions:0,resources:0,taps:0};
  function projection(kind,index,full=true) {
    const id=ids[kind];
    if (kind==='profile') return {id,fps:Number(inputs.profile[index])};
    if (kind==='template') return {id,type:'line-crossing',confidence:Number(inputs.template[index])};
    return {id,name:inputs.va[index],profile:ids.profile,template:ids.template,...(full?{kind:'file',file:'sample_h264.mp4',direction:'forward',points}:{})};
  }
  const rules={role,scope:'rule:write',actorSha256:hash,route:'/ops/rules',ids,protectedBefore:hash,protectedAfter:hash,
    assist:{type:'loitering',preset:'doorway',mode:'scenario',writes:0},
    validations:[{kind:'profile',value:'0',state:'error',storedStatus:404,writes:0},
      {kind:'va',value:'',state:'error',storedStatus:404,writes:0}],
    layouts:[320,390,760,1180].map(width=>({width,right:width,left:0,overflow:0,reachable:true})),
    video:{retired:{deleteRequested:true,staleIceStatus:404},frames:3,after:counts,points},
    link,linkTraffic:[link,detach].map(value=>({method:'PUT',path:'/ops/api/views/9622',status:200,
      responseSha256:hash,submitted:value,returned:value})),
    cleanup:{profile:404,template:404,va:404,source:false,view:false,defaultRuleId:'',allowedRuleIds:[],counts}};
  rules.actions=[...Object.keys(ids).flatMap(kind=>['create','update'].map(action=>[kind,action])),
    ...Object.keys(ids).reverse().map(kind=>[kind,'delete'])].map(([kind,action],n)=>{
    const index=action==='create'?0:1,deleting=action==='delete',id=ids[kind];
    const v=deleting?null:projection(kind,index);
    return {kind,action,input:deleting?{id,confirmationWrites:0}:{id,value:inputs[kind][index]},
      write:{path:'/lab/analysis/'+paths[kind]+'/'+id,method:deleting?'DELETE':'PUT',status:200,responseSha256:hash,
        submitted:v,returned:v},readback:{value:v,status:deleting?404:200},
      audit:{id:'audit-r'+n,area:'rules',action,target:targets[kind]+':'+id,role,actorSha256:hash,responseSha256:hash,
        before:action==='create'?null:projection(kind,deleting?1:0,false),after:deleting?null:projection(kind,index,false)}};
  });
  assert.equal(assertOperatorRules(rules),rules);
  let rejected = 0;
  for (const [validate, object, edits] of [
    [assertOperatorChannels,channels,[
      v=>v.role='admin',v=>v.phases[1].requests[0].submitted.sourceId='wrong',
      v=>v.phases[1].readback.view.displayName='default',v=>v.phases[2].requests[1].returned.enabled=true,
      v=>v.phases[0].audit.actorSha256='b'.repeat(64),v=>v.validation.writes=1,v=>v.cancellation.writes=1,
      v=>v.distinct.input.viewId=v.distinct.input.sourceId,v=>v.distinct.requests[1].path='/ops/api/views/9701',
      v=>v.distinct.cleanup.view.enabled=true,v=>v.protectedAfter='c'.repeat(64)]],
    [assertOperatorRules,rules,[
      v=>v.actions[1].readback.value.fps=99,v=>v.actions[4].write.submitted.points=[{x:0.3,y:0.3}],
      v=>v.actions[2].audit.before={id:'wrong'},v=>v.actions[0].audit.role='admin',v=>delete v.video,
      v=>v.cleanup.va=200,v=>v.linkTraffic[1].returned.allowedRuleIds=['99'],
      v=>v.actions[4].input.value='U7 operator line edited',v=>v.validations[1].writes=1]],
  ]) for (const edit of edits) {
    const tampered=structuredClone(object);
    edit(tampered);
    assert.throws(()=>validate(tampered));
    rejected++;
  }
  assert.equal(rejected,20);
  verifyJoin("UI-011",channels);
  verifyJoin("UI-012",rules);
});

function verifyJoin(id,measurement) {
  const [feature,parent,group,,]=operatorActions[id];
  const owner=key=>read('test/fixtures/current_feature_registry.json').features.find(f=>f.id===key);
  const definition=owner(id);
  const oracle='test/vms/'+group+'_browser.mjs';
  const files={[oracle]:hash(oracle)};
  const operator=Object.keys(operatorActions).filter(k=>operatorActions[k][0]===feature)
    .map(k=>operatorPlan(k,owner(k),files));
  const invocationId='a'.repeat(32),commit='b'.repeat(40),tree='c'.repeat(40);
  const row={...owner(feature).uiCases.find(c=>c.id===parent),result:'PASS',boundary:{operatorWrites:measurement}};
  const data=new Map();
  function put(name,v){
    const bytes=Buffer.from(JSON.stringify(v));
    data.set('VMS-BUNDLE/'+invocationId+'/'+name,bytes);
    return digest(bytes);
  }
  const observationInputs={
    'observation-plan.json':put('observation-plan.json',{invocationId,option:'--'+group,plans:[{feature,oracle,inputs:files,operator}]}),
    'operator-writes.json':put('operator-writes.json',{invocationId,commit,tree,parent,plan:operator,measurement})};
  const configuration=put('configuration.json',{auth:'auto',playwrightVersion:'test',browserExecutableSha256:files[oracle],observationInputs});
  const observations={cases:[row]};
  const receipt={id:feature,invocationId,commit,tree,files,configuration,observations:{sha256:digest(JSON.stringify(observations))}};
  const support={focused:true,receipt,observations,sha256:digest(JSON.stringify(receipt))};
  const primary={definition,receipt:{commit,tree,files},collected:true,observations:{related:[{
    file:feature+'/actual-ui.json',sha256:support.sha256,observations:receipt.observations,action:parent,valueSha256:digest(JSON.stringify(row))}]}};
  const check=(p,s,read=f=>data.get(f))=>verifyRelatedUiAction(id,p,s,read);
  check(primary,support);
  for (const mutate of [s=>s.receipt.commit='c'.repeat(40),s=>s.receipt.tree=commit,s=>s.receipt.invocationId='wrong',
    s=>s.focused=false,s=>s.observations.cases[0].result='FAIL',s=>s.observations.cases[0].boundary.operatorWrites.role='admin']){
    const bad=structuredClone(support);mutate(bad);assert.throws(()=>check(primary,bad));
  }
  assert.throws(()=>check({...primary,collected:false},support));
  for(const file of data.keys()) assert.throws(()=>check(primary,support,f=>file===f?Buffer.from('{}'):data.get(f)));
}

test('review store retains the old actor and appends exactly one update to the same event',()=>{
  const row={eventId:'desk-both',present:true,updatedAtMs:11,actor:'operator'};
  const line=r=>Buffer.from(JSON.stringify(r)+'\n');
  const original=line({...row,updatedAtMs:10,actor:'admin'});
  const next=Buffer.concat([original,line(row)]);
  assert.deepEqual(appendedReview(original,next,row.eventId),row);
  for(const bad of [original,line(row),Buffer.concat([next,line(row)]),next.subarray(0,-1),
      Buffer.concat([original,line({...row,eventId:'wrong'})])])
    assert.throws(()=>appendedReview(original,bad,row.eventId));
});
test('incident target, correction and review are checked at every stage',()=>{
  const manifest=read('test/fixtures/v390_ui_native_exact_cases.json');
  for(const [id,status] of [['EVT-021'],['EVT-037','in-progress'],['EVT-061'],['EVT-068','closed']]){
    const item=manifest.cases.find(c=>c.caseId===id);
    const input=item.workflow.inputs.find(i=>i.kind==='reversible-fixture-record').actualValue;
    assert.equal(input.incidentStatus,status);
    const fields=reviewFields(input), eventId=input.id;
    const chain={caseId:id,eventId,role:'operator',status:200,requestId:'r',actionInvocationId:'a',correlationId:'c',
      caseRequestIdentity:id+':request-1',path:'/ops/api/events/reviews/'+eventId,method:'PUT',beforeStatus:'new',
      eventBefore:digest('events'),eventAfter:digest('events'),auditIdSha256:digest('audit'),resolution:'resolved',close:false,reopen:true,
      auditAction:({'EVT-021':'event-review-update','EVT-037':'incident-action-update','EVT-061':'operator-feature-correction-update',
        'EVT-068':'operator-resolution-flow-update'})[id]};
    for(const stage of ['expected','selected','submitted','request','response','storage','file','audit'])chain[stage]={...fields};
    const r={schema:'media-server.v390-ui-runtime-mutation-readback.v1',reviewChain:chain,fixtureId:eventId,method:'PUT',
      endpoint:chain.path,mode:'event-review-joined-record',changed:true,persistedMutationObserved:true,observedPresent:true,
      beforeSha256:digest('before'),observedSha256:digest('after')};
    const check=validatesPersistedMutationReadback;
    assert(check(r));
    const start={...chain,url:'http://localhost'+chain.path,requestBody:{reviewFields:fields}};
    const response={status:200,actionInvocationId:'a',reviewPut:{role:'operator',fields}};
    assert(qualifiesReviewWrite(item,r,start,response));
    assert(!qualifiesReviewWrite(item,r,{...start,requestBody:{}},response));
    assert(!qualifiesReviewWrite(item,r,start,{...response,actionInvocationId:'different'}));
    assert(!qualifiesReviewWrite({...item,accountRole:'admin'},r,start,response));
    for(const edit of [v=>delete v.reviewChain,v=>v.changed=false,v=>v.fixtureId='other',v=>v.reviewChain.role='viewer',
      v=>v.reviewChain.caseRequestIdentity='wrong',v=>v.reviewChain.eventAfter=digest('modified'),
      ...['selected','submitted','request','response','storage','file','audit'].map(stage=>v=>delete v.reviewChain[stage].reviewStatus)]){
      const bad=structuredClone(r);edit(bad);assert(!check(bad));
    }
    if(status) {
      for(const val of ['new','investigating','resolved','']) {
        const bad=structuredClone(r);
        for(const field of Object.values(bad.reviewChain))if(field?.incidentStatus)field.incidentStatus=reviewFields({incidentStatus:val}).incidentStatus;
        assert(!check(bad));
      }
      assert(!check({...r,reviewChain:{...chain,beforeStatus:status}}));
    }
  }
});
test('operator transitions bind each before/after owner and cannot reuse the previous audit',()=>{
  const actor=digest('actor'),eventId='desk-both',incidentId='incident:'+eventId;
  const protectedData={analysis:actor,events:actor,sources:actor,views:actor};
  let current='new';
  const edits=[
    ['UI-014',{reviewStatus:'needs-follow-up',classification:'false-positive',actionTarget:'operator-follow-up',note:'owned-operator-follow-up'}],
    ...['accept','dismiss','review-needed'].map(vlmAction=>['UI-035',{vlmAction,vlmActionTarget:'summary',vlmActionNote:'owned-vlm-'+vlmAction}]),
    ...['review-needed','acknowledged','in-progress','closed','false-positive','new'].map(incidentStatus=>['UI-037',{incidentId,incidentStatus,actionTarget:'operator-triage'}]),
    ['UI-061',{correctedFeatureLabel:'owned-correction',featureAliases:['owned-a','owned-b'],reanalysisRequested:true,reanalysisReason:'owned-recheck'}],
  ];
  const rows=edits.map(([id,values],i)=>{
    const beforeStatus=current;
    if(id==='UI-037')current=values.incidentStatus;
    return {id,eventId,ordinal:i+1,path:'/ops/api/events/reviews/'+eventId,method:'PUT',status:200,actorSha256:actor,
      ...Object.fromEntries(['selected','submitted','request','response','fresh','file','reentry','auditAfter'].map(k=>[k,{...values}])),
      auditAction:id==='UI-037'?'incident-action-update':id==='UI-061'?'operator-feature-correction-update':'event-review-update',
      auditTarget:id==='UI-037'?incidentId:'event:'+eventId,auditIdSha256:digest(String(i)),updatedAtMs:i+1,auditAtMs:i+1,
      beforeStatus,afterStatus:current,visibleBefore:beforeStatus,visibleStatus:current};
  });
  const valid={role:'operator',scope:'event:read:*',route:'/ops/events',actorSha256:actor,eventId,readWrites:0,
    viewerDenied:403,viewerSha256:actor,finalViewerSha256:actor,summaryLabel:'owned-correction',initialStatus:'new',
    detailStatus:403,refs:['snapshot','clip'],before:protectedData,after:{...protectedData},rows};
  assertOperatorEvents(valid);
  for(const id of ['UI-014','UI-035','UI-037','UI-061'])verifyJoin(id,valid);
  for(const edit of [v=>v.rows.splice(5,1),v=>v.rows[5].fresh.incidentStatus='new',v=>v.rows[6].auditIdSha256=v.rows[5].auditIdSha256,
    v=>v.rows[6].beforeStatus='in-progress',v=>v.after.events=digest('changed'),v=>v.readWrites++,v=>v.viewerDenied=200]){
    const bad=structuredClone(valid);edit(bad);assert.throws(()=>assertOperatorEvents(bad));
  }
});
test('account and saved rule do not inherit success from another actor or field',()=>{
  const account=digest('vms_applicant'),previous={account,enabled:true,role:'viewer'};
  const update={account,enabled:true,role:'integrator',scopes:['event:read:9001','metadata:read:9001']};
  const change={actorRole:'admin',actorSha256:digest('admin'),auditSha256:digest('audit'),view:'9001',method:'PUT',status:200,
    selected:{account,role:update.role,view:'9001'},previous,request:update,response:update,fresh:update,auditAfter:update};
  assertRoleChange(change);
  const cases=[{id:'VMS-USERS-ROLE',normal:{change}}];
  const source={commit:'c'.repeat(40),tree:'b'.repeat(40)};
  const invocationId='users-test';
  const bytes=Buffer.from(JSON.stringify({invocationId,source,cleanupPending:true,cases}));
  const config=Buffer.from(JSON.stringify({ids:['VMS-USERS'],auth:'auto',serverPid:123,selection:'--users-scenarios-integrations',
    observationInputs:{'users-before-cleanup.json':digest(bytes)}}));
  const receipt={id:'VMS-USERS',...source,cases,configuration:digest(config),invocationId};
  const read=name=>name.endsWith('configuration.json')?config:bytes;
  verifyAccountObservation(receipt,read);
  for(const patch of [{tree:'a'.repeat(40)},{invocationId:'other'},{configuration:digest(bytes)}])
    assert.throws(()=>verifyAccountObservation({...receipt,...patch},read));
  for(const key of ['actorSha256','auditSha256']){
    const wrong=structuredClone(receipt);
    wrong.cases[0].normal.change[key]=digest('another account');
    assert.throws(()=>verifyAccountObservation(wrong,read));
  }
  for(const key of ['request','response','fresh','auditAfter'])assert.throws(()=>assertRoleChange({...change,[key]:previous}));
  const profile={trackingClasses:['person','vehicle']};
  assertReviewedMutationOutcome('RULE-033',profile,{},profile);
  const actualValue={id:'3920033',...profile};
  const native={caseId:'RULE-033',accountRole:'operator',workflow:{inputs:[{kind:'reversible-fixture-record',actualValue}]}};
  const hash=domSnapshotDigest(actualValue);
  const chain={requestId:'r',role:'operator',target:'profile:3920033',previous:digest('old'),auditIdSha256:digest('audit'),audit:hash,readback:hash};
  const result={fixtureId:actualValue.id,endpoint:'/lab/analysis/profiles/'+actualValue.id,profileChain:chain};
  const response={url:result.endpoint,requestId:'r',profilePut:{submitted:hash,returned:hash}};
  assert(qualifiesProfileWrite(native,result,response));
  for(const patch of [{previous:hash},{role:'admin'},{target:'profile:1'},{requestId:'other'},{audit:null},{readback:digest('car')}])
    assert(!qualifiesProfileWrite(native,{...result,profileChain:{...chain,...patch}},response));
  for(const key of ['submitted','returned'])
    assert(!qualifiesProfileWrite(native,result,{...response,profilePut:{...response.profilePut,[key]:digest('car')}}));
  for(const trackingClasses of [['person','car'],['person'],[]])
    assert.throws(()=>assertReviewedMutationOutcome('RULE-033',{trackingClasses},{},profile));
  const spec={eventMode:'scenario',eventType:'wrong-direction',direction:'forward'};
  const rule={scenario:{type:'wrong-direction',allowedDirection:'forward'}};
  assertReviewedMutationOutcome('RULE-074',rule,{},spec);
  assert.throws(()=>assertReviewedMutationOutcome('RULE-074',rule,{},{...spec,direction:'reverse'}));
  assert.throws(()=>assertReviewedMutationOutcome('RULE-087',{scenario:{type:'loitering'}},{},{eventMode:'scenario',eventType:'loitering',groundPlane:true}));
});
