// 파일 용도: Chromium 테스트 프로필의 암호화 저장소만 격리한다.
export function isolatedChromeArgs(platform = process.platform) {
  return platform === "darwin" ? ["--use-mock-keychain"] : [];
}

function exited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

function waitExit(child, timeoutMs) {
  if (exited(child)) return Promise.resolve(true);
  return new Promise(resolve => {
    const finish = ok => {
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      resolve(ok);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once("exit", onExit);
  });
}

// 직접 시작한 Chrome의 종료를 확인한 뒤에만 호출자가 프로필을 제거한다.
export async function stopOwnedChrome(chrome, timeoutMs = 5000) {
  if (!chrome.pid || exited(chrome)) return;
  chrome.kill("SIGTERM");
  if (await waitExit(chrome, timeoutMs)) return;
  chrome.kill("SIGKILL");
  if (!await waitExit(chrome, timeoutMs)) throw new Error("owned Chrome cleanup unconfirmed");
}

const cleanupTasks = new Set();
const signalHandlers = new Map();
let interrupted = false;

// 직접 실행한 CDP 브라우저들을 모두 반납한 다음 원래 신호를 전달한다.
export function bindChromeCleanup(cleanup) {
  let pending;
  const close = () => {
    if (!pending) pending = Promise.resolve().then(cleanup).finally(() => {
      cleanupTasks.delete(close);
      if (cleanupTasks.size === 0) {
        for (const [signal, fn] of signalHandlers) process.removeListener(signal, fn);
        signalHandlers.clear();
      }
    });
    return pending;
  };
  cleanupTasks.add(close);
  if (signalHandlers.size === 0) {
    for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
      const onSignal = async () => {
        if (interrupted) return;
        interrupted = true;
        const results = await Promise.allSettled([...cleanupTasks].map(fn => fn()));
        if (results.some(r => r.status === "rejected")) process.stderr.write("Chrome cleanup incomplete\n");
        // 기존 supervisor가 설치한 handler는 원래 신호를 이미 받았다.
        if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
      };
      process.on(signal, onSignal);
      signalHandlers.set(signal, onSignal);
    }
  }
  return close;
}

export function browserEnvironment(source = process.env) {
  const env = { ...source };
  delete env.MEDIA_SERVER_VERIFY_AUTH_TEST_PASSWORD;
  delete env.MEDIA_SERVER_V390_UI_ROLE_SECRETS;
  return env;
}

// 검사 결과와 정리 실패를 모두 보존한다.
export async function finishBrowserCheck(browser, summary) {
  if (!browser) return;
  try {
    await browser.close();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    summary.cleanupError = detail;
    summary.error ??= detail;
    Object.assign(summary, { ok: false, pass: 0, fail: 1 });
  }
}
