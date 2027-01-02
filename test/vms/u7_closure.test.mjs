// 파일 용도: 제품 실행 없이 수명 구간, 재생 종료 경쟁, 프레임 세대와 DOM 관측의 반례를 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {intervals} from './soup_lifetime.mjs';
import {confirmedWhep} from './source_effects_browser.mjs';
import {bindCrossings,fileLoops} from './rule_effects_browser.mjs';
import {collectEventFields} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {responseDerivedDomProjectionContractFor,evaluateResponseDerivedDomFieldProjection}
  from '../../scripts/internal/v390_ui_exact_event_oracle_evaluator.mjs';

const steps=(url,address)=>['start','read','read','eos','unlock','stop','dispose','finalize'].map((op,i)=>({
  op,pid:9,name:'source',address,generation:'a',line:i+1,bytes:i===1?300:0,...(i?{}:{url})}));
test('독점 구간 또는 서로 다른 인스턴스가 동명을 구분한다',()=>{
  const a=steps('A'),b=steps('B'),x=steps('A','0x9'),y=steps('B','0x8');
  const run=rows=>intervals(rows,'a',9);
  assert.equal(run([...a,...b]).length,2);
  assert.equal(run([...x,...steps('B','0x9')]).length,2);
  assert.equal(run([x[0],...y,...x.slice(1)]).length,2);
  for(const bad of [[a[0],...b,...a.slice(1)],a.slice(1),a.slice(0,-1),[...a,a.at(-1)],
    [...a,...a],[...a.slice(0,4),a[5],a[4],...a.slice(6)],[],[x[0],...y.slice(1)]]) {
    assert.throws(()=>run(bad));
  }
  for(const change of [{generation:'b'},{pid:10},{url:'B'},{name:'other'},{address:'0x2'}]) {
    assert.throws(()=>run(a.map((e,i)=>i===3?{...e,...change}:e)));
  }
});

test('같은 파일의 EOS, 실제 발생 순서와 버퍼 세대를 모두 요구한다',()=>{
  const marker='[file-loop] 11 22 1';
  assert.equal(fileLoops('x\n[file-loop] 11 22 0\n'+marker+'\n[file-loop] 11 23 1\n',marker),1);
  const bbox={x:.1,width:.25,y:.12,height:.4};
  const rows=[210,5,80].map((updateTime,i)=>({eventId:'evt_1_'+(4+i),streamId:'s',channelId:'s',
    updateTime,eventType:'line-crossing',trackId:2,metadata:{ruleId:'45',vlmEvidenceRefs:{bboxCrop:{bbox}}}}));
  const polls=rows.map(({updateTime},i)=>({pts:updateTime*1e6,loops:i===0?0:1,source:'s',
    events:[{type:'line-crossing',ruleId:'45',object:{trackId:2,box:bbox}}]}));
  const frame=r=>({sourceId:'s',channelId:'s',ptsMs:r.updateTime,frameSeq:Number(r.eventId.at(-1)),
    relativeToEventMs:0,streamEpochId:r.updateTime===210?'a':'b'});
  assert.deepEqual(bindCrossings(polls,rows,frame).map(x=>x.cycle),[0,1,1]);
  assert.throws(()=>bindCrossings(polls.slice(0,1),rows.slice(0,1),frame),/both sides/);
  for(const change of [{loops:0},{loops:2},{events:[]},{source:'other'},{pts:7e6}]) {
    assert.throws(()=>bindCrossings([polls[0],{...polls[1],...change},polls[2]],rows,frame));
  }
  for(const change of [{streamEpochId:''},{streamEpochId:'a'},{channelId:'b'},{frameSeq:0},{relativeToEventMs:3}]) {
    assert.throws(()=>bindCrossings(polls,rows,r=>({...frame(r),...change})));
  }
  for(const bad of [[rows[1],rows[0],rows[2]],rows.slice(0,2),[...rows,rows[2]]]) {
    assert.throws(()=>bindCrossings(polls,bad,frame));
  }
});

test('React LiveSessionController는 늦은 세션 생성 중 이탈 시 실제 DELETE 완료까지 대기한다',async()=>{
  const {LiveSessionController}=await import('../../frontend/src/client-live/webrtc-session.ts');
  const offerStarted=Promise.withResolvers(),offerGate=Promise.withResolvers(),deleteGate=Promise.withResolvers(),deletes=[];
  const origFetch=globalThis.fetch,origPc=globalThis.RTCPeerConnection;
  globalThis.RTCPeerConnection=class{close(){}};
  globalThis.fetch=async(url,init)=>{
    const pathStr=String(url);
    if(pathStr==='/webrtc/config') return new Response(JSON.stringify({peerConnectionConfig:{}}),{status:200});
    if(pathStr.endsWith('/webrtc/session')&&init?.method==='POST'){
      offerStarted.resolve();
      await offerGate.promise;
      return new Response(JSON.stringify({sessionId:'late-react',offer:'v=0\r\n'}),{status:200});
    }
    if(init?.method==='DELETE'){
      deletes.push([pathStr,init.keepalive]);
      await deleteGate.promise;
      return new Response(JSON.stringify({ok:true}),{status:200});
    }
    return new Response('{}',{status:200});
  };
  try{
    const controller=new LiveSessionController(4,['v-react'],{
      onChange(){},onMetadata(){},getVideo:()=>null,isEnglish:()=>false,
    });
    const starting=controller.startTile(0,{viewId:'v-react',allowedOverlayModes:['raw']},4);
    await offerStarted.promise;
    const leaving=controller.leaveLivePage();
    assert.equal(controller.leaveLivePage(),leaving);
    offerGate.resolve();
    await new Promise(r=>setTimeout(r,10));
    const expected=['/client/api/views/v-react/webrtc/session/late-react',true];
    const check=rows=>assert.deepEqual(rows,[expected]);
    check(deletes);
    for(const bad of [[],[expected,expected],[[expected[0],false]],[['/client/api/views/other/webrtc/session/late-react',true]]]){
      assert.throws(()=>check(bad));
    }
    assert.equal(await Promise.race([leaving,Promise.resolve('pending')]),'pending');
    deleteGate.resolve();
    await Promise.all([starting,leaving]);
    check(deletes);
    assert.equal(controller.tiles[0].sessionId,'');
  }finally{
    globalThis.fetch=origFetch;
    globalThis.RTCPeerConnection=origPc;
  }
});

test('상류 DELETE와 같은 소유자의 부재 확인이 모두 필요하다',()=>{
  const post={route:'whep',method:'POST',status:201,owner:'A'};
  const end={route:'whep',method:'DELETE',status:200,owner:'A',completed:true,absent:404};
  assert(confirmedWhep([post,end]));
  for(const bad of [[],[post],[end],[end,post],[post,post,end],[post,end,end],[{...post,status:503},end]]) {
    assert(!confirmedWhep(bad));
  }
  for(const change of [{completed:false},{absent:403},{absent:200},{owner:'B'},{emergency:true},{status:500}]) {
    assert(!confirmedWhep([post,{...end,...change}]));
  }
});

test('동일 행의 동일 DOM 요소만 여러 판독 경로를 결합한다',()=>{
  const spec={caseId:'EVT-007',operator:'row-fields-equal-response',target:'eventId/ruleId/scenarioName/evidence'};
  const {domFields:d}=responseDerivedDomProjectionContractFor(spec);
  const span=(value='R')=>({innerText:'rule '+value,getAttribute:k=>k.endsWith('field')?'ruleId':'R'});
  const one=span(),two=span();
  const row=(attr,labels)=>({contains:()=>true,querySelectorAll:s=>s==='[data-event-semantic-field]'?attr:
    s===d.ruleId.selector?labels:s===d.scenarioName.selector?[{innerText:'test'}]:[{innerText:'a.jpg · b.json'}]});
  const read=(attr,labels,eventId='a')=>{
    const entries=collectEventFields(row(attr,labels),d);
    const fields={};
    for(const {name,text} of entries) (fields[name]??=[]).push(text);
    const response={eventId:'a',metadata:{ruleId:'R'},scenarioName:'test',snapshotPath:'a.jpg',clipPath:'b.json'};
    return evaluateResponseDerivedDomFieldProjection({...spec,fixtureIdentity:'a',responseBodies:[{records:{records:[response]}}],
      observation:{count:1,visibleCount:1,semanticNodes:[{eventId,fields,fieldOrigins:entries,index:0}]}});
  };
  assert(read([],[one]).pass);
  const actual=read([one],[one]);
  assert(actual.pass);
  assert.deepEqual(actual.fieldEvidence[1].fieldOrigins[0].paths,['semantic','prefixed-text']);
  assert(!read([one],[]).pass);
  assert.throws(()=>read([],[{...one,hidden:true}]));
  assert(!read([one],[two]).pass);
  assert(!read([one,two],[one,two]).pass);
  assert(!read([],[]).pass);
  assert(!read([one],[one],'b').pass);
  const wrong=span('other');
  assert(!read([wrong],[wrong]).pass);
  assert.throws(()=>read([],[{...one,isConnected:false}]));
});
