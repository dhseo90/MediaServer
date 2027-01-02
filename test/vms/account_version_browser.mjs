// 파일 용도: 두 관리자의 계정 편집과 비밀번호·로그인 상태 변경을 임시 서버에서 대조한다.
import assert from 'node:assert/strict';
import {roleContext} from './live_browser.mjs';
import {generateTestPassword} from '../../scripts/internal/test_password.mjs';

export async function checkVersions(browser,{runtime},isolate){
  const base=runtime.httpBase,users=base+'/ops/api/users',headers={Origin:base};
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const account='version-check',endpoint=users+'/'+account,second='version-admin';
  const create=async(username,role)=>{
    const password=generateTestPassword(username);
    const r=await context.request.post(users,{headers,data:{username,role,password,mustChangePassword:false}});
    assert.equal(r.status(),201);
    return password;
  };
  const read=async()=> (await (await context.request.get(users)).json()).users.find(u=>u.username===account);
  const write=(key,data,api=context.request)=>api.fetch(endpoint+key,{method:key?'POST':'PUT',headers,data});
  const clients=[];
  const login=async(username,password)=>{
    const client=await browser.newContext();
    clients.push(client);
    const result=await client.request.post(base+'/login',{form:{username,password},maxRedirects:0});
    return {client,status:result.status()};
  };
  try{
    const password=await create(account,'viewer');
    const admin=await login(second,await create(second,'admin'));
    assert.equal(admin.status,302);
    const before=await read();
    const wrong=await login(account,generateTestPassword(account));
    assert.notEqual(wrong.status,302);
    assert.equal((await read()).editVersion,before.editVersion);
    const ok=await login(account,password);
    assert.equal(ok.status,302);
    assert.equal((await read()).editVersion,before.editVersion);
    for(const role of ['operator','viewer']){
      const peer=await roleContext(browser,runtime,role,isolate);
      try{
        for(const path of ['/auth/whoami','/client/api/views','/ops/api/users']){
          const r=await peer.context.request.get(base+path);
          if(path==='/ops/api/users')assert.equal(r.status(),403);
          assert(!(await r.text()).includes('editVersion'));
        }
      }finally{await peer.context.close();}
    }
    const previous=before.editVersion??'missing';
    const first=await write('',{displayName:'First'});
    assert.equal(first.status(),200);
    const saved=await read();
    const codes=[];
    for(const action of ['','/disable','/enable','/reset-password']){
      const data=action==='/reset-password'?{password:generateTestPassword(account)}:{displayName:'Stale'};
      codes.push((await write(action,{...data,editVersion:previous},admin.client.request)).status());
    }
    console.log('stale results',codes.join(' '));
    assert.deepEqual(codes,[409,409,409,409]);
    assert.deepEqual(await read(),saved);
    assert(before.editVersion&&saved.editVersion!==previous);
    assert.equal((await first.json()).user.editVersion,saved.editVersion);
    for(const editVersion of [null,42,'',false])assert.equal((await write('',{editVersion,displayName:'Bad'})).status(),409);
    assert.deepEqual(await read(),saved);
    for(const key of ['/disable','/enable','/reset-password','/reset-password']){
      const {editVersion}=await read();
      const response=await write(key,{editVersion,...(key==='/reset-password'?{password:generateTestPassword(account)}:{})});
      assert.equal(response.status(),200);
      assert.notEqual((await read()).editVersion,editVersion);
    }
    const page=await context.newPage();
    page.setDefaultTimeout(4000);
    await page.goto(base+'/ops/users');
    await page.locator('[data-user-edit="'+account+'"]').click();
    const field=page.locator('#user-form [name=displayName]');
    await field.fill('Local draft');
    let prompted=0,answer=false;
    page.on('dialog',async dialog=>{
      assert.match(dialog.message(),/다시 불러|reload/i);
      prompted++;
      if(answer)await dialog.accept();else await dialog.dismiss();
    });
    await page.route(endpoint,async route=>{
      const data=route.request().postDataJSON();
      assert.equal(data.editVersion,(await read()).editVersion);
      assert.equal((await write('',{displayName:'Remote',editVersion:data.editVersion},admin.client.request)).status(),200);
      await route.continue();
    },{times:1});
    const [refused]=await Promise.all([page.waitForResponse(r=>r.url()===endpoint&&r.request().method()==='PUT'),
      page.click('#user-save-selected')]);
    assert.equal(refused.status(),409);
    await page.locator('#vms-main-content[aria-busy]').waitFor({state:'detached'});
    assert.equal(prompted,1);
    assert.equal(await field.inputValue(),'Local draft');
    assert.equal((await read()).displayName,'Remote');
    answer=true;
    await page.click('#user-save-selected');
    await page.waitForFunction(()=>document.querySelector('#user-form [name=displayName]').value==='Remote');
    assert.equal(prompted,2);
    assert.deepEqual(blocked,[]);
    console.log('two administrators, legacy requests, activity, reset, draft and reload PASS');
  }finally{
    await Promise.all(clients.map(c=>c.close()));
    await context.close();
  }
}
