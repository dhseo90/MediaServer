# v4.5.0 실행 구조·성능 안정화 계획

2026-11-29 동결 제품의 검증과 남은 출시 조건은 [v4.5.0 릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계)에 정리했다. 소유자는 과거 Media Abort의 불확실성을 인수했다. Native Linux 실기 인수는 대기 중이며, 아래 개발 판단과 실행 권한은 각각 명시된 당시 후보에 귀속된다.

2026-11-19 격리 통합 후보 결정. 사용자 승인에 따라 연속된 정상 Finalize는 R07의 유효 Coverage에서 신규 Raw와 SourceBinding을 재인증한다. 증명이 끊기면 전체 재인증한다. Currentness가 바뀐 결과는 게시하지 않으며 기존 요청 시도 상한 안에서 전체 재인증한다. 64 receipts·선택 Raw 32개·60초와 P0-02/03의 복사 전 예약을 유지한다. 11월 19일 당시 원본 적용, 일반·진단·HTTP Runtime은 미실행이었다. 이후 동결 제품의 일반 미디어 120분과 승인 부하의 Memory B/R은 통과했다. 아래 시점별 기록의 VERIFIED·FAIL은 해당 Fingerprint에 귀속된다.

격리 후보의 2차 영향 회귀에서 Native 1,674개, 진단 이벤트 해석 22개, 실행 제어 4개가 통과했다. 1차 Visual 최초 게시 실패와 두 빌드의 식별자는 동일 작업 Evidence에 보존했다. 이 결과의 적용 범위는 해당 통합 후보의 직접 검사까지다.

독자는 v4.5.0 개발·검토를 이어받는 Codex와 개발자다. v4.5.0 실행 구조·성능 안정화 동안
유지하는 현행 계획이며, 실행 로그를 누적하는 중앙 원장이 아니다. 후속 작업은 이 문서와
해당 작업에 필요한 코드·계약만 읽는다. 매번 과거 실행 전체를 전수 조사하지 않는다.

[장기 로드맵](v410-v49-recording-search-roadmap.md)은 버전별 목표·범위·의존·완료 조건,
[backlog](development-backlog.md#v450-잔여-개발과-릴리즈-순서)는 남은 작업과 현재 우선순위를 소유한다.
이 문서는 승인된 방향·개발 단계·채택 조건·보류 결정을 소유한다.
[Inventory](project-feature-test-inventory.md)는 기능별 정상·오류·경계 정의,
실행 Evidence는 정확한 Source·명령·결과·실패 원본을 소유한다. 결과를 여러 문서에 전수 복사하지 않는다.

## 현재 상태와 승인

아래 후보를 평가할 당시 Currentness/Preparation 결정은 **CURRENT_POLICY_HOLD / IMPLEMENTATION_NO_GO**다.
당시 공식 제품 HEAD는 `d9e535d97efb2252ff0fffd60f8d77e6e3e0260b`, 계약은 `v2-recorder-search-1`이다.
사용자 원본 HEAD `5a3b7b9a0890e2a7950c644ed398092e378a5da5`의 미커밋 변경과 공식 제품 기준을 구분한다.
아래 날짜별 승인·후보 검토는 당시 이력이며 신규 구현·실행 권한이 아니다.

### Currentness/Preparation HOLD 결정

C1-S Warm 실행에서 진행 중 Currentness Validate 거부와 Mutation Witness 인과관계,
Preparation 직렬화 및 후행 대기를 확인했다. Retry 소유자는 선행 #3/#4이며 후행 #2/#5는
각각 약 2383ms/2853ms 대기 후 게시 모델을 재인증해 재사용했다. 목표 503/Header Timeout은
재현되지 않았다. 선택 채널의 정당한 Mutation 거부와 비Retention 변경의 Rebase 거절을 유지한다.
Mutex는 Source 슬롯·LRU·Model Publication·Retry 자료·Playback/Snapshot 정합성과 수명을 보호한다.
대기 전체를 제거 가능한 비용으로 보지 않으며 안전한 새 비용 제거 지점이나 최소 Lock 분리 경계는 미확정이다.
현재 직렬화와 Retry 자료 회수를 유지한다. C1/C2/C3 구조 변경 구현 GO, EP2/EP3 자동 착수,
Private DTO 자동 재개는 없다. 이 HOLD는 문제 해결 완료나 Release 자격이 아니다.

- 설계 검토: `evidence/c1s-preparation-design-59xugdu0/`
  (Manifest SHA256 `c1f6faea2edb4a9395f10f4c468402ad2ce655891cb0ba249befbc21b1d089ee`).
- C1-S 제품 관측: `evidence/c1s-run-trqlptkc/`
  (Manifest SHA256 `fe057d23fcda2d57aa2fc258243f0238e1ca91c6635863e3b73dde32d761daa4`).
- 공식 State45 실패: `evidence/search-official-state45-20261031-tjwjylko/`.
  Request 233/234의 정확한 Mutation 원인은 여전히 미입증이다. 공식 State45와 C1-S는 서로 다른
  실행·Binary·검증 범위이며 C1-S 정상 응답은 State45 PASS 또는 공식 성능 개선 증거가 아니다.

공식 상태: Recorder Lifecycle GO, Search Publication/Rebase GO, C1-S Currentness 원인 관측 VERIFIED,
Preparation 구조 변경 HOLD, State45 FAIL, Memory P0·Readiness120·Release·Private DTO HOLD,
EP1 유지, EP2/EP3 미착수.

HOLD 재검토에는 다음 중 새로운 직접 근거 또는 별도 승인이 필요하다.

1. 안전하게 제거 가능한 Preparation 내부 비용의 실제 코드·측정 근거.
2. Currentness/Publication/Owner 불변식을 유지하는 실제 최소 변경 경계.
3. 공식 503/Timeout에 대응하는 Mutation/Retry/Preparation의 새로운 직접 인과 증거.
4. 별도로 명시적 승인된 Release 후속 검증 범위.

위 조건의 존재 자체는 구현·실행 자동 승인이 아니다. 시간 경과나 기존 실패의 존속만으로
분석·실험을 반복하지 않는다. 별도 승인된 다른 로드맵 작업까지 금지하는 결정은 아니지만,
그 작업도 이번 문서 수정 승인에 포함되지 않는다.

### Source A의 K09/A02 계층별 수용 결정

2026-11-03 사용자 승인으로 [Inventory의 V450-K09/A02](project-feature-test-inventory.md)에
계층별 취소·미게시 수용 기준을 명시했다(`K09_A02_LAYERED_ACCEPTANCE_RECORDED`).
범위는 Source A `d9e535d97efb2252ff0fffd60f8d77e6e3e0260b`와 지정된 영향 검증뿐이다.
기존 정본에서 HTTP Cancel Wins를 별도 독립 필수 Gate로 요구하는 명시적 규칙과의 충돌은
확인되지 않았다. 기존 [42 완료 기록](https://github.com/dhseo90/MediaServer/blob/d6cb44fca4fb057a2e931f008ee71d7bbf015b99/docs/release-artifacts/v4.5.0/development-results.md#42-사용자-확인-기반-a-기록-검토-apiui-연결)도
브라우저 취소 요청·게시 결과 보존과 Native 실행 중 취소·미게시를 구분한다.

- 기존 Native 184 PASS의 게시 전 취소·영속 미게시·독립 재Open 증거와 HTTP의 정상 저장·조회,
  Catalog/Package 연결, 완료 결과 보존, 권한 회수·미게시, 정상 Shutdown/Cleanup을 각 관측 범위에서 수용한다.
- H03의 기존 `COMPLETE_WINS_VERIFIED`는 실제 DELETE 요청 후 최종 Job `completed`, Result Identity,
  저장 Record 및 목록·조회 보존을 확인한 범위다. 새 수용 표기는 `HTTP_COMPLETED_OUTCOME_VERIFIED`다.
  DELETE 수신 당시 상태와 정확한 게시·취소 선후/승자 시점은 미입증이므로
  `DELETE_PUBLICATION_ORDER_UNPROVEN`, `HTTP_CANCEL_WINS_NOT_OBSERVED`를 유지한다.
- 이 미관측만을 K09/A02의 새로운 독립 출시 차단으로 추가하지 않는다. 잔여 위험의 제한적 수용이며,
  Native를 HTTP 취소 우선 PASS로 승격하지 않는다. `HTTP_IMPACT_PARTIAL_VERIFIED`도 유지한다.
  취소·게시 동작이나 출시 Source가 달라지면 증거 적격성을 다시 판단한다. H03 재현을 자동 재개하지 않는다.

기존 Evidence와 판정·해시는 변경하지 않는다. Native는
`evidence/ep4-a-gap-closure-3_4iq6dp/`, HTTP는
`evidence/ep4-a-http-once-run-yerwcppp/`, H03 경계 분석은
`evidence/ep4-h03-cancel-boundary-na3qbxua/`에 있다.
H03 분석 Manifest SHA256은 `317816a6d3d3c5bf64bc075cb251f09ccba2050340e6b47e43c2c9306b79960f`다.

별도 API/UI/browser·Recovery/Restart·일반 안정화/30분 요건과 State45 FAIL,
Memory P0·Readiness120·Release HOLD는 불변이다. Native/단기 HTTP로 RSS·Owner·장기 안정성을
대체하지 않으며 Currentness/Preparation·Private DTO HOLD, EP1 유지·EP2/EP3 미착수도 그대로다.
이번 승인은 이 두 정본의 최소 문서 반영뿐이며 제품·Native·UI·장시간 실행이나 Commit/Push를 포함하지 않는다.

### 이전 기준과 승인 이력

이전 2026-10-28 KST 공식 실행 증거의 제품 기준은 branch `v4.5.0`, Source HEAD

2026-11-10 당시 제품 `4320174b8c0f0cd2a8a2599b0ab2281cf5167e3a`는 State45·Recovery VERIFIED다.
Memory P0는 `MEMORY_P0_EXTERNAL_BOUNDARY_REQUIRED / HOLD`, Readiness120·Release는 HOLD이며,
Memory P0 요건 면제나 OS 강제 격리 개발 승인이 아니다. 현재 일반 미디어120분과 모델 재편입 시의
활성 Q01/N03 적용은 [Inventory 정본](project-feature-test-inventory.md#v450-readiness120-출시-적용-범위)을 따른다.
이번 범위 결정은 모델 신규 실행·장시간/UI·Release 승인이 아니다.

아래 2026-10-28 Source·승인·표와 이어지는 과거 실행 증거는 당시 기록으로 보존한다.
완료된 State45/Recovery를 다시 실행하거나 당시 단회 승인을 재사용하는 근거로 쓰지 않는다.

2026-10-28 KST 공식 실행 증거의 제품 기준은 branch `v4.5.0`, Source HEAD
`08493307528d72a42c11ed67a49c2ee14e64d017`이다. 최초 문서 개정 시작 시 Index·Worktree는 clean이었다.
계획 최초 반영 Commit `0cdd18b0037e1f7ceed86a1853b8f90b26e62ee0` 및 후속 문서 Commit은
제품 실행 Source와 구분하며 기존 증거 SHA를 문서 HEAD로 바꾸지 않는다.
EP1 개발·단기 제품 검증의 기준 HEAD는 `5f02c6f310720d3d95e8529113fdf8cb8b2306ec`이며,
위 공식 Source 이후 두 Commit은 문서 변경이다. EP1은 이 기준 위의 미커밋 제품 바이트로
검증됐으며 아래 Result·Patch·Source manifest에 결속된다. 당시 승인 범위는 검증된 EP1과
정본 문서 총 14개 파일의 Commit 및 사전 결속이 통과한 공식 State45 단회 실행이었다.
Commit 식별은 Git 이력을 따르며 과거 실행의 Source HEAD를 새 Commit으로 바꿔 쓰지 않는다.
2026-10-29 KST 이번 계약 검토 시작 기준은 `5a3b7b9a0890e2a7950c644ed398092e378a5da5`,
Index·Worktree clean이다. EP1 Commit `fa820bcbcb05de425938bd44be6fa21c339a4d05`와 결속 수정은 유지한다.
B안은 별도 승인 아래 후보 구현·Native 검증 후 미채택·14개 파일 복구를 완료했다.
당시 범위는 정본 3개 갱신과 코드 계약 검토였다. 후속 사용자 승인으로 같은 HEAD의 기존 문서
수정을 보존하고 아래 제한된 멤버십 계약의 한 건 수직 구현·Native 검증을 수행했다.
Commit·Push·제품 전체 Build/HTTP/State45는 이번 승인에 포함되지 않는다.
원격의 과거 상태로 이 로컬 기준을 대체하지 않는다. 문서 개정은 제품 구현·검증 완료가 아니다.

| 항목 | 현재 결정 |
| --- | --- |
| 승인된 방향 | 개발 기간이 늘어나더라도 실행 경계·소유권·자원 배분·누적 혼합 성능 기반을 완성한다. 느린 독립 단계에만 제한적으로 병렬도를 부여한다. |
| 이전 단계 기록 | EP0의 소규모 비교 기준 및 EP1 Native·제품 단기 검증은 유지. EP1 Commit 이후 공식 State45는 실행 후 FAIL. Structured B안은 미채택·복구 완료. Search Read Model의 제한된 멤버십/현재 미디어 인증 분리와 bound Finalize 1건 수직 후보는 소규모 Native 정합성·비용 검증을 완료했다. 미커밋이며 제품 검증은 미실행이다. |
| 현재 후속 결정 | Currentness/Preparation HOLD. 단일 bound Finalize 후보의 최종 Diff·새 신뢰 경계 리뷰는 당시 다음 작업 기록이며 현재 자동 다음 작업이 아니다. 재검토는 위 HOLD 해제 조건과 해당 범위 승인을 따른다. |
| 별도 승인 대기 | 전체 Read Model 확장·백그라운드 무결성 scanner·최신성 지연의 실제 적용·제품 실행/Commit/Push. 단일 수직 구현 승인은 이 범위까지 포함하지 않는다. |
| 보류 | R101-C02 v2 시간 계약, 추가 Parser·Projection 미세 최적화, 근거 없는 동시 Build 확대. |
| 당시 공식 상태 | State45 **FAIL**, Memory P0·Readiness120·Release **HOLD**. 근거는 아래 최신 공식 증거 절에 둔다. |

사용자가 승인한 목표는 다음과 같다.

> 기존 녹화·검색·증거·A 기능을 유지하면서, 사용자 검색·녹화·배경 분석의 실행 경계와
> 자원 배분을 정리하고, 누적 혼합 부하의 성능·자원 수명·복구 검증을 완료한다.
> 일정 단축보다 이 기반의 완성을 우선한다.

State45 하나를 통과시키는 국소 최적화에 한정하지 않는다. 다음 버전도 사용할 실행 기반을
정리하되 새 기능·무제한 처리량·모든 환경의 성능 보장을 약속하지 않는다. 방향 승인은
무제한 재설계·모든 후보 구현·안전/성능 기준 완화·후속 버전 선행 구현의 승인이 아니다.
계획의 방향 승인만으로 제품 구현·실험 패치 재적용·Build·실행·Git 변경 권한을 추가하지 않는다.
향후 장시간 검사·외부 변경은 [AGENTS](../AGENTS.md)의 해당 범위 승인을 확인한다.
문서 수정으로 dirty인 상태는 정상 산출물이다. 이후 Clean-source Guard에 필요한 문서 Commit도
별도 승인 대상이며 자동 Commit이나 Guard 우회로 해결하지 않는다.

## 최신 공식 증거

최신 공식 State45 실패와 C1-S의 구분은 위 [HOLD 결정](#currentnesspreparation-hold-결정)을 따른다.
이하 실행 자료와 당시 판단은 과거 이력으로 보존한다. 정확한 실행 자료는 다음 로컬 원본에 있다. 이 경로들은 배포물이나 영구 공개 URL이 아니다.
이번에는 핵심 Result·보존 Manifest와 지정 SHA만 대조했으며 과거 증거 전수 검사를 반복하지 않았다.

**당시 최신 EP1 적용 공식 실행:** `/private/tmp/media-server-ep1-binding-time-fvgb9t2m/result.json`
(SHA256 `acafb16cbeb564c1bffcfde80d7970b98f9c654af717e0676e488cce3cdb1010`), 실행 HEAD `5a3b7b9a`.
Combined/Structured/Visual 성공 표본 p95는 각각 **3677.6/3603.3/3740.3ms**다. Structured 182가
관측 약 **1209.75초**에 Header Timeout, 서버 후기 200 완료는 **7378.6ms**였다. 마지막 완료 관측은
1203.73초이며 자연 삭제 0건, SIGTERM grace 소진 후 SIGKILL로 정상 반환은 입증하지 못했다.
프로세스·포트 부재와 정상 Stop/Finish·Owner 반환을 혼동하지 않는다. Shutdown P0는 별도 미해결이다.
이하 `084933075` 실행과 EP1 단기 검증 수치는 과거 비교 근거이며 최신 상태를 대체하지 않는다.

- 공식 Result: `temporary/media-server-state45-current-5p95uu_d/result.json`
- Result SHA256: `b69e42fb5d41530e1c55cdb9c888a1bb8330fb4999cd1c9a788afdc19aacc978`
- Result의 실행 Source는 위 HEAD와 같다. Combined p95 **3290.4ms**, Structured p95 **3057.6ms**,
  Visual p95 **3493.2ms**, Visual Header Timeout **2건**이다. 성공 완료 표본의 지연과 Timeout을
  별도로 해석한다. 마지막 완료 관측은 약 **1081.96초**, 자연 삭제는 **0건**이다.
- 정상 제품 종료·최종 Owner RAM/Scratch Disk/FD 논리 계상 0과 프로세스·포트 정리는 확인됐다.
  이는 45분 완주·삭제 후 안정성·Memory P0·Restart/Recovery 완료가 아니다.
- Visual 실험 보존: `evidence/visual-inference-rejected-20261027-234901-5_om2i1a`
  의 `preservation.json`, `preservation-verification.json`, `restore-verification.json`, `native-evidence/`.
- 해당 `experiment.patch` SHA256:
  `f8aa2a11be49b683fe88c9d34f9c6fd3877fd7f21709216eb4d733eab89445c5`.
  Manifest는 8개 파일의 격리 재구성 바이트 일치·HEAD 복구를 기록한다. 그 실험은 복구 완료됐으며
  현재 EP1 후보는 해당 제품 Patch의 일괄 재적용이 아니다.

이전 Request 166/167의 Capture·Preparation 대기는 이전 제품의 병목 근거다. 최신 공식 실행에서
확인한 Structured·Visual 지연 및 Visual Timeout과 구분하며, 다른 Source·History 규모·요청 집합의
수치를 직접 개선율로 계산하지 않는다. 기존 실패·Claim·Workspace·미채택 패치는 수정하지 않는다.

## 최신 EP1 후보와 검증 범위

**EP1 Native 및 실제 제품 Build/Link·짧은 HTTP 검증은 VERIFIED로 유지한다. 당시 공식 State45는
NOT_TESTED였으나 Commit 이후 실행은 위 최신 증거처럼 FAIL이며 최종 장시간 채택·Release는 미완료다.** Native 판정은
`EP1_BOUNDARY_NATIVE_VERIFIED`, 제품 단기 판정은 `EP1_PRODUCT_SHORT_VERIFIED`다.
단기 동작 PASS는 장시간 혼합 성능·삭제 후 안정성·Memory P0 완료를 의미하지 않는다.

- Result: `/private/tmp/media-server-ep1-ul6j8yox/result.json`
  (SHA256 `70ef09c98e71ad1c878535c7ab8201f9ed64233a90d24119cb492ff98d4943e8`).
- 같은 디렉터리의 `candidate.patch`와 `source-manifest.json`이 기준 HEAD `5f02c6f` 위의 후보를
  식별한다. 이번 문서 갱신 전 기존 11개 변경의 SHA와 Patch 바이트 일치를 읽기 전용으로 확인했다.
  상세 실행·초기 실패와 재검증·비교·정리는 원증거를 따르며 이번에 Native를 재실행한 것은 아니다.
- EP0는 기존 160×90/30fps H.264·2채널 소규모 Fixture, 새 격리 Store/Index, 동일 모델·단일 추론,
  A/B·B/A 및 시스템 채택 조건을 사전에 고정했다. OS 파일 캐시는 비우지 않았으며 공식 State45와
  입력·Segment 간격·History 규모·HTTP 지속 부하가 다르다. 이 범위 밖의 기준 완료로 확대하지 않는다.
- 구현은 `PreparedImage`의 Identity·Media Hold·RGB·예약 소유권과 단일 입력의 제한된 동기 인계다.
  Source 준비·Decode를 추론 Mutex 밖으로 분리하고 RGB·알려진 Tensor 입력 예약, Stop·취소·예외·
  예약 거부 시 반환, 게시 시 Stop 재확인을 추가했다. 기존 추론 동시성 **1**, 추가 Queue·Worker·Session **없음**.
  Encoder 전처리는 여전히 추론 Lock 안이며 ORT 내부 할당 전체를 Owner 예약으로 계상한 것은 아니다.
- 집중 검사 **1,947 PASS / 최종 FAIL 0**, 혼합 요청 **90/90**(기준·후보 각 45) 성공,
  대표 프레임·Snapshot의 768차원 Embedding 동일성을 확인했다. 자연 중첩의 Visual 중앙값은
  A/B **197.8→92.0ms**, B/A **372.9→93.7ms**, 요청 묶음은 **214.9~437.8→102.1~107.7ms**였다.
  작은 표본의 Native 비교이며 공식 p95나 현재 후보의 실제 HTTP 결과가 아니다.
- Structured·Writer 지연 증가도 관측됐다. 각 하위 단계의 무회귀를 요구하지 않되 절대 지연·
  Writer 진행·배경 갱신·묶음 완료와 기존 필수 Gate를 함께 평가한다. 종료 시 Owner·Scratch·FD
  논리 계상은 0이었다. 양 구성 모두 마지막 Capture 뒤 추가된 Segment **3개가 미색인**으로 남았으며
  지속 적체 해소·공정성·장시간 안정성은 입증하지 않았다. 표본 Resource peak는 연속 최고값 증명이 아니다.

최종 리뷰·제품 단기 증거는 `/private/tmp/media-server-ep1-review-yp22xngs/result.json`
(SHA256 `a737df126a8f50d3409195e340ac1e24bfc5a195a25823f63d4f26771613334c`)에 둔다.
P0/P1 차단 결함 없이 arm64 제품 Build/Link·Target-aware Freshness 및 기존 30초 HTTP 경로
**233 PASS / 0 FAIL**을 확인했다. Structured GET 10/10·Visual GET 6/6, 혼합 판정 12건의
p95/max 573.19ms, 양 채널 Segment 14개씩 확정, Visual Generation 2→12와 정상 종료 후
Owner·Scratch·FD 계상 0을 관측했다. 이 수치는 소규모 단기 실행이며 공식 State45 비교값이 아니다.
현재 제품/Runtime·Helper·Source 결속과 원출력은 해당 증거를 따르며 불필요한 재빌드를 요구하지 않는다.

남은 P2는 추론 Lock 안에서 PreparedImage Hold 반환이 Catalog를 획득할 수 있는 경로와,
RGB/Tensor 예약이 기존 전처리 임시 Buffer·ORT Arena 전체를 대표하지 않는 한계다.
당시 Commit에서는 이를 새 리팩토링으로 확대하지 않았다. Structured·Writer 지연 증가 관측은
유지하며 제품 A/B·장시간 공정성·색인 적체 해소·삭제 후 안정성은 미입증이다.

## 실행 경계와 자원 정책

### 서로 다른 실행 경로

녹화 입력·Writer Finalize, 실시간 VA 분석, 배경 Visual 색인, 사용자 Structured Search,
사용자 Visual Search, 결과·이벤트·Snapshot 게시를 같은 큐나 같은 처리량 지표로 취급하지 않는다.
현재 코드가 이미 분리한 worker·큐·게시 경계를 재사용한다. 서버 전체가 단일 스레드라고 가정하거나
같은 역할의 큐를 중복 구현하지 않는다.

개념적 경계는 **Source/Media 준비 → Decode·전처리 → 추론 → 결과 처리·게시**다.
단계마다 OS 스레드를 하나씩 추가한다는 뜻이 아니다. 먼저 입출력·소유권·동기화·예약량·취소·오류
전파를 정한다. 공유 상태 보호가 필요 없는 느린 작업을 큰 Mutex로 묶지 않고 독립 작업을 겹치되,
초기 비교에서는 기존 추론 동시성을 고정한다. 단계 분리와 추론 동시성 증가의 효과를 섞지 않는다.

추론 결과는 채널·Epoch·PTS·Generation·요청 ID에 결속한다. 순서 의존적인 추적·이벤트·결과 게시는
필요한 순서 복원 또는 직렬화를 남긴다. Source 인증·현재성·삭제·권한·Reader/Hold/Pin 검사는
파이프라인 분리를 이유로 생략하지 않는다. 늦거나 세대가 바뀐 결과를 현재 결과로 게시하지 않는다.

### 제한된 실행과 역압력

새 큐가 실제로 필요한 경우에만 기존 admission과 연결한다. 구현 전에 작업 개수와 총 보유 byte
상한, 대기/체류시간, 포화 시 대기·거부·취소·재개 정책을 함께 정한다. Source·Media Hold·RGB·Tensor의
소유자와 반환 지점, Stop 시 진행/대기 작업의 처리, 예외·부분 실패 반환도 같은 계약에 둔다.
숫자는 기존 예약·실측·작업 범위에서 도출하며 이 문서에서 새 Capacity를 부여하지 않는다.

녹화·실시간 VA·배경 색인의 드롭 정책은 서로 다르다. 미처리 자료를 조용히 버리거나 누락된 색인
coverage를 성공으로 숨기지 않는다. 기존 지원·정확성 정책 변경이 필요하면 별도 결정으로 중단한다.
사용자 검색 응답과 녹화 진행을 보호하면서 배경 색인이 무기한 굶지 않도록 대기·진행을 확인한다.

채택은 검색 완료시간·오류율, Writer 진행·확정 지연·누락, 배경 미처리량·가장 오래된 작업·색인
최신성 지연, 지속 처리량, CPU·메모리·Scratch·FD와 정상 종료를 함께 본다. CPU 100% 자체는
완료 조건이 아니며 OS 스레드 우선순위 변경만으로 해결된다고 가정하지 않는다.

### 워커와 추론 내부 병렬도

외부 분석 워커 수와 ONNX intra/inter-op 설정은 별개다. 기존 설정과 Session 공유 범위를 먼저
확인한다. `1×4`, `2×2`, `4×1`은 필요한 경우의 비교 후보일 뿐 워커 4개가 확정 목표가 아니다.
남아 있는 Mutex 직렬화, Session 수·메모리, 내부 스레드 풀 중첩, CPU 포화와 실제 완료 처리량을
함께 검증한다. GPU/CoreML·새 실행 제공자·추가 모델 복제는 자동 범위가 아니다.

## 개발 단계와 선행 관계

`EP0`~`EP4`는 이 계획 내부 ID다. 기존 V450·R101·Inventory 기능 ID를 대체하지 않는다.
각 승인된 구현에서 영향 기능의 정상·오류·경계 기대값을 기존 Inventory에 사전 정의한다.

| 단계 | 목표·산출물 | 선행조건·검증 | 채택·중단 기준과 다음 단계 |
| --- | --- | --- | --- |
| EP0 · 기준과 합격 조건 | 현재 Source·공식 실패·입력/부하와 시스템 비교 기준 고정 | 입력 코덱·해상도·FPS·GOP·채널 수, 대표 프레임 간격·색인 주기, 모델 입력 크기·실제 추론률을 각각 확인. 원격 과거 Fixture를 최신 로컬 입력으로 대체하지 않음. 전체 요청·Writer·배경 지표와 허용 trade-off를 실험 전에 정함 | 비교 가능한 입력·측정 경계와 안전/채택 조건이 확보되면 EP1. 부족한 값은 미확정으로 표시하고 꼭 필요한 기존 계측만 보완. 또 다른 로드맵 작성 자체를 진척으로 계산하지 않음 |
| EP1 · 실행 경계와 수명 | Visual 준비·Decode·추론·게시 보호 범위와 제한된 인계 구현. 기존 추론 동시성 유지 | EP0 및 해당 C++ 개발 지시. 기존 Visual 경계·큐를 재사용하고 정상/예외/취소/Stop·세대·순서·Reader 보호와 반환을 직접 검증 | Native·최종 Diff 리뷰·Build/Link·짧은 제품 검증과 Commit 완료. 후속 공식 State45는 FAIL이며 아래 구조 결정으로 연결. EP2 자동 진입이나 과거 패치 재적용만으로 채택하지 않음. 광범위 소유권 재설계가 필요하면 범위 결정 |
| EP2 · 자원 배분과 제한된 실행 | 필요한 bounded queue/admission을 기존 구조에 연결하고 전경·녹화·배경 경쟁/적체 제어 | EP1 수명 검증. 포화·예약 거부·늦은 결과·Stop·지속 Writer·사용자 검색·배경 진행의 경쟁 및 Owner/Workspace 상한 대조 | 사전 합의한 시스템 trade-off와 필수 Gate를 충족하면 통합 후보. 실제 병목과 자원 여유가 확인된 경우에만 EP3. 무한 큐·배경 기아·무제한 병렬화는 거부 |
| EP3 · 병목 단계 병렬도 | 필요한 느린 단계만 외부 워커/내부 스레드 조합 비교 | EP2, 실제 연산 병목과 사용 가능한 자원 근거. 중복 Build/Decode, 모델 보유량, 요청 묶음 완료·tail·Writer·적체·peak를 같은 조건으로 비교 | 시스템 효과가 측정 변동보다 명확하고 상한/정확성을 지킬 때만 채택. 효과 부족·자원 악화면 직렬 유지도 정상 결론. 추가 후보 연속 구현 없이 EP4 또는 범위 결정 |
| EP4 · 제품 통합과 공식 Gate | 누적 변경의 제품 성능·수명·복구·출시 적격성 확인 | 영향 Native·통합 회귀 → Build/Link·Source/Runtime 결속 → 실제 제품 단기 검증 → 별도 승인된 공식 State45. Memory P0·Readiness120·복구·UI/릴리즈 요건은 각각 대조 | 필수 Gate를 모두 충족해야 완료. 부분 실행·최종 계상 0만으로 장시간/삭제 후/복구 PASS 아님. 실패하면 최초 차단 원인 하나로 후속 작업 선정; 자동 재실행·공개 금지 |

기존 검색 범위·갱신 표시·화면 연결의 잔여와 출시 범위·호환 마감도 유지한다. 완료 구현을
재구현하지 않으며 실행·자원 기반을 최종 출시 검증의 선행 과제로 둔다. EP2는 아직 미착수이며
실제 동시 실행·적체·자원 문제에 필요할 때만 범위를 정해 수행한다. EP3도 미착수이며 병렬화가 필요할 때만
수행하고 불필요하면 근거를 남겨 직렬 설정으로 EP4에 연결한다. 아래 B안은 별도 결정이며
EP1~EP3의 필수 선행조건이 아니다. Visual 변경과 동시에 적용해 효과를 혼합하지 않는다.
EP4의 제품 Build/Link·단기 HTTP는 완료됐으나 후속 공식 State45는 FAIL이다. 재실행과
Memory P0·Readiness120·Recovery·UI·Release는 각 증거와 별도 실행 승인이 필요하다.

## 후보의 상태와 재개 조건

| 후보 | 현행 판단·재개 경계 |
| --- | --- |
| Visual Inference Mutex 범위 실험 | Visual 지연 감소는 실제 관측. Structured·동시 Writer·배경 재색인 지연 증가도 관측. 작은 표본·역순 비교 미완료로 시스템 순효과와 장기 회귀 크기는 미확정. 당시 채택 조건 미충족으로 미채택 종료·보존·복구. 새 방향에서는 제한된 실행·자원 정책과 함께 재평가 가능하나 자동 채택/재적용 승인이 아님 |
| Preparation Cold Build 병렬화 | 동일 키 중복 Build/Decode와 Owner 증가, 완료 지연 악화로 미채택·복구. 다른 키 개선만으로 State45 해결책으로 재채택하지 않음 |
| Writer Append Delta / Playback Early Reject | 불완전한 변경 증거나 필수 원본 인증 생략을 전제로 구현하지 않음. 기존 계약으로 안전성을 입증할 새 직접 근거와 별도 범위 결정 전 보류 |
| Parser·Projection 추가 미세 최적화 | 완료된 Strict JSON·Capture Reuse 등은 유지. Projection Refresh 개선 근거는 보존하되 혼합 검증 차단으로 미채택. 추가 미세 후보 탐색은 진행하지 않음 |
| R101-C02 v2 | 시간 예산 `BUDGET_UNPROVEN`, 개정·구현 보류. 운영 목적·유한 예산·v1/공식 Gate 인정 관계를 명시적으로 결정하기 전 재개하지 않음 |
| Structured 요청 기준점 B안 | `STRUCTURED_B_SAFE_BUT_INEFFECTIVE`, 미채택·외부 보존·HEAD 복구 완료. Capture 감소만으로 채택하지 않으며 현재 제품 최신성 의미는 불변. 아래 별도 결정 절 참조 |
| History COW·버전별 저장소 전면 재설계 | v4.5.0 **No-Go**. 새로운 직접 근거와 별도 범위 승인 없이는 재개하지 않음 |

Visual 실험의 원본 판정과 수치는 소급 수정하지 않는다. 서로 다른 요청 집합의 중앙값을 더하고
빼서 순효과를 계산하지 않고, 작은 기준값의 큰 상대 비율만으로 제품 회귀를 확정하지 않는다.
모든 하위 함수가 조금도 느려지지 않아야 한다는 조건은 두지 않는다. 반드시 지킬 정확성·안전·
공식 성능·자원 상한, 실험 전에 정의할 시스템 trade-off, 측정 변동/표본 부족의 미확정을 구분한다.
결과를 본 뒤 후보를 통과시키려고 허용 기준을 바꾸지 않는다.

## 별도 결정: Structured 요청 기준점 B안

**현재 결정: `STRUCTURED_B_SAFE_BUT_INEFFECTIVE` — 미채택·보존·복구 완료.**
과거 `SOURCE_FRESHNESS_CONTRACT_CHANGE_FEASIBLE` 판단과 이후 제한된 의미 변경 후보의 구현·Native 검증
승인은 당시 결정으로 보존한다. 이를 현행 제품 채택으로 해석하지 않는다. B안 구현은 현재 HEAD에 없고,
[구조화 검색 계약](superpowers/specs/2026-10-03-v420-structured-search-design.md#3-read-model과-갱신)은 유지한다.

장기 보존은 `evidence/structured-b-rejected-20261029-073742-cwiu4lsu/`의
`original-evidence/result.json`, `preservation.json`, `restore-verification.json`을 따른다.
Result SHA256은 `67a6ff0a8a3132fe8c1108b9f4d0cd389c695a2d289f07f148020817e46f9197`다.
기존 Native 991 PASS / 0 FAIL, Capture 3→1 및 Owner 감소는 보존하나, 첫 요청/후속 동일 키 지연은
개선되지 않았다. 192행 소규모 A/B·B/A, 모드별 n=2이며 고밀도·실제 HTTP·State45·장시간 효과는 미검증이다.
상세 수치를 중복 일지로 복사하지 않는다. 전체 Patch와 14개 파일은 격리 재구성 및 HEAD 복구가 검증됐다.

아래 의미와 보존 조건은 **미채택 실험의 계약 기록**이다. 재개·구현 승인이 아니다.
후보 의미는 “최초 Structured 검색은 요청 중 인증한 기준점의 결과를 반환하며, 그 이후 확정된
영상은 다음 새 검색에서 보일 수 있다”이다. 시간 의미는 다음처럼 구분한다.

- **기준점:** Catalog 임계 구역에서 대상 범위의 전체 Raw 행·Lifecycle을 일관되게 확보한 경계.
- **유효성:** 이후 Decode·인증·검증이 모두 성공해야 그 기준점을 사용할 수 있다.
- **검증 완료 시각:** 기준점의 멤버십 시각이 아니며 그때까지 추가된 자료를 모두 포함한다는 뜻도 아니다.

HTTP 도착 시각·Capture 기준점·검증 완료 시각을 동일시하지 않는다. 부분 Capture나 오래된 모델
참조는 기준점으로 인정하지 않는다. 이 구분은 B안 구현 승인이나 현재성 검사 완화가 아니다.

후속 계약 설계에서 다음을 보존해야 한다.

- 기준점 이전 자료의 멤버십·Mapping·`includeUnplaced` 완전성과 현재 Raw 인증,
  손상·Authority 오류 의미 및 오류 우선순위.
- 삭제·Tombstone·Retired·Lifecycle 변경의 기존 거부/fallback, Instance·Scope·Owner·coverage 검증.
- 최종 권한, cursor·재생 시 현재 권한, Reader/Hold/Pin·현재 파일 증명.
- 최대 3회 시도·bounded fallback 및 기존 예약·반환. 추가 장기 Raw·History clone을 만들지 않음.

`new_bound_segment`는 순서 힌트이며 이것만으로 순수 Append나 기존 자료 불변성을 인증하지 않는다.
Structured의 요청 기준점과 Visual의 worker instance + Index Generation은 서로 다른 계약이다.
억지로 동일 Revision에 맞추지 않는다. 불투명 기준점 ID·시각 의미·범위의 응답 표현과 호환성은
후속 설계 대상이며 이번 문서로 공개 필드·schema를 확정하지 않는다.

History COW 없이 가능한 방향이라는 판단과 현재 인증 비용·성능·Resource 안전성이 실증됐다는
주장은 다르다. B안의 Capture 감소는 전체 지연 개선으로 이어지지 않았다. Visual Timeout이나
State45 PASS를 보장하지 않으며 미채택 후 현재성 검사를 변경하지 않는다.

## Search Read Model 구조 결정

2026-10-29 코드 검토 판정은 **`SEARCH_READ_MODEL_CONTRACT_CHANGE_REQUIRED`**다.
그 후 사용자는 검색 멤버십 인증과 현재 미디어 안전성의 분리, 미접근 과거 Raw의 잠재 손상
발견 지연을 명시적으로 승인했다. 이 승인은 아래 **단일 bound Finalize 수직 구현·직접 Native**로
제한된다. 기존 B안은 계속 미채택이고 History COW는 No-Go다. 현재 후보의 구현·검증 결과와
공식 제품 성능은 구분하며 State45 개선은 UNPROVEN이다.

### 현재 Producer와 Consumer 계약

| 경계 | 현재 코드와 의미 | 게시형 모델에 남는 문제 |
| --- | --- | --- |
| Writer 확정 | [FinalizeLocked](../src/recording/gstreamer_segment_writer.cpp)는 MP4 마감·크기/checksum·file evidence·ready ticket을 준비하고 [CommitFinalizeReadyV2](../src/recording/recording_finalize_recovery.cpp)는 검증→파일 게시→Catalog 확정→ticket 정리 순서를 따른다. [RecoverBoundSegmentV2](../src/recording/recording_catalog.cpp)는 Segment·Mapping·SourceBinding을 포함한 `SegmentV2BoundFinalized`를 저장한다 | 특정 새 Segment의 accepted mutation은 확보되지만 과거 모든 Raw가 지금도 손상되지 않았다는 증명은 아니다 |
| Durable 적용 | [AppendGenerationLocked / ApplyMutationLocked](../src/recording/recording_catalog.cpp)는 Journal append 후 Catalog/History·SQL 투영을 적용한다. durable 이후 실패는 Authority poison 및 strict reopen으로 닫는다 | Search generation은 이 원자 적용에 아직 포함되지 않는다. 실패·중복·rotation/recovery를 포함한 새 게시 결속이 필요하며 Writer callback에서 전체 모델을 동기 Build하면 안 된다 |
| 변경 Coverage | [SearchInvalidations](../include/recording/recording_catalog.h)는 1024개 고정 링과 floor, 채널·structural·retention·`new_bound_segment`를 가진다. 관측 ID 목록도 1024개이며 유실/초과 시 재구축한다 | 링은 원장이 아니며 일반 Append의 전체 ID/Raw/Mapping/digest를 제공하지 않는다. revision은 실패에도 증가할 수 있어 정수의 연속성만으로 accepted mutation coverage를 증명할 수 없다 |
| 기존 Read Model | [RefreshImpl](../src/recording/recording_search_reader.cpp)는 Capture→현재성→BuildOwned/BuildShared/ApplyDelta→현재성을 거쳐 불변 모델을 만든다. [SearchState](../src/ingress/recording_search_application_service.cpp)는 정규화된 채널 집합+observations 키의 2개 LRU 슬롯을 보유한다 | 슬롯은 재수집 비용을 항상 없애는 저장소가 아니다. 요청 준비는 서비스 전체 직렬이고 구조 변경은 재구축을 요구한다. 모델 이름/위치만 바꾼 캐시는 해결책이 아니다 |
| Snapshot | [RecordingSearchSnapshots](../src/recording/recording_search_snapshots.cpp)는 shared_ptr로 모델과 질의 결과 위치를 보유하고 principal/scope/cursor를 결속한다 | 최대 8개·128MiB·5분의 기존 한도, 불변 멤버십과 현재 재생 검사는 별개다. Snapshot은 미디어 Hold가 아니며 Retention을 막지 않는다 |

관측·Event/DerivedJob·삭제는 Writer Append와 다른 Producer다. `NoteSearchMutationLocked`의 관측 변화분과
요청 시 EventFacts/Playback 후보 해석을 Writer의 파일 확정 증명 하나로 대체할 수 없다.
Generation 회전은 그 자체가 모든 Source의 무조건적 폐기를 뜻하지 않는다. rotation 뒤 mutation 재검증,
Authority 실패, Instance 교체, coverage 상실을 각각 처리한다. reopen은 새 Instance·링 재설정 및 전체 검증을 요구한다.

### 검색 멤버십과 현재 안전성의 분리

- **멤버십:** 채널/시간·includeUnplaced·정렬·건수·Mapping/Provenance/Uncertainty·Observation/Event 연결의
  완전성과 Instance/Scope/Owner/Revision coverage다. [CaptureSearchSourceImpl](../src/recording/recording_search_source.cpp)의
  rebuild 경로는 현재 Raw namespace를 인증하고 별도 Lifecycle을 대조한다. Span/Decode cache/공유 문서도
  현재 Raw나 인증된 DTO와 일치할 때만 재사용한다. Retention rebase는 private recordings-only batch의
  제한된 삭제/상태 변화에만 적용되며 일반 Producer delta나 게시 모델 갱신 계약이 아니다.
- **현재 안전성:** Authority·손상, 삭제/Tombstone/Retired, 현재 권한과 파일, Reader/Hold/Pin이다.
  `PlaybackCandidates`는 guard Capture와 후보/현재성 검사를 수행하고, 응답의 `CurrentnessJson`은
  직렬 Preparation 잠금 밖에서 페이지의 고유 media ID마다 [ResolveMediaWithContext](../src/recording/recording_read_service.cpp)를
  호출한다. 현재 경로는 Hold·FD 확보, 물리 미디어 내용 검사와 Catalog 재확인을 포함한다. JSON 문자열
  생성 시간만이 아니며 게시 멤버십만으로 이 비용을 없앨 수 없다. 실제 seek/media도 현재 검증을 유지한다.
- **범위 정정:** 매 요청이 모든 Raw를 재인증하는 것은 아니다. 변경 없는 모델은 Capture의 rebuild=false
  경로로 재사용한다. 그러나 Writer 구조 변경 후 rebuild에서는 전체 traversal이 필요하다.
  [History VisitImpl](../src/recording/recording_catalog_history.h)은 현재 root에 결속된 node/value hash와
  metadata/chunk/count coverage를 확인한다. 채널 제외도 현재 Raw 읽기·Lifecycle 검사를 생략하지 않는다.
  반면 [RecordingHistoryIndex::Healthy](../src/recording/recording_history_index.h)는 상태·root 확인이며
  모든 descendant/value를 읽지 않는다. 따라서 현재 계약을 ‘매 요청 전역 손상 검출’로 과장해서도 안 된다.

**직접 반례:** 모델 게시 후 사용하지 않은 과거 Raw chunk가 변경되고 Writer가 새 Segment를 확정한 경우,
기존 rebuild는 해당 namespace 순회에서 hash 오류를 검출할 수 있다. root/Revision/새 mutation만 확인하는
증분 게시 모델은 그 오류를 같은 요청에서 보장해 검출하지 못한다. 접근한 현재 Raw의 인증 실패를 거부하는
기존 계약과 오류 우선순위를 그대로 유지한다고 주장하면서 이 읽기를 생략할 수 없다. 현재 Journal의
accepted link나 file evidence는 모든 과거 Raw의 현재 물리 바이트 증명으로 확장되지 않는다.

### 후보 비교와 승인 경계

| 방향 | 판단 | 비용·안전성 |
| --- | --- | --- |
| A · 요청 기반 유지 | 현행 제품 유지 | 재사용·Retention Delta·Capture Reuse·JSON 개선은 보존. 기존 실험으로 1200행 혼합 p95 2초를 만족할 경로는 아직 입증되지 않았다. 반복 Raw/모델 준비·Preparation 대기는 남는다 |
| B · 인증된 변경 기반 게시 | 제한된 한 건 수직 후보 Native 검증 완료, 제품 채택 전 | 최초 검증 후 완료된 멤버십을 재사용하고 새 자료만 처리하면 반복 Capture/Decode/Build와 직렬 대기를 줄일 가능성. 완전한 accepted coverage, 게시/Authority 결속 및 아래 손상 감지 정책은 기존 링만으로 보장 불가 |
| C · History 버전형 저장소 | v4.5.0 No-Go 유지 | COW·전체 Snapshot 저장소 재설계 또는 이름만 다른 같은 구조로 B의 결함을 우회하지 않음 |

**당시 승인 범위(과거 한 건 수직 후보):** 아래 구현·검증 범위는 당시 승인에 한정하며 신규 제품 실행 권한이 아니다. 현재는 위 HOLD 결정을 따른다.

recordings-only 최초 전체 인증 모델 이후 정상 bound Finalize 한 건을
다음 불변 모델에 반영한다. Producer는 완료/실패를 구분하는 휘발성 한 건 receipt만 유지하고
Search Build를 기다리지 않는다. 모든 비순서-reservation 적용 시도는 이전 receipt를 무효화한다.
새 Raw·accepted SourceBinding을 다시 인증하며, 링의 순서 힌트를 신뢰 근거로 바꾸지 않는다.
다중 변경·누락·Owner/Instance 불일치·예약 부족은 기존 strict fallback/거부다. 저장 형식은 바꾸지 않는다.

현재 후보는 게시본의 최신성 지연을 사용하지 않는다. 완성 모델을 Catalog 현재성 검사와 같은
잠금 안에서 교환하며 기존 Playback·페이지 현재 미디어·권한·최대 3회 시도를 유지한다.
미접근 Raw는 현재 전체 무결성을 보장하지 않는다. 배경 scanner는 미실행/미예약(0개 작업)이며
재시작은 새 Instance에서 strict 인증한다. 응답 상태와 손상 발견 시점의 정확한 의미는
[Structured 계약](superpowers/specs/2026-10-03-v420-structured-search-design.md#2026-10-29-제한된-게시-멤버십-계약)에 둔다.

이번 수직 후보의 상세 명령·Source SHA·원출력·제한은
`temporary/media-server-search-publication-zldyojyk/result.json`에 둔다.
동일 바이너리의 strict/후보 분기 A/B·B/A이며 원래 HEAD 별도 바이너리 비교는 아니다.
새 Raw 한 건은 Catalog 아래 인증하고 cold row의 기존 불변 owner를 유지한 채 문서 준비를 잠금 밖에서
수행한다. Writer가 그 사이 변경하면 기존 현재성 검사가 게시를 거부한다. 전체 BuildShared의 O(N) 인덱스
재구성은 남으며 Cold 최초 Capture 개선이나 공식 p95 개선을 입증하지 않는다.

### 승인된 첫 수직 단위와 중단 기준

한 건을 기존 불변 모델에 반영해 다음 동일 키 요청에서 과거 Raw 전체 읽기를 생략하는 후보만 검증한다.
`recording_catalog.cpp`의 `AppendGenerationLocked`/`ApplyMutationLocked`/`NoteSearchMutationLocked`,
`recording_catalog.h`의 coverage 상태, `recording_search_source.cpp`의 Capture/Validate,
`recording_search_reader.cpp`의 Refresh/Playback guard, `recording_search_model.cpp`의 기존 BuildShared/ApplyDelta,
`recording_search_application_service.cpp`의 두 슬롯 소비가 변경 경계 후보다. Writer 자체는 기존 ticket·확정을 사용한다.

필요한 새 **내부 증명**은 동일 Catalog Instance/owner·Source 키, 이전/다음 accepted coverage, mutation identity,
원본 Segment·Mapping·Lifecycle 및 Raw/정규 projection 결속, 완전 적용 여부다. 응답의 최소
`integrity` 추가 의미는 위 Structured 계약에서 정의하며 전체 Read Model API를 확정하지 않는다. 기존 링의 bool을 증명으로 승격하지 않는다. 초기 전체 인증 뒤 동일 Producer의 변경을
빠짐없이 잇지 못하면 dirty로 전환하고 기존 전체 경로로 돌아간다. Observation/Event·Retention/상태 수정·
reopen·coverage 손실은 첫 단위에서 증분 지원하지 않으며 기존 거부/재수집으로 처리한다.
완료된 요청 전용 모델만 기존 게시 경계에서 현재성·Instance·coverage 재확인 후 교체한다. 늦은 결과는
폐기하며 기존 Snapshot은 불변 shared_ptr 수명을 유지한다. 새 Worker/장기 Raw clone/COW는 전제가 아니다.

기존 Native Source/Retry/Concurrent/Generation/Playback 검사를 이용해 전체 Capture의 독립 결과와
멤버십·Mapping·includeUnplaced·cursor를 비교한다. durable 전/후 실패, 중복·누락·역순/overflow,
과거 Raw 손상(승인된 감지 정책), 삭제/Pin/Hold, Writer가 게시 직전에 변경, 슬롯 퇴출 중 Reader,
Stop/부분 Build/예외/admission 거부, restart의 strict rebuild가 필수 반례다. 실패가 stale 성공으로 바뀌면 중단한다.
동일 밀도·동일 Writer 일정의 기준/후보 A/B·B/A에서 **전체 요청 및 묶음 지연**, 전체 Raw 읽기/Decode/Build,
Writer Finalize·진행, 배경 적체·CPU·RSS·Owner·Scratch·FD·Workspace를 함께 측정한다. Cold 최초 검증,
Warm 재사용, Append 후 갱신을 구분한다. 매 요청 전체 재인증이 남거나 fallback이 대부분이면 성공 단위가 아니다.

현재 SourceBatch/Raw cut/모델 64MiB 경계, 모델 100,000문서, 전역 Owner 640MiB, Source 슬롯 2개,
Snapshot 8개·128MiB·5분 및 기존 Workspace 한도는 그대로다. old/new·Snapshot pin·미완성 payload/모델은
모두 동시 계상해야 하며 슬롯 2개가 전체 생존 모델 2개를 뜻하지 않는다. 삭제 후 과거 문서가 Snapshot에
남는 것과 현재 재생 가능함은 다르다. 예약 실패·변경 적체 시 무한 큐/Generation 누적은 금지하고
미완성 결과를 반환한다. 이번 192행/단일 Append Native에서 기존 예약 상한과 마지막 반환을 확인했다.
1200행 고밀도 혼합·장시간 Workspace/메모리 안전성은 미검증이다.

**Shutdown P0:** SIGTERM grace 뒤 SIGKILL의 마지막 정체 위치·Stop/join 완료·Hold 반환 원인은 미확정이다.
검색 tail과 같은 원인이라고 단정하지 않는다. 게시 모델이 생존 Generation·join 의존성을 늘릴 위험을
별도로 검증해야 한다. 이번 Runtime Finish의 게시 차단은 수직 후보의 늦은 모델 교환만 막으며
SIGTERM/Stop/join 문제를 해결하지 않는다. 실제 제품 실행과 삭제 후 수명 안정성은 미검증이다.

## 검증과 완료 조건

검증은 **직접 정확성·동시성·자원 경계**, **개발용 비교·병목 분리**, **공식 통합·장시간·출시 Gate**로
구분한다. 개발 비교 PASS로 공식 PASS를 대체하지 않는다. 공식 실행이 요청 시작 전 준비 단계에서
실패했다면 후보의 요청 처리 성능 회귀로 분류하지 않는다. 제품 결함·측정 결함·환경 차단·미실행을
별도로 남긴다. 실행 권한과 정확한 기능별 기대값은 [검증 정책](stream-verification.md#검증-정책),
[Inventory](project-feature-test-inventory.md), [릴리즈 정책](release-policy.md#출시-전-검증-판정)을 따른다.

기존 실행·계측·회귀를 우선 사용한다. 승인된 구현 검증에 꼭 필요한 최소 계측이나 측정 결함 수정은
목적·범위·비용을 명시하고 기존 실패와 별도로 검증한다. 이를 무조건 금지해 분석만 반복하지 않되,
새 범용 Harness·감독기·Profiler·보고 시스템 개발은 기본 계획에 넣지 않는다.

| 보존할 계약 | 적용·한계 |
| --- | --- |
| R101-C02 v1 | 기존 Native 전체 180초, 준비·혼합 요청·Writer/Generation·Cleanup 및 기존 실패 유지. v2·개발 비교는 대체 PASS가 아님 |
| State45 | [Inventory의 MEDIA-012-STATE-BINDING-F01](project-feature-test-inventory.md)의 관측 2700초/감독 2880초, 양 채널 Recording·자연 삭제 및 삭제 후 관측. 기존 Fixture·Writer 부하·Quota·예약 유지 |
| 공식 Search | Combined p95 ≤ 2000ms, max ≤ 5000ms 및 기존 오류·Timeout·Cancellation 판정 유지. 적용 모집단/계산은 로컬 공식 정의를 따름 |
| Workspace·Resource | Variable과 Copy 각각 **<448MiB**, Combined **<fixed+896MiB**. 448MiB=469,762,048B이며 한도와 같은 값도 실패. 기존 Output·FD·Owner/Admission·Quota를 변경하지 않음 |
| 수명·후속 Gate | Owner RAM 계상·RSS·Anonymous/Scratch Disk·Workspace는 다른 지표. 종료 논리 계상 0을 장시간 누수 없음으로 확대하지 않음. Memory P0·Readiness120·Restart/Recovery·UI·Release는 각 필수 증거와 승인 유지 |

완료는 기존 녹화·검색·증거·A 및 권한/Source 인증/Reader 보호를 유지하고, 승인된 실행 경계와
예약·Stop·예외 반환을 구현하며, 동일 조건의 시스템 비교에서 이득과 trade-off를 확인하고,
누적 제품의 필수 성능·수명·복구·출시 Gate를 각각 충족했을 때다. Native 개선만으로 실제 HTTP,
State45 Timeout/p95 또는 출시가 해결됐다고 선언하지 않는다.

## 범위와 운영 원칙

2채널 State45는 최대 지원 채널 수의 인증이 아니다. 기존 **8채널 개발 profile**, 사용자의
향후 **8~16채널 목표**, 실제 검증된 장시간 운영 용량을 구분한다. 이번 계획에 8/16채널 공식 Gate,
특정 분석 FPS·720p/1080p 처리량·GPU/다중 모델 처리량을 새 필수 완료 조건으로 넣지 않는다.
향후 확장을 막는 무제한 채널별 worker/session·큐나 전역 직렬화 확대는 피한다.

완료된 VA Review/A·서버 자료 안내는 유지한다. v4.6 Correlation, v4.7 QueryPlan API,
v4.8 대화형 UI, v4.9 누적 품질·호환 검증의 기능 배분을 앞당기지 않는다.
후속 버전에는 [실제 채택·검증된 실행 계약](v410-v49-recording-search-roadmap.md#실행과-자원-계약-인계)만
인계한다. 서비스별 기준점 결합과 지원 규모 프로파일도 같은 로드맵의 공통 원칙을 따르며,
이 계획이나 후속 계약 보완을 이미 구현된 기반 또는 현재 v4.5의 추가 구현 범위로 해석하지 않는다.

진척은 승인된 제품 산출물 완성, 실제 실패 조건 감소, 재현 가능한 원인 가설 구분, 공식 Gate
완료로 판단한다. 문서·Commit·테스트 개수나 근거 없는 완성도 백분율로 진척을 주장하지 않는다.
AGENTS의 무진척 반복·범위 확대 중단 기준을 유지한다. 같은 문제의 BLOCKED가 반복되면 유사 후보를
계속 만드는 대신 필요한 계약·범위 결정을 명시한다. 당시 다음 작업이던 단일 Finalize 후보 최종 리뷰는 이력으로 보존하며 현재는 Currentness/Preparation HOLD다.
승인 전 유사 최적화 구현이나 계획 세분화를 진척으로 삼지 않는다.

### Checkpoint 고정 Cut의 승인된 예외

2026-11-08 승인 범위는 Checkpoint capture의 원본 FD·예약 공유와 쓰기 전 페이지 보존에 한정한다.
Writer가 변경한 4096B 페이지만 고정 Cut의 유한 익명 사본에 저장하며 마지막 Cut까지 원본 수명과 예약을 유지한다.
전체 History COW/MVCC No-Go, Retention 두 개 제한·조기 반환, Snapshot 순서·Digest·원자 게시와 Workspace448MiB 조건은 유지한다.
동일 유효 Catalog의 Checkpoint·Writer·Retention 중첩, 출력/Recovery/실패 반환과 실제 Workspace 비교가 채택 조건이며 결과는 별도 실행 Evidence로 기록한다.
