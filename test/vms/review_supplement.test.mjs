// 파일 용도: 보완 관측에서 집계·비노출·초안 계약 위반을 거부하는지 오프라인으로 확인한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyDraft,verifyIntake,correctionAudit,finishContexts,verifyOriginal,verifyViewerEvent,
  verifyViewerText,denialReadback} from './review_supplement_browser.mjs';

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
