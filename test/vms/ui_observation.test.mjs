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
import {
  assertOperatorChannels, createOperatorFixture, disableOperatorFixture, operatorFixturePreflight, operatorWriteTraffic,
} from './channels_browser.mjs';
import {assertOperatorRules,assertBasicTemplate} from './rules_browser.mjs';
import {assertOperatorEvents,assertMediaConflicts,cancelSnapshot,missingSnapshot} from './events_browser.mjs';
import {assertRoleChange,assertPasswordReset} from './users_browser.mjs';
import {assertReviewedMutationOutcome} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {domSnapshotDigest,appendedReview,validatesPersistedMutationReadback,reviewFields} from '../../scripts/internal/v390_ui_completion_oracle_lib.mjs';
import {requireExecutedTap,operatorPlan,operatorActions,verifyRelatedUiAction,verifyAccountObservation,verifyStoredCases,digest} from '../../scripts/internal/current_feature_registry.mjs';

function operatorResponse(status, body) {
  const bytes = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  return {status:() => status,body:async () => bytes,fromServiceWorker:() => false};
}

test('operator preflight covers disabled keys, cross-namespace IDs and view ownership',async () => {
  const source = {sourceId:'1',canonicalSourceKey:'file:sample_h264.mp4',enabled:true};
  const view = {viewId:'1',sourceId:'1',enabled:true};
  const base = 'http://localhost';
  const fixture = {sourceId:'17',viewId:'18',canonicalSourceKey:'file:sample.mp4',file:'sample.mp4'};
  const empty = [[],[]];
  const cases = [
    [[{...source,sourceId:'18',enabled:false}],[]],
    [[{...source,sourceId:'24',canonicalSourceKey:fixture.canonicalSourceKey,enabled:false}],[]],
    [[],[{...view,viewId:'17',enabled:false}]],
    [[],[{...view,viewId:'14',sourceId:'17',enabled:false}]],
  ];
  for (const [extraSources,extraViews] of [empty,...cases]) {
    const rows = [], routes = [];
    const request = {get:async url => {
      const route = new URL(url).pathname;
      routes.push(route);
      if (route === '/ops/api/sources') return operatorResponse(200,{sources:[source,...extraSources]});
      if (route === '/ops/api/views') return operatorResponse(200,{views:[view,...extraViews]});
      return operatorResponse(200,{files:['sample.mp4','sample_h265.mp4']});
    }};
    const check = operatorFixturePreflight(request,base,fixture,row => rows.push(row));
    if (extraSources.length || extraViews.length) {
      await assert.rejects(check,/fixture registry occupancy/);
      assert.deepEqual(routes,['/ops/api/sources','/ops/api/views']);
      assert(Object.values(rows.at(-1).occupancy).some(value => value.disabled === 1));
    } else {
      const proof = await check;
      assert.match(proof.catalogSha256,/^[a-f0-9]{64}$/);
      assert.deepEqual(routes,['/ops/api/sources','/ops/api/views','/lab/files']);
    }
  }
});

test('operator traffic records the first failed response before expecting later writes',async () => {
  const page = new EventEmitter(), journal = [];
  const base = 'http://localhost';
  const traffic = operatorWriteTraffic(page,base,() => true,row => journal.push(row));
  const path = '/ops/api/sources';
  const body = {ok:false,error:'duplicate source',duplicateSourceId:'private-id',tokenHash:'private-value'};
  page.emit('request',{url:() => base + path,method:() => 'POST',response:async () => operatorResponse(409,body)});
  await assert.rejects(traffic.read(0,[['POST',path,201],['POST','/ops/api/views',201]],() => assert.fail()),
    /canonical-source-occupied/);
  assert.deepEqual(journal,[{event:'http-response',method:'POST',path,status:409,expectedStatus:201,
    responseSha256:digest(Buffer.from(JSON.stringify(body))),reason:'canonical-source-occupied'}]);
  assert(!JSON.stringify(journal).includes('private'));
});

test('operator fixture cleanup disables a confirmed partial source and leaves a conflicting view untouched',async () => {
  const base = 'http://localhost';
  const sourcePath = '/ops/api/sources', viewPath = '/ops/api/views';
  const source = {sourceId:'17',displayName:'fixture',kind:'file',file:'sample.mp4',enabled:true,canonicalSourceKey:'file:sample.mp4'};
  const view = {sourceId:'17',viewId:'18',displayName:'fixture',enabled:true};
  const journal = [], deletes = [];
  const record = row => journal.push(row);
  let current = source;
  const request = {
    post:async url => url === base + sourcePath ? operatorResponse(201,{ok:true,status:'created',source}) :
      operatorResponse(409,{ok:false,error:'viewId already exists',view}),
    delete:async url => {
      deletes.push(url);
      current = {...current,enabled:false};
      return operatorResponse(200,{ok:true,status:'disabled',source:current});
    },
  };
  const createdSource = await createOperatorFixture(request,base,sourcePath,source,record);
  await assert.rejects(createOperatorFixture(request,base,viewPath,view,record),/view-id-occupied/);
  await disableOperatorFixture(request,base,viewPath,undefined,async () => assert.fail(),['fixture'],record);
  await disableOperatorFixture(request,base,sourcePath,createdSource,async () => current,['fixture'],record);
  assert.deepEqual(deletes,[base + sourcePath + '/17']);
  assert.equal(current.enabled,false);
  await assert.rejects(disableOperatorFixture(request,base,sourcePath,createdSource,
    async () => ({...source,canonicalSourceKey:'file:other.mp4'}),['fixture'],record),/fixture identity mismatch/);
  assert.equal(deletes.length,1);
});

test('owned operators require request, response, independent readback, audit and cleanup',()=>{
  const hash='a'.repeat(64),id='7',role='operator';
  const emptyCounts={enabled:0,disabled:0};
  const fixture={responseSha256:{sources:hash,views:hash},catalogSha256:hash,sourceCounts:{enabled:4,disabled:1},
    viewCounts:{enabled:4,disabled:1},occupancy:{sources:emptyCounts,canonicalKey:emptyCounts,views:emptyCounts,linkedViews:emptyCounts}};
  const names=['U7 operator channel','U7 operator channel edited'];
  function pair(index,enabled,withFile=true) {
    const common={sourceId:id,displayName:names[index],enabled};
    return {source:{...common,...(withFile?{file:'sample_h265.mp4'}:{})},view:{...common,viewId:id}};
  }
  const channels={id,role,scope:'source:write',actorSha256:hash,route:'/ops/sources',
    validation:{blank:'   ',feedback:'Enter a channel name.',writes:0,source:null,view:null},
    protectedBefore:hash,protectedAfter:hash,cancellation:{writes:0,readback:pair(1,true)},fixture};
  channels.phases=['create','update','delete'].map((action,index)=>{
    const enabled=index<2, readback=pair(Math.min(index,1),enabled);
    const method=['POST','PUT','DELETE'][index];
    return {action,readback,input:enabled?{id,displayName:names[index],file:'sample_h265.mp4'}:{id,confirmationWrites:0},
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
    input:{sourceId:'9701',viewId:'9702',displayName:editedView.displayName},before,readback,fixture,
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
    if (kind==='template') return {id,type:'line-crossing',confidence:Number(inputs.template[index]),...(full?{direction:'forward'}:{})};
    return {id,name:inputs.va[index],profile:ids.profile,template:ids.template,
      ...(full?{kind:'file',file:'sample.mp4',type:'line-crossing',region:'line',direction:'forward',points}:{})};
  }
  const rules={role,scope:'rule:write',selectedSource:'9621',actorSha256:hash,route:'/ops/rules',ids,protectedBefore:hash,protectedAfter:hash,fixture,
    assist:{type:'loitering',preset:'doorway',mode:'scenario',writes:0},
    validations:[{kind:'profile',value:'0',state:'error',storedStatus:404,writes:0},
      {kind:'va',value:'',state:'error',storedStatus:404,writes:0}],
    layouts:[320,390,760,1180].map(width=>({width,right:width,left:0,overflow:0,reachable:true})),
    video:{retired:{deleteRequested:true,staleIceStatus:404},frames:3,after:counts,points,directionLabel:'Forward'},
    link,linkTraffic:[link,detach].map(value=>({method:'PUT',path:'/ops/api/views/9622',status:200,
      responseSha256:hash,submitted:value,returned:value})),
    cleanup:{profile:404,template:404,va:404,source:false,view:false,defaultRuleId:'',allowedRuleIds:[],counts}};
  rules.actions=[...Object.keys(ids).flatMap(kind=>['create','update'].map(action=>[kind,action])),
    ...Object.keys(ids).reverse().map(kind=>[kind,'delete'])].map(([kind,action],n)=>{
    const index=action==='create'?0:1,deleting=action==='delete',id=ids[kind];
    const v=deleting?null:projection(kind,index);
    const path='/lab/analysis/'+paths[kind]+'/'+id;
    return {kind,action,input:deleting?{id,confirmationWrites:0}:{id,value:inputs[kind][index]},
      write:{path,method:deleting?'DELETE':'PUT',status:200,responseSha256:hash,
        submitted:structuredClone(v),returned:structuredClone(v)},
      readback:{method:'GET',path,responseSha256:'d'.repeat(64),value:structuredClone(v),status:deleting?404:200},
      audit:{id:'audit-r'+n,area:'rules',action,target:targets[kind]+':'+id,role,actorSha256:hash,responseSha256:hash,
        before:action==='create'?null:projection(kind,deleting?1:0,false),after:deleting?null:projection(kind,index,false)}};
  });
  assert.equal(assertOperatorRules(rules),rules);
  const basic=structuredClone(rules);
  const template=basic.actions[2];
  template.write.submittedKind=template.write.returnedKind=template.readback.ruleKind='basic';
  assertBasicTemplate(basic);
  for(const field of ['submittedKind','returnedKind','ruleKind']){
    const record=field==='ruleKind'?template.readback:template.write;
    record[field]='scenario';
    assert.throws(()=>assertBasicTemplate(basic),/missing fresh basic template/);
    record[field]='basic';
  }
  let rejected = 0;
  for (const [validate, object, edits] of [
    [assertOperatorChannels,channels,[
      v=>v.role='admin',v=>v.phases[1].requests[0].submitted.sourceId='wrong',
      v=>v.phases[1].readback.view.displayName='default',v=>v.phases[2].requests[1].returned.enabled=true,
      v=>v.phases[0].audit.actorSha256='b'.repeat(64),v=>v.validation.writes=1,v=>v.cancellation.writes=1,
      v=>v.distinct.input.viewId=v.distinct.input.sourceId,v=>v.distinct.requests[1].path='/ops/api/views/9701',
      v=>v.distinct.cleanup.view.enabled=true,v=>v.protectedAfter='c'.repeat(64),
      v=>v.fixture.occupancy.canonicalKey.disabled=1]],
    [assertOperatorRules,rules,[
      v=>v.actions[1].readback.value.fps=99,v=>v.actions[4].write.submitted.points=[{x:0.3,y:0.3}],
      v=>v.actions[2].audit.before={id:'wrong'},v=>v.actions[0].audit.role='admin',v=>delete v.video,
      v=>v.cleanup.va=200,v=>v.linkTraffic[1].returned.allowedRuleIds=['99'],
      v=>v.actions[4].input.value='U7 operator line edited',v=>v.validations[1].writes=1,
      v=>v.actions[4].readback.value.direction='reverse',
      v=>v.actions[4].readback.value.points[0].x+=0.005,
      v=>v.actions[4].readback.responseSha256=v.actions[4].write.responseSha256,
      v=>v.actions[4].readback.path='/lab/analysis/va-rules/999',v=>v.video.directionLabel='Reverse']],
  ]) for (const edit of edits) {
    const tampered=structuredClone(object);
    edit(tampered);
    assert.throws(()=>validate(tampered));
    rejected++;
  }
  assert.equal(rejected,26);
  verifyJoin("UI-011",channels);
  verifyJoin("UI-012",rules);
  for (const id of ["RULE-009","RULE-010","RULE-013"]) verifyJoin(id,rules);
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
  if (group!=='events') {
    const rows=[];
    const request=(path,responseSha256)=>rows.push({event:'http-response',method:'GET',path,
      responseSha256,status:200,expectedStatus:200,reason:'expected-status'});
    function preflight(sourceId,viewId,key,proof) {
      const {catalogSha256,...rest}=proof;
      request('/ops/api/sources',rest.responseSha256.sources);
      request('/ops/api/views',rest.responseSha256.views);
      rows.push({event:'fixture-preflight',sourceId,viewId,canonicalKeySha256:digest(key),...rest});
      if(catalogSha256)request('/lab/files',catalogSha256);
    }
    if(group==='channels'){
      preflight(measurement.id,measurement.id,'file:sample_h265.mp4',measurement.fixture);
      preflight('9701','9702','webrtc:u7-operator-distinct-9701',measurement.distinct.fixture);
    } else preflight('9621','9622','file:sample.mp4',measurement.fixture);
    const bytes=Buffer.from(rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
    data.set('VMS-BUNDLE/'+invocationId+'/operator-http.jsonl',bytes);
    observationInputs['operator-http.jsonl']=digest(bytes);
  }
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
    for(const stage of ['expected','selected','submitted'])chain[stage]={...fields};
    const submitted=reviewFields({classification:'unclassified',incidentId:'',incidentStatus:'new',actionTarget:'',
      note:'',correctedFeatureLabel:'',featureAliases:[],reanalysisRequested:false,reanalysisReason:'',...input});
    for(const stage of ['request','response','storage','file','audit'])chain[stage]={...submitted};
    const r={schema:'media-server.v390-ui-runtime-mutation-readback.v1',reviewChain:chain,fixtureId:eventId,method:'PUT',
      endpoint:chain.path,mode:'event-review-joined-record',changed:true,persistedMutationObserved:true,observedPresent:true,
      beforeSha256:digest('before'),observedSha256:digest('after')};
    const check=validatesPersistedMutationReadback;
    for(const stage of ['request','response','storage','file','audit']){
      const bad=structuredClone(r);bad.reviewChain[stage].classification=digest('different');assert(!check(bad));
    }
    assert(check(r));
    const start={...chain,url:'http://localhost'+chain.path,requestBody:{reviewFields:submitted}};
    const response={status:200,actionInvocationId:'a',reviewPut:{role:'operator',fields:submitted}};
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

test('active account reset rejects history, revokes that principal and forces a new login',()=>{
  const account=digest('vms_scope_read');
  const row={before:{account,role:'operator',enabled:true,mustChange:false},
    reused:{status:400,history:true,principal:account,enabled:true,mustChange:false},
    after:{account,role:'operator',enabled:true,mustChange:true},
    request:{method:'POST',status:200,account,control:'#user-reset-password-button',matched:true},
    audit:{role:'admin',target:account,action:'reset-password',confirmed:true},
    login:{status:302,path:'/password/change'},sessionStatus:401,authenticated:false};
  assertPasswordReset(row);
  for(const mutate of [r=>r.before.enabled=false,r=>r.reused.history=false,r=>r.reused.principal=digest('another'),
    r=>r.after.mustChange=false,r=>r.after.enabled=false,r=>r.request.matched=false,r=>r.sessionStatus=200,
    r=>r.audit.action='disable',r=>r.audit.role='operator',r=>r.login.path='/ops']) {
    const v=structuredClone(row);mutate(v);assert.throws(()=>assertPasswordReset(v));
  }
});

test('a missing asset is not a mismatched hook, and playback must be absent',()=>{
  const normal={snapshot:digest('jpeg'),clip:digest('webm')};
  const sample=['snapshot','clip'].map((kind,i)=>{
    const eventId=i?'desk-wrong-time':'desk-wrong-id';
    return {kind,eventId,hookId:i?eventId:'desk-both',storedTime:1000,hookTime:1000-i,bytesSha256:normal[kind],
      method:'GET',requests:1,displayed:true,terminal:'finished',failure:null,
      browser:{calls:1,query:{kind,eventId,channelId:'9001',updateTime:'1000'},steps:['fetch','response:404','abort:AbortError'],players:0},
      transport:['request','response:404','finished'],fulfilled:true,disposed:true,bodySha256:digest('{"error":"event media unavailable"}'),
      query:{kind,eventId,channelId:'9001',updateTime:'1000'},status:404,error:'event media unavailable',playerCount:0};
  });
  assertMediaConflicts(sample,normal);
  const cancelled=structuredClone(sample);
  Object.assign(cancelled[0],{terminal:'failed',failure:'net::ERR_ABORTED',transport:['request','response:404','failed']});
  assertMediaConflicts(cancelled,normal);
  for(const change of [c=>c.failure='net::ERR_FAILED',c=>c.failure=null,c=>c.transport.shift(),
    c=>c.transport.splice(1,1),c=>c.browser.steps.reverse(),c=>c.browser.calls++,c=>c.browser.players++,
    c=>c.browser.query.eventId='other',c=>delete c.browser,c=>c.disposed=false,c=>c.fulfilled=false]){
    const bad=structuredClone(cancelled);change(bad[0]);assert.throws(()=>assertMediaConflicts(bad,normal));
  }
  for (const change of [s=>s.pop(),s=>s[1].playerCount=1,s=>s[0].bytesSha256=null,s=>s[0].hookId=s[0].eventId,
    s=>s[1].requests++,s=>s[1].bodySha256=digest('other'),s=>s[0].displayed=false,s=>s[1].terminal='failed',
    s=>s[1].hookTime=1000,s=>s[1].query.channelId='1']) {
    const bad=structuredClone(sample);change(bad);assert.throws(()=>assertMediaConflicts(bad,normal));
  }
});

test('evidence rejection and a lost committed response remain separate until owner sealing',()=>{
  const source={commit:'1'.repeat(40),tree:'2'.repeat(40)};
  const path='/ops/api/recordings/search/evidence',hit='or:15:search-frame-30',list='/ops/api/recordings/evidence';
  const input={segment:'owned',sha256:digest('fixture')};
  const frame=(kind,hit,pts)=>{
    const id='ep-'+digest(kind);
    return {kind,hit,pts,id,source:input.sha256,png:digest('png-'+kind),file:list+'/'+id+'/assets/0',
      decoded:{width:640,height:360,rgb:digest('rgb-'+kind)}};
  };
  const structured=frame('structured',hit,1e9),scene=frame('visual','frame:5:owned:2000000000',2e9);
  const denied=[list+'?channelId=9001',list+'/'+scene.id,scene.file].map(pathname=>({pathname,status:403}));
  const viewer={id:'VMS-EVIDENCE-DENY',role:'viewer',normal:{role:'viewer'},error:{denied},boundary:{assetDenied:true}};
  const row={id:'VMS-EVIDENCE-PRESERVE',role:'admin',normal:{structured,scene},
    error:{rejected:{hit,path,status:400,originalOnly:'1',packages:0,responseSha256:digest('refused')},
      uncertainAfterCommit:true,logout:401},boundary:{readback:true,writes:[path,path,'/ops/api/recordings/visual-search/evidence']}};
  const run=(statuses,edit=()=>{},tamper=false,change=()=>{})=>{
    const cases=structuredClone([row,viewer]);
    edit(...cases);
    const get=(pathname,status=200)=>({method:'GET',pathname,status});
    const send=i=>({method:'POST',pathname:row.boundary.writes[i],status:statuses[i]});
    const read=item=>[get(list+'/'+item.id),get(item.file)];
    const wire=[get('/ops/api/recordings/search'),send(0),get(list),get(list),send(1),get(list),
      ...read(structured),get('/ops/api/recordings/visual-search'),send(2),...read(scene),
      get(list),...read(scene),...read(structured),...read(scene),get(list,401)];
    change(wire);
    const raw={'evidence-before-cleanup.json':JSON.stringify({source,cleanupPending:true,cases}),
      'recording-before-start.json':JSON.stringify(input),
      'evidence-http.jsonl':wire.map(r=>JSON.stringify(r)).join('\n')};
    const config=JSON.stringify({selection:'--evidence',auth:'auto',serverPid:34,ids:['VMS-EVIDENCE'],recordingInput:input,
      observationInputs:Object.fromEntries(Object.entries(raw).map(([name,data])=>[name,digest(data)]))});
    raw['configuration.json']=config;
    if(tamper) raw['evidence-http.jsonl']+=' ';
    const checks=Object.fromEntries(['normal','error','boundary'].map(k=>[k,{observed:JSON.stringify(cases.map(r=>({id:r.id,observed:r[k]})))}]));
    verifyStoredCases({id:'VMS-EVIDENCE',invocationId:'inv',cases,configuration:digest(config),...source},
      {checks},file=>Buffer.from(raw[file.split('/').at(-1)]));
  };
  const statuses=[400,503,201];
  run(statuses);
  for(const change of [w=>w.pop(),w=>w.splice(6,2),w=>w[14].pathname=structured.file,
    w=>w.splice(0,w.length,...w.filter(r=>r.method==='POST'))])
    assert.throws(()=>run(statuses,undefined,false,change),/wrong evidence exchange/);
  for(const bad of [[503,400,201],[400,201],[400,503,400]]) assert.throws(()=>run(bad));
  for(const edit of [r=>r.error.rejected.hit='different',r=>r.error.rejected.packages=1,
    r=>r.normal.scene.hit='other',r=>r.normal.structured.pts=2e9,r=>r.normal.scene.file=structured.file,
    r=>r.normal.structured.source=digest('another'),r=>r.normal.scene.decoded={},(_,v)=>v.error.denied.pop(),
    (_,v)=>v.error.denied[1]=v.error.denied[0],
    r=>r.error.uncertainAfterCommit=false,r=>r.role='viewer']) assert.throws(()=>run(statuses,edit));
  assert.throws(()=>run(statuses,undefined,true));
});

test('only one completed mandatory TAP observation is eligible',()=>{
  const title='mandatory observation', ok='ok 11 - '+title;
  requireExecutedTap([ok],title);
  for(const rows of [[],['# '+ok],[ok+' # SKIP'],[ok+' # TODO pending'],[ok+' extra'],
    ['not '+ok],[ok,ok],[ok,'not '+ok],[ok,ok+' # skip']]) assert.throws(()=>requireExecutedTap(rows,title));
});

import vm from 'node:vm';
import {isolateDashboardCopy,checkCopiedFilter} from './ops_dashboard_browser.mjs';
import {verifyReviewReturn,verifyHandoff,observeHandoff,assertLedgerMedia,collectReturns} from './events_browser.mjs';

test('종료 작업의 첫 실패와 후속 실패는 거부 순서로 함께 보존한다',async()=>{
  const errors=[];
  let fail;
  const deferred=new Promise((_,reject)=>{fail=reject;});
  const result=collectReturns([deferred,Promise.reject(new Error('first')),true],errors);
  await Promise.resolve();
  fail(new Error('later'));
  assert.deepEqual(await result,[null,null,true]);
  assert.deepEqual(errors.map(e=>e.message),['first','later']);
});
import {verifyEventDrain} from './product_shutdown.mjs';
import {primaryCoordinate} from '../../scripts/internal/current_feature_registry.mjs';

test('실제 복사 함수의 이벤트, 선택 영역, 비동기 쓰기 순서와 내용 및 해제',async()=>{
  const source=bytes('src/ingress/product_ui_page_scripts.cpp').toString();
  const block=source.slice(source.indexOf('async function opsRulesCopyText('),source.indexOf('function opsRulesCurrentVaOutputContext('));
  const text='http://127.0.0.1:9000/ops/dashboard#incidentQ=event&incidentSource=event-record';
  for(const method of ['event','textarea','writeText']){
    const handlers=new Set();
    const document={activeElement:null,body:{appendChild(){}},createElement:()=>new TextArea(),
      addEventListener:(_,fn)=>handlers.add(fn),removeEventListener:(_,fn)=>handlers.delete(fn),
      dispatchEvent:e=>{for(const fn of handlers)fn(e);}};
    class TextArea {
      style={};isConnected=true;
      focus(){document.activeElement=this;}
      setAttribute(){} select(){}
      setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=method==='writeText'?0:b;}
      dispatchEvent(e){document.dispatchEvent(e);}
      remove(){this.isConnected=false;document.activeElement=null;}
    }
    class ClipboardEvent {
      constructor(name,init){if(method==='event')this.clipboardData=init.clipboardData;}
      preventDefault(){this.defaultPrevented=true;}
    }
    class DataTransfer {
      setData(type,text){assert.equal(type,'text/plain');this.text=text;}
      getData(type){assert.equal(type,'text/plain');return this.text;}
    }
    const context={document,navigator:{},window:{isSecureContext:true,focus(){}},HTMLTextAreaElement:TextArea,
      ClipboardEvent,DataTransfer};
    vm.runInNewContext(block+';('+isolateDashboardCopy.toString()+')()',context);
    await context.opsRulesCopyText(text);
    const data=context.window.__dashboardCopy;
    const sample=JSON.parse(JSON.stringify(data));
    assert.equal(checkCopiedFilter(sample,text).method,method);
    assert.throws(()=>checkCopiedFilter(sample,text+'?changed'));
    sample.writes.push(sample.writes[0]);
    assert.throws(()=>checkCopiedFilter(sample,text));
    data.dispose();
    assert(!handlers.size && !('execCommand' in document) && !('clipboard' in context.navigator));
  }
});

test('검토 전송의 세션과 유휴 만료를 같은 기산점에서 독립 대조한다',()=>{
  const initial={activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps:0,httpEgressSessions:0,
    clientSessionAliases:0,whipPublishSessions:0,activePublishSources:0,activeMetadataClients:0,
    resourceActiveStreams:0,registryActiveStreams:0,idle:true};
  const proof={owner:'rtsp-before',logicalAt:30,idleAt:10050,samples:[
    {...initial,elapsedMs:1,activeSessions:1,idle:false},
    {...initial,elapsedMs:30,registryActiveStreams:1,idle:false},
    {...initial,elapsedMs:10050}]};
  const check=p=>verifyReviewReturn(p,'rtsp-before');
  check(proof);
  for(const mutate of [p=>p.owner='webrtc-before',p=>p.samples[2].elapsedMs=12001,
    p=>p.samples[1].elapsedMs=p.logicalAt=9001,p=>p.samples[1].elapsedMs=1,p=>p.samples[2].activeAnalysisTaps=1,
    p=>delete p.samples[0].clientSessionAliases,p=>p.samples[2].idle=false,p=>p.samples[2].httpEgressSessions=1,
    p=>p.samples[2].resourceActiveStreams=1,p=>p.samples.pop()]){
    const p=structuredClone(proof);mutate(p);assert.throws(()=>check(p));
  }
});

test('전송부터 다음 진입까지 같은 서버의 등록 해제와 유예 반환을 분리한다',async()=>{
  const counters={sharedStreamSubscriberAddedCount:2,sharedStreamSubscriberRemovedCount:2,
    analysisTapCreatedCount:1,analysisTapAttachedCount:1,analysisTapDetachedCount:1};
  const initial={activeSessions:0,resourceActiveSessions:0,activeAnalysisTaps:0,httpEgressSessions:0,
    clientSessionAliases:0,whipPublishSessions:0,activePublishSources:0,activeMetadataClients:0,
    resourceActiveStreams:0,registryActiveStreams:0,idle:true};
  const origin='http://127.0.0.1:12446';
  const old=global.fetch;
  try{
    for(const owner of ['verify-ws-metadata','verify-webrtc-va-metadata','integrated-smoke','external-turn-hard-gate']){
      let count=0;
      global.fetch=async url=>{
        assert.equal(url,origin+'/lab/runtime/status');
        const life=count++ ? initial : {...initial,idle:false,resourceActiveStreams:1,registryActiveStreams:1};
        return Response.json({ok:true,debugCounters:counters,sessionManager:life,sourceLifecycle:life,
          webrtcHttp:{egressSessions:0,publishSessions:0,metadataSideChannel:{activeSseClients:0,activeWebSocketClients:0},
            metadataDataChannel:{sessions:[]}}});
      };
      const args=[owner,78,origin,'same'];
      const proof=await observeHandoff(...args,process.hrtime.bigint(),()=>true,()=>{});
      assert.equal(count,2);
      const evidence=JSON.parse(JSON.stringify(proof));
      verifyHandoff(evidence,...args);
      for(const change of [p=>p.pid++,p=>p.samples[0].pid++,p=>p.invocation='other',
          p=>delete p.samples[1].activity.analysisTapDetachedCount,
          p=>p.samples[1].activity.sharedStreamSubscriberRemovedCount--,
          p=>p.samples[1].resourceActiveStreams=1,p=>p.samples[1].activeSessions=1,
          p=>p.samples[1].activeMetadataClients=1,p=>p.samples[1].elapsedMs=p.idleAt=12001]){
        const other=structuredClone(evidence);
        change(other);assert.throws(()=>verifyHandoff(other,...args));
      }
      const good=JSON.parse(await (await global.fetch(origin+'/lab/runtime/status')).text());
      for(const change of [s=>s.debugCounters.analysisTapAttachedCount++,s=>delete s.debugCounters.analysisTapAttachedCount,
        s=>delete s.webrtcHttp.metadataDataChannel]){
        const wrong=structuredClone(good),reports=[];
        change(wrong);
        global.fetch=async()=>Response.json(wrong);
        await assert.rejects(observeHandoff(...args,process.hrtime.bigint(),()=>true,(_,v)=>reports.push(v)));
        assert.equal(reports.length,1);
        const row=reports[0].partial??reports[0].samples.at(-1);
        assert.equal(row.http,200);
        assert.equal(row.activity.analysisTapDetachedCount,1);
        assert.equal(row.sha256,createHash('sha256').update(JSON.stringify(wrong)).digest('hex'));
      }
      await assert.rejects(observeHandoff(...args,process.hrtime.bigint()-12000000001n,()=>true,()=>{}));
      await assert.rejects(observeHandoff(...args,process.hrtime.bigint(),()=>false,()=>{}));
    }
  }finally{global.fetch=old;}
});

test('접수한 사건과 화면용 입력을 구분하고 PID별 접수 순서와 종료를 검사한다',()=>{
  const stop={truncated:false,events:[{signal:15,ns:2},{stage:'storage-finish',edge:'end',ns:6}]};
  const roles=['viewer','admin'].map(role=>({role,boundary:{eventSeeds:[0,1].map(i=>({
    id:'vms-live-abc-'+role+'-'+i,sha256:digest(role+i)}))}}));
  const id='evt_1_2';
  const proof={pid:52,ledger:[...roles.flatMap(r=>r.boundary.eventSeeds),{id,sha256:digest(id)}],
    events:['accepted','stop','stored','returned'].map((edge,i)=>({edge,id,ns:i+1,sequence:i+1,
      accepted:1,stored:i>=2?1:0,dropped:0,failed:0,queue:0,inFlight:0,stopping:i>0}))};
  const check=p=>verifyEventDrain(p,stop,'abc',roles);
  assert.equal(check(proof),1);
  for(const mutate of [p=>p.ledger[1].sha256=digest('other'),p=>p.events[2].id='evt_0_2',
    p=>p.events[3].inFlight=1,p=>p.events[3].ns=7,p=>p.ledger.pop(),p=>p.ledger.push(p.ledger[0]),
    p=>p.events.pop(),p=>p.events[0].sequence=0,p=>p.events[2].failed=1]){
    const p=structuredClone(proof);mutate(p);assert.throws(()=>check(p));
  }
});

test('공식 자식은 같은 역할, 경로와 실제 값 좌표에서만 인용한다',()=>{
  const owner={id:'UI-035',role:'operator',route:'/ops/events'};
  const children=new Map([[owner.id,{...owner,actionId:'save',sha256:digest('summary'),
    traceSha256:digest('action'),observed:{after:{text:'saved'}}}]]);
  const ref=primaryCoordinate(children,owner,['after','text']);
  assert.equal(ref.valueSha256,digest(JSON.stringify('saved')));
  for(const change of [{id:'UI-037'},{role:'viewer'},{route:'/ops/home'}]){
    assert.throws(()=>primaryCoordinate(children,{...owner,...change},ref.path));
  }
  for(const path of [[],['status'],['after','constructor']])assert.throws(()=>primaryCoordinate(children,owner,path));
});

test('임시·고아 파일의 검색과 내보내기 및 JPEG·PPM 연결을 구별한다',()=>{
  const input={snapshot:digest('a'),ledger:{orphan:digest('b'),pending:digest('c'),legacy:digest('d')}};
  const filters={snapshot:['both','stale','wrong-id','legacy'],searches:['pending','orphan','both','legacy'].map(id=>
    ({id,visible:['both','legacy'].includes(id)?['desk-'+id]:[]}))};
  const rows=[['pending','both',404,400,null],['orphan','both',404,200,400],['legacy','legacy',null,200,200],
    ['both','both',200,200,200]].map(([id,event,play,issue,download])=>({id,event,play,issue,download,
      asset:input.ledger[id]??input.snapshot,embedded:download===200,bound:download===200,digest:digest(id)}));
  assertLedgerMedia(rows,input,filters);
  filters.searches[1].visible.push('desk-orphan');
  assert.throws(()=>assertLedgerMedia(rows,input,filters));
});

// 상세 사진과 목록 사진은 같은 API를 쓴다. URL이 같아도 다른 요청의 중단은 증거가 아니다.
test('상세 사진의 취소는 실제로 보류한 요청에만 결속한다',async()=>{
  const url='http://127.0.0.1/ops/api/events/media?eventId=desk-both&channelId=9001&updateTime=1000&kind=snapshot';
  const held={url:()=>url,failure:()=>({errorText:'net::ERR_ABORTED'})};
  for(const candidate of [held,{...held},{...held,url:()=>url.replace('desk-both','desk-stale')}]) {
    const page={
      url:()=>url,
      route(match,handler) {
        assert(match(new URL(url)));
        void handler({request:()=>held,fetch:()=>({status:()=>200}),fulfill:()=>{}});
      },
      unroute(){},
      locator:()=>({click(){},waitFor(){},count:()=>0}),
      waitForEvent(event,match){
        assert.equal(event,'requestfailed');
        if (!match(candidate)) throw Error('unrelated cancellation');
        return candidate;
      }
    };
    if(candidate===held)assert.equal(await cancelSnapshot(page,{anchor:0}),'net::ERR_ABORTED');
    else await assert.rejects(cancelSnapshot(page,{anchor:0}),/unrelated cancellation/);
  }
});

test('누락 사진 404는 해당 사건의 채널과 시각이 모두 맞아야 한다',()=>{
  const path='http://127.0.0.1/ops/api/events/media?eventId=desk-stale&channelId=9001&updateTime=1000&kind=snapshot';
  assert(missingSnapshot(new URL(path),{anchor:0}));
  for(const [before,after] of [['desk-stale','desk-wrong-id'],['9001','9002'],['1000','1001'],['snapshot','clip']])
    assert(!missingSnapshot(new URL(path.replace(before,after)),{anchor:0}));
});
