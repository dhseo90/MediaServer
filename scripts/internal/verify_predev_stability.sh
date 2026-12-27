#!/usr/bin/env bash
# 파일 용도: 기능 개발 재개 전 smoke, VA/event POST, cleanup, summary report를 한 번에 검증한다.
# 동작 요약: 테스트 서버를 직접 시작/종료하며 30~60분 단위 안정화 검증과 리포트 생성을 수행한다.
set -euo pipefail
unset MallocStackLogging MallocStackLoggingDirectory MEDIA_SERVER_PREDEV_CONTROL

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
source "${SCRIPT_DIR}/official_test_environment.sh"
media_server_test_environment

BUILD_DIR="${MEDIA_SERVER_VERIFY_PREDEV_BUILD_DIR:-build-gst-onnx}"
RTSP_PORT="${MEDIA_SERVER_VERIFY_PREDEV_RTSP_PORT:-8555}"
HTTP_PORT="${MEDIA_SERVER_VERIFY_PREDEV_HTTP_PORT:-8081}"
RTSP_LISTEN_ADDRESS="${MEDIA_SERVER_VERIFY_PREDEV_RTSP_LISTEN_ADDRESS:-}"
HTTP_LISTEN_ADDRESS="${MEDIA_SERVER_VERIFY_PREDEV_HTTP_LISTEN_ADDRESS:-}"
HTTP_BASE="${MEDIA_SERVER_VERIFY_PREDEV_HTTP_BASE:-http://127.0.0.1:${HTTP_PORT}}"
SOAK_MINUTES="${MEDIA_SERVER_VERIFY_PREDEV_SOAK_MINUTES:-30}"
VA_EVENT_DURATION_S="${MEDIA_SERVER_VERIFY_PREDEV_VA_EVENT_DURATION_S:-30}"
REDACTION_DURATION_S="${MEDIA_SERVER_VERIFY_PREDEV_REDACTION_DURATION_S:-12}"
HEARTBEAT_INTERVAL_S="${MEDIA_SERVER_VERIFY_PREDEV_HEARTBEAT_INTERVAL_S:-30}"
AUTH_MODE="${MEDIA_SERVER_VERIFY_PREDEV_AUTH_MODE:-off}"
RUN_ID="predev-$(date +%s)-$$"
WORK_DIR="${MEDIA_SERVER_PREDEV_OWNED_WORK:-/tmp/media_server_${RUN_ID}}"
SERVER_OWNER=""
SERVER_CONTROL=""
STEPS_FILE="${WORK_DIR}/steps.ndjson"
SERVER_PROCESS_LEDGER_FILE="${WORK_DIR}/server-process-ledger.ndjson"
SUMMARY_FILE="${MEDIA_SERVER_VERIFY_PREDEV_SUMMARY_FILE:-/tmp/media_server_${RUN_ID}_summary.json}"
REPORT_FILE="${MEDIA_SERVER_VERIFY_PREDEV_REPORT_FILE:-/tmp/media_server_${RUN_ID}_report.md}"
REPORT_HTML_FILE="${MEDIA_SERVER_VERIFY_PREDEV_REPORT_HTML_FILE:-/tmp/media_server_${RUN_ID}_report.html}"
SERVER_LOG="${WORK_DIR}/server.log"
SERVER_PID=""
PASS_COUNT=0
FAIL_COUNT=0
SKIP_COUNT=0
NOT_RUN_COUNT=0
SKIP_BUILD=0
QUICK_MODE=0
INCLUDE_EXTERNAL_TURN=0
INCLUDE_EXTERNAL_CLIENT=0
INCLUDE_REDACTION="${MEDIA_SERVER_VERIFY_PREDEV_INCLUDE_REDACTION:-1}"
FAIL_FAST=0
FIXTURE_FIRST_FAIL=0
FIXTURE_CUMULATIVE_FAIL=0
FIRST_FAILED_CASE=""

if [[ -n "${MEDIA_SERVER_PREDEV_OWNED_WORK:-}" ]]; then
  python3 -IB - "${WORK_DIR}" "${MEDIA_SERVER_PREDEV_WORK_ID:?}" <<'CHECK'
import os, pathlib, stat, sys
p = pathlib.Path(sys.argv[1])
s = p.lstat()
if not (p.parent == pathlib.Path('/tmp').resolve() and p.name.startswith('media_server_predev-')
        and p == p.resolve() and stat.S_ISDIR(s.st_mode) and s.st_uid == os.getuid()
        and s.st_mode & 0o077 == 0 and f'{s.st_dev}:{s.st_ino}' == sys.argv[2] and not any(p.iterdir())):
    raise SystemExit('foreign predev acquisition')
CHECK
else
  mkdir -m 700 "${WORK_DIR}"
fi

# 사용 가능한 옵션과 안정화 검증 기준을 출력한다.
usage() {
  cat <<EOF_USAGE
기능 개발 재개 전 안정화 검증

Usage:
  ./server.sh verify-predev [options]

Options:
  --soak-minutes <n>       VA/event POST 반복 안정화 시간. 기본 ${SOAK_MINUTES}
  --quick                  개발 중 빠른 확인. soak=1분, VA event duration=30초
  --skip-build             cmake build 단계를 생략
  --rtsp-port <port>       테스트 RTSP port. 기본 ${RTSP_PORT}
  --http-port <port>       테스트 HTTP port. 기본 ${HTTP_PORT}
  --rtsp-listen-address <addr>
                           테스트 RTSP bind address. 기본은 로컬 검증 127.0.0.1, --include-external-client 0.0.0.0
  --http-listen-address <addr>
                           테스트 HTTP bind address. 기본은 로컬 검증 127.0.0.1, --include-external-client 0.0.0.0
  --summary-file <path>    predev summary JSON 출력 경로
  --report-file <path>     summarize-reports Markdown 출력 경로
  --report-html-file <path>
                           summarize-reports HTML 출력 경로
  --include-external-turn  외부 운영 TURN credential/relay 검증을 hard gate로 포함
  --include-external-client
                           LAN IP 외부 클라이언트 접근성도 hard gate로 포함
  --skip-redaction         사람 객체 자동 모자이크 검증을 predev 묶음에서 제외
  --heartbeat-interval <n> 긴 step 진행 중 상태 출력 주기. 기본 ${HEARTBEAT_INTERVAL_S}초, 0이면 끔
  --fail-fast             첫 실패 뒤 일반 검증을 중단하고 cleanup/report만 수행
  --fixture-first-fail    contract 전용 fast case loop. 두 번째 case 실패와 이후 not-run을 검증
  --fixture-cumulative-fail
                           contract 전용 legacy case loop. 실패 뒤 후속 case 실행을 검증
  -h, --help               도움말 출력

기준:
  - 통합 smoke, VA event, redaction, event POST schema/recovery/queue를 확인합니다.
  - predev 테스트 서버는 기본 MEDIA_SERVER_AUTH_MODE=off로 시작합니다.
    다른 auth mode를 의도적으로 검증하려면 MEDIA_SERVER_VERIFY_PREDEV_AUTH_MODE를 지정합니다.
  - 종료 시 runtime session/stream/tap cleanup과 8080/8081/8554/8555 listener 정리를 hard check합니다.
  - LAN IP 외부 접근성은 bind/방화벽 영향이 커서 --include-external-client 지정 시에만 hard gate로 포함합니다.
  - 외부 TURN credential이 없는 환경에서는 외부 TURN hard gate를 기본 포함하지 않습니다.
EOF_USAGE
}

# CLI 옵션을 환경 기본값 위에 덮어쓴다.
parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --soak-minutes)
        SOAK_MINUTES="${2:-}"
        shift 2
        ;;
      --quick)
        QUICK_MODE=1
        SOAK_MINUTES=1
        VA_EVENT_DURATION_S=30
        REDACTION_DURATION_S=10
        shift
        ;;
      --skip-build)
        SKIP_BUILD=1
        shift
        ;;
      --rtsp-port)
        RTSP_PORT="${2:-}"
        shift 2
        ;;
      --http-port)
        HTTP_PORT="${2:-}"
        HTTP_BASE="http://127.0.0.1:${HTTP_PORT}"
        shift 2
        ;;
      --rtsp-listen-address)
        RTSP_LISTEN_ADDRESS="${2:-}"
        shift 2
        ;;
      --http-listen-address)
        HTTP_LISTEN_ADDRESS="${2:-}"
        shift 2
        ;;
      --summary-file)
        SUMMARY_FILE="${2:-}"
        shift 2
        ;;
      --report-file)
        REPORT_FILE="${2:-}"
        shift 2
        ;;
      --report-html-file)
        REPORT_HTML_FILE="${2:-}"
        shift 2
        ;;
      --include-external-turn)
        INCLUDE_EXTERNAL_TURN=1
        shift
        ;;
      --include-external-client)
        INCLUDE_EXTERNAL_CLIENT=1
        shift
        ;;
      --skip-redaction)
        INCLUDE_REDACTION=0
        shift
        ;;
      --heartbeat-interval)
        HEARTBEAT_INTERVAL_S="${2:-}"
        shift 2
        ;;
      --fail-fast)
        FAIL_FAST=1
        shift
        ;;
      --fixture-first-fail)
        FIXTURE_FIRST_FAIL=1
        FAIL_FAST=1
        shift
        ;;
      --fixture-cumulative-fail)
        FIXTURE_CUMULATIVE_FAIL=1
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        echo "알 수 없는 verify-predev 옵션입니다: $1"
        usage
        exit 1
        ;;
    esac
  done
}

# 일반 진행 메시지를 같은 prefix로 출력한다.
log_info() { echo "[info] $*"; }

# 필수 도구가 없으면 검증을 시작하지 않는다.
require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "[fail] 필수 도구가 없습니다: $1"
    exit 1
  fi
}

is_truthy() {
  case "${1:-}" in
    1|true|TRUE|yes|YES|on|ON) return 0 ;;
    *) return 1 ;;
  esac
}

is_codex_in_app_browser_environment() {
  [[ -n "${CODEX_SHELL:-}" || -n "${CODEX_THREAD_ID:-}" || -n "${CODEX_INTERNAL_ORIGINATOR_OVERRIDE:-}" ]]
}

chrome_fallback_allowed_for_codex() {
  [[ "${MEDIA_SERVER_UI_BROWSER_MODE:-auto}" == "chrome" ]] && is_truthy "${MEDIA_SERVER_ALLOW_CHROME_FALLBACK:-0}"
}

detect_rule_ui_chrome_path() {
  if is_codex_in_app_browser_environment && ! chrome_fallback_allowed_for_codex; then
    return 1
  fi
  case "${MEDIA_SERVER_UI_BROWSER_MODE:-auto}" in
    in-app|static) return 1 ;;
  esac
  local configured="${MEDIA_SERVER_VERIFY_RULE_UI_CHROME_PATH:-${CHROME_PATH:-}}"
  if [[ -n "${configured}" ]]; then
    printf '%s\n' "${configured}"
    return 0
  fi
  local candidate
  for candidate in \
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
    "/Applications/Chromium.app/Contents/MacOS/Chromium" \
    "/usr/bin/google-chrome" \
    "/usr/bin/chromium" \
    "/usr/bin/chromium-browser"; do
    if [[ -x "${candidate}" ]]; then
      printf '%s\n' "${candidate}"
      return 0
    fi
  done
  return 1
}

# 양수 정수 옵션이 잘못 들어오면 조기 중단한다.
assert_non_negative_int() {
  local value="$1"
  local name="$2"
  if ! [[ "${value}" =~ ^[0-9]+$ ]]; then
    echo "[fail] ${name}은 0 이상의 정수여야 합니다: ${value}"
    exit 1
  fi
}

# step 결과를 summary에서 읽을 수 있도록 NDJSON으로 누적한다.
append_step() {
  local name="$1"
  local result="$2"
  local command="$3"
  local log_file="$4"
  local duration_sec="$5"
  local context="${6:-}"
  local stdout_file="${7:-}"
  local stderr_file="${8:-}"
  local reproduction_command="${9:-${command}}"
  python3 - "${STEPS_FILE}" "${name}" "${result}" "${command}" "${log_file}" "${duration_sec}" "${context}" "${stdout_file}" "${stderr_file}" "${reproduction_command}" <<'PY'
import json
import pathlib
import sys

def tail(path_value):
    path = pathlib.Path(path_value) if path_value else None
    if path is None or not path.exists() or not path.is_file():
        return []
    return path.read_text(encoding="utf-8", errors="replace").splitlines()[-20:]

record = {
    "name": sys.argv[2],
    "result": sys.argv[3],
    "command": sys.argv[4],
    "logFile": sys.argv[5],
    "durationSec": float(sys.argv[6]),
    "context": sys.argv[7],
    "stdoutFile": sys.argv[8],
    "stderrFile": sys.argv[9],
    "stdoutTail": tail(sys.argv[8]) if sys.argv[3] == "fail" else [],
    "stderrTail": tail(sys.argv[9]) if sys.argv[3] == "fail" else [],
    "reproductionCommand": sys.argv[10] or sys.argv[4],
}
with pathlib.Path(sys.argv[1]).open("a", encoding="utf-8") as handle:
    handle.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
PY
}

mark_first_failure() {
  local name="$1"
  if [[ -z "${FIRST_FAILED_CASE}" ]]; then
    FIRST_FAILED_CASE="${name}"
  fi
}

print_first_failure_evidence() {
  local name="$1"
  local context="$2"
  local stderr_file="$3"
  local reproduction_command="$4"
  if [[ "${FIRST_FAILED_CASE}" != "${name}" ]]; then
    return 0
  fi
  echo "[first-fail] context: ${context}"
  echo "[first-fail] stderr:"
  if [[ -n "${stderr_file}" && -s "${stderr_file}" ]]; then
    tail -n 80 "${stderr_file}" || true
  else
    echo "(empty)"
  fi
  echo "[first-fail] reproduce: ${reproduction_command}"
}

step_recorded() {
  local name="$1"
  [[ -f "${STEPS_FILE}" ]] && grep -Fq "\"name\":\"${name}\"" "${STEPS_FILE}"
}

append_not_run_step() {
  local name="$1"
  local command="$2"
  local reason="${3:-first failure ${FIRST_FAILED_CASE}}"
  if step_recorded "${name}"; then
    return 0
  fi
  NOT_RUN_COUNT=$((NOT_RUN_COUNT + 1))
  append_step "${name}" "not-run" "${command}" "" 0 \
    "not run after first failure ${FIRST_FAILED_CASE}: ${reason}" "" "" "${command}"
  echo "[not-run] ${name}: first failure=${FIRST_FAILED_CASE}"
}

write_combined_step_log() {
  local log_file="$1"
  local stdout_file="$2"
  local stderr_file="$3"
  {
    echo "[stdout]"
    [[ -f "${stdout_file}" ]] && sed -n '1,$p' "${stdout_file}"
    echo "[stderr]"
    [[ -f "${stderr_file}" ]] && sed -n '1,$p' "${stderr_file}"
  } >"${log_file}"
}

# shell command를 실행하고 성공/실패와 로그 경로를 기록한다.
run_step() {
  local name="$1"
  local command="$2"
  local log_file="${WORK_DIR}/${name//[^A-Za-z0-9_]/_}.log"
  local stdout_file="${WORK_DIR}/${name//[^A-Za-z0-9_]/_}.stdout.log"
  local stderr_file="${WORK_DIR}/${name//[^A-Za-z0-9_]/_}.stderr.log"
  local event_root="${MEDIA_SERVER_VERIFY_EVENT_POST_EVIDENCE_ROOT:-$(dirname "${SUMMARY_FILE}")}"
  local context="case=${name}; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}; httpBase=${HTTP_BASE}; authMode=${AUTH_MODE}; workDir=${WORK_DIR}"
  local started_at="${SECONDS}"
  local next_heartbeat=$((SECONDS + HEARTBEAT_INTERVAL_S))
  log_info "${name} 시작"
  (
    cd "${ROOT_DIR}" || exit 1
    env -u BASH_ENV MEDIA_SERVER_VERIFY_EVENT_POST_CASE="${name}" MEDIA_SERVER_VERIFY_EVENT_POST_EVIDENCE_ROOT="${event_root}" bash -c "${command}" || exit $?
    if [[ -n "${MEDIA_SERVER_LONGRUN_INVOCATION:-}" && -n "${MEDIA_SERVER_PREDEV_OWNED_WORK:-}" &&
          ( "$name" == integrated-smoke || "$name" == external-turn-hard-gate ) ]]; then
      # 같은 단계 안에서 한 번만 반환을 기다린다. 다음 cycle의 즉시 idle 검사는 유지한다.
      node --input-type=module - "$name" "$SERVER_CONTROL" "$SERVER_PID" "$HTTP_BASE" "$SERVER_OWNER" <<'JS' || exit 2
const release=process.hrtime.bigint();
const [owner,dir,pid,base,supervisor]=process.argv.slice(2);
const fs=await import("node:fs");
const {observeHandoff}=await import("./test/vms/events_browser.mjs");
const alive=()=>{
  for(const id of [Number(supervisor),Number(pid),-Number(pid)])process.kill(id,0);
  return !fs.existsSync(dir+"/exit.json") && JSON.parse(fs.readFileSync(dir+"/pid.json"))===Number(pid);
};
const proof=await observeHandoff(owner,Number(pid),base,process.env.MEDIA_SERVER_LONGRUN_INVOCATION,release,
  alive,(phase,result)=>console.error(JSON.stringify({phase,pid,result})));
fs.writeFileSync(dir+"/"+owner+".json",JSON.stringify(proof),{flag:"wx",mode:0o600});
JS
    fi
  ) >"${stdout_file}" 2>"${stderr_file}" &
  local step_pid="$!"
  while kill -0 "${step_pid}" >/dev/null 2>&1; do
    if [[ "${HEARTBEAT_INTERVAL_S}" =~ ^[0-9]+$ ]] && (( HEARTBEAT_INTERVAL_S > 0 && SECONDS >= next_heartbeat )); then
      local elapsed=$((SECONDS - started_at))
      echo "[info] ${name} 진행 중 (${elapsed}s) log=${log_file}"
      if [[ -s "${stdout_file}" ]]; then
        tail -n 2 "${stdout_file}" | sed 's/^/[stdout-tail] /' || true
      fi
      if [[ -s "${stderr_file}" ]]; then
        tail -n 2 "${stderr_file}" | sed 's/^/[stderr-tail] /' || true
      fi
      next_heartbeat=$((SECONDS + HEARTBEAT_INTERVAL_S))
    fi
    sleep 1
  done
  if wait "${step_pid}"; then
    local duration=$((SECONDS - started_at))
    write_combined_step_log "${log_file}" "${stdout_file}" "${stderr_file}"
    PASS_COUNT=$((PASS_COUNT + 1))
    append_step "${name}" "pass" "${command}" "${log_file}" "${duration}" "${context}" "${stdout_file}" "${stderr_file}" "${command}"
    echo "[pass] ${name} (${duration}s)"
    return 0
  else
    # 반환 확인 실패를 상위의 누적 모드로 덮지 않는다. 기존 미실행 기록과 정리 경로를 따른다.
    local step_status=$?
    case "$name:$step_status" in
      integrated-smoke:2|external-turn-hard-gate:2) FAIL_FAST=1 ;;
    esac
  fi
  local duration=$((SECONDS - started_at))
  write_combined_step_log "${log_file}" "${stdout_file}" "${stderr_file}"
  FAIL_COUNT=$((FAIL_COUNT + 1))
  mark_first_failure "${name}"
  append_step "${name}" "fail" "${command}" "${log_file}" "${duration}" "${context}" "${stdout_file}" "${stderr_file}" "${command}"
  echo "[fail] ${name} (${duration}s) log=${log_file}"
  print_first_failure_evidence "${name}" "${context}" "${stderr_file}" "${command}"
  return 1
}

# fail-fast 모드에서 이미 실패가 기록됐는지 확인한다.
fail_fast_triggered() {
  [[ "${FAIL_FAST}" == "1" && "${FAIL_COUNT}" -gt 0 ]]
}

# 외부 운영 TURN credential과 relay policy가 준비된 경우에만 hard gate를 수행한다.
run_external_turn_gate() {
  if [[ "${INCLUDE_EXTERNAL_TURN}" != "1" ]]; then
    echo "[info] external-turn-hard-gate: --include-external-turn 미지정으로 기본 안정 묶음에서는 제외"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    append_step "external-turn-hard-gate" "skip" "--include-external-turn not requested" "" 0
    return 0
  fi
  if [[ -z "${MEDIA_SERVER_WEBRTC_TURN_SERVER:-${MEDIA_SERVER_VERIFY_WEBRTC_EXTERNAL_TURN_SERVER:-}}" ]]; then
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "external-turn-hard-gate"
    append_step "external-turn-hard-gate" "fail" "missing TURN credential" "" 0 \
      "case=external-turn-hard-gate; missing TURN credential; httpBase=${HTTP_BASE}" "" "" \
      "MEDIA_SERVER_WEBRTC_TURN_SERVER='<provide-secret>' MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY=relay ./server.sh verify-webrtc-ice --external-turn"
    echo "[fail] external-turn-hard-gate: MEDIA_SERVER_WEBRTC_TURN_SERVER 또는 MEDIA_SERVER_VERIFY_WEBRTC_EXTERNAL_TURN_SERVER가 필요합니다"
    print_first_failure_evidence "external-turn-hard-gate" \
      "case=external-turn-hard-gate; missing TURN credential; httpBase=${HTTP_BASE}" "" \
      "MEDIA_SERVER_WEBRTC_TURN_SERVER='<provide-secret>' MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY=relay ./server.sh verify-webrtc-ice --external-turn"
    return 1
  fi
  if [[ "${MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY:-all}" != "relay" ]]; then
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "external-turn-hard-gate"
    append_step "external-turn-hard-gate" "fail" "missing relay policy" "" 0 \
      "case=external-turn-hard-gate; missing relay policy; httpBase=${HTTP_BASE}" "" "" \
      "MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY=relay ./server.sh verify-webrtc-ice --external-turn"
    echo "[fail] external-turn-hard-gate: MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY=relay가 필요합니다"
    print_first_failure_evidence "external-turn-hard-gate" \
      "case=external-turn-hard-gate; missing relay policy; httpBase=${HTTP_BASE}" "" \
      "MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY=relay ./server.sh verify-webrtc-ice --external-turn"
    return 1
  fi
  run_step "external-turn-hard-gate" \
    "MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} MEDIA_SERVER_VERIFY_WEBRTC_ICE_HTTP_BASE=${HTTP_BASE} ./server.sh verify-webrtc-ice --external-turn" || true
}

# 지정 port에 listener가 남아 있는지 확인한다.
port_has_listener() {
  local port="$1"
  lsof -nP -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1
}

# 테스트 서버 시작 전에 충돌할 port가 없는지 확인한다.
ensure_start_ports_free() {
  local busy=0
  for port in "${RTSP_PORT}" "${HTTP_PORT}"; do
    if port_has_listener "${port}"; then
      echo "[fail] port ${port}가 이미 사용 중입니다. 기존 서버를 정리한 뒤 다시 실행하세요."
      busy=1
    fi
  done
  [[ "${busy}" -eq 0 ]]
}

# health endpoint가 응답할 때까지 foreground 서버 기동을 기다린다.
wait_for_health() {
  local deadline=$((SECONDS + 60)) pgid command
  HEALTH_RESULT=owner-unconfirmed
  [[ "$SERVER_PID" =~ ^[1-9][0-9]*$ ]] || return 1
  while (( SECONDS < deadline )); do
    if [[ -f "$SERVER_CONTROL/exit.json" ]] || ! kill -0 "$SERVER_OWNER" 2>/dev/null; then
      HEALTH_RESULT=early-exit
      return 1
    fi
    pgid="$(ps -p "$SERVER_PID" -o pgid= 2>/dev/null | tr -d ' ' || true)"
    command="$(ps -p "$SERVER_PID" -o comm= 2>/dev/null || true)"
    if [[ "$pgid" == "$SERVER_PID" && "${command##*/}" == media_server &&
          "$(cat "$SERVER_CONTROL/exec-requested" 2>/dev/null || true)" == "$SERVER_PID" ]]; then
      PRODUCT_OBSERVED=1
      if curl -fsS --max-time 2 "${HTTP_BASE}/health" >/dev/null 2>&1 &&
          lsof -nP -a -p "$SERVER_PID" -iTCP:"$HTTP_PORT" -sTCP:LISTEN >/dev/null 2>&1 &&
          [[ ! -f "$SERVER_CONTROL/exit.json" ]]; then
        HEALTH_RESULT=ready
        return 0
      fi
    fi
    sleep 1
  done
  if [[ -f "$SERVER_CONTROL/exit.json" ]] || ! kill -0 "$SERVER_OWNER" 2>/dev/null; then
    HEALTH_RESULT=early-exit
    return 1
  fi
  HEALTH_RESULT=launch-timeout
  if [[ "$PRODUCT_OBSERVED" == 1 && "$pgid" == "$SERVER_PID" && ! -f "$SERVER_CONTROL/exit.json" ]] &&
      kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$SERVER_OWNER" 2>/dev/null; then
    HEALTH_RESULT=health-timeout
  fi
  return 1
}

# 최초 상태와 나중에 확인한 반환을 분리한다. 감독기 원본은 수정하지 않는다.
server_outcome() {
  python3 -IB - "$SERVER_CONTROL" "$SERVER_PID" "$1" "$2" "$3" "$PRODUCT_OBSERVED" <<'PY'
import hashlib, json, sys
from pathlib import Path
control, expected, stage, reason, elapsed, observed = sys.argv[1:]
root = Path(control)
record = dict(stage=stage, reason=reason, elapsedSeconds=int(elapsed), productObserved=observed=="1")
def read(name):
    try:
        data = (root/name).read_bytes()
        record[name] = hashlib.sha256(data).hexdigest()
        return json.loads(data)
    except (OSError, ValueError):
        return None
pid, result, request = map(read, ["pid.json","exit.json","exec-requested"])
bound = type(pid) is int and pid > 0 and str(pid) == expected
returned = False
if bound and isinstance(result, dict) and pid == result.get("pid") == result.get("pgid"):
    code = result.get("exitCode")
    returned = result.get("groupAbsent") is True and result.get("errors") == [] and type(code) is int
    record.update(exitCode=code, signal=-code if type(code) is int and code < 0 else None,
                  signals=result.get("signals"), groupReturned=returned)
    if stage == "start" and reason == "early-exit":
        record["reason"] = ("product-early-exit" if observed == "1" else
                            "exec-unconfirmed-exit" if request == pid else "pre-exec-exit")
record.update(pid=pid, bound=bound, execRequested=bound and request==pid)
with (root/(stage+".json")).open("x") as out:
    json.dump(record, out)
print(json.dumps(record, separators=(",",":")))
if not bound or (stage != "start" and not returned):
    sys.exit(1)
PY
}

# event POST 설정을 포함한 테스트 서버를 foreground script 기반 background process로 시작한다.
start_server() {
  local queue_size="$1"
  if ! ensure_start_ports_free; then
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "server-start-queue-${queue_size}"
    append_step "server-start-queue-${queue_size}" "fail" "port preflight" "${SERVER_LOG}" 0 \
      "case=server-start-queue-${queue_size}; busy port; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}" "" "" \
      "MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} ./scripts/internal/run_server_foreground.sh"
    print_first_failure_evidence "server-start-queue-${queue_size}" \
      "case=server-start-queue-${queue_size}; busy port; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}" \
      "" \
      "MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} ./scripts/internal/run_server_foreground.sh"
    return 1
  fi
  # 같은 실행의 재기동은 녹화 상태를 유지하며 상속 경로와 symlink를 사용하지 않는다.
  local recording_root="${WORK_DIR}/recordings"
  if [[ ! -d "${WORK_DIR}" || -L "${WORK_DIR}" || -L "${recording_root}" ]] ||
      ! mkdir -p "${recording_root}"; then
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "server-start-queue-${queue_size}"
    append_step "server-start-queue-${queue_size}" "fail" "recording storage isolation" "${SERVER_LOG}" 0 \
      "test-owned recording root required: ${recording_root}"
    log_info "테스트 소유 녹화 저장소 준비 실패: ${recording_root}"
    return 1
  fi
  local launch_start=$SECONDS
  HEALTH_RESULT=ready
  PRODUCT_OBSERVED=0
  SERVER_CONTROL="$(mktemp -d "${WORK_DIR}/server.XXXXXX")"
  if [[ -n "${MEDIA_SERVER_LONGRUN_STORAGE_ROOT:-}" ]]; then
    SERVER_LOG="${WORK_DIR}/product-${queue_size}.log"
  fi
  log_info "server 시작: rtsp=${RTSP_PORT} http=${HTTP_PORT} eventPostQueue=${queue_size} authMode=${AUTH_MODE}"
  (
    cd "${ROOT_DIR}"
    local -a launch=(./scripts/internal/run_server_foreground.sh)
    if [[ -n "${MEDIA_SERVER_LONGRUN_STORAGE_ROOT:-}" ]]; then
      export MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED=1
      export MEDIA_SERVER_EVENT_STORAGE_TRACE=1 MEDIA_SERVER_SHUTDOWN_PROBE=stop
      export MEDIA_SERVER_EVENT_STORAGE_TRACE_PATH="${MEDIA_SERVER_LONGRUN_STORAGE_ROOT}/trace"
      export MEDIA_SERVER_VERIFY_MEMORY_ATTRIBUTION=1 MEDIA_SERVER_VERIFY_MEMORY_COMPACT=0
      # 5초 간격 1,600개 한도에 통합 smoke 시간도 포함된다. 120분은 외부 힙과 실제 저장·POST 원본을 쓴다.
      # SAFE-009의 동일 세션 제품 트랙은 기존 30분 주 서버의 봉인 로그에서만 읽는다.
      if [[ "${SOAK_MINUTES}" == 30 && "${queue_size}" == 256 ]]; then export MEDIA_SERVER_WEBRTC_TRACE=1; fi
      export MEDIA_SERVER_VERIFY_RECORDING_RESOURCE_TRACE=0
      if [[ "${SOAK_MINUTES}" == 30 ]]; then export MEDIA_SERVER_VERIFY_RECORDING_RESOURCE_TRACE=1; fi
    fi
    export MEDIA_SERVER_PREDEV_CONTROL="$SERVER_CONTROL"
    unset MallocStackLogging MallocStackLoggingDirectory
    MEDIA_SERVER_BUILD_DIR="${BUILD_DIR}" \
    MEDIA_SERVER_SKIP_BUILD=1 \
    MEDIA_SERVER_RECORDING_STORAGE_ROOT="${recording_root}" \
    MEDIA_SERVER_LISTEN_PORT="${RTSP_PORT}" \
    MEDIA_SERVER_HTTP_LISTEN_PORT="${HTTP_PORT}" \
    MEDIA_SERVER_LISTEN_ADDRESS="${RTSP_LISTEN_ADDRESS}" \
    MEDIA_SERVER_HTTP_LISTEN_ADDRESS="${HTTP_LISTEN_ADDRESS}" \
    MEDIA_SERVER_SKIP_LOCAL_ENV=1 \
    MEDIA_SERVER_AUTH_MODE="${AUTH_MODE}" \
    MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED=1 \
    MEDIA_SERVER_ANALYSIS_EVENT_POST_MAX_QUEUE="${queue_size}" \
      exec python3 -IB "${SCRIPT_DIR}/official_run.py" owned-command "${SERVER_CONTROL}" "${launch[@]}"
  ) >"${SERVER_LOG}" 2>&1 &
  SERVER_OWNER="$!"
  local startup_limit=$((SECONDS + 5))
  while [[ ! -f "${SERVER_CONTROL}/pid.json" && "${SECONDS}" -lt "${startup_limit}" ]] && kill -0 "${SERVER_OWNER}" 2>/dev/null; do sleep 0.05; done
  SERVER_PID="$(cat "${SERVER_CONTROL}/pid.json" 2>/dev/null || true)"
  local elapsed outcome
  if wait_for_health; then
    elapsed=$((SECONDS-launch_start))
    if ! outcome="$(server_outcome start ready "$elapsed")"; then
      mark_first_failure "server-start-queue-${queue_size}"
      FAIL_COUNT=$((FAIL_COUNT + 1))
      append_step "server-start-queue-${queue_size}" "fail" "owned readiness" "$SERVER_LOG" "$elapsed" "unconfirmed $outcome"
      return 1
    fi
    if ! verify_longrun_services "${queue_size}"; then
      mark_first_failure "server-start-queue-${queue_size}"
      FAIL_COUNT=$((FAIL_COUNT + 1))
      append_step "server-start-queue-${queue_size}" "fail" "storage and POST readiness" "${SERVER_LOG}" "$((SECONDS-launch_start))" "service configuration mismatch"
      return 1
    fi
    PASS_COUNT=$((PASS_COUNT + 1))
    append_step "server-start-queue-${queue_size}" "pass" "run_server_foreground" "${SERVER_LOG}" "$((SECONDS-launch_start))" "$outcome"
    echo "[pass] server 시작 pid=${SERVER_PID}"
    return 0
  fi
  FAIL_COUNT=$((FAIL_COUNT + 1))
  mark_first_failure "server-start-queue-${queue_size}"
  elapsed=$((SECONDS-launch_start))
  outcome="$(server_outcome start "$HEALTH_RESULT" "$elapsed")" || outcome="unconfirmed $HEALTH_RESULT $outcome"
  append_step "server-start-queue-${queue_size}" "fail" "run_server_foreground" "${SERVER_LOG}" "$elapsed" \
    "case=server-start-queue-${queue_size}; ${outcome}; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}; httpBase=${HTTP_BASE}" "" "${SERVER_LOG}" \
    "MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} ./scripts/internal/run_server_foreground.sh"
  echo "[fail] server 시작 실패 log=${SERVER_LOG}"
  print_first_failure_evidence "server-start-queue-${queue_size}" \
    "case=server-start-queue-${queue_size}; ${outcome}; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}; httpBase=${HTTP_BASE}" \
    "${SERVER_LOG}" \
    "MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} ./scripts/internal/run_server_foreground.sh"
  tail -n 120 "${SERVER_LOG}" || true
  return 1
}

# 각 서버 세대에서 실제 적용된 저장 경로와 POST 큐를 시작 전에 대조한다.
verify_longrun_services() {
  local queue="$1" root="${MEDIA_SERVER_LONGRUN_STORAGE_ROOT:-}"
  [[ -n "${root}" ]] || return 0
  curl -fsS --max-time 3 "${HTTP_BASE}/lab/analysis/event-storage/status" > "${root}/storage-${queue}.json" || return 1
  curl -fsS --max-time 3 "${HTTP_BASE}/lab/analysis/event-post/status" > "${root}/post-${queue}.json" || return 1
  python3 -IB - "${root}" "${queue}" "${WORK_DIR}" <<'PY'
import json
import pathlib
import sys

root, queue, work = sys.argv[1:]
storage = json.loads((pathlib.Path(root) / f"storage-{queue}.json").read_text())
post = json.loads((pathlib.Path(root) / f"post-{queue}.json").read_text())
if (storage["enabled"] is not True or post["enabled"] is not True
        or post["maxQueueSize"] != int(queue)
        or pathlib.Path(storage["activePath"]).resolve() != pathlib.Path(work) / "events.jsonl"):
    raise SystemExit("longrun storage or POST configuration mismatch")
PY
}

# runtime status가 idle 상태인지 확인한다.
assert_runtime_idle() {
  local name="$1"
  local log_file="${WORK_DIR}/${name//[^A-Za-z0-9_]/_}.ndjson"
  local body="${log_file}.response"
  local http curl_exit sample_exit
  local deadline=$((SECONDS + 60))
  while (( SECONDS < deadline )); do
    curl_exit=0
    http="$(umask 077; : > "${body}" && curl -sS --max-time 3 --output "${body}" --write-out '%{http_code}' "${HTTP_BASE}/lab/runtime/status")" || curl_exit=$?
    sample_exit=0
    python3 "${ROOT_DIR}/scripts/internal/predev_idle_sample.py" "${body}" "${log_file}" "${http}" "${curl_exit}" || sample_exit=$?
    if [[ "${sample_exit}" -eq 0 ]]; then
      PASS_COUNT=$((PASS_COUNT + 1))
      append_step "${name}" "pass" "runtime idle check" "${log_file}" 0
      echo "[pass] ${name}"
      return 0
    fi
    [[ "${sample_exit}" -eq 3 ]] || break
    sleep 1
  done
  FAIL_COUNT=$((FAIL_COUNT + 1))
  mark_first_failure "${name}"
  append_step "${name}" "fail" "runtime idle check" "${log_file}" 0 \
    "case=${name}; runtime did not become idle; httpBase=${HTTP_BASE}" "" "" \
    "curl -fsS ${HTTP_BASE}/lab/runtime/status"
  echo "[fail] ${name} log=${log_file}"
  print_first_failure_evidence "${name}" \
    "case=${name}; runtime did not become idle; httpBase=${HTTP_BASE}" "" \
    "curl -fsS ${HTTP_BASE}/lab/runtime/status"
  echo "[idle] sample exit=${sample_exit:-2}; HTTP=${http:-unknown}; curl=${curl_exit:-unknown}"
  return 1
}

# 서버 process를 종료하고 wait한다.
stop_server() {
  [[ -n "${SERVER_OWNER}" ]] || return 0
  local stop_start=$SECONDS outcome reason=stop stage=cleanup
  if [[ -e "$SERVER_CONTROL/cleanup.json" ]]; then
    stage=return
    [[ ! -e "$SERVER_CONTROL/return.json" ]] || return 1
  fi
  if [[ -e "$SERVER_CONTROL/exit.json" ]]; then reason=previous-exit; fi
  local pid="${SERVER_PID}" command_identity="" owned_ports="" alive_before=false alive_after=true
  if [[ "${pid}" =~ ^[0-9]+$ && ! -e "${SERVER_CONTROL}/exit.json" ]]; then
    command_identity="$(ps -p "${pid}" -o command= 2>/dev/null || true)"
    if [[ -n "${command_identity}" ]]; then alive_before=true; fi
    for port in "${RTSP_PORT}" "${HTTP_PORT}"; do
      if lsof -nP -a -p "${pid}" -iTCP:"${port}" -sTCP:LISTEN >/dev/null 2>&1; then
        owned_ports="${owned_ports}${owned_ports:+,}${port}"
      fi
    done
  fi
  : >"${SERVER_CONTROL}/stop"
  local limit=$((SECONDS + 12)) stopped=false
  while [[ ! -f "${SERVER_CONTROL}/exit.json" && "${SECONDS}" -lt "${limit}" ]] && kill -0 "${SERVER_OWNER}" 2>/dev/null; do sleep 0.1; done
  if [[ -f "${SERVER_CONTROL}/exit.json" ]]; then
    if wait "${SERVER_OWNER}"; then stopped=true; fi
  fi
  if outcome="$(server_outcome "$stage" "$reason" "$((SECONDS-stop_start))")"; then
    alive_after=false
  fi
  if [[ "$reason" != stop || "$alive_after" == true ]]; then stopped=false; fi
  if [[ "${pid}" =~ ^[0-9]+$ ]]; then append_server_process_measurement "${pid}" "${command_identity}" "${alive_before}" "${alive_after}" "${owned_ports}"; fi
  if [[ "${alive_after}" == false ]]; then SERVER_OWNER=""; SERVER_PID=""; fi
  if [[ "$stage" == return ]]; then
    echo "[return] $outcome"
    return 1
  fi
  if [[ "${stopped}" != true ]]; then
    FAIL_FAST=1
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "owned-server-stop"
    append_step "owned-server-stop" "fail" "observe owned group exit" "${SERVER_LOG}" "$((SECONDS-stop_start))" "forced, abnormal or unconfirmed owned exit $outcome"
    return 1
  fi
}

# 종료 직전/직후 process와 소유 port를 raw ledger에 기록한다.
append_server_process_measurement() {
  local pid="$1"
  local command_identity="$2"
  local alive_before="$3"
  local alive_after="$4"
  local owned_ports="$5"
  python3 - "${SERVER_PROCESS_LEDGER_FILE}" "${pid}" "${command_identity}" "${alive_before}" "${alive_after}" "${owned_ports}" <<'PY'
import json
import pathlib
import sys

ports = [int(value) for value in sys.argv[6].split(",") if value]
record = {
    "pid": int(sys.argv[2]),
    "commandIdentity": sys.argv[3],
    "aliveBefore": sys.argv[4] == "true",
    "aliveAfter": sys.argv[5] == "true",
    "ownedPorts": ports,
}
with pathlib.Path(sys.argv[1]).open("a", encoding="utf-8") as handle:
    handle.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n")
PY
}

# 검증 종료 후 이번 predev run이 사용한 port listener가 남지 않았는지 확인한다.
assert_ports_clean() {
  local log_file="${WORK_DIR}/ports-clean.log"
  : >"${log_file}"
  local busy=0
  local ports=("${RTSP_PORT}" "${HTTP_PORT}")
  if [[ "${MEDIA_SERVER_VERIFY_PREDEV_CHECK_REPRESENTATIVE_PORTS:-0}" == "1" ]]; then
    ports=(8080 8081 8554 8555 "${ports[@]}")
  fi
  local seen_ports=()
  local port
  for port in "${ports[@]}"; do
    [[ -n "${port}" ]] || continue
    if [[ " ${seen_ports[*]-} " == *" ${port} "* ]]; then
      continue
    fi
    seen_ports+=("${port}")
    if lsof -nP -iTCP:"${port}" -sTCP:LISTEN >>"${log_file}" 2>&1; then
      busy=1
    fi
  done
  if [[ "${busy}" -eq 0 ]]; then
    PASS_COUNT=$((PASS_COUNT + 1))
    append_step "ports-clean" "pass" "lsof predev ports" "${log_file}" 0
    echo "[pass] ports-clean"
    return 0
  fi
  FAIL_COUNT=$((FAIL_COUNT + 1))
  mark_first_failure "ports-clean"
  append_step "ports-clean" "fail" "lsof predev ports" "${log_file}" 0 \
    "case=ports-clean; listener remained; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}" "" "" \
    "lsof -nP -iTCP:${RTSP_PORT} -sTCP:LISTEN; lsof -nP -iTCP:${HTTP_PORT} -sTCP:LISTEN"
  echo "[fail] ports-clean log=${log_file}"
  print_first_failure_evidence "ports-clean" \
    "case=ports-clean; listener remained; rtspPort=${RTSP_PORT}; httpPort=${HTTP_PORT}" "" \
    "lsof -nP -iTCP:${RTSP_PORT} -sTCP:LISTEN; lsof -nP -iTCP:${HTTP_PORT} -sTCP:LISTEN"
  cat "${log_file}"
  return 1
}

# event POST queue 모드처럼 별도 서버 설정이 필요한 검증을 위해 서버를 재기동한다.
restart_server_with_queue() {
  local queue_size="$1"
  stop_server || return 1
  start_server "${queue_size}"
}

# 이름/명령 쌍을 고정 순서로 실행하고 fail-fast 모드에서는 남은 case를 not-run으로 남긴다.
run_ordered_case_sequence() {
  local reason="$1"
  shift
  while [[ $# -gt 0 ]]; do
    local name="$1"
    local command="$2"
    shift 2
    if ! run_step "${name}" "${command}"; then
      if fail_fast_triggered; then
        while [[ $# -gt 0 ]]; do
          append_not_run_step "$1" "$2" "${reason}"
          shift 2
        done
        return 1
      fi
    fi
  done
  return 0
}

# 같은 세대의 idle 관측만 비교한다. 큰 힙 관측은 첫 반환·15분 간격·최종 반환으로 제한한다.
observe_longrun_return() {
  local root="${MEDIA_SERVER_LONGRUN_STORAGE_ROOT:-}" label="$1" detailed="$2"
  [[ -n "${root}" ]] || return 0
  python3 -IB - "${root}" "${label}" "${detailed}" "${SERVER_PID}" "${HTTP_BASE}" <<'PY'
import json, os, pathlib, shutil, subprocess, sys, time, urllib.request

root, label, detailed, pid, base = sys.argv[1:]
root = pathlib.Path(root)
def owned():
    if os.getpgid(int(pid)) != int(pid) or shutil.disk_usage(root).free < 24 * 1024**3:
        raise RuntimeError("lost product ownership or disk reserve")

owned()
sample = dict(pid=int(pid), monotonicNs=time.monotonic_ns(), detailed=detailed=="1")
for service in ("event-storage", "event-post"):
    with urllib.request.urlopen(base + "/lab/analysis/" + service + "/status", timeout=3) as response:
        sample[service] = json.load(response)
with (root / (label + ".json")).open("x") as output:
    json.dump(sample, output)
storage = sample["event-storage"]
if (not storage["enabled"] or not sample["event-post"]["enabled"]
        or any(storage[key] for key in ("failedCount", "droppedCount", "writeFailedCount"))):
    raise RuntimeError("storage or POST disabled, or storage loss")
if detailed == "1" and sys.platform == "darwin":
    commands = {
        "fd": ["lsof", "-nP", "-p", pid],
        "threads": ["ps", "-M", "-p", pid],
        "vm": ["vmmap", "-summary", pid],
        "heap": ["heap", "-s", "--noContent", pid],
        "live": ["malloc_history", pid, "-allBySize"],
        "graph": ["leaks", "--noContent", "--outputGraph=" + str(root / (label + ".memgraph")), pid],
    }
    for name, args in commands.items():
        owned()
        with (root / (label + "." + name)).open("xb") as output:
            subprocess.run(args, stdout=output, stderr=subprocess.STDOUT, timeout=45, check=True)
PY
}

# 지정 시간 동안 VA event, event POST schema/recovery를 반복 실행한다.
run_soak_loop() {
  local deadline=$((SECONDS + SOAK_MINUTES * 60))
  local next_sample=0 sample_start detailed
  local iteration=1 screen_pending=0
  if [[ "${SOAK_MINUTES}" -eq 0 ]]; then
    echo "[skip] soak loop: --soak-minutes 0"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    append_step "soak-loop" "skip" "disabled" "" 0
    return 0
  fi
  while (( SECONDS < deadline || iteration == 1 || screen_pending )); do
    local child_env="MEDIA_SERVER_SKIP_LOCAL_ENV=${MEDIA_SERVER_VERIFY_PREDEV_SKIP_LOCAL_ENV:-1} MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} MEDIA_SERVER_LISTEN_ADDRESS=${RTSP_LISTEN_ADDRESS} MEDIA_SERVER_HTTP_LISTEN_ADDRESS=${HTTP_LISTEN_ADDRESS}"
    log_info "soak iteration ${iteration} 시작"
    local va_command="${child_env} MEDIA_SERVER_VERIFY_VA_HTTP_BASE=${HTTP_BASE} MEDIA_SERVER_VERIFY_VA_EVENTS_DURATION_S=${VA_EVENT_DURATION_S} ./server.sh verify-va-events --duration ${VA_EVENT_DURATION_S}"
    # 같은 감독 자식 안에서 동작시킨다. 회수 실패 시 뒤의 부하가 성공해도 가릴 수 없다.
    if [[ -n "${MEDIA_SERVER_PREDEV_OWNED_WORK:-}" && -n "${MEDIA_SERVER_LONGRUN_INVOCATION:-}" ]]; then
      va_command="MEDIA_SERVER_DURATION_MINUTES=$SOAK_MINUTES MEDIA_SERVER_DURATION_CONTROL='$SERVER_CONTROL' MEDIA_SERVER_DURATION_TURN=$INCLUDE_EXTERNAL_TURN python3 -B scripts/internal/duration_observations.py cycle ${iteration} ${SERVER_PID} ${HTTP_PORT} ${RTSP_PORT} && ${va_command}"
    fi
    local schema_command="${child_env} MEDIA_SERVER_VERIFY_EVENT_POST_HTTP_BASE=${HTTP_BASE} ./server.sh verify-event-post --mode schema"
    local recovery_command="${child_env} MEDIA_SERVER_VERIFY_EVENT_POST_HTTP_BASE=${HTTP_BASE} ./server.sh verify-event-post --mode recovery"
    if [[ -n "${MEDIA_SERVER_PREDEV_OWNED_WORK:-}" && -n "${MEDIA_SERVER_LONGRUN_INVOCATION:-}" ]]; then
      recovery_command="MEDIA_SERVER_DURATION_POST_PRIMARY_PID=${SERVER_PID} ${recovery_command}"
    fi
    local redaction_command="${child_env} MEDIA_SERVER_VERIFY_REDACTION_HTTP_BASE=${HTTP_BASE} MEDIA_SERVER_VERIFY_VA_HTTP_BASE=${HTTP_BASE} ./server.sh verify-redaction --live-only --duration ${REDACTION_DURATION_S}"
    local sequence_status=0
    if [[ "${INCLUDE_REDACTION}" == "1" ]]; then
      run_ordered_case_sequence "same soak iteration" \
        "soak-${iteration}-va-events" "${va_command}" \
        "soak-${iteration}-event-post-schema" "${schema_command}" \
        "soak-${iteration}-event-post-recovery" "${recovery_command}" \
        "soak-${iteration}-redaction" "${redaction_command}" || sequence_status=$?
    else
      run_ordered_case_sequence "same soak iteration" \
        "soak-${iteration}-va-events" "${va_command}" \
        "soak-${iteration}-event-post-schema" "${schema_command}" \
        "soak-${iteration}-event-post-recovery" "${recovery_command}" || sequence_status=$?
      if [[ "${sequence_status}" -eq 0 ]]; then
        SKIP_COUNT=$((SKIP_COUNT + 1))
        append_step "soak-${iteration}-redaction" "skip" "--skip-redaction" "" 0
        echo "[skip] soak-${iteration}-redaction: --skip-redaction"
      fi
    fi
    if [[ "${sequence_status}" -ne 0 ]]; then
      if [[ "${INCLUDE_REDACTION}" != "1" ]]; then
        append_not_run_step "soak-${iteration}-redaction" "--skip-redaction" "disabled case reached after first failure"
      fi
      append_not_run_step "soak-${iteration}-runtime-idle" "curl -fsS ${HTTP_BASE}/lab/runtime/status" "same soak iteration"
      append_not_run_step "soak-future-iterations" "repeat soak cases until ${SOAK_MINUTES} minutes" "duration loop stopped"
      return 1
    fi
    if ! assert_runtime_idle "soak-${iteration}-runtime-idle"; then
      if fail_fast_triggered; then
        append_not_run_step "soak-future-iterations" "repeat soak cases until ${SOAK_MINUTES} minutes" "duration loop stopped"
        return 1
      fi
    fi
    if [[ -n "${MEDIA_SERVER_LONGRUN_STORAGE_ROOT:-}" ]]; then
      sample_start=${SECONDS}
      detailed=0
      if (( SECONDS >= next_sample )); then detailed=1; fi
      if ! observe_longrun_return "idle-${iteration}" "${detailed}"; then
        FAIL_COUNT=$((FAIL_COUNT + 1))
        mark_first_failure "soak-${iteration}-observation"
        append_step "soak-${iteration}-observation" "fail" "storage and memory observation" "" 0
        return 1
      fi
      # 관측 비용을 필수 부하 시간에서 제외한다. 외부 감독 상한은 그대로 적용한다.
      deadline=$((deadline + SECONDS - sample_start))
      if [[ "${detailed}" == 1 ]]; then next_sample=$((SECONDS + 900)); fi
    fi
    if [[ -n "${MEDIA_SERVER_PREDEV_OWNED_WORK:-}" && -n "${MEDIA_SERVER_LONGRUN_INVOCATION:-}" ]]; then
      if ! screen_pending="$(python3 -B "${SCRIPT_DIR}/duration_observations.py" screen-span "${SOAK_MINUTES}" "${iteration}" "${SERVER_PID}")"; then
        FAIL_COUNT=$((FAIL_COUNT + 1))
        mark_first_failure "soak-${iteration}-observation"
        append_step "soak-${iteration}-observation" "fail" "screen duration span" "" 0
        return 1
      fi
    fi
    iteration=$((iteration + 1))
  done
  if ! observe_longrun_return final 1; then
    FAIL_COUNT=$((FAIL_COUNT + 1))
    mark_first_failure "final-observation"
    append_step "final-observation" "fail" "storage and memory observation" "" 0
    return 1
  fi
}

# 전체 predev summary JSON을 생성한다.
write_summary() {
  local started_seconds="$1"
  local ended_seconds="$2"
  local duration_sec=$((ended_seconds - started_seconds))
  python3 - "${SUMMARY_FILE}" "${STEPS_FILE}" "${PASS_COUNT}" "${FAIL_COUNT}" "${SKIP_COUNT}" "${NOT_RUN_COUNT}" "${duration_sec}" "${REPORT_FILE}" "${REPORT_HTML_FILE}" "${SOAK_MINUTES}" "${QUICK_MODE}" "${INCLUDE_EXTERNAL_TURN}" "${WORK_DIR}" "${INCLUDE_EXTERNAL_CLIENT}" "${INCLUDE_REDACTION}" "${started_seconds}" "${ended_seconds}" "${SERVER_PROCESS_LEDGER_FILE}" <<'PY'
import json
import pathlib
import re
import sys
import time

steps = []
steps_path = pathlib.Path(sys.argv[2])
if steps_path.exists():
    for line in steps_path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            steps.append(json.loads(line))
iteration_rows = {}
for step in steps:
    match = re.fullmatch(r"soak-([0-9]+)-(va-events|event-post-schema|event-post-recovery|redaction|runtime-idle)", str(step.get("name") or ""))
    if not match:
        continue
    iteration = int(match.group(1))
    iteration_rows.setdefault(iteration, []).append({"caseId": step["name"], "result": step.get("result")})

processes = []
process_path = pathlib.Path(sys.argv[18])
if process_path.exists():
    for line in process_path.read_text(encoding="utf-8").splitlines():
        if line.strip():
            processes.append(json.loads(line))

started_seconds = int(sys.argv[16])
ended_seconds = int(sys.argv[17])
duration_sec = int(float(sys.argv[7]))
summary = {
    "kind": "predev",
    "status": "fail" if int(sys.argv[4]) > 0 else "pass",
    "pass": int(sys.argv[3]),
    "fail": int(sys.argv[4]),
    "skip": int(sys.argv[5]),
    "notRun": int(sys.argv[6]),
    "durationSec": duration_sec,
    "reportFile": sys.argv[8],
    "reportHtmlFile": sys.argv[9],
    "soakMinutes": int(sys.argv[10]),
    "quickMode": sys.argv[11] == "1",
    "includeExternalTurn": sys.argv[12] == "1",
    "workDir": sys.argv[13],
    "includeExternalClient": sys.argv[14] == "1",
    "includeRedaction": sys.argv[15] == "1",
    "finishedAtEpochMs": int(time.time() * 1000),
    "monotonicDuration": {
        "schema": "media-server.predev-monotonic-duration.v1",
        "clockSource": "bash-SECONDS-monotonic",
        "startedSeconds": started_seconds,
        "endedSeconds": ended_seconds,
        "elapsedSeconds": ended_seconds - started_seconds,
        "requestedSoakSeconds": int(sys.argv[10]) * 60,
        "durationSec": duration_sec,
    },
    "soakIterationLedger": {
        "schema": "media-server.predev-soak-iteration-ledger.v1",
        "source": "explicit-step-ledger-not-max-inference",
        "observedIterations": len(iteration_rows),
        "iterations": [
            {"iteration": iteration, "cases": iteration_rows[iteration]}
            for iteration in sorted(iteration_rows)
        ],
    },
    "serverProcessLedger": {
        "schema": "media-server.predev-server-process-ledger.v1",
        "processes": processes,
    },
    "steps": steps,
}

pathlib.Path(sys.argv[1]).write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
PY
  echo "[info] predev summary=${SUMMARY_FILE}"
}

run_failure_contract_fixture() {
  local started_at="${SECONDS}"
  : >"${STEPS_FILE}"
  : >"${SERVER_PROCESS_LEDGER_FILE}"
  run_ordered_case_sequence "contract fixture first-fail" \
    "fixture-first" "printf 'fixture first pass\\n'" \
    "fixture-second" "printf 'fixture second stdout\\n'; printf 'fixture delegated stderr\\n' >&2; exit 23" \
    "fixture-third" "printf 'fixture third must not execute\\n'" || true
  write_summary "${started_at}" "${SECONDS}"
  {
    echo "# predev failure contract fixture"
    echo
    echo "status: fail"
    echo "firstFailedCase: ${FIRST_FAILED_CASE}"
    echo "summary: ${SUMMARY_FILE}"
  } >"${REPORT_FILE}"
  echo "[info] fixture summary=${SUMMARY_FILE}"
  echo "[info] fixture report=${REPORT_FILE}"
  return 1
}

# 현재 실행 summary 한 개와 출력 경로를 bash 명령 문자열에서도 정확히 보존한다.
summary_report_command() {
  # summarizer의 Python glob 재해석도 리터럴로 제한한다. '['를 먼저 치환한다.
  local summary_pattern="${SUMMARY_FILE//\[/[[]}"
  summary_pattern="${summary_pattern//\*/[*]}"
  summary_pattern="${summary_pattern//\?/[?]}"
  printf '%q ' ./server.sh summarize-reports "${summary_pattern}" --output "${REPORT_FILE}" --html-output "${REPORT_HTML_FILE}"
}

refresh_summary_report() {
  local command
  command="$(summary_report_command)"
  local log_file="${WORK_DIR}/summary_report_refresh.log"
  if (cd "${ROOT_DIR}" && env -u BASH_ENV bash -c "${command}") >"${log_file}" 2>&1; then
    echo "[info] summary-report refreshed log=${log_file}"
    return 0
  fi
  FAIL_COUNT=$((FAIL_COUNT + 1))
  mark_first_failure "summary-report-refresh"
  append_step "summary-report-refresh" "fail" "${command}" "${log_file}" 0 \
    "case=summary-report-refresh; report generation failed; report=${REPORT_FILE}" "" "${log_file}" "${command}"
  echo "[fail] summary-report-refresh log=${log_file}"
  print_first_failure_evidence "summary-report-refresh" \
    "case=summary-report-refresh; report generation failed; report=${REPORT_FILE}" "${log_file}" "${command}"
  tail -n 80 "${log_file}" || true
  return 1
}

# 종료 시 남은 서버를 반드시 정리한다.
cleanup() {
  stop_server || true
}
trap cleanup EXIT

# predev 안정화 검증을 순서대로 실행한다.
main() {
  parse_args "$@"
  source "${SCRIPT_DIR}/env_common.sh"
  if media_server_official_product_active "${ROOT_DIR}"; then
    media_server_prepare_product_launcher "${ROOT_DIR}" consume || return 1
    BUILD_DIR="${MEDIA_SERVER_BUILD_DIR}"
    SKIP_BUILD=1
  fi
  if [[ "${FIXTURE_FIRST_FAIL}" == "1" || "${FIXTURE_CUMULATIVE_FAIL}" == "1" ]]; then
    run_failure_contract_fixture
    return $?
  fi
  if [[ -z "${RTSP_LISTEN_ADDRESS}" ]]; then
    RTSP_LISTEN_ADDRESS="$([[ "${INCLUDE_EXTERNAL_CLIENT}" == "1" ]] && printf '0.0.0.0' || printf '127.0.0.1')"
  fi
  if [[ -z "${HTTP_LISTEN_ADDRESS}" ]]; then
    HTTP_LISTEN_ADDRESS="$([[ "${INCLUDE_EXTERNAL_CLIENT}" == "1" ]] && printf '0.0.0.0' || printf '127.0.0.1')"
  fi
  assert_non_negative_int "${SOAK_MINUTES}" "soak-minutes"
  assert_non_negative_int "${HEARTBEAT_INTERVAL_S}" "heartbeat-interval"
  require_cmd bash
  require_cmd cmake
  require_cmd curl
  require_cmd lsof
  require_cmd node
  require_cmd python3
  local detected_rule_ui_chrome_path
  detected_rule_ui_chrome_path="$(detect_rule_ui_chrome_path || true)"
  if [[ -n "${detected_rule_ui_chrome_path}" ]]; then
    export MEDIA_SERVER_VERIFY_RULE_UI_CHROME_PATH="${detected_rule_ui_chrome_path}"
  elif is_codex_in_app_browser_environment; then
    echo "[info] Codex 인앱 브라우저 환경: predev integrated smoke의 Chrome Rule UI 자동화를 제외하고, UI 풀테스트는 인앱 브라우저 evidence로 분리합니다."
  fi

  local started_at="${SECONDS}"
  local external_client_option="--skip-external"
  if [[ "${INCLUDE_EXTERNAL_CLIENT}" == "1" ]]; then
    external_client_option=""
  fi
  : >"${STEPS_FILE}"
  : >"${SERVER_PROCESS_LEDGER_FILE}"

  if [[ "${SKIP_BUILD}" -eq 0 ]]; then
    run_step "build" "cmake --build ${BUILD_DIR}" || true
  else
    SKIP_COUNT=$((SKIP_COUNT + 1))
    append_step "build" "skip" "--skip-build" "" 0
    echo "[skip] build: --skip-build"
  fi

  if ! fail_fast_triggered; then
    start_server 256 || true
  else
    append_not_run_step "server-start-queue-256" "run_server_foreground" "build failure"
  fi
  if ! fail_fast_triggered && [[ -n "${SERVER_PID}" ]] && kill -0 "${SERVER_PID}" >/dev/null 2>&1; then
    local rule_ui_option="--include-rule-ui"
    if is_codex_in_app_browser_environment && [[ -z "${MEDIA_SERVER_VERIFY_RULE_UI_CHROME_PATH:-}" ]]; then
      rule_ui_option=""
    fi
    local fail_fast_option=""
    if [[ "${FAIL_FAST}" == "1" ]]; then fail_fast_option="--fail-fast"; fi
    run_step "integrated-smoke" \
      "MEDIA_SERVER_LISTEN_PORT=${RTSP_PORT} MEDIA_SERVER_HTTP_LISTEN_PORT=${HTTP_PORT} MEDIA_SERVER_LISTEN_ADDRESS=${RTSP_LISTEN_ADDRESS} MEDIA_SERVER_HTTP_LISTEN_ADDRESS=${HTTP_LISTEN_ADDRESS} MEDIA_SERVER_SKIP_LOCAL_ENV=${MEDIA_SERVER_VERIFY_PREDEV_SKIP_LOCAL_ENV:-1} MEDIA_SERVER_AUTH_MODE=${AUTH_MODE} ./server.sh test --no-start ${fail_fast_option} ${external_client_option} --include-rules ${rule_ui_option} --include-va-events --include-image-analysis $([[ "${INCLUDE_REDACTION}" == "1" ]] && printf -- '--include-redaction')" || true
    if ! fail_fast_triggered; then run_external_turn_gate || true; else append_not_run_step "external-turn-hard-gate" "./server.sh verify-webrtc-ice --external-turn" "integrated smoke failure"; fi
    if ! fail_fast_triggered; then run_soak_loop || true; else append_not_run_step "soak-case-loop" "duration soak case loop" "pre-soak failure"; fi
    if ! fail_fast_triggered; then assert_runtime_idle "main-runtime-idle" || true; else append_not_run_step "main-runtime-idle" "curl -fsS ${HTTP_BASE}/lab/runtime/status" "pre-runtime-idle failure"; fi
  elif fail_fast_triggered; then
    append_not_run_step "integrated-smoke" "./server.sh test --no-start --include-va-events" "server start/build failure"
    append_not_run_step "external-turn-hard-gate" "./server.sh verify-webrtc-ice --external-turn" "server start/build failure"
    append_not_run_step "soak-case-loop" "duration soak case loop" "server start/build failure"
    append_not_run_step "main-runtime-idle" "curl -fsS ${HTTP_BASE}/lab/runtime/status" "server start/build failure"
  fi

  if ! fail_fast_triggered && restart_server_with_queue 2; then
    run_step "event-post-queue" \
      "MEDIA_SERVER_VERIFY_EVENT_POST_HTTP_BASE=${HTTP_BASE} ./server.sh verify-event-post --mode queue" || true
    if ! fail_fast_triggered; then
      assert_runtime_idle "queue-runtime-idle" || true
    else
      append_not_run_step "queue-runtime-idle" "curl -fsS ${HTTP_BASE}/lab/runtime/status" "event-post queue failure"
    fi
  elif fail_fast_triggered; then
    if [[ "$FIRST_FAILED_CASE" != "server-start-queue-2" ]]; then
      append_not_run_step "server-start-queue-2" "run_server_foreground" "earlier first failure"
    fi
    append_not_run_step "event-post-queue" "./server.sh verify-event-post --mode queue" "earlier first failure"
    append_not_run_step "queue-runtime-idle" "curl -fsS ${HTTP_BASE}/lab/runtime/status" "earlier first failure"
  fi
  stop_server || true
  assert_ports_clean || true

  write_summary "${started_at}" "${SECONDS}"
  run_step "summary-report" \
    "$(summary_report_command)" || true
  write_summary "${started_at}" "${SECONDS}"
  refresh_summary_report || true
  write_summary "${started_at}" "${SECONDS}"

  echo
  echo "== predev 안정화 검증 요약 =="
  echo "- 통과: ${PASS_COUNT}"
  echo "- 실패: ${FAIL_COUNT}"
  echo "- 건너뜀: ${SKIP_COUNT}"
  echo "- summary: ${SUMMARY_FILE}"
  echo "- report: ${REPORT_FILE}"
  echo "- report html: ${REPORT_HTML_FILE}"
  echo "- logs: ${WORK_DIR}"
  if [[ "${FAIL_COUNT}" -gt 0 ]]; then
    exit 1
  fi
}

main "$@"
