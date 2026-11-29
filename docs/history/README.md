# 종료 기록 조회

현재 사용법·계약·미래 계획은 [문서 안내](../README.md)에서 찾습니다.
종료된 실행·검토 원본은 보존 당시 커밋의 원래 경로에 있습니다. 공개 이력 시정 전 SHA를 사용하는 아래 조회 예시는 접근이 허용된 비공개 보존본에서 실행합니다.
과거 PASS/FAIL·미실행·관측 시각은 당시 기록이며 현재 소스의 실행 결과가 아닙니다.

## v4.5.0 공개 후보의 원본 보존

버전 브랜치 원본 `b23a184354c1f1da2d63ef75d8154782a9758d3e`의 비공개 Git 보존본에서 제외 자료를 원래 경로로 조회할 수 있다. 비공개 인수 목록은 각 경로의 Git 객체, 바이트 수와 SHA-256을 기록한다. v4.5.0 실행 원본 105개를 별도로 보존한다. 동결 Inventory가 가리키는 R120에는 원본 지문과 당시 실패·미실행을 요약한 참조 파일을 둔다. 나머지 번호별 판단은 기존 문서에, 제품 검증 결과는 [릴리즈 노트](../release-notes-v4.5.0.md#검증과-배포-경계)에 남긴다. freeze 입력 7개와 승인·주석 검사에 쓰이는 Python 파일 3개는 공개 후보에 유지한다. 과거 화면 65개, 긴 재진입 영상과 이전 파일·카탈로그 검사 출력도 같은 원본에서 복원한다. 이 정리는 기존 PR·Git 객체·CI 자료의 공개 이력을 변경하지 않는다.

구버전 실행 자료 1,675파일 가운데 1,415개는 같은 비공개 보존본에 두었다. 공개 소스에는 이전 인수 자료의 무결성 묶음, 과거 UI 증거의 재사용 거부 사례, 녹화 시각·관측 입력, 고정 검사 코드와 실행 정의 등 260파일을 유지한다. 과거 원보고서나 최초 실패를 재현할 때는 당시 커밋에서 원래 경로와 바이트를 복원한다. 보존된 판정의 시점과 범위는 각 버전 기록을 따른다.

## 보존 위치

아래 보존 커밋은 원격 `v4.1.1`의 확인된 기준
`9139f023d7d1b3937aa1ae90d941874171aee10a`에서 모두 도달할 수 있습니다.
이전에 로컬 전용으로 안내했던 기록도 이 이력에 포함됩니다. 원출력에 있는
“당시 push 미수행” 등의 provenance는 수정하지 않습니다.

| 버전·자료 | 원본 보존 commit | 원래 경로 |
| --- | --- | --- |
| v3.1.0~v3.8.0 및 v4.1.0 종료 실행, 초기 v4.1.1 문서 검사 | `0f85cec7ea066ff626f7b2983f924468467c9717` | `docs/release-artifacts/` 아래 해당 버전·실행 경로 |
| 현재 설명에 통합된 과거 UI 구현 문서 13개 | `0f85cec7ea066ff626f7b2983f924468467c9717` | 당시 `docs/v220-*.md`, `docs/v230-ui-renderer-module-decomposition.md` 중 정리 목록의 정확한 파일 |
| 이전 1,622개 정리 목록·최초 실패·재검증 | `d252e1fb241ab37af0509f18eac965dbb73decda` | `docs/release-artifacts/v4.1.1/closed-record-cleanup-20260929/result.json` |
| 임시 문서 리뷰와 1단계 결과 | `ca3e76e871d05577e6d461746a8918ac618a64a5` | `docs/documentation-review-2026-09-28.md`, `docs/release-artifacts/v4.1.1/backlog-roadmap-20260929/result.json` |
| 후보 범위·핵심 기록 의존 확인 | `1cc3bea3617cf0027c6773fe60f6eeeba7f14cf6` | `docs/release-artifacts/v4.1.1/core-record-dependencies-20260929/result.json` |

이 표는 같은 접두사의 모든 문서를 삭제했다는 뜻이 아닙니다. 현행 계약·회귀 입력·
출처 자료는 유지하며, 정확한 삭제 목록은 각 정리 커밋에서 확인합니다.
이미 정리한 1,622개를 이번에 다시 감사한 것으로 해석하지 않습니다.

## v4.1.1 개발 브랜치 마감

C1 소스·구조 확인, C2 독립 검토와 C3 적용·readback·coverage/readiness의 원본은
`4944ca5a6c42598adacb34adc08fceee7a762bc6`에 보존돼 있습니다.
다음 종료 자료 17개(3,227,847바이트)는 삭제 전 해당 커밋의 전체 바이트·SHA-256과 대조했습니다.
경로는 모두 `docs/release-artifacts/v4.1.1/` 아래입니다.

| 종료 자료 | 원래 경로 | 파일 수 |
| --- | --- | --- |
| 문서 링크·manifest 쓰기 경계 | `docs-links/result.json`, `manifest-write-boundary/result.json` | 2 |
| 중앙 기록 소비자 전환·제한 보완·명령 연결 | `central-record-migration-20260929/result.json`, `limited-review-fixes-20260929/result.json`, `command-binding-fix-20260930/result.json` | 3 |
| 제한 계약·수명 수정 | `limited-2a-contracts-20260930/result.json`, `limited-2b-boundaries-20260930/result.json` | 2 |
| C1 최초 결과·소비자 정합 | `structure-c1-20260930/result.json`, `structure-c1-consumers-20260930/result.json` | 2 |
| C2 수정 전후·재검토 준비 | `c2-review-fixes-20261001/result.json` | 1 |
| C2 검토 원본 6개와 C3 적용 결과 | `c3-approval-20261001/`의 JSON 7개 | 7 |

이번 3/4 문서·버전·삭제 검사의 최초 링크 실패와 재검증 원출력은
`90dba00492584612e74b6af057d80a6d43f58e35`의
`docs/release-artifacts/v4.1.1/stage3-closeout-20261001/result.json`에 보존했습니다.
이 추가 기록 1개(32,226바이트)도 Git 바이트 대조 뒤 현재 트리에서 제거했습니다.
최종 정리 확인은 정리 커밋 본문에, 푸시 확인은 작업 보고에 남깁니다.

C3 적용 원장 4개는 `ad562b309033b9ef4d50b7501fe267da23cf6a92`에 반영됐고
현재 `test/fixtures/`의 실행·검증 입력으로 유지합니다. 상세 승인 판단은 위 C3 보존 위치에서
조회하며 과거 수정 요청을 새 승인으로 덮지 않습니다. 이 소스 검토·정합 확인은 실제 UI나
장시간 실행을 대신하지 않습니다. 공개 조건은 [릴리즈 정책](../release-policy.md)을 따릅니다.

후보 원본은 기존 `.media_server.test` 입력에 그대로 남깁니다. 적용 audit과 후보는 JSON
내용이 같지만 직렬화 바이트가 다릅니다. C3 기록은 compact 재직렬화가 원본 바이트와
일치함을 확인한 사실과 후보 원본 파일 자체를 Git에 복사하지 않았다는 사실을 구분합니다.
원본의 Git 바이트 보존을 확인하지 않은 ignored 입력은 이번 정리 대상이 아닙니다.

과거 계획·completion snapshot·회귀 fixture·출처 중 현재 검사가 참조하는 자료도 유지합니다.
예를 들어 구조 handoff 계획은 readiness의 입력이며, v3.9.0 감사·인계 문서는 현행 discovery
fixture에 연결돼 있습니다. 해당 소비자나 fixture를 바꾸는 작업은 이번 정리 범위가 아닙니다.
이력 조회가 필요하다는 이유로 삭제한 로그를 일반 검사 입력으로 되돌리지 않습니다.

## 작업 파일을 덮어쓰지 않고 읽기

저장소 루트에서 실제 보존 커밋의 원본을 조회하는 예입니다.

```sh
git show 4944ca5a6c42598adacb34adc08fceee7a762bc6:docs/release-artifacts/v4.1.1/c3-approval-20261001/result.json
git show 4944ca5a6c42598adacb34adc08fceee7a762bc6:docs/release-artifacts/v4.1.1/c3-approval-20261001/independent-decisions.c2-recheck.json
git show 4944ca5a6c42598adacb34adc08fceee7a762bc6:docs/release-artifacts/v4.1.1/c2-review-fixes-20261001/result.json
git show d252e1fb241ab37af0509f18eac965dbb73decda:docs/release-artifacts/v4.1.1/closed-record-cleanup-20260929/result.json
git log --all -- docs/v220-ui-architecture-inventory.md
git archive 0f85cec7ea066ff626f7b2983f924468467c9717 docs/release-artifacts/v3.1.0 | tar -tf -
```

파일이 필요한 경우 별도 빈 디렉터리에 추출하고 현재 작업 트리를 덮어쓰지 않습니다.
shallow clone이나 source archive에는 해당 커밋이 없을 수 있습니다. 과거 기록 조회가
불가능해도 일반 빌드·현재 테스트를 위해 과거 로그나 로컬 ignored 자료를 복원하지 않습니다.
현재 트리 정리는 Git 이력 자체의 용량을 줄이는 작업이 아닙니다.

## 중앙 기록과 backlog 종료 본문

세 원본은 보존 커밋 `68566d63b13396b359a3b493a5b7e4d8a70015d6`에 있으며
위 원격 기준의 부모 이력에 포함됩니다. 삭제·축약 전에 전체 바이트를 대조한 자료입니다.

- `docs/development-backlog.md`: 종료 개발 이력. 현재 미완료는 현행 [backlog](../development-backlog.md)에 둡니다.
- `docs/release-test-records.md`: 버전별 최초 실패·재검증·개별 실행 결과.
- `docs/release-evidence-index.md`: 당시 증거 연결과 중복 실행 요약.

```sh
git show 68566d63b13396b359a3b493a5b7e4d8a70015d6:docs/release-test-records.md
git show 68566d63b13396b359a3b493a5b7e4d8a70015d6:docs/release-evidence-index.md
git show 68566d63b13396b359a3b493a5b7e4d8a70015d6:docs/development-backlog.md
```

원문의 절 제목과 기능 ID로 검색합니다. 과거 `approved`/`closed`는 당시 상태이며,
일반 회귀는 현행 정의와 출처가 있는 fixture를 사용하고 이 원장을 자동 복원하지 않습니다.

## v4.1.1 릴리즈 재시도 원본

다음은 릴리즈 재시도와 후속 녹화·진단의 Git 보존 위치다. 각 기록의 PASS·FAIL·부분 실행을
구분하며 표에 있다는 사실만으로 실행 성공이나 공개를 뜻하지 않는다.
경로는 `docs/release-artifacts/v4.1.1/` 기준이다.

| 자료 | 보존 commit | 원래 경로 |
| --- | --- | --- |
| 최초 acceptance 실패 원본 18개 | `a24988c6a0d0a44208edd9039f1f5d84bc88e4ea` | `test-acceptance-current-final/` |
| 주석 보정 확인과 157개 자체검사 실패 원본 3개 | `1a77dd0f131829a43424c39f33bf5dcb586c1c4a` | `comment-resume-20261001/` |
| 입력 대역·현행 문서 연결 수정, 970개 자체검사, 37개 독립 판단과 결속 원본 30개 | `ad8e58557746deea81fcebc9756c4ed718b369fe` | `fixture-resume-20261001/` |
| 재시도 acceptance 실패·기본 녹화 저장소 생성·정리 원본 60개 | `74dd820fbebcfeafe69462e23d82873509dd0251` | `test-acceptance-current-final/` |
| 현재 입력·자식 녹화 격리 보완, 14개 독립 판단·재검토와 결속 원본 89개 | `3f1b10336e068c587138c3747fb8135dd4a76954` | `input-isolation-resume-20261001/` |
| script inventory 중단의 acceptance 원본 55개 | `a7144f6ef9a41057fb478dc900dbe10247472cd1` | `test-acceptance-current-final/` |
| 종료 로그 독립 분류 수정·집중 검증·출력 정리 후 확인 21개 | `f2547831bef8c2822a2f2ceff2e075e31b4cc989` (최초 보존 `a0f45b8b42ab0b41a35b309758e4cfefca7612fb`) | `script-inventory-resume-20261001/` |
| 30분·UI 424개 실행 후 Policy 문구 검증 실패 원본 4,620개 | `864b4c9cfe8683c6b81f9e5e3628701cfc93553f` | `test-acceptance-current-final/`의 `preservation-manifest.json`과 대응 보존 파일 |
| 체크리스트 문구 보완의 기본 검사·결속 불변·이전 출력 정리 확인 11개 | `0478d1274d3e12cfbe87a138ebdaab9a57ece61a` | `policy-wording-resume-20261001/` |
| 30분·UI 424개·Policy 통과 후 120분 선행 codec probe timeout 원본 4,640개 | `f46f941002ff7d4df8055b47e58723cf1dc521b1` | `test-acceptance-current-final/`의 `preservation-manifest.json`과 대응 보존 파일 |
| HTTP 단독 미재현 진단 9개 | `473d92a5f6261b7e9214db7c404995f8aa5feba1` | `codec-opus-diagnosis-20261001/` |
| 같은 서버 선행 6개 source 이력 포함 미재현 대조 24개 | `c56f471b85a32ea5e9572e291004147470fa195b` | `codec-opus-history-comparison-20261001/` |
| 일반 acceptance PASS·녹화 최초 링크 FAIL 및 대조·정리 4,703개 | `0cfc7cc0d932ad69ed7db094ebf40739fe83244e` (최초 보존 `1ba16587996162d842a27a38cb57b669c5040e9d`) | `test-acceptance-current-final/` |
| finalize/timeline PASS·HTTP seed 컴파일 FAIL 및 대조·정리 30개 | `71b423d4cfafa56fcbe2fea7812752d07d87c22a` (최초 보존 `e437daa0dd127114995cd78d276500273da55f08`) | `recording-short-resume-20261002/` |
| HTTP seed·API/Auth/lifecycle/composition PASS·actual-app ENOENT 및 대조·정리 27개 | `48486f527cd7ec122a8165d4dd9d8edfc2908d09` (최초 보존 `be77cbbd4d05cbe0c372ee864464992c3c067ae2`) | `recording-current-resume-20261002/` |
| live budget 보완·current-integration PASS 및 대조·정리 49개 | `ce0d01e2b964cdcde27360b2f533039499ed2941` (최초 보존 `85c4af91ecaa39c4f7a78f08fabbc213a2cd2333`) | `recording-live-budget-20261002/` |
| 녹화 UI 8개 ID·31개 action PASS·42개 캡처 검토 및 대조·정리 106개 | `860aa46b4d616291e0fad5cadb17ea127ebf2dc8` (최초 보존 `efc76b11126afb811fa4be0543ab5e8b0a548068`) | `recording-ui-20261002/` |
| 녹화120분 기능·저장·재기동·cleanup PASS·자원 승인 보류 및 대조·정리 20개 | `6297af4b9fb0a7d5394a9af2cb34e5aff02c7ac0` (최초 보존 `b6d35b4ea5f0b6dcc0357d556c84b001d522e22c`) | `recording-longrun-20261002/` |
| RSS 보유·회수 진단 및 대조·정리 29개 | `0749ba019e50aeb4aa18f651577cea5f2481d6d8` (최초 보존 `3fb33ef09a59a78e0a036c3f10b0677ad4d1ed6f`) | `recording-rss-diagnosis-20261002/` |
| footprint 보완·live 할당 부분 수집 및 대조·정리 22개 | `c4995e0ee2c912c3bf15923f369cc282b0a5fcfb` (최초 보존 `bf81919f0ac3bc1b9726ce22f01f2aa1d4933149`) | `recording-rss-followup-20261002/` |

최초 실패 출력 18개와 다음 재시도 실패 출력 60개·55개는 각각 위 Git 원본의 바이트·hash를 대조한 뒤 고정 출력 경로에서 제거했다.
같은 경로의 새 실행 결과와 최초 실패는 commit·실행 source·run ID로 구분한다.
나머지 보존 자료와 ignored 검토 원본은 당시 재실행 준비에서 삭제하지 않았다.

`864b4c9c`의 텍스트 원본은 무손실 gzip, PNG는 원래 바이트로 보존했다. 대응표의 원래 경로와
SHA-256을 사용해 Git blob을 읽고 압축을 풀면 원본을 확인할 수 있다. 4,620개 전체를 Git에서
재조회해 원본 336,871,064바이트와 대조한 뒤 이 실행의 미추적 중복 원출력 4,404개만 제거했다.
이 실행은 Policy 문구 검증에서 중단됐으며 전체 acceptance·릴리즈 PASS가 아니다.
다음 문구 보완 후 재실행 준비에서는 위 압축본·PNG와 요약·대조 기록 4,623개를
`8df9909e3bc60cee1cde45d47ed7a40e114aafc2`의 바이트와 확인해 고정 출력 경로에서 제거했다.
최초 실행 원본과 판정은 위 보존 커밋에서 조회하며, 새 실행 결과와 합치지 않는다.

`f46f9410`도 gzip 보존 바이트와 압축 해제 원본 SHA-256을 구분한다. 전체 원본
337,075,169바이트를 Git에서 대조한 뒤 미추적 중복 4,423개만 정리했다. 커밋된 실행 자료는
당시 유지했으며 최종 트리의 종료 자료 삭제와 구분한다. 120분 반복과
별도 녹화 8개 ID·31개 조작, 공개 절차는 이 실패 뒤 실행하지 않았다.

표준 acceptance의 제한 재시도 준비에서 위 고정 출력 4,643개를 정리했다.
`2087044eed0674335d8fb6929d55adc0eb3958d9`의 완료된 원본 대조 기록과 현재 저장 Git 객체가
동일함을 확인했으며, 변경되거나 보존 범위에서 빠진 파일은 없었다. 최초 timeout 원본은
`f46f9410`, 완료된 대조 기록은 `2087044e`에서 조회한다. HTTP 단독 미재현 진단
`473d92a5`와 선행 source 이력 대조 `c56f471b`는 위 표의 별도 보존 경로에서 조회한다.
이번 출력 정리는 최초 FAIL의 취소나 원인 해결을 뜻하지 않는다.

표준 조건의 제한 재시도 대상은 `c888ac9baf613c773cbd8bb14bb547d3a3e4cc3a`이며,
새 실행 증거는 `1ba16587996162d842a27a38cb57b669c5040e9d`의 같은 고정 출력 경로에 보존했다.
빌드·36개 기능 검사·30분(20회)·기본 UI 424개 적격 판정·120분(80회)은 통과했다.
최초 `/opus` timeout은 이번에 재발하지 않았지만 원인은 미확정이며 이전 FAIL과 두 진단을 유지한다.
후속 녹화 finalize 통합 검사는 기존 snapshot 구현의 링크 누락으로 실패했다.
녹화 UI 8개 ID·31개 조작과 나머지 녹화 보완 검사는 실행하지 않았으며 공개 절차도 수행하지 않았다.
새 보존 표현 4,700개(정제본과 원본 관계는 별도 provenance)의 339,244,521바이트를 Git에서 대조하고
미추적 중복 4,480개와 해당 실행 소유 임시 자료만 정리했다. 당시 커밋된 증거는 실패 후속 판단을 위해 유지했다.

### 종료 자료의 최신 트리 정리

추가 메모리 진단 종료 후 위 범위에 남아 있던 15개 run의 5,173개 파일,
저장 표현 기준 51,434,878바이트를 별도 정리 커밋에서 삭제했다. 정확한 파일 목록은 그 커밋의
삭제 diff이며, 전체 집합은 원격 기준 `9139f023d7d1b3937aa1ae90d941874171aee10a`와
위 run별 보존 커밋의 같은 경로에서 조회할 수 있다. 기존 manifest/readback을 재사용하고
현재 바이트의 Git blob ID·크기·객체 존재와 보존 커밋의 도달 가능성을 확인했다.
동일 원본을 재복사·재압축하거나 수천 개 gzip을 다시 해제하지 않았다.

보존 표현은 원본 JSON/PNG·원출력, 무손실 gzip, 정제본·선택 발췌, hash만 남은 자료로 구분한다.
각 manifest 또는 result의 provenance가 그 경계다. 특히 RSS 진단 gzip은 정제 텍스트의 무손실
표현이며 private 원문과 같은 바이트가 아니다. 추가 스택 진단은 16MiB 출력 수집 한도로
부분 중단됐고 완전한 원문 대신 hash와 선택된 완결 스택의 정제 발췌만 보존했다.
미수집 꼬리와 해당 run의 off 관측은 존재하지 않으며 제품 OOM·녹화 assertion 실패로 바꾸지 않는다.

삭제 대상에 현행 fixture·계약·빌드 입력은 없었다. 최종 무결성 검사의 실행별 산출물 입력과
일반 검사에 필요한 현행 입력을 구분했으며, 릴리즈 launcher는 새 출력 디렉터리를 직접 생성한다.
녹화 wrapper가 요구하는 v4.1.0 receipt 디렉터리와 기존 내용, 현재 승인 원장·기능 정의·정책·fixture·
baseline, `.media_server.test`의 ignored 검토 입력과 사용자·기본 저장소는 유지한다.
이번 범위에서 보존 또는 역할 미확인으로 남긴 파일은 없다.

일반 acceptance·UI432·녹화 단기·녹화120분의 기존 결과와 과거 FAIL은 그대로다.
현재 판단은 [릴리즈 노트](../release-notes-v4.1.1.md#검증과-공개-상태)와
[미해결 메모리 운영 한계](../development-backlog.md#녹화-누적-이력의-메모리-운영-한계)에 둔다.
이번 정리는 자원 안정성 승인·운영 위험 수용·릴리즈 공개가 아니다.

```sh
git show 0cfc7cc0d932ad69ed7db094ebf40739fe83244e:docs/release-artifacts/v4.1.1/test-acceptance-current-final/release-attempt.json
git show c4995e0ee2c912c3bf15923f369cc282b0a5fcfb:docs/release-artifacts/v4.1.1/recording-rss-followup-20261002/review.md
git show 9139f023d7d1b3937aa1ae90d941874171aee10a:docs/release-artifacts/v4.1.1/recording-rss-followup-20261002/readback-cleanup.json
```

## v4.1.1 공개 확인기 후속 보완

GitHub 동적 Releases sidebar의 공개 링크 판정 보완, OPS-041 독립 AI 판단과 985개 동등 승계,
자체검사 70개·공개 확인 8개·결속 후 coverage의 원본은
`827619eae8c258d83cd6a6d4884aecab05d0cacc`의 `docs/release-artifacts/v4.1.1/published-sidebar-20261003/`에 있다.
최초 공개 확인 FAIL은 [PR #73의 당시 기록](https://github.com/dhseo90/MediaServer/pull/73#issuecomment-5954893008)에 유지한다.
원본 16개(238,988바이트)는 Git 재조회·해시 대조 뒤 최신 트리에서 정리했다.
일부 원출력·migration·diff는 무손실 gzip이며, 외부 HTML/JS는 선택 관측과 hash만 남았다.
후보 원본은 같은 보존 커밋의 적용 audit을 compact JSON과 줄바꿈으로 직렬화한 바이트와 같다.
제품·기존 실행 결과·메모리 운영 제한·공개 태그는 변경하지 않았다. 후속 PR·CI·공개 확인은 PR에 기록한다.

## v4.2.0 개발과 최종 검증

현재 완료 범위와 운영 제한은 [v4.2.0 릴리즈 노트](../release-notes-v4.2.0.md#검증과-공개-상태)에 둡니다.
아래 최종 보존 트리는 `2695bfac610429c0da55a4ff4f4bcaae6d95832f`이며,
경로 접두사는 `docs/release-artifacts/v4.2.0/`입니다. 각 원문에 있는 source·시각·FAIL·미실행은 그대로입니다.

| 묶음 | 보존 위치 | 실행·표현 구분 |
| --- | --- | --- |
| 개발·세 후속 보완·Linux 준비 | [development.md](https://github.com/dhseo90/MediaServer/blob/2695bfac610429c0da55a4ff4f4bcaae6d95832f/docs/release-artifacts/v4.2.0/development.md), 같은 트리의 `release-preparation-20261003/` | 개발 회귀와 Linux의 실제 source·환경·미검증 범위를 유지 |
| canonical 최종 결과 | [report.md](https://github.com/dhseo90/MediaServer/blob/aa2ea23a2ddab768d765b4650172e0ad3e884b41/docs/release-artifacts/v4.2.0/test-acceptance-current-final/report.md) | 실행 `ce163652`, 최초 보존 `aa2ea23a`; 일반30분·기본 UI424·일반120분과 원래 제외 조건 |
| canonical 과거 1·2·3차 실패 | 각각 `f99eeda950194f76fc01e056cadbd61d32b617d6`, `4ad2fe20ae03dd676cab1c4c8bf3e1f0f71238e3`, `82997f8f76075e9ac9b4db53aeb6674825123e47`의 `test-acceptance-current-final/` | 선행 실패와 파생 integrity 실패·cleanup을 최종 PASS와 구분 |
| 녹화/검색 UI와 후속 기대 정합 | [release-execution-20261003/](https://github.com/dhseo90/MediaServer/tree/2695bfac610429c0da55a4ff4f4bcaae6d95832f/docs/release-artifacts/v4.2.0/release-execution-20261003)의 `recording-ui-attempt-1/`, `recording-ui-attempt-2/`, `search-ui-attempt-{1,2,3}/`, `c03-budget-followup/`, `c02-budget-final/search-ui-review.json` | 녹화31 action의 두 실행 검토 범위, 검색38 action/30 ID와 별도106개 캡처 검토. 과거 실패와 raw review 플래그 유지 |
| 녹화120 최초 예산 실패·후속 통과 | 같은 실행 트리의 `recording-longrun-attempt-1.log`, `c02-budget-final/recording120-result.json`, `c02-budget-final/recording120-review.json`, `c02-budget-final/recording120-command.log.gz` | 최초119분 실패를 보존하고 `b6ad8df6` 실행의 기능·저장·복제·재기동·재활성화·cleanup PASS와 자원 승인 미해결을 구분 |
| 최종 판단 PNG 원본 추가 보존 | 같은 실행 트리의 [final-original-preservation.json](https://github.com/dhseo90/MediaServer/blob/2695bfac610429c0da55a4ff4f4bcaae6d95832f/docs/release-artifacts/v4.2.0/release-execution-20261003/final-original-preservation.json) | 녹화42+47개, 검색106개: 195개/30,741,295바이트. 기존 검토 목록·실행·파일명·크기·hash와 연결 |

새 PNG195개와 보존 목록은 커밋에서 다시 읽어 로컬 원본과 바이트/hash를 대조했습니다.
PNG는 원본 바이트이며 기존 약340MB canonical 자료는 재복사하지 않았습니다.
무손실 gzip은 압축 표현과 해제 원본 hash를 구분하며, 정제본·발췌는 원본과 같은 바이트가 아닙니다.
실패한 검색 시도의 로컬 PNG·실패 root·생성 미디어 등 최종 판단의 추가 원본 보존 범위 밖 자료는
새로 Git에 넣거나 삭제하지 않았습니다. 기존 목록의 로컬 전용 표시는 당시 상태이며 새 PNG 연결은 위 목록을 따릅니다.
원본이 없는 자료를 새 캡처로 재현하지 않았습니다.

종료 자료 정리는 위 최종 트리의 5,252개 파일/385,034,764바이트(저장 표현 기준)를 대상으로 합니다.
개발 기록·단일 개발 캡처·준비 run·canonical run·추가 실행 run의 정확한 삭제 목록은 별도 정리 커밋의 diff입니다.
실행별 무결성 검사의 과거 산출물 입력과 현행 fixture를 구분했고, launcher는 새 출력 디렉터리를 생성합니다.
제품·설정·fixture·golden·baseline·정책·승인 원장과 v4.1.0의 필수 receipt 디렉터리는 유지합니다.
기능 정의의 결과 링크 변경에 필요한 manifest 문서 결속만 기존 승인 검증 producer로 갱신하며 승인 내용은 바꾸지 않습니다.
소유가 확인되지 않은 ignored 자료·사용자 저장소·로컬 실패 root는 정리 대상이 아닙니다.
제품·UI·장시간·Linux 검사를 다시 실행한 정리가 아니며 운영 위험 수용·자원 안정성 승인·공개 완료를 뜻하지 않습니다.

```sh
git show 2695bfac610429c0da55a4ff4f4bcaae6d95832f:docs/release-artifacts/v4.2.0/development.md
git show 2695bfac610429c0da55a4ff4f4bcaae6d95832f:docs/release-artifacts/v4.2.0/release-execution-20261003/final-original-preservation.json
git show 2695bfac610429c0da55a4ff4f4bcaae6d95832f:docs/release-artifacts/v4.2.0/release-execution-20261003/c02-budget-final/recording120-review.json
```

### v4.2.0 공개 준비의 문서 자체검사 보완

공개 확인기의 응답 대역이 v4.1.1에 고정되어 현행 v4.2.0 문서와 어긋난 자체검사를 보완했다.
최초291pass/20fail과 수정 후311pass/0fail, base+diff/hash는
`dbea05e639dd5b4317a20b9cb80949f7c9e66fa9`의 `docs/release-artifacts/v4.2.0/publication-preparation-20261004/`에서 조회한다.
원출력·patch는 무손실 gzip이며 원본/저장 표현 hash를 구분한다. 새4개 파일(22,438바이트)을
Git에서 재조회·해제 대조한 뒤 별도 정리 커밋에서 제거했다. 제품·공개 확인기 본문·승인 원장은 불변이며,
실제 제품·UI·장시간 재실행이나 외부 공개 확인을 대신하는 증거가 아니다.

## v430 개발과 로컬 검증

현재 지원 범위·검증 한계·공개 상태는 [v4.3.0 릴리즈 노트](../release-notes-v4.3.0.md#검증-상태)를 따른다.
보존 기준은 로컬 커밋 `f2e0d0815f6a690891467d0ce91183b002bf6766`이며 아직 원격 보존은 확인하지 않았다.
경로 접두사는 `docs/release-artifacts/v4.3.0/`이다.

| 기록 | 원래 경로와 보존 범위 |
| --- | --- |
| 개발·독립 검토·변경 UI | `development/README.md`와 같은 디렉터리의 원본 113개. 최초 실패·재검증·출처·당시 미실행을 유지 |
| 로컬 공통 최종 검증 | `test-acceptance-current-final/report.md`와 실행별 원본. 최초 보존은 `982a815f263e525799a0e45b9bbe18f2b97ebe9e`, 실행 소스는 `b41fcff9` |
| fixture 형식 정리 | 같은 결과 디렉터리의 `manifest-format-equality.json`과 관련 검사 로그. JSON 값 변경 없이 기존 compact 직렬화 적용 |
| 공개 준비 최초 검사 | 같은 디렉터리의 `release-preparation-checks.json`과 원출력. 공개 준비 4 PASS/4 FAIL 및 이력 비밀정보 검사 PASS, 배포 제외 정책과 생성 자료를 구분 |

개발 기록 113개/3,778,007바이트와 최종 검증 원본 4,625개/340,908,912바이트를
Git에서 다시 읽어 현행 파일과 바이트 단위로 대조했다. 후속 형식 검증·보존 확인·공개 준비 기록
15개/275,777바이트도 최종 보존 커밋에서 실제 바이트를 대조했다. 원본 표현을 정제·재작성하지 않았다.
보존된 실행 기록 4,753개/344,962,696바이트를 별도 정리 커밋의 대상으로 현행 트리에서 삭제했다.
정확한 대상은 정리 커밋의 삭제 diff이며, 두 실행 디렉터리의 부재를 확인했다.
제품·설정·테스트 정의·fixture·출처/라이선스 문서는 유지한다.
실행 기록을 쓰는 도구는 출력 경로를 생성하며, 과거 결과는 현행 검사 입력이 아니다.

```sh
git show 653e42e689c1b6f07884ba546119cf02c1c0fa93:docs/release-artifacts/v4.3.0/development/README.md
git show 982a815f263e525799a0e45b9bbe18f2b97ebe9e:docs/release-artifacts/v4.3.0/test-acceptance-current-final/report.md
```


## v4.4.0 증거 패키지와 검색 수정

원격 `v4.4.0`에 보존한 아래 커밋에서 실행 원문을 조회한다. 경로는 모두
`docs/release-artifacts/v4.4.0/` 기준이며 최초 실패·재검증·미실행과 당시 source를 유지한다.

| 자료 | 보존 commit | 원래 경로 |
| --- | --- | --- |
| 기존 canonical과 개발·PR77 단기/UI·변경30분 | `a5046c7f1f8a91075229bac48e0315c1a85af13f` | `test-acceptance-current-final/`, `development/` |
| 최근 canonical 조기 실패·중단 재산정·실행기 최초 실패와 재검·실제 변경120분 및 최종 판단 | `2f059b67fb8f4a05b4eda120eaf50ba402393ba7` | `test-acceptance-current-final/`, `development/README.md`, `development/mixed-preparation/mixed-120-15/` |

최신 보존 commit의 두 경로 아래1,457개/120,955,586바이트를 Git에서 재조회해 SHA-256과
대조한 뒤 현재 트리에서 제거했다. 기존 canonical source는 `7895831`, 최종 제품 수정은
`505b2dac4`·`5f124c9be`, 실제 변경120분 source는 `1fe0b6d2`다.
다른 source의 이월 판단을 새 단일 canonical PASS로 바꾸지 않는다. 상세 적용 범위·한계는
[릴리즈 노트](../release-notes-v4.4.0.md), 현재 정의·명령·fixture는 기존 현행 문서와 `test/fixtures/`를 따른다.


마감 정합성10개는 정리된 트리에서197.883초/모두exit0이었다. 원출력11개/216,855바이트는
`5bf633244c5c9fe111efc15052be3d633c522d71`의 `development/final-static-1/`에 보존하고
Git 바이트 대조 후 제거했다. `result.json`의 working diff hash가 대상 정리 트리를 특정한다.
이후 이력 색인 연결만 보완했으며 최종 PR/main의 required CI를 별도로 확인한다.

## v4.5.0 후보 검증과 종료 기록

현재 판단·운영 제한·미승인 결정은 [릴리즈 노트](../release-notes-v4.5.0.md#검증과-배포-경계)에 둔다.
종료 상세의 보존 기준은 원격 `v4.5.0`에서 확인한
`d6cb44fca4fb057a2e931f008ee71d7bbf015b99`다. 아래 경로 접두사는
`docs/release-artifacts/v4.5.0/`이며, 같은 보존 트리에서 각 기록이 참조하는 원자료도 조회한다.

| 범위 | 원래 경로·조회 대상 |
| --- | --- |
| 개발·미채택 모델·검색 마감 | `development-results.md`, `52-validation.json`, `53-validation.json`; 38/43/45/49 품질 FAIL·47 미채택·50/51 진단 원문 |
| 실행 경계·검토/결속 | `54-resume-validation.json`, `55-independent-review.json`, `56-validation.json`과 당시 candidate/migration/원본 판단 |
| Linux 파일 증거·직접 검증 | `59-validation.json`, `59-independent-review.json`; 57/58 BLOCKED·FAIL과 66/67/68의 준비/권한 대조도 그대로 보존 |
| 공통 acceptance·필수 보완 UI | `61-validation.json`, `61-execution.tar.gz`, `63-validation.json`, `63-independent-review.json`; 59/60 FAIL·62 seed FAIL은 후속 PASS로 수정하지 않음 |
| 선택자료 guard와 Linux 변경분 | `65-validation.json`, `65-independent-review.json`, `67-validation.json`, `68-validation.json` 및 각 execution archive |
| SoftwareOnly 직접 검증·bounded 통합 | `72-validation.json`, `72-independent-review.json`, `73-validation.json`, `73-independent-review.json`; 72 full-trace 수집 FAIL 보존 |
| 혼합120분·수명·수집 | `74-validation.json`, `74-independent-review.json`, `74-execution.tar.gz`; 실제 source `6a03cece468957f845f858fcddacfe5fe977faf1`, tree `8a96e7262eeba2afd39c893449f6024ab02ab6f6` |
| 최초 decoder 실패·원인 분리 | `68-validation.json`, `70-validation.json`, `71-validation.json`과 해당 MP4/binding/실패 진단; 내부 원인 미확정 유지 |

74 archive SHA-256은 `c94bd51374018003c4f8cee5dc4b19dd8e0d92287f42b02db6b5c87fd1ad823f`다.
제품 binary `e6cef05b0a6371bfc28fbb459001edf5a3465c97de5c15fb19d6de037505fdcc`와
runtime `b79e8fbf6589c379ef9f6cb001f1667b393faf6110d2065356a350f0a6dc5179`는 72/73과 같았다.
각 source/environment의 실행 범위를 연결하며 최신 HEAD 전체 실행으로 재표시하지 않는다.
원본·gzip/tar의 무손실 member·privacy 정제본·선택 발췌·hash-only/미수집은 각 원문의 provenance로
구분한다. 특히 74의 복구 receipt와 실행 assertion은 유효하나 native stdout 전체는 보존되지 않았다.
존재하지 않는 원출력을 복원하거나 과거 root cause를 새 PASS로 확정하지 않는다.

### 현재 입력 보호와 삭제 범위

### 공개 트리에서 제외한 실행 자료

공개 트리 정리 직전의 버전 브랜치 커밋은 `7a8ce420fbf8eeb839c238c7051f7f4c0135bb05`이다. 제외한 과거 실행 자료와 최초 실패는 해당 커밋의 원래 경로 및 로컬 보존본에서 확인한다. 현재 트리에서 정리한 파일은 과거 커밋에 남는다. 검증에 사용하는 요청 freeze 및 소스는 보존한다. `34-contract-text.log`에서 유래한 합성 반례의 원본 해시는 contract replay에 기록돼 있다.

과거 실행 압축본에는 SentencePiece와 protobuf-lite 코드가 정적으로 포함된 검증 실행 파일이 있다. 해당 파일은 현재 공개 트리에서 제외했다. 고정한 SentencePiece v0.2.0 소스에서 추출한 [라이선스와 제3자 고지](../licenses/sentencepiece-0.2.0.txt)를 함께 제공한다. 과거 배포본에 고지가 동봉됐는지와 과거 객체의 제거 여부는 별도 판단이다.

두 오프라인 검사의 공개 fixture에는 소비하는 행만 원래 순서와 바이트로 남겼다. 기존 원자료와 공개 발췌본은 다음 지문으로 식별한다.

| 원자료 | 원자료 SHA-256 | 공개 fixture | 발췌본 SHA-256 |
| --- | --- | --- | --- |
| `35-text-uncertain.log` | `de0b4a7829f96babaff08383dcad9e88964d552a141a8858e7ca2257dad2ebc9` | `test/fixtures/v450_cause_transcript.txt` | `000eb483a15f7472547e1267f52dd5093f7856318f8eb47114803f04b4452c4b` |
| `46-offline-3.log.gz` | `e28b1e958363745127c8b0de1e852bf8c0f388d719fd25fb0fffda7dbbaf1a4f` | `test/fixtures/v450_material_transcript.txt` | `012165e51b2f4cfad8a4fc484a08c583e537ab0b8ab6afffceccbfd345655472` |


종료 상세 778개, 저장 표현 기준151,416,563바이트를 별도 정리 커밋의 정확한 삭제 diff로
식별한다. 삭제 전 789파일/718고유 blob의 로컬 파일·Git blob 전체 바이트를 대조하고,
원격 보존 subtree `dd69dc4dd906566cfe92bd25295afd857c39e10b`의 각 path/blob/size와 일치함을
확인했다. 이는 모든 archive를 다시 해제하거나 원격 모든 blob을 새로 다운로드한 검사가 아니다.
기존 유효한 실행별 remote-byte receipt와 Git 객체 결속을 재사용했다.
현재 Git 이력 용량을 줄이거나 같은 원본을 docs/archive로 재복사하는 작업도 아니다.

당시 트리에서 보호한 입력은 다음 11개(396,397바이트)다.

- `34-contract-text.log`: 현행 contract replay 출처.
- `35-evaluation-freeze.json`, `35-text-uncertain.log`, `36-request-freeze.json`: 명시 원인 분리 검사 입력.
- `37-request-freeze.json`: core/bound-record 회귀의 이전 관측 요청 입력.
- `38-request-freeze.json`, `43-request-freeze.json`, `47-request-freeze.json`, `49-request-freeze.json`: 명시 observer/question/rephrase/visual 회귀의 freeze·byte 대조 입력.
- `46-offline-3.log.gz`: 실제 renderer 초안의 오프라인 회귀 입력.
- `58-linux.Dockerfile`: 재사용 rc58 Linux 의존성 환경 recipe.

과거 43~53 실행 코드 사본은 당시 종료 원자료로 보존 이력에 남기며, 현행 scripts의 실행기·fixture·
승인 원장·producer 입력은 삭제하지 않는다. 기본 launcher가 새로 만드는 출력과 종료 실행의
기존 출력 입력을 구분한다. 현재 source-only/모델·SDK·사용자 저장소는 변경하지 않는다.
새 마감 독립 판단은 문서 마감 커밋의 `75-independent-review.json` 원본에 보존하고,
그 임시 상세도 후속 정리 커밋에서 제거한다. 정확한 commit과 bytes는 정리 커밋 본문에 둔다.
당시에는 보존/삭제 커밋을 후속 main 병합에도 유지하도록 했다. 이후 승인된 v4.5.0 한정 예외와 보존 조건은 [릴리즈 정책](../release-policy.md)에 기록했다.

```sh
git show d6cb44fca4fb057a2e931f008ee71d7bbf015b99:docs/release-artifacts/v4.5.0/74-validation.json
git show d6cb44fca4fb057a2e931f008ee71d7bbf015b99:docs/release-artifacts/v4.5.0/61-validation.json
git show d6cb44fca4fb057a2e931f008ee71d7bbf015b99:docs/release-artifacts/v4.5.0/72-independent-review.json
git log --all -- docs/release-artifacts/v4.5.0/75-independent-review.json
```

shallow/source archive에서 과거 commit 조회가 불가능하면 전체 Git 이력을 별도로 확보한다.
일반 빌드·현행 검사에 종료 기록을 복원할 필요는 없다. 기록 정리는 운영위험 수용·
최종 출시 채택·PR/CI·병합·서명 태그·Release/Latest 확인의 수행을 뜻하지 않는다.
