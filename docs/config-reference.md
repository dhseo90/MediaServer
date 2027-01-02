# Config Reference

이 문서는 런타임 환경변수와 주요 build/script 설정을 모읍니다.
실제 기본값의 source of truth는 `include/stdafx.h`, `src/app_config.cpp`,
`scripts/internal/*.sh`입니다.

## 목차

| 섹션 | 내용 |
| --- | --- |
| [기본 규칙](#기본-규칙) | 환경변수 표기와 경로 해석 |
| [Config Presets](#config-presets) | dev/staging/production 예시 |
| [서버 기본 env](#서버-기본-env) | HTTP/RTSP/auth 기본값 |
| [RTSP/WebRTC env](#rtspwebrtc-env) | RTSP, WebRTC, ICE 설정 |
| [Source env](#source-env) | source registry와 file root |
| [VA detector env](#va-detector-env) | detector/model/overlay 설정 |
| [Tracking env](#tracking-env) | tracker와 Re-ID hook |
| [Scenario env](#scenario-env) | scenario/rule 관련 설정 |
| [Event POST env](#event-post-env) | Event POST 전송 |
| [EventStorage env](#eventstorage-env) | EventRecord 저장 |
| [Recording env](#recording-env) | v4.1.0 상시녹화 opt-in과 segment 저장 |
| [WebRTC metadata env](#webrtc-metadata-env) | DataChannel metadata |
| [Debug/Metrics env](#debugmetrics-env) | debug와 metrics |
| [YouTube experimental env](#youtube-experimental-env) | lab-only YouTube 실험 |

## 기본 규칙

- boolean 값은 보통 `1/0`, `true/false`를 허용합니다.
- 경로는 repo 기준 상대경로를 우선 사용합니다.
- `file=` token은 기본적으로 `MEDIA_SERVER_FILE_ROOT` 아래에서 해석됩니다.
- 일부 잘못된 값은 경고 후 기본값으로 보정합니다. 녹화 구성·레이아웃이 유효하지 않으면 녹화를 끄며, 녹화가 꺼졌거나 필수 모델 경로·색인 주기 조건을 충족하지 못하면 영상 검색도 비활성화합니다.
- 표의 `code default`, `script default`, `resolver default`는 코드나 script 내부 기본값을 따른다는 뜻입니다.

## Config Presets

배포 전 기준점은 `config/presets/*.env.example`에 둡니다.

| Preset | 용도 | 특징 |
| --- | --- | --- |
| `dev.env.example` | 로컬 개발/검증 | auth off, loopback bind, repo-local registry |
| `staging.env.example` | 운영 전 검증 | auth auto, 외부 bind, staging 전용 registry, STUN |
| `production.env.example` | 운영 배포 초안 | auth auto, secure cookie, `/var/lib/media-server` registry, TURN relay 정책 |

운영 장애 공유용 자료는 다음 명령으로 수집합니다.

```bash
./server.sh ops-bundle --http-base http://127.0.0.1:8080
```

bundle에는 `/health`, runtime status, `check_server`, `diagnose`,
log tail, registry/auth store 파일 metadata, redacted env 요약이 포함됩니다.
Auth users file 내용과 plaintext secret은 포함하지 않습니다.
복구용 백업 대상과 복구 후 검증 절차는 [docs/ops-backup-recovery.md](ops-backup-recovery.md)에 둡니다.

## 서버 기본 env

### 런타임 기본값

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ROUTE` | `dhseo` | RTSP route prefix |
| `MEDIA_SERVER_LISTEN_ADDRESS` | `127.0.0.1` | RTSP bind address |
| `MEDIA_SERVER_LISTEN_PORT` | `8554` | RTSP bind port |
| `MEDIA_SERVER_HTTP_LISTEN_ADDRESS` | `127.0.0.1` | HTTP/WebRTC bind address |
| `MEDIA_SERVER_HTTP_LISTEN_PORT` | `8080` | HTTP/WebRTC bind port |
| `MEDIA_SERVER_AUTH_MODE` | `auto` | HTTP auth mode. `auto`, `off`, `token`, `session` |
| `MEDIA_SERVER_AUTH_ADMIN_TOKEN` | empty | `token`/`auto`/`session` mode에서 admin principal로 인증할 Bearer/query token |
| `MEDIA_SERVER_AUTH_OPERATOR_TOKEN` | empty | `token`/`auto`/`session` mode에서 operator principal로 인증할 Bearer/query token |
| `MEDIA_SERVER_AUTH_VIEWER_TOKEN` | empty | `token`/`auto`/`session` mode에서 viewer principal로 인증할 Bearer/query token |
| `MEDIA_SERVER_AUTH_INTEGRATOR_TOKEN` | empty | `token`/`auto`/`session` mode에서 integrator principal로 인증할 Bearer/query token |
| `MEDIA_SERVER_AUTH_USERS_FILE` | `.media_server.users.json` | `auto`/`session` login 계정 registry JSON |
| `MEDIA_SERVER_AUTH_SESSION_TTL_SECONDS` | `86400` | session cookie 만료 시간 |
| `MEDIA_SERVER_AUTH_SESSION_IDLE_TIMEOUT_SECONDS` | `3600` | session idle timeout. `0`이면 idle timeout 비활성 |
| `MEDIA_SERVER_AUTH_PASSWORD_POLICY` | `kr-privacy` | password policy. `kr-privacy`, `strict`, `custom` |
| `MEDIA_SERVER_AUTH_PASSWORD_MIN_LENGTH` | `0` | policy 기본 최소 길이를 더 높일 때 사용하는 override |
| `MEDIA_SERVER_AUTH_PASSWORD_HISTORY_COUNT` | `5` | 재사용 금지할 password hash history 개수. `0`이면 history 검사 비활성 |
| `MEDIA_SERVER_AUTH_PASSWORD_MAX_AGE_DAYS` | `0` | password age 초과 시 `mustChangePassword` 표시. `0`이면 age 검사 비활성 |
| `MEDIA_SERVER_AUTH_LOGIN_MAX_FAILURES` | `5` | 계정별 연속 로그인 실패 lockout 기준. `0`이면 lockout 비활성 |
| `MEDIA_SERVER_AUTH_LOGIN_LOCKOUT_SECONDS` | `300` | lockout 유지 시간 |
| `MEDIA_SERVER_AUTH_COOKIE_NAME` | `media_server_session` | session cookie 이름 |
| `MEDIA_SERVER_AUTH_COOKIE_SECURE` | `0` | `1`이면 session cookie에 `Secure` attribute 추가 |
| `MEDIA_SERVER_UI_DEFAULT_HOME` | `ops` | auth off에서 `/`가 이동할 home. `ops`, `client`; `lab`은 이전 설정 호환값이며 `/ops/home`으로 fallback |
| `MEDIA_SERVER_ENABLE_LAB` | `1` | `/lab/analysis/*`, `/lab/runtime/status` 같은 개발/검증 API 노출. 제품 화면은 별도 제공하지 않음 |
| `MEDIA_SERVER_ENABLE_OPS` | `1` | `/ops` 운영 shell/API route 노출 |
| `MEDIA_SERVER_ENABLE_CLIENT` | `1` | `/client` client shell/API route 노출 |
| `MEDIA_SERVER_SUBSCRIBER_QUEUE_SIZE` | `256` | subscriber queue 상한 |
| `MEDIA_SERVER_MAX_SESSIONS` | `2048` | session 상한 |
| `MEDIA_SERVER_MAX_STREAMS` | `512` | stream registry 상한 |
| `MEDIA_SERVER_IDLE_GRACE_MS` | `10000` | idle cleanup grace |
| `MEDIA_SERVER_FILE_ROOT` | `video` | file token root |
| `MEDIA_SERVER_DEFAULT_FILE` | `video/sample_h264.mp4` | 기본 file source |

### HTTP auth

`MEDIA_SERVER_AUTH_MODE=auto`가 기본값입니다.

Auth mode 기준:

- `auto`: 사용 가능한 관리자가 없으면 초기 설정 또는 로컬 복구를 안내합니다.
  setup 이후에는 `/login` session 인증을 요구합니다.
- `off`: 개발/테스트 호환용 명시 모드입니다. 제품 기본값으로 사용하지 않습니다.
- `token`: `/auth/whoami`가 Bearer token 또는 개발용 `?token=<token>` query를 읽어
  role/scope principal을 반환합니다.
- `session`: auto의 setup 감지를 유지하면서 `/login` 계정 로그인과
  HttpOnly session cookie 인증을 사용합니다.

Root redirect 기준:

- Auth off: `MEDIA_SERVER_UI_DEFAULT_HOME`에 따라 `/ops/home` 또는 `/client/live`로 이동합니다.
- `MEDIA_SERVER_UI_DEFAULT_HOME=lab`: 화면 route를 열지 않고 `/ops/home`으로 fallback합니다.
- Auth on setup required: `/setup`
- Auth on 미인증: `/login`
- Auth on admin/operator: `/ops/home`
- Auth on viewer: `/client/live`

Query token은 브라우저 주소, proxy log, referrer에 남을 수 있으므로
운영 환경에서는 권장하지 않습니다.

Generic media 생성 route:

- 대상 route: `POST /webrtc/session`, `POST /whep`, `POST /whip/publish`
- Auth on 권한: admin/operator `ops:read` 또는 `lab:read`
- 후속 answer/ICE/delete: 같은 생성 principal 또는
  `sessionToken`/`X-Session-Capability` 필요
- `/ws/va-metadata`: Lab/custom-client 경로이므로 admin/operator 또는 `lab:read` 필요
- Auth off: 기존 개발/자동화 호환을 위해 허용
- Viewer/client: source locator를 직접 보내지 않고
  `/client/api/views/{viewId}/webrtc/session` wrapper를 사용

내장 HTTP server hardening limit:

- Header: 64KiB
- Request body: 2MiB
- malformed `Content-Length`, unsupported transfer encoding, socket read timeout,
  동시 active connection 초과는 route handler 전에 오류 응답으로 닫음

CORS는 별도 env 없이 same-origin 고정 정책입니다.

- `Origin`이 없으면 `Access-Control-Allow-Origin`을 내지 않습니다.
- `Origin`이 있으면 요청 `Host`와 같은 `http://` 또는 `https://` origin만 반사합니다.
- 다른 origin의 실제 요청과 preflight는 `403`으로 거부합니다.
- wildcard origin과 credential 허용 헤더는 사용하지 않습니다.

Session login은 `libsodium crypto_pwhash_str` password hash를 사용합니다.
안전한 password hashing dependency가 없는 build에서는 password login을 사용할 수 없습니다.
plaintext password나 단순 SHA 계열 저장도 지원하지 않습니다.
Login 성공 시 새 session id를 발급하고, logout은 server-side session을 삭제하며 cookie를 만료시킵니다.
Session은 TTL과 idle timeout 중 먼저 도달한 기준으로 만료됩니다.

최초 관리자 bootstrap:

- 기본 admin username은 `admin`입니다.
- 기본 admin 비밀번호는 없습니다.
- 저장소가 없을 때만 웹으로 첫 관리자를 만듭니다. `MEDIA_SERVER_HTTP_LISTEN_ADDRESS=127.0.0.1`에서 로컬 브라우저로 `/setup`을 열고, `MEDIA_SERVER_AUTH_USERS_FILE` 경로 뒤에 `.setup-code`를 붙인 소유자 전용 파일에서 코드를 읽어 제출합니다. 성공 시 코드는 삭제됩니다.
- 기존 저장소의 관리자 누락·비활성·손상은 서버 소유자가 로컬로 복구합니다. 다른 활성 admin 계정이 있으면 해당 계정으로 로그인할 수 있습니다.
- setup required 상태에서 UI 요청은 `/setup`으로 이동합니다.
- `/setup`은 setup required 상태에서만 접근할 수 있고, 완료 후에는 `/login`으로 이동합니다.
- 기본 password policy는 `kr-privacy`입니다.
  대문자/소문자/숫자/특수문자 중 3종류 이상이면 최소 8자,
  2종류 조합이면 최소 10자를 요구합니다.
- username 포함, 3회 이상 반복 문자, 4자리 이상 연속 숫자, 키보드 배열, 흔한 비밀번호, 최근 password history 재사용은 거부합니다.
- 연속 로그인 실패가 `MEDIA_SERVER_AUTH_LOGIN_MAX_FAILURES`에 도달하면 계정별 `lockedUntil`까지 로그인 시도를 거부합니다.
- 초기화된 계정은 `mustChangePassword=true`로 저장할 수 있습니다.
  로그인 후 `/password/change`에서 새 정책을 만족하는 비밀번호로 변경해야 합니다.
- `/auth/whoami`는 `setupRequired`, `setupReason`, `authMode`, `authenticated`, `username`, `role`, `scopes`, `passwordChangeRequired`를 반환합니다.
- `GET /auth/session`은 유휴 시간을 연장하지 않고 현재 로그인을 확인합니다. 유효하면 200과 `authenticated`, `username`, `role`만 반환하고, 로그인이 없거나 끝났으면 401을 반환합니다. 응답은 `Cache-Control: no-store`이며 쿠키를 변경하지 않습니다.
- 검색·녹화 화면은 8초마다, 뒤로 가기 복원과 화면이 다시 보이는 시점에 로그인을 확인합니다. 이 두 화면의 자동 사진 권한 재확인(`GET /ops/api/events/media?kind=access&channelId=…`, `X-VMS-Playback-Probe: 1`)도 유휴 시간을 연장하지 않습니다. 일반 사진 조회와 `/auth/whoami`는 기존처럼 유휴 시간을 갱신합니다.

계정 관리는 admin 전용 `/ops/users` 또는 `./server.sh auth-user` CLI를 사용합니다.
Users file 직접 편집은 복구나 bootstrap 문제 해결 때만 사용합니다.
운영 절차로 권장하지 않습니다.
Self-signup 자동 승인은 제공하지 않습니다.
viewer/client 계정은 admin이 직접 생성하거나 pending access request를 승인해
password setup invite를 발급합니다.

현재 role/scope 모델:

| 역할 | Scope |
| --- | --- |
| `admin` | 모든 scope. `view/source/rule/event/metadata/dashboard` read, `debug:read`, `rule:write`, `source:write`, `ops:read`, `lab:read` |
| `operator` | `ops:read`, `rule:write`, `source:write`, `dashboard:read:*`, `event:read:*` |
| `viewer` | `view:read:{viewId}`, `dashboard:read:{viewId}`, `event:read:{viewId}`, `metadata:read:{viewId}` |
| `integrator` | `metadata:read:{viewId}`, `event:read:{viewId}` |

`*` scope는 wildcard 표현입니다.
`/ops/users`와 CLI에서 viewId를 넣으면 viewer/integrator scope template은
`{viewId}` 단위로 생성됩니다.

변경 권한:

- `/ops/api/sources`, `/ops/api/views`: `source:write`
- Lab rule/profile/vaRule 변경: `rule:write`
- Integrator: client shell/live/dashboard UI 대신
  `/client/api/views/{viewId}/events`,
  `/client/api/views/{viewId}/metadata` 같은 scoped API만 사용

Users file 예시:

```json
{
  "users": [
    {
      "username": "admin",
      "displayName": "Admin",
      "role": "admin",
      "scopes": ["*"],
      "passwordHash": "$argon2id$...",
      "passwordHistory": ["$argon2id$..."],
      "enabled": true,
      "mustChangePassword": false,
      "failedLoginCount": 0,
      "lockedUntil": "",
      "lastFailedLoginAt": "",
      "createdAt": "2026-05-03T00:00:00Z",
      "passwordUpdatedAt": "2026-05-03T00:00:00Z",
      "lastLoginAt": "",
      "lastLoginIp": "",
      "disabledAt": ""
    },
    {
      "username": "client-a",
      "displayName": "Client A",
      "role": "viewer",
      "scopes": ["view:read:1", "event:read:1", "metadata:read:1", "dashboard:read:1"],
      "passwordHash": "$argon2id$...",
      "passwordHistory": ["$argon2id$..."],
      "enabled": true,
      "mustChangePassword": true
    }
  ],
  "invites": [
    {
      "tokenHash": "$argon2id$...",
      "username": "client-b",
      "displayName": "Client B",
      "role": "viewer",
      "scopes": ["view:read:2", "event:read:2", "metadata:read:2", "dashboard:read:2"],
      "expiresAt": "2026-05-04T00:00:00Z",
      "usedAt": ""
    }
  ],
  "accessRequests": [
    {
      "requestId": "access-1",
      "username": "client-c",
      "displayName": "Client C",
      "contact": "client@example.test",
      "reason": "site access",
      "viewId": "3",
      "status": "pending",
      "createdAt": "2026-05-03T00:00:00Z"
    }
  ]
}
```

Auth users file 저장 규칙:

- `passwordHash`와 `passwordHistory`는 libsodium `crypto_pwhash_str` 출력 문자열만 저장합니다.
- `tokenHash`도 같은 방식으로 저장할 수 있습니다.
- plaintext password/token 저장은 금지합니다.
- Password hash 값은 `/ops/api/users`, `/ops/users`, CLI list 응답에 노출하지 않습니다.
- Auth users file은 owner read/write 전용 `0600`으로 생성/보정합니다.
- 저장은 임시 파일 write/fsync 후 rename하고 parent directory도 fsync합니다.
- User-only 저장 경로는 기존 auth store 전체를 먼저 읽어
  `invites`와 `accessRequests`를 보존합니다.
- 읽기 실패 또는 invalid record가 있으면 덮어쓰지 않고 실패합니다.

제품 UI 계정 흐름:

- `/ops/users`에서 admin이 초기 비밀번호를 입력해 계정을 직접 생성합니다.
- pending access request 승인/거절 table을 같은 화면에서 제공합니다.
- 승인 시 password setup invite token/setup URL은 응답에서 한 번만 표시합니다.
- invite 비밀번호는 사용자가 `/invite/setup`에서 직접 입력합니다.
- Invite 생성과 access-request approve는 invite record만 추가합니다.
- 기존 user의 role/scope/enabled/session 상태는 invite 수락 전 즉시 바꾸지 않습니다.
- 초대 링크는 기본 24시간 동안 유효하며 `expiresAt`과 setup URL은 생성/승인 응답에서
  한 번만 운영자에게 표시합니다. 만료 후에는 새 초대를 발급합니다.
- `/ops/users` 상세 패널에서 비밀번호 초기화를 수행하면 기존 세션을 회수하고
  `mustChangePassword=true`로 저장합니다. 원문 비밀번호는 users file, API 응답,
  Ops audit export에 남기지 않습니다.
- disable은 hard delete가 아니며 로그인과 기존 세션을 차단합니다. enable/restore는
  실패 횟수와 lockout 상태를 초기화합니다.

Public access request 제한:

- body 4KiB
- displayName 96B
- contact 160B
- reason 500B
- 숫자 viewId 64B
- 같은 peer의 5회/5분 초과 요청 거부
- 기존 user, 중복 pending username/contact, pending 100건 초과 거부

Invite/request 전용 env는 별도로 두지 않고 같은 users file에 저장합니다.
Invite 만료 시간은 API 요청의 `ttlSeconds`로 지정하거나 서버 기본값을 사용합니다.

Admin user management API:

| Route | 권한 | 설명 |
| --- | --- | --- |
| `GET /ops/api/users` | admin | hash/token을 제외한 user list |
| `POST /ops/api/users` | admin | 계정 생성 API. 제품 UI는 admin이 초기 비밀번호를 입력하는 직접 생성 흐름을 사용 |
| `PUT /ops/api/users/{username}` | admin | displayName/role/scopes/enabled/mustChangePassword 수정 |
| `POST /ops/api/users/{username}/reset-password` | admin | password 재설정 API. `/ops/users` 상세 패널에서 임시 비밀번호를 설정하면 다음 로그인 변경이 필요하고 기존 세션은 회수 |
| `POST /ops/api/users/{username}/disable` | admin | hard delete 대신 비활성화 |
| `POST /ops/api/users/{username}/enable` | admin | 비활성 계정 재활성화 |
| `POST /ops/api/invites` | admin | password setup invite 발급. token 원문은 응답에서 한 번만 표시하며 수락 전 user 권한은 변경하지 않음 |
| `GET /ops/api/access-requests` | admin | pending/rejected/approved client access request 조회. `/ops/users` 접근 요청 table이 사용 |
| `POST /ops/api/access-requests/{requestId}/approve` | admin | pending request 승인과 password setup invite 발급. token/setup URL은 한 번만 표시 |
| `POST /ops/api/access-requests/{requestId}/reject` | admin | pending request 거절. `/ops/users`는 상태만 갱신하고 user/session/view scope는 생성하지 않음 |
| `POST /client/api/access-requests` | public | client access request를 `pending` 상태로 저장 |

마지막 활성 admin 계정은 disable하거나 admin이 아닌 role로 바꿀 수 없습니다.

Ops audit trail:

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_OPS_AUDIT_RETENTION_DAYS` | `180` | `.media_server.ops_audit.jsonl` 보존 기간. `0` 이하는 정리 비활성 |

`GET /ops/api/audit` 지원 항목:

- 필터: `area`, `actor`, `user`, `target`, `action`, `q`, `fromMs`, `toMs`
- Paging: `offset`, `limit`
- 기간 기준: `receivedAtMs`
- Interactive 조회: 작은 limit cap 적용
- Export: `format=json|csv|diff-json` 또는 `download=1`
- Export limit: `exportLimitMax` 범위 허용
- CSV: `receivedAtMs` 포함
- Diff JSON: 전/후 변경값 중심

### 개발/script 보조값

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ENABLE_AI` | script default | `./server.sh build`에서 ONNX Runtime/AI 빌드 여부 |
| `MEDIA_SERVER_BUILD_DIR` | script default | build directory override |
| `MEDIA_SERVER_BIN_PATH` | script default | 실행 binary path override |
| `MEDIA_SERVER_ONNXRUNTIME_ROOT` | script default | ONNX Runtime install root |
| `MEDIA_SERVER_SKIP_BUILD` | unset | foreground/test script에서 build 생략 |
| `MEDIA_SERVER_SKIP_LOCAL_ENV` | unset | `scripts/.media_server.env` source 생략 |

운영 보조 명령:

| 명령 | 용도 |
| --- | --- |
| `./server.sh ops-bundle --http-base ...` | health/runtime/diagnose/log/config 요약을 redacted bundle로 수집 |
| `./server.sh verify-ops-backup-restore-dry-run` | 임시 runtime 기반 백업/복구 리허설과 checksum/권한 검증 |
| `./server.sh ops-evidence-cleanup --max-age-days N` | snapshot/clip/compaction 만료 정리 dry-run 또는 `--apply` 실행 |
| `./server.sh rc-artifact-archive --source-dir ... --destination-dir ...` | RC gate artifact를 외부 보관소 directory로 복사하고 checksum/index 생성 |
| `MEDIA_SERVER_PORT_CANDIDATES` | script default | 대체 RTSP port 목록 |
| `MEDIA_SERVER_START_MODE` | `nohup` | `nohup` 또는 macOS `launchd` 실행 방식 |
| `MEDIA_SERVER_STATE_DIR` | 저장소 루트 | start/stop/status/diagnose가 공유하는 PID·주소·포트·로그·mode·launchd plist 전용 디렉터리. 지정할 때는 미리 만든 절대경로, 현재 사용자 소유, 비-symlink 디렉터리여야 함 |
| `MEDIA_SERVER_LAUNCHD_LABEL` | `com.dhseo.mediaserver` | launchd job label. 영숫자로 시작하고 영숫자·`.`·`-`만 사용하며 최대 128자. 전용 상태에서 같은 exact label이 이미 등록됐으면 기존 job을 내리지 않고 start가 실패하므로 실행마다 고유 label 사용 |
| `MEDIA_SERVER_SKIP_ENV_CHECK` | unset | pkg-config 등 환경 점검 생략 |
| `HOMEBREW_PREFIX` | system default | Homebrew prefix override |

Source reliability handoff bundle 기준:

- `./server.sh ops-bundle --http-base ...`는 source registry snapshot, onboarding quality, reliability timeline, incident correlation, recovery queue, client-safe digest 확인에 필요한 runtime/config/log 단서를 redacted bundle로 모읍니다.
- source registry snapshot, onboarding quality, reliability timeline, incident correlation, recovery queue, client-safe digest는 운영자 handoff checklist의 입력입니다.
- 이 문서는 환경변수와 bundle 수집 기준을 설명합니다. 진단·인계 판단은 [라이브 입력 운영 안내](live-source-health.md#operator-runbook-and-reliability-handoff)를 따릅니다.

## RTSP/WebRTC env

### 공통 transport/session

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_FORCE_RTSP_TCP` | `0` | RTSP source TCP-only 강제 |
| `MEDIA_SERVER_GST_ATTACH_CONTEXT` | unset | GLib context attach mode |
| `MEDIA_SERVER_SESSION_TRACE` | `0` | session/source lifecycle trace |
| `MEDIA_SERVER_RUNTIME_DEBUG_COUNTER_TRACE` | `0` | Runtime debug counter lifecycle trace log. `1`이면 egress/session/tap/subscriber counter 변화 로그 출력 |
| `MEDIA_SERVER_WEBRTC_TRACE` | `0` | WebRTC 협상/상태 로그 |
| `MEDIA_SERVER_WEBRTC_TRACE_VERBOSE` | `0` | sample/pad/caps/SDP 상세 로그 |
| `MEDIA_SERVER_WEBRTC_STUN_SERVER` | Google STUN | WebRTC STUN URI |
| `MEDIA_SERVER_WEBRTC_TURN_SERVER` | empty | WebRTC TURN URI |
| `MEDIA_SERVER_WEBRTC_ICE_TRANSPORT_POLICY` | `all` | `all` 또는 `relay` |
| `MEDIA_SERVER_WEBRTC_SOURCE_READY_TIMEOUT_MS` | code default | WebRTC publish source readiness timeout |
| `MEDIA_SERVER_RTSP_SOURCE_PREFLIGHT_TIMEOUT_MS` | code default | RTSP source preflight timeout |
| `MEDIA_SERVER_RTSP_SOURCE_START_TIMEOUT_MS` | code default | RTSP source start timeout |
| `MEDIA_SERVER_RTSP_TRACK_SETTLE_QUIET_PERIOD_MS` | code default | RTSP track settle quiet period |
| `MEDIA_SERVER_RTSP_TRACK_SETTLE_MAX_MS` | code default | RTSP track settle max wait |

`/webrtc/config`는 위 STUN/TURN/ICE policy를 browser `RTCPeerConnection` 옵션으로 직렬화합니다.
Lab WebRTC 테스트와 Client Live는 이 endpoint의 `peerConnectionConfig`를 사용합니다.
relay-only 운영 배포에서는 client portal도 같은 TURN 설정을 따릅니다.
외부 WHEP pull source의 `whepsrc` 설정도 사용 가능한 경우 같은 STUN/TURN/ICE policy 값을 전달합니다.

### WebRTC egress video

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_WEBRTC_VIDEO_WIDTH` | code default | WebRTC video encode width |
| `MEDIA_SERVER_WEBRTC_VIDEO_HEIGHT` | code default | WebRTC video encode height |
| `MEDIA_SERVER_WEBRTC_VIDEO_FPS` | code default | WebRTC video encode FPS |
| `MEDIA_SERVER_WEBRTC_VIDEO_BITRATE_KBPS` | code default | WebRTC video bitrate |
| `MEDIA_SERVER_WEBRTC_VIDEO_KEYFRAME_INTERVAL` | code default | keyframe interval |
| `MEDIA_SERVER_WEBRTC_X264_PRESET` | code default | x264 preset |

## Source env

`file=` source의 root와 기본 파일은 `서버 기본 env`의 값을 사용합니다.
대상 env는 `MEDIA_SERVER_FILE_ROOT`, `MEDIA_SERVER_DEFAULT_FILE`입니다.
HTTP/HLS URI source와 transcode 관련 값은 아래에서 관리합니다.

외부 WHEP playback URL source는 SourceRegistry의 `kind=whep`/`whepUrl`로 지정합니다.
직접 query를 쓸 때는 `source=whep&url=...`을 사용합니다.
WHEP credential 저장/주입은 아직 별도 운영 정책 대상입니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_URI_VIDEO_WIDTH` | code default | URI source transcode video width |
| `MEDIA_SERVER_URI_VIDEO_HEIGHT` | code default | URI source transcode video height |
| `MEDIA_SERVER_URI_VIDEO_FPS` | code default | URI source transcode FPS |
| `MEDIA_SERVER_URI_VIDEO_BITRATE_KBPS` | code default | URI source video bitrate |
| `MEDIA_SERVER_URI_X264_PRESET` | code default | x264 preset |
| `MEDIA_SERVER_URI_TRACK_SETTLE_QUIET_PERIOD_MS` | code default | URI track settle quiet period |
| `MEDIA_SERVER_URI_TRACK_SETTLE_MAX_MS` | code default | URI track settle max wait |

## VA detector env

### Detector/profile

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_DETECTOR` | `yolo` | 기본 detector |
| `MEDIA_SERVER_ANALYSIS_MODEL` | `models/yolo11n.onnx` | YOLO model path |
| `MEDIA_SERVER_ANALYSIS_LABELS` | `models/coco.names` | label path |
| `MEDIA_SERVER_ANALYSIS_FPS` | `8` | sampling FPS |
| `MEDIA_SERVER_ANALYSIS_MAX_QUEUE` | `1` | detector queue 상한 |
| `MEDIA_SERVER_ANALYSIS_FRAME_SAMPLE_INTERVAL` | `1` | decoded frame sampling interval |
| `MEDIA_SERVER_ANALYSIS_MAX_FRAME_AGE_MS` | `0` | stale frame drop 기준. `0`은 비활성 |
| `MEDIA_SERVER_ANALYSIS_INPUT_WIDTH` | `640` | model input width |
| `MEDIA_SERVER_ANALYSIS_INPUT_HEIGHT` | `640` | model input height |
| `MEDIA_SERVER_ANALYSIS_CONFIDENCE` | `0.25` | confidence threshold |
| `MEDIA_SERVER_ANALYSIS_NMS` | `0.45` | NMS threshold |
| `MEDIA_SERVER_ANALYSIS_PREPROCESS` | `letterbox` | preprocessing mode |
| `MEDIA_SERVER_ANALYSIS_REGISTRY` | `.media_server.analysis_registry.json` | Lab profile/rule registry |
| `MEDIA_SERVER_SOURCE_REGISTRY` | `.media_server.sources.json` | 운영 SourceRegistry 저장 파일 |
| `MEDIA_SERVER_PUBLISHED_VIEWS` | `.media_server.views.json` | client PublishedView 저장 파일 |
| `MEDIA_SERVER_ANALYSIS_MAX_ACTIVE_PROFILES_PER_SOURCE` | `8` | source 하나에서 동시에 허용할 active analysis profile 수. `0`은 제한 비활성 |
| `MEDIA_SERVER_ANALYSIS_MAX_ACTIVE_TAPS_PER_SOURCE` | `8` | source 하나에서 동시에 허용할 active analysis tap 수. `0`은 제한 비활성 |

SourceRegistry:

- 관리 API: `/ops/api/sources`
- 저장 필드: `sourceId`, `displayName`, `kind`, `canonicalSourceKey`,
  source input, `enabled`, `tags`, `ownerGroup`
- ONVIF origin metadata는 후속 schema review 항목이며
  현재 저장 필드가 아닙니다. 구현은
  [ONVIF Live Source Support](./onvif-live-source-support.md)와 `onvif`/`live`
  tag를 기준으로 기존 source/view 저장 payload를 사용합니다.
- 제품 UI: 숫자 채널로 묶어 `/ops/sources`에 표시
- Seed 조건: registry가 비어 있으면 기본 file/VA file/공개 RTSP/HLS 채널 추가
- 개별 파일 저장 방식: temp write/file fsync/rename/parent fsync. 이는 SourceRegistry 파일
  하나 또는 PublishedView 파일 하나의 원자 교체이며 두 파일을 함께 commit한다는 뜻은 아닙니다.
- ONVIF 명시적 수동 저장: `PUT /ops/api/onvif/channels/{channelId}`가 source와
  `publishedView`를 한 요청으로 받아 모두 선검증하고 single registry lock에서 paired write를
  수행합니다. 두 번째 파일 실패 시 writer의 `target_replaced` 결과에 따라 실제 교체된
  파일만 pre-transaction snapshot으로 복구합니다. 이 모델은
  `paired-write-with-compensating-rollback`이며 process crash까지 포괄하는 cross-file atomic
  transaction이라고 표현하지 않습니다. rollback 실패는 `manual-recovery-required`입니다.

Registry 오류 정책:

- malformed record
- 중복 source/view id
- 중복 canonical source
- 깨진 PublishedView `sourceId` 참조

위 오류가 있으면 조용히 누락하거나 seed로 덮지 않고 `500`으로 실패합니다.

Source kind:

- `kind=webrtc`: `/whip/publish`로 먼저 등록된 내부 `webrtcSourceId`
- `kind=whep`: 외부 WHEP playback endpoint. `whepUrl`로 등록
- 직접 consume query: `?source=whep&url={encodedEndpoint}`

PublishedView:

- 관리 API: `/ops/api/views`
- 저장 필드: `viewId`, `sourceId`, `defaultRuleId`, `allowedRuleIds`,
  `allowedOverlayModes`, dashboard/event/metadata 노출 정책,
  `clientGroups`, `maxTiles`
- `maxTiles`: UI 배정과 `/client/api/views/{viewId}/webrtc/session`의
  같은 principal+view 동시 session 상한에 모두 적용
- 초과 응답: `409`
- `va-rule` mode: rule source가 PublishedView source와 같을 때만 session 생성 허용

Client API:

- `/client/api/views`: `view:read:{viewId}` scope로 공개 필드만 반환
- 숨김 필드: 원본 URL, file/sourceId, WHEP endpoint input
- `/client/api/views/{viewId}/dashboard`: `dashboard:read:{viewId}`
- `/client/api/views/{viewId}/events`: `event:read:{viewId}`
- `/client/api/views/{viewId}/metadata`: `metadata:read:{viewId}`

### Adaptive inference

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE` | `1` | adaptive tuner 사용 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_INPUT_SIZE` | `1` | input size 조절 허용 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_MIN_FPS` | `2` | FPS 하한 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_COOLDOWN_MS` | `3000` | 조절 간 cooldown |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_INPUT_STEP` | `128` | input size 조절 단위 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_MIN_INPUT_WIDTH` | `320` | input width 하한 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_MIN_INPUT_HEIGHT` | `320` | input height 하한 |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_HIGH_LATENCY_RATIO` | `0.85` | overload 판정 ratio |
| `MEDIA_SERVER_ANALYSIS_ADAPTIVE_LOW_LATENCY_RATIO` | `0.35` | recovery 판정 ratio |

## Tracking env

### Direction-based tracking association

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_TRACKING` | `1` | lightweight direction-based tracker 사용 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLASSES` | `person,vehicle` | tracking 대상 category/class |
| `MEDIA_SERVER_ANALYSIS_TRACKING_LOST_BUFFER_FRAMES` | `8` | tracker lost buffer frame 수 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_IOU_WEIGHT` | `0.45` | association IoU weight |
| `MEDIA_SERVER_ANALYSIS_TRACKING_DISTANCE_WEIGHT` | `0.35` | association center distance weight |
| `MEDIA_SERVER_ANALYSIS_TRACKING_DIRECTION_WEIGHT` | `0.15` | association direction weight |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLASS_WEIGHT` | `0.05` | association class consistency weight |
| `MEDIA_SERVER_ANALYSIS_TRACKING_MIN_ASSOCIATION_SCORE` | `0.10` | matching 최소 점수 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_SMOOTHING_ALPHA` | `0.20` | bbox smoothing 비율. 높을수록 흔들림은 줄지만 moving object overlay가 뒤따라감 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_GUARD_MODE` | `off` | close-object association guard 모드. `diagnostic`은 후보 진단, `enforce`는 opt-in score 보정 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_DISTANCE_RATIO` | `0.65` | 같은 class track/detection 근접 위험을 계산할 때 `max_center_distance`에 곱하는 비율 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_OVERLAP_THRESHOLD` | `0.20` | close-object overlap risk 계산 기준 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_LOW_MARGIN_THRESHOLD` | `0.08` | best/second association score margin이 낮다고 볼 기준 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CENTER_JUMP_PENALTY` | `0.10` | `enforce` 모드에서 큰 center jump 후보에 적용할 수 있는 score 감점 상한 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_MIN_SCORE_BOOST` | `0.03` | `enforce` 모드에서 안정 track continuity 후보에 적용할 수 있는 작은 score 보정 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_CLOSE_OBJECT_MAX_DIAGNOSTICS` | `64` | frame별 close-object candidate diagnostic 보관 상한 |

close-object guard는 lightweight direction-based tracker 내부의 opt-in 진단/보정 skeleton입니다.

| 모드 | 동작 | 영향 범위 |
| --- | --- | --- |
| `off` | 기본 동작 유지 | scoring, Event POST payload, WebRTC/SSE/WS metadata schema, Scenario 판단 변경 없음 |
| `diagnostic` | `closeObjectRisk`, `scoreMargin`, `centerJump`, `guardDecision` 후보 진단만 수집 | tracking 결과 변경 없음 |
| `enforce` | center jump penalty와 continuity boost 후보를 ranking에 반영 가능 | 실험적 opt-in, default on 보류 |

이 설정은 tracker 종류를 바꾸는 설정이 아닙니다. Kalman-lite와 ByteTrack은
rule-level `analysis.trackingPolicy.tracker` opt-in으로만 선택하며, BoT-SORT,
DeepSORT, Re-ID 모델 도입은 별도 review 범위입니다.
OC-SORT도 현재 환경변수나 rule-level tracker 허용값이 아니며, 후순위 benchmark와
v1.8.0 experimental sandbox 경계는
[OC-SORT Benchmark Boundary](./oc-sort-benchmark-boundary.md)에 둡니다.
BoT-SORT/DeepSORT의 dependency/privacy/bundle research 경계는
[BoT-SORT/DeepSORT Research Boundary](./bot-sort-deepsort-research-boundary.md)에
둡니다.

### TrackState/cleanup

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_MAX_ACTIVE_TRACKS_PER_STREAM` | `512` | stream/channel별 active track 상한 |
| `MEDIA_SERVER_ANALYSIS_MAX_RECENT_OBSERVATIONS_PER_TRACK` | `32` | track별 observation ring buffer |
| `MEDIA_SERVER_ANALYSIS_MAX_TRAJECTORY_POINTS_PER_TRACK` | `32` | track별 trajectory point 상한 |
| `MEDIA_SERVER_ANALYSIS_TRAJECTORY_DOWNSAMPLE_MS` | `500` | trajectory downsample interval |
| `MEDIA_SERVER_ANALYSIS_LOST_TRACK_TIMEOUT_MS` | `2000` | Lost 전이 timeout |
| `MEDIA_SERVER_ANALYSIS_TERMINATED_TRACK_TIMEOUT_MS` | `10000` | Terminated 전이 timeout |
| `MEDIA_SERVER_ANALYSIS_TERMINATED_TRACK_RETENTION_MS` | `2000` | terminated retention |
| `MEDIA_SERVER_ANALYSIS_CLEANUP_INTERVAL_MS` | `1000` | cleanup interval |

### TrackHealth / issue report

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_REPORT_ENABLED` | `1` | issue report 수집 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_LOG_ENABLED` | `1` | issue log 출력 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_MAX_ENTRIES` | `256` | channel별 보관 상한 |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_RATE_LIMIT_MS` | `5000` | 반복 기록 rate limit |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_OVERLAP_RISK_THRESHOLD` | `0.50` | overlap-risk threshold |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_MISSED_FRAME_JUMP_THRESHOLD` | `3` | missed-frame-spike threshold |
| `MEDIA_SERVER_ANALYSIS_TRACKING_ISSUE_DIRECTION_CHANGE_JUMP_THRESHOLD` | `2` | direction-change-spike threshold |

### Homography / ground-plane

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_HOMOGRAPHY_ENABLED` | `0` | env 기반 homography 등록 |
| `MEDIA_SERVER_ANALYSIS_HOMOGRAPHY_MATRIX` | empty | 3x3 row-major matrix |
| `MEDIA_SERVER_ANALYSIS_HOMOGRAPHY_STREAM_ID` | empty | 특정 streamId 한정 |
| `MEDIA_SERVER_ANALYSIS_HOMOGRAPHY_CHANNEL_ID` | empty | 특정 channelId 한정 |
| `MEDIA_SERVER_ANALYSIS_HOMOGRAPHY_UNITS` | `ground` | ground point 단위 label |
| `MEDIA_SERVER_ANALYSIS_GROUND_PLANE_SPEED_ENABLED` | `0` | ground-plane speed 사용 |
| `MEDIA_SERVER_ANALYSIS_GROUND_PLANE_MOVEMENT_RADIUS_ENABLED` | `0` | ground-plane radius 사용 |

### Appearance / Re-ID hook

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ENABLED` | `0` | appearance extraction 활성화 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_EXTRACTOR` | `noop` | `noop` 또는 실험용 extractor |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MODEL` | empty | model path. 존재하는 regular file이어야 하며 missing/directory/special file은 NoOp fallback |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MODEL_SHA256` | empty | Re-ID model opt-in checksum gate. 64자리 hex 형식, OpenSSL SHA-256 runtime 가용성, 파일 읽기, 실제 digest 일치가 모두 필요 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MODEL_PROVENANCE` | empty | Re-ID model opt-in provenance gate. trim 후 non-empty인 operator assertion만 허용하며, 외부 서명/진위 인증을 뜻하지 않음 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_INPUT_WIDTH` | `128` | crop input width |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_INPUT_HEIGHT` | `256` | crop input height |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MAX_EMBEDDING_DIM` | `4096` | embedding 상한 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_LOG_ENABLED` | `0` | appearance log |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ASYNC_ENABLED` | `1` | async queue 사용 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MAX_QUEUE` | `32` | manager queue 상한 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_GLOBAL_MAX_QUEUE` | `128` | process global pending 상한 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_PER_STREAM_RATE_LIMIT_MS` | `1000` | stream/channel enqueue 간격 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_MAX_JOB_AGE_MS` | `2000` | 오래된 job drop 기준 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ON_TRACK_CREATED` | `1` | track 생성 trigger |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_EVERY_N_SECONDS` | `0` | 주기 trigger. `0`은 비활성 |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ON_TRACK_LOST` | `0` | lost trigger |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ON_REACQUIRE_CANDIDATE` | `1` | reacquire 후보 trigger |
| `MEDIA_SERVER_ANALYSIS_APPEARANCE_ON_LOW_CONFIDENCE_ASSOCIATION` | `1` | 낮은 association confidence trigger |

`InspectAppearanceModelReadiness`가 extractor factory와
`GET /ops/api/analysis/reid-assist-decision`에서 동일하게 위 모델 gate를 판정합니다.
OpenSSL 또는 ONNX Runtime이 현재 build/process에서 가용하지 않으면 model preflight는
실패하고 NoOp이 유지됩니다. Ops route는 모델을 로드하지 않으므로
`modelBackedPreflightReady`와 `modelSessionLoadValidated=false`를 분리해 반환합니다.
preflight PASS는 실제 ONNX session load/inference PASS가 아니며, raw model path, checksum,
provenance 원문은 응답에 포함되지 않습니다.

## Scenario env

### Scenario engine common

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_ENABLED` | `0` | scenario engine 기본 활성화 |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_MAX_INSTANCES_PER_CHANNEL` | `2048` | channel별 instance 상한 |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_COOLDOWN_MS` | `5000` | 공통 cooldown |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_UPDATE_INTERVAL_MS` | `1000` | update interval |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_RETENTION_MS` | `5000` | stale scenario retention |
| `MEDIA_SERVER_ANALYSIS_SCENARIO_ENDED_RETENTION_MS` | `5000` | ended retention |

### IntrusionDwell

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_CANDIDATE_MS` | `2000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_DWELL_MS` | `10000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_COOLDOWN_MS` | `5000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_DWELL_RESTRICTED_ZONE_IDS` | scenario default |

### ReEntry

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_RE_ENTRY_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_RE_ENTRY_WINDOW_MS` | `10000` |
| `MEDIA_SERVER_ANALYSIS_RE_ENTRY_COOLDOWN_MS` | `5000` |
| `MEDIA_SERVER_ANALYSIS_RE_ENTRY_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_RE_ENTRY_TARGET_ZONE_IDS` | scenario default |

ReEntry 상태:

- 룰 편집 UI에서 선택 가능
- 기본 `same-zone` 판단은 유지
- 저장 scenario payload의 `reEntryMode=configured-zones`와 `reEntryZoneIds`를 사용하면 A→B cross-zone 재진입 후보를 판단
- Event POST payload schema, WebRTC/SSE/WS metadata schema 변경 없음

### WrongDirection

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_WRONG_DIRECTION_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_WRONG_DIRECTION_COOLDOWN_MS` | `5000` |
| `MEDIA_SERVER_ANALYSIS_WRONG_DIRECTION_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_WRONG_DIRECTION_TARGET_LINE_IDS` | scenario default |
| `MEDIA_SERVER_ANALYSIS_WRONG_DIRECTION_ALLOWED_DIRECTIONS` | scenario default |

WrongDirection 상태:

- engine 구현 완료
- 룰 편집 UI 템플릿에서 선택 가능
- 기존 `line-crossing` 기본 이벤트 유지
- WrongDirection은 별도 `wrong-direction` scenario event로 발생
- Event POST payload schema, WebRTC/SSE/WS metadata schema, ScenarioEngine 판단 로직 변경 없음

LineCrossing preset 상태:

- `line-crossing`은 scenario env 없이 기본 이벤트 룰로 동작함
- Ops UI 현장 preset은 `event.minConfidence` 시작값만 채우고 direction/2점 line geometry는 운영자가 현장 영상에서 확인함
- preset label을 새 payload field로 저장하지 않으며 Event POST payload schema, WebRTC/SSE/WS metadata schema 변경 없음

### IntrusionAfterLineCrossing

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_MAX_DELAY_MS` | `10000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_DWELL_MS` | `5000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_COOLDOWN_MS` | `5000` |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_TARGET_LINE_IDS` | scenario default |
| `MEDIA_SERVER_ANALYSIS_INTRUSION_AFTER_LINE_CROSSING_TARGET_ZONE_IDS` | scenario default |

IntrusionAfterLineCrossing 상태:

- 룰 편집 UI에서 선택 가능
- 기존 `line-crossing` 기본 이벤트 유지
- Event POST payload schema, WebRTC/SSE/WS metadata schema, ScenarioEngine 판단 로직 변경 없음

### Loitering

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_LOITERING_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_LOITERING_MIN_DWELL_TIME_MS` | `30000` |
| `MEDIA_SERVER_ANALYSIS_LOITERING_MAX_MOVEMENT_RADIUS` | `0.08` |
| `MEDIA_SERVER_ANALYSIS_LOITERING_MIN_TRAJECTORY_POINTS` | `4` |
| `MEDIA_SERVER_ANALYSIS_LOITERING_COOLDOWN_MS` | `12000` |
| `MEDIA_SERVER_ANALYSIS_LOITERING_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_LOITERING_TARGET_ZONE_IDS` | scenario default |
| `MEDIA_SERVER_ANALYSIS_LOITERING_USE_GROUND_PLANE` | `0` |

Loitering 상태:

- engine/replay와 전용 룰 편집 UI 템플릿은 구현됨
- 룰 편집 UI는 `minDwellTimeMs`, `maxMovementRadius`, `minTrajectoryPoints`, `cooldownMs`, `targetZoneIds`, `useGroundPlaneMovementRadius`를 저장함
- 실제 현장 샘플 tuning 시작값으로 retail/lobby/platform/doorway/parking/elevator 프리셋을 제공함

### Zone Occupancy

| 환경변수 | 기본값 |
| --- | --- |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_ENABLED` | `0` |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_THRESHOLD` | `4` |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_MIN_DWELL_TIME_MS` | `7000` |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_COOLDOWN_MS` | `12000` |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_TARGET_CLASSES` | scenario default |
| `MEDIA_SERVER_ANALYSIS_ZONE_OCCUPANCY_TARGET_ZONE_IDS` | scenario default |

Zone Occupancy 상태:

- engine/replay와 룰 편집 UI 템플릿 구현됨
- per-rule payload의 `occupancyThreshold`, `minDwellTimeMs`, `targetZoneIds`, `targetClasses`, `cooldownMs`가 env default보다 우선함

## Event POST env

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_EVENT_POST_ENABLED` | `0` | event POST worker |
| `MEDIA_SERVER_ANALYSIS_EVENT_POST_TIMEOUT_MS` | `3000` | POST timeout |
| `MEDIA_SERVER_ANALYSIS_EVENT_POST_MAX_QUEUE` | `256` | POST queue 상한 |
| `MEDIA_SERVER_ANALYSIS_EVENT_POST_COOLDOWN_MS` | `2000` | dedupe cooldown |

v4.6.0부터 접수 때 단조 시계로 키의 만료 시각을 정합니다. 유효기간은 설정 cooldown, 500ms, 접수 이벤트의 강조 시간 중 최댓값입니다. 만료 전에는 이전 접수부터 경과한 시간이 **새 요청**의 유효기간보다 짧으면 억제합니다. 억제는 만료를 연장하지 않습니다. 접수하면 시각과 기간을 함께 갱신합니다. 만료 시각부터는 새 요청의 더 긴 기간을 소급하지 않습니다.

예를 들어 2초로 접수한 뒤 3초에 같은 키로 10초 요청이 오면 이제 접수합니다. 이전에는 억제했습니다. 종전의 완전한 소급에는 32비트 부호 있는 정수 최댓값인 2,147,483,647ms(86,400,000ms/일로 나누면 약 24.86일)까지 이력이 필요했습니다. 실제로 그 기간을 지정한 키는 여전히 해당 기간 동안 유지될 수 있습니다. 큐의 과부하 처리와 전송 실패는 접수 시각을 바꾸지 않습니다.

POST URL 자체는 rule output 설정에서 관리합니다. 외부 이벤트 JSON/API/POST payload 형식은 기존 형식을 유지합니다.

## Recording env

### 영상 유사도 검색 API (v4.3.0 개발)

기본 비활성인 로컬 SigLIP2 기능이다. 빌드에 `MEDIA_SERVER_USE_SIGLIP2=ON`과 준비된
`MEDIA_SERVER_SENTENCEPIECE_ROOT`가 필요하다. [모델 준비와 고정 출처](research/v430-siglip2-provenance.md)를
따라 로컬 파일을 먼저 준비한다. 제품은 모델을 자동 다운로드하지 않는다.

| 환경 변수 | 기본값 | 의미 |
| --- | --- | --- |
| `MEDIA_SERVER_VISUAL_SEARCH_ENABLED` | `0` | 녹화가 활성화된 서버에서 영상 검색 opt-in |
| `MEDIA_SERVER_VISUAL_SEARCH_MODEL_DIRECTORY` | 빈 값 | `onnx/`와 `upstream/tokenizer.model`을 가진 준비 경로. 활성화 시 필수 |
| `MEDIA_SERVER_VISUAL_SEARCH_SCAN_SECONDS` | `60` | 현재 원본 재확인·색인 주기, 1~3600초 |
| `MEDIA_SERVER_VISUAL_SEARCH_SAMPLE_SECONDS` | `10` | 같은 채널/epoch에서 파일 경계를 넘는 대표 frame 간격, 1~3600초 |

파생 cache는 녹화 root의 `visual-cache`에 저장한다. 확정된 V2 H.264/MP4의 검증 가능한
file evidence만 사용하며 최대 파일512MiB/RGB4096×2160을 지원한다. 현재 개발 규모는
8채널, 20,000벡터/96MiB, 게시본2개·색인worker1개·추론1개·요청4개다. 초과는 부분 성공으로
숨기지 않는다. 이 수치는 [개발 계약](superpowers/specs/2026-10-04-v430-visual-vector-search-design.md)의
단기 profile이며 일반 운영 규모·장시간 지원 보장이 아니다.

수집이 꺼진 등록 채널도 과거 녹화의 검색 대상이며, 삭제된 채널은 현재 결과에서 사용할 수 없다.
`GET /ops/api/recordings/visual-search`는 기존 Ops의 operator 역할/`ops:read`와 요청한
모든 `source:read:<channel>`을 먼저 검사한다. Client/viewer/integrator에는 제공하지 않는다.

| 입력 | 의미 |
| --- | --- |
| `text` | UTF-8 장면 설명, raw 최대16KiB·본문 최대63토큰(기존 SigLIP2 tokenizer). 빈 문자열·Unicode 공백만 있는 질의는 거부 |
| `channelIds` | 명시 채널1~32개, 쉼표 구분·중복 거부. 현재 서버 색인 지원 채널은 최대8개 |
| `limit` | 결과1~200개, 기본20 |
| `threshold` | inclusive cosine 하한[-1,1], 기본-1. 사건 판정 기준이 아님 |
| `startTimeMs`, `endTimeMs` | 선택 UTC ms 정수 쌍, `[start,end)`. 지정하면 UTC 미확인 frame 제외 |

응답은 `kind=visual-frame`, `scoreMeaning=similarity-not-evidence`, `appliedQuery`, `items`이며
각 항목은 `id/channelId/score/timeNs`, `kind=representative-frame|event-snapshot`과 현재 재생 URL·위치다. `timeNs`는 정수 문자열 또는
null이다. score 내림차순/동점ID 오름차순 exact top-k이며 원본 경로·벡터·모델 파일은 노출하지 않는다.
`appliedQuery`는 원문 `text`, Unicode 소문자 처리 후 실제 tokenizer 입력 `encoderText`,
절단 전 `bodyTokens`와 `maxBodyTokens=63`, 실제 적용 `channelIds/startTimeMs/endTimeMs/threshold/limit`이다.
시간 미지정은 양쪽 null이다. 본문 초과는 추론 전에400 `visual-text-token-limit`, 빈 입력은
`visual-text-empty`, 잘못된 UTF-8/NUL은 `visual-text-invalid-utf8`로 거부한다. 모델 미준비는503이다.
자동 요약·번역·장면 설명의 시간/카메라 필터 자동 추출은 하지 않는다. 응답은 기존 no-store를 유지한다.
`GET .../visual-search/seek?channelId=...&hitId=...`는 서버의 현재 게시본에서 찾아 권한과
원본 hash/sample/삭제·손상·파일 재생 위치를 다시 확인한다. 해당 hit가 없어지면410이다.
`GET .../visual-search/status`는 활성화/worker 상태와 허용 채널별 색인 frame 수, 최근 스캔의
examined/unsupported 파일·스냅샷 수를 반환한다. 최근 스캔과 게시된 frame 수는 갱신 시점이 다를 수 있다.

이벤트 저장과 snapshot hook을 함께 활성화하면 해당 snapshot directory의 JPEG도 색인한다.
새 내부 manifest에는 실제 선택한 RGB frame의 원본 generation/order/track/ordinal/PTS ns와
RGB·JPEG 해시가 남는다. 원본 후보의 유일 file evidence와 보호 FD decode RGB가 일치한 경우에만
JPEG를 임베딩한다. 이벤트 발생 시각이나 TimestampMatch만으로 픽셀 동일성을 주장하지 않는다.
기존 무증명·JPEG 외 snapshot은 제외하며 현재 이벤트 삭제도 조회/선택 때 다시 확인한다.
개별 manifest64KiB/JPEG16MiB, 이벤트 사실8MiB/20,000건 한도를 적용한다. 증거 자체가 있는
후보의 픽셀 대조나 decode 실패는 색인 실패로 처리하고 부분 게시하지 않는다.
legacy·무증명/미지원 파일의 제외 수는 상태로 표시한다. 명시적인 codec 미지원과 해상도 상한 초과는 제외·집계하지만, 파일 무결성·픽셀 불일치·timeout은 새 색인 전체 실패로 처리한다. 시각 또는 가까운 이미지로 증명을
대체하지 않는다. 재구축 중에는 이전 완성 게시본을 현재 원본 재검증과 함께 사용할 수 있지만,
최초 준비 전이나 색인 실패는503이며 정상 빈 결과와 다르다. 잘못된 입력400/권한403/미인증401,
동시 요청 또는 추론 대기 초과503이다. 응답은 no-store다. 개발 검증·실제 UI·릴리즈 완료 상태는
[개발 기록](history/README.md#v430-개발과-로컬-검증)을 구분해 확인한다.

### 구조화 녹화 검색 API (v4.2.0)

`GET /ops/api/recordings/search`는 admin/operator 역할, `ops:read`와 요청한 모든 채널의
`source:read:<channel>` 권한을 요구한다. viewer/integrator는 사용할 수 없다.

| 입력 | 의미 |
| --- | --- |
| `channelIds` | 쉼표로 구분한 명시 채널 1~32개. 일부 채널만 권한이 있으면 전체 거부 |
| `startTimeMs`, `endTimeMs` | UTC 밀리초 정수, `[start,end)`, 최대 31일 |
| `object`, `track`, `event`, `zone`, `rule`, `behaviour` | 선택 필터, 각 최대 32개 쉼표 값. 필드 안 OR/필드 사이 AND, 동일 관측 기준 |
| `includeUnplaced` | 기본 false. true는 시각 미확인 결과와 별도 건수 포함 |
| `limit` | 기본 50, 1~200 |
| `cursor` | 첫 응답의 nextCursor. 원래 질의 전체와 함께 제출, 빈 값은 거부 |

결과는 `schema`, `snapshotId`, `nextCursor`, `knownCount`, `unplacedCount`, `items`다.
각 item에는 안정 `id`, `channelId`, `kind`, 원본 segment/observation 참조,
`startTimeNs`/`endTimeNs`(정수 문자열 또는 null), 시간 근거·불확실성,
관측 필터 값, `selectionReason`, `playable`, `playbackUrl`, `unavailableReason`가 있다.
정렬은 UTC 내림차순/channel·ID 오름차순이며 시간 미확인은 뒤에 온다.
메타데이터 필터가 있으면 관측 단위, 없으면 녹화 구간 단위다.

`GET /ops/api/recordings/search/seek`는 원래 검색 조건과 `snapshotId`, `hitId`를 받는다.
snapshot의 실제 멤버만 선택 가능하며 `playable`, `playbackUrl`, `seekAvailable`,
`targetSeconds`, `frameDurationSeconds`, `reason`, `timeBasis`를 반환한다.
위치를 입증하지 못하면 targetSeconds는 null이고 `seek-unavailable`이다.
URL의 미디어 요청에서도 현재 권한과 fd/hold 보호를 다시 적용한다.

잘못된 질의/cursor는 400, 권한·질의 결박 불일치는 403, snapshot 만료/선택 불가는 410,
미준비·용량 초과는 503이다. 용량 초과는 `search-capacity-exceeded`로 구분한다.
행동 결과를 결정하는 데 필요한 연결 이벤트가 누락되거나 연결을 입증하지 못하면
`search-event-evidence-incomplete`이며 snapshot/건수를 반환하지 않는다. 확인된 일치는
다른 참조 누락에도 반환할 수 있고, 다른 조건으로 제외된 관측의 누락은 해당 검색에 영향을 주지 않는다.
snapshot은 5분/최대 8개/합산 논리 128MiB이며 재시작 시 만료된다.
read model은 최대 100,000행/논리 64MiB이고 먼저 도달한 한도를 적용한다.
RSS 보장이나 기존 catalog 누적 RAM 상한을 뜻하지 않는다. 파일 경로·source URL·인증 자료는 반환하지 않는다.
상세 의미는 [검색 계약](superpowers/specs/2026-10-03-v420-structured-search-design.md)을 따른다.

### 증거 패키지 API (v4.4.0)

`MEDIA_SERVER_EVIDENCE_ENABLED`는 기본 `0`이며 녹화 활성화와 함께 `1`로 설정합니다.
모델 없이 구조화 검색의 결과를 보존할 수 있습니다. 영상 검색 결과를 소비하려면
기존 영상 검색의 별도 설정이 필요합니다.

| API | 요청·응답 |
| --- | --- |
| `POST /ops/api/recordings/search/evidence` | 원래 검색 query와 `snapshotId`, `hitId`; 서버 snapshot의 실제 결과만 선택 |
| `POST /ops/api/recordings/visual-search/evidence` | `channelId`, `hitId`; 서버 색인의 실제 결과만 선택 |
| `GET /ops/api/recordings/evidence` | 필수 `channelId`, 선택 `after`; ID 오름차순 최대 20개와 `nextAfter` |
| `GET /ops/api/recordings/evidence/<id>` | 불변 `manifest`와 현재 원본 상태 `currentSources`를 별도 반환 |
| `GET/HEAD /ops/api/recordings/evidence/<id>/assets/<index>` | 검증한 PNG/MP4 보존 파일. byte range 지원 |

생성 입력은 URL query로 전달하고 `Content-Type: application/json`, 본문 `{}`를 사용합니다.
생성 성공은 201과 패키지 `id`, `channelId`, `status`, 생성 시각·보존 수입니다.
모든 API는 기존 operator·ops:read와 source:read 채널 scope를 요구하며 생성에는
추가 `ops:write`가 필요합니다. viewer/integrator는 접근하지 못합니다.
원본 경로·source URL·인증 자료를 받거나 응답하지 않으며 no-store를 적용합니다.

패키지는 recording root의 `evidence-packages`에 저장됩니다. 기존 미디어 quota와
별도인 최대 2GiB/4096개, 패키지 256MiB, 최대 8 frame, 생성 동시 1개/30초와
목록·상세·asset 파일 검증 동시 4개/5초의 한도가 있습니다. 검증 후 HTTP 파일 전송은
기존 서버의 연결·전송 한도를 따릅니다. 기존 reserve와 256MiB 중 큰 디스크 여유를 남깁니다.
자동으로 만료·삭제하지 않고 상한에서 새 생성을 거부합니다.
`evidence-capacity`, `evidence-disk-reserve`, `evidence-busy`, `evidence-timeout`은 503입니다.
`evidence-publication-uncertain`은 게시 후 확정 응답을 확인하지 못한 상태이며 반환 ID로
목록·상세를 확인해야 합니다. 임의 재시도로 동일 요청을 중복 보존하지 마세요.

manifest의 `complete`는 선택한 대표 자료의 보존 상태이며 사건 판단·전체 영상 완전성이 아닙니다.
미확인 시간은 null, 누락·삭제·미지원은 별도 상태입니다. 원본 부재와 손상/I/O 실패를 구분합니다.
clip이 없는 결과의 `not-applicable`은 누락과 다릅니다. 생성 당시 manifest와 파일 hash는
변경하지 않으며 현재 원본 삭제 여부는 `currentSources`에만 반영합니다.
상세 형식·출처·지원 경계는 [개발 계약](superpowers/specs/2026-10-04-v440-evidence-package-design.md)을 따릅니다.

### 보존 영상 검토 API (v4.5.0 개발)

`MEDIA_SERVER_VA_REVIEW_ENABLED=1`은 녹화·증거 보존이 활성화된 경우에만 검토 worker를 켭니다.
현재 출시 정책의 모델 신규 실행 제한을 풀지는 않습니다. 사용자 확인 A 실행과 권한 있는 과거 모델 결과·기존 job 조회/취소는 유지합니다.
기본은 off입니다. `MEDIA_SERVER_VA_REVIEW_LOCAL_ENDPOINT` 기본값은
`http://127.0.0.1:11434`이며 관리자 지정 HTTP/HTTPS DNS·IPv4·괄호 IPv6 주소와 포트를 받습니다.
포트 생략 시 scheme 기본 포트를 사용하고 끝의 단일 `/`는 허용합니다. base path·userinfo·query·fragment는
허용하지 않습니다. 같은 장비·컨테이너 서비스·별도 GPU 서버의 자체 호스팅 Ollama가 연결 대상입니다.
이름에 LOCAL이 있는 기존 설정 키는 유지하되 접속 위치를 loopback으로 제한하지 않습니다.

`MEDIA_SERVER_VA_REVIEW_BEARER_TOKEN`은 선택 토큰이며 HTTPS에서만 허용합니다.
HTTP와 함께 설정하면 호출 전 실패하며 토큰을 빼고 재시도하지 않습니다. 토큰을 명령행·설정 예제·
Git·로그에 넣지 마세요. 토큰 검증은 운영자가 구성한 Ollama 앞단 인증 프록시가 담당합니다.
`MEDIA_SERVER_VA_REVIEW_CA_FILE`은 HTTPS 연결 전용 PEM CA 파일입니다. 미지정 시 curl 기본 신뢰
저장소를 사용하고, 지정 시 그 파일로 검증합니다. OS 신뢰 저장소는 변경하지 않습니다.
인증서 체인·만료·호스트명 검증은 필수이며 `insecure` 옵션과 HTTP 자동 전환은 없습니다.
redirect·환경 proxy를 사용하지 않으며 관리자 endpoint를 검토 요청 payload로 받지 않습니다.
Ollama는 cloud 기능을 끄고 자체 호스팅 모델을 준비해야 합니다. MediaServer는 모델을 자동 다운로드하거나
다른 서버로 fallback하지 않습니다. Bearer는 `/api/tags`와 `/api/chat` 모두 같은 설정으로 전달합니다.

연결 지원과 검증 범위는 다릅니다. 실제 모델·HTTP/HTTPS fixture 검증은 로컬에서만 수행하며
컨테이너·원격 GPU 실환경은 사용자 제외/미검증입니다. 취소는 MediaServer의 연결·worker 회수와
결과 미게시를 처리하지만 원격 GPU의 추론 종료·메모리 회수를 확인한 것으로 보고하지 않습니다.
`MEDIA_SERVER_VA_REVIEW_LOCAL_MODEL` 기본값은 `qwen3-vl:8b-instruct-q4_K_M`입니다.
모델 설치는 자동 수행하지 않습니다. 보존된 내부 실행/검증 경로는 누락된 모델과 연결 실패를
작업 오류로 구분하지만, 현재 제품의 신규 모델 제출은 그 준비 전에 출시 제한409로 거부합니다.

| API | 요청·응답 |
| --- | --- |
| `POST /ops/api/recordings/va-reviews` | JSON의 `packageId`, `question`, `provider`만 허용. 현재 출시 정책은 인증·채널 확인 후 409 `review-model-not-adopted`로 신규 모델 접수 거부 |
| `GET /ops/api/recordings/va-reviews?packageId=<id>` | 현재 기능 상태·`canExecute=false`·`executionRestriction=review-model-not-adopted`와 해당 패키지의 보존 결과 목록 |
| `GET /ops/api/recordings/va-reviews/<id>` | 질문·모델·실행 시각·지연·구조화 결과·프레임 근거 |
| `GET /ops/api/recordings/va-review-jobs/<id>` | queued/running/completed/failed/cancelled와 정제 오류·결과 ID |
| `DELETE /ops/api/recordings/va-review-jobs/<id>` | 생성자 또는 admin의 취소 요청. 이미 원자 게시한 결과는 유지 |

operator/admin·ops:read·해당 source:read를 요구하고 실행/취소에는 ops:write도 필요합니다.
접수 이후에도 현재 세션/계정/채널 권한을 재확인합니다. 질문은 1~512 UTF-8 바이트이며
외부 URL·인증 자료·사용자 지정 manifest를 받지 않습니다. 응답은 no-store/nosniff입니다.
프레임 index는 해당 보존 manifest의 시간순 0-based index입니다. 모델 판단은 기존 이벤트와
운영자의 accept/dismiss를 변경하지 않으며 확신도는 모델 자체 평가입니다.

worker 1개, 대기 4개/30초, 실행 60초, job 기억 최대 64개입니다. 재시작한 job은 410으로
만료되고 자동 재호출하지 않습니다. 결과는 recording root의 `va-reviews`에 최대 512개/64MiB로
보존하며 재실행은 새 revision을 만듭니다. 상한에서 새 저장을 거부하고 기존 결과를 삭제하지 않습니다.
로컬 실패 후 외부 모델로 자동 전환하지 않습니다. 세부 계약은
[VA Review 개발 계약](superpowers/specs/2026-10-05-v450-va-review-design.md)을 따릅니다.


동일한 활성화 정책 아래 `/ops/events`의 **A 기록 검토**는 별도 경로다. 분석 관측 검색 결과에서
A 패키지를 보존하거나 허용된 package v2를 선택하고, 원문·관계·시점을 직접 지정한 뒤 확인/실행한다.
`/ops/api/recordings/a-record-packages` 및 `/a-record-reviews/drafts/{id}/confirm|execute`와
A 결과/작업 전용 조회 경로를 사용한다. 원문 자동 해석이나 모델 호출은 하지 않는다.
확인 결과는 명시 record v3로 보존하며 기존 모델 v1·내부 미확인 v2를 소급 변환하지 않는다.
판정 범위는 분석 기록상의 관계다. 자료 요청은46 서버 규칙 안내로 제공하며 모델 질문 미생성/미평가 상태를 유지한다.
자유질문 해석·영상 의미 관측과 기존 모델 신규 실행 처리의 후속 계약은
[설계48](superpowers/specs/2026-10-05-v450-va-review-design.md#48-현행-상태와-후속-두-모델-기능의-확정-계약)을 따른다. 세부 필드·상태·권한·수명은
[확인 기반 A 계약](superpowers/specs/2026-10-05-v450-va-review-design.md#42-사용자-확인-기반-a-기록-검토-apiui)에 둔다.


### 녹화 조회재생 API (v4.1.0 S06)

기본 인증 모드는 `auto`다. 아래 API는 Ops 접근 권한과 채널별 `source:read:<channelId>`
범위를 적용한다. viewer는 접근할 수 없으며 내부 파일 경로를 공개하지 않는다.

| 요청 | 입력·결과 |
| --- | --- |
| `GET /ops/api/recordings/status` | 전역 enabled, catalogMode/degraded/recovery, 허용 channels의 enabled/active/storageBlocked 및 상시·이벤트 사용량/상한 |
| `GET /ops/api/recordings/timeline` | 필수 channelId/startTimeMs/endTimeMs, 선택 offset(기본 0)/limit(기본 100, 1~1000). UTC epoch 밀리초 반개구간 조회. 시간 확인 items/total과 시간 귀속 미확인 unplacedItems/unplacedTotal에 같은 offset/limit를 각각 적용 |
| `GET /ops/api/recordings/media/<opaqueId>` | 조회 결과의 playbackUrl로 접근. 전체 200 또는 단일 byte Range 206, 잘못된 범위 416 |
| `HEAD /ops/api/recordings/media/<opaqueId>` | GET과 같은 미디어 길이·형식·Range 헤더, 본문 없음 |

관리 녹화의 시간 확인 목록은 정밀 UTC 시작 내림차순, displayPriority 내림차순,
itemId 오름차순이다. 미확인 목록은 채널 전체의 시간 귀속 미확인 자료이며 요청한 시간 범위에
속한다고 주장하지 않는다. 해당 목록은 안정된 itemId 오름차순이다. itemId는 표시 구간을,
segmentId는 실제 파일을 식별하므로 같은 파일에 여러 항목이 있을 수 있다.

`unplacedUnit`은 선택 입력이며 기본값 `mapping`은 위 계약을 유지한다. `file`을 명시하면
미확인 목록만 동일 파일·작업의 컨테이너 단위로 반환한다. 이때 `unplacedTotal`과 offset/limit는
그룹/출력 없는 상태 행 기준이다. 시간 확인 목록은 그대로다. 다른 값은400이며 권한 검사가 우선한다.
`rangeBasis=file-group` 행의 `members`에는 기존 itemId, mappingId, mappingProvenance, uncertaintyNs,
mediaRange와 sourceSegmentId/sourceMappingRange를 보존한다. reason은 공개 가능한 고정 코드 또는
`unclassified`이며 저장된 임의 원문을 노출하지 않는다. 바깥 mediaRange는 파일 범위이지 구성원들의
연속 구간 합집합이나 UTC 정확도 보증이 아니다. 미확정 끝은 null, UTC는 null, hideByEvent는 false다.
재생 URL/complete·partial 판정은 변하지 않으며 원본·출력·작업 사이의 그룹 병합은 하지 않는다.
이 옵션은 API 소비자의 명시 선택이며 현재 Ops 화면이 자동으로 파일 단위 표시로 바뀌는 것은 아니다.

startTimeMs/endTimeMs는 십진 문자열 또는 null이다. 유효 UTC0은 날짜이며 null과 다르다.
utcRange의 ns·mediaRange의 PTS/timebase·orderSequence도 십진 문자열이다. requestedRange는
timeBasis(utc-ms 또는 media-pts-ms)를 명시하며 서로 다른 축을 날짜로 바꾸어 해석하면 안 된다.
파생 출력 시각은 검증된 원본 매핑으로 대응할 수 있을 때 source-utc-mapping으로 표시하며
mappingProvenance/uncertaintyNs를 함께 제공한다. 맞지 않는 시간축을 비율 보정하지 않는다.

event 우선순위는200, continuous는100이다. 같은 원본 계보의 확인된 중첩만 eventOverlaps로
안내하며, 행 전체가 현재 제공 가능한 이벤트로 충족된 경우에만 hideByEvent가 true다.
supersededByEventIds 하나만으로 원본을 숨기지 않는다. 부분·미확인·파일 불가 이벤트는
원본 전체를 숨기지 않으며 이 판정은 페이지를 자르기 전에 수행한다.
jobState(작업), completeness(요청 충족), catalogState(등록 상태), playable(현재 파일 제공)은
서로 다르며 브라우저 디코딩 성공을 뜻하지 않는다. 출력 없는 작업은 파일 ID·재생 URL 없이 미확인 목록에 남는다.
playable=false 항목이나 삭제·미완성·손상·누락 파일을 정상 영상으로 제공하지 않는다.
미디어를 사용할 수 없거나 채널 권한이 없으면 media API는 404로 처리한다.
허용되지 않은 timeline 채널은 403, 잘못된 조회 인자는 400이다.
관련 항목4096개 또는 조회 작업공간/응답64MiB 상한 초과·catalog 실패는503이다.
무관한 과거 항목 수 때문에 짧은 조회를 거부하지 않으며 미확인 목록은 필요한 페이지까지만 선택한다.

실제 파일을 열린 fd에 결박하고 최대 256KiB 단위로 전송한다. catalog 영상의 전송 중 hold는
순환 삭제와 원자적으로 조정한다. 새 파생 Event 파일은 유일한 완료 작업·검증된 ready output·현재 파일 결박을
확인한다. 영상 재생은 파일 시작부터이며 표시 시각을 파일 내 seek 위치로 사용하지 않는다.
아래 fallback 설명은 유지 중인 legacy 경로의 계약이다. 새 관리 녹화의 미완성 출력이 자동 fallback된다는 뜻은 아니다.
fallback은 내구 manifest와 실제 영상 파일을 검증하며
manifest JSON 자체를 영상으로 반환하지 않는다.
신규 녹화 연결의 fallback ID는 원본 stream/channel과 녹화 catalog의 source/channel을
함께 결속한다. 조회 시 manifest와 내구 catalog의 연결을 검증하므로 현재 활성 녹화
세션에 의존하지 않는다. 이 결속은 파일 서명이나 미디어 checksum을 뜻하지 않는다.
기존 legacy ID는 기존의 직접 identity 검사를 유지한다. 과거에 원본 ID와 녹화 채널 ID가
불일치한 legacy fallback은 자동 승격하지 않으며 재생 불가 상태를 유지한다.
화면 사용법은 [UI 가이드](ui-guide.md#녹화-조회와-재생-v410-s06)를 따른다.

상시녹화는 전역과 채널을 모두 명시적으로 켜야 시작합니다. source 자체가 disabled이면
채널 recording policy가 enabled여도 recorder를 만들지 않습니다.

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_RECORDING_ENABLED` | `0` | 전역 상시녹화 opt-in. `0`이면 새 녹화 미디어와 Recorder subscriber를 만들지 않음. 저장소 초기화·시작 복구는 별도 |
| `MEDIA_SERVER_RECORDING_STORAGE_ROOT` | `.media_server/recordings` | 세대별 내구 기록·SQLite 조회용 projection·미디어·복구 자료를 함께 관리하는 전용 root |
| `MEDIA_SERVER_RECORDING_DEFAULT_CHANNEL_QUOTA_BYTES` | `10737418240` | source policy에 값이 없을 때의 채널 기본 용량. 활성화 시 `0` 거부 |
| `MEDIA_SERVER_RECORDING_SEGMENT_DURATION_SECONDS` | `10` | 목표 segment 길이. 도달 즉시가 아니라 다음 video keyframe에서 분할 |
| `MEDIA_SERVER_RECORDING_DEFAULT_RETENTION_DAYS` | `7` | 기존 source policy와 새 등급별 최대 기간의 호환 기본값 |
| `MEDIA_SERVER_RECORDING_RESERVED_FREE_BYTES` | `1073741824` | 새 segment를 열기 전에 store 전체에 남겨야 하는 최소 여유 공간 |
| `MEDIA_SERVER_RECORDING_RETENTION_INTERVAL_MS` | `5000` | supervisor의 policy reconcile과 주기 보존 정리 간격 |
| `MEDIA_SERVER_RECORDING_OBSERVATION_INTERVAL_MS` | `1000` | 분석 대표 관측의 전역 저장 주기(ms), 양수. track 시작·종료·이벤트 관측은 주기와 무관하게 저장 대상으로 선정 |

분석 관측은 녹화와 분석이 함께 활성화된 채널에서 생성한다. 원본 frame 전체를 저장하는
방식이 아니라 객체의 시작·주기 관측·이벤트·종료 요약을 별도 `AnalysisObservationV2`로
저장한다. 현재 앱은 관측과 `RecordingConsumerReferenceV1`을 함께 저장해 분석 결과와 녹화를 연결한다.
이 설정은 전역 환경변수이며 source policy에 채널별 주기 필드를 추가하지 않는다.

참조에는 같은 분석 결과의 namespace·track·PTS, 원본의 source generation·순서·sample ordinal과
연결 품질을 보존한다. 확정된 녹화의 원본·파일 대응 근거와 대조하기 전에는 영상 위치를 추정하지 않는다.
연결이 모호하거나 근거가 없으면 미해결 상태와 사유를 유지하며, 다른 프레임의 최신 정보로 보충하지 않는다.
따라서 분석 기록이 존재한다고 재생 위치까지 확인된 것은 아니다. 별도의 SigLIP2 장면 검색은 한영 설명과 명시 조건을 사용한다. 자연어에서 시간·관계를 자동으로 추출하는 기능은 후속 범위다.

운영 source의 `recording` 객체는 다음 등급별 정책을 저장합니다.

```json
{
  "recording": {
    "enabled": false,
    "continuousMaxBytes": 10737418240,
    "continuousMaxAgeMs": 604800000,
    "eventMaxBytes": 10737418240,
    "eventMaxAgeMs": 604800000,
    "storagePath": "",
    "revision": 1
  }
}
```

`continuousMaxBytes`와 `eventMaxBytes`는 활성화 시 각각 `0`보다 커야 합니다.
`continuousMaxAgeMs`와 `eventMaxAgeMs`의 `0`은 기간 제한 없음입니다. 이전 버전에서 저장한
`quotaBytes`와 `retentionDays`는 읽을 때 상시/이벤트 양쪽 정책으로 이행하지만 새 저장에는
등급별 필드를 사용합니다. 기존 Ops form의 용량·보존 일수 입력은 상시녹화 값을 편집하고,
이미 별도 설정된 이벤트 값은 보존합니다. 이벤트 값을 독립 변경할 때는 source API의
등급별 필드를 사용합니다. viewer-safe client view에는 용량·기간·storage path를 내보내지
않습니다.

quota는 채널과 retention class별로 독립 적용합니다. 상시녹화 quota 정리는 이벤트
artifact를 선택하지 않고, 이벤트 quota 정리도 상시녹화를 대신 삭제하지 않습니다. 같은
등급의 현행 관리 녹화는 `(store_id, order_sequence, segment_id)`의 영속 순서로 finalized
segment를 선택합니다. UTC 역행을 이유로 생성 순서를 뒤집지 않습니다. 호환 자료가 함께 있으면
legacy 그룹을 먼저 처리하고 그 안에서만 `(end_utc_ms, segment_id)`를 사용하며,
두 그룹 사이의 실제 시간 순서를 주장하지 않습니다. 기간 제한은 UTC 대응과 불확실성의
보수적인 종료점이 확인된 자료에 적용하고, 시간이 미확인인 자료를 임의로 오래됐다고 삭제하지 않습니다.
pinned 또는
`hold_count > 0`인 항목은 자동 삭제 대상이 아닙니다. 새 segment는 예상 크기를
continuous quota에 먼저 반영하며, 동시에 여러 채널이 쓰는 용량은 in-flight reserve로
중복 사용하지 않습니다. 현재 앱의 기본 예상 segment 예약 하한은 64 MiB이며, 이전
실측 크기나 writer의 최소 요청이 더 크면 그 값을 사용합니다. 상시 quota가 이 예약보다
작으면 기존 파일을 삭제해도 새 녹화 admission은 차단됩니다. 실제 파일 크기만 보고
quota를 예약 하한 아래로 설정하지 마십시오. quota가 예약 크기와 같아도 보존 여유는
없습니다. 이 경우 녹화는 계속되지만 다음 segment 예약 시 방금 finalized된 파일까지
삭제되어 조회 가능한 상시 파일이 남지 않을 수 있습니다. 완료된 녹화도 보존하려면
다음 segment 예약과 보존할 완료 파일 용량을 함께 수용하도록 quota를 설정해야 합니다.
partial 파일의 실제 쓰기량은 물리 free에 이미 반영된 만큼
예약 잔량에서 차감해 이중 계산하지 않습니다. writer는 container overhead까지 예약하고
상한에 도달하면 segment를 닫아 다음 keyframe에서 새 epoch로 재개합니다. EOS 뒤 실제
파일이 예약보다 크면 catalog에 finalize하지 않고 파일을 제거한 뒤 실제 크기를 다음
예약의 high-water로 반영합니다. 이 정리는 최종화 복구 티켓 작성 전의 미완결 출력에
적용하며, 제거 실패 시 안전한 0 byte truncate를 시도합니다. 둘 다 실패하면 예약을
반환하지 않아 해당 채널을 fail-closed 상태로 둡니다. EOS·fsync·SHA·해당 녹화 계약 검증 후에는
원래 ID와 파일 정보를 담은 ready 티켓을 내구 기록하고 기존 파일을 덮어쓰지 않는
publish를 수행합니다. 티켓 기록 시도 이후 publish·catalog finalize·티켓 정리 중
실패하면 완결 미디어와 복구 정보를 보존하고 재시작까지 새 admission을 차단합니다.
이 경우 정상 영상을 삭제하거나 같은 프로세스에서 새 녹화로 덮어쓰지 않습니다.
writer는 출력 파일 open 전에 storage root
dirfd에 결박한 `openat(O_NOFOLLOW|O_EXCL)`로 `.cleanup-pending` 마커를 만들고 file과
parent directory까지 fsync합니다. 새 v2 마커는 UUID가 붙은 `.partial.<uuid>` leaf를
결박하며 writer는 해당 partial을 `O_EXCL`로 선점해 fd에 직접 씁니다. catalog finalize 또는
cleanup 뒤 마커 안전 제거와 directory fsync까지 성공해야 예약을 반환합니다. 프로세스
재시작 시 catalog는 추적 media와 ready 티켓에 결속된 완결 출력을 보존하고,
그 밖의 v2 마커가 정확히 지목한 단일-link 일반 partial만 root dirfd 경계 안에서
정리합니다. 앱은 recorder와 외부 ingress 시작 전에 삭제 대기·ready 복구·파생 작업 복구·
Finalized 파일 검사를 순서대로 수행합니다. 파생 복구가 차단되거나 활성 작업이 남으면 시작을 거부합니다.
기존 v1 마커는 제거하되 소유권 불명 final/partial은
삭제하지 않고 orphan 진단에 남기며, 형식·symlink·hardlink·I/O 안전 검사가 실패하면 catalog
open을 fail-closed합니다.
disk reserve가 부족하면 삭제 가능한
상시녹화를 먼저 정리하며, 그래도 공간을 확보할 수 없으면 그 채널 writer만
`storage-blocked`로 두고 live/VA 구독은 유지합니다. 공간이 회복되면 다음 video keyframe에서
새 stream epoch로 녹화를 재개하고 finalize/실패 시 예약을 반환합니다.

삭제 순서는 `deletion_requested` journal fsync → catalog `deletion_pending` → media unlink →
`deletion_completed`/tombstone journal fsync → catalog `deleted`입니다. journal 선행 기록이
실패하면 media를 지우지 않습니다. unlink가 실패하면 `deletion_pending`과 오류를 유지하고
회수 byte를 `0`으로 계산합니다. 완료된 삭제는 tombstone을 남기되 내부 media locator와
원본 파일은 제거합니다. unlink 성공 뒤 tombstone 기록이 실패한 pending은 다음
retention tick에서 채널별로 재시도합니다. catalog replay에서 경로 containment를 확인하고
실제 삭제는 recording root에서 연 dirfd와 하위 `O_NOFOLLOW` 디렉터리 fd에 결박한
`unlinkat`으로 수행하므로 검사 뒤 경로가 바뀌어도 root 밖 파일은 자동 삭제하지 않습니다.

녹화 root는 media source root와 같은 경로일 수 없고, 쓰기 불가·GStreamer 미포함 빌드는
fail-closed로 해당 recorder를 시작하지 않습니다. H.264는 MP4, VP8은 WebM으로 기록하며
final callback 전 nonce가 결박된 `.partial.<uuid>`만 사용합니다.

### 녹화 저장소와 시작 복구

현재 macOS/Linux의 관리 저장소 지원 빌드는 `recording-generation.json`이 지정하는 세대별
내구 기록을 기준으로 시작합니다. SQLite 하나나 영상 파일만으로 저장소를 복원할 수 없습니다.
앱의 저장소 열기와 시작 복구는 `MEDIA_SERVER_RECORDING_ENABLED=0`에서도 수행합니다.
녹화 off 또는 다른 HTTP/RTSP 포트만으로 저장소를 읽기 전용으로 만들 수 없습니다.
격리 실행은 시작 전에 운영 원본과 다른 `MEDIA_SERVER_RECORDING_STORAGE_ROOT`를 지정해야 합니다.

| 구성 | 역할 |
| --- | --- |
| `recording-generation.json` | 현재 store·세대·절단 순서와 구성 파일의 결속 정보 |
| `snapshot-<세대>.jsonl` | 해당 세대의 현재 상태 |
| `active-<세대>.jsonl` | 현재 세대에 추가하는 변경 기록 |
| `identity-<세대>.jsonl`, `evidence-<세대>-<번호>.jsonl` | manifest와 체인이 지정하는 identity·기존 이력·상세 증거. 세대 번호만 보고 삭제하지 않음 |
| `recording-generation-catalog.sqlite3` | 검증한 내구 기록으로 구성하는 조회용 projection |
| 미디어·관리 마커·복구 티켓과 receipt | 파일 실체, 소유권과 중단 후 복구 정보. 임시처럼 보인다는 이유로 직접 제거하지 않음 |

조회 상태의 `catalogMode`는 SQLite 사용 시 `generation-sqlite`, 사용하지 않거나 SQLite 파일을
열 수 없는 경우 `generation-jsonl`입니다. 읽기 전용 catalog에는 `-readonly`가 붙습니다.
SQLite를 연 뒤 발견한 검증·schema·transaction 오류까지 무조건 fallback하는 것은 아닙니다.
내구 파일·경로·ID·순서·hash 검증 실패는 정상 빈 저장소로 대체하지 않습니다.
지원 빌드는 관리 저장소 전환과 중단 복구를 시작 단계에서 처리하며, 미지원 빌드가 새 저장소를
구형 형식으로 읽거나 덮어쓰도록 허용하지 않습니다.

삭제된 영상은 최소 삭제 영수증과 identity를 남깁니다. 영상 삭제·RAM에서 상세 자료를 내리는 것·
내구 이력을 영구 삭제하는 것은 서로 다른 작업입니다. 필요한 원본/작업 참조와 복구 의무가 끝나기 전에
상세 증거를 임의 회수하지 않습니다. 백업 대상과 복구 한계는 [백업·복구 가이드](ops-backup-recovery.md#관리-녹화-자료의-보존과-복구-한계)를 봅니다.

아래는 **구형 저장 경로의 호환 계약**이며 현행 관리 저장소의 기본 파일명·모드가 아닙니다.
storage root 아래 `recording-mutations.jsonl`은 durable source-of-truth이고
`recording-catalog.sqlite3`은 재구축 가능한 projection입니다. SQLite 사용 빌드는
`catalogMode=sqlite-primary`, 미사용 빌드 또는 초기화 불가 환경은
`catalogMode=jsonl-fallback`으로 동작합니다. SQLite 손상 원본은 덮어쓰지 않고
`.corrupt-<timestamp>`로 격리합니다. catalog에 없는 final MP4/MPEG-TS/WebM은 정상/손상
orphan으로 구분하며 자동 보존 정리는 catalog의 finalized locator만 대상으로 합니다.
cleanup marker만으로 final 소유권을 추정하지 않습니다. 재시작 복구는 v2 마커의 final
basename과 정확한 UUID 규칙에 맞는 단일-link partial만 먼저 제거하고 마커를 제거합니다.
v1 마커만 제거하고, 소유권 불명 final/partial은 orphan 진단에 보존합니다.
실시간 mutation의 SQLite projection이 실패해도 이미 fsync된 journal과 in-memory 상태는
유지하고 즉시 `jsonl-fallback`으로 전환합니다. 다음 시작에서는 journal 전체로 SQLite를
다시 구성합니다.

### 이벤트 녹화 연결

전역 녹화가 활성화되면 EventStorage와 녹화 catalog 사이의 이벤트 bridge도 외부 RTSP/HTTP
ingress 시작 전에 등록됩니다. 이 bridge는 `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED`와 독립적으로
동작하므로 EventRecord JSONL 저장이 꺼져 있어도 VA 이벤트의 녹화 연결은 계속됩니다.

현재 앱은 이벤트의 원본 식별·분석 namespace·디코딩 구간 근거를 담은 참조를 저장합니다.
`MEDIA_SERVER_ANALYSIS_EVENT_PRE_EVENT_MS`와 `MEDIA_SERVER_ANALYSIS_EVENT_POST_EVENT_MS`로
확장한 요청을 실제 확정 파일과 대조하고, 확인된 부분만 파생 작업에 넣습니다. UTC 정확도와
파일 구간 충족 여부를 분리하므로 UTC가 미확인이라는 이유만으로 파일 구간을 잃거나,
그 반대로 파일이 있다고 정확한 UTC/완전 녹화를 주장하지 않습니다.

기본 파생 출력은 H.264/MP4 원본에서 video를 재인코딩하지 않는 fragmented MP4입니다.
원본 경계에 따라 한 요청에 출력이 여러 개일 수 있습니다. 상시녹화의 VP8/WebM 지원이
이 파생 경로의 VP8 지원이나 자동 frame-buffer fallback을 뜻하지는 않습니다.
`Intent`·`Ready`·`Committed`·`Complete`·`Failed`의 작업 상태와 요청의 `complete/partial`은
별개이며 실제 출력과 미충족 구간 근거로 판정합니다. 미확인 범위를 완전 녹화로 승격하지 않습니다.

기본 근거 대기는 segment 목표 길이 + post-event + 1초를 사용하되 최대 60초입니다.
동일 원본 식별과 유효한 분석 구간이 확인되고 원본 파일의 확정이 남은 경우에는 별도의
원본 대기 조건을 적용하며 최대 60초·121회 이내로 제한합니다. 재시도 간격은 500ms이고
매 시도마다 제한 시간을 새로 시작하지 않습니다. 종료 시 확인된 부분이 있으면 부분 결과를,
없으면 미확보 사유를 남기며 임의 영상으로 대체하지 않습니다.
대기 중 lease와 파생 중 원본 보호·이벤트 용량 예약을 적용하고 중단·복구 때도 해제 의무를 유지합니다.
이벤트 출력은 `eventMaxBytes/eventMaxAgeMs`와 store 여유 공간을 사용하며 상시 용량을 대신 쓰지 않습니다.

아래는 **기존 이벤트 link/fallback 자료를 위한 호환 경로**입니다. 현행 파생 작업의
기본 출력이나 자동 fallback 정책으로 해석하지 않습니다.
내부 media event는 `media-pts-ms`와 UTC/PTS anchor·stream epoch를 사용하고, 외부 event는
`utc-ms` 또는 유효한 anchor를 명시해야 합니다. 시간축이 불명확하면 임의 wall clock으로
연결하지 않고 별도 media PTS 범위의 `time-basis-ambiguous` pending으로 남깁니다. 같은
epoch의 finalized segment에서 실제 PTS↔UTC mapping을 하나로 결정할 수 있으면 이후 같은
link를 UTC 범위로 승격합니다.

이벤트 구간은 기존 `MEDIA_SERVER_ANALYSIS_EVENT_PRE_EVENT_MS`와
`MEDIA_SERVER_ANALYSIS_EVENT_POST_EVENT_MS`를 사용합니다. 겹치는 finalized continuous
segment가 같은 epoch/codec으로 전체 범위를 덮으면 별도 worker가 video 재인코딩 없이
Event 등급 MPEG-TS clip으로 remux합니다. 이 호환 경로의 입력 codec은 video-only
H.264/MP4이며,
VP8/WebM continuous source는 재생 불가능한 파생물을 만들지 않도록 fail-closed하고 기존
frame-buffer fallback을 사용합니다. 공백이나 불일치가 있으면 기존
`MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED` bounded frame-buffer 결과를 fallback으로
연결합니다. 이벤트 파생물은 source의 `eventMaxBytes/eventMaxAgeMs`와 store disk reserve를
사용하며 continuous quota를 대신 소비하거나 정리하지 않습니다. 파생 중 원본 segment는
process-lifetime hold로 자동 삭제에서 제외됩니다. 오래 걸리는 remux 구간에는 link admission
직렬화 lock을 유지하지 않으므로 다른 event의 선행 durable link 기록을 막지 않습니다.
source와 output은 `O_NOFOLLOW|O_EXCL` fd와 UUID v2 marker에 결박하고, 실제 packet
timestamp로 keyframe 확대 범위를 측정합니다. marker 제거 뒤에도 terminal resource-release
pending을 먼저 내구 기록하며 source/output hold와 Event reservation 해제가 모두 성공한
뒤에만 link를 `complete`로 승격합니다. 해제 실패는 pending으로 재시도합니다.
hold 해제와 complete 기록 사이에도 catalog는 terminal 미완료 link의 source/output 삭제
요청을 거부합니다. 복구 중 같은 이벤트가 확장되면 기존 derived ID와 복구 단계를 덮어쓰지
않고 `deferred_requested_range`에 UTC 합집합을 내구 기록해 자원 정리 뒤 처리합니다.
anchor 없는 후속 PTS는 기존 epoch의 segment map으로 변환하며, 아직 map이 없으면
`deferred_media_pts_range_ms`에 기존 UTC 요청과 분리해 저장합니다. 후행 segment를 찾으면
같은 link의 확장 범위로 재파생합니다. 복구할 finalized 파생물이 없을 때는 보류 요청을
먼저 소비하므로 실패·부분 완료 전이가 보류 필드 때문에 거부되지 않습니다.
frame-buffer fallback 갱신도 marker/terminal 복구 단계를 보존합니다.
EventRecord bounded queue에 넣기 전에 catalog link를 내구 기록하며, 파생 worker가 가득
차도 durable pending link는 버리지 않고 완료 슬롯이 생길
때 다시 흡수합니다. pending 단계의 frame-buffer fallback은 분석 buffer 만료 전에 증거를
확보하기 위한 provisional locator이며, derived Event clip이 완료되면 항상 우선합니다.

## EventStorage env

### EventRecord storage

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_ENABLED` | `0` | EventRecord file storage |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_PATH` | `.media_server.va_events.jsonl` | JSON Lines path |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_QUEUE` | `2048` | storage queue 상한 |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_FILE_BYTES` | `0` | active JSON Lines 파일 size rotation 기준. `0`이면 rotation 비활성 |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_ARCHIVES` | `0` | 보관할 rotated archive 파일 수 상한. `0`이면 파일 수 retention 비활성 |
| `MEDIA_SERVER_ANALYSIS_EVENT_STORAGE_MAX_TOTAL_BYTES` | `0` | rotated archive 전체 byte 상한. `0`이면 byte retention 비활성 |

EventRecord storage 정책:

| 항목 | 정책 |
| --- | --- |
| 저장 대상 | metadata JSON Lines만 저장 |
| schema 영향 | Event POST payload와 EventRecord 저장 schema 변경 없음 |
| 기본값 | append 동작 유지를 위해 rotation/retention 제한 비활성 |
| rotation | active 파일이 `MAX_FILE_BYTES`를 넘기기 전에 archive로 이동 |
| archive 이름 | `<active-stem>.<timestamp-ms>.<sequence><ext>` |
| retention | rotated archive만 oldest-first 삭제 |
| active file | retention 삭제 대상에서 제외 |
| records API | 1차 구현은 active file 중심 조회 |
| 상태 확인 | `/lab/analysis/event-storage/status` |

값 보정 규칙:

- `MAX_FILE_BYTES`, `MAX_ARCHIVES`, `MAX_TOTAL_BYTES`의 `0`은 해당 제한 비활성화입니다.
- `MAX_QUEUE`의 `0`은 유효하지 않으며 기본값 `2048`로 보정합니다.
- 음수, 숫자가 아닌 값, `size_t` 범위 초과 값은 warning log 후 기본값으로 보정합니다.
- storage path가 빈 문자열이면 `.media_server.va_events.jsonl`로 보정합니다.
- corrupt/partial line recovery scan에는 별도 env가 없습니다.
- status/records read path에서 손상 행을 line-by-line으로 skip/count 처리합니다.

EventRecord 구현 범위:

- file storage
- active/archive query/search UI
- rotation/retention/recovery 1차
- 비파괴 compaction snapshot 생성 API
- compacted snapshot 목록/다운로드/삭제
- `keepNewest` cleanup API

Snapshot/clip hook:

- 분석 raw frame rolling buffer를 사용합니다.
- snapshot media file을 생성합니다.
- 짧은 pre/post frame bundle manifest를 생성합니다.
- Lab EventRecord detail은 안전한 preview route로
  snapshot inline preview와 clip manifest/frame link를 표시합니다.

이 frame-buffer hook은 위의 관리 녹화와 별개이며 MP4 녹화 기능을 대신하지 않습니다.
상시·이벤트 녹화와 재생은 [Recording env](#recording-env)를 따릅니다.
현행 녹화를 완성형 VMS/NVR이나 무기한 보관 기능으로 확대 해석하지 않습니다.

### Snapshot / clip hook

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_HOOK_ENABLED` | `0` | snapshot hook |
| `MEDIA_SERVER_ANALYSIS_EVENT_SNAPSHOT_DIR` | `.media_server.va_snapshots` | snapshot media/manifest output dir |
| `MEDIA_SERVER_ANALYSIS_EVENT_CLIP_HOOK_ENABLED` | `0` | clip hook |
| `MEDIA_SERVER_ANALYSIS_EVENT_CLIP_DIR` | `.media_server.va_clips` | pre/post frame bundle output dir |
| `MEDIA_SERVER_ANALYSIS_EVENT_PRE_EVENT_MS` | `5000` | pre-event window |
| `MEDIA_SERVER_ANALYSIS_EVENT_POST_EVENT_MS` | `5000` | post-event window |
| `MEDIA_SERVER_ANALYSIS_EVENT_CLIP_BUFFER_MS` | `15000` | clip buffer limit |

Recorder 동작:

- snapshot hook은 이벤트 시점과 가장 가까운 분석 frame을 JPEG로 저장합니다.
  JPEG encoder를 사용할 수 없으면 RGB/BGR/Gray frame을 PPM/PGM evidence file로 저장합니다.
- clip hook은 같은 stream/channel rolling buffer에서 `PRE_EVENT_MS`부터 `POST_EVENT_MS`까지의 frame을 짧은 bundle directory와 `manifest.json`으로 저장합니다.
- frame buffer는 `CLIP_BUFFER_MS`와 내부 frame/stream 상한으로 제한됩니다. 장기 녹화, MP4 muxing, VMS/NVR retention은 이 hook의 범위가 아닙니다.

## WebRTC metadata env

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_WEBRTC_VA_METADATA_CHANNEL_ENABLED` | `0` | DataChannel 기본 활성화 |
| `MEDIA_SERVER_WEBRTC_VA_METADATA_CHANNEL_LABEL` | `va-metadata` | DataChannel label |
| `MEDIA_SERVER_WEBRTC_VA_METADATA_INTERVAL_MS` | `500` | metadata 전송 최소 간격 |
| `MEDIA_SERVER_WEBRTC_VA_METADATA_MAX_MESSAGE_BYTES` | `65536` | 메시지 크기 상한 |
| `MEDIA_SERVER_WEBRTC_VA_METADATA_MAX_BUFFERED_BYTES` | `262144` | buffered amount 상한 |

## Debug/Metrics env

### Overlay/debug/metrics

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_ANALYSIS_OVERLAY_WAIT_MS` | `180` | overlay result wait |
| `MEDIA_SERVER_ANALYSIS_OVERLAY_SYNC_TOLERANCE_MS` | `400` | PTS sync tolerance |
| `MEDIA_SERVER_ANALYSIS_OVERLAY_THICKNESS` | `3` | bbox 두께 |
| `MEDIA_SERVER_ANALYSIS_DEBUG_OVERLAY` | `0` | debug overlay 기본 활성화 |
| `MEDIA_SERVER_ANALYSIS_DEBUG_GROUND_POINT` | `0` | debug ground point 표시 |
| `MEDIA_SERVER_ANALYSIS_METRICS_LOG_INTERVAL_MS` | `30000` | VA metrics 주기 로그. `0`은 비활성 |

### 검증 script override

검증 script는 각자 `MEDIA_SERVER_VERIFY_*` 계열 override를 가집니다. 자주 쓰는 값:

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| `MEDIA_SERVER_VERIFY_HOST` | script default | 검증 client host override |
| `MEDIA_SERVER_VERIFY_*_HTTP_BASE` | script default | 특정 verify script의 HTTP base override |
| `MEDIA_SERVER_VERIFY_SOURCE_FILTER` | unset | codec matrix source filter |
| `MEDIA_SERVER_TEST_EXTERNAL_RTSP_URLS` | unset | 외부 RTSP hard gate 후보 |
| `MEDIA_SERVER_VERIFY_WEBRTC_EXTERNAL_TURN_SERVER` | unset | 외부 TURN 검증용 TURN URI |

세부 script별 override는 해당 `scripts/internal/verify_*.sh` 도움말과 소스 상단을 기준으로 확인합니다.

## YouTube experimental env

| 환경변수 | 기본값 | 설명 |
| --- | --- | --- |
| CMake `MEDIA_SERVER_ENABLE_YOUTUBE_SOURCE` | `OFF` | lab-only YouTube resolver/source worker 빌드 포함 여부. 기본 빌드에서는 YouTube 기능이 제외되며 runtime env를 켜도 동작하지 않음 |
| `MEDIA_SERVER_ENABLE_EXPERIMENTAL_YOUTUBE_SOURCE` | `0` | opt-in 빌드에서만 `source=youtube` 직접 표출 노출 |
| `MEDIA_SERVER_ENABLE_LAB_YOUTUBE_IMPORT` | build option 기준 | 이전 import API opt-in. 기본 빌드에서는 무시되며 제품 화면은 `/ops/sources`에서 관리 |
| `MEDIA_SERVER_YOUTUBE_RESOLVER_BIN` | `yt-dlp` | resolver binary |
| `MEDIA_SERVER_YOUTUBE_FORMAT` | resolver default | yt-dlp format |
| `MEDIA_SERVER_YOUTUBE_RESOLVE_TIMEOUT_MS` | code default | resolve timeout |
| `MEDIA_SERVER_YOUTUBE_RECONNECT_DELAY_MS` | code default | reconnect delay |


### Packet Admission 서비스 구성 경계

`AppConfig::packet_admission`은 기본 cap이 없는 비활성 programmatic 구성이다.
현재 운영 환경변수·배포 기본 cap·역할별 drop/backpressure 정책을 제공하지 않는다.
`global_capacity_bytes`를 명시한 구성은 하나의 서비스 Budget으로 payload와 연결된
Queue/GOP/priming deque block/map 요청 capacity를 합산한다. 0은 비활성이 아니라 양수
할당 거부다. SourceRegistry의 count 제한 및 Search/Recording 640MiB domain과 별개다.
StreamRegistry와 같은 SessionManager를 사용하는 WHIP adapter가 같은 구성을 전달한다.
실제 bootstrap의 비활성 상태를 배포 메모리 상한 검증으로 해석하지 않는다.

Budget은 SDK heap, 미연결 container, allocator metadata/padding, OS page/RSS를 포함하지
않으며 global cap만으로 source 공정성을 보장하지 않는다. 활성화에는 배포 토폴로지·
미디어/지연 envelope·cap·역할별 초과/복구 계약과 직접/실제 통합 검증이 필요하다.
등록 실패는 기존 실패 경로로 반환하고 lease/count/Worker를 회수한다. 기존 FanOut의
할당 실패 전파를 새로운 Client/Analysis drop 정책 또는 Recorder 손실 허용으로 채택하지 않는다.


VP01은 별도 검증 executable이 명시 C++ composition entry로만 활성화한다. 일반 CLI/운영 환경변수는 이를 선택하지 않는다. `PacketAdmissionOptions::ValidationProfile01()`은 cap33554432와 역할별 Failure 정책을 함께 고정한다. Admission 실패는 producer에서 상태만 게시하고 서비스 제어 loop에서 역할별 Stop/Join을 수행한다. Source 입력/cache 실패와 소비자 queue/callback 실패를 구분한다. 같은 Global Budget의 다른 독립 거절 가능성을 공정성 보장으로 바꾸지 않는다. 수동 복구는 기존 Budget State를 유지하며, Recorder의 실패 Owner 실제 반환 전 재개를 허용하지 않는다.
