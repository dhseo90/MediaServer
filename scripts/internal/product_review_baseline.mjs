// 파일 용도: 역사 검증 fixture를 독립 결정이 게시된 Git 원본에서 복구한다.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const baselines = {
  policy: ['9f539e78b8c582a21a4cb22e7e022bac6270276c', 'd2812dfbbba2059d1245d47e0fcdeac763881602'],
  product: ['227fcb0c7372d7012bc831da35d5c72f33d28a67', 'be0473f81982426cb12818e243aed80fb0bc723c'],
};

// 승인된 커밋과 전체 Tree를 확인한 읽기 전용 원본에서만 반례를 만든다.
export async function withProductReviewBaseline(repository, which, inspect) {
  const [commit, tree] = baselines[which];
  const env = {...process.env, GIT_NO_REPLACE_OBJECTS: '1'};
  for (const key of execFileSync('git', ['rev-parse', '--local-env-vars'], {cwd: repository, encoding: 'utf8'}).trim().split('\n')) {
    delete env[key];
  }
  const scratch = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'v460-reviewed-'));
  try {
    const git = (...args) => execFileSync('git', ['--no-replace-objects', '-c', 'core.hooksPath=/dev/null', ...args],
      {cwd: scratch, encoding: 'utf8', env});
    git('clone', '--quiet', '--shared', '--no-tags', '--no-checkout', '--', repository, '.');
    git('checkout', '--quiet', '--detach', commit);
    if (git('rev-parse', 'HEAD^{tree}').trim() !== tree) throw new Error('historical review tree differs');
    return await inspect(scratch);
  } finally {
    fs.rmSync(scratch, {recursive: true, force: true});
  }
}
