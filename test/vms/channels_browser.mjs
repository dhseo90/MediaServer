// 파일 용도: 격리한 제품의 채널 저장 단계와 실제 공개 영상, 분석 설정 전달을 검증한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {checkChannelPreview, eventually, roleContext} from './live_browser.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./channels_cases.json', import.meta.url)));
const file = 'sample_h264_video_only.mp4';
const name = 'Channel registration';
const sources = '/ops/api/sources';
const views = '/ops/api/views';

export function validateChannelCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases);
  assert.equal(cases.length, 1);
  assert.equal(cases[0].id, 'VMS-CHANNELS-REGISTER');
}

async function records(request, base, id, viewId = id) {
  async function matching(path, key, field, value = id) {
    const response = await request.get(base + path, {maxRedirects:0});
    assert.equal(response.status(), 200);
    return (await response.json())[key].filter(record => record[field] === value);
  }
  const inputs = await matching(sources, 'sources', 'sourceId');
  const links = await matching(views, 'views', 'viewId', viewId);
  assert(inputs.length <= 1 && links.length <= 1);
  return {source:inputs[0], view:links[0]};
}

async function progress(page, state) {
  const notice = page.locator('[data-channel-progress][data-state="' + state + '"]');
  try {
    await notice.waitFor();
  } catch (error) {
    const states = await page.locator('[data-channel-progress]').evaluateAll(nodes => nodes.map(node => node.dataset.state));
    console.error('Expected channel state', state, 'observed', states);
    throw error;
  }
  assert((await notice.innerText()).trim(), 'missing visible stage message');
  console.log('Channel state', state);
  return state;
}

async function appearance(page, width, language, theme) {
  await page.setViewportSize({width, height:900});
  const header = page.locator('header.app-chrome[data-vms-shell="' + (width <= 860 ? 'compact' : 'wide') + '"]');
  await header.locator('.language-select').selectOption(language);
  await page.waitForFunction(value => document.documentElement.lang === value, language);
  if (await page.locator('html').getAttribute('data-theme') !== theme) await header.locator('#themeToggleBtn').click();
  await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
}

async function layout(page, control) {
  await control.scrollIntoViewIfNeeded();
  const result = await control.evaluate(element => {
    const root = document.documentElement;
    const box = element.getBoundingClientRect();
    return {language:root.lang, theme:root.dataset.theme, width:innerWidth, overflow:root.scrollWidth - root.clientWidth,
      left:box.left, right:box.right, height:box.height, label:element.innerText.trim()};
  });
  console.log('Channel layout', result);
  assert(result.overflow <= 1 && result.left >= -1 && result.right <= result.width + 1);
  assert(result.height > 0 && result.right > result.left && result.label);
  return result;
}

// 문서 폭만 맞아도 고정 열이 이름을 한 글자 폭으로 밀거나 작업 버튼을 가릴 수 있다.
async function readableRow(page,id) {
  const detail = page.locator('[data-view-channel="' + id + '"]');
  await detail.evaluate(el => el.scrollIntoView({block:'center'}));
  return detail.evaluate(button => {
    const row = button.closest('tr');
    const name = row.querySelector('.channel-name-stack strong');
    const input = row.querySelector('.channel-input-stack');
    const inputBox = input.getBoundingClientRect();
    const cell = input.closest('td').getBoundingClientRect();
    const box = name.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(name);
    const lines = range.getClientRects().length;
    const action = button.getBoundingClientRect();
    const hit = document.elementFromPoint(action.x + action.width/2, action.y + action.height/2);
    const table = row.closest('.table-wrap');
    if (inputBox.width < 80 || inputBox.right > cell.right + 1 || input.scrollWidth > input.clientWidth + 1 ||
        box.width < 100 || lines < 1 || lines > 2 || !button.contains(hit) ||
        table.scrollWidth > table.clientWidth + 1 || action.left < 0 || action.right > innerWidth) {
      throw Error('Channel row unreadable ' + JSON.stringify({width:innerWidth,input:inputBox.width,cell,name:box.width,lines,action,overflow:table.scrollWidth-table.clientWidth}));
    }
    return {inputWidth:inputBox.width,nameWidth:box.width,lines,actionWidth:action.width};
  });
}

async function editorLanguage(page,english) {
  const help = english ? 'Edit the settings, then save.' : '값을 바꾼 뒤 저장합니다.';
  await page.waitForFunction(expected => document.querySelector('#channel-editor-help')?.textContent === expected,help);
  const intro = await page.locator('.channel-editor-intro').innerText();
  assert(english ? intro.includes('External WHEP takes a URL') && !/[가-힣]/.test(intro) : intro.includes('외부 WHEP'));
  assert.equal(await page.locator('#channel-editor-mode').innerText(),english ? 'New channel' : '새 채널');
  assert.equal(await page.locator('#channel-form [name=clientGroups]').getAttribute('placeholder'),
    english ? 'Separate with commas or spaces' : '쉼표 또는 공백으로 구분');
}

// 첫 공개 연결만 서버에 도달하기 전에 차단한다. 제품의 목록 재조회와 독립 API 조회를 따로 센다.
async function register(page, request, base, test, dir) {
  await page.goto(base + test.route);
  await appearance(page, 390, 'en', 'dark');
  await page.locator('#add-channel').click();
  const form = page.locator('#channel-form');
  const save = page.locator(test.control);
  await form.locator('[name=displayName]').fill(name);
  await form.locator('[name=file]').selectOption(file);
  const id = await form.locator('[name=channelId]').inputValue();
  assert.match(id, /^[1-9]\d*$/);
  assert.deepEqual(await records(request, base, id), {source:undefined, view:undefined});
  await editorLanguage(page,true);
  await appearance(page,390,'ko','light');
  await editorLanguage(page,false);
  await appearance(page,390,'en','dark');
  await editorLanguage(page,true);
  assert.equal(await form.locator('[name=displayName]').inputValue(),name);
  const mobile = await layout(page, save);
  const writes = [];
  const reads = new Set();
  let interrupted = false;
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (interrupted && response.request().method() === 'GET' && response.status() === 200 &&
        [sources, views].includes(path)) reads.add(path);
  });
  await page.route(url => url.origin === base && /^\/ops\/api\/(sources|views)(\/[^/]+)?$/.test(url.pathname), async route => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    if (method !== 'GET') writes.push(method + ' ' + path);
    if (!interrupted && path === views && method === 'POST') {
      interrupted = true;
      await route.abort('failed');
    } else await route.continue();
  });
  await form.locator('[name=displayName]').fill('   ');
  await save.click();
  await page.waitForFunction(() => document.querySelector('#channel-validation')?.textContent === 'Enter a channel name.');
  assert.deepEqual(writes, []);
  await form.locator('[name=displayName]').fill(name);
  await save.focus();
  await save.press('Enter');
  const partial = await progress(page, 'partial');
  assert.deepEqual(await page.locator('[data-channel-progress] li strong').allTextContents(), ['Verified', 'Unverified']);
  assert.equal(await page.locator('[data-channel-watch]').count(), 0);
  assert.deepEqual(writes, ['POST ' + sources, 'POST ' + views]);
  assert.deepEqual(reads, new Set([sources, views]));
  const first = await records(request, base, id);
  assert(first.source?.enabled && first.source.file === file && first.source.displayName === name);
  assert.equal(first.view, undefined);
  assert.equal(await form.locator('[name=displayName]').inputValue(), name);
  assert.equal(await form.locator('[name=channelId]').inputValue(), id);
  const retry = await layout(page, save);
  await page.screenshot({path:path.join(dir,'channel-partial.png')});
  reads.clear();
  // 같은 이벤트 루프 안에서 두 번 제출해 느린 요청 중에도 중복 쓰기를 막는지 확인한다.
  await save.evaluate(button => { button.click(); button.click(); });
  const confirmed = await progress(page, 'confirmed');
  assert.deepEqual(await page.locator('[data-channel-progress] li strong').allTextContents(), ['Verified', 'Verified']);
  assert.deepEqual(writes, ['POST ' + sources, 'POST ' + views, 'POST ' + views]);
  assert.deepEqual(reads, new Set([sources, views]));
  const saved = await records(request, base, id);
  assert.deepEqual(saved.source, first.source);
  assert(saved.view?.enabled && saved.view.sourceId === id && saved.view.displayName === name);
  assert(saved.view.allowedOverlayModes.includes('va-overlay'));
  return {id, writes, partial, confirmed, revision:saved.source.recording.revision, mobile, retry};
}

async function analysis(page, base, id) {
  await page.goto(base + '/ops/sources#channel=' + id);
  const link = page.locator('[data-channel-analysis]');
  const desktop = await layout(page, link);
  await link.click();
  await page.waitForURL(base + '/ops/rules#channel=' + id);
  const target = page.locator('[data-rules-channel="' + id + '"]');
  await target.waitFor();
  assert((await target.innerText()).includes(name));
  const create = page.locator('#opsCreateVaRuleBtn');
  const ready = await create.getAttribute('aria-disabled');
  assert(['true', 'false'].includes(ready));
  let selected = null;
  if (ready === 'false') {
    await create.click();
    const select = page.locator('#opsVaRuleChannelSelect');
    await select.waitFor();
    selected = await select.inputValue();
    assert.equal(selected, id);
  } else {
    assert((await create.getAttribute('data-block-reason'))?.trim());
    await create.click();
    assert.equal(await page.locator('#opsVaRuleChannelSelect').isVisible(), false);
  }
  return {target:id, ready:ready === 'false', selected, desktop};
}

// 별도 ID와 숨은 정책을 가진 비활성 입력이다. 실제 저장이 끝난 마지막 응답만 버린다.
async function distinctView(page, observer, base, previous) {
  const id = String(Number(previous) + 1);
  const viewId = String(Number(previous) + 2);
  const input = {sourceId:id,displayName:'Input',kind:'webrtc',webrtcSourceId:'offline-' + id,
    tags:['local'],ownerGroup:'owner',group:'wing',enabled:false,
    recording:{enabled:false,continuousMaxBytes:0,continuousMaxAgeMs:1234567,eventMaxBytes:120,eventMaxAgeMs:0,revision:3}};
  const link = {sourceId:id,viewId,displayName:'Separate view',enabled:true,allowedOverlayModes:['raw'],
    showEvents:false,showDashboard:false,showMetadataSummary:false,maxTiles:2,clientGroups:['North Wing','Dock, West']};
  for (const [endpoint,data] of [[sources,input],[views,link]]) {
    assert.equal((await observer.post(base + endpoint,{data,maxRedirects:0})).status(),201);
  }
  const before = await records(observer,base,id,viewId);
  const writes = [];
  await page.route(base + '/ops/api/source-registry/onboarding-quality', route => route.abort('failed'), {times:1});
  await page.route(url => url.origin === base && /^\/ops\/api\/(sources|views)(\/[^/]+)?$/.test(url.pathname),async route => {
    const request = route.request();
    if (request.method() === 'GET') return route.continue();
    const pathname = new URL(request.url()).pathname;
    writes.push(request.method() + ' ' + pathname);
    if (pathname !== views + '/' + viewId) return route.continue();
    const response = await route.fetch({maxRedirects:0});
    assert.equal(response.status(),200);
    await route.abort('failed');
  });
  await page.goto(base + '/ops/sources#channel=' + id);
  await page.locator('#channel-edit-selected').click();
  const displayName = '새 채널';
  await page.locator('#channel-form [name=displayName]').fill(displayName);
  await page.locator('#channel-save-selected').click();
  await progress(page,'confirmed');
  assert.deepEqual(writes,['PUT ' + sources + '/' + id,'PUT ' + views + '/' + viewId]);
  const after = await records(observer,base,id,viewId);
  assert.deepEqual(after.source,{...before.source,recording:{...before.source.recording,revision:before.source.recording.revision + 1}});
  assert.deepEqual(after.view,{...before.view,displayName});
  // 실제 저장한 이름이 번역 사전의 편집기 문구와 같아도 원문을 보존한다.
  for (const language of ['en','ko','en']) {
    await appearance(page,1180,language,'light');
    const title = page.locator('#channel-editor-title');
    await page.waitForFunction(expected => document.querySelector('#channel-editor-title')?.textContent === expected,
      (language === 'en' ? 'Channel ' : '채널 ') + id);
    assert(await title.isVisible());
    const row = page.locator('tr').filter({has:page.locator('[data-view-channel="' + id + '"]')});
    assert.equal(await row.locator('.channel-name-stack strong').innerText(),displayName);
    assert.equal(await page.locator('#channel-form [name=displayName]').inputValue(),displayName);
  }
  assert.equal((await records(observer,base,id)).view,undefined);
  assert.equal(await page.locator('[data-channel-watch]').count(),0);
  return {id,viewId,writes,enabled:[after.source.enabled,after.view.enabled],maxTiles:after.view.maxTiles};
}

async function conflictingEdit(page, observer, base, id, writes) {
  await page.goto(base + '/ops/sources#channel=' + id);
  await page.locator('#channel-edit-selected').click();
  await page.waitForFunction(file => document.querySelector('#channel-file-select')?.value === file, file);
  await page.locator('#channel-form [name=displayName]').fill('Concurrent change');
  const before = await records(observer, base, id);
  const count = writes.length;
  const save = page.locator('#channel-save-selected');
  await page.route(base + views, route => route.abort('failed'), {times:1});
  await save.click();
  const unknown = await progress(page, 'unknown');
  assert.equal(writes.length, count);
  assert.deepEqual(await records(observer, base, id), before);
  const policy = {...before.view, maxTiles:3, showEvents:false};
  const changed = await observer.put(base + views + '/' + id, {data:policy, maxRedirects:0});
  assert.equal(changed.status(), 200);
  await save.click();
  const conflict = await progress(page, 'conflict');
  assert.equal(writes.length, count);
  assert.deepEqual(await records(observer, base, id), {source:before.source, view:policy});
  return {unknown, conflict, writes:writes.length - count, maxTiles:policy.maxTiles, showEvents:policy.showEvents};
}

async function revoked(page, observer, base, id, writes) {
  // 충돌한 초안을 폐기하고 저장된 정책을 새 편집의 기준으로 삼는다.
  await page.reload();
  await page.locator('#channel-edit-selected').click();
  await page.waitForFunction(file => document.querySelector('#channel-file-select')?.value === file, file);
  await page.locator('#channel-form [name=displayName]').fill('Expired change');
  const before = await records(observer, base, id);
  const count = writes.length;
  const logout = await page.context().request.post(base + '/logout', {maxRedirects:0});
  assert.equal(logout.headers().location, '/login');
  assert.equal((await page.context().request.get(base + '/auth/whoami', {maxRedirects:0})).status(), 401);
  await page.locator('#channel-save-selected').click();
  const state = await progress(page, 'denied');
  assert.equal(writes.length, count);
  assert.deepEqual(await records(observer, base, id), before);
  return {state, writes:writes.length - count};
}

export async function checkChannels(browser, {runtime}, feature, isolateContext, localIcePort, dir) {
  const [test] = cases;
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const admin = await roleContext(browser, runtime, test.role, isolateContext);
  try {
    const operator = await roleContext(browser, runtime, 'operator', isolateContext);
    try {
      const page = await admin.context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.name));
      const observer = operator.context.request;
      const registration = await register(page, observer, base, test, dir);
      const {id, writes, partial, confirmed, revision, mobile, retry} = registration;
      const attempts = [...writes];
      await appearance(page, 1600, 'ko', 'light');
      await page.goto(base + test.route + '#channel=' + id);
      await page.reload();
      const bytes = fs.readFileSync(new URL('../../video/' + file, import.meta.url));
      const camera = {view:id, file, bytes:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex')};
      const widths = [];
      for (const width of [320,760,1040,1041,1180,1600]) {
        await appearance(page,width,'ko','light');
        await page.locator('[data-channel-watch]').waitFor();
        const row = await readableRow(page,id);
        await page.screenshot({path:path.join(dir,'channel-list-' + width + '.png')});
        const watch = page.locator('[data-channel-watch]');
        await watch.evaluate(el => el.scrollIntoView({block:'center'}));
        await watch.focus();
        assert(await watch.evaluate(el => {
          const box = el.getBoundingClientRect();
          return el === document.activeElement && el.contains(document.elementFromPoint(box.x + box.width/2, box.y + box.height/2));
        }));
        widths.push({...await layout(page,watch),row});
        await page.screenshot({path:path.join(dir,'channel-' + width + '.png')});
      }
      const preview = await checkChannelPreview(page, runtime, localIcePort, admin.blocked, camera, page.locator('[data-channel-watch]'));
      const rules = await analysis(page, base, id);
      const conflict = await conflictingEdit(page, observer, base, id, writes);
      const other = await admin.context.newPage();
      const distinct = await distinctView(other,observer,base,id);
      await other.close();
      const denied = await revoked(page, observer, base, id, writes);
      assert.deepEqual(errors, []);
      assert.deepEqual(admin.blocked, []);
      assert.deepEqual(operator.blocked, []);
      return [{...test, result:'PASS', oracleSha256:feature.files[test.oracle],
        normal:{id, confirmed, revision, preview, rules}, error:{partial, attempts, conflict, denied}, boundary:{mobile, retry, widths, distinct}}];
    } catch (error) {
      const active = admin.context.pages().at(-1);
      if (active) {
        await active.screenshot({path:path.join(dir,'channel-failure.png'),timeout:1500}).catch(() => {});
        console.error('Channel failure', new URL(active.url()).pathname, await active.locator('[data-channel-progress]').allTextContents().catch(() => []));
      }
      throw error;
    } finally { await operator.context.close(); }
  } finally { await admin.context.close(); }
}

const operatorChannelNames = ['U7 operator channel', 'U7 operator channel edited'];
const operatorChannelFile = 'sample_h264.mp4';
const operatorDistinctChannel = {sourceId:'9701',viewId:'9702',
  sourceName:'U7 separate input',viewName:'U7 separate view',editedName:'U7 separate view edited'};
const digest = value => createHash('sha256').update(value).digest('hex');

export async function operatorIdentity(request, base, scope) {
  const response = await request.get(base + '/auth/whoami', {maxRedirects:0});
  assert.equal(response.status(), 200);
  const principal = await response.json();
  assert(principal.authenticated === true && principal.role === 'operator' && principal.scopes.includes(scope));
  assert(typeof principal.username === 'string' && principal.username);
  return {username:principal.username, role:principal.role, scope, actorSha256:digest(principal.username)};
}

// Keep the original browser request paired with its response. The caller projects only fixture fields.
export function operatorWriteTraffic(page, base, matches) {
  const pending = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === base && !['GET','HEAD','OPTIONS'].includes(request.method()) && matches(url.pathname)) {
      pending.push({request, path:url.pathname, method:request.method()});
    }
  });
  return {
    count:() => pending.length,
    async read(start, expected, project) {
      const rows = pending.slice(start);
      assert.equal(rows.length, expected.length, 'unexpected browser writes');
      return Promise.all(rows.map(async ({request, path, method}, index) => {
        const [expectedMethod, expectedPath, expectedStatus] = expected[index];
        assert.deepEqual([method,path], [expectedMethod,expectedPath]);
        const response = await request.response();
        assert(response && !response.fromServiceWorker());
        assert.equal(response.status(), expectedStatus);
        const bytes = await response.body();
        const submitted = request.postDataJSON();
        return {method,path,status:response.status(),responseSha256:digest(bytes),
          ...project(submitted,JSON.parse(bytes.toString('utf8')),index)};
      }));
    },
  };
}

export async function operatorAudit(request, base, principal, area, action, target, before, after, project) {
  const query = new URLSearchParams({area,action,target,limit:'25'});
  return eventually(async () => {
    const response = await request.get(base + '/ops/api/audit?' + query, {maxRedirects:0});
    assert.equal(response.status(),200);
    const body = await response.body();
    const matches = JSON.parse(body.toString('utf8')).entries.filter(
      row => row.area === area && row.action === action && row.target === target);
    if (!matches.length) return null;
    assert.equal(matches.length,1, 'audit target/action is not unique');
    const entry = matches[0];
    assert.equal(entry.role,'operator');
    assert.equal(entry.actor,principal.username);
    const observedBefore = project(entry.before);
    const observedAfter = project(entry.after);
    assert.deepEqual(observedBefore,before);
    assert.deepEqual(observedAfter,after);
    assert(typeof entry.id === 'string' && entry.id);
    return {id:entry.id,role:entry.role,actorSha256:digest(entry.actor),area,action,target,
      before:observedBefore,after:observedAfter,responseSha256:digest(body)};
  }, 'server audit entry missing for ' + target + ' ' + action);
}

function channelProjection(row, kind, withFile = true) {
  assert(row && typeof row === 'object');
  const result = {sourceId:row.sourceId, displayName:row.displayName, enabled:row.enabled};
  if (kind === 'view') result.viewId = row.viewId;
  else if (withFile) result.file = row.file;
  return result;
}

function channelPair(pair, withFile = true) {
  if (pair === null) return null;
  return {source:channelProjection(pair.source,'source',withFile),view:channelProjection(pair.view,'view',withFile)};
}

function expectedChannelPair(id, displayName, enabled, withFile = true) {
  const source = {sourceId:id, displayName, enabled};
  return {source:{...source,...(withFile ? {file:operatorChannelFile} : {})},view:{...source,viewId:id}};
}

function distinctChannelPair(pair) {
  return channelPair(pair,false);
}

function assertOperatorDistinct(value, actorSha256) {
  const {sourceId,viewId,sourceName,viewName,editedName} = operatorDistinctChannel;
  const {input,before,requests,readback,audit,cleanup} = value;
  assert.deepEqual(input,{sourceId,viewId,displayName:editedName});
  const source = {sourceId,displayName:sourceName,enabled:false};
  const view = {sourceId,viewId,displayName:viewName,enabled:true};
  assert.deepEqual(before,{source,view});
  assert.deepEqual(readback,{source,view:{...view,displayName:editedName}});
  assert.equal(requests.length,2);
  for (const [index,kind] of ['source','view'].entries()) {
    const request = requests[index];
    assert.deepEqual([request.method,request.path,request.status],
      ['PUT','/ops/api/' + kind + 's/' + (kind === 'source' ? sourceId : viewId),200]);
    assert.deepEqual(request.submitted,readback[kind]);
    assert.deepEqual(request.returned,readback[kind]);
    assert.match(request.responseSha256,/^[a-f0-9]{64}$/);
  }
  assert.deepEqual([audit.area,audit.action,audit.target,audit.role,audit.actorSha256],
    ['channels','update','channel:' + sourceId,'operator',actorSha256]);
  assert.deepEqual(audit.before,before);
  assert.deepEqual(audit.after,readback);
  assert(typeof audit.id === 'string' && audit.id);
  assert.match(audit.responseSha256,/^[a-f0-9]{64}$/);
  assert.deepEqual(cleanup,{status:200,source,view:{...readback.view,enabled:false}});
}

async function operatorDistinct(page,request,base,traffic,identity) {
  const {sourceId,viewId,sourceName,viewName,editedName} = operatorDistinctChannel;
  const ownedSource = {sourceId,displayName:sourceName,kind:'webrtc',webrtcSourceId:'u7-operator-distinct-' + sourceId,enabled:false,
    recording:{enabled:false,continuousMaxBytes:0,continuousMaxAgeMs:1234567,eventMaxBytes:120,eventMaxAgeMs:0,revision:3}};
  const ownedView = {sourceId,viewId,displayName:viewName,enabled:true,allowedOverlayModes:['raw'],
    showEvents:false,showDashboard:false,showMetadataSummary:false,maxTiles:2,clientGroups:['North Wing','Dock, West']};
  assert.deepEqual(await records(request,base,sourceId,viewId),{source:undefined,view:undefined});
  assert.deepEqual(await records(request,base,viewId,sourceId),{source:undefined,view:undefined});
  const failures = [];
  let observation, cleanup, viewAttempted = false;
  try {
    assert.equal((await request.post(base + sources,{data:ownedSource,maxRedirects:0})).status(),201);
    viewAttempted = true;
    assert.equal((await request.post(base + views,{data:ownedView,maxRedirects:0})).status(),201);
    const initial = await records(request,base,sourceId,viewId);
    const before = distinctChannelPair(initial);
    const from = traffic.count();
    await page.goto(base + '/ops/sources');
    await page.locator('[data-view-channel="' + sourceId + '"]').click();
    await page.locator('#channel-edit-selected').click();
    const editor = page.locator('#channel-form');
    const nameInput = editor.locator('[name=displayName]');
    assert.equal(await nameInput.inputValue(),viewName);
    await nameInput.fill(editedName);
    const input = {sourceId:await editor.locator('[name=channelId]').inputValue(),viewId,displayName:await nameInput.inputValue()};
    assert.deepEqual(input,{sourceId,viewId,displayName:editedName});
    await page.locator('#channel-save-selected').click();
    await progress(page,'confirmed');
    const requests = await traffic.read(from,[['PUT',sources + '/' + sourceId,200],['PUT',views + '/' + viewId,200]],
      (submitted,response,index) => {
        assert.equal(response.ok,true);
        const kind = index ? 'view' : 'source';
        return {submitted:channelProjection(submitted,kind,false),returned:channelProjection(response[kind],kind,false)};
      });
    const updated = await records(request,base,sourceId,viewId);
    assert.deepEqual(updated.source,{...initial.source,recording:{...initial.source.recording,revision:initial.source.recording.revision+1}});
    assert.deepEqual(updated.view,{...initial.view,displayName:editedName});
    assert.deepEqual(await records(request,base,viewId,sourceId),{source:undefined,view:undefined});
    const readback = distinctChannelPair(updated);
    const audit = await operatorAudit(request,base,identity,'channels','update','channel:' + sourceId,before,readback,distinctChannelPair);
    observation = {input,before,requests,readback,audit};
  } catch (error) { failures.push(error); }
  finally {
    try {
      const previous = await records(request,base,sourceId,viewId);
      if (viewAttempted && previous.view?.enabled === true) {
        assert.equal(previous.view.sourceId,sourceId);
        assert([viewName,editedName].includes(previous.view.displayName));
        const response = await request.delete(base + views + '/' + viewId,{maxRedirects:0});
        assert.equal(response.status(),200);
        cleanup = {status:response.status(),...distinctChannelPair(await records(request,base,sourceId,viewId))};
        assert.equal(cleanup.view.enabled,false);
      }
      if (previous.source) {
        assert.equal(previous.source.enabled,false);
        assert.equal(previous.source.displayName,sourceName);
      }
    } catch (error) { failures.push(error); }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures,'Operator distinct channel operation and cleanup');
  return {...observation,cleanup};
}

export function assertOperatorChannels(value) {
  const {id, role, scope, actorSha256, route, validation, phases, cancellation, distinct, protectedBefore, protectedAfter} = value;
  assert.equal(role,'operator');
  assert.equal(scope,'source:write');
  assert.equal(route,'/ops/sources');
  assert.match(actorSha256,/^[a-f0-9]{64}$/);
  assert.match(id,/^[1-9]\d*$/);
  assert.match(protectedBefore,/^[a-f0-9]{64}$/);
  assert.equal(protectedBefore,protectedAfter);
  assert.deepEqual(validation,{blank:'   ',feedback:'Enter a channel name.',writes:0,source:null,view:null});
  assert.deepEqual(cancellation,{writes:0,readback:expectedChannelPair(id,operatorChannelNames[1],true)});
  assert.deepEqual(phases.map(phase => phase.action),['create','update','delete']);
  const auditIds = new Set();
  for (const [index,{action, input, requests, readback, audit}] of phases.entries()) {
    const displayName = operatorChannelNames[index === 0 ? 0 : 1];
    const enabled = action !== 'delete';
    const expected = expectedChannelPair(id,displayName,enabled);
    const method = ['POST','PUT','DELETE'][index];
    assert.deepEqual(input,enabled ? {id,displayName,file:operatorChannelFile} : {id,confirmationWrites:0});
    assert.deepEqual(readback,expected);
    const orderedKinds = enabled ? ['source','view'] : ['view','source'];
    assert.equal(requests.length,orderedKinds.length);
    for (const [offset,kind] of orderedKinds.entries()) {
      const request = requests[offset];
      assert.equal(request.path,'/ops/api/' + kind + 's' + (method === 'POST' ? '' : '/' + id));
      assert.equal(request.method,method);
      assert.equal(request.status,method === 'POST' ? 201 : 200);
      assert.deepEqual(request.submitted,enabled ? expected[kind] : null);
      assert.deepEqual(request.returned,expected[kind]);
      assert.match(request.responseSha256,/^[a-f0-9]{64}$/);
    }
    assert.equal(audit.area,'channels');
    assert.equal(audit.action,action);
    assert.equal(audit.target,'channel:' + id);
    assert.equal(audit.role,role);
    assert.equal(audit.actorSha256,actorSha256);
    assert.match(audit.responseSha256,/^[a-f0-9]{64}$/);
    assert.equal(typeof audit.id,'string');
    assert(audit.id && !auditIds.has(audit.id));
    auditIds.add(audit.id);
    assert.deepEqual(audit.before,index ? expectedChannelPair(id,operatorChannelNames[index-1],true,false) : null);
    assert.deepEqual(audit.after,enabled ? expectedChannelPair(id,displayName,true,false) : null);
  }
  assert.notEqual(id,operatorDistinctChannel.sourceId);
  assert.notEqual(id,operatorDistinctChannel.viewId);
  assertOperatorDistinct(distinct,actorSha256);
  assert(!auditIds.has(distinct.audit.id));
  return value;
}

export async function clickRowAction(page,button) {
  const menu=page.locator('details[data-testid="ops-context-actions"]').filter({has:button});
  await menu.waitFor({state:'attached'});
  if(!await menu.evaluate(el=>el.open))await menu.locator(':scope > summary').click();
  await button.click();
}

export async function checkOperatorChannels(browser, {runtime}, feature, isolateContext, localIcePort, dir) {
  const base = runtime.httpBase;
  const {context,blocked} = await roleContext(browser,runtime,'operator',isolateContext);
  const request = context.request;
  let id, result, owned = false;
  const failures = [];
  const protectedHash = async () => {
    const rows = [];
    for (const [route,key,idKey] of [[sources,'sources','sourceId'],[views,'views','viewId']]) {
      const response = await request.get(base + route,{maxRedirects:0});
      assert.equal(response.status(),200);
      rows.push((await response.json())[key].filter(row =>
        row[idKey] !== id && row[idKey] !== operatorDistinctChannel[idKey]));
    }
    return digest(JSON.stringify(rows));
  };
  try {
    const identity = await operatorIdentity(request,base,'source:write');
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.name));
    const traffic = operatorWriteTraffic(page,base,pathname => /^\/ops\/api\/(?:sources|views|onvif\/channels)(?:\/|$)/.test(pathname));
    const route = '/ops/sources';
    assert.equal((await page.goto(base + route)).status(),200);
    await appearance(page,1180,'en','light');
    await page.locator('[data-testid="ops-sources-page"]').waitFor();
    assert.equal(traffic.count(),0);
    const add = page.locator('#add-channel');
    await add.click();
    const form = page.locator('#channel-form');
    const idInput = form.locator('[name=channelId]');
    const nameInput = form.locator('[name=displayName]');
    const fileInput = form.locator('[name=file]');
    const save = page.locator('#channel-save-selected');
    await nameInput.waitFor();
    id = await idInput.inputValue();
    assert.match(id,/^[1-9]\d*$/);
    assert.deepEqual(await records(request,base,id),{source:undefined,view:undefined});
    const protectedBefore = await protectedHash();
    assert.deepEqual(await fileInput.selectOption(operatorChannelFile),[operatorChannelFile]);
    await nameInput.fill('   ');
    await save.click();
    const error = page.locator('#channel-validation').filter({hasText:'Enter a channel name.'});
    await error.waitFor();
    const validation = {blank:await nameInput.inputValue(),feedback:(await error.innerText()).trim(),
      writes:traffic.count(),...channelPairForAbsent(await records(request,base,id))};
    const phases = [];
    const savedAction = async action => {
      const index = phases.length;
      const deleting = action === 'delete';
      const target = 'channel:' + id;
      const update = action === 'update';
      const from = traffic.count();
      const method = deleting ? 'DELETE' : update ? 'PUT' : 'POST';
      const suffix = update || deleting ? '/' + id : '';
      const kinds = deleting ? ['view','source'] : ['source','view'];
      const before = index ? expectedChannelPair(id,operatorChannelNames[index-1],true,false) : null;
      const after = deleting ? null : expectedChannelPair(id,operatorChannelNames[index],true,false);
      let input;
      if (deleting) {
        const button = page.locator('[data-delete-channel="' + id + '"]');
        await clickRowAction(page,button);
        await page.locator('#status').filter({hasText:'#' + id}).waitFor();
        assert.deepEqual(channelPair(await records(request,base,id)),phases[1].readback);
        input = {id,confirmationWrites:traffic.count()-from};
        assert.equal(input.confirmationWrites,0);
        await clickRowAction(page,button);
      } else {
        await nameInput.fill(operatorChannelNames[index]);
        input = {id:await idInput.inputValue(),displayName:await nameInput.inputValue(),file:await fileInput.inputValue()};
        assert.deepEqual(input,{id,displayName:operatorChannelNames[index],file:operatorChannelFile});
        owned = true;
        await save.click();
      }
      if (deleting) {
        await page.locator('#status').filter({hasText:/채널 삭제 완료|Channel disabled/}).waitFor();
        await page.locator('#channel-detail-panel').waitFor({state:'hidden'});
      } else await progress(page,'confirmed');
      const requests = await traffic.read(from,kinds.map(kind => [method,'/ops/api/' + kind + 's' + suffix,method === 'POST' ? 201 : 200]),
        (submitted,response,offset) => {
          assert.equal(response.ok,true);
          const kind = kinds[offset];
          if (deleting) assert.equal(submitted,null);
          return {submitted:deleting ? null : channelProjection(submitted,kind),
            returned:channelProjection(response[kind],kind)};
        });
      const readback = channelPair(await records(request,base,id));
      const audit = await operatorAudit(request,base,identity,'channels',action,target,before,after,row => channelPair(row,false));
      phases.push({action,input,requests,readback,audit});
    };
    await savedAction('create');
    await page.goto(base + route + '#channel=' + id);
    await page.locator('#channel-edit-selected').click();
    assert.equal(await nameInput.inputValue(),operatorChannelNames[0]);
    await savedAction('update');
    await page.goto(base + route);
    const button = page.locator('[data-delete-channel="' + id + '"]');
    const beforeCancel = traffic.count();
    await clickRowAction(page,button);
    await page.locator('#status').filter({hasText:'#' + id}).waitFor();
    await page.reload();
    await button.waitFor({state:'attached'});
    const cancellation = {writes:traffic.count()-beforeCancel,readback:channelPair(await records(request,base,id))};
    assert.deepEqual(cancellation,{writes:0,readback:phases[1].readback});
    await savedAction('delete');
    const distinct = await operatorDistinct(page,request,base,traffic,identity);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    result = assertOperatorChannels({id,role:identity.role,scope:identity.scope,actorSha256:identity.actorSha256,route,
      validation,phases,cancellation,distinct,protectedBefore,protectedAfter:await protectedHash()});
  } catch (error) {
    failures.push(error);
  } finally {
    if (owned && !result) {
      try {
        const remaining = await records(request,base,id);
        for (const [route, record] of [[views,remaining.view],[sources,remaining.source]]) {
          if (record?.enabled !== false && record) {
            assert.equal(record.sourceId,id);
            assert(operatorChannelNames.includes(record.displayName));
            const response = await request.delete(base + route + '/' + id,{maxRedirects:0});
            assert.equal(response.status(),200);
          }
        }
        const returned = await records(request,base,id);
        assert([returned.source,returned.view].every(row => !row || row.enabled === false));
      } catch (error) { failures.push(error); }
    }
    try { await context.close(); } catch (error) { failures.push(error); }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures,'Operator channel operation and cleanup');
  return result;
}

function channelPairForAbsent(pair) {
  assert.deepEqual(pair,{source:undefined,view:undefined});
  return {source:null,view:null};
}
