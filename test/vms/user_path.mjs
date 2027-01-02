// 파일 용도: 독립 사용자의 관측 일지. 기존 성공 판정과 대조하기 전에 요청별 원본과 실제 조작을 분리해 봉인한다.
import assert from 'node:assert/strict';
import {dashboardTarget} from './dashboard_navigation.mjs';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';

const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p));
const now=()=>String(process.hrtime.bigint());
const modes=['media','cameras','people','rules','incidents','dashboard','access'].map(x=>'user-'+x);
const file=(dir,name,data)=>{
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data));
  fs.writeFileSync(path.join(dir,name),bytes,{mode:0o600,flag:'wx'});
  return {name,sha256:digest(bytes),bytes:bytes.length};
};
// 보완 사유에 따라 승인된 부분집합만 허용한다. 원 관측과 서로 바꾸지 않는다.
const roleSelection={
  "user-cameras": "SRC-029 SRC-066 SRC-067 SRC-068 UI-073 UI-074 UI-075 UI-109",
  "user-incidents": "EVT-004 EVT-007 EVT-016 EVT-017 EVT-018 EVT-019 EVT-020 EVT-021 EVT-022 EVT-028 EVT-030 EVT-031 EVT-036 EVT-037 EVT-038 EVT-056 EVT-057 SAFE-045 SAFE-058 SAFE-059 SAFE-060 SAFE-104 UI-014 UI-032 UI-035 UI-037 UI-039 UI-040 UI-042 UI-045 UI-051 UI-062 UI-063 UI-064 UI-065 UI-066 UI-067 UI-069 UI-070 UI-071",
  "user-dashboard": "EVT-001 EVT-003 EVT-023 EVT-024 EVT-025 EVT-026 EVT-048 EVT-058 UI-020 UI-023 UI-025 UI-029 UI-081 UI-095 UI-105",
  "user-access": "CLIENT-041 CLIENT-042 SAFE-019 SAFE-020 SAFE-021 SAFE-024 SAFE-028 SAFE-033 SAFE-042 SAFE-046 SAFE-047 SAFE-048 SAFE-049 SAFE-050 SAFE-055 SAFE-056 SAFE-062 SAFE-065 SAFE-066 SAFE-068 SAFE-069 SAFE-098 SAFE-105 SAFE-106 SAFE-107 SAFE-108 SAFE-109 SAFE-111 SAFE-117 SAFE-118 SAFE-121 SAFE-122 SAFE-130 SAFE-131 SAFE-132 SAFE-140 UI-019 UI-021",
  "user-rules": "RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050 RULE-051 RULE-052 RULE-053",
  "user-media": "SRC-002 SRC-004 SRC-005 SRC-003"
};
// 각 실제 사용 경로에서 결손을 보완하는 대상과 기존 관측을 구분한다.
const effectSelection={
  "user-rules": "RULE-014 RULE-015 RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050 RULE-051 RULE-052 RULE-053 RULE-054 RULE-055 RULE-056 RULE-057 RULE-058 RULE-059 RULE-060 RULE-061 RULE-062 RULE-063 RULE-064",
  "user-cameras": "CLIENT-001 CLIENT-005 CLIENT-011 CLIENT-022 CLIENT-023 CLIENT-024 CLIENT-025 CLIENT-027 CLIENT-028 CLIENT-029 CLIENT-031 CLIENT-032 CLIENT-040 SAFE-031 SRC-038 UI-068 UI-072 UI-077 UI-083 UI-084 UI-103",
  "user-incidents": "UI-014 UI-039"
};
// 기존 축의 접근 전후와 채널 대조를 보완하는 요청만 배정한다.
const incidentTargets={
  "EVT-042":["#opsIncidentTimelineGraphRows [data-incident-timeline-node]"],
  "EVT-043":["#opsIncidentBriefRows [data-incident-brief-card]"],
  "EVT-044":["#opsSimilarIncidentRows [data-similar-incident-group]"],
  "EVT-050":["#opsIncidentTriageBoardRows [data-incident-triage-card]"],
  "EVT-051":["#opsIncidentDecisionScorecardRows [data-incident-decision-scorecard-event]"],
  "EVT-052":["#opsOperationalActionPackRows [data-operational-action-pack-event]"],
  "EVT-053":["#opsRuleWhatIfPreviewRows [data-rule-what-if-preview-event]"],
  "EVT-054":["#opsOperatorOutcomeMemoryRows [data-operator-outcome-memory-event]"],
  "EVT-055":["#opsIncidentActionReadinessQueueRows [data-incident-action-readiness-event]"],
  "EVT-056":["#opsApprovalGatedRuleDraftReadinessRows [data-approval-gated-rule-draft-event]"],
  "EVT-057":["#opsEvidenceIntakeFieldReadinessRows [data-evidence-intake-field-event]"],
  "EVT-064":["#opsV320ResolutionQueue [data-v320-resolution-event]", "article[data-v320-resolution-detail]","[data-v320-resolution-timeline-marker]"],
  "EVT-065":["#v320EvidenceQualityGrid[data-v320-evidence-quality]"],
  "EVT-066":["#v320SourceReliabilityGrid[data-v320-source-reliability]"],
  "EVT-067":["#v320AiReviewQualityGrid[data-v320-ai-review-quality]"],
  "EVT-069":["#v320ActionReadinessChecklistGrid[data-v320-action-readiness-checklist]"],
  "EVT-071":["#v330IncidentSourceCorrelationGrid[data-v330-incident-source-correlation]"],
  "EVT-072":["#v330OperatorRecheckRecoveryQueueGrid[data-v330-operator-recheck-recovery-queue]"],
  "UI-040":["#opsIncidentTimelineGraphRows [data-incident-timeline-node]"],
  "UI-041":["#opsIncidentBriefRows [data-incident-brief-card]"],
  "UI-042":["#opsSimilarIncidentRows [data-similar-incident-group]"],
  "UI-050":["#opsIncidentTriageBoardRows [data-incident-triage-card]"],
  "UI-051":["#opsIncidentDecisionScorecardRows [data-incident-decision-scorecard-event]"],
  "UI-052":["#opsOperationalActionPackRows [data-operational-action-pack-event]"],
  "UI-053":["#opsRuleWhatIfPreviewRows [data-rule-what-if-preview-event]"],
  "UI-054":["#opsOperatorOutcomeMemoryRows [data-operator-outcome-memory-event]"],
  "UI-055":["#opsIncidentActionReadinessQueueRows [data-incident-action-readiness-event]"],
  "UI-057":["#opsEvidenceIntakeFieldReadinessRows [data-evidence-intake-field-event]"],
  "UI-062":["#opsV320ResolutionQueue [data-v320-resolution-event]", "article[data-v320-resolution-detail]","[data-v320-resolution-timeline-marker]"],
  "UI-063":["#v320EvidenceQualityGrid[data-v320-evidence-quality]"],
  "UI-067":["#v320ActionReadinessChecklistGrid[data-v320-action-readiness-checklist]"],
  "UI-069":["#v320ResolutionSearchMetricsGrid"],
  "UI-071":["#v330OperatorRecheckRecoveryQueueGrid[data-v330-operator-recheck-recovery-queue]"]
};
const scopeSelection={
  "user-rules": "RULE-049 RULE-053",
  "user-incidents": "EVT-042 EVT-043 EVT-044 EVT-050 EVT-051 EVT-052 EVT-053 EVT-054 EVT-055 EVT-056 EVT-057 EVT-064 EVT-065 EVT-066 EVT-067 EVT-069 EVT-071 EVT-072 UI-040 UI-041 UI-042 UI-050 UI-051 UI-052 UI-053 UI-054 UI-055 UI-057 UI-062 UI-063 UI-067 UI-069 UI-071",
  "user-people": "AUTH-004 AUTH-033 UI-007 UI-008",
  "user-cameras": "CLIENT-022 UI-047",
  "user-access": "SAFE-054"
};
const surfaceSelection={
  'user-dashboard':['VMS-BUNDLE'],'user-incidents':['VMS-REVIEW'],
  'user-people':['AUTH-004','AUTH-014','AUTH-015'],'user-cameras':['UI-047']
};
const actorSelection={
  "user-access": "CLIENT-041 CLIENT-042 SAFE-015 SAFE-019 SAFE-020 SAFE-021 SAFE-024 SAFE-028 SAFE-033 SAFE-042 SAFE-046 SAFE-047 SAFE-048 SAFE-049 SAFE-050 SAFE-054 SAFE-055 SAFE-062 SAFE-065 SAFE-066 SAFE-067 SAFE-068 SAFE-069 SAFE-098 SAFE-105 SAFE-106 SAFE-107 SAFE-108 SAFE-109 SAFE-111 SAFE-117 SAFE-118 SAFE-121 SAFE-122 SAFE-130 SAFE-131 SAFE-132 SAFE-140 UI-019",
  "user-incidents": "UI-038 UI-052 UI-055 UI-067 UI-080",
  "user-dashboard": "EVT-003 EVT-058 UI-088 UI-089 UI-093 UI-098 UI-099 UI-100 UI-101 UI-102 UI-104 UI-106"
};
const actorRanges={
  ne:'CLIENT-041 CLIENT-042 SAFE-015 SAFE-021 SAFE-042 SAFE-046 SAFE-047 SAFE-048 SAFE-049 SAFE-054 SAFE-055 SAFE-062 SAFE-065 SAFE-066 SAFE-068 SAFE-069 SAFE-098 SAFE-106 SAFE-107 SAFE-108 SAFE-109 SAFE-111 SAFE-118 SAFE-130 UI-038 UI-052 UI-055 UI-067 UI-080 UI-088 UI-093 UI-102 UI-106',
  n:'SAFE-019 SAFE-020 SAFE-024 SAFE-028 SAFE-050 SAFE-105 SAFE-117 SAFE-121 SAFE-122 SAFE-131 SAFE-132 SAFE-140 UI-019',
  nb:'SAFE-033',
  neb:'SAFE-067 EVT-003 EVT-058',
  e:'UI-089 UI-098 UI-099 UI-100 UI-101 UI-104'
};
// 이미 판정한 축은 재방문 묶음의 대상에 추가하지 않는다.
const editorIds='RULE-006 RULE-009 RULE-013 RULE-018 RULE-020 RULE-022 RULE-024 RULE-025 RULE-033 RULE-035 RULE-036 RULE-037 RULE-038 RULE-039 RULE-040 RULE-066 RULE-070 RULE-073 RULE-074 RULE-076 RULE-077 RULE-092 RULE-093 RULE-094 RULE-095 RULE-096 RULE-097 RULE-098 RULE-100 RULE-102 RULE-104 RULE-111 SAFE-038 UI-012 UI-036 UI-049 UI-056 UI-110'.split(' ');
const editorOnly=log=>log.observationOnly==='editor-evidence';
const editorMatrix=id=>/^RULE-(09[2-8]|100)$/.test(id);
function editorAxes(id,reason){
  assert(editorIds.includes(id));
  const ranges={
    '규칙 화면과 선택 전 원본':'neb',
    '직접 편집과 저장 결과':'n',
    '획득한 참조와 삭제 확인':'n',
    '분석 규칙 선택과 실제 재생':'n',
    '서식과 도형의 실제 연결':'n',
    '취소와 영속 원본 대조':'ne',
    '후보 조회와 폼 반영':'neb',
    '저장 전 승인 대기와 이동':'ne',
    '시청자 작업 경계':'e',
    '새로고침과 읽기 전용 경계':'b',
    '시나리오 검토 링크':'n'
  };
  const matrix=editorMatrix(id);
  const match=matrix&&stepDefinitions.find(([ids,,key])=>ids.split(' ').includes(id)&&
    (key.endsWith(' ')?reason.startsWith(key):reason===key));
  const codes=matrix?match&&match[1].map(axis=>axis[0]).join(''):ranges[reason];
  assert(codes,'편집 관측의 미등록 구간 '+id+' '+reason);
  const target=['RULE-111','SAFE-038'].includes(id)?'neb':id==='RULE-104'?'ne':
    id==='RULE-097'?'b':['RULE-013','RULE-092','RULE-093','RULE-095','RULE-098','UI-036'].includes(id)?'nb':'n';
  return ['normal','error','boundary'].filter(axis=>target.includes(axis[0])&&codes.includes(axis[0]));
}
const actorOnly=log=>log.observationOnly==='actor-evidence'||editorOnly(log)&&!editorMatrix(log.id);
function actorAxes(id,reason){
  const rules={
    '지정 운영자 문서와 상태 조회':'n',
    '좁은 화면의 두 테마와 초점':'n',
    '업무 화면의 재조회와 대상 대조':'neb',
    '비전송 미리보기와 모의 이력':'ne',
    '외부 동의 전후와 해제':'n',
    '사건 원본에 연결된 시간 범위':'neb',
    '접힌 진단의 펼침과 닫기':'nb',
    '탐색 자료 적용 전후와 자격 증명 차단':'ne',
    '공개용 발급과 시청 영역 비노출':'n',
    '동일 경로의 시청자 거부':'eb',
    '허용된 시청 화면의 동일 역할 유지':'neb',
    '운영자 화면으로 복귀와 원장 대조':'neb'
  };
  const ranges=Object.entries(actorRanges).filter(([,ids])=>ids.split(' ').includes(id));
  assert.equal(ranges.length,1);
  assert(Object.hasOwn(rules,reason));
  return ['normal','error','boundary'].filter(k=>ranges[0][0].includes(k[0])&&rules[reason].includes(k[0]));
}
const relationSelection={
  'user-rules':'RULE-092 RULE-093 RULE-094 RULE-095 RULE-096 RULE-097 RULE-098 RULE-100 RULE-101 RULE-102 RULE-103 UI-049',
  'user-incidents':'EVT-049','user-access':'SAFE-056'
};
const crossZone=a=>['EVT-049','SAFE-056','RULE-103'].includes(a.id);
const relation=log=>log.observationOnly==='relationship-evidence'||editorOnly(log)&&editorMatrix(log.id);
const surfaceOnly=log=>log.observationOnly==='surface-evidence';
const scoped=log=>actorOnly(log)||relation(log)||log.observationOnly==='scope-evidence'||surfaceOnly(log);
const effectsEnabled=log=>log.observationOnly==='effect-evidence'||scoped(log);
const follow=kind=>kind==='editor-evidence'||kind==='actor-evidence'||kind==='relationship-evidence'||kind==='role-evidence'||kind==='effect-evidence'||kind==='scope-evidence'||kind==='surface-evidence';
const segmented=kind=>kind==='axis-evidence'||follow(kind);
export function criteria(root,mode){
  const bytes=fs.readFileSync(path.join(root,'paths.json')), planInput=JSON.parse(bytes);
  const key=digest(bytes);
  assert.equal(read(path.join(root,'plan.json')).tools['paths.json'],key);
  const approval=read(path.join(root,'approval.json')),supplement=approval.supplement;
  assert.equal(approval.userPaths,key);
  const table=supplement===undefined?planInput:JSON.parse(planInput.original);
  if(supplement!==undefined)assert.equal(digest(planInput.original),supplement.criteria);
  const ids=read('test/fixtures/current_feature_registry.json').features.filter(f=>f.areas.includes('actual-ui')).map(f=>f.id);
  assert.equal(ids.length,440);
  assert.deepEqual(table.areas.map(x=>x.id).sort(),ids.sort());
  for(const a of table.areas){
    assert(Array.isArray(a.visit)&&a.visit.every(v=>['admin','viewer','operator','anonymous'].includes(v.role)&&
      /^\/[a-z/-]+$/.test(v.route)&&typeof v.control==='string'&&v.action));
    assert(a.id.startsWith('VMS-')?a.visit.length>0:a.visit.length===0);
    assert(modes.includes(a.batch)&&['admin','operator','viewer','anonymous'].includes(a.role));
    assert(/^\/[a-z/-]+$/.test(a.route)&&/^[A-Z0-9-]+$/.test(a.id));
    assert.deepEqual(a.conditions.map(c=>c.key).sort(),['boundary','error','normal'].map(k=>a.id+'/actual-ui/'+k));
    for(const c of a.conditions)for(const f of ['source','requirement','forbidden','input','method','judge','restore'])assert(c[f]?.trim());
  }
  // 보완 실행도 전체 기준표를 유지하고 사전 승인에 명시된 영향 대상만 방문한다.
  let areas=table.areas.filter(a=>a.batch===mode);
  if(supplement!==undefined){
    assert.equal(supplement.mode,mode);
    assert(/^[a-f0-9]{64}$/.test(supplement.firstMap));
    assert(Array.isArray(supplement.ids)&&supplement.ids.length<areas.length);
    areas=areas.filter(a=>supplement.ids.includes(a.id));
    assert.deepEqual(areas.map(a=>a.id),supplement.ids);
    assert.deepEqual(planInput.areas,areas);
    if(supplement.observation!==undefined){
      if(supplement.observation==='editor-evidence'){
        assert.equal(mode,'user-rules');assert.deepEqual(supplement.ids,editorIds);
      }else if(supplement.observation==='actor-evidence'){
        assert.deepEqual(supplement.ids,actorSelection[mode]?.split(' '));
      }else if(supplement.observation==='relationship-evidence'){
        assert.deepEqual(supplement.ids,relationSelection[mode]?.split(' '));
      }else if(supplement.observation==='surface-evidence'){
        assert.deepEqual(supplement.ids,surfaceSelection[mode]);
      }else if(supplement.observation==='scope-evidence'){
        assert.deepEqual(supplement.ids,scopeSelection[mode]?.split(' '));
      }else if(supplement.observation==='effect-evidence'){
        assert.deepEqual(supplement.ids,effectSelection[mode]?.split(' '));
      }else if(supplement.observation==='role-evidence'){
        assert.deepEqual(supplement.ids,roleSelection[mode]?.split(' '));
      }else if(supplement.observation==='axis-evidence'){
        const targets={'user-media':['SRC-002','SRC-004','SRC-005','SRC-003'],
          'user-people':['AUTH-005','AUTH-006','AUTH-012','AUTH-013','UI-001','UI-002'],
          'user-incidents':['EVT-049','UI-014','UI-032','UI-035','UI-039','UI-045','UI-046'],
          'user-rules':['RULE-041','RULE-042','RULE-043','RULE-044','RULE-045','RULE-046','RULE-047','RULE-048','RULE-049','RULE-050','RULE-051','RULE-052','RULE-053','RULE-093','RULE-094','RULE-096','UI-036','UI-056','UI-110'],
          'user-access':['SAFE-054','UI-018','UI-021'],
          'user-cameras':['SRC-066','UI-047','UI-109'],
          'user-dashboard':['UI-009','UI-020','UI-025','UI-028','UI-029','UI-030','UI-034']};
        assert.deepEqual(supplement.ids,targets[mode]);
      }else if(supplement.observation==='display-binding'){
        const targets={'user-cameras':['CLIENT-014','CLIENT-015','CLIENT-016','CLIENT-017'],
          'user-people':['AUTH-005','AUTH-006','UI-002','VMS-AUTH'],'user-dashboard':['UI-026','UI-028'],
          'user-rules':['RULE-104','RULE-111','SAFE-038','UI-036']};
        assert.deepEqual(supplement.ids,targets[mode]);
      }else if(supplement.observation==='control-followup'){
        const targets={'user-media':['VMS-SEARCH'],'user-rules':['RULE-016','RULE-069'],'user-cameras':['CLIENT-010','CLIENT-020'],
          'user-dashboard':['UI-005','VMS-BUNDLE','VMS-SHELL'],'user-access':['SAFE-042']};
        assert.deepEqual(supplement.ids,targets[mode]);
      }else if(supplement.observation==='assignment-scope'){
        assert.equal(mode,'user-people');
        assert.deepEqual(supplement.ids,['VMS-USERS']);
      }else if(supplement.observation==='access-window'){
        assert.equal(mode,'user-people');
        assert.deepEqual(supplement.ids,['AUTH-023','VMS-AUTH','VMS-USERS']);
      }else{
        assert.equal(supplement.observation,'release-target');
        assert(['user-access','user-incidents'].includes(mode));
        const targets=mode==='user-access'?['SAFE-050']:['EVT-049','EVT-052','UI-043','UI-044','UI-052','UI-059','UI-060','VMS-EVENTS'];
        assert.deepEqual(supplement.ids,targets);
      }
    }
  }
  assert(areas.length);
  return {areas,key};
}
export function readCollection(dir,proof,mode){
  const {areas,key}=criteria(path.dirname(dir),mode);
  const cycle=read(path.join(dir,'cycle-1.json')),base=path.join(dir,'cycle-1');
  assert.equal(cycle.primaryPid,proof.primaryPid);
  for(const [k,v] of Object.entries(proof.identity))assert.deepEqual(cycle[k],v);
  assert.equal(proof.identity.invocation,proof.invocation);
  assert.deepEqual(proof.cycles,[1]);
  assert.equal(proof.cleanup.status,'PASS');
  assert(!proof.failure && proof.iceReturned && proof.serverReturned && proof.directoryReturned);
  const load=(name,sha)=>{
    assert.equal(path.basename(name),name);
    const p=path.join(base,name);
    assert(fs.lstatSync(p).isFile());
    const data=fs.readFileSync(p);
    assert.equal(digest(data),sha);
    return data;
  };
  const feature=cycle.features[mode], batch=JSON.parse(load(mode+'.json',feature.rawSha256));
  assert.equal(batch.criteria,key);
  assert.equal(batch.mode,mode);
  const journal=load('progress.jsonl',batch.progress);
  assert.equal(batch.invocation,proof.invocation);
  assert.deepEqual(batch.records.map(r=>r.id),areas.map(a=>a.id));
  let sharedSetup;
  for(const [i,r] of batch.records.entries()){
    const log=JSON.parse(load(r.id+'.json',r.sha256));
    assert.equal(log.id,r.id);
    assert.equal(log.invocation,proof.invocation);
    assert.equal(log.criteria,key);
    assert.deepEqual(log.keys,areas[i].conditions.map(c=>c.key));
    assert(log.actions.length||log.errors.length);
    const observation=read(path.join(path.dirname(dir),'approval.json')).supplement?.observation;
    if(segmented(observation)){
      assert.equal(log.observationOnly,observation);
      const spans=journal.toString('utf8').trim().split('\n').map(line=>JSON.parse(line))
        .filter(row=>row.invocation===log.invocation&&row.id===log.id&&row.stage==='구간 원본');
      assert.deepEqual(spans.map(row=>row.what),log.steps);
      checkSteps(log);
      if(relation(log)||editorOnly(log)){
        const records=journal.toString('utf8').trim().split('\n').map(line=>JSON.parse(line))
          .filter(x=>x.invocation===log.invocation&&x.id===log.id&&x.stage==='별도 서버 원본').map(x=>x.what);
        assert.deepEqual(records,(log.companions||[]).map(({released,failure,failedAt,...body})=>body));
      }
      const pictures=[...log.screens,...(log.bootstrap?.screens??[])].map(s=>s.shot);
      const files=log.files.filter(f=>f.name.endsWith('.jpg'));
      assert.equal(new Set(pictures.map(p=>p.name)).size,pictures.length);
      assert.deepEqual(pictures.map(p=>p.name).sort(),files.map(p=>p.name).sort());
      for(const item of pictures){
        assert.deepEqual(files.find(f=>f.name===item.name),item);
        const bytes=load(item.name,item.sha256);
        assert(item.name.startsWith(log.id+'-')&&bytes.length===item.bytes&&bytes.readUInt16BE()===0xffd8&&bytes.readUInt16BE(bytes.length-2)===0xffd9);
        // 임의의 시작·종료 표식이나 손상된 스캔 데이터를 화면 파일로 인정하지 않는다.
        const pixels=execFileSync('ffmpeg',['-hide_banner','-nostdin','-v','error','-xerror','-err_detect','explode',
          '-f','mjpeg','-i','pipe:0','-vf','scale=2:2','-pix_fmt','gray','-fps_mode','passthrough','-f','rawvideo','pipe:1'],
          {input:bytes,timeout:4000,stdio:['pipe','pipe','pipe']});
        assert.equal(pixels.length,4);
      }
      if(log.bootstrap){
        const common={...log.bootstrap,screens:log.bootstrap.screens.map(({shot,...entry})=>entry)};
        if(!sharedSetup)checkBootstrap(common,dir,log.criteria);
        sharedSetup??=common;
        assert.deepEqual(sharedSetup,common);
      }
      if(log.rulePlay?.events)assert(log.files.some(f=>f.name===log.rulePlay.events.name&&f.sha256===log.rulePlay.events.sha256));
      if(log.rulePlay?.shared){
        const prior=log.rulePlay.shared;
        assert(log.id==='RULE-045'&&prior.id==='RULE-044'&&i>0);
        assert.deepEqual(prior,batch.records[i-1]);
        const original=JSON.parse(load(prior.id+'.json',prior.sha256));
        for(const field of ['rule','view','type','source','template','listView'])assert.equal(original.rulePlay[field],log.rulePlay[field]);
        assert.equal(original.invocation,log.invocation);
      }
    }
    assert.deepEqual(log.observations.map(o=>[o.key,o.definition]),areas[i].conditions.map(c=>[c.key,digest(JSON.stringify(c))]));
    assert(BigInt(feature.startNs)<=BigInt(log.start)&&BigInt(log.start)<=BigInt(log.end)&&BigInt(log.end)<=BigInt(feature.finishNs));
    for(const x of log.files)assert.equal(load(x.name,x.sha256).length,x.bytes);
    for(const {shot,initial} of log.bootstrap?.screens??[]){
      assert.equal(path.basename(initial.name),initial.name);
      const first=path.join(dir,initial.name);
      assert(fs.lstatSync(first).isFile()&&initial.sha256===shot.sha256&&initial.bytes===shot.bytes);
      assert(fs.readFileSync(first).equals(load(shot.name,shot.sha256)));
    }
    for(const c of log.correlations){
      const q=log.requests[c.n-1];
      assert(q&&q.n===c.n&&q.top&&!q.redirect&&q.status===c.status&&q.url===c.url&&c.candidates.includes(c.n));
    }
    log.requests.forEach((q,j)=>assert(q.n===j+1&&q.tab&&q.start&&q.method&&q.url));
  }
}
// 원문 인증값은 저장하지 않는다. 응답과 전송물의 바이트 지문은 가공 전에 계산한다.
const sensitive=/confirm|code|inviteurl|setupurl|password|secret|credential|cookie|token|authorization|setupcode|sessionkey|invitecode/i;
const redact=s=>String(s).replace(/((?:토큰|token)\s*:\s*)[^\s]+/gi,'$1…').replace(/([?&](?:token|code|password|key|auth|ticket)=)[^&\s]+/gi,'$1…').replace(/(rtsp[s]?:\/\/)[^/\s]+@/gi,'$1…@');
const clean=data=>JSON.parse(JSON.stringify(data,(k,v)=>sensitive.test(k)?'[비공개]':typeof v==='string'?redact(v):v));
const sdp=body=>body.split(/\r?\n/).filter(s=>/^(m=|a=(mid:|rtpmap:|sendonly|recvonly|inactive|sendrecv))/.test(s));
function sessionBody(info){
  if(info?.data){
    const {sessionId,clientSessionId,error,offer,sdp:description}=info.data;
    const raw=offer?.sdp||description||offer;
    info.data={sessionId,clientSessionId,error:typeof error==='string'?redact(error):undefined,
      sdp:typeof raw==='string'?sdp(raw):undefined};
  }
  return info;
}
function payload(bytes){
  if(!bytes)return;
  const info={sha256:digest(bytes),size:bytes.length};
  if(bytes.length<1500000){
    try{info.data=clean(JSON.parse(bytes));}
    catch{if(bytes.toString('utf8',0,3)==='v=0')info.sdp=sdp(bytes.toString());}
  }
  return info;
}
const failure=e=>redact(String(e.message||e).split('\n')[0]).slice(0,200);
const requestIds=new WeakMap(),tabIds=new WeakMap();
// 화면과 응답에 드러난 필드의 종류만 분류한다. 검사 전 원본의 지문과 별개로 비밀값은 남기지 않는다.
function boundaryShape(bytes,mime,fields){
  const result={format:'기타',fields:{},locators:0,credentials:0};
  if(!/html|json|text\/plain/i.test(mime||''))return result;
  const s=bytes.toString('utf8');
  const mark=(key,type)=>{
    if(!fields.has(key))return;
    const row=result.fields[key]??={};
    row[type]=(row[type]||0)+1;
  };
  const check=s=>{
    result.locators+=(s.match(/(?:rtsp[s]?|whep|file):\/\/[^\s"<>]+/gi)||[]).length;
    result.credentials+=(s.match(/(?:Bearer\s+[A-Za-z0-9._-]{8,}|:\/\/[^\s:/]+:[^@\s]+@)/gi)||[]).length;
  };
  try{
    const data=JSON.parse(s);
    const walk=(v,trail=[])=>{
      if(typeof v==='string'){
        check(v);
        // 인증을 포함할 수 있는 원문 대신 키 경로와 해당 값의 지문만 고정한다.
        for(const m of v.matchAll(/(?:rtsp[s]?|whep|file):\/\/[^\s"<>]+/gi)){
          const item={pathSha256:digest(JSON.stringify(trail)),sha256:digest(m[0]),i:m.index};
          (result.jsonLocations??=[]).push(item);
        }
      }
      if(v&&typeof v==='object')for(const [k,x] of Object.entries(v)){
        mark(k,x===false?'false':x===null||x===''||x===0?'empty':Array.isArray(x)&&!x.length?'emptyList':'present');
        walk(x,[...trail,k]);
      }
    };
    walk(data);result.format='json';
  }catch{
    result.format=/html/i.test(mime)?'html':'text';
    check(s);
    if(result.format==='html'){
      result.locations={};
      for(const match of s.matchAll(/(?:rtsp[s]?|whep|file):\/\/[^\s"<>]+/gi)){
        const i=match.index,head=s.slice(0,i).toLowerCase();
        const script=head.lastIndexOf('<script')>head.lastIndexOf('</script>');
        const sample=/\bplaceholder\s*=\s*["']$/i.test(head);
        const kind=script?'script':sample?'placeholder':'other';
        const entry=result.locations[kind]??=[];
        entry.push({i,sha256:digest(match[0])});
      }
    }
    for(const match of s.matchAll(/["']([\w.-]+)["']\s*[:=]/g))mark(match[1],'key');
  }
  return result;
}
function terms(a){
  const keys=new Set(['passwordHash','passwordHistory','tokenHash','authorization','rawJson','storagePath','sourceUrl']);
  for(const c of a.conditions){
    for(const w of (c.forbidden+' '+c.requirement.split('·')[0]).match(/[A-Za-z][A-Za-z0-9_]+/g)||[])
      if(w.length>2)keys.add(w);
  }
  return keys;
}
// 응답 헤더를 받은 뒤 본문이 끝나지 않아도 다른 사용자 조작과 반환을 가로막지 않는다.
const reads=new WeakMap();
function bodyOf(res){
  if(!reads.has(res)){
    let timer;
    const until=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('response body incomplete')),5000);});
    reads.set(res,Promise.race([res.body(),until]).finally(()=>clearTimeout(timer)));
  }
  return reads.get(res);
}
function editorPayload(log,q,bytes){
  if(editorOnly(log)&&/\/webrtc\/session\/[^/]+\/ice$/.test(new URL(q.url).pathname)){
    if(!bytes)return;
    return {size:bytes.length,sha256:digest(bytes)};
  }
  return payload(bytes);
}
function tracePage(page,tab,log,work,fields){
  tabIds.set(page,tab);
  const byRequest=new Map();
  page.on('request',req=>{
    const q={n:log.requests.length+1,tab,action:log.actions.length,start:now(),url:redact(req.url()),type:req.resourceType(),
      method:req.method(),top:req.frame()===page.mainFrame(),redirect:byRequest.get(req.redirectedFrom())?.n};
    byRequest.set(req,q);requestIds.set(req,q.n);
    if(scoped(log)&&new URL(q.url).pathname==='/ops/api/onvif/import-draft'&&q.method==='POST'){
      const bytes=req.postDataBuffer();
      if(bytes)q.sent={size:bytes.length,sha256:digest(bytes),addressWithUserInfo:/rtsps?:\/\/[^/\s"]+@/i.test(bytes.toString())};
    }else if(!/login|password|invite|setup|request-access|reset-password/.test(q.url))q.sent=editorPayload(log,q,req.postDataBuffer());
    log.requests.push(q);
    if(actorOnly(log))work.push(associateRequest(page,req,q));
  });
  page.on('requestfailed',req=>{
    const q=byRequest.get(req);
    if(q)Object.assign(q,{failure:req.failure()?.errorText||'unknown',failedAt:now(),lastAction:log.actions.length,
      closing:!!log.tabs[tab-1]?.closing,observations:log.videos.filter(v=>v.tab===tab).map(v=>v.start)});
  });
  page.on('requestfinished',req=>{const q=byRequest.get(req);if(q)q.finished=now();});
  page.on('response',res=>{
    const q=byRequest.get(res.request());
    if(!q)return;
    const h=res.headers();
    Object.assign(q,{status:res.status(),response:now(),receivedDuring:log.actions.length,
      mime:h['content-type'],length:h['content-length'],range:h['content-range'],location:h.location&&redact(h.location)});
    if(![301,302,303,307,308].includes(q.status)&&!/event-stream/.test(q.mime)&&
      (['xhr','fetch','media','document'].includes(q.type)||log.id==='VMS-BUNDLE'&&['script','stylesheet'].includes(q.type)||/image\/png|video\//.test(q.mime)||q.status>=400))
      work.push(bodyOf(res).then(bytes=>{
        q.privateScan=log.inspectBytes?.(bytes);
        q.body=q.privateScan?.values||scoped(log)&&bytes.includes('example:invalid@')?{sha256:digest(bytes),size:bytes.length}:editorPayload(log,q,bytes);
        if((relation(log)||editorOnly(log))&&q.method==='POST'&&new URL(q.url).pathname.endsWith('/webrtc/session'))sessionBody(q.body);
        q.shape=boundaryShape(bytes,q.mime,fields);
        if(actorOnly(log))projectionDetails(page,q,bytes);
        if(bytes.length&&(/^(image\/(?:png|jpeg)|video\/(?:mp4|webm))/.test(q.mime)||log.id==='VMS-BUNDLE'&&['script','stylesheet'].includes(q.type)))
          q.original=log.save('asset',bytes);}).catch(e=>{q.bodyError=failure(e);}));
  });
  page.on('pageerror',e=>log.pageErrors.push({tab,at:now(),message:failure(e)}));
  page.on('dialog',d=>{
    log.dialogs.push({at:now(),type:d.type(),message:redact(d.message())});
    const reset=d.type()==='confirm' && new URL(page.url()).pathname==='/ops/users' &&
      /비밀번호를 초기화하고 기존 세션을 종료할까요|Reset the password and end existing sessions/.test(d.message());
    const discard=new URL(page.url()).pathname==='/ops/vlm'&&vlmDiscardDialogs.get(page)===d.type()&&
      (d.type()==='beforeunload'||/^(저장하지 않은 변경을 버릴까요\?|Discard unsaved changes\?)$/.test(d.message()));
    work.push((reset||discard?d.accept():d.dismiss()).catch(e=>log.errors.push(failure(e))));
  });
  page.on('download',d=>work.push((async()=>{
    const p=await d.path();
    log.downloads.push({tab,at:now(),url:redact(d.url()),name:d.suggestedFilename(),failure:await d.failure(),
      ...(p?{file:log.save('download',fs.readFileSync(p))}:{})});
  })().catch(e=>log.errors.push(failure(e)))));
}
async function picture(page,log,label,selector){
  const state=await page.evaluate(({selector,checkExposure})=>{
    const box=e=>{
      const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      const hit=document.elementFromPoint(x,y);
      return {x:r.x,y:r.y,width:r.width,height:r.height,clipped:e.scrollWidth>e.clientWidth+1,
        covered:hit?!e.contains(hit):null,disabled:e.matches(':disabled'),type:e.type,id:e.id,name:e.name,
        value:e.id==='onvifProbeDraftInput'||/password|secret|invite|token|code/i.test(e.type+' '+e.name)?undefined:e.value,
        checked:e.checked,validation:e.validationMessage,attributes:Object.fromEntries([...e.attributes].filter(a=>/^(data-|aria-|role|href)/.test(a.name)).map(a=>[a.name,a.value])),
        text:e.innerText?.slice(0,300)};
    };
    // 본문 검색만으로 전용 진단 요소의 부재를 추론하지 않는다. 속성값은 남기지 않는다.
    const exposure=checkExposure&&location.pathname.startsWith('/client/')?[
      'details[data-debug]','pre.raw-json','[data-debug-counter]','[data-source-url]',
      '[data-bbox-diagnostics]','[data-raw-detection]','#opsRulesComposerSave','[data-rule-editor]','[data-profile-editor]'
    ].map(selector=>{
      const nodes=[...document.querySelectorAll(selector)];
      return {selector,total:nodes.length,visible:nodes.filter(e=>getComputedStyle(e).visibility==='visible'&&
        Array.from(e.getClientRects()).some(rect=>rect.width>0&&rect.height>0)).length};
    }):undefined;
    let target;
    try{const el=selector&&document.querySelector(selector);if(el)target=box(el);}catch{}
    return {exposure,title:document.title,lang:document.documentElement.lang,width:innerWidth,height:innerHeight,scrollWidth:document.body.scrollWidth,
      markers:[...document.querySelectorAll('[data-testid],.client-viewer-events,body.ops-shell,[data-event-review-row],[data-tile]')]
        .filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').map(e=>({
          testid:e.dataset.testid,classes:e.className?.baseVal??e.className,tile:e.dataset.tile,review:e.dataset.eventId,
          tag:e.tagName,width:e.offsetWidth,height:e.offsetHeight})),
      theme:document.documentElement.dataset.theme,text:document.body.innerText,target,controls:[...document.querySelectorAll('button,input,select,textarea,a,video,[role=alert],[role=status]')].filter(e=>e.getClientRects().length).map(box)};
  },{selector:selector||'',checkExposure:['display-binding','axis-evidence','role-evidence','effect-evidence','scope-evidence','surface-evidence','relationship-evidence','actor-evidence','editor-evidence'].includes(log.observationOnly)});
  if(scoped(log)&&['UI-047','SAFE-054'].includes(log.id)){
    const raw=JSON.stringify(state);
    if(raw.includes('example:invalid@')){
      (log.withheld??=[]).push({label,at:now(),sha256:digest(raw)});
      throw Error('합성 주소 반사로 화면 원본 비저장');
    }
  }
  if(log.inspectBytes){
    const screen=log.inspectBytes(Buffer.from(JSON.stringify(state)));
    assert.equal(screen.values,0,'private value in display');
  }
  const mask='input[type=password],#invite-create-output,#request-invite-output,#onvifProbeDraftInput';
  const check=inviteChecks.get(log);
  const guarded=check||log.tokenScreens||scoped(log)&&['UI-047','SAFE-054'].includes(log.id);
  // 발급 출력과 초안 입력은 항상 가린다. 나머지 위치에 원문이 반사되면 촬영 전과 저장 직전에 차단한다.
  const guard=async stage=>{
    const test=check?.contains??(value=>value.includes('example:invalid@'));
    const outside=await page.evaluate(mask=>{
      const tree=document.body.cloneNode(true);
      tree.querySelectorAll(mask+',script,style').forEach(e=>e.remove());
      const fields=[...document.querySelectorAll('input,textarea,select')].filter(el=>
        el.type!=='hidden'&&!el.closest(mask)&&el.getClientRects().length).map(el=>el.value);
      const notes=[...tree.querySelectorAll('[title],[alt],[aria-label]')].flatMap(e=>[e.title,e.alt,e.getAttribute('aria-label')]);
      return [tree.textContent,...fields,...notes].join('\\n');
    },mask);
    const stored=log.tokenScreens?log.inspectBytes(Buffer.from(outside)):undefined;
    const reflected=!!stored?.values||test(outside)||test(JSON.stringify(clean(state)));
    const item={label,stage,at:now(),tab:tabIds.get(page),reflected,sha256:digest(outside),stored};
    (log.captureChecks??=[]).push(item);
    if(reflected){
      (log.withheld??=[]).push(item);
      throw Error('지정한 가림 영역 밖의 원문으로 화면 저장 차단');
    }
  };
  if(guarded)await guard('촬영 전');
  const pixels=await page.screenshot({type:'jpeg',quality:78,timeout:3500,mask:[page.locator(mask)]});
  if(guarded)await guard('저장 전');
  const shot=log.save('jpg',pixels);
  if(actorOnly(log))state.selector=selector||'';
  log.screens.push({label,tab:tabIds.get(page),action:log.actions.length,at:now(),url:redact(page.url()),shot,state:clean(state)});
}
async function login(page,base,username,password){
  await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
  await page.locator('[name=username]').fill(username);
  await page.locator('[name=password]').fill(password);
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===base+'/login'&&r.request().method()==='POST'),
    page.locator('form[action="/login"] button[type=submit], [data-testid=auth-login-form] button[type=submit]').first().click()]);
  return r.status();
}
async function setupAdmin(proof,{context,httpBase,setupCode,username,password},setupShots){
  const page=await context.newPage();
  const probes=[setupCode,password,password+'x'],pending=[];
  const inspect=setupShots?.scan;
  let closeTrace;
  const action=(kind,target)=>{
    if(proof.actions){proof.actions.push({at:now(),kind,target});record({action:proof.actions.at(-1)});}
  };
  let index=0;
  const record=data=>{
    if(!setupShots)return;
    const ref=file(setupShots.dir,'setup-'+(++index)+'.json',{criteria:setupShots.key,at:now(),...data});
    if(inspect)(proof.files??=[]).push(ref);
  };
  try{
    // 설정은 서버에 한 번만 허용된다. 이후에 같은 주소를 열면 로그인 화면으로 이동한다.
    const capture=async stage=>{
      const form='[data-testid="auth-setup-form"]';
      const count=async selector=>page.locator(selector+':visible').count();
      const entry={stage,at:now(),action:proof.actions.length,route:new URL(page.url()).pathname,width:page.viewportSize().width,
        grid:await count(form+'.auth-form-grid'),submit:await count(form+' button[type=submit]'),
        admin:await count(form+' [name=username][readonly][value=admin]'),policy:await count(form+' [data-testid="auth-password-policy"]'),
        login:await count('[data-testid="auth-login-form"] button[type=submit]')};
      if(inspect){
        entry.markup=exposureCounts(await page.content(),probes);
        entry.visible=exposureCounts(await page.locator('body').innerText(),probes);
        if(entry.markup.values||entry.visible.values){
          record({stage,entry});
          throw Error('private setup value in response or display');
        }
      }
      const bytes=await page.screenshot({type:'jpeg',quality:78,mask:[page.locator('input')],timeout:3500});
      const initial=file(setupShots.dir,'setup-screen-'+setupShots.length+'.jpg',bytes);
      record({entry,initial});
      setupShots.push({entry:{...entry,initial},bytes});
    };
    if(setupShots){
      proof.requests=[];
      record({stage:'최초 설정 시작'});
      const byRequest=new Map();
      proof.actions=[];
      const requested=request=>{
        const url=new URL(request.url()),prior=byRequest.get(request.redirectedFrom());
        const item={start:now(),n:proof.requests.length+1,method:request.method(),path:url.pathname,redirect:prior?.n,
          action:proof.actions.length,local:url.origin===httpBase,document:request.isNavigationRequest(),main:request.frame()===page.mainFrame()};
        byRequest.set(request,item);
        proof.requests.push(item);
        record({request:item});
      };
      const responded=response=>{
        const item=byRequest.get(response.request());
        if(!item)return;
        Object.assign(item,{at:now(),status:response.status()});
        if(inspect&&item.local&&item.document&&item.main){
          const value=response.headers().location||'';
          item.location=exposureCounts(value,probes);
          if(value){
            const target=new URL(value,response.url());
            item.sameOrigin=target.origin===httpBase;
            item.destination=['/','/ops','/setup','/login'].includes(target.pathname)?target.pathname:'기타';
          }
        }
        record({response:item});
        if(inspect&&item.local&&item.document&&item.main){
          if(item.status>=300&&item.status<400)return;
          pending.push(bodyOf(response).then(bytes=>{
            item.bytes=bytes.length;item.sha256=digest(bytes);
            item.inspection=exposureCounts(bytes.toString('utf8'),probes);
          },e=>{item.bodyError=failure(e);}).then(()=>record({item})));
        }
      };
      page.on('request',requested);page.on('response',responded);
      closeTrace=()=>{page.off('request',requested);page.off('response',responded);};
      await page.setViewportSize({width:390,height:844});
      if(inspect){action('주소','/');await page.goto(httpBase+'/');}
      action('주소','/ops');await page.goto(httpBase+'/ops');
      if(new URL(page.url()).pathname!=='/setup'){action('주소','/setup');await page.goto(httpBase+'/setup');}
      await capture('최초 진입');
      const weak=crypto.randomUUID().slice(0,inspect?7:4);
      if(inspect)probes.push(weak);
      action('제출','강도 미달');
      for(const [k,v] of Object.entries({setupCode,password:weak,confirm:weak}))await page.locator('[name='+k+']').fill(v);
      await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
        page.locator('form[action="/setup"] button[type=submit]').click()]);
      await capture('강도 미달');
    }else await page.goto(httpBase+'/setup');
    assert.equal(await page.locator('[name=username]').inputValue(),username);
    action('제출','암호 확인 불일치');
    for(const [k,v] of Object.entries({setupCode,password,confirm:password+'x'}))await page.locator('[name='+k+']').fill(v);
    const [invalid]=await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
      page.locator('form[action="/setup"] button[type=submit]').click()]);
    if(setupShots)await capture('암호 확인 불일치');
    const visible=await page.locator('[role=status],.message').first().innerText();
    proof.mismatch={status:invalid.status(),at:now(),visible:inspect&&exposureCounts(visible,probes).values?'[비공개]':visible};
    action('제출','최초 관리자 설정');
    for(const [k,v] of Object.entries({setupCode,password,confirm:password}))await page.locator('[name='+k+']').fill(v);
    const [res]=await Promise.all([page.waitForResponse(r=>r.url()===httpBase+'/setup'&&r.request().method()==='POST'),
      page.locator('form[action="/setup"] button[type=submit]').click()]);
    if(setupShots){
      await page.waitForURL(httpBase+'/login',{waitUntil:'domcontentloaded'});
      await page.waitForLoadState('load');
      await capture('로그인 복귀');
      closeTrace();
      await Promise.all(pending);
    }
    Object.assign(proof,{status:res.status(),landing:new URL(page.url()).pathname,at:now(),role:'anonymous'});
    return res;
  }catch(error){
    // 촬영 도중의 최초 오류와 탭 정리 결과를 분리해 이미 기록한 요청과 화면을 보존한다.
    try{record({stage:'최초 설정 중단',error:error.name});}catch{}
    try{await page.close();}catch(closeError){
      try{record({stage:'탭 정리 실패',error:closeError.name});}catch{}
    }
    try{record({stage:'탭 반환 확인',closed:page.isClosed()});}catch{}
    throw error;
  }
  // 성공한 탭은 호출자가 같은 응답의 이동 헤더를 확인한 뒤 관리자 문맥과 함께 반환한다.
}


// 사용자 입력은 보이는 요소의 브라우저 이벤트로만 전달한다. 외부 송신 준비와 서버의 전후 자료는 구별한다.
function notebook(log,page,base){
  const mark=(action,target,value)=>{
    const tab=tabIds.get(page);
    const row={at:now(),tab,action,target,value};
    log.actions.push(row);
    log.progress('조작',row);
  };
  const attempt=async(name,run)=>{
    try{return await run();}
    catch(e){log.errors.push({step:name,at:now(),action:log.actions.length,message:failure(e)});
      log.progress('오류',log.errors.at(-1));if(e.cleanup)throw e;}
  };
  const loc=sel=>page.locator(sel).first();
  const go=async route=>{
    const link=loc('a[href="'+route+'"]:visible');
    if(page.viewportSize()?.width>=768&&route!==new URL(page.url()).pathname && await link.isVisible()&&new URL(page.url()).origin===base){
      mark('메뉴',route);
      await link.click();
    }else{
      mark('주소',route);
      await page.goto(base+route,{waitUntil:'domcontentloaded'});
    }
    await page.waitForLoadState('domcontentloaded');
  };
  // 접힌 작업 메뉴의 항목은 실제 요약 버튼을 눌러 노출한 후에만 조작한다.
  const reveal=async(control,sel,timeout)=>{
    await control.waitFor({state:'attached',timeout});
    const menu=control.locator('xpath=ancestor::details[not(@open)][1]');
    if(await menu.count()){
      mark('메뉴 펼치기',sel);
      await menu.locator(':scope > summary').click({timeout});
    }
  };
  async function userTarget(sel) {
    if(new URL(page.url()).pathname!=='/ops/users')return;
    const task=/data-request-|request-invite-output|access-requests-body/.test(sel)?'requests':
      /invite-create|invite-list-body/.test(sel)?'invites':/user-audit/.test(sel)?'audit':
      /#add-user-btn|data-user-|#user-form|#user-scopes/.test(sel)?'users':null;
    if(task){
      const tab=page.locator('[data-users-jump="'+task+'"]');
      if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();
    }
    const target=/data-user-(?:action-username|reset-password)="([^"]+)"/.exec(sel);
    if(target && !await page.locator(sel).isVisible()){
      const account=page.locator('[data-user-view="'+target[1]+'"]');
      await account.click();
    }
    if(sel==='#user-scopes-input' && !await page.locator(sel).isVisible())await page.locator('#user-advanced > summary').click();
  }
  const use=async(sel,value,op='click',nth=0)=>{
    await userTarget(sel);
    const channelAction=/^\[data-(?:delete|toggle|clone)-channel="(\d+)"\]$/.exec(sel);
    if(channelAction && !await page.locator(sel).count()){
      const target='[data-view-channel="'+channelAction[1]+'"]';
      mark('채널 상세 선택',target);
      await page.locator(target).click();
    }
    const control=page.locator(sel).nth(nth);
    if(new URL(page.url()).pathname==='/ops/rules' && await control.count()){
      const summaries=control.locator('xpath=ancestor::details[not(@open)]/summary');
      for(let i=await summaries.count();i>0;i--)await summaries.first().click();
    }
    if(new URL(page.url()).pathname==='/ops/sources' && await control.locator('xpath=ancestor::details[@id="channel-more" and not(@open)]').count())
      await reveal(control,sel);
    if(op==='click'&&/liveAllStop|liveSaveLayoutPreference|delete-channel|toggle-channel|user-set-enabled|data-user-action|data-user-reset-password|data-ops-rule-action|data-delete-rule|data-clone-channel|data-request-|data-invite-/.test(sel))
      await reveal(control,sel);
    const masked=op==='fill'&&(sensitive.test(sel)||await control.evaluate(e=>e.type==='password'||
      /confirm|password|token|secret|setupcode/i.test(e.name+' '+e.id+' '+e.autocomplete)));
    mark(op,sel+' ['+nth+']',masked||sel==='#onvifProbeDraftInput'?undefined:value);
    if(op==='click')await control.click();
    else if(op==='fill')await control.fill(String(value));
    else if(op==='select')await control.selectOption(value);
    else if(op==='key')await control.press(value);
    else throw Error('unexpected action');
  };
  const click=(sel,n)=>use(sel,null,'click',n);
  const fill=(sel,v)=>use(sel,v,'fill');
  const select=(sel,v)=>use(sel,v,'select');
  const key=(sel,v)=>use(sel,v,'key');
  const see=async(sel,timeout=4000)=>{
    await userTarget(sel);
    if(/liveAllStop|user-set-enabled|user-reset-password|data-user-action-username|data-request-|data-invite-/.test(sel))await reveal(loc(sel),sel,timeout);
    await loc(sel).waitFor({state:'visible',timeout});
  };
  const snap=(name,sel)=>attempt('표시 '+name,()=>picture(page,log,name,sel));
  const reload=async()=>{mark('새로고침',redact(page.url()));await page.reload({waitUntil:'domcontentloaded'});};
  const response=async(action,pattern,method='GET',expected={})=>{
    const requests=new Set(),matched=new Set();
    const onRequest=q=>{if(q.frame()===page.mainFrame()&&!q.redirectedFrom()&&new URL(q.url()).origin===base&&
      q.method()===method&&pattern.test(new URL(q.url()).pathname)){
        requests.add(q);
        const query=new URL(q.url()).searchParams;
        if(Object.entries(expected).every(([key,value])=>query.getAll(key).length===1&&query.get(key)===String(value)))matched.add(q);
      }};
    page.on('request',onRequest);
    const answered=page.waitForResponse(r=>matched.has(r.request()),{timeout:7500}).catch(()=>null);
    try{
      await action();
      const r=await answered;
      if(!r)throw Error('no matching response '+pattern);
      log.progress('응답 헤더',{action:log.actions.length,n:requestIds.get(r.request()),status:r.status()});
      const body=await bodyOf(r).catch(()=>null);
      assert.equal(matched.size,1,'ambiguous automatic and manual response');
      assert(matched.has(r.request())&&!r.request().redirectedTo()&&r.request().url()===r.url()&&requestIds.has(r.request()));
      log.correlations.push({action:log.actions.length,n:requestIds.get(r.request()),expected,url:redact(r.url()),status:r.status(),
        candidates:[...requests].map(q=>requestIds.get(q)),sha256:body&&digest(body)});
      return r;
    }finally{page.off('request',onRequest);}
  };
  return {log,page,base,attempt,loc,go,click,fill,select,key,see,snap,reload,response,mark};
}
// 인증 저장소에서는 이 실행으로 만든 시험 계정의 허용 필드만 투영한다.
function accessFacts(log,runtime,stage){
  const file=runtime.auth.usersFile;
  if(!file||!fs.existsSync(file))return;
  const raw=fs.readFileSync(file),state=JSON.parse(raw);
  const snapshot={stage,at:now(),action:log.actions.length,sha256:digest(raw)};
  for(const key of ['users','invites','accessRequests']){
    if(!Array.isArray(state[key]))continue;
    snapshot[key]=state[key].filter(x=>/^(audit|channel|assigned)/.test(x.username)).map(x=>{
      const {username,role,enabled,mustChangePassword,scopes,viewId,used,status,createdAt,expiresAt,usedAt,decidedAt}=x;
      return {username,role,enabled,mustChangePassword,scopes,viewId,used,status,createdAt,expiresAt,usedAt,decidedAt};
    });
  }
  if(inviteChecks.has(log))snapshot.plaintextFound=inviteChecks.get(log).contains(raw);
  log.access??=[];log.access.push(snapshot);
}
async function writing(tab,id,label){
  await tab.attempt('채널 쓰기 '+label,async()=>{
    await tab.go('/ops/sources');await tab.snap('채널 쓰기 전','#add-channel');
    await tab.click('#add-channel');await tab.select('#channel-form [name=kind]','file');
    await tab.select('#channel-file-select',id+'.mp4');
    await tab.fill('#channel-form [name=displayName]',id);
    await tab.click('#channel-save-selected');await tab.snap('채널 쓰기 직후','#channel-validation');
    await tab.attempt('채널 응답',()=>tab.see('[data-channel-progress][data-state=confirmed]',2000));
    await tab.reload();await tab.snap('채널 쓰기 재조회');
  });
  await tab.attempt('룰 쓰기 '+label,async()=>{
    await tab.go('/ops/rules');await tab.snap('룰 쓰기 전','#opsAddProfileBtn');
    await tab.click('#opsAddProfileBtn');await tab.click('#opsCreateProfileBtn');
    await tab.fill('#opsProfileFpsInput','7');await tab.click('#opsRulesComposerSave');
    await tab.snap('룰 쓰기 직후','#opsRulesComposerSave');
    await tab.attempt('룰 응답',()=>tab.see('[data-rule-save-progress][data-state=complete]',2000));
    await tab.reload();await tab.click('#opsAddProfileBtn');await tab.snap('룰 쓰기 재조회','#opsProfileRows');
  });
}
// 가입 정책의 동일 문자 반복, 연속 숫자와 자판 문자열을 피한다. 암호는 저장하지 않는다.
function trialSecret(){
  const groups=['ACDEFGHJLMNPQRTUVWXYZ','abcdefghjkmnpqrstuvwxyz','23456789','!?@%'];
  return Array.from({length:32},(_,i)=>{
    const g=groups[i%groups.length];
    return g[crypto.randomInt(g.length)];
  }).join('');
}

// 비활성화가 확정되면 편집 패널이 닫힌다. 목록의 완료 안내와 같은 채널의 원문을 남긴다.
async function confirmDisable(ctx,id,button,expected={sources:true,views:true}){
  const start=ctx.log.requests.length;
  await ctx.click(button);
  await ctx.attempt('비활성화 완료 안내 '+id,()=>ctx.page.locator('#status')
    .filter({hasText:/채널 삭제 완료|Channel disabled/}).waitFor({state:'visible',timeout:4000}));
  const evidence=ctx.log.requests.slice(start).filter(q=>q.tab===tabIds.get(ctx.page)&&q.method==='DELETE'&&
    ['/ops/api/sources/'+id,'/ops/api/views/'+id].includes(new URL(q.url,ctx.base).pathname));
  ctx.log.progress('채널 비활성화 응답',{id,requests:evidence.map(q=>[q.n,q.status])});
  const verify=async()=>{
    for(const type of ['views','sources']){
      const results=evidence.filter(q=>new URL(q.url,ctx.base).pathname==='/ops/api/'+type+'/'+id);
      assert.equal(typeof expected[type],'boolean');
      assert.equal(results.length,Number(expected[type]),type+' 활성 상태와 삭제 횟수 불일치');
      if(!expected[type])continue;
      assert.equal(results[0].status,200,type+' 삭제 응답 미확인');
    }
  };
  if(segmented(ctx.log.observationOnly)){
    try{await verify();}catch(e){throw Object.assign(e,{cleanup:true});}
  }else await ctx.attempt('비활성화 결과 대조 '+id,verify);
  await ctx.snap('채널 비활성화 안내 '+id,'#status');
}
async function twoViews(roleTab,a){
  const admin=await roleTab('admin','실습용 파일 채널 두 개와 시청권 배정');
  const inputs=[],user='audit'+a.id.replaceAll('-','').toLowerCase(),pwd=trialSecret();
  try{
    for(const index of [0,1]){
      await admin.go('/ops/sources');await admin.click('#add-channel');
      const id=await admin.loc('#channel-form [name=channelId]').inputValue();
      assert(/^\d+$/.test(id)&&!inputs.includes(id));
      await admin.select('#channel-form [name=kind]','file');
      await admin.select('#channel-file-select',a.id+'-'+index+'.mp4');
      await admin.fill('#channel-form [name=displayName]',user+index);await admin.click('#channel-save-selected');
      await admin.see('[data-channel-progress][data-state=confirmed]');inputs.push(id);
    }
    await admin.go('/ops/users');await admin.click('#add-user-btn');
    await admin.fill('#user-form [name=username]',user);
    await admin.fill('#user-form [name=password]',pwd);await admin.fill('#user-form [name=confirmPassword]',pwd);
    await admin.select('#user-form [name=role]','viewer');
    for(const id of inputs)await admin.click('[data-assignment-view][value="'+id+'"]');
    if(await admin.loc('#user-form [name=mustChangePassword]').isChecked())await admin.click('#user-form [name=mustChangePassword]');
    await admin.click('#user-save-selected');await admin.see('[data-user-view="'+user+'"]');
    try{
      const tab=await roleTab('anonymous','두 채널을 배정받은 시청자');
      tab.mark('시청자 로그인',user,inputs);
      await login(tab.page,tab.base,user,pwd);
      await tab.go('/client/live');await tab.see('[data-source-view="'+inputs[1]+'"]');
      const source='[data-source-view]:visible';
      await tab.key(source,'Enter');await frames(tab,'[data-tile="0"] video');
      await concurrentTiles(tab,source);
      await tab.click('#liveAllStop');await tab.snap('동시 연결 종료');
    }finally{await retire(admin,user);}
  }finally{
    for(const id of inputs)await admin.attempt('실습 채널 중지 '+id,async()=>{
      await admin.go('/ops/sources');
      const button='[data-delete-channel="'+id+'"]';
      await admin.click(button);await confirmDisable(admin,id,button);
    });
  }
}
function internal(log,runtime,stage){
  if(log.accessPoint)log.accessPoint(stage);
  const entries={...runtime.registrySeedPayloadPaths,events:runtime.eventStoragePath};
  if(log.draftInput)entries.draft=path.join(path.dirname(runtime.eventStoragePath),'events.vlm-observations.jsonl');
  for(const f of runtime.stateFiles.filter(f=>!f.includes('users')&&f!==runtime.auth.usersFile)){
    if(!Object.values(entries).includes(f))entries[path.basename(f)]=f;
  }
  const result={};
  for(const [key,f] of Object.entries(entries)){
    if(!f||['plan','preconditions'].includes(key))continue;
    if(!fs.existsSync(f)){result[key]={absent:true};continue;}
    const data=fs.readFileSync(f);
    result[key]={sha256:digest(data),bytes:data.length};
    if(data.length<4000000){
      try{result[key].value=clean(JSON.parse(data));}
      catch{result[key].tail=data.toString().trim().split('\n').slice(-10).map(v=>{try{return clean(JSON.parse(v));}catch{return digest(v);}});}
    }
  }
  log.internal.push({stage,at:now(),result});
}
async function frames(ctx,selector,progress=true){
  const {page,log,see}=ctx;
  await see(selector,10000);
  const el=await page.locator(selector).first().elementHandle();
  const readVideo=()=>el.evaluate(v=>({connected:v.isConnected,currentTime:v.currentTime,frame:v.getVideoPlaybackQuality().totalVideoFrames,
    width:v.videoWidth,height:v.videoHeight,paused:v.paused,ready:v.readyState,audioBytes:v.webkitAudioDecodedByteCount,
    src:v.currentSrc,tracks:v.srcObject?.getTracks().map(t=>({kind:t.kind,id:t.id,muted:t.muted,state:t.readyState}))}));
  const start=now(),data={selector,start,tab:tabIds.get(page),action:log.actions.length};
  log.videos.push(data);
  try{
    await page.waitForFunction(v=>v.isConnected&&v.videoWidth>0&&v.readyState>=2,el,{timeout:10000});
    data.first=await readVideo();
    const requireAudio=log.id==='SRC-005',rtc=log.id==='SRC-004'||requireAudio;
    if(rtc)data.rxFirst=await receiver(page,el);
    // 음소거된 화면의 수신 트랙에서 실제 복호화 표본만 읽는다. 송신 원음과 수신 통계는 따로 보존한다.
    if(requireAudio&&data.rxFirst.some(x=>x.kind==='audio'))data.pcm=await el.evaluate(async v=>{
      const track=v.srcObject?.getAudioTracks().find(t=>t.readyState==='live');
      if(!track||!window.MediaStreamTrackProcessor)return {observed:false};
      let reader;
      try{reader=new MediaStreamTrackProcessor({track}).readable.getReader();}
      catch(error){return {observed:false,error:error.name};}
      const timer=setTimeout(()=>reader.cancel().catch(()=>{}),900);
      const data={observed:false,id:track.id,muted:v.muted,blocks:[]};
      try{
        for(let i=0;i<30;i++){
          const {done,value}=await reader.read();
          if(done)break;
          try{
            const samples=new Float32Array(value.numberOfFrames);
            value.copyTo(samples,{planeIndex:0,format:'f32-planar'});
            const peak=samples.reduce((m,x)=>Math.max(m,Math.abs(x)),0);
            data.blocks.push({time:value.timestamp,rate:value.sampleRate,frames:samples.length,peak});
            data.observed=true;
          }finally{value.close();}
        }
      }catch(e){data.error=e.name;}
      finally{clearTimeout(timer);await reader.cancel().catch(()=>{});reader.releaseLock();}
      return data;
    }).catch(error=>({observed:false,error:error.name}));
    if(progress)await page.waitForFunction(({v,a,requireSound})=>v.isConnected&&v.currentTime>a.currentTime+(requireSound?1:0)&&
      v.getVideoPlaybackQuality().totalVideoFrames>a.frame+4,
    {v:el,a:data.first,requireSound:rtc},{timeout:6500});
    if(rtc){
      data.rxLast=await receiver(page,el);
      for(const kind of requireAudio?['video','audio']:['video']){
        const first=data.rxFirst.find(x=>x.kind===kind),last=data.rxLast.find(x=>x.kind===kind);
        assert(first&&last&&data.rxFirst.filter(x=>x.kind===kind).length===1&&data.rxLast.filter(x=>x.kind===kind).length===1&&first.track&&first.track===last.track&&first.mid===last.mid&&first.ssrc===last.ssrc&&
          first.codec===last.codec&&first.bytes<last.bytes&&first.packets<last.packets&&first.timestamp<last.timestamp&&
          (kind==='audio'?last.samples>first.samples&&last.energy>first.energy:last.frames>first.frames),'missing inbound '+kind);
      }
    }
  }finally{
    data.last=await readVideo();
    data.presented=await el.evaluate(v=>window.__observedVideoFrames?.get(v));
    data.end=now();await el.dispose();
  }
}
// 상류 주소와 파일은 고정된 준비물이다. 전달 받은 세션 주소만 갱신과 해제에 사용한다.
async function upstream(primary,clip,log,kind){
  const sessions=new Set(),entries=[];
  log.upstream.push({clip,kind,entries});
  const data=fs.readFileSync('video/'+clip);
  const server=http.createServer(async(req,res)=>{
    const row={method:req.method,path:digest(req.url),at:now()};
    entries.push(row);
    res.once('finish',()=>{row.status=res.statusCode;row.flushed=now();});
    res.once('close',()=>{row.closed=now();});
    try{
      if(kind==='http'&&req.url==='/file.mp4'&&['GET','HEAD'].includes(req.method)){
        const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
        const from=match?Number(match[1]):0,end=match?.[2]?Number(match[2]):data.length-1;
        if(from>end||end>=data.length)return res.writeHead(416).end();
        const bytes=data.subarray(from,end+1);
        row.status=match?206:200;row.sha256=digest(bytes);
        res.writeHead(row.status,{'Content-Type':'video/mp4','Content-Length':bytes.length,'Accept-Ranges':'bytes',
          ...(match?{'Content-Range':'bytes '+from+'-'+end+'/'+data.length}:{})});
        return res.end(req.method==='GET'?bytes:undefined);
      }
      const post=req.method==='POST'&&req.url==='/whep';
      if(kind!=='whep'||(!post&&!(sessions.has(req.url)&&['PATCH','DELETE'].includes(req.method))))return res.writeHead(404).end();
      const raw=[];
      for await(const b of req)raw.push(b);
      const sent=Buffer.concat(raw);
      row.sent=payload(sent);
      const url=primary.http+(post?'/whep?file='+clip:req.url);
      const h={'content-type':req.headers['content-type']||'application/sdp'};
      if(req.headers['if-match'])h['if-match']=req.headers['if-match'];
      const reply=await fetch(url,{method:req.method,headers:h,body:sent.length?sent:undefined,redirect:'error',signal:AbortSignal.timeout(10000)});
      const bytes=Buffer.from(await reply.arrayBuffer()),headers={};
      row.response=now();row.status=reply.status;row.received=payload(bytes);
      for(const k of ['content-type','etag','accept-patch'])if(reply.headers.has(k))headers[k]=reply.headers.get(k);
      if(post&&reply.status===201){
        const location=reply.headers.get('location');
        assert(/^\/whep\/session\/[a-zA-Z0-9_-]+$/.test(location));
        headers.location=location;sessions.add(location);row.owner=digest(location);
      }
      if(req.method==='DELETE'&&reply.ok)sessions.delete(req.url);
      res.writeHead(reply.status,headers).end(bytes);
    }catch(e){row.error=failure(e);res.destroy();}
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  return {url:'http://127.0.0.1:'+port+(kind==='http'?'/file.mp4':'/whep'),close:async()=>{
    await new Promise((resolve,reject)=>{server.close(err=>err?reject(err):resolve());server.closeIdleConnections();});
    log.restore.push({port,listening:server.listening,unreturned:sessions.size,at:now()});
    assert(!server.listening&&!sessions.size,'unreturned input');
  }};
}
async function source(ctx,env,kind,clip,roleTab){
  const {page,go,click,fill,select,key,loc,snap,log,attempt,see,reload}=ctx;
  const {primary,localIcePort,handle}=env;
  const label='operator-'+crypto.randomUUID(),runtime=handle.runtime;
  let input,pub,id,saved=false;
  const form='#channel-form [name=',save='#channel-save-selected';
  const confirmed='[data-channel-progress][data-state="confirmed"]';
  const facts={kind,clip,at:now()};
  log.inputs.push(facts);
  try{
    let url;
    if(kind==='webrtc'){
      // 게시자만 준비한다. 사용자의 등록·시청과 수신 결과는 이 송신 대역에서 판정하지 않는다.
      const {bindPublisherProjection,publisherPeer}=await import('./source_effects_browser.mjs');
      pub=await page.context().newPage();
      await pub.goto(ctx.base+'/ops/home');
      await bindPublisherProjection(pub);
      facts.sender=clean(await pub.evaluate(publisherPeer,{sourceId:label,port:localIcePort,server:'stun:127.0.0.1:'+localIcePort}));
      url=label;
    }else if(kind==='rtsp')url='rtsp://127.0.0.1:'+primary.rtsp+'/dhseo?file='+clip+'&owner='+label;
    else{input=await upstream(primary,clip,log,kind);url=input.url;}
    await go('/ops/sources');
    await click('#add-channel');
    await select(form+'kind]',kind);
    id=await loc(form+'channelId]').inputValue();
    assert(/^[1-9][0-9]*$/.test(id));
    facts.id=id;
    await fill(form+'displayName]','검증 '+kind+' '+id);
    const recovery=log.observationOnly==='source-return';
    if(!recovery){
      await click(save);
      await snap('주소 미입력','#channel-validation');
    }
    const field=kind==='webrtc'?'webrtcSourceId':kind+'Url';
    await fill(form+field+']',url);
    await click(save);
    await see(confirmed,6000);
    saved=true;
    internal(log,runtime,'저장 '+id);
    if(!recovery&&kind==='rtsp')await attempt('중복 주소 입력',async()=>{
      await go('/ops/sources');await click('#add-channel');await select(form+'kind]',kind);
      await fill(form+'displayName]','별도 주소 검토');await fill(form+'rtspUrl]',url);
      await ctx.response(()=>click(save),/^\/ops\/api\/sources$/,'POST');
      await snap('중복 저장 후','#channel-validation');
      await reload();await snap('기존 주소 재조회');
    });
    await go('/ops/sources#channel='+id);
    if(!recovery){
      await click('#channel-form [name=displayName]:enabled');
      await fill(form+'zone]','동쪽 '+id);
      await click(save);
      await see(confirmed,6000);
      await reload();
    }
    await see('#channel-form [name=displayName]:enabled');
    await snap('재조회 '+id);
    await click('[data-channel-watch][href="/client/live#view='+id+'"]');
    const selected='[data-source-view="'+id+'"][aria-selected=true]';
    await see(selected);
    await key(selected,'Enter');
    await attempt('실제 수신 '+id,()=>frames(ctx,'[data-tile="0"] video'));
    await snap('재생 '+id);
    await click('#liveAllStop');
    await snap('정지 '+id);
    await attempt('채널 상태와 상세 '+id,async()=>{
      const info=await roleTab('operator','운영자 현황 확인');
      await info.go('/ops/dashboard');
      await info.snap('동일 원본 상태 '+id);
      await info.go('/ops/sources#channel='+id);
      await info.see('#channel-form [name=displayName]:enabled');
      await info.snap('재생 후 상세 '+id);
    });
    await attempt('활성 채널 시청자 범위 '+id,async()=>{
      const viewer=await roleTab('viewer','활성 시청자');
      await viewer.go('/client/live#view='+id);
      await viewer.see('#liveAllStop');
      await viewer.snap('배정 전 비노출 '+id);
      const editor=await roleTab('admin','시청 권한 배정');
      await editor.go('/ops/users');
      const name='channel'+id;
      const pwd=trialSecret();
      await editor.click('#add-user-btn');
      await editor.fill('#user-form [name=username]',name);
      await editor.fill('#user-form [name=password]',pwd);
      await editor.fill('#user-form [name=confirmPassword]',pwd);
      await editor.select('#user-form [name=role]','viewer');
      await editor.click('[data-assignment-view][value="'+id+'"]');
      const must='#user-form [name=mustChangePassword]';
      if(await editor.loc(must).isChecked())await editor.click(must);
      await editor.click('#user-save-selected');
      await editor.see('[data-user-view="'+name+'"]');
      const assigned=await roleTab('anonymous','배정된 시청자');
      facts.assigned=await login(assigned.page,ctx.base,name,pwd);
      await assigned.go('/client/live#view='+id);
      await assigned.snap('배정 후 목록 '+id);
      await assigned.key('[data-source-view="'+id+'"]','Enter');
      await attempt('배정된 시청자 영상 '+id,()=>frames(assigned,'[data-tile="0"] video'));
      await assigned.snap('배정 후 영상 '+id);
      await assigned.click('#liveAllStop');
      const disable='[data-user-action-username="'+name+'"][data-user-set-enabled=false]';
      await editor.click(disable);await editor.click(disable);
      await editor.see('[data-user-action-username="'+name+'"][data-user-set-enabled=true]');
    });
  }finally{
    if(saved)await attempt('소유 채널 비활성화 '+id,async()=>{
      await go('/ops/sources');
      const remove='[data-delete-channel="'+id+'"]';
      await click(remove);await confirmDisable(ctx,id,remove);
      await reload();
      await snap('비활성화 이후 '+id);
      internal(log,runtime,'복구 '+id);
      await go('/client/live');
      await see('#liveAllStop');
      facts.visibleAfter=await loc('[data-source-view="'+id+'"]').isVisible();
      await snap('종료 뒤 라이브 목록 '+id);
      await go('/ops/dashboard');await snap('종료 뒤 운영 현황 '+id);
    });
    if(pub){
      await attempt('송신 종료',async()=>{facts.senderEnd=clean(await pub.evaluate(()=>window.__sourceEffectsPublisherClose?.()));});
      await pub.close();
    }
    if(input)try{await input.close();}catch(e){throw Object.assign(e,{cleanup:true});}
  }
}

const localTime=async(page,ms)=>page.evaluate(t=>new Date(t-new Date(t).getTimezoneOffset()*60000).toISOString().slice(0,16),ms);
async function timeline(ctx,input){
  const {log,page,fill,select,click,see,snap,response,attempt,reload}=ctx;
  const {anchor}=input;
  const from=await localTime(page,anchor),to=await localTime(page,anchor+60000);
  const range=/\/recordings\/timeline$/,seek=/\/timeline\/seek$/;
  for(const channel of ['9001','9002'])await attempt('시각 채널 '+channel,async()=>{
    await fill('#opsRecordingStartTime',from);
    await fill('#opsRecordingEndTime',to);
    const bounds={channelId:channel,startTimeMs:anchor,endTimeMs:anchor+60000,offset:0,limit:100};
    await response(()=>select('#opsRecordingChannelFilter',channel),range,'GET',bounds);
    await response(()=>click('#opsRecordingLoad'),range,'GET',bounds);
    await snap(channel+' 목록');
    await attempt('파일 시작 '+channel,async()=>{
      if(!await page.locator('#recordingFiles').evaluate(d=>d.open))await click('#recordingFiles summary');
      await click('#opsRecordingTimelineRows button');
      await frames(ctx,'#opsRecordingPlayer',false);await snap('파일 시작 재생 '+channel);
    });
    await see('#recordingPrecision summary');
    if(!await page.locator('#recordingPrecision').evaluate(d=>d.open))await click('#recordingPrecision summary');
    const stamp='#opsRecordingUtc',open='#opsRecordingSeek',panel='#opsRecordingClock';
    const jump=async(ms,phase)=>{
      await fill(stamp,new Date(anchor+ms).toISOString());
      await response(()=>click(open),seek,'GET',{channelId:channel,utcNs:String(BigInt(anchor+ms)*1000000n)});
      await see(panel+' [data-timeline-phase="'+phase+'"]');
      await snap(channel+' '+ms,panel+' [data-timeline-phase]');
    };
    if(channel==='9001')return jump(1016,'timeline-unknown');
    for(const [ms,tag] of [[30000,'timeline-gap'],[1000,'timeline-uncertain']])await attempt(tag,()=>jump(ms,tag));
    await attempt('종료 시각 제외',async()=>{
      await fill(stamp,new Date(anchor+60000).toISOString());
      await snap('종료 시각',open);
    });
    await attempt('요청 취소',async()=>{
      await fill(stamp,new Date(anchor+1016).toISOString());
      await click(open);
      await click(panel+' button[type=button]:visible');
      await snap('취소 직후',open);
    });
    await jump(1016,'exact');
    await frames(ctx,panel+' video',false);
    log.presented=await page.locator(panel+' video').evaluate(v=>window.__observedVideoFrames?.get(v));
    await appearance(ctx,'원본 시각 선택');
    await reload();
    await see('#opsRecordingLoad');
    await snap('재조회');
  });
}
async function query(ctx,input,track,invalid=false){
  const {page,select,fill,click,response,see,snap}=ctx;
  await select('#opsSearchChannels','9001');
  await fill('#opsSearchStart',await localTime(page,input.anchor));
  await fill('#opsSearchEnd',await localTime(page,input.anchor+(invalid?0:60000)));
  await fill('#opsSearchObject','ball');
  const extra=page.locator('#opsSearchForm .search-extra');
  if(!await extra.evaluate(el=>el.open))await click('#opsSearchForm .search-extra > summary');
  await fill('#opsSearchTrack',track);
  await select('#opsSearchLimit','20');
  if(invalid){await click('#opsSearchSubmit');return snap('빈 시간 구간','#opsSearchStatus');}
  await response(()=>click('#opsSearchSubmit'),/\/recordings\/search$/,'GET',
    {channelIds:'9001',startTimeMs:input.anchor,endTimeMs:input.anchor+60000,limit:20,object:'ball',track});
  await see('#opsSearchRows [data-hit-id]');
}
async function recording(ctx,env,area,newTab){
  const {input}=env;
  const {loc,click,fill,see,snap,attempt,log,response}=ctx;
  const result='#opsSearchRows [data-hit-id]',player='[data-search-detail] video',play='[data-search-detail] [data-play-original]';
  const choose=async()=>{
    await query(ctx,input,'track-ui');
    await click(result,1);
    await see(play);
    await snap('두 번째 검색 결과',result+'[aria-pressed=true]');
  };
  if(area.id==='VMS-SEARCH'){
    await attempt('유효하지 않은 시간',()=>query(ctx,input,'track-pages',true));
    await attempt('페이지 경계',async()=>{
      await query(ctx,input,'track-pages');await snap('첫 페이지');
      await response(()=>click('#opsSearchNext'),/\/recordings\/search$/);
      await snap('다음 페이지');
      await click(result);await snap('선택');
      await attempt('검색 재생',async()=>{
        await click(play);await frames(ctx,player,false);await snap('두 번째 페이지 위치',player);
        if(await loc(player).evaluate(v=>v.paused))await ctx.key(player,'Space');
        await frames(ctx,player);await snap('두 번째 페이지 재생',player);
      });
      await response(()=>click('#opsSearchPrev'),/\/recordings\/search$/);await snap('이전 페이지');
    });
    await attempt('취소와 재조회',async()=>{
      await click('#opsSearchSubmit');
      if(await loc('#opsSearchCancel').isEnabled())await click('#opsSearchCancel');
      await snap('취소 시점','#opsSearchStatus');
      await query(ctx,input,'track-pages');
    });
    await attempt('사용자 장면 검색',async()=>{
      await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
      await fill('#opsVisualThreshold','-1');
      if(!await loc('#opsVisualRefresh').isVisible())await click('#opsVisualForm .search-extra > summary');
      await response(()=>click('#opsVisualRefresh'),/\/visual-search\/status$/);
      await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      await see('#opsVisualRows [data-hit-id]');
      await click('#opsVisualRows [data-hit-id]');
      await snap('장면 검색 결과');
      await click('#opsVisualRows [data-play-original]');await frames(ctx,'#opsVisualRows video',false);await snap('장면 재생');
    });
    return;
  }
  if(area.id==='VMS-EVIDENCE'){
    for(const index of [1,0,'visual'])await attempt('증거 생성 '+index,async()=>{
      await query(ctx,input,'track-ui');
      const visual=index==='visual',box=visual?'#opsVisualRows':'#opsSearchRows';
      if(visual){
        await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
        await fill('#opsVisualThreshold','-1');
        await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      }
      await click(box+' [data-hit-id]',visual?0:index);
      const selected=box+' [aria-pressed=true][data-hit-id]';
      await see(selected);
      const hit=await loc(selected).getAttribute('data-hit-id');
      await snap('증거 선택 '+index,selected);
      const r=await response(()=>click(box+' [data-evidence-create="v1"]'),/\/evidence$/,'POST');
      assert.equal(new URL(r.url()).searchParams.get('hitId'),hit);
      await snap('생성 '+index,'#opsEvidenceCreateStatus');
      const v=JSON.parse(await bodyOf(r)),id=v.id;
      await ctx.select('#opsEvidenceChannel','9001');
      await click('#opsEvidenceRefresh');
      await see('#opsEvidenceRows [data-package-id]');
      assert(/^ep-[a-f0-9]{64}$/.test(id));
      const btn='#opsEvidenceRows [data-package-id="'+id+'"]';
      await click(btn);
      await see('#opsEvidenceProvenance');
      await snap('근거 '+index,'#opsEvidenceProvenance');
      await see('#opsEvidenceMedia img');
      for(let i=0;i<await ctx.page.locator('#opsEvidenceMedia img').count();++i)await checkAsset(ctx,'#opsEvidenceMedia img',i);
      for(const v of await ctx.page.locator('#opsEvidenceMedia video').all()){
        const asset=await v.getAttribute('data-evidence-asset');
        assert(/^\d+$/.test(asset));
        const sel='#opsEvidenceMedia video[data-evidence-asset="'+asset+'"]';
        await ctx.key(sel,'Space');await frames(ctx,sel);
      }
    });
    return;
  }
  await attempt('키보드 검색 결과 전환',async()=>{
    await query(ctx,input,'track-ui');
    for(const i of [0,1]){
      ctx.mark('키보드 선택',result,i);
      await ctx.page.locator(result).nth(i).press('Enter');await see(play);
      await snap('키보드 상세 '+i,'[data-search-detail]');
      log.focus??=[];log.focus.push(await ctx.page.evaluate(()=>({id:document.activeElement.id,tag:document.activeElement.tagName})));
    }
  });
  await attempt('선택 원본',async()=>{
    await choose();await click(play);await frames(ctx,player,false);await snap('원본 위치');
    await ctx.key(player,'Space');
    await frames(ctx,player);await click('[data-close-detail]');
  });
  await attempt('소유 원본 일시 부재',async()=>{
    await choose();
    const {ownedSearchOriginal}=await import('./search_detail_browser.mjs');
    const {file:target,dev,ino}=ownedSearchOriginal(input),held=target+'.user-'+crypto.randomUUID();
    const same=p=>{
      const stat=fs.lstatSync(p);
      assert(stat.isFile()&&stat.nlink===1&&stat.dev===dev&&stat.ino===ino&&stat.uid===process.getuid());
      assert.equal(digest(fs.readFileSync(p)),input.sha256);
    };
    same(target);
    assert(!fs.lstatSync(held,{throwIfNoEntry:false}));
    fs.renameSync(target,held);
    try{
      same(held);
      log.restore.push({unavailable:input.sha256,at:now()});
      await response(()=>click(play),/\/search\/seek$/);
      await snap('원본 없음','[data-playback-state]');
    }finally{
      try{
        same(held);assert(!fs.lstatSync(target,{throwIfNoEntry:false}));
        fs.renameSync(held,target);same(target);
        log.restore.push({restored:input.sha256,at:now()});
      }catch(e){throw Object.assign(e,{cleanup:true});}
    }
    await choose();await click(play);await frames(ctx,player,false);await snap('복구 후');
  });
  await attempt('기존 선택 만료와 재조회',async()=>{
    await choose();
    const extra=await newTab('만료 준비');
    try{
      await extra.go('/ops/search');
      await query(extra,input,'track-ui');
      const issue=()=>extra.response(()=>extra.click('#opsSearchSubmit'),/\/recordings\/search$/,'GET',{track:'track-ui'});
      for(let n=1;n<7;n++)await issue();
      await attempt('7번째 이후 기존 선택',async()=>{
        await response(()=>click(play),/\/search\/seek$/);await frames(ctx,player,false);await snap('7번째 시점');
      });
      await issue();
      await response(()=>click(play),/\/search\/seek$/);
      await attempt('만료 응답 표시',()=>see('[data-search-detail] [data-playback-state="expired"]'));
      await snap('이전 결과 클릭','[data-playback-state]');
      if(await loc(player).count())log.errors.push('만료 대상에 재생 요소 잔존');
    }finally{await extra.page.close();}
    await choose();await click(play);await frames(ctx,player,false);await snap('만료 후 새 조회');
    await appearance(ctx,'검색 상세 선택');
    const exitTab=await newTab('검색 로그아웃');
    await exitTab.go('/ops/search');await exitTab.click('form[action="/logout"] button');
    if(await loc(play).isVisible())await click(play);
    await snap('인증 종료 후 재생 요청');
  });
}


const channelWrites=new Set(['UI-011','SRC-001','SRC-008','SRC-009','SRC-010','SRC-011','SRC-017','SRC-018','SRC-019','SRC-020','SRC-024','VMS-CHANNELS']);
async function camera(ctx,a,roleTab){
  const {click,fill,select,snap,see,reload,loc,go,attempt}=ctx;
  const form='#channel-form [name=',save='#channel-save-selected',confirmed='[data-channel-progress][data-state=confirmed]';
  if(['SRC-066','UI-109'].includes(a.id)){
    await click('#add-channel');
    const id=await loc(form+'channelId]').inputValue();
    assert(/^\d+$/.test(id));
    await select(form+'kind]','onvif');
    await fill(form+'displayName]',a.id+' 실습 '+id);
    await fill(form+'onvifStreamUrl]','잘못된 입력');await click(save);await snap('주소 거부');
    await fill(form+'onvifStreamUrl]','rtsp://127.0.0.1:1/user-'+id);
    if(await loc(form+'enabled]').isVisible()&&await loc(form+'enabled]').isChecked())await click(form+'enabled]');
    await ctx.response(()=>click(save),new RegExp('/onvif/channels/'+id+'$'),'PUT');
    await see(confirmed);await reload();
    if(segmented(ctx.log.observationOnly)){
      await click('[data-view-channel="'+id+'"]');
    }else await go('/ops/sources#channel='+id);
    await see('#channel-form [name=displayName]:enabled');await snap('ONVIF 채널 재조회');
    await click('#channel-form [name=displayName]:enabled');await snap('저장 URI',form+'onvifStreamUrl]');
    if(segmented(ctx.log.observationOnly)){
      assert.equal(await loc(form+'channelId]').inputValue(),id);
      const toggle='[data-toggle-channel="'+id+'"]';
      const before=(await loc(toggle).textContent()).trim();
      assert(['비활성화','적용'].includes(before));
      await fill(form+'displayName]',a.id+' 이름 변경 '+id);
      await ctx.response(()=>click(save),new RegExp('/onvif/channels/'+id+'$'),'PUT');
      await see(confirmed);await reload();
      await click('[data-view-channel="'+id+'"]');await click('#channel-form [name=displayName]:enabled');
      await snap('수정 후 동일 채널',form+'displayName]');
      assert.equal(await loc(form+'displayName]').inputValue(),a.id+' 이름 변경 '+id);
      await reload();
      assert.equal((await loc(toggle).textContent()).trim(),before);
      if(before==='비활성화'){
        const result=await ctx.response(()=>click(toggle),new RegExp('^/ops/api/onvif/channels/'+id+'$'),'PUT');
        assert.equal(result.status(),200);
        await see(confirmed);await reload();
      }
      assert.equal((await loc(toggle).textContent()).trim(),'적용');
      await snap('변경한 채널의 비활성 상태',toggle);
    }
    await go('/ops/sources');await reload();await snap('소스와 뷰 목록');
    return;
  }
  if(!channelWrites.has(a.id)){
    await attempt('채널 상세',async()=>{
      const row='[data-view-channel]:visible';
      await see(row);
      const id=await loc(row).getAttribute('data-view-channel');
      assert(/^\d+$/.test(id));
      await click('[data-view-channel="'+id+'"]');
      await see('#channel-form [name=displayName]:enabled');
      await ctx.page.waitForURL(url=>url.hash==='#channel='+id,{timeout:4000});
      await snap('상세',a.control);
      if(/^SRC-0(31|6[5678])$/.test(a.id)){
        await click('#add-channel');await select(form+'kind]','onvif');await snap('연결 정보 없는 초안');await click('#channel-close');
      }
    });
    if(/^SRC-0(12|25|35|39)$/.test(a.id))await go('/ops/dashboard');
    else if(/^SRC-0(16|23|26|28|29|30)$/.test(a.id))await go(a.id==='SRC-026'?'/client/events':'/client/live');
    return;
  }
  await click('#add-channel');
  const id=await loc(form+'channelId]').inputValue();
  assert(/^\d+$/.test(id));
  const label=a.id+' 사용자 입력';
  await select(form+'kind]','file');
  await select('#channel-file-select',a.id+'.mp4');
  await fill(form+'displayName]','');
  await click(save);
  await snap('빈 이름',save);
  if(await loc(confirmed).isVisible())throw Error('empty name accepted');
  await fill(form+'displayName]',label);
  await click(save);await see(confirmed);
  await go('/ops/sources#channel='+id);
  await snap('신규 채널 '+id);
  const edit='#channel-form [name=displayName]:enabled';
  await see(edit);await fill(form+'displayName]',label+' 수정');
  await fill(form+'zone]','A동');
  await click(save);await see(confirmed);await reload();
  await see(edit);await snap('수정 및 재조회 '+id);
  if(['SRC-017','SRC-018','SRC-020','VMS-CHANNELS'].includes(a.id))await attempt('배정과 시청',async()=>{
      const editor=await roleTab('admin','시청 권한 배정');
      await editor.go('/ops/users');
      const name='assigned'+id;
      const pwd=trialSecret();
      await editor.click('#add-user-btn');
      await editor.fill('#user-form [name=username]',name);
      await editor.fill('#user-form [name=password]',pwd);
      await editor.fill('#user-form [name=confirmPassword]',pwd);
      await editor.select('#user-form [name=role]','viewer');
      await editor.click('[data-assignment-view][value="'+id+'"]');
      const must='#user-form [name=mustChangePassword]';
      if(await editor.loc(must).isChecked())await editor.click(must);
      await editor.click('#user-save-selected');
      await editor.see('[data-user-view="'+name+'"]');
      const assigned=await roleTab('anonymous','배정된 시청자');
      ctx.log.assigned=await login(assigned.page,ctx.base,name,pwd);
      await assigned.go('/client/live#view='+id);
      await assigned.snap('배정 후 목록 '+id);
      await assigned.key('[data-source-view="'+id+'"]','Enter');
      await attempt('배정된 시청자 영상 '+id,()=>frames(assigned,'[data-tile="0"] video'));
      await assigned.snap('배정 후 영상 '+id);
      await assigned.click('#liveAllStop');
      await retire(editor,name);
  });
  if(a.id==='VMS-CHANNELS')await attempt('분석 이동',async()=>{
    await click('[href*="/ops/rules"][href*="'+id+'"]');await snap('분석 대상');await go('/ops/sources#channel='+id);
  });
  if(['SRC-017','SRC-024','VMS-CHANNELS'].includes(a.id))await attempt('채널 영상',async()=>{
    await click('[data-channel-watch][href="/client/live#view='+id+'"]');
    await ctx.key('[data-source-view="'+id+'"]','Enter');
    await frames(ctx,'[data-tile="0"] video');await click('#liveAllStop');
  });
  await go('/ops/sources');
  const del='[data-delete-channel="'+id+'"]';
  await click(del);await snap('삭제 확인');await confirmDisable(ctx,id,del);
  await reload();await snap('삭제 후 재조회',del);
  await go('/client/live');await see('#liveAllStop');
  await snap('실시간 목록에서 제외','[data-source-view="'+id+'"]');
}
async function live(ctx,a){
  const {click,see,loc,select,attempt,key,snap,reload}=ctx;
  await see('#liveAllStop');
  const source='[data-source-view]:visible',video='[data-tile="0"] video';
  if(a.id==='CLIENT-020'){
    const tile='[data-tile="0"] ',switcher=tile+'[data-action="toggle-playback"]';
    const resource=/^\/client\/api\/views\/[^/]+\/webrtc\/session$/,session=/^\/client\/api\/views\/[^/]+\/webrtc\/session\/[^/]+$/;
    // 타일의 개별 동작마다 새 요청과 표시를 저장한다. 서버 응답만으로 재생을 판단하지 않는다.
    for(const [label,act,playing] of [
      ['배치',()=>key(source,'Enter'),true],['중지',()=>click(switcher),false],
      ['시작',()=>click(switcher),true],['재연결',()=>click(tile+'[data-action="restart"]'),true],
      ['최종 중지',()=>click(switcher),false]
    ]){
      if(label==='재연결'){
        await ctx.response(()=>ctx.response(act,session,'DELETE'),resource,'POST');
      }else await ctx.response(act,playing?resource:session,playing?'POST':'DELETE');
      if(playing)await attempt(label,()=>frames(ctx,video));
      await snap('타일 '+label,switcher);
    }
    return;
  }
  if(a.id!=='CLIENT-010'&&await loc(source).count()){
    await key(source,'Enter');
    await attempt('영상 재생 확인',()=>frames(ctx,video));
    await snap('재생 상태',a.control);
  }

  const openTools=async()=>{
    const menu=loc('details.workspace-actions');
    if(!await menu.evaluate(node=>node.open))await click('details.workspace-actions > summary');
  };
  await attempt('밀도와 레이아웃',async()=>{
    await openTools();
    for(const name of ['GridSize','Density','DockSide']){
      const sel='#live'+name;
      const values=await ctx.page.locator(sel+' option').evaluateAll(list=>list.filter(x=>!x.disabled&&!x.selected).map(x=>x.value));
      assert(values.length,'no alternative '+name);
      await select(sel,values[0]);await snap(name+' 변경',sel);
    }
    if(await loc('#liveInfoOverlayToggle').isVisible())await click('#liveInfoOverlayToggle');
    if(a.id==='CLIENT-021')await click(a.control);
    if(a.id==='CLIENT-010'){
      const path=/^\/client\/api\/preferences\/live-layout$/;
      await snap('저장 요청 전','#liveGridSize');
      await ctx.response(()=>click('#liveSaveLayoutPreference'),path,'PUT');
      await snap('저장 응답 후','#liveGridSize');
      // 로컬 설정 잔존과 서버 복원을 구별하기 위해 저장 뒤 다른 값을 선택하고 저장하지 않는다.
      const density='#liveDensity',saved=await loc(density).inputValue();
      await select(density,saved==='compact'?'comfortable':'compact');
      await snap('미저장 밀도',density);
      await ctx.response(reload,path);
      await openTools();await see('#liveAllStop');
      await snap('서버 설정 복원','#liveGridSize');
    }else if(['CLIENT-009','VMS-LIVE'].includes(a.id))await click('#liveSaveLayoutPreference');
    await snap('레이아웃');
  });
  if(a.id==='CLIENT-010')return;
  await openTools();await click('#liveAllStop');
  await snap('정지',video);
  await reload();await openTools();await see('#liveAllStop');await snap('레이아웃 재조회','#liveGridSize');
  if(a.id==='CLIENT-005'){
    await key(source,'Enter');await attempt('재접속',()=>frames(ctx,video));
    await ctx.go('/client/dashboard');
    await click('form[action="/logout"] button');
    await ctx.go('/client/live');await snap('세션 종료 후 접근');
  }
}
const extract=(a,k)=>new RegExp('(?:^|[, ])'+k+'=([^, ·]+)').exec(a.conditions[0].input)?.[1];
// 화면을 떠나기 전에 같은 문서에 표시된 설정값을 남긴다.
async function internalRuleForm(ctx,stage){
  const form=await ctx.page.locator('#opsRulesComposerSave').evaluate(button=>{
    const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible';
    return {enabled:!button.disabled,fields:[...document.querySelectorAll('input,select')].filter(e=>e.type!=='password'&&
      /^ops(VaRule|Profile|EventRule)/.test(e.id)&&visible(e)).map(e=>({
      id:e.id,value:e.value,checked:e.checked,disabled:e.disabled,validation:e.validationMessage
    }))};
  });
  ctx.log.forms??=[];
  ctx.log.forms.push({stage,at:now(),action:ctx.log.actions.length,...form});
}
async function rules(ctx,a,retain=false,secondForm=false){
  const {page,click,fill,select,see,snap,loc,attempt,reload}=ctx;
  const n=relation(ctx.log)&&crossZone(a)?49:a.id.startsWith('RULE-')?Number(a.id.slice(-3)):0;
  const profile=n===3||(n>=22&&n<=33),event=n===2||n>=17&&n<=21||n>=41&&n<=91||[102,103].includes(n)||a.id==='VMS-SCENARIOS';
  const type=profile?'Profile':event?'EventRule':'VaRule';
  const save='#opsRulesComposerSave',close='#opsRulesComposerClose',edit='#opsRulesComposerSave:enabled';
  await click('#opsAdd'+type+'Btn');
  await see('#ops'+type+'Rows');
  const concept=profile?'profile':event?'event-template':'va';
  const view='[data-ops-rule-action="view-'+concept+'"]';
  if([1,2,3,7,14,15,21,25,40].includes(n)){
    if(n===14||n===15){
      const id=await loc(view).getAttribute('data-ops-rule-id');
      assert(/^\d+$/.test(id));
      const group='[data-ops-rule-copy-id="'+id+'"]';
      const selected=await loc(group).getAttribute('data-ops-rule-copy-view');
      for(const kind of ['rtsp','whep','client'])await attempt('복사 '+kind,async()=>{
        const button=group+'[data-ops-rule-copy-view="'+selected+'"][data-ops-rule-copy-kind="'+kind+'"]:visible';
        await click(button);
        await page.getByText((kind==='client'?'WebRTC':kind.toUpperCase())+' URL 복사 완료',{exact:true}).first().waitFor({state:'visible'});
        await snap('복사 '+kind,button);
        if(ctx.log.observationOnly==='effect-evidence')await observeCopy(ctx,kind,id,selected);
      });
    }
    await click(view);await snap('저장 항목 상세');
    return;
  }
  if([93,94,95,96,98,100,101].includes(n))return validationPanel(ctx,n);
  if([92,97,103,104,111].includes(n)||(!n&&!a.id.startsWith('VMS-'))){
    await click('#opsRulesRefresh');
    if(a.id==='UI-049')await select('#opsScenarioBuilderType','re-entry');
    if(a.control&&await loc(a.control).isVisible()){
      await loc(a.control).scrollIntoViewIfNeeded();
      if(await loc(a.control).evaluate(el=>el.matches('a,button:enabled')))await click(a.control);
    }
    await snap('검증과 구성',a.control);
    await fill('#opsRulesFilterInput','존재하지 않는 항목 776631');
    await snap('없음');await fill('#opsRulesFilterInput','');
    return;
  }
  const previous=await page.locator(view).evaluateAll(rows=>rows.map(el=>el.dataset.opsRuleId));
  await click('#opsCreate'+type+'Btn');
  const idSel='#ops'+type+'IdInput';
  if(profile){
    await fill('#opsProfileFpsInput','0');
    await snap('하한 미만','#opsProfileFpsInput');
    await fill('#opsProfileFpsInput',extract(a,'fps')||'7');
    if(extract(a,'detector'))await select('#opsProfileDetectorSelect',extract(a,'detector'));
    for(const [k,id] of Object.entries({maxQueue:'Queue',minConfidence:'Confidence',nms:'Nms',inputWidth:'InputWidth',inputHeight:'InputHeight'})){
      const field='#opsProfile'+id+'Input';
      if([29,30,31,32].includes(n)){
        const original=await loc(field).inputValue();
        await fill(field,['Confidence','Nms'].includes(id)?'1.01':'0');
        await snap('범위 밖 '+k,field);await fill(field,original);
      }
      if(extract(a,k))await fill(field,extract(a,k));
    }
    if(editorOnly(ctx.log)&&n===33)await editorCategories(ctx);
    else if(n===33){await click('#opsProfileClassesClearBtn');await snap('클래스 없음');await click('#opsProfileClassesDefaultBtn');}
  }else if(event){
    const scenario=secondForm||relation(ctx.log)&&crossZone(a)||extract(a,'eventMode')==='scenario'||n===102||a.id==='VMS-SCENARIOS';
    await select('#opsEventRuleModeSelect',scenario?'scenario':'event');
    await select('#opsEventRuleTypeSelect',extract(a,'eventType')||(scenario?'re-entry':'line-crossing'));
    const effects=effectsEnabled(ctx.log);
    if(effects&&n>=54&&n<=64)await observePreset(ctx,a);
    else if(extract(a,'preset'))await select('#opsEventRulePresetSelect',extract(a,'preset'));
    // 실행 시각을 늘리지 않고 시험 영상의 실제 궤적을 담는 기존 시나리오 입력을 지정한다.
    if(effects&&[49,52].includes(n)){
      await select('#opsEventRulePresetSelect',n===49?'entrance':'retail');
      const settings=n===49?{ReEntryWindow:12000,Cooldown:5000}:{Dwell:500,LoiteringPoints:2,LoiteringRadius:1,Cooldown:1000};
      for(const [key,value]of Object.entries(settings))await fill('#opsEventRule'+key+'Input',value);
      await internalRuleForm(ctx,'시나리오 기준 입력');
    }
    if(scoped(ctx.log)&&n===49){
      await select('#opsEventRuleReEntryModeSelect','configured-zones');
      await fill('#opsEventRuleRestrictedZonesInput','zone-a');
      await fill('#opsEventRuleReEntryZonesInput','zone-b');
      await internalRuleForm(ctx,'서로 다른 출발과 도착 영역');
    }
    if(scoped(ctx.log)&&n===53){
      await fill('#opsEventRuleZoneThresholdInput',1);
      await fill('#opsEventRuleZoneDwellInput',1000);
      await internalRuleForm(ctx,'한 명 이상 연속 점유 입력');
    }
    if(extract(a,'direction')){
      const dir=extract(a,'eventType')==='intrusion-after-line-crossing'?'Trigger':'Line';
      await select('#opsEventRule'+dir+'DirectionSelect',extract(a,'direction'));
    }
    for(const [k,id] of Object.entries({cooldownMs:'Cooldown',candidateTimeMs:'Candidate',dwellTimeMs:'Dwell',reEntryWindowMs:'ReEntryWindow',
      lineDelayMs:'LineDelay',loiteringRadius:'LoiteringRadius',loiteringPoints:'LoiteringPoints',zoneThreshold:'ZoneThreshold',zoneDwellMs:'ZoneDwell'})){
      const v=extract(a,k),field='#opsEventRule'+id+'Input';
      if(v&&await loc(field).isVisible()){
        await fill(field,'-1');await snap('범위 밖 '+k,field);
        if(n===69&&k==='cooldownMs'){
          for(const value of ['0','500']){
            await fill(field,value);
            await snap('간격 '+value,field);
          }
        }
        await fill(field,v);
      }
    }
    if(extract(a,'reEntryMode'))await select('#opsEventRuleReEntryModeSelect',extract(a,'reEntryMode'));
    for(const [key,field] of [['restrictedZoneIds','RestrictedZones'],['targetZoneIds','TargetZones'],['reEntryZoneIds','ReEntryZones']]){
      const list=new RegExp('(?:^|[, ])'+key+'=\\[([^\\]]+)\\]').exec(a.conditions[0].input)?.[1];
      if(!list)continue;
      const entry='#opsEventRule'+field+'Input';
      await see(entry);await fill(entry,list);await snap('설정 구역 '+key,entry);
    }
    if(n===87){
      const toggle='#opsEventRuleLoiteringGroundPlaneToggle';
      await snap('반경 기준 변경 전',toggle);
      await ctx.key(toggle,'Space');
      await snap('반경 기준 변경 후',toggle);
      assert.equal(await loc(toggle).isChecked(),extract(a,'groundPlane')==='true');
    }
    if(await loc('#opsEventRuleConfidenceInput').isVisible()){
      await fill('#opsEventRuleConfidenceInput','1.01');await snap('상한 초과','#opsEventRuleConfidenceInput');
      await fill('#opsEventRuleConfidenceInput',extract(a,'minConfidence')||'0.37');
    }
  }else{
    await fill('#opsVaRuleNameInput',a.id+' 사용자 입력');
    for(const [field,id] of [['Channel','9001'],['Profile','9101'],['TemplateSeed',(a.id==='VMS-RULES'||n===13)?'9204':'9201']]){
      const selector='#opsVaRule'+field+'Select';
      await attempt('선택 '+field,async()=>{
        if(await loc(selector+' option[value=""]').count())await select(selector,'');
        await snap('선택 전 '+field,selector);
        const values=await page.locator(selector+' option').evaluateAll(els=>els.filter(e=>e.value&&!e.disabled).map(e=>e.value));
        assert(values.length);
        assert(values.includes(id),'필수 참조 없음 '+field);
        if(editorOnly(ctx.log)&&n===9&&field==='Channel'){
          await select(selector,'9003');await internalRuleForm(ctx,'다른 채널 선택');await snap('이전 소스',selector);
        }
        await select(selector,id);
      });
    }
    if(a.id==='VMS-RULES')await attempt('실영상 위 선분',()=>drawLine(ctx));
    if(extract(a,'tracker'))await select('#opsVaRuleTrackerSelect',extract(a,'tracker'));
    if(extract(a,'reid')){
      const sel='#opsVaRuleReidSelect';
      if(await loc(sel).isDisabled()){
        await snap('추적 방식에 따른 잠금',sel);
        assert.equal(await loc(sel).inputValue(),extract(a,'reid'));
      }else await select(sel,extract(a,'reid'));
    }
    if(n===8)await select('#opsVaRuleEnabledInput','false');
    if(a.id!=='VMS-RULES')await attempt('도형',async()=>{
      await click('#opsVaRuleGeometryClearBtn');await snap('점 없음');
      // 좌표가 지정된 시험은 기본 도형으로 바꾸지 않고 실제 영상 위에서 순서대로 점을 찍는다.
      const input=a.conditions[0].input;
      if(input.includes('polygon=')){
        const points=JSON.parse(/polygon=(\[\[.*?\]\])/.exec(input)?.[1]);
        assert(points.length>=3&&points.every(p=>Array.isArray(p)&&p.length===2&&
          p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)));
        await drawLine(ctx,points);
      }else await click('#opsVaRuleGeometryDefaultBtn');
      if(n===12||n===13){await click('#opsVaRuleGeometryDeleteLastBtn');await snap('최소점');await click('#opsVaRuleGeometryUndoBtn');}
    });
  }
  if(editorOnly(ctx.log)&&n===13){
    const points='#opsVaRuleGeometryPointsInput';
    if(!await loc(points).isVisible())await click('details:not([open]):has('+points+') > summary');
    await fill(points,'0.18,0.25\n0.76,0.80');
    await capturePanel(ctx,'.ops-geometry-status-grid','입력 선분 방향');
    await snap('시작과 끝 좌표',points);
  }
  await snap('저장 직전',save);
  await internalRuleForm(ctx,'저장 직전');
  if(await loc(save).isDisabled()){await click(close);return;}
  await click(save);
  await see('[data-rule-save-progress][data-state=complete]');
  await see(edit);
  const created=await loc(idSel).inputValue();
  assert(/^\d+$/.test(created)&&!previous.includes(created));
  await snap('저장 '+created);
  if([5,8,19,23].includes(n)){
    await see(edit);
    if(profile)await fill('#opsProfileFpsInput','8');
    else if(event){
      await select('#opsEventRuleTypeSelect','enter');
      await fill('#opsEventRuleConfidenceInput','0.43');
    }
    else if(n===8)await select('#opsVaRuleEnabledInput','true');
    else await fill('#opsVaRuleNameInput','저장 후 수정 '+created);
    await click(save);await see('[data-rule-save-progress][data-state=complete]');await see(edit);
  }
  await reload();await click('#opsAdd'+type+'Btn');
  const item=view+'[data-ops-rule-id="'+created+'"]';
  await click(item);
  await see(edit);
  await snap('재조회 '+created);
  await internalRuleForm(ctx,'목록 복귀 후');
  if(editorOnly(ctx.log)){
    if(n===33)await capturePanel(ctx,'#opsProfileClassesSummary','다시 연 추적 범주');
    if(n===9||n===13)await capturePanel(ctx,n===9?'#opsVaRuleChannelSelect':'.ops-geometry-status-grid','저장 뒤 선택과 도형 확인');
  }
  if(effectsEnabled(ctx.log))internal(ctx.log,ctx.auditRuntime,'저장 직후 '+created);
  await ctx.key(close,'Enter');
  // 시험 전용 서버 안에서 같은 화면에서 저장한 서식만 재생에 연결한다.
  if(retain){
    assert(event&&follow(ctx.log.observationOnly)&&(n>=41&&n<=53||editorOnly(ctx.log)&&[66,70,73,74,76,77].includes(n)));
    return created;
  }
  // 이 화면에서 직접 생성한 등록만 삭제 대상으로 삼는다.
  const del='[data-ops-rule-action="delete-'+concept+'"][data-ops-rule-id="'+created+'"]';
  await click(del);
  const endpoint=profile?'profiles':event?'rules':'va-rules';
  await ctx.response(()=>click(del),new RegExp('^/lab/analysis/'+endpoint+'/'+created+'$'),'DELETE');
  await loc(item).waitFor({state:'detached',timeout:4000});
  await snap('삭제 요청 이후',item);
}


async function inspectTarget(ctx,a){
  const {loc,snap,click,log}=ctx;
  if(!a.control)return;
  await ctx.see(a.control,1400);
  const c=loc(a.control);
  await c.scrollIntoViewIfNeeded();
  await snap('대상',a.control);
  if(await c.evaluate(el=>el.matches('summary,a[href^="/ops/"],a[href^="/client/"],button[type=button][aria-expanded]'))){
    await click(a.control);
    await snap('상세 이동',a.control);
  }else log.targetRead=await c.innerText();
}
async function incident(ctx,a,roleTab){
  const {click,loc,select,fill,snap,attempt,see,reload}=ctx;
  await attempt('사건 자료 로드',()=>see('[data-event-review-save]',1800));
  if(['UI-014','UI-037','EVT-021','EVT-037','EVT-061','EVT-068','VMS-EVENTS','VMS-REVIEW','UI-035'].includes(a.id)){
    const field=k=>'[data-event-review-field="'+k+'"]';
    const id=await loc('[data-event-review-save]').getAttribute('data-event-review-save');
    const note='검토 '+a.id;
    await select(field('reviewStatus'),'reviewing');
    await select(field('classification'),a.id==='EVT-068'?'duplicate':'needs-tuning');
    if(['UI-037','EVT-037','EVT-021'].includes(a.id)){
      await select(field('incidentStatus'),'in-progress');await fill(field('actionTarget'),'operator-triage-'+a.id);
    }
    if(a.id==='EVT-061'){
      await fill(field('correctedFeatureLabel'),'가방');
      await fill(field('featureAliases'),'배낭, backpack');
      if(!await loc(field('reanalysisRequested')).isChecked())await click(field('reanalysisRequested'));
      await fill(field('reanalysisReason'),'특징 재확인');
    }
    if(a.id==='UI-035'){
      await select(field('vlmAction'),'review-needed');
      await select(field('vlmActionTarget'),'summary');
      await fill(field('vlmActionNote'),note);
    }
    await fill(field('note'),note);
    if(await loc(field('incidentId')).isVisible())await fill(field('incidentId'),'incident-'+a.id);
    await snap('저장 전');
    await ctx.response(()=>click('[data-event-review-save]'),/\/events\/reviews\//,'PUT');
    await reload();await see('[data-event-review-save]');
    await snap('같은 사건 재조회','[data-event-review-save="'+id+'"]');
  }
  if(a.id==='EVT-017')await attempt('종류와 활성 필터',async()=>{
    for(const kind of ['email','webhook','slack']){
      await select('#alertDeliveryKindFilter',kind);await select('#alertDeliveryEnabledFilter','enabled');await snap(kind+' 필터');
    }
  });
  if(['UI-039','EVT-022'].includes(a.id))await attempt('사건 복합 검색',async()=>{
    for(const [key,value] of [['RuleFilter','9301'],['SourceFilter','9001'],['StartTime','1'],['EndTime','2000000000000']])
      await fill('#opsIncidentSearch'+key,value);
    await select('#opsIncidentSearchStatusFilter',{index:1});await snap('시각과 상태 필터');
  });
  if(a.id==='EVT-018')await attempt('알림 대상 신규 저장과 시도',()=>alerts(ctx));
  if(a.id==='EVT-038')await attempt('모의 경계',async()=>{
    const btn='#alertDeliveryDryRun';
    await see(btn);
    if(await loc(btn).isEnabled())await click(btn);
    await snap('알림 테스트',btn);
  });
  if(a.id==='EVT-049')await select('#eventRecordsEvidenceSelect',{index:1});
  if(['UI-043','UI-044','UI-052','EVT-052','UI-059','UI-060','EVT-049'].includes(a.id)){
    const bundleOnly=['UI-043','UI-044','UI-052','EVT-052'].includes(a.id);
    await eventActions(ctx,bundleOnly);
    if(a.role==='operator')await attempt('별도 관리자 자료 열기',async()=>{
      const admin=await roleTab('admin','운영자 제한과 구분한 관리자 자료 확인');
      await admin.go('/ops/events');
      await eventActions(admin,bundleOnly);
    });
  }
  await attempt('사건 화면 대상',()=>inspectTarget(ctx,a));
  if(new URL(ctx.page.url()).pathname!==a.route){
    await ctx.go(a.route);await see('#opsIncidentSearchInput');
    await snap('상세 이동 뒤 사건 목록 복귀');
  }
  const search='#opsIncidentSearchInput';
  await fill(search,'없는사건-'+a.id);await snap('일치 없음',search);
  await fill(search,'9001');await snap('필터',search);
  await fill(search,'');
}
const vlmDiscardDialogs=new WeakMap();
async function discardVlmDraft(ctx,dialogType,action){
  vlmDiscardDialogs.set(ctx.page,dialogType);
  try{await action();}
  finally{vlmDiscardDialogs.delete(ctx.page);}
}
async function openVlmTechnical(ctx){
  const summary='#vlm-tech > summary';
  await ctx.see(summary);
  if(!await ctx.loc('#vlm-tech').evaluate(details=>details.open))await ctx.click(summary);
}
async function vlm(ctx,a){
  const {click,fill,loc,select,see,snap,attempt,reload}=ctx;
  await see('#opsVlmPrivacyMode');
  await attempt('설치 후보',()=>see('[data-vlm-option-id]'));
  await openVlmTechnical(ctx);
  if(ctx.log.observationOnly==='cloud-guard'||(ctx.log.observationOnly==='role-evidence'||actorOnly(ctx.log))&&a.id==='SAFE-024'){
    // 설정을 바꾸면 결과가 숨겨진다. 해당 조건의 새 요청과 화면 복귀를 모두 기다린다.
    const choice=async(sel,value,privacyMode,cloudOptIn)=>{
      await ctx.response(()=>select(sel,value),/^\/ops\/api\/vlm\/install-connection\/dry-run$/,'GET',{privacyMode,cloudOptIn});
      await see('[data-vlm-option-id]');
    };
    const local='local-only',external='cloud-allowed',no='not-acknowledged',yes='acknowledged';
    const cloud='[data-vlm-option-id^="cloud-"]',guard='#opsVlmPrivacyGuardList';
    const privacy='#opsVlmPrivacyMode',consent='#opsVlmCloudOptIn';
    await click('[data-vlm-option-id^="local-"]:enabled');
    await snap('로컬',guard);
    await choice(privacy,external,external,no);await see(cloud);
    await snap('동의 전',cloud);
    await choice(consent,yes,external,yes);await see(cloud);
    await snap('동의 후 선택 전',cloud);
    await click(cloud);
    await snap('동의 후 검토 전',guard);
    await click('#opsVlmExternalTransferWarningAck');await snap('경고 확인',guard);
    await click('#opsVlmProviderLoggingReviewed');await snap('제공자 검토',guard);
    await choice(consent,no,external,no);await snap('동의 해제',cloud);
    await choice(privacy,local,local,no);await snap('로컬 복귀',guard);
    return;
  }
  await select('#opsVlmPrivacyMode','local-only');await snap('로컬',a.control);
  if(['SAFE-024','UI-022','UI-024','UI-027','UI-111','VMS-INTEGRATIONS'].includes(a.id)){
    await select('#opsVlmPrivacyMode','cloud-allowed');
    await select('#opsVlmCloudOptIn','not-acknowledged');
    await snap('동의 전');
    await select('#opsVlmCloudOptIn','acknowledged');
    const check='#opsVlmExternalTransferWarningAck';
    await snap('동의 후 검토 전',check);
    if(await loc(check).isEnabled())await click(check);
    await snap('경고 확인',check);
    await select('#opsVlmPrivacyMode','local-only');
  }
  if(['UI-023','UI-025','UI-026','UI-028','UI-029','UI-030','UI-034','VMS-INTEGRATIONS'].includes(a.id)){
    const id='user-'+a.id.toLowerCase();
    await attempt('로컬 모델 선택',()=>click('[data-vlm-option-id^="local-"]:enabled'));
    await fill('#opsVlmProfileId',id);
    await fill('#opsVlmDisabledReason','evaluation-not-run');
    if(a.id==='UI-034')await attempt('평가 대상',()=>click('[data-vlm-evaluation-candidate-id]:enabled'));
    await snap('입력 보존',a.control);
    const enabled=loc('#opsVlmProfileEnabled');
    if(!await enabled.isChecked()&&await loc('#opsVlmProfileId').inputValue()===id&&await loc('#opsVlmSaveProfile').isEnabled()){
      await click('#opsVlmSaveProfile');
      const remove='#opsVlmProfileRows [data-delete-vlm-profile="'+id+'"]';
      await see(remove);await reload();await openVlmTechnical(ctx);await see(remove);await snap('비활성 프로필 재조회',remove);
      await click(remove);await snap('삭제 확인',remove);
      if(await loc(remove).isVisible())await click(remove);
    }
  }
}
async function expiredInvitation(admin,guest,name,password){
  const form='#invite-create-form ';
  await admin.go('/ops/users');
  await admin.fill(form+'[name=username]',name);
  await admin.select(form+'[name=role]','operator');
  await admin.select(form+'[name=ttlSeconds]','custom');
  await admin.select(form+'[name=durationUnit]','hours');
  await admin.fill(form+'[name=duration]',String(60/3600));
  await admin.click(form+'[type=submit]');
  await admin.see('#invite-create-output');
  const token=/[?&]token=([^\s]+)/.exec(await admin.loc('#invite-create-output').innerText())?.[1];
  assert(token);
  guest.mark('만료 대기 시작',name,60);
  // 사용자에게 허용된 최소 유효기간을 실제로 경과시킨다.
  await new Promise(resolve=>setTimeout(resolve,61000));
  guest.mark('만료 후 열기',name);
  await guest.page.goto(guest.base+'/invite/setup?token='+token);
  await guest.fill('[name=password]',password);await guest.fill('[name=confirm]',password);
  await guest.click('[data-testid=auth-invite-setup-form] [type=submit]');await guest.snap('만료 토큰 제출');
  await login(guest.page,guest.base,name,password);
  await guest.go('/ops/dashboard');await guest.snap('만료 후 접근');
}
async function roleBoundary(admin,a,roleTab,name,pwd,view){
  const index=Number(a.id.slice(-3));
  if(index===24||index===16){
    for(const path of ['/ops/rules','/ops/sources','/ops/users']){
      await admin.go(path);await admin.snap('관리자 '+path);
    }
    if(index===16){
      await admin.click('form[action="/logout"] button');
      await admin.go('/ops/users');await admin.snap('로그아웃 후 사용자 관리');
    }
    return;
  }
  const role=index===26||index===30?'viewer':index===27?'integrator':'operator';
  const scope=index===29?['source:write','rule:write']:index===28?['읽기']:['역할 기본'];
  for(const [i,value] of scope.entries())await admin.attempt('권한 범위 '+value,async()=>{
    const id=name+i,form='#user-form [name=';
    await admin.go('/ops/users');await admin.click('#add-user-btn');
    await admin.fill(form+'username]',id);await admin.fill(form+'displayName]',id);
    await admin.select(form+'role]',role);
    if(role!=='operator')await admin.click('[data-assignment-view][value="'+view+'"]');
    if(index===28||index===29)await admin.fill('#user-scopes-input',index===28?'ops:read':'ops:read\n'+value);
    await admin.fill(form+'password]',pwd);await admin.fill(form+'confirmPassword]',pwd);
    if(await admin.loc(form+'mustChangePassword]').isChecked())await admin.click(form+'mustChangePassword]');
    await admin.click('#user-save-selected');await admin.see('[data-user-view="'+id+'"]');
    try{
      const tab=await roleTab('anonymous',role+' '+value);
      tab.mark('로그인',id);await login(tab.page,tab.base,id,pwd);
      if(index===28||index===29)await writing(tab,id,value);
      for(const route of ['/client/live','/ops/users','/ops/sources','/ops/rules','/lab']){
        await tab.go(route);
        const target={'/client/live':'#liveAllStop','/ops/sources':'#add-channel','/ops/rules':'#opsAddVaRuleBtn','/ops/users':'#add-user-btn'}[route];
        await tab.snap(value+' '+route,target);
        if(target&&await tab.loc(target).isVisible()&&await tab.loc(target).isEnabled()){
          await tab.click(target);await tab.snap('조작 가능 범위 '+route,target);
        }
      }
    }finally{await retire(admin,id);}
  });
}
// 같은 검색 결과를 그대로 둔 채 폭·언어 전환 직후와 글꼴·배치 안정 뒤를 각각 관측한다.
async function searchWidths(ctx,input){
  const {page,log,select,loc,see,click,fill,response,mark}=ctx;
  const language='header .language-select:visible';
  const original=page.viewportSize(),previous=await loc(language).inputValue(),theme=await loc('html').getAttribute('data-theme');
  log.searchWidths=[];
  const setTheme=async expected=>{
    if(await loc('html').getAttribute('data-theme')!==expected)await click('#themeToggleBtn:visible');
  };
  try{
    await query(ctx,input,'track-pages');
    for(const visual of [false,true])await ctx.attempt(visual?'장면 폭 대조':'목록 폭 대조',async()=>{
      if(visual){
        await click('#opsSearchToVisual');await fill('#opsVisualText','A moving ball');
        await fill('#opsVisualThreshold','-1');
        await response(()=>click('#opsVisualSubmit'),/\/visual-search$/);
      }
      const panel=visual?'#opsVisualRows':'#opsSearchRows';
      const button=panel+' [data-hit-id]',row=button+'[aria-pressed="true"]',title=panel+' [data-search-detail] h3';
      await see(button);await click(button);await see(title);
      const hit=await loc(row).getAttribute('data-hit-id');
      const read=()=>page.evaluate(([row,title])=>{
        const box=selector=>{
          const el=document.querySelector(selector);
          if(!el)return null;
          const {x,y,width,height}=el.getBoundingClientRect();
          const points=[0.1,0.5,0.9].map(t=>el.contains(document.elementFromPoint(x+width*t,y+height/2)));
          return {x,y,width,height,points,text:el.innerText,hit:el.dataset.hitId,clipped:el.scrollWidth>el.clientWidth+1};
        };
        return {width:innerWidth,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,
          scroll:scrollY,overflow:document.documentElement.scrollWidth-innerWidth,row:box(row),title:box(title)};
      },[row,title]);
      const capture=async(stage,width,lang,expected)=>{
        const before=await read(),at=now();
        const shot=log.save('png',await page.screenshot({timeout:3500}));
        log.searchWidths.push({stage,visual,hit,width,lang,expected,before,at,shot,after:await read(),end:now(),action:log.actions.length});
      };
      for(const [width,lang,color] of [[1600,'ko','light'],[1180,'en','dark'],[760,'ko','dark'],[390,'en','light'],[320,'en','dark']]){
        await ctx.attempt('폭 '+width,async()=>{
          mark('폭',panel,width);await page.setViewportSize({width,height:1000});
          await setTheme(color);await select(language,lang);
          await capture('전환',width,lang,color);
          await page.waitForFunction(([l,c])=>document.documentElement.lang.startsWith(l)&&
            document.documentElement.dataset.theme===c&&document.fonts.status==='loaded',[lang,color],{timeout:1800});
          // 실제 휠 이동 전에 같은 배치가 연속으로 관측되는지 저장한다.
          const pair=async stage=>{
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
            await capture(stage,width,lang,color);
          };
          await pair('안정');
          for(const [part,sel] of [['선택 행',row],['상세 제목',title]]){
            const bounds=await loc(sel).boundingBox();
            assert(bounds);
            const delta=Math.round(bounds.y+bounds.height/2-500);
            mark('휠',sel,delta);await page.mouse.move(3,500);await page.mouse.wheel(0,delta);
            await pair(part);
          }
        });
      }
    });
  }finally{
    await page.setViewportSize(original);await select(language,previous);await setTheme(theme);
  }
}

async function appearance(ctx,label){
  const {page,select,mark,snap,loc}=ctx;
  const original=page.viewportSize();
  const language='header .language-select:visible';
  await ctx.see(language);
  const previous=await loc(language).inputValue();
  const before=await loc('html').getAttribute('data-theme');
  try{
    for(const [width,lang] of [[390,'en'],[320,'ko'],[1366,'en']]){
      mark('폭',label,width);await page.setViewportSize({width,height:844});
      if(await loc('#themeToggleBtn:visible').isVisible())await ctx.click('#themeToggleBtn:visible');
      await select(language,lang);
      await page.waitForFunction(l=>document.documentElement.lang.startsWith(l),lang,{timeout:1800});
      await snap(label+' '+width+' '+lang,language);
    }
  }finally{
    await page.setViewportSize(original);await select(language,previous);
    if(before!==await loc('html').getAttribute('data-theme')&&await loc('#themeToggleBtn:visible').isVisible())await ctx.click('#themeToggleBtn:visible');
  }
}
async function drawLine(ctx,points=[[0.19,0.21],[0.82,0.73]]){
  const player='#opsVaRulePreviewVideo';
  const {page,click,snap,loc,mark,attempt}=ctx;
  await ctx.see(player);
  try{
    await attempt('편집 영상 재생',()=>frames(ctx,player));
    // 다각형 초안이 이미 비어 있으면 두 번째 비우기는 비활성이다. 그린 점 수는 매번 표시에서 확인한다.
    const counter=loc('#opsVaRuleGeometryPointCountText');
    if(!await loc('#opsVaRuleGeometryClearBtn').isDisabled())await click('#opsVaRuleGeometryClearBtn');
    assert.match((await counter.innerText()).trim(),/^0\//);
    await loc('#opsVaRuleGeometryPreview').scrollIntoViewIfNeeded();
    const bounds=await loc(player).evaluate(v=>{
      const b=v.getBoundingClientRect(),scale=Math.min(b.width/v.videoWidth,b.height/v.videoHeight);
      const w=v.videoWidth*scale,h=v.videoHeight*scale;
      return [b.x+(b.width-w)/2,b.y+(b.height-h)/2,w,h];
    });
    assert(bounds.every(Number.isFinite)&&bounds[2]>0&&bounds[3]>0);
    for(const [index,[u,v]] of points.entries()){
      mark('영상 좌표',player,{u,v,bounds});
      await page.mouse.click(bounds[0]+u*bounds[2],bounds[1]+v*bounds[3]);
      assert.equal((await counter.innerText()).trim().split('/')[0],String(index+1));
      await snap(points.length>2?'영상 위 다각형':'영상 위 선분','#opsVaRuleGeometryPointCountText');
    }
  }finally{await click('#opsVaRulePreviewStopBtn');}
}
async function scenarioDraft(ctx){
  const {fill,select,click,snap,see,go,reload}=ctx;
  await go('/ops/rules');await fill('#opsScenarioBuilderClasses','person');
  await select('#opsScenarioBuilderPreset','default');
  for(const type of ['intrusion-dwell','re-entry','wrong-direction','intrusion-after-line-crossing','loitering','zone-occupancy']){
    await select('#opsScenarioBuilderType',type);await snap(type,'#opsScenarioBuilderDraft');
  }
  await select('#opsScenarioBuilderPreset','doorway');await click('#opsScenarioBuilderApply');
  const threshold='#opsEventRuleZoneThresholdInput',save='#opsRulesComposerSave',edit='#opsRulesComposerSave:enabled';
  await see(threshold);await fill(threshold,'0');await snap('인원 하한 밖',save);
  await fill(threshold,'3');await fill('#opsEventRuleZoneDwellInput','3000');await fill('#opsEventRuleCooldownInput','8000');
  await click(save);await see('[data-rule-save-progress][data-state=complete]');await see(edit);await snap('저장 후 점유 조건',threshold);
  const id=await ctx.loc('#opsEventRuleIdInput').inputValue();
  await see(edit);await fill(threshold,'5');await click(save);await see('[data-rule-save-progress][data-state=complete]');await see(edit);
  await reload();await click('#opsAddEventRuleBtn');
  await click('[data-ops-rule-action="view-event-template"][data-ops-rule-id="'+id+'"]');
  await snap('점유 변경 재조회',threshold);
}
async function concurrentTiles(ctx,source){
  const {page,select,loc,click,snap,mark}=ctx;
  const grid='#liveGridSize';
  const options=await page.locator(grid+' option').evaluateAll(options=>options.filter(x=>!x.disabled).map(x=>x.value));
  await select(grid,options.find(v=>/^4|2x2/.test(v))||options.at(-1));
  if(!await loc('[data-tile="0"] video').isVisible())await ctx.key(source,'Enter');
  await click('[data-tile="1"]');
  const count=await page.locator(source).count();
  assert(count>1,'두 번째 배정 채널 없음');mark('두 번째 소스 선택',source,1);
  await page.locator(source).nth(1).press('Enter');
  await Promise.all([0,1].map(i=>frames(ctx,'[data-tile="'+i+'"] video')));
  await snap('동시 두 타일');
}
async function changeRequired(admin,roleTab,name,initial,historyFile){
  const historyOnly=!!historyFile;
  const records=()=>read(historyFile).users.filter(u=>u.username===name);
  if(historyOnly)assert.equal(records().length,0,'이미 있는 계정을 준비 대상으로 사용할 수 없습니다');
  const {go,click,fill,select,see,loc,log}=admin;
  const replacement=trialSecret();
  await go('/ops/users');
  await click('#add-user-btn');
  const f='#user-form [name=';
  await fill(f+'username]',name);await select(f+'role]','operator');
  await fill(f+'displayName]',name);
  await fill(f+'password]',initial);await fill(f+'confirmPassword]',initial);
  if(!await loc(f+'mustChangePassword]').isChecked())await click(f+'mustChangePassword]');
  try{
    await click('#user-save-selected');await see('[data-user-view="'+name+'"]');
    const first=historyOnly?null:await roleTab('anonymous','변경 전 세션'),next=await roleTab('anonymous','변경 의무');
    for(const tab of [first,next].filter(Boolean)){
      tab.mark('최초 로그인',name);
      await login(tab.page,tab.base,name,initial);
      await tab.see('[name=currentPassword]');
      await tab.snap('변경 의무');
    }
    for(const confirm of historyOnly?[replacement]:[replacement+'x',replacement]){
      await next.fill('[name=currentPassword]',initial);
      await next.fill('[name=password]',replacement);
      await next.fill('[name=confirm]',confirm);
      await next.click('[data-testid=auth-password-change-form] [type=submit]');
      await next.snap(confirm===replacement?'변경 후':'확인 불일치');
    }
    if(historyOnly)return;
    await first.go('/ops/users');await first.snap('기존 세션 변경 후 재접속');
    for(const [value,title] of [[initial,'이전 암호'],[replacement,'변경한 암호']]){
      const probe=await roleTab('anonymous',title);
      probe.mark('재로그인',title);
      const status=await login(probe.page,probe.base,name,value);
      log.reauth??=[];log.reauth.push({name,title,status,tab:tabIds.get(probe.page)});
      await probe.go('/ops/dashboard');await probe.snap(title+' 접근');
    }
  }catch(e){
    if(historyOnly)log.errors.push({step:'이력 준비 최초 오류',at:now(),action:log.actions.length,message:failure(e)});
    throw e;
  }finally{
    if(!historyOnly)await retire(admin,name);
    else try{
      // 저장 응답과 화면 갱신 사이에 중단된 경우에도 소유 계정의 반환 상태를 따로 대조한다.
      await retire(admin,name);
      const users=records();
      assert.equal(users.length,1);
      assert.equal(users[0].enabled,false);
      log.restore.push({stage:'이력 전용 사용자 중지',at:now(),returned:true});
    }catch(e){
      log.restore.push({stage:'이력 전용 사용자 중지',at:now(),returned:false,message:failure(e)});
      throw Object.assign(e,{cleanup:true});
    }
  }
}
async function retire(admin,name){
  await admin.go('/ops/users');
  const prefix='[data-user-action-username="'+name+'"]';
  const button=prefix+'[data-user-set-enabled=false]';
  await admin.see(button);await admin.click(button);await admin.click(button);
  await admin.see(prefix+'[data-user-set-enabled=true]');await admin.snap('실습 계정 중지');
}
async function acceptInvite(tab,issuer,output,name,pwd){
  await issuer.see(output);tab.log.accessPoint?.('초대 발급');
  const token=/[?&]token=([^\s]+)/.exec(await issuer.loc(output).innerText())?.[1];
  assert(token);
  if(scoped(tab.log)){
    checkInviteStorage(tab.log,token);
    tab.log.accessPoint('발급 원장 대조');
  }
  const enter=async()=>{
    tab.mark('발급한 초대 열기',name);
    await tab.page.goto(tab.base+'/invite/setup?token='+token);
  };
  for(const confirm of [pwd+'y',pwd]){
    await enter();await tab.fill('[name=password]',pwd);await tab.fill('[name=confirm]',confirm);
    await tab.click('[data-testid=auth-invite-setup-form] [type=submit]');
    await tab.snap(confirm===pwd?'초대 사용':'초대 확인 불일치');
  }
  tab.log.accessPoint?.('초대 사용');
  await enter();
  const different=trialSecret();
  await tab.fill('[name=password]',different);await tab.fill('[name=confirm]',different);
  await tab.click('[data-testid=auth-invite-setup-form] [type=submit]');await tab.snap('이미 사용한 초대 재제출');
  tab.log.accessPoint?.('재제출');
  tab.mark('두 번째 설정값 거부 확인',name);await login(tab.page,tab.base,name,different);await tab.snap('두 번째 설정값 로그인');
  tab.mark('초대 사용자 로그인',name);
  const status=await login(tab.page,tab.base,name,pwd);
  tab.log.invited??=[];tab.log.invited.push({name,status,tab:tabIds.get(tab.page)});
  await tab.go('/client/live');await tab.see('#liveAllStop');await tab.snap('초대 후 채널 범위');
}
// 초대와 승인 요청은 다시 만들지 않는다. 새 격리 계정의 채널 범위만 변경하고 각 로그인 결과를 분리한다.
async function assignmentScope(admin,roleTab,view){
  const {click,fill,select,loc,see,snap}=admin;
  const name='auditscope'+crypto.randomBytes(4).toString('hex'),pwd=trialSecret(),form='#user-form [name=';
  const prefix='[data-user-action-username="'+name+'"]';
  const enabled=prefix+'[data-user-set-enabled=false]',disabled=prefix+'[data-user-set-enabled=true]';
  await click('#add-user-btn');
  await fill(form+'username]',name);await fill(form+'displayName]',name);
  await select(form+'role]','viewer');
  await click('[data-assignment-view][value="'+view+'"]');
  await click('#apply-view-scope-template');
  await fill(form+'password]',pwd);await fill(form+'confirmPassword]',pwd);
  if(await loc(form+'mustChangePassword]').isChecked())await click(form+'mustChangePassword]');
  try{
    await click('#user-save-selected');
    await see('[data-user-view="'+name+'"]');
    const before=await roleTab('anonymous','채널 배정 확인');
    before.mark('새 세션',name);await login(before.page,before.base,name,pwd);
    await before.go('/client/live');await before.see('[data-source-view="'+view+'"]');await before.snap('배정 확인');
    await scopes(admin,roleTab,name,pwd,view,true);
    const target=await roleTab('anonymous','중지 전 세션');
    target.mark('새 세션',name);await login(target.page,target.base,name,pwd);await target.go('/client/live');
    await target.see('[data-source-view="'+view+'"]');await target.snap('중지 전');
    await click(enabled);await click(enabled);await see(disabled);
    await target.go('/client/live');await target.snap('중지한 계정의 이전 세션');
    await click(disabled);await see(enabled);
    const fresh=await roleTab('anonymous','재활성 세션');
    fresh.mark('새 세션',name);await login(fresh.page,fresh.base,name,pwd);await fresh.go('/client/live');
    await fresh.see('[data-source-view="'+view+'"]');await fresh.snap('재활성 후 채널');
  }finally{
    // 첫 행 관찰이 실패해도 소유 계정의 중지를 시도한다. 정리 오류로 앞선 오류를 대체하지 않는다.
    await admin.attempt('배정 실습 계정 중지',async()=>{
      await admin.go('/ops/users');
      await see('[data-user-view="'+name+'"]');
      if(await loc(enabled).count()){
        await click(enabled);await click(enabled);
      }
      await see(disabled);await snap('실습 계정 중지');
    });
  }
}
async function scopes(admin,roleTab,name,pwd,view,assignmentOnly=false){
  const {see,click,select,reload,snap,loc}=admin;
  const row='[data-user-view="'+name+'"]',assignment='[data-assignment-view][value="'+view+'"]';
  for(const state of assignmentOnly?['회수','복구']:['회수','복구','연동']){
    await reload();await see(row);await click(row);await click('#user-form [name=displayName]:enabled');
    if(state==='연동'){
      await select('#user-form [name=role]','integrator');
      await click('#apply-view-scope-template');await snap('연동 권한 템플릿');
    }else{
      if(await loc(assignment).isChecked()===(state==='회수'))await click(assignment);
      // 선택 해제만으로는 이전에 저장한 명시 권한이 바뀌지 않는다. 변경된 채널 범위를 입력란에 적용한다.
      assert.equal(await loc(assignment).isChecked(),state==='복구');
      await click('#apply-view-scope-template');
      if(!await loc('#user-scopes-input').isVisible())await click('#user-advanced > summary');
      await snap(state+' 채널 범위 적용','#user-scopes-input');
    }
    await click('#user-save-selected');
    await loc('#user-detail-panel').waitFor({state:'hidden'});
    await reload();await see(row);await snap(state+' 사용자 재조회',row);
    const user=await roleTab('anonymous',state+' 확인');
    user.mark('새 세션',name);
    await login(user.page,user.base,name,pwd);await user.go('/client/live');
    if(assignmentOnly){
      // 회수 시 빈 상태와 복구 시 채널 표시를 기다리되 반대 결과도 그대로 보존한다.
      await user.attempt(state+' 결과 표시',()=>user.see('#detail a[href="/client/request-access"]:visible, #detail [data-source-view]:visible'));
    }
    await user.snap(state+' 후 채널');
    if(!assignmentOnly){
      await user.go('/ops/users');await user.snap(state+' 사용자 권한 경계');
    }
  }
}
async function alerts(tab){
  const {click,fill,select,see,snap,loc,response}=tab;
  const id='ui-local-fixture',row='[data-alert-delivery-id="'+id+'"]';
  await see('#alertDeliverySave');
  for(const [k,v] of Object.entries({Id:id,Label:'테스트 알림',RetryMax:2,RetryBackoff:750,Endpoint:''}))
    await fill('#alertDelivery'+k,v);
  await select('#alertDeliveryKind','webhook');
  await click('#alertDeliverySave');await snap('알림 주소 누락');
  await fill('#alertDeliveryEndpoint','https://alerts.example.invalid/'+id);
  await click('#alertDeliverySave');await see(row);
  await fill('#alertDeliveryFilter',id+'-absent');await loc(row).waitFor({state:'hidden'});await snap('알림 필터 없음');
  await fill('#alertDeliveryFilter',id);await select('#alertDeliveryKindFilter','webhook');
  await select('#alertDeliveryEnabledFilter','enabled');await see(row);
  await response(()=>click('#alertDeliveryDryRun'),/\/dry-run$/,'POST');
  await snap('전송 모의','#alertDeliveryPayloadPreview');
  await response(()=>click('#alertDeliveryTest'),/\/test$/,'POST');
  await snap('모의 전송 기록',row);await click('#alertDeliveryRefresh');await see(row);await snap('알림 재조회',row);
}
async function account(ctx,a,roleTab,creds,bootstrap){
  const {loc,click,fill,select,snap,see,go,log,attempt,reload}=ctx;
  const name='audit'+(a.account||a.id).replaceAll('-','').toLowerCase();
  const pwd=trialSecret();
  if(a.route==='/setup'){
    log.bootstrap=bootstrap;
    await snap('이미 설정된 서버');await go('/login');return;
  }
  if(a.route==='/login'&&a.id!=='AUTH-036'){
    await fill('[name=username]','invalid-'+name);
    await click('[type=submit]');await snap('빈 암호');
    log.denial=await login(ctx.page,ctx.base,'invalid-'+name,pwd);
    await snap('거부');
    log.login=await login(ctx.page,ctx.base,creds.operator.username,creds.operator.password);
    await snap('로그인 후');
    return;
  }
  if(a.route==='/password/change'){
    await changeRequired(await roleTab('admin','변경 의무 계정 준비'),roleTab,name,pwd);
    return;
  }
  if(a.route==='/client/request-access'||['AUTH-036','AUTH-037','AUTH-038','AUTH-039'].includes(a.id)){
    const visitor=a.role==='anonymous'?ctx:await roleTab('anonymous','신청자');
    await visitor.go('/client/request-access');
    await visitor.click('#request-form [type=submit]');
    await visitor.snap('필수값 없음');
    for(const [k,v] of Object.entries({username:name,viewId:creds.view,reason:'시험 시청'}))await visitor.fill('#request-form [name='+k+']',v);
    await visitor.click('#request-form [type=submit]');await visitor.snap('요청');
    const admin=a.role==='admin'?ctx:await roleTab('admin','요청 검토');
    await admin.go('/ops/users');
    const button='tr:has-text("'+name+'") [data-request-'+(a.id==='AUTH-038'?'reject':'approve')+']';
    await admin.see(button);log.accessPoint?.('신청 대기');await admin.snap('승인 전 대기',button);
    if(['AUTH-036','AUTH-039','VMS-AUTH-3','VMS-REQUEST'].includes(a.id)||a.id==='UI-008'&&scoped(log)){
      const probe=await roleTab('anonymous','승인 전 세션 검사');
      if(scoped(log))probe.mark('승인 전 로그인',name);
      await login(probe.page,probe.base,name,pwd);await probe.go('/client/live');await probe.snap('대기 중 로그인과 채널');
      return;
    }
    if(a.id==='AUTH-038')await admin.click(button);
    await admin.response(()=>admin.click(button),a.id==='AUTH-038'?/\/reject$/:/\/approve$/,'POST');
    if(a.account==='usersapprove'){
      await acceptInvite(visitor,admin,'#request-invite-output',name,pwd);
      try{await scopes(admin,roleTab,name,pwd,creds.view);}finally{await retire(admin,name);}
    }else if(a.id==='AUTH-038'){
      await admin.snap('신청 거부');await login(visitor.page,visitor.base,name,pwd);
      await visitor.go('/client/live');await visitor.snap('거부 후 접근');
    }else{
      await admin.see('#request-invite-output');await admin.snap('승인 범위');
      await admin.reload();await admin.snap('승인 재조회');
    }
    return;
  }
  if(a.route==='/invite/setup'){
    const admin=await roleTab('admin','초대 발급');
    await admin.go('/ops/users');
    await admin.fill('#invite-create-form [name=username]',name);
    await admin.select('#invite-create-form [name=role]','viewer');
    await admin.select('#invite-create-form [name=viewId]',creds.view);
    await admin.click('#invite-create-form [type=submit]');
    if(a.id==='AUTH-035')await attempt('만료 확인',async()=>{
      const issuer=await roleTab('admin','별도 만료 초대');
      await expiredInvitation(issuer,await roleTab('anonymous','만료 초대 수신'),name+'x',pwd);
    });
    if(scoped(log)){
      await admin.see('#invite-create-output');
      if(a.id==='AUTH-033'){
        await invitationAudit(admin,name,ctx.auditRuntime);
        return;
      }
      const issued=/[?&]token=([^\s]+)/.exec(await admin.loc('#invite-create-output').innerText())?.[1];
      assert(issued,'발급 링크 확인 불가');
      checkInviteStorage(log,issued);
      const probe=await roleTab('anonymous','활성화 전 접근');
      probe.mark('발급 후 활성화 전 로그인',name);
      log.beforeInvite={tab:tabIds.get(probe.page),status:await login(probe.page,probe.base,name,pwd)};
      await probe.go('/client/live');await finishReads(probe);await probe.snap('활성화 전 채널 접근','body');
      log.accessPoint('초대 사용 전');
    }
    await acceptInvite(ctx,admin,'#invite-create-output',name,pwd);
    await retire(admin,name);
    return;
  }
  if(/^AUTH-(016|02[4-9]|030)$/.test(a.id))return roleBoundary(ctx,a,roleTab,name,pwd,creds.view);
  if(!['AUTH-018','AUTH-019','AUTH-020','AUTH-021','AUTH-022','AUTH-030','VMS-USERS'].includes(a.id)){
    await click('[data-user-view="admin"]');await snap('관리자 상세');
    if(a.id==='AUTH-023'){
      await click('#user-form [name=displayName]:enabled');
      await snap('마지막 관리자 보호','#user-form [name=enabled]');
      await select('#user-form [name=role]','operator');
      // 두 요청 각각의 실제 응답과 상태 표시를 분리해 보관한다.
      const observeDenial=async(action,pattern,method,label)=>{
        const result=await ctx.response(action,pattern,method);
        const body=await bodyOf(result).catch(()=>null);
        const message=body&&JSON.parse(body.toString('utf8')).error;
        if(message)await attempt(label+' 표시 시점',()=>ctx.page.getByText(message,{exact:true}).first().waitFor({state:'visible'}));
        await snap(label);
      };
      await observeDenial(()=>click('#user-save-selected'),/^\/ops\/api\/users\/admin$/,'PUT','마지막 관리자 역할 변경 거부');
      await reload();
      const button='[data-user-action-username="admin"][data-user-set-enabled=false]';
      await click(button);
      await observeDenial(()=>click(button),/^\/ops\/api\/users\/admin\/disable$/,'POST','마지막 관리자 비활성화 거부');
      return;
    }
    await click('#user-close');await click('#user-audit-refresh');return;
  }
  await click('#add-user-btn');
  const form='#user-form [name=',save='#user-save-selected';
  await click(save);await snap('필수 필드',save);
  await fill(form+'username]',name);
  await fill(form+'displayName]',name+' 검토');
  await select(form+'role]','operator');
  if(await loc(form+'mustChangePassword]').isChecked())await click(form+'mustChangePassword]');
  await fill(form+'password]',pwd);await fill(form+'confirmPassword]',pwd);
  await click(save);
  const detail='[data-user-view="'+name+'"]';
  await see(detail);await reload();await click(detail);await snap('생성 재조회');
  await click('#user-form [name=displayName]:enabled');
  await fill(form+'displayName]',name+' 변경');
  if(a.id==='AUTH-019'){
    await select(form+'role]','integrator');await click('[data-assignment-view][value="'+creds.view+'"]');
    await click('#apply-view-scope-template');
  }
  await click(save);await loc('#user-detail-panel').waitFor({state:'hidden'});
  await reload();await see(detail);await snap('계정 수정 후',detail);
  if(a.id==='AUTH-022'){
    const prior=await roleTab('anonymous','초기화 전 사용자');
    await login(prior.page,prior.base,name,pwd);await prior.go('/ops/dashboard');await prior.snap('초기화 전');
    await click('[data-user-reset-password="'+name+'"]');
    await fill('#user-reset-password',pwd);await fill('#user-reset-password-confirm',pwd);
    await ctx.response(()=>click('#user-reset-password-button'),/\/reset-password$/,'POST');await snap('암호 재사용');
    const temporary=trialSecret();
    await fill('#user-reset-password',temporary);await fill('#user-reset-password-confirm',temporary);
    await ctx.response(()=>click('#user-reset-password-button'),/\/reset-password$/,'POST');await snap('암호 초기화');
    await prior.reload();await prior.snap('기존 세션 회수');
    const next=await roleTab('anonymous','초기화 후 사용자');
    await login(next.page,next.base,name,pwd);await next.snap('이전 암호 거부');
    await login(next.page,next.base,name,temporary);await next.snap('임시 암호 변경 의무');
    const fresh=trialSecret();
    await next.fill('[name=currentPassword]',temporary);await next.fill('[name=password]',fresh);await next.fill('[name=confirm]',fresh);
    await next.click('[data-testid=auth-password-change-form] [type=submit]');await next.snap('초기화 후 변경');
    await login(next.page,next.base,name,fresh);await next.go('/ops/dashboard');await next.snap('새 암호 로그인');
    return retire(ctx,name);
  }
  const disable='[data-user-action-username="'+name+'"][data-user-set-enabled=false]';
  await click(disable);await click(disable);
  const restore='[data-user-action-username="'+name+'"][data-user-set-enabled=true]';
  await see(restore);
  const visitor=await roleTab('anonymous','비활성 검증');
  log.disabled=await login(visitor.page,ctx.base,name,pwd);
  await visitor.snap('비활성 로그인');
  if(a.id==='AUTH-021'){
    await click(restore);await see(disable);
    await attempt('활성화 후 로그인',async()=>{log.enabled=await login(visitor.page,ctx.base,name,pwd);await visitor.snap('재활성');});
    await click(disable);await click(disable);await see(restore);
  }
}


// 기본 운영자의 거부와 해당 채널만 추가 허용한 시험 계정의 접근 회수를 분리한다.
async function restrictedEvent(roleTab){
  const admin=await roleTab('admin','이벤트 접근 회수 담당');
  const name='auditphoto9001',pwd=trialSecret(),form='#user-form [name=';
  await admin.go('/ops/users');await admin.click('#add-user-btn');
  await admin.fill(form+'username]',name);await admin.fill(form+'displayName]',name);
  await admin.select(form+'role]','operator');
  await admin.fill('#user-scopes-input','ops:read\nsource:read:9001');
  await admin.fill(form+'password]',pwd);await admin.fill(form+'confirmPassword]',pwd);
  if(await admin.loc(form+'mustChangePassword]').isChecked())await admin.click(form+'mustChangePassword]');
  await admin.click('#user-save-selected');await admin.see('[data-user-view="'+name+'"]');
  const tab=await roleTab('anonymous','채널 읽기 운영자');
  let ready=false;
  try{
    tab.mark('로그인',name);
    tab.log.photoOperator={tab:tabIds.get(tab.page),status:await login(tab.page,tab.base,name,pwd)};
    await tab.go('/ops/events');
    await tab.fill('#eventFilter','desk-both');await tab.click('[data-open-event="desk-both"]');
    await tab.response(()=>tab.click('#eventSnapshot'),/^\/ops\/api\/events\/media$/,'GET',{
      kind:'snapshot',eventId:'desk-both',channelId:'9001'
    });
    await tab.see('#eventPreview img');
    await tab.snap('채널 권한 회수 전','#eventPreview img');
    ready=true;
  }finally{
    await retire(admin,name);
  }
  if(ready){
    await tab.attempt('권한 회수 후 사진과 화면 반환',async()=>{
      await tab.page.locator('#eventPreview img').waitFor({state:'detached',timeout:6500});
      await tab.snap('권한 회수 뒤 미디어');
    });
    await tab.reload();await tab.snap('권한 회수 뒤 재접속');
  }
}
async function channelExtra(ctx,a,roleTab){
  const {click,select,snap,fill,go,attempt}=ctx;
  if(['SRC-031','SRC-065','SRC-067','SRC-068','UI-047','UI-108','UI-109'].includes(a.id)){
    const role=ctx.log.observationOnly==='role-evidence',field='#onvifProbeDraftInput';
    let prepared=false;
    const apply=async()=>{
      const before=ctx.log.errors.length;
      await go('/ops/sources');await click('#add-channel');await select('#channel-form [name=kind]','onvif');
      prepared=true;
      await fill(field,'{}');await snap('비어 있는 탐색 자료','#onvifProbeDraftStatus');
      const fixture=fs.readFileSync('test/fixtures/onvif_probe_result_stub.json','utf8');
      assert.equal(digest(fixture),'a11e153de1152a6f9886f552b3c47cb13037edbcba71b3e0b3d5f45f93b2e68e');
      await fill(field,fixture);await select('#onvifProbeProfileSelect','field-sub-h264');
      if(ctx.log.observationOnly==='role-evidence'){
        const answer=await ctx.response(()=>click('#onvifProbeDraftApply'),/^\/ops\/api\/onvif\/import-draft$/,'POST');
        await finishReads(ctx);
        assert.equal(answer.status(),200);
        const n=requestIds.get(answer.request()),q=ctx.log.requests[n-1],bytes=await bodyOf(answer);
        assert(q?.n===n&&q.tab===tabIds.get(ctx.page)&&q.top&&!q.redirect&&q.method==='POST'&&
          q.status===200&&q.finished&&!q.failure&&!q.bodyError&&bytes.length&&q.body?.sha256===digest(bytes));
      }else await click('#onvifProbeDraftApply');
      await snap('Probe 초안 적용','#onvifProbeDraftStatus');
      await snap('공급자 준비','#onvifCredentialGateStatus');
      if(role)assert.equal(ctx.log.errors.length,before);
    };
    const clear=async()=>{
      const before=ctx.log.errors.length;
      await click('#onvifProbeDraftClear');await snap('초안 초기화');
      if(role){
        assert.equal(await ctx.loc(field).inputValue(),'');
        await finishReads(ctx);
        assert.equal(ctx.log.errors.length,before);
      }
      await go('/ops/sources');
    };
    if(role){
      await segment(ctx,'선택한 프로필로 초안 반영',apply);
      if(prepared)await segment(ctx,'적용 뒤 초안 해제',clear);
    }else await attempt('ONVIF 초안 선택',async()=>{await apply();await clear();});
  }
  if(['SRC-023','SRC-025','SRC-026','SRC-028','SRC-018','SRC-020','AUTH-040','UI-013','RULE-097'].includes(a.id)){
    for(const role of ['viewer','admin','operator'])await attempt('범위 '+role,async()=>{
      const tab=await roleTab(role,'화면별 권한 대조');
      for(const path of ['/client/live','/client/events','/ops/dashboard','/ops/sources','/ops/rules','/ops/users']){
        await tab.go(path);await tab.snap(role+' '+path);
      }
    });
  }
}
async function validationPanel(ctx,n){
  const {snap,click,select,loc,go,attempt,page}=ctx;
  await click('#opsRulesRefresh');await snap('저장 원본 검증','#opsRulesValidationList');
  for(const field of ['Profile','TemplateSeed','Channel']){
    await attempt('참조 검증 '+field,async()=>{
      await go('/ops/rules');await click('#opsAddVaRuleBtn');await click('#opsCreateVaRuleBtn');
      const target='#opsVaRule'+field+'Select';
      const choices=await page.locator(target+' option').evaluateAll(els=>els.map(x=>({label:x.textContent,value:x.value,disabled:x.disabled})));
      ctx.log.choices??=[];ctx.log.choices.push({n,target,choices});
      const candidates=choices.filter(x=>!x.disabled&&
        (n===93?!x.value:n===94||n===96?/비활성|disabled|inactive/i.test(x.label):x.value));
      if(!candidates.length)throw new Error('선택 가능한 검증 참조 없음 '+n+' '+field);
      for(const item of candidates.slice(0,2)){
        await select(target,item.value);await snap('참조 상태 '+field,'#opsRulesComposerSave');
      }
      if(n===100||n===101){
        const profile='#opsVaRuleProfileSelect',seed='#opsVaRuleTemplateSeedSelect';
        for(const id of [profile,seed]){
          const choices=await page.locator(id+' option').evaluateAll(els=>els.filter(e=>!e.disabled&&e.value).map(e=>e.value));
          if(choices.length)await select(id,n===101&&id===profile?choices.at(-1):choices[0]);
        }
        await ctx.fill('#opsVaRuleNameInput','입력 경계 '+n);
        await snap(n===100?'중복 우선순위 시도':'객체 불일치 시도','#opsRulesValidationList');
      }
      if(await loc('#opsRulesComposerSave').isEnabled()){
        await click('#opsRulesComposerSave');await snap('저장 응답 및 검증','#opsRulesValidationList');
      }
    });
  }
}
async function dashboardRefresh(ctx,a){
  const {page,click,snap,attempt}=ctx;
  const button=a.route==='/ops/home'?'#opsHomeRefresh':'#opsDashboardRefresh';
  await dashboardTarget(page,a.control);
  await snap('페이지 기준값',a.control);
  for(let i=0;i<3;i++)await attempt('상태 갱신 '+i,async()=>{
    const started=now();
    await new Promise(resolve=>setTimeout(resolve,250));
    await click(button);await snap('갱신 '+(i+1),a.control);
    ctx.log.refresh??=[];ctx.log.refresh.push({started,finished:now(),button,url:redact(page.url())});
  });
}
// 서버 기동 전 소유한 녹화 실습 사건에 로컬 검토 후보 하나만 연결한다. 설정 저장과 모델 호출은 하지 않는다.
function prepareManualDraft(folder,detail=false){
  const dir=path.dirname(folder);
  assert(path.basename(folder).startsWith('screen-media-')&&fs.lstatSync(folder).isDirectory());
  const events=path.join(dir,'events.jsonl');
  assert(fs.lstatSync(events).isFile());
  const records=fs.readFileSync(events,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line));
  const matches=records.filter(e=>e.eventId==='desk-both'&&e.sourceId==='9001'&&e.channelId==='9001');
  assert.equal(matches.length,1);
  const {eventId,sourceId}=matches[0];
  const row={schema:'media-server.vlm-observation.v1',observationId:eventId+'-observation',eventId,sourceId,
    inputType:'event-record',inputEvidenceRefs:{},provider:'local-fixture',model:'none',privacyMode:'local-only',
    promptProfile:'user-audit',createdAt:Date.now(),summary:'수동 검토용 라인 통과',eventExplanation:'실습용 초안',
    storageScope:'vlm-observation-store-only',falsePositiveHints:[],operatorReviewQuestions:[],latencyMs:0,
    ruleSuggestion:{kind:'line-crossing',candidateId:eventId+'-candidate',manualReviewRequired:true,autoApply:false,
      targetRoute:'/ops/rules',suggestedAction:'manual-save-in-ops-rules',rationale:'운영자 확인 필요',
      draftRule:{eventType:'line-crossing',classes:['person'],minConfidence:0.8,minDurationMs:1000,direction:'any'}}};
  if(detail){
    row.falsePositiveHints=['반사광 여부'];
    row.operatorReviewQuestions=['통행 방향을 확인했습니까?'];
  }
  const bytes=JSON.stringify(row)+'\n';
  fs.writeFileSync(path.join(dir,'events.vlm-observations.jsonl'),bytes,{flag:'wx',mode:0o600});
  return {row,digest:digest(bytes),events:digest(fs.readFileSync(events))};
}
async function visitManualDraft(ctx,a,filtered=false){
  const {page,click,snap,go,see,loc,select,response,log}=ctx;
  const {eventId}=log.draftInput.row;
  if(a.id==='RULE-104'){
    const selector='[data-approval-gated-rule-draft-event="'+eventId+'"] '+a.control;
    await see(selector);
    const link=loc(selector);
    await link.scrollIntoViewIfNeeded();
    await snap('승인 전 사건',selector);
    const target=new URL(await link.getAttribute('href'),ctx.base);
    assert(target.origin===ctx.base&&target.pathname==='/ops/rules'&&target.searchParams.get('draftEventId')===eventId);
    await click(selector);
    await page.waitForURL(target.href,{waitUntil:'domcontentloaded'});
    await see('.ops-approval-gated-rule-draft-card');
    await snap('승인 대기 초안','.ops-approval-gated-rule-draft-card');
    return;
  }
  const draft='[data-vlm-rule-draft-index="0"]';
  await see(draft);
  if(a.id==='UI-036'&&!filtered){
    const route=/^\/ops\/api\/vlm\/rule-suggestion-drafts$/;
    await response(()=>click('#opsVlmRuleDraftRefresh'),route,'GET',{limit:'10'});
    await response(()=>select('#opsVlmRuleDraftKindSelect','line-crossing'),route,'GET',{limit:'10',suggestionKind:'line-crossing'});
  }
  await see(draft);
  await loc(draft).scrollIntoViewIfNeeded();
  await snap('폼 적용 전',draft);
  assert.equal(await page.locator(a.control).count(),1);
  assert((await loc('[data-vlm-rule-draft-card="0"]').innerText()).includes(eventId));
  await click(draft);
  await loc('#opsRulesStatus').filter({hasText:eventId}).waitFor({state:'visible',timeout:4000});
  await snap('폼 적용 뒤','#opsRulesDetailPanel');
  log.draftForm=await page.locator('#opsRulesDetailPanel').evaluate(panel=>
    ['TypeSelect','ConfidenceInput','MinDurationInput','LineDirectionSelect'].map(s=>{
      const control=panel.querySelector('#opsEventRule'+s);
      return {field:s,value:control?.value,visible:!!control?.getClientRects().length};
    }));
}
// 한 화면에 세 조건의 동일한 실행 수를 복사하지 않고, 각 시도의 동작·응답·화면을 해당 탭에서 찾는다.
// 수집하는 구간과 축의 대응만 고정한다. 실제 충족 여부는 원본 봉인 뒤에 별도로 판독한다.
const stepDefinitions=[
  ['EVT-049 SAFE-056',[],'규칙과 연결된 입력 목록'],
  ['EVT-049 SAFE-056',[],'실제 분석 영상과 신규 사건'],
  ['EVT-049',['normal'],'같은 실행의 사건 목록 대조'],
  ['RULE-103',['normal'],'저장된 세 구역 규칙과 카탈로그 재조회'],
  ['EVT-049',['normal','error','boundary'],'발생 이력의 스냅샷 조건과 복원'],
  ['SAFE-056',['normal'],'운영자 첫 화면과 변경 전 채널'],
  ['SAFE-056',['normal'],'시청자 채널과 공개 범위'],
  ['RULE-102 UI-049',['normal'],'시나리오 선택과 검토 요약'],
  ['RULE-092 RULE-093 RULE-094 RULE-095 RULE-096 RULE-097 RULE-098 RULE-100 RULE-101',['normal','boundary'],'검증 목록의 대상과 문제 유형'],
  ['RULE-092',['normal','boundary'],'중복 생성 차단 '],
  ['RULE-093 RULE-094',['normal','boundary'],'편집 원본의 누락과 중지 '],
  ['RULE-100 RULE-101',['normal','boundary'],'새 규칙의 저장 전 충돌'],
  ['RULE-093 RULE-094 RULE-095 RULE-096 RULE-097 RULE-098 RULE-100 RULE-101',['normal','boundary'],'화면 이후의 별도 서버 거부 대조'],
  ['RULE-092 RULE-093 RULE-094 RULE-095 RULE-096 RULE-097 RULE-098 RULE-100 RULE-101',['normal','boundary'],'재진입 뒤 경고와 원본'],
  ['VMS-BUNDLE',['normal'],'포털 키보드 탐색 '],
  ['VMS-BUNDLE',['normal','boundary'],'역할별 정적 자료 '],
  ['VMS-BUNDLE',['error'],'자산 거부 확인 '],
  ['VMS-BUNDLE',['boundary'],'암호 변경 전 접근 '],
  ['VMS-REVIEW',['normal'],'표본 열람과 질문 제출'],
  ['VMS-REVIEW',['normal'],'같은 패키지 재진입'],
  ['VMS-REVIEW',['error'],'검토 권한 거부'],
  ['AUTH-014 AUTH-015',['normal','boundary'],'익명 문서 비노출'],
  ['AUTH-014 AUTH-015',['normal','boundary'],'관리자 등록과 목록 재조회'],
  [Object.keys(incidentTargets).filter(id=>id.startsWith('EVT-')).join(' '),['normal','error','boundary'],'운영자 사건 조회 '],
  [Object.keys(incidentTargets).filter(id=>id.startsWith('UI-')).join(' '),['normal','error'],'운영자 사건 조회 '],
  [scopeSelection['user-incidents'],['boundary'],'조건 복원과 재조회'],
  [scopeSelection['user-incidents'],['error'],'시청자 사건 접근 대조'],
  ['AUTH-004',['normal','boundary'],'인증 전후 동일 경로 대조'],
  ['AUTH-033 UI-007 UI-008',['normal'],'인증 전후 동일 경로 대조'],
  [effectSelection['user-cameras'],['normal','boundary','error'],'시청자 요약 대조 '],
  ['CLIENT-001 CLIENT-005 CLIENT-011 CLIENT-022 SAFE-031',['normal','boundary','error'],'사용자 목록과 라이브 진입'],
  ['CLIENT-005',['normal','boundary'],'중지와 재연결 및 로그아웃'],
  ['UI-014 UI-039',['normal'],'운영자 사건 화면과 실제 메뉴'],
  ['UI-014 UI-039',['normal'],'사건 화면에 대한 시청자 접근 '],
  ['UI-014 UI-039',['normal'],'시청자의 메뉴와 사건 표시 '],
  [effectSelection['user-rules'],['error','boundary'],'규칙 읽기와 새로고침'],
  [effectSelection['user-rules'],['normal'],'선택 전후와 저장 재조회'],
  ['RULE-014 RULE-015',['normal'],'출력 선택 및 복사 대조'],
  ['RULE-014 RULE-015',['normal','error','boundary'],'시청자 규칙 접근 거부'],
  ['UI-014 UI-032 UI-035 UI-045 UI-025',['error'],'쓰기 없는 별도 조회와 표시'],
  ['SRC-067 SRC-068',['normal'],'선택한 프로필로 초안 반영'],
  ['SRC-067 SRC-068',['boundary'],'적용 뒤 초안 해제'],
  ['SRC-029',['normal','error','boundary'],'라이브 비노출 확인 '],
  [Object.values(roleSelection).join(' '),['error','boundary'],'시청자에게 전달된 화면과 응답 '],
  [Object.values(roleSelection).join(' '),['error','boundary'],'시청자의 운영 경로 접근 '],
  [Object.values(roleSelection).join(' '),['error','boundary'],'운영자 문서와 실제 데이터 '],
  ['UI-021',['boundary','error'],'운영자 진입과 메뉴'],
  ['UI-009 UI-020 UI-021',['normal','error','boundary'],'운영자 화면 '],
  ['UI-009 UI-020 UI-021',['normal','boundary'],'운영자 배치 '],
  ['UI-020 UI-021',['normal','boundary'],'시청자 메뉴에서 재생'],
  ['UI-020 UI-021',['normal','boundary'],'시청자 영상 '],
  ['UI-020 UI-021',['boundary'],'시청자 정지와 반환'],
  ['UI-023 UI-025 UI-028 UI-029 UI-030 UI-034',['boundary','error'],'설치 후보와 프로필 진입'],
  ['UI-025',['normal','error','boundary'],'하드웨어 '],
  ['UI-034',['normal','error','boundary'],'직접 입력한 초안에 평가 후보 반영'],
  ['UI-023 UI-028 UI-029 UI-030',['normal','boundary'],'비활성 상태 사용자 저장'],
  ['UI-023 UI-028 UI-029 UI-030',['normal','error','boundary'],'새 문서에서 저장 상태만 조회'],
  ['UI-023 UI-028 UI-029 UI-030',['boundary'],'사용자가 저장한 행의 삭제와 목록 복귀'],
  ['AUTH-012 AUTH-013',['normal','error','boundary'],'목록·상세·새 문서에서 동일 사용자 확인'],
  ['SRC-003 SRC-004 SRC-005',['error'],'주소 없는 상태의 제출과 차단'],
  ['SRC-003 SRC-004 SRC-005',['error','boundary'],'저장과 실제 연결 가능 여부 분리'],
  ['SRC-003 SRC-004 SRC-005',['error'],'발행 또는 수신이 없는 로컬 입력 재생'],
  ['UI-014 UI-039',['boundary'],'대상 사건과 목록 진입'],
  ['UI-039',['normal','error'],'검색 조건 '],
  ['UI-039',['boundary'],'필터 새 문서 복귀'],
  ['UI-014',['normal'],'동일 사건의 검토 상태와 분류 입력'],
  ['UI-056',['normal','boundary','error'],'사건의 승인 보류 링크에서 수동 초안 진입'],
  ['RULE-093 RULE-094 RULE-096 UI-110',['boundary','error'],'메뉴에서 규칙 목록'],
  ['RULE-093 RULE-094 RULE-096 UI-110',['normal','error'],'카탈로그 재조회와 검증 목록'],
  ['UI-110',['normal','boundary'],'같은 사건의 수동 승인 후보와 검증 결과'],
  ['RULE-093 RULE-094 RULE-096',['normal','error','boundary'],'참조 검사 '],
  ['EVT-049 UI-032 UI-035 UI-045 UI-046',['normal','boundary','error'],'연결 사건과 검토 대상'],
  ['UI-045',['normal'],'요약문 검색과 검토 후보'],
  ['UI-046',['normal'],'일치하는 사건의 수동 초안 경로'],
  ['UI-035',['normal','boundary'],'검토 저장 '],
  ['SRC-002',['boundary'],'입력만 있는 채널에서 연결 복구'],
  ['RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050 RULE-051 RULE-052 RULE-053',['normal','error','boundary'],'규칙과 연결된 입력 목록'],
  ['RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050 RULE-051 RULE-052 RULE-053',['normal'],'실제 분석 영상과 신규 사건'],
  ['RULE-041 RULE-042 RULE-043 RULE-044 RULE-045 RULE-046 RULE-047 RULE-048 RULE-049 RULE-050 RULE-051 RULE-052 RULE-053',['normal'],'같은 실행의 사건 목록 대조'],
  ['UI-001',['normal','error','boundary'],'설정 후 홈 원문과 로그인 이동'],
  ['UI-002 AUTH-005 AUTH-006',['boundary'],'설정 완료 후 익명 사용자 접근'],
  ['UI-018',['normal','error','boundary'],'이전 또는 미등록 화면 '],
  ['SAFE-054 UI-047',['normal','error','boundary'],'탐색 자료 적용 전후와 자격 증명 차단'],
  ['SRC-066 UI-109',['normal','boundary'],'동일 채널과 뷰 생성·편집 후 재조회'],
  ['UI-036',['normal','error','boundary'],'목록 필터·후보 적용 후 저장 전 취소'],
];
function stepAxes(id,reason,observation){
  if(observation==='editor-evidence')return editorAxes(id,reason);
  if(observation==='actor-evidence')return actorAxes(id,reason);
  const matches=stepDefinitions.filter(([ids,,label])=>ids.split(' ').includes(id)&&
    (label.endsWith(' ')?reason.startsWith(label):reason===label));
  assert.equal(matches.length,1,'unknown visit '+id+' '+reason);
  return observation==='relationship-evidence'&&['RULE-094','RULE-096'].includes(id)?matches[0][1].filter(axis=>axis==='normal'):matches[0][1];
}
function observationStatus(log,entry){
  if(entry.setup)return entry.setup.complete?'판정 대기':'시도·부분 원본';
  if(entry.intervals.some(i=>{
    const s=log.steps[i];
    return s.ended&&s.screens.length;
  }))return '판정 대기';
  return entry.intervals.length?'시도·부분 원본':'해당 축 미관측';
}
// 발급자와 신청자가 서로 다른 탭에 있다. 주 탭 구간과 별개로 각 탭의 실제 요청과 표시를 기록한다.
function relatedTabs(log,entry){
  const inside=(tab,at)=>tab!==entry.tab&&BigInt(entry.start)<=BigInt(at)&&BigInt(at)<=BigInt(entry.end);
  return log.tabs.filter(t=>t.tab!==entry.tab).map(({tab,role,title})=>({tab,role,title,
    actions:log.actions.flatMap((a,i)=>a.tab===tab&&inside(tab,a.at)?[i+1]:[]),
    requests:log.requests.filter(q=>q.tab===tab&&inside(tab,q.start)).map(q=>q.n),
    screens:log.screens.filter(s=>s.tab===tab&&inside(tab,s.at)).map(s=>s.shot.name)
  })).filter(row=>row.actions.length||row.requests.length||row.screens.length);
}
async function segment(ctx,reason,run){
  const axes=stepAxes(ctx.log.id,reason,ctx.log.observationOnly);
  const {log,page}=ctx,tab=tabIds.get(page);
  const entry={axes,reason,tab,start:now(),before:log.actions.length};
  if((relation(log)||actorOnly(log))&&!axes.length)entry.preconditionOnly=true;
  log.steps.push(entry);
  try{
    await run();
    entry.ended=true;
  }catch(e){
    entry.error=failure(e);
    if(e.cleanup)throw e;
    log.errors.push({step:reason,message:entry.error,at:now(),action:log.actions.length});
  }finally{
    entry.end=now();
    entry.after=log.actions.length;
    const between=at=>BigInt(entry.start)<=BigInt(at)&&BigInt(at)<=BigInt(entry.end);
    entry.actions=log.actions.flatMap((act,i)=>act.tab===tab&&between(act.at)?[i+1]:[]);
    entry.requests=log.requests.filter(q=>q.tab===tab&&between(q.start)).map(q=>q.n);
    entry.screens=log.screens.filter(s=>s.tab===tab&&between(s.at)).map(s=>s.shot.name);
    if(scoped(log))entry.related=relatedTabs(log,entry);
    if(relation(log)||editorOnly(log))entry.auxiliary=companionRefs(log,log.steps.length);
    if(actorOnly(log))entry.panelPins=panelPins(log,entry);
    log.progress('구간 원본',entry);
  }
}
// 최초 계정 설정은 시험 탭이 열리기 전에 서버당 한 번만 발생한다. 설정 원본과 이후 탐색 구간은 분리한다.
function checkBootstrap(proof,dir,criteria){
  const requests=[],actions=[],screens=[];
  for(const [i,ref]of proof.files.entries()){
    assert.equal(ref.name,'setup-'+(i+1)+'.json');
    const p=path.join(dir,ref.name);
    assert(fs.lstatSync(p).isFile());
    const bytes=fs.readFileSync(p);
    assert(bytes.length===ref.bytes&&digest(bytes)===ref.sha256);
    const row=JSON.parse(bytes);
    assert.equal(row.criteria,criteria);
    if(row.action)actions.push(row.action);
    if(row.entry)screens.push({...row.entry,initial:row.initial});
    if(row.request){assert.equal(row.request.n,requests.length+1);requests.push(row.request);}
    const next=row.response||row.item;
    if(next){
      const prev=requests[next.n-1];
      assert(prev);
      for(const field of Object.keys(prev))assert.deepEqual(next[field],prev[field]);
      requests[next.n-1]=next;
    }
  }
  assert.deepEqual(actions,proof.actions);
  assert.deepEqual(screens,proof.screens);
  assert.deepEqual(requests,proof.requests);
}
function setupInterval(log,axis){
  if(!['UI-001','UI-002','AUTH-005','AUTH-006'].includes(log.id)||axis==='boundary'&&log.id==='UI-001')return;
  const proof=log.bootstrap;
  assert(proof?.role==='anonymous'&&proof.actions.length&&proof.screens.length&&proof.requests.length);
  for(const [i,r]of proof.requests.entries()){
    assert(r.n===i+1&&proof.actions[r.action-1]&&BigInt(proof.actions[r.action-1].at)<=BigInt(r.start));
    if(r.redirect&&r.main&&r.document&&r.local)assert(r.redirect<r.n&&proof.requests[r.redirect-1].destination===r.path);
  }
  const target=log.id==='UI-001'?'/':'/ops';
  const start=proof.actions.findIndex(a=>a.target===target)+1;
  assert(start>0);
  const all=proof.actions.flatMap((a,i)=>i+1>=start?[i+1]:[]);
  const submits=all.filter(i=>proof.actions[i-1].kind==='제출');
  const steps=axis==='error'?all:all.filter(i=>!submits.includes(i)||i===submits.at(-1)||log.id==='UI-002'&&axis==='normal');
  const requests=proof.requests.filter(q=>steps.includes(q.action));
  const screens=proof.screens.filter(s=>steps.includes(s.action));
  const bindings=screens.map(s=>{
    const relevant=requests.filter(q=>q.action===s.action&&q.local&&q.document&&q.main&&q.path===s.route&&q.at&&
      BigInt(q.at)<=BigInt(s.at)&&q.inspection&&q.sha256&&q.bytes>0);
    return {stage:s.stage,n:relevant.map(q=>q.n),action:s.action,shot:s.shot.name};
  });
  const need=axis==='error'||log.id==='UI-002'&&axis==='normal'?['최초 진입','강도 미달','암호 확인 불일치','로그인 복귀']:['최초 진입','로그인 복귀'];
  const complete=need.every(stage=>bindings.some(x=>x.stage===stage&&x.n.length===1))&&submits.length===3&&
    steps.filter(i=>submits.includes(i)).every(i=>requests.filter(q=>q.action===i&&q.path==='/setup'&&q.method==='POST'&&q.status&&q.location).length===1)&&
    requests.some(q=>q.action===start&&q.method==='GET'&&q.path===target&&q.location&&q.status);
  return {target,axis,actions:steps,requests:requests.map(q=>q.n),bindings,complete,digest:digest(JSON.stringify(proof))};
}
// 사건을 새로 요청한 동작과 응답 이후의 촬영을 한 구간에 결속한다. 보이는 내용은 별도로 판독한다.
function checkCards(log){
  const targets=incidentTargets[log.id],cards=log.cards??[];
  const expected=new Set();
  for(const s of log.steps){
    if(!s.reason.startsWith('운영자 사건 조회 ')&&s.reason!=='조건 복원과 재조회')continue;
    const id=s.reason.startsWith('운영자 사건 조회 ')?s.reason.slice('운영자 사건 조회 '.length):'전체';
    const channelId=id==='전체'?'':id;
    const batch=cards.filter(card=>s.screens.includes(card.shot));
    for(const card of batch){
      assert(targets.includes(card.selector)&&card.tab===s.tab&&card.channelId===channelId);
      assert(s.requests.includes(card.request)&&s.actions.includes(card.action)&&!expected.has(card.shot));
      expected.add(card.shot);
      const q=log.requests[card.request-1],screen=log.screens.find(im=>im.shot.name===card.shot);
      const proof=log.correlations.find(x=>x.n===q.n);
      assert(q.top&&!q.redirect&&q.method==='GET'&&new URL(q.url).pathname==='/ops/api/events/reviews');
      assert(proof?.url===q.url&&proof.status===q.status&&proof.action===q.action&&s.actions.includes(q.action));
      assert(proof.sha256===card.sha256&&card.sha256===q.body?.sha256&&/^[0-9a-f]{64}$/.test(card.sha256));
      const params=new URL(q.url).searchParams;
      const evidence=card.label==='증거 동시 보유'||(log.id==='UI-050'&&channelId==='9001'&&!card.label.endsWith('사건 근거'))?'both':'';
      assert.equal(card.evidence,evidence);
      for(const [key,value]of Object.entries({channelId,evidence,limit:'25',offset:'0'}))
        assert.deepEqual(params.getAll(key),value?[value]:[]);
      const page=new URL(screen.url);
      assert.equal(page.pathname,'/ops/events');
      assert.deepEqual(new URLSearchParams(page.hash.slice(1)).getAll('channel'),channelId?[channelId]:[]);
      assert.equal(page.origin,new URL(q.url).origin);
      assert.equal(screen.tab,s.tab);
      assert(screen.label===card.label&&screen.action===card.action&&card.action>=q.action);
      assert(BigInt(q.response)<=BigInt(screen.at)&&BigInt(screen.at)<=BigInt(card.at)&&BigInt(card.at)<=BigInt(s.end));
      assert(!log.requests.some(r=>r.tab===s.tab&&r.n>q.n&&BigInt(r.start)<=BigInt(screen.at)&&
        r.method==='GET'&&new URL(r.url).pathname==='/ops/api/events/reviews'));
    }
    if(s.ended){
      const labels=[s.reason==='조건 복원과 재조회'?'전체 범위 복원':id+' 사건 근거'];
      if(channelId==='9001'&&log.id.startsWith('UI-'))labels.push('증거 동시 보유');
      if(channelId==='9001'&&['UI-050','EVT-050'].includes(log.id))
        labels.push('LaneFilter needs-triage','PriorityFilter high','Sort event-time','PriorityFilter all','LaneFilter all','Sort priority');
      for(const label of labels)assert.deepEqual(batch.filter(card=>card.label===label).map(c=>c.selector),targets);
    }
  }
  assert.equal(expected.size,cards.length);
}
function checkProbes(log){
  for(const [i,detail]of (log.probes??[]).entries()){
    assert.equal(detail.reject,i===1);
    assert(i<2&&detail.before<=detail.action&&BigInt(detail.observedUntil)>=BigInt(detail.at));
    const posts=log.requests.filter(q=>q.tab===detail.tab&&q.method==='POST'&&
      BigInt(q.start)>=BigInt(detail.at)&&BigInt(q.start)<=BigInt(detail.observedUntil));
    assert.deepEqual(detail.posts,posts.map(q=>q.n));
    const attempted=log.actions.slice(detail.before,detail.action).filter(x=>
      x.tab===detail.tab&&x.action==='click'&&x.target.startsWith('#onvifProbeDraftApply '));
    assert(attempted.length<=1);
    if(!detail.ready)assert(detail.error&&!attempted.length&&!detail.request);
    if(!detail.error)assert(detail.request&&detail.response);
    if(detail.request){
      assert(attempted.length===1&&BigInt(attempted[0].at)>=BigInt(detail.ready));
      const q=posts.find(q=>q.n===detail.request);
      assert(q?.top&&!q.redirect&&new URL(q.url).pathname==='/ops/api/onvif/import-draft');
      assert(q.action>detail.before&&q.action<=detail.action&&q.status===detail.status);
      if(detail.response)assert.equal(q.body?.sha256,detail.response);
    }
    for(const name of detail.shots??[])assert(log.screens.some(s=>s.tab===detail.tab&&s.shot.name===name&&
      BigInt(s.at)>=BigInt(detail.observedUntil)&&s.action===detail.action));
  }
}
// 보조 호출은 같은 구간과 실제 로그인 탭에만 귀속하고 사용자의 브라우저 요청과 합치지 않는다.
function companionRefs(log,stage){
  return (log.companions||[]).flatMap((row,i)=>row.stage===stage?
    [{sequence:i+1,sha256:digest(JSON.stringify(row))}]:[]);
}
function verifyPreparation(log,tab){
  const record=log.tabs[tab-1],play=log.rulePlay;
  assert(tab!==1&&record.role==='operator'&&record.purpose==='사전 사건 생성');
  assert(record.closed&&BigInt(record.closed)>=BigInt(record.closing));
  const requests=log.requests.filter(q=>q.tab===tab);
  assert(requests.every(q=>BigInt(q.start)<=BigInt(record.closed)));
  const issued=requests.filter(q=>q.method==='POST'&&new URL(q.url).pathname.endsWith('/webrtc/session'));
  if(!issued.length){assert(!play?.startRequest&&!play?.stopRequest);return;}
  assert.equal(issued.length,1);
  const [start]=issued,stop=log.requests[play.stopRequest-1];
  const path='/client/api/views/'+play.view+'/webrtc/session';
  const session=start.body?.data?.sessionId;
  assert(start.n===play.startRequest&&start.status===200&&start.finished&&session);
  assert(new URL(start.url).pathname===path&&stop?.tab===tab&&stop.method==='DELETE');
  assert(stop.status===200&&stop.finished&&stop.body?.data?.ok===true&&stop.url===start.url+'/'+session);
  assert(BigInt(start.finished)<BigInt(stop.start)&&BigInt(stop.finished)<=BigInt(record.closing));
}
function checkRelationship(log){
  for(const tab of log.tabs.filter(t=>t.purpose==='사전 사건 생성')){
    verifyPreparation(log,tab.tab);
    for(const s of log.steps)assert(s.preconditionOnly?BigInt(s.end)<=BigInt(tab.closing):BigInt(s.start)>=BigInt(tab.closed));
  }
  if(['EVT-049','SAFE-056'].includes(log.id)&&log.steps.length){
    assert.equal(log.tabs.filter(t=>t.purpose==='사전 사건 생성').length,1);
  }
  const aux=log.companions||[];
  let last=0n;
  for(const skipped of log.beforeSaveErrors||[]){
    const step=log.steps[skipped.stage-1];
    assert(step?.tab===skipped.tab&&step.error&&step.error===skipped.error);
    assert(BigInt(step.start)<=BigInt(skipped.at)&&BigInt(skipped.at)<=BigInt(step.end)&&step.after===skipped.action);
  }
  for(const obs of log.attemptedSaves||[]){
    const sent=saveRequests(log,obs);
    assert.deepEqual(obs.writes,sent.map(q=>q.n));
    assert(sent.every(q=>q.status>=400&&q.status<500&&q.finished&&!q.failure));
    assert(obs.registry.index<obs.returned.index&&obs.returned.sha256===obs.registry.sha256&&!obs.blocked);
    for(const saved of [obs.registry,obs.returned])assert.equal(log.internal[saved.index].result.analysis.sha256,saved.sha256);
  }
  for(const [i,row]of aux.entries()){
    const step=log.steps[row.stage-1],user=log.tabs[row.tab-1];
    assert(step&&user?.tab===row.tab&&row.sequence===i+1&&row.owner===log.id&&row.invocation===log.invocation);
    assert(row.role===(user.assignment?.role||user.role));
    assert(BigInt(row.start)>=BigInt(step.start)&&BigInt(row.start)>=last&&BigInt(row.start)<=BigInt(row.finished));
    last=BigInt(row.finished);
    assert(last<=BigInt(step.end));
    assert(row.stage>0&&Number.isInteger(row.stage));
    if(row.tab!==step.tab){
      const a=user.assignment;
      assert(a&&a.name===row.as&&a.status===302&&a.created&&a.role==='viewer'&&user.role==='anonymous');
      const request=log.requests[a.created-1];
      assert(request?.tab===a.by&&log.tabs[a.by-1]?.role==='admin'&&request.method==='POST');
      assert([200,201].includes(request.status)&&request.sent?.data?.username===a.name);
      assert(a.view===(log.id==='RULE-097'?'94097':'94098')&&BigInt(a.at)<BigInt(row.start)&&a.disabled);
      const auth=log.requests[a.login-1];
      assert(auth?.tab===row.tab&&auth.method==='POST'&&new URL(auth.url).pathname==='/login'&&auth.status===302);
      assert(log.relationshipAccount.name===a.name&&log.relationshipAccount.disabled===a.disabled);
      assert(row.route.startsWith('/client/api/views'));
    }else assert(!row.as&&user.role==='operator');
    if(!row.error){
      assert(Number.isInteger(row.status)&&row.status>=100&&row.status<600&&row.disposed);
      assert(/^[a-f0-9]{64}$/.test(row.payload.sha256)&&row.payload.size>=0);
      assert(BigInt(row.start)<=BigInt(row.headersAt)&&BigInt(row.headersAt)<=BigInt(row.end)&&BigInt(row.end)<=last);
    }
    if(row.method==='POST'&&row.route.endsWith('/webrtc/session')){
      if(!row.payload?.data?.sessionId)assert(!row.error&&[400,403,404].includes(row.status)&&row.payload?.data?.error);
      else{
        const d=aux[i+1];
        assert(row.released&&d?.tab===row.tab&&d.stage===row.stage&&d.method==='DELETE'&&
          d.route===row.route+'/'+row.payload.data.sessionId&&!d.error&&[200,204].includes(d.status));
        assert(step.error);
      }
    }
  }
  for(const [i,step]of log.steps.entries()){
    assert.deepEqual(step.auxiliary,companionRefs(log,i+1));
    if(step.preconditionOnly){
      assert(['EVT-049','SAFE-056'].includes(log.id)&&step.tab!==1&&step.axes.length===0);
      assert(log.tabs[step.tab-1].purpose==='사전 사건 생성'&&log.tabs[step.tab-1].role==='operator');
    }else assert(step.tab===1);
  }
}
function checkSteps(log){
  if(actorOnly(log))verifyIdentity(log);
  if(editorOnly(log)&&!relation(log)){
    for(const [i,step]of log.steps.entries())assert.deepEqual(step.auxiliary,companionRefs(log,i+1));
    for(const row of log.companions||[]){
      const step=log.steps[row.stage-1];
      assert(row.tab===step.tab&&row.role==='operator'&&row.owner===log.id&&row.invocation===log.invocation);
      assert(row.method==='GET'&&row.route===(log.id==='RULE-006'?'/client/api/views':'/ops/api/runtime/status'));
      assert(BigInt(step.start)<=BigInt(row.start)&&BigInt(row.finished)<=BigInt(step.end));
      if(!row.error)assert(row.disposed&&/^[a-f0-9]{64}$/.test(row.payload.sha256));
    }
  }
  const replay=log.policyPlay||log.removal?.replay;
  if(editorOnly(log)&&replay?.play){
    assert.equal(replay.release,returnedPlay(log,replay));
    assert.equal(replay.same,selectedPlay(log,replay));
    assert(log.requests[replay.play-1].actor?.same);
    assert.equal(replay.tab,1);
    assert.equal(replay.view,'9002');
    assert.equal(replay.rule,log.id==='RULE-006'?'3920006':'9301');
  }
  if(relation(log))checkRelationship(log);
  if(surfaceOnly(log))checkSurface(log);
  if(scoped(log)&&log.probes)checkProbes(log);
  if(scoped(log)&&incidentTargets[log.id])checkCards(log);
  assert(Array.isArray(log.steps),'missing independent action intervals');
  if(!log.steps.length)assert(log.errors.length>0,'no action or error recorded');
  const names=['normal','error','boundary'];
  for(const [i,s]of log.steps.entries()){
    assert.deepEqual(s.axes,stepAxes(log.id,s.reason,log.observationOnly));
    if(scoped(log))assert.deepEqual(s.related,relatedTabs(log,s));
    if((relation(log)||actorOnly(log))&&!s.axes.length)assert.equal(s.preconditionOnly,true);
    else assert(s.axes.length&&new Set(s.axes).size===s.axes.length&&s.axes.every(x=>names.includes(x)));
    assert(s.reason&&log.tabs[s.tab-1]?.tab===s.tab&&((s.ended===true)!==!!s.error));
    assert.equal(s.before,log.actions.filter(x=>BigInt(x.at)<BigInt(s.start)).length);
    assert.equal(s.after,log.actions.filter(x=>BigInt(x.at)<=BigInt(s.end)).length);
    assert(BigInt(log.start)<=BigInt(s.start)&&BigInt(s.start)<=BigInt(s.end)&&BigInt(s.end)<=BigInt(log.end));
    if(i)assert(BigInt(log.steps[i-1].end)<=BigInt(s.start));
    const between=at=>BigInt(s.start)<=BigInt(at)&&BigInt(at)<=BigInt(s.end);
    assert.deepEqual(s.actions,log.actions.flatMap((act,j)=>act.tab===s.tab&&between(act.at)?[j+1]:[]));
    assert.deepEqual(s.requests,log.requests.filter(q=>q.tab===s.tab&&between(q.start)).map(q=>q.n));
    assert.deepEqual(s.screens,log.screens.filter(x=>x.tab===s.tab&&between(x.at)).map(x=>x.shot.name));
    for(const n of s.requests){
      const q=log.requests[n-1];
      assert(q.n===n&&q.tab===s.tab&&q.action>=s.before&&q.action<=s.after);
    }
  }
  for(const entry of log.observations){
    const axis=entry.key.split('/').at(-1);
    assert.deepEqual(entry.intervals,log.steps.flatMap((s,i)=>s.axes.includes(axis)?[i]:[]));
    assert.deepEqual(entry.setup,setupInterval(log,axis));
    assert.equal(entry.status,observationStatus(log,entry));
  }
}
// 접근이 요구되는 화면은 실제 역할별 메뉴를 클릭한다. 링크 누락을 주소 이동으로 보충하지 않는다.
async function menuVisit(ctx,route){
  const {page,log,loc,see,click,mark,base,response}=ctx;
  if(page.url()==='about:blank')await ctx.go(log.tabs[tabIds.get(page)-1].role==='viewer'?'/client/dashboard':'/ops/home');
  const nav='nav.image-nav-tabs',toggle='button.vms-nav-toggle';
  await see('header.app-chrome[data-vms-shell]');
  if(!await loc(nav).isVisible()){
    await click(toggle);
    await see(nav);
  }
  const selector=nav+' a[href="'+route+'"]';
  const links=await page.locator(nav+' a').evaluateAll(nodes=>nodes.map(x=>({
    href:x.getAttribute('href'),label:x.innerText.trim(),visible:!!x.getClientRects().length,current:x.getAttribute('aria-current')
  })));
  const record={tab:tabIds.get(page),from:new URL(page.url()).pathname,route,links,at:now()};
  (log.menus??=[]).push(record);
  assert.equal(await page.locator(selector).count(),1,'missing or repeated role link '+route);
  const link=loc(selector);
  assert(await link.isVisible()&&new URL(await link.getAttribute('href'),base).origin===base);
  const res=await response(async()=>{
    mark('메뉴',route);record.action=log.actions.length;
    await link.click();
  },new RegExp('^'+route+'$'));
  record.request=requestIds.get(res.request());
  assert(res.request().isNavigationRequest());
  await page.waitForURL(base+route,{waitUntil:'domcontentloaded'});
  await see('header.app-chrome[data-vms-shell]');
}
async function geometry(ctx,width,theme,route,viewer){
  const {page,log,click,snap,see,mark,loc}=ctx;
  mark('화면 폭',route,width);
  await page.setViewportSize({width,height:900});
  await see('header.app-chrome[data-vms-shell="'+(width<=860?'compact':'wide')+'"]');
  if(await loc('html').getAttribute('data-theme')!==theme)await click('#themeToggleBtn');
  await page.waitForFunction(t=>document.documentElement.dataset.theme===t,theme,{timeout:3000});
  if(viewer){
    await see('[data-tile="0"] video');
    await frames(ctx,'[data-tile="0"] video');
  }
  const layout=await page.evaluate(()=>{
    const groups={
      menu:'header.app-chrome, nav.image-nav-tabs',table:'table',form:'form',
      control:'button, input, select, textarea, nav a',video:'video',text:'th, td, label, h1, h2, p, [role=status]'
    };
    const rows=[];
    for(const [kind,sel]of Object.entries(groups)){
      for(const x of document.querySelectorAll(sel)){
        const r=x.getBoundingClientRect(),style=getComputedStyle(x);
        if(!r.width||!r.height||style.visibility!=='visible'||!Number(style.opacity))continue;
        let parent=x.parentElement,scroller;
        while(parent&&parent!==document.body){
          const overflow=getComputedStyle(parent).overflowX;
          if(['auto','scroll'].includes(overflow)&&parent.scrollWidth>parent.clientWidth){
            const rect=parent.getBoundingClientRect();
            scroller={x:rect.x,right:rect.right,width:rect.width};break;
          }
          parent=parent.parentElement;
        }
        const cx=r.x+r.width/2,cy=r.y+r.height/2,hit=document.elementFromPoint(cx,cy);
        const points=[0.2,0.5,0.8].map(f=>{
          const top=document.elementFromPoint(r.x+r.width*f,cy);
          return top?{own:x.contains(top),id:top.id,tag:top.tagName}:null;
        });
        const range=document.createRange();
        range.selectNodeContents(x);
        const lines=kind==='text'?Array.from(range.getClientRects(),l=>[l.left,l.right,l.top,l.bottom]):undefined;
        rows.push({kind,id:x.id,tag:x.tagName,x:r.x,y:r.y,width:r.width,height:r.height,scroller,points,lines,
          client:x.clientWidth,scroll:x.scrollWidth,overflow:style.overflowX,hit:hit?x.contains(hit):null,
          video:kind==='video'?{width:x.videoWidth,height:x.videoHeight,ready:x.readyState,time:x.currentTime}:undefined});
      }
    }
    return {path:location.pathname,width:innerWidth,documentWidth:document.documentElement.scrollWidth,
      theme:document.documentElement.dataset.theme,rows};
  });
  (log.geometry??=[]).push({tab:tabIds.get(page),at:now(),action:log.actions.length,route,width,theme,layout});
  await snap(route+' '+width+' '+theme,'header.app-chrome');
}
async function workspaces(ctx,a,roleTab){
  const mobile=a.id==='UI-021',small=[320,390,760],large=[1180,1600];
  const widths=mobile?small:large;
  const routes=a.id==='UI-009'?['/ops/home']:['/ops/dashboard','/ops/home','/ops/recordings','/ops/events'];
  if(mobile)await segment(ctx,'운영자 진입과 메뉴',async()=>{
    await ctx.go('/ops');await ctx.snap('기본 진입','header.app-chrome');
  });
  for(const route of routes){
    await segment(ctx,'운영자 화면 '+route,async()=>{
      // 사건은 제품 상단 메뉴에서 제공되지 않는 별도 진단 경로다.
      if(route==='/ops/events')await ctx.go(route);
      else await menuVisit(ctx,route);
      if(route==='/ops/recordings'){
        const state=ctx.loc('#opsRecordingStatusText');
        await state.filter({hasText:/조회 가능한 채널이 없습니다\.|녹화 중/}).waitFor({state:'attached'});
        if((await state.innerText()).trim()==='조회 가능한 채널이 없습니다.'){
          await ctx.snap('채널 없음 표시만 확인','#opsRecordingStatusText');
        }else await ctx.loc('#opsRecordingChannelFilter option[value="9001"]').waitFor({state:'attached'});
      }
      if(route==='/ops/dashboard'){
        await dashboardTarget(ctx.page,'#ops-root-cause');
        await ctx.see('.ops-workspace-diagnostic-grid');
      }
    });
    for(const width of a.id==='UI-009'?[...small,...large]:widths){
      if(new URL(ctx.page.url()).pathname!==route)break;
      await segment(ctx,'운영자 배치 '+route+' '+width,
        ()=>geometry(ctx,width,width===390||width===1180?'dark':'light',route,false));
    }
  }
  if(a.id==='UI-009')return;
  const view=await roleTab('viewer','시청자 재생 중 폭 전환');
  await segment(view,'시청자 메뉴에서 재생',async()=>{
    await menuVisit(view,'/client/live');
    await view.see('[data-source-view]:visible');
    const source=view.loc('[data-source-view]:visible');
    ctx.log.viewSelection=await source.getAttribute('data-source-view');
    await view.key('[data-source-view]:visible','Enter');
    await view.see('[data-tile="0"] video');
  });
  try{
    for(const width of widths)await segment(view,'시청자 영상 '+width,
      ()=>geometry(view,width,width===390||width===1180?'dark':'light','/client/live',true));
  }finally{
    await segment(view,'시청자 정지와 반환',async()=>{
      await view.click('#liveAllStop');await view.snap('정지한 타일','[data-tile="0"] video');
    });
  }
}
// 표시 시험에 필요한 활성·대체 상태만 사전 준비한다. 저장과 재조회는 사용자가 누르는 버튼으로 별도 수행한다.
async function prepareProfiles(ctx,owned,api){
  const catalog=await api('GET','/ops/api/vlm/evaluation-results',null,[200]);
  const candidate=catalog.profileCandidates.find(x=>x.id==='eval-qwen8b-event-review-default');
  assert(candidate?.provenanceRef.candidateDigest&&catalog.catalogRevision);
  const modes=['active','fallback'];
  for(const status of modes){
    const active=status==='active',id='axis-display-'+status;
    const endpoint='/ops/api/vlm/profiles/'+id;
    await api('GET',endpoint,null,[404]);
    const effects={runtimeVlmCallPerformed:false,cloudProviderApiCalled:false,credentialStored:false,sidecarStored:false,
      eventPostPayloadChanged:false,webrtcDataChannelSchemaChanged:false,sseMetadataSchemaChanged:false,
      wsMetadataSchemaChanged:false,rtspOrWebrtcMediaPathChanged:false,viewerClientExposureAdded:false};
    const policy=active?'local-runtime':'disabled';
    const profile={schema:'media-server.vlm-profile.v1',id,
      selectedOptionId:'local-qwen3-vl-8b',model:'Qwen/Qwen3-VL-8B-Instruct',runtime:active?'ollama':'not-configured',
      provider:'user-supplied-local-runtime',privacyMode:'local-only',cloudOptInAcknowledged:false,
      promptProfile:{id:'event-review-default',version:'v1',language:'ko-en'},
      activation:{enabled:active,status,fallbackProfileId:active?'':'axis-display-active',disabledReason:''},
      evaluation:{candidateId:active?candidate.id:'',expectedCatalogRevision:active?catalog.catalogRevision:'',
        expectedProvenanceDigest:active?candidate.provenanceRef.candidateDigest:''},
      runtimeContract:{schema:'media-server.vlm-runtime-opt-in-contract.v1',targetStep:'V210-S01',mode:policy,status:policy,
        defaultEnabled:false,operatorOptInRequired:true,operatorOptInAcknowledged:active,runtimeCallAllowed:false,
        providerCallAllowed:false,providerFieldSmokeRequired:false,
        sideEffects:{...effects,modelArtifactDownloaded:false,modelArtifactBundled:false}},
      storageScope:'profile-storage-only',sourceStep:'V390-REVIEW4-65',contractInvariants:effects};
    owned.push(endpoint);
    await api('PUT',endpoint,profile,[200,201]);
    const {vlmProfile:value}=await api('GET',endpoint,null,[200]);
    assert(value?.id===id&&value.activation.status===status&&value.runtimeContract.runtimeCallAllowed===false&&
      value.runtimeContract.providerCallAllowed===false,'unsafe or incomplete initial profile');
  }
}
async function profileObservation(ctx,a,probe){
  const {log,page,base,click,loc,see,snap,fill,select,reload,response}=ctx;
  const owned=[];
  const api=async(method,route,data,allowed,stage='사전 준비')=>{
    assert(route.startsWith('/ops/api/vlm/')&&new URL(route,base).origin===base);
    const item={stage,method,route,start:now(),input:data&&digest(JSON.stringify(data))};
    (log.preparation??=[]).push(item);
    const res=await page.request.fetch(base+route,{method,headers:{Origin:base},maxRedirects:0,
      ...(data?{data}:{}),timeout:5000});
    try{
      const b=await res.body();
      Object.assign(item,{end:now(),status:res.status(),sha256:digest(b)});
      assert(allowed.includes(item.status),'profile preparation status '+item.status);
      if(item.status===404||method==='DELETE')return;
      const body=JSON.parse(b);
      if(body.vlmProfile)item.profile=clean(body.vlmProfile);
      return body;
    }finally{await res.dispose();}
  };
  const id=['UI-023','UI-029'].includes(a.id)?a.id.toLowerCase()+'-review4-fixture':'axis-'+a.id.toLowerCase()+'-disabled';
  if(log.observationOnly==='role-evidence'&&['UI-023','UI-029'].includes(a.id))
    assert(a.conditions.every(c=>c.input.includes('id='+id+',')));
  const row='#opsVlmProfileRows [data-vlm-profile-row="'+id+'"]',del=row+' [data-delete-vlm-profile]';
  const endpoint='/ops/api/vlm/profiles/'+id;
  const get=async()=>{
    await see('[data-vlm-option-id="local-qwen3-vl-8b"]');
    await see('#opsVlmSaveProfile');
    await openVlmTechnical(ctx);
  };
  try{

    if(['UI-028','UI-030'].includes(a.id)){
      try{await prepareProfiles(ctx,owned,api);}
      catch(e){log.errors.push({step:'프로필 표시용 데이터 준비',message:failure(e),at:now()});}
    }
    await segment(ctx,'설치 후보와 프로필 진입',async()=>{
      await ctx.go('/ops/vlm');await get();await snap('설치와 평가 후보','#opsVlmOptionRows');
    });
    if(a.id==='UI-025'){
      const hardware='#opsVlmHardwareClass';
      const states=await loc(hardware).locator('option').evaluateAll(ops=>ops.map(x=>x.value));
      log.hardware=states;
      for(const value of states){
        if(await loc(hardware).inputValue()===value)continue;
        await segment(ctx,'하드웨어 '+value,async()=>{
          await response(()=>select(hardware,value),/^\/ops\/api\/vlm\/install-connection\/dry-run$/,'GET',{hardwareClass:value});
          await snap('지원 범위 '+value,'#opsVlmDecisionText');
        });
      }
      return;
    }
    if(a.id==='UI-034'){
      await segment(ctx,'직접 입력한 초안에 평가 후보 반영',async()=>{
        const pick='[data-vlm-evaluation-candidate-id="eval-qwen8b-event-review-default"]';
        await see(pick);
        await click('[data-vlm-option-id="local-qwen3-vl-4b"]');
        await fill('#opsVlmProfileId',id);
        await fill('#opsVlmDisabledReason','operator-review');
        await snap('평가 전',pick);
        await click(pick);
        await snap('평가 후','#opsVlmEvaluationSelectionSummary');
        await discardVlmDraft(ctx,'beforeunload',reload);await get();await snap('미저장 복귀','#opsVlmProfileRows');
      });
      return;
    }
    await api('GET',endpoint,null,[404]);owned.push(endpoint);
    await segment(ctx,'비활성 상태 사용자 저장',async()=>{
      await click('[data-vlm-option-id="local-qwen3-vl-8b"]');
      await fill('#opsVlmProfileId',id);
      await select('#opsVlmActivationStatus','disabled');
      await fill('#opsVlmDisabledReason','operator-disabled');
      assert(!await loc('#opsVlmProfileEnabled').isChecked());
      await snap('저장 직전','#opsVlmSaveProfile');
      await response(()=>click('#opsVlmSaveProfile'),new RegExp('^'+endpoint+'$'),'PUT');
      await see(row);await snap('저장 결과',row);
      if(probe)await finishReads(ctx);
    });
    await segment(ctx,'새 문서에서 저장 상태만 조회',async()=>{
      await response(reload,/^\/ops\/api\/vlm\/profiles$/);
      await get();await see(row);
      await snap('재조회 목록','#opsVlmProfileRows');
      log.profileRows=await page.locator('[data-vlm-profile-row]').evaluateAll(nodes=>nodes.map(x=>({
        id:x.dataset.vlmProfileRow,cells:Array.from(x.cells,c=>c.innerText),visible:x.getClientRects().length>0})));
      if(a.id==='UI-028'){
        await click('#opsVlmProfileEnabled');await snap('체크 후 저장 목록',row);
        await click('#opsVlmProfileEnabled');await snap('체크 복원',row);
      }
    });
    if(probe)await probe(id);
    await segment(ctx,'사용자가 저장한 행의 삭제와 목록 복귀',async()=>{
      await discardVlmDraft(ctx,'confirm',()=>click(del));await snap('삭제 확인',del);
      await response(()=>discardVlmDraft(ctx,'confirm',()=>click(del)),new RegExp('^'+endpoint+'$'),'DELETE');
      await loc(row).waitFor({state:'detached'});
      if(probe)await finishReads(ctx);
      await reload();await get();await snap('삭제 후 목록','#opsVlmProfileRows');
      if(probe)await finishReads(ctx);
    });
  }finally{
    const problems=[];
    for(const endpoint of owned.reverse()){
      try{
        const prior=await api('GET',endpoint,null,[200,404],'복원 전 확인');
        if(prior){
          assert.equal(prior.vlmProfile?.id,endpoint.split('/').at(-1));
          await api('DELETE',endpoint,null,[200],'시험 데이터 복원');
          await api('GET',endpoint,null,[404],'복원 후 확인');
        }
      }catch(e){problems.push(e);}
    }
    if(problems.length)throw Object.assign(problems[0],{cleanup:true});
  }
}
// 계정 저장소의 비공개 값은 대조하는 동안에만 사용한다. 원문 대신 위치별 일치 건수만 기록한다.
function exposureCounts(text,secrets){
  return {keys:(text.match(/\b(passwordHash|passwordHistory|tokenHash|sessionSecret)\b/gi)||[]).length,
    values:secrets.filter(value=>value&&[value,encodeURIComponent(value),value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')]
      .some(literal=>text.includes(literal))).length};
}
async function accountScope(ctx,env){
  const {log,click,loc,page,see,snap}=ctx;
  const raw=fs.readFileSync(env.handle.runtime.auth.usersFile);
  const {users}=JSON.parse(raw);
  const values=new Set();
  for(const u of users)for(const value of [u.passwordHash,...(u.passwordHistory||[])])if(typeof value==='string'&&value.length)values.add(value);
  const target=log.id==='AUTH-013'?users.find(u=>u.username==='audithistory013'&&u.passwordHash&&u.passwordHistory?.length):
    users.find(u=>u.username==='admin'&&u.passwordHash);
  assert(target&&values.size);
  const username=target.username;
  assert(/^[a-zA-Z0-9_-]+$/.test(username));
  const row='[data-user-view="'+username+'"]';
  const bound={role:target.role,who:digest(username),hashPresent:!!target.passwordHash,history:target.passwordHistory?.length,
    file:digest(raw),checks:[]};
  log.accountProbe=bound;
  log.inspectBytes=bytes=>exposureCounts(bytes.toString('utf8'),[...values]);
  const check=async stage=>{
    const html=await page.content();
    const input=await page.locator('input, textarea').evaluateAll(nodes=>nodes.map(e=>e.value).join('\n'));
    const result={stage,at:now(),action:log.actions.length,markup:exposureCounts(html,[...values]),fields:exposureCounts(input,[...values])};
    bound.checks.push(result);
    if(!result.markup.values&&!result.fields.values)await snap(stage,row);
  };
  await segment(ctx,'목록·상세·새 문서에서 동일 사용자 확인',async()=>{
    await menuVisit(ctx,'/ops/users');
    await see(row);await check('사용자 목록');
    await click(row);await see('#user-close');await check('계정 상세');
    bound.sameUser=await loc('#user-form [name=username]').inputValue()===username;
    await click('#user-close');
    await ctx.response(ctx.reload,/^\/ops\/api\/users$/);
    await see(row);await check('목록 복귀');
  });
}
// 같은 번호의 보존 행이 있으면 새 시험의 소유 자원으로 간주하지 않는다.
function assertNoOwned(ctx,env,id){
  internal(ctx.log,env.handle.runtime,'등록 전 '+id);
  const state=ctx.log.internal.at(-1).result;
  assert(!state.sources.value.sources.some(x=>x.sourceId===id)&&!state.views.value.views.some(x=>x.viewId===id));
}
async function returnOwned(ctx,env,id){
  const {log}=ctx;
  const active=stage=>{
    internal(log,env.handle.runtime,stage+' '+id);
    const state=log.internal.at(-1).result;
    return [state.sources.value.sources.filter(x=>x.sourceId===id),state.views.value.views.filter(x=>x.viewId===id)]
      .map(rows=>{assert(rows.length<2);return rows.length===1&&rows[0].enabled!==false;});
  };
  try{
    await ctx.go('/ops/sources');await ctx.see('#add-channel');
    const [source,view]=active('정리 직전');
    const row='[data-delete-channel="'+id+'"]';
    if(source||view){
      // 접힌 채널 작업 메뉴 안의 버튼은 존재를 확인한 뒤 실제 메뉴를 열어 누른다.
      await ctx.click('[data-view-channel="'+id+'"]');
      await ctx.page.locator(row).waitFor({state:'attached',timeout:4000});
      await ctx.click(row);await confirmDisable(ctx,id,row,{sources:source,views:view});
      await ctx.reload();await ctx.snap('시험 원본 반환 '+id);
    }
    assert.deepEqual(active('정리 후'),[false,false]);
    log.restore.push({stage:'시험 채널 '+id,at:now(),source,view,returned:true});
  }catch(e){
    log.restore.push({stage:'시험 채널 '+id,at:now(),message:failure(e),returned:false});
    throw Object.assign(e,{cleanup:true});
  }
}
async function unavailableSource(ctx,env,kind){
  const {log,page,loc,snap,see,select,fill,click,key}=ctx;
  const form='#channel-form [name=',save='#channel-save-selected';
  let id,test,owned=false;
  try{
    await segment(ctx,'주소 없는 상태의 제출과 차단',async()=>{
      await menuVisit(ctx,'/ops/sources');await click('#add-channel');await select(form+'kind]',kind);
      await fill(form+'displayName]','미연결 시험 '+kind);
      id=await loc(form+'channelId]').inputValue();
      assert(/^\d+$/.test(id));
      assertNoOwned(ctx,env,id);
      owned=true;
      await click(save);await snap('필수 입력 차단','#channel-validation');
    });
    if(!owned||!log.steps.at(-1).ended)return;
    assert.equal(await loc(form+'channelId]').inputValue(),id);
    assertNoOwned(ctx,env,id);
    const unavailable='unavailable-'+crypto.randomUUID();
    test=kind==='webrtc'?null:await upstream(env.primary,'sample_h264.mp4',log,'http');
    const address=test?new URL('/'+unavailable+(kind==='http'?'.mp4':'/whep'),test.url).href:unavailable;
    const field=kind==='webrtc'?'webrtcSourceId':kind+'Url';
    const result={id,kind,plannedMissing:true,expectedPath:test?digest(new URL(address).pathname):null,attempted:false};
    log.inputs.push(result);
    await segment(ctx,'저장과 실제 연결 가능 여부 분리',async()=>{
      await fill(form+field+']',address);
      result.attempted=true;
      await click(save);await see('[data-channel-progress][data-state="confirmed"]',6000);
      await snap('저장 후 수신 전');
      await ctx.reload();
      const selectRow='[data-view-channel="'+id+'"]';
      await see(selectRow);
      await click(selectRow);await see('#channel-form [name=displayName]:enabled');
      await snap('저장 후 재조회',selectRow);
      internal(log,env.handle.runtime,'미연결 원본 '+id);
    });
    if(result.attempted)await segment(ctx,'발행 또는 수신이 없는 로컬 입력 재생',async()=>{
      await menuVisit(ctx,'/client/live');
      const control='[data-source-view="'+id+'"]';
      await see(control);await click(control);
      const chosen=control+'[aria-selected=true]';
      await see(chosen);
      const video='[data-tile="0"] video';
      // 클릭으로 이미 시작했으면 같은 타일의 요청을 중복 생성하지 않는다.
      const pattern=new RegExp('^/client/api/views/'+id+'/webrtc/session$');
      if(!log.requests.some(r=>r.method==='POST'&&pattern.test(new URL(r.url,ctx.base).pathname)))
        await ctx.response(()=>key(chosen,'Enter'),pattern,'POST');
      const row=log.requests.find(r=>r.method==='POST'&&pattern.test(new URL(r.url,ctx.base).pathname));
      if(row){
        await page.waitForFunction(sel=>{
          const item=document.querySelector(sel);
          return item&&(/오류|실패|연결할 수|준비되지|실패했|400|error|unavailable/i.test(item.innerText)||item.querySelector('video')?.videoWidth);
        },'[data-tile="0"]',{timeout:5000}).catch(()=>{result.displayPending=true;});
        result.play=row.n;
      }
      result.video=await page.locator(video).evaluateAll(nodes=>nodes.map(v=>({width:v.videoWidth,ready:v.readyState,
        frames:v.getVideoPlaybackQuality().totalVideoFrames,tracks:v.srcObject?.getTracks().length})));
      await snap('재생 시도 결과',video);
      await click('#liveAllStop');await snap('재생 중단');
    });
  }finally{
    try{
      if(owned)await returnOwned(ctx,env,id);
    }catch(e){throw Object.assign(e,{cleanup:true});}
    finally{if(test)try{await test.close();}catch(e){throw Object.assign(e,{cleanup:true});}}
  }
}
// 같은 결과가 다시 나와도 이전 렌더링과 구분하려고 질의 직전의 첫 자식을 추적한다.
async function searchDisplay(ctx,action,expected,candidates=false){
  const {page,log,loc}=ctx;
  const id=candidates?'opsVlmSummaryCandidate':'opsIncidentSearch';
  const target='#'+id+'Rows',summary='#'+id+'Summary';
  const before=await loc(target).evaluateHandle(e=>e.firstChild);
  try{
    const r=await ctx.response(action,/^\/ops\/api\/events\/reviews$/,'GET',expected);
    const body=await bodyOf(r),memory=JSON.parse(body).memorySearch;
    const review=memory.vlmSummaryCandidateReview,raw=candidates?review.sourceCandidateReport.candidates:memory.hits;
    assert(Array.isArray(raw));
    const ids=raw.map(x=>candidates?x.eventId||x.observationId:x.documentId);
    assert(ids.every(Boolean));
    const query=expected.q||memory.query;
    assert(query&&(!candidates||!review.error));
    const attr=candidates?'data-vlm-summary-candidate-event':'data-incident-memory-hit';
    const item={at:now(),request:requestIds.get(r.request()),responseSha256:digest(body),target,ids,query};
    (log.searchDisplays??=[]).push(item);
    const expectedText='query "' +query+'" · '+ids.length+(candidates?' VLM summary candidate':' hit');
    await page.waitForFunction(({before,target,summary,attr,ids,expectedText})=>{
      const root=document.querySelector(target),label=document.querySelector(summary);
      if(!root?.firstChild||before===root.firstChild||!label?.innerText.startsWith(expectedText)||!root.getClientRects().length)return false;
      const rows=Array.from(root.querySelectorAll('['+attr+']'));
      return rows.length===ids.length&&rows.every((row,i)=>row.getClientRects().length&&row.getAttribute(attr)===ids[i])&&
        (rows.length>0||root.innerText.includes('없습니다'));
    },{before,target,summary,attr,ids,expectedText},{timeout:4000});
    item.renderedAt=now();
    item.summary=await loc(summary).innerText();
    item.rows=await page.locator(target+' ['+attr+']:visible').evaluateAll((els,key)=>els.map(e=>e.getAttribute(key)),attr);
    assert.deepEqual(item.rows,ids);
    return r;
  }finally{await before.dispose();}
}
// 저장에 따른 자동 목록 조회가 끝난 다음 새 문서의 독립 조회를 시작한다.
async function saveReview(ctx,save){
  const {log}=ctx;
  await finishReads(ctx);
  let put;
  const get=await ctx.response(async()=>{
    put=await ctx.response(()=>ctx.click(save),/^\/ops\/api\/events\/reviews\/desk-both$/,'PUT');
  },/^\/ops\/api\/events\/reviews$/);
  assert.equal(put.status(),200);
  assert.equal(get.status(),200);
  const start=requestIds.get(put.request()),last=requestIds.get(get.request());
  assert(start<last);
  // 응답 헤더만 온 조회와 본문까지 도착한 조회를 구분하고, 새 문서 이동 전 모든 형제 요청을 대조한다.
  await finishReads(ctx);
  const origin=log.requests[start-1],rows=log.requests.slice(start).filter(q=>q.tab===origin.tab&&q.action===origin.action);
  const linked={put:start,list:last,reads:[]};
  (log.afterSave??=[]).push(linked);
  for(const path of ['/ops/api/audit','/ops/api/alerts/deliveries','/ops/api/events/status','/ops/api/events/reviews']){
    const hits=rows.filter(q=>q.method==='GET'&&new URL(q.url,ctx.base).pathname===path);
    assert.equal(hits.length,1,path);
    const [q]=hits;
    assert(q.top&&!q.redirect&&q.status===200&&q.finished&&!q.failure&&!q.bodyError&&q.body?.sha256&&
      BigInt(q.start)>=BigInt(origin.response)&&BigInt(q.finished)>=BigInt(q.start),path);
    linked.reads.push(q.n);
  }
  assert(origin.finished&&origin.body?.sha256&&!origin.failure&&!origin.bodyError&&linked.reads.at(-1)===last);
  linked.at=now();
}
async function incidentInputs(ctx,a){
  const {snap,click,see,loc,select,fill,response,reload,log}=ctx;
  const id='desk-both',row='[data-event-review-row][data-event-id="'+id+'"]';
  const save=row+' [data-event-review-save]';
  await segment(ctx,log.observationOnly==='effect-evidence'?'운영자 사건 화면과 실제 메뉴':'대상 사건과 목록 진입',async()=>{
    await ctx.go('/ops/events');await see(save);
    await snap('사건별 검토 행',save);
    if(log.observationOnly==='effect-evidence')await menuExposure(ctx);
  });
  if(a.id==='UI-039'){
    for(const [field,name,value]of [['Input','q','desk-both'],['SourceFilter','sourceId','9001'],
      ['StartTime','startTimeMs','1'],['EndTime','endTimeMs','2000000000000'],
      ['StatusFilter','incidentStatus','in-progress'],['RuleFilter','ruleId','9301']]){
      const sel='#opsIncidentSearch'+field;
      await segment(ctx,'검색 조건 '+name,async()=>{
        const r=await searchDisplay(ctx,()=>field==='StatusFilter'?select(sel,value):fill(sel,value),{[name]:value});
        await see('#opsIncidentSearchSummary');
        await snap('조건 적용 '+name,'#opsIncidentSearchSummary');
        (log.matches??=[]).push({field,n:requestIds.get(r.request()),at:now(),
          summary:await loc('#opsIncidentSearchSummary').innerText(),
          hits:await ctx.page.locator('[data-incident-memory-hit] mark:visible').evaluateAll(els=>els.map(e=>({
            documentId:e.closest('[data-incident-memory-hit]').dataset.incidentMemoryHit,text:e.innerText})))});
      });
    }
    if(log.observationOnly!=='effect-evidence')await segment(ctx,'필터 새 문서 복귀',async()=>{await reload();await see(save);await snap('필터 초기화',row);});
    return;
  }
  const key=k=>row+' [data-event-review-field="'+k+'"]';
  await segment(ctx,'동일 사건의 검토 상태와 분류 입력',async()=>{
    await select(key('reviewStatus'),'reviewing');
    await select(key('classification'),'false-positive');
    await fill(key('note'),'현장 검토 '+a.id);
    await fill(key('incidentId'),'incident-axis-014');
    await select(key('incidentStatus'),'in-progress');
    await fill(key('actionTarget'),'operator-triage-'+a.id);
    await snap('저장 직전',save);
    await saveReview(ctx,save);
    await response(reload,/^\/ops\/api\/events\/reviews$/);
    await see(save);await snap('새 문서의 같은 사건',row);
  });
}
// 실행 전 새로 생성한 격리 레지스트리에 시험 전용 참조만 추가한다. 다른 실행의 저장 파일은 열지 않는다.
function prepareReferences(folder,playback=false,relationships=false){
  const registry=path.join(path.dirname(folder),'registry');
  assert(path.basename(folder).startsWith('screen-media-')&&fs.lstatSync(registry).isDirectory());
  const files={},owned={};
  const imports=path.join(folder,'imports');
  fs.mkdirSync(imports,{mode:0o700});
  for(const name of ['va_tracking_event_1280x720_30fps_h264.mp4','va_tracking_event_long_1280x720_30fps_h264.mp4']){
    const source=path.join('video','imports',name),dest=path.join(imports,name);
    assert(fs.lstatSync(source).isFile());
    fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
    owned[name]=digest(fs.readFileSync(source));
    assert.equal(digest(fs.readFileSync(dest)),owned[name]);
  }
  if(playback)return owned;
  for(const key of ['sources','views','analysis']){
    const p=path.join(registry,key+'.json');
    assert(fs.lstatSync(p).isFile()&&fs.lstatSync(p).nlink===1);
    const bytes=fs.readFileSync(p);
    files[key]=JSON.parse(bytes);
    owned[key]={before:digest(bytes)};
  }
  const {profiles,rules,vaRules}=files.analysis,{sources}=files.sources,{views}=files.views;
  const add=(rows,field,from,id,props)=>{
    const matches=rows.filter(x=>x[field]===from);
    assert.equal(matches.length,1);
    assert(!rows.some(x=>x[field]===id));
    const item={...structuredClone(matches[0]),[field]:id,...props};
    rows.push(item);
    return item;
  };
  // 연결 전용 행이므로 원본의 조회·변경과 구분한다. 송신이나 자동 실행은 구성하지 않는다.
  add(profiles,'id','9101','9694',{name:'비활성 프로필',enabled:false});
  add(rules,'id','9201','9794',{name:'비활성 템플릿',enabled:false});
  for(const [id,profile,template]of [['9893','9693','9201'],['9883','9101','9793'],['9894','9694','9201'],['9884','9101','9794']]){
    const row=add(vaRules,'id','9301',id,{name:'참조 점검 '+id,enabled:false});
    row.analysis.profileId=profile;
    row.templateStart.ruleId=template;
  }
  assert(!profiles.some(x=>x.id==='9693')&&!rules.some(x=>x.id==='9793'));
  if(relationships)relationshipInputs(folder,files,add);
  else for(const [id,rule,active]of [['94096','9896',true],['94097','9897',false]]){
    const file='channel-'+id+'.mp4',label='격리 채널 '+id;
    fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,file),fs.constants.COPYFILE_EXCL);
    add(sources,'sourceId','9001',id,{displayName:label,file,canonicalSourceKey:'file:'+file,enabled:active,recording:undefined});
    add(views,'viewId','9001',id,{displayName:label,sourceId:id,defaultRuleId:rule,allowedRuleIds:[rule],enabled:!active});
    add(vaRules,'id','9301',rule,{name:'비활성 검증 '+id,source:{kind:'file',file},enabled:false});
  }
  for(const [key,data]of Object.entries(files)){
    const p=path.join(registry,key+'.json');
    const bytes=JSON.stringify(data);
    assert.equal(digest(fs.readFileSync(p)),owned[key].before);
    fs.writeFileSync(p,bytes);
    owned[key].after=digest(bytes);
    assert.equal(digest(fs.readFileSync(p)),owned[key].after);
  }
  return owned;
}

// 잘못된 참조를 실제 목록과 상세 화면에서 열도록 소유한 초기 레지스트리에만 넣는다.
// 중복 표시용 쌍과 서버 중복 생성 거부를 검증할 정상 원본은 서로 다른 식별자를 쓴다.
function relationshipInputs(folder,files,add){
  const {profiles,rules,vaRules}=files.analysis;
  const clone=(rows,id,seed,fields)=>add(rows,'id',seed,id,fields);
  for(const [table,id,seed] of [[profiles,'9692','9101'],[rules,'9792','9201'],[vaRules,'9892','9301']]){
    const first=clone(table,id,seed,{name:'중복 확인 하나 '+id,enabled:false});
    table.push({...structuredClone(first),name:'중복 확인 둘 '+id});
  }
  const person=clone(profiles,'9691','9101',{name:'사람 전용',trackingClasses:['person']});
  person.analysis.classes=['person'];
  const vehicle=clone(profiles,'9681','9101',{name:'차량 전용',trackingClasses:['vehicle']});
  vehicle.analysis.classes=['vehicle'];
  const template=clone(rules,'9791','9201',{name:'차량 전용'});
  template.analysis.classes=['vehicle'];template.analysis.profileId='9681';
  const makeChannel=(id,viewId,ids)=>{
    const file=id+'.mp4',displayName='대조 '+id;
    fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,file),fs.constants.COPYFILE_EXCL);
    add(files.sources.sources,'sourceId','9001',id,{file,displayName,enabled:true,canonicalSourceKey:'file:'+file,recording:undefined});
    add(files.views.views,'viewId','9001',viewId,{sourceId:id,displayName,enabled:true,defaultRuleId:ids[0]||'',
      allowedRuleIds:ids,allowedOverlayModes:['raw','va-overlay','va-rule']});
    return file;
  };
  const makeRule=(id,file,priority=Number(id))=>{
    const v=clone(vaRules,id,'9301',{name:'관계 '+id,priority,enabled:true,source:{kind:'file',file}});
    v.analysis.profileId='9101';v.templateStart.ruleId='9201';
    return v;
  };
  makeChannel('93095','94095',['9895']);
  makeRule('9895','rule-095-unregistered-source.mp4');
  makeRule('9896',makeChannel('93096','94096',['9896']));
  files.views.views.find(x=>x.viewId==='94096').enabled=false;
  makeRule('9886',makeChannel('93086','94086',['9886']));
  files.sources.sources.find(x=>x.sourceId==='93086').enabled=false;
  const assigned=makeChannel('93097','94097',['9897']);
  makeRule('9897',assigned);
  makeRule('98970',assigned);
  makeRule('98971',makeChannel('93970','94970',['98971']));
  makeRule('9898',makeChannel('93098','94098',[]));
  const file=makeChannel('93100','94100',['9890','98902']);
  makeRule('9890',file);
  makeRule('98901',file,0);
  makeRule('98902',makeChannel('93102','94102',['98902']),9890);
  makeChannel('93101','94101',[]);
  // 연속 입력은 별도 분석 재생 도구에서 화면 재조회와 연결된 원본으로만 확인한다.
  for(const [id,left,right,top,bottom]of [['9913',.1,.4,.1,.5],['9914',.1,.5,.1,.5],['9915',.7,.9,.1,.5]]){
    assert(!rules.some(x=>x.id===id));
    const arrival=id==='9915';
    const points=[[left,top],[right,top],[right,bottom],[left,bottom]].map(([x,y])=>({x,y}));
    const scenario={type:'re-entry',enabled:true,reEntryWindowMs:3000,cooldownMs:1000,targetClasses:['person']};
    if(id==='9913')Object.assign(scenario,{reEntryMode:'configured-zones',reEntryZoneIds:['9915']});
    rules.push({id,name:'재조회 '+id,enabled:true,analysis:{classes:['person']},ruleKind:arrival?'basic':'scenario',
      event:{type:arrival?'presence':'re-entry',region:{type:'polygon',points},minConfidence:arrival?.99:.1,minDurationMs:0},
      ...arrival?{}:{scenario}});
  }
}

// 화면과 분리한 서버 교차 관측이다. 탭과 쿠키 저장소는 공유해도 이 결과를 클릭으로 기록하지 않는다.
async function companion(ctx,method,route,data){
  const {base,page,log}=ctx;
  const url=new URL(route,base);
  const tracking=editorOnly(log)&&method==='GET'&&route==='/ops/api/runtime/status';
  assert(url.origin===base&&(tracking||/^\/(?:lab\/analysis|client\/api\/views|ops\/api\/rules)(?:\/|$)/.test(url.pathname)));
  const tab=tabIds.get(page),actor=log.tabs[tab-1];
  const row={method,route,tab,start:now(),body:data&&clean(data),stage:log.steps.length,
    owner:log.id,invocation:log.invocation,role:actor.assignment?.role||actor.role,as:actor.assignment?.name};
  row.sequence=(log.companions??=[]).push(row);
  let response,first;
  try{
    response=await page.context().request.fetch(url.href,{method,headers:{Origin:base},data,timeout:7500,maxRedirects:0});
    row.status=response.status();
    row.headersAt=now();
    assert.equal(response.url(),url.href);
    const bytes=await response.body();
    row.payload=payload(bytes);
    if(method==='POST'&&route.endsWith('/webrtc/session'))sessionBody(row.payload);
    row.end=now();
  }catch(e){
    row.error=failure(e);first=e;
  }finally{
    if(response)try{await response.dispose();row.disposed=true;}
    catch(e){row.disposeError=failure(e);row.error??=row.disposeError;first??=e;}
    row.finished=now();
    log.progress('별도 서버 원본',{...row});
  }
  if(first)throw first;
  return row.payload.data;
}

async function unchangedRules(ctx,method,route,body,list){
  const {log}=ctx;
  const before=await companion(ctx,'GET',list);
  assert(before);
  let primary;
  try{await companion(ctx,method,route,body);}
  catch(e){primary=e;log.errors.push({step:'보조 저장 요청',at:now(),message:failure(e)});}
  try{
    const after=await companion(ctx,'GET',list);
    assert.equal(digest(JSON.stringify(after)),digest(JSON.stringify(before)),'예상 외 규칙 변경');
  }catch(e){
    log.errors.push({step:'보조 저장 이후 원본 확인',at:now(),message:failure(e)});
    throw Object.assign(primary||e,{cleanup:true});
  }
  if(primary)throw primary;
}

async function collision(ctx){
  const {log,click,see,loc,snap}=ctx;
  for(const [kind,table,key,number]of [['EventRule','rules','rule','9201'],['VaRule','va-rules','vaRule','9301']]){
    await segment(ctx,'중복 생성 차단 '+number,async()=>{
      await click('#opsAdd'+kind+'Btn');await click('#opsCreate'+kind+'Btn');
      const input=loc('#ops'+kind+'IdInput');
      (log.idFields??=[]).push({kind,visible:await input.isVisible(),editable:await input.isEditable(),value:await input.inputValue()});
      await snap('신규 입력과 중복 경고 '+number,'#opsRulesValidationList');
      if(editorOnly(log))await ctx.key('#opsRulesComposerClose','Enter');
      else await click('#opsRulesComposerClose');
      await see('#opsRulesRefresh');
      const path='/lab/analysis/'+table;
      const detail=await companion(ctx,'GET',path+'/'+number);
      assert.equal(detail[key]?.id,number);
      await unchangedRules(ctx,'POST',path,detail[key],path);
      await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
      await finishReads(ctx);
      await snap('생성 거부 뒤 목록 '+number,'#opsRulesValidationList');
    });
  }
}

async function rejectedSave(ctx,id){
  const {log}=ctx;
  const path='/lab/analysis/va-rules';
  const va=await companion(ctx,'GET',path+'/9301');
  assert.equal(va.vaRule?.id,'9301');
  const variant=(key,profile,template,classes,file='va_four_scene_sample.mp4')=>{
    const rule=structuredClone(va.vaRule);
    Object.assign(rule,{id:key,name:'참조 거부 '+key,enabled:true,priority:id==='RULE-100'?9890:Number(key),source:{kind:'file',file}});
    rule.analysis.profileId=profile;rule.analysis.classes=[classes];
    rule.templateStart.ruleId=template;
    return rule;
  };
  const inputs={
    'RULE-093':[variant('9893','9693','9201','person'),variant('9893','9101','9793','person')],
    'RULE-094':[variant('9894','9694','9201','person'),variant('9894','9101','9794','person')],
    'RULE-100':[variant('3920100','9101','9201','person','93100.mp4')],
    'RULE-101':[variant('9891','9681','9791','person','93101.mp4'),variant('9891','9691','9791','vehicle','93101.mp4')]
  }[id];
  for(const [i,item]of inputs.entries()){
    try{await unchangedRules(ctx,'PUT',path+'/'+item.id,item,path);}
    catch(e){
      log.errors.push({step:'검증 변형 '+(i+1),message:failure(e),at:now(),remaining:inputs.length-i-1});
      if(e.cleanup)throw e;
    }
  }
}

async function clientPair(ctx,id,rule){
  const target='/client/api/views/'+id+'/webrtc/session';
  const {log}=ctx;
  const start=log.companions?.length??0;
  try{
    const res=await companion(ctx,'POST',target,rule?{overlayMode:'va-rule',ruleId:rule}:{overlayMode:'raw'});
    const creation=log.companions[start];
    if(!res?.sessionId){
      if([400,403,404].includes(creation.status)&&res?.error)return;
      throw Error('발급 결과 확인 불가');
    }
    // 예상하지 못한 할당은 최초 응답과 반환을 분리한다. 식별자가 불명확하면 서버 전체 반환까지 보류한다.
    const problem=Error('차단 요청에 세션 발급');
    log.errors.push({step:'세션 발급',at:now(),message:problem.message});
    assert(typeof res.sessionId==='string'&&/^[a-zA-Z0-9_-]+$/.test(res.sessionId));
    await companion(ctx,'DELETE',target+'/'+res.sessionId);
    creation.released=[200,204].includes(log.companions.at(-1).status);
    throw problem;
  }catch(e){
    const creation=log.companions?.[start];
    if(creation){
      creation.failure??=failure(e);creation.failedAt??=now();
    }
    if(!creation?.released)e.cleanup=true;
    throw e;
  }
}
async function clientRelationship(ctx,roleTab,n){
  const {log}=ctx,id='9409'+n%10;
  const admin=await roleTab('admin','단일 뷰 할당');
  const name='auditlink'+crypto.randomBytes(5).toString('hex'),pwd=trialSecret();
  const fill=(key,value)=>admin.fill('#user-form [name='+key+']',value);
  let issued,first,actor;
  const account=log.relationshipAccount={name,view:id,by:tabIds.get(admin.page)};
  try{
    await menuVisit(admin,'/ops/users');await admin.click('#add-user-btn');
    await fill('username',name);await fill('displayName',name);
    await admin.select('#user-form [name=role]','viewer');
    const offered='[data-assignment-view][value="'+id+'"]';
    if(!await admin.loc(offered).isChecked())await admin.click(offered);
    await admin.click('#apply-view-scope-template');
    await fill('password',pwd);await fill('confirmPassword',pwd);
    const change='#user-form [name=mustChangePassword]';
    if(await admin.loc(change).isChecked())await admin.click(change);
    account.requested=now();
    issued=await admin.response(()=>admin.click('#user-save-selected'),/^\/ops\/api\/users$/,'POST');
    account.status=issued.status();
    account.created=requestIds.get(issued.request());
    assert([200,201].includes(account.status));
    await admin.see('[data-user-view="'+name+'"]');
    const user=await roleTab('anonymous','단일 뷰 할당 계정');
    user.mark('새 세션',name);
    const status=await login(user.page,user.base,name,pwd);
    actor=log.tabs[tabIds.get(user.page)-1];
    const auth=log.requests.filter(q=>q.tab===actor.tab&&new URL(q.url).pathname==='/login'&&q.method==='POST');
    assert.equal(auth.length,1);
    actor.assignment={...account,status,at:now(),role:'viewer',login:auth[0].n};
    assert.equal(status,302);
    await user.go('/client/live');
    await user.see('[data-source-view="'+id+'"]');
    await finishReads(user);
    if(editorOnly(log)){
      const selector='[data-source-view="'+id+'"]';
      await framePanel(user,user.loc(selector),selector);
    }
    await user.snap('허용 목록과 노출 범위','[data-source-view="'+id+'"]');
    const views='/client/api/views';
    const before=await companion(user,'GET',views);
    assert.deepEqual(before.views.map(v=>v.viewId),[id]);
    await companion(user,'GET',views+'/'+id);
    if(n===97){
      await user.go('/client/dashboard#view=94970');await finishReads(user);
      await user.snap('권한 밖 대시보드 지정 뒤 실제 선택','body');
      await companion(user,'GET',views+'/94970/dashboard');
      await clientPair(user,'94970');
    }
    await user.go('/client/live#view='+id+'&mode=va-rule&rule='+(n===97?'98970':'9898'));
    await finishReads(user);
    await user.snap('목록 밖 규칙 지정 뒤 실제 선택','[data-source-view="'+id+'"]');
    await clientPair(user,id,n===97?'98970':'9898');
    await companion(user,'GET',views);
  }catch(e){
    first=e;
    log.errors.push({step:'배정 계정 관측',at:now(),message:failure(e)});
  }finally{
    if(account.requested)try{
      if(!issued||[200,201].includes(account.status)||account.status>=500){
        await retire(admin,name);
        account.disabled=now();
        if(actor)actor.assignment.disabled=account.disabled;
      }else assert(account.status>=400&&account.status<500);
    }catch(e){
      log.errors.push({step:'배정 계정 정리',at:now(),message:failure(e)});
      throw Object.assign(first||e,{cleanup:true});
    }
  }
  if(first)throw first;
}


async function draftPanel(ctx,label){
  const panel='#opsRulesReviewLoop';
  const review=await ctx.loc(panel).evaluate(el=>({
    at:performance.now(),visible:!!el.getClientRects().length,text:el.innerText,
    links:[...el.querySelectorAll('a')].map(a=>({text:a.innerText,path:new URL(a.href).pathname,visible:!!a.getClientRects().length}))
  }));
  (ctx.log.drafts??=[]).push({at:now(),label,review});
  if(review.visible)await ctx.snap('저장 전 검토 '+label,panel);
}

async function saveBoundary(ctx,label){
  const {log,click,loc,snap}=ctx;
  const obs={label,tab:tabIds.get(ctx.page),start:now(),before:log.actions.length};
  const button='#opsRulesComposerSave';
  const record=label=>{
    internal(log,ctx.auditRuntime,label);
    const analysis=log.internal.at(-1).result.analysis;
    assert(analysis?.sha256);
    return {index:log.internal.length-1,sha256:analysis.sha256};
  };
  // 클릭 이전 화면을 읽지 못하면 저장 시도로 기록하지 않는다.
  try{
    await draftPanel(ctx,label);
    obs.registry=record('저장 시도 직전 '+label);
  }catch(e){
    const partial={label,tab:obs.tab,stage:log.steps.length,at:now(),error:failure(e),action:log.actions.length};
    (log.beforeSaveErrors??=[]).push(partial);
    log.progress('클릭 전 중단',partial);
    throw e;
  }
  (log.attemptedSaves??=[]).push(obs);
  let primary,settled=false;
  try{
    obs.active=await loc(button).isEnabled();
    if(obs.active)await click(button);
  }catch(e){obs.actionError=failure(e);primary=e;}
  try{
    await finishReads(ctx);
    settled=true;
    obs.feedback=await ctx.page.evaluate(()=>['opsRulesStatus','opsRulesReviewConflictDetail','opsRulesReviewMissingDetail',
      'opsRulesReviewEventTypeDetail','opsRuleSaveProgress'].map(id=>{
        const e=document.getElementById(id);
        return {id,visible:!!e?.getClientRects().length,text:e?.innerText};
      }));
    await snap('저장 시도와 피드백 '+label,'#opsRulesStatus');
  }catch(e){obs.feedbackError=failure(e);primary??=e;}
  finally{
    obs.after=log.actions.length;
    obs.until=now();
    const sent=saveRequests(log,obs);
    obs.writes=sent.map(q=>q.n);
    try{
      obs.returned=record('저장 시도 직후 '+label);
      assert(settled&&obs.returned.sha256===obs.registry.sha256,'응답 대기 또는 저장 전후 원장 불일치');
      assert(sent.every(q=>q.status>=400&&q.status<500&&q.finished&&!q.failure),'예상하지 않은 쓰기 또는 응답 누락');
    }catch(e){
      obs.blocked=failure(e);
      log.progress('저장 뒤 격리 유지',obs);
      throw Object.assign(primary||e,{cleanup:true});
    }
  }
  if(primary)throw primary;
}
function saveRequests(log,obs){
  return log.requests.filter(x=>x.tab===obs.tab&&BigInt(x.start)>=BigInt(obs.start)&&
    BigInt(x.start)<=BigInt(obs.until)&&!['GET','HEAD'].includes(x.method));
}
async function relationshipMatrix(ctx,a,env,roleTab){
  const {log,snap,click,see,loc,response}=ctx;
  const n=Number(a.id.slice(-3));
  await segment(ctx,'검증 목록의 대상과 문제 유형',async()=>{
    await menuVisit(ctx,'/ops/rules');
    await see('#opsRulesRefresh');
    await response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
    await finishReads(ctx);
    await see('#opsRulesValidationList');
    log.matrix=await loc('#opsRulesValidationList').innerText();
    await snap('초기 저장 상태의 검증 행','#opsRulesValidationList');
    if(editorOnly(log))await visibleWarnings(ctx,n);
  });
  if(n===92)await collision(ctx);
  if([93,94].includes(n)){
    for(const target of n===93?['9893','9883']:['9894','9884']){
      await segment(ctx,'편집 원본의 누락과 중지 '+target,async()=>{
        await ctx.reload();await click('#opsAddVaRuleBtn');
        await click('[data-ops-rule-action="view-va"][data-ops-rule-id="'+target+'"]');
        if(editorOnly(log)){
          await ctx.key('#opsVaRuleNameInput:enabled','End');await see('#opsVaRuleNameInput:enabled');
        }else await see('#opsRulesComposerSave:enabled');
        await see('#opsRulesComposerSave');
        await internalRuleForm(ctx,'편집 '+target);
        await snap('원본 참조 '+target,'#opsRulesComposerSave');
        const fields=log.forms.at(-1).fields;
        const field=target.startsWith('989')?'Profile':'TemplateSeed';
        const chosen=fields.find(v=>v.id==='opsVaRule'+field+'Select')?.value;
        const requested=(field==='Profile'?'969':'979')+n%10;
        if(chosen===requested||chosen==='')await saveBoundary(ctx,target);
        else log.errors.push({step:'참조 대상 변경 '+target,message:'원본 선택이 보존되지 않아 다른 대상을 저장하지 않음',at:now()});
        await finishReads(ctx);await snap('참조와 버튼 상태 '+target,'#opsRulesValidationList');
      });
    }
  }
  if(n===100||n===101){
    await segment(ctx,'새 규칙의 저장 전 충돌',async()=>{
      await click('#opsAddVaRuleBtn');await click('#opsCreateVaRuleBtn');
      await ctx.fill('#opsVaRuleNameInput','클래스와 우선순위 대조');
      await ctx.select('#opsVaRuleChannelSelect',n===100?'93100':'93101');
      await ctx.select('#opsVaRuleProfileSelect',n===100?'9101':'9691');
      await ctx.select('#opsVaRuleTemplateSeedSelect',n===100?'9201':'9791');
      if(await loc('#opsVaRuleGeometryDefaultBtn').isVisible())await click('#opsVaRuleGeometryDefaultBtn');
      await internalRuleForm(ctx,'선택 직후');
      await snap('저장 전 입력과 충돌','#opsRulesComposerSave');
      await saveBoundary(ctx,a.id);
      if(n===101&&log.attemptedSaves.at(-1).writes.length===0){
        await ctx.select('#opsVaRuleProfileSelect','9681');
        await internalRuleForm(ctx,'차량 프로필로 변경');
        await snap('프로필 변경 뒤','#opsRulesComposerSave');
      }
      await click('#opsRulesComposerClose');
    });
  }
  if(n!==92)await segment(ctx,'화면 이후의 별도 서버 거부 대조',async()=>{
    internal(log,env.handle.runtime,'서버 대조 전');
    try{
      if(n===95)await clientPair(ctx,'94095','9895');
      else if(n===96){
        await clientPair(ctx,'94096','9896');
        await clientPair(ctx,'94086','9886');
      }else if(n===97||n===98)await clientRelationship(ctx,roleTab,n);
      else await rejectedSave(ctx,a.id);
    }finally{internal(log,env.handle.runtime,'서버 대조 후');}
  });
  await segment(ctx,'재진입 뒤 경고와 원본',async()=>{
    await ctx.reload();await see('#opsRulesRefresh');await click('#opsRulesRefresh');await finishReads(ctx);
    await snap('재진입 후 경고','#opsRulesValidationList');
    internal(log,env.handle.runtime,'재진입 이후');
  });
}

async function relationshipVisit(ctx,a,env,roleTab){
  ctx.auditRuntime=env.handle.runtime;
  const {log,see,select,click,snap}=ctx;
  if(a.id==='UI-049'||a.id==='RULE-102'){
    await segment(ctx,'시나리오 선택과 검토 요약',async()=>{
      await menuVisit(ctx,'/ops/rules');
      if(a.id==='UI-049'){
        await select('#opsScenarioBuilderType','re-entry');
        await snap('빌더 재진입 선택','#opsScenarioBuilderType');
      }
      await click('#opsAddEventRuleBtn');await click('#opsCreateEventRuleBtn');
      await select('#opsEventRuleModeSelect','scenario');await select('#opsEventRuleTypeSelect','re-entry');
      await see('#opsEventRuleReEntryModeSelect');
      await draftPanel(ctx,'기본 구역');
      await snap('기본 재진입','#opsEventRuleReEntryModeSelect');
      await select('#opsEventRuleReEntryModeSelect','configured-zones');
      await ctx.fill('#opsEventRuleRestrictedZonesInput','zone-a');
      await snap('도착 영역 미입력','#opsRulesComposerSave');
      await draftPanel(ctx,'도착 구역 미입력');
      await ctx.fill('#opsEventRuleReEntryZonesInput','zone-b');
      await internalRuleForm(ctx,'저장 전 요약 대조');
      await snap('입력과 예상 동작','#opsRulesComposerSave');
      await draftPanel(ctx,'도착 구역 입력');
      await click('#opsRulesComposerClose');
      await ctx.reload();await finishReads(ctx);
      await snap('취소 후 카탈로그','#opsRulesValidationList');
    });
    return;
  }
  if(!crossZone(a))return relationshipMatrix(ctx,a,env,roleTab);
  if(a.id==='RULE-103'){
    return segment(ctx,'저장된 세 구역 규칙과 카탈로그 재조회',async()=>{
      await menuVisit(ctx,'/ops/rules');
      await see('#opsRulesRefresh');await finishReads(ctx);
      const catalog=await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
      log.refresh=requestIds.get(catalog.request());
      await finishReads(ctx);await snap('재조회 결과','[data-testid="ops-rules-page"]');
      internal(log,env.handle.runtime,'화면으로 읽은 구역');
      for(const id of ['9913','9914','9915'])await companion(ctx,'GET','/lab/analysis/rules/'+id);
      await click('#opsAddEventRuleBtn');
      for(const id of ['9913','9914','9915']){
        await ctx.attempt('재진입 상세 '+id,async()=>{
          await click('[data-ops-rule-action="view-event-template"][data-ops-rule-id="'+id+'"]');
          await internalRuleForm(ctx,'선택한 구역 '+id);
          await snap('구역과 유형 '+id,'#opsEventRuleTypeSelect');
          if(id!=='9915')await snap('재진입 방식 '+id,'#opsEventRuleReEntryModeSelect');
        });
      }
    });
  }
  // 사건을 만드는 계정 세션과 검증을 받는 조회 세션은 서로 다른 컨텍스트다.
  const pre=await roleTab('operator','사전 사건 생성',true);
  const preTab=tabIds.get(pre.page);
  log.tabs[preTab-1].purpose='사전 사건 생성';
  pre.auditRuntime=ctx.auditRuntime;
  let failureBeforeReturn;
  try{await pre.attempt('영상과 재진입 이력',()=>rulePlayback(pre,a,env));}
  catch(e){failureBeforeReturn=e;}
  try{
    await pre.drain();
    const item=log.tabs[preTab-1];
    item.closing=now();
    await pre.page.context().close();
    assert(pre.page.isClosed());
    await pre.drain();
    item.closed=now();
    verifyPreparation(log,preTab);
    log.progress('사전 생성 탭 종료',item);
  }catch(e){
    log.errors.push({step:'사전 준비 반환',at:now(),message:failure(e)});
    throw Object.assign(failureBeforeReturn||e,{cleanup:true});
  }
  if(failureBeforeReturn)throw failureBeforeReturn;
  if(a.id==='EVT-049')await segment(ctx,'같은 실행의 사건 목록 대조',async()=>{
    const res=await ctx.response(()=>ctx.go('/ops/events'),/^\/ops\/api\/events\/status$/);
    await finishReads(ctx);await see('#eventRecordRows');
    log.history={tab:tabIds.get(ctx.page),at:now(),n:requestIds.get(res.request()),
      text:await ctx.loc('#eventRecordRows').innerText(),from:preTab};
    await snap('발생 이력','#eventRecordRows');
  });
  if(a.id==='SAFE-056')await segment(ctx,'운영자 첫 화면과 변경 전 채널',async()=>{
    await ctx.go('/ops');await finishReads(ctx);await snap('운영자 기본 경로','body');
  });
  if(a.id==='EVT-049')await segment(ctx,'발생 이력의 스냅샷 조건과 복원',async()=>{
    const filter='#eventRecordsEvidenceSelect';
    await see(filter);await finishReads(ctx);
    const old=await ctx.loc(filter).inputValue();
    assert.notEqual(old,'snapshot');
    const status=/^\/ops\/api\/events\/status$/;
    await ctx.response(()=>select(filter,'snapshot'),status,'GET',{evidence:'snapshot'});
    await finishReads(ctx);await snap('스냅샷 적용 뒤','#eventRecordRows');
    await ctx.response(()=>select(filter,old),status);
    await finishReads(ctx);await snap('필터 복원 뒤','#eventRecordRows');
  });
  if(a.id==='SAFE-056')await segment(ctx,'시청자 채널과 공개 범위',async()=>{
    const viewer=await roleTab('viewer','시청자 채널과 사건');
    for(const route of ['/client/live','/client/dashboard','/client/events']){
      await viewer.go(route);await finishReads(viewer);await viewer.snap('시청자 '+route,'body');
    }
    await ctx.reload();await finishReads(ctx);await snap('운영자 첫 화면 복귀','[data-testid="ops-home-page"]');
  });
}

async function ruleReferences(ctx,a){
  const {page,loc,click,see,response,snap,log}=ctx;
  if(a.id==='UI-056'){
    await segment(ctx,'사건의 승인 보류 링크에서 수동 초안 진입',
      async()=>{
        await ctx.go('/ops/events');
        await visitManualDraft(ctx,{id:'RULE-104',control:'[data-approval-gated-rule-draft-route]'});
        await snap('검증 요약과 승인 상태','.ops-approval-gated-rule-draft-card');
      });
    return;
  }
  await segment(ctx,'메뉴에서 규칙 목록',async()=>{
    await menuVisit(ctx,'/ops/rules');
    await see('#opsRulesRefresh');
    await page.locator('[data-ops-rule-id="9301"]').first().waitFor({state:'attached'});
    await snap('규칙 화면과 초기 참조','#opsRulesValidationList');
  });
  await segment(ctx,'카탈로그 재조회와 검증 목록',async()=>{
    await response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
    await see('#opsRulesValidationList');
    log.matrix=await loc('#opsRulesValidationList').innerText();
    await snap('일치하지 않는 참조','#opsRulesValidationList');
  });
  if(a.id==='UI-110'){
    await segment(ctx,'같은 사건의 수동 승인 후보와 검증 결과',async()=>{
      await see('[data-vlm-rule-draft-index="0"]');
      await snap('저장 전 승인과 적용 경로','[data-vlm-rule-draft-card="0"]');
      await click('#opsVlmRuleDraftRefresh');
      await snap('재조회한 승인 후보','#opsVlmRuleDraftBridgeStatus');
    });
    return;
  }
  const ids={'RULE-093':['9893','9883'],'RULE-094':['9894','9884'],'RULE-096':['9896','9897']}[a.id];
  for(const id of ids)await segment(ctx,'참조 검사 '+id,async()=>{
    await ctx.reload();await click('#opsAddVaRuleBtn');
    const item='[data-ops-rule-action="view-va"][data-ops-rule-id="'+id+'"]';
    await see(item);await click(item);
    await see('#opsRulesComposerSave:enabled');
    await see('#opsRulesComposerSave');
    await internalRuleForm(ctx,'저장 전 '+id);
    await snap('편집 참조 '+id,'#opsRulesComposerSave');
    // 의도적으로 다른 참조로 대체하지 않고 화면이 제공한 원래 값과 저장 거부를 기록한다.
    const save=loc('#opsRulesComposerSave');
    const initial=log.forms.at(-1).fields;
    const value=field=>initial.find(x=>x.id==='opsVaRule'+field+'Select')?.value;
    const expected={'9893':['Profile','9693'],'9883':['TemplateSeed','9793'],
      '9894':['Profile','9694'],'9884':['TemplateSeed','9794'],'9896':['Channel','94096'],'9897':['Channel','94097']}[id];
    const current=value(expected[0]);
    if(await save.isEnabled()&&(current===expected[1]||current===''&&expected[0]==='TemplateSeed'))await click('#opsRulesComposerSave');
    await snap('저장 가능 여부 '+id,'#opsRulesValidationList');
    await internalRuleForm(ctx,'검사 뒤 '+id);
  });
}
async function reviewCard(ctx,a){
  const {page,log,loc,snap,select,fill,click,response,reload,see}=ctx;
  const row='[data-event-review-row][data-event-id="desk-both"]';
  const field=k=>row+' [data-event-review-field="'+k+'"]',save=row+' [data-event-review-save]';
  await segment(ctx,'연결 사건과 검토 대상',async()=>{
    await ctx.go('/ops/events');await see(save);
    await snap('기준 사건의 검토 카드',row);
    if(a.id==='EVT-049'){
      await response(()=>select('#eventRecordsEvidenceSelect','snapshot'),/^\/ops\/api\/events\/status$/,'GET',{evidence:'snapshot'});
      await see(row);
      await snap('스냅샷 필터 적용','#eventRecordsEvidenceSelect');
      return;
    }
    const sel=row+' [data-testid="ops-vlm-event-review-card"]';
    await see(sel);
    log.card=await loc(sel).innerText();
    log.semantic=await page.locator(row+' [data-event-semantic-field]').evaluateAll(nodes=>nodes.map(x=>({
      field:x.dataset.eventSemanticField,value:x.innerText,shown:!!x.getClientRects().length})));
    await snap('시험 관측과 설명',sel);
  });
  if(a.id==='UI-045'){
    await segment(ctx,'요약문 검색과 검토 후보',async()=>{
      await searchDisplay(ctx,()=>fill('#opsIncidentSearchInput','라인'),{q:'라인'},true);
      await see('#opsVlmSummaryCandidateRows');
      await snap('실제 후보와 일치 문구','#opsVlmSummaryCandidateRows');
    });
  }
  if(a.id==='UI-046'){
    await segment(ctx,'일치하는 사건의 수동 초안 경로',async()=>{
      const sel=row+' [data-incident-rule-draft-route]';
      await see(sel);await snap('사건의 초안 링크',sel);
      const url=new URL(await loc(sel).getAttribute('href'),ctx.base);
      assert(url.origin===ctx.base&&url.pathname==='/ops/rules');
      await click(sel);await page.waitForURL(url.href);
      const cards=page.locator('[data-vlm-rule-draft-card]').filter({has:page.locator('.chip',{hasText:/^desk-both$/})});
      await snap('초안 경로 도착','#opsVlmRuleDraftBridgeStatus');
      await cards.first().waitFor({state:'visible',timeout:4000});
      assert.equal(await cards.count(),1);
      const index=await cards.getAttribute('data-vlm-rule-draft-card');
      assert(/^\d+$/.test(index));
      const control='[data-vlm-rule-draft-index="'+index+'"]';
      assert(await cards.locator(control).isVisible());
      log.draftCard={at:now(),event:'desk-both',index,text:await cards.innerText()};
      await snap('이동한 초안','[data-vlm-rule-draft-card="'+index+'"]');
    });
  }
  if(a.id!=='UI-035')return;
  for(const [action,target]of [['accept','summary'],['dismiss','falsePositiveHints'],['review-needed','operatorReviewQuestions']]){
    await segment(ctx,'검토 저장 '+action,async()=>{
      await select(field('vlmActionTarget'),target);
      await select(field('vlmAction'),action);
      const note='수동 검토 '+action;
      await fill(field('vlmActionNote'),note);
      await snap('조작한 행',save);
      await saveReview(ctx,save);
      await response(reload,/^\/ops\/api\/events\/reviews$/);
      await see(save);
      await snap('다시 연 검토 행 '+action,row);
    });
  }
}
// 단독 입력은 새 격리 서버에만 만들며, 누락 연결의 복구와 재생에는 브라우저의 저장·시청 버튼만 쓴다.
async function repairSource(ctx,env){
  const {log,base,page,see,click,snap,loc,reload,key}=ctx;
  const id='95802',route='/ops/api/sources',row='[data-view-channel="'+id+'"]';
  const input={sourceId:id,displayName:'단독 입력 '+id,kind:'rtsp',enabled:true,tags:[],
    ownerGroup:'',site:'',group:'',floor:'',zone:'',recording:{enabled:false,continuousMaxBytes:10737418240,
      continuousMaxAgeMs:604800000,eventMaxBytes:10737418240,eventMaxAgeMs:604800000,storagePath:'',revision:1},
    rtspUrl:'rtsp://127.0.0.1:'+env.primary.rtsp+'/dhseo?file=sample_h264.mp4&owner='+crypto.randomUUID()};
  const before=log.internal.at(-1).result;
  assert(!before.sources.value.sources.some(x=>x.sourceId===id)&&!before.views.value.views.some(x=>x.viewId===id));
  let created=false;
  try{
    const res=await page.request.post(base+route,{data:input,headers:{Origin:base},maxRedirects:0,timeout:5000});
    try{
      created=[200,201].includes(res.status());
      log.preparation=[{stage:'단독 입력 준비',at:now(),route,method:'POST',input,status:res.status(),sha256:digest(await res.body())}];
    }finally{await res.dispose();}
    internal(log,env.handle.runtime,'입력 단독');
    await segment(ctx,'입력만 있는 채널에서 연결 복구',async()=>{
      assert(created);
      await menuVisit(ctx,'/ops/sources');await see(row);
      await click(row);await click('#channel-form [name=displayName]:enabled');
      assert.equal(await loc('#channel-form [name=channelId]').inputValue(),id);
      await snap('연결 없이 재진입','#channel-save-selected');
      assert(!await loc('#channel-form [name=published]').isChecked());
      await click('#channel-form [name=published]');
      await click('#channel-save-selected');await see('[data-channel-progress][data-state="confirmed"]',6000);
      await reload();await see('#channel-form [name=displayName]:enabled');await snap('복구 후 상세','#channel-form [name=displayName]:enabled');
      internal(log,env.handle.runtime,'연결 확인');
      await click('[data-channel-watch][href="/client/live#view='+id+'"]');
      const chosen='[data-source-view="'+id+'"][aria-selected=true]';
      await see(chosen);await key(chosen,'Enter');
      try{await frames(ctx,'[data-tile="0"] video');await snap('복구 후 영상');}
      finally{await click('#liveAllStop');}
    });
  }finally{
    await returnOwned(ctx,env,id);
  }
}
// 창을 연 채로 기존 승인된 시험 채널의 규칙 출력을 확인하고, 진입 전 사건은 새 관측에서 제외한다.
async function rulePlayback(ctx,a,env){
  const {log,page,click,see,snap,loc,key,go}=ctx;
  const n=relation(log)&&crossZone(a)?49:Number(a.id.slice(-3)),rule=String(9300+(n<45?n-40:n-41));
  const start=log.internal[0].result;
  const va=start.analysis.value.vaRules.find(x=>x.id===rule);
  const template=start.analysis.value.rules.find(x=>x.id===va.templateStart.ruleId);
  const source=start.sources.value.sources.find(x=>x.file===va.source.file);
  const view=start.views.value.views.find(x=>x.sourceId===source.sourceId&&x.allowedRuleIds.includes(rule));
  const type=relation(log)&&crossZone(a)?'re-entry':extract(a,'eventType');
  assert(view&&template.event.type===type);
  const vid=view.viewId;
  const opened={at:now(),rule,template:template.id,type,view:vid,source:source.sourceId};
  log.rulePlay=opened;
  const bind=follow(log.observationOnly);
  if(bind&&a.id==='RULE-045'){
    assert(env.sameLine?.linked&&env.sameLine?.samples?.length,'공유할 선행 재생 근거 없음');
    opened.template=env.sameLine.template;
  }
  await segment(ctx,'규칙과 연결된 입력 목록',async()=>{
    await menuVisit(ctx,'/ops/rules');
    if(effectsEnabled(log)){
      await click('#opsRulesRefresh');await finishReads(ctx);
      await snap('저장 전 목록','[data-testid="ops-rules-page"]');
      internal(log,env.handle.runtime,'입력 변경 전 규칙 목록');
    }
    if(bind&&a.id!=='RULE-045'){
      opened.template=await rules(ctx,a,true);
      assert(/^\d+$/.test(opened.template));
    }
    await click('#opsAddVaRuleBtn');
    const button='[data-ops-rule-copy-id="'+rule+'"][data-ops-rule-copy-kind="client"]';
    await see(button);
    const actual=await loc(button).getAttribute('data-ops-rule-copy-view');
    opened.listView=actual;
    await snap('등록 규칙과 뷰',button);
    await click('[data-ops-rule-action="view-va"][data-ops-rule-id="'+rule+'"]');
    await snap('저장된 분석 설정','#opsVaRuleNameInput');
    if(!bind)return;
    const selector='#opsVaRuleTemplateSeedSelect',edit='#opsRulesComposerSave:enabled';
    if(a.id!=='RULE-045'){
      const effects=effectsEnabled(log);
      if(effects){
        await see(edit);assert(await loc(edit).isEnabled());
        await key('#opsVaRuleNameInput:enabled','End');
        await see('#opsVaRuleNameInput:enabled');
      }else await see(edit);
      await ctx.fill('#opsVaRuleNameInput',a.id+' 독립 관찰 '+rule);
      await ctx.select(selector,opened.template);
      await snap('서식과 도형 선택',selector);
      const geometry='#opsVaRuleGeometryDefaultBtn';
      if(effects&&[41,42,43,49,52].includes(n)||n===53&&scoped(log)){
        // 서식을 바꾸면 화면의 좌표가 초기화된다. 같은 시험 뷰에 지정한 영역을 직접 재입력한다.
        const points='#opsVaRuleGeometryPointsInput';
        const shape=va.geometry;
        assert(shape.type==='polygon'&&shape.points.length===4);
        if(!await loc(points).isVisible())await click('details:has('+points+') > summary');
        await see(points);
        await ctx.fill(points,shape.points.map(p=>p.x+','+p.y).join('\n'));
        await snap('입력 영상의 분석 영역',points);
        await internalRuleForm(ctx,'영상과 서식 연결');
      }else if(await loc(geometry).isVisible()&&await loc(geometry).isEnabled())await click(geometry);
      const r=await ctx.response(()=>click('#opsRulesComposerSave'),new RegExp('^/lab/analysis/va-rules/'+rule+'$'),'PUT');
      opened.put=requestIds.get(r.request());
      assert.equal(r.status(),200);
      const sent=log.requests[opened.put-1].sent.data;
      assert.equal(sent.id,rule);
      assert.equal(sent.match.vaRule,rule);
      assert.equal(sent.templateStart.ruleId,opened.template);
      await see('[data-rule-save-progress][data-state=complete]');await see(edit);
      await ctx.reload();
      await click('#opsAddVaRuleBtn');
      await click('[data-ops-rule-action="view-va"][data-ops-rule-id="'+rule+'"]');
    }
    await see(edit);
    assert.equal(await loc(selector).inputValue(),opened.template);
    internal(log,env.handle.runtime,'재생 전 서식과 대상');
    const data=log.internal.at(-1).result.analysis.value;
    const linked=data.vaRules.filter(v=>v.id===rule);
    assert.equal(linked.length,1);
    assert.equal(linked[0].templateStart.ruleId,opened.template);
    assert.equal(linked[0].source.file,source.file);
    assert.equal(data.rules.filter(v=>v.id===opened.template&&v.event.type===type).length,1);
    if(scoped(log)){
      const scenario=data.rules.find(x=>x.id===opened.template).scenario;
      if(n===49){
        assert.deepEqual(data.rules.filter(x=>x.id==='9288'),[log.referenceInput.zones.zone]);
        assert.equal(linked[0].match.vaRule,rule);
        assert.equal(scenario.reEntryMode,'configured-zones');
        assert.deepEqual(scenario.restrictedZoneIds,['zone-a']);
        assert.deepEqual(scenario.reEntryZoneIds,['zone-b']);
      }
      if(n===53)assert(scenario.occupancyThreshold===1&&scenario.minDwellTimeMs===1000);
    }
    await snap('연결 후 규칙 재조회',selector);
    opened.linked=true;
  });
  if(bind)assert(opened.linked,'재생 전 등록·저장 연결 미확인');
  if(opened.listView!==vid)throw Error('등록 규칙의 표시 뷰 불일치');
  if(a.id==='RULE-045'){
    // 같은 재생에서 나온 선 교차와 방향 설정은 다른 조건으로 읽되 영상을 다시 시작하지 않는다.
    const prior=env.sameLine;
    assert(prior&&prior.rule===rule&&prior.view===vid&&prior.template===opened.template&&prior.type===type);
    opened.shared=prior.record;
    return;
  }
  const video='[data-tile="0"] video';
  await segment(ctx,'실제 분석 영상과 신규 사건',async()=>{
    const store=env.handle.runtime.eventStoragePath;
    const first=fs.readFileSync(store);
    opened.before=digest(first);
    // 규칙 출력 URL로 진입한 뒤 재생은 선택된 소스의 키 입력으로 요청한다.
    await go('/client/live#view='+vid+'&mode=va-rule&rule='+rule);
    const selected='[data-source-view="'+vid+'"][aria-selected=true]';
    await see(selected);
    try{
      if(scoped(log)){
        const session=await ctx.response(()=>key(selected,'Enter'),new RegExp('^/client/api/views/'+vid+'/webrtc/session$'),'POST');
        opened.startRequest=requestIds.get(session.request());
      }else await key(selected,'Enter');
      await frames(ctx,video);
      await snap('실제 규칙 재생',video);
      const el=await loc(video).elementHandle();
      // 기존 사건 관찰 기한 안에서 새로 추가된 동일 종류의 기록과 실제 재생 상태를 함께 보존한다.
      const deadline=performance.now()+36000;
      opened.samples=[];
      do{
        const media=await el.evaluate(v=>({time:v.currentTime,frames:v.getVideoPlaybackQuality().totalVideoFrames,
          ended:v.ended,active:v.srcObject?.active,connected:v.isConnected}));
        const all=fs.readFileSync(store);
        assert(all.subarray(0,first.length).equals(first),'사건 기록 교체');
        const hits=[];
        for(const line of all.subarray(first.length).toString().split('\n').slice(0,-1)){
          if(!line)continue;
          const event=JSON.parse(line);
          if(event.eventType!==type||!event.eventId)continue;
          hits.push({id:event.eventId,sha256:digest(line),track:event.trackId,rule:event.metadata?.ruleId||
            event.metadata?.eventRuleId||event.ruleId,phase:event.scenarioPhase,stream:event.streamId});
        }
        opened.progress=media;
        opened.samples.push({at:now(),bytes:all.length,media,hits});
        if(hits.some(x=>x.track>0&&x.stream&&[rule,opened.template].some(key=>String(x.rule).split(':').at(-1)===key)
            &&(n<48||x.phase==='confirmed'))){opened.stopReason='해당 규칙 사건 기록';break;}
        if(media.ended||!media.connected||media.active===false){opened.stopReason='영상 종료';break;}
        await new Promise(resolve=>setTimeout(resolve,100));
      }while(performance.now()<deadline);
      opened.stopReason??='기록 관찰 기한';
      await el.dispose();
    }finally{
      if(scoped(log)&&opened.startRequest){
        await ctx.attempt('소유 재생 중지와 해제 응답',async()=>{
          const stop=await ctx.response(()=>click('#liveAllStop'),new RegExp('^/client/api/views/'+vid+'/webrtc/session/[^/]+$'),'DELETE');
          opened.stopRequest=requestIds.get(stop.request());
        });
      }else await click('#liveAllStop');
      await snap('재생 정지',video);
      const end=fs.readFileSync(store);
      opened.after=digest(end);
      opened.appendOnly=end.subarray(0,first.length).equals(first);
      if(opened.appendOnly&&end.length>first.length)opened.events=log.save('events',end.subarray(first.length));
    }
  });
  if(relation(log)&&crossZone(a))return;
  await segment(ctx,'같은 실행의 사건 목록 대조',async()=>{
    await ctx.response(()=>go('/ops/events'),/^\/ops\/api\/events\/reviews$/);
    if(effectsEnabled(log)){
      await finishReads(ctx);
      const rows=page.locator('#eventRecordRows');
      await see('#eventRecordRows');
      opened.history={at:now(),action:log.actions.length,text:await rows.innerText()};
    }
    await snap('발생 이력','#eventRecordSummary');
  });
}

async function finishReads(ctx){
  await ctx.page.waitForLoadState('networkidle',{timeout:4000});
  await ctx.drain();
}
function accessRoute(a){
  const k=Number(a.id.slice(-3));
  return a.id==='SAFE-016'?'/__v390-undefined-route__':a.id==='SAFE-017'?'/lab':
    [24,33].includes(k)?'/ops/vlm':[54,69].includes(k)?'/ops/sources':
    /timeline|incident|사건|승인|alert|event|외부 전송/i.test(a.conditions[0].requirement)?'/ops/events':'/ops/dashboard';
}
// 시청 화면은 문서에 포함된 목록을 사용한다. 같은 탭의 인증으로 별도 조회한 목록은 화면이 보낸 요청 수에 넣지 않는다.
async function crossCheckViews(ctx,a){
  const {page,base,log}=ctx,tab=tabIds.get(page);
  assert.equal(log.tabs[tab-1].role,'viewer');
  assert.equal(page.url().split('?')[0].split('#')[0],base+'/client/live');
  const catalog=log.internal[0].result.views;
  const other=catalog.value.views.find(v=>/^\d+$/.test(v.viewId)&&String(v.viewId)!=='9001');
  const list='/client/api/views';
  const paths=[list];
  if(a.id==='CLIENT-011'){
    assert(other);
    paths.push(list+'/'+other.viewId);
  }
  log.auxViews=[];
  for(const route of paths){
    const row={route,method:'GET',tab,action:log.actions.length,start:now(),catalog:catalog.sha256};
    log.auxViews.push(row);
    const answer=await page.request.get(base+route,{timeout:5000,maxRedirects:0});
    try{
      assert.equal(answer.url(),base+route);
      const bytes=await answer.body();
      const shape=boundaryShape(bytes,answer.headers()['content-type'],terms(a));
      const ids=route===list&&answer.status()===200?JSON.parse(bytes).views.map(v=>v.viewId):undefined;
      Object.assign(row,{status:answer.status(),sha256:digest(bytes),size:bytes.length,shape,ids,end:now()});
    }finally{await answer.dispose();}
  }
}
// 자막, 화면에 보이는 상태 및 선택 타일 요약을 같은 영상의 사각형과 대조한다.
async function tileStatus(ctx){
  const tile='[data-tile="0"] ',extra='[data-testid="client-live-safe-summary"]';
  const selectors=[tile+'video',tile+'[data-role="status"]',tile+'.tile-status',tile+'[data-role="a11y-status"]',extra];
  await finishReads(ctx);
  const sample=await ctx.page.evaluate(paths=>paths.map(selector=>{
    const nodes=document.querySelectorAll(selector),e=nodes[0];
    if(!e)return {selector,count:0};
    const {x,y,width,height}=e.getBoundingClientRect();
    const visible=width>0&&height>0&&getComputedStyle(e).visibility==='visible';
    return {selector,count:nodes.length,x,y,width,height,visible,clipped:e.scrollWidth>e.clientWidth+1,
      label:e.textContent.trim(),covered:[0.15,0.5,0.85].map(f=>{
        const top=document.elementFromPoint(x+width*f,y+height/2);return top?!e.contains(top):null;
      })};
  }),selectors);
  ctx.log.tileStatus={tab:tabIds.get(ctx.page),at:now(),action:ctx.log.actions.length,sample:clean(sample)};
  await ctx.snap('실제 영상과 선택 타일 상태',tile+'.tile-status');
  await ctx.snap('선택 타일 안전 요약',extra);
}
async function liveSelection(ctx,a,env){
  const {log,loc,click,snap,see,page,key,response}=ctx;
  const source='[data-source-view="9001"]',video='[data-tile="0"] video';
  const open=/^\/client\/api\/views\/9001\/webrtc\/session$/;
  const stop=/^\/client\/api\/views\/9001\/webrtc\/session\/[^/]+$/;
  await segment(ctx,'사용자 목록과 라이브 진입',async()=>{
    await menuVisit(ctx,'/client/dashboard');
    await finishReads(ctx);await snap('시청자 허용 목록');
    await menuVisit(ctx,'/client/live');
    await see(source);
    await finishReads(ctx);
    const embedded=await page.locator('#views-data').evaluate(node=>JSON.parse(node.textContent).views.map(v=>v.viewId));
    log.selection={at:now(),embedded,ids:await page.locator('[data-source-view]').evaluateAll(nodes=>nodes.map(n=>({
      id:n.dataset.sourceView,shown:!!n.getClientRects().length,selected:n.getAttribute('aria-selected')
    })))};
    await snap('직접 고르기 전',source);
    internal(log,env.handle.runtime,'뷰 표시 후');
    if(a.id!=='CLIENT-005')await ctx.attempt('화면과 분리한 시청 권한 조회',()=>crossCheckViews(ctx,a));
    if(a.id!=='CLIENT-005'){
      if(a.id==='CLIENT-022'){
        await response(()=>key(source,'Enter'),open,'POST');
        try{await frames(ctx,video);if(scoped(log))await overlayEvidence(ctx);else await tileStatus(ctx);}
        finally{await response(()=>click('#liveAllStop'),stop,'DELETE');}
      }
      return;
    }
  });
  if(a.id!=='CLIENT-005'||!log.steps.at(-1).ended)return;
  await segment(ctx,'중지와 재연결 및 로그아웃',async()=>{
    await response(()=>key(source,'Enter'),open,'POST');
    await frames(ctx,video);await see('#liveAllStop');await snap('첫 연결','#liveAllStop');
    await response(()=>click('#liveAllStop'),stop,'DELETE');
    await finishReads(ctx);await snap('동일 화면 정지',video);
    await response(()=>key(source,'Enter'),open,'POST');
    await frames(ctx,video);await snap('재연결',video);
    const logout='form[action="/logout"] button';
    if(!await loc(logout).isVisible())await click('button.vms-nav-toggle');
    await response(()=>click(logout),stop,'DELETE');
    await page.waitForURL(url=>url.pathname==='/login');
    await snap('시청 세션 종료');
    await ctx.go('/client/live');await snap('로그아웃 후 접근');
  });
}
// 미구독 상태에서 경고와 사건이 없으면 안내 영역을 별도로 만들지 않는다.
export function verifyQuietSummary(data,view,condition,history){
  assert(view&&data.view.viewId===view&&data.health.status==='offline');
  assert.equal(data.events.provided,true);
  assert.deepEqual(data.events.recent,[]);
  assert.match(condition,/^(대기|Standby)$/);
  assert.match(history,/^(최근 이벤트가 없습니다\.|No events yet\.)$/);
}

async function openViewerSummary(ctx,route){
  const dashboard=route==='/client/dashboard';
  const control=dashboard?'#views .camera-row button.view':'#views button[data-client-event]';
  if(!dashboard&&!await ctx.loc(control).count())return '#views .viewer-history';
  const responses=new Map();
  const observe=res=>{
    const path=new URL(res.url());
    if(path.origin===ctx.base&&path.pathname.endsWith('/dashboard')&&res.request().method()==='GET')
      responses.set(path.pathname,res);
  };
  ctx.page.on('response',observe);
  try{
    await ctx.see(control);await ctx.click(control);
    await ctx.see('#detail .viewer-condition');
    await finishReads(ctx);
    const notices='#detail .client-digests';
    if(dashboard&&!await ctx.loc(notices).count()){
      const view=new URLSearchParams(new URL(ctx.page.url()).hash.slice(1)).get('view');
      const response=responses.get('/client/api/views/'+encodeURIComponent(view)+'/dashboard');
      assert.equal(response?.status(),200);
      const history='#detail .viewer-history';
      verifyQuietSummary(await response.json(),view,await ctx.loc('#detail .viewer-condition').innerText(),
        await ctx.loc(history).innerText());
      return history;
    }
    await ctx.see(notices);
    return notices;
  }finally{ctx.page.off('response',observe);}
}

// 같은 뷰의 응답과 실제로 열어 본 안내를 함께 남긴다.
async function digestScreens(ctx,a){
  const {page,log,loc,click,snap}=ctx;
  const liveControl=a.control?.split(' ')[0]||'[data-testid="client-safe-followup-digest"]';
  assert(/^\[data-testid="client-[\w-]+"\]$/.test(liveControl));
  const routes=[...new Set([a.route,'/client/dashboard','/client/events','/client/live'])];
  log.presentations=[];
  for(const route of routes){
    await segment(ctx,'시청자 요약 대조 '+route,async()=>{
      if(route==='/client/events')await ctx.go(route);
      else await menuVisit(ctx,route);
      const trim=()=>log.requests.filter(q=>q.tab===tabIds.get(page)&&q.n>before);
      const document=log.requests.findLast(q=>q.type==='document'&&q.tab===tabIds.get(page));
      assert(document?.top&&document.status===200&&new URL(document.url,ctx.base).pathname===route);
      const before=document.n;
      await finishReads(ctx);
      const live=route==='/client/live';
      const control=live?liveControl:await openViewerSummary(ctx,route);
      // 접힌 패널만 펼친다. 메뉴에 없는 화면을 메뉴 조작으로 기록하지 않는다.
      const boxes=page.locator(control);
      const collapsed=boxes.first().locator('xpath=ancestor::details[not(@open)][1]');
      if(await collapsed.count()){
        const summary=collapsed.locator(':scope > summary');
        if(await summary.isVisible()){
          ctx.mark('펼치기',control);await summary.click();
          await finishReads(ctx);
        }
      }
      const visible=loc(control+':visible');
      if(await visible.isVisible())await visible.scrollIntoViewIfNeeded();
      const observed=await boxes.evaluateAll((nodes,live)=>nodes.map(node=>{
        const b=node.getBoundingClientRect();
        return {visible:!!(b.width&&b.height&&getComputedStyle(node).visibility==='visible'),
          inFrame:b.left<innerWidth&&b.top<innerHeight&&b.right>0&&b.bottom>0,
          heading:live?node.getAttribute('data-testid'):node.querySelector('h3')?.innerText??null,
          lines:node.innerText,rows:live?[...node.querySelectorAll('[data-view-id]')].map(x=>x.dataset.viewId):
            [...node.querySelectorAll('li')].map(item=>item.innerText)};
      }),live);
      const ids=trim().filter(q=>q.finished&&q.body?.sha256&&new URL(q.url,ctx.base).pathname.startsWith('/client/api/views')).map(q=>q.n);
      const record={route,document:document.n,observed,control,at:now(),ids};
      log.presentations.push(record);
      await snap('시청자 표시 '+route,control);
      if(route==='/client/live'&&await loc('#liveAllStop').count())await click('#liveAllStop');
    });
  }
}
// 운영자와 시청자 모두 접힌 기본 메뉴의 실제 링크를 연 뒤 기록한다.
async function menuExposure(ctx){
  const {page,log,see,loc,click,snap}=ctx,nav='nav.image-nav-tabs',toggle='button.vms-nav-toggle';
  await see('header.app-chrome[data-vms-shell]');
  const folded=!await loc(nav).isVisible();
  if(folded){await click(toggle);await see(nav);}
  const entries=await page.locator(nav+' a').evaluateAll(links=>links.map(x=>({
    visible:!!x.getClientRects().length,route:new URL(x.href).pathname,label:x.innerText.trim()
  })));
  assert(entries.some(e=>e.visible));
  const row={tab:tabIds.get(page),route:new URL(page.url()).pathname,folded,entries,at:now()};
  (log.exposures??=[]).push(row);
  await snap('펼친 기본 메뉴',nav);
  if(folded){
    await click(toggle);
    await loc(nav).waitFor({state:'hidden'});
  }
  row.foldedAfter=!await loc(nav).isVisible();
  row.end=now();
}
// 숫자 기준이 문서화된 배회 설정과 등록된 침입 체류 설정에서 각각 다른 프리셋을 거쳐 선택한다.
async function observePreset(ctx,a){
  const field='#opsEventRulePresetSelect',name=extract(a,'preset');
  const change=async type=>{
    await ctx.select('#opsEventRuleTypeSelect',type);
    await ctx.select(field,name==='road'?'entrance':'road');
    await internalRuleForm(ctx,type+' 다른 선택');
    await ctx.select(field,name);
    await internalRuleForm(ctx,type+' 지정 선택');
    await ctx.snap(type+' 지정 프리셋',field);
  };
  await change('loitering');
  await change(extract(a,'eventType'));
}
// 사용자 복사 완료 표시 뒤에만 붙여넣는다. 기대 형식과 다른 클립보드 내용은 보존하지 않는다.
async function observeCopy(ctx,kind,id,view){
  const field='#opsRulesFilterInput',box=ctx.loc(field);
  await ctx.see(field);
  assert.equal(await box.inputValue(),'');
  await ctx.key(field,'ControlOrMeta+v');
  try{
    const expected=kind==='client'?ctx.base+'/client/live#view='+view+'&mode=va-rule&rule='+id:
      kind==='whep'?ctx.base+'/whep?vaRule='+id:'rtsp://'+new URL(ctx.base).hostname+':'+ctx.rtspPort+'/dhseo?vaRule='+id;
    const matched=await box.evaluate((input,url)=>input.value===url,expected);
    (ctx.log.pastes??=[]).push({kind,id,view,action:ctx.log.actions.length,at:now(),matched,
      expectedSha256:digest(expected),observedSha256:matched?digest(await box.inputValue()):null});
  }finally{await ctx.fill(field,'');}
}
async function ruleEffect(ctx,a,env,roleTab){
  const n=Number(a.id.slice(-3));
  ctx.auditRuntime=env.handle.runtime;
  if(n>=41&&n<=53)return rulePlayback(ctx,a,env);
  const copy=n===14||n===15;
  await segment(ctx,'규칙 읽기와 새로고침',async()=>{
    await menuVisit(ctx,'/ops/rules');
    await ctx.click('#opsRulesRefresh');
    await finishReads(ctx);
    await ctx.snap('쓰기 전 목록','[data-testid="ops-rules-page"]');
    internal(ctx.log,env.handle.runtime,'쓰기 전 규칙 목록');
  });
  await segment(ctx,copy?'출력 선택 및 복사 대조':'선택 전후와 저장 재조회',async()=>{
    ctx.rtspPort=env.handle.runtime.rtspPort;
    await rules(ctx,a);
    await finishReads(ctx);
  });
  if(copy){
    const viewer=await roleTab('viewer','규칙 접근 제한');
    await segment(viewer,'시청자 규칙 접근 거부',async()=>{
      await viewer.go('/ops/rules');await finishReads(viewer);
      await viewer.snap('시청자 거부 본문','body');
    });
  }
}

// 역할별 후보 자료의 노출은 보존한 본문 검사 결과와 실제 보이는 내용을 따로 판독한다.
async function roleVisit(ctx,a,env,roleTab){
  const {log,click,go,see,snap,loc}=ctx;
  if(['user-media','user-rules'].includes(a.batch))return axisVisit(ctx,a,env,roleTab);
  const live=async tab=>{
    await segment(tab,'라이브 비노출 확인 '+log.tabs[tabIds.get(tab.page)-1].role,async()=>{
      await menuVisit(tab,'/client/live');
      await tab.see('[data-source-view]:visible');
      await finishReads(tab);
      await tab.snap('시청 가능 목록과 자동 선택','[data-source-view][aria-selected=true]');
      await tab.reload();
      await tab.see('[data-source-view]:visible');
      await finishReads(tab);
      await tab.snap('시청 화면 재조회','[data-source-view][aria-selected=true]');
    });
  };
  const probe=async id=>{
    const view=await roleTab('viewer','동일 서버의 시청자 권한');
    const route=a.route==='/ops'?accessRoute(a):a.route;
    const inspectMenu=log.observationOnly==='effect-evidence';
    await segment(view,(inspectMenu?'사건 화면에 대한 시청자 접근 ':'시청자의 운영 경로 접근 ')+route,async()=>{
      await view.go(route);
      await finishReads(view);
      await view.snap('접근 결과 '+route,'body');
    });
    await segment(view,(inspectMenu?'시청자의 메뉴와 사건 표시 ':'시청자에게 전달된 화면과 응답 ')+route,async()=>{
      // 접근 거부 문서는 메뉴가 없으므로 허용된 시청자 홈에서 탐색한다.
      await view.go('/client/dashboard');
      await finishReads(view);
      await view.snap('허용된 시청 화면','header.app-chrome');
      if(log.observationOnly==='effect-evidence')await menuExposure(view);
      if(route==='/ops/events'){
        await view.go('/client/events');
        await finishReads(view);
        await view.snap('시청자 사건 표시','body');
      }
      const needles=['desk-both','반사광 여부','실습용 초안','수동 검토','통행 방향을 확인했습니까?',...(id?[id]:[])];
      const text=await view.loc('body').innerText();
      log.viewer={tab:tabIds.get(view.page),at:now(),markers:needles.map(x=>({sha256:digest(x),shown:text.includes(x)}))};
    });
    if(a.id==='SRC-029')await live(view);
  };
  if(['UI-020','UI-021'].includes(a.id))return workspaces(ctx,a,roleTab);
  if(['SRC-066','UI-109'].includes(a.id))return axisVisit(ctx,a,env,roleTab);
  if(['UI-023','UI-029'].includes(a.id))return profileObservation(ctx,a,probe);
  if(a.id==='UI-039'||(a.id==='UI-014'&&log.observationOnly==='effect-evidence')){
    await axisVisit(ctx,a,env,roleTab);
  }else if(['UI-014','UI-032','UI-035','UI-045','UI-025'].includes(a.id)){
    // 사용자 저장을 요구하는 축과 쓰기가 금지된 축은 각자 새 탭에 결속한다.
    const dry=await roleTab('operator','독립 조회 전용');
    await segment(dry,'쓰기 없는 별도 조회와 표시',async()=>{
      await dry.go(a.route);
      await finishReads(dry);
      if(a.route==='/ops/events'){
        const search='#opsIncidentSearchInput',query=a.id.toLowerCase()+'-exact';
        await dry.see(search);
        await searchDisplay(dry,()=>dry.fill(search,query),{q:query});
        await dry.snap('쓰기 전용 동작과 분리한 검색',search);
      }else{
        const field='#opsVlmDisabledReason';
        await dry.see(field);
        await dry.fill(field,a.id.toLowerCase()+'-exact');
        await dry.snap('미저장 사유 입력',field);
      }
      await finishReads(dry);
    });
    await axisVisit(ctx,a,env,roleTab);
  }else{
    await segment(ctx,'운영자 문서와 실제 데이터 '+a.route,async()=>{
      if(a.route==='/ops'||a.route==='/ops/events')await go(a.route);
      else await menuVisit(ctx,a.route);
      await finishReads(ctx);
      await snap('운영자 진입 직후',a.control);
      const target=a.route==='/ops'?accessRoute(a):a.route;
      if(target!==a.route){
        if(['/ops/dashboard','/ops/sources'].includes(target))await menuVisit(ctx,target);
        else await go(target);
        await finishReads(ctx);
      }
      if(target==='/ops/events'){
        await see('#opsEventsRefresh');
        await ctx.response(()=>click('#opsEventsRefresh'),/^\/ops\/api\/events\/reviews$/);
      }else if(target==='/ops/sources'){
        const selector='[data-view-channel="9001"]';
        await click(selector);await see('#channel-form [name=displayName]:enabled');
      }else if(target==='/ops/dashboard'){
        await click('#opsDashboardRefresh');
      }else if(target==='/ops/vlm'){
        const mode='#opsVlmPrivacyMode';
        await see(mode);await snap('전송 동의 전 개인정보 설정',mode);
        if(a.id==='SAFE-024')await vlm(ctx,a);
      }
      await finishReads(ctx);
      if(a.control&&await loc(a.control).isVisible())await loc(a.control).scrollIntoViewIfNeeded();
      await snap('운영자 재조회와 응답 대조',a.control);
    });
  }
  if(a.id==='SRC-029'){
    await ctx.go('/client/dashboard');
    await finishReads(ctx);
    await live(ctx);
  }
  if(['SRC-067','SRC-068'].includes(a.id)){
    await channelExtra(ctx,a,roleTab);
  }
  await probe();
}

async function axisVisit(ctx,a,env,roleTab){
  if(a.id==='SRC-002')return repairSource(ctx,env);
  if(/^RULE-0(4[1-9]|5[0-3])$/.test(a.id))return rulePlayback(ctx,a,env);
  if(['RULE-093','RULE-094','RULE-096','UI-056','UI-110'].includes(a.id))return ruleReferences(ctx,a);
  if(['EVT-049','UI-032','UI-035','UI-045','UI-046'].includes(a.id))return reviewCard(ctx,a);
  const {log,page,loc,see,snap,click,go}=ctx;
  if(a.id==='UI-020'||a.id==='UI-021'||a.id==='UI-009')return workspaces(ctx,a,roleTab);
  if(['UI-025','UI-028','UI-029','UI-030','UI-034'].includes(a.id))return profileObservation(ctx,a);
  if(['AUTH-012','AUTH-013'].includes(a.id)){
    if(a.id==='AUTH-013'){
      // 이력은 계정 준비에만 사용한다. 검사 대상인 허용 목록·상세 조회와 섞지 않는다.
      const at=now();
      await changeRequired(ctx,roleTab,'audithistory013',trialSecret(),env.handle.runtime.auth.usersFile);
      log.preparation=[{stage:'격리 시험 계정 이력',start:at,end:now(),until:log.actions.length}];
    }
    return accountScope(ctx,env);
  }
  if(['UI-014','UI-039'].includes(a.id))return incidentInputs(ctx,a);
  if(a.batch==='user-media')return unavailableSource(ctx,env,{'SRC-003':'http','SRC-004':'whep','SRC-005':'webrtc'}[a.id]);
  if(a.id==='UI-001'){
    await segment(ctx,'설정 후 홈 원문과 로그인 이동',async()=>{
      await go('/');await snap('익명 홈 재진입','[data-testid="auth-login-form"]');
    });
    return;
  }
  if(a.route==='/setup'){
    await segment(ctx,'설정 완료 후 익명 사용자 접근',async()=>{
      await go('/setup');await snap('설정 이후 진입','[data-testid="auth-login-form"]');
    });
    return;
  }
  if(a.id==='UI-018'){
    for(const route of ['/lab','/lab/index.html','/unlisted-step3-page'])await segment(ctx,'이전 또는 미등록 화면 '+route,async()=>{await go(route);await snap('직접 경로 결과 '+route,'body');});
    return;
  }
  if(a.id==='SAFE-054'||a.id==='UI-047'){
    await segment(ctx,'탐색 자료 적용 전후와 자격 증명 차단',async()=>{
      if(a.route==='/ops'){await go(a.route);await snap('기본 진입','header.app-chrome');}
      await menuVisit(ctx,'/ops/sources');
      await click('#add-channel');await ctx.select('#channel-form [name=kind]','onvif');
      const field='#onvifProbeDraftInput',gate='#onvifCredentialGateStatus';
      await snap('초기 인증 공급자',gate);
      const fixture=fs.readFileSync('test/fixtures/onvif_probe_result_stub.json','utf8');
      assert.equal(digest(fixture),'a11e153de1152a6f9886f552b3c47cb13037edbcba71b3e0b3d5f45f93b2e68e');
      await ctx.fill(field,fixture);
      await ctx.select('#onvifProbeProfileSelect','field-sub-h264');
      await click('#onvifProbeDraftApply');await snap('시험용 프로필 적용',gate);
      await click('#onvifProbeDraftClear');
      await ctx.fill(field,fixture.replaceAll('rtsp://','rtsp://example:invalid@'));
      await snap('주소 내 인증 표기 차단','#onvifProbeDraftStatus');
      await click('#onvifProbeDraftClear');await snap('초안 해제',gate);
    });
    return;
  }
  if(['SRC-066','UI-109'].includes(a.id)){
    await segment(ctx,'동일 채널과 뷰 생성·편집 후 재조회',async()=>{
      await menuVisit(ctx,'/ops/sources');await camera(ctx,a,roleTab);
    });
    return;
  }
  if(a.id==='UI-036'){
    await segment(ctx,'목록 필터·후보 적용 후 저장 전 취소',async()=>{
      await menuVisit(ctx,'/ops/rules');await visitManualDraft(ctx,a);
      // 폼이 직접 조회하지 않은 경우 별도 읽기를 메뉴 동작의 결과로 인정하지 않는다.
      const r=await page.request.get(ctx.base+'/lab/analysis/rules',{maxRedirects:0,timeout:5000});
      try{
        const bytes=await r.body();
        log.auxiliary={stage:'저장 전 보조 조회',method:'GET',route:'/lab/analysis/rules',at:now(),
          tab:tabIds.get(page),status:r.status(),sha256:digest(bytes),size:bytes.length};
      }finally{await r.dispose();}
      await snap('저장 전 편집 종료','#opsRulesComposerSave');
    });
    return;
  }
  throw Error('unmapped supplemental action '+a.id);
}

// 사건 원장에는 시험 서버 준비 중에만 다른 채널의 대조 행을 추가한다. 기존 바이트를 먼저 결속한다.
function alternateIncident(folder){
  const dir=path.dirname(folder),events=path.join(dir,'events.jsonl');
  assert(path.basename(folder).startsWith('screen-media-')&&fs.lstatSync(folder).isDirectory());
  assert(fs.lstatSync(dir).isDirectory()&&fs.lstatSync(path.join(dir,'registry')).isDirectory());
  const stat=fs.lstatSync(events);
  assert(stat.isFile()&&stat.nlink===1&&stat.uid===process.getuid());
  const list=read(path.join(dir,'registry','sources.json')).sources;
  const sources=list.filter(x=>x.sourceId==='9002');
  assert.equal(sources.length,1);
  const source=sources[0];
  assert(source.enabled&&source.kind==='file'&&source.file==='va_four_scene_sample.mp4');
  assert.equal(source.canonicalSourceKey,'file:'+source.file);
  const bytes=fs.readFileSync(events),items=bytes.toString().trimEnd().split('\n').map(x=>JSON.parse(x));
  assert.equal(bytes.at(-1),10);
  assert.equal(items.length,7);
  assert(items.every(e=>e.sourceId==='9001'&&e.channelId==='9001')&&new Set(items.map(x=>x.eventId)).size===7);
  const model=items.find(e=>e.eventId==='desk-missing');
  assert(model&&!model.clipPath&&!model.snapshotPath&&model.timeBasis==='media-pts-ms');
  const row={...model,eventId:'desk-scope-other',sourceId:source.sourceId,channelId:source.sourceId,
    streamId:source.canonicalSourceKey,trackId:72,zoneId:'scope-other',startTime:2000,updateTime:2500,endTime:2500};
  assert(!items.some(x=>x.eventId===row.eventId));
  const line=Buffer.from(JSON.stringify(row)+'\n');
  fs.appendFileSync(events,line);
  const after=fs.readFileSync(events);
  assert(after.equals(Buffer.concat([bytes,line])));
  return {before:digest(bytes),after:digest(after),row,originals:items.map(e=>e.eventId)};
}

// 조작별 요청을 독립적으로 찾고 판독에 필요한 카드의 실제 속성과 표시 범위를 남긴다.
async function channelEvidence(ctx,a,roleTab){
  const {log,page,go,click,snap,see,select,loc,reload,response,mark}=ctx;
  const review=/^\/ops\/api\/events\/reviews$/;
  const scope=log.draftInput.scope;
  assert.equal(scope.after,log.draftInput.events);
  const selectors=incidentTargets[a.id];
  let current;
  const query=async(action,channelId='',evidence='')=>{
    const filters={limit:25,offset:0};
    if(channelId)filters.channelId=channelId;
    if(evidence)filters.evidence=evidence;
    const r=await response(action,review,'GET',filters);
    const params=new URL(r.url()).searchParams;
    assert.deepEqual(params.getAll('channelId'),channelId?[channelId]:[]);
    assert.deepEqual(params.getAll('evidence'),evidence?[evidence]:[]);
    const request=requestIds.get(r.request());
    const sha256=digest(await bodyOf(r));
    current={channelId,evidence,request,sha256};
    await finishReads(ctx);
  };
  const focus=async(label,selector)=>{
    const control=loc(selector);
    if(await control.count()&&await control.isVisible()){
      mark('카드로 이동',selector);
      await control.scrollIntoViewIfNeeded();
    }
    const items=await page.locator(selector).evaluateAll(nodes=>nodes.map(e=>{
      const r=e.getBoundingClientRect(),x=Math.max(r.left,0),y=Math.max(r.top,0);
      const right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
      const hit=right>x&&bottom>y?document.elementFromPoint((x+right)/2,(y+bottom)/2):null;
      return {visible:!!e.getClientRects().length&&getComputedStyle(e).visibility==='visible',
        box:[r.x,r.y,r.width,r.height],inView:hit?e.contains(hit):false,
        detail:e.closest('[data-v320-resolution-detail]')?.dataset.v320ResolutionDetail,
        attributes:Object.fromEntries([...e.attributes].filter(t=>/^data-(event-semantic|v3|incident-|rule-what-if-|similar-|operat|approval-gated|evidence-intake)/.test(t.name)).map(t=>[t.name,t.value])),
        text:e.innerText};
    }));
    const before=log.screens.length;
    await snap(label,selector);
    assert.equal(log.screens.length,before+1);
    log.cards.push({...current,label,selector,items:clean(items),tab:tabIds.get(page),action:log.actions.length,
      shot:log.screens.at(-1).shot.name,at:now()});
  };
  log.cards=[];
  for(const channelId of ['',scope.row.channelId,'9001']){
    const label=channelId||'전체';
    await segment(ctx,'운영자 사건 조회 '+label,async()=>{
      await go('/ops/events'+(channelId?'#channel='+channelId:''));
      if(channelId)await reload();
      await see('#opsEventsRefresh');
      await finishReads(ctx);
      await query(()=>click('#opsEventsRefresh'),channelId);
      for(const target of selectors)await focus(label+' 사건 근거',target);
      await snap(label+' 사건 목록','#eventRecordRows');
      if(channelId==='9001'&&a.id.startsWith('UI-')){
        await query(()=>select('#eventRecordsEvidenceSelect','both'),channelId,'both');
        for(const target of selectors)await focus('증거 동시 보유',target);
      }
      if(channelId==='9001'&&['UI-050','EVT-050'].includes(a.id)){
        for(const [key,value] of [['LaneFilter','needs-triage'],['PriorityFilter','high'],['Sort','event-time'],
          ['PriorityFilter','all'],['LaneFilter','all'],['Sort','priority']]){
          await query(()=>select('#opsIncidentTriage'+key,value),channelId,a.id==='UI-050'?'both':'');
          await focus(key+' '+value,selectors[0]);
        }
      }
    });
  }
  await segment(ctx,'조건 복원과 재조회',async()=>{
    await go('/ops/events');
    await reload();
    await see('#opsEventsRefresh');await finishReads(ctx);
    await query(()=>click('#opsEventsRefresh'));
    for(const target of selectors)await focus('전체 범위 복원',target);
  });
  const viewer=await roleTab('viewer','시청자 경계 대조');
  await segment(viewer,'시청자 사건 접근 대조',async()=>{
    await viewer.go('/ops/events');
    await finishReads(viewer);
    await viewer.snap('운영 경로 접근 결과','body');
    await viewer.go('/client/dashboard');
    await finishReads(viewer);
    await viewer.snap('시청자 표시 범위','body');
    await viewer.go('/client/events');
    await finishReads(viewer);
    await viewer.snap('시청자에게 허용된 사건과 요약',await openViewerSummary(viewer,'/client/events'));
  });
}

async function scopeAccount(ctx,a,roleTab,creds,bootstrap){
  const {log,go,snap}=ctx;
  await segment(ctx,'인증 전후 동일 경로 대조',async()=>{
    if(a.id==='AUTH-004'){
      await go('/ops/dashboard');await finishReads(ctx);await snap('인증 전 보호 경로','body');
    }
    await go(a.route);
    await finishReads(ctx);await snap('최초 문서',a.control);
    await account(ctx,a,roleTab,creds,bootstrap);
    if(a.id==='AUTH-004'){
      await go('/ops/dashboard');await finishReads(ctx);await snap('인증 후 보호 경로','body');
    }
    await snap('인증 조작 이후','body');
  });
}

// 합성 주소는 화면과 일지에 저장하지 않는다. 입력별 제출 결과와 가림 전의 노출 건수만 관찰한다.
async function probeScope(ctx,a){
  const {log,go,click,snap,loc,page,fill,select,response}=ctx;
  await segment(ctx,'탐색 자료 적용 전후와 자격 증명 차단',async()=>{
    if(a.route==='/ops'){await go('/ops');await snap('기본 진입','header.app-chrome');}
    await menuVisit(ctx,'/ops/sources');
    await finishReads(ctx);
    if(a.id==='UI-047'){
      const target='[data-testid="source-backup-recovery-handoff"]';
      await ctx.attempt('백업 인계 카드',async()=>{
        ctx.mark('카드로 이동',target);
        await channelDiagnosticTarget(ctx,target);
        await loc('#source-backup-handoff-status').scrollIntoViewIfNeeded();
        await snap('조회 후 인계 표시',target);
        await snap('조회 후 인계 상태','#source-backup-handoff-status');
      });
    }
    await click('#add-channel');await select('#channel-form [name=kind]','onvif');
    const control='#onvifProbeDraftInput',gate='#onvifCredentialGateStatus',status='#onvifProbeDraftStatus';
    const fixture=fs.readFileSync('test/fixtures/onvif_probe_result_stub.json','utf8');
    assert.equal(digest(fixture),'a11e153de1152a6f9886f552b3c47cb13037edbcba71b3e0b3d5f45f93b2e68e');
    await finishReads(ctx);
    await snap('공급자 준비',gate);
    log.probes=[];
    for(const reject of [false,true]){
      await ctx.attempt(reject?'금지 주소 적용':'시험용 프로필 적용',async()=>{
        const input=reject?fixture.replaceAll('rtsp://','rtsp://example:invalid@'):fixture;
        const details={reject,tab:tabIds.get(page),before:log.actions.length,at:now(),input:digest(input)};
        log.probes.push(details);
        try{
          await fill(control,input);
          details.filled=log.actions.length;
          if(!reject)await select('#onvifProbeProfileSelect','field-sub-h264');
          details.ready=now();
          const r=await response(()=>click('#onvifProbeDraftApply'),/^\/ops\/api\/onvif\/import-draft$/,'POST');
          details.request=requestIds.get(r.request());
          details.status=r.status();
          const bytes=await bodyOf(r);
          details.response=digest(bytes);
          details.echoed=bytes.includes('example:invalid@');
        }catch(e){
          details.error=failure(e);
          throw e;
        }finally{
          details.action=log.actions.length;
          await ctx.attempt('적용 응답 수집',()=>finishReads(ctx));
          const submitted=log.requests.filter(q=>q.tab===details.tab&&BigInt(q.start)>=BigInt(details.at)&&q.method==='POST');
          details.posts=submitted.map(q=>q.n);
          details.observedUntil=now();
          const selectors=['[data-onvif-password]','[data-credential-ref-value]','#channel-form input[type=password]'];
          details.selectors=selectors;
          details.forbidden=await page.evaluate(list=>list.map(s=>document.querySelectorAll(s).length),selectors);
          details.displayed=await page.evaluate(()=>[...document.querySelectorAll('body *')].some(e=>
            e.id!=='onvifProbeDraftInput'&&[e.innerText,e.value,e.getAttribute('title')].some(t=>t?.includes?.('example:invalid@'))));
          details.shots=[];
          for(const target of [gate,status]){
            await ctx.attempt('적용 후 상태',async()=>{
              if(surfaceOnly(log)){
                (details.scroll??=[]).push({target,action:log.actions.length,at:now()});
                await loc(target).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
              }else await loc(target).scrollIntoViewIfNeeded();
              const before=log.screens.length;
              await snap((reject?'주소 내 인증 표기':'선택 프로필')+' 적용 후',target);
              if(before<log.screens.length)details.shots.push(log.screens.at(-1).shot.name);
            });
          }
        }
      });
      await click('#onvifProbeDraftClear');
      await snap('초안 해제',gate);
    }
  });
}


// 서로 다른 재생 세션을 하나의 이동으로 결합하지 않는다.
// 같은 분석 문맥에서 참조할 도착 영역만 준비하고 재진입 시나리오는 사용자가 저장한 항목 하나만 켠다.
function prepareSecondZone(folder){
  const dir=path.join(path.dirname(folder),'registry'),file=path.join(dir,'analysis.json');
  assert(path.basename(folder).startsWith('screen-media-')&&fs.lstatSync(dir).isDirectory());
  const st=fs.lstatSync(file);
  assert(st.isFile()&&st.uid===process.getuid()&&st.nlink===1);
  const bytes=fs.readFileSync(file),document=JSON.parse(bytes);
  const {rules,vaRules}=document;
  const parent=rules.filter(x=>x.id==='9208'),source=vaRules.filter(x=>x.id==='9308');
  assert(parent.length===1&&source.length===1);
  assert.equal(source[0].templateStart.ruleId,parent[0].id);
  assert.equal(source[0].analysis.profileId,'9102');
  assert.equal(parent[0].event.type,'re-entry');
  assert(!rules.some(x=>x.id==='9288'||x.match?.vaRule==='9308'));
  const zone=structuredClone(parent[0]);
  zone.id='9288';zone.name='도착 영역';zone.match.vaRule='9308';
  zone.scenario.enabled=false;
  zone.scenario.restrictedZoneIds=['zone-b'];
  zone.event.region={type:'polygon',points:[{x:0.52,y:0.01},{x:0.99,y:0.01},{x:0.99,y:0.99},{x:0.52,y:0.99}]};
  rules.push(zone);
  const updated=JSON.stringify(document);
  assert(fs.readFileSync(file).equals(bytes));
  fs.writeFileSync(file,updated);
  assert.equal(digest(fs.readFileSync(file)),digest(updated));
  return {before:digest(bytes),after:digest(updated),zone};
}

async function overlayEvidence(ctx){
  const switcher='#liveInfoOverlayToggle',video='[data-tile="0"] video';
  const toggle=ctx.loc(switcher);
  ctx.log.overlay=[];
  const capture=async stage=>{
    ctx.mark('영상 위치로 이동',video);
    await ctx.loc(video).scrollIntoViewIfNeeded();
    await tileStatus(ctx);
    const overlay='[data-tile="0"] [data-role="info-overlay"]';
    const geometry=await ctx.loc(overlay).evaluate(o=>{
      const v=o.closest('[data-tile]').querySelector('video');
      const describe=e=>{
        const {x,y,width,height}=e.getBoundingClientRect(),style=getComputedStyle(e);
        return {x,y,width,height,hidden:e.hidden,opacity:style.opacity,pointer:style.pointerEvents,
          visible:e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})};
      };
      const {video,info}={video:describe(v),info:describe(o)};
      const overlap=(a,b,c,d,max)=>Math.max(0,Math.min(a+b,c+d,max)-Math.max(a,c,0));
      const overlapPixels=overlap(video.x,video.width,info.x,info.width,innerWidth)*
        overlap(video.y,video.height,info.y,info.height,innerHeight);
      const visiblePixels=video.visible?overlap(video.x,video.width,0,innerWidth,innerWidth)*
        overlap(video.y,video.height,0,innerHeight,innerHeight):0;
      const covered=info.visible&&video.visible?overlapPixels:0;
      return {video,info,overlapPixels,visiblePixels,covered,remaining:visiblePixels-covered,screen:[innerWidth,innerHeight],frames:v.getVideoPlaybackQuality().totalVideoFrames};
    });
    const start=ctx.log.screens.length;
    await ctx.snap('정보 표시 '+stage,overlay);
    assert.equal(ctx.log.screens.length,start+1);
    ctx.log.overlay.push({stage,enabled:await toggle.isChecked(),...ctx.log.tileStatus,geometry,
      snapshot:ctx.log.screens.at(-1).shot.name});
  };
  const change=async()=>{
    const menu='details.workspace-actions > summary';
    const open=await ctx.loc('details.workspace-actions').evaluate(node=>node.open);
    if(!open)await ctx.click(menu);
    await ctx.click('label.live-info-toggle');
    await ctx.click(menu);
  };
  await capture('최초');
  await change();
  try{await capture('변경');}
  finally{await change();await capture('복원');}
}

// 발급 탭의 저장소와 서버 감사 원문을 메모리에서 검사한다. 원문 값은 시험 기록에 복사하지 않는다.
async function invitationAudit(admin,name,runtime){
  const {page,log,loc}=admin;
  const output=await loc('#invite-create-output').innerText();
  const token=/[?&]token=([^\s]+)/.exec(output)?.[1];
  assert(token,'발급 링크 확인 불가');
  checkInviteStorage(log,token);
  log.accessPoint('발급 원장 대조');
  await finishReads(admin);
  await admin.snap('발급 완료 확인','#invite-status');
  const browser=await page.evaluate(()=>localStorage.getItem('mediaServerOpsAuditTrail.v1'));
  const sources=runtime.stateFiles.filter(file=>path.basename(file)==='.media_server.ops_audit.jsonl');
  assert.equal(sources.length,1);
  const bytes=fs.readFileSync(sources[0]);
  const rows=entries=>entries.filter(x=>x.area==='users'&&x.action==='invite-create'&&x.target==='invite:'+name);
  const probes=raw=>({sha256:digest(raw),bytes:Buffer.byteLength(raw),contains:raw.includes(token)});
  const ids=entries=>rows(entries).map(e=>digest(String(e.id)));
  log.issuedAudit={at:now(),issuer:tabIds.get(page),
    local:browser?{...probes(browser),ids:ids(JSON.parse(browser))}:null,
    server:{...probes(bytes),ids:ids(bytes.toString().split('\n').filter(Boolean).map(row=>JSON.parse(row)))}};
}
const inviteChecks=new WeakMap();
function checkInviteStorage(log,token){
  const check=(usersFile,journal)=>{
    const test=bytes=>({sha256:digest(bytes),contains:bytes.includes(token)});
    const local=test(fs.readFileSync(usersFile)),progress=test(fs.readFileSync(journal));
    const exposed=JSON.stringify(log).includes(token);
    if(exposed)throw Error('초대 원문이 있어 일지 저장을 차단했습니다');
    return {at:now(),local,progress,exposed};
  };
  check.contains=raw=>raw.includes(token);
  inviteChecks.set(log,check);
}

// 실제 탐색과 같은 세션의 보조 전송을 분리한다. 리디렉션은 따라가지 않고 헤더는 허용한 값만 보존한다.
async function surfaceRequest(tab,env,role,method,route){
  const {log,page,base}=tab,context=page.context();
  assert(/^\/(ops|client)\/(assets\/vms\/[\w./-]+|home|live)$/.test(route));
  const target=new URL(route,base);
  assert(target.origin===base&&target.hostname==='127.0.0.1'&&target.pathname===route);
  const item={step:log.steps.length,tab:tabIds.get(page),role,method,route,start:now(),action:log.actions.length};
  log.assetChecks.push(item);
  let response;
  try{
    let headers;
    if(method==='HEAD'){
      const h=await env.readHead(context,base,route);
      item.status=h.status;item.size=h.bodyBytes;headers=h.headers;
    }else{
      response=await context.request.fetch(target.href,{method,maxRedirects:0,timeout:5000});
      assert.equal(response.url(),target.href);
      item.status=response.status();headers=response.headers();
      const bytes=await response.body();
      item.size=bytes.length;item.sha256=digest(bytes);
      if(method==='GET'&&item.status===200&&/\/assets\/vms\//.test(route)){
        const expected=publicAssets(role).find(x=>x.route===route);
        if(expected?.sha256===item.sha256)item.file=log.save('asset',bytes);
      }
      if(method==='POST'&&item.status===403)
        item.passwordRequired=bytes.toString().includes('password change is required');
    }
    item.headers=Object.fromEntries(['content-length','content-type','cache-control','allow','x-content-type-options'].filter(k=>headers[k]).map(k=>[k,headers[k]]));
    if(headers.location)item.passwordRedirect=headers.location==='/password/change';
    item.end=now();
  }catch(e){
    item.error=failure(e);
    throw e;
  }finally{await response?.dispose();}
}
async function assetRoles(ctx,a,env,roleTab){
  const {log}=ctx;
  log.assetChecks=[];
  const guest=await roleTab('anonymous','익명 자산 확인');
  const admin=await roleTab('admin','변경 의무 입력 준비');
  const userFile=env.handle.runtime.auth.usersFile;
  for(const v of a.visit){
    const operator=v.role==='operator',surface=operator?'ops':'client';
    assert(operator||v.role==='viewer');
    const tab=operator?ctx:await roleTab('viewer','시청자 자산과 포털');
    const paths=env.roleAssets(surface).map(x=>x.url);
    const entry=paths[0],base=path.posix.dirname(entry)+'/';
    const other=env.roleAssets(operator?'client':'ops')[0].url;
    await segment(tab,'포털 키보드 탐색 '+surface,async()=>{
      await tab.go(v.route);
      const link=tab.loc(v.control);
      await link.waitFor({state:'attached'});
      await tab.page.keyboard.press('Tab');tab.mark('키보드','Tab');
      const item={role:v.role,route:v.route,tab:tabIds.get(tab.page),link:await link.evaluate(el=>({
        focused:el===document.activeElement,href:el.getAttribute('href'),clip:getComputedStyle(el).clipPath,text:el.innerText
      }))};
      log.visits.push(item);
      await tab.snap('본문 링크 노출',v.control);
      assert(item.link.focused,'건너뛰기 링크에 도달하지 않음');
      await tab.page.keyboard.press('Enter');tab.mark('키보드','Enter');
      item.focus=await tab.page.evaluate(()=>document.activeElement.id);
      await finishReads(tab);await tab.snap('본문 이동','#vms-main-content');
    });
    await segment(tab,'역할별 정적 자료 '+surface,async()=>{
      for(const url of paths)for(const verb of ['GET','HEAD'])await surfaceRequest(tab,env,v.role,verb,url);
      await surfaceRequest(tab,env,v.role,'POST',entry);
      await tab.snap('제공 자료 확인','#vms-main-content');
    });
    await segment(tab,'자산 거부 확인 '+surface,async()=>{
      for(const url of paths)await surfaceRequest(guest,env,'anonymous','GET',url);
      if(!operator)for(const x of env.roleAssets('ops'))await surfaceRequest(tab,env,v.role,'GET',x.url);
      const stale=entry.replace(/-[\w-]+\.js$/,'-previous.js');
      assert.notEqual(stale,entry);
      for(const url of [stale,base+'manifest.json',base+'nested/'+path.posix.basename(entry),base+path.posix.basename(other)])
        await surfaceRequest(tab,env,v.role,'GET',url);
      await tab.snap('거부 뒤 원래 포털','#vms-main-content');
    });
    // 준비 계정은 쓰기 전에 부재를 확인한다. 변경 의무가 있는 사용자의 로그인은 실제 화면에서 수행한다.
    const name='auditasset'+surface,password=trialSecret(),role=v.role;
    const owned=()=>read(userFile).users.filter(u=>u.username===name);
    assert.equal(owned().length,0);
    const change=await roleTab('anonymous','최초 암호 변경 '+role);
    await segment(change,'암호 변경 전 접근 '+surface,async()=>{
      let saved=false;
      try{
        const data={username:name,displayName:name,password,role,enabled:true,mustChangePassword:true};
        if(!operator)data.viewId=env.handle.runtime.auth.defaultViewId;
        const reply=await admin.page.context().request.post(admin.base+'/ops/api/users',{data,maxRedirects:0,timeout:5000});
        try{
          const status=reply.status();saved=status===201;
          (log.assetAccounts??=[]).push({role,name,tab:tabIds.get(change.page),status,at:now()});
          assert(saved,'입력 계정 준비 실패');
          const rec=(await reply.json()).user;
          assert(rec.username===name&&rec.role===role&&rec.mustChangePassword===true);
        }finally{await reply.dispose();}
        change.mark('최초 로그인',name);
        await login(change.page,change.base,name,password);
        await change.see('[name=currentPassword]');await change.snap('변경 의무 상태','[name=currentPassword]');
        const who=await change.page.context().request.get(change.base+'/auth/whoami',{maxRedirects:0,timeout:5000});
        try{
          const principal=await who.json();
          assert(who.status()===200&&principal.authenticated&&principal.username===name&&principal.role===role&&principal.passwordChangeRequired===true);
          Object.assign(log.assetAccounts.at(-1),{verified:now(),required:true});
        }finally{await who.dispose();}
        for(const route of [v.route,...paths])for(const verb of ['GET','HEAD','POST'])
          await surfaceRequest(change,env,role+'-change',verb,route);
      }catch(e){
        log.errors.push({step:'암호 변경 이전 최초 관측',message:failure(e),at:now()});
        throw e;
      }finally{
        try{
          const rows=owned();
          if(rows.length){
            assert(rows.length===1&&rows[0].role===role&&rows[0].displayName===name&&rows[0].mustChangePassword===true);
            await retire(admin,name);
            assert(owned().length===1&&!owned()[0].enabled);
          }else assert(!saved,'생성한 계정이 정리 전에 사라짐');
          log.restore.push({target:name,at:now(),returned:true});
        }catch(e){
          log.restore.push({target:name,at:now(),returned:false});
          throw Object.assign(e,{cleanup:true});
        }
      }
    });
  }
}


// 접힌 프레임을 사람이 펼치는 동작과 서버에서 받아 그린 원본을 함께 남긴다.
function reviewDetails(log,item){
  return log.requests.filter(q=>q.tab===item.tab&&q.top&&!q.redirect&&q.method==='GET'&&q.status===200&&
    new URL(q.url).pathname==='/ops/api/recordings/a-record-reviews/'+item.id&&
    BigInt(q.start)>=BigInt(item.after)&&BigInt(q.response)<=BigInt(item.at));
}
// 표본 번호와 패키지 안의 자산 번호는 다를 수 있어 상세 응답이 지정한 주소를 따른다.
function frameOrigin(log,index,tab,at){
  const pack=log.packageInput,frame=pack.frames[index],base='/ops/api/recordings/a-record-packages/'+pack.id;
  const current=log.requests.filter(q=>q.tab===tab&&q.top&&!q.redirect&&q.method==='GET'&&q.status===200&&
    BigInt(q.start)>=BigInt(log.steps.find(s=>s.reason==='표본 열람과 질문 제출').start)&&BigInt(q.response)<=BigInt(at));
  const detail=current.filter(q=>new URL(q.url).pathname===base).at(-1);
  const info=detail?.body?.data,shown=info?.frames?.[index];
  const url=shown?.imageUrl;
  const images=current.filter(q=>q.original&&new URL(q.url).pathname===url&&BigInt(q.start)>=BigInt(detail.response));
  const sample=log.reviewFrames.find(x=>x.index===index);
  const matched=!!(info?.id===pack.id&&info.channelId==='9001'&&info.targetLabel===pack.track&&info.targetKey===pack.key&&
    frame.index===index&&shown?.index===index&&shown.ptsNs===frame.ptsNs&&shown.observationState===frame.state&&
    url?.startsWith(base+'/assets/')&&/^\d+$/.test(url.slice(base.length+8))&&images.length===1&&
    images[0].original.sha256===frame.png&&frame.png===sample.view.sha256&&images[0].original.bytes===sample.view.bytes);
  return {detail:detail?.n,requests:images.map(q=>q.n),matched};
}
async function panelSurface(ctx,a,env,roleTab){
  const {log,page,select,click,snap,fill,see}=ctx;
  const pack=env.reviewInput.normal;
  const question='보존된 표본의 변화';
  const result=async(label,after)=>{
    await see('#opsAReviewResult h5',8000);
    const key=await ctx.loc('#opsAReviewRows [aria-pressed=true]').getAttribute('data-review-id');
    assert(/^vr-[a-f0-9]{64}$/.test(key));
    await finishReads(ctx);
    const visible=await ctx.loc('#opsAReviewResult').innerText();
    const item={id:key,tab:tabIds.get(page),after,at:now(),text:digest(visible)};
    (log.reviewHistory??=[]).push(item);
    const before=log.screens.length;
    await snap(label,'#opsAReviewResult');
    if(log.screens.length===before+1)item.shot=log.screens[before].shot.name;
    const requests=reviewDetails(log,item);
    item.requests=requests.map(q=>q.n);
    assert(item.shot&&visible.includes(question)&&visible.includes(key)&&visible.includes(pack.track)&&requests.length===1);
    return item;
  };
  const open=async()=>{
    await select('#opsEvidenceChannel','9001');await select('#opsEvidenceKind','A');
    await click('[data-package-id="'+pack.id+'"]');
    await see('#opsAReviewQuestion');
  };
  await segment(ctx,'표본 열람과 질문 제출',async()=>{
    await ctx.go(a.route);
    await menuVisit(ctx,'/ops/search');
    await open();
    log.packageInput=pack;
    await ctx.attempt('보존 표본 펼침',()=>click('#opsAReviewPanel details summary'));
    log.reviewFrames=[];
    for(const index of [0,7]){
      const id='#opsAFrame'+index,sample={index,start:now()};
      log.reviewFrames.push(sample);
      await ctx.attempt('보존 프레임과 실제 표시 '+index,async()=>{
        await see(id+' img');
        const img=ctx.loc(id+' img');
        await img.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        const view=await img.evaluate(async el=>{
          await el.decode();
          if(!el.src.startsWith('blob:'+location.origin+'/'))throw Error('표본 출처 불일치');
          const bytes=await (await fetch(el.src)).arrayBuffer();
          const hash=await crypto.subtle.digest('SHA-256',bytes);
          return {width:el.naturalWidth,height:el.naturalHeight,bytes:bytes.byteLength,
            sha256:[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')};
        });
        await finishReads(ctx);
        Object.assign(sample,{view,at:now()});
        Object.assign(sample,frameOrigin(log,index,tabIds.get(page),sample.at));
        const before=log.screens.length;
        await snap('표시 표본 '+index,id+' img');
        if(log.screens.length===before+1)sample.shot=log.screens[before].shot.name;
        assert(sample.shot&&sample.matched,'표본·저장 명세·응답·화면 대조 미충족');
      });
      sample.end=now();
    }
    await fill('#opsAReviewQuestion','보존된 표본의 변화');
    await click('#opsAReviewPrepare');
    await see('#opsAReviewConfirm');await snap('실행 전 명세','#opsAReviewPanel');
    await click('#opsAReviewConfirm');
    const after=now();
    await click('#opsAReviewExecute');
    await result('검토 응답',after);
  });
  await segment(ctx,'같은 패키지 재진입',async()=>{
    await ctx.reload();await open();await finishReads(ctx);await snap('보존 이력','#opsAReviewPanel');
    const original=log.reviewHistory?.[0];
    assert(original,'재열람 대상 미확인');
    const after=now();
    await click('[data-review-id="'+original.id+'"]');
    const again=await result('선택한 보존 결과',after);
    assert.equal(again.id,original.id);
  });
  const viewer=await roleTab('viewer','검토 원본 권한 확인');
  await segment(viewer,'검토 권한 거부',async()=>{
    await viewer.go('/ops/search');await viewer.snap('검토 접근 거부','body');
    log.protectedReads=[];
    const base='/ops/api/recordings/a-record-packages';
    assert(/^ep-[0-9a-f]{64}$/.test(pack.id));
    for(const route of [base,base+'/'+pack.id,base+'/'+pack.id+'/assets/0','/ops/api/recordings/a-record-reviews?packageId='+pack.id]){
      const response=await viewer.page.context().request.get(viewer.base+route,{maxRedirects:0,timeout:5000});
      try{
        const bytes=await response.body();
        log.protectedReads.push({tab:tabIds.get(viewer.page),route,at:now(),status:response.status(),sha256:digest(bytes),size:bytes.length});
      }finally{await response.dispose();}
    }
  });
}
// 시험 인증 원장은 메모리에서만 열고 실제 비밀값은 로그와 화면 모두에 남기지 않는다.
async function tokenSurface(ctx,a,env,roleTab,creds){
  const {log}=ctx,store=env.handle.runtime.auth.usersFile;
  const name='audit'+a.id.replaceAll('-','').toLowerCase();
  const probes=new Set();
  const issued=()=>{
    const raw=fs.readFileSync(store);
    const data=JSON.parse(raw);
    const users=data.users.filter(row=>row.username===creds.operator.username&&row.role==='operator'&&row.tokenHash);
    const invites=(data.invites??[]).filter(row=>row.username===name&&!row.used&&row.tokenHash);
    for(const row of [...data.users,...(data.invites??[])])if(row.tokenHash)probes.add(row.tokenHash);
    return {sha256:digest(raw),known:probes.size,operator:users.length,invitation:invites.length,
      subject:digest(a.id==='AUTH-014'?creds.operator.username:name)};
  };
  const measure=bytes=>{
    const source=issued();
    return {...source,...exposureCounts(bytes.toString('utf8'),[...probes])};
  };
  log.inspectBytes=measure;
  log.tokenScreens=[];
  const inspect=async(tab,stage,selector)=>{
    await finishReads(tab);
    const dom=measure(Buffer.from(await tab.page.content()));
    const values=measure(Buffer.from(await tab.page.locator('input,textarea').evaluateAll(ns=>ns.map(n=>n.value).join('\n'))));
    log.tokenScreens.push({stage,tab:tabIds.get(tab.page),at:now(),dom,values});
    assert(dom.operator===1&&values.operator===1,'사용자 표식 없음');
    if(a.id==='AUTH-015'&&stage.startsWith('발급'))assert(dom.invitation===1&&values.invitation===1,'발급 표식 없음');
    assert(!dom.values&&!values.values,'화면 노출 확인으로 저장 보류');
    await tab.snap(stage,selector);
  };
  await segment(ctx,'익명 문서 비노출',async()=>{
    await ctx.go(a.route);await inspect(ctx,'비로그인 진입','body');
  });
  const admin=await roleTab('admin','사용자와 초대 관리');
  await segment(admin,'관리자 등록과 목록 재조회',async()=>{
    await menuVisit(admin,'/ops/users');
    await inspect(admin,'쓰기 전 목록','#add-user-btn');
    assert(!read(store).users.some(u=>u.username===name));
    if(a.id==='AUTH-015'){
      const f='#invite-create-form';
      await admin.fill(f+' [name=username]',name);await admin.select(f+' [name=role]','viewer');
      await admin.select(f+' [name=viewId]',creds.view);
      await admin.click(f+' [type=submit]');
      await admin.see('#invite-create-output');
      const token=/[?&]token=([^\s]+)/.exec(await admin.loc('#invite-create-output').innerText())?.[1];
      assert(token,'발급 결과 없음');checkInviteStorage(log,token);
      log.accessPoint('초대 발급');
      await inspect(admin,'발급 직후','#invite-status');
      await admin.reload();await admin.see(f);await inspect(admin,'발급 목록 복귀',f);
    }else{
      const marker=creds.operator.username;
      assert(/^[a-z0-9_]+$/.test(marker));
      log.markerSubject=digest(marker);
      await admin.click('[data-user-view="'+marker+'"]');await admin.see('#user-close');
      await inspect(admin,'표식 계정 상세','#user-form');
      await admin.click('#user-close');
      const pwd=trialSecret(),f='#user-form [name=';
      await admin.click('#add-user-btn');
      await admin.fill(f+'username]',name);await admin.select(f+'role]','operator');
      await admin.fill(f+'displayName]',name);
      await admin.fill(f+'password]',pwd);await admin.fill(f+'confirmPassword]',pwd);
      const row='[data-user-view="'+name+'"]';
      try{
        await admin.click('#user-save-selected');await admin.see(row);
        log.accessPoint('사용자 등록');
        await inspect(admin,'신규 계정',row);await admin.reload();
        await admin.click(row);await admin.see('#user-close');
        await inspect(admin,'계정 상세','#user-form');
      }catch(e){
        log.errors.push({step:'사용자 등록 최초 오류',message:failure(e),at:now()});
        throw e;
      }finally{
        try{
          if(read(store).users.some(u=>u.username===name)){
            await retire(admin,name);
            assert(read(store).users.some(u=>u.username===name&&!u.enabled));
            log.accessPoint('실습 계정 정지');
          }
        }catch(e){throw Object.assign(e,{cleanup:true});}
      }
    }
  });
}
async function surfaceVisit(ctx,a,env,roleTab,creds,bootstrap){
  if(a.id==='VMS-BUNDLE')return assetRoles(ctx,a,env,roleTab);
  if(a.id==='VMS-REVIEW')return panelSurface(ctx,a,env,roleTab);
  if(a.id==='AUTH-004')return scopeAccount(ctx,a,roleTab,creds,bootstrap);
  if(a.id==='UI-047')return probeScope(ctx,a);
  assert(['AUTH-014','AUTH-015'].includes(a.id));
  return tokenSurface(ctx,a,env,roleTab,creds);
}

// 반환된 자료에서 별도 조회와 프레임의 출처를 확인한다. 여기서 합격을 결정하지 않는다.
// 송신 요청의 자기 보고와 별도로 동결한 배포 명세와 공개 파일을 읽는다.
function publicAssets(role){
  const name=role==='operator'?'ops':role==='viewer'?'client':null;
  if(!name)return [];
  const base=path.join('frontend/dist',name),item=read(path.join(base,'.vite/manifest.json'))['src/'+name+'.tsx'];
  assert(item.isEntry&&item.css.length);
  return [...[item.file,...item.css].map(p=>path.join(base,p)),'frontend/THIRD_PARTY_NOTICES.txt'].map(file=>({
    route:'/'+name+'/assets/vms/'+path.basename(file),sha256:digest(fs.readFileSync(file))
  }));
}
function checkAssetSteps(log){
  const guest=log.tabs.find(t=>t.role==='anonymous'&&t.title==='익명 자산 확인');
  for(const [i,s]of log.steps.entries()){
    const [kind,name]=s.reason.split(/ (?=ops$|client$)/);
    if(!name||kind==='포털 키보드 탐색')continue;
    const role=name==='ops'?'operator':'viewer',assets=publicAssets(role).map(x=>x.route);
    const entry=assets[0],base=path.posix.dirname(entry)+'/';
    const other=publicAssets(name==='ops'?'viewer':'operator').map(x=>x.route);
    const expected=[];
    const add=(url,methods,actor=role,tab=s.tab)=>methods.forEach(m=>expected.push([tab,actor,m,url]));
    if(kind==='역할별 정적 자료'){
      for(const url of assets)add(url,['GET','HEAD']);
      add(entry,['POST']);
    }else if(kind==='자산 거부 확인'){
      for(const url of assets)add(url,['GET'],'anonymous',guest?.tab);
      if(name==='client')for(const url of other)add(url,['GET']);
      for(const url of [entry.replace(/-[\w-]+\.js$/,'-previous.js'),base+'manifest.json',
        base+'nested/'+path.basename(entry),base+path.basename(other[0])])add(url,['GET']);
    }else{
      assert.equal(kind,'암호 변경 전 접근');
      for(const url of [name==='ops'?'/ops/home':'/client/live',...assets])add(url,['GET','HEAD','POST'],role+'-change');
    }
    const sent=log.assetChecks.filter(x=>x.step===i+1).map(x=>[x.tab,x.role,x.method,x.route]);
    assert.deepEqual(sent,s.error?expected.slice(0,sent.length):expected);
  }
}
function checkSurface(log){
  const find=(row,ts)=>log.steps.find(s=>(s.tab===row.tab||s.reason.startsWith('자산 거부 확인 '))&&
    BigInt(s.start)<=BigInt(ts)&&BigInt(ts)<=BigInt(s.end));
  const seen=new Set();
  if(log.id==='VMS-BUNDLE')checkAssetSteps(log);
  for(const x of log.assetChecks??[]){
    const tab=log.tabs[x.tab-1],span=find(x,x.start);
    assert(log.id==='VMS-BUNDLE'&&tab?.tab===x.tab&&span&&span===log.steps[x.step-1]&&['HEAD','GET','POST'].includes(x.method));
    assert(/^\/(ops|client)\/(assets\/vms\/[\w.-]+(\/[\w.-]+)?|home|live)$/.test(x.route));
    assert(!x.route.split('/').some(p=>p==='..'||p==='.'));
    if(x.role.endsWith('-change')){
      assert(tab.role==='anonymous'&&log.assetAccounts?.some(a=>a.tab===x.tab&&a.role+'-change'===x.role&&
        a.required&&BigInt(a.verified)<=BigInt(x.start)));
    }else assert(tab.role===x.role);
    const key=[x.tab,x.method,x.route].join(' ');
    assert(!seen.has(key));seen.add(key);
    if(x.error){assert(span.error);continue;}
    assert(Number.isInteger(x.status)&&Number.isSafeInteger(x.size)&&x.size>=0);
    assert(BigInt(x.start)<=BigInt(x.end)&&BigInt(x.end)<=BigInt(span.end));
    if(x.method!=='HEAD')assert(/^[a-f0-9]{64}$/.test(x.sha256));
    if(x.method==='GET'&&x.status===200&&x.route.includes('/assets/vms/')){
      const expected=publicAssets(x.role).find(item=>item.route===x.route);
      if(expected?.sha256!==x.sha256){assert(!x.file);continue;}
      assert(log.files.some(f=>f.name===x.file?.name&&f.bytes===x.size&&f.sha256===x.sha256));
      assert(x.file.sha256===x.sha256&&x.file.bytes===x.size);
    }
  }
  if(log.id==='VMS-REVIEW'&&!log.errors.length){
    assert.deepEqual(log.reviewFrames.map(x=>x.index),[0,7]);
    assert.equal(log.reviewHistory.length,2);
    const [first,again]=log.reviewHistory;
    assert(first.id===again.id&&BigInt(first.at)<BigInt(again.after));
    for(const [i,h]of log.reviewHistory.entries()){
      assert(find(h,h.at)?.reason===(i?'같은 패키지 재진입':'표본 열람과 질문 제출'));
      const s=log.screens.find(s=>s.shot.name===h.shot&&s.tab===h.tab);
      assert(s&&s.state.text.includes(h.id)&&s.state.text.includes('보존된 표본의 변화')&&s.state.text.includes('track-77'));
      const rows=reviewDetails(log,h);
      assert(rows.length===1&&rows[0].n===h.requests[0]&&h.requests.length===1);
      const saved=rows[0].body.data;
      assert(saved.id===h.id&&saved.packageId===log.packageInput.id&&saved.targetLabel==='track-77'&&saved.question==='보존된 표본의 변화');
    }
  }
  for(const x of log.reviewFrames??[]){
    const s=log.screens.find(s=>s.shot.name===x.shot);
    if(!s){assert(log.errors.length);continue;}
    const p=log.packageInput;
    assert(log.id==='VMS-REVIEW'&&[0,7].includes(x.index)&&p?.track==='track-77'&&/^ep-[a-f0-9]{64}$/.test(p.id));
    const span=find(s,x.at);
    assert(span?.reason==='표본 열람과 질문 제출'&&BigInt(x.start)<=BigInt(x.at)&&BigInt(x.at)<=BigInt(s.at)&&
      BigInt(s.at)<=BigInt(x.end)&&BigInt(x.end)<=BigInt(span.end)&&s.label==='표시 표본 '+x.index);
    const origin=frameOrigin(log,x.index,s.tab,x.at);
    assert.deepEqual([x.detail,x.requests,x.matched],[origin.detail,origin.requests,origin.matched]);
    if(!x.matched)assert(log.errors.some(e=>e.step==='보존 프레임과 실제 표시 '+x.index));
    for(const n of x.requests){
      const f=log.requests.find(q=>q.n===n).original;
      assert(log.files.some(file=>file.name===f.name&&file.sha256===f.sha256&&file.bytes===f.bytes));
    }
  }
  if(['AUTH-014','AUTH-015'].includes(log.id)&&!log.errors.length){
    assert.deepEqual(log.tokenScreens.map(s=>s.stage),['비로그인 진입','쓰기 전 목록',...(log.id==='AUTH-014'?
      ['표식 계정 상세','신규 계정','계정 상세']:['발급 직후','발급 목록 복귀'])]);
    const checks=log.captureChecks.filter(c=>c.stored);
    for(const item of log.tokenScreens){
      const pair=checks.filter(c=>c.tab===item.tab&&c.label===item.stage);
      assert.deepEqual(pair.map(c=>c.stage),['촬영 전','저장 전']);
      assert(pair.every(c=>!c.reflected&&c.stored.values===0&&c.stored.subject===item.dom.subject));
    }
  }
  for(const item of log.tokenScreens??[]){
    assert(['AUTH-014','AUTH-015'].includes(log.id)&&find(item,item.at));
    for(const row of [item.dom,item.values]){
      assert(/^[a-f0-9]{64}$/.test(row.sha256)&&[row.known,row.keys,row.values].every(n=>Number.isSafeInteger(n)&&n>=0));
      if(!log.errors.length){
        const invite=log.id==='AUTH-015'&&item.stage.startsWith('발급');
        assert(row.operator===1&&row.invitation===Number(invite)&&row.known>=1+Number(invite));
        assert.equal(row.subject,log.id==='AUTH-014'?log.markerSubject:digest('auditauth015'));
      }
    }
  }
}



// 탭 안의 세션 값은 메모리에서만 비교한다. 저장 원본에는 동등성 확인 결과와 인증 요청 번호만 남긴다.
const sessionByPage=new WeakMap();
async function stampTab(page,ctx,role,username){
  const cookies=(await page.context().cookies(ctx.base)).filter(x=>x.name==='media_server_session'&&x.value);
  if(cookies.length!==1)throw Error('실습 로그인 쿠키 식별 실패');
  sessionByPage.set(page,{base:ctx.base,role,username,session:cookies[0].value});
  const tab=ctx.log.tabs[tabIds.get(page)-1];
  tab.enrolled=now();
  tab.principal=digest(username);
}
async function associateRequest(page,request,q){
  const identity=sessionByPage.get(page);
  if(!identity)return;
  const local=new URL(request.url()).origin===identity.base;
  const tag=q.actor={role:identity.role,local,same:false};
  if(!local||!q.top||q.redirect)return;
  try{
    const raw=await request.headerValue('cookie');
    const selected=(raw||'').split(/;\s*/).filter(t=>t.startsWith('media_server_session='));
    tag.same=selected.length===1&&selected[0]==='media_server_session='+identity.session;
  }catch{tag.unavailable=true;}
}
function projectionDetails(page,q,bytes){
  const account=sessionByPage.get(page);
  if(!account||!q.actor||!/json/i.test(q.mime)||bytes.length===0)return;
  const url=new URL(q.url);
  let root;
  try{
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    root=JSON.parse(text);
    const scopes=[];
    for(const part of text.matchAll(/"(?:\\.|[^"\\])*"\s*:?|[{}]/g)){
      const token=part[0];
      if(token==='{')scopes.push(new Set());
      else if(token==='}')scopes.pop();
      else if(token.endsWith(':')){
        const key=JSON.parse(token.slice(0,-1)),terms=scopes.at(-1);
        assert(!terms.has(key));terms.add(key);
      }
    }
    assert(!scopes.length);
  }catch{q.invalidJson=true;return;}
  const fields=projectionFields(root);
  // 정제본에서 확인할 수 없는 위치는 근거로 인용하지 않는다.
  if(!Object.hasOwn(q.body,'data')||JSON.stringify(projectionFields(q.body.data))!==JSON.stringify(fields)){
    q.missingProjection=true;return;
  }
  q.inspection={sha256:digest(bytes),fields,verifiedSelf:
    url.pathname==='/auth/whoami'&&!url.search&&q.method==='GET'&&q.status===200&&
    root?.username===account.username&&root.authenticated===true&&root.isAuthenticated===true&&
    root.role===account.role&&(root.role!=='operator'||Array.isArray(root.scopes)&&root.scopes.includes('ops:read'))};
}
function projectionFields(root){
  const fields=[];
  const record=(node,path)=>{
    if(!node||typeof node!=='object')return;
    for(const [name,value] of Object.entries(node)){
      const address=path.concat(name);
      if(/^(debugCounters|storagePath|clientNoticeSent|vlmProviderCalled|cloudProviderContacted|username)$/i.test(name)){
        fields.push({field:name,path:digest(JSON.stringify(address)),kind:value===null?'null':typeof value,
          zero:value===false,present:value!==null});
      }
      record(value,address);
    }
  };
  record(root,[]);
  return fields;
}
function verifyProjection(q,actor){
  const trace=q.inspection;
  if(q.invalidJson||q.missingProjection){
    assert(!trace);return;
  }
  if(!trace){
    assert(!(/json/i.test(q.mime)&&q.body&&Object.hasOwn(q.body,'data')));return;
  }
  assert(/json/i.test(q.mime)&&trace.sha256===q.body.sha256&&Object.hasOwn(q.body,'data'));
  assert.deepEqual(trace.fields,projectionFields(q.body.data));
  const url=new URL(q.url),who=q.body.data;
  const identified=url.pathname==='/auth/whoami'&&!url.search&&q.method==='GET'&&q.status===200&&
    typeof who?.username==='string'&&digest(who.username)===actor.principal&&
    who.authenticated===true&&who.isAuthenticated===true&&who.role===actor.role&&
    (actor.role!=='operator'||Array.isArray(who.scopes)&&who.scopes.includes('ops:read'));
  assert.equal(trace.verifiedSelf,identified);
}
function bindIdentity(log){
  const agents=log.requests.filter(q=>q.actor);
  for(const q of agents){
    if(q.actor.same&&q.actor.local){
      q.actor.self=agents.filter(x=>x.tab===q.tab&&x.actor.same&&x.actor.local&&x.actor.role===q.actor.role&&
        x.inspection?.verifiedSelf&&x.finished&&!x.failure&&x.method==='GET'&&x.status===200).map(x=>x.n);
    }
  }
}


// 별도 진행 일지에 촬영 대상과 전후 실제로 읽힌 문자 위치를 함께 고정한다.
function panelPins(log,entry){
  return (log.panels||[]).filter(row=>entry.screens.includes(row.screen)).map(item=>{
    const shot=log.screens.find(x=>x.shot.name===item.screen);
    return digest(JSON.stringify([item,shot.state,shot.shot]));
  });
}
function matchesTarget(item,state){
  if(!item.stable||!item.items.length||!state.target||
    item.items.length!==item.shown.length||state.target.id!==item.items[0].id)return false;
  const compact=s=>s.replace(/\s+/gu,'');
  const text=compact(state.text);
  return item.shown.every((block,i)=>block.width===state.width&&block.height===state.height&&
    block.id===item.items[i].id&&block.words.every(w=>text.includes(compact(w.text))&&compact(item.items[i].text).includes(compact(w.text))));
}
function verifyIdentity(log){
  const tabs=new Map();
  for(const tab of log.tabs){
    assert(['operator','viewer'].includes(tab.role));
    if(tab.enrolled){
      assert.equal(tab.status,302);
      // 현재 격리 환경이 생성하는 역할별 실습 계정과 로그인 시점의 지문을 대조한다.
      assert.equal(tab.principal,digest('ui_'+tab.role));
      assert(!tabs.has(tab.role));
      tabs.set(tab.role,tab.tab);
    }
  }
  const origins=new Set();
  for(const q of log.requests){
    const actor=log.tabs[q.tab-1],u=new URL(q.url);
    assert(actor?.tab===q.tab);
    if(!actor.enrolled||BigInt(q.start)<BigInt(actor.enrolled)){
      assert(!q.actor);continue;
    }
    assert(q.actor?.role===actor.role);
    verifyProjection(q,actor);
    if(!q.actor.same){
      assert(!q.actor.self);continue;
    }
    assert(q.top&&q.actor.local&&!q.redirect&&/^http:\/\/127\.0\.0\.1:\d+$/.test(u.origin));
    origins.add(u.origin);
    assert.equal(origins.size,1);
    const refs=log.requests.filter(x=>x.tab===q.tab&&x.actor?.same&&x.actor.local&&x.actor.role===actor.role&&
      x.inspection?.verifiedSelf&&x.finished&&!x.failure&&x.method==='GET'&&x.status===200);
    assert.deepEqual(q.actor.self,refs.map(x=>x.n));
    for(const x of refs){
      assert(x.url===u.origin+'/auth/whoami'&&x.inspection.sha256===x.body.sha256);
      const who=x.body.data;
      assert(who.authenticated===true&&who.isAuthenticated===true&&who.role===actor.role);
      if(actor.role==='operator')assert(who.scopes.includes('ops:read'));
    }
  }
  for(const step of log.steps||[])assert.deepEqual(step.panelPins,panelPins(log,step));
  const seen=new Set();
  for(const item of log.panels||[]){
    assert(!seen.has(item.screen));
    seen.add(item.screen);
    const step=log.steps[item.step-1];
    assert(step.tab===item.tab&&step.screens.includes(item.screen)&&item.selector&&
      BigInt(step.start)<=BigInt(item.at)&&BigInt(item.at)<=BigInt(step.end));
    const shot=log.screens.find(x=>x.shot.name===item.screen);
    assert(shot.tab===item.tab&&shot.shot.sha256===item.image&&shot.label===item.label&&BigInt(shot.at)>=BigInt(item.at));
    assert.equal(shot.state.selector,item.selector);
    assert.equal(item.matchesTarget,matchesTarget(item,shot.state));
    assert(item.items.every(e=>Array.isArray(e.bounds)&&e.bounds.length===4&&Array.isArray(e.rows)));
    assert(Array.isArray(item.shown)&&Array.isArray(item.after));
    assert.equal(item.stable,JSON.stringify(item.shown)===JSON.stringify(item.after));
    for(const block of [...item.shown,...item.after]){
      for(const word of block.words){
        assert(word.text&&word.regions.length);
        assert(word.regions.every(([x,y,w,h])=>w>0&&h>0&&x>=0&&y>=0&&x+w<=block.width&&y+h<=block.height));
      }
    }
    const proof=log.requests.filter(x=>x.tab===step.tab&&BigInt(x.start)>=BigInt(step.start)&&
      BigInt(x.start)<=BigInt(item.at)&&x.finished&&BigInt(x.finished)<=BigInt(item.at)).map(x=>x.n);
    assert.deepEqual(item.completed,proof);
  }
}



// DOM에 존재하는 문구와 실제 화면에서 가리지 않고 읽을 수 있는 문구를 분리한다.
async function viewportRows(ctx,selector){
  const blocks=await ctx.page.locator(selector).evaluateAll(elements=>elements.map(el=>{
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const words=[];
    while(walker.nextNode()){
      const n=walker.currentNode,parent=n.parentElement;
      if(!n.data.trim()||!parent||!parent.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
      const range=document.createRange();
      range.selectNodeContents(n);
      const boxes=[...range.getClientRects()].filter(v=>v.width>0&&v.height>0);
      if(!boxes.length||!boxes.every(b=>b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&
        [.1,.5,.9].every(f=>parent.contains(document.elementFromPoint(b.left+b.width*f,b.top+b.height*.5)))))continue;
      words.push({text:n.data.trim(),regions:boxes.map(b=>[b.x,b.y,b.width,b.height])});
    }
    const rect=el.getBoundingClientRect();
    return {id:el.id,words,top:rect.top,bottom:rect.bottom,width:innerWidth,height:innerHeight};
  }));
  return clean(blocks);
}
async function framePanel(ctx,control,selector){
  await control.scrollIntoViewIfNeeded();
  const {page,mark}=ctx;
  const viewport=page.viewportSize();
  if(!viewport)return;
  const r=await control.boundingBox();
  if(!r)return;
  const dy=Math.round(r.y+Math.min(r.height/2,viewport.height*.27)-viewport.height*.55);
  if(Math.abs(dy)<5)return;
  mark('화면 영역 스크롤',selector,dy);
  await page.mouse.move(viewport.width*.52,viewport.height*.72);
  await page.mouse.wheel(0,dy);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))));
}

async function channelDiagnosticTarget(ctx,selector){
  const {page,click}=ctx;
  if(new URL(page.url()).pathname!=='/ops/sources')return;
  const panel=page.locator(selector).first();
  if(!await panel.count())return;
  const index=await panel.evaluate(el=>[...document.querySelectorAll('#camera-technical > section')].findIndex(p=>p.contains(el)));
  if(index<0)return;
  if(!await page.locator('#camera-diagnostic-view').isVisible())await click('#channel-diagnostics');
  await ctx.select('#camera-diagnostic-picker',String(index));
  const summary=page.locator('#camera-technical:not([open]) > summary');
  if(await summary.isVisible())await click('#camera-technical > summary');
}

async function capturePanel(ctx,selector,label){
  await channelDiagnosticTarget(ctx,selector);
  const {log,page,loc,mark,snap,click}=ctx;
  await dashboardTarget(page,selector);
  const control=loc(selector);
  if(await control.count()){
    const toggles=await control.evaluate(e=>{
      const ids=[];
      for(let p=e.parentElement;p;p=p.parentElement){
        if(p.tagName==='DETAILS'&&!p.open&&p.id)ids.unshift(p.id);
      }
      return ids;
    });
    for(const key of toggles){
      if(!/^[a-zA-Z][\w-]*$/.test(key))continue;
      const summary='details#'+key+':not([open]) > summary';
      if(await loc(summary).isVisible())await click(summary);
    }
    if(await control.isVisible()){
      mark('표시 영역으로 이동',selector);
      await framePanel(ctx,control,selector);
    }
  }
  await finishReads(ctx);
  const tab=tabIds.get(page),stage=log.steps.length;
  const items=await page.locator(selector).evaluateAll(els=>els.map(el=>{
    const r=el.getBoundingClientRect(),s=getComputedStyle(el);
    const x=(Math.max(r.left,0)+Math.min(r.right,innerWidth))/2,y=(Math.max(r.top,0)+Math.min(r.bottom,innerHeight))/2;
    const hit=x>=0&&y>=0&&document.elementFromPoint(x,y);
    return {id:el.id,visible:!!r.width&&!!r.height&&s.visibility==='visible'&&s.opacity!=='0',inView:!!hit&&el.contains(hit),
      bounds:[r.left,r.top,r.width,r.height],text:el.innerText,
      rows:[...el.querySelectorAll('[data-testid],article,li,tr,[data-event-id],[data-incident-id]')].map(n=>({
        attributes:Object.fromEntries([...n.attributes].filter(x=>/^data-(testid|v\d+|event-id|incident-id|source-id|view-id|site-id|rule-id|priority|lane|state)/.test(x.name))
          .map(x=>[x.name,x.value])),
        text:n.innerText,visible:!!n.getClientRects().length&&getComputedStyle(n).visibility==='visible'
      }))};
  }));
  const shown=await viewportRows(ctx,selector);
  const before=log.screens.length,at=now();
  await snap(label,selector);
  if(log.screens.length!==before+1)throw Error('표시 원본 수집 실패');
  const shot=log.screens.at(-1).shot;
  const after=await viewportRows(ctx,selector);
  const step=log.steps[stage-1];
  const completed=log.requests.filter(q=>q.tab===tab&&BigInt(q.start)>=BigInt(step.start)&&BigInt(q.start)<=BigInt(at)&&
    q.finished&&BigInt(q.finished)<=BigInt(at)).map(x=>x.n);
  const item={label,at,tab,step:stage,selector,items:clean(items),screen:shot.name,image:shot.sha256,completed,
    shown,after,stable:JSON.stringify(shown)===JSON.stringify(after)};
  item.matchesTarget=matchesTarget(item,log.screens.at(-1).state);
  (log.panels??=[]).push(item);
}


// 동일한 문서와 초점에서 양쪽 테마의 실제 표시를 남긴다. 최종 가독성 판단은 사용자에게 남긴다.
async function restoreDisplay(log,run,actions){
  let first,unreturned=false;
  try{await run();}catch(e){first=e;}
  for(const [target,restore]of actions){
    const result={target,at:now(),returned:false};
    try{await restore();result.returned=true;}
    catch(e){first??=e;unreturned=true;result.failure=failure(e);}
    log.restore.push(result);
  }
  if(first){
    if(unreturned)first.cleanup=true;
    throw first;
  }
}
async function themes(ctx,a){
  const {page,log,loc,snap,click,see,mark}=ctx;
  const size=page.viewportSize();
  const theme=()=>loc('html').getAttribute('data-theme');
  const before=await theme();
  const style=async(label,selector)=>{
    const root=loc(selector);
    await see(selector);
    await root.scrollIntoViewIfNeeded();
    mark('키보드 초점 확인',selector);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await snap(label,selector);
    const nodes=await page.evaluate(()=>[...document.querySelectorAll(
      'button:disabled,button:focus,:focus-visible,[role=status],[role=alert],.chip,.badge,[aria-disabled=true],[data-state]'
    )].flatMap(node=>{
      const st=getComputedStyle(node),box=node.getBoundingClientRect();
      if(!box.width||!box.height||box.bottom<=0||box.top>=innerHeight||st.visibility!=='visible')return [];
      return [{id:node.id,role:node.role,text:node.innerText?.slice(0,90),focus:document.activeElement===node,
        disabled:node.matches(':disabled'),state:node.dataset.state,box:[box.left,box.top,box.width,box.height],
        color:st.color,background:st.backgroundColor,opacity:st.opacity,border:st.outline}];
    }));
    (log.readability??=[]).push({label,tab:tabIds.get(page),at:now(),nodes:clean(nodes),width:page.viewportSize().width,theme:await theme()});
  };
  const toggle=async desired=>{
    if(await theme()!==desired){await click('#themeToggleBtn');await finishReads(ctx);}
    assert.equal(await theme(),desired);
  };
  assert(['light','dark'].includes(before));
  await restoreDisplay(log,async()=>{
    for(const route of ['/ops','/ops/dashboard']){
      if(route==='/ops/dashboard')await menuVisit(ctx,route);
      const selector=route==='/ops'?'#opsHomeRefresh':'#opsDashboardRefresh';
      await click(selector);await finishReads(ctx);
      for(const width of [390,320]){
        mark('너비 경계',String(width));
        await page.setViewportSize({width,height:width===320?760:844});
        for(const wanted of ['light','dark']){
          await toggle(wanted);
          await style(route+' '+wanted+' '+width,selector);
        }
      }
      if(route==='/ops/dashboard')await ctx.attempt('품질 필터 전후',async()=>{
        const sel='#dashVaQualityFilterInput';
        await dashboardTarget(page,sel);
        await see(sel);
        const original=await loc(sel).inputValue();
        await restoreDisplay(log,async()=>{
          await ctx.fill(sel,'person');await finishReads(ctx);
          await style('사용자 필터',sel);
        },[['품질 필터',async()=>{await ctx.fill(sel,original);assert.equal(await loc(sel).inputValue(),original); }]]);
      });
    }
  },[
    ['화면 너비',async()=>{await page.setViewportSize(size);assert.deepEqual(page.viewportSize(),size);}],
    ['표시 테마',()=>toggle(before)]
  ]);
}

const actorPanels={
  'CLIENT-041':['dashboard','#dashActionOutcomeEventClientList'],
  'CLIENT-042':['dashboard','#dashActionReceiptRedactionList'],
  'SAFE-015':['dashboard','[data-testid="ops-dashboard-page"]'],
  'SAFE-019':['dashboard','header.app-chrome'],
  'SAFE-020':['dashboard','nav.image-nav-tabs'],
  'SAFE-021':['events','#opsEventsRefresh'],
  'SAFE-024':['vlm','#opsVlmPrivacyMode'],
  'SAFE-028':['vlm','#opsVlmRawDetails'],
  'SAFE-033':['vlm','#opsVlmRawDetails'],
  'SAFE-042':['events','#alertDeliveryPayloadPreview'],
  'SAFE-046':['events','#opsIncidentTimelineGraphRows'],
  'SAFE-047':['events','#opsIncidentBriefRows'],
  'SAFE-048':['events','#opsSimilarIncidentRows'],
  'SAFE-049':['events','#opsIncidentBriefRows','incident'],
  'SAFE-050':['events','#eventRecordRows'],
  'SAFE-054':['sources','#onvifProbeDraftInput'],
  'SAFE-055':['dashboard','#dashRuntimeTrendSparkline'],
  'SAFE-062':['events','#opsOperatorOutcomeMemoryRows'],
  'SAFE-065':['events','#opsIncidentActionReadinessQueueRows'],
  'SAFE-066':['events','#opsApprovalGatedRuleDraftReadinessRows'],
  'SAFE-067':['events','#opsEvidenceIntakeFieldReadinessRows'],
  'SAFE-068':['events','#opsRuntimeEvidenceWindowRows'],
  'SAFE-069':['events','#opsRuntimeEvidenceWindowRows','followup'],
  'SAFE-098':['events','#opsV310OperatorFeatureCorrectionRows'],
  'SAFE-105':['events','#v320EvidenceQualityGrid'],
  'SAFE-106':['events','#v320SourceReliabilityGrid'],
  'SAFE-107':['events','#v320AiReviewQualityGrid'],
  'SAFE-108':['events','#v320OperatorResolutionFlowGrid'],
  'SAFE-109':['events','#v320ActionReadinessChecklistGrid'],
  'SAFE-111':['events','#v320ResolutionSearchMetricsGrid'],
  'SAFE-117':['events','#v330IncidentSourceCorrelationGrid'],
  'SAFE-118':['events','#v330OperatorRecheckRecoveryQueueGrid'],
  'SAFE-121':['sources','#source-reliability-search-result-list'],
  'SAFE-122':['sources','#source-backup-handoff-input-list'],
  'SAFE-130':['sources','#source-recovery-checklist-list'],
  'SAFE-131':['sources','#sourceReliabilityWarningCount','maintenance'],
  'SAFE-132':['sources','#source-drill-evidence-cleanup-list'],
  'SAFE-140':['dashboard','#dashCommandWorkspaceFlow'],
  'UI-106':['dashboard','#dashFieldConnectorEvidenceList'],
  'UI-038':['events','#alertDeliveryPayloadPreview'],
  'UI-055':['events','#opsIncidentActionReadinessQueueRows'],
  'EVT-003':['dashboard','#dashRootCauseList'],
  'UI-019':['home','#opsHomeRefresh']
};


// 오류 목록은 지정한 식별자가 보이는 실제 행까지 이동해 수집한다.
async function visibleWarnings(ctx,n){
  const targets={92:['9692','9792','9892'],93:['9893','9883'],94:['9894','9884'],95:['94095','9895'],
    96:['94096','94086','9896','9886'],97:['94097','9897'],98:['94098','9898'],100:['9890','98901']};
  const selector='#opsRulesValidationList > article.validation-item';
  const lines=await ctx.page.locator(selector).allInnerTexts();
  for(const id of targets[n]){
    const hits=lines.flatMap((x,j)=>new RegExp('(?:^|\\D)'+id+'(?!\\d)').test(x)?[j]:[]);
    (ctx.log.warningRows??=[]).push({id,hits,at:now()});
    for(const index of hits){
      const row=selector+':nth-of-type('+(index+1)+')';
      await framePanel(ctx,ctx.loc(row),row);
      assert.equal(await ctx.loc(row).innerText(),lines[index]);
      await ctx.snap('실제 검증 항목 '+id,row);
    }
  }
}

async function editorDraft(ctx,a,roleTab){
  const {log,click,see,loc,select}=ctx;
  const incident=a.id==='RULE-104'||a.id==='UI-056';
  if(incident)await segment(ctx,'저장 전 승인 대기와 이동',async()=>{
    await ctx.go('/ops/events');
    const row='[data-approval-gated-rule-draft-event="'+log.draftInput.row.eventId+'"]';
    await see(row);
    await capturePanel(ctx,row,'선택 사건의 등록 차단 상태');
    await visitManualDraft(ctx,{id:'RULE-104',control:'[data-approval-gated-rule-draft-route]'});
    await capturePanel(ctx,'.ops-approval-gated-rule-draft-card','이동한 사건의 승인 대기');
  });
  else await segment(ctx,'후보 조회와 폼 반영',async()=>{
    const card='[data-vlm-rule-draft-card="0"]',button='[data-vlm-rule-draft-index="0"]';
    const route=/^\/ops\/api\/vlm\/rule-suggestion-drafts$/;
    await see('#opsVlmRuleDraftRefresh');
    await ctx.response(()=>click('#opsVlmRuleDraftRefresh'),route,'GET',{limit:'10'});
    await ctx.response(()=>select('#opsVlmRuleDraftKindSelect','line-crossing'),route,'GET',{limit:'10',suggestionKind:'line-crossing'});
    await see(button);
    await capturePanel(ctx,card,'검토한 초안의 표시와 제한');
    await capturePanel(ctx,'#opsVlmRuleDraftBridgeStatus','수동 적용 전 연결 상태');
    assert((await loc(card).innerText()).includes(log.draftInput.row.eventId));
    internal(log,ctx.auditRuntime,'적용 직전');
    await visitManualDraft(ctx,{...a,control:button},true);
    await internalRuleForm(ctx,'적용 직후 실제 입력');
    await capturePanel(ctx,'#opsEventRuleTypeSelect','후보 적용 유형');
    await capturePanel(ctx,'#opsRulesStatus','저장 전 결과');
    await finishReads(ctx);
    internal(log,ctx.auditRuntime,'적용 후 수동 저장하지 않은 상태');
  });
  await segment(ctx,'취소와 영속 원본 대조',async()=>{
    const close='#opsRulesComposerClose';
    if(await loc(close).isVisible())await ctx.key(close,'Enter');
    await ctx.reload();await see('#opsRulesRefresh');
    await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
    await capturePanel(ctx,'#opsRulesStatus','재진입 후 목록과 영속성');
    internal(log,ctx.auditRuntime,'후보 이탈 뒤');
  });
  if(editorAxes(a.id,'시청자 작업 경계').length){
    const viewer=await roleTab('viewer','초안 권한 대조');
    await segment(viewer,'시청자 작업 경계',async()=>{
      await viewer.go('/ops/rules');
      await capturePanel(viewer,'body','시청자 거부와 조작 비노출');
    });
  }
}

// 사용자가 실제 폼에서 바꾼 선택, 적용 결과와 새로고침 뒤 값을 각각 보관한다.
async function editorCategories(ctx){
  const base='#opsProfileClassChecks';
  await ctx.click('#opsProfileClassesClearBtn');
  for(const v of ['person','vehicle']){
    const target=base+' input[value="'+v+'"]';
    await ctx.see(target);
    assert(!await ctx.loc(target).isChecked());
    await ctx.click(target);
    await capturePanel(ctx,'#opsProfileClassesSummary','범주 추가 '+v);
  }
}
async function editorPolicy(ctx,n){
  const tracker='#opsVaRuleTrackerSelect',reid='#opsVaRuleReidSelect';
  if(!await ctx.loc(tracker).isVisible())await ctx.click('details:not([open]):has('+tracker+') > summary');
  await ctx.see(tracker);
  await ctx.select(tracker,n===37?'lite':'bytetrack');
  await ctx.select(reid,n===39?'off':'assist');
  await internalRuleForm(ctx,'대조할 추적 정책');
  if(n===40){
    await ctx.select(tracker,'none');
    await internalRuleForm(ctx,'사용 안 함으로 전환한 직후');
    await capturePanel(ctx,'#opsVaRuleTrackingSummary','식별 정책의 실제 제약');
  }
}

async function editorReplay(ctx,env,n,a){
  const {log,see,key,click,loc,snap}=ctx;
  const before=log.internal[0].result;
  const va=before.analysis.value.vaRules.find(x=>x.id==='9301');
  const source=before.sources.value.sources.find(x=>x.file===va.source.file);
  const view=before.views.value.views.find(x=>x.sourceId===source.sourceId&&x.allowedRuleIds.includes(va.id));
  assert(view&&view.enabled!==false);
  const vid=view.viewId;
  const open={rule:va.id,source:source.sourceId,view:vid,at:now()};
  open.tracker=n===40?'none':extract(a,'tracker');
  open.reid=n===40?'off':extract(a,'reid');
  log.policyPlay=open;
  await click('#opsAddVaRuleBtn');
  await click('[data-ops-rule-action="view-va"][data-ops-rule-id="9301"]');
  await key('#opsVaRuleNameInput:enabled','End');await see('#opsVaRuleNameInput:enabled');
  await editorPolicy(ctx,n);
  // 처음 저장한 대조값과 달라야 하는 실제 입력을 최종 저장 대상으로 선택한다.
  if(n!==40){
    await ctx.select('#opsVaRuleTrackerSelect',open.tracker);
    await ctx.select('#opsVaRuleReidSelect',open.reid);
  }
  await internalRuleForm(ctx,'실행할 추적 정책');
  await capturePanel(ctx,'#opsVaRuleTrackingSummary','최종 추적 정책');
  const put=await ctx.response(()=>click('#opsRulesComposerSave'),/^\/lab\/analysis\/va-rules\/9301$/,'PUT');
  open.write=requestIds.get(put.request());
  assert.equal(put.status(),200);
  await see('[data-rule-save-progress][data-state=complete]');await see('#opsRulesComposerSave:enabled');await ctx.reload();await click('#opsAddVaRuleBtn');
  await click('[data-ops-rule-action="view-va"][data-ops-rule-id="9301"]');
  await internalRuleForm(ctx,'추적 재조회');
  await capturePanel(ctx,'#opsVaRuleTrackingSummary','다시 연 추적 정책');
  internal(log,env.handle.runtime,'재생 직전 등록');
  const saved=log.internal.at(-1).result.analysis.value.vaRules.find(r=>r.id===va.id);
  assert.equal(saved.source.file,source.file);
  assert.equal(saved.analysis.trackingPolicy?.tracker,open.tracker);
  assert.equal(saved.analysis.trackingPolicy?.reid,open.reid);
  await playEditedRule(ctx,open,false);
}

// 발급 여부와 선택한 규칙의 적격 여부를 분리한다. 발급된 세션은 다른 재생이었어도 반환한다.
function issuedPlay(log,open){
  const starts=log.requests.filter(q=>q.tab===open.tab&&q.n>open.before&&q.method==='POST'&&
    new URL(q.url).pathname.endsWith('/webrtc/session'));
  assert.equal(starts.length,1);
  const [start]=starts;
  assert(start.n===open.play&&start.finished&&!start.failure&&start.url===open.origin+'/client/api/views/'+open.view+'/webrtc/session');
  const {sessionId,error}=start.body?.data||{};
  if([400,403,404].includes(start.status)&&error&&!sessionId)return null;
  assert(start.status===200&&typeof sessionId==='string'&&/^[a-zA-Z0-9_-]+$/.test(sessionId));
  return start.url+'/'+sessionId;
}
function returnedPlay(log,open){
  const target=issuedPlay(log,open);
  const stops=log.requests.filter(q=>q.tab===open.tab&&q.n>open.before&&q.method==='DELETE'&&
    new URL(q.url).pathname.includes('/webrtc/session/'));
  if(!target){assert(!open.stop&&!stops.length);return '미발급';}
  const stop=log.requests[open.stop-1];
  assert(stops.length===1&&stops[0]===stop&&stop.url===target&&stop.status===200&&stop.finished&&!stop.failure);
  assert(stop.body?.data?.ok===true&&BigInt(log.requests[open.play-1].finished)<BigInt(stop.start));
  return '반환';
}
function selectedPlay(log,open){
  const start=log.requests[open.play-1];
  return start.sent?.data?.overlayMode==='va-rule'&&start.sent.data.ruleId===open.rule;
}
// 연결 실패 직후 제품이 발급 세션을 먼저 종료할 수 있다. 기존 종료 시도에 두 번째 요청을 덧붙이지 않는다.
async function releaseEditedRule(ctx,open,target){
  const {log}=ctx;
  const observed=()=>log.requests.find(q=>q.tab===open.tab&&q.n>open.before&&q.method==='DELETE'&&q.url===target);
  if(target!==null){
    const prior=observed();
    if(prior){
      open.stop=prior.n;
      open.automatic=true;
    }else{
      const pattern=new RegExp('^/client/api/views/'+open.view+'/webrtc/session/[^/]+$');
      try{
        const r=await ctx.response(()=>ctx.click('#liveAllStop'),pattern,'DELETE');
        open.stop=requestIds.get(r.request());
      }catch(e){
        const actual=observed();
        if(!actual)throw e;
        open.stop=actual.n;
        open.stopIssue=failure(e);
      }
    }
  }
  await finishReads(ctx);
  open.release=returnedPlay(log,open);
}
async function playEditedRule(ctx,open,deleted){
  const {log,key,see,snap,click}=ctx;
  const vid=open.view,route='^/client/api/views/'+vid+'/webrtc/session';
  open.tab=tabIds.get(ctx.page);open.origin=ctx.base;open.before=log.requests.length;
  await ctx.go('/client/live#view='+vid+'&mode=va-rule&rule='+open.rule);
  const selected='[data-source-view="'+vid+'"][aria-selected=true]';
  await see(selected);await finishReads(ctx);
  await capturePanel(ctx,selected,'규칙 링크로 선택한 채널');
  if(deleted){
    await ctx.attempt('고객의 허용 규칙 조회',()=>companion(ctx,'GET','/client/api/views'));
    await capturePanel(ctx,'[data-tile="0"] [data-role="mode-buttons"]','실제 허용 모드 표시');
  }
  let first,target;
  try{
    const r=await ctx.response(()=>key(selected,'Enter'),new RegExp(route+'$'),'POST');
    open.play=requestIds.get(r.request());
    await ctx.drain();
    target=issuedPlay(log,open);
    open.same=selectedPlay(log,open);
    if(target){
      // 사용자 재생과 별도로 같은 세션이 열린 동안 서버가 적용하는 정책을 대조한다.
      const sample=()=>ctx.attempt('재생 중 처리 정책',()=>companion(ctx,'GET','/ops/api/runtime/status'));
      if(!deleted)await sample();
      await frames(ctx,'[data-tile="0"] video');
      if(!deleted)await sample();
      await snap('선택 영역의 실제 영상','[data-tile="0"] video');
      if(!deleted)await sample();
    }else await snap('세션 미발급 뒤 표시',selected);
    if(deleted)assert(!target||!open.same,'삭제된 규칙으로 세션 발급');
    else assert(target&&open.same,'동일 정책 재생 미확인');
  }catch(e){first=e;}
  finally{
    try{
      await releaseEditedRule(ctx,open,target);
      if(open.automatic||open.stopIssue)first??=Error(open.stopIssue||'선택한 영상이 중지 요청 전에 종료됨');
      await snap('재생 요청 종료 후 선택 상태',selected);
    }catch(e){
      if(first)log.errors.push({step:'중지 전 첫 오류',message:failure(first),at:now()});
      throw Object.assign(e,{cleanup:true});
    }
  }
  if(first)throw first;
}

// 삭제와 참조의 결과를 확인할 등록은 시작 전에 소유 디렉터리에만 만든다.
function prepareEditor(folder){
  const seed=prepareReferences(folder,false,true);
  seed.zones=prepareSecondZone(folder);
  const directory=path.join(path.dirname(folder),'registry');
  const readTable=name=>{
    const file=path.join(directory,name+'.json'),st=fs.lstatSync(file);
    assert(st.isFile()&&st.nlink===1&&st.uid===process.getuid());
    const bytes=fs.readFileSync(file);
    return {file,bytes,doc:JSON.parse(bytes)};
  };
  const analysis=readTable('analysis'),views=readTable('views');
  assert.equal(digest(analysis.bytes),seed.zones.after);
  assert.equal(digest(views.bytes),seed.views.after);
  const {profiles,rules,vaRules}=analysis.doc;
  const clone=(table,from,id)=>{
    const a=table.filter(z=>z.id===from);
    assert(a.length===1&&!table.some(z=>z.id===id));
    const x={...structuredClone(a[0]),id,name:'별도 편집 '+id};
    table.push(x);return x;
  };
  clone(profiles,'9101','3920024');
  clone(rules,'9201','3920020');
  // 입력창이 없는 트리거 선은 기본값과 구별되는 양 끝점을 사전에 준비해 저장 뒤 보존을 대조한다.
  const trigger=clone(rules,'9210','9276');
  trigger.scenario.triggerLine.points=[{x:0.31,y:0.17},{x:0.62,y:0.83}];
  const va=clone(vaRules,'9301','3920006');
  va.priority=3920006;
  const view=views.doc.views.filter(x=>x.viewId==='9002');
  assert(view.length===1&&view[0].allowedRuleIds.includes('9301'));
  view[0].allowedRuleIds.push(va.id);
  for(const id of ['9920','9924']){
    const rule=clone(vaRules,'9301',id);
    rule.enabled=false;rule.priority=Number(id);
    if(id==='9920')rule.templateStart.ruleId='3920020';
    else rule.analysis.profileId='3920024';
  }
  const choice=clone(rules,'9208','9249');
  Object.assign(choice.scenario,{reEntryMode:'configured-zones',reEntryWindowMs:12000,restrictedZoneIds:['zone-a'],reEntryZoneIds:['zone-b']});
  seed.editor=[analysis,views].map(({file,bytes,doc})=>{
    assert(fs.readFileSync(file).equals(bytes));
    const after=Buffer.from(JSON.stringify(doc));
    fs.writeFileSync(file,after);assert(fs.readFileSync(file).equals(after));
    return {file:path.basename(file),before:digest(bytes),after:digest(after)};
  });
  return seed;
}

function removedRule(log){
  const {target,status}=log.removal;
  const records=log.internal.at(-1).result.analysis.value.vaRules;
  return status>=200&&status<300&&records.every(rule=>rule.id!==target);
}
async function deleteReference(ctx,n){
  const {click,see,loc,key,snap,log}=ctx;
  const [kind,type,route,target,use]={
    6:['VaRule','va','va-rules','3920006','9002'],20:['EventRule','event-template','rules','3920020','9920'],
    24:['Profile','profile','profiles','3920024','9924']
  }[n];
  const del='[data-ops-rule-action="delete-'+type+'"][data-ops-rule-id="'+target+'"]';
  await click('#opsAdd'+kind+'Btn');await see(del);
  await snap('삭제 전 참조와 등록',del);
  await click(del);
  await snap('첫 확인 뒤 같은 삭제 대상',del);
  const reply=await ctx.response(()=>click(del),new RegExp('^/lab/analysis/'+route+'/'+target+'$'),'DELETE');
  log.removal={target,use,request:requestIds.get(reply.request()),status:reply.status()};
  if(reply.ok())await loc(del).waitFor({state:'detached',timeout:4000});
  await finishReads(ctx);
  await ctx.reload();
  await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
  internal(log,ctx.auditRuntime,'삭제 후 재조회');
  await capturePanel(ctx,'#opsRulesValidationList','삭제 이후 유효성 표시');
  const sel='#opsRulesValidationList > article.validation-item';
  const lines=await ctx.page.locator(sel).allInnerTexts();
  for(const [j,line]of lines.entries())if(line.includes(target)||line.includes(use)){
    await capturePanel(ctx,sel+':nth-of-type('+(j+1)+')','삭제 후 참조 '+use);
  }
  if(n===6){
    await menuVisit(ctx,'/ops/sources');await finishReads(ctx);
    await ctx.attempt('삭제 뒤 채널 열기',async()=>{
      await click('[data-view-channel="'+use+'"]');await see('#channel-form [name=displayName]:enabled');
      await capturePanel(ctx,'#channel-form [name=displayName]:enabled','삭제 뒤 같은 채널의 상세');
    });
    internal(log,ctx.auditRuntime,'삭제 뒤 재생 직전');
    const view=log.internal.at(-1).result.views.value.views.filter(v=>v.viewId===use);
    assert.equal(view.length,1);
    log.removal.allowed=view[0].allowedRuleIds;
    log.removal.removed=removedRule(log);
    assert(reply.ok(),'삭제 요청 거부');
    assert(log.removal.removed,'삭제 후 등록에 규칙 잔존');
    log.removal.replay={view:use,rule:target,at:now()};
    await playEditedRule(ctx,log.removal.replay,true);
  }else{
    await click('#opsAddVaRuleBtn');
    await click('[data-ops-rule-action="view-va"][data-ops-rule-id="'+use+'"]');
    await see('#opsRulesComposerSave:enabled');await key('#opsVaRuleNameInput:enabled','End');
    await see('#opsVaRuleNameInput:enabled');
    await internalRuleForm(ctx,'남은 참조 선택');
    await capturePanel(ctx,n===20?'#opsVaRuleTemplateSeedSelect':'#opsVaRuleProfileSelect','삭제 대상 재선택 가능 여부');
    await key('#opsRulesComposerClose','Enter');
  }
}

async function persistTrigger(ctx){
  const {click,see,key,fill,log}=ctx;
  const row='[data-ops-rule-action="view-event-template"][data-ops-rule-id="9276"]';
  const delay='#opsEventRuleLineDelayInput';
  await click('#opsAddEventRuleBtn');await click(row);
  await internalRuleForm(ctx,'기존 트리거 선과 지연');
  await key('#opsEventRuleTypeSelect:enabled','Tab');await see(delay+':enabled');
  await fill(delay,'17000');
  await capturePanel(ctx,delay,'저장 전 트리거 설정');
  const answer=await ctx.response(()=>click('#opsRulesComposerSave'),/^\/lab\/analysis\/rules\/9276$/,'PUT');
  log.triggerWrite={template:'9276',request:requestIds.get(answer.request())};
  assert.equal(answer.status(),200);
  await see('[data-rule-save-progress][data-state=complete]');await see('#opsRulesComposerSave:enabled');await ctx.reload();
  await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
  await click('#opsAddEventRuleBtn');await click(row);
  await capturePanel(ctx,delay,'영속 지연과 실제 선 원본');
  await internalRuleForm(ctx,'트리거 서식 재조회');
  internal(log,ctx.auditRuntime,'트리거 저장 후');
  await key('#opsRulesComposerClose','Enter');
  return log.triggerWrite.template;
}
async function editorLink(ctx,n,template){
  const {loc,click,fill,select,see,key,snap,log}=ctx;
  assert(/^\d+$/.test(template));
  const rule={66:'9307',70:'9308',73:'9309',74:'9309',76:'9310',77:'9310'}[n];
  const item='[data-ops-rule-action="view-va"][data-ops-rule-id="'+rule+'"]';
  await click('#opsAddVaRuleBtn');await click(item);
  await key('#opsVaRuleNameInput:enabled','End');await see('#opsVaRuleNameInput:enabled');
  await select('#opsVaRuleTemplateSeedSelect',template);
  const points='#opsVaRuleGeometryPointsInput';
  if(!await loc(points).isVisible())await click('details:not([open]):has('+points+') > summary');
  await see(points);
  const polygon=n===66||n===70||n===76||n===77;
  await fill(points,polygon?'0.12,0.14\n0.64,0.14\n0.64,0.77\n0.12,0.77':'0.26,0.15\n0.74,0.85');
  await snap('도형 원본 입력',points);
  await capturePanel(ctx,'.ops-geometry-status-grid','연결할 위치와 점 개수');
  await internalRuleForm(ctx,'대상 서식과 도형');
  const resp=await ctx.response(()=>click('#opsRulesComposerSave'),new RegExp('^/lab/analysis/va-rules/'+rule+'$'),'PUT');
  log.geometryWrite={rule,template,request:requestIds.get(resp.request()),at:now()};
  assert.equal(resp.status(),200);
  await see('[data-rule-save-progress][data-state=complete]');await see('#opsRulesComposerSave:enabled');await ctx.reload();await click('#opsAddVaRuleBtn');await click(item);
  await internalRuleForm(ctx,'도형을 연결한 뒤');
  await capturePanel(ctx,'.ops-geometry-status-grid','영속 도형과 방향');
  await key('#opsRulesComposerClose','Enter');
}

// 방향 선택이 실제 허용되는지 보고 허용된 값만 기존 저장 버튼으로 적용한다.
async function directionSeries(ctx,n){
  const selector=n===74?'#opsEventRuleLineDirectionSelect':'#opsEventRuleTriggerDirectionSelect';
  const choices=await ctx.loc(selector).evaluate(el=>[...el.options].map(o=>({value:o.value,disabled:o.disabled,hidden:o.hidden})));
  ctx.log.directions={choices,attempts:[]};
  const original=await ctx.loc(selector).inputValue();
  for(const value of ['any','forward','reverse']){
    if(value===original)continue;
    if(!choices.some(c=>c.value===value&&!c.disabled&&!c.hidden))continue;
    await ctx.select(selector,value);
    const button='#opsRulesComposerSave',disabled=await ctx.loc(button).isDisabled();
    const before=ctx.log.requests.length;
    const ent={value,at:now(),disabled,before};
    ctx.log.directions.attempts.push(ent);
    await internalRuleForm(ctx,'방향 선택 '+value);
    await capturePanel(ctx,selector,'허용 방향 '+value);
    if(disabled)continue;
    await ctx.click(button);await finishReads(ctx);
    await ctx.snap('저장 응답 뒤 '+value,'#opsRulesStatus');
    ent.requests=ctx.log.requests.slice(before).filter(z=>z.method==='PUT').map(z=>z.n);
    internal(ctx.log,ctx.auditRuntime,'방향 저장 확인 '+value);
    const edit='#opsRulesComposerSave:enabled';
    if(await ctx.loc(edit).isVisible()&&await ctx.loc(edit).isEnabled()){
      await ctx.key(selector+':enabled','Tab');await ctx.see(selector+':enabled');
    }
  }
}

async function editorVisit(ctx,a,env,roleTab){
  const {log,click,see,select,loc,snap,key}=ctx;
  ctx.auditRuntime=env.handle.runtime;
  if(editorMatrix(a.id))return relationshipMatrix(ctx,a,env,roleTab);
  const n=a.id.startsWith('RULE-')?Number(a.id.slice(-3)):0;
  const entry=async()=>{
    await menuVisit(ctx,'/ops/rules');
    await see('#opsRulesRefresh');
    await ctx.response(()=>click('#opsRulesRefresh'),/^\/ops\/api\/rules\/catalog$/);
    await finishReads(ctx);
    await capturePanel(ctx,'[data-testid="ops-rules-page"]','규칙 메뉴의 선택과 화면');
    internal(log,ctx.auditRuntime,'편집 전');
  };
  await segment(ctx,'규칙 화면과 선택 전 원본',entry);
  if(['RULE-104','RULE-111','UI-056','UI-110','UI-036','SAFE-038'].includes(a.id)){
    await editorDraft(ctx,a,roleTab);
  }else if([6,20,24].includes(n)){
    await segment(ctx,'획득한 참조와 삭제 확인',()=>deleteReference(ctx,n));
  }else if(n>=35&&n<=40){
    await segment(ctx,'분석 규칙 선택과 실제 재생',()=>editorReplay(ctx,env,n,a));
  }else if(n===102||a.id==='UI-049'){
    await segment(ctx,'시나리오 검토 링크',async()=>{
      if(!n)await select('#opsScenarioBuilderType','re-entry');
      await click('#opsAddEventRuleBtn');
      if(n===102){
        await click('#opsCreateEventRuleBtn');
        await capturePanel(ctx,'#opsEventRuleIdDisplay','생성 창의 실제 표시');
        await internalRuleForm(ctx,'저장 전 배정 표기');
        await key('#opsRulesComposerClose','Enter');
      }
      const row='[data-ops-rule-action="view-event-template"][data-ops-rule-id="9249"]';
      await click(row);await see('#opsRulesComposerSave:enabled');
      await internalRuleForm(ctx,'기존 구역 조회');
      await key('#opsEventRuleTypeSelect:enabled','Tab');await see('#opsEventRuleTypeSelect:enabled');
      if(n===102){
        await select('#opsEventRuleTypeSelect','wrong-direction');
        await internalRuleForm(ctx,'방향 시나리오');
        await select('#opsEventRuleTypeSelect','re-entry');
      }
      await draftPanel(ctx,'저장된 구역과 수정 전 요약');
      await internalRuleForm(ctx,'저장 기록과 대조');
      await capturePanel(ctx,'#opsRulesReviewLoop','이벤트와 충돌·참조');
      await capturePanel(ctx,'#opsEventRuleReEntryZonesInput','도착 영역');
      await capturePanel(ctx,'#opsRulesReviewEventRecordLink','사건 확인 링크');
      await click('#opsRulesReviewEventRecordLink');
      await ctx.page.waitForURL(u=>u.origin===ctx.base&&u.pathname==='/ops/events');
      await finishReads(ctx);await snap('검토 후 사건 화면','#eventRecordRows');
      await menuVisit(ctx,'/ops/sources');await finishReads(ctx);await snap('운영자 채널 선택','body');
      await ctx.go('/ops/users');await finishReads(ctx);await snap('운영자 사용자 관리 접근','body');
    });
    if(n===102){
      const viewer=await roleTab('viewer','시나리오 읽기 제한');
      await segment(viewer,'시나리오 검토 링크',async()=>{
        for(const route of ['/ops/rules','/ops/users','/ops/sources']){
          await viewer.go(route);await finishReads(viewer);
          await capturePanel(viewer,'body','시청자 권한 확인 '+route);
        }
      });
    }
  }else if(n===25||a.id==='UI-012'){
    await segment(ctx,'직접 편집과 저장 결과',async()=>{
      for(const [kind,type,id] of [['Profile','profile','9101'],['EventRule','event-template','9201'],['VaRule','va','9301']]){
        await click('#opsAdd'+kind+'Btn');
        await click('[data-ops-rule-action="view-'+type+'"][data-ops-rule-id="'+id+'"]');
        await see('#opsRulesComposerSave:enabled');
        await internalRuleForm(ctx,'상세 '+id);
        if(a.id==='UI-012'){
          const initial=ctx.page.viewportSize(),theme=await loc('html').getAttribute('data-theme');
          await restoreDisplay(log,async()=>{
            for(const width of [320,390,760,1180]){
              await geometry(ctx,width,theme,'/ops/rules',false);
              await capturePanel(ctx,'#opsRulesDetailPanel','상세 폭 '+width+' '+id);
            }
          },[['폭 복원 '+id,async()=>{await ctx.page.setViewportSize(initial);assert.deepEqual(ctx.page.viewportSize(),initial);}]]);
        }
        await capturePanel(ctx,'#opsRulesDetailPanel','조회한 상세 '+id);
        await capturePanel(ctx,kind==='VaRule'?'#opsVaRuleTrackingSummary':kind==='Profile'?'#opsProfileClassesSummary':'#opsEventRuleTypeSelect','유형별 표시 '+id);
        await key('#opsRulesComposerClose','Enter');
      }
    });
  }else{
    const link=[66,70,73,74,76,77].includes(n);
    await segment(ctx,'직접 편집과 저장 결과',async()=>{
      if(n===18){
        await rules(ctx,a);await ctx.reload();await see('#opsRulesRefresh');
      }
      const created=n===76?await persistTrigger(ctx):await rules(ctx,a,link,n===18);
      if(link){
        assert(created);
        log.savedTemplate=created;
      }
    });
    if(link&&log.savedTemplate)await segment(ctx,'서식과 도형의 실제 연결',async()=>{
      if([74,77].includes(n)){
        await click('[data-ops-rule-action="view-event-template"][data-ops-rule-id="'+log.savedTemplate+'"]');
        await key('#opsEventRuleTypeSelect:enabled','Tab');
        await see('#opsRulesComposerSave');
        await ctx.attempt('방향 허용과 실제 저장',()=>directionSeries(ctx,n));
        await ctx.reload();await see('#opsRulesRefresh');
      }
      await editorLink(ctx,n,log.savedTemplate);
    });
  }
  if(editorAxes(a.id,'새로고침과 읽기 전용 경계').length)await segment(ctx,'새로고침과 읽기 전용 경계',async()=>{
    await ctx.reload();await finishReads(ctx);
    await capturePanel(ctx,'[data-testid="ops-rules-page"]','화면 재진입');
    internal(log,ctx.auditRuntime,'경계 재조회');
  });
}

async function actorVisit(ctx,a,env,roleTab){
  const {log,snap,loc,see,click,go,response}=ctx;
  const [where,selector,digestKind]=actorPanels[a.id]||[a.route.split('/').at(-1),a.control];
  const route='/ops/'+where;
  const initial=a.route==='/ops'?'[data-testid="ops-home-page"]':selector;
  ctx.auditRuntime=env.handle.runtime;
  const stage=(title,fn)=>segment(ctx,title,fn);
  const navigate=async path=>{
    if(path==='/ops'||path==='/ops/events'||path==='/ops/vlm')await go(path);
    else await menuVisit(ctx,path);
  };
  await stage('지정 운영자 문서와 상태 조회',async()=>{
    await navigate(a.route);
    await finishReads(ctx);
    await capturePanel(ctx,initial,'첫 화면의 지정 영역');
    internal(log,env.handle.runtime,'운영자 초기 조회 완료');
  });
  if(a.id==='UI-019')return stage('좁은 화면의 두 테마와 초점',()=>themes(ctx,a));
  await stage('업무 화면의 재조회와 대상 대조',async()=>{
    if(digestKind||['SAFE-015','SAFE-019','SAFE-020'].includes(a.id))await menuExposure(ctx);
    if(route!==a.route)await navigate(route);
    await finishReads(ctx);
    await capturePanel(ctx,selector,'업무 조회 전');
    const btn={events:'#opsEventsRefresh',dashboard:'#opsDashboardRefresh',sources:'#refresh'}[where];
    if(btn){
      await see(btn);
      const q={events:/^\/ops\/api\/events\/reviews$/,dashboard:/^\/ops\/api\/source-health$/,sources:/^\/ops\/api\/sources$/}[where];
      await ctx.attempt('사용자 새로고침',()=>response(()=>click(btn),q));
    }else await ctx.reload();
    await finishReads(ctx);
    await capturePanel(ctx,selector,'직접 재조회한 업무 영역');
    if(where==='events'){
      const ref={
        'SAFE-050':'event-semantic-event-id','SAFE-062':'operator-outcome-memory-event','SAFE-047':'incident-brief-card',
        'SAFE-065':'incident-action-readiness-event','SAFE-066':'approval-gated-rule-draft-event','SAFE-067':'evidence-intake-field-event',
        'SAFE-068':'runtime-evidence-event','UI-052':'operational-action-pack-event','UI-055':'incident-action-readiness-event'
      }[a.id];
      if(ref)await capturePanel(ctx,'[data-'+ref+'="desk-both"]','지정 사건의 개별 상태');
      await capturePanel(ctx,'#eventRecordRows','사건별 대상 목록');
    }
    internal(log,env.handle.runtime,'운영자 재조회 직후');
  });
  if(a.id==='EVT-058')await stage('사건 원본에 연결된 시간 범위',async()=>{
    await go('/ops/events');
    await finishReads(ctx);
    await response(()=>click('#opsEventsRefresh'),/^\/ops\/api\/events\/reviews$/);
    await capturePanel(ctx,'#opsRuntimeEvidenceWindowRows','사건별 시간 창');
    await capturePanel(ctx,'[data-runtime-evidence-event="desk-both"]','지정 사건의 범위');
    await menuVisit(ctx,'/ops/dashboard');
    await finishReads(ctx);
  });
  if(['SAFE-042','UI-038'].includes(a.id))await stage('비전송 미리보기와 모의 이력',async()=>{
    await see('#alertDeliveryDryRun');
    await ctx.select('#alertDeliveryKind','webhook');
    for(const [name,value]of Object.entries({Id:'local-preview',Label:'미리보기',RetryMax:2,RetryBackoff:750,
        Endpoint:'https://alerts.example.invalid/local-preview'}))await ctx.fill('#alertDelivery'+name,value);
    await capturePanel(ctx,'#alertDeliveryDryRun','사용자 입력 뒤 미리보기 전');
    await response(()=>response(()=>click('#alertDeliveryDryRun'),/^\/ops\/api\/alerts\/deliveries\/dry-run$/,'POST'),
      /^\/ops\/api\/alerts\/deliveries$/);
    await finishReads(ctx);
    await capturePanel(ctx,selector,'미리보기 결과와 이력');
    await capturePanel(ctx,'#alertDeliveryDryRunResult','발송하지 않은 응답 결과');
    await capturePanel(ctx,'[data-testid="ops-alert-delivery-integrations"]','전송 시도 기록');
    internal(log,env.handle.runtime,'비전송 결과');
  });
  if(a.id==='SAFE-024')await stage('외부 동의 전후와 해제',()=>vlm(ctx,a));
  if(a.id==='SAFE-033'||a.id==='SAFE-028')await stage('접힌 진단의 펼침과 닫기',async()=>{
    const toggle=selector+' > summary';
    const start=await loc(selector).evaluate(e=>e.open);
    await restoreDisplay(log,async()=>{
      await click(toggle);await capturePanel(ctx,selector,'진단 상세 전환');
    },[['진단 상세',async()=>{
      if(await loc(selector).evaluate(e=>e.open)!==start)await click(toggle);
      assert.equal(await loc(selector).evaluate(e=>e.open),start);
    }]]);
    await capturePanel(ctx,selector,'진단 접힘 상태 복원');
  });
  if(a.id==='SAFE-054')await probeScope(ctx,a);
  if(a.id==='SAFE-050')await stage('공개용 발급과 시청 영역 비노출',async()=>{
    await ctx.fill('#eventFilter','desk-both');
    await click('[data-open-event="desk-both"]');
    await eventActions(ctx,true);
  });
  const viewer=await roleTab('viewer','해당 기능을 조회할 수 없는 시청자');
  await segment(viewer,'동일 경로의 시청자 거부',async()=>{
    for(const path of [...new Set([a.route,route])]){
      await viewer.go(path);await capturePanel(viewer,'body','거부 문서 '+path);
    }
  });
  await segment(viewer,'허용된 시청 화면의 동일 역할 유지',async()=>{
    await viewer.go('/client/dashboard');
    await capturePanel(viewer,'header.app-chrome','시청자 메뉴');
    await menuExposure(viewer);
    if(digestKind||where==='events'){
      if(digestKind)await capturePanel(viewer,await openViewerSummary(viewer,'/client/dashboard'),'시청 대시보드 요약');
      await viewer.go('/client/events');
      await finishReads(viewer);
      await capturePanel(viewer,digestKind?await openViewerSummary(viewer,'/client/events'):'body','시청자 공개 상태');
    }
    if(digestKind||['SAFE-015','SAFE-019','SAFE-020','SAFE-033','SAFE-028','SAFE-024'].includes(a.id)){
      await viewer.go('/client/dashboard');
      await menuVisit(viewer,'/client/live');
      await capturePanel(viewer,'[data-source-view][aria-selected=true]','시청자 선택 뷰');
      if(digestKind)await capturePanel(viewer,'[data-testid="client-safe-'+digestKind+'-digest"]','실시간 화면 공개 범위');
    }
  });
  await stage('운영자 화면으로 복귀와 원장 대조',async()=>{
    await ctx.reload();
    await capturePanel(ctx,selector,'재접속 후 업무 표시');
    internal(log,env.handle.runtime,'복귀 후 제품 상태');
  });
}

async function scopedVisit(ctx,a,env,roleTab,creds,bootstrap){
  if(editorOnly(ctx.log))return editorVisit(ctx,a,env,roleTab);
  if(actorOnly(ctx.log))return actorVisit(ctx,a,env,roleTab);
  if(relation(ctx.log))return relationshipVisit(ctx,a,env,roleTab);
  if(surfaceOnly(ctx.log))return surfaceVisit(ctx,a,env,roleTab,creds,bootstrap);
  if(a.batch==='user-incidents')return channelEvidence(ctx,a,roleTab);
  if(a.batch==='user-people'){
    ctx.auditRuntime=env.handle.runtime;
    return scopeAccount(ctx,a,roleTab,creds,bootstrap);
  }
  if(a.batch==='user-rules')return ruleEffect(ctx,a,env,roleTab);
  if(a.id==='CLIENT-022')return liveSelection(ctx,a,env);
  assert(['SAFE-054','UI-047'].includes(a.id));
  return probeScope(ctx,a);
}


async function visit(ctx,a,env,newTab,roleTab,creds,bootstrap){
  if(scoped(ctx.log))return scopedVisit(ctx,a,env,roleTab,creds,bootstrap);
  if(ctx.log.observationOnly==='effect-evidence'){
    if(a.batch==='user-cameras'){
      if(['CLIENT-001','CLIENT-005','CLIENT-011','CLIENT-022','SAFE-031'].includes(a.id))return liveSelection(ctx,a,env);
      return digestScreens(ctx,a);
    }
    if(a.batch==='user-rules')return ruleEffect(ctx,a,env,roleTab);
  }
  if(follow(ctx.log.observationOnly))return roleVisit(ctx,a,env,roleTab);
  if(ctx.log.observationOnly==='axis-evidence')return axisVisit(ctx,a,env,roleTab);
  const {go,attempt,snap,loc,click,see,page,mark}=ctx;
  await go(ctx.log.observationOnly==='display-binding'&&a.id==='RULE-104'?'/ops/events':a.route);
  if(a.route==='/ops/recordings')await attempt('최초 조회',()=>loc('#opsRecordingChannelFilter option[value="9001"]').waitFor({state:'attached'}));
  if(await loc('#themeToggleBtn:visible').isVisible()&&await loc('html').getAttribute('data-theme')!==a.theme)await click('#themeToggleBtn:visible');
  await snap('진입',a.control);
  if(ctx.log.observationOnly==='display-binding'){
    if(a.route==='/client/live'){
      await see('#liveAllStop');
      await snap('재생 전');
      await ctx.key('[data-source-view]:visible','Enter');
      try{
        await frames(ctx,'[data-tile="0"] video');
        await snap('수신 중','[data-tile="0"] video');
      }finally{
        await click('#liveAllStop');
      }
      await snap('정지 이후');
      await ctx.reload();await see('#liveAllStop');await snap('같은 사용자 재진입');
    }else if(a.route==='/ops/vlm'){
      // 선택 자체의 효과만 관찰한다. 사용 설정을 바꾸고 되돌릴 때도 저장이나 모델 호출은 하지 않는다.
      await see('[data-vlm-option-id]');
      if(await loc(a.control).evaluate(control=>!!control.closest('#vlm-tech')))await openVlmTechnical(ctx);
      await see(a.control);
      await snap('지정 입력 전',a.control);
      await click(a.control);
      await snap('지정 입력 후',a.control);
      if(a.control==='#opsVlmProfileEnabled'){
        await click(a.control);
        await snap('활성 입력 복원',a.control);
      }
    }else if(a.batch==='user-rules'){
      await visitManualDraft(ctx,a);
    }else if(a.id==='AUTH-006'){
      const admin=await roleTab('admin','설정 후 사용자 목록');
      await admin.go('/ops/users');await admin.see('[data-testid="ops-users-page"]');
      await admin.snap('설정된 관리자');
    }
    return;
  }
  if(ctx.log.observationOnly==='access-window')return;
  if(ctx.log.observationOnly==='control-followup'&&a.id==='VMS-SEARCH')return searchWidths(ctx,env.input);
  if(ctx.log.observationOnly==='control-followup'&&a.id.startsWith('VMS-'))return;
  if(a.id==='SAFE-042'){
    await go('/ops/events');
    // 통합 등록이나 시험 전송 없이 폼의 비전송 미리보기와 그 뒤 자동 조회만 수집한다.
    const host='[data-vms-integrations="alerts"][data-state="ready"]';
    await see(host+' [role="status"]');
    await ctx.select('#alertDeliveryKind','webhook');
    for(const [name,value] of Object.entries({Id:'local-preview',Label:'미리보기',RetryMax:2,RetryBackoff:750,
      Endpoint:'https://alerts.example.invalid/local-preview'}))await ctx.fill('#alertDelivery'+name,value);
    await snap('모의 전 이력','#alertDeliveryDryRun');
    await ctx.response(()=>ctx.response(()=>click('#alertDeliveryDryRun'),/^\/ops\/api\/alerts\/deliveries\/dry-run$/,'POST'),
      /^\/ops\/api\/alerts\/deliveries$/);
    await see(host+' [role="status"]');
    await snap('모의 후 이력','#alertDeliveryPayloadPreview');
    return;
  }
  if(ctx.log.observationOnly==='assignment-scope'){
    await assignmentScope(ctx,roleTab,creds.view);
    return;
  }
  if(ctx.log.observationOnly==='release-target'){
    if(a.route!=='/ops/events')await go('/ops/events');
    await eventActions(ctx,true);
    const peer=await roleTab(a.role==='operator'?'admin':'operator','별도 발급 권한 확인');
    await peer.go('/ops/events');
    await eventActions(peer,true);
    return;
  }
  if(a.batch==='user-rules'&&a.conditions[1].requirement.startsWith('전송 금지:')){
    await attempt('명시된 조회 전용 경로',async()=>{
      const reader=await roleTab(a.role,'변경 전 조회 전용');
      await reader.go(a.route);
      await reader.see('#opsRulesRefresh');
      await reader.click('#opsRulesRefresh');
      await reader.snap('읽기 전용 새로고침',a.control);
      await reader.reload();await reader.see('#opsRulesRefresh');
      await reader.snap('읽기 전용 재진입',a.control);
    });
  }
  if(a.batch==='user-media'){
    if(a.id==='VMS-TIMELINE')await timeline(ctx,env.input);
    else if(a.route==='/ops/search')await recording(ctx,env,a,newTab);
    else{
      const kind={'SRC-002':'rtsp','SRC-003':'http','SRC-004':'whep','SRC-005':'webrtc'}[a.id];
      for(const clip of kind==='whep'?['sample_h264.mp4','sample_h264_video_only.mp4']:['sample_h264.mp4'])
        await attempt(kind+' '+clip,()=>source(ctx,env,kind,clip,roleTab));
    }
  }else if(a.batch==='user-people')await account(ctx,a,roleTab,creds,bootstrap);
  else if(a.route==='/ops/sources')await camera(ctx,a,roleTab);
  else if(a.route==='/client/live')await live(ctx,a);
  else if(a.route==='/ops/events')await incident(ctx,a,roleTab);
  else if(a.route==='/ops/rules')await rules(ctx,a);
  else if(a.route==='/ops/vlm')await vlm(ctx,a);
  else if(a.id==='UI-005'){
    await click('form[action="/logout"] button');
    await page.waitForURL(ctx.base+'/login*',{waitUntil:'domcontentloaded'});
    await snap('로그아웃 직후');
    await go(a.route);
    await snap('같은 탭 보호 주소 재진입');
  }
  else{
    if(a.route==='/ops'){
      const extra=accessRoute(a);
      await go(extra);
      if(a.id==='SAFE-024')return vlm(ctx,a);
    }
    await attempt('표시와 확장',()=>inspectTarget(ctx,a));
    const filter='select:visible:not(:disabled):not(.language-select)';
    const button='button:visible:is([id*="Refresh"],[id*="refresh"]):enabled';
    if(await loc(filter).isVisible()&&await page.locator(filter).first().locator('option').count()>1)
      await ctx.select(filter,{index:1});
    if(await loc(button).isVisible())await click(button);
    if(a.id==='SAFE-050'){
      await go('/ops/events');await eventActions(ctx);
      const admin=await roleTab('admin','관리자 공개용 묶음 확인');
      await admin.go('/ops/events');await eventActions(admin);
    }
    await snap('필터와 새로고침',a.control);
    mark('좁은 화면','320×760');
    await page.setViewportSize({width:320,height:760});
    await snap('너비 경계',a.control);
  }
}
// 관측 전용으로 표시 프레임 시각을 구독한다. 재생·이동·선택은 제품의 사용자 동작에 맡긴다.
async function observeVideo(page){
  await page.addInitScript(()=>{
    const observations=new WeakMap();
    window.__observedVideoFrames=observations;
    document.addEventListener('loadedmetadata',e=>{
      const video=e.target;
      if(!(video instanceof HTMLVideoElement)||!video.requestVideoFrameCallback)return;
      const sample=(_,m)=>{
        observations.set(video,{pts:m.mediaTime,count:m.presentedFrames});
        if(video.isConnected)video.requestVideoFrameCallback(sample);
      };
      video.requestVideoFrameCallback(sample);
    },true);
  });
}
export function userSession(root,mode){
  const {areas,key}=criteria(root,mode);
  const bootstrap={};
  // 보완 묶음에서는 앞선 입력 오류·수정·역할 관측을 다시 소비하지 않는다.
  const subset=read(path.join(root,'approval.json')).supplement;
  let draftInput,referenceInput;
  const setupShots=['display-binding','axis-evidence','role-evidence','effect-evidence'].includes(subset?.observation)&&mode==='user-people'
    ?Object.assign([],{dir:path.join(root,mode),key,scan:subset.observation==='axis-evidence'}):undefined;
  if(setupShots)assert(fs.lstatSync(setupShots.dir).isDirectory());
  const sourceFollowup=!!subset&&mode==='user-media'&&areas.every(a=>a.id.startsWith('SRC-'));
  const privacyFollowup=!!subset&&(mode==='user-dashboard'||mode==='user-access');
  return {
    explicitSession:subset?.observation==='surface-evidence'&&mode==='user-people',
    setup:mode==='user-people'?args=>setupAdmin(bootstrap,args,setupShots):undefined,
    prepareFiles(folder){
      if(subset?.observation==='display-binding'&&mode==='user-rules')draftInput=prepareManualDraft(folder);
      if(segmented(subset?.observation)){
        if(subset.observation==='editor-evidence'){
          referenceInput=prepareEditor(folder);draftInput=prepareManualDraft(folder,true);return;
        }
        if(subset.observation==='actor-evidence'){
          if(['user-access','user-incidents'].includes(mode))draftInput=prepareManualDraft(folder,true);
          return;
        }
        if(subset.observation==='relationship-evidence'){
          referenceInput=prepareReferences(folder,mode!=='user-rules',mode==='user-rules');
          referenceInput.zones=prepareSecondZone(folder);
          return;
        }
        if(mode==='user-rules')referenceInput=prepareReferences(folder,follow(subset.observation));
        const scope=subset.observation==='scope-evidence'&&mode==='user-incidents'?alternateIncident(folder):undefined;
        if(subset.observation==='scope-evidence'&&mode==='user-rules')referenceInput.zones=prepareSecondZone(folder);
        if(subset.observation!=='surface-evidence'&&['user-rules','user-incidents'].includes(mode))draftInput=prepareManualDraft(folder,mode==='user-incidents');
        if(scope)draftInput.scope=scope;
      }
      if(mode==='user-people')for(const id of ['auditauth0280','auditauth0290','auditauth0291'])
        fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,id+'.mp4'),fs.constants.COPYFILE_EXCL);
      for(const a of areas.filter(a=>['CLIENT-002','MEDIA-017','VMS-LIVE'].includes(a.id)))
        for(const i of [0,1])fs.copyFileSync(path.join(folder,'sample_h264.mp4'),path.join(folder,a.id+'-'+i+'.mp4'),fs.constants.COPYFILE_EXCL);
      for(const a of areas.filter(a=>channelWrites.has(a.id))){
        const dest=path.join(folder,a.id+'.mp4');
        fs.copyFileSync(path.join(folder,'sample_h264.mp4'),dest,fs.constants.COPYFILE_EXCL);
      }
    },
    async collect(env){
      const {browser,handle,identity,dir,restrictNetwork,primaryPid}=env;
      const {runtime}=handle,base=runtime.httpBase;
      const journal=path.join(dir,'progress.jsonl');
      fs.writeFileSync(journal,'',{flag:'wx',mode:0o600});
      const secrets=JSON.parse(handle.exactCaseEnv.MEDIA_SERVER_V390_UI_ROLE_SECRETS).roles;
      const creds={view:runtime.auth.defaultViewId};
      for(const role of ['admin','operator','viewer'])creds[role]={username:runtime.auth.usernames[role],password:secrets[role]};
      const records=[],startNs=now(),shared=new Map();
      const invocation=identity.invocation;
      try{
        for(const a of areas){
          const work=[],pages=[],temporary=[];
          const log={id:a.id,invocation,criteria:key,start:now(),keys:a.conditions.map(c=>c.key),role:a.role,viewport:a.viewport,
            actions:[],requests:[],correlations:[],errors:[],pageErrors:[],dialogs:[],screens:[],videos:[],internal:[],downloads:[],
            inputs:[],upstream:[],restore:[],files:[],tabs:[],assets:[],visits:[]};
          if(['actor-evidence','editor-evidence'].includes(subset?.observation)){
            log.observationOnly=subset.observation;
            log.steps=[];
          }
          if(a.batch==='user-people')log.accessPoint=stage=>accessFacts(log,runtime,stage);
          log.progress=(stage,what)=>fs.appendFileSync(journal,JSON.stringify({id:a.id,invocation,stage,at:now(),keys:log.keys,what})+'\n');
          log.progress('시작',{role:a.role,route:a.route});
          log.save=(suffix,data)=>{
            const ref=file(dir,a.id+'-'+log.files.length+'.'+suffix,data);
            log.files.push(ref);return ref;
          };
          async function roleTab(role,title,isolated=false){
            const transient=isolated||role==='anonymous'||a.batch==='user-people'||a.id==='UI-005'||a.id==='CLIENT-005';
            let holder=transient?null:shared.get(role);
            if(!holder){
              const context=await browser.newContext({locale:'ko-KR',viewport:a.viewport,serviceWorkers:'block',acceptDownloads:true});
              holder={context,blocked:await restrictNetwork(context,base),role,loginId:a.id};
              if(transient)temporary.push(holder);
              else shared.set(role,holder);
            }
            const page=await holder.context.newPage();
            pages.push(page);
            page.setDefaultTimeout(mode==='user-media'?5500:1750);
            page.setDefaultNavigationTimeout(7500);
            await page.setViewportSize(a.viewport);
            if(mode==='user-media'||(segmented(subset?.observation)&&role==='viewer'))await observeVideo(page);
            const tab=log.tabs.length+1;
            const item={tab,role,title,loginId:holder.loginId};
            log.tabs.push(item);
            tracePage(page,tab,log,work,terms(a));
            const ctx=notebook(log,page,base);
            ctx.drain=()=>Promise.all(work);
            if(role!=='anonymous'&&!holder.login){
              ctx.mark('로그인',role);
              holder.login=await login(page,base,creds[role].username,creds[role].password);
              holder.landing=new URL(page.url()).pathname;
            }
            item.status=holder.login;item.landing=holder.landing;
            if(actorOnly(log))await stampTab(page,ctx,role,creds[role].username);
            return ctx;
          }
          let fatal;
          const release=async(target,fn)=>{
            const event={target,at:now()};
            try{await fn();event.returned=true;}
            catch(e){event.returned=false;event.error=failure(e);fatal??=e;}
            log.restore.push(event);log.progress('반환',event);
          };
          try{
            if(a.route==='/ops/search'){
              const {ownedSearchOriginal}=await import('./search_detail_browser.mjs');
              const bytes=fs.readFileSync(ownedSearchOriginal(env.input).file);
              assert.equal(digest(bytes),env.input.sha256);
              log.original=log.save('original',bytes);
            }
            if(draftInput)log.draftInput=draftInput;
            if(referenceInput)log.referenceInput=referenceInput;
            internal(log,runtime,'시작');
            const ctx=await roleTab(a.role,'주 화면');
            const privacyOnly=privacyFollowup&&(a.route==='/ops/vlm'||a.id==='SAFE-024');
            // 이전 신청 창의 제한으로 막힌 동작만 별도의 사전 결속된 묶음에서 관찰한다.
            if(['release-target','assignment-scope','control-followup'].includes(subset?.observation))log.observationOnly=subset.observation;
            if(subset?.observation==='access-window'&&a.id.startsWith('VMS-'))log.observationOnly=subset.observation;
            if(['display-binding','axis-evidence','role-evidence','effect-evidence','scope-evidence','surface-evidence','relationship-evidence','actor-evidence','editor-evidence'].includes(subset?.observation)){
              if(segmented(subset.observation))log.steps=[];
              log.observationOnly=subset.observation;
              if(setupShots&&(!setupShots.scan||a.route==='/setup'||a.id==='UI-001')){
                // 하나의 설정 관측을 공유하는 조건은 같은 요청과 원본 지문을 참조한다.
                log.bootstrap={...bootstrap,screens:setupShots.map(({entry,bytes})=>({...entry,shot:log.save('jpg',bytes)}))};
              }
            }else if(sourceFollowup||privacyOnly)log.observationOnly=sourceFollowup?'source-return':'cloud-guard';
            await ctx.attempt('주 조작',()=>visit(ctx,a,env,name=>roleTab(a.role,name),roleTab,creds,bootstrap));
            if(!log.observationOnly&&/^VMS-(TIMELINE|SEARCH|SEARCH-DETAIL|EVIDENCE|SHELL|SCENARIOS|RULES)$/.test(a.id))
              await ctx.attempt('폭과 언어',()=>appearance(ctx,a.id));
            if(['CLIENT-002','MEDIA-017','VMS-LIVE'].includes(a.id))await ctx.attempt('다중 타일',()=>twoViews(roleTab,a));
            if(!log.observationOnly)await ctx.attempt('역할 및 초안',()=>channelExtra(ctx,a,roleTab));
            if(['EVT-024','EVT-048','VMS-OPS-DASHBOARD'].includes(a.id))await ctx.attempt('상태 추세',()=>dashboardRefresh(ctx,a));
            if(follow(log.observationOnly))await ctx.attempt('조작 응답 보존',()=>finishReads(ctx));
            await ctx.attempt('표시 종료',()=>ctx.snap('조작 이후',a.control));
            const revisited=log.observationOnly==='display-binding'&&a.route==='/client/live';
            if(!revisited&&!['/login','/invite/setup','/password/change','/setup'].includes(a.route)){
              await ctx.attempt('다시 열기',async()=>{
                await ctx.reload();
                if(follow(log.observationOnly))await finishReads(ctx);
                await ctx.snap('새로고침',a.control);
              });
            }
            internal(log,runtime,'새로고침 후');
            if(!log.observationOnly||log.observationOnly==='access-window'||log.observationOnly==='control-followup'&&['VMS-SHELL','VMS-BUNDLE'].includes(a.id))await extraVisits(a,ctx,roleTab,creds,bootstrap,env);
          }catch(e){
            log.errors.push({step:'준비 또는 종료',message:failure(e)});
            if(e.cleanup)fatal=e;
          }finally{
            if(follow(log.observationOnly))await Promise.all(work);
            for(const [tab,page] of pages.entries()){
              if(log.tabs[tab])log.tabs[tab].closing??=now();
              await release('탭 '+(tab+1),async()=>{if(!page.isClosed())await page.close();assert(page.isClosed());});
            }
            for(const h of temporary)await release('격리 '+h.role,()=>h.context.close());
            await Promise.all(work);
            if(actorOnly(log))bindIdentity(log);
            log.blocked=[...temporary,...shared.values()].flatMap(h=>h.blocked);
            log.end=now();
            log.observations=a.conditions.map(c=>({key:c.key,definition:digest(JSON.stringify(c)),judge:c.judge,
              actionCount:log.actions.length,screenCount:log.screens.length,requestCount:log.requests.length,
              stages:log.internal.map(x=>x.stage),firstError:log.errors[0],reason:log.errors.length?log.errors.map(e=>e.step):!log.screens.length?['화면 원본 없음']:[],restoration:log.restore.length,
              status:log.screens.length?'판정 대기':'선행 근거 부족'}));
            if(log.steps)for(const o of log.observations){
              o.intervals=log.steps.flatMap((step,i)=>step.axes.includes(o.key.split('/').at(-1))?[i]:[]);
              o.setup=setupInterval(log,o.key.split('/').at(-1));
              o.status=observationStatus(log,o);
              delete o.actionCount;delete o.screenCount;delete o.requestCount;
            }
            if(inviteChecks.has(log))log.inviteCheck=inviteChecks.get(log)(runtime.auth.usersFile,journal);
            const json=JSON.stringify(log);
            for(const s of Object.values(secrets))assert(!json.includes(s),'account secret in user trace');
            const r=file(dir,a.id+'.json',log);
            const record={id:a.id,sha256:r.sha256};
            if(a.id==='RULE-044'&&log.rulePlay)env.sameLine={...log.rulePlay,record};
            records.push(record);log.progress('부분 원본',r);
          }
          if(fatal)throw fatal;
        }
      }finally{
        const closed=await Promise.allSettled([...shared.values()].map(h=>h.context.close()));
        for(const result of closed)if(result.status==='rejected')throw result.reason;
      }
      const batch=file(dir,mode+'.json',{mode,invocation,records,criteria:key,progress:digest(fs.readFileSync(journal))});
      return {...identity,primaryPid,iteration:1,features:{[mode]:{startNs,finishNs:now(),rawSha256:batch.sha256}}};
    }
  };
}

// 수신 페이지가 소유한 연결을 읽기 전용으로 열람한다. 제품의 연결 생성자와 이벤트 처리는 바꾸지 않는다.
async function receiver(page,video){
  const ids=await video.evaluate(v=>v.srcObject?.getTracks().filter(t=>t.readyState==='live').map(t=>({id:t.id,kind:t.kind})));
  if(!ids?.length)return [];
  const session=await page.context().newCDPSession(page);
  try{
    const {result}=await session.send('Runtime.evaluate',{expression:'RTCPeerConnection.prototype'});
    const {objects}=await session.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
    const reply=await session.send('Runtime.callFunctionOn',{objectId:objects.objectId,returnByValue:true,awaitPromise:true,
      arguments:[{value:ids}],functionDeclaration:(async function(ids){
        const result=[];
        for(const peer of this){
          if(!(peer instanceof RTCPeerConnection)||peer.connectionState!=='connected')continue;
          const targets=peer.getTransceivers().filter(t=>t.mid!=null&&t.receiver.track?.readyState==='live'&&
            ids.some(x=>x.kind===t.receiver.track.kind&&x.id===t.receiver.track.id));
          if(!targets.length)continue;
          const stats=await peer.getStats();
          for(const r of stats.values())if(r.type==='inbound-rtp'){
            if(!targets.some(t=>t.mid===r.mid&&t.receiver.track.kind===r.kind&&t.receiver.track.id===r.trackIdentifier))continue;
            const codec=stats.get(r.codecId);
            result.push({id:r.id,ssrc:r.ssrc,kind:r.kind,track:r.trackIdentifier,mid:r.mid,state:peer.connectionState,
              codec:codec?.mimeType,pt:codec?.payloadType,bytes:r.bytesReceived,packets:r.packetsReceived,
              frames:r.framesDecoded,samples:r.totalSamplesReceived,energy:r.totalAudioEnergy,timestamp:r.timestamp});
          }
        }
        return result;
      }).toString()});
    assert(!reply.exceptionDetails);
    return reply.result.value;
  }finally{await session.detach();}
}
async function checkAsset(ctx,selector,i){
  const el=ctx.page.locator(selector).nth(i);
  const details=await el.evaluate(async image=>{
    await image.decode();
    const c=new OffscreenCanvas(image.naturalWidth,image.naturalHeight),d=c.getContext('2d');
    d.drawImage(image,0,0);
    const pix=d.getImageData(0,0,c.width,c.height).data,raw=new Uint8Array(c.width*c.height*3);
    for(let j=0,n=0;j<pix.length;j++)if(j%4!==3)raw[n++]=pix[j];
    const hash=await crypto.subtle.digest('SHA-256',raw);
    return {url:image.src,width:c.width,height:c.height,rgbSha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')};
  });
  ctx.log.assets.push(details);
}
async function eventActions(ctx,bundleOnly=false){
  const {attempt,click,fill,see,snap,loc,select,page,log}=ctx;
  const admin=log.tabs[tabIds.get(page)-1].role==='admin';
  if(!bundleOnly)await attempt('사건 필터',async()=>{
    await fill('#eventFilter','desk-both');
    await click('[data-open-event="desk-both"]');await snap('선택 사건');
  });
  // 사진, 클립과 녹화 원본은 표시 요소와 권한 조건이 다르다. 거부와 재생은 별도로 수집한다.
  for(const sel of bundleOnly?[]:['#eventSnapshot','#eventClip','button[data-recording-kind="original"]']){
    await attempt(sel,async()=>{
      if(sel.startsWith('button')&&!admin&&!await loc(sel).isVisible()){
        await snap('녹화 목록 권한 응답','#eventMessage');
        return;
      }
      if(!await loc(sel).isEnabled()){await snap('열 수 없는 자료',sel);return;}
      if(sel.startsWith('button'))await click(sel);
      else await ctx.response(()=>click(sel),/^\/ops\/api\/events\/media$/,'GET',{
        kind:sel==='#eventSnapshot'?'snapshot':'clip',eventId:'desk-both'
      });
      await see('#eventMessage:is([data-state=ready],[data-state=denied],[data-state=error])');
      await snap(sel,'#eventMessage');
      if(await loc('#eventMessage').getAttribute('data-state')!=='ready')return;
      if(sel==='#eventSnapshot'){
        const img=loc('#eventPreview img');
        await see('#eventPreview img');
        await snap('선택 사건 사진','#eventPreview img');
        log.imageFacts??=[];
        log.imageFacts.push(await img.evaluate(i=>({width:i.naturalWidth,height:i.naturalHeight,complete:i.complete})));
      }else{
        const video='#eventPreview video';
        await see(video);
        if(await loc(video).evaluate(v=>v.paused))await ctx.key(video,'Space');
        await frames(ctx,video);
        await snap('선택 사건 재생',video);
      }
    });
  }
  if(!bundleOnly)await attempt('사진 없는 자료',async()=>{
    await fill('#eventFilter','');
    if(await loc('#eventEvidenceFilter').inputValue()!=='')await select('#eventEvidenceFilter','');
    await click('[data-open-event="desk-missing"]');
    await snap('사건 교체','#eventSnapshot');
  });
  // 같은 이름의 버튼이 두 목록에 있다. 사건을 지정하고 각 목록의 사용자 조작을 따로 기록한다.
  for(const parent of ['#opsOperationalActionPackRows','#eventRecordRows'])await attempt('공개용 묶음 받기 '+parent,async()=>{
    // 다른 사건도 같은 사진을 가리킬 수 있으므로 파일 경로가 아닌 사건 키의 정확한 값을 선택한다.
    const button=parent+' button[data-release-safe-evidence-bundle][data-evidence-bundle*=\'"eventId":"desk-both"\']:visible';
    await see(button);
    const target=loc(button);
    assert.equal(await page.locator(button).count(),1);
    const facts=JSON.parse(await target.getAttribute('data-evidence-bundle'));
    assert.equal(facts.eventId,'desk-both');assert.equal(String(facts.releaseSafe),'1');
    await target.scrollIntoViewIfNeeded();
    await snap('발급 전 '+parent,button.slice(0,-8));
    const download=page.waitForEvent('download',{timeout:7500}).catch(()=>null);
    const issued=await ctx.response(()=>click(button),/^\/lab\/analysis\/events\/evidence\/bundle-token$/,'GET',{eventId:'desk-both',releaseSafe:'1'});
    if(issued.ok()){
      await snap('발급 응답 '+parent);
      if(!await download)throw Error('공개용 다운로드 전달 미관측');
    }
    await snap('발급 후 '+parent);
  });
}
async function reviewPanel(ctx,env){
  const {go,select,click,fill,see,snap,attempt}=ctx;
  await go('/ops/search');
  await select('#opsEvidenceChannel','9001');
  await select('#opsEvidenceKind','A');
  for(const which of ['missing','normal'])await attempt('A 기록 '+which,async()=>{
    await click('[data-package-id="'+env.reviewInput[which].id+'"]');
    await snap('저장 대상 '+which);
    if(which==='missing')return;
    await fill('#opsAReviewQuestion','보존된 표본의 변화');
    await click('#opsAReviewPrepare');
    await see('#opsAReviewConfirm');await snap('실행 전 명세');
    await click('#opsAReviewConfirm');await click('#opsAReviewExecute');
    await see('#opsAReviewResult',8000);await snap('로컬 검토 결과');
    await ctx.reload();await select('#opsEvidenceChannel','9001');await select('#opsEvidenceKind','A');
    await click('[data-package-id="'+env.reviewInput.normal.id+'"]');
    await snap('이력 재접속');
    await fill('#opsAReviewQuestion','사용자 이탈 시점 확인');
    await click('#opsAReviewPrepare');await click('#opsAReviewConfirm');await click('#opsAReviewExecute');
    await ctx.go('/ops/home');await ctx.go('/ops/events');await snap('검토 이탈 후 재접속');
  });
}
async function extraVisits(a,ctx,roleTab,creds,bootstrap,env){
  const {attempt,log}=ctx;
  const visits=[...a.visit];
  if(a.role!=='anonymous'&&!visits.some(v=>v.role==='viewer'&&v.route===a.route))
    visits.push({role:'viewer',route:a.route.startsWith('/client')?'/ops/sources':a.route,control:'거부'});
  const accessOnly=log.observationOnly==='access-window';
  for(const [i,v] of visits.entries()){
    if(log.observationOnly==='control-followup'&&(i>=a.visit.length||a.id==='VMS-SHELL'&&v.role!=='operator'))continue;
    if(accessOnly&&!(a.id==='VMS-AUTH'&&[1,3].includes(i)||a.id==='VMS-USERS'&&i===0))continue;
    const item={index:i,role:v.role,route:v.route,control:v.control};
    log.visits.push(item);
    await attempt('역할 '+i+' '+v.role+v.route,async()=>{
      assert(['viewer','operator','admin','anonymous'].includes(v.role)&&/^\/[a-z/-]+$/.test(v.route));
      const primary=v.role===a.role&&v.route===a.route&&i<a.visit.length;
      // 로그인 오류와 복구를 관찰할 탭은 먼저 로그인하면 폼을 볼 수 없다.
      const loginForm=a.id==='VMS-AUTH'&&v.route==='/login'&&v.role==='viewer';
      const tab=primary?ctx:await roleTab(loginForm?'anonymous':v.role,'역할 전환 '+i);
      item.start=log.actions.length;
      if(!primary)await tab.go(v.route);
      const {loc,click,key,see,go,fill,snap,page}=tab;
      if(v.control==='거부'||v.control.startsWith('GET ')){
        if(v.route.startsWith('/ops/'))await snap('권한 거부',a.control);
      }else if(a.id==='VMS-SHELL'){
        await page.setViewportSize({width:390,height:844});
        const toggle='button.vms-nav-toggle';
        if(await loc(toggle).isVisible()){
          await key(toggle,'Enter');
          await page.keyboard.press('Escape');tab.mark('키보드','Escape');
          item.focus=await page.evaluate(()=>document.activeElement.className);
          await key(toggle,'Enter');
        }
        await see(v.control);
        await key(v.control,'Enter');
        if(v.role==='operator'){
          await page.waitForURL(tab.base+'/ops/search',{waitUntil:'domcontentloaded'});
          await see('#opsSearchSubmit');
          await snap('검색 도착','#opsSearchSubmit');
          await go('/ops/events');
        }
        if(v.role==='admin')await click('.account-menu .account-shortcut');
      }else if(a.id==='VMS-BUNDLE'){
        const link=loc(v.control);
        await link.waitFor({state:'attached'});
        // 특정 요소에 강제로 초점을 주지 않고 실제 키 입력이 도달한 링크를 관찰한다.
        await page.keyboard.press('Tab');tab.mark('키보드','Tab');
        item.link=await link.evaluate(el=>({focused:el===document.activeElement,href:el.getAttribute('href'),
          clip:getComputedStyle(el).clipPath,text:el.innerText}));
        await snap('탭으로 이동',v.control);
        if(!item.link.focused)throw Error('Tab did not focus the entry link');
        await page.keyboard.press('Enter');tab.mark('키보드','Enter');
        item.focus=await page.evaluate(()=>document.activeElement.id);
      }else if(a.id==='VMS-AUTH'){
        if(i===0)item.bootstrap=bootstrap;
        if(i===1){
          assert(loginForm);
          await fill('[name=username]',creds.viewer.username);
          await fill('[name=password]','Wrong#'+crypto.randomUUID());
          const submit='form[action="/login"] button[type=submit], [data-testid="auth-login-form"] button[type=submit]';
          const rejected=await tab.response(()=>click(submit),/^\/login$/,'POST');
          item.rejected=rejected.status();await snap('인증 실패 후');
          if(item.rejected!==401)return;
          await fill('[name=username]',creds.viewer.username);
          await fill('[name=password]',creds.viewer.password);
          const from=log.requests.length;
          const [reply]=await Promise.all([page.waitForResponse(r=>r.url()===ctx.base+'/login'&&
            r.request().method()==='POST'&&r.request().frame()===page.mainFrame()&&!r.request().redirectedFrom()),
            click(submit)]);
          const posts=log.requests.slice(from).filter(q=>q.tab===tabIds.get(page)&&q.method==='POST'&&q.url===ctx.base+'/login');
          assert.deepEqual(posts.map(q=>q.n),[requestIds.get(reply.request())]);
          item.recovered=reply.status();
          if(item.recovered===302)await page.waitForURL(ctx.base+'/client/live');
        }
        if(i>=2&&i<=4)await account(tab,{...v,id:'VMS-AUTH-'+i},roleTab,creds,bootstrap);
        if(i===5)await click(v.control);
      }else if(a.id==='VMS-CLIENT-DASHBOARD'){
        if(v.route==='/client/request-access'){
          const guest=await roleTab('anonymous','접근 신청');
          await account(guest,{...v,id:'VMS-REQUEST',role:'anonymous'},roleTab,creds,bootstrap);
        }else await click(v.control);
      }else if(a.id==='VMS-OPS-DASHBOARD')await click(v.control);
      else if(a.id==='VMS-EVENTS'){
        await eventActions(tab);
        if(v.role==='operator')await restrictedEvent(roleTab);
      }
      else if(a.id==='VMS-LIVE'&&v.role==='admin'){
        for(let n=0;n<2;n++){
          await click('[data-vms-ops-live] [data-source-view]',n);
          const tile=page.locator('[data-vms-ops-live] [aria-current=true] video').first();
          await tile.waitFor();
          item.monitor??=[];
          item.monitor.push(await tile.evaluate(v=>({width:v.videoWidth,frames:v.getVideoPlaybackQuality().totalVideoFrames})));
          await snap('모니터 '+n);
        }
        await click('[data-vms-ops-live] [aria-current=true] [data-action="toggle-playback"]');
      }else if(a.id==='VMS-REVIEW'&&primary)await reviewPanel(tab,env);
      else if(a.id==='VMS-INTEGRATIONS'&&v.role==='operator')await alerts(tab);
      else if(a.id==='VMS-USERS'&&i===0){
        const steps=[['AUTH-038','usersdeny'],['AUTH-037','usersapprove']];
        if(!accessOnly)steps.push(['AUTH-034','usersdirect']);
        for(const [id,accountId] of steps)
          await tab.attempt(accountId,async()=>{
            const guest=id==='AUTH-034'?await roleTab('anonymous','직접 초대'):tab;
            await account(guest,{id,account:accountId,role:v.role,route:guest===tab?'/ops/users':'/invite/setup'},roleTab,creds,bootstrap);
          });
      }else if(a.id==='VMS-SCENARIOS'){
        await scenarioDraft(tab);
      }else if(a.id==='VMS-RULES'){
        for(const id of ['RULE-022','RULE-018','RULE-004'])await attempt(id,async()=>{
          await go('/ops/rules');await rules(tab,{...a,id});
        });
      }else item.primaryEvidence=primary;
      await snap(v.role+' '+v.route,a.control);
      item.end=log.actions.length;
    });
  }
}
