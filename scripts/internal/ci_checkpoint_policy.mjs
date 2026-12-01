// 파일 용도: 실제 workflow 정의와 게시된 기능 CI 후보·원격 결과의 결속을 확인한다.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const pins = {
  'actions/checkout':'fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09',
  'actions/upload-artifact':'b7c566a772e6b6bfb58ed0dc250532a479d7789f',
};
const selfHostedGate = "github.event_name == 'workflow_dispatch' && (inputs.runner_label != 'self-hosted-macos-va' || (github.ref == 'refs/heads/main' && github.ref_protected))";
export function parseWorkflow(text) {
  // 호스트와 GitHub Ubuntu에 포함된 Psych로 YAML을 판독한다. YAML 1.1의 on 키를 정규화한다.
  const ruby = 'require "yaml"; require "json"; s=STDIN.read; d=YAML.safe_load(s); d["on"]=d.delete(true) if d.key?(true); puts JSON.generate(d)';
  return JSON.parse(execFileSync('ruby',['-e',ruby],{input:text,encoding:'utf8'}));
}
export function inspectWorkflow(name, wf) {
  const pre=name==='preflight.yml', guard=name==='licensing-artifact-guardrails.yml', rc=name==='rc-release-gate.yml';
  assert(pre || guard || rc,'unreviewed workflow');
  const events=wf.on;
  const allowed=rc?['workflow_dispatch']:['merge_group','pull_request','push',...(pre?['workflow_dispatch']:[])];
  assert.deepEqual(Object.keys(events).sort(),allowed.sort(),'workflow events differ');
  assert.deepEqual(wf.permissions,{contents:'read'},'only contents: read is allowed; write permission or additional scopes rejected');
  assert(!wf.concurrency,'independent checkpoints may not cancel each other');
  if (!rc) {
    assert.deepEqual(events.push,{branches:pre?['main','ci-checkpoint/**']:['main']});
    assert.equal(events.pull_request,null); assert.equal(events.merge_group,null);
  }
  const check=pre?'static-gates':guard?'guardrails':'rc-release-gate';
  assert.deepEqual(Object.keys(wf.jobs),[check]);
  const job=wf.jobs[check];
  assert(!job.permissions && !job.concurrency && !job.uses,'unexpected job authority');
  if (rc) {
    assert.equal(job.if,selfHostedGate);
    assert.equal(job['runs-on'], "${{ inputs.runner_label == 'self-hosted-macos-va' && 'self-hosted-macos-va' || 'macos-latest' }}");
    const runner = events.workflow_dispatch.inputs.runner_label;
    assert.equal(runner.type, 'choice');
    assert.equal(runner.required, true);
    assert.equal(runner.default, 'macos-latest');
    assert.deepEqual(runner.options, ['macos-latest','self-hosted-macos-va']);
  }
  else {assert.equal(job['runs-on'],'ubuntu-latest');assert(!job.if,'required job may not be skipped');}
  let checkouts=0, uploads=0;
  for (const step of job.steps) {
    if (!step.uses) continue;
    const [action,sha]=step.uses.split('@');
    assert(Object.hasOwn(pins,action) && step.uses===action+'@'+pins[action],'unverified external action');
    if (action==='actions/checkout') {
      assert.deepEqual(step.with,{'persist-credentials':false});checkouts++;
    } else {
      const settings=step.with;
      assert(settings['retention-days'] && !settings['include-hidden-files'],'artifact retention or visibility');
      if (rc || guard) assert.equal(settings.path,rc?'${{ runner.temp }}/rc-outcomes.txt':'${{ runner.temp }}/guardrail-outcomes.txt');
      else {
        const paths = {
          'media-server-release-closeout-helper-dry-run':['${{ runner.temp }}/closeout-outcomes.txt'],
          'media-server-ui-visual-maintenance-dry-run':['${{ runner.temp }}/maintenance-outcomes.txt'],
          'media-server-ui-visual-baseline-diff':['${{ runner.temp }}/visual-outcomes.txt'],
        };
        assert.deepEqual(settings.path.trim().split('\n'),paths[settings.name]);
        assert(step.if.includes('failure()') && step.if.includes('release-evidence') && settings['retention-days']===14);
      }
      uploads++;
    }
  }
  assert.equal(checkouts,1);assert.equal(uploads,pre?3:1);
  if (pre) {
    for (const key of ['candidate_sha','candidate_tree']) assert.equal(events.workflow_dispatch.inputs[key].required,true);
    const binding=job.steps.find(s=>s.name==='Bind inspected commit and tree');
    assert(binding && job.steps.indexOf(binding)===1 && binding.run.includes('"$sha" == "$GITHUB_SHA"') &&
      binding.run.includes('"$APPROVED_TREE" == "$tree"') && binding.run.includes('refs/heads/ci-checkpoint/$sha/$tree'));
  }
}

// 기록된 필요성과 원격 run 사실을 분리한다. 동일 후보의 성공 job만 의존 gate를 연다.
export function classifyCi(mode, candidate, tree, branch, run, jobs=[]) {
  const open=(state,gate=false)=>({state,gate});
  if (mode==='unneeded' || mode==='deferred') return open(mode);
  assert.equal(mode,'required');
  if (!run) return open('required-unverified');
  const checkpoint='ci-checkpoint/'+candidate+'/'+tree;
  if (run.head_sha!==candidate || run.head_repository?.full_name!=='dhseo90/MediaServer' ||
      run.path!=='.github/workflows/preflight.yml' ||
      !(run.event==='workflow_dispatch' && run.head_branch===branch || run.event==='push' && run.head_branch===checkpoint)) return open('required-unverified');
  if (['queued','in_progress','requested','waiting','pending'].includes(run.status)) return open('running');
  if (run.status!=='completed') return open('required-unverified');
  if (run.conclusion==='cancelled' || run.conclusion==='stale') return open('cancelled-or-superseded');
  if (['failure','timed_out','action_required','startup_failure'].includes(run.conclusion)) return open('failed');
  const matches=jobs.filter(j=>j.name==='static-gates' && j.head_sha===candidate && j.run_id===run.id);
  if (run.conclusion==='success' && matches.length===1 && matches[0].conclusion==='success' &&
      matches[0].steps?.some(s=>s.name==='Bind inspected commit and tree' && s.conclusion==='success')) return open('success',true);
  return open('required-unverified');
}

// 최종 PR은 검사 merge SHA의 두 부모, Tree 및 GitHub Actions의 필수 job을 대조한다.
export function verifyMergeChecks({pr, inspected, liveBase, head, base, tree, checks}) {
  assert([head,base,tree,inspected.sha].every(v=>/^[a-f0-9]{40}$/.test(v)),'incomplete merge identity');
  assert(pr.state==='open' && !pr.draft && pr.base.repo.full_name==='dhseo90/MediaServer' && pr.base.ref==='main' &&
    pr.head.repo?.full_name==='dhseo90/MediaServer' && pr.head.sha===head && pr.base.sha===base && liveBase===base && pr.merge_commit_sha===inspected.sha,'PR candidate differs');
  assert.deepEqual(inspected.parents.map(p=>p.sha),[base,head]);assert.equal(inspected.tree.sha,tree);
  for (const name of ['static-gates','guardrails']) {
    const rows=checks.filter(c=>c.name===name && c.app?.id===15368 && c.head_sha===inspected.sha);
    assert(rows.length===1 && rows[0].status==='completed' && rows[0].conclusion==='success','required check unavailable: '+name);
  }
  return {pr:pr.number,head,base,merge:inspected.sha,tree,matchesApproval:true,draft:false};
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [task,branch,sha]=process.argv.slice(2);
  const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
  const tree=git('rev-parse',sha+'^{tree}');
  const rows=git('show',sha+':docs/development-backlog.md').split('\n').filter(l=>l.startsWith('| CI |')).map(l=>l.split('|').map(s=>s.trim())).filter(r=>r[2]===task);
  if (rows.length===0) {console.log('CI policy record unavailable for this historical work');}
  else {
    assert.equal(rows.length,1);
    const [, , ,mode,boundary,runId]=rows[0];
    assert(boundary && (runId==='lookup' || runId==='none' || /^\d+$/.test(runId)));
    let run,jobs=[];
    if (mode==='required') {
      const api=endpoint=>JSON.parse(execFileSync('gh',['api','repos/dhseo90/MediaServer/'+endpoint],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
      try {
        if (/^\d+$/.test(runId)) run=api('actions/runs/'+runId);
        else {
          const list=api('actions/workflows/preflight.yml/runs?head_sha='+sha+'&per_page=100').workflow_runs;
          const eligible=list.filter(r=>r.event==='workflow_dispatch' && r.head_branch===branch ||
            r.event==='push' && r.head_branch==='ci-checkpoint/'+sha+'/'+tree);
          if (eligible.length===1) run=eligible[0];
        }
        if (run?.conclusion==='success') jobs=api('actions/runs/'+run.id+'/attempts/'+run.run_attempt+'/jobs').jobs;
      } catch { jobs=[]; }
    }
    const result=classifyCi(mode,sha,tree,branch,run,jobs);
    console.log('ci='+result.state+' boundary='+boundary+' run='+(run?.id || 'none')+' dependent-gate='+result.gate);
  }
}
