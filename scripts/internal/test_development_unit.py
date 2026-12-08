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
from types import SimpleNamespace
from unittest.mock import patch

import development_unit as gate
import official_run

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


class GitFixture(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve() / "checkout"
        self.root.mkdir()
        self.launcher_tmp = self.root.parent / "launcher-tmp"
        self.launcher_tmp.mkdir()
        self.env = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
                        TMPDIR=str(self.launcher_tmp),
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


class Lifecycle(GitFixture):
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

    def test_unit_recovery_preserves_global_hold_and_pending_decision(self):
        self.command("init", "only")
        self.command("start", "only")
        self.command("blocked", "only", "--reason", "technical")
        self.command("stop")
        self.assertEqual(self.command("unblock", "only")["hold"], "user-stop")
        self.command("blocked", "only", "--reason", "decision")
        self.command("unblock", "only", code=1)
        self.command("blocked", "only", "--reason", "technical", code=1)
        self.command("blocked", "only", "--reason", "verification", code=1)
        self.command("blocked", "only")
        self.command("defer", "only", code=1)
        self.command("retry", "only", code=1)
        self.git("commit", "--allow-empty", "-qm", "while waiting")
        self.command("reviewed", "only", self.git("rev-parse", "HEAD"), code=1)
        self.command("resume")
        self.command("resume", "--resolved-unit", "only", code=1)
        self.command("resume", "--resolved-unit", "only", "--decision", " ", code=1)
        self.assertEqual(self.command("status")["blockReason"], "decision")
        self.assertEqual(self.command("resume", "--resolved-unit", "only", "--decision", "owner message")["phase"], "active")


class ExecutionLifecycle(GitFixture):
    def setUp(self):
        super().setUp()
        self.private = self.root / ".media_server.test"
        self.record = self.private / "acceptance/feature-run.json"
        self.baseline = self.private / "correction-record.json"
        self.scope = self.private / "scope.json"
        self.record.parent.mkdir(parents=True)
        self.head = self.git("rev-parse", "HEAD")
        self.tree = self.git("rev-parse", "HEAD^{tree}")
        self.prior = dict(area="stabilization", number=1, run="earlier", status="failed", ended="earlier",
                          cleanup="returned", firstFailure="baseline failure")
        self.record.write_text(json.dumps(dict(feature="acceptance", acceptanceRuns=[self.prior], officialExecutions=1)))
        spent = dict.fromkeys(gate.EXECUTION_AREAS, 0)
        spent["stabilization"] = 1
        self.baseline.write_text(json.dumps(dict(work="run", executions=dict(spent, L2=59), processOwnership=[])))
        self.baseline_bytes = self.baseline.read_bytes()
        source = dict(head=self.head, base=self.head, inspectionCommit=self.head, tree=self.tree, ref="refs/heads/work")
        self.scope.write_text(json.dumps(dict(schema="media-server.validation-scope.v1", release=source,
                                              base=self.head, candidate=self.head, approval120=None)))

    def seed(self, floor=None):
        options = ("--floor", str(floor), "--window", "weekly") if floor is not None else ()
        self.command("init", "acceptance", *options)
        self.command("start", "acceptance", payload=self.sample(0))

    def execute(self, action, *args, **options):
        return self.command("execution-" + action, "acceptance", *args,
                            "--record", str(self.record), "--baseline", str(self.baseline), **options)

    def approve(self, cap=2, decision="owner-message-a", code=0, area="stabilization"):
        return self.execute("approve", area, "--cap", str(cap), "--approval", decision,
                            "--scope-file", str(self.scope), code=code)

    def begin(self, run="attempt", code=0, payload="", area="stabilization"):
        return self.execute("begin", area, run, "--plan", "diagnose current candidate",
                            code=code, payload=payload)

    def sample(self, used):
        host, _ = inputs()
        now = host["observedAt"] = int(gate.time.time())
        host["rateLimitsByLimitId"]["codex"]["primary"].update(resetsAt=now + 300, usedPercent=used)
        return json.dumps(host)

    def supervisor_fixture(self, head=None, result="FAIL", suite="stabilization", duration=None, failure=None,
                           invocation="a" * 32, pgid=None):
        if suite in gate.LONGRUN_SUITES:
            prefix = "media_server_v390_" + suite.replace("-", "_") + "_"
            directory = Path(tempfile.mkdtemp(dir=self.launcher_tmp, prefix=prefix))
            output = directory / "result"
        else:
            directory = self.private / "delegated" / invocation
            directory.mkdir(mode=0o700, parents=True)
            output = self.private / ("stabilization-output-" + invocation)
        output.mkdir(mode=0o700)
        (directory / "identity.json").write_text(json.dumps(dict(id=invocation, suite=suite, output=str(output))))
        data = dict(invocationId=invocation, sourceProvenance=dict(commitSha=head or self.head, branch="work", worktreeClean=True))
        if duration:
            data["durationMinutes"] = duration
        payload = json.dumps(data) if failure is None else failure
        if payload:
            (output / "summary.json").write_text(payload)
        file = directory / "outcome.json"
        file.write_text(json.dumps(dict(id=invocation, result=result,
                                        cleanup=dict(groupAbsent=pgid is None, errors=[], pgid=pgid),
                                        resourceHold=failure is not None,
                                        summarySha256=gate.hashlib.sha256(payload.encode()).hexdigest() if failure is None else None,
                                        summaryErrors=["missing-invalid-or-foreign-summary"] if failure is not None else [],
                                        firstFailure=dict(stage="runner-exit", exitCode=17) if result == "FAIL" else None)))
        return file

    def test_approval_reservation_and_failure_remain_cumulative(self):
        self.seed()
        self.begin(code=1)
        self.approve()
        self.approve(cap=3, code=1)
        first = self.begin()
        self.assertEqual(first["areas"]["stabilization"], dict(cap=2, consumed=2, remaining=0))
        self.assertEqual(first["ownedRun"], "attempt")
        self.assertEqual(self.begin(code=4), first)
        self.begin("different", code=1)
        outcome = self.supervisor_fixture()
        finish = ("stabilization", "attempt", "--cleanup", "returned", "--observed", "actual exit 17",
                  "--evidence", str(outcome))
        self.execute("finish", *finish, "--result", "collected", code=1)
        ended = self.execute("finish", *finish, "--result", "failed")
        self.assertEqual(self.execute("finish", *finish, "--result", "failed"), ended)
        self.assertIsNone(ended["ownedRun"])
        self.begin("different", code=1)
        self.approve(cap=3, decision="owner-message-b")
        self.assertEqual(self.begin("different")["areas"]["stabilization"]["consumed"], 3)
        self.assertEqual(self.baseline.read_bytes(), self.baseline_bytes)
        records = json.loads(self.record.read_text())
        self.assertEqual(records["acceptanceRuns"][0], self.prior)
        self.assertEqual(records["acceptanceRuns"][1]["invocation"], outcome.parent.name)

    def test_scope_remote_and_usage_hold_fail_closed(self):
        self.seed(floor=50)
        self.approve()
        self.scope.write_text(self.scope.read_text() + "\n")
        self.begin(code=1, payload=self.sample(0))
        self.scope.write_text(self.scope.read_text().removesuffix("\n"))
        self.git("commit", "--allow-empty", "-qm", "different remote")
        self.git("push", "-q")
        self.git("reset", "--hard", self.head)
        self.git("update-ref", "refs/remotes/origin/work", self.head)
        self.begin(code=1, payload=self.sample(0))
        self.git("push", "--force", "-q")
        self.assertEqual(self.begin(code=3, payload=self.sample(50))["hold"], "usage")
        self.assertEqual(self.begin(code=3, payload=self.sample(0))["areas"]["stabilization"]["consumed"], 1)
        self.command("resume", payload=self.sample(0))
        self.begin(payload=self.sample(0))

    def test_collected_execution_requires_a_changed_tree_and_bound_new_approval(self):
        self.seed()
        self.approve(cap=3)
        self.begin()
        alternate = self.private / "alternate/acceptance" / self.record.name
        alternate.parent.mkdir(parents=True)
        alternate.write_bytes(self.record.read_bytes())
        self.command("execution-status", "acceptance", "--record", str(alternate), "--baseline", str(self.baseline), code=1)
        outcome = self.supervisor_fixture(result="PASS")
        self.execute("finish", "stabilization", "attempt", "--result", "collected", "--cleanup", "returned",
                     "--observed", "valid original collected", "--evidence", str(outcome))
        self.begin("new", code=1)
        (self.root / "candidate").write_text("changed fixture byte")
        self.git("add", "candidate")
        self.git("commit", "-qm", "new candidate")
        self.git("push", "-q")
        source = json.loads(self.scope.read_text())
        source["candidate"] = self.git("rev-parse", "HEAD")
        source["release"].update(head=source["candidate"], inspectionCommit=source["candidate"],
                                 tree=self.git("rev-parse", "HEAD^{tree}"))
        self.scope.write_text(json.dumps(source))
        self.begin("new", code=1)
        self.approve(cap=3, decision="owner-message-c")
        self.assertEqual(self.begin("new")["run"]["head"], source["candidate"])

    def test_protection_and_recovery_of_interrupted_reservation(self):
        self.seed()
        self.approve(cap=3)
        with gate.locked(self.private / "official.lock"):
            self.begin(code=1)
        marker = self.private / "official-active.json"
        marker.write_text("{}")
        self.begin(code=1)
        marker.unlink()
        self.begin()
        self.command("stop")
        self.execute("finish", "stabilization", "attempt", "--result", "interrupted", "--cleanup", "unconfirmed",
                     "--observed", "lost launch confirmation")
        self.begin("another", code=1)
        cleanup = self.private / "observation.log"
        cleanup.write_text("fixture owner confirmed launch never happened")
        args = ("stabilization", "attempt", "--result", "interrupted", "--cleanup", "returned", "--observed",
                "confirmed unlaunched and resources returned", "--unlaunched", "--evidence", str(cleanup))
        marker.write_text("{}")
        self.execute("finish", *args, code=1)
        marker.unlink()
        self.execute("finish", *args)
        record = json.loads(self.record.read_text())["acceptanceRuns"][-1]
        self.assertEqual(record["cleanupHistory"][0]["cleanup"], "unconfirmed")
        self.begin("another", code=3)
        self.command("resume")
        self.begin("another")

    def test_failed_replace_and_legacy_counter_mismatch(self):
        self.seed()
        original = self.record.read_bytes()
        with patch.object(gate.os, "replace", side_effect=OSError("fixture interrupted before replace")):
            with self.assertRaises(OSError):
                gate.save(self.record, {"invalid": True})
        self.assertEqual(list(self.record.parent.iterdir()), [self.record])
        self.assertEqual(self.record.read_bytes(), original)
        data = json.loads(self.baseline_bytes)
        data["executions"]["stabilization"] += 1
        self.baseline.write_text(json.dumps(data))
        self.approve(code=1)
        self.assertEqual(self.record.read_bytes(), original)

    def test_competing_reservations_charge_only_the_owner(self):
        self.seed()
        self.approve(cap=3)
        command = [sys.executable, "-B", __file__, "--fixture", "execution-begin", "run", "acceptance", "stabilization"]
        options = ["--plan", "diagnose current candidate", "--record", str(self.record), "--baseline", str(self.baseline)]
        children = [subprocess.Popen([*command, run, *options], cwd=self.root, env=self.env,
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE) for run in ("first", "second")]
        for child in children:
            child.communicate(timeout=10)
        self.assertEqual(sorted(child.returncode for child in children), [0, 1])
        observed = self.execute("status")
        self.assertIn(observed["ownedRun"], ("first", "second"))
        self.assertEqual(observed["areas"]["stabilization"]["consumed"], 2)

    def test_longrun_original_temporary_directories_and_negative_bindings(self):
        self.seed()
        scope = json.loads(self.scope.read_text())
        scope["approval120"] = dict(minutes=120, base=self.head, releaseBase=self.head, candidate=self.head,
                                    tree=self.tree, ref="refs/heads/work", scopeSha256="a" * 64)
        self.scope.write_text(json.dumps(scope))
        for duration in (30, 120):
            with self.subTest(duration=duration):
                area, suite = f"{duration}min", f"server-{duration}"
                self.approve(area=area)
                self.begin(run=area, area=area)
                outcome = self.supervisor_fixture(result="PASS", suite=suite, duration=duration,
                                                  invocation=("a" if duration == 30 else "b") * 32)
                args = (area, area, "--result", "collected", "--cleanup", "returned", "--observed", "owner exit 0")
                alias = self.private / "alias"
                alias.symlink_to(outcome.parent)
                self.execute("finish", *args, "--evidence", str(alias / outcome.name), code=1)
                alias.unlink()
                outcome.parent.chmod(0o755)
                self.execute("finish", *args, "--evidence", str(outcome), code=1)
                outcome.parent.chmod(0o700)
                summary = outcome.parent / "result/summary.json"
                raw = summary.read_bytes()
                summary.write_bytes(raw + b"\n")
                self.execute("finish", *args, "--evidence", str(outcome), code=1)
                summary.write_bytes(raw)
                if duration == 120:
                    self.execute("finish", *args, "--evidence", str(outcome), code=1)
                    self.bind_longrun(outcome)
                self.assertIsNone(self.execute("finish", *args, "--evidence", str(outcome))["ownedRun"])

    def test_historical_return_and_blocked_120_require_evidence_new_tree_and_remaining_capacity(self):
        self.seed()
        directory = self.record.parent
        invocation = "c" * 32

        def retain(name, data):
            file = directory / name
            file.parent.mkdir(exist_ok=True)
            file.write_text(json.dumps(data))
            return gate.hashlib.sha256(file.read_bytes()).hexdigest()

        originals = {}
        for name, data in (("identity.json", dict(id=invocation, suite="server-30")),
                           ("outcome.json", dict(id=invocation, result="FAIL", resourceHold=True))):
            file = "prior-original/" + name
            originals[str((directory / file).relative_to(self.root))] = retain(file, data)
        marker = retain("marker.json", dict(id=invocation, suite="server-30"))
        recovery = dict(activeHold=False, marker="marker.json", sha256=marker, reason="offline return review")
        failed = dict(area="30min", number=1, run="prior", status="failed", ended="earlier", cleanup="unconfirmed",
                      resourceHold=True, independentReview="fixture reviewer", invocation=invocation,
                      originalMap="map.json", mapSha256=retain("map.json", originals), subsequentRecovery=recovery)
        blocked = dict(area="120min", number=1, run="blocked", status="runner-pass-evidence-blocked",
                       ended="earlier", cleanup="PASS", resourceHold=False, tree=self.tree)
        feature = json.loads(self.record.read_bytes())
        feature["acceptanceRuns"].extend([failed, blocked])
        feature["officialExecutions"] = 3
        self.record.write_text(json.dumps(feature))
        baseline = json.loads(self.baseline.read_bytes())
        baseline["executions"].update({"30min": 1, "120min": 1})
        self.baseline.write_text(json.dumps(baseline))
        scope = json.loads(self.scope.read_bytes())
        scope["approval120"] = dict(minutes=120, base=self.head, releaseBase=self.head, candidate=self.head,
                                    tree=self.tree, ref="refs/heads/work", scopeSha256="a" * 64)
        self.scope.write_text(json.dumps(scope))
        self.approve(area="120min")
        self.begin(area="120min", code=1)
        feature = json.loads(self.record.read_bytes())
        feature["acceptanceRuns"][-1]["tree"] = "b" * 40
        self.record.write_text(json.dumps(feature))
        self.approve(area="120min", cap=1, decision="consumed")
        self.begin(area="120min", code=1)
        self.approve(area="120min", cap=2, decision="new decision")
        retain("marker.json", dict(id="d" * 32, suite="server-30"))
        self.begin(area="120min", code=1)
        retain("marker.json", dict(id=invocation, suite="server-30"))
        self.begin(area="120min")
        rows = json.loads(self.record.read_bytes())["acceptanceRuns"]
        self.assertEqual(rows[:-1], feature["acceptanceRuns"])
        self.assertEqual(rows[-1]["number"], 2)

    def test_direct_120_missing_scope_or_reservation_never_launches(self):
        outcomes = []
        run = SimpleNamespace(root=self.root, area=self.private, output=self.private / "unused",
                              directory=self.private, requested=None, suite="server-120", purpose=None,
                              id="a"*32, publish=outcomes.append)
        with patch.object(official_run, "OwnedSession") as launch:
            for env in ({}, {"MEDIA_SERVER_VALIDATION_SCOPE": str(self.scope)}):
                result = official_run.supervise(run, ["offline"], env)
                self.assertEqual(result["result"], "FAIL")
                self.assertEqual(result["firstFailure"]["stage"], "startup-or-observation")
            launch.assert_not_called()
        self.assertEqual(len(outcomes), 2)

    def test_scoped_120_rejects_linked_checkout_and_foreign_output_before_acquisition(self):
        linked = self.root.parent / "linked"
        self.git("worktree", "add", "-qb", "linked", str(linked))
        alias = self.private / "alias"
        alias.symlink_to(self.root.parent, target_is_directory=True)
        script = Path(official_run.__file__).resolve()
        for root, output, reason in (
                (linked, linked / ".media_server.test/result", "primary checkout"),
                (self.root, self.root.parent / "foreign", "output must be under"),
                (self.root, alias / "foreign", "output must be under")):
            command = [sys.executable, "-IB", str(script), "delegate", str(root), "server-120", str(output)]
            result = subprocess.run(command, cwd=root, capture_output=True, text=True,
                                    env=dict(self.env, MEDIA_SERVER_VALIDATION_SCOPE=str(self.scope)))
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(reason, result.stderr)
            self.assertFalse(output.exists())
            self.assertFalse((root / ".media_server.test/official-active.json").exists())
        with self.assertRaisesRegex(ValueError, "primary checkout"):
            official_run.bind_longrun_approval(SimpleNamespace(root=linked), self.scope)
        official_run.check_longrun_location(self.root, self.private / "new-result")

    def test_scoped_120_output_is_acceptable_to_finish_before_claim(self):
        self.seed()
        scope = json.loads(self.scope.read_text())
        scope["approval120"] = dict(minutes=120, base=self.head, releaseBase=self.head, candidate=self.head,
                                    tree=self.tree, ref="refs/heads/work", scopeSha256="a" * 64)
        self.scope.write_text(json.dumps(scope))
        self.approve(area="120min")
        self.begin(area="120min")
        invocation = "b" * 32
        directory = self.private / "delegated" / invocation
        directory.mkdir(mode=0o700, parents=True)
        output = self.root.parent / "foreign"
        output.mkdir(mode=0o700)
        run = SimpleNamespace(root=self.root, area=self.private, directory=directory, output=output,
                              identity={}, id=invocation, suite="server-120")
        with self.assertRaisesRegex(ValueError, "foreign 120-minute output"):
            official_run.bind_longrun_approval(run, self.scope)
        run.output = self.private / "new-result"
        run.output.mkdir(mode=0o700)
        official_run.bind_longrun_approval(run, self.scope)
        self.assertEqual(json.loads(run.claim.read_bytes())["featureFile"], str(self.record.relative_to(self.private)))
        with self.assertRaises(FileExistsError):
            official_run.bind_longrun_approval(run, self.scope)

    def bind_longrun(self, outcome):
        directory = outcome.parent
        identity = json.loads((directory / "identity.json").read_bytes())
        run = SimpleNamespace(root=self.root, area=self.private, directory=directory, output=directory / "result",
                              identity=identity, id=identity["id"], suite="server-120")
        with self.assertRaises(FileNotFoundError):
            official_run.bind_longrun_approval(run, self.private / "missing.json")
        official_run.bind_longrun_approval(run, self.scope)
        with self.assertRaises(FileExistsError):
            official_run.bind_longrun_approval(run, self.scope)
        sha = lambda raw: gate.hashlib.sha256(raw).hexdigest()
        sdk = sha(b"offline SDK")
        (directory / "sdk.json").write_text(json.dumps(dict(digest=sdk)))
        binary = self.root / "build-gst-onnx/media_server"
        runner = self.root / "scripts/internal/verify_v390_server_longrun.mjs"
        for file in (binary, runner):
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(b"offline fixture")
        auth = dict(status="approved", candidate=self.head, tree=self.tree,
                    scopeSha256=identity["scopeSha256"], approvalSha256=identity["approvalSha256"])
        dispatch = dict(invocationId=run.id, authorization=auth, command="offline", ports={},
                        sdk=sdk, settingsSha256=sha(b"offline"), binary=sha(binary.read_bytes()), runner=sha(runner.read_bytes()))
        file = run.output / "dispatch-120.json"
        file.write_text(json.dumps(dispatch))
        summary = run.output / "summary.json"
        data = dict(json.loads(summary.read_bytes()), authorization=auth, command="offline", ports={},
                    dispatchSha256=sha(file.read_bytes()))
        summary.write_text(json.dumps(data))
        measurement = run.output / "measurements/integrated-smoke.json"
        measurement.parent.mkdir()
        measurement.write_text(json.dumps(dict(schema="media-server.longrun-step-measurements.v1",
            fixture=False, invocationId=run.id, step="integrated-smoke", observed=["offline fixture"],
            sourceSha256=dict(stdout=sha(b"offline")))))
        step = dict(name="integrated-smoke", result="pass", measurements=str(measurement),
                    measurementsSha256=sha(measurement.read_bytes()))
        (run.output / "predev-summary.json").write_text(json.dumps(dict(steps=[step])))
        evidence = official_run.area_evidence(run, data)
        with self.assertRaises(ValueError):
            official_run.area_evidence(run, dict(data, authorization=dict(auth, candidate="0"*40)))
        for original in (run.claim, self.scope, binary, runner, file):
            raw = original.read_bytes()
            original.write_bytes(raw+b" ")
            with self.assertRaises(ValueError):
                official_run.area_evidence(run, data)
            original.write_bytes(raw)
        outcome.write_text(json.dumps(dict(json.loads(outcome.read_bytes()), areaEvidence=evidence,
                                           summarySha256=sha(summary.read_bytes()))))

    def test_failed_supervisor_proof_and_cleanup_recovery_freeze_original(self):
        self.seed()
        self.approve(cap=3)
        self.begin()
        outcome = self.supervisor_fixture(failure="{")
        marker = self.private / "official-active.json"
        marker.write_text(json.dumps(dict(id="b" * 32, suite="stabilization", directory=str(outcome.parent))))
        args = ("stabilization", "attempt", "--result", "failed", "--observed", "runner failed, preserve raw result")
        self.execute("finish", *args, "--cleanup", "unconfirmed", "--evidence", str(outcome), code=1)
        marker.write_text(json.dumps(dict(id="a" * 32, suite="stabilization", directory=str(outcome.parent), owner=1 << 30)))
        self.execute("finish", *args, "--cleanup", "unconfirmed", "--evidence", str(outcome))
        stored = json.loads(self.record.read_text())["acceptanceRuns"][-1]
        self.assertFalse(stored["evidence"]["sourceVerified"])
        self.assertEqual(stored["evidence"]["firstFailure"]["exitCode"], 17)
        self.assertEqual(stored["evidence"]["summarySha256"], gate.hashlib.sha256(b"{").hexdigest())
        alternate = self.supervisor_fixture(failure="", invocation="b" * 32)
        raw = self.private / "cleanup-observation.log"
        raw.write_text("fixture group absent; port and scratch returned")
        digest = gate.hashlib.sha256(raw.read_bytes()).hexdigest()
        report = self.private / "cleanup-recovery.json"
        archived = self.private / "original-supervisor-owner.json"
        archived.write_bytes(marker.read_bytes())
        marker_digest = gate.hashlib.sha256(archived.read_bytes()).hexdigest()
        proof = dict(invocationId="a" * 32, outcomeSha256=stored["evidence"]["sha256"], groupAbsent=True,
                     portsReturned=True, temporaryResourcesReturned=True, activeMarkerSha256=marker_digest,
                     observations={raw.name: digest, archived.name: marker_digest})
        report.write_text(json.dumps(proof))
        recovery = (*args, "--cleanup", "returned", "--cleanup-proof", str(report))
        with gate.locked(self.private / "official.lock"):
            self.execute("finish", *recovery, "--evidence", str(outcome), code=1)
        marker.unlink()
        self.execute("finish", *recovery, "--evidence", str(alternate), code=1)
        self.execute("finish", *args, "--cleanup", "unconfirmed", "--evidence", str(alternate), code=1)
        raw.write_text("edited cleanup observation")
        self.execute("finish", *recovery, "--evidence", str(outcome), code=1)
        raw.write_text("fixture group absent; port and scratch returned")
        self.execute("finish", *recovery, "--evidence", str(outcome))
        finalized = json.loads(self.record.read_text())["acceptanceRuns"][-1]
        self.assertEqual(finalized["evidence"], stored["evidence"])
        self.assertEqual(finalized["cleanupHistory"][0]["cleanup"], "unconfirmed")
        self.assertIsNotNone(finalized["cleanupProof"])

    def test_exact_stale_marker_is_released_after_supervisor_exits(self):
        self.seed()
        self.approve()
        self.begin()
        outcome = self.supervisor_fixture(failure="")
        marker = self.private / "official-active.json"
        archived = self.private / "original-supervisor-owner.json"
        report = self.private / "cleanup-recovery.json"
        observations = self.private / "resource-observations.log"
        observations.write_text("fixture resource cleanup verified")
        args = ("stabilization", "attempt", "--result", "failed", "--observed", "missing producer summary",
                "--evidence", str(outcome))
        with subprocess.Popen([sys.executable, "-c", "import sys; sys.stdin.read()"], stdin=subprocess.PIPE) as owner:
            marker.write_text(json.dumps(dict(id="a" * 32, suite="stabilization", directory=str(outcome.parent), owner=owner.pid)))
            archived.write_bytes(marker.read_bytes())
            marker_digest = gate.hashlib.sha256(archived.read_bytes()).hexdigest()
            self.execute("finish", *args, "--cleanup", "unconfirmed")
            report.write_text(json.dumps(dict(invocationId="a" * 32, outcomeSha256=gate.hashlib.sha256(outcome.read_bytes()).hexdigest(),
                                              groupAbsent=True, portsReturned=True, temporaryResourcesReturned=True,
                                              activeMarkerSha256=marker_digest, observations={archived.name: marker_digest,
                                              observations.name: gate.hashlib.sha256(observations.read_bytes()).hexdigest()})))
            try:
                self.execute("finish", *args, "--cleanup", "returned", "--cleanup-proof", str(report), code=1)
                self.assertTrue(marker.exists())
            finally:
                owner.communicate(timeout=5)
        self.execute("finish", *args, "--cleanup", "returned", "--cleanup-proof", str(report))
        self.assertFalse(marker.exists())
        self.assertEqual(gate.hashlib.sha256(archived.read_bytes()).hexdigest(), marker_digest)

    def test_missing_summary_cannot_clear_live_process_group_or_become_unlaunched(self):
        self.seed()
        self.approve()
        self.begin()
        outcome = self.supervisor_fixture(failure="", pgid=os.getpgrp())
        claims = self.private / "claim.log"
        claims.write_text("fixture claimed no start")
        self.execute("finish", "stabilization", "attempt", "--result", "interrupted", "--cleanup", "returned",
                     "--unlaunched", "--observed", "claimed unlaunched", "--evidence", str(claims), code=1)
        args = ("stabilization", "attempt", "--result", "failed", "--observed", "missing producer summary",
                "--evidence", str(outcome))
        self.execute("finish", *args, "--cleanup", "unconfirmed")
        recorded = json.loads(self.record.read_text())["acceptanceRuns"][-1]
        self.assertIsNone(recorded["evidence"]["summarySha256"])
        proof = self.private / "claimed-cleanup.json"
        proof.write_text(json.dumps(dict(invocationId="a" * 32, outcomeSha256=recorded["evidence"]["sha256"],
                                         groupAbsent=True, portsReturned=True, temporaryResourcesReturned=True,
                                         observations={claims.name: gate.hashlib.sha256(claims.read_bytes()).hexdigest()})))
        self.execute("finish", *args, "--cleanup", "returned", "--cleanup-proof", str(proof), code=1)
        self.assertEqual(self.execute("status")["ownedRun"], "attempt")

    def test_owned_execution_blocks_unit_exit_and_new_reservations(self):
        self.command("init", "acceptance", "later")
        self.command("start", "acceptance")
        self.approve(cap=3)
        self.begin()
        self.command("blocked", "acceptance", "--reason", "technical")
        self.command("defer", "acceptance", code=1)
        self.command("start", "later", code=1)
        self.command("reviewed", "acceptance", self.head, code=1)
        self.command("unblock", "acceptance")
        self.begin("another", code=1)
        path, = (self.private / "development-units").glob("*/current.json")
        state = json.loads(path.read_text())
        state.update(phase="reviewed", reviewed=self.head)
        path.write_text(json.dumps(state))
        self.command("published", "acceptance", code=1)
        self.assertEqual(self.command("status")["unit"], "acceptance")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--fixture"]:
        sys.argv = [str(SCRIPT), *sys.argv[2:]]
        with patch.object(Path, "home", return_value=Path.cwd() / "fixture-home"):
            runpy.run_path(str(SCRIPT), run_name="__main__")
    else:
        unittest.main(verbosity=2)
