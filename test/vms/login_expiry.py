#!/usr/bin/env python3
"""파일 용도: 제품 실행파일의 설정을 격리해 라이브 만료와 검색·녹화 등 비활동 화면의 유휴 만료를 확인한다."""

from pathlib import Path
import argparse
import shlex
import subprocess
import sys
import tempfile

from media_start_order import ROOT, bind_binary


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("build", type=Path)
    parser.add_argument("--idle", action="store_true")
    parser.add_argument("--playback", action="store_true", help="검색·녹화의 6초 유휴 만료와 세션 조회 검사")
    args = parser.parse_args()
    if args.playback and not args.idle:
        parser.error("--playback requires --idle")
    build = args.build.resolve(strict=True)
    setting = "IDLE_TIMEOUT_SECONDS=6" if args.idle else "TTL_SECONDS=20"
    suite = "login-idle" if args.idle else "login-expiry"
    with tempfile.TemporaryDirectory(prefix="vms-login-expiry-") as folder:
        wrapper = Path(folder) / "media_server"
        wrapper.write_text(f'#!/bin/sh\nexport MEDIA_SERVER_AUTH_SESSION_{setting}\n'
                           f'exec {shlex.quote(str(build / "media_server"))} "$@"\n')
        wrapper.chmod(0o700)
        if args.playback:
            suite = "playback-idle"
            (wrapper.parent / "libmedia_server_runtime.a").symlink_to(build / "libmedia_server_runtime.a")
        bind_binary(build, wrapper)
        return subprocess.run(["node", str(ROOT / "test/vms/live_search_focus.mjs"),
                               suite, str(wrapper)], cwd=ROOT).returncode


if __name__ == "__main__":
    sys.exit(main())
