// 파일 용도: GStreamer 미디어 소유자의 수명 증거 수락 조건을 검사한다.
import assert from 'node:assert/strict';
import {mediaOwnerGate} from './gstreamer_media_gate.mjs';
const row=(event,extra='')=>'[rtsp-media-owner] id=1 event='+event+' media=0x1 element=0x2 pipeline=0x3 bus=0x4 context=0x5 active=0 messages=1 prepared=1 closing=0 null=0 message=none'+extra;
const fixture=[row('registered').replace('messages=1','messages=0').replace('prepared=1','prepared=0'),row('message-enter').replace('active=0','active=1').replace('prepared=1','prepared=0'),row('message-leave').replace('prepared=1','prepared=0'),row('prepared'),...['closing','disconnected','destroyed'].map(x=>row(x).replace('closing=0','closing=1').replace('null=0','null=1'))].join('\n');
const cases=[];function test(name,fn){try{fn();cases.push({name,pass:true});}catch(e){cases.push({name,pass:false,error:e.message});}}
function reject(name,raw,reason,n=1){test(name,()=>assert.equal(mediaOwnerGate(raw,n).reason,reason));}
test('normal-owner-closed',()=>assert.equal(mediaOwnerGate(fixture,1).pass,true));
test('two-owner-cycles',()=>assert.equal(mediaOwnerGate(fixture+'\n'+fixture.replaceAll('id=1','id=2'),2).pass,true));
reject('missing-evidence','','MEDIA_EVIDENCE_MISSING');
reject('missing-registration',fixture.split('\n').slice(1).join('\n'),'REGISTRATION_MISSING');
reject('missing-destroy',fixture.split('\n').slice(0,-1).join('\n'),'LIFECYCLE_EVENT_COUNT');
reject('missing-disconnect',fixture.split('\n').filter(x=>!x.includes('event=disconnected')).join('\n'),'LIFECYCLE_EVENT_COUNT');
reject('duplicate-register',fixture.split('\n')[0]+'\n'+fixture,'LIFECYCLE_EVENT_COUNT');
reject('critical',fixture+'\nGStreamer-CRITICAL assertion poll != NULL','PRODUCT_OR_ENGINE_ERROR');
reject('product-error',fixture+'\n[gst] pipeline error: broken','PRODUCT_OR_ENGINE_ERROR');
reject('internal-error',fixture+'\nTEST_ENGINE_FAILURE','PRODUCT_OR_ENGINE_ERROR');
reject('install-failed',fixture+'\n[gst] failed to install media message owner','PRODUCT_OR_ENGINE_ERROR');
reject('callback-after-close',fixture.replace('event=disconnected','event=message-enter'),'LIFECYCLE_EVENT_COUNT');
reject('late-complete-callback',fixture+'\n'+row('message-enter').replace('active=0','active=1').replace('messages=1','messages=2')+'\n'+row('message-leave').replace('messages=1','messages=2'),'LIFECYCLE_ORDER');
reject('identity-mismatch',fixture.replace('event=prepared media=0x1','event=prepared media=0x7'),'OWNER_IDENTITY_MISMATCH');
reject('wrong-bin-bus',fixture.replaceAll('pipeline=0x3','pipeline=0x2'),'SDK_PIPELINE_BUS_IDENTITY');
reject('missing-bus',fixture.replaceAll('bus=0x4','bus=0x0').replaceAll('bus=0x0','bus=(nil)'),'SDK_PIPELINE_BUS_IDENTITY');
reject('message-entry-count',fixture.replace('active=1 messages=1','active=1 messages=3'),'MESSAGE_ENTRY');
reject('unclosed-callback',fixture.replace('event=message-leave active=0','event=message-leave active=1').replace('active=0 messages=1 prepared=0','active=1 messages=1 prepared=0'),'MESSAGE_EXIT');
reject('null-not-reached',fixture.replaceAll('null=1','null=0'),'TERMINAL_STATE');
reject('missing-second-cycle',fixture,'OWNER_COUNT',2);
reject('unexpected-product-watch',fixture+'\n[runtime-debug-counter] rtsp.bus-watch.created','PRODUCT_WATCH_NOT_ALLOWED');
reject('bad-counter',fixture.replace('messages=0','messages=UNKNOWN'),'INVALID_COUNTER');
// 실행 종료와 기능 성공만으로는 누락된 수명 증거를 충족할 수 없다.
test('exit-zero-not-enough',()=>{const runtime={exit:0,frames:75,owner:mediaOwnerGate('',2)};assert.equal(runtime.exit===0&&runtime.frames>0&&runtime.owner.pass,false);});
console.log(JSON.stringify({status:cases.every(x=>x.pass)?'PASS':'FAIL',pass:cases.filter(x=>x.pass).length,fail:cases.filter(x=>!x.pass).length,cases},null,2));process.exitCode=cases.every(x=>x.pass)?0:1;
