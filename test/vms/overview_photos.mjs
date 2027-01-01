// 파일 용도: 홈과 대시보드에서 두 카메라의 사진과 경보를 독립적으로 관찰하고 접근 종료를 구분한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export async function checkOverviewPhotos(context,base,file,seed,check){
  const now=Date.now(),ids=['9001','9002'];
  const sources=ids.map((sourceId,i)=>({sourceId,displayName:['서문 홀','북측 입구'][i],enabled:true}));
  const sourceHealth=ids.map(sourceId=>({sourceId,status:'offline',reason:'unreachable'}));
  const records=ids.map(channelId=>({...seed,channelId,eventId:'photo-'+channelId,eventType:'Intrusion',
    timeBasis:'utc-ms',startTime:now,endTime:now,updateTime:now,snapshotPath:'photo.jpg'}));
  fs.writeFileSync(file,records.map(row=>JSON.stringify(row)).join('\n')+'\n');
  // 사진 파일을 저장하거나 외부에서 내려받지 않고 브라우저에서 디코딩할 JPEG만 공급한다.
  const jpeg=fs.readFileSync(new URL('../../docs/assets/va-four-scene-overlay-ko.jpg',import.meta.url));
  for(const route of ['home','dashboard']){
    const page=await context.newPage();
    await page.setViewportSize({width:1180,height:1050});
    await page.clock.install();
    const root=page.locator('[data-ops-panel="'+route+'"]');
    const photos=root.locator('img[data-ops-scene-photo]');
    const affected=root.locator('a[href*="eventId=photo-9001"] img');
    const other=root.locator('a[href*="eventId=photo-9002"] img');
    const cameras=root.locator('[data-home-camera],[data-camera]');
    const notices=root.locator('[data-attention]');
    const retained=async()=>{
      assert.equal(await cameras.count(),2,'camera list survives');
      assert.match(await cameras.first().innerText(),/서문 홀/);
      assert.match(await notices.innerText(),/확인할 일이 2건/);
      assert.equal(await affected.count(),0);
      assert.equal(await other.count(),1);
    };
    let stage='ok',finish,release;
    await page.route('**/ops/api/sources',r=>r.fulfill({json:{sources}}));
    await page.route('**/ops/api/source-health',r=>r.fulfill({json:{sourceHealth}}));
    await page.route('**/ops/api/recordings/status',r=>r.fulfill({json:{enabled:true,degraded:false,channels:[]}}));
    await page.route('**/ops/api/events/media?*',async r=>{
      const q=new URL(r.request().url()).searchParams;
      if(q.get('channelId')==='9001' && stage!=='ok'){
        if(stage==='timeout')await release;
        else return r.fulfill({status:stage,json:{}});
      }
      if(q.get('kind')==='access')return r.fulfill({json:{allowed:true}});
      return r.fulfill({body:jpeg,contentType:'image/jpeg'});
    });
    try{
      for(const failure of [503,'timeout',403,401])await check(route+' visible photo access '+failure,async()=>{
        stage='ok';
        await page.goto(base+'/ops/'+route,{waitUntil:'networkidle'});
        await page.waitForFunction(()=>[...document.querySelectorAll('img[data-ops-scene-photo]')].filter(img=>img.naturalWidth>0).length===2);
        const original=await other.getAttribute('src');
        const attempted=page.waitForRequest(req=>{
          const u=new URL(req.url());
          return u.pathname==='/ops/api/events/media' && u.searchParams.get('channelId')==='9001' &&
            u.searchParams.get('kind')==='access';
        });
        release=new Promise(resolve=>finish=resolve);
        stage=failure;
        try{
          await page.clock.fastForward(4100);
          await attempted;
          await affected.waitFor({state:'detached',timeout:6000});
          if(failure===401||failure===403){
            await root.locator('[role=alert]').waitFor();
            assert.equal(await cameras.count(),0);assert.equal(await photos.count(),0);
            assert.doesNotMatch(await root.innerText(),/서문 홀|북측 입구/);
          }else{
            await retained();
            assert.equal(await other.getAttribute('src'),original);
            finish();stage='ok';
            await page.clock.fastForward(15100);
            await affected.waitFor();
            assert.equal(await photos.count(),2);
          }
        }finally{finish();stage='ok';}
      });
      await check(route+' snapshot 503, retry and account change',async()=>{
        let changed=false,fail=true;
        await page.route('**/auth/whoami',async r=>{
          const response=await r.fetch(),user=await response.json();
          if(changed)user.username='different-operator';
          await r.fulfill({response,json:user});
        });
        await page.route('**/ops/api/events/media?*',r=>{
          const q=new URL(r.request().url()).searchParams;
          return fail && q.get('channelId')==='9001' && q.get('kind')==='snapshot'?
            r.fulfill({status:503,json:{}}):r.fallback();
        });
        await page.goto(base+'/ops/'+route,{waitUntil:'networkidle'});
        await retained();
        fail=false;
        await page.clock.fastForward(15100);
        await affected.waitFor();
        assert.equal(await photos.count(),2);
        changed=true;
        await page.clock.fastForward(15100);
        await root.locator('[role=alert]').waitFor();
        assert.equal(await photos.count(),0);assert.equal(await cameras.count(),0);
        assert.doesNotMatch(await root.innerText(),/서문 홀|북측 입구/);
      });
    }finally{await page.close();}
  }
}
