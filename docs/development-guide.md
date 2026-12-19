# 설치·개발 가이드

이 문서는 macOS/Linux에서 의존성을 설치하고 서버를 빌드·실행하는 방법을 설명합니다.
제품 개요는 [README](../README.md), 환경변수는 [설정 참조](config-reference.md),
UI 사용법은 [UI 가이드](ui-guide.md)를 봅니다. 변경별 검증 기준은
[검증 정책과 명령](stream-verification.md), 기여 절차는 [CONTRIBUTING](../CONTRIBUTING.md)에 유지합니다.

동결 제품과 배포물의 지문은 [아래 산출물 표](#v450-동결-산출물)에 있다. 아래 설치 절차는 개발 환경을 구성한다. 각 개발 호스트의 의존성 관측은 별도 출력 파일에 저장한다. [Linux SDK·Docker 빌드](../packaging/linux/README.md)

## 목차

| 섹션 | 내용 |
| --- | --- |
| [요구 환경](#요구-환경) | OS, build, media runtime |
| [설치](#설치) | install script |
| [빌드](#빌드) | CMake build |
| [실행](#실행) | server start/foreground |
| [중지/재시작/status/diagnose](#중지재시작statusdiagnose) | 운영 command |
| [로그 확인](#로그-확인) | log 확인 |
| [기본 테스트](#기본-테스트) | smoke와 verifier |
| [Auth Bootstrap 개발 확인](#auth-bootstrap-개발-확인) | auth bootstrap 검증 |
| [UI 개발 시 검증 명령](#ui-개발-시-검증-명령) | UI 변경 시 verifier |
| [코드 변경 전후 체크리스트](#코드-변경-전후-체크리스트) | 변경 전후 확인 |
| [git/commit 주의](#gitcommit-주의) | commit 관련 주의 |

## 요구 환경

- OS: macOS 또는 Linux
- 언어·빌드: C++17 컴파일러, CMake 3.16+, pkg-config
- 미디어: GStreamer 1.28+와 RTSP/WebRTC 플러그인. API/pkg-config 이름은 `gstreamer-1.0`을 사용합니다. 사설 Native Memory SDK 프로필은 같은 여섯 모듈을 1.28.1로 고정합니다.
  빌드 최소 버전과 정확한 파일 증거 생성 조건은 별개입니다. 파일 증거는 core/parser/mux가
  모두 정확한1.28.1이거나 Linux arm64에서 모두 정확한1.28.7이고,
  `h264parse/videoparsersbad`와 `mp4mux/isomp4`인 조합만 선택합니다.
  이전 파일 증거 호환성 시험은 macOS arm64/Homebrew 1.28.1, Debian forky/sid arm64/rc58의 1.28.7에서 수행했습니다. 동결 제품의 사설 SDK와 Linux 이미지의 실기 범위는 아래 산출물 표에 구분합니다.
  다른1.28.x·nano 개발 버전·혼합 조합은 허용하지 않습니다. 개별 파일의 시간·sample·hash
  검증도 필수이며 이 버전 선택만으로 모든 입력이 지원되지는 않습니다.
  새 프로그램은 기존 `gst-qtmux-1.28.1-default-v1`을 그대로 읽고, 새 조합은
  `gst-qtmux-1.28.7-default-v1`로 구분합니다. 이전 바이너리는 새 profile을 거부하므로
  새 자료 생성 후 구버전으로 되돌리는 읽기 호환성은 보장하지 않습니다.
  기존 자료 읽기 지원은 오래된 runtime의 보안 승인을 뜻하지 않습니다.
- 영상 분석: ONNX Runtime, YOLO ONNX 모델과 라벨. 기본 스크립트 빌드는 AI를 포함합니다.
- 개발·검증 도구: Node.js, Python 3, curl, 검사에 따라 ffmpeg/ffprobe

공개 서버 빌드는 libsodium의 비밀번호 해싱을 요구합니다. 이미 설치된 패키지를 유지할 때는 `./server.sh install --use-installed`를 사용합니다. Linux 기본 AI 설치는 Microsoft.ML.OnnxRuntime 1.20.1의 대상 ABI, 헤더와 고지를 사용합니다. 설치기는 패키지와 모델을 받을 때와 재사용할 때 SHA-256을 검사합니다. macOS에서는 Homebrew가 설치한 ORT를 연결합니다. 사설 SDK로 측정한 Memory B/R 수치의 적용 범위는 해당 빌드와 검증 부하입니다.

플랫폼별 패키지 목록은 [설치 스크립트](../scripts/internal/install_deps.sh)가 관리합니다.
macOS는 Homebrew, 지원 Linux 배포판은 apt/dnf/pacman을 사용합니다.
패키지 이름의 `1.0`은 최소 지원 버전을 뜻하지 않습니다. 배포판 저장소의 패키지가
GStreamer 1.28+를 제공하는지 확인해야 하며, 설치 명령 성공만으로 빌드 호환성을 보장하지 않습니다.
선택 의존성과 모델·런타임의 별도 조건은 [외부 의존성 안내](../THIRD_PARTY_NOTICES.md)를 따릅니다.

## 설치

프로젝트 스크립트로 패키지와 ONNX Runtime, YOLO 모델·라벨을 설치·다운로드하고
`scripts/.media_server.env`를 준비합니다. 기존 env 파일은 유지합니다.
RTSP는 LAN에 바인딩하고 HTTP 최초 설정은 루프백에서 수행합니다. 실행 전에 [서버 기본 설정](config-reference.md#서버-기본-env)을 확인하세요.

```bash
./server.sh install
```

AI 없이 설치하려면 `./server.sh install --basic`을 사용합니다.
YouTube import/source는 기본 설치·빌드에서 제외된 lab 전용 실험입니다.
정책 검토 후 선택 도구가 필요할 때만 `./server.sh install --with-youtube`를 사용하며,
실험 빌드와 사용 제약은 [YouTube 안내](youtube-import.md)를 따릅니다.
로컬에 설치한 모델·런타임이 기본 소스 배포에 포함되는 것은 아닙니다.

설치 후 현재 실행 가능한 URL과 포트 후보를 확인합니다.

```bash
./server.sh urls
./server.sh diagnose
```

## 빌드

일반 빌드:

```bash
./server.sh build
```

Release + GStreamer + ONNX Runtime 예시:

```bash
cmake -S . -B build-release-gst-onnx \
  -DCMAKE_BUILD_TYPE=Release \
  -DMEDIA_SERVER_USE_GSTREAMER=ON \
  -DMEDIA_SERVER_USE_ONNXRUNTIME=ON \
  -DMEDIA_SERVER_ONNXRUNTIME_ROOT=/opt/homebrew/opt/onnxruntime

cmake --build build-release-gst-onnx
```

ONNX Runtime 없이 GStreamer 경로만 빌드:

```bash
./server.sh build --basic
```

`build`는 서버를 시작하지 않습니다. 기본 빌드 디렉터리는 AI 포함 시 `build-gst-onnx`,
`--basic`에서는 `build-gst`이며 로컬 env의 경로 설정이 있으면 그 값을 사용합니다.
위 직접 CMake 예제의 ONNX Runtime 경로는 설치 위치에 맞게 바꿉니다.

`build`·`start`·`foreground`는 기본적으로 `scripts/.media_server.env`를 읽습니다.
이 파일의 대입값은 셸에서 전달한 같은 이름의 값을 덮어쓸 수 있습니다.
격리 실행에서 로컬 설정을 읽지 않으려면 `MEDIA_SERVER_SKIP_LOCAL_ENV=1`을 사용하고
필요한 빌드·입력·저장 경로를 직접 지정합니다. 전체 옵션은 [설정 참조](config-reference.md#개발script-보조값)를 봅니다.

## 실행

`foreground`는 터미널에서 빌드·실행하며 `Ctrl-C`로 종료합니다.

```bash
./server.sh foreground
```

background 실행:

```bash
./server.sh start
```

기본 인증은 `auto`입니다. 인증 파일이 없는 첫 실행에서 로컬 `/setup`을 열고 인증 파일 옆 소유자 전용 `.setup-code`의 값을 입력합니다.
기본 비밀번호는 없습니다. 로그인과 역할별 화면은 [UI 가이드](ui-guide.md)를 따릅니다.

background 실행은 기본적으로 `nohup`을 사용합니다. macOS 사용자 세션에 붙여 오래 유지해야 하는 경우에만 다음처럼 실행합니다.

```bash
MEDIA_SERVER_START_MODE=launchd ./server.sh start
```

다른 실행과 상태·종료 범위를 분리해야 하면 같은 셸에서 전용 상태 디렉터리와 고유
launchd label을 start/restart/stop/status/diagnose에 동일하게 전달합니다. 상태 디렉터리는
미리 만들고 현재 사용자가 소유해야 하며, 상대경로·상태 디렉터리 symlink·내부 상태
파일 symlink는 거부됩니다.

```bash
mkdir -p /tmp/media-server-my-run/state
MEDIA_SERVER_STATE_DIR=/tmp/media-server-my-run/state \
MEDIA_SERVER_LAUNCHD_LABEL=com.dhseo.mediaserver.my-run \
MEDIA_SERVER_START_MODE=launchd ./server.sh start
```

전용 상태 디렉터리를 지정한 stop은 그 label과 명시·기록 포트의 `media_server` listener만
대상으로 삼습니다. 저장소 기본 포트나 기본 label을 fallback으로 탐색하지 않으며, PID
파일이 다른 프로세스를 가리키면 signal하지 않습니다. start 시 같은 exact label이 이미
등록돼 있으면 기존 job을 내리지 않고 실패하므로 실행마다 고유 label을 사용해야 합니다.
기본값을 사용한 기존 실행의 종료 동작은 호환성을 위해 유지됩니다.

상태 디렉터리는 PID·포트·로그 관리 범위만 분리합니다. 검증 서버를 띄울 때는
인증·source/view/analysis registry·이벤트·audit·녹화 저장 경로와 포트도 별도로 격리해야 합니다.
특히 `MEDIA_SERVER_RECORDING_ENABLED=0`이어도 시작 복구는 실행되므로
`MEDIA_SERVER_RECORDING_STORAGE_ROOT`를 운영 원본과 다른 검증용 경로로 지정합니다.
검증 준비와 정리는 [검증 정책](stream-verification.md#검증-정책)을 따릅니다.

대표 접속 URL은 실제 `./server.sh status` 또는 `./server.sh urls` 결과를 우선합니다.

```text
운영 콘솔:
http://127.0.0.1:8080/ops/home

룰 설정:
http://127.0.0.1:8080/ops/rules

RTSP:
rtsp://127.0.0.1:8554/dhseo?file=sample_h264.mp4

RTSP + VA overlay:
rtsp://127.0.0.1:8554/dhseo?file=va_four_scene_sample.mp4&va=1

RTSP + 저장 rule:
rtsp://127.0.0.1:8554/dhseo?vaRule=1
```

WebRTC simple signaling:

```bash
curl -fsS -X POST \
  'http://127.0.0.1:8080/webrtc/session?file=sample_h264.mp4'
```

WHEP는 클라이언트가 만든 유효한 SDP offer를 본문에 보냅니다.
아래 `offer.sdp`는 실제 클라이언트의 offer 파일이며 빈 POST로 대체할 수 없습니다.

```bash
curl -fsS -X POST \
  -H 'Content-Type: application/sdp' \
  --data-binary @offer.sdp \
  'http://127.0.0.1:8080/whep?file=sample_h264.mp4'
```

위 생성 요청만으로 영상 재생까지 완료되지는 않습니다. 클라이언트는 응답 SDP와
ICE 협상을 처리하고, 사용 후 응답 `Location`의 세션을 종료해야 합니다.

외부 WHEP playback endpoint를 source로 pull할 때는 `source=whep`을 사용합니다.
`source=webrtc`는 `/whip/publish`로 등록된 내부 sourceId 소비 경로입니다.

```bash
curl -fsS -X POST \
  'http://127.0.0.1:8080/webrtc/session?source=whep&url=https%3A%2F%2Fexample.com%2Fwhep%2Fstream'
```

위 URL은 placeholder입니다. 실제 WHEP endpoint와 네트워크/ICE/TURN 상태는 환경별로 별도 확인합니다.

위 직접 WebRTC/WHEP 생성 요청은 개발/운영자 권한에서만 사용합니다.
인증 사용 시 operator 역할 이상과 `ops:read`, 또는 `lab:read` scope가 필요합니다.
위 curl 예제에는 인증정보를 넣지 않았습니다. 인증 사용 시 해당 권한의 세션을 전달하며,
`MEDIA_SERVER_AUTH_MODE=off`를 선택하는 경우에는 명시적으로 준비한 격리 개발 서버에서만 사용합니다.

Auth on에서 answer/ICE/delete 후속 요청은 같은 생성 principal로 보냅니다.
또는 simple signaling의 JSON `sessionToken`, WHEP의 응답 헤더 `X-Session-Capability`로 받은
세션 capability를 후속 요청의 `X-Session-Capability` 헤더에 보냅니다.
인증 토큰이 필요한 외부 WHEP endpoint의 credential 저장/주입은 아직 별도 운영 정책 대상입니다.

`/ws/va-metadata` 직접 WebSocket metadata side-channel도 auth on에서는 admin/operator 또는 `lab:read` 권한에서만 사용합니다.
Viewer/client 제품 흐름은 client wrapper만 사용합니다.
생성 wrapper는 `/client/api/views/{viewId}/webrtc/session`입니다.
후속 answer/ICE/delete도 같은 prefix의 client session wrapper를 사용합니다.

## 중지/재시작/status/diagnose

```bash
./server.sh stop
./server.sh restart
./server.sh status
./server.sh diagnose
./server.sh urls
```

포트가 남아 있는지 확인:

```bash
lsof -nP -iTCP:8080 -sTCP:LISTEN
lsof -nP -iTCP:8554 -sTCP:LISTEN
```

## 로그 확인

foreground 실행은 터미널에 로그가 바로 출력됩니다.

```bash
./server.sh foreground
```

background 실행 로그:

```bash
tail -n 200 .media_server.log
tail -f .media_server.log
```

위 경로는 기본 상태 디렉터리 기준입니다. `MEDIA_SERVER_STATE_DIR`을 지정한 실행은
그 디렉터리의 로그를 확인합니다. 공유할 로그에서 인증정보·원본 URL·운영 데이터를 제거합니다.

macOS/Homebrew prefix가 다르면:

```bash
HOMEBREW_PREFIX=/usr/local ./server.sh foreground
```

WebRTC 상세 로그:

```bash
MEDIA_SERVER_WEBRTC_TRACE=1 ./server.sh foreground
```

sample/pad/caps/SDP detail까지 필요할 때만:

```bash
MEDIA_SERVER_WEBRTC_TRACE=1 MEDIA_SERVER_WEBRTC_TRACE_VERBOSE=1 ./server.sh foreground
```

GStreamer plugin 확인:

```bash
gst-inspect-1.0 webrtcbin nicesrc nicesink
gst-inspect-1.0 rtph264pay rtph264depay h264parse
gst-inspect-1.0 uridecodebin
```

## 기본 테스트

변경한 기능과 영향을 받는 소비자에 맞춰 검사를 선택합니다. 기능별 기대값과 실행 영역은
[기능별 테스트 정의](project-feature-test-inventory.md), 승인·실행·판정 기준은
[검증 정책](stream-verification.md#검증-정책)에 있습니다. 아래 명령은 운영 환경에서 실행하지 않습니다.

| 명령 | 실행 범위 |
| --- | --- |
| `./server.sh test` 또는 `test --basic` | 로컬 기본 회귀. 서버 시작, RTSP/HTTP, source·codec·VA 등 실제 실행 포함 |
| `./server.sh test --full` | basic에 제품 UI smoke, 룰·이벤트·이미지 분석·Event POST·redaction 등 추가 |
| `./server.sh test --external` | full에 LAN·외부 RTSP·ICE·외부 URI 등 외부 의존 검사 추가 |
| `./server.sh test --basic --ffmpeg-free` | FFmpeg/ffprobe CLI가 없는 환경에서 해당 CLI 의존 검사를 분리한 기본 모드 |

`--full` 성공은 실제 UI 풀테스트나 30분·120분 통과를 뜻하지 않습니다.
문서 전용 수정에는 빌드와 위 통합 묶음을 자동으로 추가하지 않습니다.
`verify-predev`는 `--quick`을 포함해 별도 실행 승인이 필요하며, 장시간·실제 UI 풀테스트도
각각 승인을 확인합니다. 이미 승인된 범위는 철회나 변경이 없는 한 유지합니다.

단독 `verify-*`, Runtime Console·metadata 검사, 장시간·다채널 명령과 결과 형식은
[검증 명령 안내](stream-verification.md)에 모읍니다. 실행 전 대상 서버·포트·계정·저장 경로와
정리 방법을 확인하고, 실패·미실행·부분 실행을 PASS와 구분합니다.
fixture 정리의 정적 계약은 `verify-fixture-cleanup-contracts`로 확인할 수 있지만
실제 실행 후 프로세스·포트·자료 정리 확인을 대신하지 않습니다.

## Auth Bootstrap 개발 확인

기본 auth mode는 `auto`입니다. 최초 admin 비밀번호 설정은 기존 운영 users file을
사용하지 않는 격리 환경에서 확인합니다. 사용자 파일 하나만 바꿔서는 다른 저장 경로까지 격리되지 않습니다.

인증 변경의 자동 smoke 후보는 다음과 같습니다. 격리 경로와 임시 자격증명의 준비는
[격리 인증 기준](stream-verification.md#네-영역과-격리-인증)을 따릅니다.

```bash
./server.sh verify-auth-bootstrap
./server.sh verify-auth-users
./server.sh verify-auth-routes
```

수동 확인도 `MEDIA_SERVER_AUTH_USERS_FILE`을 포함한 실행 전용 설정을 사용합니다.
확인 대상은 첫 `/setup`, 로그인·잠금, 비밀번호 변경과 세션 폐기,
admin 전용 사용자 관리, 초대·접근 요청, role/scope 경계입니다.
상세 조작과 기대값은 [UI 가이드](ui-guide.md)와 현행 테스트 정의를 따릅니다.
비밀번호나 hash·session/token을 화면·로그·실행 기록에 복사하지 않습니다.

`off`는 명시적인 개발·검증 모드입니다. 일부 UI/API smoke의 전제일 수 있지만
인증·역할·scope 검증을 대체하지 않습니다. 인증을 사용하는 검사와 인증을 끈 검사를 구분합니다.

## UI 개발 시 검증 명령

Ops/영상 분석 UI 변경의 검사 후보입니다. 실제 변경 경로와
[검증 정책의 UI/Auth 영향 기준](stream-verification.md#검증-정책)에 맞춰 선택합니다.

```bash
./server.sh verify-rule-ui
./server.sh verify-ops-rules-roundtrip
./server.sh verify-ops-client-ui
./server.sh verify-ops-client-ui --screenshots
./server.sh verify-ops-click-e2e
./server.sh verify-ops-tables-layout
```

위 명령은 대상 HTTP 서버를 검사하므로 운영 서버가 아닌 격리 서버와 필요한 인증 상태를
먼저 준비합니다. 포트가 다르면 각 명령의 `--http-base`를 지정합니다.
정적/API 검사나 `--screenshots` 결과만으로 실제 UI 풀테스트를 통과했다고 보고하지 않습니다.

이벤트 POST나 rule preview URL이 영향을 받으면:

```bash
./server.sh verify-event-post
```

실제 브라우저 검사는 승인된 범위에서 [UI 풀테스트 기준](manual-ui-fulltest.md)을 따릅니다.
변경에 따른 확인 대상의 예시는 다음과 같습니다.

- 채널 분석 설정: 채널, 이벤트 템플릿, 분석 프로파일, 영역/라인, 활성 상태, 출력 URL 복사
- 이벤트 템플릿: 기본 이벤트와 시나리오를 구분해 추가/수정/삭제
- 분석 프로파일: detector, fps, queue, 입력 해상도 저장과 채널 분석 설정의 선택 가능 여부
- 운영 출력: `/ops/rules`의 허용된 RTSP/WHEP·VA URL 복사 동작
- 클라이언트 미리보기: `/client/live`의 권한 내 영상·VA 오버레이와 viewer의 source/Developer URL 비노출
- `/ops/dashboard`: source lifecycle, stale tap, reconnect/cleanup, auth/config 문제 원인과 다음 조치 버튼
- 공통 테이블: 채널/룰/사용자 table row/action/detail 영역이 320/390/760px Chrome DevTools와 desktop resize에서 칸을 침범하지 않는지 확인
- 수동 시각 리뷰: nav/account, 허용된 URL copy, 변경 이력 입력과 dashboard 카드의 겹침·잘림 확인

결과는 해당 실행 자료에 보존하고 테스트 정의 문서에 반복해서 복사하지 않습니다.
Codex 인앱 환경의 `Browser Use virtual clipboard is not installed`는
[클립보드 진단 기준](browser-use-clipboard-diagnostics.md)에 따라 제품 결함과 구분합니다.
UI 사용 흐름은 [UI 가이드](ui-guide.md)에 유지합니다.

## 코드 변경 전후 체크리스트

변경 전:

- 관련 문서를 먼저 확인합니다.
- pipeline/stream/session 변경은 [media-server-architecture.md](./media-server-architecture.md)를 확인합니다.
- VA rule/scenario/tracking 변경은 [video-analysis.md](./video-analysis.md)를 확인합니다.
- env 변경은 [config-reference.md](./config-reference.md)를 확인합니다.
- 테스트 기준 변경은 [stream-verification.md](./stream-verification.md)를 확인합니다.

파일을 생성·수정할 때는 기존 주석 정책, 도구 지시문과 고정 Source/Fixture 결속을 먼저 확인합니다.
작성 직후와 Commit 전에는 변경한 코드 파일을 `./server.sh verify-code-comments --files scripts/internal/example.py`처럼 지정해 검사하고, 실패는 해당 변경에서 해결합니다.
선택 검사는 전체 Source PASS를 뜻하지 않습니다. Commit 대상 묶음의 최종 확인과 지정한 기능 통합·PR·main CI에서는 무인자 `./server.sh verify-code-comments`로 전체 검사를 수행합니다.
Inventory의 역사적 CC-DEV 정의에는 당시의 개발 브랜치 Push 트리거가 기록되어 있습니다. 현재 실행 경계는 [기능 통합 CI 정책](release-policy.md#기능-통합-ci와-원격-게시)을 따릅니다.

변경 후에는 승인된 focused 검사와 영향 회귀를 수행하고 실제 결과와 정리 상태를 기록합니다.
스크립트 연결을 변경했다면 `verify-script-inventory`, workflow 변경이면 `verify-actions-security`를 확인합니다.
문서만 수정한 경우에는 최소한 diff와 영향받는 링크를 확인합니다.

```bash
git diff --check
./server.sh verify-docs-links
```

이미지·metadata·검증기 변경에는 해당 자체검사를 추가합니다.
실행 결과와 현재 테스트 정의는 분리하고, 실패 원출력·수정 후 재검증·미실행·cleanup을 추적합니다.
자료의 보존·정리는 [AGENTS 기록 수명 정책](../AGENTS.md#6-기록-수명과-정리)에 따릅니다.

## 개발 세션과 도구

새 세션과 마감에는 저장소 Skill `development-session`, 검증 범위와 증거 승계에는 `validation`을 사용한다. 통합 개발은 이 문서의 영향 체크리스트, 릴리즈는 [릴리즈 정책](release-policy.md)에 절차가 있어 별도 Skill로 중복하지 않는다. Git·CMake·CTest·Runner·CI는 정해진 작업을 수행하는 도구이며, Workflow는 그 순서를 묶는다. Skill은 선택해서 읽는 절차이고 Agent가 판단과 결과를 책임진다. MCP는 도구/자료 연결 방식, RAG는 자료 검색·제공 방식이다.

설계 논의에는 [설계 의제와 사용자 결정](../AGENTS.md#설계-의제와-사용자-결정)을 적용한다.

GPT에서는 공개 브랜치·커밋·Tree·지정한 CI 경계와 정제된 Backlog로 설계 결정과 남은 질문을 복구한다. Codex에서는 실제 checkout·upstream·작업 트리, 비공개 증거의 접근과 원본 지문, 진행 중인 실행과 정리 상태까지 대조한다. GPT가 직접 볼 수 없는 원자료·로컬 소유 상태는 Codex의 확인 시점과 보고 범위를 붙인다.

인계할 때 [Backlog](development-backlog.md)의 현재 작업에서 브랜치·작업 ID·기준 SHA, 완료·진행·보류, 승인·비범위, 남은 예산, 실제 결과·최초 실패·미실행, 근거 위치와 접근, 다음 선행 조건·사용자 결정을 찾는다. 실제 원격 SHA는 Git으로 대조하고 CI가 지정된 경우에만 Actions에서 해당 후보와 실행 상태를 대조한다. 대화 원문이나 비공개 로그를 복사해 인계 문서를 새로 만들 필요는 없다. 공개 이력에는 정제한 결론과 근거 식별자만 둔다.

진행 중인 Runtime은 P0-3의 실행 ID·감독기·잠금·결과 경로와 cleanup을, CI는 원격 SHA·run ID와 활성 job을 대조한다. 진행 중이면 같은 run을 관찰하고, 인계가 불가피하면 누가 어떤 조건에서 관찰·종료·인계하는지 먼저 확인한다. 닫힌 작업의 미사용 예산은 후속 작업으로 이월할 수 없다. 게시 전 변경이 있다면 현지 diff와 실행 기록부터 복구한다. 게시 완료 상태는 기존 Skill의 읽기 전용 인계 조회로도 대조할 수 있다. 격리된 Git 반례는 `node --test scripts/internal/development_session_recovery.test.mjs`에서 확인한다.

[공통 방법론](development-methodology.md)의 인계·위임 기준을 적용한다. 프로젝트 설정 파일의 기본값과 사용자 지정, 실제 적용 관측을 구분한다.

OpenAI의 [모델 가이드](https://developers.openai.com/api/docs/guides/latest-model)와 [프롬프트 안내](https://developers.openai.com/api/docs/guides/prompt-engineering)는 목표·제약·완료 조건을 명시하도록 안내한다. 필요한 맥락만 불러오고 반복 명령을 스크립트에 두는 접근은 [Skills와 프롬프트](https://developers.openai.com/blog/rethinking-skills-and-prompts-for-gpt-6-astra)와 [OSS 유지보수 사례](https://developers.openai.com/blog/skills-agents-sdk)를 참고했다. 작업별 원격 반영, 실행 예산, 제품 불변 계약은 MediaServer 정책이다. 저장소 Skills의 배치·형식은 [Codex Skills](https://developers.openai.com/codex/skills)를 따른다.

### 버전 상세 계획과 실행 Goal

[공통 작성 기준](development-methodology.md#상세-계획과-goal)을 사용한다.

### 개발 단위 착수와 재개

기능별로 정적 계약, 서버·저장·권한, 사용자 조작, 연속 부하에서 각각 필요한 직접 관측을 먼저 정한다. [현행 판정](stream-verification.md#현행-기능-등록과-독립-판정)의 기존 정의와 runner를 사용해 역할·선행 상태·세대·응답·부작용·정리 원본까지 연결한다. 같은 관측을 판독하는 기능은 중복 조작 없이 좌표를 공유한다. 역할 전환과 복구, 별도 invocation이 필요한 조작은 분리한다. 집중 실행에는 공식 경로에서 얻을 수 없는 조건만 남긴다.

검증 코드도 같은 기능 단위에서 구현하고 실제 허용된 동작의 원본으로 판독한다. 유효한 원본, 값이 빠지거나 다른 실행에서 온 반례, 최초 실패와 반환 미확인의 거부를 확인한 뒤 영향 회귀·독립 검토·게시까지 마친다. 승인 전 실제 실행으로 판독기 결함을 탐색하지 않는다. 기존 결과 재사용의 범위와 새로 필요한 관측을 구별하며 승인받지 못한 실행은 미실행으로 남긴다.

게시 확인기의 읽기 전용 복구 표에서 집중 잔여 `plan`은 기능별 계획과 누적 실행을 Backlog에서 대조한다는 뜻이다. 숫자는 명시 잔여 상한으로 유지한다. 계획형 실행도 소유자 관찰·중단·사용량 판정과 별도 인수 상한을 지킨다.

차단이 해소된 진행 단위는 명시적 재개 시 `resume 작업ID --resolved-unit 단위명`으로 같은 base와 누적 기록을 이어간다. 일반 resume은 단위 차단 표시를 유지한다. 반환된 hold와 실제 서비스 상태를 별도로 확인한다.

저장소 루트에서 `python3 -B scripts/internal/development_unit.py`에 아래 인자를 준다. 작업 ID와 단위명은 승인된 Backlog에서 가져온다.

| 시점 | 인자와 판정 |
| --- | --- |
| 새 실행 지시 | `init 작업ID 단위A 단위B`로 승인 순서를 한 번 저장한다. 사용자가 지정한 경우에만 `--floor 잔여퍼센트`, `--window weekly` 또는 `--window fiveHour`, `--deadline YYYY-MM-DDTHH:MM:SS+09:00`을 붙인다. 시간대 생략 시 서울로 해석하며 상대 시각은 최초 명령의 날짜·시간으로 환산한다. |
| 인계와 매 착수 직전 | `status 작업ID`와 Backlog·현지 diff·실행 소유자를 대조한다. 최신 사용자 중단을 먼저 반영한 뒤 매번 `start 작업ID 단위A`의 exit 0에서만 착수한다. `unit`이 있으면 해당 단계부터 마무리한다. |
| 진행 중 | 일반 중단 지시를 받으면 즉시 `stop 작업ID`, 사용량 경고와 시한·단계 전환 등 관측 시 `check 작업ID`를 실행한다. exit 3이면 후속 착수를 금지한다. 현재 단위의 처리 범위는 [공통 방법론](development-methodology.md)과 최신 실행 지시를 따른다. 개별 실행 중단 조건이 있으면 그 경계마다 전후에 확인하고 도달 시 안전한 종료·정리와 증거 보존만 한다. 즉시 취소·실제 서비스 거부 시 실행을 중지하고 자동 재시작하지 않는다. |
| 마감 | 필수 검증이 실패하거나 검토가 보류되면 `blocked 작업ID 단위A`와 담당 기록에 최초 실패·미실행·재개 지점을 남긴다. 필수 검사와 검토가 성공한 Tree를 일반 commit으로 만든 후 같은 HEAD 전체 SHA로 `reviewed 작업ID 단위A SHA`를 기록한다. 이후 수정 시 다시 검증·검토한다. 일반 push 성공 후 `published 작업ID 단위A`가 기존 게시 확인기를 실행한다. 원격 불일치·조회 실패는 단위를 소비하지 않는다. |
| 단위의 복구와 대기 | `blocked 작업ID 단위A --reason technical`은 해당 단위의 기술 장애, `verification`은 필수 검증·독립 판단 대기, `decision`은 사용자가 결정할 경계다. 일반 구현과 내부 교정은 승인된 단위에서 계속한다. 기술 장애와 검증 대기를 해소하면 `unblock 작업ID 단위A`로 단위를 복구한다. 사용자 결정 후에는 `resume 작업ID --resolved-unit 단위A --decision 사용자결정참조`를 사용한다. `unblock`은 실행 전체의 중단을 유지한다. |
| 독립 항목과 재개 | 특정 단위만 막혔고 해당 근거를 보존했으면 `defer 작업ID 단위A`가 깨끗한 트리와 게시 상태를 확인한다. 다음 항목의 독립성과 기존 승인을 확인한 뒤 별도 `start`를 거친다. 해당 차단이 해소되면 `retry 작업ID 단위A`로 대기열에 복구한다. 실행 전체의 중단은 사용자의 명시적 재개 지시에서만 `resume 작업ID`로 재판정한다. 같은 작업의 잔여율 기준을 명시적으로 바꿔 재개할 때는 `resume 작업ID --floor 잔여퍼센트`를 쓴다. 이전 중단·관측은 비공개 이력에 남고 적용 창·시한·진행 단계·누적 예산은 유지된다. 독립된 새 승인 범위에만 새 작업 ID를 쓴다. 마지막 단위 게시 후에는 다음 설계 의제로 인계한다. |

비공개 실행 상태는 원래 checkout의 Git 제외 디렉터리 `.media_server.test/development-units/` 아래에 브랜치별로 잠금·원자 교체해 저장한다. 작업 기록과 함께 현재 단계, 승인 목록, 적용 조건, 마지막 유효 관측과 후속 착수 금지 이유를 복구한다. 세션 교체나 창 초기화는 재개 지시가 아니다. 공개 Backlog에는 개인 사용률·계정·인증 원문을 올리지 않는다. 계획형 집중 검사와 CI는 기존 담당 기록에서 계속 차감한다. 실행과 하위 작업 전체의 실제 토큰 집계가 없으면 토큰 상한 판정은 미지원이다.

**공식 인수와 플랫폼 예산.** `execution-*` 명령에는 `작업ID 단위`와 기존 비공개 `--record 기능실행JSON --baseline 누적기록JSON`을 준다. 현재 작업과 단위에 맞는 두 기록은 최초 승인 반영 시 결속한다. `execution-status`는 기존 누적 기록과 기능 실행 행을 대조하며 읽기만 한다. 과거 두 파일의 숫자가 다르면 원본 실행·소유 기록을 먼저 대조한다. 승인 상한과 신규 소비·종료는 기능 실행 JSON에 함께 저장한다. 기존 누적 기록의 공식 영역 숫자는 이전 실행의 기준으로 보존한다. Goal과 Backlog는 해당 기록과 재개 위치를 가리킨다.

| 명령 | 적용 |
| --- | --- |
| `execution-approve 작업ID 단위 영역 --cap 총횟수 --approval 사용자결정참조 --scope-file 범위JSON` | 이미 받은 사용자의 실행 결정을 기록한다. 영역별 누적 상한은 명시 결정만 반영한다. 범위 JSON의 후보·Tree·branch·바이트 지문을 묶는다. 새 후보와 원자료 변경은 새 승인 범위를 사용한다. |
| `execution-begin 작업ID 단위 영역 실행ID --plan 실행계획` | 기존 소유자·정리·상한, 범위 바이트, 깨끗한 HEAD와 실제 원격, 적용 중단 조건을 대조한다. exit 0에서 한 회를 예약하고 소비한다. exit 3은 중단, exit 4는 이미 기록한 실행 ID다. 같은 예약의 재호출은 상태만 반환한다. 예약 뒤 기존 감독기와 승인된 범위 JSON으로만 시작한다. |
| `execution-finish 작업ID 단위 영역 실행ID --result 결과 --cleanup 정리 --observed 관측 --evidence 원본` | `collected`, `failed`, `interrupted`와 `returned`, `unconfirmed`를 기록한다. 공식 영역은 감독기 `outcome.json`, 호출 ID, suite, summary와 후보를 대조한다. 30분·120분 단독 런처는 예약과 같은 임시 루트의 원본을 종료 기록까지 보존한다. 플랫폼은 소유·자원 반환의 원본을 함께 결속한다. `--unlaunched`에는 소유권 미발생 원본과 예약 이후 감독기 흔적의 부재가 필요하다. |

영역은 `cleanMacOS`, `cleanLinux`, `stabilization`, `30min`, `120min`, `actualUI`다. 종료 자료는 일반 인수의 독립 관측과 판정을 이어가며 `collected`는 자료 수집 상태다. 감독기 예약 전에 같은 checkout, 범위 JSON과 임시 루트를 정하고 실행 ID를 대조한다. 감독기는 직접 소유한 자식만 종료한다. 정리 미확인 실행을 보유한 동안 후속 예약·이연·게시 마감을 보류한다.

감독기가 summary 누락·손상을 보고하면 실패와 원본 지문을 같은 실행에 고정한다. 실제 정리를 복구한 뒤 원래 `--evidence`와 `--cleanup-proof 정리JSON`으로 같은 실행을 갱신한다. 정리 JSON에 `invocationId`, `outcomeSha256`, `groupAbsent`, `portsReturned`, `temporaryResourcesReturned`와 `.media_server.test` 기준 원본 경로·SHA-256 쌍인 `observations`를 기록한다. 첫 기록에 active 표시가 있으면 그 원본 사본을 `observations`에 넣고 지문을 `activeMarkerSha256`으로 전달한다. 기존 호출과 지문, 소유 PID·그룹 부재를 확인한 후 기존 잠금 안에서 해당 표시를 회수한다. 표시가 먼저 반환된 뒤 중단되면 보존한 사본으로 같은 명령을 다시 실행한다. 최초 실패와 정리 미확인 이력은 보존한다.

**사용량 입력.** 조건이 없는 실행은 입력 없이 호출한다. 조건이 있으면 Codex가 현재 작업 호스트의 공식 `get_usage_limits`를 읽는다. 응답 수신 시각(Unix 초)인 `observedAt`, `ordinaryUsageAllowed`, `rateLimitsByLimitId.codex`의 limitId·두 창(usedPercent/windowDurationMins/resetsAt)만 한 줄 JSON으로 만들어 해당 `start`·`check`·`resume` 프로세스의 표준입력에 전달한다. 구형 응답은 `rateLimits.limitId`가 codex인지 확인한다. 공식 응답에 `accountId`가 있으면 같은 비공개 입력에 포함한다. 판독기는 식별자의 지문만 보관하고 이전 유효 관측과 계정이 다르거나 식별이 사라지면 보류한다. 크레딧·초기화권 자료는 제외한다. 도구 호출 결과에서 자동 추출하고 사용자에게 숫자나 비밀번호를 묻지 않는다. 원격 호스트에서도 그 작업에 연결된 공식 조회를 사용한다. 관측 실패·불완전 응답은 같은 호스트에서 새로 한 번 조회하고, 계속 확인할 수 없으면 빈 입력으로 보류 사유를 저장한다. 다른 호스트 응답이나 오래된 결과에 현재 시각을 붙이지 않는다.

판독기는 기본·공유 MacDog 캐시를 차례로 확인한다. schema v1·성공 report·source·cachedAt와 generatedAt의 신선도·창 종류와 분을 확인하고, 현재 호스트의 적용 가능한 전체 창·잔여율·초기화 시각과 일치할 때 재사용한다. 캐시에는 계정 ID가 없어 값이 같아도 계정 동일성을 증명할 수 없다. 착수의 권위는 현재 호스트 응답에 있다. 캐시가 없거나 일치하지 않으면 설치된 `~/bin/codex-usage status --json --timeout 5`로 한 번 대조하고, MacDog가 없어도 유효한 공식 관측을 사용한다. CLI는 App Server의 `account/rateLimits/read`를 호출한다. 설치 경로를 복구·저장할 수 있고 초기화권 상세가 필요한 경우 기존 인증을 갱신할 수 있다. watch·캐시 쓰기·구매·초기화권 사용은 요청하지 않는다.

기본 `any`는 제공된 주간·5시간 창 중 하나라도 지정 잔여율 이하일 때 중단한다. 특정 창이 누락되었거나 초기화 시각이 지난 관측은 미확인이다. 개인 잔여율은 작업 토큰·컨텍스트·크레딧과 단위가 다르다. 검사는 `python3 -B scripts/internal/test_development_unit.py`와 기존 게시·복구 반례에서 수행한다.

## git/commit 주의

v4.5.0 마감과 후속 인수인계에서는 기존 버전 브랜치 하나에서 작업한다. 원격 변경과 사용자 변경을 함께 대조하고 비공개 원자료를 보호한다. 임시·검증·백업 브랜치를 만들지 않는다. 연관 결함은 모아서 교정하고, 커밋 전에는 정적 검사·Mock·전송 적격성 등 임시 사전검증만 수행한다. 공식 실행은 일반 푸시 후 확인한 원격 SHA와 실행 입력에 결속한다. 동일 입력의 기존 적격 결과를 승계한다.

출시를 막는 문제는 v4.5.0에서 마감한다. 외부 조건이 남으면 출시를 보류한다. 게시 권한은 공통 방법론을 따른다. 인수인계 본문에는 대상 SHA, 실제 결과와 실행 횟수, 최초 실패, 남은 조건과 필요한 결정을 직접 적는다.

현재 workspace에는 사용자가 만든 변경이 섞여 있을 수 있습니다. 커밋 전에는 항상 범위를 확인합니다.

```bash
git status --short
git diff --stat
git diff --check
```

승인된 개발 단위는 작업 브랜치 일반 commit·push, 실제 원격 SHA를 확인하면 원격 게시 완료입니다. CI 필요성·대상·선행 의존성은 [기능 통합 CI 정책](release-policy.md#기능-통합-ci와-원격-게시)에 따릅니다. checkpoint 예외 등 게시 권한은 [공통 방법론](development-methodology.md)을 따릅니다.
기존 명시 승인은 철회·대체·범위 변경이 없는 한 유지하며 상태 질문만으로 취소되지 않습니다.
승인된 파일과 변경만 stage하고 사용자 변경을 섞거나 되돌리지 않습니다.
상세 승인 경계와 공개 순서는 [AGENTS](../AGENTS.md)와 [릴리즈 정책](release-policy.md)을 따릅니다.

## 버전별 개발 환경 재구성

다음 버전은 원격 checkout에서 시작한다. CMake·소스·설정·빌드·검증 스크립트, 패치, fixture·oracle는 해당 Git tree에 둔다. 특정 호스트의 설치본이나 비공개 실행 기록만 참조하는 필수 입력은 복구 경로가 확인될 때까지 보존 예외로 기록한다.

| 프로필 | 공급 입력과 Identity | 새 환경에서의 순서와 확인 |
| --- | --- | --- |
| macOS Apple Silicon 기본 | Apple SDK와 선택된 clang은 `xcrun`, 패키지 의존성은 [기본 설치기](../scripts/internal/install_deps.sh)에서 찾는다. 일반 Homebrew 설치는 가변 버전이다. | 설치·CMake configure·build 후 실제 `pkg-config` prefix, 도구 버전, 링크된 dylib를 확인한다. 공유 Xcode·Homebrew prefix는 개발 사본 정리 대상에서 제외한다. |
| macOS 사설 메모리 SDK | 동결 SDK Identity는 아래 표, SDK 27.2·arm64·배포 대상 27.0과 Apple clang 선택은 [Cargo 환경](../packaging/native-memory/cargo-host.sh) 및 해당 실행 기록을 따른다. FFmpeg 8.0.1, GStreamer 1.28.1, libnice 0.1.23, ORT 1.25.0(CoreML), 오프라인 Cargo·Skia·MoltenVK가 필요하다. [공급 원본 지문과 ORT 입력](../packaging/native-memory/restore-inputs.json) | 별도 prefix에 승인된 외부 메모리 예산을 사용해 [ABI](../packaging/native-memory/CMakeLists.txt)와 7개 libav 모듈을 먼저 설치한다. 같은 prefix의 pkg-config 소유를 확인한 뒤 [SDK 조립기](../packaging/native-memory/install-media-sdk.sh)에 새 build 경로, ORT 소스·입력, 패치된 GStreamer·libnice, Meson machine 파일을 준다. Protobuf 34.1 원본·protoc, MoltenVK ZIP, SDK 검색·scanner·동적 링크 검사를 포함한다. |
| Linux amd64 Docker | Debian 베이스 digest, 서명된 sid snapshot, 기본 잠금 746건과 native 전용 125건. g++/GCC 15, CMake 4.2.3-2, Ninja 1.13.2-1, Rust/Cargo 1.92.0 계열의 정확한 Debian 버전·크기·SHA는 잠금 행에 있다. ORT 1.25.0 NuGet SHA-512, WHEP 0.14.4와 Cargo.lock도 고정한다. | [Docker 재구성 절차](../packaging/linux/README.md)에 따라 입력을 취득하고 linux/amd64·오프라인 빌드·`check-image.sh`의 ELF·플러그인·링크·이미지 digest를 확인한다. native는 별도 승인 tar와 추적된 `probe.py`가 필요하다. 모델과 운영 DB·미디어를 빌드 컨텍스트에서 분리한다. |
| 모델·fixture | YOLO11n은 Ultralytics v8.4.0 URL·SHA 및 COCO 라벨 생성 정의가 기본 설치기에 있다. SigLIP2는 Google revision `75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2`, 원본·tokenizer·encoder 확인값과 변환 도구 버전을 사용한다. | [모델 준비기](../scripts/internal/prepare_v430_siglip2.py)의 bootstrap, assets, sentencepiece, export, verify와 [고정 검색 fixture](../scripts/fixtures/v430-siglip2-retrieval.json)를 사용한다. 권리 확인을 마친 [자산 정의](sample-fixture-provenance.md)와 [고지](../THIRD_PARTY_NOTICES.md)를 보존한다. 설치본·변환 캐시의 Git 배포를 허용하지 않는다. |

사설 SDK 입력은 버전 릴리즈의 담당 보관자에게 접근 권한을 받아 복원한다. macOS 사설 원본 목록의 SHA는 **공급 파일**의 지문이며 설치 prefix의 Identity와 구별한다. ORT source는 manifest의 Git revision과 패치를 대조한다. [오프라인 CMake 정의](../packaging/native-memory/ort-offline-inputs.cmake)의 12개 소스와 패치 후 바이트까지 확인한다. 공개된 11개 ORT 보조 입력의 URL·SHA만으로 나머지 ONNX 소스, Cargo/Skia 전체, Meson 설정 및 승인된 ABI 예산의 복원이 입증되지는 않는다. 공개되지 않은 입력의 원본·권리·도구 버전·접근 및 복원 검사를 비공개 보존 기록에 결속한다. 개인 경로와 패키지 본문은 공개 Git에 넣지 않는다.

Phase 0에서 Linux SDK tar는 2,045,880,320바이트와 SHA-256을 직접 확인했다. macOS의 Rust 공급 입력은 아래 순서로 복원한다.

#### v4.6.0 GStreamer 1.28.1 수명 패치

동결 릴리즈를 복원할 때 해당 릴리즈의 조립기와 입력 지문을 사용한다. v4.6.0은 별도 소스 사본과 빈 설치 prefix를 사용한다. [패치 SHA-256](source-archive-inputs.json)의 `upstreamPatches`와 파일을 대조한다. 아래 명령은 기존 플랫폼별 공급·프로젝트 패치를 적용한 뒤, `install-media-sdk.sh` 전에 실행한다. `GST`는 단일 GStreamer 소스 루트이며 `REPO`는 제품 checkout의 절대 경로다. 조립기가 적용 결과를 역방향 검사한다.

```bash
patches="$REPO/packaging/native-memory/patches"
git -C "$GST/subprojects/gstreamer" apply "$patches/gstreamer-1.28.1-lifetime.patch"
git -C "$GST/subprojects/gst-plugins-base" apply "$patches/gst-plugins-base-1.28.1-lifetime.patch"
git -C "$GST/subprojects/gst-plugins-good" apply "$patches/gst-plugins-good-1.28.1-lifetime.patch"
if [[ "$(uname -s)" == Darwin ]]; then
    git -C "$GST/subprojects/gst-plugins-bad" apply "$patches/gst-plugins-bad-1.28.1-lifetime.patch"
fi
```

Darwin arm64는 [복원 입력](../packaging/native-memory/restore-inputs.json)의 `macOSGio`에 기록한 두 소스를 준비한다. `MEDIA_SERVER_GLIB_ARCHIVE`에는 GLib 2.86.4 tar.xz, `MEDIA_SERVER_GLIB_PATHS_PATCH`에는 Homebrew 치환 전 diff의 절대 경로를 지정한다. [설치기](../packaging/native-memory/install-macos-gio.sh)는 해시를 확인하고 경로 패치와 macOS 네트워크 모니터 패치를 적용해 GIO만 사설 prefix에 설치한다. 고정 Homebrew 라이브러리와 공개 심벌을 대조하고 [결속 도구](../packaging/native-memory/bind_macos_gio.py)로 GIO를 참조하는 모듈의 사본을 연결한다. 원래 SDK와 Homebrew 설치는 읽기 전용이다. 배포 전 scanner와 실제 로드 경로를 확인한다. GIO 모듈 경로나 dyld 경로를 외부에서 덮어쓰지 않는다.

양 플랫폼은 Soup HTTP source의 retry 동기화 객체를 인스턴스 초기화와 최종 파괴에 결속한다. Darwin은 Soup와 adaptive demux가 같은 사설 libsoup를 연다. 공통 패치는 로그 컨텍스트와 RTSP 연결의 생성·최종 파괴에 mutex 초기화와 정리를 짝짓는다. 연결 재사용 중의 close에서는 잠금을 유지한다. AppleMedia는 macOS 형식 목록을 caps에 복사한 뒤 임시 배열을 반환한다. macOS는 아래 조립 프로필의 도구·옵션과 의존성 잠금을 유지한다. 재사용할 오프라인 소스와 캐시는 소유 사본에서 확인하고 이전 prefix 접근을 차단한다. Linux 사설 프로필은 공통 패치를 포함해 새로 조립하고 tar·이미지 지문과 실제 잠금 구현을 확인한다. 각 플랫폼에서 패치 후 소스, 조립 명령, 설치 파일·링크 목록, scanner·플러그인·제품의 실제 로딩과 제품 SDK 결속을 해당 후보에 기록한다.

#### macOS GStreamer Rust 공급 입력 복원

1. [복원 manifest](../packaging/native-memory/restore-inputs.json)의 `macosRustInputs`를 사용한다. 보관자에게 `reconstruction.privateRecord`의 읽기 권한을 받아 두 아카이브를 새 전용 경로에 복사한다. GStreamer 소스는 `releaseSource.url`에서도 재취득할 수 있다. `wc -c`와 `shasum -a 256`으로 전체 바이트를 확인한다. 소스는 `sourceArchiveSha256`의 원래 SHA를, Rust 재구성본은 별도 `reconstruction.sha256`을 적용한다. 과거 Rust 묶음의 지문은 `historicalBundle.name`으로 조회한다.
2. 소스를 새 작업 경로에 풀어 최상위 디렉터리의 내용을 GStreamer 소스의 `subprojects/gst-plugins-rs`에 배치한다. workspace `Cargo.lock`을 `releaseSource.workspaceLockSha256`과 대조한다. WHEP/WHIP 0.15.0은 이 workspace의 잠금·Meson wrapper·macOS용 패치를 함께 사용한다.
3. Rust 묶음을 빈 경로에 풀고 `memberList` 자체의 SHA와 각 파일의 SHA를 대조한다. `sdk-sources`의 arm64 Rust 1.93.1 구성품(rustc, cargo, rust-std)을 같은 전용 도구 prefix에 풀어 설치하고 cargo-c 0.10.20 macOS ZIP의 실행 파일 4개를 그 `bin`에 둔다. 이 `bin`을 PATH 앞에 두고 `CARGO_HOME`은 방금 푼 `cargo-home`, `CARGO_NET_OFFLINE=true`로 지정한다. Cargo는 포함된 registry index·cache와 Git DB에서 소스를 복원한다. 별도 vendor 치환 설정은 필요하지 않다. workspace에서 `cargo tree --frozen --target aarch64-apple-darwin -p gst-plugin-webrtchttp -e normal,build --prefix depth`로 보존한 의존 그래프와 대조한다.
4. 재취득이 필요하면 고정 formula와 `toolArchives`의 URL·SHA, 사설 `registryArchiveList`에 기록된 workspace lock의 crate 916개 전부, `gitRepositories`의 5개 revision을 사용한다. 각 crate는 crates.io의 원본 아카이브와 lock checksum을 대조한다. v4.5.0에서 WHEP의 조건부 의존성을 포함한 registry 293개를 먼저 확보했고, workspace 전체에 대해 macOS arm64·Linux amd64를 지정한 `cargo fetch --locked`로 캐시를 채웠다. 재취득 명령과 검증 출력은 같은 비공개 기록에 있다. 다시 묶은 파일은 매번 전체 지문을 따로 확인한다.
5. 보존·사용 범위는 고지를 포함한 프로젝트 전용 빌드 입력이다. GStreamer Rust workspace는 crate별 MPL-2.0·MIT·Apache-2.0, WHEP는 MPL-2.0이다. Rust는 MIT/Apache-2.0 및 구성품별 고지, cargo-c는 MIT다. 916개 crate의 선언·고지 목록은 비공개 기록의 `verify/crate-licenses.json`에 있다. 여기에는 AGPL-3.0인 dssim-core 3.4.0도 포함된다. 제품에 실제 포함된 구성과 재배포 조건은 [제3자 고지](../THIRD_PARTY_NOTICES.md)에 따라 별도로 확인한다.

전체 SDK 조립 시에는 위 표의 플랫폼·ABI·FFmpeg·ORT·libnice·GStreamer 입력에 더해 macOS arm64 PDF용 Skia 0.93.0을 로컬 `SKIA_BINARIES_URL`에 준비한다. 조립기는 선택한 SDK의 clang을 Cargo host linker로 사용하고, 패치를 확인한 뒤 Meson `--wrap-mode nodownload`와 Cargo `--frozen`으로 빌드한다. 이 두 공급 입력의 복원 결과는 전체 SDK·모델의 삭제 승인에 사용할 실제 빈 prefix 인수와 구분한다.

#### macOS arm64 빈 prefix 조립

[실측 조립 프로필](assets/macos-arm64-sdk-profile.json)은 macOS 27.2.1 arm64에서 사용한 입력 지문, Apple 도구, 공유 Homebrew 경로, 단계별 명령 인수 및 별도 제품 빌드 명령을 담는다. 검사 소스와 게시 기록은 [Backlog](development-backlog.md#macos-arm64-빈-prefix-sdk-재구성)에서 구분한다.

1. `$REPO`는 검사 소스 checkout, `$ROOT`는 소유자만 접근하는 새 절대 경로다. 프로필의 두 자리표시자는 각 인수에서 치환한다. `inputs`, `src`, `prefix`, `build`, `cargo-home`, `cargo-target`, `registry`, `tmp`, `tools`, `home`, `evidence`, `product`를 분리한다. prefix와 제품 build의 초기 항목 수는 0이어야 한다. 빌드 자식에는 해당 루트의 쓰기, 명시한 Apple·Homebrew 도구와 원본 읽기만 필요하다. 기존 SDK의 설치물·제품 빌드 경로와 인터넷 fallback은 차단한다.
2. 공급 manifest와 프로필의 지문으로 전체 아카이브를 대조한다. ORT 1.25.0의 원래 formula 아카이브는 보관본에서 취득할 수 있다. Git revision `7a71bc575b189cdedea7fa2c0f87389f870bd10e`, Tree `087617c1d97663fd5fa8aeca0ac98156602d4779`에서 prefix `onnxruntime-1.25.0/`의 Git tar와 GNU gzip 1.15 `-n -6`로 재현한 284,815,553바이트도 같은 SHA였다. FFmpeg 8.0.1에는 formula 패치 `57e26caced`, `1dbbc1a4cf` 순서로 `/usr/bin/patch -g 0 -f -p1`를 적용한다. GStreamer와 libnice에도 해당 formula의 inline 패치를 적용한 후 [프로젝트 패치](../packaging/native-memory/patches)를 적용한다. ORT는 `cmake/deps.txt`가 고정한 ONNX ZIP을 포함한 12개 소스를 `src/deps/<이름>/source`에 풀고 Eigen·coremltools·flatbuffers·ONNX에 ORT의 패치를 적용한다. `ort-offline-inputs.cmake`로 패치 후 지문을 대조한다.
3. 앞 절의 Rust 복원에 더해 GStreamer monorepo의 `subprojects/gst-devtools/dots-viewer`에서 전용 Cargo로 `cargo fetch --locked --target aarch64-apple-darwin`을 입력 준비 단계에서 수행한다. 이 실행에서 추가된 45개 crate와 sparse index를 비공개 `dots-offline-overlay.tar.gz`로 보존했다(SHA-256 `ea04e1c3c4a2c8afc85208bf2e20b4fa19997ff0d07ed880156a150538f72231`). 원래 Rust 묶음에 이 보충본을 전용 CARGO_HOME 기준으로 풀 수 있다. 두 workspace의 lock 지문과 `cargo metadata --frozen --format-version 1 --filter-platform aarch64-apple-darwin`을 확인한다. 재구성본과 역사적 Rust 원본은 각자의 SHA로 유지한다.
4. Bison 3.8.2 arm64·Meson 1.9.1·Ninja 1.13.0을 소유 도구 디렉터리에 둔다. Skia PDF 바이너리는 프로필의 로컬 URL 패턴에, MoltenVK ZIP은 `src/gst/subprojects/moltenvk`에 둔다. Homebrew의 macOS 26용 시스템 pkg-config 템플릿은 소유 복사본에서 `homebrew_sdkroot`를 선택한 SDKROOT로 바꾼다. `PKG_CONFIG_PATH`의 순서는 새 prefix의 `lib/pkgconfig`, 프로필의 `cellarPkgConfig` 101개, 소유 Apple 템플릿 디렉터리다. `cellar*` 항목은 `/opt/homebrew/Cellar/` 기준이며 해당 버전의 formula·keg가 필요하다. include와 library 경로는 순서대로 `-isystem`과 `-L`로 전달한다. CFLAGS는 `-isysroot $SDKROOT`로, LDFLAGS는 `-isysroot $SDKROOT -L$ROOT/prefix/lib`로 시작한다. Meson native file의 c/cpp/objc/objcpp, 각 언어의 args/link_args, pkg-config와 ar에 같은 선택을 기록한다.
5. 조립 순서는 Native Memory(4 GiB 외부 예산), FFmpeg, 기존 `install-media-sdk.sh`의 ORT/CoreML·ICE core·WHEP 준비·GStreamer·ICE plugin·GI·동적 링크 검사다. ABI와 FFmpeg 단계에서는 언어·링커·Rust 추가 플래그를 비우고 pkg-config에 새 prefix만 지정한다. FFmpeg에는 OpenSSL의 pkg-config 경로도 추가한다. `beforeMeson`은 최초 실행 환경의 차이를 보존한다. Meson에는 보정된 `environment.AR`와 실제 Xcode 도구 경로를 사용한다. 프로필은 6 jobs, Cargo 4 jobs였고, 24 GiB 호스트에서 과거 성공한 조립 1,046.49초를 참고해 조립 상한 5,400초와 디스크 여유 하한 24 GiB를 정했다. 제품 빌드 상한은 900초였다.

6. 고정 ZIP에는 Qt Installer Framework 4.8.1(Qt 6.5.3)이 들어 있다. [MoltenVK 패치](../packaging/native-memory/patches/moltenvk-1.4.341.0-install.patch)를 적용한다. 설치 위치는 소유 소스의 `subprojects/moltenvk/sdk-1.4.341.0`, 설치기와 `--cache-path`는 Meson build의 전용 임시 디렉터리다. 설치기 오류·취소를 전파하고 세 Vulkan 헤더, arm64 MoltenVK dylib 및 두 셰이더 도구의 실행을 확인한다. [Meson 조립 단계](../packaging/native-memory/media-meson.sh)는 Vulkan을 필수로 구성하고 [컴파일 전 검사](../packaging/native-memory/check_macos_media_config.py)에서 하위 프로젝트 버전, 설치 대상, provider 원본과 목적지를 확인한다.
7. 중단 후 재개할 때는 실행 소유자·프로세스 그룹 종료, 부분 prefix 전체 지문, 성공한 단계의 입력·설치물, 원래 profile·Cargo.lock·도구·샌드박스와 남은 예산을 먼저 대조한다. 이번에 승인된 경계는 ORT와 libnice core 설치 후, GStreamer 설치 전이었다. 같은 환경에서 설치본 우선 pkg-config와 `pc_owner`로 기존 10종을 대조하고, 보존한 소스·prefix·build·native file과 43개 GStreamer 옵션으로 `finish_media_sdk`를 호출했다. 기존 media의 Meson 설정과 의존성 검색 캐시만 새로 읽고 Ninja는 유효한 오브젝트를 재사용한다. 경계·지문이 다르거나 ICE plugin 또는 전용 typelib 설치가 이미 시작됐으면 이 재개 절차를 적용할 수 없다.

8. 조립 직후 prefix의 실제 파일(상대 경로, 모드, 크기, SHA-256)과 심링크(상대 경로, 원래 링크 문자열)를 보존한다. arm64 Mach-O의 실제 파일명으로 SDK 버전·최소 OS·install name·load commands·rpath를 기록한다. 보관자의 승인 기준 목록과 비교하고 새 목록·관측 입력의 SHA를 해당 설치본에 결속한다. [macOS 복원 경로 판독기](../packaging/native-memory/check_macos_restore_paths.py)에 기준과 현재 관측을 아래 순서로 전달한다.

   ```sh
   python3 -B packaging/native-memory/check_macos_restore_paths.py "$PREFIX" "$REFERENCE/baseline.json" "$RUN/macho.json" "$RUN/installed.json.gz"
   ```

   `baseline.json`에는 비교한 SDK의 `prefix`, 실제 파일·링크 목록 `rows`, 실제 Mach-O 목록 `mach`, 패키지 `versions`가 들어간다. 현재 설치본의 두 목록은 같은 실행에서 수집한다. 원래 수집기 `inspect_sdk.py`와 입력·출력 지문은 비공개 조립 보존본에 있다. `inventory(prefix)`의 JSON을 gzip으로 보존하고 `layout(prefix, rows)`로 Mach-O 목록을 만든다. ABI 별칭은 링크와 목적지를 확인한 뒤 실제 파일 키로 비교한다. pkg-config는 실제 선택된 .pc를 등록 하나와 대조하고 [기존 경로 판독기](../packaging/native-memory/pkgconfig_path.py)로 `${pcfiledir}/../..`를 해석한다. 외부·중복·깨진 등록이나 ABI 공급자 충돌은 실패다.
9. 빈 Registry에서 새 Scanner, 필수 팩토리 44개와 WHEP·WHIP·Vulkan, ORT provider 및 전용 typelib의 shlib를 확인한다. blacklist는 모듈 이름·초기화 실패 원인·필수 팩토리와 전체 기능 목록에 미친 영향을 비교한다. 이번 SSIM은 같은 dylib에 `gst_plugin_load_file()`을 적용해 일반 초기화에서 거부되고 `gst_validate_init()` 후 로드되는 것을 확인했다. [v4.1.0 증적의 S05 종료 선행 3/3 절](release-evidence-v410.md)
10. 통합 검사 통과 후 고정 SentencePiece를 소유 도구 경로에 정적으로 설치한다. 프로필의 제품 명령을 별도 빈 build 경로에서 실행하고 `compile_commands.json`, `link.txt`, CMake cache의 실제 라이브러리, arm64 load commands 및 전이 링크를 대조한다. 빌드가 생성한 `media_server.native-sdk`의 prefix·제품 SHA·SDK 결속 지문을 [결속 검사](../packaging/native-memory/binary-binding.cmake)의 `MODE=check`로 확인한다. 이 절의 인수 결과는 위 프로필과 [Backlog](development-backlog.md#macos-arm64-빈-prefix-sdk-재구성)에 기록한다.

Linux 사설 프로필의 [빈 빌더 복원 절차](../packaging/linux/README.md)는 보존 SDK tar와 잠긴 vendor, 소스 SHA, cgroup v2 상한을 제품 이미지에 결속한다. 실제 버전별 인수 결과는 [Backlog](development-backlog.md)에 기록한다. SigLIP2는 기존 8 GiB workspace 상한과 모델 변환 비용, Linux 사설 빌드는 기존 6 GiB/1 job 설정과 tar·이미지 공간을 계획에 반영한다.

[종료 정리 정책](release-policy.md#버전-종료-후-개발-환경-정리)과 [파일 정리 계획 도구](../packaging/version_cleanup.py)를 따른다. 변경 시 오프라인 합성 계약은 `python3 -B packaging/test_version_cleanup.py`로 실행한다.

### macOS에서 ENV-2 임시 경로 확인

로컬 bare 저장소도 `git clone --bare`와 `git ls-remote`에서 `git-upload-pack`을 호출한다. Apple의 `/usr/bin/git`과 `/usr/bin/git-upload-pack` 실행기는 도구를 찾으며 `$TMPDIR/xcrun_db`를 쓴다. 실제 Git을 임시 `bin/git`에 링크하면 Git이 그 위치에서 helper 디렉터리를 계산해 시스템 실행기를 다시 선택할 수 있다.

저장소 루트에서 아래 명령을 실행한다. 도구를 찾는 동안에는 이번 실행이 소유한 `tools`를 사용한다. 그 뒤 Node·Python·Git의 모든 자식에게 검사 대상인 `fixtures`를 전달한다. 로컬 중단은 해당 검증의 전경 프로세스 그룹에 전달한다.

```bash
bash <<'ENV2'
set -eu
umask 077
area=$(mktemp -d "${TMPDIR:-/tmp}/mediaserver-env2.XXXXXXXX")
trap 'status=$?; rm -rf -- "$area" && test ! -e "$area" || exit 1; exit "$status"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$area/tools" "$area/fixtures"
export TMPDIR="$area/tools"
unset GIT_EXEC_PATH
native_git=$(/usr/bin/xcrun --find git)
upload_pack=$(/usr/bin/xcrun --find git-upload-pack)
SDKROOT=$(/usr/bin/xcrun --sdk macosx --show-sdk-path)
GIT_EXEC_PATH=$("$native_git" --exec-path)
test "$GIT_EXEC_PATH/git" -ef "$native_git"
test "$GIT_EXEC_PATH/git-upload-pack" -ef "$upload_pack"
export SDKROOT GIT_EXEC_PATH PATH="$GIT_EXEC_PATH:$PATH" TMPDIR="$area/fixtures"

status=0
node --test --test-name-pattern='^ENV-2 ' scripts/internal/documentation_contract.test.mjs >"$area/result" 2>&1 || status=$?
cat "$area/result"
test "$status" -eq 0 || exit "$status"
grep -Fq 'python3 -B packaging/test_version_cleanup.py — 8 tests passed' "$area/result"
python3 -B - <<'PY'
import os
entries = os.listdir(os.environ["TMPDIR"])
if entries:
    raise SystemExit(f"ENV-2 fixture directory is not empty: {entries!r}")
print("ENV-2 fixture entries: 0")
PY
ENV2
```

공백 판정은 Node가 자식을 회수한 뒤, 상위 실행기의 종료 처리 전에 한다. 비정상 종료도 해당 상태로 전파하고 종료 처리에서는 `mktemp`로 확보한 전용 루트만 반환한다.

## v4.5.0 동결 산출물

아래 표는 제품 소스 `bdb97442`에서 수행한 macOS 공식 검증과 당시 Linux 이미지 검증의 대상입니다.

| 대상 | SHA-256 |
| --- | --- |
| 제품 Source (432파일) | `bdb974423b6709c8900b251655b27c62251e217719b58a7d7c16863632339826` |
| macOS 사설 SDK | `54d3036eca3f3806f698f647a80fd792fef39560f01d1e0cd58dcbd3ff820a5e` |
| macOS 제품 Binary | `327da64da84095b975e64e56a2bf213fa22aa7de1e30ca910cb22943fd5b60f4` |
| macOS 정적 Archive | `18afbb4e1bf985df8e8d87ff4f63ffe390ab1431d0ff44fc273049c1e44b3776` |
| Linux native-sdk.tar | `d5f137f50fcfa05cbc9feb284cc82ff66b79b71f086aa61627c0fa2120556e87` |
| linux/amd64 제품 ELF | `feafaf0083e65a61337e94642b33409ecca39df27cffeb4117e5862ed091f672` |
| OCI index | `43c3a1219c0bb267f90e904757b1fdf9395f81de549410f84f5c46eaec5a8e01` |
| 이미지 config ID | `d566429534dc9d62d12ec083b5fcfa2c67d8eef37f2e49c4f0c7ba46670d9575` |

macOS ENV12는 사설 SDK의 빈 Registry 검색을 검증했다. Linux는 SDK 설치본, 제품 ELF 및 이미지의 실제 로더와 사설 Scanner 결속을 검증했다. 두 Scanner 병행은 macOS 전용이다. Native x86-64 실행은 미검증이다. [검증 결과](release-notes-v4.5.0.md#검증과-배포-경계)

최초 관리자 설정·녹화 판독기 교정에서는 제품 파일 432개 중 5개가 바뀌었다. 이어진 검색 권한 표시 교정에서는 같은 432개 중 UI 스크립트를 담은 C++ 파일 1개가 바뀌었다. 화면 전체의 권한 회수 교정도 같은 UI 파일 1개를 변경했다. 세 제품은 위 표의 macOS·Linux 사설 SDK를 재사용했다.

| 산출물 SHA-256 | 최초 설정·판독기 교정 `aea5dbd6` | 검색 권한 표시 교정 `3852ff88` | 화면 권한 회수 교정 `6161c9ce` |
| --- | --- | --- | --- |
| 제품 Source | `edfb091146734e445f929dc67e41b47ad9a4153d0e4c88842be6030a639e5797` | `83ca418c067e4d43307a5e3381d7dd1e9f7fd15cbef9a9c5dbfa4b12188929a5` | `4cdbd89d340d6da2f10a4aaeb6f0f382f3b42947e51c4fb5ba850b38e59529a5` |
| macOS Binary | `28c286f2fc0ec5ae1076f24c1da570c22609e35430513b142c348c059fe0c180` | `147270d46992092ecbf58ecc41d7f0fe687cfff3853401b889462d8f57ab4626` | `646ce805406a47882ed1fbc7ca169e534d48754110840d89d7f54b1d5fc68a92` |
| macOS 정적 Archive | `1e3de19e3ad6ea9ec7bb9a33d7be75987172ae4a7d6da8e809f892f7e04b16c0` | `69e17a4313589070e73a64a5cc87122fdf82c06a3be18a848c5f5d1d195fe89b` | `5bc1a87726db5bee32a8510d98ac7b1fbd91f6e0e6c1ac3a386347c3725ebbd1` |
| Linux 제품 ELF | `60fc6cd997776f0b7f1842c64f904f1ac8b27aabc085bb7fc75be4ea2b19b683` | `645ff4c846bd86dc8d149cc5d529b2e90830e2a60e877cc07e4feb139393b788` | `7d3aade2e1c053b71d8c0203b74884773fe163938f67ab49698f48bd1a8424ad` |
| Linux OCI index | `d8f9507caada0d68b0da264452fcea08e15df1338b52999c068f4aade680a22a` | `01cd0bb55726348f872d80804f721d72ed14a2e8837c9b216b515bcd9f07b92e` | `8f2f01b06e6ff7e64d49c1e3facc1ac17d93a53f5db74ada5ab0415a87e3db3f` |
| linux/amd64 manifest | `f34eb826aa5f175e9ed726756be135ef4c88e4582fff79ffc48c790dd5812661` | `97146953b80e4effbae0f3094ddc400d426027d285138df7ddd484fd24fc3e3d` | `3befdb8f764da0a00dfc791b89745ff266100803b9091688ef644657b63bc348` |
| 이미지 config | `197a8677dbb5b0f7d4161e54387ed2f832e744ff6127d56d26ebab1757bf7bda` | `e938ee406cb3cd51d29d15bbdb0d32cc28d626a1d63cbacba32b59e68476db26` | `ce301db8d00229870180632c1b72aedd16f642847e160d8aa5ed55cc7eae5ec3` |
| 비공개 로컬 전송용 아카이브 | `942bcb408006c4b84b8be9884d866471aa360c787703c4fb6cd04d89c3134e8b` | `d5f7c4235591becae9575fa1533ccbb76dd7871953b18cb7572c5f84e21ebfac` | `7091e0059e05c60532888009c189a48c025013edee44d0b93203910936b54568` |

검색 패널 교정 제품의 로컬 전송용 아카이브는 868,484,608바이트이며 화면 전체 교정 제품은 868,486,144바이트다. 아카이브에서 amd64 manifest, config와 계층 18개의 지문을 대조했다. Native x86-64 호스트에서의 수신과 실행은 미검증이며 v4.5.0 출시 필수 조건에서 제외됐다.
