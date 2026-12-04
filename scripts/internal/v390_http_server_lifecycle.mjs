// 파일 용도: v3.9 격리 HTTP 검사의 각 서버 종료와 포트 반환을 기록하고 실패 자료를 보존한다.
import fs from "node:fs";
import path from "node:path";
import { createProcessCleanup } from "./recording_process_cleanup.mjs";
import { assertPortClosed, stopServer } from "./verify_v410_recording_ui_contract.mjs";

function record(event) {
  console.log("[lifecycle] " + JSON.stringify(event));
}

async function within(promise, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise(resolve => {
      timer = setTimeout(() => resolve(false), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

export function observeServer(child, workDir) {
  const {pid, verificationPorts: ports} = child;
  const errors = [];
  const log = path.join(workDir, "server-" + pid + ".log");
  const closed = new Promise(resolve => child.once("close", () => resolve(true)));
  child.on("error", error => errors.push(error));
  child.once("exit", (code, signal) => record({phase: "exit", pid, code, signal}));
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("error", error => errors.push(error));
    stream.on("data", chunk => {
      try { fs.appendFileSync(log, chunk, {mode: 0o600}); }
      catch (error) { if (!errors.length) errors.push(error); }
    });
  }
  record({phase: "start", pid, ports});

  async function cleanup(crashStage) {
    if (!pid) {
      await within(closed, 1000);
      throw new AggregateError(errors, "서버 시작 실패");
    }
    const expectedCrash = Boolean(crashStage);
    const alreadyExited = child.exitCode !== null || child.signalCode !== null;
    const crashObserved = expectedCrash && await within(closed, 10000);
    const stopOnce = createProcessCleanup({
      child,
      ports: Object.entries(ports).map(([kind, port]) => ({kind, port})),
      assertPortClosed,
      stopServer: owned => crashObserved ? {forced: false} :
        stopServer(owned, {graceMs: 3000, forceWaitMs: 3000}),
    });
    const result = await stopOnce();
    const streamsClosed = await within(closed, 1000);
    const expectedExit = expectedCrash
      ? crashObserved && result.exitCode === 86 && result.signalCode === null &&
        result.forcedTermination === "not-used" && result.archiveSafe
      : !alreadyExited && result.normalShutdownPass;
    const passed = expectedExit && streamsClosed && errors.length === 0;
    record({phase: "cleanup", ...result, crashStage, alreadyExited, streamsClosed, passed,
      normalShutdownPass: !expectedCrash && passed});
    if (!passed) {
      throw new AggregateError(errors, "서버 종료 확인 실패 " + JSON.stringify({
        pid, crashStage, alreadyExited, streamsClosed, ...result,
      }));
    }
  }

  // 본 검사와 최종 정리가 같은 자식의 최초 판정을 공유한다.
  let pending;
  child.finishVerification = (crashStage = null) => {
    pending ??= cleanup(crashStage);
    return pending;
  };
  return child;
}

export async function finishVerification(workDir, stop, primaryFailure) {
  const errors = primaryFailure ? [primaryFailure] : [];
  try { await stop(); }
  catch (error) { if (!errors.includes(error)) errors.push(error); }
  let status = "retained-for-failure";
  if (!errors.length) {
    try {
      fs.rmSync(workDir, {recursive: true});
      if (fs.existsSync(workDir)) throw new Error("임시 자료 삭제 후 부재 확인 실패");
      status = "removed";
    } catch (error) {
      status = "remove-failed";
      errors.push(error);
    }
  }
  record({phase: "artifacts", status, ...(status === "removed" ? {} : {retainedPath: workDir})});
  if (errors.length) throw new AggregateError(errors, "검사 또는 정리 실패", {cause: errors[0]});
}
