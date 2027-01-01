// 파일 용도: 격리 서버의 첫 이벤트 화면 복구 상태와 저장소 변경 전후 ID 조회를 검증한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {seedEventRecordFixture} from '../../scripts/internal/v390_ui_case_runtime.mjs';
import {roleContext} from './live_browser.mjs';

const endpoint='/ops/api/events/status';
const lines=rows=>rows.map(row=>JSON.stringify(row)+'\n').join('');

export async function checkEventLookup(browser,{runtime},isolate,clean) {
  const base=runtime.httpBase,file=runtime.eventStoragePath;
  assert.equal(path.dirname(fs.realpathSync(file)),fs.realpathSync(runtime.temporaryRoot));
  const {dir,name,ext}=path.parse(file);
  const archive=n=>path.join(dir,name+'.1700000000000.'+n+ext);
  const archives=[archive(9),archive(10),archive(11)];
  const replacement=file+'.lookup-replacement';
  const {sources}=JSON.parse(fs.readFileSync(runtime.registrySeedPayloadPaths.sources));
  const sourceId=sources.find(source=>source.enabled && source.kind==='file').sourceId;
  const otherId='lookup-other-channel';
  const eventId='lookup-duplicate';
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const original=fs.readFileSync(file);
  const failures=[];
  const comparison=[];
  const write=(target,data)=>fs.writeFileSync(target,data,{mode:0o600});
  const writeArchive=(target,data)=>{
    write(target,data);
    fs.utimesSync(target,1700000000,1700000000);
  };
  const get=async(query,client=context)=>{
    const response=await client.request.get(base+endpoint+'?'+new URLSearchParams(query),{maxRedirects:0});
    assert.equal(response.status(),200,JSON.stringify(query));
    return response.json();
  };
  async function check(label,fn) {
    try{await fn();console.log('PASS',label);}
    catch(error){failures.push(label);console.error('FAIL',label,error.message);}
  }

  // Storage의 복구 스냅숏은 첫 화면 검사에서 따로 검증한다.
  // 경로·실행 시각·쓰기 큐와 무관한 조회 계약을 기준 바이너리와 비교할 수 있게 남긴다.
  async function lookup(label,query,expected,stats={}) {
    await check(label,async()=>{
      const payload=await get(query);
      const {storage,records,...page}=payload.records;
      const snapshot=Object.fromEntries(['enabled','exists','activeFileSizeBytes','archivedFileCount',
        'totalArchiveBytes'].map(key=>[key,storage[key]]));
      const digest=createHash('sha256').update(JSON.stringify({status:payload.status,records,page,snapshot})).digest('hex');
      comparison.push({label,digest,returned:records.map(record=>record.updateTime),page,snapshot});
      assert.deepEqual(records,expected);
      if(query.order!=='newest'){
        assert.equal(storage.skippedCorruptLines,page.skippedCorruptLines);
        assert.equal(storage.partialLineCount,page.partialLineCount);
        assert.equal(storage.lastRecoveryStatus,page.skippedCorruptLines?'recovered':'ok');
      }
      assert.deepEqual(page,{
        schema:'media-server.va.event-record-list.v1',
        offset:Number(query.offset??0),limit:Number(query.limit??100),
        nextOffset:Number(query.offset??0),matchedRecords:expected.length,
        hasMore:false,truncated:false,skippedCorruptLines:0,partialLineCount:0,
        archiveFilesScanned:0,archiveRecordsScanned:0,...stats,
      });
    });
  }

  try {
    const template=seedEventRecordFixture(file,{sourceId,eventId:'lookup-seed'});
    const row=(id,time,more={})=>({...template,eventId:id,startTime:time,updateTime:time,endTime:time,...more});
    const filler=Array.from({length:40},(_,i)=>row('lookup-cold-'+i,1740000000000+i));
    const broken='{"eventId":\n';
    const unclosed='{"eventId":';
    write(file,clean?lines(filler):broken+lines(filler)+unclosed);
    let coldStorage;
    await check('cold /ops/events recovery and first page',async()=>{
      const page=await context.newPage();
      try {
        const first=page.waitForResponse(response=>{
          const url=new URL(response.url());
          return url.pathname===endpoint && url.searchParams.get('order')==='newest';
        });
        await page.goto(base+'/ops/events',{waitUntil:'domcontentloaded'});
        const response=await first;
        assert.equal(response.status(),200);
        const {storage,records}=await response.json();
        coldStorage=storage;
        const buttons=page.locator('[data-open-event]');
        await buttons.first().waitFor();
        const visibleIds=await buttons.evaluateAll(nodes=>nodes.map(node=>node.dataset.openEvent));
        const storageText=await page.locator('#eventStorageText').innerText();
        console.log('event-lookup cold',JSON.stringify({
          status:storage.lastRecoveryStatus,time:storage.lastRecoveryTime,corrupt:storage.skippedCorruptLines,
          partial:storage.partialLineCount,pageCorrupt:records.skippedCorruptLines,
          pagePartial:records.partialLineCount,storageText,
        }));
        assert.equal(storage.lastRecoveryStatus,clean?'ok':'recovered');
        assert.match(storageText,clean?/복구 ok|Recovery ok/:/복구 recovered|Recovery recovered/);
        assert(storage.lastRecoveryTime>0);
        assert.equal(storage.skippedCorruptLines,clean?0:2);
        assert.equal(storage.partialLineCount,clean?0:1);
        assert.equal(records.skippedCorruptLines,clean?0:1);
        assert.equal(records.partialLineCount,clean?0:1);
        assert.deepEqual(visibleIds,filler.slice(-25).reverse().map(record=>record.eventId));
      }finally{await page.close();}
    });
    await check('newest refreshes after append without full recovery',async()=>{
      assert(coldStorage);
      if(!clean)fs.appendFileSync(file,'\n');
      for(let i=0;i<3;i++){
        const newest=row('lookup-append-'+i,1740000000100+i);
        fs.appendFileSync(file,lines([newest]));
        const {storage,records}=await get({order:'newest',limit:1});
        assert.deepEqual(records.records,[newest]);
        assert.equal(storage.lastRecoveryTime,coldStorage.lastRecoveryTime);
        assert.equal(storage.lastRecoveryStatus,coldStorage.lastRecoveryStatus);
      }
    });

    const head=row(eventId,1740000000201);
    const snap=row(eventId,1740000000202,{snapshotPath:'lookup.jpg'});
    const foreign=row(eventId,1740000000203,{channelId:otherId,sourceId:otherId,streamId:otherId});
    const escapedId='lookup-"\\+&?#= 한글';
    const escaped=row(escapedId,1740000000204);
    const unfinished=row(eventId,1740000000205);
    const archived9=row(eventId,1740000000206);
    const archived10=row(eventId,1740000000207,{snapshotPath:'archive.jpg'});
    const missingId=row('unused',1740000000208);
    delete missingId.eventId;
    const active=lines([head])+broken+lines([foreign,missingId,snap,escaped]);
    write(file,active+JSON.stringify(unfinished));
    writeArchive(archives[0],broken+lines([archived9]));
    writeArchive(archives[1],lines([archived10]));
    const exact={eventId,channelId:sourceId};
    const all={...exact,includeArchives:1};
    const newest={...all,order:'newest'};
    await lookup('default duplicate active with complete JSON at EOF',exact,[head,snap,unfinished],
      {skippedCorruptLines:1});
    await lookup('default includes archives in existing order',all,[head,snap,unfinished,archived9,archived10],
      {skippedCorruptLines:2,archiveFilesScanned:2,archiveRecordsScanned:2});
    await lookup('newest skips unfinished JSON and uses numeric rotation order',newest,
      [snap,head,archived10,archived9],
      {skippedCorruptLines:3,partialLineCount:1,archiveFilesScanned:2,archiveRecordsScanned:2});
    await lookup('unscoped ID includes the other channel',{eventId},[head,foreign,snap,unfinished],
      {skippedCorruptLines:1});
    await lookup('explicit foreign channel',{...exact,channelId:otherId},[foreign],{skippedCorruptLines:1});
    await lookup('missing ID',{...newest,eventId:'lookup-absent'},[],
      {skippedCorruptLines:3,partialLineCount:1,archiveFilesScanned:2,archiveRecordsScanned:2});
    await lookup('JSON and URL escaping',{...exact,eventId:escapedId},[escaped],{skippedCorruptLines:1});
    await lookup('evidence filter on ID across active and archive',{...newest,evidence:'snapshot'},
      [snap,archived10],{skippedCorruptLines:3,partialLineCount:1,archiveFilesScanned:2,archiveRecordsScanned:2});
    await lookup('time filter on ID including overlapping boundary',{...all,startTimeMs:snap.endTime,
      endTimeMs:snap.startTime},[snap],{skippedCorruptLines:2,archiveFilesScanned:2,archiveRecordsScanned:2});
    await lookup('default early stop before archives',{...all,limit:1},[head],{
      matchedRecords:2,nextOffset:1,hasMore:true,truncated:true,skippedCorruptLines:1,
    });
    await lookup('default early stop after offset before archives',{...all,limit:1,offset:1},[snap],{
      matchedRecords:3,nextOffset:2,hasMore:true,truncated:true,skippedCorruptLines:1,
    });
    await lookup('newest early stop after first archive',{...newest,limit:2},[snap,head],{
      matchedRecords:3,nextOffset:2,hasMore:true,truncated:true,skippedCorruptLines:2,partialLineCount:1,
      archiveFilesScanned:2,archiveRecordsScanned:1,
    });
    await lookup('newest archive page after offset',{...newest,limit:2,offset:2},[archived10,archived9],
      {matchedRecords:4,skippedCorruptLines:3,partialLineCount:1,archiveFilesScanned:2,archiveRecordsScanned:2});

    fs.appendFileSync(file,'\n');
    await lookup('completing active line publishes newest match',{...exact,order:'newest'},[unfinished,snap,head],
      {skippedCorruptLines:1});
    fs.appendFileSync(file,unclosed);
    await lookup('malformed unfinished active line in default order',exact,[head,snap,unfinished],
      {skippedCorruptLines:2,partialLineCount:1});
    const replacementHead={...head,eventId:'lookup-replaced0'};
    const originalActive=fs.readFileSync(file,'utf8');
    const replacementActive=originalActive.replace(JSON.stringify(head),JSON.stringify(replacementHead));
    const before=fs.statSync(file);
    assert.equal(Buffer.byteLength(replacementActive),before.size);
    write(replacement,replacementActive);
    fs.utimesSync(replacement,before.atime,before.mtime);
    fs.renameSync(replacement,file);
    await lookup('same-size active replacement hides old row',exact,[snap,unfinished],
      {skippedCorruptLines:2,partialLineCount:1});
    await lookup('same-size active replacement publishes new row',{...exact,eventId:replacementHead.eventId},
      [replacementHead],{skippedCorruptLines:2,partialLineCount:1});
    fs.unlinkSync(archives[0]);
    await lookup('deleted archive no longer contributes',all,[snap,unfinished,archived10],
      {skippedCorruptLines:2,partialLineCount:1,archiveFilesScanned:1,archiveRecordsScanned:1});
    fs.renameSync(file,archives[2]);
    await lookup('rotated file is absent in active-only lookup',exact,[]);
    const next=row(eventId,1740000000209);
    write(file,lines([next]));
    await lookup('rotated file queries behind new active file',newest,[next,unfinished,snap,archived10],
      {skippedCorruptLines:2,partialLineCount:1,archiveFilesScanned:2,archiveRecordsScanned:7});
    // 긴 손상 행과 빈 행을 건너뛴 뒤의 바이트 위치와 역순의 첫 미완성 행을 독립 대조한다.
    const over='x'.repeat(1024*1024+1);
    const prefixes=lines([head]).replace('\n','\r\n')+over+'\n \t\r\n'+lines([snap]);
    write(file,prefixes+'  ');
    await lookup('CRLF and overlong line followed by a match',exact,[head,snap],{skippedCorruptLines:1});
    await lookup('whitespace tail is partial only in reverse',{...exact,order:'newest'},[snap,head],
      {skippedCorruptLines:2,partialLineCount:1});
    write(file,prefixes+over);
    await lookup('unfinished oversized line',exact,[head,snap],{skippedCorruptLines:2,partialLineCount:1});
    await lookup('oversized tail after forward early stop',{...exact,limit:1},[head],
      {matchedRecords:2,nextOffset:1,hasMore:true,truncated:true,skippedCorruptLines:1});
    write(file,lines([head]));
    fs.utimesSync(file,1700000000,1700000000);
    await lookup('truncation and rewrite',exact,[head]);
    write(file,lines([replacementHead]));
    fs.utimesSync(file,1700000000,1700000000);
    await lookup('same inode size and mtime with changed ID',{...exact,eventId:replacementHead.eventId},[replacementHead]);
    await check('viewer cannot query event ID',async()=>{
      const viewer=await roleContext(browser,runtime,'viewer',isolate);
      try {
        const response=await viewer.context.request.get(base+endpoint+'?'+new URLSearchParams(exact),{maxRedirects:0});
        assert.equal(response.status(),403);
        assert.deepEqual(viewer.blocked,[]);
      }finally{await viewer.context.close();}
    });
    console.log('event-lookup baseline comparison',JSON.stringify(comparison));
    assert.deepEqual(blocked,[]);
    assert.deepEqual(failures,[]);
  }finally{
    for(const owned of [...archives,replacement])fs.rmSync(owned,{force:true});
    write(file,original);
    await context.close();
  }
}
