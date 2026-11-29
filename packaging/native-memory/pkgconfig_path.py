#!/usr/bin/env python3
# 파일 용도: 선택한 SDK 안에서 pkg-config가 가리키는 파일을 검사한다.
"""선택한 SDK 안에서 pkg-config 경로 한 개의 실제 파일시스템 대상을 확인한다."""
import os
from pathlib import Path
import shlex
import subprocess
import sys


PACKAGES = ('gstreamer-1.0', 'gstreamer-app-1.0', 'gstreamer-video-1.0',
            'gstreamer-rtsp-server-1.0', 'gstreamer-pbutils-1.0',
            'gstreamer-sdp-1.0', 'gstreamer-webrtc-1.0', 'nice', 'libonnxruntime')


# 조립 중에는 이미 설치한 구성 요소만 요구할 수 있다.
ASSEMBLY_PACKAGES = frozenset(PACKAGES) | {
    'ms-native-memory', 'gstreamer-base-1.0', 'libavutil', 'libavcodec', 'libavformat',
    'libavfilter', 'libavdevice', 'libswscale', 'libswresample',
}

def private_path(root, output, *, directory):
    raw = output[:-1] if output.endswith(b'\n') else output
    if not raw or any(c in raw for c in (b'\r', b'\n', b'\0')):
        raise ValueError('expected one pkg-config path')
    literal = os.fsdecode(raw)
    alternatives = [literal]
    try:
        words = shlex.split(literal)
    except ValueError:
        words = []
    if len(words) == 1:
        alternatives.extend(words)

    found = set()
    for name in alternatives:
        candidate = Path(name)
        if candidate.is_absolute() and (candidate.is_dir() if directory else candidate.is_file()):
            found.add(candidate.resolve(strict=True))
    if len(found) != 1:
        raise ValueError(f'missing or ambiguous pkg-config path: {literal!r}')
    selected = found.pop()
    if selected != root and root not in selected.parents:
        raise ValueError(f'pkg-config selected a path outside the SDK: {selected}')
    return selected


def private_layout(root):
    prefix = Path(root)
    if not prefix.is_absolute() or not prefix.is_dir():
        raise ValueError('private SDK must be an existing absolute directory')
    prefix = prefix.resolve(strict=True)
    if prefix == Path('/') or any(ch in str(prefix) for ch in (os.pathsep, '\n', '\r')):
        raise ValueError('invalid private SDK path')
    lib = prefix / 'lib'
    candidates = [lib / 'pkgconfig', prefix / 'lib64/pkgconfig',
                  *(p / 'pkgconfig' for p in sorted(lib.glob('*-linux-gnu'))),
                  prefix / 'share/pkgconfig']
    dirs = [p for p in candidates if p.is_dir()]
    if not dirs or any(prefix not in p.resolve().parents for p in dirs):
        raise ValueError('missing or external private package directory')
    return prefix, dirs


def registered_file(prefix, dirs, package):
    if package not in ASSEMBLY_PACKAGES:
        raise ValueError('unsupported private package: ' + package)
    entries = set()
    for directory in dirs:
        if os.path.lexists(directory / (package + '-uninstalled.pc')):
            raise ValueError('uninstalled metadata in installed SDK: ' + package)
        entry = directory / (package + '.pc')
        if os.path.lexists(entry):
            entries.add(entry.resolve(strict=True))
    if len(entries) != 1:
        raise ValueError('missing or ambiguous private package: ' + package)
    entry = entries.pop()
    if not entry.is_file() or prefix not in entry.parents:
        raise ValueError('external private package: ' + package)
    return entry


def with_fallback(dirs, fallback):
    return os.pathsep.join(dict.fromkeys([*(str(d) for d in dirs),
                                         *(v for v in fallback.split(os.pathsep) if v)]))


def search_path(root, fallback):
    prefix, dirs = private_layout(root)
    for package in PACKAGES:
        registered_file(prefix, dirs, package)
    return with_fallback(dirs, fallback)


def main(root, command, variable, module):
    if variable not in {'prefix', 'pcfiledir', 'pluginsdir', 'pluginscannerdir'}:
        raise ValueError('unsupported SDK path query')
    prefix, dirs = private_layout(root)
    expected = registered_file(prefix, dirs, module)
    env = os.environ.copy()
    env['PKG_CONFIG_PATH'] = with_fallback(dirs, env.get('PKG_CONFIG_PATH', ''))
    # pkgconf는 절대 경로의 .pc 인수 하나도 모듈 표현식으로 해석한다.
    # 등록 이름으로 조회한 뒤 도구가 선택한 실제 파일을 확인한다.
    selected = subprocess.check_output([command, '--path', module], env=env)
    if private_path(prefix, selected, directory=False) != expected:
        raise ValueError('selected pkg-config file differs from registration: ' + module)
    raw = subprocess.check_output([command, '--variable=' + variable, module], env=env)
    directory = private_path(prefix, raw, directory=True)
    if variable == 'prefix' and directory != prefix:
        raise ValueError('package prefix differs from registration: ' + module)
    if variable == 'pcfiledir' and (directory / (module + '.pc')).resolve(strict=True) != expected:
        raise ValueError('pcfiledir differs from registration: ' + module)
    if variable == 'pluginscannerdir':
        scanner = (directory / 'gst-plugin-scanner').resolve(strict=True)
        if prefix not in scanner.parents or not scanner.is_file() or not os.access(scanner, os.X_OK):
            raise ValueError('missing, external or non-executable SDK scanner')
    print(directory)


if __name__ == '__main__':
    try:
        if len(sys.argv) == 4 and sys.argv[1] == '--search-path':
            print(search_path(sys.argv[2], sys.argv[3]))
        else:
            main(*sys.argv[1:])
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(str(exc))
