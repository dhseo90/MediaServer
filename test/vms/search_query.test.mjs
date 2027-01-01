// 파일 용도: 요청과 다른 범위·스냅샷·결과·색인을 성공으로 표시하지 않는지 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import {query,page,cameras,SearchError} from '../../frontend/src/search-query.ts';

function form() {
  const f=new FormData();
  for (const [k,v] of Object.entries({channels:'9001',start:'2026-01-02T15:00',end:'2026-01-02T15:01',
    limit:'20',track:'a, b',text:'A ball',threshold:'-1'})) f.set(k,v);
  return f;
}
const applied={channelIds:['9001'],startTimeMs:Date.parse('2026-01-02T15:00'),endTimeMs:Date.parse('2026-01-02T15:01'),limit:20};
const row={id:'one',kind:'observation',channelId:'9001',playable:false};
const structured={appliedQuery:{...applied,includeUnplaced:false,track:['b','a'],object:[],event:[],zone:[],rule:[],behaviour:[]},
  items:[row],snapshotId:'s',searchBasis:{snapshotId:'s'},nextCursor:null,knownCount:1,unplacedCount:0};
const index={instanceId:'instance',channels:[{channelId:'9001',indexedFrames:2}]};
const scene={appliedQuery:{...applied,text:'A ball',encoderText:'a ball',bodyTokens:2,maxBodyTokens:63,threshold:-1},
  index,returnedItems:1,items:[{...row,kind:'representative-frame',score:0.5}]};

test('only scene search permits a fully absent interval and ignores metadata filters',()=>{
  const f=form();
  assert.equal(query(f,false).get('track'),'a,b');
  assert(!query(f,true).has('track'));
  f.set('end','');
  for (const visual of [true,false]) assert.throws(()=>query(f,visual),SearchError);
  f.set('start','');
  assert(!query(f,true).has('startTimeMs'));
  assert.throws(()=>query(f,false),SearchError);
  f.set('text',' ');
  assert.throws(()=>query(f,true),SearchError);
});

test('page membership, applied filters and the original snapshot stay bound',()=>{
  const q=query(form(),false);
  assert.equal(page(structured,q,false,'s').bound.get('snapshotId'),'s');
  assert(!q.has('snapshotId'));
  assert.throws(()=>page(structured,q,false,'other'),SearchError);
  for (const patch of [{searchBasis:{snapshotId:'other'}},{items:[row,row]},{items:[{...row,channelId:'other'}]},
    ...[{track:['a']},{endTimeMs:applied.endTimeMs+1},{includeUnplaced:true}].map(change=>({appliedQuery:{...structured.appliedQuery,...change}}))]) {
    assert.throws(()=>page({...structured,...patch},q,false),SearchError);
  }
});

test('scene results retain the used index and reject unrelated channels or inconsistent counts',()=>{
  const q=query(form(),true);
  assert.match(page(scene,q,true).used((ko,en)=>en),/instance/);
  for (const patch of [{index:null},{index:{...index,channels:[{channelId:'other'}]}},{returnedItems:0},
    {items:[{...row,kind:'representative-frame',score:Infinity}]}]) {
    assert.throws(()=>page({...scene,...patch},q,true),SearchError);
  }
  assert.equal(cameras({enabled:true,searchAvailable:false,channels:[{channelId:'9001'}]},true).enabled,false);
});

test('대상의 번역과 사용자 입력을 분리하고 미확인 결과만 따로 센다',()=>{
  const f=form();
  f.set('object','사람, 공, custom-label, car');
  assert.equal(query(f,false).get('object'),'person,ball,custom-label,car');
  const q=query(form(),false);
  assert.equal(page(structured,q,false).unknown,0);
  assert.equal(page({...structured,unplacedCount:2},q,false).unknown,2);
});
