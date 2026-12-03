// 파일 용도: 격리한 제품의 채널 저장 단계와 실제 공개 영상, 분석 설정 전달을 검증한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import {checkChannelPreview, roleContext} from './live_browser.mjs';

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
