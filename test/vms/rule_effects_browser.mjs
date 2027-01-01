// 파일 용도: operator 읽기와 명시 저장 구간을 분리하고 실제 탭 정책 및 저장된 EventRecord를 대조한다.
import assert from 'node:assert/strict';
import {revealRule} from './management_browser.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {assertRuleResponseSafe} from '../../scripts/internal/v390_ui_exact_oracle_runtime.mjs';
import {eventually, releasedSubscriptions, roleContext} from './live_browser.mjs';

const tracking = [['lite','off'],['kalman-lite','off'],['bytetrack','off'],['lite','off'],['lite','assist']];
const types = ['presence','enter','exit','line-crossing','line-crossing','line-crossing','line-crossing',
  'intrusion-dwell','re-entry','wrong-direction','intrusion-after-line-crossing','loitering','zone-occupancy'];
const id = n => 'RULE-' + String(n).padStart(3,'0');
const numbers = [...tracking.map((_,i)=>35+i),...types.map((_,i)=>41+i)];
export const ruleEffectIds = [...numbers,77].map(id);
const key = n => String(875000+n);
const motion = 'imports/va_tracking_event_1280x720_30fps_h264.mp4';
const channelFile='imports/va_tracking_event_slow_long_1280x720_30fps_h264.mp4';
const files = ['video/'+motion,'video/'+channelFile,'models/yolo11n.onnx'];
const forbid = ['literalPassword','plaintextCredential','unredactedTokenHash','genericPassSubstitution'];
const hash = value => createHash('sha256').update(value).digest('hex');
const digest = value => hash(JSON.stringify(value));
const catalog = '/ops/api/rules/catalog';
const lab = '/lab/analysis/';
const control = '[data-testid="ops-rules-page"]';
const script = 'test/vms/rule_effects_browser.mjs';

export function validateRuleEffects(features) {
  assert.deepEqual(features.map(f=>f.id),ruleEffectIds);
  for(const f of features) {
    const def=f.definition;
    assert(def.runners.includes(script) && def.oracles.includes(script));
    assert.equal(def.uiCases.length,1);
    const c=def.uiCases[0];
    assert(c.id===f.id && c.role==='operator' && c.route==='/ops/rules' && c.control===(f.id==='RULE-077'?'#opsRulesComposerSave':control));
    assert(def.oracles.includes(c.oracle) && f.files[c.oracle] && f.files[script]);
    for(const token of [...forbid,...['POST','PUT','PATCH','DELETE'].map(m=>m+' '+lab)]) assert(def.expect.error.includes(token));
  }
  for(const file of files) assert(fs.statSync(new URL('../../'+file,import.meta.url)).size>0,file);
}

export function verifyRead({requests,responses,before,after,status,visible}) {
  assert.equal(status,200);
  assert.equal(visible,true);
  assert.deepEqual(after,before,'읽기 중 레지스트리 변경');
  assert(requests.some(r=>r.method==='GET' && r.path==='/ops/rules'));
  assert.deepEqual(requests.filter(r=>r.path.startsWith(lab) && ['POST','PUT','PATCH','DELETE'].includes(r.method)),[]);
  assert(responses.some(r=>r.path==='/ops/rules' && r.status===200));
  assert(responses.some(r=>r.path===catalog && r.status===200));
  for(const r of responses) {
    assert.match(r.sha256,/^[0-9a-f]{64}$/);
    assert.deepEqual(r.excluded,forbid);
  }
  return {requests,responses,before:digest(before),after:digest(after),status,visible,control};
}

export function scan(data,type) {
  assert(/json|text\/html/i.test(type),'검사할 수 없는 응답 형식');
  let value=data;
  if (/json/i.test(type)) {
    try { value=JSON.parse(data); }
    catch { throw new Error('Rule 응답 JSON 파싱 실패'); }
  }
  assertRuleResponseSafe(value,type);
  return {sha256:hash(data),excluded:[...forbid]};
}

// 같은 역할·경로·제어 요소의 독립 판독은 한 번만 수집한다. 탭을 닫은 뒤 요청 전 구간을 검사한다.
async function readOnly(context,base,get,log) {
  const page=await context.newPage(), requests=[], responses=[], failures=[], pending=[];
  const before=registries(await get(catalog));
  page.on('request',r=>requests.push({method:r.method(),path:new URL(r.url()).pathname}));
  page.on('response',r=>{
    const route=new URL(r.url()).pathname,type=r.headers()['content-type']||'';
    if(!type.includes('json') && !type.includes('text/html')) {
      if(route===catalog || route==='/ops/rules') failures.push('unknown response type '+route);
      return;
    }
    pending.push(r.text().then(data=>responses.push({path:route,status:r.status(),...scan(data,type)}))
      .catch(e=>failures.push(e.message)));
  });
  try {
    const loaded=page.waitForResponse(r=>new URL(r.url()).pathname===catalog);
    const nav=await page.goto(base+'/ops/rules');
    await loaded;
    await page.locator(control).waitFor();
    await page.locator('#opsAddEventRuleBtn').waitFor();
    const visible=await page.locator(control).isVisible();
    assert.equal(new URL(page.url()).pathname,'/ops/rules');
    await Promise.all(pending);
    await page.close();
    await Promise.all(pending);
    const after=registries(await get(catalog));
    log({requests,responses,failures,before:digest(before),after:digest(after)});
    assert.deepEqual(failures,[]);
    return verifyRead({requests,responses,before,after,status:nav.status(),visible});
  } finally {if(!page.isClosed()) await page.close();}
}

const polygon=(left,right)=>[{x:left,y:0.05},{x:right,y:0.05},{x:right,y:0.98},{x:left,y:0.98}];
const line=[{x:0.25,y:0.05},{x:0.25,y:0.98}];
const direction=n=>n===46 || n===50?'forward':n===47?'reverse':'any';

// 실제 이동 영상의 양방향 통과선과 중앙 구역을 사용한다. 저장 후에는 형상이나 조건을 바꾸지 않는다.
export function template(n) {
  const type=types[n-41], linear=type==='line-crossing'||n===50;
  const region=linear?{type:'line',points:line,direction:direction(n)}:
    {type:'polygon',points:[42,43].includes(n)?polygon(0.35,0.65):n===49?polygon(0,0.3):polygon(0,1)};
  const rule={id:key(n),enabled:true,analysis:{classes:['person']},ruleKind:n<48?'basic':'scenario',
    event:{type,minConfidence:0.51,minDurationMs:0,region}};
  if(n>=48) rule.scenario={type,enabled:true,presetId:'custom',targetClasses:['person'],cooldownMs:1000,
    ...({
      48:{candidateTimeMs:100,dwellTimeMs:350},
      49:{reEntryMode:'configured-zones',restrictedZoneIds:[key(49)],reEntryZoneIds:[key(42)],reEntryWindowMs:30000},
      50:{allowedDirection:'forward'},
      51:{triggerLine:{id:key(151),points:line,direction:'any'},maxDelayAfterCrossingMs:10000,dwellTimeMs:150},
      52:{minDwellTimeMs:350,maxMovementRadius:0.9,minTrajectoryPoints:3},
      53:{occupancyThreshold:1,minDwellTimeMs:350}
    })[n]};
  return rule;
}

export function checkSaved(n,record,trigger='any') {
  assert.equal(record.id,key(n));
  assert.equal(record.enabled,true);
  if(n<40) {
    const [tracker,reid]=tracking[n-35], policy=record.analysis.trackingPolicy;
    assert.equal(policy.tracker,tracker);
    assert.equal(policy.reid,reid);
    assert.equal(record.templateStart.ruleId,key(41));
  } else {
    const expected=template(n);
    if(n===51) expected.scenario.triggerLine.direction=trigger;
    assert.equal(record.event.type,expected.event.type);
    assert.equal(record.event.minConfidence,0.25);
    assert.deepEqual(record.event.region.points,expected.event.region.points);
    assert.equal(record.event.region.type,expected.event.region.type);
    if(expected.event.region.direction) assert.equal(record.event.region.direction,direction(n));
    if(expected.scenario) {
      for(const [field,value] of Object.entries(expected.scenario)) {
        if(field==='triggerLine') {
          for(const [k,v] of Object.entries(value)) assert.deepEqual(record.scenario[field][k],v);
        } else assert.deepEqual(record.scenario[field],value,id(n)+' '+field);
      }
    }
  }
  return record;
}

async function edit(page,n,base,get,log,trigger='any') {
  const va=n<40, endpoint=lab+(va?'va-rules/':'rules/')+key(n);
  await page.locator(va?'#opsAddVaRuleBtn':'#opsAddEventRuleBtn').click();
  const action=va?'view-va':'view-event-template';
  await page.locator('[data-ops-rule-action="'+action+'"][data-ops-rule-id="'+key(n)+'"]').click();
  await page.locator('#opsRulesComposerSave:enabled').waitFor();
  assert.equal(await page.locator(va?'#opsVaRuleIdInput':'#opsEventRuleIdInput').inputValue(),key(n));
  if(va) {
    const [tracker,reid]=tracking[n-35];
    await revealRule(page.locator('#opsVaRuleTrackerSelect'));
    await page.locator('#opsVaRuleTrackerSelect').selectOption(tracker);
    await page.locator('#opsVaRuleReidSelect').selectOption(reid);
    await page.locator('#opsVaRuleNameInput').fill(id(n));
  } else {
    const type = page.locator('#opsEventRuleTypeSelect');
    if(n<=43) {
      assert.equal(await type.inputValue(),n===41?'enter':'presence');
      await type.selectOption(types[n-41]);
    }
    assert.equal(await type.inputValue(),types[n-41]);
    if(n===51) await page.locator('#opsEventRuleTriggerDirectionSelect').selectOption(trigger);
    await page.locator('#opsEventRuleConfidenceInput').fill('0.25');
    if([44,45,46,47,50].includes(n)) await page.locator('#opsEventRuleLineDirectionSelect').selectOption(direction(n));
  }
  const before=await get(endpoint);
  const [response]=await Promise.all([page.waitForResponse(r=>r.url()===base+endpoint && r.request().method()==='PUT'),
    page.locator('#opsRulesComposerSave').click()]);
  const status=response.status();
  log({id:id(n),endpoint,status});
  assert([200,201].includes(status));
  const sent=response.request().postDataJSON();
  const responseProof=scan(await response.text(),response.headers()['content-type']||'');
  await page.locator('[data-rule-save-progress][data-state="complete"]').waitFor();
  const after=await get(endpoint),record=after[va?'vaRule':'rule'];
  const saved={endpoint,status,before:digest(before),after:digest(after),sent,responseProof,record};
  log({id:id(n),saved});
  assert.notEqual(saved.before,saved.after);
  checkSaved(n,sent,trigger);
  checkSaved(n,record,trigger);
  return saved;
}

export function selectPolicy(n,taps) {
  const [tracker,reid]=tracking[n-35];
  const matches=taps.filter(t=>String(t.trackingPolicy?.ruleId||t.selectedRuleId)===key(n));
  if(!matches.length) return null;
  assert.equal(matches.length,1);
  const p=matches[0].trackingPolicy;
  assert(p.specified===true && p.source==='rule' && p.tracker===tracker && p.effectiveTracker===tracker && p.reid===reid,id(n));
  assert(matches[0].tapId);
  return {tapId:matches[0].tapId,ruleId:key(n),tracker:p.tracker,effectiveTracker:p.effectiveTracker,reid:p.reid,source:p.source,specified:p.specified};
}

async function track(n,api,log) {
  const endpoint='/client/api/views/'+key(8)+'/webrtc/session';
  const created=await api('POST',endpoint,{overlayMode:'va-rule',ruleId:key(n)});
  assert.match(created.sessionId,/^[a-zA-Z0-9_-]+$/);
  const session=endpoint+'/'+created.sessionId;
  try {
    assert(created.offer);
    const samples=[];
    await eventually(async()=>{
      const state=await api('GET','/ops/api/runtime/status');
      const observed=selectPolicy(n,state.analysisMatching.activeTaps);
      if(!observed) {samples.length=0;return false;}
      samples.push({at:Date.now(),observed});
      log({id:id(n),sample:samples.at(-1)});
      return samples.length===3;
    },id(n)+' runtime tracking policy');
    assert.equal(new Set(samples.map(s=>s.observed.tapId)).size,1);
    return {samples};
  } catch(error) {
    log({id:id(n),trackingFailure:error.stack});
    throw error;
  } finally {await api('DELETE',session);log({id:id(n),sessionDeleteAccepted:true});}
}

function eventRule(n) {
  // 재진입 사건은 출발 규칙과 구별되는 도착 영역의 식별자를 사용한다.
  const type=types[n-41], rule=n<48?key(n):type+(n===51?':rule:':':')+key(n===49?42:n);
  return rule;
}

export function eventMatches(n,row) {
  const type=types[n-41], rule=eventRule(n);
  if(row.schema!=='media-server.va.event-record.v1' || row.eventType!==type || !row.eventId || !row.streamId || !Number.isInteger(row.trackId) || row.trackId<=0) return false;
  const actual=row.metadata?.ruleId||row.metadata?.eventRuleId||row.ruleId;
  if(n>=48 && row.scenarioPhase!=='confirmed') return false;
  return String(actual)===rule;
}

// 진단 로그의 장치와 inode가 모두 일치하는 성공 행만 센다.
export function fileLoops(raw,marker) {
  return raw.split('\n').filter(line=>line===marker).length;
}

// 결과 시각만으로 세대를 나누지 않는다. 같은 파일의 EOS seek와 프레임 버퍼 양쪽에 대응해야 한다.
export function bindCrossings(polls,rows,readFrame) {
  let last=-1, cycle=0, index=0, priorSeq=0, serial=-1;
  const epochs=new Map(), generations=new Set(), joined=[];
  for(const [ordinal,poll] of polls.entries()) {
    if (poll.pts==null) {
      assert(!poll.events.length);
      continue;
    }
    assert(Number.isSafeInteger(poll.pts) && poll.pts>=0);
    if (poll.pts<last) {
      assert.equal(poll.loops,cycle+1,'PTS reversed without a distinct accepted EOS seek');
      cycle++;
    }
    last=poll.pts;
    for(const [offset,event] of poll.events.entries()) {
      const row=rows[index++];
      assert(row && row.streamId===poll.source && row.channelId===poll.source);
      const suffix=Number(/^evt_\d+_(\d+)$/.exec(row.eventId)?.[1]);
      assert(Number.isSafeInteger(suffix) && suffix>serial,'non-FIFO dispatch');
      serial=suffix;
      assert.equal(String(row.metadata.ruleId||row.metadata.eventRuleId||row.ruleId),String(event.ruleId));
      assert.equal(row.eventType,event.type);
      assert.equal(row.trackId,event.object.trackId);
      assert.deepEqual(row.metadata.vlmEvidenceRefs.bboxCrop.bbox,event.object.box);
      assert.equal(row.updateTime,Math.floor(poll.pts/1000000));
      const frame=readFrame(row);
      const epoch=frame.streamEpochId;
      assert(epoch && frame.sourceId===row.streamId && frame.channelId===row.channelId);
      assert(Number.isSafeInteger(frame.frameSeq) && frame.frameSeq>=priorSeq && frame.frameSeq>0);
      assert.equal(frame.ptsMs,row.updateTime);
      assert.equal(frame.relativeToEventMs,0);
      if(!epochs.has(cycle)) {
        assert(!generations.has(epoch) && frame.frameSeq>priorSeq,'buffer generation reused');
        generations.add(epoch);
        epochs.set(cycle,epoch);
      }
      assert.equal(epoch,epochs.get(cycle),'unexplained buffer generation change');
      priorSeq=frame.frameSeq;
      joined.push({eventId:row.eventId,rule:event.ruleId,track:row.trackId,ordinal,offset,cycle,frame});
    }
  }
  assert.equal(index,rows.length);
  assert(cycle>0 && epochs.size===cycle+1,'crossings on both sides of EOS not established');
  return joined;
}

function eventFrame(root,row) {
  const dir=path.join(root,row.eventId+'.clip');
  assert.equal(row.clipPath,path.join(dir,'manifest.json'));
  const read=file=>{
    assert.equal(fs.realpathSync(file),file);
    const stat=fs.lstatSync(file);
    assert(stat.isFile() && stat.nlink===1 && stat.uid===process.getuid());
    const body=JSON.parse(fs.readFileSync(file));
    assert.equal(body.eventId,row.eventId);
    assert.equal(body.channelId,row.channelId);
    assert.equal(body.captureWindow.eventMs,row.updateTime);
    return body;
  };
  const clip=read(row.clipPath);
  assert(clip.recorded && clip.captureStatus==='recorded' && clip.streamId===row.streamId);
  assert.equal(clip.frameBundleManifest,path.join(dir,'frame-bundle-manifest.json'));
  const bundle=read(clip.frameBundleManifest);
  assert.equal(bundle.schema,'media-server.va.frame-bundle.v1');
  assert.equal(bundle.sourceId,row.streamId);
  const frames=bundle.frames.filter(f=>f.phase==='event');
  assert.equal(frames.length,1);
  assert.equal(frames[0].frameRef.streamEpochId,bundle.streamEpochId);
  return frames[0].frameRef;
}

// 같은 선을 같은 프레임에서 통과한 사건을 양방향과 단방향별로 대조한다.
export function directionPartition(found,bindings) {
  const generation=row=>{
    if (!bindings) return row.streamEpochId ?? null;
    const bound=bindings.get(row.eventId);
    assert(bound,'unobserved crossing');
    return [row.streamEpochId ?? null,bound.frame.streamEpochId,bound.cycle];
  };
  const tap=found.get(45).tap;
  assert(tap);
  const seen=new Set();
  const positions=new Map();
  function occurrences(n) {
    const group=found.get(n);
    assert.equal(group.tap,tap);
    const sequence=new Map();
    assert(group.records.length);
    for (const row of group.records) {
      assert(eventMatches(n,row) && row.lineId===key(n));
      assert(!seen.has(row.eventId),'reused event ID');
      seen.add(row.eventId);
      assert(row.timeBasis && [row.updateTime,row.timeAnchorUtcMs,row.timeAnchorPtsMs].every(Number.isSafeInteger));
      const identity=JSON.stringify([tap,row.streamId,row.channelId,generation(row),
        row.timeBasis,row.timeAnchorUtcMs,row.timeAnchorPtsMs,row.trackId]);
      const bbox=row.metadata?.vlmEvidenceRefs?.bboxCrop?.bbox;
      assert(bbox && Number.isFinite(bbox.x) && Number.isFinite(bbox.width) && bbox.width>0);
      // 위에서 아래로 향하는 x=.25 선의 왼쪽에 있는 중심점은 양의 방향이다.
      const x=bbox.x+bbox.width/2;
      assert(x!==0.25 && x>=0 && x<=1,'ambiguous crossing centre');
      const occurrence=JSON.stringify([identity,row.updateTime]);
      if (n===45) positions.set(occurrence,[bbox,bindings?.get(row.eventId)?.ordinal]);
      else assert.deepEqual(positions.get(occurrence),[bbox,bindings?.get(row.eventId)?.ordinal],'crossing detection differs');
      if (n===46 || n===47) assert.equal(x<0.25,n===46,'crossing direction differs');
      const times=sequence.get(identity) || [];
      // startTime은 트랙에 속한다. updateTime은 이번 통과의 관측 시각이다.
      // 시각이 겹쳐 대응을 확정할 수 없는 사건은 거부한다.
      assert(!times.length || times.at(-1)<row.updateTime,'ambiguous or reversed crossing');
      times.push(row.updateTime);
      sequence.set(identity,times);
    }
    return sequence;
  }
  const any=occurrences(45), forward=occurrences(46), reverse=occurrences(47);
  assert.deepEqual(any,occurrences(44));
  for(const [identity,times] of any) {
    const f=forward.get(identity)||[],r=reverse.get(identity)||[];
    for(const t of times) assert.notEqual(f.includes(t),r.includes(t),'missing or double direction');
    assert.equal(f.length+r.length,times.length);
  }
  // 역방향 시나리오가 별도로 판별한 통과 방향도 대조한다.
  const witness=found.get(50);
  assert(witness?.tap===tap && witness.records.length);
  for(const row of witness.records) {
    const meta=row.metadata?.eventMetadata;
    assert(eventMatches(50,row) && row.lineId===key(50) && meta?.lineId===key(50) && meta.allowedDirection==='forward' && meta.direction==='reverse');
    const identity=JSON.stringify([tap,row.streamId,row.channelId,generation(row),
      row.timeBasis,row.timeAnchorUtcMs,row.timeAnchorPtsMs,row.trackId]);
    assert(reverse.get(identity)?.includes(row.updateTime),'reverse witness missing');
    if(bindings) assert.deepEqual(positions.get(JSON.stringify([identity,row.updateTime])),
      [row.metadata.vlmEvidenceRefs.bboxCrop.bbox,bindings.get(row.eventId).ordinal]);

  }
}

// 반환된 행 수만큼만 전진한다. 마지막 페이지의 nextOffset은 현재 위치다.
export async function storedEvents(fetchPage) {
  const rows=new Map();
  for (;;) {
    const page=await fetchPage(rows.size);
    assert.equal(page.offset,rows.size);
    assert.equal(page.skippedCorruptLines,0);
    assert.equal(page.partialLineCount,0);
    for (const row of page.records) {
      assert(row.eventId && !rows.has(row.eventId),'missing or duplicate EventRecord identity');
      assert(Number.isFinite(row.startTime) && Number.isFinite(row.updateTime));
      rows.set(row.eventId,row);
    }
    if (!page.hasMore) {
      assert.equal(page.truncated,false);
      assert.equal(page.matchedRecords,rows.size);
      return rows;
    }
    assert(page.records.length && page.nextOffset===rows.size,'invalid EventRecord cursor');
  }
}

export function storageReturned(start,end) {
  assert(end.enabled);
  for (const field of ['failedCount','droppedCount','rotationFailedCount','retentionFailedCount']) {
    assert(Number.isSafeInteger(end[field]));
    assert.equal(end[field],start[field]);
  }
  for (const hook of ['snapshotHook','clipHook']) {
    assert(start[hook].enabled && end[hook].enabled);
    assert.equal(end[hook].failedCount,0);
  }
  return end.queueSize===0 && end.enqueuedCount===end.storedCount+end.failedCount+end.droppedCount &&
    end.storedCount>start.storedCount;
}

// dispatch 응답에는 저장 ID가 없다. 격리 세대에서 새로 확정된 행만 규칙·유형·트랙과 대조한다.
async function records(api,log,runtime) {
  const polls=[],crossing=[44,45,46,47,50];
  const media=fs.realpathSync('video/'+motion);
  const stat=fs.statSync(media,{bigint:true});
  const marker='[file-loop] '+stat.dev+' '+stat.ino+' 1';
  const initial=fs.statSync(runtime.serverLogPath).size;
  const ids=numbers.slice(5), found=new Map(), observed=new Set();
  const signature=(rule,type,track)=>JSON.stringify([String(rule),type,track]);
  const status=()=>api('GET',lab+'event-storage/status');
  const page=offset=>api('GET',lab+'events/records?includeArchives=1&limit=500&offset='+offset);
  const start=await status();
  assert(start.enabled && start.queueSize===0 && start.enqueuedCount===start.storedCount);
  const old=await storedEvents(page);
  for (const row of old.values()) assert(!ids.some(n=>eventMatches(n,row)));
  const tap=await api('POST',lab+'taps?file='+encodeURIComponent(motion)+'&va=1&fps=8&maxQueue=1&trackIds=1&trackTrails=1');
  assert.match(tap.tapId,/^[a-zA-Z0-9_-]+$/);
  const endpoint=lab+'taps/'+tap.tapId;
  const first=new Map();
  const matches=(n,row)=>eventMatches(n,row) &&
    observed.has(signature(eventRule(n),row.eventType,row.trackId));
  let offset=0;
  try {
    // 기존 부하와 36초 저장 관측 한도를 유지한다. 활성 파일은 추가된 행부터 읽고
    // 종료 후에는 고정된 전체 이력에서 같은 사건과 방향별 분할을 다시 확인한다.
    const priorDiagnosticAdmissions=2942;
    const deadline=performance.now()+36000;
    do {
      const dispatched=await api('GET',endpoint+'/events?dispatch=1');
      assert.equal(dispatched.tapId,tap.tapId);
      if(dispatched.hasResult) assert.equal(dispatched.result.sourceKey,'file::'+media);
      const poll={source:dispatched.result?.sourceKey,pts:dispatched.result?.pts,
        loops:fileLoops(fs.readFileSync(runtime.serverLogPath).subarray(initial).toString(),marker),
        events:dispatched.events.filter(e=>crossing.some(n=>String(e.ruleId)===eventRule(n)))};
      log({tap:tap.tapId,ordinal:polls.length,poll});
      polls.push(poll);
      for (const e of dispatched.events) {
        const sample=signature(e.ruleId,e.type,e.object.trackId);
        if (!observed.has(sample)) log({tap:tap.tapId,dispatched:sample});
        observed.add(sample);
      }
      const current=await page(offset);
      assert.equal(current.offset,offset);
      for (const row of current.records) {
        for (const n of ids) {
          if (!first.has(n) && matches(n,row)) {
            first.set(n,row);
            log({id:id(n),firstRecord:row});
          }
        }
      }
      offset+=current.records.length;
      if (first.size===ids.length && current.storage.enqueuedCount-start.enqueuedCount>=priorDiagnosticAdmissions) break;
      await delay(100);
    } while (performance.now()<deadline);
    log({observed:[...first.keys()],missing:ids.filter(n=>!first.has(n))});
    assert.equal(first.size,ids.length,'실제 EventRecord 누락');
  } catch(error) {
    log({dispatchFailure:error.stack});
    throw error;
  } finally {
    await api('DELETE',endpoint);
  }
  const end=await eventually(async()=>{
    const current=await status();
    return storageReturned(start,current) && current;
  },'EventRecord queue');
  log({storage:{start,end}});
  const all=await storedEvents(page);
  for (const id of old.keys()) assert(all.delete(id),'baseline EventRecord disappeared');
  assert.equal(all.size,end.storedCount-start.storedCount,'stored EventRecord count differs');
  for (const n of ids) {
    const sample=first.get(n);
    assert.deepEqual(all.get(sample.eventId),sample,'stored EventRecord changed');
    const records=[...all.values()].filter(row=>matches(n,row));
    assert(records.length);
    found.set(n,{tap:tap.tapId,records});
  }
  for (const n of [44,45,46,47,50]) {
    const rows=[...all.values()].filter(row=>eventMatches(n,row));
    log({tap:tap.tapId,directionRule:n,occurrences:rows.map(row=>({
      eventId:row.eventId,streamId:row.streamId,channelId:row.channelId,trackId:row.trackId,
      lineId:row.lineId,epoch:row.streamEpochId,timeBasis:row.timeBasis,anchors:[row.timeAnchorUtcMs,row.timeAnchorPtsMs],
      start:row.startTime,at:row.updateTime,metadata:row.metadata.eventMetadata,bbox:row.metadata.vlmEvidenceRefs?.bboxCrop?.bbox
    }))});
    assert.deepEqual(found.get(n).records,rows,'undispatched crossing');
  }
  const relevant=[...all.values()].filter(row=>crossing.some(n=>eventMatches(n,row)));
  const joined=bindCrossings(polls,relevant,row=>eventFrame(runtime.artifactPaths.clips,row));
  log({tap:tap.tapId,joined});
  directionPartition(found,new Map(joined.map(r=>[r.eventId,r])));
  return found;
}

function registries(raw) {
  return Object.fromEntries(['profiles','rules','vaRules'].map(k=>[k,raw[k].slice().sort((a,b)=>String(a.id||a.profileId).localeCompare(String(b.id||b.profileId)))]));
}

// 등록된 읽기와 저장은 operator가 수행한다. admin은 격리 입력, 독립 판독과 반환만 담당한다.
export async function checkRuleEffects(browser,{runtime},features,isolateContext,dir) {
  validateRuleEffects(features);
  const base=runtime.httpBase;
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const journal=path.join(dir,'rule-effects.jsonl');
  fs.writeFileSync(journal,'',{flag:'wx',mode:0o600});
  const log=row=>fs.appendFileSync(journal,JSON.stringify({at:new Date().toISOString(),...row})+'\n');
  const inputs=Object.fromEntries(files.map(file=>[file,hash(fs.readFileSync(new URL('../../'+file,import.meta.url)))]));
  log({inputs});
  const contexts=[],owned=[],errors=[],saved=new Map(),effects=new Map(),writes=[];
  let primary,read,baseline,returned,api;
  const sourceId=key(7),viewId=key(8),profileId=key(9);
  try {
    const role=async name=>{
      const entry=await roleContext(browser,runtime,name,isolateContext);
      contexts.push(entry);
      entry.context.on('page',page=>page.on('pageerror',e=>errors.push(e.message)));
      return entry.context;
    };
    const admin=await role('admin'),operator=await role('operator');
    api=async(method,route,data)=>{
      const response=await admin.request.fetch(base+route,{method,data,maxRedirects:0,timeout:5000});
      try {
        assert(response.ok(),method+' '+route+' HTTP '+response.status());
        const text=await response.text();
        return text ? JSON.parse(text) : {};
      } finally {await response.dispose();}
    };
    const get=route=>api('GET',route);
    baseline=registries(await get(catalog));
    const sourceList=(await get('/ops/api/sources')).sources;
    const viewList=(await get('/ops/api/views')).views;
    assert(!sourceList.some(s=>s.sourceId===sourceId || s.file===channelFile || s.source?.file===channelFile));
    assert(!viewList.some(v=>v.viewId===viewId));
    const all=[...numbers.map(key),profileId];
    assert(!Object.values(baseline).flat().some(r=>all.includes(String(r.id||r.profileId))));
    await releasedSubscriptions(admin.request,base);
    read=await readOnly(operator,base,get,log);
    const seed=async(route,data)=>{
      await api('PUT',route,data);
      owned.unshift(route);
    };
    // 채널과 뷰는 이 서버 세대의 임시 저장소에만 만든다. 연결 해제 후 부모가 저장소 반환까지 확인한다.
    await api('POST','/ops/api/sources',{sourceId,displayName:'Rule effects',kind:'file',file:channelFile,enabled:true});
    owned.unshift('/ops/api/sources/'+sourceId);
    await seed(lab+'profiles/'+profileId,{id:profileId,detector:'yolo',fps:6,maxQueue:1,confidence:0.25,nms:0.45,
      inputWidth:640,inputHeight:640,trackingClasses:['person'],enabled:true});
    for(const n of numbers.slice(5)) {
      const initial=structuredClone(template(n));
      if(n<=43) initial.event.type=n===41?'enter':'presence';
      if(n>=44 && n<=47) initial.event.region.direction=n===46?'reverse':'forward';
      await seed(lab+'rules/'+key(n),initial);
    }
    for(const n of numbers.slice(0,5)) {
      await seed(lab+'va-rules/'+key(n),{
        id:key(n),name:'Before '+id(n),enabled:true,priority:n,source:{kind:'file',file:channelFile},
        analysis:{profileId,classes:['person'],trackingPolicy:{tracker:n===35?'kalman-lite':'lite',reid:n===38?'assist':'off'}},
        templateStart:{ruleId:key(41)},binding:{urlMode:'vaRule='+key(n),sourceLocked:true,sourceOverrideAllowed:false},
        event:template(41).event
      });
    }
    await api('POST','/ops/api/views',{sourceId,viewId,displayName:'Rule effects',enabled:true,
      allowedOverlayModes:['raw','va-overlay','va-rule'],allowedRuleIds:numbers.slice(0,5).map(key),defaultRuleId:key(35),
      showDashboard:true,showEvents:true,showMetadataSummary:true,maxTiles:2,clientGroups:['North Wing']});
    owned.unshift('/ops/api/views/'+viewId);
    const page=await operator.newPage();
    page.on('request',r=>{
      const route=new URL(r.url()).pathname;
      if(route.startsWith(lab) && ['POST','PUT','PATCH','DELETE'].includes(r.method())) writes.push(r.method()+' '+route);
    });
    await page.goto(base+'/ops/rules');
    const order=[...numbers.slice(5),...numbers.slice(0,5)];
    for(const n of order) saved.set(n,await edit(page,n,base,get,log));
    // 같은 소유 템플릿에서 방향을 바꾸고 양방향으로 복구한 뒤 발생 이력을 수집한다.
    const directions=[];
    for(const direction of ['forward','reverse','any']) {
      const row=await edit(page,51,base,get,log,direction);
      assert.equal(row.status,200);
      directions.push(row);
    }
    saved.set(77,directions);
    effects.set(77,directions.map(row=>row.record.scenario.triggerLine.direction));
    await page.close();
    assert.deepEqual(writes,[...order,51,51,51].map(n=>'PUT '+saved.get(n).endpoint));
    const failures=[];
    try {
      for(const [n,record] of await records(api,log,runtime)) effects.set(n,record);
    } catch(error) {
      log({recordFailure:error.stack});
      // 소유 탭과 저장 자원이 반환된 경우에만 독립 추적 검사를 계속한다.
      const state=(await get('/ops/api/runtime/status')).sourceLifecycle;
      const storage=await api('GET',lab+'event-storage/status');
      if(state.activeAnalysisTaps!==0 || storage.queueSize!==0 ||
          storage.storedCount!==storage.enqueuedCount || storage.droppedCount || storage.failedCount)throw error;
      failures.push(error);
    }
    for(const n of numbers.slice(0,5)) {
      try { effects.set(n,await track(n,api,log)); }
      catch(error) {
        log({trackFailure:n,error:error.stack});
        if((await get('/ops/api/runtime/status')).sourceLifecycle.activeAnalysisTaps!==0) throw error;
        failures.push(error);
      }
    }
    await eventually(async()=>{
      const state=(await get('/ops/api/runtime/status')).sourceLifecycle;
      return state.activeSessions===0 && state.resourceActiveSessions===0 && state.activeAnalysisTaps===0;
    },'분석 탭·세션 반환',15000);
    log({released:await releasedSubscriptions(admin.request,base)});
    if(failures.length)throw new AggregateError(failures,failures[0].message);
  } catch(error) {
    primary=error;
    log({firstFailure:error.stack,writes});
  } finally {
    for(const route of owned) {
      try {await api('DELETE',route);log({removed:route});}
      catch(error) {errors.push(route+' '+error.message);}
    }
    if(baseline) {
      try {
        const final=registries(await api('GET',catalog));
        returned={before:digest(baseline),after:digest(final)};
        assert.deepEqual(final,baseline);
        for(const [kind,field,ownedId] of [['sources','sourceId',sourceId],['views','viewId',viewId]]) {
          const rows=(await api('GET','/ops/api/'+kind))[kind].filter(r=>r[field]===ownedId);
          assert(rows.every(r=>r.enabled===false),kind+' still active');
          returned[kind]=rows.length?'disabled until isolated directory cleanup':'absent';
        }
      } catch(error) {errors.push('등록 상태 반환 '+error.message);}
    }
    for(const {context,blocked} of contexts) {
      try {await context.close();assert.deepEqual(blocked,[]);}
      catch(error) {errors.push(error.message);}
    }
    log({returned,errors,writes});
  }
  if(primary) throw primary;
  assert.deepEqual(errors,[]);
  return features.map(f=>{
    const n=Number(f.id.slice(5)),c=f.definition.uiCases[0];
    assert(saved.has(n) && effects.has(n) && returned);
    return [{...c,result:'PASS',oracleSha256:f.files[c.oracle],
      normal:{inputs,saved:saved.get(n),effect:effects.get(n),returned},error:read,
      boundary:{role:c.role,route:c.route,control,status:read.status,visible:read.visible}}];
  });
}
