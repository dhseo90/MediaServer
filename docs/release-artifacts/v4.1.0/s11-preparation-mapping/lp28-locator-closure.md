# LP28 — 검토 위치 일관성 및 고정 소스 재결속

독자: v4.1.0 검증기·독립 검토 담당자. 수명: 현재 검증기 보완부터 S11 단기 마감까지.
작업 정책은 AGENTS.md, 실행 기록 source-of-truth는 중앙 release-test-records다.
LP27은 실제 미디어/PREP 실행 이력이고 이 문서는 승인된 위치 판정 수정·변경분 검토의 증거다.

## 승인 범위와 불변 조건

사용자 승인: 1 위치 처리 → 2 실제 변경/검사 공백 → 3 CLOSE·고정 → 4 독립 재결속/PREP →
5 S11 단기, 순차 개발·분할 커밋·최종 조건부 푸시. 외부 서비스/실기기는 명시 제외(PASS 아님).
30분·실제 UI/브라우저·120분·PR/병합/tag/Release는 이번 실행 범위 밖이다.
시작 HEAD76af0602d, 이전 PREP의 미커밋 소스·증거는 보존하고 해당 단계에서 마감한다.
제품 시간·ID·저장·보존·인증/schema/media·timeout은 변경하지 않는다.

메인은 계약·실제 diff·최종 판정, 기존 단일 Astra/medium 담당자는1번 구현을 맡는다.
하위 생성 금지. 승인 proof/approval/digest는 원본 불변이며 현재 위치 view를 별도로 만든다.
anchor와 context가 유일하게 일치해야 위치를 해석한다. 실제 함수 내용/검증기 변경과 모호성은 거부한다.
원본 edge 결속 검사는 원본에서 유지하고 실제 소스 읽기는 일관된 현재 위치/범위에서 한다.
원장 재결속은1번 PASS가 아니며4번 독립 판단 뒤 수행한다.

## 실행 전 정의

영역: 아래 R4L 전체는 안정화 도구 자체검사다. 30분/120분/UI는 비대상(UI가 없어야 정상).
RED 명령: `node --test --test-name-pattern='R4L02' scripts/internal/verify_review4_locator_resolution.test.mjs`.
GREEN 명령: `node --test scripts/internal/verify_review4_locator_resolution.test.mjs`.
예상 RED는 R4L02에서37행 삽입 후 `validateSemanticItem()`의 기대 오류 배열 `[]`와
낡은 위치로 발생하는 실제 오류의 불일치다. 미구현 위치 view에 해당하는 assertion만 RED로
인정하며 환경·빌드 오류는 별도 실패다. 나머지 이동/거부/cache 반례도 GREEN에서 개별 확인한다.
R4L01 baseline 자체가 불완전하면 fixture 준비 오류를 먼저 바로잡고 뒤 단계로 가지 않는다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| R4L01 | 원위치 baseline | 합성 source·승인 proof의 기존 hard trust/semantic 판정 | v4.1.0 |
| R4L02 | 앞 삽입 이동 | 동일 anchor/context/body가 이동해도 현재 위치로 판정 | v4.1.0 |
| R4L03 | 앞 삭제 이동 | 위 조건에서 음의 offset 이동도 동일 처리 | v4.1.0 |
| R4L04 | 중복 위치 | 기존 위치에 그대로 남은 경우도 동일 anchor/context 두 개면 거부 | v4.1.0 |
| R4L05 | 문맥 변경 | anchor만 같고 context가 변하면 거부 | v4.1.0 |
| R4L06 | 함수 내용 변경 | anchor/context 밖 enclosing body 변경은 hard trust 실패 | v4.1.0 |
| R4L07 | assertion 삭제 | 원 assertion이 없어지면 다른 코드로 보충하지 않음 | v4.1.0 |
| R4L08 | 검증기 변경 | verifier 본문/dispatch 변경을 기존 승인으로 수락하지 않음 | v4.1.0 |
| R4L09 | 동일 프로세스 이동 | 이미 읽은 파일 수정 후 옛 cache로 판정하지 않음 | v4.1.0 |
| R4L10 | 동일 프로세스 변경 | context/body 수정 시 재읽어 거부 | v4.1.0 |
| R4L11 | 승인 불변 | 입력 proof/digest deep equality로 mutation 부재 확인 | v4.1.0 |
| R4L12 | 낡은 범위 decoy | 옛 위치의 무관 assertion으로 현재 실패를 가리지 않음 | v4.1.0 |
| R4L13 | 정리 | 실행 소유 fixture root의 종류·크기·삭제·부재 확인 | v4.1.0 |
| R4L14 | 현재 source token corpus | 동일 프로세스에서 파일 추가/수정/삭제 후 obligation의 현재 source token 결속 갱신; 파일 목록·stat fingerprint 사용 | v4.1.0 |
| R4L-M | 기존 migration 회귀 | `./server.sh verify-v390-review4-semantic-migration-contract`, 원자 교체·trust·snapshot 기존 반례 유지 | v4.1.0 |
| R4L-A | 기존 approval 자체검사 | `./server.sh verify-v390-review4-feature-semantic-source-approval-selftest`, 자동 승인/원장 쓰기 금지 | v4.1.0 |

| 테스트 카테고리 | 판정 | 직접 근거 | 근거 파일/행/기능 ID | 실행 승인 상태 |
| --- | --- | --- | --- | --- |
| 위치/승인 focused | 진행 대상 | 사용자1번 및 위치 소비 불일치 | R4L01~14/M/A | 승인·실행 대기 |
| 전체 inventory/재결속 | 진행 대상 | 사용자2/4번 | 기존986개 proof·1067오류 | 선수 후·1번 PASS 대체 아님 |
| CLOSE·S11 단기 | 진행 대상 | 사용자3/5번 | LP27 FINAL manifest | 선수 후 |
| 30분/UI/120분 | 진행 대상 | AGENTS7·S11·media/lifecycle 변경 | LP27 FINAL-30/UI/120 | 이번 미실행 |
| 외부 서비스·실기기 | 미진행 | 사용자 명시 제외 | 외부 TURN/WHEP/cloud/ONVIF/장치 | 제외·PASS 아님 |

## 실행 상태

1번 focused·영향 회귀 통과. 메인이 실제 diff·13개 반례와 원출력을 대조했다.
`feature_semantic_evidence_lib.mjs`는 원본 proof/digest/edge 검사를 유지하고 유일한 현재 위치와
현재 함수 범위만 별도 view로 소비한다. 기존 hard trust와 현재 bindings 비교는 그대로 남는다.
`feature_semantic_review4_trust_lib.mjs`의 source token corpus는 파일 목록/stat(ns) 변경을 감지한다.
신규 `verify_review4_locator_resolution.test.mjs`는 합성 proof만 사용하며 승인 원장을 만들지 않는다.

최초 R4L02는 fixture expectedBehaviorSha의 공백 정규화 준비 오류가 예상 오류와 함께 발생했다.
전체를 예상 RED로 간주하지 않고 fixture 수정 후 동일 R4L02에서 위치 오류만 재현했다.
첫 GREEN의 R4L06은 body-only 변조가 인접 context도 바꾼 fixture 오류였다. 독립행 변조로
분리한 뒤12PASS, 동일 프로세스 body/decoy/corpus와 정리 증거 보완 뒤 최종13PASS다.
실패 이력: [첫 RED](public-evidence-56b7c4a65bae8fa8.txt), [분리 RED](public-evidence-7638ab7aa1574bbc.txt),
[첫 GREEN 시도](public-evidence-af97564cd4064d66.txt), [중간 GREEN](public-evidence-942a32331903bce7.txt).
최종 [focused 원출력](public-evidence-a145453972871e50.txt), [migration](public-evidence-d5bb2eeed5c019db.txt),
[approval 자체검사](public-evidence-04c896df3cbaee54.txt). RED exit1, GREEN/영향 회귀 exit0.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| R4L02 최초 준비 | expectedBehaviorSha 정규화 준비 오류 포함·exit1 | FAIL |
| R4L02 분리 RED | 현재 위치 미반영으로 기대[]와 readback 오류3개 불일치·exit1 | FAIL |
| R4L06 첫 GREEN | context와 body 변조를 분리하지 못한 fixture·11PASS/1FAIL | FAIL |
| R4L01 원위치 | 최종 node --test·baseline exact | PASS |
| R4L02 삽입 이동 | 동일 본문37행 이동, 최초 실패 후 보완 | PASS |
| R4L03 삭제 이동 | 앞30행 삭제 후 동일 판정 | PASS |
| R4L04 모호성 | 원위치 포함 중복 문맥 거부 | PASS |
| R4L05 문맥 | anchor 동일/context 변경 거부 | PASS |
| R4L06 본문 | context 불변/body 변경 거부, fixture 수정 후 | PASS |
| R4L07 삭제 | assertion 제거 거부 | PASS |
| R4L08 verifier | 검증기 변경 hard trust 거부 | PASS |
| R4L09 재읽기 | 같은 프로세스 이동 재판정 | PASS |
| R4L10 재읽기 거부 | context 변경과 body-only 변경을 각각 거부 | PASS |
| R4L11 승인 불변 | 원 입력/proof/digest deep equality | PASS |
| R4L12 decoy | context 유효·현재 failure 분기 제거, 옛 decoy로 보충 불가 | PASS |
| R4L13 정리 |13개 소유 fixture 삭제/부재·개별 bytes 원출력 보존 | PASS |
| R4L14 corpus | 같은 프로세스 source token 추가/수정/삭제 반영 | PASS |
| R4L-M binding | 기존 positive/negative9, no-write migration 명령 | PASS |
| R4L-M trust | 기존 trust-only6 | PASS |
| R4L-M transaction | 기존 원자교체2 | PASS |
| R4L-M input | 기존 입력경로5 | PASS |
| R4L-M entry | 기존 producer negative1 | PASS |
| R4L-M date | 기존 reviewedOn1 | PASS |
| R4L-M snapshot | 기존 snapshot/trust6, 총30/0 | PASS |
| R4L-A | 기존 approval negative11/0, gateStatus:not-run | PASS |
| 문서 링크 | verify-docs-links exit0·289문서/9558링크/22이미지/160anchor | PASS |
| 스크립트 dispatch parser | verify-script-inventory exit0·bash/node 해석 | PASS |
| 스크립트 dispatch target | 실제 파일/실행 가능 | PASS |
| 문서 명령 | 문서 명령과 dispatch 일치 | PASS |
| 스크립트 참조 | 추적 파일 분류/참조 | PASS |
| inventory 역할 분리 | script inventory 위임 | PASS |
| inventory verifier family | dispatch 중복 없이 family 연결 | PASS |
| CMake registry | 별도 미추적 CTest registry 없음 | PASS |
| test entry | test_all에서 도달 | PASS |
| auth 비밀번호 | 고정 기본 비밀번호 없음 | PASS |
| EventRecord dispatch | 초기 실패와 매 poll 전달 | PASS |
| 결과 표현 | 핵심 verifier grouped PASS 표현 없음 | PASS |
| CLI option | 사용자 노출 JS unknown option 거부 | PASS |
| 자산 README | verify-docs-ui-assets exit0·대표 이미지 | PASS |
| 자산 English README | 영문 이미지 | PASS |
| 자산 UI guide | 공유 자산 | PASS |
| 자산 capture policy | 촬영 규칙 | PASS |
| 자산 manifest | managed 목록 | PASS |
| 자산 ownership | capture 소유 | PASS |
| 자산 capture coverage | 현재 이미지 연결 | PASS |
| 자산 stale reference | 오래된 시각 baseline 링크 없음 | PASS |
| 자산 files | managed PNG 존재 | PASS |
| 자산 VA frame | full frame 문서 기준 | PASS |
| 공백 | git diff --check exit0 | PASS |
| 신규 로그 stage 공백 최초 | git diff --cached --check exit2, Node assertion 출력의 빈 줄 끝 공백6곳 | FAIL |
| 신규 로그 stage 공백 보완 | 끝 공백만 정리 후 동일 git diff --cached --check exit0 | PASS |
| 임시 잔여 확인 | TMPDIR의 실행 prefix read-only 조회, locator/migration/transaction/input/date 잔여0 | PASS |

최종 focused13/0·76.921ms, migration30/0·0.183초, approval11/0·0.064초.
스크립트 등록12/0·자산10/0·문서/공백 통과. 링크/자산 검사는 실제 이미지 시각 검수 PASS가 아니다.
최초/중간 fixture와 기존 migration runner는 finally 정리하며 byte 계측은 없어 미집계다.
최종13 fixture 합계18,503B와 부재, 별도 prefix 잔여0은 직접 확인했다.
신규 로그까지 stage한 공백 검사에서 Node assertion 출력의 빈 줄 끝 공백6곳을 발견했다.
red/red-02/green-01 로그는 이 공백만 제거해 보존하며 원출력 byte 동일성을 주장하지 않는다.
명령·오류·결과·수치·이력은 그대로다. 제품/검사 로직 수정이나 테스트 재실행 사유가 아니다.
정리 전 SHA256: green-01 `06b5c9433eab4a9e86d9ab29dc5b088cc82cc5244c52ec33514ab27aa7429433`,
red-02 `5527186bbcd4222bbdab849e1b38f3f265403109b53e682df6cf1fbec475178e`,
red `db5b24962da946b293984286d611e171d85adb94dd2402393a2e9bbf8384d4ed`.
이 자체검사는 제품 runtime·전체 inventory·승인 원장 재결속·PREP/S11 완료가 아니다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| 실행별 TMPDIR/review4-locator-* 13개 |0700 합성 source fixture |943~1875B/개, 개별값 최종 로그 | 해당 실행 소유 root만 삭제 |13개 부재 확인 | R4L13 각 행 |
| lp28-locator-*.log | 비민감 테스트 결과 | 소형 text7개 | 저장소 보존 | 실패/수정/GREEN·관련 회귀 | 위 링크 |

제품 실행·port·운영 데이터는1번에서 사용하지 않는다. 필요한 임시 fixture만 작업 소유 root에 생성·정리한다.
token start/end/consumed는 전용 집계 부재로 미집계. elapsed와source는 실제 결과로 기록한다.

## 2번 실행 전 정의 — 실제 변경과 검사 공백

1번 `f8ed4546` 커밋 완료. 아래는 전체 inventory PASS를 시도하는 반복 실행이 아니라
기존 FAIL의 원인별 진단이다. 원장 쓰기/자동 승인 없이 현재 오류와 candidate 상태를 한 번씩 수집한다.
기존 inventory SHA/함수 변경 결속은 남는 것이 예상 상태이며 실제 검사 실패와 분리한다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| LP28-D01 | 현행 결속 진단 | parseFeatureRows/loadImplementationManifest/validateImplementationManifest 1회,986행·전체 errors·elapsed JSON. exit0은 수집 성공일 뿐 ok:false는 FAIL 유지 | v4.1.0 |
| LP28-D02 | 현재 source 후보 | source-audit --emit-candidate, 승인 없는 candidate986행의 unresolved·역할/edge 대조 | v4.1.0 |
| LP28-D03 | 변경 원인 대조 | S07 기준부터 소스10파일 diff·공통 함수 영향·새 위치 해석을 오류 ID와 연결. unresolved를 검사 부재로 단정하지 않음 | v4.1.0 |

영역은 안정화 진단만이며30분/120분/UI 비대상이다. 전체 manifest/PREP gate PASS는4번에서 별도로 판정한다.

### 현재 source 대조로 발견한 판정 보완

D01은986행/705오류·35,452.814ms: inventory1/trust540/locator158/semantic6, 영향372ID다.
수집 exit0은 PASS가 아니다. 이전1067과 분류 조건이 달라 단순 감소율을 품질 수치로 쓰지 않는다.
D02의 승인 없는 candidate986행 중33개 unresolved. 이 후보로 approval을 생성하지 않았다.
1번의13개 합성 반례에는 선택 role와 타 함수의 같은 문장이 없었다. 실제 대조에서 다음을 발견했다.

- 고정6개 resolvedRoles만 구성해 기존 route/control/controlReadback이 누락: UI039/043/044와RULE001~003의 route 근거 오류.
- 서로 다른 승인 함수의 동일 anchor/context를 전체 파일 수준으로 모두 모호하다고 거부.
  기존 enclosing body scope/symbol/hash까지 결합해 단1개이면 위치가 결정되며, 동일 body 안/복제 body의 복수 후보는 계속 거부해야 한다.

메인이 새 근거를 직접 확인하고 같은 단계에서 보완한다. 제품·원장·합격 의미는 바꾸지 않는다.
1번 focused PASS를 실제986행 정합 PASS로 확대하지 않는다. 아래 실행 전 정의는1번 보완의 영향 반례다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| R4L15 | 선택 role 보존 | route/control/controlReadback의 현재 위치·obligation,37행 이동PASS·context/body변경거부·원proof불변 | v4.1.0 |
| R4L16 | 타 함수 동일문장 | 승인 scope/symbol/body hash에 맞는 단1후보만 해석 | v4.1.0 |
| R4L17 | 실제 모호성 | 동일 함수 안 두 후보·동일 함수 통째 복제는 거부, R4L04 유지 | v4.1.0 |
| R4L18 | 불일치 fallback 금지 | 모든 후보body가 다르면 기존line이 일치해도 거부·approval불변 | v4.1.0 |

RED: `node --test --test-name-pattern='R4L15|R4L16' scripts/internal/verify_review4_locator_resolution.test.mjs`.
예상은 선택 role route 근거 누락 및 타 함수 문맥 모호성 오류다. GREEN은 동일 파일 전체와 기존M/A 영향 회귀다.

### 선택 role·승인 함수 구분 보완 결과

메인 실제 diff/원출력 대조: 필수6개와 선택 role 전체를 현재 view에 포함한다.
복수 문맥 후보는 기존 승인 file/symbol/scope/body SHA로 단1개가 입증되는 경우만 해석한다.
새 hash를 승인 자료에 넣지 않으며 최종 hard trust 비교도 유지한다. 동일 함수 내 중복·함수 복제는 거부한다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| R4L15 보완 RED | 선택3role 및 route obligation 누락, 기대[] 불일치·exit1 | FAIL |
| R4L16 보완 RED | 다른 함수의 동일 문맥을 모호성으로 거부·exit1 | FAIL |
| R4L01 보완 회귀 | baseline exact | PASS |
| R4L02 보완 회귀 | 삽입 이동 | PASS |
| R4L03 보완 회귀 | 삭제 이동 | PASS |
| R4L04 보완 회귀 | 원위치 포함 중복 거부 | PASS |
| R4L05 보완 회귀 | 문맥 변경 거부 | PASS |
| R4L06 보완 회귀 | 본문 변경 거부 | PASS |
| R4L07 보완 회귀 | assertion 삭제 거부 | PASS |
| R4L08 보완 회귀 | verifier 변경 거부 | PASS |
| R4L09 보완 회귀 | 동일 프로세스 이동 | PASS |
| R4L10 보완 회귀 | 동일 프로세스 문맥/본문 변경 | PASS |
| R4L11 보완 회귀 | 승인 원본 불변 | PASS |
| R4L12 보완 회귀 | 옛 범위 decoy 거부 | PASS |
| R4L14 보완 회귀 | 현재 source token 변경 반영 | PASS |
| R4L15 선택 role | 기존 위치/37행 이동 허용·context/body변경 거부·원proof불변 | PASS |
| R4L16 함수 구분 | 기존 승인 본문으로 단1후보 식별 | PASS |
| R4L17 실제 모호성 | 같은 함수 안2후보와 동일 함수 통째 복제 각각 거부 | PASS |
| R4L18 fallback 금지 | 승인 body에 맞는 후보가 없으면 옛line으로 돌아가지 않음 | PASS |
| R4L13 보완 정리 |18개 fixture·26,881B 제거/부재 개별 확인 | PASS |
| R4L-M 보완 회귀 | 기존30계약·0FAIL, exit0·0.179초 | PASS |
| R4L-A 보완 회귀 | 기존11반례·0FAIL, exit0·0.051초·gate not-run | PASS |

[RED](public-evidence-fb0d35eb3118af7f.txt) 2FAIL·52.494ms,
[GREEN](public-evidence-1e795e4f5c094e46.txt)17PASS·90.318ms,
[migration](public-evidence-7c87830e9bb8c8de.txt), [approval](public-evidence-17d3d6e8c23a3e5e.txt).
RED 로그의 Node 빈 줄 끝 공백만 보존 형식에 맞춰 제거하며 오류/수치/판정을 변경하지 않는다.
운영 데이터·제품 실행·port 없음. 새 source 후보/원장 자동 갱신 없음.

현재 소스 진단은 보완 전 [705오류](lp28-current-diagnostic.json), 보완 후
[604오류](lp28-current-diagnostic-02.json)를 따로 보존한다. 후자는39,177.203ms,
inventory1/trust575/locator28/semantic0이다. 진단 수집 exit0은 완료 PASS가 아니다.
나머지 위치 오류는 변경된 실제 context 또는 같은 큰 함수 안 중복이며2번에서 검토할 대상이다.
추적된 기존 승인 원장은 그대로 두었다. source 후보의33개 미해석도 아직 닫지 않았다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| 보완 실행별 TMPDIR/review4-locator-* | 격리 합성 소스18개 |26,881B | 실행 finally 제거 |18개 부재 | 보완GREEN R4L13 |
| lp28-locator-followup-*.log | 비민감 자체검사4개 | 소형text | 저장소 보존 | 최초실패/수정/회귀 | 위 링크 |
| lp28-current-diagnostic*.json | 실제 전체 오류2개 | source·고정오류만 | 저장소 보존 | 미완료 원인 분류 | 원장/제품PASS 아님 |

진단 중 프로세스 상태 조회 `ps`는 sandbox에서 exit1이었다. 승인된 읽기 전용 승격 조회 exit0,
명령 인자/환경은 읽지 않았다. 실제 진단 명령은 별도 정상 exit0으로 종료했다.

### 2번 후보 대조 실행 정의

33개 미해석 후보는 기존 승인 checkpoint `ea9f11e46`의 실제 행과 현재 diff를 먼저 대조했다.
변경 없는 문장의 이동과 실제 문맥 변경을 구분했다. UI005/018·AUTH029/041은 Start 계측으로 문맥/캡처가 바뀌었다.
MEDIA001은 ffprobe 실패 조건 자체는 같지만 진단 분기가 들어가 고정5행 창에서 원래 실패 의미를
읽지 못한다. 기존 코덱 판정은 바꾸지 않으며 실제 shell 조건문 범위로 source 증거를 읽어야 한다.
후보는 승인 자료가 아니다. 단순 이동은 실제 old/new 문장과 git hunk를 확인해 좌표를 보정하고,
같은 큰 함수의 중복 문장은 실제 해당 route/동작의 더 정확한 anchor 또는 실제 지역 함수 범위로
분리한다. 없는 assertion이나 제품 문자열을 검사를 위해 추가하지 않는다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| LP28-P01 | 후보 위치 대조 |33ID 원본 checkpoint anchor와 현재 hunk·동작·edge 연결, 승인 없는 후보 재생성 | v4.1.0 |
| LP28-P02 | 후보 전체 strict 대조 |986개 후보의 exact anchor·typed proof·trust·shared flow, 원장 불변 확인 | v4.1.0 |
| R4L19 | shell 중첩 실패 분기 | ffprobe 실제 조건의 중첩 진단/else/return까지 읽어 원래 실패 oracle 확인 | v4.1.0 |
| R4L20 | shell 바깥 decoy | fi 이후의 token/assertion으로 실패 의미를 보충하지 않음 | v4.1.0 |
| R4L21 | shell 분기 손상 | 종료fi 누락·성공 분기의 무관문자열로 유효한 실패 oracle 생성 금지 | v4.1.0 |
| R4L22 | 생성/소비 일치 | 후보 생성기와 적용 validator가 같은 bounded assertion 추출 사용 | v4.1.0 |
| R4L23 | heredoc Python 구분 | shell 파일 안 Python if 콜론 문장을 shell if로 오분류하지 않음. 기존 Python branch 읽기 유지 및 실제 LAB014 후보 재대조 | v4.1.0 |

R4L19 예상 RED는 유효한 중첩 실패 branch가5행을 넘어 token을 읽지 못하는 것이다.
새/기존 source·approval 전체 검증 경계는 유지한다. 합성 focused→M/A→실제 후보 대조 순이며
제품/media 실행·UI·장시간을 이 진단에 끼워 넣지 않는다.

### 실제 변경·검사 공백 대조

다음은 새 실행 PASS가 아니라 소스/assertion과 기존 결과의 직접 연결이다. 현재 코드 고정 후
S11 최종 단기와 별도 실제UI·장시간 필요성은 그대로다. 모든435ID가 별도 제품 결함이라는
이전 해석은 하지 않는다. 기존 assertion을 삭제하거나 성공 기준을 완화한 변경은 확인되지 않았다.

| 변경 | 실제 검사·assertion | 보존 증거 | 미해소/한계 |
| --- | --- | --- | --- |
| Start 안전 계측 | site_operations_request_diagnostic_smoke.cpp SD01~05; verify_site_operations_request_diagnostic.mjs SD06~08 | 중앙 SD unit6·실제loopback18 | 실제끊긴socket SendAll 실패는 미실행, false주입과 구분 |
| 사건 녹화 증거 전달 | recording_application_evidence_smoke.cpp EV01~06; projection/storage bridge spy | integration-preparation EV focused15/read4/rule4/storage7/consumer22; 후속 LP25 통합156 | spy 단독으로 실제bridge 전체PASS 아님; 당시 timeline 실패 보존 |
| unknown 시간 UI | recording_playback_status.test.mjs D3C02/08/15/17 | lp26-ui-playback.log29 PASS·actualBrowser:false | DOM/CSS wrapping/clipping 실제 시각 검증은 잔여 |
| decoder 선택 | recording_hw_impact_probe.cpp MP/MH/MI/RP/CC/UC | LP27 self99/native81/codec67/ICE8 | 과거 실패 원인미확정 보존; 단기 CPU 결과는 장시간/용량PASS 아님 |
| 종료 수명 | stream_shutdown_lifecycle_smoke.cpp LC01~06 | S09 closeout 전용6PASS·원래 SIGSEGV/RED 이력 | 현행 장시간은 별도 |
| auth 임시값·격리 | AUTH-P01~09 및 실제3mode workflow | auth-preparation 준비17/summary19·72·146·출력239 | double과 실제 구분, visual=0·UI 대체 아님 |
| codec 진단 | codec_probe_diagnostics_test.py CPD01~24; codec shell 실제 exact codec 비교 | LP27 CPD24/HTTP8/codec67/ICE8 | 첫RTP/제품준비 단계 인과는 미관측 |

현재 proof 후보만 보정한33ID는 `LP28-P01` 대상이다. 기존 승인 checkpoint의 각 anchor를
실제 source와 먼저 대조하고 git hunk로 현재 행을 연결했다. edge 좌표도 같은 현재 role에서 계산한다.
첫 patch 생성은 JSON 항목 말미 쉼표를 누락해 적용 거부됐고 변경0이었다. 쉼표를 포함해
동일33항목만 apply_patch로 보정했다. 승인 audit/approval/implementation manifest는 수정하지 않았다.

| 대상 | 실제 대응 보완 | 보존 조건 |
| --- | --- | --- |
| UI005/018, AUTH029/041 | 현재 thread capture/HandlerBegin 인접 문맥 | 원래 logout/권한/요청 흐름 유지, 실제 변화로 독립검토 |
| SRC001 dispatch | sources POST의 RegistryHttpResponse 호출행 | 바로 다음 CreateSource 결과 전달·POST/권한 guard 그대로 |
| EVT016 action | 상태응답을 생성하는 실제 QueryEventRecordsForApplication 호출 | 오류500·성공 ops-events 결과의 실제 대응 |
| CLIENT002 dispatch | client_session_limit_reached 초기화 후 잠금/삽입 분기 | 제한 재확인·삽입 상태/readback 동일 |
| MEDIA003 action | WHEP route_path 입력 요청 구성 | 이후 SetRemoteOffer/CreateAnswer·실패정리 그대로 |
| MEDIA019 dispatch | 실제 create_webrtc_session_response 지역 lambda 범위 | 동일 AttachWebRtcAnalysisOverlay 호출·metadata readback |
| LAB026/027 state | snapshot/overlay의 서로 다른 실제 응답 블록 | 같은 body.assign 문장을 구분; JPEG/비어있지않음 검사 유지 |
| MEDIA001 readback | 동일 ffprobe 실패조건의 현재 문맥 | 원래 timeout/exit/codec oracle 불변; 중첩 branch 읽기 보완 |
| 그 외 이동 항목 | 동일 anchor의 현재 행/3행 문맥·edge | 역할·토큰·검사/assertion 불변 |

### 2번 판정

후보 생성 첫 대조에서 LAB014의 heredoc Python 조건을 shell로 오분류한1개 오류를 확인했다.
제품 실패가 아니며 뒤 단계는 실행하지 않았다. 메인이 명확한 `if ...; then` 구문만 shell
분기 읽기에 보내도록 보완했다. Python/JS의 기존 처리 경계를 바꾸지 않았다.
이후 승인 없는 후보986개 전수에서 unresolved0, exact anchor/위치 모호성/trust/typed proof/
shared flow 오류0을 확인했다([전수 결과](lp28-candidate-check.json),12,355.053ms, exit0).
후보 digest `5cb513e6298bb0469a24144b71312e1c42d147a7afd1323b19c1e75c2cef7f9e`.
정식 migration 비교는679개 strict 동등·307개 독립 검토 필요, exit0이었다.
이는4번 독립 검토/승인이나 현재 전체 inventory PASS가 아니다. 승인 원장은 아직 원본이다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| R4L19 최초 RED |5행 창으로 중첩 실패 분기의 token을 못 읽음·exit1·44.164ms | FAIL |
| shell 첫 GREEN | JS if를 shell로 오분류,14PASS/7FAIL·101.050ms | FAIL |
| shell 중간 GREEN | JS 경계 분리 후21PASS·127.985ms | PASS |
| shell 상한 반례 추가 |21PASS·111.918ms, 26root67,921B 정리 | PASS |
| P01 첫 후보 |986개 중 LAB014 Python 조건 오분류1개·별도 전수 명령exit1 | FAIL |
| R4L23 RED | Python 분기 읽기 빈 문자열·exit1·41.704ms | FAIL |
| R4L01 최종 | baseline exact | PASS |
| R4L02 최종 | 삽입 이동 | PASS |
| R4L03 최종 | 삭제 이동 | PASS |
| R4L04 최종 | 동일 문맥 모호성 거부 | PASS |
| R4L05 최종 | context 변경 거부 | PASS |
| R4L06 최종 | body 변경 거부 | PASS |
| R4L07 최종 | assertion 삭제 거부 | PASS |
| R4L08 최종 | verifier 변경 거부 | PASS |
| R4L09 최종 | 프로세스 내 위치 변경 | PASS |
| R4L10 최종 | 프로세스 내 문맥/본문 변경 | PASS |
| R4L11 최종 | 승인 원본 불변 | PASS |
| R4L12 최종 | 옛 범위 decoy 거부 | PASS |
| R4L14 최종 | source token 추가/수정/삭제 | PASS |
| R4L15 최종 | 선택role 이동/변경/보존 | PASS |
| R4L16 최종 | 승인 함수 단1후보 | PASS |
| R4L17 최종 | 같은 함수/복제 모호성 거부 | PASS |
| R4L18 최종 | 불일치 old-line fallback 금지 | PASS |
| R4L19 최종 | 실제 닫힌 중첩 shell 실패 분기 | PASS |
| R4L20 최종 | fi 밖 token/return decoy 거부 | PASS |
| R4L21 최종 | 미완성·128행/32KiB/깊이16 상한·성공branch 거부 | PASS |
| R4L22 최종 | 생성기/소비자 공통 추출 실행 대조 | PASS |
| R4L23 최종 | heredoc Python 기존 읽기 유지 | PASS |
| R4L13 최종 |27root69,348B·모두 부재 | PASS |
| R4L-M 최종 | 기존 migration30계약0FAIL·exit0 | PASS |
| R4L-A 최종 | 기존 approval11반례0FAIL·exit0·gate not-run | PASS |
| P01 수정 후 |986 후보 unresolved0·digest 일치 | PASS |
| P02 strict |986행 및 전체 shared flow 오류0·exit0 | PASS |
| P02 delta |679 strict동등/307 독립검토 필요·986순서/총계·exit0 | PASS |

원출력: [shell RED](public-evidence-ffff983267158719.txt), [최초 GREEN 실패](public-evidence-7f0cf5ec144f674e.txt),
[중간 GREEN](public-evidence-a290a560ae5985f5.txt), [상한 보완](public-evidence-4cf8466fc3110d24.txt),
[Python RED](public-evidence-6d30bf4dad413d39.txt), [최종22PASS](public-evidence-218fe24a7827de8f.txt),
[최종 migration](public-evidence-2720ef8782c5ec00.txt), [최종 approval](public-evidence-2750cefa6a31e244.txt).
최종 focused165.848ms. 새 증거는 소형 비민감 로그/고정 오류/ID만 보존한다.
Node assertion 출력의 끝 공백만 정리하며 최초 FAIL은 그대로다.
각 focused fixture는 finally에서 삭제·부재를 확인했다. 후보/이관 입력은 소유 임시 root에
4번 인계를 위해 보관 중이며 최종 증거가 아니다. 생성·검증은 원장 쓰기 없이 수행했다.

1번 `f8ed4546`·보완 `4a213d5b` 커밋 완료.2번 구현/관련 focused/후보 대조 완료,
독립 승인과 PREP 전체gate는4번에서만 판정한다. 제품·공개 API·저장·시간·timeout 변경0.
추가 실제 제품 검사 누락으로 확정한 항목은 없다. 실제 socket 실패는 기존 진단의 한계이며
새 필수 제품 요구로 자동 추가하지 않는다. 실제UI/장시간의 기존 필수 검증은 잔여다.

마감 문서 링크289개/9573링크/22이미지/160anchor·exit0, tracked/cached 공백exit0.
선택 stage는 최초 잘못된 patch 입력(exit128)·zero-context 옵션 누락(exit1)을 거쳐
정확한 기존 한 줄과 `--unidiff-zero`로 성공했다. 실패 두 명령은 파일/index를 변경하지 않았다.

## 3번 CLOSE·코드 고정 실행 정의

2번 `13d82e46` 커밋 후 진행한다. 삭제할 실제 미사용 항목은 확인되지 않았으므로 이름만으로
호환 fixture/현재 소비 모듈을 지우지 않는다. 공개 문서4개의 S00/S01 상태를 현재 구현/미검증
경계로 정정하고 CMake가 실제 사용하는 SQLite의 공식 출처를 attribution에 추가한다.
SQLite 원문/특허·외부 repository 코드를 도입하지 않고 [공식 저작권 설명](https://sqlite.org/copyright.html)의
public-domain 표기만 출처와 함께 기록한다. 특허 무위험·전역 라이선스 적합을 보증하지 않는다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| CLOSE-L01 | 구형 소비자 | recording/v1 8파일45,204B 및 reader/observer/wrapper import·dispatch 직접 대조 | v4.1.0 |
| CLOSE-D01 | 공개 현재 상태 | README 한/영·docs 한/영 source4.1/published4.0·녹화 구현/미완료 구분 | v4.1.0 |
| CLOSE-N01 | 출처 일치 | SQLite pkg-config CMake 사용·공식 출처·write-dependency-notice --check | v4.1.0 |
| CLOSE-G01 | 문서/기준 | docs-links·docs-ui-assets·v410-entry-baseline·release-metadata·diffcheck | v4.1.0 |
| CLOSE-F01 | 고정 인계 | src/include/CMake·검사/proof source hash, 잔여PREP 변경 소유 확인.4번에는 승인자료만 재결속 | v4.1.0 |

| 대상 | 현재 소비자·크기 | 조치 | 이유 |
| --- | --- | --- | --- |
| v1/segments.jsonl |1352B·recording_contract_smoke/compatibility | 보존 | 이전바이트·필수필드 반례 |
| v1/event-links.jsonl |728B·동일 검사 | 보존 | 연결 호환 반례 |
| v1/observations.jsonl |672B·동일 검사 | 보존 | 관측 호환 반례 |
| v1/tombstones.jsonl |393B·동일 검사 | 보존 | 삭제 증거 반례 |
| compatibility-manifest.json |456B·compatibility verifier 고정SHA | 보존 | 승인 digest 경계 |
| s05-action-inventory.json |35831B·v410_s05_inventory.mjs | 보존 | 현재 등록/assertion 연결 |
| recovery manifest2개 |2766/3006B·recovery/corruption wrapper | 보존 |17/14 정의 |
| current fixture 디렉터리 | 존재하지 않음 | 생성하지 않음 | 현행 runner가 managed 임시 root에 생성 |
| journal reader/observer/progress | current observer/longrun에서 실제 import | 보존 | 이름만 구형이며 현재 소비 |
| foundation/longrun wrapper | server.sh의 실제 dispatch | 보존 | 현재 호환 진입점·동등 대체 미확인 |

삭제0·제품 수정0을 기본으로 한다. 새로운 기능이나 별도 legacy 제거 재설계는 이번 CLOSE에 추가하지 않는다.

### 3번 결과·고정

공개4문서의 상태·언어별 경계를 맞추고 실제 선택 의존성 SQLite만 attribution에 추가했다.
notice는 기존 생성기로 재생성 후 --check 통과했다. 특허 자료/새 library/외부코드를 추가하지 않았다.
아래 모든 명령exit0. 문서 links289개/9573링크(첫 원출력 기준), 자산10·entry33·metadata18이다.
links/자산은 시각검수·published/Release 검증을 대체하지 않는다.
제품 src/include/CMake diff0, [고정 입력](lp28-source-freeze.json)에 실제 제품 내용digest와
기존 PREP4소스 hash를 보존한다.4번은 이 소스에 대한 독립 검토·승인 원장 연결이며 제품 변경은 하지 않는다.
구형 소비자 조사 대상에서 삭제0. 운영/개발 저장 데이터의 소유 불명확 경로에는 접근/삭제하지 않았다.
S10 제품 코드 고정은 S11 PASS나 PREP 전체 완료가 아니다. 독립 결속은 다음 단계다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| CLOSE 문서링크 | verify-docs-links exit0·전체 로그 | PASS |
| CLOSE notice dependency notice is current: THIRD_PARTY_NOTICES.md | 해당 원출력·명령exit0 | PASS |
| CLOSE assets README uses only representative product UI screenshots | 해당 원출력·명령exit0 | PASS |
| CLOSE assets English README uses English UI screenshots | 해당 원출력·명령exit0 | PASS |
| CLOSE assets UI guide keeps product screenshots in the shared asset set | 해당 원출력·명령exit0 | PASS |
| CLOSE assets docs UI asset policy documents capture rules | 해당 원출력·명령exit0 | PASS |
| CLOSE assets managed UI asset manifest stays complete | 해당 원출력·명령exit0 | PASS |
| CLOSE assets capture script owns every documented UI asset | 해당 원출력·명령exit0 | PASS |
| CLOSE assets docs capture covers current screenshots | 해당 원출력·명령exit0 | PASS |
| CLOSE assets representative screenshot docs do not point at stale visual baselines | 해당 원출력·명령exit0 | PASS |
| CLOSE assets docs UI asset directory contains managed PNG files | 해당 원출력·명령exit0 | PASS |
| CLOSE assets VA documentation images keep full video frame bounds | 해당 원출력·명령exit0 | PASS |
| CLOSE entry VERSION=4.1.0 | 해당 원출력·명령exit0 | PASS |
| CLOSE entry branch context=v4.1.0 | 해당 원출력·명령exit0 | PASS |
| CLOSE entry CMake source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry README source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry README current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry README published tag | 해당 원출력·명령exit0 | PASS |
| CLOSE entry README published baseline | 해당 원출력·명령exit0 | PASS |
| CLOSE entry English README source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry English README current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry docs index source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry docs index current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry English docs index source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry English docs index current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry versioning policy source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry versioning policy current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry release policy source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry release policy current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry public review source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry UI guide source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry UI assets source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry UI asset manifest source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry UI asset manifest published baseline | 해당 원출력·명령exit0 | PASS |
| CLOSE entry UI asset verifier published baseline | 해당 원출력·명령exit0 | PASS |
| CLOSE entry backlog source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry backlog current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE entry roadmap source version | 해당 원출력·명령exit0 | PASS |
| CLOSE entry roadmap S00 status | 해당 원출력·명령exit0 | PASS |
| CLOSE entry latest published baseline remains v4.0.0 | 해당 원출력·명령exit0 | PASS |
| CLOSE entry release evidence exists | 해당 원출력·명령exit0 | PASS |
| CLOSE entry research gate dispatch | 해당 원출력·명령exit0 | PASS |
| CLOSE entry entry baseline dispatch | 해당 원출력·명령exit0 | PASS |
| CLOSE entry release metadata current tag | 해당 원출력·명령exit0 | PASS |
| CLOSE entry release metadata current roadmap | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata VERSION matches CMake project VERSION | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata README.md points to the current published release | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata README.md keeps release source-of-truth links lightweight | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata README.en.md points to the current published release | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata README.en.md keeps release source-of-truth links lightweight | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata historical v2.9 source-of-truth remains distinct from latest published v2.8 | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata default mode records published metadata verification as external gate | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata versioning policy separates source version and published release | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata versioning policy pins semver source fields | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata release policy separates source version and published release | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata release policy preserves latest published release note source | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata release policies require future signed tags | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata development backlog pins current source roadmap and public release boundary | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata docs index points to backlog as current release source of truth | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata public entry docs keep release evidence source-of-truth deduped | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata public review pins current release wording | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata UI guide pins current release wording | 해당 원출력·명령exit0 | PASS |
| CLOSE metadata UI asset policy pins current source and published baseline wording | 해당 원출력·명령exit0 | PASS |

원출력: [notice](public-evidence-8719c0a09f93be1e.txt), [링크](public-evidence-d4932b95aa6a12c6.txt),
[자산](public-evidence-0ffe196fae90c85e.txt), [entry](public-evidence-80fb8b4b9bcd5820.txt), [metadata](public-evidence-4289c5616093c9c7.txt).
이 단계 제품 실행/port/임시 runtime 산출물 없음. 실제 테스트 토큰 집계는 도구 부재로 미집계다.

## 4·5번 실행 정의

3번 커밋 `5e5f45d7` 완료. 링크 최종 재검사는289문서/9579링크/22이미지/160anchor·exit0이다.
아래 정의 후 source candidate·snapshot을 고정한다. 메인이 후보 생성과 패키지를 작성하고,
기존 단일 담당자(Astra/medium, 하위 위임 금지)가307개 변경 행을 직접 검토한다.
이 담당자는 위치 검증기 보완에 참여했으나 candidate/proof 재연결/승인 생성자는 아니다.
679개 엄격 동등 행만 자동 승계하며, 변경 행은 개별 판단 없이 hash만 갱신하지 않는다.
검토 중 source/snapshot이 바뀌면 해당 검토 결속을 다시 확인한다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| PREP-R01 | 현행 후보 | source audit 후보986개·미해결0, 기존/신규 hard contract 대조 | v4.1.0 |
| PREP-R02 | 독립 검토 | 변경307개 각 기능/dispatch/role/assertion/소스 의미와 승인 근거,679개 strict 승계 | v4.1.0 |
| PREP-R03 | 원자 재결속 | migration producer·4JSON readback 및 approval/evidence/native/inventory 검사 | v4.1.0 |
| PREP-R04 | 준비 소스 검토 | 기존 native8·actualENV94 소스/로그/정리와 등록 대조, 수정 없으면 재실행 안 함 | v4.1.0 |
| FINAL-S01 | 단기 안정화 | LP27 최종 실행 manifest의 build/auth/recording/env/entry/metadata/inventory/docs/closeout | v4.1.0 |
| FINAL-S02 | 증거 유효성 | 제품287파일 digest·binary/환경 대조 후 기존 codec67/ICE8·ENV94 유지 여부 확정 | v4.1.0 |
| FINAL-S03 | 정리 | 각 runner 소유 프로세스/port/temp·후보 검토root 최소자료 보존 후 정리 | v4.1.0 |

개별 실행 정의는 LP27 `최종 실행 manifest`와 중앙 기록/각 runner의 기존 case를 사용한다.
승인 범위는 단기만이며30분·실제 UI·120분은 이번 미진행이다. 외부 서비스·실기기는
사용자 명시 제외로 기록하며 PASS로 쓰지 않는다. PR/merge/tag/Release 실행 권한은 없다.
후속 결과에는 원출력 전체·개별 행·실패/정리·token start/end/consumed/elapsed/source를 남긴다.

### 독립 검토 1차: 기각과 보완 정의

[전수 검토](lp28-independent-review-01.md), [판정](lp28-independent-decisions-01.json),
[고정 입력 결속](lp28-review-package-01.json):307행 중270행은 소스 연결 범위 한정 인정,
37행 기각이다. 승인 producer는 실행하지 않았다. 이전2번의 추가 검사 공백 없음은 정정한다.
25행은 성공 검사를 오류 serializer에 연결했고, SRC-009/RULE10행은 UI 관측 대신 별도 API 객체를
연결했다. 기존 실제 UI helper로 재연결하며 실제 UI 실행 PASS를 뜻하지 않는다.
MEDIA-003은 generic client offer를 WHEP answer로 오인했다. 로컬 WHEP 성공 협상 검사를 추가한다.
제품 코드는 변경하지 않으며 S10 제품 고정은 유지한다. 아래 등록 뒤 보완/단기 검사한다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| PREP-R05 | 기각37행 보완 | 성공 serializer25·실제UI 관측11·WHEP1 연결, 후보/의미/독립 재검토. 전체 UI PASS 아님 | v4.1.0 |
| WHEP-L01 | oracle 자체검사 | 정상 SDP answer, 잘못된 status/type/offer/codec/mid/Location/민감 출력 거부 | v4.1.0 |
| WHEP-L02 | 로컬 offer/answer | 격리 loopback 서버·무음H264, native offer→POST /whep 201/application-sdp/answer/sendonly/mid | v4.1.0 |
| WHEP-L03 | 세션 수명 | 로컬 Location·ICE 읽기·DELETE·재삭제404, malformed offer 거부 | v4.1.0 |
| WHEP-L04 | 격리·정리 | 외부STUN/TURN 없음, 입력hash 불변, SDP/capability 비출력, 정상종료·port/temp 정리 | v4.1.0 |

WHEP-L은 안정화 signaling 전용이다. RTP/시각/브라우저/30분/120분/외부 WHEP PASS가 아니다.
HTTP4초와 기존 native 실행 상한을 유지한다. 실제 browser 실행은 이번 범위 밖이다.

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| WLS01 | 정상 offer/answer | 독립 SDP oracle 기대값 | v4.1.0 |
| WLS02 | status/type 거부 | 201/application-sdp 아닌 응답 | v4.1.0 |
| WLS03 | offer echo 거부 | DTLS/direction 및 원문 echo | v4.1.0 |
| WLS04 | codec/mid 거부 | H264/mid/rejected media | v4.1.0 |
| WLS05 | Location 거부 | origin/path escape·capability | v4.1.0 |
| WLS06 | SDP 경계 | 잘림/중복/크기상한 | v4.1.0 |
| WLS07 | ICE oracle | 정상/잘못된 shape | v4.1.0 |
| WLS08 | 삭제 oracle | DELETE/재삭제 | v4.1.0 |
| WLS09 | malformed oracle | 400 및 session 비생성 | v4.1.0 |
| WLS10 | local ICE | 외부STUN/TURN 거부 | v4.1.0 |
| WLS11 | child 종료 | timeout/overflow/signal | v4.1.0 |
| WLS12 | 출력 경계 | redaction/CLI | v4.1.0 |
| WLR01 | 격리 입력 | 소유root·무음H264 복사 | v4.1.0 |
| WLR02 | native helper | recvonly offer 메모리 전달 | v4.1.0 |
| WLR03 | 서버 준비 | 소유 서버 ready | v4.1.0 |
| WLR04 | ICE 설정 | localSTUN/빈TURN | v4.1.0 |
| WLR05 | 실제 협상 | POST→201 answer | v4.1.0 |
| WLR06 | Location | 로컬 session 경로 | v4.1.0 |
| WLR07 | ICE 읽기 | 실제 생성session response | v4.1.0 |
| WLR08 | 삭제 | 실제session DELETE | v4.1.0 |
| WLR09 | 재삭제 | 404 유지 | v4.1.0 |
| WLR10 | malformed | 400/Location 없음 | v4.1.0 |
| WLR11 | 정상 종료 | 서버 exit·port 해제 | v4.1.0 |
| WLR12 | 정리 | 입력불변·소유임시root 제거 | v4.1.0 |

실행 명령은 새 `verify-whep-local-signaling`과 `node --test scripts/internal/verify_whep_local_signaling.test.mjs`다.
compile30초/native10초/HTTP4초/전체180초 상한이며 미충족을 연장으로 처리하지 않는다.

WLS13 사전등록: listener 준비 실패의 고정 phase·허용 errno만 수집하며, 미등록 오류는 unknown,
경로·원문·SDP/capability는 출력하지 않는 반례. 안정화 자체검사이며 장시간/UI 비대상이다.
실제1차는 서버/native 시작 전 loopback 준비 실패였다. 아직 제품 실패로 분류하지 않는다.
실제 재실행 전에 해당 고정 진단을 보완하고, EPERM/EACCES 확인 시 승인된 로컬 검증의 실행 권한만 요청한다.

보완 후보1은 SRC-059/OPS-135가 같은 성공 상태·검사를 공유하여 facet 미지정2행,
RULE-012는 leaf helper의 직접 관측 식별 한계1행으로 미해결이었다. 공통 계약의 안전/운영 관점을
명시하고 실제 UI 생성 흐름의 geometry assertion 호출로 연결했다. 검사 의미나 정책을 완화하지 않았다.
별도 즉석 검증 호출은 dispatch parser 인자 순서를 뒤집어986개의 가짜 dispatch 오류를 만들었다.
이는 제품/후보 오류가 아닌 메인 호출 오류다. 인자를 바로잡은 `check-candidate.mjs`가
후보2의986개 semantic·shared 검사를 오류0으로 확인했다. 이 결과는 독립 승인/실제 UI PASS가 아니다.
최초 호출/후보/오류 결과를 최종 안전 증거에 함께 보존한다.

### WHEP 한정 보완 결과

신규 `verify_whep_local_signaling.mjs`/`.test.mjs`/`whep_local_offer.cpp`와 server dispatch,
MEDIA-003 source proof를 연결했다. 최초 self01은 신규파일 -x 준비 오류로 개별검사 미진입,
self02 이후 통과했다. local01/02는 서버 기동 전 reserve-http EPERM, 환경 권한 오류다.
진단 고정 errno/phase 보완 후 권한 경계를 명시한 local03은12/12 PASS였다.
실제 answer 비교를 표준 assert로 명시한 최종 코드에서 self05(13/13,exit0,157ms),
local04(12/12,exit0,3371ms/runner3324ms)를 재확인했다. 조건·HTTP4초·native10초는 불변이다.
메인이 전체 신규 소스와 실제 원출력, 정상종료/입력hash/정리를 대조했다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| WLS 실행준비01 | -x 미설정으로 명령 exit1; 검사 미진입, 이후 수정 | FAIL |
| WLR01 최초 준비 | local01/02 포트 예약 EPERM·서버/native 미시작, 이후 권한 실행 통과 | FAIL |
| WLR11 최초 종료판정 | local01/02 서버 미시작으로 runner가 FAIL; 실제 기동서버 종료 실패를 뜻하지 않음 | FAIL |
| WLS01 | 정상 offer/answer oracle self05 exit0 | PASS |
| WLS02 | 생성status/type 반례 self05 exit0 | PASS |
| WLS03 | echo/DTLS/direction 반례 self05 exit0 | PASS |
| WLS04 | codec/mid/rejected media 반례 self05 exit0 | PASS |
| WLS05 | Location escape 반례 self05 exit0 | PASS |
| WLS06 | SDP 잘림/중복/상한 self05 exit0 | PASS |
| WLS07 | ICE shape self05 exit0 | PASS |
| WLS08 | DELETE/재삭제 구분 self05 exit0 | PASS |
| WLS09 | malformed400·Location 없음 self05 exit0 | PASS |
| WLS10 | 외부 ICE 거부 self05 exit0 | PASS |
| WLS11 | native timeout/overflow/signal 거부 self05 exit0 | PASS |
| WLS12 | 안전 출력/exact CLI self05 exit0 | PASS |
| WLS13 | 고정 phase/errno/reason·unknown 원문 비출력 self05 exit0 | PASS |
| WLR01 | 격리 fixture/input SHA local04 exit0; 최초 권한실패 이력 보존 | PASS |
| WLR02 | native offer -Werror compile/recvonlyH264 local04 exit0 | PASS |
| WLR03 | 실제 서버 /health200 local04 exit0 | PASS |
| WLR04 | /webrtc/config localSTUN/빈TURN local04 exit0 | PASS |
| WLR05 | /whep POST201 SDP sendonly·H264·mid local04 exit0 | PASS |
| WLR06 | 상대 WHEP Location 범위 local04 exit0 | PASS |
| WLR07 | /ice200 후보shape local04 exit0; 연결성 미판정 | PASS |
| WLR08 | DELETE200/ok:true local04 exit0 | PASS |
| WLR09 | 재DELETE404 local04 exit0 | PASS |
| WLR10 | malformed400/Location없음 local04 exit0 | PASS |
| WLR11 | 서버exit0/signal없음/forcedfalse·TCP2/UDP닫힘 local04 exit0 | PASS |
| WLR12 | 입력/binary불변·root부재 local04 exit0 | PASS |

원출력: [self01](public-evidence-6a3a95520daa0410.txt), [02](public-evidence-eef9ab707679a6b6.txt), [03](public-evidence-ce3a029c250a676b.txt),
[04](public-evidence-19fde5af12044724.txt), [최종05](public-evidence-e89b061fe7e3d4d6.txt),
[local01](public-evidence-05f37948eabfd1aa.txt), [02](public-evidence-ffb8523fa7a6ad14.txt), [03](public-evidence-820ec1c0fb2eda9d.txt),
[최종04](public-evidence-773b33b2adfb9f07.txt), [구문/검토](public-evidence-97938841c456f7ee.txt).
SDP/session/capability 원문은 로그/저장소에 보존하지 않았다. source/binary SHA와 소형 결과만 보존했다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| local01/02 각 소유 media-server-whep-local root | 입력복사/빈저장소 | 각135694B | runner 종료·소유확인 삭제 | 입력불변·부재 | 각 log cleanup |
| local03 root | helper/registry/input | 1965195B | 정상종료·port해제 뒤 삭제 | 입력불변·부재 | local03 |
| local04 root4qfYTB | helper/registry/input | 1965195B | 정상종료·port해제 뒤 삭제 | 입력불변·부재 | local04 |
| lp28-whep-*.log | 비민감 소형원출력 | 각 로그실제 bytes | 최소 실패/성공 이력 보존 | 저장소이관 | 위10개 링크 |

한계: 제품mtime guard는 명시4파일만, 전체 제품 내용은 메인 freeze digest와 비교한다.
authoff 격리 실행이므로 capability 권한·RTP/ICE연결·실제UI PASS가 아니다.
token start/end/consumed=null(전용집계없음), elapsed/source는 각 실행 원출력에 기록했다.
최종 후보986개 semantic/shared 오류0이며, 공통 SRC059/OPS135 facet1쌍도 독립 재검토 대상이다.

### 독립 재검토·승인 재결속

고정 후보 `ef61a2337087aac2af1620d4deb6f099f0e86f7e83a6c28368d49f0cd2f3baa7`에 대해
최초 기각37개와 OPS135 공통 facet1개를 재검토했다. 나머지269개는 이전 심사 입력의 hard 내용과
동일함을 ID별 대조하여 기존 개별 판단을 유지했다. 새 기각0, 선택 소스/readback 결속307개 승인이다.
검토 담당자는 locator/WHEP 검사 구현에 참여했으나 후보/proof는 메인이 작성했고 메인이 실제 diff와
실행 증거를 별도 대조했다. 완전히 분리된 제3자 검토라고 주장하지 않는다.

- [재검토 전수](lp28-independent-review-02.md), [기계 판정307개](lp28-independent-decisions-02.json),
  [고정 패키지](lp28-review-package-02.json), [679개 엄격 동등 승계](lp28-migration-evidence-02.json).
- [최종 후보986개 검사](lp28-final-candidate-check.json), [승인 producer 원출력](public-evidence-d83ddb4037fb8dbb.txt),
  [원장 독립 재검증](public-evidence-bd0348d106ee97b6.txt).
- producer는 현재 tree/diff·후보·검토 SHA를 직접 대조한 뒤 audit/approval/implementation/native 네 파일을
  원자적으로 반영했다(exit0,80.567초). 승인 검사986개도 exit0/18.732초, 오류0이다.
- 이전 audit/approval 원본은 `5e5f45d7`의 동일 fixture에서 복원 가능하며 해시는 새 승인 원장에 있다.
  최초37기각·LP27 1067오류/435ID 기록을 삭제하거나 현재 PASS로 덮어쓰지 않았다.

한계: RULE013은 점 개수 표시, RULE015는 tbody 상태 문구, RULE016은 생성ID 표시를 관측한다.
이것만으로 좌표 전체·행별 독점 상태·ID 배정 정책의 전수 실행을 주장하지 않는다. 실제 exact UI 및
visual/role/scope/viewport/theme 판정은 최종 UI 영역에서 닫는다. MEDIA003 로컬 signaling도 RTP/브라우저
PASS가 아니다. 소스 승인 원장과 실행 결과는 별개이며 기능 전수 실행 완료로 승격하지 않는다.

진행 중 상태 진단의 일반 `ps`는 sandbox EPERM으로 거부됐고, 승인된 읽기 전용 PID/시간/CPU 확인은
성공했다. 프로세스 인자·환경은 출력하지 않았다. 제품/테스트 실패가 아닌 상태 조회 권한 경계다.

정합 검사 첫 실행은 exit1/633.266초였다. 오류는 `MEDIA-003 verifierEvidence file is not tracked` 1개,
global 오류0, 오류 반례15/15 PASS다. 신규 검증 소스를 Git 추적 등록하기 전에 검사한 메인 준비 누락이다.
제품/검증 assertion 변경 없이 승인 범위 신규 검증 파일7개만 stage하여 추적 선수조건을 보완한다.
커밋은 아직 하지 않으며 같은 정합 검사를 재실행한다. 첫 결과를 [원출력](public-evidence-9f5a1379ba719009.txt)과
[정합 보고](lp28-prep-feature-01.json)에 보존했다. 이전 즉석 parser 인자 오류는
[별도 진단](lp28-candidate-invocation-error.json)이며 실제 제품/정합 검사 실패와 구분한다.

동일4번 수정 범위에서 신규파일 등록 뒤 project inventory 전수 검사는 exit0/42.678초로 통과했다
([잘리지 않은 전체 원출력](public-evidence-629a0da14fae3ac2.txt)). native exact 계약 검사는 import 경계에서
`core canonical/source semantic binding drift`로 exit1/138ms, 개별 계약검사 미진입이었다
([원출력](public-evidence-f1003b0ab40b8bf2.txt)). runtime UI 실패나 PASS가 아니다.
producer가 변경한 승인 증적과 독립 runtime oracle의 보호 projection을 직접 대조한 뒤에만
재결속 여부를 판단한다. hash를 자동 갱신하거나 보호 assertion을 제거하지 않는다.
스크립트 인벤토리 후속 명령은 fail-stop으로 미실행이며 S11 단기도 아직 시작하지 않았다.

같은 PREP-R03 내부 보완의 실행 전 정의:

| 제목 | 수행내용 | 수행 상세 내용(확인 방법) | 몇버전부터 들어갔는지 |
| --- | --- | --- | --- |
| PREP-R03 core 결속 | 승인된14행 projection과 상수2개 연결 | canonical/route/role/selector/expectedBehavior 불변을 직접 대조하고 core 계약 검사 | v4.1.0 |
| PREP-R03 combined 결속 | core→combined→native 연결 | 기존 combined catalog 계약 및 native exact 계약을 fail-stop 순서로 실행; 새 UI 실행/PASS 아님 | v4.1.0 |

이 guard는 sourceSemanticDigest 하나가 아니라 canonical5·semantic7필드를 직접 hash한다.
현재14행 차이는 앞선 승인된 연결이며,11행의 evidenceToken/action symbol도 runtime semanticTokens로
전달되므로 단순히 “내용 무변경”이라고 하지 않는다. 새 제품 정책·assertion 완화·자동 증거 재생성은 없다.
native manifest에 실행 결과 기준(method/route/status/selector/expectedBehavior) 변경은 없고,
코어/통합 소비자 연결만 해당 검증으로 다시 판단한다. S11/실제 UI 후속 단계는 계속 보류한다.

### PREP 최종 판정

메인이 projection12필드의 이전/현재 hash와 변경14ID, 현재986개 proof의 core 모듈 직접 참조0을
재대조했다. 읽기 보조 명령의 최초 Git JSON 출력은 기본 버퍼 부족(ENOBUFS)으로 미진입했고,
파일 크기를 수용하는 읽기 버퍼로 재호출하여 동일14ID·digest를 확인했다. 검증 timeout 변경은 아니다.
[독립 읽기 검토](lp28-core-binding-review.md)와 [14행/소비자15파일 전수](lp28-core-binding-review.json)를 보존했다.
수정은 core library·core 자체검사의 고정 기대값2개뿐이며 guard/assertion을 유지했다.

- [구현 증적 재검증](public-evidence-d427d9d96b0bb9a2.txt): exit0/627.113초,986행·오류0·반례15/15.
  [구조화 결과](lp28-prep-feature-02.json). 최초 미추적 실패는 위에 보존한다.
- [core 계약](public-evidence-04b4ab2d034d490d.txt): exit0/2.061초,288case의 계약17개 PASS.
- [통합 oracle 계약](public-evidence-46c04320419eb835.txt): exit0/356ms,424case의 계약3개 PASS.
- [native 실행 목록 계약](public-evidence-343be72f8f044fcc.txt): exit0/16.294초,424case(positive423/negative1)의 계약60개 PASS.
  실제 브라우저 실행은 아니다. producer 이후 추가 fixture 자동 재생성은 없었다.
- 제품 소스/시간·ID·저장·보존·API/권한 계약은 이번 보완으로 변경하지 않았다.
  core 소비자 상수2개는986개 source proof의 직접 역할/dispatch에 포함되지 않으므로 해당 정합 결과를 유지하고,
  영향은 core→combined→native 검사로 확인했다. 원장 검사/기능 전수/실제 UI PASS를 혼용하지 않는다.

## PREP 개별 실행 결과

[개별 판정 전수표](lp28-prep-item-results.md)는 원출력 5204행을 보존한다.
inventory 상위check18개와 내부assert5081행을 구분한다. 최초 미추적 실패와 최종 재검증을 함께 남겼다.
스크립트 인벤토리12개도 exit0/33.836초로 통과하여 PREP 검토·결속·실행 연결을 마감했다.
전체UI/30분/120분은 미실행이며 S11 단기 검증은 다음 단계다.

문서 마감 검사: `verify-docs-links` exit0(293문서/9620링크/오류0),
`verify-docs-ui-assets`10개 exit0, `git diff --check` exit0.
기존 candidate-check 역사 파일과 최종 후보 검사 파일을 분리 보존했다.
stage는 신규 소스 추적 준비일 뿐 실패 단계 커밋이 아니었으며 위 검증 통과 뒤 PREP 범위를 커밋한다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| docs links | [원출력](public-evidence-67d81cae1d8dcb56.txt),293문서·9620링크·오류0·exit0 | PASS |
| 대표 제품 이미지 | [자산 원출력](public-evidence-39afd6dfce6c9d11.txt),README 대표 UI | PASS |
| 영문 이미지 | 같은 명령·영문 README UI | PASS |
| 공유 이미지 집합 | 같은 명령·UI guide | PASS |
| 캡처 정책 | 같은 명령·capture rules | PASS |
| 관리 manifest | 같은 명령·asset manifest | PASS |
| 캡처 소유 | 같은 명령·모든 documented asset | PASS |
| 현재 캡처 연결 | 같은 명령·current screenshots | PASS |
| 오래된 baseline 참조 거부 | 같은 명령·대표 이미지 링크 | PASS |
| PNG 존재 | 같은 명령·관리 asset directory | PASS |
| VA frame bounds | 같은 명령·full video frame bounds | PASS |
| 공백 검사 | [원출력](public-evidence-97778dcc5336f85b.txt),exit0 | PASS |

자산 정책/존재 검사이며 실제 시각·모바일 품질 검토 PASS를 의미하지 않는다.

stage 후 신규파일까지 포함한 공백 검사에서 이관한 검토 md3개의 여분 EOF 빈 줄을 발견해 정리했다.
독립 판정 JSON/근거 내용/승인 digest는 변경하지 않았으며 staged 공백 검사로 다시 확인한다.

## S11 최종 단기 실행

후속 LP29 정정: 아래 개별 실행 PASS는 유효하지만 공통 `verify-code-comments`가 이 실행 묶음에서
누락됐고 LP29 실제 predev에서 FAIL했다. 따라서 S11 최종 단기 전체 완료 표현은 부분 완료다.
[실제 실패·판정 경계](lp29-final-validation.md#명시-승인-후-실제-실행-결과)를 따르며 과거 결과는 보존한다.

PREP 커밋 `fa5afd8d` 이후 FINAL manifest의 빌드·격리 인증·녹화 통합·환경·entry·metadata가
통과했다. 첫 close-out dry-run은 `release policy missing snippet: v4.1.0 Release Close-out Runbook`으로
exit1이며 6개 검사 중 문서 경계1개만 실패했다. 실제 문서에 v4.0.0을 현재 소스로 설명하는 낡은 절이
남아 있는 원인을 확인했다. 제품 실패나 명령 부재가 아니다.

같은 FINAL-closeout 단계 안에서 현재 v4.1.0 순서를 기존 승인·검증 정책에 맞춰 추가하고,
v4.0.0 절을 과거 공개 이력으로 정정한다. 기존 검증기의 문자열·합격 기준은 바꾸지 않는다.
동일 dry-run과 문서·버전 영향 검사 후 후속 마감을 진행한다. 제품/인증/녹화 코드는 바뀌지 않으므로
이미 통과한 단기 실행은 유지한다. 최초 실패 원출력도 최종 증적에 함께 보존한다.

### S11 단기 결과와 해석

제품 소스는 `13d82e46`의287파일/digest 고정을 유지하며 실제 실행 HEAD는 `fa5afd8d`다.
새 인증값5개는 검증 프로세스에만 전달했고 `MEDIA_SERVER_VERIFY_AUTH_VISUAL=0`을 사용했다.
운영 계정·외부 서비스·실기기를 사용하지 않았다. [실행 명령·UTC·exit·전체 로그 SHA](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`lp28-final-short-summary.json`),
[개별 판정 및 정리 전수](lp28-final-item-results.md)를 보존한다. 원출력은 끝 공백도 유지한 무손실 gzip이다.

| 실행 | 직접 결과 | 범위/한계 |
| --- | --- | --- |
| 전체 빌드 | exit0/850ms, AI on·YouTube off, 기존 archive/binary SHA 유지 | 이번 제품 변경 없음 |
| 인증 bootstrap/users/routes | exit0,19/72/146 PASS, 각6.905/9.868/18.001초 | 격리 HTTP/HTML, 실제 시각 검사 아님; routes 보조 포함 출력148행과 요약146 구분 |
| 현행 녹화 5단계 | exit0/125.422초,35+40+10+46+25=156 PASS | API/auth/lifecycle/default/실제 앱 |
| 실제 앱 두 기동 | 각각 완전 출력2개, HTTP200·파일 크기/hash·기존ID 유지·새ID 생산·복제복구 원본불변 | app25 PASS/81.669초, 두 프로세스 exit0·강제종료 없음 |
| HTTP 관측 | health 제외346건·최대2882ms·실패0 | 기존4초 이내 관측, 별도 latency-only 모드 새 실행 PASS 아님 |
| GStreamer 환경 fixture | exit0/4.386초,20검사 PASS·20root 정리 | 기존 actual94의 대체가 아님 |
| entry/metadata | 각각33/18 PASS; 문서 보완 후 동일 검사도 통과 | local consistency, 원격 published 조회 아님 |
| close-out dry-run | 최초5PASS/1FAIL→문서 보완 후6PASS/exit0/86ms | 실제 push/PR/merge/tag/Release 없음 |
| 기존 증거 유지 | 현재 codec67·ICE8, 실제 ENV12 94 및 native 복합8 | [소스·바이너리·환경 대조](lp28-final-evidence-reuse.json)의 한정 범위, 새 실행으로 집계 안 함 |

`eventOutputs()`는 전체 페이지에서 같은 참조/job·`jobState=complete`·`completeness=complete`·두 파일을
검사한 뒤 파일 응답/hash를 대조한다. 중간 `terminalObservations.fullOutputPass=false`는 관측만으로
전체 합격을 만들지 않는 고정값이며 이 최종 판정을 대신하지 않는다. `mixedStates=true`는 실행 동안
intent 등 여러 전이 상태를 관측했다는 뜻이다. `latencyPass=false`도 actual-app과 별도 latency-only
모드 구분이다. `fullFoundationPass/resourceTrendPass/uiFulltestPass=false`는 그대로 보존한다.

첫 페이지 준비 중 health 연결 거부는 준비 polling이며 실제 요청 오류로 확대하지 않는다. 정상/손상
fixture의 예상 file evidence 거부 로그는 해당 반례와 함께 보존했다. timeout·assertion·제품 정책을
완화하지 않았다. 제품 불변에 따라 이번 문서 보완 뒤 인증/녹화 전체를 다시 실행하지 않았다.

메인의 원출력/코드 대조와 단일 담당자의 읽기 검토에서 계약 완화·UI/장시간 승격을 발견하지 않았다.
임시 빌드 캐시가 남아 있음을 확인하여 마지막 소유 정리 대상에 포함했다. 최종 삭제 결과는 아래에 기록한다.

### 미실행·명시 제외

| 제목 | 수행내용 | 사유 | 완료 evidence로 사용할 수 없는 경계 |
| --- | --- | --- | --- |
| 30분 | 공통 runner의 실제 duration/iteration | 이번1~5는 단기 범위 | 릴리즈 필수, 단기/fixture로 대체 불가 |
| 실제 UI·브라우저 미디어 | exact controls/role/scope/viewport/theme/시각/metadata | 이번 실행 범위 밖 | source proof986/native424는 실행 PASS 아님 |
| 공통120분·녹화120분 | 자원·drift·지속영상·보존/복구 | 이번 단기 범위 밖 | 서로 또는30분으로 대체 불가 |
| 외부 서비스·실기기 | 실제 외부 endpoint/장치 | 사용자 명시 제외 | PASS나 조건부 후속으로 되살리지 않음 |
| PR·CI·main·서명tag·Release | 외부 릴리즈 동작 | 별도 승인·최종 로컬 gate 필요 | 이번 개발 브랜치 push와 구분 |

이번 세션 전용 token start/end/consumed 집계는 없으며 미집계다. 개별 elapsed/source/UTC는
각 원출력 첫/마지막 JSON에 있다. 과거 실패와 현재 PASS를 함께 보존하며 릴리즈 완료라고 하지 않는다.

### 최종 임시 자료 정리

[파일·링크 소유/크기/SHA 전수](lp28-cleanup-manifest.json)를 먼저 보존하고 삭제했다.
첫 목록 수집은 symlink 안전 guard에서 exit1로 중단했으며 삭제는 수행하지 않았다. 읽기 확인으로
빌드 cache의 GStreamer 링크277개임을 확정한 뒤 링크 대상을 추적하지 않는 목록/삭제를 사용했다.
시스템 패키지나 원본 미디어를 삭제하지 않았다. `lsof +D`는 exit1/출력 없음으로 열린 핸들이 없었다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| `/private/tmp/media-server-lp28.K2YANY` | 후보/검토/원출력/빌드cache, 일반파일75·링크277 | 93,498,346B(링크 대상 제외) | 최소 증적 이관 후 정확 경로 삭제 | `rm -rf` exit0, root 부재 확인 exit0 | cleanup manifest |
| `lp28-final-*.log.gz`15개 | 비민감 전체 명령 출력 | 원본653,818B→보존53,541B | gzip 무손실 이관·SHA/해제 일치 | 보존 | 단기 summary의 개별SHA |
| 실제 앱 latency/process4파일 | 요청/잠금 계측·두기동 종료 | 430,704B | 기존 runner 원형 보존 | 보존 | 단기 summary extra |
| 이전 audit/approval·최종 원장 | Git 추적 fixture·독립검토 | 원본 크기는 cleanup manifest | 중간 생성본만 삭제 | 이전5e5f45d7·최종fa5afd8d 및 LP28 artifacts로 복원 | Git/독립판정 |

개별 인증3·환경20·녹화8개 root 정리는 단기 개별 결과의31행에 있다. 각 원출력의 size/absence/port
확인을 보존했고 actual 앱은 두 프로세스 정상종료·TCP/UDP 해제를 확인했다. 이번 작업 소유 정리 blocker는 없다.
원출력15개는 압축 파일에서 복원 가능하며 중간 후보·캐시 생성본은 삭제되어 필요하면 재생성해야 한다.

### 최종 문서 마감 검사

아래에는 정리 결과와 최신 표를 반영한 뒤의 실제 원출력을 보존한다.

명령은 순서대로 실행했고 실패 뒤 다음 명령을 실행하지 않는 방식이다. source `fa5afd8d`와 이번 문서 diff, token start/end/consumed는 전용 집계 부재로 미집계다.

명령: `./server.sh verify-docs-links`, exit=0, 도구 elapsed=0.021757042초.

```text

== Docs link verification summary ==
- markdown files: 294
- local links: 9647
- local images: 22
- local anchors: 163
- indexed docs: 76
- index coverage exclusions: 209
- failures: 0
```

명령: `./server.sh verify-docs-ui-assets`, exit=0, 도구 elapsed=0.000006916초.

```text
[pass] README uses only representative product UI screenshots
[pass] English README uses English UI screenshots
[pass] UI guide keeps product screenshots in the shared asset set
[pass] docs UI asset policy documents capture rules
[pass] managed UI asset manifest stays complete
[pass] capture script owns every documented UI asset
[pass] docs capture covers current screenshots
[pass] representative screenshot docs do not point at stale visual baselines
[pass] docs UI asset directory contains managed PNG files
[pass] VA documentation images keep full video frame bounds

== Docs UI asset verification summary ==
- pass: 10
- fail: 0
```

명령: `./server.sh verify-v410-entry-baseline`, exit=0, 도구 elapsed=0.0000055초.

```text
[PASS] VERSION=4.1.0
[PASS] branch context=v4.1.0
[PASS] CMake source version
[PASS] README source version
[PASS] README current roadmap
[PASS] README published tag
[PASS] README published baseline
[PASS] English README source version
[PASS] English README current roadmap
[PASS] docs index source version
[PASS] docs index current roadmap
[PASS] English docs index source version
[PASS] English docs index current roadmap
[PASS] versioning policy source version
[PASS] versioning policy current roadmap
[PASS] release policy source version
[PASS] release policy current roadmap
[PASS] public review source version
[PASS] UI guide source version
[PASS] UI assets source version
[PASS] UI asset manifest source version
[PASS] UI asset manifest published baseline
[PASS] UI asset verifier published baseline
[PASS] backlog source version
[PASS] backlog current roadmap
[PASS] roadmap source version
[PASS] roadmap S00 status
[PASS] latest published baseline remains v4.0.0
[PASS] release evidence exists
[PASS] research gate dispatch
[PASS] entry baseline dispatch
[PASS] release metadata current tag
[PASS] release metadata current roadmap
== v4.1.0 entry baseline summary ==
pass=33 fail=0
```

명령: `./server.sh verify-release-metadata`, exit=0, 도구 elapsed=0.000005917초.

```text
[pass] VERSION matches CMake project VERSION
[pass] README.md points to the current published release
[pass] README.md keeps release source-of-truth links lightweight
[pass] README.en.md points to the current published release
[pass] README.en.md keeps release source-of-truth links lightweight
[pass] historical v2.9 source-of-truth remains distinct from latest published v2.8
[pass] default mode records published metadata verification as external gate
[pass] versioning policy separates source version and published release
[pass] versioning policy pins semver source fields
[pass] release policy separates source version and published release
[pass] release policy preserves latest published release note source
[pass] release policies require future signed tags
[pass] development backlog pins current source roadmap and public release boundary
[pass] docs index points to backlog as current release source of truth
[pass] public entry docs keep release evidence source-of-truth deduped
[pass] public review pins current release wording
[pass] UI guide pins current release wording
[pass] UI asset policy pins current source and published baseline wording

== Release metadata consistency summary ==
- current version: 4.1.0
- current tag: v4.1.0
- latest published tag: v4.0.0
- published metadata: external-not-checked
- pass: 18
- fail: 0
```

명령: `git diff --check`, exit=0, 도구 elapsed=0.000005208초.

```text
(출력 없음)
```


최종 문서 실행의 개별 판정은 다음과 같다. 앞선 실행과 분리해 보존한다.

| 제목 | 수행내용 | 결과(pass/fail) |
| --- | --- | --- |
| README uses only representative product UI screenshots | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| English README uses English UI screenshots | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| UI guide keeps product screenshots in the shared asset set | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| docs UI asset policy documents capture rules | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| managed UI asset manifest stays complete | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| capture script owns every documented UI asset | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| docs capture covers current screenshots | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| representative screenshot docs do not point at stale visual baselines | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| docs UI asset directory contains managed PNG files | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| VA documentation images keep full video frame bounds | 정리 후 `./server.sh verify-docs-ui-assets` 최종 실행·위 원출력 | PASS |
| VERSION=4.1.0 | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| branch context=v4.1.0 | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| CMake source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| README source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| README current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| README published tag | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| README published baseline | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| English README source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| English README current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| docs index source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| docs index current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| English docs index source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| English docs index current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| versioning policy source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| versioning policy current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| release policy source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| release policy current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| public review source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| UI guide source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| UI assets source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| UI asset manifest source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| UI asset manifest published baseline | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| UI asset verifier published baseline | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| backlog source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| backlog current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| roadmap source version | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| roadmap S00 status | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| latest published baseline remains v4.0.0 | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| release evidence exists | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| research gate dispatch | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| entry baseline dispatch | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| release metadata current tag | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| release metadata current roadmap | 정리 후 `./server.sh verify-v410-entry-baseline` 최종 실행·위 원출력 | PASS |
| VERSION matches CMake project VERSION | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| README.md points to the current published release | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| README.md keeps release source-of-truth links lightweight | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| README.en.md points to the current published release | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| README.en.md keeps release source-of-truth links lightweight | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| historical v2.9 source-of-truth remains distinct from latest published v2.8 | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| default mode records published metadata verification as external gate | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| versioning policy separates source version and published release | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| versioning policy pins semver source fields | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| release policy separates source version and published release | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| release policy preserves latest published release note source | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| release policies require future signed tags | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| development backlog pins current source roadmap and public release boundary | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| docs index points to backlog as current release source of truth | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| public entry docs keep release evidence source-of-truth deduped | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| public review pins current release wording | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| UI guide pins current release wording | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| UI asset policy pins current source and published baseline wording | 정리 후 `./server.sh verify-release-metadata` 최종 실행·위 원출력 | PASS |
| 문서 링크 전수 | 정리 후 294문서/9647링크·오류0 | PASS |
| 공백 최종 | 정리 후 git diff --check exit0 | PASS |

### 커밋·푸시 판단

1번 `f8ed4546`·`4a213d5b`, 2번 `13d82e46`, 3번 `5e5f45d7`, 4번 `fa5afd8d`로
분할했다. 이 기록을 포함한5번 마감은 문서 보완·단기 증거·정리 결과만 별도 커밋한다.
이번1~5의 미해결 실패/제품 변경/cleanup 잔여는 없으며 최종 stage 공백·범위 확인 후 커밋 가능하다.
fresh fetch에서 개발브랜치 behind0/ahead10(이 기록 커밋 전), main `431397d9`를 확인했다.
앞선 HW 작업5커밋도 누적 push 대상이며 이번에 판정·기존 유효 증거를 마감한 범위다.
최종 커밋 뒤 clean과 원격 관계가 유지되면 사용자 승인대로 개발브랜치만 non-force push한다.
PR·병합·태그·Release는 수행하지 않는다. 최종 실제 hash/원격동기는 Git과 최종 응답에서 보고한다.
