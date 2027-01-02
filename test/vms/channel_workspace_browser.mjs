// 파일 용도: 카메라 상세 전환, 미리보기 반환과 부분 저장의 실제 요청 순서를 확인한다.
import {compactCells,channelNotice,metricPairs} from './management_display_browser.mjs';
import assert from 'node:assert/strict';
import {roleContext,observeLocalMedia,eventually,resources,released} from './live_browser.mjs';
import {readableRow} from './channels_browser.mjs';
import {photograph,photographAudit,photographDisclosure,verifyRevertedEdit} from './management_browser.mjs';

export async function checkChannelWorkspace(browser,{runtime},isolate,port){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  try{
    const flow=await observeLocalMedia(context,runtime,port,blocked);
    const page=await context.newPage(),calls=[],failures=[];
    page.setDefaultTimeout(3500);
    page.on('pageerror',error=>{console.error(error.name,error.message.slice(0,100));failures.push(error.name);});
    page.on('request',req=>calls.push(req.method()+' '+new URL(req.url()).pathname));
    const row=id=>page.locator('[data-view-channel="'+id+'"]');
    const name=page.locator('#channel-form [name=displayName]');
    const check=async(label,fn)=>{
      try{await fn();console.log(label,'PASS');}
      catch(e){failures.push(label);console.error(label,e.message.split('\n')[0]);}
    };
    const base=runtime.httpBase;
    await check('reverted camera after file discovery',async()=>{
      const remote=await context.newPage();
      try{
        await remote.route(base+'/ops/api/sources',async route=>{
          const response=await route.fetch(),json=await response.json();
          const item=json.sources.find(s=>s.sourceId==='9001');
          item.kind='rtsp';item.rtspUrl='rtsp://video.invalid/east';delete item.file;
          await route.fulfill({response,json});
        });
        await remote.route(base+'/lab/files',route=>route.fulfill({json:{files:['west.mp4']}}));
        await remote.goto(base+'/ops/sources');
        await remote.locator('[data-view-channel="9001"]').click();
        await remote.waitForFunction(()=>document.querySelector('#channel-file-select')?.value==='west.mp4');
        await verifyRevertedEdit(remote,remote.locator('#channel-form [name=displayName]'));
      }finally{await remote.close();}
    });
    await check('masked camera address',async()=>{
      const probe=await context.newPage();
      probe.setDefaultTimeout(3500);
      try{
        await probe.goto(base+'/ops/sources');
        await probe.locator('[data-view-channel="9001"]').click();
        const address=probe.locator('#channel-form [name=rtspUrl]');
        await probe.locator('#channel-form [name=kind]').selectOption('rtsp');
        const path='rtsp://video.invalid/동관•출입구';
        await address.fill(path);
        await check('address punctuation',async()=>assert.equal(await address.inputValue(),path));
        const secret=crypto.randomUUID(),url='rtsp://camera:'+secret+'@video.invalid:554/entry';
        await address.fill(url);
        await address.blur();
        assert(await address.evaluate(e=>e.type!=='password' && e.value.endsWith('@video.invalid:554/entry') &&
          !e.value.includes('camera') && !e.value.includes('-')),'address cannot be verified safely');
        const reveal=probe.locator('[data-reveal-address="rtspUrl"]');
        await reveal.click();
        assert(await address.inputValue()===url,'incorrect unmasked value');
        await reveal.click();
        assert(!(await address.inputValue()).includes(secret));
        const masked=await address.inputValue();
        await address.fill(masked.replace('@',''));
        await check('mask delimiter edit',async()=>{
          assert((await address.inputValue())===masked,'removed delimiter leaked a mask into the address');
          assert(await address.evaluate(el=>!new FormData(el.form).get(el.name).includes('••••')),'mask reached FormData');
        });
        await check('partial mask with removed delimiter',async()=>{
          for(const count of [1,2,3]){
            await address.fill(masked.replace('•'.repeat(count)+'@',''));
            assert(await address.inputValue()===masked,'partial mask reached the address');
            assert(await address.evaluate(el=>!new FormData(el.form).get(el.name).includes('•')),'partial mask reached FormData');
          }
        });
        await address.fill(url);
        let matched=false;
        await probe.route(base+'/ops/api/sources/9001',async r=>{
          if(r.request().method()!=='PUT')return r.continue();
          matched=r.request().postDataJSON().rtspUrl===url;
          await r.fulfill({status:409,json:{error:'conflict'}});
        });
        await probe.locator('#channel-save-selected').click();
        await eventually(()=>matched,'address in save payload differs');
      }finally{await probe.close();}
    });
    const retry=await context.newPage();
    await retry.goto(base+'/ops/sources');
    await retry.locator('[data-view-channel="9001"]').click();
    await retry.waitForFunction(()=>document.querySelector('#channel-preview video')?.currentTime>0);
    const [owned]=[...flow.sessions.keys()];
    assert(owned.startsWith('/client/api/views/9001/webrtc/session/'));
    let rejected=0;
    await retry.route(base+owned,r=>{
      if(r.request().method()!=='DELETE')return r.fallback();
      rejected++;
      return r.fulfill({status:503});
    });
    await retry.locator('[data-view-channel="9002"]').click();
    await check('unverified release blocks next camera',async()=>{
      await eventually(()=>rejected>=2||flow.sessions.size>1,'missing release retry');
      assert.equal(flow.sessions.size,1);
      assert(rejected>=2);
    });
    await retry.unroute(base+owned);
    await retry.locator('#channel-close').click();
    await eventually(async()=>(await resources(context.request,base)).peers===0,'released retry still active');
    await retry.close();

    const late=await context.newPage();
    let continueOffer,offered;
    const waitOffer=new Promise(resolve=>{offered=resolve;});
    const waitSwitch=new Promise(resolve=>{continueOffer=resolve;});
    flow.afterCreate=async()=>{
      flow.afterCreate=undefined;
      offered();
      await waitSwitch;
    };
    await late.goto(base+'/ops/sources');
    await late.locator('[data-view-channel="9001"]').click();
    await eventually(()=>!flow.afterCreate,'no pending offer');
    await waitOffer;
    const pending=[...flow.sessions.keys()].at(-1),mark=flow.sessions.size;
    let lateDeletes=0;
    await late.route(base+pending,r=>{
      if(r.request().method()!=='DELETE')return r.fallback();
      lateDeletes++;
      return r.fulfill({status:503});
    });
    await late.locator('[data-view-channel="9002"]').click();
    continueOffer();
    await check('late offer release',async()=>{
      await eventually(()=>lateDeletes>=2||flow.sessions.size>mark,'no late retry');
      assert.equal(flow.sessions.size,mark);
      assert(lateDeletes>=2);
      await late.locator('header a[href="/ops/home"]').first().click();
      await eventually(()=>lateDeletes>2||late.url()===base+'/ops/home','no retry before navigation');
      assert.equal(new URL(late.url()).pathname,'/ops/sources');
    });
    await late.unroute(base+pending);
    if(failures.length)await context.request.delete(base+pending);
    if(new URL(late.url()).pathname==='/ops/sources'){
      await late.locator('header a[href="/ops/home"]').first().click();
      await late.waitForURL(base+'/ops/home');
    }
    await eventually(async()=>(await resources(context.request,base)).peers===0,'late offer leaked');
    await late.close();
    const slow=await context.newPage();
    slow.setDefaultTimeout(3500);
    let release;
    const pause=new Promise(resolve=>{release=resolve;});
    await slow.route(base+'/ops/api/sources',async r=>{await pause;await r.continue();});
    await slow.route(base+'/ops/api/views',async r=>{
      const response=await r.fetch(),json=await response.json();
      await r.fulfill({response,json:{...json,views:json.views.filter(v=>v.sourceId!=='9001')}});
    });
    await slow.goto(base+'/ops/sources',{waitUntil:'domcontentloaded'});
    await slow.locator('#channel-diagnostics').click();
    await slow.locator('#camera-diagnostic-view').waitFor();
    release();
    await slow.locator('#channel-diagnostics').click();
    await check('independent loads',()=>slow.locator('[data-view-channel="9001"]').waitFor());
    if(failures.includes('independent loads'))await slow.reload();
    await slow.locator('[data-view-channel="9001"]').click();
    await check('missing view stays private',async()=>assert.equal(await slow.locator('[name=published]').isChecked(),false));
    await slow.close();
    await page.goto(base+'/ops/sources');
    await row(9001).waitFor();
    const camera=page.locator('#channel-preview video');
    const playing=()=>page.waitForFunction(()=>{const v=document.querySelector('#channel-preview video');
      return v?.videoWidth>0 && v.currentTime>0;},null,{timeout:9000});
    assert.equal((await resources(context.request,base)).peers,0);
    await page.setViewportSize({width:390,height:844});
    if(await camera.isVisible())await page.locator('#channel-close').click();
    await check('mobile history',async()=>{
      await row(9001).click();
      await name.waitFor();
      await page.goBack();
      await row(9001).waitFor();
      await row(9002).click();
      assert.equal(await name.inputValue(),'중앙 공원');
      await page.locator('#channel-close').click();
    });
    if(failures.includes('mobile history'))await page.reload();
    await photograph(page,'list');
    await check('mobile channel labels',async()=>assert(await compactCells(page,'#channels-body',['','위치','입력'])));
    await page.locator('#camera-filter').selectOption('waiting');
    assert.equal(await page.locator('#channels-body [data-state=waiting]').count(),4);
    await page.locator('#camera-filter').selectOption('');
    await row(9001).click();
    await check('camera details',playing);
    assert.equal((await readableRow(page,'9001')).lines,1);
    const narrow=await page.addStyleTag({content:'.channel-input-stack {width:45px!important}'});
    await assert.rejects(readableRow(page,'9001'),/Channel input unreadable/);
    await narrow.evaluate(el=>el.remove());
    console.log('reader accepted real input and rejected 45px');
    await page.locator('#channel-more > summary').click();
    for(const selector of ['[data-toggle-channel]','[data-delete-channel]','[data-clone-channel]','[data-open-client-live]'])
      assert(await page.locator(selector).isVisible(),selector);
    assert.equal(await page.locator('[data-copy-stream-channel]:visible').count(),4);
    await page.locator('#channel-more > summary').click();
    await page.locator('#channel-preview').scrollIntoViewIfNeeded();
    await photograph(page,'detail');
    await check('lazy diagnostics',async()=>assert.equal(calls.filter(c=>c.includes('/source-registry/')).length,0));
    await row(9001).click();
    assert(await name.isEditable() && await page.locator('#channel-edit-selected').isHidden());
    await check('reverted channel',()=>verifyRevertedEdit(page,name));
    await check('discard guard',async()=>{
      await name.fill('본관 정문');
      await photograph(page,'edit');
      await photographDisclosure(page,'#channel-more','advanced');
      let asked=false;
      page.once('dialog',async d=>{asked=true;await d.dismiss();});
      await row(9002).click();
      assert(asked && await name.inputValue()==='본관 정문','selection discarded an edit');
    });
    page.once('dialog',d=>d.accept());
    await page.reload();
    await row(9001).click();
    await check('preview switch',async()=>{
      await playing();
      const active=[...flow.sessions.keys()].at(-1);
      assert(active.startsWith('/client/api/views/9001/webrtc/session/'));
      const before=flow.sessions.size;
      const oldTrack=await camera.evaluateHandle(v=>v.srcObject.getVideoTracks()[0]);
      const [deleted,created]=await Promise.all([
        page.waitForResponse(r=>r.request().method()==='DELETE' && new URL(r.url()).pathname===active),
        page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname==='/client/api/views/9002/webrtc/session'),
        row(9002).click(),
      ]);
      assert(deleted.ok() && created.ok());
      await released(context,base,active);
      await playing();
      assert.equal(flow.sessions.size,before+1);
      assert(await camera.evaluate((v,t)=>t.readyState==='ended' && v.srcObject.getVideoTracks()[0]!==t,oldTrack));
      await oldTrack.dispose();
      assert.deepEqual(await resources(context.request,base),{aliases:1,peers:1});
    });
    await check('partial retry',async()=>{
      assert(await name.isEditable() && await page.locator('#channel-edit-selected').isHidden());
      const id=await page.locator('#channel-form [name=channelId]').inputValue();
      await name.fill('서문');
      const url=base+'/ops/api/views/'+id;
      await page.route(url,r=>r.abort(),{times:1});
      await page.locator('#channel-save-selected').click();
      await page.locator('[data-channel-progress][data-state=partial]').waitFor();
      await photograph(page,'failure');
      await page.locator('#channel-save-selected').click();
      await page.locator('[data-channel-progress][data-state=confirmed]').waitFor();
      for(const [kind,count] of [['sources',1],['views',2]])
        assert.equal(calls.filter(c=>c==='PUT /ops/api/'+kind+'/'+id).length,count);
    });
    await check('saved detail spacing',()=>channelNotice(page,'edit'));
    await page.locator('#channel-close').click();
    await check('saved list spacing',()=>channelNotice(page,'list'));
    await photograph(page,'saved-list');
    await eventually(async()=>(await resources(context.request,base)).peers===0,'preview still active');
    await page.locator('#camera-search').fill('없는 카메라');
    await photograph(page,'empty');
    await page.locator('#camera-search').fill('');
    await page.locator('#channel-diagnostics').click();
    await check('diagnostic spacing',()=>channelNotice(page,'diagnostic'));
    await photograph(page,'diagnostic');
    await page.locator('#camera-diagnostic-picker').selectOption('7');
    await page.locator('#camera-technical summary').click();
    await page.locator('#source-field-bridge-gate-list article').first().waitFor();
    await check('diagnostic metric pairing',()=>metricPairs(page,true));
    await photograph(page,'diagnostic-technical');
    assert.equal(await page.locator('#camera-technical > section:visible').count(),1);
    await page.locator('#channel-diagnostics').click();
    await page.locator('#channel-audit').click();
    await page.locator('#channel-audit-list [data-audit-apply]').waitFor();
    await check('audit spacing',()=>channelNotice(page,'audit'));
    await photograph(page,'audit');
    await check('audit channel label',async()=>{
      const history=await page.locator('#channel-audit-list .audit-entry').first().innerText();
      assert.doesNotMatch(history,/channel:9002|Changed/);
      assert.match(history,/채널 9002/);
    });
    await photographAudit(page);
    await page.locator('#channel-audit').click();
    await row(9001).click();
    await playing();
    await page.locator('header.app-chrome a[href="/ops/home"]').first().click();
    await page.waitForURL(base+'/ops/home');
    await eventually(async()=>(await resources(context.request,base)).peers===0,'menu left camera session behind');
    await page.route(base+'/ops/api/sources',async route=>{
      const response=await route.fetch(),json=await response.json();
      const first=json.sources[0];
      json.sources=Array.from({length:100},(_,i)=>({...first,sourceId:String(9200+i),displayName:'카메라 '+(i+1)}));
      await route.fulfill({response,json});
    });
    const started=performance.now();
    await page.goto(base+'/ops/sources');
    await row(9299).waitFor();
    console.log('100 cameras',Math.round(performance.now()-started),'ms');
    await row(9299).click();
    await name.fill('수정 보류');
    const refreshed=page.waitForResponse(base+'/ops/api/sources');
    await page.locator('#refresh').click();
    await refreshed;
    await row(9299).waitFor();
    assert.equal(await name.inputValue(),'수정 보류');
    page.once('dialog',d=>d.accept());
    await page.locator('#channel-close').click();
    await page.unroute(base+'/ops/api/sources');
    await page.reload();
    await row(9001).click();
    await playing();
    assert(await page.locator('header .account-name').textContent());
    await page.route(base+'/auth/whoami',r=>r.fulfill({status:403}));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.locator('[data-state=denied]').waitFor();
    assert.equal(await name.count(),0);
    assert.equal(await page.locator('#channel-form input[type=password], #channel-preview video').count(),0);
    await eventually(async()=>(await resources(context.request,base)).peers===0,'revoked session still active');
    assert.equal(await page.locator('header .account-name:not(:empty)').count(),0,'account identity retained');
    console.log('active preview, address, identity removed');
    const reader=await context.newPage();
    await reader.route(base+'/auth/whoami',async route=>{
      const response=await route.fetch(),json=await response.json();
      await route.fulfill({response,json:{...json,role:'operator',scopes:['ops:read']}});
    });
    await reader.route(base+'/client/api/views/*',route=>route.fulfill({status:403}));
    await reader.goto(base+'/ops/sources');
    await reader.locator('[data-view-channel="9001"]').click();
    await reader.locator('#channel-preview [role=status]').filter({hasText:/권한|access/i}).waitFor();
    assert(await reader.locator('#add-channel').isDisabled());
    assert(await reader.locator('#channel-form [name=displayName]').isDisabled());
    assert(await reader.locator('#channel-save-selected').isHidden());
    await reader.locator('#channel-more > summary').click();
    const refreshedReader=reader.waitForResponse(base+'/ops/api/sources');
    await reader.locator('#refresh').click();
    await refreshedReader;
    assert(await reader.locator('[data-copy-stream-channel]').first().isEnabled());
    assert(await reader.locator('[data-open-client-live]').isEnabled());
    assert(await reader.locator('[data-delete-channel]').isDisabled());
    await reader.close();
    const viewer=await roleContext(browser,runtime,'viewer',isolate);
    try{
      const reply=await viewer.context.request.get(base+'/ops/api/sources',{maxRedirects:0});
      assert.equal(reply.status(),403);
      const denied=await viewer.context.newPage();
      await denied.goto(base+'/ops/sources');
      assert.equal(await denied.locator('#channel-form').count(),0);
    }finally{await viewer.context.close();}
    assert.deepEqual(failures,[]);
    assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
