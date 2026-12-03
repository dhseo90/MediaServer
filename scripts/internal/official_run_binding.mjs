// 파일 용도: 공식 실행의 소유 경로·SDK·준비 레코드를 부모 및 하위 러너에서 대조한다.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const keys = fs.readFileSync(new URL('./official_sdk_child.keys', import.meta.url), 'utf8').trim().split('\n');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const uuid = /^[a-f0-9]{32}$/;
export function sdkIdentity(env = process.env) {
  const values = [...keys, 'MEDIA_SERVER_ONNXRUNTIME_ROOT'].map(key => [key,env[key] || '']);
  return createHash('sha256').update(JSON.stringify(values)).digest('hex');
}

export function invocationRoot(canonical, output) {
  const id = path.basename(path.dirname(output));
  if (!uuid.test(id) || output !== path.join(canonical, 'invocations', id, 'result') || fs.realpathSync(output) !== output) return false;
  const marker = read(path.join(path.dirname(output), 'identity.json'));
  return marker.id === id && marker.output === output &&
    marker.suite === (path.basename(canonical) === 'ui-acceptance-current' ? 'ui' : 'release');
}

export function activeInvocation(repo, output, env = process.env) {
  const id = env.MEDIA_SERVER_OFFICIAL_RUN;
  const root = env.MEDIA_SERVER_OFFICIAL_OUTPUT;
  assert(id && uuid.test(id) && path.isAbsolute(root || '') && fs.realpathSync(root) === root, 'missing official invocation');
  const active = read(path.join(repo,'.media_server.test','official-active.json'));
  const directory = env.MEDIA_SERVER_OFFICIAL_DIRECTORY;
  assert(directory && directory === active.directory && fs.realpathSync(directory) === directory, 'foreign receipt directory');
  execFileSync('python3', ['-IB',fileURLToPath(new URL('./official_run.py',import.meta.url)), 'check-owner',path.join(repo,'.media_server.test'),id],
    {stdio:'pipe',timeout:5000});
  const meta = read(path.join(directory,'identity.json'));
  assert(active.id === id && meta.id === id && meta.output === root &&
    active.suite === meta.suite && (root === output || output.startsWith(root + path.sep)), 'foreign official invocation');
  assert(active.purpose === meta.purpose && (meta.purpose === undefined ||
    (meta.purpose === 'collect-ui' && meta.suite === 'ui')), 'foreign official purpose');
  let existing = output;
  while (!fs.existsSync(existing) && !fs.lstatSync(existing, {throwIfNoEntry:false})) existing = path.dirname(existing);
  assert.equal(fs.realpathSync(existing), existing, 'official output symlink');
  if (process.platform === 'darwin') assert(env.SDKROOT && path.isAbsolute(env.SDKROOT) &&
    fs.existsSync(path.join(env.SDKROOT,'SDKSettings.json')), 'official SDK missing');
  assert.equal(read(path.join(directory,'sdk.json')).digest,sdkIdentity(env),'official SDK identity differs');
  return {id, root, directory, suite:active.suite, purpose:meta.purpose};
}

export function evidenceRoot(canonical, output) {
  return invocationRoot(canonical, output) ? canonical : output;
}

export function registerDirectory(directory) {
  const st = fs.lstatSync(directory);
  assert(st.isDirectory() && st.uid === process.getuid() && !(st.mode & 0o022), 'unsafe acquired directory');
  return {directory, dev:st.dev, ino:st.ino, uid:st.uid, real:fs.realpathSync(directory)};
}

export function ownsDirectory(receipt) {
  if (!receipt) return false;
  const st = fs.lstatSync(receipt.directory, {throwIfNoEntry:false});
  return Boolean(st?.isDirectory() && st.dev === receipt.dev && st.ino === receipt.ino &&
    st.uid === receipt.uid && fs.realpathSync(receipt.directory) === receipt.real);
}

export function delegateOfficial(repo, suite, output, args) {
  const supervisor = fileURLToPath(new URL('./official_run.py',import.meta.url));
  const child = spawnSync('python3',['-IB',supervisor,'delegate',repo,suite,output,...args],{stdio:'inherit'});
  if (child.error) throw child.error;
  process.exit(child.status ?? 1);
}

export function markRuntimeDispatch(invocation) {
  const marker = path.join(invocation.directory, 'runtime-started');
  fs.closeSync(fs.openSync(marker, 'a', 0o600));
}
