# Distribution Policy

이 문서는 public repo, binary bundle, container image 배포 기준을 구분합니다.
Release asset 기준은 [release-policy.md](./release-policy.md)에서 함께 관리합니다.

## 기본 원칙

- 공개 Git 아카이브에는 자체 Apache-2.0 소스·문서, MPL-2.0 Rust 파일, upstream 패치, 생성 영상 7개와 문서 이미지 20개가 포함됩니다. [아카이브 자산 근거](sample-fixture-provenance.md)와 [제3자 고지](../THIRD_PARTY_NOTICES.md)를 함께 제공합니다.
- 소스 제공 체크리스트를 보고서 없이 생성하면 양식입니다. 출시용 무적중 판정에는 실제 대상에서 필수 링크 판독을 완료한 v2 번들 보고서가 필요합니다. 판독 실패·미지원 형식·누락 보고서와 정책 적중은 별도 처리합니다.
- 사설 Linux SDK에는 FFmpeg 실행 파일과 libav, ORT 1.25.0, GStreamer 및 WHEP/ICE가 들어갑니다. 이미지의 runtime 패키지 목록에는 libx264-165와 libx265-215가 있습니다. 배포 담당자는 정확한 버전·빌드 옵션·패치·잠금 입력·재빌드 방법·구성별 저작권 고지와 실제 대응 소스의 수령 방법을 확정합니다. 공개 저장소의 고지 갱신으로 기존 이미지나 과거 배포본의 내용을 변경할 수 없습니다. [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/) · [FFmpeg 배포 기준](https://ffmpeg.org/legal.html) · [GStreamer 라이선스](https://gstreamer.freedesktop.org/documentation/frequently-asked-questions/licensing.html)
- 기본 binary bundle에는 FFmpeg, FFprobe, libav*, x264/x265, GStreamer GPL-risk plugin 바이너리를 포함하지 않습니다.
- ONNX Runtime package와 YOLO/Re-ID/VLM model artifact는 기본 release asset에 포함하지 않습니다.
- FFmpeg/GStreamer runtime은 사용자 package manager 설치물로 취급합니다.
- bundle, app package, container image, offline package를 만들 때는 `./server.sh verify-bundle-policy --bundle-dir <release_bundle_dir>`를 실행합니다.
- GPL-risk runtime을 의도적으로 포함하면 별도 라이선스 검토, upstream license text, source offer, attribution을 준비합니다.
- runtime/model bundle RC policy는 현재 기준에서 `verify-runtime-model-bundle-rc-rehearsal`,
  `verify-bundle-policy`, `verify-release-bundle-dry-run`, `dependency-snapshot`,
  `source-offer-checklist`, `verify-rc-release-gate`로 확인합니다.

과거 검증 실행 압축본 123·129·130·131을 받은 분은 [실행 파일 8개의 보완 고지](licenses/recording-verification-notice.txt)에서 해당 압축본의 SHA-256과 SentencePiece·protobuf-lite 고지 전문을 확인할 수 있다. 배포 소유자는 이 4개 압축본과 해당 실행 파일의 GitHub 외 별도 배포가 없었음을 확인했다.

## 배포 유형

| 유형 | 기준 | 필수 확인 |
| --- | --- | --- |
| Source release | 해당 SHA의 Git 아카이브에 포함한 코드·패치·문서·예시 자산 및 고지 | `write-dependency-notice --check`, `verify-bundle-policy --bundle-dir <archive-dir>` |
| Local binary bundle | `media_server`와 문서만 묶음 | `verify-release-bundle-dry-run --candidate local-binary`, `verify-bundle-policy --bundle-dir <dir>` |
| Offline package without runtime/model | `media_server`, 문서, 설치 안내만 묶음 | `verify-release-bundle-dry-run --candidate offline-package`, `verify-bundle-policy --bundle-dir <dir>` |
| Runtime/model 포함 bundle | GStreamer/FFmpeg/plugin/ONNX Runtime/model까지 복사 | 별도 법무/라이선스 검토, source offer, license text, attribution, model provenance/checksum |
| Container image without runtime/model | 사용자가 runtime/model layer를 직접 선택 | `verify-release-bundle-dry-run --candidate container-root`, README에 설치 의존성 명시 |
| Container image with runtime/model | image 안에 FFmpeg/GStreamer/plugin/ONNX Runtime/model 포함 | image filesystem에 대해 `verify-bundle-policy` 실행, 위반 시 기본 release 대상 제외 |

## Container 정책

권장 container는 runtime 미포함 또는 최소 runtime image입니다.
FFmpeg/GStreamer plugin을 image 안에 넣는 경우에는 image를 binary bundle로 취급합니다.

Container release 전 확인:

```bash
./server.sh verify-release-bundle-dry-run --candidate container-root
./server.sh dependency-snapshot --stable --output /tmp/media_server_dependency_snapshot.md
./server.sh verify-bundle-policy --bundle-dir <extracted_image_root> --json-output /tmp/media_server_bundle_policy.json
./server.sh source-offer-checklist --stable --bundle-policy-report /tmp/media_server_bundle_policy.json
```

위반 항목이 나오면 기본 release 대상이 아닙니다.
의도적으로 포함하는 경우에만 `--allow-risky-runtime`으로 경고 리포트를 만들고,
그 리포트를 release 검토 기록에 첨부합니다.

## VLM 모델 artifact 경계

VLM 후보는 사용자 준비물 또는 외부 provider API로 취급하며, 기본 source release,
binary bundle, container image에는 model weight/runtime을 포함하지 않습니다.
특히 `.gguf`, `.safetensors`, `.ggml`, `.ckpt` 같은 VLM model artifact는
`config/bundle_distribution_policy.json`과 `config/public_repo_policy.json`에서
차단합니다.

VLM model artifact를 의도적으로 포함하는 배포는 기본 release 대상이 아니며,
별도 license/provenance 검토, upstream model card, checksum, attribution, provider
terms, redistribution 조건, privacy/logging/retention 검토를 먼저 완료해야 합니다.
`V200-S01`의 선택 문서는 모델명과 기준을 고정하지만 model 파일을 repo나 release
asset에 넣는 승인이 아닙니다.

## Runtime/Model Bundle RC Rehearsal

v2.1.0 `V210-S11 Runtime/model bundle RC rehearsal`은 실제 bundle release나 release
asset 업로드가 아니라 [runtime-model-bundle-rc-rehearsal.md](./runtime-model-bundle-rc-rehearsal.md)의
blocked/RC-only decision을 검증하는 단계입니다. 기본 결정값은 source-only 유지이며,
`media-server.runtime-model-bundle-rc-rehearsal-report.v1` report는
`actualBundleCreated=false`, `releaseAssetUploaded=false`,
`runtimeModelBundleSelected=false`를 보존해야 합니다.

```bash
./server.sh verify-runtime-model-bundle-rc-rehearsal \
  --report /tmp/media_server_runtime_model_bundle_rc_rehearsal.md \
  --json-report /tmp/media_server_runtime_model_bundle_rc_rehearsal.json
./server.sh verify-bundle-policy \
  --output /tmp/media_server_bundle_policy.md \
  --json-output /tmp/media_server_bundle_policy.json
./server.sh verify-release-bundle-dry-run --candidate source-only
./server.sh dependency-snapshot --stable --no-linked-libs \
  --output /tmp/media_server_dependency_snapshot_s11.md
```

`source-only-default-pass`, `runtime-model-included-blocked`,
`gpl-risk-runtime-binary-blocked`, `release-asset-upload-blocked` fixture는 실제 bundle
생성 없이 RC policy를 검증합니다. 이 PASS는 runtime/model 포함 배포 승인이나 GitHub
Release asset 업로드 완료가 아닙니다.

## Source Offer Checklist

LGPL/GPL runtime을 포함하는 배포를 선택한 경우:

- `./server.sh source-offer-checklist --bundle-policy-report <bundle_policy.json>`로 검토 문서를 생성합니다.
- 포함된 binary와 정확히 대응되는 upstream source 위치를 기록합니다.
- local build config와 configure line을 보관합니다.
- 수정 사항이 있으면 patch 또는 diff를 보관합니다.
- license text와 attribution을 bundle 안에 포함합니다.
- download page, release note, About/Notice 문서에 사용 사실을 표시합니다.
- reverse engineering 금지처럼 LGPL/GPL과 충돌할 수 있는 EULA 문구를 넣지 않습니다.
