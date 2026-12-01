#!/usr/bin/env python3
"""파일 용도: 버전 종료 전후에 승인한 파일 자원과 원격 복원 정의를 읽기 전용으로 대조한다."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys


# 제품·검증 입력의 최소 범위다. 기능별 필수 입력은 승인한 계획에서 추가한다.
DEFINITIONS = (
    "src", "include", "CMakeLists.txt", "server.sh", "probe.py", "scripts", "config",
    "packaging/native-memory", "packaging/linux", "test/fixtures", "docs/source-archive-inputs.json",
    "docs/sample-fixture-provenance.md", "THIRD_PARTY_NOTICES.md", "LICENSE",
    "packaging/linux/Dockerfile", "packaging/linux/compose.yaml", "packaging/linux/fetch_inputs.py",
    "packaging/linux/debian-amd64.lock.json", "packaging/linux/debian-native-amd64.supplement.json",
    "packaging/native-memory/install-media-sdk.sh", "packaging/native-memory/restore-inputs.json",
    "scripts/internal/prepare_v430_siglip2.py", "scripts/fixtures/v430-siglip2-retrieval.json",
    "config/third_party_attribution.json",
)
PROTECTED = {"source", "private-input", "shared", "evidence"}
DISPOSABLE = {"dependency", "byproduct"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_record(path, expected):
    require(path.is_absolute() and path.resolve() == path and path.is_file(), "unsafe evidence path")
    raw = path.read_bytes()
    require(digest(raw) == expected, "record digest differs")
    return json.loads(raw)


def relative(value):
    p = Path(value)
    require(value and not p.is_absolute() and str(p) == value and
            p.parts and ".." not in p.parts and ".git" not in p.parts, "unsafe relative path")
    return p


def git(repo, *args):
    return subprocess.check_output(["git", "-C", repo, *args], stderr=subprocess.DEVNULL)


def published_file(repo, released, name):
    entry = git(repo, "--literal-pathspecs", "ls-tree", "-z", released, "--", name)
    require(entry.startswith((b"100644 blob ", b"100755 blob ")), "published regular file required: "+name)
    raw = git(repo, "show", released+":"+name)
    require(not raw.startswith(b"version https://git-lfs.github.com/spec/v1\n"), "external file bytes required: "+name)
    return raw


def published_definitions(repo, plan):
    version, tip = plan["version"], plan["tip"]
    require(re.fullmatch(r"v\d+\.\d+\.\d+", version) and re.fullmatch(r"[0-9a-f]{40}", tip), "invalid version or tip")
    tag = "refs/tags/" + version
    refs = {ref: oid for oid, ref in (line.split() for line in
            git(repo, "ls-remote", "--exit-code", "origin", "refs/heads/main", tag, tag+"^{}").decode().splitlines())}
    main, released = refs["refs/heads/main"], refs[tag+"^{}"]
    require(git(repo, "cat-file", "-t", refs[tag]).strip() == b"tag" and
            git(repo, "rev-parse", refs[tag]+"^{commit}").decode().strip() == released, "release tag differs")
    git(repo, "merge-base", "--is-ancestor", tip, released)
    git(repo, "merge-base", "--is-ancestor", released, main)
    paths = sorted({str(relative(p)) for p in (*DEFINITIONS, *plan["definitions"])})
    for name in paths:
        tree = git(repo, "--literal-pathspecs", "ls-tree", "-r", "-z", released, "--", name)
        require(tree, "required input absent in published release: "+name)
        require(all(row.startswith((b"100644 blob ", b"100755 blob ")) for row in tree.split(b"\0") if row),
                "external or linked definition requires separate resolution: "+name)
    git(repo, "--literal-pathspecs", "diff", "--exit-code", "--quiet", released, "--", *paths)
    extra = git(repo, "--literal-pathspecs", "ls-files", "--others", "--exclude-standard", "-z", "--", *paths)
    require(not extra, "unpublished input in required scope")
    # 명시한 입력은 ignore 규칙에 상관없이 Git 원본이 있어야 한다.
    return released


def identity(path, owned=False):
    """파일은 SHA-256, 디렉터리는 정렬된 상대 경로·모드·파일 지문의 SHA-256을 쓴다."""
    initial = path.lstat()
    device = initial.st_dev

    def visit(item):
        if owned:
            require(item.name != ".git" and not item.is_mount(), "registered checkout or mount")
        info = item.lstat()
        require(info.st_dev == device, "cross-device resource")
        if owned:
            require(info.st_uid == os.getuid() and not info.st_mode & 0o022, "unconfirmed resource owner or mode")
        if stat.S_ISDIR(info.st_mode):
            rows = [(p.name, *visit(p)) for p in sorted(item.iterdir())]
            value = digest(json.dumps(rows, ensure_ascii=True, separators=(",", ":")).encode())
        else:
            require(stat.S_ISREG(info.st_mode) and (not owned or info.st_nlink == 1), "linked or special resource")
            h = hashlib.sha256()
            with item.open("rb") as stream:
                opened = os.fstat(stream.fileno())
                require((info.st_dev, info.st_ino) == (opened.st_dev, opened.st_ino), "resource replaced")
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    h.update(block)
            value = h.hexdigest()
        end = item.lstat()
        require((info.st_ino, info.st_dev, info.st_mode, info.st_ctime_ns) ==
                (end.st_ino, end.st_dev, end.st_mode, end.st_ctime_ns), "resource changed during inspection")
        return stat.S_IMODE(info.st_mode) | stat.S_IFMT(info.st_mode), value

    mode, checksum = visit(path)
    return {"dev": device, "ino": initial.st_ino, "mode": mode, "sha256": checksum}


def outside(record, root):
    path = Path(record["file"])
    require(not path.is_relative_to(root), "evidence inside cleanup scope")
    return read_record(path, record["sha256"])


def eligible(repo, root, name, row, observed, plan, released):
    receipt = outside(row["producer"], root)
    require(receipt["version"] == plan["version"] and receipt["root"] == str(root) and
            receipt["path"] == name and receipt["identity"] == observed and receipt["consumer"] == row["consumer"] and
            row["consumer"] and receipt["kind"] == row["kind"], "producer ownership differs")
    path = root / name
    require(path != repo and not repo.is_relative_to(path), "checkout overlaps cleanup")
    if path.is_relative_to(repo):
        rel = str(path.relative_to(repo))
        require(not git(repo, "--literal-pathspecs", "ls-files", "-z", "--", rel), "tracked project content")
        git(repo, "check-ignore", "-q", "--", rel)
    if row["kind"] == "dependency":
        proof = outside(row["restore"], root)
        recipe = str(relative(proof["recipe"]))
        require(proof["release"] == released and proof["resourceSha256"] == observed["sha256"] and
                proof["result"] == "restored-and-verified" and proof["source"] and proof["license"] and
                proof["verification"] and proof["platform"], "restore evidence incomplete")
        blob = published_file(repo, released, recipe)
        require(blob and digest(blob) == proof["recipeSha256"], "restore definition differs")
        require(proof["access"] in ("public", "restricted"), "unknown restore access")
        if proof["access"] == "restricted":
            backup = Path(proof["privateInput"])
            require(backup.is_absolute() and backup.resolve() == backup and not backup.is_relative_to(root) and
                    backup.is_file() and identity(backup)["sha256"] == proof["privateInputSha256"],
                    "private restoration input unavailable")


def inspect(repo, plan, plan_hash, before=None, cleanup_exit=None):
    root = Path(plan["root"])
    require(repo == Path(os.fsdecode(git(repo, "rev-parse", "--show-toplevel")).strip()).resolve(), "select checkout root")
    require(root.is_absolute() and root.resolve() == root and root.is_dir() and
            root not in (repo, Path.home(), Path("/")) and not repo.is_relative_to(root) and
            not Path.home().is_relative_to(root) and ".git" not in root.parts and
            root.stat().st_uid == os.getuid() and not root.stat().st_mode & 0o022, "unsafe scope root")
    released = published_definitions(repo, plan)
    rows = plan["resources"]
    require(isinstance(rows, list) and rows, "empty inventory")
    entries = {str(relative(row["path"])): row for row in rows}
    require(len(entries) == len(rows), "duplicate resource")
    # 전용 루트에 계획하지 않은 파일이 있으면 정리 완료를 보고할 수 없다.
    def covered(directory):
        for path in directory.iterdir():
            name = str(path.relative_to(root))
            if name in entries:
                continue
            if not path.is_symlink() and path.is_dir() and any(n.startswith(name+"/") for n in entries):
                yield from covered(path)
            else:
                yield name

    unknown = sorted(covered(root))
    prior = {}
    if before is not None:
        require(before["planSha256"] == plan_hash and before["release"] == released and
                before["phase"] == "plan" and before["result"] == "ready-for-separate-approval" and
                before["rootIdentity"] == [root.stat().st_dev, root.stat().st_ino], "invalid prior observation")
        prior = before["resources"]
        require(set(prior) == set(entries) and isinstance(cleanup_exit, int), "missing prior resource or exit")
    result = {}
    for name, row in entries.items():
        p = root / name
        kind = row["kind"]
        try:
            require(p.parent.resolve() == p.parent, "linked ancestor")
            if prior and prior[name]["state"] == "candidate" and not os.path.lexists(p):
                eligible(repo, root, name, row, prior[name]["identity"], plan, released)
                result[name] = {"state": "absent"}
                continue
            require(os.path.lexists(p), "missing resource")
            if kind in PROTECTED:
                # 공유 원본은 파일 모드나 고유 링크 수로 프로젝트 소유를 추정하지 않는다.
                observed = identity(p)
                if kind == "source":
                    definition = str(relative(row["definition"]))
                    require(p.is_file() and digest(published_file(repo, released, definition)) == observed["sha256"],
                            "required source bytes not published")
                if prior:
                    require(prior[name]["identity"] == observed, "protected identity changed")
                result[name] = {"state": "protected", "identity": observed}
                continue
            require(kind in DISPOSABLE, "unknown ownership")
            require(not any(k.startswith(name+"/") or name.startswith(k+"/") for k in entries if k != name),
                    "overlapping resource scopes")
            require(p.lstat().st_dev == root.stat().st_dev, "different resource device")
            observed = identity(p, owned=True)
            eligible(repo, root, name, row, observed, plan, released)
            result[name] = {"state": "remaining" if prior else "candidate", "identity": observed}
        except (KeyError, ValueError, OSError, subprocess.CalledProcessError) as error:
            result[name] = {"state": "hold", "reason": str(error)}
    held = unknown or any(r["state"] in ("hold", "remaining") for r in result.values())
    free = shutil.disk_usage(root).free
    status = ("incomplete" if held or cleanup_exit else "cleanup-verified") if prior else (
        "hold" if held else "ready-for-separate-approval")
    return {"phase": "after" if prior else "plan", "planSha256": plan_hash, "release": released,
            "rootIdentity": [root.stat().st_dev, root.stat().st_ino], "resources": result, "unlisted": unknown,
            "freeBytes": free, "freeBytesChange": free-before["freeBytes"] if prior else None,
            "cleanupExit": cleanup_exit, "result": status}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("--plan-sha256", required=True)
    parser.add_argument("--repo", type=Path, default=Path.cwd())
    parser.add_argument("--before", type=Path)
    parser.add_argument("--before-sha256")
    parser.add_argument("--cleanup-exit", type=int)
    args = parser.parse_args()
    try:
        require((args.before is None) == (args.before_sha256 is None) == (args.cleanup_exit is None),
                "after inspection needs a pinned plan result and the cleanup exit")
        plan = read_record(args.plan.absolute(), args.plan_sha256)
        root = Path(plan["root"])
        require(not args.plan.absolute().is_relative_to(root), "plan inside cleanup scope")
        prior = outside({"file": str(args.before.absolute()), "sha256": args.before_sha256}, root) if args.before else None
        report = inspect(args.repo.resolve(), plan, args.plan_sha256, prior, args.cleanup_exit)
        print(json.dumps(report, ensure_ascii=False, sort_keys=True))
        return 0 if report["result"] in ("ready-for-separate-approval", "cleanup-verified") else 1
    except (KeyError, TypeError, ValueError, OSError, subprocess.CalledProcessError) as error:
        print(json.dumps({"result": "hold", "reason": str(error)}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
