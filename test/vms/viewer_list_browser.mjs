// 파일 용도: 시청자 전체 카메라 목록과 직접 이벤트 이동, 표시 제한·오류·권한 회수를 관측한다.
import assert from 'node:assert/strict';
import {roleContext} from './live_browser.mjs';
import {frames} from './workspace_frames.mjs';
import {consoleAppearance} from './ui_observation.mjs';

const forbidden=/viewer.safe|소스 상태|command plan|digest|forecast|locator|미제공|not provided|우선순위 \d|priority \d|private-marker|rtsp:|debugCounters|bbox|\{\s*"/i;
export async function checkViewer(browser,handle,isolate){
  const {runtime}=handle,base=runtime.httpBase;
  const {context,blocked}=await roleContext(browser,runtime,'viewer',isolate);
  const failures=[];
  function check(key,pass){console.log(key,pass?'PASS':'FAIL');if(!pass)failures.push(key);}
  try{
    const p=await context.newPage();
    const root='/client/api/views';
    const source=(await (await context.request.get(base+root)).json()).views[0];
    const response=await (await context.request.get(base+root+'/'+source.viewId+'/dashboard')).json();
    const names=['중앙 현관','지하 주차장','서문 보행로','물류 출입구'];
    let count=4,mode='many';
    const views=()=>Array.from({length:count},(_,i)=>({...source,viewId:'cam-'+i,displayName:names[i]||'동쪽 통로 '+(i+1)}));
    const headings=new Map();
    const geometry=async lang=>{
      const page=new URL(p.url()).pathname;
      const width=p.viewportSize().width;
      const title=p.locator('.viewer-top h2');
      const start=await title.evaluate(n=>n.getBoundingClientRect().left);
      const key=lang+' '+width;
      if(page==='/client/dashboard')headings.set(key,start);
      else if(page==='/client/events'){
        const left=headings.get(key);
        check('same heading '+key+' '+left+'/'+start,Math.abs(left-start)<1);
      }
      const layout=await p.evaluate(()=>{
        const main=document.querySelector('#vms-main-content').getBoundingClientRect();
        const node=document.querySelector('#views .viewer-history>p,#views .camera-row,#views .event-row');
        const style=node&&getComputedStyle(node);
        return [main.left,innerWidth-main.right,style?.paddingLeft,style?.paddingRight];
      });
      check('symmetric '+p.viewportSize().width+' '+layout.join('/'),
        Math.abs(layout[0])<1&&Math.abs(layout[1])<1&&layout[2]===(p.viewportSize().width<=680?'10px':'16px')&&layout[3]===layout[2]);
    };
    const actual=async()=>{
      console.log('native',source.displayName,response.health?.status,response.events?.recent?.length);
      await p.goto(base+'/client/dashboard');
      await p.locator('.camera-row .viewer-condition').first().waitFor();
      await p.waitForLoadState('networkidle');
      await frames(p,'native-list',geometry);
      await p.locator('.camera-row button.view').first().click();
      await p.locator('#detail .viewer-condition').waitFor();
      await frames(p,'native-detail');
      await p.goto(base+'/client/events');
      await p.waitForLoadState('networkidle');
      await frames(p,'native-events',geometry);
      check('no camera total on events',await p.locator('.viewer-top>span').count()===0);
      if(await p.locator('.event-row').count()){
        await p.locator('.event-row').first().click();
        await p.locator('[data-event-detail]').waitFor();
        await frames(p,'native-event-detail');
      }
    };
    await actual();
    await p.route(base+root+'**',async route=>{
      const path=new URL(route.request().url()).pathname;
      if(mode==='denied')return route.fulfill({status:403,json:{error:'private-marker'}});
      if(path===root)return route.fulfill({json:{ok:true,views:views()}});
      const i=Number(path.split('/')[4].slice(4));
      if(mode==='failure'||i===1&&mode.startsWith('mixed'))return route.fulfill({status:503,json:{error:'private-marker'}});
      const view=views()[i];
      const status=['live','stale','offline','connecting'][i%4];
      const recent=mode.endsWith('empty')?[]:Array.from({length:i===0?12:1},(_,j)=>({
        eventId:'hidden-event-'+i+'-'+j,eventType:['intrusion','line-crossing','presence'][j%3],status:'recorded',className:'person',
        updateTime:Date.now()-60000*(j+1+i),scenarioName:'private-marker'}));
      const events={provided:true,countsByType:[],recent,sourceStatusDigest:{viewerSafe:true,digestItems:[{sourceStatus:status}]}};
      if(i===0)events.maintenanceDigest={viewerSafe:true,digestItems:[{maintenanceState:'maintenance',summaryText:'maintenance summary available'}]};
      if(i===1&&mode!=='empty')Object.assign(events,{clientOperationsNotice:{viewerSafe:true,noticeItems:[{operationsStatus:'degraded'}]},
        clientActionNoticePreview:{viewerSafe:true,noticeItems:[{noticeStatus:'degraded',viewerSafeTitle:'private-marker'}]}});
      return route.fulfill({json:{...response,view,health:path.endsWith('dashboard')?{status,summary:'private-marker'}:undefined,events}});
    });
    const go=async(url)=>{
      await p.goto('about:blank');
      await p.goto(base+'/client/'+url);
      await p.waitForLoadState('networkidle');
    };
    const clean=async()=>{
      const content=await p.locator('main').evaluate(node=>node.outerHTML);
      assert(!/hidden-event-|cam-\d|private-marker|<img\b|<video\b/.test(content),'material in client content');
      assert(!forbidden.test(await p.locator('body').innerText()));
    };
    let release;
    const pending=new Promise(done=>{release=done;});
    await p.route(base+root,async route=>{await pending;await route.fulfill({status:503,json:{error:'private-marker'}});},{times:1});
    await p.goto(base+'/client/events');
    const messageGeometry=async selector=>{
      const hint=p.locator(selector).first();
      await hint.waitFor();
      for(const width of [320,390,760,1180,1440]){
        await p.setViewportSize({width,height:width<500?844:900});
        const gap=width<=680?'10px':'16px';
        assert.deepEqual(await hint.evaluate(node=>[getComputedStyle(node).paddingLeft,getComputedStyle(node).paddingRight]),[gap,gap]);
      }
    };
    try{await messageGeometry('#views>p[role=status]');}finally{release();}
    await messageGeometry('#detail>[role=alert]');
    await go('dashboard#view=cam-0');
    check('healthy',!/점검 중|Maintenance is in/.test(await p.locator('main').innerText()));
    mode='mixed-empty';
    await go('dashboard#view=cam-2');
    const empty=await p.locator('#detail').innerText();
    check('isolated empty',!/실패|못했|failed|could not/i.test(empty)&&empty.split(/없습니다|No (?:events|new notices)/i).length===2);
    mode='mixed';
    await go('events');
    check('partial',await p.locator('.event-row').count()>0&&/실패|못했|failed|could not/i.test(await p.locator('main').innerText()));
    mode='many';
    await go('dashboard');
    for(const lang of ['ko','en']){
      await consoleAppearance(p,lang,'dark');
      check('plain '+lang,!forbidden.test(await p.locator('body').innerText()));
    }
    check('camera list',await p.locator('.camera-row').count()===4);
    await go('events#view=cam-2&event=hidden-event-2-0');
    check('selected event',await p.locator('[data-event-detail]').isVisible());
    check('offline',/대기|Standby/.test(await p.locator('main').innerText())&&!/정상|Normal/.test(await p.locator('main').innerText()));
    mode='failure';
    await go('dashboard');
    check('failure distinct',/실패|못했|failed|could not/i.test(await p.locator('main').innerText())&&!/이벤트 없음|No events/i.test(await p.locator('main').innerText()));
    assert.deepEqual(failures,[]);
    await frames(p,'failure',clean);
    mode='many';
    for(const n of [1,100,4]){
      count=n;await go('dashboard');
      assert.equal(await p.locator('.camera-row').count(),n);
      await clean();
      if(n===100){
        await p.locator('#compare-open').click();
        assert.equal(await p.locator('.client-compare-card').count(),6);
      }
    }
    assert.match(await p.locator('.camera-row').first().innerText(),/지하 주차장/);
    await frames(p,'list',clean);
    await go('dashboard#view=cam-1');
    await p.locator('.client-digests li').first().waitFor();
    assert.equal(await p.locator('.client-digests li').count(),1);
    await frames(p,'notices',clean);
    await go('dashboard#view=cam-0');
    await frames(p,'detail',clean);
    await go('events');
    await frames(p,'events',clean);
    await go('events#view=cam-0&event=hidden-event-0-1');
    await frames(p,'event-detail',clean);
    mode='empty';
    await go('events');
    assert.match(await p.locator('main').innerText(),/이벤트.*없|No events/i);
    await frames(p,'event-empty',clean);
    await go('dashboard#view=cam-0');
    assert.equal(await p.locator('.client-digests li').count(),0);
    await frames(p,'no-notices',clean);
    mode='denied';
    await p.click('#refresh');
    await p.locator('main [role=alert]').first().waitFor();
    assert(!/중앙 현관/.test(await p.locator('main').innerText()));
    count=0;mode='empty';await go('dashboard');
    assert.match(await p.locator('main').innerText(),/카메라.*없|No cameras/i);
    assert.deepEqual(blocked,[]);
  }finally{await context.close();}
}
