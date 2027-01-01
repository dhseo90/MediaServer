// 파일 용도: 격리 서버의 기록 순서, 페이지 경계와 운영 라이브 한 회 갱신을 실제 HTTP·브라우저에서 판정한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {roleContext} from './live_browser.mjs';

const ids=rows=>rows.map(row=>row.eventId);
const lines=rows=>rows.map(row=>JSON.stringify(row)+'\n').join('');
const endpoint='/ops/api/events/status';

export async function checkEventOrder(browser,{runtime},isolate) {
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const file=runtime.eventStoragePath,base=runtime.httpBase;
  assert.equal(path.dirname(fs.realpathSync(file)),fs.realpathSync(runtime.temporaryRoot));
  const {name,ext,dir}=path.parse(file);
  const archive=n=>path.join(dir,name+'.1700000000000.'+(8+n)+ext);
  const {sources}=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources));
  const sourceId=sources.find(s=>s.enabled && s.kind==='file').sourceId;
  const template=seedEventRecordFixture(file,{sourceId,eventId:'seed'});
  const row=i=>({...template,eventId:'order-'+i,startTime:1740000000000+i,updateTime:1740000000000+i,endTime:1740000000000+i});
  const write=(n,data)=>{
    const target=n?archive(n):file;
    fs.writeFileSync(target,data,{mode:0o600});
    if(n)fs.utimesSync(target,1700000000,1700000000);
  };
  const failures=[];
  async function check(label,fn) {
    try{await fn();console.log('PASS',label);}
    catch(error){failures.push(label);console.error('FAIL',label,error.message.slice(0,250));}
  }
  const get=async(query,status=200)=>{
    const response=await context.request.get(base+endpoint+'?'+query);
    assert.equal(response.status(),status,query);
    if(status===200)return (await response.json()).records;
  };
  async function feed() {
    const page=await context.newPage(),requests=[],bodies=[];
    let start;
    page.on('request',request=>{
      const url=new URL(request.url());
      if(url.pathname!==endpoint || url.searchParams.has('channelId'))return;
      start??=performance.now();
      requests.push(url.search);
      bodies.push(request.response().then(async r=>{assert.equal(r.status(),200);return (await r.body()).length;}));
    });
    try{
      await page.goto(base+'/ops/live',{waitUntil:'domcontentloaded'});
      const dock=page.locator('#liveDockEvents');
      await dock.locator('a.live-event-open, p').first().waitFor({state:'attached'});
      await page.waitForFunction(()=>document.querySelector('#liveDockEvents a.live-event-open') ||
        /일부|Partial|최근 이벤트가 없|No recent events/.test(document.querySelector('#liveDockEvents')?.innerText));
      const elapsedMs=performance.now()-start;
      const bytes=(await Promise.all(bodies)).reduce((sum,n)=>sum+n,0);
      const items=await dock.locator('a.live-event-open').evaluateAll(nodes=>nodes.map(a=>new URLSearchParams(a.hash.slice(1)).get('eventId')));
      console.log(JSON.stringify({requests:requests.length,bytes,elapsedMs,first:items[0],last:items.at(-1)}));
      return {items,requests,text:await dock.innerText()};
    }finally{await page.close();}
  }
  try{
    const many=Array.from({length:12000},(_,i)=>row(i));
    write(1,lines(many.slice(0,4000)));write(2,lines(many.slice(4000,8000)));write(0,lines(many.slice(8000)));
    await check('live 12000 newest twelve and stop',async()=>{
      const {items,requests}=await feed();
      assert.deepEqual(items,ids(many.slice(-12).reverse()));
      assert.equal(requests.length,1);
      assert.equal(new URLSearchParams(requests[0]).get('limit'),'12');
    });
    await check('time range crosses files and keeps newest offsets and scan counts',async()=>{
      const key='order=newest&includeArchives=1&startTimeMs='+row(3980).startTime+'&endTimeMs='+row(4004).startTime;
      const result=await get(key+'&limit=5&offset=2');
      assert.deepEqual(ids(result.records),ids(many.slice(3998,4003).reverse()));
      assert.equal(result.matchedRecords,8);
      assert.equal(result.archiveFilesScanned,2);
      assert.equal(result.archiveRecordsScanned,4003);
      assert.equal(result.nextOffset,7);
      assert(result.hasMore && result.truncated);
      const empty=await get(key+'&channelId=absent');
      assert.equal(empty.matchedRecords,0);
      assert.equal(empty.archiveRecordsScanned,8000);
      assert.deepEqual(empty.records,[]);
    });
    const outside={...row(12000),channelId:'outside',sourceId:'outside',streamId:'outside'};
    write(0,lines(Array.from({length:1100},(_,i)=>({...outside,eventId:'outside-'+i}))));
    await check('bounded partial feed',async()=>{
      const {items,requests,text}=await feed();
      assert.deepEqual(items,[]);
      assert.match(text,/일부|Partial/);
      assert.deepEqual(requests.map(q=>Number(new URLSearchParams(q).get('offset'))),[0,12,512]);
    });
    // 기록 시각은 저장 순서와 일부러 반대로 둔다.
    const rows=Array.from({length:63},(_,i)=>({...row(63-i),channelId:i%3?sourceId:'other',snapshotPath:i%2?'':'test.jpg'}));
    const active=rows.slice(46),recent=rows.slice(21,46),old=rows.slice(0,21);
    const stored=lines(active.slice(0,7))+'broken\n'+lines(active.slice(7));
    write(1,lines(old));write(2,lines(recent));write(0,stored+'{"eventId":');
    const newest=rows.slice().reverse(),args='includeArchives=1&limit=25&order=newest';
    await check('unchanged default and archive order',async()=>{
      const page=await get('includeArchives=1&limit=100');
      assert.deepEqual(ids(page.records),ids([...active,...old,...recent]));
      assert.equal(page.hasMore,false);
      assert.deepEqual(ids((await get('limit=25')).records),ids(active));
    });
    await check('latest across archive, corrupt and unfinished lines',async()=>{
      const page=await get(args);
      assert.equal(page.records[0].eventId,newest[0].eventId);
      assert.deepEqual(ids(page.records),ids(newest.slice(0,25)));
      assert.equal(page.partialLineCount,1);assert.equal(page.skippedCorruptLines,2);
      // 기존 통계에서 파일 수는 열거한 후보 수이고 행 수는 실제로 판독한 자료 수다.
      assert.equal(page.archiveFilesScanned,2);
      assert.equal(page.archiveRecordsScanned,9);
      assert.deepEqual(ids((await get('order=newest&limit=25')).records),ids(active.slice().reverse()));
    });
    await check('inclusive milliseconds, corruption and incomplete tail in time query',async()=>{
      const p=await get(args+'&startTimeMs='+row(5).startTime+'&endTimeMs='+row(29).startTime);
      assert.deepEqual(ids(p.records),ids(newest.slice(4,29)));
      assert.equal(p.matchedRecords,25);
      assert.equal(p.hasMore,false);
      assert.equal(p.archiveRecordsScanned,46);
      assert.equal(p.skippedCorruptLines,2);
      assert.equal(p.partialLineCount,1);
      const at=row(80).startTime;
      const fallback=[{...row(1),endTime:0,updateTime:at},{...row(80),updateTime:0,endTime:0}];
      write(0,lines(fallback));
      try{
        const single=await get('order=newest&startTimeMs='+at+'&endTimeMs='+at);
        assert.deepEqual(ids(single.records),ids(fallback.slice().reverse()));
      }finally{write(0,stored+'{"eventId":');}
    });
    await check('valid JSON without newline is still being written',async()=>{
      write(0,stored+JSON.stringify(row(100)));
      assert.deepEqual(ids((await get(args)).records),ids(newest.slice(0,25)));
      fs.appendFileSync(file,'\n');
      assert.equal((await get(args)).records[0].eventId,'order-100');
      write(0,stored);
    });
    await check('no skips or duplicates',async()=>{
      const all=[];
      for(const offset of [0,25,50]){
        const p=await get(args+'&offset='+offset);
        assert.equal(p.offset,offset);assert.equal(p.hasMore,offset<50);
        if(p.hasMore)assert.equal(p.nextOffset,offset+25);
        all.push(...ids(p.records));
      }
      assert.deepEqual(all,ids(newest));
    });
    await check('channel and evidence',async()=>{
      const p=await get(args+'&channelId='+sourceId+'&evidence=snapshot');
      assert.deepEqual(ids(p.records),ids(newest.filter(r=>r.channelId===sourceId && r.snapshotPath)));
    });
    for(const q of ['order=','order=oldest','order=newest&order=newest','order=Newest']){
      await check('invalid '+q,()=>get(q,400));
    }
    await check('offset follows newly appended record',async()=>{
      write(0,stored);
      const first=await get(args);
      fs.appendFileSync(file,lines([row(99)]));
      const next=await get(args+'&offset='+first.nextOffset);
      assert.equal(next.records[0].eventId,first.records.at(-1).eventId);
      assert.deepEqual(ids(next.records),ids(newest.slice(24,49)));
      assert.equal((await get(args)).records[0].eventId,'order-99');
    });
    await check('events list and Next',async()=>{
      write(0,lines(active));
      const page=await context.newPage();
      try{
        await page.goto(base+'/ops/events');
        const buttons=page.locator('[data-open-event]');
        const read=()=>buttons.evaluateAll(nodes=>nodes.map(n=>n.dataset.openEvent));
        await buttons.first().waitFor();
        assert.deepEqual(await read(),ids(active.slice().reverse()));
        await page.locator('#eventRecordsIncludeArchives').check();
        await page.locator('[data-open-event="'+newest[24].eventId+'"]').waitFor();
        assert.deepEqual(await read(),ids(newest.slice(0,25)));
        await page.getByRole('button',{name:/^(다음|Next)$/}).first().click();
        await page.locator('[data-open-event="'+newest[25].eventId+'"]').waitFor();
        assert.deepEqual(await read(),ids(newest.slice(25,50)));
      }finally{await page.close();}
    });
    await check('hourly projection includes archives, boundaries and unresolved clocks',async()=>{
      const start=1740000000000, hour=3600000;
      const bounds=Array.from({length:25},(_,i)=>start+i*hour).join(',');
      const query='order=newest&includeArchives=1&hourBoundsMs='+bounds;
      const stored={...row(1),timeBasis:'media-pts-ms',timeAnchorUtcMs:0,recordedAtMs:start+2*hour};
      const utc={...row(0),timeBasis:'utc-ms',recordedAtMs:start+hour};
      const anchored={...row(3),timeBasis:'media-pts-ms',timeAnchorUtcMs:start+hour-3,timeAnchorPtsMs:start,
        recordedAtMs:start-hour};
      write(1,lines([utc,{...utc,eventId:'prior',updateTime:start-1}]));
      write(2,lines([anchored]));
      write(0,lines([stored,{...utc,eventId:'excluded',updateTime:start+24*hour}]));
      const data=await get(query);
      assert.equal(data.matchedRecords,3);
      assert.deepEqual(data.records,[{channelId:sourceId,hourly:Array.from({length:24},(_,i)=>i<3?1:0)}]);
      assert.equal(data.truncated,false);
      assert.equal(data.archiveFilesScanned,2);
      for(const tail of [JSON.stringify(row(1)),lines([{...row(0),metadata:{recordedAtMs:start}}])]){
        write(0,lines([stored])+tail);
        const limited=await get(query);
        assert(limited.truncated);
        assert.deepEqual(limited.records,data.records);
      }
      for(const invalid of [query+'&offset=1',query+'&eventId=a',query+'&startTimeMs=0',query+'&hourBoundsMs='+bounds,
        query.replace('order=newest&',''),query.replace(bounds,'1,2'),query.replace(bounds,bounds.split(',').reverse().join(','))]){
        await get(invalid,400);
      }
      const viewer=await roleContext(browser,runtime,'viewer',isolate);
      try{
        assert.equal((await viewer.context.request.get(base+endpoint+'?'+query,{maxRedirects:0})).status(),403);
        assert.deepEqual(viewer.blocked,[]);
      }finally{await viewer.context.close();}
    });
    await check('equal modification times do not order legacy archives',async()=>{
      const start=1740000000000;
      const query='order=newest&includeArchives=1&hourBoundsMs='+Array.from({length:25},(_,i)=>start+i*3600000).join(',');
      write(1,'');write(2,'');
      write(0,lines(Array.from({length:5},(_,i)=>({...row(i),timeBasis:'utc-ms'}))));
      const legacy=key=>path.join(dir,name+'.legacy-'+key+ext);
      for(const [key,value] of [['a',{...row(1),timeBasis:'media-pts-ms',timeAnchorUtcMs:0}],
        ['z',{...row(2),timeBasis:'utc-ms',updateTime:start-1000}]]){
        fs.writeFileSync(legacy(key),lines([value]),{flag:'wx'});
        fs.utimesSync(legacy(key),1700000001,1700000001);
      }
      const page=await get(query);
      assert.equal(page.matchedRecords,5);
      assert.equal(page.truncated,true);
    });
    assert.deepEqual(blocked,[]);
    assert.deepEqual(failures,[]);
  }finally{write(0,lines([template]));await context.close();}
}
