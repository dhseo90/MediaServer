# MediaServer Linux Docker 빌드와 배포 구성

이 디렉터리는 Candidate 루트의 CMake, `src/`, `include/`를 그대로 사용한다. Linux/amd64가 우선 빌드 대상이다. Linux/arm64를 배포 대상으로 선택할 때는 해당 아키텍처에서 이미지 링크와 실제 제품 동작을 별도로 확인한다. 검증 상태와 실제 출력 식별자는 이 Candidate에 대응하는 Evidence에 기록한다.

## 빌드 입력과 명령

Candidate 루트에서 Python 3.11 이상과 Docker Buildx를 사용한다. 입력 디렉터리는 현재 사용자가 소유한 빈 디렉터리로 준비하고 다른 사용자가 수정할 수 없게 한다. 처음 준비할 때는 HTTPS로 고정된 입력을 가져온다. Debian 서명과 SHA256, Microsoft 패키지 SHA512, Rust 패키지 체크섬을 검증한다. 이미지의 패키지 설치·컴파일·링크 단계는 네트워크 없이 수행한다. 처음 사용하는 빌더는 고정 digest의 Debian 베이스 이미지를 가져올 수 있어야 한다.

```sh
VENDOR_DIR="$(mktemp -d)"
python3 -B packaging/linux/fetch_inputs.py "$VENDOR_DIR" amd64
docker buildx build --platform linux/amd64 --network none \
  --build-context "vendor=$VENDOR_DIR" \
  --file packaging/linux/Dockerfile --tag mediaserver:local-amd64 --load .
```

Debian sid 2026-03-10 스냅샷과 멀티아키텍처 베이스 digest를 고정했다. 두 아키텍처의 잠금 파일은 빌드·실행 패키지의 합집합을 기록한다. GStreamer Core, `videoparsersbad/h264parse`, `isomp4/mp4mux`는 제품의 Recording File Evidence 계약에 따라 모두 1.28.1이어야 한다. WHEP 소스는 `gst-plugin-webrtchttp` 0.14.4와 그 Cargo.lock을 사용한다. 최종 이미지의 플러그인 등록 및 동적 링크 검사는 서버를 시작하지 않는다. 설치 패키지, 링크 목록, 팩토리 목록과 제품 링크 해시는 빌드 성공 시 이미지의 `/usr/share/doc/mediaserver/`에 들어간다. 이 절차가 고정하는 것은 입력과 버전이다. 서로 다른 빌더의 결과가 바이트 단위로 같은지는 별도 관측이 필요하다.

일반 제품 프로필은 GStreamer, ONNX Runtime 1.25.0 CPU, SigLIP2, SentencePiece, Pango/Cairo, SQLite, libsodium, OpenSSL을 요구한다. YouTube 실험 기능은 기준 Candidate 설정과 동일하게 꺼져 있다. GPU 실행 공급자를 선택하거나 초기화하는 옵션은 이 패키지에서 추가하지 않는다.

### 사설 메모리 SDK 이미지

v4.5.0 사설 프로필은 승인된 오프라인 Debian 입력 871개(기본 잠금 746개와 `debian-native-amd64.supplement.json` 125개), 동결 `native-sdk.tar`, `native-runtime-packages`를 사용한다. 기본 프로필의 입력 준비만으로는 사설 프로필이 완성되지 않는다. 명명된 `vendor` 컨텍스트 루트에 tar 및 이 디렉터리의 런타임 패키지 목록을 두고, 서명과 잠금 지문을 대조한 패키지 저장소를 `vendor/debian`에 둔다.

새 전용 입력 디렉터리에서 `python3 -B packaging/linux/fetch_inputs.py "$VENDOR_DIR" amd64 --native`로 기본·보충 잠금을 함께 준비한다. `packaging/linux/native-runtime-packages`는 vendor 루트로 복사한다. 승인된 저장소에서 아래 SHA-256의 tar를 인계받아 `native-sdk.tar`로 두고 전체 바이트를 대조한 뒤 private 프로필 빌드를 시작한다. 인터넷 입력 준비기는 이 tar를 내려받지 않는다. 기본 stock 경로는 위 명령 그대로 746개 잠금을 사용한다.

동결 SDK SHA256은 `d5f137f50fcfa05cbc9feb284cc82ff66b79b71f086aa61627c0fa2120556e87`다. 공식 이미지 설정은 `--platform linux/amd64 --network none --resource memory=6g --resource memory-swap=6g`, `BUILD_JOBS=1`, `MEDIA_SDK_PROFILE=native`, `NATIVE_SDK_SHA256` 및 `PRODUCT_SOURCE_SHA` 빌드 인자를 사용했다. 빌드 컨텍스트는 저장소 루트이며 사설 SDK의 설치 위치는 `/opt/mediaserver-sdk`다.

교정 제품 커밋 `aea5dbd6`의 이미지 빌드에는 SHA-256 `06216edbf7774c9542a82b8f946836165c214b9ce0fc46a558f7f408578c43d3`의 `probe.py`를 사용했다.

검증한 Docker 이미지는 [제품별 OCI index·amd64 manifest·config 및 전송 아카이브](../../docs/development-guide.md#v450-동결-산출물)로 식별한다. 이 이미지의 Native x86-64 혼합 부하, 세대 중첩, 격리 OOM, 녹화 보호 및 재시작 복구는 미검증이다. v4.5.0의 Linux 출시 조건은 기존 Docker 검증 범위까지다.

## 모델과 상태 저장

Compose가 요구하는 변수는 `MEDIASERVER_IMAGE`, `MEDIASERVER_MODELS`, `MEDIASERVER_MEDIA`다. 각각 로컬 이미지 이름, 준비한 모델 디렉터리, 입력 미디어 디렉터리를 지정한다. 두 경로는 호스트에 미리 존재해야 하며 읽기 전용으로 연결한다. 이미지 작업 디렉터리는 `/opt/mediaserver`다.

| 컨테이너 경로 | 내용과 소유 계약 |
|---|---|
| `/opt/mediaserver/models` | 기본 YOLO 모델 `yolo11n.onnx`, `coco.names` 및 `v430-siglip2/onnx/{image,text}_encoder.onnx`, `v430-siglip2/upstream/tokenizer.model`. 준비된 모델의 제품 해시 계약을 유지한다. |
| `/opt/mediaserver/video` | 입력 미디어. 기본 파일 소스는 `sample_h264.mp4`를 사용한다. |
| `/var/lib/mediaserver` | Source, Published View, 분석 레지스트리, 사용자 DB와 이벤트 파일을 보존하는 전용 state 볼륨. |
| `/var/lib/mediaserver/recordings` | 모든 Recording/Catalog, Journal 및 해당 Store가 생성하는 미디어·DB 파일을 같은 영속 볼륨에서 관리한다. 쓰기 중인 Store의 일부 파일만 복사해 복구하지 않는다. |
| `/var/tmp/mediaserver` | 검증된 임시 모델 파일과 캐시의 별도 쓰기 볼륨. `TMPDIR`와 `XDG_CACHE_HOME`을 이 경로에 둔다. 실제 모델 준비 시 Disk/FD 여유량도 필요하다. |

실행 사용자는 UID/GID 10001이다. 기존 볼륨을 연결할 때 해당 UID의 디렉터리 접근권을 확인한다. 녹화와 Visual Search는 제품 기본값을 따르며 운영 프로필에서 활성화할 때 `MEDIA_SERVER_RECORDING_ENABLED=1`, `MEDIA_SERVER_VISUAL_SEARCH_ENABLED=1`을 지정한다. 자산, 인증 자료, 고객 미디어는 빌드 컨텍스트로 보내지 않는다. 다른 제품 환경 변수는 Compose override의 `environment`로 전달한다.

## 네트워크, 종료, 메모리

Linux 호스트 네트워크를 사용한다. 기본 바인드는 loopback이며 HTTP 8080/TCP와 RTSP 8554/TCP를 쓴다. 외부 서비스가 필요하면 승인된 호스트 인터페이스를 `MEDIA_SERVER_HTTP_LISTEN_ADDRESS`, `MEDIA_SERVER_LISTEN_ADDRESS`로 지정한다. RTP/RTCP와 WebRTC ICE는 협상된 UDP 포트를 사용할 수 있다. 이 구성은 고정 UDP 범위를 발행하지 않는다. 외부 통신은 호스트 방화벽·NAT, STUN/TURN 설정과 함께 검토한다. TURN 접속 정보는 이미지에 저장하지 않는다.

실행 파일을 직접 ENTRYPOINT로 두고, Compose의 init이 SIGTERM을 전달하고 자식 프로세스를 회수한다. 실제 종료 시 Writer Finalize, Store 재개방, PID/FD 반환은 Linux 호스트에서 관측해야 한다. 컨테이너 루트는 읽기 전용이고 추가 Linux capability는 부여하지 않는다.

cgroup v2 호스트에서는 대상 프로세스의 `/proc/<pid>/cgroup`에서 실제 cgroup을 확인한다. 해당 경로의 `memory.current`, `memory.max`, `memory.stat`, `memory.events`, 커널이 제공하는 `memory.peak`와 `memory.swap.max`를 읽는다. 이들 값은 cgroup 단위이며 제품 Owner별 Live/예약량 또는 단일 PID RSS와 따로 기록한다. `max` 표기는 숫자 0으로 환산하지 않는다. 운영 정책이 승인되면 Compose override의 `mem_limit`으로 승인값을 전달하고 실제 `memory.max`와 OOM 사건을 확인한다. 기본 Compose는 메모리 상한을 설정하지 않는다. Docker Desktop VM의 측정값은 실제 배포 호스트의 OOM·복구 근거로 사용할 수 없다.

## 배포 경계

프로젝트의 `config/bundle_distribution_policy.json`은 기본 공개 범위를 소스 배포로 정한다. libav, x264/x265, GStreamer 플러그인, ONNX Runtime을 포함한 컨테이너를 외부 배포하기 전에는 실제 산출물 인벤토리로 번들 정책·라이선스·고지 및 필요한 소스 제공 조건을 검토해야 한다. 모델은 따로 준비하고 출처·해시·라이선스를 보존한다.

사설 SDK 이미지 검증은 이미지에 복사된 제품과 SDK 전체의 지문을 빌드 기록과 대조한다. 검증한 이미지 digest로 배포하며 SDK와 실행 파일이 있는 경로에는 외부 볼륨을 연결하지 않는다.
