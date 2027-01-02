// 파일 용도: 운영 편집 화면의 격리된 카메라와 촬영 조건을 준비한다.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {consoleAppearance} from './ui_observation.mjs';

export function prepareManagement(tmp,sources,env){
  const names=['정문','중앙 공원','휴게실','식당'];
  const media=process.env.VMS_MANAGEMENT_MEDIA;
  const files=media?names.map((_,i)=>'cam-'+i+'.mp4'):
    ['sample_h264.mp4','sample_h264_video_only.mp4','va_four_scene_sample.mp4','va_sports_sample.mp4'];
  env.MEDIA_SERVER_FILE_ROOT=fs.realpathSync(media||'video');
  const dir=tmp+'/registry/',views=JSON.parse(fs.readFileSync(dir+'views.json')).views;
  const ids=names.map((_,i)=>String(9001+i));
  // 작업 화면의 촬영용 카메라에 연결한 룰만 표시한다. 공식 시드 파일은 바꾸지 않는다.
  const settings=JSON.parse(fs.readFileSync(dir+'analysis.json'));
  settings.vaRules=[];
  fs.writeFileSync(dir+'analysis.json',JSON.stringify(settings));
  fs.writeFileSync(dir+'sources.json',JSON.stringify({sources:ids.map((sourceId,i)=>({...sources[0],
    sourceId,displayName:names[i],kind:'file',file:files[i],canonicalSourceKey:'file:'+files[i],
    ownerGroup:'',site:['본관','중앙 공원','본관','별관'][i],floor:['외부','산책로','2층','1층'][i],group:i===0?'본관':'',zone:['출입구','남측','휴게실','식당'][i],enabled:true,recording:{enabled:false}}))}));
  fs.writeFileSync(dir+'views.json',JSON.stringify({views:ids.map((id,i)=>({...views[0],viewId:id,
    sourceId:id,displayName:names[i],enabled:true,maxTiles:4}))}));
}

export async function photograph(page,name){
  const output=process.env.VMS_MANAGEMENT_CAPTURES;
  if(output)fs.mkdirSync(output,{recursive:true});
  for(const language of ['en','ko'])for(const theme of ['light','dark']){
    await consoleAppearance(page,language,theme);
    const key=name.split('-')[0];
    const panel=['checks','drafts','audit'].includes(key)?page.locator('#rule-'+key):null;
    if(panel && await panel.count() && !await panel.evaluate(b=>b.open))await panel.locator(':scope > summary').click();
    for(const width of [320,390,760,1180,1440]){
      await page.setViewportSize({width,height:width<500?844:900});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
        name+' overflow '+width+' '+language+' '+theme);
      assert(await page.evaluate(()=>{
        const heading=document.querySelector('.manage-heading h2').getBoundingClientRect();
        const menu=document.querySelector(innerWidth>860?'header .account-menu':'header .vms-nav-toggle').getBoundingClientRect();
        return heading.width>0 && heading.top>=0 && heading.top<52 && [...document.querySelectorAll('.manage-heading > *')].every(el=>el.getBoundingClientRect().right<=menu.left+1);
      }),name+' header '+width+' '+language+' '+theme);
      if(panel && await panel.count())assert(await panel.evaluate(b=>b.open),'closed '+name);
      if(output && language==='ko' && (width===1440 || (width===390 && theme==='dark'))){
        assert(!/V390 Acceptance|Manual UI Fulltest/.test(await page.locator('main').innerText()));
        const suffix=name+'-'+width+'-'+theme+'.png';
        await page.screenshot({path:output+'/'+suffix,animations:'disabled'});
        const video=page.locator('#opsVaRuleGeometryPreview');
        if((name==='detail'||name==='line')&&await video.isVisible())
          await video.screenshot({path:output+'/video-'+suffix,animations:'disabled'});
      }
    }
  }
  console.log(name,'20 viewport checks');
}

// 이동한 조작의 바깥 영역부터 차례로 연다. 숨겨진 조작 자체를 강제로 실행하지 않는다.
export async function revealRule(control){
  const summaries=control.locator('xpath=ancestor::details[not(@open)]/summary');
  while(await summaries.count())await summaries.first().click();
}

export async function photographDisclosure(page,selector,name){
  const box=page.locator(selector);
  const summary=box.locator(':scope > summary');
  if(!await box.evaluate(node=>node.open))await summary.click();
  await photograph(page,name);
  if(await box.evaluate(node=>node.open))await summary.click();
}

export async function photographAudit(page){
  for(const [i,name] of ['filters','more'].entries())
    await photographDisclosure(page,'.audit-controls > details:nth-of-type('+(i+1)+')','audit-'+name);
}

export async function verifyRevertedEdit(page,input){
  const before=await input.inputValue();
  const dirty=()=>page.locator('#vms-main-content').getAttribute('data-dirty');
  assert.equal(await dirty(),'false');
  await input.fill(before+'동');
  assert.equal(await dirty(),'true');
  await input.fill(before);
  assert.equal(await dirty(),'false','reverting a field should clear the save highlight');
}
