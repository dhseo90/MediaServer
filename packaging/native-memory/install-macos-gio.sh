#!/bin/bash
# 파일 용도: 사설 Darwin SDK용 GIO와 기존 플러그인의 동일 GIO 의존 경로를 복원한다.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
prefix="$1"
build="$2"
jobs="$3"
[[ "$(uname -s)" == Darwin && "$(uname -m)" == arm64 && "$prefix" == /* && "$build" == /* ]]
source_root="$build/glib-2.86.4"
python3 -IB - "$here" "$build" "${MEDIA_SERVER_GLIB_ARCHIVE:?}" "${MEDIA_SERVER_GLIB_PATHS_PATCH:?}" <<'PY'
import hashlib, json, pathlib, subprocess, sys, tarfile
here, build, archive, paths = map(pathlib.Path, sys.argv[1:])
lock = json.loads((here / 'restore-inputs.json').read_bytes())['macOSGio']
source = build / 'glib-2.86.4'
if source.exists() or source.is_symlink():
    raise SystemExit('GIO requires a new owned build directory')
with archive.open('rb') as f:
    if hashlib.file_digest(f, 'sha256').hexdigest() != lock['glib']['sha256']:
        raise SystemExit('wrong GLib archive')
    f.seek(0)
    with tarfile.open(fileobj=f, mode='r:xz') as tar:
        tar.extractall(build, filter='data')
data = paths.read_bytes()
if hashlib.sha256(data).hexdigest() != lock['paths']['sha256']:
    raise SystemExit('wrong GLib paths patch')
subprocess.run(['patch', '-f', '-p1'], cwd=source, check=True,
               input=data.replace(b'@@HOMEBREW_PREFIX@@', b'/opt/homebrew'))
subprocess.run(['patch', '-f', '-p1', '-i', here / 'patches/glib-2.86.4-osx-monitor.patch'], cwd=source, check=True)
PY
export CFLAGS="${CFLAGS:-} -I/opt/homebrew/opt/gettext/include"
export CXXFLAGS="$CFLAGS"
export LDFLAGS="${LDFLAGS:-} -L/opt/homebrew/opt/gettext/lib"
export PATH="/opt/homebrew/opt/gettext/bin:$PATH"
meson setup "$build/gio" "$source_root" --prefix=/opt/homebrew/opt/glib --libdir=lib \
    --localstatedir=/opt/homebrew/var "-Dgio_module_dir=$prefix/lib/gio/modules" \
    -Dbsymbolic_functions=false -Ddtrace=false -Druntime_dir=/opt/homebrew/var/run \
    -Dtests=false -Dintrospection=disabled --buildtype=release --wrap-mode=nodownload
# Homebrew는 ABI 비교에만 사용하고 해당 경로에 설치하지 않는다.
ninja -C "$build/gio" -j "$jobs" gio/libgio-2.0.0.dylib
python3 -IB "$here/bind_macos_gio.py" "$prefix" "$build/gio/gio/libgio-2.0.0.dylib"
