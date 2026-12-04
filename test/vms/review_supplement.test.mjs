// 파일 용도: 보완 관측에서 집계·비노출·초안 계약 위반을 거부하는지 오프라인으로 확인한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {verifyDraft,verifyIntake,correctionAudit,finishContexts} from './review_supplement_browser.mjs';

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
