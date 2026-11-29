#!/usr/bin/env python3
# 파일 용도: 허가된 로컬 원본을 seed matrix 지문과 대조해 비공개 UI 재현 경로에 배치한다.

import argparse
import hashlib
import json
import os
from pathlib import Path
import secrets
import stat
import sys

ROOT = Path(__file__).resolve().parents[2]
NAME = "va_tracking_event_long_1280x720_30fps_h264.mp4"
MATRIX = ROOT / "test/fixtures/manual_ui_fulltest_va_seed_matrix.json"


def checked_bytes(stream, size, digest):
    data = stream.read(size + 1)
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("fixture size or SHA-256 mismatch")
    return data


def regular_input(name, directory=None):
    fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise ValueError("expected a regular file")
    return os.fdopen(fd, "rb")


def install(directory, data, size, digest):
    # 같은 디렉터리에서 검증된 바이트만 게시하고, 기존 파일은 덮어쓰지 않는다.
    temporary = ".reentry-" + secrets.token_hex(16)
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=directory)
    try:
        with os.fdopen(fd, "wb") as pending:
            pending.write(data)
        try:
            os.link(temporary, NAME, src_dir_fd=directory, dst_dir_fd=directory)
        except FileExistsError:
            pass
        with regular_input(NAME, directory) as installed:
            checked_bytes(installed, size, digest)
    finally:
        os.unlink(temporary, dir_fd=directory)


def main():
    parser = argparse.ArgumentParser(description="Provision the pinned private re-entry fixture from an authorized local source.")
    parser.add_argument("source", help="local file, or - for a local byte stream on stdin")
    args = parser.parse_args()
    matrix = json.loads(MATRIX.read_text(encoding="utf-8"))
    row, = (item for item in matrix["sources"] if item["id"] == "ui-file-va-tracking-long")
    if row["localPath"] != "video/imports/" + NAME:
        raise ValueError("seed matrix destination mismatch")
    size, digest = row["fixtureSizeBytes"], row["fixtureSha256"]
    if args.source == "-":
        data = checked_bytes(sys.stdin.buffer, size, digest)
    else:
        with regular_input(args.source) as source:
            data = checked_bytes(source, size, digest)
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    video = os.open(ROOT / "video", flags)
    try:
        directory = os.open("imports", flags, dir_fd=video)
        try:
            install(directory, data, size, digest)
        finally:
            os.close(directory)
    finally:
        os.close(video)
    print(f"Verified private re-entry fixture: {size} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError) as error:
        # 입력 경로에는 작업자 정보가 있을 수 있으므로 오류 종류와 검증 결과만 출력한다.
        sys.exit(str(error) if isinstance(error, ValueError) else type(error).__name__)
