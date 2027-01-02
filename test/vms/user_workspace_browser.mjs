// 파일 용도: 실제 관리자 세션에서 계정의 역할·카메라·직접 입력 보호와 네 보기의 경계를 확인한다.
import assert from 'node:assert/strict';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';
import {roleContext} from './live_browser.mjs';
import {readAccountRow} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {compactCells} from './management_display_browser.mjs';
import {photograph,photographAudit,photographDisclosure,verifyRevertedEdit} from './management_browser.mjs';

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
      assert(await display.isEditable());
    };
    const form=page.locator('#user-form'),display=form.locator('[name=displayName]');
    const save=page.locator('#user-save-selected'),scopes=form.locator('[name=scopes]');
    const allow=async()=>{if(!await scopes.isVisible())await page.locator('#user-advanced > summary').click();};
    const camerasByRole=new Map();
    for(const role of ['viewer','operator']){
      const denied=await roleContext(browser,runtime,role,isolate);
      try{
        const visible=await denied.context.request.get(base+'/client/api/views');
        assert.equal(visible.status(),200);
        camerasByRole.set(role,(await visible.json()).views.map(view=>view.displayName));
        const restricted=await denied.context.newPage();
        assert.equal((await restricted.goto(url)).status(),403);
        assert.equal((await denied.context.request.get(users,{maxRedirects:0})).status(),403);
        assert.equal(await restricted.locator('#user-form,[data-user-view]').count(),0);
        assert.deepEqual(denied.blocked,[]);
      }finally{await denied.context.close();}
    }
    console.log('viewer/operator denied');
    const names={operator:'권민서',viewer:'이서준',integrator:'시설 통합 연동'};
    for(const row of await accounts()){
      if(!names[row.role])continue;
      const changed=await context.request.put(users+'/'+encodeURIComponent(row.username),{headers:{Origin:base},
        data:{displayName:names[row.role],role:row.role,enabled:row.enabled,
          mustChangePassword:row.mustChangePassword,scopes:row.scopes}});
      assert.equal(changed.status(),200);
    }
    const post=await context.request.post(base+'/client/api/access-requests',{data:{
      username:'night.desk',displayName:'야간 안내 데스크',reason:'정문 야간 출입 확인',viewId:'9001'},headers:{Origin:base}});
    assert.equal(post.status(),201);
    const requestRecord=(await (await context.request.get(base+'/ops/api/access-requests')).json()).accessRequests
      .find(item=>item.username==='night.desk');
    assert(requestRecord.createdAt);
    const localTime=value=>page.evaluate(input=>new Date(input).toLocaleString(
      document.documentElement.lang==='en'?'en-US':'ko-KR',{dateStyle:'short',timeStyle:'short'}),value);
    await go();
    await task('requests').locator('strong').waitFor();
    await page.locator('#view-assignment-options [data-assignment-view]').first().waitFor({state:'attached'});
    const allViews=(await (await context.request.get(base+'/client/api/views')).json()).views;
    assert(allViews.length>1);
    for(const [role,names] of camerasByRole){
      const cameraCell=page.locator('[data-cameras="'+runtime.auth.usernames[role]+'"]');
      const shown=(await cameraCell.textContent()).trim();
      const actual=shown==='전체'||shown==='All cameras'?allViews.map(view=>view.displayName):
        ['없음','None'].includes(shown)?[]:shown.split(', ');
      await check(role+' camera access matches signed-in server response',
        JSON.stringify(actual.sort())===JSON.stringify(names.sort()));
    }
    const grid=page.locator('#users-body');
    async function unbrokenRows(){
      return grid.locator('tr[data-account]').evaluateAll(rows=>rows.every(row=>
        [row.cells[1].querySelector('strong'),row.cells[3].querySelector('span')].every(label=>{
          const range=document.createRange();
          range.selectNodeContents(label);
          const box=label.closest('td').getBoundingClientRect();
          const lines=[...range.getClientRects()];
          return lines.length===1 && lines[0].width>0 && lines[0].left>=box.left-1 &&
            lines[0].right<=box.right+1;
        })));
    }
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      await check('role and state one line '+width,await unbrokenRows());
    }
    await pick(account).click();
    await check('selected account immediately editable',await display.isEditable());
    await page.locator('#user-close').click();
    await page.setViewportSize({width:1440,height:900});
    await check('exclusive account view',await panel('users').isVisible() && !(await panel('invites').isVisible()) &&
      !(await panel('requests').isVisible()) && !(await panel('audit').isVisible()));
    await task('requests').click();
    await page.locator('[data-request-approve]').first().waitFor();
    const choice=page.locator('select[data-request-approve-view]').first();
    await check('request camera name',await choice.isVisible() && (await choice.innerText()).includes('정문'));
    assert.equal(await task('requests').getAttribute('data-count'),'1');
    const row=choice.locator('xpath=ancestor::tr');
    assert.equal((await row.locator('td').nth(3).innerText()).trim(),'정문');
    assert.equal((await row.locator('td').nth(6).innerText()).trim(),await localTime(requestRecord.createdAt));
    const beforeApproval=(await page.locator('html').getAttribute('lang'))==='en'?
      'No sign-in, session or channel access before approval':'승인 전: 로그인/세션/채널 권한 없음';
    assert.equal((await row.innerText()).split(beforeApproval).length-1,1);
    assert(await row.locator('[data-request-approve]').evaluate(button=>
      getComputedStyle(button).backgroundColor!==getComputedStyle(button.parentElement.querySelector('[data-request-reject]')).backgroundColor));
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
    await check('compact list',await compactCells(page,'#users-body',['', '', '시청 채널']));
    await pick(account).click();
    await photograph(page,'detail');
    await page.locator('#user-advanced > summary').click();
    await page.locator('#user-saved-scopes strong').waitFor();
    await page.locator('#user-advanced > summary').click();
    assert(await display.isEditable());
    await verifyRevertedEdit(page,display);
    await display.fill('이서준 · 관제실');
    await photograph(page,'edit');
    await photographDisclosure(page,'#user-advanced','advanced');
    const before=await record();
    const changed=await context.request.put(users+'/'+account,{headers:{Origin:base},
      data:{username:account,displayName:'이서준 · 야간 관제',role:before.role,scopes:before.scopes,
        enabled:before.enabled,mustChangePassword:before.mustChangePassword,viewId:'9001'}});
    assert.equal(changed.status(),200);
    await save.click();
    await page.locator('#status').filter({hasText:/계정이 변경|Account changed/}).waitFor();
    assert.equal((await record()).displayName,'이서준 · 야간 관제');
    assert.equal(await display.inputValue(),'이서준 · 관제실');
    assert.equal(writes.length,1);
    await photograph(page,'failure');
    page.once('dialog',d=>d.accept());
    await page.locator('#user-close').click();
    await page.locator('#user-find').fill('일치하지 않는 이름 846351');
    await page.locator('#user-no-match').waitFor();
    await photograph(page,'empty');
    await task('requests').click();
    const titleInsets=async key=>{
      const insets=[];
      for(const width of [390,1440]){
        await page.setViewportSize({width,height:width===390?844:900});
        insets.push(await panel(key).evaluate(section=>Math.round(
          section.querySelector('h2').getBoundingClientRect().top-section.getBoundingClientRect().top)));
      }
      return insets;
    };
    const requestInsets=await titleInsets('requests');
    await photograph(page,'requests');
    await check('compact requests',await compactCells(page,'#access-requests-body',['계정명', '이름', '연락처', '채널', '사유', '', '요청']));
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
    assert(!/토큰|해시|token|hash/i.test(await panel('invites').innerText()));
    const issuedRow=page.locator('#invite-list-body tr').filter({hasText:'night.desk'});
    const issuedEntry=(await (await context.request.get(base+'/ops/api/invites')).json()).invites
      .find(item=>item.username==='night.desk');
    assert.equal((await issuedRow.locator('td').nth(3).innerText()).trim(),'중앙 공원');
    assert.equal((await issuedRow.locator('td').nth(5).innerText()).trim(),await localTime(issuedEntry.expiresAt));
    const issueForm=page.locator('#invite-create-form');
    assert.equal(await issueForm.locator('[name=viewId] option[value="9002"]').textContent(),'중앙 공원');
    assert.equal(await issueForm.locator('[name=ttlSeconds]').inputValue(),'86400');
    await photograph(page,'invites');
    await check('compact invites',await compactCells(page,'#invite-list-body',['계정명', '이름', '', '채널', '', '만료', '발급']));
    const inviteInsets=await titleInsets('invites');
    console.log('title insets',requestInsets,inviteInsets);
    await check('invitation title inset',inviteInsets.every((v,i)=>v>=12&&Math.abs(v-requestInsets[i])<=1));
    await issueForm.locator('[name=username]').fill('east.desk');
    await issueForm.locator('[name=viewId]').selectOption('9002');
    await issueForm.locator('[name=ttlSeconds]').selectOption('custom');
    await issueForm.locator('[name=duration]').fill(String(1/60));
    const created=page.waitForResponse(r=>r.request().method()==='POST' && r.url()===base+'/ops/api/invites');
    await issueForm.locator('[type=submit]').click();
    const inviteResponse=await created;
    assert.equal(inviteResponse.status(),201);
    assert.deepEqual(inviteResponse.request().postDataJSON(),{
      username:'east.desk',displayName:'',role:'viewer',viewId:'9002',ttlSeconds:60});
    await page.locator('#invite-create-output').waitFor();
    await page.locator('#vms-main-content[aria-busy]').waitFor({state:'detached'});
    await task('audit').click();
    assert(await panel('audit').isVisible());
    assert.equal(await page.locator('#invite-create-output').textContent(),'');
    await photograph(page,'audit');
    const history=await page.locator('#user-audit-list').innerText();
    await check('audit actor role',history.includes('작업자 admin · 관리자'));
    await check('readable audit fields',!/inviteId|scopesCount|failedLoginCount|Changed|invite-create|user:|invite:|request:/.test(history));
    const fields=await page.locator('#user-audit-list').evaluate(async list=>{
      const sample=document.createElement('div');
      sample.className='audit-entry-meta';
      sample.innerHTML='<span>Changed inviteId, scopesCount, failedLoginCount, newField_8</span>';
      list.append(sample);
      await new Promise(done=>requestAnimationFrame(done));
      const text=sample.innerText;
      sample.remove();
      return text;
    });
    await check('known and unknown audit fields',fields==='변경 초대 번호, 권한 수, 로그인 실패 횟수, newField_8');
    await photographAudit(page);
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
    const nextPassword=generateTestPassword(account);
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
    const records=Array.from({length:200},(_,i)=>({...before,username:'operator-'+i,role:'operator',
      displayName:'수도권 통합관제센터 야간 당직 운영 담당자 '+i}));
    await page.route(users,route=>route.fulfill({json:{users:records}}));
    await page.goto(url);
    await pick('operator-199').waitFor();
    console.log('200 accounts',await page.evaluate(()=>Math.round(performance.now())),'ms');
    for(const width of [320,390]){
      await page.setViewportSize({width,height:844});
      await check('200 long account names keep role and state on one line '+width,await unbrokenRows());
    }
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
