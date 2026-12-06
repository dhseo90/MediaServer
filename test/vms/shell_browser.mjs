// 파일 용도: 같은 소유 브라우저에서 역할별 탐색·직접 접근·반응형 표시와 키보드 포커스를 측정한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyRecordingUiStaticContract} from '../../scripts/internal/verify_v410_recording_ui_contract.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('shell_cases.json', import.meta.url)));
const nav = 'nav.image-nav-tabs';
const toggle = 'button.vms-nav-toggle';
const opsLinks = ['/ops/home','/ops/dashboard','/ops/recordings','/ops/search','/ops/sources','/ops/rules'];
const clientLinks = ['/client/live','/client/dashboard'];

async function menu(page, expectedLinks, current) {
  const links = await page.locator(nav + ' a[href]').evaluateAll(nodes => nodes.map(a => ({
    path:a.getAttribute('href'), current:a.getAttribute('aria-current'), label:a.textContent.trim(),
  })));
  assert.deepEqual(links.map(link => link.path).sort(), [...expectedLinks].sort(), 'role navigation differs');
  assert.deepEqual(links.filter(link => link.current === 'page').map(link => link.path), current ? [current] : []);
  assert(links.every(link => link.label.length > 0));
  return links;
}

async function follow(page, selector, base, route) {
  const anchor = page.locator(selector);
  assert.equal(await anchor.getAttribute('href'), route);
  await Promise.all([page.waitForURL(base + route), anchor.press('Enter')]);
  await page.locator('header.app-chrome[data-vms-shell]').waitFor();
  return new URL(page.url()).pathname;
}

// 현재 문서가 받은 상태 DTO와 그 문서의 선택기·안내 문구를 대조한다. 검색·재생을 제출하지 않는다.
async function enterWorkspace(page, link, base, workspace) {
  const route = '/ops/' + workspace;
  const [response, visited] = await Promise.all([
    page.waitForResponse(r => r.url() === base + '/ops/api/recordings/status' &&
      r.request().method() === 'GET' && new URL(r.frame().url()).pathname === route),
    follow(page, link, base, route),
  ]);
  assert.equal(response.status(), 200, route + ' camera status');
  const dto = await response.json();
  assert(Array.isArray(dto.channels) && dto.channels.every(camera => typeof camera.channelId === 'string' && camera.channelId));
  const options = dto.channels.map(camera => ({value:camera.channelId, label:
    workspace === 'search' && camera.displayName && camera.displayName !== camera.channelId
      ? camera.displayName + ' · ' + camera.channelId : camera.displayName || camera.channelId}));
  const recordings = workspace === 'recordings';
  const form = recordings ? '#opsRecordingFilterForm' : '#opsSearchForm';
  const select = recordings ? '#opsRecordingChannelFilter' : '#opsSearchChannels';
  const status = recordings ? '#opsRecordingStatusText' : '#opsSearchStatus';
  const panel = page.locator('[data-ops-panel="' + workspace + '"]');
  await panel.locator(form).waitFor();
  assert.equal(await page.locator(recordings ? '#opsSearchForm, #opsVisualForm' : '#opsRecordingFilterForm').count(), 0);
  await page.waitForFunction(({select, options, recordings, status}) => {
    const list = document.querySelector(select);
    if (!list || list.options.length !== options.length ||
      !options.every((camera, i) => list.options[i].value === camera.value && list.options[i].text === camera.label)) return false;
    const text = document.querySelector(status)?.textContent.trim();
    if (recordings) return options.length ? options.every(camera => text?.includes(camera.label + ':')) : text === '조회 가능한 채널이 없습니다.';
    return text === '조건을 선택하고 검색하세요.' && document.querySelector(status)?.dataset.state === 'idle' && Boolean(document.querySelector('#opsSearchStart')?.value) &&
      (!options.length || list.selectedOptions[0]?.value === options[0].value);
  }, {select, options, recordings, status});
  const actual = await page.locator(select).evaluate(list => [...list.options].map(o => ({value:o.value, label:o.text})));
  const readback = {route:visited, form, http:response.status(), channels:options, rendered:actual, prompt:await page.locator(status).innerText()};
  if (recordings) {
    assert.equal(typeof dto.enabled, 'boolean');
    const expectedBadge = dto.enabled ? '녹화 활성' : '녹화 비활성';
    const badge = panel.locator('#opsRecordingStatusBadges').getByText(expectedBadge, {exact:true});
    await badge.waitFor();
    readback.enabled = dto.enabled;
    readback.badge = await badge.innerText();
  }
  return readback;
}

async function navigate(page, base, route) {
  const response = await page.goto(base + route);
  assert.equal(response?.status(), 200, route);
  assert.equal(page.url(), base + route);
  await page.locator('header.app-chrome[data-vms-shell]').waitFor();
  return response;
}

async function openCompactMenu(page) {
  const button = page.locator(toggle);
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator(nav).isVisible(), false);
  await button.press('Enter');
  await page.waitForFunction(() => {
    const navigation = document.querySelector('nav.image-nav-tabs');
    return navigation?.querySelector('[aria-current="page"]') === document.activeElement &&
      document.querySelector('button.vms-nav-toggle')?.getAttribute('aria-expanded') === 'true';
  });
  return page.evaluate(() => document.activeElement.getAttribute('href'));
}

async function measureShell(page, width, language, theme, viewer) {
  await page.setViewportSize({width, height:900});
  const compact = width <= 860;
  const header = page.locator('header.app-chrome[data-vms-shell="' + (compact ? 'compact' : 'wide') + '"]');
  await header.waitFor();
  const languageSelect = header.locator('.language-select');
  await languageSelect.selectOption(language);
  await page.waitForFunction(lang => document.documentElement.lang === lang, language);
  const themeButton = header.locator('#themeToggleBtn');
  if ((await page.locator('html').getAttribute('data-theme')) !== theme) await themeButton.click();
  await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);

  let focused = null, restored = null;
  if (compact) {
    assert.equal(await page.locator(toggle).getAttribute('aria-controls'), await page.locator(nav).getAttribute('id'));
    focused = await openCompactMenu(page);
  } else assert.equal(await page.locator(toggle).isVisible(), false);
  const names = viewer
    ? [language === 'en' ? 'Live' : '라이브', language === 'en' ? 'Dashboard' : '대시보드']
    : [language === 'en' ? 'Recordings' : '녹화·재생', language === 'en' ? 'Search' : '검색'];
  for (const name of names) await header.getByRole('link', {name, exact:true}).waitFor();
  const measurement = await header.evaluate(el => {
    const box = node => {
      const r = node.getBoundingClientRect();
      return {x:r.left, y:r.top, width:r.width, height:r.height, right:r.right};
    };
    const navLinks = [...el.querySelectorAll('nav a[href]')];
    const controls = [...el.querySelectorAll('.app-brand, .account-controls button, .account-controls select, .account-menu form button')];
    return {width:window.innerWidth, theme:document.documentElement.dataset.theme, language:document.documentElement.lang,
      background:getComputedStyle(el).backgroundColor, header:box(el), links:navLinks.map(box), controls:controls.map(box)};
  });
  if (viewer) {
    assert(measurement.links.every(rect => rect.width >= 120 && rect.height >= 44), 'client navigation target size');
    const sticky = await header.evaluate(el => {
      const original = window.scrollY;
      window.scrollTo(0, 220);
      const top = el.getBoundingClientRect().top;
      const position = getComputedStyle(el).position;
      window.scrollTo(0, original);
      return {top, position};
    });
    assert(sticky.position === 'sticky' && Math.abs(sticky.top) <= 1, 'client header must remain at the top');
    measurement.sticky = sticky;
  }
  assert.equal(measurement.width, width);
  assert.equal(measurement.language, language);
  assert.equal(measurement.theme, theme);
  for (const box of [measurement.header, ...measurement.links, ...measurement.controls]) {
    assert(box.width > 0 && box.height > 0 && box.x >= -1 && box.right <= width + 1, 'shell control exceeds viewport ' + width);
  }
  if (compact) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement === document.querySelector('button.vms-nav-toggle') &&
      document.activeElement.getAttribute('aria-expanded') === 'false');
    assert.equal(await page.locator(nav).isVisible(), false);
    restored = await page.evaluate(() => document.activeElement.className);
  }
  let selected = null;
  // 대비되는 두 환경에서는 같은 현재 링크를 Enter로 실행해 새 문서의 응답과 유지된 사용자 설정까지 확인한다.
  if (width === 390 || width === 1600) {
    if (compact) await openCompactMenu(page);
    const current = page.locator(nav + ' a[aria-current="page"]');
    const destination = new URL(await current.getAttribute('href'), page.url()).href;
    const [document] = await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}), current.press('Enter')]);
    assert.equal(document?.url(), destination);
    assert.equal(document.status(), 200);
    await header.waitFor();
    assert.equal(await page.locator('html').getAttribute('data-theme'), theme);
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    selected = {route:new URL(document.url()).pathname, status:document.status()};
  }
  return {...measurement, names, focused, restored, selected};
}

async function direct(session, base, route, status) {
  const response = await session.request.get(base + route, {maxRedirects:0});
  assert.equal(response.url(), base + route);
  assert.equal(response.status(), status, route);
  const location = response.headers().location ?? null;
  assert.equal(location, status === 302 ? '/login' : null);
  return {route,status:response.status(),location};
}

// 녹화 작업공간으로 이동하기 전에 운영 홈 자체의 요약·상태와 폭을 보존한다.
async function measureOperatorHome(page, expected) {
  const viewport = page.viewportSize();
  const links = await menu(page,expected,'/ops/home');
  const home = page.locator('.ops-workspace-home[data-testid="ops-home-page"]');
  // 서버 초기 마크업은 React가 교체한다. 실제 표시된 요약 격자와 두 이동 동작을 함께 본다.
  const grid = home.locator('.vms-summary-grid');
  await grid.waitFor();
  await page.waitForFunction(() => ['homeChannelCount','homeActiveSessions'].every(id =>
    /^\d+$/.test(document.getElementById(id)?.textContent.trim() || '')));
  const sizes = [];
  try {
    for (const width of [320,390,760,1180]) {
      await page.setViewportSize({width,height:900});
      await page.locator('header.app-chrome[data-vms-shell="'+(width<=860?'compact':'wide')+'"]').waitFor();
      const state = await grid.evaluate(async node => {
        await document.fonts.ready;
        const root = document.documentElement;
        const bounds = node.getBoundingClientRect();
        return {viewport:root.clientWidth,documentWidth:root.scrollWidth,left:bounds.left,right:bounds.right,
          gridWidth:node.clientWidth,contentWidth:node.scrollWidth,
          config:document.getElementById('homeChannelCount').innerText.trim(),
          runtime:document.getElementById('homeRuntimeText').innerText.trim(),
          actions:[...node.parentElement.querySelectorAll('.vms-summary-actions a')].map(a => ({
            route:a.pathname,visible:a.checkVisibility({visibilityProperty:true}) && a.getBoundingClientRect().width>0
          }))};
      });
      assert.deepEqual(state.actions,['/ops/dashboard','/ops/events'].map(route => ({route,visible:true})));
      assert(state.config && state.runtime && state.gridWidth>0 && state.left>=0 &&
        state.right<=state.viewport && state.documentWidth<=state.viewport && state.contentWidth<=state.gridWidth,
        'operator home layout '+width+' '+JSON.stringify(state));
      sizes.push({width,...state});
    }
  } finally {
    await page.setViewportSize(viewport);
    await page.locator('header.app-chrome[data-vms-shell="wide"]').waitFor();
  }
  return {links,sizes};
}

export function validateShellCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases, 'registered shell cases differ from their independent fixture');
}

export async function checkShell(browser, handle, feature, isolateContext) {
  const base = handle.runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = JSON.parse(fs.readFileSync(handle.runtime.roleStateMapPath));
  const anonymous = await browser.newContext();
  const results = [];
  try {
    for (const test of cases) {
      const {role, route} = test;
      const viewer = role === 'viewer';
      const expected = viewer ? clientLinks : [...opsLinks, ...(role === 'admin' ? ['/ops/users'] : []), '/client/live'];
      const context = await browser.newContext({storageState:roles[role], viewport:{width:1600,height:900}, colorScheme:'light', serviceWorkers:'block'});
      try {
        const rejected = await isolateContext(context, base);
        const who = await context.request.get(base + '/auth/whoami', {maxRedirects:0});
        assert.equal(who.status(), 200);
        const principal = await who.json();
        assert(principal.authenticated && principal.role === role);
        const page = await context.newPage();
        page.on('pageerror', error => { if (error.stack?.includes('/assets/vms/')) rejected.push(error.name); });
        await navigate(page, base, role === 'operator' ? '/ops/home' : route);
        const visits = [];
        const workspaces = [];
        const home = role === 'operator' ? await measureOperatorHome(page, expected) : null;
        if (role === 'operator') {
          const recording = await enterWorkspace(page, nav + ' a[href="/ops/recordings"]', base, 'recordings');
          visits.push(recording.route);
          workspaces.push(recording);
        }
        const selected = new URL(page.url()).pathname;
        assert.equal(selected, route);
        const links = await menu(page, expected, route);
        const denied = [{...await direct(anonymous, base, route, 302), role:'anonymous'}];
        const boundary = [];
        for (const [width, lang, theme] of [[320,'ko','light'],[390,'en','dark'],[760,'ko','dark'],[1180,'en','light'],[1600,'ko','light']]) {
          boundary.push(await measureShell(page, width, lang, theme, viewer));
        }
        assert.notEqual(boundary[0].background, boundary[1].background, 'theme control did not change shell paint');
        if (role === 'admin') {
          assert.equal(await page.locator(test.control).innerText(), '관리자 클라이언트 미리보기');
          visits.push(await follow(page, test.control, base, '/client/live'));
          assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'true');
          await menu(page, clientLinks, '/client/live');
          visits.push(await follow(page, '.account-menu .account-shortcut', base, '/ops/home'));
        } else if (role === 'operator') {
          denied.push({...await direct(anonymous, base, '/ops/search', 302), role:'anonymous'});
          const search = await enterWorkspace(page, test.control, base, 'search');
          visits.push(search.route);
          workspaces.push(search);
          await menu(page, expected, '/ops/search');
          denied.push({...await direct(context, base, '/ops/users', 403), role});
          const integrator = await browser.newContext({storageState:roles.integrator});
          try {
            const whoami = await integrator.request.get(base + '/auth/whoami', {maxRedirects:0});
            const identity = await whoami.json();
            assert(whoami.status() === 200 && identity.authenticated && identity.role === 'integrator');
            for (const restricted of ['/ops/recordings','/ops/search']) {
              denied.push({...await direct(integrator, base, restricted, 403), role:identity.role});
            }
          } finally { await integrator.close(); }
          const events = await navigate(page, base, '/ops/events');
          assert.equal(verifyRecordingUiStaticContract(await events.text()), 8);
          await page.locator('[data-ops-panel="events"]').waitFor();
          visits.push(new URL(page.url()).pathname);
        } else {
          await page.setViewportSize({width:390,height:900});
          await page.locator('header[data-vms-shell="compact"]').waitFor();
          await openCompactMenu(page);
          visits.push(await follow(page, test.control, base, '/client/dashboard'));
          await menu(page, clientLinks, '/client/dashboard');
          assert.equal(await page.locator('body').getAttribute('data-client-preview'), 'false');
          assert.equal(await page.locator('a[href^="/ops"], a[href^="/lab"], .account-shortcut').count(), 0);
          for (const forbidden of ['/ops/recordings','/ops/search','/ops/events']) denied.push({...await direct(context, base, forbidden, 403), role});
        }
        assert.deepEqual(rejected, []);
        results.push({...test, role:principal.role, route:selected, result:'PASS', oracleSha256:feature.files[test.oracle],
          normal:{links, visits, workspaces,...(home && {home})}, error:denied, boundary});
      } finally { await context.close(); }
    }
  } finally { await anonymous.close(); }
  return results;
}
