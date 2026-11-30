#!/usr/bin/env python3
# 파일 용도: 공개 Linux 설치용 Microsoft NuGet에서 대상 ABI의 헤더·라이브러리와 고지를 배치한다.
import filecmp
import os
from pathlib import Path
import shutil
import sys
import tempfile
import zipfile


def install(package, root, architecture, version):
    abi = {"x86_64": "x64", "aarch64": "arm64", "arm64": "arm64"}[architecture]
    version_dir = root / f"onnxruntime-{version}-{abi}"
    alias = root / "onnxruntime"
    if os.path.lexists(alias) and (not alias.is_symlink() or os.readlink(alias) != version_dir.name):
        raise ValueError("existing ONNX Runtime prefix belongs to another installation")
    with tempfile.TemporaryDirectory(dir=root) as work:
        stage = Path(work) / "install"
        with zipfile.ZipFile(package) as archive:
            members = {}
            for entry in archive.namelist():
                parent, _, name = entry.rpartition("/")
                if parent == "build/native/include" and name.endswith(".h"):
                    members["include/" + name] = entry
            for name in ["libonnxruntime.so", "libonnxruntime_providers_shared.so"]:
                members["lib/" + name] = f"runtimes/linux-{abi}/native/{name}"
            members.update({"LICENSE": "LICENSE", "ThirdPartyNotices.txt": "ThirdPartyNotices.txt"})
            if not {"include/onnxruntime_cxx_api.h", "include/onnxruntime_c_api.h"} <= members.keys():
                raise ValueError("required ONNX Runtime headers missing")
            for local, entry in members.items():
                target = stage / local
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(entry) as src, target.open("xb") as dst:
                    shutil.copyfileobj(src, dst)
        soname = "lib/libonnxruntime.so.1"
        (stage / soname).symlink_to("libonnxruntime.so")
        if os.path.lexists(version_dir):
            if version_dir.is_symlink() or not version_dir.is_dir():
                raise ValueError("invalid existing ONNX Runtime prefix")
            actual = sorted(p.relative_to(version_dir) for p in version_dir.rglob("*"))
            expected = sorted(p.relative_to(stage) for p in stage.rglob("*"))
            if actual != expected:
                raise ValueError("cached ONNX Runtime file set differs from verified package")
            for path in expected:
                src, dst = stage / path, version_dir / path
                if src.is_symlink():
                    valid = dst.is_symlink() and os.readlink(src) == os.readlink(dst)
                elif src.is_dir():
                    valid = dst.is_dir() and not dst.is_symlink()
                else:
                    valid = dst.is_file() and not dst.is_symlink() and filecmp.cmp(src, dst, shallow=False)
                if not valid:
                    raise ValueError("cached ONNX Runtime differs from verified package")
        else:
            stage.rename(version_dir)
        if not os.path.lexists(alias):
            alias.symlink_to(version_dir.name)


if __name__ == "__main__":
    install(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4])
