// 파일 용도: UTC 정밀도, 반열린 조회 범위, 그래프 표시와 검증된 원본 요청의 결속을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUtc, spans, locate } from '../../frontend/src/timeline-time.ts';

const range = {channelId:'a & b',start:Date.UTC(2026,0,1),end:Date.UTC(2026,0,1,0,1),items:[],total:0,unplaced:0};
test('UTC keeps all nine digits and excludes the right endpoint and invalid dates',()=>{
  assert.equal(parseUtc('2026-01-01T00:00:00Z',range),'1767225600000000000');
  assert.equal(parseUtc('2026-01-01T00:00:59.999999999Z',range),'1767225659999999999');
  for (const time of ['2026-01-01T00:01:00Z','2025-12-31T23:59:59.999999999Z','2026-01-01T00:00:00.0000000001Z',
    '2026-01-01T00:00:00+02:00','2026-01-01T00:00:60Z','']) assert.equal(parseUtc(time,range),null);
  assert.equal(parseUtc('2026-02-29T00:00:00Z',{...range,end:Date.UTC(2027,0)}),null);
});
test('tracks clip displayed intervals and distinguish fallback without deriving file positions',()=>{
  const item={kind:'continuous',startTimeMs:String(range.start-2),endTimeMs:String(range.start+30000),playable:true,rangeBasis:'source-utc-mapping'};
  const data={...range,items:[item,{...item,kind:'event',rangeBasis:'requested-fallback'},{...item,startTimeMs:String(range.end)}]};
  assert.deepEqual(spans(data,'continuous'),[{left:0,width:50,available:true}]);
  assert.deepEqual(spans(data,'event'),[{left:0,width:50,available:false}]);
});
test('only a matching channel and instant can supply an original Range URL',()=>{
  const utcNs='1767225600123456789';
  const valid={channelId:range.channelId,utcNs,seekAvailable:true,segmentId:'original',binding:'b'.repeat(64),
    provenance:'estimated',uncertaintyNs:'1000000',targetSeconds:0.25,frameDurationSeconds:1/30};
  const result=locate(range.channelId,utcNs,{...valid,playbackUrl:'/other'});
  assert.equal(result.target.url,'/ops/api/recordings/timeline/media?channelId=a+%26+b&utcNs='+utcNs+'&binding='+valid.binding);
  for (const change of [{channelId:'b'},{utcNs:utcNs.slice(0,-1)},{binding:''},{provenance:'unknown'},{uncertaintyNs:null},
    {targetSeconds:-1},{frameDurationSeconds:Infinity},{frameDurationSeconds:0},{segmentId:''}])
    assert.throws(()=>locate(range.channelId,utcNs,{...valid,...change}));
  assert.equal(locate(range.channelId,utcNs,{seekAvailable:false,reason:'timeline-gap'}),'timeline-gap');
});

import {matchesInputOwner,digest,storageMeasurements} from '../../scripts/internal/current_feature_registry.mjs';
test('shared timeline reader retains original and subsequent consumers at each change parent',()=>{
  const file='test/vms/timeline_browser.mjs', required=['VMS-TIMELINE','VMS-ACCEPTANCE'];
  for(const [index,owners] of [[0,required],[1,[...required,'next']]]) {
    const parent=digest('parent'+index).slice(0,40), hash=digest('reader'+index);
    const row={reviewed:true,definition:{changedPaths:[file]},files:{[file]:hash},
      sharedInputs:{[file]:{predecessor:parent,reason:'shared timeline',required:owners}}};
    const check=r=>matchesInputOwner(r,file,hash,parent,owners);
    assert(check(row));
    for(const omit of [r=>r.reviewed=false,r=>r.sharedInputs[file].required.shift(),
      r=>delete r.sharedInputs[file].predecessor,r=>r.sharedInputs[file].predecessor='wrong',
      r=>r.files[file]=digest('foreign'),r=>r.definition.changedPaths=[]]) {
      const other=structuredClone(row);omit(other);assert(!check(other));
    }
  }
});

test('only product storage samples and paired recovery observations are eligible',()=>{
  const id='event-storage-recovery-evtpost-14-39';
  const names=['trace','events.jsonl','final.json','storage-256.json','storage-2.json',
    'post-256.json','post-2.json','idle-1.json',id+'.status.json',id+'.records.json'];
  const hashes=Object.fromEntries([...names,id,id+'.case','idle-2.json','foreign.json'].map(name=>[name,digest(name)]));
  const input={cycles:1,recoveryFixtures:1,hashes};
  assert.deepEqual(storageMeasurements(input).map(([file])=>file),names);
  for(const name of [...names,id,id+'.case']) {
    const copy=structuredClone(input);
    delete copy.hashes[name];
    assert.throws(()=>storageMeasurements(copy));
  }
});

import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {assertTimelineTicks,checkTimeline,queryTimeline} from './timeline_browser.mjs';

// 접힌 두 영역을 실제 판독기와 같은 순서로 열어야 파일과 UTC에 접근할 수 있다.
function disclosure(){
  const node={open:false};
  return {evaluate:fn=>fn(node),locator:name=>{
    assert.equal(name,'summary');
    return {waitFor:()=>{},click:()=>{node.open=!node.open;}};
  }};
}
const panels=()=>({'#recordingFiles':disclosure(),'#recordingPrecision':disclosure()});

// 화면 진입 함수에서 두 채널의 거부 단언을 직접 통과한 뒤 소수 입력 전송 직전에 멈춘다.
test('혼합채널의 미확정과 전용 원본의 공백을 순서대로 확인한다',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'timeline-entry-')),roleStateMapPath=path.join(dir,'roles.json');
  t.after(()=>{fs.unlinkSync(roleStateMapPath);fs.rmdirSync(dir);});
  fs.writeFileSync(roleStateMapPath,JSON.stringify({roles:{admin:{}}}));
  const uiCases=JSON.parse(fs.readFileSync(new URL('./timeline_cases.json',import.meta.url)));
  const httpBase='http://127.0.0.1:9000',runtime={httpBase,roleStateMapPath,auth:{usernames:{}},durationIteration:1};
  const anchor=range.start,api=httpBase+'/ops/api/recordings/',ids=['9001','9002'];
  const input={anchor,segment:'mixed',timeline:{anchor,segment:'original',channelId:'9002',mixed:{derived:'clip'}}};
  const request=(url,data)=>{
    const r={url:()=>url,method:()=>'GET',frame:()=>frame,resourceType:()=>'fetch',redirectedFrom:()=>null,redirectedTo:()=>null};
    r.response=()=>({status:()=>200,url:r.url,request:()=>r,json:()=>data,body:()=>Buffer.from(JSON.stringify(data))});
    return r;
  };
  const frame={},stop=new Error('소수 입력 진입'),iso=ms=>new Date(ms).toISOString();
  const initial=[request(api+'status',{channels:ids.map(channelId=>({channelId}))}),request(api+'timeline')];
  for(const swapped of [false,true]){
    const page=new EventEmitter(),context=new EventEmitter(),seen=[];
    let ready,rows,id,closed,time;
    const send=req=>{page.emit('request',req);ready.resolve(req.response());};
    Object.assign(context,{request:{get:()=>({status:()=>200,json:()=>({role:'admin',authenticated:true})})},
      newPage:()=>page,close:()=>{closed=true;}});
    Object.assign(page,{addInitScript:()=>{},url:()=>httpBase+uiCases[0].route,mainFrame:()=>frame,
      goto:()=>request(page.url()).response(),evaluate:(fn,arg)=>fn(arg),waitForRequest:fn=>initial.find(fn),
      waitForResponse:fn=>{ready=Promise.withResolvers();return ready.promise.then(r=>{assert(fn(r));return r;});},
      request:{get:()=>{throw stop;}}});
    const sections=panels();
    page.locator=s=>sections[s] ?? ({
      fill:value=>{time=value;},isDisabled:()=>time===iso(anchor+60000),inputValue:()=>iso(anchor+30000),
      isChecked:()=>false,first:()=>page.locator(s),waitFor:()=>{},click:()=>{
        assert.equal(s,'.recording-band.continuous');
        send(request(api+'timeline/seek?channelId='+id+'&utcNs='+(anchor+30000)+'000000',
          {seekAvailable:false,reason:'timeline-gap'}));
      },
      count:()=>s==='.recording-band.event i'&&id==='9001'?1:0,
      nth:()=>({evaluate:fn=>fn({style:{width:'6.66667%'}})}),
      evaluate:fn=>fn({getBoundingClientRect:()=>({width:4}),parentElement:{clientWidth:60}}),
      getAttribute:key=>key==='aria-invalid'?'true':rows[0].playbackUrl,
      innerText:()=>id==='9001'?'시각이나 구간 대응을 알 수 없습니다':'원본이 없습니다',
      evaluateAll:fn=>fn(s==='.recording-axis time'?[0,15,30,45,60].map(seconds=>{
        const ms=anchor+seconds*1000;
        return {dateTime:iso(ms),title:iso(ms),textContent:new Date(ms).toLocaleTimeString('en-GB',{hour12:false})};
      }):s.includes('option')?ids.map(value=>({value})):s.includes('Unplaced')?[]:
        rows.map((item,i)=>({getAttribute:()=>String(i===0),textContent:item.kind+' '+
          [anchor,anchor+4000].map(ms=>new Date(ms).toLocaleString()).join(' ~ ')}))),
      selectOption:channelId=>{
        id=channelId;
        rows=(id==='9001'?['clip','mixed']:['original']).map(segmentId=>({itemId:segmentId,segmentId,channelId,
          kind:segmentId==='clip'?'event':'continuous',playable:true,playbackUrl:'/ops/api/recordings/media/'+segmentId,
          startTimeMs:String(anchor),endTimeMs:String(anchor+4000)}));
        if(id==='9001')rows[0].eventId='search-derived';
        send(request(api+'timeline?'+new URLSearchParams({channelId,startTimeMs:anchor,endTimeMs:anchor+60000,offset:0,limit:100}),
          {items:rows,unplacedItems:[],total:rows.length,unplacedTotal:0,offset:0,limit:100}));
      },
      press:()=>{
        const reason=id==='9001'&&!swapped?'timeline-unknown':'timeline-gap';
        seen.push([id,time]);
        send(request(api+'timeline/seek?channelId='+id+'&utcNs='+Date.parse(time)+'000000',{seekAvailable:false,reason}));
      }
    });
    const run=checkTimeline({newContext:()=>context},{runtime},{definition:{uiCases}},()=>[],input,dir);
    await assert.rejects(run,e=>swapped?e.code==='ERR_ASSERTION'&&e.expected?.reason==='timeline-unknown':e===stop);
    assert.deepEqual(seen,[['9001',iso(anchor+1016)],['9002',iso(anchor+30000)]].slice(0,swapped?1:2));
    assert(closed);
  }
});

// 이전 자동 조회와 새 조회의 주소가 같더라도 발행 객체를 뒤바꿀 수 없다.
test('두 화면에서 자동 응답과 수동 요청을 분리하고 화면·재생 귀속을 대조한다',async()=>{
  const origin='http://127.0.0.1:9000';
  async function run(route,start,auto,change,reverse){
    const page=new EventEmitter();
    const frame={},url=ms=>origin+'/ops/api/recordings/timeline?channelId=9001&startTimeMs='+ms+'&endTimeMs='+(ms+60000)+'&offset=0&limit=100';
    const file='/ops/api/recordings/media/demo',item={itemId:'1',channelId:'9001',kind:'continuous',segmentId:'demo',
      playable:true,playbackUrl:file,startTimeMs:String(start),endTimeMs:String(start+4000)};
    const data={total:1,unplacedTotal:0,offset:0,limit:100,items:[item],unplacedItems:[]};
    const req=ms=>({url:()=>url(ms),method:()=>'GET',resourceType:()=>'fetch',frame:()=>frame,redirectedFrom:()=>null,redirectedTo:()=>null});
    const old=req(auto),current=req(start);
    const screen={player:file,text:'상시녹화 '+[start,start+4000].map(v=>new Date(v).toLocaleString()).join(' ~ '),pressed:'true'};
    change?.(current,data,screen);
    const response=r=>({status:()=>200,url:r.url,request:()=>r,json:async()=>r===current?data:{},body:async()=>Buffer.from(JSON.stringify(data))});
    page.url=()=>origin+route;
    page.mainFrame=()=>frame;
    page.evaluate=(fn,arg)=>fn(arg);
    const ready=Promise.withResolvers();
    page.waitForResponse=predicate=>ready.promise.then(()=>(reverse?[current,old]:[old,current]).map(response).find(predicate));
    const sections=panels();
    page.locator=selector=>sections[selector] ?? ({fill:async()=>{},isChecked:async()=>false,getAttribute:async()=>screen.player,
      first:()=>({waitFor:async()=>{}}),selectOption:async()=>{page.emit('request',current);ready.resolve();},
      evaluateAll:async fn=>fn(selector.includes('Unplaced')?[]:[{textContent:screen.text,getAttribute:()=>screen.pressed}])});
    page.emit('request',old);
    const snapshot={};
    try{await queryTimeline(page,start,'demo',snapshot);}finally{assert.equal(page.listenerCount('request'),0);}
    assert.equal(snapshot.range.url,url(start));
    assert.equal(snapshot.range.page,route);
  }
  for(const page of ['/ops/events','/ops/recordings'])for(const [start,previous] of [[1798396740000,1798393260000],[1798398000000,1798394580000]]){
    for(const reverse of [false,true])for(const auto of [previous,start]){
      await run(page,start,auto,null,reverse);
      await assert.rejects(run(page,start,auto,r=>{const s=r.url();r.url=()=>s.replace(String(start),String(previous));},reverse));
    }
    for(const mutation of [
      r=>r.method=()=>'POST',r=>r.redirectedFrom=()=>({}),r=>r.redirectedTo=()=>({}),r=>r.frame=()=>({}),
      ...[['9000/','9002/'],['9001','9002'],['offset=0','offset=1'],['limit=100','limit=99'],['limit=100','limit=100&limit=100']]
        .map(([a,b])=>r=>{const s=r.url();r.url=()=>s.replace(a,b);}),
      (_,d)=>d.items[0].segmentId='other',(_,d)=>d.items[0].channelId='other',(_,d)=>d.items=[],
      (_,d)=>d.limit=5,(_,d,v)=>v.player='/other',(_,d,v)=>v.text='상시녹화',(_,d,v)=>v.pressed='false'
    ])await assert.rejects(run(page,start,start,mutation));
  }
});

test('녹화 시간 띠의 시작·종료 UTC, 현지 시각, 중간 눈금 오류를 각각 거부한다',()=>{
  const anchor=Date.UTC(2026,0,1,15);
  const ticks=['00:00:00','00:00:15','00:00:30','00:00:45','00:01:00'].map((label,i)=>{
    const value=new Date(anchor+i*15000).toISOString();
    return [value,value,label];
  });
  assertTimelineTicks(ticks,anchor,-540);
  for(const [i,j] of [[0,0],[4,0],[4,1],[0,2],[2,2]]){
    const changed=structuredClone(ticks);
    changed[i][j]=ticks[1][j];
    assert.throws(()=>assertTimelineTicks(changed,anchor,-540),assert.AssertionError);
  }
});
