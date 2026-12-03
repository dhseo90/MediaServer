// 파일 용도: 선택과 다른 파일, 늦은 미디어 이벤트와 검증되지 않은 위치를 성공에서 배제한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyProductShutdown } from './product_shutdown.mjs';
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
