// 파일 용도: 승인 화면의 실제 영상과 이벤트 또는 검색 원본을 확인한 뒤 같은 뷰포트에서 저장한다.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';

export async function captureConsole(page,name) {
  const dir=process.env.VMS_CONSOLE_CAPTURES;
  if(!dir)return;
  fs.mkdirSync(dir,{recursive:true});
  const live=name!=='ops-search';
  for(const [width,lang,theme] of [[1440,'ko','dark'],[1440,'ko','light'],[390,'ko','dark'],[390,'en','light'],
    [320,'en','dark'],[760,'ko','light'],[1180,'en','dark']]){
    await page.setViewportSize({width,height:width===1440?900:844});
    await page.locator('header .language-select').selectOption(lang);
    if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#themeToggleBtn').click();
    await page.locator('html[lang="'+lang+'"][data-theme="'+theme+'"]').waitFor();
    if(live){
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-tile] video')).filter(v=>v.videoWidth && !v.paused && v.readyState>=2).length>=2);
      assert(await page.locator('#liveDockEvents .live-dock-event').count());
      if(name==='client-live'){
        assert.equal(await page.locator('[data-ops-live-recording-strip],[data-ops-scene-photo]').count(),0);
      }else if(width===1440){
        await page.locator('[data-ops-live-recording-strip]').waitFor();
        await page.locator('[data-ops-scene-photo]').first().waitFor();
      }
    }else{
      const video=page.locator('#opsSearchRows video');
      await video.scrollIntoViewIfNeeded();
      await video.evaluate(v=>v.play());
      await page.waitForFunction(()=>{const v=document.querySelector('#opsSearchRows video');return v && !v.paused && v.videoWidth>0 && v.currentTime>0;});
    }
    if(live || width>=861)await page.evaluate(()=>window.scrollTo(0,0));
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow at '+width);
    await page.screenshot({path:path.join(dir,[name,width,theme,lang].join('-')+'.png')});
  }
}
