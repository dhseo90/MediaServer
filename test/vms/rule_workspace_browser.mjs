// 파일 용도: 실제 카메라와 연결한 룰 두 개로 공유 영향, 좌표, 초안 이동과 저장 보호를 확인한다.
import {metricPairs,measureGeometry,dragPoint,closeHandles} from './management_display_browser.mjs';
import assert from 'node:assert/strict';
import {observeLocalMedia,roleContext,eventually,released,resources} from './live_browser.mjs';
import {photograph,photographAudit,photographDisclosure,verifyRevertedEdit} from './management_browser.mjs';

export async function seedRules(request,base){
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
    const flow=await observeLocalMedia(context,runtime,port,blocked);
    const page=await context.newPage(),failures=[],writes=[];
    page.setDefaultTimeout(3500);
    page.on('pageerror',error=>{console.error(error.message.slice(0,100));failures.push(error.name);});
    page.on('request',r=>{if(['POST','PUT','DELETE'].includes(r.method()) && !r.url().includes('/webrtc/'))
      writes.push(new URL(r.url()).pathname);});
    const check=async(label,fn)=>{
      try{await fn();console.log(label,'PASS');}
      catch(e){failures.push(label);console.error(label,e.message.split('\n')[0]);}
    };
    await check('logout during pending connection',async()=>{
      const leaving=await context.newPage();
      const waiting=Promise.withResolvers();
      let requested=false;
      try{
        await leaving.route('**/webrtc/session',async route=>{
          requested=true;
          await waiting.promise;
          await route.abort().catch(()=>{});
        });
        await leaving.route(base+'/logout',route=>route.fulfill({status:204}));
        await leaving.goto(url);
        await leaving.locator('[data-ops-rule-action="view-va"][data-ops-rule-id="7101"]').click();
        await eventually(()=>requested,'no connection pending');
        await Promise.all([leaving.waitForRequest(r=>r.method()==='POST'&&r.url()===base+'/logout',{timeout:3500}),
          leaving.locator('form[action="/logout"] button').click()]);
      }finally{waiting.resolve();await leaving.close();}
    });
    // 별도 운영자 세션으로 서버가 연결을 만든 직후 실제 로그아웃 경로를 지난다.
    const operator=await roleContext(browser,runtime,'operator',isolate);
    const releaseOffer=Promise.withResolvers();
    try{
      const media=await observeLocalMedia(operator.context,runtime,port,operator.blocked);
      const leaving=await operator.context.newPage();
      media.afterCreate=async()=>{media.afterCreate=undefined;await releaseOffer.promise;};
      await leaving.goto(url);
      await leaving.locator('[data-ops-rule-action="view-va"][data-ops-rule-id="7101"]').click();
      await eventually(()=>!media.afterCreate,'pending operator offer missing');
      const session=[...media.sessions.keys()].at(-1);
      assert.equal((await resources(context.request,base)).peers,1);
      const order=[];
      leaving.on('request',r=>{
        if(r.url()===base+session && r.method()==='DELETE')order.push('release');
        if(r.url()===base+'/logout' && r.method()==='POST')order.push('logout');
      });
      await leaving.exposeFunction('resumeOffer',()=>{setTimeout(()=>releaseOffer.resolve(),220);});
      await leaving.evaluate(()=>document.addEventListener('submit',()=>window.resumeOffer(),{once:true}));
      await leaving.locator('form[action="/logout"] button').click();
      await leaving.waitForURL(base+'/login');
      assert.deepEqual(order,['release','logout']);
      await eventually(async()=>(await resources(context.request,base)).peers===0,'logout left a peer');
      assert.deepEqual(operator.blocked,[]);
      console.log('late offer released before operator logout');
    }finally{releaseOffer.resolve();await operator.context.close();}
    const layoutIssues=[];
    const display=async(label,fn)=>{
      try{await fn();console.log(label,'PASS');}
      catch(e){layoutIssues.push(label);console.error(label,e.message.split('\n')[0]);}
    };
    const row=(id,kind='va')=>page.locator('[data-ops-rule-action="view-'+kind+'"][data-ops-rule-id="'+id+'"]');
    const go=async suffix=>{await page.goto(url+suffix);await row(7101).waitFor({state:'attached'});};
    const edit=async()=>{
      await page.locator('#opsRulesComposerSave:enabled').waitFor();
      assert(await page.locator('#opsRulesComposerEdit').isHidden());
    };
    const name=page.locator('#opsVaRuleNameInput');
    await go('');
    await row(7101).click();
    await check('reverted rule',()=>verifyRevertedEdit(page,name));
    await go('');
    const view=(await (await context.request.get(base+'/ops/api/views')).json()).views.find(v=>v.viewId==='9001');
    const setView=async data=>assert.equal((await context.request.put(base+'/ops/api/views/9001',
      {data,headers:{Origin:base},maxRedirects:0})).status(),200);
    await setView({...view,allowedOverlayModes:['va-overlay']});
    await go('');
    await check('overlay-only view',async()=>{
      await row(7101).click();
      await page.waitForFunction(()=>document.querySelector('#opsVaRulePreviewVideo').videoWidth>0);
      assert(await page.locator('#opsVaRuleOverlay').isHidden());
    });
    await page.locator('#opsRulesComposerClose').click();
    await setView(view);
    await go('');
    const resume=Promise.withResolvers();
    flow.afterCreate=async()=>{flow.afterCreate=undefined;await resume.promise;};
    await row(7101).click();
    await eventually(()=>!flow.afterCreate,'no pending rule offer');
    const previousOffer=[...flow.sessions.keys()].at(-1);
    await row(7102).click();
    resume.resolve();
    await page.waitForFunction(()=>document.querySelector('#opsVaRulePreviewVideo').videoWidth>0);
    await released(context,base,previousOffer);
    assert.equal((await resources(context.request,base)).peers,1);
    await page.locator('header a[href="/ops/home"]').first().click();
    await page.waitForURL(base+'/ops/home');
    await eventually(async()=>(await resources(context.request,base)).peers===0,'rule navigation left a peer');
    console.log('late offer deleted, one replacement and none after navigation');
    await go('');
    for(const key of ['checks','drafts','audit']){
      const box=page.locator('#rule-'+key),trigger=box.locator(':scope > summary');
      const open=async()=>{if(!await box.evaluate(b=>b.open))await trigger.click();};
      await check('panel coverage '+key,async()=>{
        await open();
        for(const width of [1440,1180,760,390,320]){
          await page.setViewportSize({width,height:width<500?844:900});
          await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
          const covered=await box.evaluate(b=>{
            const r=b.getBoundingClientRect();
            if(r.left<0||r.right>innerWidth+1||r.top<0||r.bottom>innerHeight+1||b.scrollWidth>b.clientWidth+1)return 'overflow';
            for(const x of [r.left+8,r.x+r.width/2,r.right-18])for(const y of [r.top+12,r.y+r.height/2,r.bottom-12])
              if(!b.contains(document.elementFromPoint(x,y)))return 'obscured';
            return '';
          });
          assert(!covered,key+' '+width+' '+covered);
        }
        await photograph(page,key);
        if(key==='checks'){
          await photographDisclosure(page,'.rule-ready','checks-ready');
          await page.locator('.rule-ready > summary').click();
          await display('check metrics',()=>metricPairs(page,false));
          await page.locator('.rule-ready > summary').click();
        }
        if(key==='audit')await photographAudit(page);
        if(key==='drafts'){
          await display('Korean targets',async()=>{
            assert.equal(await page.locator('#opsScenarioBuilderClasses').inputValue(),'사람, 차량');
            const payload=JSON.parse(await page.locator('#opsScenarioBuilderDraft').textContent());
            assert.deepEqual(payload.analysis.classes,['person','vehicle']);
          });
          await photographDisclosure(page,'.scenario-builder-draft-details','drafts-technical');
          for(const kind of ['vlm','event','approval']){
            await box.locator(':scope > select').selectOption(kind);
            await photograph(page,'drafts-'+kind);
          }
          await box.locator(':scope > select').selectOption('scenario');
        }
      });
      await check('dismiss '+key,async()=>{
        await open();
        await page.keyboard.press('Escape');
        assert(!await box.evaluate(b=>b.open),'Escape ignored');
        await open();
        await page.mouse.click(90,10);
        assert(!await box.evaluate(b=>b.open),'outside click ignored');
      });
      if(await box.evaluate(b=>b.open))await trigger.click();
      await page.setViewportSize({width:1440,height:900});
    }
    await row(7101).click();
    await check('automatic rule preview',()=>page.waitForFunction(()=>document.querySelector('#opsVaRulePreviewVideo').videoWidth>0));
    await edit();
    await check('engine fields',async()=>{
      const bad=[];
      for(const type of ['enter','exit','presence','line-crossing','intrusion-dwell','re-entry','wrong-direction',
          'intrusion-after-line-crossing','loitering','zone-occupancy']){
        await page.locator('#rule-condition').selectOption(type);
        const expected=[!['enter','exit','line-crossing','wrong-direction'].includes(type),
          !['enter','exit','presence','line-crossing'].includes(type),['line-crossing','wrong-direction'].includes(type)];
        const visible=await Promise.all(['duration','cooldown','direction'].map(k=>page.locator('#rule-'+k).isVisible()));
        if(String(expected)!==String(visible))bad.push(type);
      }
      assert.equal(bad.join(','),'','unexpected fields '+bad.join(','));
    });
    await go('');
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
        assert(!await page.locator('#rule-duration').isVisible());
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
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    assert.equal(await page.locator('[id^=opsVaRulePreview][id$=Btn]:visible').count(),1);
    await photograph(page,'detail');
    await display('right aligned tools',async()=>{
      const gap=await page.evaluate(()=>document.querySelector('#opsRulesRefresh').getBoundingClientRect().left-
        document.querySelector('.rule-tools').getBoundingClientRect().right);
      assert(gap>=0&&gap<=14,'tools gap '+gap);
    });
    await display('idle takes no space',async()=>{
      assert.equal(await page.locator('#opsRuleSaveProgress').evaluate(el=>el.offsetHeight),0);
    });
    await display('polygon point size',()=>measureGeometry(page,'polygon'));
    await display('nearest point',()=>closeHandles(page));
    const dragged=await dragPoint(page,[.3,.46],[.25,.43]);
    assert.deepEqual(dragged,[{x:.25,y:.43},{x:.74,y:.42},{x:.93,y:.89},{x:.17,y:.91}]);
    await edit();
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    assert(await video.evaluate(v=>v.videoWidth>0));
    await name.fill('정문 진입 확인');
    await page.locator('#opsRulesComposerSave').click();
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const persisted=await (await context.request.get(base+'/ops/api/rules/catalog')).json();
    assert.equal(persisted.vaRules.find(r=>r.id==='7101').event.minDurationMs,1000);
    assert.deepEqual(persisted.vaRules.find(r=>r.id==='7101').event.region.points,dragged);
    console.log('390px drag persisted, other points unchanged');
    await page.setViewportSize({width:1440,height:900});
    await page.locator('#rule-condition').selectOption('presence');
    await page.locator('#rule-duration').fill('3.5');
    await name.fill('정문 횡단보도 진입');
    await photograph(page,'edit');
    await page.locator('#opsRulesRefresh').click();
    assert.equal(await name.inputValue(),'정문 횡단보도 진입');
    const catalog=async()=>await (await context.request.get(base+'/ops/api/rules/catalog')).json();
    const original=(await catalog()).vaRules.find(r=>r.id==='7101');
    const save=page.locator('#opsRulesComposerSave');
    assert.equal(await page.locator('#rule-duration').inputValue(),'3.5');
    const updating=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/va-rules/7101'));
    await save.click();
    const updated=await updating;
    assert.equal(updated.request().postDataJSON().event.minDurationMs,3500);
    await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
    const stored=(await catalog()).vaRules.find(r=>r.id==='7101');
    assert.equal(stored.event.minDurationMs,3500);
    assert.equal(stored.binding.urlMode,'vaRule=7101');
    assert.deepEqual(stored.event.region.points,original.event.region.points);
    assert.equal((await catalog()).rules.find(r=>r.id==='7002').event.minDurationMs,1000);
    await edit();
    assert.equal(await page.locator('#rule-duration').inputValue(),'3.5');
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    await name.fill('정문 승하차 구역 진입');
    const put=await context.request.put(base+'/lab/analysis/va-rules/7101',
      {data:{...stored,name:'정문 보행자 접근'},headers:{Origin:base},maxRedirects:0});
    assert.equal(put.status(),200);
    const previous=writes.slice();
    await save.click();
    await page.locator('[data-rule-save-progress][data-state="error"]').waitFor();
    assert.equal(await name.inputValue(),'정문 승하차 구역 진입');
    assert.deepEqual(writes,previous);
    assert.equal((await catalog()).vaRules.find(r=>r.id==='7101').name,'정문 보행자 접근');
    assert.equal(await page.getByText('목록이 변경됐습니다. 다시 열어 확인하세요.',{exact:true}).filter({visible:true}).count(),1);
    await photograph(page,'failure');
    page.once('dialog',d=>d.accept());
    await page.locator('#opsRulesComposerClose').click();
    await page.locator('#opsRulesFilterInput').fill('없는 룰 58746');
    await photograph(page,'empty');
    await go('');
    await row(7101).click();
    await edit();
    await name.fill('정문 횡단보도 통과');
    await page.locator('#rule-duration').fill('4.5');
    const beforeChild=writes.slice();
    await page.locator('[data-new-reference="Profile"]').click();
    await page.locator('#opsProfileFpsInput').waitFor();
    const profileId=await page.locator('#opsProfileIdInput').inputValue();
    assert.deepEqual(writes,beforeChild);
    await page.locator('#opsProfileFpsInput').fill('9');
    await save.click();
    await name.waitFor();
    assert.equal(await name.inputValue(),'정문 횡단보도 통과');
    assert.equal(await page.locator('#rule-duration').inputValue(),'4.5');
    assert.equal(await page.locator('#opsVaRuleProfileSelect').inputValue(),profileId);
    assert.equal((await catalog()).vaRules.find(r=>r.id==='7101').name,'정문 보행자 접근');
    console.log('child save returned without writing parent');
    await page.locator('#rule-condition').selectOption('line-crossing');
    assert(!await page.locator('#rule-duration').isVisible());
    assert.equal(await page.locator('#opsVaRuleGeometryPointCountText').innerText(),'2/2');
    await page.locator('#opsVaRuleGeometryDefaultBtn').click();
    assert.equal(await page.locator('#opsVaRuleGeometryPointCountText').innerText(),'2/2');
    await page.waitForFunction(()=>document.querySelector('#opsVaRulePreviewVideo').videoWidth>0);
    await photograph(page,'line');
    await display('line point and arrow size',()=>measureGeometry(page,'line'));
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
    await display('reverse arrow',()=>measureGeometry(page,'line','reverse'));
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
    await display('forward arrow',()=>measureGeometry(page,'line','forward'));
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
    await page.waitForFunction(()=>document.getElementById('opsVaRulePreviewVideo').videoWidth>0);
    await page.route(base+'/auth/whoami',route=>route.fulfill({status:403}));
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await name.waitFor({state:'detached'});
    assert.equal(await page.locator('header .account-name:not(:empty),video').count(),0);
    await eventually(async()=>(await resources(context.request,base)).peers===0,'revoked rule preview still active');
    console.log('read-only, revoked account and media released');
    assert.deepEqual(failures,[]);
    assert.deepEqual(layoutIssues,[]);
    assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
