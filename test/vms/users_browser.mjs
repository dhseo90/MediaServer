// 파일 용도: 격리한 제품에서 접근 요청부터 역할 변경과 마지막 관리자 보호까지 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {resolveAcceptanceRoleSecrets} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';

const cases = JSON.parse(fs.readFileSync(new URL('./users_cases.json', import.meta.url)));
const [access, role] = cases;
const applicant = 'vms_applicant';
const declined = 'vms_declined';
const invited = 'vms_invited';
const requests = '/ops/api/access-requests';
const users = '/ops/api/users';
const invites = '/ops/api/invites';

export function validateUsersCases(feature) {
  assert.deepEqual(cases, feature.definition.uiCases);
  assert.deepEqual(cases.map(item => item.id), ['VMS-USERS-ACCESS', 'VMS-USERS-ROLE']);
}

async function read(page, path, expected = 200) {
  const response = await page.request.get(new URL(path, page.url()).href, {maxRedirects:0});
  assert.equal(response.status(), expected, path);
  const body = await response.json();
  assert(!/passwordHash|passwordHistory|tokenHash/i.test(JSON.stringify(body)));
  return body;
}

async function submit(page, button, path, status, method = 'POST') {
  const url = new URL(path, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === url && r.request().method() === method),
    button.click(),
  ]);
  assert.equal(response.status(), status, method + ' ' + path);
  if (path.startsWith('/ops/api/')) await page.locator('.ops-users-access-workspace:not([inert])').waitFor();
  return response.status();
}

async function authForm(page, base, path, values, status) {
  await page.goto(base + path);
  // 입력 실패 시 브라우저가 출력하는 암호와 초대 값을 로그에 남기지 않는다.
  for (const [name,value] of Object.entries(values)) {
    try { await page.locator('.auth-card [name="' + name + '"]').fill(value); }
    catch { throw Error('Unavailable auth field ' + name); }
  }
  await submit(page, page.locator('.auth-card button[type=submit]'), path === '/client/request-access'
    ? '/client/api/access-requests' : path, status);
}

async function jump(page, task, label) {
  const button = page.locator('[data-users-jump="' + task + '"]');
  await button.focus();
  await button.press('Enter');
  const section = page.locator('[data-access-task="' + task + '"]');
  await page.waitForFunction(key => document.activeElement?.dataset.accessTask === key, task);
  if (label) await button.getByText(label, {exact:true}).waitFor();
  assert(await section.isVisible());
  const geometry = await page.evaluate(() => ({
    width:innerWidth,overflow:document.documentElement.scrollWidth - innerWidth,
    language:document.documentElement.lang,theme:document.documentElement.dataset.theme,
  }));
  assert(geometry.overflow <= 1, 'Users overflow ' + JSON.stringify(geometry));
  return geometry;
}

async function recoverList(page, base) {
  const writes = [];
  const observe = request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/ops/api/')) writes.push(request.method());
  };
  page.on('request', observe);
  await page.route(base + requests, route => route.fulfill({status:503,json:{error:'List unavailable'}}), {times:1});
  await page.goto(base + access.route);
  const failed = page.locator('[data-users-jump=requests][data-state=error]');
  await failed.waitFor();
  assert.equal(await failed.getAttribute('data-count'), null);
  await page.locator('[data-users-retry=requests]').waitFor();
  assert.match(await page.locator('#access-requests-body').innerText(), /목록을 확인하지 못했습니다|Could not load this list/);
  assert.equal(await page.locator('[data-request-approve]').count(), 0);
  await page.locator('#refresh-btn').click();
  const recovered = page.locator('[data-users-jump=requests][data-state=ready][data-count="2"]');
  await recovered.waitFor();
  assert.equal(await page.locator('[data-request-approve]').count(), 2);
  page.off('request', observe);
  assert.deepEqual(writes, []);
  return {injectedStatus:503, recoveredPending:Number(await recovered.getAttribute('data-count')), writes:writes.length};
}

async function issueAndRetry(page, base) {
  await jump(page, 'invites', 'Invitations');
  const form = page.locator('#invite-create-form');
  await form.locator('[name=username]').fill(invited);
  await form.locator('[name=role]').selectOption('operator');
  let posts = 0;
  let failed = false;
  const interruptRead = route => {
    if (route.request().method() === 'POST') posts++;
    if (route.request().method() === 'GET' && posts && !failed) {
      failed = true;
      return route.fulfill({status:503,json:{error:'List unavailable'}});
    }
    return route.continue();
  };
  await page.route(base + invites, interruptRead);
  await submit(page, form.locator('button[type=submit]'), invites, 201);
  await page.locator('[data-users-jump=invites][data-state=error]').waitFor();
  const output = page.locator('#invite-create-output');
  await output.waitFor();
  const issued = await output.innerText();
  assert(issued.includes('/invite/setup?token=') && issued.includes(invited));
  await page.locator('[data-users-retry=invites]').click();
  await page.locator('[data-users-jump=invites][data-state=ready]').waitFor();
  await page.locator('#invite-list-body tr').filter({hasText:invited}).waitFor();
  assert(await output.isVisible() && await output.innerText() === issued, 'Retry lost the issued invitation');
  await page.unroute(base + invites, interruptRead);
  assert(failed && posts === 1);
  return {injectedStatus:503, posts};
}

// 일회 안내가 없는 화면만 보존한다. 입력 자료와 계정 식별자는 캡처에서 가린다.
async function capture(page, dir, name) {
  assert.equal(await page.locator('#request-invite-output:visible, #invite-create-output:visible').count(),0);
  await page.screenshot({path:path.join(dir,'users-' + name + '.png'),maskColor:'#64748b',mask:[
    page.locator('input[type=password], .user-id-cell, #user-editor-id, #user-editor-title, .account-menu')
  ]});
}

async function checkAccess(page, guest, base, viewId, dir) {
  for (const username of [applicant,declined]) {
    await authForm(guest, base, '/client/request-access', {username,viewId,reason:'VMS access'}, 201);
  }
  const requestRetry = await recoverList(page, base);
  const pending = (await read(page, requests)).accessRequests;
  const requestId = name => pending.find(item => item.username === name && item.status === 'pending').requestId;
  const before = (await read(page, users)).users.filter(user => [applicant,declined].includes(user.username));
  assert.equal(before.length, 0);
  assert.equal((await read(guest, '/auth/whoami', 401)).authenticated, false);
  await page.setViewportSize({width:390,height:900});
  const header = page.locator('header.app-chrome[data-vms-shell=compact]');
  await header.locator('.language-select').selectOption('en');
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') await header.locator('#themeToggleBtn').click();
  await page.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dataset.theme === 'dark');
  const mobile = await jump(page, 'requests', 'Access requests');
  await page.locator('#access-requests-body').getByText('No sign-in, session or channel access before approval',{exact:true}).first().waitFor();
  await capture(page,dir,'requests');
  const reject = page.locator('[data-request-reject="' + requestId(declined) + '"]');
  await reject.click();
  assert((await read(page, requests)).accessRequests.some(item => item.username === declined && item.status === 'pending'));
  await submit(page, reject, requests + '/' + requestId(declined) + '/reject', 200);
  await page.locator('[data-users-jump=requests][data-count="1"]').waitFor();
  const approve = page.locator('#access-requests-body tr').filter({hasText:applicant}).locator(access.control);
  await submit(page, approve, requests + '/' + requestId(applicant) + '/approve', 200);
  await page.locator('[data-users-jump=requests][data-count="0"]').waitFor();
  const decisions = (await read(page, requests)).accessRequests;
  assert(decisions.some(item => item.username === declined && item.status === 'rejected' && !item.inviteId));
  const approved = decisions.find(item => item.username === applicant && item.status === 'approved');
  assert(approved?.inviteId);
  const waiting = (await read(page, users)).users.filter(user => [applicant,declined].includes(user.username));
  assert.equal(waiting.length, 0);
  const output = await page.locator('#request-invite-output').innerText();
  const link = output.match(/\/invite\/setup\?token=[^\s]+/)?.[0];
  assert(link, 'Missing one-time setup link');
  const token = new URL(link, base).searchParams.get('token');
  const password = resolveAcceptanceRoleSecrets().viewer;
  await authForm(guest, base, '/invite/setup', {token,password,confirm:password}, 302);
  await guest.waitForURL(base + '/login');
  // 시청 권한은 동일 브라우저의 제품 응답으로 확인하고 영상 자동 재생은 시작하지 않는다.
  const login = await guest.request.post(base + '/login', {form:{username:applicant,password},maxRedirects:0});
  assert.equal(login.status(), 302);
  assert.equal(login.headers().location, '/client/live');
  const principal = await read(guest, '/auth/whoami');
  assert(principal.role === 'viewer' && principal.username === applicant);
  const views = (await read(guest, '/client/api/views')).views;
  assert.deepEqual(views.map(view => view.viewId), [viewId]);
  const inviteRetry = await issueAndRetry(page, base);
  const issued = (await read(page, invites)).invites;
  assert(issued.some(item => item.inviteId === approved.inviteId && item.username === applicant && item.used));
  assert(issued.some(item => item.username === invited && item.role === 'operator' && !item.used));
  assert.equal(issued.filter(item => item.username === invited).length, 1);
  assert(issued.every(item => !item.token && !item.setupUrl && item.username !== declined));
  await page.reload();
  await page.locator('#invite-list-body tr').filter({hasText:invited}).waitFor();
  assert(!await page.locator('#invite-create-output').isVisible());
  assert(!await page.locator('#request-invite-output').isVisible());
  await page.setViewportSize({width:320,height:900});
  const narrow = await jump(page, 'audit', 'Change history');
  await page.setViewportSize({width:760,height:900});
  const tablet = await jump(page, 'users', 'Accounts');
  await capture(page,dir,'accounts');
  return {normal:{approval:approved.status,role:principal.role,visibleViews:views.length,invites:issued.length},
    error:{requestRetry,inviteRetry},
    boundary:{pendingAccounts:before.length,accountsBeforeSetup:waiting.length,layouts:[mobile,narrow,tablet]}};
}

async function toggle(page, name, enable, status) {
  const button = page.locator('[data-user-action-username="' + name + '"][data-user-set-enabled="' + enable + '"]');
  const menu = page.locator('details').filter({has:button});
  await menu.locator('summary').click();
  if (!enable) {
    await button.click();
    assert((await read(page, users)).users.some(user => user.username === name && user.enabled));
  }
  return submit(page, button, users + '/' + encodeURIComponent(name) + (enable ? '/enable' : '/disable'), status);
}

async function checkRole(page, guest, admin, viewId, dir) {
  await page.setViewportSize({width:1180,height:900});
  const header = page.locator('header.app-chrome[data-vms-shell=wide]');
  await header.locator('.language-select').selectOption('ko');
  if (await page.locator('html').getAttribute('data-theme') !== 'light') await header.locator('#themeToggleBtn').click();
  await page.waitForFunction(() => document.documentElement.lang === 'ko' && document.documentElement.dataset.theme === 'light');
  const desktop = await jump(page, 'users', '계정');
  const account = async () => (await read(page, users)).users.find(user => user.username === applicant);
  await toggle(page, applicant, false, 200);
  assert.equal((await account()).enabled, false);
  const revoked = await read(guest, '/auth/whoami', 401);
  assert.equal(revoked.authenticated, false);
  await toggle(page, applicant, true, 200);
  assert.equal((await account()).enabled, true);
  assert.equal((await read(guest, '/auth/whoami', 401)).authenticated, false);
  await page.locator('[data-user-action-username="' + applicant + '"][data-user-set-enabled=false]').waitFor({state:'attached'});
  await page.locator('[data-user-view="' + applicant + '"]').click();
  await page.locator('#user-edit-selected:focus').waitFor();
  await page.locator('#user-edit-selected').click();
  await page.locator('#user-form [name=role]').selectOption('integrator');
  assert(await page.locator('[data-assignment-view][value="' + viewId + '"]').isChecked());
  assert(!await page.locator('#user-reset-password-panel').isVisible());
  await page.locator('#add-user-btn').click();
  await page.locator('#status').filter({hasText:'편집 중인 계정'}).waitFor();
  assert.equal(await page.locator('#user-form [name=role]').inputValue(),'integrator');
  await page.locator('#apply-view-scope-template').click();
  await page.locator('#user-effective-scopes').filter({hasText:'직접 입력한 권한 2개'}).waitFor();
  await capture(page,dir,'scopes');
  await submit(page, page.locator(role.control), users + '/' + applicant, 200, 'PUT');
  await page.locator('#user-detail-panel').waitFor({state:'hidden'});
  const saved = await account();
  assert.equal(saved.role, 'integrator');
  assert.deepEqual(saved.scopes.slice().sort(), ['event:read:' + viewId,'metadata:read:' + viewId]);
  const activeAdmins = async () => (await read(page, users)).users.filter(user => user.enabled && user.role === 'admin').map(user => user.username);
  assert.deepEqual(await activeAdmins(), [admin]);
  const refused = await toggle(page, admin, false, 409);
  await page.locator('#status').filter({hasText:/마지막 활성 admin/}).waitFor();
  assert.deepEqual(await activeAdmins(), [admin]);
  return {normal:{role:saved.role,scopeCount:saved.scopes.length,restored:saved.enabled},error:{lastAdmin:refused},
    boundary:{authenticatedAfterDisable:revoked.authenticated,activeAdmins:(await activeAdmins()).length,desktop}};
}

export async function checkUsers(browser, {runtime}, feature, isolateContext, dir) {
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = JSON.parse(fs.readFileSync(runtime.roleStateMapPath));
  const admin = await browser.newContext({storageState:roles.admin,serviceWorkers:'block'});
  const guest = await browser.newContext({serviceWorkers:'block'});
  try {
    const blocked = await Promise.all([admin,guest].map(context => isolateContext(context,base)));
    const [page,visitor] = await Promise.all([admin.newPage(),guest.newPage()]);
    const faults = [];
    for (const surface of [page,visitor]) {
      surface.setDefaultTimeout(6000);
      surface.on('pageerror', () => faults.push('pageerror'));
    }
    const accessResult = await checkAccess(page, visitor, base, runtime.auth.defaultViewId, dir);
    const roleResult = await checkRole(page, visitor, runtime.auth.usernames.admin, runtime.auth.defaultViewId, dir);
    assert.deepEqual(faults, []);
    assert.deepEqual(blocked.flat(), []);
    return cases.map((test,index) => ({...test,result:'PASS',oracleSha256:feature.files[test.oracle],
      ...(index === 0 ? accessResult : roleResult)}));
  } finally {
    await Promise.all([admin.close(),guest.close()]);
  }
}
