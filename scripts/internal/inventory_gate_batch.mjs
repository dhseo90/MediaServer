// 파일 용도: 연속된 Inventory 세 검사를 한 자식에서 실행하고 각 검사 로그와 완료 순서를 보존한다.
import {Console} from "node:console";
import {createHash} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {finished} from "node:stream/promises";
import {fileURLToPath} from "node:url";
import {parseServerDispatches} from "./script_dispatch_parser.mjs";
import {withInventoryBatch} from "./feature_implementation_manifest_lib.mjs";

const gates = [
  ["verify-feature-implementation-evidence", "./verify_feature_implementation_evidence.mjs"],
  ["verify-project-inventory", "./verify_project_feature_test_inventory.mjs"],
  ["verify-feature-inventory-coverage", "./verify_feature_inventory_coverage.mjs"],
];
const root = fileURLToPath(new URL("../../", import.meta.url));
const args = process.argv.splice(2);
const logs = args.length === 1
  ? gates.map(([, file]) => path.join(args[0], path.basename(file, ".mjs") + ".log"))
  : args;
if (logs.length !== gates.length) throw new Error("expected inventory log directory or three fresh log paths");

// IPC 완료 통지는 검사·입력 재대조·로그 닫기가 모두 끝난 뒤에만 보낸다.
// 단독 오프라인 실행도 같은 세 진입점과 종료 상태를 사용한다.
await withInventoryBatch(path.resolve(root), async assertCurrent => {
  const dispatches = parseServerDispatches(fs.readFileSync(path.join(root, "server.sh"), "utf8"));
  for (const [index, [command, file]] of gates.entries()) {
    const started = Date.now();
    const output = fs.createWriteStream(logs[index], {flags:"wx", mode:0o600});
    const closed = finished(output);
    const original = globalThis.console;
    try {
      globalThis.console = new Console(output);
      const targets = dispatches.filter(entry => entry.command === command);
      if (targets.length !== 1 || targets[0].script !== path.basename(file)) {
        throw new Error("inventory dispatch mismatch: " + command);
      }
      fs.accessSync(new URL(file, import.meta.url), fs.constants.X_OK);
      await import(file);
      assertCurrent();
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    } finally {
      globalThis.console = original;
      output.end();
      await closed;
    }
    if (process.exitCode) break;
    // import가 반환하고 그 명령의 로그가 닫힌 사실을 알린다. 프로세스의 종료는 부모가 관측한다.
    process.send?.({index, command, file:path.basename(file), logPath:logs[index], pid:process.pid,
      logSha256:createHash('sha256').update(fs.readFileSync(logs[index])).digest('hex'),
      durationMs:Date.now() - started});
    console.log("verified", file, logs[index]);
  }
});
