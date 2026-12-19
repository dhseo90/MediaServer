# 릴리즈 정책

릴리즈 담당자가 배포 범위, 검증, 기록 보존, 서명과 공개 순서를 판단하는 현행 정책이다.
권한·기록 수명의 상위 기준은 [AGENTS](../AGENTS.md), 버전 의미는
[버전 정책](versioning-policy.md)이다. 명령별 검증 방법은
[검증 정책과 명령](stream-verification.md#검증-정책)에 둔다.

## 소스와 기록된 공개 상태

아래 `release-metadata`는 이 문서의 유일한 기계 판정 원본이다.
`VERSION`·CMake의 소스 버전, 공개 진입점, 릴리즈 노트·로드맵 연결을 대조한다.
`releaseTarget`은 목표이고, `published`는 `observedAt` 당시의 공개 관측이다.
로컬 문서 검사나 문서 정리만으로 버전·관측 시각을 올리거나 현재 원격 상태를 재확인했다고 하지 않는다.

<!-- release-metadata -->
```json
{
  "schema": "media-server.release-context.v1",
  "repository": "dhseo90/MediaServer",
  "releaseTarget": "v4.6.0",
  "priorPublishedTag": "v4.5.0",
  "releaseNotes": "docs/release-notes-v4.6.0.md",
  "roadmap": "docs/v410-v49-recording-search-roadmap.md",
  "distribution": "source-only",
  "tagType": "signed-annotated",
  "published": {
    "tag": "v4.5.0",
    "url": "https://github.com/dhseo90/MediaServer/releases/tag/v4.5.0",
    "observedAt": "2026-11-30T15:13:26Z"
  }
}
```

[v4.6.0 개발 후보](release-notes-v4.6.0.md)는 미발행이며 통합 인수가 남아 있다.

v4.5.0은 서명된 태그로 발행한 Source-only Release다. [릴리즈 노트](release-notes-v4.5.0.md)에 지원 범위와 검증 결과를 정리했다.
v4.5.0 직전 릴리즈 v4.4.0의 Release ID는 403301881이며 최초 발행 시각은 2026-10-05T01:47:56Z다. 2026-10-06 관측 이후 공개 이력 시정으로 태그가 교체됐다. 현재 v4.4.0 태그 객체는 `3aa05f04f57d2a9b040dfd27d645571abccc72b8`, 대상 커밋은 `ee2471939883a32c52d67c9caf9491d45aae6b35`이며 GitHub에서 새 서명이 Verified로 표시된다. 기존 Release의 발행 시각은 유지된다.

## 배포 범위

- 기본 공개는 자체 소스와 문서, 제3자 고지를 유지한 Rust·패치·선별 자산을 포함하는 `source-only`다. 녹화 기능 미구현이나
  live-only라는 뜻이 아니다. 제품 지원 범위는 [설정 참조](config-reference.md)와 릴리즈 노트를 따른다.
- 별도 승인 전 binary/app bundle, container image, offline package를 릴리즈 asset으로 올리지 않는다.
  FFmpeg/FFprobe/libav*, x264/x265, GStreamer GPL-risk plugin, ONNX Runtime package,
  YOLO/Re-ID/VLM model binary와 생성 sample pack도 기본 업로드 대상이 아니다.
- 운영 auth store·credential·token·로그·snapshot·고객/현장 영상·운영 evidence bundle은
  공개하지 않는다. 저장소에 허용된 재현 fixture와 정제 증거의 범위는
  [공개 저장소 검토](public-repo-final-review.md), 출처는 [sample provenance](sample-fixture-provenance.md)를 따른다.
- 별도 binary/runtime/model 후보는 [배포 정책](distribution-policy.md)의 라이선스·source offer·
  attribution·model provenance·checksum 기준과 RC gate를 충족해야 한다.
  [LICENSE](../LICENSE), [NOTICE](../NOTICE), [제3자 고지](../THIRD_PARTY_NOTICES.md)를 유지한다.

## 승인과 실행 경계

[공통 개발 방법론](development-methodology.md)의 권한·게시 경계를 적용한다. 작업 브랜치의 일반 revert는 승인 범위에서 즉시 게시한다. 발행물 삭제·main 병합 취소는 별도 결정이 필요하다. 태그 교체·강제 push를 금지한다.

장시간·`verify-predev`·실제 UI 풀테스트는 명시 실행 승인이 필요하다.
ONVIF 실기기, 외부 TURN/WHEP, cloud/VLM provider, 실제 YouTube URL, 외부 알림 전송은
필요한 endpoint·credential·승인과 실제 결과가 있을 때만 해당 범위의 성공을 보고한다.
no-device·loopback·fixture·문서 gate를 실장비/외부 서비스 성공으로 승격하거나
사용자가 제외한 외부 실행을 자동으로 릴리즈 필수 항목에 추가하지 않는다.

## 출시 전 검증 판정

기능 개발에서 준비한 기존 검사를 이어서 사용한다. 변경 전후 제품·빌드 입력과 실행 세대, 원본 보존, 도구의 관측·판독·소유권 영향을 [기능별 독립 판정](stream-verification.md#현행-기능-등록과-독립-판정)에서 구분한다. 최초 결과의 귀속을 유지하고 검토된 동일 조건의 자료만 인용한다. 버전 전환으로 무관한 정의를 일괄 재작성하지 않는다. 공식 안정화·실제 UI·30분과 필수 120분은 유지한다. 단일 UI 수집, 동일 미디어 세대와 연속 측정 조건은 조합으로 대체하지 않는다. 출시·PR의 원격 대상과 CI 검사는 별도로 확인한다.

1. 현재 cut의 필수 build/Auth/media gate와 변경 기능·영향 회귀를
   [기능별 테스트 정의](project-feature-test-inventory.md)의 ID, route/control/action,
   독립 기대값과 연결해 검증한다. Auth/Role/Scope·viewer 비노출,
   API/Event POST/WebRTC/SSE/WS 계약과 RTSP/WebRTC 미디어 수명 등 영향받는 불변 계약을 확인한다.
2. 안정화, 30분, 120분, 실제 UI는 별개다. [공식 인수의 전체 수집과 재검증](development-methodology.md#공식-인수의-전체-수집과-재검증)에 따라 각 영역의 실행과 최종 자격을 따로 판정한다.
   30분과 실제 UI는 버전/릴리즈 완료의 필수 증거다. 미실행·FAIL·미확인은 blocker이며,
   이를 알고 강제 진행하라는 최신 명시 승인 없이는 릴리즈하지 않는다.
3. 120분은 사용자 지시, 현재 필수 gate, 변경 기능의 직접 매핑, 미디어 경로·source worker·
   shared stream·runtime/metadata fanout·cleanup/port 수명 변경 또는 누수/drift 신호로
   필요성을 판정한다. 실행 승인은 [검증 정책](stream-verification.md#검증-정책)의 후보·원격 ref·검사 Tree와 결속한다. 자동 선택이나 실행 플래그만으로 승인할 수 없다.
4. 기존 증거는 diff·source·환경·검증 경계로 유지/부분 무효/전체 무효/판정 불가를 구분한다.
   문서 변경마다 30분/UI 전체를 폐기하거나 과거 명령명만으로 추가 장시간 실행을 요구하지 않는다.
   반대로 공통 인증·미디어·수명·판정 경계가 바뀐 증거를 근거 없이 유지하지 않는다.
5. 최초 실패의 명령·기대/관측·exit·원출력을 보존한다. 후속 단계는 보류하고 승인 범위의
   안전한 수정과 재검증을 연결한다. timeout 확대·검사 제거·미승인 대체로 PASS를 만들지 않는다.
   미실행·부분·제외·미확인은 PASS와 구분하며 cleanup 미확인도 완료 blocker다.

실행 준비·Auth 임시 비밀번호 주입·격리 저장소·프로세스/포트 정리는
[검증 정책](stream-verification.md#검증-정책)을 따른다. 운영 계정·저장소를 검증에 재사용하지 않는다.
`./test_release.sh`는 실제 acceptance 진입점이며 승인된 전체 범위에서만 실행한다.
내부 `verify-v390-test-acceptance-bundle`과 준비 검사는 구별한다.
기존 `verify-predev --soak-minutes`와 `verify-v390-server-longrun --duration-minutes`의
30분/120분 증거는 각 실행의 승인·source·측정·실패 전파 경계로 판단한다.
`media-server.runtime-media-longrun-trigger-matrix.v1`의 정의나 runner contract PASS만으로
실제 경과시간·iteration·자원·정리 측정을 대신하지 않는다.

### 실제 UI와 대표 이미지

UI 판정은 [Policy v4](manual-ui-fulltest.md#policy-v4-증거-적격-기준)를 따른다.
`direct-browser`, `qualified-native-automation`, `hybrid` 중 실제 적격 evidence를 사용하며,
현재 source에 결속된 exact ID 전수의 조작·completion oracle·역할/scope·viewport/theme를 대조한다.
fail/notRun/unsupported/unapproved exclusion/manual intervention은 0이어야 하고,
반응형·시각·client redaction·video/overlay·accessibility·cleanup을 모두 충족해야 한다.
고정된 과거 case 개수를 현행 전수로 간주하지 않는다.

실파일의 bytes/SHA-256/type/path containment와 case·correlation 결속, image decode,
trace/payload schema 및 독립 민감정보 scan이 필요하다. PNG signature·임의 JSON·문자열 경로나
summary의 자기선언은 증거가 아니다. `verify-ui-fulltest-evidence-policy-v4`의
`policyValidationResult`와 실제 `uiFulltestPass=true`는 별개이며 과거 evidence를 소급 승격하지 않는다.

대표 이미지는 [UI 자산 안내](assets/ui/README.md)와 `config/docs_ui_assets.json`으로 관리한다.
`verify-docs-ui-assets`·`verify-v290-public-docs-assets-refresh`는 연결·정합성 검사이지 재촬영이나
실제 시각 검수·UI 풀테스트가 아니다. 교체 이미지는 viewport/control/timeline/overlay를 자르지 않고
모바일·데스크톱 가독성과 비밀·viewer 비노출을 직접 확인한다.
[시각 기준 승인 양식](ui-visual-release-baseline-approval-template.md)의 독립 검토도 생략하지 않는다.

## 버전 종료 후 개발 환경 정리

1. 자체 소스·스크립트·CMake·Dockerfile·Compose·의존성 잠금·적법한 fixture·oracle·[재구성 절차](development-guide.md#버전별-개발-환경-재구성)를 Commit·Push한다. 새 checkout에서 필요한 파일을 확인한다. 미추적·ignore 파일에만 있는 필수 코드는 먼저 적법하게 게시한다.
2. 다운로드할 의존성은 플랫폼·버전·출처·hash·권리·검증 명령으로 식별한다. 비공개 필수 입력은 승인된 별도 위치에서 실제 바이트와 접근을 확인한다. 감사·최초 실패·비공개 증거는 승인된 보존본에서 무결성을 대조한다.
3. 승인된 일반 Merge Commit, 해당 버전에 필요한 서명 Tag·Release 및 필수 검사를 마감한다. 실제 원격 main과 발행 Tag에서 해당 개발 tip과 필요한 각 개발 SHA의 도달 가능성을 확인한다. 공개 Git 트리의 실행 기록 정리는 아래 절차대로 처리하며 발행 Tag는 이동하지 않는다.
4. 실행별 기존 감독기·cleanup 결과에서 PID 세대·그룹·포트·잠금 및 출력 반환을 확인한다. 실행 소유·실패 원본 인계·복원 조건이 확인되지 않은 대상은 보류한다.
5. 소유·복원을 검증한 프로젝트 전용 설치본과 부산물은 버전 종료 시 삭제한다. 다음 버전에서는 원격 정의로 다시 구성한다. 실제 삭제 전에 담당자가 정확한 자원 목록·원격 Identity·예외·복원 근거와 삭제 승인을 대조한다.
6. 제거 후 보호 자료의 바이트·대상 부재·실제 종료 코드·남은 예외·같은 볼륨의 전후 여유 공간을 기록한다. 부분 실패·중단은 미완료다. 동시 사용이 있는 호스트의 여유 공간 변화와 삭제한 논리 바이트를 구분한다.

| 대상 | 버전 종료 시 실제 판정 |
| --- | --- |
| Git 필수 자료, 사설 원본, 감사·최초 실패, 사용자 원본·공유 자원 | 원격 Git 바이트 또는 승인된 비공개 보존본을 대조한다. 소유 불명, 유일 사본, 복원 미검증 필수 자산은 보존하고 근거·담당자 결정을 기록한다. |
| 전용 SDK·모델·변환 캐시, 빌드·오브젝트·실행 파일, 임시 녹화·DB·로그·설정 | 생성자 기록과 실제 경로·소유·장치·inode·내용을 대조한다. 설치 의존성은 같은 입력으로 수행한 복원 근거가 있어야 삭제 후보가 된다. 운영 녹화·DB·Keychain·브라우저 프로필은 보호한다. 전용 시험 프로필·Keychain은 생성 기록과 사용자 도구의 등록·해제도 확인한다. |
| Docker 컨테이너·이미지·볼륨·빌드 캐시 | 실제 Compose project/service/volume 라벨, container ID·image ID/digest, 모든 컨테이너의 mount·image 참조, 해당 buildx builder 소유를 대조한다. 정확한 ID 단위로 종료·정리한다. 다른 컨테이너의 참조, 운영 state·recording, 사용자 bind mount, 공유 builder 캐시는 보호한다. 이미지·SDK를 후속 버전용으로 이월하지 않는다. Docker 사용량은 같은 daemon에서 전후 측정한다. |
| worktree·개발 사본 | `git worktree list --porcelain`의 등록 경로·HEAD와 작업 트리·untracked·upstream을 확인한다. 미게시 작업과 독립 증거 보호 후 승인된 해당 worktree만 정상 해제한다. 공유 Git 객체·사용자 홈·시스템 데이터는 보호한다. |

**파일 계획과 결과 대조.** 전용 루트 하나마다 [version_cleanup.py](../packaging/version_cleanup.py)를 사용한다. 계획 JSON과 생산·복원 기록은 해당 루트 밖에 비공개로 둔다. 담당자가 고정한 계획 SHA-256을 별도로 전달한다. `git fetch`로 발행 객체를 준비한 checkout에서 도구가 실제 origin의 main·annotated tag와 원격 도달성·필수 파일을 대조한다. Tag 서명과 실제 Release는 기존 published metadata gate에서 확인한다.

```sh
python3 -B packaging/version_cleanup.py "$PLAN" --plan-sha256 "$PLAN_SHA" > "$BEFORE"
python3 -B packaging/version_cleanup.py "$PLAN" --plan-sha256 "$PLAN_SHA" \
  --before "$BEFORE" --before-sha256 "$BEFORE_SHA" --cleanup-exit "$CLEANUP_EXIT"
```

계획은 `version, tip, root, definitions, resources`를 담는다. `definitions`에는 이 버전에서 추가로 필요한 Git 상대 경로를 넣는다. 각 자원은 `path`(루트 상대)와 `kind`로 구분한다. `source`는 원격의 실제 파일 `definition`을 지정한다. `private-input, evidence, shared`는 보호한다. `byproduct, dependency`는 같은 사용자라도 독립 생성 기록을 요구한다. `consumer`와 `producer: {file, sha256}`에서 읽은 원래 `version, root, path, kind, consumer, identity`가 일치해야 한다. `identity` 필드는 장치 `dev`, inode `ino`, 타입 포함 POSIX `mode`, 파일 또는 정렬된 하위 경로·모드·내용의 `sha256`이다. 생성 시점의 전용 경로·도구 출력과 소유 근거를 확인한다. 삭제 시점의 자기신고만으로 receipt를 만들지 않는다.

`dependency`에는 `restore: {file, sha256}`도 필요하다. 실제 복원 검사의 기록은 `release, resourceSha256, result=restored-and-verified, source, license, platform, verification, recipe, recipeSha256, access`로 해당 설치본과 원격 정의에 결속한다. `access=restricted`이면 루트 외부의 적법한 `privateInput, privateInputSha256`도 대조한다. 기록의 생성 주체·검사 이력과 접근 승인은 담당자가 고정할 때 확인한다. [합성 사용례](../packaging/test_version_cleanup.py)에 두 형식이 있다.

계획은 후보·보호·보류만 산출한다. 등록 밖의 항목·중첩 보호 경로·공유 링크·원격 누락·복원 근거 누락이 있으면 승인용 계획이 닫힌다. 실제 삭제는 별도 승인 후 자원 소유 도구에서 수행한다. 파일 도구는 Docker daemon, Keychain 등록 상태, 실행 프로세스나 Git worktree를 삭제하거나 이들의 부재를 증명하지 않는다. 이 자원들은 표의 원천 도구에서 확인한다. `docker system prune`, 광범위한 `git clean`·재귀 삭제 또는 전체 Docker 초기화를 기본 종료 절차로 사용하지 않는다.

## 실행 기록의 보존과 정리

개발 중 결과는 버전/run 단위 한 곳에 유지한다. 기본 위치는
`docs/release-artifacts/<version>/<run-id>/`이며 도구의 output 계약을 따른다.
명령·대상 source/환경·exit·개별 결과·필요한 stdout/stderr·최초 실패→재검증·cleanup을
연결한다. 실제 측정한 token/elapsed/source만 기록하고 미집계 값을 만들지 않는다.
inventory/fixture는 현재 테스트 정의이며 실행 결과 원장이 아니다. 구조화 전수 결과가 있으면
같은 표를 checklist/template/roadmap에 복사하지 않고 링크와 짧은 요약만 둔다.

사용자가 승인한 버전 마감/기록 정리 범위에서 다음 순서를 지킨다.

1. 현행 계약, 설계 선택 이유, 알려진 제한·미해결·미래 계획, 현재 fixture/golden/baseline,
   출처/라이선스를 먼저 보호한다. 상세 결과를 덜어도 현재 테스트 정의·기능 ID·명령은 삭제하지 않는다.
2. 원본이 유지되는 Git commit/ref/path에 전체 바이트로 존재하는지 읽기 전용 재조회와 hash로
   대조한다. LFS pointer·외부 링크·만료 가능한 CI artifact는 원본 전체의 Git 보존이 아니다.
   이미 보존된 바이트는 중복 archive나 보존 커밋으로 다시 만들지 않는다.
3. 필요한 비민감 자료만 별도 보존 커밋에 남기고 내용/hash를 확인한다. 정제본과 원본의 관계를
   기록하되 같은 바이트라고 하지 않는다. 큰 media/trace는 필요성·크기·경로 승인을 먼저 받는다.
4. 검증과 보존 확인 뒤, 실제 릴리즈 전에 명시된 실행 기록을 현재 트리에서 삭제하는 별도 정리
   커밋을 만든다. 최종 릴리즈 대상에는 정리 커밋을 포함한다. 보존·삭제 커밋을 squash하여
   원본 보존을 없애지 않는다. 작은 이력 색인에 버전·보존 commit·원래 경로만 연결한다.
   v4.5.0에 한해 원본·최초 실패·전체 검증 근거의 비공개 보존을 조건으로 단일 Squash 병합 예외를 승인했다. 이 예외는 실제 병합과 서명·발행 승인을 부여하지 않는다.
5. 로컬 Git 보존과 원격 보존/동기화를 구분한다. 삭제 전 원본이 있어야 하며, 없는 원출력이나
   과거 시각·모델·source·PASS/FAIL을 추정 복원하지 않는다. 실패·미실행 기록의 보존은
   제품 합격이나 릴리즈 승인과 다르다.
6. 정리 뒤 문서·보존·소비자를 확인하고 정리 커밋 본문과 간결한 보고에 남긴다. 종료된 중앙
   원장이나 `docs/archive`에 같은 실행 상세를 다시 쌓지 않는다. 새 제품 실패/추가 실행은
   결과를 먼저 보존하고 정리·완료를 다시 판정한다.

임시 경로는 최종 보존본이 아니다. 실행 전 소유 경로·프로세스·포트·정리 방법을 정하고,
성공·실패·중단 모두 필요한 정제 증거를 먼저 보존한 후 소유 대상만 정리하고 부재를 확인한다.
실행 중 자료·소유 불명 경로·symlink 외부 대상은 삭제하지 않는다. 비밀·운영/고객 데이터·
raw source URL/debug 본문은 Git에 넣지 않는다.

RC의 `rc-release-checklist`는 summary/report 생성 명령이고 `media-server-rc-gate`는
GitHub Actions artifact 이름이다. `rc-artifact-archive` 외부 보존본은 manifest/checksum으로
내용을 확인한다. CI/외부 archive 보존 여부와 위 Git 바이트 보존·정리 완료는 별도로 기록한다.
실제 RC 실행 조건과 명령은 [RC 전용 gate](stream-verification.md#rc-전용-release-gate)를 따른다.

## 로컬 준비와 명령의 의미

아래는 실행 승인이 있는 문서·메타데이터 확인 예시다. `<report.md>`/`<report.json>`은
이번 실행이 소유한 출력 경로로 지정하고 보존·정리 계획을 먼저 정한다.

```bash
git diff --check
./server.sh verify-docs-links
./server.sh verify-docs-ui-assets
./server.sh verify-release-metadata
./server.sh verify-release-closeout-helper --dry-run --report <report.md> --json-report <report.json>
./server.sh verify-release-closeout-helper --dry-run --one-shot-dry-run
```

`verify-release-metadata`의 `media-server.release-metadata-consistency.v1` 보고서는 로컬
문서/버전 검사와 `media-server.published-release-evidence.v1`의 외부 확인을 구분한다.
기본 실행의 published 상태는 `external-not-checked`다.
`verify-v400-entry-baseline`·`verify-v410-entry-baseline` 같은 호환 명령의 의미는
[검증 명령 안내](stream-verification.md#검증-정책)를 따른다.

close-out 보고서는 `media-server.release-closeout-helper-dry-run.v1`이며
`dryRun=true`, `createdTag=false`, `pushed=false`를 유지한다. 열거된 `localCommands`는
`planned-local`, `manualActions`는 `manual-not-run`이다. v4.5.0은 `--bind-pr`로 PR #80의 head·base·검사 tree를 조회하고 승인 결속을 병합 직전에 다시 확인한다. 승인된 `--approved-head`, `--approved-base`, `--approved-tree`와 일치하고 Draft가 해제된 경우에만 명시적 공개 제목과 본문을 사용하는 단일 Squash 명령을 제시한다. 발행 후에는 승인된 main SHA·로컬 태그 서명·원격 annotated object와 peeled commit·GitHub Verified/valid·Latest 및 첨부 자산 0개를 확인한다.
동반 명령을 실행하거나
PR·병합·서명·공개·브랜치 정리를 수행한 결과가 아니다.
`--one-shot-dry-run`의 `media-server.release-closeout-one-shot-gate.v1`은 순서와
첫 실패 뒤 중단하는 fail-stop 계획을 검사한다. `media-server.release-visual-baseline-automation.v1`
역시 자동화 계획이며 직접 시각 검토·독립 승인 완료가 아니다.

버전 접두사가 있는 준비 검증기의 현재 기능 ID·dispatch·동반 명령은
[기능별 정의](project-feature-test-inventory.md)와 [검증 안내](stream-verification.md)에 둔다.
여기에 과거 버전별 gate 목록과 완료 문장을 다시 복사하지 않는다.

## CI와 배포 후보

로컬 임시 사전검증 후 승인된 버전 브랜치에 일반 Commit·Push한다. 원격 SHA와 PR 검사 Tree를 확인하고 공식 검증을 해당 입력에 결속한다. 기존 실행은 제품·SDK·Runner·Fixture·Oracle 및 이미지 입력의 변경 영향에 따라 승계한다.

Preflight/static-gates/guardrails와 로컬 gate 대응은
`./server.sh verify-ci-local-gate-parity`의 `media-server.ci-local-gate-parity.v1`로 확인한다.
required Actions와 `Licensing and Artifact Guardrails`의 실제 결과를 확인하며,
로컬 정적 검사 통과로 원격 CI 성공을 대신하지 않는다.

### 기능 통합 CI와 원격 게시

단위별 필수 로컬 검증, 공개 Git 객체 검토, 일반 커밋·버전 브랜치 push와 실제 원격 SHA 확인을 마치면 게시 완료다. 계획 시 작업 ID별로 통합 경계, 대상 commit·tree, 사용자 실행 권한, 의존 작업과 필요한 검사를 정한다. 커밋 수나 세션 수를 경계로 쓰지 않는다.

| 변경 | CI 판정 |
| --- | --- |
| 문서·주석·AGENTS·Skill·일반 설정 | 필요한 로컬 검사. 원칙적으로 CI 불필요 |
| 중간 구현·일반 버그·내부 리팩토링 | 지정한 다음 기능 통합 경계로 이연 |
| 사용자 관측 주요 기능 또는 공통 SDK·ABI·빌드·아키텍처·보호 계약 | 영향받은 경계에서 승인된 통합 CI 1회 |
| Workflow·검증 gate 변경 | 변경된 실제 원격 경로의 집중 CI |
| 최종 PR·merge group·main·Release | `static-gates`·`guardrails`와 단계별 릴리즈 검증. PR의 검사 merge SHA·부모·Tree와 실제 최종 후보를 대조 |

원격 게시와 CI 상태는 별도로 기록한다. 불필요, 이연(경계명), 진행 중, 해당 SHA 성공, 실패, 대체·취소, 필수 미실행·미확인을 구분한다. 실패·취소·조회 불가면 해당 결과에 의존하는 작업만 보류한다. 동일하지 않은 후보의 성공을 승계하지 않는다. 일반 push와 매번 갱신되는 Draft PR을 통합 경계로 사용하지 않는다. 관계 검색과 제한된 교차 카메라 출현 후보의 v4.7 배치는 [로드맵](v410-v49-recording-search-roadmap.md)을 따른다. 실제 개발과 CI는 해당 단위의 승인을 적용한다.

기본 브랜치에 수동 진입점이 등록되면 `gh workflow run preflight.yml --ref <branch> -f candidate_sha=<sha> -f candidate_tree=<tree>`로 한 번 실행한다. 등록 전에는 승인된 CI 후보에 한해 원격 `ci-checkpoint/<sha>/<tree>`를 같은 SHA로 일반 생성한다. 양쪽 경로에서 첫 검사가 실제 checkout commit·tree를 대조한다. 종료 후 [임시 브랜치 정리](development-methodology.md#임시-브랜치-정리)를 적용한다. 필수 PR job은 경로 필터 없이 실행한다. 독립 실행과 공식 RC에는 후속 push 취소 정책을 두지 않는다.

기능 checkpoint에서는 공통 정적 검사와 오프라인 계약을 실행한다. release closeout·UI visual 유지관리의 산출물 리허설은 PR·merge group·main에 두고, 공개용 제한 경로의 파일만 실패 또는 main·요청된 PR 증거에서 14일 보존한다. 수락된 release baseline의 기존 45일 기준은 별도로 적용한다. RC의 공개 업로드는 SHA와 단계 outcome만 담는다. 공식 원자료는 승인된 비공개 저장과 복원 확인이 필요하다. 외부 입력에 의한 self-hosted 실행은 승인 대상이 아니며 RC의 해당 job은 보호된 main의 수동 요청에만 배정한다. 공개 저장소 runner 그룹·허용 workflow 설정도 관리자가 별도로 확인한다.

최종 PR은 `verify-release-closeout-helper --dry-run --candidate-pr <번호> --release-branch <브랜치> --approved-head <head> --approved-base <base> --approved-tree <tree>`에서 실제 두 부모·검사 tree와 GitHub Actions 앱의 두 필수 check-run을 대조한다. 조회 불가·미실행·skipped·다른 SHA면 병합을 보류한다. 버전 브랜치의 기본 병합은 일반 Merge Commit이다. 정리 전 게시했던 개발 SHA 각각에 대해 실제 원격 main을 fetch해 `git merge-base --is-ancestor <개발-SHA> origin/main` 성공을 확인한다. 과거 단일 Squash 예외의 재사용, 강제 push, Rebase Merge와 이력 재작성에는 별도 승인이 필요하다.

저장소 Actions 설정 기준은 Node.js 24, `actions/checkout@v5`, `actions/upload-artifact@v6`,
최소 Actions Runner `2.327.1` 및 `.github/dependabot.yml`이다. 이는 저장소 기준이지
공식 릴리즈 v5.1.0·v6.0.0에 해당하는 전체 커밋을 uses에 고정한다. 기본 브랜치의 github-actions 업데이트는 `open-pull-requests-limit: 0`으로 예약 버전 PR 생성을 중단한다. 의존성 변경 검토 시 원본 commit·action.yml·Runner 호환성을 대조한다. Dependabot Alerts는 활성화하고 자동 보안 업데이트는 비활성화한다. checkout credential은 저장하지 않는다. read-only permissions를 유지하고
`verify-actions-security`의 허용 action/SHA pin/local action 경계를 따른다.
실제 check-run annotation을 확보하면
`./server.sh verify-actions-security --annotations-json <annotations.json>`으로 확인한다.
warning/failure annotation은 차단하며 미조회 상태를 PASS로 쓰지 않는다. 예외가 필요하면
owner가 범위·만료일을 별도 정책으로 승인해야 하고, 도구를 임의 우회해 합격시키지 않는다.

별도 배포 후보에는 `verify-release-bundle-dry-run`, `verify-runtime-model-bundle-rc-rehearsal`,
`verify-bundle-policy --bundle-dir <release_bundle_dir>`, `dependency-snapshot --output <별도-관측-파일>`,
`source-offer-checklist --bundle-policy-report <bundle_policy.json>`,
`verify-public-repo-readiness`를 적용한다. 상세 입력과 라이선스 판단은
[배포 정책](distribution-policy.md)·[runtime/model RC](runtime-model-bundle-rc-rehearsal.md)에 둔다.
후보 생성/fixture 리허설의 PASS는 실제 배포 선택·runtime/model 포함 승인·asset 업로드가 아니다.

## 공개 순서와 서명 태그

1. 승인 범위, branch/HEAD, VERSION/CMake, remote, 미커밋 변경, 실패/미확인과 포함될
   누적 커밋을 확인한다. push 전 upstream/ahead/behind도 대조한다.
2. 필요한 제품·문서·배포 정확성 보정, 승인된 검증, 기록 보존·정리를 마치고 PR과 required
   CI를 확인한다. 단계별 승인 아래 main에 병합·동기화하고 최종 커밋을 다시 확인한다.
3. public readiness·bundle policy·required Actions를 충족한 **최종 main 커밋**에만
   `vMAJOR.MINOR.PATCH` 형식의 signed annotated tag를 만든다. push 전에 로컬 서명을 검증하고,
   push 후 대상 hash와 GitHub Verified 및 tag API `verified=true`/`reason=valid`를 확인한다.
   lightweight·unsigned annotated·GitHub UI 자동 태그는 대체 수단이 아니다.
4. 승인된 source-only GitHub Release를 생성·공개하고 실제 Latest/URL/원격 tag를 확인한다.
   아래 외부 확인을 실행한 결과 없이 공개 완료라 하지 않는다.
5. published 확인 이후에만 승인된 release branch 삭제·후속 브랜치 동기화를 수행한다.
   새 버전 개발은 별도 지시가 있어야 한다. 어느 단계든 실패하면 뒤 작업을 멈추고 이미
   생성된 commit/URL과 정지 지점을 보고한다. 외부 상태를 임의 rollback하지 않는다.

```bash
./server.sh verify-release-metadata --published --release-branch main --expected-main-sha <approved-main-sha> --report <report.md> --json-report <report.json>
```

이 명령은 공개 후 GitHub Releases list/view/latest, API `/releases/latest`, 저장소의
Releases/Latest 링크와 remote tag/branch를 실제 조회한다. 네트워크·도구·auth·remote 조회
실패는 공개 확인 실패/미확인이며 제품 runtime/media 회귀와 구분한다.
한 번 공개한 태그는 문서나 증거 수명 유지보수를 위해 옮기지 않는다. 공개 후 정리는 별도
유지보수 커밋으로 하며 제품/배포 정확성 수정을 단순 정리로 숨기지 않는다.

## 릴리즈 노트와 이전 기록

릴리즈 노트는 변경·호환/이관·배포 범위·알려진 제한과 실제 검증을 간결하게 설명한다.
source/환경·CI·Auth/미디어·UI·30분·조건부 120분·외부/실장비 결과 및 제외 사유는
해당 실행 자료로 연결한다. 실제 실행한 결과만 PASS라 쓰며 템플릿·계획·준비 검사와 구분한다.
과거 실패·사용자 제외·미실행을 새 버전의 PASS로 고치지 않는다.

이 문서에 중복되어 있던 과거 버전별 릴리즈 절차·gate 목록, v4.0 실행 기록과
v3.9.1 노트 템플릿, 버전 정책의 과거 2.x 전환·3.x/4.x 범위는 다음 원본에서 조회한다.
로컬 Git 바이트를 대조한 보존 위치이며 원격 보존을 이번에 재확인했다는 뜻은 아니다.

| 정리 대상·버전 범위 | 원본 보존 commit | 원래 경로 |
| --- | --- | --- |
| v2.8~v4.1 릴리즈 절차·결과 | `0dce856187cf665fe2da79d0f74dd36cfabf56f4` | `docs/release-policy.md` |
| v2.5~v4.1 범위·2.x 전환 기록 | `0dce856187cf665fe2da79d0f74dd36cfabf56f4` | `docs/versioning-policy.md` |

현재 미완료와 후속 방향은 [backlog](development-backlog.md) 및
[녹화·검색 로드맵](v410-v49-recording-search-roadmap.md)을 따른다.
