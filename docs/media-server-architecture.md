# 서버 구조

대상 독자는 서버를 수정하거나 운영 경계를 확인하는 개발자입니다. 현재 서버의
미디어·분석·녹화 배치와 소유 관계를 설명하며, 실행 이력이나 향후 구현 계획과 구분합니다.
상세 설정·공개 연동 계약은 아래 분야 문서를 기준으로 합니다.

관련 문서:

- 사용 명령: [development-guide.md](./development-guide.md)
- 검증 기준: [stream-verification.md](./stream-verification.md)
- VA 상세: [video-analysis.md](./video-analysis.md)
- 녹화 설정·조회: [config-reference.md](./config-reference.md#녹화-저장소와-시작-복구)
- 공개 연동 계약: [live-event-metadata-contracts.md](./live-event-metadata-contracts.md)
- YouTube 실험 기능: [youtube-import.md](./youtube-import.md)

## 목차

| 섹션 | 내용 |
| --- | --- |
| [1. 목표](#1-목표) | 서버 목표와 제품 경계 |
| [2. 전체 연결 모델](#2-전체-연결-모델) | client/server/source 연결 |
| [3. 주요 컴포넌트](#3-주요-컴포넌트) | 핵심 class/module |
| [4. Source 종류](#4-source-종류) | file, RTSP, WHEP, WHIP, HTTP/HLS |
| [5. StreamKey / SharedStream / Fan-Out](#5-streamkey-sharedstream-fan-out) | stream key와 fan-out |
| [6. 동시성 모델](#6-동시성-모델) | thread와 async 경계 |
| [7. RTSP/WebRTC 요청 흐름](#7-rtspwebrtc-요청-흐름) | ingress 요청 흐름 |
| [8. VA Pipeline 배치](#8-va-pipeline-배치) | 분석 pipeline 위치 |
| [9. State 관리](#9-state-관리) | runtime state |
| [10. Cleanup 정책](#10-cleanup-정책) | cleanup과 제한 |
| [11. Metrics / Runtime Status](#11-metrics-runtime-status) | metrics와 status |
| [12. 확장 포인트](#12-확장-포인트) | 추가 개발 시 주의 |

## 1. 목표

- macOS/Linux에서 동작하는 C++17 기반 RTSP/WebRTC 미디어 중계 서버
- 동일 source에 여러 client가 붙어도 source pull은 1회만 유지하고 fan-out
- RTSP/WebRTC egress를 같은 stream/session 구조 위에서 제공
- VA 분석은 media relay를 막지 않는 선택 계층으로 배치
- 채널별 상시녹화와 분석 이벤트 녹화를 공유 source의 독립 구독자로 연결
- 다채널 환경에서 session, stream, analysis state가 무한 증가하지 않도록 제한과 cleanup 적용

## 2. 전체 연결 모델

```text
Client <-> RTSP/WebRTC <-> MediaServer <-> Source
```

Source는 다음 경로가 될 수 있습니다.

- file
- RTSP pull
- HTTP/HLS URI
- 외부 WHEP playback URL pull
- 내부 `/whip/publish` sourceId 소비

앞단 protocol과 뒷단 source protocol은 독립입니다.
`kind=webrtc`는 내부 WHIP publish sourceId,
`kind=whep`은 외부 WHEP endpoint URL입니다.

```text
RTSP Client
    |
    v
RTSP Adapter
    |
    v
SessionManager
    |
    v
StreamRegistry -- StreamKey dedup
    |
    v
SharedStream <---- SourceWorker <---- File / RTSP / HTTP-HLS / WHEP / WHIP-published sourceId
    |
    +----> RTSP Egress
    |
    +----> WebRTC Egress
    |
    +----> optional Analysis Tap
    |
    +----> optional Recorder -> 확정 세그먼트 / 관리 저장소
```

## 3. 주요 컴포넌트

| 컴포넌트 | 역할 |
| --- | --- |
| Ingress/Egress Adapter | RTSP 요청, WebRTC HTTP signaling/WHEP/WHIP 요청을 내부 request로 변환 |
| SessionManager | session 생성/종료, ResourceGuard 확인, SharedStream 구독 연결, analysis tap 생성 |
| StreamRegistry | StreamKey 기준 SharedStream dedup 저장소 |
| SharedStream | SourceWorker에서 받은 packet을 여러 client/analysis subscriber에 fan-out |
| SourceWorker | file, RTSP pull, HTTP/HLS URI, 외부 WHEP playback URL, 내부 WHIP-published sourceId를 읽어 SharedStream에 공급 |
| RTSP Egress | SharedStream packet을 RTSP route별 output으로 변환 |
| WebRTC Egress | SharedStream packet을 WebRTC signaling/WHEP client로 전송 |
| Analysis Tap | SharedStream을 구독해 VA decode/inference/overlay/event 처리를 수행 |
| RecordingSupervisor / RecordingSessionService | 전역·채널 opt-in을 확인하고 독립 녹화 구독자와 writer 수명을 관리 |
| RecordingRuntimeStorage / RecordingCatalog | 관리 원장·카탈로그의 저장, 조회, 시작 복구를 연결 |
| RetentionCoordinator | 상시/이벤트 보존 한도와 여유 공간, 쓰기 예약·pin/hold·삭제 상태를 관리 |
| CatalogEventRecordingBridge / DerivedJobService | 같은 분석 입력의 증거로 이벤트를 원본 세그먼트와 연결하고 파생 영상 작업을 관리 |
| RecordingReadService | 권한이 확인된 채널의 타임라인과 보호된 파일 재생을 제공 |

### HTTP Auth / Principal

운영 사이트와 클라이언트 사이트는 네트워크 위치가 아니라
HTTP principal의 role/scope로 구분합니다.
현재 구현은 token auth와 account login/session을 함께 제공합니다.

요청 인증 흐름:

```text
HTTP request
  -> Authorization: Bearer <token> 또는 개발용 ?token=<token> 또는 session cookie
  -> Principal{username, role, scopes, displayName, authMode, isAuthenticated, passwordChangeRequired}
  -> route별 RequireRole / RequireScope guard
```

`MEDIA_SERVER_AUTH_MODE=auto`가 제품 기본 모드입니다.

Auth mode:

- `auto`: users file이 없거나 admin passwordHash가 없으면 setup required 상태로 보고
  `/setup`에서 최초 admin 비밀번호를 설정합니다.
  setup 완료 후에는 session login을 요구합니다.
- `off`: 기존 개발/검증 호환을 위해 dev admin principal을 반환합니다.
- `token`: admin/operator/viewer/integrator env token을
  `/auth/whoami`에서 principal로 확인합니다. `GET /auth/session`도 같은 인증 판정을 따릅니다.
- `session`: users file의 `passwordHash`를 libsodium password hashing으로 검증한 뒤
  HttpOnly/SameSite=Lax cookie session을 발급합니다.

검색·녹화는 `GET /auth/session`으로 로그인 상태와 계정·역할을 대조합니다.
이 경로와 [자동 사진 권한 재확인](config-reference.md#http-auth)은 유휴 시간을 갱신하지 않습니다.

Password policy/lockout/session hardening은 HTTP auth/users file에만 적용됩니다.
media pipeline, WebRTC DataChannel schema, SSE/WS metadata schema,
Event POST payload는 변경하지 않습니다.

Auth on 상태에서 직접 media 생성 endpoint인
`POST /webrtc/session`, `POST /whep`, `POST /whip/publish`는
generic source locator를 받는 개발/Lab/운영자 표면으로 취급합니다.
따라서 admin/operator `ops:read` 또는 `lab:read` scope가 필요합니다.

Viewer/client 제품 흐름은 source locator를 받지 않는
`/client/api/views/{viewId}/webrtc/session` wrapper와
같은 prefix의 answer/ICE/delete wrapper만 사용합니다.
이 wrapper는 PublishedView scope, source override 금지,
`va-rule` source 일치 검증을 적용하고
내부 generic session id/session token을 숨깁니다.

내장 HTTP server는 전역 `Access-Control-Allow-Origin: *`를 사용하지 않습니다.

- `Origin`이 없는 일반 curl/server-to-server 요청에는 CORS 헤더를 붙이지 않습니다.
- `Origin`이 있으면 `Host`와 같은 origin인 경우에만 해당 origin을 반사합니다.
- 다른 origin의 실제 요청과 preflight는 route handler 전에 `403`으로 닫습니다.
- SSE/WS metadata stream handshake도 같은 origin 정책을 따릅니다.

Auth 구성요소:

- `UserRegistry`:
  `.media_server.users.json`에 user, invite, access request를 저장하고
  password hash/history, lockout, audit field를 관리합니다.
- `SessionStore`:
  random session id, expiry, idle timeout, role/scope snapshot을 메모리에 보관합니다.
  login/password change/logout/disable/reset에서 session을 회전 또는 폐기합니다.
- `Principal`: request마다 Bearer/query token 또는 session cookie에서 생성되며 role, scope, displayName, authMode, authentication 상태를 포함합니다.
- `AuthGuard`:
  `RequireRole`, `RequireScope`, `IsAdmin`, `IsOperator`, `IsViewer`,
  `IsIntegrator` helper를 제공합니다.
  browser route는 login/forbidden page,
  API route는 JSON `401`/`403`을 반환합니다.

클라이언트 계정의 1차 정책은 admin 수동 생성/승인입니다.
자가 가입은 자동 승인하지 않습니다.
`/client/request-access`와 `POST /client/api/access-requests`는
`pending` request만 users file에 저장합니다.
`/ops/users`는 사용자 목록과 별도로 접근 요청 table을 표시해
admin이 pending request를 승인/거절하게 합니다.

Public access request API 제한:

- 4KiB body 상한
- 5회/5분 peer rate limit
- field 길이/제어문자/viewId 형식 검증
- 기존 user와 pending username/contact 중복 차단
- pending 100건 상한

Admin approve는 password setup invite만 발급합니다.
Invite가 수락되기 전까지 request는 user/password/session/view scope를 만들지 않습니다.

Users file 저장 규칙:

- `users`, `invites`, `accessRequests` top-level 배열을 보관합니다.
- `users[].passwordHash`, `passwordHistory`, `tokenHash`,
  `invites[].tokenHash`는 safe hash만 저장합니다.
- hash/token 필드는 API/UI 응답에 노출하지 않습니다.
- Invite token은 password setup 전용입니다.
- Invite token 원문은 발급 응답에서 한 번만 표시합니다.
- `/ops/api/invites`와 access-request approve는 invite의 role/scope snapshot만 저장합니다.
- 기존 enabled user를 즉시 변경하지 않습니다.
- `/invite/setup`에서 비밀번호를 설정하면 user role/scope/password를 갱신합니다.
- invite token hash와 기존 session은 그 시점에 폐기합니다.
- User-only mutation도 전체 auth store를 다시 읽어
  `invites`와 `accessRequests`를 보존한 뒤 저장합니다.
- 기존 store를 읽을 수 없거나 record가 유효하지 않으면 저장을 중단합니다.
- 저장 시에는 임시 파일을 owner-only mode `0600`으로 만들고
  write/fsync/rename 후 parent directory를 fsync합니다.
- 기존 auth store를 읽을 때도 owner-only mode로 보정합니다.

기본 역할:

- `admin`: 모든 기능
- `operator`: 운영 콘솔, `source:write` 기반 채널/PublishedView 관리, `rule:write` 기반 rule/scenario 관리, runtime dashboard, event 조회
- `viewer`: 할당된 live view, 제한된 dashboard, 최근 event 요약
- `integrator`: UI shell 없이 허용된 client metadata/event API 접근

Viewer 계정은 view scope만 갖습니다.

- `view:read:{viewId}`
- `dashboard:read:{viewId}`
- `event:read:{viewId}`
- `metadata:read:{viewId}`

Integrator 계정은 `event:read:{viewId}`와 `metadata:read:{viewId}`만 갖습니다.
접근 API는 `/client/api/views/{viewId}/events`와
`/client/api/views/{viewId}/metadata`입니다.
PublishedView가 비어 있거나 아직 계정 UI와 직접 연결되지 않은 환경에서는
문자열 기반 view scope assignment를 사용할 수 있습니다.
viewer/integrator에는 debug/lab/ops/source/rule 관리 scope를 부여하지 않습니다.

### SourceRegistry / PublishedView

운영자가 등록하는 실제 source와 클라이언트가 접근하는 공개 view를 분리합니다.
SourceRegistry는 source 원본 설정을 보관합니다.
PublishedView는 client scope에 노출할 live view 정책만 보관합니다.

```text
Operator
  -> /ops/api/sources
  -> SourceRegistry{sourceId, kind, canonicalSourceKey, file/rtspUrl/webrtcSourceId/whepUrl/httpUrl}
  -> /ops/api/views
  -> PublishedView{viewId, sourceId, defaultRuleId, allowedRuleIds, clientGroups}

Viewer
  -> Principal scope view:read:{viewId}
  -> /client/api/views
  -> PublishedView public fields only
```

ONVIF origin metadata는 현재 저장 schema에 포함하지 않습니다.
[ONVIF Live Source Support](./onvif-live-source-support.md) 기준으로
ONVIF는 다른 live source와 같은 SourceRegistry/PublishedView 저장 흐름을 쓰며,
별도 schema review 후 optional source metadata로만 검토합니다.
client/viewer API에는 ONVIF endpoint, stream URI, credential reference 같은
원본 locator나 secret 추적 정보를 노출하지 않습니다.

SourceRegistry 저장:

- SourceRegistry 기본 저장소: `.media_server.sources.json`
- PublishedView 기본 저장소: `.media_server.views.json`
- `canonicalSourceKey`는 file token, RTSP/HTTP/WHEP URL,
  WHIP publish sourceId를 정규화해 중복 등록을 막는 내부 운영 키입니다.
- RTSP/HTTP/WHEP URL query 순서 차이는 같은 source로 취급합니다.
- Registry 저장은 임시 파일 write/fsync/rename 후 parent directory fsync로 반영합니다.
- 기존 registry file에 invalid source/view record, 중복 id/canonical key,
  존재하지 않는 `sourceId` 참조가 있으면 load/write API가 실패합니다.
- 오류가 있어도 기본 seed나 mutation으로 덮어쓰지 않습니다.
- 현재 `kind=webrtc`는 `/whip/publish`로 등록된 내부 sourceId 소비 경로입니다.
- 외부 WebRTC/WHEP playback URL은 `kind=whep`과 `whepUrl`로 분리합니다.

Client API:

- `view:read:{viewId}` scope가 있는 view만 목록에 반환합니다.
- View별 dashboard/events/metadata API는 각각
  `dashboard:read:{viewId}`, `event:read:{viewId}`, `metadata:read:{viewId}`를 요구합니다.
- `file`, `rtspUrl`, `httpUrl`, `webrtcSourceId`, `whepUrl`,
  `canonicalSourceKey` 같은 원본 locator는 반환하지 않습니다.
- PublishedView의 `maxTiles`는 Client Live UI 배정과
  `/client/api/views/{viewId}/webrtc/session` wrapper의
  같은 principal+view 동시 session 상한으로 적용합니다.
- PublishedView의 `defaultRuleId`와 `allowedRuleIds`는 기존 `vaRule` ID를 참조합니다.
- Client Live에서 `va-rule` mode를 실행할 때는
  해당 rule의 저장 source가 PublishedView source와 일치해야 합니다.
- 기존 `vaRule` 저장 구조와 `vaRule=<id>` 호출 방식은 그대로 유지합니다.

### Ops / Client UI shell and Lab APIs

HTTP UI는 같은 미디어/API 기능 위에 role별 shell을 얹는 구조입니다.
Shell 통합은 browser route와 화면 구성만 다룹니다.
media pipeline, Event POST payload, WebRTC DataChannel schema,
SSE/WS metadata schema, scenario 판단 로직은 변경하지 않습니다.
`webrtc_http_server.cpp`는 여전히 HTTP route dispatch와 media/auth glue를 많이 보유합니다.
제품 shell의 route별 브라우저 스크립트는 `product_ui_page_scripts.*`로 분리해
Ops/Client 화면 동작을 media signaling 구현과 물리적으로 섞지 않습니다.

- `/ops`:
  admin/operator용 운영 콘솔입니다.
  공통 header/nav 아래에서 홈, 대시보드, 채널, 룰, 사용자(admin),
  클라이언트 미리보기를 렌더링합니다.
  `/ops/home`은 운영 홈 요약입니다.
  `/ops/dashboard`는 `/ops/api/runtime/status` 기반 운영 카드와
  source lifecycle/stale/reconnect/auth-config 문제 원인 패널을 표시합니다.
  다음 조치 버튼은 source 재검증, registry diff, Event/evidence 진단,
  auth/config 확인, log correlation 필터를 실행합니다.
  `/ops/rules`는 채널 분석 설정, 이벤트 템플릿, 분석 프로파일을
  제품 컴포넌트로 표시합니다.
  `/ops/events`는 primary nav에서 숨긴 직접/진단 route로 보존하며
  독립 제품 탭으로 취급하지 않습니다.
  내부 진단 JSON은 제품 화면에 직접 노출하지 않고 API/검증 명령에서 확인합니다.
- `/client`:
  viewer/client 포털입니다.
  `/client/live`는 PublishedView 기반 source tree와 live workspace입니다.
  viewer는 기본 최대 4 tile, Ops preview는 최대 9 tile을 사용하며,
  tile별 시작/재연결/연결 해제, source 재배정, 정보 overlay,
  dock 좌/우 전환과 workspace layout 저장/복원을 제공합니다.
  `/client/dashboard`는 scoped summary와 sanitized event summary를 표시합니다.
  Client Events tab은 primary nav에서 제거했습니다.
  client shell과 client API는 source 원본 locator, Developer URL,
  내부 진단 JSON, internal session/tap id, rule/profile editor를 노출하지 않습니다.
  Integrator는 이 shell에 진입하지 않고 scoped client API만 사용합니다.
- `/lab/analysis/*`:
  개발/검증 API입니다.
  Runtime/metadata/event storage API만 권한 gate 뒤에 유지합니다.
  운영 화면은 개발/검증 editor를 embed하지 않고,
  채널/룰 상태를 Ops 전용 API와 제품 컴포넌트로 표시합니다.

### Source+Profile analysis reuse

분석 tap은 source identity와 analysis profile을 합친 reuse key로 공유합니다.
같은 source에서 다음 설정이 같으면 같은 `analysis-tap-*`를 재사용합니다.

- detector model
- label path
- FPS
- input size
- sampling
- YOLO preprocessing
- detection/tracking 설정
- tracker association config
- debug-state 설정

재사용 대상:

- WebRTC overlay viewer
- metadata viewer
- SSE/WS side-channel
- Runtime Dashboard

Overlay 표시 옵션, route, client id, 단일 `vaRule` 선택은 reuse key에 넣지 않습니다.
UI 표시 차이만으로 YOLO/ONNX inference를 중복 실행하지 않습니다.

각 attach는 logical refcount만 올립니다.
마지막 detach에서만 SharedStream analysis subscriber와 detector worker를 해제합니다.
Runtime status의 `analysisMatching.activeTaps[]`는
`reuseKey`, `refCount`, `reuseAttachCount`, `lastUsedAgeMs`를 노출합니다.
`reuseGroups[]`는 source/profile 기준 공유 상태를 요약합니다.
Debug counter는 `analysisTapCreatedCount`, `analysisTapReusedCount`,
`analysisTapRejectedCount`, `analysisTapRefCount`, `analysisTapReuseKey`를 제공합니다.

`/lab/runtime/status`와 `/ops/api/runtime/status`는 `sourceLifecycle` 요약도 제공합니다.
`idle=true`는 다음 값이 모두 0이라는 뜻입니다.

- HTTP/WebRTC egress session
- WHIP publish session/source
- ResourceGuard session/stream
- StreamRegistry stream
- analysis tap
- SSE/WS metadata client

짧은 smoke는 WebRTC session 생성 후 `idle=false`,
session DELETE 후 `idle=true` 복귀를 확인합니다.
RTSP/WHEP/WHIP 외부 네트워크 장기 안정성은 별도 longrun harness에서 다룹니다.

현재 live source health 표시는
[Live Source Health](./live-source-health.md)의 상태 모델을 기준으로 설계합니다.
`/ops/sources`와 `/ops/dashboard`는 source reachability, last frame age,
reconnect, stale/offline reason을 operator용으로 표시하고,
client dashboard는 같은 상태 의미를 sanitized summary로만 노출합니다.

동일 source에서 동시에 만들 수 있는 서로 다른 profile/tap 수는
`MEDIA_SERVER_ANALYSIS_MAX_ACTIVE_PROFILES_PER_SOURCE`,
`MEDIA_SERVER_ANALYSIS_MAX_ACTIVE_TAPS_PER_SOURCE`로 제한할 수 있습니다.
기본값은 각각 `8`이며 `0`은 제한 비활성입니다.
여러 `vaRule`이 같은 source/profile tap을 공유하면
tap context의 rule id 목록에 병합됩니다.
저장된 rule/scenario evaluation은 같은 분석 결과 위에서 fanout됩니다.

### 녹화·분석·재생 연결

녹화는 live 시청 session과 독립된 `SharedStream` 구독자입니다.
전역 녹화 설정, source 활성 상태, 채널의 녹화 설정을 모두 만족하면
`RecordingSupervisor`가 recorder를 유지합니다. 따라서 시청자가 없어도 녹화할 수 있습니다.
`RecordingSessionService`는 descriptor와 첫 keyframe을 확인한 뒤 writer를 시작합니다.

```text
SharedStream -> Recorder -> GStreamerSegmentWriter -> 확정 원본 세그먼트
                    |                                       |
                    +---------- 관리 원장 / Catalog <--------+
                                      ^
같은 입력의 분석 결과 -> 원본 식별·시간 대응 증거 -> 이벤트 참조
                                      |
                            파생 영상 작업 -> 확정 이벤트 영상
                                      |
Ops 권한·채널 scope -> RecordingReadService -> 타임라인 / 보호된 파일 전송
```

상시녹화는 H.264/MP4와 VP8/WebM 영상 세그먼트를 사용합니다. 현재 이벤트 파생 경로는
H.264/MP4 원본에서 video-only fragmented MP4를 생성합니다. 원본 확정을 제한 시간 동안
기다리되 확보한 구간만 결과로 남기며, 작업 종료 상태와 `complete`/`partial`은 별개입니다.
짧은 분석 프레임을 보관하는 기존 Snapshot/Clip hook과 관리 녹화는 서로 다른 기능입니다.

서버 조립은 `src/application/media_server_application.cpp`가 담당합니다.
저장소 열기와 시작 복구를 마친 뒤 분석 observer·이벤트 bridge를 연결하고 녹화 생산자를 시작합니다.
시작 복구에는 삭제 대기, 원자 확정 대기, 파생 작업 정합, 확정 파일 검사가 포함됩니다.
녹화 설정이 꺼져 있어도 저장소 열기·시작 복구는 수행하므로, 시험 실행은 별도 저장 root를 사용해야 합니다.
파일 형식과 이관 한계는 [저장소 설명](./config-reference.md#녹화-저장소와-시작-복구)과
[백업·복구 안내](./ops-backup-recovery.md#관리-녹화-자료의-보존과-복구-한계)를 봅니다.

시간과 참조는 다음 경계를 유지합니다.

- 파일 식별·영속 순서, 원본 미디어 시간, UTC 대응은 별개입니다. PTS를 날짜로 취급하거나
  시각 역행을 값 덮어쓰기로 감추지 않으며, UTC를 확정할 수 없는 자료는 미확인으로 남깁니다.
- 분석 관측·이벤트에는 같은 입력의 식별 정보와 대응 증거를 전달합니다. overlay 표시의
  최근 결과 fallback을 녹화 연결에 적용하지 않습니다. 증거가 없거나 모순되면 연결을 확정하지 않습니다.
- 이벤트 우선 표시는 입증된 중첩 구간에만 적용합니다. 부분 결과가 있다는 이유로 상시녹화 전체를
  가리지 않으며, 파일 재생 가능성과 브라우저의 실제 디코딩 성공도 구분합니다.
- 보존은 상시/이벤트 한도를 분리하고 영속 순서와 보호 상태를 확인합니다. pin/hold·진행 중 참조·
  재생 보호를 무시해 용량을 확보하지 않으며, 확보할 수 없으면 쓰기 상태에 반영합니다.

설정에서 저장 확인·타임라인·재생으로 이어지는 사용법은 [UI 가이드](./ui-guide.md#녹화-조회와-재생-v410-s06),
HTTP 응답·권한은 [녹화 API](./config-reference.md#녹화-조회재생-api-v410-s06)를 봅니다.
관측 자료의 구조화 검색과 영상 픽셀의 유사도 검색은 별도 경로입니다.

### 로컬 영상 유사도 검색 (v4.3.0 개발)

`VisualSearchApplicationService`는 기본 off인 로컬 SigLIP2와 색인 worker를 소유합니다.
확정된 V2 H.264/MP4 file evidence에서 `RecordingVisualSource`가 주기 sample을 선택하고,
기존 재생 보호 FD와 `SourceSeek`로 검증한 파일 표시 시각을 `DecodeVisualFrame`에 전달합니다.
디코딩·전처리·추론은 별도 작업에서 실행하며 공유 source callback을 막지 않습니다.

```text
Catalog의 확정 원본 -> 현재 hash/sample 증명 -> 보호 FD의 RGB -> SigLIP2 image
                                                              |
                                                 완성 벡터 게시본 + 파생 cache
                                                              |
Ops 역할/채널 scope -> SigLIP2 text -> exact top-k + 현재 원본 재검증 -> 선택 재생
```

불변 게시본은 이전/신규 두 세대로 제한하고 worker·추론은 각각 한 개입니다. 반복 작업은
한 요청으로 합치며 실패에서 부분 색인을 게시하지 않습니다. cache는 전용 directory의
writer 잠금·고정 pending 한 개·fsync/rename으로 저장하며 중단 후 형식이 확인된 pending만
회수합니다. 원본 저장·보존 정책의 권위가 아니고 기존 원장·미디어를 수정하지 않습니다.

현재 등록 채널은 수집이 꺼져도 과거 녹화를 검색할 수 있습니다. 검색/선택 재생마다 현재
scope와 원본을 검사하고, Client/viewer에는 기능·벡터·경로를 노출하지 않습니다.
새 이벤트 snapshot manifest는 실제 선택 frame의 원본 후보와 RGB/JPEG 해시를 내부 저장합니다.
현재 유일 원본의 보호 FD decode RGB가 선택 frame과 일치해야 JPEG 임베딩을 허용합니다.
manifest 전체 해시가 cache identity에 포함되고, 조회·선택 시 현재 이벤트와 JPEG/원본도 확인합니다.
기존 무증명 snapshot은 제외합니다. 유사도는 사건·동일 인물의 증거가 아닙니다.
지원 한도와 API는 [설정 참조](config-reference.md#영상-유사도-검색-api-v430-개발),
개발/미실행 상태는 [개발 기록](history/README.md#v430-개발과-로컬-검증)을 따릅니다.

## 4. Source 종류

| Source | 요청 예 | 상태 |
| --- | --- | --- |
| file | `?file=sample_h264.mp4` | 기본 경로 |
| RTSP pull | `?url=rtsp%3A%2F%2Fcamera%2Flive` | 기본 경로 |
| WHEP pull | `?source=whep&url={encodedWhepEndpoint}` | 외부 WHEP playback endpoint를 서버가 pull해 SharedStream으로 fan-out |
| WebRTC publish source | `?source=webrtc&url={sourceId}` | `/whip/publish`로 등록된 내부 sourceId 소비 |
| HTTP/HLS URI | `?source=http&url={encodedUrl}` | 로컬 HTTP MP4 기본 검증, HLS/외부 URI는 선택 검증 |
| YouTube experimental | `source=youtube` | lab-only 실험 기능. 기본 빌드에서는 제외되며 상세는 [youtube-import.md](./youtube-import.md) |

`file` token은 기본적으로 `video` root 아래에서 해석합니다.
외부 URL과 시스템 경로 사용 정책은 [config-reference.md](./config-reference.md)를 봅니다.

## 5. StreamKey / SharedStream / Fan-Out

`StreamKey`는 동일 source 요청을 판별하는 정규화 key입니다.

예:

- 같은 file token은 같은 SharedStream을 재사용
- 같은 RTSP URL은 query 순서 차이가 있어도 canonical key로 묶음
- `vaRule=<id>`는 저장된 source mapping을 먼저 적용한 뒤 stream key를 만듦

`SharedStream`은 source worker와 subscriber 사이의 공통 packet hub입니다.

특징:

- source reader는 source별 1개
- client subscriber와 analysis subscriber를 분리
- 각 subscriber는 bounded queue와 worker를 가짐
- 느린 subscriber는 자신의 queue에서 drop-oldest 처리
- one client 장애가 source loop나 다른 client를 중단시키지 않음
- source 제거 판단은 relay client뿐 아니라 analysis tap까지 포함한 total subscriber count를 사용

## 6. 동시성 모델

```text
SourceWorker thread
    -> SharedStream::FanOut(packet)
       -> subscriber queue A -> RTSP writer
       -> subscriber queue B -> WebRTC writer
       -> subscriber queue C -> AnalysisManager
       -> subscriber queue D -> RecordingSessionService / SegmentWriter
```

동시성 원칙:

- StreamRegistry acquire/release 임계구역은 짧게 유지
- SharedStream subscriber map 변경은 lock으로 보호
- packet payload는 immutable처럼 취급
- subscriber backpressure는 subscriber별 queue에서 격리
- VA queue overflow는 오래된 frame을 버려 media forwarding에 backpressure를 전파하지 않음
- event storage, event POST, appearance/Re-ID hook은 bounded queue 또는 opt-in worker로 분리

## 7. RTSP/WebRTC 요청 흐름

RTSP consume:

```text
RTSP DESCRIBE/SETUP/PLAY
  -> RTSP Adapter
  -> request parser
  -> SourceSpec + StreamKey
  -> SessionManager.CreateSession
  -> StreamRegistry.Acquire
  -> SharedStream subscriber 추가
  -> RTSP egress pipeline
```

WebRTC consume:

```text
POST /webrtc/session or /whep
  -> WebRTC HTTP Server
  -> request parser
  -> SourceSpec + StreamKey
  -> SessionManager.CreateSession
  -> StreamRegistry.Acquire
  -> SharedStream subscriber 추가
  -> WebRTC offer/answer + ICE
```

직접 consume endpoint 권한:

- Auth on에서는 admin/operator `ops:read` 또는 `lab:read`가 필요합니다.
- 생성된 HTTP signaling session id는 난수 token을 포함합니다.
- answer/ICE/delete 후속 route는 생성 principal 또는
  session별 `X-Session-Capability`와 일치해야 합니다.

Client viewer 흐름:

- PublishedView wrapper를 통해서만 WebRTC session을 생성합니다.
- 후속 signaling은
  `/client/api/views/{viewId}/webrtc/session/{clientSessionId}` 아래에서 처리합니다.
- 같은 principal+view의 활성 client session이 PublishedView `maxTiles`에 도달하면
  추가 생성을 `409`로 거부합니다.
- Client Live의 browser `RTCPeerConnection`은 `/webrtc/config`의
  `peerConnectionConfig`를 사용합니다.
- STUN/TURN과 `iceTransportPolicy=relay` 설정도 제품 client에 적용됩니다.

내장 HTTP server는 parser 단계에서 다음 제한을 적용합니다.

- header 64KiB
- body 2MiB
- `Content-Length` 숫자 형식
- unsupported transfer encoding 차단
- read/write timeout
- 동시 active connection 상한

초과 요청은 `400`/`408`/`413`/`431`/`503`으로 연결을 닫습니다.

WebRTC publish:

```text
POST /whip/publish?sourceId=...
  -> WebRTC source session
  -> WebRTC source registry
  -> source=webrtc&url={sourceId}
  -> SharedStream consumer path
```

WHIP publish도 sourceId를 등록하는 generic media endpoint이므로 auth on에서 같은 privileged media guard를 통과해야 합니다.

대표 endpoint와 실행 명령은 [development-guide.md](./development-guide.md)에 둡니다.

## 8. VA Pipeline 배치

VA는 SharedStream의 optional subscriber입니다. 분석이 켜져도 source 수집과 egress writer가 분석 worker에 직접 묶이지 않게 합니다.

```text
SharedStream packet
  -> Analysis Tap
  -> Raw Video Decoder
  -> frame sampling / bounded queue
  -> YOLO/ONNX Detection
  -> Direction-Based Tracker
  -> TrackedObjectMetadata adapter
  -> TrackStateManager
  -> SceneContextBuilder
  -> RuleEventEngine
  -> ScenarioEngine
  -> EventManager
  -> VaRuntimeMetadataBuilder
  -> Overlay / Runtime Metadata / Event POST / EventRecord / WebRTC DataChannel / SSE-WS Side-Channel
```

RTSP/WebRTC overlay는 egress raw video 구간에서 가까운 PTS의 analysis result를 합성합니다. PTS 매칭 실패 시 최신 result로 fallback합니다.

`VaRuntimeMetadataBuilder`는 viewer/dashboard/side-channel이 공유할
내부 runtime metadata frame을 만듭니다.
WebRTC DataChannel은 이 frame을 기존
`media-server.webrtc.va-metadata.v1` schema로 투영해 외부 호환성을 유지합니다.
dashboard와 SSE/WS side-channel은
`media-server.va.runtime-metadata.v1` 내부 schema를 사용합니다.
Event POST, WebRTC DataChannel, SSE, WebSocket의 live contract 경계는
[Live Event and Metadata Contracts](./live-event-metadata-contracts.md)에
분리해 관리합니다.

Metadata 출력 정책:

- WebRTC browser viewer: video/audio stream과 별도로 `vaMetadata=1` DataChannel을 열고, Lab client-side canvas overlay가 metadata를 표시합니다.
- RTSP 일반 viewer: DataChannel이 없으므로 server-side overlay가 기본 표시 방식입니다.
- Custom RTSP client:
  RTSP raw stream과 SSE/WS metadata side-channel을 별도로 연결해
  client-side overlay를 직접 구현할 수 있습니다.
  Auth on에서는 SSE Lab endpoint와 `/ws/va-metadata`가
  admin/operator 또는 `lab:read` 권한을 요구합니다.
- 런타임 대시보드: `/lab/runtime/status`, `/metrics`, `/state-dump`, event status endpoint를 polling하고 media pipeline을 직접 blocking하지 않습니다.

VA 상세 동작과 API는 [video-analysis.md](./video-analysis.md)에 둡니다.

## 9. State 관리

VA 상태는 streamId/channelId 기준으로 분리합니다. 서로 다른 channel의 track id가 섞이면 안 됩니다.

| State | Owner | 역할 |
| --- | --- | --- |
| TrackRuntimeState | TrackStateManager | track별 latest bbox/center/class/confidence, first/last seen, lifecycle, observation ring buffer, trajectory |
| ZoneState | SceneContextBuilder | track별 현재/이전 zone, entered/exited time, dwell time, restricted zone 여부 |
| LineCrossState | SceneContextBuilder | line별 signed side, crossing 여부, raw/allowed direction, lastCrossTime |
| ScenarioInstance | ScenarioEngine | stream/channel/track/scenario별 phase와 timestamp |
| EventState | EventManager | event lifecycle, cooldown, dedupe, cleanup 대상 state |
| EventRecord | EventStorage | event 조회/연결용 optional 저장 record |
| 원본 세그먼트·관측·이벤트 참조 | RecordingCatalog | 파일 식별·순서·시간 대응·분석 연결과 보존 상태 |
| 파생 영상 작업 | DerivedJobService | 원본 선택·결과 파일 확정·중단 복구; EventRecord 자체와 별도 수명 |
| VaRuntimeMetadataFrame | VaRuntimeMetadataBuilder | stream/channel/frame 기준 tracks/events/scenarios/metrics를 묶는 dashboard/DataChannel/side-channel 공통 frame |

핵심 원칙:

- VA runtime state는 원본 frame을 무기한 쌓지 않고 track metadata를 제한 보관
- opt-in 관리 녹화와 Snapshot/Clip 자료는 각 저장·보존 정책으로 별도 관리
- trajectory는 downsample
- appearance/Re-ID profile은 optional
- state는 stream/channel scope로 분리

## 10. Cleanup 정책

Cleanup은 다채널 장기 실행에서 state가 무한 증가하지 않게 하는 보호 장치입니다.

대상:

- Lost/Terminated track
- 오래된 observation/trajectory
- stale SceneContext
- ended/cooldown ScenarioInstance
- stale EventManager lifecycle state
- EventStorage/Event POST/Appearance queue의 오래된 job

정책:

- active track은 cleanup으로 삭제하지 않음
- stream/channel별 active track 상한 유지
- recent observation/history 상한 유지
- trajectory point 상한 유지
- scenario instance 상한 유지
- cleanup interval은 config로 분리
- lock 범위는 state map 정리 시점으로 제한

상세 설정명은 [config-reference.md](./config-reference.md)를 봅니다.
관리 녹화 삭제는 `RetentionCoordinator`의 보호·원장 전이를 거칩니다.
위 VA state cleanup이나 EventRecord evidence 정리 도구로 녹화 root를 직접 삭제하지 않습니다.

## 11. Metrics / Runtime Status

런타임 확인 endpoint:

```text
GET /lab/runtime/status
GET /lab/analysis/taps/{tapId}
GET /lab/analysis/taps/{tapId}/metrics
GET /lab/analysis/event-post/status
GET /lab/analysis/event-storage/status
GET /ops/api/recordings/status
```

주요 지표:

- active sessions
- active streams
- active analysis taps
- profile/rule document count
- active/lost/reacquired/terminated track count
- observation/trajectory count
- scenario instance count
- event emitted/dedup/cleanup count
- queue pending/drop/stale drop
- inference latency
- TrackHealth unstable/overlap/missed/direction summary
- EventStorage/Event POST queue 상태
- 채널별 녹화 활성/저장 차단·상시/이벤트 사용량·조회 카탈로그 및 복구 상태
- metadata side-channel active client count
- WebRTC metadata sent/dropped/failure count는 trace log와 longrun summary에서 확인

검증 기준은 [stream-verification.md](./stream-verification.md)에 둡니다.

## 12. 확장 포인트

- EventStorage
  - 상태: optional JSON Lines
  - 목적: EventRecord 저장, active/archive 조회/API,
    비파괴 compaction snapshot 생성/목록/다운로드/삭제
- WebRTC DataChannel
  - 상태: opt-in
  - 목적: runtime metadata frame을 기존 WebRTC schema로 직렬화해
    video stream과 별도로 전달
- Runtime Metadata Side-Channel
  - 상태: SSE/WebSocket + subscription filter/control
  - 목적: custom client가 RTSP video와 별도 metadata stream을 함께 소비
  - 필터: `eventType`, `scenarioName`, `trackId`, `zoneId`
  - include flag: `includeMetrics=0` 등으로
    source/scenario/metrics/trackingIssueReport 필드 제어
- Ops/Client UI shell
  - 상태: 1차 통합 완료
  - 목적: `/ops` 운영 콘솔, `/client` 클라이언트 포털,
    `/lab/analysis/*` 개발/검증 API 역할 분리
- 런타임 대시보드
  - 상태: 1차 구현 완료
  - 목적: active session/stream/tap, VA metrics, state dump,
    tracking issue report 확인
  - Ops dashboard는 runtime status를 운영 card UI로 요약
  - 장기 baseline/sparkline 고도화는 후속
- Scenario UI
  - 상태: 1차 구현 완료
  - 목적: ReEntry/IntrusionAfterLineCrossing/Loitering/ZoneOccupancy를
    룰 편집 UI에서 선택
- Re-ID hook
  - 상태: 기본 NoOp, 실험용 extractor hook
  - 목적: appearance profile과 reacquire/low confidence association 보조
- Homography
  - 상태: optional config
  - 목적: image point를 ground-plane point로 변환해 distance/speed/radius 계산 보조
- Snapshot/Clip hook
  - 상태: 짧은 frame evidence recorder
  - 목적: EventRecord와 snapshot media/pre-post frame bundle manifest path 연결
  - Evidence retention cleanup job은 운영 명령으로 분리
  - 관리 녹화의 원본 세그먼트·이벤트 파생 영상과 구분
- 관리 녹화
  - 상태: 채널 opt-in 상시녹화, 이벤트 연결, 순환 보존, Ops 타임라인·재생
  - 시간·원본 참조·복구 근거를 유지하며 세부 계약은 설정·저장 문서에서 관리
  - 로컬 한영 장면 유사도 검색은 선택 활성화한다. 시간·관계 자동 해석과 질의 응답은 [후속 로드맵](./v410-v49-recording-search-roadmap.md)의 범위
- Ops audit/backup
  - 상태: 운영 변경 이력과 복구 리허설
  - 목적: `/ops/api/audit` 서버 저장/검색/export, `ops-bundle`,
    backup/restore dry-run, RC artifact archive 유지

확장 원칙:

- media forwarding이 최우선
- queue는 bounded
- 실패는 log/metric으로 남기고 streaming은 계속 진행
- 외부 event JSON/API/POST 형식은 별도 승인 없이 변경하지 않음
- 구현 완료/실험/예정 상태는 [video-analysis.md](./video-analysis.md)와 [development-backlog.md](./development-backlog.md)에 구분해서 기록
