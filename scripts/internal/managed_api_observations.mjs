// 파일 용도: 격리 API 검사의 응답과 소유 서버 종료를 안정화 원본 로그에 남긴다.
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';

// 빈 사용자 저장소만 생성하고 다른 실행이 먼저 준비한 파일은 덮어쓰지 않는다.
export function ensureAuthStoreExists({filePath, existed}) {
  if (existed) return;
  const empty = {users: [], invites: [], accessRequests: []};
  fs.mkdirSync(path.dirname(filePath), {recursive:true, mode:0o700});
  fs.writeFileSync(filePath, JSON.stringify(empty, null, 2) + '\n', {flag:'wx', mode:0o600});
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o600 ||
      !isDeepStrictEqual(JSON.parse(fs.readFileSync(filePath, 'utf8')), empty)) {
    throw new Error('invalid owned token fixture');
  }
}

// 실제 token 서버에 전달할 격리 초기 상태를 포트 할당 전에 완성한다.
export function prepareSourceRegistryFixture(stateDir, incidentSources) {
  const sourceFile = path.join(stateDir,"sources.json");
  const viewFile = path.join(stateDir,"views.json");
  const usersFile = path.join(stateDir,"users.json");
  const eventFile = path.join(stateDir,"events.jsonl");
  // 제품은 registry가 완전히 비면 demo row를 seed한다. Disabled sentinel은 이 verifier의
  // throwaway registry를 bootstrap 경로와 격리하며, 아래 assertion은 현재 run 소유 row만
  // 집계한다.
  fs.writeFileSync(sourceFile, `${JSON.stringify({ sources: [{
    sourceId: "900000",
    displayName: "REVIEW4 Managed Sentinel",
    kind: "file",
    file: "__review4_managed_sentinel__.mp4",
    enabled: false,
  }] })}\n`, {flag:'wx',mode:0o600});
  fs.writeFileSync(viewFile, `${JSON.stringify({ views: [{
    viewId: "900000",
    sourceId: "900000",
    displayName: "REVIEW4 Managed Sentinel",
    defaultRuleId: "",
    allowedRuleIds: [],
    allowedOverlayModes: ["raw"],
    showDashboard: false,
    showEvents: false,
    showMetadataSummary: false,
    clientGroups: [],
    maxTiles: 1,
    enabled: false,
  }] })}\n`, {flag:'wx',mode:0o600});
  if (incidentSources.length) {
    const now = Date.now();
    const records = incidentSources.map((streamId, index) => ({
      schema:"media-server.va.event-record.v1", eventId:"source-proof-" + streamId,
      eventType:"intrusion-dwell", streamId, channelId:streamId, trackId:index + 1,
      classId:0, className:"person", startTime:now-1000, updateTime:now, endTime:0,
      status:"active", zoneId:"fixture", lineId:"", scenarioName:"fixture", scenarioPhase:"dwell",
      confidence:0.9, snapshotPath:"", clipPath:"", preEventMs:0, postEventMs:0,
      metadata:{schema:"media-server.va.event-record.metadata.v1"},
    }));
    fs.writeFileSync(eventFile, records.map(row => JSON.stringify(row) + "\n").join(""), {flag:"wx",mode:0o600});
  }
  ensureAuthStoreExists({filePath:usersFile, existed:false});
  return {sourceFile, viewFile, usersFile, eventFile};
}

// 전용 원본은 제품 상태 정리 후에도 재판독한다. 생성 자체는 수집기가 wx로 수행한다.
export function retainedPostPath(state, supplied) {
  const directory = fs.realpathSync(state);
  const file = supplied ?? path.join(fs.mkdtempSync(path.join(path.dirname(directory), 'managed-post-')), 'managed-post-originals.json');
  if (!path.isAbsolute(file)) throw new Error('absolute managed POST original path required');
  const parent = fs.realpathSync(path.dirname(file));
  const stat = fs.statSync(parent);
  if (parent === directory || parent.startsWith(directory + path.sep) ||
      stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) {
    throw new Error('managed POST original requires a private directory outside cleanup');
  }
  const destination = path.join(parent, path.basename(file));
  if (fs.lstatSync(destination, {throwIfNoEntry:false})) throw new Error('managed POST original already exists');
  return destination;
}

// 수신측 SCTP 한도만 바꾼다. 제품의 큐·버퍼·메시지 제한은 변경하지 않는다.
export function receiverAnswer(sdp,limit){
  const lines=sdp.split('\r\n');
  const starts=lines.flatMap((line,i)=>/^m=application [1-9]\d* (?:UDP|TCP)\/DTLS\/SCTP webrtc-datachannel$/.test(line)?[i]:[]);
  if(starts.length!==1 || !Number.isSafeInteger(limit) || limit<=0 || limit>=65536)throw Error('invalid SCTP receiver limit');
  const start=starts[0];
  let end=start+1;
  while(end<lines.length && lines[end] && !lines[end].startsWith('m='))end++;
  const section=lines.slice(start,end);
  const matches=section.filter(l=>l.startsWith('a=max-message-size:'));
  const previous=matches[0]?.slice('a=max-message-size:'.length);
  if(!section.some(l=>/^a=sctp-port:[1-9]\d*$/.test(l)) || matches.length>1 ||
    (matches.length && (!/^\d+$/.test(previous) || (Number(previous)!==0 && Number(previous)<=limit))))
    throw Error('ambiguous SCTP receiver contract');
  lines.splice(matches.length?lines.indexOf(matches[0],start):end,matches.length,'a=max-message-size:'+limit);
  return lines.join('\r\n');
}

// 10초 표본의 빈 exact 프레임 크기로 수신 한도를 정한다. 실제 송수신 성공 여부는 이 계산으로 추론하지 않는다.
export function receiverBytes(frame){
  const empty={...frame,tracks:[],events:[],syncStatus:'exact',syncDeltaMs:0,syncToleranceMs:0,
    frameId:999,pts:9999999999,timestampMs:9999,videoFramePtsMs:9999,analysisPtsMs:9999,
    frameWidth:1280,frameHeight:720,metadataSequence:Math.max(frame.metadataSequence,9999)};
  return new TextEncoder().encode(JSON.stringify(empty)).length;
}

// 모든 쓰기 오류의 순번과 지문을 유지한다. SDK 한도 거부만 별도로 표시한다.
export function metadataWriteErrors(bytes){
  const digest=s=>createHash('sha256').update(s).digest('hex');
  const counts=new Map(),errors=[];
  let number=0;
  for(const line of bytes.toString('utf8').split(/\r?\n/)){
    number++;
    const hit=/^\[webrtc-metadata\] send failed session=(\S+) error=(.*)$/.exec(line);
    if(!hit)continue;
    const ordinal=(counts.get(hit[1])??0)+1;
    counts.set(hit[1],ordinal);
    errors.push({session:digest(hit[1]),line:digest(line),number,ordinal,
      receiverLimit:hit[2]==='Requested to send a string that is too large'});
  }
  return errors;
}

// 제품의 세션·트랙과 브라우저가 수신한 미디어를 연결할 때 원문 식별자는 비공개 로그에만 둔다.
export function videoStarts(bytes){
  const digest=s=>createHash('sha256').update(s).digest('hex');
  const result=[];
  for(const line of bytes.toString('utf8').split(/\r?\n/)){
    const match=/\[webrtc-egress\] start session=(\S+) video_track=(\S+) audio_track=/.exec(line);
    if(match)result.push({session:digest(match[1]),track:digest(match[2]),line:digest(line)});
  }
  return result;
}

// 실제 요청 본문, 인증 헤더, URL 인자, 파일명과 자유 형식 문자열은 남기지 않는다.
// 배열 순서와 길이, 판정에 필요한 공개 식별자와 수치는 원래 응답에 결속한다.
// 축약 전의 실제 키 집합을 비교한다. 브라우저에서도 같은 순수 함수를 사용하며 값은 보존하지 않는다.
export function metadataShape(frame) {
  const pending=[frame];
  let forbidden=0;
  while(pending.length){
    const next=pending.pop();
    if(!next || typeof next!=='object')continue;
    for(const [name,value] of Object.entries(next)){
      if(/password|credential|token|authorization|cookie|assetBody|rawHtml|scriptBody|stylesheetBody|vlm/i.test(name) ||
        (typeof value==='string' && /^media-server\.(?:[\w-]+\.)*vlm(?:[-._]|$)/i.test(value)) ||
        (typeof value==='string' && /<!doctype html|<script[\s>]|^Bearer\s+\S+|^Set-Cookie:/i.test(value)))forbidden++;
      if(typeof value==='object')pending.push(value);
    }
  }
  // SSE·WS·DataChannel의 실제 JSON에서 투영 전에 동일 대상과 시간, 배열 형식을 검사한다.
  const invalid=!frame || typeof frame.streamId!=='string' || !frame.streamId ||
    !['channelId','profileKey'].every(k=>typeof frame[k]==='string') ||
    !['frameId','timestampMs','pts'].every(k=>Number.isFinite(frame[k])) ||
    !Array.isArray(frame.tracks) || !Array.isArray(frame.events) ||
    (frame.schema==='media-server.va.runtime-metadata.v1' && !Array.isArray(frame.scenarios));
  return {keys:Object.keys(frame).sort(),forbidden,invalid:Boolean(invalid)};
}

// 전송 순번만 증가한 동일 영상은 새 분석 결과가 아니다. 시각과 프레임 역행은 대기하지 않는다.
export function assetProgress(start,next){
  for(const sample of [start,next]){
    if(!Number.isSafeInteger(sample.frameId) || !Number.isFinite(sample.pts) ||
      !Number.isSafeInteger(sample.sequence) || sample.sequence<=0)throw Error('invalid asset sample');
  }
  if(next.frameId<start.frameId || next.pts<start.pts || next.sequence<start.sequence ||
    (next.frameId===start.frameId)!==(next.pts===start.pts))throw Error('regressed asset sample');
  return next.frameId>start.frameId && next.sequence>start.sequence;
}

// 같은 서버의 소유 프로필에서 거부 직후의 원본을 읽는다. 기존 schema 거부와 정상 갱신은 앞에서 완료된다.
export async function observeVlmRefusals(request,profile){
  const route='/ops/api/vlm/profiles/'+encodeURIComponent(profile.id);
  const get=async()=> (await request('GET',route,undefined,200)).json.vlmProfile;
  const original=await get();
  assert.equal(original.id,profile.id);
  const changes={provider:'unsupported',model:'unsupported',runtime:'unsupported',promptProfile:{id:''},
    evaluation:{},activation:{...profile.activation,status:'unsupported'},privacyGuard:{schema:'invalid'},
    runtimeContract:{...profile.runtimeContract,runtimeCallAllowed:true}};
  for(const [field,value] of Object.entries(changes)){
    const payload={...profile,[field]:value};
    const response=await request('PUT',route,payload,400);
    const readback=await get();
    assert.deepEqual(readback,original,'invalid VLM '+field+' modified profile');
    assert.equal(response.status,400);
  }
  // 설치 계획과 실제 실행 허용 상태를 분리한다. 임시 상태는 다음 번들 요청 전에 되돌린다.
  const missing={...profile,runtimeContract:{...profile.runtimeContract,mode:'local-runtime',status:'missing-model'}};
  try{
    const dry=(await request('GET','/ops/api/vlm/install-connection/dry-run?hardwareClass=local-standard&privacyMode=local-only&cloudOptIn=not-acknowledged&runtimeReadiness=missing',undefined,200)).json;
    const option=dry.options.find(o=>o.id===profile.selectedOptionId);
    assert.equal(option.impact.localRuntimeReadiness.status,'missing');
    await request('PUT',route,missing,200);
    const observed=await get();
    assert.equal(observed.runtimeContract.status,'missing-model');
    assert.equal(observed.runtimeContract.runtimeCallAllowed,false);
  }finally{
    await request('PUT',route,profile,200);
    assert.deepEqual(await get(),original,'VLM profile restoration failed');
  }
}

export function observeResponse(method, route, status, bytes, {mime, role, request, fixturePorts, cacheControl} = {}) {
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS !== '1') return;
  const fields = /^(?:id|sourceIds?|viewIds?|allowedRuleIds|allowedOverlayModes|overlayMode|profileId|ruleId|vaRuleId|tapId|eventId|schema|eventType|kind|status|role|mode|type|operation|result|tracker|effectiveTracker|reid|direction|evidenceFileDeletePermission|reason|resultSourceId|resultViewId|rollbackMode|rollbackSourceId|candidateType|sourceChangeCandidate|ruleChangeCandidate|readinessState|readinessStateCatalog|blockers|blockedReason|crossSiteImpact|affectedSourceIds|sourceHealthStatus|sourceHealthReason|queueStatus|retryCandidate|dryRunResultStatus)$/;
  function project(value, key = '') {
    if (typeof value === 'boolean') return value;
    if (/password|secret|credential|token|cookie|authorization|sessionId|url|path|content|base64|locator|headers|filename|^file$|^sdp$|^candidate$/i.test(key)) return undefined;
    if (Array.isArray(value)) return value.map(item => project(item, key) ?? {omitted:true});
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value)
        .filter(([name]) => /^[A-Za-z][A-Za-z0-9_]{0,64}$/.test(name))
        .map(([name,item]) => [name,project(item,name)]));
    }
    if (typeof value !== 'string') return value;
    if (/^(?:candidateId|planId|diffId|readinessId|auditTargets?|affectedClientRefs)$/.test(key) &&
        /^[A-Za-z0-9_.-]+(?::[A-Za-z0-9_.-]+)*$/.test(value) && value.length <= 128) return value;
    if(key==='runtimeReadiness' && role==='development-off' && route.startsWith('/ops/api/vlm/install-connection/') &&
      ['missing','ready'].includes(value))return value;
    if(key==='disabledReason' && role==='development-off' && route.startsWith('/ops/api/vlm/profiles') &&
      ['review4-created','review4-updated'].includes(value))return value;
    if(key==='ruleKind' && role==='development-off' && /^\/lab\/analysis\/rules(?:\/\d+)?$/.test(route))
      return ['basic','scenario'].includes(value)?value:undefined;
    // 제품 이름은 수집하지 않고 격리된 규칙의 네 고정 입력만 구별한다.
    if (key === 'name' && role === 'development-off' && /^\/lab\/analysis\/rules(?:\/\d+)?$/.test(route) &&
        /^review4-(?:created|duplicate|updated|invalid)$/.test(value)) return value;
    if (key === 'inputSha256' && role === 'development-off' && method === 'SSE' &&
        route.startsWith('/lab/analysis/metadata/stream?') && /^[a-f0-9]{64}$/.test(value)) return value;
    // 운영 모델의 동적 주소·필드·참조는 고정 계약과 비교할 지문만 보존한다.
    // 이 경로의 모의 검토에서 보낸 고정 상태·사유·메모만 요청과 응답에 보존한다.
    if(role==='admin' && route==='/ops/api/events/reviews/source-proof-1' && status===200 &&
      ['resolutionStatus','resolutionTransition','resolutionNote','resolutionReason'].includes(key) &&
      ['open','resolved','reopened','none','close','reopen','unreviewed','operator-confirmed','manual-reopen',
        '','fixture-close','fixture-reopen'].includes(value))return value;
    if(role==='admin' && method==='GET' && status===200){
      const hash=()=>createHash('sha256').update(value).digest('hex');
      if(route.startsWith('/ops/api/actions/') &&
        /^(?:expectedState|blocker|state|audience|defaultReadinessState|readyState|blockedState|pilotCandidate|sourceHealthRecheck|recheckRequest|resultState|executionPreview|sourceHealthBefore|sourceHealthAfter|receiptRef|pilotRef|viewerSafeNoticeDraft|noticeDraft|queuePreview|deliveryBlocker|redactionBoundary|queueState|deliveryTarget|noticeDraftRef|ruleThresholdCandidate|scenarioCandidate|draftPackage|reviewChecklist|applyBlocker|checklistState)$/.test(key))return hash();
      if(route==='/ops/api/live-operations/vlm-assisted-explanation' && key==='evidenceRefs')return hash();
      if(route.startsWith('/ops/api/actions/') &&
        /^(?:reviewer|auditRef|viewerSafeStatuses|requiredChecks|redactionReview|legacyProjectionRefs|sourceOutcomeDiff|clientImpactOutcomeDiff|ruleDraftOutcomeDiff|redactionSummary|handoffMap)$/.test(key))return hash();
      if(route.startsWith('/ops/api/actions/') &&
        /^(?:actionRequestRef|approvalDecisionRef|executionCandidateRef|readinessRef|observedOutcomeRef|outcomeDiffRef|eventRecordOutcomeDiff|outcomeObserverId|receiptBundleId|evidenceRefs|reconciliationStatus|receiptState)$/.test(key))return hash();
      if(route.startsWith('/ops/api/actions/') &&
        /^(?:route|stage|method|statusModel|readinessStates|pilotStates|draftStates|packageStates|actionKind|requiredRole|requiredScopes|field|dimension|decision|allowedNextStatuses|observerSignals|bundleSignals|handoffRefs)$/.test(key))return hash();
      if(route==='/ops/api/source-registry/snapshot'){
        if(key==='sourceKind' && /^[a-z]{1,10}$/.test(value))return value;
        if(/^(?:canonicalSourceKey|ownerGroup|site|group|floor|zone)$/.test(key))return hash();
      }
      if(route.includes('/rule-va-what-if-')){
        if(/^(?:changedFields|vaFixtureRef|ruleCandidateId|ruleThresholdCandidate|presetCandidate|scenarioCandidate|whatIfResultDelta)$/.test(key))return hash();
        if(key==='eventRecordRef')return /^EventRecord:aggregate:[1-9]\d*$/.test(value)?value:hash();
        if(key==='siteId' || key==='sourceGroup')return hash();
      }
    }
    // 격리 소스의 수정 필드는 지문만 남긴다. 공급자 이름은 공개된 두 정책값으로 한정한다.
    if(role==='admin' && /^\/ops\/api\/sources(?:\/1)?$/.test(route) &&
      ['displayName','zone'].includes(key))return createHash('sha256').update(value).digest('hex');
    if(role==='admin' && route==='/ops/api/onvif/credential-provider-status' &&
      ['primarySelection','fallbackSelection','primaryProvider','fallbackProvider'].includes(key) &&
      ['none','in-memory-fixture'].includes(value))return value;
    if (fields.test(key) && /^[A-Za-z0-9_.-]{1,64}$/.test(value)) return value;
    return undefined;
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { /* 이미지와 일반 텍스트는 길이와 지문만 기록한다. */ }
  let input = request;
  if (typeof input === 'string' || Buffer.isBuffer(input)) {
    try { input = JSON.parse(String(input)); } catch { input = undefined; }
  }
  const mediaType = mime?.split(';')[0].trim().toLowerCase();
  console.log(JSON.stringify({method,route:route.split(/[?#]/)[0].replace(/(\/session\/)[^/]+/g,'$1[omitted]'),status,
    role:['admin','operator','viewer','client','integrator','anonymous','development-off'].includes(role) ? role : undefined,
    mime:/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mediaType) ? mediaType : undefined,
    cacheControlSha256:method==='GET' && role==='admin' && status===200 && route.startsWith('/ops/api/actions/') &&
      typeof cacheControl==='string' ? createHash('sha256').update(cacheControl).digest('hex') : undefined,
    fixturePorts:route==='/ops/api/source-registry/snapshot' && method==='GET' && status===200 && role==='admin'
      ? fixturePorts : undefined,
    metadata:method==='SSE' && parsed ? metadataShape(parsed) : undefined,
    stream:method==='SSE' && typeof parsed?.streamId==='string'
      ? createHash('sha256').update(parsed.streamId).digest('hex') : undefined,
    // 필터 토큰과 담당자 원문은 저장하지 않는다. 바로 뒤의 생명주기 표본과 연결한다.
    resolutionSha256:role==='admin' && method==='GET' && route==='/ops/api/events/reviews' &&
      parsed?.unifiedResolutionWorkspace ? resolutionDigest(parsed.unifiedResolutionWorkspace) : undefined,
    // 고정된 소유 요청만 해시로 남겨 값이 제거된 잘못된 필드도 실제 요청과 대조한다.
    ...(role==='development-off' && method==='PUT' && /^\/ops\/api\/vlm\/profiles\/review4-\d{9}$/.test(route) &&
      {profileInput:Object.fromEntries(Object.entries(input).map(([k,v])=>[k,resolutionDigest(v)]))}),
    request:project(input),length:Buffer.byteLength(bytes),
    sha256:createHash('sha256').update(bytes).digest('hex'),observed:project(parsed)}));
}

// 등록된 규칙에 금지된 조합만 바꾸어 제출한다. 요청 성공이나 다른 거부 사유는 인정하지 않는다.
export function rejectedTrackerObservation(id,accepted,before,input,response,after) {
  const invalid={tracker:'none',reid:'assist'};
  const reason='vaRule analysis.trackingPolicy.reid must be off when tracker is none';
  const expected={...accepted,analysis:{...accepted.analysis,trackingPolicy:invalid}};
  if(typeof id!=='string' || !id || before?.id!==id || accepted.id!==id || !isDeepStrictEqual(input,expected) ||
    before.analysis?.trackingPolicy?.tracker!=='lite' || before.analysis.trackingPolicy.reid!=='off' ||
    !isDeepStrictEqual(input.analysis?.trackingPolicy,invalid) || response.status!==400 ||
    response.json?.error!==reason || !isDeepStrictEqual(before,after))
    throw Error('invalid tracker policy must be refused without changing the rule');
  const fingerprint=row=>createHash('sha256').update(JSON.stringify(row)).digest('hex');
  return {id,request:invalid,prior:{tracker:before.analysis.trackingPolicy.tracker,reid:before.analysis.trackingPolicy.reid},status:response.status,reason,
    priorSha256:fingerprint(before),readbackSha256:fingerprint(after)};
}

// fetch는 HEAD 본문을 숨긴다. 소유한 loopback 연결에서 헤더 뒤 바이트까지 읽는다.
async function bundleHead(target, headers) {
  const lines = Array.from(new Headers(headers), ([name,value]) => name + ': ' + value);
  const socket = net.createConnection({host:target.hostname,port:Number(target.port)});
  socket.setTimeout(10000, () => socket.destroy(new Error('bundle HEAD timeout')));
  const chunks = [];
  let size = 0;
  try {
    socket.write(['HEAD ' + target.pathname + ' HTTP/1.1','Host: ' + target.host,'Connection: close',
      ...lines,'',''].join('\r\n'));
    for await (const chunk of socket) {
      size += chunk.length;
      if (size > 1024 * 1024) throw new Error('oversized bundle HEAD');
      chunks.push(chunk);
    }
  } finally {
    socket.destroy();
  }
  const wire = Buffer.concat(chunks);
  const end = wire.indexOf('\r\n\r\n');
  if (end < 0) throw new Error('incomplete bundle HEAD');
  const [statusLine,...fields] = wire.subarray(0,end).toString('latin1').split('\r\n');
  const status = /^HTTP\/1\.[01] (\d{3}) /.exec(statusLine);
  if (!status) throw new Error('invalid bundle HEAD status');
  const responseHeaders = new Headers();
  for (const field of fields) {
    const split = field.indexOf(':');
    if (split < 1) throw new Error('invalid bundle HEAD header');
    responseHeaders.append(field.slice(0,split), field.slice(split + 1));
  }
  return {status:Number(status[1]),headers:responseHeaders,bytes:wire.subarray(end + 4)};
}

// 같은 격리 서버에서 제품 상태를 읽는 두 시점 사이에 번들 자산만 요청한다.
// 정적 번들 읽기 경로의 호출 집합을 실제 서버와 내장 자산 생성식에 결속한다.
// 프로필의 호출 허용 플래그와 서버가 노출하지 않는 런타임 호출 횟수를 구분한다.
export function bundleDispatch(rootDir){
  const read=file=>fs.readFileSync(path.join(rootDir,file),'utf8');
  const service=read('src/ingress/webrtc_http_server_runtime.cpp');
  const start=service.indexOf('const bool ops_asset =');
  const route=service.slice(start,service.indexOf('return response;',start));
  assert(start>=0 && route.includes('/ops/assets/vms/') && route.includes('/client/assets/vms/') &&
    route.includes('FindVmsAsset(request.path)') && route.includes('response.body.assign(asset->contents)'),
    'unexpected bundle dispatch');
  const calls=Array.from(route.matchAll(/(\w+)\s*\(/g),m=>m[1]).filter(k=>k!=='if');
  assert.deepEqual(calls,['rfind','rfind','require_ops_principal','require_client_shell_principal','move',
    'PlainTextResponse','FindVmsAsset','assign','PlainTextResponse'],'bundle dispatch has non-asset calls');
  const code=read('packaging/frontend/embed_bundle.py');
  const lookup=code.slice(code.indexOf('const VmsAsset* FindVmsAsset(')).split("'}'")[0];
  assert(/\{',\s*'\s*for \(const auto& asset : assets\) if \(asset.path == path\) return &asset;',\s*'\s*return nullptr;',\s*$/.test(lookup),
    'asset lookup is not a static table read');
  return createHash('sha256').update(route).update(lookup).digest('hex');
}

export async function observeBundleAssets(base, rootDir, {headers = {}, role = 'development-off'} = {}) {
  const origin = new URL(base);
  if (origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port) throw new Error('expected loopback bundle server');
  const frontend = path.join(rootDir, 'frontend');
  let count = 0;
  for (const surface of ['ops', 'client']) {
    const dir = path.join(frontend, 'dist', surface);
    const entries = Object.values(JSON.parse(fs.readFileSync(path.join(dir, '.vite/manifest.json'), 'utf8')));
    const [entry] = entries;
    if (entries.length !== 1 || !entry.isEntry || entry.src !== 'src/' + surface + '.tsx' || !entry.css?.length) {
      throw new Error('unexpected bundle manifest for ' + surface);
    }
    const assets = [entry.file, ...entry.css].map((name, index) => {
      if (!/^assets\/[\w-]+-[\w-]+\.(css|js)$/.test(name) || !name.endsWith(index ? '.css' : '.js')) {
        throw new Error('unexpected bundle asset for ' + surface);
      }
      return [path.join(dir, name), index ? 'text/css' : 'text/javascript'];
    });
    assets.push([path.join(frontend, 'THIRD_PARTY_NOTICES.txt'), 'text/plain']);
    for (const [file, expectedMime] of assets) {
      const route = '/' + surface + '/assets/vms/' + path.basename(file);
      const expected = fs.readFileSync(file);
      for (const method of ['GET', 'HEAD']) {
        const target = new URL(route, origin);
        const response = method === 'HEAD' ? await bundleHead(target, headers)
          : await fetch(target, {headers, redirect:'error',signal:AbortSignal.timeout(10000)});
        const bytes = method === 'HEAD' ? response.bytes : Buffer.from(await response.arrayBuffer());
        const mime = response.headers.get('content-type');
        observeResponse(method, route, response.status, bytes, {mime, role});
        if (!expected.length || response.status !== 200 || mime?.split(';')[0] !== expectedMime ||
            (method === 'GET' ? !bytes.equals(expected) : bytes.length !== 0) ||
            response.headers.get('content-length') !== String(expected.length)) {
          throw new Error(method + ' bundle response differs for ' + route);
        }
        console.log(JSON.stringify({bundleAsset:route,method,contentLength:expected.length,bodyBytes:bytes.length}));
        count++;
      }
    }
  }
  return count;
}

// 최초 실패를 판독할 수 있도록 출력 두 개를 소유 경로에만 보관한다.
// 종료와 스트림 반환을 모두 확인한 호출자만 성공 경로를 지울 수 있다.
export function captureOwnedOutput(child, dir) {
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS !== '1') return Promise.resolve([]);
  console.log(JSON.stringify({ownedDirectory:dir,pid:child.pid}));
  return Promise.allSettled(['stdout','stderr'].map(name => pipeline(child[name],
    fs.createWriteStream(path.join(dir,name+'.log'),{flags:'wx',mode:0o600}))));
}

// CMake의 두 분기는 같은 패키지 목록에 서로 다른 버전 제약을 붙인다.
export function checkWebRtcPackages(source) {
  const text=source.replace(/#[^\n]*/g,'').replace(/\s+/g,' ');
  const packages=[...text.matchAll(/set\(media_server_gst_packages ([^)]+)\)/g)];
  assert(packages.length===1 && packages[0][1].trim().split(' ').includes('gstreamer-webrtc-1.0'),
    'missing WebRTC package');
  const assembly='set(gst_version ">=1.28") if(native_root) set(gst_version "=1.28.1") endif() '+
    'set(gst_requirements) foreach(package IN LISTS media_server_gst_packages) '+
    'list(APPEND gst_requirements "${package}${gst_version}") endforeach() ';
  const native='if(native_root) pkg_check_modules(GSTREAMER REQUIRED IMPORTED_TARGET NO_CMAKE_PATH NO_CMAKE_ENVIRONMENT_PATH ${gst_requirements})';
  const generic='else() pkg_check_modules(GSTREAMER REQUIRED IMPORTED_TARGET ${gst_requirements}) endif() '+
    'target_link_libraries(media_server_runtime PUBLIC PkgConfig::GSTREAMER)';
  assert(text.includes(assembly+native) && text.indexOf(generic)>text.indexOf(assembly+native) &&
    (text.match(/\bgst_version\b/g)||[]).length===3 && (text.match(/\bgst_requirements\b/g)||[]).length===4 &&
    (text.match(/\bmedia_server_gst_packages\b/g)||[]).length===2,'wrong native or generic WebRTC requirement');
  return true;
}

export async function finishOwnedApi(child, ports, timeoutMs, output) {
  try {
    await stopOwnedApi(child,ports,timeoutMs);
  } catch (error) {
    console.error('managed API cleanup failed',error);
    throw error;
  }
  for (const item of await output) if (item.status === 'rejected') throw item.reason;
}

// 감독기 정리 성공과 정상 종료를 구분한다. 강제 정리가 필요했던 실행은 실패다.
export async function stopOwnedApi(child, ports, timeoutMs) {
  if (!child) return;
  const running = () => child.exitCode === null && child.signalCode === null;
  const exited = new Promise(resolve => {
    if (running()) child.once('exit',resolve);
    else resolve();
  });
  const wait = async () => {
    const timer = new AbortController();
    try { await Promise.race([exited,delay(timeoutMs,null,{signal:timer.signal})]); }
    finally { timer.abort(); }
  };
  const start = performance.now();
  const requested = running() && child.kill('SIGTERM');
  await wait();
  const elapsedMs = performance.now() - start;
  const forced = running();
  if (forced) {
    child.kill('SIGKILL');
    await wait();
  }
  const outcome = {pid:child.pid,requested,forced,elapsedMs,exitCode:child.exitCode,signal:child.signalCode};
  console.log(JSON.stringify({serverExit:outcome}));
  if (!requested || forced || elapsedMs >= timeoutMs || child.exitCode !== 0 || child.signalCode !== null) {
    throw new Error('managed API server did not exit normally: '+JSON.stringify(outcome));
  }
  for (const port of ports) {
    await new Promise((resolve,reject) => {
      const probe = net.createServer();
      probe.once('error',reject);
      probe.listen(port,'127.0.0.1',() => probe.close(error => error ? reject(error) : resolve()));
    });
  }
  console.log(JSON.stringify({releasedLoopbackPorts:ports}));
}

const resolutionDigest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// 특정 사건 GET은 다른 채널을 포함하지 않는다. 같은 단계의 목록 GET에서만
// 검색 파생값·담당·총계 및 변경하지 않은 두 사건의 상태를 읽는다.
function resolutionWindow({unifiedResolutionWorkspace:w}){
  const {resolutionQueue,selectedDetail,resolutionTimeline,resolutionSearchMetricsSummary:summary}=w;
  assert(isDeepStrictEqual(selectedDetail,resolutionQueue[0]) && isDeepStrictEqual(resolutionTimeline,[selectedDetail]),
    'different resolution list selection');
  const rows=resolutionQueue.map(item=>{
    const {eventId,sourceId,resolutionState:r,operatorResolutionFlow:f,resolutionSearchMetrics:m}=item;
    const {queueStatus,eventTimeMs,sourceRecheckRequired,reviewRequired,readyForApproval,sourceHealthStatus}=m;
    return {eventId,sourceId,status:r.status,closed:r.closedAtMs,reopened:r.reopenedAtMs,
      assigned:resolutionDigest([f.assignmentTarget,f.assignmentFlowStatus,f.operatorNotePresent]),
      actions:[f.closeActionAvailable,f.reopenActionAvailable,f.resolutionNotePresent,f.auditTrailRequired],
      flow:resolutionDigest([f.resolutionStatus,f.resolutionReason,f.resolutionTransition]),
      owner:resolutionDigest([m.eventId,m.sourceId,m.ruleId,m.eventType,m.reviewStatus]),
      condition:resolutionDigest([m.resolutionStatus,m.resolutionReason]),queueStatus,eventTimeMs,sourceHealthStatus,
      readyForApproval,sourceRecheckRequired,reviewRequired,views:resolutionDigest(m.savedViewMatches),
      classification:resolutionDigest([m.classification,m.evidenceConfidence,m.aiQualityBadge,m.actionReadinessStatus]),
      filters:resolutionDigest(m.filterTokens),derived:resolutionDigest([r,f,m]),
      writes:[m.savedViewWritePerformed,m.eventPostPayloadChanged,m.viewerClientExposureAdded]};
  });
  const {matchedQueueCount,openResolutionCount,closedResolutionCount,metricWritePerformed}=summary.operationsMetricSummary;
  return {sha256:resolutionDigest(w),rows,totals:[w.itemCount,summary.itemCount,matchedQueueCount,
    openResolutionCount,closedResolutionCount,metricWritePerformed]};
}

function checkResolutionWindows(windows,open,steps){
  assert(windows?.length===3,'missing resolution lists');
  const target=[open,...steps.map(step=>step.readback)];
  const originals=new Map();
  for(const [i,{sha256,rows,totals}] of windows.entries()){
    assert(/^[a-f0-9]{64}$/.test(sha256) && rows.length===3,'missing resolution channels');
    const closed=Number(i===1);
    assert.deepEqual(totals,[3,3,3,3-closed,closed,false],'wrong resolution totals');
    for(const channel of ['1','900000','999999']){
      const id='source-proof-'+channel,row=rows.find(r=>r.eventId===id);
      const state=channel==='1'?target[i]:open;
      const {resolutionStatus:status,resolutionReason:reason,resolutionTransition:transition}=state;
      const queue=status==='resolved'?'closed':status==='reopened'?'reopened':'needs-resolution';
      assert(row?.sourceId===channel && row.status===status && row.queueStatus===queue &&
        row.closed===state.resolutionClosedAtMs && row.reopened===state.resolutionReopenedAtMs &&
        Number.isSafeInteger(row.eventTimeMs) && row.eventTimeMs>0,'wrong resolution channel or state');
      assert.equal(row.assigned,resolutionDigest(['operator-triage','triage-lane',false]),'assignment changed');
      assert.deepEqual(row.actions,[status!=='resolved',status!=='open',status!=='open',true],'wrong transition actions');
      assert.equal(row.flow,resolutionDigest([status,reason,transition]),'wrong operator transition');
      const review=status==='open'?'new':'reviewing';
      assert.equal(row.owner,resolutionDigest([id,channel,'not-available','intrusion-dwell',review]),'wrong search owner');
      assert.equal(row.condition,resolutionDigest([status,reason]),'wrong resolution search');
      assert.equal(row.classification,resolutionDigest(['unclassified','low','uncertain','needs-evidence-bundle']),
        'wrong search classification');
      assert.equal(row.filters,resolutionDigest(['event:intrusion-dwell','source:'+channel,'rule:not-available',
        'queue:'+queue,'resolution:'+status,'reason:'+reason,'review:'+review,'classification:unclassified',
        'evidence:low','source-health:'+row.sourceHealthStatus,'ai-quality:uncertain','action-readiness:needs-evidence-bundle']),
        'wrong search filters');
      assert((channel==='1'?['live','offline']:channel==='900000'?['offline']:['not-registered']).includes(row.sourceHealthStatus) &&
        /^[a-f0-9]{64}$/.test(row.derived),'wrong incident health or projection');
      assert(row.readyForApproval===false && row.reviewRequired===true && typeof row.sourceRecheckRequired==='boolean' &&
        (row.sourceHealthStatus==='live' || row.sourceRecheckRequired===true),'wrong resolution readiness');
      assert.equal(row.views,resolutionDigest([...(status==='resolved'?[]:['open-resolution']),
        ...(row.sourceRecheckRequired?['source-recheck']:[]),'review-required']),'wrong resolution saved views');
      assert.deepEqual(row.writes,[false,false,false],'unexpected resolution effect');
      if(!i)originals.set(channel,row);
      else if(channel!=='1')assert.deepEqual(row,originals.get(channel),'other incident changed');
      else assert.equal(row.eventTimeMs,originals.get(channel).eventTimeMs,'event time changed');
    }
  }
}

// 같은 명령에서 쓰는 표준 ZIP 판독으로 목록과 실제 항목, CRC를 확인한다.
// 원본에서 선택한 두 종류의 EventRecord만 공개 투영한다. 응답의 임의 필드를 전파하지 않는다.
export const restrictedSnapshot=file=>/\/(?:private|users|home|tmp)\//i.test(file);
export function checkReleaseManifest(m,eventId,expiresAtMs,streamId,channelId,restricted){
  const compact=/^compaction-\d{9}-1$/.test(eventId);
  assert(compact || /^(?:ui-043|ui-044|safe-050)-review4-fixture$/.test(eventId),'unknown export owner');
  assert(streamId && (compact?streamId==='test' && channelId==='test':/^[1-9][0-9]*$/.test(channelId)) && Number.isSafeInteger(m.createdAtMs) && m.createdAtMs>0 &&
    Number.isSafeInteger(expiresAtMs) && expiresAtMs>m.createdAtMs,'invalid release lifetime');
  const type=compact?'intrusion-dwell':'presence',status=compact?'active':'open',summaryText=type+' person';
  const projection=['title EventRecord',type,status,'summary',summaryText,'sourceKind event-record recordId',eventId,
    'eventId incidentId incident sourceId',streamId,'eventType status channelId',channelId,
    'className person scenarioName',compact?'test zoneId zone-a scenarioPhase dwell':eventId,'trackId 1'];
  const terms=[...new Set(projection.join(' ').toLowerCase().match(/[a-z0-9]{2,}/g))].sort().slice(0,12);
  // macOS 임시 파일 경로가 포함된 행은 restricted-material로 분류될 수 있다.
  assert.equal(typeof restricted,'boolean','missing source classification');
  const redactedFields=restricted?['restricted-material']:[];
  assert.deepEqual(m,{
    schema:'media-server.v250.redacted-incident-evidence-bundle.v1',releaseSafe:true,createdAtMs:m.createdAtMs,
    expiresAtMs,eventId,scope:'release-safe-redacted-incident-evidence',bundleFormat:'zip',
    rawEvidenceIncluded:false,sourceLocatorIncluded:false,credentialIncluded:false,providerMaterialIncluded:false,
    debugMaterialIncluded:false,eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,
    sseMetadataSchemaChanged:false,wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false,
    encodedClipIncluded:false,encodedClipManifestIncluded:false,encodedClipPathIncluded:false,encodedClipMediaIncluded:false,
    retentionExportHardening:{schema:'media-server.v310.retention-export-hardening.v1',implementedInStep:'V310-S08',
      releaseSafeExportExcludesEncodedMedia:true,encodedClipLifecycleCleanup:'event-retention-cleanup',
      auditAction:'export-bundle',bundleExpiry:'signed-token-expiresAtMs',expiredBundleCleanup:'token-expiry-no-server-file'},
    inputEvidence:{snapshotProvided:true,clipProvided:false},searchResults:[{eventId,summaryText,terms}],
    timelineSummary:[{stage:'event-record',summaryText},{stage:'release-safe-export',summaryText:'raw evidence files excluded'}],
    redactionPolicy:{excludedMaterials:['raw-evidence','snapshot-file','clip-frame-file','source-url','developer-url',
      'credential','debug-counters','provider-prompt-response'],redactedFields}
  },'unexpected release projection');
}

// 최종 판독에서도 선택한 발급 응답과 동일한 다운로드의 내용을 다시 대조한다.
export function verifyReleaseBytes(release,eventId,expiry,streamId,channelId,restricted){
  assert(release.zip.length<=2097152,'oversized public export');
  const bytes=Buffer.from(release.zip,'base64');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),release.digest,'wrong export digest');
  const [manifest]=inspectEvidenceBundle(bytes,'',{eventId,expiresAtMs:expiry,streamId,channelId,restricted});
  assert.deepEqual(release.manifest,manifest,'different downloaded manifest');
}

// AppendZipEntry/FinalizeZip의 단일 stored 항목만 공개한다. CRC와 본문은 zipfile이 다시 읽는다.
function releaseLayout(bytes){
  const name=Buffer.from('manifest.json');
  const local=30+name.length,central=46+name.length,end=bytes.length-22,start=end-central;
  const size=start-local;
  assert(size>0 && size<=1048576,'invalid release ZIP length');
  const crc=bytes.readUInt32LE(14);
  const check=(at,fields)=>{
    for(const [n,width=2] of fields){
      assert.equal(bytes.readUIntLE(at,width),n,'unexpected release ZIP field at '+at);
      at+=width;
    }
    return at;
  };
  const entry=[[20],[0],[0],[0],[0],[crc,4],[size,4],[size,4],[name.length],[0]];
  const first=check(0,[[0x04034b50,4],...entry]);
  const copy=check(start,[[0x02014b50,4],[20],...entry,[0],[0],[0],[0,4],[0,4]]);
  assert(bytes.subarray(first,local).equals(name)&&bytes.subarray(copy,end).equals(name),'unexpected release ZIP name');
  check(end,[[0x06054b50,4],[0],[0],[1],[1],[central,4],[start,4],[0]]);
}

export function inspectEvidenceBundle(bytes,entry='',owner){
  assert(bytes.length<=4*1048576,'oversized bundle');
  if(owner)releaseLayout(bytes);
  const result=JSON.parse(execFileSync('python3',['-B','-c',`
import io, json, sys, zipfile, hashlib
def unique(pairs):
    if len(dict(pairs))!=len(pairs):
        raise ValueError("duplicate manifest field")
    return dict(pairs)
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    if len(z.infolist()) not in (1,3) or any(i.file_size > 1048576 for i in z.infolist()):
        raise ValueError("unexpected bundle contents")
    m = json.loads(z.read("manifest.json"),object_pairs_hook=unique)
    if m.get("releaseSafe"):
        if z.namelist() != ["manifest.json"] or z.comment or any(i.comment or i.extra or i.header_offset for i in z.infolist()):
            raise ValueError("unexpected release attachment")
        print(json.dumps([m]))
    else:
        entries = ["event-record.json",sys.argv[1]]
        if sorted(z.namelist()) != sorted(["manifest.json",*entries]) or m["entries"] != entries:
            raise ValueError("different bundle entries")
        print(json.dumps([m,hashlib.sha256(z.read(sys.argv[1])).hexdigest(),json.loads(z.read(entries[0]))]))
`,entry],{input:bytes,stdio:['pipe','pipe','pipe']}));
  if(result[0].releaseSafe || owner){
    assert(owner && !entry && result.length===1,'wrong release request');
    checkReleaseManifest(result[0],owner.eventId,owner.expiresAtMs,owner.streamId,owner.channelId,owner.restricted);
  }
  return result;
}

// 파일 내용이 같을 수 있으므로 ZIP에서 선택된 항목의 이름과 원본도 확인한다.
export async function observeEvidenceAccess({rows},request,now=Date.now()){
  const [item,other]=rows,root='/lab/analysis/events/evidence';
  const {eventId,snapshotPath}=item,expiresAtMs=now+60000;
  const input={eventId,snapshotPath,expiresAtMs:String(expiresAtMs),download:'1'};
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const disk=()=>hash(fs.readFileSync(snapshotPath)),before=disk();
  const responses=[];
  async function call(route,method='GET',status=200,reason){
    const response=await request(route,method);
    const bytes=Buffer.from(await response.arrayBuffer());
    assert.equal(response.status,status,'wrong evidence response');
    if(reason)assert.equal(JSON.parse(bytes).error,reason,'wrong evidence rejection');
    responses.push({route:route.split('?')[0],method,status,bytes:bytes.length,sha256:hash(bytes),reason});
    return bytes;
  }
  const issued=JSON.parse(await call(root+'/bundle-token?'+new URLSearchParams(input)));
  const link=new URL(issued.bundleUrl,'http://localhost');
  assert(issued.releaseSafe===false && link.searchParams.size===5 && issued.status==='event-evidence-bundle-token' && issued.cleanupPolicy==='token-expiry-no-server-file' &&
    issued.expiresAtMs===expiresAtMs && issued.maxAgeMs>=expiresAtMs-now &&
    issued.bundleUrl.startsWith(root+'/bundle?') && issued.token && link.searchParams.get('token')===issued.token &&
    Object.entries(input).every(([k,v])=>link.searchParams.get(k)===v),'unbound evidence link');
  const bytes=await call(issued.bundleUrl);
  const entry='evidence/snapshot/'+path.basename(snapshotPath);
  const [manifest,content,record]=inspectEvidenceBundle(bytes,entry);
  assert(manifest.schema==='media-server.va.event-evidence-bundle.v1' && manifest.eventId===eventId &&
    manifest.snapshotPath===snapshotPath && manifest.clipPath==='' && record.eventId===eventId &&
    record.channelId===item.channelId && record.snapshotPath===snapshotPath &&
    manifest.expiresAtMs===expiresAtMs && manifest.exportPolicy.bundleSignedToken===true &&
    manifest.deletePolicy.evidenceFileDelete===false && content===before,'missing or mixed bundle evidence');
  const pathQuery=root+'?'+new URLSearchParams({path:snapshotPath});
  assert.equal(hash(await call(pathQuery)),before,'different snapshot');
  const invalid=root+'/bundle?';
  await call(invalid+new URLSearchParams({...input,token:'invalid'}),'GET',400,'evidence bundle token is invalid');
  await call(invalid+new URLSearchParams({...input,expiresAtMs:'1'}),'GET',400,'evidence bundle link has expired');
  await call(pathQuery,'DELETE',403,'evidence file deletion is disabled by policy');
  const safe=JSON.parse(await call(root+'/bundle-token?'+new URLSearchParams({...input,releaseSafe:'1'})));
  const signed=new URL(safe.bundleUrl,'http://localhost').searchParams;
  assert(safe.releaseSafe===true && signed.size===6 && safe.bundleUrl.startsWith(root+'/bundle?') && signed.get('releaseSafe')==='1' &&
    signed.get('eventId')===eventId && signed.get('token')===safe.token && safe.token!==issued.token &&
    signed.get('snapshotPath')===snapshotPath && safe.expiresAtMs===expiresAtMs,'different release request');
  assert(safe.token && signed.get('expiresAtMs')===String(expiresAtMs) && signed.get('download')==='1' &&
    !signed.has('clipPath') && safe.status==='event-evidence-bundle-token' &&
    safe.cleanupPolicy==='token-expiry-no-server-file','wrong public grant');
  const zip=await call(safe.bundleUrl);
  const [redacted]=inspectEvidenceBundle(zip,'',{eventId,expiresAtMs,streamId:item.streamId,channelId:item.channelId,restricted:restrictedSnapshot(snapshotPath)});
  const release={eventId,expiresAtMs,manifest:redacted,digest:hash(zip),zip:zip.toString('base64')};
  assert.equal(before,disk(),'deleted original');
  return {eventId,other:other.eventId,restricted:restrictedSnapshot(snapshotPath),role:'development-off',now,expiresAtMs,maxAgeMs:issued.maxAgeMs,
    release,entry,content,manifestEvent:manifest.eventId,before,after:disk(),responses};
}

export async function observeReviewAction({eventFile,request}){
  const eventId='source-proof-1',other='source-proof-900000',root='/ops/api/events/reviews';
  const store=path.join(path.dirname(eventFile),'.media_server.event_reviews.jsonl');
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const source=()=>hash(fs.readFileSync(eventFile));
  const before=source(),prefix=fs.readFileSync(store);
  const lookup=(body,id)=>{
    const records=body.records.filter(r=>r.event.eventId===id);
    assert.equal(records.length,1,'missing review record');
    assert(!Object.hasOwn(records[0].event,'vlmAction'),'unexpected EventRecord action');
    return records[0].review;
  };
  const peer=async()=>hash(JSON.stringify(lookup(await request('GET',root),other)));
  const prior=await peer(),note='operator checked rtsp://internal.example/live with token abc';
  const input={reviewStatus:'confirmed',classification:'false-positive',note,
    vlmAction:{schema:'media-server.ops.vlm-review-action-state.v1',action:'review-needed',target:'operatorReviewQuestions',note}};
  const route=root+'/'+eventId;
  const reply=await request('PUT',route,input),body=await request('GET',root);
  const file=fs.readFileSync(store);
  assert(file.subarray(0,prefix.length).equals(prefix) && reply.persistent===true,'review append failed');
  const append=file.subarray(prefix.length).toString().trim();
  const actions=[reply.review,JSON.parse(append),lookup(body,eventId)].map(r=>{
    assert(r.vlmAction.persistent===true && r.vlmAction.separateFromEventRecords===true &&
      r.vlmAction.eventPostPayloadChanged===false && r.eventId===eventId && r.note==='[redacted-review-note]' &&
      r.vlmAction.note==='[redacted-review-note]','unredacted or unrelated review');
    return {persistent:r.vlmAction.persistent,separate:r.vlmAction.separateFromEventRecords,
      postChanged:r.vlmAction.eventPostPayloadChanged,eventId:r.eventId,action:r.vlmAction.action,target:r.vlmAction.target,schema:r.vlmAction.schema,
      note:r.note,actionNote:r.vlmAction.note};
  });
  const current=await peer();
  assert.equal(prior,current,'changed peer review');
  assert.equal(before,source(),'changed event file');
  return {eventId,other,prior,peer:current,role:'admin',method:'PUT',route,read:root,before,after:source(),
    input:{action:input.vlmAction.action,target:input.vlmAction.target},actions,
    separate:body.storage.separateFromEventRecords,post:body.storage.separateFromEventPostPayload};
}

export async function observeDraftSelection({active,rows},read){
  const state=()=>createHash('sha256').update(fs.readFileSync(path.join(path.dirname(active),'analysis.json'))).digest('hex');
  const before=state(),body=await read(),report=body.sourceCandidateReport;
  const [item]=report.candidates;
  assert(report.candidates.length===1 && item.eventId===rows[0].eventId &&
    item.provenance.eventSource.eventId===item.eventId && item.manualReviewRequired && item.autoApply===false &&
    item.candidateId===item.provenance.candidateSource.candidateId,'wrong draft input');
  const after=state();
  assert.equal(before,after,'draft changed registry');
  return {body,draftSelection:{before,after,eventId:item.eventId,candidate:item.candidateId,
    kind:item.proposedRuleKind,source:item.candidateSource,other:rows[1].eventId,excluded:report.excludedAutoApplySuggestions}};
}

export async function observeResolution({eventFile,request}){
  const eventId='source-proof-1';
  const route='/ops/api/events/reviews/'+eventId;
  const store=path.join(path.dirname(eventFile),'.media_server.event_reviews.jsonl');
  const lines=()=>fs.existsSync(store)?fs.readFileSync(store,'utf8').split('\n').filter(Boolean):[];
  const hash=()=>createHash('sha256').update(fs.readFileSync(eventFile)).digest('hex');
  const initial=lines();
  assert(!initial.some(l=>JSON.parse(l).eventId===eventId),'review fixture already used');
  const pick=r=>{
    const {schema,present,eventId,resolutionStatus,resolutionReason,resolutionTransition,resolutionNote,
      resolutionClosedAtMs,resolutionReopenedAtMs,resolution}=r;
    return {schema,present,eventId,resolutionStatus,resolutionReason,resolutionTransition,resolutionNote,
      resolutionClosedAtMs,resolutionReopenedAtMs,resolution};
  };
  const windows=[];
  async function read(){
    const body=await request('GET',route);
    const rows=body.records.filter(r=>r.event.eventId===eventId);
    assert.equal(rows.length,1,'wrong resolution readback');
    windows.push(resolutionWindow(await request('GET','/ops/api/events/reviews')));
    return pick(rows[0].review);
  }
  const before=hash(),open=await read(),steps=[];
  let prior=initial;
  for(const [status,reason,transition] of [['resolved','operator-confirmed','close'],['reopened','manual-reopen','reopen']]){
    const input={resolutionStatus:status,resolutionReason:reason,resolutionTransition:transition,resolutionNote:'fixture-'+transition};
    const reply=await request('PUT',route,input);
    const current=lines();
    assert(current.length===prior.length+1 && isDeepStrictEqual(current.slice(0,-1),prior),'review append differs');
    const disk=pick(JSON.parse(current.at(-1))),readback=await read();
    assert.deepEqual(lines(),current,'unexpected additional review');
    steps.push({input,response:pick(reply.review),persistent:reply.persistent,disk,readback,eventSha256:hash()});
    prior=current;
  }
  const observed={eventId,route,before,open,steps,windows};
  checkResolution(observed);
  return observed;
}

export function checkResolution({eventId,route,before,open,steps,windows}){
  assert(eventId==='source-proof-1' && route==='/ops/api/events/reviews/'+eventId &&
    /^[a-f0-9]{64}$/.test(before) && steps?.length===2,'missing actual resolution lifecycle');
  const valid=t=>Number.isSafeInteger(t) && t>0;
  const state=(record,status,reason,transition,note,closedAt,reopenedAt)=>{
    const r=record.resolution;
    assert(record.eventId===eventId && record.schema==='media-server.ops.event-review-state.v1' &&
      record.present===(status!=='open') && r?.schema==='media-server.ops.resolution-state.v1','wrong resolution owner');
    const expected=[status,reason,transition,note,closedAt,reopenedAt];
    assert.deepEqual([record.resolutionStatus,record.resolutionReason,record.resolutionTransition,record.resolutionNote,
      record.resolutionClosedAtMs,record.resolutionReopenedAtMs],expected,'wrong persisted state');
    assert.deepEqual([r.status,r.reason,r.transition,r.note,r.closedAtMs,r.reopenedAtMs],expected,'wrong state projection');
    const flow=r.closeReopenLifecycle;
    assert(flow.canClose===(status!=='resolved') && flow.canReopen===(status!=='open') &&
      flow.reasonRequired===true && flow.resolutionTransition===transition,'wrong resolution actions');
    assert(r.contract.separateFromEventRecords===true && r.contract.separateFromEventPostPayload===true &&
      r.contract.eventPostPayloadChanged===false && r.contract.viewerClientExposureAdded===false,'resolution leaked');
  };
  state(open,'open','unreviewed','none','',0,0);
  const closedAt=steps[0].disk.resolutionClosedAtMs,reopenedAt=steps[1].disk.resolutionReopenedAtMs;
  assert(valid(closedAt) && valid(reopenedAt) && reopenedAt>=closedAt,'invalid transition times');
  for(const [i,step] of steps.entries()){
    const expected=i?['reopened','manual-reopen','reopen']:['resolved','operator-confirmed','close'];
    const [resolutionStatus,resolutionReason,resolutionTransition]=expected;
    const resolutionNote='fixture-'+resolutionTransition;
    assert.deepEqual(step.input,{resolutionStatus,resolutionReason,resolutionTransition,resolutionNote},'wrong review operation');
    assert(step.eventSha256===before && step.persistent===true,'event store changed or review not persistent');
    assert.deepEqual(step.response,step.disk,'response differs from review file');
    assert.deepEqual(step.readback,step.disk,'readback differs from review file');
    state(step.disk,...expected,resolutionNote,closedAt,i?reopenedAt:0);
  }
  checkResolutionWindows(windows,open,steps);
}
