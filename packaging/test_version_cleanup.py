"""파일 용도: 합성 원격·복원 증거·버전 전용 경로에서 종료 계획과 사후 상태를 검증한다."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from version_cleanup import DEFINITIONS, identity
from linux.fetch_inputs import locked_packages


TOOL = Path(__file__).resolve().with_name("version_cleanup.py")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def write_record(file, data):
    raw = json.dumps(data).encode()
    file.write_bytes(raw)
    return {"file": str(file), "sha256": sha(raw)}


class VersionCleanup(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.area = Path(tmp.name).resolve()
        self.repo = self.area / "checkout"
        self.root = self.area / "owned"
        self.repo.mkdir()
        self.root.mkdir(mode=0o700)
        # 로컬 bare fixture에만 원격 브랜치와 annotated tag를 만든다.
        self.env = dict(os.environ, GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull,
                        GIT_AUTHOR_NAME="Fixture", GIT_COMMITTER_NAME="Fixture",
                        GIT_AUTHOR_EMAIL="fixture@example.invalid", GIT_COMMITTER_EMAIL="fixture@example.invalid")
        self.git("init", "-q", "-b", "main")
        for name in DEFINITIONS:
            p = self.repo / name
            if name in ("src", "include", "scripts", "config", "packaging/native-memory", "packaging/linux", "test/fixtures"):
                p = p / "source"
            p.parent.mkdir(exist_ok=True, parents=True)
            p.write_bytes(b"published")
        self.git("add", ".")
        self.git("commit", "-qm", "fixture")
        self.head = self.git("rev-parse", "HEAD")
        self.git("tag", "-a", "v1.0.0", "-m", "fixture")
        bare = self.area / "origin.git"
        self.git("clone", "--bare", "-q", str(self.repo), str(bare))
        self.git("remote", "add", "origin", str(bare))
        self.plan = {"version": "v1.0.0", "tip": self.head, "root": str(self.root),
                     "definitions": ["src/source"], "resources": []}
        for kind, name in (("source", "definition"), ("byproduct", "build"), ("dependency", "sdk"),
                           ("private-input", "private"), ("evidence", "first-failure"), ("shared", "original")):
            p = self.root / name
            p.write_bytes(b"published" if kind == "source" else name.encode())
            row = {"path": name, "kind": kind}
            if kind == "source":
                row["definition"] = "src/source"
            if kind in ("byproduct", "dependency"):
                receipt = dict(root=str(self.root), version="v1.0.0", path=name, kind=kind,
                               identity=identity(p), consumer="CMake")
                row.update(consumer="CMake", producer=write_record(self.area/(name+".receipt"), receipt))
            if kind == "dependency":
                proof = dict(release=self.head, resourceSha256=sha(p.read_bytes()), result="restored-and-verified",
                             source="fixture supplier", license="fixture only", verification="component hash",
                             platform="fixture", recipe="src/source", recipeSha256=sha(b"published"), access="public")
                row["restore"] = write_record(self.area/"recovery", proof)
            self.plan["resources"].append(row)

    def git(self, *args):
        return subprocess.check_output(["git", "-C", self.repo, *args], env=self.env, stderr=subprocess.PIPE).decode().strip()

    def run_tool(self, *args, expected=0):
        record = write_record(self.area/"plan.json", self.plan)
        r = subprocess.run([sys.executable, "-B", TOOL, record["file"], "--plan-sha256", record["sha256"],
                            "--repo", self.repo, *args], env=self.env, capture_output=True, text=True)
        self.assertEqual(r.returncode, expected, r.stderr+r.stdout)
        return json.loads(r.stdout)

    def test_before_partial_interrupted_and_finished(self):
        result = self.run_tool()
        self.assertEqual({k for k,v in result["resources"].items() if v["state"] == "candidate"}, {"build", "sdk"})
        self.assertTrue(all(self.root.joinpath(k).exists() for k in result["resources"]))
        prior = write_record(self.area/"before", result)
        args = ["--before", prior["file"], "--before-sha256", prior["sha256"], "--cleanup-exit"]
        (self.root/"build").unlink()
        self.assertEqual(self.run_tool(*args, "1", expected=1)["resources"]["sdk"]["state"], "remaining")
        (self.root/"sdk").unlink()
        self.assertEqual(self.run_tool(*args, "130", expected=1)["result"], "incomplete")
        self.assertEqual(self.run_tool(*args, "0")["result"], "cleanup-verified")
        (self.root/"first-failure").write_bytes(b"changed")
        self.assertEqual(self.run_tool(*args, "0", expected=1)["resources"]["first-failure"]["state"], "hold")

    def test_unpublished_or_missing_input(self):
        (self.repo/"src/local-only").write_text("required")
        self.assertIn("unpublished", self.run_tool(expected=1)["reason"])
        (self.repo/"src/local-only").unlink()
        self.plan["definitions"].append("ignored-but-required")
        self.assertIn("absent", self.run_tool(expected=1)["reason"])

    def test_unknown_ownership_or_broken_restore(self):
        self.plan["resources"][1]["consumer"] = "unknown"
        (self.area/"recovery").unlink()
        (self.root/"extra").mkdir()
        report = self.run_tool(expected=1)
        self.assertEqual(report["unlisted"], ["extra"])
        self.assertTrue(all(report["resources"][n]["state"]=="hold" for n in ["build","sdk"]))

    def test_alias_and_nested_protected_data(self):
        p = self.root/"build"
        p.unlink()
        p.mkdir()
        shared = p/"shared"
        os.link(self.root/"original", shared)
        self.plan["resources"].append({"path":"build/shared","kind":"shared"})
        report = self.run_tool(expected=1)
        self.assertEqual(report["resources"]["build"]["state"], "hold")
        self.assertEqual(report["resources"]["build/shared"]["state"], "protected")
        self.plan["resources"].pop()
        self.assertIn("linked", self.run_tool(expected=1)["resources"]["build"]["reason"])
        shared.unlink()
        shared.symlink_to(self.root/"first-failure")
        self.assertEqual(self.run_tool(expected=1)["resources"]["build"]["state"], "hold")

    def test_restricted_input_and_release_identity(self):
        file = self.area/"recovery"
        proof = json.loads(file.read_bytes())
        proof.update(access="restricted",privateInput=str(self.area/"missing"),privateInputSha256=sha(b"private"))
        self.plan["resources"][2]["restore"] = write_record(file, proof)
        self.assertEqual(self.run_tool(expected=1)["resources"]["sdk"]["state"], "hold")
        (self.area/"missing").write_bytes(b"private")
        self.assertEqual(self.run_tool()["resources"]["sdk"]["state"], "candidate")
        self.plan["tip"]="f"*40
        self.assertEqual(self.run_tool(expected=1)["result"], "hold")

    def test_private_restore_proof_still_needed_after_removal(self):
        proof_file = self.area/"recovery"
        proof = json.loads(proof_file.read_bytes())
        backup = self.area/"licensed-source"
        backup.write_bytes(b"original")
        proof.update(access="restricted", privateInput=str(backup), privateInputSha256=sha(b"original"))
        self.plan["resources"][2]["restore"] = write_record(proof_file, proof)
        before = write_record(self.area/"before", self.run_tool())
        (self.root/"sdk").unlink()
        (self.root/"build").unlink()
        backup.unlink()
        result = self.run_tool("--before", before["file"], "--before-sha256", before["sha256"],
                               "--cleanup-exit", "0", expected=1)
        self.assertEqual(result["resources"]["sdk"]["state"], "hold")

    def test_restoration_definitions_match_consumers(self):
        native = TOOL.parent/"native-memory"
        pins = json.loads((native/"restore-inputs.json").read_bytes())
        cmake = (native/"ort-offline-inputs.cmake").read_text()
        sources = {line.split("(")[1].split()[0] for line in cmake.splitlines() if line.startswith("bind_ort_source(")}
        self.assertEqual(set(pins["ortOfflineSources"]), sources-{"onnx"})
        for row in pins["ortOfflineSources"].values():
            self.assertRegex(row["sha256"], r"^[a-f0-9]{64}$")
            self.assertTrue(row["url"].startswith("https://"))
        self.assertTrue((TOOL.parents[1]/pins["consumer"]).is_file())
        self.assertEqual(pins["sourceArchiveSha256"]["ffmpeg-8.0.1.tar.xz"],
                         "05ee0b03119b45c0bdb4df654b96802e909e0a752f72e4fe3794f487229e5a41")
        self.assertIn("30128782ec2a5b0595723b21ee6be29adc2959a97fbff2b7cf5f582d28a5464b",
                      (TOOL.parent/"linux/Dockerfile").read_text())

    def test_amd64_native_inputs(self):
        base = locked_packages("amd64")
        native = locked_packages("amd64", native=True)
        self.assertEqual((len(base), len(native)), (746, 871))
        self.assertTrue(all(native[k] == v for k,v in base.items()))
        with self.assertRaises(ValueError):
            locked_packages("arm64", native=True)


if __name__ == "__main__":
    unittest.main()
