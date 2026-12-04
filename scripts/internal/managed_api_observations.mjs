// 파일 용도: 격리 API 검사의 응답과 소유 서버 종료를 안정화 원본 로그에 남긴다.
import {createHash} from 'node:crypto';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';

// 실제 요청 본문, 인증 헤더, URL 인자, 파일명과 자유 형식 문자열은 남기지 않는다.
// 배열 순서와 길이, 판정에 필요한 공개 식별자와 수치는 원래 응답에 결속한다.
export function observeResponse(method, route, status, bytes) {
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS !== '1') return;
  const fields = /^(?:id|sourceId|viewId|profileId|ruleId|vaRuleId|tapId|eventId|schema|eventType|kind|status|role|mode|type|operation|result|tracker|effectiveTracker|reid|direction|evidenceFileDeletePermission)$/;
  function project(value, key = '') {
    if (typeof value === 'boolean') return value;
    if (/password|secret|credential|token|cookie|authorization|sessionId|url|path|content|base64/i.test(key)) return undefined;
    if (Array.isArray(value)) return value.map(item => project(item, key) ?? {omitted:true});
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value)
        .filter(([name]) => /^[A-Za-z][A-Za-z0-9_]{0,64}$/.test(name))
        .map(([name,item]) => [name,project(item,name)]));
    }
    if (typeof value !== 'string') return value;
    if (fields.test(key) && /^[A-Za-z0-9_.-]{1,64}$/.test(value)) return value;
    return undefined;
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { /* 이미지와 일반 텍스트는 길이와 지문만 기록한다. */ }
  console.log(JSON.stringify({method,route:route.split('?')[0].replace(/(\/session\/)[^/]+/g,'$1[omitted]'),status,length:Buffer.byteLength(bytes),
    sha256:createHash('sha256').update(bytes).digest('hex'),observed:project(parsed)}));
}

// 최초 실패를 판독할 수 있도록 출력 두 개를 소유 경로에만 보관한다.
// 종료와 스트림 반환을 모두 확인한 호출자만 성공 경로를 지울 수 있다.
export function captureOwnedOutput(child, dir) {
  if (process.env.MEDIA_SERVER_API_OBSERVATIONS !== '1') return Promise.resolve([]);
  console.log(JSON.stringify({ownedDirectory:dir,pid:child.pid}));
  return Promise.allSettled(['stdout','stderr'].map(name => pipeline(child[name],
    fs.createWriteStream(path.join(dir,name+'.log'),{flags:'wx',mode:0o600}))));
}

export async function finishOwnedApi(child, ports, timeoutMs, output) {
  try {
    await stopOwnedApi(child,ports,timeoutMs);
  } catch (error) {
    console.error('managed API cleanup failed',error);
    throw error;
  }
  for (const item of await output) if (item.status === 'rejected') throw item.reason;
}

// 감독기 정리 성공과 정상 종료를 구분한다. 강제 정리가 필요했던 실행은 실패다.
export async function stopOwnedApi(child, ports, timeoutMs) {
  if (!child) return;
  const running = () => child.exitCode === null && child.signalCode === null;
  const exited = new Promise(resolve => {
    if (running()) child.once('exit',resolve);
    else resolve();
  });
  const wait = async () => {
    const timer = new AbortController();
    try { await Promise.race([exited,delay(timeoutMs,null,{signal:timer.signal})]); }
    finally { timer.abort(); }
  };
  const start = performance.now();
  const requested = running() && child.kill('SIGTERM');
  await wait();
  const elapsedMs = performance.now() - start;
  const forced = running();
  if (forced) {
    child.kill('SIGKILL');
    await wait();
  }
  const outcome = {pid:child.pid,requested,forced,elapsedMs,exitCode:child.exitCode,signal:child.signalCode};
  console.log(JSON.stringify({serverExit:outcome}));
  if (!requested || forced || elapsedMs >= timeoutMs || child.exitCode !== 0 || child.signalCode !== null) {
    throw new Error('managed API server did not exit normally: '+JSON.stringify(outcome));
  }
  for (const port of ports) {
    await new Promise((resolve,reject) => {
      const probe = net.createServer();
      probe.once('error',reject);
      probe.listen(port,'127.0.0.1',() => probe.close(error => error ? reject(error) : resolve()));
    });
  }
  console.log(JSON.stringify({releasedLoopbackPorts:ports}));
}
