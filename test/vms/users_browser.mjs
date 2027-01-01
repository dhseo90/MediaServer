// 파일 용도: 격리한 제품에서 접근 요청부터 역할 변경과 마지막 관리자 보호까지 확인한다.
import assert from 'node:assert/strict';
import {consoleAppearance} from './ui_observation.mjs';
import fs from 'node:fs';
import {createHash, randomBytes} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {uniqueResponseJson} from '../../scripts/internal/v390_ui_native_adapter.mjs';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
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

async function submit(page, button, path, status, method = 'POST', observe) {
  const url = new URL(path, page.url()).href;
  const [response] = await Promise.all([
    page.waitForResponse(r => r.url() === url && r.request().method() === method),
    button.click(),
  ]);
  if (observe) await observe(response);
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
  return submit(page, page.locator('.auth-card button[type=submit]'), path === '/client/request-access'
    ? '/client/api/access-requests' : path, status);
}

async function jump(page, task, label) {
  const button = page.locator('[data-users-jump="' + task + '"]');
  await button.focus();
  await button.press('Enter');
  const section = page.locator('[data-access-task="' + task + '"]');
  await page.waitForFunction(key => document.activeElement?.dataset.accessTask === key, task);
  if (label) {
    const compact=page.viewportSize().width<=530 && await page.locator('html[lang=en]').count();
    const text=compact?{users:'Accounts',requests:'Requests',invites:'Invites',audit:'History'}[task]:label;
    await button.locator(compact?'.compact-task':'strong').filter({hasText:new RegExp('^'+text+'$')}).waitFor();
    assert.equal(await button.getAttribute('aria-label'),label);
  }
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
  await jump(page,'requests');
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

async function unassigned(page, guest, base, username, status) {
  const rows = (await read(page, requests)).accessRequests.filter(row => row.username === username);
  assert.equal(rows.length, 1);
  assert(rows[0].status === status && !rows[0].inviteId);
  const accounts = (await read(page, users)).users.filter(row => row.username === username).length;
  const invitations = (await read(page, invites)).invites.filter(row => row.username === username).length;
  assert.equal(accounts, 0);
  assert.equal(invitations, 0);
  const login = await guest.request.post(base + '/login', {
    form:{username,password:resolveAcceptanceRoleSecrets().viewer},maxRedirects:0
  });
  assert.equal(login.status(), 401);
  const {authenticated} = await read(guest, '/auth/whoami', 401);
  assert.equal(authenticated, false);
  const views = await guest.request.get(base + '/client/api/views', {maxRedirects:0});
  assert.equal(views.status(), 401);
  return {status:rows[0].status,accounts,invitations,login:login.status(),authenticated,views:views.status()};
}

// 초대 수락부터 역할 변경 후 재인증까지 한 실행의 한 계정에만 비밀을 빌려 준다.
export async function withApplicant(accept, change, scoped) {
  const password = resolveAcceptanceRoleSecrets().viewer;
  const accessResult = await accept(password);
  const roleResult = await change();
  const search = scoped && await scoped(password);
  return {accessResult,roleResult,search};
}

async function checkAccess(page, guest, base, viewId, dir, direct, password) {
  for (const username of [applicant,declined]) {
    await authForm(guest, base, '/client/request-access', {username,viewId,reason:'VMS access'}, 201);
  }
  const requestRetry = await recoverList(page, base);
  const pending = (await read(page, requests)).accessRequests;
  const requestId = name => pending.find(item => item.username === name && item.status === 'pending').requestId;
  const before = (await read(page, users)).users.filter(user => [applicant,declined].includes(user.username));
  assert.equal(before.length, 0);
  const pendingAccess = await unassigned(page, guest, base, applicant, 'pending');
  await page.setViewportSize({width:390,height:900});
  const header = page.locator('header.app-chrome[data-vms-shell=compact]');
  await header.waitFor();
  await consoleAppearance(page,'en','dark');
  await page.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dataset.theme === 'dark');
  const mobile = await jump(page, 'requests', 'Access requests');
  await page.locator('#access-requests-body').getByText('No sign-in, session or channel access before approval',{exact:true}).first().waitFor();
  await capture(page,dir,'requests');
  const reject = page.locator('[data-request-reject="' + requestId(declined) + '"]');
  await reject.click();
  assert((await read(page, requests)).accessRequests.some(item => item.username === declined && item.status === 'pending'));
  await submit(page, reject, requests + '/' + requestId(declined) + '/reject', 200);
  await page.locator('[data-users-jump=requests][data-count="1"]').waitFor();
  const rejectedAccess = await unassigned(page, guest, base, declined, 'rejected');
  const approve = page.locator('#access-requests-body tr').filter({hasText:applicant}).locator(access.control);
  let issuance;
  const approveRoute = requests + '/' + requestId(applicant) + '/approve';
  await submit(page, approve, approveRoute, 200, 'POST', direct && (async response => {
    const observed = await captureHttp(direct, 'issuance', response, 'admin', 'POST', approveRoute);
    issuance = safeJson(observed.bytes).invite;
  }));
  await page.locator('[data-users-jump=requests][data-count="0"]').waitFor();
  const decisions = (await read(page, requests)).accessRequests;
  assert(decisions.some(item => item.username === declined && item.status === 'rejected' && !item.inviteId));
  const approved = decisions.find(item => item.username === applicant && item.status === 'approved');
  assert(approved?.inviteId);
  const pendingList = direct && await directGet(page,direct,'pending','admin',invites,200);
  const listed = pendingList ? safeJson(pendingList.bytes) : await read(page, invites);
  const matching = listed.invites.filter(item => item.username === applicant);
  assert.equal(matching.length, 1);
  const invitation = matching[0];
  assert(invitation.inviteId === approved.inviteId && invitation.used === false);
  assert(invitation.role === 'viewer' && invitation.viewId === viewId);
  assert(invitation.scopes.includes('view:read:' + viewId));
  const waiting = (await read(page, users)).users.filter(user => [applicant,declined].includes(user.username));
  assert.equal(waiting.length, 0);
  const output = await page.locator('#request-invite-output').innerText();
  const link = output.match(/\/invite\/setup\?token=[^\s]+/)?.[0];
  assert(link, 'Missing one-time setup link');
  const token = new URL(link, base).searchParams.get('token');
  if (direct) {
    assert(issuance?.inviteId === approved.inviteId && issuance?.token === token &&
      issuance.setupUrl === '/invite/setup?token=' + token && /^[0-9a-f]{64}$/.test(token),
      'issued invitation and one-time display differ');
    direct.invite = await inspectPendingInvite(guest,direct,issuance,password,pendingList);
  }
  const accepted = await authForm(guest, base, '/invite/setup', {token,password,confirm:password}, 302);
  if (direct) direct.invite.accepted = accepted;
  await guest.waitForURL(base + '/login');
  // 시청 권한은 동일 브라우저의 제품 응답으로 확인하고 영상 자동 재생은 시작하지 않는다.
  const login = await guest.request.post(base + '/login', {form:{username:applicant,password},maxRedirects:0});
  assert.equal(login.status(), 302);
  assert.equal(login.headers().location, '/client/live');
  const principal = await read(guest, '/auth/whoami');
  assert(principal.role === 'viewer' && principal.username === applicant);
  const views = (await read(guest, '/client/api/views')).views;
  assert.deepEqual(views.map(view => view.viewId), [viewId]);
  if (direct) {
    direct.viewer = await readSearchDenial(guest,direct,'viewer',viewId,403);
  }
  const inviteRetry = await issueAndRetry(page, base);
  const usedList = direct && await directGet(page,direct,'used','admin',invites,200);
  if (direct) direct.invite.used = inviteList(usedList,issuance,true);
  const issued = (usedList ? safeJson(usedList.bytes) : await read(page, invites)).invites;
  assert(issued.some(item => item.inviteId === approved.inviteId && item.username === applicant && item.used));
  assert(issued.some(item => item.username === invited && item.role === 'operator' && !item.used));
  assert.equal(issued.filter(item => item.username === invited).length, 1);
  assert(issued.every(item => !item.token && !item.setupUrl && item.username !== declined));
  await page.reload();
  await jump(page,'invites','Invitations');
  await page.locator('#invite-list-body tr').filter({hasText:invited}).waitFor();
  assert(!await page.locator('#invite-create-output').isVisible());
  assert(!await page.locator('#request-invite-output').isVisible());
  await page.setViewportSize({width:320,height:900});
  const narrow = await jump(page, 'audit', 'Change history');
  await page.setViewportSize({width:760,height:900});
  const tablet = await jump(page, 'users', 'Accounts');
  await capture(page,dir,'accounts');
  const approvedAccess = {status:approved.status,invitations:matching.length,role:invitation.role,
    view:invitation.viewId,scopes:invitation.scopes,visible:views.map(view => view.viewId)};
  return {normal:{approval:approved.status,role:principal.role,visibleViews:views.length,invites:issued.length,approvedAccess},
    error:{requestRetry,inviteRetry,rejectedAccess},
    boundary:{pendingAccess,pendingAccounts:before.length,accountsBeforeSetup:waiting.length,layouts:[mobile,narrow,tablet]}};
}

async function toggle(page, name, enable, status) {
  const button = page.locator('[data-user-action-username="' + name + '"][data-user-set-enabled="' + enable + '"]');
  await page.locator('[data-user-view="'+name+'"]').click();
  await page.locator('#user-account-actions').waitFor();
  if (!enable) {
    await button.click();
    assert((await read(page, users)).users.some(user => user.username === name && user.enabled));
  }
  return submit(page, button, users + '/' + encodeURIComponent(name) + (enable ? '/enable' : '/disable'), status);
}

// 계정·actor는 일방향 지문만 남기며 화면 선택과 실제 저장 결과를 따로 보관한다.
export function assertRoleChange(change) {
  assert.equal(change.actorRole,'admin');
  assert.match(change.actorSha256,/^[0-9a-f]{64}$/);
  assert.match(change.auditSha256,/^[0-9a-f]{64}$/);
  assert(change.view && change.method==='PUT' && change.status===200);
  const account=sha256(applicant);
  assert.deepEqual(change.selected,{account,role:'integrator',view:change.view});
  assert.deepEqual(change.previous,{account,role:'viewer',enabled:true});
  const expected={account,role:'integrator',enabled:true,scopes:['event:read:'+change.view,'metadata:read:'+change.view]};
  for (const key of ['request','response','fresh','auditAfter'])assert.deepEqual(change[key],expected,key);
}

const accessRoutes = [
  ['/ops/users','/ops/api/users'],['/ops/sources','/ops/api/sources'],['/ops/rules','/ops/api/rules/catalog'],
];

// 같은 쿠키를 쓰는 별도 페이지에서 주소와 API를 직접 대조한다. 권한 확인으로 부모 폼을 교체하지 않는다.
async function roleRoutes(owner,base,role) {
  const principal=await read(owner,'/auth/whoami');
  assert.equal(principal.role,role);
  const probe=await owner.context().newPage(), rows=[];
  try {
    for(const [page,api] of accessRoutes) {
      const expected=role==='admin' || (role==='operator' && page!=='/ops/users')?200:403;
      const response=await probe.goto(base+page,{waitUntil:'domcontentloaded',timeout:6000});
      assert.equal(probe.url(),base+page);
      const direct=await owner.request.get(base+api,{maxRedirects:0,timeout:2500});
      const row={page,api,status:response.status(),apiStatus:direct.status(),
        pageSha256:sha256(await response.body()),apiSha256:sha256(await direct.body())};
      assert(row.status===expected && row.apiStatus===expected);
      rows.push(row);
    }
    return {role,rows};
  } finally {await probe.close();}
}

export function assertRouteAccess(samples) {
  for(const role of ['admin','operator','viewer']) {
    const sample=samples[role];
    assert.equal(sample.role,role);
    assert.deepEqual(sample.rows.map(row=>[row.page,row.api]),accessRoutes);
    const expected=role==='admin'?[200,200,200]:role==='operator'?[403,200,200]:[403,403,403];
    for(const [i,row] of sample.rows.entries()) {
      assert(row.status===expected[i] && row.apiStatus===expected[i]);
      for(const sha of [row.pageSha256,row.apiSha256])assert.match(sha,/^[a-f0-9]{64}$/);
    }
  }
}

async function checkRole(page, guest, admin, viewId, dir, signIn) {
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
  // 복구 전 세션은 폐기된 채로 두고 같은 계정의 새 로그인에서 권한을 대조한다.
  const base=new URL(page.url()).origin;
  const login=await signIn();
  assert.equal(login.status(),302);
  const principal=await read(guest,'/auth/whoami');
  const visible=(await read(guest,'/client/api/views')).views.map(v=>v.viewId);
  const restoredLogin={principal:sha256(principal.username),role:principal.role,visible,status:login.status()};
  assert.deepEqual(restoredLogin,{principal:sha256(applicant),role:'viewer',visible:[viewId],status:302});
  const routes={admin:await roleRoutes(page,base,'admin'),viewer:await roleRoutes(guest,base,'viewer')};
  assert.equal((await guest.request.post(base+'/logout',{maxRedirects:0})).status(),302);
  assert.equal((await read(guest,'/auth/whoami',401)).authenticated,false);
  await page.locator('[data-user-view="' + applicant + '"]').click();
  await page.locator('[data-user-action-username="' + applicant + '"][data-user-set-enabled=false]').waitFor();
  await page.locator('#user-form [name=displayName]:focus').waitFor();
  assert(await page.locator('#user-form [name=displayName]').isEditable());
  const roleField=page.locator('#user-form [name=role]');
  assert(await roleField.isEnabled());
  assert.equal(await roleField.inputValue(),'viewer');
  assert.deepEqual(await roleField.selectOption({value:'integrator'}),['integrator']);
  assert(await page.locator('[data-assignment-view][value="' + viewId + '"]').isChecked());
  assert(!await page.locator('#user-reset-password-panel').isVisible());
  let asked=false;
  page.once('dialog',async d=>{asked=d.type()==='confirm';await d.dismiss();});
  await page.locator('#add-user-btn').click();
  assert(asked);
  await page.locator('#status').filter({hasText:'편집 중인 계정'}).waitFor();
  assert.equal(await page.locator('#user-form [name=role]').inputValue(),'integrator');
  await page.locator('#apply-view-scope-template').click();
  await page.locator('#user-effective-scopes').filter({hasText:'직접 입력한 권한 2개'}).waitFor();
  await capture(page,dir,'scopes');
  const auditPath='/ops/api/audit?area=users&action=update&target='+encodeURIComponent('user:'+applicant);
  const old=new Set((await read(page,auditPath)).entries.map(row=>row.id));
  const selected={account:sha256(await page.locator('#user-form [name=username]').inputValue()),
    role:await roleField.inputValue(),view:await page.locator('[data-assignment-view]:checked').inputValue()};
  const owner=user=>({account:sha256(user.username),role:user.role,enabled:user.enabled});
  const project=user=>({...owner(user),scopes:[...user.scopes].sort()});
  const change={view:viewId,selected,previous:owner(await account())};
  await submit(page,page.locator(role.control),users+'/'+applicant,200,'PUT',async response=>{
    const body=await response.json();
    assert.equal(body.status,'updated');
    Object.assign(change,{method:response.request().method(),status:response.status(),
      request:project(response.request().postDataJSON()),response:project(body.user)});
  });
  await page.locator('#user-detail-panel').waitFor({state:'hidden'});
  const saved = await account();
  const updates=(await read(page,auditPath)).entries.filter(row=>!old.has(row.id) &&
    row.target==='user:'+applicant && row.action==='update' && row.area==='users');
  assert.equal(updates.length,1);
  const [audit]=updates;
  assert(audit.actor===admin && audit.id);
  assert.deepEqual(owner(audit.before),change.previous);
  Object.assign(change,{actorRole:audit.role,actorSha256:sha256(audit.actor),auditSha256:sha256(audit.id),
    fresh:project(saved),auditAfter:project(audit.after)});
  assertRoleChange(change);
  assert.equal(saved.role, 'integrator');
  assert.deepEqual(saved.scopes.slice().sort(), ['event:read:' + viewId,'metadata:read:' + viewId]);
  const activeAdmins = async () => (await read(page, users)).users.filter(user => user.enabled && user.role === 'admin').map(user => user.username);
  assert.deepEqual(await activeAdmins(), [admin]);
  const refused = await toggle(page, admin, false, 409);
  await page.locator('#status').filter({hasText:/마지막 활성 admin/}).waitFor();
  assert.deepEqual(await activeAdmins(), [admin]);
  await page.locator('[data-user-view="'+admin+'"]').click();
  assert(await page.locator('#user-form [name=displayName]').isEditable());
  assert.deepEqual(await roleField.selectOption('operator'),['operator']);
  assert.equal(await roleField.inputValue(),'operator');
  const demotion=await submit(page,page.locator(role.control),users+'/'+encodeURIComponent(admin),409,'PUT',async response=>{
    assert.equal(response.request().postDataJSON().role,'operator');
    assert((await response.text()).includes('마지막 활성 admin'));
  });
  await page.locator('#status').filter({hasText:'role을 변경할 수 없습니다'}).waitFor();
  assert.deepEqual(await activeAdmins(),[admin]);
  assert.equal((await read(page,'/auth/whoami')).role,'admin');
  await page.goto(base+'/ops/users');
  return {normal:{change,role:saved.role,scopeCount:saved.scopes.length,restored:saved.enabled,restoredLogin,routes},
    error:{lastAdmin:refused,demotion,copy:true},
    boundary:{authenticatedAfterDisable:revoked.authenticated,activeAdmins:(await activeAdmins()).length,desktop}};
}

// 같은 서버에서 각 권한을 새 세션으로 검사한다. 거부된 쓰기도 관리자가 별도로 재조회한다.
// 같은 활성 계정과 기존 세션을 유지한 채 이력 거부와 관리자 초기화의 효과를 나눠 확인한다.
export function assertPasswordReset(reset) {
  const owner = sha256('vms_scope_read');
  assert.deepEqual(reset.before,{account:owner,enabled:true,mustChange:false,role:'operator'});
  assert.deepEqual(reset.reused,{status:400,history:true,principal:owner,enabled:true,mustChange:false});
  assert.deepEqual(reset.after,{account:owner,enabled:true,mustChange:true,role:'operator'});
  assert.deepEqual(reset.request,{method:'POST',control:'#user-reset-password-button',account:owner,status:200,matched:true});
  assert.equal(reset.sessionStatus,401);
  assert.equal(reset.authenticated,false);
  assert.deepEqual(reset.login,{status:302,path:'/password/change'});
  assert.deepEqual(reset.audit,{role:'admin',target:owner,action:'reset-password',confirmed:true});
  return reset;
}

async function resetActiveAccount(admin,session,base,username,password,account) {
  const target=users+'/'+username+'/reset-password';
  const actor=await read(admin,'/auth/whoami');
  assert.equal(actor.role,'admin');
  const state=async()=>{
    const user=await account(username);
    return {account:sha256(user.username),enabled:user.enabled,mustChange:user.mustChangePassword,role:user.role};
  };
  const before=await state();
  const path='/ops/api/audit?area=users&action=reset-password&target='+encodeURIComponent('user:'+username);
  const old=new Set((await read(admin,path)).entries.map(row=>row.id));
  const denial=await admin.request.post(base+target,{headers:{Origin:base},data:{password},maxRedirects:0});
  const unchanged=await state();
  const reused={status:denial.status(),history:(await denial.text()).includes('이전에 사용한 비밀번호'),
    principal:sha256((await read(session,'/auth/whoami')).username),enabled:unchanged.enabled,mustChange:unchanged.mustChange};
  assert.deepEqual(unchanged,before);
  const next=resolveAcceptanceRoleSecrets().operator;
  assert(next && next!==password);
  await admin.goto(base+'/ops/users');
  const reset=admin.locator('[data-user-reset-password="'+username+'"]');
  await admin.locator('[data-user-view="'+username+'"]').click();
  await reset.click();
  for (const selector of ['#user-reset-password','#user-reset-password-confirm']) {
    const input=admin.locator(selector);
    await input.fill(next);
    assert(await input.inputValue()===next,'reset input differs');
  }
  const control='#user-reset-password-button';
  let request;
  let confirmed=false;
  admin.once('dialog',async d=>{confirmed=d.type()==='confirm';await d.accept();});
  await submit(admin,admin.locator(control),target,200,'POST',response=>{
    const sent=response.request();
    request={control,method:sent.method(),account:sha256(decodeURIComponent(new URL(sent.url()).pathname.split('/').at(-2))),
      status:response.status(),matched:sent.postDataJSON().password===next};
  });
  assert(confirmed);
  await admin.locator('#user-reset-password-status').filter({hasText:'초기화 완료'}).waitFor();
  const after=await state();
  const changed=(await read(admin,path)).entries.filter(item=>!old.has(item.id) && item.area==='users' &&
    item.action==='reset-password' && item.target==='user:'+username);
  assert.equal(changed.length,1);
  const [entry]=changed;
  assert(entry.id && entry.actor===actor.username && entry.before.username===username && entry.after.username===username);
  const audit={role:entry.role,target:sha256(entry.target.slice(5)),action:entry.action,
    confirmed:entry.before.enabled===true && entry.after.enabled===true && entry.after.role==='operator' &&
      entry.after.passwordReset==='[redacted]'};
  const revoked=await session.request.get(base+'/auth/whoami',{maxRedirects:0});
  const authenticated=(await revoked.json()).authenticated;
  const login=await session.request.post(base+'/login',{form:{username,password:next},maxRedirects:0});
  const landing=new URL(login.headers().location,base);
  assert.equal(landing.origin,base);
  return assertPasswordReset({before,reused,after,request,audit,sessionStatus:revoked.status(),authenticated,
    login:{status:login.status(),path:landing.pathname+landing.search}});
}

async function checkWriteScopes(browser, admin, base, isolateContext) {
  const catalog = '/ops/api/rules/catalog';
  const owned = [];
  const result = {};
  const send = async (page, method, route, data) => {
    const response = await page.request.fetch(base + route, {method,data,maxRedirects:0});
    return response.status();
  };
  const records = async () => {
    const {profiles,rules} = await read(admin,catalog);
    return {profiles,rules,sources:(await read(admin,'/ops/api/sources')).sources,
      views:(await read(admin,'/ops/api/views')).views};
  };
  const account = async name => (await read(admin,users)).users.find(row => row.username === name);
  // 첫 계정이 만드는 소스를 나머지 두 계정의 유효한 view 입력에도 사용한다.
  const sourceId = '9781';
  const plans = [['source','9781',['ops:read','source:write']],['read','9782',['ops:read']],
    ['rule','9783',['ops:read','rule:write']]];
  const failures = [];
  try {
    for (const [kind,id,scopes] of plans) {
      const username = 'vms_scope_' + kind;
      assert(!await account(username));
      const password = resolveAcceptanceRoleSecrets().operator;
      const disable = users + '/' + username + '/disable';
      owned.unshift(async () => {
        if (!await account(username)) return;
        assert.equal(await send(admin,'POST',disable),200);
        assert.equal((await account(username)).enabled,false);
      });
      assert.equal(await send(admin,'POST',users,{username,password,displayName:'Scope '+kind,
        role:'operator',scopes,enabled:true,mustChangePassword:false}),201);
      const context = await browser.newContext({serviceWorkers:'block'});
      try {
        const blocked = await isolateContext(context,base);
        const page = await context.newPage();
        page.setDefaultTimeout(6000);
        const login = await page.request.post(base+'/login',{form:{username,password},maxRedirects:0});
        assert.equal(login.status(),302);
        const navigation = await page.goto(base+'/ops/sources');
        assert.equal(navigation.status(),200);
        assert.equal(page.url(),base+'/ops/sources');
        const add = page.locator('#add-channel');
        await add.waitFor();
        const locked = await add.isDisabled();
        assert.equal(locked,kind !== 'source');
        const principal = await read(page,'/auth/whoami');
        assert(principal.username === username && principal.role === 'operator');
        assert.deepEqual([...principal.scopes].sort(),scopes);
        const reads = {};
        for (const route of ['/ops/api/sources','/ops/api/views',catalog,users]) {
          reads[route] = await send(page,'GET',route);
          assert.equal(reads[route],route === users ? 403 : 200);
        }
        const writes = {};
        const attempts = [
          ['sources','/ops/api/sources',{sourceId:id,displayName:'Scope input',kind:'webrtc',
            webrtcSourceId:'scope-'+id,enabled:false},'source'],
          ['views','/ops/api/views',{sourceId,viewId:id,displayName:'Scope view',enabled:true,
            allowedOverlayModes:['raw'],maxTiles:2},'source'],
          ['profiles','/lab/analysis/profiles',{id,detector:'yolo',fps:6,maxQueue:1,confidence:0.25,
            nms:0.45,inputWidth:640,inputHeight:640,trackingClasses:['person'],enabled:true},'rule'],
          ['rules','/lab/analysis/rules',{id,enabled:true,ruleKind:'basic',analysis:{classes:['person']},
            event:{type:'presence',minConfidence:0.25,minDurationMs:0,region:{type:'polygon',
              points:[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}]}}},'rule']
        ];
        const before = await records();
        const idField = {sources:'sourceId',views:'viewId',profiles:'id',rules:'id'};
        for (const [key,route,data,writer] of attempts) {
          const matches = row => String(row[idField[key]] ?? row.profileId) === id;
          assert(!before[key].some(matches),key+' collision');
          owned.unshift(async () => {
            if (!(await records())[key].some(matches)) return;
            assert.equal(await send(admin,'DELETE',route+'/'+id),200);
            const remaining = (await records())[key].filter(matches);
            assert(remaining.length === 0 || (writer === 'source' && remaining.every(row => row.enabled === false)));
          });
          const status = await send(page,'POST',route,data);
          const rows = (await records())[key].filter(matches);
          const allowed = writer === kind;
          assert.equal(status,allowed ? 201 : 403,kind+' '+key);
          assert.equal(rows.length,allowed ? 1 : 0);
          writes[key] = {status,stored:rows.length};
        }
        const userWrite = await send(page,'POST',disable);
        assert.equal(userWrite,403);
        const enabled = (await account(username)).enabled;
        assert.equal(enabled,true);
        if (kind==='read') {
          result.routes=await roleRoutes(page,base,'operator');
          result.reset=await resetActiveAccount(admin,page,base,username,password,account);
        }
        await page.close();
        assert.deepEqual(blocked,[]);
        result[kind] = {scopes:principal.scopes,route:navigation.status(),locked,reads,writes,userWrite,enabled};
      } finally {
        await context.close();
      }
    }
  } catch (error) {
    failures.push(error);
  } finally {
    for (const release of owned) {
      try { await release(); } catch (error) { failures.push(error); }
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length) throw new AggregateError(failures,'Scope checks and cleanup');
  return result;
}

// 정제된 판독과 실제 바이트 지문을 남긴다. 토큰·저장소·쿠키는 결과와 실패 문구에 쓰지 않는다.
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
function same(actual,expected,label) {
  assert(isDeepStrictEqual(actual,expected),label);
}
function safeJson(bytes) {
  try { return uniqueResponseJson(typeof bytes==="string" ? bytes : new TextDecoder("utf-8",{fatal:true}).decode(bytes)); } catch { throw Error('Invalid product JSON'); }
}
function ownedFile(file,root) {
  const stat = fs.lstatSync(file);
  assert(stat.isFile() && !stat.isSymbolicLink() && path.dirname(fs.realpathSync(file)) === root,
    'expected a regular file in the owned runtime directory');
  return fs.readFileSync(file);
}
// 검색 색인은 빈 시나리오를 eventType으로 채운다. 기대 요약의 첫 항목을 실제 입력에서 고정한다.
export function seedScopedSearch(storage,eventId,source) {
  return seedEventRecordFixture(storage,{eventId,streamId:source.canonicalSourceKey,
    sourceId:source.sourceId,status:'ended',scenarioName:'person',eventType:'presence',className:'person',
    metadata:{fixtureMarker:'private-users-event-marker'}});
}

function startDirect(selection,runtime) {
  assert(!runtime.fixtureMode && selection.invocationId === runtime.runId && runtime.serverPid > 1);
  const root = fs.realpathSync(runtime.temporaryRoot);
  const {sources} = safeJson(fs.readFileSync(runtime.registrySeedPayloadPaths.sources));
  const {views} = safeJson(fs.readFileSync(runtime.registrySeedPayloadPaths.views));
  const eligible = views.filter(v => v.enabled && v.showEvents);
  const view = eligible.find(v => v.viewId === runtime.auth.defaultViewId);
  const source = sources.find(s => s.enabled && s.sourceId === view?.sourceId);
  const other = eligible.find(v => v.sourceId !== source?.sourceId && sources.some(s => s.enabled && s.sourceId===v.sourceId));
  assert(source?.canonicalSourceKey && view && other,'missing assigned and unassigned source/view');
  const eventId = 'users-scoped-' + runtime.runId;
  const prior = ownedFile(runtime.eventStoragePath,root);
  assert(!prior.includes(eventId),'duplicate direct event seed');
  const event = seedScopedSearch(runtime.eventStoragePath,eventId,source);
  const records = ownedFile(runtime.eventStoragePath,root).toString().split('\n').filter(Boolean).map(safeJson);
  same(records.filter(row => row.eventId === eventId),[event],'owned event not persisted');
  return {root,runtime,view,source,other,event,samples:{}};
}
async function captureHttp(direct,name,response,role,method,route) {
  const url = new URL(response.url());
  assert(url.origin===direct.runtime.httpBase && url.pathname+url.search===route,'response route differs');
  assert(!Object.hasOwn(direct.samples,name),'duplicate direct response');
  const sample = direct.samples[name] = {sequence:Object.keys(direct.samples).length+1,atMs:performance.now(),
    role,method,route:name==='issuance' ? requests+'/{id}/approve' : route,status:response.status()};
  const bytes = await response.body();
  sample.bytes = bytes.length;
  sample.sha256 = sha256(bytes);
  return {bytes,sample};
}
async function directGet(page,direct,name,role,route,status) {
  const response = await page.request.get(direct.runtime.httpBase+route,{maxRedirects:0});
  const observed = await captureHttp(direct,name,response,role,'GET',route);
  assert.equal(observed.sample.status,status,name+' status');
  return observed;
}
export function inviteStorageProjection(bytes,issued) {
  const store = safeJson(bytes);
  const rows = store.invites.filter(i => i.inviteId === issued.inviteId);
  assert(rows.length===1 && rows[0].username===applicant && !rows[0].used,'pending invite store identity');
  const hash = rows[0].tokenHash;
  assert(typeof issued.token==='string' && issued.token.length===64 && !bytes.includes(issued.token) && !JSON.stringify(store).includes(issued.token),'invite material in store');
  const phc = typeof hash==='string' && /^\$(argon2id|argon2i)\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/.exec(hash);
  assert(phc,'missing encoded invite hash');
  const names = store.users.map(u=>u.username).sort();
  assert(!names.includes(applicant),'account existed before valid invitation');
  return {sha256:sha256(bytes),bytes:bytes.length,algorithm:phc[1],inviteRef:sha256(issued.inviteId),
    rawPresent:false,userCount:names.length,usersSha256:sha256(JSON.stringify(names)),targetCount:0};
}
function inviteList({sample,bytes},issued,used) {
  const body = safeJson(bytes);
  same(Object.keys(body),['invites'],'unexpected invite list envelope');
  const rows = body.invites;
  const selected = rows.filter(i=>i.inviteId===issued.inviteId && i.username===applicant);
  assert(selected.length===1 && selected[0].used===used,'listed invite identity or state differs');
  const encoded = JSON.stringify(body);
  assert(!bytes.includes(issued.token) && !encoded.includes(issued.token) &&
    !/passwordHash|passwordHistory|tokenHash|\$argon2|setupUrl|"token"\s*:/i.test(encoded),'invite list exposed protected material');
  return {...sample,inviteRef:sha256(issued.inviteId),used:selected[0].used,rawPresent:false,hashPresent:false};
}
async function inspectPendingInvite(guest,direct,issued,password,pendingList) {
  const file = direct.runtime.auth.usersFile;
  const inspect = name => {
    assert.equal(fs.lstatSync(file).mode & 0o777,0o600,'private auth store permissions');
    return direct.samples[name] = {sequence:Object.keys(direct.samples).length+1,atMs:performance.now(),
      ...inviteStorageProjection(ownedFile(file,direct.root),issued)};
  };
  const pending = inviteList(pendingList,issued,false);
  const stored = inspect('storeBefore');
  const invalid = randomBytes(32).toString('hex');
  assert(invalid!==issued.token);
  const route = '/invite/setup';
  const response = await guest.request.post(direct.runtime.httpBase+route,{
    form:{token:invalid,password,confirm:password},maxRedirects:0});
  const {sample,bytes} = await captureHttp(direct,'invalid',response,'anonymous','POST',route);
  assert.equal(sample.status,401,'unissued token refusal');
  assert(/invalid invite token|초대 토큰을 확인하세요/i.test(bytes.toString()),'invalid invite reason differs');
  const after = inspect('storeAfter');
  same(after.sha256,stored.sha256,'invalid invite changed the authoritative store');
  return {stored,after,pending};
}
const scopedRoute = view => '/client/api/views/'+encodeURIComponent(view)+'/events/search?q=event%3Apresence&limit=1';
async function readSearchDenial(page,direct,role,viewId,status) {
  const {sample,bytes} = await directGet(page,direct,role+'-denied',role,scopedRoute(viewId),status);
  const body = safeJson(bytes);
  const expected = role==='integrator' ? {ok:false,error:'event:read scope required'} :
    {error:role==='viewer'?'Integrator scoped search requires integrator role':'authentication session is required'};
  same(body,expected,'unexpected scoped search denial');
  return {...sample,...expected};
}
const falseFields = ['modelProviderDependency','runtimeProviderCallPerformed','vectorSearchPerformed',
  'sourceUrlIncluded','rawEvidenceIncluded','debugMaterialIncluded','providerMaterialIncluded','featureProvenanceIncluded',
  'internalEvidenceIncluded','encodedClipPathIncluded','ruleEditorIncluded','actionControlsIncluded','eventPostPayloadChanged',
  'webrtcDataChannelSchemaChanged','sseMetadataSchemaChanged','wsMetadataSchemaChanged','rtspOrWebrtcMediaPathChanged'];
export function scopedProjection(bytes,{event,view,source}) {
  const body = safeJson(bytes);
  const expectedItem = {eventId:event.eventId,viewId:view.viewId,digest:{digestId:'integrator-event-1',
    summaryText:'person / presence / ended',eventType:'presence',status:'ended',severity:'normal',
    timelineHint:'ended event',time:event.updateTime}};
  const expected = {ok:true,schema:'media-server.integrator.scoped-event-search.v1',status:'integrator-scoped-event-search',
    route:'/client/api/views/{id}/events/search',role:'integrator',integratorOnly:true,publishedViewScoped:true,
    scopeGate:'event:read',scope:'event:read:'+view.viewId,query:'event:presence',limit:1,offset:0,searchDslValid:true,
    rejectionReason:'',featureSearchIndexBacked:true,indexedEntries:body.indexedEntries,
    ...Object.fromEntries(falseFields.map(key=>[key,false])),
    view:{viewId:view.viewId,displayName:view.displayName,sourceId:source.sourceId,sourceDisplayName:source.displayName,
      sourceKind:source.kind,sourceTags:source.tags??[],ownerGroup:source.ownerGroup??'',showDashboard:view.showDashboard,
      showEvents:view.showEvents,showMetadataSummary:view.showMetadataSummary},
    storage:{provided:true,storageEnabled:true,hasMore:false,error:''},hitCount:1,results:[expectedItem]};
  assert(Number.isSafeInteger(body.indexedEntries) && body.indexedEntries>0,'no indexed events');
  same(body,expected,'scoped response fields, digest or redaction differ');
  // 성공한 원본의 필드 집합과 비노출 값을 별도로 보존한다. URL·원본 사건·인증 자료를 복제하지 않는다.
  const disclosure={keys:Object.keys(body).sort(),viewKeys:Object.keys(body.view).sort(),
    viewId:body.view.viewId,sourceId:body.view.sourceId,storage:body.storage,
    flags:Object.fromEntries(falseFields.map(key=>[key,body[key]]))};
  return {schema:body.schema,scope:body.scope,hitCount:body.hitCount,result:body.results[0],disclosure};
}
// 역할 전환 뒤 만든 추가 세션은 다음 시나리오가 같은 서버를 쓰기 전에 반환한다.
async function compareScopedSearch(admin,guest,direct,password) {
  const base = direct.runtime.httpBase;
  let result;
  const errors = [];
  try {
    const login = await guest.request.post(base+'/login',{form:{username:applicant,password},maxRedirects:0});
    direct.loginStatus = login.status();
    assert.equal(direct.loginStatus,302,'scoped subject login');
    result = await readScopedSearch(admin,guest,direct);
  } catch (error) { errors.push(error); }
  try {
    const logout = await guest.request.post(base+'/logout',{maxRedirects:0});
    direct.logoutStatus = logout.status();
    assert.equal(direct.logoutStatus,302,'scoped subject logout');
    const response = await directGet(guest,direct,'returned','anonymous','/auth/whoami',401);
    assert(safeJson(response.bytes).authenticated===false,'scoped session still authenticated');
    if (result) result.returned = response.sample;
  } catch (error) { errors.push(error); }
  if (errors.length===1) throw errors[0];
  if (errors.length) throw new AggregateError(errors,'Scope readback and session return');
  return result;
}
async function readScopedSearch(admin,guest,direct) {
  const {view,source,event,other} = direct;
  const identity = await directGet(guest,direct,'identity','integrator','/auth/whoami',200);
  const who = safeJson(identity.bytes);
  assert(who.authenticated && who.username===applicant && who.role==='integrator','integrator subject differs');
  same([...who.scopes].sort(),['event:read:'+view.viewId,'metadata:read:'+view.viewId],'integrator scope differs');
  const principal = {...identity.sample,scopes:who.scopes,subjectSha256:sha256(applicant)};
  const crossView = await readSearchDenial(guest,direct,'integrator',other.viewId,403);
  const search = async name => {
    const {sample,bytes} = await directGet(guest,direct,name,'integrator',scopedRoute(view.viewId),200);
    return {...sample,...scopedProjection(bytes,direct)};
  };
  const before = await search('before');
  const manifest = safeJson(fs.readFileSync(new URL('../../frontend/dist/ops/.vite/manifest.json',import.meta.url)));
  const entry = manifest['src/ops.tsx'];
  assert(entry?.isEntry && /^assets\/ops-[\w-]+\.js$/.test(entry.file),'missing Ops bundle entry');
  const assetRoute = '/ops/assets/vms/'+path.basename(entry.file);
  const asset = await directGet(admin,direct,'asset','admin',assetRoute,200);
  const built = fs.readFileSync(new URL('../../frontend/dist/ops/'+entry.file,import.meta.url));
  assert(asset.bytes.length>0 && asset.bytes.equals(built),'served bundle differs from candidate');
  const after = await search('after');
  same(after.sha256,before.sha256,'same scoped search changed after bundle request');
  return {principal,crossView,before,asset:asset.sample,after,input:{viewId:view.viewId,otherViewId:other.viewId,
    eventId:event.eventId,time:event.updateTime,sourceId:source.sourceId,eventSha256:sha256(JSON.stringify(event))}};
}

export async function checkUsers(browser, {runtime}, feature, isolateContext, dir, selection) {
  const base = runtime.httpBase;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const {roles} = JSON.parse(fs.readFileSync(runtime.roleStateMapPath));
  const admin = await browser.newContext({storageState:roles.admin,serviceWorkers:'block'});
  let guest, direct, firstFailure;
  try {
    guest = await browser.newContext({serviceWorkers:'block'});
    const blocked = await Promise.all([admin,guest].map(context => isolateContext(context,base)));
    const [page,visitor] = await Promise.all([admin.newPage(),guest.newPage()]);
    const faults = [];
    for (const surface of [page,visitor]) {
      surface.setDefaultTimeout(6000);
      surface.on('pageerror', () => faults.push('pageerror'));
    }
    direct = selection && startDirect(selection,runtime);
    if (direct) direct.anonymous = await readSearchDenial(visitor,direct,'anonymous',runtime.auth.defaultViewId,401);
    let restore;
    const {accessResult,roleResult,search:scoped} = await withApplicant(
      password => {
        restore=()=>visitor.request.post(base+'/login',{form:{username:applicant,password},maxRedirects:0});
        return checkAccess(page, visitor, base, runtime.auth.defaultViewId, dir, direct, password);
      },
      () => checkRole(page, visitor, runtime.auth.usernames.admin, runtime.auth.defaultViewId, dir, restore),
      direct && (password => compareScopedSearch(page,visitor,direct,password)));
    if (direct) {
      const invite = direct.invite;
      const features = {
        'AUTH-011':{normal:{issuance:direct.samples.issuance,stored:invite.stored,accepted:invite.accepted},
          error:{invalid:direct.samples.invalid,before:invite.stored,after:invite.after},
          boundary:{pending:invite.pending,used:invite.used}},
        'CLIENT-026':{normal:{principal:scoped.principal,input:scoped.input,before:scoped.before},
          error:{anonymous:direct.anonymous,viewer:direct.viewer,crossView:scoped.crossView},
          boundary:{before:scoped.before,asset:scoped.asset,after:scoped.after,returned:scoped.returned}},
      };
      for (const kind of ['normal','error','boundary']) {
        accessResult[kind].direct = Object.fromEntries(Object.entries(features).map(([id,row]) => [id,row[kind]]));
      }
      fs.writeFileSync(path.join(dir,'users-direct.json'),JSON.stringify({schema:'media-server.users-direct.v1',
        invocationId:runtime.runId,serverPid:runtime.serverPid,action:access.id,features,
        loginStatus:direct.loginStatus,logoutStatus:direct.logoutStatus},null,2)+'\n',{mode:0o600,flag:'wx'});
    }
    roleResult.normal.scopeChecks = await checkWriteScopes(browser,page,base,isolateContext);
    roleResult.normal.routes.operator=roleResult.normal.scopeChecks.routes;
    assertRouteAccess(roleResult.normal.routes);
    assert.deepEqual(faults, []);
    assert.deepEqual(blocked.flat(), []);
    return cases.map((test,index) => ({...test,result:'PASS',oracleSha256:feature.files[test.oracle],
      ...(index === 0 ? accessResult : roleResult)}));
  } catch (error) {
    firstFailure = error;
    if (direct && !fs.existsSync(path.join(dir,'users-direct.json'))) {
      try {
        fs.writeFileSync(path.join(dir,'users-direct.json'),JSON.stringify({schema:'media-server.users-direct.v1',
          invocationId:runtime.runId,serverPid:runtime.serverPid,action:access.id,incomplete:true,samples:direct.samples,
          invite:direct.invite,loginStatus:direct.loginStatus,logoutStatus:direct.logoutStatus}),
          {flag:'wx',mode:0o600});
      } catch (saveError) { firstFailure = new AggregateError([error,saveError],'User observation and preservation failed'); }
    }
    throw firstFailure;
  } finally {
    const closed = await Promise.allSettled([admin.close(),guest?.close()]);
    const errors = closed.filter(r=>r.status==='rejected').map(r=>r.reason);
    if (errors.length) throw new AggregateError([firstFailure,...errors].filter(Boolean),'Account context return failed');
  }
}

// 관리자 진입과 별개로 같은 세대의 실제 주체마다 허용 경로와 거부 경로를 읽는다.
export async function checkAssignedAccess(browser, runtime, features, isolateContext) {
  const {roleContext} = await import('./live_browser.mjs');
  const base = runtime.httpBase, view = runtime.auth.defaultViewId;
  const prefix = '/client/api/views/'+encodeURIComponent(view);
  const observations = {};
  for (const role of ['admin','operator','viewer','integrator']) {
    const {context,blocked} = await roleContext(browser,runtime,role,isolateContext);
    const requests = [];
    try {
      const page = await context.newPage();
      const visit = async (route,status) => {
        const response = await page.goto(base+route);
        assert.equal(response.url(),base+route);
        assert.equal(response.status(),status,role+' '+route);
        requests.push({route,status:response.status()});
      };
      const api = async (route,status) => {
        const response = await context.request.get(base+route,{maxRedirects:0});
        assert.equal(response.status(),status,role+' '+route);
        requests.push({route,status:response.status()});
        return response;
      };
      const observed = observations[role] = {role,requests};
      if (role === 'admin') {
        await visit('/ops/users',200);
        await page.locator('#user-form').waitFor({state:'attached'});
      } else if (role === 'operator') {
        await visit('/ops/home',200);
        await api('/ops/api/sources',200);
        await api('/ops/api/users',403);
      } else {
        if (role === 'viewer') {
          await visit('/client/live',200);
          const channels = page.locator('[data-testid="client-live-source-tree"] [data-source-view]');
          await channels.first().waitFor();
          observed.visible = await channels.evaluateAll(nodes => nodes.map(n => n.dataset.sourceView));
          assert.deepEqual(observed.visible,[view]);
        } else {
          await api(prefix+'/events?limit=1',200);
          await api(prefix+'/dashboard',403);
          await visit('/client',403);
        }
        const list = await (await api('/client/api/views',200)).json();
        observed.liveViews = list.views.map(v => v.viewId);
        assert.deepEqual(observed.liveViews,role === 'viewer' ? [view] : []);
        await api('/ops/api/sources',403);
        await api('/lab/runtime/status',403);
      }
    } finally {
      await context.close();
      assert.deepEqual(blocked,[]);
    }
  }
  return features.map((feature,index) => {
    const principal = observations[['operator','viewer','integrator'][index]];
    const c = feature.definition.uiCases[0];
    return [{...c,oracleSha256:feature.files[c.oracle],result:'PASS',normal:principal,
      error:principal.requests.filter(r => r.status===403),boundary:{admin:observations.admin,role:principal.role}}];
  });
}
