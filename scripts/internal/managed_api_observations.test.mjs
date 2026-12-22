// 파일 용도: 외부 서버 없이 API 관측의 정보 경계와 종료 실패 전파를 확인한다.
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import test from 'node:test';
import {videoStarts,metadataShape,rejectedTrackerObservation,observeResponse,stopOwnedApi} from './managed_api_observations.mjs';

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

test('저장한 VA 규칙에서 tracker 조합만 바꾼 거부와 완전한 재조회를 대조한다',()=>{
  const prior={id:'812',priority:20,analysis:{classes:['person'],trackingPolicy:{tracker:'lite',reid:'off'}}};
  const changed=structuredClone(prior);
  changed.analysis.trackingPolicy={tracker:'none',reid:'assist'};
  const response={status:400,json:{error:'vaRule analysis.trackingPolicy.reid must be off when tracker is none'}};
  const check=(input,refused,after)=>rejectedTrackerObservation('812',prior,prior,input,refused,after);
  const record=check(changed,response,structuredClone(prior));
  assert.equal(record.priorSha256,record.readbackSha256);
  for(const input of [prior,{...changed,id:'813'},{...changed,priority:21}]) assert.throws(()=>check(input,response,prior));
  for(const after of [null,changed,{...prior,priority:30}]) assert.throws(()=>check(changed,response,after));
  for(const refused of [{...response,status:200},{status:400,json:{error:'other'}}]) {
    assert.throws(()=>check(changed,refused,prior));
  }
});

test('owned token fixture and retained POST original use separate roots', async t => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const {ensureAuthStoreExists, prepareSourceRegistryFixture, retainedPostPath} = await import('./managed_api_observations.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'owned-token-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const state = fs.mkdtempSync(path.join(root, 'state-'));
  const {usersFile:filePath,sourceFile,viewFile,eventFile} = prepareSourceRegistryFixture(state,['1','900000','999999']);
  assert.equal(filePath,path.join(state,'users.json'));
  assert.equal(JSON.parse(fs.readFileSync(sourceFile)).sources[0].enabled,false);
  assert.equal(JSON.parse(fs.readFileSync(viewFile)).views[0].sourceId,'900000');
  assert.deepEqual(fs.readFileSync(eventFile,'utf8').trim().split('\n').map(line=>JSON.parse(line).streamId),['1','900000','999999']);
  assert.deepEqual(JSON.parse(fs.readFileSync(filePath)), {users:[], invites:[], accessRequests:[]});
  assert.equal(fs.statSync(filePath).mode & 0o777, 0o600);
  assert.throws(() => ensureAuthStoreExists({filePath, existed:false}), {code:'EEXIST'});
  const retained = retainedPostPath(state);
  assert.equal(fs.realpathSync(path.dirname(path.dirname(retained))), fs.realpathSync(root));
  assert.notEqual(fs.realpathSync(path.dirname(retained)), fs.realpathSync(state));
  assert.equal(fs.statSync(path.dirname(retained)).mode & 0o777, 0o700);
  assert.throws(() => retainedPostPath(state, path.join(state, 'original.json')));
  assert.throws(() => retainedPostPath(state, 'relative.json'));
  assert.equal(retainedPostPath(state, retained), retained);
  fs.writeFileSync(retained,'preserved first observation',{mode:0o600});
  assert.throws(() => retainedPostPath(state, retained), /already exists/);
  assert.equal(fs.readFileSync(retained,'utf8'),'preserved first observation');
});

test('wire metadata scans nested fields before projection and retains no values',()=>{
  const frame={tracks:[{label:'person'}],events:[],schema:'test'};
  assert.deepEqual(metadataShape(frame),{keys:['events','schema','tracks'],forbidden:0});
  frame.tracks.push({headers:{authorization:'Bearer offline'},body:'<script>test</script>'});
  assert.deepEqual(metadataShape(frame),{keys:['events','schema','tracks'],forbidden:2});
});

test('제품 시작 순서와 중복을 보존하고 트랙 없는 타 세션은 사용할 수 없다',()=>{
  const row=(id,track)=>'[webrtc-egress] start session='+id+' video_track='+track+' audio_track=';
  const data=Buffer.from(['unrelated',row('s1','video1'),row('s2',''),row('s3','video1'),row('s1','video1')].join('\n'));
  const tracks=videoStarts(data);
  assert.equal(tracks.length,3);
  assert.deepEqual(tracks[0],tracks[2]);
  assert.equal(tracks[0].track,tracks[1].track);
  assert.notEqual(tracks[0].session,tracks[1].session);
  assert(!JSON.stringify(tracks).includes('video1'));
});
