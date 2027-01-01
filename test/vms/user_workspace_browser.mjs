// 파일 용도: 실제 관리자 세션에서 계정의 역할·카메라·직접 입력 보호와 네 보기의 경계를 확인한다.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {roleContext} from './live_browser.mjs';
import {readAccountRow} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {photograph} from './management_browser.mjs';

export async function checkUserWorkspace(browser,{runtime},isolate){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const base=runtime.httpBase,url=base+'/ops/users',users=base+'/ops/api/users';
  const account=runtime.auth.usernames.viewer,admin=runtime.auth.usernames.admin;
  const accounts=async()=>(await (await context.request.get(users)).json()).users;
  const record=async()=>(await accounts()).find(r=>r.username===account);
  try{
    const page=await context.newPage(),failures=[],writes=[];
    page.setDefaultTimeout(4000);
    page.on('pageerror',e=>{failures.push(e.name);console.error(e.message.slice(0,120));});
    page.on('request',r=>{if(r.method()==='PUT'&&r.url()===users+'/'+account)writes.push(r.postDataJSON().scopes);});
    const check=async(label,ok)=>{if(!ok)failures.push(label);console.log(label,ok?'PASS':'FAIL');};
    const task=key=>page.locator('[data-users-jump="'+key+'"]');
    const panel=key=>page.locator('[data-access-task="'+key+'"]');
    const pick=who=>page.locator('[data-user-view="'+who+'"]');
    const go=async()=>{await page.goto(url);await pick(account).waitFor();};
    const edit=async()=>{
      await pick(account).click();
      const button=page.locator('#user-edit-selected');
      if(await button.isVisible())await button.click();
    };
    const form=page.locator('#user-form'),display=form.locator('[name=displayName]');
    const save=page.locator('#user-save-selected'),scopes=form.locator('[name=scopes]');
    const allow=async()=>{if(!await scopes.isVisible())await page.locator('#user-advanced > summary').click();};
    for(const role of ['viewer','operator']){
      const denied=await roleContext(browser,runtime,role,isolate);
      try{
        const restricted=await denied.context.newPage();
        assert.equal((await restricted.goto(url)).status(),403);
        assert.equal((await denied.context.request.get(users,{maxRedirects:0})).status(),403);
        assert.equal(await restricted.locator('#user-form,[data-user-view]').count(),0);
        assert.deepEqual(denied.blocked,[]);
      }finally{await denied.context.close();}
    }
    console.log('viewer/operator denied');
    const post=await context.request.post(base+'/client/api/access-requests',{data:{username:'pending8',reason:'관제 근무',viewId:'9001'},headers:{Origin:base}});
    assert.equal(post.status(),201);
    await go();
    await task('requests').locator('strong').waitFor();
    await check('exclusive account view',await panel('users').isVisible() && !(await panel('invites').isVisible()) &&
      !(await panel('requests').isVisible()) && !(await panel('audit').isVisible()));
    await task('requests').click();
    await page.locator('[data-request-approve]').first().waitFor();
    const choice=page.locator('select[data-request-approve-view]').first();
    await check('request camera name',await choice.isVisible() && (await choice.innerText()).includes('정문'));
    assert.equal(await task('requests').getAttribute('data-count'),'1');
    await task('users').click();
    await edit();
    await check('advanced custom scopes',!(await scopes.isVisible()));
    await allow();
    const explicit=['view:read:9001','dashboard:read:9001'];
    await scopes.fill(explicit.join('\n'));
    await form.locator('[data-assignment-view][value="9002"]').check();
    assert.match(await page.locator('#user-effective-scopes').innerText(),/직접 입력한 권한 2개|2 custom scopes/);
    const saved=page.waitForResponse(r=>r.request().method()==='PUT' && r.url()===users+'/'+account);
    await save.click();
    assert.equal((await saved).status(),200);
    await page.locator('#user-detail-panel').waitFor({state:'hidden'});
    assert.deepEqual(writes,[explicit]);
    assert.deepEqual((await record()).scopes,explicit);
    console.log('explicit scopes retained');
    await edit();
    await display.fill('입력 보존');
    let asked=false;
    page.once('dialog',async d=>{asked=true;await d.dismiss();});
    await page.locator('#user-close').click();
    await check('discard confirmation',asked && await display.isVisible() && await display.inputValue()==='입력 보존');
    await page.locator('#refresh-btn').click();
    assert.equal(await display.inputValue(),'입력 보존');
    page.once('dialog',d=>d.accept());
    await page.locator('#user-close').click();
    const reader=await readAccountRow(pick(account));
    assert.equal(reader.username,account);
    assert.equal(reader.name,(await record()).displayName);
    const clone=await pick(account).evaluateHandle(button=>{
      const row=button.closest('tr').cloneNode(true);
      row.querySelector('.user-name small').textContent='@mismatch';
      return row.querySelector('[data-user-view]');
    });
    await assert.rejects(()=>readAccountRow(clone),/account row identity mismatch/);
    console.log('reader rejected mismatched account');
    await photograph(page,'list');
    await pick(account).click();
    await photograph(page,'detail');
    await page.locator('#user-advanced > summary').click();
    await page.locator('#user-saved-scopes strong').waitFor();
    await page.locator('#user-advanced > summary').click();
    await page.locator('#user-edit-selected').click();
    await display.fill('관제실 근무자');
    await photograph(page,'edit');
    const before=await record();
    const changed=await context.request.put(users+'/'+account,{headers:{Origin:base},
      data:{username:account,displayName:'다른 관리자가 변경',role:before.role,scopes:before.scopes,
        enabled:before.enabled,mustChangePassword:before.mustChangePassword,viewId:'9001'}});
    assert.equal(changed.status(),200);
    await save.click();
    await page.locator('#status').filter({hasText:/계정이 변경|Account changed/}).waitFor();
    assert.equal((await record()).displayName,'다른 관리자가 변경');
    assert.equal(await display.inputValue(),'관제실 근무자');
    assert.equal(writes.length,1);
    await photograph(page,'failure');
    page.once('dialog',d=>d.accept());
    await page.locator('#user-close').click();
    await page.locator('#user-find').fill('일치하지 않는 이름 846351');
    await page.locator('#user-no-match').waitFor();
    await photograph(page,'empty');
    await task('requests').click();
    await photograph(page,'requests');
    await choice.selectOption('9002');
    const issued=page.waitForResponse(r=>r.url().endsWith('/approve') && r.request().method()==='POST');
    await page.locator('[data-request-approve]').first().click();
    const response=await issued;
    assert.equal(response.status(),200);
    assert.deepEqual(response.request().postDataJSON(),{viewId:'9002'});
    await page.locator('#request-invite-output').waitFor();
    await page.locator('[data-users-jump=requests][data-count="0"]').waitFor();
    await task('invites').click();
    assert.equal(await page.locator('#request-invite-output').textContent(),'');
    assert(!/tokenHash|passwordHash|sessionId|invite\/setup\?token/i.test(await page.locator('#vms-main-content').innerText()));
    await photograph(page,'invites');
    await task('audit').click();
    assert(await panel('audit').isVisible());
    await photograph(page,'audit');
    const data=await accounts();
    assert(!/tokenHash|passwordHash|sessionId|passwordHistory/i.test(JSON.stringify(data)));
    assert.deepEqual(data.filter(row=>row.role==='admin'&&row.enabled).map(row=>row.username),[admin]);
    // 같은 브라우저의 두 편집기에서 첫 쓰기가 아직 응답을 받지 못한 상태를 만든다.
    const other=await context.newPage();
    other.setDefaultTimeout(4000);
    await go();
    await other.goto(url);
    for(const [tab,value] of [[page,'첫 저장'],[other,'두 번째 저장']]){
      await tab.locator('[data-user-edit="'+account+'"]').click();
      await tab.locator('#user-form [name=displayName]').fill(value);
    }
    const path=users+'/'+account;
    let unlock,started;
    const held=new Promise(resolve=>{unlock=resolve;});
    const waiting=new Promise(resolve=>{started=resolve;});
    await page.route(path,async route=>{started();await held;await route.continue();},{times:1});
    const second=[];
    other.on('request',r=>{if(r.url()===path && r.method()==='PUT')second.push(1);});
    await save.click();
    await waiting;
    try{
      await other.locator('#user-save-selected').click();
      await other.waitForFunction(async()=>document.querySelector('#user-detail-panel').hidden ||
        (await navigator.locks.query()).pending.length>0);
    }finally{unlock();}
    await page.locator('#user-detail-panel').waitFor({state:'hidden'});
    await other.locator('#vms-main-content[aria-busy]').waitFor({state:'detached'});
    await check('concurrent account write blocked',!second.length && (await record()).displayName==='첫 저장' &&
      await other.locator('#user-detail-panel').isVisible());
    await other.close();
    // 초기화가 시작된 뒤 예전 계정 내용이 늦게 도착해도 변경 요구를 풀 수 없다.
    assert.equal((await record()).mustChangePassword,false);
    await pick(account).click();
    await page.locator('[data-user-reset-password="'+account+'"]').click();
    const nextPassword=randomUUID()+'Aa1!';
    await page.locator('#user-reset-password').fill(nextPassword);
    await page.locator('#user-reset-password-confirm').fill(nextPassword);
    const stale=await context.newPage();
    stale.setDefaultTimeout(4000);
    await stale.goto(url);
    await stale.locator('[data-user-edit="'+account+'"]').click();
    await stale.locator('#user-form [name=displayName]').fill('초기화 직전 편집');
    const resetRelease=Promise.withResolvers(),putRelease=Promise.withResolvers();
    const attempted=Promise.withResolvers();
    let staleWrite=false;
    await page.route(path+'/reset-password',async route=>{
      await resetRelease.promise;
      await route.continue();
    },{times:1});
    await stale.route(path,async route=>{
      staleWrite=true;
      attempted.resolve();
      await putRelease.promise;
      await route.continue();
    },{times:1});
    page.once('dialog',d=>d.accept());
    try{
      await Promise.all([
        page.waitForRequest(r=>r.url()===path+'/reset-password' && r.method()==='POST'),
        page.locator('#user-reset-password-button').click()
      ]);
      await stale.locator('#user-save-selected').click();
      await Promise.race([
        attempted.promise,
        stale.waitForFunction(async()=>(await navigator.locks.query()).pending.some(lock=>lock.name==='ops-user-edit'))
      ]);
      resetRelease.resolve();
      await page.locator('#user-reset-password-status').filter({hasText:'초기화 완료'}).waitFor();
    }finally{resetRelease.resolve();putRelease.resolve();}
    await stale.locator('#vms-main-content[aria-busy]').waitFor({state:'detached'});
    await check('reset still requires password change',(await record()).mustChangePassword===true && !staleWrite);
    await stale.close();
    for(const username of ['first8','second8']){
      const request=await context.request.post(base+'/client/api/access-requests',
        {data:{username,reason:'카메라 배정',viewId:'9001'},headers:{Origin:base}});
      assert.equal(request.status(),201);
    }
    await go();
    await task('requests').click();
    const pending=who=>page.locator('#access-requests-body tr').filter({hasText:who});
    await pending('first8').locator('select').selectOption('9002');
    await pending('second8').locator('select').selectOption('9003');
    await pending('first8').locator('[data-request-approve]').click();
    await page.locator('[data-users-jump=requests][data-count="1"]').waitFor();
    await check('other pending selection retained',await pending('second8').locator('select').inputValue()==='9003');
    const records=Array.from({length:200},(_,i)=>({...before,username:'operator-'+i,displayName:'사용자 '+i}));
    await page.route(users,route=>route.fulfill({json:{users:records}}));
    await page.goto(url);
    await pick('operator-199').waitFor();
    console.log('200 accounts',await page.evaluate(()=>Math.round(performance.now())),'ms');
    await page.locator('[data-user-edit="operator-199"]').click();
    assert(await display.isEditable());
    await page.route(base+'/auth/whoami',route=>route.fulfill({status:403}));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await form.waitFor({state:'detached'});
    assert.equal(await page.locator('header .account-name:not(:empty),[data-user-view]').count(),0);
    console.log('conflict blocked, assigned camera verified, revoked identity removed');
    assert.deepEqual(failures,[]);
    assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
