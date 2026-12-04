"""파일 용도: 승인된 개발 단위의 착수 조건과 비공개 재개 상태를 관리한다."""
import argparse
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone

SEOUL = timezone(timedelta(hours=9))
WINDOWS = {300: "fiveHour", 10080: "weekly"}
CHECKER = ".agents/skills/development-session/scripts/check-published.sh"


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
        if args.resolved_unit is not None:
            require(state["phase"] == "blocked" and state["unit"] == args.resolved_unit,
                    "expected the currently blocked unit")
            # 단위 차단 해소와 후속 착수 제한은 독립적으로 기록한다.
            state["phase"] = "active"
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
        state.update(phase="blocked", reviewed=None)
    elif action == "defer":
        require(state["phase"] == "blocked", "record the blocker first")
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
    elif action == "reviewed":
        require(args.sha == git("rev-parse", "HEAD") and args.sha != state["base"], "wrong reviewed commit")
        state.update(phase="reviewed", reviewed=args.sha)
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
    for name in ("status", "stop", "resume", "check", "start", "reviewed", "blocked", "defer", "retry", "published"):
        command = sub.add_parser(name)
        command.add_argument("scope")
        if name == "resume":
            command.add_argument("--floor", type=float, help="apply an explicitly revised remaining percentage")
            command.add_argument("--resolved-unit", metavar="UNIT",
                                 help="restore the currently blocked unit after its blocker is resolved")
        if name in ("start", "reviewed", "blocked", "defer", "retry", "published"):
            command.add_argument("unit")
        if name == "reviewed":
            command.add_argument("sha")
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
    with (directory / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        state = json.loads(path.read_bytes()) if path.exists() else None
        if args.action == "init":
            require(state is None or (state["scope"] != args.scope and state["unit"] is None
                                      and (state["phase"] == "closed" or state["hold"])),
                    "recover existing scope")
            state = new_state(args)
        else:
            require(state and state["scope"] == args.scope, "scope mismatch")
            state.setdefault("deferred", {})
            def observe():
                require(not sys.stdin.isatty(), "task host usage input required")
                return observation(json.loads(sys.stdin.readline(65536)), int(time.time()), Path.home(), state["window"])
            transition(state, args, observe, time.time)
        if args.action != "status":
            with tempfile.NamedTemporaryFile(mode="w", dir=directory, delete=False) as out:
                json.dump(state, out)
                out.flush()
                os.fsync(out.fileno())
            os.replace(out.name, path)
        summary = {k: v for k, v in state.items() if k not in ("last", "resumeHistory")}
        if state["last"]:
            summary["observation"] = {key: state["last"][key] for key in ("at", "source")}
        print(json.dumps(summary, ensure_ascii=False))
        return 3 if args.action in ("check", "resume", "start") and state["hold"] else 0


if __name__ == "__main__":
    try:
        sys.exit(run())
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
