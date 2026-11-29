# 개발 backlog

2026-11-29 동결 제품의 검증과 남은 출시 조건은 [v4.5.0 릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계)에 정리했다. 아래 개발 판단과 실행 권한은 각각 명시된 당시 후보에 귀속된다.

2026-11-19 격리 통합 후보는 R07 다중 Finalize 계약과 P0-02/03 Owner 계상을 함께 사용한다. 아래 단일 Finalize 및 State45 기록은 각 당시 후보에 귀속된다. 당시 사용자 원본 채택과 Release는 보류였다.

현재 남은 일과 알려진 제한을 관리한다. 버전별 목표·순서·완료 기준은
[녹화·검색 로드맵](v410-v49-recording-search-roadmap.md)에 둔다.
과거 실행 결과를 현재 미완료 작업이나 이번 실행의 검증 결과로 해석하지 않는다.

## 현재 기준

동결 후보의 내부 검증은 릴리즈 노트를 따른다. 남은 인수는 실제 x86-64 실행, 운영 호스트 여유, 배포 권리와 대응 소스, 과거 요청 21건이다.

- 2026-11-10 당시 제품 기준은 `4320174b8c0f0cd2a8a2599b0ab2281cf5167e3a`다.
  State45·Recovery는 VERIFIED, Memory P0는 `MEMORY_P0_EXTERNAL_BOUNDARY_REQUIRED / HOLD`,
  Readiness120·Release는 HOLD다. 기존 실패 원본과 아래 날짜별 기록은 소급 변경하지 않는다.
  모델 신규 Submit409는 유지한다. 다음 장시간 Gate는 [현재 출시 범위의 일반 미디어120분](project-feature-test-inventory.md#v450-readiness120-출시-적용-범위) 한 종류이며 별도 승인 전 미실행이다.
  활성 모델 Q01/N03는 `NOT_RUN / DEFERRED_UNTIL_MODEL_ADOPTION`; 재편입 시 원래 필수 Gate를 적용한다.

- VERSION/CMake의 소스와 releaseTarget은 `4.5.0`/`v4.5.0` 후보로 정합화됐다.
  완료 기능·배포 경계는 [v4.5.0 릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계),
  현재 실행·성능 개발과 승인 상태는 [현행 계획](v450-execution-performance-plan.md)에 둔다.
- 현재 Currentness/Preparation은 **HOLD / 구현 GO 없음**이다. C1-S 인과관계 관측은 완료됐지만
  목표 503/Timeout은 미재현·미해결이며 공식 State45 FAIL과 각 HOLD를 유지한다.
  상세 기준과 HOLD 해제 조건은 [실행 계획](v450-execution-performance-plan.md#currentnesspreparation-hold-결정)을 따른다.
- 과거 2026-10-29 계약 검토 기준은 `v4.5.0` / `5a3b7b9a0890e2a7950c644ed398092e378a5da5`다.
  EP1 Commit `fa820bcb`와 결속 수정은 유지한다. Native·Build/Link·짧은 HTTP 검증은 보존하지만
  그 당시 후속 공식 State45는 **FAIL**, Memory P0·Readiness120·Release는 **HOLD**다.
  Structured 요청 182 Timeout 및 SIGKILL 종료로 Shutdown P0와 정상 반환도 미해결이다.
  [최신 공식 증거](v450-execution-performance-plan.md#최신-공식-증거)와
  [B안 미채택·보존](v450-execution-performance-plan.md#별도-결정-structured-요청-기준점-b안)을 현재 기준으로 사용한다.
  B안 14개 파일의 HEAD 복구 완료로 제품 최신성 의미는 변경되지 않았다. 아래 과거 실행의 다음 작업은 현재 지시가 아니다.
- 저장소의 기록된 공개 버전·관측 시각·공개 URL의 기준은
  [릴리즈 metadata](release-policy.md#소스와-기록된-공개-상태)이며 원격 상태의 실시간 확인과 구분한다.
- v4.1.0 녹화 기반은 [릴리즈 노트](release-notes-v4.1.0.md)의 구현 범위로 마감됐다.
  옛 S05·S10·S11 진행·실패 기록은 [Git 이력](history/README.md)에 있으며 현재 개발 과제가 아니다.
- v4.2.0 개발 범위와 제한은 [릴리즈 노트](release-notes-v4.2.0.md)를 따른다.
  v4.3.0의 공개 관측은 릴리즈 metadata에 기록돼 있다. 이번 개발의 검증으로 대체하지 않는다. [개발 계약](superpowers/specs/2026-10-04-v430-visual-vector-search-design.md)을 따른다.

## v4.5.0 잔여 개발과 릴리즈 순서

다음 순서는 과거 개발 시점의 잔여 작업이다. 동결 후보의 실제 출시 조건은 위 릴리즈 노트를 따른다.
모델 신규 실행은 재활성화하지 않고, 거부·권한·과거 조회·A 호환 검사는 유지한다.
아래 EP 순서와 실행 승인은 **2026-10-28 당시 기록**이며 완료된 State45/Recovery의 재실행 지시가 아니다.

기간이 늘어나더라도 기존 녹화·검색·증거·A를 유지하며 실행 경계·자원 배분·누적 성능/수명/복구
기반을 완성한다. 현재는 [EP0](v450-execution-performance-plan.md#개발-단계와-선행-관계)의 기준·합격 조건
중 해당 소규모 Native 비교 범위를 확인했고 EP1 Commit 이후 공식 실패를 확인했다. B안 실험은 미채택 종료했다.
후속 승인된 한 건 게시 멤버십 후보는 소규모 Native 정합성·비용 검증을 완료했다. 미커밋이며 최종 채택·공식 제품 성능은 미확정이다.

| 우선순위 | 현재 남은 작업 | 진입·완료 조건 |
| --- | --- | --- |
| 1 · HOLD (과거 후보 리뷰) | recordings-only 정상 bound Finalize 한 건의 인증된 게시 멤버십 Diff·신뢰 경계 리뷰 | [현행 계약](v450-execution-performance-plan.md#search-read-model-구조-결정)에 따라 새 Raw/accepted SourceBinding·완전 적용 범위·Stop/오류 반환 및 동일 조건 요청 비용을 검증. 당시 리뷰 범위로 보존하며 현재 자동 다음 작업이 아님. HOLD 해제 조건 충족 시에만 재검토하고 해당 범위 승인을 확인 |
| 별도 P0 · 미해결 | SIGTERM 이후 Stop/join·Hold·Resource 반환 | 최신 SIGKILL의 마지막 정체 위치와 정상 종료 조건 확인이 필요. 검색 성능과 동일 원인으로 단정하지 않고 이번 구조 결정에 종료 구현을 묶지 않음 |
| 2 · 필요 시 | EP2 전경 검색·녹화·배경 색인의 제한된 실행·자원 배분 | 자동 시작하지 않음. 실제 동시 실행·적체·자원 문제로 필요할 때 기존 admission을 사용해 포화·예약·기아·상한과 Writer/검색 진행 확인 |
| 3 · 조건부 | EP3 느린 단계 병렬도 비교 | 실제 병목·자원 여유가 확인될 때만 외부 워커/ONNX 내부 병렬도 비교. 중복 Build/Decode·모델 보유량·tail 악화면 직렬 유지 |
| 4 · P0 | EP4 제품 통합·공식 검증과 Memory P0/복구 | 관련 Native·Build/Source 결속·단기 제품 검증 이후 별도 승인된 State45. 장시간·삭제 후 안정성·Readiness120·복구를 각각 충족; 기존 Gate/Quota 불변 |
| 5 · 출시 잔여 | 기존 검색 화면/범위/갱신 표시의 잔여 연결·영향 확인과 출시 기능 경계·품질/호환 마감 | 완료된 화면·A·서버 자료 안내를 재구현하지 않음. 필수 검증 미완료를 문서로 면제하지 않음 |
| 6 · 별도 승인 | 출시 채택·PR/CI·main 병합·서명 태그·Release·공개 후 브랜치 정리 | 기존 릴리즈 정책과 각 단계 실행 승인. 현재 HOLD |

**현재 Currentness/Preparation 작업은 HOLD로 종료한다.** 1번의 한 건 수직 후보 최종 리뷰는 당시 다음 작업 기록이다.
소규모 Native 결과와 미접근 Raw 손상 발견 지연의 과거 승인 경계는 보존하며, 신규 구현·제품 Build/단기 검증을 자동 선정하지 않는다.
큰 게시 엔진·새 영구 원장·scanner·장시간 제품 검증으로 자동 확대하지 않는다.
기존 추론 동시성 1과 EP1, EP0~EP4 순서는 유지하고 EP2·EP3를 자동 시작하지 않는다.
Structured B안은 과거 후보 승인·Native 검증 후 `STRUCTURED_B_SAFE_BUT_INEFFECTIVE`로 미채택됐다.
Capture·Owner 감소는 전체 지연 개선이 아니며 고밀도·실제 HTTP 효과는 미검증이다.
현재 최신성·삭제·권한·Playback 계약은 유지한다. 멤버십 인증과 미접근 Raw의 손상 발견 시점만
후속 제한 승인에 따라 분리한다. 이 승인은 미채택 B안 재개가 아니다. 과거 Visual 패치도 자동 재적용하지 않는다.
Visual 개선의 선행조건으로 만들거나 동시에 적용하지 않는다. History COW는 No-Go,
R101-C02 v1 180초는 유지·v2는 보류, 추가 Parser/Projection 미세 최적화는 진행하지 않는다.
8~16채널은 향후 목표이며 이번 필수 Gate가 아니다. 상세 안전 조건과 재개 경계는 현행 계획을 따른다.
v4.6~v4.9의 [실행·검색 기준점·지원 프로파일 인계](v410-v49-recording-search-roadmap.md#버전-간-재작업-방지-규칙)는
후속 버전의 소비·검증 책임이며 현재 제품 구현이나 별도 로드맵 검토를 다음 작업으로 추가하지 않는다.

### 과거 실행 근거와 당시 판단

이 절의 결과·수치·실패와 당시 다음 작업은 원래 시점의 기록이다. 삭제·소급 승격하지 않으며
현재 우선순위는 위 표를 따른다. 신규 실행 일지를 이 절에 계속 누적하지 않는다.

[R149 단회45분](release-artifacts/v4.5.0/149-validation.json)은 **Functional45 FAIL / Collection45 INCOMPLETE**다. wrapper/제품 각1회, 총1718.887초·마지막 정상표본1680.349초에서 A slot28의 현재 구조화 검색 준비 요청이5초 header timeout으로 중단됐다. 원래 성공 검색452건의 부분 p95 2648.367ms·최대4041.449ms를 보존하며 최종 지연gate는 미실행이다. 정기 FD331표본은 모두complete(17표본 재시도 회복), 최대간격10.030초였으나45분 수집 적격성은 미완료다. 구조화/장면 증거각112·A28·종료후 양채널843/842확정과 관측 가능한ordinal공백0을 확인했고 삭제0·정상비활성화/닫힌원장 미실행이다. 실패정리의exit0·논리owner0을 정상45분 종료로 확대하지 않는다. 삭제 후 안정구간과전체heap귀속이 없어 Memory P0·120분·출시 HOLD를 유지하며 재실행/수정은 하지 않았다.

[R149-Prep 제한 시간 분산](release-artifacts/v4.5.0/149-prep-validation.json)은 **PASS_TIMING_CONTRACT_FOCUSED**다. macOS vnode 경합 뒤에만 공통4회 내 절대 단조 시각0/25/100/250ms를 적용하며 완전한 새 round·실패 round 폐기·8MiB/부모3초/16KiB를 유지한다. 결정적 시간창과 macOS/Linux 영향 회귀·독립 검토를 통과했다. 실제 OS 한 쌍은 기준4회 EBADF 거부와 후보 두 번째 완전 순차 관측의 차이를 보였지만, 경합창 종료·일반 성공률·R147 호출자 규명의 증거는 아니다. 제품/runtime bytes·Linux 수집 동작은 불변이고 제품 실행0이다. R149 실제45분은 별도 승인 전 NOT_RUN/HOLD이며 R147 Collection45 FAIL·Functional45 INCOMPLETE·Memory P0·120분·출시 HOLD를 유지한다.

[R148 FD 관측 분석](release-artifacts/v4.5.0/148-validation.json)은 **HOLD_FD_COLLECTOR_REMEDIATION**이다. macOS/Linux의 제어된 별도 child에서 교대 close/reuse·4회 불완전 거부·이전 round 비용 폐기·identity 실패 전파를 확인했다. R147의 구체적인 FD 변경 작업과 안전한 개선법은 미확정이므로 수집 알고리즘은 바꾸지 않았다. 시험 전용 identity hook과 focused 반례만 추가했으며 제품 실행·재빌드0, 기존4회/8MiB/소비자3초는 유지한다. 다음은 실제 변경 작업과 관측 순서의 제한된 추가 근거 또는 별도 수집 설계 결정이다. R149 실행은 별도 승인 전까지 보류하며 R147·Memory P0·120분·출시 상태를 승격하지 않는다.

[R147 신규45분](release-artifacts/v4.5.0/147-validation.json)는 **INCOMPLETE_45_COLLECTION_FAILURE — Functional45 INCOMPLETE / Collection45 FAIL**이다. 고정 소스·binary로 wrapper/제품 각1회, 전체201.911초 실행했으나 관측175.340초의 FD 수집에서4라운드 모두 `EBADF`가 발생했다. 마지막 성공 표본은170.339초이며 R145 completion/missing-probe는 재발하지 않았다. 검색48·증거각11·A3은 부분 결과이고, 정상 비활성화·최종 지연/삭제 gate·닫힌 원장은 미실행이다. 실패 정리의 exit0·마지막 논리owner0은 확인했지만45분 종료 PASS가 아니다. 메모리의 첫0–300초 일부만 확보돼 삭제 전후·수렴은 미확정이다. 다음은 완전 FD/anonymous 관측을 보존하는 목록/상세 조회 경합의 별도 원인 검토이며, 수정·재실행·한도 변경은 수행하지 않았다. R145/R146 이력과 Memory P0·120분·출시 HOLD를 유지한다.

[R146 completion 계약](release-artifacts/v4.5.0/146-validation.json)은 **PASS_COMPLETION_CONTRACT_FOCUSED**다. 실제 R145 Media217B와 receipt를 두 JS 소비자가 수용하도록 고정 preparation 레이블·timeline payload와 요청 문맥을 구분했다. unknown identity/job·malformed·loss·receipt·cap 거부는 유지하며 제품 C++/binary는 불변이다. macOS/Linux 집중 회귀·독립 검토 범위이며 제품/장시간 실행은 없다. R145 전체 INCOMPLETE와 missing-probe·미실행45분 gate, Memory P0·120분·출시 HOLD를 유지한다.

[R145 단회45분 재개](release-artifacts/v4.5.0/145-validation.json)는 **Functional45 INCOMPLETE / Collection45 INCOMPLETE**다. R144 preflight와 고정 bytes는 일치했고 wrapper/제품 각1회 실행했으나, 초기 completion Media 행(`event10/request0/reference hash`)과 소비자 계약 불일치로 본관측 진입 전 차단됐다. 전체26.340초·관측0초이며 검색/증거/A/양채널 삭제/닫힌 원장은 미실행이다. 실패 후 exit0·포트 회수·storage 파괴 뒤 논리owner0은 확인됐지만 정상45분 종료나 전체 heap 검증은 아니다. 최초 오류와 후속 `missing-probe`, 부분 메모리4기록을 보존했으며 수정·재실행은 하지 않았다. 다음은 해당 emitter/consumer 의미의 별도 보완 판단이며 Memory P0·45/120·출시 HOLD와 R135–R144 유효 근거를 유지한다.

[R144 빌드 freshness](release-artifacts/v4.5.0/144-validation.json)는 **PASS_TARGET_AWARE_PREFLIGHT**다. CMake의 실제 runtime/application 의존성에서 입력→객체→archive/실행 파일을 대조하고 설정·링크·누락/미해석 자료는 실패로 처리한다. R143 두 헤더는 application 객체에 반영됐고 기존 제품/runtime SHA는 불변이다. macOS/Linux 각22 focused와 읽기 전용 실제 preflight를 확인했다. 재빌드·제품·launcher·45분 실행은 없으며, R143 최초 차단과 Memory P0·45/120·출시 HOLD는 유지한다.

[R143 45분 진입](release-artifacts/v4.5.0/143-validation.json)은 **INCOMPLETE_45 — 실행 전 차단**이다. 지정 HEAD·제품/runtime 해시는 일치하지만, launcher가 application 전용 진단 헤더의 시각을 변경되지 않은 runtime archive와 비교해 `stale-product-build` 조건에 해당한다. 실제 wrapper/제품 호출0·관측0초이며 새로운 기능/수집/메모리 결과는 없다. 제품 bytes 불일치나45분 실행FAIL로 확대하지 않는다. 동일소스 실제 재빌드·재결속 또는 별도 의존성guard 보완 결정이 필요하며 guard 우회/mtime변경/자동재실행은 하지 않았다. R142와 과거 기능 근거·Memory P0/120/출시 HOLD를 유지한다.

[R142 손실 없는 이벤트 delta](release-artifacts/v4.5.0/142-validation.json)는 **COMPACT_DIAGNOSTIC_PASS_CAPACITY_UNPROVEN**이다. state-diagnostic만 명시적v2를 사용하며 최근32개 이벤트를 정확히 복원하고 gap/overwrite/중복/역순을 거부한다. R137 보존124표본의 passive replay는297,266→178,386B(39.991%)이며 새 제품 실행이 아니다. 기존 cap/receipt/owner 의미와v1 호환은 유지한다. 580대표 시나리오는 용량 보장이 아니며 외부runtime·삭제 간접출력·동시 소유 상한은 미확정이다. 다음45분은 별도 승인된 잔여 overflow 위험을 수용한 단일 fail-closed 진단으로만 제안하며, Memory P0·45/120·출시 HOLD를 유지한다.

[R141 수집 계약 보완](release-artifacts/v4.5.0/141-validation.json)은 **COLLECTOR_FIXED_CAPACITY_HOLD**다. 개행 포함16383B·UTF-8 분할, completion/evidence 손실과 공통 terminal receipt의 행/byte/쓰기 오류 검증을 보완했고 macOS/Linux 집중 검사와 진단 빌드를 확인했다. 제품 서버·장시간 실행은 없으며 receipt는 정상종료/닫힌 journal의 대체가 아니다. [소유·출력 근거](release-artifacts/v4.5.0/141-collection-budget.md)에서 정상45분 동시 소유/간접 출력/외부 runtime 총량은 여전히 미확정이다. R140 HOLD와 과거 기능 PASS, 메모리 P0·45분/120분·출시 보류를 유지한다.

[R140 로그 예산 분석](release-artifacts/v4.5.0/140-validation.json)은 **HOLD_45_LOG_BUDGET_PROOF_GAP**다. 제품 실행 없이 source/합성 경계로4MiB 초과 수집실패와16KiB emitter의 무부분출력 거부를 확인했다. 정상45분 동시model·삭제간접출력·전체runtime 출력 상한은 미확정이며, 원천 자료형을 반영한 형식30,239B를 실현가능 overflow로 주장하지 않는다. collector의 newline 경계 차이와 completion loss 소비자 공백을 보존했다. [prefix별 근거·최소 후속안](release-artifacts/v4.5.0/140-log-budget.md)의 소비자 계약 정합/소유 상한 또는 lossless 표현 변경은 별도 승인 대상이다. R139 HOLD·기존 기능 PASS·메모리P0와 출시 보류를 유지하며45분/장시간은 실행하지 않았다.

[139 장시간 메모리 진입 사전 검증](release-artifacts/v4.5.0/139-validation.json)은 **HOLD_45_INSUFFICIENT_EVIDENCE**다. 제품·자원 수명 변경 없이45분 모드에 site/allocator 관측을 연결하고, 중간 owner 누락·필수 자료 부재·잘린 출력이 실패로 전파되도록 보완했다. 합성580표본과 오류 반례는 통과했으나 대표 로그 예상3,456,040B는 삭제 구간·소유자 수/숫자폭 증가의 상한 증명이 아니다. 기존4MiB cap에서 안전하게 중단되는 것과45분 필수 자료 확보 적격성을 구분한다. [독립 검토](release-artifacts/v4.5.0/139-independent-review.json)도 같은 판단이며, 다음은 **제품 실행 없이 owner 수·counter 숫자폭·삭제 단계 로그의 한정 예산 근거 보완**이다. 추가 Evidence Create·600/900/45/120은 실행하지 않았고 R138 한정 귀속·기존 기능 PASS와 메모리P0/출시 HOLD는 유지한다.

[138 미귀속 예약 직접 진단](release-artifacts/v4.5.0/138-validation.json)은 **ATTRIBUTION_SOURCE_IDENTIFIED(유력 callsite·수명 한정)**다. 증거 이미지 추출의 기존132,808,915B 예약을 실제 writer/Extract에서 유지·결과 split·마지막 해제까지 재현했다. 실제160×90 RGB43,200B와 예약은 다르며, 두 caller의8MiB씩을 합친149,586,131B는 소스상 설명이지 그 세 예약의 동시 실측이 아니다. R137의15ticket 전체와 잔여496,340B는 미확정이다. History raw/visitor 소유, 고정 ticket witness와 macOS malloc 통계·비특권 Linux 영향 회귀를 확인했고, 특정 owner 결함은 확인하지 못했다.

새 진단은 기존 category/640MiB·수식·Reservation24B·수명을 유지한다. domain당 고정 메타데이터4,880B 증분은 workload 예약과 별도다. malloc in-use의1MiB 증가/해제 복귀는 확인했으나 전체 heap·RSS 귀속이나 persistent growth의 판정은 아니다. [독립 검토](release-artifacts/v4.5.0/138-independent-review.json)와 한계를 보존한다. R135/R136/R137 기능 PASS와 R137 memory HOLD는 유지하며, **메모리P0·45분/120분·출시 HOLD**다. 다음은 필요 시 단일 실제 증거 요청의 동시 ticket 결속과 고정 자료량/마지막 owner 경계의 live allocation 관측이며, 장시간은 별도 승인 없이 실행하지 않는다. 원격 증거 bytes와 소유 시험자료 정리는 [138 closure](release-artifacts/v4.5.0/138-closure.json)로 확인한다.

[137 메모리 소유 귀속 진단](release-artifacts/v4.5.0/137-validation.json)은 **600초 기능 안전 조건 PASS, HOLD_ATTRIBUTION_INSUFFICIENT**다. 제품 의미·부하·한도 불변의 opt-in 진단을1회 수행해 본600.051초/전체615.606초, 검색160·증거각39·A10·정상 비활성화/Finish·닫힌 원장과 마지막 논리소유0을 확인했다. Recorder enqueue/dequeue/확정sample35952·drop0·600파일이며 callback최대1.035초로, upstream 전체 입력이나 장기 여유의 증명은 아니다.

Snapshot8개·count퇴거82·모델60생성/60파괴와 동시최대7은 확인했으나 TTL만료0이며 총 모델bytes는 누적 문서와 함께 증가했다. 현재model과snapshot의 공유bytes를 중복 합산하지 않았다. 미귀속예약 peak150,082,471B는 다음표본에서903,368B로 감소했지만 실제 소유callsite가 미확정이고, SearchResidency 밖 RSS의 live heap/retention 구분도 남았다. 다음 최소 작업은 **기존 Journal/history/임시 예약의 실제 소유 분류와 동일 수명 경계의 비SearchResidency allocation 귀속**이며 계수완화·purge·장시간 재실행은 하지 않는다. [독립 검토](release-artifacts/v4.5.0/137-independent-review.json)도 HOLD다. R136 기능900 PASS를 유지하고45분/120분·메모리P0·출시는 계속 보류한다. 원격 bytes 보존과 소유 root·컨테이너 정리는 [137 closure](release-artifacts/v4.5.0/137-closure.json)로 확인한다.

[136 고정 후보900초 혼합 검증](release-artifacts/v4.5.0/136-validation.json)은 **기존 기능·검색·증거·정상 종료 gate PASS**다. 제품/fixture/collector/gate 변경 없이 fresh 단회 본 관측900.061초를 수행했고, 성공검색240건 p95 1061.988ms·최대1231.295ms·unavailable/timeout0, 구조화/장면 증거 각59·A15를 확인했다. 양 채널 비활성화200·정상 exit0·닫힌 journal·Finish와 storage 파괴 뒤 논리 owner0을 확인했다.

같은 generation의 확정파일 사이450쌍과900파일 내부에서 ordinal 공백이 관측되지 않았으나 전체 source/queue/accepted·callback 계수는 이 모드에 없으므로 drop0이나 지속 처리 여유의 증명은 아니다. RSS는 초반 감소·중반 증가·후반 peak 뒤 반환을 함께 보였고, 자료/이력 증가와 세부 소유 귀속은 미확정이다. **메모리P0는 attribution insufficient/HOLD**,45분 자동 진입과120분·출시는 보류한다. 요청 시작 시각이 없어 시간 구간별 검색 p95를 배열 순서로 대체하지 않았다. [독립 결과 검토](release-artifacts/v4.5.0/136-independent-review.json)와 원자료의 범위를 따른다. 원격 바이트 보존·소유 경로 정리는 [136 closure](release-artifacts/v4.5.0/136-closure.json)로 확인한다.

[135 명시 저장 경로 collector 보완](release-artifacts/v4.5.0/135-validation.json)은 **collector 직접 검증과 warm/cold 각1회 전체 직접 PASS**다. 새 실제 writer의 정상 nlink2 게시를 기본 관측기가 `recording/other`로 거부하는 현상을 재현했고, fixture가 명시한 `recording` 경로에서 전체 재측정 후 nlink1만 집계하도록 했다. 기본 `recordings`와 unsafe 거부·재시도/자원 한도·제품·공개 oracle은 유지했다. 134 당시 최초 피연산자와 직접 원인은 여전히 미확정이며 역사적 FAIL은 변경하지 않는다.
같은 warm에서 원래12 actual200 p95/max1886.12ms, aux2004164.011334ms/200항목, fresh48의 exact-public200, Recorder2495/2495/drop0/42파일을 확인했다. 독립 검토 뒤 cold1회는 실제 rebuild3675문서·473.908초, 원래12 p95/max1643.54ms, aux2004559.32775ms, fresh32의 exact-public200, Recorder2483/2483/drop0/42파일로 통과했다. 양쪽 모두 정상 Stop/Finish·최종 결과·새 닫힌 원장·최종 논리owner0을 확인했고 knownUTC bucket은 N/A다.
[독립 검토](release-artifacts/v4.5.0/135-independent-review.json)와 결속은 실행 범위를 구분한다. cold callback 최대4.808초·queue wait4.773초·depth143은 장기 여유의 잔여다. 단회 drop0·owner0을 지속 무손실·전체heap 수렴으로 확대하지 않으며 900초/45분/120분·메모리P0·출시 보류는 유지한다. 보존/정리는 [135 closure](release-artifacts/v4.5.0/135-closure.json)로 확인한다.

[134 UTC 독립 exact-public oracle](release-artifacts/v4.5.0/134-validation.json)은 **검사 교정·focused 검증 완료, warm 단회 수집 FAIL**이다. 모든 fresh의 current binding을 확인하고 UTC·score·broad 응답과 독립적으로 `(channelId,id)` 첫 representative를 선택해 기존 공개 seek를 호출하도록 했다. broad200/5초/ranking은 그대로이며 known-UTC bucket은 해당 문서가 있을 때의 추가 검사다. 제품 소스는 132와 동일하다.
동일 warm은 약44.901초에 수집기 `root-unsafe-file`로 중단됐다. 중단 전 원래12개 실제HTTP200과 관측 p95/max1987.96ms는 유지하되 최종 latency assertion PASS가 아니다. aux200·새 publication/fresh target·공개 seek·Recorder 최종 수용·정상 Finish·닫힌 journal·최종 논리 소유 검사는 미도달이며 cold는 실행하지 않았다.
최초 offending 경로/type/nlink는 미보존이다. fixture `recording/`과 관측기 `recordings/` 관리 분류 차이는 코드상 확인되지만 이번 오류의 직접 원인으로 확정하지 않는다. wrapper SIGTERM·process group 회수와 정상 제품 해제를 구분한다. [독립 검토](release-artifacts/v4.5.0/134-independent-review.json)와 원출력을 보존하고, 수집 거부의 정확한 피연산자/경로 진단 및 새 실행은 별도 재개 대상이다. 132/133 역사적 FAIL·장시간·메모리P0·출시 보류는 유지한다.

[133 공개 fresh oracle 교정](release-artifacts/v4.5.0/133-validation.json)은 **검사 교정 완료, warm 단회 전체 FAIL**이다. 제품 소스·ranking·query·limit·자원 한도는 불변이다. broad top200 fresh 진입은 보장되지 않으므로 기존 200항목/5초/정렬 검사를 유지하면서, 모든 fresh binding 확인 후 알려진 UTC의 첫 적격 1ms bucket을 선택하는 별도 공개 조회 검사를 추가했다.
같은 warm에서 원래12개 실제200 p95/max1989.14ms, broad 실제200/200항목/4635.40ms, Recorder2499/2499/drop0/42파일과 generation2/docs3794/fresh48을 확인했다. 그러나 fresh48 모두 UTC unknown으로 사전 고정 target을 만들 수 없어 `public-fresh oracle not constructible`로 실패했다. broad fresh2는 별도 targeted 검사의 대체 PASS가 아니다.
예외 Stop/Finish·최종 논리owner0과 정상 성공 경로 Finish·final result·닫힌 journal 미실행을 구분한다. cold는 실행하지 않았다. 다음 결정은 UTC unknown fresh의 공개 조회를 검증할 사전 고정 oracle이며 UTC 생성·fixture 변경·ranking 보정은 자동 적용하지 않는다. [독립 검토](release-artifacts/v4.5.0/133-independent-review.json)와 최초 실패를 보존한다. 132 역사적 FAIL, 장시간·메모리P0·출시 보류는 유지한다.

[132 원본 읽기 소유·재준비 비용 보완](release-artifacts/v4.5.0/132-validation.json)은 **한정 개선 및 같은 warm의 12응답·aux200 시간 기준 충족, 전체 warm FAIL**이다.
현재 raw 전체 인증·lifecycle을 유지하는 소유 cut에서 strict parse/문서화를 Catalog 밖으로 옮겼고, 독점 미게시 모델의 postBuild 재시도 문서를 재사용했다. 실제 aux 대기와 겹친 visual 전체 source 수집도 기존 authenticated prepared 경계에 연결했다. 131 retention/admission·130 decoder 정책과 모든 한도는 유지했다.
네 차례 실제 변경별 개발 실행을 보존했다. 마지막 동일 실행은 12개 HTTP200 p95/max1996.1ms, aux200 실제200·200항목·4385.88ms, Recorder2506/2506·drop0·42파일, immutable generation2/docs3794/new48을 확인했다. 그러나 공개 top200 fresh0 assertion이 실패했다. 새 게시 자체는 확인했으며, 동일 embedding인 새12개가 동점 ID 경계 뒤인 근거와 나머지36개 점수 미관측을 구분한다. 게시만으로 top200 fresh를 보장하는 검사 기대는 별도 결정이 필요하며 기존 FAIL을 완화하지 않았다.
예외 경로 Stop/Finish와 최종 논리 소유 반환은 확인했지만 정상 성공 종료·닫힌 journal·최종cold는 미완료다. [독립 판단](release-artifacts/v4.5.0/132-independent-review.json), macOS/Linux 영향 회귀와 모든 개발 실패를 보존한다. 짧은 단회 시간 PASS·drop0은 장기 여유·무손실·전체 heap 수렴의 증명이 아니며, 900/45/120분·메모리P0·출시 보류는 유지한다.

[131 주기 준비·검색 재준비 비용 보완](release-artifacts/v4.5.0/131-validation.json)은 **한정 개선·warm 정상 Recorder 수용 확인, 전체 병행 직접 FAIL**이다.
주기 retention의 긴 인증 준비를 admission 잠금 밖으로 분리하되 최종 정책·예약·실제 공간·삭제 판단을 유지했다. 현재 raw 인증을 유지한 parsed row 소유 축소와 동일 HTTP의 preBuild 재시도 문서 재사용을 연결했다.
같은 R130 종료 상태의 warm 비교에서 baseline2472중2296수용/queue drop107에서 최종2498/2498·drop0·42파일로 개선됐다. 현재 새 게시generation2/3798문서/new52와 예외 경로 Stop/Finish·최종 논리owner0은 확인했다. 이는 지속 무손실·전체 heap 수렴의 증명이 아니다.
원래12개HTTP200의p95/max3086.13ms로 FAIL이며, 보조200은5.002초·0B·헤더없음·errno35 후 서버의 늦은503과 구분한다. 정상 성공 경로의 공개 새 결과·닫힌 원장 검증은 미완료다. 전체 Catalog Capture와 Build 후 현재성 재준비가 검색/확정의 공통 대기 경계로 남았다.
[독립 판단](release-artifacts/v4.5.0/131-independent-review.json)과 macOS/비특권 Linux 영향 회귀를 보존한다. 최종cold 진입 조건 미충족으로 실행하지 않았으며 새900/45/120분·전체 직접·메모리P0·출시 완료로 확대하지 않는다.

[130 macOS 저장 영상 색인 정책 대조](release-artifacts/v4.5.0/130-validation.json)는 **정책·초기 게시 한정 PASS, 전체 병행 직접 FAIL**이다.
동일 원본321후보의 Automatic/SoftwareOnly 대조는 모두 정확히 성공했고 해당 RGB도 일치했다. 실제 대표 factory는 vtdec_hw와 avdec_h264(max-threads1)이며 과거 bus 내부 원인은 미확정이다. macOS 저장 MP4 색인만 SoftwareOnly를 적용하고 파생 cache의 정책별 이름/형식/임시 파일을 분리했다. Linux·실시간·증거 정책과 한도는 유지한다.
최종 외부1회는 실제 rebuild generation1/3675문서를480.243초에 게시했다. 원래12개는 모두HTTP200이나 p95/max2811.34ms이고, Recorder2468기대/1701수용·queue drop612·추가미귀속155로 실패했다. 보조200·새 membership·닫힌 원장 관측은 not-run이다. 예외 guard의 실제 Stop/Finish와 마지막 논리 소유0은 별도 확인했다.
[독립 판단](release-artifacts/v4.5.0/130-independent-review.json), macOS/비특권 Linux 영향 회귀와 결속을 보존한다. 다음 차단은 동일 누적 병행 지연·정상 Recorder 수용과 남은 직접 관측이며, 새900/45/120분·메모리P0·출시 완료로 확대하지 않는다.

[129 동일 프로세스 source-parallel 재개](release-artifacts/v4.5.0/129-validation.json)는 **초기 게시 FAIL·후속 직접 검사 not-run**이다.
초기 게시의 별도 사전 PASS를 요구하지 않고, 고정 후보에서 외부1회를 실행했다. 500초 ready 한도에서 `index=null/searchAvailable=false`, 전체527.064초·exit1로 종료했다.
내부 시도에서 서로 다른 보존 파일2개의 target0이 Automatic `vtdec_hw:applemedia:1.28.1`의 `gst-stream-error-quark/code7`로 실패했고, 세 번째 시도는 종료 과정에서 취소됐다. 이는 stream decode 오류 분류이며 원본 손상·decoder 결함·과거127과 동일 원인을 확정하지 않는다.
원래12응답·limit200·Recorder·새 게시·명시Finish·새 닫힌 원장은 미실행이다. 자원520표본과 프로세스 회수는 확인했으나 holder는 records0/loss=true이며, 소멸 후 논리owner0은 명시Finish나 메모리P0 해소가 아니다.
[독립 판단](release-artifacts/v4.5.0/129-independent-review.json)과 진단 영향 회귀·결속을 보존한다. 같은 실행의 반복·제품 수정·새900/45/120분은 하지 않았다. 다음은 이 실제 worker 실패 경계에 대한 별도 원인 조사 승인이고, 병행 지연·녹화 품질·전체 직접·메모리P0·출시 보류는 유지한다.

[128 초기 색인 실패 직접 조사](release-artifacts/v4.5.0/128-validation.json)는 **과거 bus 오류 미재현·래퍼 복구/관련 플랫폼 회귀 완료, 초기 게시 적격성 미확정**이다.
보존2654B 원본의 target0 sample과 원장/hash를 확인했고, 실제 Automatic `vtdec_hw:applemedia:1.28.1`의 단일 직접 호출은 성공했다. sandbox에서 avdec로 전환된 호출 및 SoftwareOnly 대조는 별도 결과다. 과거6.35ms bus 오류의 상세 메시지는 미보존이며, 현재 성공을 원인 해소나 초기 index 게시 PASS로 승격하지 않는다.
실제 후처리 모듈과 오류 분리 보존을 복구하고 R127 관련 Linux 회귀를 마감했다. [독립 판단](release-artifacts/v4.5.0/128-independent-review.json)에 따라 최종 source-parallel은 not-run이다. 다음은 동일 Automatic의 실제 source→encode→게시 준비 경계에 대한 근거 확보이며, 구조화 두 요청의5초 실패·Recorder 수용·전체 직접 목표는 별도 잔여다. 새900/45/120분은 실행하지 않았다.


[127 구조화 준비/서비스 잠금 보완](release-artifacts/v4.5.0/127-validation.json)은 **한정 코드 회귀 확인·전체 병행 목표 차단**이다.
무후보 ns 녹화의 불필요한 재생 모델 재구성을 줄이고, 기존 cursor가 새 source 준비 잠금을 기다리지 않도록 분리했다.
단일 준비 수·현재 원문 검증·64MiB/640MiB·snapshot 권한/소유는 유지하며 macOS 관련 회귀와 [독립 검토](release-artifacts/v4.5.0/127-independent-review.json)를 받았다.
구조화 pair의 재구성 약413/434ms는 제거됐으나 두 client의5초 수신 실패는 남았다. 실제 병행 실행은 초기 장면 색인 row299 frame 오류 뒤500초 ready 한도에서 FAIL이다.
이 경로는 새 구조화 코드 실행 전이며 과거 decoder 원인으로 단정하지 않는다. 원래12응답·aux200·새 게시·Recorder 수용·명시Finish는 not-run이다.
소멸 후 논리owner0과520완전 수집은 해당 미실행을 대신하지 않는다. 외부 래퍼의 후처리 모듈 누락도 별도 오류로 보존했다.
R126 닫힌 원장의 전체5008행 재관측은 기존 요청3초 한도에서 성공했으나 과거 timeout 원인은 미확정이다.
범위 밖 초기 색인 차단 이후 새Linux/결속 검사·재실행은 하지 않았다. 다음은 해당 파일/정책/factory의 좁은 준비 실패 조사 승인과 후처리 연결 복원 뒤 같은 직접 조건의 재판정이다.
**전체 직접·장시간·반복 녹화 공백·메모리P0·출시 보류**를 유지한다.

[126 누적 구조화 용량 보완](release-artifacts/v4.5.0/126-validation.json)은 **용량·페이지·증거 한정 직접 PASS, 전체 직접 목표 미완료**다.
준비 vector를 immutable model로 이전하고 실제 중복 소유·여유 capacity를 줄였다. 64MiB/100000문서와 공유640MiB는 유지했다.
125 종료 원본의 선택 채널25526문서·128페이지·HTTP/seek/증거·새 확정 후 refresh와 마지막 논리 소유 반환은 확인했다.
같은 누적 상태의 별도 병행 검사는 구조화 요청5.002초·0byte 수신 실패와 Recorder2412중2176수용으로 FAIL이다.
원래12요청·보조limit200은 미완료이고, 닫힌 원장 관측도 observer timeout으로 실패했다. Finish 성공이나 용량 개선으로 대신하지 않는다.
[독립 검토](release-artifacts/v4.5.0/126-independent-review.json)는 한정 개선과 macOS/Linux focused 회귀를 지지하며 전체 완료 승격을 거부한다.
다음은 정상 검색이 수행되는 누적 상태의 병행 응답/소비 지연과 닫힌 원장 관측 경계다. 삭제0은 보존 원본상 byte/known-age 조건 미도달 근거가 있으며,
과거 hold/free의 완전 재현이나 다음45분 삭제 보장은 아니다. **새900/45/120분 미실행·녹화 공백·메모리P0·출시 보류**를 유지한다.

[125 고정 후보45분 누적](release-artifacts/v4.5.0/125-validation.json)은 **본2700초 뒤 혼합 구간 진행 FAIL**이다.
제품/runtime·continuous-r114를 유지해1회 실행했다. 중·후반 구조화 검색/증거가 없어서 먼저 실패했고,
공식 지연·삭제·명시 비활성화·닫힌 journal gate는 미실행이다. 원래 성공474건의 재계산p952463.097ms·최대2866.728ms,
구조화 용량 unavailable250건이며, 장면 검색362건·장면 증거180건·A45건은 계속 완료됐다.
새 확정2460파일·삭제0·같은generation 세그먼트 사이 공백510곳을 확인했다. 제한손실로그128줄은 전체drop수가 아니다.
RSS는 준비구간 뒤 약205MiB 증가했지만 중간 하락도 있었으며, 구조화 실패로 작업 상태가 달라져 정상 혼합의 안정성으로 해석할 수 없다.
finally 정상exit0, Finish 후 논리RAM708946B·storage파괴 뒤0은 미실행 명시 종료gate를 대신하지 않는다.
[독립 검토](release-artifacts/v4.5.0/125-independent-review.json)는 FAIL·메모리P0·출시 보류 유지와120분 진입 불가를 지지한다.
다음은 구조화 source/model 용량 거부·같은시각 실제소유/RSS 귀속·반복녹화공백·삭제 조건의 직접 확인이다. 이번에 제품 수정·재실행은 하지 않았다.

[124 고정123 후보의900초 혼합](release-artifacts/v4.5.0/124-validation.json)은 **본900초·검색·증거·명시 비활성화·정상 종료 PASS**다.
동일 제품/runtime을 재사용해1회 실행했고 본900.079초·전체914.300초에서2479PASS/0FAIL을 확인했다.
원래 성공검색240건(60/client)의p951867.426ms·최대2208.032ms, unavailable/timeout0이며 구조화/장면 증거 각각59개·A15개 완료다.
9101/9201 비활성화200(375/19ms), 정상exit0·닫힌journal·종료 진단·최종storage파괴 뒤 논리owner0을 확인했다.
새 확정900파일에서 내부 및 같은generation 세그먼트 간ordinal공백0, 제한deliveryLoss로그0이지만 전체입력무손실을 증명하지 않는다.
후반 성공80건의 보조p952003.651ms와 준비구간 뒤RSS+330MiB/약600초를 남긴다. 기존 전체gate와 별개이며 메모리P0를 해소하지 않는다.
[독립 결과 검토](release-artifacts/v4.5.0/124-independent-review.json)는 한정PASS와 별도 승인 후45분 진입 후보를 지지한다.
**124 당시122 전체FAIL 유지·45/120분 미실행·메모리P0·출시 보류**였다. 이후45분 결과는 위125에서 구분한다. 제품/검사 변경·재실행·공개 절차는 하지 않았다.

[123 비활성화 SIGBUS 수정](release-artifacts/v4.5.0/123-validation.json)은 **충돌 원인 수정·짧은 실제 종료/복구 직접 검증 PASS**다.
122 원본 crash의 Stack Guard 접근과 정확한 binary의 깊이별 history Insert 스택을 확인했다.
삽입 경로를 기존 예약 안의 유한 작업 소유로 옮겼으며 종료 순서·인증·내구성·한도는 유지한다.
최종 제품에서 두 채널 비활성화200·다른 채널 확정 진행·Stop/Finish·닫힌 journal·별도 재Open·최종 논리owner0을 확인했다.
새 재현 SIGBUS의 추가 stack은 미확보이며 짧은 종료 검사는 과거 live 상태의 완전 복원이 아니다.
**122 전체900초 FAIL은 유지**한다. 123 당시 수정 후보의 새900초 및 후속 종료는 미실행이었다. 이후124 결과는 위에서 구분하며,45/120분·메모리P0·출시 보류를 유지한다.

[122 수신 경계·중복 binding 검증 보완](release-artifacts/v4.5.0/122-validation.json)은 **같은 실행의 직접 목표 PASS·900초 혼합은 종료 단계 FAIL**이다.
기존 소멸자 종료 기준을 유지한12실제200 p95/max1572.888ms·보조200항목 전체200 종료4393.379ms를 확인했다.
새 게시52/public5·Recorder2424/2424·42파일·명시Stop/Finish·최종논리owner0은 직접 실행 범위다.
900초1회는 성공검색234건 p951944.315ms·최대2339.282ms의 지연 gate를 통과했으나, 별도 구조화unavailable6건이 있다.
본900.065초 뒤9101 비활성화 확인에 이어 HTTP 헤더 오류와 **SIGBUS 비정상 종료**, state 수집 미완료가 발생했다.
정상Finish·종료후journal·최종owner회수는 미확인이다. 확정900파일에서 관측한ordinal공백0과 전체입력무손실은 구분한다.
재실행/추가제품수정 없이 최초실패를 보존한다. **900초 전체FAIL·45분 진입 부적격·메모리P0·출시 보류**를 유지한다.

[121 같은 실행의 두 응답 목표](release-artifacts/v4.5.0/121-validation.json)은 **원래12응답 PASS·보조limit200 5초 초과로 전체 직접 FAIL**이다.
동일 Catalog의 미계측 Capture 읽기를 연결하고 인증 순회·채널 제외 DTO·준비 객체의 중복 canonical 소유를 줄였다.
최종 한 실행은12실제200 p95/max1490.29ms, 보조200항목 전체200은5073.250ms다. 새 게시52/public6·Recorder2413/2413·42파일·Stop/Finish·마지막 논리owner0을 확인했다.
보조 종료 시각은 수신 뒤 본문/새 원본 검사까지 포함하며 순수 수신 완료 시각은 미보존이다. 기존5초 기준을 바꾸거나 다른 실행의PASS를 합치지 않았다.
**900초 부적격·미실행**, 보조 응답 경계/준비 비용·반복 녹화 공백·지속 혼합·메모리P0·출시 보류를 유지한다.

[120 요청 원본 준비·소유 보완](release-artifacts/v4.5.0/120-validation.json)은 **보조limit200 단회 목표 충족·원래12응답 지연 FAIL**이다.
상세 proof의 실제 보유와 반복 변환을 줄이고 최종 선택 결과의 재준비를 줄였다. 원문 인증·기존 후보 오류 전파·정확한seek·소유 한도는 유지한다.
동일 누적 seed의 최종 직접 실행에서 보조200개 전체HTTP200은4962.584ms였으나 여유37.416ms인 단회 결과다.
원래12실제200 p95/max2317.92ms로 전체 직접 목표는 미완료다. 새 게시52문서·source2445/2445·42파일·명시Stop/Finish와 관련 macOS/Linux 회귀를 확인했다.
첫 묶음의 Catalog 대기에는 미귀속 구간이 남으며 특정 작업 원인이나119의 과거PASS 무효로 단정하지 않는다.
**900초 부적격·미실행**, 반복 녹화 공백·지속 혼합·메모리P0·출시 보류를 유지한다. 상세 개발 실패와 독립 판단은 위 실행 기록에 둔다.


[119 admission·원본 읽기 보완](release-artifacts/v4.5.0/119-validation.json)은 **원래12응답·새 문서·Recorder·명시 Finish를 직접 확인했으나 전체 직접 목표는 FAIL**이다.
누적 사본의 실제12응답200 p95/max는 교정 대조2523.69→1967.89ms이며, 새 게시본 문서44개와 source2423/2423·짧은drop0을 확인했다.
별도 limit200은5초 동안 헤더/본문0bytes·errno35로 수신 실패했고, 서버의 늦은503과 구분한다. 새 문서 미게시가 아니다.
현재 raw 인증을 유지한 준비/최종 판단 경계와 macOS/비특권 Linux 회귀는 한정 채택한다.
보조 조회의 후보 준비·재검증 비용은 미해결이다. 점수순 상위 후보만 인증하는 대안은 기존 오류 전파를 바꾸므로 채택하지 않았다.
이는 다른 안전한 비용 개선이 불가능하다는 결론이 아니다. **900초 부적격·미실행**,117 반복 공백·지속 혼합 지연·메모리P0·출시 보류를 유지한다.


[118 Recorder 예약 대기·주기 retention 보완](release-artifacts/v4.5.0/118-validation.json)은 **한정 직접 개선이며 HTTP 목표는 FAIL**이다.
예약 진행/완료의 불필요한 admission 대기와 채널별 반복 인증 snapshot을 줄였고 macOS/비특권 Linux 회귀를 통과했다.
누적 상태의 짧은 대조에서 예약 해제 최대634~666ms→3.75~4.58µs, queue 최대7.525/4.317초→2.136/3.022초를 관측했다.
그러나 원래12응답 p95 2939.48ms와 별도 새 문서 게시 확인 실패가 남아 명시 Finish는 미실행이다.
짧은 source2445/2445 수용·drop0은117의 지속 혼합 공백 해소 근거가 아니다.
독립 검토는 변경의 한정 채택과 **900초 진입 부적격**을 구분했다. 새900/45/120분은 실행하지 않았다.
지속 검색 지연·긴 admission·반복 녹화 공백과 **메모리P0·출시 보류**를 유지한다.


[117 고정116 후보의900초 혼합](release-artifacts/v4.5.0/117-validation.json)은 **최종 검색 지연 FAIL**이다.
기존 조건으로1회 실행해900초 본 루프 뒤 검색240건의p95 2548.861ms·최대2943.792ms를 확인했다.
구조화/장면 증거 각각59개·A15 완료와 timeout/unavailable0은 유지한다.
제한된 Recorder deliveryLoss128통지와 확정 세그먼트 사이69공백을 확인했으며,
통지 수를 전체drop 수로 계산하거나 안전한 회복을 무손실로 확대하지 않는다.
180완전 표본·finally 정상종료·최종 논리owner0을 확인했지만 명시 비활성화·닫힌journal 등 후속gate는 미실행이다.
[독립 결과 검토](release-artifacts/v4.5.0/117-independent-review.json)는 **45분 진입 부적격**을 확인한다.
111/112/114/116의 한정 근거를 유지하며 **지속 혼합 지연·반복 녹화 공백·메모리P0·출시 보류**가 남는다.
제품·검사·collector 변경, 재실행,45/120분 및 공개 절차는 하지 않았다.

[116 Recorder 입력 연속성 보완](release-artifacts/v4.5.0/116-validation.json)은 한정 직접 검증을 마쳤다.
115의 목표 압축 sample은 존재하지만 입력 ordinal/keyframe 누락과 정확한 decode 거부가 확인됐다.
실제 SharedStream 과부하에서 Recorder 손실 통지가 없던 경계를 재현하고, writer가 기존 prefix를 보존한 뒤
실제 keyframe에서 회복하도록 보완했다. macOS/비특권 Linux의 정상·과부하·package/readback은 통과했다.
115 당시 정확한 누락 위치는 미확정이며, 새 정상 혼합의 무손실·필수201·지연 충족을 뜻하지 않는다.
**116 당시 새900/45/120 미실행·지속 혼합 응답/진행·전체 메모리P0·출시 보류**였다. 이후117 실행은 위 기록으로 구분한다.

[115 continuous-r114의900초 혼합](release-artifacts/v4.5.0/115-validation.json)은 **FAIL**이다.
고정 후보1회·마지막 본 관측765.862초·최종 source 확인 포함785.596초에 동시 증거 생성의
`201` 부재로 중단했다. 실제 응답은 `503 evidence-busy`와 `503 evidence-create-failed`이며,
새10,469B 원본의 target1.8초에서 SoftwareOnly avdec_h264 단일 thread가 `eos-no-target`를 기록했다.
112와 다른 파일/target이며 같은 원인으로 단정하지 않는다. 구조화 증거50·장면 증거51·A13과
검색208건은 부분 진행 근거다. 부분p95 2378.654ms·최대2691.530ms이며 최종 지연 gate는 미실행이다.
154개 완전 표본과 로그 수집·finally 정상 종료·owner0은 확인했지만,
명시 비활성화·닫힌 journal 검사는 미실행이다. 종료 후758개 대상 MP4는 모두 S=71,237B 이내였다.
[독립 결과 검토](release-artifacts/v4.5.0/115-independent-review.json)는 FAIL과45분 진입 부적격을 확인한다.
111/112/114의 한정 직접 근거를 유지하고 **새 증거 실패·지속 혼합 지연·메모리P0·출시 보류**를 남긴다.
제품/fixture/판정 변경·재실행·45/120분·공개 절차는 하지 않았다.

[114 출력 범위·연속 fixture 파생 예산](release-artifacts/v4.5.0/114-validation.json)은 한정 직접 검증을 마쳤다.
113의37,606B는 누락된 keyframe 뒤 다음 전달 keyframe까지 분할이 지연된63 AU의 정상 writer 출력으로 재현됐다.
누락의 상위 발생 위치는 미확정이며, 제품 동작은 변경하지 않았다.
고정 입력120 AU와 container 산식으로 `continuous-r114`의 S=71,237B·Q=108MiB를 도출하고
보호643개·실제 부족 거부·해제 후 회복·generation/copy 재Open을 macOS/비특권 Linux에서 확인했다.
448MiB live·기존 복구 결합 정책·640MiB RAM·64MiB 예약은 유지한다.
quota에 따른 보유량·삭제 빈도·검색 대상 변화가 있으므로 과거87MiB 조건과 동일한 성능 부하로 취급하지 않는다.
113 FAIL과 부분p95 2429.242ms는 유지하며 **새 혼합 성능·메모리P0·출시 보류**가 남는다.
114에서는900/45/120분을 실행하지 않았다. 이후115의 새 혼합 결과는 위 기록으로 구분한다.

[113 고정112 후보의900초 혼합](release-artifacts/v4.5.0/113-validation.json)은 **FAIL**이다.
실행1회·최종 source 결속 포함778.890초에서 `mixed-fixture-segment-bound`로 종료했다.
9201 확정 파일/원장37606B는 기존36864B 상한을742B 초과한다. 113 당시 크기 발생 원인은 미확정이었으며
당시 제품/fixture 수정·재실행은 하지 않았다. 완전 출력152표본의 마지막 본 관측은757.258초이고,
내부153번째 표본은 drain 거부 뒤 공간 검증·전체 출력이 없다.
원래 HTTP 성공204건의 부분p95는2429.242ms, 최대2814.459ms·unavailable0이다.
구조화 증거50·장면 증거50·A13 완료와 finally 정상 종료·owner0은 부분 근거이며,
최종 지연·명시 비활성화·닫힌 journal gate는 미실행이다.
[독립 결과 판단](release-artifacts/v4.5.0/113-independent-review.json)은900 미완료와45분 진입 부적격을 확인한다.
111 C12와112 프레임 직접 검증은 유지한다. **113 당시 segment 시험 계약 차단·지속 혼합 지연·메모리P0·출시 보류**이며
45/120분과 공개 절차는 미실행이다.

[112 보존 MP4의 정확한 프레임 추출 보완](release-artifacts/v4.5.0/112-validation.json)은
같은 원본/target에서 libav 병렬 추출의13출력·EOS 실패를 재현하고,
SoftwareOnly avdec_h264 인스턴스의 단일 codec thread로 정확한 마지막 sample을 확인했다.
원본 시각2966666666ns → native5900/3000 → target1966666667ns와 반환1966666666ns를 대조했고,
macOS 실제 v1 PNG/package·별도 readback·동시201/busy503·실패 미게시와 비특권 Linux 관련 회귀를 통과했다.
[독립 판단](release-artifacts/v4.5.0/112-independent-review.json)은 이 한정 변경을 채택한다.
과거 snapshot/hit ID 복원이나 누락된 참조 프레임 전체 복구는 입증하지 않는다.
111 직접 C12 PASS·혼합 FAIL·부분p95 2408.558ms는 유지하며 **112 당시 새900/45/120 미실행·지속 혼합 지연·메모리P0·출시 보류**다.

[111 장면 cache 수명·색인 중복 순회 보완](release-artifacts/v4.5.0/111-validation.json)은
현재 원문 인증과16MiB 예산을 유지한 LRU 및 전체 retention 검증·장면 key 수집 통합을 채택했다.
같은911파일의 최종 직접 C12응답200·p95/max1761.58ms·쓰기6·새 색인·명시 Finish는 통과했다.
그러나 고정 후보의900초1회는 마지막 본 표본781.256초 뒤 동시 증거 생성의
`evidence-create-failed`/`evidence-busy`로 **FAIL**이다. frame의 `eos-no-target`는 관측됐으나 상위 원인은 미확정이다.
성공212건의 부분p95는2408.558ms로 기준 초과이며 최종gate·명시 비활성화·닫힌journal 검사는 미실행이다.
[독립 검토](release-artifacts/v4.5.0/111-independent-review.json)는 직접 개선과 혼합 실패를 구분한다.
**추가 실행·45/120분 미실행·메모리P0·출시 보류**를 유지한다.

[110 실제 HTTP 이벤트 후보 분류 재사용](release-artifacts/v4.5.0/110-validation.json)은
현재 namespace·원문 전체 인증을 유지하면서 동일 원문의 불필요한 segment 재해석을 기존16MiB 예산 안에서 줄였다.
동일911파일 seed의 직접 실행에서 이벤트 후보 segment 단계7호출 평균176.787→18.740ms,
HTTP12응답200·쓰기6건·새 색인·명시 Finish를 확인했으나 p95 2941.03→2409.85ms로 **FAIL**이다.
동시 cut별 방문 수는 다르며 전체 timeline 평균이나 단회 개선율을 장기 응답 보장으로 쓰지 않는다.
선택된 요청에 peer 원본/현재성 조회·색인 읽기·retention 점유와 미귀속 대기가 남는다.
관련 플랫폼·정확성·수명 직접 회귀와 [독립 검토](release-artifacts/v4.5.0/110-independent-review.json)의 한정 채택만 유지한다.
**900초 진입 부적격·45/120분 미실행·메모리P0·출시 보류**다.

[109 timeline 인증 순회·실제 Catalog holder 보완](release-artifacts/v4.5.0/109-validation.json)은
구조화 검색의 같은 Catalog mutex 점유를 확인하고, 행별 루트 재탐색을 기존 인증 순차 읽기로 대체했다.
고정 원본의 직접 timeline 비용과 관련 macOS/비특권 Linux 회귀는 통과했으나,
동일 HTTP는12응답200·쓰기6건·새 색인 게시·명시 Finish에도 p95 3034.95ms로 **FAIL**이다.
**900초 진입 부적격·45/120분 미실행·메모리P0·출시 보류**를 유지한다.
선택된 요청의 timeline·색인 목록/상태·peer source 읽기 점유와 미귀속 대기가 남는다.
[독립 판단](release-artifacts/v4.5.0/109-independent-review.json)은 한정 변경의 안전성과 응답 목표 미충족을 구분한다.

[108 retention snapshot 잠금 점유 보완](release-artifacts/v4.5.0/108-validation.json)의
직접 개선과 당시 HTTP p95 3543.31ms FAIL은 유지한다. helper·부모·사전 계획에 `removed>0` 필수 조건이
없으므로 당시 삭제0은 이 HTTP 재현의 관측 한계이며 추가 FAIL 사유가 아니라는 현재 해석을 정정한다.
과거 판단 원문은 그대로 보존하며97~99 및 장시간 순환 삭제 gate는 변경하지 않는다.
[107 Journal 잠금 분리](release-artifacts/v4.5.0/107-validation.json)의 한정 PASS와 당시 HTTP FAIL은 그대로 유지한다.

[106 공유 Catalog 읽기 경계 보완](release-artifacts/v4.5.0/106-validation.json)은 색인 수집의
중복 metadata 조회를 줄이고 source cold 획득을 잠금 밖으로 분리하되 현재 원문·권한·소유 검증을 유지했다.
직접53/parallel·cycle/background와 관련 macOS/비특권 Linux 회귀는 통과했으나,
수정후900초1회는 마지막 본 진행737.071초 뒤 장면 검색 header timeout으로 **FAIL**이다.
성공196건의 부분p95는3577.120ms이며 최종 지연 gate는 미실행이다. 선택74의 완전한 holder 기록은
실패99/100의 상대 작업까지 설명하지 않는다. 직접 background 색인 게시 대기도 증가해 전체 비용 개선으로 확대하지 않는다.
[독립 판단](release-artifacts/v4.5.0/106-independent-review.json)에 따라 **45분 미실행·메모리P0·최종120분·출시 보류**를 유지한다.

[105 장면 요청의 중복 원본 획득 제거](release-artifacts/v4.5.0/105-validation.json)는
V2 준비를 단일 hold로 연결하고 기존 현재 원본·binding·최종 seek 검증을 유지했다.
직접 네 조건의 장면 결과는 같고 Catalog 획득은 요청당420→240회로 줄었으나,
수정후900초1회는 마지막 본 표본646.436초 뒤 장면 검색 timeout으로 **FAIL**이다.
성공172건의 부분p95는2900.646ms이며, 요청69의 완전한 보유 기록은 실패87/88의
상대 작업을 복원하지 않는다. **45분 미실행·메모리P0·최종120분·출시 보류**를 유지한다.
직접 변경과 혼합 결과를 분리한 [독립 판단](release-artifacts/v4.5.0/105-independent-review.json)을 따른다.

[104 실제 느린 요청 선택·V2 반복 파싱 보완](release-artifacts/v4.5.0/104-validation.json)은
103의77/78/79 보유 원문을 분석하고, 요청 번호 대신 첫2초 이상 완료 요청의 유한 구간을 보존한다.
같은 원문을 두 번 파싱·정규 직렬화하던 V2 경로를 통합해 같은 보존 metadata의 직접 조회는
158.566→104.227ms로 감소했다. 결과hash·예약·cache와 원본 검증은 같고 macOS/비특권 Linux
직접 회귀는 통과했다. 그러나 수정후900초1회는 마지막 본 진행646.604초 뒤 검색 timeout으로
**FAIL**이다. 성공172건의 부분p95 3816.941ms,늦은서버503 두 건은 별도 실패이며 최종gate는 미실행이다.
느린200 요청53의1,712 holder는 완전하지만 실패87/88의 상대 작업까지 관측한 것은 아니다.
원인진단1회의 FD collector FAIL도 유지한다. **45분0회, Catalog 경합·메모리P0·최종120분·출시 보류**다.
추가 혼합 재실행은 하지 않았다. [103의 직접 개선과 두 혼합 FAIL](release-artifacts/v4.5.0/103-validation.json)은
당시 source와 범위에서 그대로 유지한다.

[102 FD 수명 관측·규모 검증](release-artifacts/v4.5.0/102-validation.json)은 완전한 순차 FD 조회와
실패 진단을 구분하고, 남은 최종 규모 조건8개를 각각1회 통과했다. 제품은101 후보와 동일하다.
후속45분1회는 장면 검색 헤더 timeout5002ms·5012ms로 FAIL이며 마지막 본 표본은602.089초다.
성공 배열160건의 부분p95 3126.687ms도2000ms를 넘었다. 수집121개는 완전하고 공간 초과는
관측되지 않았지만, 명시 비활성화·닫힌 journal·최종 지연 gate는 미실행이다.
**45분 지연·진행, 최종120분, 메모리 P0와 출시 보류를 유지한다.** 자동 재실행은 하지 않았다.

[101 Catalog 경합 보완](release-artifacts/v4.5.0/101-validation.json)의 용도별 retention 조회,
현재 원문 검증과16MiB cache·잠금 밖 파싱, 당시 순환 규모 배경 병행 직접 근거는 유지한다.
101의 FD 수집 실패와 당시 미보존 정보는102의 새 결과로 소급 변경하지 않는다.

[100 continuous-r98 누적 실행](release-artifacts/v4.5.0/100-validation.json)은 고정 후보로
45분을 1회 시작했으나 장면 검색의 5초 응답 헤더 timeout(5004ms, 동시 요청5009ms)으로 FAIL이다.
마지막 확인 본 관측은106.994초, 채널별 확정53·삭제0, A2건이다. 원래 성공 배열28건의
부분 p95는4467.839ms이며 최종 지연 gate·명시적 비활성화·닫힌 journal 검사는 미실행이다.
서버 내부 후속503과 클라이언트 timeout을 구분한다. Catalog 잠금 대기가 관측됐으나
경합 상대와 근본 원인은 미확정이다. finally 정상 종료·수집 완전성과 부분 공간 표본은
45분 순환·지연·공간 PASS를 대신하지 않는다. 제품 수정·재실행 없이 실패 자료를 보존한다.
**장면 검색 응답 지연, 메모리 P0와 출시 보류를 유지하며 최종120분 진입은 보류한다.**

[99 기동·generation 순환 준비](release-artifacts/v4.5.0/99-validation.json)의 완료는 유지한다.
빈-root 기동과 별도 source-bound generation의 확정·삭제·증거 보존·독립 복구·해당 규모 공간,
macOS/비특권 Linux 직접 근거는 각 실행 범위에서 유효하다. 97 보호·거부·같은 세션 회복,
98 profile 산정·입력 범위, 95/96의 격리·공간 보완과 과거 FAIL도 유지한다.
99의 사전 순환 진행량이나 짧은 지연을100의 실제 연속 실행에 더하지 않는다.

[96 공간 비용·판정 입력 보완](release-artifacts/v4.5.0/96-validation.json)은 같은 이력의
작은 값을 검증된 node 안에 보관해 익명 scratch 표현 비용을 줄였고, 원래 admission과
448MiB·copy·로그·RAM 한도를 유지했다. 실패 판정의 동일 피연산자 보존과 macOS/비특권
Linux 직접 회귀·독립 검토·결속은 통과했다. 누적 검증 1회는 약31분에 9101의
`storageBlocked=true`로 FAIL이다. 인접 제품 trace는 보호 자료가 있는 상태의 예상 쓰기 포함
채널 quota 초과31,028B를 기록하며 물리 공간 부족·workspace 상한과 구분한다.
부분 검색 p95 2364.045ms도 기준2000ms를 넘었다. 전체45분·후속 검사는 미충족이며
새120분은 실행하지 않았다. quota 보호 전이·검색 지연·메모리 P0와 출시 보류를 유지한다.
[95 격리·retention 검증](release-artifacts/v4.5.0/95-validation.json)의 초기화 전 격리와
직접 수정은 유지한다. 95 workspace FAIL 순간의 익명 bytes/owner 구성은 미보존이며
이번 결과로 복원하지 않는다. 시험91/93만 증거에 따라 제거한 사실, 사고 전 원문 부재에 따른
완전 원상복구 미확정, 비공개 사후 백업 보존과 과거 FAIL은 그대로 유지한다.


검색 중심 범위와 완료된 A 기록 검토·서버 자료 안내는
[설계52절](superpowers/specs/2026-10-05-v450-va-review-design.md#52-검색-마감-범위와-질의-입력)을 유지한다.
52·53 검색 마감, 54 실행 제한, 56 독립 검토·결속, 59/Linux 변경분, 61 정식 acceptance,
63 보완 UI와 72~74 후보 검증은 각 실제 source·환경·검사 범위에서 충족했다.
근거 대응과 기술적 권고는 [릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계),
최초 FAIL·독립 판단·종료 상세는 [보존 이력](history/README.md#v450-후보-검증과-종료-기록)에서 조회한다.
같은 기능을 다시 개발하거나 최신 HEAD의 일괄 실행으로 재표시하지 않는다.

기존 기능·수명·수집 검증과 종료 기록 정리는 당시 소스·환경에서 완료된 사실로 유지한다.
2026-10-10 사용자 요구로 **메모리 증가 원인·상주 수명·상한 검증을 출시 전 P0**로 추가했다.
76의 통제 순환에서는 활성 미디어 0개에서도 과거 identity·order·retired/source가 누적됐다.
76의 검증 사본 해제와 77의 미채택 실험/실패는 각각 원본에 유지한다.
78의 익명 scratch·고정 슬롯·명시적 마감과 historical identity 제품 연결은 유지한다.
79는 Journal order/archive, Catalog accepted/order/retired/source의 정상 generation 조회를
디스크 경계에 연결하고 shard/snapshot/active 입력 및 checkpoint 출력을 스트리밍으로 바꾼다.
80은 checkpoint의 count/spool 중복 export와 반복 적용 이력 조회를 합치고, 구형 full snapshot의
완료 5행 join 및 완료 job summary·ID 목록을 익명 scratch/cold 조회로 연결했다.
같은 2048 순환 fixture에서 checkpoint 비용은 감소했으나, 기존 이력 저장소에 10,000개
관측을 추가하는 녹화·검색 병행 검증은 before/after 모두 90초 deadline으로 종료됐다.
before는 관측 준비 중 종료됐고 after도 최종 checkpoint/검색 지연 결과가 없어, 같은 동시 구간의 비교는 성립하지 않았다.
81의 단계별 관측·한정 최적화와 p95 FAIL은 [당시 원본](release-artifacts/v4.5.0/81-validation.json)에 유지한다.
82는 고정 cut K의 private view를 준비하고 검증·정렬·직렬화를 공유 쓰기 잠금 밖으로 분리했다.
준비 중 내구 append를 최종 F의 active suffix로 보존하며, 결정적 latch·중단/재Open과 실제
90초 병행 기준을 통과했다. [82 검증](release-artifacts/v4.5.0/82-validation.json)에 최종 소스,
실패→보완, 원출력과 독립 판단을 연결한다. 이 결과는 전체 메모리 P0 완료가 아니다.
83은 generation의 보존 observation/reference/event/accepted와 축약 불가능 legacy 행을
원본에 결박된 cold 조회로 연결하고, 검색 모델의 최종 shared owner까지 논리 byte 예약을 유지한다.
고정 자료량의 B32 요청/취소/만료와 C8 실제 증거/A 보존을 분리해 실행했으며,
queued A 취소 후 남던 confirmed 입력 사본을 해제했다. [83 한정 근거](release-artifacts/v4.5.0/83-validation.json)에
실제 변경·측정·실패와 독립 판단을 둔다. 현재 검색 모델 예약은 전체 RAM admission이 아니다.
84의 합산 owner·D/병행 PASS와 C14 이후 draft quota FAIL은 [당시 원본](release-artifacts/v4.5.0/84-validation.json)에 유지한다.
[85 부분 보완](release-artifacts/v4.5.0/85-validation.json)은 구조별 parser 작업 예약·배열 view와
metadata/반환/FD 소유를 연결했다. 300,000개 overlap의 두 유효 legacy 형태는 기존 과도한 예약
거부를 해소했으며, B1024·실제 draft 만료 후 C16·D·90초 병행 기준을 통과했다.
[86 검증](release-artifacts/v4.5.0/86-validation.json)은 큰 설명문의 원본 보존과 내부 전체 문자열
반환을 분리하고, 실제 Open·복구·조회·checkpoint 소비자를 같은 owner의 유한 chunk reader로
연결했다. 16MiB 필드를 8MiB 주입 예산에서 검증했으며, 700MiB는 여전히 정적 계약 사례다.
실제 HTTP의 5초 per-send timeout과 전체 응답시간을 구분해 timeout·worker 종료·예약 반환을
확인했다. 85의 12초 관측 FAIL은 유지한다. 최종 source의 독립 판단 뒤 proof 문맥과 candidate,
producer/readback·inventory·coverage를 정합화했다. B1024·실제 TTL C16은 유효 범위에서 재사용하고
D·macOS/Linux 병행 검사는 새 최종 소스로 확인했다. 초기 8,192/33,920바이트의 미분류 관측을
완전 귀속이나 0바이트로 바꾸지 않는다. 이번 세 직접 차단 이후의 잔여는 수정 후보의 최종 혼합
검증이며, 전체 메모리 P0와 출시 보류는 유지한다. 86에서는 새 120분을 실행하지 않았다.
[87 준비 관측](release-artifacts/v4.5.0/87-validation.json)의 자원 연결과 두 준비 FAIL은 유지한다.
87 장면 검색의 내부 지연 원인은 당시 원출력만으로 소급 확정하지 않는다.
[88 원인 분리·준비 검증](release-artifacts/v4.5.0/88-validation.json)은 새 제한 계측에서
현재 원본 검증의 반복 cold 조회와 Catalog 잠금 경합을 확인했다. 보존 후보를 버리는 두 번째
전체 retention 조회를 예약 조회로 한정하고, 같은 잠금 안의 검증된 행을 재사용하며 파일 재검증과
binding 조회를 같은 cut에서 수행한다. 원본·권한·정확한 seek와 기존 상한은 유지한다.
원래 30초 준비의 장면/구조화 검색·색인 갱신·증거·A·후속 수명·정상 종료를 확인했다.
중간 실패와 structured 503의 미확정 원인은 별도로 보존하며, 재활성화 요청을 본 구간 p95에
합치지 않는다. 86 C1/C2/C3·85 B1024/TTL C16·기존 D와 메모리 소유/상한 근거는 유효 범위에서
유지한다. 88에서는 120분을 실행하지 않았으며 준비 PASS를 장기 자원 안정성으로 확대하지 않는다.
[89 최종 혼합 시도](release-artifacts/v4.5.0/89-validation.json)는 고정 후보에서 1회 실행했으나,
본 구간 두 번째 A 기회의 구조화 검색이 `503 recording-search-unavailable`을 반환해 중단됐다.
내부 원인은 미확정이며 87/88의 과거 실패와 동일 원인으로 단정하지 않는다. 정상 검색·녹화와
마지막 소유 해제의 부분 근거는 보존했지만, 필수7200초와 후속 수명/복구는 미충족이다.
89 실행 후 제품 변경·자동 재시도·위험 수용은 하지 않았다.
[90 제한 수정·단기 통합](release-artifacts/v4.5.0/90-validation.json)은 새 결정적 반례로
무관 채널 변경의 과도한 검색 무효화를 확인해 채널 범위의 유한 변경 기록으로 보완했다.
관련 변경·권한·원본 재검증은 유지하고, terminal503의 제한 실패 요약을 연결했다.
macOS/Linux 직접 회귀 후 고정 소스의600초를1회 실행해 A10건은 모두 새 선택·패키지·결과로
완료했지만, 기존 성공검색p95가2482.999ms로2000ms를 넘어 **FAIL**이었다. 최대2933.661ms는
5000ms 이내였으며 수집·finally 정상 종료는 확인했다. 89 내부 원인을 소급 확정하지 않는다.
[91 요청 비용·같은 cut 직접 보완](release-artifacts/v4.5.0/91-validation.json)은 현재 원본 검증의
중복 작업을 줄이고 macOS/Linux 직접 회귀·독립 검토를 통과했다. 다만 새600초1회의 성공검색158건
p95는2187.934ms로2000ms를 넘어 **FAIL**이다. A10건과 요청요약80건 수집·finally 정상 종료는
확인했으나 최종 coverage·명시 비활성화·닫힌 journal 검사는 미실행이다. 후반 현재 원본 적격성
검사와 Catalog 잠금 대기가 남았으며, 개별 대기 상대 작업의 귀속은 미확정이다. 직접 보완을
전체 통합 PASS로 확대하지 않는다. 최종120분 재개 준비는 미충족이며 메모리 P0·출시 보류는 유지한다.
91 종료 시점에는 추가 실행·위험 수용을 하지 않았다.
[92 Catalog 경합 작업·retention 순회 보완](release-artifacts/v4.5.0/92-validation.json)은
선택된 보유 구간과 고정 활성량 비교로 반복 인덱스 읽기를 확인하고, 기존 검증 cursor를 재사용했다.
macOS/Linux 직접 회귀·독립 검토 뒤 고정 후보의 최종600초1회는 본600.181초, 성공검색159건
p95 1971.303ms/최대2738.589ms, A10건·명시 비활성화·닫힌 journal·정상 종료로 통과했다.
앞선 진단600초의 지연 FAIL은 보존한다. 한 번의 통과와 작은 p95 여유를 장기 보장으로 확대하지
않으며 기존 메모리 구현 근거와 별개로 최종120분·P0 판정·출시 보류는 남는다.
[93 최종 혼합 시도](release-artifacts/v4.5.0/93-validation.json)는 같은 제품/실행기로 1회 수행했으나
마지막 본 관측 기록2132.012초 이후 `LP26-O05 active 9101` 조건이 실패해 중단됐다. 상태 응답은
HTTP200이지만 본문이 보존되지 않아 enabled/active/storageBlocked 등을 결합한 조건의 어느
항목이 어긋났는지와 내부 원인은 미확정이다. 부분 성공검색556건의 p95 2242.620ms도 기존
2000ms를 넘지만 최종 지연 gate는 미실행이다. 정상 종료·수집·owner 반환은 확인했고,
취소·권한 회수·복구·재시작·재활성화는 미실행이다. 기존92 완료와 메모리 개선은 유지하되
필수 장시간/후속 검증 미충족으로 P0와 출시 보류를 유지한다. 새 누수나 과거 실패 원인으로
소급 확정하지 않으며 추가 실행·위험 수용은 하지 않았다.
소유자는 미해결 메모리 증가를 운영 제한으로 수용하지 않았다. 사용자 위험 수용과 최종 출시
채택은 **not-granted / not-performed**이며 공개 절차는 보류한다. 75의 과거 판단은 소급 수정하지 않는다.

아래 표는 당시 메모리 중심 개발·출시 순서다. 현행 실행·성능 선행 과제와 우선순위는 이 절 상단 표가 기준이다.

| 당시 순서·중요도 | 당시 남은 개발·결정·절차 | 당시 완료 조건 |
| --- | --- | --- |
| 1 · P0 | 순환 운영의 메모리 증가 해결 | 활성 자료와 동시 부하를 고정하고 주요 소유자를 계측. 불필요한 잔존 제거 및 필요한 상주 자료의 수명·byte 상한 구현, 같은 조건 전후 비교·직접 회귀·독립 검토 후 혼합120분 검증 |
| 2 · P0 | 수정 후보의 최종 출시 채택 결정 | 메모리 P0의 실제 충족과 영향 검증을 확인한 소유자의 명시 결정. 과거 제한 수용이나 기술 권고로 대체하지 않음 |
| 3 · P0 | PR·required CI·main 병합 | 각각 별도 실행 승인. 보존과 종료 기록 삭제 커밋을 squash하지 않고 최종 대상에 포함 |
| 4 · P0 | 최종 main의 서명 태그·source-only Release·Latest/URL 확인 | 릴리즈 정책의 서명·원격 대상·외부 확인과 별도 승인 |
| 5 · 공개 후 | 승인된 개발 브랜치 정리 | 공개·병합·보존 확인 후 별도 승인 |

ClaimSpec 자동 해석·C 영상 사실/시퀀스 검토는 **버전 미배정·미완료**다.
38·43·45·49의 품질 미충족, 47의 표현 실익 미확인·미채택과 50·51의 제한 진단은 유지하며,
모델 신규 Submit409와 과거 조회 계약을 바꾸지 않는다. [재편입 조건](v410-v49-recording-search-roadmap.md#버전-미배정-모델-기능과-재편입-조건)을 따른다.
v4.6~v4.9의 합의된 요구·순서는 [로드맵](v410-v49-recording-search-roadmap.md#기존-요구의-배치-대조)에 둔다.
추가 모델 실험·장시간·공개 절차는 자동 시작하지 않는다.

## 별도 승인 릴리즈

v4.1.1 당시 C1 소스·구조 정합, C2 독립 검토와 C3 승인 원장 적용·coverage/readiness는 완료된 과거 범위다.
마감된 상세 실행·검토 기록은 [Git 이력](history/README.md)에 연결하며 진행 일지를 여기 누적하지 않는다.
실제 UI·30분·필요한 120분의 실행 범위와 기존 증거 유효성은 누적 제품 변경 영향을 기준으로
[릴리즈 정책](release-policy.md#출시-전-검증-판정)에 따라 판정한다. 문서·후보 준비로 면제하거나
새 PASS로 간주하지 않는다. PR·CI·main 병합·서명 태그·공개는 후속 4단계의 별도 승인 범위다.

구조 분류와 저장 값·수명 경계의 제한 수정은 현행
[소유 graph](../test/fixtures/v390_structure_stabilization_current_graph.json)에 반영했다.
소유 분류는 모든 의존 관계를 허용하는 것이 아니다.
SegmentWriter는 기존 packet 계약 진입점을 사용하며 `media_types.h`의 전이 의존은 남는다.
runtime composition의 cutover 제한값 생성은 승인된 정확한 파일 연결로 제한한다.
현행 graph 소비자는 실제 소스·CMake·파일별 정책을 대조하고, 과거 completion snapshot은 보존한다.

## 알려진 제한과 별도 결정 후보

### 기능 후보의 범위 결정

후보의 발견과 구현 승인은 다르다. 다음 상태는 작업 분류이며 승인 기록이나 실행 결과가 아니다.
실제 구현 권한은 사용자의 명시 지시에서 확인하고, 후보를 승인된 작업에 자동 추가하지 않는다.
상세 안전 기준은 [AGENTS](../AGENTS.md#2-범위와-승인), 검사는
`./server.sh verify-feature-scope-gate`와 [검증 안내](stream-verification.md)를 따른다.

| 상태 | 구현 권한 |
| --- | --- |
| candidate-only | 없음 |
| approved-next-roadmap | 승인된 범위만 |
| deferred-non-scope | 없음 |

승격 검토에서는 아래 항목을 빠뜨리지 않는다. 이 표의 존재만으로 승인을 받았다고 판단하지 않는다.

| 검토 항목 | 조건 |
| --- | --- |
| owner approval | 사용자 명시 승인 |
| target version | 승인 대상 버전 |
| contract impact | 아래 보호 계약에 대한 영향 |
| non-scope | 제외 범위 |
| verification | 정상·오류·경계 검증 |

보호 계약: WebRTC DataChannel, Event POST, SSE/WS metadata, Auth/Role/Scope와
인증·세션, RTSP/WebRTC media path. 계약 변경은 별도 승인된 호환·복구 방안 없이
일반 기능 후보로 승격하지 않는다. 현재 후보와 제한은 아래 표에 두고 완료 이력을 누적하지 않는다.

| 항목 | 현재 경계와 후속 결정 |
| --- | --- |
| 녹화·검색 | 녹화 기반과 구조화 검색을 제공한다. v4.3.0 개발에서는 로컬 SigLIP2 대표 프레임 및 원본 픽셀 대조를 거친 이벤트 snapshot 검색을 연결했다. focused 실제 UI·제품 독립 검토를 마쳤다. 공통 안정화·30분·120분·기존 실제 UI 424건을 통과했다. v4.3.0의 해당 결과는 실제 모델의 지속 혼합 부하와 신규 UI의 미실행 경계까지 검증한 것은 아니다. v4.4.0의 수정 후 혼합30/120분·UI 보완 범위는 [릴리즈 노트](release-notes-v4.4.0.md)를 따른다. 기존 이벤트/관측/영상 유사 결과의 의미를 구분한다. |
| 녹화 자원 수명 | 순환삭제 후에도 catalog/identity의 이력 크기가 증가할 수 있다. v4.4.0의120분 혼합 관측은 정해진 자원 상한 이내였으나 RSS 증가가 남아 있으며 무기한 운용·누수 없음의 보장이 아니다. 메모리 소유·상주 수명·상한은 이번 v4.5.0 출시 전 P0이며 위 완료 조건으로 검증한다. |
| 시간과 재생 | 원본·미디어 위치와 UTC 품질은 별개다. 불명·모호·삭제 상태를 정상 단일 결과로 만들지 않으며 모든 카메라의 촬영 시각 동기화나 자동 후속 세그먼트 재생을 보장하지 않는다. |
| 운영 기능 승격 | `action-execution`, `persistent-credential-store`, `production-restore`, `external-vlm-provider-call`, `model-backed-reid-session`은 로컬 정책의 보류·실험 경계를 유지한다. 상태/결정 조회나 fixture 성공을 실제 실행 기능으로 승격하지 않는다. |
| 제품화 후보 | Incident OS primary nav 승격, Evidence default-on, 로컬 Action Execution, 영구 credential store, tracker 기본 선택은 버전·범위 재승인 전 미배정 후보다. 불변 증거 기반 VA Review는 v4.5.0 부분 구현 상태이며, 완료된 A 경로와 미완료 모델 기능·릴리즈 조건은 위 잔여 항목을 따른다. 외부 공급자는 제외됐다. 과거의 “v4.1.0에서 구현” 문구는 현행 일정이 아니다. |
| 추적·Re-ID 연구 | 연구 또는 opt-in 경계를 유지한다. BoT-SORT/DeepSORT·OC-SORT의 연구 자료를 현재 지원 tracker나 기본 선택으로 간주하지 않는다. |
| 검증 범위 | 외부 서비스·실기기 검증은 사용자 제외이며 PASS가 아니다. 로컬·한정 시간의 결과를 다른 장비나 무기한 운용의 보장으로 확대하지 않는다. |
| 표시 언어 | 영문 운영 사용자 목록의 숫자 채널 권한 보조 문구에 한글이 남을 수 있다. 권한 결함과는 구분하며 수정 일정은 미정이다. |
| 참고 자료 | 외부 저장소는 원본 용도로 유지하며 MediaServer에 종속시키지 않는다. 라이선스 미확인 자료와 특허 위험 접근은 구현 참고에서 제외한다. 세부 기준은 로드맵의 참고·조사 경계를 따른다. |
| 의존성 스냅샷 | `DEPENDENCY_SNAPSHOT.md`의 `generatedAt: stable`·plugin 조회 timeout은 당시 수집 상태다. 현행 설치 실패나 라이선스 문제의 증거가 아니다. 최종 문서 정합에서 시점·수집 범위를 attribution과 구분하며 새로운 의존성 조사로 확대하지 않는다. |

### 녹화 누적 이력의 메모리 운영 한계

장기 운용 한계는 남아 있다. v4.3.0에서는 사전에 정한 단기 규모에서 이력 중복·검색 수명과
실제 모델/녹화 혼합 예산을 검증했다([개발 기록](history/README.md#v430-개발과-로컬-검증)).
무제한 이력이나 일반 운영 장비의 장시간 안정성 보장은 아니다. 현재 generation 경로의 Catalog/Journal은 mutation identity·order를 중복·충돌·예약 재사용 방지에,
retired receipt·source 요약을 미디어 삭제 후의 참조·삭제·조회 판단에 사용한다.
이 이력은 미디어 삭제·녹화 off·checkpoint로 함께 지워지지 않으므로 파일 quota/age는 이력 RAM 상한이 아니다.

기존 일반 acceptance·UI432·녹화 단기 통합·녹화120분의 기능·저장·재기동·cleanup PASS는
각 실행의 소스·환경 범위에서 유지한다([검증과 보존 위치](release-notes-v4.1.1.md#검증과-공개-상태)).
정상 off 후 footprint·heap 감소와 빈 allocator 영역 관측으로 높은 RSS 전부를 미해제 객체량으로 보는
해석은 해소했지만, 지원 이력 규모·RAM 예산·장기 관리 범위와 off 후 live 할당의 세부 귀속은 일부 미확정이다.
추가 스택 진단은 16MiB 출력 수집 한도로 중단됐다. 제품 OOM·녹화 assertion 실패가 아니며,
부분 스택은 하한이다. 미수집 부분과 해당 진단의 off 관측을 추정하지 않는다.
근거는 원본 보존 `bf81919f0ac3bc1b9726ce22f01f2aa1d4933149`와 대조·정리 `c4995e0ee2c912c3bf15923f369cc282b0a5fcfb`의
[RSS 보완 판단](https://github.com/dhseo90/MediaServer/blob/c4995e0ee2c912c3bf15923f369cc282b0a5fcfb/docs/release-artifacts/v4.1.1/recording-rss-followup-20261002/review.md)과 연결된 원자료에 둔다.

v4.2.0의 후속 기능 검증과 자원 검토도 이 제한을 해소하지 않았습니다([최신 검증 범위](release-notes-v4.2.0.md#검증과-공개-상태)).

v4.3.0 선행 개발에서는 벡터 검색 확장에 앞서 누적 이력 RAM과 검색 동시 부하의
유한한 지원 범위·예산·수명을 다뤘다. 당시 범위는 [v4.3.0 개발 계약](superpowers/specs/2026-10-04-v430-visual-vector-search-design.md),
현재 후보의 적용 범위와 미승인 운영 결정은 [v4.5.0 릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계)를 따른다.
이 검증들이 누적 이력의 무기한 상한·압축을 구현한 것은 아니다. 과거 추가 스택 진단은
종료 상태를 유지하며 새 장기 운영 범위나 실험을 자동 승인하지 않는다.
2채널·120분 관측을 지원 상한으로 바꾸거나 관측 메모리 값을 새 합격선으로 삼지 않는다.

운영·계약의 상세 기준은 [문서 색인](README.md), [UI 가이드](ui-guide.md),
[설정 참조](config-reference.md), [검증 정책](stream-verification.md),
[버전 정책](versioning-policy.md)을 따른다. 미래 검색의 상세 요구는 여기 복제하지 않는다.
