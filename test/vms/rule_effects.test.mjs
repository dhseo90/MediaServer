// 파일 용도: 독립 읽기, 저장한 설정과 실제 정책·이력의 불일치를 제품 실행 없이 거부한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ruleEffectIds,verifyRead,scan,template,checkSaved,selectPolicy,eventMatches,directionPartition} from './rule_effects_browser.mjs';

test('등록 순서와 독립 읽기 전 구간의 쓰기 금지',()=>{
  const definitions=JSON.parse(fs.readFileSync(new URL('../fixtures/current_feature_registry.json',import.meta.url))).features;
  const targets=definitions.filter(f=>/^RULE-0(3[5-9]|4[1-9]|5[0-3])$/.test(f.id));
  assert.equal(targets.length,18);
  assert.deepEqual([...targets.map(f=>f.id).sort(),'RULE-077'],ruleEffectIds);
  const read={requests:[{method:'GET',path:'/ops/rules'}],before:{rules:[]},after:{rules:[]},status:200,visible:true,
    responses:['/ops/rules','/ops/api/rules/catalog'].map(path=>({path,status:200,...scan('{}','application/json')}))};
  verifyRead(read);
  for(const method of ['POST','PUT','PATCH','DELETE']) {
    assert.throws(()=>verifyRead({...read,requests:[...read.requests,{method,path:'/lab/analysis/va-rules/1'}]}));
  }
  assert.throws(()=>verifyRead({...read,after:{rules:['extra']}}));
  assert.throws(()=>verifyRead({...read,responses:read.responses.slice(0,1)}));
  assert.throws(()=>verifyRead({...read,visible:false}));
  for(const key of ['literalPassword','plaintextCredential','unredactedTokenHash','genericPassSubstitution']) {
    assert.throws(()=>scan(JSON.stringify({rows:[{[key]:'x'}]}),'application/json'));
  }
});

test('저장과 현재 규칙의 활성 탭 정책을 구별한다',()=>{
  const trackingPolicy={tracker:'lite',effectiveTracker:'lite',reid:'assist',ruleId:'875039',specified:true,source:'rule'};
  const record={id:'875039',enabled:true,analysis:{trackingPolicy},templateStart:{ruleId:'875041'}};
  checkSaved(39,record);
  assert.throws(()=>checkSaved(38,record));
  assert.equal(selectPolicy(38,[{tapId:'owned',trackingPolicy}]),null);
  assert.equal(selectPolicy(39,[{tapId:'owned',trackingPolicy}]).reid,'assist');
  for(const change of [{effectiveTracker:'none'},{source:'default'},{specified:false},{reid:'off'}]) {
    assert.throws(()=>selectPolicy(39,[{tapId:'owned',trackingPolicy:{...trackingPolicy,...change}}]));
  }
  assert.throws(()=>selectPolicy(39,[{trackingPolicy},{trackingPolicy}]));
});

test('저장 후 형상·조건과 최종 EventRecord의 유형·소유 식별자를 모두 요구한다',()=>{
  for(let n=41;n<=53;n++) {
    const record=template(n);
    record.event.minConfidence=0.25;
    checkSaved(n,record);
    const type=record.event.type;
    const row={schema:'media-server.va.event-record.v1',eventId:'record',streamId:'stream',trackId:1,eventType:type,scenarioPhase:'confirmed',
      metadata:{ruleId:n===49?'re-entry:875042':n<48?record.id:type+(n===51?':rule:':':')+record.id}};
    if(n===49) {
      assert.deepEqual(record.scenario.restrictedZoneIds,[record.id]);
      assert.deepEqual(record.scenario.reEntryZoneIds,[template(42).id]);
      assert(!eventMatches(n,{...row,metadata:{ruleId:'re-entry:'+record.id}}));
    }
    assert(eventMatches(n,row));
    for(const change of [{schema:'replay'},{eventType:'unknown'},{metadata:{}},{eventId:''},{trackId:0}]) {
      assert(!eventMatches(n,{...row,...change}));
    }
    record.event.region.points=[];
    assert.throws(()=>checkSaved(n,record));
  }
});

test('방향별 이력은 같은 스트림·트랙·시점의 양방향 이력을 정확히 분할한다',()=>{
  const a={streamId:'a',trackId:1,startTime:8},b={...a,startTime:12};
  const rows=new Map([[44,{records:[a,b]}],[45,{records:[a,b]}],[46,{records:[a]}],[47,{records:[b]}]]);
  directionPartition(rows);
  for(const other of [a,{...b,streamId:'b'},{...b,trackId:2}]) {
    rows.set(47,{records:[other]});
    assert.throws(()=>directionPartition(rows));
  }
});
