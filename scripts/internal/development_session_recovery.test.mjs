// 파일 용도: 게시된 단일 작업을 새 프로세스에서 복구해 예산·중단·실행 소유권의 승계를 검사한다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';

const checker = fileURLToPath(new URL('../../.agents/skills/development-session/scripts/check-published.sh', import.meta.url));
const branch = 'v4.6.0';
const header = '| 작업 ID | 브랜치 | 기준 SHA | 상태 | 통합 잔여 | 집중 잔여 | 실기 잔여 | 실행 소유권 |';
const separator = '| --- | --- | --- | --- | --- | --- | --- | --- |';
const env = {...process.env, GIT_CONFIG_GLOBAL:'/dev/null', GIT_CONFIG_NOSYSTEM:'1',
  GIT_AUTHOR_NAME:'Fixture', GIT_COMMITTER_NAME:'Fixture', GIT_AUTHOR_EMAIL:'fixture@example.invalid', GIT_COMMITTER_EMAIL:'fixture@example.invalid'};

test('게시 도구의 세션 복구', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'media-server-session-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const git = (...args) => execFileSync('git',args,{cwd:root,env,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git('init','-q','-b',branch);
  git('commit','-qm','Fixture base','--allow-empty');
  const base = git('rev-parse','HEAD');
  git('remote','add','origin',root);
  fs.mkdirSync(path.join(root,'docs'));
  fs.appendFileSync(path.join(root,'.git/info/exclude'),'\n.media_server.test/\n');
  const backlog = path.join(root,'docs/development-backlog.md');
  function publish(state='active', bundle=0, focused=0, owner='none', duplicate=false) {
    const row = '| SESSION-1 | '+branch+' | '+base+' | '+state+' | '+bundle+' | '+focused+' | 0 | '+owner+' |';
    fs.writeFileSync(backlog,[header,separator,row,duplicate?row:'','','| CI | SESSION-1 | deferred | next-feature | none |',''].join('\n'));
    git('add','docs');
    git('commit','-qm','Fixture work state','--allow-empty');
    const head = git('rev-parse','HEAD');
    git('update-ref','refs/remotes/origin/'+branch,head);
    git('branch','--set-upstream-to=origin/'+branch);
    return head;
  }
  function recover(head,id='SESSION-1',cwd=root) {
    return spawnSync('sh',[checker,'--resume',id,branch,base,head],{cwd,env,encoding:'utf8'});
  }
  function expect(result, status, pattern) {
    assert.equal(result.status,status,result.stderr);
    assert.match(result.stdout+result.stderr,pattern);
  }
  await t.test('같은 커밋을 두 번 복구해도 소진 예산과 파일이 동일하다',() => {
    const head=publish(), blob=git('hash-object',backlog);
    const first=recover(head), second=recover(head);
    expect(first,0,/bundle=0 focused=0 runtime=0 owner=none action=budget-exhausted/);
    assert.match(first.stdout,/ci=deferred boundary=next-feature run=none dependent-gate=false/);
    assert.equal(first.stdout,second.stdout);
    assert.equal(git('hash-object',backlog),blob);
    assert.equal(git('status','--porcelain'),'');
  });
  await t.test('집중 계획값은 소진 상한으로 판정하지 않고 소유·중단과 잘못된 입력을 구별한다',() => {
    expect(recover(publish('active',0,'plan')),0,/focused=plan runtime=0 owner=none action=consult-approved-scope/);
    expect(recover(publish('stopped',0,'plan')),0,/action=hold/);
    expect(recover(publish('active',0,'plan','run-42')),0,/action=observe-owner/);
    expect(recover(publish('active',0,'unknown')),1,/recovery record differs/);
  });
  await t.test('종료·중단의 미사용 집중 예산은 재시작 근거가 되지 않는다',() => {
    for (const state of ['closed','stopped']) {
      expect(recover(publish(state,0,1)),0,new RegExp('state='+state+' bundle=0 focused=1 runtime=0 owner=none action=hold'));
    }
  });
  await t.test('활성 소유자와 로컬 감독기 표식은 관찰 대상으로 남는다',() => {
    expect(recover(publish('active',1,1,'run-42')),0,/owner=run-42 action=observe-owner/);
    const head=publish('active',1,1);
    const dir=path.join(root,'.media_server.test'), file=path.join(dir,'official-active.json');
    fs.mkdirSync(dir);fs.writeFileSync(file,'fixture owner');
    try {
      expect(recover(head),0,/action=observe-owner/);
      assert.equal(fs.readFileSync(file,'utf8'),'fixture owner');
    } finally { fs.unlinkSync(file);fs.rmdirSync(dir); }
    expect(recover(head),0,/action=consult-approved-scope/);
  });
  await t.test('이전 커밋·종료한 작업 ID·중복 기록·원격 불일치를 거부한다',() => {
    const old=git('rev-parse','HEAD'), head=publish('closed');
    expect(recover(old),1,/missing reviewed commit/);
    expect(recover(head,'P1-4'),1,/current work ID or recovery record differs/);
    expect(recover(publish('closed',0,0,'none',true)),1,/recovery record differs/);
    const current=publish();
    const other=path.join(root,'.git','other.git');
    git('init','-q','--bare',other);
    git('push','-q',other,old+':refs/heads/'+branch);
    git('remote','set-url','origin',other);
    expect(recover(current),1,/live remote differs/);
  });
});
