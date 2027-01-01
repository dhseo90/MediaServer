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
  fs.writeFileSync(dir+'sources.json',JSON.stringify({sources:ids.map((sourceId,i)=>({...sources[0],
    sourceId,displayName:names[i],kind:'file',file:files[i],canonicalSourceKey:'file:'+files[i],
    site:'본관',floor:i<2?'외부':'실내',group:'본관',zone:'',enabled:true,recording:{enabled:false}}))}));
  fs.writeFileSync(dir+'views.json',JSON.stringify({views:ids.map((id,i)=>({...views[0],viewId:id,
    sourceId:id,displayName:names[i],enabled:true,maxTiles:4}))}));
}

export async function photograph(page,name){
  const output=process.env.VMS_MANAGEMENT_CAPTURES;
  if(output)fs.mkdirSync(output,{recursive:true});
  for(const language of ['en','ko'])for(const theme of ['light','dark']){
    await consoleAppearance(page,language,theme);
    for(const width of [320,390,760,1180,1440]){
      await page.setViewportSize({width,height:width<500?844:900});
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
        name+' overflow '+width+' '+language+' '+theme);
      if(output && language==='ko' && (width===1440 || (width===390 && theme==='dark'))){
        await page.screenshot({path:output+'/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});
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
