// 파일 용도: 격리 이벤트의 실제 미디어, 원본 참조, 검토 저장과 역할 변경을 브라우저에서 대조한다.
import assert from 'node:assert/strict';
import {appendedReview,incidentStates} from '../../scripts/internal/v390_ui_completion_oracle_lib.mjs';
import {createHash} from 'node:crypto';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {prepareRecordingInput as seedRecording} from './search_detail_browser.mjs';

const read = file => JSON.parse(fs.readFileSync(file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cases = read(new URL('events_cases.json', import.meta.url));
const media = '/ops/api/events/media';
const files = '/ops/api/recordings/event-files';
const reviews = '/ops/api/events/reviews';
const original = input => '/ops/api/recordings/media/' + input.segment;
const row = id => 'button[data-open-event="desk-' + id + '"]';
const preview = '#eventPreview img, #eventPreview video';
const write = (file,data) => fs.writeFileSync(file,data,{flag:'wx',mode:0o600});
const identity = input => ({eventId:'desk-both',channelId:'9001',updateTime:String(input.anchor + 1000)});

export function validateEventsCases(feature) {
  assert.deepEqual(feature.definition.uiCases,cases);
}

// 서버 시작 전에만 합성 바이트와 동일한 행의 명세를 연결한다. 경로만 남은 행도 따로 둔다.
export function prepareRecordingInput(directory,sources,binary,{viewerStream=false}={}) {
  const input = seedRecording(directory,sources,binary,'events');
  // 녹화 seed는 실경로를 요구하지만 저장 명세는 서버에 넘긴 루트 표기를 사용한다.
  const configured=path.join(os.tmpdir(),path.basename(directory));
  assert.equal(fs.realpathSync(configured),directory);
  const snapshotPath = path.join(configured,'snapshots/desk-both.snapshot.jpg');
  const clipPath = path.join(configured,'clips/desk-both.clip/manifest.json');
  const video = path.join(path.dirname(clipPath),'encoded/event-clip.webm');
  const updateTime = input.anchor + 1000;
  const common = {channelId:'9001',streamId:'9001'};
  // 보완 관측의 합성 행과 두 hook만 viewer 조회용 스트림 키를 공유한다.
  if (viewerStream) {
    const source = sources.find(item => item.enabled && item.sourceId === common.channelId);
    assert(source?.kind === 'file' && source.file && source.canonicalSourceKey === 'file:'+source.file);
    common.sourceId = source.sourceId;
    common.streamId = source.canonicalSourceKey;
  }
  const hook = {...common,eventId:'desk-both',timestampMs:updateTime,recorded:true,captureStatus:'recorded'};
  const asset = (mediaPath,contentType) => ({mediaPath,contentType,byteSize:fs.statSync(mediaPath).size});
  write(snapshotPath.replace(/\.jpg$/,'.json'),JSON.stringify({...hook,schema:'media-server.va.event-snapshot-hook.v1',
    ...asset(snapshotPath,'image/jpeg')}));
  write(clipPath,JSON.stringify({...hook,schema:'media-server.va.event-clip-hook.v1',encodedClip:{
    schema:'media-server.encoded-event-clip-contract.v1',status:'completed',...asset(video,'video/webm')}}));
  const rows = [
    {eventId:'desk-missing',timeBasis:'media-pts-ms',updateTime:1500,endTime:1500,startTime:1000},
    {eventId:'desk-clip',timeBasis:undefined,clipPath:path.join(configured,'clips/expired.clip/manifest.json')},
    {eventId:'desk-stale',snapshotPath:path.join(configured,'snapshots/expired.snapshot.jpg')},
    {eventId:'desk-both',snapshotPath,clipPath,recordingLinkId:'event-reference-desk'},
  ].map((entry,index) => ({
    schema:'media-server.va.event-record.v1',...common,eventType:'Intrusion',trackId:1,classId:0,className:'person',
    startTime:input.anchor,updateTime,endTime:updateTime,status:'ended',zoneId:'zone-' + index,lineId:'',
    scenarioName:'',scenarioPhase:'',confidence:1,snapshotPath:'',clipPath:'',preEventMs:0,postEventMs:0,
    timeBasis:'utc-ms',metadata:{},...entry,
  }));
  const file = path.join(directory,'events.jsonl');
  assert(fs.lstatSync(file).isFile() && fs.statSync(file).size === 0);
  const lines = rows.map(entry => JSON.stringify(entry)).join('\n') + '\n';
  fs.appendFileSync(file,lines);
  return {...input,eventsSha256:hash(lines),snapshot:hash(fs.readFileSync(snapshotPath)),clip:hash(fs.readFileSync(video))};
}

async function actionResponse(page,match,action) {
  const [response] = await Promise.all([page.waitForResponse(r => match(new URL(r.url()),r)),action()]);
  return response;
}

async function expectRows(page,ids) {
  await page.waitForFunction(expected => {
    const actual = Array.from(document.querySelectorAll('button[data-open-event]'),n => n.dataset.openEvent).sort();
    return JSON.stringify(actual) === JSON.stringify(expected);
  },ids.map(id => 'desk-' + id).sort());
}

async function filters(page) {
  const all = ['both','clip','missing','stale'];
  await expectRows(page,all);
  const search = page.locator(cases[0].control);
  await search.fill('desk-stale');
  await expectRows(page,['stale']);
  await search.fill('absent-record');
  await expectRows(page,[]);
  await search.fill('');
  const expected = {both:['both'],snapshot:['both','stale'],clip:['both','clip'],any:['both','clip','stale'],missing:['missing'],'':all};
  for (const [value,ids] of Object.entries(expected)) {
    await page.locator('#eventEvidenceFilter').selectOption(value);
    await expectRows(page,ids);
  }
  return expected;
}

async function selectLinked(page,input) {
  const response = await actionResponse(page,url => url.pathname === files,() => page.locator(row('both')).press('Enter'));
  assert.equal(response.status(),200);
  assert.deepEqual(Object.fromEntries(new URL(response.url()).searchParams),identity(input));
  const body = await response.json();
  assert.deepEqual(body.items,[{kind:'original',segmentId:input.segment}]);
  await page.locator('#eventFilesState[data-state=ready]').waitFor();
  return body;
}

async function play(page,width,height) {
  const video = page.locator('#eventPreview video');
  await video.waitFor();
  await page.waitForFunction(() => document.querySelector('#eventPreview video')?.readyState >= 2);
  assert.deepEqual(await video.evaluate(v => [v.videoWidth,v.videoHeight,v.controls]),[width,height,true]);
  await video.evaluate(v => v.play());
  await page.waitForFunction(() => document.querySelector('#eventPreview video')?.currentTime > 0.1);
  return video.elementHandle();
}

async function evidence(page,input,kind) {
  const button = kind === 'snapshot' ? cases[1].control : '#eventClip';
  const response = await actionResponse(page,url => url.pathname === media && url.searchParams.get('kind') === kind,
    () => page.locator(button).click());
  assert.equal(response.status(),200);
  assert.deepEqual(Object.fromEntries(new URL(response.url()).searchParams),{...identity(input),kind});
  assert.equal(hash(await response.body()),input[kind]);
  await page.locator('#eventMessage[data-state=ready]').waitFor();
  if (kind === 'clip') return play(page,320,180);
  const image = page.locator('#eventPreview img');
  assert.deepEqual(await image.evaluate(async n => { await n.decode(); return [n.naturalWidth,n.naturalHeight]; }),[320,180]);
  return image.elementHandle();
}

async function released(element,blob) {
  await element.waitForElementState('hidden');
  assert(await element.evaluate(n => !n.isConnected && (!(n instanceof HTMLVideoElement) ||
    (n.paused && !n.hasAttribute('src') && !n.srcObject))));
  if (blob) {
    assert.match(blob,/^blob:/);
    assert(await element.evaluate(async (_,url) => {
      try { await fetch(url); return false; } catch { return true; }
    },blob),'previous object URL remains readable');
  }
  await element.dispose();
}

// 실제 응답의 전달만 지연한다. 다른 행을 연 뒤 이전 요청의 취소와 화면을 함께 관측한다.
async function cancel(page) {
  const origin = new URL(page.url()).origin;
  const match = url => url.origin === origin && url.pathname === media && url.searchParams.get('kind') === 'snapshot';
  const held = Promise.withResolvers(), release = Promise.withResolvers(), done = Promise.withResolvers();
  await page.route(match,async route => {
    try {
      const response = await route.fetch();
      assert.equal(response.status(),200);
      held.resolve();
      await release.promise;
      await route.fulfill({response});
      done.resolve();
    } catch (error) { held.reject(error); done.resolve(error); }
  });
  try {
    await Promise.all([held.promise,page.locator('#eventSnapshot').click()]);
    const failed = page.waitForEvent('requestfailed',r => match(new URL(r.url())));
    await page.locator(row('missing')).click();
    release.resolve();
    const [request,error] = await Promise.all([failed,done.promise]);
    if (error && !/abort|cancel|closed|interception/i.test(error.message)) throw error;
    assert.match(request.failure()?.errorText || '',/ABORTED|CANCEL/i);
    await page.locator('#eventFilesState[data-state=missing]').waitFor();
    assert.equal(await page.locator(preview).count(),0);
    return request.failure().errorText;
  } finally {
    release.resolve();
    await page.unroute(match);
  }
}

async function layout(page,dir) {
  const captures = [];
  const header = page.locator('header.app-chrome');
  for (const [width,lang,theme] of [
    [320,'ko','dark'],[320,'en','light'],[390,'ko','dark'],[390,'en','light'],
    [760,'ko','light'],[760,'en','dark'],[1180,'ko','light'],[1180,'en','dark'],
    [1600,'ko','light'],[1600,'en','dark'],
  ]) {
    await page.setViewportSize({width,height:1000});
    await header.locator('.language-select').selectOption(lang);
    if (await page.locator('html').getAttribute('data-theme') !== theme) await header.locator('#themeToggleBtn').click();
    await page.waitForFunction(([lang,theme]) => document.documentElement.lang === lang &&
      document.documentElement.dataset.theme === theme,[lang,theme]);
    await page.locator('#eventSnapshot').filter({hasText:lang === 'ko' ? '사진' : 'Snapshot'}).waitFor();
    const filter=page.locator('#eventFilter');
    const hint=page.locator('label:has(#eventFilter) small');
    assert.equal(await hint.innerText(),lang==='ko'?'채널, 이벤트 또는 시나리오':'Channel, event or scenario');
    await filter.evaluate(n=>n.parentElement.scrollIntoView({block:'center'}));
    await filter.click({trial:true});
    const fit=await hint.evaluate(async node=>{
      await document.fonts.ready;
      const range=document.createRange();
      range.selectNodeContents(node);
      const box=node.getBoundingClientRect();
      const headerBottom=document.querySelector('header.app-chrome').getBoundingClientRect().bottom;
      const lines=Array.from(range.getClientRects()).map(r=>r.toJSON());
      return {width:box.width,lines,visible:lines.length>0 && lines.every(r=>r.width>0 && r.height>0 &&
        r.left>=Math.max(0,box.left)-1 && r.right<=Math.min(innerWidth,box.right)+1 &&
        r.top>=Math.max(headerBottom,box.top)-1 && r.bottom<=Math.min(innerHeight,box.bottom)+1)};
    });
    assert(fit.visible,JSON.stringify(fit));
    const hintFile=['events-hint',width,lang,theme].join('-')+'.png';
    const hintBytes=await page.locator('label:has(#eventFilter)').screenshot({animations:'disabled'});
    write(path.join(dir,hintFile),hintBytes);
    await page.locator('.event-detail h4').evaluate(n => n.scrollIntoView({block:'start'}));
    const bounds = await page.locator('#eventDesk').evaluate(desk => {
      const box = selector => {
        const {left,right,top,bottom} = desk.querySelector(selector).getBoundingClientRect();
        return {left,right,top,bottom};
      };
      return {overflow:desk.scrollWidth - desk.clientWidth,header:document.querySelector('header.app-chrome').getBoundingClientRect().bottom,
        selected:box('[aria-pressed=true]'),detail:box('.event-detail'),
        close:box('#eventClose'),image:box('#eventPreview img')};
    });
    assert(bounds.overflow <= 1);
    assert(bounds.close.top >= Math.max(0,bounds.header) - 1 && bounds.image.top < 1000);
    for (const box of [bounds.selected,bounds.detail,bounds.close,bounds.image]) {
      assert(box.right > box.left && box.bottom > box.top && box.left >= -1 && box.right <= width + 1);
    }
    if (width === 1600) assert(bounds.selected.right <= bounds.detail.left + 1);
    const file = 'events-' + width + '-' + lang + '-' + theme + '.png';
    const bytes = await page.screenshot({animations:'disabled'});
    write(path.join(dir,file),bytes);
    captures.push({file,sha256:hash(bytes),bounds,hint:{file:hintFile,sha256:hash(hintBytes),fit}});
  }
  return captures;
}

async function review(page) {
  const selector = '#eventReviewRows [data-event-id=desk-both]';
  const entry = page.locator(selector);
  const status = entry.locator('[data-event-review-field=reviewStatus]');
  const note = entry.locator('[data-event-review-field=note]');
  await page.locator('#eventReviewJump').press('Enter');
  assert(await status.evaluate(n => n === document.activeElement));
  await status.selectOption('reviewing');
  const text = 'Reviewed original and event clip';
  await note.fill(text);
  const saved = await actionResponse(page,(url,r) => url.pathname === reviews + '/desk-both' && r.request().method() === 'PUT',
    () => entry.locator('[data-event-review-save]').click());
  assert.equal(saved.status(),200);
  await page.locator('#eventClose').waitFor({state:'detached'});
  const fresh = await actionResponse(page,url => url.pathname === reviews,() => page.reload());
  assert.equal(fresh.status(),200);
  const matches = (await fresh.json()).records.filter(item => item.event?.eventId === 'desk-both');
  assert.equal(matches.length,1);
  assert.equal(matches[0].review.reviewStatus,'reviewing');
  assert.equal(matches[0].review.note,text);
  assert.equal(await status.inputValue(),'reviewing');
  assert.equal(await note.inputValue(),text);
  return {saved:saved.status(),readback:fresh.status(),reviewStatus:'reviewing',noteMatched:true};
}

async function adminCase(page,base,input,dir) {
  const filtered = await filters(page);
  const link = await selectLinked(page,input);
  const aborted = await cancel(page);
  assert(await page.locator('#eventSnapshot').isDisabled() && await page.locator('#eventClip').isDisabled());
  await page.locator(row('stale')).click();
  const missing = await actionResponse(page,url => url.pathname === media && url.searchParams.get('kind') === 'snapshot',
    () => page.locator('#eventSnapshot').click());
  assert.equal(missing.status(),404);
  await page.locator('#eventMessage[data-state=error]').waitFor();
  assert.equal(await page.locator(preview).count(),0);
  await selectLinked(page,input);
  const image = await evidence(page,input,'snapshot');
  const imageUrl = await image.evaluate(n => n.src);
  const captures = await layout(page,dir);
  const clip = await evidence(page,input,'clip');
  await released(image,imageUrl);
  const clipUrl = await clip.evaluate(n => n.src);
  const transfer = await actionResponse(page,(url,r) => url.pathname === original(input) && r.request().resourceType() === 'media',
    () => page.locator('button[data-recording-kind=original]').click());
  assert.equal(transfer.status(),206);
  assert.match(transfer.headers()['content-range'],/^bytes 0-\d+\/\d+$/);
  await released(clip,clipUrl);
  const player = await play(page,640,360);
  await page.locator('button[data-recording-kind=original]').click();
  assert(await player.evaluate(n => n.isConnected && n.readyState>=2 && !n.error && !!n.currentSrc));
  const source = await page.request.get(base + original(input),{maxRedirects:0});
  assert.equal(source.status(),200);
  assert.equal(hash(await source.body()),input.sha256);
  await page.locator('#eventClose').press('Enter');
  await released(player);
  assert(await page.locator(row('both')).evaluate(n => document.activeElement === n));
  await selectLinked(page,input);
  assert.match(await page.locator(row('missing')).innerText(),/PTS · 1500 ms/);
  assert.match(await page.locator(row('clip')).innerText(),/기준 미확인|Unknown clock/);
  const filteredImage = await evidence(page,input,'snapshot');
  const filteredUrl = await filteredImage.evaluate(n => n.src);
  await page.locator('#eventFilter').fill('desk-missing');
  await expectRows(page,['missing']);
  await released(filteredImage,filteredUrl);
  await page.locator('#eventFilter').fill('');
  await selectLinked(page,input);
  const saved = await review(page);
  return {normal:{link,filtered,saved,snapshot:input.snapshot,clip:input.clip,original:input.sha256,range:transfer.status()},
    error:{missing:missing.status()},boundary:{aborted,captures,mediaReleased:true,filterReleased:true,focusReturned:true}};
}

// 운영자 계정은 이번 부트스트랩에서 생성한 사용자다. 관리 UI와 같은 변경 API로 비활성화와 복구를 수행한다.
// 기본 운영자의 거부와 명시적으로 한 채널만 부여한 운영자의 성공을 별개로 관측한다.
// 계정은 이 실행의 새 임시 저장소에서만 만들며 비밀번호는 증거에 기록하지 않는다.
async function operatorCase(browser,page,admin,base,input,isolate,errors) {
  const restricted=await actionResponse(page,url=>url.pathname===files,()=>page.locator(row('both')).click());
  assert.equal(restricted.status(),403);
  await page.locator('#eventFilesState[data-state=denied]').waitFor();
  const blocked=await actionResponse(page,url=>url.pathname===media,()=>page.locator('#eventSnapshot').click());
  assert.equal(blocked.status(),403);
  await page.locator('#eventMessage[data-state=denied]').waitFor();
  assert.equal(await page.locator(preview).count(),0);

  const username='event-reviewer';
  const password=resolveAcceptanceRoleSecrets().operator;
  const scopes=['ops:read','source:read:9001'];
  const created=await admin.request.post(base+'/ops/api/users',{headers:{Origin:base},maxRedirects:0,
    data:{username,displayName:'Event reviewer',role:'operator',enabled:true,mustChangePassword:false,scopes,password}});
  assert.equal(created.status(),201);
  const saved=await created.json();
  assert(saved.status==='created' && saved.user.username===username && saved.user.enabled===true);
  const scoped=await browser.newContext({serviceWorkers:'block',timezoneId:'UTC'});
  try {
    const rejected=await isolate(scoped,base);
    const login=await scoped.request.post(base+'/login',{form:{username,password},maxRedirects:0});
    assert.equal(login.status(),302);
    assert.equal(login.headers().location,'/ops/home');
    const who=await scoped.request.get(base+'/auth/whoami',{maxRedirects:0});
    assert.equal(who.status(),200);
    const principal=await who.json();
    assert(principal.authenticated && principal.role==='operator' && principal.username===username);
    assert.deepEqual([...principal.scopes].sort(),scopes);
    const allowed=await scoped.newPage();
    allowed.on('pageerror',error=>errors.push(error.name));
    assert.equal((await allowed.goto(base+'/ops/events')).status(),200);
    const result=await withdraw(allowed,admin,base,username,input);
    assert.deepEqual(rejected,[]);
    return {...result,error:{...result.error,defaultRecording:restricted.status(),defaultSnapshot:blocked.status()}};
  } finally {
    await scoped.close();
  }
}

async function withdraw(page,admin,base,name,input) {
  const change = async enabled => {
    const url = base + '/ops/api/users/' + encodeURIComponent(name) + (enabled ? '/enable' : '/disable');
    const response = await admin.request.post(url,{headers:{Origin:base},data:{},maxRedirects:0});
    assert.equal(response.status(),200);
    const saved=await response.json();
    assert(saved.status===(enabled?'enabled':'disabled') && saved.user.username===name && saved.user.enabled===enabled);
  };
  await selectLinked(page,input);
  const [access,image] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname===media && new URL(r.url()).searchParams.get('kind')==='access'),
    evidence(page,input,'snapshot'),
  ]);
  assert.equal(access.status(),200);
  assert.deepEqual(await access.json(),{allowed:true});
  const blob = await image.evaluate(n => n.src);
  let denied;
  try {
    denied = await actionResponse(page,(url,r) => url.pathname === media &&
      url.searchParams.get('kind') === 'access' && [401,403].includes(r.status()),() => change(false));
    assert.equal(denied.status(),401);
    // 계정 비활성화는 공통 접근 감시기가 운영 화면 전체를 폐기한다.
    await page.locator('body > [role=alert] a[href="/ops/events"]').waitFor();
    assert.equal(await page.locator('#eventDesk, #eventReviewRows').count(),0);
    await released(image,blob);
    assert.equal(await page.locator(preview).count(),0);
  } finally {
    await change(true);
  }
  const list = await admin.request.get(base + '/ops/api/users');
  assert.equal(list.status(),200);
  assert((await list.json()).users.some(user => user.username === name && user.enabled));
  return {normal:{opened:input.snapshot},error:{withdrawn:denied.status()},boundary:{released:true,restored:true}};
}

async function viewerCase(page,base,input) {
  const privateText = /desk-both|event-reference-desk|snapshotPath|clipPath|sourceUrl|debugCounters|rtsp:\/\/|passwordHash|tokenHash/i;
  const safe = text => assert(!privateText.test(text) && !text.includes(input.segment));
  safe(await page.locator('body').innerText());
  assert.equal(await page.locator('#eventDesk, #eventReviewRows, video').count(),0);
  const denied = [];
  const query = new URLSearchParams(identity(input));
  for (const endpoint of [reviews,files + '?' + query,media + '?' + query + '&kind=snapshot',
    media + '?' + query + '&kind=clip',original(input)]) {
    const response = await page.request.get(base + endpoint,{maxRedirects:0});
    assert.equal(response.status(),403);
    safe(await response.text());
    denied.push({path:new URL(response.url()).pathname,status:response.status()});
  }
  return {normal:{routeStatus:403},error:denied,boundary:{noEventData:true}};
}

export async function checkEvents(browser,handle,feature,isolate,input,dir) {
  validateEventsCases(feature);
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(runtime.fixtureMode,false);
  const {roles} = read(runtime.roleStateMapPath);
  const contexts = [];
  const errors = [];
  const results = [];
  try {
    for (const test of cases) {
      const context = await browser.newContext({storageState:roles[test.role],serviceWorkers:'block',
        viewport:{width:1600,height:1000},timezoneId:'UTC'});
      contexts.push(context);
      const rejected = await isolate(context,base);
      const who = await context.request.get(base + '/auth/whoami',{maxRedirects:0});
      assert.equal(who.status(),200);
      const principal = await who.json();
      assert(principal.authenticated && principal.role === test.role && principal.username === runtime.auth.usernames[test.role]);
      const page = await context.newPage();
      page.on('pageerror',error => errors.push(error.name));
      const response = await page.goto(base + test.route);
      assert.equal(response.status(),test.role === 'viewer' ? 403 : 200);
      let observed;
      if (test.role === 'admin') observed = await adminCase(page,base,input,dir);
      else if (test.role === 'operator') observed = await operatorCase(browser,page,contexts[0],base,input,isolate,errors);
      else observed = await viewerCase(page,base,input);
      assert.deepEqual(rejected,[]);
      assert.deepEqual(errors,[]);
      results.push({...test,result:'PASS',oracleSha256:feature.files[test.oracle],...observed});
    }
    // 기존 관리자 검토·철회·viewer 거부가 모두 끝난 다음 소유 사건 하나만 편집한다.
    results[0].boundary.operatorWrites = await operatorHistory(browser,handle,isolate,input,dir,contexts,roles);
    return results;
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
}

// 운영자 저장은 관리자 최초 검토와 다른 창이다. 실제로 달라질 값만 지정한다.
const subject = 'desk-both';
const incident = 'incident:'+subject;
const steps = [
  ['UI-014',{reviewStatus:'needs-follow-up',classification:'false-positive',actionTarget:'operator-follow-up',note:'owned-operator-follow-up'}],
  ...['accept','dismiss','review-needed'].map(action=>['UI-035',{vlmAction:action,vlmActionTarget:'summary',vlmActionNote:'owned-vlm-'+action}]),
  ...[...incidentStates.slice(1),'new'].map(incidentStatus=>['UI-037',{incidentId:incident,incidentStatus,actionTarget:'operator-triage'}]),
  ['UI-061',{correctedFeatureLabel:'owned-correction',featureAliases:['owned-a','owned-b'],reanalysisRequested:true,reanalysisReason:'owned-recheck'}],
];
const actionFor = id => id==='UI-037'?'incident-action-update':
  id==='UI-061'?'operator-feature-correction-update':'event-review-update';
const unique = (items,match) => {
  const selected=items.filter(match);
  assert.equal(selected.length,1,'ambiguous operator event');
  return selected[0];
};
function projectedReview(row,fields) {
  const vlm={vlmAction:'action',vlmActionTarget:'target',vlmActionNote:'note'};
  return Object.fromEntries(Object.keys(fields).map(k=>[k,vlm[k]?row.vlmAction[vlm[k]]:row[k]]));
}
export function assertOperatorEvents(value) {
  assert.equal(value.role,'operator');
  assert.equal(value.scope,'event:read:*');
  assert.equal(value.route,'/ops/events');
  assert.match(value.actorSha256,/^[0-9a-f]{64}$/);
  assert.equal(value.eventId,subject);
  assert.equal(value.readWrites,0);
  assert.equal(value.viewerDenied,403);
  assert.match(value.viewerSha256,/^[0-9a-f]{64}$/);
  assert.equal(value.viewerSha256,value.finalViewerSha256);
  assert.equal(value.summaryLabel,'owned-correction');
  assert.equal(value.initialStatus,'new');
  assert.equal(value.detailStatus,403);
  assert.deepEqual(value.refs,['snapshot','clip']);
  assert.deepEqual(value.before,value.after);
  assert.deepEqual(Object.keys(value.before).sort(),['analysis','events','sources','views']);
  for (const v of Object.values(value.before)) assert.match(v,/^[a-f0-9]{64}$/);
  const audits=new Set();
  assert.equal(value.rows.length,steps.length);
  let status=value.initialStatus;
  for(const [index,[id,expected]] of steps.entries()) {
    const r=value.rows[index];
    assert.equal(r.id,id);
    assert.equal(r.ordinal,index+1);
    assert.equal(r.path,reviews+'/'+subject);
    assert.equal(r.method,'PUT');
    assert.equal(r.status,200);
    assert.equal(r.eventId,subject);
    assert.equal(r.actorSha256,value.actorSha256);
    for (const key of ['selected','submitted','request','response','fresh','file','reentry','auditAfter'])
      assert.deepEqual(r[key],expected,key);
    assert.equal(r.auditAction,actionFor(id));
    assert.equal(r.auditTarget,id==='UI-037'?incident:'event:'+subject);
    assert.match(r.auditIdSha256,/^[0-9a-f]{64}$/);
    assert(!audits.has(r.auditIdSha256)); audits.add(r.auditIdSha256);
    assert.equal(r.beforeStatus,status);
    if (id==='UI-037') {
      assert.notEqual(status,expected.incidentStatus);
      status=expected.incidentStatus;
      assert.equal(r.visibleStatus,status);
      assert.equal(r.visibleBefore,r.beforeStatus);
    }
    assert.equal(r.afterStatus,status);
    assert.equal(r.updatedAtMs,r.auditAtMs);
    assert(Number.isSafeInteger(r.updatedAtMs) && r.updatedAtMs>0);
  }
}

async function operatorHistory(browser,{runtime},isolate,input,dir,contexts,roles) {
  const base=runtime.httpBase;
  const context=await browser.newContext({storageState:roles.operator,serviceWorkers:'block',
    viewport:{width:1600,height:1000},locale:'ko-KR'});
  contexts.push(context);
  const rejected=await isolate(context,base);
  const get=async(request,route)=>{
    const response=await request.get(base+route,{maxRedirects:0});
    assert.equal(response.status(),200);
    return response.json();
  };
  const principal=await get(context.request,'/auth/whoami');
  assert(principal.authenticated && principal.role==='operator' && principal.username===runtime.auth.usernames.operator);
  assert(principal.scopes.includes('event:read:*'));
  const admin=contexts[cases.findIndex(c=>c.role==='admin')].request;
  const viewer=contexts[cases.findIndex(c=>c.role==='viewer')];
  const viewerPage=await viewer.newPage();
  const viewerRead=async()=>{
    const route='/client/api/views/9001/dashboard';
    await viewerPage.goto('about:blank');
    const response=await actionResponse(viewerPage,u=>u.pathname===route,
      ()=>viewerPage.goto(base+'/client/dashboard#view=9001'));
    assert.equal(response.status(),200);
    const data=await response.json();
    const event=unique(data.events.recent,e=>e.eventId===subject);
    await viewerPage.locator('[data-client-event="desk-both"]').waitFor();
    const surface=await viewerPage.locator('body').evaluate(el=>[el,...el.querySelectorAll('*')]
      .filter(e=>!e.matches('style,script')).map(e=>[...Array.from(e.attributes,a=>a.value),
        ...Array.from(e.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent),e.value]));
    const forbidden=/owned-(operator|correction|recheck|vlm|a\b|b\b)|incident:desk-both|incidentStatus|vlmActionNote|correctedFeatureLabel|reanalysisReason|featureAliases|rtsp[s]?:\/\//i;
    assert(!forbidden.test(JSON.stringify([data,surface])),'viewer received operator fields');
    return hash(JSON.stringify(event));
  };
  const stores=()=>Object.fromEntries(['events','sources','views','analysis'].map(k=>[k,
    hash(fs.readFileSync(k==='events'?runtime.eventStoragePath:runtime.registrySeedPayloadPaths[k]))]));
  const lines=name=>{
    const file=unique(runtime.stateFiles,f=>path.basename(f)==='.media_server.'+name+'.jsonl');
    return fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
  };
  const item=async()=>{
    const data=await get(admin,reviews+'/'+subject);
    return unique(data.records,r=>r.event.eventId===subject && r.review.eventId===subject);
  };
  const initial=await item();
  const protectedEvent=JSON.stringify(initial.event);
  const page=await context.newPage(), writes=[], errors=[];
  page.on('pageerror',err=>errors.push(err.name));
  page.on('request',r=>{if(!['GET','HEAD','OPTIONS'].includes(r.method())) writes.push(r);});
  const entry=page.locator('[data-event-review-row][data-event-id="desk-both"]');
  const field=name=>entry.locator('[data-event-review-field="'+name+'"]');
  const open=async()=>{
    const result=await actionResponse(page,u=>u.pathname===reviews,()=>page.goto(base+'/ops/events'));
    assert.equal(result.status(),200);
    await entry.waitFor();
    assert.equal(new URL(page.url()).pathname,'/ops/events');
    assert.equal(await page.locator('nav a[href="/ops/events"]:visible').count(),0);
  };
  await open();
  const detail=await actionResponse(page,u=>u.pathname===files,()=>page.locator(row('both')).click());
  assert.equal(detail.status(),403);
  await page.locator('#eventFilesState[data-state=denied]').waitFor();
  const reference=unique(fs.readFileSync(runtime.eventStoragePath,'utf8').trim().split('\n').map(JSON.parse),e=>e.eventId===subject);
  assert(reference.snapshotPath && reference.clipPath);
  const observed={role:principal.role,scope:'event:read:*',actorSha256:hash(principal.username),route:new URL(page.url()).pathname,
    eventId:initial.event.eventId,initialStatus:initial.review.incidentStatus,readWrites:writes.length,
    detailStatus:detail.status(),refs:['snapshot','clip'],before:stores(),viewerSha256:await viewerRead(),rows:[]};
  assert.equal(observed.readWrites,0);
  const readField=async(name,expected)=>{
    const el=field(name);
    assert(await el.isVisible() && await el.isEnabled());
    if(typeof expected==='boolean')return el.isChecked();
    const value=await el.inputValue();
    return Array.isArray(expected)?value.split(',').map(v=>v.trim()):value;
  };
  const readAll=async fields=>Object.fromEntries(await Promise.all(Object.entries(fields).map(async ([k,v])=>[k,await readField(k,v)])));
  let previous=initial.review;
  for (const [index,[id,expected]] of steps.entries()) {
    const reviewFile=unique(runtime.stateFiles,f=>path.basename(f)==='.media_server.event_reviews.jsonl');
    const prefix=fs.readFileSync(reviewFile);
    const old=new Set(lines('ops_audit').map(e=>e.id));
    const selected={};
    for (const [name,v] of Object.entries(expected)) {
      const el=field(name);
      assert(await el.isVisible() && await el.isEnabled());
      if (typeof v==='boolean') await el.setChecked(v);
      else if(await el.evaluate(e=>e.tagName==='SELECT')) {
        assert.equal(await el.locator('option:enabled').evaluateAll((options,want)=>options.filter(o=>o.value===want).length,v),1);
        assert.deepEqual(await el.selectOption({value:v}),[v]);
      } else await el.fill(Array.isArray(v)?v.join(', '):v);
      selected[name]=await readField(name,v);
    }
    const submitted=await readAll(expected);
    assert.deepEqual(selected,expected); assert.deepEqual(submitted,expected);
    assert.equal(writes.length,index);
    const [put,refreshed]=await Promise.all([
      page.waitForResponse(r=>r.url()===base+reviews+'/'+subject && r.request().method()==='PUT'),
      page.waitForResponse(r=>new URL(r.url()).pathname===reviews && r.request().method()==='GET'),
      entry.locator('[data-event-review-save]').click(),
    ]);
    const body=await put.json();
    assert.equal(put.status(),200); assert.equal(refreshed.status(),200);
    assert.equal(writes.length,index+1); assert.equal(put.request(),writes[index]);
    const request=projectedReview(put.request().postDataJSON(),expected);
    assert.deepEqual(request,expected);
    assert(body.persistent===true && body.review.eventId===subject && body.review.role===principal.role &&
      body.review.actor===principal.username && body.review.incidentWorkflow.eventPostPayloadChanged===false &&
      body.review.vlmAction.eventPostPayloadChanged===false);
    const fresh=await item();
    assert.equal(JSON.stringify(fresh.event),protectedEvent);
    const disk=appendedReview(prefix,fs.readFileSync(reviewFile),subject);
    assert.deepEqual(fresh.review,body.review);
    assert.deepEqual(disk,body.review);
    assert.equal(disk.incidentWorkflow.status,disk.incidentStatus);
    const auditAction=actionFor(id);
    const target=id==='UI-037'?incident:'event:'+subject;
    const list=await get(admin,'/ops/api/audit?area=events&action='+auditAction+'&target='+encodeURIComponent(target));
    const audit=unique(list.entries,e=>!old.has(e.id) && e.action===auditAction && e.target===target);
    assert.equal(audit.role,principal.role); assert.equal(audit.actor,principal.username);
    assert.deepEqual(audit.before,previous); assert.deepEqual(audit.after,disk);
    assert.deepEqual(unique(lines('ops_audit'),e=>e.id===audit.id),audit);
    await open();
    const r={id,ordinal:index+1,eventId:disk.eventId,actorSha256:hash(audit.actor),path:new URL(put.url()).pathname,
      method:put.request().method(),status:put.status(),selected,submitted,request,response:projectedReview(body.review,expected),
      fresh:projectedReview(fresh.review,expected),file:projectedReview(disk,expected),reentry:await readAll(expected),
      auditAfter:projectedReview(audit.after,expected),auditTarget:audit.target,auditAction:audit.action,auditIdSha256:hash(String(audit.id)),
      beforeStatus:audit.before.incidentStatus,afterStatus:audit.after.incidentStatus,
      updatedAtMs:disk.updatedAtMs,auditAtMs:audit.after.updatedAtMs};
    if(id==='UI-037') {
      const panel=page.locator('#event-review-audit-list');
      await panel.locator('.audit-source-label').filter({hasText:/서버 감사 로그|Server audit log/i}).waitFor();
      const articles=panel.locator('article.audit-entry').filter({
        has:page.locator('[data-event-semantic-field="action"][data-event-semantic-value="incident-action-update"]'),
      });
      const matches=await articles.evaluateAll((nodes,owner)=>nodes.map(node=>({
        text:node.querySelector('.audit-entry-meta').innerText,
        changes:Array.from(node.querySelectorAll('.audit-diff-grid pre'),p=>JSON.parse(p.textContent)),
      })).filter(row=>row.text.includes(owner.target)&&row.text.includes(owner.actor)),{target,actor:audit.actor});
      const shown=unique(matches,e=>e.changes[1]?.eventId===subject && e.changes[1].updatedAtMs===disk.updatedAtMs);
      // 서버 원본은 위에서 전부 대조했다. 화면의 compactAuditValue가 깊은 필드를 가린다.
      assert.equal(shown.changes.length,2);
      for(const [i,state] of [previous,disk].entries()){
        for(const key of ['eventId','incidentId','incidentStatus','actionTarget','updatedAtMs'])
          assert.equal(shown.changes[i][key],state[key]);
      }
      r.visibleBefore=shown.changes[0].incidentStatus; r.visibleStatus=shown.changes[1].incidentStatus;
    }
    observed.rows.push(r);
    write(path.join(dir,'operator-event-'+index+'.json'),JSON.stringify(r));
    previous=disk;
  }
  const card=page.locator('[data-operator-feature-correction-event="desk-both"]');
  await card.filter({hasText:'owned-correction'}).waitFor();
  observed.summaryLabel=await field('correctedFeatureLabel').inputValue();
  observed.viewerDenied=(await viewer.request.get(base+reviews,{maxRedirects:0})).status();
  observed.finalViewerSha256=await viewerRead();
  observed.after=stores();
  assert.equal(writes.length,steps.length);
  assert.deepEqual(errors,[]); assert.deepEqual(rejected,[]);
  assertOperatorEvents(observed);
  return observed;
}
