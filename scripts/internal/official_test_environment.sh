#!/usr/bin/env bash
# 파일 용도: 공식 검증 자식의 SDK와 유휴 잠자기 방지를 한 번 설정한다.
media_server_test_environment() {
  if [[ -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" ]]; then
    source "$(dirname "${BASH_SOURCE[0]}")/env_common.sh" || return 1
    media_server_private_build_env || return 1
  fi
  [[ "$(uname -s)" == Darwin ]] || return 0
  local sdk actual owner current parent assertion args
  sdk="${SDKROOT:-$(/usr/bin/xcrun --sdk macosx --show-sdk-path)}" || return 1
  [[ "$sdk" = /* && -r "$sdk/SDKSettings.json" && -r "$sdk/usr/include/dlfcn.h" &&
     -r "$sdk/usr/include/c++/v1/atomic" ]] || { echo "Invalid test SDKROOT" >&2; return 1; }
  actual="$(/usr/bin/xcrun --sdk "$sdk" --show-sdk-version)" || return 1
  if [[ -n "${MEDIA_SERVER_TEST_SDK_VERSION:-}" && "$actual" != "$MEDIA_SERVER_TEST_SDK_VERSION" ]]; then
    echo "Test SDK version mismatch ($actual)" >&2; return 1
  fi
  export SDKROOT="$sdk"
  if [[ -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" ]]; then
    source "$(dirname "${BASH_SOURCE[0]}")/../../packaging/native-memory/cargo-host.sh" || return 1
    media_server_cargo_host_environment || return 1
  fi

  # 다른 검사에서 물려받은 번호만으로 assertion을 공유하지 않는다.
  owner="${MEDIA_SERVER_TEST_POWER_OWNER:-}"; assertion="${MEDIA_SERVER_TEST_POWER_PID:-}"
  if [[ "$owner" =~ ^[1-9][0-9]*$ && "$assertion" =~ ^[1-9][0-9]*$ ]]; then
    args="$(/bin/ps -p "$assertion" -o command= 2>/dev/null)" || args=""
    if [[ "$args" == "/usr/bin/caffeinate -i -w $owner" ]]; then
      current="$$"
      while [[ "$current" =~ ^[1-9][0-9]*$ ]]; do
        [[ "$current" == "$owner" ]] && return 0
        parent="$(/bin/ps -p "$current" -o ppid= 2>/dev/null)" || break
        current="${parent//[[:space:]]/}"
      done
    fi
  fi
  /usr/bin/caffeinate -i -w "$$" </dev/null >/dev/null &
  MEDIA_SERVER_TEST_POWER_PID="$!"
  MEDIA_SERVER_TEST_POWER_OWNER="$$"
  export MEDIA_SERVER_TEST_POWER_PID MEDIA_SERVER_TEST_POWER_OWNER
  kill -0 "$MEDIA_SERVER_TEST_POWER_PID" 2>/dev/null || { echo "Cannot start caffeinate" >&2; return 1; }
}
# env -i로 시작하는 제품 호출에서만 사용한다. 인증·브라우저·로더 입력은 전달하지 않는다.
media_server_test_sdk_arguments() {
  local key
  media_sdk_args=()
  while IFS= read -r key; do
    [[ -n "${!key:-}" ]] || continue
    media_sdk_args+=("$key=${!key}")
  done < "$(dirname "${BASH_SOURCE[0]}")/official_sdk_child.keys"
  if [[ -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" && -n "${MEDIA_SERVER_ONNXRUNTIME_ROOT:-}" ]]; then
    media_sdk_args+=("MEDIA_SERVER_ONNXRUNTIME_ROOT=$MEDIA_SERVER_ONNXRUNTIME_ROOT")
  fi
}
# 외부 측정기·타깃 감독도 동일 환경에서 시작할 수 있다.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
  set -eu
  [[ $# -gt 0 ]] || exit 64
  if [[ "$1" == --private-media-child || "$1" == --private-product-child ]]; then
    mode="$1"
    shift
    [[ $# -gt 0 && -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" && -n "${MEDIA_SERVER_GST_CACHE_DIR:-}" ]] || exit 64
    source "$(dirname "${BASH_SOURCE[0]}")/env_common.sh"
    media_server_apply_private_gst_env || exit 1
    if [[ "$mode" == --private-product-child ]]; then
      root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
      if media_server_official_product_active "${root}"; then
        [[ "$1" == "${root}/build-gst-onnx/media_server" ]] || exit 1
        media_server_prepare_product_launcher "${root}" consume || exit 1
      fi
      media_server_check_native_binary "${root}" "$1" || exit 1
    fi
  else
    media_server_test_environment
  fi
  exec "$@"
fi
