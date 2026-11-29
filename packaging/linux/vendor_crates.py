# 파일 용도: 검증한 Cargo.lock으로 Cargo 디렉터리 소스를 구성한다.
"""검증한 Cargo.lock으로 Cargo directory source를 구성한다."""
import hashlib
import json
import os
import shutil
import sys
import tarfile
import tomllib
from pathlib import Path, PurePosixPath

def unpack(entry, archive_dir, destination):
    name = entry["name"] + "-" + entry["version"]
    archive_path = archive_dir / (name + ".crate")
    with archive_path.open("rb") as reader:
        if hashlib.file_digest(reader,"sha256").hexdigest() != entry["checksum"]:
            raise ValueError("Rust crate checksum " + name)
    root = destination / name
    root.mkdir()
    hashes = {}
    with tarfile.open(archive_path) as archive:
        for member in archive:
            full = PurePosixPath(member.name)
            if full.is_absolute() or ".." in full.parts or full.parts[0] != name:
                raise ValueError("unexpected crate path " + member.name)
            rel = full.relative_to(name)
            path = root / rel
            if member.isdir():
                path.mkdir(parents=True, exist_ok=True)
                continue
            if not member.isfile() or rel.as_posix() == ".cargo-checksum.json":
                raise ValueError("unexpected crate entry " + member.name)
            path.parent.mkdir(parents=True, exist_ok=True)
            with archive.extractfile(member) as src, path.open("xb") as out:
                shutil.copyfileobj(src,out)
            os.chmod(path, 0o755 if member.mode & 0o111 else 0o644)
            with path.open("rb") as inp:
                hashes[rel.as_posix()] = hashlib.file_digest(inp,"sha256").hexdigest()
    (root/".cargo-checksum.json").write_text(json.dumps({"files":hashes, "package":entry["checksum"]}))

if __name__ == "__main__":
    source, directory, target = map(Path,sys.argv[1:])
    target.mkdir()
    for entry in tomllib.loads(source.read_text())["package"]:
        if entry.get("source"):
            if entry["source"] != "registry+https://github.com/rust-lang/crates.io-index":
                raise ValueError("unexpected source")
            unpack(entry,directory,target)

