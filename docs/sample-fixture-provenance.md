# Sample Fixture Provenance

이 문서는 public repo에 남겨도 되는 sample 영상과 제외해야 하는 영상을 구분합니다.
기본 기준은 “운영/고객 영상이 아니라 검증 재현을 위해 생성한 fixture만 추적한다”입니다.

## 공개 가능 fixture

| 경로 | 용도 | 출처/생성 기준 | 공개 판단 |
| --- | --- | --- | --- |
| `video/sample.mp4` | 기본 file/RTSP smoke | 검증용으로 생성한 짧은 sample fixture | 공개 가능 |
| `video/sample_h264.mp4` | H.264 smoke | 검증용으로 생성한 codec fixture | 공개 가능 |
| `video/sample_h264_video_only.mp4` | audio 없는 H.264 smoke | 검증용으로 생성한 codec fixture | 공개 가능 |
| `video/sample_h265.mp4` | H.265 smoke | 검증용으로 생성한 codec fixture | 공개 가능 |
| `video/va_four_scene_sample.mp4` | 4분할 VA overlay 문서/검증 | 검증용으로 생성한 VA scene fixture | 공개 가능 |
| `video/va_sports_sample.mp4` | VA category/sample smoke | 검증용으로 생성한 sports-like fixture | 공개 가능 |
| `video/imports/va_tracking_event_1280x720_30fps_h264.mp4` | tracking/event 회귀 | 검증용으로 생성한 allowlist import fixture | 공개 가능 |
| `test/fixtures/onvif_live_import_stub.json` | ONVIF live source 지원 fixture draft 검증 | 실제 장비/credential 없는 합성 JSON fixture | 공개 가능 |
| `test/fixtures/onvif_synthetic_vendor_fixture_pack.json` | ONVIF Profile S/T vendor-style 응답 차이 검증 | 실제 장비/credential 없는 합성 JSON fixture | 공개 가능 |
| `test/fixtures/onvif_auth_method_design_matrix.json` | ONVIF Basic/Digest/WS-Security 인증 방식 설계 경계 검증 | secret/captured trace 없는 합성 JSON fixture | 공개 가능 |
| `test/fixtures/onvif_credential_store_policy_decision.json` | ONVIF persistent credential store 후속 gate 결정 검증 | secret/captured trace 없는 합성 JSON fixture | 공개 가능 |
| `test/fixtures/onvif_field_smoke_artifact_sample/` | ONVIF 현장 smoke 산출물 redaction layout | 실제 장비/credential 없는 합성 sample bundle | 공개 가능 |
| `test/fixtures/runtime_dashboard_longrun_evidence_sample/` | Runtime Dashboard longrun evidence template shape 검증 | 실제 longrun 실행 증거가 아닌 sample-only 합성 fixture | 공개 가능 |
| 68 원본 archive의 `mixed/selected/input/a-seed.mp4` 및 `mixed/selected/evidence-packages/*.evp` 내부 PNG | 68 혼합 실행 최초 실패와 완료 A6건의 제한 원자료 보존 | `ConfirmedSeed` → `recording_media_test_fixture.h`의 `Encode(30,false,false,160,90,30,30)`가 `videotestsrc pattern=ball`로 생성한 영상. MP4 28,161bytes·SHA-256 `3d2135fbf45804087aa7c2d451c92bbd29755e1cac1e487604ee43f7fbd5989d`; PNG는 해당 영상에서 실제 추출. 각 package의 원본 hash/bytes는 archive `byte-index.json`에 결속 | 운영/고객/장비 영상·credential 없는 합성 자료만 제한 보존. detector 정확도·영상 사실 검증 또는 공개 릴리즈 자산으로 사용하지 않음 |

## 공개 소스와 비공개 재현 입력

공개 소스에는 위 생성 영상 7개와 제품 설명용 UI·VA 이미지 20개가 들어갑니다. 영상은 [경로별 SHA-256](source-archive-inputs.json), 화면은 [촬영·용도 및 해시 목록](../config/docs_ui_assets.json)에 결속됩니다. 문서 화면은 프로젝트의 검증 장면과 제품 인터페이스를 보여 줍니다. 외부 장면에 대한 권리 주장이 생기면 배포 담당자가 해당 파일을 재검토합니다.

동일 track 재진입 검사의 고정 입력 `video/imports/va_tracking_event_long_1280x720_30fps_h264.mp4`는 원저작자·이용허락 확인 대기입니다. 재현 담당자는 허용된 비공개 작업 사본의 해당 위치에 보존 원본을 배치합니다. seed 준비 명령이 7,284,400바이트와 SHA-256 `24147fb07bb3a1e1f86bb41d2cce6274a6f39eb75671a299a61ca9852f37a122`를 검증합니다. 입력이 없으면 이 검사는 중단됩니다.

비공개 인수 checkout에서 저장소 루트를 작업 디렉터리로 사용합니다. `REENTRY_FILE`은 재현 담당자가 읽기 권한을 가진 원본의 로컬 파일 경로입니다.

```sh
python3 scripts/internal/provision_manual_ui_fixture.py "$REENTRY_FILE"
./server.sh prepare-manual-ui-fulltest-seed --dry-run --published-seed-baseline
```

원본이 접근 제한된 Git 보존본에만 있다면 첫 명령을 아래 명령으로 대체합니다. `PRIVATE_REPO`는 담당자가 보유한 로컬 저장소입니다.

```sh
git -C "$PRIVATE_REPO" show b23a184354c1f1da2d63ef75d8154782a9758d3e:video/imports/va_tracking_event_long_1280x720_30fps_h264.mp4 |
  python3 scripts/internal/provision_manual_ui_fixture.py -
```

준비 도구는 크기와 SHA-256을 확인한 바이트를 Git에서 제외된 정해진 위치에 게시하고, 이미 있는 파일의 내용도 대조합니다. 다른 입력이 있으면 오류로 끝나며 기존 파일은 보존됩니다. 긴 영상의 외부 전송이나 공개 배포는 별도 권리 확인 대상입니다.

v3.9.0 화면 45개와 v4.1.0 S09 화면 20개는 [종료 기록 조회](history/README.md)에 따라 원래 경로의 사본을 비공개로 보존합니다. 과거 native adapter 검사에 필요한 PNG도 같은 방식으로 제공합니다. 당시의 부분 실행과 실패 판정은 각 실행에 귀속됩니다.

## 공개 제외 대상

- `video/imports/`의 allowlist 밖 영상
- 운영/고객 영상, evidence snapshot, evidence clip bundle
- YOLO/ONNX model binary와 대형 test media
- FFmpeg/GStreamer runtime binary, package-manager cache, local auth store, log

## Historical v1.8.0 Housekeeping Gate

Historical `v1.8.0` patch에서는 dependency snapshot, visual artifact, sample fixture provenance를
release 후 상태로 다시 확인하되 runtime/model/binary bundle 범위를 열지 않습니다.

- Dependency snapshot은 release review 때 `/tmp` 산출물로 재생성해 현재 환경을
  확인합니다. `DEPENDENCY_SNAPSHOT.md`는 의도한 release 기준 변경이 있을 때만
  커밋합니다.
- UI visual artifact는 `media-server.ui-visual-artifact-retention.v1` 기준으로
  PR artifact 14 days, release baseline 45 days 보존 정책을 유지합니다. screenshot
  artifact는 검증 산출물이며 public release asset이 아닙니다.
- Sample fixture provenance는 위 표의 allowlist 안에서만 공개 가능으로 봅니다.
  새 fixture를 추가하면 실제 장비/credential/customer media가 아닌지 먼저 이
  문서에 기록합니다.
- Bundle policy는 source/doc 기본 release 경계를 확인하는 guard입니다. FFmpeg,
  GStreamer runtime package, ONNX Runtime package, YOLO model binary를 patch
  release asset에 포함하지 않습니다.

## 검증

```bash
./server.sh dependency-snapshot --stable --output /tmp/media_server_dependency_snapshot.md --json-output /tmp/media_server_dependency_snapshot.json --no-linked-libs
./server.sh verify-ui-visual-artifact-index
./server.sh verify-bundle-policy --output /tmp/media_server_bundle_policy.md --json-output /tmp/media_server_bundle_policy.json
./server.sh verify-public-repo-readiness --report /tmp/media_server_public_repo_readiness.md
```

`config/public_repo_policy.json`의 `allowedTrackedAssetPatterns`가 이 문서의 공개 가능 목록과 맞아야 합니다.
