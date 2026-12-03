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
