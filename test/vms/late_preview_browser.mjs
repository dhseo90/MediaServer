// 파일 용도: 실제 로그아웃과 늦게 전달된 영상 생성 응답의 시간, 서버 자원 반환을 함께 확인한다.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {eventually, observeLocalMedia, resources, roleContext} from './live_browser.mjs';
import {seedRules} from './rule_workspace_browser.mjs';

const responseDelayMs = 5000;
const logoutLimitMs = 3500;
const observationMs = 60_000;
const now = () => Math.round(performance.now());

async function measurePreview(browser, handle, isolate, port, observer, route, selector) {
  const {runtime} = handle;
  const base = runtime.httpBase;
  const context = await browser.newContext({serviceWorkers:'block'});
  const releaseResponse = Promise.withResolvers();
  let alias, timer;
  try {
    const blocked = await isolate(context, base);
    const password = JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles.admin;
    const login = await context.request.post(base+'/login', {
      form:{username:runtime.auth.usernames.admin, password}, maxRedirects:0,
    });
    assert.equal(login.status(), 302);
    assert.deepEqual(await resources(observer,base), {aliases:0, peers:0});
    const flow = await observeLocalMedia(context,runtime,port,blocked);
    const page = await context.newPage();
    let createdAt, submitAt, logoutAt, deliveredAt;
    flow.afterCreate = async (pathname,id) => {
      assert(!alias,'one preview per page');
      alias = pathname+'/'+encodeURIComponent(id);
      createdAt = now();
      await releaseResponse.promise;
      deliveredAt = now();
    };
    await page.exposeFunction('observePreviewLogout', () => {
      submitAt = now();
      timer = setTimeout(releaseResponse.resolve, responseDelayMs);
    });
    page.on('request', req => {
      if (req.method()==='POST' && req.url()===base+'/logout') logoutAt = now();
    });
    await page.goto(base+route);
    await page.locator(selector).click();
    await eventually(()=>Boolean(alias),'preview did not start');
    assert.deepEqual(await resources(observer,base), {aliases:1, peers:1});
    await page.evaluate(() => document.addEventListener('submit', () => window.observePreviewLogout(), {capture:true,once:true}));
    await page.locator('form[action="/logout"] button').click();
    await page.waitForURL(base+'/login');
    const who = await context.request.get(base+'/auth/whoami',{maxRedirects:0});
    assert.equal(who.status(),401);
    assert(submitAt && logoutAt);
    let counts = await resources(observer,base);
    const atLogin = counts;
    let lastActiveAfterLogoutMs = counts.peers || counts.aliases ? now() - logoutAt : null;
    while ((counts.peers || counts.aliases) && now() - logoutAt < observationMs) {
      await delay(500);
      counts = await resources(observer,base);
      if (counts.peers || counts.aliases) lastActiveAfterLogoutMs = now() - logoutAt;
    }
    const naturallyReleased = !counts.peers && !counts.aliases;
    await eventually(()=>Boolean(deliveredAt),'delayed response was never released');
    assert(deliveredAt - submitAt >= responseDelayMs - 2);
    assert.deepEqual(blocked,[]);
    return {route, serverOfferToDeliveryMs:deliveredAt-createdAt, logoutPostMs:logoutAt-submitAt,
      atLogin, lastActiveAfterLogoutMs, naturallyReleased, finalCounts:counts};
  } finally {
    clearTimeout(timer);
    releaseResponse.resolve();
    try {
      if (alias) {
        // 브라우저와 같은 시험 계정의 독립 로그인으로 관측을 마친 뒤에만 잔여 자원을 반환한다.
        const result = await observer.delete(base+alias,{headers:{Origin:base},maxRedirects:0});
        assert([200,404].includes(result.status()),'test cleanup failed: '+result.status());
        assert.deepEqual(await resources(observer,base),{aliases:0,peers:0});
      }
    } finally { await context.close(); }
  }
}

export async function checkLatePreview(browser,handle,isolate,port) {
  const admin = await roleContext(browser,handle.runtime,'admin',isolate);
  try {
    await seedRules(admin.context.request,handle.runtime.httpBase);
    const issues = [];
    for (const [route,selector] of [
      ['/ops/sources','[data-view-channel="9001"]'],
      ['/ops/rules','[data-ops-rule-action="view-va"][data-ops-rule-id="7101"]'],
    ]) {
      const result = await measurePreview(browser,handle,isolate,port,admin.context.request,route,selector);
      console.log('late preview',JSON.stringify(result));
      if (result.logoutPostMs > logoutLimitMs) issues.push(route+' logout exceeded '+logoutLimitMs+'ms');
      if (!result.naturallyReleased) issues.push(route+' server session still present after '+observationMs+'ms');
    }
    assert.deepEqual(issues,[]);
  } finally { await admin.context.close(); }
}
