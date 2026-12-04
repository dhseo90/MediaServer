"""파일 용도: 제어 시계·사용량·격리 Git으로 개발 착수와 게시 경계를 검사한다."""
import copy
import json
import os
import runpy
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import development_unit as gate

NOW = 2000000000
ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/internal/development_unit.py"


def window(minutes, used):
    return {"windowDurationMins": minutes, "usedPercent": used, "resetsAt": NOW + 100}


def inputs():
    bucket = {"limitId": "codex", "primary": window(10080, 20)}
    official = {"observedAt": NOW, "rateLimitsByLimitId": {"codex": bucket}}
    mac = copy.deepcopy(bucket)
    mac["primary"].update(kind="weekly", remainingPercent=80)
    cache = {"schemaVersion": 1, "cachedAt": NOW, "staleAfterSeconds": 120,
             "report": {"source": "codex-app-server", "generatedAt": NOW, "limits": {"codex": mac}}}
    return official, cache


class Usage(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.home = Path(self.tmp.name)
        self.path = self.home / "Library/Application Support/MacDog/usage.json"
        self.path.parent.mkdir(parents=True)
        self.host, self.cache = inputs()

    def sample(self):
        return gate.observation(self.host, NOW, self.home)

    def test_weekly_only_and_corresponding_host(self):
        self.path.write_text(json.dumps(self.cache))
        self.assertEqual(self.sample(), {"source": "task-host+MacDog-cache", "at": NOW,
                                        "windows": {"weekly": {"remaining": 80, "reset": NOW + 100}}})
        self.host["rateLimitsByLimitId"]["codex"]["primary"]["usedPercent"] = 95
        self.assertEqual(self.sample()["source"], "task-host")
        self.assertEqual(self.sample()["windows"]["weekly"]["remaining"], 5)
        self.host = None
        with self.assertRaises(ValueError):
            self.sample()

    def test_cache_failures_do_not_replace_host(self):
        for changes in ({"cachedAt": NOW + 1}, {"cachedAt": NOW - 121}, {"schemaVersion": True},
                        {"error": {}}, {"staleAfterSeconds": 0}):
            with self.subTest(changes=changes):
                self.path.write_text(json.dumps(dict(self.cache, **changes)))
                self.assertEqual(self.sample()["source"], "task-host")
        for changes in ({"source": "other"}, {"generatedAt": NOW - 121}, {"limits": {}}):
            self.path.write_text(json.dumps(dict(self.cache, report=dict(self.cache["report"], **changes))))
            self.assertEqual(self.sample()["source"], "task-host")
        self.path.write_bytes(b"{")
        self.assertEqual(self.sample()["source"], "task-host")
        item = self.cache["report"]["limits"]["codex"]["primary"]
        for changes in ({"kind": "fiveHour"}, {"remainingPercent": 10}, {"resetsAt": NOW}):
            self.cache["report"]["limits"]["codex"]["primary"] = dict(item, **changes)
            self.path.write_text(json.dumps(self.cache))
            self.assertEqual(self.sample()["source"], "task-host")

    def test_applicability_and_reset(self):
        for host in ({"observedAt": NOW, "rateLimitsByLimitId": {"credit": {}}},
                     dict(self.host, observedAt=NOW - 121), dict(self.host, ordinaryUsageAllowed=False)):
            with self.assertRaises((ValueError, KeyError, PermissionError)):
                gate.observation(host, NOW, self.home)
        bucket = self.host["rateLimitsByLimitId"]["codex"]
        bucket["secondary"] = window(300, 97)
        self.assertEqual(self.sample()["windows"]["fiveHour"]["remaining"], 3)
        bucket["secondary"]["resetsAt"] = NOW
        with self.assertRaises(ValueError):
            self.sample()
        bucket["secondary"] = window(300, 0)
        self.assertEqual(self.sample()["windows"]["fiveHour"]["remaining"], 100)

    def test_secondary_cache_and_bounded_cli(self):
        shared = self.home / "Library/Group Containers/group.com.dhseo.macdog.MacDog/usage.json"
        shared.parent.mkdir(parents=True)
        shared.write_text(json.dumps(self.cache))
        self.assertEqual(self.sample()["source"], "task-host+MacDog-cache")
        shared.write_bytes(b"{")
        cli = self.home / "bin/codex-usage"
        cli.parent.mkdir()
        cli.touch(mode=0o700)
        output = subprocess.CompletedProcess([], 0, json.dumps(self.cache["report"]).encode())
        with patch.object(gate.time, "time", return_value=NOW), patch.object(gate.subprocess, "run", return_value=output) as run:
            self.assertEqual(self.sample()["source"], "task-host+MacDog-cli")
            run.assert_called_once_with([str(cli), "status", "--json", "--timeout", "5"],
                                        capture_output=True, check=True, timeout=25)
        with patch.object(gate.subprocess, "run", side_effect=subprocess.TimeoutExpired("fixture", 25)):
            self.assertEqual(self.sample()["source"], "task-host")

    def test_any_specific_equal_and_missing(self):
        self.host["rateLimitsByLimitId"]["codex"]["secondary"] = window(300, 95)
        for name, threshold, expected in (("any", 5, "usage"), ("weekly", 5, None), ("fiveHour", 4, None)):
            state = dict(hold=None, deadline=None, floor=threshold, window=name)
            gate.assess(state, self.sample, lambda: NOW)
            self.assertEqual(state["hold"], expected)
        self.host["rateLimitsByLimitId"]["codex"]["secondary"] = None
        state = dict(hold=None, deadline=None, floor=0, window="fiveHour")
        gate.assess(state, self.sample, lambda: NOW)
        self.assertEqual(state["hold"], "usage-unconfirmed")

    def test_account_switch_with_identical_windows(self):
        state = dict(hold=None, deadline=None, floor=5, window="any")
        self.host["accountId"] = "fixture-account-A"
        gate.assess(state, self.sample, lambda: NOW)
        previous = state["last"]
        self.assertNotIn("fixture-account-A", json.dumps(previous))
        self.host["accountId"] = "fixture-account-B"
        gate.assess(state, self.sample, lambda: NOW)
        self.assertEqual(state["hold"], "usage-context-changed")
        self.assertEqual(state["last"], previous)

    def test_deadline_during_lookup(self):
        deadline = gate.datetime.fromtimestamp(NOW, gate.SEOUL).isoformat()
        state = dict(hold=None, deadline=deadline, floor=1, window="weekly")
        gate.assess(state, self.sample, iter([NOW - 1, NOW, NOW]).__next__)
        self.assertEqual(state["hold"], "deadline")


class Lifecycle(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "checkout"
        self.root.mkdir()
        self.env = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
                        GIT_AUTHOR_NAME="Fixture", GIT_COMMITTER_NAME="Fixture",
                        GIT_AUTHOR_EMAIL="fixture@example.invalid", GIT_COMMITTER_EMAIL="fixture@example.invalid")
        self.git("init", "-qb", "work")
        checker = self.root / gate.CHECKER
        checker.parent.mkdir(parents=True)
        shutil.copyfile(ROOT / gate.CHECKER, checker)
        (self.root / ".gitignore").write_text("/.media_server.test/\n")
        self.git("add", ".")
        self.git("commit", "-qm", "base")
        remote = self.root.parent / "remote.git"
        self.git("init", "--bare", "-q", str(remote))
        self.git("remote", "add", "origin", str(remote))
        self.git("push", "-qu", "origin", "work")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, env=self.env, text=True).strip()

    def command(self, action, *args, code=0, payload=""):
        cmd = [sys.executable, "-B", __file__, "--fixture", action, "run", *args]
        p = subprocess.run(cmd, cwd=self.root, env=self.env, input=payload, capture_output=True, text=True)
        self.assertEqual(p.returncode, code, p.stderr)
        if p.stdout:
            return json.loads(p.stdout.splitlines()[-1])

    def test_stop_finish_failure_and_explicit_resume(self):
        self.command("init", "first", "second")
        self.command("start", "first")
        self.command("stop")
        self.assertEqual(self.command("status")["hold"], "user-stop")
        failed_check = subprocess.run([sys.executable, "-c", "raise SystemExit(17)"], cwd=self.root)
        self.assertEqual(failed_check.returncode, 17)
        self.command("blocked", "first")
        self.command("published", "first", code=1)
        self.git("commit", "--allow-empty", "-qm", "reviewed")
        self.command("reviewed", "first", self.git("rev-parse", "HEAD"))
        hook = self.root.parent / "remote.git/hooks/pre-receive"
        hook.write_text("#!/bin/sh\nexit 1\n")
        hook.chmod(0o700)
        rejected = subprocess.run(["git", "push"], cwd=self.root, env=self.env, capture_output=True)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn(b"hook declined", rejected.stderr)
        self.command("published", "first", code=1)
        hook.unlink()
        self.assertEqual(self.command("status")["unit"], "first")
        self.git("push", "-q")
        self.command("published", "first")
        self.command("start", "second", code=3)
        self.assertEqual(self.command("status")["pending"], ["second"])
        self.command("resume")
        self.command("start", "second")
        self.git("commit", "--allow-empty", "-qm", "second")
        self.command("reviewed", "second", self.git("rev-parse", "HEAD"))
        self.git("push", "-q")
        self.assertEqual(self.command("published", "second")["phase"], "closed")
        self.command("start", "roadmap", code=1)

    def test_deadline_and_budget_survive_reentry(self):
        self.command("init", "only", "--deadline", "2025-01-01T00:00:00", "--floor", "6")
        self.command("start", "only", code=3)
        state = self.command("status")
        self.assertEqual((state["hold"], state["deadline"], state["floor"]),
                         ("deadline", "2025-01-01T00:00:00+09:00", 6))
        self.command("init", "only", code=1)
        self.command("resume", code=3)
        self.assertEqual(self.command("status"), state)

    def test_missing_observation_then_reset(self):
        self.command("init", "one", "--floor", "5")
        self.assertEqual(self.command("start", "one", code=3)["hold"], "usage-unconfirmed")
        host, _ = inputs()
        host["observedAt"] = int(gate.time.time())
        host["rateLimitsByLimitId"]["codex"]["primary"].update(resetsAt=host["observedAt"] + 300, usedPercent=0)
        # fixture에서는 설치 CLI나 실제 사용자 캐시에 접근하지 않는다.
        self.command("start", "one", code=3, payload=json.dumps(host))
        self.command("resume", payload=json.dumps(host))
        self.command("start", "one", payload=json.dumps(host))
        host["rateLimitsByLimitId"]["codex"]["primary"]["usedPercent"] = 95
        self.assertEqual(self.command("check", code=3, payload=json.dumps(host))["hold"], "usage")
        host["rateLimitsByLimitId"]["codex"]["primary"]["usedPercent"] = 0
        self.assertEqual(self.command("check", code=3, payload=json.dumps(host))["hold"], "usage")
        self.assertEqual(self.command("status")["unit"], "one")

    def test_active_weekly_floor_change_keeps_history_and_exact_boundary(self):
        self.command("init", "first", "second", "--window", "weekly", "--floor", "5")
        host, _ = inputs()
        now = host["observedAt"] = int(gate.time.time())
        bucket = host["rateLimitsByLimitId"]["codex"]
        bucket["secondary"] = dict(windowDurationMins=300, usedPercent=100, resetsAt=now)

        def sample(used):
            bucket["primary"].update(usedPercent=used, resetsAt=now + 300)
            return json.dumps(host)

        active = self.command("start", "first", payload=sample(0))
        self.command("check", payload=sample(95), code=3)
        self.command("resume", "--floor", "101", payload=sample(0), code=1)
        self.assertEqual(self.command("status")["floor"], 5)
        resumed = self.command("resume", "--floor", "50", payload=sample(49))
        for key in ("unit", "phase", "base", "pending", "window"):
            self.assertEqual(resumed[key], active[key])
        self.assertNotIn("resumeHistory", resumed)
        path, = (self.root / ".media_server.test/development-units").glob("*/current.json")
        old = json.loads(path.read_text())["resumeHistory"][-1]["previous"]
        self.assertEqual((old["hold"], old["floor"], old["last"]["windows"]["weekly"]["remaining"]),
                         ("usage", 5, 5))
        stopped = self.command("check", payload=sample(50), code=3)
        self.assertEqual((stopped["hold"], stopped["phase"], stopped["floor"]), ("usage", "active", 50))
        self.assertEqual(self.command("check", payload=sample(0), code=3), stopped)
        self.assertEqual(self.command("resume", payload=sample(51), code=3)["hold"], "usage")
        self.assertEqual(self.command("resume", payload=sample(0))["floor"], 50)

    def test_weekly_start_ignores_expired_short_window_only(self):
        self.command("init", "first", "--window", "weekly", "--floor", "5")
        host, _ = inputs()
        now = host["observedAt"] = int(gate.time.time())
        bucket = host["rateLimitsByLimitId"]["codex"]
        bucket["secondary"] = dict(windowDurationMins=300, usedPercent=100, resetsAt=now)
        bucket["primary"]["resetsAt"] = now
        stale = self.command("check", payload=json.dumps(host), code=3)
        self.assertEqual(stale["hold"], "usage-unconfirmed")
        bucket["primary"]["resetsAt"] = now + 300
        self.command("resume", payload=json.dumps(host))
        self.assertEqual(self.command("start", "first", payload=json.dumps(host))["unit"], "first")

    def test_resume_resolved_unit_preserves_scope_and_rechecks_weekly_limit(self):
        self.command("init", "first", "second", "--window", "weekly", "--floor", "5")
        host, _ = inputs()
        host["observedAt"] = int(gate.time.time())
        primary = host["rateLimitsByLimitId"]["codex"]["primary"]
        primary["resetsAt"] = host["observedAt"] + 300
        available = json.dumps(host)
        active = self.command("start", "first", payload=available)
        self.git("commit", "--allow-empty", "-qm", "partial")
        blocked = self.command("blocked", "first")
        self.assertIsNone(blocked["hold"])
        stopped = self.command("stop")
        self.command("resume", "--resolved-unit", "second", payload=available, code=1)
        self.assertEqual(self.command("status"), stopped)
        self.assertEqual(self.command("resume", payload=available), blocked)
        self.command("stop")
        self.assertEqual(self.command("resume", "--resolved-unit", "first", payload=available), active)
        self.command("blocked", "first")
        primary["usedPercent"] = 95
        limited = self.command("resume", "--resolved-unit", "first", payload=json.dumps(host), code=3)
        self.assertEqual(limited, dict(active, hold="usage"))
        self.command("resume", "--resolved-unit", "first", payload=available, code=1)
        self.assertEqual(self.command("status"), limited)
        self.command("reviewed", "first", self.git("rev-parse", "HEAD"))
        self.git("push", "-q")
        self.command("published", "first")
        self.command("start", "second", payload=available, code=3)

    def test_independent_work_after_preservation(self):
        self.command("init", "first", "second")
        self.command("start", "first")
        self.command("blocked", "first")
        pending = self.root / "unpublished"
        pending.touch()
        self.command("defer", "first", code=1)
        pending.unlink()
        self.command("defer", "first")
        self.command("start", "second")
        self.command("blocked", "second")
        self.command("defer", "second")
        self.command("resume", "--resolved-unit", "first", code=1)
        self.command("retry", "first")
        self.assertEqual(self.command("start", "first")["unit"], "first")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--fixture"]:
        sys.argv = [str(SCRIPT), *sys.argv[2:]]
        with patch.object(Path, "home", return_value=Path.cwd() / "fixture-home"):
            runpy.run_path(str(SCRIPT), run_name="__main__")
    else:
        unittest.main(verbosity=2)
