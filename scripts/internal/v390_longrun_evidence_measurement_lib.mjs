// 파일 용도: REVIEW4-61 longrun duration, iteration, 120분 판정, cleanup raw evidence를 독립 검증한다.

import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";

// 통합 smoke와 회차별 동일 세션의 생성·대조군·회수를 한 곳에서 확인한다.
export function assertOwnedSession(row, owners) {
  const sha = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  const phases = ["create","before","invalid","invalidWhep","invalidWhip","after","delete","absent"];
  assert(sha(row.ownerSha256) && !owners.has(row.ownerSha256) && sha(row.offerSha256) &&
    Array.isArray(row.errors) && row.errors.length === 0 && Array.isArray(row.steps) &&
    row.steps.length === phases.length, "invalid codec owner");
  owners.add(row.ownerSha256);
  for (const [index,phase] of phases.entries()) {
    const step = row.steps[index];
    const missing = phase.startsWith("invalid") || phase === "absent";
    const message = phase === "invalidWhip" ? "unknown source session" : "unknown session";
    assert(step.phase === phase && step.status === (missing ? 404 : 200) && sha(step.bodySha256) &&
      (!missing || step.bodySha256 === createHash("sha256").update(message).digest("hex")) &&
      (!["before","after"].includes(phase) || Number.isSafeInteger(step.candidateCount) && step.candidateCount >= 0),
      "invalid codec lifecycle");
  }
}

// 큰 힙 그래프와 서버 로그는 한 번에 메모리에 올리지 않는다.
function storageDigest(root, name) {
  assert(/^[\w.-]+$/.test(name) && ![".", ".."].includes(name), "invalid storage filename");
  const file = path.join(root, name);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    assert(stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid(), "foreign storage artifact");
    const hash = createHash("sha256");
    const buffer = Buffer.allocUnsafe(65536);
    let size;
    while ((size = fs.readSync(fd, buffer)) > 0) hash.update(buffer.subarray(0, size));
    const after = fs.lstatSync(file);
    assert(after.dev === stat.dev && after.ino === stat.ino && after.ctimeMs === stat.ctimeMs, "changed storage artifact");
    return hash.digest("hex");
  } finally {
    fs.closeSync(fd);
  }
}

// 감독기가 봉인한 요약과 같은 실행 디렉터리의 원본을 최종 캠페인에서 한 번 대조한다.
export function verifyStorageEvidence(root, evidence) {
  assert.equal(fs.realpathSync(root), root);
  assert(evidence?.stored > 0 && evidence.generations?.length === 2 && evidence.recoveryFixtures > 0,
    "missing longrun storage qualification");
  for (const name of ["trace","events.jsonl","product-256.log","product-2.log","idle-1.json","final.json",
    "storage-256.json","storage-2.json","post-256.json","post-2.json"]) {
    assert(Object.hasOwn(evidence.hashes, name), "missing storage evidence " + name);
  }
  assert(Number.isSafeInteger(evidence.cycles) && evidence.cycles > 0, "missing observation cycles");
  for (const name of observationFiles(evidence.cycles, evidence.detailed, evidence.platform)) {
    assert(Object.hasOwn(evidence.hashes, name), "missing observation " + name);
  }
  assert.deepEqual(fs.readdirSync(root).sort(), Object.keys(evidence.hashes).sort());
  for (const [name, hash] of Object.entries(evidence.hashes)) {
    assert.equal(storageDigest(root, name), hash, "changed storage evidence " + name);
  }
}

// 종료한 두 서버의 원본을 순서대로 읽는다. 마지막 줄 잘림과 회복 시험 외 손상도 실패다.
async function readStorageLines(root, name, hashes, visit) {
  const file = path.join(root, name);
  const stat = fs.lstatSync(file);
  assert(stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid(), "foreign storage input");
  const hash = createHash("sha256");
  let tail = Buffer.alloc(0);
  const decoder = new TextDecoder("utf-8", {fatal:true});
  for await (const chunk of fs.createReadStream(file, {flags:fs.constants.O_NOFOLLOW | fs.constants.O_RDONLY})) {
    hash.update(chunk);
    const data = Buffer.concat([tail, chunk]);
    let start = 0;
    for (let end = data.indexOf(10); end !== -1; end = data.indexOf(10, start)) {
      visit(decoder.decode(data.subarray(start, end)));
      start = end + 1;
    }
    tail = data.subarray(start);
    assert(tail.length < 8 * 1024 * 1024, "oversized storage line");
  }
  assert.equal(tail.length, 0, "partial storage line");
  const after = fs.lstatSync(file);
  assert(after.dev === stat.dev && after.ino === stat.ino && after.ctimeMs === stat.ctimeMs, "storage input changed");
  hashes[name] = hash.digest("hex");
}

// 복구 응답과 관측 자료는 소유한 일반 파일만 읽고 읽은 바이트를 그대로 결속한다.
function readOwned(root, name, hashes) {
  const fd = fs.openSync(path.join(root,name), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    assert(stat.isFile() && stat.nlink === 1 && stat.uid === process.getuid(), "foreign observation");
    const data = fs.readFileSync(fd);
    assert.equal(fs.fstatSync(fd).ctimeMs, stat.ctimeMs);
    hashes[name] = createHash("sha256").update(data).digest("hex");
    return data;
  } finally { fs.closeSync(fd); }
}

// 메모리 그래프는 관측한 플랫폼에서 요구한다. 소비자가 실행되는 OS와 구분한다.
function observationFiles(cycles, detailed, platform) {
  const labels = Array.from({length:cycles}, (_, i) => "idle-" + (i+1)).concat("final");
  assert(["darwin","linux"].includes(platform) && detailed.includes("idle-1") && detailed.includes("final"));
  assert(detailed.every(label => labels.includes(label)));
  const files = labels.map(label => label+".json");
  if (platform === "darwin") {
    for (const label of detailed) {
      for (const ext of ["fd","threads","vm","heap","live","graph","memgraph"]) files.push(label+"."+ext);
    }
  }
  return files;
}

// 접수·처리·저장·파일의 일대일 대응을 확인한다. POST 전송 ID는 별도 생성된다.
export async function reconcileStorage(root, requiredCases) {
  const hashes = {};
  const accepted = [];
  const seen = new Set();
  const generations = [];
  let sequence = 0, start = 0, stored = 0, dequeued = 0, stopping = false, peakQueue = 0;
  let preparing, ready, publishing, published, pipelined;
  await readStorageLines(root, "trace", hashes, line => {
    assert(line.startsWith("[event-storage] "), "invalid storage trace");
    const row = JSON.parse(line.slice("[event-storage] ".length));
    assert.equal(row.sequence, ++sequence, "missing storage trace");
    for (const key of ["failed","dropped","mediaFailures","fileFailures"]) assert.equal(row[key], 0, key);
    if (sequence === 1) pipelined = Object.hasOwn(row, "inFlight");
    assert.equal(Object.hasOwn(row, "inFlight"), pipelined, "mixed storage trace formats");
    switch (row.edge) {
      case "accepted":
        assert(!stopping && /^evt_\d+_\d+$/.test(row.id) && !seen.has(row.id), "invalid or repeated acceptance");
        seen.add(row.id);
        accepted.push(row.id);
        break;
      case "dequeue":
        assert(!preparing && !ready && row.id === accepted[dequeued++] && (pipelined || !publishing),
          "storage dequeue order");
        if (pipelined) preparing = row.id;
        else publishing = row.id;
        break;
      case "prepared":
        assert(pipelined && preparing && row.id === preparing && !ready, "storage preparation order");
        ready = preparing;
        preparing = undefined;
        break;
      case "publish":
        assert(pipelined && ready && row.id === ready && !publishing && row.id === accepted[stored],
          "storage publication order");
        publishing = ready;
        ready = undefined;
        break;
      case "published":
        assert(pipelined && publishing && !published && row.id === publishing, "unexpected storage publication");
        published = true;
        break;
      case "stored":
        assert(publishing && row.id === publishing && row.id === accepted[stored] && (!pipelined || published), "storage completion order");
        stored++;
        publishing = undefined;
        published = false;
        break;
      case "stop":
        assert(!stopping, "duplicate storage stop");
        stopping = true;
        break;
      case "returned":
        assert(stopping && !preparing && !ready && !publishing && stored === accepted.length && stored > start, "incomplete storage return");
        break;
      default: throw Error("unexpected storage edge " + row.edge);
    }
    assert.equal(row.stopping, stopping);
    assert.equal(row.accepted, accepted.length - start);
    assert.equal(row.stored, stored - start);
    assert.equal(row.queue, accepted.length - dequeued);
    if (pipelined) {
      assert.equal(row.preparing, Number(Boolean(preparing)));
      assert.equal(row.ready, Number(Boolean(ready)));
      assert.equal(row.publishing, Number(Boolean(publishing)));
      assert.equal(row.inFlight, dequeued - stored);
    }
    peakQueue = Math.max(peakQueue, row.queue);
    if (row.edge === "returned") {
      generations.push({stored:stored-start, peakQueue});
      start = stored;
      sequence = peakQueue = 0;
      stopping = false;
    }
  });
  assert(generations.length === 2 && sequence === 0, "missing storage generation return");

  const remaining = new Set(requiredCases);
  assert(remaining.size && remaining.size === requiredCases.length, "invalid recovery plan");
  const fixtures = new Set();
  let index = 0;
  let suffix = [];
  await readStorageLines(root, "events.jsonl", hashes, line => {
    if (suffix.length) {
      assert.equal(line, suffix.shift(), "changed recovery fixture");
      return;
    }
    const record = JSON.parse(line);
    assert.equal(record.schema, "media-server.va.event-record.v1");
    const id = record.eventId;
    if (/^event-storage-recovery-evtpost-\d+-\d+$/.test(id)) {
      assert(!fixtures.has(id) && record.eventType === "verify-recovery", "unexpected recovery record");
      fixtures.add(id);
      const records = JSON.parse(readOwned(root,id+".records.json",hashes));
      const status = JSON.parse(readOwned(root,id+".status.json",hashes));
      assert(records.records.some(row => row.eventId === id) && status.lastRecoveryStatus === "recovered",
        "recovery result missing");
      for (const observed of [records,status]) {
        assert.equal(observed.skippedCorruptLines, 2 * fixtures.size, "unexpected corrupt line count");
        assert.equal(observed.partialLineCount, 1, "unexpected partial line count");
      }
      const payload = readOwned(root,id,hashes);
      const name = readOwned(root,id+".case",hashes).toString("utf8");
      if (name.startsWith("soak-")) assert(remaining.delete(name), "unexpected recovery case");
      suffix = ['{"schema":"media-server.va.event-record.v1","eventId":"corrupt",broken}',
                '{"schema":"media-server.va.event-record.v1","eventId":"partial"'];
      assert(payload.equals(Buffer.from([line, ...suffix].join("\n"))), "recovery bytes differ");
      return;
    }
    assert(index < stored && id === accepted[index], "missing, reordered or foreign stored event");
    index++;
  });
  assert(!suffix.length && !remaining.size && index === stored, "incomplete storage or recovery evidence");
  assert.equal(fs.readdirSync(root).filter(name => /^event-storage-recovery-/.test(name)).length,
    4 * fixtures.size, "unmatched recovery input");
  const cycles = requiredCases.length;
  const detailed = [];
  let pid, sent = 0, queued = 0, time = 0;
  for (let i=1; i<=cycles+1; i++) {
    const label = i<=cycles ? "idle-"+i : "final";
    const sample = readMonotonicSample(readOwned(root,label+".json",hashes));
    pid ??= sample.pid;
    assert(Number.isSafeInteger(pid) && pid>0 && sample.pid===pid && sample.monotonicNs>time, "changed observation generation");
    time = sample.monotonicNs;
    if (sample.detailed) detailed.push(label);
    const storage = sample["event-storage"], post = sample["event-post"];
    assert(storage.enabled && post.enabled && post.maxQueueSize===256);
    assert(storage.enqueuedCount<=generations[0].stored && storage.enqueuedCount>=queued && post.sentCount>=sent);
    if (i<=cycles) assert(storage.enqueuedCount>queued && post.sentCount>sent, "no new storage or POST activity");
    if (label==="final") {
      assert.equal(storage.queueSize,0);
      assert.equal(storage.enqueuedCount,generations[0].stored);
      assert.equal(storage.storedCount,storage.enqueuedCount);
    }
    queued = storage.enqueuedCount;
    sent = post.sentCount;
  }
  for (const name of [...observationFiles(cycles,detailed,process.platform),"product-256.log","product-2.log",
    "storage-256.json","storage-2.json","post-256.json","post-2.json"]) {
    assert(fs.lstatSync(path.join(root,name)).size>0, "empty observation "+name);
  }
  for (const name of fs.readdirSync(root)) {
    if (!Object.hasOwn(hashes, name)) hashes[name] = storageDigest(root, name);
  }
  return {pid, generations, stored, cycles, detailed, platform:process.platform, recoveryFixtures:fixtures.size, hashes};
}

const soakSuffixes = ["va-events", "event-post-schema", "event-post-recovery", "redaction", "runtime-idle"];
const highRiskChangeAreas = new Set([
  "rtsp-webrtc-whep-whip-media-path",
  "source-worker-lifecycle",
  "shared-stream-reuse",
  "runtime-metadata-fanout",
  "cleanup-port-lifecycle",
  "media-resource-lifetime",
]);

const longrun120ChangeRules = [
  {
    category: "rtsp-webrtc-whep-whip-media-path",
    featureIds: ["MEDIA-001", "SAFE-212"],
    modules: ["rtsp-webrtc-media-path"],
    matches: file => /^(?:src|include)\//.test(file) && (
      /(?:rtsp|webrtc|whep|whip|media_(?:session|path)|codec)/i.test(file) ||
      /(?:^|[^a-z0-9])ice(?:[^a-z0-9]|$)/i.test(file)
    ),
  },
  {
    category: "source-worker-lifecycle",
    featureIds: ["SRC-001", "SAFE-212"],
    modules: ["source-worker-lifecycle"],
    matches: file => /^(?:src|include)\/.+(?:source_worker|source_session|source_view_application_service)/i.test(file),
  },
  {
    category: "shared-stream-reuse",
    featureIds: ["MEDIA-001", "SAFE-212"],
    modules: ["shared-stream-reuse"],
    matches: file => /^(?:src|include)\/.+(?:shared_stream|stream_reuse|session_manager)/i.test(file),
  },
  {
    category: "runtime-metadata-fanout",
    featureIds: ["MEDIA-001", "OPS-179"],
    modules: ["runtime-metadata-fanout"],
    matches: file => /^(?:src|include)\/.+(?:metadata|side_?channel|server_sent_event|sse|websocket)/i.test(file),
  },
  {
    category: "cleanup-port-lifecycle",
    featureIds: ["OPS-168", "SAFE-201", "SAFE-212"],
    modules: ["predev-server-lifecycle", "longrun-cleanup", "acceptance-cleanup"],
    matches: file => [
      "scripts/internal/verify_predev_stability.sh",
      "scripts/internal/verify_v390_server_longrun.mjs",
      "scripts/internal/verify_v390_test_acceptance_bundle.mjs",
      "scripts/internal/v390_acceptance_ui_environment.mjs",
      "scripts/internal/recording_process_cleanup.mjs",
      "scripts/internal/verify_v390_final_evidence_integrity.mjs",
    ].includes(file) || /^(?:src|include)\/.+(?:cleanup|port_lifecycle)/i.test(file),
  },
  {
    category: "media-resource-lifetime",
    featureIds: ["SAFE-212"],
    modules: ["media-resource-ownership"],
    matches: file => /^(?:src|include)\/(?:.+\/)?(?:packet_byte_budget|resource_guard|shared_packet[^/]*|recording_supervisor)\.(?:cpp|h)$/.test(file),
  },
];

export function classifyLongrun120ChangedAreas(changedFiles = []) {
  const normalized = [...new Set((Array.isArray(changedFiles) ? changedFiles : [])
    .map(file => String(file || "").replace(/\\/g, "/"))
    .filter(Boolean))];
  return longrun120ChangeRules.flatMap(rule => {
    const files = normalized.filter(rule.matches);
    return files.length === 0 ? [] : [{
      category: rule.category,
      featureIds: [...rule.featureIds],
      files,
      modules: [...rule.modules],
    }];
  });
}

// 과거 JSON 정수도 반올림 전의 원문으로 읽고 현행 문자열과 동일한 정밀도로 비교한다.
export function readMonotonicSample(raw) {
  return JSON.parse(raw, (key,value,context)=>{
    if (key!=="monotonicNs") return value;
    const exact=typeof value==="string"?value:context?.source;
    assert(typeof exact==="string" && /^[1-9][0-9]*$/.test(exact),"invalid monotonic sample");
    return BigInt(exact);
  });
}

export function buildMonotonicDurationEvidence({
  requestedMinutes,
  fixtureMode,
  runnerStartedNs,
  runnerEndedNs,
  delegated,
}) {
  const started = parseNanoseconds(runnerStartedNs);
  const ended = parseNanoseconds(runnerEndedNs);
  const elapsedNs = ended >= started ? ended - started : 0n;
  const evidence = {
    schema: "media-server.v390-monotonic-duration-evidence.v1",
    clockSource: "process.hrtime.bigint-monotonic",
    fixtureMode: fixtureMode === true,
    requestedMinutes: Number(requestedMinutes),
    requestedSeconds: Number(requestedMinutes) * 60,
    runnerStartedMonotonicNs: String(runnerStartedNs),
    runnerEndedMonotonicNs: String(runnerEndedNs),
    runnerElapsedNs: elapsedNs.toString(),
    runnerElapsedMilliseconds: Number(elapsedNs) / 1_000_000,
    runnerElapsedSeconds: Number(elapsedNs) / 1_000_000_000,
    delegated: delegated ? structuredClone(delegated) : null,
    eligibleRealDuration: false,
    validationErrors: [],
  };
  evidence.validationErrors = validateMonotonicDurationEvidence(evidence, { ignoreEligibility: true });
  evidence.eligibleRealDuration = !evidence.fixtureMode && evidence.validationErrors.length === 0;
  return evidence;
}

export function validateMonotonicDurationEvidence(evidence, { ignoreEligibility = false, summary, preservedFile, reservation } = {}) {
  const errors = [];
  if (evidence?.schema !== "media-server.v390-monotonic-duration-evidence.v1") errors.push("duration evidence schema mismatch");
  if (evidence?.clockSource !== "process.hrtime.bigint-monotonic") errors.push("runner clock is not monotonic");
  const started = parseNanoseconds(evidence?.runnerStartedMonotonicNs, errors, "runner started");
  const ended = parseNanoseconds(evidence?.runnerEndedMonotonicNs, errors, "runner ended");
  const elapsed = parseNanoseconds(evidence?.runnerElapsedNs, errors, "runner elapsed");
  if (ended < started) errors.push("runner monotonic end precedes start");
  if (ended >= started && elapsed !== ended - started) errors.push("runner monotonic elapsed arithmetic mismatch");
  const requestedSeconds = Number(evidence?.requestedSeconds);
  if (![30, 120].includes(Number(evidence?.requestedMinutes)) || requestedSeconds !== Number(evidence?.requestedMinutes) * 60) {
    errors.push("requested duration mismatch");
  }
  if (evidence?.runnerElapsedSeconds !== Number(elapsed) / 1e9 ||
      evidence?.runnerElapsedMilliseconds !== Number(elapsed) / 1e6) errors.push("runner elapsed display mismatch");
  if (!Number.isSafeInteger(requestedSeconds) || elapsed < BigInt(requestedSeconds) * 1_000_000_000n) {
    errors.push("runner requested elapsed time not reached");
  }
  const delegated = evidence?.delegated;
  if (delegated?.schema !== "media-server.predev-monotonic-duration.v1" || delegated?.clockSource !== "bash-SECONDS-monotonic") {
    errors.push("delegated monotonic duration schema mismatch");
  } else {
    const {startedSeconds:start, endedSeconds:end, elapsedSeconds:delegatedElapsed} = delegated;
    if (![start,end,delegatedElapsed].every(v => Number.isSafeInteger(v) && v >= 0) ||
        end - start !== delegatedElapsed || delegated.durationSec !== delegatedElapsed) {
      errors.push("delegated monotonic elapsed arithmetic mismatch");
    } else if (BigInt(delegatedElapsed) * 1_000_000_000n >= elapsed + 1_000_000_000n) {
      // Bash SECONDS는 양 끝에서 초 미만을 버린다. 차이의 과대 측정은 1초 미만이다.
      errors.push("delegated load exceeds runner duration");
    }
    if (delegated.requestedSoakSeconds !== requestedSeconds) errors.push("delegated requested duration mismatch");
    if (delegatedElapsed < requestedSeconds) errors.push("delegated requested elapsed time not reached");
  }
  if (evidence?.fixtureMode === true) errors.push("fixture duration is not real duration evidence");
  if (!ignoreEligibility) {
    const shouldBeEligible = evidence?.fixtureMode !== true && errors.length === 0;
    if (evidence?.eligibleRealDuration !== shouldBeEligible) errors.push("duration eligibility claim mismatch");
  }
  if (summary && !errors.length) {
    if (summary.durationMinutes !== undefined && summary.durationMinutes !== evidence.requestedMinutes)
      errors.push("child and measured duration differ");
    errors.push(...wallIntervalErrors(summary,evidence,preservedFile,reservation));
  }
  return unique(errors);
}

// JSON 숫자로 남은 과거 단조시각도 Number 변환 전의 십진수 원문으로 복구한다.
export function readRunnerSummary(raw) {
  return JSON.parse(raw, function(key,value,context){
    const runner = ["runnerStartedMonotonicNs","runnerEndedMonotonicNs","runnerElapsedNs"].includes(key);
    const sample = Object.hasOwn(this,"rawBeforeNs") &&
      ["rawBeforeNs","beforeNs","utcNs","afterNs","rawAfterNs"].includes(key);
    if ((!runner && !sample) || typeof value !== "number") return value;
    const exact = context?.source ?? (Number.isSafeInteger(value) ? String(value) : "");
    return parseNanoseconds(exact).toString();
  });
}

// 실행 예약·자식·감독기의 요청 분량과 실제 부하를 같은 실행에 묶는다.
export function validateRunnerWindow(summary, minutes, {preservedFile,reservation} = {}) {
  const clock = summary.durationEvidence;
  const errors = validateMonotonicDurationEvidence(clock,{summary,preservedFile,reservation});
  if (clock?.eligibleRealDuration !== true || clock.requestedMinutes !== minutes) errors.push("wrong runner duration");
  return errors;
}

// 과거 시계의 호환 자격은 호출자가 지정한 보존 원본에서만 확인한다.
// 원래 측정의 판독에만 사용하며 예약 승인이나 공식 실행의 적격 상태를 바꾸지 않는다.
function preservedClock(summary,clock,file) {
  if (typeof file !== "string") return false;
  try {
    const real = fs.realpathSync(file);
    const relative = path.relative(process.cwd(),real);
    const root = ".media_server.test/v460-vms/VMS-ACCEPTANCE/";
    const published = relative.startsWith("docs/release-artifacts/");
    if ((!published && !relative.startsWith(root)) || path.basename(real) !== "summary.json") return false;
    const raw = fs.readFileSync(real);
    const hash = data => createHash("sha256").update(data).digest("hex");
    const git = (...args) => execFileSync("git",args,{stdio:["ignore","pipe","pipe"],maxBuffer:16*1024*1024});
    assert.deepEqual(readRunnerSummary(raw),summary);
    assert.deepEqual(summary.durationEvidence,clock);
    const commit = summary.sourceProvenance?.commitSha;
    if (!/^[0-9a-f]{40}$/.test(commit) || summary.result !== "PASS") return false;
    if (published) {
      if (!git("show","HEAD:"+relative).equals(raw)) return false;
    } else {
      if (!summary.invocationId) return false;
      const {acceptanceRuns} = JSON.parse(fs.readFileSync(root+"feature-run.json"));
      const rows = acceptanceRuns.filter(r => r.invocation === summary.invocationId);
      const [row] = rows;
      if (rows.length !== 1 || row.head !== commit || row.area !== clock.requestedMinutes+"min" ||
          row.tree !== git("rev-parse",commit+"^{tree}").toString().trim()) return false;
      if (row.originalMap) {
        if (path.basename(row.originalMap) !== row.originalMap) return false;
        const map = fs.readFileSync(root+row.originalMap);
        if (hash(map) !== row.mapSha256 || JSON.parse(map)[relative] !== hash(raw)) return false;
      } else if (row.evidence?.invocation !== summary.invocationId || row.evidence.sourceVerified !== true ||
          row.evidence.summarySha256 !== hash(raw)) return false;
    }
    const runner = git("show",commit+":scripts/internal/verify_v390_server_longrun.mjs").toString();
    return runner.includes("runStartedMonotonicNs") && !runner.includes("wallSamples");
  } catch {
    return false;
  }
}

// Python 예약 원본의 마이크로초를 Date.parse의 밀리초로 절삭하지 않는다.
function reservationNs(value) {
  const iso = typeof value === "string" && value.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(?:Z|\+00:00)$/);
  if (!iso) return null;
  const ms = Date.parse(iso[1]+"Z");
  if (!Number.isSafeInteger(ms) || new Date(ms).toISOString() !== iso[1]+".000Z") return null;
  return BigInt(ms)*1_000_000n + BigInt((iso[2] || "").padEnd(9,"0"));
}

function wallIntervalErrors(summary,clock,preservedFile,reservation) {
  const {runStartedAt,runEndedAt,wallSamples} = summary;
  const errors = [];
  const instant = value => {
    const ms = Date.parse(value);
    return typeof value === "string" && Number.isSafeInteger(ms) &&
      new Date(ms).toISOString() === value.replace(/:\d\dZ$/,s=>s.slice(0,-1)+".000Z") ? ms : NaN;
  };
  const startMs = instant(runStartedAt), endMs = instant(runEndedAt);
  const wallMs = endMs - startMs;
  if (!Number.isSafeInteger(wallMs) || wallMs <= 0) return ["invalid runner wall interval"];
  // 과거에는 독립 시계 표본이 없다. 벽시계가 SECONDS로 잰 내부 부하를 포함해야 하며
  // 별도 시계의 속도 차이를 ms 반올림 오차로 가정해 단조 경과와 등치하지 않는다.
  const loadNs = BigInt(clock.delegated.elapsedSeconds) * 1_000_000_000n;
  if (wallSamples === undefined) {
    if (reservation !== undefined || !preservedClock(summary,clock,preservedFile)) return ["missing runner wall samples"];
    if (clock.delegated.elapsedSeconds * 1000 >= wallMs + 1000)
      errors.push("runner wall interval shorter than load");
    return errors;
  }
  const read = (sample,ms) => {
    const ns = name => parseNanoseconds(sample?.[name],errors,name);
    const stamp = ns("utcNs"), before = ns("beforeNs"), after = ns("afterNs");
    const rawBefore = ns("rawBeforeNs"), rawAfter = ns("rawAfterNs");
    if (stamp/1_000_000n !== BigInt(ms)) errors.push("runner wall interval differs from UTC sample");
    if (before > after || rawBefore > rawAfter) errors.push("unordered runner wall samples");
    return {stamp,before,after,rawBefore,rawAfter};
  };
  const start = read(wallSamples?.start,startMs), end = read(wallSamples?.end,endMs);
  if (errors.length) return errors;
  // 양쪽 표본 사이에 Runner와 부하 전체가 있다. 겹친 표본으로 UTC 허용 구간을 넓히지 않는다.
  if (start.after > end.before || start.rawAfter > end.rawBefore) return ["overlapping runner wall samples"];
  const utc = end.stamp - start.stamp;
  const inner = end.before - start.after;
  const outer = end.after - start.before;
  // Bash의 초 단위 절삭과 OS의 두 시계 해상도를 구분한다. 원점은 비교하지 않는다.
  if (loadNs >= utc + 1_000_000_000n || loadNs >= inner + 1_000_000_000n + 2000n)
    errors.push("runner wall interval shorter than load");
  // 공식 Mac SDK sys/timex.h의 MAXFREQ(나노초/초)로 raw 경과에 따른 주파수 보정만 계산한다.
  // UTC와 CLOCK_MONOTONIC의 해상도는 각 1µs다. 이 오차로 최소 부하나 Runner 시간을 줄이지 않는다.
  const adjustment = raw => (raw * 500_000n + 999_999_999n) / 1_000_000_000n;
  const rawGap = end.rawBefore - start.rawAfter;
  const rawSpan = end.rawAfter - start.rawBefore;
  // 개별 표본에서는 raw가 바깥쪽이고 두 표본 사이에서는 보정 시계가 바깥쪽이다.
  if ([start,end].some(s => {
    const width = s.rawAfter - s.rawBefore;
    return s.after-s.before >= width + adjustment(width) + 2000n;
  }) || utc + 2000n <= inner || utc >= outer + 2000n ||
      outer >= rawSpan + adjustment(rawSpan) + 2000n ||
      rawGap < BigInt(clock.runnerElapsedNs) || rawGap >= inner + adjustment(rawGap) + 2000n)
    errors.push("runner wall interval contradicts measured clocks");
  // 실제 승인 원장이 있는 소비자에서는 표본 자체를 포함한 전체 측정이 예약 안에 있어야 한다.
  if (reservation !== undefined) {
    const from = reservationNs(reservation?.started), until = reservationNs(reservation?.ended);
    // 시작 전과 종료 후의 여유는 서로 바꾸어 쓸 수 없다. 두 before는 종료 UTC까지,
    // 두 after는 시작 UTC부터 각각 해당 쪽 예약 경계 안에 들어가야 한다.
    const exceeds = (adjusted,raw,available) =>
      adjusted >= available + 2000n || raw >= available + adjustment(raw) + 2000n;
    if (from === null || until === null || start.stamp < from || end.stamp > until ||
        exceeds(outer,rawSpan,until-from) ||
        exceeds(end.before-start.before,end.rawBefore-start.rawBefore,end.stamp-from) ||
        exceeds(end.after-start.after,end.rawAfter-start.rawAfter,until-start.stamp))
      errors.push("runner clock samples outside reservation");
  }
  return errors;
}

export function validateIterationLedger(ledger, steps) {
  const errors = [];
  if (ledger?.schema !== "media-server.predev-soak-iteration-ledger.v1") errors.push("iteration ledger schema mismatch");
  if (ledger?.source !== "explicit-step-ledger-not-max-inference") errors.push("iteration ledger source mismatch");
  const iterations = Array.isArray(ledger?.iterations) ? ledger.iterations : [];
  if (iterations.length === 0) errors.push("iteration ledger is empty");
  if (Number(ledger?.observedIterations) !== iterations.length) errors.push("iteration ledger observed count mismatch");
  const stepEntries = (Array.isArray(steps) ? steps : [])
    .filter(step => /^soak-[0-9]+-(?:va-events|event-post-schema|event-post-recovery|redaction|runtime-idle)$/.test(String(step?.name || "")));
  const stepById = new Map();
  for (const step of stepEntries) {
    const id = String(step.name);
    if (stepById.has(id)) errors.push(`duplicate soak step: ${id}`);
    stepById.set(id, String(step.result || ""));
  }
  const consumed = [];
  for (let index = 0; index < iterations.length; index += 1) {
    const item = iterations[index];
    const expectedIteration = index + 1;
    if (Number(item?.iteration) !== expectedIteration) errors.push("iteration ledger exact iteration sequence mismatch");
    const cases = Array.isArray(item?.cases) ? item.cases : [];
    const expectedIds = soakSuffixes.map(suffix => `soak-${expectedIteration}-${suffix}`);
    const observedIds = cases.map(entry => String(entry?.caseId || ""));
    if (JSON.stringify(observedIds) !== JSON.stringify(expectedIds)) errors.push(`iteration ${expectedIteration} exact case order mismatch`);
    for (const entry of cases) {
      const caseId = String(entry?.caseId || "");
      consumed.push(caseId);
      if (!stepById.has(caseId)) errors.push(`iteration case missing from step ledger: ${caseId}`);
      else if (stepById.get(caseId) !== String(entry?.result || "")) errors.push(`iteration case result drift: ${caseId}`);
    }
  }
  if (JSON.stringify(consumed) !== JSON.stringify(stepEntries.map(step => String(step.name)))) {
    errors.push("iteration ledger and delegated step ledger differ");
  }
  if (new Set(iterations.map(item => Number(item?.iteration))).size !== iterations.length) errors.push("duplicate iteration number");
  return unique(errors);
}

export function evaluateLongrun120Decision({ scope, runRequested }) {
  const reasons = [];
  const sourceComplete = scope?.schema === "media-server.v390-longrun-120-scope.v1" && scope?.sourceComplete === true;
  if (sourceComplete) {
    if (scope.userDirective === true) reasons.push("user-directive");
    if (scope.releaseGate === true) reasons.push("release-gate");
    for (const id of Array.isArray(scope.mappedFeatureIds) ? scope.mappedFeatureIds : []) reasons.push(`feature-map:${id}`);
    for (const area of Array.isArray(scope.changedAreas) ? scope.changedAreas : []) {
      if (!highRiskChangeAreas.has(String(area?.category || ""))) continue;
      if (!Array.isArray(area?.files) || area.files.length === 0 || !Array.isArray(area?.modules) || area.modules.length === 0) continue;
      reasons.push(`changed-area:${area.category}`);
    }
    for (const signal of Array.isArray(scope.upstreamSignals) ? scope.upstreamSignals : []) {
      if (signal?.status === "trigger" && signal?.id) reasons.push(`upstream-signal:${signal.id}`);
    }
  }
  const conditionMet = reasons.length > 0;
  let policyDecision = "미진행";
  let executionDecision = "not-required";
  let valid = true;
  if (!sourceComplete) {
    policyDecision = "미확인";
    executionDecision = "blocked-missing-source";
    valid = false;
  } else if (conditionMet) {
    policyDecision = "조건부 진행";
    executionDecision = runRequested === true ? "run" : "hold-awaiting-approval";
  } else if (runRequested === true) {
    executionDecision = "invalid-run-without-trigger";
    valid = false;
  }
  return {
    schema: "media-server.v390-longrun-120-decision.v1",
    policySource: "docs/stream-verification.md#검증-정책",
    sourceComplete,
    conditionMet,
    policyDecision,
    triggerReasons: unique(reasons),
    runRequested: runRequested === true,
    executionDecision,
    valid,
    passSubstitution: false,
  };
}

export function validateCleanupMeasurement(evidence) {
  const errors = [];
  if (evidence?.schema !== "media-server.v390-cleanup-measurement.v1") errors.push("cleanup measurement schema mismatch");
  const processes = Array.isArray(evidence?.processes) ? evidence.processes : [];
  const ports = Array.isArray(evidence?.ports) ? evidence.ports : [];
  const artifacts = Array.isArray(evidence?.artifacts) ? evidence.artifacts : [];
  if (processes.length === 0) errors.push("cleanup PID lifecycle missing");
  if (ports.length === 0) errors.push("cleanup port observations missing");
  if (artifacts.length === 0) errors.push("cleanup artifact observations missing");
  const processByPid = new Map();
  for (const item of processes) {
    const pid = Number(item?.pid);
    if (!Number.isInteger(pid) || pid <= 1) errors.push("cleanup PID invalid");
    if (!/(?:media_server|run_server_foreground)/.test(String(item?.commandIdentity || ""))) {
      errors.push(`cleanup PID command identity mismatch: ${pid}`);
    }
    if (item?.aliveBefore !== true || item?.aliveAfter !== false) errors.push(`cleanup PID lifecycle mismatch: ${pid}`);
    if (!Array.isArray(item?.ownedPorts) || item.ownedPorts.length === 0) errors.push(`cleanup PID owned ports missing: ${pid}`);
    if (processByPid.has(pid)) errors.push(`cleanup PID duplicate: ${pid}`);
    processByPid.set(pid, item);
  }
  const seenPorts = new Set();
  for (const item of ports) {
    const port = Number(item?.port);
    if (!Number.isInteger(port) || port <= 0 || port > 65535 || seenPorts.has(port)) errors.push(`cleanup port invalid or duplicate: ${port}`);
    seenPorts.add(port);
    const before = Array.isArray(item?.listenerPidsBefore) ? item.listenerPidsBefore.map(Number) : [];
    const after = Array.isArray(item?.listenerPidsAfter) ? item.listenerPidsAfter.map(Number) : [];
    if (before.length === 0 || before.some(pid => {
      const owner = processByPid.get(pid);
      return !owner || !owner.ownedPorts.map(Number).includes(port);
    })) errors.push(`cleanup port pre-owner mismatch: ${port}`);
    if (after.length !== 0 || item?.bindableAfter !== true) errors.push(`cleanup port remained busy: ${port}`);
  }
  for (const item of artifacts) {
    const bytesBefore = Number(item?.bytesBefore);
    const bytesAfter = Number(item?.bytesAfter);
    const removedBytes = Number(item?.removedBytes);
    if (!isAllowedTemporaryArtifactPath(String(item?.path || "")) || item?.contained !== true) {
      errors.push("cleanup artifact path containment mismatch");
    }
    if (item?.existedBefore !== true) errors.push("cleanup artifact missing before measurement");
    if (item?.existsAfter !== false) errors.push("cleanup artifact still exists after cleanup");
    if (![bytesBefore, bytesAfter, removedBytes].every(value => Number.isFinite(value) && value >= 0)) errors.push("cleanup artifact byte measurement invalid");
    else if (bytesAfter !== 0 || removedBytes !== bytesBefore - bytesAfter) errors.push("cleanup artifact before/after byte arithmetic mismatch");
  }
  return unique(errors);
}

function parseNanoseconds(value, errors = null, label = "nanoseconds") {
  try {
    if (typeof value === "number" && !Number.isSafeInteger(value)) throw new Error("imprecise nanoseconds");
    if (!["bigint","string","number"].includes(typeof value) || !/^[0-9]+$/.test(String(value))) throw new Error("invalid");
    return BigInt(value);
  } catch {
    if (!errors) throw new Error("invalid runner nanoseconds");
    errors.push(label+" nanoseconds invalid");
    return 0n;
  }
}

function isAllowedTemporaryArtifactPath(value) {
  if (!path.isAbsolute(value)) return false;
  const resolved = path.resolve(value);
  const allowedRoots = [...new Set([os.tmpdir(), "/tmp", "/private/tmp"].map(root => path.resolve(root)))];
  const basename = path.basename(resolved);
  const allowedName = basename.startsWith("media_server_predev-") || basename.startsWith("media_server_v390_ui-");
  return allowedName && allowedRoots.some(root => {
    const relative = path.relative(root, resolved);
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
  });
}

function unique(values) {
  return [...new Set(values)];
}

// 통합 실행과 회차 원본은 같은 인코딩 단언을 사용한다. 독립 작업별 manifest는 별도로 판독한다.
export function assertClipSeries(eventClip,owned=false) {
  checkClipSeries(eventClip,owned,42,14);
}

// 저장 응용은 장시간의 짧은 회차와 입력 크기만 다르다. 실패한 출력·재시도·각 manifest의 대조는 공유한다.
export function assertStorageSeries(series) {
  checkClipSeries(series,true,440,15);
  assert(series.counts.quality85Encodes===1 && series.counts.retryBytes===series.attempts.retry.bytes,
    "mismatched storage encode or retry size");
  for (const row of series.events) for (const key of ["eventFrame","temporalContext","evidenceManifest"])
    assert.deepEqual(row.references[key],{available:true,exists:true});
}

function checkClipSeries(eventClip,owned,count,frameCount) {
  const sha = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
  assert(eventClip?.events?.length===count,"missing clip series");
  if(owned)assert(["binarySha256","sourceSha256","archiveSha256"].every(k=>sha(eventClip[k])) &&
    eventClip.counts.limit===16777216 && eventClip.counts.remainingAtLimit===1,"wrong encoding input or capacity");
  const absent = ["manifest.json","encoded/event-clip.webm","encoded/encoded-manifest.json"];
  assert(sha(eventClip.eventLogSha256) && JSON.stringify(eventClip.failureAbsent) === JSON.stringify(absent) &&
    eventClip.counts.frameEncodes === frameCount && eventClip.counts.webmEncodes === 1 &&
    eventClip.counts.enqueued === count && eventClip.counts.stored === count && eventClip.counts.retryBytes > 0 &&
    ["queue","failed","dropped","snapshotFailures","clipFailures","reversedMatch","replacedMatch",
      "blockedWrite","mixedWrite","retainedAfterFailure"].every(key=>eventClip.counts[key] === 0),
    "missing failure observations");
  function checkClip(e, trigger, frames, hash) {
    assert(e?.triggerMs === trigger && e.selectedIndex === trigger/100-1 &&
      e.relativeMs?.length === frames && e.relativeMs.every((ms,i) => ms === (i+1)*100-trigger) &&
      e.phases?.pre === e.selectedIndex && e.phases.event === 1 && e.phases.post === frames-e.selectedIndex-1 &&
      e.selectionReason === "event-frame-is-trigger-time-evidence" && e.cleanup?.partialOutputDeleted === true &&
      e.media?.container === "webm" && e.media.codec === "vp8" && e.media.decodedFrames === frames &&
      e.mappedPtsMs?.length === frames && e.media.ptsMs?.length === frames &&
      e.mappedPtsMs.every((pts,i) => Number.isSafeInteger(pts) && pts === e.media.ptsMs[i] &&
        (i ? pts > e.mappedPtsMs[i-1] : pts === 0)) && e.eventClipPtsMs === e.media.ptsMs[e.selectedIndex] &&
      sha(hash) && e.mediaSha256 === hash && e.scope?.length === 2 &&
      e.scope.every(x => x.continuousRecording === false && x.archiveApi === false) &&
      e.privacy?.length === 2 && e.privacy.every(x => x.rawPromptStored === false && Object.values(x).every(v => v === false)) &&
      ["manifest.json","frame-bundle-manifest.json","evidence-manifest.json","encoded/encoded-manifest.json"]
        .every(name => sha(e.manifestDigests?.[name])), "invalid clip readback");
  }
  for (const [name,time,n] of [["first",100,2],["second",200,2],["third",200,3],["retry",200,3]]) {
    const trial = eventClip.attempts?.[name];
    assert(trial?.eventMs === time && trial.frames === n && trial.bytes > 0,"missing clip attempt");
    checkClip(trial.evidence,time,n,trial.sha256);
  }
  const seen=new Set();
  for (const [i,row] of eventClip.events.entries()) {
    checkClip(row.evidence,200,frameCount,row.webm?.sha256);
    if(owned){
      assert(new RegExp("^queued-"+i+"-[0-9]+$").test(row.job) && sha(row.manifestSha256) &&
        !seen.has(row.manifestSha256),"different or repeated clip identity");
      assert.equal(row.manifestSha256,row.evidence.manifestDigests["encoded/encoded-manifest.json"],
        "encoded manifest differs from clip observation");
      seen.add(row.manifestSha256);
      assert(row.frames.length===frameCount && row.frames.every((f,j)=>f.index===j && f.ptsMs===100*(j+1) &&
        f.relativeToEventMs===f.ptsMs-200 && Number.isSafeInteger(f.sequence)) &&
        new Set(row.frames.map(f=>f.sequence)).size===frameCount,"invalid shared frame order");
      assert.deepEqual(row.frames,eventClip.events[0].frames,"different shared input");
      assert.deepEqual(row.webm,eventClip.events[0].webm,"lost encoded output reuse");
    }
    assert(row.eventMs === 200 && row.snapshot?.ptsMs === 200 && row.snapshot.bytes > 0 &&
      sha(row.snapshot.sha256) && sha(row.snapshot.sidecarSha256),"invalid snapshot readback");
    assert(row.event === "queued-"+i && row.frames?.length === frameCount && row.webm?.bytes > 0 &&
      /^[a-f0-9]{64}$/.test(row.webm.sha256) && row.frames.every(frame =>
        frame.bytes > 0 && /^[a-f0-9]{64}$/.test(frame.sha256)), "invalid event media observations");
  }
}
