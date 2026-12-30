// 파일 용도: 실제 시청 전에 종료 표시, 후보 일괄 거부와 선택 경로의 귀속 반례를 검사한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {readShutdownTrace} from '../../scripts/internal/v390_acceptance_ui_environment.mjs';
import {confirmedPair, incomingEndpoints, roleContext, serverPair} from './live_browser.mjs';

test('live logout consumes only the new viewer session and search can reuse the saved session', async t => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'live-role-'));
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  const runtime={httpBase:'http://127.0.0.1:1',roleStateMapPath:path.join(dir,'roles.json'),auth:{usernames:{viewer:'reader'}}};
  fs.writeFileSync(runtime.roleStateMapPath,JSON.stringify({roles:{viewer:'saved'}}));
  const active=new Set(['saved']);
  const browser={newContext:async options=>{
    let session=options.storageState;
    return {on(){},close(){},logout(){active.delete(session);},request:{
      async post(url,request) {
        assert.equal(session,undefined);
        assert.equal(url,runtime.httpBase+'/login');
        assert.equal(request.form.username,'reader');
        session='fresh';
        active.add(session);
        return {status:()=>302};
      },
      async get() {
        assert(active.has(session));
        return {status:()=>200,json:async()=>({authenticated:true,role:'viewer',username:'reader'})};
      },
    }};
  }};
  const isolate=async()=>[];
  const live=await roleContext(browser,runtime,'viewer',isolate,'fixture');
  live.context.logout();
  assert.deepEqual([...active],['saved']);
  const search=await roleContext(browser,runtime,'viewer',isolate);
  await search.context.close();
});

const host = 'candidate:1 1 UDP 2013266431 127.0.0.1 53000 typ host';
const item = (candidate, sdpMLineIndex = 0) => ({candidate, sdpMLineIndex});
const endpoint = {address:'127.0.0.1', port:53000, protocol:'udp'};

test('shutdown evidence retains only owned signal and known phases, including unfinished work', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'live-stop-'));
  t.after(() => fs.rmSync(dir,{recursive:true}));
  const file = path.join(dir,'server.log');
  const signal = '[shutdown-signal] {"ns":1,"signal":15,"pid":27}';
  const phase = '[shutdown] {"ns":2,"stage":"http-stop","edge":"begin","id":3,"value":0,"extra":"private"}';
  fs.writeFileSync(file, [phase,signal,phase,''].join('\n'));
  const events = [{ns:1,signal:15},{ns:2,stage:'http-stop',edge:'begin',id:3,value:0}];
  assert.deepEqual(readShutdownTrace(file,27),{events,truncated:false});
  assert.deepEqual(readShutdownTrace(file,28),{events:[],truncated:true});
  fs.appendFileSync(file,phase.replace('http-stop','private') + '\n[shutdown-loss] cap\n[shutdown] {');
  assert.deepEqual(readShutdownTrace(file,27),{events,truncated:true});
});

// 종료 신호가 인덱스 갱신·검색 중 도착하면 진행 중인 구간의 끝만 남을 수도 있다.
test('owned shutdown distinguishes concurrent search phases from data loss',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'live-search-stop-'));
  t.after(()=>fs.rmSync(dir,{recursive:true}));
  const file=path.join(dir,'server.log');
  const signal='[shutdown-signal] {"ns":1,"signal":15,"pid":27}';
  const phases=['index-rebuild','visual-search','image-session-run','text-session-run',
    'Capture','RetentionRebase','BuildOwned','ApplyDelta','PlaybackCandidates','PlaybackDocuments',
    'PlaybackBuildOwned','SourceCurrentness','Refresh','WithPlayback','SnapshotBegin','CurrentnessJson'];
  const wanted=phases.map((stage,i)=>({ns:i+2,stage,edge:'end',id:100+i,value:0}));
  wanted.push({ns:99,stage:'storage-finish',edge:'end',id:40,value:0});
  const lines=wanted.map(entry=>'[shutdown] '+JSON.stringify({...entry,extra:'not retained'}));
  fs.writeFileSync(file,[signal,...lines,''].join('\n'));
  assert.deepEqual(readShutdownTrace(file,27),{events:[{ns:1,signal:15},...wanted],truncated:false});
  for(const invalid of [lines[0].replace('index-rebuild','index-rebuilt'),lines[0].replace('end','bogus'),
                       '[shutdown-loss] write',lines[0].slice(0,-1)]){
    fs.writeFileSync(file,[signal,...lines,invalid,''].join('\n'));
    assert.equal(readShutdownTrace(file,27).truncated,true);
  }
});

test('empty polls and per-media completion preserve surrounding candidates', () => {
  const tcp = 'candidate:2 1 TCP 100 127.0.0.1 9 typ host tcptype active';
  const batch = [item(host), item(''), item(tcp,1), item('',1)];
  const original = JSON.stringify(batch);
  assert.deepEqual(incomingEndpoints([],2), []);
  assert.deepEqual(incomingEndpoints([item('')],1), [null]);
  assert.deepEqual(incomingEndpoints(batch,2), [endpoint,null,{...endpoint,port:9,protocol:'tcp'},null]);
  assert.equal(JSON.stringify(batch), original);
});

test('one invalid entry rejects the batch and identifies the item without echoing it', () => {
  for (const bad of [null, {}, item(null), item(' '), item(host + '\r\n'), item('',-1), item('',2),
    item('',0.5), item(host.replace('53000','65536')), item(host.replace('127.0.0.1','192.0.2.1')),
    item(host + ' raddr 192.0.2.1 rport 9'), item(host + ' raddr')]) {
    assert.throws(() => incomingEndpoints([item(host),bad,item('')],2),
      error => error.message.startsWith('item 1 ') && !error.message.includes('192.0.2.1'));
  }
});

const key = 'a'.repeat(64);
const line = '[webrtc-test-selected-pair] ufrag_sha256=' + key +
  ' local=127.0.0.1:53000 remote=127.0.0.1:54000 protocol=udp\n';
const pair = {state:'succeeded',decoded:2,received:500,local:'127.0.0.1',localPort:54000,
  remoteType:'prflx',protocol:'udp',remoteProtocol:'udp'};

test('only a complete, unambiguous server observation from this ICE generation qualifies', () => {
  assert.equal(serverPair(line,'b'.repeat(64)), null);
  assert.equal(serverPair(line.trimEnd(),key), null);
  assert.deepEqual(serverPair(line + line,key), serverPair(line,key));
  assert.throws(() => serverPair(line + line.replace('54000','54001'),key));
  assert.throws(() => serverPair(line.replace('127.0.0.1','192.0.2.1'),key));
  assert.throws(() => serverPair(line + '[webrtc-test-selected-pair] invalid\n',key));
});

test('a private prflx address requires the reverse server pair and advertised endpoint', () => {
  const server = serverPair(line,key);
  const confirm = changes => confirmedPair({...pair,...changes},server,[endpoint]);
  assert.equal(confirm({remote:'127.0.0.1',remotePort:53000}).remoteAddressWithheld,false);
  assert.equal(confirm({remote:null,remotePort:0}).remoteAddressWithheld,true);
  assert.equal(confirm({}).server.localPort,53000);
  assert.equal(confirmedPair(pair,null,[endpoint]),null);
  assert.equal(confirmedPair(pair,server,[]),null);
  for (const change of [{remoteType:'host'},{received:0},{decoded:0},{state:'failed'}]) {
    assert.equal(confirm(change),null);
  }
  for (const change of [{remote:'192.0.2.1'},{remotePort:54000},{localPort:53000},{remoteProtocol:'tcp'}]) {
    assert.throws(() => confirm(change));
  }
});
