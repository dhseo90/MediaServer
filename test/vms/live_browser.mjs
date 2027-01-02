// 파일 용도: 소유한 파일 소스의 실제 WebRTC 영상, 채널별 이벤트 및 시청 종료를 두 제품 역할에서 관측한다.
import {captureConsole} from './console_capture.mjs';
import {consoleAppearance} from './ui_observation.mjs';
import {fixtureViewerScopes} from '../../scripts/internal/feature_observations.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {AsyncLocalStorage} from 'node:async_hooks';
import {fileURLToPath} from 'node:url';
import {readLiveDigestDisplay} from '../../scripts/internal/v460_client_live_digest_oracle.mjs';
import {clientStatus,seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';

const read = filename => JSON.parse(fs.readFileSync(filename));
const cases = read(new URL('./live_cases.json', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const tile = '[data-tile="0"]';

const observedDeletes = new WeakMap();
const ownedFiles = ['sample_h264.mp4', 'va_four_scene_sample.mp4'];

// 화면 서버의 소유 디렉터리와 같은 파일을 읽는다. 일반 집중과 다른 서버의 경로는 바꾸지 않는다.
export const durationFiles = new AsyncLocalStorage();
export function mediaPath(file) {
  assert.equal(path.basename(file),file);
  return path.join(durationFiles.getStore() ?? path.join(root,'video'),file);
}

export function recordConflict(dir,stage,body,target){
  const reason=body?.error;
  const allowed=['duplicate source','sourceId already exists','viewId already exists'];
  const row={stage,status:409,reason:allowed.includes(reason)?reason:'other',
    responseSha256:digest(JSON.stringify(body??null)),targetSha256:digest(JSON.stringify(target)),
    duplicateSha256:body?.duplicateSourceId?digest(String(body.duplicateSourceId)):null};
  fs.appendFileSync(path.join(dir,'registration-conflicts.jsonl'),JSON.stringify(row)+'\n',{mode:0o600});
}

export function validateLiveCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases);
}

// 외부 STUN 대신 이 실행이 소유한 UDP4 소켓에서 RFC 5389 Binding 응답만 반환한다.
export async function openLocalIce(trace) {
  const now = () => performance.timeOrigin + performance.now();
  const socket = dgram.createSocket('udp4');
  socket.on('message', (msg, remote) => {
    // 원시 패킷을 보존하지 않고 소유 Binding 거래와 전송 완료를 구별한다.
    const row = trace && {at:Date.now(),received:now(), address:remote.address, port:remote.port,
      server:socket.address().port, size:msg.length, accepted:false};
    if (trace) {
      if (trace.length < 512) trace.push(row);
      else trace[0].overflow = true;
    }
    if (remote.address !== '127.0.0.1' || msg.length < 20 || msg.readUInt16BE(0) !== 1 ||
        msg.length !== 20 + msg.readUInt16BE(2) || msg.readUInt32BE(4) !== 0x2112a442) return;
    const reply = Buffer.alloc(32);
    reply.writeUInt16BE(0x0101);
    reply.writeUInt16BE(12, 2);
    msg.copy(reply, 4, 4, 20);
    reply.writeUInt16BE(0x20, 20);
    reply.writeUInt16BE(8, 22);
    reply[25] = 1;
    reply.writeUInt16BE(remote.port ^ 0x2112, 26);
    reply.writeUInt32BE(0x7f000001 ^ 0x2112a442, 28);
    if (row) Object.assign(row,{accepted:true, id:msg.toString('hex',8,20),
      responseId:reply.toString('hex',8,20), type:reply.readUInt16BE(), bytes:reply.length,
      mappedPort:reply.readUInt16BE(26) ^ 0x2112, mappedIp:reply.readUInt32BE(28) ^ 0x2112a442});
    socket.send(reply, remote.port, '127.0.0.1', row ? (error, sent) => {
      Object.assign(row,{completed:now(),sent,error:error?.code || null});
    } : undefined);
  });
  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(0, '127.0.0.1', resolve);
  });
  const port = socket.address().port;
  return {port, async close() {
    await new Promise(resolve => socket.close(resolve));
    const probe = dgram.createSocket('udp4');
    await new Promise((resolve,reject) => {
      probe.once('error',reject);
      probe.bind(port,'127.0.0.1',resolve);
    });
    await new Promise(resolve => probe.close(resolve));
  }};
}

export function liveChromeArgs(existing) {
  const policy = '--force-webrtc-ip-handling-policy=disable_non_proxied_udp';
  assert(existing.includes(policy) && existing.some(arg => arg.startsWith('--proxy-bypass-list=<-loopback>;127.0.0.1:')));
  assert(existing.includes('--proxy-server=http://vms-isolation.invalid:9'));
  // 소유 원점만 프록시를 제외한다. ICE에는 숫자 주소만 전달하고 이름 조회를 막는다.
  const common = existing.filter(arg => arg !== policy && !arg.startsWith('--host-resolver-rules='));
  return [...common, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-quic', '--allow-loopback-in-peer-connection', '--disable-features=WebRtcHideLocalIpsWithMdns'];
}

function fixtures(runtime, role) {
  const {sources} = read(runtime.registrySeedPayloadPaths.sources);
  const {views} = read(runtime.registrySeedPayloadPaths.views);
  const dir = fs.realpathSync(runtime.temporaryRoot);
  assert.equal(path.dirname(fs.realpathSync(runtime.eventStoragePath)), dir);
  assert(fs.lstatSync(runtime.eventStoragePath).isFile());
  const selected = ownedFiles.map((file, index) => {
    const source = sources.find(s => s.enabled && s.kind === 'file' && s.file === file);
    assert(source && source.canonicalSourceKey === 'file:' + file);
    const view = views.find(v => v.sourceId === source.sourceId && v.enabled && v.showEvents);
    assert(view?.allowedOverlayModes.includes('va-overlay'));
    const event = seedEventRecordFixture(path.join(dir,'live-utc.jsonl'), {sourceId:source.sourceId,
      streamId:source.canonicalSourceKey, eventId:'vms-live-' + runtime.runId + '-' + role + '-' + index,
      scenarioName:'Live camera ' + (index + 1)});
    // 이 예제의 시각은 시험기가 만든 UTC다. 근거가 없는 기존 기록과 구별한다.
    event.timeBasis='utc-ms';
    fs.appendFileSync(runtime.eventStoragePath,JSON.stringify(event)+'\n');
    const bytes = fs.readFileSync(mediaPath(file));
    return {view:view.viewId, name:view.displayName, event, file, bytes:bytes.length,
      sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  assert.equal(selected[0].view, runtime.auth.defaultViewId);
  return selected;
}

function exactOpsFixture(runtime,cameras) {
  const [first,second]=cameras.map(camera=>camera.event);
  const eventId='vms-live-'+runtime.runId+'-shared';
  const updateTime=Math.max(first.updateTime,second.updateTime)+1000;
  const scenario='Owned loading gate record';
  const competitor='Owned competing gate record';
  const unauthorized='vms-live-'+runtime.runId+'-out-of-scope';
  const event={...second,eventId,updateTime,scenarioName:scenario};
  // 저장 페이지 경계를 만들되 허용 채널의 최근 6건과 처리 요약은 오염시키지 않는다.
  const outside={...first,channelId:'outside-ops-live',sourceId:'outside-ops-live',streamId:'outside-ops-live'};
  const older=Array.from({length:500},(_,i)=>({...outside,eventId:eventId+'-older-'+i,
    updateTime:updateTime-86400000+i}));
  const rows=[...older,...older.slice(0,12).map(row=>({...row,eventId:row.eventId+'-boundary'})),
    {...second,eventId,updateTime:updateTime-1,scenarioName:competitor},event,
    {...first,eventId,updateTime,scenarioName:competitor},
    {...first,eventId:unauthorized,channelId:'outside-ops-live',sourceId:'outside-ops-live',updateTime:updateTime+1}];
  fs.appendFileSync(runtime.eventStoragePath,rows.map(row=>JSON.stringify(row)).join('\n')+'\n',{mode:0o600});
  return {event,scenario,competitor,unauthorized};
}

const loopback = new Set(['127.0.0.1','::1']);
const placeholders = new Set(['::','0.0.0.0']);

const observedIce = new WeakMap();
const digest = value => createHash('sha256').update(value).digest('hex');

// 거부 사유에는 원문 주소, SDP, 세션 식별자를 넣지 않는다.
class IceViolation extends Error {}
function requireIce(condition, reason) {
  if (!condition) throw new IceViolation(reason);
}

function candidateEndpoint(line, localInterfaces = loopback) {
  requireIce(typeof line === 'string' && !/[\r\n]/.test(line), 'candidate text');
  const fields = line.trim().split(/\s+/);
  requireIce(/^(?:a=)?candidate:\S+$/i.test(fields[0]) && /^[1-9]\d*$/.test(fields[1]) &&
    /^\d+$/.test(fields[3]) && fields[6] === 'typ' && fields.length % 2 === 0, 'candidate syntax');
  requireIce(['host','srflx','prflx'].includes(fields[7]), 'candidate type');
  requireIce(/^(udp|tcp)$/i.test(fields[2]), 'candidate transport');
  const port = Number(fields[5]);
  requireIce(/^\d+$/.test(fields[5]) && port > 0 && port <= 65535, 'candidate port');
  for (let i = 8; i < fields.length; i += 2) {
    if (fields[i].toLowerCase() === 'raddr') {
      const related = fields[i+1];
      requireIce(loopback.has(related) || placeholders.has(related) || localInterfaces.has(related.split('%')[0]),
        'related address');
    }
  }
  return {address:fields[4], port, protocol:fields[2].toLowerCase()};
}

function trickleEndpoint(item, mediaCount, interfaces) {
  requireIce(Number.isInteger(item?.sdpMLineIndex) && item.sdpMLineIndex >= 0 &&
    item.sdpMLineIndex <= 65535 && item.sdpMLineIndex < mediaCount, 'media index');
  // GStreamer와 브라우저가 보내는 정확한 빈 문자열은 해당 m-line의 수집 종료다.
  return item.candidate === '' ? null : candidateEndpoint(item.candidate, interfaces);
}

export function incomingEndpoints(items, mediaCount) {
  requireIce(Array.isArray(items), 'candidate array');
  return items.map((item, index) => {
    try {
      const endpoint = trickleEndpoint(item, mediaCount, loopback);
      requireIce(!endpoint || loopback.has(endpoint.address), 'candidate address');
      return endpoint;
    } catch (error) {
      if (error instanceof IceViolation) throw new IceViolation('item ' + index + ' ' + error.message);
      throw error;
    }
  });
}

function offerKey(sdp) {
  const fragments = new Set([...sdp.matchAll(/^a=ice-ufrag:([^\s]+)\r?$/gm)].map(match => match[1]));
  requireIce(fragments.size === 1, 'expected one bundled ICE generation');
  return digest([...fragments][0]);
}

function checkDescription(text) {
  const endpoints = [];
  assert.match(text, /^v=0\r?\n/);
  for (const line of text.split(/[\r\n]+/)) {
    if (/^a=candidate:/i.test(line)) {
      const endpoint = candidateEndpoint(line);
      requireIce(loopback.has(endpoint.address), 'SDP candidate address');
      endpoints.push(endpoint);
    }
    if (/^[co]=/i.test(line) || /^a=rtcp:\d+\s+IN\s/i.test(line)) {
      const address = line.trim().split(/\s+/).at(-1);
      assert(loopback.has(address) || placeholders.has(address), 'unexpected SDP address');
    }
  }
  return endpoints;
}

async function rejectSignaling(route, errors, direction, error) {
  const stage = new URL(route.request().url()).pathname.split('/').at(-1);
  const reason = error instanceof IceViolation ? error.message : 'invalid response or signaling operation';
  const diagnostic = [direction, stage, reason].join(' ');
  errors.push(diagnostic);
  console.error('Rejected ICE', diagnostic);
  await route.abort();
}

function signalingGuard(context, base, localIcePort, errors, flow) {
  const own = new Set(Object.values(os.networkInterfaces()).flat().filter(Boolean).map(i => i.address.split('%')[0]));
  return context.route(url => url.origin === base && (url.pathname === '/webrtc/config' ||
    /^\/client\/api\/views\/[^/]+\/webrtc\/session(?:\/[^/]+\/(?:answer|ice))?$/.test(url.pathname)), async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    const session = flow.sessions.get(pathname.slice(0,pathname.lastIndexOf('/')));
    try {
      if (request.method() === 'POST' && pathname.endsWith('/ice')) {
        const endpoint = trickleEndpoint(request.postDataJSON(), session?.mediaCount, own);
        if (!endpoint) {
          flow.ice.localEndMarkers++;
          await route.continue();
          return;
        }
        const {address} = endpoint;
        if (!loopback.has(address)) {
          // Chrome은 다른 로컬 인터페이스도 광고한다. 그 후보는 제품에 전달하기 전에 차단한다.
          assert(own.has(address.split('%')[0]));
          flow.ice.filteredHostCandidates++;
          await route.abort('blockedbyclient');
          return;
        }
        flow.ice.localCandidates++;
      }
      if (request.method() === 'POST' && pathname.endsWith('/answer')) checkDescription(request.postData());
    } catch (error) { await rejectSignaling(route, errors, 'outbound', error); return; }
    if(flow.durationAnswers && pathname.endsWith('/answer') && request.method()==='POST'){
      try{
        requireIce(session && !session.answers,'missing or repeated duration answer');
        const empty=await route.fetch({postData:Buffer.alloc(0),maxRedirects:0});
        const emptyError=(await empty.json()).error;
        assert.equal(empty.status(),400);assert.equal(emptyError,'failed to parse remote SDP answer');
        const accepted=await route.fetch({maxRedirects:0});
        const ok=(await accepted.json()).ok;
        assert.equal(accepted.status(),200);assert.equal(ok,true);
        session.answers={empty:empty.status(),emptyError,accepted:accepted.status(),ok};
        await route.fulfill({response:accepted});
        await Promise.all([empty.dispose(),accepted.dispose()]);
      }catch(error){await rejectSignaling(route,errors,'duration-answer',error);}
      return;
    }
    if (pathname.endsWith('/answer') || (pathname.endsWith('/ice') && request.method() === 'POST')) {
      await route.continue(); return;
    }
    const response = await route.fetch({maxRedirects:0});
    try {
      if (response.ok()) {
        const body = await response.json();
        if (pathname === '/webrtc/config') assertLocalIceConfig(body, localIcePort);
        else if (pathname.endsWith('/ice')) {
          requireIce(session, 'unknown offer');
          const batch = incomingEndpoints(body.candidates, session.mediaCount);
          session.endpoints.push(...batch.filter(Boolean));
          flow.ice.remoteEndMarkers += batch.filter(endpoint => !endpoint).length;
        }
        else {
          const endpoints = checkDescription(body.offer);
          const key = offerKey(body.offer);
          const mediaCount = body.offer.match(/^m=/gm)?.length;
          requireIce(mediaCount && body.sessionId && !flow.offers.has(key), 'missing or duplicate offer');
          const offer = {key, mediaCount, endpoints, pathname};
          const route=pathname + '/' + encodeURIComponent(body.sessionId);
          requireIce(!flow.sessions.has(route),'reused Live session alias');
          offer.aliasSha256=digest(route);
          flow.sessions.set(route, offer);
          flow.offers.set(key, offer);
          if (flow.afterCreate) await flow.afterCreate(pathname, body.sessionId);
        }
      } else assert(![301,302,303,307,308].includes(response.status()));
    } catch (error) { await rejectSignaling(route, errors, 'inbound', error); return; }
    await route.fulfill({response});
  });
}

// 생성자는 바꾸지 않고 제품이 실제로 사용하는 peer 참조만 수집한다.
function observeNativePeers(context) {
  return context.addInitScript(() => {
    const original = RTCPeerConnection.prototype.setRemoteDescription;
    const peers = new Set();
    Object.defineProperty(window, '__vmsObservedPeers', {value:peers});
    RTCPeerConnection.prototype.setRemoteDescription = function(...args) {
      peers.add(this);
      return Reflect.apply(original,this,args);
    };
  });
}

async function readVideoPair(video) {
  return video.evaluate(async node => {
    const track = node.srcObject?.getVideoTracks()[0];
    const pc = [...window.__vmsObservedPeers].find(p => p.getReceivers().some(r => r.track === track));
    if (!pc) return null;
    const stats = await pc.getStats();
    const inbound = [...stats.values()].find(v => v.type === 'inbound-rtp' && v.trackIdentifier === track.id && v.framesDecoded > 0);
    const transport = stats.get(inbound?.transportId);
    const selected = stats.get(transport?.selectedCandidatePairId);
    const local = stats.get(selected?.localCandidateId), remote = stats.get(selected?.remoteCandidateId);
    if (!selected || !local || !remote) return null;
    return {description:pc.remoteDescription.sdp, pair:{state:selected.state,local:local.address,
      remote:remote.address,protocol:local.protocol,remoteProtocol:remote.protocol,
      localPort:local.port,remotePort:remote.port,decoded:inbound.framesDecoded,
      received:selected.bytesReceived,localType:local.candidateType,remoteType:remote.candidateType}};
  });
}

// 같은 실행의 완결된 로그 행만 읽는다. 재선택으로 서로 다른 쌍이 보이면 귀속을 보류한다.
export function serverPair(log, key) {
  requireIce(!log.includes('[webrtc-test-selected-pair] invalid'), 'server observation failed');
  const prefix = '[webrtc-test-selected-pair] ufrag_sha256=' + key + ' ';
  const records = new Set(log.split('\n').slice(0,-1).filter(line => line.startsWith(prefix)));
  if (!records.size) return null;
  requireIce(records.size === 1, 'ambiguous server pair');
  const match = /^local=127\.0\.0\.1:(\d+) remote=127\.0\.0\.1:(\d+) protocol=(udp|tcp)$/
    .exec([...records][0].slice(prefix.length));
  requireIce(match, 'invalid server pair');
  const ports = match.slice(1,3).map(Number);
  requireIce(ports.every(port => port > 0 && port <= 65535), 'invalid server port');
  return {local:'127.0.0.1', localPort:ports[0], remote:'127.0.0.1', remotePort:ports[1], protocol:match[3]};
}

// 주소를 가린 prflx도 같은 offer, 서버 실주소, 브라우저 송신 포트와 서버 광고 후보가 모두 맞아야 한다.
export function confirmedPair(pair, server, endpoints) {
  const hidden = !pair.remote || placeholders.has(pair.remote);
  requireIce(hidden || loopback.has(pair.remote), 'browser remote address');
  requireIce(!pair.local || placeholders.has(pair.local) || loopback.has(pair.local), 'browser local address');
  if (!server || !loopback.has(pair.local) || (hidden && pair.remoteType !== 'prflx') ||
      pair.state !== 'succeeded' || !(pair.received > 0 && pair.decoded > 0)) return null;
  requireIce(pair.protocol === server.protocol && pair.remoteProtocol === server.protocol, 'transport mismatch');
  requireIce(pair.local === server.remote && pair.localPort === server.remotePort, 'browser local mismatch');
  requireIce(hidden || pair.remote === server.local, 'browser remote mismatch');
  const withheldPort = hidden && (pair.remotePort == null || pair.remotePort === 0);
  requireIce(withheldPort || pair.remotePort === server.localPort, 'browser remote port mismatch');
  if (!endpoints.some(e => e.address === server.local && e.port === server.localPort &&
      e.protocol === server.protocol)) return null;
  return {...pair, server, remoteAddressWithheld:hidden};
}

export async function selectedPair(video, deadline, view) {
  const flow = observedIce.get(video.page().context());
  let state = 'no decoded video transport';
  do {
    const sample = await readVideoPair(video);
    if (sample) {
      const {pair, description} = sample;
      const key = offerKey(description);
      const offer = flow.offers.get(key);
      requireIce(offer?.pathname === '/client/api/views/' + encodeURIComponent(view) + '/webrtc/session',
        'selected offer belongs to a different view');
      const server = serverPair(fs.readFileSync(flow.log,'utf8'), key);
      const result = confirmedPair(pair, server, offer.endpoints);
      if (result) {
        offer.confirmed = server;
        return {...result,offerKey:key,aliasSha256:offer.aliasSha256};
      }
      state = JSON.stringify({state:pair.state,local:pair.localType,remote:pair.remoteType,
        serverObserved:Boolean(server),advertised:offer.endpoints.length,received:pair.received});
    }
    await delay(100);
  } while (Date.now() < deadline);
  throw Error('Unconfirmed video ICE pair ' + state);
}

async function lifecycleStatus(admin, base) {
  const response = await admin.get(base + '/ops/api/runtime/status', {maxRedirects:0});
  assert.equal(response.status(), 200);
  const lifecycle = (await response.json()).sourceLifecycle;
  assert(Number.isInteger(lifecycle.clientSessionAliases) && Number.isInteger(lifecycle.httpEgressSessions));
  return lifecycle;
}

export async function resources(admin, base) {
  const lifecycle = await lifecycleStatus(admin, base);
  return {aliases:lifecycle.clientSessionAliases, peers:lifecycle.httpEgressSessions};
}

export async function releasedSubscriptions(admin, base) {
  const life = await lifecycleStatus(admin,base);
  const counts = {sessions:life.activeSessions, resources:life.resourceActiveSessions, taps:life.activeAnalysisTaps};
  assert.deepEqual(counts,{sessions:0,resources:0,taps:0});
  return counts;
}

export async function eventually(fn, message, timeout = 9000) {
  const end = Date.now() + timeout;
  do {
    const observed = await fn();
    if (observed) return observed;
    await delay(100);
  } while (Date.now() < end);
  throw Error(message);
}

// 단독 시청 세션이 소유한 실제 분석 탭의 파일을 seed의 원본과 대조한다.
async function playingSource(admin, base, camera) {
  let last;
  return eventually(async () => {
    const response = await admin.get(base + '/ops/api/runtime/status', {maxRedirects:0});
    assert.equal(response.status(),200);
    const status = await response.json();
    const taps = status.analysisMatching.activeTaps.filter(tap => tap.refCount > 0);
    const summary = JSON.stringify({aliases:status.sourceLifecycle.clientSessionAliases,
      peers:status.sourceLifecycle.httpEgressSessions, taps:taps.map(tap => ({
        kind:tap.sourceKind, references:tap.refCount, file:ownedFiles.find(file => path.basename(tap.streamKey) === file)
      }))});
    if (summary !== last) console.log('Active media',summary);
    last = summary;
    if (status.sourceLifecycle.clientSessionAliases !== 1 || status.sourceLifecycle.httpEgressSessions !== 1 ||
        taps.length !== 1 || taps[0].sourceKind !== 'file' || !taps[0].streamKey.startsWith('file::')) return false;
    const active = path.resolve(root,taps[0].streamKey.slice('file::'.length));
    if (active !== fs.realpathSync(mediaPath(camera.file))) return false;
    return {file:camera.file,sha256:camera.sha256,activeTaps:taps.length,references:taps[0].refCount};
  }, 'active media source differs from selected camera');
}

async function playing(surface, camera, tileSelector='[data-tile][aria-current="true"]') {
  const selected = surface.locator(tileSelector);
  const video = selected.locator('video');
  await video.waitFor({state:'visible'});
  await video.scrollIntoViewIfNeeded();
  const deadline = Date.now() + 17000;
  const measurements = await video.evaluate(async el => {
    let timer;
    const observed = new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 32; canvas.height = 18;
      const pixels = canvas.getContext('2d',{willReadFrequently:true});
      el.requestVideoFrameCallback((_, first) => {
        const readFrame = (__, last) => {
          pixels.drawImage(el,0,0,32,18);
          const rgba = pixels.getImageData(0,0,32,18).data;
          let min = 255, max = 0;
          for (let i = 0; i < rgba.length; i += 4) {
            const light = Math.round((rgba[i] + rgba[i+1] + rgba[i+2])/3);
            min = Math.min(min,light); max = Math.max(max,light);
          }
          if (max - min < 8 || last.presentedFrames <= first.presentedFrames || last.mediaTime <= first.mediaTime) {
            el.requestVideoFrameCallback(readFrame);
            return;
          }
          const r = el.getBoundingClientRect();
          const track = el.srcObject?.getVideoTracks()[0];
          resolve({width:el.videoWidth,height:el.videoHeight,cssWidth:r.width,cssHeight:r.height,
            luminanceRange:max - min, fit:getComputedStyle(el).objectFit, first:first.presentedFrames,last:last.presentedFrames,
            startTime:first.mediaTime,endTime:last.mediaTime,track:track?.readyState, muted:track?.muted});
        };
        el.requestVideoFrameCallback(readFrame);
      });
    });
    try {
      return await Promise.race([observed,new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Owned video did not present two frames')), 17000);
      })]);
    } finally { clearTimeout(timer); }
  });
  assert(measurements.width > 0 && measurements.height > 0 && measurements.cssWidth > 0 && measurements.cssHeight > 0);
  assert(measurements.last > measurements.first && measurements.endTime > measurements.startTime);
  assert.equal(measurements.track, 'live'); assert.equal(measurements.muted, false);
  assert.equal(measurements.fit, 'contain');
  assert.equal(await selected.getAttribute('data-view-id'), camera.view);
  assert.equal(await selected.locator('[data-mode-action="va-overlay"]').getAttribute('aria-pressed'), 'true');
  return {fileSha256:camera.sha256, fileBytes:camera.bytes, view:camera.view, ...measurements,pair:await selectedPair(video,deadline,camera.view)};
}

async function selectedEvents(surface, context, base, camera, other) {
  const response = await context.request.get(base + '/client/api/views/' + camera.view + '/events?limit=6', {maxRedirects:0});
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert.equal(payload.view.viewId, camera.view);
  assert.doesNotMatch(JSON.stringify(payload), /"(snapshotPath|clipPath|recordingLinkId|playbackUrl|recordings)"\s*:/);
  console.log('Selected events', {provided:payload.events.provided,count:payload.events.recent?.length,
    matched:payload.events.recent?.some(e => e.eventId === camera.event.eventId)});
  assert(payload.events.provided && payload.events.recent.some(e => e.eventId === camera.event.eventId));
  assert(!payload.events.recent.some(e => e.eventId === other.event.eventId));
  const cards = surface.locator('#liveDockEvents .live-dock-event');
  const target = '/client/events#'+new URLSearchParams({view:camera.view,event:camera.event.eventId});
  const card = surface.locator('#liveDockEvents .live-dock-event:has(a.live-event-open[href="' + target + '"]) strong');
  await card.scrollIntoViewIfNeeded();
  await card.waitFor({state:'visible'});
  assert(await card.evaluate(async node => {
    node.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    await new Promise(resolve => requestAnimationFrame(resolve));
    const r = node.getBoundingClientRect();
    const element = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return node.contains(element);
  }), 'selected camera event is obscured');
  const language=await surface.locator('html').getAttribute('lang');
  assert.equal(await surface.locator('.live-dock-event-head h3').innerText(),
    language==='en'?'Recent events for '+camera.name:camera.name+' 최근 이벤트');
  const liveHeading=surface.getByRole('heading',{name:language==='en'?'Live':'라이브',exact:true});
  assert(await liveHeading.evaluate(h=>h.getBoundingClientRect().width<=1 && getComputedStyle(h).overflow==='hidden'),
    'viewer Live heading must remain accessible and visually hidden');
  const row=card.locator('..').locator('..');
  assert.equal(await card.textContent(),language==='en'?'Person detected':'사람 감지');
  assert.equal(await row.locator('.live-event-camera').innerText(),camera.name);
  const time=row.locator('time');
  const expectedTime=new Date(camera.event.updateTime);
  assert.equal(await time.getAttribute('datetime'),expectedTime.toISOString());
  const timezone=await surface.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(await time.innerText(),expectedTime.toLocaleTimeString(language==='en'?'en-GB':'ko',
    {hour:'2-digit',minute:'2-digit',hour12:false,timeZone:timezone}));
  assert(!(await cards.locator('.live-event-camera').allTextContents()).includes(other.name));
  assert.equal(await cards.locator('a[href*="event=' + other.event.eventId + '"]').count(),0);
  assert.equal(await surface.locator('[data-ops-live-recording-strip],[data-ops-scene-photo],#liveDockEvents a[href^="/ops"]').count(),0);
  const nonExposure=!(await row.innerText()).includes(camera.event.scenarioName);
  assert(nonExposure,'viewer live event exposes scenario details');
  return {view:payload.view.viewId,fixtureEvent:camera.event.eventId,href:target,text:await row.locator('.live-event-camera').innerText(),
    title:await card.textContent(),lang:language,updateTime:camera.event.updateTime,visible:await card.isVisible(),
    nonExposure,
    otherEventPresent:payload.events.recent.some(e=>e.eventId===other.event.eventId)};
}

export async function observeStart(page, camera, action) {
  const pathname = '/client/api/views/' + camera.view + '/webrtc/session';
  const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === pathname &&
    r.request().method() === 'POST'), action()]);
  assert.equal(response.status(),200); assert.equal(response.request().postDataJSON().overlayMode, 'va-overlay');
  const {sessionId,offer} = await response.json();
  assert(typeof sessionId === 'string' && sessionId.length && /^v=0/.test(offer));
  return pathname + '/' + encodeURIComponent(sessionId);
}

export async function released(context, base, session) {
  await eventually(() => observedDeletes.get(context)?.has(session), 'product did not request DELETE for the owned alias');
  const status = await eventually(async () => {
    const response = await context.request.get(base + session + '/ice', {maxRedirects:0});
    return response.status() === 404 && response.status();
  }, 'stale WebRTC alias still exists');
  return {deleteRequested:observedDeletes.get(context).has(session),staleIceStatus:status};
}

async function denied(context, base, target, expected) {
  const response = await context.request.get(base + target, {maxRedirects:0});
  assert.equal(response.status(), expected, target);
  return {route:target, status:response.status()};
}

export async function roleContext(browser, runtime, role, isolateContext, freshViewerPassword,fixtureUsername=runtime.auth.usernames.viewer) {
  // 로그아웃은 서버의 세션도 폐기한다. 후속 검색이 쓸 저장 쿠키를 복제하지 않는다.
  const fresh = freshViewerPassword !== undefined;
  if (fresh) assert(role==='viewer' && freshViewerPassword);
  const state = fresh ? {} : {storageState:read(runtime.roleStateMapPath).roles[role]};
  const context = await browser.newContext({...state, serviceWorkers:'block',
    viewport:{width:1600,height:900}, colorScheme:'light'});
  try {
    const blocked = await isolateContext(context, runtime.httpBase);
    if (fresh) {
      const login = await context.request.post(runtime.httpBase+'/login',{
        form:{username:fixtureUsername,password:freshViewerPassword},maxRedirects:0,
      });
      assert.equal(login.status(),302);
    }
    const deletes = new Set();
    observedDeletes.set(context,deletes);
    context.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === runtime.httpBase && request.method() === 'DELETE') deletes.add(url.pathname);
    });
    const who = await context.request.get(runtime.httpBase + '/auth/whoami', {maxRedirects:0});
    const identity = await who.json();
    assert(who.status() === 200 && identity.authenticated && identity.role === role);
    if (fresh) assert.equal(identity.username,fixtureUsername);
    return {context, blocked, role:identity.role};
  } catch (error) { await context.close(); throw error; }
}

async function openLiveTools(page) {
  const menu=page.locator('details.workspace-actions');
  if(!await menu.evaluate(node=>node.open))await menu.locator('summary').click();
  return async()=>{if(await menu.evaluate(node=>node.open))await menu.locator('summary').click();};
}

async function liveTileGeometry(page) {
  return page.locator('.client-live-video-grid').evaluate(grid=>{
    const tiles=[...grid.querySelectorAll('[data-tile]')];
    const [topLeft,topRight,bottomLeft]=tiles.map(tile=>tile.getBoundingClientRect());
    const background=node=>getComputedStyle(node).backgroundColor.match(/[\d.]+/g).map(Number);
    return {
      row:Number.parseFloat(getComputedStyle(grid).rowGap),
      column:Number.parseFloat(getComputedStyle(grid).columnGap),
      separation:[topRight.left-topLeft.right,bottomLeft.top-topLeft.bottom],
      tiles:tiles.map(tile=>{
        const stage=tile.querySelector('.tile-stage');
        const video=stage.querySelector('video');
        const head=stage.querySelector('.tile-head');
        const bounds=video.getBoundingClientRect();
        const label=head.getBoundingClientRect();
        return {backgrounds:[tile,stage,video].map(background),label:background(head),height:label.height,
          overlay:Math.abs(label.bottom-bounds.bottom)<1 && label.top>=bounds.top};
      }),
    };
  });
}

async function readLiveDensities(page) {
  await page.locator('#liveSaveLayoutPreference[data-layout-loaded="true"]').waitFor();
  await page.locator('#liveGridSize').selectOption('4');
  const close=await openLiveTools(page);
  const select=page.locator('#liveDensity');
  await select.selectOption('comfortable');
  const comfortable=await liveTileGeometry(page);
  await select.selectOption('compact');
  const compact=await liveTileGeometry(page);
  await close();
  return {comfortable,compact};
}

function inspectLiveDensities({comfortable,compact},route,theme) {
  const defects=[];
  if (![comfortable.row,comfortable.column,compact.row,compact.column].every(Number.isFinite) ||
      !(comfortable.row>compact.row && comfortable.column>compact.column)){
    defects.push(`${route} ${theme}: comfortable ${comfortable.row}/${comfortable.column}px, compact ${compact.row}/${compact.column}px`);
  }
  for(const {row,column,separation,tiles} of [comfortable,compact]){
    if (Math.abs(separation[0]-column)>0.5 || Math.abs(separation[1]-row)>0.5 ||
        tiles.some(t=>!t.overlay || t.height!==tiles[0].height || t.height<=0 || t.height>36 ||
          t.backgrounds.some(rgb=>rgb.slice(0,3).some(component=>component>16)) ||
          t.label.slice(0,3).some(component=>component>24))){
      defects.push(`${route} ${theme}: unexpected tile geometry ${JSON.stringify({row,column,separation,tiles})}`);
    }
  }
  return defects;
}

async function verifyDensityPersistence(page,base,geometries) {
  const grid=page.locator('.client-live-video-grid');
  const read=async()=>grid.evaluate(node=>[getComputedStyle(node).rowGap,getComputedStyle(node).columnGap].map(Number.parseFloat));
  for(const [density,other] of [['compact','comfortable'],['comfortable','compact']]){
    const close=await openLiveTools(page);
    await page.locator('#liveDensity').selectOption(density);
    await close();
    const expected=[geometries[density].row,geometries[density].column];
    assert.deepEqual(await read(),expected);
    const [saved]=await Promise.all([
      page.waitForResponse(r=>r.url()===base+'/client/api/preferences/live-layout' && r.request().method()==='PUT'),
      page.locator('#liveSaveLayoutPreference').click(),
    ]);
    assert.equal(saved.status(),200);
    assert.equal(saved.request().postDataJSON().workspaceLayout.density,density);
    assert.equal((await saved.json()).saved,true);
    await page.evaluate(value=>localStorage.setItem('mediaServerClientLiveDensity',value),other);
    await page.reload();
    await page.locator('#liveSaveLayoutPreference[data-layout-loaded="true"]').waitFor();
    assert.equal(await grid.getAttribute('data-density'),density);
    assert.deepEqual(await read(),expected);
  }
}

// 버튼을 표시한 타일만 검사한다. 포커스 이동으로 페이지가 스크롤돼도 격자 안의 위치는 그대로여야 한다.
async function tileTargets(target) {
  return target.evaluate(async node=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const rect=el=>el.getBoundingClientRect().toJSON();
    const box=selector=>rect(node.querySelector(selector));
    const grid=node.closest('.client-live-video-grid');
    const tiles=[...grid.querySelectorAll('[data-tile]')];
    const buttons=[...node.querySelectorAll('.tile-actions button')];
    const origin=rect(grid);
    const title=box('.tile-title'), name=box('.tile-title h3'), status=box('.tile-title [data-role="status"]');
    const text=document.createRange();
    text.selectNodeContents(node.querySelector('.tile-title h3'));
    return {
      tile:rect(node), video:box('video'), head:box('.tile-head'), name, dot:box('.live-presence'),
      nameSpace:title.right-name.left-status.width-6, textWidth:text.getBoundingClientRect().width,
      info:box('[data-role="info-overlay"]'), hint:box('[data-role="placeholder"]'),
      buttons:buttons.filter(b=>b.checkVisibility({visibilityProperty:true})).map(rect),
      overflow:[document.documentElement,grid,node,node.querySelector('.tile-head')].map(el=>el.scrollWidth-el.clientWidth),
      layout:tiles.map(t=>{
        const r=rect(t);
        return [r.left-origin.left,r.top-origin.top,r.width,r.height];
      }),
    };
  });
}

function assertTileTargets(observed,width,count) {
  const {tile,head,name,dot,buttons,info,hint,overflow}=observed;
  const inside=(a,b)=>a.left>=b.left && a.right<=b.right && a.top>=b.top && a.bottom<=b.bottom;
  const apart=(a,b)=>a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top;
  assert.equal(buttons.length,count);
  for(const [i,b] of buttons.entries()){
    assert(b.width>=44 && b.height>=44,`tile target ${i} at ${width}px: ${b.width}×${b.height}, expected ≥44×44`);
    assert(inside(b,tile) && inside(b,head) && apart(b,name) && apart(b,dot));
    assert(buttons.slice(i+1).every(other=>apart(b,other)));
  }
  assert(inside(head,tile) && head.bottom===tile.bottom);
  assert(dot.width>0 && inside(dot,head) && inside(name,head));
  // 짧은 이름 뒤의 여백은 상태 다음에 남고, 긴 이름은 최소 80px까지 표시한다.
  assert(observed.nameSpace>=80 && name.width>=Math.min(80,observed.textWidth));
  assert.deepEqual(observed.video,tile);
  const twoRows=(width===320 && count>=5) || (width===390 && count===6);
  assert.equal(name.bottom<=buttons[0].top,twoRows,'타일 이름 줄 배치');
  for(const [label,panel] of Object.entries({info,hint})){
    assert(panel.height>0 && inside(panel,tile) && panel.bottom<=head.top,
      `${label} at ${width}px: bottom ${panel.bottom}, bar starts at ${head.top}`);
  }
  assert.deepEqual(overflow,[0,0,0,0]);
}

// 누르는 영역과 실제로 칠한 영역을 구분해, 눌린 VA 버튼의 밝은 배경만 픽셀로 잰다.
async function pressedBackgroundHeight(target) {
  const button=target.locator('[data-mode-action="va-overlay"][aria-pressed="true"]');
  const png=await button.screenshot({scale:'css'});
  return button.evaluate(async (_,data)=>{
    const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
    try{
      const canvas=document.createElement('canvas');
      canvas.width=bitmap.width;
      canvas.height=bitmap.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(bitmap,0,0);
      const {width,height,data:pixels}=ctx.getImageData(0,0,canvas.width,canvas.height);
      const rows=[];
      for(let y=0;y<height;y++){
        let bright=0;
        for(let x=0;x<width;x++){
          const p=4*(y*width+x);
          if(Math.min(pixels[p],pixels[p+1],pixels[p+2])>200)bright++;
        }
        if(bright>=6)rows.push(y);
      }
      return rows.length ? rows.at(-1)-rows[0]+1 : 0;
    }finally{bitmap.close();}
  },png.toString('base64'));
}

async function shortNameGap(target) {
  return target.evaluate(node=>{
    const textBox=selector=>{
      const range=document.createRange();
      range.selectNodeContents(node.querySelector(selector));
      return range.getBoundingClientRect();
    };
    const name=textBox('h3'), status=textBox('[data-role="status"]');
    if(!name.width || name.width>=80 || !status.width || status.top>=name.bottom || status.bottom<=name.top)
      throw Error('짧은 이름과 상태가 같은 줄에 보여야 한다');
    return status.left-name.right;
  });
}

function assertTileAppearance(height,gap) {
  const issues=[];
  if(!(height>0 && height<=28))issues.push('VA background height '+height+'px, expected 1–28px');
  if(!(gap>=0 && gap<=8))issues.push('short name gap '+gap+'px, expected 0–8px');
  assert.deepEqual(issues,[]);
}

async function checkTileTargets(page,base,route,view) {
  const first=page.locator(tile), second=page.locator('[data-tile="1"]');
  for(const lang of ['ko','en']){
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base+route+'?lang='+lang);
    await page.locator('#liveSaveLayoutPreference[data-layout-loaded="true"]').waitFor();
    await page.locator('#liveGridSize').selectOption('4');
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    const close=await openLiveTools(page);
    if(!await page.locator('#liveInfoOverlayToggle').isChecked())await page.locator('label.live-info-toggle').click();
    await close();
    const wide=await tileTargets(first);
    assert.equal(wide.head.height,32);
    assert.deepEqual(wide.buttons.map(b=>b.height),[26,26,26,26,26]);
    assert.deepEqual(wide.buttons.slice(2).map(b=>b.width),[26,26,26]);
    await page.setViewportSize({width:521,height:900});
    const edge=await tileTargets(first);
    assert.equal(edge.head.height,32);
    const sizes=value=>value.buttons.map(b=>[b.width,b.height]);
    assert.deepEqual(sizes(edge),sizes(wide));
    for(const width of [520,390,320]){
      await page.setViewportSize({width,height:900});
      await page.mouse.move(0,0);
      await first.focus();
      const selected=await tileTargets(first);
      assertTileTargets(selected,width,5);
      const hidden=await tileTargets(second);
      assert.equal(hidden.head.height,32);
      assert.equal(hidden.buttons.length,0);
      await second.focus();
      const focused=await tileTargets(second);
      assert.deepEqual(focused.layout,selected.layout);
      assertTileTargets(focused,width,route==='/ops/live'?6:3);
      if(width===390){
        const style=await page.addStyleTag({content:'.tile-actions button{height:26px!important;min-height:26px!important}'});
        const broken=await tileTargets(first);
        assert.throws(()=>assertTileTargets(broken,width,5),/tile target .*×26, expected ≥44×44/);
        await style.evaluate(el=>el.remove());
      }
    }
    // 한국어 320px와 영어 390px에서 실제 버튼을 눌러 프레임 수신과 해당 세션 반환을 확인한다.
    await page.setViewportSize({width:lang==='ko'?320:390,height:900});
    const height=await pressedBackgroundHeight(first);
    const full=await page.addStyleTag({content:'.tile-actions [aria-pressed="true"]{background:white!important}'});
    const oversized=await pressedBackgroundHeight(first);
    await full.evaluate(el=>el.remove());
    const session=await observeStart(page,{view},()=>first.locator('[data-action="toggle-playback"]').click());
    await playing(page,{view},tile);
    await first.locator('[data-action="stop"]').click();
    await released(page.context(),base,session);
    await page.locator(tile+'[data-view-id=""]').waitFor();
    const gap=await shortNameGap(first);
    assertTileAppearance(height,gap);
    assert.throws(()=>assertTileAppearance(oversized,gap),/VA background height/);
    const stretched=await page.addStyleTag({content:'.tile-title h3{flex:1!important;max-width:none!important}'});
    const separated=await shortNameGap(first);
    await stretched.evaluate(el=>el.remove());
    assert.throws(()=>assertTileAppearance(height,separated),/short name gap/);
  }
}

async function tileActionLabels(page,current) {
  const language=await page.locator('html').getAttribute('lang');
  const names=language==='en' ? [current==='play'?'Play tile 1':'Stop tile 1','Clear tile 1']
    : [current==='play'?'타일 1 재생':'타일 1 정지','타일 1 비우기'];
  const controls=page.locator(tile);
  for(const [index,icon] of [current,'clear'].entries()){
    const button=controls.getByRole('button',{name:names[index],exact:true});
    assert.equal(await button.getAttribute('title'),names[index]);
    const glyph=button.locator('[aria-hidden="true"][data-icon="'+icon+'"]');
    assert.equal(await glyph.count(),1);
    assert(glyph && (await glyph.boundingBox())?.width>0,'drawn tile icon '+icon);
  }
}

// SDP와 ICE는 신호 교환에만 허용한다. 사용자에게 전달되는 상태·배치 및 표시 계층은 따로 판독한다.
export function assertViewerProjection(value, privateValues = []) {
  const text = JSON.stringify(value);
  assert(text && !/(?:rtsp|rtsps|whep|https?):\/\/|\b(?:(?:source|developer|rtsp|whep) ?url|raw ?json|debugCounters|BBox ?diagnostics|passwordHash|tokenHash)\b|\b(?:sdp|ice|iceCandidates?|iceServers|internalReason|reasonCode|no-subscriber|source-unreachable)\b|candidate:|v=0\\r\\n/i.test(text),
    'private material in viewer data');
  for (const forbidden of privateValues) assert(!forbidden || !text.includes(forbidden), 'private locator in viewer data');
}

async function overlay(surface, camera) {
  const toggle = surface.locator('#liveInfoOverlayToggle');
  const panel = surface.locator(tile + ' [data-role="info-overlay"]');
  // 공간보다 작은 실제 checkbox는 label을 눌러 키오스크에서도 동일한 사용자 경로를 거친다.
  const closeTools=await openLiveTools(surface);
  if (!(await toggle.isChecked())) await surface.locator('label.live-info-toggle').click();
  await closeTools();
  await panel.waitFor();
  const bounds = await panel.evaluate(node => {
    const rect = node.getBoundingClientRect(), stage = node.closest('.tile-stage').getBoundingClientRect();
    return {width:rect.width,height:rect.height, inside:rect.left >= stage.left - 1 && rect.top >= stage.top - 1 &&
      rect.right <= stage.right + 1 && rect.bottom <= stage.bottom + 1,
      title:node.querySelector('[data-overlay="title"]').textContent};
  });
  assert(bounds.inside && bounds.width > 0 && bounds.height > 0);
  assert.equal(bounds.title, camera.name);
  const info = await panel.evaluate(node => ({
    fields: [...node.querySelectorAll('[data-overlay]')].map(n => n.dataset.overlay),
    text: node.textContent, labels: [...node.querySelectorAll('[title],[aria-label]')].map(n => [n.title,n.ariaLabel]),
  }));
  for (const name of ['title','connection','fps','bitrate','dropped','freeze','reconnect']) assert(info.fields.includes(name));
  assertViewerProjection(info,[camera.file]);
  await openLiveTools(surface);
  await surface.locator('label.live-info-toggle').click();
  await closeTools();
  await panel.waitFor({state:'hidden'});
  assert.equal(await toggle.isChecked(),false);
  // 같은 타일의 꺼짐 이후에도 협상된 영상이 유지되는지 확인한다.
  const next=await playing(surface,camera);
  return {...bounds,hidden:await panel.isHidden(),after:next};
}

async function releasedLive(context,base,session){
  return {...await released(context,base,session),aliasSha256:digest(session)};
}

async function viewer(page, context, admin, base, test, cameras) {
  const [first, second] = cameras;
  const source = page.locator(test.control);
  await source.first().waitFor();
  assert.deepEqual(await source.evaluateAll(nodes => nodes.map(n => n.dataset.sourceView)), [first.view]);
  assert.equal(await page.locator('a[href^="/ops"], a[href^="/lab"], [data-vms-ops-live]').count(), 0);
  const search = page.locator('#liveSourceSearch');
  await search.fill('vms-no-such-camera');
  await source.waitFor({state:'hidden'});
  await search.fill(first.name);
  await source.waitFor();
  const site = page.locator('details[data-tree-level="site"] > summary').first();
  await site.press('Enter'); await source.waitFor({state:'hidden'});
  await site.press('Enter'); await source.waitFor();
  const session = await observeStart(page, first, () => source.press('Enter'));
  const frames = {...await playing(page, first),source:await playingSource(admin,base,first)};
  await tileActionLabels(page,'stop');
  const originalTrack = await page.locator(tile + ' video').evaluateHandle(video => video.srcObject.getVideoTracks()[0]);
  const layouts = [];
  try {
    for (const count of [1,4,1]) {
      await page.locator('#liveGridSize').selectOption(String(count));
      await page.locator('[data-testid="client-live-drop-grid"][data-grid-size="' + count + '"]').waitFor();
      assert.equal(await page.locator('[data-tile]').count(), count);
      const video = page.locator(tile + ' video');
      assert(await video.evaluate((element, track) => element.srcObject?.getVideoTracks()[0] === track, originalTrack));
      assert.equal(await page.locator(tile).getAttribute('aria-current'),'true');
      assert.equal(await source.getAttribute('aria-selected'),'true');
      const advancing = await playing(page, first);
      assert.deepEqual(await resources(admin,base),{aliases:1,peers:1});
      assert(!observedDeletes.get(context).has(session));
      layouts.push({count,view:first.view,trackRetained:true,mediaTime:advancing.endTime});
    }
  } finally { await originalTrack.dispose(); }
  const active = await resources(admin, base);
  const analysis = await eventually(async () => {
    const response = await admin.get(base + '/ops/api/runtime/status',{maxRedirects:0});
    assert.equal(response.status(),200);
    const status = await response.json();
    const taps = status.sessionManager.activeAnalysisTaps;
    const sent = status.webrtcHttp.metadataDataChannel.sessions.find(row => row.enabled && row.open && row.sentCount > 0);
    return taps > 0 && sent && {activeAnalysisTaps:taps, dataChannel:sent.label, sent:sent.sentCount};
  }, 'actual VA tap and metadata were not observed');
  assert(active.aliases === 1 && active.peers === 1);
  const nextPoll = await page.waitForResponse(response =>
    response.url() === base + '/client/api/views/' + first.view + '/events?limit=6' &&
    response.request().method() === 'GET', {timeout:9000});
  assert.equal(nextPoll.status(),200);
  const events = await selectedEvents(page, context, base, first, second);
  const displays = [];
  const {measureWorkspace,checkWorkspace}=await import('./shell_browser.mjs');
  for (const [width,language,theme] of [[320,'ko','light'],[390,'en','dark'],[760,'ko','light'],[1180,'en','dark'],[1600,'ko','light']]) {
    await page.setViewportSize({width,height:900});
    try {
      const nav=page.locator('button.vms-nav-toggle');
      const compact=width<=860;
      if(compact){await nav.waitFor();if(await nav.getAttribute('aria-expanded')==='false')await nav.click();}
      await page.locator('header.app-chrome .language-select').selectOption(language);
      if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('#themeToggleBtn').click();
      await page.waitForFunction(([lang,mode]) => document.documentElement.lang === lang &&
        document.documentElement.dataset.lang === lang && document.documentElement.dataset.theme === mode &&
        document.querySelector('header.app-chrome .language-select')?.value === lang, [language,theme]);
      if(compact && await nav.getAttribute('aria-expanded')==='true')await nav.click();
    } catch (error) {
      // 정리 전에 표시 설정만 남긴다. 진단 실패가 원래 예외를 가리지 않게 한다.
      const actual = await page.evaluate(() => {
        const root = document.documentElement;
        const known = value => ['ko','en','light','dark'].includes(value) ? value : 'unknown';
        return {width:innerWidth, lang:known(root.lang), dataLang:known(root.dataset.lang),
          selected:known(document.querySelector('header.app-chrome .language-select')?.value),
          theme:known(root.dataset.theme), savedLang:known(localStorage.getItem('mediaServerLanguage')),
          savedTheme:known(localStorage.getItem('mediaServerTheme'))};
      }).catch(() => null);
      console.error('Live appearance mismatch', {width,language,theme,actual});
      throw error;
    }
    const advancing = await playing(page, first);
    const geometry = await page.locator(tile + ' video').evaluate(el => {
      const r = el.getBoundingClientRect();
      const scale = Math.min(r.width / el.videoWidth,r.height / el.videoHeight);
      return {viewport:innerWidth,width:r.width,height:r.height,paintWidth:scale * el.videoWidth,paintHeight:scale * el.videoHeight,
        visibleHeight:Math.min(innerHeight,r.bottom)-Math.max(0,r.top),left:r.left,right:r.right,fit:getComputedStyle(el).objectFit,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme};
    });
    assert.equal(geometry.lang,language);
    assert.equal(geometry.theme,theme);
    if(width<=390) assert(geometry.left>=-1 && geometry.left<=1 && geometry.right>=width-1,'mobile video spans viewport');
    assert(geometry.viewport === width && geometry.left >= -1 && geometry.right <= width + 1 &&
      geometry.visibleHeight > 0 && geometry.paintWidth > 0 && geometry.paintHeight > 0 && geometry.fit === 'contain');
    const workspace=await measureWorkspace(page);
    checkWorkspace(workspace,'/client/live',width,theme,false);
    assert(workspace.rows.some(row=>row.kind==='video'));
    displays.push({...geometry,mediaTime:advancing.endTime,workspace});
  }
  const info = await overlay(page, first);
  assert.equal(info.after.pair.aliasSha256,digest(session));
  assert.equal(info.after.pair.offerKey,frames.pair.offerKey);
  const tracks = await page.locator(tile + ' video').evaluateHandle(el => el.srcObject.getVideoTracks());
  await page.locator(tile + ' [data-action="stop"]').click();
  const cleanup = await releasedLive(context, base, session);
  const ended = await tracks.evaluate(list => list.map(track => track.readyState));
  await tracks.dispose();
  assert(ended.length && ended.every(state => state === 'ended'));
  assert(await page.locator(tile + ' video').evaluate(el => el.srcObject === null));
  const errors = [await denied(context, base, '/ops/home', 403),
    await denied(context, base, '/client/api/views/' + second.view + '/events?limit=6', 403)];
  const restrictedPath = '/client/api/views/' + second.view + '/webrtc/session';
  const forbidden = await context.request.post(base + restrictedPath,{data:{overlayMode:'raw'},maxRedirects:0});
  assert.equal(forbidden.status(),403);
  assert.deepEqual(await resources(admin,base),{aliases:0,peers:0});
  errors.push({method:'POST',route:restrictedPath,status:forbidden.status()});
  const detailSession = await observeStart(page,first,() => source.press('Enter'));
  assert(detailSession !== session,'reconnect reused the stopped alias');
  const reconnect = await playing(page,first);
  const eventLink = page.locator('#liveDockEvents a.live-event-open');
  const detail = '/client/events#' + new URLSearchParams({view:first.view,event:first.event.eventId});
  await eventLink.and(page.locator('[href="' + detail + '"]')).press('Enter');
  await page.waitForURL(base + detail);
  const detailRelease = await releasedLive(context,base,detailSession);
  const current = page.locator('[data-client-event][aria-current="true"]');
  await current.waitFor();
  // 내부 번호는 주소의 대상과 일치하고, DOM은 시각·카메라·종류로 선택을 대조한다.
  const verifyDetail=async()=>{
    assert.equal(await current.getAttribute('data-client-event'),'');
    assert.equal(await current.locator('time').getAttribute('datetime'),new Date(first.event.updateTime).toISOString());
    const text=await current.innerText();
    assert(text.includes(first.name)&&/감지|Detection/.test(text));
    assert(!text.includes(first.event.scenarioName)&&!text.includes(first.event.eventId));
  };
  await verifyDetail();
  assert.equal(await current.evaluate(el => document.activeElement === el),true);
  await current.evaluate(el=>el.dataset.clientEvent='unexpected-id');
  try{await assert.rejects(verifyDetail,{code:'ERR_ASSERTION',actual:'unexpected-id',expected:''});}
  finally{await current.evaluate(el=>el.dataset.clientEvent='');}
  const back = '/client/live#view=' + first.view;
  const backLink = page.locator('.client-events-head button[data-open-live]');
  assert.equal(await backLink.getAttribute('href'),null);
  await backLink.press('Enter');
  await page.waitForURL(base + back);
  await page.locator('[data-source-view="' + first.view + '"][aria-selected="true"]').waitFor();
  const visible = await page.locator('body').innerText();
  for (const value of [first.file, second.file, 'rtsp://', '/lab/', 'debugCounters']) assert(!visible.includes(value));
  return {normal:{frames,events,info,active,analysis,detail,back,reconnect,distinctAlias:true}, error:errors, boundary:{layouts,displays,ended,detailRelease,...cleanup}};
}

// 기존 이탈·폴링 판독이 끝난 뒤 같은 viewer로 실제 재생 중 로그아웃한다.
// 인증 소멸 뒤의 접근 거부만으로 세션 반환을 추정하지 않는다.
async function logoutPlaying(page,context,admin,base,camera,control) {
  const entry = await page.goto(base+'/client/live');
  assert.equal(entry.status(),200);
  const session = await observeStart(page,camera,()=>page.locator(control).press('Enter'));
  const frames = await playing(page,camera);
  const active = await resources(admin,base);
  assert.deepEqual(active,{aliases:1,peers:1});
  const navToggle=page.locator('button.vms-nav-toggle');
  if(await navToggle.isVisible() && await navToggle.getAttribute('aria-expanded')==='false')await navToggle.click();
  const [logout] = await Promise.all([
    page.waitForResponse(r=>r.url()===base+'/logout' && r.request().method()==='POST'),
    page.waitForURL(base+'/login'),
    page.locator('form[action="/logout"][data-live-logout-cleanup-bound="1"] button[type="submit"]').click(),
  ]);
  assert.equal(logout.status(),302);
  assert(observedDeletes.get(context)?.has(session),'logout did not request owned session deletion');
  const who = await context.request.get(base+'/auth/whoami',{maxRedirects:0});
  assert.equal(who.status(),401);
  assert.equal((await who.json()).authenticated,false);
  const returned = await eventually(async()=>{
    const life = await lifecycleStatus(admin,base);
    return [life.clientSessionAliases,life.httpEgressSessions,life.activeSessions,
      life.resourceActiveSessions,life.activeAnalysisTaps].every(value=>value===0) &&
      {aliases:life.clientSessionAliases,peers:life.httpEgressSessions};
  },'viewer logout retained live resources');
  return {frames,active,aliasSha256:digest(session),status:logout.status(),whoStatus:who.status(),authenticated:false,deleteRequested:true,returned,
    subscriptions:await releasedSubscriptions(admin,base)};
}

// 촬영 행의 파일 바이트와 선택 채널의 실제 녹화 구간을 각각 독립 입력에 대조한다.
function opsEventLink(event) {
  return '/ops/events#'+new URLSearchParams({channel:event.channelId,eventId:event.eventId,updateTime:String(event.updateTime)});
}

async function operatingEvents(page,cameras) {
  const rows=page.locator('#liveDockEvents .live-dock-event');
  const fixtures=cameras.map(camera=>({camera,href:opsEventLink(camera.event)}));
  const language=await page.locator('html').getAttribute('lang');
  const timeZone=await page.evaluate(()=>Intl.DateTimeFormat().resolvedOptions().timeZone);
  const observed=[];
  for(const {camera,href} of fixtures){
    const row=rows.filter({has:page.locator('a[href="'+href+'"]')});
    await row.waitFor();
    assert.equal(await row.locator('.live-event-camera').innerText(),camera.name);
    const time=row.locator('time');
    const expectedTime=new Date(camera.event.updateTime);
    assert.equal(await time.getAttribute('datetime'),expectedTime.toISOString());
    assert.equal(await time.innerText(),expectedTime.toLocaleTimeString(language==='en'?'en-GB':'ko',
      {hour:'2-digit',minute:'2-digit',hour12:false,timeZone}));
    const title=await row.locator('strong').innerText();
    assert.equal(title,language==='en'?'Person detected':'사람 감지');
    const competitor=cameras.find(item=>item.view!==camera.view);
    const nonExposure=!(await row.innerText()).includes(camera.event.scenarioName);
    const otherEventPresent=Boolean(competitor && (await row.locator('a').getAttribute('href')).includes(competitor.event.eventId));
    assert(nonExposure && !otherEventPresent);
    observed.push({view:camera.view,fixtureEvent:camera.event.eventId,href,text:await row.locator('.live-event-camera').innerText(),
      title,lang:language,updateTime:camera.event.updateTime,visible:await row.isVisible(),nonExposure,otherEventPresent});
  }
  const dates=await rows.locator('time').evaluateAll(nodes=>nodes.map(node=>Date.parse(node.dateTime)));
  assert.deepEqual(dates,[...dates].sort((a,b)=>b-a));
  return observed;
}

// 저장 키 세 항목과 운영 화면의 표시를 각각 확인한다. 시나리오 원문으로 키를 대신하지 않는다.
export function checkOperatingDetail(value,event,scenario,competitor) {
  assert.equal(event.eventType,'presence');
  assert.deepEqual(value.key,[event.channelId,event.eventId,String(event.updateTime)]);
  assert.equal(value.title,value.en?'Detection':'감지');
  assert(!value.text.includes(scenario));
  if(competitor)assert(!value.text.includes(competitor));
}

async function readOperatingDetail(detail,event,scenario,competitor) {
  await detail.locator('h4').waitFor();
  const value=await detail.evaluate(el=>({
    key:[el.dataset.eventChannel,el.dataset.eventId,el.dataset.eventUpdateTime],
    en:document.documentElement.lang.startsWith('en'),title:el.querySelector('h4').innerText,text:el.innerText,
  }));
  checkOperatingDetail(value,event,scenario,competitor);
}

async function openOperatingEvent(page,base,event,scenario,competitor) {
  const href=opsEventLink(event);
  const detail=page.locator('.event-detail');
  const [response]=await Promise.all([
    page.waitForResponse(r=>{
      const url=new URL(r.url());
      return url.origin===base && url.pathname==='/ops/api/recordings/event-files' &&
        url.searchParams.get('eventId')===event.eventId && url.searchParams.get('channelId')===event.channelId &&
        url.searchParams.get('updateTime')===String(event.updateTime);
    }),
    page.locator('#liveDockEvents a[href="'+href+'"]').click(),
  ]);
  await page.waitForURL(base+href);
  await detail.waitFor();
  assert([200,404].includes(response.status()));
  await readOperatingDetail(detail,event,scenario,competitor);
}

async function verifyConsoleMedia(page,context,base,camera,input) {
  const href=opsEventLink({channelId:camera.event.channelId,eventId:'desk-both',updateTime:input.anchor+1000});
  const image=page.locator('.live-dock-event:has(a[href="'+href+'"]) [data-ops-scene-photo]');
  await image.waitFor();
  const bytes=await image.evaluate(async img=>{
    await img.decode();
    if(!img.naturalWidth || !img.naturalHeight)throw Error('empty decoded event image');
    return Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()));
  });
  assert.equal(digest(Buffer.from(bytes)),input.snapshot,'displayed photo differs from the event JPEG');
  const textHref=opsEventLink(camera.event);
  const textRow=page.locator('.live-dock-event:has(a[href="'+textHref+'"])');
  assert.equal(await textRow.count(),1);
  assert.equal(await textRow.locator('img,.ops-scene-slot:not([hidden])').count(),0);
  const query=new URLSearchParams({channelId:'9001',startTimeMs:String(input.anchor),endTimeMs:String(input.anchor+60000),limit:'1000'});
  const response=await context.request.get(base+'/ops/api/recordings/timeline?'+query);
  assert.equal(response.status(),200);
  const {items}=await response.json();
  const recordings=items.filter(item=>item.channelId==='9001' && item.playable &&
    ['continuous','event'].includes(item.kind) && Number(item.endTimeMs)>Number(item.startTimeMs));
  assert(recordings.length,'required seeded recordings missing');
  const strip=page.locator('[data-ops-live-recording-strip]');
  await strip.waitFor();
  assert.equal(await strip.locator('strong').innerText(),camera.name);
  const bands=await strip.locator('[data-recording-kind]').evaluateAll(nodes=>nodes.map(i=>({
    kind:i.dataset.recordingKind,left:parseFloat(i.style.left),width:parseFloat(i.style.width)
  })));
  const [start,end]=await page.evaluate(ms=>{
    const a=new Date(ms);a.setHours(0,0,0,0);
    const b=new Date(a);b.setDate(b.getDate()+1);
    return [a.getTime(),b.getTime()];
  },input.anchor);
  for(const row of recordings){
    const left=(Number(row.startTimeMs)-start)*100/(end-start);
    const width=(Number(row.endTimeMs)-Number(row.startTimeMs))*100/(end-start);
    assert(bands.some(b=>b.kind===row.kind && Math.abs(b.left-left)<0.0001 && Math.abs(b.width-width)<0.000001),
      'displayed recording interval differs from the selected channel timeline');
  }
  console.log('Decoded event JPEG matches original SHA-256; matched recording intervals:',recordings.length);
  return image;
}

async function monitor(page, context, admin, base, test, cameras, flow, captureInput, exactFixture) {
  await page.locator('#liveGridSize').selectOption('1');
  const channels = page.locator(test.control);
  await channels.first().waitFor();
  const viewIds = await channels.evaluateAll(nodes => nodes.map(n => n.dataset.sourceView));
  const list = await context.request.get(base + '/client/api/views', {maxRedirects:0});
  assert.equal(list.status(), 200);
  assert.deepEqual([...viewIds].sort(), (await list.json()).views.map(v => v.viewId).sort());
  const sessions = [], frames = [], events = [], retired = [];
  for (const [index, camera] of cameras.entries()) {
    const button = page.locator(test.control + '[data-source-view="' + camera.view + '"]');
    const session = await observeStart(page, camera, () => button.click());
    assert.equal(await page.locator('[data-vms-ops-live] iframe').count(),0);
    assert.equal(await button.getAttribute('aria-selected'), 'true');
    frames.push({...await playing(page, camera),source:await playingSource(admin,base,camera)});
    events.push(await operatingEvents(page,cameras));
    if (sessions.length) retired.push(await releasedLive(context, base, sessions.at(-1)));
    sessions.push(session);
  }
  if(process.env.VMS_CONSOLE_CAPTURES){
    await page.locator('#liveGridSize').selectOption('2');
    await page.locator('[data-tile="1"]').click();
    const other=await observeStart(page,cameras[0],()=>page.locator('[data-source-view="'+cameras[0].view+'"]').click());
    await playing(page,cameras[0]);
    await operatingEvents(page,cameras);
    const image=await verifyConsoleMedia(page,context,base,cameras[0],captureInput);
    await captureConsole(page,'ops-live');
    const access=url=>url.pathname==='/ops/api/events/media' && url.searchParams.get('kind')==='access' &&
      url.searchParams.get('channelId')==='9001';
    await image.scrollIntoViewIfNeeded();
    await image.waitFor();
    await page.route(access,route=>route.fulfill({status:403,body:''}));
    try{
      await page.waitForResponse(r=>access(new URL(r.url())) && r.status()===403);
      await image.waitFor({state:'detached'});
    }finally{await page.unroute(access);}
    await page.locator('[data-tile="1"] [data-action="toggle-playback"]').click();
    await releasedLive(context,base,other);
    await page.locator('[data-tile="0"]').click();
  }
  await tileActionLabels(page,'stop');
  await page.locator('[data-tile="0"] [data-action="toggle-playback"]').click();
  retired.push(await releasedLive(context, base, sessions.at(-1)));
  assert.equal(await page.locator(tile).getAttribute('data-view-id'),cameras[1].view);
  await tileActionLabels(page,'play');
  if(exactFixture){
    assert.equal(await page.locator('#liveDockEvents a[href*="'+exactFixture.unauthorized+'"]').count(),0);
    await openOperatingEvent(page,base,exactFixture.event,exactFixture.scenario,exactFixture.competitor);
    const missing=opsEventLink({...exactFixture.event,updateTime:exactFixture.event.updateTime+1});
    // 같은 문서 이동에서도 이전 키의 상세를 버리고, 뒤로 가면 정확한 기록만 다시 연다.
    const [changed]=await Promise.all([
      page.waitForResponse(r=>{
        const url=new URL(r.url());
        return url.pathname==='/ops/api/events/status' && url.searchParams.get('eventId')===exactFixture.event.eventId;
      }),page.goto(base+missing,{waitUntil:'domcontentloaded'}),
    ]);
    assert.equal(changed.status(),200);
    await page.locator('.event-detail').waitFor({state:'detached'});
    await page.locator('#eventDesk .event-columns').waitFor();
    assert.equal(await page.locator('.event-detail').count(),0);
    await page.goBack();
    await readOperatingDetail(page.locator('.event-detail'),exactFixture.event,exactFixture.scenario,exactFixture.competitor);
    await page.goForward();
    await page.locator('.event-detail').waitFor({state:'detached'});
    await page.reload();
    await page.locator('#eventDesk .event-columns').waitFor();
    assert.equal(await page.locator('.event-detail').count(),0);
  }else{
    const target=cameras[0].event;
    await openOperatingEvent(page,base,target,target.scenarioName);
  }
  await page.goto(base+test.route);
  await page.locator(test.control).first().waitFor();
  await page.locator('#liveGridSize').selectOption('1');
  const afterClose = await resources(admin, base);
  assert.deepEqual(afterClose,{aliases:0,peers:0});
  // 실제 서버의 신규 세션 응답만 보류해 상위 메뉴가 늦은 ID의 반환까지 기다리는지 판독한다.
  const received = Promise.withResolvers();
  const release = Promise.withResolvers();
  flow.afterCreate = async (pathname, id) => {
    assert(typeof id === 'string' && id.length);
    received.resolve(pathname + '/' + encodeURIComponent(id));
    await release.promise;
  };
  let lastSession;
  const preview = cameras[1];
  const direct = '/client/live#view=' + preview.view;
  try {
    await page.locator(test.control + '[data-source-view="' + preview.view + '"]').click();
    lastSession = await Promise.race([received.promise,delay(9000).then(() => {throw Error('owned session response missing');})]);
    assert.deepEqual(await resources(admin, base), {aliases:1,peers:1});
    await openLiveTools(page);
    // capture의 표준 동작은 그대로 두고 bubble 종료 시 navigation이 실제 취소됐는지 관측한다.
    await page.evaluate(() => document.addEventListener('click', event => {
      window.__vmsPreviewDefaultPrevented = event.defaultPrevented;
    }, {once:true}));
    await page.locator('a[href="'+direct+'"]').first().click({noWaitAfter:true});
    assert(await page.evaluate(() => window.__vmsPreviewDefaultPrevented === true));
    assert.equal(new URL(page.url()).pathname,'/ops/live');
  } finally {
    delete flow.afterCreate;
    release.resolve();
  }
  await page.waitForURL(base + direct);
  retired.push(await releasedLive(context,base,lastSession));
  assert.deepEqual(await resources(admin,base),{aliases:0,peers:0});
  assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'true');
  await page.locator('[data-source-view="' + preview.view + '"][aria-selected="true"]').waitFor();
  const third = await observeStart(page,preview,() => page.locator('[data-source-view="' + preview.view + '"]').press('Enter'));
  const previewFrames = {...await playing(page, preview),source:await playingSource(admin,base,preview)};
  const previewEvents = await selectedEvents(page,context,base,preview,cameras[0]);
  await page.locator('.account-menu .account-shortcut').click();
  await page.waitForURL(base + '/ops/home');
  retired.push(await releasedLive(context, base, third));
  const error = await denied(context,base,'/client/api/views/vms-no-such-view/events?limit=6',404);
  return {normal:{viewIds,frames,events,previewFrames,previewEvents},error:[error],boundary:{afterClose,retired}};
}

export async function observeLocalMedia(context, runtime, localIcePort, blocked) {
  await observeNativePeers(context);
  const flow = {sessions:new Map(), offers:new Map(), log:runtime.serverLogPath,
    ice:{localCandidates:0, filteredHostCandidates:0, localEndMarkers:0, remoteEndMarkers:0}};
  observedIce.set(context, flow);
  await signalingGuard(context,runtime.httpBase,localIcePort,blocked,flow);
  return flow;
}

// 채널을 등록한 화면에서 실제 미리보기 링크를 따라가 동일한 ICE·영상·종료 기준을 적용한다.
export async function checkChannelPreview(page, runtime, localIcePort, blocked, camera, link) {
  const context = page.context();
  const admin = context.request;
  const base = runtime.httpBase;
  const flow = await observeLocalMedia(context, runtime, localIcePort, blocked);
  const before = await resources(admin, base);
  assert.deepEqual(before, {aliases:0, peers:0});
  await link.click();
  await page.waitForURL(base + '/client/live#view=' + camera.view);
  assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'true');
  const selected = page.locator('[data-source-view="' + camera.view + '"][aria-selected="true"]');
  await selected.waitFor();
  const session = await observeStart(page, camera, () => selected.press('Enter'));
  const frames = await playing(page, camera);
  const source = await playingSource(admin, base, camera);
  await page.locator('.account-menu .account-shortcut').click();
  await page.waitForURL(base + '/ops/home');
  const retired = await released(context, base, session);
  const after = await resources(admin, base);
  assert.deepEqual(after, before);
  const subscriptions = await releasedSubscriptions(admin, base);
  return {frames, source, retired, before, after, subscriptions, ice:flow.ice};
}

async function durationTiles(browser,runtime,admin,isolate,localIcePort,cameras,checkDigests){
  const base=runtime.httpBase,name='duration-two-view',owner=runtime.durationTileViewer;
  const users=base+'/ops/api/users',data={username:name,role:'viewer',displayName:'Duration two-view fixture',
    viewId:cameras[0].view,scopes:[...new Set(cameras.flatMap(c=>fixtureViewerScopes(c.view)))],enabled:true,mustChangePassword:false};
  const get=async()=>{
    const r=await admin.get(users,{maxRedirects:0});assert.equal(r.status(),200);
    return (await r.json()).users.find(u=>u.username===name);
  };
  const change=async(action)=>{
    const r=await admin.post(users+'/'+name+'/'+action,{headers:{Origin:base},maxRedirects:0});
    assert.equal(r.status(),200);assert.equal((await r.json()).user.enabled,action==='enable');
  };
  const before=await get();
  if(owner.created){
    assert(before && !before.enabled && before.role==='viewer');assert.deepEqual([...before.scopes].sort(),[...data.scopes].sort());
  }else assert.equal(before,undefined);
  let role,proof,acquired=false;
  try{
    if(owner.created){await change('enable');acquired=true;}
    else{
      const r=await admin.post(users,{data:{...data,password:owner.password},headers:{Origin:base},maxRedirects:0});
      assert.equal(r.status(),201);owner.created=true;acquired=true;
    }
    role=await roleContext(browser,runtime,'viewer',isolate,owner.password,name);
    const {context,blocked}=role;
    const visible=await context.request.get(base+'/client/api/views',{maxRedirects:0});
    assert.equal(visible.status(),200);assert.deepEqual((await visible.json()).views.map(v=>v.viewId).sort(),cameras.map(c=>c.view).sort());
    const media=await observeLocalMedia(context,runtime,localIcePort,blocked);
    const page=await context.newPage();
    await page.goto(base+'/client/live');await page.locator('#liveGridSize').selectOption('4');
    const sessions=[];
    for(const [i,c] of cameras.entries()){
      await page.locator('[data-tile="'+i+'"]').click();
      sessions.push(await observeStart(page,c,()=>page.locator('[data-source-view="'+c.view+'"]').click()));
    }
    const active=await resources(admin,base);assert.deepEqual(active,{aliases:2,peers:2});
    const frames=await Promise.all(cameras.map((c,i)=>playing(page,c,'[data-tile="'+i+'"]')));
    if(checkDigests){
      const assigned=cameras.map(c=>c.view);
      const privateValues=cameras.map(c=>c.file);
      for(const i of [0,1,0]){
        await page.locator('[data-tile="'+i+'"]').click();
        await checkSelectedDigests(page,base,cameras[i].view,assigned,privateValues);
      }
    }
    if(checkDigests && process.env.VMS_CONSOLE_CAPTURES){
      await page.locator('#liveGridSize').selectOption('2');
      await captureConsole(page,'client-live');
      await page.locator('#liveGridSize').selectOption('4');
    }
    const layout=await page.locator('[data-tile]').evaluateAll(els=>els.map(e=>{
      const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};
    }));
    assert.equal(layout.length,4);assert(layout.every(r=>r.right>r.left && r.bottom>r.top));
    assert.deepEqual(await resources(admin,base),active);
    await page.locator('nav.image-nav-tabs a[href="/client/dashboard"]').click();
    const retired=await Promise.all(sessions.map(session=>releasedLive(context,base,session)));
    assert.deepEqual(await resources(admin,base),{aliases:0,peers:0});assert.deepEqual(blocked,[]);
    const owners=sessions.map(route=>{
      const offer=media.sessions.get(route);
      assert(offer?.confirmed && offer.aliasSha256===digest(route));
      return {path:offer.pathname,aliasSha256:offer.aliasSha256,offerKey:offer.key};
    });
    proof={role:'viewer',active,frames,layout,aliases:sessions.map(digest),owners,retired};
  }finally{
    try{await role?.context.close();}
    finally{if(acquired)await change('disable');}
  }
  assert.equal((await get()).enabled,false);
  return {...proof,accountReturned:true};
}

export function checkOpsFeedRequests(viewer,firstPages,followups,exactFixture,secondPage){
  if(exactFixture)assert(secondPage,'second page of unfiltered Ops events was not read');
  assert(viewer?firstPages===0:firstPages>1,'repeated Ops list refresh missing or out of scope');
  if(viewer)assert.equal(followups,0);
  if(exactFixture)assert(followups>1,'missing continuation requests');
}

export async function checkLive(browser, handle, feature, isolateContext, localIcePort, checkDigests=false, captureInput) {
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {context:admin, blocked:adminBlocked} = await roleContext(browser,runtime,'admin',isolateContext);
  const results = [];
  try {
    // 운영 라이브도 기존 홈과 같은 역할·로그인 경계에서 제공한다.
    const anonymous=await browser.newContext();
    const viewerState=await roleContext(browser,runtime,'viewer',isolateContext);
    const operatorState=await roleContext(browser,runtime,'operator',isolateContext);
    try {
      const observed=[];
      for(const [context,role] of [[anonymous,'anonymous'],[viewerState.context,'viewer'],[operatorState.context,'operator'],[admin,'admin']]){
        const options={maxRedirects:0};
        const baseline=await context.request.get(base+'/ops/home',options);
        const response=await context.request.get(base+'/ops/live',options);
        observed.push({role,status:response.status(),expected:baseline.status(),
          match:(role==='admin'||role==='operator')?(await response.text()).includes('data-vms-ops-live'):
            response.status()===baseline.status() && !((await response.text()).includes('data-vms-ops-live'))});
      }
      assert(observed.every(r=>r.match && r.status===r.expected),JSON.stringify(observed));
    } finally {await anonymous.close();await viewerState.context.close();await operatorState.context.close();}
    if(checkDigests){
      for(const {role,route} of cases){
        const {context,blocked}=await roleContext(browser,runtime,role,isolateContext);
        try{
          await observeLocalMedia(context,runtime,localIcePort,blocked);
          await checkTileTargets(await context.newPage(),base,route,runtime.auth.defaultViewId);
          assert.deepEqual(blocked,[]);
        }finally{await context.close();}
      }
      const densityDefects=[];
      const viewerState=await roleContext(browser,runtime,'viewer',isolateContext);
      try{
        for(const [context,route] of [[viewerState.context,'/client/live'],[admin,'/ops/live']]){
          const page=await context.newPage();
          try{
            await page.setViewportSize({width:1440,height:900});
            await page.goto(base+route);
            let geometries;
            for(const theme of ['light','dark']){
              await consoleAppearance(page,'en',theme);
              geometries=await readLiveDensities(page);
              densityDefects.push(...inspectLiveDensities(geometries,route,theme));
            }
            if(!densityDefects.length) await verifyDensityPersistence(page,base,geometries);
          }finally{await page.close();}
        }
      }finally{await viewerState.context.close();}
      assert.deepEqual(densityDefects,[],'Both Live routes must render distinct density spacing and a dark stage');
      const viewerPage=await admin.newPage();
      try {
        await viewerPage.setViewportSize({width:1440,height:900});
        await viewerPage.goto(base+'/client/live');
        await viewerPage.locator('[data-testid="client-live-workspace"]').waitFor();
        assert.equal(await viewerPage.locator('#liveSelectedDetail').isVisible(),false,'details must start closed');
        assert(await viewerPage.locator('#liveSaveLayoutPreference').isVisible(),'layout save must be available without opening the menu');
        assert.equal(await viewerPage.locator('#liveDensity').isVisible(),false,'density belongs in More');
        const bounds=await viewerPage.locator('.client-live-video-grid').boundingBox();
        const layout=await viewerPage.evaluate(()=>['header.app-chrome','.client-preview-redaction-strip',
          '.live-console-shell','.live-workspace-layout','.client-live-primary'].map(sel=>{
          const r=document.querySelector(sel)?.getBoundingClientRect();
          return [sel,r?.top,r?.bottom];
        }));
        assert(bounds && bounds.y+bounds.height>=897 && bounds.y+bounds.height<=901,
          'video wall fits the desktop first screen '+JSON.stringify({bounds,layout}));
      } finally {await viewerPage.close();}
      const page=await admin.newPage();
      try {
        await Promise.all([page.waitForResponse(r=>r.url()===base+'/ops/api/views'),page.goto(base+'/ops/live')]);
        await page.locator('[data-source-view]').first().waitFor();
        const restored=page.waitForResponse(r=>r.url()===base+'/ops/api/views' && r.status()===200,{timeout:4000});
        await page.evaluate(()=>{
          window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
          window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
        });
        await restored;
      } finally {await page.close();}
    }
    const config = await admin.request.get(base + '/webrtc/config', {maxRedirects:0});
    assert.equal(config.status(), 200); assertLocalIceConfig(await config.json(), localIcePort);
    for (const test of cases) {
      const cameras = fixtures(runtime, test.role);
      const exactFixture = test.role==='admin' && checkDigests ? exactOpsFixture(runtime,cameras) : undefined;
      let password;
      if (test.role==='viewer') {
        password = JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles.viewer;
        assert(password);
      }
      const {context,blocked,role} = await roleContext(browser,runtime,test.role,isolateContext,password);
      try {
        const flow = await observeLocalMedia(context,runtime,localIcePort,blocked);
        flow.durationAnswers=runtime.durationIteration && role==='viewer';
        const wire=new Map();
        context.on('response',r=>{
          const u=new URL(r.url()),match=/^(.*\/webrtc\/session\/[^/]+)\/(answer|ice)$/.exec(u.pathname);
          if(u.origin!==base || !match)return;
          const rows=wire.get(match[1]) ?? new Set();
          rows.add(r.request().method()+' '+match[2]+' '+r.status());
          wire.set(match[1],rows);
        });
        const before = await resources(admin.request, base);
        assert.deepEqual(before,{aliases:0,peers:0});
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.name));
        const polls = [];
        let opsPolls=0, firstPages=0, secondPage=false;
        page.on('request', r => {
          const p = new URL(r.url());
          if (r.method() === 'GET' && /^\/client\/api\/views\/[^/]+\/events$/.test(p.pathname) && p.search === '?limit=6') polls.push(p.pathname);
          if (r.method()==='GET' && p.pathname==='/ops/api/events/status' &&
              p.searchParams.get('limit')==='12' && !p.searchParams.has('channelId') &&
              p.searchParams.get('order')==='newest' && p.searchParams.get('offset')==='0') firstPages++;
          if (r.method()==='GET' && p.pathname==='/ops/api/events/status' &&
              p.searchParams.get('limit')==='500' && !p.searchParams.has('channelId')) {
            opsPolls++;
            if(Number(p.searchParams.get('offset'))>=500)secondPage=true;
          }
        });
        const entry = await page.goto(base + test.route, {waitUntil:'domcontentloaded'});
        assert(entry.status() === 200 && new URL(page.url()).pathname === test.route);
        console.log('Checking live role',role);
        const observation = role === 'viewer' ? await viewer(page,context,admin.request,base,test,cameras) :
          await monitor(page,context,admin.request,base,test,cameras,flow,captureInput,exactFixture);
        if (role === 'viewer') {
          await page.locator('nav.image-nav-tabs a[href="/client/dashboard"]').click();
          await page.waitForURL(base + '/client/dashboard');
        }
        checkOpsFeedRequests(role==='viewer',firstPages,opsPolls,exactFixture,secondPage);
        const sampled = polls.length;
        const sampledOps=opsPolls, sampledFirst=firstPages;
        assert(sampled > 1, 'repeated selected-view requests missing');
        await delay(5150);
        assert.equal(polls.length,sampled,'live event polling continued after leaving');
        assert.equal(firstPages,sampledFirst,'Ops Live first page continued after leaving');
        assert.equal(opsPolls,sampledOps,'Ops Live event polling continued after leaving');
        const after = await resources(admin.request,base);
        assert.deepEqual(after,before);
        assert.deepEqual(blocked,[]); assert.deepEqual(errors,[]);
        observation.boundary.eventSeeds=cameras.map(({event})=>({id:event.eventId,updateTime:event.updateTime,channelId:event.channelId,
          sha256:createHash('sha256').update(JSON.stringify(event)).digest('hex')}));
        observation.boundary.releasedSubscriptions = await releasedSubscriptions(admin.request,base);
        observation.boundary.subscription = {priorPolls:sampled, afterExit:polls.length - sampled, before, after};
        if (role === 'viewer') {
          const scoped=runtime.durationTileViewer?runtime:{...runtime,durationTileViewer:{created:false,password}};
          observation.boundary.twoViews=await durationTiles(browser,scoped,admin.request,isolateContext,localIcePort,cameras,checkDigests);
          observation.boundary.logout = await logoutPlaying(page,context,admin.request,base,cameras[0],test.control);
          const retained = await roleContext(browser,runtime,'viewer',isolateContext);
          try {
            assert.deepEqual(retained.blocked,[]);
            observation.boundary.logout.savedViewerAuthenticated = true;
          } finally { await retained.context.close(); }
          assert.deepEqual(blocked,[]);
          assert.deepEqual(errors,[]);
        }
        const log = fs.readFileSync(flow.log,'utf8');
        for (const offer of flow.offers.values()) {
          if (offer.confirmed) assert.deepEqual(serverPair(log, offer.key), offer.confirmed);
        }
        observation.boundary.iceSignaling = flow.ice;
        observation.boundary.ownerSessions=[...flow.sessions].map(([route,offer])=>({
          path:offer.pathname,aliasSha256:offer.aliasSha256,offerKey:offer.key,
          ...(offer.answers && {answers:offer.answers}),confirmed:Boolean(offer.confirmed),
          deleteObserved:observedDeletes.get(context).has(route),wire:[...(wire.get(route) ?? [])],
        }));
        results.push({...test,role,result:'PASS',oracleSha256:feature.files[test.oracle],...observation});
      } finally { await context.close(); }
    }
    assert.deepEqual(adminBlocked,[]);
    return results;
  } finally { await admin.close(); }
}

// 역할별 선택지와 실제 렌더링, 저장·복원·룰 재생의 요청 및 응답을 같은 화면 조작과 대조한다.
export function verifyLiveLayout(observed, expected) {
  assert.deepEqual(observed.viewerOptions,['1','2','4']);
  assert.equal(observed.detailVisible,true);
  assert.equal(observed.visibleCards,9);
  assert.doesNotMatch(observed.viewerText,/viewer-safe|판정 digest|소스 상태 digest|locator 숨김|operator note 숨김|view scope|source offline \/ disconnected|service unavailable summary/i);
  assert.equal(observed.savedStatus,200);
  assert.equal(observed.saved,true);
  assert.equal(observed.deletedStatus,200);
  assert.equal(observed.deletedPath,expected.session);
  assert.deepEqual([observed.mode,observed.ruleId,observed.ruleStatus],['va-rule',expected.rule,200]);
  assert.equal(observed.headers.length,4);
  for (const height of observed.headers) assert(height > 0 && height <= 46,'타일 헤더 높이 '+height);
}

async function checkSelectedDigests(page,base,view,assigned,privateValues) {
  const path='/client/api/views/'+view+'/events';
  const close=await openLiveTools(page);
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.request().method()==='GET' && r.url()===base+path+'?limit=6'),
    page.locator('#liveRefresh').click(),
  ]);
  await close();
  assert.equal(response.status(),200);
  const data=await response.json();
  assertViewerProjection(data, privateValues);
  const screen={page,reply:async route=>{assert.equal(route,path);return data;}};
  const status=await clientStatus(screen,'live',view,privateValues,assigned);
  assert(status.safe && !status.controls && !status.forbidden);
  assert.deepEqual(status.displayed,status.items);
  const resolution=await readLiveDigestDisplay(screen,'[data-testid="client-safe-resolution-digest"]',
    'resolutionDigest',view,data,privateValues,assigned);
  return {resolution,data};
}

// 실제 viewer의 두 번째 칸에 배정하고, 각 조작이 반환한 세션을 서버에서 대조한다.
async function viewerTileLifecycle(page, context, base, view) {
  const grid = page.locator('#liveGridSize');
  await grid.selectOption('2');
  const second = page.locator('[data-tile="1"]');
  const panels = page.locator('[data-tile] [data-role="info-overlay"]:visible');
  const toggle = async () => {
    const close = await openLiveTools(page);
    await page.locator('label.live-info-toggle').click();
    await close();
  };
  assert.equal(await panels.count(),0);
  await toggle();
  assert.equal(await panels.count(),2);
  // 영상 위 정보와 겹치는 지점을 실제로 눌러 타일 선택 동작이 막히지 않는지 확인한다.
  for (const target of [second,page.locator(tile)]) {
    const rect=await target.locator('[data-role="info-overlay"]').boundingBox();
    assert(rect && rect.width>0 && rect.height>0);
    await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
    assert.equal(await target.getAttribute('aria-current'),'true');
  }
  await toggle();
  assert.equal(await panels.count(),0);
  for (const item of [page.locator(tile),second]) {
    await item.press('Delete');
    await page.locator('[data-tile="' + await item.getAttribute('data-tile') + '"][data-view-id=""]').waitFor();
  }
  const source = page.locator('[data-source-view="' + view + '"]');
  assert.equal(await source.getAttribute('draggable'),'true');
  const play = async action => {
    const path = '/client/api/views/' + encodeURIComponent(view) + '/webrtc/session';
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url() === base + path && r.request().method() === 'POST'), action(),
    ]);
    assert.equal(res.status(),200);
    const {sessionId} = await res.json();
    assert(sessionId);
    await page.waitForFunction(id => {
      const node = document.querySelector('[data-tile="1"]');
      const video = node?.querySelector('video');
      return node?.dataset.viewId === id && video?.readyState >= 2 && video.videoWidth > 0 && video.currentTime > 0;
    },view);
    return path + '/' + encodeURIComponent(sessionId);
  };
  const drop = () => play(async () => {
    // React는 dragstart에서 카메라 ID를 쓰고 타일 drop에서 읽는다. 시험 코드가 ID를 대신 채우지 않는다.
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    const drag = {dataTransfer:transfer};
    try {
      await source.dispatchEvent('dragstart',drag);
      assert.equal(await transfer.evaluate(data => data.getData('text/plain')),view);
      await second.dispatchEvent('dragenter',drag);
      await second.dispatchEvent('dragover',drag);
      await page.locator('[data-tile="1"][data-drop-state="over"]').waitFor();
      await second.dispatchEvent('drop',drag);
      await source.dispatchEvent('dragend',drag);
    } finally { await transfer.dispose(); }
  });
  await second.press('Enter');
  const assigned = await play(() => source.press('Enter'));
  await second.locator('[data-action="stop"]').click();
  await released(context,base,assigned);
  assert.equal(await second.getAttribute('data-view-id'),'');
  const dragged = await drop();
  await second.press('s');
  await released(context,base,dragged);
  assert.equal(await second.getAttribute('data-view-id'),view);
  const started = await play(() => second.press('s'));
  const restarted = await play(() => second.press('Shift+r'));
  assert.notEqual(started,restarted);
  await released(context,base,started);
  await second.press('Delete');
  await released(context,base,restarted);
  assert.equal(await second.getAttribute('data-view-id'),'');
  const all = await drop();
  const close = await openLiveTools(page);
  await page.locator('#liveAllStop').click();
  await close();
  await released(context,base,all);
  assert.equal(await second.getAttribute('data-view-id'),view);
  const removed = await play(() => second.press('s'));
  await grid.selectOption('1');
  await released(context,base,removed);
  assert.equal(await second.count(),0);
  await grid.selectOption('2');
  const last = await play(() => second.press('s'));
  const result = await page.evaluate(() => {
    const send = window.fetch, deletes = [];
    window.fetch = (url,options) => {
      if (options?.method === 'DELETE') deletes.push([new URL(url,location.href).pathname,options.keepalive]);
      return send(url,options);
    };
    try {
      const ev = new Event('beforeunload',{cancelable:true});
      return {allowed:window.dispatchEvent(ev),deletes};
    } finally { window.fetch = send; }
  });
  assert.deepEqual(result,{allowed:true,deletes:[[last,true]]},'SAFE-021 non-blocking keepalive');
  await released(context,base,last);
  assert.equal(await second.getAttribute('data-view-id'),view);
  const back = await play(() => second.press('s'));
  await page.goBack({waitUntil:'domcontentloaded'});
  assert.equal(new URL(page.url()).pathname,'/client/dashboard');
  await released(context,base,back);
}

export async function checkLiveLayouts(browser,handle,isolate,ice) {
  const {runtime}=handle, base=runtime.httpBase;
  const observed={}, expected={};
  const fixtureView=read(runtime.registrySeedPayloadPaths.views).views.find(v=>v.viewId===runtime.auth.defaultViewId);
  const source=read(runtime.registrySeedPayloadPaths.sources).sources.find(s=>s.sourceId===fixtureView.sourceId);
  seedEventRecordFixture(runtime.eventStoragePath,{sourceId:source.sourceId,streamId:source.canonicalSourceKey,
    eventId:'layout-closed-'+runtime.runId,status:'closed',scenarioName:'Camera gate'});
  for (const role of ['viewer','admin']) {
    const {context,blocked}=await roleContext(browser,runtime,role,isolate);
    try {
      await observeLocalMedia(context,runtime,ice,blocked);
      const page=await context.newPage();
      await page.setViewportSize({width:1440,height:900});
      if (role==='viewer') await page.goto(base+'/client/dashboard');
      await page.goto(base+'/client/live');
      const workspace=page.locator('[data-testid="client-live-workspace"]');
      await workspace.waitFor();
      if(role==='viewer'){
        const view=runtime.auth.defaultViewId;
        const scope=await context.request.get(base+'/auth/whoami');
        assert.equal(scope.status(),200);
        const allowed=(await scope.json()).scopes.filter(s=>s.startsWith('view:read:')).map(s=>s.slice(10));
        const privateValues=read(runtime.registrySeedPayloadPaths.sources).sources.flatMap(s=>
          [s.file,s.httpUrl,s.rtspUrl,s.whepUrl]).filter(Boolean);
        for (const path of ['/client/api/views', '/client/api/views/' + encodeURIComponent(view) + '/dashboard']) {
          const response = await context.request.get(base + path);
          assert.equal(response.status(),200);
          assertViewerProjection(await response.json(), privateValues);
        }
        for(const language of ['ko','en']){
          await page.locator('header.app-chrome .language-select').selectOption(language);
          await page.waitForFunction(lang=>document.documentElement.lang===lang,language);
          const {resolution,data}=await checkSelectedDigests(page,base,view,allowed,privateValues);
          assert.equal(resolution.lang,language);
          assert(data.events.resolutionDigest.digestItems.some(i=>i.resolutionStatus==='closed' && i.timelineHint==='closed event'));
        }
        observed.viewerOptions=await page.locator('#liveGridSize option').evaluateAll(nodes=>nodes.map(n=>n.value));
        await page.locator('#liveGridSize').selectOption('4');
        assert.equal(await page.locator('[data-tile]').count(),4);
        observed.detailVisible=await page.locator('#liveSelectedDetail').isVisible();
        observed.visibleCards=await page.locator('#liveSelectedDetail [data-testid="client-live-status-summaries"] > section:visible').count();
        observed.viewerText=await page.locator('body').innerText();
        await page.locator('#liveSelectedDetail header button').click();
        const close = await openLiveTools(page);
        await page.locator('#liveDockSide').selectOption('right');
        await close();
        assert.equal(await workspace.getAttribute('data-dock-side'),'right');
        const [saved]=await Promise.all([
          page.waitForResponse(r=>r.url()===base+'/client/api/preferences/live-layout' && r.request().method()==='PUT'),
          page.locator('#liveSaveLayoutPreference').click(),
        ]);
        observed.savedStatus=saved.status();
        observed.saved=(await saved.json()).saved;
        const body=saved.request().postDataJSON();
        assert.equal(body.workspaceLayout.gridSize,4);
        assert(body.filters && body.overlayDefaults);
        assertViewerProjection(body,privateValues);
        assertViewerProjection(await saved.json(),privateValues);
        await page.reload();
        await page.locator('#liveSaveLayoutPreference[data-layout-loaded="true"]').waitFor();
        assert.equal(await workspace.getAttribute('data-dock-side'),'right');
        assert.equal(await page.locator('#liveGridSize').inputValue(),'4');
        await viewerTileLifecycle(page,context,base,view);
      }else{
        const response=await context.request.get(base+'/client/api/views');
        assert.equal(response.status(),200);
        const {views}=await response.json();
        const original=await page.locator(tile).getAttribute('data-view-id');
        const target=views.find(v=>v.viewId!==original && v.allowedRuleIds?.length>1 && v.allowedOverlayModes.includes('va-rule'));
        assert(target,'두 개 이상의 룰이 허용된 테스트 채널');
        expected.rule=target.allowedRuleIds.find(id=>id!==target.defaultRuleId);
        await page.locator('#liveGridSize').selectOption('1');
        const actions=page.locator('details.workspace-actions');
        const [saved]=await Promise.all([
          page.waitForResponse(r=>r.url()===base+'/client/api/preferences/live-layout' && r.request().method()==='PUT'),
          page.locator('#liveSaveLayoutPreference').click(),
        ]);
        assert.equal(saved.status(),200);
        const data=saved.request().postDataJSON();
        assert.equal(data.tiles[0].viewId,original);
        await page.goto(base+'/client/live#'+new URLSearchParams({view:target.viewId,mode:'va-rule',rule:expected.rule}));
        const selected=page.locator('[data-tile][aria-current="true"]');
        await selected.locator('[data-mode-action="va-rule"][aria-pressed="true"]').waitFor();
        assert.equal(await selected.getAttribute('data-view-id'),target.viewId);
        const path='/client/api/views/'+encodeURIComponent(target.viewId)+'/webrtc/session';
        const [created]=await Promise.all([
          page.waitForResponse(r=>r.url()===base+path && r.request().method()==='POST'),
          selected.locator('[data-action="toggle-playback"]').click(),
        ]);
        observed.ruleStatus=created.status();
        ({ruleId:observed.ruleId,overlayMode:observed.mode}=created.request().postDataJSON());
        const {sessionId}=await created.json();
        assert(sessionId);
        expected.session=path+'/'+encodeURIComponent(sessionId);
        await page.waitForFunction(()=>{const v=document.querySelector('[aria-current="true"] video');return v?.readyState>=2 && v.videoWidth>0 && v.currentTime>0;});
        await page.locator('#liveGridSize').selectOption('4');
        observed.headers=await page.locator('.tile-head').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
        if (!await actions.evaluate(el=>el.open)) await actions.locator('summary').click();
        const [removed]=await Promise.all([
          page.waitForResponse(r=>r.request().method()==='DELETE' && new URL(r.url()).pathname.includes('/webrtc/session/')),
          page.locator('#liveApplyUserLayoutPreference').click(),
        ]);
        observed.deletedStatus=removed.status();
        observed.deletedPath=new URL(removed.url()).pathname;
        await page.locator('[data-tile="0"][data-view-id="'+original+'"]').waitFor();
        await released(context,base,expected.session);
        assert.deepEqual(await resources(context.request,base),{aliases:0,peers:0});
      }
      assert.deepEqual(blocked,[]);
    }finally{await context.close();}
  }
  verifyLiveLayout(observed,expected);
}
