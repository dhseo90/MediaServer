#!/usr/bin/env bash
# 파일 용도: 격리 prefix에 ORT, ICE core, GStreamer와 ICE 플러그인을 의존 순서대로 설치한다.
set -euo pipefail
if (( $# < 7 )); then
    echo 'usage: install-media-sdk.sh PREFIX BUILD ORT_SOURCE ORT_INPUTS GST_SOURCE NICE_SOURCE MESON_NATIVE_FILE [GStreamer -D options...]' >&2
    exit 64
fi
prefix=$1
build=$2
ort=$3
inputs=$4
gst=$5
nice=$6
machine=$7
shift 7
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
jobs="${CMAKE_BUILD_PARALLEL_LEVEL:-4}"
[[ "$jobs" =~ ^[1-9][0-9]*$ && "$build" = /* && ! -e "$build" && ! -L "$build" ]]
[[ "$prefix" = /* && "$prefix" != / && "$(cd "$prefix" && pwd -P)" = "$prefix" ]]
[[ "$ort" = /* && "$inputs" = /* && "$gst" = /* && "$nice" = /* && "$machine" = /* && -f "$machine" ]]
# ABI와 FFmpeg 7종은 같은 prefix에 앞서 설치된 소유 입력이어야 한다.
# 설치된 메타데이터를 사용한다. Meson과 Cargo는 같은 검색 순서를 상속한다.
export PKG_CONFIG_DISABLE_UNINSTALLED=1
PKG_CONFIG_PATH="$(python3 -B - "$prefix/lib/pkgconfig" <<'PYTHON'
import os
import sys

paths = [sys.argv[1]]
for entry in os.environ.get("PKG_CONFIG_PATH", "").split(os.pathsep):
    if entry and not os.path.basename(os.path.normpath(entry)).endswith("-uninstalled"):
        paths.append(entry)
print(os.pathsep.join(dict.fromkeys(paths)))
PYTHON
)"
export PKG_CONFIG_PATH
pkg="${PKG_CONFIG:-pkg-config}"
pc_owner() {
    python3 -I -B "$here/pkgconfig_path.py" "$prefix" "$pkg" prefix "$1" >/dev/null
}
for name in ms-native-memory libavutil libavcodec libavformat libavfilter libavdevice libswscale libswresample; do
    pc_owner "$name"
done
for name in libonnxruntime nice gstreamer-1.0; do
    [[ ! -e "$prefix/lib/pkgconfig/$name.pc" && ! -L "$prefix/lib/pkgconfig/$name.pc" ]] || {
        echo "existing media installation: $name" >&2; exit 1;
    }
done
case "$(uname -s)" in
    Darwin)
        source "$here/cargo-host.sh"
        media_server_cargo_host_environment
        [[ -n "${MACOSX_DEPLOYMENT_TARGET:-}" && "$(uname -m)" = arm64 ]]
        platform=(-DCMAKE_OSX_SYSROOT="$SDKROOT" -DCMAKE_OSX_DEPLOYMENT_TARGET="$MACOSX_DEPLOYMENT_TARGET" -DCMAKE_OSX_ARCHITECTURES=arm64 -Donnxruntime_USE_COREML=ON)
        git -C "$gst/subprojects/moltenvk" apply --reverse --check "$here/patches/moltenvk-1.4.341.0-install.patch"
        # Meson subproject의 다운로드 전 검사를 그대로 사용하되 오프라인 입력을 먼저 확인한다.
        python3 -B - "$gst/subprojects/moltenvk/vulkansdk-macos-1.4.341.0.zip" <<'PY'
import hashlib,sys
with open(sys.argv[1], 'rb') as fp:
    if hashlib.file_digest(fp, 'sha256').hexdigest() != '3b8af7f7db74b4bda02dc91503cec288ab70aebfe273ff98bb8cebabf04b196e':
        sys.exit('MoltenVK archive differs')
PY
        ;;
    Linux)
        [[ "$(uname -m)" = x86_64 ]]
        [[ -n "${WHEP_SOURCE:-}" && "$WHEP_SOURCE" = /* && -f "$WHEP_SOURCE/.cargo/config.toml" ]]
        [[ "$(sha256sum "$WHEP_SOURCE/Cargo.lock" | cut -d' ' -f1)" = fafdb92dc60b31aaaa2f4cf1a27f244c26e6bf3d2a13dc1a13459da35892dd7e ]]
        platform=(-Donnxruntime_USE_COREML=OFF)
        ;;
    *) exit 64 ;;
esac
git -C "$ort" apply --reverse --check "$here/patches/onnxruntime-1.25.0.patch"
git -C "$gst/subprojects/gst-plugins-bad" apply --reverse --check "$here/patches/gst-plugins-bad-1.28.1.patch"
git -C "$gst/subprojects/gst-plugins-good" apply --reverse --check "$here/patches/gst-plugins-good-1.28.1.patch"
git -C "$nice" apply --reverse --check "$here/patches/libnice-gstreamer-0.1.23.patch"
git -C "$gst/subprojects/gstreamer" apply --reverse --check "$here/patches/gstreamer-1.28.1.patch"
git -C "$gst/subprojects/gst-libav" apply --reverse --check "$here/patches/gst-libav-1.28.1.patch"
[[ "${CARGO_NET_OFFLINE:-}" = true && "${SKIA_BINARIES_URL:-}" = file://* ]]
# 원래 profile 옵션은 유지하고 prefix·libdir·도구 및 설치 검색 경로는 이 조립 단계가 소유한다.
for option in "$@"; do
    case "$option" in -Dprefix=*|-Dlibdir=*|-Dpkg_config_path=*|-Dwrap_mode=*) exit 64;; -D*) ;; *) exit 64;; esac
done
mkdir -m 700 "$build"
python_exe="${Python_EXECUTABLE:-$(command -v python3)}"
[[ "$python_exe" = /* && -x "$python_exe" && -x "${PROTOC:?select the matching protobuf compiler}" ]]
protobuf_archive="${MEDIA_SERVER_PROTOBUF_ARCHIVE:?supply the pinned protobuf-34.1 source archive}"
[[ "$protobuf_archive" = /* && "$PROTOC" = /* && "$("$PROTOC" --version)" = 'libprotoc 34.1' ]]
# 같은 열린 파일에서 검증하고 추출한다. 새 디렉터리는 이 빌드가 소유한다.
"$python_exe" -I -B - "$protobuf_archive" "$build" <<'PYTHON'
import hashlib, sys, tarfile
with open(sys.argv[1], "rb") as source:
    if hashlib.file_digest(source, "sha256").hexdigest() != "e4e6ff10760cf747a2decd1867741f561b216bd60cc4038c87564713a6da1848":
        raise SystemExit("unexpected protobuf source archive")
    source.seek(0)
    with tarfile.open(fileobj=source, mode="r:gz") as archive:
        archive.extractall(sys.argv[2], filter="data")
PYTHON
protobuf_source="$build/protobuf-34.1"
git -C "$protobuf_source" apply "$here/patches/protobuf-34.1.patch"
cmake -S "$ort/cmake" -B "$build/ort" -G Ninja -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_INSTALL_PREFIX="$prefix" -DCMAKE_INSTALL_LIBDIR=lib -DPython_EXECUTABLE="$python_exe" \
    -DCMAKE_POLICY_VERSION_MINIMUM=3.5 -DFETCHCONTENT_TRY_FIND_PACKAGE_MODE=ALWAYS \
    -DFETCHCONTENT_SOURCE_DIR_PROTOBUF="$protobuf_source" -DCMAKE_POSITION_INDEPENDENT_CODE=ON \
    -Dprotobuf_BUILD_SHARED_LIBS=OFF -Dprotobuf_LOCAL_DEPENDENCIES_ONLY=ON -Dprotobuf_INSTALL=OFF -DONNX_INSTALL=OFF \
    -DMEDIA_SERVER_ORT_INPUTS="$inputs" -C "$here/ort-offline-inputs.cmake" \
    -DONNX_CUSTOM_PROTOC_EXECUTABLE="${PROTOC:?select the protobuf compiler matching the runtime}" \
    -Donnxruntime_BUILD_SHARED_LIB=ON -Donnxruntime_BUILD_UNIT_TESTS=OFF \
    -Donnxruntime_GENERATE_TEST_REPORTS=OFF -Donnxruntime_RUN_ONNX_TESTS=OFF \
    -Donnxruntime_USE_FULL_PROTOBUF=OFF "${platform[@]}"
cmake --build "$build/ort" --parallel "$jobs"
cmake --install "$build/ort"
pc_owner libonnxruntime
install -d "$prefix/share/licenses/protobuf" "$prefix/share/licenses/utf8_range"
install -m 644 "$protobuf_source/LICENSE" "$prefix/share/licenses/protobuf/LICENSE"
install -m 644 "$protobuf_source/third_party/utf8_range/LICENSE" "$prefix/share/licenses/utf8_range/LICENSE"
# machine file 쓰기 시 존재하던 uninstalled.pc가 설치본보다 앞서는 것을 방지한다.
pc_option="$(python3 -B -c 'import os; print(repr(list(dict.fromkeys(filter(None, os.environ["PKG_CONFIG_PATH"].split(os.pathsep))))))')"
common=(--native-file "$machine" --prefix "$prefix" --libdir lib --buildtype release --wrap-mode nodownload "-Dpkg_config_path=$pc_option")
build_meson() (
    local component="$1" source="$2"
    shift 2
    meson setup "$build/$component" "$source" "${common[@]}" "$@"
    if [[ "$component" = media ]]; then
        # Cargo 플러그인은 설치 전 생성된 바로 이 build의 GStreamer ABI에 연결한다.
        local generated="$build/$component/meson-uninstalled"
        unset PKG_CONFIG_DISABLE_UNINSTALLED
        export PKG_CONFIG_PATH="$generated:$PKG_CONFIG_PATH"
        local package
        for package in gstreamer-1.0 gstreamer-base-1.0; do
            [[ -f "$generated/$package-uninstalled.pc" && "$("$pkg" --path "$package")" -ef "$generated/$package-uninstalled.pc" ]] || {
                echo "wrong in-build GStreamer package: $package" >&2; return 1;
            }
        done
    fi
    meson compile -C "$build/$component" -j "$jobs"
    meson install -C "$build/$component" --no-rebuild
)
build_meson ice-core "$nice" -Dgstreamer=disabled -Dgstreamer-plugin-only=false
pc_owner nice
if [[ "$(uname -s)" = Linux ]]; then
    # Linux 배포 계약은 독립 Cargo.lock이 있는 WHEP/WHIP 0.14.4를 사용한다.
    cmake -DWHEP_SOURCE="$WHEP_SOURCE" -P "$here/prepare-webrtchttp.cmake"
    build_meson media "$gst" "$@" -Dgst-plugins-rs:webrtchttp=disabled
    (cd "$WHEP_SOURCE" && cargo build --release --offline --locked --jobs "$jobs" --target-dir "$build/whep")
    install -m 755 "$build/whep/release/libgstwebrtchttp.so" "$prefix/lib/gstreamer-1.0/"
    install -d "$prefix/share/licenses/gst-plugin-webrtchttp"
    install -m 644 "$WHEP_SOURCE/Cargo.lock" "$WHEP_SOURCE/Cargo.toml" /usr/share/common-licenses/MPL-2.0 "$prefix/share/licenses/gst-plugin-webrtchttp/"
else
    cmake -DWHEP_SOURCE="$gst/subprojects/gst-plugins-rs/net/webrtchttp" -P "$here/prepare-webrtchttp.cmake"
    build_meson media "$gst" "$@"
fi
pc_owner gstreamer-1.0
pc_owner gstreamer-base-1.0
build_meson ice-plugin "$nice" -Dgstreamer=enabled -Dgstreamer-plugin-only=true
# 이 설치본의 라이브러리로 모든 비공개 GI 네임스페이스를 컴파일한다.
# 런타임은 플러그인을 가져오거나 검색하기 전에 생성된 메타데이터를 선택한다.
python3 -I -B "$here/bind_typelibs.py" "$prefix" "$prefix/lib/mediaserver-girepository"
cmake -DSDK_PREFIX="$prefix" -P "$here/dependency-closure.cmake"
