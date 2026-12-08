"""파일 용도: 승인된 개발 단위의 착수 조건과 비공개 재개 상태를 관리한다."""
import argparse
from contextlib import contextmanager
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone

SEOUL = timezone(timedelta(hours=9))
WINDOWS = {300: "fiveHour", 10080: "weekly"}
CHECKER = ".agents/skills/development-session/scripts/check-published.sh"
OFFICIAL_SUITES = {"stabilization": "stabilization", "30min": "server-30",
                   "120min": "server-120", "actualUI": "ui"}
EXECUTION_AREAS = ("cleanMacOS", "cleanLinux", *OFFICIAL_SUITES)
LONGRUN_SUITES = {"server-30", "server-120"}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def seconds(value):
    require(type(value) is int and value > 0, "invalid timestamp or interval")
    return value


def percent(value):
    require(type(value) in (int, float) and 0 <= value <= 100, "invalid percent")
    return value


def read_windows(bucket, now, macdog, selected="any"):
    require(isinstance(bucket, dict) and bucket.get("limitId") in (None, "codex"), "wrong Codex bucket")
    result = {}
    for slot in ("primary", "secondary"):
        window = bucket.get(slot)
        if window is None:
            continue
        require(isinstance(window, dict), "invalid window")
        duration = window.get("windowDurationMins")
        require(type(duration) is int and duration > 0, "unknown window duration")
        kind = WINDOWS.get(duration)
        if macdog:
            require(window.get("kind") == (kind or "other"), "inconsistent window kind")
        if kind is None or (selected != "any" and kind != selected):
            continue
        require(kind not in result, "duplicate window")
        remaining = 100 - percent(window.get("usedPercent"))
        if macdog:
            require(math.isclose(remaining, percent(window.get("remainingPercent")), abs_tol=1e-6),
                    "inconsistent remaining percent")
        reset = window.get("resetsAt")
        if reset is not None:
            require(seconds(reset) > now, "window reset since observation")
        result[kind] = {"remaining": remaining, "reset": reset}
    require(result, "no applicable window")
    return result


def mac_report(report, now, ttl):
    require(isinstance(report, dict) and report.get("source") == "codex-app-server", "invalid report source")
    generated = seconds(report.get("generatedAt"))
    require(0 <= now - generated <= ttl, "stale report")
    windows = read_windows(report["limits"]["codex"], now, True)
    require("weekly" in windows, "incomplete MacDog report")
    return generated, windows


def cached_windows(path, now):
    cache = json.loads(path.read_bytes())
    require(type(cache["schemaVersion"]) is int and cache["schemaVersion"] == 1
            and cache.get("error") is None, "invalid cache")
    ttl = seconds(cache["staleAfterSeconds"])
    cached = seconds(cache["cachedAt"])
    generated, windows = mac_report(cache["report"], now, ttl)
    require(generated <= cached <= now and now - cached <= ttl, "invalid cache timestamp")
    return windows


def observation(host, now, home, selected="any"):
    # 현재 작업 호스트에서 방금 읽은 공식 창이 익명 MacDog 입력의 적용 범위를 정한다.
    require(isinstance(host, dict), "task host usage unavailable")
    observed = seconds(host["observedAt"])
    require(0 <= now - observed <= 120, "stale task host observation")
    if host.get("ordinaryUsageAllowed") is False:
        raise PermissionError("task host denied ordinary usage")
    buckets = host.get("rateLimitsByLimitId")
    if buckets is None:
        bucket = host["rateLimits"]
        require(bucket.get("limitId") == "codex", "unidentified legacy bucket")
    else:
        bucket = buckets["codex"]
    official = read_windows(bucket, now, False, selected)

    def matches(windows):
        # 보조 관측도 실행에 지정된 창끼리만 비교한다.
        return (windows if selected == "any" else {selected: windows.get(selected)}) == official

    origin = "task-host"
    files = ("Application Support/MacDog", "Group Containers/group.com.dhseo.macdog.MacDog")
    invalid = (KeyError, ValueError, TypeError, OSError, subprocess.SubprocessError)
    for directory in files:
        try:
            if matches(cached_windows(home / "Library" / directory / "usage.json", now)):
                origin = "task-host+MacDog-cache"
                break
        except invalid:
            continue
    else:
        cli = home / "bin/codex-usage"
        if cli.is_file() and os.access(cli, os.X_OK):
            try:
                run = subprocess.run([str(cli), "status", "--json", "--timeout", "5"],
                                     capture_output=True, check=True, timeout=25)
                _, windows = mac_report(json.loads(run.stdout), int(time.time()), 120)
                if matches(windows):
                    origin = "task-host+MacDog-cli"
            except invalid:
                pass
    sample = {"at": observed, "windows": official, "source": origin}
    account = host.get("accountId")
    if account is not None:
        require(isinstance(account, str) and account, "invalid task host account")
        sample["account"] = hashlib.sha256(account.encode()).hexdigest()
    return sample


def assess(state, observe, clock):
    if state["hold"]:
        return
    deadline = state["deadline"]
    def due():
        return deadline is not None and clock() >= datetime.fromisoformat(deadline).timestamp()
    if due():
        state["hold"] = "deadline"
    elif state["floor"] is not None:
        try:
            sample = observe()
            now = clock()
            require(0 <= now - sample["at"] <= 120, "stale sample")
            previous = state.get("last") or {}
            if previous.get("account") and previous["account"] != sample.get("account"):
                state["hold"] = "usage-context-changed"
                return
            windows = sample["windows"]
            name = state["window"]
            selected = windows.values() if name == "any" else [windows[name]]
            require(all(w["reset"] is None or w["reset"] > now for w in selected), "window reset")
            state["last"] = sample
            if any(w["remaining"] <= state["floor"] for w in selected):
                state["hold"] = "usage"
        except PermissionError:
            state["hold"] = "service-denied"
        except (ValueError, TypeError, KeyError, OSError):
            state["hold"] = "usage-unconfirmed"
        if state["hold"] != "service-denied" and due():
            state["hold"] = "deadline"


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


@contextmanager
def locked(path, nonblocking=False):
    fd = os.open(path, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        info = os.fstat(fd)
        require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1,
                "unowned lock")
        fcntl.flock(fd, fcntl.LOCK_EX | (fcntl.LOCK_NB if nonblocking else 0))
        yield
    finally:
        os.close(fd)


def save(path, state):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        temporary = Path(out.name)
        try:
            json.dump(state, out, ensure_ascii=False, indent=2)
            out.write("\n")
            out.flush()
            os.fsync(out.fileno())
            os.replace(temporary, path)
            directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        finally:
            temporary.unlink(missing_ok=True)


def owned_file(path, root):
    if not path.is_absolute():
        path = Path.cwd() / path
    require(path.resolve(strict=True) == path and path.is_relative_to(root), "foreign execution input")
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == os.getuid() and info.st_nlink == 1
            and not info.st_mode & 0o022, "unowned execution input")
    return path


def owned_directory(path):
    info = path.lstat()
    require(stat.S_ISDIR(info.st_mode) and info.st_uid == os.getuid() and info.st_mode & 0o077 == 0,
            "unowned supervisor directory")


def timestamped_file(path, root, row):
    file = owned_file(path, root)
    require(file.stat().st_mtime >= datetime.fromisoformat(row["started"]).timestamp(),
            "evidence predates this reservation")
    return file


def read_record(path):
    raw = path.read_bytes()
    result = json.loads(raw)
    require(isinstance(result, dict), "invalid execution record")
    return result, hashlib.sha256(raw).hexdigest()


def whole_count(value):
    require(type(value) is int and value >= 0, "invalid execution count")
    return value


def approved_scope(root, branch, file, area):
    scope, digest = read_record(owned_file(file, root))
    release = scope["release"]
    head, tree = release["head"], release["tree"]
    ref = "refs/heads/" + branch
    require(scope["schema"] == "media-server.validation-scope.v1"
            and all(re.fullmatch(r"[a-f0-9]{40}", value) for value in (head, tree, release["base"]))
            and scope["candidate"] == head == release["inspectionCommit"] and release["ref"] == ref,
            "execution scope identity mismatch")
    if area == "120min":
        approval = scope.get("approval120") or {}
        require(approval.get("minutes") == 120 and approval.get("base") == scope["base"]
                and approval.get("releaseBase") == release["base"] and approval.get("candidate") == head
                and approval.get("tree") == tree and approval.get("ref") == ref
                and re.fullmatch(r"[a-f0-9]{64}", approval.get("scopeSha256", "")),
                "120-minute approval identity mismatch")
    return {"head": head, "tree": tree, "scopeSha256": digest, "ref": ref}


def published_head(source, branch):
    head, ref = source["head"], source["ref"]
    require(not git("status", "--porcelain", "--untracked-files=all")
            and git("rev-parse", "--abbrev-ref", "@{upstream}") == "origin/" + branch
            and git("rev-parse", "HEAD") == git("rev-parse", "@{upstream}") == head
            and git("rev-parse", "HEAD^{tree}") == source["tree"]
            and git("ls-remote", "--exit-code", "origin", ref) == head + "\t" + ref,
            "execution requires the clean published checkout and approved Tree")


def reserve_longrun_identity(root, scope_file, invocation, supervisor, output):
    """공식 lock을 소유한 감독기가 활성 예약을 한 번만 실행 Identity에 연결한다."""
    branch = git("branch", "--show-current")
    directory = root / "development-units" / hashlib.sha256(branch.encode()).hexdigest()
    state, _ = read_record(owned_file(directory / "current.json", root))
    unit = state["unit"]
    paths = state["executionRecords"][unit]
    feature, _ = read_record(owned_file(root / paths["feature"], root))
    baseline, _ = read_record(owned_file(root / paths["baseline"], root))
    require(state["phase"] == "active" and not state["hold"] and not feature.get("hold")
            and not feature.get("resourceHold") and not baseline["processOwnership"]
            and feature["feature"] == unit and baseline["work"] == state["scope"], "inactive 120-minute unit")
    count = execution_counts(feature, baseline)["120min"]
    row, = [item for item in feature["acceptanceRuns"] if item["run"] == feature["ownedRun"]]
    evidence_root, expected_output = supervisor_directory(supervisor / "outcome.json", root, row)
    require(output.resolve(strict=True) == output and output.is_relative_to(evidence_root)
            and (expected_output is None or output == expected_output), "foreign 120-minute output")
    owned_directory(output)
    require(all(execution_returned(root, (root / paths["feature"]).parent, old)
                for old in feature["acceptanceRuns"] if old is not row), "previous execution still owned")
    approval = [item for item in feature["executionApprovals"] if item["area"] == "120min"][-1]
    source = approved_scope(root, branch, scope_file, "120min")
    require(row["area"] == "120min" and row["status"] == "reserved" and not row.get("ended")
            and row["number"] == count <= whole_count(approval["cap"])
            and row["approval"] == approval["decision"] and row["approval"].strip() and row["plan"].strip()
            and datetime.fromisoformat(approval["at"]) <= datetime.fromisoformat(row["started"]) <= datetime.now(timezone.utc)
            and owned_file(scope_file, root) == root / approval["scopeFile"]
            and all(row[key] == approval[key] == value for key, value in source.items()),
            "120-minute reservation differs")
    published_head(source, branch)
    record = dict(invocationId=invocation, work=state["scope"], unit=unit, featureFile=paths["feature"],
                  approval=approval, reservation=row)
    # 결과 디렉터리와 별도로 보존한다. 중단 후 같은 예약의 재사용도 거부한다.
    key = hashlib.sha256(json.dumps([state["scope"], unit, row["run"]], ensure_ascii=False,
                                    separators=(",", ":")).encode()).hexdigest()
    claim = directory / ("approval-120-" + key + ".json")
    with claim.open("x", encoding="utf8") as handle:
        json.dump(record, handle, ensure_ascii=False)
        handle.flush()
        os.fsync(handle.fileno())
    return claim


def execution_counts(feature, baseline):
    previous = {area: whole_count(baseline["executions"][area]) for area in EXECUTION_AREAS}
    totals = dict.fromkeys(EXECUTION_AREAS, 0)
    historical = dict(totals)
    seen = set()
    for row in feature.get("acceptanceRuns", []):
        area = row["area"]
        totals[area] += 1
        require(whole_count(row["number"]) == totals[area] and row["run"] not in seen,
                "execution history is duplicated or out of order")
        seen.add(row["run"])
        if "approval" not in row:
            historical[area] += 1
            require(historical[area] == totals[area], "historical execution after managed reservations")
    require(previous == historical, "historical counts differ from feature records; reconcile original evidence")
    require(whole_count(feature.get("officialExecutions", 0)) == sum(totals[area] for area in OFFICIAL_SUITES),
            "official execution count differs from feature records")
    return totals


def supervisor_directory(path, root, row):
    directory = path.parent
    suite = OFFICIAL_SUITES[row["area"]]
    temporary = Path(row.get("temporaryRoot", tempfile.gettempdir())).resolve()
    if (suite in LONGRUN_SUITES and directory.parent == temporary
            and directory.name.startswith("media_server_v390_" + suite.replace("-", "_") + "_")):
        evidence_root, expected_output = directory, directory / "result"
    else:
        bundle = directory.parent.parent
        ui = (suite == "ui" and bundle.name == "ui-acceptance-current" and bundle.parent.parent == root
              and re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", bundle.parent.name)
              and directory.parent.name == "invocations")
        require(directory.parent == root / "delegated" or ui, "foreign supervisor directory")
        evidence_root, expected_output = root, directory / "result" if ui else None
    require(directory.resolve(strict=True) == directory, "aliased supervisor directory")
    owned_directory(directory)
    return evidence_root, expected_output


def execution_evidence(path, root, row, rows):
    if row["area"] not in OFFICIAL_SUITES:
        # 플랫폼의 컨테이너·포트 반환은 플랫폼별 원본과 독립 판정에서 확인한다.
        file = timestamped_file(path, root, row)
        return {"path": str(file.relative_to(root)), "sha256": read_record(file)[1]}
    file = path if path.is_absolute() else Path.cwd() / path
    evidence_root, expected_output = supervisor_directory(file, root, row)
    evidence, digest = read_record(timestamped_file(file, evidence_root, row))
    identity, identity_digest = read_record(timestamped_file(file.parent / "identity.json", evidence_root, row))
    invocation = identity["id"]
    suite = OFFICIAL_SUITES[row["area"]]
    require(file.name == "outcome.json" and re.fullmatch(r"[a-f0-9]{32}", invocation)
            and (evidence_root == file.parent or file.parent.name == invocation)
            and identity["suite"] == suite and evidence["id"] == invocation
            and identity.get("purpose") == evidence.get("purpose")
            and not any(old is not row and old.get("invocation") == invocation for old in rows),
            "foreign or already recorded supervisor invocation")
    active = root / "official-active.json"
    marker_digest = (row.get("evidence") or {}).get("activeMarkerSha256")
    if os.path.lexists(active):
        owner, marker_digest = read_record(owned_file(active, root))
        require((owner["id"], owner["suite"], owner["directory"]) == (invocation, suite, str(file.parent)),
                "supervisor marker belongs to a different invocation")
    output = Path(identity["output"])
    require(expected_output is None or output == expected_output, "foreign supervisor output")
    require(output.resolve(strict=True) == output and output.is_relative_to(evidence_root), "foreign supervisor output")
    owned_directory(output)
    summary = output / "summary.json"
    cleanup = evidence["cleanup"]
    returned = cleanup["groupAbsent"] is True and not cleanup["errors"] and evidence["resourceHold"] is False
    require(evidence["result"] in ("PASS", "COLLECTED", "FAIL"), "invalid supervisor result")
    status = "collected" if evidence["result"] != "FAIL" else "failed"
    first = evidence.get("firstFailure")
    if (first or {}).get("stage") == "interrupted":
        status = "interrupted"
    summary_digest = None
    if os.path.lexists(summary):
        raw = timestamped_file(summary, evidence_root, row).read_bytes()
        summary_digest = hashlib.sha256(raw).hexdigest()
    expected_digest = evidence.get("summarySha256")
    if expected_digest is None:
        require(evidence["result"] == "FAIL" and isinstance(first, dict)
                and "missing-invalid-or-foreign-summary" in evidence.get("summaryErrors", []),
                "supervisor did not record an invalid summary failure")
    else:
        require(summary_digest == expected_digest, "supervisor summary fingerprint differs")
        producer = json.loads(raw)
        source = producer["sourceProvenance"]
        require(producer["invocationId"] == invocation and source["commitSha"] == row["head"]
                and "refs/heads/" + source["branch"] == row["ref"], "supervisor evidence source differs from the reservation")
        if suite in LONGRUN_SUITES:
            require(producer.get("durationMinutes") == int(suite.removeprefix("server-")), "wrong run duration")
        if status == "collected":
            require(source.get("sourceWorktreeClean", source.get("worktreeClean")) is True,
                    "collected evidence requires a clean source")
            if suite == "server-120":
                claim, seal = read_record(owned_file(root / identity["approvalFile"], root))
                authority = producer["authorization"]
                files = evidence["areaEvidence"]["files"]
                reservation = claim["reservation"]
                require(claim["invocationId"] == invocation and reservation["status"] == "reserved"
                        and all(reservation[key] == row[key] for key in
                                ("area", "run", "number", "started", "plan", "approval", "head", "tree", "scopeSha256", "ref"))
                        and authority["status"] == "approved" and authority["candidate"] == row["head"]
                        and authority["tree"] == row["tree"]
                        and seal == identity["approvalSha256"] == authority["approvalSha256"] == files["approval-120.json"]
                        and row["scopeSha256"] == identity["scopeSha256"] == authority["scopeSha256"] == files["scope-120.json"]
                        and producer["dispatchSha256"] == files["dispatch-120.json"] == evidence["areaEvidence"]["configuration"],
                        "120-minute reservation or seal differs")
                for name in ("approval-120.json", "scope-120.json", "dispatch-120.json"):
                    require(read_record(owned_file(output / name, evidence_root))[1] == files[name],
                            "120-minute original differs")
    return {"path": str(file), "sha256": digest, "invocation": invocation, "identitySha256": identity_digest,
            "summarySha256": summary_digest, "sourceVerified": expected_digest is not None,
            "firstFailure": first, "processGroup": cleanup.get("pgid"), "status": status, "activeMarkerSha256": marker_digest,
            "cleanup": "returned" if returned else "unconfirmed"}


def require_absent(identifier, probe, label):
    require(type(identifier) is int and identifier > 1, "invalid " + label)
    try:
        probe(identifier, 0)
    except ProcessLookupError:
        return
    raise ValueError(label + " is still present")


def recovered_cleanup(path, root, row, proof):
    file = timestamped_file(path, root, row)
    report, digest = read_record(file)
    original = Path(proof["path"])
    require(file.stat().st_mtime >= original.stat().st_mtime
            and report["invocationId"] == proof["invocation"] and report["outcomeSha256"] == proof["sha256"]
            and report["groupAbsent"] is True and report["portsReturned"] is True
            and report["temporaryResourcesReturned"] is True, "cleanup proof differs from the original invocation")
    observations = report["observations"]
    require(isinstance(observations, dict) and observations, "raw cleanup observations required")
    active_digest = report.get("activeMarkerSha256")
    require(active_digest == proof["activeMarkerSha256"], "cleanup proof differs from the original active marker")
    archived_marker = None
    for name, expected in observations.items():
        artifact = timestamped_file(root / name, root, row)
        raw = artifact.read_bytes()
        require(artifact not in (file, original, root / "official-active.json")
                and artifact.stat().st_mtime >= original.stat().st_mtime
                and hashlib.sha256(raw).hexdigest() == expected, "cleanup observation fingerprint differs")
        if expected == active_digest:
            archived_marker = json.loads(raw)
    require(any(digest != active_digest for digest in observations.values()), "resource observations required")
    group = proof["processGroup"]
    if os.path.lexists(original.parent / "runtime-started"):
        timestamped_file(original.parent / "runtime-started", original.parent, row)
        require(group is not None, "original runtime process group required")
    if group is not None:
        require_absent(group, os.killpg, "original process group")
    active = root / "official-active.json"
    if os.path.lexists(active):
        require(read_record(owned_file(active, root))[1] == active_digest, "original active marker fingerprint differs")
    if active_digest is not None:
        require(archived_marker and archived_marker["id"] == proof["invocation"]
                and archived_marker["directory"] == str(original.parent), "original active marker copy required")
        require_absent(archived_marker["owner"], os.kill, "original supervisor")
    return {"path": str(file.relative_to(root)), "sha256": digest, "activeMarkerSha256": active_digest}


def unlaunched_evidence(path, root, row):
    require(not row.get("invocation") and not row.get("evidence"), "an existing execution cannot be dismissed as unlaunched")
    if row["area"] in OFFICIAL_SUITES:
        temporary = Path(row.get("temporaryRoot", tempfile.gettempdir()))
        directories = [*(root / "delegated").glob("*"), *root.glob("v*/ui-acceptance-current/invocations/*"),
                       *temporary.glob("media_server_v390_server_*_*")]
        started = datetime.fromisoformat(row["started"]).timestamp()
        require(not any(directory.lstat().st_mtime >= started for directory in directories),
                "an invocation footprint exists after reservation")
    file = timestamped_file(path, root, row)
    return {"path": str(file.relative_to(root)), "sha256": hashlib.sha256(file.read_bytes()).hexdigest()}


def execution_returned(root, directory, row):
    if not row.get("ended"):
        return False
    if row.get("cleanup") == "returned":
        return not row.get("resourceHold")
    if "approval" in row:
        return False
    # 이전 원장의 정리 판정과 이후 소유 자원 반환을 각각 보존한다.
    if row.get("cleanup") == "PASS":
        return row.get("resourceHold") is False
    recovery = row.get("subsequentRecovery") or {}
    if (row.get("resourceHold") is not True or recovery.get("activeHold") is not False
            or not row.get("independentReview") or not (recovery.get("observed") or recovery.get("reason"))):
        return False
    marker, marker_hash = read_record(owned_file(directory / recovery["marker"], root))
    originals, map_hash = read_record(owned_file(directory / row["originalMap"], root))
    require(marker_hash == recovery.get("sha256") and map_hash == row["mapSha256"]
            and marker["id"] == row["invocation"] and marker["suite"] == OFFICIAL_SUITES[row["area"]],
            "historical return evidence differs")
    for name in ("identity.json", "outcome.json"):
        file = owned_file(directory / (row["run"] + "-original") / name, root)
        original, digest = read_record(file)
        require(originals[str(file.relative_to(root.parent))] == digest and original["id"] == marker["id"],
                "historical invocation differs")
        if name == "identity.json":
            require(original["suite"] == marker["suite"], "historical suite differs")
        else:
            require(original["result"] == "FAIL" and original["resourceHold"] is True,
                    "historical failure or hold differs")
    return True


def execution_transition(feature, counts, args, state, root, branch, observe, clock):
    approvals = feature.get("executionApprovals", [])
    rows = feature.get("acceptanceRuns", [])
    row = next((row for row in rows if row["run"] == getattr(args, "run", None)), None)
    now = datetime.fromtimestamp(clock(), timezone.utc).isoformat()
    approval = next((item for item in reversed(approvals) if item["area"] == args.area), None)
    if args.action == "execution-approve":
        decision = args.approval.strip()
        require(decision, "explicit user approval reference required")
        source = approved_scope(root, branch, args.scope_file, args.area)
        item = dict(source, area=args.area, cap=whole_count(args.cap), decision=decision,
                    scopeFile=str(owned_file(args.scope_file, root).relative_to(root)))
        prior = next((item for item in approvals if item["area"] == args.area and item["decision"] == decision), None)
        if prior:
            require(item == {key: prior[key] for key in item}, "approval reference already used with different terms")
            return False
        feature.setdefault("executionApprovals", []).append(dict(item, at=now))
        return True
    if args.action == "execution-begin":
        require(re.fullmatch(r"[A-Za-z0-9_-]+", args.run) and args.plan.strip(), "run ID and plan required")
        if row:
            require(row.get("approval") and row["area"] == args.area and row["plan"] == args.plan,
                    "run ID already used")
            return False
        require(approval and counts[args.area] < approval["cap"], "explicit approval and remaining capacity required")
        require(not feature.get("hold") and not feature.get("resourceHold") and not feature.get("ownedRun")
                and all(execution_returned(root, args.record.resolve().parent, old) for old in rows),
                "previous execution or feature hold must be resolved")
        previous = next((old for old in reversed(rows) if old["area"] == args.area), None)
        require(not previous or previous["status"] in ("failed", "interrupted")
                or ((previous["status"] == "collected" or ("approval" not in previous and
                     previous["status"] in ("passed", "FAIL", "runner-pass-evidence-blocked")))
                    and previous.get("tree") != approval["tree"]
                    and previous.get("approval") != approval["decision"]),
                "collected execution requires a changed Tree and a new user approval")
        if state["hold"]:
            return False
        require(state["phase"] == "active", "active development unit required")
        source = approved_scope(root, branch, root / approval["scopeFile"], args.area)
        require(all(approval[key] == value for key, value in source.items()), "approved execution scope changed")
        published_head(source, branch)
        assess(state, observe, clock)
        if state["hold"]:
            return False
        now = datetime.fromtimestamp(clock(), timezone.utc).isoformat()
        row = dict(source, area=args.area, run=args.run, number=counts[args.area] + 1,
                   started=now, status="reserved", plan=args.plan, approval=approval["decision"])
        if args.area in OFFICIAL_SUITES:
            row["temporaryRoot"] = str(Path(tempfile.gettempdir()).resolve())
        feature.setdefault("acceptanceRuns", []).append(row)
        feature["ownedRun"] = args.run
        feature["officialExecutions"] = sum(counts[area] for area in OFFICIAL_SUITES) + int(args.area in OFFICIAL_SUITES)
        feature["next"] = "Observe " + args.run + " and retain its original outcome and cleanup."
        return True
    require(row and row.get("approval") and row["area"] == args.area, "wrong managed reservation")
    require(args.observed.strip(), "original observation required")
    if row.get("ended") and row["cleanup"] == "returned":
        require(row["status"] == args.result and row["cleanup"] == args.cleanup and row["observed"] == args.observed,
                "reservation already finalized")
        return False
    require(feature.get("ownedRun") == row["run"], "reservation belongs to another owner")
    original = row.get("evidence")
    recovery = None
    if args.unlaunched:
        require(args.result == "interrupted" and args.cleanup == "returned" and args.evidence and not args.cleanup_proof,
                "unlaunched recovery requires interrupted result and original ownership observation")
        proof = unlaunched_evidence(args.evidence, root, row)
    else:
        proof = execution_evidence(args.evidence, root, row, rows) if args.evidence else None
    if row.get("invocation"):
        require(proof == original, "original invocation or supervisor evidence changed")
    if args.cleanup_proof:
        require(proof and proof.get("invocation") and proof == original and proof["cleanup"] == "unconfirmed"
                and args.cleanup == "returned", "record the original unresolved supervisor outcome before cleanup recovery")
        recovery = recovered_cleanup(args.cleanup_proof, root, row, original)
    if proof and "invocation" in proof:
        require(args.result == proof["status"] and (args.cleanup == proof["cleanup"] or recovery),
                "reported result differs from supervisor")
    else:
        require((args.cleanup == "unconfirmed" and args.result != "collected") or args.unlaunched
                or (proof and args.area not in OFFICIAL_SUITES),
                "original cleanup evidence required")
    if row.get("ended"):
        require(row["status"] == args.result, "original result must be preserved during cleanup recovery")
        if row["cleanup"] == args.cleanup and row["observed"] == args.observed and row.get("evidence") == proof:
            return False
        row.setdefault("cleanupHistory", []).append({key: row.get(key) for key in ("ended", "cleanup", "observed", "evidence")})
    row.update(status=args.result, ended=now, cleanup=args.cleanup, observed=args.observed, evidence=original or proof)
    if recovery or (original and args.area not in OFFICIAL_SUITES and args.cleanup == "returned"):
        row["cleanupProof"] = recovery or proof
    if proof and "invocation" in proof:
        row["invocation"] = proof["invocation"]
    if args.cleanup == "returned":
        feature["ownedRun"] = None
        feature["next"] = "Review " + args.run + " evidence and remaining obligations."
    else:
        feature["next"] = "Recover " + args.run + " ownership and retain original cleanup evidence."
    return True


def require_released_units(state, root, exclude=None):
    for unit, paths in state.get("executionRecords", {}).items():
        if unit == exclude:
            continue
        path = owned_file(root / paths["feature"], root)
        feature, _ = read_record(path)
        require(not feature.get("ownedRun") and all(execution_returned(root, path.parent, row)
                    for row in feature.get("acceptanceRuns", [])), "owned execution requires confirmed cleanup")


def execution(args, state, state_path, root, branch, observe):
    require(state["unit"] == args.unit and state["phase"] in ("active", "blocked", "reviewed"),
            "wrong active unit")
    require(Path(git("rev-parse", "--show-toplevel")) == root.parent, "use the primary checkout for execution records")
    path, baseline_path = (owned_file(file, root) for file in (args.record, args.baseline))
    feature, _ = read_record(path)
    baseline, _ = read_record(baseline_path)
    require(path != baseline_path and path.parent.name == args.unit and feature["feature"] == args.unit
            and baseline["work"] == state["scope"], "execution record scope mismatch")
    paths = {"feature": str(path.relative_to(root)), "baseline": str(baseline_path.relative_to(root))}
    bound = state.get("executionRecords", {}).get(args.unit)
    require(bound in (None, paths), "execution record paths differ from the approved unit")
    counts = execution_counts(feature, baseline)
    before = dict(state)
    changed = False
    if args.action in ("execution-begin", "execution-finish"):
        require(bound is not None, "record an explicit approval in the active unit first")
        with locked(root / "official.lock", nonblocking=True):
            active = root / "official-active.json"
            if args.action == "execution-begin" or (args.cleanup == "returned" and not args.cleanup_proof):
                require(not os.path.lexists(active), "official supervisor cleanup unconfirmed")
            if args.action == "execution-begin":
                require_released_units(state, root, exclude=args.unit)
                require(not baseline["processOwnership"], "cumulative execution still owned")
            elif args.cleanup == "returned":
                require(not baseline["processOwnership"], "cumulative execution still owned")
            changed = execution_transition(feature, counts, args, state, root, branch, observe, time.time)
            if state != before:
                save(state_path, state)
            if changed:
                if args.action == "execution-finish" and args.cleanup_proof and os.path.lexists(active):
                    row = next(row for row in feature["acceptanceRuns"] if row["run"] == args.run)
                    require(read_record(owned_file(active, root))[1] == row["cleanupProof"]["activeMarkerSha256"],
                            "official supervisor marker changed during recovery")
                    # 표식이 먼저 반환돼도 소비된 기능 행과 표식 원본이 남아 같은 복구를 재호출할 수 있다.
                    active.unlink()
                save(path, feature)
    elif args.action == "execution-approve":
        if execution_transition(feature, counts, args, state, root, branch, observe, time.time):
            if bound is None:
                state.setdefault("executionRecords", {})[args.unit] = paths
                save(state_path, state)
            save(path, feature)
    counts = execution_counts(feature, baseline)
    latest = {entry["area"]: entry["cap"] for entry in feature.get("executionApprovals", [])}
    summary = {"unit": args.unit, "hold": state["hold"], "phase": state["phase"],
               "featureHold": feature.get("hold"), "ownedRun": feature.get("ownedRun"),
               "next": feature.get("next"), "areas": {area: dict(consumed=count, cap=latest.get(area),
               remaining=max(0, latest[area] - count) if area in latest else None) for area, count in counts.items()}}
    if getattr(args, "run", None):
        row = next((row for row in feature.get("acceptanceRuns", []) if row["run"] == args.run), None)
        if row:
            summary["run"] = {key: row.get(key) for key in ("run", "area", "head", "tree", "status", "cleanup")}
    print(json.dumps(summary, ensure_ascii=False))
    if args.action == "execution-begin":
        return 3 if state["hold"] else (0 if changed else 4)
    return 0


def new_state(args):
    require(len(set(args.units)) == len(args.units), "duplicate unit")
    require(args.window == "any" or args.floor is not None, "window requires a floor")
    if args.floor is not None:
        percent(args.floor)
    deadline = None
    if args.deadline:
        value = datetime.fromisoformat(args.deadline)
        require("T" in args.deadline, "use a dated ISO time")
        deadline = (value if value.tzinfo else value.replace(tzinfo=SEOUL)).astimezone(SEOUL).isoformat()
    return dict(scope=args.scope, pending=args.units, deferred={}, unit=None, deadline=deadline, floor=args.floor,
                window=args.window, last=None, hold=None, phase="ready", base=None, reviewed=None)


def transition(state, args, observe, clock):
    action = args.action
    if action == "status":
        return
    if action == "stop":
        state["hold"] = "user-stop"
        return
    if action == "resume":
        floor = getattr(args, "floor", None)
        if floor is not None:
            percent(floor)
        # 재개 직전의 중단 이유와 관측은 다음 관측이 덮어쓰지 않도록 비공개 상태에 남긴다.
        if state["hold"] or floor is not None:
            state.setdefault("resumeHistory", []).append({
                "at": int(clock()), "previous": {key: state.get(key) for key in
                    ("unit", "phase", "base", "hold", "floor", "window", "last")},
                "nextFloor": state["floor"] if floor is None else floor,
            })
        if floor is not None:
            state["floor"] = floor
        decision = (args.decision or "").strip()
        require(not args.decision or (decision and args.resolved_unit is not None and state.get("blockReason") == "decision"),
                "decision reference requires the pending user decision")
        if args.resolved_unit is not None:
            require(state["phase"] == "blocked" and state["unit"] == args.resolved_unit,
                    "expected the currently blocked unit")
            if state.get("blockReason") == "decision":
                require(decision, "explicit user decision reference required")
                state.setdefault("decisionHistory", []).append({"at": int(clock()), "unit": args.resolved_unit,
                                                                "decision": decision})
            # 단위 차단 해소와 후속 착수 제한은 독립적으로 기록한다.
            state["phase"] = "active"
            state.pop("blockReason", None)
        state["hold"] = None
        assess(state, observe, clock)
        return
    if action in ("check", "start"):
        if action == "start":
            require(state["unit"] is None and state["pending"][:1] == [args.unit], "unit outside next approved scope")
        assess(state, observe, clock)
        if action == "start" and not state["hold"]:
            state.update(unit=args.unit, phase="active", base=git("rev-parse", "HEAD"), reviewed=None)
        return
    if action == "retry":
        require(state["unit"] is None and args.unit in state["deferred"], "no deferred unit to retry")
        state["pending"].insert(0, args.unit)
        del state["deferred"][args.unit]
        state["phase"] = "ready"
        return
    require(state["unit"] == args.unit and state["unit"] is not None, "wrong active unit")
    if action == "blocked":
        require(state.get("blockReason") != "decision" or args.reason in (None, "decision"), "pending user decision")
        state.update(phase="blocked", reviewed=None)
        if args.reason:
            state["blockReason"] = args.reason
    elif action == "unblock":
        require(state["phase"] == "blocked" and state.get("blockReason") != "decision",
                "unresolved unit or pending user decision")
        state["phase"] = "active"
        state.pop("blockReason", None)
    elif action == "defer":
        require(state["phase"] == "blocked", "record the blocker first")
        require(state.get("blockReason") != "decision", "pending user decision")
        branch = git("branch", "--show-current")
        ref = "refs/heads/" + branch
        head = git("rev-parse", "HEAD")
        require(not git("status", "--porcelain", "--untracked-files=all")
                and git("rev-parse", "--abbrev-ref", "@{upstream}") == "origin/" + branch
                and git("rev-parse", "@{upstream}") == head
                and git("ls-remote", "--exit-code", "origin", ref) == head + "\t" + ref,
                "unpublished work requires preservation")
        state["deferred"][args.unit] = {"base": state["base"], "preserved": head}
        state["pending"].pop(0)
        state.update(unit=None, phase="ready" if state["pending"] else "blocked")
        state.pop("blockReason", None)
    elif action == "reviewed":
        require(state.get("blockReason") != "decision", "pending user decision")
        require(args.sha == git("rev-parse", "HEAD") and args.sha != state["base"], "wrong reviewed commit")
        state.update(phase="reviewed", reviewed=args.sha)
        state.pop("blockReason", None)
    elif action == "published":
        require(state["phase"] == "reviewed", "required checks and review outstanding")
        subprocess.run(["sh", CHECKER, git("branch", "--show-current"), state["base"], state["reviewed"]], check=True)
        state["pending"].pop(0)
        state.update(unit=None, phase="ready" if state["pending"] else
                     ("blocked" if state["deferred"] else "closed"))


def arguments():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    init = sub.add_parser("init")
    init.add_argument("scope")
    init.add_argument("units", nargs="+")
    init.add_argument("--floor", type=float)
    init.add_argument("--window", choices=("any", "weekly", "fiveHour"), default="any")
    init.add_argument("--deadline")
    for name in ("status", "stop", "resume", "check", "start", "reviewed", "blocked", "unblock", "defer", "retry", "published"):
        command = sub.add_parser(name)
        command.add_argument("scope")
        if name == "resume":
            command.add_argument("--floor", type=float, help="apply an explicitly revised remaining percentage")
            command.add_argument("--resolved-unit", metavar="UNIT",
                                 help="restore the currently blocked unit after its blocker is resolved")
            command.add_argument("--decision", help="explicit user decision reference for the resolved unit")
        if name in ("start", "reviewed", "blocked", "unblock", "defer", "retry", "published"):
            command.add_argument("unit")
        if name == "blocked":
            command.add_argument("--reason", choices=("technical", "verification", "decision"))
        if name == "reviewed":
            command.add_argument("sha")
    for name in ("execution-status", "execution-approve", "execution-begin", "execution-finish"):
        command = sub.add_parser(name)
        command.add_argument("scope")
        command.add_argument("unit")
        command.add_argument("--record", required=True, type=Path)
        command.add_argument("--baseline", required=True, type=Path)
        if name != "execution-status":
            command.add_argument("area", choices=EXECUTION_AREAS)
        if name == "execution-approve":
            command.add_argument("--cap", required=True, type=int)
            command.add_argument("--approval", required=True)
            command.add_argument("--scope-file", required=True, type=Path)
        if name in ("execution-begin", "execution-finish"):
            command.add_argument("run")
        if name == "execution-begin":
            command.add_argument("--plan", required=True)
        if name == "execution-finish":
            command.add_argument("--result", required=True, choices=("collected", "failed", "interrupted"))
            command.add_argument("--cleanup", required=True, choices=("returned", "unconfirmed"))
            command.add_argument("--observed", required=True)
            command.add_argument("--evidence", type=Path)
            command.add_argument("--unlaunched", action="store_true")
            command.add_argument("--cleanup-proof", type=Path)
    return parser.parse_args()


def run():
    args = arguments()
    branch = git("branch", "--show-current")
    require(branch and branch != "main", "development branch required")
    # 연결 worktree에서도 원래 checkout의 ignored 개발 디렉터리를 함께 사용한다.
    worktree = git("worktree", "list", "--porcelain", "-z").split("\0", 1)[0]
    primary = Path(worktree.removeprefix("worktree "))
    directory = primary / ".media_server.test" / "development-units" / hashlib.sha256(branch.encode()).hexdigest()
    os.umask(0o077)
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "current.json"
    with locked(directory / "lock"):
        state = json.loads(path.read_bytes()) if path.exists() else None
        root = primary / ".media_server.test"
        if args.action == "init":
            require(state is None or (state["scope"] != args.scope and state["unit"] is None
                                      and (state["phase"] == "closed" or state["hold"])),
                    "recover existing scope")
            if state:
                require_released_units(state, root)
            state = new_state(args)
        else:
            require(state and state["scope"] == args.scope, "scope mismatch")
            state.setdefault("deferred", {})
            def observe():
                require(not sys.stdin.isatty(), "task host usage input required")
                return observation(json.loads(sys.stdin.readline(65536)), int(time.time()), Path.home(), state["window"])
            if args.action.startswith("execution-"):
                return execution(args, state, path, root, branch, observe)
            if args.action in ("start", "defer", "retry", "reviewed", "published"):
                require_released_units(state, root)
            transition(state, args, observe, time.time)
        if args.action != "status":
            save(path, state)
        summary = {k: v for k, v in state.items() if k not in ("last", "resumeHistory", "decisionHistory")}
        if state["last"]:
            summary["observation"] = {key: state["last"][key] for key in ("at", "source")}
        print(json.dumps(summary, ensure_ascii=False))
        return 3 if args.action in ("check", "resume", "start") and state["hold"] else 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
