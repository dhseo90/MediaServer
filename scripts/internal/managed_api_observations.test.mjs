// 파일 용도: 외부 서버 없이 API 관측의 정보 경계와 종료 실패 전파를 확인한다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {observeResponse,stopOwnedApi} from './managed_api_observations.mjs';

test('관측은 명시 실행에서만 순서와 공개 값을 남긴다', t => {
  const previous = process.env.MEDIA_SERVER_API_OBSERVATIONS;
  t.after(() => {
    if (previous === undefined) delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
    else process.env.MEDIA_SERVER_API_OBSERVATIONS = previous;
  });
  const output = t.mock.method(console,'log',() => {});
  const bytes = Buffer.from(JSON.stringify({items:[{sourceId:'2',enabled:false},{sourceId:'1'}],
    authorization:'PRIVATE',credentials:{id:'PRIVATE'},token:12,description:'PRIVATE'}));
  const record = () => observeResponse('POST','/session/PRIVATE?path=PRIVATE',403,bytes,{
    mime:'Application/JSON; boundary=PRIVATE',role:'development-off',
    request:JSON.stringify({sourceIds:['2','1'],dryRun:true,file:'PRIVATE',url:'PRIVATE',
      headers:{id:'PRIVATE'},description:'PRIVATE',credentials:{id:'PRIVATE'},candidate:'PRIVATE'}),
  });
  delete process.env.MEDIA_SERVER_API_OBSERVATIONS;
  record();
  assert.equal(output.mock.callCount(),0);
  process.env.MEDIA_SERVER_API_OBSERVATIONS = '1';
  record();
  const text = output.mock.calls[0].arguments[0];
  assert(!text.includes('PRIVATE'));
  const row = JSON.parse(text);
  assert.deepEqual(row.observed,{items:[{sourceId:'2',enabled:false},{sourceId:'1'}]});
  assert.equal(row.status,403);
  assert.equal(row.mime,'application/json');
  assert.equal(row.role,'development-off');
  assert.deepEqual(row.request,{sourceIds:['2','1'],dryRun:true});
  assert.equal(row.length,bytes.length);
  assert.match(row.sha256,/^[a-f0-9]{64}$/);
});

test('자연스러운 정상 종료만 허용하고 강제 정리와 조기 종료를 거부한다', async () => {
  const child = (code,ignore) => Object.assign(new EventEmitter(),{
    exitCode:null,signalCode:null,signals:[],
    kill(signal) {
      this.signals.push(signal);
      if (ignore && signal === 'SIGTERM') return true;
      this.exitCode = code;
      this.signalCode = code === null ? signal : null;
      this.emit('exit',this.exitCode,this.signalCode);
      return true;
    },
  });
  await stopOwnedApi(child(0),[],1000);
  for (const code of [1,null]) await assert.rejects(stopOwnedApi(child(code),[],1000),/did not exit normally/);
  const early = child(0);
  early.exitCode = 0;
  await assert.rejects(stopOwnedApi(early,[],1000),/did not exit normally/);
  assert.deepEqual(early.signals,[]);
  const forced = child(0,true);
  await assert.rejects(stopOwnedApi(forced,[],5),/did not exit normally/);
  assert.deepEqual(forced.signals,['SIGTERM','SIGKILL']);
});
