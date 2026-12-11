// 파일 용도: 격리된 미디어 시험 자식에 공식 도구와 SDK 선택만 전달한다.
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const keys = fs.readFileSync(new URL('./official_sdk_child.keys', import.meta.url), 'utf8').trim().split('\n');
const pkgQuery = fileURLToPath(new URL('../../packaging/native-memory/pkgconfig_path.py', import.meta.url));
const launcher = fileURLToPath(new URL('./official_test_environment.sh', import.meta.url));

export function sdkChildEnvironment(parent = process.env, {inheritPackagePath = false} = {}) {
  const result = {};
  for (const key of keys) {
    if (parent[key]) result[key] = parent[key];
  }
  if (inheritPackagePath && parent.PKG_CONFIG_PATH) result.PKG_CONFIG_PATH = parent.PKG_CONFIG_PATH;
  if (!result.MEDIA_SERVER_NATIVE_MEMORY_PREFIX) return result;

  const requested = result.MEDIA_SERVER_NATIVE_MEMORY_PREFIX;
  if (!path.isAbsolute(requested)) throw Error('Private media SDK must have an absolute path');
  const root = fs.realpathSync(requested);
  if (root === '/' || /[:\r\n]/.test(root)) throw Error('Invalid private media SDK path');
  if (parent.MEDIA_SERVER_ONNXRUNTIME_ROOT && fs.realpathSync(parent.MEDIA_SERVER_ONNXRUNTIME_ROOT) !== root) {
    throw Error('ONNX Runtime and media SDK roots differ');
  }
  result.MEDIA_SERVER_NATIVE_MEMORY_PREFIX = root;
  result.MEDIA_SERVER_ONNXRUNTIME_ROOT = root;
  result.PKG_CONFIG_PATH = execFileSync('python3', ['-I', '-B', pkgQuery, '--search-path', root, result.PKG_CONFIG_PATH || ''], {
    encoding: 'utf8', env: {PATH: parent.PATH || process.env.PATH}, timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'],
  }).replace(/\n$/, '');
  return result;
}

// 직접 실행한 제품·미디어 도구도 같은 scanner와 격리 캐시를 설정한 뒤 exec한다.
export function sdkChildCommand(executable, args, env, product = false) {
  const marker = path.join(path.dirname(launcher), "../../.media_server.test/official-active.json");
  const officialProduct = product && process.platform === "darwin" &&
    (fs.lstatSync(marker, {throwIfNoEntry:false}) || process.env.MEDIA_SERVER_OFFICIAL_RUN);
  return env.MEDIA_SERVER_NATIVE_MEMORY_PREFIX || officialProduct
    ? ['/bin/bash', [launcher, product ? '--private-product-child' : '--private-media-child', executable, ...args]]
    : [executable, args];
}
