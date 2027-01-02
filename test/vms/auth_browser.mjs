// 파일 용도: 소유 서버의 인증 폼을 브라우저로 제출하고 발급·거부·세션 폐기·복귀를 제품 응답에서 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('auth_cases.json', import.meta.url)));
const [setup, login, invite, requestAccess, passwordChange, denied] = cases;
const message = '[data-testid="auth-message"]';

export function validateAuthCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases, 'registered auth cases differ from their independent fixture');
}

async function goto(page, base, route, status = 200) {
  const response = await page.goto(base + route, {waitUntil:'domcontentloaded'});
  assert.equal(response?.status(), status, route);
  assert.equal(page.url(), base + route, route + ' unexpected landing');
  return response.status();
}

async function fields(page, values) {
  for (const [name, value] of Object.entries(values)) {
    // Playwright의 기본 fill 오류에는 입력값이 들어갈 수 있다.
    try { await page.locator('.auth-card [name="' + name + '"]').fill(value); }
    catch { throw new Error('auth form input unavailable: ' + name); }
  }
}

async function submit(page, base, test, values, status, landing = test.route) {
  await fields(page, values);
  const ajax = test === requestAccess;
  const endpoint = ajax ? '/client/api/access-requests' : test.route;
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === base + endpoint && r.request().method() === 'POST'),
    ajax ? Promise.resolve() : page.waitForEvent('domcontentloaded'),
    page.locator(test.control).click(),
  ]);
  assert.equal(response.status(), status, test.id + ' POST');
  // 같은 상태의 출처 거부 응답과 제품 오류를 구별하고 쿼리·제출값을 기록하지 않는다.
  const request = response.request();
  assert(await request.headerValue('origin') === base, test.id + ' POST origin');
  const referer = await request.headerValue('referer');
  assert(referer === null || referer === base + '/', test.id + ' POST referrer contains more than its origin');
  if (ajax) {
    assert.match(await response.headerValue('content-type') || '', /^application\/json\b/i, test.id + ' access request response');
  } else if (status >= 400) {
    assert.match(await response.headerValue('content-type') || '', /^text\/html\b/i, test.id + ' error document');
    assert.equal(await page.locator(message + '[role="alert"]').count(), 1, test.id + ' error form feedback');
  }
  assert.equal(page.url(), base + landing, test.id + ' landing');
  if (status === 302) assert.equal(await response.headerValue('location'), landing);
  return response;
}

async function feedback(page, role, expected) {
  const selector = message + '[role="' + role + '"]';
  await page.waitForFunction(s => {
    const node = document.querySelector(s);
    return node && node === document.activeElement && !node.hidden && node.innerText.trim();
  }, selector);
  const node = page.locator(selector);
  // 오류에 입력한 값이 섞여도 영수증이나 실패 로그로 복사하지 않는다.
  const matched = (await node.innerText()).match(expected);
  assert(matched, 'auth feedback did not describe the submitted result');
  return {role:await node.getAttribute('role'), focused:await node.evaluate(n => n === document.activeElement), text:matched[0]};
}

async function who(context, base, expectedRole = '', username = '', setupRequired = false) {
  const response = await context.request.get(base + '/auth/whoami', {maxRedirects:0});
  assert.equal(response.status(), (expectedRole || setupRequired) ? 200 : 401);
  const body = await response.json();
  assert.equal(body.authenticated, Boolean(expectedRole));
  assert.equal(body.role, expectedRole);
  assert.equal(body.username, username);
  assert.equal(body.setupRequired, setupRequired);
  assert(Array.isArray(body.scopes));
  if (!expectedRole) assert.deepEqual(body.scopes, []);
  return {status:response.status(), authenticated:body.authenticated, role:body.role, setupRequired:body.setupRequired,
    scopeCount:body.scopes.length, passwordChangeRequired:body.passwordChangeRequired};
}

// 화면을 기록하기 전에 폼 비밀값과 카메라 자료가 없는지 검사한다.
export function publicAuth(text){
  assert(!/kr-privacy|strict 정책|username은|username을|UI Fulltest|rtsp:|카메라 \d|\d+ cameras?|sample_h264/i.test(text),'private or internal auth material');
}

async function inspect(page,name){
  if(!process.env.W9_OUTPUT)return;
  assert(!new URL(page.url()).search);
  const {frames}=await import('./workspace_frames.mjs');
  await frames(page,name,async(lang,width)=>{
    publicAuth(await page.locator('body').innerText());
    assert.equal(await page.locator('img,video,canvas,[data-view-id],[data-source-url]').count(),0);
    assert.equal(await page.locator('input[type=password],[name=setupCode],[name=token]').evaluateAll(ns=>ns.some(n=>n.value.length)),false);
    assert.equal(await page.locator('.auth-wordmark').isVisible(),width>760);
    if(width>760){
      assert.equal(await page.locator('.auth-wordmark').innerText(),'Media Server');
      const mark=await page.locator('.auth-wordmark svg').evaluate(n=>getComputedStyle(n).color!==getComputedStyle(n).backgroundColor);
      assert(mark);
      if(name==='login'){
        const form=await page.locator('main form').boundingBox();
        assert(form.x>width-460&&form.y>150&&form.y+form.height<750);
      }
    }
    if(name==='error')assert.equal(await page.locator('main [role=alert]').count(),1);
    if(name==='request')assert.match(await page.locator('main').innerText(),lang==='ko'?/모르면 비워/:/leave .*blank/i);
  });
}

async function layout(page, width) {
  await page.setViewportSize({width, height:900});
  const sizes = await page.locator('main.auth-card').evaluate(card => ({
    viewport:window.innerWidth, documentWidth:document.documentElement.scrollWidth,
    controls:[card, ...card.querySelectorAll('input, textarea, button, a[href]')].filter(n => n.getClientRects().length)
      .map(n => { const r = n.getBoundingClientRect(); return {left:r.left, right:r.right, width:r.width}; }),
  }));
  assert.equal(sizes.viewport, width);
  assert(sizes.documentWidth <= width && sizes.controls.length > 1 &&
    sizes.controls.every(r => r.width > 0 && r.left >= -1 && r.right <= width + 1), 'auth controls exceed viewport at ' + width);
  return {width:sizes.viewport, contentWidth:sizes.documentWidth, visibleControls:sizes.controls.length};
}

async function appearance(page) {
  const states = [];
  for (const [lang, theme] of [['ko','light'], ['en','dark'], ['ko','light']]) {
    await page.locator('.language-select').selectOption(lang);
    if (await page.locator('html').getAttribute('data-theme') !== theme) await page.locator('#themeToggleBtn').click();
    await page.waitForFunction(([l,t]) => document.documentElement.lang === l && document.documentElement.dataset.theme === t, [lang, theme]);
    const observed = await page.locator('main.auth-card').evaluate(card => ({
      lang:document.documentElement.lang, theme:document.documentElement.dataset.theme,
      heading:card.querySelector('h1').innerText.trim(), background:getComputedStyle(card).backgroundColor,
    }));
    assert(observed.heading);
    states.push(observed);
  }
  assert.notEqual(states[0].heading, states[1].heading);
  assert.notEqual(states[0].background, states[1].background);
  assert.deepEqual(states[0], states[2]);
  return states;
}

// 환경의 기존 setup POST 자리에서 같은 관리자 context와 같은 서버의 일회용 코드를 사용한다.
export async function checkLocalSetup({context, httpBase:base, setupCode, username, password}, isolateContext) {
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(username, 'admin');
  assert(typeof setupCode === 'string' && setupCode.trim());
  const rejected = await isolateContext(context, base);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const faults = [];
  page.on('pageerror', () => faults.push('pageerror'));
  try {
    const rootRedirect=async expected=>{
      const destination=await page.goto(base+'/',{waitUntil:'domcontentloaded'});
      const original=destination.request().redirectedFrom();
      assert(original && !original.redirectedFrom() && original.url()===base+'/');
      const first=await original.response();
      assert.equal(first.status(),302);
      assert.equal(first.headers().location,expected);
      assert.equal(destination.status(),200);
      assert.equal(page.url(),base+expected);
      await page.locator('form.auth-form-grid').first().waitFor();
      return {from:'/',status:first.status(),to:expected,landing:destination.status(),visible:true};
    };
    const before = await who(context, base, '', '', true);
    const unconfigured=await rootRedirect('/setup');
    await goto(page, base, setup.route);
    await inspect(page,'setup');
    const geometry = await layout(page, 390);
    const account = page.locator('.auth-card [name="username"]');
    assert.equal(await account.inputValue(), username);
    assert(await account.evaluate(n => n.readOnly));
    // 같은 최초 설정 화면에서 정책 표시와 약한 입력의 거부를 확인한다. 제출값은 남기지 않는다.
    const panel = page.locator('form.auth-form-grid[data-testid="auth-setup-form"] [data-testid="auth-password-policy"]');
    assert(await panel.isVisible());
    const policy = await panel.innerText();
    publicAuth(policy);
    assert.match(policy,/3종류 이상을 섞으면 8바이트 이상.*2종류를 섞으면 10바이트 이상/s);
    assert(await panel.locator('li').count()>=2);
    const weak = 'lowercaseonly';
    const refusal = await submit(page, base, setup, {setupCode,password:weak,confirm:weak}, 400);
    const weakPolicy = {policy,status:refusal.status(),feedback:await feedback(page,'alert',/문자 종류를 2종류 이상/),
      stillRequired:await who(context,base,'','',true)};
    const wrongCode = await submit(page, base, setup, {setupCode:'unissued-vms-setup-code', password, confirm:password}, 403);
    const codeFeedback = await feedback(page, 'alert', /설정 코드를 확인하고 다시 입력하세요/);
    const stillRequired = await who(context, base, '', '', true);
    const incorrect = await submit(page, base, setup, {setupCode, password, confirm:password + 'x'}, 400);
    const error = {status:incorrect.status(), feedback:await feedback(page, 'alert', /비밀번호 확인이 일치하지 않습니다/)};
    const response = await submit(page, base, setup, {setupCode, password, confirm:password}, 302, '/login');
    const after = await who(context, base);
    const configured=await rootRedirect('/login');
    const closed = await context.request.get(base + '/setup', {maxRedirects:0});
    assert.equal(closed.status(), 302);
    assert.equal(closed.headers().location, '/login');
    assert.deepEqual(faults, [], setup.id + ' uncaught page exception');
    assert.deepEqual(rejected, []);
    return {response, observations:{normal:{status:response.status(), landing:new URL(page.url()).pathname, after},
      error:{...error,weakPolicy}, boundary:{before,unconfigured,configured, wrongCode:wrongCode.status(), codeFeedback, stillRequired, reusedSetupLocation:closed.headers().location, geometry}}};
  } finally { await page.close(); }
}

async function loginCase(page, context, state) {
  const {base, viewer, viewerPassword} = state;
  await goto(page, base, login.route);
  await inspect(page,'login');
  const geometry = await layout(page, 320);
  const styles = await appearance(page);
  assert.equal(await page.locator('.auth-card a[href="/client/request-access"]').count(), 1);
  const refused = await submit(page, base, login, {username:viewer, password:viewerPassword + 'x'}, 401);
  const error = {status:refused.status(), feedback:await feedback(page, 'alert', /로그인 정보가 올바르지 않습니다/), principal:await who(context, base)};
  assert.equal(await page.locator('.auth-card [name="username"]').inputValue(), viewer);
  assert.equal((await page.locator('.auth-card [name="password"]').inputValue()).length, 0);
  await inspect(page,'error');
  const success = await submit(page, base, login, {password:viewerPassword}, 302, '/client/live');
  return {normal:{status:success.status(), landing:new URL(page.url()).pathname, principal:await who(context, base, 'viewer', viewer)},
    error, boundary:{geometry, styles}};
}

async function inviteCase(page, context, state) {
  const {base, admin, viewId, secrets} = state;
  const username = 'auth_invited_viewer';
  const created = await admin.request.post(base + '/ops/api/invites', {data:{username, role:'viewer', viewId}, maxRedirects:0});
  assert.equal(created.status(), 201);
  const {invite:issued} = await created.json();
  assert(issued.username === username && issued.role === 'viewer' && !issued.used && typeof issued.token === 'string' && issued.token);
  // 원본 토큰은 주소 기록이나 관측 파일에 넣지 않고 받은 폼의 입력란에만 전달한다.
  const landing = new URL(issued.setupUrl, base);
  assert(landing.origin === base && landing.pathname === invite.route && landing.searchParams.get('token') === issued.token);
  const opened=await page.goto(base+invite.route+'?token=unissued-vms-auth-invite',{waitUntil:'domcontentloaded'});
  assert.equal(opened.status(),200);
  assert.equal(new URL(opened.url()).pathname,invite.route);
  assert.equal(page.url(),base+invite.route);
  assert(await page.locator('.auth-card [name="token"]').inputValue() === 'unissued-vms-auth-invite');
  await goto(page,base,login.route);
  await page.goBack({waitUntil:'domcontentloaded'});
  assert.equal(page.url(),base+invite.route);
  const reopened=await page.goto(base+invite.route+'?token=unissued-vms-auth-invite',{waitUntil:'domcontentloaded'});
  assert.equal(reopened.status(),200);
  assert.equal(page.url(),base+invite.route);
  assert(await page.locator('.auth-card [name="token"]').inputValue() === 'unissued-vms-auth-invite');
  const geometry = await layout(page, 760);
  assert.equal(await page.locator('.auth-card a[href="/login"]').count(), 1);
  const passwords = {password:secrets.viewer, confirm:secrets.viewer};
  const invalid = await submit(page, base, invite, {...passwords, token:'unissued-vms-auth-invite'}, 401);
  const error = {status:invalid.status(), feedback:await feedback(page, 'alert', /invalid invite token|초대.*(?:유효하지|확인하세요)/i)};
  const accepted = await submit(page, base, invite, {...passwords, token:issued.token}, 302, '/login');
  const afterSetup = await who(context, base);
  await goto(page, base, invite.route);
  await inspect(page,'invite');
  const replay = await submit(page, base, invite, {...passwords, token:issued.token}, 401);
  const replayFeedback = await feedback(page, 'alert', /invalid invite token|초대.*(?:유효하지|확인하세요)/i);
  await Promise.all([page.waitForURL(base + '/login'), page.locator('.auth-card a[href="/login"]').click()]);
  await submit(page, base, login, {username, password:secrets.viewer}, 302, '/client/live');
  return {normal:{issued:created.status(), accepted:accepted.status(), principal:await who(context, base, 'viewer', username)},
    error, boundary:{geometry, afterSetup, replay:replay.status(), replayFeedback}};
}

async function requestCase(page, context, state) {
  const {admin, base, viewId} = state;
  const username = 'auth_pending_viewer';
  await goto(page, base, '/login');
  await Promise.all([page.waitForURL(base + requestAccess.route), page.locator('.auth-card a[href="/client/request-access"]').click()]);
  const geometry = await layout(page, 390);
  await inspect(page,'request');
  const values = {username, viewId, reason:'VMS viewer fixture'};
  const refused = await submit(page, base, requestAccess, {...values, username:'invalid viewer name'}, 400);
  const error = {status:refused.status(), feedback:await feedback(page, 'alert', /username은|요청을 제출하지 못했습니다/)};
  const accepted = await submit(page, base, requestAccess, values, 201);
  const submitted = await accepted.json();
  assert.equal(submitted.status, 'pending');
  const item = submitted.accessRequest;
  assert(item.requestId && item.username === username && item.viewId === viewId && item.status === 'pending');
  const visible = await feedback(page, 'status', /승인 전에는 로그인.채널 접근이 열리지 않습니다|관리자가 승인하면 초대 링크로 비밀번호를 설정하세요/);
  assert.match(await page.locator('#message').innerText(),/승인 대기 중입니다/);
  const records = await admin.request.get(base + '/ops/api/access-requests', {maxRedirects:0});
  assert.equal(records.status(), 200);
  const pending = (await records.json()).accessRequests.filter(r => r.requestId === item.requestId);
  assert.equal(pending.length, 1);
  assert(pending[0].username === username && pending[0].status === 'pending' && !pending[0].inviteId);
  const accounts = await admin.request.get(base + '/ops/api/users', {maxRedirects:0});
  assert.equal(accounts.status(), 200);
  const matches = (await accounts.json()).users.filter(u => u.username === username).length;
  assert.equal(matches, 0);
  const principal = await who(context, base);
  const views = await context.request.get(base + '/client/api/views', {maxRedirects:0});
  assert.equal(views.status(), 401);
  const anonymousCookies = (await context.cookies(base)).length;
  assert.equal(anonymousCookies, 0);
  await Promise.all([page.waitForURL(base + '/login'), page.locator('.auth-card a[href="/login"]').click()]);
  const loginDenied = await submit(page, base, login, {username,password:state.secrets.viewer}, 401);
  const afterDenied = await who(context, base);
  return {normal:{submitted:accepted.status(), storedStatus:pending[0].status, visible}, error,
    boundary:{geometry, matchingAccounts:matches, principal, views:views.status(), anonymousCookies, login:loginDenied.status(), afterDenied}};
}

async function passwordCase(page, context, state) {
  const {base, browser, admin, secrets} = state;
  const username = 'auth_change_operator';
  const original = secrets.operator, replacement = secrets.integrator;
  const created = await admin.request.post(base + '/ops/api/users', {data:{username,role:'operator',password:original,
    enabled:true,mustChangePassword:true},maxRedirects:0});
  assert.equal(created.status(), 201);
  const user = (await created.json()).user;
  assert(user.username === username && user.role === 'operator' && user.mustChangePassword === true);
  await goto(page, base, '/login');
  await submit(page, base, login, {username,password:original}, 302, passwordChange.route);
  const before = await who(context, base, 'operator', username);
  assert.equal(before.passwordChangeRequired, true);
  await inspect(page,'password');
  const geometry = await layout(page, 1180);
  const restricted = await context.request.get(base + '/ops/home', {maxRedirects:0});
  assert.equal(restricted.status(), 302);
  assert.equal(restricted.headers().location, passwordChange.route);
  // 기존 세션의 복사본을 메모리에만 두어 브라우저의 쿠키 제거와 서버의 실제 폐기를 구분한다.
  const prior = await browser.newContext({storageState:await context.storageState(), serviceWorkers:'block'});
  try {
    assert.deepEqual(await who(prior, base, 'operator', username), before);
    const newPassword = {password:replacement, confirm:replacement};
    const failed = await submit(page, base, passwordChange, {...newPassword, currentPassword:replacement}, 400);
    const error = {status:failed.status(), feedback:await feedback(page, 'alert', /현재 비밀번호가 올바르지 않습니다/)};
    const changed = await submit(page, base, passwordChange, {...newPassword, currentPassword:original}, 302, '/login');
    const revoked = await who(prior, base);
    const signedOut = await who(context, base);
    const oldLogin = await submit(page, base, login, {username,password:original}, 401);
    await submit(page, base, login, {username,password:replacement}, 302, '/ops/home');
    const principal = await who(context, base, 'operator', username);
    assert.equal(principal.passwordChangeRequired, false);
    return {normal:{changed:changed.status(), landing:new URL(page.url()).pathname, principal}, error,
      boundary:{geometry, before, redirect:restricted.headers().location, revoked, signedOut, oldLogin:oldLogin.status()}};
  } finally { await prior.close(); }
}

async function deniedCase(page, context, state) {
  const {base, viewer} = state;
  const before = await who(context, base, 'viewer', viewer);
  const status = await goto(page, base, denied.route, 403);
  await inspect(page,'denied');
  const geometry = await layout(page, 1600);
  const card = page.locator('main.auth-card');
  const heading = await card.locator('h1').innerText();
  assert.match(heading, /거부|권한|access denied/i);
  const hrefs = await page.locator('a[href]').evaluateAll(links => links.map(a => a.getAttribute('href')));
  assert(hrefs.includes('/') && hrefs.every(href => href === '/' || href === '/login'));
  const text = await page.locator('body').innerText();
  assert(!/ops:read|admin\/operator|rtsp:\/\/|wss?:\/\/|\/lab\/|sourceUrl|debugCounters|passwordHash|tokenHash|rawJson/i.test(text));
  const hiddenControls = await page.locator('[data-ops-panel], [data-vms-entry="ops"], #views-data, .image-nav-tabs, script[type="application/json"], [data-source-url]').count();
  assert.equal(hiddenControls, 0);
  const [home] = await Promise.all([page.waitForResponse(r => r.url() === base + '/' && r.request().isNavigationRequest()),
    page.waitForURL(base + '/client/live'), page.locator(denied.control).press('Enter')]);
  assert.equal(home.status(), 302);
  assert.equal(await home.headerValue('location'), '/client/live');
  return {normal:{home:home.status(), landing:new URL(page.url()).pathname, principal:await who(context, base, 'viewer', viewer)},
    error:{status, heading}, boundary:{before, geometry, hrefs, hiddenControls}};
}

export async function checkAuth(browser, handle, feature, isolateContext, setupObservations) {
  assert(setupObservations, 'fresh server browser setup was not observed');
  const {runtime} = handle;
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = JSON.parse(fs.readFileSync(runtime.roleStateMapPath));
  const viewerPassword = JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles.viewer;
  const admin = await browser.newContext({storageState:roles.admin, serviceWorkers:'block'});
  const result = (test, observations) => ({...test, result:'PASS', oracleSha256:feature.files[test.oracle], ...observations});
  const results = [result(setup, setupObservations)];
  try {
    await who(admin, base, 'admin', runtime.auth.usernames.admin);
    if(process.env.W9_OUTPUT){
      const plain=await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block'});
      try{
        const blocked=await isolateContext(plain,base);
        const p=await plain.newPage();
        await goto(p,base,login.route);
        await p.keyboard.press('Tab');
        await p.locator('[name=username]').focus();
        await p.keyboard.type(runtime.auth.usernames.viewer);
        await p.keyboard.press('Tab');
        assert(await p.locator('[name=password]').evaluate(n=>n===document.activeElement));
        await p.keyboard.insertText(viewerPassword);
        await Promise.all([p.waitForURL(base+'/client/live'),p.keyboard.press('Enter')]);
        await who(plain,base,'viewer',runtime.auth.usernames.viewer);
        assert.deepEqual(blocked,[]);
      }finally{await plain.close();}
    }
    const state = {browser, base, admin, viewer:runtime.auth.usernames.viewer, viewerPassword,
      viewId:runtime.auth.defaultViewId, secrets:resolveAcceptanceRoleSecrets()};
    for (const [test, exercise] of [[login,loginCase],[invite,inviteCase],[requestAccess,requestCase],
      [passwordChange,passwordCase],[denied,deniedCase]]) {
      const context = await browser.newContext({serviceWorkers:'block', colorScheme:'light',
        ...(test === denied ? {storageState:roles.viewer} : {})});
      try {
        const rejected = await isolateContext(context, base);
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const faults = [];
        page.on('pageerror', () => faults.push('pageerror'));
        const observed = await exercise(page, context, state);
        assert.deepEqual(faults, [], test.id + ' uncaught page exception');
        assert.deepEqual(rejected, [], test.id + ' off-origin request');
        results.push(result(test, observed));
      } finally { await context.close(); }
    }
  } finally { await admin.close(); }
  return results;
}
