// 파일 용도: 브라우저·제품 기동 없이 응답 수명, 채널 라우팅과 실제 증거 판독기 경계를 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {registeredResponseAudit,observeErrorResponseConsumption} from '../../scripts/internal/v390_ui_native_adapter.mjs';

function observe(status=200,type='application/json',body=async()=>Buffer.from('{}'),method='GET'){
  const audit=registeredResponseAudit(['passwordHash']);
  const request={},row={method,status};
  audit.observe(request,{headers:()=>({'content-type':type}),body},row);
  return {audit,row,end:(state='finished')=>audit.terminal(request,state)};
}

test('필수 본문은 요청 종료 뒤 한 번 판독하고 거부 응답도 동일하게 검사한다',async()=>{
  for(const status of [200,400,401,403,500]){
    let reads=0;
    const {audit,row,end}=observe(status,'application/problem+json; charset=utf-8',async()=>{
      reads++;return Buffer.from('{"error":"absent"}');
    });
    assert.equal(reads,0);
    assert(!audit.ready());
    assert.throws(()=>audit.verify());
    await Promise.all([end(),end()]);
    assert.equal(reads,1);
    assert(audit.ready());
    audit.verify();
    assert.equal(row.state,'inspected');
    audit.close();
    audit.verify();
    for(const body of ['', '{"nested":{"passwordHash":"x"}}','invalid',Buffer.from([255]),null]){
      const bad=observe(status,'application/json',async()=>Buffer.from(body));
      await bad.end();
      assert.throws(()=>bad.audit.verify());
    }
  }
});

test('전송 실패, 미완료, 페이지 종료와 지연 판독을 구분한다',async()=>{
  const cancelled=observe(403);
  await cancelled.end('failed');
  assert.equal(cancelled.row.state,'cancelled');
  assert.throws(()=>cancelled.audit.verify());
  const waiting=observe();
  waiting.audit.close();
  assert.equal(waiting.row.terminal,'page-closed');
  assert.throws(()=>waiting.audit.verify());
  let release;
  const pending=observe(401,'application/json',()=>new Promise(resolve=>{release=resolve;}));
  const reading=pending.end();
  assert.equal(pending.row.state,'reading');
  assert(!pending.audit.ready());
  pending.audit.close();
  release(Buffer.from('{}'));
  await reading;
  assert.equal(pending.row.state,'unavailable');
  assert.throws(()=>pending.audit.verify());
  const unknown=observe(403,'text/plain');
  await unknown.end();
  assert.throws(()=>unknown.audit.verify());
});

test('본문 없는 상태, 리디렉션과 스트리밍의 본문을 대기하지 않는다',async()=>{
  for(const [status,method,state] of [[200,'HEAD','bodyless'],[204,'GET','bodyless'],[304,'GET','bodyless'],
    [302,'GET','redirect'],[307,'GET','redirect'],[200,'GET','stream']]){
    let reads=0;
    const o=observe(status,state==='stream'?'text/event-stream':'application/json',()=>{reads++;},method);
    assert(o.audit.ready());
    if(state!=='stream')await o.end();
    assert.equal(reads,0);
    assert.equal(o.row.state,state);
    o.audit.verify();
    o.audit.close();
  }
});

test('같은 출처 오류 응답의 복사본만 소비하고 실제 fetch 반환값을 유지한다',async()=>{
  const origin='https://example.invalid';
  for(const [url,status,expected] of [[origin,401,1],[origin,403,1],[origin,200,0],['https://other.invalid',401,0]]){
    let copies=0,requests=0;
    const res={status,url,headers:{get:()=> 'application/json'},clone:()=>({arrayBuffer:async()=>{copies++;}})};
    const original=Promise.resolve(res);
    const window={fetch:()=>{requests++;return original;}};
    vm.runInNewContext('('+observeErrorResponseConsumption.toString()+')()',{window,location:{origin},URL});
    assert.equal(window.fetch(),original);
    await original;
    assert.equal(copies,expected);
    assert.equal(requests,1);
  }
});

const source=name=>fs.readFileSync(new URL('../../src/ingress/'+name,import.meta.url),'utf8');
function section(text,start,stop){
  const i=text.indexOf(start),j=text.indexOf(stop,i+start.length);
  assert(i>=0 && j>i);
  return text.slice(i,j);
}

test('동일 문서 전환은 이전 요청을 무효화하며 없는 채널과 미인증 범위를 거부한다',async()=>{
  const ui=source('product_ui_ops_sources_script.cpp');
  const noop=()=>{},location={pathname:'/ops/channels',search:'?x=1',hash:'#channel=a'};
  let resets=0;
  const opened=[],errors=[],changes=[],deferred=[];
  const context=vm.createContext({
    location,history:{pushState:(_a,_b,url)=>changes.push(url)},hashParams:()=>new URLSearchParams(location.hash.slice(1)),
    selectPair:()=>{resets++;},channelForm:{reset:noop,elements:{}},setSelectOptions:noop,setOpsDetailPanelOpen:noop,
    channelPanel:{},renderChannels:noop,reportRefreshError:assert.fail,refreshGeneration:0,saving:false,
    applySourceWriteAccessUi:noop,renderOpsAuditTrail:noop,setStatus:(message,failed)=>{if(failed)errors.push(message);},
    refreshDiagnostics:noop,findSource:id=>['a','b'].includes(id),openChannel:id=>opened.push(id),
    requestJson:route=>new Promise(resolve=>deferred.push({route,resolve})),
  });
  vm.runInContext([section(ui,'function restoreChannelRoute()', "window.addEventListener('hashchange'"),
    section(ui,'function setChannelRoute(', 'function openChannel('),
    section(ui,'async function loadAll()', "channelForm.addEventListener('submit'")].join('\n'),context);
  const route=hash=>{location.hash=hash;context.restoreChannelRoute();return deferred.splice(0);};
  const complete=async(batch,principal={})=>{
    assert.equal(batch.length,3);
    for(const {resolve,route} of batch)resolve(route==='/auth/whoami'?principal:{sources:[],views:[]});
    await new Promise(resolve=>setImmediate(resolve));
  };
  const old=route('#channel=a');
  await complete(route('#channel=b'));
  await complete(old);
  assert.deepEqual(opened,['b']);
  for(const hash of ['#channel=missing','#channel=a&channel=b'])await complete(route(hash));
  await complete(route('#channel=a'),null);
  assert.equal(errors.length,3);
  assert.deepEqual(opened,['b']);
  assert.equal(resets,5);
  context.setChannelRoute('a');
  assert.equal(changes.length,0);
  context.setChannelRoute('b');
  context.setChannelRoute('');
  assert.deepEqual(changes,['/ops/channels?x=1#channel=b','/ops/channels?x=1']);
});

test('저장기의 문자열과 중첩 참조, 타 사건·중복 키·미기록 표식을 실제 파서로 구분한다',()=>{
  const ops=source('webrtc_http_server_ops_incidents.cpp');
  const reader=section(source('event_storage_application_service.cpp'),
    'std::string ReadEventEvidenceReferenceForApplication(', 'void DispatchEventRecordsForApplication(');
  assert(!ops.includes('"domain/strict_json.h"'));
  const code=section(ops,'std::string OpsV300NestedRefPath(', '// WEBRTC_HTTP_SERVER_LOGICAL_ORIGIN 30864');
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ops-ref-'));
  try{
    const records=[
      ['{"snapshotPath":"a.jpg","metadata":{"path":"no"}}','snapshotPath','a.jpg'],
      ['{"metadata":{"path":"no"},"snapshotPath":{"path":"ok"}}','snapshotPath','ok'],
      ['{"eventId":"a","metadata":{"vlmEvidenceRefs":{"eventFrame":{"eventId":"a","path":"yes"}}}}','snapshotPath','yes'],
      ['{"metadata":{"vlmEvidenceRefs":{"temporalContext":{"available":true,"frameBundleManifest":"frames.json"}}}}','frameBundleManifest','frames.json'],
      ['{"vlmEvidenceRefs":{"bboxCrop":{"path":"crop.jpg"}}}','bboxCrop','crop.jpg'],
      ['{"clipPath":"ok.json"}','clipPath','ok.json'],
      ['{"eventId":"a","clipPath":{"eventId":"a","available":true,"path":"q/manifest.json"}}','clipPath','q/manifest.json'],
      ['{"eventId":"a","vlmEvidenceRefs":{"temporalContext":{"eventId":"b","frameBundleManifest":"wrong"}}}','frameBundleManifest',''],
      ['{"clipPath":{"available":"true","path":"wrong"}}','clipPath',''],
      ['{"snapshotPath":"","vlmEvidenceRefs":{"eventFrame":{"path":"v.jpg"}}}','snapshotPath','v.jpg'],
      ['{"eventId":"a","metadata":{"eventId":"b","vlmEvidenceRefs":{"eventFrame":"wrong"}}}','snapshotPath',''],
      ['{"snapshotPath":{"path":"x\\u0000.jpg"}}','snapshotPath',''],
      ['{"snapshotPath":{"path":"x","path":"y"}}','snapshotPath',''],
      ['{"snapshotPath":"x"} trailing','snapshotPath',''],
      ...['{"metadata":{"snapshotPath":"wrong"}}','{"snapshotPath":{"available":false,"path":"x"}}',
        '{"snapshotPath":{"path":3}}','{"snapshotPath":"x","snapshotPath":"y"}','{"snapshotPath":"x.snapshot.json"}',
        '{"snapshotPath":{"path":"x","eventId":"b"},"eventId":"a"}','{"snapshotPath":"bad\\u0000name"}',
        '{"snapshotPath":null,"metadata":{"vlmEvidenceRefs":{"eventFrame":{"path":"x"}}}}','{'].map(s=>[s,'snapshotPath',''])
    ];
    const calls=records.map(([s,k,v])=>'assert(OpsV300EvidenceRefPath(R"json('+s+')json","'+k+'")=="'+v+'");').join('\n');
    const program='#include "ingress/event_storage_application_service.h"\n#include "domain/strict_json.h"\n#include <cassert>\n#include <filesystem>\nusing namespace ingress;\n'+
      'namespace ingress {\n'+reader+'}\nstd::string Trim(std::string s){return s;}\n'+code+'\nint main(){\n'+calls+'\n}';
    const exe=path.join(temp,'probe');
    execFileSync('c++',['-std=c++17','-Iinclude','src/domain/strict_json.cpp','-x','c++','-','-o',exe],{input:program});
    execFileSync(exe,[],{cwd:temp});
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
});
