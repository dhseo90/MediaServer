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
import {observeLocalMedia,roleContext} from './live_browser.mjs';

const id = 'desk-both';
const reviews = '/ops/api/events/reviews';
const audit = '/ops/api/audit';
const correction = {correctedFeatureLabel:'local-correction', featureAliases:['local-one','local-two'],
  reanalysisRequested:true, reanalysisReason:'local-reanalysis'};
const incident = {incidentId:'incident:desk-both', incidentStatus:'in-progress',
  actionTarget:'operator-follow-up', note:'local-private-note'};
const expected = {...incident,...correction};
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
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
async function open(page,base,route) {
  const response = await page.goto(base+route);
  assert.equal(response.status(),200);
  assert.equal(page.url(),base+route);
}
async function readEvents(page,base,observe) {
  const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === reviews &&
    r.request().method() === 'GET'),open(page,base,'/ops/events')]);
  assert.equal(response.status(),200);
  await page.getByTestId('ops-event-review-inbox').waitFor();
  const bytes = await response.body();
  if (observe) observe(digest(bytes));
  return JSON.parse(bytes);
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

async function save(page,eventId = id,values = expected) {
  assert.match(eventId,/^[a-zA-Z0-9_.:-]+$/);
  for (const [key,value] of Object.entries(values)) {
    const input = control(page,key,eventId);
    if (key === 'incidentStatus') await input.selectOption(value);
    else if (key === 'reanalysisRequested') await input.check();
    else await input.fill(Array.isArray(value) ? value.join(', ') : value);
  }
  const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === reviews+'/'+encodeURIComponent(eventId) &&
    r.request().method() === 'PUT'),row(page,eventId).locator('[data-event-review-save]').click()]);
  assert.equal(response.status(),200);
  const payload = response.request().postDataJSON();
  fields(payload,values);
  const bytes = await response.body();
  const saved = JSON.parse(bytes).review;
  fields(saved,values);
  return {path:new URL(response.url()).pathname,method:response.request().method(),status:response.status(),payload,saved,
    requestSha256:digest(response.request().postDataBuffer()),responseSha256:digest(bytes)};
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

async function viewerReadback(page,response,source,input,selected) {
  assert.equal(response.status(),200);
  const bytes = await response.body();
  verifyViewerText(bytes.toString(),source);
  const viewerData = JSON.parse(bytes);
  verifyViewerText(JSON.stringify(viewerData),source);
  const event = verifyViewerEvent(viewerData,input.anchor);
  const card = page.locator('[data-client-event="desk-both"]');
  await card.waitFor();
  assert.equal(await card.count(),1);
  const type = await card.locator('.meta .chip').first().innerText();
  assert.equal(type,event.eventType);
  const time = await card.locator('p').innerText();
  const expectedTime = await page.evaluate(ms => new Intl.DateTimeFormat('ko-KR',{
    timeZone:'UTC',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',
  }).format(ms),input.anchor+1000);
  assert.equal(time,expectedTime);
  const current = await page.locator('[data-client-event][aria-current=true]').evaluateAll(nodes => nodes.map(n => n.dataset.clientEvent));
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
export function verifyReviewTransports(read) {
  const {verifyReviewEventWire,bindReviewEventPost,verifyReviewMetadataTranscript,verifyReviewRtspFrames}=transport;
  const json=name=>JSON.parse(read('supplement-'+name+'.json'));
  const record=json('event-post');
  const {review,cleanup}=record;
  const markers=reviewMarkers();
  const {eventId}=review;
  assert(eventId && record.before.records[0].eventId===eventId && review.viewModel.eventId===eventId);
  fields(review.persisted,{eventId,...correction,incidentStatus:'in-progress',incidentId:'review-post-only-incident',
    actionTarget:'review-post-only-action',note:'review-post-only-note'});
  fields(review.viewModel,correction);
  assert.deepEqual(review.protectedBefore,review.protectedAfter);
  assert.deepEqual(review.auditRows.map(({entry})=>[entry.role,entry.action,entry.target,entry.after.eventId]),[
    ['operator','operator-feature-correction-update','event:'+eventId,eventId],
    ['operator','incident-action-update',review.persisted.incidentId,eventId]]);
  assert.deepEqual(record.reviewStatus.body,record.before.postStatus.body);
  assert(cleanup.tap.status===404 && cleanup.rule.status===404);
  transport.verifyReviewReturn(cleanup.lifecycle,'event-post');
  const wires=read('supplement-event-post-wire.jsonl').toString().trimEnd().split('\n').map(line=>JSON.parse(line));
  const ids=new Set();
  let cursor=0;
  const key=json('event-post-dispatch-before').body.result.sourceKey;
  assert(key.startsWith('file::') && key.endsWith('/imports/va_tracking_event_1280x720_30fps_h264.mp4'));
  const transcript=(value,kind,tapId)=>{
    const frames=value.frames.map(frame=>Buffer.from(frame.bodyBase64,'base64').toString());
    assert.deepEqual(value,verifyReviewMetadataTranscript(frames,{transport:kind,sourceKey:key,
      privateValues:markers,tapId,ruleId:kind==='datachannel'?'9762':'9761'}));
  };
  for(const phase of ['before','after']) {
    const dispatch=json('event-post-dispatch-'+phase), step=record[phase];
    assert(dispatch.status===200 && dispatch.sha256===step.dispatchSha256 && dispatch.body.result.sourceKey===key);
    assertReviewEventTransport(dispatch.body,markers);
    const original=Buffer.from(dispatch.bodyBase64,'base64');
    assert.equal(digest(original),dispatch.sha256);
    assert.deepEqual(JSON.parse(original),dispatch.body);
    const pending=new Map(step.records.map(row=>{
      const line=Buffer.from(row.bodyBase64,'base64');
      assert.equal(digest(line),row.sha256);
      assert.deepEqual(JSON.parse(line),row.record);
      assert.equal(row.eventId,row.record.eventId);
      return [row.eventId,row.record];
    }));
    assert(step.records.length && pending.size===step.records.length && step.wireOrdinals.length===pending.size);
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
      assert(pending.delete(stored.eventId));
      assertReviewEventTransport(stored,markers);
      bindReviewEventPost(dispatch.body,payload,stored);
    }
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
    const status = await visible(channel.locator('.channel-status-actions .chip'));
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
    record('mutation',await save(operator));
    await visible(operator.locator('[data-operator-feature-correction-event=desk-both]'),correction.correctedFeatureLabel);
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
    const card = '[data-client-event="desk-both"]';
    record('viewer-dashboard',await viewerReadback(viewer,dashboard,seed,input,false));
    await capture(viewer,'viewer-dashboard',card);
    const href = '/client/events#'+new URLSearchParams({view:viewId,event:id});
    const [detail] = await Promise.all([
      viewer.waitForResponse(r => r.url() === api+'/events?limit=20' && r.request().method() === 'GET'),
      viewer.locator(card+' a[href="'+href+'"]').click(),
    ]);
    await viewer.waitForURL(base+href);
    record('viewer-events',await viewerReadback(viewer,detail,seed,input,true));
    await capture(viewer,'viewer-events',card+'[aria-current=true]');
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
    const mediaReview=async phase=>{
      const page=await playerContext.newPage();
      page.on('pageerror',error=>errors.push(error.name));
      try {
        record('review-webrtc-'+phase,await observeReviewWebRtc(page,runtime,transportView.viewId,sourceKey,markers,phase,record));
      } finally {await page.close();}
    };
    await mediaReview('before');
    await observeReviewEventPost(admin.request,runtime,eventPostReceiver,markers,async eventId => {
      const input = {...correction,incidentId:'review-post-only-incident',incidentStatus:'in-progress',
        actionTarget:'review-post-only-action',note:'review-post-only-note'};
      await readEvents(operator,base);
      assert.equal(await row(operator,eventId).count(),1);
      const previous = stores();
      const beforeWrite = writes.length;
      const mutation = await save(operator,eventId,input);
      let readbackSha256;
      const fresh = await readEvents(operator,base,sha256 => { readbackSha256 = sha256; });
      const actual = one(fresh.records,item => item.event.eventId === eventId);
      fields(actual.review,input);
      fields(actual.review.featureCorrection,correction);
      assertReviewEventTransport(actual.event,markers);
      const viewModel = one(fresh.operatorFeatureCorrection.items,item => item.eventId === eventId);
      fields(viewModel,correction);
      const persisted = one(lines('.media_server.event_reviews.jsonl'),item => item.eventId === eventId);
      fields(persisted,input);
      const disk = lines('.media_server.ops_audit.jsonl');
      const auditRows = [];
      for (const [action,target] of [['operator-feature-correction-update','event:'+eventId],
        ['incident-action-update',input.incidentId]]) {
        const query = new URLSearchParams({area:'events',action,target});
        const response = await request(admin,audit+'?'+query);
        const bytes = await response.body();
        const entry = one(JSON.parse(bytes).entries,row => row.target === target && row.action === action);
        fields(entry,{role:'operator',actor:runtime.auth.usernames.operator});
        assert.equal(entry.after.eventId,eventId);
        assert.deepEqual(one(disk,item => item.id === entry.id),entry);
        auditRows.push({entry,responseSha256:digest(bytes)});
      }
      const following = stores();
      assert.deepEqual(following,previous);
      assert.deepEqual(writes.slice(beforeWrite),[['operator','PUT',reviews+'/'+encodeURIComponent(eventId)]]);
      return {eventId,mutation,persisted,viewModel,readbackSha256,
        auditRows,protectedBefore:previous,protectedAfter:following};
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
