// 파일 용도: 일반 게시, 통합 후보, 보호된 병합 검사와 CI 판정의 경계를 오프라인으로 검증한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {classifyCi,inspectWorkflow,parseWorkflow,verifyMergeChecks} from './ci_checkpoint_policy.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const workflow=name=>parseWorkflow(fs.readFileSync(path.join(root,'.github/workflows',name+'.yml'),'utf8'));
const pre=workflow('preflight'), guard=workflow('licensing-artifact-guardrails'), rc=workflow('rc-release-gate');
const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{cwd:root,encoding:'utf8'}).trim();
const branch='v4.6.0';
const run={id:10,event:'push',head_sha:sha,head_branch:'ci-checkpoint/'+sha+'/'+tree,head_repository:{full_name:'dhseo90/MediaServer'},
  path:'.github/workflows/preflight.yml',status:'completed',conclusion:'success'};
const jobs=[{name:'static-gates',head_sha:sha,run_id:10,conclusion:'success',steps:[{name:'Bind inspected commit and tree',conclusion:'success'}]}];
const state=(mode,record,checks=jobs)=>classifyCi(mode,sha,tree,branch,record,checks);
test('A 일반 브랜치 자동 실행을 제거하고 전체 push 재도입을 검출한다',()=>{
  for(const [name,w] of [['preflight',pre],['licensing-artifact-guardrails',guard],['rc-release-gate',rc]])inspectWorkflow(name+'.yml',w);
  const broken=structuredClone(pre);broken.on.push.branches=['**'];assert.throws(()=>inspectWorkflow('preflight.yml',broken));
});
test('B 문서 게시와 CI 불필요, 이연을 별도로 표시한다',()=>{
  for(const mode of ['unneeded','deferred'])assert.deepEqual(state(mode),{state:mode,gate:false});
});
test('C 실제 workflow의 shell이 입력 SHA·Tree와 checkpoint ref를 대조한다',t=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'media-ci-identity-'));t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const code=pre.jobs['static-gates'].steps[1].run;
  function bind(event,ref,treeInput=tree,shaInput=sha) {
    return spawnSync('bash',['-c',code],{cwd:root,env:{...process.env,GITHUB_SHA:sha,GITHUB_EVENT_NAME:event,GITHUB_REF:ref,
      GITHUB_STEP_SUMMARY:path.join(out,'summary'),APPROVED_SHA:shaInput,APPROVED_TREE:treeInput}}).status;
  }
  const ref='refs/heads/'+run.head_branch;
  assert.equal(bind('push',ref),0);assert.equal(bind('workflow_dispatch','refs/heads/'+branch),0);
  assert.notEqual(bind('push','refs/heads/'+branch),0);assert.notEqual(bind('push',ref+'0'),0);
  assert.notEqual(bind('workflow_dispatch','refs/heads/'+branch,'0'.repeat(40)),0);
  assert.notEqual(bind('workflow_dispatch','refs/heads/'+branch,tree,'0'.repeat(40)),0);
});
test('D/E/G 복구 시 실제 후보·run·job이 같을 때만 의존 gate를 연다',()=>{
  assert.deepEqual(state('required',run),{state:'success',gate:true});
  for(const [record,expected] of [[undefined,'required-unverified'],[{...run,status:'queued'},'running'],
    [{...run,conclusion:'cancelled'},'cancelled-or-superseded'],[{...run,conclusion:'failure'},'failed'],
    [{...run,head_sha:'0'.repeat(40)},'required-unverified'],[{...run,event:'pull_request'},'required-unverified'],
    [{...run,conclusion:'skipped'},'required-unverified']])assert.deepEqual(state('required',record),{state:expected,gate:false});
  assert.equal(state('required',run,[]).gate,false);
});
test('F/H/I 보호 job 이름과 권한, 신뢰 runner, 외부 Action과 업로드 한계를 보존한다',()=>{
  for(const change of [w=>{w.on.pull_request={paths:['docs/**']};},w=>{w.jobs['static-gates'].if='false';},
    w=>{w.jobs['static-gates']['runs-on']='self-hosted';},w=>{w.permissions.contents='write';},
    w=>{w.jobs['static-gates'].steps[0].with['persist-credentials']=true;},w=>{w.jobs['static-gates'].steps[0].uses='actions/checkout@v5';},
    w=>{w.jobs['static-gates'].steps.find(s=>s.uses?.startsWith('actions/upload')).with.path='.';}]){
    const copy=structuredClone(pre);change(copy);assert.throws(()=>inspectWorkflow('preflight.yml',copy));
  }
  const bad=structuredClone(rc);bad.on.pull_request_target=null;assert.throws(()=>inspectWorkflow('rc-release-gate.yml',bad));
  const renamed=structuredClone(guard);renamed.jobs.other=renamed.jobs.guardrails;delete renamed.jobs.guardrails;
  assert.throws(()=>inspectWorkflow('licensing-artifact-guardrails.yml',renamed));
});
test('J 프로젝트 모델·비용·위임 기본값과 사용자 선택을 보존한다',()=>{
  const config=fs.readFileSync(path.join(root,'.codex/config.toml'),'utf8');
  for(const line of ['model = "gpt-6.2-astra"','model_reasoning_effort = "high"','service_tier = "default"',
    'max_concurrent_threads_per_session = 1','max_depth = 1'])assert(config.split('\n').includes(line));
});

test('F 최종 PR 검사는 승인된 부모·검사 Tree·두 필수 job을 요구한다',()=>{
  const base='1'.repeat(40),head='2'.repeat(40),merge='3'.repeat(40);
  const input={pr:{number:1,state:'open',draft:false,base:{ref:'main',repo:{full_name:'dhseo90/MediaServer'},sha:base},head:{sha:head,repo:{full_name:"dhseo90/MediaServer"}},merge_commit_sha:merge},
    inspected:{sha:merge,parents:[{sha:base},{sha:head}],tree:{sha:tree}},liveBase:base,head,base,tree,
    checks:['static-gates','guardrails'].map(name=>({name,app:{id:15368},head_sha:merge,status:'completed',conclusion:'success'}))};
  assert(verifyMergeChecks(input).matchesApproval);
  for(const change of [i=>i.pr.head.repo.full_name="fork/MediaServer",i=>i.checks.pop(),i=>i.checks[0].head_sha=head,i=>i.checks[1].conclusion='skipped',
    i=>i.checks[0].app.id=0,i=>i.inspected.tree.sha=head,i=>i.liveBase=merge]){
    const copy=structuredClone(input);change(copy);assert.throws(()=>verifyMergeChecks(copy));
  }
});

test('RC trusted runner allocation and official archive precondition', () => {
  for (const mutate of [w => w.jobs['rc-release-gate']['runs-on']='self-hosted-macos-va',
    w => w.on.workflow_dispatch.inputs.runner_label.options.push('other')]) {
    const copy=structuredClone(rc);
    mutate(copy);
    assert.throws(() => inspectWorkflow('rc-release-gate.yml',copy));
  }
  const validate=rc.jobs['rc-release-gate'].steps[0].run;
  const env={...process.env,RC_SERVER_LONGRUN:'true',RC_VA_LONGRUN:'false',RC_REQUIRE_ASSETS:'true',
    RC_ARTIFACT_RETENTION_DAYS:'30',RC_RUNNER:'macos-latest',RC_ARCHIVE_REQUEST:'none'};
  assert.notEqual(spawnSync('bash',['-c',validate],{env}).status,0);
  assert.notEqual(spawnSync('bash',['-c',validate],{env:{...env,RC_ARCHIVE_REQUEST:'configured'}}).status,0);
});
test('Preflight uploads and summarizes outcome projections only', () => {
  inspectWorkflow('preflight.yml',pre);
  const steps=pre.jobs['static-gates'].steps;
  for (const id of ['closeout','visual','maintenance']) {
    const step=steps.find(s=>s.name==='Project public '+id+' outcome');
    assert.equal(step.env.RESULT,'${{ steps.'+id+'.outcome }}');
    assert(step.run.includes('success|failure|skipped|cancelled'));
    assert(!step.run.includes('cat '));
  }
  assert(steps.filter(s=>s.name.startsWith('Publish ')).every(s=>!s.run.includes('cat artifacts/')));
});

test('Unbound closeout cannot produce commands to merge, tag, reset or delete',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'media-ci-closeout-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const output=path.join(dir,'report.json');
  for (const name of ['main','<detached>','v4.6.0']) {
    const result=spawnSync(process.execPath,['scripts/internal/verify_release_closeout_helper.mjs','--dry-run','--json-report',output],
      {cwd:root,env:{...process.env,MEDIA_SERVER_RELEASE_BRANCH:name},encoding:'utf8'});
    assert.equal(result.status,0,result.stdout);
    const gate=JSON.parse(fs.readFileSync(output)).oneShotCloseoutGate;
    assert(gate.steps.filter(s=>s.mutatesRepository).every(s=>s.command.startsWith('NOT_RUN')));
  }
});
