#!/usr/bin/env python3
"""파일 용도: 등록한 게시 입력으로 원본 런타임과 시청자 브라우저 검사를 연결한다."""

import argparse
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile

from media_start_order import ROOT, bind_binary, make_assignment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path)
    build = parser.parse_args().build.resolve(strict=True)
    targets = build / "CMakeFiles"
    flags = (targets / "media_server_runtime.dir/flags.make").read_text()
    link = shlex.split((targets / "media_server.dir/link.txt").read_text())
    entry = "CMakeFiles/media_server.dir/src/main.cpp.o"
    if link.count(entry) != 1 or link.count("-o") != 1 or link[link.index("-o")+1] != "media_server":
        raise ValueError("expected the CMake Unix Makefiles server recipe")
    with tempfile.TemporaryDirectory(prefix="dashboard-sources-") as path:
        binary = Path(path) / "media_server"
        obj = Path(path) / "fixture.o"
        options = [token for field in ("CXX_DEFINES", "CXX_INCLUDES", "CXX_FLAGS")
                   for token in shlex.split(make_assignment(flags, field))]
        subprocess.run([link[0], *options, "-c", str(Path(__file__).resolve().with_suffix(".cpp")),
                        "-o", str(obj)], cwd=build, check=True)
        link[link.index(entry)] = str(obj)
        link[link.index("-o")+1] = str(binary)
        subprocess.run(link, cwd=build, check=True)
        bind_binary(build, binary)
        return subprocess.run(["node", str(ROOT / "test/vms/live_search_focus.mjs"),
                               "disconnected", str(binary)], cwd=ROOT).returncode


if __name__ == "__main__":
    sys.exit(main())
