// 파일 용도: 제품을 실행하지 않고 실제 게시자의 후보 필터와 게시·반환, 격리 설정 실패를 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {publisherPeer,publisherBindings,publisherProjection,inspectPlaybackResponse,readyPublisher} from './source_effects_browser.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';

const server='stun:127.0.0.1:4242';
const args={sourceId:'owned',port:4242,server};
const local='a=candidate:1 1 UDP 15 127.0.0.1 4321 typ srflx raddr 0.0.0.0 rport 0';
const other='a=candidate:2 1 UDP 13 192.0.2.1 5531 typ host';
function fixture(lines,answer=local,remote='127.0.0.1',options={}) {
  const calls=[],window={__projectPublisherIce:raw=>publisherProjection(raw,new Set(['192.0.2.1']))};
  let samples=0;
  const track=kind=>({kind,enabled:true,readyState:'live',stop(){this.readyState='ended';}});
  const signal=(dir,candidates)=>['v=0','a=group:BUNDLE 0 1','m=video 9 UDP/TLS/RTP/SAVPF 96',
    'a=mid:0','a=ice-options:trickle','a='+dir,'a=rtpmap:96 H264/90000',...candidates,'m=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=mid:1','a='+dir,'a=rtpmap:111 opus/48000/2',''].join('\r\n');
  class Audio {
    state=options.audioState||'running';
    get currentTime(){return samples/10;}
    createMediaStreamDestination(){return {stream:{getAudioTracks:()=>options.audioMissing?[]:[track('audio')]}};}
    createGain(){return {gain:{},connect(){},disconnect(){}};}
    createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){},stop(){}};}
    close(){this.state='closed';}
  }
  class Peer {
    constructor(config){this.opts=config;this.canTrickleIceCandidates=true;}
    getConfiguration(){return this.opts;}
    addEventListener(){}
    addTransceiver(t){return {mid:t.kind==='video'?'0':'1',currentDirection:'sendonly',setCodecPreferences(){}};}
    createOffer(){return {sdp:signal('sendonly',lines)};}
    setLocalDescription(value){this.localDescription=value;this.iceGatheringState='complete';}
    createAnswer(){return {sdp:signal('recvonly',[answer])};}
    setRemoteDescription(desc){
      if(desc.type==='offer'){
        assert(!/a=(candidate:|end-of-candidates)/.test(desc.sdp));
        this.receiver=true;
        calls.push('deferred');
        for(const kind of ['video','audio'])this.ontrack({track:track(kind),streams:[{}]});
      }else calls.push(...(options.probe?['answer']:[]));
      this.connectionState='connected';
    }
    addIceCandidate(c){
      assert.equal(this.iceGatheringState,'complete');
      if(c){
        assert.equal(c.sdpMid,'0');assert.equal(c.sdpMLineIndex,0);
        assert.equal(c.candidate,local.slice(2));
      }
      calls.push(c?'trickle':'end');
    }
    close(){this.closed=true;this.signalingState='closed';}
    getStats(){
      const frame=++samples;
      const ep={protocol:'udp',address:'127.0.0.1',port:4321};
      if(this.receiver){
        const inbound=(kind,mid,codecId)=>({type:'inbound-rtp',kind,mid,codecId,transportId:'t',
          packetsReceived:frame,bytesReceived:frame*22,framesDecoded:frame,totalSamplesReceived:frame*48,totalAudioEnergy:frame/20});
        return new Map([['media',inbound('video','0','v')],['sound',inbound('audio','1','a')],
          ['v',{mimeType:'video/H264'}],['a',{mimeType:options.sinkCodec||'audio/opus'}],
          ['t',{selectedCandidatePairId:'p'}],['p',{state:'succeeded',localCandidateId:'l',remoteCandidateId:'r'}],
          ['l',{...ep,port:options.sinkPort||4322}],['r',ep]]);
      }
      return new Map([['media',{type:'outbound-rtp',kind:'video',mid:'0',codecId:'v',packetsSent:frame,framesEncoded:frame,bytesSent:frame*50,transportId:'t'}],
        ['sound',{type:'outbound-rtp',kind:'audio',mid:'1',codecId:'a',packetsSent:frame,bytesSent:frame*30,transportId:'t'}],
        ['v',{mimeType:'video/H264'}],['a',{mimeType:options.codec||'audio/opus'}],
        ['t',{selectedCandidatePairId:'p'}],['p',{state:'succeeded',localCandidateId:'l',remoteCandidateId:'r'}],
        ['l',ep],['r',{...ep,address:remote,port:options.probe?4322:4321}]]);
    }
  }
  const canvas={pause(){},remove(){},getContext:()=>({fillRect(){}}),captureStream:()=>({addTrack(){},
    getVideoTracks:()=>options.videoMissing?[]:[track('video')]})};
  const go=vm.runInNewContext('('+publisherPeer.toString()+')',{
    window,document:{body:{append(){}},createElement:()=>canvas},
    AudioContext:Audio,AggregateError,RTCRtpSender:{getCapabilities:k=>({codecs:options.absentKind===k?[]:
      [{mimeType:k==='video'?'video/H264':'audio/opus'}]})},
    RTCPeerConnection:Peer,setInterval:()=>0,clearInterval(){},setTimeout:f=>f(),AbortSignal,
    fetch:async(url,o)=>{
      calls.push(o.method||'GET');
      if(o.method==='POST'){
        assert(o.body.includes(local)&&!o.body.includes(other)&&!o.body.includes('192.0.2.1'));
        return {status:201,headers:{get:()=>'/whip/publish/session/a'},json:()=>({sessionId:'a',sourceId:options.source||'owned',answer:(options.mutate||String)(signal('recvonly',[answer]))})};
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

test('reject missing media, inactive producer, wrong SDP association and negotiated codecs',async()=>{
  for(const option of [{videoMissing:true},{audioMissing:true},{absentKind:'video'},{absentKind:'audio'},{audioState:'interrupted'}]){
    const f=fixture([local],local,undefined,option);
    await assert.rejects(f.go(args));assert.deepEqual(f.calls,[]);
  }
  for(const [input,change] of [['BUNDLE 0 1','BUNDLE 1 0'],['mid:1','mid:0'],['recvonly','inactive'],
    ['opus/48000','PCMA/8000'],['H264','VP8'],['m=audio 9','m=audio 0']]){
    const f=fixture([local],local,undefined,{mutate:s=>s.replace(input,change)});
    await assert.rejects(f.go(args));assert.deepEqual(f.calls.slice(-2),['DELETE','GET']);
    assert.equal(f.window.__publisherAudit.returned.audio,'closed');
  }
  const f=fixture([local],local,undefined,{codec:'audio/PCMU'});
  await assert.rejects(f.go(args),/transport or codec/);
});
test('one active source must own both descriptor tracks',()=>{
  const valid={sourceId:'owned',hasDescriptor:true,active:true,hasVideo:true,hasAudio:true};
  const check=(...publishSources)=>readyPublisher({webrtcHttp:{publishSources}},'owned');
  assert.equal(check(valid),valid);
  for(const key of ['active','hasVideo','hasAudio','hasDescriptor'])assert(!check({...valid,[key]:false}));
  assert(!check({...valid,hasAudio:false},{...valid,sourceId:'other'}));
  assert(!check(valid,valid));
});
test('same playback response bytes, including rejection, required without exposing credentials',async()=>{
  for(const [status,body] of [[200,{sessionId:'private',offer:'secret-sdp'}],[400,{error:'source is missing'}]]){
    const info={};let reads=0;
    const response={status:()=>status,body:async()=>{reads++;return Buffer.from(JSON.stringify(body));}};
    assert.deepEqual(await inspectPlaybackResponse(response,info),body);
    assert.equal(reads,1);assert.equal(info.status,status);assert(info.sha256&&info.bytes);
    assert.doesNotMatch(JSON.stringify(info),/private|secret-sdp/);
    if(status===400)assert.equal(info.error,body.error);
  }
  for(const body of [async()=>Buffer.alloc(0),async()=>{throw Error('aborted');}]){
    await assert.rejects(inspectPlaybackResponse({status:()=>400,body},{}));
  }
});

import {EventEmitter} from 'node:events';
import {createHash} from 'node:crypto';

test('late response, never-created alias, cancellation and failed reads retain their own outcomes',async()=>{
  const source=fs.readFileSync(new URL('./source_effects_browser.mjs',import.meta.url),'utf8');
  const code=source.slice(source.indexOf('async function viewVideo('),source.indexOf('// 로컬 STUN이'));
  for(const mode of ['created','rejected','cancel','unreadable','delete-failure']){
    const endpoint='/client/api/views/1/webrtc/session',alias=endpoint+'/abc';
    const flow={sessions:new Map()},page=new EventEmitter(),ctx=new EventEmitter();
    const request={method:()=>'POST',url:()=>'http://127.0.0.1'+endpoint,postData:()=>'{}',failure:()=>({errorText:'cancelled'})};
    const body=Buffer.from(JSON.stringify(mode==='rejected'?{error:'not published'}:{sessionId:'abc'}));
    const response={request:()=>request,status:()=>mode==='rejected'?400:200,body:async()=>{
      if(mode==='unreadable')throw Error('body unavailable');return body;
    }};
    let result,cleaned=0;
    page.context=()=>ctx;
    page.waitForURL=async()=>{};
    page.waitForResponse=async()=>{const e=Error('6500ms');e.name='TimeoutError';throw e;};
    page.locator=()=>({
      waitFor:async()=>{},
      press:async()=>{
        page.emit('request',request);
        setImmediate(()=>{
          if(mode==='cancel'){page.emit('requestfailed',request);return;}
          if(mode!=='rejected')flow.sessions.set(alias,{pathname:endpoint});
          page.emit('response',response);page.emit('requestfinished',request);
        });
      },
      click:async()=>{
        if(flow.sessions.size)ctx.emit('response',{request:()=>({method:()=>'DELETE',url:()=>request.url()+'/abc'}),
          status:()=>mode==='delete-failure'?500:200});
      }
    });
    const runtime={assert,URL,inspectPlaybackResponse,digest:v=>createHash('sha256').update(v).digest('hex'),
      keyChanged:()=>false,
      released:async()=>{cleaned++;return {staleIceStatus:404};},
      eventually:async fn=>{await new Promise(resolve=>setImmediate(resolve));const v=await fn();assert(v);return v;}};
    const context=vm.createContext(runtime);
    runtime.resources=vm.runInContext('()=>({aliases:0,peers:0})',context);
    const run=vm.runInContext(code+'\nviewVideo',context);
    await assert.rejects(run(page,'http://127.0.0.1',null,'1',async()=>{},null,v=>{result=v;},flow,false),/6500ms/);
    assert(result.waitExpired);
    assert.equal(cleaned,flow.sessions.size);
    assert.equal(ctx.listenerCount('response'),0);
    const info=result.exchanges[0];
    if(mode==='created')assert.equal(result.returned.status,200);
    if(mode==='rejected'){assert.equal(info.status,400);assert.equal(info.error,'not published');assert.equal(result.created,0);}
    if(mode==='cancel')assert.equal(info.failed,'cancelled');
    if(mode==='unreadable')assert.equal(info.bodyError,'body unavailable');
    if(mode==='delete-failure')assert.equal(result.deletions[0].status,500);
  }
});

test('both peers gather before actual approved offer candidates are delivered to the bundled transport',async()=>{
  const run=(options={},answer=local.replace('4321','4322'))=>{
    const f=fixture([other,local,'a=end-of-candidates'],answer,'127.0.0.1',{probe:true,...options});
    return {f,run:f.go({...args,probe:true})};
  };
  const {f,run:promise}=run();
  const audit=await promise;
  assert.deepEqual(f.calls,['deferred','answer','trickle','end']);
  assert.equal(audit.receiver.deferred,1);
  assert.equal(audit.receiver.pair.remote.port,audit.pair.local.port);
  assert(audit.progress.receivedAudio>audit.first.receivedAudio&&audit.progress.decoded>audit.first.decoded);
  assert(audit.receivedTracks.every(t=>t.state==='ended'));
  for(const bad of [run({},other),run({sinkPort:5500}),run({sinkCodec:'audio/PCMA'})]){
    await assert.rejects(bad.run,/receiver has no loopback|reciprocal|inbound A\/V/);
    assert.equal(bad.f.window.__publisherAudit.returned.receiver,'closed');
    assert(!bad.f.calls.includes('POST'));
  }
});

test('server transactions, endpoint, owner generation, candidate event and SDP must agree',()=>{
  const make=(role,port)=>{
    const candidate={type:'srflx',address:'127.0.0.1',port,protocol:'udp',mid:'0',index:0};
    return {role,opened:100,collected:200,sections:[{mid:'0'}],events:[candidate],raw:[candidate],
      offered:[candidate],pair:{local:candidate}};
  };
  const audit={port:4242,...make('sender',4321),receiver:make('receiver',4322)};
  const tx=[4321,4322].map(port=>({
    at:110,completed:111,accepted:true,address:'127.0.0.1',server:4242,port,
    id:String(port).repeat(6),responseId:String(port).repeat(6),type:257,bytes:32,
    mappedPort:port,mappedIp:0x7f000001,sent:32}));
  assert.deepEqual(publisherBindings(audit,tx).map(r=>r.port),[4321,4322]);
  for(const delta of [{at:99},{server:1},{port:4321},{accepted:false},{sent:0},{error:'unsent'},
    {responseId:tx[0].id},{mappedPort:4321},{mappedIp:1},{completed:109}])
    assert.throws(()=>publisherBindings(audit,[tx[0],{...tx[1],...delta}]));
  for(const change of [{raw:[]},{events:[]},{offered:[]},{sections:[{mid:'1'}]},audit])
    assert.throws(()=>publisherBindings({...audit,receiver:{...audit.receiver,...change}},tx));
});
