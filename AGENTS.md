# AGENTS.md

모든 버전에 [공통 개발 방법론](docs/development-methodology.md)을 적용한다. 사용자의 현재 지시와 실행 환경의 상위 규칙을 따른다.
같은 기준에서 확인한 근거를 재사용하고 변경된 입력과 새 의존성을 확인한다. 작업을 시작하거나 이어받을 때 [현재 상태](docs/current-status.md)를 먼저 읽고 실제 Git 상태와 대조한다. 작업 ID·승인 범위·남은 예산의 상세와 과거 기록은 [Backlog](docs/development-backlog.md)에서 필요한 절만 찾는다. 필요한 제품 계약은 [문서 색인](docs/README.md)에서 선택한다.

## 1. 개발 작업의 완료와 원격 반영

승인 기능마다 통합 보정·사전검증·독립 검토·일반 commit·즉시 push·실제 원격 SHA/Tree 확인과 필수 실행 증거 연결을 마친다. 일반 revert도 게시한다. [임시 브랜치 정리](docs/development-methodology.md#임시-브랜치-정리)를 필수 마감에 포함한다. 사용자 변경을 임의 stash/reset/clean하지 않는다.

## 2. 범위와 승인

공통 방법론의 권한·중단 경계와 [개발 단위 착수와 재개](docs/development-guide.md#개발-단위-착수와-재개)를 따른다. 일반 장애는 진단부터 복구까지 자율 처리한다. 승인 없는 PR·main 병합·버전 마감·발행을 금지한다.

### 설계 의제와 사용자 결정

GPT는 주요 제품 방향, 요구사항, 아키텍처, UI/UX를 설계할 때 관련 소스·문서·기존 결정을 먼저 확인한다. 확인한 사실과 확정된 선택을 바탕으로 사용자가 결정해야 할 사항을 설계 확정 전에 질문한다. 일반 구현과 보정은 자율 수행한다.

## 3. 제품 불변 계약

요청 없이 다음 계약을 바꾸지 않는다.

- WebRTC DataChannel, SSE/WS metadata, Event POST payload, Intrusion/LineCrossing event type,
  Scenario 판단, Rule/Profile 저장 payload와 `vaRule=<id>` 호출 정책.
- RTSP/WebRTC 경로와 source worker 수명, SourceRegistry/PublishedView API,
  shared stream·media pipeline blocking 정책.
- 녹화 시간·ID·순서·파일 대응·저장 형식, 원자 확정·복구, 순환 보존·pin/hold·재생 보호·삭제 안전성.
- Auth/Role/Scope와 viewer 정보 비노출. client/viewer에 source/Developer URL, raw JSON,
  debugCounters/BBox 진단, rule/profile editor 또는 인증·세션 자료를 노출하지 않는다.

인증 기본은 `auto`이며 `off`는 명시 개발/검증용이다. 계정/관리자 hash가 없으면
`/setup`이고 기본 비밀번호·passwordless login은 없다. 비밀번호는 libsodium
`crypto_pwhash_str` 또는 동급 비가역 hash로 저장한다. 원문·단순 SHA·복호화 가능한 저장과
passwordHash/passwordHistory/tokenHash/invite tokenHash의 UI/API 노출을 금지한다.
마지막 admin 비활성화와 승인 전 client self-signup의 user/session/view scope 생성을 막는다.

Ops primary nav는 Home/Live/Recordings/Search/Dashboard/Channels/Rules/Users/Client Preview이며 `/ops/events`는
직접 진단 route 또는 Dashboard 내부 섹션이다. Client nav는 Live/Dashboard이고 viewer에게
Ops/Lab nav를 숨긴다. admin에는 Client Preview as admin을 표시한다.
관제실형 공통 디자인·light/dark·Rule/Profile 저장 흐름을 유지하고 개발 editor를 제품 UI에 넣지 않는다.
개발/검증 경계는 `/lab/analysis/*`, `/lab/runtime/status`, `/ws/va-metadata`다.

## 4. 구현과 원인 분석

메인은 설계·독립 기대값·영향 회귀·실제 diff와 증거·최종 판정을 책임진다. 정상·오류·경계와 기존 데이터/소비자를 함께 본다. 위치·발생 조건·영향을 근거로 리뷰한다.

### 3.1.1 TDD의 예상된 RED와 실제 실패 구분

예상 RED는 실행 전 명령·기대 assertion·미구현 이유로 특정한다. 최초 실패의 기대/관측·exit를 보존한다. 공식 검증은 [전체 수집과 재검증](docs/development-methodology.md#공식-인수의-전체-수집과-재검증)에 따라 독립 검사를 계속한다. 원인과 수정 범위가 확인된 경우 같은 단계에서 관련 수정과 재검증을 묶는다. timeout 확대, 필수 검사 제거, 실패 전파·Oracle 완화로 통과시키지 않는다.

## 5. 검증과 완료

중간 단계와 후보 동결의 검증을 구분한다. 중간 단계는 [변경 등급별 검사](docs/development-methodology.md#중간-단계와-후보-동결)와 단위당 독립 검토 한 번을 적용하고, 승인 JSON은 후보 동결 때 한 번만 게시한다. 릴리즈 전 전수 검증과 아래 공식 인수 기준은 줄이지 않는다.

기능 단위에서 요구와 기대값을 확정하고 기존 검사와 변경 영향을 찾는다. 제품 변경과 필요한 검증 구현을 함께 마친다. 정상·오류·경계가 검출되는지, 승인 범위에서 실제 동작과 원본 생산부터 기존 판독까지 연결되는지 확인한다. 영향 회귀·구현 미참여 검토·일반 commit·push·원격 확인이 남으면 완료로 표기하지 않는다. 최종 후보가 필요한 공식·장시간 검사는 이 단계에 실행 경로·관측 책임·실패 처리까지 준비하고 승인된 실행만 남긴다. 다음 버전은 기존 자산과 적용 가능한 독립 판정을 이어서 사용한다.

[기능별 테스트 정의](docs/project-feature-test-inventory.md)에 기능 ID, route/control/action, 독립 기대값과 영향 영역을 실행 전에 등록한다. 누락 시 해당 증거의 무효 범위를 판단하고 필요한 검사만 다시 한다. 주석·fixture 결속을 편집 전에 확인하고 [개발 가이드](docs/development-guide.md)의 변경 코드 선택 검사와 CI 전체 검사를 유지한다. 문서 변경은 diff와 영향받는 링크·이미지·metadata·문서 소비자를 확인한다.

L0 정적·영향 분석, L1 오프라인·컴파일·집중 계약, L2 승인된 실제 제품 진단·집중 회귀, L3 공식 인수의 실행 권한을 구분한다. 결과의 네 영역은 안정화·30분·120분·실제 UI다. 공식 Runtime·verify-predev·장시간·실제 UI 풀테스트에는 명시 승인이 필요하다. 릴리즈에는 30분과 실제 UI의 적격 증거가 필요하며 미충족 상태의 강행은 이를 알고 내린 최신 사용자 결정이 있어야 한다. 120분은 필요성과 승인을 별도 판정한다. [기능 통합 CI 정책](docs/release-policy.md#기능-통합-ci와-원격-게시)에 따라 문서·주석·Skill·일반 설정은 로컬 검사, 중간 구현과 일반 수정은 지정 경계로 이연한다. 주요 기능·공통 SDK·ABI·아키텍처·보호 계약은 영향받은 통합 지점에서 한 번, workflow·gate 변경은 해당 경로의 집중 CI를 사용한다. PR·main·Release의 필수 검사는 정확한 SHA·Tree에 결속한다. [검증 정책](docs/stream-verification.md)과 [실제 UI Policy v4](docs/manual-ui-fulltest.md)를 따른다.

제품·도구·입력·환경·판정 조건의 변경과 관련 소비자에 따라 증거 승계 범위를 판단한다. fixture·정적 검사·스크린샷은 실제 동작을 증명하지 않는다. 미실행·제외·실패·cleanup 미확인을 PASS로 쓰지 않는다. 공식 실행은 승인된 원격 SHA와 검사 Tree에 결속한다.

## 6. 기록 수명과 정리

현재 정의는 Inventory와 fixture, 실제 결과는 버전/run별 한 곳에 둔다. 공개 상태에는 정제한 결론과 근거 참조만 남기고, 비공개 원본 접근·바이트 복원 가능성을 구분한다. 최초 실패·미실행·위험 인수와 역사적 승인 지문은 원래 Identity에 보존한다. 보존·삭제 범위는 사용자가 승인한다. 원본 Git 바이트·해시 대조, 소유 경로·PID·포트 확인과 정리 순서는 [릴리즈 정책](docs/release-policy.md)을 따른다. 측정한 시간·토큰만 기록한다.

## 7. 협업과 안내

Main과 동시 하위 한 명, 깊이 한 단계로 운영한다. 공통 방법론에 따라 핵심 장애 분석과 독립 구현을 적극 위임하고 검토는 구현 미참여 맥락에서 수행한다. [현행 기능 등록과 독립 판정](docs/stream-verification.md#현행-기능-등록과-독립-판정)의 실제 전달 원본과 후속 지문을 대조한다.

위임 시 공통 방법론의 역할과 추론 수준을 명시하며 사용자 지정을 우선한다. [프로젝트 설정](.codex/config.toml)·전역 설정·인증·플러그인을 임의 변경하지 않으며, 계정 가용성과 세션 적용은 확인한 범위만 보고한다.

한국어를 기본으로 하며 공개 영문 문서는 해당 독자 언어를 따른다. README는 실제 지원 범위와 실행법을 담고, 캡처는 viewport·control·timeline·overlay 가독성과 viewer 비노출을 확인한다. 제품 선택은 실제 선택·fallback·출처·라이선스·개인정보 조건까지 확인한다. [로드맵](docs/v410-v49-recording-search-roadmap.md)의 후속 제품 개발과 [버전 정책](docs/versioning-policy.md)의 공개 목표는 별도 승인 범위다.
