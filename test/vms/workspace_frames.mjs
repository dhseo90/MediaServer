// 파일 용도: 운영·시청 화면의 폭과 가림, 두 언어와 테마를 실제 브라우저로 확인한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {consoleAppearance} from './ui_observation.mjs';

export async function frames(page,name,inspect=async()=>{}){
  const dir=process.env.W9_OUTPUT;
  if(dir)fs.mkdirSync(dir,{recursive:true});
  for(const lang of ['en','ko'])for(const theme of ['light','dark']){
    if(await page.locator('body.auth-shell').count()){
      await page.locator('.language-select').selectOption(lang);
      if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('#themeToggleBtn').click();
      await page.locator('html[lang="'+lang+'"][data-theme="'+theme+'"]').waitFor();
    }else await consoleAppearance(page,lang,theme);
    for(const width of [320,390,760,1180,1440]){
      await page.setViewportSize({width,height:width<500?844:900});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const problems=await page.evaluate(()=>{
        const errors=[];
        if(document.documentElement.scrollWidth>innerWidth+1){
          errors.push('page '+document.documentElement.scrollWidth);
          for(const el of document.querySelectorAll('body *')){
            const r=el.getBoundingClientRect();
            if(r.right>innerWidth+1)errors.push(el.tagName+' '+el.className+' '+r.right);
          }
        }
        for(const el of document.querySelectorAll('main :is(button,input,select,summary,a,textarea)')){
          const box=el.getBoundingClientRect();
          if(!box.width||!box.height||el.closest('details:not([open])')&&!el.matches('summary'))continue;
          if(box.left< -1||box.right>innerWidth+1)errors.push(el.tagName+' '+el.id+' outside');
          const x=box.left+box.width/2,y=box.top+box.height/2;
          if(y<60||y>=innerHeight||getComputedStyle(el).pointerEvents==='none'||el.matches(':disabled'))continue;
          const above=document.elementFromPoint(x,y);
          if(above&&!el.contains(above)&&!above.contains(el)&&!el.closest('label')?.contains(above))
            errors.push(el.tagName+' '+el.id+' covered by '+above.tagName+' '+above.className);
        }
        return errors;
      });
      if(dir&&problems.length&&await page.locator('input[type=password]').count()===0)
        await page.screenshot({path:dir+'/overflow-'+name+'-'+width+'.png'});
      assert.deepEqual(problems,[],name+' '+width+' '+lang+' '+theme+': '+problems.join(','));
      await inspect(lang,width);
      if(dir&&lang==='ko'&&(width===1440||width===390&&theme==='dark')){
        assert.equal(await page.locator('input[type=password]').evaluateAll(nodes=>nodes.some(i=>i.value.length)),false);
        await page.screenshot({path:dir+'/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});
      }
    }
  }
  console.log(name,'20 viewport checks');
}
