// 파일 용도: 소유한 파일 소스의 실제 WebRTC 영상, 채널별 이벤트 및 시청 종료를 두 제품 역할에서 관측한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';

const read = filename => JSON.parse(fs.readFileSync(filename));
const cases = read(new URL('./live_cases.json', import.meta.url));
const root = fileURLToPath(new URL('../../', import.meta.url));
const tile = '[data-tile="0"]';
const frameSelector = '[data-vms-live-frame]';
const observedDeletes = new WeakMap();
const ownedFiles = ['sample_h264.mp4', 'va_four_scene_sample.mp4'];

export function validateLiveCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases);
}

// Darwin 자식의 모든 IP 소켓을 loopback으로 제한하고 UNIX 제어 소켓을 보존한다.
// 별도 이름 해석 프로세스에 외부 DNS를 맡기는 경로도 닫는다.
const canary = '/usr/share/sandbox/wfs.sb';
const localProfile = `(version 1)
(allow default)
(deny network-outbound (require-all (remote ip) (require-not (remote ip "localhost:*"))))
(deny network-inbound (require-all (local ip) (require-not (local ip "localhost:*"))))
(deny network-inbound (require-all (remote ip) (require-not (remote ip "localhost:*"))))
(deny network-outbound (literal "/private/var/run/mDNSResponder") (literal "/var/run/mDNSResponder"))
(deny file-read-data (literal "${canary}"))`;

export function liveWorkerCommand(command) {
  if (process.platform === 'darwin') {
    assert(fs.statSync(canary).isFile());
    return ['/usr/bin/sandbox-exec','-p',localProfile,...command];
  }
  assertLoopbackWorker();
  return command;
}

export function assertLoopbackWorker() {
  if (process.platform === 'darwin') {
    assert.throws(() => fs.readFileSync(canary), {code:'EPERM'}, 'LIVE worker lacks inherited Seatbelt profile');
    return {kind:'darwin-seatbelt',profileSha256:createHash('sha256').update(localProfile).digest('hex')};
  }
  assert.equal(process.platform, 'linux', 'LIVE worker requires kernel-enforced loopback isolation');
  assert.deepEqual(fs.readdirSync('/sys/class/net'),['lo'],'LIVE worker requires an isolated Linux loopback-only network namespace');
  return {kind:'linux-loopback-only',namespace:fs.readlinkSync('/proc/self/ns/net')};
}

// 외부 STUN 대신 이 실행이 소유한 UDP4 소켓에서 RFC 5389 Binding 응답만 반환한다.
export async function openLocalIce() {
  const socket = dgram.createSocket('udp4');
  socket.on('message', (msg, remote) => {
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
    socket.send(reply, remote.port, '127.0.0.1');
  });
  await new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.bind(0, '127.0.0.1', resolve);
  });
  return {port:socket.address().port, close:() => new Promise(resolve => socket.close(resolve))};
}

export function liveChromeArgs(existing) {
  const policy = '--force-webrtc-ip-handling-policy=disable_non_proxied_udp';
  assert(existing.includes(policy) && existing.some(arg => arg.startsWith('--proxy-bypass-list=<-loopback>;127.0.0.1:')));
  return [...existing.filter(x => x !== policy), '--allow-loopback-in-peer-connection',
    '--disable-features=WebRtcHideLocalIpsWithMdns'];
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
    const event = seedEventRecordFixture(runtime.eventStoragePath, {sourceId:source.sourceId,
      streamId:source.canonicalSourceKey, eventId:'vms-live-' + runtime.runId + '-' + role + '-' + index,
      scenarioName:'Live camera ' + (index + 1)});
    const bytes = fs.readFileSync(path.join(root, 'video', file));
    return {view:view.viewId, name:view.displayName, event, file, bytes:bytes.length,
      sha256:createHash('sha256').update(bytes).digest('hex')};
  });
  assert.equal(selected[0].view, runtime.auth.defaultViewId);
  return selected;
}

function signalingGuard(context, base, localIcePort, errors, flow) {
  const own = new Set(['127.0.0.1','::1', ...Object.values(os.networkInterfaces()).flat().filter(Boolean).map(i => i.address.split('%')[0])]);
  function address(value, fromServer) {
    const placeholders = ['::', '0.0.0.0'];
    const permitted = fromServer ? ['127.0.0.1','::1'].includes(value) : own.has(value.split('%')[0]);
    assert(permitted || placeholders.includes(value), 'unexpected ICE address');
  }
  function candidate(line, fromServer) {
    const fields = line.trim().split(/\s+/);
    assert(/^(?:a=)?candidate:/.test(fields[0]) && fields[6] === 'typ' && ['host','srflx','prflx'].includes(fields[7]));
    address(fields[4], fromServer);
    if (fields.includes('raddr')) address(fields[fields.indexOf('raddr') + 1], fromServer);
  }
  function sdp(text, fromServer) {
    assert.match(text, /^v=0\r?\n/);
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('a=candidate:')) candidate(line, fromServer);
      if (/^[co]=/.test(line)) address(line.split(/\s+/).at(-1), fromServer);
      if (line.startsWith('a=rtcp:') && line.includes(' IN ')) address(line.split(/\s+/).at(-1), fromServer);
    }
  }
  return context.route(url => url.origin === base && (url.pathname === '/webrtc/config' ||
    /^\/client\/api\/views\/[^/]+\/webrtc\/session(?:\/[^/]+\/(?:answer|ice))?$/.test(url.pathname)), async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    try {
      if (request.method() === 'POST' && pathname.endsWith('/ice')) candidate(request.postDataJSON().candidate);
      if (request.method() === 'POST' && pathname.endsWith('/answer')) sdp(request.postData());
    } catch { errors.push('outbound ICE was not local'); await route.abort(); return; }
    if (pathname.endsWith('/answer') || (pathname.endsWith('/ice') && request.method() === 'POST')) {
      await route.continue(); return;
    }
    const response = await route.fetch({maxRedirects:0});
    try {
      if (response.ok()) {
        const body = await response.json();
        if (pathname === '/webrtc/config') assertLocalIceConfig(body, localIcePort);
        else if (pathname.endsWith('/ice')) body.candidates.forEach(item => candidate(item.candidate,true));
        else {
          sdp(body.offer,true);
          if (flow.afterCreate) await flow.afterCreate(pathname, body.sessionId);
        }
      } else assert(![301,302,303,307,308].includes(response.status()));
    } catch { errors.push('inbound ICE was not local'); await route.abort(); return; }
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

async function selectedPair(video) {
  const pair = await video.evaluate(async node => {
    const track = node.srcObject?.getVideoTracks()[0];
    const pc = [...window.__vmsObservedPeers].find(p => p.getReceivers().some(r => r.track === track));
    if (!pc) return null;
    const stats = await pc.getStats();
    const receiver = pc.getReceivers().find(r => r.track === track);
    const transport = [...stats.values()].find(v => v.type === 'transport' && v.selectedCandidatePairId);
    const selected = stats.get(transport?.selectedCandidatePairId);
    const local = stats.get(selected?.localCandidateId), remote = stats.get(selected?.remoteCandidateId);
    if (!selected || !local || !remote) return null;
    const nativePair = receiver.transport?.iceTransport?.getSelectedCandidatePair();
    return {state:selected.state,local:local.address || nativePair?.local?.address,remote:remote.address || nativePair?.remote?.address,protocol:local.protocol,
      received:selected.bytesReceived,localType:local.candidateType,remoteType:remote.candidateType};
  });
  assert(pair && pair.state === 'succeeded' && pair.received > 0);
  for (const address of [pair.local,pair.remote]) assert(['127.0.0.1','::1'].includes(address), 'selected ICE endpoint is not loopback');
  return pair;
}

async function resources(admin, base) {
  const response = await admin.get(base + '/ops/api/runtime/status', {maxRedirects:0});
  assert.equal(response.status(), 200);
  const lifecycle = (await response.json()).sourceLifecycle;
  assert(Number.isInteger(lifecycle.clientSessionAliases) && Number.isInteger(lifecycle.httpEgressSessions));
  return {aliases:lifecycle.clientSessionAliases, peers:lifecycle.httpEgressSessions};
}

async function eventually(fn, message, timeout = 9000) {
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
  return eventually(async () => {
    const response = await admin.get(base + '/ops/api/runtime/status', {maxRedirects:0});
    assert.equal(response.status(),200);
    const status = await response.json();
    const taps = status.analysisMatching.activeTaps.filter(tap => tap.refCount > 0);
    if (status.sourceLifecycle.clientSessionAliases !== 1 || status.sourceLifecycle.httpEgressSessions !== 1 ||
        taps.length !== 1 || taps[0].sourceKind !== 'file' || !taps[0].streamKey.startsWith('file::')) return false;
    const active = path.resolve(root,taps[0].streamKey.slice('file::'.length));
    if (active !== fs.realpathSync(path.join(root,'video',camera.file))) return false;
    return {file:camera.file,sha256:camera.sha256,activeTaps:taps.length,references:taps[0].refCount};
  }, 'active media source differs from selected camera');
}

async function playing(surface, camera) {
  const video = surface.locator(tile + ' video');
  await video.waitFor({state:'visible'});
  await video.scrollIntoViewIfNeeded();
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
          if (max - min < 8) { el.requestVideoFrameCallback(readFrame); return; }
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
  assert.equal(await surface.locator(tile).getAttribute('data-view-id'), camera.view);
  assert.equal(await surface.locator(tile + ' [data-mode-action="va-overlay"]').getAttribute('aria-pressed'), 'true');
  return {fileSha256:camera.sha256, fileBytes:camera.bytes, view:camera.view, ...measurements,pair:await selectedPair(video)};
}

async function selectedEvents(surface, context, base, camera, other) {
  const response = await context.request.get(base + '/client/api/views/' + camera.view + '/events?limit=6', {maxRedirects:0});
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert.equal(payload.view.viewId, camera.view);
  assert(payload.events.provided && payload.events.recent.some(e => e.eventId === camera.event.eventId));
  assert(!payload.events.recent.some(e => e.eventId === other.event.eventId));
  const cards = surface.locator('#liveDockEvents .live-dock-event strong');
  const card = cards.filter({hasText:camera.event.scenarioName}).first();
  await card.scrollIntoViewIfNeeded();
  await card.waitFor({state:'visible'});
  assert(await card.evaluate(node => {
    const r = node.getBoundingClientRect();
    const element = document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return node.contains(element);
  }), 'selected camera event is obscured');
  assert(!(await cards.allTextContents()).includes(other.event.scenarioName));
  return {view:payload.view.viewId, fixtureEvent:camera.event.eventId, text:await card.textContent(), visible:await card.isVisible(),
    otherEventPresent:payload.events.recent.some(e => e.eventId === other.event.eventId)};
}

async function observeStart(page, camera, action) {
  const pathname = '/client/api/views/' + camera.view + '/webrtc/session';
  const [response] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === pathname &&
    r.request().method() === 'POST'), action()]);
  assert.equal(response.status(),200); assert.equal(response.request().postDataJSON().overlayMode, 'va-overlay');
  const {sessionId,offer} = await response.json();
  assert(typeof sessionId === 'string' && sessionId.length && /^v=0/.test(offer));
  return pathname + '/' + encodeURIComponent(sessionId);
}

async function released(context, base, session) {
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

async function roleContext(browser, runtime, role, isolateContext) {
  const {roles} = read(runtime.roleStateMapPath);
  const context = await browser.newContext({storageState:roles[role], serviceWorkers:'block',
    viewport:{width:1600,height:900}, colorScheme:'light'});
  try {
    const blocked = await isolateContext(context, runtime.httpBase);
    const deletes = new Set();
    observedDeletes.set(context,deletes);
    context.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === runtime.httpBase && request.method() === 'DELETE') deletes.add(url.pathname);
    });
    const who = await context.request.get(runtime.httpBase + '/auth/whoami', {maxRedirects:0});
    const identity = await who.json();
    assert(who.status() === 200 && identity.authenticated && identity.role === role);
    return {context, blocked, role:identity.role};
  } catch (error) { await context.close(); throw error; }
}

async function overlay(surface, camera) {
  const toggle = surface.locator('#liveInfoOverlayToggle');
  const panel = surface.locator(tile + ' [data-role="info-overlay"]');
  // 공간보다 작은 실제 checkbox는 label을 눌러 키오스크에서도 동일한 사용자 경로를 거친다.
  if (!(await toggle.isChecked())) await surface.locator('label.live-info-toggle').click();
  await panel.waitFor();
  const bounds = await panel.evaluate(node => {
    const rect = node.getBoundingClientRect(), stage = node.closest('.tile-stage').getBoundingClientRect();
    return {width:rect.width,height:rect.height, inside:rect.left >= stage.left - 1 && rect.top >= stage.top - 1 &&
      rect.right <= stage.right + 1 && rect.bottom <= stage.bottom + 1,
      title:node.querySelector('[data-overlay="title"]').textContent};
  });
  assert(bounds.inside && bounds.width > 0 && bounds.height > 0);
  assert.equal(bounds.title, camera.name);
  await surface.locator('label.live-info-toggle').click();
  await panel.waitFor({state:'hidden'});
  return bounds;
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
  const events = await selectedEvents(page, context, base, first, second);
  const displays = [];
  for (const [width,language,theme] of [[320,'ko','light'],[390,'en','dark'],[760,'ko','light'],[1180,'en','dark'],[1600,'ko','light']]) {
    await page.setViewportSize({width,height:900});
    await page.locator('header.app-chrome .language-select').selectOption(language);
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('#themeToggleBtn').click();
    await page.waitForFunction(([lang,mode]) => document.documentElement.lang === lang && document.documentElement.dataset.theme === mode,[language,theme]);
    const geometry = await page.locator(tile + ' video').evaluate(el => {
      const r = el.getBoundingClientRect();
      const scale = Math.min(r.width / el.videoWidth,r.height / el.videoHeight);
      return {viewport:innerWidth,width:r.width,height:r.height,paintWidth:scale * el.videoWidth,paintHeight:scale * el.videoHeight,
        left:r.left,right:r.right,fit:getComputedStyle(el).objectFit,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme};
    });
    assert(geometry.viewport === width && geometry.left >= -1 && geometry.right <= width + 1 &&
      geometry.paintWidth > 0 && geometry.paintHeight > 0 && geometry.fit === 'contain');
    displays.push(geometry);
  }
  const info = await overlay(page, first);
  const tracks = await page.locator(tile + ' video').evaluateHandle(el => el.srcObject.getVideoTracks());
  await page.locator(tile + ' [data-action="stop"]').click();
  const cleanup = await released(context, base, session);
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
  const eventLink = page.locator('#liveDockEvents a.live-event-open');
  const detail = '/client/events#' + new URLSearchParams({view:first.view,event:first.event.eventId});
  await eventLink.and(page.locator('[href="' + detail + '"]')).press('Enter');
  await page.waitForURL(base + detail);
  const detailRelease = await released(context,base,detailSession);
  const current = page.locator('[data-client-event][aria-current="true"]');
  await current.waitFor();
  assert.equal(await current.getAttribute('data-client-event'),first.event.eventId);
  assert.equal(await current.evaluate(el => document.activeElement === el),true);
  assert((await current.innerText()).includes(first.event.scenarioName));
  const back = '/client/live#view=' + first.view;
  const backLink = page.locator('.client-events-head a');
  assert.equal(await backLink.getAttribute('href'),back);
  await backLink.press('Enter');
  await page.waitForURL(base + back);
  await page.locator('[data-source-view="' + first.view + '"][aria-selected="true"]').waitFor();
  const visible = await page.locator('body').innerText();
  for (const value of [first.file, second.file, 'rtsp://', '/lab/', 'debugCounters']) assert(!visible.includes(value));
  return {normal:{frames,events,info,active,analysis,detail,back}, error:errors, boundary:{layouts,displays,ended,detailRelease,...cleanup}};
}

async function monitor(page, context, admin, base, test, cameras, flow) {
  const channels = page.locator(test.control);
  await channels.first().waitFor();
  const viewIds = await channels.evaluateAll(nodes => nodes.map(n => n.dataset.monitorView));
  const list = await context.request.get(base + '/client/api/views', {maxRedirects:0});
  assert.equal(list.status(), 200);
  assert.deepEqual([...viewIds].sort(), (await list.json()).views.map(v => v.viewId).sort());
  const sessions = [], frames = [], events = [], retired = [];
  for (const [index, camera] of cameras.entries()) {
    const button = page.locator(test.control + '[data-monitor-view="' + camera.view + '"]');
    const session = await observeStart(page, camera, () => button.click());
    const embed = page.frameLocator(frameSelector);
    const frame = await page.locator(frameSelector).getAttribute('src');
    assert.equal(frame, '/client/live?monitor=1#view=' + camera.view);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    await embed.locator('body.vms-embedded-monitor').waitFor();
    frames.push({...await playing(embed, camera),source:await playingSource(admin,base,camera)});
    events.push(await selectedEvents(embed, context, base, camera, cameras[1-index]));
    if (sessions.length) retired.push(await released(context, base, sessions.at(-1)));
    sessions.push(session);
  }
  await page.locator('[data-vms-ops-live] .vms-monitor-head button').click();
  await page.locator(frameSelector).waitFor({state:'detached'});
  retired.push(await released(context, base, sessions.at(-1)));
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
  const direct = '/client/live#view=' + cameras[0].view;
  try {
    await page.locator(test.control + '[data-monitor-view="' + cameras[0].view + '"]').click();
    lastSession = await Promise.race([received.promise,delay(9000).then(() => {throw Error('owned session response missing');})]);
    assert.deepEqual(await resources(admin, base), {aliases:1,peers:1});
    // capture의 표준 동작은 그대로 두고 bubble 종료 시 navigation이 실제 취소됐는지 관측한다.
    await page.evaluate(() => document.addEventListener('click', event => {
      window.__vmsPreviewDefaultPrevented = event.defaultPrevented;
    }, {once:true}));
    await page.locator('.vms-monitor-head a').click({noWaitAfter:true});
    assert(await page.evaluate(() => window.__vmsPreviewDefaultPrevented === true));
    assert.equal(new URL(page.url()).pathname,'/ops/home');
  } finally {
    delete flow.afterCreate;
    release.resolve();
  }
  await page.waitForURL(base + direct);
  retired.push(await released(context,base,lastSession));
  assert.deepEqual(await resources(admin,base),{aliases:0,peers:0});
  assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'true');
  await page.locator('[data-source-view="' + cameras[0].view + '"][aria-selected="true"]').waitFor();
  const third = await observeStart(page,cameras[0],() => page.locator('[data-source-view="' + cameras[0].view + '"]').press('Enter'));
  const previewFrames = {...await playing(page, cameras[0]),source:await playingSource(admin,base,cameras[0])};
  const previewEvents = await selectedEvents(page,context,base,cameras[0],cameras[1]);
  await page.locator('.account-menu .account-shortcut').click();
  await page.waitForURL(base + '/ops/home');
  retired.push(await released(context, base, third));
  const error = await denied(context,base,'/client/api/views/vms-no-such-view/events?limit=6',404);
  return {normal:{viewIds,frames,events,previewFrames,previewEvents},error:[error],boundary:{afterClose,retired}};
}

export async function checkLive(browser, handle, feature, isolateContext, localIcePort) {
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {context:admin, blocked:adminBlocked} = await roleContext(browser,runtime,'admin',isolateContext);
  const results = [];
  try {
    const config = await admin.request.get(base + '/webrtc/config', {maxRedirects:0});
    assert.equal(config.status(), 200); assertLocalIceConfig(await config.json(), localIcePort);
    for (const test of cases) {
      const cameras = fixtures(runtime, test.role);
      const {context,blocked,role} = await roleContext(browser,runtime,test.role,isolateContext);
      try {
        await observeNativePeers(context);
        const flow = {};
        await signalingGuard(context,base,localIcePort,blocked,flow);
        const before = await resources(admin.request, base);
        assert.deepEqual(before,{aliases:0,peers:0});
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.name));
        const polls = [];
        page.on('request', r => {
          const p = new URL(r.url());
          if (r.method() === 'GET' && /^\/client\/api\/views\/[^/]+\/events$/.test(p.pathname) && p.search === '?limit=6') polls.push(p.pathname);
        });
        const entry = await page.goto(base + test.route, {waitUntil:'domcontentloaded'});
        assert(entry.status() === 200 && new URL(page.url()).pathname === test.route);
        const observation = role === 'viewer' ? await viewer(page,context,admin.request,base,test,cameras) :
          await monitor(page,context,admin.request,base,test,cameras,flow);
        if (role === 'viewer') {
          await page.locator('nav.image-nav-tabs a[href="/client/dashboard"]').click();
          await page.waitForURL(base + '/client/dashboard');
        }
        const sampled = polls.length;
        assert(sampled > 0, 'no actual selected-view polling seen');
        await delay(5150);
        assert.equal(polls.length,sampled,'live event polling continued after leaving');
        const after = await resources(admin.request,base);
        assert.deepEqual(after,before);
        assert.deepEqual(blocked,[]); assert.deepEqual(errors,[]);
        observation.boundary.subscription = {priorPolls:sampled, afterExit:polls.length - sampled, before, after};
        results.push({...test,role,result:'PASS',oracleSha256:feature.files[test.oracle],...observation});
      } finally { await context.close(); }
    }
    assert.deepEqual(adminBlocked,[]);
    return results;
  } finally { await admin.close(); }
}
