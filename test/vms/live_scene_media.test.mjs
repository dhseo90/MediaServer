// 파일 용도: 운영 전용 사진 요청의 취소·동시 제한·권한 회수와 사진·녹화의 정확한 채널 연결을 검증한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {eventPhotoChannels, createSnapshotRequests, eventSnapshotRecord, recordingChannelForView, recordingBands} from '../../frontend/src/ops-scene-media.ts';
import {recentOpsEvents} from '../../frontend/src/client-live/ops-events.ts';

const wait=()=>new Promise(resolve=>setImmediate(resolve));

test('표시 중인 사진만 정해진 동시 요청 수로 읽고 이탈 시 취소한다',async()=>{
  const calls=[];
  const manager=createSnapshotRequests(2);
  const pending=[];
  const close=[];
  for(const id of ['a','b','c']){
    close.push(manager.observe('camera',signal=>{
      calls.push([id,signal]);
      const next=Promise.withResolvers();pending.push(next);
      return next.promise;
    },url=>assert.equal(url,null,'cancelled image published')));
  }
  await wait();
  assert.deepEqual(calls.map(x=>x[0]),['a','b']);
  close[0]();
  assert(calls[0][1].aborted);
  assert.equal(calls.length,2);
  pending[0].resolve(new Blob(['photo'],{type:'image/jpeg'}));
  await wait();
  assert.deepEqual(calls.map(x=>x[0]),['a','b','c']);
  close[1]();close[2]();
  pending.slice(1).forEach(p=>p.resolve(null));
});

test('권한 회수는 같은 채널의 모든 이미지와 진행 중 요청을 해제한다',async()=>{
  const manager=createSnapshotRequests(2);
  const updates=[], other=[];
  const jpeg=new Blob(['photo'],{type:'image/jpeg'});
  manager.observe('camera',async()=>jpeg,v=>updates.push(v));
  manager.observe('other',async()=>jpeg,v=>other.push(v));
  await wait();
  assert.match(updates.at(-1),/^blob:/);
  const gate=Promise.withResolvers();
  let pending;
  manager.observe('camera',signal=>{pending=signal;return gate.promise;},v=>updates.push(v));
  await wait();
  const old=updates.at(-1);
  manager.revoke('camera');
  assert.equal(updates.at(-1),null);
  assert(pending.aborted);
  assert.match(other.at(-1),/^blob:/);
  await assert.rejects(fetch(old));
  gate.resolve(jpeg);
  await wait();
  assert.equal(updates.at(-1),null);
  manager.revoke('other');
});

test('정확한 이벤트 기록 한 개와 사진이 있을 때만 키를 반환한다',()=>{
  const row={eventId:'example',channelId:'source',updateTime:123,snapshotPath:'private.jpg'};
  const reply=(records,extra={})=>({records:{records,...extra}});
  assert.deepEqual(eventSnapshotRecord(reply([row]),'source','example'),{channelId:'source',eventId:'example',updateTime:123});
  for(const data of [reply([]),reply([row,row]),reply([row],{hasMore:true}),reply([row],{truncated:true}),
    reply([{...row,channelId:'other'}]),reply([{...row,snapshotPath:''}])]){
    assert.equal(eventSnapshotRecord(data,'source','example'),null);
  }
  assert.equal(eventSnapshotRecord(reply([row]),'source','example',999),null);
});

test('녹화 띠는 공개 뷰의 실제 소스와 허용 녹화 채널이 맞을 때만 표시한다',()=>{
  const view={viewId:'published',sourceId:'71',enabled:true};
  assert.equal(recordingChannelForView([view],[{channelId:'71'}],'published'),'71');
  assert.equal(recordingChannelForView([view],[{channelId:'published'}],'published'),null);
  assert.equal(recordingChannelForView([view,{...view,sourceId:'72'}],[{channelId:'71'}],'published'),null);
  const segment={channelId:'71',startTimeMs:'70',endTimeMs:'120',kind:'continuous',playable:true};
  assert.deepEqual(recordingBands([segment,{...segment,channelId:'72'},{...segment,playable:false}],'71',100,200),
    [{start:0,width:20,event:false}]);
});

test('사진 조회 후보에는 공개 채널과 단일 파일 이름만 사용한다',()=>{
  assert.deepEqual(eventPhotoChannels('9001','file:cam-0.mp4'),['9001','file:cam-0.mp4']);
  for(const unsafe of ['rtsp://camera:sample@local/path','https://local/stream?key=sample',
    'file:/var/cam.mp4','file:../cam.mp4','file:cam.mp4?key=sample','file:cam%2F0.mp4','file:cam.mp4\n']){
    assert.deepEqual(eventPhotoChannels('9001',unsafe),['9001']);
    assert.deepEqual(eventPhotoChannels(unsafe),[]);
  }
});

test('운영 라이브는 허용 카메라의 저장 역순과 절대 시각을 유지하고 상세와 사진 키를 원래 기록에 결합한다',()=>{
  const cameras=[
    {sourceId:'1',canonicalSourceKey:'file:a.mp4',name:'North lot'},
    {sourceId:'2',canonicalSourceKey:'rtsp:rtsp://internal.invalid/b',name:'East gate'},
    {sourceId:'3',canonicalSourceKey:'file:duplicated.mp4',name:'West gate'},
    {sourceId:'4',canonicalSourceKey:'file:duplicated.mp4',name:'Parking'},
  ];
  const time=1_800_000_000_000;
  const row=(channelId,eventId,updateTime,fields={})=>({channelId,eventId,updateTime,timeBasis:'utc-ms',eventType:'Intrusion',...fields});
  const first=recentOpsEvents([],[
    row('rtsp:rtsp://internal.invalid/b','anchored',2600,{timeBasis:'media-pts-ms',timeAnchorUtcMs:time,timeAnchorPtsMs:600}),
    row('2','shared',time+1000),
    row('unknown','unauthorized',time+3000),
    row('file:duplicated.mp4','ambiguous',time+3500),
  ],cameras);
  const events=recentOpsEvents(first,[
    row('file:a.mp4','shared',time,{snapshotPath:'/private/photo.jpg'}),
    row('1','shared',time-500),
    row('1','shared',time-500),
    row('1','no-clock',1500,{timeBasis:'media-pts-ms'}),
  ],cameras);
  assert.deepEqual(events.map(e=>[e.event.eventId,e.camera,e.time]),[
    ['anchored','East gate',time+2000],
    ['shared','East gate',time+1000],
    ['shared','North lot',time],
    ['shared','North lot',time-500],
    ['no-clock','North lot',undefined],
  ]);
  const anchored=new URLSearchParams(events[0].href.split('#')[1]);
  assert.deepEqual(Object.fromEntries(anchored),{channel:'2',eventId:'anchored',updateTime:'2600',recordChannel:'canonical'});
  assert(!events[0].href.includes('internal'));
  assert.deepEqual(events[2].photo,{channelId:'1',eventChannel:'file:a.mp4',eventId:'shared',updateTime:time});
  assert.equal(events.filter(e=>e.photo).length,1);
  assert.equal(recentOpsEvents([],Array.from({length:20},(_,i)=>row('1',String(i),time+i)),cameras).length,12);
});

test('운영 라이브는 늦게 수신한 과거 시각의 기록을 첫 행에 남긴다',()=>{
  const cameras=[{sourceId:'1',name:'Gate'}];
  const at=i=>({channelId:'1',eventId:String(i),updateTime:1740000000000+i});
  const first=recentOpsEvents([],[at(3),at(8)],cameras);
  const next=recentOpsEvents(first,[at(8),at(7),at(9)],cameras);
  assert.deepEqual(next.map(item=>item.event.eventId),['3','8','7','9']);
});

test('운영 이벤트는 실제 시각을 우선하고 저장 시각은 표시만 대체한다',()=>{
  const now=1800000000000;
  const fields=[
    {timeBasis:'utc-ms',updateTime:now},
    {timeBasis:'media-pts-ms',timeAnchorUtcMs:now,timeAnchorPtsMs:500},
    {timeBasis:'media-pts-ms',timeAnchorUtcMs:0},
    {timeBasis:'media-pts-ms',timeAnchorUtcMs:0,recordedAtMs:undefined},
    {timeBasis:'media-pts-ms',timeAnchorUtcMs:now,timeAnchorPtsMs:-1},
    {updateTime:now,recordedAtMs:undefined},
    {timeBasis:'utc-ms',updateTime:123},
    {timeBasis:'media-pts-ms',recordedAtMs:8640000000000001},
  ];
  const rows=fields.map((v,i)=>({eventId:'evt-'+i,channelId:'one',snapshotPath:'x',updateTime:1500,recordedAtMs:now+5000,...v}));
  const events=recentOpsEvents([],rows,[{sourceId:'one',name:'Gate'}]);
  assert.deepEqual(events.map(e=>e.time),[now,now+1000,now+5000,undefined,now+5000,undefined,123,undefined]);
  for(const [i,e] of events.entries()){
    assert.equal(e.photo.updateTime,rows[i].updateTime);
    assert.equal(new URLSearchParams(e.href.split('#')[1]).get('updateTime'),String(rows[i].updateTime));
  }
});
