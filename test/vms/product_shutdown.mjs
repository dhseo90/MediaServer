// 파일 용도: 실제 제품 종료 코드와 저장 마감 시각을 같은 실행의 최초 신호에 대조한다.
import assert from 'node:assert/strict';

// 최초 신호와 같은 실행의 저장 마감까지 대조한다. 외부 감독기의 대기 시간은 제품 기한을 바꾸지 않는다.
export function verifyProductShutdown(cleanup) {
  assert.equal(cleanup.status, 'PASS');
  assert.deepEqual(cleanup.serverExit, {exitCode:0, signalCode:null, stopError:null});
  const {events, truncated} = cleanup.shutdown;
  assert.equal(truncated, false);
  const first = events.find(row => row.signal);
  const end = events.filter(row => row.stage === 'storage-finish' && row.edge === 'end');
  assert.equal(first?.signal, 15);
  assert.equal(end.length, 1);
  assert(Number.isSafeInteger(first.ns) && Number.isSafeInteger(end[0].ns));
  const elapsed = end[0].ns - first.ns;
  assert(elapsed >= 0 && elapsed < 5_000_000_000, 'storage finish exceeded the shared stop deadline');
}
