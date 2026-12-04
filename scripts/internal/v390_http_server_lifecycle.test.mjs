// 파일 용도: 제품 없이 각 종료 판정과 실패 자료 보존을 실제 자식과 격리 포트로 확인한다.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {observeServer, finishVerification} from "./v390_http_server_lifecycle.mjs";

async function port(t) {
  const server = net.createServer(socket => socket.end());
  t.after(() => server.listening && server.close());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

function directory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "http-lifecycle-"));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
}

for (const [name, mode, crash, pass] of [
  ["normal", "0", false, true],
  ["nonzero", "23", false, false],
  ["forced", "ignore", false, false],
  ["early clean exit", "early", false, false],
  ["expected crash", "86", true, true],
  ["unexpected crash", "86", false, false],
  ["wrong crash code", "23", true, false],
  ["port retained", "0", false, false],
]) test(name, {timeout: 15000}, async t => {
  const dir = directory(t);
  const http = await port(t), rtsp = await port(t);
  const ports = {http: http.address().port, rtsp: rtsp.address().port};
  if (name !== "port retained") http.close();
  rtsp.close();
  const child = spawn(process.execPath, ["-e", `
    const mode = process.argv[1];
    process.on("SIGTERM", () => { if (mode !== "ignore") process.exit(Number(mode)); });
    process.stdin.once("data", () => process.exit(mode === "early" ? 0 : Number(mode)));
    console.log("ready");
  `, mode]);
  t.after(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  });
  child.verificationPorts = ports;
  observeServer(child, dir);
  await once(child.stdout, "data");
  if (crash || mode === "early") {
    const exited = once(child, "exit");
    child.stdin.end("exit");
    await exited;
  }
  const first = child.finishVerification(crash ? "injected" : null);
  assert.equal(child.finishVerification(), first);
  if (pass) await first;
  else await assert.rejects(first, /서버 종료 확인 실패/);
  assert.match(fs.readFileSync(path.join(dir, "server-" + child.pid + ".log"), "utf8"), /ready/);
  if (mode === "ignore") assert.equal(child.signalCode, "SIGKILL");
});

test("retain both errors in order and remove only on success", async t => {
  const dir = directory(t);
  const primary = Error("first"), cleanup = Error("second");
  await assert.rejects(finishVerification(dir, async () => { throw cleanup; }, primary), error => {
    assert.equal(error.cause, primary);
    assert.deepEqual(error.errors, [primary, cleanup]);
    return true;
  });
  assert.ok(fs.existsSync(dir));
  await finishVerification(dir, async () => {}, null);
  assert.ok(!fs.existsSync(dir));
});

test("failed spawn preserves the original error without signaling", async t => {
  const dir = directory(t);
  const child = observeServer(spawn(path.join(dir, "missing")), dir);
  await assert.rejects(child.finishVerification(), error => error.errors[0]?.code === "ENOENT");
});
