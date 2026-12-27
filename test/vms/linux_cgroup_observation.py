# 파일 용도: Linux 저장 인수에서 cgroup 세대, 읽기 결과와 장치별 누적 카운터를 검증한다.

import errno
import json
import queue
import threading
import time
import os
import re
from pathlib import Path

CG = Path("/sys/fs/cgroup")
SECOND = 1_000_000_000
IO_KEYS = ("rbytes", "wbytes", "rios", "wios", "dbytes", "dios")
PSI = ("cpu.pressure", "memory.pressure", "io.pressure")


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def stop_owned(child, clock=time.monotonic_ns):
    # poll(2) on the child descriptor does not add Popen.wait(timeout)'s
    # exponential polling delay. Still charge the entire wait through reap.
    import select
    import subprocess
    active = child.poll() is None
    descriptor = None
    polling = None
    try:
        if active:
            try:
                descriptor = os.pidfd_open(child.pid)
                polling = select.poll()
                polling.register(descriptor, select.POLLIN)
            except (AttributeError, OSError):
                polling = None  # return the child but never certify this observation
        term = clock()
        if active:
            child.terminate()
        sent = clock()
        notified = None
        forced = False
        deadline = sent + 10 * SECOND
        try:
            if polling is not None:
                events = polling.poll(10000)
                if events == [(descriptor, select.POLLIN)]:
                    notified = clock()
            if notified is not None:
                child.wait()
            else:
                child.wait(timeout=max(0, deadline - clock()) / SECOND)
        except subprocess.TimeoutExpired:
            forced = True
            child.kill()
            child.wait(timeout=3)
        return dict(pid=child.pid, active=active, term=term, sent=sent, notified=notified,
                    end=clock(), forced=forced, code=child.returncode)
    finally:
        if descriptor is not None:
            os.close(descriptor)


def valid_exit(status):
    times = [status.get(k) for k in ("term", "sent", "notified", "end")]
    return (all(type(t) is int and t > 0 for t in times) and times == sorted(times)
            and times[-1] - times[0] < 5 * SECOND and status.get("active") is True
            and status.get("forced") is False and status.get("code") == 0)


def read_io(path):
    try:
        raw = path.read_bytes()
    except OSError as exc:
        return {"errno": exc.errno}, None
    return {"errno": None, "bytes": len(raw)}, raw.decode("ascii")


def storage_device():
    # 실제 volume과 /sys/dev/block에서 파티션의 디스크를 찾아 독립 기대 장치를 정한다.
    line = next(line.split() for line in Path("/proc/self/mountinfo").read_text().splitlines()
                if line.split()[4] == "/var/lib/mediaserver")
    device = line[2]
    block = (Path("/sys/dev/block") / device).resolve(strict=True)
    require((block / "dev").read_text().strip() == device, "storage device mismatch")
    disk = block.parent if (block / "partition").exists() else block
    return dict(device=device, disk=(disk / "dev").read_text().strip(), fs=line[line.index("-") + 1])


def group_identity():
    mount = next(line.split() for line in Path("/proc/self/mountinfo").read_text().splitlines()
                 if line.split()[4] == str(CG))
    stat = CG.stat()
    return dict(kernel=os.uname().release, host=os.uname().nodename,
                boot=Path("/proc/sys/kernel/random/boot_id").read_text().strip(),
                namespace=os.readlink("/proc/self/ns/cgroup"), directory=[stat.st_dev, stat.st_ino],
                mount=mount[0], root=mount[3], fs=mount[mount.index("-") + 1],
                membership=Path("/proc/self/cgroup").read_text().strip(),
                controllers=(CG / "cgroup.controllers").read_text().split(), storage=storage_device())


def process_identity(pid):
    root = Path("/proc") / str(pid)
    try:
        membership = (root / "cgroup").read_text().strip()
        ticks = (root / "stat").read_text().rsplit(")", 1)[1].split()[19]
        return dict(pid=pid, start=int(ticks), membership=membership)
    except (FileNotFoundError, ProcessLookupError):
        return {"absent": pid}


def observe(row, pid=None):
    row["cgroup"] = group_identity()
    row["ioRead"], row["io.stat"] = read_io(CG / "io.stat")
    if pid is not None:
        row["process"] = process_identity(pid)
    return row


def collect(pid, out, stop, sample, detail, *, clock=time.monotonic_ns):
    """필수 표본은 실제 읽은 시각으로만 기록한다. 지연된 상세 자료를 이전 표본에 붙이지 않는다."""
    frames = queue.Queue(128)
    reads, writes, detail_reads, detail_writes, errors = [], [], [], [], []
    interval = SECOND // 4

    def emit(stream, row, ledger):
        start = clock()
        data = json.dumps(row, separators=(",", ":"), allow_nan=False)
        serialized = clock()
        stream.write(data + "\n")
        written = clock()
        stream.flush()
        ledger.append([row["sequence"], start, serialized, written, clock()])

    def drain():
        with (out / "samples.jsonl").open("x") as stream:
            while (row := frames.get()) is not None:
                emit(stream, row, writes)

    def pause(row, ledger, done, terminal=False):
        if not terminal:
            stop.wait(max(0, row["ns"] + interval - clock()) / SECOND)
        ledger.append([row["sequence"], row["ns"], done, clock()])

    def inspect():
        with (out / "process-samples.jsonl").open("x") as stream:
            while not stop.is_set():
                start = clock()
                before = process_identity(pid)
                if "absent" in before:
                    break
                row = detail(pid)
                after = process_identity(pid)
                if "absent" in after:
                    break  # 종료와 경합한 미완성 표본은 해당 세대의 상세 관측이 아니다.
                require(before == after, "detail process changed")
                row.update(ns=start, sequence=len(detail_reads), process=before)
                done = clock()
                emit(stream, row, detail_writes)
                pause(row, detail_reads, done)

    def worker(fn):
        try:
            fn()
        except BaseException as exc:
            errors.append(exc)

    writer, inspector = [threading.Thread(target=worker, args=(fn,), daemon=True) for fn in (drain, inspect)]
    writer.start()
    inspector.start()
    try:
        while True:
            terminal = stop.is_set()
            row = sample(pid)
            done = clock()
            row["sequence"] = len(reads)
            frames.put_nowait(row)
            pause(row, reads, done, terminal)
            if terminal:
                break
    finally:
        while writer.is_alive():
            try:
                frames.put(None, timeout=interval / SECOND)
                break
            except queue.Full:
                continue
        writer.join()
        inspector.join()
    if errors:
        raise errors[0]
    require(len(reads) == len(writes) and len(detail_reads) == len(detail_writes) > 0, "incomplete observer")
    with (out / "observer-return.json").open("x") as stream:
        json.dump(dict(count=len(reads), pid=pid, host=row["cgroup"]["host"],
                       reads=reads, writes=writes, detailReads=detail_reads, detailWrites=detail_writes), stream)


def check_times(rows, reads, writes, *, critical):
    require(len(rows) == len(reads) == len(writes) > 0, "missing observer timings")
    wake = flushed = previous = 0
    for i, (row, read, write) in enumerate(zip(rows, reads, writes)):
        require(len(read) == 4 and len(write) == 5 and
                all(type(t) is int for t in [*read, *write, row["sequence"], row["ns"]]), "invalid observer time")
        seq, start, done, returned = read
        number, encoding, serialized, written, end = write
        require(i == row["sequence"] == seq == number and 0 < start == row["ns"] and
                wake <= start <= done <= returned and max(flushed, done) <= encoding <= serialized <= written <= end,
                "observer timing order")
        if critical:
            require(done - start <= SECOND and (not previous or done - previous <= SECOND), "cgroup read gap")
        else:
            require(end <= returned, "detail wait order")
        wake, flushed, previous = returned, end, done


def integer(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]+", value), "invalid unsigned counter")
    return int(value)


def device_stats(text):
    require(isinstance(text, str), "missing io.stat")
    devices = {}
    for line in text.strip().splitlines():
        parts = line.split()
        require(parts and re.fullmatch(r"[0-9]+:[0-9]+", parts[0]), "invalid device")
        device = parts[0]
        require(device not in devices, "duplicate device")
        fields = {}
        for item in parts[1:]:
            key, sep, val = item.partition("=")
            require(sep and key and val and key not in fields, "invalid device field")
            fields[key] = val
        require(set(IO_KEYS) <= fields.keys(), "missing device counters")
        devices[device] = {key: integer(fields[key]) for key in IO_KEYS}
    return devices


def read_devices(row):
    status = row["ioRead"]
    error = status["errno"]
    if error is not None:
        label = {errno.EPERM: "permission", errno.EACCES: "permission",
                 errno.ENOENT: "path absent"}.get(error, "read error")
        raise ValueError(f"io.stat {label} ({error})")
    payload = row["io.stat"]
    require(isinstance(payload, str) and status["bytes"] == len(payload.encode("ascii")), "incomplete io.stat read")
    require(not payload or payload.strip(), "malformed whitespace-only io.stat")
    return device_stats(payload)


def device_deltas(first, last):
    # 다층 장치는 같은 I/O를 보고할 수 있다. 기준 표본이 없는 장치에 0을 대입하지 않는다.
    return {device: {key: counters[key] - first[device][key] for key in IO_KEYS}
            for device, counters in last.items() if device in first}


def kv(raw, required):
    fields = {}
    for line in raw.splitlines():
        name, value = line.split()
        require(name not in fields, "duplicate counter")
        fields[name] = integer(value)
    require(set(required) <= fields.keys(), "missing counter")
    return fields


def pressure(raw):
    totals = {}
    for line in raw.splitlines():
        name, *fields = line.split()
        require(name in ("some", "full") and name not in totals, "invalid PSI scope")
        pairs = dict(item.split("=") for item in fields)
        require(len(pairs) == len(fields), "duplicate PSI field")
        for key in ("avg10", "avg60", "avg300"):
            require(0 <= float(pairs[key]) <= 100, "invalid pressure")
        totals[name] = integer(pairs["total"])
    require(set(totals) == {"some", "full"}, "missing pressure")
    return totals


def sample_counters(row, limits):
    cpu = kv(row["cpu.stat"], ("usage_usec", "user_usec", "system_usec", "nr_periods", "nr_throttled", "throttled_usec"))
    events = kv(row["memory.events"], ("max", "oom", "oom_kill"))
    require(events["oom"] == events["oom_kill"] == 0, "OOM")
    require(cpu["nr_throttled"] <= cpu["nr_periods"], "invalid throttling")
    # current를 먼저 읽고 누적 최고값을 읽는다. memory.max는 limits에서 실제 설정을 검사한다.
    require(integer(row["memory.current"]) <= integer(row["memory.peak"]), "inconsistent memory measurement")
    require(integer(row["pids.current"]) <= int(limits["pids.max"]), "PID ceiling")
    kv(row["memory.stat"], ("anon", "file", "file_dirty", "file_writeback", "kernel", "slab"))
    cumulative = {"memory.peak": integer(row["memory.peak"]), **cpu, **{"memory."+k: v for k, v in events.items()}}
    for key in PSI:
        cumulative.update({key+"."+k: v for k, v in pressure(row[key]).items()})
    return cumulative


def comparison_rows(samples, reads, window):
    return [row for row, read in zip(samples, reads) if window["start"] <= row["ns"] <= read[2] <= window["end"]]


def validate_measurements(limits, samples, window, exit_status, reads, reader=read_devices):
    start, end, stopped = window["start"], window["end"], exit_status["end"]
    require(0 < start < end <= exit_status["term"] <= stopped and samples, "invalid observation window")
    quota, period = map(integer, limits["cpu.max"].split())
    require(period and quota == 4 * period, "CPU quota")
    cpus = set()
    for part in limits["cpuset.cpus.effective"].split(","):
        bounds = [integer(i) for i in part.split("-")]
        require(len(bounds) in (1, 2) and bounds[-1] >= bounds[0], "cpuset")
        cpus.update(range(bounds[0], bounds[-1] + 1))
    require(len(set(limits["affinity"])) >= 4 and set(limits["affinity"]) <= cpus, "CPU affinity")
    require([limits[k] for k in ("memory.max", "memory.swap.max", "pids.max")] ==
            ["6442450944", "0", "128"], "resource limits")
    initial = limits["first"]
    times = [r["ns"] for r in samples]
    require(initial["ns"] < times[0] <= start and stopped <= times[-1] <= stopped + SECOND, "sampling endpoints")
    require(all(0 < b-a <= SECOND for a, b in zip(times, times[1:])), "sampling gap")
    require(reads[0][2] <= start and reads[-1][2] <= stopped + SECOND, "sample completion endpoints")
    inside = [r["ns"] for r in comparison_rows(samples, reads, window)]
    require(len(inside) >= 2 and inside[0]-start <= SECOND and end-inside[-1] <= SECOND, "comparison boundaries")

    previous = {}
    counters = {}
    valid_before = False
    empty = 0
    for index, row in enumerate([initial, *samples]):
        devices = reader(row)
        if not devices:
            require(not previous and row["ns"] < start, "empty io.stat after activation or start")
            empty += 1
        else:
            require(previous.keys() <= devices.keys(), "device disappeared")
            if row["ns"] >= start:
                require(devices.keys() == previous.keys(), "device set changed in required interval")
            for device, delta in device_deltas(previous, devices).items():
                require(min(delta.values()) >= 0, f"device counter reset {device}")
            if index and reads[index-1][2] <= start:
                valid_before = True
            previous = devices
        cumulative = sample_counters(row, limits)
        require(all(cumulative[k] >= v for k, v in counters.items()), "resource counter reset")
        counters = cumulative
    require(valid_before, "no observed device baseline")
    limit = int(limits["memory.max"])
    peak = max(integer(r["memory.peak"]) for r in samples)
    return dict(samples=len(samples), comparison=len(inside), initialEmptyReads=empty,
                lastDevices=sorted(previous), peakMemory=peak, memoryMax=limit,
                sampledCurrentMax=max(integer(r["memory.current"]) for r in samples),
                peakExcessBytes=max(0, peak-limit),
                peakReadingsAboveMax=sum(integer(r["memory.peak"]) > limit for r in samples),
                memoryEventsMax=counters["memory.max"],
                memoryPressureTotalUsec=pressure(samples[-1]["memory.pressure"]))


def check_group(group, hostname, mount):
    require(re.fullmatch(r"[0-9a-f]{12}", hostname) and group["host"] == hostname, "container identity")
    require(group["fs"] == "cgroup2" and group["membership"] == "0::/" and
            group["root"] == "/", "wrong cgroup root")
    require(re.fullmatch(r"cgroup:\[[0-9]+\]", group["namespace"]) and
            re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", group["boot"]) and
            group["kernel"] == "7.0.14-linuxkit" and integer(group["mount"]) and len(group["directory"]) == 2 and
            all(type(i) is int and i > 0 for i in group["directory"]), "missing generation identity")
    parts = mount.split()
    storage = group["storage"]
    require(parts[parts.index("-") + 1] == storage["fs"] == "ext4" and
            parts[4] == "/var/lib/mediaserver" and parts[2] == storage["device"] and
            re.fullmatch(r"[0-9]+:[0-9]+", storage["disk"]), "wrong storage target")


def validate(limits, samples, window, exit_status, host, mount, receipt, details):
    initial = limits["first"]
    group = initial["cgroup"]
    check_group(group, host[:12], mount)
    require(re.fullmatch(r"[0-9a-f]{64}", host), "container identity")
    require(receipt["count"] == len(samples) and receipt["pid"] == exit_status["pid"] and
            receipt["host"] == group["host"] and
            all(r["sequence"] == i for i, r in enumerate(samples)), "observer sequence or return")
    child = None
    retired = False
    for index, row in enumerate([initial, *samples]):
        require(row["cgroup"] == group, "cgroup generation changed")
        if row["ns"] >= window["start"]:
            require(group["storage"]["disk"] in read_devices(row), "storage device not reported")
        if index:
            current = row["process"]
            if "absent" in current:
                require(child and current == {"absent": child["pid"]} and row["ns"] >= exit_status["term"],
                        "missing product process")
                retired = True
            else:
                require(not retired and current["pid"] == exit_status["pid"] and current["start"] > 0 and
                        current["membership"] == group["membership"] and child in (None, current), "product identity")
                child = current

    require(child and retired and "absent" in samples[-1]["process"], "product not returned")
    check_times(samples, receipt["reads"], receipt["writes"], critical=True)
    report = validate_measurements(limits, samples, window, exit_status, receipt["reads"])
    check_times(details, receipt["detailReads"], receipt["detailWrites"], critical=False)
    covered = False
    for detail, read in zip(details, receipt["detailReads"]):
        memory, tasks = detail["processMemory"], detail["tasks"]
        require(detail["process"] == child and initial["ns"] <= detail["ns"] <= read[2] <= exit_status["end"]
                and isinstance(detail["openTypes"], dict) and isinstance(detail["processIO"], str)
                and all(len(re.findall(rf"^{key}: [0-9]+$", detail["processIO"], re.M)) == 1
                        for key in ("read_bytes", "write_bytes"))
                and all(isinstance(memory.get(k), str) and re.fullmatch(r"[0-9]+ kB", memory[k])
                        for k in ("VmRSS", "VmHWM")) and tasks and
                all(len(t) == 6 and all(isinstance(value, str) for value in t) for t in tasks)
                and any(t[0] == str(child["pid"]) and t[1].strip() and not t[1].startswith("errno=")
                    and re.fullmatch(r"[0-9]+ [0-9]+ [0-9]+\s*", t[4]) for t in tasks), "invalid process detail")
        covered |= window["start"] <= detail["ns"] <= read[2] <= window["end"]
    require(covered, "missing comparison detail")
    disk = group["storage"]["disk"]
    inside = [read_devices(r) for r in comparison_rows(samples, receipt["reads"], window)]
    require(inside[-1][disk]["wbytes"] > inside[0][disk]["wbytes"], "no observed writes on storage device")
    return report


def read_resource_archive(file, expected, host, binary):
    """저장 인수의 원본 tar에서 표본과 비교·종료 경계를 함께 읽는다. 원본을 풀거나 수정하지 않는다."""
    import hashlib
    import json
    import tarfile

    names = {"limits.json", "samples.jsonl", "process-samples.jsonl", "window.json", "exit.json", "fs.json", "observer-return.json"}
    rows = {}
    with Path(file).open("rb") as source:
        require(hashlib.file_digest(source, "sha256").hexdigest() == expected, "changed resource evidence")
        source.seek(0)
        with tarfile.open(fileobj=source, mode="r:") as archive:
            for member in archive:
                name = member.name.removeprefix("./")
                if name not in names:
                    continue
                require(name not in rows and member.isfile(), "non-unique resource record")
                with archive.extractfile(member) as raw:
                    rows[name] = [json.loads(line) for line in raw] if name.endswith(".jsonl") else json.load(raw)
    require(rows.keys() == names, "missing resource originals")
    fs, status = rows["fs.json"], rows["exit.json"]
    require(fs["binary"] == binary and status["active"] is True and status["forced"] is False
            and valid_exit(status),
            "wrong storage process or termination")
    return validate(rows["limits.json"], rows["samples.jsonl"], rows["window.json"], status, host,
                    fs["mount"], rows["observer-return.json"], rows["process-samples.jsonl"])
