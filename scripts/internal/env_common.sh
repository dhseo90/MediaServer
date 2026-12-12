#!/usr/bin/env bash
# 파일 용도: macOS/Homebrew GStreamer 환경변수와 공통 경로/포트 유틸리티를 제공한다.

media_server_read_const_charp() {
  local file_path="$1"
  local name="$2"
  awk -v key="$name" '
    BEGIN { in_block=0; value="" }
    {
      if (in_block == 0 && $0 ~ key "[[:space:]]*=") {
        in_block=1
      }
      if (in_block == 1) {
        line=$0
        while (match(line, /"[^"]*"/)) {
          part=substr(line, RSTART+1, RLENGTH-2)
          value=value part
          line=substr(line, RSTART+RLENGTH)
        }
        if ($0 ~ /;/) {
          print value
          exit 0
        }
      }
    }
  ' "${file_path}"
}

media_server_trim() {
  local value="$1"
  value="${value#"${value%%[![:space:]]*}"}"
  value="${value%"${value##*[![:space:]]}"}"
  printf '%s' "${value}"
}

media_server_has_cmd() {
  command -v "$1" >/dev/null 2>&1
}

media_server_configure_runtime_state() {
  local root_dir="$1"
  local state_dir="${MEDIA_SERVER_STATE_DIR:-${root_dir}}"
  local launchd_label="${MEDIA_SERVER_LAUNCHD_LABEL:-com.dhseo.mediaserver}"
  local state_owner=""
  local state_leaf=""
  local platform=""

  MEDIA_SERVER_STATE_DIR_IS_EXPLICIT=0
  if [[ -n "${MEDIA_SERVER_STATE_DIR:-}" ]]; then
    MEDIA_SERVER_STATE_DIR_IS_EXPLICIT=1
  fi

  case "${state_dir}" in
    /*) ;;
    *)
      echo "[state] MEDIA_SERVER_STATE_DIR는 절대경로여야 합니다: ${state_dir}" >&2
      return 1
      ;;
  esac
  if [[ -L "${state_dir}" ]]; then
    echo "[state] MEDIA_SERVER_STATE_DIR는 심볼릭 링크일 수 없습니다: ${state_dir}" >&2
    return 1
  fi
  if [[ ! -d "${state_dir}" ]]; then
    echo "[state] MEDIA_SERVER_STATE_DIR는 존재하는 디렉터리여야 합니다: ${state_dir}" >&2
    return 1
  fi
  state_dir="$(cd "${state_dir}" && pwd -P)"
  platform="$(uname -s)"
  if [[ "${platform}" == "Darwin" ]]; then
    state_owner="$(stat -f '%u' "${state_dir}" 2>/dev/null || true)"
  else
    state_owner="$(stat -c '%u' "${state_dir}" 2>/dev/null || true)"
  fi
  if [[ -z "${state_owner}" || "${state_owner}" != "$(id -u)" ]]; then
    echo "[state] MEDIA_SERVER_STATE_DIR는 현재 사용자 소유여야 합니다: ${state_dir}" >&2
    return 1
  fi

  if [[ "${MEDIA_SERVER_STATE_DIR_IS_EXPLICIT}" == "1" ]]; then
    for state_leaf in \
      .media_server.pid \
      .media_server.address \
      .media_server.port \
      .media_server.log \
      .media_server.mode \
      .media_server.launchd.plist; do
      if [[ -L "${state_dir}/${state_leaf}" ]]; then
        echo "[state] state leaf는 심볼릭 링크일 수 없습니다: ${state_dir}/${state_leaf}" >&2
        return 1
      fi
    done
  fi

  if [[ ${#launchd_label} -gt 128 || ! "${launchd_label}" =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]]; then
    echo "[state] MEDIA_SERVER_LAUNCHD_LABEL 형식이 올바르지 않습니다" >&2
    return 1
  fi

  MEDIA_SERVER_RESOLVED_STATE_DIR="${state_dir}"
  MEDIA_SERVER_RESOLVED_LAUNCHD_LABEL="${launchd_label}"
}

media_server_resolve_project_path() {
  local root_dir="$1"
  local value="$2"
  if [[ -z "${value}" ]]; then
    return 0
  fi
  case "${value}" in
    /*)
      printf '%s' "${value}"
      ;;
    *)
      printf '%s/%s' "${root_dir}" "${value}"
      ;;
  esac
}

media_server_prepend_env_path() {
  local name="$1" addition="$2" current
  current="${!name:-}"
  case ":${current}:" in
    *":${addition}:"*) ;;
    *) printf -v "${name}" '%s' "${addition}${current:+:${current}}" ;;
  esac
  export "${name}"
}

# 사설 SDK에서는 배포 prefix 안의 scanner·플러그인만 사용한다.
media_server_private_build_env() {
  local root path_query selected
  [[ "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" == /* ]] || return 1
  root="$(cd "$MEDIA_SERVER_NATIVE_MEMORY_PREFIX" && pwd -P)" || return 1
  if [[ -n "${MEDIA_SERVER_ONNXRUNTIME_ROOT:-}" ]] &&
     [[ "$(cd "$MEDIA_SERVER_ONNXRUNTIME_ROOT" && pwd -P)" != "$root" ]]; then
    echo "[SDK] ONNX Runtime prefix differs from the native memory SDK" >&2
    return 1
  fi
  path_query="$(dirname "${BASH_SOURCE[0]}")/../../packaging/native-memory/pkgconfig_path.py"
  selected="$(python3 -I -B "$path_query" --search-path "$root" "${PKG_CONFIG_PATH:-}")" || return 1
  export MEDIA_SERVER_NATIVE_MEMORY_PREFIX="$root" MEDIA_SERVER_ONNXRUNTIME_ROOT="$root" PKG_CONFIG_PATH="$selected"
}

media_server_apply_private_gst_env() {
  local root profile pc plugins scanner extra entry path_query
  media_server_private_build_env || return 1
  root="$MEDIA_SERVER_NATIVE_MEMORY_PREFIX"
  if [[ "$(uname -s)" == Darwin && -f "$root/lib/libgio-2.0.0.dylib" ]]; then
    [[ -f "$root/lib/gdk-pixbuf-2.0/loaders.cache" && -d "$root/lib/gio/modules" ]] || return 1
    export GDK_PIXBUF_MODULE_FILE="$root/lib/gdk-pixbuf-2.0/loaders.cache"
    export GIO_MODULE_DIR="$root/lib/gio/modules"
    unset GIO_EXTRA_MODULES
  fi
  profile="${MEDIA_SERVER_GST_PLUGIN_PROFILE:-headless}"
  case "${profile}" in headless|system) ;; *) return 1 ;; esac
  export MEDIA_SERVER_GST_PLUGIN_PROFILE="$profile"
  path_query="$(dirname "${BASH_SOURCE[0]}")/../../packaging/native-memory/pkgconfig_path.py"
  pc="$(python3 -B "$path_query" "$root" pkg-config pcfiledir gstreamer-1.0)" || return 1
  case "$(cd "${pc}" && pwd -P)/" in "${root}/"*) ;; *) echo "[SDK] missing private GStreamer metadata" >&2; return 1 ;; esac
  plugins="$(python3 -B "$path_query" "$root" pkg-config pluginsdir gstreamer-1.0)" || return 1
  scanner="$(python3 -B "$path_query" "$root" pkg-config pluginscannerdir gstreamer-1.0)" || return 1
  scanner="$scanner/gst-plugin-scanner"
  [[ -d "${plugins}" && -x "${scanner}" ]] || { echo "[SDK] missing private plugins or scanner" >&2; return 1; }
  local gst_tool
  for gst_tool in gst-inspect-1.0 gst-launch-1.0; do
    [[ -x "${root}/bin/${gst_tool}" ]] || { echo "[SDK] missing private ${gst_tool}" >&2; return 1; }
  done
  if [[ ! -f "$root/lib/mediaserver-girepository/Gst-1.0.typelib" ]]; then
    echo "[SDK] missing SDK-bound GStreamer type information" >&2
    return 1
  fi
  export GI_TYPELIB_PATH="$root/lib/mediaserver-girepository"
  case "${PATH}:" in "${root}/bin:"*) ;; *) export PATH="${root}/bin:${PATH}" ;; esac
  extra="${GST_PLUGIN_PATH_1_0-${GST_PLUGIN_PATH:-}}"
  if [[ -n "${MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH:-}" ]]; then
    local pattern=":${MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH}:" replacement=":${MEDIA_SERVER_GST_INPUT_PLUGIN_PATH:-}:"
    extra=":${extra}:"
    extra="${extra//"${pattern}"/${replacement}}"
    extra="${extra#:}"
    extra="${extra%:}"
  fi
  local -a roots=() supplied=()
  IFS=: read -r -a supplied <<< "${extra}"
  for entry in "${supplied[@]-}"; do [[ -z "${entry}" ]] || roots+=("${entry}"); done
  roots+=("${plugins}")
  media_server_publish_gst_paths "${scanner}" "${extra}" "${roots[@]}"
}

# 자식이 환경을 재구성해도 checkout의 활성 실행 표식으로 공식 경로를 식별한다.
media_server_official_product_active() {
  local marker="$1/.media_server.test/official-active.json"
  [[ -e "${marker}" || -L "${marker}" || -n "${MEDIA_SERVER_OFFICIAL_RUN:-}${MEDIA_SERVER_OFFICIAL_DIRECTORY:-}${MEDIA_SERVER_OFFICIAL_OUTPUT:-}" ]] &&
    [[ "$(uname -s)" == Darwin ]]
}

media_server_official_product_check() {
  local root="$1"
  shift
  python3 -IB "${root}/test/vms/official_build_owner.py" "$@"
}

media_server_prepare_product_launcher() {
  local root="$1" action="$2"
  shift 2
  if media_server_official_product_active "${root}"; then
    if [[ "${action}" == detached ]]; then
      local state
      state="$(media_server_official_product_check "${root}" detached)" || return 1
      export MEDIA_SERVER_STATE_DIR="${state}" MEDIA_SERVER_START_MODE=nohup
      local run_dir
      run_dir="$(basename "$(dirname "${state}")")"
      export MEDIA_SERVER_LAUNCHD_LABEL="com.dhseo.mediaserver.official.${run_dir//_/-}"
    else
      media_server_official_product_check "${root}" "${action}" "$@" || return 1
    fi
    export MEDIA_SERVER_SKIP_LOCAL_ENV=1
    if [[ "${action}" == consume || "${action}" == detached ]]; then
      export MEDIA_SERVER_SKIP_BUILD=1 MEDIA_SERVER_BUILD_DIR="${root}/build-gst-onnx"
      export MEDIA_SERVER_BIN_PATH="${MEDIA_SERVER_BUILD_DIR}/media_server"
    fi
  fi
}

media_server_compile_product() {
  local root="$1" dir="$2"
  if media_server_official_product_active "${root}"; then
    media_server_official_product_check "${root}" compile "${dir}" || return 1
  fi
  cmake --build "${dir}"
}

media_server_configure_build() {
  local source="$1" dir="$2" cache="$2/CMakeCache.txt"
  shift 2
  local root
  root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)" || return 1
  if media_server_official_product_active "${root}"; then
    media_server_official_product_check "${root}" configure "${dir}" || return 1
    [[ "${source}" == "${root}" ]] || return 1
  fi
  if cmake -S "${source}" -B "${dir}" "-DMEDIA_SERVER_NATIVE_MEMORY_PREFIX=${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" "$@"; then
    return 0
  fi
  # 기존 일반 빌드의 이동된 캐시만 복구한다. SDK 혼용 판정은 최초 실패로 유지한다.
  [[ -z "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" && -f "${cache}" ]] || return 1
  if grep -Eq '^MEDIA_SERVER_CONFIGURED_SDK:INTERNAL=.+' "${cache}" ||
     grep -Fxq "CMAKE_HOME_DIRECTORY:INTERNAL=${source}" "${cache}"; then
    return 1
  fi
  [[ -n "${dir}" && "${dir}" != "/" ]] || return 1
  echo "[configure] resetting moved project cache in ${dir}"
  rm -f "${cache}"
  rm -rf "${dir}/CMakeFiles"
  cmake -S "${source}" -B "${dir}" "$@"
}

media_server_check_native_binary() {
  [[ -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" ]] || return 0
  cmake "-DBINARY=$2" "-DSDK_PREFIX=${MEDIA_SERVER_NATIVE_MEMORY_PREFIX}" -DMODE=check \
    -P "$1/packaging/native-memory/binary-binding.cmake"
}

media_server_apply_homebrew_gst_env() {
  if [[ -n "${MEDIA_SERVER_NATIVE_MEMORY_PREFIX:-}" ]]; then
    media_server_apply_private_gst_env
    return $?
  fi
  # Linux의 distro GStreamer·LD_LIBRARY_PATH는 변경하지 않는다.
  [[ "$(uname -s)" == "Darwin" ]] || return 0
  local profile="${MEDIA_SERVER_GST_PLUGIN_PROFILE:-headless}"
  case "${profile}" in
    headless|system) ;;
    *) echo "[gstreamer 환경 오류] profile은 headless 또는 system이어야 합니다" >&2; return 1 ;;
  esac
  if [[ "${profile}" == "system" && -n "${MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH:-}" ]]; then
    echo "[gstreamer 환경 오류] system 진단 모드는 공통 환경 적용 전 새 셸에서 지정하세요" >&2
    return 1
  fi
  local brew_prefix="${HOMEBREW_PREFIX:-}"
  if [[ -z "${brew_prefix}" ]] && media_server_has_cmd brew; then
    brew_prefix="$(brew --prefix 2>/dev/null)" || return 1
  fi
  if [[ -z "${brew_prefix}" ]]; then
    local candidate
    for candidate in /opt/homebrew /usr/local; do
      if [[ -d "${candidate}/lib/gstreamer-1.0" ]]; then brew_prefix="${candidate}"; break; fi
    done
  fi
  [[ -n "${brew_prefix}" && -d "${brew_prefix}/lib/gstreamer-1.0" ]] || return 0
  export HOMEBREW_PREFIX="${brew_prefix}"
  media_server_prepend_env_path PATH "${brew_prefix}/bin"
  media_server_prepend_env_path PKG_CONFIG_PATH "${brew_prefix}/lib/pkgconfig:${brew_prefix}/share/pkgconfig"
  if [[ -d "${brew_prefix}/lib/girepository-1.0" ]]; then
    media_server_prepend_env_path GI_TYPELIB_PATH "${brew_prefix}/lib/girepository-1.0"
  fi
  media_server_prepend_env_path DYLD_FALLBACK_LIBRARY_PATH "${brew_prefix}/lib:/usr/local/lib:/usr/lib"
  media_server_prepend_env_path DYLD_LIBRARY_PATH "${brew_prefix}/lib:/usr/local/lib:/usr/lib"
  # 전체 패키지를 살펴보는 명시적 진단 모드는 GST 검색/registry 설정을 덮어쓰지 않는다.
  [[ "${profile}" == "headless" ]] || return 0

  local scanner="${GST_PLUGIN_SCANNER_1_0:-${GST_PLUGIN_SCANNER:-}}"
  if [[ -z "${scanner}" ]]; then
    for candidate in "${brew_prefix}/opt/gstreamer/libexec/gstreamer-1.0/gst-plugin-scanner" \
                     "${brew_prefix}/libexec/gstreamer-1.0/gst-plugin-scanner"; do
      if [[ -x "${candidate}" ]]; then scanner="${candidate}"; break; fi
    done
  fi
  if [[ -z "${scanner}" || ! -x "${scanner}" ]] || ! media_server_has_cmd python3; then
    echo "[gstreamer 환경 오류] 실행 가능한 gst-plugin-scanner와 python3가 필요합니다" >&2
    return 1
  fi
  local input="${GST_PLUGIN_PATH_1_0-${GST_PLUGIN_PATH:-}}" item
  if [[ -n "${MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH:-}" ]]; then
    # 부모가 적용한 경로 앞/뒤에 사용자 root를 추가한 경우에도 관리 캐시를 다시 수집하지 않는다.
    local managed_pattern=":${MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH}:"
    local original_replacement=":${MEDIA_SERVER_GST_INPUT_PLUGIN_PATH:-}:"
    input=":${input}:"
    input="${input//"${managed_pattern}"/${original_replacement}}"
    input="${input#:}"
    input="${input%:}"
  fi
  local -a plugin_paths=() extra_paths=()
  IFS=: read -r -a extra_paths <<< "${input}"
  # Bash 3.2는 set -u에서 비어 있는 배열도 미정의로 취급한다.
  for item in "${extra_paths[@]-}" "${brew_prefix}/lib/gstreamer-1.0" \
              "${brew_prefix}/opt/libnice-gstreamer/libexec/gstreamer-1.0"; do
    [[ -d "${item}" ]] && plugin_paths+=("${item}")
  done
  media_server_publish_gst_paths "${scanner}" "${input}" "${plugin_paths[@]}"
}

media_server_publish_gst_paths() {
  local scanner="$1" input="$2" item
  shift 2
  local common_dir project_root bundle registry
  common_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  project_root="$(cd "${common_dir}/../.." && pwd)"
  bundle="$(python3 "${common_dir}/gst_plugin_cache.py" \
    "${MEDIA_SERVER_GST_CACHE_DIR:-${project_root}/.media_server.gstreamer}" \
    "${scanner}" "$@")" || return 1
  registry="${GST_REGISTRY_1_0-${GST_REGISTRY:-}}"
  if [[ -z "${registry}" || "${registry}" == "${MEDIA_SERVER_GST_MANAGED_REGISTRY:-}" ]]; then
    registry="${bundle}/registry.bin"
    export MEDIA_SERVER_GST_MANAGED_REGISTRY="${registry}"
  fi
  local -a mirror_paths=()
  for item in "${bundle}/plugins/"*; do
    [[ -d "${item}" ]] && mirror_paths+=("${item}")
  done
  local joined
  joined="$(IFS=:; printf '%s' "${mirror_paths[*]}")"
  export MEDIA_SERVER_GST_INPUT_PLUGIN_PATH="${input}"
  export MEDIA_SERVER_GST_MANAGED_PLUGIN_PATH="${joined}"
  export GST_PLUGIN_PATH_1_0="${joined}" GST_PLUGIN_PATH="${joined}"
  export GST_PLUGIN_SYSTEM_PATH_1_0='' GST_PLUGIN_SYSTEM_PATH=''
  export GST_PLUGIN_SCANNER_1_0="${scanner}" GST_PLUGIN_SCANNER="${scanner}"
  export GST_REGISTRY_1_0="${registry}" GST_REGISTRY="${registry}"
}

media_server_is_tcp_listening() {
  local port="$1"

  if [[ -z "${port}" ]]; then
    return 1
  fi

  if media_server_has_cmd lsof; then
    lsof -nP -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi

  if media_server_has_cmd ss; then
    ss -ltnH "sport = :${port}" >/dev/null 2>&1
    return $?
  fi

  if media_server_has_cmd netstat; then
    netstat -ltn 2>/dev/null | grep -E "[:.]${port}([[:space:]]|$)" | grep -E "LISTEN|LISTENING" >/dev/null 2>&1
    return $?
  fi

  return 1
}

media_server_has_listener_probe() {
  if media_server_has_cmd lsof || media_server_has_cmd ss || media_server_has_cmd netstat; then
    return 0
  fi
  return 1
}

media_server_check_gst_dev_tools() {
  local missing=0

  if ! media_server_has_cmd cmake; then
    echo "[env] missing required command: cmake"
    missing=1
  fi

  if ! media_server_has_cmd pkg-config; then
    echo "[env] missing required command: pkg-config"
    missing=1
  else
    if ! pkg-config --exists gstreamer-1.0 gstreamer-rtsp-server-1.0 >/dev/null 2>&1; then
      echo "[env] pkg-config cannot find gstreamer-1.0 or gstreamer-rtsp-server-1.0"
      missing=1
    fi
  fi

  if (( missing != 0 )); then
    echo "[env] install/deps check: failed"
    echo "  run: ./server.sh install"
    return 1
  fi

  return 0
}

media_server_can_bind_udp_port() {
  local addr="$1"
  local port="$2"

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$addr" "$port" <<'PY'
import socket
import sys

addr = sys.argv[1]
port = int(sys.argv[2])
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
try:
    sock.bind((addr, port))
except OSError:
    sys.exit(1)
else:
    sys.exit(0)
finally:
    sock.close()
PY
    return $?
  fi

  # 주요 동작: python3가 없으면 shell 수준의 perl probe로 UDP bind 가능 여부를 확인한다.
  perl -e 'use IO::Socket::INET; my $s = IO::Socket::INET->new(LocalHost=>$ARGV[0], LocalPort=>$ARGV[1], Proto=>"udp") and exit 0; exit 1' \
    "${addr}" "${port}" 2>/dev/null
  return $?
}

media_server_can_bind_tcp_port() {
  local addr="$1"
  local port="$2"

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$addr" "$port" <<'PY'
import socket
import sys

addr = sys.argv[1]
port = int(sys.argv[2])
sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    sock.bind((addr, port))
except OSError:
    sys.exit(1)
else:
    sys.exit(0)
finally:
    sock.close()
PY
    return $?
  fi

  # 주요 동작: python3가 없으면 shell 수준의 perl probe로 TCP bind 가능 여부를 확인한다.
  perl -e 'use IO::Socket::INET; my $s = IO::Socket::INET->new(LocalHost=>$ARGV[0], LocalPort=>$ARGV[1], Proto=>"tcp", Listen=>1, ReuseAddr=>1) and exit 0; exit 1' \
    "${addr}" "${port}" 2>/dev/null
  return $?
}

media_server_tcp_bind_error() {
  local addr="$1"
  local port="$2"

  if command -v python3 >/dev/null 2>&1; then
    python3 - "$addr" "$port" <<'PY'
import socket
import sys

addr = sys.argv[1]
port = int(sys.argv[2])
sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
try:
    sock.bind((addr, port))
except OSError as exc:
    print(f"{exc.__class__.__name__}: {exc}")
    sys.exit(0)
else:
    sys.exit(1)
finally:
    sock.close()
PY
    return $?
  fi

  # 주요 동작: python3가 없으면 bind 실패 세부 원인을 알 수 없으므로 일반 메시지를 반환한다.
  if media_server_can_bind_tcp_port "${addr}" "${port}"; then
    return 1
  fi
  printf 'bind probe failed'
  return 0
}

media_server_is_tcp_bind_forbidden() {
  local addr="$1"
  local port="$2"

  if media_server_can_bind_tcp_port "${addr}" "${port}"; then
    return 1
  fi
  return 0
}

media_server_http_healthcheck() {
  local addr="$1"
  local port="$2"
  local path="${3:-/health}"

  if ! media_server_has_cmd curl; then
    return 1
  fi

  curl -fsS --max-time 2 "http://${addr}:${port}${path}" >/dev/null 2>&1
  return $?
}

media_server_rtsp_preflight() {
  local uri="$1"
  local timeout_ms="${2:-1500}"

  if [[ "${timeout_ms}" -le 0 ]]; then
    echo "RTSP preflight disabled"
    return 0
  fi

  if ! command -v python3 >/dev/null 2>&1; then
    echo "python3 not found"
    return 1
  fi

  python3 - "$uri" "$timeout_ms" <<'PY'
import socket
import sys
import urllib.parse

uri = sys.argv[1]
timeout_ms = int(sys.argv[2])

try:
    parsed = urllib.parse.urlparse(uri)
except Exception as exc:
    print(f"invalid RTSP URI: {exc}")
    sys.exit(1)

if not parsed.scheme or not parsed.hostname:
    print(f"invalid RTSP URI: {uri}")
    sys.exit(1)

host = parsed.hostname
port = parsed.port or 554

last_error = None
try:
    infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
except OSError as exc:
    print(f"failed to resolve RTSP host '{host}': {exc}")
    sys.exit(1)

timeout_s = timeout_ms / 1000.0
for family, socktype, proto, _canon, sockaddr in infos:
    sock = socket.socket(family, socktype, proto)
    try:
        sock.settimeout(timeout_s)
        sock.connect(sockaddr)
    except OSError as exc:
        last_error = exc
    else:
        print(f"RTSP preflight ok: {host}:{port}")
        sys.exit(0)
    finally:
        sock.close()

if last_error is None:
    print(f"RTSP preflight failed for {host}:{port}")
else:
    print(f"RTSP preflight failed for {host}:{port} within {timeout_ms}ms ({last_error})")
sys.exit(1)
PY
}

media_server_is_udp_env_restricted() {
  local addr="$1"
  local -a test_ports=(44000 44001 44002 44010 44011 44100)
  local ok=0
  local p

  for p in "${test_ports[@]}"; do
    if media_server_can_bind_udp_port "${addr}" "${p}"; then
      ok=1
      break
    fi
  done

  if [[ ${ok} -eq 1 ]]; then
    return 1
  fi
  return 0
}
