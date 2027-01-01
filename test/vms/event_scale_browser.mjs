// 파일 용도: 10만 건의 격리 저장소에서 실제 녹화 30건의 이름과 장면이 모두 그려질 때까지 첫 조회 비용을 잰다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {roleContext} from './live_browser.mjs';
import {prepareRecordingInput as seed} from './search_detail_browser.mjs';
import {prepareRecordingInput as evidence} from './events_browser.mjs';

const ids=Array.from({length:30},(_,i)=>'scene-'+i);
const label=id=>ids.indexOf(id)%2?'구역 침입':'선 통과';
export function prepareEventScale(dir,sources,binary) {
  const input=evidence(dir,sources,binary,{input:seed(dir,sources,binary,'event-scale')});
  const file=path.join(dir,'events.jsonl');
  const row=JSON.parse(fs.readFileSync(file,'utf8').trim().split('\n').at(-1));
  assert.equal(row.eventId,'desk-both');
  const manifest=name=>name.replace(/\.jpg$/,'.json');
  const hook=JSON.parse(fs.readFileSync(manifest(row.snapshotPath)));
  const scenes=new Map();
  for(const [i,eventId] of ids.entries()){
    const snapshotPath=path.join(path.dirname(row.snapshotPath),eventId+'.snapshot.jpg');
    fs.copyFileSync(row.snapshotPath,snapshotPath,fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(manifest(snapshotPath),JSON.stringify({...hook,eventId,mediaPath:snapshotPath}),{flag:'wx'});
    scenes.set(Math.floor(i*99999/29),{...row,eventId,snapshotPath,clipPath:'',recordingLinkId:'ref-'+eventId,
      eventType:i%2?'Intrusion':'LineCrossing'});
  }
  const other={...row,recordingLinkId:'',snapshotPath:'',clipPath:'',metadata:{profileKey:'standard',sourceKind:'file',ruleId:'gate'}};
  const fd=fs.openSync(file,'w');
  try{
    for(let i=0;i<100000;i+=1000){
      const batch=Array.from({length:1000},(_,n)=>JSON.stringify(scenes.get(i+n) ?? {...other,eventId:'record-'+(i+n)}));
      fs.writeFileSync(fd,batch.join('\n')+'\n');
    }
  }finally{fs.closeSync(fd);}
  const bytes=fs.statSync(file).size;
  console.log('event-scale input',100000,bytes,'bytes');
  assert(bytes>=50000000);
  return input;
}

export async function checkEventScale(browser,{runtime},isolate,input) {
  const {context,blocked}=await roleContext(browser,runtime,'admin',isolate);
  const page=await context.newPage(),requests=[],photos=[],errors=[];
  page.on('pageerror',e=>errors.push(e.name));
  page.on('request',r=>{
    const u=new URL(r.url());
    if(!u.pathname.startsWith('/ops/api/events/'))return;
    requests.push(u);
    if(u.searchParams.get('kind')==='snapshot')photos.push(r);
  });
  try{
    // 화면에 들어온 행만 사진을 요청하므로 스크롤 없이 30개 행이 실제로 보이게 한다.
    await page.setViewportSize({width:1440,height:2600});
    const timeline='/ops/api/recordings/timeline';
    const [initial]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname===timeline),
      page.goto(runtime.httpBase+'/ops/recordings')]);
    assert.equal(initial.status(),200);
    assert(!(await initial.json()).items.some(row=>row.kind==='event'),'unexpected prefetch');
    const [start,end]=await page.evaluate(t=>[t,t+60000].map(ms=>
      new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)),input.anchor);
    await page.locator('#opsRecordingStartTime').fill(start);
    await page.locator('#opsRecordingEndTime').fill(end);
    assert.equal(requests.length,0);
    const response=page.waitForResponse(r=>new URL(r.url()).pathname===timeline);
    const begin=performance.now();
    await page.locator('#opsRecordingChannelFilter').selectOption('9001');
    const result=await response;
    assert.equal(result.status(),200);
    const events=(await result.json()).items.filter(item=>item.kind==='event');
    const ordered=Array.from(new Set(events.map(item=>item.eventId)));
    console.log('timeline events',events.length,'different IDs',ordered.length);
    assert.deepEqual(ordered.slice().sort(),ids.slice().sort());
    // 느린 원본도 완료 시간을 기록한다. 합격 기준은 아래의 2초다.
    await page.waitForFunction(names=>{
      const buttons=[...document.querySelectorAll('#recordingEvents button')];
      return buttons.length===names.length && buttons.every((button,i)=>{
        const img=button.querySelector('img');
        return button.innerText.includes(names[i]) && img?.complete && img.naturalWidth>0 &&
          img.getBoundingClientRect().bottom<=window.innerHeight && img.getBoundingClientRect().top>=0;
      });
    },ordered.map(label),{timeout:150000});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const elapsedMs=performance.now()-begin;
    const lookups=requests.filter(u=>u.pathname==='/ops/api/events/status');
    const access=requests.filter(u=>u.searchParams.get('kind')==='access');
    console.log(JSON.stringify({elapsedMs,lookups:lookups.length,photos:photos.length,access:access.length,eventRequests:requests.length}));
    for(const limit of ['2','30'])assert.deepEqual(lookups.filter(u=>u.searchParams.get('limit')===limit)
      .map(u=>u.searchParams.get('eventId')).sort(),ids.slice().sort());
    assert.deepEqual(photos.map(r=>new URL(r.url()).searchParams.get('eventId')).sort(),ids.slice().sort());
    for(const request of photos){
      const r=await request.response();
      assert.equal(r.status(),200);
      assert.equal(createHash('sha256').update(await r.body()).digest('hex'),input.snapshot);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
    assert(elapsedMs<=2000,'30 names and decoded JPEGs took '+elapsedMs+' ms, expected <= 2000 ms');
  }finally{await context.close();}
}
