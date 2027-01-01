// 파일 용도: 운영 요약이 실제 0, 누락, 불완전한 응답과 지연 경계를 구별하는지 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../../frontend/src/ops-summary-data.ts';

test('counts reflect only the supplied lists and never retain row contents',()=>{
  const item={displayName:'private fixture'};
  assert.deepEqual(project('sources',{sources:[item]}),{channels:1});
  assert.deepEqual(project('users',{users:[]}),{users:0});
  assert.deepEqual(project('catalog',{rules:[item,item],vaRules:[]}),{rules:2,va:0});
  assert.deepEqual(project('events',{records:{records:[],total:30}}),{events:0});
  assert.deepEqual(project('health',{sourceHealth:['live','stale','offline','unknown'].map(status=>({status}))}),
    {total:4,live:1,stale:1,offline:1});
});
test('missing and malformed data stay unknown rather than becoming an empty result',()=>{
  assert.equal(project('users',{}).users,undefined);
  assert.equal(project('sources',{sources:[null]}).channels,undefined);
  assert.equal(project('events',{records:[]}).events,undefined);
  assert.equal(project('health',{sourceHealth:[{}]}).total,undefined);
  for(const value of [-1,1.1,'0',false,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(project('runtime',{sessionManager:{activeSessions:value}}).sessions,undefined);
    assert.equal(project('runtime',{analysisMatching:{activeTaps:[{lastUsedAgeMs:value}]}}).stale,undefined);
  }
});
test('explicit zero survives fallback, and only ages over five seconds are stale',()=>{
  const data={sessionManager:{activeSessions:2,registryActiveStreams:0,resourceActiveStreams:4,activeAnalysisTaps:0},
    analysisMatching:{activeTapCount:3,activeTaps:[]},webrtcHttp:{publishSources:[]}};
  assert.deepEqual(project('runtime',data),{sessions:2,streams:0,taps:0,stale:0,published:0});
  delete data.sessionManager.registryActiveStreams;delete data.sessionManager.activeAnalysisTaps;
  data.analysisMatching.activeTaps=[4999,5000,5001].map(lastUsedAgeMs=>({lastUsedAgeMs}));
  assert.deepEqual(project('runtime',data),{sessions:2,streams:4,taps:3,stale:1,published:0});
});

test('operator refresh preserves independent response counts and rejects DOM drift',async()=>{
  const {snapshot}=await import('./ops_dashboard_browser.mjs');
  const replies={
    'runtime/status':{sessionManager:{activeSessions:2,registryActiveStreams:0,resourceActiveStreams:3,activeAnalysisTaps:1},
      analysisMatching:{activeTapCount:4},webrtcHttp:{publishSources:[]}},
    'source-health':{sourceHealth:[{status:'live'},{status:'offline'}]},
    'events/status':{records:{records:[{}]}},'rules/catalog':{},
  };
  const dom={'#dashActiveSessions':'2','#dashActiveStreams':'0','#dashActiveTaps':'1',
    '#dashPublishSources':'0','#dashRecentEvents':'1','#dashOfflineSources':'1','#dashStaleSources':'0',
    '#dashHealthBadges dd':'1/2','#dashRuntimeTrendBaseline':'latest 2/0/1 '};
  let expanded=false;
  const page={
    waitForResponse:async predicate=>{
      for(const [path,data] of Object.entries(replies)){
        const r={url:()=>'http://localhost/ops/api/'+path+'?limit=5',status:()=>200,json:async()=>data};
        if(predicate(r))return r;
      }
      assert.fail('unexpected endpoint');
    },
    locator:key=>({innerText:async()=>dom[key]??'',locator(){return this;},
      click:async()=>{expanded=true;},selectOption:async value=>{expanded=false;return [value];},first(){return this;},isVisible:async()=>true,
      waitFor:async()=>{},getAttribute:async k=>k==='open'&&expanded?'':key==='#dashHealthBadges' && k==='data-event-semantic-source-health-count'?'2':null}),
  };
  const take=()=>snapshot(page,false,async()=>{});
  const row=await take();
  assert.deepEqual(row.sample.states,['live','offline']);
  assert.equal(row.sample.runtime.resources,3);
  assert.equal(row.streams,0);
  for(const [key,bad] of [['#dashActiveStreams','3'],['#dashRecentEvents','0'],['#dashOfflineSources','2']]){
    const old=dom[key];dom[key]=bad;
    await assert.rejects(take(),new RegExp(key.slice(1)));
    dom[key]=old;
  }
  dom['[data-ops-diagnostic-section="dashRuntimeTrendSparkline"]']='sample 1/12';
  await assert.rejects(take(),/sample 1/);
});
