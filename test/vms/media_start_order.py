#!/usr/bin/env python3
"""파일 용도: 격리 서버의 영상 생성과 로그인 종료 순서를 고정해 반환을 확인한다."""

import argparse
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts/internal"))
from recording_build_freshness import make_assignment


RUNTIME = ROOT / "src/ingress/webrtc_http_server_runtime.cpp"
OFFER = re.compile(
    r"^(?P<indent> *)if \(!bridge->CreateOffer\(&offer, &error_message\)\) \{\n"
    r".*?^(?P=indent)\}\n",
    re.MULTILINE | re.DOTALL,
)
WAIT_FUNCTION = """
void WaitForMediaStartTestResume() {
    const std::filesystem::path barrier = BARRIER_PATH;
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::seconds(8);
    if (!std::ofstream(barrier / "ready")) {
        throw std::runtime_error("could not signal media start test barrier");
    }
    while (std::chrono::steady_clock::now() < deadline) {
        if (std::filesystem::exists(barrier / "resume")) {
            return;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    }
    std::cerr << "Timed out at media start test barrier\\n";
    throw std::runtime_error("media start test barrier timed out");
}
"""


def instrument(source, barrier):
    matches = list(OFFER.finditer(source))
    namespace = "namespace {\n"
    if len(matches) != 1 or source.count(namespace) != 1:
        raise ValueError("could not identify the runtime offer publication boundary")
    offer = matches[0]
    indent = offer.group("indent")
    # 격리 시험의 로그인 계정에만 대기를 삽입한다.
    call = (
        f"{indent}if (!principal_result.principal.username.empty()) {{\n"
        f"{indent}    WaitForMediaStartTestResume();\n"
        f"{indent}}}\n"
    )
    source = source[:offer.end()] + call + source[offer.end():]
    helper = WAIT_FUNCTION.replace("BARRIER_PATH", json.dumps(str(barrier), ensure_ascii=False))
    return source.replace(namespace, namespace + helper, 1)


def build_runtime(build, temporary):
    targets = build / "CMakeFiles"
    flags = (targets / "media_server_runtime.dir/flags.make").read_text()
    link = shlex.split((targets / "media_server.dir/link.txt").read_text())
    archive = "libmedia_server_runtime.a"
    if (
        not link or link.count(archive) != 1 or link.count("-o") != 1
        or "# compile CXX with " + link[0] not in flags.splitlines()
        or any(token.startswith("@") for token in link)
    ):
        raise ValueError("expected the CMake Unix Makefiles runtime link recipe")
    output = link.index("-o") + 1
    if link[output:output + 1] != ["media_server"] or output >= link.index(archive):
        raise ValueError("unexpected runtime output in CMake link recipe")

    source = temporary / RUNTIME.name
    obj = temporary / (RUNTIME.name + ".o")
    binary = temporary / "media_server"
    source.write_text(instrument(RUNTIME.read_text(encoding="utf-8"), temporary), encoding="utf-8")
    compile_flags = [
        token
        for field in ("CXX_DEFINES", "CXX_INCLUDES", "CXX_FLAGS")
        for token in shlex.split(make_assignment(flags, field))
    ]
    subprocess.run(
        [link[0], *compile_flags, "-iquote", str(RUNTIME.parent), "-c", str(source), "-o", str(obj)],
        cwd=build, check=True,
    )
    # 정적 아카이브보다 먼저 시험용 런타임 오브젝트를 연결한다.
    link[output] = str(binary)
    link.insert(link.index(archive), str(obj))
    subprocess.run(link, cwd=build, check=True)

    bind_binary(build, binary)
    return binary


def bind_binary(build, binary):
    sdk_prefix = (build / "media_server.native-sdk").read_text().splitlines()[0]
    subprocess.run(
        ["cmake", f"-DBINARY={binary}", f"-DSDK_PREFIX={sdk_prefix}", "-DMODE=write",
         "-P", str(ROOT / "packaging/native-memory/binary-binding.cmake")],
        cwd=build, check=True,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path, help="directory of a completed Unix Makefiles media_server build")
    parser.add_argument("--expiry", choices=["ttl", "idle"])
    args = parser.parse_args()
    build = args.build.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="vms-media-start-") as directory:
        temporary = Path(directory).resolve(strict=True)
        if args.expiry:
            # 동일한 서버를 짧은 만료 설정으로 시작한다. 등록된 검사의 실행 환경은 바꾸지 않는다.
            key = "TTL" if args.expiry == "ttl" else "IDLE_TIMEOUT"
            binary = temporary / "media_server"
            binary.write_text(f'#!/bin/sh\nexport MEDIA_SERVER_AUTH_SESSION_{key}_SECONDS=3\n'
                              f'exec {shlex.quote(str(build / "media_server"))} "$@"\n')
            binary.chmod(0o700)
            bind_binary(build, binary)
            return subprocess.run(
                ["node", str(ROOT / "test/vms/live_search_focus.mjs"), "media-expiry", str(binary)],
                cwd=ROOT,
            ).returncode
        binary = build_runtime(build, temporary)
        return subprocess.run(
            ["node", str(ROOT / "test/vms/live_search_focus.mjs"), "media-pending", str(binary)],
            cwd=ROOT, env={**os.environ, "VMS_START_BARRIER": str(temporary)},
        ).returncode


if __name__ == "__main__":
    sys.exit(main())
