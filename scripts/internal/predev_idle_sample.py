# 파일 용도: 한 번의 runtime/status 응답에서 일곱 원값과 판정 근거를 전용 로그에 기록한다.
import hashlib
import json
import math
import os
import sys
import time
from pathlib import Path

FIELDS = {
    "sessionManager": ("activeSessions", "resourceActiveStreams", "registryActiveStreams", "activeAnalysisTaps"),
    "webrtcHttp": ("egressSessions", "publishSessions", "publishSources"),
}


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate key")
        result[key] = value
    return result


def reject_constant(value):
    raise ValueError("invalid JSON number")


def finite_number(text):
    value = float(text)
    if not math.isfinite(value):
        raise ValueError("number outside finite range")
    return value


def observe(path, http, curl_exit):
    raw = path.read_bytes() if path.is_file() else b""
    row = {"monotonicNs": time.monotonic_ns(), "http": http, "curlExit": curl_exit,
           "bytes": len(raw), "responseSha256": hashlib.sha256(raw).hexdigest(),
           "fields": {}, "missing": [], "invalid": []}
    if curl_exit or http != "200":
        return "http-error", row
    try:
        payload = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object,
                             parse_constant=reject_constant, parse_float=finite_number)
    except (UnicodeError, ValueError, RecursionError):
        return "invalid-json", row
    if not isinstance(payload, dict) or payload.get("ok") is not True:
        return "error-envelope", row

    busy = False
    for group, names in FIELDS.items():
        section = payload.get(group)
        for key in names:
            if not isinstance(section, dict) or key not in section:
                row["missing"].append(key)
                continue
            value = section[key]
            row["fields"][key] = value
            if key == "publishSources":
                if not isinstance(value, list):
                    row["invalid"].append(key)
                else:
                    busy |= bool(value)
            elif type(value) is not int or value < 0:
                row["invalid"].append(key)
            else:
                busy |= value > 0
    if row["missing"] or row["invalid"]:
        return "invalid-fields", row
    return ("busy" if busy else "idle"), row


def main():
    response, ledger, http, curl_exit = sys.argv[1:]
    state, row = observe(Path(response), http, int(curl_exit))
    row["state"] = state
    # 누락·null과 빈 배열을 구별한다. 외부 공유용 요약에는 원응답 본문을 쓰지 않는다.
    entry = json.dumps(row, ensure_ascii=True, allow_nan=False) + "\n"
    fd = os.open(ledger, os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "a", encoding="utf-8") as output:
        output.write(entry)
    return {"idle": 0, "busy": 3}.get(state, 2)


if __name__ == "__main__":
    sys.exit(main())
