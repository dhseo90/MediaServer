// 파일 용도: 허용 채널과 상세 응답의 교집합, 공개 요약, 빈 기록과 제공 불가의 차이를 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {eligibleViews,projectSummary} from '../../frontend/src/client-dashboard-data.ts';

const view={viewId:'lobby',displayName:'Lobby',showDashboard:true,showEvents:true,showMetadataSummary:true};
const assigned=eligibleViews({views:[view]},'dashboard')[0];
const digest={viewerSafe:true,provided:true,digestItems:[{summaryText:'Door',severity:'info'}]};
const events={provided:true,recent:[{eventId:'entry',eventType:'presence',updateTime:6}],
  countsByType:[{eventType:'presence',count:1}],latestEventTime:6,eventDigest:digest,sourceStatusDigest:digest};
const data={ok:true,view,events,health:{status:'offline',metadataAgeMs:12},analysis:{trackCount:0,latestEventTime:99}};
const project=(raw,allowed=assigned,page='dashboard')=>projectSummary(raw,allowed,page);

test('only explicit per-page assignments are eligible',()=>{
  const views=[view,{...view,viewId:'archive',showDashboard:false},{viewId:'missing'},{...view,viewId:'',showEvents:true}];
  assert.deepEqual(eligibleViews({views},'dashboard').map(v=>v.viewId),['lobby']);
  assert.deepEqual(eligibleViews({views},'events').map(v=>v.viewId),['lobby','archive']);
  assert.deepEqual(eligibleViews({views:[]},'dashboard'),[]);
  for(const value of [null,{}, {views:{}},{ok:false,views}])assert.throws(()=>eligibleViews(value,'dashboard'));
});

test('identity, response status and both page grants must agree',()=>{
  for(const raw of [null,{...data,ok:false},{...data,health:{}},{...data,view:{...view,viewId:'other'}},
    {...data,view:{...view,showDashboard:false}}])assert.throws(()=>project(raw));
  assert.throws(()=>project(data,{...assigned,showDashboard:false}));
  assert.throws(()=>project({...data,view:{...view,showEvents:false}},assigned,'events'));
  assert.throws(()=>project(data,{...assigned,showEvents:false},'events'));
  assert.equal(project({...data,health:undefined},assigned,'events').events.recent[0].eventId,'entry');
});

test('zero tracks and empty history are real values, frame time cannot stand in for an event',()=>{
  const normal=project(data);
  assert.equal(normal.analysis.trackCount,0);assert.equal(normal.analysis.latestEventTime,6);
  assert.deepEqual(normal.events.countsByType,events.countsByType);
  assert.equal(normal.events.eventDigest.digestItems[0].summaryText,'Door');
  const empty=project({...data,events:{provided:true,recent:[],countsByType:[],latestEventTime:null}});
  assert.equal(empty.events.provided,true);assert.deepEqual(empty.events.recent,[]);
  assert.equal(empty.analysis.latestEventTime,null);
});

test('withheld or incomplete history cannot populate recent rows, counts, warnings or copy digests',()=>{
  for(const [raw,allowed] of [
    ...[{provided:false},{error:'unavailable'},{recent:[null]},{countsByType:null}].map(patch=>
      [{...data,events:{...events,warning:true,...patch}},assigned]),
    [data,{...assigned,showEvents:false}],[{...data,view:{...view,showEvents:false}},assigned],
  ]){
    const result=project(raw,allowed).events;
    assert.equal(result.provided,false);assert.equal(result.warningBadge,'unavailable');
    assert.deepEqual(result.recent,[]);assert.deepEqual(result.countsByType,[]);
    assert.equal(result.eventDigest,undefined);assert.equal(result.latestEventTime,null);
    assert.equal(result.sourceStatusDigest.digestItems[0].summaryText,'Door');
  }
});

test('display and copy keep public fields and drop unavailable metadata and unrelated material',()=>{
  const raw={...data,view:{...view,sourceUrl:'private-marker',sourceTags:['Lobby','rtsp://private-marker']},
    health:{...data.health,summary:'{"private-marker":true}'},
    events:{...events,recent:[{...events.recent[0],scenarioName:'/lab/private-marker',extra:'private-marker'}],
      eventDigest:{...digest,viewerSafe:false},incidentDigest:{...digest,rawEvidenceIncluded:true},
      resolutionDigest:{...digest,sourceLocatorIncluded:true},followUpDigest:{...digest,encodedClipPathIncluded:true}}};
  for(const [input,allowed] of [[raw,{...assigned,showMetadataSummary:false}],
    [{...raw,view:{...raw.view,showMetadataSummary:false}},assigned]]){
    const result=project(input,allowed);
    assert.equal(result.analysis.trackCount,undefined);assert.equal(result.health.metadataAgeMs,undefined);
    assert.deepEqual(result.view.sourceTags,['Lobby']);
    assert(!JSON.stringify(result).includes('private-marker'));
    for(const key of ['eventDigest','incidentDigest','resolutionDigest','followUpDigest'])assert.equal(result.events[key],undefined);
  }
});
