#!/usr/bin/env bash
# 파일 용도: media_server를 중지한 뒤 동일 설정으로 다시 시작한다.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
source "${SCRIPT_DIR}/env_common.sh"
media_server_prepare_product_launcher "${ROOT_DIR}" detached || exit 1

"${SCRIPT_DIR}/stop_server.sh" || true
if "${SCRIPT_DIR}/start_server.sh"; then
  echo "[restart] start succeeded"
else
  START_RC=$?
  echo "[restart] start failed (rc=${START_RC}); running diagnostics for root-cause"
  "${SCRIPT_DIR}/diagnose_media_server.sh" || true
  exit ${START_RC}
fi

"${SCRIPT_DIR}/diagnose_media_server.sh"
