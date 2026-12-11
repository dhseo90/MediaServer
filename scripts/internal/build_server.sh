#!/usr/bin/env bash
# 파일 용도: 서버를 실행하지 않고 AI 기본 빌드 또는 basic 빌드만 구성/컴파일한다.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
source "${SCRIPT_DIR}/env_common.sh"
media_server_prepare_product_launcher "${ROOT_DIR}" builder "$@" || exit 1

ENV_FILE="${SCRIPTS_DIR}/.media_server.env"
if [[ -f "${ENV_FILE}" && "${MEDIA_SERVER_SKIP_LOCAL_ENV:-0}" != "1" ]]; then
  # shellcheck disable=SC1090
  set -a
  source "${ENV_FILE}"
  set +a
  echo "[env] loaded override: ${ENV_FILE}"
elif [[ "${MEDIA_SERVER_SKIP_LOCAL_ENV:-0}" == "1" ]]; then
  echo "[env] local override skipped"
fi

media_server_apply_homebrew_gst_env

MEDIA_SERVER_ENABLE_AI="${MEDIA_SERVER_ENABLE_AI:-1}"
MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE="${MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE:-0}"
official_profile=0
configure_only=0

usage() {
  cat <<'EOF_USAGE'
MediaServer build

Usage:
  ./server.sh build [options]

Options:
  --ai       ONNX Runtime + YOLO 포함 빌드. 기본값
  --basic    ONNX Runtime 없이 GStreamer 스트리밍만 빌드
  --official-full-profile      macOS 공식 인수의 SDK와 전체 제품 프로필로 빌드
  --official-configure-only    같은 인자로 구성·검증하고 컴파일 전에 종료
  YouTube source resolver는 기본 빌드에서 제외됩니다.
  lab-only 실험 빌드가 필요할 때만 MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE=1을 설정하세요.
  -h, --help 도움말 출력
EOF_USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --ai)
      MEDIA_SERVER_ENABLE_AI=1
      ;;
    --basic)
      MEDIA_SERVER_ENABLE_AI=0
      ;;
    --official-full-profile)
      official_profile=1
      ;;
    --official-configure-only)
      official_profile=1
      configure_only=1
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "알 수 없는 build 옵션입니다: $1"
      echo
      usage
      exit 1
      ;;
  esac
  shift
done

detect_onnxruntime_root() {
  local candidates=(
    "${ROOT_DIR}/third_party/onnxruntime"
    "/opt/homebrew/opt/onnxruntime"
    "/usr/local/opt/onnxruntime"
    "/usr/local"
    "/usr"
  )
  if [[ -n "${MEDIA_SERVER_ONNXRUNTIME_ROOT:-}" ]]; then
    candidates=("$MEDIA_SERVER_ONNXRUNTIME_ROOT")
  fi
  local candidate=""
  for candidate in "${candidates[@]}"; do
    if [[ -f "$candidate/include/onnxruntime_cxx_api.h" ||
          -f "$candidate/include/onnxruntime/onnxruntime_cxx_api.h" ||
          -f "$candidate/include/onnxruntime/core/session/onnxruntime_cxx_api.h" ]]; then
      printf '%s' "${candidate}"
      return 0
    fi
  done
  return 1
}

media_server_check_gst_dev_tools

if [[ "${MEDIA_SERVER_ENABLE_AI}" == "1" ]]; then
  BUILD_DIR="${MEDIA_SERVER_BUILD_DIR:-${ROOT_DIR}/build-gst-onnx}"
  ONNXRUNTIME_ROOT="$(detect_onnxruntime_root || true)"
  if [[ -z "${ONNXRUNTIME_ROOT}" ]]; then
    echo "[build] ONNX Runtime root not found. Run: ./server.sh install"
    echo "[build] or set MEDIA_SERVER_ONNXRUNTIME_ROOT in scripts/.media_server.env"
    exit 1
  fi
  CMAKE_ARGS=(
    -DMEDIA_SERVER_USE_GSTREAMER=ON
    -DMEDIA_SERVER_USE_ONNXRUNTIME=ON
    -DMEDIA_SERVER_ENABLE_YOUTUBE_SOURCE="${MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE}"
    -DMEDIA_SERVER_ONNXRUNTIME_ROOT="${ONNXRUNTIME_ROOT}"
  )
else
  BUILD_DIR="${MEDIA_SERVER_BUILD_DIR:-${ROOT_DIR}/build-gst}"
  CMAKE_ARGS=(
    -DMEDIA_SERVER_USE_GSTREAMER=ON
    -DMEDIA_SERVER_USE_ONNXRUNTIME=OFF
    -DMEDIA_SERVER_ENABLE_YOUTUBE_SOURCE="${MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE}"
  )
fi

if (( official_profile )); then
  # 공식 검사의 검색 fixture는 canonical 제품과 같은 Make archive를 링크한다.
  [[ "$(uname -s)" == Darwin && "${MEDIA_SERVER_ENABLE_AI}" == 1 && "${MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE}" == 0 ]] || {
    echo "[build] official macOS profile requires AI and excludes the lab resolver" >&2
    exit 1
  }
  : "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:?official SDK prefix required}" "${SDKROOT:?official SDKROOT required}" "${MACOSX_DEPLOYMENT_TARGET:?official deployment target required}"
  if (( ! configure_only )) && [[ "${BUILD_DIR}" != "${ROOT_DIR}/build-gst-onnx" ]]; then
    echo "[build] official consumers require build-gst-onnx" >&2
    exit 1
  fi
  guard=(python3 -IB "${ROOT_DIR}/test/vms/official_build_profile.py")
  binding=(--root "${ROOT_DIR}" --build "${BUILD_DIR}" --prefix "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}")
  if (( ! configure_only )) && [[ -f "${BUILD_DIR}/official-build-profile.json" ]]; then
    # 같은 후보·SDK·완성 산출물만 장시간·UI·Release 자식에서 재사용한다.
    "${guard[@]}" consume "${binding[@]}"
    exit 0
  fi
  mkdir -p "${BUILD_DIR}"
  "${guard[@]}" inputs "${binding[@]}"
  CMAKE_ARGS+=(-G "Unix Makefiles" -DCMAKE_EXPORT_COMPILE_COMMANDS=ON
    -DMEDIA_SERVER_REQUIRE_FULL_PROFILE=ON -DMEDIA_SERVER_USE_SIGLIP2=ON
    "-DMEDIA_SERVER_SENTENCEPIECE_ROOT=${MEDIA_SERVER_NATIVE_MEMORY_PREFIX%/*}/tools/sentencepiece"
    "-DCMAKE_OSX_ARCHITECTURES=$(uname -m)" "-DCMAKE_OSX_SYSROOT=${SDKROOT}"
    "-DCMAKE_OSX_DEPLOYMENT_TARGET=${MACOSX_DEPLOYMENT_TARGET}" -DCMAKE_CXX_FLAGS=-O2)
fi

echo "[1/2] configure: ${BUILD_DIR} (ai=${MEDIA_SERVER_ENABLE_AI}, youtube=${MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE})"
media_server_configure_build "${ROOT_DIR}" "${BUILD_DIR}" "${CMAKE_ARGS[@]}" || exit 1

if (( official_profile )); then
  "${guard[@]}" configured "${binding[@]}"
  if (( configure_only )); then exit 0; fi
fi

echo "[2/2] build"
media_server_compile_product "${ROOT_DIR}" "${BUILD_DIR}"
if (( official_profile )); then "${guard[@]}" built "${binding[@]}"; fi
echo "[done] build=${BUILD_DIR}/media_server"
