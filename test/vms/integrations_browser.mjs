// 파일 용도: 격리된 운영 설정과 모의 전송 이력, 권한 및 재조회 복구를 실제 화면과 대조한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {roleContext} from './live_browser.mjs';
const read=file=>JSON.parse(fs.readFileSync(file));
const cases=read(new URL('integrations_cases.json',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
const match=(base,pathname)=>url=>url.origin===base && url.pathname===pathname;
async function capture(page,dir,name,selector,width,lang,theme){
  await page.setViewportSize({width,height:1000});
  const header=page.locator('header.app-chrome');
  await header.locator('.language-select').selectOption(lang);
  if(await page.locator('html').getAttribute('data-theme')!==theme)await header.locator('#themeToggleBtn').click();
  await page.locator('html[lang="'+lang+'"][data-theme="'+theme+'"]').waitFor();
  const target=page.locator(selector).first();
  await target.waitFor();
  await target.evaluate(async el=>{
    await document.fonts.ready;el.scrollIntoView({block:'center'});
    for(let i=0;i<4;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
  });
  const geometry=await target.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {width:innerWidth,document:document.documentElement.scrollWidth,left:r.left,right:r.right,
      visible:el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),text:el.scrollWidth<=el.clientWidth+1};
  });
  assert(geometry.visible && geometry.text && geometry.left>=-1 && geometry.right<=width+1 && geometry.document<=width+1,
    name+' '+JSON.stringify(geometry));
  const file='integrations-'+name+'-'+width+'-'+lang+'.png';
  return {file,width,lang,theme,geometry,sha256:hash(await page.screenshot({path:path.join(dir,file),animations:'disabled'}))};
}
const layouts=[[320,'ko','light'],[320,'en','dark'],[390,'ko','dark'],[760,'en','light'],[1180,'ko','light'],[1600,'en','dark']];
const profiles='/ops/api/vlm/profiles',dry='/ops/api/vlm/install-connection/dry-run',alerts='/ops/api/alerts/deliveries';
const host=kind=>'[data-vms-integrations="'+kind+'"]';
const state=(p,k,s='ready')=>p.locator(host(k)+'[data-state="'+s+'"]').waitFor();
export function validateIntegrationCases(feature){assert.deepEqual(feature.definition.uiCases,cases);}

function owned(runtime){
  const root=fs.realpathSync(runtime.temporaryRoot),analysis=runtime.registrySeedPayloadPaths.analysis;
  assert(fs.lstatSync(analysis).isFile() && runtime.stateFiles.includes(analysis));
  const registry=path.dirname(fs.realpathSync(analysis));
  assert(registry===root || registry.startsWith(root+path.sep));
  for(const name of ['deliveries','delivery_attempts']){
    const file=path.join(path.dirname(analysis),'.media_server.alert_'+name+'.jsonl');
    assert(runtime.stateFiles.includes(file));
    const stat=fs.lstatSync(file,{throwIfNoEntry:false});
    if(runtime.durationIteration>1){
      assert(stat?.isFile() && stat.nlink===1 && stat.uid===process.getuid() && fs.realpathSync(file)===file);
    }else assert(!stat);
  }
  return 'settings-'+hash(runtime.runId).slice(0,12);
}
async function get(p,base,url,status=200){
  const r=await p.context().request.get(base+url,{maxRedirects:0});
  assert.equal(r.status(),status,url);
  return status===200?r.json():r.text();
}
async function observe(p,base,url,method,action){
  const [r]=await Promise.all([p.waitForResponse(r=>match(base,url)(new URL(r.url())) && r.request().method()===method),action()]);
  assert.equal(r.status(),200,url);
  return r.json();
}
async function failOnce(p,base,url){
  await p.route(match(base,url),r=>r.fulfill({status:503,json:{error:'fixture-unavailable'}}),{times:1});
}
async function pictures(p,dir,kind,control){
  const result=[];
  for(const layout of layouts){
    result.push(await capture(p,dir,kind,host(kind)+' p[role=status]',...layout));
    result.push(await capture(p,dir,kind+'-action',control,...layout));
  }
  return result;
}

// 이전 실제 응답을 보관하고 새 조건이 표시된 뒤에 반환한다. 취소된 요청의 전달 실패만 허용한다.
async function supersede(p,base){
  let release,received,finish;
  const hold=new Promise(r=>{release=r;}),arrived=new Promise(r=>{received=r;}),done=new Promise(r=>{finish=r;});
  let timer;
  const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('old decision deadline')),10000);});
  await p.route(match(base,dry),async route=>{
    try{
      const response=await route.fetch({maxRedirects:0,timeout:5000});
      assert.equal(response.status(),200);
      received(await response.json());
      await hold;
      try{await route.fulfill({response});}catch(e){if(!route.request().failure())throw e;}
      finish(null);
    }catch(e){finish(e);}
  },{times:1});
  try{
    await p.selectOption('#opsVlmRuntimeReadiness','ready');
    const old=await Promise.race([arrived,deadline]);
    assert(old.decision.selectableOptionIds.includes('local-qwen3-vl-8b'));
    await p.selectOption('#opsVlmHardwareClass','local-unsupported');
    await state(p,'vlm');
    release();
    assert.equal(await Promise.race([done,deadline]),null);
    assert.equal(await p.textContent('#opsVlmHardwareSummary'),'local-unsupported');
    assert.equal(await p.textContent('#opsVlmSelectableCount'),'0');
  }finally{release();clearTimeout(timer);}
}
async function vlm(p,base,id,dir){
  const item=profiles+'/'+id,save='#opsVlmSaveProfile',ack='#opsVlmExternalTransferWarningAck',terms='#opsVlmProviderLoggingReviewed';
  await p.goto(base+'/ops/vlm');await state(p,'vlm');
  assert.deepEqual((await get(p,base,profiles)).profiles,[]);
  await supersede(p,base);
  const choose=async (key,value)=>{await p.selectOption('#opsVlm'+key,value);await state(p,'vlm');};
  await choose('PrivacyMode','cloud-allowed');
  await choose('CloudOptIn','acknowledged');
  await p.click('[data-vlm-option-id="cloud-gemini-2-5-flash"]');
  assert(await p.isDisabled(save));
  await p.check(ack);assert(await p.isDisabled(save));
  await p.check(terms);assert(await p.isEnabled(save));
  await choose('PrivacyMode','local-only');
  assert(!await p.isChecked(ack) && !await p.isChecked(terms));
  await choose('CloudOptIn','not-acknowledged');
  await choose('HardwareClass','local-standard');
  await p.click('[data-vlm-option-id="local-qwen3-vl-8b"]');
  await p.fill('#opsVlmProfileId',id);
  assert(!await p.isChecked('#opsVlmProfileEnabled'));
  await failOnce(p,base,profiles);
  await observe(p,base,item,'PUT',()=>p.click(save));
  await state(p,'vlm','failed');
  const notice=await p.innerText(host('vlm')+' p[role=status]');
  assert.match(notice,/요청을 처리|processed the request/);
  const profile=(await get(p,base,item)).vlmProfile;
  assert.equal(profile.id,id);assert.equal(profile.selectedOptionId,'local-qwen3-vl-8b');
  assert.equal(profile.privacyMode,'local-only');assert.equal(profile.activation.enabled,false);
  assert.equal(profile.activation.status,'pending-evaluation');
  assert.equal(profile.privacyGuard.externalTransfer,false);
  for(const key of ['credentialMaterialStored','promptStored','rawProviderResponseStored','sourceUrlStored','rawFrameBytesStored','viewerClientExposureAdded'])
    assert.equal(profile.privacyGuard.redaction[key],false,key);
  for(const key of ['runtimeVlmCallPerformed','cloudProviderApiCalled','eventPostPayloadChanged'])
    assert.equal(profile.contractInvariants[key],false,key);
  await p.click('#opsVlmRefresh');await state(p,'vlm');
  assert.deepEqual((await get(p,base,profiles)).profiles.map(x=>x.id),[id]);
  await p.reload();await state(p,'vlm');
  const remove='[data-delete-vlm-profile="'+id+'"]';
  const row=p.locator('[data-vlm-profile-row="'+id+'"]');
  await row.waitFor();
  const display=await row.innerText();
  for(const value of [id,profile.selectedOptionId,profile.model,profile.activation.status])assert(display.includes(value),value);
  const captures=await pictures(p,dir,'vlm',remove);
  await p.click(remove);
  assert.deepEqual((await get(p,base,item)).vlmProfile,profile);
  await observe(p,base,item,'DELETE',()=>p.click(remove));
  await state(p,'vlm');await get(p,base,item,404);
  assert.equal(await p.locator(remove).count(),0);
  const logout=await p.context().request.post(base+'/logout',{headers:{Origin:base},maxRedirects:0});
  assert.equal(logout.status(),302);
  await get(p,base,profiles,401);
  await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await p.locator('body > p[role=alert] a').waitFor();
  assert.equal(await p.locator(host('vlm')).count(),0);
  return {normal:{id,activation:profile.activation.status,deleted:404},error:{notice,logout:401,readback:503,recovered:true},boundary:{superseded:true,consentReset:true,captures}};
}
async function delivery(p,base,id,dir,previous){
  await p.goto(base+'/ops/events');await state(p,'alerts');
  const before=await get(p,base,alerts);
  const prior=previous ?? {integrations:[],attempts:[]};
  assert.deepEqual(before.integrations,prior.integrations);assert.deepEqual(before.attempts,prior.attempts);
  assert(!prior.integrations.some(row=>row.id===id));
  const endpoint='https://alerts.example.invalid/'+id,row='[data-alert-delivery-id="'+id+'"]';
  for(const [key,value] of Object.entries({Id:id,Label:'Fixture '+id,Endpoint:endpoint,RetryMax:'2',RetryBackoff:'750'}))
    await p.fill('#alertDelivery'+key,value);
  await p.selectOption('#alertDeliveryKind','webhook');await p.check('#alertDeliveryEnabled');
  await p.fill('#alertDeliveryEndpoint','');
  const [invalid]=await Promise.all([
    p.waitForResponse(r=>match(base,alerts)(new URL(r.url())) && r.request().method()==='POST'),
    p.click('#alertDeliverySave')
  ]);
  assert.equal(invalid.status(),400);
  await state(p,'alerts');
  await p.locator(host('alerts')+' p[role=status]').filter({hasText:/요청을 거부|rejected the request/}).waitFor();
  assert.equal(await p.inputValue('#alertDeliveryId'),id);
  assert.deepEqual((await get(p,base,alerts)).integrations,prior.integrations);
  await p.fill('#alertDeliveryEndpoint',endpoint);
  const saved=await observe(p,base,alerts,'POST',()=>p.click('#alertDeliverySave'));
  assert.equal(saved.delivery.id,id);assert.equal(saved.audit.action,'alert-delivery-upsert');
  const expected={maxAttempts:2,backoffMs:750,bounded:true};
  assert.deepEqual(saved.delivery.retryPolicy,expected);
  await state(p,'alerts');
  const listed=await get(p,base,alerts);
  assert.deepEqual(listed.integrations.find(x=>x.id===id)?.retryPolicy,expected);
  await p.fill('#alertDeliveryFilter',id+'-missing');await p.locator(row).waitFor({state:'detached'});
  await p.fill('#alertDeliveryFilter',id);await p.selectOption('#alertDeliveryKindFilter','webhook');
  await p.selectOption('#alertDeliveryEnabledFilter','enabled');
  const preview=await observe(p,base,alerts+'/dry-run','POST',()=>p.click(row+' [data-alert-delivery-dry-run]'));
  assert.equal(preview.dryRun,true);assert.equal(preview.externalDeliveryPerformed,false);
  assert.equal(preview.eventPostPayloadChanged,false);assert.equal(preview.payloadPreviews.length,1);
  await state(p,'alerts');
  // 다음 요청이 결과를 교체하기 전에 두 표시 영역의 실제 내용과 서버 기록을 대조한다.
  const [target]=preview.payloadPreviews;
  assert.equal(target.deliveryId,id);assert.equal(target.payloadRedacted,true);
  assert.match(target.endpointMasked,/\[redacted-alert-target\]/);
  assert.equal(preview.attempts.length,1);
  assert.deepEqual(preview.attempts[0].retryPolicy,expected);
  const detail=p.locator('#alertDeliveryPayloadPreview'),result=p.locator('#alertDeliveryDryRunResult');
  await detail.waitFor();await result.waitFor();
  const shown=await detail.innerText(),summary=await result.innerText();
  for(const value of [target.deliveryId,target.endpointMasked,target.event.eventId,'payload redacted yes'])
    assert(shown.includes(value),value);
  assert(!shown.includes(endpoint) && !summary.includes(endpoint));
  assert(summary.includes('dry-run true') && summary.includes('attempts '+preview.attempts.length));
  assert(summary.includes('external delivery not performed'));
  const previewImage=await capture(p,dir,'preview','#alertDeliveryDryRunResult',1180,'ko','light');
  const fixture=await observe(p,base,alerts+'/test','POST',()=>p.click(row+' [data-alert-delivery-test]'));
  assert.equal(fixture.eventPostPayloadChanged,false);assert.equal(fixture.attempts.length,1);
  const [attempt]=fixture.attempts;
  assert.equal(attempt.deliveryId,id);assert.equal(attempt.transport,'fixture');assert.equal(attempt.status,'delivered');
  assert.equal(attempt.externalDeliveryPerformed,false);
  assert.deepEqual(attempt.retryPolicy,expected);
  await state(p,'alerts');
  await failOnce(p,base,alerts);await p.click('#alertDeliveryRefresh');await state(p,'alerts','failed');
  assert(!await p.locator(row).isVisible());
  await p.click('#alertDeliveryRefresh');await state(p,'alerts');
  const after=await get(p,base,alerts);
  const oldRows=(rows,key)=>rows.filter(x=>x[key]!==id);
  const retained=body=>{
    assert.deepEqual(oldRows(body.integrations,'id'),prior.integrations);
    assert.deepEqual(oldRows(body.attempts,'deliveryId'),prior.attempts);
    return {integrations:body.integrations.filter(x=>x.id===id),attempts:body.attempts.filter(x=>x.deliveryId===id)};
  };
  const owned=retained(after);
  assert.deepEqual(owned.integrations.map(x=>x.id),[id]);
  assert.deepEqual(owned.integrations[0].retryPolicy,expected);
  assert.equal(owned.attempts.length,2);
  for(const record of owned.attempts)assert.deepEqual(record.retryPolicy,expected);
  assert(owned.attempts.some(x=>x.dryRun && x.externalDeliveryPerformed===false));
  assert(owned.attempts.some(x=>x.eventId===attempt.eventId && x.transport==='fixture'));
  assert(!JSON.stringify([after,preview,fixture]).includes(endpoint));
  const text=await p.innerText(row);
  assert.match(text,/2회\s*·\s*750ms/);
  for(const token of ['[redacted-alert-target]','fixture','delivered'])assert(text.includes(token),token);
  const captures=await pictures(p,dir,'alerts',row+' [data-alert-delivery-test]');
  const control='#alertDeliveryTest';
  const selected=await p.inputValue('#alertDeliveryId');
  assert.equal(selected,id);
  const image=await capture(p,dir,'fixture-form',control,1180,'ko','light');
  const [response]=await Promise.all([p.waitForResponse(r=>match(base,alerts+'/test')(new URL(r.url())) &&
    r.request().method()==='POST'),p.click(control)]);
  const submitted=response.request().postDataJSON();
  const reply=await response.json();
  await state(p,'alerts');
  const persisted=await get(p,base,alerts);
  const primary={control,selected,image,submitted,status:response.status(),changed:reply.eventPostPayloadChanged,
    returned:reply.attempts,stored:retained(persisted).attempts};
  assert(!JSON.stringify(primary).includes(endpoint));
  verifyIntegrationForm(primary,id);
  let history;
  if(previous){
    history={before:{integrations:prior.integrations.length,attempts:prior.attempts.length},
      after:{integrations:persisted.integrations.length,attempts:persisted.attempts.length}};
    Object.assign(previous,{integrations:persisted.integrations,attempts:persisted.attempts});
  }
  return {normal:{...(history && {history}),id,transport:attempt.transport,retry:attempt.retryPolicy,attempts:2,shown,summary,previewImage,primary},error:{invalid:400,list:503,recovered:true},boundary:{externalDeliveryPerformed:false,masked:true,captures}};
}
// 행 동작과 폼 동작은 같은 POST를 보내지만 ID를 선택하는 위치가 다르다.
export function verifyIntegrationForm(primary,id){
  assert(primary.control==='#alertDeliveryTest' && primary.selected===id && primary.status===200 &&
    primary.changed===false && primary.image.geometry.visible && primary.image.geometry.text);
  assert.deepEqual(primary.submitted,{deliveryId:id});
  assert.equal(primary.returned.length,1);
  const [item]=primary.returned;
  assert(item.deliveryId===id && item.transport==='fixture' && item.status==='delivered' &&
    item.externalDeliveryPerformed===false && item.eventId);
  assert.deepEqual(item.retryPolicy,{maxAttempts:2,backoffMs:750,bounded:true});
  assert.equal(primary.stored.length,3);
  assert.equal(primary.stored.filter(x=>x.deliveryId===id && x.transport==='fixture' && !x.dryRun).length,2);
  assert(primary.stored.every(x=>x.deliveryId===id && x.externalDeliveryPerformed===false));
  assert(primary.stored.some(x=>x.eventId===item.eventId && x.status===item.status && x.transport==='fixture'));
}
async function viewer(p,base){
  assert.equal((await p.goto(base+'/client/dashboard')).status(),200);
  await p.locator('#views').waitFor();
  assert.equal(await p.locator('a[href^="/ops"],[data-vms-integrations]').count(),0);
  const denied=[];
  for(const url of ['/ops/vlm','/ops/events',profiles,alerts]){
    const body=await get(p,base,url,403);
    assert(!/data-vms-integrations|alertDeliveryEndpoint|opsVlmSaveProfile/.test(body));
    denied.push(url);
  }
  return {normal:{dashboard:200},error:{denied,status:403},boundary:{opsLinks:0}};
}

export async function checkIntegrations(browser,handle,feature,isolate,dir){
  const {runtime}=handle,base=runtime.httpBase,id=owned(runtime),errors=[],results=[];
  const save=(name,data)=>fs.writeFileSync(path.join(dir,'integrations-'+name+'.json'),JSON.stringify(data),{mode:0o600,flag:'wx'});
  for(const [i,check] of [vlm,delivery,viewer].entries()){
    const owner=await roleContext(browser,runtime,cases[i].role,isolate);
    let p;
    try{
      p=await owner.context.newPage();
      p.on('pageerror',e=>errors.push(e.message));
      p.on('response',r=>{
        const route=new URL(r.url()).pathname;
        if(route.startsWith('/ops/') || route==='/auth/whoami')fs.appendFileSync(path.join(dir,'integrations-http.jsonl'),
          JSON.stringify({role:owner.role,route,status:r.status()})+'\n',{mode:0o600});
      });
      const data=await check(p,base,id,dir,runtime.durationIntegrations);
      save('step-'+i,data);
      assert.deepEqual([...owner.blocked,...errors],[]);
      results.push({...cases[i],result:'PASS',oracleSha256:feature.files[cases[i].oracle],...data});
    }catch(error){
      const state=await p?.locator('body').innerText({timeout:1000}).then(s=>s.slice(0,2400)).catch(()=>null);
      save('failure',{message:error.message,stack:error.stack,state,errors});
      await p?.screenshot({path:path.join(dir,'integrations-failure.png'),timeout:1500}).catch(()=>{});
      throw error;
    }finally{await owner.context.close();}
  }
  return results;
}
