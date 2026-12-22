// 파일 용도: 제품을 기동하지 않고 채널 게시·수신, 규칙 적용, 화면 전이와 실패 원본·반환을 검사한다.
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {installSignalOracle,clientSignal,publisherPeer,publisherBindings,publisherProjection,inspectPlaybackResponse,readyPublisher} from './source_effects_browser.mjs';
import {assertLocalIceConfig} from '../../scripts/internal/verify_local_ice_guard.mjs';
import {domSnapshotDigest} from '../../scripts/internal/v390_ui_completion_oracle_lib.mjs';
import {projectInteractionTrace,captureEvidenceImage} from '../../scripts/internal/v390_ui_native_adapter.mjs';

const server='stun:127.0.0.1:4242';
const args={sourceId:'owned',port:4242,server};
const local='a=candidate:1 1 UDP 15 127.0.0.1 4321 typ srflx raddr 0.0.0.0 rport 0';
const other='a=candidate:2 1 UDP 13 192.0.2.1 5531 typ host';
function fixture(lines,answer=local,remote='127.0.0.1',options={}) {
  const calls=[],window={__projectPublisherIce:raw=>publisherProjection(raw,new Set(['192.0.2.1']))};
  let samples=0;
  const track=kind=>({id:kind,kind,enabled:true,readyState:'live',stop(){this.readyState='ended';}});
  const signal=(dir,candidates)=>['v=0','a=group:BUNDLE 0 1','m=video 9 UDP/TLS/RTP/SAVPF 96',
    'a=mid:0','a=ice-options:trickle','a='+dir,'a=rtpmap:96 H264/90000',...candidates,'m=audio 9 UDP/TLS/RTP/SAVPF 111',
    'a=mid:1','a='+dir,'a=rtpmap:111 opus/48000/2',''].join('\r\n');
  class Audio {
    sampleRate=48000;
    createMediaStreamSource(){return {connect(){},disconnect(){}};}
    createAnalyser(){return {connect(){},disconnect(){},getFloatTimeDomainData(x){
      for(let i=0;i<x.length;i++)x[i]=Math.sin(i*2*Math.PI*440/48000+samples);
    }};}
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
    getTransceivers(){return this.rx;}
    addTransceiver(t){return {sender:{track:t},mid:t.kind==='video'?'0':'1',currentDirection:'sendonly',setCodecPreferences(){}};}
    createOffer(){return {sdp:signal('sendonly',lines)};}
    setLocalDescription(value){this.localDescription=value;this.iceGatheringState='complete';}
    createAnswer(){return {sdp:signal('recvonly',[answer])};}
    setRemoteDescription(desc){
      if(desc.type==='offer'){
        assert(!/a=(candidate:|end-of-candidates)/.test(desc.sdp));
        this.receiver=true;
        calls.push('deferred');
        this.rx=['video','audio'].map((k,i)=>({mid:String(i),receiver:{track:track(k)}}));
        for(const tx of this.rx)this.ontrack({track:tx.receiver.track,streams:[{}]});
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
        const inbound=(kind,mid,codecId)=>({type:'inbound-rtp',id:kind,trackIdentifier:kind,ssrc:10+Number(mid),timestamp:frame,kind,mid,codecId,transportId:'t',
          packetsReceived:frame,bytesReceived:frame*22,framesDecoded:frame,totalSamplesReceived:frame*48,totalAudioEnergy:frame/20});
        return new Map([['media',inbound('video','0','v')],['sound',inbound('audio','1','a')],
          ['v',{mimeType:'video/H264'}],['a',{mimeType:options.sinkCodec||'audio/opus'}],
          ['t',{selectedCandidatePairId:'p'}],['p',{state:'succeeded',localCandidateId:'l',remoteCandidateId:'r'}],
          ['l',{...ep,port:options.sinkPort||4322}],['r',ep]]);
      }
      return new Map([['media',{type:'outbound-rtp',id:'video',ssrc:24,timestamp:frame,kind:'video',mid:'0',codecId:'v',packetsSent:frame,framesEncoded:frame,bytesSent:frame*50,transportId:'t'}],
        ['sound',{type:'outbound-rtp',id:'audio',ssrc:23,timestamp:frame,kind:'audio',mid:'1',codecId:'a',packetsSent:frame,bytesSent:frame*30,transportId:'t'}],
        ['v',{mimeType:'video/H264'}],['a',{mimeType:options.codec||'audio/opus'}],
        ['t',{selectedCandidatePairId:'p'}],['p',{state:'succeeded',localCandidateId:'l',remoteCandidateId:'r'}],
        ['l',ep],['r',{...ep,address:remote,port:options.probe?4322:4321}]]);
    }
  }
  const canvas={pause(){},remove(){},getContext:()=>({fillRect(){}}),captureStream:()=>({addTrack(){},
    getVideoTracks:()=>options.videoMissing?[]:[track('video')]})};
  vm.runInNewContext('('+installSignalOracle.toString()+')()',{window,btoa,MediaStream:class{}});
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
import {verifyHistoryReadback} from '../../scripts/internal/current_feature_registry.mjs';
import {verifyEventPages,stableDigest} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {buildRequestNavigationLifecyclePlan} from '../../scripts/internal/v390_ui_request_navigation_lifecycle.mjs';

test('event pagination calls the predeclared document step exactly once and rejects stale fields',async()=>{
  const byId=JSON.parse(fs.readFileSync('test/fixtures/v390_ui_native_exact_cases.json')).cases;
  const plan=buildRequestNavigationLifecyclePlan(byId.find(c=>c.caseId==='EVT-007'));
  const owner='evt-007-review4-fixture';
  const records=Array.from({length:26},(_,i)=>({eventId:i?owner+'-state-1'+(i===1?'':'-page-'+(i-2)):owner,
    status:i?'archived':'active'}));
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
        return {checked,rows,fields:rows.map(id=>[id,[stale&&reentered?'wrong':'v390-ui-exact-fixture-rule'],
          'review4-exact','snapshot+clip']),filter:'snapshot',
          query:'?limit=25&offset='+offset+'&evidence=snapshot'+(checked?'&includeArchives=1':''),
          prev:!offset,next:!checked||!!offset};
      }};
    const history=await verifyEventPages(browser,{records:{records}},'history');
    assert(reentered);
    assert.deepEqual(history.map(x=>x.count),[1,25,1,25,1,25]);
    const verify=pages=>verifyHistoryReadback({seed:{kind:'active-and-archived-event-records'}},{
      caseId:'EVT-007',interaction:{history:pages},responses:[{assertionEvidence:[
        {path:'status',valueDigest:stableDigest('ops-events')},{path:'records.matchedRecords',valueDigest:stableDigest(records.length)},
      ]}],
    });
    verify(history);
    for(const [i,key] of ['archives','count','offset','query','rows','fields'].entries()){
      const changed=structuredClone(history);
      changed[i][key]=history[i===2?1:2][key];
      if(key==='rows')changed[i][key]=history[1][key];
      assert.throws(()=>verify(changed),/wrong event page/);
    }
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
    at:110,received:109.8074,completed:109.9478,accepted:true,address:'127.0.0.1',server:4242,port,
    id:String(port).repeat(6),responseId:String(port).repeat(6),type:257,bytes:32,
    mappedPort:port,mappedIp:0x7f000001,sent:32}));
  const bind=(owner,rows)=>publisherBindings(owner,rows,{start:90,end:225});
  assert.deepEqual(bind(audit,tx).map(r=>r.port),[4321,4322]);
  assert.throws(()=>bind(audit,[]));
  assert.throws(()=>bind(audit,[...tx,tx[0]]));
  assert.throws(()=>publisherBindings(audit,tx,{start:230,end:330}));
  for(const delta of [{at:99},{server:1},{port:4321},{accepted:false},{sent:0},{error:'unsent'},
    {responseId:tx[0].id},{mappedPort:4321},{mappedIp:1},{completed:109},{completed:undefined},
    {received:null},{received:NaN},{at:110.2},{received:0.110},{completed:111000},
    {received:1010,completed:1011},{received:109.9479},{bytes:31},{sent:31}])
    assert.throws(()=>bind(audit,[tx[0],{...tx[1],...delta}]));
  for(const change of [{raw:[]},{events:[]},{offered:[]},{sections:[{mid:'1'}]},audit])
    assert.throws(()=>bind({...audit,receiver:{...audit.receiver,...change}},tx));
});

test('촬영 중 같은 위치의 요소 교체와 viewer 주소 노출은 저장 전에 거부한다',async()=>{
  async function capture(allow,change,initial=true) {
    const root={}, field={parentElement:root,value:initial?'rtsp://example.invalid/live':'',
      getClientRects:()=>[{}],getBoundingClientRect:()=>({x:1})};
    if (initial==='option') Object.assign(field,{value:'id',selectedOptions:[{label:field.value}]});
    if (initial==='split') Object.assign(field,{innerText:field.value,value:'',children:[]});
    root.children=[field];
    let disposed=false, stopped=false, frame;
    const location={href:'http://localhost/ops/sources',origin:'http://localhost',pathname:'/ops/sources'};
    const page={
      evaluateHandle:async(fn,input)=>{
        const state=vm.runInNewContext('('+fn.toString()+')(input)',{input,location,NodeFilter:{},
          document:{documentElement:root,body:initial==='split'?field:null,createTreeWalker:()=>({nextNode:()=>null}),
            querySelectorAll:()=>root.children,querySelector:()=>root.children[0]},
          requestAnimationFrame:f=>{frame=f;return 1;},cancelAnimationFrame:()=>{stopped=true;}});
        return {evaluate:fn=>fn(state),dispose:async()=>{disposed=true;}};
      },
      locator:x=>x,
      screenshot:async options=>{
        assert.deepEqual([...options.mask],initial?['css=:root > :nth-child(1)']:[]);
        change(root,field,frame);
        return 'pixels';
      },
    };
    try {return await captureEvidenceImage(page,location.origin,allow);}
    finally {assert(disposed&&stopped);}
  }
  assert.equal(await capture(true,()=>{}),'pixels');
  assert.equal(await capture(false,()=>{},false),'pixels');
  for(const initial of [true,'split','option']){
    await assert.rejects(capture(false,()=>{},initial),/outside authorized/);
    assert.equal(await capture(true,()=>{},initial),'pixels');
  }
  await assert.rejects(capture(true,(root,field)=>{root.children=[{...field}];}),/changed during/);
  await assert.rejects(capture(false,(_root,field,frame)=>{
    field.value='rtsps://example.invalid';frame();field.value='';
  },false),/changed during/);
});

test('실제 역할·화면·출처가 일치하는 DOM 사본만 주소를 가리고 잘못된 노출은 거부한다',()=>{
  const owner={caseId:'SRC-007',actionId:'primary',accountRole:'operator',httpBase:'http://127.0.0.1:8012'};
  const route='/ops/sources', url=owner.httpBase+route;
  const text='one rtsp://127.0.0.1:8554/demo two RTSPS://example.invalid/live';
  const trace={caseId:owner.caseId,requested:{accountRole:owner.accountRole},
    observed:{screenRoute:route,accountRole:owner.accountRole,provenance:{accountRole:'session-whoami',screenRoute:'browser-location'}},
    navigation:{sameOrigin:true,observedPath:route,url},
    postActionVisualRoleEvidence:{...owner,source:'browser-auth-whoami',route},
    actions:[{before:{url,text,candidateCount:2},after:{url,text}}]};
  const {retained,denied}=projectInteractionTrace(trace,owner);
  assert.equal(denied,false);
  assert.equal(retained.sourceAddressRedactions.length,4);
  assert.equal(retained.actions[0].before.candidateCount,2);
  assert.equal(trace.actions[0].before.text,text);
  const observation={before:{url,text}};
  const readback={schema:'media-server.v390-ui-semantic-readback.v2',observation,observationSha256:domSnapshotDigest(observation)};
  const sealed={...trace,completionEvents:[{semanticReadback:readback}]};
  const projected=projectInteractionTrace(sealed,owner).retained.completionEvents[0].semanticReadback;
  assert.notEqual(projected.observationSha256,readback.observationSha256);
  assert.equal(projected.observationSha256,domSnapshotDigest(projected.observation));
  observation.before.text+=' stale';
  assert.throws(()=>projectInteractionTrace(sealed,owner),/invalid original/);
  assert.doesNotMatch(JSON.stringify(retained),/rtsps?:\/\//i);
  for(const change of [
    r=>r.observed.provenance.accountRole='fixture',r=>r.observed.provenance.screenRoute='request',
    r=>r.requested.accountRole='viewer',r=>r.observed.accountRole='viewer',
    r=>r.postActionVisualRoleEvidence.source='fixture',r=>r.postActionVisualRoleEvidence.actionId='stale',
    r=>r.navigation.sameOrigin=false,r=>r.actions[0].before.url='http://foreign.invalid/ops/sources',
    r=>r.actions[0].after.value='rtsp://user:secret@example.invalid/input',
    r=>r.responseInspection={nested:[{text},{attributes:{title:text}}]},
    r=>r.actions[0].after.semanticNodes=[{nodeTexts:[text]}],
  ]){
    const copy=structuredClone(trace);change(copy);
    const output=projectInteractionTrace(copy,owner);
    assert(output.denied);
    assert.doesNotMatch(JSON.stringify(output),/rtsps?:\/\/|user:secret/i);
  }
});

function observationTools(){
  const window={};
  vm.runInNewContext('('+installSignalOracle.toString()+')()',{window,btoa,MediaStream:class{}});
  return window.__u7Signal;
}
test('tone detection distinguishes silence, wrong frequency and invalid PCM without an amplitude floor',()=>{
  const {analyse,statistic}=observationTools();
  for(const [hz,level,ok] of [[440,0,false],[440,0.14,true],[440,0.00001,true],[880,0.14,false],[400,0.1,false]]){
    const pcm=Float32Array.from({length:4096},(_,i)=>level*Math.sin(i*2*Math.PI*hz/48000+1));
    assert.equal(analyse(pcm,48000).match,ok);
    pcm[23]=NaN;assert.throws(()=>analyse(pcm,48000));
  }
  assert.deepEqual([undefined,null,NaN,0,2].map(v=>statistic(v).state),['undefined','null','NaN','zero','finite']);
});
test('inbound counters advance independently within the same report generation',()=>{
  const data={},counts=observationTools().progress(data);
  const pc={},tx={mid:'1',receiver:{track:{id:'x',kind:'audio',enabled:true,readyState:'live'}}};
  const stats=new Map([['c',{mimeType:'audio/opus'}]]);
  const base={id:'i',ssrc:31,codecId:'c',mid:'1',type:'inbound-rtp',kind:'audio',trackIdentifier:'x',
    transportId:'t',timestamp:1,totalSamplesReceived:10,concealedSamples:0,bytesReceived:20,packetsReceived:2};
  const add=(delta,p=pc)=>counts.observe('audio',p,tx,{...base,...delta},stats);
  add({});add({packetsReceived:8});
  assert(!data.advancedAt.audioReceived);
  add({timestamp:2,packetsReceived:3,bytesReceived:30,totalAudioEnergy:0});
  add({timestamp:3,packetsReceived:3,bytesReceived:30,totalSamplesReceived:30,concealedSamples:20});
  assert(counts.pending(false,true).includes('unconcealed'));
  add({timestamp:4,packetsReceived:3,bytesReceived:30,totalSamplesReceived:40,concealedSamples:20});
  assert.equal(data.advancedAt.unconcealed,4);
  for(const change of [{ssrc:80},{id:'new'},{mid:'0'},{trackIdentifier:'other'},{timestamp:0}])
    assert.throws(()=>add(change));
  assert.throws(()=>add({},{}));
});
test('actual Client reader checks the muted receiver signal with missing or zero output energy and cleans up',async()=>{
  for(const mode of ['zero','missing','silence','repeated','suspended','missingTrack','stale','noFrames','disconnected']){
    let n=0,closed=false,disconnected=0;
    const tracks=['video','audio'].map(kind=>({id:kind,kind,readyState:'live',enabled:true}));
    const tx=tracks.map((track,i)=>({mid:String(i),currentDirection:'recvonly',receiver:{track}}));
    const peer={connectionState:mode==='disconnected'?'failed':'connected',
      getTransceivers:()=>mode==='missingTrack'?tx.slice(0,1):tx,getReceivers:()=>tx.map(t=>t.receiver),
      getStats(){
        ++n;
        const rows=tracks.map(({kind},i)=>[kind,{id:kind,mid:String(i),kind,trackIdentifier:kind,
          type:'inbound-rtp',ssrc:i+11,transportId:'t',timestamp:mode==='stale'?1:n,
          codecId:'c'+i,bytesReceived:n*40,packetsReceived:n,framesDecoded:mode==='noFrames'?0:n,
          totalSamplesReceived:n*960,totalAudioEnergy:mode==='missing'?undefined:0}]);
        return new Map([...rows,['c0',{mimeType:'video/H264'}],['c1',{mimeType:'audio/opus'}]]);
      }};
    const node={muted:true,srcObject:{getVideoTracks:()=>[tracks[0]]}};
    const window={__u7Signal:observationTools(),__vmsObservedPeers:new Set([peer])};
    const audioNode={connect(){},disconnect(){++disconnected;}};
    class Audio{
      state=mode==='suspended'?'interrupted':'running';sampleRate=48000;
      get currentTime(){return n/10;}
      createMediaStreamSource(){return audioNode;}
      createGain(){return {...audioNode,gain:{}};}
      createAnalyser(){return {...audioNode,getFloatTimeDomainData(x){
        if(mode!=='silence')for(let i=0;i<x.length;i++)x[i]=Math.sin(2*Math.PI*i*440/48000+(mode==='repeated'?0:n));
      }};}
      close(){closed=true;this.state='closed';}
    }
    const go=vm.runInNewContext('('+clientSignal.toString()+')',{window,AudioContext:Audio,Date:{now:()=>n*1000},setTimeout:f=>f()});
    const report=await go(node);
    assert.equal(!!report.complete,['zero','missing'].includes(mode),mode);
    if(mode!=='missingTrack'){assert(closed);assert.equal(disconnected,3);}
    if(report.complete)assert.equal(report.statistics[0].totalAudioEnergy.state,mode==='missing'?'undefined':'zero');
  }
});

import os from 'node:os';
import path from 'node:path';
import {createDecipheriv} from 'node:crypto';
import {api,sourceRuleFixture,registerSourceRules,retireSourceRules,selectedSourceTap,sourceRuleSample,
  ruleIdle,ruleResourcesReturned,ruleRetirement,validateSourceEffects,verifyRuleConflict,verifyRuleEdit,throwFailures,checkRuleChannel} from './source_effects_browser.mjs';

test('source HTTP retains original private bytes on status, body and disposal errors',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-http-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let count=0;
  const data=['{"ok":true}','{"error":"classes missing"}','<bad>','',null,'{}',''];
  const call=api({fetch:async()=>{
    const i=count++;
    return {status:()=>i===6?204:[1,5].includes(i)?400:200,body:async()=>Buffer.from(data[i]),
      dispose:async()=>{if(i===5)throw Error('dispose');}};
  }},'http://127.0.0.1:1',dir,'operator');
  for(let i=0;i<data.length;i++){
    const task=call('POST','/client/api/views/1/webrtc/session/opaque?secret=test',i===6?204:200,{token:'hidden'});
    if(i===0||i===6)await task;
    else await assert.rejects(task,i===5?/received 400 .*dispose failed/:i===1?/received 400/:/invalid|unreadable/);
  }
  const log=fs.readFileSync(path.join(dir,'source-effects.jsonl'),'utf8');
  assert.doesNotMatch(log,/secret|opaque|classes missing|hidden/);
  const rows=log.trim().split('\n').map(JSON.parse);
  assert.equal(count,rows.length);
  assert.deepEqual(rows.map(r=>r.format),['json','json','non-json','empty','unreadable','json','empty']);
  for(const [i,r] of rows.entries()){
    if(data[i]===null){assert(!r.raw && r.disposed);continue;}
    const bytes=fs.readFileSync(path.join(dir,r.raw));
    const cipher=createDecipheriv('aes-256-gcm',fs.readFileSync(path.join(dir,'source-key-'+r.keyId)),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(12,28));
    assert.equal(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString(),data[i]);
    assert.equal(r.sha256,createHash('sha256').update(data[i]).digest('hex'));
  }
});

const channelFile='sample_h264_video_only.mp4';
test('create-only rule ownership survives partial registration and rejects changed bindings',async()=>{
  const catalog={profiles:[],rules:[],vaRules:[{id:'1',enabled:true,priority:1,source:{kind:'file',file:channelFile}}]};
  const fixture=sourceRuleFixture(channelFile,catalog);
  assert.deepEqual(fixture.slice(2).map(x=>x[2].priority),[2,3]);
  assert.throws(()=>sourceRuleFixture(channelFile,{...catalog,rules:[{id:'882201'}]}));
  const owned=[],removed=[],saved=new Map();
  async function admin(method,route,status=200,data,remember){
    if(route.endsWith('/catalog'))return {body:catalog};
    if(method==='POST'){
      const key=fixture.find(x=>x[2].id===data.id)[1];
      if(data.id==='882203'){remember(400);throw Error('refused registration');}
      const item=key==='vaRule'?{match:{sourceKind:'*',route:'*',vaRule:data.id},...data}:data;
      remember(201);
      saved.set(route+'/'+item.id,structuredClone({[key]:item}));
      return {body:{ok:true,status:'created',[key]:item}};
    }
    if(method==='DELETE'){
      removed.push(route.split('/').pop());
      saved.delete(route);
      return {body:{ok:true,deleted:removed.at(-1)}};
    }
    assert.equal(saved.has(route),status===200);
    return {body:saved.get(route)};
  }
  await assert.rejects(registerSourceRules(admin,owned,channelFile),/refused registration/);
  assert.equal(owned.length,3);
  const failures=[];
  const va=saved.get(owned[2].route).vaRule;
  va.binding.urlMode='vaRule=other';
  await retireSourceRules(admin,[owned[2]],failures);
  assert.equal(failures.length,1);
  assert.deepEqual(removed,[]);
  va.binding.urlMode='vaRule=882202';
  await retireSourceRules(admin,owned,failures);
  assert.deepEqual(removed,['882202','882201','882200']);
  assert.equal(saved.size,0);
});

test('rule selection and fresh metadata require one matching source, view, tap and session',()=>{
  const tap={tapId:'tap',clientId:'owned-ingress-analysis',refCount:1,route:'webrtc',sourceKind:'file',profileKey:'profile',
    streamKey:'file::'+fs.realpathSync('video/'+channelFile),selectedRuleId:'882202',profileSelectionSource:'query',
    trackingPolicy:{ruleId:'882202',tracker:'lite',effectiveTracker:'lite',specified:true,source:'rule',reid:'off'}};
  const runtime={sourceLifecycle:{httpEgressSessions:1,clientSessionAliases:1,activeAnalysisTaps:1},
    webrtcHttp:{metadataDataChannel:{sessions:[{sessionId:'owned',enabled:true}]}},analysisMatching:{activeTaps:[tap]}};
  assert.equal(selectedSourceTap(runtime,channelFile),tap);
  for(const patch of [{clientId:'old'},{streamKey:'file::other'},{route:'rtsp'},{selectedRuleId:'882203'},
    {trackingPolicy:{...tap.trackingPolicy,ruleId:'882203'}},{refCount:0}])
    assert.throws(()=>selectedSourceTap({...runtime,analysisMatching:{activeTaps:[{...tap,...patch}]}},channelFile));
  const row={tapId:'tap',hasResult:true,result:{sourceKey:tap.streamKey,profileKey:'profile',
    context:{clientId:tap.clientId,sourceKind:'file',route:'webrtc'},metricsReport:{timestampMs:25}}};
  const client={view:{sourceId:'1',viewId:'1',sourceKind:'file'},metadata:{provided:true,status:'fresh',
    schema:'media-server.client.metadata-summary.v1',timestampMs:25,ageMs:1}};
  const sample=(c=client,r=row)=>sourceRuleSample('1',tap,row,c,r);
  assert.equal(sample().time,25);
  assert.throws(()=>sample({...client,view:{...client.view,sourceId:'2'}}));
  assert.throws(()=>sample({...client,metadata:{...client.metadata,timestampMs:20}}));
  assert.throws(()=>sample(client,{...row,tapId:'old'}));
  assert.throws(()=>sample(client,{...row,result:{...row.result,profileKey:'other'}}));
  assert.equal(sample({...client,metadata:{...client.metadata,status:'stale'}}),null);
  const idle={sourceLifecycle:{clientSessionAliases:0,httpEgressSessions:0,activeAnalysisTaps:0,registryActiveStreams:0,
    resourceActiveStreams:0,resourceActiveSessions:0,activeSessions:0},analysisMatching:{activeTaps:[]},
    webrtcHttp:{metadataDataChannel:{sessions:[]}}};
  assert(ruleIdle(idle));
  for(const key of Object.keys(idle.sourceLifecycle))assert(!ruleIdle({...idle,sourceLifecycle:{...idle.sourceLifecycle,[key]:1}}));
  assert(!ruleIdle({...idle,analysisMatching:runtime.analysisMatching}));
  assert(!ruleIdle({...idle,webrtcHttp:runtime.webrtcHttp}));
});

test('rule conflict must keep both the prior policy and the competing edit',()=>{
  const edited={source:{zone:'owned'},view:{defaultRuleId:'',allowedRuleIds:['882202'],maxTiles:1}};
  const competing={...edited.view,maxTiles:3};
  verifyRuleConflict(edited,competing,{...edited,view:competing});
  for(const patch of [{allowedRuleIds:['882203']},{defaultRuleId:'882202'},{maxTiles:1}])
    assert.throws(()=>verifyRuleConflict(edited,competing,{...edited,view:{...competing,...patch}}));
});

test('linked channel revision and conflict keep unrelated source fields',()=>{
  const before={file:channelFile,zone:'old',recording:{enabled:false,revision:1}};
  const after={...before,recording:{enabled:false,revision:2}};
  verifyRuleEdit(before,after,'old');
  verifyRuleEdit(before,{...after,zone:'new'},'new');
  for(const row of [before,{...after,file:'other'},{...after,recording:{enabled:true,revision:2}}])
    assert.throws(()=>verifyRuleEdit(before,row,'old'));
  const errors=[Error('first'),Error('safety'),Error('retirement')];
  assert.throws(()=>throwFailures(errors),e=>e.errors.every((x,i)=>x===errors[i])&&e.message==='first / safety / retirement');
});

test('rule setup failure returns owned input first, never disables unowned view, preserves cleanup error',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'source-owner-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  let source;
  const deletes=[];
  async function admin(method,route,status,data,observe) {
    if(method==='GET')return {body:{sources:source?[source]:[],views:[]}};
    if(method==='POST'&&route.endsWith('/sources')){source=data;observe(201);return;}
    if(method==='POST'){observe(409);throw Error('view collision');}
    deletes.push(route);
    throw Error('failed return');
  }
  await assert.rejects(checkRuleChannel(null,'',null,admin,dir),/view collision \/ failed return/);
  assert.deepEqual(deletes,['/ops/api/sources/882220']);
});

// 비동기 DELETE의 같은 기준 시각에서 실제 판독기를 호출한다. 제품 실행·영수증은 없다.
test('rule retirement keeps independent deadlines on one clock and retains strict preconditions',()=>{
  const counter=(added,removed)=>({sharedStreamSubscriberAddedCount:added,sharedStreamSubscriberRemovedCount:removed});
  const zero={debugCounters:counter(2,2),sourceLifecycle:{clientSessionAliases:0,httpEgressSessions:0,activeAnalysisTaps:0,
    activeSessions:0,resourceActiveSessions:0,registryActiveStreams:0,resourceActiveStreams:0},
    analysisMatching:{activeTaps:[]},webrtcHttp:{metadataDataChannel:{sessions:[]}}};
  const row=(ms,delta={},extra={})=>({generation:'one',requestId:String(ms),unit:'ms',atMs:100+ms,
    state:{...zero,sourceLifecycle:{...zero.sourceLifecycle,...delta}},...extra});
  const gate=()=>ruleRetirement('one',100,{debugCounters:counter(0,0)});
  const subscribed=gate();
  assert(!ruleResourcesReturned({...zero,debugCounters:counter(2,1)}));
  assert(ruleResourcesReturned(zero));
  assert(!subscribed(row(6,{}, {state:{...zero,debugCounters:counter(2,1)}})).complete);
  assert.throws(()=>subscribed(row(12001)),/12s/);
  const stale=gate();stale(row(1));assert.throws(()=>stale(row(2,{}, {state:{...zero,debugCounters:counter(0,0)}})),/stale/);
  const held={registryActiveStreams:1,resourceActiveStreams:1};
  const read=gate();
  assert(!ruleIdle(row(1,held).state));
  assert(!read(row(3,held)).complete);
  assert(!read(row(9057,held)).complete);
  assert(!read(row(10044,{resourceActiveStreams:1})).complete);
  const done=read(row(10046));
  assert(done.complete&&done.logicalMs===3&&done.streamsMs===10046);
  assert.throws(()=>read(row(10048,held)),/reappeared/);
  for (const field of Object.keys(zero.sourceLifecycle)){
    const limit=field.endsWith('Streams')?12000:9000;
    const consume=gate();
    assert(!consume(row(6,{[field]:1})).complete);
    assert.throws(()=>consume(row(limit+1)),/exceeded/);
    assert(gate()(row(1)).complete);
  }
  for(const state of [{...zero,analysisMatching:{activeTaps:[{refCount:1}]}},
    {...zero,webrtcHttp:{metadataDataChannel:{sessions:[{}]}}}]){
    const sample=gate();
    assert(!sample(row(3,{}, {state})).complete);
    assert.throws(()=>sample(row(9001)),/9s/);
  }
  for (const patch of [{generation:'two'},{atMs:100},{unit:'s'},{atMs:NaN},{requestId:''},
    {state:{...zero,sourceLifecycle:{}}},{state:{...zero,analysisMatching:{activeTaps:[{}]}}}]){
    assert.throws(()=>gate()(row(1,{},patch)));
  }
  const boundary=gate();
  assert(!boundary(row(9000,held)).complete);
  assert(boundary(row(12000)).complete);
  for(const invalid of [row(2),row(1),row(4,{}, {requestId:'2'})]){
    const sample=gate();sample(row(2,held));assert.throws(()=>sample(invalid));
  }
});

test('development selection cannot truncate or impersonate a complete channel group',()=>{
  const c={id:'SRC-022',role:'operator',route:'/ops/sources',oracle:'registered'};
  const input='test/vms/source_effects_browser.mjs';
  const row={id:c.id,files:{[input]:'registered',registered:'oracle'},
    definition:{runners:[input],oracles:[input],expect:{normal:'n',error:'e',boundary:'b'},uiCases:[c]}};
  const option='--source-rule-only';
  assert.equal(validateSourceEffects([row],option),option);
  assert.throws(()=>validateSourceEffects([row]));
  assert.throws(()=>validateSourceEffects([row],'--source-media'));
  assert.throws(()=>validateSourceEffects([{...row,id:'SRC-005'}],option));
  assert.throws(()=>validateSourceEffects([row,row],option));
});

test('focused recording and search can select either complete registered action list',async()=>{
  const {recordingSelection}=await import('./bundle_browser.mjs');
  const {RECORDING_UI_ACTIONS}=await import('../../scripts/internal/run_recording_ui_acceptance.mjs');
  const {plannedActions}=await import('../../scripts/internal/run_recording_search_ui_acceptance.mjs');
  const source={commit:'a'.repeat(40),tree:'b'.repeat(40)};
  const modes='live channels rules search client-dashboard ops-dashboard review evidence events review-supplement timeline rule-effects source-read source-media source-incident users-scenarios-integrations'.split(' ');
  const demand={...source,jobs:modes.map(x=>'--'+x),recording:RECORDING_UI_ACTIONS,search:plannedActions};
  const order=[...modes,'recording','v420-search'];
  const manifests=await recordingSelection(demand,source,order);
  assert.deepEqual(await recordingSelection(demand,source,['recording']),manifests);
  assert.deepEqual(await recordingSelection(demand,source,['v420-search']),manifests);
  assert.equal(demand.recording.length,31);
  assert.equal(demand.search.length,38);
  assert.notEqual(manifests.recording,manifests['v420-search']);
  for(const change of [{commit:'f'.repeat(40)},{tree:'f'.repeat(40)},{recording:demand.recording.slice(1)},
    {search:['M03-capacity']},{search:[...plannedActions].reverse()},{jobs:[...demand.jobs.slice(0,15),'--source-rule-only']}]){
    const other={...demand,...change};
    await assert.rejects(recordingSelection(other,source,[...other.jobs.map(job=>job.slice(2)),...order.slice(16)]));
  }
  await assert.rejects(recordingSelection(demand,source,modes));
});

test('focused build ignores shell SDK assembly selectors and refuses package link drift before compile',async()=>{
  const {focusedBuildEnvironment,verifyConfiguredDependencies,verifiedBuild}=await import('./bundle_browser.mjs');
  const disk=await import('node:fs'), os=await import('node:os'), crypto=await import('node:crypto');
  const dir=disk.mkdtempSync(disk.realpathSync(os.tmpdir())+'/u7-receipt-');
  try{
    const binary=dir+'/media_server', file=dir+'/candidate-build.json';
    disk.writeFileSync(binary,'non-executable fixture');
    disk.writeFileSync(file,'{}');
    const plan={tools:{}};
    assert.throws(()=>verifiedBuild(binary,{},plan),/unapproved focused build/);
    plan.tools['native/candidate-build.json']=crypto.createHash('sha256').update('{}').digest('hex');
    assert.throws(()=>verifiedBuild(binary,{},plan),/media-server.vms-bundle-candidate-build/);
    disk.writeFileSync(file,'{ }');
    assert.throws(()=>verifiedBuild(binary,{},plan),/unapproved focused build/);
  }finally{disk.rmSync(dir,{recursive:true});}
  const parent={PATH:'/usr/bin:/bin',DEVELOPER_DIR:'/unapproved',SDKROOT:'/wrong',PKG_CONFIG_PATH:'/sqlite-assembly',
    PKG_CONFIG:'/other-pkg-config',CMAKE_PREFIX_PATH:'/extra'};
  const official={DEVELOPER_DIR:'/xcode',SDKROOT:'/sdk',MACOSX_DEPLOYMENT_TARGET:'27.0'};
  const env=focusedBuildEnvironment(parent,official,'/owned/build');
  assert.equal(env.SDKROOT,'/sdk');
  assert.equal(env.DEVELOPER_DIR,'/xcode');
  assert.equal(env.PKG_CONFIG_PATH,undefined);
  assert.equal(env.PKG_CONFIG,undefined);
  assert.equal(env.CMAKE_PREFIX_PATH,undefined);
  const cache=new Map([['pkgcfg_lib_SQLITE3_sqlite3','/sdk/usr/lib/libsqlite3.tbd'],
    ['pkgcfg_lib_GSTREAMER_gstreamer-1.0','/native-sdk/lib/libgstreamer-1.0.dylib']]);
  verifyConfiguredDependencies(cache,new Map([...cache,['CMAKE_CACHEFILE_DIR','/owned']]));
  assert.throws(()=>verifyConfiguredDependencies(cache,
    new Map(cache).set('pkgcfg_lib_SQLITE3_sqlite3','/homebrew/lib/libsqlite3.dylib')),/package link inputs differ/);
});

test('owned callback, action and cleanup faults retain first capture order even if writing the report fails',async()=>{
  const {browserFailures}=await import('./bundle_browser.mjs');
  for(const order of [['observation','action','cleanup'],['action','observation','cleanup'],['cleanup','observation']]) {
    const failures=browserFailures(),errors=order.map(k=>Error(k)),write=Error('output');
    order.forEach((k,i)=>failures.record(k,errors[i]));
    failures.record('observation',Error('later'));
    let rows;
    assert.throws(()=>failures.finish(r=>{rows=r;throw write;}),e=>{
      assert.deepEqual(e.errors,[...errors,write]);return true;
    });
    assert.deepEqual(rows.map(x=>x.stage),order);
    assert.equal(rows.find(x=>x.stage==='observation').count,2);
  }
});

test('cleanup continues after release failure and preserves it ahead of both output failures',async()=>{
  const {browserFailures,releaseBrowserResources}=await import('./bundle_browser.mjs');
  const failures=browserFailures(),release=Error('close'),write=Error('write'),report=Error('report');
  const calls=[];
  try {
    await releaseBrowserResources(failures,[
      ['browser',async()=>{calls.push('browser');throw release;}],
      ['environment',null],
      ['cache',()=>calls.push('cache')]
    ],results=>{assert.deepEqual(results,{browser:'FAIL',cache:'PASS'});throw write;});
    assert.fail('incomplete cleanup');
  } catch(error){
    assert.deepEqual(error.errors,[release,write]);
    failures.record('cleanup',error);
  }
  assert.deepEqual(calls,['browser','cache']);
  assert.throws(()=>failures.finish(()=>{throw report;}),error=>{
    assert.deepEqual(error.errors,[release,write,report]);return true;
  });
});

// 같은 실행의 단일 입력으로 거부 두 건과 실제 허용 분기를 잇는다. 모의 응답은 실행 증거가 아니다.
test('rule availability controls only the owned enabled bit before an identical allowed request',async()=>{
  const {observeRuleAvailability}=await import('./source_effects_browser.mjs');
  const id='882220',generation='operator';
  const saved={source:{sourceId:id,enabled:true},view:{viewId:id,sourceId:id,enabled:true,
    allowedOverlayModes:['raw','va-rule'],allowedRuleIds:['882202']}};
  const idle={sourceLifecycle:{clientSessionAliases:0,httpEgressSessions:0,activeAnalysisTaps:0,resourceActiveSessions:0,
    activeSessions:0,registryActiveStreams:0,resourceActiveStreams:0},analysisMatching:{activeTaps:[]},
    webrtcHttp:{metadataDataChannel:{sessions:[]}},debugCounters:{sharedStreamSubscriberAddedCount:0,sharedStreamSubscriberRemovedCount:0}};
  for(const fault of ['','reason','session','leak','role','restore','visible','request','positive','concurrent']){
    let seq=0;
    const pair=structuredClone(saved),posts=[];
    const admin=async(method,route,expected,data)=>{
      if(route.endsWith('/status')){
        const body=structuredClone(idle);
        if(fault==='leak'&&posts.length)body.sourceLifecycle.activeAnalysisTaps++;
        return {body};
      }
      const key=route.includes('/sources')?'source':'view';
      if(method==='PUT'){
        assert.equal(route,'/ops/api/'+key+'s/'+id);
        if(fault==='restore'&&data.enabled)throw Error('restore failed');
        pair[key]=structuredClone(data);
      } else return {body:{[key+'s']:[pair[key]]}};
    };
    const operator=async(method,route,expected,request)=>{
      const active=pair.source.enabled&&pair.view.enabled;
      const listing=route==='/client/api/views';
      const error=pair.source.enabled?'PublishedView not found':'PublishedView source is not available';
      if(method==='POST'){
        assert.equal(route,'/client/api/views/'+id+'/webrtc/session');
        posts.push(request);
        if(fault==='concurrent')pair.view.sourceId='other';
        if(fault==='request')throw Error('first failure');
      }
      const status=listing||active&&fault!=='positive'?200:404;
      return {status,generation:fault==='role'?'other':generation,requestId:String(++seq),
        body:listing?{views:fault==='visible'?[pair.view]:[]}:status===200?{sessionId:'owned'}:
          {error:fault==='reason'?'other':error,sessionId:fault==='session'?'unexpected':undefined}};
    };
    const run=()=>observeRuleAvailability({admin,operator,id,saved,generation,remember(){}});
    if(fault)await assert.rejects(run);
    else {
      const {availability}=await run();
      assert.deepEqual(availability.refused.map(r=>r.kind),['source','view']);
      assert.equal(availability.accepted.status,200);
      assert.deepEqual(posts,Array(3).fill({overlayMode:'va-rule',ruleId:'882202'}));
    }
    if(fault==='concurrent')assert.equal(pair.view.sourceId,'other');
    else if(fault!=='restore')assert.deepEqual(pair,saved);
  }
});

// 실제 API 기록기와 규칙 제거 분기를 사용한다. 이 임시 응답은 실행 증거로 등록하지 않는다.
test('existing alias survives rule removal until owned DELETE, new session remains denied',async t=>{
  const {observeRuleRemoval,observeRuleAvailability}=await import('./source_effects_browser.mjs');
  const {verifyDirectSupport,verifyAvailabilityLinks,digest}=await import('../../scripts/internal/current_feature_registry.mjs');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rule-removal-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const tap={tapId:'tap',clientId:'owned-ingress-analysis',refCount:1,route:'webrtc',sourceKind:'file',profileKey:'profile',
    streamKey:'file::'+fs.realpathSync('video/'+channelFile),selectedRuleId:'882202',profileSelectionSource:'query',
    trackingPolicy:{ruleId:'882202',tracker:'lite',effectiveTracker:'lite',specified:true,source:'rule',reid:'off'}};
  const runtime={sourceLifecycle:{httpEgressSessions:1,clientSessionAliases:1,activeAnalysisTaps:1},
    webrtcHttp:{metadataDataChannel:{sessions:[{sessionId:'owned',enabled:true}]}},analysisMatching:{activeTaps:[tap]}};
  Object.assign(runtime.sourceLifecycle,{activeSessions:1,resourceActiveSessions:1,registryActiveStreams:1,resourceActiveStreams:1});
  runtime.debugCounters={sharedStreamSubscriberAddedCount:1,sharedStreamSubscriberRemovedCount:0};
  const id='882220',alias='existing',ruleId='882202',aliasSha256=digest(alias);
  const saved={source:{sourceId:id,enabled:true},view:{sourceId:id,viewId:id,enabled:true,
    allowedOverlayModes:['raw','va-rule'],allowedRuleIds:[ruleId]}};
  const idle={sourceLifecycle:Object.fromEntries(Object.keys(runtime.sourceLifecycle).map(k=>[k,0])),
    webrtcHttp:{metadataDataChannel:{sessions:[]}},analysisMatching:{activeTaps:[]},
    debugCounters:{sharedStreamSubscriberAddedCount:0,sharedStreamSubscriberRemovedCount:0}};
  let source=saved.source,view=saved.view,deleted=false,active=false;
  const request={async fetch(route,{method,data}){
    let status=200,body={ok:true};
    if(route.endsWith('/runtime/status')) body=active?runtime:idle;
    else if(route.endsWith('/sources')) body={sources:[source]};
    else if(route.endsWith('/client/api/views')) body={views:source.enabled&&view.enabled?[view]:[]};
    else if(route.endsWith('/views')) body={views:[view]};
    else if(method==='PUT'&&route.includes('/sources/')) source=data;
    else if(method==='PUT') view=data;
    else if(!source.enabled||!view.enabled){
      status=404;body={error:source.enabled?'PublishedView not found':'PublishedView source is not available'};
    }
    else if(route.endsWith('/session')&&view.allowedRuleIds.includes(data.ruleId)){
      active=true;body={sessionId:alias};
    }
    else if(method==='DELETE') deleted=true;
    else if(route.endsWith('/ice') && deleted){status=404;body={error:'unknown client WebRTC session'};}
    else if(route.endsWith('/ice') && method==='GET') body={candidates:[]};
    else if(route.endsWith('/session')){status=400;body={error:'allowed vaRule is required for va-rule mode'};}
    return {status:()=>status,body:async()=>Buffer.from(JSON.stringify(body)),dispose:async()=>{}};
  }};
  const [admin,operator]=['admin','operator'].map(role=>api(request,'http://127.0.0.1',dir,role));
  const file='source-effects.jsonl',log=path.join(dir,file);
  const append=row=>fs.appendFileSync(log,JSON.stringify(row)+'\n');
  const {generation}=await operator('GET','/client/api/views');
  const {availability}=await observeRuleAvailability({admin,operator,id,saved,generation,remember(){}});
  append({phase:'rule-availability',...availability});
  for(const time of [20,30])append({phase:'allowed-metadata',tap:'tap',clientSha256:digest(tap.clientId),
    rule:ruleId,view:id,source:id,time,aliasSha256});
  const proof=await observeRuleRemoval({admin,operator,id,saved,file:channelFile,alias});
  assert.deepEqual(view.allowedRuleIds,[]);
  append({phase:'rule-return-start',aliases:[aliasSha256]});
  const target='/client/api/views/'+id+'/webrtc/session/'+alias;
  const ref=r=>({id:r.requestId,sha256:r.sha256,status:r.status});
  proof.deleted=ref(await operator('DELETE',target));
  proof.absent=ref(await operator('GET',target+'/ice',404));
  proof.restored=true;
  append({phase:'existing-rule-return',...proof});
  append({phase:'cleanup',mode:'--source-media',cleanup:[],faults:[]});
  const rows=fs.readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line));
  const check=(records,selection='--source-media')=>{
    const raw=Buffer.from(records.map(r=>JSON.stringify(r)).join('\n'));
    const config=Buffer.from(JSON.stringify({selection,ids:['SRC-022'],serverPid:88,auth:'auto',observationInputs:{[file]:digest(raw)}}));
    const candidate={commit:'c',tree:'t'};
    const support={focused:true,receipt:{...candidate,id:'SRC-022',invocationId:'offline',configuration:digest(config)},
      observations:{cases:[{id:'SRC-022',role:'operator',route:'/ops/sources',result:'PASS',normal:{applied:{tap:'tap',ruleId}},boundary:{ruleRemoval:proof,availability}}]}};
    return verifyDirectSupport('RULE-099',support,candidate,name=>name.endsWith(file)?raw:config);
  };
  check(rows);
  for(const feature of ['SRC-011','SRC-020']) {
    // 원본 지문과 대상 값이 같은 경우에도 필요한 경유 링크의 누락과 중복을 거부한다.
    const chain=new Map();
    const put=(id,area,kind,supplements)=>{
      const observed='fixture '+id+area,sha256=digest(observed);
      const focused=id==='SRC-022';
      const receipt={id,area,commit:'c',tree:'t',binary:digest('product'),sdk:digest('sdk'),
        platform:focused?'darwin 27 arm64':'darwin-arm64',invocationId:id+'/'+area,cases:[{id,role:'operator'}]};
      chain.set(id+'/'+area,{sha256,receipt,focused,checks:{[kind]:{observed,supplements}}});
      return {id,area,kind,observed,observationsSha256:sha256,reason:'owned rule contrast'};
    };
    const target=put('SRC-022','actual-ui','boundary',[]);
    const ui=put(feature,'actual-ui','normal',[]);
    const stage=put(feature,'stabilization','normal',[ui,target]);
    verifyAvailabilityLinks(feature,chain);
    for(const id of [feature,'SRC-022']){
      const entry=chain.get(id+'/actual-ui'),original=entry.receipt;
      for(const patch of [{id:'other'},{tree:'other'},{binary:digest('other')},{platform:'linux-x64'},
        {invocationId:feature+'/stabilization'},{cases:[{id,role:'viewer'}]}]){
        entry.receipt={...original,...patch};
        assert.throws(()=>verifyAvailabilityLinks(feature,chain));
      }
      entry.receipt=original;
    }
    chain.get(feature+'/actual-ui').checks.normal.supplements.push(stage);
    assert.throws(()=>verifyAvailabilityLinks(feature,chain),/circular/);
    chain.get(feature+'/actual-ui').checks.normal.supplements=[];
    for(const [link,other] of [[ui,target],[target,ui]]) {
      const item=chain.get(feature+'/stabilization').checks.normal;
      for(const broken of [[],[link,link],[{...link,observed:'changed'}],[{...link,id:'other'}],[{...link,kind:'error'}]]){
        item.supplements=[...broken,other];
        assert.throws(()=>verifyAvailabilityLinks(feature,chain));
      }
      item.supplements=[link,other];
    }
  }
  assert.throws(()=>check(rows.filter(r=>r.phase!=='rule-availability')));
  for(const item of availability.refused)for(const patch of [
    {keyId:'foreign'},{role:'viewer'},{errorSha256:digest('other')},{inputSha256:digest('raw')},{status:403},{disposed:false}
  ])assert.throws(()=>check(rows.map(r=>r.id===item.denied.id?{...r,...patch}:r)));
  assert.throws(()=>check(rows,'--source-rule-only'));
  for(const [key,patch] of [['icePost',{aliasSha256:digest('other')}],['denied',{status:200}],
    ['iceGet',{role:'viewer'}],['absent',{targetSha256:digest('other')}],['deleted',{method:'POST'}]]) {
    assert.throws(()=>check(rows.map(r=>r.id===proof[key].id?{...r,...patch}:r)));
  }
  assert.throws(()=>check(rows.filter(r=>r.phase!=='cleanup')));
});
