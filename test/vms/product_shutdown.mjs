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

// 승인된 실제 라이브 묶음의 종료 관측이다. 빈 표본은 저장 동작의 근거가 되지 않는다.
export function verifyEventDrain(proof,shutdown,invocationId,cases) {
  const accepted=[],stored=[];
  assert(proof.pid>1 && shutdown.truncated===false);
  const finish=shutdown.events.find(row=>row.stage==='storage-finish' && row.edge==='end');
  const signal=shutdown.events.find(row=>row.signal===15);
  let previous=0,stop=false;
  for(const [i,row] of proof.events.entries()){
    assert(row.sequence===i+1 && Number.isSafeInteger(row.ns) && row.ns>=previous);
    previous=row.ns;
    assert(row.failed===0 && row.dropped===0);
    if(row.edge==='accepted'){
      assert(!stop && /^evt_\d+_\d+$/.test(row.id));
      accepted.push(row.id);
    }else if(row.edge==='stored'){
      assert.equal(row.id,accepted[stored.length]);
      stored.push(row.id);
    }else if(row.edge==='stop'){
      assert(!stop && row.ns>=signal.ns);
      stop=true;
    }else if(row.edge==='returned'){
      assert(stop && row===proof.events.at(-1) && row.ns<=finish.ns && row.queue===0 && row.inFlight===0);
    }else assert(['prepared','publish','published','dequeue'].includes(row.edge));
    assert(row.stopping===stop && row.accepted===accepted.length && row.stored===stored.length);
  }
  assert.equal(proof.events.at(-1)?.edge,'returned');
  assert.deepEqual(stored,accepted);
  // 화면 선택용 행은 제품의 접수 건수가 아니다. 작성한 역할과 실행별 지문이 일치한 행만 분리한다.
  const seeds=new Map();
  if(cases){
    assert.deepEqual(cases.map(c=>c.role),['viewer','admin']);
    for(const {role,boundary} of cases){
      assert.equal(boundary.eventSeeds.length,2);
      for(const [i,row] of boundary.eventSeeds.entries()){
        assert.equal(row.id,'vms-live-'+invocationId+'-'+role+'-'+i);
        seeds.set(row.id,row.sha256);
      }
    }
  }
  const actual=[];
  for(const row of proof.ledger){
    if(seeds.has(row.id)){
      assert.equal(seeds.get(row.id),row.sha256);
      seeds.delete(row.id);
    }else actual.push(row.id);
  }
  assert.equal(seeds.size,0);
  assert.deepEqual(actual,accepted);
  assert(proof.ledger.every(row=>/^[a-f0-9]{64}$/.test(row.sha256)));
  return stored.length;
}
