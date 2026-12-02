"""파일 용도: macOS 복원 인수에서 설치 별칭·실제 Mach-O와 pkg-config 등록을 대조한다."""
from contextlib import redirect_stdout
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess

import pkgconfig_path as pc


ABI = "lib/libms_native_memory.1.dylib"
CORE_IMAGES = (ABI, "lib/libgstreamer-1.0.0.dylib", "lib/libonnxruntime.1.25.0.dylib",
               "lib/gstreamer-1.0/libgstwebrtchttp.dylib", "lib/gstreamer-1.0/libgstnice.dylib",
               "bin/gst-inspect-1.0")


def image_path(prefix, name, installed, reference):
    # 비교할 여섯 경로의 상위 디렉터리는 SDK 자체의 실제 디렉터리여야 한다.
    path = prefix / name
    seen = set()
    while True:
        if not path.is_relative_to(prefix) or path.parent.resolve(strict=True) != path.parent:
            raise ValueError(f"external or indirect image directory: {path}")
        key = path.relative_to(prefix).as_posix()
        if key in seen:
            raise ValueError(f"cyclic image alias: {name}")
        seen.add(key)
        if not path.is_symlink():
            break
        target = os.readlink(path)
        if installed.get(key) != ["symlink", target] or reference.get(key) != ["symlink", target]:
            raise ValueError(f"image alias differs from inventory: {key}")
        if Path(target).is_absolute() or ".." in Path(target).parts:
            raise ValueError(f"unexpected image alias destination: {key}")
        path = path.parent / target
    row = installed[key]
    if row[0] != "regular" or reference[key][0] != "regular" or not path.is_file():
        raise ValueError(f"expected a regular Mach-O file: {key}")
    with path.open("rb") as stream:
        st = os.fstat(stream.fileno())
        actual = ["regular", st.st_mode & 0o7777, st.st_size, hashlib.file_digest(stream, "sha256").hexdigest()]
    if actual != row:
        raise ValueError(f"changed Mach-O file: {key}")
    return key


def core_images(prefix, reference, measured, installed):
    if not (prefix / ABI).is_symlink():
        raise ValueError("missing native ABI alias")
    keys = {}
    for name in CORE_IMAGES:
        key = image_path(prefix, name, installed, reference["rows"])
        expected = reference["mach"][key]
        image = measured[key]
        # 전체 링크 명령 중 옛 SDK의 절대 경로만 이번 prefix로 치환한다.
        def relocate(value):
            old = reference["prefix"] + "/"
            return str(prefix / value[len(old):]) if value and value.startswith(old) else value

        if (image["sdk"], image["min"], image["id"]) != (expected["sdk"], expected["min"], relocate(expected["id"])):
            raise ValueError(f"SDK, deployment target or install name differs: {key}")
        for field in ("loads", "rpaths"):
            if image[field] != [relocate(value) for value in expected[field]]:
                raise ValueError(f"{field} differ: {key}")
        keys[name] = key

    soname = str(prefix / ABI)
    providers = {key for key, image in measured.items() if image["id"] == soname}
    users = {key for key, image in measured.items() if soname in image["loads"]}
    old_name = str(Path(reference["prefix"]) / ABI)
    old_users = {key for key, image in reference["mach"].items() if old_name in image["loads"]}
    if providers != {keys[ABI]} or not users or users != old_users:
        raise ValueError("native ABI install-name provider or consumers differ")
    return {"coreImages": keys, "abiConsumers": sorted(users)}


def registration(prefix, dirs, module):
    entry = pc.registered_file(prefix, dirs, module)
    # 같은 실파일에 대한 두 번째 등록 이름도 위치가 다르면 중복이다.
    entries = [folder / (module + ".pc") for folder in dirs if os.path.lexists(folder / (module + ".pc"))]
    if entries != [prefix / "lib/pkgconfig" / (module + ".pc")]:
        raise ValueError(f"expected one macOS package registration: {module}")
    return entry


def selected_package(prefix, dirs, tool, module, version):
    entry = registration(prefix, dirs, module)
    # 현재 환경이 먼저 선택한 등록을 확인한 뒤 기존 도구의 prefix 판정을 사용한다.
    selected = subprocess.check_output([tool, "--path", module])
    if pc.private_path(prefix, selected, directory=False) != entry:
        raise ValueError(f"ambient package selection differs: {module}")
    with redirect_stdout(io.StringIO()):
        pc.main(str(prefix), tool, "prefix", module)
    found = subprocess.check_output([tool, "--modversion", module], text=True).strip()
    if found != version:
        raise ValueError(f"package version differs: {module}")
    return {"file": str(entry.relative_to(prefix)), "version": found}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("prefix", type=Path)
    parser.add_argument("reference", type=Path)
    parser.add_argument("macho", type=Path)
    parser.add_argument("installed", type=Path)
    args = parser.parse_args()
    prefix, dirs = pc.private_layout(args.prefix)
    reference = json.loads(args.reference.read_bytes())
    images = core_images(prefix, reference, json.loads(args.macho.read_bytes()),
                         json.loads(gzip.decompress(args.installed.read_bytes())))
    tool = os.environ.get("PKG_CONFIG", "pkg-config")
    packages = {name: selected_package(prefix, dirs, tool, name, reference["versions"][name])
                for name in sorted(pc.ASSEMBLY_PACKAGES)}
    print(json.dumps({**images, "packages": packages}, indent=2))
