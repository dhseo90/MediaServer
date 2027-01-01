// 파일 용도: 실제 카메라와 연결한 룰 두 개로 공유 영향, 좌표, 초안 이동과 저장 보호를 확인한다.
import assert from 'node:assert/strict';
import {observeLocalMedia,roleContext,eventually,resources} from './live_browser.mjs';
import {photograph} from './management_browser.mjs';

async function seedRules(request,base){
  const store=async (route,data)=>{
    const response=await request.put(base+route,{data,headers:{Origin:base},maxRedirects:0});
    assert([200,201].includes(response.status()),route+' returned '+response.status());
  };
  const profile={id:'7001',name:'보행자 분석',detector:'yolo',fps:6,maxQueue:1,confidence:.25,nms:.45,
    inputWidth:640,inputHeight:640,trackingClasses:['person'],enabled:true};
  const event={type:'enter',minConfidence:.25,minDurationMs:1000,region:{type:'polygon',points:[
    {x:.3,y:.46},{x:.74,y:.42},{x:.93,y:.89},{x:.17,y:.91}]}};
  await store('/lab/analysis/profiles/7001',profile);
  await store('/lab/analysis/rules/7002',{id:'7002',name:'보행자 진입',enabled:true,ruleKind:'basic',analysis:{classes:['person']},event});
  const {sources}=await (await request.get(base+'/ops/api/sources')).json();
  const {views}=await (await request.get(base+'/ops/api/views')).json();
  for(const [i,name] of ['정문 보행로 진입','공원 진입'].entries()){
    const id=String(7101+i),sourceId=String(9001+i),file=sources.find(s=>s.sourceId===sourceId).file;
    await store('/lab/analysis/va-rules/'+id,{name,id,enabled:!i,priority:10+i,source:{kind:'file',file},
      analysis:{profileId:'7001',classes:['person'],trackingPolicy:{tracker:'lite',reid:'off'}},
      templateStart:{ruleId:'7002'},binding:{urlMode:'vaRule='+id,sourceLocked:true,sourceOverrideAllowed:false},event});
    await store('/ops/api/views/'+sourceId,{...views.find(v=>v.viewId===sourceId),allowedRuleIds:[id],
      defaultRuleId:id,allowedOverlayModes:['raw','va-overlay','va-rule']});
  }
}

export async function checkRuleWorkspace(browser,{runtime},isolate,port){
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const base=runtime.httpBase,url=base+'/ops/rules';
  try{
    await seedRules(context.request,base);
    await observeLocalMedia(context,runtime,port,blocked);
    const page=await context.newPage(),failures=[],writes=[];
    page.setDefaultTimeout(3500);
    page.on('pageerror',error=>{console.error(error.message.slice(0,100));failures.push(error.name);});
    page.on('request',r=>{if(['POST','PUT','DELETE'].includes(r.method()) && !r.url().includes('/webrtc/'))
      writes.push(new URL(r.url()).pathname);});
    const check=async(label,fn)=>{
      try{await fn();console.log(label,'PASS');}
      catch(e){failures.push(label);console.error(label,e.message.split('\n')[0]);}
    };
    const row=(id,kind='va')=>page.locator('[data-ops-rule-action="view-'+kind+'"][data-ops-rule-id="'+id+'"]');
    const go=async suffix=>{await page.goto(url+suffix);await row(7101).waitFor({state:'attached'});};
    const edit=async()=>{const button=page.locator('#opsRulesComposerEdit');if(await button.isVisible())await button.click();};
    const name=page.locator('#opsVaRuleNameInput');
    for(const [query,kind] of [['?draftEventId=case-1','event'],['?draftEventId=case-1&whatIfPreview=1','event'],
      ['?draftEventId=case-1&whatIfPreview=1&approvalDraft=1','approval']]){
      await go(query);
      await check('draft '+kind,async()=>{
        const target=page.locator('[data-open-draft="'+kind+'"]');
        assert(await target.isVisible() && (await target.innerText()).includes('case-1'),'draft not open');
      });
    }
    for(const [tab,key,action] of [['Profile',7001,'profile'],['EventRule',7002,'event-template']]){
      await go('?tab='+tab);
      await page.locator('#opsAdd'+tab+'Btn').click();
      await row(key,action).click();
      await edit();
      await page.locator('#ops'+tab+'ClassesClearBtn').click();
      let prompted=false;
      const dismiss=async d=>{prompted=true;await d.dismiss();};
      page.once('dialog',dismiss);
      await page.locator('#opsRulesComposerClose').click();
      page.off('dialog',dismiss);
      await check('preset dirty '+tab,async()=>assert(prompted && await page.locator('#opsRulesComposerSave').isVisible()));
    }
    await go('#channel=9001');
    await check('channel context',async()=>assert(await page.locator('[data-rules-channel="9001"]').isVisible()));
    await page.locator('#opsCreateVaRuleBtn').click();
    await page.locator('#opsVaRuleChannelSelect').selectOption('9002');
    await page.locator('#opsVaRuleProfileSelect').selectOption('7001');
    await page.locator('#opsVaRuleNameInput').fill('공원에서 편집 중');
    await page.locator('[data-open-reference="Profile"]').click();
    await page.locator('#opsProfileFpsInput').waitFor();
    await page.locator('#opsRulesComposerClose').click();
    await name.waitFor();
    await check('camera after child return',async()=>assert.equal(await page.locator('#opsVaRuleChannelSelect').inputValue(),'9002'));
    await page.locator('#rule-condition').selectOption('wrong-direction');
    await check('wrong direction requires a directed line',async()=>assert(await page.locator('#rule-direction').isVisible()));
    assert.equal(await name.inputValue(),'공원에서 편집 중');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#opsRulesComposerClose').click();
    await check('shared profile',async()=>{
      await page.locator('#opsAddProfileBtn').click();
      await row(7001,'profile').click();
      await edit();
      await page.locator('#opsProfileFpsInput').fill('8');
      const impact=page.locator('#rule-impact');
      assert(await impact.isVisible(),'shared rules missing');
      for(const title of ['정문 보행로 진입','공원 진입'])assert((await impact.innerText()).includes(title));
    });
    await go('');
    await check('shared template',async()=>{
      await page.locator('#opsAddEventRuleBtn').click();
      await row(7002,'event-template').click();
      await edit();
      const impact=page.locator('#rule-impact');
      assert(await impact.isVisible(),'shared rules missing');
      for(const title of ['정문 보행로 진입','공원 진입'])assert((await impact.innerText()).includes(title));
    });
    await go('');
    await check('edit guard',async()=>{
      await page.locator('#opsVaRuleRows tr[data-record="7101"] .rule-pick').click();
      assert(await name.isEditable());
      await check('rule condition controls',async()=>{
        assert(await page.locator('#rule-condition').isVisible(),'no local condition');
        assert.equal(await page.locator('#rule-duration').inputValue(),'1');
        assert(!await page.locator('#rule-cooldown').isVisible());
      });
      await name.fill('입력 유지');
      let asked=false;
      page.once('dialog',async dialog=>{asked=true;await dialog.dismiss();});
      await row(7102).click();
      assert(asked && await name.inputValue()==='입력 유지','draft discarded');
    });
    assert.deepEqual(writes,[]);
    assert.deepEqual(failures,[]);
    await go('');
    await page.locator('#opsRulesFilterInput').fill('진입');
    await photograph(page,'list');
    await row(7101).click();
    const video=page.locator('#opsVaRulePreviewVideo');
    await page.locator('#opsVaRulePreviewStartBtn').click();
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    await photograph(page,'detail');
    await edit();
    await page.locator('#opsVaRulePreviewStartBtn').click();
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    assert(await video.evaluate(v=>v.videoWidth>0));
    await page.locator('#rule-duration').fill('3.5');
    await name.fill('정문 보행로 진입 수정');
    await photograph(page,'edit');
    await page.locator('#opsRulesRefresh').click();
    assert.equal(await name.inputValue(),'정문 보행로 진입 수정');
    const catalog=async()=>await (await context.request.get(base+'/ops/api/rules/catalog')).json();
    const original=(await catalog()).vaRules.find(r=>r.id==='7101');
    const save=page.locator('#opsRulesComposerSave');
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const stored=(await catalog()).vaRules.find(r=>r.id==='7101');
    assert.equal(stored.event.minDurationMs,3500);
    assert.equal(stored.binding.urlMode,'vaRule=7101');
    assert.deepEqual(stored.event.region.points,original.event.region.points);
    assert.equal((await catalog()).rules.find(r=>r.id==='7002').event.minDurationMs,1000);
    await edit();
    assert.equal(await page.locator('#rule-duration').inputValue(),'3.5');
    await page.locator('#opsVaRulePreviewStartBtn').click();
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    await name.fill('미저장 변경');
    const put=await context.request.put(base+'/lab/analysis/va-rules/7101',
      {data:{...stored,name:'다른 담당자 변경'},headers:{Origin:base},maxRedirects:0});
    assert.equal(put.status(),200);
    const previous=writes.slice();
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="error"]').waitFor();
    assert.equal(await name.inputValue(),'미저장 변경');
    assert.deepEqual(writes,previous);
    assert.equal((await catalog()).vaRules.find(r=>r.id==='7101').name,'다른 담당자 변경');
    await photograph(page,'failure');
    page.once('dialog',d=>d.accept());
    await page.locator('#opsRulesComposerClose').click();
    await page.locator('#opsRulesFilterInput').fill('없는 룰 58746');
    await photograph(page,'empty');
    await go('');
    await row(7101).click();
    await edit();
    await name.fill('연결 중인 룰');
    await page.locator('#rule-duration').fill('4.5');
    const beforeChild=writes.slice();
    await page.locator('[data-new-reference="Profile"]').click();
    await page.locator('#opsProfileFpsInput').waitFor();
    const profileId=await page.locator('#opsProfileIdInput').inputValue();
    assert.deepEqual(writes,beforeChild);
    await page.locator('#opsProfileFpsInput').fill('9');
    await save.click();
    await name.waitFor();
    assert.equal(await name.inputValue(),'연결 중인 룰');
    assert.equal(await page.locator('#rule-duration').inputValue(),'4.5');
    assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),profileId);
    assert.equal((await catalog()).vaRules.find(r=>r.id==='7101').name,'다른 담당자 변경');
    console.log('child save returned without writing parent');
    await page.locator('#rule-condition').selectOption('line-crossing');
    assert(!await page.locator('#rule-duration').isVisible());
    assert.equal(await page.locator('#opsVaRuleGeometryPointCountText').innerText(),'2/2');
    await page.locator('#opsVaRuleGeometryDefaultBtn').click();
    assert.equal(await page.locator('#opsVaRuleGeometryPointCountText').innerText(),'2/2');
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const line=(await catalog()).vaRules.find(r=>r.id==='7101');
    assert.equal(line.event.type,'line-crossing');
    assert.equal(line.event.region.type,'line');
    assert.equal(line.event.region.points.length,2);
    await edit();
    await page.locator('#rule-condition').selectOption('wrong-direction');
    const direction=page.locator('#rule-direction');
    assert.equal(await direction.locator('option[value="any"]').count(),0);
    await direction.selectOption('reverse');
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const wrong=(await catalog()).vaRules.find(r=>r.id==='7101');
    assert.equal(wrong.scenario.type,'wrong-direction');
    assert.equal(wrong.event.region.direction,'reverse');
    assert.equal(await direction.inputValue(),'reverse');
    console.log('directed line saved and reopened');
    const existing={...wrong,scenario:{...wrong.scenario,allowedDirection:'reverse'}};
    assert.equal((await context.request.put(base+'/lab/analysis/va-rules/7101',
      {data:existing,headers:{Origin:base},maxRedirects:0})).status(),200);
    await go('');
    await row(7101).click();
    await edit();
    await direction.selectOption('forward');
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const edited=(await catalog()).vaRules.find(r=>r.id==='7101');
    assert.equal(edited.scenario.allowedDirection,'forward','engine direction after edit');
    assert.equal(edited.event.region.direction,'forward');
    console.log('saved engine direction changed');
    const data=await catalog();
    data.vaRules=Array.from({length:200},(_,i)=>({...stored,id:String(8101+i),name:'출입구 '+(i+1)}));
    await page.route('**/ops/api/rules/catalog',route=>route.fulfill({json:data}));
    await page.goto(url);
    await row(8300).waitFor();
    console.log('200 rules',await page.evaluate(()=>Math.round(performance.now())),'ms');
    await page.locator('#opsRulesFilterInput').fill('정문');
    assert(await row(8300).isVisible());
    await page.locator('#opsRulesFilterInput').fill('중앙 공원');
    assert(!await row(8300).isVisible());
    await page.unroute('**/ops/api/rules/catalog');
    await page.route(base+'/auth/whoami',async route=>{
      const response=await route.fetch(),json=await response.json();
      await route.fulfill({response,json:{...json,role:'operator',scopes:['ops:read']}});
    });
    await go('');
    await row(7101).click();
    await name.waitFor();
    assert(await name.isDisabled() && await page.locator('#opsRulesComposerEdit').isHidden());
    assert(await page.locator('#opsCreateVaRuleBtn').isHidden());
    await page.locator('#opsVaRulePreviewStartBtn').click();
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    await page.route(base+'/auth/whoami',route=>route.fulfill({status:403}));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await name.waitFor({state:'detached'});
    assert.equal(await page.locator('header .account-name:not(:empty),video').count(),0);
    await eventually(async()=>(await resources(context.request,base)).peers===0,'revoked rule preview still active');
    console.log('read-only, revoked account and media released');
    assert.deepEqual(failures,[]);
    assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
