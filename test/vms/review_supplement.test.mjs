// 파일 용도: 보완 관측에서 집계·비노출·초안 계약 위반을 거부하는지 오프라인으로 확인한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {verifyTransportActions,verifyDraft,verifyIntake,correctionAudit,finishContexts,verifyOriginal,verifyViewerEvent,
  verifyViewerText,denialReadback} from './review_supplement_browser.mjs';
import {
  assertReviewEventTransport,bindReviewEventPost,verifyReviewEventWire,verifyReviewMetadataTranscript,verifyReviewRtspFrames,
} from './events_browser.mjs';

test('transport actions bind the draft to one persisted attempt and unchanged client and stores',()=>{
  const raw=value=>{
    const bytes=Buffer.from(JSON.stringify(value));
    return {bodyBase64:bytes.toString('base64'),sha256:createHash('sha256').update(bytes).digest('hex')};
  };
  const http=(route,value)=>({route,status:200,...raw(value)});
  const eventId='offline',route='/ops/api/alerts/deliveries/dry-run';
  const draft={id:'transport-draft-038',label:'draft-only-038',kind:'webhook',enabled:true,
    endpoint:'https://alerts.example.invalid/transport-draft-038',retryMax:3,retryBackoffMs:2000,eventId};
  const event={eventId,eventType:'intrusion',sourceId:'sample'};
  const flags={externalDeliveryPerformed:false,eventPostPayloadChanged:false};
  const preview={schema:'media-server.ops.alert-delivery-payload-preview.v1',deliveryId:draft.id,kind:draft.kind,
    label:draft.label,payloadRedacted:true,event,body:{...event,deliveryId:draft.id,kind:draft.kind,
      endpoint:'[redacted-alert-target]'},...flags};
  const attempt={schema:'media-server.ops.alert-delivery-attempt.v1',deliveryId:draft.id,eventId,dryRun:true,
    payloadPreview:preview,...flags,status:'dry-run',transport:'dry-run',kind:draft.kind,
    retryPolicy:{maxAttempts:3,backoffMs:2000,bounded:true},attemptedAtMs:1};
  const payload={schema:'media-server.ops.alert-delivery-dry-run.v1',status:'ops-alert-delivery-dry-run',dryRun:true,
    ...flags,audit:{action:'alert-delivery-dry-run'},contract:{separateFromEventPostPayload:true},
    payloadPreviews:[preview],attempts:[attempt]};
  const events=Object.fromEntries(['eventDigest','resolutionDigest','incidentDigest','followUpDigest','sourceStatusDigest',
    'maintenanceDigest','clientImpactForecast','clientOperationsNotice','clientActionNoticePreview']
    .map(key=>[key,{eventPostPayloadChanged:false}]));
  const before={targets:null,client:http('/client/api/views/9001/events?limit=20',{events}),
    stores:Object.fromEntries(['analysis.json','events.jsonl','sources.json','views.json'].map(k=>[k,raw(k).sha256]))};
  const dashboard=[http('/ops/api/runtime/status',{sessionManager:{},sourceLifecycle:{},webrtcHttp:{}}),
    http('/ops/api/source-health',{sourceHealth:[]}),http('/ops/api/events/status?limit=5&includeArchives=1',{records:{records:[]}})];
  const actions={role:'operator',request:{method:'POST',route,body:draft},response:http(route,payload),
    attempt:raw(attempt),dashboard,before,after:structuredClone(before)};
  verifyTransportActions(actions,eventId);
  for(const change of [{role:'viewer'},{attempt:raw({...attempt,eventId:'another'})},{dashboard:dashboard.slice(1)},
    {response:http(route,{...payload,attempts:[]})},{after:{...before,targets:raw('written').sha256}},
    {before:{...before,client:http(before.client.route,{events:{...events,dryRun:true}})}}]){
    assert.throws(()=>verifyTransportActions({...actions,...change},eventId));
  }
});

test('metadata validation requires two fresh packets of the expected transport, source and event',() => {
  const sourceKey = 'file::fixture.mp4', ruleId = '9761', privateValues = ['review-only-note'];
  for (const transport of ['sse','ws','datachannel']) {
    const dataChannel = transport === 'datachannel';
    const schema = dataChannel ? 'media-server.webrtc.va-metadata.v1' : 'media-server.va.runtime-metadata.v1';
    const event = {ruleId,eventType:'presence',className:'person',classId:0,status:'start',eventId:'',trackId:1,confidence:0.75};
    const frame = {schema,streamId:sourceKey,frameId:1,pts:1000000,timestampMs:1,tracks:[],events:[event],
      ...(dataChannel && {metadataSequence:1,syncStatus:'exact'}),
      ...(!dataChannel && {source:{key:sourceKey,sourceKind:'file'},scenarios:[]})};
    const next = {...frame,frameId:2,pts:2000000,timestampMs:2,...(dataChannel && {metadataSequence:2})};
    const verify = values => verifyReviewMetadataTranscript(values.map(value => JSON.stringify(value)),{
      transport,sourceKey,privateValues,ruleId,tapId:'owned',
    });
    const witness = verify([frame,next]);
    for(const field of [{dryRun:true},{payloadPreviews:[]},{attempts:[]},{sparkline:[]}]){
      assert.throws(()=>verify([frame,{...next,...field}]),/field sent in event transport/);
    }
    if(dataChannel) {
      const pending={...frame,streamId:'owned',channelId:'owned',syncStatus:'missing',
        analysisPtsMs:0,syncDeltaMs:0,frameId:0,events:[]};
      const repeated={...frame,syncStatus:'fallback-latest',metadataSequence:3};
      const samples=[pending,{...frame,metadataSequence:2},repeated,{...next,metadataSequence:4}];
      assert.deepEqual(verify(samples).fresh,[1,3]);
      for(const value of [{...pending,streamId:'other'},{...pending,note:'private'}, {...pending,events:[event]}]) {
        assert.throws(()=>verify([value,...samples.slice(1)]));
      }
      assert.throws(()=>verify(samples.slice(0,3)));
      assert.throws(()=>verify([frame,{...repeated,pts:2000000,timestampMs:2},samples[3]]));
      assert.throws(()=>verify([frame,{...repeated,identity:privateValues[0]},samples[3]]));
    }
    for (const change of [{trackId:null},{status:'unknown'},{classId:1},{eventId:null},{ruleId:'foreign'}]) {
      const events=[{...event,...change}];
      assert.throws(()=>verify([{...frame,events},{...next,events}]));
    }
    assert.equal(witness.transport,transport);
    assert.equal(witness.eventObserved,true);
    assert.deepEqual(JSON.parse(Buffer.from(witness.frames[1].bodyBase64,'base64')),next);
    for (const values of [[],[frame],[frame,frame],[next,frame],
      [frame,{...next,streamId:'other'}],[frame,{...next,schema:'other'}],
      [frame,{...next,tracks:[{label:privateValues[0]}]}],[frame,{...next,events:[{incidentStatus:'in-progress'}]}],
      [frame,{...next,events:[{...event,eventType:'other'}]}],
      [{...frame,events:[]},{...next,events:[]}]]) assert.throws(() => verify(values));
  }
});

test('RTSP media witness requires advancing decoded frames and output changes',() => {
  const row = (pts,digit) => `0, ${pts}, ${pts}, 1, 1024, ${digit.repeat(64)}`;
  const format = rows => ['#tb 0: 1/30',...rows].join('\n');
  const good = [row(0,'a'),row(1,'b'),row(2,'b')];
  assert.equal(verifyReviewRtspFrames(format(good)).frames.length,3);
  for (const rows of [good.slice(0,2),[row(0,'a'),row(1,'a'),row(2,'a')],[row(0,'a'),row(0,'b'),row(2,'b')]]) {
    assert.throws(() => verifyReviewRtspFrames(format(rows)));
  }
});

test('event POST wire preserves the frozen fields and excludes protected review values',() => {
  const timestampMs = 1800000000000;
  const payload = {schema:'media-server.va.event.v1',eventId:'evt_1800000000000_1',
    timestamp:new Date(timestampMs).toISOString(),timestampMs,
    source:{key:'file::fixture.mp4',profileKey:'profile',sourceKind:'file',route:'http',clientId:'tap',pts:1500000000},
    rule:{id:'9761',type:'presence'},object:{trackId:1,classId:0,class:'person',confidence:0.75,
      bbox:{x:0,y:0.1,width:0.4,height:0.6}},
    action:{highlight:{enabled:true,mode:'blink',color:'#ff0000',durationMs:100},
      post:{enabled:true,method:'POST',payloadFormat:'media-server.va.event.v1'}}};
  const markers = ['review-post-only-note','local-two'];
  const verify = value => verifyReviewEventWire(Buffer.from(JSON.stringify(value)),markers);
  assert.deepEqual(verify(payload),payload);
  for (const edit of [
    value => { value.action.note = 'private'; },
    value => { value.object.class = markers[1]; },
    value => { value.rule.correctedFeatureLabel = 'private'; },
    value => { value.action.post.incidentStatus = 'in-progress'; },
    value => { value.source.extra = 'unexpected'; },
    value => { delete value.object.confidence; },
  ]) {
    const bad = structuredClone(payload);
    edit(bad);
    assert.throws(() => verify(bad));
  }
  assert.throws(() => assertReviewEventTransport({known:{eventMetadata:{reanalysisRequested:true}}},markers));
  const post = payload.object;
  const event = {ruleId:payload.rule.id,type:payload.rule.type,
    object:{trackId:post.trackId,classId:post.classId,label:post.class,score:post.confidence,box:post.bbox},
    action:{highlight:payload.action.highlight,post:{enabled:true}}};
  const dispatched = {events:[event],result:{sourceKey:payload.source.key,pts:payload.source.pts,profileKey:payload.source.profileKey,
    context:{sourceKind:'file',route:'http',clientId:'tap'}}};
  const record = {eventId:'stored-occurrence',eventType:'presence',streamId:payload.source.key,updateTime:1500,trackId:1,
    classId:0,className:'person',confidence:0.75,metadata:{ruleId:'9761',vlmEvidenceRefs:{bboxCrop:{bbox:post.bbox}}}};
  assert.equal(bindReviewEventPost(dispatched,payload,record),event);
  for (const bad of [[],[event,event],[{...event,type:'other'}]]) {
    assert.throws(() => bindReviewEventPost({...dispatched,events:bad},payload,record));
  }
  assert.throws(() => bindReviewEventPost(dispatched,payload,{...record,updateTime:1501}));
  assert.throws(() => bindReviewEventPost(dispatched,payload,{...record,streamId:'file::other.mp4'}));
});

test('viewer must receive the reviewed event once with its original type and times',() => {
  const anchor = 1800000000000;
  const event = {eventId:'desk-both',eventType:'Intrusion',status:'ended',startTime:anchor,
    updateTime:anchor+1000,endTime:anchor+1000};
  const data = {ok:true,view:{viewId:'9001',sourceId:'9001'},
    events:{provided:true,storageEnabled:true,error:'',recent:[event]}};
  assert.deepEqual(verifyViewerEvent(data,anchor),event);
  for (const recent of [[],[event,event],[{...event,eventId:'other'}],[{...event,eventType:'LineCrossing'}],
    [{...event,updateTime:anchor}]]) {
    assert.throws(() => verifyViewerEvent({...data,events:{...data.events,recent}},anchor));
  }
  assert.throws(() => verifyViewerEvent({...data,view:{viewId:'9001',sourceId:'9002'}},anchor));
});

test('viewer response, attribute and denial checks catch each private value independently',() => {
  const source = {file:'camera.mp4',canonicalSourceKey:'file:camera.mp4'};
  verifyViewerText('desk-both Intrusion operator note 숨김',source);
  for (const value of ['local-one','local-two','local-private-note','incident:desk-both','operator-follow-up',
    'in-progress','local-correction','local-reanalysis','reanalysisRequested','featureAliases','actionTarget',
    'camera.mp4','file:camera.mp4','camera%2Emp4','desk-both.snapshot.jpg','event-clip.webm']) {
    assert.throws(() => verifyViewerText(JSON.stringify({title:value}),source));
  }
});

test('event-files binds exactly one complete original to the seeded segment and channel',() => {
  const input = {segment:'seeded'};
  const original = {kind:'original',segmentId:input.segment};
  const result = {channelId:'9001',incomplete:false,items:[original]};
  verifyOriginal(input,result);
  for (const delta of [{channelId:'9002'},{incomplete:true},{items:[]},{items:[original,original]},
    {items:[{...original,kind:'clip'}]},{items:[{...original,segmentId:'other'}]}]) {
    assert.throws(() => verifyOriginal(input,{...result,...delta}));
  }
});

test('denial evidence binds the checked body, including content outside the visible reason',() => {
  const source = {file:'camera.mp4',canonicalSourceKey:'file:camera.mp4'};
  const json = text => denialReadback(Buffer.from(text),'application/json',source);
  const html = text => denialReadback(Buffer.from(text),'text/html; charset=utf-8',source);
  const first = json('{"error":"forbidden"}');
  assert.equal(first.reason,'forbidden');
  assert.notEqual(first.bodySha256,json('{ "error":"forbidden" }').bodySha256);
  assert.equal(html('<h1>접근 거부</h1><p>운영 화면</p>').reason,'운영 화면');
  assert.throws(() => html('<h1>접근 거부</h1><p>운영 화면</p><i title="local-two"></i>'));
  assert.throws(() => json('{"error":"forbidden","detail":"local-\\u006fne"}'));
  assert.throws(() => json('{}'));
});

test('draft binds event and approval, and rejects registry writes or replay',() => {
  const item = {eventId:'desk-both',approvalState:'approval-required',validationState:'ready-for-approval',
    manualApprovalRequired:true,validationSummary:{fullReplayEngineExecuted:false},
    stagedDraft:{noAutoSave:true,noAutoApply:true,ruleRegistryWritePerformed:false,profileRegistryWritePerformed:false,
      manualDraftRoute:'/ops/rules?draftEventId=desk-both&whatIfPreview=1&approvalDraft=1&approvalState=approval-required'}};
  const model = {items:[item],contract:{runtimeVlmCallPerformed:false,cloudProviderApiCalled:false}};
  verifyDraft(model);
  for (const mutate of [r => {r.stagedDraft.manualDraftRoute='/ops/rules';},
    r => {r.stagedDraft.profileRegistryWritePerformed=true;},
    r => {r.validationSummary.fullReplayEngineExecuted=true;},
    r => {r.approvalState='blocked';}]) {
    const changed = structuredClone(model);
    mutate(changed.items[0]);
    assert.throws(() => verifyDraft(changed));
  }
});

test('intake binds all four rows, totals, redaction and missing credentials',() => {
  const redaction = {credentialMaterialExposed:false,sourceUrlMaterialExposed:false,rawEvidenceMaterialExposed:false,
    debugMaterialExposed:false,providerMaterialExposed:false,endpointCredentialFieldPassClaimed:false};
  const items = ['desk-both','desk-missing','desk-stale','desk-clip'].map(eventId => {
    const required = eventId === 'desk-both';
    const intake = eventId === 'desk-missing' ? 'blocked' : 'passed';
    const smoke = required ? 'blocked' : 'not-run';
    return {eventId,sourceId:'9001',redaction,releaseSafeEvidenceIntake:{rawEvidenceIncluded:false},
      evidenceIntakeStatus:intake,sourceHealthReadiness:'not-run',fieldSmokeStatus:smoke,
      endpointCredentialRequired:required,fieldSmokeCredentialStatus:required ? 'required-not-provided' : 'not-required',
      preconditions:[{type:'redacted-evidence-intake',status:intake},
        {type:'source-health-recheck',status:'not-run',operatorFollowUpRequired:true},
        {type:'field-smoke-precondition',status:smoke}]};
  });
  const model = {schema:'media-server.ops.evidence-intake-field-readiness.v1',itemCount:4,items,
    readinessCounts:{passed:3,failed:0,blocked:2,notRun:7},contract:redaction};
  verifyIntake(model);
  for (const mutate of [m => {m.readinessCounts.notRun=8;},m => {m.items[0].fieldSmokeStatus='passed';},
    m => {m.items[1]=m.items[0];},m => {m.items[0].redaction.credentialMaterialExposed=true;},
    m => {m.items[0].raw='desk-both.snapshot.jpg';},m => {m.items[1].preconditions.pop();}]) {
    const changed = structuredClone(model);
    mutate(changed);
    assert.throws(() => verifyIntake(changed));
  }
});

test('correction audit binds the operator, event, saved values and unique storage row',() => {
  const entry = {id:'a',action:'operator-feature-correction-update',target:'event:desk-both',role:'operator',actor:'op',
    after:{eventId:'desk-both',correctedFeatureLabel:'local-correction',featureAliases:['local-one','local-two'],
      reanalysisRequested:true,reanalysisReason:'local-reanalysis'}};
  assert.deepEqual(correctionAudit([entry],[entry],'op'),entry);
  for (const delta of [{actor:'other'},{target:'event:other'},{action:'incident-action-update'},
    {after:{...entry.after,reanalysisRequested:false}}]) {
    const changed = {...entry,...delta};
    assert.throws(() => correctionAudit([changed],[changed],'op'));
  }
  assert.throws(() => correctionAudit([entry],[],'op'));
  assert.throws(() => correctionAudit([entry],[entry,entry],'op'));
});

test('context cleanup preserves the first failure, closes peers and checks late errors',async () => {
  const first = new Error('observation'), second = new Error('close');
  let closed = false;
  await assert.rejects(finishContexts([{close(){throw second;}},{async close(){closed=true;}}],first,[],[]),
    error => error.cause === first && error.errors[1] === second);
  assert(closed);
  const rejected = [];
  await assert.rejects(finishContexts([{close(){rejected.push(['http']);}}],null,[],rejected));
  await assert.rejects(finishContexts([],null,['page'],[]));
  await finishContexts([],null,[],[]);
});
