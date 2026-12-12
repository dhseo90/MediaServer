// 파일 용도: 제품을 실행하지 않고 실제 게시자의 후보 필터와 게시·반환, 격리 설정 실패를 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {publisherPeer,publisherProjection} from './source_effects_browser.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';

const server='stun:127.0.0.1:4242';
const args={sourceId:'owned',port:4242,server};
const local='a=candidate:1 1 UDP 15 127.0.0.1 4321 typ srflx raddr 0.0.0.0 rport 0';
const other='a=candidate:2 1 UDP 13 192.0.2.1 5531 typ host';
function fixture(lines,answer=local,remote='127.0.0.1',options={}) {
  const calls=[],window={__projectPublisherIce:raw=>publisherProjection(raw,new Set(['192.0.2.1']))};
  let samples=0;
  class Peer {
    constructor(config){this.opts=config;}
    getConfiguration(){return this.opts;}
    addTransceiver(){return {setCodecPreferences(){}};}
    createOffer(){return {sdp:['v=0',...lines,''].join('\r\n')};}
    setLocalDescription(value){this.localDescription=value;this.iceGatheringState='complete';}
    setRemoteDescription(){this.connectionState='connected';}
    close(){this.closed=true;}
    getStats(){
      const frame=++samples;
      const ep={protocol:'udp',address:'127.0.0.1',port:4321};
      return new Map([['media',{type:'outbound-rtp',kind:'video',framesEncoded:frame,bytesSent:frame*50,transportId:'t'}],
        ['t',{selectedCandidatePairId:'p'}],['p',{state:'succeeded',localCandidateId:'l',remoteCandidateId:'r'}],
        ['l',ep],['r',{...ep,address:remote}]]);
    }
  }
  const canvas={getContext:()=>({}),captureStream:()=>({getTracks:()=>[],getVideoTracks:()=>[{}]})};
  const go=vm.runInNewContext('('+publisherPeer.toString()+')',{
    window,document:{body:{append(){}},createElement:()=>canvas},
    RTCRtpSender:{getCapabilities:()=>({codecs:[{mimeType:'video/H264'}]})},
    RTCPeerConnection:Peer,setInterval:()=>0,clearInterval(){},setTimeout:f=>f(),AbortSignal,
    fetch:async(url,o)=>{
      calls.push(o.method||'GET');
      if(o.method==='POST'){
        assert(o.body.includes(local)&&!o.body.includes(other)&&!o.body.includes('192.0.2.1'));
        return {status:201,headers:{get:()=>'/whip/publish/session/a'},json:()=>({sessionId:'a',sourceId:options.source||'owned',answer})};
      }
      if(o.method==='DELETE')return {status:options.deleted||200};
      return {status:calls.includes('DELETE')?(options.absent||404):200,ok:true,json:()=>({candidates:[]})};
    }});
  return {go,calls,window};
}
test('only the owned configuration and offered loopback pair can publish and retire once',async()=>{
  const {go,calls,window}=fixture([other,local]);
  const audit=await go(args);
  assert.equal(audit.raw.length,2);assert.equal(audit.offered.length,1);
  assert(audit.progress.frames>audit.first.frames);
  await Promise.all([window.__sourceEffectsPublisherClose(),window.__sourceEffectsPublisherClose()]);
  assert.deepEqual(calls,['POST','GET','GET','DELETE','GET']);
  assert.equal(audit.absent,404);
});
test('reject unowned provider, missing candidates, remote address and mismatched selected pair',async()=>{
  for(const bad of ['', 'stun:192.0.2.1:4242','stun:127.0.0.1:2222']){
    assert.throws(()=>assertLocalIceConfig({hasStun:true,hasTurn:false,peerConnectionConfig:{iceServers:[{urls:bad}]}},args.port));
    await assert.rejects(fixture([local]).go({...args,server:bad}),/provider/);
  }
  for(const lines of [[],[other],[local.replace('0.0.0.0','192.0.2.1')]]){
    const f=fixture(lines);await assert.rejects(f.go(args),/no loopback/);assert.deepEqual(f.calls,[]);
  }
  for(const f of [fixture([local],other),fixture([local],local,'192.0.2.1')]){
    await assert.rejects(f.go(args),/non-loopback|unconfirmed/);
    assert.deepEqual(f.calls.slice(-2),['DELETE','GET']);
  }
});

import fs from 'node:fs';
import {verifyEventPages} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {buildRequestNavigationLifecyclePlan} from '../../scripts/internal/v390_ui_request_navigation_lifecycle.mjs';

test('event pagination calls the predeclared document step exactly once and rejects stale fields',async()=>{
  const byId=JSON.parse(fs.readFileSync('test/fixtures/v390_ui_native_exact_cases.json')).cases;
  const plan=buildRequestNavigationLifecyclePlan(byId.find(c=>c.caseId==='EVT-007'));
  const records=Array.from({length:26},(_,i)=>({eventId:i?'owner-state-'+i:'owner',status:i?'archived':'active'}));
  const run=async(stale,status)=>{
    let checked=false,offset=0,reentered=false;
    const browser={
      waitForNetworkQuiet:async()=>{},waitForSelector:async()=>{},select:async()=>{},
      async navigate(route,options){
        assert(!reentered);reentered=true;
        const [step]=plan.steps;
        assert.equal(plan.steps.length,1);
        assert.equal(route,step.destinationRoute);
        assert.deepEqual(options,{invocationId:step.invocationId,kind:step.kind});
        checked=false;return {status};
      },
      async click(which){
        if(which.endsWith('Archives'))checked=!checked;
        else offset=which.endsWith('Next')?25:0;
      },
      async evaluate(code){
        if(!code.includes('performance.getEntries'))return checked;
        const rows=records.slice(offset,checked?offset+25:1).map(x=>x.eventId);
        return {checked,rows,fields:rows.map(id=>[id,[stale&&reentered?'wrong':'rule']]),filter:'snapshot',
          query:'?evidence=snapshot&offset='+offset+(checked?'&includeArchives=1':''),
          prev:!offset,next:!checked||!!offset};
      }};
    const history=await verifyEventPages(browser,{records:{records}},'history');
    assert(reentered);
    assert.deepEqual(history.map(x=>x.count),[1,25,1,25,1,25]);
  };
  await run(false,200);
  await assert.rejects(run(true,200),/changed/);
  await assert.rejects(run(false,403));
});

test('bind the mapped endpoint to a unique owned host and never advertise the host or base',async()=>{
  const host=other.replace('5531','4321');
  const mapped=local.replace('0.0.0.0','192.0.2.1').replace('rport 0','rport 4321');
  const ok=fixture([host,mapped]);
  const report=await ok.go(args);
  assert.equal(report.offered.length,1);
  assert.equal(report.offered[0].related,'0.0.0.0');
  await ok.window.__sourceEffectsPublisherClose();
  for(const lines of [[other,mapped],[host,host,mapped],[host,mapped.replace('rport 4321','rport 4444')],
    [host,mapped+' raddr 192.0.2.1'],[host,mapped].map(x=>x.replace('192.0.2.1','192.0.2.8'))]){
    const bad=fixture(lines);
    await assert.rejects(bad.go(args));assert.deepEqual(bad.calls,[]);
  }
});
test('do not retire another owner and preserve the first failure through a compound cleanup failure',async()=>{
  const foreign=fixture([local],local,undefined,{source:'other'});
  await assert.rejects(foreign.go(args),/ownership/);assert.deepEqual(foreign.calls,['POST']);
  for(const failure of [{deleted:500},{absent:200}]){
    const f=fixture([local],other,undefined,failure);
    await assert.rejects(f.go(args),/non-loopback/);
    assert.match(f.window.__publisherAudit.firstFailure,/non-loopback/);
    assert(f.window.__publisherAudit.cleanupFailure);
    assert.equal(f.calls.filter(m=>m==='DELETE').length,1);
  }
});
