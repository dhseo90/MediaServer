// 파일 용도: 격리 이벤트에서 현행 추가 조작의 브라우저 원본을 수집한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as transport from './events_browser.mjs';
import {ruleResourceCounts} from './rules_browser.mjs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {
  assertReviewEventTransport,reviewPostFields,installReviewDataChannelObservation,observeReviewEventPost,observeReviewRtsp,
  observeReviewTapMetadata,observeReviewWebRtc,
} from './events_browser.mjs';
import {eventually,observeLocalMedia,roleContext} from './live_browser.mjs';

const id = 'desk-both';
const eventPage = '/ops/events';
const eventStatus = '/ops/api/events/status';
const reviews = '/ops/api/events/reviews';
const audit = '/ops/api/audit';
const viewerEvents = '/client/api/views/9001/events?limit=20';
const pageLimit = 25;
const correctionLimit = 12;
const pageTimeout = 10000;
const correction = {correctedFeatureLabel:'local-correction', featureAliases:['local-one','local-two'],
  reanalysisRequested:true, reanalysisReason:'local-reanalysis'};
const incident = {incidentId:'incident:desk-both', incidentStatus:'in-progress',
  actionTarget:'operator-follow-up', note:'local-private-note'};
const expected = {...incident,...correction};
const postReview = {...correction,incidentId:'review-post-only-incident',incidentStatus:'in-progress',
  actionTarget:'review-post-only-action',note:'review-post-only-note'};
const protectedRoutes = ['/ops/api/rules/catalog','/ops/api/vlm/profiles'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const original = bytes => ({bodyBase64:bytes.toString('base64'),sha256:digest(bytes)});
const hash = file => digest(fs.readFileSync(file));
const one = (items,match) => {
  const rows = items.filter(match);
  assert.equal(rows.length,1);
  return rows[0];
};
function fields(actual,values) {
  for (const [key,value] of Object.entries(values)) assert.deepEqual(actual[key],value,key);
}
function redacted(item) {
  fields(item,{credentialMaterialExposed:false,sourceUrlMaterialExposed:false,rawEvidenceMaterialExposed:false,
    debugMaterialExposed:false,providerMaterialExposed:false,endpointCredentialFieldPassClaimed:false});
}

// 독립 입력은 events_browser의 네 행과 이번 검토 한 건이다. 오래된 참조도 경로 존재로 집계된다.
export function verifyIntake(model) {
  assert.equal(model.schema,'media-server.ops.evidence-intake-field-readiness.v1');
  assert.equal(model.itemCount,4);
  assert.equal(model.items.length,4);
  assert.deepEqual(model.readinessCounts,{passed:3,failed:0,blocked:2,notRun:7});
  redacted(model.contract);
  assert.doesNotMatch(JSON.stringify(model),/desk-both\.snapshot|expired\.clip|expired\.snapshot|rtsp:\/\/|passwordHash|tokenHash/i);
  for (const eventId of [id,'desk-stale','desk-clip','desk-missing']) {
    const item = one(model.items,row => row.eventId === eventId);
    const required = eventId === id;
    const intake = eventId === 'desk-missing' ? 'blocked' : 'passed';
    const smoke = required ? 'blocked' : 'not-run';
    fields(item,{sourceId:'9001',evidenceIntakeStatus:intake,sourceHealthReadiness:'not-run',
      fieldSmokeStatus:smoke,endpointCredentialRequired:required,
      fieldSmokeCredentialStatus:required ? 'required-not-provided' : 'not-required'});
    redacted(item.redaction);
    fields(item.releaseSafeEvidenceIntake,{rawEvidenceIncluded:false});
    for (const [type,status] of [['redacted-evidence-intake',intake],['source-health-recheck','not-run'],['field-smoke-precondition',smoke]]) {
      const condition = one(item.preconditions,row => row.type === type);
      assert.equal(condition.status,status);
      if (type === 'source-health-recheck') assert.equal(condition.operatorFollowUpRequired,true);
    }
  }
}

export function verifyDraft(model) {
  const item = one(model.items,row => row.eventId === id);
  fields(item,{approvalState:'approval-required',validationState:'ready-for-approval',manualApprovalRequired:true});
  fields(item.stagedDraft,{noAutoSave:true,noAutoApply:true,ruleRegistryWritePerformed:false,profileRegistryWritePerformed:false});
  assert.equal(item.validationSummary.fullReplayEngineExecuted,false);
  fields(model.contract,{runtimeVlmCallPerformed:false,cloudProviderApiCalled:false});
  const target = new URL(item.stagedDraft.manualDraftRoute,'http://localhost');
  assert.equal(target.origin,'http://localhost');
  assert.equal(target.pathname,'/ops/rules');
  fields(Object.fromEntries(target.searchParams),{draftEventId:id,whatIfPreview:'1',approvalDraft:'1',approvalState:'approval-required'});
  return item;
}

// 동일 사건의 교정 감사와 실제 저장된 행을 함께 판독한다.
export function correctionAudit(entries,disk,actor) {
  const entry = one(entries,e => e.action === 'operator-feature-correction-update' && e.target === 'event:'+id);
  fields(entry,{role:'operator',actor});
  fields(entry.after,{eventId:id,...correction});
  assert.deepEqual(one(disk,e => e.id === entry.id),entry);
  return entry;
}

async function request(page,route,status=200) {
  const response = await page.request.get(new URL(route,page.url()).href,{maxRedirects:0});
  assert.equal(response.status(),status);
  return response;
}
async function open(page,base,route,options) {
  const response = await page.goto(base+route,options);
  assert.equal(response.status(),200);
  assert.equal(page.url(),base+route);
}

function originalBytes(evidence) {
  const bytes = Buffer.from(evidence.bodyBase64,'base64');
  assert.equal(bytes.toString('base64'),evidence.bodyBase64);
  assert.equal(digest(bytes),evidence.sha256);
  return bytes;
}

export function verifyReviewLedger(ledger) {
  const before = originalBytes(ledger.before);
  const after = originalBytes(ledger.after);
  assert(!before.length || before.at(-1)===10,'incomplete pre-dispatch ledger row');
  assert(after.at(-1)===10 && after.subarray(0,before.length).equals(before),'changed EventRecord ledger prefix');
  const decode = bytes=>bytes.toString('utf8').split('\n').filter(line=>line.trim()).map(JSON.parse);
  const rows = decode(after);
  const ids = rows.map(row=>row.eventId);
  assert(ids.every(id=>typeof id==='string' && id.length>0) && new Set(ids).size===ids.length,'duplicate or invalid ledger IDs');
  assert.deepEqual(ledger.orderedIds,ids);
  const added = decode(after.subarray(before.length)).filter(row=>row.metadata?.ruleId==='9761');
  const eventId = added[0]?.eventId;
  assert(eventId,'missing owned EventRecord');
  assert.deepEqual(ledger.addedIds,added.map(row=>row.eventId));
  assert.deepEqual(ledger.target,{eventId,ordinal:ids.indexOf(eventId)+1});
  return rows;
}

// 같은 갱신의 전송 순서, 제품의 공개 렌더 완료 상태, 실제 두 표를 원장과 대조한다.
export function verifyReviewPage(page,ledgerRows) {
  const {offset,route,dom,exchanges,puts} = page;
  assert(Number.isSafeInteger(offset) && offset>=0 && offset%pageLimit===0);
  assert.equal(route,eventPage);
  assert.equal(exchanges.length,2,'expected status and review GET pair');
  let previousOrder = 0;
  for (const exchange of [...puts,...exchanges]) {
    assert(Number.isSafeInteger(exchange.requestOrder) && Number.isSafeInteger(exchange.responseOrder) &&
      previousOrder<exchange.requestOrder && exchange.requestOrder<exchange.responseOrder,'wrong event page request order');
    previousOrder = exchange.responseOrder;
  }
  assert.equal(puts.length,page.action==='automatic'?1:0);
  const [status,inbox] = exchanges.map((response,index)=>{
    const url = new URL(response.route,'http://localhost');
    assert.equal(url.origin,'http://localhost');
    assert.equal(url.pathname,index===0?eventStatus:reviews);
    const expectedParams=[['limit',String(pageLimit)],['offset',String(offset)]];
    if(index===0)expectedParams.push(['order','newest']);
    assert.deepEqual([...url.searchParams],expectedParams);
    fields(response,{method:'GET',status:200,terminal:'finished'});
    return JSON.parse(originalBytes(response));
  });
  assert(!status.error && !status.records.error && !inbox.error);
  const {records} = status;
  const ids = records.records.map(item=>item.eventId);
  // 목록은 역순이고 검토는 원장 순이다. 페이지 경계가 달라도 두 원본을 각각 대조한다.
  if(!ledgerRows)assert(offset===0&&!records.hasMore,'multi-page review requires the ledger');
  const ordered=ledgerRows??[...records.records].reverse();
  const expectedReviews=ordered.slice(offset,offset+pageLimit);
  assert.deepEqual(records.records,[...ordered].reverse().slice(offset,offset+pageLimit));
  const reviewIds = inbox.records.map((item,index)=>{
    assert.equal(item.event.eventId,item.review.eventId);
    assert.deepEqual(item.event,expectedReviews[index]);
    return item.event.eventId;
  });
  assert(ids.length<=pageLimit && ids.every(id=>typeof id==='string' && id.length>0) && new Set(ids).size===ids.length);
  assert.deepEqual(reviewIds,expectedReviews.map(item=>item.eventId));
  fields(records,{offset,limit:pageLimit,hasMore:dom.more,nextOffset:dom.more?offset+pageLimit:offset});
  assert.equal(records.hasMore,offset+pageLimit<ordered.length);
  const correctionIds = inbox.operatorFeatureCorrection.items.map(item=>item.eventId);
  assert.deepEqual(correctionIds,reviewIds.slice(0,correctionLimit));
  assert(typeof dom.documentId==='string' && dom.documentId.length>0 &&
    Number.isSafeInteger(dom.generation) && dom.generation>0);
  fields(dom,{state:'ready',offset,reviewError:false,eventIds:ids,reviewIds,recordDomIds:ids,reviewDomIds:reviewIds,
    correctionIds,nextDisabled:!records.hasMore,nextOffset:records.nextOffset});
  return {records,inbox,ids,reviewIds,correctionIds};
}

function installEventPageObservation() {
  if (location.pathname!=='/ops/events') return;
  const observation = window.reviewPageObservation = {documentId:crypto.randomUUID(),generation:0};
  document.addEventListener('event-page',event=>{
    if (event.target.id!=='eventDesk') return;
    const {state} = event.target.page;
    if (state==='loading') {
      observation.generation++;
      observation.summaryAtLoading = document.getElementById('eventReviewSummary').textContent;
    }
  },true);
}

function eventPageSnapshot() {
  const desk = document.getElementById('eventDesk');
  const state = desk?.page;
  const next = document.getElementById('eventRecordsNext');
  const ids = (selector,attribute)=>Array.from(document.querySelectorAll(selector),node=>node.getAttribute(attribute));
  return {...window.reviewPageObservation,state:state?.state,offset:state?.offset,more:state?.more,
    reviewError:state?.reviewError,eventIds:state?.items?.map(item=>item.eventId),
    reviewIds:state?.reviews?.map(item=>item.event.eventId),
    recordDomIds:ids('#eventRecordRows [data-event-semantic-event-id]','data-event-semantic-event-id'),
    reviewDomIds:ids('[data-event-review-row]','data-event-id'),
    correctionIds:ids('[data-operator-feature-correction-event]','data-operator-feature-correction-event'),
    nextDisabled:next?.disabled,nextOffset:next?.hasAttribute('data-next-offset')?Number(next.getAttribute('data-next-offset')):null};
}

export async function collectEventPage(page,base,action,offset,trigger,observations,ledgerRows) {
  const previous = await page.evaluate(()=>window.reviewPageObservation ?? null);
  const attempt = {action,offset,exchanges:[],puts:[]};
  if (observations) observations.push(attempt);
  const requests = new Map();
  let order = 0;
  const listener = request=>{
    const url = new URL(request.url());
    if (url.origin!==base) return;
    const method = request.method();
    const isPut = method==='PUT' && url.pathname.startsWith(reviews+'/');
    if (!isPut && (method!=='GET' || ![eventStatus,reviews].includes(url.pathname))) return;
    const evidence = {route:url.pathname+url.search,method,requestOrder:++order};
    requests.set(request,evidence);
    (isPut?attempt.puts:attempt.exchanges).push(evidence);
    if (attempt.exchanges.length>2 || attempt.puts.length>(action==='automatic'?1:0)) {
      rejectPair(new Error('overlapping event page requests: '+action+' at '+offset));
    }
  };
  const response = response=>{
    const evidence = requests.get(response.request());
    if (evidence) Object.assign(evidence,{status:response.status(),responseOrder:++order});
  };
  let resolvePair, rejectPair;
  const pair = new Promise((resolve,reject)=>{resolvePair=resolve; rejectPair=reject;});
  const finished = request=>{
    const evidence = requests.get(request);
    if (!evidence) return;
    evidence.terminal = 'finished';
    if (evidence.method==='PUT') return;
    request.response().then(async result=>{
      Object.assign(evidence,original(await result.body()));
      if (attempt.exchanges.length===2 && attempt.exchanges.every(item=>item.sha256)) resolvePair();
    }).catch(rejectPair);
  };
  const failed = request=>{
    const evidence = requests.get(request);
    if (!evidence) return;
    Object.assign(evidence,{terminal:'failed',failure:request.failure()?.errorText});
    rejectPair(new Error('event page GET failed: '+evidence.route));
  };
  const listeners = {request:listener,response,requestfinished:finished,requestfailed:failed};
  for (const [name,handle] of Object.entries(listeners)) page.on(name,handle);
  let timer;
  const deadline = new Promise((_,reject)=>{
    timer = setTimeout(()=>reject(new Error('event page did not finish: '+action+' at '+offset)),pageTimeout);
  });
  try {
    const [result] = await Promise.race([Promise.all([Promise.resolve().then(trigger),pair]),deadline]);
    const ready = await Promise.race([page.waitForFunction(({previous,action})=>{
      const current = window.reviewPageObservation;
      const state = document.getElementById('eventDesk')?.page?.state;
      if (!current || !['ready','error'].includes(state)) return false;
      if (action==='enter') return current.documentId!==previous?.documentId;
      return current.documentId===previous.documentId && current.generation>previous.generation;
    },{previous,action},{timeout:pageTimeout}),deadline]);
    await ready.dispose();
    attempt.route = new URL(page.url()).pathname;
    attempt.dom = await page.evaluate(eventPageSnapshot);
    const data = verifyReviewPage(attempt,ledgerRows);
    assert.equal(attempt.dom.generation,action==='enter'?1:previous.generation+1);
    return {attempt,result,...data};
  } catch (error) {
    attempt.error = error.message;
    attempt.dom ??= await page.evaluate(eventPageSnapshot).catch(()=>null);
    throw error;
  } finally {
    clearTimeout(timer);
    for (const [name,handle] of Object.entries(listeners)) page.off(name,handle);
  }
}

async function readEvents(page,base) {
  return (await collectEventPage(page,base,'enter',0,()=>open(page,base,eventPage,{timeout:pageTimeout}))).inbox;
}
async function visible(locator,...tokens) {
  await locator.waitFor();
  for (const token of tokens) await locator.filter({hasText:token}).waitFor();
  const text = await locator.innerText();
  for (const token of tokens) assert(text.includes(token),'missing visible value '+token);
  return text;
}
const row = (page,eventId = id) => page.locator('[data-event-review-row][data-event-id="'+eventId+'"]');
const control = (page,key,eventId = id) => row(page,eventId).locator('[data-event-review-field="'+key+'"]');

async function fillReview(page,eventId,values) {
  assert.match(eventId,/^[a-zA-Z0-9_.:-]+$/);
  for (const [key,value] of Object.entries(values)) {
    const input = control(page,key,eventId);
    if (key === 'incidentStatus') await input.selectOption(value);
    else if (key === 'reanalysisRequested') await input.check();
    else await input.fill(Array.isArray(value) ? value.join(', ') : value);
  }
}

async function save(page,eventId = id,values = expected,observe) {
  const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === reviews+'/'+encodeURIComponent(eventId) &&
    r.request().method() === 'PUT',{timeout:pageTimeout}),row(page,eventId).locator('[data-event-review-save]').click({timeout:pageTimeout})]);
  const bytes = await response.body();
  const sent = response.request().postDataBuffer();
  const evidence = {path:new URL(response.url()).pathname,method:response.request().method(),status:response.status(),
    requestSha256:digest(sent),requestBase64:sent.toString('base64'),responseSha256:digest(bytes),responseBase64:bytes.toString('base64')};
  if (observe) observe(evidence);
  assert.equal(evidence.status,200);
  const payload = JSON.parse(sent);
  fields(payload,values);
  const saved = JSON.parse(bytes).review;
  fields(saved,values);
  return {...evidence,payload,saved};
}

const reviewRoute = eventId=>reviews+'/'+encodeURIComponent(eventId);
const filteredReviewRoute = eventId=>reviews+'?'+new URLSearchParams({eventId,limit:'25',offset:'0'});
const correctionCard = (page,eventId)=>page.locator('[data-operator-feature-correction-event="'+eventId+'"]');
const formValues = Object.fromEntries(Object.entries(postReview).map(([key,value])=>[key,Array.isArray(value)?value.join(', '):value]));
const correctionCardTokens = [correction.correctedFeatureLabel,'feature correction set','aliases 2',
  correction.featureAliases.join(', '),'reanalysis request yes',correction.reanalysisReason];

async function selectReviewPage(page,base,eventId,ledgerRows,observations) {
  let current = await collectEventPage(page,base,'enter',0,()=>open(page,base,eventPage,{timeout:pageTimeout}),observations,ledgerRows);
  for (;;) {
    if (current.reviewIds.includes(eventId)) {
      await row(page,eventId).waitFor();
      assert.equal(await row(page,eventId).count(),1);
      return current;
    }
    assert(current.records.hasMore,'owned EventRecord absent from the reachable event pages');
    current = await collectEventPage(page,base,'next',current.records.nextOffset,
      ()=>page.locator('#eventRecordsNext').click({timeout:pageTimeout}),observations,ledgerRows);
  }
}

async function readReviewForm(page,eventId) {
  const form = {};
  for (const [key,expected] of Object.entries(formValues)) {
    const input = control(page,key,eventId);
    form[key] = typeof expected==='boolean'?await input.isChecked():await input.inputValue();
  }
  assert.deepEqual(form,formValues);
  return form;
}

async function reviewForm(page,eventId,correctionIds) {
  const form = await readReviewForm(page,eventId);
  const locator = correctionCard(page,eventId);
  if (!correctionIds.includes(eventId)) {
    assert.equal(await locator.count(),0);
    return {form,card:null};
  }
  assert.equal(await locator.count(),1);
  return {form,card:await visible(locator,eventId,...correctionCardTokens)};
}

async function readHttp(page,route) {
  const response = await page.request.get(new URL(route,page.url()).href,{maxRedirects:0});
  const url = new URL(response.url());
  assert.equal(url.pathname+url.search,route);
  return {route,status:response.status(),contentType:response.headers()['content-type'],...original(await response.body())};
}

function verifyPostReviewState(state,eventId) {
  fields(state,{eventId,...postReview});
  fields(state.featureCorrection,correction);
}

function viewerReviewRoutes(eventId) {
  return [filteredReviewRoute(eventId),reviewRoute(eventId),audit+'?'+new URLSearchParams({area:'events',target:'event:'+eventId})];
}

export function verifyReviewJourney(review,ledgerRows,target) {
  const {eventId,entry,automatic,reentry,mutation,independent} = review;
  assert.equal(eventId,target.eventId);
  const ledgerIds = ledgerRows.map(row=>row.eventId);
  const stored = ledgerRows[target.ordinal-1];
  assert.equal(stored.eventId,eventId);
  const targetOffset = Math.floor((target.ordinal-1)/pageLimit)*pageLimit;
  const visit = pages=>{
    assert.equal(pages.length,targetOffset/pageLimit+1);
    const documentId = pages[0].dom.documentId;
    for (const [index,page] of pages.entries()) {
      fields(page,{action:index===0?'enter':'next',offset:index*pageLimit});
      fields(page.dom,{documentId,generation:index+1});
      verifyReviewPage(page,ledgerRows);
    }
    return pages.at(-1);
  };
  const entered = visit(entry);
  const reopened = visit(reentry);
  assert.notEqual(reopened.dom.documentId,entered.dom.documentId,'reentry reused the automatic refresh document');
  fields(automatic,{action:'automatic',offset:targetOffset});
  fields(automatic.dom,{documentId:entered.dom.documentId,generation:entered.dom.generation+1});
  assert(automatic.dom.summaryAtLoading.includes(eventId+' review 저장됨'), 'save success did not precede automatic refresh');
  fields(automatic.puts[0],{route:reviewRoute(eventId),method:'PUT',status:200,terminal:'finished'});
  const initial = verifyReviewPage(entered,ledgerRows);
  const previous = one(initial.inbox.records,item=>item.event.eventId===eventId);
  assert.deepEqual(previous.event,stored);
  assert.equal(previous.review.reanalysisRequested,false);
  assert.deepEqual(review.input,formValues);
  for (const [page,visual] of [[automatic,review.automaticForm],[reopened,review.reentryForm]]) {
    const data = verifyReviewPage(page,ledgerRows);
    const actual = one(data.inbox.records,item=>item.event.eventId===eventId);
    assert.deepEqual(actual.event,stored);
    verifyPostReviewState(actual.review,eventId);
    assert.deepEqual(visual.form,formValues);
    if (data.correctionIds.includes(eventId)) {
      const model = one(data.inbox.operatorFeatureCorrection.items,item=>item.eventId===eventId);
      fields(model,correction);
      for (const token of [eventId,...correctionCardTokens]) assert(visual.card.includes(token));
    } else {
      assert(ledgerIds.indexOf(eventId)-page.offset>=correctionLimit,'missing visible correction card');
      assert.equal(visual.card,null);
    }
  }
  fields(mutation,{path:reviewRoute(eventId),method:'PUT',status:200});
  const sent = JSON.parse(originalBytes({bodyBase64:mutation.requestBase64,sha256:mutation.requestSha256}));
  const received = JSON.parse(originalBytes({bodyBase64:mutation.responseBase64,sha256:mutation.responseSha256}));
  assert.deepEqual(sent,mutation.payload);
  assert.deepEqual(received.review,mutation.saved);
  fields(sent,postReview);
  fields(sent.featureCorrection,correction);
  verifyPostReviewState(received.review,eventId);
  fields(independent,{route:filteredReviewRoute(eventId),status:200});
  const readback = JSON.parse(originalBytes(independent));
  assert.equal(readback.records.length,1);
  assert.deepEqual(readback.records[0].event,stored);
  verifyPostReviewState(readback.records[0].review,eventId);
  assert.deepEqual(readback.records[0].review,received.review);
  const model = readback.operatorFeatureCorrection;
  fields(model,{schema:'media-server.ops.operator-feature-correction.v1',itemCount:1,correctionCount:1,aliasCount:2,
    reanalysisRequestCount:1,opsOnly:true,persistent:true,separateFromEventRecords:true,separateFromEventPostPayload:true,
    modelProviderDependency:false,runtimeProviderCallPerformed:false,featureRevisionWritePerformed:false,automaticRuleApplied:false,
    viewerClientExposureAdded:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,
    wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false});
  assert.equal(model.items.length,1);
  fields(model.items[0],{eventId,...correction});
  assert.deepEqual(review.viewModel,model.items[0]);
  assert.equal(review.readbackSha256,independent.sha256);
}

// 기존 viewer 요약은 계약 불변임을 명시한다. 다른 위치나 true는 허용하지 않는다.
function verifyClientTransport(data,markers){
  const copy=structuredClone(data);
  for(const key of ['eventDigest','resolutionDigest','incidentDigest','followUpDigest','sourceStatusDigest',
    'maintenanceDigest','clientImpactForecast','clientOperationsNotice','clientActionNoticePreview']){
    assert.equal(copy.events[key].eventPostPayloadChanged,false);
    delete copy.events[key].eventPostPayloadChanged;
  }
  assertReviewEventTransport(copy,markers);
}
export function verifyReviewBoundary(review,ledgerSha256,actor) {
  const {eventId,mutation,persisted,protectedBefore,protectedAfter,auditRows,viewerDenials} = review;
  assert.equal(typeof actor,'string');
  assert(actor.length>0);
  assert.deepEqual(JSON.parse(originalBytes(review.persistedRaw)),persisted);
  assert.deepEqual(persisted,mutation.saved);
  fields(persisted,{actor});
  assert.deepEqual(review.writes,[['operator','PUT',reviewRoute(eventId)]]);
  assert.deepEqual(protectedBefore.stores,protectedAfter.stores);
  assert.deepEqual(Object.keys(protectedBefore.stores).sort(),['analysis.json','events.jsonl','sources.json','views.json']);
  for (const sha256 of Object.values(protectedBefore.stores)) assert.match(sha256,/^[0-9a-f]{64}$/);
  assert.equal(protectedBefore.stores['events.jsonl'],ledgerSha256);
  const readState = state=>{
    fields(state.runtime,{route:'/ops/api/runtime/status',status:200});
    const counts = ruleResourceCounts(JSON.parse(originalBytes(state.runtime)).sourceLifecycle);
    assert.deepEqual(counts,state.resources);
    assert.deepEqual(state.registries.map(response=>response.route),protectedRoutes);
    const registries = state.registries.map(response=>{
      assert.equal(response.status,200);
      return JSON.parse(originalBytes(response));
    });
    return {counts,registries};
  };
  assert.deepEqual(readState(protectedBefore),readState(protectedAfter));
  const actions = [['operator-feature-correction-update','event:'+eventId],['incident-action-update',postReview.incidentId]];
  assert.equal(auditRows.length,actions.length);
  for (const [index,[action,target]] of actions.entries()) {
    const {entry,response,responseSha256,original} = auditRows[index];
    assert.equal(responseSha256,response.sha256);
    fields(response,{route:audit+'?'+new URLSearchParams({area:'events',action,target}),status:200});
    fields(entry,{area:'events',action,target,role:'operator',actor,before:null});
    assert.deepEqual(one(JSON.parse(originalBytes(response)).entries,row=>row.action===action && row.target===target),entry);
    assert.deepEqual(JSON.parse(originalBytes(original)),entry);
    assert.deepEqual(entry.after,persisted);
  }
  assert.deepEqual(viewerDenials.map(response=>response.route),viewerReviewRoutes(eventId));
  for (const response of viewerDenials) {
    assert.equal(response.status,403);
    const text = originalBytes(response).toString();
    assertReviewEventTransport(text,reviewMarkers());
    assert.doesNotMatch(text,/incidentId|incidentStatus|incidentWorkflow|actionTarget|correctedFeatureLabel|featureAliases|reanalysisRequested|reanalysisReason|passwordHash|tokenHash|"note"\s*:/i);
    if (response.contentType.includes('json')) {
      assert.match(JSON.parse(text).error,/\S/);
    } else {
      assert.match(response.contentType,/text\/html/);
      assert.match(text,/<h1>접근 거부<\/h1>/);
    }
  }
  const reports = [review.viewerBefore,review.viewerAfter].map(response=>{
    fields(response,{route:viewerEvents,status:200});
    const data = JSON.parse(originalBytes(response));
    verifyClientTransport(data,reviewMarkers());
    assert.equal(data.ok,true);
    fields(data.view,{viewId:'9001',sourceId:'9001'});
    fields(data.events,{provided:true,storageEnabled:true,error:''});
    assert(!data.events.recent.some(item=>item.eventId===eventId),'owned event exposed in another viewer scope');
    return one(data.events.recent,item=>item.eventId===id);
  });
  assert.deepEqual(reports[0],reports[1]);
}
async function readCorrection(page,data) {
  const record = one(data.records,r => r.event.eventId === id);
  fields(record.review,expected);
  fields(record.review.featureCorrection,correction);
  const model = data.operatorFeatureCorrection;
  fields(model,{correctionCount:1,aliasCount:2,reanalysisRequestCount:1,viewerClientExposureAdded:false});
  const item = one(model.items,r => r.eventId === id);
  fields(item,correction);
  const card = await visible(page.locator('[data-operator-feature-correction-event="desk-both"]'),correction.correctedFeatureLabel,'aliases 2');
  const form = {};
  for (const [key,value] of Object.entries(expected)) {
    const input = control(page,key);
    form[key] = typeof value === 'boolean' ? await input.isChecked() : await input.inputValue();
    assert.deepEqual(form[key],Array.isArray(value) ? value.join(', ') : value);
  }
  return {review:record.review,item,card,form};
}
async function intake(page,model) {
  verifyIntake(model);
  const panel = page.getByTestId('ops-evidence-intake-field-readiness');
  const summary = await visible(panel.locator('#opsEvidenceIntakeFieldReadinessSummary'),'passed 3 · failed 0 · blocked 2 · not-run 7');
  const badges = await visible(panel.locator('#opsEvidenceIntakeFieldReadinessBadges'),'no endpoint field PASS','credential redacted','raw evidence hidden');
  const cards = [];
  for (const item of model.items) {
    const card = panel.locator('[data-evidence-intake-field-event="'+item.eventId+'"]');
    cards.push(await visible(card,item.sourceId,'sourceHealthReadiness not-run','fieldSmokeStatus '+item.fieldSmokeStatus,
      'evidenceIntakeStatus '+item.evidenceIntakeStatus,item.fieldSmokeCredentialStatus,'credentialMaterialExposed false',
      'rawEvidenceMaterialExposed false','endpointCredentialFieldPassClaimed false'));
    for (const condition of item.preconditions) {
      await visible(card.locator('[data-evidence-intake-precondition="'+condition.type+'"]'),condition.status,condition.detail);
    }
  }
  assert.doesNotMatch(await panel.innerText(),/\.jpg|manifest\.json|rtsp:\/\/|passwordHash|tokenHash/i);
  return {summary,badges,cards,model};
}
async function draft(page,base,model) {
  const item = verifyDraft(model);
  const card = page.locator('[data-approval-gated-rule-draft-event="desk-both"]');
  const blocked = one(model.items,row => row.eventId === 'desk-missing');
  fields(blocked,{approvalState:'blocked',validationState:'blocked'});
  const blockedText = await visible(page.locator('[data-approval-gated-rule-draft-event=desk-missing]'),'approvalState blocked','validationSummary blocked');
  const before = await visible(card,'approval-required','validationSummary ready-for-approval','noAutoSave true','noAutoApply true','not-run');
  const link = card.locator('[data-approval-gated-rule-draft-route]');
  const href = await link.getAttribute('href');
  assert.equal(href,item.stagedDraft.manualDraftRoute);
  const [response] = await Promise.all([page.waitForResponse(r => r.url() === base+href && r.request().isNavigationRequest()),link.click()]);
  assert.equal(response.status(),200);
  assert.equal(page.url(),base+href);
  await page.getByTestId('ops-rules-page').waitFor();
  const technical=page.locator('#rule-drafts[open] [data-open-draft="approval"] > details');
  assert.equal(await technical.count(),1);
  if(!await technical.evaluate(node=>node.open))await technical.locator(':scope > summary').click();
  const after = await visible(page.locator('#opsApprovalGatedRuleDraftRows [data-approval-state="approval-required"]'),
    id,'validation summary required','manual approval required','noAutoSave true','noAutoApply true','fullReplayEngineExecuted false');
  return {item,blocked,blockedText,before,href,status:response.status(),after};
}

export async function prepareSupplement(directory,sources,binary) {
  const events = await import('./events_browser.mjs');
  const {seedVlmRuleSuggestionFixture} = await import('../../scripts/internal/v390_ui_case_runtime.mjs');
  const input = events.prepareRecordingInput(directory,sources,binary,{viewerStream:true});
  const file = path.join(directory,'events.vlm-observations.jsonl');
  assert(!fs.existsSync(file));
  seedVlmRuleSuggestionFixture(file,{eventId:id,sourceId:'9001'});
  return {...input,syntheticEvent:true,observationSha256:hash(file)};
}

// 합성 사건의 독립 시간과 기존 녹화 seed를 기준으로 실제 두 바이트열과 원본 연결을 검증한다.
export function verifyOriginal(input,result) {
  fields(result,{channelId:'9001',incomplete:false,items:[{kind:'original',segmentId:input.segment}]});
}

async function mediaReadback(admin,input) {
  const query = new URLSearchParams({eventId:id,channelId:'9001',updateTime:String(input.anchor+1000)});
  const files = '/ops/api/recordings/event-files?'+query;
  const original = await request(admin,files);
  const result = await original.json();
  verifyOriginal(input,result);
  const assets = [];
  for (const [kind,mime] of [['snapshot','image/jpeg'],['clip','video/webm']]) {
    const route = '/ops/api/events/media?'+query+'&kind='+kind;
    const response = await request(admin,route);
    const bytes = await response.body();
    const contentType = response.headers()['content-type'];
    assert.equal(contentType.split(';')[0],mime);
    const sha256 = digest(bytes);
    assert.equal(sha256,input[kind]);
    assets.push({route,status:response.status(),contentType,bytes:bytes.length,sha256});
  }
  return {syntheticEvent:input.syntheticEvent,files,status:original.status(),result,assets};
}

export function verifyViewerEvent(data,anchor) {
  assert.equal(data.ok,true);
  fields(data.view,{viewId:'9001',sourceId:'9001'});
  fields(data.events,{provided:true,storageEnabled:true,error:''});
  const event = one(data.events.recent,item => item.eventId === id);
  fields(event,{eventType:'Intrusion',status:'ended',startTime:anchor,updateTime:anchor+1000,endTime:anchor+1000});
  return event;
}

// 응답의 키와 값, 숨겨진 노드와 속성에서도 두 별칭 및 운영자 전용 자료를 검사한다.
export function verifyViewerText(text,source) {
  assert(source.file && source.canonicalSourceKey === 'file:'+source.file);
  const privateValues = [incident.incidentId,incident.incidentStatus,incident.actionTarget,incident.note,
    correction.correctedFeatureLabel,...correction.featureAliases,correction.reanalysisReason,
    source.canonicalSourceKey,path.basename(source.file),'desk-both.snapshot.jpg','event-clip.webm','desk-both.clip'];
  const normalized = text.replace(/%([0-9a-f]{2})/gi,(_,hex) => String.fromCharCode(parseInt(hex,16))).toLowerCase();
  for (const value of privateValues) assert(!normalized.includes(value.toLowerCase()),'private viewer value');
  assert(!/incidentId|incidentStatus|incidentWorkflow|actionTarget|correctedFeatureLabel|featureAliases|reanalysisRequested|reanalysisReason|canonicalSourceKey|passwordHash|tokenHash|rtsp:\/\/|"note"\s*:/i.test(normalized),'private viewer field');
}

// 거부 응답의 원문 지문과 실제 오류 문구를 함께 남긴다. HTML의 공통 스타일과 스크립트는 요약에서 제외한다.
export function denialReadback(bytes,contentType,source) {
  const text = bytes.toString();
  verifyViewerText(text,source);
  let reason;
  if (contentType.includes('json')) {
    const body = JSON.parse(text);
    verifyViewerText(JSON.stringify(body),source);
    reason = body.error;
  } else {
    assert.match(contentType,/text\/html/);
    assert.match(text,/<h1>접근 거부<\/h1>/);
    reason = text.match(/<h1>접근 거부<\/h1>\s*<p>([^<]+)<\/p>/)?.[1];
  }
  assert(typeof reason === 'string' && reason.trim().length>0);
  return {contentType,reason,bytes:bytes.length,bodySha256:digest(bytes),privateMaterialFound:false};
}


// 운영 검토와 독립적으로도 같은 시청자 화면과 이동을 검사할 수 있다.
export async function verifyViewerNavigation(viewer,runtime,seed,input,record,capture) {
    const base=runtime.httpBase;
    const viewId = runtime.auth.defaultViewId;
    assert.equal(viewId,'9001');
    const api = base+'/client/api/views/'+encodeURIComponent(viewId);
    const [dashboard,document] = await Promise.all([
      viewer.waitForResponse(r => r.url() === api+'/dashboard' && r.request().method() === 'GET'),
      viewer.goto(base+'/client/dashboard#view='+encodeURIComponent(viewId)),
    ]);
    assert.equal(document.status(),200);
    assert.equal(new URL(viewer.url()).pathname,'/client/dashboard');
    await viewer.getByTestId('client-dashboard-shell').waitFor();
    // 같은 시각과 종류가 세 건이다. 응답에서 확인한 ID의 실제 행 순서도 결속한다.
    const index=(await dashboard.json()).events.recent.findIndex(event=>event.eventId===id);
    assert(index>=0);
    const card='button[data-client-event]:nth-child('+(index+1)+'):has(time[datetime="'+new Date(input.anchor+1000).toISOString()+'"])';
    record('viewer-dashboard',await viewerReadback(viewer,dashboard,seed,input,false));
    await capture(viewer,'viewer-dashboard',card);
    const href = '/client/events#'+new URLSearchParams({view:viewId,event:id});
    const [detail] = await Promise.all([
      viewer.waitForResponse(r => r.url() === api+'/events?limit=20' && r.request().method() === 'GET'),
      viewer.locator(card).click(),
    ]);
    await viewer.waitForURL(base+href);
    record('viewer-events',await viewerReadback(viewer,detail,seed,input,true));
    await capture(viewer,'viewer-events','button[data-client-event][aria-current=true]');
}

async function viewerReadback(page,response,source,input,selected) {
  assert.equal(response.status(),200);
  const bytes = await response.body();
  verifyViewerText(bytes.toString(),source);
  const viewerData = JSON.parse(bytes);
  verifyViewerText(JSON.stringify(viewerData),source);
  const event = verifyViewerEvent(viewerData,input.anchor);
  const card = page.locator('button[data-client-event]').nth(viewerData.events.recent.indexOf(event));
  await card.waitFor();
  assert.equal(await card.count(),1);
  assert.equal(await card.getAttribute('data-client-event'),'');
  assert(!((await page.locator('main').innerHTML()).includes(id)));
  const type = await card.locator('strong').innerText();
  assert.equal(type,'구역 침입');
  assert.equal(await card.locator('time').getAttribute('datetime'),new Date(event.updateTime).toISOString());
  const time = await card.locator('time').innerText();
  const expectedTime = await page.evaluate(ms => new Intl.DateTimeFormat('ko-KR',{
    timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',
  }).format(ms),input.anchor+1000);
  assert.equal(time,expectedTime);
  const indexes = await page.locator('button[data-client-event]').evaluateAll(nodes =>
    nodes.flatMap((n,i)=>n.getAttribute('aria-current')==='true'?[i]:[]));
  const current = indexes.map(i=>viewerData.events.recent[i].eventId);
  assert.deepEqual(current,selected ? [id] : []);
  const focused = await card.evaluate(node => document.activeElement === node);
  if (selected) assert(focused);
  const viewerText = await page.locator('body').innerText();
  verifyViewerText(viewerText,source);
  const surface = await page.locator('body').evaluate(body => [body,...body.querySelectorAll('*')].map(node => ({
    attributes:Array.from(node.attributes,a => [a.name,a.value]),
    text:node.matches('script,style') ? [] : Array.from(node.childNodes).filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent),
    value:node.matches('input,textarea,select') ? node.value : undefined,
  })));
  const serialized = JSON.stringify(surface);
  verifyViewerText(serialized,source);
  return {viewId:viewerData.view.viewId,route:page.url(),response:response.url(),status:response.status(),
    responseSha256:digest(bytes),viewerData,viewerText,type,time,current,focused,
    examinedNodes:surface.length,surfaceSha256:digest(serialized)};
}

// 같은 검토 전후에만 허용된 전송을 원본 바이트에서 다시 판독한다.
// 전송 전후 사이에서 같은 제품의 운영자 호출을 측정한다. 공식 화면 조작은 별도로 판독한다.
const dryRoute='/ops/api/alerts/deliveries/dry-run';
const trendRoutes=['/ops/api/runtime/status','/ops/api/source-health','/ops/api/events/status?limit=5&includeArchives=1'];
const dryDraft={id:'transport-draft-038',label:'draft-only-038',kind:'webhook',enabled:true,
  endpoint:'https://alerts.example.invalid/transport-draft-038',retryMax:3,retryBackoffMs:2000};
export function verifyTransportActions(actions,eventId){
  const {before,after,request,response,dashboard,role}=actions;
  assert.equal(role,'operator');
  assert.deepEqual(request,{method:'POST',route:dryRoute,body:{...dryDraft,eventId}});
  fields(response,{route:dryRoute,status:200});
  const payload=JSON.parse(originalBytes(response));
  fields(payload,{schema:'media-server.ops.alert-delivery-dry-run.v1',status:'ops-alert-delivery-dry-run',
    dryRun:true,externalDeliveryPerformed:false,eventPostPayloadChanged:false});
  assert.equal(payload.audit.action,'alert-delivery-dry-run');
  assert.equal(payload.contract.separateFromEventPostPayload,true);
  const preview=one(payload.payloadPreviews,()=>true);
  fields(preview,{schema:'media-server.ops.alert-delivery-payload-preview.v1',deliveryId:dryDraft.id,
    kind:dryDraft.kind,label:dryDraft.label,payloadRedacted:true,externalDeliveryPerformed:false,eventPostPayloadChanged:false});
  fields(preview.event,{eventId,eventType:'intrusion',sourceId:'sample'});
  fields(preview.body,{...preview.event,deliveryId:dryDraft.id,kind:dryDraft.kind,endpoint:'[redacted-alert-target]'});
  assert(!originalBytes(response).toString().includes(dryDraft.endpoint));
  const attempt=JSON.parse(originalBytes(actions.attempt));
  assert.deepEqual(attempt,payload.attempts[0]);
  fields(attempt,{status:'dry-run',transport:'dry-run',kind:dryDraft.kind,retryPolicy:{
    maxAttempts:dryDraft.retryMax,backoffMs:dryDraft.retryBackoffMs,bounded:true}});
  assert(Number.isSafeInteger(attempt.attemptedAtMs) && attempt.attemptedAtMs>0);
  assert.equal(before.targets,after.targets);
  if(before.targets!==null)assert.match(before.targets,/^[0-9a-f]{64}$/);
  fields(one(payload.attempts,()=>true),{schema:'media-server.ops.alert-delivery-attempt.v1',
    deliveryId:dryDraft.id,eventId,dryRun:true,externalDeliveryPerformed:false,eventPostPayloadChanged:false,payloadPreview:preview});
  assert.deepEqual(dashboard.map(row=>row.route),trendRoutes);
  for(const row of dashboard){
    assert.equal(row.status,200);
    const value=JSON.parse(originalBytes(row));
    assert(value && typeof value==='object' && value.ok!==false);
    if(row.route===trendRoutes[0])assert(value.sessionManager && value.sourceLifecycle && value.webrtcHttp);
    if(row.route===trendRoutes[1])assert(Array.isArray(value.sourceHealth));
    if(row.route===trendRoutes[2])assert(Array.isArray(value.records?.records));
  }
  for(const state of [before,after]){
    fields(state.client,{route:viewerEvents,status:200});
    verifyClientTransport(JSON.parse(originalBytes(state.client)),[...reviewMarkers(),dryDraft.id,dryDraft.label]);
    assert.deepEqual(Object.keys(state.stores).sort(),['analysis.json','events.jsonl','sources.json','views.json']);
    for(const sha of Object.values(state.stores))assert.match(sha,/^[0-9a-f]{64}$/);
  }
  assert.deepEqual(before.stores,after.stores);
  assert.deepEqual(JSON.parse(originalBytes(before.client)),JSON.parse(originalBytes(after.client)));
  return [dryDraft.id,dryDraft.label,dryDraft.endpoint,payload.schema,preview.schema,payload.attempts[0].schema];
}

export function verifyReviewTransports(read) {
  const {verifyReviewEventWire,bindReviewEventPost,verifyReviewMetadataTranscript,verifyReviewRtspFrames}=transport;
  const json=name=>JSON.parse(read('supplement-'+name+'.json'));
  const record=json('event-post');
  const {review,cleanup}=record;
  const markers=reviewMarkers();
  if(review.transportActions){
    markers.push(...verifyTransportActions(review.transportActions,review.eventId));
    assert.equal(review.transportActions.before.stores['events.jsonl'],record.before.ledger.after.sha256);
  }
  const operator = json('operator');
  assert.equal(operator.role,'operator');
  const beforeRows = verifyReviewLedger(record.before.ledger);
  assert.equal(record.before.records[0].eventId,review.eventId);
  verifyReviewJourney(review,beforeRows,record.before.ledger.target);
  verifyReviewBoundary(review,record.before.ledger.after.sha256,operator.username);
  assert.equal(record.ruleBeforeReviewSha256,record.ruleAfterReviewSha256);
  assert.match(record.ruleBeforeReviewSha256,/^[0-9a-f]{64}$/);
  assert.equal(record.eventLedgerBeforeAfterReviewSha256,record.before.ledger.after.sha256);
  assert.equal(record.after.ledger.before.sha256,record.before.ledger.after.sha256);
  assert.deepEqual(record.reviewStatus.body,record.before.postStatus.body);
  assert.deepEqual(json('event-post-resources'),{aliases:0,peers:0,sessions:0,resources:0,taps:0});
  assert(cleanup.tap.status===404 && cleanup.rule.status===404);
  transport.verifyReviewReturn(cleanup.lifecycle,'event-post');
  const wires=read('supplement-event-post-wire.jsonl').toString().trimEnd().split('\n').map(line=>JSON.parse(line));
  const ids=new Set();
  let cursor=0,interval;
  const key=json('event-post-dispatch-before').body.result.sourceKey;
  assert(key.startsWith('file::') && key.endsWith('/imports/va_tracking_event_1280x720_30fps_h264.mp4'));
  const transcript=(value,kind,tapId,ruleId=kind==='datachannel'?'9762':'9761')=>{
    const frames=value.frames.map(frame=>Buffer.from(frame.bodyBase64,'base64').toString());
    assert.deepEqual(value,verifyReviewMetadataTranscript(frames,{transport:kind,sourceKey:key,
      privateValues:markers,tapId,ruleId}));
  };
  for(const phase of ['before','after']) {
    const dispatch=json('event-post-dispatch-'+phase), step=record[phase];
    assert(dispatch.status===200 && dispatch.sha256===step.dispatchSha256 && dispatch.body.result.sourceKey===key);
    assertReviewEventTransport(dispatch.body,markers);
    const original=Buffer.from(dispatch.bodyBase64,'base64');
    assert.equal(digest(original),dispatch.sha256);
    assert.deepEqual(JSON.parse(original),dispatch.body);
    const ledgerRows = phase==='before'?beforeRows:verifyReviewLedger(step.ledger);
    const ledgerLines = originalBytes(step.ledger.after).toString('utf8').split('\n').filter(line=>line.trim());
    assert.deepEqual(step.records.map(row=>row.eventId),step.ledger.addedIds);
    const pending=new Map(step.records.map(row=>{
      const line=originalBytes(row);
      const index = step.ledger.orderedIds.indexOf(row.eventId);
      assert.equal(line.toString(),ledgerLines[index]);
      assert.deepEqual(row.record,ledgerRows[index]);
      assert.deepEqual(JSON.parse(line),row.record);
      assert.equal(row.eventId,row.record.eventId);
      return [row.eventId,row.record];
    }));
    assert(step.records.length && pending.size===step.records.length && step.wireOrdinals.length===pending.size);
    const wireMatches = [];
    for(const ordinal of step.wireOrdinals) {
      const row=wires[cursor++];
      assert(ordinal===cursor && ordinal===row.ordinal && row.method==='POST' && row.path==='/review-event-post' && row.status===200);
      const bytes=Buffer.from(row.bodyBase64,'base64');
      assert(bytes.length===row.bytes && digest(bytes)===row.sha256);
      const payload=verifyReviewEventWire(bytes,markers);
      assert(!ids.has(payload.eventId) && payload.timestampMs>=dispatch.started && row.receivedMs>=payload.timestampMs);
      ids.add(payload.eventId);
      const stored=one([...pending.values()],r=>r.updateTime===Math.trunc(payload.source.pts/1000000) &&
        r.trackId===payload.object.trackId && r.classId===payload.object.classId);
      wireMatches.push({ordinal,wireEventId:payload.eventId,eventRecordId:stored.eventId});
      assert(pending.delete(stored.eventId));
      assertReviewEventTransport(stored,markers);
      bindReviewEventPost(dispatch.body,payload,stored);
    }
    assert.deepEqual(step.ledger.wireMatches,wireMatches);
    const metadata=json('event-post-metadata-'+phase);
    assert.deepEqual(metadata.denied.map(row=>row.status),[403,403]);
    for(const field of ['activeSseClients','activeWebSocketClients']) {
      assert(metadata.active[field]===1 && metadata.returned[field]===0);
    }
    for(const kind of ['sse','ws']) transcript(metadata[kind],kind);
    const peer=json('review-webrtc-'+phase);
    assert(peer.active.label==='va-metadata' && peer.active.sent>=peer.dataChannel.frames.length &&
      peer.player.frames>1 && peer.returned.remainingChannels===0);
    assert.equal(peer.ruleId,'9762');
    assert(peer.returned.deleteRequested===true && peer.returned.staleIceStatus===404);
    assert.deepEqual(peer.returned.subscriptions,{sessions:0,resources:0,taps:0});
    assert.deepEqual(peer.journal.map(row=>[row.method,row.status]),
      [['GET',404],['PUT',200],['GET',200],['DELETE',200],['GET',404]]);
    transcript(peer.dataChannel,'datachannel',peer.active.tapId);
    if(phase==='after' && peer.interval){
      interval=peer.interval;
      markers.push(...verifyTransportActions(interval.actions,review.eventId));
      const {side,start,finish,data}=interval;
      assert.deepEqual(side.denied.map(row=>row.status),[403,403]);
      for(const field of ['activeSseClients','activeWebSocketClients'])
        assert(side.active[field]===1 && side.returned[field]===0);
      for(const [kind,begin,end,stream] of [['sse',side.start.sse,side.finish.sse,side.sse],
        ['ws',side.start.ws,side.finish.ws,side.ws],['datachannel',start,finish,data]]){
        assert(Number.isSafeInteger(begin) && Number.isSafeInteger(end) && begin>0 && begin<=end &&
          end<stream.frames.length,'transport did not span the action');
        transcript(stream,kind,peer.active.tapId,kind==='datachannel'?null:'9762');
        assert(stream.fresh[0]<begin && stream.fresh.at(-1)>=end,'no progress across operation');
      }
    }
    const rtsp=json('review-rtsp-'+phase);
    transport.verifyReviewReturn(peer.returned.lifecycle,'webrtc-'+phase);
    transport.verifyReviewReturn(rtsp.lifecycle,'rtsp-'+phase);
    for(const initial of [rtsp.initial,peer.before]){
      assert.deepEqual(transport.reviewReturnFields({...initial,elapsedMs:0}),{busy:[],remaining:[]});
    }
    const {elapsedMs,...last}=rtsp.countersSeen.at(-1);
    assert(Number.isFinite(elapsedMs)&&elapsedMs>=0&&elapsedMs<=9000);
    assert.deepEqual(last,rtsp.returned);
    assert(rtsp.returned.rtspAppsrcPushOkCount>=rtsp.before.rtspAppsrcPushOkCount+3);
    const raw=Buffer.from(rtsp.framehashBase64,'base64');
    assert(rtsp.transport==='tcp' && key.endsWith('/'+rtsp.file) && digest(raw)===rtsp.framehashSha256);
    fields(rtsp,verifyReviewRtspFrames(raw.toString()));
    for(const suffix of ['Started','Destroyed']) {
      const field='rtspEgressSession'+suffix+'Count';
      assert.equal(rtsp.returned[field],rtsp.before[field]+1);
    }
  }
  assert.equal(cursor,wires.length);
  return interval && review.transportActions;

}

const reviewMarkers=()=>[incident.incidentId,incident.incidentStatus,incident.actionTarget,incident.note,
  correction.correctedFeatureLabel,...correction.featureAliases,correction.reanalysisReason,
  'review-post-only-incident','review-post-only-note','review-post-only-action'];

export async function observeSupplement(browser,handle,isolate,dir,input,eventPostReceiver,localIcePort) {
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(runtime.fixtureMode,false);
  const {roles} = JSON.parse(fs.readFileSync(runtime.roleStateMapPath));
  const contexts = [], errors = [], rejected = [], writes = [];
  const record = (name,data) => fs.writeFileSync(path.join(dir,'supplement-'+name+'.json'),JSON.stringify(data,null,2),{flag:'wx',mode:0o600});
  const stores = () => Object.fromEntries([runtime.eventStoragePath,...['sources','views','analysis'].map(k => runtime.registrySeedPayloadPaths[k])].map(file => [path.basename(file),hash(file)]));
  const lines = name => fs.readFileSync(one(runtime.stateFiles,file => path.basename(file) === name),'utf8').trim().split('\n').map(JSON.parse);
  async function role(name) {
    const context = await browser.newContext({storageState:roles[name],serviceWorkers:'block',locale:'ko-KR',
      ...(name === 'viewer' && {timezoneId:'UTC'}),viewport:{width:1600,height:1000}});
    contexts.push(context);
    const blocked = await isolate(context,base);
    rejected.push(blocked);
    const who = await context.request.get(base+'/auth/whoami',{maxRedirects:0});
    assert.equal(who.status(),200);
    const principal = await who.json();
    fields(principal,{authenticated:true,role:name,username:runtime.auth.usernames[name]});
    record(name,{role:principal.role,username:principal.username});
    const page = await context.newPage();
    if (name!=='viewer') await page.addInitScript(installEventPageObservation);
    page.on('pageerror',error => errors.push(error.name));
    page.on('request',r => {
      if (!['GET','HEAD','OPTIONS'].includes(r.method())) writes.push([name,r.method(),new URL(r.url()).pathname]);
    });
    return page;
  }
  // 각 화면을 관측 당시의 주소와 함께 보존한다. 종료 전 자료만으로 합격을 만들지 않는다.
  async function capture(page,name,selector) {
    const control = page.locator(selector);
    await control.waitFor({state:'visible'});
    await control.scrollIntoViewIfNeeded();
    const file = path.join(dir,'supplement-'+name+'.png');
    await control.screenshot({path:file});
    record(name+'-screen',{route:new URL(page.url()).pathname,selector,sha256:hash(file)});
  }
  let failure;
  try {
    const admin = await role('admin');
    async function resources() {
      const response = await admin.request.get(base+'/ops/api/runtime/status',{maxRedirects:0});
      assert.equal(response.status(),200);
      const counts = ruleResourceCounts((await response.json()).sourceLifecycle);
      assert.deepEqual(counts,{aliases:0,peers:0,sessions:0,resources:0,taps:0});
      return counts;
    }
    const initialResources = await resources();
    const before = stores();
    assert.equal(input.syntheticEvent,true);
    assert.equal(hash(runtime.eventStoragePath),input.eventsSha256);
    const registry = JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources));
    const seed = one(registry.sources,s => s.sourceId === '9001');
    const stored = one(lines('events.jsonl'),event => event.eventId === id);
    fields(stored,{sourceId:'9001',channelId:'9001',streamId:seed.canonicalSourceKey,updateTime:input.anchor+1000});
    for (const file of [stored.snapshotPath.replace(/\.jpg$/,'.json'),stored.clipPath]) {
      fields(JSON.parse(fs.readFileSync(file)),{eventId:id,channelId:stored.channelId,sourceId:stored.sourceId,
        streamId:stored.streamId,timestampMs:stored.updateTime});
    }
    const operator = await role('operator');
    await open(operator,base,'/ops/sources');
    await operator.getByTestId('ops-sources-page').waitFor();
    const channel = operator.locator('tr').filter({has:operator.locator('[data-view-channel="9001"]')});
    const status = await visible(channel.locator('.camera-enabled'));
    assert.match(status.trim(),/^(활성|Enabled|Active)$/);
    const source = one((await (await request(operator,'/ops/api/sources')).json()).sources,s => s.sourceId === '9001');
    assert.equal(source.enabled,true);
    record('SRC-032',{status,sourceId:source.sourceId,enabled:source.enabled});
    await capture(operator,'sources','tr:has([data-view-channel="9001"])');
    const initial = await readEvents(operator,base);
    assert.equal(one(initial.records,r => r.event.eventId === id).review.reanalysisRequested,false);
    const catalog = async () => (await request(operator,'/ops/api/rules/catalog')).json();
    const prior = await catalog();
    verifyDraft(initial.approvalGatedRuleDraftReadiness);
    await fillReview(operator,id,expected);
    const saved = await collectEventPage(operator,base,'automatic',0,()=>save(operator));
    record('mutation',saved.result);
    assert(saved.attempt.dom.summaryAtLoading.includes(id+' review 저장됨'));
    const current = await readEvents(operator,base);
    await visible(operator.locator('[data-operator-feature-correction-event=desk-both]'),correction.correctedFeatureLabel);
    const persisted = one(lines('.media_server.event_reviews.jsonl'),r => r.eventId === id);
    fields(persisted,expected);
    record('EVT-061',{...await readCorrection(operator,current),persisted});
    record('VMS-CHANNELS-INTAKE-READBACK',await intake(operator,current.evidenceIntakeFieldReadiness));
    await capture(operator,'correction','[data-event-review-row][data-event-id=desk-both]');
    await capture(operator,'intake','[data-testid=ops-evidence-intake-field-readiness]');
    record('RULE-104',await draft(operator,base,current.approvalGatedRuleDraftReadiness));
    const later = await catalog();
    assert.deepEqual(later,prior);
    record('catalog',{before:prior,after:later});
    await capture(operator,'draft','#opsApprovalGatedRuleDraftRows [data-approval-state=approval-required]');
    const data = await readEvents(admin,base);
    fields(one(data.records,r => r.event.eventId === id).review,expected);
    assert.equal(await control(admin,'incidentStatus').inputValue(),incident.incidentStatus);
    assert.equal(await control(admin,'note').inputValue(),incident.note);
    const corrections = await (await request(admin,audit+'?eventId='+encodeURIComponent(id))).json();
    const corrected = correctionAudit(corrections.entries,lines('.media_server.ops_audit.jsonl'),runtime.auth.usernames.operator);
    const query = new URLSearchParams({area:'events',action:corrected.action,target:'event:'+id});
    const filtered = await (await request(admin,audit+'?'+query)).json();
    assert.deepEqual(filtered.entries,[corrected]);
    record('correction-audit',{corrected,query:query.toString(),filtered:filtered.entries});
    const entries = (await (await request(admin,audit+'?area=events&action=incident-action-update')).json()).entries;
    const entry = one(entries,e => e.action === 'incident-action-update' && e.target === incident.incidentId);
    fields(entry,{role:'operator',actor:runtime.auth.usernames.operator});
    fields(entry.after,{eventId:id,incidentStatus:incident.incidentStatus,actionTarget:incident.actionTarget});
    const disk = one(lines('.media_server.ops_audit.jsonl'),e => e.id === entry.id);
    assert.deepEqual(disk,entry);
    const auditPanel = admin.locator('#event-review-audit-list');
    const auditText = await visible(auditPanel,incident.incidentId);
    record('SAFE-041',{entry,auditText,incidentStatus:await control(admin,'incidentStatus').inputValue()});
    await capture(admin,'audit','#event-review-audit-list');
    const media = await mediaReadback(admin,input);
    record('admin-media',media);
    const viewer = await role('viewer');
    await verifyViewerNavigation(viewer,runtime,seed,input,record,capture);
    const denied = [];
    for (const route of [reviews,audit,'/ops/events',media.files,...media.assets.map(asset => asset.route)]) {
      const response = await request(viewer,route,403);
      const bytes = await response.body();
      const contentType = response.headers()['content-type'];
      denied.push({route,status:response.status(),...denialReadback(bytes,contentType,seed)});
    }
    const after = stores();
    assert.deepEqual(after,before);
    assert.deepEqual(writes,[['operator','PUT',reviews+'/'+id]]);
    record('boundary',{before,after,writes,denied,initialResources,finalResources:await resources()});
    assert(eventPostReceiver,'missing owned event POST receiver');
    const markers = reviewMarkers();
    const transportFile = 'imports/va_tracking_event_1280x720_30fps_h264.mp4';
    const transportSource = one(registry.sources,item => item.enabled && item.kind === 'file' && item.file === transportFile);
    const published = JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.views));
    const transportView = one(published.views,item => item.enabled && item.sourceId === transportSource.sourceId &&
      item.allowedOverlayModes.includes('va-overlay'));
    const sourceKey = 'file::'+fs.realpathSync(new URL('../../video/'+transportFile,import.meta.url));
    record('review-rtsp-before',await observeReviewRtsp(admin.request,runtime,'before',record));
    // 실제 Client와 동일한 세션 DELETE 관찰자를 페이지 생성 전에 설치한다.
    assert(Number.isInteger(localIcePort) && localIcePort>0);
    const {context:playerContext,blocked}=await roleContext(browser,runtime,'admin',isolate);
    contexts.push(playerContext);
    rejected.push(blocked);
    await observeLocalMedia(playerContext,runtime,localIcePort,blocked);
    await playerContext.addInitScript(installReviewDataChannelObservation,{privateValues:markers,forbidden:reviewPostFields.source});
    const measureActions=async eventId=>{
        const folder=path.dirname(runtime.registrySeedPayloadPaths.sources);
        const targets=path.join(folder,'.media_server.alert_deliveries.jsonl');
        const attempts=path.join(folder,'.media_server.alert_delivery_attempts.jsonl');
        const prior=fs.existsSync(attempts)?fs.readFileSync(attempts):Buffer.alloc(0);
        const snapshot=async()=>({stores:stores(),client:await readHttp(viewer,viewerEvents),
          targets:fs.existsSync(targets)?hash(targets):null});
        const before=await snapshot();
        const request={method:'POST',route:dryRoute,body:{...dryDraft,eventId}};
        const dry=await operator.request.post(base+dryRoute,{data:request.body,maxRedirects:0});
        const response={route:new URL(dry.url()).pathname,status:dry.status(),...original(await dry.body())};
        const dashboard=[];
        for(const route of trendRoutes)dashboard.push(await readHttp(operator,route));
        const updated=fs.readFileSync(attempts);
        assert(updated.subarray(0,prior.length).equals(prior));
        const line=updated.subarray(prior.length);
        assert(line.at(-1)===10 && line.indexOf(10)===line.length-1);
        const actions={role:'operator',request,response,dashboard,before,after:await snapshot(),attempt:original(line)};
        verifyTransportActions(actions,eventId);
        return actions;
    };
    let reviewedEvent;
    const transportIntervalProgress=(sample,last)=>eventually(async()=>{
      const value=await sample();
      return value.frame>last && value;
    },'DataChannel did not progress across operation');
    const interval=async(tapId,sample)=>{
      let actions,start,finish;
      const during=async()=>{
        assert(!actions,'repeated transport action');
        await sample('start');
        start=(await transportIntervalProgress(sample,-1)).count;
        actions=await measureActions(reviewedEvent);
        const end=await sample();
        finish=end.count;
        await transportIntervalProgress(sample,end.frame);
      };
      const side=await observeReviewTapMetadata(admin,viewer,runtime,{tapId,sourceKey,privateValues:markers,during});
      const frames=await sample('stop');
      assert(start>0 && finish<frames.length);
      const data=transport.verifyReviewMetadataTranscript(frames,{transport:'datachannel',tapId,sourceKey,privateValues:markers});
      return {actions,side,start,finish,data};
    };
    const mediaReview=async phase=>{
      const page=await playerContext.newPage();
      page.on('pageerror',error=>errors.push(error.name));
      try {
        record('review-webrtc-'+phase,await observeReviewWebRtc(page,runtime,transportView.viewId,sourceKey,markers,phase,record,phase==='after'?interval:null));
      } finally {await page.close();}
    };
    await mediaReview('before');
    await observeReviewEventPost(admin.request,runtime,eventPostReceiver,markers,async (eventId,ledger) => {
      reviewedEvent=eventId;
      const witness = {eventId,entry:[],refresh:[],reentry:[],auditRows:[],viewerDenials:[]};
      const rawRows = (name,match)=>{
        const file = one(runtime.stateFiles,file=>path.basename(file)===name);
        const line = one(fs.readFileSync(file,'utf8').split('\n').filter(Boolean),line=>match(JSON.parse(line)));
        return original(Buffer.from(line));
      };
      const protectedState = async()=>{
        const runtime = await readHttp(admin,'/ops/api/runtime/status');
        const resources = ruleResourceCounts(JSON.parse(originalBytes(runtime)).sourceLifecycle);
        return {stores:stores(),runtime,resources,registries:await Promise.all(protectedRoutes.map(route=>readHttp(operator,route)))};
      };
      try {
        const ledgerRows = verifyReviewLedger(ledger);
        const entered = await selectReviewPage(operator,base,eventId,ledgerRows,witness.entry);
        const beforeWrite = writes.length;
        witness.protectedBefore = await protectedState();
        witness.viewerBefore = await readHttp(viewer,viewerEvents);
        await fillReview(operator,eventId,postReview);
        witness.input = await readReviewForm(operator,eventId);
        const auto = await collectEventPage(operator,base,'automatic',entered.attempt.offset,
          ()=>save(operator,eventId,postReview,evidence=>{witness.mutation=evidence;}),witness.refresh,ledgerRows);
        witness.mutation = auto.result;
        witness.automatic = auto.attempt;
        witness.automaticForm = await reviewForm(operator,eventId,auto.correctionIds);
        const fresh = await selectReviewPage(operator,base,eventId,ledgerRows,witness.reentry);
        witness.reentryForm = await reviewForm(operator,eventId,fresh.correctionIds);
        witness.independent = await readHttp(operator,filteredReviewRoute(eventId));
        witness.readbackSha256 = witness.independent.sha256;
        const filtered = JSON.parse(originalBytes(witness.independent));
        witness.viewModel = one(filtered.operatorFeatureCorrection.items,item=>item.eventId===eventId);
        witness.persistedRaw = rawRows('.media_server.event_reviews.jsonl',item=>item.eventId===eventId);
        witness.persisted = JSON.parse(originalBytes(witness.persistedRaw));
        for (const [action,target] of [['operator-feature-correction-update','event:'+eventId],
          ['incident-action-update',postReview.incidentId]]) {
          const query = new URLSearchParams({area:'events',action,target});
          const response = await readHttp(admin,audit+'?'+query);
          const evidence = {response,responseSha256:response.sha256};
          witness.auditRows.push(evidence);
          assert.equal(response.status,200);
          const entry = one(JSON.parse(originalBytes(response)).entries,row=>row.target===target && row.action===action);
          evidence.entry = entry;
          evidence.original = rawRows('.media_server.ops_audit.jsonl',item=>item.id===entry.id);
        }
        for (const route of viewerReviewRoutes(eventId)) {
          witness.viewerDenials.push(await readHttp(viewer,route));
        }
        witness.viewerAfter = await readHttp(viewer,viewerEvents);
        for (const observation of [witness.viewerBefore,witness.viewerAfter,...witness.viewerDenials]) {
          verifyViewerText(originalBytes(observation).toString(),seed);
        }
        witness.protectedAfter = await protectedState();
        witness.writes = writes.slice(beforeWrite);
        verifyReviewJourney(witness,ledgerRows,ledger.target);
        verifyReviewBoundary(witness,ledger.after.sha256,runtime.auth.usernames.operator);
        // 기존 before/after 전송·ledger·dispatcher·수신 건수 대조 안에서만 실행한다.
        witness.transportActions=await measureActions(eventId);
        const {refresh,...finished} = witness;
        return finished;
      } catch (error) {
        try { record('event-post-review-partial',witness); }
        catch (writeError) { console.error('Event POST review observation record failed',writeError); }
        throw error;
      }
    },record,parameters => observeReviewTapMetadata(admin,viewer,runtime,parameters));
    record('event-post-resources',await resources());
    await mediaReview('after');
    record('review-rtsp-after',await observeReviewRtsp(admin.request,runtime,'after',record));
    assert.deepEqual(errors,[]);
    assert.deepEqual(rejected.flat(),[]);
  } catch (error) {
    failure = error;
    try { record('first-failure',{message:error.message,stack:error.stack,errors,rejected,writes}); }
    catch (writeError) { console.error('Observation record failed',writeError); }
  }
  await finishContexts(contexts,failure,errors,rejected);
}

// 모든 종료를 기다리고 관측 중 최초 오류와 종료 중 추가 오류를 함께 보존한다.
export async function finishContexts(contexts,failure,errors,rejected) {
  const closed = await Promise.allSettled(contexts.map(async context => context.close()));
  const failures = closed.filter(item => item.status === 'rejected').map(item => item.reason);
  if (!failure) {
    try { assert.deepEqual(errors,[]); assert.deepEqual(rejected.flat(),[]); }
    catch (error) { failure = error; }
  }
  if (failure) failures.unshift(failure);
  if (failures.length) throw new AggregateError(failures,'Supplement observation or cleanup failed',{cause:failures[0]});
}
