import {recordReviewCleanup} from './va_review_test_artifacts.mjs';
import { isolatedChromeArgs, browserEnvironment } from "./official_test_browser.mjs";
import path from 'node:path';
import {recorder, reviewAccessSettled, setReviewViewport} from './va_review_ui_trace.mjs';
// 파일 용도: 실제 Ops 변경 영역의 출시 제한·이력·A·늦은 capability 응답을 확인한다.
import {resolvePlaywrightModule,resolveNativeBrowserExecutable} from './v390_ui_native_adapter.mjs';
export async function verifyReleaseUi({base,repo,artifacts,packages,aInfo,cookies,report,check,started}){
  const {playwright,moduleVersion}=resolvePlaywrightModule();
  const browser=await playwright.chromium.launch({headless:true,chromiumSandbox:true,env:browserEnvironment(),executablePath:resolveNativeBrowserExecutable(),args:[...isolatedChromeArgs(),'--disable-background-networking','--disable-component-update','--no-first-run']});
  let uiEvidence,activePage;
  report.browser={moduleVersion,detailMatrix:'model-not-adopted-matrix.json',checks:[],screenshots:[],closed:false};
  const ui=async(ok,id)=>{await uiEvidence.mark(activePage,id,ok);check(ok,'browser '+id);report.browser.checks.push(id);};
  const cookie=async(ctx,value)=>ctx.addCookies(value.split('; ').map(v=>{const at=v.indexOf('=');return {name:v.slice(0,at),value:v.slice(at+1),url:base,httpOnly:true,sameSite:'Lax'};}));
  try{
  uiEvidence=recorder(path.join(artifacts.outputDir,'browser-detail'),'V450-E02/U01/U03',artifacts.detailScreenshot);await uiEvidence.attachBrowser(browser);
    const ctx=await browser.newContext({viewport:{width:1280,height:900}});await cookie(ctx,cookies[0]);
    const page=await ctx.newPage();activePage=page;page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const open=async()=>{await page.goto(base+'/ops/events');await page.locator('#opsEvidenceChannel option[value="1"]').waitFor({state:'attached'});await page.selectOption('#opsEvidenceChannel','1');await page.click('#opsEvidenceRefresh');await page.locator(`[data-package-id="${packages[0]}"]`).click();await page.locator('#opsVaReviewStatus').filter({hasText:'품질 미충족'}).waitFor();};
    await open();await page.fill('#opsVaReviewQuestion','유효한 질문');
    await ui(await page.locator('#opsVaReviewExecute').isDisabled(),'admin model execution disabled with release reason');
    await page.locator('#opsVaReviewRows button').first().click();await page.locator('#opsVaReviewResult h5').first().waitFor();
    await ui((await page.locator('#opsVaReviewResult').innerText()).includes('밝기'),'historical result remains readable');
    const request=await ctx.request.post(base+'/ops/api/recordings/va-reviews',{data:{packageId:packages[0],question:'stale tab valid question',provider:'ollama'}});
    await ui(request.status()===409&&(await request.json()).error==='review-model-not-adopted','stale tab direct request rejected on server');
    for(const [width,theme] of [[1280,'light'],[390,'dark']]){
      await setReviewViewport(page,width,theme);
      const panel=page.locator('section[aria-label="영상 근거 검토"]');await panel.scrollIntoViewIfNeeded();
      const file=`54-model-${width}-${theme}-${started}.png`;report.browser.screenshots.push(await artifacts.screenshot(panel,file,{width,theme}));
      await ui(await panel.locator('#opsVaReviewExecute').isDisabled(),'responsive disabled '+width+' '+theme);
    }
    await uiEvidence.matrix(page,'section[aria-label="영상 근거 검토"]','model-not-adopted');
    let release;let seen;let finished;let routeStarted=false;
    const pending=new Promise(r=>seen=r),gate=new Promise(r=>release=r),settled=new Promise(r=>finished=r);
    const pattern='**/ops/api/recordings/va-reviews?*';
    // 지연 응답을 완료한 뒤 route를 제거한다. callback 오류도 호출자가 회수해 HTTP finally로 전달한다.
    const delayed=async route=>{routeStarted=true;let error;try{const response=await route.fetch({timeout:5000});seen();await gate;await route.fulfill({response});}
      catch(e){error=e;seen();}finally{finished(error);}};
    await page.route(pattern,delayed,{times:1});
    try{
      await page.click('#opsVaReviewRefresh');await Promise.race([pending,page.waitForTimeout(6000).then(()=>{throw Error('delayed capability request missing');})]);
      await page.selectOption('#opsEvidenceKind','A');await page.locator(`[data-package-id="${aInfo.missingId}"]`).click();await page.locator('#opsAReviewQuestion').waitFor();
    }finally{release();const error=routeStarted?await settled:null;await page.unroute(pattern,delayed);if(error)throw error;}
    await page.fill('#opsAReviewQuestion','선택 sample 위치 자료를 확인하고 싶습니다.');
    await page.locator('#opsAReviewPrepare:enabled').waitFor();
    await ui(await page.locator('#opsVaReviewExecute').count()===0&&!await page.locator('#opsAReviewPrepare').isDisabled(),'late model response cannot replace A selection');
    await page.click('#opsAReviewPrepare');await page.click('#opsAReviewConfirm');await page.waitForFunction(()=>!document.getElementById('opsAReviewExecute').disabled);
    await page.click('#opsAReviewExecute');await page.locator('#opsAReviewResult h5').first().waitFor();
    const text=await page.locator('#opsAReviewResult').innerText();await ui(text.includes('자료')&&text.includes('서버 규칙'),'A confirm execute store result and server material guide');
    const aShot=`54-A-${started}.png`;report.browser.screenshots.push(await artifacts.screenshot(page.locator('#opsAReviewPanel'),aShot));
    await open();let fail=true;await page.route(pattern,async route=>{if(fail)await route.fulfill({status:503,contentType:'application/json',body:'{"error":"review-store-unavailable"}'});else await route.continue();});
    await page.click('#opsVaReviewRefresh');await page.locator('#opsVaReviewStatus').filter({hasText:'완료하지 못했습니다'}).waitFor();
    await ui(await page.locator('#opsVaReviewExecute').isDisabled(),'communication failure never enables execution');fail=false;
    await page.click('#opsVaReviewRefresh');await page.locator('#opsVaReviewStatus').filter({hasText:'품질 미충족'}).waitFor();await page.unroute(pattern);
    await ui(await page.locator('#opsVaReviewRows button').count()===1,'error recovery retains history and release restriction');
    for(const i of [1,2,3]){const role=await browser.newContext();await cookie(role,cookies[i]);const p=await role.newPage();activePage=p;const response=await p.goto(base+'/ops/events');
      if(i===1){await p.locator('#opsEvidenceChannel option[value="1"]').waitFor({state:'attached'});await p.selectOption('#opsEvidenceChannel','1');await p.click('#opsEvidenceRefresh');await p.locator(`[data-package-id="${packages[0]}"]`).click();await p.locator('#opsVaReviewRows button').first().waitFor();await ui(await p.locator('#opsVaReviewExecute').isDisabled(),'read only history without execution');}
      else {
        const settled=await reviewAccessSettled(p,response,i===2);
        await ui(settled && await p.locator('#opsVaReviewRows button').count()===0,'unauthorized role/channel has no history '+i);
      }
      await role.close();
    }
    activePage=page;await ui(errors.length===0,'changed page no script errors');await ctx.close();report.scopedBrowserExecuted=true;
  }finally{
    await recordReviewCleanup(report,'browser',async()=>{
      await browser.close();report.browser.closed=!browser.isConnected();
      if(!report.browser.closed) throw Error('browser still connected');
    });
    if(uiEvidence) await recordReviewCleanup(report,'browser-evidence',()=>uiEvidence.close());
  }
  if(report.cleanup.errors?.length) throw Error('cleanup '+report.cleanup.errors[0].step);
}
