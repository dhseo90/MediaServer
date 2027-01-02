// 파일 용도: 실제 주 조작의 공개 가능한 필드와 안정화 시 역할별 관측 대상을 정한다.
// 기대값은 현행 기능 정의가 소유한다. 같은 표본을 공유해도 조건별 독립 판정은 별개다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {createRequire} from 'node:module';
import {exactRuntimeOracleFor} from './v390_ui_exact_oracle_catalog.mjs';
import {responseDerivedDomProjectionContractFor} from './v390_ui_exact_event_oracle_evaluator.mjs';
import {domSnapshotDigest, validReviewChain, reviewFields, validatesPersistedMutationReadback} from './v390_ui_completion_oracle_lib.mjs';

let exactCases;
export function registeredExactCase(id) {
  exactCases ??= new Map(JSON.parse(fs.readFileSync(
    new URL('../../test/fixtures/v390_ui_native_exact_cases.json', import.meta.url), 'utf8',
  )).cases.map(row => [row.caseId, row]));
  return exactCases.get(id);
}

function index(groups) {
  const entries=new Map();
  for(const [group,values] of Object.entries(groups)) for(const id of values.trim().split(/\s+/)) {
    assert(!entries.has(id),'duplicate observation owner '+id);
    entries.set(id,group);
  }
  return entries;
}


// 공식 주 조작의 화면과 같은 사용자의 공개 응답을 연결한다. 본문과 자격 자료 대신
// 해당 조작에 필요한 공개 값, 화면 좌표, 비노출 대조 건수만 원래 주 조작 원본에 둔다.
// 실제 조치 없이 생산하는 승인·요청·영수증의 연결 기준은 안정화와 화면이 공유한다.
export function actionReferences(receipt,i,screen=false){
  const route=suffix=>'/ops/api/actions/'+suffix;
  const dimension=['capability','approval','fieldEvidence','sourceHealth','clientImpact','duplicateRequest'][i];
  const source=['readinessRef','recheckRequest','sourceHealthRecheck','dryExecutionResultEnvelope','executionPreview'][i%5];
  const outcome='outcomeObserver:v380:'+(i+1);
  const pilotState=['ready','not-run','not-run','not-run','blocked'][i%5];
  const noticeState=['ready','draft','redacted','not-run','blocked','not-run'][i];
  const draftState=['ready','draft','draft','blocked','review-needed','not-run'][i];
  const expected=receipt?{
    releaseSafeLabel:'releaseSafe=true; bundlePersisted=false; artifactFileWritePerformed=false',
    handoffRefs:['request-ledger','approval-decision-gate','readiness-preflight','source-recheck-pilot','outcome-reconciliation'].map(route),
    redactionReview:['client-notice-redaction:'+['readinessRef','viewerSafeNoticeDraft','noticeDraft','queuePreview','deliveryBlocker','pilotRef'][i],
      'rule-draft-redaction:'+['readinessRef','ruleThresholdCandidate','scenarioCandidate','draftPackage','reviewChecklist','noticeDraftRef'][i],
      'raw-locator-excluded','credential-material-excluded','raw-diagnostic-json-excluded'],
    redactionSummary:'redacted: operator, source locator, credential, raw diagnostic, internal blocker detail excluded',
    handoffMap:'release-safe-handoff: ops-reviewer -> release-notes-source',
    receiptBundleId:'receiptBundle:v380:'+(i+1),receiptState:'redacted-release-safe',
    actionRequestRef:'request-to-receipt:'+['actionRequestId','siteId','runbookId','requestedBy','status','createdAt'][i],
    approvalDecisionRef:'approval-to-receipt:'+['approve','hold','reject','field-needed'][i%4],
    readinessRef:'readiness-to-receipt:'+dimension,executionCandidateRef:'candidate-to-receipt:'+source,
    outcomeDiffRef:'outcome-diff-to-receipt:'+outcome,
  }:{
    pendingReason:'actionExecutionPerformed=false; sourceRecheckExecuted=false; observedOutcomeRef=not-run',
    observerSignals:['readiness-to-outcome:pending','candidate-to-observed-outcome:pending','source-outcome-diff:not-run',
      'event-record-outcome-diff:not-run','client-impact-outcome-diff:not-run','rule-draft-outcome-diff:not-run'],
    evidenceRefs:[...['request-ledger','readiness-preflight','source-recheck-pilot','client-notice-draft-queue','rule-draft-package'].map(route),'future-action-receipt'],
    outcomeObserverId:outcome,actionRequestRef:'actionRequestRef:actionRequestId',
    readinessRef:route('readiness-preflight')+'#'+dimension,executionCandidateRef:'executionCandidateRef:'+source,
    observedOutcomeRef:'observedOutcomeRef:not-run:future-action-receipt',reconciliationStatus:'pending-observation',
    sourceOutcomeDiff:'source-outcome-diff: readiness-to-outcome '+pilotState+' -> observed:not-run',
    clientImpactOutcomeDiff:'client-impact-outcome-diff: '+noticeState+' -> clientNoticeSent=false',
    ruleDraftOutcomeDiff:'rule-draft-outcome-diff: '+draftState+' -> ruleApplyPerformed=false',
    eventRecordOutcomeDiff:'event-record-outcome-diff: candidate-to-observed-outcome no EventRecord write',
  };
  if(!screen){
    // #54의 배열은 별도의 순서 판독에서 비교한다.
    for(const k of ['releaseSafeLabel','handoffRefs','redactionReview','pendingReason','observerSignals','evidenceRefs'])delete expected[k];
  }
  return expected;
}

// 각 투영의 대상 행은 같은 조작의 API 응답, 별도 재조회 및 실제 표시 셀에서 각각 읽는다.
// 원본 이름과 안내문은 저장하지 않는다. 두 응답의 실행 경계는 각각 확인한다.
const deskPlan=new Map();
function desk(ids,version,api,schema,field,panel,attr,limit,guards,values){
  const root=({350:'live-operations/',360:'live-operations/simulation/',370:'site-operations/',380:'actions/',390:''})[version];
  for(const id of ids.split(' '))deskPlan.set(id,{route:'/ops/api/'+root+api,schema:'media-server.ops.v'+version+'-'+schema+'.v1',
    field,panel:'#dash'+panel,attr:'data-v'+version+'-'+attr,limit,guards:guards.split(' '),values});
}
const join=(a,n)=>a.slice(0,n).join(', '),triple=(a,b,c)=>a+' / '+b+' / '+c;
const side='defaultEnabled vlmProviderCallPerformed vlmRuntimeCallPerformed rawVlmPromptIncluded rawProviderResponseIncluded';
const fieldOff='fieldSmokeExecuted endpointProbePerformed credentialProbePerformed';
const noticeOff='clientNoticeSent clientNoticePersisted viewerClientPayloadChanged';
const exportOff='artifactExportExecuted handoffWritePerformed';
desk('UI-081 SAFE-140',350,'staged-change-plan-impact-preview','staged-change-plan-impact-preview','stagedChangePlans',
  'CommandWorkspacePlanList','command-workspace-plan',4,'sourceChangeApplied publishedViewChangeApplied commandPlanExecuted',
  (p,b)=>[p.planId,p.planId,p.status||p.readiness||'staging-only',p.blockers?.join(', ')||b.blockers?.join(', ')||'operator approval required']);
desk('UI-082',350,'drill-run-ledger','drill-run-ledger','drillRunLedgerEntries','CommandWorkspaceLedgerList',
  'drill-run-ledger-entry',6,'drillRunWritePerformed operatorNoteWritePerformed commandPlanExecuted',
  p=>[p.drillRunId,p.drillRunId,p.operatorNote,'blocker='+(p.blocker||'none')+' · previous='+(p.previousRunId||p.comparedToRunId||'baseline')+
    ' · diff='+(p.diffFromPreviousRun||p.planComparison)+' · evidence='+join(p.evidenceRefs,3)]);
desk('UI-085',350,'export-bundle-handoff-map','export-bundle-handoff-map','operationsExportBundle','CommandWorkspaceExportBundleMap',
  'export-bundle-item',4,exportOff+' fieldEvidenceExecutionPerformed',p=>[p.bundleItemId||p.itemType,p.label||p.itemType,p.summary||p.status,
    'releaseSafe=true · '+['commandPlanRefs','drillLedgerRefs','fieldEvidenceRefs','clientImpactForecastRefs'].map((k,i)=>k+'='+(join(p[k],2)||
      ['command plan','drill ledger','field evidence','client impact forecast'][i]+' refs pending')).join(' · ')]);
desk('UI-086',350,'field-evidence-intake','field-evidence-intake','fieldEvidenceIntakeRecords','CommandWorkspaceFieldEvidenceIntake',
  'field-evidence-record',6,fieldOff+' fieldEvidenceWritePerformed',p=>[p.evidenceId||p.bridgeKind,p.label||p.bridgeKind,p.redactedFieldEvidence,
    'executionStatus='+p.executionStatus+' · fieldSmokeStatus='+p.fieldSmokeStatus+' · notRunReason='+p.notRunReason+
    ' · endpointRequired='+p.endpointRequired+' · credentialRequired='+p.credentialRequired+' · operatorApprovalRequired='+p.operatorApprovalRequired+
    ' · evidence='+join(p.evidenceRefs,2)]);
desk('UI-087',350,'vlm-assisted-explanation','vlm-assisted-explanation','vlmAssistedOpsExplanations','CommandWorkspaceVlmAssistedExplanation',
  'vlm-assisted-explanation-item',6,side,p=>[p.explanationId||p.explanationType,p.title||p.explanationType,p.commandPlanBlockerSummary,
    'incident/source relation='+p.incidentSourceRelationSummary+' · operator review hint='+p.operatorReviewHint+
    ' · defaultEnabled=false · vlmProviderCallPerformed=false · evidence='+join(p.evidenceRefs,3)]);
desk('UI-088',360,'run-contract','simulation-run-contract','simulationRunSchema','SimulationWorkspaceRunList',
  'simulation-workspace-entry',2,'simulationRunPersisted simulationRunExecuted resultEnvelopePersisted',(_,b,i)=>{
    const e=b.simulationResultEnvelope,s=b.simulationRunSchema;
    assert(e.simulationRunId===s.simulationRunId && e.resultStatus==='not-run' && s.simulationRouteFamily.length>=5,'wrong simulation outcome');
    return i?['simulation-route-family','route family',join(s.simulationRouteFamily,6),
      'input=/ops/api/live-operations/simulation/input-pack · run=/ops/api/live-operations/simulation/run-contract']:
      ['simulation-run',s.simulationRunId||e.simulationRunId,e.summary,'resultStatus=not-run · readyStatus='+e.readyStatus+' · blockers='+(e.blockers.join(', ')||'none')];
  });
desk('UI-090',360,'client-notice-preview','client-notice-preview','clientNoticePreviewItems','SimulationWorkspaceNoticePreviewList',
  'client-notice-preview-entry',6,noticeOff,p=>[p.noticePreviewId,p.noticeStatus,p.viewerSafeTitle,
    p.viewerSafeBody+' · timelineHint='+p.timelineHint+' · deliveryState='+p.deliveryState]);
desk('UI-092',360,'export-bundle','simulation-export-bundle','simulationExportBundleItems','SimulationWorkspaceExportBundleList',
  'simulation-export-bundle-entry',4,exportOff+' bundlePersisted fileWritePerformed',p=>[p.bundleItemId,p.bundleSection,p.summary,
    'simulationInputRefs='+(join(p.simulationInputRefs,2)||'input refs pending')+' · simulationOutputRefs='+(join(p.simulationOutputRefs,2)||'output refs pending')+
    ' · readinessBlockerRefs='+(join(p.readinessBlockerRefs,2)||'none')+' · redactionPolicy='+p.redactionPolicy]);
desk('UI-094',360,'vlm-assisted-explanation','vlm-assisted-simulation-explanation','vlmAssistedSimulationExplanations',
  'SimulationWorkspaceVlmAssistedExplanationList','vlm-assisted-simulation-explanation-entry',6,side,p=>[
    p.explanationId||p.explanationType,p.title||p.explanationType,p.operatorReviewHint,
    'simulationBlockerSummary='+p.simulationBlockerSummary+' · impactDiffSummary='+p.impactDiffSummary+' · defaultEnabled=false']);
desk('UI-095',370,'source-registry-projection','site-aware-source-registry-projection','siteRegistryProjection',
  'SiteOperationsSiteList','site-operations-workspace-entry',8,'sourceRegistryWritePerformed publishedViewWritePerformed rawLocatorIncluded',
  p=>[p.siteId||p.sourceId,p.siteId||p.siteName||p.sourceGroup||p.sourceId,p.sourceGroup||p.viewGroup||p.zone,
    'source='+(p.sourceId||'-')+' · view='+(p.viewId||p.viewCount||'-')+' · route=/ops/api/site-operations/source-registry-projection']);
desk('UI-096',370,'client-notice-by-site-view-group','client-notice-by-site-view-group','clientNoticeBySiteViewGroupItems',
  'SiteClientNoticePreviewList','client-notice-by-site-view-group-entry',10,noticeOff,p=>[p.noticePreviewId,p.viewerSafeTitle,p.viewerSafeBody,
    'site='+p.siteId+' · group='+p.sourceGroup+' · viewGroup='+p.viewGroup+' · status='+p.noticeStatus]);
desk('UI-097',370,'rule-va-what-if-by-site','rule-va-what-if-by-site','ruleVaWhatIfBySiteItems','SiteRuleVaWhatIfCandidateList',
  'rule-va-what-if-by-site-entry',8,'ruleRegistryWritePerformed ruleThresholdApplied presetApplied scenarioApplied',
  p=>[p.whatIfBySiteId||p.ruleCandidateId,p.siteId+' / '+p.sourceGroup,p.ruleThresholdCandidate+' · '+p.scenarioCandidate,
    'ruleCandidate='+p.ruleCandidateId+' · source='+p.sourceId+' · readiness='+p.readinessState]);
desk('UI-098',370,'field-evidence-attachment','field-evidence-attachment','fieldEvidenceAttachments','SiteFieldEvidenceAttachmentList',
  'field-evidence-attachment-entry',8,fieldOff+' providerCallPerformed',p=>[p.fieldEvidenceAttachmentId||p.bridgeKind,
    triple(p.siteId,p.sourceGroup,p.bridgeKind),p.siteRunbookEvidenceRef+' · '+p.conditionalNotRunEvidence,
    'runbook='+p.runbookId+' · approval='+p.approvalTicketId+' · execution='+p.executionStatus+' · fieldSmoke='+p.fieldSmokeStatus]);
desk('UI-099',370,'limited-safe-execution-pilot','limited-safe-execution-pilot','limitedSafeExecutionPilotActions',
  'SiteLimitedSafeExecutionPilotList','limited-safe-execution-pilot-entry',8,'pilotExecutionPerformed sourceRecheckExecuted noticeQueueWritePerformed clientNoticeSent',
  p=>[p.pilotActionId,triple(p.siteId,p.sourceGroup,p.actionKind),p.sourceRecheckRef+' · '+p.noticeQueueRef,
    'approval='+p.approvalGateState+' · status='+p.pilotExecutionStatus+' · key='+p.idempotencyKey]);
desk('UI-100',370,'outcome-reconciliation','outcome-reconciliation','outcomeReconciliationItems',
  'SiteOutcomeReconciliationSourceList','outcome-reconciliation-entry',8,'executionObserved pilotExecutionPerformed clientNoticeSent',
  p=>[p.reconciliationId||p.pilotActionId,triple(p.siteId,p.sourceGroup,p.actionKind),p.preSimulationRef+' -> '+p.postExecutionRef,
    p.sourceImpactBeforeRef+' -> '+p.sourceImpactAfterRef+' · '+p.sourceImpactDiff]);
desk('UI-101',370,'export-handoff-bundle','export-handoff-bundle','exportHandoffBundleItems','SiteExportHandoffBundleList',
  'export-handoff-bundle-entry',8,exportOff+' bundlePersisted fileWritePerformed',p=>[p.bundleId||p.bundleKind,
    triple(p.siteId,p.sourceGroup,p.handoffStatus),p.title+' · next='+p.nextOperatorRole,
    ['siteRefs','runbookRefs','evidenceRefs','approvalRefs','outcomeRefs'].map(k=>k+'='+(join(p[k],3)||k.slice(0,-4)+' refs pending')).join(' · ')]);
desk('UI-102',380,'request-ledger','action-request-ledger-contract','ledgerFields','ActionControlRequestList','action-control-entry',8,
  'requestWritePerformed actionExecutionPerformed actionRequestPersisted approvalDecisionPersisted',
  p=>[p.jsonName||p.field,p.field,p.type+' · required='+p.required,p.description]);
desk('UI-104',380,'outcome-reconciliation','outcome-observer-reconciliation','outcomeObserverItems','ActionOutcomeSourceList',
  'outcome-observer-entry',8,'executionObserved actionExecutionPerformed clientNoticeSent actionResultPersisted',p=>[
    p.outcomeObserverId,p.readinessRef,p.sourceOutcomeDiff,'candidate='+p.executionCandidateRef+' · observed='+p.observedOutcomeRef]);
desk('UI-105',380,'receipt-bundle','action-receipt-bundle','receiptBundleItems','ActionReceiptBundleList','action-receipt-entry',8,
  'bundlePersisted artifactFileWritePerformed handoffWritePerformed actionExecutionPerformed',p=>[p.receiptBundleId,p.receiptState,
    [p.actionRequestRef,p.approvalDecisionRef,p.readinessRef].join(' · '),'candidate='+p.executionCandidateRef+' · outcome='+p.outcomeDiffRef]);
desk('UI-106',380,'field-connector-evidence-package','field-connector-evidence-package','fieldConnectorEvidenceItems','FieldConnectorEvidenceList',
  'field-connector-evidence-entry',8,fieldOff+' providerCallPerformed',p=>[p.connectorEvidencePackageId,p.connectorKind,
    [p.actionRequestRef,p.readinessRef,p.receiptBundleRef].join(' · '),'fieldAttachment='+p.fieldAttachmentRef+' · fieldSmoke='+p.fieldSmokeStatus+' · state='+p.connectorEvidenceState]);
desk('UI-107',380,'default-off-explanation','default-off-action-explanation','defaultOffActionExplanations','DefaultOffActionExplanationList',
  'default-off-action-explanation-entry',8,side,p=>[p.defaultOffActionExplanationId,p.explanationKind,
    p.approvalBlockerSummary+' · '+p.readinessReasonSummary,'outcome='+p.outcomeHint+' · review='+p.operatorReviewHint+' · defaultEnabled=false']);
desk('UI-114',390,'field-evidence/bridge-decision','field-evidence-bridge-decision','fieldEvidenceBridgeDecisions',
  'FieldEvidenceBridgeList','field-evidence-bridge-entry',8,fieldOff+' onvifDeviceContacted externalWhepTurnContacted turnCredentialUsed fieldPassClaimed releasePassClaimed cloudProviderCalled vlmProviderCalled rtspOrWebrtcMediaPathChanged',
  p=>[p.bridgeKind,p.bridgeKind,p.status+' · '+p.approvalState,(p.sourceRef||'-')+' · '+(p.writeBoundary||p.minimalEvidenceContract)]);
desk('UI-115',390,'analysis/reid-assist-decision','reid-assist-decision','policyDecisions','ReidAssistDecisionList',
  'reid-assist-entry',8,'modelBackedExecutionPerformed modelSessionLoadPerformed appearanceExtractorCreatedByRoute runtimeReidCallPerformed modelPathExposed modelChecksumExposed modelProvenanceExposed rtspOrWebrtcMediaPathChanged',
  p=>[p.policy,p.policy,p.decision,p.runtimeMeaning+' · '+p.externalMetadataBoundary]);

export const operationPanel=id=>deskPlan.get(id);
export function panelCell(value){
  assert(typeof value==='string' && value.trim() && !/\bundefined\b|확인 필요|rtsp:\/\/|https?:\/\/|Bearer\s|[\w.-]+@[\w.-]+\./i.test(value),'invalid public cell');
  return mutationTextDigest(value.trim().replace(/\s+/gu,' '));
}
// 응답의 행과 작업별 부속 목록에 모두 적용한다. 설명 문자열은 실행 여부로 해석하지 않는다.
function operationBoundary(value){
  if(!value||typeof value!=='object')return;
  for(const [key,v] of Object.entries(value)){
    if(/(?:Performed|Executed|Contacted|Persisted|Sent|Changed|Exposed|Called|Probed|Applied|PassClaimed|CredentialUsed|ExposureAdded|ExposedToClient|Serialized)$/.test(key)||
      /^(?:raw|operatorMaterial|credentialMaterial|debugMaterial|providerMaterial|sourceUrl|vlmPrompt|vlmResponse).*Included$/.test(key))
      assert.equal(v,false,'invalid operation side effect '+key);
    if(typeof v==='object')operationBoundary(v);
  }
}

function operationRelation(id,p){
  if(id==='UI-082')assert(p.drillRunId && ![p.previousRunId,p.comparedToRunId].includes(p.drillRunId),'self comparison');
  if(id==='UI-085'){
    assert(p.commandPlanRefs.length && p.commandPlanRefs.every(x=>!/^staged:/.test(x)));
    assert.equal(p.bundleItemId,'bundle:'+p.itemType);
  }
  if(id==='UI-086'||id==='UI-098')assert(['field-smoke-needed','field-smoke-not-run','not-run'].includes(p.fieldSmokeStatus));
  if(id==='UI-087')assert(/^(blockedReason |command plan blocker )/.test(p.commandPlanBlockerSummary));
  if(id==='UI-090'){
    assert((p.noticePreviewId==='notice-preview:'+p.candidateId||p.noticePreviewId==='notice-preview:default:'+p.noticeStatus && p.sourceId==='pending-source') && p.sourceId && p.evidenceRefs.includes(p.candidateId));
    assert.equal(p.viewerSafeBody,'viewerSafeClientNoticePreview: '+p.noticeStatus+' notice preview generated without client notice delivery');
  }
  if(id==='UI-092')assert(p.simulationInputRefs.length && p.simulationInputRefs.every(ref=>ref.includes('@/ops/api/')||
    ref==='/ops/api/live-operations/simulation/input-pack'));
  if(id==='UI-094')assert(/^(simulation-blocker summary |simulationBlockerSummary )/.test(p.simulationBlockerSummary));
  if(id==='UI-095')assert(!Object.hasOwn(p,'sourceId') && p.sourceIds.length===p.sourceCount && p.viewIds.length===p.publishedViewCount);
  if(id==='UI-096'){
    const names={available:'Available',recovering:'Recovering',maintenance:'Maintenance','field-needed':'Field evidence',degraded:'Degraded'};
    assert(Object.hasOwn(names,p.noticeStatus));
    seededFacts(p,{noticePreviewId:'client-notice-by-site-view-group:'+p.siteId+':'+p.sourceGroup+':'+p.viewGroup,
      viewerSafeTitle:names[p.noticeStatus]+' preview for '+p.siteId+' / '+p.viewGroup,
      viewerSafeBody:'viewerSafeClientNoticeBySiteViewGroup: '+p.noticeStatus+' notice preview for site/view group without client notice delivery',
      deliveryQueueState:'delivery-queue-preview',affectedClientRefs:['viewGroup:'+p.viewGroup,...p.affectedViewIds.map(v=>'PublishedView:'+v)]});
  }
  if(id==='UI-097'&&p.whatIfBySiteId!=='siteRuleVaWhatIfBySite:pending')
    assert.equal(p.whatIfBySiteId,'siteRuleVaWhatIfBySite:'+p.siteId+':'+p.sourceGroup+':'+p.ruleCandidateId);
  if(id==='UI-098'){
    assert(p.approvalTicketId==='approval-ticket:pending'||p.approvalTicketId.startsWith('approval-ticket:'+p.runbookId+':'));
    const target=p.fieldEvidenceAttachmentId==='fieldEvidenceAttachment:pending'?'pending':p.runbookId+':'+p.bridgeKind;
    assert.equal(p.siteRunbookEvidenceRef,'siteRunbookEvidenceRef:'+p.siteId+':'+p.sourceGroup+':'+target);
  }
  if(id==='UI-099')assert(['sourceRecheckRef:pending','sourceRecheckRef:not-selected',
    'sourceRecheckRef:'+p.siteId+':'+p.sourceGroup+':'+p.sourceId].includes(p.sourceRecheckRef));
  if(id==='UI-100')assert(['sourceRecheckRef:pending','sourceRecheckRef:not-selected','sourceImpactAfterRef:not-run'].includes(p.sourceImpactAfterRef)||
    p.sourceImpactAfterRef.startsWith('sourceRecheckRef:'+p.siteId+':'+p.sourceGroup+':'));
  if(id==='UI-101')assert(p.releaseSafe===true && ['ops-reviewer','ops-approver','field-operator'].includes(p.nextOperatorRole));
  if(id==='UI-102'&&p.field==='actionRequestId')assert.equal(p.required,true);
  if(id==='UI-106'){
    const n=Number(p.connectorEvidencePackageId.split(':').at(-1));
    assert.equal(p.connectorEvidencePackageId,'fieldConnectorEvidencePackage:'+p.connectorKind+':'+n);
    assert(Number.isSafeInteger(n)&&n>0&&n<=8);
    const expected=actionReferences(true,(n-1)%6,true);
    seededFacts(p,{receiptBundleRef:'/ops/api/actions/receipt-bundle#'+expected.receiptBundleId,actionRequestRef:expected.actionRequestRef});
  }
  if(id==='UI-107')assert.equal(p.actionRequestRef,'request-to-receipt:actionRequestId');
}

export function operationDetails(id,b){
  const rows=b[operationPanel(id).field];
  const result={};
  if(id==='UI-081'){
    const graph=b.graphNodes,source=graph.find(n=>/source/i.test(n.type))||graph[0];
    const drill=graph.find(n=>/drill/i.test(n.type))||graph.find(n=>/drill/i.test(n.label));
    const {reviewId,handoff:h,impact,drillRoute}=b.flow;
    result['CommandWorkspaceFlow/data-command-workspace-step']=[
      ['incident','incident',reviewId||h.sourceCause||'recent incident pending',h.operatorNextAction||'/ops/api/events/reviews'],
      ['source','source',source.sourceId||source.id||h.sourceCause||'source context pending',source.summary||h.sourceCauseEvidence||'/ops/api/live-operations/graph'],
      ['drill','continuity drill',h.continuityDrillCandidate||drill?.label||'drill candidate pending',drillRoute||'continuityDrill read model'],
      ['staged-plan','staged plan',rows[0].planId,b.impactPreview?.summary||operationPanel(id).route],
      ['client-impact','client impact',impact,'viewer-safe summary only']];
  }
  if(id==='UI-088'){
    const inputs=b.simulationInputPackItems,impact=b.sourceRuleImpactDiffs,ready=b.safeApplyReadinessItems;
    assert(inputs.length && impact.length && ready.length);
    result.SimulationWorkspaceInputList=inputs.slice(0,6).map(p=>{
      assert(Number.isSafeInteger(p.recordCount)&&p.recordCount>=0);
      return [p.inputId,p.inputType,p.sourceRoute,'records='+p.recordCount+' · status='+p.snapshotStatus+' · writeGuard='+p.writeGuard];
    });
    result.SimulationWorkspaceImpactList=impact.slice(0,6).map(p=>[p.diffId,p.candidateType,p.clientImpactDiff||p.sourceHealthDiff,
      'before='+p.beforeState+' · after='+p.afterState+' · blocker='+(p.blockers.join(', ')||'none')]);
    result.SimulationWorkspaceReadinessList=ready.slice(0,8).map(p=>{
      assert(impact.some(d=>d.candidateId===p.candidateId && d.candidateType===p.candidateType));
      return [p.readinessId,p.readinessState,p.candidateType,'operatorApprovalRequired='+p.operatorApprovalRequired+
        ' · fieldEvidenceRequired='+p.fieldEvidenceRequired+' · blockers='+(p.blockers.join(', ')||'none')];
    });
  }
  if(id==='UI-097'){
    result.SiteRuleVaWhatIfImpactList=rows.slice(0,8).map(p=>[p.whatIfBySiteId,p.siteImpactSummary,p.whatIfResultDelta,
      'before='+p.beforeMatchState+' · after='+p.afterMatchState]);
    result.SiteRuleVaWhatIfFixtureList=rows.slice(0,8).map(p=>[p.eventRecordRef,p.vaFixtureRef,
      'changedFields='+(join(p.changedFields,3)||'changed fields pending'),'affectedClientRefs='+(join(p.affectedClientRefs,3)||'none')]);
  }
  if(id==='UI-098')result.SiteFieldEvidenceAttachmentConditionList=rows.slice(0,8).map(p=>[
    p.siteRunbookEvidenceRef,p.redactedFieldEvidence,'conditionRefs='+(join(p.conditionRefs,3)||'condition refs pending'),
    'evidenceRefs='+join(p.evidenceRefs,3)+' · notRunReason='+p.notRunReason]);
  if(id==='UI-099')result.SiteLimitedSafeExecutionPilotGateList=rows.slice(0,8).map(p=>[
    p.approvalTicketId,p.executionRequestPreview,'expectedOutcome='+p.expectedOutcomeRef,
    'blockerRefs='+(join(p.blockerRefs,3)||'none')+' · evidenceRefs='+join(p.evidenceRefs,3)]);
  if(id==='UI-102'){
    assert.deepEqual(b.flow,['siteId:actionKind:requestFingerprint','required-for-all-decisions','not-run','source-health-recheck']);
    const path='/ops/api/actions/';
    result.ActionControlWorkspaceFlow=[
      ['request','request',b.flow[0],path+'request-ledger'],
      ['approval','approval',b.flow[1],path+'approval-decision-gate'],
      ['readiness','readiness',b.flow[2],path+'readiness-preflight'],
      ['pilot','pilot/package',b.flow[3],path+'source-recheck-pilot · '+path+'rule-draft-package'],
      ['receipt','receipt','not-run',path+'receipt-bundle']];
  }
  if(id==='UI-106')result.FieldConnectorConditionList=rows.slice(0,8).map(p=>[
    p.connectorKind,p.endpointApprovalRef+' / '+p.credentialApprovalRef,'conditionRefs='+join(p.conditionRefs,4),
    'evidenceRefs='+join(p.evidenceRefs,4)+' · outcome='+p.outcomeRef+' · redaction='+p.redactedConnectorEvidence]);
  if(id==='UI-095'){
    verifyTickets(rows,b.runbookInstanceLedgerEntries,b.approvalTicketWorkflowItems);
    verifySiteGraph(rows,b.siteHealthRollup,b.siteImpactGraphNodes);
    assert(b.siteHealthRollup.length && b.runbookInstanceLedgerEntries.length && b.siteImpactGraphNodes.length);
    result.SiteOperationsHealthList=b.siteHealthRollup.slice(0,8).map(p=>{
      assert(rows.some(s=>s.siteId===p.siteId));
      return [p.siteId,p.rollupState||p.healthState||p.status||'health rollup',p.siteId,
        'offline='+p.offlineSourceCount+' · degraded='+p.degradedSourceCount+' · fieldNeeded='+p.fieldNeededSourceCount];
    });
    result.SiteOperationsRunbookQueue=b.runbookInstanceLedgerEntries.slice(0,5).map(p=>[p.runbookId||p.runbookInstanceId,
      p.status||p.runbookStatus||'queued',p.operatorNote||p.previousRunComparison||p.siteId,
      'site='+p.siteId+' · template='+(p.templateId||p.runbookTemplateId||'-')+' · previous='+(p.previousRunId||p.comparedToRunId||'-')])
      .concat(b.approvalTicketWorkflowItems.slice(0,5).map(p=>[p.ticketId||p.approvalTicketId,p.approvalState||p.status||'approval',
        p.reason||p.reviewer||p.auditLink||'approval review pending','runbook='+(p.runbookId||'-')+' · reviewer='+(p.reviewer||'-')+' · audit='+(p.auditLink||'-')]));
    result.SiteOperationsImpactDetail=b.siteImpactGraphNodes.slice(0,8).map(p=>[p.nodeId||p.id,p.label||p.title||p.nodeType,
      p.summary||p.status||p.siteId||'impact detail','type='+(p.nodeType||p.type||'-')+' · refs='+(join(p.refs||p.evidenceRefs||[],2)||'none')]);
  }
  if(id==='UI-100'){
    result.SiteOutcomeReconciliationEventClientList=rows.slice(0,8).map(p=>{
      seededFacts(p,{postExecutionRef:'postExecutionRef:not-run:'+p.pilotActionId,eventImpactAfterRef:'EventRecord:postExecution:not-run:'+p.pilotActionId,
        driftSignals:['source-reconciliation:pending','event-reconciliation:pending','client-reconciliation:pending']});
      assert(['pending-execution','pending-approved-execution'].includes(p.reconciliationStatus));
      return [p.reconciliationStatus,p.eventImpactBeforeRef+' -> '+p.eventImpactAfterRef,p.eventImpactDiff+' · '+p.clientImpactDiff,
        'client='+p.clientImpactBeforeRef+' -> '+p.clientImpactAfterRef+' · drift='+join(p.driftSignals,3)+' · evidence='+join(p.evidenceRefs,3)];
    });
  }
  if(id==='UI-085'){
    const order=['command-plan','drill-ledger','field-evidence','client-impact-forecast'];
    assert.deepEqual(rows.map(p=>p.itemType),order);
    assert.equal(b.handoffMapEntries.length,3);
    result['CommandWorkspaceExportBundleMap/data-v350-handoff-map-entry']=b.handoffMapEntries.map((p,i)=>{
      const from=order[[0,1,0][i]],to=order[i+1];
      seededFacts(p,{handoffEntryId:'handoff:'+from+':'+to,fromBundleItemId:'bundle:'+from,toBundleItemId:'bundle:'+to,
        handoffStatus:['operator-review-required','blocked','viewer-safe-review'][i],
        nextOperatorRole:['ops-operator','field-operator','client-ops-reviewer'][i],releaseSafe:true,
        blockedReason:['operator-note-required','field-smoke-conditions-not-run','client-notice-not-sent'][i],
        evidenceRefs:[[liveRoute+'command-plan',liveRoute+'drill-run-ledger'],
          [liveRoute+'drill-run-ledger','/ops/api/source-registry/field-bridge-condition-gates'],
          [liveRoute+'command-plan','/client/api/views','/client/api/views/{id}/events']][i]});
      return [p.handoffEntryId,p.handoffStatus,p.fromBundleItemId+' -> '+p.toBundleItemId,
        'nextOperatorRole='+p.nextOperatorRole+' · blockedReason='+p.blockedReason+' · evidence='+join(p.evidenceRefs,3)];
    });
  }
  if(id==='UI-092'){
    const refs=rows.map(p=>p.bundleItemId);
    assert.deepEqual(refs,['input-output','blocker','handoff-map'].map(s=>'simulation-export-bundle:'+s));
    assert(b.simulationHandoffMapEntries.length);
    result['SimulationWorkspaceExportBundleList/data-v360-simulation-handoff-map-entry']=b.simulationHandoffMapEntries.slice(0,4).map(p=>{
      assert.deepEqual(p.bundleItemRefs,refs);
      assert.equal(p.handoffId,'simulation-handoff:'+(p.candidateId==='candidate:pending'?'pending':p.candidateId));
      return [p.handoffId,p.handoffStatus||'handoff pending',p.nextOperatorRole||'operator review',
        'blockedReason='+(p.blockedReason||'none')+' · handoffMapRefs='+join(p.bundleItemRefs,3)];
    });
  }
  if(id==='UI-101'){
    assert.equal(b.exportHandoffMapEntries.length,rows.length);
    result.SiteExportHandoffMapList=b.exportHandoffMapEntries.slice(0,8).map((p,i)=>{
      const v=rows[i];
      seededFacts(p,{siteId:v.siteId,sourceGroup:v.sourceGroup,bundleId:v.bundleId,handoffStatus:v.handoffStatus,
        nextOperatorRole:v.nextOperatorRole,bundleRefs:v.handoffMapRefs});
      seededFacts(p,{handoffId:'exportHandoffMap:'+v.siteId+':'+v.sourceGroup+':'+(i+1),releaseSafe:true,
        blockedReason:v.blockedReason,releaseSafetyRefs:['redacted-release-safe','redactionReview','artifactExportExecuted=false',
          'fileWritePerformed=false','handoffWritePerformed=false']});
      return [p.handoffId,p.handoffStatus+' -> '+p.nextOperatorRole,p.blockedReason||'blocked reason pending',
        'bundleRefs='+(join(p.bundleRefs,4)||'bundle refs pending')+' · releaseSafetyRefs='+join(p.releaseSafetyRefs,4)];
    });
    result.SiteExportHandoffRedactionList=rows.flatMap(p=>p.redactionReview.slice(0,6).map(ref=>['redactionReview',ref,
      p.releaseSafeLabel,p.bundleId+' · raw/client/provider material excluded'])).slice(0,12);
  }
  if(id==='UI-096'){
    result.SiteClientNoticeDeliveryQueue=rows.slice(0,10).map(p=>[p.noticePreviewId,p.deliveryQueueState,p.timelineHint,
      'views='+(join(p.affectedViewIds,p.affectedViewIds.length)||'-')+' · clients='+join(p.affectedClientRefs,3)+' · route='+operationPanel(id).route]);
  }
  if(id==='UI-104'){
    result.ActionOutcomeEventClientList=rows.map(p=>[p.reconciliationStatus,p.eventRecordOutcomeDiff,p.clientImpactOutcomeDiff,
      join(p.observerSignals,3)+' · evidence='+join(p.evidenceRefs,3)]);
    result.ActionOutcomeRuleList=rows.map(p=>[p.ruleDraftOutcomeDiff,p.pendingReason,p.actionRequestRef,'readOnly=true · executionObserved=false']);
  }
  if(id==='UI-105'){
    result.ActionReceiptHandoffList=rows.flatMap(p=>p.handoffRefs.map(ref=>['handoffMap',p.handoffMap,ref,p.releaseSafeLabel])).slice(0,12);
    result.ActionReceiptRedactionList=rows.flatMap(p=>p.redactionReview.map(ref=>['redactionSummary',ref,p.redactionSummary,
      p.receiptBundleId+' · raw locator/credential/raw diagnostic excluded'])).slice(0,12);
  }
  for(const [name,list] of Object.entries(result))result[name]=list.map(row=>row.map(panelCell));
  return result;
}

// 승인과 실행 결과는 여러 카드에 나뉜다. 단일 상태 텍스트로 전달과 실제 실행을 대체하지 않는다.
export function gateCells(id,b){
  if(id==='UI-114'){
    const d=b.fieldEvidenceBridgeDecisionSummary;
    seededFacts(d,{fieldPassClaimed:false,releasePassClaimed:false,decisionStatus:'approval-only-minimal-field-evidence-bridge'});
    return {FieldEvidenceBridgeText:'decision '+d.decisionStatus+' · fieldPassClaimed=false · releasePassClaimed=false',
      FieldEvidenceBridgeBoundary:'decision='+operationPanel(id).route+' · connector='+b.fieldConnectorEvidencePackageRoute+
        ' · intake='+b.fieldEvidenceIntakeRoute+' · attachment='+b.fieldEvidenceAttachmentRoute+
        ' · fieldSmokeExecuted=false · endpointProbePerformed=false · credentialProbePerformed=false · cloudProviderCalled=false'+
        ' · vlmProviderCalled=false · fieldPassClaimed=false · releasePassClaimed=false · rtspOrWebrtcMediaPathChanged=false'};
  }
  if(id!=='UI-115')return {};
  const g=b.reidAssistRuntimeGate,s=b.reidAssistDecisionSummary;
  seededFacts(g,{modelSessionLoadValidated:false,modelBackedExecutionReady:false,readinessAuthority:'analysis::InspectAppearanceModelReadiness'});
  seededFacts(s,{decisionStatus:'explicit-opt-in-provenance-gated-assist',modelBackedPreflightReady:g.modelBackedPreflightReady,
    modelSessionLoadValidated:false,modelBackedExecutionReady:false,noOpFallbackVisible:!g.modelBackedPreflightReady});
  for(const k of 'appearanceEnabled onnxReidExtractorSelected modelFileExists modelFileRegular modelChecksumFormatValid modelChecksumReadable modelChecksumMatches modelProvenanceConfigured openSslRuntimeAvailable onnxRuntimeAvailable modelBackedPreflightReady'.split(' '))
    assert.equal(typeof g[k],'boolean','missing readiness field '+k);
  if(g.modelBackedPreflightReady)assert(g.appearanceEnabled && g.onnxReidExtractorSelected && g.modelFileExists && g.modelFileRegular &&
    g.modelChecksumFormatValid && g.modelChecksumReadable && g.modelChecksumMatches && g.modelProvenanceConfigured &&
    g.openSslRuntimeAvailable && g.onnxRuntimeAvailable,'wrong preflight');
  assert.deepEqual(b.policyDecisions.map(v=>[v.policy,v.decision]),[['tracker-with-reid-assist','allowed-when-explicitly-selected'],
    ['tracker-none-with-reid-assist','forced-off'],['model-backed-assist','provenance-gated']]);
  return {ReidAssistDecisionText:'decision '+s.decisionStatus+' · modelBackedPreflightReady='+g.modelBackedPreflightReady+
    ' · reason='+g.readinessReason+' · fallback='+g.fallbackMode,
    ReidAssistDecisionBoundary:'decision='+operationPanel(id).route+' · authority='+g.readinessAuthority+' · appearance='+g.appearanceEnabled+
    ' · extractor='+(g.onnxReidExtractorSelected?'onnx-reid':'not-selected')+' · file='+(g.modelFileExists&&g.modelFileRegular?'regular':'missing/not-regular')+
    ' · shaFormat='+(g.modelChecksumFormatValid?'valid':'invalid')+' · shaReadable='+g.modelChecksumReadable+' · shaMatch='+g.modelChecksumMatches+
    ' · provenance='+(g.modelProvenanceConfigured?g.provenanceValidationScope:'missing')+
    ' · OpenSSL='+(g.openSslRuntimeAvailable?'available':'unavailable')+' · ONNX='+(g.onnxRuntimeAvailable?'available':'unavailable')+
    ' · sessionLoadValidated=false · rawModelMaterialExposed=false · rtspOrWebrtcMediaPathChanged=false'};
}


export function operationRows(id,body){
  operationBoundary(body);
  const {field,schema,limit,guards,values}=operationPanel(id);
  const flags=body.boundaries;
  assert(body.ok===true && body.schema===schema && flags?.readOnly===true && flags.opsOnly===true &&
    guards.every(k=>flags[k]===false),'wrong operations contract '+id);
  for(const [key,value] of Object.entries(flags)){
    if(/Performed|Executed|Contacted|Persisted|Sent$|Changed$|Exposed|Called$|Probed$|Applied$|PassClaimed/.test(key))
      assert.equal(value,false,'unexpected boundary '+key);
  }
  const entries=id==='UI-088'?[body.simulationRunSchema,body.simulationResultEnvelope]:body[field];
  assert(Array.isArray(entries)&&entries.length,'missing operations rows');
  if(id==='UI-082'){
    if(entries.length===1)seededFacts(entries[0],{drillRunId:'drill-run:pending:current-1',sourceId:'pending-source',
      status:'not-run',blocker:'missing-staged-plan'});
    else{
      assert.equal(entries.length%2,0);
      for(let i=0;i<entries.length;i+=2){
        const a=entries[i],b=entries[i+1],prefix='drill-run:'+a.sourceId+':',index=1+i/2;
        seededFacts(a,{drillRunId:prefix+'previous-'+index,status:'previous-observed',accumulatedRunCount:1});
        seededFacts(b,{drillRunId:prefix+'current-'+index,sourceId:a.sourceId,stagedPlanId:a.stagedPlanId,
          commandPlanCandidateId:a.commandPlanCandidateId,accumulatedRunCount:2,previousRunId:a.drillRunId,comparedToRunId:a.drillRunId,
          diffFromPreviousRun:'blockerDelta='+b.blocker+'; evidenceRefDelta=graph/command/staged refs'});
      }
    }
  }
  if(id==='UI-102')assert.deepEqual(entries.map(p=>p.field),'actionRequestId siteId runbookId requestedBy status createdAt idempotencyKey'.split(' '));
  if(['UI-104','UI-105'].includes(id)){
    assert.equal(entries.length,6);
    for(const [i,p] of entries.entries())seededFacts(p,actionReferences(id==='UI-105',i,true));
  }
  for(const p of entries){
    operationRelation(id,p);
    if(['UI-085','UI-105'].includes(id))assert.equal(p.releaseSafe,true,'missing redaction');
    if(id==='UI-104')assert.equal(p.executionObserved,false);
    if(id==='UI-114')assert(p.status==='not-run' && p.approvalState==='approval-required','unexpected approval');
    if(['UI-090','UI-096'].includes(id))assert.equal(p.deliveryState,'preview-only','wrong notice state');
    if(id==='UI-086'||id==='UI-098')assert.equal(p.executionStatus,'not-run');
    if(['UI-087','UI-094','UI-107'].includes(id))assert.equal(p.defaultEnabled,false);
    if(id==='UI-087')assert.equal(p.vlmProviderCallPerformed,false);
    if(id==='UI-106')assert.equal(p.connectorEvidenceState,'conditional-not-run');
    if(id==='UI-099')assert(/^approval-gated-(?:not-run|ready)$/.test(p.pilotExecutionStatus));
    if(id==='UI-100')assert.equal(p.executionObserved,false);
  }
  return entries.slice(0,limit).map((p,i)=>values(p,body,i).map(panelCell));
}

// 현장·실행·승인·결과를 동일 dashboard에서 읽은 별도 응답과 연결한다.
// 모의 조치의 순서와 대상은 같은 진입의 실행 원장과 현장별 첫 첨부·공지에서 독립적으로 정한다.
function verifyPilotTargets(rows,{runs,attachments,notices}){
  if(!runs.length){
    assert.equal(rows.length,1);
    seededFacts(rows[0],{pilotActionId:'limitedSafeExecutionPilot:pending',siteId:'unassigned-site',
      sourceGroup:'unassigned-source-group',sourceId:'pending-source',actionKind:'source-recheck-pilot',
      sourceRecheckRef:'sourceRecheckRef:pending',noticeQueueRef:'noticeQueueRef:not-selected',
      pilotExecutionStatus:'approval-gated-not-run',idempotencyKey:'idempotencyKey:pending:preview'});
    return;
  }
  let index=0;
  for(const {siteId,sourceGroup,runbookId} of runs){
    const same=p=>p.siteId===siteId&&p.sourceGroup===sourceGroup;
    const attachment=attachments.find(same),notice=notices.find(same);
    const sourceId=attachment?attachment.sourceId:'pending-source';
    assert(typeof sourceId==='string'&&sourceId);
    const owner={siteId,sourceGroup,sourceId,runbookId};
    seededFacts(rows[index++],{...owner,actionKind:'source-recheck-pilot',noticeQueueRef:'noticeQueueRef:not-selected',
      sourceRecheckRef:'sourceRecheckRef:'+siteId+':'+sourceGroup+':'+sourceId});
    if(notice){
      assert(typeof notice.viewGroup==='string'&&notice.viewGroup);
      assert.equal(notice.noticePreviewId,'client-notice-by-site-view-group:'+siteId+':'+sourceGroup+':'+notice.viewGroup);
      seededFacts(rows[index++],{...owner,actionKind:'notice-queue-pilot',sourceRecheckRef:'sourceRecheckRef:not-selected',
        noticeQueueRef:'noticeQueueRef:'+notice.noticePreviewId+':preview-only'});
    }
    if(index>=24)break;
  }
  assert.equal(rows.length,index);
}

// 내보내기의 표시 한도와 원본 참조 한도는 다르다. 각 입력에서 생성 순서대로 다시 자른다.
const siteRoute='/ops/api/site-operations/',liveRoute='/ops/api/live-operations/',simRoute=liveRoute+'simulation/';
const uniqueRefs=(...lists)=>[...new Set(lists.flat().filter(Boolean))];
const sameGroup=a=>b=>a.siteId===b.siteId&&a.sourceGroup===b.sourceGroup;
// V370은 투영 행 순서로 현장·그룹과 각 소스의 하위 노드를 만든다. 표시가 잘리기 전에 원본을 대조한다.
function verifySiteGraph(sites,health,nodes){
  let index=0;
  assert.equal(health.length,sites.length);
  for(const [i,site] of sites.entries()){
    const {siteId,sourceGroup,zone,sourceIds,viewIds,sourceCount}=site;
    const roll=health[i];
    seededFacts(roll,{siteId,sourceGroup,zone,sourceIds,sourceCount});
    const {healthySourceCount:h,offlineSourceCount:o,degradedSourceCount:d,recoveringSourceCount:r,fieldNeededSourceCount:f}=roll;
    assert([h,o,d,r,f].every(n=>Number.isSafeInteger(n)&&n>=0)&&h+o+d+r+f===sourceCount,'different health scope');
    assert.equal(roll.rollupState,f?'field-needed':o&&o===sourceCount?'offline':r?'recovering':d||o?'degraded':'healthy');
    const node=(nodeType,suffix,publishedViewIds,sourceId='')=>{
      const n=nodes[index++];
      assert(n,'missing site impact');
      seededFacts(n,{siteId,sourceGroup:nodeType==='site'?'all-source-groups':sourceGroup,sourceId,
        nodeType,nodeId:'siteImpactGraph:'+suffix,publishedViewIds});
    };
    node('site','site:'+siteId,viewIds);
    node('sourceGroup','sourceGroup:'+siteId+':'+sourceGroup,viewIds);
    const seen=new Set();
    for(const sourceId of sourceIds){
      const views=nodes[index]?.publishedViewIds;
      assert(Array.isArray(views)&&views.every(v=>viewIds.includes(v)),'foreign site view');
      for(const [type,key] of [['sourceRegistry','source'],['sourceHealth','sourceHealth'],['EventRecord','eventRecord'],['clientImpact','clientImpact']])
        node(type,key+':'+sourceId,views,sourceId);
      for(const view of views){
        assert(!seen.has(view));seen.add(view);
        node('PublishedView','publishedView:'+view,[view],sourceId);
      }
    }
    assert.equal(seen.size,viewIds.length);
  }
  assert.equal(index,nodes.length);
}

function verifyTickets(sites,runs,tickets){
  assert.equal(tickets.length,Math.min(runs.length,24));
  for(const [i,t] of tickets.entries()){
    const {runbookId,siteId,sourceGroup,candidateId,runbookTemplateId}=runs[i];
    assert([runbookId,siteId,sourceGroup,candidateId,runbookTemplateId].every(Boolean)&&sites.some(sameGroup(runs[i])));
    seededFacts(t,{runbookId,siteId,sourceGroup,candidateId,runbookTemplateId,approvalTicketId:'approval-ticket:'+runbookId+':'+(i+1)});
  }
}
function verifyExports(id,rows,r,model){
  const take=(list,n,fallback)=>list.length?list.slice(0,n):[fallback];
  if(id==='UI-085'){
    const drills=take(r.drills.map(p=>p.drillRunId),8,liveRoute+'drill-run-ledger');
    const field=r.intake.map(p=>{
      assert(p.evidenceId.startsWith('field-evidence:')&&p.executionStatus==='not-run');
      return p.evidenceId.slice(15)+':'+p.executionStatus;
    });
    const views=r.nodes.filter(n=>n.nodeType==='publishedView').map(n=>'clientImpactForecast:'+n.nodeId.slice(14));
    const sources=r.nodes.filter(n=>n.nodeType==='sourceRegistry').map(n=>'clientImpactForecast:source:'+n.sourceId);
    for(const [i,row] of rows.entries())seededFacts(row,{
      releaseSafe:true,status:i===2?'condition-gated':'release-safe',
      summary:['release-safe commandPlanRefs only; command plan execution is not performed',
        'drillLedgerRefs include run ids and evidence refs without creating a run',
        'fieldEvidenceRefs are redacted condition gate keys; field smoke remains not-run',
        'clientImpactForecastRefs point to viewer-safe digest projections only'][i],
      label:['Command Plan refs','Drill Ledger refs','Field Evidence refs','Client Impact Forecast refs'][i],
      blockedReason:i===2?'field-smoke-conditions-not-run':'operator-review-required',
      route:[liveRoute+'command-plan',liveRoute+'drill-run-ledger','/ops/api/source-registry/field-bridge-condition-gates','/client/api/views'][i],
      evidenceRefs:[[liveRoute+'graph',liveRoute+'command-plan'],[liveRoute+'drill-run-ledger'],
        ['/ops/api/source-registry/field-bridge-condition-gates'],['/client/api/views','/client/api/views/{id}/events']][i],
      commandPlanRefs:take(r.plans,8,liveRoute+'command-plan'),
      drillLedgerRefs:i?drills:[],fieldEvidenceRefs:i===2?take(field,field.length,'/ops/api/source-registry/field-bridge-condition-gates'):[],
      clientImpactForecastRefs:i===3?take(views.length?views:sources,8,'/client/api/views'):[]});
  }
  if(id==='UI-092'){
    assert(r.run&&r.run===r.result.simulationRunId&&r.result.resultStatus==='not-run');
    const labels=rows.map(p=>p.bundleItemId);
    assert.equal(model.simulationHandoffMapEntries.length,Math.min(r.ready.length,12)||1);
    for(const [i,p] of model.simulationHandoffMapEntries.entries()){
      const v=r.ready[i],sources=[simRoute+'export-bundle',simRoute+'safe-apply-readiness'];
      if(v)assert(v.candidateId&&v.readinessId&&v.readinessState&&typeof v.operatorApprovalRequired==='boolean'&&
        typeof v.fieldEvidenceRequired==='boolean'&&Array.isArray(v.blockers),'missing handoff readiness');
      seededFacts(p,{candidateId:v?v.candidateId:'candidate:pending',handoffId:'simulation-handoff:'+(v?v.candidateId:'pending'),
        handoffStatus:v?.readinessState==='ready'?'ready-for-operator-review':'operator-review-required',
        nextOperatorRole:v?.fieldEvidenceRequired?'field-operator':!v||v.operatorApprovalRequired?'operator':'ops-admin',
        blockedReason:v?v.blockers.join(', ')||'none':'simulation-not-executed',bundleItemRefs:labels,
        evidenceRefs:v?[...sources,v.readinessId]:sources,releaseSafe:true,readOnly:true});
    }
    const input=r.inputs.map(p=>p.inputId+'@'+p.sourceRoute);
    const output=[r.run,'simulationResultEnvelope:'+r.result.resultStatus,simRoute+'command-plan-dry-run',simRoute+'impact-diff',
      ...r.ledger.map(p=>p.simulationRunId),...r.dry.map(p=>p.resultId),...r.diffs.map(p=>p.diffId)];
    const blockers=[...r.result.blockers,...r.ready.flatMap(p=>[p.readinessId,...p.blockers.map(b=>p.readinessId+':'+b)])];
    const handoff=[...r.ready.slice(0,8).map(p=>'handoff:'+p.candidateId),...r.what.map(p=>'what-if:'+p.whatIfReplayId),
      ...r.previews.map(p=>'notice-preview:'+p.noticePreviewId)];
    for(const [i,row] of rows.entries())seededFacts(row,{
      releaseSafe:true,readOnly:true,redactionPolicy:'redacted-release-safe',
      summary:['redacted release-safe bundle of simulation input refs and computed output refs',
        'redacted release-safe blocker map for simulation handoff review',
        'redacted release-safe handoff map for operator review and release notes'][i],
      bundleSection:['simulation input/output','readiness blocker','handoff map'][i],
      evidenceRefs:[['input-pack','run-contract','run-ledger','command-plan-dry-run','impact-diff'],['safe-apply-readiness','impact-diff'],
        ['rule-va-what-if-replay-pack','client-notice-preview','safe-apply-readiness']][i].map(k=>simRoute+k),
      simulationInputRefs:take(input,[8,4,4][i],simRoute+'input-pack'),simulationOutputRefs:output.slice(0,[12,6,8][i]),
      readinessBlockerRefs:take(blockers,[6,12,6][i],i===1?'safe-apply-readiness-not-approved':'simulation-not-executed'),
      handoffMapRefs:take(handoff,[6,8,12][i],i===1?'handoff:blocker-review':'handoff:operator-review-required')});
  }
  if(id!=='UI-101')return;
  verifyTickets(r.sites,r.runs,r.tickets);
  assert.equal(rows.length,Math.min(24,r.outcomes.length));
  for(const [i,p] of rows.entries()){
    const v=r.outcomes[i],{siteId,sourceGroup}=v,same=sameGroup(v);
    const site=r.sites.find(same),run=r.runs.find(same),attachment=r.attachments.find(same);
    const ticket=r.tickets.find(t=>t.runbookId===run?.runbookId)??r.tickets.find(same);
    const bundleId='exportHandoffBundle:'+siteId+':'+sourceGroup+':'+(i+1);
    const handoffStatus=v.reconciliationStatus.includes('pending')?'pending-handoff':'handoff-ready';
    const nextOperatorRole=ticket?.reviewer||'ops-reviewer',releaseSafeLabel='redacted-release-safe';
    seededFacts(p,{siteId,sourceGroup,bundleId,handoffStatus,nextOperatorRole,releaseSafeLabel,
      blockedReason:(ticket?ticket.reason+'; ':'')+v.pendingReason,
      siteRefs:uniqueRefs(siteRoute+'source-registry-projection','site:'+siteId,'sourceGroup:'+sourceGroup,
        (site?.sourceIds||[]).map(k=>'source:'+k),(site?.viewIds||[]).map(k=>'PublishedView:'+k)),
      runbookRefs:uniqueRefs(siteRoute+'runbook-instance-ledger',run?.runbookId||'runbook:pending',run?.evidenceRefs),
      approvalRefs:uniqueRefs(siteRoute+'approval-ticket-workflow',ticket?.approvalTicketId||'approval-ticket:pending',ticket?.evidenceRefs),
      evidenceRefs:uniqueRefs(siteRoute+'field-evidence-attachment',attachment?.fieldEvidenceAttachmentId||'fieldEvidenceAttachment:pending',
        v.evidenceRefs,attachment?.evidenceRefs),
      outcomeRefs:[siteRoute+'outcome-reconciliation',v.reconciliationId,v.preSimulationRef,v.postExecutionRef],
      handoffMapRefs:[siteRoute+'export-handoff-bundle',bundleId,handoffStatus,nextOperatorRole,releaseSafeLabel],
      redactionReview:['rawLocatorIncluded=false','rawEndpointIncluded=false','credentialMaterialIncluded=false',
        'rawProviderResponseIncluded=false','rawDiagnosticJsonIncluded=false','clientViewerRawMaterialIncluded=false']});
  }
}

function verifySiteLinks(id,rows,refs,model){
  verifyExports(id,rows,refs,model);
  if(id==='UI-099')verifyPilotTargets(rows,refs);
  if(id==='UI-098'||id==='UI-099'){
    const {runs,tickets}=refs;
    const routes=[siteRoute+'source-registry-projection',siteRoute+'runbook-instance-ledger',siteRoute+'approval-ticket-workflow',simRoute+'field-evidence-adapter'];
    if(id==='UI-098')assert.equal(rows.length,refs.intake.length||1);
    const priority=runs.find(r=>['field-needed','approval-needed','blocked'].includes(r.status));
    for(const [i,p] of rows.entries()){
      if(id==='UI-098'&&p.fieldEvidenceAttachmentId==='fieldEvidenceAttachment:pending'){
        assert.equal(refs.bridges.length,0);
        seededFacts(p,{conditionRefs:['condition:pending:not-run'],evidenceRefs:routes,notRunReason:'field evidence adapter source is empty',
          redactedFieldEvidence:'redactedFieldEvidence: no raw endpoint, credential, provider, or VLM material'});
        seededFacts(p,{runbookId:'runbook:pending',approvalTicketId:'approval-ticket:pending',
          siteRunbookEvidenceRef:'siteRunbookEvidenceRef:'+p.siteId+':'+p.sourceGroup+':pending'});
        continue;
      }
      if(id==='UI-098'){
        const record=refs.intake[i];
        seededFacts(p,{conditionRefs:refs.conditions.filter(c=>c.evidenceId===record.evidenceId).map(c=>c.conditionId),
          notRunReason:record.notRunReason,redactedFieldEvidence:record.redactedFieldEvidence,
          conditionalNotRunEvidence:'conditionalNotRunEvidence: '+record.resultSummary,
          evidenceRefs:[...record.evidenceRefs,...routes,p.siteRunbookEvidenceRef,
            'runbookLedgerRef:'+p.runbookId+':conditional-field-evidence','approvalTicketRef:'+p.approvalTicketId+':field-needed']});
      }
      if(!runs.length){
        if(id==='UI-099')seededFacts(p,{executionRequestPreview:'executionRequestPreview: no eligible runbook candidate exists; not-run',
          expectedOutcomeRef:'expectedOutcomeRef:pending:not-run',blockerRefs:['runbook-ledger-empty'],evidenceRefs:routes.slice(1,3)});
        assert.equal(p.runbookId,'runbook:pending');assert.equal(p.approvalTicketId,'approval-ticket:pending');continue;
      }
      const run=id==='UI-098'?(priority||runs[i%runs.length]):runs.find(r=>r.runbookId===p.runbookId);
      assert(run,'missing site run');
      const ticket=tickets.find(t=>t.runbookId===run.runbookId);
      if(ticket)seededFacts(ticket,{siteId:run.siteId,sourceGroup:run.sourceGroup,
        approvalTicketId:'approval-ticket:'+run.runbookId+':'+(runs.indexOf(run)+1)});
      seededFacts(p,{runbookId:run.runbookId,approvalTicketId:ticket?.approvalTicketId||'approval-ticket:pending'});
      if(id==='UI-098'){
        seededFacts(p,{siteId:run.siteId,sourceGroup:run.sourceGroup,bridgeKind:refs.bridges[i],
          fieldEvidenceAttachmentId:'fieldEvidenceAttachment:'+run.siteId+':'+run.sourceGroup+':'+p.bridgeKind});
      }else{
        const ready=ticket?.status==='approval',source=p.actionKind==='source-recheck-pilot';
        const gate=ready?(run.status==='ready'?'approval-gated-ready':'approval-gated-review'):
          ticket?.status==='field-needed'?'field-needed':'hold';
        const notice=refs.notices.find(sameGroup(p)),attachment=refs.attachments.find(sameGroup(p));
        seededFacts(p,{executionRequestPreview:'executionRequestPreview: '+(source?
          'source recheck only after approval; no request is executed by this read model':'notice queue preview only; no send or queue write is performed'),
          expectedOutcomeRef:'expectedOutcomeRef: '+(source?'source-health-recheck-result':'notice-queue-delivery')+':not-run',
          blockerRefs:source?run.statusHistory:[notice.deliveryQueueState,notice.deliveryState],
          evidenceRefs:source?[...run.evidenceRefs,...routes.slice(1,3),siteRoute+'field-evidence-attachment',
            ...(attachment?[attachment.fieldEvidenceAttachmentId]:[])]:[...notice.evidenceRefs,siteRoute+'client-notice-by-site-view-group',routes[2]]});
        seededFacts(p,{approvalGateState:gate,pilotExecutionStatus:source&&gate==='approval-gated-ready'?gate:'approval-gated-not-run',
          pilotActionId:'limitedSafeExecutionPilot:'+p.siteId+':'+p.sourceGroup+':'+(source?'source-recheck':'notice-queue')+':'+(runs.indexOf(run)+1),
          idempotencyKey:'idempotencyKey:'+p.pilotActionId+':preview'});
      }
    }
  }
  if(id==='UI-100'){
    assert.equal(rows.length,Math.min(24,refs.pilots.length));
    for(const [i,p] of rows.entries()){
      const v=refs.pilots[i],{pilotActionId,actionKind,sourceId,siteId,sourceGroup,pilotExecutionStatus}=v;
      const same=sameGroup(v),pack=type=>refs.packs.find(q=>same(q)&&q.inputType===type)?.packId;
      const pre=pack('SourceRegistry')||'preSimulationRef:source-pack-pending';
      const node=refs.graph.find(q=>q.sourceId===sourceId&&q.nodeType==='sourceRegistry')||
        refs.graph.find(q=>same(q)&&q.nodeType==='sourceGroup');
      const kinds=actionKind==='source-recheck-pilot'?['sourceRecheck','recovery']:['clientNotice'];
      const diff=refs.diffs.find(q=>q.sourceId===sourceId&&kinds.includes(q.candidateType))||
        refs.diffs.find(q=>q.sourceId===sourceId)||refs.diffs[0];
      const notice=refs.notices.find(same);
      assert(['approval-gated-not-run','approval-gated-ready'].includes(pilotExecutionStatus));
      seededFacts(p,{pilotActionId,actionKind,siteId,sourceGroup,reconciliationId:'outcomeReconciliation:'+siteId+':'+sourceGroup+':'+(i+1),
        preSimulationRef:pre,sourceImpactBeforeRef:node?.nodeId||pre,sourceImpactAfterRef:v.sourceRecheckRef||p.postExecutionRef,
        eventImpactBeforeRef:pack('EventRecord')||'EventRecord:aggregate:pending',
        clientImpactBeforeRef:notice?.noticePreviewId||pack('PublishedView')||'clientImpact:PublishedView:pending',
        clientImpactAfterRef:v.noticeQueueRef||'noticeQueueRef:not-selected',
        sourceImpactDiff:'source-reconciliation: '+(diff?diff.sourceHealthDiff:'pending impact diff'),
        eventImpactDiff:'event-reconciliation: '+(diff?diff.eventRiskDiff:'pending EventRecord impact diff'),
        clientImpactDiff:'client-reconciliation: '+(diff?diff.clientImpactDiff:'pending client impact diff'),
        pendingReason:'pilotExecutionStatus='+pilotExecutionStatus+'; executionObserved=false; postExecutionRef=not-run',
        evidenceRefs:uniqueRefs(siteRoute+'limited-safe-execution-pilot',siteRoute+'simulation-input-pack',simRoute+'impact-diff',
          siteRoute+'impact-graph',siteRoute+'client-notice-by-site-view-group',pilotActionId,
          pack('SourceRegistry'),pack('EventRecord'),pack('PublishedView'),diff?.diffId,notice?.noticePreviewId,v.evidenceRefs),
        reconciliationStatus:pilotExecutionStatus==='approval-gated-ready'?'pending-approved-execution':'pending-execution'});
    }
  }
  if(id==='UI-097'){
    const candidates=refs.dry.filter(p=>p.candidateType==='ruleFollowUp').slice(0,12);
    assert.equal(rows.length,candidates.length||1);
    for(const [i,p] of rows.entries()){
      const v=candidates[i],site=refs.sites.find(s=>s.sourceIds.includes(v?.sourceId))||refs.sites[0];
      const siteId=site?.siteId||'unassigned-site',sourceGroup=site?.sourceGroup||'unassigned-source-group';
      const sourceId=(!v||v.sourceId==='pending-source')&&site?.sourceIds.length?site.sourceIds[0]:v?.sourceId||'pending-source';
      const candidate=v?.candidateId||'candidate:default:ruleFollowUp',diff=refs.diffs.find(d=>d.candidateId===candidate);
      const ready=refs.ready.find(d=>d.candidateId===candidate);
      const node=refs.graph.find(n=>n.sourceId===sourceId&&n.nodeType==='EventRecord')||
        refs.graph.find(n=>sameGroup({siteId,sourceGroup})(n)&&n.nodeType==='sourceGroup');
      const threshold='thresholdCandidate:confidence+0.05',scenario='scenarioCandidate:'+(v?'loitering':'presence')+'-by-site';
      const delta='ruleThresholdDelta='+threshold+'; scenarioDelta='+scenario;
      seededFacts(p,{siteId,sourceGroup,sourceId,ruleCandidateId:candidate,ruleThresholdCandidate:threshold,scenarioCandidate:scenario,
        eventRecordRef:'EventRecord:aggregate:'+siteId+':'+sourceGroup,vaFixtureRef:'vaFixtureRef:manual_ui_fulltest_va_seed_matrix',
        changedFields:v?['ruleThresholdDelta','scenarioDelta','siteImpactDelta']:[],
        siteImpactSummary:v?node?.viewerSafeImpactSummary??'siteImpactSummary: EventRecord, source health, PublishedView, and client impact are compared as read-only refs':
          'siteImpactSummary: pending site impact graph, EventRecord aggregate, and VA fixture refs',
        beforeMatchState:v?diff?.beforeState??'beforeMatchState: current site EventRecord/Rule projection':'beforeMatchState: current EventRecord/Rule projection',
        afterMatchState:v&&diff?diff.afterState+' via siteRuleVaWhatIfBySite':'afterMatchState: siteRuleVaWhatIfBySite projection',
        whatIfResultDelta:v?delta+'; '+(diff?diff.eventRiskDiff+'; '+diff.clientImpactDiff:'siteImpactDelta=viewer-safe-summary-only'):delta,
        readinessState:v&&ready?ready.readinessState:'not-run'});
      assert.deepEqual(p.affectedClientRefs,v?ready?.affectedClientRefs??(site?.viewIds||[]).map(k=>'PublishedView:'+k):[]);
    }
  }
  if(id==='UI-106')for(const [i,p] of rows.entries()){
    const a=refs[i%refs.length];
    const kind=({'onvif-real-device':'onvif-connector-evidence','external-whep-turn':'external-whep-turn-connector-evidence',
      'real-cloud-vlm-provider':'cloud-provider-connector-evidence'})[a.bridgeKind]||'field-connector-evidence';
    seededFacts(p,{connectorKind:kind,fieldAttachmentRef:siteRoute+'field-evidence-attachment#'+a.fieldEvidenceAttachmentId,
      endpointApprovalRef:'endpoint-approval-required:'+kind,credentialApprovalRef:'credential-approval-required:'+kind,
      fieldSmokeStatus:a.fieldSmokeStatus||'field-smoke-not-run',redactedConnectorEvidence:'redactedConnectorEvidence: '+(a.redactedFieldEvidence||
        'endpoint, locator, credential, provider, and debug material omitted'),
      conditionRefs:[...a.conditionRefs,'credential-approval-required','endpoint-approval-required',p.fieldSmokeStatus],
      evidenceRefs:[...a.evidenceRefs,'/ops/api/actions/readiness-preflight','/ops/api/actions/source-recheck-pilot',
        '/ops/api/actions/outcome-reconciliation','/ops/api/actions/receipt-bundle',siteRoute+'field-evidence-attachment',
        'onvif-connector-evidence','external-whep-turn-connector-evidence','cloud-provider-connector-evidence']});
  }
}

function verifyOperations(id,p){
  const spec=operationPanel(id);
  assert(p?.path===spec.route && p.panel===spec.panel && p.attr===spec.attr && p.method==='GET' &&
    p.role==='operator' && p.denied===403 && p.writes===0 && p.origin==='/ops/dashboard' &&
    p.reply.length>0 && p.reply.length<=spec.limit,'wrong operation screen');
  for(const row of p.reply)assert(row.length===4 && row.every(v=>/^[a-f0-9]{64}$/.test(v)),'incomplete operation');
  assert.deepEqual(p.reply,p.confirmed,'unrelated operation response');
  assert.deepEqual(p.shown,p.reply,'different visible operation');
  assert.deepEqual(p.reply,operationRows(id,p.model),'different model projection');
  const entries=p.model[spec.field];
  verifySiteLinks(id,entries,p.refs,p.model);
  if(id==='UI-090')for(const row of entries){
    const candidate=p.refs.find(c=>c.candidateId===row.candidateId);
    const type=({maintenance:'maintenance',recovering:'recovery',degraded:'clientNotice'})[row.noticeStatus];
    assert(type && (candidate||row.candidateId==='candidate:default:'+type),'different notice source');
    const kind=candidate?.candidateType??type;
    assert.equal(row.sourceId,candidate?.sourceId||'pending-source');
    assert.equal(row.noticeStatus,kind==='maintenance'?'maintenance':kind==='clientNotice'?'degraded':'recovering');
    assert.equal(row.viewerSafeTitle,row.noticeStatus[0].toUpperCase()+row.noticeStatus.slice(1)+' preview');
  }
  if(id==='UI-096'){
    // 제품은 projection별로 view group을 순회한다. 같은 site/group도 서로 다른 View를 소유한다.
    const expected=p.refs.flatMap(s=>(s.viewGroups.length?s.viewGroups:['default-view-group'])
      .map(group=>[s.siteId,s.sourceGroup,group,s.viewIds]));
    assert.deepEqual(entries.map(row=>[row.siteId,row.sourceGroup,row.viewGroup,row.affectedViewIds]),expected,
      'different site notice projection');
  }
  assert.deepEqual(p.details,operationDetails(id,p.model),'missing side panels');
  assert.deepEqual(p.gates,gateCells(id,p.model),'wrong gate display');
}



// 같은 사건의 조회 행과 저장 원본에서 표시될 필드를 산출한다. 시각은 각 모델의 시간 단위를 유지한다.
export const decisionCases=index({
  graph:'UI-040 SAFE-046',brief:'UI-041 SAFE-047',triage:'SAFE-058 UI-050',score:'SAFE-059 UI-051',
  pack:'SAFE-060 UI-052',queue:'SAFE-065 UI-055',intake:'SAFE-067 UI-057',window:'SAFE-068 UI-058',
  form:'UI-036 SAFE-038',summary:'UI-045 SAFE-052',suggestion:'UI-046 SAFE-053',preview:'UI-053 SAFE-061',
  approval:'UI-056 SAFE-066',handoff:'UI-080',
});
const decisionModels={
  graph:'timelineGraph',brief:'incidentBrief',triage:'incidentTriageBoard',score:'incidentDecisionScorecard',
  pack:'operationalActionPack',queue:'incidentActionReadinessQueue',intake:'evidenceIntakeFieldReadiness',
  window:'runtimeEvidenceWindow',preview:'ruleWhatIfPreview',approval:'approvalGatedRuleDraftReadiness',
  handoff:'unifiedResolutionWorkspace',
};
const templateRule={eventType:'line-crossing',classes:['person'],minConfidence:0.8,minDurationMs:1000};
function decisionScore(model,record,payload,when){
  const cards=model.scorecards;
  for(const [i,item] of cards.entries()){
    const before=cards[i-1];
    assert(item.scoreRank===i+1 && (!i||before.score>item.score||
       (before.score===item.score && before.eventId<item.eventId)),'wrong score order');
  }
  const {event,review}=record,source=event.sourceId;
  const card=cards.find(v=>v.eventId===event.eventId);
  const age=card.operatorReviewAgeMs;
  assert(Number.isSafeInteger(age)&&age>=0 && age<=Math.max(0,when-review.updatedAtMs),'wrong review generation');
  const ageReason=age>=300000?'stale-5m':age>=60000?'aged-1m':'recent';
  const status=card.sourceHealthBasis.status;
  seededFacts(card.eventRecordBasis,{eventType:'presence',eventTimeMs:event.updateTime,status:'recorded'});
  seededFacts(card.sourceHealthBasis,{sourceId:source,sourceUrlExposed:false});
  assert(status && payload.unifiedResolutionWorkspace.resolutionQueue.find(v=>v.eventId===event.eventId)
    .sourceReliability.sourceHealthStatus===status,'wrong source health');
  const similar=Math.max(0,...payload.records.filter(v=>v.event.eventId!==event.eventId).map(({event:e,review:r})=>
    (e.sourceId===source?20:0)+(e.status==='recorded'?8:0)+(r.incidentStatus==='new'?8:0)+
    ((e.scenarioType||e.scenario||e.eventType)==='presence'?25:0)));
  const key=source+'|unmapped-rule|presence|new';
  seededFacts(card.similarIncidentBasis,{score:similar,scenario:'presence',ruleId:'unmapped-rule',similarIncidentKey:key});
  const score=20+({live:0,connecting:5,stale:10}[status]??15)+Math.floor(similar*15/100)+15+
    (age>=300000?15:age>=60000?10:5);
  seededFacts(card,{score,vlmSummaryCandidateCount:0,vlmRuleCandidateStatus:'candidate-only-manual-rule-save',
    vlmSummaryCandidateStatus:'no-candidate',rawJsonExposed:false,sourceUrlExposed:false});
  const reasons=['event-record:recorded',status,'similar:'+key,'vlm-summary:no-candidate',
    'vlm-rule:candidate-only-manual-rule-save','operator-review-age:'+ageReason];
  assert.deepEqual(card.priorityReasonChips.map(p=>p.label),reasons);
  return ['score '+score+' · rank '+card.scoreRank,...reasons];
}
// 선택 사건의 공개 필드만 직렬화한다. 서버·화면·재조회가 같은 잘못된 값이어도 저장 기준으로 다시 계산한다.
export function decisionEvidence(id,origin,payload,when){
  const kind=decisionCases.get(id),key=origin.eventId,field=decisionModels[kind],model=payload[field];
  const keys=(row,names)=>Object.fromEntries(names.split(' ').filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
  const mine=v=>v.eventId===key,records=[];
  for(const {event,review,incidentRuleSuggestionReview:a} of payload.records){
    if(mine(event)){
      const item={event:keys(event,'eventId sourceId channelId eventType status startTime endTime updateTime snapshotPath clipPath'),
        review:keys(review,'reviewStatus classification updatedAtMs incidentStatus')};
      if(kind==='form'||kind==='suggestion')item.incidentRuleSuggestionReview={
        ...keys(a,'matchingRuleSuggestionPresent candidateStatus manualDraftRoute contract'),
        matchingRuleSuggestion:{...keys(a.matchingRuleSuggestion,'candidateId manualReviewRequired autoApply'),
          draftRule:keys(a.matchingRuleSuggestion.draftRule,'eventType classes minConfidence minDurationMs')}};
      records.push(item);
    }else if(kind==='score')records.push({event:keys(event,'eventId sourceId status scenarioType scenario eventType'),
      review:keys(review,'incidentStatus')});
  }
  const data={records};
  if(kind==='summary'){
    const a=payload.memorySearch.vlmSummaryCandidateReview,report=a.sourceCandidateReport;
    data.memorySearch={vlmSummaryCandidateReview:{...keys(a,'manualReviewRoute opsOnly contract query'),
      sourceCandidateReport:{matchedCandidates:report.matchedCandidates,candidates:report.candidates.map(v=>
        keys(v,mine(v)?'eventId sourceId summary matchedTerms':'eventId'))}}};
  }else if(kind==='graph'){
    const owned=s=>s.startsWith('incident-timeline:'+key+':');
    data[field]={nodes:model.nodes.filter(v=>owned(v.id)).map(v=>keys(v,'id stage title status timeMs')),
      edges:model.edges.filter(v=>owned(v.from)||owned(v.to)).map(v=>keys(v,'from to label')),
      auditLinkage:keys(model.auditLinkage,'separateFromEventPostPayload')};
  }else if(kind==='handoff'||kind==='score'){
    data.unifiedResolutionWorkspace={resolutionQueue:payload.unifiedResolutionWorkspace.resolutionQueue.filter(mine)
      .map(v=>keys(v,kind==='score'?'eventId sourceReliability':'eventId incidentCommandHandoff incidentSourceCorrelation'))};
    if(kind==='score')data[field]={scorecards:model.scorecards.map(v=>mine(v)?v:keys(v,'eventId scoreRank score'))};
  }else if(field){
    const rows={brief:'briefs',triage:'cards'}[kind]||'items';
    data[field]={...keys(model,'contract defaultVlmEnrichmentEnabled modelProviderDependency'),[rows]:model[rows].filter(mine)};
  }
  return {origin,when,data};
}

export function decisionCells(id,origin,payload,when){
  const kind=decisionCases.get(id),{eventId:key,sourceId:source,time,updated}=origin;
  const one=rows=>{
    const owned=rows.filter(v=>v.eventId===key);
    assert.equal(owned.length,1,'wrong decision target');return owned[0];
  };
  const record=one(payload.records.map(v=>({...v,eventId:v.event.eventId})));
  seededFacts(record.event,{sourceId:source,channelId:source,eventType:'presence',status:'recorded',
    startTime:time,endTime:time,updateTime:time,snapshotPath:'',clipPath:''});
  if(kind!=='handoff')seededFacts(record.review,{reviewStatus:'reviewing',classification:'unclassified',
    updatedAtMs:updated,incidentStatus:'new'});
  const model=payload[decisionModels[kind]],selectors=[];
  const add=(selector,...values)=>selectors.push([selector,values.map(panelCell)]);
  let card;
  const row=name=>{card='[data-'+name+'="'+key+'"]';};
  const cells=(suffix,...values)=>add(card+' '+suffix,...values);
  const badges=(...values)=>cells('> .badge-row .chip',...values);
  const root='/ops/rules?draftEventId='+key,link=root+'&whatIfPreview=1';
  const manual='candidate-only-manual-rule-save';
  const checkBoundary=b=>{
    for(const [k,v] of Object.entries(b))if(/Performed$|Applied$|Called$|Executed$|Exposed$|PayloadChanged$|ExposureAdded$|SchemaChanged$/.test(k))
      assert.equal(v,false,'wrong decision boundary '+k);
  };
  if(model)checkBoundary(model.contract??model);
  if(kind==='graph'){
    assert(origin.graphTime===time||origin.graphTime===0);
    const prefix='incident-timeline:'+key+':';
    const stages=['source-state','event-record','operator-action','alert-dry-run','close-state'];
    const nodes=model.nodes.filter(n=>n.id.startsWith(prefix));
    const edges=model.edges.filter(n=>n.from.startsWith(prefix)||n.to.startsWith(prefix));
    const titles=['source state '+source,'event presence','operator action operator-triage','alert dry-run pending','incident new'];
    assert.equal(nodes.length,5);assert.equal(edges.length,4);
    assert.equal(model.auditLinkage.separateFromEventPostPayload,true);
    for(const [i,stage] of stages.entries()){
      const node=prefix+stage;
      seededFacts(nodes[i],{id:node,stage,title:titles[i],status:['scoped','recorded','reviewing','pending','new'][i],
        timeMs:[origin.graphTime,origin.graphTime,updated,0,updated][i]});
      add('[data-incident-timeline-node="'+node+'"][data-stage="'+stage+'"] strong',titles[i]);
      if(i){
        const from=prefix+stages[i-1],label=stages[i-1]+'->'+stage;
        seededFacts(edges[i-1],{from,to:node,label});
        add('[data-incident-timeline-edge="'+from+':'+node+'"]',label);
      }
    }
  }else if(kind==='brief'){
    row('incident-brief-card');
    seededFacts(model,{defaultVlmEnrichmentEnabled:false,modelProviderDependency:false});
    const b=one(model.briefs);
    seededFacts(b,{reviewStatus:'reviewing',incidentStatus:'new',incidentId:'incident:'+key});
    const values=['operator-triage','tracked object','source '+source+' rule unmapped-rule status recorded',
      'local EventRecord/review state only; VLM enrichment default-off'];
    for(const [i,k] of ['action','object','context','environment'].entries()){
      seededFacts(b[k+'Slot'],{key:k,value:values[i]});
      cells('strong[data-event-semantic-field="'+k+'"]',values[i]);
    }
  }else if(kind==='triage'){
    row('incident-triage-card');
    const a=one(model.cards);
    seededFacts(a,{sourceId:source,ruleId:'unmapped-rule',scenario:'presence',priorityRank:47,priority:'high',
      priorityReasons:['lane:in-progress','vlm-candidate'],reviewUpdatedAtMs:updated,eventTimeMs:time,
      reviewState:'reviewing',lane:'in-progress',incidentStatus:'new',vlmCandidateStatus:manual,
      similarIncidentKey:source+'|unmapped-rule|presence|new'});
    cells('.table-cell-main span',source+' · unmapped-rule · presence');
    badges('high','reviewing','new',...a.priorityReasons);
  }else if(kind==='score'){
    row('incident-decision-scorecard-event');one(model.scorecards);
    badges(...decisionScore(model,record,payload,when));
  }else if(kind==='summary'){
    const wrapper=payload.memorySearch.vlmSummaryCandidateReview;
    seededFacts(wrapper,{manualReviewRoute:'/ops/events',opsOnly:true});
    checkBoundary(wrapper.contract);
    const report=wrapper.sourceCandidateReport,a=one(report.candidates);
    assert.equal(report.matchedCandidates,report.candidates.length);
    seededFacts(a,{sourceId:source,summary:origin.summary});
    assert.equal(wrapper.query,registeredExactCase(id).actions.find(a=>a.kind==='fill-control').value);
    assert(a.matchedTerms.length && a.matchedTerms.every(term=>origin.summary.toLowerCase().includes(term.toLowerCase())));
    row('vlm-summary-candidate-event');cells('> p:not(.form-note)',origin.summary);badges(...a.matchedTerms);
  }else if(kind==='suggestion'||kind==='form'){
    const a=record.incidentRuleSuggestionReview;
    seededFacts(a,{matchingRuleSuggestionPresent:true,candidateStatus:manual,manualDraftRoute:'/ops/rules'});
    seededFacts(a.contract,{ruleRegistryWritePerformed:false,autoRuleApplied:false});
    seededFacts(a.matchingRuleSuggestion,{candidateId:key+'-candidate',manualReviewRequired:true,autoApply:false});
    seededFacts(a.matchingRuleSuggestion.draftRule,templateRule);
    row('event-id');
    cells('.ops-incident-rule-suggestion-card .chip:first-child',manual);
    cells('.ops-incident-rule-suggestion-card [data-incident-rule-draft-route][href="/ops/rules"]','룰 draft 검토');
  }else if(kind==='handoff'){
    const {incidentCommandHandoff:handoff,incidentSourceCorrelation:c}=one(model.resolutionQueue);
    seededFacts(c,{sourceId:source,eventId:key});
    assert.equal(typeof c.sourceRecheckRequired,'boolean');
    seededFacts(handoff,{sourceId:source,eventId:key,sourceCause:c.sourceCauseCategory,
      continuityDrillCandidate:c.sourceRecheckRequired?'continuity-drill-review-required':'continuity-drill-ready',
      commandPlanDraft:'/ops/api/live-operations/command-plan'});
    seededFacts(handoff.boundaries,{commandPlanExecuted:false,sourceRecheckExecuted:false,recoveryExecuted:false,clientNoticeSent:false});
    row('v350-incident-command-handoff');
    cells('p:nth-child(-n+3) > span',handoff.sourceCause,handoff.continuityDrillCandidate,handoff.commandPlanDraft);
  }else{
    const a=one(model.items);
    if(kind!=='preview')seededFacts(a,{sourceId:source});
    if(kind==='pack'){
      row('operational-action-pack-event');
      const v=a.actions;
      seededFacts(v.releaseSafeEvidenceBundle,{releaseSafe:true,rawEvidenceIncluded:false,available:false});
      seededFacts(v.releaseSafeEvidenceBundle.bundlePayload,{eventId:key});
      seededFacts(v.ruleDraftRoute,{available:true,route:root,mode:'manual-draft-only',ruleRegistryWritePerformed:false});
      seededFacts(v.alertDryRunRoute,{available:true,route:'/ops/api/alerts/deliveries/dry-run',externalDeliveryPerformed:false});
      seededFacts(v.sourceHealthRecheck,{available:true,route:'/ops/api/source-health',sourceId:source,dryRunOnly:true,sourceHealthWritePerformed:false});
      badges('new','release-safe','manual draft only','dry-run only','source check only');
    }else if(kind==='queue'){
      row('incident-action-readiness-event');
      seededFacts(a,{readinessStatus:'blocked',manualApprovalRequired:true,fieldSmokeRequired:false,autoActionWritePerformed:false,
        externalDeliveryPerformed:false,reviewStatus:'reviewing',blockerReasons:['release-safe-evidence-missing']});
      badges('readinessStatus blocked','fieldSmokeRequired false','manual approval required','autoActionWritePerformed false','externalDeliveryPerformed false');
      cells('.incident-action-readiness-blockers span',a.blockerReasons[0]);
      assert.equal(a.followUps.length,4);
      for(const [i,u] of a.followUps.entries()){
        const type=['release-safe-evidence-bundle','manual-rule-draft','alert-dry-run','source-health-recheck'][i];
        seededFacts(u,{type,status:i?'ready':'blocked',fieldSmokeRequired:false,blocker:i?'':'snapshot-or-clip-evidence-missing',operatorApprovalRequired:true,externalDeliveryPerformed:false,autoActionWritePerformed:false,
          route:['/lab/analysis/events/evidence/bundle',root,'/ops/api/alerts/deliveries/dry-run','/ops/api/source-health'][i]});
        cells('[data-readiness-follow-up="'+type+'"] span',u.status+' · '+u.route,
          'field smoke not required · external delivery 미수행 · auto action write 없음',...(u.blocker?[u.blocker]:[]));
      }
    }else if(kind==='intake'){
      row('evidence-intake-field-event');
      seededFacts(a,{evidenceIntakeStatus:'blocked',sourceHealthReadiness:'not-run',fieldSmokeStatus:'not-run',endpointCredentialRequired:false});
      seededFacts(a.releaseSafeEvidenceIntake,{snapshotPathPresent:false,clipPathPresent:false,rawEvidenceIncluded:false,
        credentialMaterialExposed:false,sourceUrlMaterialExposed:false,rawEvidenceMaterialExposed:false,providerMaterialExposed:false});
      assert.deepEqual(a.preconditions.map(p=>[p.type,p.status]),[['redacted-evidence-intake','blocked'],
        ['source-health-recheck','not-run'],['field-smoke-precondition','not-run']]);
      badges('evidenceIntakeStatus blocked','sourceHealthReadiness not-run','fieldSmokeStatus not-run','endpointCredentialRequired false','not-required');
    }else if(kind==='window'){
      row('runtime-evidence-event');
      assert.equal(a.runtimeWindowStatus,'bounded');
      seededFacts(a.runtimeEvidencePacket,{eventRecordPresent:true,eventTimeMs:time,windowStartMs:time-15000,windowEndMs:time+15000,
        eventWindowMs:15000,boundedLocalBuffer:true,pageSessionOnly:true,persistentArchiveCreated:false,longrunSubstitute:false,
        thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false});
      badges('runtimeWindowStatus bounded','boundedLocalBuffer true','pageSessionOnly true','longrunSubstitute false','persistentArchiveCreated false');
      cells('.runtime-evidence-window-grid p:nth-child(2) span','15000 · '+(time-15000)+' → '+(time+15000));
    }else if(kind==='preview'){
      row('rule-what-if-preview-event');
      seededFacts(a.preview,{eventId:key,sourceId:source,draftOnly:true,matchingRuleSuggestionPresent:true,
        manualDraftRoute:link,candidateStatus:manual,manualSaveRequired:true,ruleRegistryWritePerformed:false,autoRuleApplied:false});
      seededFacts(a.preview.draftComparison,{sourceEventType:'presence',comparisonResult:'candidate-ready',fullReplayEngineExecuted:false});
      seededFacts(a.preview.conditionPreview,templateRule);
      badges(manual,'draft-only','manual save','no full replay','rule write 없음');
      cells('.rule-what-if-preview-comparison p:nth-child(2) span','line-crossing · person · confidence 0.8 · duration 1000');
    }else{
      row('approval-gated-rule-draft-event');
      seededFacts(a,{candidateStatus:manual,approvalState:'approval-required',validationState:'ready-for-approval',manualApprovalRequired:true});
      seededFacts(a.validationSummary,{matchingRuleSuggestionPresent:true,fullReplayEngineExecuted:false});
      seededFacts(a.stagedDraft,{...templateRule,noAutoSave:true,noAutoApply:true,manualSaveRequired:true,ruleRegistryWritePerformed:false,
        manualDraftRoute:link+'&approvalDraft=1&approvalState=approval-required'});
      badges('approvalState approval-required','validationSummary ready-for-approval','manual approval required','noAutoSave true',
        'noAutoApply true','ruleRegistryWritePerformed false');
    }
  }
  return selectors;
}

function verifyDecision(item,p){
  const id=item.caseId,kind=decisionCases.get(id);
  const key=item.workflow.setup.find(s=>s.kind==='seed-reviewed-state')?.fixtureId||id.toLowerCase()+'-fixture';
  assert(p?.target===key && p.path==='/ops/api/events/reviews' && p.method==='GET' && p.denied===403 &&
    p.writes===0 && p.before===p.after && /^[a-f0-9]{64}$/.test(p.before) && p.first.length,'wrong decision owner');
  const {origin,data,when}=p.evidence;
  assert.equal(origin.eventId,key);
  assert.equal(p.before,mutationTextDigest(JSON.stringify(origin,Object.keys(origin).sort())));
  assert(Number.isSafeInteger(when)&&when>=origin.time);
  assert.deepEqual(p.first,decisionCells(id,origin,data,when),'different decision projection');
  if(kind!=='handoff')assert.deepEqual(p.reviewFields,['reviewing','unclassified'],'wrong displayed review fields');
  assert.deepEqual(p.first,p.displayed,'decision not reflected');
  assert.deepEqual(p.first,p.confirmed,'decision changed after operation');
  assert(p.first.every(([css,cells])=>css.includes(key)&&cells.length&&cells.every(v=>/^[a-f0-9]{64}$/.test(v))),'missing cells');
  if(kind==='summary')assert.equal(new URLSearchParams(p.query).get('q'),item.actions.find(a=>a.kind==='fill-control').value);
  if(id==='UI-046')assert.deepEqual(p.link,['/ops/events',key,key+'-candidate','/ops/rules']);
  if(kind==='form')assert.deepEqual(p.draft,[key,'line-crossing','0.8','1000','any']);
  if(kind==='approval')assert.deepEqual(p.draft,['approval-required',key,'manual approval required','noAutoSave true',
    'noAutoApply true','ruleRegistryWritePerformed false','fullReplayEngineExecuted false']);
}


export const scopeScreens=index({
  decisions:[...decisionCases.keys()].join(' '),
  home:'CLIENT-042',
  operations:[...deskPlan.keys()].join(' '),
  trend:'UI-048 SAFE-055',
  delivery:'UI-038 SAFE-042',
  incidents:'EVT-028 EVT-030 EVT-037 UI-059 UI-060 UI-054 SAFE-062 UI-039 SAFE-045 UI-042 SAFE-048 UI-043 SAFE-050 UI-044',
  rules:'RULE-002 RULE-007 RULE-015 RULE-016 RULE-022 RULE-025 RULE-040 RULE-092 SAFE-056 UI-049',
  vlm:'UI-022 UI-023 UI-024 UI-025 UI-026 UI-027 UI-028 UI-029 UI-030 UI-033 UI-034 UI-111',
  account:'AUTH-012 AUTH-013 AUTH-018 AUTH-019',
  channel:'SRC-001 SRC-006 SRC-009 SRC-011 SRC-016 SRC-017 SRC-018 SRC-020 SRC-023 SRC-066',
  health:'SRC-012 SRC-034 SRC-035 SRC-039 SRC-040 UI-073 UI-074',
  client:'SRC-038 UI-072',
  'resolution-digest':'UI-068',
  event:'UI-070 UI-071 UI-032',
  provider:'SAFE-054 UI-047',
  diagnostics:'SAFE-028 UI-031',
});
export const providerRoute='/ops/api/onvif/credential-provider-status';
export function verifyProviderStatus(p){
  const r=p?.providerReadiness;
  assert(p?.ok===true && p.schema==='media-server.ops.v390-onvif-credential-provider-status.v1' &&
    p.status==='sanitizedCredentialProviderStatusSummary' && p.decision?.primarySelection==='none' &&
    p.decision.fallbackSelection==='in-memory-fixture' && r?.primaryProvider==='none' &&
    r.primaryProviderReady===false && r.fallbackProvider==='in-memory-fixture' && r.fallbackProviderReady===true &&
    r.productPersistentSecretStoreEnabled===false && r.externalSecretManagerEnabled===false && r.statusSummaryOnly===true,
  'wrong credential provider selection');
  assert(p.boundaries?.opsOnly===true && p.boundaries.readOnly===true &&
    p.redactionSummary?.referenceValueExposed===false &&
    (!Object.hasOwn(p.boundaries,'referenceValueExposed') || p.boundaries.referenceValueExposed===false) &&
    [p.redactionSummary,p.boundaries].every(group=>['credentialLookupPerformed','credentialReferenceValueIncluded',
      'credentialMaterialExposed','secretMaterialStored','sourceRegistrySecretFields',
      'publishedViewSecretFields','clientViewerExposureAdded'].every(key=>group?.[key]===false)),
  'unsafe provider summary');
}

function oneTarget(rows,key,id){
  const matches=rows.filter(row=>row[key]===id);
  assert.equal(matches.length,1,'missing or duplicate '+key);
  return matches[0];
}
function viewerConditionLabel(status,reason,language){
  const standby=['no-subscriber','no-egress-session'].includes(reason)||status==='standby';
  const labels={
    offline:['대기','Standby'],stale:['지연','Delayed'],error:['오류','Error'],failed:['오류','Error'],
    standby:['대기','Standby'],connecting:['연결 중','Connecting'],live:['활성','Active'],
  };
  return (labels[standby?'standby':status]??['확인 필요','Check status'])[language==='en'?1:0];
}
function visibleViewer(id,viewer,target){
  const {assigned,visible,buttons,selected,title,username,principal,route,detail,role}=viewer;
  assert(role==='viewer' && username && username===principal && route==='/client/dashboard' &&
    detail?.viewId===target && selected===target && title && title===detail.name,'wrong viewer selection');
  const allowed=id==='SRC-017'?assigned:[target];
  assert.deepEqual(visible.slice().sort(),allowed.slice().sort(),'viewer assignment differs');
  assert.deepEqual(buttons.slice().sort(),allowed.slice().sort(),'wrong viewer buttons');
  assert(viewer.restored===true && viewer.listName===title && viewer.hash===target,'viewer state or restoration differs');
  assert.deepEqual(viewer.scopes,assigned.flatMap(fixtureViewerScopes).sort(),'wrong viewer scopes');
  assert(viewer.read===200 && viewer.method==='GET' &&
    viewer.path==='/client/api/views/'+target+'/dashboard' && viewer.forbidden===0 && viewer.writes===0,
  'wrong dashboard observation');
  if(id==='SRC-017'){
    assert(assigned.length===2 && viewer.before!==target && viewer.before===assigned[0] && target===assigned[1] &&
      viewer.clicked===target && viewer.hash===target && viewer.beforeDetail===viewer.before &&
      viewer.listName===title && viewer.restored===true,'new view was not selected or restored');
  }else if(!['SRC-011','SRC-020'].includes(id))assert.deepEqual(assigned,[target],'wrong assigned viewer');
}

function verifyChannelScreen(id,input,m,r){
  const {target,sources,views,rows,detail}=r;
  const source=oneTarget(sources,'sourceId',target),view=oneTarget(views,'viewId',target);
  const row=oneTarget(rows,'id',target);
  assert(view.sourceId===target && source.enabled===true && view.enabled===true &&
    row.enabled===true && row.name && row.name===view.name && detail.id===target && detail.name===row.name &&
    source.kind===detail.kind && detail.zone===source.zone,'wrong channel display');
  assert.deepEqual(detail.groups,view.groups,'wrong displayed view scope');
  assert.deepEqual(detail.rules,view.rules,'wrong displayed view rules');
  const expected=sources.map(v=>v.sourceId).sort();
  assert(new Set(expected).size===expected.length,'duplicate source row');
  assert.deepEqual(rows.map(v=>v.id).sort(),expected,'wrong channel count or identity');
  for(const entry of rows){
    const s=sources.find(x=>x.sourceId===entry.id),linked=views.filter(x=>x.sourceId===entry.id);
    const v=linked.find(x=>x.viewId===entry.id)||linked[0];
    assert(entry.enabled===(s?.enabled!==false && v?.enabled!==false) &&
      entry.name===(v?.name||s?.name),'wrong channel list row');
  }
  if(['SRC-001','SRC-009','SRC-017','SRC-018','SRC-066'].includes(id)){
    const create=['SRC-001','SRC-017'].includes(id),atomic=id==='SRC-066';
    assert(m?.changed && m.fixtureId===target && m.method===(create?'POST':'PUT') &&
      input && row.name===mutationTextDigest(input.displayName) && source.name===row.name &&
      source.kind===(atomic?'rtsp':input.kind||'file'),'wrong saved channel identity');
    const kinds=atomic?['onvif/channels']:['sources','views'];
    assert.deepEqual(r.writes.map(w=>[w.method,w.path,w.status]),kinds.map(k=>[m.method,
      '/ops/api/'+k+(create?'':'/'+target),create?201:200]),'wrong channel writes');
    for(const w of r.writes){
      assert(w.id===target && w.returned===target && w.name===row.name,'wrong channel response');
    }
    assert.deepEqual(r.stored,{source,view},'wrong durable pair');
    if(id==='SRC-009')assert(source.zone===mutationTextDigest(input.zone) && row.hasZone &&
      r.writes[0].zone===source.zone,'wrong channel zone');
    if(id==='SRC-018'){
      assert.deepEqual(view.rules,input.allowedRuleIds);
      assert.deepEqual(view.groups,input.clientGroups);
      assert.deepEqual(r.writes[1].rules,view.rules);
      assert.deepEqual(r.writes[1].groups,view.groups);
    }
    if(atomic)assert(r.writes[0].paired===target && detail.onvif && r.atomicUnchanged &&
      r.rejection===400,'missing ONVIF pair or rejected preflight');
  }
  if(id==='SRC-017'){
    assert(r.unassigned?.path==='/client/api/views/'+target+'/dashboard' && r.unassigned.status===403,
      'missing unassigned viewer rejection');
    visibleViewer(id,r.viewer,target);
    assert(r.viewer.title===r.stored.view.name,'viewer differs from saved view name');
  }
  if(['SRC-011','SRC-020','SRC-023'].includes(id)){
    visibleViewer(id,r.viewer,target);
    const other=r.blocked;
    if(id!=='SRC-023')assert.deepEqual(r.viewer.assigned,[target,other],'inactive peer not assigned');
    assert(other && other!==target && oneTarget(views,'viewId',other).sourceId===other &&
      oneTarget(views,'viewId',other).enabled===(id!=='SRC-020') &&
      oneTarget(sources,'sourceId',other).enabled===(id!=='SRC-011') &&
      r.viewer.deniedPath==='/client/api/views/'+other+'/dashboard' &&
      r.viewer.denied===(id==='SRC-023'?403:404),'wrong disabled or unassigned channel');
  }
}

function verifyAccountScreen(id,m,r){
  const {account,detail,row,stored,keys,values,history,hash}=r;
  assert.deepEqual(account,stored,'public account differs from store');
  assert.deepEqual(detail,account,'wrong account detail');
  assert(row.username===account.username && row.name===account.name && row.enabled===account.enabled &&
    account.name && account.username && account.role && hash && keys===0 && values===0,'private or unrelated account');
  if(['AUTH-012','AUTH-013'].includes(id)){
    assert(history>0 && r.viewer===account.username && account.role==='viewer','missing populated history');
  }else {
    const created=id==='AUTH-018';
    assert(m?.changed && account.username===mutationTextDigest(m.fixtureId) && account.name===m.selection.displayName &&
      account.role===(created?'viewer':editedFixtureAccount.role) && account.enabled===created,'wrong account saving');
    assert.deepEqual(account.scopes,created?fixtureViewerScopes(m.selection.viewId).sort():editedFixtureAccount.scopes);
    if(created){
      const [labels,channel]=row.note.split(' / ');
      assert(row.role==='시청자' && row.scope==='4개 범위' && channel==='채널 '+m.selection.viewId,
        'wrong viewer scope summary');
      assert.deepEqual(labels.split(', ').sort(),['라이브','대시보드','이벤트','메타데이터'].sort(),'wrong viewer grants');
    }else assert(row.role==='운영자' && row.scope==='운영 콘솔' && row.note==='','wrong updated account list');
    assert(r.reject?.target===account.username && r.reject.method===(created?'POST':'PUT') &&
      r.reject.status===400 && r.reject.unchanged,'missing rejected account readback');
  }
}

const sourceDisplays={
  'SRC-034':['onboarding-quality','onboardingQualitySummary',['sourceOnboardingReadyCount','sourceOnboardingWarningCount','sourceOnboardingBlockedCount','sourceOnboardingDuplicateCount','sourceOnboardingMissingViewCount']],
  'SRC-035':['reliability-timeline','reliabilityTimelineSummary',['sourceReliabilityLiveCount','sourceReliabilityStaleCount','sourceReliabilityOfflineCount','sourceReliabilityWarningCount','sourceReliabilityTransitionCount']],
  'SRC-039':['reliability-search-metrics','sourceReliabilitySearchMetricsSummary',['sourceReliabilityMatchedMetricCount','sourceReliabilityReconnectMetricCount','sourceReliabilityStaleMetricCount','sourceReliabilityOfflineMetricCount','sourceReliabilitySavedViewCount']],
  'SRC-040':['backup-recovery-handoff','backupRecoverySourceHandoffSummary',['sourceBackupHandoffInputCount','sourceBackupHandoffRecoveryPlanCount','sourceBackupHandoffStaleCount','sourceBackupHandoffOfflineCount','sourceBackupHandoffValidationReadyCount']],
};
export function sourceDisplay(id){
  const owner=({'SRC-012':'SRC-035','UI-073':'SRC-039','UI-074':'SRC-040'})[id]||id;
  const [suffix,summary,counters]=sourceDisplays[owner];
  return {owner,path:'/ops/api/source-registry/'+suffix,summary,counters};
}
// 같은 상태·이름을 가진 소스도 감사 대상은 다르므로 응답과 화면 양쪽을 원래 ID에 결속한다.
function sourceAuditPath(id){
  return '/ops/sources#auditArea=channels&auditPreset=source-health-state-change&'+
    'auditAction=source-health-state-change&auditTarget='+encodeURIComponent('source:'+id);
}
function verifySourceDisplay(id,r){
  const {owner,path,counters}=sourceDisplay(id);
  const {summary:s,items}=r;
  assert(r.path===path && r.status===200 && items.length && new Set(items.map(x=>x.key)).size===items.length &&
    items.every(x=>x.key) && r.writes===0,'wrong source summary');
  let counts;
  if(owner==='SRC-034'){
    counts=[s.readySources,s.warningSources,s.blockedSources,s.duplicateCanonicalSourceKeys,s.missingPublishedViewCount];
    assert(s.sourceCount===items.length && items.every(x=>x.kind && x.issues===x.issueCount &&
      x.quality && x.reason && x.ready===(x.state==='ready')),'wrong onboarding input');
    assert.deepEqual(r.displayed,items.filter(x=>x.state!=='ready').slice(0,6).map(x=>[x.state,x.name,x.quality,x.reason]),'wrong onboarding row');
    for(const state of ['ready','warning','blocked'])assert.equal(items.filter(x=>x.state===state).length,s[state+'Sources']);
  }else if(owner==='SRC-035'){
    counts=[s.live,s.stale,s.offline,s.warningSources,s.statusTransitionCount];
    assert(s.sourceCount===items.length && s.statusTransitionCount===items.reduce((n,x)=>n+x.changes,0),
      'wrong timeline population');
    const displayed=[];
    for(const row of items){
      const [now,...past]=row.history;
      assert(row.status && now?.type==='current-health' && now.status===row.status && now.sourceId===row.key &&
        past.length===row.changes && past.every((e,i)=>e.sourceId===row.key && e.type==='audit-status-change' &&
          e.auditId && e.auditTarget==='source:'+row.key && e.status && Number.isFinite(Date.parse(e.at)) && (!i||Date.parse(e.at)<=Date.parse(past[i-1].at))) &&
          new Set(past.map(e=>e.auditId)).size===past.length,'wrong source history');
      assert(row.audit===sourceAuditPath(row.key) && Number.isSafeInteger(row.reconnect) &&
        row.reconnect>=0 && now.summary,'wrong source audit target');
      if(row.status!=='live'||row.warnings||row.changes)
        displayed.push([row.status,row.name,row.changes,now.summary,row.audit,row.reconnect]);
    }
    assert.deepEqual(r.displayed,displayed.slice(0,8),'wrong timeline display');
    if(id==='SRC-012'){
      const v=r.viewer,h=oneTarget(items,'key',r.source);
      visibleViewer(id,v,r.target);
      const population=r.ops.population;
      assert.deepEqual(population.find(([key])=>key===r.source),[r.source,h.status],'missing dashboard source');
      const shown=population.filter(([,s])=>s!=='live').slice(0,3).some(([key])=>key===r.source);
      const label=({offline:'오프라인',stale:'지연',connecting:'연결 중',live:'수신'})[h.status];
      assert.equal(r.ops.caption,shown?'소스 #'+r.source+' '+label:
        '영상 수신 '+population.filter(([,s])=>s==='live').length+'/'+population.length,'wrong dashboard status');
      assert(r.kind==='file' && r.viewSource===r.source && r.ops.id===r.source && r.ops.status===h.status && r.ops.dashboard &&
        r.ops.visibleStatus===r.ops.status && v.health===r.ops.status && v.healthDisplayed.includes(viewerConditionLabel(v.health,v.healthReason,'ko')) &&
        r.ops.sampled===r.ops.confirmed,'wrong source health projection');
    }
  }else if(owner==='SRC-039'){
    counts=[s.matchedSourceCount,r.reconnect,r.stale,r.offline,r.presets.length];
    assert(s.matchedSourceCount===items.length && r.filters.length && r.presets.length &&
      r.presets.every(([key,,route])=>key && route==='/ops/sources#sourceReliabilityView='+key) &&
      items.every(x=>x.health && x.audit===sourceAuditPath(x.key) && Number.isSafeInteger(x.reconnect) &&
        x.reconnect>=0),'wrong search results');
    assert.deepEqual(r.displayed,[r.filters,r.presets],'wrong filters or saved view');
    assert.deepEqual(r.results,items.filter(x=>x.health!=='live'||x.warnings||x.reconnect).slice(0,8)
      .map(x=>[x.health,x.name,x.reconnect,x.audit]),'wrong source search result');
  }else{
    counts=[items.length,s.recoveryValidationPlanCount,r.stale,r.offline,s.validationReadyCount];
    assert(r.plan.length && r.plan.length===s.recoveryValidationPlanCount && items.every(x=>x.status) &&
      r.plan.every(x=>x[1]),'missing recovery inputs');
    const routes=['/ops/api/source-registry/snapshot','/ops/api/views','/ops/api/source-health'];
    assert.deepEqual(items.map(x=>x.route),[...routes,path],'wrong backup inputs');
    assert.deepEqual(r.plan.map(x=>x[2]),[...routes,'/client/api/views'],'wrong validation destinations');
    assert(items.every(x=>Number.isSafeInteger(x.affected)&&x.affected>=0),'missing affected count');
    assert.deepEqual(r.displayed,[items.map(x=>[x.key,x.status,x.route,x.affected]),r.plan],'wrong backup handoff');
  }
  assert(counts.every(v=>Number.isSafeInteger(v)&&v>=0),'invalid source count');
  assert.deepEqual(r.counters,counters.map((selector,i)=>[selector,String(counts[i])]),'wrong source panel counters');
}

function verifyScopeEvent(id,r){
  assert(r.path==='/ops/api/events/reviews' && r.status===200 && r.eventId && r.eventId===r.owner &&
    r.writes===0 && r.forbidden===0,'wrong event scope');
  if(id==='UI-032'){
    assert(r.owner===registeredExactCase(id).workflow.setup.find(s=>s.kind==='seed-reviewed-state').fixtureId &&
      r.selector==='[data-testid="ops-vlm-event-review-card"]' && r.outside===0 && r.expected.length===4 &&
      r.expected.every(x=>x) && r.evidence.length===2,'missing review card');
    assert.deepEqual(r.values,r.expected,'wrong event explanations');
    assert.deepEqual(r.tags,r.evidence,'wrong evidence state');
  }else{
    const cause=id==='UI-070',q=r.fields;
    assert(r.selector===(cause?'#v330IncidentSourceCorrelationGrid':'#v330OperatorRecheckRecoveryQueueGrid') &&
      q.sourceUrlExposed===false && q.viewerClientExposureAdded===false && q.rawJsonExposed===false &&
      q.debugMaterialExposed===false,'wrong resolution panel');
    if(cause){
      assert(q.sourceCauseCategory && q.resolutionClosureImpact && q.sourceAuditRoute && q.sourceRecheckRoute &&
        r.handoff && q.resolutionDetailAttached,'missing source handoff');
      assert.deepEqual(r.values,[q.sourceCauseCategory,q.resolutionClosureImpact,q.sourceAuditRoute,'Ops-only correlation']);
    }else{
      assert(q.failedOnlyRecheck===true && q.retryCandidate && q.dryRunResultStatus && q.operatorNoteStatus &&
        q.autoRecoveryApplied===false && q.externalRecoveryPerformed===false && q.recoveryChecklist?.length &&
        isDeepStrictEqual(r.checklist,q.recoveryChecklist) && r.noteLinked && typeof q.operatorNoteLinked==='boolean' && r.handoff,'missing recovery action');
      assert.deepEqual(r.values,['enabled',q.retryCandidate,q.dryRunResultStatus,q.operatorNoteStatus]);
    }
  }
}
// 격리 시드와 사용자 동작을 기준으로 판독한다. 응답과 화면이 같은 다른 대상을 가리켜도 구별한다.
let ruleSeed;
const eventLabels={presence:'감지',enter:'진입',exit:'이탈','line-crossing':'라인 통과',
  'intrusion-dwell':'침입 후 체류','re-entry':'재진입','wrong-direction':'역방향 이동',
  'intrusion-after-line-crossing':'라인 통과 후 영역 침입',loitering:'배회','zone-occupancy':'영역 점유'};
function verifyRulePanel(id,r,m){
  ruleSeed??=JSON.parse(fs.readFileSync(new URL('../../test/fixtures/manual_ui_fulltest_va_seed_matrix.json',import.meta.url)));
  const {panel:p}=r;
  assert(r.catalogRoute==='/ops/api/rules/catalog' && r.unchanged && r.writes===0,'catalog read changed state');
  for(const [name,collection] of [['va','vaRules'],['events','eventTemplates'],['profiles','profiles']]){
    const list=r[name], ids=ruleSeed[collection].map(row=>row.id);
    assert(new Set(list).size===list.length && ids.every(k=>list.includes(k)),'wrong catalog population '+name);
    assert.deepEqual(p[name].filter(k=>name!=='profiles'||list.includes(k)).sort(),[...list].sort(),'wrong list identity '+name);
  }
  if(id==='RULE-002'){
    assert(p.eventVisible && p.table.length===r.events.length && r.types.length===r.events.length,'missing event list');
    for(const {id:key,payload,type} of ruleSeed.eventTemplates){
      const scenario=Boolean(payload.scenario);
      assert.deepEqual(r.types.filter(x=>x[0]===key),[[key,type,scenario]],'wrong template type or scenario');
      assert.deepEqual(p.table.filter(x=>x[0]===key),[[key,key,scenario?'시나리오':'이벤트',eventLabels[type]]],
        'wrong template row or scenario');
    }
    return;
  }
  if(id==='RULE-092'){
    assert(r.conflict?.shown && r.conflict.id==='9201' &&
      r.conflict.detail.includes('이벤트 템플릿 ID 9201는 이미 사용 중입니다.'),'wrong duplicate conflict');
    assert.deepEqual(p.before,[]);assert.deepEqual(p.after,[],'duplicate fixture not restored');
    assert.deepEqual(p.duplicates,[['중복 채널 분석 설정 ID 9301',true],['중복 이벤트 템플릿 ID 9201',true],
      ['중복 분석 프로파일 ID 9101',true]],'wrong validation panel');
    return;
  }
  if(id==='SAFE-056'||id==='UI-049'){
    const z=p.zone;
    assert.deepEqual(r.scenario,{id:'9249',type:'re-entry',mode:'configured-zones',window:12000,from:['zone-a'],to:['zone-b']},'wrong saved scenario');
    assert(z.shown && z.id===r.scenario.id && z.draft===z.id && z.kind===r.scenario.type && z.enabled &&
      z.mode==='configured-zones' && z.basis===z.mode && z.window===r.scenario.window &&
      z.from==='zone-a' && z.to==='zone-b','wrong re-entry draft');
    assert.deepEqual(z.source,[z.from]);assert.deepEqual(z.destination,[z.to]);
    assert(z.option.includes('A→B') && ['A→B 지정 영역','영역 zone-a','재진입 zone-b'].every(t=>z.summary.includes(t)) &&
      z.note.includes('source zone 이탈 후 reEntryZoneIds destination 진입') &&
      z.review.includes('저장 후 EventRecord eventType 후보는 re-entry입니다.'),'wrong re-entry display');
    return;
  }
  const va=ruleSeed.vaRules.find(row=>row.id==='9301').payload;
  const points=va.geometry.points.map(({x,y})=>[x,y]);
  const expected={file:va.source.file,profile:va.analysis.profileId,template:va.templateStart.ruleId,
    tracker:'none',reid:'off',enabled:true,shape:'polygon',points};
  if(['RULE-007','RULE-015','RULE-025'].includes(id)){
    const trackers={none:'Tracking off',lite:'Lite tracker','kalman-lite':'Kalman-lite',bytetrack:'ByteTrack'};
    for(const {id:key,payload:v} of ruleSeed.vaRules){
      const {tracker,reid}=v.analysis.trackingPolicy;
      const values=[key,v.source.file,v.templateStart.ruleId,v.analysis.profileId,tracker,reid,v.enabled];
      assert.deepEqual(r.savedRows.filter(a=>a[0]===key),[values],'wrong saved VA row');
      const matches=p.table.filter(a=>a[0]===key);
      assert.equal(matches.length,1,'missing VA row');
      const [,target,file,template,profile,policy,,,status]=matches[0];
      assert(target===key && file.includes(values[1]) && template.trim().split(/\s/)[0]===values[2] && profile.trim().split(/\s/)[0]===values[3] &&
        policy.includes(trackers[tracker]) && policy.includes('Re-ID '+reid) && status===(v.enabled?'활성':'비활성'),
        'wrong VA list values');
    }
  }
  const {row,detail:d}=p;
  assert.deepEqual(r.binding,expected,'wrong seed rule binding');
  assert(d.shown && d.id==='9301' && row[0]===d.id && d.file===expected.file && d.label &&
    row[1].includes(d.label) && row[1].includes(expected.file) &&
    d.template===expected.template && /^9201\s*감지$/.test(row[2]) &&
    d.profile===expected.profile && /^9101(?!\d)/.test(row[3]) &&
    d.tracker===expected.tracker && d.reid===expected.reid && /Tracking off\s*Re-ID off/.test(row[4]) &&
    d.enabled==='true' && row[7]==='활성','wrong VA rule row or detail');
  if(id==='RULE-007'){
    assert(/영역\s*4점/.test(row[5]),'missing VA geometry');
    assert.deepEqual(d.points.trim().split(/\n/).map(s=>s.split(',').map(Number)),points,'wrong VA region');
  }
  if(id==='RULE-016'){
    const a=r.generated;
    assert(a && a.type==='hidden' && a.generated==='va-rule' && a.visible && a.label===a.id &&
      a.id===m.fixtureId && m.changed && m.method==='PUT','manual rule id or missing save');
    const used=new Set(a.prior.map(Number));
    let next=1;while(used.has(next))next++;
    assert(next<=9999 && String(next)===a.id,'wrong generated VA id');
    assert.deepEqual([...a.prior,a.id].sort(),[...r.va].sort(),'rule creation replaced a prior id');
    assert(m.rendered.detail.id===a.id && m.rendered.list.id===a.id,'generated rule not displayed');
  }
  if(id==='RULE-025'||id==='RULE-022'){
    const create=id==='RULE-022',values=create?['yolo',9,3,640,640]:['yolo',6,1,640,640];
    assert.deepEqual(create?r.saved:r.profile,values,'wrong profile settings');
    assert(p.policy.shown && p.policy.id===(create?'3920022':d.profile),'wrong profile detail');
    assert.deepEqual(p.policy.fields,values.map(String),'wrong rendered profile');
    if(create)assert(m.changed && m.method==='PUT' && m.fixtureId===p.policy.id,'wrong saved profile');
  }
  if(id==='RULE-040'){
    assert.deepEqual(p.initial,['lite','assist'],'invalid tracker input absent');
    assert.deepEqual(p.normalized,['none','off',true,'none','off'],'invalid tracker not normalized');
  }
}

// 화면과 응답이 같이 바뀌어도 고정된 로컬 계획·서버 평가표 및 소유 프로필을 확인한다.
export function verifyVlmPanel(id,r,m){
  const local='local-qwen3-vl-8b',small='local-qwen3-vl-4b',cloud='cloud-gemini-2-5-flash';
  const model='Qwen/Qwen3-VL-8B-Instruct',alternative='Qwen/Qwen3-VL-4B-Instruct',prompt='event-review-default';
  const check=(d,selected,allowed)=>{
    const external=allowed!==undefined;
    const options=[[local,model,true],[small,alternative,true]];
    if(external)options.push([cloud,'gemini-2.5-flash',allowed]);
    assert(d.single===true && d.hardware==='local-standard' && d.cells.hardware===d.hardware &&
      d.privacy===(external?'cloud-allowed':'local-only') && d.cells.transfer===(external?'cloud allowed':'local only'),
      'wrong dry-run settings');
    assert.deepEqual(d.selectable,options.filter(o=>o[2]).map(o=>o[0]),'wrong dry-run eligibility');
    assert.deepEqual(d.options,options.map(([key,value,ok])=>[key,value,ok,
      key===cloud?'cloud-api-connection-dry-run':'local-model-install-dry-run','missing']),'wrong dry-run model');
    assert(d.cells.rows.length===options.length,'wrong candidate count');
    for(const [i,[key,value,ok,action]] of d.options.entries()){
      const [row,button,name,locked,label,location,impact,visible]=d.cells.rows[i];
      assert(visible && key===row && key===button && value===name && locked===!ok &&
        label===(key===selected?'선택됨':'선택') && location===(key===cloud?'클라우드':'이 장비') && !location.includes(action) && impact.trim(),'wrong dry-run row');
      if(key===selected)assert(ok && d.cells.selection.includes(value+' · '+action),'wrong selected model');
    }
    for(const field of ['installPerformed','connectionPerformed','runtimeVlmCallPerformed','profileStored','sidecarStored',
      'cloudProviderApiCalled','credentialsStored','modelArtifactDownloaded','viewerClientExposureAdded'])
      assert(d.contractInvariants[field]===false,'unexpected dry-run effect '+field);
  };
  check(r.dry,id==='UI-026'?small:local);
  const mutation=id==='UI-023'||id==='UI-029';
  assert.equal(r.writes,mutation?1:0,'wrong VLM write count');
  if(id==='UI-025'){
    assert.deepEqual(r.dry.disabled.map(([model,,reason])=>[model,reason]),
      [['gemini-2.5-flash','privacy-mode-disallows-cloud'],['Gemma family','custom-terms-license-review-required']]);
    assert(r.dry.cells.disabled.length===2 && r.dry.disabled.every(([name,reason,key],i)=>{
      const [shown,why,copy]=r.dry.cells.disabled[i];
      return name===shown && reason && reason===why && copy.includes(key);
    }),'wrong disabled model explanation');
  }
  if(id==='UI-033')assert.deepEqual(r.dry.cells.runtime,['user-supplied-local-runtime','missing-model',
    'not-run','missing-model','local-only','default-off'],'wrong runtime status');
  if(['UI-022','UI-024','UI-027'].includes(id)){
    const {states,steps,selected,writes}=r.cloud;
    const verifyGuard=(v,key,a,b,blocked)=>{
      const remote=key===cloud;
      const expected=[['외부 전송',remote?(a?'acknowledged':'ack-required'):'not-applicable'],
        ['Provider logging',remote?(b?'accepted':'review-required-before-activation'):'not-applicable'],['Redaction','enforced']];
      const warnings=[remote?'cloud provider 후보는 profile 저장 전 외부 전송 경고 확인과 provider policy 검토가 필요합니다.':
        'local 후보는 외부 provider 전송을 만들지 않습니다.',remote?
        'provider logging/retention/terms 검토는 저장 payload의 privacyGuard에 accepted 상태로 남깁니다.':
        'local runtime 후보에는 provider logging review가 적용되지 않습니다.',
        'credential, prompt, raw response, source URL, raw frame bytes는 profile, sidecar, viewer/client에 저장하거나 노출하지 않습니다.'];
      assert.deepEqual(v.cards,expected.map(([title,status],i)=>[[title],[status],true,[warnings[i]]]),'wrong privacy badge or warning');
      assert.deepEqual(v.buttons,[key],'wrong privacy selection');
      assert.deepEqual(v.checks,[[a,!remote],[b,!remote]],'wrong privacy consent');
      assert(v.mode===(remote?'cloud-allowed':'local-only') && v.opt===(remote?'acknowledged':'not-acknowledged') &&
        v.blocked===blocked,'wrong privacy gate');
    };
    verifyGuard(r.local,local,false,false,false);
    assert(writes===0 && steps.length===3 && states.length===2 && r.dry.optIn==='not-acknowledged' &&
      states[0].optIn==='not-acknowledged' && states[1].optIn==='acknowledged' && selected.optIn==='acknowledged',
      'wrong consent generation or write');
    check(states[0],local,false);check(states[1],local,true);check(selected,cloud,true);
    steps.forEach((v,i)=>verifyGuard(v,cloud,i>0,i===2,i!==2));
  }
  if(mutation){
    const key=id.toLowerCase()+'-review4-fixture',c=r.change,save=id==='UI-023';
    assert(m.fixtureId===key && c.path==='/ops/api/vlm/profiles/'+key && c.status===200 &&
      c.method===(save?'PUT':'DELETE') && c.others && c.count===1,'wrong profile operation');
    const expected=[key,local,model,prompt,'ko-en',save?'pending-evaluation':'disabled',false,'',
      save?'evaluation-not-run':'review4-runtime-fixture',false,false];
    assert.deepEqual(c.before,[key,local,model,prompt,'ko-en','disabled',false,'','review4-runtime-fixture',false,false],
      'wrong initial profile');
    assert.deepEqual(c.after,save?expected:null,'wrong returned profile');
    if(save){
      assert.deepEqual(c.request,expected,'wrong submitted profile');
      assert.deepEqual(c.stored,expected,'wrong stored profile');
      const [target,label,where,state,reason]=c.row;
      assert(c.evaluation==='not-run' && target===key && label.split(/\s+/).join(' ')===key+' '+local &&
        where.includes(model) && state.includes(c.evaluation) && state.includes(expected[5]) && reason===expected[8],
        'wrong profile table');
    }
  }
  if(id==='UI-028'||id==='UI-030'){
    const modes=id==='UI-028'?['active','fallback','disabled']:['active'];
    assert.equal(r.display.length,modes.length,'missing saved VLM profiles');
    for(const mode of modes){
      const key=id.toLowerCase()+'-'+mode,p=r.display.find(p=>p.id===key);
      const active=mode==='active',reason=mode==='fallback'?'ui-028-active':active?'-':'operator-disabled';
      assert(p?.visible && p.state===mode && p.enabled===active && p.option===local && p.model===model &&
        p.prompt===prompt && p.language==='ko-en' && p.evaluation===(active?'passed':'not-run') &&
        p.runtime===false && p.provider===false && p.reason===reason,'wrong saved activation');
      assert.deepEqual(p.saved,[key,model,prompt,p.language,mode,active,p.evaluation,p.candidate??null,p.dimensions??{},
        reason,p.option,p.providerName,p.engine],
        'different persisted profile');
      const [label,where,state,detail]=p.cells;
      assert(p.cells.length===5 && p.cells[4].trim()==='삭제','wrong saved profile action');
      assert(p.providerName==='user-supplied-local-runtime' && p.engine===(active?'ollama':'not-configured') &&
        where.trim().replace(/\s+/g,' ')===model+' '+p.providerName+' · '+p.engine,'wrong profile model or runtime');
      assert(label.split(/\s+/).join(' ')===key+' '+local && where.includes(model) &&
        detail.trim()===p.reason,'wrong profile row');
      // 저장 행의 평가 셀에서만 읽는다. 별도 후보 표의 이름이나 축으로 채우지 않는다.
      const expectedAxes=active?{latency:'passed',jsonStability:'passed',explanationQuality:'passed',
        hallucinationRisk:'passed',languageQuality:'passed'}:{};
      if(active)assert.equal(p.candidate,'eval-qwen8b-'+prompt,'wrong saved candidate');
      assert.deepEqual(p.dimensions??{},expectedAxes,'wrong saved evaluation axes');
      const expectedPlan=Object.entries({prompt:p.prompt,language:p.language,jsonStability:p.dimensions?.jsonStability,
        languageQuality:p.dimensions?.languageQuality}).map(([k,value])=>[k,k+': '+(value||'-'),true]);
      assert.deepEqual(p.planning,expectedPlan,'missing or conflicting saved profile planning display');
      assert.equal(state.trim().replace(/\s+/g,' '),p.evaluation+' '+mode+' '+expectedPlan.map(x=>x[1]).join(' · '),
        'wrong saved profile cell');
      if(id==='UI-030')assert(p.candidate===r.evaluation.catalog[0][0] &&
        isDeepStrictEqual(p.dimensions,r.evaluation.catalog[0][4]),'wrong saved evaluation dimensions');
    }
  }
  if(['UI-030','UI-034','UI-111'].includes(id)){
    const {catalog,view,revision,digest,verification}=r.evaluation;
    const ok='passed',review='review-required',fail='failed';
    const cases=[['eval-qwen8b-'+prompt,model,prompt,ok,[ok,ok,ok,ok,ok]],
      ['eval-qwen4b-false-positive-review',alternative,'false-positive-review',review,[ok,ok,ok,ok,review]],
      ['eval-qwen4b-operator-question-review',alternative,'operator-question-review',fail,[fail,fail,review,fail,ok]]];
    const dimensions=['latency','jsonStability','explanationQuality','hallucinationRisk','languageQuality'];
    assert(catalog.length===cases.length && view.rows.length===cases.length,'missing evaluation candidate');
    for(const [i,[key,name,task,result,quality]] of cases.entries()){
      const [target,button,locked,title,description,axes,status,badges,visible,action]=view.rows[i];
      assert.equal(action,i===0?'반영됨':'profile draft 반영','wrong evaluation action');
      const [total,p50,p95,reason]=catalog[i].slice(6);
      assert.deepEqual([total,p50,p95],[[0.93,8200,9700],[0.82,6100,6100],[0.18,34000,34000]][i],'wrong evaluation score');
      assert.deepEqual(badges,[result],'wrong evaluation badge');
      assert(visible && reason && status.replace(/\s+/g,' ').trim()===result+' '+reason &&
        !/(?:benchmark|벤치마크)(?:\s+(?:test|result|status|결과))?\s*[:=-]?\s*(?:PASS(?:ED)?\b|통과)(?!\s*(?:가?\s*아[닌님니닙]|하지|한 것이 아|없음))/i.test(
          reason.replace(/\b(?:no|not a|not|without)\s+benchmark\s+pass(?:ed)?\b/gi,'')),'wrong evaluation claim');
      assert.deepEqual(catalog[i].slice(0,4),[key,name,task,result],'wrong evaluation source');
      assert(target===key && button===key && locked===(result===fail) && title===name &&
        description.trim().split(/\s+/).join(' ')===name+' '+task+' · '+['ko-en','ko','en'][i] &&
        catalog[i][5]===['ko-en','ko','en'][i] && status.split(/\s/)[0]===result,'wrong evaluation row');
      assert.deepEqual(catalog[i][4],Object.fromEntries(dimensions.map((axis,j)=>[axis,quality[j]])),'wrong evaluation source axes');
      const line=dimensions.map((axis,j)=>axis+':'+quality[j]).join(' · ');
      assert.equal(axes.trim().replace(/\s+/g,' '),line+' score '+total+' · latency P50 '+p50+'ms / P95 '+p95+'ms',
        'wrong evaluation axes or score');
    }
    if(id==='UI-034'){
      const {before,after}=r.evaluation;
      assert(before?.length===11 && before.every(v=>typeof v==='boolean'||typeof v==='string'),
        'missing original draft');
      assert.deepEqual(after,before,'unrelated VLM draft fields changed');
      assert.equal(view.selected,local,'wrong selected evaluation option');
    }
    assert(verification===true && revision && digest && view.prompt===prompt && view.readonly &&
      view.summary.includes(model+' · '+prompt+' · passed') && view.state==='passed (server catalog)' &&
      view.enabled===false && view.activation==='pending-evaluation' && !view.guard.includes('not-loaded') &&
      ['serverVerification=true','clientDeclaredEvaluationRejected=true','runtimeCall=false','providerCall=false']
      .every(t=>view.guard.split(' / ').filter(x=>x===t).length===1 && view.guard.split(' / ').filter(x=>x.startsWith(t.split('=')[0]+'=')).length===1),'wrong promotion guard');
    assert.deepEqual(view.payload,{candidateId:cases[0][0],expectedCatalogRevision:revision,expectedProvenanceDigest:digest},
      'wrong evaluation provenance');
  }
}

// 세 표본은 첫 진입, 같은 문서 갱신, 이탈 후 새 문서 순서다. 장시간 추세로 쓰지 않는다.
function verifyPageTrend({samples,away,unexpected}){
  assert(samples.length===3 && away.route==='/ops' && unexpected===0,'invalid dashboard lifecycle');
  const [a,b,c]=samples.map(s=>s.display.time);
  assert(a>0 && a===b && b<away.time && away.time<c,'missing dashboard re-entry');
  let last=-1;
  const metrics=({values:v})=>[...v.slice(0,3),v[3]+v[4]+v[5]];
  for(const [i,row] of samples.entries()){
    const {indices,values:v,display:d}=row;
    assert(indices.length===3 && new Set(indices).size===3 && indices.every(n=>Number.isSafeInteger(n)&&n>last) &&
      v.length===9 && v.every(n=>Number.isSafeInteger(n)&&n>=0) && v[7]<=v[8] && d.route==='/ops/dashboard','stale dashboard sample');
    last=Math.max(...indices);
    const slice=i===1?samples.slice(0,2):[row],base=metrics(slice[0]),latest=metrics(row);
    const totals=slice.map(s=>metrics(s).reduce((a,b)=>a+b,s.values[6]));
    assert.deepEqual(d.bars,totals.map((n,j)=>[(j+1)+': '+n,Math.max(12,Math.round(n/Math.max(1,...totals)*100))+'%']),
      'wrong page session sparkline');
    assert.deepEqual(d.badges,['sample '+slice.length+'/12','page-session-only','longrun evidence 아님'],'wrong trend badges');
    assert.equal(d.delta,['세션','스트림','분석','메타데이터'].map((label,j)=>{
      const diff=latest[j]-base[j];
      return label+' '+(diff===0?'변동 없음':diff>0?'+'+diff:diff);
    }).join(' · '),'wrong dashboard delta');
    assert.equal(d.baseline,'baseline '+base.slice(0,3).join('/')+' · latest '+latest.slice(0,3).join('/')+
      ' · source '+v[7]+'/'+v[8]+' · EventRecord '+v[6],'wrong trend baseline');
  }
}

export function previewDraft(id){
  const endpoint='https://alerts.example.invalid/hook';
  return {id:id.toLowerCase()+'-review4-fixture',kind:'webhook',label:'review4 preview',enabled:true,
    endpoint,webhookUrl:endpoint,retryMax:3,retryBackoffMs:2000};
}

function verifyDelivery(id,d){
  const key=id.toLowerCase()+'-review4-fixture',mask='[redacted-alert-target]',schema='media-server.ops.alert-delivery-payload-preview.v1';
  assert.deepEqual(d.body,previewDraft(id),'wrong dry-run draft');
  assert(d.path==='/ops/api/alerts/deliveries/dry-run' && d.method==='POST' && d.status===200 &&
    /^alert-dry-run-\d+$/.test(d.eventId),'wrong dry-run target');
  assert.deepEqual(d.payload,['media-server.ops.alert-delivery-dry-run.v1',true,false,false,'alert-delivery-dry-run',true]);
  assert.deepEqual(d.target,[schema,key,'review4 preview','webhook',mask,true,mask,false,false,'intrusion','sample']);
  assert.deepEqual(d.attempt.slice(0,7),[key,d.eventId,'dry-run','dry-run',true,false,false],'wrong delivery attempt');
  assert(Number.isSafeInteger(d.attempt[7]) && d.attempt[7]>0 && d.before.length===2 && d.before.every(n=>/^[0-9a-f]{64}$/.test(n)),'missing attempt log');
  assert.deepEqual(d.after,d.before,'dry-run changed event or target');
  assert.equal(d.preview,'schema '+schema+' | target '+key+' · webhook · '+mask+' | event '+d.eventId+
    ' · intrusion · sample | payload redacted yes · Event POST 변경 없음','wrong preview');
  assert.equal(d.result,'dry-run true · attempts 1 | external delivery not performed | attempt log recorded · audit alert-delivery-dry-run');
}

// 보존하는 근거는 해당 조작의 선택 사건과 공개 투영이다. API와 DOM이 함께 틀린 경우에도
// 실행 전 소유한 사건 파일, 예정된 검토 상태와 저장된 요청으로 기준을 잡는다.
function verifyIncident(item,r,m){
  const id=item.caseId,v=r.incident,key=item.workflow.setup.find(s=>s.kind==='seed-reviewed-state')?.fixtureId||id.toLowerCase()+'-fixture';
  const [target,source,stream,channel,time,updated,type]=v.seed;
  assert(key===target && v.owner===key && v.target===key && source && stream && channel===source && time>0 && updated>=time &&
    type==='presence' && v.path==='/ops/api/events/reviews' && v.writes===0 && v.forbidden===0,'wrong incident identity');
  assert.deepEqual(v.detail,v.seed,'wrong incident detail');
  assert.deepEqual(v.source,v.seed,'stale incident list');
  if(id==='EVT-028'||id==='EVT-030'){
    const proof=id==='EVT-028';
    assert.equal(v.cards.length,proof?1:2,'missing VLM pair');
    for(const [i,c] of v.cards.entries()){
      assert(c.key===(i?key+'-related-1':key) && c.seed[0]===c.key && c.seed[1]===source && c.seed[4]>0,'wrong sidecar owner');
      assert.deepEqual(c.event,c.seed);
      assert.deepEqual(c.flags,[true,!i,proof,proof],'wrong sidecar state');
      assert.deepEqual(c.labels,['EventRecord',proof?'snapshot':'snapshot 없음',proof?'short clip':'clip 없음',i?'VLM 대기':'VLM 설명']);
      assert.deepEqual(c.query,[c.key,true,true,''],'wrong observation query');
      const term=item.workflow.inputs.find(v=>v.kind==='literal-control-value' && typeof v.actualValue==='string')?.actualValue||key;
      const summary=('REVIEW4 exact local rule draft candidate '+term.trim()).trim();
      const detail=('test-owned manual draft candidate '+term.trim()).trim();
      assert.deepEqual(c.sidecars,i?[]:[[key,source,key+'-observation',mutationTextDigest(summary),mutationTextDigest(detail),
        proof?[mutationTextDigest('tree')]:[],proof?[mutationTextDigest('object?')]:[]]],'wrong owned sidecar');
      const expected=i?['VLM explanation pending for this EventRecord',
        'Ops review shows EventRecord evidence first; VLM observation text appears here when the side storage has a matching eventId.',
        'Check snapshot and clip evidence before classifying this event.',
        'Does the snapshot and short clip support the rule/scenario decision?']:
        [summary,detail,proof?'tree':'No false-positive hint was attached to the matching VLM observation.',
          proof?'object?':'No operator question was attached to the matching VLM observation.'];
      assert.deepEqual(c.explanation,expected.map(mutationTextDigest),'wrong sidecar explanation');
      assert.deepEqual(c.expected,[expected[0],expected[1],'오탐: '+expected[2],'확인: '+expected[3]].map(mutationTextDigest),
        'wrong observation display basis');
      assert.deepEqual(c.displayed,c.expected,'wrong VLM evidence');
    }
  }
  if(id==='EVT-037'){
    assert(validReviewChain(id,m?.reviewChain) && m.reviewChain.eventId===key && v.extra.length===0,'missing incident action separation');
    assert.deepEqual(v.review,m.reviewChain.response,'wrong review after update');
  }
  if(id==='UI-054'||id==='SAFE-062'){
    assert.equal(v.history.length,3,'incomplete outcome series');
    const hints=['accepted outcome history exists; prioritize confirmed operator action pattern',
      'dismissed outcome history exists; inspect false-positive or tuning context before action',
      'review-needed outcome remains; keep incident in operator triage lane'];
    for(const [i,h] of v.history.entries()){
      assert(h.key===(i?key+'-related-'+i:key) && h.sourceId===source && h.review===['confirmed','dismissed','needs-follow-up'][i] &&
        h.state===['accept','dismiss','review-needed'][i] && h.hint===hints[i],'wrong review outcome');
      const b=h.basis,a=h.audit,c=h.counts;
      assert(b.reviewStatus===h.review && b.updatedAtMs>0 && b.operatorNoteIncluded===false &&
        a.area==='events' && a.rawAuditBodyIncluded===false && a.eventReviewUpdate==='event-review-update' &&
        a.incidentActionUpdate==='incident-action-update','wrong audit basis');
      assert([c.acceptedCount,c.dismissedCount,c.reviewNeededCount].every(n=>Number.isSafeInteger(n)&&n>0),'missing outcome history');
      assert.deepEqual(h.badges,[h.state,'accepted '+c.acceptedCount,'dismissed '+c.dismissedCount,'review-needed '+c.reviewNeededCount]);
      assert.deepEqual(h.hints,[h.hint,[h.review,'new','unclassified','not-reviewed'].join(' · '),a.eventReviewUpdate,a.incidentActionUpdate]);
    }
  }
  if(id==='UI-059'||id==='UI-060'){
    const p=v.panel,search=id==='UI-059';
    const [scenario,rule,end,pre,post,frame,manifest]=p.facts;
    const stamp=p.stored[5];
    assert(Number.isSafeInteger(stamp)&&stamp>0 && scenario===key && rule==='1' && end===time && updated===time &&
      pre===0 && post===0 && frame.endsWith('/'+key+'.ppm') && manifest==='clips/'+key+'.mp4' &&
      p.type===type && p.review==='reviewing','different incident basis');
    assert.deepEqual(p.stored,[key,'reviewing','incident:'+key,'new','unclassified',stamp],'wrong stored review');
    assert.deepEqual(p.confirmed,p.stored,'different review response');
    assert(p.id===key && p.source===source && p.timeline.length && p.review &&
      p.header===key+' · '+p.source+' · review '+p.review,'wrong evidence timeline owner');
    assert.deepEqual(p.points,p.timeline.map(o=>[o.phase.toUpperCase(),o.status,(search?o.reason:o.label)||o.ref||(search?'local evidence':'evidence ref')]));
    if(search){
      assert(p.indexed===true && p.reasons.length && p.retry.retryWritePerformed===false && p.pin.pinWritePerformed===false &&
        p.retention.retentionCleanupExecuted===false && p.retry.status && p.retention.status,'missing indexed evidence');
      const derived='ops-v300-ui-derived:'+key;
      assert.deepEqual(p.evidence,[scenario,1,[derived]],'wrong indexed references');
      const values=[['evidenceManifest',derived],['evidence.eventFrame','present'],['evidence.representativeImage','present'],
        ['featureSetId','ops-v300-ui-'+key],['featureRevision','1'],['event.eventType',type],['event.status','open'],
        ['scene.source',source],['scene.scenario',scenario],['action.rule',rule]];
      assert.deepEqual(p.reasons,values.map(([field,value])=>({field,value,basis:'local Feature/Search Index projection'})),
        'wrong indexed evidence');
      assert.deepEqual(p.timeline,[
        ['eventFrame','present',frame,'trigger-time evidence'],['representativeImage','selected',frame,'better VLM input only when available'],
        ['bboxCrop','missing','not-available','object-local review evidence'],['frameBundle','missing','not-available','pre/event/post FrameRef context']
      ].map(([phase,status,ref,reason])=>({phase,status,ref,reason})),'wrong indexed timeline');
      assert(p.retry.status==='retryable' && p.retry.manualOnly===true && p.retry.blockedReason==='' &&
        p.retry.providerCallPerformed===false && p.pin.pinned===false && p.pin.pinEligible===true && p.pin.pinActionAvailable===true &&
        p.pin.status==='eligible-not-pinned' && p.retention.status==='seven-day-window' && p.retention.defaultRetentionDays===7 &&
        p.retention.pinnedExcludesAutomaticCleanup===true && p.retention.cleanupExecutionRequired===false,'wrong evidence lifecycle');
      assert.deepEqual(p.shown,p.reasons.map(o=>[o.field.toUpperCase(),String(o.value||'-')]));
      assert.deepEqual(p.states,[p.retry.status+' · write not-run',(p.pin.pinned?'pinned':'eligible')+' · write not-run',
        p.retention.status+' · cleanup not-run']);
    }else{
      const clip=p.artifacts[3];
      assert.deepEqual(p.shown,['eventFrame','representativeImage','frameBundle','encodedClip'].map((k,i)=>{
        const a=p.artifacts[i];
        return [k.toUpperCase(),a.status||(a.available?'present':'missing'),a.storageKey||a.encodedClipManifestPath||a.encodedClipMediaPath||'not-available'];
      }));
      // 이 준비 행의 .mp4는 clip manifest가 아니다. 없는 시간축을 0이나 임의 PTS로 채우지 않는다.
      const none='not-available';
      assert.equal(p.evidence,none);
      const statuses=['present','selected','missing','missing'];
      const labels=['trigger-time event frame','representative image for evidence review','pre/event/post FrameRef bundle','bounded encoded clip timeline'];
      const basis=['EventRecord snapshotPath','EvidenceManifest representativeImage','vlmEvidenceRefs.temporalContext.frameBundleManifest'];
      assert.deepEqual(p.timeline,['eventFrame','representativeImage','frameBundle','encodedClip'].map((phase,i)=>
        ({phase,status:statuses[i],ref:i<2?frame:none,label:labels[i]})),'wrong replay timeline');
      assert.deepEqual(p.artifacts.slice(0,3),['eventFrame','representativeImage','frameBundle'].map((role,i)=>
        ({role,status:statuses[i],storageKey:i<2?frame:none,basis:basis[i],available:i<2,selected:i<2})),'different event artifact');
      assert.deepEqual(clip,{schema:'media-server.encoded-event-clip-contract.v1',status:'missing',available:false,
        encodedClipManifestPath:none,encodedClipMediaPath:none,clipManifestPath:manifest,format:'webm',codec:'vp8',
        boundedShortSegment:true,continuousRecording:false,archiveApi:false},'different clip storage');
      assert.deepEqual(p.mapping,{timescale:1000,startMs:time,eventMs:updated,endMs:end,eventClipPtsMs:null,
        sourceFrameRefBasis:'unavailable'},'wrong replay time basis');
      assert.equal(p.note,'FrameRef/PTS eventClipPtsMs '+(p.mapping.eventClipPtsMs??'-')+' · encodedClipMediaPath '+
        (clip.encodedClipMediaPath||'not-available')+' · sourceUrlExposed false · rawJsonExposed false · debugMaterialExposed false');
    }
  }
  if(['UI-039','SAFE-045','UI-044'].includes(id)){
    const s=v.search,h=s.hit;
    assert.deepEqual(s.params,['1',stream,'new',String(time-1),String(time+1),key],'wrong incident filters');
    assert(s.provider===false && s.viewer===false && s.query===key && h.documentId==='event-record:'+key && h.sourceId===stream &&
      h.sourceKind==='event-record' && h.score>0 && s.terms.length && s.fragments.length,'wrong incident search');
    assert.deepEqual(s.terms,h.matchedTerms);
    // HTML p 안의 공백은 innerText에서 접힌다. 검색어·행·순서와 나머지 문자는 보존한다.
    assert.deepEqual(s.fragments,h.highlightFragments.map(text=>text.replace(/[ \t\r\n\f]+/g,' ').trim()));
    const tokens=key.split('-');
    assert(s.terms.every(t=>tokens.includes(t)) && s.marks.length && s.marks.every(mark=>s.terms.includes(mark.toLowerCase())) &&
      s.fragments.some(f=>f.toLowerCase().includes(key)),'unrelated search highlight');
  }
  if(['UI-042','SAFE-048','UI-044'].includes(id)){
    const s=v.similar;
    assert(s.id===key && s.source===source && s.related.length>=2,'wrong similarity group');
    const peers=s.related.filter(([k])=>[key+'-related-1',key+'-related-2'].includes(k));
    assert.deepEqual(peers.map(([k])=>k),[key+'-related-1',key+'-related-2']);
    for(const [i,[k,score,explanationTerms]] of s.related.entries()){
      checkSimilarity({score,explanationTerms});
      if(i)assert(s.related[i-1][1]>score || (s.related[i-1][1]===score && s.related[i-1][0]<k),'wrong similarity order');
      if(peers.some(([v])=>v===k))assert.deepEqual(explanationTerms,['rule',...(k.endsWith('-1')?['scenario']:[]),'source','event-status','incident-status']);
    }
    assert.deepEqual(s.shown,s.related.map(([k,n,t])=>[k,String(n),t]),'wrong similarity panel');
  }
  if(id==='UI-044'){
    const d=v.details;
    assert(d.title && d.shown===d.title && d.span.some(([k,stage,title])=>k==='incident-timeline:'+key+':event-record' && stage==='event-record' && title==='event presence'),'missing selected timeline or brief');
    assert.deepEqual(d.timeline,d.span);
  }
  if(['UI-043','SAFE-050','UI-044'].includes(id)){
    const b=v.release;
    assert.deepEqual(b.labels,['signed bundle zip','release-safe bundle']);
    assert.deepEqual(b.clicked,[key,'release-safe','GET',200,b.expiresAtMs,b.digest],'wrong public download');
    createRequire(import.meta.url)('./managed_api_observations.mjs').verifyReleaseBytes(b,key,b.expiresAtMs,stream,channel,b.restricted);
  }
  assert(!/https?:\/\/|rtsp:\/\/|Bearer\s|"(?:password|token|sourceUrl|developerUrl|credential|debugCounters|rawJson|rawProviderResponse|snapshotPath|clipPath|rawLocator|operatorNote|frameBytes)"\s*:/i.test(JSON.stringify(v)),
    'private incident material');
}

export function verifyScopeReadback(item,observed){
  const id=item.caseId,group=scopeScreens.get(id);
  if(!group)return;
  const r=observed.scopeReadback,primary=item.workflow.primaryControl;
  assert(r?.id===id && r.route===(id==='UI-046'?'/ops/rules':primary.route) && r.role===primary.accountRole && r.action===observed.action.correlationId &&
    r.forbidden===0 && r.closed===true,'missing scoped primary observation: '+id);
  const m=observed.semanticReadback.observation.runtimeMutationReadback;
  if(group==='incidents')verifyIncident(item,r,m);
  if(group==='home')assert.deepEqual(r.home,[1,true,0],'wrong ops home boundary');
  if(group==='decisions')verifyDecision(item,r.decision);
  if(group==='operations')verifyOperations(id,r.operation);
  if(group==='trend')verifyPageTrend(r.trend);
  if(group==='delivery')verifyDelivery(id,r.preview);
  if(group==='rules')verifyRulePanel(id,r,m);
  if(group==='vlm')verifyVlmPanel(id,r,m);
  if(group==='account')verifyAccountScreen(id,m,r);
  if(group==='channel')verifyChannelScreen(id,item.workflow.inputs.find(v=>v.actualValue?.operation)?.actualValue,m,r);
  if(group==='health')verifySourceDisplay(id,r);
  if(group==='event')verifyScopeEvent(id,r);
  if(group==='resolution-digest'){
    const p=r.resolution;
    assert(p?.target && p.target===p.assigned && p.path==='/client/api/views/'+p.target+'/events' &&
      p.closed && p.count>=1 && ['ko','en'].includes(p.language) && p.scopes.includes(p.target) &&
      p.items.length===p.count && p.items.every(x=>/^[a-f0-9]{64}$/.test(x)),'wrong live resolution scope');
    assert.deepEqual(p.allowed,p.scopes,'wrong resolution channel list');
    assert.deepEqual(p.displayed,p.items,'wrong resolution state or translation');
  }
  if(group==='client'){
    const pages=id==='UI-072'?['live','dashboard','events']:['events','dashboard'];
    assert.deepEqual(r.pages.map(p=>p.page),pages,'missing client scope');
    for(const p of r.pages){
      assert(p.target===r.target && p.target && p.path==='/client/api/views/'+p.target+'/'+(p.page==='dashboard'?'dashboard':'events') &&
        p.status===200 && p.safe && p.controls===0 && p.forbidden===0 && p.items.length && p.items.every(x=>x.length===7 && x.every(Boolean)),
      'wrong client digest');
      if(p.page==='live')assert.deepEqual(p.displayed,p.items,'wrong client status fields');
      else {
        const state=p.presentation;
        assert(state && ['ko','en'].includes(state.language) && typeof state.status==='string' && state.internal===false,
          'wrong client presentation or internal wording exposed');
        assert.equal(state.label,viewerConditionLabel(state.status,state.reason,state.language),'wrong client camera condition');
      }
    }
  }
  if(group==='provider'){
    verifyProviderStatus(r.provider);
    assert(r.path===providerRoute && r.status===200 && r.writes===0 && r.viewer===403 &&
      r.selection==='onvif' && r.secretInputs===0 && r.gate==='providerReadiness: sanitizedCredentialProviderStatusSummary / primarySelection=none / fallback=in-memory-fixture / persistent store deferred / referenceValueExposed=false / credentialMaterialExposed=false',
    'wrong provider gate display');
    assert.deepEqual(r.badges,['source:write','reference-only','secret store off']);
  }
  if(['diagnostics','vlm','incidents','delivery','trend'].includes(group) || id==='UI-032'){
    assert(r.viewer?.role==='viewer' && r.viewer.target && r.viewer.path==='/client/dashboard' &&
      r.viewer.exposed===0 && r.viewer.denied===403 && r.viewer.writes===0 && r.exposed===0,'diagnostic leak');
    if(id==='SAFE-028')assert(['credentialMaterialStored','promptStored','rawProviderResponseStored','sourceUrlStored','rawFrameBytesStored']
      .every(key=>r.privacy?.[key]===false),'wrong dry-run redaction');
    if(id==='UI-031')assert(r.raw?.owner==='opsVlmRawDetails' && r.raw.open===false && r.raw.visible===false &&
      r.raw.digest && r.raw.digest===r.raw.response,'wrong debug disclosure');
  }
}

export const uiWindows=index({
  supplement:`UI-001 SRC-008 SRC-010 SRC-019 SRC-031 RULE-111`,
  display:`UI-019 UI-020 UI-047 UI-049 UI-052 UI-053 UI-073 UI-074 UI-075 SRC-006
    SRC-011 SRC-012 SRC-014 SRC-016 SRC-020 SRC-035 SRC-038 SRC-039 SRC-040 SRC-067
    SRC-068 RULE-007 RULE-014 RULE-015 RULE-025 RULE-040 EVT-004 EVT-007 CLIENT-029 CLIENT-031
    CLIENT-032 CLIENT-040 CLIENT-041 CLIENT-042 SAFE-015 SAFE-019 SAFE-020 SAFE-140 UI-016 UI-017
    UI-025 UI-026 UI-028 UI-030 UI-032 UI-034 UI-039 UI-043 UI-044 UI-045
    UI-046 UI-048 UI-050 UI-054 UI-056 UI-057 UI-058 UI-060 UI-062 UI-063 UI-064
    UI-066 UI-067 UI-069 UI-080 UI-081 UI-082 UI-085 UI-088 UI-089 UI-090
    UI-091 UI-092 UI-095 UI-096 UI-097 UI-099 UI-100 UI-101 UI-102 UI-104
    UI-105 UI-110 UI-111 UI-114 UI-115 EVT-030 SAFE-104 SAFE-138 UI-021 UI-072
    UI-077 UI-083 UI-084 UI-103 SAFE-021 SAFE-033 SAFE-131 AUTH-012 AUTH-013 EVT-075`,
  mutation:`AUTH-018 AUTH-019 SRC-009 SRC-017 SRC-066 RULE-004 RULE-005 RULE-006 RULE-008 RULE-011 RULE-012 RULE-016
    RULE-018 RULE-019 RULE-020 RULE-022 RULE-023 RULE-024 RULE-026 RULE-027 RULE-028 RULE-029
    RULE-030 RULE-031 RULE-032 RULE-033 RULE-034 RULE-054 RULE-055 RULE-056 RULE-057 RULE-058
    RULE-059 RULE-060 RULE-061 RULE-062 RULE-063 RULE-064 RULE-065 RULE-066 RULE-067 RULE-068
    RULE-069 RULE-070 RULE-071 RULE-072 RULE-073 RULE-074 RULE-075 RULE-076 RULE-078 RULE-079
    RULE-080 RULE-081 RULE-082 RULE-083 RULE-084 RULE-085 RULE-086 RULE-087 RULE-088 RULE-089
    RULE-090 RULE-091 EVT-018 EVT-021 EVT-038 UI-023 UI-029 EVT-037 EVT-068`,
  protected:`SRC-034 EVT-036 CLIENT-023 SAFE-028 SAFE-069 SAFE-110 SAFE-119 UI-022 UI-024 UI-027
    UI-031 UI-033 UI-036 UI-038 UI-040 UI-041 UI-042 UI-051 UI-055 UI-059
    UI-065 UI-086 UI-087 UI-093 UI-094 UI-098 UI-106 UI-107 EVT-028 EVT-048
    EVT-049 EVT-056 EVT-057 EVT-058 SAFE-038 SAFE-045 SAFE-052 SAFE-053 SAFE-055 SAFE-058
    SAFE-059 SAFE-060 SAFE-061 UI-068 SAFE-024 SAFE-031 SAFE-042 SAFE-046 SAFE-047 SAFE-048
    SAFE-049 SAFE-050 SAFE-054 SAFE-056 SAFE-062 SAFE-065 SAFE-066 SAFE-068 SAFE-098 SAFE-105
    SAFE-107 SAFE-108 SAFE-109 SAFE-111 SAFE-117 SAFE-118 SAFE-121 SAFE-122 SAFE-130 SAFE-132
    EVT-041 EVT-042 EVT-043 EVT-044 EVT-046 EVT-047 EVT-050 EVT-051 EVT-052 EVT-053
    EVT-054 EVT-055 EVT-064 EVT-065 EVT-067 EVT-069 EVT-070 EVT-071 EVT-072 SAFE-067`,
  draft:`RULE-104`,
  intake:`SRC-032`,
});

// #54의 최초 상태는 세 사건 모두 미검토다. 화면마다 별도로 만든 9001 seed와
// 혼용하지 않고, 응답의 EventRecord부터 해당 기능의 파생 행까지 같은 사건을 따라간다.
export const incidentViews=index({
  memorySearch:'EVT-046',
  timelineGraph:'EVT-042 LAB-065 SAFE-046 UI-040',
  incidentBrief:'LAB-066 SAFE-047 UI-041',
  similarIncidents:'LAB-067 SAFE-048',
  incidentTriageBoard:'LAB-074 SAFE-058',
  incidentDecisionScorecard:'LAB-075 SAFE-059',
  operationalActionPack:'LAB-076 SAFE-060',
  ruleWhatIfPreview:'LAB-077 SAFE-061',
  operatorOutcomeMemory:'LAB-078 SAFE-062 UI-054',
  incidentActionReadinessQueue:'EVT-055 LAB-079 SAFE-065 UI-055',
  approvalGatedRuleDraftReadiness:'EVT-056 LAB-080 SAFE-066 UI-056',
  evidenceIntakeFieldReadiness:'EVT-057 LAB-081 SAFE-067 UI-057',
  runtimeEvidenceWindow:'EVT-058 LAB-082 SAFE-068 UI-058',
  unifiedResolutionWorkspace:'EVT-064 EVT-065 EVT-066 EVT-067 EVT-068 EVT-069 EVT-070 EVT-071 EVT-072 EVT-075 SAFE-103 OPS-075 UI-062 UI-063 UI-064 UI-065 UI-066 UI-069',
});

// 같은 사건의 저장 전과 게시 중단을 만든다. 최종 원장과 무관한 hook을 제품이
// 이미 저장된 증거로 사용하면 조회 결과와 원장으로 계산한 매체 점수가 달라진다.
export const pendingEventCases=new Set(('EVT-041 EVT-042 EVT-043 EVT-044 EVT-046 EVT-047 EVT-050 EVT-051 EVT-052 '+
  'EVT-053 EVT-054 EVT-055 EVT-064 EVT-065 EVT-067 EVT-068 EVT-069 EVT-070 EVT-071 EVT-072 EVT-075').split(' '));
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABv/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AICAIx9//9k=','base64');
const hashMedia=data=>createHash('sha256').update(data).digest('hex');
const mediaEndpoint='/ops/api/events/reviews';
function eventOwner(id){
  if(id==='source-proof-1')return {eventId:id,sourceId:'1',snapshot:false,clip:false};
  assert(pendingEventCases.has(id),'wrong publication owner');
  const seed=exactRuntimeOracleFor(id)?.seed?.kind;
  return {eventId:registeredExactCase(id).workflow.setup.find(step=>step.kind==='seed-reviewed-state').fixtureId,
    sourceId:'9001',snapshot:['complete-and-incomplete-evidence','four-readiness-states'].includes(seed),
    clip:seed==='complete-and-incomplete-evidence'};
}
function mediaRefs(snapshot,clip){
  const completenessScore=(Number(snapshot)+Number(clip))*20;
  return {eventFramePresent:snapshot,encodedClipPresent:clip,frameBundlePresent:false,
    evidenceManifestPresent:false,bboxCropPresent:false,completenessScore};
}
function mediaQuality({eventId,sourceId,snapshot,clip}){
  return {eventId,sourceId,snapshotPathPresent:snapshot,...mediaRefs(snapshot,clip),evidenceCompleteness:snapshot?'partial':'missing',
    replayCoverage:clip?'encoded-clip':snapshot?'event-frame-only':'missing'};
}
export function verifyUnpublishedMedia(id,row,ledger){
  const owner=eventOwner(id),expected=mediaQuality(owner);
  assert(row && row.ledger===ledger && /^[a-f0-9]{64}$/.test(ledger) && row.time>0 && Number.isSafeInteger(row.time),
    'missing publication ledger');
  assert.deepEqual(row.owner,owner,'foreign media owner or stored refs');
  assert.deepEqual(row.response,expected,'uncommitted media counted as evidence');
  assert.deepEqual(row.request,['operator','GET',mediaEndpoint,200],'wrong publication request');
  assert(/^\.event-pending-[A-Za-z0-9]{6}$/.test(row.pending),'wrong publication staging path');
  const name=owner.eventId+'.snapshot.jpg';
  assert.deepEqual(row.routes,[row.pending+'/'+name,name].map(file=>[file,owner.eventId,owner.sourceId,row.time,hashMedia(jpeg)]),
    'missing or foreign pending snapshot');
  assert(row.matches===1 && Array.isArray(row.uncommitted) && !row.uncommitted.length &&
    /^[a-f0-9]{64}$/.test(row.bodySha256),'unexpected media record');
  assert.deepEqual(row.selected,[owner.eventId,owner.sourceId,row.time],'wrong publication response identity');
  assert(Number.isSafeInteger(row.original.entries) && row.original.entries>=0 &&
    row.staged.entries===row.original.entries+3 && row.original.namesSha256!==row.staged.namesSha256 &&
    [row.original,row.staged].every(f=>/^[a-f0-9]{64}$/.test(f.namesSha256)),'missing staged publication files');
  if(row.returned)assert.deepEqual(row.returned,row.original,'publication cleanup mismatch');
}

export function stageUnpublishedMedia(id,eventFile){
  const parent=path.dirname(eventFile),root=path.join(parent,'snapshots');
  const bytes=fs.readFileSync(eventFile),ledger=hashMedia(bytes);
  const records=bytes.toString().trim().split('\n').map(line=>JSON.parse(line));
  const expected=eventOwner(id),{eventId,sourceId}=expected;
  const selected=records.filter(r=>r.eventId===eventId);
  assert.equal(selected.length,1,'missing original incident');
  const [entry]=selected,time=entry.updateTime;
  const owner={eventId,sourceId:entry.sourceId??entry.channelId,snapshot:!!entry.snapshotPath,clip:!!entry.clipPath};
  assert.deepEqual(owner,expected,'foreign event seed or refs');
  assert(Number.isSafeInteger(time) && time>0 && entry.channelId===sourceId && /^[a-z0-9-]+$/.test(eventId));
  for(const [key,ref] of [['snapshotPath','snapshots/'+eventId+'.jpg'],['clipPath','clips/'+eventId+'.mp4']])
    assert(!entry[key] || entry[key]===ref,'media belongs to a different event');
  const listing=()=>fs.readdirSync(root).sort();
  const folder=names=>({entries:names.length,namesSha256:hashMedia(JSON.stringify(names))});
  const created=!fs.existsSync(root);
  if(created)fs.mkdirSync(root,{mode:0o700});
  const stat=fs.lstatSync(root);
  assert(stat.isDirectory() && stat.uid===process.getuid() && fs.realpathSync(root)===path.join(fs.realpathSync(parent),'snapshots'));
  const original=listing(),pending=fs.mkdtempSync(path.join(root,'.event-pending-'));
  const directory=fs.lstatSync(pending),files=new Map(),items=[];
  const same=(a,b)=>a?.ino===b.ino && a.dev===b.dev && a.uid===b.uid && a.birthtimeMs===b.birthtimeMs;
  const owned=(name,identity)=>same(fs.lstatSync(name,{throwIfNoEntry:false}),identity);
  let returned;
  function write(name,data){
    const fd=fs.openSync(name,'wx',0o600);
    try{files.set(name,fs.fstatSync(fd));fs.writeFileSync(fd,data);}finally{fs.closeSync(fd);}
  }
  function verify(){
    assert(owned(root,stat) && owned(pending,directory),'publication directory changed');
    for(const [name,identity] of files)assert(owned(name,identity),'publication ownership changed');
  }
  function close(){
    if(returned)return returned;
    assert(owned(root,stat),'publication root changed');
    const local=owned(pending,directory),errors=[];
    for(const [name,identity] of files){
      try{
        assert((local || path.dirname(name)===root) && owned(name,identity),'publication ownership changed');
        fs.unlinkSync(name);
      }catch(error){errors.push(error);}
    }
    if(local)try{fs.rmdirSync(pending);}catch(error){errors.push(error);}
    if(errors.length)throw new AggregateError(errors,'publication cleanup failed');
    const remaining=listing();
    assert.deepEqual(remaining,original,'unreturned publication files');
    if(created)fs.rmdirSync(root);
    return returned=folder(remaining);
  }
  try{
    // 첫 게시가 원장 반영 전에 끊긴 상태에서 같은 사건의 다음 저장은 staging에만 있다.
    for(const folder of [pending,root]){
      const name=eventId+'.snapshot',file=path.join(folder,name+'.jpg'),manifest=path.join(folder,name+'.json');
      const final=path.join(root,name+'.jpg');
      assert(!fs.existsSync(final) && !records.some(r=>r.snapshotPath && path.basename(r.snapshotPath)===path.basename(final)),
        'pending target already published');
      write(file,jpeg);
      const hook={schema:'media-server.va.event-snapshot-hook.v1',eventId,channelId:sourceId,streamId:entry.streamId,
        eventType:entry.eventType,trackId:entry.trackId,eventStatus:entry.status,timestampMs:time,framePtsMs:time,
        recorded:true,captureStatus:'recorded',mediaPath:final,contentType:'image/jpeg',byteSize:jpeg.length,
        originalFrameProof:null,fallbackEncoder:false,fallbackReason:'',captureWindow:{startMs:time,eventMs:time,endMs:time},
        zoneId:entry.zoneId,lineId:entry.lineId,scenarioName:entry.scenarioName,scenarioPhase:entry.scenarioPhase};
      write(manifest,JSON.stringify(hook));
      items.push({file,manifest,hook});
    }
    const staged=folder(listing());
    function observe(request,text){
      verify();
      const body=JSON.parse(text);
      assert.deepEqual(folder(listing()),staged,'publication files changed');
      assert.equal(hashMedia(fs.readFileSync(eventFile)),ledger,'event ledger changed during publication');
      const routes=items.map(({file,manifest,hook})=>{
        const actual=JSON.parse(fs.readFileSync(manifest));
        assert.deepEqual(actual,hook,'different publication hook');
        return [path.relative(root,file),actual.eventId,actual.channelId,actual.timestampMs,hashMedia(fs.readFileSync(file))];
      });
      const matches=body.records.filter(r=>r.event.eventId===eventId);
      assert.equal(matches.length,1,'wrong publication event');
      const actual=matches[0].event;
      for(const key of ['updateTime','channelId','streamId','snapshotPath','clipPath'])
        assert.equal(actual[key],entry[key],'wrong publication response '+key);
      const rows=body.unifiedResolutionWorkspace.resolutionQueue.filter(row=>row.eventId===eventId);
      assert.equal(rows.length,1,'wrong publication workspace');
      const item=rows[0],quality=item.evidenceQuality;
      const response=Object.fromEntries(Object.keys(mediaQuality(owner)).map(k=>[k,
        ['eventId','sourceId'].includes(k)?item[k]:quality[k]]));
      const uncommitted=body.records.filter(r=>!records.some(input=>input.eventId===r.event.eventId)).map(r=>r.event.eventId);
      const row={request,ledger,owner,time,routes,response,pending:path.basename(pending),original:folder(original),staged,
        selected:[actual.eventId,actual.channelId,actual.updateTime],
        matches:matches.length,uncommitted,bodySha256:hashMedia(text)};
      verifyUnpublishedMedia(id,row,ledger);
      return row;
    }
    return {observe,close};
  }catch(error){
    try{close();}catch(cleanup){throw new AggregateError([error,cleanup],'publication setup and cleanup failed');}
    throw error;
  }
}

export function verifyPublicationWindow(id,window){
  assert(pendingEventCases.has(id) && window?.caseId===id && window.role==='operator','wrong publication window');
  const {before,after}=window,item=registeredExactCase(id);
  assert(window.origin===item.workflow.primaryControl.route && window.actionId===item.oracle.primaryActionId &&
    BigInt(before.ended)<BigInt(after.started),'wrong publication action or order');
  for(const sample of [before,after]){
    verifyUnpublishedMedia(id,sample.publication,sample.files.events?.sha256);
    assert.deepEqual(sample.media.snapshots,sample.publication.staged,'wrong publication directory');
  }
  assert(!before.publication.returned && after.publication.returned,'missing publication return');
  assert.deepEqual(after.publication.original,before.publication.original,'different publication baseline');
  assert.deepEqual(after.publication.routes,before.publication.routes,'different publication generation');
  assert.equal(after.publication.ledger,before.publication.ledger,'published ledger changed');
  assert.deepEqual(after.media,before.media,'publication directory changed');
}

function verifyIncidentView(id,review){
  const name=incidentViews.get(id);
  const model=review.models[name]?.selected??review.data.selected[name];
  const workspace=name==='unifiedResolutionWorkspace';
  const type=({memorySearch:'incident-memory-search-view',timelineGraph:'incident-timeline-graph',similarIncidents:'similar-incident-lookup',
    incidentBrief:'explainable-incident-brief',unifiedResolutionWorkspace:'v320-unified-events-workspace'})[name]
    ?? name.replace(/[A-Z]/g,letter=>'-'+letter.toLowerCase());
  seededFacts(model,{schema:'media-server.ops.'+type+'.v1',status:name==='memorySearch'?'ops-incident-memory-search':'ops-'+type});
  const expected=['1','900000','999999'];
  const records=review.models.records.selected;
  const ids=expected.map(n=>'source-proof-'+n);
  assert.deepEqual(records.map(r=>r.event.eventId).sort(),ids,'wrong incident fixtures');
  for(const {event,review:original} of records){
    seededFacts(event,{eventType:'intrusion-dwell',trackId:ids.indexOf(event.eventId)+1,status:'active',endTime:0});
    assert(event.startTime>0 && event.startTime+1000===event.updateTime && original.present===false,
      'wrong original incident state');
  }
  // #54에는 검색어가 없다. 검색어를 넣은 후보 보고서와 대상은 동일 기능의 주 조작에서 대조한다.
  if(name==='memorySearch'){
    seededFacts(model,{documentCount:records.length,hitCount:0,modelProviderDependency:false,viewerClientExposureAdded:false});
    const wrapper=model.vlmSummaryCandidateReview;
    seededFacts(wrapper,{schema:'media-server.ops.vlm-summary-candidate-review.v1',status:'ops-vlm-summary-candidate-review',
      opsOnly:true,sourceCandidateReport:null});
    seededFacts(wrapper.contract,{eventRecordSchemaChanged:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,
      sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,viewerClientExposureAdded:false,
      runtimeVlmCallPerformed:false,cloudProviderApiCalled:false,autoRuleApplied:false});
    assert.deepEqual(model.hits,[],'unexpected unqueried incident matches');
    return;
  }
  const byId=new Map(records.map(r=>[r.event.eventId,r]));
  const list=model.resolutionQueue??model.cards??model.scorecards??model.items??model.briefs;
  const contract=model.contract??model;
  seededFacts(contract,{viewerClientExposureAdded:false,eventPostPayloadChanged:false});
  if(name==='timelineGraph'){
    seededFacts(model,{graphCount:3,nodeCount:15,edgeCount:12});
    assert.equal(model.edges.length,12,'incomplete timeline');
    assert.equal(model.auditLinkage.separateFromEventPostPayload,true,'timeline audit mixed with Event POST');
    // 세 사건에 timestampMs, createdAtMs, receivedAtMs가 없고 작업 이력도 비어 있다.
    assert.deepEqual(model.nodes.map(n=>n.timeMs),Array(15).fill(0),'wrong timeline clock');
    const stages=['source-state','event-record','operator-action','alert-dry-run','close-state'];
    const nodes=[],edges=[];
    for(const {event} of records){
      const owner='incident-timeline:'+event.eventId+':';
      for(const [i,stage] of stages.entries()){
        nodes.push([owner+stage,stage].map(mutationTextDigest));
        if(i)edges.push([owner+stages[i-1],owner+stage,stages[i-1]+'->'+stage].map(mutationTextDigest));
      }
    }
    assert.deepEqual(review.models[name].links,{nodes,edges},'wrong timeline endpoints or stage');
    assert.deepEqual(model.nodes.map(r=>r.status),ids.flatMap(()=>['scoped','active','new','pending','new']));
    return;
  }
  if(name==='similarIncidents'){
    seededFacts(model,{groupCount:3,candidateCount:3,modelProviderDependency:false,deterministicScoring:true});
    seededFacts(model.scoreWeights,{rule:35,scenario:25,source:20});
    assert.deepEqual(model.groups.map(r=>r.baseEventId).sort(),ids);
    for(const group of model.groups){
      assert.deepEqual(group.related.map(r=>r.eventId),ids.filter(i=>i!==group.baseEventId));
      for(const row of group.related){
        assert.equal(row.sourceId,expected[ids.indexOf(row.eventId)],'wrong related channel');
        assert.deepEqual(row.explanationTerms,['scenario','event-status','incident-status'],'wrong similarity basis');
        checkSimilarity(row);
      }
    }
    return;
  }
  if(name!=='incidentBrief')assert.equal(contract.opsOnly,true,'operator contract missing');
  if(!workspace){
    if(name!=='incidentBrief'){
      seededFacts(contract,{eventRecordSchemaChanged:false,webrtcDataChannelSchemaChanged:false,
        sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,runtimeVlmCallPerformed:false,
        cloudProviderApiCalled:false});
      const sideEffects={
        incidentTriageBoard:{autoActionApplied:false},
        incidentDecisionScorecard:{rawJsonExposed:false,sourceUrlExposed:false},
        operationalActionPack:{externalDeliveryPerformed:false,ruleRegistryWritePerformed:false,sourceHealthWritePerformed:false},
        ruleWhatIfPreview:{draftOnly:true,manualSaveRequired:true,fullReplayEngineExecuted:false,
          ruleRegistryWritePerformed:false,autoRuleApplied:false,autoProfileApplied:false},
        operatorOutcomeMemory:{operatorOutcomeMemoryPersistentWrite:false,autoLearningApplied:false,autoActionApplied:false},
        incidentActionReadinessQueue:{manualApprovalRequired:true,externalDeliveryPerformed:false,
          autoActionWritePerformed:false,ruleRegistryWritePerformed:false,sourceHealthWritePerformed:false},
        approvalGatedRuleDraftReadiness:{manualApprovalRequired:true,manualSaveRequired:true,draftOnly:true,
          stagedOnly:true,noAutoSave:true,noAutoApply:true,fullReplayEngineExecuted:false,ruleRegistryWritePerformed:false,
          profileRegistryWritePerformed:false,autoRuleApplied:false,autoProfileApplied:false},
        evidenceIntakeFieldReadiness:{releaseSafeEvidenceIntake:true,credentialMaterialExposed:false,
          sourceUrlMaterialExposed:false,rawEvidenceMaterialExposed:false,debugMaterialExposed:false,providerMaterialExposed:false},
        runtimeEvidenceWindow:{boundedLocalBuffer:true,pageSessionOnly:true,persistentArchiveCreated:false,
          longrunSubstitute:false,thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false},
      };
      seededFacts(contract,sideEffects[name]);
    }
    const count=({incidentBrief:'briefCount',incidentTriageBoard:'cardCount',
      incidentDecisionScorecard:'scorecardCount'})[name]??'itemCount';
    assert.equal(model[count],ids.length,'wrong projected count');
  }
  assert.deepEqual(list.map(r=>r.eventId).sort(),ids,'wrong projected events');
  for(const [index,row] of list.entries()){
    const {eventId}=row,{event}=byId.get(eventId);
    const sourceId=expected[ids.indexOf(eventId)],status=sourceId==='999999'?'not-registered':'offline';
    if(!['incidentBrief','incidentDecisionScorecard','ruleWhatIfPreview'].includes(name))seededFacts(row,{sourceId});
    if(workspace){
      seededFacts(row,{eventType:event.eventType});
      const lifecycle=row.resolutionState;
      seededFacts(lifecycle,{status:'open',reason:'unreviewed',closedAtMs:0,reopenedAtMs:0});
      seededFacts(lifecycle.closeReopenLifecycle,{canClose:true,canReopen:false,reasonRequired:true});
      assert.deepEqual(row.closeReopenLifecycle,lifecycle);
      evidenceQuality(row.evidenceQuality,false);
      seededFacts(row.sourceReliability,{sourceId,sourceHealthPresent:sourceId!=='999999',sourceHealthStatus:status,
        sourceRegistryWritePerformed:false});
      seededFacts(row.incidentSourceCorrelation,{eventId,sourceId,sourceHealthStatus:status,sourceRecheckRequired:true,
        resolutionDetailAttached:true,sourceHealthAuditLinked:true,sourceReliabilityContextReused:true});
      seededFacts(row.operatorRecheckRecoveryQueue,{eventId,sourceId,failedOnlyRecheck:true,retryCandidateAvailable:true,
        operatorNotePresent:false,persistentRecoveryQueueCreated:false,autoRecoveryApplied:false});
      seededFacts(row.aiReviewQuality,{qualityScore:35,reviewStatus:'new',correctedFeatureLabelPresent:false,
        reanalysisRequested:false,runtimeProviderCallPerformed:false});
      seededFacts(row.operatorResolutionFlow,{closeActionAvailable:true,reopenActionAvailable:false,
        operatorNotePresent:false,resolutionNotePresent:false,auditTrailRequired:true});
      seededFacts(row.actionReadinessChecklist,{evidenceBundleReady:false,notificationReady:false,ruleDraftReady:false,
        autoActionApplied:false,notificationSent:false});
      seededFacts(row.resolutionSearchMetrics,{eventId,sourceId,eventTimeMs:event.updateTime,eventType:event.eventType,
        sourceHealthStatus:status,reviewStatus:'new',sourceRecheckRequired:true,readyForApproval:false,reviewRequired:true});
      seededFacts(row.incidentCommandHandoff,{eventId,sourceId});
      seededFacts(row.incidentCommandHandoff.boundaries,{commandPlanExecuted:false,sourceRecheckExecuted:false,
        recoveryExecuted:false,clientNoticeSent:false,readOnly:true,draftOnly:true});
    }else if(name==='incidentTriageBoard'){
      seededFacts(row,{priorityRank:20+35,eventTimeMs:event.updateTime,reviewUpdatedAtMs:0});
      assert.deepEqual(row.priorityReasons,['lane:needs-triage'],'wrong triage basis');
    }else if(name==='incidentDecisionScorecard'){
      seededFacts(row.eventRecordBasis,{eventType:event.eventType,eventTimeMs:event.updateTime,status:event.status});
      seededFacts(row.sourceHealthBasis,{sourceId,status});
      // 같은 시나리오, 사건 및 검토 상태. 다른 채널이고 규칙은 없다.
      const common=scoreTerms.get('scenario')+scoreTerms.get('event-status')+scoreTerms.get('incident-status');
      seededFacts(row.similarIncidentBasis,{score:common});
      seededFacts(row,{scoreRank:index+1,score:20+15+Math.floor(common*15/100)+15+20,
        operatorReviewAgeMs:-1,vlmSummaryCandidateCount:0});
    }else if(name==='operationalActionPack'){
      const a=row.actions;
      seededFacts(a.releaseSafeEvidenceBundle,{available:false,rawEvidenceIncluded:false,releaseSafe:true});
      seededFacts(a.releaseSafeEvidenceBundle.bundlePayload,{eventId});
      seededFacts(a.ruleDraftRoute,{available:true,mode:'manual-draft-only',ruleRegistryWritePerformed:false});
      seededFacts(a.alertDryRunRoute,{available:true,externalDeliveryPerformed:false});
      seededFacts(a.sourceHealthRecheck,{available:true,sourceId,dryRunOnly:true,sourceHealthWritePerformed:false});
    }else if(name==='ruleWhatIfPreview'){
      seededFacts(row.preview,{eventId,sourceId,matchingRuleSuggestionPresent:false,draftOnly:true,
        manualSaveRequired:true,ruleRegistryWritePerformed:false,autoRuleApplied:false});
      seededFacts(row.preview.conditionPreview,{eventType:event.eventType,classes:['person'],minConfidence:null,minDurationMs:null});
    }else if(name==='operatorOutcomeMemory'){
      seededFacts(row.reviewStateBasis,{reviewStatus:'new',updatedAtMs:0,operatorNoteIncluded:false});
      seededFacts(row.outcomeCounts,{acceptedCount:0,dismissedCount:0,reviewNeededCount:0,notReviewedCount:1});
      assert.equal(row.auditActionRefs.rawAuditBodyIncluded,false);
    }else if(name==='incidentActionReadinessQueue'){
      seededFacts(row,{reviewStatus:'new',manualApprovalRequired:true,autoActionWritePerformed:false,externalDeliveryPerformed:false});
      assert.deepEqual(row.followUps.map(r=>[r.type,r.status]),[['release-safe-evidence-bundle','blocked'],
        ['manual-rule-draft','ready'],['alert-dry-run','ready'],['source-health-recheck','ready']]);
      for(const item of row.followUps)seededFacts(item,{operatorApprovalRequired:true,externalDeliveryPerformed:false,autoActionWritePerformed:false});
    }else if(name==='approvalGatedRuleDraftReadiness'){
      seededFacts(row,{approvalState:'blocked',validationState:'blocked',noAutoSave:true,noAutoApply:true,
        ruleRegistryWritePerformed:false,profileRegistryWritePerformed:false});
      seededFacts(row.validationSummary,{status:'blocked',matchingRuleSuggestionPresent:false});
      assert.deepEqual(row.validationSummary.issues,['rule-suggestion-candidate-missing'],'wrong draft rejection');
    }else if(name==='evidenceIntakeFieldReadiness'){
      seededFacts(row,{evidenceIntakeStatus:'blocked',endpointCredentialRequired:false});
      seededFacts(row.releaseSafeEvidenceIntake,{rawEvidenceIncluded:false,credentialMaterialExposed:false,sourceUrlMaterialExposed:false});
      assert.deepEqual(row.preconditions.map(r=>[r.type,r.status,r.operatorFollowUpRequired]),
        [['redacted-evidence-intake','blocked',true],['source-health-recheck','not-run',true],['field-smoke-precondition','not-run',false]]);
    }else if(name==='runtimeEvidenceWindow'){
      seededFacts(row.runtimeEvidencePacket,{eventRecordPresent:true,eventWindowMs:15000,eventTimeMs:event.updateTime,
        windowStartMs:event.updateTime-15000,windowEndMs:event.updateTime+15000,boundedLocalBuffer:true,pageSessionOnly:true,
        persistentArchiveCreated:false,longrunSubstitute:false,thirtyMinutePassClaimed:false,oneHundredTwentyMinutePassClaimed:false});
    }else{
      seededFacts(model,{defaultVlmEnrichmentEnabled:false,modelProviderDependency:false});
      const expected=[
        ['action','operator-triage','review action target or event type'],
        ['object','tracked object','redacted EventRecord object/category'],
        ['context','source '+sourceId+' rule unmapped-rule status active','source/rule/status identifiers only'],
        ['environment','local EventRecord/review state only; VLM enrichment default-off','provider-free local brief'],
      ];
      assert.deepEqual(review.models[name].slots?.[index],expected.map(row=>row.map(mutationTextDigest)),
        'wrong local incident brief');
      assert(name==='incidentBrief' && row.actionSlot && row.objectSlot && row.contextSlot && row.environmentSlot);
    }
  }
  // 사건별 판독과 전체 집계를 함께 대조한다. 인수 선행 조건은 사건당 3개이며
  // 조치 큐는 검토가 없는 사건마다 한 번씩 미실행으로 집계한다.
  if(name==='operatorOutcomeMemory'){
    const totals={acceptedCount:0,dismissedCount:0,reviewNeededCount:0,notReviewedCount:0};
    for(const item of list)for(const key of Object.keys(totals))totals[key]+=item.outcomeCounts[key];
    assert.deepEqual(model.aggregateOutcomeCounts,totals,'wrong incident outcome totals');
  }else if(name==='incidentActionReadinessQueue'){
    const notRun=list.filter(row=>!byId.get(row.eventId).review.present).length;
    assert.deepEqual(model.readinessCounts,{ready:0,blocked:0,fieldSmokeNeeded:0,notRun},'wrong action totals');
  }else if(name==='approvalGatedRuleDraftReadiness'){
    const blocked=list.filter(r=>r.validationState==='blocked').length;
    assert.deepEqual(model.readinessCounts,{readyForApproval:0,blocked,notRun:0},'wrong draft totals');
  }else if(name==='evidenceIntakeFieldReadiness'){
    const items=list.flatMap(r=>r.preconditions);
    const blocked=items.filter(r=>r.status==='blocked').length,notRun=items.filter(r=>r.status==='not-run').length;
    assert.deepEqual(model.readinessCounts,{passed:0,failed:0,blocked,notRun},'wrong intake totals');
  }else if(name==='runtimeEvidenceWindow'){
    const bounded=list.filter(r=>r.runtimeEvidencePacket.boundedLocalBuffer).length;
    assert.deepEqual(model.windowCounts,{bounded,blocked:0,notRun:0},'wrong runtime totals');
  }
  if(workspace){
    assert.equal(model.resolutionTimeline.length,1,'wrong resolution timeline');
    const detail=model.selectedDetail,timeline=model.resolutionTimeline[0];
    const reason='wrong selected resolution';
    if(!isDeepStrictEqual(detail,list[0]) || !isDeepStrictEqual(detail,timeline)){
      // 구형 #54의 384/1024개 값 한도에서 실제로 잘린 두 끝만 복원한다.
      // 배열의 부분 일치는 순서, 빈 목록, 상세와 타임라인만 공유하는 값을 놓친다.
      function through(row,last){
        const end=Object.keys(row).indexOf(last);
        assert(end>=0,reason);
        return Object.fromEntries(Object.entries(row).slice(0,end+1));
      }
      const metrics=detail.resolutionSearchMetrics,markers=detail.timelineMarkers;
      assert(metrics.savedViewMatches?.length===3 && markers?.length===8,reason);
      assert.deepEqual(list[0],{...through(detail,'resolutionSearchMetrics'),
        resolutionSearchMetrics:{...through(metrics,'savedViewMatches'),
          savedViewMatches:metrics.savedViewMatches.slice(0,1)}},reason);
      assert.deepEqual(timeline,{...through(detail,'timelineMarkers'),
        timelineMarkers:[...markers.slice(0,5),{}]},reason);
    }
  }
}

export const gateWindows=index({
  clientLive:`CLIENT-001 CLIENT-002 CLIENT-005 CLIENT-011 CLIENT-012 CLIENT-013 CLIENT-014 CLIENT-015
    CLIENT-016 CLIENT-017 CLIENT-021 UI-015 MEDIA-017 RULE-097 SAFE-031`,
  auth:`UI-001 UI-002 UI-003 UI-004 UI-005 UI-007 UI-008 UI-009 AUTH-004 AUTH-005
    AUTH-007 AUTH-016 AUTH-018 AUTH-019 AUTH-020 AUTH-021 AUTH-022 AUTH-023 AUTH-024 AUTH-028
    AUTH-029 AUTH-034 AUTH-035 AUTH-036 AUTH-037 AUTH-038 AUTH-039 AUTH-040 AUTH-006 AUTH-014
    AUTH-015 AUTH-012 AUTH-013 AUTH-025 AUTH-027`,
  role:`SRC-008 SRC-010 SRC-019 SRC-024 EVT-001 SRC-025 SRC-026 SRC-030 SRC-031 SRC-032 EVT-003 EVT-004 EVT-007 EVT-016
    EVT-017 EVT-019 EVT-020 EVT-021 EVT-024 EVT-025 EVT-026 CLIENT-006 CLIENT-007
    UI-014 UI-035 UI-037 UI-061 UI-091 EVT-022 UI-011 UI-012 UI-013 UI-047 UI-049 UI-016 UI-017 UI-022 UI-024 UI-025
    UI-026 UI-027 UI-028 UI-030 UI-031 UI-032 UI-033 UI-034 UI-041 UI-043
    UI-048 UI-054 UI-058 UI-082 UI-085 UI-092 UI-076 UI-078`,
  rules:`RULE-077 RULE-093 RULE-094 RULE-095 RULE-098 RULE-100 RULE-104 UI-110
    RULE-001 RULE-002 RULE-003 RULE-007 RULE-009 RULE-010 RULE-013 RULE-015 RULE-017 RULE-021
    RULE-025 RULE-040 RULE-092 RULE-096 RULE-101 RULE-035 RULE-036 RULE-037 RULE-038 RULE-039
    RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050
    RULE-051 RULE-052 RULE-053 RULE-102 RULE-103
    ${[...uiWindows].filter(([id,kind])=>kind==='mutation' && id.startsWith('RULE-') && id!=='RULE-033').map(([id])=>id).join(' ')}`,
  model:`EVT-076 CLIENT-034 CLIENT-037 SAFE-035 SAFE-190 OPS-098 LAB-060 SAFE-103 SAFE-116 LAB-066
    LAB-067 LAB-070 LAB-074 LAB-075 LAB-076 LAB-077 LAB-078 SAFE-030 SAFE-044 SAFE-097`,
  guard:`SAFE-015 SAFE-017 SAFE-019 SAFE-020 SAFE-028 SAFE-138 SAFE-016 SAFE-024 SAFE-033 SAFE-042
    SAFE-050 SAFE-054 SAFE-056 SAFE-121 SAFE-122 SAFE-131 SAFE-132 SAFE-129 SAFE-067`,
  media:`EVT-029`,
  delivery:`SAFE-001 SAFE-014`,
  incident:`EVT-042 EVT-046 LAB-065 SAFE-046 UI-040 SAFE-047 SAFE-048 SAFE-058 SAFE-059 SAFE-060 SAFE-061 SAFE-062 EVT-055 LAB-079 SAFE-065 UI-055 EVT-056 LAB-080 SAFE-066 UI-056 EVT-057 LAB-081 UI-057 EVT-058 LAB-082 SAFE-068 EVT-064 EVT-065 EVT-066 EVT-067 EVT-068 EVT-069 EVT-070 EVT-071 EVT-072 EVT-075 OPS-075 UI-062 UI-063 UI-064 UI-065 UI-066 UI-069`,
});

// 문자열은 제품의 분류·선택지와 이 격리 fixture의 공개 식별자만 읽는다.
// 제외한 값은 없다고 해석하지 않도록 별도로 표시한다. 자유 문구·위치·인증 자료는 복제하지 않는다.
const scoreTerms=new Map([['rule',35],['scenario',25],['source',20],['event-status',8],['incident-status',8],['action-target',4]]);
const closedField=/^(?:schema|role|kind|status|state|mode|type|operation|eventType|eventMode|ruleKind|direction|allowedDirection|preset|presetId|tracker|reid|detector|reEntryMode|classes|trackingClasses|className|reviewStatus|approvalState|validationState|action|level|result|reason|severity|phase|overlayMode|allowedOverlayModes|evidenceIntakeStatus|sourceHealthStatus|readinessState|suggestionType|engine|language|providerType|format)$/;
const identifiers=/^(?:id|sourceId|ruleId|baseEventId|viewId|vaRuleId|profileId|defaultRuleId|eventId|zoneId|targetZoneIds|restrictedZoneIds|reEntryZoneIds|allowedRuleIds|lineId)$/;
// 공개 투영과 계측 모두 비공개 컨테이너에 진입하기 전에 같은 키 정책을 적용한다.
function privateField(key) {
  return /password|cookie|authorization|secret|credential|token|sessionId|alias|url|uri|path|filename|header|base64|^sdp$|^candidate$|__proto__|constructor|^debugCounters$/i.test(key);
}

export function publicFields(value,field='',budget=384) {
  let remaining=budget,omitted=0;
  function select(x,key,depth) {
    if(--remaining<0 || depth>10){omitted++;return undefined;}
    if(privateField(key)){
      if(typeof x==='boolean' && /(?:Exposed|Written|Required|Stored|Rejected)$/.test(key))return x;
      omitted++;
      return undefined;
    }
    if(x===null || typeof x==='boolean' || Number.isFinite(x))return x;
    if(typeof x==='string'){
      if((key==='priorityReasons' && x==='lane:needs-triage') ||
         (key==='issues' && x==='rule-suggestion-candidate-missing'))return x;
      if(key==='explanationTerms' && scoreTerms.has(x))return x;
      if(closedField.test(key) && /^[a-zA-Z0-9_.:-]{1,96}$/.test(x))return x;
      if(identifiers.test(key) && /^(?:[0-9]{1,18}|(?:desk|rule|source-proof|review4)-[a-z0-9-]{1,48})$/i.test(x))return x;
    }
    if(Array.isArray(x)){
      const rows=[];
      for(const item of x){
        if(remaining<=0){omitted+=x.length-rows.length;break;}
        const part=select(item,key,depth+1);
        rows.push(part===undefined?{excluded:true}:part);
      }
      return rows;
    }
    if(x && typeof x==='object'){
      const row={};
      for(const [name,item] of Object.entries(x)){
        if(remaining<=0){omitted++;break;}
        if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name)){omitted++;continue;}
        const part=select(item,name,depth+1);
        if(part!==undefined)row[name]=part;
      }
      return row;
    }
    omitted++;
  }
  const selected=select(value,field,0);
  return {omitted,...(selected!==undefined && {selected})};
}

// prepare_manual_ui_fulltest_seed의 첫 PublishedView와 materializeEventExactSeed의 사건 원본.
// 전체 채널 목록은 여러 채널을 허용하되 실제로 별도 계측된 목록과 대조한다.
const sourcePaths=new Map([
  ['records.records','metadata'],['records','event'],
  ['incidentDecisionScorecard.scorecards','sourceHealthBasis'],['ruleWhatIfPreview.items','preview'],
  ...['sourceCandidateReport','candidates','related','cards','items','resolutionQueue','selectedDetail',
    'resolutionTimeline','activeResolutionFilters','incidentSourceCorrelation','operatorRecheckRecoveryQueue',
    'incidentCommandHandoff'].map(key=>[key,'']),
]);
const protectedFacts=new Set(('autoApply autoRuleApplied autoProfileApplied runtimeVlmCallPerformed '+
  'cloudProviderApiCalled modelProviderDependency runtimeProviderCallPerformed evaluationExecuted '+
  'externalDeliveryPerformed autoActionApplied autoRecoveryApplied externalRecoveryPerformed rawMediaEmbedded '+
  'persistentArchiveCreated longrunSubstitute thirtyMinutePassClaimed oneHundredTwentyMinutePassClaimed '+
  'persistentRecoveryQueueCreated notificationSent recoveryQueueCreated clientNoticeSent ruleFollowUpApplied').split(' '));
const requiredFacts=new Set(('manualApprovalRequired operatorApprovalRequired manualSaveRequired '+
  'manualReviewRequired noAutoApply noAutoSave dryRunOnly draftOnly releaseSafe readOnly opsOnly '+
  'separateFromEventRecords separateFromEventPostPayload reasonRequired boundedLocalBuffer pageSessionOnly '+
  'operatorValidationRequired geometryReviewRequired notificationDryRunRequired').split(' '));
// 공개 값의 일부가 가려져 전체 digest를 다시 만들 수 없는 경우에도 seed로
// 결정되는 값은 누락과 반전을 모두 거부한다. 동적 시간은 저장 순서와 구간을 비교한다.
function seededFacts(value,expected){
  for(const [name,fact] of Object.entries(expected))
    assert.deepEqual(value?.[name],fact,'wrong seeded event fact: '+name);
}
function evidenceQuality(row,withRefs){
  // 이 두 fixture의 증거는 snapshot과 clip뿐이며 EventRecord 최상위에 VLM refs가 없다.
  const refs=mediaRefs(withRefs,withRefs);
  seededFacts(row,{...refs,vlmEvidenceRefsPresent:false,confidenceScore:refs.completenessScore?60:20,
    opsOnly:true,fullReplayEngineExecuted:false});
}
function checkSimilarity(row){
  const terms=row.explanationTerms;
  assert(Array.isArray(terms) && terms.length && Number.isInteger(row.score) && row.score>=35,'missing similarity basis');
  assert.deepEqual(terms,[...scoreTerms.keys()].filter(name=>terms.includes(name)));
  assert.equal(row.score,terms.reduce((sum,key)=>sum+scoreTerms.get(key),0),'wrong similarity score');
}
export function verifyRetainedEventFields(field,measurement,seed){
  const {path,selected}=field;
  const key=path.split('.').at(-1);
  const owner=sourcePaths.get(path)??sourcePaths.get(key);
  const rows=selected.flat();
  if(path==='sourceHealth'){
    const ids=rows.map(r=>r.sourceId);
    assert(ids.includes('9001') && ids.length===new Set(ids).size,'missing seeded source health');
    const all=measurement.fields.filter(f=>f.owner==='sourceHealth' && f.key==='sourceId').map(f=>f.value);
    assert.equal(measurement.fields.find(f=>f.owner==='root' && f.key==='sourceHealth')?.count,all.length,
      'incomplete source health measurement');
    assert.deepEqual(ids,all.slice(0,ids.length),
      'other source health owner');
    return;
  }
  if(owner!==undefined && (path!=='records.records' || measurement.fields.some(f=>f.owner==='metadata' && f.key==='sourceId'))){
    assert(rows.length>0 && rows.every(r=>(owner?r?.[owner]:r)?.sourceId==='9001'),
      'wrong event source for '+path);
  }
  // 은폐된 값은 추론하지 않는다. 보존된 계약 필드와 별도 시드에서 정해지는 동작만 비교한다.
  const inspect=value=>{
    if(!value || typeof value!=='object')return;
    for(const [name,v] of Object.entries(value)){
      if(name==='sourceId')assert.equal(v,'9001','unrelated nested event source');
      if(protectedFacts.has(name) || /(?:WritePerformed|SchemaChanged|PayloadChanged|ExposureAdded|Exposed|Executed)$/.test(name) ||
        /^(rawEvidence|operatorNote|rawAuditBody|rawDiagnosticJson)Included$/.test(name))
        assert.equal(v,false,'forbidden event effect: '+name);
      if(requiredFacts.has(name))assert.equal(v,true,'missing event constraint: '+name);
      if(name==='excluded')assert.equal(v,true,'invalid excluded public value');
      if(name==='closeReopenLifecycle' && !v?.schema){
        const closed=value.status==='closed';
        assert(v.canClose===!closed && v.canReopen===closed && v.reasonRequired===true,'wrong close/reopen controls');
      }
      inspect(v);
    }
  };
  inspect(selected);
  if(path==='records.records'){
    const reentry=seed==='cross-zone-track-timeline',archive=seed==='active-and-archived-event-records';
    assert.equal(rows.length,archive?2:1,'wrong record count');
    const types=measurement.fields.filter(f=>f.owner==='records' && f.key==='eventType').map(f=>f.value);
    // 전체 목록은 앞선 사건도 포함하고 계측 상한에서 잘린다. 선택된 행은 아래의
    // 독립 seed와 대조하고, 전체가 선택된 경우에만 목록의 순서도 비교한다.
    if(!measurement.truncated && measurement.fields.find(f=>f.owner==='records' && f.key==='records')?.count===rows.length)
      assert.deepEqual(rows.map(row=>row.eventType),types,'event kind differs from independent measurement');
    assert.deepEqual(rows.map(r=>r.status).sort(),archive?['archived','open']:['open']);
    for(const row of rows){
      seededFacts(row,{eventType:reentry?'re-entry':'presence'});
      if(!reentry && !archive)continue;
      seededFacts(row,{classId:0,className:'person',trackId:reentry?9:1,confidence:reentry?0.91:0.9,
        startTime:reentry?2500:1,updateTime:reentry?2500:1,endTime:reentry?0:1});
      if(row.status==='open'){
        const refs=row.metadata?.vlmEvidenceRefs;
        for(const [name,kind] of Object.entries({evidenceManifest:'evidence-manifest',eventFrame:'snapshot',
          bboxCrop:'bbox-crop',temporalContext:'clip-manifest'}))seededFacts(refs?.[name],{kind,available:name!=='bboxCrop'});
      }
    }
  }
  if(path==='similarIncidents.groups[].related'){
    for(const group of selected){
      assert(group.length && group.length<=4,'wrong related count');
      group.forEach((r,i)=>{checkSimilarity(r);if(i)assert(r.score<=group[i-1].score,'wrong similarity order');});
    }
  }
  for(const row of rows){
    if(path==='records'){
      seededFacts(row.event,{classId:0,className:'person',eventType:'presence',trackId:1,status:'open',confidence:0.9});
      assert(row.event.startTime>0 && row.event.startTime===row.event.updateTime &&
        row.event.updateTime===row.event.endTime,'wrong event time');
      seededFacts(row.review,{present:true,reviewStatus:'reviewing',resolutionClosedAtMs:0,resolutionReopenedAtMs:0});
    }
    if(key==='evidence')seededFacts(row,{vlmEvidenceRefsPresent:false});
    if(key==='scorecards'){
      seededFacts(row.eventRecordBasis,{eventType:'presence',status:'open'});
      seededFacts(row.sourceHealthBasis,{status:'offline',reason:'no-subscriber'});
      seededFacts(row.similarIncidentBasis,{score:0});
      const age=row.operatorReviewAgeMs;
      assert(Number.isSafeInteger(age) && age>=0 && row.eventRecordBasis.eventTimeMs>0,'missing operator age');
      // 사건 15 + 시간 5 + 오프라인 15 + 규칙 후보 15, 유사 사건과 요약 후보 없음.
      seededFacts(row,{score:20+15+15+(age>=300000?15:age>=60000?10:5),scoreRank:1,vlmSummaryCandidateCount:0});
    }
    if(key==='cards'){
      seededFacts(row,{priorityRank:20+20+7});
      assert(row.priorityReasons?.length===2 && row.eventTimeMs>0 && row.reviewUpdatedAtMs>=row.eventTimeMs,
        'wrong triage basis');
    }
    if(path==='runtimeEvidenceWindow.items'){
      const packet=row.runtimeEvidencePacket;
      seededFacts(packet,{boundedLocalBuffer:true,pageSessionOnly:true,eventRecordPresent:true,eventWindowMs:15000});
      assert(packet.eventTimeMs>0 && packet.eventTimeMs-packet.windowStartMs===packet.eventWindowMs &&
        packet.windowEndMs-packet.eventTimeMs===packet.eventWindowMs,'wrong evidence interval');
    }
    if(path==='operatorOutcomeMemory.items'){
      seededFacts(row.reviewStateBasis,{reviewStatus:'confirmed'});
      seededFacts(row.outcomeCounts,{acceptedCount:rows.length,dismissedCount:0,reviewNeededCount:0,notReviewedCount:0});
    }
    if(key==='operationsMetricSummary')seededFacts(row,{matchedQueueCount:1,openResolutionCount:1,
      closedResolutionCount:0,readyForApprovalCount:0,blockedActionCount:1,sourceRecheckCount:1,reviewRequiredCount:1,
      metricWritePerformed:false});
    if(key==='sourceCandidateReport')assert(row.fileExists===true && row.candidates?.some(c=>c.provenance?.evaluationSource?.evaluationExecuted===false),
      'wrong candidate report');
    if(key==='resolutionQueue' || key==='selectedDetail' || key==='resolutionTimeline'){
      seededFacts(row,{eventType:'presence'});
      evidenceQuality(row.evidenceQuality,false);
      seededFacts(row.resolutionState,{closedAtMs:0,reopenedAtMs:0});
      assert(row.resolutionState?.status==='triaged' && row.resolutionState.reason==='unreviewed' &&
        row.resolutionState.closeReopenLifecycle?.canClose===true,'wrong seeded resolution');
    }
    if(key==='aiReviewQuality')seededFacts(row,{correctedFeatureLabelPresent:false,reanalysisRequested:false,qualityScore:35});
    if(key==='aiReviewQuality')assert(row.reviewStatus==='reviewing' && row.opsOnly===true &&
      row.runtimeProviderCallPerformed===false,'wrong AI review state');
    if(key==='actionReadinessChecklist')seededFacts(row,{ruleDraftReady:false,ruleDraftCreated:false,evidenceBundleReady:false,
      notificationReady:false,notificationSent:false,manualApprovalRequired:true,autoActionWritePerformed:false});
    if(key==='actionReadinessChecklist')assert(row.notificationDryRunRequired===true &&
      row.autoActionApplied===false && row.externalDeliveryPerformed===false,'wrong action readiness');
    if(key==='activeResolutionFilters')assert(row.ruleId==='1' && row.queryApplied===true && row.includeArchives===false,
      'wrong active resolution filters');
    if(key==='evidenceQuality')evidenceQuality(row,true);
    if(key==='incidentSourceCorrelation')assert(row.sourceRecheckRequired===true && row.resolutionDetailAttached===true &&
      row.sourceHealthAuditLinked===true && row.sourceReliabilityContextReused===true,'wrong source correlation');
    if(key==='operatorRecheckRecoveryQueue')seededFacts(row,{retryCandidateAvailable:true,operatorNotePresent:true});
    if(key==='operatorRecheckRecoveryQueue')assert(row.failedOnlyRecheck===true && row.operatorNoteLinked===true &&
      row.recoveryQueueReadModelCreated===true && row.persistentRecoveryQueueCreated===false,'wrong recovery readback');
  }
}

// 공식 viewer는 첫 PublishedView에만 할당된다. 요청 URL·목록·별도 본문 계측을 함께 대조한다.
export function verifyViewerProjection(response){
  const {urlPath,measurement,responseValues}=response;
  const list=urlPath==='/client/api/views';
  assert(list || urlPath==='/client/api/views/9001/events','wrong assigned viewer request');
  const body=responseValues?.selected;
  const key=list?'views':'view';
  const views=list?body?.views:[body?.view];
  assert(views?.length===1 && (list?body.status==='clientViews':
    body?.ok===true && body.events?.provided===true && body.events.storageEnabled===true),'missing scoped viewer data');
  const facts={viewId:'9001',sourceId:'9001',showDashboard:true,showEvents:true,showMetadataSummary:true};
  for(const [name,expected] of Object.entries(facts)){
    assert.equal(views[0]?.[name],expected,'wrong assigned viewer value: '+name);
    assert.deepEqual(measurement.fields.filter(f=>f.owner===key && f.key===name).map(f=>f.value),[expected],
      'wrong measured viewer field: '+name);
  }
  if(list)assert.deepEqual(measurement.fields.filter(f=>f.owner==='root' && f.key==='views').map(f=>f.count),[1],
    'unexpected visible viewer count');
}

export function mutationTextDigest(value) {
  return typeof value==='string' && value.length>0
    ? createHash('sha256').update(value).digest('hex') : null;
}

// 운영 API의 소스 표현과 VA 룰 payload의 표현을 대조한다. locator 원문을 남기지 않는다.
export function mutationSourceWitness(source) {
  const kind=source?.kind==='hls'?'http':source?.kind;
  const locator={
    file:source?.file, rtsp:source?.rtspUrl||source?.url, http:source?.httpUrl||source?.url,
    whep:source?.whepUrl||source?.url, webrtc:source?.webrtcSourceId||source?.sourceId||source?.url,
  }[kind];
  const locatorSha256=mutationTextDigest(locator);
  return locatorSha256?{kind,locatorSha256}:null;
}

export function expectedChannelInput(caseId, id, input) {
  return {
    "SRC-001": ["file", "file", input.file],
    "SRC-002": ["rtsp", "rtspUrl", "rtsp://127.0.0.1:8554/" + id],
    "SRC-003": ["http", "httpUrl", "https://example.invalid/" + id + "/index.m3u8"],
    "SRC-004": ["whep", "whepUrl", "https://example.invalid/whep/" + id],
    "SRC-005": ["webrtc", "webrtcSourceId", "published-" + id],
    "SRC-009": ["file", "file", input.file],
    "SRC-017": ["file", "file", input.file],
    "SRC-018": ["rtsp", "rtspUrl", "rtsp://127.0.0.1:8554/" + id],
    "UI-109": ["rtsp", "rtspUrl", "rtsp://127.0.0.1:8554/" + id],
    "SRC-066": ["rtsp", "rtspUrl", "rtsp://127.0.0.1:8554/" + id],
  }[caseId];
}

function channelMutationWitness(record, source) {
  if (!record) return null;
  return {
    sourceId:record.sourceId,
    ...(source?{source:mutationSourceWitness(record),zone:mutationTextDigest(record.zone)}:{viewId:record.viewId}),
    displayName:mutationTextDigest(record.displayName),
    enabled:record.enabled!==false,
  };
}

export function fixtureViewerScopes(fixtureId) {
  const value=String(fixtureId||'');
  assert(/^[0-9]+$/.test(value),'fixture-scoped viewer viewId must be numeric');
  return ['view','dashboard','event','metadata'].map(kind=>kind+':read:'+value);
}

// verify_auth_workflow.sh의 계정 수정 원본과 같은 역할·명시 범위·비활성 전이를 사용한다.
export const editedFixtureAccount = Object.freeze({role:'operator',scopes:Object.freeze(['ops:read']),enabled:false});

// 공통 공개 투영에서 제외되는 이 조작의 필수 필드만 기존 원본 좌표에 결속한다.
export function mutationFields(caseId, value, route, stage, normalized) {
  const projected=publicFields(value);
  if (!value) return projected;
  const item=registeredExactCase(caseId);
  const adapter=item.workflow.controlSequence.find(action=>action.actionId===item.oracle.primaryActionId)?.uiLifecycle.adapter;
  let witness;
  if(adapter==='rule-va-delete' && route.startsWith('/ops/api/views/')){
    witness=ruleViewBinding(stage==='response'?value.view:value);
  }else if(adapter==='rule-va-save'){
    const record=stage==='response'?value.vaRule:value;
    witness={name:mutationTextDigest(record?.name),source:mutationSourceWitness(record?.source)};
  }else if(adapter==='auth-user-create'||adapter==='auth-user-update'){
    const record=stage==='response'?value.user:value;
    const scopes=record?.scopes;
    witness={username:mutationTextDigest(record?.username),displayName:mutationTextDigest(record?.displayName),
      role:record?.role,enabled:record?.enabled,mustChangePassword:record?.mustChangePassword,
      scopeCount:Array.isArray(scopes)?scopes.length:null,scopes:Array.isArray(scopes)
        ?scopes.filter(scope=>editedFixtureAccount.scopes.includes(scope)||/^(?:view|dashboard|event|metadata):read:[0-9]+$/.test(scope)).sort():[],
      ...(stage==='request'&&{viewId:record?.viewId})};
  }else if(adapter==='channel-source-view-pair'){
    const pair=stage==='readback'||route.startsWith('/ops/api/onvif/channels/');
    if(pair)witness={source:channelMutationWitness(value.source,true),view:channelMutationWitness(value.publishedView,false)};
    else if(route.startsWith('/ops/api/sources'))witness={source:channelMutationWitness(stage==='response'?value.source:value,true)};
    else if(route.startsWith('/ops/api/views'))witness={view:channelMutationWitness(stage==='response'?value.view:value,false)};
  }else if(adapter==='vlm-profile-save'){
    const record=stage==='response'?value.vlmProfile:value;
    witness={id:mutationTextDigest(record?.id),selectedOptionId:mutationTextDigest(record?.selectedOptionId)};
  }else if (adapter==='alert-delivery-persist-test'||adapter==='alert-delivery-dry-run'){
    const record=stage==='response'?value.delivery:value;
    if (route.endsWith('/test')) {
      if(stage==='request')witness={testId:mutationTextDigest(value.id||value.deliveryId)};
      if(stage==='response'&&caseId==='EVT-018')witness={
        attempts:value.attempts?.map(deliveryFixtureAttempt),
      };
    }else if(stage==='response'&&adapter==='alert-delivery-dry-run'){
      const id=mutationTextDigest(normalized?.payloadPreview?.deliveryId);
      assert(id,'missing normalized dry-run delivery identity');
      witness={id};
    }else if(record){
      witness={id:mutationTextDigest(record.id), kind:record.kind,
        label:mutationTextDigest(record.label),enabled:record.enabled,
        ...(stage==='request'?{endpoint:mutationTextDigest(record.endpoint)}:{
          endpointHidden:record.endpointRedacted===true && record.endpointMasked==='[redacted-alert-target]' &&
            !Object.hasOwn(record,'endpoint') && !Object.hasOwn(record,'webhookUrl'),
        })};
    }
  }else if(item.workflow.productAction?.endpoint?.method==='DELETE'){
    witness={id:mutationTextDigest(stage==='response'?value.deleted:value.id||value.profileId)};
  }
  return witness?{...projected,witness}:projected;
}

export function deliveryFixtureAttempt(attempt){
  return {
    owner:mutationTextDigest(attempt?.deliveryId),
    time:attempt?.attemptedAtMs,
    delivered:attempt?.status==='delivered'&&attempt.transport==='fixture',
    external:attempt?.externalDeliveryPerformed,
    dryRun:attempt?.dryRun,
    eventPostChanged:attempt?.eventPostPayloadChanged,
    masked:attempt?.endpointMasked==='[redacted-alert-target]',
  };
}

export function integrationMutationSurface(id){
  if(id==='EVT-018')return {area:'alerts',attribute:'data-alert-delivery-id',absent:false};
  if(id==='UI-023'||id==='UI-029')return {area:'vlm',attribute:'data-vlm-profile-row',absent:id==='UI-029'};
  return null;
}

export function verifyIntegrationMutationSurface(id,fixtureId,observation,readback){
  const plan=integrationMutationSurface(id);
  if(!plan)return;
  assert(observation?.ready===true && observation.count===(plan.absent?0:1),'missing integration list or wrong row cardinality');
  if(plan.absent)return;
  assert(observation.visible===true,'integration row is hidden');
  if(plan.area==='alerts'){
    assert(observation.delivered && observation.masked,'fixture delivery status or endpoint mask missing from the screen');
  } else {
    assert.equal(observation.id,mutationTextDigest(fixtureId),'VLM screen identifies another profile');
    assert.equal(observation.selectedOptionId,mutationTextDigest(readback.selectedOptionId),'VLM screen option differs');
    assert(observation.states.includes(readback.evaluation?.status) && observation.states.includes(readback.activation?.status),
      'VLM screen evaluation or activation differs');
    assert(observation.deleteEnabled,'VLM screen does not show the operator deletion control');
  }
}

// 응답 전체가 커도 실제 단언 위치부터 보존한다. 비어 있는 배열, 누락, 표본 절단을 구분한다.
export function assertionFields(body,assertions) {
  return [...new Set(assertions.map(a=>a.path).filter(p=>typeof p==='string' && p && !p.startsWith('$')))]
    .map(path=>{
      let values=[body],truncated=false;
      for(const segment of path.split('.')){
        const key=segment.replace(/\[\]$/,'');
        if(privateField(key))return {path,truncated,count:0,selected:[],omitted:1};
        values=values.flatMap(o=>{
          if(!o || typeof o!=='object' || !Object.hasOwn(o,key))return [];
          const value=o[key];
          return key===segment?[value]:Array.isArray(value)?value:[];
        });
        if(values.length>32){truncated=true;values.length=32;}
      }
      // 공개값 한도로 행 자체가 잘려도 전체 인용과 일부 선택을 구분할 수 있어야 한다.
      const rowCount=values.length===1 && Array.isArray(values[0])?values[0].length:undefined;
      return {path,truncated,count:values.length,...(rowCount!==undefined && {rowCount}),
        ...publicFields(values,path.split('.').at(-1).replace(/\[\]$/,''),96)};
    });
}

// 검사한 화면의 응답 토큰과 실제 표시가 일치하는 범위만 보존한다.
export function renderedFields(text,fields) {
  const values=new Set();
  function visit(value) {
    if(value && typeof value==='object')Object.values(value).forEach(visit);
    else if(typeof value==='string' && value.length>=3 && !/^\d+$/.test(value))values.add(value);
  }
  fields.forEach(row=>visit(row.selected));
  const tokens=new Set(String(text??'').match(/[A-Za-z0-9_.:-]+/g)??[]);
  return [...values].slice(0,64).map(value=>({value,present:tokens.has(value)}));
}

// 큰 reviews 응답에서 앞부분만 남기면 뒤쪽의 개별 읽기 모델을 확인할 수 없다.
const models={
  'EVT-076':'/ops/api/live-operations/vlm-assisted-explanation',
  'CLIENT-034':'/ops/api/live-operations/simulation/client-notice-preview',
  'CLIENT-037':'/ops/api/site-operations/client-notice-by-site-view-group',
  'SAFE-190':'/ops/api/actions/client-notice-draft-queue',
  'SAFE-116':'/ops/api/source-registry/reliability-timeline',
  'LAB-060':'/ops/api/vlm/rule-suggestion-drafts',
  'SAFE-035':'/ops/api/vlm/profiles',
};
export function modelFields(route,body){
  if(!body || typeof body!=='object')return {};
  const names=route==='/ops/api/events/reviews'?
    ['records','incidentBrief','similarIncidents','memorySearch','incidentTriageBoard','incidentDecisionScorecard',
      'operationalActionPack','ruleWhatIfPreview','operatorOutcomeMemory','unifiedResolutionWorkspace','timelineGraph',
      'operatorFeatureCorrection','approvalGatedRuleDraftReadiness'] :
    route.startsWith('/client/api/views/1/')?['events','maintenanceDigest','clientActionNoticePreview','clientNoticePreview']:[];
  const result=Object.fromEntries(names.filter(name=>Object.hasOwn(body,name)).map(name=>[name,publicFields(body[name],name,4096)]));
  if(route==='/ops/api/events/reviews' && Array.isArray(body.records)){
    result.actions=body.records.map(row=>({eventId:publicFields(row.event?.eventId,'eventId').selected,
      suggestion:publicFields(row.incidentRuleSuggestionReview).selected,review:publicFields(row.vlmReview).selected}));
    for(const [name,field] of Object.values(incidentModels)){
      const model=body[name];
      if(!model || !Array.isArray(model[field]))continue;
      result[name]=publicFields({...model,[field]:undefined},name,1024);
      const budget=name==='unifiedResolutionWorkspace'?1024:384;
      result[name].selected[field]=model[field].map(item=>publicFields(item,'',budget).selected);
      if(name==='unifiedResolutionWorkspace' && model[field].length){
        const selected=result[name].selected;
        // 제품이 동일한 첫 항목을 세 위치에 싣는다. 가리기 전에 전체 원본을 대조한다.
        assert(isDeepStrictEqual(model.selectedDetail,model[field][0]),'different selected incident');
        assert(isDeepStrictEqual(model.resolutionTimeline,[model[field][0]]),'different incident timeline');
        selected.selectedDetail=publicFields(model.selectedDetail,'',budget).selected;
        selected.resolutionTimeline=[publicFields(model.resolutionTimeline[0],'',budget).selected];
      }
      if(model.contract)result[name].selected.contract=publicFields(model.contract).selected;
      if(name==='unifiedResolutionWorkspace')for(const key of ['opsOnly','viewerClientExposureAdded','eventPostPayloadChanged'])
        result[name].selected[key]=model[key];
    }
    // 위에서 가린 자유 텍스트, 그래프 식별자와 방향은 평문을 남기지 않고 관측한다.
    const graph=body.timelineGraph,brief=body.incidentBrief;
    if(Array.isArray(graph?.nodes) && Array.isArray(graph?.edges)){
      result.timelineGraph.links={
        nodes:graph.nodes.map(n=>[n.id,n.stage].map(mutationTextDigest)),
        edges:graph.edges.map(e=>[e.from,e.to,e.label].map(mutationTextDigest)),
      };
    }
    if(Array.isArray(brief?.briefs))result.incidentBrief.slots=brief.briefs.map(r=>(
      ['actionSlot','objectSlot','contextSlot','environmentSlot'].map(k=>
        [r[k]?.key,r[k]?.value,r[k]?.evidence].map(mutationTextDigest))));
  }
  if(route==='/client/api/views/1/events'){
    for(const key of ['maintenanceDigest','clientActionNoticePreview','clientOperationsNotice'])
      result[key]=publicFields(body.events?.[key]);
  }
  return result;
}

// 본문 원문을 복제하지 않고, 필드별 실제 복수 값과 화면에 보인 값·부재를 독립적으로 보존한다.
// 키 경로·URL·자유 메모·세션·인증 정보는 외부 입력을 그대로 기록하지 않는다.
export function bodyMeasurement(body,owner='root') {
  if(typeof body==='string'){
    return {type:'text',length:body.length,headings:(body.match(/<h[1-6]\b/gi)??[]).length,
      controls:(body.match(/<(?:button|select|input)\b/gi)??[]).length,
      pageIds:[...new Set([...body.matchAll(/data-testid=["']([a-z][a-z0-9-]{1,80})["']/gi)].map(m=>m[1]))].slice(0,64)};
  }
  const fields=[];
  let total=0;
  function visit(value,owner,prefix=''){
    if(!value || typeof value!=='object')return;
    if(Array.isArray(value)){
      value.forEach((child,i)=>visit(child,owner,prefix+'['+i+']'));
      return;
    }
    for(const [key,entry] of Object.entries(value)){
      if(!/^[a-z][a-zA-Z0-9]{0,62}$/.test(key) || privateField(key))continue;
      const at=prefix?prefix+'.'+key:key;
      if(entry && typeof entry==='object'){
        if(Array.isArray(entry)){
          total++;
          if(fields.length<384)fields.push({owner,key,at,count:entry.length});
        }
        visit(entry,key,at);
      }else if(typeof entry==='boolean' || Number.isFinite(entry) || closedField.test(key) || identifiers.test(key)){
        const projected=publicFields(entry,key);
        if(Object.hasOwn(projected,'selected')){
          total++;
          if(fields.length<384)fields.push({owner,key,at,value:projected.selected});
        }
      }
    }
  }
  visit(body,owner);
  return {type:'json',total,fields,truncated:total>fields.length};
}

// 전체 본문 계측과 assertion의 행 선택은 서로 다른 경로다. 공개된 교집합은
// 같은 소유자 안에서 원래 순서와 중복 횟수까지 대조한다. 선택 밖의 다른 행은 건너뛴다.
export function verifyMeasuredSelection({measurement,fields}){
  if(!fields.length)return;
  assert(measurement?.type==='json' && Number.isSafeInteger(measurement.total) &&
    measurement.fields.length===Math.min(384,measurement.total) &&
    measurement.truncated===(measurement.total>measurement.fields.length),'invalid API measurement');
  const full=measurement.fields;
  // 이전 원본에는 바로 위 객체명만 있다. 새 계측은 허용된 필드의 전체 경로와
  // 행 번호를 함께 보존한다. 일부 항목만 좌표를 지워 구형 판독으로 바꿀 수 없다.
  const indexed=full.some(f=>Object.hasOwn(f,'at'));
  const generic=at=>at.replace(/\[\d+\]/g,'[]');
  if(indexed)for(const f of full){
    const keys=generic(f.at).replaceAll('[]','').split('.');
    assert(keys.at(-1)===f.key && (keys.at(-2)??'root')===f.owner,'invalid measurement owner');
  }
  const scalar=f=>Object.hasOwn(f,'value') && f.key!=='excluded';
  const matches=(a,b)=>a.owner===b.owner && a.key===b.key;
  for(const {path,selected,rowCount,truncated,omitted} of fields){
    const parts=path.replaceAll('[]','').split('.');
    const owner=parts.at(-1),parent=parts.at(-2)??'root';
    // 측정 대상에서 제외된 필드를 판독 직전에 다시 끼워 넣을 수 없다.
    if(selected?.length){
      const projected=publicFields(selected,owner,384);
      assert.deepEqual(projected.selected,selected,'selected field outside measured projection: '+path);
    }
    const same=f=>indexed?generic(f.at)===path:f.owner===parent && f.key===owner;
    const headers=full.flatMap((f,i)=>same(f) && Number.isInteger(f.count)?[i]:[]);
    // []는 필터가 아닌 순서 보존 펼침이다. 본문(384)과 선택(32) 중
    // 먼저 끝나는 쪽까지만 대조하되 뒤 행의 같은 값으로 앞 행을 대신하지 않는다.
    const leaves=full.filter(f=>same(f) && scalar(f));
    // null, 가림 객체, 배열로 바뀐 공개 수치는 값이 없어진 같은 위치에서 실패해야 한다.
    // 비공개 텍스트는 애초에 공통 계측에 들어오지 않는다.
    const values=selected;
    if(!indexed && leaves.length>1 && !path.includes('[]') && !headers.length){
      // 구형 계측에서 같은 부모 이름을 가진 형제의 직렬화 순서는 경로를 보증하지 않는다.
      // 단일 값은 후보 중에 있어야 하고 정확한 경로의 값은 원래 assertion 지문으로 확인한다.
      assert(values.length===1 && leaves.some(f=>f.value===values[0]),
        'selected scalar differs from measured response: '+path);
    }else if(leaves.length && !headers.length){
      const size=Math.min(values.length,leaves.length);
      assert.deepEqual(values.slice(0,size),leaves.slice(0,size).map(f=>f.value),
        'selected scalar differs from measured response: '+path);
      if(indexed && !measurement.truncated && !truncated && !omitted)
        assert.equal(values.length,leaves.length,'incomplete scalar measurement: '+path);
    }
    const header=headers.length===1?headers[0]:-1;
    const offset=header+1;
    // 같은 이름의 하위 배열은 상위 구간의 일부다. 다음 형제의 컬렉션과 구분한다.
    const end=header<0?-1:full.findIndex((f,i)=>i>=offset && (indexed?
      !f.at.startsWith(full[header].at+'['):f.owner!==owner && (f.owner===parent ||
        f.key===owner && Object.hasOwn(f,'count'))));
    const samples=full.slice(offset,end<0?undefined:end).filter(f=>scalar(f) && (!indexed ||
      generic(f.at).startsWith(path+'.') || generic(f.at).startsWith(path+'[].')));
    const rows=selected.flat();
    if(rowCount!==undefined)assert(Number.isSafeInteger(rowCount) && rowCount>=rows.length &&
      (header<0 || rowCount<=full[header].count),'wrong selected row count');
    const entire=header>=0 && (full[header].count===(rowCount??rows.length) ||
      rowCount===undefined && omitted>0 && rows.length<full[header].count);
    // 전체 배열은 행별 첫 필드가 달라도 원래 순서로 전개된다. 이전 형식은
    // 객체 좌표가 없어 같은 구간의 소유자와 키를 순서대로 소비한다.
    if(entire || path.includes('[]')){
      let offset=0;
      for(const [i,row] of rows.entries()){
        if(!row || typeof row!=='object')continue;
        for(const fact of bodyMeasurement(row,owner).fields.filter(scalar)){
          const actual=f=>!indexed?matches(f,fact):entire?f.at===full[header].at+'['+i+'].'+fact.at:
            generic(f.at)===path+(selected.some(Array.isArray)?'[].':'.')+generic(fact.at);
          while(offset<samples.length && !actual(samples[offset]))offset++;
          if(offset===samples.length && end<0 && measurement.truncated)break;
          assert(samples[offset]?.value===fact.value,'selected field differs from measured response: '+path);
          offset++;
        }
      }
      continue;
    }
    let cursor=0;
    for(const row of rows){
      if(!row || typeof row!=='object')continue;
      const facts=bodyMeasurement(row,owner).fields.filter(scalar);
      if(!facts.length)continue;
      const starts=samples.flatMap((f,i)=>matches(f,facts[0])?[i]:[]);
      // 계측 상한으로 배열의 뒤가 잘리면 보이지 않는 행의 값은 추론할 수 없다.
      // 등록 seed, 원래 assertion 및 DOM 대조는 이와 별개로 적용된다.
      const partial=measurement.truncated && end<0 && (header<0 || starts.length<full[header].count);
      if(!starts.length && partial)continue;
      let found=false;
      for(const [j,start] of starts.entries()){
        if(start<cursor)continue;
        const stop=starts[j+1]??samples.length;
        const prefix=indexed?samples[start].at.slice(0,-facts[0].at.length):'';
        let i=start;
        for(const f of facts){
          while(i<stop && !matches(f,samples[i]))i++;
          if(i===stop){
            // 마지막 행 자체가 상한에서 중단된 경우에도 계측된 앞부분까지는 일치해야 한다.
            if(indexed && measurement.truncated && end<0 && stop===samples.length &&
              full.at(-1).at.startsWith(prefix)){found=true;cursor=i;}
            break;
          }
          if(samples[i].value!==f.value || indexed && samples[i].at!==prefix+f.at)break;
          i++;
          if(f===facts.at(-1)){cursor=i;found=true;}
        }
        if(found)break;
      }
      if(!found && partial)continue;
      assert(found,'selected field differs from measured response: '+path);
    }
  }
}

export function screenMeasurement(observed, textChecks) {
  return {path:observed.locationPath,count:observed.count,visible:observed.visibleCount,
    textLength:observed.text.length,textChecks,
    geometry:observed.windowGeometry,controls:observed.windowControls};
}

export function exactDomSelector(caseId, assertion) {
  const selectors = new Set((assertion.assertions ?? []).map(({operator,target}) =>
    responseDerivedDomProjectionContractFor({caseId,operator:String(operator ?? ''),target:String(target ?? '')})?.selector)
    .filter(Boolean));
  assert(selectors.size <= 1, caseId+' DOM contracts disagree on the owner selector');
  return [...selectors][0] ?? assertion.selector;
}

// 실행 창과 공식 자식 판독이 동일한 등록 selector 및 행 소유자를 사용한다.
export function verifyDomOwner(id,contract,d){
  const selector=exactDomSelector(id,contract);
  const escape=text=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pieces=selector.split('{fixtureId}').map(escape);
  const fixtureAtom='(?:[A-Za-z0-9_:.\\-]|\\\\[a-f0-9]{1,6} )+';
  const pattern=pieces.length===1?pieces[0]:pieces[0]+'('+fixtureAtom+')'+pieces.slice(1).join('\\1');
  assert.match(d.selector,new RegExp('^'+pattern+'$'),'exact DOM selector differs from registration');
}

// DOM 속성·렌더 텍스트의 지문과 API 투영이 잘못된 같은 값인 경우에도 독립 입력을 적용한다.
// EventRecord와 review PUT으로 미리 정해지는 값만 고정한다. 장치 상태는 관측 시점에 결정된다.
const resolutionSuffix=['ai-review-quality','operator-resolution-flow','action-readiness-checklist'];
const detailKeys=['event','review','resolution','evidence-quality','source-reliability',
  'incident-source-correlation','operator-recheck-recovery-queue','incident-command-handoff',...resolutionSuffix];
const timelineKeys=['event-record','review-state','resolution-state','evidence-quality','source-reliability',...resolutionSuffix];
const eventSeedProjections={
  'active-and-archived-event-records':{ruleId:'v390-ui-exact-fixture-rule',scenarioName:'review4-exact'},
  'alert-delivery-integrations':{kind:'webhook',enabled:true,label:'REVIEW4 EVT-017 delivery'},
  'incident-brief-slots':{action:'operator-triage',object:'tracked object',context:'source 9001 rule unmapped-rule status open',
    environment:'local EventRecord/review state only; VLM enrichment default-off'},
  'vlm-summary-candidate-sidecar':{score:1,candidateCount:1},
  'healthy-and-failed-source-events':{health:'offline',failureContext:'offline:no-subscriber',
    recheckHint:'run source health recheck and inspect /ops/sources before final closure'},
  'event-record-and-review':{reviewStatus:'reviewing',classification:'unclassified'},
  'event-review-with-evidence':{reviewStatus:'reviewing'},
  'matching-rule-suggestion-sidecar':{candidateStatus:'candidate-only-manual-rule-save',manualDraftRoute:'/ops/rules',
    sourceCandidateCount:1,autoRuleApplied:false,ruleRegistryWritePerformed:false},
  'cross-zone-track-timeline':{eventType:'re-entry',scenario:'confirmed',evidenceState:'snapshot+clip'},
  'triage-lane-priority-fixtures':{lane:'in-progress',priority:'high',reviewState:'reviewing',incidentStatus:'new',sortRank:47},
  'action-pack-evidence':{bundle:false,draft:true,dryRun:true,recheck:true,ruleRegistryWritePerformed:false,
    externalDeliveryPerformed:false,sourceHealthWritePerformed:false},
  'matching-rule-suggestion':{draftComparison:'candidate-ready',conditionPreview:'line-crossing',manualSaveRequired:true,
    ruleRegistryWritePerformed:false},
  'review-outcome-history':{accepted:2,dismissed:0,reviewNeeded:0,
    deterministicHistoryHint:'accepted outcome history exists; prioritize confirmed operator action pattern',
    auditActionRefs:['event-review-update','incident-action-update']},
  'four-readiness-states':{readinessStatus:'ready',passStyled:true},
  'staged-rule-draft-candidate':{noAutoSave:true,noAutoApply:true,ruleRegistryWritePerformed:false},
  'field-evidence-readiness-states':{evidenceIntakeStatus:'blocked',sourceHealthReadiness:'not-run',fieldSmokeStatus:'not-run'},
  'incident-runtime-window':{eventWindowMs:15000,sourceId:'9001'},
  'selected-command-handoff':{commandPlanExecuted:false,sourceCause:'source-health-degraded',
    continuityDrillCandidate:'continuity-drill-review-required',commandPlanDraft:'/ops/api/live-operations/command-plan'},
  'two-resolution-states':{status:'triaged',reason:'unreviewed',detailSections:detailKeys,timelineMarkers:timelineKeys},
  'complete-and-incomplete-evidence':{completeness:'partial',confidence:'medium',
    replayCoverageHint:'bounded encoded clip or clip manifest is available'},
  'corrected-and-uncertain-review':{correctionSignal:'evidence-uncertain',reviewSignal:'reviewing',
    uncertaintyReason:'low-evidence-confidence',qualityBadge:'uncertain'},
  'readiness-context-combinations':{ruleDraft:'needs-rule-draft',evidenceBundle:'needs-evidence-bundle',
    notification:false,blockers:['evidence-bundle-not-ready','ai-quality-review-required','source-health-not-live',
      'notification-review-required']},
  'filtered-resolution-search':{savedViewMatches:['open-resolution','source-recheck','review-required'],
    summary:[1,0,1,1,1]},
  'source-failure-close-handoff':{sourceCause:'source-health-degraded',closureImpact:'review-closed-resolution'},
  'failed-and-healthy-recheck-candidates':{retryCandidate:'source-health-recheck',dryRunStatus:'ready-not-run',
    operatorNoteLink:'/ops/api/events/reviews/{eventId}',failedOnlyRecheck:true},
};

export function verifyEventProjection(projection,contract,seed,identity,id,fields){
  assert.equal(projection?.fieldEvidence?.length,contract.fields.length,'missing event projection field');
  for(const [i,[path,key,,,options]] of contract.fields.entries()){
    const f=projection.fieldEvidence[i];
    const raw=f.rawObservedValueDigest===f.observedValueDigest && f.rawObservedValueCount===f.observedValueCount;
    const empty=options?.emptyPolicy==='optional-empty' && !f.observedValueCount && f.rawObservedValueCount===1 &&
      contract.domFields?.[key]?.canonicalEmptyValues?.some(v=>mutationTextDigest(JSON.stringify([v]))===f.rawObservedValueDigest);
    assert(raw || empty,'raw DOM value differs from normalized projection');
    let value=eventSeedProjections[seed]?.[key];
    if(seed==='active-and-archived-event-records' && key==='evidence')
      value=[identity+'.snapshot.jpg','manifest.json'];
    if(seed==='searchable-event-review'){
      const eventId=identity.slice(contract.identityPrefix.length);
      const terms=[...new Set(eventId.toLowerCase().match(/[a-z0-9]{2,}/g))].sort();
      // 이 검색의 첫 세 매치 주위 42자 전부터 최대 120자까지 사용한다.
      const first=['title EventRecord presence open','summary presence person','sourceKind event-record',
        'recordId '+eventId,'eventId '+eventId,'incidentId incident:'+eventId,'sourceId 9001',
        'eventType presence','status open','channelId 9001','className person','scenarioName '+eventId].join('\n');
      value=key==='matchedTerms'?terms:terms.slice(0,3).map(term=>{
        const start=Math.max(0,first.indexOf(term)-42);
        return ((start?'...':'')+first.slice(start,start+120).trim()+'...').replace(/\s+/gu,' ');
      });
    }
    if(key==='matchedTerms' && seed==='vlm-summary-candidate-sidecar')
      value=[...new Set(identity.toLowerCase().match(/[a-z0-9]{2,}/g))];
    if(seed==='base-related-and-unrelated-incidents'){
      const pairs=fields.find(f=>f.path.endsWith('.related'))?.selected;
      assert.equal(pairs?.length,3,'missing similarity groups');
      const expected=[['scenario','source','event-status','incident-status'],['source','event-status','incident-status']];
      value=key==='score'?expected.map(terms=>terms.reduce((n,k)=>n+scoreTerms.get(k),0)):expected.flat();
    }
    if(seed==='decision-scorecard-evidence'){
      const [card]=fields.find(f=>f.path.endsWith('.scorecards'))?.selected.flat()??[];
      assert(card?.sourceHealthBasis?.status==='offline' && card.eventRecordBasis?.status==='open' &&
        card.similarIncidentBasis?.score===0 && card.vlmSummaryCandidateCount===0 &&
        Number.isSafeInteger(card.operatorReviewAgeMs) && card.operatorReviewAgeMs>=0,'unexpected score basis');
      const stale=card.operatorReviewAgeMs>=300000,aged=card.operatorReviewAgeMs>=60000;
      const score=20+15+15+(stale?15:aged?10:5);
      assert(card.score===score && card.scoreRank===1,'inconsistent decision score');
      value=key==='score'?score:key==='scoreRank'?1:['event-record:open','offline',
        'similar:9001|unmapped-rule|review4-exact|in-progress','vlm-summary:no-candidate',
        'vlm-rule:candidate-only-manual-rule-save','operator-review-age:'+(stale?'stale-5m':aged?'aged-1m':'recent')];
    }
    if(seed==='matching-rule-suggestion' && key==='manualDraftRoute')
      value='/ops/rules?draftEventId='+encodeURIComponent(identity)+'&whatIfPreview=1';
    if(seed==='event-review-with-evidence' && key==='note')
      value='REVIEW4 '+id+' '+seed+' acceptance-owned review fixture '+identity;
    if(seed==='incident-runtime-window' && ['windowStartMs','windowEndMs'].includes(key)){
      const rows=fields.find(f=>f.path==='runtimeEvidenceWindow.items')?.selected.flat();
      const packet=rows?.length===1 && rows[0].runtimeEvidencePacket;
      assert(Number.isSafeInteger(packet?.eventTimeMs) && packet.eventTimeMs>0,'missing independent interval');
      value=packet.eventTimeMs+(key==='windowStartMs'?-15000:15000);
    }
    if(seed==='source-failure-close-handoff' && key==='correlationSignal'){
      const source=fields.find(f=>f.path.endsWith('.incidentSourceCorrelation'))?.selected[0];
      assert(source?.sourceHealthStatus==='offline' && source.reconnectCount===0,'wrong isolated source state');
      value=['source-health:offline','recent-failure:offline:no-subscriber','resolution:resolved',
        'recheck:required','audit:source-health-state-change'];
    }
    if(seed==='failed-and-healthy-recheck-candidates' && key==='recoveryChecklist')
      value=['failed-only-recheck:required','retry-candidate:source-health-recheck','dry-run:ready-not-run',
        'operator-note:present','source-health:offline'];
    if(path==='$identity')value=identity;
    if(seed==='filtered-resolution-search' && key==='activeFilters')value=['new',1,9001,identity,false,25];
    assert.notEqual(value,undefined,'missing independent event expectation '+seed+' '+key);
    const values=[value].flat().map(String);
    assert(f.observedValueCount===values.length && f.observedValueDigest===mutationTextDigest(JSON.stringify(values)),
      'unexpected seeded field '+seed+' '+key);
  }
}

// 여섯 주 조작 모두 동일한 Ops 화면에서 큐·상세·타임라인과 영역별 내용을 관측한다.
// 이 함수는 페이지 문맥에서 실행한다. 화면에 실제로 표시한 필드만 읽고 원문은 노드 밖에 보존하지 않는다.
export const resolutionScreens=new Set(['UI-062','UI-063','UI-064','UI-065','UI-066','UI-069']);
export function resolutionDisplay(root,inbox,page,styleOf=getComputedStyle){
  const all=(parent,selector)=>Array.from(parent.querySelectorAll(selector));
  function one(parent,selector){
    const nodes=all(parent,selector);
    if(nodes.length!==1)throw Error('missing unique resolution control '+selector);
    return nodes[0];
  }
  function text(node){
    const box=node.getBoundingClientRect(),style=styleOf(node);
    if(!(box.width>0 && box.height>0 && style.visibility==='visible' && Number(style.opacity)>0 && node.innerText.trim()))
      throw Error('hidden resolution control');
    return node.innerText.trim();
  }
  const w=inbox.unifiedResolutionWorkspace,selected=w.selectedDetail;
  const owner=node=>node.getAttribute('data-event-semantic-event-id');
  const cards=all(root,'#opsV320ResolutionQueue [data-v320-resolution-event]').map(node=>{
    text(node);
    return [owner(node),node.getAttribute('data-v320-resolution-event'),node.classList.contains('is-active'),
      node.getAttribute('data-event-semantic-status'),node.getAttribute('data-event-semantic-reason'),
      text(one(node,'.table-cell-main span')),...all(node,'.badge-row .chip').slice(0,3).map(text)];
  });
  const detail=one(root,'#opsV320ResolutionDetail [data-v320-resolution-detail]');
  const markers=all(root,'#opsV320ResolutionTimeline [data-v320-resolution-timeline-marker]').map(node=>{
    text(node);
    return [owner(node),node.getAttribute('data-v320-resolution-timeline-marker'),text(one(node,'strong'))];
  });
  const sections=all(detail,'[data-v320-resolution-detail-section]').map(node=>{
    text(node);return node.getAttribute('data-v320-resolution-detail-section');
  });
  const panels=[
    ['EvidenceQuality','evidence-quality',['evidenceCompleteness','evidenceConfidence','replayCoverage']],
    ['SourceReliability','source-reliability',['sourceHealthStatus','recentFailureContext','operatorRecheckRoute']],
    ['AiReviewQuality','ai-review-quality',['correctionReviewSignal','uncertaintyReason','qualityBadge']],
    ['OperatorResolutionFlow','operator-resolution-flow',['assignmentTarget']],
  ].map(([title,key,fields])=>{
    const panel=one(detail,'#v320'+title+'Grid');
    const model=selected[title[0].toLowerCase()+title.slice(1)];
    const attribute='data-v320-'+key,flow=title==='OperatorResolutionFlow';
    const values=all(panel,'p > span').map(text);
    const note=flow && (model.operatorNotePresent || model.resolutionNotePresent);
    const hint=title==='EvidenceQuality'?'replayCoverageHint':title==='SourceReliability'?'operatorRecheckHint':null;
    return {schema:model.schema,rendered:panel.getAttribute(attribute+(flow?'':'-schema')),
      id:flow?owner(detail):panel.getAttribute(attribute),fields:fields.map(f=>model[f]),
      values:values.slice(0,fields.length),...(hint && {hint:model[hint],caption:text(all(panel,'p > small')[2])}),
      ...(flow && {actions:values[2],note,noteDisplay:values[1],required:values[3],
        audit:model.auditActions,chips:all(panel,'[data-v320-operator-resolution-audit]').map(node=>
          [node.getAttribute('data-v320-operator-resolution-audit'),text(node)])})};
  });
  const metrics=one(detail,'#v320ResolutionSearchMetricsGrid');
  const search=w.resolutionSearchMetricsSummary,summary=search.operationsMetricSummary;
  const filters=search.activeResolutionFilters;
  const result={schema:metrics.getAttribute('data-v320-resolution-search-metrics-schema'),
    applied:filters.queryApplied,archived:filters.includeArchives,limit:filters.limit,
    forbidden:[search.savedViewsPersisted,search.savedViewWritePerformed,summary.metricWritePerformed,
      selected.sourceReliability.sourceRegistryWritePerformed,selected.aiReviewQuality.runtimeProviderCallPerformed,
      w.viewerClientExposureAdded,w.sourceUrlExposed,w.rawJsonExposed,w.debugMaterialExposed],
    filters:all(metrics,'[data-v320-resolution-filter]').map(node=>[node.getAttribute('data-v320-resolution-filter'),
      text(one(node,'[data-event-semantic-field="activeFilters"]'))]),
    saved:search.savedViews.map(view=>[view.id,view.label]),
    matched:selected.resolutionSearchMetrics.savedViewMatches,
    visibleMatches:all(metrics,'[data-v320-saved-view]').filter(node=>
      node.getAttribute('data-event-semantic-field')==='savedViewMatches').map(node=>[node.getAttribute('data-v320-saved-view'),text(node)]),
    // 동일한 속성을 사용하는 선택 사건의 매칭 칩을 프리셋 목록에 합치지 않는다.
    displayed:all(metrics,'[data-v320-saved-view]').filter(node=>
      node.getAttribute('data-event-semantic-field')!=='savedViewMatches').map(node=>[node.getAttribute('data-v320-saved-view'),text(node)])};
  const counts=all(metrics,'[data-v320-resolution-metric]').map(node=>
    [node.getAttribute('data-v320-resolution-metric'),text(one(node,'strong'))]);
  const event=row=>[row.event.eventId,row.review.resolution.status,row.review.resolution.reason];
  const model=r=>[r.eventId,r.sourceId,r.queueStatus,r.resolutionState.status,r.resolutionState.reason,r.eventId+' · '+r.sourceId];
  return {search:result,state:page.state,reviewError:page.reviewError,records:page.reviews.map(event),
    api:inbox.records.map(event),schema:w.schema,rows:w.resolutionQueue.map(model),cards,
    selected:model(selected),detail:[owner(detail),detail.getAttribute('data-v320-resolution-detail'),
      text(one(detail,':scope > .table-cell-main strong'))],
    sections,keys:selected.detailSections.map(r=>r.key),markers,
    series:w.resolutionTimeline.flatMap(r=>r.timelineMarkers.map(m=>[r.eventId,m.key,m.status])),
    panels,counts,metrics:metrics.getAttribute('data-v320-resolution-search-metrics'),
    totals:[summary.matchedQueueCount,summary.readyForApprovalCount,summary.blockedActionCount,
      summary.sourceRecheckCount,summary.reviewRequiredCount]};
}

// 식별자, 담당자, 경로 등 화면 원문은 내보내지 않는다. 전후로 같은 독립 필드를 비교한다.
export function resolutionDigests(sample){
  const scrub=v=>typeof v==='string'?mutationTextDigest(v):Array.isArray(v)?v.map(scrub):
    v && typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,scrub(x)])):v;
  return scrub(sample);
}

export function verifyResolutionDisplay(caseId,sample){
  const hash=mutationTextDigest;
  const key=s=>/^[0-9a-f]{64}$/.test(s);
  assert(sample?.state===hash('ready') && sample.reviewError===false &&
    sample.schema===hash('media-server.ops.v320-unified-events-workspace.v1'),'missing incident screen response');
  const {records,api,rows,cards,selected,detail,sections,keys,markers,series,panels,counts,metrics,totals}=sample;
  assert.deepEqual(records,api,'different screen review rows');
  assert(rows.length===1 && records.length===1,'wrong resolution rows');
  assert.deepEqual(selected,rows[0],'wrong resolution selection');
  assert.deepEqual(cards,rows.map(([id,source,queue,status,reason,caption],i)=>{
    const record=records.filter(row=>row[0]===id);
    assert([id,source,queue,status,reason,caption].every(key) && record.length===1,'unknown resolution owner');
    assert.deepEqual(record[0],[id,status,reason],'unrelated resolution review');
    return [id,id,i===0,status,reason,caption,queue,status,reason];
  }),'wrong visible resolution queue');
  const [id,source,queue,status,reason]=selected;
  const fixture=registeredExactCase(caseId).workflow.setup.find(r=>r.kind==='seed-reviewed-state');
  assert(fixture?.fixtureId && id===hash(fixture.fixtureId) && source===hash('9001') &&
    queue===hash('needs-resolution') && status===hash('open') && reason===hash('unreviewed'),'wrong seeded resolution');
  assert.equal(selected[5],hash(fixture.fixtureId+' · 9001'),'wrong incident caption');
  const search=sample.search;
  assert(search.schema===hash('media-server.ops.v320-resolution-search-metrics.v1') &&
    search.applied===false && search.archived===false && search.limit===hash('25') &&
    search.forbidden.length===9 && search.forbidden.every(v=>v===false),'resolution side effect or wrong query');
  assert.deepEqual(search.filters,[[hash('includeArchives'),hash('false')],[hash('limit'),search.limit]],'wrong active filters');
  assert.deepEqual(search.saved.map(([k])=>k),['open-resolution','ready-for-approval','source-recheck',
    'review-required'].map(hash),'wrong saved views');
  assert.deepEqual(search.saved.map(([,v])=>v),['Open resolutions','Ready for approval','Source recheck',
    'Review required'].map(hash),'wrong saved view labels');
  assert.deepEqual(search.displayed,search.saved,'wrong visible saved views');
  // 한 건의 미검토·소스 재확인 사건은 승인 준비 보기에 포함되지 않는다.
  assert.deepEqual(search.matched,['open-resolution','source-recheck','review-required'].map(hash),'wrong saved view membership');
  assert.deepEqual(search.visibleMatches,search.matched.map(key=>[key,key]),'wrong visible match chips');
  assert.deepEqual(detail,[id,id,id],'wrong visible detail');
  assert.deepEqual(keys,detailKeys.map(hash),'missing detail fields');
  assert.deepEqual(sections,keys,'wrong displayed sections');
  assert.deepEqual(series.map(r=>r[1]),timelineKeys.map(hash),'missing timeline changes');
  assert(series.every(([owner,,value])=>owner===id && key(value)) && series[2][2]===status,'wrong timeline owner');
  assert.deepEqual(markers,series,'wrong rendered timeline');
  // 단일 미검토 사건에는 영상 증거와 구독자가 없다. 상태값 자체가 등록 입력과 맞아야 한다.
  assert.deepEqual(series.map(r=>r[2]),['recorded','new','open','low','offline','uncertain',
    'triage-lane','needs-evidence-bundle'].map(hash),'wrong seeded timeline');
  const names=['evidence-quality','source-reliability-context','ai-review-quality-context','operator-resolution-flow'];
  assert.equal(panels.length,names.length,'missing resolution grid');
  panels.forEach((p,i)=>{
    assert(p.id===id && p.schema===hash('media-server.ops.v320-'+names[i]+'.v1') && p.rendered===p.schema &&
      p.fields.length===(i===3?1:3) && p.fields.every(key),'wrong detail panel');
    assert.deepEqual(p.values,p.fields,'wrong displayed incident values');
  });
  for(const p of panels.slice(0,2))assert(key(p.hint) && p.hint===p.caption,'wrong visible incident hint');
  assert.deepEqual(panels[0].fields,['missing','low','missing'].map(hash),'wrong event evidence');
  assert.equal(panels[0].hint,hash('no event evidence reference is available'),'wrong replay hint');
  assert.deepEqual(panels[1].fields,['offline','offline:no-subscriber','/ops/api/source-health'].map(hash),
    'wrong incident source');
  assert.equal(panels[1].hint,hash('run source health recheck and inspect /ops/sources before final closure'),
    'wrong incident recheck hint');
  assert.deepEqual(panels[2].fields,['evidence-uncertain','low-evidence-confidence','uncertain'].map(hash),'wrong quality');
  const flow=panels[3];
  assert(flow.fields[0]===hash('operator-triage') && flow.actions===hash('close available · reopen locked') &&
    flow.required===hash('required') && flow.note===false && flow.noteDisplay===hash('missing'),'wrong resolution controls');
  assert.deepEqual(flow.audit,['event-review-update','incident-action-update','resolution-state-update',
    'operator-resolution-flow-update'].map(hash),'wrong resolution audit');
  assert.deepEqual(flow.chips,flow.audit.map(v=>[v,v]),'wrong displayed audit trail');
  assert.equal(metrics,id,'wrong metrics owner');
  assert.deepEqual(totals,[1,0,1,1,1],'wrong summary totals');
  assert.deepEqual(counts,['matchedQueueCount','readyForApprovalCount','blockedActionCount','sourceRecheckCount',
    'reviewRequiredCount'].map((name,i)=>[hash(name),hash(String(totals[i]))]),'wrong visible resolution counts');
}


function verifyScreen(id,oracle){
  assert(oracle && oracle.caseId===id && oracle.responses.length && oracle.dom.length,'missing exact response or screen');
  const {dom: contracts,route}=exactRuntimeOracleFor(id);
  const screenRoute=/^\/(?:ops|client)\/api(?:\/|$)/.test(route)?registeredExactCase(id).screenRoute:route;
  const pathname=new URL(screenRoute,'http://runtime.invalid').pathname;
  assert.equal(oracle.dom.length,contracts.length,'missing or repeated exact DOM observation');
  for(const r of oracle.responses){
    assert(Array.isArray(r.fields) && r.responseValues && r.sampleCount>0 && r.sampleCount===r.sampleDigests.length);
    assert(Number.isInteger(r.status) && r.method && r.urlPath && /^[0-9a-f]{64}$/.test(r.bodyDigest));
    for(const field of r.fields)assert(field.path && field.count===field.selected.length && typeof field.truncated==='boolean');
    const body=r.measurement;
    if(body.type==='text')assert(Number.isSafeInteger(body.length) && body.length>=0 && Array.isArray(body.pageIds));
    else assert(body.type==='json' && body.fields.length===Math.min(384,body.total) &&
      body.truncated===(body.total>body.fields.length));
  }
  for(const [index,d] of oracle.dom.entries()){
    const contract=contracts[index];
    verifyDomOwner(id,contract,d);
    if(resolutionScreens.has(id))verifyResolutionDisplay(id,d.resolution);
    const screen=d.screen;
    assert(d.responseCount===oracle.responses.length && Array.isArray(d.displayed) && Array.isArray(d.terms));
    assert(d.displayed.every(v=>typeof v.value==='string' && typeof v.present==='boolean'));
    assert(screen.path===pathname && screen.count===d.count && screen.visible===d.visibleCount &&
      screen.visible<=screen.count && Number.isSafeInteger(screen.textLength) && screen.textLength>=0);
    assert(screen.geometry.length===Math.min(screen.count,20) && screen.geometry.every(box=>
      box.bounds.length===4 && box.bounds.every(Number.isFinite) && box.foreground && box.background));
    assert(Array.isArray(screen.controls) && screen.controls.every(control=>control.kind && typeof control.disabled==='boolean'));
    assert.deepEqual(screen.textChecks,{
      required:(contract.requiredTextTokens??[]).map(()=>true),
      forbidden:(contract.forbiddenTextTokens??[]).map(()=>false),
      sensitive:(contract.forbiddenMaterialTokens??[]).map(()=>false),
    },'registered exact DOM text checks missing or failed');
  }
}

// 한 역할·경로 표본은 한 번만 전송한다. 후보가 요구하는 역할을 매번 현행 정의에서 찾는다.
const clientScopes=new Set(['SRC-025','SRC-026','SRC-030','CLIENT-006','CLIENT-007']);
export function gateTargets(definition) {
  const {id,uiCases}=definition;
  const group=gateWindows.get(id);
  assert(group,'unregistered gate owner');
  // 실제 화면·비할당 View와 세션 동작은 해당 공식 UI가 담당한다. 여기서는 별도 두 View와 권한을 대조한다.
  if(group==='clientLive'){
    assert(uiCases.length===1 && uiCases[0].role==='viewer' && uiCases[0].route==='/client/live',
      'wrong live viewer registration');
    return [['viewer','/auth/whoami'],['viewer','/client/api/views'],['viewer','/ops/api/users']];
  }
  const actions=uiCases.length?uiCases:[{role:'operator',route:'/ops/events'}];
  const targets=[];
  for(const {role,route} of actions){
    const api={
      '/ops/rules':'/ops/api/rules/catalog','/ops/events':'/ops/api/events/reviews',
      '/ops/users':'/ops/api/users','/ops/sources':'/ops/api/sources','/ops/vlm':'/ops/api/vlm/profiles',
      '/ops/dashboard':'/ops/api/runtime/status','/client/dashboard':'/client/api/views',
      '/client/events':'/client/api/views','/ops':'/ops/api/runtime/status','/ops/home':'/ops/api/runtime/status',
    }[route]??'/auth/whoami';
    targets.push([role,route],[role,api],[role,'/auth/whoami']);
    if(api.startsWith('/ops/api/'))targets.push(['viewer',api]);
    if(group==='rules')targets.push(['operator','/lab/analysis/rules'],['operator','/lab/analysis/va-rules'],
      ['operator','/lab/analysis/profiles'],['viewer','/lab/analysis/rules']);
    if(group==='auth')targets.push(['anonymous','/'],['anonymous','/auth/whoami'],['viewer','/ops/api/users']);
    if(group==='delivery')targets.push(['admin','/lab/analysis/event-post/status']);
  }
  if(incidentViews.has(id))targets.push(['operator','/auth/whoami'],['operator','/ops/api/events/reviews'],
    ['viewer','/auth/whoami'],['viewer','/ops/api/events/reviews']);
  if(models[id])targets.push(['operator',models[id]],['viewer',models[id]]);
  if(clientScopes.has(id) || ['OPS-098','SAFE-190','CLIENT-034','CLIENT-037'].includes(id)){
    targets.push(['viewer','/client/api/views/1/events'],['viewer','/client/api/views/1/dashboard']);
  }
  if(id==='SAFE-097'){
    for(const role of ['anonymous','viewer','integrator']){
      targets.push([role,'/auth/whoami'],[role,'/client/api/views/1/events/search']);
    }
  }
  return [...new Map(targets.map(row=>[row.join(' '),row])).values()];
}

// 개별 제품 모델을 직접 고른다. 공통 페이지가 성공해도 대상 항목과 실제 제한값이 없으면 부족하다.
const incidentModels={
  'LAB-066':['incidentBrief','briefs'],'LAB-067':['similarIncidents','groups'],
  'LAB-074':['incidentTriageBoard','cards'],'LAB-075':['incidentDecisionScorecard','scorecards'],
  'LAB-076':['operationalActionPack','items'],'LAB-077':['ruleWhatIfPreview','items'],
  'LAB-078':['operatorOutcomeMemory','items'],'SAFE-103':['unifiedResolutionWorkspace','resolutionQueue'],
  'SAFE-044':['memorySearch','hits'],
};
export function verifyGateModel(id,rows){
  const find=(role,route)=>rows.find(r=>r.route===route && r.role===role);
  if(clientScopes.has(id)){
    for(const api of ['dashboard','events']){
      const body=find('viewer','/client/api/views/1/'+api).data.selected;
      assert(body.ok===true && body.view?.viewId==='1' && body.view.sourceId==='1' &&
        body.view.showDashboard===true && body.view.showEvents===true &&
        (api==='events'?body.events?.provided===true:typeof body.health?.live==='boolean'),
      'wrong assigned view readback: '+api);
    }
  }
  if(gateWindows.get(id)==='clientLive'){
    const list=find('viewer','/client/api/views').data.selected;
    assert(list.status==='clientViews' && Array.isArray(list.views),'missing viewer catalog');
    const actual=list.views.map(view=>[view.viewId,view.sourceId,view.defaultRuleId??'',
      view.allowedRuleIds,view.allowedOverlayModes,view.showMetadataSummary,view.maxTiles]);
    assert.deepEqual(actual.sort(([a],[b])=>a.localeCompare(b)),[
      ['1','1','12',['12','13'],['raw','va-overlay'],true,2],['2','2','',[],['raw','va-overlay'],true,2],
    ],'viewer scope or media options differ from fixture');
  }
  const reviews=find('operator','/ops/api/events/reviews');
  if(id in incidentModels){
    const [name,field]=incidentModels[id];
    const item=reviews.models[name].selected;
    assert(item.schema?.startsWith('media-server.ops.') && Array.isArray(item[field]));
    if(id==='SAFE-044')assert(item.documentCount>0 && item.modelProviderDependency===false &&
      item.viewerClientExposureAdded===false);
    else assert(item[field].length && item[field][0] && !item[field][0].excluded,'missing '+name);
    if(id==='LAB-067'){
      assert(item.deterministicScoring && !item.modelProviderDependency && item.groupCount===item.groups.length);
      assert(item.groups.length<=8 && item.groups.some(group=>group.related.length));
      for(const group of item.groups){
        assert(group.baseEventId && group.related.length>0 && group.related.length<=4 && new Set(group.related.map(r=>r.eventId)).size===group.related.length);
        for(const [index,entry] of group.related.entries()){
          assert(entry.eventId && entry.eventId!==group.baseEventId && Number.isInteger(entry.score) && entry.score>=35 &&
            entry.explanationTerms.length && (!index || entry.score<=group.related[index-1].score));
          checkSimilarity(entry);
          if(index && entry.score===group.related[index-1].score)assert(group.related[index-1].eventId<entry.eventId);
        }
      }
    }
    if(id==='SAFE-103')assert(item.opsOnly && item.viewerClientExposureAdded===false && item.eventPostPayloadChanged===false);
    if(id==='LAB-066')assert(item.defaultVlmEnrichmentEnabled===false && item.viewerClientExposureAdded===false);
    if(['LAB-074','LAB-075','LAB-076','LAB-077','LAB-078'].includes(id)){
      assert(item.contract.opsOnly===true && item.contract.runtimeVlmCallPerformed===false &&
        item.contract.cloudProviderApiCalled===false && item.contract.viewerClientExposureAdded===false);
      if(id==='LAB-076')assert.equal(item.contract.externalDeliveryPerformed,false);
      if(id==='LAB-077')assert(item.contract.manualSaveRequired && item.contract.ruleRegistryWritePerformed===false);
      if(id==='LAB-078')assert.equal(item.contract.operatorOutcomeMemoryPersistentWrite,false);
    }
  }
  if(['LAB-060','LAB-070','SAFE-030'].includes(id)){
    assert(reviews.models.actions.length && reviews.models.actions.every(row=>row.eventId && row.suggestion?.eventId===row.eventId &&
      row.suggestion.schema==='media-server.ops.incident-rule-suggestion-review.v1' && row.suggestion.observationQueryOk &&
      row.review.eventRecordPresent===true));
  }
  if(models[id]){
    const model=find('operator',models[id]).data.selected;
    if(id==='SAFE-035')assert(Array.isArray(model.profiles));
    else if(id==='LAB-060')assert(model.sourceCandidateReport);
    else {
      assert(model.ok && model.schema?.startsWith('media-server.ops.'));
      const flags={'CLIENT-034':'viewerSafeClientNoticePreview','CLIENT-037':'viewerSafeClientNoticeBySiteViewGroup',
        'EVT-076':'defaultOff'};
      if(flags[id])assert.equal(model[flags[id]],true);
      if(id==='SAFE-116')assert(Array.isArray(model.reliabilityTimeline));
      if(id==='SAFE-190')assert.equal(model.clientNoticeDraftQueue.contractOnly,true);
    }
  }
  if(['OPS-098','SAFE-190','CLIENT-034','CLIENT-037'].includes(id)){
    const key=id==='OPS-098'?'maintenanceDigest':id==='SAFE-190'?'clientActionNoticePreview':'clientOperationsNotice';
    const item=find('viewer','/client/api/views/1/events').models[key].selected;
    assert(item.viewerSafe && item.schema?.startsWith('media-server.client.'));
    if(id==='SAFE-190')assert(item.previewOnly && item.actionExecutionPerformed===false && item.clientNoticeSent===false);
  }
  if(id==='SAFE-097'){
    const search=find('integrator','/client/api/views/1/events/search').data.selected;
    assert(search.schema==='media-server.integrator.scoped-event-search.v1' && search.integratorOnly && search.publishedViewScoped);
  }
}

// HTML에서 해당 VA 제어만 고른다. script 문자열·다른 편집기·숨긴 부모는 입력 자체의 형식을 대신하지 않는다.
export function generatedIdFields(html){
  const page=html.replace(/<!--[^]*?-->|<script\b[^>]*>[^]*?<\/script>/gi,'');
  const tags=page.match(/<(?:input|span)\b[^>]*>/gi)??[];
  const find=id=>tags.filter(tag=>new RegExp('\\sid=["\']'+id+'["\']').test(tag));
  const fields=find('opsVaRuleIdInput'),displays=find('opsVaRuleIdDisplay');
  return {count:fields.length,labels:displays.length,hidden:/^<input\b[^>]*\stype=["']hidden["']/i.test(fields[0]),
    generated:/^<span\b[^>]*\sdata-generated-id=["']va-rule["']/i.test(displays[0])};
}

export function readGateWindow(rows,definition) {
  const targets=gateTargets(definition);
  const samples=targets.map(([role,route])=>{
    const found=rows.filter(r=>r.role===role && r.route===route);
    assert.equal(found.length,1,'missing or repeated gate response '+role+' '+route);
    const [r]=found;
    assert(r.method==='GET' && Number.isInteger(r.status) && r.status>=200 && r.status<500 &&
      /^[a-f0-9]{64}$/.test(r.sha256) && Number.isSafeInteger(r.bytes) && r.bytes>=0 && r.exposed===false,
      'invalid role readback');
    if(route==='/auth/whoami'){
      assert.equal(r.status,role==='anonymous'?401:200);
      assert.equal(r.data.selected.authenticated,role!=='anonymous');
      if(role!=='anonymous')assert.equal(r.data.selected.role,role);
    }
    if(route.startsWith('/ops/api/') || route.startsWith('/lab/') || route.startsWith('/client/api/')){
      const forbidden=role==='viewer' && (!route.startsWith('/client/') || route.endsWith('/search'));
      assert.equal(r.status,role==='anonymous'?401:forbidden?403:200,role+' '+route);
      assert(r.type==='application/json' && r.bytes>0 && r.data.selected && typeof r.data.selected==='object');
      if(route==='/ops/api/events/reviews' && role==='operator'){
        assert(Array.isArray(r.models.records.selected) && r.models.records.selected.length>0,'no owned incident rows');
      }
    }else if(route!=='/auth/whoami'){
      assert(r.status===200 && r.bytes>0 || r.status===302 && r.location ||
        (role==='anonymous' || route==='/password/change') && [401,403,404].includes(r.status),
        'unexpected page outcome '+role+' '+route);
    }
    return r;
  });
  if(definition.uiCases?.some(c=>c.observation?.kind==='generated-id')){
    const page=samples.find(row=>row.role==='operator' && row.route==='/ops/rules');
    assert.equal(page?.status,200);
    assert.deepEqual(page.generatedId,{count:1,labels:1,hidden:true,generated:true});
  }
  if(incidentViews.has(definition.id))
    verifyIncidentView(definition.id,samples.find(r=>r.role==='operator' && r.route==='/ops/api/events/reviews'));
  if(clientScopes.has(definition.id) || ['model','clientLive'].includes(gateWindows.get(definition.id)))verifyGateModel(definition.id,samples);
  return samples;
}

const ruleResponseKey = {
  'rule-va-save': 'vaRule',
  'rule-event-save': 'rule',
  'rule-profile-save': 'profile',
};

const ruleDisplayFields={
  'rule-va-save':{
    action:'view-va', row:'#opsVaRuleRows', badge:'.table-identity-id',
    fields:{
      '#opsVaRuleProfileSelect':'analysis.profileId',
      '#opsVaRuleTemplateSeedSelect':'templateStart.ruleId',
      '#opsVaRuleGeometryPointsInput':'event.region.points',
    },
  },
  'rule-event-save':{
    action:'view-event-template', row:'#opsEventRuleRows', badge:'.table-identity-template',
    fields:{'#opsEventRuleModeSelect':'mode','#opsEventRuleTypeSelect':'type'},
  },
  'rule-profile-save':{
    action:'view-profile', row:'#opsProfileRows', badge:'.table-identity-profile',
    fields:{
      '#opsProfileDetectorSelect':'detector','#opsProfileFpsInput':'fps','#opsProfileQueueInput':'maxQueue',
      '#opsProfileConfidenceInput':'confidence','#opsProfileNmsInput':'nms',
      '#opsProfileInputWidthInput':'inputWidth','#opsProfileInputHeightInput':'inputHeight',
    },
  },
};

// 기존 원본에서 화면 관측이 부족했던 저장 사례는 실제 목록과 저장 후 상세를 읽는다.
const savedRuleDisplayOwners=new Set(['RULE-004','RULE-005','RULE-008','RULE-011','RULE-012','RULE-016','RULE-018','RULE-022','RULE-074']);
export function ruleSavedDisplayPlan(id,adapter){
  if(!savedRuleDisplayOwners.has(id))return null;
  const plan=ruleDisplayFields[adapter];
  assert(plan,'missing registered Rule display adapter');
  if(id==='RULE-008')return {...plan,fields:{...plan.fields,'#opsVaRuleEnabledInput':'enabled'}};
  if(id==='RULE-074')return {...plan,fields:{...plan.fields,'#opsEventRuleLineDirectionSelect':'scenario.allowedDirection'}};
  return plan;
}

export function verifyRuleSavedDisplay(id,adapter,fixtureId,readback,display){
  const plan=ruleSavedDisplayPlan(id,adapter);
  if(!plan)return;
  assert(display?.detail?.visible && display.detail.id===fixtureId &&
    display.detail.viewMode && display.detail.saveComplete,'missing saved Rule detail or wrong identity');
  assert.deepEqual(display.list,{id:fixtureId,count:1,visible:true},'missing saved Rule list row or wrong identity');
  const expected={};
  for(const [selector,path] of Object.entries(plan.fields)){
    let value;
    if(path==='mode')value=readback.scenario?'scenario':'event';
    else if(path==='type')value=readback.scenario?.type??readback.event?.type;
    else value=path.split('.').reduce((obj,key)=>obj?.[key],readback);
    if(path==='event.region.points'){
      assert(Array.isArray(value) && value.length>=2 && value.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)),
        'missing saved Rule geometry coordinates');
      value=value.map(p=>p.x+','+p.y).join('\n');
    }
    if(path==='enabled')assert.equal(value,false,'saved VA rule still enabled or missing');
    else assert(typeof value==='string'||Number.isFinite(value),'missing authoritative saved Rule field '+path);
    expected[selector]=String(value);
  }
  assert.deepEqual(display.fields,expected,'saved Rule screen differs from authoritative fields');
}

// 등록된 폼 필드와 저장 API의 wire 표현을 주 조작과 재판독에서 함께 사용한다.
export function registeredRuleForm(adapter, input, {formDefaults = true} = {}) {
  const control = (selector, value, path, kind = 'fill') => ({selector, value, path, kind});
  if (adapter === 'rule-va-save') {
    return [
      control('#opsVaRuleProfileSelect',input.profileId,'analysis.profileId','select'),
      control('#opsVaRuleGeometryPointsInput',input.polygon,'event.region.points'),
      control('#opsVaRuleTrackerSelect',input.tracker,'analysis.trackingPolicy.tracker','select'),
      control('#opsVaRuleReidSelect',input.reid,'analysis.trackingPolicy.reid','select'),
    ].filter(row=>row.value!==undefined);
  }
  if (adapter === 'rule-profile-save') {
    const fields = [
      ['DetectorSelect',input.detector,'detector','select'],
      ['ConfidenceInput',input.minConfidence??(formDefaults?0.66:undefined),'confidence'],
      ['FpsInput',input.fps,'fps'], ['QueueInput',input.maxQueue,'maxQueue'],
      ['NmsInput',input.nms,'nms'], ['InputWidthInput',input.inputWidth,'inputWidth'],
      ['InputHeightInput',input.inputHeight,'inputHeight'],
    ];
    return fields.filter(([,value])=>value!==undefined)
      .map(([suffix,value,path,kind])=>control('#opsProfile'+suffix,value,path,kind));
  }
  // 템플릿 수정은 기존 presence에서 유형과 조건을 함께 바꾼다. 신규 작성과
  // 명시된 시나리오 입력은 분리하고, 선택과 wire 판독이 같은 기본값을 쓴다.
  if(adapter==='rule-event-save' && input.operation==='update' && input.eventType===undefined){
    input={...input,eventMode:'scenario',eventType:'intrusion-dwell',preset:'default',
      restrictedZoneIds:['rule-'+input.id+'-zone']};
  }
  const scenario = input.eventMode === 'scenario';
  const afterLine = input.eventType === 'intrusion-after-line-crossing';
  const fields = [
    ['ModeSelect',input.eventMode,null,'select'],
    ['TypeSelect',input.eventType,scenario?'scenario.type':'event.type','select'],
    ['PresetSelect',input.preset,'scenario.presetId','select'],
    [afterLine?'TriggerDirectionSelect':'LineDirectionSelect',input.direction,
      afterLine?'scenario.triggerLine.direction':
        input.eventType==='wrong-direction'?'scenario.allowedDirection':'event.region.direction','select'],
    ['ReEntryModeSelect',input.reEntryMode,'scenario.reEntryMode','select'],
    ['LoiteringGroundPlaneToggle',input.groundPlane,'scenario.useGroundPlaneMovementRadius','check'],
    ['ConfidenceInput',input.minConfidence,'event.minConfidence'],
    ['CandidateInput',input.candidateTimeMs,'scenario.candidateTimeMs'],
    ['DwellInput',input.dwellTimeMs,input.eventType==='loitering'?'scenario.minDwellTimeMs':'scenario.dwellTimeMs'],
    ['CooldownInput',input.cooldownMs,'scenario.cooldownMs'],
    ['RestrictedZonesInput',input.restrictedZoneIds,'scenario.restrictedZoneIds'],
    ['ReEntryZonesInput',input.reEntryZoneIds,'scenario.reEntryZoneIds'],
    ['ReEntryWindowInput',input.reEntryWindowMs,'scenario.reEntryWindowMs'],
    ['TargetZonesInput',input.targetZoneIds,'scenario.targetZoneIds'],
    ['LineDelayInput',input.lineDelayMs,'scenario.maxDelayAfterCrossingMs'],
    ['LoiteringRadiusInput',input.loiteringRadius,'scenario.maxMovementRadius'],
    ['LoiteringPointsInput',input.loiteringPoints,'scenario.minTrajectoryPoints'],
    ['ZoneThresholdInput',input.zoneThreshold,'scenario.occupancyThreshold'],
    ['ZoneDwellInput',input.zoneDwellMs,'scenario.minDwellTimeMs'],
  ];
  return fields.filter(([,value])=>value!==undefined)
    .map(([suffix,value,path,kind])=>control('#opsEventRule'+suffix,value,path,kind));
}

function fieldAt(record, path) {
  return path.split('.').reduce((value,key)=>value?.[key],record);
}

export function assertRegisteredRuleFields(adapter, input, record, context, options) {
  for (const {path,value} of registeredRuleForm(adapter,input,options)) {
    if (!path) continue;
    let actual=fieldAt(record,path);
    if (path==='event.region.points') {
      actual=actual?.map(point=>Array.isArray(point)?point:[point.x,point.y]);
    } else if (path==='confidence') {
      actual??=record?.minConfidence;
    }
    assert.deepEqual(actual,value,context+' differs at '+path);
  }
  if (input.trackingClasses) {
    assert.deepEqual(record?.trackingClasses?.slice().sort(),input.trackingClasses.slice().sort(),
      context+' differs at trackingClasses');
  }
}

function verifyRuleSave(item, adapter, input, mutation, row, fixtureId) {
  const {values,selection}=mutation;
  const request=row.request.selected;
  const response=row.response.selected?.[ruleResponseKey[adapter]];
  const readback=values.readback.selected;
  assert([request,response,readback].every(record=>record?.id===fixtureId),
    'rule save request, response or readback refers to another fixture');
  assert(Array.isArray(values.controls),'missing submitted rule controls');
  const controls=new Map(values.controls.map(control=>[control.selector,control.observed]));
  assert.equal(controls.size,values.controls.length,'duplicate submitted rule control');
  const fixed=registeredRuleForm(adapter,input);
  if(adapter==='rule-event-save' && input.operation==='update'){
    const baseline=values.before.selected;
    assert(baseline?.id===fixtureId && baseline.event?.type==='presence' && !baseline.scenario,
      'event template update has no original presence condition');
    const type=fixed.find(row=>row.path==='scenario.type')?.value;
    assert(type && fixed.some(row=>row.path==='scenario.restrictedZoneIds') &&
      [request,response,readback].every(record=>record.event?.type===type && record.scenario?.enabled===true),
    'missing event template type or condition transition');
  }
  for(const {selector,value,path} of fixed){
    const observed=controls.get(selector);
    const expected=path==='event.region.points'?value.map(pair=>pair.join(',')).join('\n'):
      Array.isArray(value)?value.join(', '):typeof value==='boolean'?value:String(value);
    assert.equal(observed,expected,'submitted rule control differs from registration: '+selector);
  }
  if(adapter==='rule-va-save'){
    const required=['#opsVaRuleNameInput','#opsVaRuleChannelSelect','#opsVaRuleProfileSelect','#opsVaRuleTemplateSeedSelect'];
    for(const selector of required)assert(controls.get(selector),'missing VA rule control: '+selector);
    assert.equal(controls.get('#opsVaRuleNameInput'),'REVIEW4 '+item.caseId);
    const allowed=new Set([...required,...fixed.map(row=>row.selector),'#opsVaRuleGeometryPointsInput']);
    if(item.caseId==='RULE-008'){
      const selector='#opsVaRuleEnabledInput';
      allowed.add(selector);
      assert.equal(controls.get(selector),'false','inactive VA control was not selected');
      assert.equal(values.before.selected.enabled,true,'VA rule is not active at entry');
      for(const record of [request,response,readback])
        assert.equal(record.enabled,false,'VA rule did not persist explicit inactive state');
    }
    assert([...controls.keys()].every(key=>allowed.has(key)),'unregistered VA rule control');
    for(const record of [request,response,readback]){
      assert.equal(record.analysis?.profileId,controls.get('#opsVaRuleProfileSelect'),'VA rule profile differs');
      assert.equal(record.templateStart?.ruleId,controls.get('#opsVaRuleTemplateSeedSelect'),'VA rule template differs');
    }
    assert(selection?.sourceId===controls.get('#opsVaRuleChannelSelect') && selection.source?.locatorSha256,
      'VA rule channel differs from the fresh source registry');
    const name=mutationTextDigest(controls.get('#opsVaRuleNameInput'));
    for(const artifact of [row.request,row.response,values.readback]){
      assert.deepEqual(artifact.witness,{name,source:selection.source},'VA rule name or source differs from selection');
    }
  }else {
    const prefix=adapter==='rule-event-save'?'opsEventRule':'opsProfile';
    const selector=new RegExp('^#'+prefix+'ClassChecks input\\[type="checkbox"\\]\\[value="([a-z][a-z0-9-]*)"\\]$');
    const fixedSelectors=new Set(fixed.map(row=>row.selector));
    const classes=[...controls].flatMap(([key,selected])=>{
      if(fixedSelectors.has(key))return [];
      const match=selector.exec(key);
      assert(match && typeof selected==='boolean','unregistered rule category control');
      return selected?[match[1]]:[];
    });
    assert(classes.length,'missing selected rule classes');
    for(const record of [request,response,readback]){
      const observed=adapter==='rule-event-save'?record.analysis?.classes:record.trackingClasses;
      assert.deepEqual(observed?.slice().sort(),classes.slice().sort(),'rule classes differ from controls');
    }
  }
  for(const [name,record] of Object.entries({request,response,readback})){
    assertRegisteredRuleFields(adapter,input,record,item.caseId+' '+name);
  }
  if(item.caseId==='RULE-012'){
    const shape=input.polygon.map(pair=>pair.join(',')).join('\n');
    assert.deepEqual(mutation.inputRecovery,{before:shape,cleared:'',restored:shape},'missing polygon clear and restore');
  }
  if(item.caseId==='RULE-074'){
    const direction=(allowed,reason)=>({id:fixtureId,type:'wrong-direction',allowed,direction:allowed,reason});
    assert(['forward','reverse'].includes(input.direction),'invalid direction seed');
    assert.deepEqual(mutation.inputRecovery,{before:input.direction,
      invalid:direction('any','역방향 이동은 allowed direction을 forward 또는 reverse로 선택해야 합니다.'),
      restored:direction(input.direction,null)},'missing wrong-direction rejection or restoration');
  }
  if(item.caseId==='RULE-018'){
    assert([request,response,readback].every(r=>r.ruleKind==='scenario' && r.scenario?.type==='intrusion-dwell' && r.scenario.enabled===true &&
      r.scenario.presetId==='default'),'missing new scenario template');
  }
  verifyRuleSavedDisplay(item.caseId,adapter,fixtureId,readback,mutation.rendered);
}

// 허용 목록과 기본 규칙은 각각 없어져야 한다. 조회 실패나 비활성 View는 삭제 효과가 아니다.
export function ruleViewBinding(view){
  const {viewId,sourceId,allowedRuleIds,defaultRuleId,enabled,allowedOverlayModes}=view;
  return {viewId,sourceId,allowedRuleIds,defaultRuleId,enabled,mode:allowedOverlayModes?.includes('va-rule')};
}

function verifyRuleDetach(mutation,writes,id) {
  const {before,after,denial,returned}=mutation.detachment;
  const expected={viewId:id,sourceId:id,allowedRuleIds:[],defaultRuleId:'',enabled:true,mode:true};
  assert.deepEqual(before,{...expected,allowedRuleIds:[id],defaultRuleId:id},'missing original VA reference');
  const put=writes[1];
  assert(put.method==='PUT' && put.path==='/ops/api/views/'+id && put.status===200,'wrong VA view update');
  for(const row of [put.request.witness,put.response.witness,after,returned])
    assert.deepEqual(row,expected,'VA reference retained or view changed');
  assert.deepEqual(denial,{role:'viewer',viewId:id,ruleId:id,overlayMode:'va-rule',status:400,
    reason:'allowed vaRule is required for va-rule mode',created:false},'missing deleted rule session denial');
}

function verifyOtherMutation(item, adapter, input, mutation, writes, primary, fixtureId) {
  const {values,selection}=mutation;
  const submitted=primary.request.witness;
  const saved=primary.response.witness;
  const readback=values?.readback?.witness;
  const id=mutationTextDigest(fixtureId);
  if(adapter==='auth-user-create'||adapter==='auth-user-update'){
    const creating=adapter==='auth-user-create';
    const name=mutationTextDigest(input.displayName+(creating?'':' updated'));
    const identity={username:id,displayName:name};
    const previous=values.before.witness;
    const role=creating?'viewer':editedFixtureAccount.role;
    const scopes=creating?fixtureViewerScopes(selection?.viewId).sort():editedFixtureAccount.scopes;
    const enabled=creating||editedFixtureAccount.enabled;
    if(creating)assert.equal(values.before.selected,null,'account creation baseline differs');
    else {
      assert(previous?.username===id && previous.role==='viewer' && previous.enabled===true,
        'account edit must start from the enabled fixture viewer');
      const view=previous.scopes.find(scope=>scope.startsWith('view:read:'))?.split(':').at(-1);
      assert.deepEqual(previous.scopes,fixtureViewerScopes(view).sort(),'account edit baseline scopes differ');
      assert.equal(previous.scopeCount,previous.scopes.length,'unexpected fixture viewer scope');
    }
    assert.deepEqual(selection,creating?{...identity,role,viewId:submitted?.viewId}:{...identity,role,scopes,enabled},
      'observed account form selection differs');
    for(const stage of [submitted,saved,readback]){
      assert(stage?.username===id && stage.displayName===name && stage.role===role &&
        stage.enabled===enabled && stage.scopeCount===scopes.length,
      'account identity, role, enabled state or scope count differs');
      assert.deepEqual(stage.scopes,scopes,'account assignment scopes differ');
    }
  }else if(adapter==='vlm-profile-save'){
    const expected={id,selectedOptionId:mutationTextDigest('local-qwen3-vl-8b')};
    for(const stage of [selection,submitted,saved,readback])assert.deepEqual(stage,expected,'VLM profile selection differs');
    verifyIntegrationMutationSurface(item.caseId,fixtureId,mutation.integrationSurface,
      {...values.readback.selected,selectedOptionId:'local-qwen3-vl-8b'});
  }else if(adapter==='channel-source-view-pair'){
    const [kind,locatorField,locator]=expectedChannelInput(item.caseId,fixtureId,input);
    const source=mutationSourceWitness({kind,[locatorField]:locator});
    const displayName=mutationTextDigest(input.displayName);
    const selectedKind=item.caseId==='SRC-066'?'onvif':kind;
    assert.deepEqual(selection,{sourceId:fixtureId,source,displayName,kind:selectedKind,
      ...(input.zone&&{zone:mutationTextDigest(input.zone)})},'channel form selection differs');
    const all=[...writes.flatMap(write=>[write.request.witness,write.response.witness]),readback];
    const sources=all.flatMap(witness=>witness?.source?[witness.source]:[]);
    const views=all.flatMap(witness=>witness?.view?[witness.view]:[]);
    assert(sources.length===3 && views.length===3,'channel mutation is missing source or view observations');
    for(const row of sources){
      assert(row.sourceId===fixtureId && row.displayName===displayName && row.enabled,'channel source identity differs');
      assert.deepEqual(row.source,source,'channel source locator differs');
      if(input.zone)assert.equal(row.zone,mutationTextDigest(input.zone),'channel source zone differs');
    }
    for(const row of views)assert.deepEqual(row,{sourceId:fixtureId,viewId:fixtureId,displayName,enabled:true},
      'channel view identity or source differs');
  }else if(adapter==='alert-delivery-persist-test'||adapter==='alert-delivery-dry-run'){
    const expected={id,kind:input.deliveryKind,label:mutationTextDigest(input.deliveryLabel),enabled:input.deliveryEnabled};
    const endpoint=mutationTextDigest(input.deliveryEndpoint);
    assert.deepEqual(selection,{...expected,endpoint},'alert delivery form selection differs');
    assert.deepEqual(submitted,{...expected,endpoint},'alert delivery request differs');
    if(adapter==='alert-delivery-persist-test'){
      for(const stage of [saved,readback])assert.deepEqual(stage,{...expected,endpointHidden:true},
        'delivery saved state or endpoint masking differs');
      const test=writes.find(row=>row.path==='/ops/api/alerts/deliveries/test');
      assert.equal(test?.request.witness?.testId,id,'alert test refers to another delivery');
      const attempts=test.response.witness?.attempts;
      assert.equal(attempts?.length,1,'missing or ambiguous fixture attempt response');
      const [attempt]=attempts;
      assert(attempt.owner===id && Number.isSafeInteger(attempt.time) && attempt.time>0 && attempt.delivered &&
        attempt.external===false && attempt.dryRun===false && attempt.eventPostChanged===false && attempt.masked,
      'wrong fixture attempt or side effects');
      assert.deepEqual(mutation.fixtureAttempt,attempt,'independent fixture attempt readback differs');
      verifyIntegrationMutationSurface(item.caseId,fixtureId,mutation.integrationSurface);
    }else assert.deepEqual(saved,{id},'alert dry run response refers to another delivery');
  }else if(mutation.method==='DELETE'){
    assert.deepEqual(values.before.witness,{id},'delete baseline refers to another fixture');
    assert.deepEqual(saved,{id},'delete response refers to another fixture');
    if(adapter==='rule-va-delete')verifyRuleDetach(mutation,writes,fixtureId);
    verifyIntegrationMutationSurface(item.caseId,fixtureId,mutation.integrationSurface);
  }
}

export const retiredUiPaths=Object.freeze(['/lab/rules','/lab/import','/webrtc/test','/missing-product-ui-route']);

// 기본 동작과 별도로 필요한 실제 제어를 등록한다. 구 버전의 주 조작 자체는 보존한다.
// 입력 한계는 제품 폼·저장 거부 계약에서, 정상 값은 등록된 가역 fixture에서 가져온다.
// 삭제·참조 검증과 저장만 확인하는 시나리오는 여기에 포함되지 않는다.
const numberLimits={
  Fps:['분석 FPS',1,1], Queue:['분석 Queue',1,1], Confidence:['Confidence',0,0.01,1], Nms:['NMS',0,0.01,1],
  InputWidth:['입력 해상도',1,1], InputHeight:['입력 해상도',1,1], Candidate:['후보 판단 시간',0,500],
  Dwell:['확정/체류 시간',0,500], ReEntryWindow:['재진입 허용 시간',0,1000], Cooldown:['재알림 대기',0,1000],
  LineDelay:['라인 후 최대 지연',0,1000], LoiteringRadius:['최대 이동 반경',0.01,0.01,1],
  LoiteringPoints:['최소 이동 경로 점수',2,1], ZoneThreshold:['점유 임계값',1,1], ZoneDwell:['최소 점유 체류',0,1000],
};
export function numericRuleFields(id,item=registeredExactCase(id)){
  const target=ruleControls[id];
  if(target?.kind!=='numeric-validation')return [];
  const input=item.workflow.inputs.find(x=>x.kind==='reversible-fixture-record').actualValue;
  const controls=registeredRuleForm(target.adapter,input,{formDefaults:false});
  return target.fields.map(field=>{
    const selector=(target.adapter==='rule-profile-save'?'#opsProfile':'#opsEventRule')+field+'Input';
    const found=controls.filter(c=>c.selector===selector && c.kind==='fill');
    const [label,min,step,max]=numberLimits[field];
    assert(found.length===1 && Number.isFinite(found[0].value) && found[0].value>=min &&
      (max===undefined || found[0].value<=max),'missing or invalid registered numeric value '+selector);
    return {selector,original:String(found[0].value),min:String(min),step:String(step),max:max===undefined?'':String(max),
      label:field==='Dwell' && input.eventType==='loitering'?'최소 체류 시간':label,
      invalid:max!==undefined?['-1','1.01']:['LoiteringPoints','ZoneThreshold'].includes(field)?['-1','2.5']:['-1']};
  });
}

export const ruleControls={
  'RULE-028':{kind:'numeric-validation',adapter:'rule-profile-save',fields:['Fps']},
  'RULE-029':{kind:'numeric-validation',adapter:'rule-profile-save',fields:['Queue']},
  'RULE-030':{kind:'numeric-validation',adapter:'rule-profile-save',fields:['Confidence']},
  'RULE-031':{kind:'numeric-validation',adapter:'rule-profile-save',fields:['Nms']},
  'RULE-032':{kind:'numeric-validation',adapter:'rule-profile-save',fields:['InputWidth','InputHeight']},
  'RULE-067':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Candidate']},
  'RULE-068':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Dwell']},
  'RULE-071':{kind:'numeric-validation',adapter:'rule-event-save',fields:['ReEntryWindow']},
  'RULE-072':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Cooldown']},
  'RULE-075':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Cooldown']},
  'RULE-079':{kind:'numeric-validation',adapter:'rule-event-save',fields:['LineDelay']},
  'RULE-080':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Dwell']},
  'RULE-081':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Cooldown']},
  'RULE-083':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Dwell']},
  'RULE-084':{kind:'numeric-validation',adapter:'rule-event-save',fields:['LoiteringRadius']},
  'RULE-085':{kind:'numeric-validation',adapter:'rule-event-save',fields:['LoiteringPoints']},
  'RULE-086':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Cooldown']},
  'RULE-089':{kind:'numeric-validation',adapter:'rule-event-save',fields:['ZoneThreshold']},
  'RULE-090':{kind:'numeric-validation',adapter:'rule-event-save',fields:['ZoneDwell']},
  'RULE-091':{kind:'numeric-validation',adapter:'rule-event-save',fields:['Cooldown']},
  'RULE-014':{kind:'output-copy',selector:'[data-ops-rule-copy-kind]',kinds:['rtsp','whep','client']},
  'RULE-017':{kind:'generated-id',selector:'#opsVaRuleIdInput',display:'#opsVaRuleIdDisplay'},
  'RULE-020':{kind:'reference-warning',selector:'#opsRulesValidationList',adapter:'rule-event-delete',warning:'missing-template'},
  'RULE-024':{kind:'reference-warning',selector:'#opsRulesValidationList',adapter:'rule-profile-delete',warning:'missing-profile'},
  'RULE-033':{kind:'selection-summary',selector:'#opsProfileClassesSummary',adapter:'rule-profile-save'},
};

export function ruleControlFixture(id,item=registeredExactCase(id)){
  const target=ruleControls[id];
  if(!['output-copy','reference-warning'].includes(target?.kind))return null;
  const suffix=id.slice(-3);
  const fixtureId=item.workflow.inputs.find(input=>input.kind==='reversible-fixture-record')?.actualValue?.id;
  const vaRuleId='98'+suffix;
  const profileId=target.warning==='missing-profile'?fixtureId:'96'+suffix;
  const templateId=target.warning==='missing-template'?fixtureId:'97'+suffix;
  return {vaRuleId,profileId,templateId,sourceId:'93'+suffix,viewId:'94'+suffix};
}

export function ruleReferenceWarning(id,fixture){
  const profile=ruleControls[id].warning==='missing-profile';
  return `채널 분석 설정 ${fixture.vaRuleId}의 ${profile?'프로파일 '+fixture.profileId:'템플릿 '+fixture.templateId}을 찾을 수 없습니다.`;
}

export function requireRuleControl(owner,item){
  const target=ruleControls[owner.id];
  if(!target)return;
  item??=registeredExactCase(owner.id);
  assert.deepEqual(owner.observation,target,owner.id+' missing or wrong registered control');
  assert(item.caseId===owner.id && owner.role===item.accountRole && owner.role==='operator' &&
    owner.route===item.screenRoute && owner.route==='/ops/rules','wrong rule screen or role');
  const action=item.actions.find(a=>a.actionId===item.oracle.primaryActionId);
  assert(action && (action.selector??'직접 UI 컨트롤 없음')===owner.control,'wrong primary action');
  if(target.adapter){
    assert.equal(action.uiLifecycle?.adapter,target.adapter);
    const input=item.workflow.inputs.find(i=>i.kind==='reversible-fixture-record')?.actualValue;
    assert(input?.id && action.uiLifecycle.fixtureBinding.fixtureId===input.id,'unowned rule input');
    if(target.kind==='numeric-validation')numericRuleFields(owner.id,item);
    if(target.kind==='selection-summary')assert(input.trackingClasses?.length,'missing expected categories');
    if(target.kind==='reference-warning'){
      const collection=target.warning==='missing-profile'?'profiles':'rules';
      const path=`/lab/analysis/${collection}/{fixtureId}`;
      assert(input.operation==='delete' && action.endpoint?.method==='DELETE' && action.endpoint.path===path &&
        action.uiLifecycle.fixtureBinding.requestPathTemplate===path,'missing owned deletion action');
    }
  }
  if(target.kind==='output-copy')assert(action.semanticCompletion?.request?.method==='GET' &&
    action.semanticCompletion.request.urlPath==='/ops/rules','missing operator output read action');
}

// 실제 조작 시점에만 남는 입력·표시다. 생산과 종료 후 판독에서 같은 기준을 사용한다.
export function checkControlObservation(id,control,primary,traceSha256) {
  const readback=primary?.semanticReadback?.observation;
  if(id==='RULE-014'){
    const {vaRuleId,viewId}=ruleControlFixture(id);
    const {selector,kinds}=ruleControls[id];
    assert(control?.selector===selector && control.role==='operator','wrong Rules output role or control');
    assert.deepEqual(control.outputs,kinds.map(kind=>({kind,ruleId:vaRuleId,viewId,visible:true,enabled:true,
      label:{rtsp:'RTSP',whep:'WHEP',client:'WebRTC'}[kind],captured:1,urlMatched:true})));
    assert.deepEqual(control.viewer,{role:'viewer',path:'/ops/rules',status:403,outputControls:false});
  }else if(ruleControls[id]?.kind==='reference-warning'){
    const fixture=ruleControlFixture(id),target=ruleControls[id];
    const fixtureId=target.warning==='missing-profile'?fixture.profileId:fixture.templateId;
    const warning=[{kind:target.warning,title:ruleReferenceWarning(id,fixture),visible:true}];
    assert.equal(control?.selector,target.selector,'wrong Rule reference warning control');
    assert.deepEqual(control.before,[],'Rule reference warning existed before deletion');
    assert.deepEqual(control.after,warning,'missing Rule reference warning after deletion');
    assert.deepEqual(control.reload,[{method:'GET',path:'/ops/api/rules/catalog',status:200}],
      'missing Rule catalog refresh response');
    assert.deepEqual(control.reloaded,warning,'Rule reference warning did not survive refresh');
    const mutation=readback?.runtimeMutationReadback;
    assert(mutation?.fixtureId===fixtureId && mutation.method==='DELETE' && mutation.observedPresent===false,
      'deleted fixture remains present or its readback is missing');
    assert.deepEqual(mutation.ruleReference,{id:fixture.vaRuleId,profileId:fixture.profileId,templateId:fixture.templateId},
      'authoritative rule lost the deleted reference or came from another fixture');
  }else if(id==='RULE-017'){
    const {selector,display}=ruleControls[id];
    assert.deepEqual(control,{selector,display,count:1,labels:1,tag:'INPUT',type:'hidden',
      visible:false,editable:false,generated:'va-rule',labelEditable:false,labelTag:'SPAN',sameControl:true});
  }else if(id==='RULE-033'){
    const input=registeredExactCase(id).workflow.inputs.find(x=>x.kind==='reversible-fixture-record').actualValue;
    assert(control?.selector===ruleControls[id].selector && control.visible===true &&
      control.fixtureId===input.id,'missing category summary or wrong profile');
    assert.deepEqual(control.selected,input.trackingClasses);
    assert.deepEqual(control.labels,input.trackingClasses.map(value=>({person:'사람',vehicle:'차량'})[value]));
    assert(control.labels.every(Boolean) && control.summary===control.labels.join(', '),'category summary differs');
    const saved=readback.runtimeMutationReadback.values.readback.selected;
    assert.equal(saved.id,input.id);assert.deepEqual(saved.trackingClasses,control.selected);
  }else if(id==='UI-018'){
    assert(primary.navigation.method==='GET' && primary.navigation.status===404 &&
      primary.navigation.observedPath==='/lab' && primary.navigation.sameOrigin &&
      primary.after.visible && primary.after.text==='not found','wrong primary negative route');
    assert.deepEqual(control,retiredUiPaths.map(path=>({
      path,method:'GET',status:404,screenRoute:path,accountRole:'operator',
      sameOrigin:true,redirected:false,contentType:'text/plain',bodySha256:mutationTextDigest('not found'),
      visible:true,text:'not found',interactive:0,requests:['GET '+path,'GET /auth/whoami'],
    })));
  }else if(id==='AUTH-033'){
    assert.deepEqual(control,{
      entry:{path:'/invite/setup',accountRole:'anonymous',status:200,count:1,visible:true,
        selector:'[data-testid="auth-invite-setup-form"]',action:'/invite/setup',method:'post'},
      submission:{path:'/ops/users',accountRole:'admin',switched:true},
    });
    const form=readback.actual;
    assert(form.submitted && form.authoritative && form.action==='/ops/api/invites' && form.method==='POST' &&
      form.responseStatus===201 && form.responseRequestId && form.correlationId===primary.action.correlationId &&
      ['inviteCreatedStatus','responseTokenBound','issuedTokenRegistered','storeHasHashOnly','listIdentity',
        'listRedacted','uiRedacted'].every(key=>form.checks[key]===true),'missing admin invite creation');
  }else if(id==='RULE-098'||id==='RULE-100'){
    const result=readback.rejectedActionReadback;
    const input=registeredExactCase(id).workflow.inputs.find(row=>row.kind==='rejected-endpoint-fixture').actualValue;
    assert(result?.schema==='media-server.v390-ui-rejected-action-readback.v1' &&
      result.errorMatched===true && result.registryUnchanged===true,'missing rejected request evidence');
    assert.deepEqual(result.httpStatuses,[400]);
    if(id==='RULE-098'){
      assert(result.fixtureId===input.ruleId && result.viewId===input.viewId &&
        result.allowlistUnchanged===true && result.sessionCreated===false &&
        primary.after.selector==='#opsRulesValidationList' && primary.after.visible &&
        primary.after.text.includes('view-rule-not-allowed PublishedView 허용 룰 목록에 '+input.ruleId+'가 없습니다.'),
      'missing operator validation or viewer session rejection');
      // 이전 trace는 viewer 전용 호출에서 읽은 errorMatched와 400을 함께 보존했다.
      // 응답 지문을 남긴 이후에는 부분 삭제나 다른 응답의 지문을 허용하지 않는다.
      if(traceSha256!=='ca023a065cacd4441bfb91dfa4b00ac8f2aa159e83ea815c91a8615034f930fd' ||
        ['role','responseSha256','errorSha256'].some(key=>Object.hasOwn(result,key)))assert(
        result.role===input.rejectedRequestRole &&
        result.responseSha256===mutationTextDigest(JSON.stringify({error:input.expectedError})) &&
        result.errorSha256===mutationTextDigest(input.expectedError),
      'viewer rejection response differs');
    }else{
      const {validRuleId,conflictRuleId,priority}=input.body;
      assert(result.validRuleId===validRuleId && result.fixtureId===conflictRuleId &&
        result.rejectedRuleAbsent && result.runtimeProductResponseObserved && result.priority===priority &&
        result.productErrors.length===1 && result.productErrors[0]==='vaRule priority conflicts with existing rule on same source' &&
        result.responseSha256===mutationTextDigest(JSON.stringify({error:result.productErrors[0]})),
      'missing same-source priority rejection');
      const {viewId,ruleIds,rules}=result.matrix;
      assert.deepEqual(ruleIds,[validRuleId,'98902']);
      assert.equal(viewId,'94100');
      assert.deepEqual(rules,ruleIds.map((id,index)=>({id,enabled:true,priority,
        source:mutationSourceWitness({kind:'file',file:index?'93102.mp4':'93100.mp4'})})));
      assert.deepEqual(control,{visible:true,kind:'priority-conflict',
        title:'PublishedView '+viewId+'의 룰 priority '+priority+'가 중복됩니다.',
        detail:'중복 룰: '+ruleIds.join(', ')+'. 저장 전 우선순위를 분리하세요.'});
    }
  }else if(id==='AUTH-036'){
    assert.deepEqual(control,{path:'/login',selector:'[data-testid="auth-login-form"]',
      count:1,visible:true,action:'/login',method:'post'});
  }else if(ruleControls[id]?.kind==='numeric-validation'){
    const required=numericRuleFields(id);
    assert.equal(control?.length,required.length,'missing numeric Rule measurements');
    for(const [i,{selector,original,min,step,max,label,invalid}] of required.entries()){
      const {accepted,denied,restored,requests}=control[i];
      assert.equal(control[i].selector,selector);
      assert.equal(control[i].original,original);
      assert.deepEqual(accepted,[min,...(max?[max]:[])].map(value=>({value,min,step,max,valid:true})),
        'numeric Rule boundary did not reach expected state');
      assert.deepEqual(denied,invalid.map(value=>({value,min,step,max,valid:false,
        label:value==='2.5'?label+'은(는) 정수여야 합니다.':label,visible:true})),
        'missing numeric Rule rejection or displayed reason');
      assert.deepEqual(restored,{value:original,min,step,max,valid:true},'numeric Rule input was not restored');
      assert.deepEqual(requests,[],'numeric Rule validation issued a write');
    }
  }else if(id==='RULE-069'){
    assert.deepEqual(control,{selector:'#opsEventRuleCooldownInput',original:'6000',invalid:'-1',
      restored:'6000',rejected:true,statusVisible:true,requests:[],
      samples:[['0','0','1000',false,false,true],['500','0','1000',false,true,false],
        ['-1','0','1000',true,true,false],['6000','0','1000',false,false,true]]});
  }else if(id==='UI-093'){
    const providers=[
      ['onvif-real-device','ONVIF','ONVIF real device endpoint, credential'],
      ['external-whep-turn','external WHEP/TURN','external WHEP endpoint, TURN relay credential'],
      ['real-cloud-vlm-provider','cloud/VLM provider','cloud/VLM provider endpoint, credential'],
    ];
    const {api,rows}=control??{};
    assert(api?.path==='/ops/api/live-operations/simulation/field-evidence-adapter' && api.status===200 &&
      /^[0-9a-f]{64}$/.test(api.responseSha256) && api.items?.length===providers.length &&
      rows?.length===providers.length,'missing field provider');
    for(const [kind,label,reason] of providers){
      const item=api.items.find(r=>r.bridgeKind===kind);
      const blocker=item?.simulationReadinessBlockerRef;
      assert(item && item.adapterId==='field-evidence-adapter:'+kind && item.executionStatus==='not-run' &&
        (blocker.startsWith('safe-apply:') && blocker.endsWith(':'+kind) ||
          blocker==='simulationReadinessBlockerRef:'+kind+':conditional-not-run') &&
        item.conditionalNotRunEvidence.startsWith(label+' conditional-not-run evidence') &&
        item.notRunReason==='not-run: approved '+reason+', and operator approval are required',
      'wrong provider response: '+kind);
      assert.deepEqual(item.conditionRefs,['endpoint','credential','operator-approval']
        .map(suffix=>'field-evidence:'+kind+':'+suffix));
      assert.deepEqual(rows.find(r=>r.kind===kind),{id:item.adapterId,kind,visible:true,
        status:item.executionStatus,blocker,reason:item.notRunReason,conditions:item.conditionRefs.join(', '),
        label:item.conditionalNotRunEvidence},'provider display differs: '+kind);
    }
  }
}

// 서명된 자식 내부에서도 조작과 요청의 소유자, 실제 선택·저장·재조회 값을 다시 연결한다.
export function verifyWindow(id,child) {
  const {observed,actionId,route,role}=child;
  const window=observed.featureWindow;
  const item=registeredExactCase(id);
  assert(uiWindows.has(id) && window && window.caseId===id && window.kind===uiWindows.get(id) &&
    window.role===role && window.origin===route && window.actionId===actionId &&
    item?.accountRole===role && item.workflow.primaryControl.route===route &&
    item.oracle.primaryActionId===actionId && actionId===observed.action.actionId &&
    /^[0-9a-f]{64}$/.test(child.traceSha256),'wrong primary window');
  const {before,after,writes}=window;
  if(before.publication || after.publication)verifyPublicationWindow(id,window);
  assert(BigInt(before.started)<=BigInt(before.ended) && BigInt(before.ended)<BigInt(after.started) &&
    BigInt(after.started)<=BigInt(after.ended),'overlapping effect observations');
  for(const sample of [before,after]){
    for(const key of ['sources','views','analysis','events']){
      const file=sample.files[key];
      assert(file===null || Number.isSafeInteger(file.length) && file.length>=0 && /^[0-9a-f]{64}$/.test(file.sha256));
    }
    for(const key of ['clips','snapshots']){
      const folder=sample.media[key];
      assert(folder===null || Number.isSafeInteger(folder.entries) && folder.entries>=0 && /^[0-9a-f]{64}$/.test(folder.namesSha256));
    }
    if(role!=='anonymous' && window.kind!=='mutation'){
      for(const key of ['activeSessions','resourceActiveSessions','activeAnalysisTaps','analysisTapCreatedCount',
        'sharedStreamSubscriberAddedCount','rtspEgressSessionCreatedCount','queueSize','enqueuedCount','sentCount','failedCount','droppedCount']){
        assert(Number.isSafeInteger(sample.counters[key]) && sample.counters[key]>=0,'missing counter '+key);
      }
    }
  }
  const observation=observed.semanticReadback?.observation;
  assert(Array.isArray(writes));
  if(window.kind==='mutation'){
    const m=observation.runtimeMutationReadback;
    assert(validatesPersistedMutationReadback(m),'mutation baseline, readback or evidence chain is missing');
    const values=m.values;
    const action=item.workflow.controlSequence.find(row=>row.actionId===actionId);
    const lifecycle=action.uiLifecycle;
    const {fixtureBinding}=lifecycle;
    const input=item.workflow.inputs.find(row=>row.inputId===action.inputId).actualValue;
    const fixtureId=fixtureBinding.channelIdSource==='next-registry-id'?m.fixtureId:input.id;
    const endpoint=action.endpoint.path.replaceAll('{fixtureId}',encodeURIComponent(fixtureId));
    assert.equal(m.fixtureId,fixtureId,'mutation fixture differs from registration');
    if(fixtureBinding.channelIdSource==='next-registry-id')assert(/^[1-9]\d*$/.test(fixtureId),'invalid generated fixture');
    if(id==='EVT-038'){
      assert(m.responseBound && m.attemptBound && m.auditBound && m.domBound &&
        values.preview.selected.payloadRedacted===true && values.attempt.selected.dryRun===true &&
        values.attempt.selected.externalDeliveryPerformed===false && values.audit.selected.action==='alert-delivery-dry-run');
      assert.deepEqual(values.dom,{previewCount:1,resultCount:1,status:'ops-alert-delivery-dry-run',
        dryRun:'true',attemptCount:'1',external:'false'});
    }else {
      assert.equal(m.method,action.endpoint.method,'mutation method differs from registration');
      assert.equal(m.endpoint,endpoint,'mutation endpoint differs from registration');
      assert.deepEqual(values.input,publicFields(input),'mutation input differs from registration');
      assert(Object.hasOwn(values.before,'selected') && Object.hasOwn(values.readback,'selected') &&
        m.observedPresent===(values.readback.selected!==null),'mutation baseline or readback is missing');
    }
    assert(writes.length && new Set(writes.map(w=>w.requestId)).size===writes.length);
    const sent=observed.networkEntries.filter(e=>e.phase==='request-start' && e.correlationId===observed.action.correlationId &&
      ['POST','PUT','PATCH','DELETE'].includes(e.method));
    assert.deepEqual(writes.map(w=>w.requestId).sort(),sent.map(e=>e.requestId).sort(),'write set differs');
    const primaryWrites=writes.filter(w=>w.method===action.endpoint.method && w.path===endpoint);
    assert.equal(primaryWrites.length,1,'missing or repeated primary write');
    assert(action.endpoint.allowedStatuses.includes(primaryWrites[0].status),'primary write status differs from registration');
    {
      const required=lifecycle.requestBinding?.expectedRequests??
        [{method:action.endpoint.method,pathTemplate:action.endpoint.path}];
      assert.equal(writes.length,required.length,'unexpected write outside registered mutation');
      const indexes=required.map(({method,pathTemplate})=>{
        const path=pathTemplate.replaceAll('{fixtureId}',encodeURIComponent(fixtureId));
        const matches=writes.filter(row=>row.method===method && row.path===path);
        assert.equal(matches.length,1,'missing or repeated registered mutation request '+path);
        return writes.indexOf(matches[0]);
      });
      assert(indexes.every((index,order)=>!order||index>indexes[order-1]),'registered mutation request order differs');
    }
    for(const row of writes){
      const request=sent.find(e=>e.requestId===row.requestId);
      assert(request && request.initiatorActionId===actionId && request.method===row.method &&
        new URL(request.url).pathname===row.path && row.request && row.response &&
        Object.hasOwn(row.request,'selected') && Object.hasOwn(row.response,'selected'),'write projection missing');
      const match=observed.networkEntries.filter(e=>e.phase==='response' && e.requestId===row.requestId);
      assert.equal(match.length,1);
      const [entry]=match;
      assert(row.requestId && row.correlationId===observed.action.correlationId && entry.correlationId===row.correlationId &&
        entry.method===row.method && entry.status===row.status && row.status>=200 && row.status<300 &&
        new URL(entry.url).pathname===row.path && entry.responseRequestObjectObserved===true);
      assert(entry.url===request.url && observed.networkEntries.indexOf(request)<observed.networkEntries.indexOf(entry));
      assert.deepEqual(entry.fields,{request:row.request,response:row.response});
      if(lifecycle.adapter==='alert-delivery-dry-run' && row===primaryWrites[0]){
        const response=entry.safeResponseBody;
        assert(row.correlationId && entry.caseRequestIdentity && request.caseRequestIdentity===entry.caseRequestIdentity &&
          entry.initiatorActionId===actionId && entry.safeResponseProjectionKind===lifecycle.adapter &&
          entry.safeResponseProjectionSource==='playwright-response-json','missing dry-run response identity');
        assert.equal(domSnapshotDigest(response),m.responseSha256,'dry-run response digest differs');
        assert(row.response.selected.payloadPreviews?.length===1 && row.response.selected.attempts?.length===1,
          'missing or repeated dry-run response values');
        assert.equal(mutationTextDigest(response.payloadPreview.eventId),m.eventIdSha256);
        assert.deepEqual(publicFields(response.payloadPreview),values.preview);
        assert.equal(row.response.witness?.id,mutationTextDigest(response.payloadPreview.deliveryId));
      }
    }
    if(lifecycle.adapter==='event-review-save'){
      assert.deepEqual(m.reviewChain.expected,reviewFields(input),'event review input differs from registration');
      assert.equal(m.reviewChain.requestId,primaryWrites[0].requestId,'event review points to another request');
      assert.equal(m.reviewChain.correlationId,observed.action.correlationId,'event review action differs');
    }
    if(m.method==='DELETE')assert.equal(values.readback.selected,null);
    if(['UI-023','UI-029','EVT-018','EVT-037','EVT-068'].includes(id)){
      const profile=id==='UI-023'||id==='UI-029';
      // VLM 등록과 삭제는 분석 저장소만 변경한다. 빈 파일과 실제 저장을 구분한다.
      if(profile)assert(before.files.analysis?.length>0 && after.files.analysis?.length>0 &&
        before.files.analysis.sha256!==after.files.analysis.sha256,'missing VLM profile storage transition');
      const files=profile?['sources','views','events']:['sources','views','events','analysis'];
      for(const key of files)assert.deepEqual(after.files[key],before.files[key],'mutation changed unrelated '+key+' file');
      assert.deepEqual(after.media,before.media,'mutation changed recorded evidence directory');
    }
    if(Object.hasOwn(ruleResponseKey,lifecycle.adapter)){
      assert(input.operation==='create'?values.before.selected===null:values.before.selected?.id===fixtureId,
        'rule save baseline refers to another fixture or operation');
      verifyRuleSave(item,lifecycle.adapter,input,m,primaryWrites[0],fixtureId);
    }else verifyOtherMutation(item,lifecycle.adapter,input,m,writes,primaryWrites[0],fixtureId);
  } else {
    if(['protected','draft','intake'].includes(window.kind)){
      assert.deepEqual(after.files,before.files,'protected data changed');
      assert.deepEqual(after.media,before.media,'media directory changed');
      assert.deepEqual(after.counters,before.counters,'activity changed');
    }
    if(resolutionScreens.has(id)){
      assert(before.files.events?.length>0,'missing resolution event input');
      assert.deepEqual(after.files,before.files,'changed resolution data');
      assert.deepEqual(after.media,before.media,'changed resolution media');
    }
    const oracle=observation?.actual?.exactRuntimeOracle;
    if(['protected','display','intake'].includes(window.kind)){
      verifyScreen(id,oracle);
    }
    if(id==='UI-001')assert(observation.actual.visible && window.arrival==='/login');
    if(id==='SRC-008')assert(observation.actual.authoritativeReadback);
    if(id==='RULE-111')assert(observation.exactRuntimeReadback?.registryUnchanged);
    if(id==='SRC-010'||id==='SRC-019'){
      const result=observation.actual.authoritativeReadback;
      assert.deepEqual(result.session,{status:404,viewId:result.fixtureId,role:'viewer',mode:'raw'});
    }
    if(id==='SRC-031'){
      const result=observation.actual.authoritativeReadback;
      assert(result.credentialRejected===400 && result.viewerDenied===403 && result.sourceRegistryEqualBefore && result.viewRegistryEqualBefore);
    }
    if(id==='RULE-104'){
      const draft=observation.exactRuntimeReadback;
      assert(role==='operator' && route==='/ops/events' && window.arrival==='/ops/rules');
      assert.deepEqual(window.panel,{visible:true,selector:'[data-testid="ops-rules-page"]',count:1});
      assert(observed.action.controlSelector==='[data-approval-gated-rule-draft-route]' && observed.action.executedKind==='click');
      assert(observed.before.visible && observed.before.href===window.link.href && window.link.href===draft.route &&
        window.link.eventId===draft.eventId && draft.approvalState==='approval-required' &&
        draft.noAutoApply && draft.noAutoSave && draft.ruleWrite===false && draft.profileWrite===false && draft.replay===false);
      assert(!observed.networkEntries.some(e=>e.phase==='request-start' && e.method!=='GET' && new URL(e.url).pathname.startsWith('/lab/analysis/')));
    }
  }
  return window;
}
