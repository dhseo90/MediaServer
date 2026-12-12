# 파일 용도: 신규 SDK와 승인된 중단 복구에서 같은 Meson 구성·설치·결속 단계를 사용한다.
# 호출자가 선택한 prefix, build, gst, nice, machine, here, jobs, pkg 및 pc_owner를 사용한다.
# machine file 쓰기 시 존재하던 uninstalled.pc가 설치본보다 앞서는 것을 방지한다.
pc_option="$(python3 -B -c 'import os; print(repr(list(dict.fromkeys(filter(None, os.environ["PKG_CONFIG_PATH"].split(os.pathsep))))))')"
common=(--native-file "$machine" --prefix "$prefix" --libdir lib --buildtype release --wrap-mode nodownload "-Dpkg_config_path=$pc_option")
build_meson() (
    local component="$1" source="$2"
    shift 2
    local -a setup=(setup)
    if [[ "$component" = media && -f "$build/media/meson-private/coredata.dat" ]]; then
        setup+=(--clearcache --reconfigure)
    fi
    meson "${setup[@]}" "$build/$component" "$source" "${common[@]}" "$@"
    if [[ "$component" = media ]]; then
        # Cargo 플러그인은 설치 전 생성된 바로 이 build의 GStreamer ABI에 연결한다.
        if [[ "$(uname -s)" = Darwin ]]; then
            python3 -I -B "$here/check_macos_media_config.py" "$build/media" "$source" "$prefix"
        fi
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
finish_media_sdk() (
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
        build_meson media "$gst" "$@" -Dgst-plugins-bad:vulkan=enabled
    fi
    pc_owner gstreamer-1.0
    pc_owner gstreamer-base-1.0
    build_meson ice-plugin "$nice" -Dgstreamer=enabled -Dgstreamer-plugin-only=true
    if [[ "$(uname -s)" = Darwin ]]; then
        bash "$here/install-macos-gio.sh" "$prefix" "$build" "$jobs"
    fi
    # 이 설치본의 라이브러리로 모든 비공개 GI 네임스페이스를 컴파일한다.
    # 런타임은 플러그인을 가져오거나 검색하기 전에 생성된 메타데이터를 선택한다.
    python3 -I -B "$here/bind_typelibs.py" "$prefix" "$prefix/lib/mediaserver-girepository"
    cmake -DSDK_PREFIX="$prefix" -P "$here/dependency-closure.cmake"
)
