#!/bin/bash
# 파일 용도: SDK 27.2의 Rust 매크로와 플러그인을 같은 링커·심볼 설정으로 만든다.
media_server_cargo_host_environment() {
  [[ "$(uname -s)" == Darwin ]] || return 0
  local compiler selected sdk
  sdk="${SDKROOT:-$(/usr/bin/xcrun --sdk macosx --show-sdk-path)}" || return 1
  [[ "$sdk" = /* && -r "$sdk/SDKSettings.json" ]] || { echo "Missing macOS SDK for Cargo" >&2; return 1; }
  selected="$(/usr/bin/xcrun --sdk "$sdk" --find clang)" || return 1
  compiler="${CC:-$selected}"
  [[ "$compiler" = /* && -x "$compiler" && "$compiler" -ef "$selected" ]] || {
    echo "Cargo linker must match the selected macOS toolchain" >&2; return 1;
  }
  export SDKROOT="$sdk" CARGO_TARGET_AARCH64_APPLE_DARWIN_LINKER="$compiler"
  export CARGO_PROFILE_DEV_STRIP=none CARGO_PROFILE_TEST_STRIP=none CARGO_PROFILE_RELEASE_STRIP=none
}
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  [[ $# -gt 0 ]] || exit 64
  media_server_cargo_host_environment || exit 1
  exec "$@"
fi
