// 파일 용도: 보존된 HTTP 입력의 개별 수명 구간과 공급자 측 반환을 교차 판독한다.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const hash = data => createHash('sha256').update(data).digest('hex');

export function intervals(events, generation, pid) {
  const live = new Map(), complete = [], urls = new Set();
  assert(generation && Number.isSafeInteger(pid) && pid > 0);
  for (const e of events) {
    assert.equal(e.generation, generation);
    assert.equal(e.pid, pid);
    assert(e.name);
    // 주소 없는 동명 구간이 겹치면 이후의 종료를 어느 쪽에도 배정할 수 없다.
    const key = e.address ? 'address:'+e.address : 'label:'+e.name;
    if (e.op === 'start') {
      assert(!live.has(key) && e.url && !urls.has(e.url), 'ambiguous or duplicated start');
      for (const other of live.values()) {
        if (other.name === e.name) assert(other.address && e.address, 'ambiguous lifetime');
      }
      urls.add(e.url);
      live.set(key, {name:e.name, address:e.address, url:e.url, bytes:0,
        lines:{start:e.line}, phase:'read'});
      continue;
    }
    const x = live.get(key);
    assert(x && x.name === e.name && (!e.url || x.url === e.url), 'unowned lifecycle marker');
    assert.equal(e.op, x.phase);
    if (e.op === 'read') {
      assert(Number.isSafeInteger(e.bytes) && e.bytes >= 0);
      x.bytes += e.bytes;
      if (e.bytes) continue;
    }
    x.lines[e.op] = e.line;
    x.phase = {read:'eos',eos:'unlock',unlock:'stop',stop:'dispose',dispose:'finalize'}[e.op];
    if (e.op === 'finalize') {
      live.delete(key);
      complete.push(x);
    }
  }
  assert(live.size === 0 && complete.length, 'incomplete lifetime');
  return complete;
}

function parse(log,generation) {
  const events = [];
  for (const [i,line] of log.split('\n').entries()) {
    const m = /gst_soup_http_src_(start|read_buffer|create|unlock|stop|dispose|finalize):<([^>]+)> (.*)$/.exec(line);
    if (!m) continue;
    const [,method,name,msg] = m;
    if (method === 'create' && !msg.endsWith(' eos')) continue;
    if (method === 'read_buffer' && !msg.startsWith('Read ')) continue;
    // GST_DEBUG의 PID 뒤 열은 thread이고 객체 주소가 아니다.
    const pid = Number(/^\d+:\d+:\d+\.\d+\s+(\d+)\s+\S+\s+DEBUG\s+souphttpsrc\s+/.exec(line)?.[1]);
    const op = ({read_buffer:'read',create:'eos'})[method] || method;
    const url = /^start\("([^"]+)"\)$/.exec(msg)?.[1];
    const bytes = Number(/^Read (\d+) bytes from http input$/.exec(msg)?.[1]);
    if (!['start','read','eos'].includes(op)) assert([op,op+'()'].includes(msg),msg);
    events.push({generation,pid,name,op,url,bytes,line:i+1});
  }
  return events;
}

// 두 파일은 같은 실행의 봉인된 원본 지문으로 지정해야 한다.
export function replay(log,timeline,seal,{mac,count,size}) {
  assert.deepEqual({log:hash(log),timeline:hash(timeline)},seal);
  const generation = hash(JSON.stringify(seal));
  const rows = timeline.trim().split('\n').map(line=>JSON.parse(line));
  const select = event => rows.filter(e=>e.event===event);
  const only = event => {const matches=select(event);assert.equal(matches.length,1);return matches[0];};
  const pid = only(mac?'ready':'start').pid;
  const port = only('provider').port;
  assert(Number.isSafeInteger(port) && port>0 && port<=65535);
  assert.equal(only('returned')[mac?'rc':'code'],0);
  const objects = intervals(parse(log,generation),generation,pid);
  assert.equal(objects.length,count);
  assert.equal(select('GET').length,count);
  assert.equal(select('sent').length,count);
  assert.equal(select('provider-return').length,count);
  const completions=select(mac?'consumed':'complete');
  assert.equal(completions.length,count);
  let previous=only('provider').t;
  for (const [i,object] of objects.entries()) {
    const key='cycle'+i;
    assert.equal(object.url,'http://'+(mac?'localhost':'127.0.0.1')+':'+port+'/'+key+'/sample_h264.mp4');
    assert.equal(object.bytes,size);
    if(i)assert(objects[i-1].lines.finalize<object.lines.start);
    const get=select('GET')[i], sent=select('sent')[i];
    for(const r of [get,sent])assert.deepEqual([r.key,r.first,r.last],[key,0,size-1]);
    assert.equal(sent.bytes,size);
    const done=completions[i];
    assert.equal(done.reads,1);
    if(mac)assert.equal(done.label,key);
    const idle=rows.filter(r=>mac ? r.event==='return' && r.status==='idle' && r.label===key :
      r.event==='idle' && r.state==='idle' && r.label==='return'+i);
    assert.equal(idle.length,1);
    const end=select('provider-return')[i];
    assert(end.key===key && end.pending===0);
    assert(previous<get.t && get.t<=sent.t && sent.t<done.t && done.t<idle[0].t && idle[0].t<=end.t);
    previous=end.t;
  }
  assert(previous<only('returned').t);
  return {generation,pid,seal,identity:'exclusive-start-to-finalize',objects};
}
