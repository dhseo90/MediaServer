// 파일 용도: 로컬 서버의 VLM 설정과 외부 전송 동의, 저장·재조회 및 권한 회수를 확인한다.
import assert from 'node:assert/strict';
import {roleContext} from './live_browser.mjs';
import {frames} from './workspace_frames.mjs';

export function publicVlm(text){
  assert(!/default-off|sidecar|promotion guard|S05|dry-run|provider logging|local-unsupported|not-run|pending-evaluation|profile draft/i.test(text));
}
export async function checkVlm(browser,handle,isolate){
  const {runtime}=handle,base=runtime.httpBase;
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const profiles='/ops/api/vlm/profiles';
  const p=await context.newPage(),writes=[],errors=[];
  const state=(phase='ready')=>p.locator('[data-vms-integrations=vlm][data-state='+phase+']').waitFor();
  const select=async(name,value)=>{await p.selectOption('#opsVlm'+name,value);await state();};
  const save=p.locator('#opsVlmSaveProfile'),enable=p.locator('#opsVlmProfileEnabled');
  const open=async()=>{await p.goto(base+'/ops/vlm');await state();};
  p.on('pageerror',e=>errors.push(e.name));
  p.on('request',r=>{if(r.method()!=='GET')writes.push(r.method()+' '+new URL(r.url()).pathname);});
  const framesOf=async(name,anchor)=>{
    await frames(p,name,async(lang)=>{
      const text=await p.locator('body').innerText();
      publicVlm(text);
      assert(!/\.\s*·/.test(text),'redundant separator after sentence');
      assert((await p.locator('header.app-chrome').boundingBox()).height<=60,'one header line');
      if(anchor)await p.locator(anchor).evaluate(n=>n.scrollIntoView({block:'center'}));
      else await p.evaluate(()=>window.scrollTo(0,0));
      assert.match(await p.locator('h2').first().innerText(),lang==='ko'?/설정/:/settings/i);
    });
  };
  try{
    await open();
    const visible=await p.locator('body').innerText();
    const example=/예시 평가/.test(visible)&&/이 장비의.*아닙니다/.test(visible);
    assert(await p.locator('#opsVlmExternalTransferWarningAck').isVisible());
    assert(await p.locator('#opsVlmExternalTransferWarningAck').isDisabled());
    await select('PrivacyMode','cloud-allowed');
    await select('CloudOptIn','acknowledged');
    await p.click('[data-vlm-option-id=cloud-gemini-2-5-flash]');
    assert.match(await p.locator('[data-vlm-option-row=cloud-gemini-2-5-flash]').innerText(),/이 장비의 .*사용하지 않습니다.*네트워크/);
    const estimate=await p.locator('[data-vlm-option-row=local-qwen3-vl-8b]').innerText();
    assert.match(estimate,/보통 [0-9.]+초, 느리면 [0-9.]+초/);
    assert(!/P50|P95/.test(estimate));
    console.log('example',example,'save blocked',await save.isDisabled(),'activation blocked',await enable.isDisabled());
    assert(await save.isDisabled());
    assert(example&&await enable.isDisabled());
    const consent=p.locator('#opsVlmExternalTransferWarningAck'),review=p.locator('#opsVlmProviderLoggingReviewed');
    await consent.check();assert(await save.isDisabled());
    await framesOf('cloud','#opsVlmExternalTransferWarningAck');
    await review.check();assert(await save.isEnabled());
    assert.deepEqual(writes,[]);
    await select('PrivacyMode','local-only');
    await select('CloudOptIn','not-acknowledged');
    assert(!await consent.isChecked()&&!await review.isChecked());
    p.once('dialog',d=>d.accept());
    await p.click('#vlm-new');
    assert.equal(await p.inputValue('#opsVlmPrivacyMode'),'local-only');
    await state();
    await framesOf('empty');
    await select('HardwareClass','local-unsupported');
    assert(await save.isDisabled());
    assert.match(await p.locator('#vlm-models').innerText(),/지원|사양|메모리/);
    await select('HardwareClass','local-standard');
    const name=p.locator('#opsVlmProfileId');
    const write=async id=>{
      if(await name.evaluate(n=>n.readOnly))assert.equal(await name.inputValue(),id);
      else await name.fill(id);
      const [answer]=await Promise.all([p.waitForResponse(r=>r.url()===base+profiles+'/'+id&&r.request().method()==='PUT'),
        save.press('Enter')]);
      assert([200,201].includes(answer.status()));
      await state();
      const {vlmProfile:r}=await (await context.request.get(base+profiles+'/'+id)).json();
      assert.equal(r.id,id);assert.equal(r.activation.enabled,false);
      assert.equal(r.privacyGuard.externalTransfer,false);
      assert.equal(r.runtimeContract.runtimeCallAllowed,false);
      assert.equal(r.contractInvariants.cloudProviderApiCalled,false);
    };
    await name.fill('entrance');await framesOf('new','#vlm-editor');
    await write('entrance');
    await p.click('#vlm-new');await state();
    await p.click('[data-vlm-option-id=local-qwen3-vl-4b]');
    await write('parking');
    assert.equal(await p.locator('[data-edit-vlm]').count(),2);
    await p.click('[data-edit-vlm=entrance]');await state();
    assert.equal(await name.inputValue(),'entrance');
    await framesOf('list');
    await p.selectOption('#opsVlmPromptProfile','operator-question-review');
    p.once('dialog',d=>d.dismiss());
    await p.click('[data-edit-vlm=parking]');await state();
    assert.equal(await name.inputValue(),'entrance');
    assert.equal(await p.inputValue('#opsVlmPromptProfile'),'operator-question-review');
    await write('entrance');
    assert.equal((await (await context.request.get(base+profiles+'/entrance')).json()).vlmProfile.promptProfile.id,'operator-question-review');
    await p.click('#vlm-tech > summary');
    assert.match(await p.locator('#vlm-tech').innerText(),/default-off/);
    await p.click('#vlm-tech > summary');
    await framesOf('example','#vlm-examples');
    await p.click('#vlm-remove');
    assert.equal((await context.request.get(base+profiles+'/entrance')).status(),200);
    await p.click('#vlm-remove');await state();
    assert.equal((await context.request.get(base+profiles+'/entrance')).status(),404);
    await p.route(base+profiles,r=>r.fulfill({status:503,json:{error:'private-marker'}}),{times:1});
    await p.click('#opsVlmRefresh');await state('failed');
    await framesOf('failure');
    await p.click('#opsVlmRefresh');await state();
    await p.route(base+profiles,r=>r.fulfill({status:403,json:{error:'private-marker'}}),{times:1});
    await p.click('#opsVlmRefresh');await state('denied');
    assert(!/entrance|parking|private-marker/.test(await p.locator('#vms-main-content').evaluate(n=>n.outerHTML)));
    assert.deepEqual(writes,[...['entrance','parking','entrance'].map(id=>'PUT '+profiles+'/'+id),'DELETE '+profiles+'/entrance']);
    assert.deepEqual([...errors,...blocked],[]);
  }finally{await context.close();}
}

// 실제 저장소에서 고사양·기존 실행 환경 재선택과 취소, 실행 금지 상태를 읽는다.
export async function checkConditions(browser,handle,isolate){
  const {runtime}=handle,base=runtime.httpBase;
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const p=await context.newPage(),problems=[];
  const check=(name,value)=>{console.log(name,value?'PASS':'FAIL');if(!value)problems.push(name);};
  const state=()=>p.locator('[data-vms-integrations=vlm][data-state=ready]').waitFor();
  const choose=async(id,v)=>{await p.selectOption('#opsVlm'+id,v);await state();};
  const url=id=>base+'/ops/api/vlm/profiles/'+id;
  const read=async id=>(await (await context.request.get(url(id))).json()).vlmProfile;
  const save=async id=>{
    const [reply]=await Promise.all([p.waitForResponse(r=>r.url()===url(id)&&r.request().method()==='PUT'),
      p.press('#opsVlmSaveProfile','Enter')]);
    assert([200,201].includes(reply.status()),'save '+id+' '+reply.status());
    await state();
  };
  try{
    await p.goto(base+'/ops/vlm');await state();
    await choose('HardwareClass','local-unsupported');
    check('no usable model',/사양|메모리/.test(await p.innerText('#vlm-current')));
    let dismissed=false;
    const dismiss=async d=>{dismissed=true;await d.dismiss();};
    p.on('dialog',dismiss);
    await p.click('#vlm-new');await state();
    check('discard conditions',dismissed&&await p.inputValue('#opsVlmHardwareClass')==='local-unsupported');
    p.off('dialog',dismiss);
    await choose('HardwareClass','local-high');await choose('RuntimeReadiness','ready');
    await p.click('[data-vlm-option-id=local-qwen3-vl-30b]');
    await p.fill('#opsVlmProfileId','warehouse');
    await save('warehouse');
    const prior=await read('warehouse');
    assert.equal(prior.selectedOptionId,'local-qwen3-vl-30b');
    const seed=await context.request.put(url('warehouse'),{headers:{Origin:base},data:{...prior,runtime:'vllm',
      promptProfile:{id:'stored-task',version:'v3',language:'en'},evaluation:{candidateId:'',expectedCatalogRevision:'',expectedProvenanceDigest:''}}});
    assert.equal(seed.status(),200);
    await p.reload();await state();
    await p.click('[data-edit-vlm=warehouse]');await state();
    check('restored high model',await p.inputValue('#opsVlmHardwareClass')==='local-high'&&
      await p.locator('[data-vlm-option-id=local-qwen3-vl-30b][aria-pressed=true]').count()===1);
    assert(await p.isEnabled('#opsVlmSaveProfile'));
    await save('warehouse');
    const after=await read('warehouse');
    check('unchanged engine and task',after.runtime==='vllm'&&after.promptProfile.id==='stored-task'&&
      after.promptProfile.version==='v3'&&after.promptProfile.language==='en');
    await p.click('#vlm-new');await state();
    await p.fill('#opsVlmProfileId','sample-local');
    await p.click('#vlm-examples');
    await p.click('[data-vlm-evaluation-candidate-id=eval-qwen8b-event-review-default]');
    await p.check('#opsVlmProfileEnabled');
    assert.equal(await p.inputValue('#opsVlmActivationStatus'),'active');
    dismissed=false;p.on('dialog',dismiss);
    await choose('HardwareClass','local-low');
    check('evaluation retained',dismissed&&await p.inputValue('#opsVlmActivationStatus')==='active'&&
      await p.inputValue('#opsVlmHardwareClass')==='local-standard');
    p.off('dialog',dismiss);
    assert(await p.isChecked('#opsVlmProfileEnabled'));
    // 실행 환경 미설정에서의 활성화는 서버가 거부해야 한다.
    const [rejected]=await Promise.all([p.waitForResponse(r=>r.url()===url('sample-local')&&r.request().method()==='PUT'),
      p.press('#opsVlmSaveProfile','Enter')]);
    assert.equal(rejected.status(),400);
    await state();
    assert.equal((await context.request.get(url('sample-local'))).status(),404);
    p.once('dialog',d=>d.accept());
    await choose('RuntimeReadiness','ready');
    assert(!await p.isChecked('#opsVlmProfileEnabled'));
    await p.click('[data-vlm-evaluation-candidate-id=eval-qwen8b-event-review-default]');
    await p.check('#opsVlmProfileEnabled');
    await save('sample-local');
    const stored=await read('sample-local');
    assert.equal(stored.activation.enabled,true);
    assert.equal(stored.runtimeContract.runtimeCallAllowed,false);
    check('active setting is not running',/실행 안 함|실행 중지/.test(await p.innerText('#vlm-current')));
    assert.deepEqual(blocked,[]);
    assert.deepEqual(problems,[]);
  }finally{await context.close();}
}
