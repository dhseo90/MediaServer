// 파일 용도: 선택과 다른 파일, 늦은 미디어 이벤트와 검증되지 않은 위치를 성공에서 배제한다.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { verifyProductShutdown } from './product_shutdown.mjs';
import { observeExpiry, observeSeekBody } from './search_detail_browser.mjs';
import { attachVideo, hitQuery, resolveTarget } from '../../frontend/src/search-playback.ts';

const prefix = '/ops/api/recordings/media/';
const hit = { id: 'observation', channelId: 'one', segmentId: 'source', playbackUrl: prefix + 'event', selectionReason: 'event-priority' };
const answer = { hitId: hit.id, playable: true, playbackUrl: prefix + 'source', seekAvailable: true, targetSeconds: 2, frameDurationSeconds: 1/32 };
const target = { url: answer.playbackUrl, original: true, seconds: 2, tolerance: 1/32 };

test('원래 조건을 바꾸지 않고 구조화 snapshot과 장면 채널을 구분한다', () => {
  const batch = { params: new URLSearchParams('snapshotId=a&track=b') };
  assert.equal(hitQuery(batch, hit, false).toString(), 'snapshotId=a&track=b&hitId=observation');
  assert.equal(hitQuery(batch, hit, true).toString(), 'channelId=one&hitId=observation');
  assert.equal(batch.params.toString(), 'snapshotId=a&track=b');
});

test('이벤트 우선, 원본 대체, 명시한 원본, 장면 원본을 구별한다', () => {
  const event = { ...answer, playbackUrl: hit.playbackUrl };
  assert.deepEqual(resolveTarget(hit, false, true, answer), target);
  assert.deepEqual(resolveTarget(hit, false, false, answer), target);
  assert.equal(resolveTarget(hit, false, false, event).original, false);
  assert.throws(() => resolveTarget(hit, false, true, event));
  assert.equal(resolveTarget(hit, true, true, event).original, true);
  assert.throws(() => resolveTarget(hit, true, true, answer));
  assert.equal(resolveTarget(hit, false, true, { ...answer, playable: false }), null);
  assert.equal(resolveTarget(hit, false, true, { ...answer, seekAvailable: false }).seconds, null);
  assert.throws(() => resolveTarget(hit, true, true, { ...event, seekAvailable: false }));
});

test('다른 결과와 잘못된 주소·시각은 재생 전에 거부한다', () => {
  for (const change of [{ hitId: 'other' }, { targetSeconds: -1 }, { targetSeconds: Infinity },
    { frameDurationSeconds: 0 }, { frameDurationSeconds: null }, { seekAvailable: 1 }]) {
    assert.throws(() => resolveTarget(hit, false, true, { ...answer, ...change }));
  }
  for (const url of ['//example.invalid/x', prefix + '..', prefix + '.', prefix + 'a/b', prefix + '%2e', prefix + 'a?q']) {
    assert.throws(() => resolveTarget({ ...hit, playbackUrl: url }, true, true, { ...answer, playbackUrl: url }));
  }
});

class Video extends EventTarget {
  readyState = 0; currentTime = 0; duration = 5; seeking = false; paused = false; loads = 0;
  pause() { this.paused = true; }
  removeAttribute(key) { delete this[key]; }
  load() { this.loads++; }
  emit(type) { this.dispatchEvent(new Event(type)); }
}

test('실제 이동과 데이터가 모두 필요하며 반환 뒤 늦은 이벤트는 무시한다', () => {
  const v = new Video(), phases = [];
  const close = attachVideo(v, target, phase => phases.push(phase));
  v.emit('seeked'); v.emit('loadedmetadata');
  assert.equal(v.currentTime, 2);
  v.readyState = 2; v.emit('loadeddata');
  assert.deepEqual(phases, []);
  v.seeking = true; v.emit('seeked');
  assert.deepEqual(phases, []);
  v.seeking = false; v.currentTime += 1/32; v.emit('canplay');
  assert.deepEqual(phases, ['exact']);
  v.emit('error');
  close(); v.emit('error'); v.emit('seeked');
  assert.deepEqual(phases, ['exact', 'failed']);
  assert(v.paused && !v.src && v.loads === 2);
});

test('파일 시작, 첫 프레임, 범위 밖과 한 프레임 초과를 구분한다', () => {
  for (const [seconds, actual, expected] of [[null, 0, 'start'], [0, 0, 'exact'], [5, 5, 'failed'], [2, 2.04, 'failed']]) {
    const v = new Video(), phases = [];
    const close = attachVideo(v, { ...target, seconds }, phase => phases.push(phase));
    v.emit('loadedmetadata'); v.currentTime = actual; v.readyState = 2;
    v.emit('seeked'); v.emit('loadeddata');
    assert.deepEqual(phases, [expected]);
    close();
  }
});

const seekUrl = 'http://127.0.0.1:1/ops/api/recordings/search/seek?snapshotId=fixture&hitId=observation&originalOnly=1';
const expiryBytes = Buffer.from('{"error":"search-snapshot-expired"}\n');

function expiryFixture({terminal='requestfinished', afterHeaders=false, body=async()=>expiryBytes, url=seekUrl}={}) {
  const page = new EventEmitter();
  const request = {method:()=> 'GET'};
  page.waitForResponse = async predicate => {
    const response = {url:()=>url, status:()=>410, request:()=>request, body};
    assert(predicate(response));
    if (terminal && afterHeaders) setImmediate(()=>page.emit(terminal,request));
    else if (terminal) page.emit(terminal,request);
    return response;
  };
  const stages = [];
  const record = (stage,fields) => stages.push({stage,...fields});
  const run = () => observeExpiry(page,seekUrl,async()=>{
    page.emit('requestfinished',{method:request.method});
    record('dom',{state:'expired'});
    record('returned',{removed:true,paused:true,noSource:true});
    return 'page';
  },async()=>{
    record('requery',{state:'observed'});
    record('logout',{status:401});
    return 'recovery';
  },record,20);
  return {page,stages,run};
}

test('동일 410 응답의 수신 바이트와 만료 의미를 확인한 뒤 복구까지 판정한다', {timeout:1000}, async () => {
  for (const afterHeaders of [false,true]) {
    const {page,stages,run} = expiryFixture({afterHeaders});
    const [response,ui,recovery] = await run();
    assert.deepEqual({status:response.status,request:response.request,error:response.error},
      {status:410,request:seekUrl,error:'search-snapshot-expired'});
    assert.equal(ui,'page');
    assert.equal(recovery,'recovery');
    const body = stages.find(({stage})=>stage==='body');
    assert.equal(body.state,'received');
    assert.equal(body.transport,'finished');
    assert.deepEqual(Buffer.from(body.base64,'base64'),expiryBytes);
    assert.equal(body.bodySha256,response.bodySha256);
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('종료가 없거나 본문 판독이 멈춘 410에서 독립 관측을 보존하고 실패한다', {timeout:1000}, async () => {
  for (const terminal of [null,'requestfinished']) {
    let bodyReads = 0;
    const {page,stages,run} = expiryFixture({terminal,body:()=>{ bodyReads++; return new Promise(()=>{}); }});
    await assert.rejects(run(),/response body: incomplete/);
    assert.equal(bodyReads,terminal ? 1 : 0);
    const names = stages.map(({stage})=>stage);
    assert(names.indexOf('dom') < names.indexOf('body'));
    assert(names.indexOf('returned') < names.indexOf('body'));
    assert.deepEqual(names.slice(-2),['requery','logout']);
    assert.deepEqual(stages.find(({stage})=>stage==='body'),
      {stage:'body',state:'incomplete',transport:terminal ? 'finished' : 'pending'});
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('만료 화면과 응답 종료가 모두 없을 때에도 재조회와 로그아웃을 시도한다', {timeout:1000},async()=>{
  const {page}=expiryFixture({terminal:null});
  const records=[];
  await assert.rejects(observeExpiry(page,seekUrl,async()=>new Promise(()=>{}),async()=>{
    records.push('requery','logout');
  },stage=>records.push(stage),20),error=>error instanceof AggregateError &&
    error.errors.length===2 && /response body: incomplete/.test(error.errors[0].message) &&
    /page: incomplete/.test(error.errors[1].message));
  assert.deepEqual(records.slice(-2),['requery','logout']);
  assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
});

test('같은 410의 다른 의미, 잘못된 본문과 요청, 전송 실패를 다시 거부한다', {timeout:1000}, async () => {
  for (const [change,expected,state] of [
    [{body:async()=>Buffer.from('{"error":"search-hit-unavailable"}')},/search-snapshot-expired/,'received'],
    [{body:async()=>Buffer.from('{"error":')},SyntaxError,'received'],
    [{url:seekUrl.replace('hitId=observation','hitId=other')},/hitId=observation/,undefined],
    [{terminal:'requestfailed'},/response body: request-failed/,'request-failed'],
    [{body:async()=>{ throw Error('body unavailable'); }},/response body: read-failed/,'read-failed'],
  ]) {
    const {page,stages,run} = expiryFixture(change);
    await assert.rejects(run(),expected);
    assert.deepEqual(stages.slice(-2).map(({stage})=>stage),['requery','logout']);
    assert.equal(stages.find(({stage})=>stage==='body')?.state,state);
    assert.equal(page.listenerCount('requestfinished')+page.listenerCount('requestfailed'),0);
  }
});

test('첫 신호의 기한과 실제 종료를 함께 판정한다', () => {
  const result = {
    status:'PASS', serverExit:{exitCode:0, signalCode:null, stopError:null},
    shutdown:{truncated:false, events:[{signal:15, ns:100}, {signal:15, ns:200},
      {stage:'storage-finish', edge:'end', ns:5_000_000_099}]},
  };
  verifyProductShutdown(result);
  for (const serverExit of [{exitCode:1}, {exitCode:null}, {signalCode:'SIGKILL'}, {stopError:'forced-termination'}]) {
    assert.throws(() => verifyProductShutdown({...result, serverExit:{...result.serverExit,...serverExit}}));
  }
  assert.throws(() => verifyProductShutdown({...result,status:'FAIL'}));
  assert.throws(() => verifyProductShutdown({...result,shutdown:{...result.shutdown,truncated:true}}));
  result.shutdown.events[2].ns++;
  assert.throws(() => verifyProductShutdown(result));
  result.shutdown.events.pop();
  assert.throws(() => verifyProductShutdown(result));
});

test('a single seek response is consumed without replacing the reply or refetching',async()=>{
  const url='http://localhost/seek?snapshot=1';
  const bodies=[],calls=[];
  const original=async input=>{
    const href=new URL(input,url).href;
    calls.push(href);
    return {url:href,status:410,clone:()=>({arrayBuffer:async()=>bodies.push(href)})};
  };
  const {runInNewContext}=await import('node:vm');
  const window={fetch:original,location:{href:url}};
  const restore=runInNewContext('('+observeSeekBody.toString()+')(url)',{window,url,URL});
  try{
    assert.equal((await window.fetch('/seek?snapshot=1')).url,url);
    await window.fetch('/seek?snapshot=2');
    await window.fetch(url,{method:'POST'});
    assert.deepEqual(bodies,[url]);
    assert.equal(calls.length,3);
  }finally{restore();}
  assert.equal(window.fetch,original);
});
