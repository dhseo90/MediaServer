# 개발 backlog

v4.5.0의 출시 절차는 완료됐다. 이 문서는 알려진 제한과 별도 결정이 필요한 기능을 기록한다. 제품 기능과 검증 결과는 [릴리즈 노트](release-notes-v4.5.0.md), 버전별 기능 범위는 [로드맵](v410-v49-recording-search-roadmap.md)에 있다.

## v4.6.0 개발 상태

### 공식 30분 2차 PASS · 120분 필요 (2026-12-06, 이전 상태보다 우선)

- 최초 실행 `6462d2d135fb44b4badb64e4463c0e44`의 FAIL과 소비를 보존한다. 1,004개 원본과 보존본의 지문, 소유 PID·그룹 부재, 두 포트 반환과 배타 잠금을 확인했다. 소유 작업 경로를 비공개 보존 위치로 옮겨 재대조하고 기존 활성 표시를 보관해 자원 보류를 해소했다.
- 모바일 Rule 상세의 중첩 여백과 번들 최소 높이 재정의로 390×900에서 실제 16:9 편집 공간이 부족했다. 480px 이하 안쪽 카드 좌우 여백을 줄였다. 오프라인 6개 폭·두 테마에서 배치를 확인했다. 390px의 SVG는 161→170px, 실제 제품 집중 검사에서 스테이지는 290×163→306×172, 터치 대상 4개와 관련 화면 조작이 통과했다. 최소 170px 기준을 유지했다.
- 첫 실행 서버는 정상 종료했지만 일반 `server.log`를 제어 디렉터리로 집계해 종료 원본 판독을 건너뛰었다. 그 결과 작업 경로를 실제로 남겼다. 일반 로그만 제외하고 각 제어 원본·PID·그룹·잔류를 확인하며 오류를 모은다. 위임된 idle의 중복 미실행 행도 제거했다. 격리 복사본에서 단일·두 서버 반환과 거부 반례 7건을 확인했다.
- 보정 `ab75318a463917282a64011c651ab289abf8b0ce`와 17개 현행 독립 판정을 게시했다. 증분 빌드, 장시간 실행 계약, 역사적 후속 계약 59건, Inventory 1,004행, 스크립트·주석 검사를 통과했다. 역사 승인 986건을 유지한다. 안정화 5/5의 51/51 PASS는 원래 후보에 두고 비영향 항목을 승계한다. 변경된 배치·판독 경로에는 이번 집중·공식 결과를 연결한다.
- 공식 후보 `95c62387942cb26144d2104088b05621056bdead`, Tree `00c3b27d985cd9dac8d88b2e54bc520bcaac3412`, 실행 `94b0fcce2c9944beb105a38484aca9e9`. 기존 30분 진입점 exit 0, 9단계 PASS, 최초·추가 실패와 의존 차단 없음. 요약 112 통과, 0 실패, 2 미실행은 상위 빌드 통과 후 하위 중복 빌드 생략과 선택 외부 TURN 제외다. 통합 스모크 내부 22 통과·8 제외다.
- 러너 2,420.236초, 하위 2,411초. 동일 주 서버에서 연속 19회×5검사 통과 후 큐 검사용 서버로 전환했다. 반복 전용 시작 시각은 별도 기록되지 않았다. 첫 회의 순차 네 단계 37·2·1·49초에서 각 1초를 보수적으로 빼고 첫 idle 최초 표본부터 마지막 idle 반환까지 단조 시계 1,767.833초를 더해도 1,852초 이상이다. VA 디코딩 합계 18,589프레임, 가림 검사 6,993프레임이다. 매 회차와 주·큐 종료 전 idle에서 세션·스트림·분석·게시 일곱 지표가 모두 반환됐다.
- 호스트 247표본에서 주 서버 RSS 최고 541.2 MiB. 첫 회와 마지막 회의 idle 반환에 가장 가까운 표본은 398.1→460.3 MiB다. 지속 증가 원인은 미확정이며 120분에서 동일 부하·반환 시점의 추세를 확인한다. 두 서버 SIGTERM 후 exit 0, 감독 그룹 잔류 0, 두 포트 재바인딩과 잠금 반환, 임시 경로 2,717,147→0바이트를 확인했다. Cleanup PASS, 활성 자원 보류 없음.
- 종료 후 독립 판정에서 공식 영역 원본 99개 관측과 보존 지문을 확인했다. U7 비공개 `server30-95c6-2-map.json` 659건, 목록 SHA-256 `2260d58a7f9fd524e9bf136c3876fd84da987ef814dce36504233fc3d3ee691f`.
- 개발 17/18, 집중 60회, 공식 30분 2/2 소비. 120분은 19개 기능 매핑, 미디어·메타데이터 분배·정리 및 포트 수명 영향과 RSS 추세로 필요하다. 기술 선행 조건을 충족했으며 별도 승인 후 후보·환경·소유권을 다시 확인한다. 120분·전체 실제 UI 각 0회, U7 최종 통합 CI 대기. 이번 수동 단위를 종료하고 Goal 자동 진행은 중단 상태로 둔다.

### 공식 30분 최초 실행 FAIL · 자원 보류 (2026-12-05, 이전 상태보다 우선)

- `./test_server_30min.sh` 1회. 후보 `ccdc6b99b245829c13971dd8a85d72cd5296bd72`, Tree `8d7e918c79608dbe2362a2c7c28d727d503ac828`, 실행 `6462d2d135fb44b4badb64e4463c0e44`. 안정화 이후 문서만 변경돼 51/51 결과를 원래 후보에 유지한다.
- 최초 실패는 integrated-smoke의 Rule/Profile 모바일 편집 검사다. 390×900에서 편집 영역 290×163, 최소 높이 170 미달이다. 제품 배치와 검사 기대 중 어느 쪽을 보정할지는 미확정이다. 러너 실측 499.47249초, 하위 489초다. 연속 세션 선행 실패로 soak와 runtime-idle 미실행, 1800초 및 미디어·세션·메모리·drift 전체 증거 미충족이다. runtime-idle 중복 미실행 행은 별도 실행이 아니다.
- 추가 실패는 Cleanup이다. 서버 종료·두 포트 반환·감독 그룹 잔류 0을 확인했으나 실패 자료가 임시 경로에 남아 삭제와 바이트 검사가 실패했다. 집계에는 process-or-port-return-unconfirmed도 남아 있어 개별 반환 관측과 구분한다. exit 1, resourceHold 유지. U7 비공개 server30-ccdc-1-map.json에 1004개 파일 지문을 보존했다. 다음 공식 실행 전 소유 경로와 보존본을 대조하고 정리 및 감독 보류를 해소해야 한다. 사후 정리로 이번 FAIL을 바꾸지 않는다.
- 120분은 필요하다. 후보 범위의 19개 기능 매핑과 미디어 경로·런타임 메타데이터 분배·정리 및 포트 수명 변경이 근거다. 별도 승인과 후보 재확인 후 진행한다. 전체 UI도 남아 있다. 전체 수집 후 통합 보정하고 최종 30분은 연속 전체를 다시 검증한다.
- 개발 17/18, 집중 59회, 안정화 5/5 최종 PASS, 30분 1회 실패, 120분·전체 UI 각 0회. 수정·재실행·최종 통합 CI·Goal 자동 재개 없이 종료한다. 주간 비율 조건은 폐기 상태다.

### 공식 안정화 5차 PASS · 수동 작업 종료 (2026-12-05, 이전 상태보다 우선)

- 후보 `bdb1681a3f2469bb87c37abe72fc9ad3fc71494c`, Tree `b76c6a878f1601b721ec214ddde796cef89a5b6b`. 교정 Preflight 47502221982 이후 Backlog만 변경됐다. 감독 실행 `4fd0e4145aa24ad59619d3c0153a8dc0`은 UTC 09:56:29.585~10:18:13.522, 21분 43.937초다. 사전검사·빌드·51/51·Cleanup PASS. 실패·차단·미실행 0, 최초 실패 없음, 전체 실패 목록은 비어 있다. exit 0, 신호·잔류·자원 hold 없음.
- 44번은 세 기동에서 각각 53·52·51회 연결 거부 후 5626·5524·5419ms에 HTTP 200 본문을 확인했다. 이전 4차의 원인은 미확정이다. 45~51번도 통과했다. 보정이나 재실행은 없었다. 비공개 U7 stabilization-bdb1-5-map.json에 원본 162개를 결속했다. 목록 SHA-256은 `3e3a4e641723c369a31883fa9bc3019affdc83f15face1881491eaf9862350b8`이다. 4차 출력은 stabilization-f0db-4-original에 보존했다.
- 개발 17/18, 집중 59회, 안정화 5/5 소비(앞선 네 실패 유지). 30분·120분·전체 실제 UI 각 0회, 최종 통합 CI 미실행. 30분은 독립 실행 후보로 적격이다. 별도 실행 승인 후 실제 후보·환경·소유권·예산을 확인한다. 필요한 120분과 전체 UI까지 수집 후 통합 분석한다.
- 사용자가 주간 비율 조건을 폐기했다. 이전 관측·중단 이력은 보존하고 현재 floor와 usage hold를 해제했다. 복원하지 않는다. 실제 서비스·안전 상한은 유지한다. Goal 자동 진행 없이 여기서 종료한다.

### 공식 인수 실행·재검증 변경 마감 (2026-12-05, 아래 이전 상태보다 우선)

[공통 실행 원칙](development-methodology.md#공식-인수의-전체-수집과-재검증)을 적용했다. 구현 `a20f4f0f79cafe19fc57fa233a6e6b64b99db24e`와 [52개 후속 판정](../test/fixtures/feature-reviews/780944cbd6a84e624557680040c690cf7902c89e3b57965134dc5e1f94e57751.json)을 연결했다. 현행 627건과 역사 승인 986건을 유지했다. 최초 로컬 사전검사에서 lifecycle 직접 지문 누락을 확인하고 두 입력의 [독립 후속 결속](../test/fixtures/feature-reviews/bf253303d7e1de305c3d577e13afdc236be44a22b4ba24bed2b1a5af8ee0ea65.json)을 보완했다. 이전 검토와 실행 원본은 유지했다.

- 최종 검사 후보 `115d57c079d1411aecc6123215ba2d9be30ae241`, Tree `ea029484e49eafecd96bd5381f624066f64fbe14`. 적용 checkpoint 명령과 별도 오프라인 묶음 계약 42건 통과 후 [교정 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/47502221982)가 성공했다. 생성부터 종료까지 349초, 작업 344초, 17단계 성공·조건부 11단계 제외다. 이번 별도 한도 1/1을 소비했다. 이전 교정 3/3 및 U7 최종 통합 CI와 구분한다. 비공개 U7 simplify에 실패·후속 검사 및 원격 원본 ZIP을 보존하고 checkpoint를 삭제했다.
- 검토 중 배치 자원 한도 종료, HTTP 자식 중단과 외부 Fixture 정리, OPS-179 기대값을 보정했다. 오프라인 집중 44건, Registry 39건, 역사 계약 59건, 장시간 계약 11건, 고정 입력 최종 무결성 20건과 감독기 반례를 확인했다. 변경 중 지문 불일치 및 최초 반례 실패는 별도 기록에 남겼다. 연속 측정의 의존 세션과 실제 UI의 격리·소유권 확인을 유지한다.
- 4차 44번은 첫 서버 준비 관측 실패다. SDK·빌드와 seed 이후 기동 메시지가 있으나 당시 개별 응답·예외·준비 시점은 복원할 수 없다. 다음 관측은 요청별 상태·본문 길이와 지문·표준 응답 여부·오류 코드·기동 메시지 시점·프로세스 상태를 구분한다. 원문 비밀은 저장하지 않는다. 60회·요청 및 전체 시간 제한과 HTTP 200 기준을 유지했다.
- 45번 UI 상태의 오프라인 39건과 46번 등록 계약은 44번 서버 성공에 의존하지 않는다. 47번 자료 검사는 별도 Fixture를 사용한다. 48번 HTTP와 49~50번 API는 공유 실행 안전을 확인해야 한다. 51번 diff는 독립 검사다. 이 분석과 오프라인 결과로 4차의 미실행 7개나 앞선 43개의 후보를 바꾸지 않는다.
- 제품 17/18, 집중 59회, 안정화 4/4 실패, 30분·120분·전체 실제 UI 각 0회다. 이번 작업에서 제품 실행과 공식 인수는 없었다. 다음 안정화는 추가 승인·예산과 실행 직전 후보 및 안전 확인 후 전체 51개를 수행한다. 44번 해결 여부는 실제 관측 전까지 미확정이다. 다른 영역은 각 선행 조건과 승인에 따라 독립 실행하며 최종 통합 CI도 남아 있다. 수동 예외 종료 후 주간 50% hold를 유지하고 Goal을 자동 재개하지 않는다.

### U7 공식 안정화 4차 실패 · 중단 (2026-12-05, 아래 이전 상태보다 우선)

- 교정 Preflight 47493250539 이후 Backlog만 변경됐다. 공식 후보 `f0db1dfebedf63d901f6441cc2a85d092e0796e4`, Tree `afa535908e84f8d21c124aebd46e631cdab2e074`, 감독 실행 `334116f40c204783b7c39dbe84d2821f`. UTC 07:46:42.538부터 정리 종료 08:06:57.273까지 20분 14.735초다.
- 사전검사와 빌드 통과. 51개 중 1~43번 통과, 44번 **v450-A-http 실패**, 45~51번 미실행. 3차 실패 지점 Script Inventory와 이어지는 36~43번까지 통과했다. 남은 항목은 v450-A-ui-state, v450-registration, v450-materials, v450-release-http, ops-source-registry-api, v390-review4-lab-core-api, git-diff-check다.
- 최초 실패는 verify_va_review_confirmed.py --http가 호출한 va_review_confirmed_http.mjs의 첫 start(true) 준비 확인이다. 60회 안에 GET /health 응답 본문을 읽고 HTTP 200을 확인해야 하나 readiness 예외로 종료됐다. 본 검사 0건, 하위 보고 12.308초다. 서버 기동 메시지는 있으나 각 요청의 상태 코드·예외·시점이 기록되지 않아 응답 실패의 근본 원인은 미확정이다.
- 감독 exit 1, Cleanup PASS. 서버 정상 종료, 강제 종료 없음, 포트·임시 경로 반환, 감독 그룹 잔존 0을 확인했다. 비공개 U7 stabilization-f0db-4-map.json에 원본 64개를 결속했다. 목록 SHA-256은 `e68afdaaa6681610d9b68be6838c270cf774fe3eef65e3787a3ccd7cfe9c0a8a`다. 3차 출력은 같은 U7 위치의 stabilization-8e93-3-original에 이전했다.
- 선행 개선 완료와 개발 17/18, 집중 59회를 유지한다. 안정화 4/4 실패, 30분·120분·전체 실제 UI 각 0회다. 30분 진입 부적격이다. 수동 예외 종료 후 주간 50% hold와 Goal 자동 중단을 유지한다. 다음 승인 시 준비 요청별 응답·예외와 서버 준비 시점을 구별할 근거부터 확보한다. 안정화 재실행에는 추가 예산이 필요하다.

### U7 선행 개선 마감 (2026-12-05, 아래 과거 상태보다 우선)

**선행 개선 완료. U7 공식 인수는 미완료다.** [교정 3차 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/47493250539)가 게시 후보 `7ebd85604731568368fecb3c4ceb1f6ace872df5`, Tree `4ce8fda2f90846c373b6fe790d4a2121abc9b677`에서 통과했다. 생성부터 종료까지 492초, static-gates 489초다. 적용 단계 17개 성공, PR·병합 큐·main 등에 한정된 11개는 생략됐다. 교정 3/3을 소비했고 앞선 두 실패를 보존했다.

- [후속 독립 판정](../test/fixtures/feature-reviews/0311d1cc846e62f6f820a4895e8040dce05c81933d53592d7b036b7835115b35.json)을 OPS-041과 VMS-ACCEPTANCE에 결속했다. 현행 소스 627건과 역사적 승인 986건을 구분한다. 기존 검토 원문은 보존했다. 제품 실행 증거를 추가하지 않았다.
- 같은 게시 후보에서 checkpoint 명령을 순서대로 확인했다. 로컬 단일 셸에서 빈 배열 처리 오류가 나서 이력 확보부터 workflow와 같이 단계별 셸로 실행했다. Script Inventory, Registry와 역사적 계약, Feature Inventory, 보안·CI 대응, 모의 런처·공개 사전검사, 주석·문서·자산·기준 승인 로그가 통과했다. 비공개 U7 simplify에 단계 로그와 실행 JSON·원본 ZIP을 보존했다.
- 종료 checkpoint를 삭제했고 원격은 main과 v4.6.0이다. 로컬 v4.0.0은 정식 동명 태그에서 도달성을 확인하고 삭제했다. 로컬 v4.1.0과 v4.2.0은 원격 두 브랜치와 태그에서 도달하지 못하는 커밋이 각각 342개와 518개여서 유지했다. 두 집합은 겹친다.
- 개발 17/18, 집중 59회, 안정화 3/3 실패, 30분·120분·실제 UI 각 0회다. 안정화 3차의 Script Inventory 차단은 해소됐다. 당시 미실행 16개를 통과로 간주하지 않는다. 4차는 추가 예산과 명시적 재개 승인 후 후보·환경·안전 조건을 확인해야 실행할 수 있다. U7 최종 통합 CI도 미실행이다. 수동 예외를 종료하고 주간 50% hold와 Goal 자동 진행 중단을 유지한다.

### U7 선행 개선 교정 2차 당시 판정 (2026-12-05)

**미마감 · 중단.** [교정 1차](https://github.com/dhseo90/MediaServer/actions/runs/47489287413) 실패를 보존했다. [2차](https://github.com/dhseo90/MediaServer/actions/runs/47491439851)도 실패해 2/2를 소비했다. 검사 커밋은 `10cb2562ea920782530457b9608f0f67929eb7d2`, Tree는 `15a547570c41e098e31b3be51abcf8944a825c76`다. 생성부터 종료까지 218초, static-gates는 215초였다.

- Feature inventory coverage에서 lifecycle successor 검사가 current_feature_registry.mjs의 productReview를 호출했다. 독립 판정에 결속된 release-policy.md 지문(5e8adcd4…)과 정리 정책 반영본(9ec5f7e5…)이 달라 exit 1로 종료됐다. 게시 전 검사와 검토가 이 전이 입력을 놓쳤다. 작업 단계 9개 성공, 1개 실패, 18개 생략이다. Inventory 잔여 검사와 UI launcher 등 생략 단계의 적용 여부는 실행별 단계 기록과 대조한다. 모의 결과를 인수로 승계하지 않는다.
- 기존 10개와 이번 checkpoint를 정리했다. 개발 이력에서 커밋을 확인했고 실행별 원본 로그와 판정은 U7 비공개 simplify/close에 보존했다. 원격에는 main과 v4.6.0만 남았다.
- 17/18, 집중 59회, 안정화 3/3 실패, 30분·120분·실제 UI 각 0회다. 수동 예외를 종료하고 주간 50% hold와 Goal 자동 진행 중단을 유지한다. 안정화 4차는 부적격이다.
- 재개 시 정책 변경의 영향 범위와 검토 원본을 대조하고 적격 후속 결속을 복구한다. 게시할 정확한 입력으로 Inventory와 영향 소비자를 오프라인 확인한 뒤 별도 예산으로 교정 CI를 검증해야 한다. 공식 인수는 별도 승인 대상이다.

작업 브랜치는 `v4.6.0`, Phase 0 개발 base는 `a569fcfb83a070590e2fcd3ed2275fc38f0dc57d`이다. 발행 기준은 [v4.5.0 노트](release-notes-v4.5.0.md)에 있다. 승인 순서는 P0-1 → P0-2 → P0-3이며 제품·공식 Runtime 예산은 각 0회다. 실행 예산과 추가 승인은 작업별 기록을 따른다. 두 번 연속 무진척 시 중단한다.

| 작업 | 승인 범위와 마감 판정 |
| --- | --- |
| P0-1 | 프로젝트 정책·상태 복구·Skill·원격 종료 판정. 변경이 담긴 작업 커밋과 실제 원격 SHA가 같고 push Preflight가 성공하면 P0-2로 진행한다. |
| P0-2 | 개발 base/candidate, 실제 증거 Identity, 릴리즈 SHA/Tree와 120분 실행 승인을 연결한다. 문서·권한 UI·미디어 수명·누락·미승인·승인 전달의 A~F 오프라인 사례와 실제 원격 반영이 완료 조건이다. |
| P0-3 | 공식 런처·감독기·Cleanup을 실행별로 결속한다. 아래의 도구 검증 결과와 이 변경을 담은 작업 커밋의 원격 SHA·push Preflight를 함께 확인한다. |

P0-1 로컬 결과는 문서 계약 312건, 범위 gate 5건, Inventory 986/986, 링크 및 주석 검사 통과다. G의 격리 Git 저장소에서 미커밋·미게시·추가 파일·원격 불일치를 보류했고 정상 게시만 통과했다. Skill 검사기의 첫 시도는 PyYAML 부재로 exit 1이었으며 설치 없이 Ruby YAML로 두 frontmatter의 형식과 이름을 확인했다. 제품 실행은 0회다.

P0-1은 `ad7e4610c007dbcefd6a3c3990d7ad11e1465282`로 원격 게시했고 [push Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46639610381)가 통과했다. P0-2의 오프라인 기준은 A의 릴리즈 문서 11개와 실행 소비자, B의 권한 UI·공통 소비자 부분 무효, C의 자원·정리 수명, D의 미승인 dispatch 0, E의 기준·매핑·Identity·권한 충돌 거부, F의 승인된 모의 전달이다. 역사 986행과 기존 지문을 보존하며 `SAFE-201`, `SAFE-212`, `OPS-179`, `OPS-168`에 한해 변경된 현재 결속을 독립 검토한다. 독립 검사의 기대값은 네 행 허용, 원래 판정·원본·후보 변조 거부다.

A에서 v4.5.0 태그의 제품 소스와 Phase 0 base 사이에는 Markdown 11개만 변경됐다. README·정책·릴리즈 노트는 링크·공개 metadata 검사가 소비한다. 이 구간이 새 제품 장시간 실행을 요구하지는 않으며, 원본 Identity를 대조하지 않은 개별 과거 결과는 승계하지 않았다. B~F는 격리된 합성 자료다. 권한 UI의 공유 소비자만 부분 무효였고, 자원/cleanup은 120분 필요·미승인 보류였다. 승인한 mock만 하위 runner로 전달됐으며 최종 검사에서 실제 장시간 증거로는 거부됐다. 제품·공식 Runtime은 0회, Native Linux 실기는 기존 NOT_RUN이다.

P0-2 첫 회귀에서 구형 runner와 final-integrity 계약이 공개 정리된 중앙 문서를 열다 ENOENT로 실패했다. 현행 정책으로 연결한 뒤 integrity의 옛 문구 의존도 확인해 실제 판정 조건을 현행 가이드에 명시했다. R1 원문 검사는 당시 Git 객체의 두 원본을 격리해 10/10, 현행 final-integrity는 17/17이다. 네 기능의 원래 승인 자료는 그대로 둔다. 독립 검토의 첫 역사 복사본에서 CI 입력 두 파일 누락으로 exit 1이 발생했다. 같은 원본의 누락 파일을 포함한 대조 뒤 [독립 결정](../test/fixtures/v460_validation_scope_review.json)의 현행 네 결속과 반례 17/17을 확인했다. 기존 OPS-179 좌표를 그대로 쓴 검사는 예상한 지문 불일치로 exit 1이었고, 현행 위치를 해석한 동일 반례를 포함해 locator 집중 검사 24/24가 통과했다. Inventory 원본 986행은 동일하며, 입력 17개의 지문과 검토 당시 참고한 문서 5개를 구분한다.

P0-2 최종 Inventory coverage는 986/986(누락 0), 게시 전 공개 Preflight 계약은 6/6이다. 로컬 결과는 A~F 6/6, acceptance 계약 40/40, launcher 26/26, measurement 12/12, 문서 정책 312/312, RC 계약 10/10과 CI/local 대응 8/8이다. 완료를 복구할 때는 이 변경이 실린 `v4.6.0` 작업 커밋이 실제 원격 HEAD와 같고 해당 push Preflight가 성공했는지 확인한다. 다음 P0-3은 무인 감독기·실행 경로·Cleanup 공통화의 범위와 실행 예산을 별도로 결정한 뒤 착수한다.

P0-2 당시에는 Git diff·upstream과 해당 SHA의 push CI에서 단계를 판정했다. 현재 게시·CI 복구는 아래 P1-5 정책을 따른다. 최초 실패는 해당 작업 결과에 연결한다. P0-2 당시 후속 후보였던 기능 등록의 결과는 아래 P1-4에 있다. P1-5 공개 협업, Correlation·EntityLink·영상 분석·Visual Search는 후속 결정 대상이다. 비공개 원본 보존 위치와 삭제 범위는 [기존 이력 안내](history/README.md)를 유지한다.

### P0-3 공식 검증 수명주기

작업 기준은 `v4.6.0`의 `f63d54a2`다. 감독기·SDK·자원 반환 도구와 실제 소비자를 한 단위로 검증한다. 기존 SAFE-201·SAFE-212·OPS-168·OPS-179 및 A~I의 기대값은 [검증 정책](stream-verification.md#공식-런처의-실행-소유권)에 연결한다. L0/L1 통합 1회와 직접 원인에 한정한 보정 1회, macOS 비제품 실프로세스 통합 1회(정리 포함 15분)가 예산이다. 제품·공식 안정화·장시간·실제 UI·수동 CI 예산은 각 0회다.

macOS 비제품 묶음은 20.26초에 종료했다. A~I의 직접 관측 13/13, 루트 런처 계약 26/26, 장시간 Runner fixture 9/9다. 정상 자식은 exit 0과 포트 반환을 관측했다. 부분 획득 실패 17과 하위 Cleanup FAIL, 비정상 exit 23과 summary 누락, exit 19와 손상 summary를 구별했다. timeout·중단은 TERM, TERM 무시 사례는 KILL과 손자 그룹 소멸을 관측했다. 동시 종료·최종화는 한 번만 반영됐다. 경합 두 건을 거부했고 외부 프로세스·포트·파일은 소유자가 정리할 때까지 유지됐다. 잘못된 SDK·Identity 다섯 입력의 dispatch는 0회다. 미확인 그룹은 0개이고 실기 임시 루트 반환을 확인했다.

오프라인 통합과 보정에서 Inventory 986/986, 인수 번들 40/40, 최종 무결성 18/18, 계측 계약 12/12, 녹화·메모리 감독기 VM 312/312를 확인했다. VLM 최초 실패는 VM의 단조 시계 누락으로 발생했고 보정한 종료·오류 코드 두 사례가 통과했다. 과거 locator 13건은 처음에 현행 원장을 읽어 지문이 달랐다. 첫 보정은 역사 복원본에 인증 dispatch·readback 두 파일이 없어 모듈 로딩에서 중단됐다. 사용자 추가 승인으로 RC 및 역사 입력에 한해 오프라인 1묶음을 더 수행했다. 원래 Git 바이트를 포함한 13/13, RC 준비·인계 4/4, RC 계약 10/10, CI/local 대응 8/8과 최종 승인 결속 54/54를 확인했다.

독립 검토에서는 실제 summary의 실행 ID, 자원 반환 전 임시 루트 삭제, 예기치 않은 실기 실패 이후의 중단·보존, native 자식 세대와 전이 입력을 교정했다. RC workflow는 실행 단계가 생략됐을 때만 NOT_RUN을 쓰며 감독 단계 실패는 원본을 보존한 채 체크리스트에도 FAIL로 전달한다. 제품 소스와 986행의 원래 승인을 유지하고 35개 입력에 결속한 네 현행 흐름을 [독립 결정](../test/fixtures/v460_lifecycle_source_review.json)에 기록했다.

제품 Runtime, 공식 안정화·30분·120분·실제 UI 및 수동 Runtime CI는 모두 0회다. Native Linux 실기는 미실행이다. 과거 결과는 원래 Identity에 보존한다. 변경된 감독기·Cleanup·SDK 전달·최종 판정에 의존하는 부분은 새 후보의 실행 합격으로 승계할 수 없다. 입력 또는 자식 세대 원자료를 대조할 수 없는 부분은 판정 보류다. P1-4는 P0-3 작업 커밋의 원격 결속·필수 CI 확인과 새 작업 범위 및 예산 승인 후 착수한다.

### P1-4 현행 기능 등록

작업 base는 `748d783f74b6aa8d3f42ee7aef3d386c9be8c86f`이며 P0-3 [push Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46655950779)가 성공했다. P0-3의 최초 실패·실기를 포함한 남은 로그 26개를 기존 비공개 증거 보존본의 `v460-p03-748d783f`에서 원본과 대조했다. SHA-256 목록 지문은 `9fd736e425c574e9f0168310abccf38a21d1d607864055d7e866ef04e5cf25c5`이다. 당시 정리된 실기 임시 루트는 복원 대상에서 제외한다.

P1-4는 현행 등록·개별 독립 승인·영향 판정·최종 소비자를 다룬다. L0/L1 통합 1회, 직접 원인 집중 재검증 최대 1회 및 일반 push CI가 승인 범위다. 기대 결과는 A~K의 986개 원본 호환, 비UI·UI 등록, 대기 구분, 누락·중복·변조·모의 증거 거부, 공유 소비자 재검토, baseline 단독 승격 거부, 미승인 120분 dispatch 0회와 실제 소비자 결속이다. 제품·실기·공식 검증 예산은 각각 0회다. 이 커밋의 원격 일치와 push CI 성공 후 추가 1 세션 수명 정책으로 이어간다.

A~K는 11/11, 기존 coverage는 986/986(누락 0), P0-3의 네 기능 소스 계약은 54/54, 범위 게이트는 6/6, 관련 문서 반례는 22/22다. 기존 UI 구조 5/5와 최종 적격 계약 8/8은 오프라인 결과다. 독립 검토는 SAFE-200과 현행 운영 입력 17개에 한정했고 신규 제품 등록·신뢰키·제품 실행은 각각 0개다. 형제 fixture의 하드링크가 원장 입력의 ctime을 바꿔 최초 coverage와 successor 검사가 실패했다. 최초 범위 검사 명령명과 stage 전 스크립트 목록 검사도 실패했다. 격리 복제본, 실제 진입점, tracked 목록과 여섯 검사 문서 계약으로 집중 보정했다. 통합 1회와 집중 1회를 소진했다. 비공개 `v460-p14-748d783f`에서 로그·보고서 21개를 대조했다. SHA-256 목록 지문은 `ac5d96f5881ea55317a46992b46bdf1e63070cd324e319528c93e9fddbacd0bc`이다.

### 추가 1 세션 수명과 다음 작업

P1-4는 `6456ee76e2b98871e7bbb9734ca9157be7bab3f2`로 원격과 일치했고 [해당 push Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46664432576)가 성공했다. 추가 1은 이 SHA를 기준으로 정책·기존 Skill·복구 반례를 정비한다. 제품·실기·공식 검증은 각각 0회다. 기대값은 같은 기록을 다시 읽어도 예산이 그대로이고, 닫힘·중단·소유 중·오래된 승인과 원격 불일치에서 새 실행이 생기지 않는 것이다.

추가 1 게시 시 SESSION-1은 closed, 통합 0·집중 미사용 1·실기 0, 소유자 없음이었다.

추가 1은 로컬 오프라인 통합 1회에서 9개 검사 묶음이 모두 통과했다. 독립 프로세스·격리 Git에서 예산 보존, 종료·중단, 활성 소유권, 오래된 SHA·작업 ID·중복·원격 불일치의 네 사례군을 확인했다. 범위 6/6, 관련 문서 반례 22/22, Skill 구조·링크·주석·스크립트 목록도 통과했다. 최초 실패와 집중 재검증은 0회다. 표의 집중 잔여 1회는 미사용으로 종료했으며 다른 작업으로 이월하지 않는다. 비공개 원본 10개는 `v460-session-6456ee76`에서 대조했고 SHA-256 목록 지문은 `4f7ee5e764d41e8241d9b52d0742d681c627bd0542833652d2ed554bb4c337f3`이다. 이 기록을 게시한 커밋과 실제 원격 SHA 및 그 push Preflight 성공이 추가 1의 최종 마감 조건이다. 승인된 다음 실행은 없다.

이번 복구는 Git·Backlog·저장소 Skills로 선행 SHA·CI·예산과 P0-3 비공개 증거의 접근을 대조했다. 대화 압축 후에도 작업을 이어갔다. 완전히 별개의 새 GPT 또는 Codex 채팅에서의 재현은 관측하지 않았다.

| 후속 작업 | 착수 조건과 결정 사항 |
| --- | --- |
| P1-5 공개 협업 | 선행 작업의 원격 SHA·CI를 확인한 뒤 Issues·worktree·PR·CI 운영의 산출물, 공개 경계, 권한과 검증 예산을 사용자와 확정한다. |
| 추가 2 버전 종료 후 환경 정리·재현 | 버전 개발 종료·main 병합과 필요한 릴리즈 절차 이후 대상·소유·공유 여부·삭제 범위를 승인받는다. 소스·스크립트·Dockerfile·설정·의존성·적법한 fixture·재구성 절차는 Git에 둔다. 비공개 SDK·모델 바이너리는 버전·출처·해시·설치 스크립트·라이선스·보존 위치·접근 조건으로 재현한다. 다음 버전에서 재다운로드·설치·빌드할 수 있어야 한다. 기존 SDK·모델 설치본, Docker 이미지·컨테이너·캐시, 빌드·임시 자료의 이월을 개별 판정하고 감사·백업·최초 실패·비공개 증거·사용자 원본·공유 자원을 보호한다. |
| 추가 3 Interview-me | 기존 GPT·Codex 설계 절차에 통합했다. [추가 3 결정](#추가-3-설계-질문-방식)을 따른다. |

### P1-5 GitHub 협업과 기능 단위 CI

작업 기준은 `v4.6.0`의 `d6d92c4f262e03ad8072f48b4f6f93303457fd97`, Tree `e85e6618c971e7224da7251d7a89e304037005bf`이다. 로컬과 실제 원격, 선행 Push Preflight 46666529431 성공을 대조했다. 제품·공식 Runtime·SDK 재구축 예산은 0이다.

P1-5는 `49b19269e709f59a8515bc3cb30d49b2ed227fd8`, Tree `d5fb790fcfa2a652cf5e972214e7f1f446c03cb0`로 원격 게시했다. 일반 버전 Push run은 0건이었다. 명시적으로 생성한 `ci-checkpoint/49b19269e709f59a8515bc3cb30d49b2ed227fd8/d5fb790fcfa2a652cf5e972214e7f1f446c03cb0`의 [Preflight 46745400685](https://github.com/dhseo90/MediaServer/actions/runs/46745400685)는 attempt 1, static-gates 성공이다. 같은 SHA의 전체 run은 1건이었다. P1-5 소유의 이 ref는 해당 후보와 증거의 도달성 확인 및 별도 삭제 승인 후 정리한다. 최종 SDK 반례와 검토 지문 4개는 비공개 `v460-p15-49b19269`에서 원본과 대조했다. 목록 SHA-256은 `21951ef50a766c01ac19c9df1756281189bc88721dc70055b0f3369b93a42fc2`다.

사전 기대값 A~J는 일반 push 미기동·문서 게시, 정확한 SHA/Tree·실제 CI 상태, 실패 의존 차단, PR/main 필수 job, 세션 예산, 신뢰 runner·Action·Artifact, 모델 설정이다. 로컬 통합 1회, 직접 원인 집중 1회까지, 원격 Preflight 1회가 승인됐다. 일반 게시 후 해당 브랜치 run과 workflow 정의를 함께 확인한다. 기본 main의 Preflight에 dispatch 정의가 없어 게시 후보의 SHA/Tree로 지정한 checkpoint ref를 한 번만 생성한다. 이 ref는 후속 도달성 확인과 별도 삭제 승인 전까지 보존한다.

로컬 통합의 후보 결속 반례 C에서 잘못된 checkpoint tree가 성공 종료해 실패했다. 셸 분기에서 불일치 시 명시적으로 종료하도록 보정한 뒤 CI·세션 계약 12/12를 확인했다. 최초 앱 서버 stdio 초기화 실패 후 설치본의 stdio transport에서 실제 프로젝트 계층의 Astra/high/default와 모델 카탈로그 표시를 확인했다. 추론 요청은 0회다. 최초 임시 검사 묶음 실행기는 경로 조립 오류로 검사 시작 전 종료했다. 릴리즈 문서 반례의 최초 이름 필터는 하위 사례를 선택하지 못했다. 전체 관련 부모 suite를 실행하자 쓰기 권한 거부 exit 1은 맞았으나 기존 진단문 계약 1개가 실패했다. 진단문을 복구했다. 이전 최초 실패와 결과 19개는 비공개 `v460-p15-d6d92c4f-local`에 보존했다(목록 SHA-256 `a90bfc0634303417b60be929df54784f70dfd57199c24ecc26bf8a0acd9bdce1`).

독립 소스 검토 1인이 원래 staged diff `57050691381ea15d1c1c67336271609d8207f1dd3d164fc485d2ca405b75cee7`를 보류했다. 보호된 runner의 실제 배정·공식 RC 비공개 최초 실패 보존, PR head 저장소·버전 결속과 정리 명령, 공개 UI 원본 경로를 함께 보정했다. [결정](../test/fixtures/v460_ci_source_review.json)은 보정 diff와 실행 입력 18개, 역사적 전이 4개 및 macOS fixture의 후속 검토를 기록한다.

집중 묶음에서 승인 결속 반례 56/56, Inventory 986/986, PR·Runner·outcome·정리 명령 4/4, 합성 RC 인계가 통과했다. RC 현행 문서도 통과했다. 쓰기 권한 반례는 exit 1 및 진단을 확인한 뒤 macOS 시스템 Ruby가 fixture 아래 생성한 `xcrun_db` 때문에 잔여 0개 assertion에서 실패했다. SDK 위치를 임시 루트 밖에서 조회하도록 보정하고 소스 재검토를 마쳤다. 사용자가 최종 승인한 동일 반례 1건을 macOS에서 1회 실행했다. 쓰기 권한 요청 거부 exit 1, `write permission` 진단, 소유 fixture 잔여 파일 0개를 모두 확인했다. 다시 실행한 다른 사례는 0개다. 직접 측정한 15개 추가 원본은 비공개 `v460-p15-d6d92c4f-final`에서 대조했다(목록 SHA-256 `ddc13d1c67449d9c8dc8270ca925db087e9b1f70f713b3f93bf59470d34a744e`). 추가 2 착수 조건은 P1-5 게시와 지정된 checkpoint 성공이다.

P1-5 조회 당시 main ruleset은 strict `static-gates`, `guardrails`와 삭제·non-fast-forward 제한을 적용했고 버전 브랜치 적용 규칙은 0개였다. 당시에는 일반 Merge Commit·Squash·Rebase를 모두 허용했다. Secret Scanning·Push Protection·Dependabot security updates는 disabled, fork PR 승인 정책은 first-time contributors, 등록된 저장소 runner는 0개였다. 이후 관리 설정 결정은 [최종 개발 준비 인수](#최종-개발-준비-인수)에 기록했다.

P1-5 당시에는 제품 검토 신뢰키가 0개였다. 기능 정의·설계·구현은 키 없이 착수할 수 있었고, 독립 승인에는 검토자의 공개키·DER 지문 등록과 기능별 고정 diff·입력·결정의 서명이 필요했다. 키 소유와 검토 맥락의 독립성을 별도로 판단했다. 이 서명 계약은 [DEV-review-trust에서 마감한 절차 기반 독립 검토 정책](#제품-검토-신뢰-정책-전환)으로 대체됐다.

### 추가 2 버전 종료와 재구성

ENV-2는 P1-5를 기준으로 마감했고 통합 잔여 0, 집중 미사용 1, 실기 0, 소유자 없음이었다. 지정 CI는 Phase 0 최종 인수로 이연했다.

추가 2는 [환경 재구성 정의](development-guide.md#버전별-개발-환경-재구성), [종료 절차](release-policy.md#버전-종료-후-개발-환경-정리), native amd64 입력 준비와 파일 계획·사후 검사를 다룬다. 실행 전 기대값은 원격 도달성·미추적 입력·복원불가와 소유권 미확인에서 보류, 최초 실패·사설 원본·공유·링크 보호, 완료·중단·부분 실패의 구분이다. 오프라인 통합 1회와 직접 원인 집중 최대 1회, 일반 Push CI 0회다. 실제 환경 삭제·전체 복원·제품 실행 예산은 0회다.

오프라인 통합 1회에서 합성 사례 8/8, 문서 링크·스크립트 목록·전체 주석·공개 전 Git 검사가 통과했다. 추가 2 최초 실패는 0건이며 집중 1회는 미사용으로 종료한다. 잠금 입력은 기본 746개와 native 871개, Linux 전용 SDK tar는 2,045,880,320바이트 전체 SHA-256이 기존 기록과 일치했다. 원본 결과 6개를 비공개 `v460-env-phase0`에서 대조했다(목록 SHA-256 `49c1bc81cad65698cd7fdddc05569a560011c24d9c0d2eef615147e0ce75e030`). 실제 머신 재구성·삭제 및 확보한 공간은 미측정이다. 이 단위의 원격 게시 판정은 동일 SHA/Tree와 일반 Push 후 실행 기록으로 확인한다.

Phase 0 최종 기능 CI에는 이 후보의 `python3 -B packaging/test_version_cleanup.py`와 기존 게시·승인·CI 결속을 지정한다. 실제 깨끗한 환경 복원은 플랫폼별 비용과 입력 접근을 확인한 뒤 별도 인수한다. 당시 후속 의제였던 검토 신뢰키의 소유·등록·철회 문제는 이후 DEV-review-trust에서 마감했다.

### Phase 0 최종 통합 인수

새 세션에서 Git·Backlog와 두 저장소 Skill로 선행 7개 SHA, 종료 예산, 최초 실패 기록과 다음 실행 범위를 복구했다. ENV-2의 원격 Tree는 `db9d828072489fa76c7862a514b9b188cb4ff769`, 일반 Push run은 0건이다. P1-5 checkpoint는 기존 attempt 1 성공이다. 현재 turn의 선택 모델과 추론 수준은 GPT-6.2 Astra/high이며 프로젝트의 서비스 등급 설정은 default다.

승인은 L0 사전검사, 변경된 호출 경로의 L1 통합 1회, 직접 원인 집중 최대 1회와 후보 checkpoint 1회다. 기대값은 정책 문서 테스트가 가이드의 정리 명령을 실제 실행해 합성 사례 8건 모두 통과하고 CI 로그에 건수가 남는 것이다. 제품 Runtime·OS 감독 실기·공식 안정화·verify-predev·30분·120분·실제 UI·RC Runtime CI·실제 환경 재구성·삭제·Native Linux 실기는 각각 0회다.

로컬 L1의 정책 테스트와 Python 합성 사례는 8/8, 자식 exit 0이었다. 최초 상위 임시 디렉터리 검사에서는 예상 0개, 관측 `xcrun_db` 1개로 exit 1이었다. macOS Git 실행기의 캐시 생성을 분리 관측하고 동일 버전 Git을 직접 선택한 집중 1회에서도 8/8, 같은 상위 검사 exit 1이었다. 두 번 모두 fixture 하위 디렉터리는 반환됐고 종료 후 상위 소유 루트 잔여도 0개였다. macOS 실행 중 상위 디렉터리 공백 조건은 미충족으로 보존한다. 로컬 예산은 소진했다. Linux checkpoint의 합성 계약·실행 건수는 해당 후보의 원격 결과로 판정한다.

**방법론 통합 인수 완료.** 검사 후보 `9c8f5374f5d20edf46faf1808e3e7b75a37ed9a5`, Tree `79f94f17e68eb5ab7b38558bb8e441d2af16607c`의 [Preflight 46753980115, attempt 1](https://github.com/dhseo90/MediaServer/actions/runs/46753980115/job/143024408098)은 SHA·Tree 결속과 static-gates를 통과했다. 일반 버전 Push 자동 CI는 0회였다. 원격 로그에서 ENV-2 정리 명령의 8/8, Inventory 986/986(누락 0), Actions 보안과 CI/local parity 성공을 확인했다. PR·main 전용 close-out 및 시각 산출물 유지·게시 11단계는 skipped였다. 두 `ci-checkpoint/<sha>/<tree>` ref 모두 원래 후보를 가리키며 P1-5는 최종 후보의 조상이다. 두 ref는 향후 도달성 재확인과 별도 삭제 승인 대상으로 남긴다.

이 Backlog만 갱신한 후속 커밋은 결과 기록이다. 새 제품·실제 환경 복원 인수는 미실행이며, 다음 GPT 논의에 앞서 남은 실행 소유권은 없다.

Phase 0 마감 당시 다음 의제는 GPT의 **v4.6.0~v4.9.0 전체 로드맵과 UI 재설계 전략 재검토**다. v4.6.0은 기존 Web UI 전체를 통합 재설계하고 v4.7.0부터 확정 디자인 체계로 신규 기능에 필요한 UI를 추가한다. Correlation, EntityLink, 2단계 영상 분석, Visual Search, 자연어 검색과 대화형 조사의 배치는 재검토한다. Impeccable·Figma·Product Design 채택은 미결정이다. 제품 구현에는 후속 승인이 필요하다.

Phase 0 마감 당시 미결 사항은 제품 검토 서명키의 운영, Secret Scanning·Push Protection 활성화와 저장소 병합 옵션이었다. 이후 DEV-review-trust에서 검토 정책을 확정했고, DEV-prep-close에서 GitHub 설정을 적용했다.

### 추가 3 설계 질문 방식

사용자는 Interview-me의 질문 방식을 [기존 설계 정책](../AGENTS.md#설계-의제와-사용자-결정)에 통합하기로 확정했다. 별도 Skill·Agent·MCP·전용 문서 도입은 범위 밖이다. Phase 0 결과 기록은 작업 기준 커밋에서 종료됐고 실행 소유권과 잔여 예산은 없었다.

정책 문서 계약 3건과 범위 승인 검사 6건이 통과했고 링크·앵커·이미지 검사 오류는 0건이었다. 제품 Runtime·공식 검증·환경 재구성·원격 CI 실행 예산은 각각 0회다.

### Phase 0 macOS ENV-2 공백 검사

INTERVIEW-3은 이 작업의 기준 커밋에서 종료됐다. 이번 변경은 [ENV-2 macOS 실행 환경](development-guide.md#macos에서-env-2-임시-경로-확인)에 한정한다. 기대값은 기존 정리 계약 8/8, 자식 반환 뒤 상위 실행기 종료 전 fixture 잔여 0개, 종료 뒤 소유 루트 0개다. 자식 실패·중단은 종료 상태를 전파하고, 예상 밖 파일 하나만 남아도 공백 검사는 실패해야 한다. 외부 자원은 보존한다.

ENV-2-mac는 `v4.6.0`의 `4bb804a4bd92fa3b35591968e61ac5a7e95c9837` 기준으로 closed다. 통합·집중·실기 잔여는 각각 0, 소유자는 none이다. 당시 CI는 local-environment 경계에서 unneeded였고 원격 run은 없었다.

최초 두 실패는 위 Phase 0 기록에 보존한다. 당시 상위 실행기는 Node에 `TMPDIR=fixtures`를 주고 자식 종료 후 디렉터리 전체를 검사했다. macOS 실행기에서 실제 Git을 링크한 두 번째 방식도 Git의 helper 검색 경로가 임시 `bin` 옆의 존재하지 않는 `libexec/git-core`를 가리켰다. 단계별 빈 디렉터리에서 `init/add/commit/tag`는 잔여 0개였고 `clone --bare`와 `ls-remote`에서 각각 `git-upload-pack`의 xcrun 진단과 `$TMPDIR/xcrun_db` 1개를 관측했다.

실제 macOS 통합 1회에서 가이드의 실행 절차는 exit 0, Python 8/8, 종료 처리 전 fixture 0개, 종료 후 소유 루트 0개였다. Git 추적에서 clone 8회·ls-remote 16회·upload-pack 24회를 확인했다. 별도 관측기는 준비용 Git까지 fixture에서 실행된다고 잘못 기대해 exit 1이었다. 집중 1회에서 준비용 `--exec-path`는 `tools`, 실제 init·ls-remote·upload-pack은 `fixtures`로 직접 구별했다. 자식 실패 37, SIGINT 130, SIGTERM 143을 전파했고 예상 밖 파일 1개는 공백 검사 exit 1이었다. 다섯 사례 모두 종료 뒤 소유 루트·프로세스 그룹이 사라졌고 외부 표식·대조 프로세스·관찰한 공유 캐시는 보존됐다. Python 8건은 집중 검사에서 반복하지 않았다.

집중 관측기의 마지막 과거 방식 재현에서 clone 전 파일 부재와 반환 후 파일 존재까지 확인했다. 이 호스트의 Python이 `st_birthtime_ns`를 제공하지 않아 UID·생성시각 출력 전 AttributeError로 관측기 exit 1이었다. 예외 종료 후 소유 검사 루트 잔여는 0개다. 최초 두 실패를 포함한 실제 출력 7개는 비공개 보존본 `v460-env2-mac-342d6e98`에서 대조했다. 목록 SHA-256은 `51f93955371c1ab412962419f074c2d77ac3eea5de40b14d35200b9f3f22e43e`다. 이 시점에 원래 공백 조건은 해결됐고, 재현 파일의 UID·생성시각 직접 기록은 기존 로컬 예산을 소진해 중단했다. 공통 검사기·CI 실행 입력의 명령과 제품 코드는 그대로이며 원격 CI·제품 Runtime·공식 실행·실제 환경 재구성은 0회다.

**ENV-2-mac 최종 마감.** 추가 승인된 로컬 bare clone 1회를 과거의 단일 Git 심링크 환경에서 실행했다. 명령은 소유 루트 기준 `git clone --bare -q <root>/source.git <root>/copy.git`이었다. 실제 Git은 Command Line Tools의 `usr/bin/git`이고, 추적에서 `/usr/bin/git-upload-pack` 실행기가 캐시 경로를 출력한 뒤 같은 도구 모음의 `usr/bin/git-upload-pack`을 실행했다.

2026-12-02 UTC 기준 clone 직전은 `01:33:04.157533000`, 반환은 `01:33:04.174459000`(exit 0)이었다. 실행 전 없던 `<root>/fixtures/xcrun_db`가 반환 후 유일한 파일이었다. 파일의 UID 501은 실행자·소유 루트 UID와 같았고 모드는 0600이었다. BSD stat의 birth time은 `01:33:04.169772006`으로 두 시각 사이였다. `%.9FB`는 초 소수점 이하 9자리를 출력하며, 실행 구간을 잰 Python 시계의 보고 분해능은 1µs다. 종료 뒤 소유 임시 루트 잔여는 0개였다.

단건 관측기 exit 0. 코드·명령·절대 경로·Git 추적·원시 stat 값·정리 결과는 별도 비공개 보존본 `v460-env2-mac-one-4bb804a4/observation.json`에 두었다(SHA-256 `9744fcaafc647d72e190f41922568ad149a1a09dc09f3641b06fb06a48e9d8df`). 이전 출력 7개의 원본 지문을 대조했다. 기존 macOS 8/8과 공백·정리 결과를 승계했고 당시 두 관측기의 exit 1도 보존했다. 추가 승인 1/1 소진, 재실행·원격 CI 0회다.

### macOS 사설 SDK 공급 입력 2건

SDK-mac-inputs는 `3ae22fce6ba76835e8f07bf169c9d0525dc5dd2b` 기준으로 마감했다. 당시 실행 소유권과 잔여 예산은 없었고 원격 CI는 불필요했다.

v4.5.0 공급 기록이 가리킨 두 디렉터리는 없어졌고, 프로젝트 보존본·후보·관련 캐시에서 원래 두 파일을 찾지 못했다. 이동·삭제 경위와 다른 백업의 존재는 미확인이다. GStreamer 1.28.1 formula의 고정 URL에서 받은 소스는 2,566,200바이트와 역사적 SHA가 일치했다. Rust 원본(436,178,092바이트, 1,849파일)은 미확보다. 당시 생성 목록을 따라 재취득한 별도 묶음은 315,437,346바이트, SHA-256 `88744d408938fb9cd455825469c14c7d569a7a52d6f9980c265c25efcea28081`다. 원래 두 SHA와 재구성본은 [복원 manifest](../packaging/native-memory/restore-inputs.json)에 구분했다.

버전 작업 경로 밖의 보관본을 빈 경로에 풀었다. 재구성본 1,924파일을 입력과 대조했고, 잠긴 crate 916개, Git revision 5개 및 당시 별도 보존한 Git 소스 tar 2개의 SHA를 확인했다. 새 Git DB는 지정 revision까지의 얕은 이력이며 registry index는 재취득 시점의 캐시다. 아카이브 헤더도 정규화했다. 역사적 내부 파일별 원장이 없어 전체 차이를 압축 metadata만으로 설명할 수 없다. Rust 1.93.1·cargo-c 0.10.20, 변경 없는 workspace lock, WHEP 및 Cargo wrapper 패치 결과를 대조했다. 복원한 캐시만 사용한 WHEP normal/build 의존 그래프는 경로를 정규화한 뒤 과거 macOS arm64 393행과 Linux amd64 375행이 각각 일치했다.

두 입력의 [복원 방법](development-guide.md#macos-gstreamer-rust-공급-입력-복원)을 확보해 이 의제를 마감한다. 비공개 `v460-macos-sdk-inputs-3ae22fce/verify/result.json`의 SHA-256은 `74a4e94bf574747fff09f94bf5311da93877bd3c7fcc69f2bfa156c57b8a842d`다. 취득·재구성 1회, 보관본 집중 검증 1회, 최초 실행 실패 0건, 보정 0회로 종료했다. ENV-2-mac 재검증·SDK 조립·제품 실행·Linux 재구성·개발 환경 삭제·원격 CI는 0회다. 전체 SDK의 빈 prefix 복원 인수와 삭제 승인은 별도로 남아 있다.

공급 입력 결과를 게시한 `b83df54c16ce36083e538f8b7e3781bb3394328a`에서 실제 원격 SHA·Tree 대조는 성공했다. 이어진 세션 복구의 최초 조회는 Backlog에 현재 작업 표가 2개여서 exit 1이었다. 이전 ENV-2-mac의 종료 상태를 역사 설명으로 옮겨 현재 작업 표를 하나로 정리했다. 공급 입력 바이트와 검증 결과는 동일하다.

### macOS arm64 빈 prefix SDK 재구성

SDK-mac-rebuild는 closed다. 종료 시 통합·집중·실기 잔여는 각각 0회였고 실행 소유권은 반환했다. macos-restore-readback의 CI 판정은 unneeded였다.

**빈 prefix 복원 인수 중단.** 검사 소스 Tree는 `1b76d1f5067c8ddb3c4118180160d5a3a59c790f`다. 새 소유 루트에서 GStreamer Rust 공급 원본과 별도 Rust 재구성본의 전체 SHA를 대조했다. ORT formula의 공개 아카이브 조회 실패 후 보존 절차로 원래 아카이브 SHA를 복원했다. FFmpeg formula의 첫 Git 패치 적용 실패 후 BSD patch 전후 지문을 대조했다. 비교 목록을 만들 때 처음 읽은 과거 prefix는 이전 SDK 지문이었다. 최종 Scanner 보존본에서 승인된 1,709항목 지문을 따로 확인했다. 이 세 건은 공급·비교 준비 기록이다.

| 단계 | 실제 결과 |
| --- | --- |
| 전체 조립 1/1 | 빈 arm64 prefix에서 Native Memory 1.0.0, FFmpeg 8.0.1의 libav 7종, ORT 1.25.0의 CoreML 설정·컴파일·설치까지 진행했다. 최초 실패는 libnice 0.1.23의 Meson 설정 exit 1이다. 공유 캐시 쓰기가 차단된 Apple 도구 실행기의 진단이 `ar --version`의 usage보다 먼저 출력돼 archiver 판정에 실패했다. |
| 집중 보정 1/1 | 선택한 Xcode의 실제 ar로 libnice core 설치를 마쳤다. 별도 dots-viewer lock에 필요한 arm64 crate 45개를 프로젝트 캐시에 보충했고 두 workspace가 오프라인으로 해석됐다. MoltenVK 1.4.341.0 ZIP은 올바른 SHA였다. Qt 설치기가 공유 캐시 lock을 만들지 못해 설치를 취소했고 Meson은 헤더 부재로 MoltenVK를 제외했다. 일반 컴파일이 계속되는 것을 확인해 감독기에 TERM을 전달했다. 감독기 exit 124, 자식 SIGTERM(-15)이며 시간 초과는 없었다. |
| SDK 통합 검사 0/1, 제품 빌드 0/1 | GStreamer 설치와 libnice 플러그인, WHEP/WHIP, typelib, 빈 Registry Scanner, 전이 링크, 제품 configure·compile·link 인수는 미실행이다. 당시 통합 잔여는 2건이었다. 공식·제품 Runtime, Linux 재구성 및 환경 삭제는 0회다. |

부분 설치본은 289항목, SHA-256 `8ed0789a7184b241aa90434923b2315d84ec5f55b0dce25cdb5125c14c6bcc73`이다. ABI·libav·ORT·nice의 설치 메타데이터 10개를 확인했다. 전체 SDK Identity와 제품 바이너리는 없다. 조립 단계 합계 354.96초, 집중 보정 88.38초, 프로세스 그룹 잔여 0개다. 부분 prefix 196,001,792바이트와 build 782,606,336바이트를 소유 루트에 보존했다. 임시 디렉터리 잔여는 0개다. 비공개 보존본 `v460-macos-arm64-f0a47f7e/result.json`의 SHA-256은 `732b17a52f6c3f60bd0e641111611176c3a59e447d1367e1545c7fe30174393b`이다.

[실제 조립 프로필과 재개 조건](development-guide.md#macos-arm64-빈-prefix-조립)을 따른다. 같은 소유 설치본에서 Qt 캐시를 격리하고 Vulkan 구성과 영향받은 GStreamer 이후 단계만 재개하기 위한 추가 집중 보정 1회는 이 시점에 미승인 상태였다. SDK-mac-inputs와 ENV-2-mac의 기존 판정은 closed다. 게시 전 첫 이메일 패턴 검사는 버전 지정 Homebrew Python formula 경로 세 곳을 표시했다. 실제 keg 경로 및 명령 인수와 각각 대조했다.

**추가 보정 1/1, SDK 조립 완료.** 최초 조립 소스는 `f0a47f7ecf987edc12c46f2c6774a2b20bcb9f58`, 당시 재개 기준은 `4e99b96baddc3ce0c65e3d5eefd249ddbaf8195b`였다. 원래 289항목은 조립 후에도 파일 모드·크기·바이트·링크 대상이 모두 일치했다. 고정 ZIP의 Qt IFW 4.8.1은 HOME·TMPDIR 지정 후에도 공유 Qt 캐시에서 lock을 열려고 했다. 설치 취소를 상위 스크립트가 검사하지 않았고 Meson의 Vulkan 기본값 `auto`가 누락을 허용했다. 소유 캐시에 설치한 뒤 성공 메시지, arm64 provider와 셰이더 도구, Meson 하위 프로젝트·필수 target과 기존 43개 구성 옵션을 확인했다. 보존한 GStreamer 오브젝트에서 재개해 WHEP/WHIP·ICE plugin 설치, typelib 결속, 전이 동적 링크 검사까지 exit 0이었다.

| 이번 실행 | 관측 결과 |
| --- | --- |
| 조립 보정 | 563.77초, 소유 그룹 최대 관측 RSS 7,374,536,704바이트. SDK 1,709항목의 SHA-256은 `1ee07990aacc72386f851c69dcc531f61521050f5f3d00a2038c408c12714869`다. 과거 SDK와 플러그인 모듈 282개의 이름이 일치하고 같은 상대 경로 457항목의 지문이 달랐다. GDB 자동 로딩 파일 하나의 경로에는 각각의 설치 위치가 들어간다. |
| SDK 통합 검사 1/1 | 54.95초, exit 1. Scanner는 새 prefix의 실행 파일로 최대 2개가 관측됐다. 빈 Registry에서 플러그인 279개·기능 1,535개, 기존 필수 팩토리 44개와 WHEP·WHIP·Vulkan까지 47개의 실제 플러그인 경로를 확인했다. `libgstvalidatessim.dylib`는 blacklist 1건이었다. Native ABI 공개 심볼 22개, FFmpeg 확장 심볼, ORT 1.25.0의 CoreML·CPU provider, typelib 33개의 shlib, Vulkan 플러그인의 rpath 및 새 prefix에서 로드된 MoltenVK를 확인했다. |
| 미충족 판정 | Mach-O 실파일 361개의 정규화한 load command는 과거 목록과 일치했다. 이후 검사기가 실파일 목록에서 ABI 심링크 이름 `libms_native_memory.1.dylib`를 조회해 첫 KeyError가 발생했다. pkg-config 검사기는 `ms-native-memory.pc`의 `${pcfiledir}/../..`와 선택 prefix를 경로 정규화 없이 비교해 실패했다. 두 판정의 오류와 exit 1을 보존했다. |
| 제품 빌드 0/1 | 통합 합격 조건이 열리지 않아 별도 제품 디렉터리는 비어 있다. 전체 재조립·추가 자동 보정·제품 Runtime·공식·Linux 실행은 0회다. 남은 제품 빌드는 통합 검사가 통과해야 실행할 수 있다. |

소유 후보의 prefix는 434,241,536바이트, build는 12,887,662,592바이트이며 최소 디스크 여유는 310,757,629,952바이트였다. 두 실행 종료 후 프로세스 그룹과 임시 디렉터리 잔여는 0개다. SDK·빌드와 Registry 원본은 보존했다. 비공개 `v460-macos-arm64-resume-4e99b96b/result.json`의 SHA-256은 `db356b95e6c609b527e1f608f50e843293bf9aaa1f55352bea93bba758bfefd0`다. 당시 상태는 stopped였다. 공통 조립 정의의 [checkpoint 46848341964](https://github.com/dhseo90/MediaServer/actions/runs/46848341964)는 `5404b5ba`의 Tree `2e7e202c658df95a9176010e07f36ac85fa8b1c5`에서 attempt 1로 성공했다.

**SDK-mac-rebuild 최종 인수 완료.** 실제 제품 빌드 소스는 SHA `5404b5ba3c821826f7680cb954c44ba0b78fa494`, Tree `2e7e202c658df95a9176010e07f36ac85fa8b1c5`다. 집중 검사 전후 같은 소유 SDK 1,709항목의 지문을 확인했다. 이전 통합 검사의 exit 1과 최초 조립·보정 기록은 원래 실행에 보존했다.

| 인수 항목 | 실제 결과 |
| --- | --- |
| 집중 확인 1/1 | 0.19초, exit 0. 핵심 Mach-O 6개에서 실제 파일·배포 대상·SDK·install name·rpath·load command를 대조했다. ABI 별칭은 실파일 1개에 결속되고 기존과 같은 이미지 18개가 소비한다. 필수 pkg-config 18종의 단일 등록을 확인했다. 이전 순회에서 이미 통과한 16종의 선택·버전을 승계하고 `ms-native-memory`와 `nice`는 실제 등록·prefix·버전을 확인했다. |
| SSIM 및 승계 | v4.5.0 승인 SDK의 ENV12와 새 cold 결과가 279 plugins·blacklist 1·1,535 features이며 기능 목록 SHA가 일치했다. 두 SDK에 있는 SSIM 모듈의 초기화 분기와 새 Scanner의 실제 거부 로그를 대조했다. 새 SSIM 단일 파일은 일반 초기화에서 거부됐고 `gst_validate_init()` 후 같은 경로에서 로드됐다. 기존 GstValidate 전용 동작으로 판정했다. 앞서 확인한 47개 플러그인 경로, Vulkan·MoltenVK, Native ABI·ORT/CoreML, typelib 33개 및 동적 링크 결과를 승계했다. |
| 제품 빌드 1/1 | 새 SentencePiece 0.2.0의 정적 라이브러리와 새 SDK를 지정했다. 빈 제품 경로에서 179개 번역 단위를 컴파일하고 arm64 `media_server`를 링크했다. 제품은 17,121,504바이트, SHA-256 `62df17a76fd667d909a7d3fb80c5a569dd6b55399d38c60b8a5e6fe6833e6d60`이다. 배포 대상 27.0·Apple SDK 27.2, 사설 직접 의존성 12개, ORT rpath, 전이 동적 링크와 결속 파일을 확인했다. 결속 파일의 SDK 지문은 `0e9336186ff325a1d9492b29b9585607fa4936308913c40b19a694a4488d211b`다. |

제품 빌드 묶음은 58.62초, 최대 관측 그룹 RSS는 2,335,162,368바이트였다. 종료 후 소유 프로세스 그룹·임시 경로·사용 중 Registry 잔여는 0개다. 새 설치본·제품·최초 원자료를 보존했다. 비공개 `v460-macos-arm64-final-5404b5ba/result.json`의 SHA-256은 `35f8fa932b1d1d64496af90fbcb276f222d72ecf78557706be89a24989e01475`다. 최종 변경은 macOS 전용 판독기와 복원 기록이며 원격 CI는 불필요하다. 이번 SDK 재조립·제품 실행·공식 검증·환경 삭제는 0회다. 인수 범위는 이 호스트에서 고정 입력을 사용한 빈 prefix 복원과 제품 링크까지다. 게시 전 문서 검사 첫 실행에서 SSIM 증적의 제목 앵커 1건이 실패했다. 해당 절 이름과 원문 문서 링크로 교정했다.

### Linux amd64 Docker 사설 프로필 재구성

SDK-linux-image는 기준 `5deab9f5469f7ce854a872bf1b6adc5939a78265`에서 closed, 통합·집중·실기 잔여 0, 소유자 none, CI unneeded로 종료했다.

**빈 빌더에서 사설 SDK tar 복원, 제품 컴파일·링크, OCI 이미지 인수를 완료했다.** 실제 빌드 Git Tree는 `3e0848ceed26c00a41c4f355e97df5c759270afe`다. Apple Silicon의 Docker Desktop 29.9.3 arm64 VM(cgroup v2, 8,319,438,848바이트)에서 Buildx 0.38.1·BuildKit 0.34.2의 새 docker-container worker를 사용했다. 초기 캐시 0 B, `--no-cache`, 단일 컴파일 job, 설치·컴파일·링크의 네트워크 차단을 확인했다. amd64 RUN에서 메모리 상한 6,442,450,944바이트와 추가 swap 0을 직접 읽었다.

| 실행 | 관측 결과 |
| --- | --- |
| 새 vendor 취득 1/1, 집중 보정 1/1 | 최초 취득 92.99초, exit 1. Debian snapshot 응답 5개가 크기·SHA 조건을 만족하지 못했다. libadios2-mpi-c++-2.11, libopencv-imgproc-dev, libopus0, libsdl2-dev, libsystemd-dev에 한해 과거 공급 패키지에서 동일한 바이트를 복원했다. 고정 베이스의 Debian 키링으로 InRelease를 검증했다. 서명 인덱스와 실제 기본 746개·보충 125개(합계 700,482,380바이트), runtime 패키지 지정 111개, ORT 입력·WHEP crate·Cargo.lock 및 crate 221개를 대조했다. |
| SDK 공급·복원 | 보존 조립 산출물 `native-sdk.tar` 2,045,880,320바이트, SHA-256 `d5f137f50fcfa05cbc9feb284cc82ff66b79b71f086aa61627c0fa2120556e87`. tar 내부 4,454항목, x86-64 ELF 341개, 라이선스 자료와 내부 링크를 보존 원장에 대조했다. OCI 판독에서 설치된 일반 파일 3,230개와 링크 103개의 실제 대상 문자열을 확인했다. 복원 위치는 `/opt/mediaserver-sdk`다. |
| 제품 이미지 빌드 1/1 | 빈 제품 경로의 CMake·Ninja 181단계, 최종 링크, SDK 전이 의존성·바이너리 결속 재판독 및 `check-image.sh` 통과. 629.23초, 컴파일 cgroup 메모리 정점 1,074,835,456바이트, OOM·OOM kill 0건. 호스트 여유 공간은 시작 286.01 GiB, 최저 275.07 GiB였다. 게스트 시작 여유는 458,395,676,672바이트였다. |
| 최종 이미지 인수 1/1 | 27.88초. UID/GID 10001:10001, 읽기 전용 루트, 네트워크 차단, 빈 Registry에서 사설 Scanner와 필수 팩토리 26개를 확인했다. Native Memory 1.0.0, ORT 1.25.0 CPU, GStreamer 1.28.1, WHEP/WHIP 0.14.4-RELEASE, pkg-config 전이 등록 73개, typelib→SDK shlib 37개, ELF 로더와 전이 링크가 결속됐다. 제품을 실행한 횟수는 0회다. |

| 산출물 | SHA-256 |
| --- | --- |
| 제품 소스 432파일 | `4cdbd89d340d6da2f10a4aaeb6f0f382f3b42947e51c4fb5ba850b38e59529a5` |
| SDK 설치 결속 | `9db29326948722f93c4403b93eace9c285fb00e3674fea0eaec6b83d08b62e41` |
| 제품 ELF | `7d3aade2e1c053b71d8c0203b74884773fe163938f67ab49698f48bd1a8424ad` |
| OCI 레이아웃 index.json | `283f3bdeea0fcf0c744a8e5ed8cff738ab998addc9e58586c05a0329b7a7939e` |
| 내보낸 이미지 digest·amd64 manifest | `8146dcfd288c57670c6ab601eaabd0033b468ed1e6ff95e463d1c46e72f93961` |
| 이미지 config | `958ce2656e5c4a2fcbc9325e4357e1b77292a14cb8a1db2d0658b99a741fe3ea` |
| 보존 OCI tar 868,485,120바이트 | `2820a93a68584f812ceec64dfc66ae031ed5a4d156e419ac743b402511270d08` |

v4.5.0 최종 제품 `6161c9ce` 이미지와 비교한 ELF·SDK 결속·설치 패키지 450개·배포 설정은 일치했다. OCI 계층 18개 중 같은 위치의 2개 지문이 일치했다. 최종 파일시스템은 문서 프로필 1개 추가, 삭제 0개, 기존 내용 15개 변경(문서·컴파일 메모리 측정·OS 생성 파일·캐시·로그), 소유권 또는 모드 차이 2개, mtime 차이 2,600개였다. 이번 인수는 에뮬레이션에서 보존 tar와 잠금 입력으로 제품 이미지를 재구성한 범위다. Native x86-64 호스트 실기·SDK 소스 재컴파일·제품 Runtime·공식 검증·실제 UI는 미실행이다. macOS의 closed 판정은 승계했다.

전용 빌더와 캐시 11.36 GB, 임시 worker 이미지·컨테이너·볼륨·컨텍스트를 정리했다. 공유 빌드 캐시는 전후 7개·297.7 MB였다. 새 설치 이미지 3,842,643,521바이트, vendor 입력 2,924,100,892바이트, OCI 및 원자료는 별도 정리 승인까지 보존한다. 비공개 보존본 `v460-linux-amd64-5deab9f5.zRwVrZ1H/result.json`의 SHA-256은 `8c8933aab68bb6efde5632dc65c0fc40b7a66d75c016111cdbd071b888593fea`다. [복원 절차](../packaging/linux/README.md)와 결과 문서만 변경해 지정 CI는 0회다. 게시 전 Markdown 3개를 코드 주석 검사에 지정한 호출은 적용 범위 밖으로 exit 2였다. 최초 문서 지문 대조는 OCI 표기의 `sha256:` 유무 차이로 exit 1이었다. 원장의 알고리즘과 64자리 지문을 분리해 표의 SHA-256 값과 대조했다.

### 개발 단위 착수와 마감 준비

DEV-unit-entry는 원격 `cb295d85753819495aa10b953af563405454f1b7`에서 closed, CI unneeded, 잔여·소유권 없음으로 종료했다.

이번 승인은 개발 운영 준비 한 단위다. 새 단위 착수와 현재 단위 마감, MacDog 사용량 판독, 세션 복구 절차와 집중 L0/L1 검사를 포함한다. 횟수 지정 예산·사용량 기준·시한은 없고 제품 및 공식 실행은 0회다. 위 표의 잔여 열은 횟수제로 배정된 묶음만 표시한다. 완료 기준은 [SAFE-200의 DEV-ENTRY 사례](stream-verification.md#dev-entry-개발-단위-착수-판정), 기존 게시·복구 및 변경 파일 검사, 일반 commit·push와 실제 원격 일치다. 당시 다음 의제는 사용자와 GPT의 v4.6.0~v4.9.0 로드맵 전면 재개편이며 제품 구현 승인은 별도다.

로컬에서 MediaServer의 시작 HEAD·upstream·실제 원격과 MacDog v1.9.4 소스 `8e6d8fa6a40a89b4b9b15861634b337b441d3ab4`, 설치 앱 버전 및 CLI를 확인했다. 설치 CLI의 제한 조회에서 주간 단독 응답을 읽었고 기본 캐시의 창을 현재 작업 호스트의 공식 관측과 대조했다. 공유 캐시는 이 호스트에 없었다. 최초 샌드박스 원격 조회(exit 128)와 CLI 실측(exit 1)은 허용된 동일 조회에서 성공했다. 사용량과 계정 원문은 공개 기록에서 제외했다.

제어 시계·합성 보고서·격리 Git의 DEV-ENTRY 11/11과 기존 게시·복구 5/5가 통과했다. 기준과 같은 잔여율·시한 도달·중단 지시, 주간 단독·창 초기화·오류 캐시·동일 수치의 계정 변경, 세션 재개, 필수 검사 exit 17·원격 push 거부와 마감 복구, 독립 작업 분리 및 마지막 게시 후 착수 거부를 확인했다. 임시 Git·모의 캐시는 정리됐고 현재 실행 기록만 비공개로 보존한다. 안정화·30분·120분·실제 UI 및 원격 CI는 미실행이다.

Inventory coverage의 최초 실행은 제품 등록 표 뒤의 운영 시험 설명을 읽다가 `invalid current scope row`로 exit 1이었다. 원래 Inventory 바이트를 복원하고 기존 SAFE-200의 운영 기대값을 검증 정책에 연결했다. 재검사에서 986/986, 누락 0, 검사 9/9를 확인했다. 스크립트 목록 13/13, 변경 코드와 전체 주석, 문서 링크·이미지·앵커 및 diff 검사를 통과했다. 이 기록을 담은 커밋과 실제 원격이 일치한 뒤 closed를 인계한다.

### 제품 검토 신뢰 정책 전환

DEV-review-trust는 closed이며 결과 기록 커밋은 `68ab1378a46a76de7062283d49c34536bd9f70a1`이다.

사용자가 승인한 독립 단위는 제품 독립 검토의 출처·고정 diff·결정·실행 영수증, SAFE-200 및 lifecycle successor의 소스 결속이다. 기존 SAFE-200과 P1-4 A~K에 대해 정상·자기 승인·출처 불일치·지문 변경·거부·보류·fixture 승격 거부를 먼저 정의한다. 완료에는 별도 맥락의 고정 diff 검토, L0/L1, 게시 SHA/Tree와 checkpoint 1회 성공이 필요하다. 일반 push CI·제품·공식 실행과 SDK 예산은 0이다. 위 표의 횟수제 잔여와 별도로 로컬 집중 검증을 승인했다.

별도 맥락의 검토자가 최초 diff를 보류하고 합성 등록 표·역사 입력 격리, 공백 식별자, 첫 등록 시 shallow CI의 이력 확보를 지적했다. 보정본 두 개를 실제 diff로 재검토하고 [소스 결정](../test/fixtures/v460_product_review_policy_decision.json)을 반환했다. 원문 SHA-256은 `ed6b530ebed60c05b9495c4ba76833d95e0e8a5a2ae34d55434cddfa68c932b1`이다. 이 결정은 공통 gate의 소스 범위에 적용한다. 실제 제품 기능 등록과 제품 실행 승인은 각각 0개다.

최초 샌드박스 Git 원격 조회는 DNS 제한으로 exit 128, 허용된 조회에서 기준 SHA가 일치했다. 독립 결정 파일이 도착하기 전 인수 묶음은 ENOENT로 39/40, exit 1이었다. UI Policy v4 32/32, 최종 무결성 18/18, 등록·그룹 검토 12/12, 범위 판정 6/6과 검증 영향 A~F 6/6은 오프라인 결과다. 검토자가 반환한 원문을 결속한 후 validation scope/lifecycle successor 59/59와 격리 경로 정리를 확인했다. 동일 인수 묶음은 40/40, Inventory는 986/986·누락 0, 구현 증거는 역사 승인 986개·반례 15/15·오류 0이다. 원격 판정은 이 소스 후보의 지정 checkpoint에서 확인한다. 공식 Runtime·실제 UI·SDK는 미실행이다.

**DEV-review-trust 완료.** 소스 커밋 `9f539e78b8c582a21a4cb22e7e022bac6270276c`, Tree `d2812dfbbba2059d1245d47e0fcdeac763881602`의 원격 게시와 [Preflight 46876585294의 static-gates](https://github.com/dhseo90/MediaServer/actions/runs/46876585294/job/143444283196) 성공을 확인했다. attempt 1에서 SHA·Tree가 결속됐고 Linux 로그에 묶음 검토, successor 59/59(실행 0, cleanup 확인), coverage 986/986(누락 0)이 남았다. 일반 버전 push 자동 CI 0회, 지정 checkpoint 1/1회다. 이 후속 커밋은 결과 기록만 담아 추가 CI가 불필요하다. checkpoint ref와 기존 실패 근거는 보존한다. 로드맵과 제품 구현은 별도 의제다.

### 최종 개발 준비 인수

DEV-prep-close는 `2208dc15c78ac785b225f671f5e6e5cf6907e922`에서 closed로 마감했다. 잔여 예산과 실행 소유권은 없다.

승인 순서는 보안 설정, Dependabot 자동 PR 중단, 병합 옵션, 지정 checkpoint 4개 정리, 최종 인수다. 시한·사용률 조건은 없고 제품·SDK·공식 검증과 새 checkpoint 예산은 0회다. 설정 전용 main PR의 기존 필수 검사와 일반 병합 후 main 검사는 승인됐다. 각 단위는 실제 원격 재조회와 기록 게시로 마감한다.

공개 저장소 관리자 권한을 확인했다. Secret Scanning·Push Protection은 disabled에서 enabled, Dependabot Alerts는 disabled(404)에서 enabled(204)로 전환했다. Dependency Graph의 최초 SBOM 조회는 404였고 Alerts 활성화 후 SPDX 2.3 SBOM의 패키지 3개를 읽었다. 별도 유료 기능을 켜지 않았다. 보안 업데이트는 전후 disabled로 확인했고 조회 시 열린 secret alert는 0개였다.

기본 브랜치와 v4.6.0의 github-actions 주간 설정에 PR 한도가 없었다. [설정 PR #82](https://github.com/dhseo90/MediaServer/pull/82)는 `open-pull-requests-limit: 0` 한 줄만 추가했다. 임시 브랜치 push Preflight 46880151405, PR Preflight 46880229169·Guardrails 46880229397, main push Preflight 46881379064·Guardrails 46881379069까지 5건 모두 성공했다. 일반 병합 `b384774324ca58ec4c01745060fae3a1ba58ecea`의 Tree `8bc9c75fc64caa51d727aad7492b57007ffc7f70`은 PR 검사 Tree와 같다. 설정 커밋 `c6ed5f759abf981859a92a4912d91ec2170cd2db`의 main 도달성을 확인하고 전용 브랜치와 작업 사본을 정리했다. 이 main을 v4.6.0에 일반 병합하고 Actions 보안 검사를 통과했다.

병합 설정 재조회에서 Allow merge commits는 true, Automatically delete head branches는 false를 유지했고 Allow squash merging과 Allow rebase merging은 true에서 false로 전환했다. main ruleset 16171792는 변경 전후 active, strict static-gates·guardrails(GitHub Actions 15368), 삭제·non-fast-forward 제한, bypass 대상 0개였다. 버전 개발 커밋은 일반 Merge Commit으로 보존한다.

승인된 checkpoint 4개(49b19269·9c8f5374·5404b5ba·9f539e78)의 실제 ref, 전체 SHA·Tree, v4.6.0 도달성과 실행·PR 의존 0건을 확인했다. P1-5·ENV-2 원본 목록의 44개 파일, macOS 부분·최종 결과 지문, 독립 검토 반환본과 최초 실패 로그를 대조했다. 기존 네 run의 로그를 비공개로 보존하고 압축 무결성과 SHA·Tree를 확인했다. 원격이 제시한 이전 SHA를 다시 대조해 네 ref만 원자적으로 삭제했다. 정리 후 모든 후보는 버전 이력에서 도달 가능하고 run 46745400685·46753980115·46848341964·46876585294는 각각 원래 후보에서 attempt 1 성공으로 조회됐다. 이로써 위 역사 기록의 ref 보존·후속 정리 조건을 마감했다.

**V460_DEVELOPMENT_PREPARATION_COMPLETE**. 원격 v4.6.0 이력에서 Phase 0 방법론 인수 `250e037fc`, macOS arm64 SDK·제품 빌드 `5deab9f54`, Linux amd64 Docker 이미지 `f6991523c`, 개발 단위·MacDog `cb295d857`, 사용자 서명 없는 독립 검토 `68ab1378a`의 마감 기록과 Tree를 대조했다. macOS·Linux 결과 원장의 지문은 기록과 일치했다. 이번 단위의 보안·Dependabot·병합 옵션·checkpoint 마감 커밋도 같은 이력에서 확인했다. 역사적 승인 986개와 Inventory 원본은 이번 범위에서 바뀌지 않았다.

준비 범위의 필수 차단과 후속 실행 소유권은 없다. 설정 PR에서 발생한 CI는 총 5건이며 일반 버전 push CI·신규 checkpoint CI는 각 0건이다. 제품 Runtime·공식 안정화·30분·120분·실제 UI·SDK 재구성은 각 0회로 기존 결과를 보존한다. 당시 다음 의제는 사용자와 GPT의 v4.6.0~v4.9.0 로드맵 전면 재개편이다.

### 서브 에이전트 활용과 컨텍스트 관리

DEV-collaboration은 `7b77bbd68eac80bdc647c0de97610f2255b1f10e`에서 closed로 마감했다.

승인 단위 `policy`는 협업 원칙과 기존 독립 검토·권한·중단 경계의 정합성을 보완한다. 완료 기준은 문서 소비자·설정 지문·diff 검사와 v4.6.0 원격 게시다. 제품 Runtime·공식 검증·SDK 재구성·원격 CI 예산은 각각 0회다.

[협업 원칙](../AGENTS.md#7-협업과-안내)에 직접 수행과 위임의 기준, 전달할 입력·근거, 구현과 독립 검토의 맥락 분리, 압축·전환 시 승계 범위를 명시했다. 문서 소비자 DOC-POL 7/7, 프로젝트 기본값 계약 1/1이 통과했다. TOML의 실제 값과 P1-5 독립 검토의 설정 파일 전체 지문이 일치했다. 기존 준비 완료 판정을 유지하며 실행 소유권은 없다.

### 확정 로드맵 반영

DEV-roadmap은 기준 `7b77bbd68eac80bdc647c0de97610f2255b1f10e`에서 시작해 `227fcb0c7372d7012bc831da35d5c72f33d28a67`로 마감했다. 잔여 예산·실행 소유자는 없고 문서 CI는 unneeded였다.

승인 단위 `roadmap`은 로드맵·v4.6.0 상세 계획과 현행 참조 정리다. 완료에는 실제 재생 경로 조사, 문서·기능 범위 검사, 고정 diff 독립 검토와 원격 게시가 필요하다. 신규 원격 CI·설치·빌드·제품 실행 예산은 0회다. 준비 판정 V460_DEVELOPMENT_PREPARATION_COMPLETE를 유지한다. [확정 로드맵](v410-v49-recording-search-roadmap.md)과 [v4.6.0 상세 계획](v460-vms-ui-development-plan.md)의 U1~U7은 제품 개발 착수 승인을 기다린다.

문서 계약 16/16, 릴리즈 메타데이터 3/3, 범위 gate 6/6, Inventory coverage 986/986·누락 0을 확인했다. 독립 검토에서 최초 문서 diff `a83bfa2faffbb59cf33f58307f0c4aa859f8336cc63dda7e2e23a697f0758107`는 서버 추정 UTC와 파일 프레임 정확도의 구분 및 writer 증거 생성 범위 누락으로 보류됐다. 보정본에는 V2 H.264 조건, 오차의 프레임·세그먼트 경계 반례, 촬영 시계의 별도 근거를 명시했다. 별도 검토자는 보정 diff `2f5ac889bfa1d1cded259ea8716c11be263b69af7757f740711693fb6639d769`의 문서 8개를 재검토해 승인했다.

### v4.6.0 제품 구현

| 작업 ID | 브랜치 | 기준 SHA | 상태 | 통합 잔여 | 집중 잔여 | 실기 잔여 | 실행 소유권 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| V460-VMS | v4.6.0 | 227fcb0c7372d7012bc831da35d5c72f33d28a67 | active | 0 | plan | 0 | none |

| 판정 | 작업 | 필요성 | 통합 경계 | 원격 run |
| --- | --- | --- | --- | --- |
| CI | V460-VMS | deferred | U7-integration | none |

**현재 재개 범위는 U7 선행 개선이다.** 기준은 `c26793eea56f9d69ea4bdca571adabecc7abc854` Tree `cf64096ff81609eb311f63715a328ca642f74a1e`다. 사용자 지시로 개선에만 사용량 조건을 적용하지 않는다. 위 active는 진행 중인 기능을 뜻한다. Goal 자동 진행과 공식 인수는 계속 보류한다. 17/18, 집중 59회, macOS 2회·Linux 1회, 안정화 3/3 실패, 30분·120분·실제 UI 공식 소비 각 0회를 승계한다. 다음 인수에는 별도 재개와 안정화 상한 결정이 필요하다. 신뢰 검사 변경의 교정 전용 Preflight 한 번은 위 U7 통합 경계와 별개다.

**교정 전용 CI 1/1 실패.** [Preflight 47489287413](https://github.com/dhseo90/MediaServer/actions/runs/47489287413)는 `f0c5e83d9b904ea9a11cb0321033249b0ae52734` Tree `2804c6d77dfa4a49545930eb8a7dfe830a9facdd`에서 목록·Inventory·보안·CI 대응 검사까지 통과했다. 오프라인 런처 계약은 25건 통과·1건 실패로 후속 검사가 생략됐다. 원격 로그에는 모의 하위 요약 성공과 감독 결과 위치만 남아 당시 예외 본문은 미확인이다. 정상 모형이 감독기가 요구하는 빌드·측정·설정 입력을 만들지 않는 결함은 소스에서 확인했다. 공식 30분 실행은 없었다.

격리 모형에만 필요한 입력을 갖추고 같은 감독기로 빌드 누락·측정 변조를 거부한다. 실패 시 종료·신호·정리·판정 사유를 함께 남긴다. 최초 로컬 재현은 프로세스 표 조회 거부로 실패했다. 원본을 보존하고 해당 자식 부재를 확인했다. 교정 CI 재실행은 별도 예산이 필요하다. 기존 실패와 후속 미실행을 유지한다.

런처 보정 `e0ca68ef9e99e2799c0dca1317c510cb79b33920` Tree `9bf662eea369594505eb4af8ef9a836bf5216946`을 원격과 대조했다. [후속 신뢰 판정](../test/fixtures/feature-reviews/2c84b2eadc8572afb975c164c6941122ebc6f413fc67d0357a1a2658241d5e99.json)과 [다섯 기능의 검토 원문](../test/fixtures/feature-reviews/0a4bc214d94e33c16b3d5be849537d1eba1431aa7cf5168f2f0c42ea016d9b08.json)을 결속했다. 나머지 622건은 유지한다. 로컬 모의 런처 26/26 통과, 결속 전 지문 거부를 확인한 공개 사전검사는 결속 후 6/6 통과했다. 수명주기·역사 승인과 세 Inventory 검사, 목록 13건, 문서 자산 10건도 통과했다. 실제 실행 합격을 추가하지 않았다.

**다음 재개 지점**은 보정된 원격 후보의 교정 Preflight다. 이번 교정 한도는 소진됐고 이전 실패를 승계한다. 추가 승인 전 재실행하지 않는다. U7 최종 통합 CI는 별도이며 안정화 4차와 다른 공식 인수도 시작하지 않는다. 아래는 최초 개선과 그 이전 실행 기록이다.

2차 종료 후 등록 검사 시간 초과를 보정하면서 테스트 이름을 조합해 실행했다. 3차의 35번째 목록 검사는 46번째 등록 명령이 사용하는 파일을 찾지 못했다. 실제 자식 인수에 세 파일명을 등록했다. 목록 13건 통과, 보존한 3차 요약과 격리 계획의 51개 명령·순서·진입 경로가 일치한다. 앞 30개의 정적·계약·문서 입력, 31~33의 공유 판정, 34~35의 색인·등록, 36~48의 검색·녹화·검토와 격리 산출물, 49~50의 소유 API 응답·종료, 마지막 diff 검사를 구분한다. 계획 출력의 전 단계는 미실행이다. 제품·SDK·포트·실제 UI 동작은 이 결과로 승격하지 않는다.

기준 checkout의 동일 입력에 기존 세 명령과 개선 모듈을 적용한 묶음을 각각 한 번 측정했다. Node 자식 호출에서 관측한 Git은 13,987회에서 848회, 경과 합계는 436.71초에서 33.65초였다. 전체 역사 판독은 정상 세 번과 누락 반례 한 번에서 정상 한 번으로 줄었다. 시간 표시를 뺀 세 출력은 바이트가 일치했다. 모듈 교체 비교는 비용 측정용이며 게시 후보 검사는 별도다. 과거 986개와 실제 원본은 그대로 둔다. 신규 반례의 최초 누락 기대가 개수 오류를 빠뜨려 실패한 기록과 격리 경로 밖 계획 출력 거부를 보존했다.

최초 통합 검토에서 일반 장시간 출력 경로 누락, 정리 미확인 뒤 호출 교체 가능성, 소유 중 단위 이탈과 결정 대기 우회를 확인해 승인을 보류했다. 같은 원본·소유자와 회수 증거를 대조하도록 보정했다. 격리 경로 별칭과 두 기간에 같은 호출 ID를 쓴 반례의 첫 실패도 보존했다. 3차 원본 44개 지문과 기존 감독 결과를 다시 읽어 실패·자원 반환을 확인했다. UI와 전체의 동일 판정은 한 번 계산하며 별도 수집 결속은 분리한다.

개선 소스 `11b162f5be9ed664d29a4fe6e9232bd300b13f5f` Tree `2544fdeabc00b964275845b07739c45a622301ef`의 단일 부모·원격·전체 diff를 확인했다. [신뢰 코드 판정](../test/fixtures/feature-reviews/aab37753f1b9805df0354517d19d64fb87de2e0b1b5d5a366319dd7b9bee659a.json)과 [기능별 독립 원문](../test/fixtures/feature-reviews/df4136d98025449c0d26fc955ac2207d8a5b7bc30398422f4d0750a5a525e91d.json)을 연결한다. 기존 596건 유지, SAFE-200을 포함한 31건 판정으로 현행 소스 627건이 결속됐다. 같은 범위의 파일 참조 2,370건은 지문 360개로, 전이 참조 47건은 출처 8개로 연결했다. 이전 986개 승인은 불변이다. 이번 31건에서 새 후보로 승계한 실제 합격 영수증은 없다.

격리 상태 전이 26건, 등록·증거 계약 46건, UI 관측·출시 연결 76건, 문서·세션 관련 352건과 주석·링크 검사를 확인했다. 결속 후 역사 소스 계약과 Inventory 세 검사 통과, 반례 15/15, 누락 0건이다. 이 후보의 묶음은 29.35초, 관측 Git 850회다. 46번째 검사의 계획 자식은 8.662초에 exit 0, 실패 주입 자식은 7.781초에 기대 exit 1이며 기존 30초 상한을 유지했다. 이는 오프라인 결과다.

교정 전용 Preflight는 이 결속 커밋의 SHA·Tree에 해당하는 checkpoint와 원격 run에서 확인한다. 일반 게시로 통합 CI를 소비하지 않는다. 다음 재개 시 해당 결과와 비공개 기능 기록의 잔여 항목을 대조한다. 공식 4차는 미승인이며 제품·Goal을 자동 재개하지 않는다.

아래는 당시 승인과 실행 이력이다.

U1~U7 진단과 보정 검증은 [공통 방법론](development-methodology.md)에 따라 자율 수행한다. 기능별 집중 검증 완료는 17/18이다. U1은 VMS-BUNDLE 1회, VMS-SHELL 1회, VMS-AUTH 2회로 마감했다. LIVE는 8회, 검색 상세는 2회, 채널은 2회, 사용자 관리는 2회, Rule은 2회, Scenario·타임라인은 각 1회, 이벤트는 3회, U6 검색은 상세 회귀 포함 2회, 증거 패키지는 1회, A 검토는 2회, 운영 요약은 1회, Client Dashboard는 2회, 연동은 2회로 U6까지 집중 실행은 35회다. U7에서 24회를 추가해 누적 59회다. U6 VMS-INTEGRATIONS와 단계 CI를 마감했다. 주간 조건 확인 후 U7 VMS-ACCEPTANCE를 시작했다. 이전 주간 조건 도달과 중단 기록을 보존했다. 명시적 재개 후에는 상세 계획의 개별 실행 중단 조건을 적용한다. 복구 표의 plan은 기능별 계획을 가리킨다. 단계별 조건부 예산은 해당 경계에서 적용한다. 단계 CI와 U7 인수의 조건부 상한은 상세 계획에 보존한다.

U7 공식 안정화 3차 **FAIL**. 후보 `8e93faf70befbf08e76c7b2af1447e9f066ab5d2` Tree `fa34ecd1aff029fc4d64f7caff52f632b4106475`, 감독 실행 `57ae1d1e71cc406c98d3455e0cfafad3`. 2026-12-05 UTC 사전검사 시작 04:18:22.324부터 정리 종료 04:42:20.769까지 23분 58.445초다. 사전검사와 빌드가 통과했다. 51개 검사 중 34개 통과 후 35번째 `verify-script-inventory`가 실패했다. 내부 12개 통과, 1개 실패다. 등록 실행기가 v450 출시 검사 테스트의 파일명과 확장자를 조합하면서 목록 검사가 찾는 전체 파일명 참조가 사라졌다. 2차 실패 지점과 마지막 5개를 포함한 이후 16개는 미실행이다.

감독기 exit 1, 정리 PASS, 종료 신호와 정리 오류 없음, 소유 그룹 부재와 잔여 0을 확인했다. 비공개 원본 summary SHA-256은 `1375d4dc1212942f63cc7a585b5d539ddd5cd3cb0a054d2536519e0e4d7c9876`다. 앞선 두 실패와 이번 원본·로그·경로별 지문을 보존했다. 후속 검토 지점은 등록 실행기와 목록 검사의 참조 방식이다. 이번 범위는 결과 게시로 종료하며 보정·4차·후속 인수·통합 CI를 시작하지 않는다.

U7 등록 보정 `5957b56349fad8556262807a30e998238c1e5b06` Tree `f4e2fd158080a650a083e6bed1ebf628033fbaea`의 원격을 대조했다. [독립 소스 판정](../test/fixtures/feature-reviews/0a77c1fd586b60517bc59b49fbbc6f3ef34fc0c02f2324e75e9f6c74ad170d8d.json) 9건과 기존 617건의 연결, 승계 계약 59건을 확인했다. 결속 후 오프라인 등록 검사에서 계획 17.059초, 실패 fixture 17.161초와 실패 전파·후속 미실행이 통과했다. 공식 안정화는 여전히 2/2 실패다. 추가 예산 승인 후 새 게시 후보의 SHA·Tree와 인수 범위를 결속하고 두 실패의 원본 경로와 지문을 보존한 뒤 안정화부터 재개한다.

U7 등록 실패를 격리 dry-run에서 두 차례 관측했다. 두 경우 모두 30초에 ETIMEDOUT·SIGTERM이 발생했다. 두 번째 호출 경로 추적에서 과거 판정의 Git 판독이 3,900회를 넘었다. 원래 공식 실패의 누락된 신호는 소급 추정하지 않는다. 동일 검증 안에서 불변 입력의 반복 판독을 줄이고 HEAD와 입력을 재대조한다. 실패 시 자식별 오류·신호·시간과 출력을 보존한다. [독립 전이 검토](../test/fixtures/feature-reviews/a0a2e440134b217e84b871ea90a7c888de0a040ffa87841f78f9d5e97eb30692.json), 등록 반례 37건과 게시 전 오프라인 등록 계약을 확인했다. 계획 15.568초, 실패 fixture 15.745초로 기존 30초 제한을 유지했다. 게시 후 영향 9건의 소스 결속과 재확인이 남았으며 공식 안정화 추가 예산은 없다.

U7 후보 `8abeb5e9fd1e29e834a92d21d2c798c238c73c73` Tree `8a891bf76762ee05605f9f6c264f167d217a7cc7`. 집중 58·59차의 독립 판정은 ONVIF 19건과 Re-ID 두 구성·HTTP 10건을 확인했다. 일반 종료 22건과 주입 종료 4건의 포트 반환을 대조했다. 공식 안정화 2차 `237d9f216e964e2fa7d4c6fd3c06d04c`의 원본 summary SHA-256은 `ce9323b4702a89c8bd9bce03040742fd59232ae23d252d4dd336f2715e59649a`다. 분석 저장소 기동 135회 중 정상 종료 87회와 주입 후 복구 48회를 확인했다. 사전검사·빌드와 앞선 45개 검사는 통과했다. 46번째 `v450-registration`에서 내부 72건 통과 후 dry-run 자식의 `plan exit null`로 실패했고 5개는 미실행이다. 46번째 검사 30.964초와 자식 제한 30초가 가까우나 원본에 자식 error·signal이 없어 원인을 확정하지 않았다. 감독기 exit 1, 정리 PASS, 잔여 0이다. 두 실패와 소비를 보존한다. 등록 검사와 전이 소비자를 조사하고 기존 제한 안에서 보정·반례·독립 판정을 마친 뒤 추가 공식 안정화 예산이 승인된 경우에만 새 후보에서 재개한다.

U7 종료 판정 보정 `24372e035ce7a61a044781bc4ff7ca33d758cc47` Tree `b225202749cc986e31030360330bf8e96f3f5a98`의 게시를 확인했다. [독립 소스 판정](../test/fixtures/feature-reviews/ae43ce677c2a034d351769420bf00c44c5da516bfc2f427c1af4fe75a8322bf7.json) 11건을 연결했다. 현행 626건의 원장 대조와 Inventory 연결 검사 9건이 통과했다. 실제 종료·복구 결과와 공식 인수는 별도 판정한다.

U7 안정화 후속 조사에서 ONVIF 원자 저장·분석 저장소 내구성·Re-ID 검사가 종료 코드를 누락하거나 강제 종료 뒤 계속할 수 있음을 확인했다. 각 소유 자식의 정상 종료와 두 포트 반환을 요구하고 주입 종료 86은 복구 결과와 함께 별도로 판독한다. 최초 오류와 정리 오류, 실패 자료를 보존한다. 종료 반례 10건·녹화 격리 25건·스크립트 13건·주석 검사 통과, 별도 검토가 Tree `306c8d80dcf2cc9f5f515d23ac87db596d38b6a3`를 승인했다. 제품·배포 입력은 동일하다. 615건을 승계하며 게시 후 11개 소스 판정과 실제 검증이 남았다.

U7 안정화 보정 게시 `9b90ff6a9533e613d80599408669dfea66124719` Tree `c8cfc4788728acc696b538a45b4854b11b456c1a`. 원격 대조 후 [독립 소스 판정](../test/fixtures/feature-reviews/1ceaacba99ac034295edd5f3473a61b094113292f369f035e477076063ea82e9.json) 8건과 기존 616건의 연결, 소유자 7건·영역 8건·승계 반례 59건·Inventory 18건을 확인했다. 최초 실패 원본 14개의 이전 경로와 보관 경로를 비공개 실행 기록에 대응시키고 이동 전후 바이트 지문을 대조했다. 공식 안정화 2차는 미실행이다. 세 HTTP 검사의 강제 종료 오판 가능성을 함께 보정하고 실제 영향 검증 후 진행한다.

U7 공식 안정화 최초 실패. `36a13ae0233b0ad1e9ae6ce67fe1b1ff2bc4816d` Tree `274e9e6176d51f6f57cfd424f2e9d4c18b9f30a2`, 실행 `9c5679b5dc454e48938834c4cb2eae0e`, 원본 summary SHA-256 `a8b92f3f8f1375cb67f9c21b8ea75f2621d26e76e62dfca87571539446f95588`. 사전검사와 빌드 후 gate 10 ONVIF 저장 판정 6/7, 이후 미실행, exit 1, 감독기 정리 성공과 잔여 0을 기록했다. 이전 단일 문자열 검사와 과거 소유 파일 전체 지문 비교를 조사했다. 실제 수동 저장의 양쪽 전송·편측 복구 및 과거 Git 원본과 현행 영역·소유 판정을 연결했다. ONVIF 7건, 채널 16건, 과거 두 모드와 주석 검사를 확인했다. 별도 소스 검토는 후보 Tree `d01321ea8f294472fe620f66baab853732b2509d`를 승인했다. 제품과 배포 자산이 같아 두 플랫폼은 기존 관측 범위에서 승계한다. 게시 후 8개 판정과 현행 두 모드, 영향 검증이 남았다. 최초 실패는 그대로 소비한다.

원장 보정 `9053820c288faa1f76f932d1b54e4c15a17c6115` (Tree `79b56d1b2e9c6464fb6a4a41ee0cce18a44ccd3b`)의 원격을 확인했다. [영향 5건의 독립 소스 판정](../test/fixtures/feature-reviews/a1e36f2ed7a4d74ab522e9cf651617292e36d7d66b6046edd80bb631898c8859.json)과 616건 승계로 621건이 소스 적격이다. 역사 계약 59건, Inventory 18건과 범위 검사 9건이 통과했다. 범위 1,004건의 누락은 0이며 실제 실행 판정은 별도다. 격리 checkout에서 실제 판정 인덱스·실행기 및 반환 직전 기능 정의를 바꿔 거부를 확인하고 복원 후 다시 통과했다. 동시 검사 중 같은 세 판독은 40.19초, 0.22초, 0.20초였고 종료 대조까지 81.86초였다. 최초 및 종료 검사를 유지했다. 앞서 취소한 두 검사는 이 결과로 마감한다.

게시 후보 `cab4375ca0b0890b751459ed75ed2d50aaa0ea01` (Tree `680ae582657982a5b6c3c2e66e4697b6ec2fdd8e`)에서 집중 56·57회차를 실행했다. Lab에서 선택 규칙과 탭 상태, 연속 메타데이터, 사건 42건의 대표 이미지·상대 시각·VP8 판독을 확인했다. Source Registry에서는 자산 요청 전후 49개 조회 결과, viewer 거부 73건, 일괄 변경의 부분 실패·재시도·복구를 확인했다. 두 제품과 감독기는 exit 0이며 소유 자원을 반환했다. 비공개 독립 판정 `5057e3ab18a9e4e576d2d03e6823c5b3f2678f064140c1b4ef3d1d74a0339127`과 정정 `e597fd791a452cedb393a3bc7914d5d62c0bae59dab81588a306f5ecb5327ce3`을 함께 보존한다. 직접 관측한 L2 범위에 한정한다.

같은 검사 안에서 확인한 동일 입력의 Git 이력 판독을 재사용한다. 행별 파일·모드·경로·HEAD·정책 대조와 종료 독립 재판독을 유지한다. [신뢰 코드 검토](../test/fixtures/feature-reviews/635e514c2fdb3e5cfdb10c3fdd44555fd7ea0473d97b946fdee72b82f96ddd99.json), 변조 반례 포함 등록 계약 37건과 전체 주석 검사를 마쳤다. 영향 5건의 게시 후 판정, 비용 실측과 Inventory·범위 검사가 남아 있다.

관측 보완 `f48aa7dd73c1cea1f0c3da63bf16bf8bfe32d062` (Tree `ca463f9e60639e398cf018f14820e6a8d3b599e9`)의 원격 일치를 확인했다. [영향 기능 120건의 독립 소스 판정](../test/fixtures/feature-reviews/935735b6453a0459741a71eb30d2e3c37ca53bf841fd8c96c00ddff80bacb7c7.json)을 연결해 621건의 소스 판정과 원장 대조를 통과했다. 역사 계약 59건과 현행 수명주기 검사도 통과했다. Inventory·범위 재검사 중 같은 묶음에서 원장을 세 번 대조해 각각 31.14초, 19.94초, 20.27초를 관측했다. 동시 실행 중의 측정이다. 안정화에서 남은 역사 383행의 반복 비용을 조사하기 위해 두 오프라인 검사를 exit 143으로 취소했다. 원본을 보존했고 두 검사 모두 완료가 필요하다. 다음 작업은 보완한 API의 집중 관측과 원장 중복 판독 해소다. 공식 실행 소비는 없다.

원격 후보 `d7ab56bf9a9cfaa525b3afcb16939a32a27f3bd0` (Tree `93f1895334737b42f7fdaaa6a91a504bb417a1f6`)에서 제품 바이트를 대조하고 격리 API를 집중 실행했다. 54회차 Lab 응답 79건, 55회차 Source Registry 응답 130건을 관측했다. 두 서버 모두 강제 종료 없이 exit 0이며 소유 그룹·포트·임시 경로 반환을 확인했다. 직접 관측의 비공개 독립 판정 원본 지문은 `8749ab1537f70c89c1946fe687d86d34e34ed7ec7cff9401ce89bde41cd5a7aa`이다. 실제 관측 범위에 한정하며 공식 인수는 남아 있다.

선택 규칙·연속 메타데이터·권한 거부·부분 복구·자산 요청 전후 비교와 사건별 대표 이미지·디코딩·방향별 실측을 보완했다. 최초 Inventory 검사에서 과거 분류 본문의 버전 대조와 변경 중인 신뢰 입력 결속이 실패했다. 역사 본문을 보존하고 현행 승인 표와 정의에서 목표를 판독한다. 기존 분류 검사 두 건을 등록해 현행 621건 중 501건을 승계하고 120건을 새 게시 대상에서 심의한다. [신뢰 입력 독립 검토](../test/fixtures/feature-reviews/64e24340e9181e585d2c50a4e5dffd8bebb4c1eea74f6738d3bcd6f075f1336c.json)를 결속했다. 전체 주석, 등록 계약 36건, 장시간 실행기 계약 11건, 스크립트 목록을 통과했다. 이전 사건 원본 42건과 네 저장 사례를 재판독했으며 새 실행으로 계산하지 않는다. 게시 전 원장 대조는 공유 입력의 현행 독립 판정 대기에서 거부됐다. 여기에 의존하는 Inventory와 범위 검사는 각각 exit 143으로 취소했고 원본을 보존했다. 게시 후 개별 판정을 연결하고 재검사한다.

관측 보완 커밋 `1f6f1db7ba3036b3d880ade0dffc7b88304c7edb` (Tree `64a7a2f486d2df195628c420626fa5bff1ef9f95`)의 원격 일치를 확인했다. [신뢰 코드 독립 검토](../test/fixtures/feature-reviews/8eeb2454583a932ffbc80d0f388e5a25be18a84b17699ba0a751032f55bfa341.json)와 [영향 기능 142건의 소스 판정](../test/fixtures/feature-reviews/fcb6049d5955f5fe90fadbab140bb68873b20874fe4026d2a588c397132e0a5a.json)을 결속했다. 기존 477건을 승계해 현행 소스 619건이 적격이다. 역사적 승인 986건은 당시 원본에 유지한다. 제품과 배포 자산이 같아 앞선 두 플랫폼의 해당 관측을 승계한다. 현행 등록 계약 36건을 통과했다. 인수 묶음 오프라인 재검사에서 39건이 통과했고 수명주기 입력 1건의 전이 누락이 남았다. 게시 전후 원본과 [추가 독립 판정](../test/fixtures/feature-reviews/ac2a0980d3331ae544e5f0b13700c262bd0e671f9fea369dd8eaa2b0f2b63948.json)을 기존 선행 관계에 연결했다. 실패 항목을 포함한 공개 UI 사전검사 6건을 다시 통과했다. 나머지 적격 결과는 승계했다. 실제 네 영역의 기능별 정상·오류·경계 판정은 남아 있다.

U7 게시 후보 `ce1650dd09e78af853b1a17567abd04f2c87f8c9` (Tree `e5ce0d1afc380e70e7e4e8cd5e3104ee77dc106c`)를 실제 원격과 대조했다. macOS arm64 두 번째 깨끗한 빌드와 대표 흐름은 정상 종료했다. 집중 40회차에서 로그아웃 뒤 401과 영어 복귀 링크를 확인했다. macOS는 최초 실패를 포함해 2/2를 소비했다. Linux amd64는 Apple Silicon의 Docker 에뮬레이션에서 첫 묶음 1/2을 사용했다. 새 빌드와 배포, HTTP 25건, 자산 6개, RTSP 디코딩과 컨테이너 정상 종료를 독립 검토했다. 실제 amd64 하드웨어와 Linux 브라우저 판정은 포함하지 않는다.

집중 40~52회차의 18개 영수증과 42개 사례에는 검색 상세 중복 관측이 있다. 제품과 감독기의 종료 코드 0과 소유 자원 반환을 확인했다. 실행 당시 지문이 없는 PNG 26개는 보조 자료로만 사용했다. 53회차는 원본 34개를 보존하고 종료 후 4개 기능의 추가 조작 5건을 독립 판독했다. 수집 원본은 그대로 두고 해당 후보의 영수증을 별도로 결속했다. 진행 중인 작업 트리를 읽은 첫 결속 오류를 보존하고 당시 Git 원본에서 대조했다. 이 관측은 공식 전체 UI 합격을 부여하지 않는다.

공식 횟수 사용 전 조사에서 API 응답과 제품 종료, 장시간 하위 관측의 누락을 확인했다. 오프라인 계획 검사의 최초 실패는 저장소 외부 브라우저 기록 모듈 누락이었다. 당시 동결 지문과 일치하는 수집 코드를 저장소 안에 연결했다. 전체 계약의 첫 검사에서 UI 수집 재현 명령과 종료 조건의 이전 표현, 소스 준비 자료의 이전 버전, 변경 중인 신뢰 입력 결속이 실패했다. 공개 준비 기준은 v4.0.0으로 유지했다. 계획 검사와 두 준비 경로의 저비용 재검사를 통과했다. 실행별 원본과 검토 반환, 소비 기록은 비공개 U7 작업 기록에서 관리한다.

U7 macOS arm64 첫 인수 묶음은 `a367c3e2091564037079a378e72679dbee63e737` (Tree `6e69d3b63859c09891c9f17f37b44a0f91758bc3`)에서 실패했다. 새 빌드와 SDK 대조 후 대표 흐름을 집중 39회차로 함께 기록했다. 실행 `9a6b713d4be74a5f8f10a2c672fb1b2c`에서 로그아웃과 검색 상세 재요청은 각각 302·401이었다. 최초 실패는 `search_detail_browser.mjs`의 재진입 링크 대기 30초 초과다. 실패 시점 DOM은 남지 않았다. 이후 비노출 검사는 미실행이다. 브라우저 감독 결과는 exit 1, 잔여 0이며 제품은 exit 0으로 종료했다. 포트·임시 경로 반환과 원본 보존을 확인했다. macOS 보정 묶음은 1회 남았다. Linux와 공식 네 영역은 미소비다.

별도 원인 분석과 오프라인 재현에서 영어 직접 출력이 공통 번역의 `permissions`와 달리 `access`를 쓰는 것을 확인했다. `82f2b44b16c3bf10be3bfaa4d3836cdd7dad50b0` (Tree `59ca33aba0c0bfef6c9eff43cf8358af942d2564`)에 제품 문구를 복원하고 브라우저가 실제 경로·문구·언어를 구별해 기록하도록 했다. 대기 상한은 유지했다. 네 화면에서 언어 전환과 401·403, 기존 내용 제거·미디어 반환을 확인했다. 예상 불일치 원본과 보정 후 오프라인 25건·관련 31건, C++ 구문·주석, 수명주기 59건과 현행 결속을 대조했다. 게시 전 독립 원본 지문은 `26b0d4b84dc88c725adc64e089aea4a1fa226b72f83657922c9141420f84ad0e`이다. [공유 입력 253건의 영향 판정](../test/fixtures/feature-reviews/be3d61f46f49fd10bd9f89a421e6ddf24f74b52e26cfde7f62e34dbff81e79ee.json)과 승계 357건은 소스에 한정한다. 다음은 새 게시 후보에서 실제 검색·권한 회귀와 영향 조작을 집중 확인한 뒤 남은 플랫폼 및 공식 인수를 수행하는 작업이다.

U7 공식 관측 보존 후보 `2469fb92ebed9632ca1602d47b62c38070269adf` (Tree `6f7437a61457d2b7d2263ef31bc55415df7b16e1`)를 원격과 대조했다. [신뢰 입력의 독립 검토](../test/fixtures/feature-reviews/d0b51fed084b3329b4e72f90db586ed5d733a40c8a7ad3a9166fb3da51df3237.json)와 [영향 기능 28건의 소스 판정](../test/fixtures/feature-reviews/97ed76882ae11dcaa55dada7a00a9cbff7a3391c037326464c71477d12b65f44.json)을 연결했다. 582건은 승계했고 OPS-168·SAFE-201을 포함한 현행 610건의 소스 결속을 확인했다. 986개 역사 판정은 유지했다.

장시간 성공 단계의 선별 측정과 원본 지문, 제품별 종료 원문을 보존한다. 종료 후 전체 영역 판독은 감독기 원본, 반복·실측 시간, 정상·오류·경계 좌표와 다른 영역의 보완 근거를 대조한다. 사라진 stdout 전체는 지문으로 복원할 수 없다. 집계로 개별 조작·화소를 판정하지 않는다. 격리 등록 검사의 첫 실패는 측정 라이브러리 복사 누락이었다. 원본을 남기고 격리 입력을 보정했다. 등록 36건, 실행기 10건, 측정 12건, 무결성 20건, 공개 UI 사전검사 6건, 역사 수명주기 59건과 현행 결속, 감독기 오프라인·주석·링크 검사를 통과했다. 과거 30분·120분 형식 대조의 새 종료 필드는 모의 입력이다.

실제 인수는 미실행이다. 다음 게시 후보에 120분 필요성과 사용자 승인 범위를 연결하고 플랫폼별 깨끗한 빌드·기동·대표 흐름을 확인한다. 공식 424건과 직접 대응하지 않는 현행 조작 44건은 같은 후보의 집중 관측을 함께 판독한다. 영역별 실측과 종료 후 독립 판정, U7 통합 CI가 남아 있다.

U7 집중 38회차에서 37회차의 빈 목록 원인을 확인했다. 보완 자료가 채널 번호를 스트림 키로 사용했다. `ba84a7a628fbdea6b10d2a47a3491b52260b19d0` (Tree `7e438f124de3be9314f34308bdb6841d6fb798cd`)에서 보완 사건에 실제 소스·채널과 정규 스트림 키를 연결하고 스냅샷·클립 경로를 맞췄다. 일반 사건 생성 경로는 유지했다. 오프라인 37건, 주석 검사와 자료 생성 예행을 통과했다. [22개 독립 소스 판정](../test/fixtures/feature-reviews/34fa8bf39358f0bc476548cb31d0e17f4fb7ea47048126883e2ff6b2dc3ec615.json)을 결속했다.

격리 실행 `1aed5ec477e048509980afd68664f8aa`에서 같은 Intrusion 사건을 Dashboard와 Events에 표시하고 선택했다. viewer의 여섯 거부 응답은 403이었고 관리자는 원본 연결과 바이트를 확인했다. 신호 없이 종료 코드 0을 얻었고 그룹·포트·임시 경로 반환을 확인했다. 비공개 독립 판독 `90f1a8f481b11a08580b6970c2bf83abf3eca7148bb1d22ee7855d70de882330`은 원본 34개와 화면 7개로 조작 5건을 대조했다. 전체 DOM 속성과 HTML 거부 본문은 실행 중 검사 후 요약·지문만 남아 사후 판독이 제한된다. 공식 인수 소비는 0회다. 다음은 공식 실행의 측정값 보존과 영역별 독립 판정 연결이다.

U7 집중 36회째는 `b556e35b152231f3269851626c43631138b150e3`에서 UI-023 한 건을 진단했다. 격리 operator가 VLM 선택과 저장을 수행해 PUT 200과 재조회, 조작 판독이 통과했다. 재시도는 없었다. 종료 검사와 별도 확인에서 소유 그룹·포트·임시 경로 반환을 확인했다. 축약 요약에는 제품 exit 숫자가 남지 않았다. 원본 요약 지문은 `26b7b7ae6366c4a3d3bca7ea699a3921f67737ed52efc81909aa3438e89f9c14`이다.

보완 수집기 `ea6ffcdc1e9e3a5feb210beb42c4462dd7af0c76`의 독립 판정은 21건 승인, U7 공유 런타임 변경 경로 누락 1건 보류였다. 원문 지문 `440b361dc75ff2ed8f24ccd9f164b7ec8bfdd7a096d173a6e788e06e43e18aa8`을 보존했다. 등록·캡처·감사 필터·종료 중 최초 오류 보존을 검토하고 누락 경로를 `0b5cf900d22a1bc6477556c7785f14ce7c2881a0` Tree `7dadb5caee1dab59d1038d050319b99417a1179f`에 반영해 원격을 확인했다. [보정 후보 22건 판정](../test/fixtures/feature-reviews/e4e11f410c319ddd32123654a018b68c203a1805e41361375e62253c5e304052.json)과 기존 586건의 원장 결속, 오프라인 4건과 영향 회귀 49건, 주석을 확인했다. 비공개 실행 경로 대조의 최초 오류는 예약·기동 전 상대 경로 비교였고 정규화해 해결했다.

집중 37회째는 보정 후보에서 SRC-032 두 조작, RULE-104 승인 대기 초안 이동, EVT-061 교정 저장, SAFE-041 감사 조회의 원본 28개를 수집했다. 제품 exit 0, 신호 없음, 소유 그룹·포트·임시 경로 반환과 캡처 5개를 확인했다. 독립 판독 지문은 `e1c2830227f22718bef054851a0479e483f90563cfc77659a08c7349a233fb9f`이다. viewer의 운영 경로 거부는 확인했으나 최근 사건이 비어 있었다. 다음은 같은 사건이 표시될 때의 비노출과 미관측 전송 경계, 공식 실행 원본 보존과 기능별 판독이다. 두 집중 실행 모두 공식 인수 소비는 없다.

U7 실제 UI 조작 계측을 `393f49b1c2f2d26b5d8cda6a81206a1dd89142f0` Tree `6a4ed91650786f70aa330481f2da6527b3c8da61`에 게시하고 원격과 대조했다. 최초 진입 뒤 역할·경로가 달라지는 조작은 세션과 브라우저의 주 조작 관측, 원본 추적과 Policy 행을 함께 대조한다. VLM 선택·입력과 연동 준비 완료를 실제 화면에서 기다리도록 수정했다. [신뢰 소스 검토](../test/fixtures/feature-reviews/8af6b7cb62644bba758338fbf4fd7010d906f44aec6189d83ad730b5312fe737.json)와 [게시 후보 22건 판정](../test/fixtures/feature-reviews/7332384ad1d68a87f047d953d1d12dc02ed27b12b25b63724f9a3c176e1830ea.json)을 연결하고 기존 586건과 함께 원장을 확인했다.

등록 초안은 SAFE-202·OPS-169 누락으로 거부됐다. 최초 native 계약 실패는 UI-031의 과거 단일 요청 위치였다. 승인 당시 요청을 보존하고 현재 병렬 요청의 첫 응답·취소 확인·화면 전달과 반례를 대조했다. native 계약 64건, Policy 32건, 무결성 20건, 공개 UI 사전검사 6건, 과거 수명주기 59건과 현행 소스·정리, 링크·주석 검사가 통과했다. UI-023 선택 계획은 미실행이다. 이 변경의 제품·공식 실행 소비는 없다.

U7 VMS-ACCEPTANCE를 `084d7641acd05aec631c38c9994cd5738151a9cf` Tree `91ff02f06faead35b3e24b81c008c44ff568e094`에서 원격과 대조해 재개했다. 이전 active 기준·대기열·집중 35회·공식 각 0회와 최초 실패는 유지한다. 비제품 상태 도구의 오프라인 회귀는 같은 단위에서 기준 변경, 경계 직전 허용·경계와 초과 시 보류, 짧은 창 제외, 명시 재개와 비공개 중단 이력 보존을 확인했다. 상태 계약 14건, 문서 계약 325건, 링크와 변경 주석 검사가 통과했다. 실제 재개에서도 원래 단위와 기준을 유지하고 변경한 주간 기준 및 차단 해제를 확인했다.

현행 UI 438건 중 기존 424건과 ID가 같은 397건은 조작과 판독을 대조해야 한다. 정의상 주 조작 역할은 397건 모두 일치하고 화면은 394건이 일치한다. RULE-104의 규칙 도착, EVT-061의 검토 저장, SAFE-041의 검토·감사 경로는 별도 실제 관측이 필요하다. 추가 41건에는 별도 실제 근거가 필요하다. 기존 전용 27건도 유지한다. 17개 기능의 독립 검토와 연결된 집중 영수증 31건에서 참조 파일 지문을 확인했다. 현행 적격 여부는 별도 판정한다.

U7 실제 UI 수집과 종료 후 판정을 `8eb4aed81d91dd4be4ccc0e69be20f64a5ac1b36` Tree `76ccb3e265661242e00d46956fcdf1b07100f529`에 게시해 원격과 대조했다. [실행 절차](manual-ui-fulltest.md#감독-종료-후-실제-ui-판정)에 따라 수집도 공식 한 회를 소비한다. 감독기·런처 구현과 별도 원인 조사에서 확인한 조기 PASS 문자열, 조작 원본과 환경 연결 누락을 함께 수정했다. 수집은 기존 latest를 유지하며 단독 합격이 불가능하다. 종료 후 게시된 검토와 원본을 재판독해야 한다. [11개 도구 전이](../test/fixtures/feature-reviews/58ed7cb45d75f865a073bb73c791cdaaae71b3420e1ba644d675d262fb7287d4.json)와 [38건 소스 판정](../test/fixtures/feature-reviews/d0a2c7f6b857a410eae0bac2bf159d48586030374358ee5f5d7996b4fe86eb62.json)을 연결해 606건과 원장을 대조했다. 등록 초안의 OPS-179·SAFE-212 누락과 게시 전 독립 판정 대기 중 원장 거부를 보존했다.

격리 CLI의 임시 경로 첫 실패를 보정했다. 모의 런처 최초 exit 1은 샌드박스의 프로세스 조회 거부로 종료 미확인이었다. 사후 소유 그룹 부재를 확인했고 동일 계약 재검사 26건이 통과했다. 감독기 오프라인, 최종 무결성 19건, Policy 32건, 현행 등록 30건, 문서 313건, 링크·주석과 공개 UI 사전검사 6건, 수명주기 역사 계약 59건과 현행 소스·정리가 통과했다. 격리된 424건 합성 원본을 다시 읽고 적격 거부까지 확인했다. 실제 합격과 릴리즈 통합은 미확인이다.

U7은 17/18에서 후속 지시를 기다린다. 집중 누적 59회, macOS 2회, Linux 1회를 소비했다. 공식 안정화는 추가 승인 1회를 포함해 3/3회 모두 실패했다. 30분·120분·실제 UI와 U7 CI는 각각 0회다. 공식 인수·통합 CI와 최종 방법론 반영이 남아 있다.

U7 VMS-ACCEPTANCE는 미발행 후보의 버전과 인수 입력을 `e64cb711e5ac0370793260cf1dfedc47a52d5873` Tree `762d095273620d47c20ef28c6430e9394b489ce0`에 맞춰 원격과 대조했다. 서명 태그·첨부·승인 main 확인을 다음 버전에도 유지하며 과거 발행 관측은 보존했다. 후보 전 검토 원본 `11ddf52a`, 게시 후 19건 [독립 소스 판정](../test/fixtures/feature-reviews/e96a1b0a0b4fe98f90f6f15946e55da8b25843c91ff548a8e3dd98ca7acfacc6.json)과 기존 585건을 대조했다. 최초 자산 문구 누락과 OPS-041 등록 누락을 보정했다. 로컬 메타데이터 3건, 자산 10건, 문서 계약 336건, 릴리즈 관련 169건, 정리 도구 8건, 링크·주석 검사를 통과했다. 공개 UI 사전검사와 수명주기 첫 실행은 각각 exit 1이었다. 표시된 workflow는 그대로였고 CI 검토 입력 중 마감 도구가 변경됐다. [기존 지문과 후속 독립 검토](../test/fixtures/feature-reviews/c9d866b0ea80f33ffa32862ae9d208a7de9b1c1a41a3ae56b18ebaaab8d29e9e.json)를 연결했다. 비공개 결속 도구 첫 시도는 함께 보관할 현행 판정 파일을 미예상해 쓰기 전 중단했고 해당 파일만 확인해 재개했다. 재검사에서 공개 UI 사전검사 6건, 수명주기 역사 계약 59건과 현행 소스·정리가 통과했다. 전체 Inventory는 U7 통합 CI에서 확인한다.

기존 Docker Desktop을 기동해 로컬 엔진을 확인했다. 두 플랫폼 깨끗한 배포, 안정화·30분·120분·실제 UI 인수는 모두 0회다. U7 통합 CI와 최종 판정은 남아 있다. 버전 정렬 당시 실제 UI 실행 중에 종료 후 독립 증거를 먼저 요구하는 순환 의존을 확인했다. 원본 수집, 정상 종료, 독립 검토와 최종 적격 판정을 구분한다.

**U6 통합 마감.** 원격 `11d299b38d60cab48f6ad147dfb2379f6fb1d65c`·Tree `e08e2b791e1346166dd1b13254f588f74045f7b2`의 [Preflight 1차](https://github.com/dhseo90/MediaServer/actions/runs/47190883108)가 성공했다. 기능 목록 대조를 포함하며 공식 판정기도 같은 run의 의존 작업 진행을 허용했다. 승인된 checkpoint는 유지한다. 안정화·30분·120분·전체 실제 UI와 플랫폼별 깨끗한 배포는 이 결과에 포함되지 않는다.

**U6 연동 2차 집중 검증.** 원격 `cc5e69010e828ce006d068af544ba7f852ee931e`·Tree `27131a4e7053763ebe8fdee1cc9416a0525f4f89`의 [실제 판정](../test/fixtures/feature-reviews/81bfd022ef0d39e600eb3363a649c6e1c0d19960d33297d6f515feb5070f4f2d.json)을 연결했다. 격리 빌드 후 15.83초 동안 세 역할을 확인했다. 관리자 후보 전환·동의 초기화, 비활성 프로필 저장 후 주입한 503에서 재조회·삭제, 로그아웃 후 401과 화면 폐기를 확인했다. 운영자 알림은 빈 대상 400 후 입력을 유지했다. 저장·목록·모의 전송 두 종류·503 복구 후 시도 이력과 화면 모두 2회·750ms였다. 대상은 가려졌고 viewer의 두 페이지와 두 API는 403이었다. 정상 종료 exit 0, 저장 종료 +28.229ms와 정리를 확인했다. 현행 602개 소스 판정과 해당 세 사례 결속을 대조했다.

320~1600 다섯 폭에 언어·테마를 나눠 25장을 확인했다. 일부 삭제 문구는 줄이 바뀌며 긴 편집값은 입력 칸 안에서 이동해야 한다. 인접 진단에는 번역되지 않은 문구가 남는다. 외부 공급자 호출·실제 발송은 수행하지 않았다. 첫 실패는 그대로 유지한다. U6 통합 CI와 U7 공식 인수는 미완료다.

**U6 알림 재조회 보정.** 원격 `d20b2d80664a95298d0f6f2b0d09aab1219a1a17`·Tree `51aba7f5e9334369a9b14b29bbb21760fe8ec5c6`의 [독립 소스 판정](../test/fixtures/feature-reviews/d1e8c9ec9fe7efb1076638f199511362abd22f08435641880155738c41324c8d.json)을 연결했다. 저장 행에서 각 중첩 키를 먼저 읽고 없으면 이전 평면 키를 읽는다. 형식이 잘못되면 해당 값은 기본값을 쓰고 정수 범위 제한은 유지한다. 이전 시도는 다시 쓰지 않는다.

기존 기능 21개의 현행 영향 등록을 포함해 60개를 검토했고 542개를 유지했다. 판정 602/602와 변경된 역사 입력 두 곳·공유 UI 사례의 소비자 결속을 확인했다. 집중 정적·컴파일 검사 10개, 공개 UI 사전 계약 6건과 수명·승계 계약 59건이 통과했다. 실제 직렬화·재조회 코드를 연결한 오프라인 검사에서 15개 행과 두 ID의 마지막 값, 마스킹을 대조했다. 링커가 중복 rpath를 무시했다. 실제 보정 검증과 U6 통합 CI가 남아 있다.

**U6 연동 1차 실패.** 원격 `1d752cf7e58eb93470d923d7e748512b9536ba92`·Tree `bce5ce5c7990a780a5be1538649738f2f8f69f99`의 격리 빌드 성공 후 집중 검증이 13.81초에 exit 1로 끝났다. 로컬 비활성 프로필과 조회 실패 복구·삭제·로그아웃, 알림 입력 거부와 모의 표시까지 관측했다. 설정 2회·750ms가 저장 ID의 fixture 시도에서 3회·2000ms로 돌아갔다. 별도 원인 조사와 대조한 결과 저장은 중첩 retryPolicy를 쓰고 재조회는 평면 키만 읽었다. 원래 요청·저장 형식과 과거 시도는 유지하며 읽기와 관련 소비자를 보정한다. 이후 목록 복구·viewer와 최종 판정은 미실행이다. 외부 발송은 없었다. 정상 종료 exit 0, 저장 종료 +3.414ms, 소유 환경 정리를 확인했다. 첫 예외와 화면·요청 상태는 원래 실행에 보존했다.

**U6 연동 설정 구현.** 원격 `e8d618b6fbd0e315d54fb13f57e192a30cd91924`·Tree `7e7564348b1334c6ad83cdeb216c0f36287cf050`의 [소스 검토](../test/fixtures/feature-reviews/8157d1408a51fd79365ab06e355ef39fd2bf82b0c16dacfcc31b299aa52195a3.json)를 연결했다. /ops/vlm 후보·동의와 /ops/events 알림 설정의 읽기·쓰기·재조회를 구분하고 이전 요청을 취소한다. 기존 Ollama 검토 문구를 전환할 때 질문과 기록 원문을 유지한다. 영향 318개를 대조하고 263개 판정을 유지했다.

첫 정적 검사에서 모바일 표 변경으로 정확 판독 위치가 함수 선언으로 이동했고 모의 DOM의 텍스트 노드 누락으로 증거 화면 검사가 실패했다(각 exit 1). 열 레이블을 행 생성 후 적용해 실제 평가 셀과 기존 manifest 원본을 유지했다. 모의 DOM과 언어 왕복 검사를 보완한 뒤 49개 검사와 그 안의 오프라인 124건이 통과했다. 첫 독립 검토는 모의 전송 결과의 화면 대조 누락으로 보류됐다. 오류 재현 전에 마스킹·미전송·시도 수를 대조하고 입력 거부와 저장 행 표시를 추가해 구문·주석과 재검토를 통과했다. 현재 판정 581/581, 공개 UI 사전 계약 6건과 수명·승계 계약 59건이 통과했다. 실제 집중 검증과 U6 통합 CI, 공식 인수는 남아 있다.

**U6 Client Dashboard 마감.** 원격 `5cb43f171782961d55297759ee3b659080a6d23c`·Tree `d7800036ae7727685552f1b86ab66f4d11f5a3fa`의 [실제 판정](../test/fixtures/feature-reviews/088034fc462aeba2c70baf6e6058fdf47f0d10340b4506d9e5bd7c95f928bced.json)에 3개 사례를 연결했다. viewer의 허용 뷰 1개, 오프라인 상태와 저장한 합성 이벤트·요약 1건, 상세 포커스와 Live 키보드 복귀, 기존 비교 설정의 편집·재조회·초기화를 확인했다. 접근 요청은 잘못된 입력 400 후 201·승인 대기로 저장됐다. 새 계정과 권한은 생기지 않았고 다른 뷰 조회는 403이었다. 관리자는 미리보기에서 채널을 바꾼 뒤 이전 응답을 해제해도 선택이 유지됐으며 로그아웃 후 401에서 표시를 지웠다.

빈 목록·제공 불가·503·응답 지연은 브라우저에서 재현했다. 복사 문자열은 격리해 확인했고 OS 클립보드 쓰기와 실제 승인·통지는 제외했다. 320~1600 다섯 폭에 언어·테마를 나눈 31장을 대조했다. 저장 이벤트가 보일 때도 활성 건수 미제공과 활성 기준 필터·정렬이 두 언어에서 구분됐다. 좁은 화면은 스크롤이 필요하고 기존 요약에는 영어 상태 용어가 섞인다. 집중 실행 16.40초, 저장 종료 +50.503ms, exit 0과 정리를 확인했다. 원본은 비공개 VMS-CLIENT-DASHBOARD에 있다. U6 통합 CI와 공식 네 영역은 별도다.

**U6 Client Dashboard 표시 보정.** 원격 `81ac3054a4848022b417c5a070b339b437df4e0f`·Tree `ae54d6beeab886df5aa21090fb8091f70adba2de`의 [독립 검토](../test/fixtures/feature-reviews/31573539967ec2d9332b8512d1e67e93f34937e13b88c55122e98c10ed090d38.json)에 카드·필터·정렬과 두 언어의 기대값을 연결했다. 사전 검사 35개, 현행 등록 580건, 공개 UI 6건과 수명주기 59건을 확인했다. 첫 관측의 수치와 종료 결과는 당시 후보에 유지한다.

**U6 Client Dashboard 첫 관측.** `d3e872acf44d7ff5292616b1997924eff198e468`·Tree `b2439b0f807af6dff5be0236f9e3c2600d0bb42a`의 [3개 사례와 반환](../test/fixtures/feature-reviews/c61e750dd8bc22489b2ff862abcddcb74e5b124a53276d62a25b584a25e909bd.json)은 적격이다. 15.81초, 저장 종료 +22.094ms, exit 0과 정리를 확인했다. 25장 중 비교 카드의 ‘이벤트 미제공’이 저장 기록 1건과 모순처럼 보인다. 원인은 활성 건수에 붙인 포괄적 명칭이다. 첫 증거를 유지하고 카드·필터·정렬의 의미를 구분할 때까지 기능 마감을 보류한다.

**U6 Client Dashboard 구현.** 원격 `bcd93ace78bf1a035c839502b5d37fceb61d228a`·Tree `83179dfc6aa4099d53a334fdfeb7ada596242dc2`의 [소스 판정](../test/fixtures/feature-reviews/1565f9f02889c66a87a8a3698e6725c9bfab07c3ab86e59ec3093b613501af87.json)에 허용 목록·상세·비교·기존 이벤트와 승인 대기 요청의 영향을 연결했다. 새 조회는 이전 선택과 응답을 폐기한다. 비교는 선택한 채널과 최대 다섯 곳까지 표시한다. 기존 브라우저 설정은 항목별 폼으로 읽고 저장한다. 표시와 복사의 공개 필드를 함께 선택하며 기존 요약 렌더러와 서버 요청 폼을 사용한다.

첫 독립 검토에서 이벤트 화면의 두 복귀 링크가 기존 Live 검사와 동시에 일치했고 요청 폼·저장 구현의 등록이 빠졌다. Live 목적지와 선택 검사를 유지하고 키보드 복귀, 실제 이벤트 요약 대조와 요청 의존성을 추가했다. 빌드와 사전 검사 42개, 보정 후 43개가 통과했다. 오프라인 123건과 기존 요약·공지·Live 소비자를 포함한다. 비공개 VMS-CLIENT-DASHBOARD에 두 검토 원본과 검사 기록이 있다. 현행 등록·공개 UI·수명주기를 확인했고 전체 Inventory는 U6 CI에 연결한다. 이 소스 판정에서 제품 실행과 공식 네 영역은 미실행이다.

**U6 운영 요약 마감.** 원격 `bd404db0228f7f1e9456532110e4116293f8d328`·Tree `3d1ec255efbfa4862a51f2698f08ad752c4b9e41`의 [실제 판정](../test/fixtures/feature-reviews/31bb6bc5fdd97e65edabd7b58d95aebb6051b588529440b8c25e4245d443734d.json)에 3개 역할을 연결했다. Home의 채널 4개와 룰·사용자 수를 대조했다. 시청 중 새로고침에도 영상이 계속됐고 종료 후 세션·구독 자원·분석 탭과 별칭이 반환됐다. 그 시점의 등록 스트림 수는 응답과 같은 1이었다. 운영자는 사용자 조회 403과 대시보드 재조회를, viewer는 화면·API 6곳의 403을 확인했다. 관리자 진단 이동은 인시던트 검색어를 유지했고 로그아웃 후 401과 로그인 이동을 확인했다.

실제 최근 이벤트는 0건이었다. 빈 소스, 상충하는 보조 수치, 개별 503과 지연은 격리한 응답으로 재현했다. 320~1600 다섯 폭에서 언어·테마를 나눈 32장을 대조했다. 좁은 화면은 스크롤이 필요하고 기존 상세 진단에는 영문 용어가 섞인다. 320px에서 기존 대시보드 새로고침 아이콘 폭은 약 22px로 좁다. 이 폭의 터치 조작은 미확인이다. 집중 실행 18.91초, 저장 종료 +24.019ms, exit 0과 정리를 확인했다. 원본은 비공개 VMS-OPS-DASHBOARD에 있다. U6 CI와 공식 네 영역은 이 결과로 대체하지 않는다.

**U6 운영 요약 구현.** 원격 `4f659c8cdfc76f8897e5a5f4d64c653295f528c3`·Tree `74ae08889c3f964be2a3fe4e054997781ee1ee4f`의 [소스 검토](../test/fixtures/feature-reviews/c4fc5e1972ebefc923d5fd5d0102be0930ffce959b52329a94da3e49b6b13c99.json)에 변경 영향과 승계 범위를 연결했다. Home은 구성과 시청 상태를, Dashboard는 소스와 최근 최대 5건을 보여준다. 실패와 빈 목록을 구분하고 새 판독 전에는 이전 진단을 숨긴다.

첫 검토에서 운영자 새로고침 미실행과 추세의 0 대체를 발견했다. 해당 역할의 직접 진입과 재조회, 룰 목록 실패, 실제 표시 비율을 검사하고 EVT-048 추세와 독립 기대에 명시적 0과 누락 반례를 반영했다. 사전 검사 38개와 보정 후 41개가 각각 통과했다. 후자에 오프라인 118건과 기존 정확 판독 계약 67건을 포함한다. 과거 공유 어댑터 영향 표는 재계산과 동일하다. 현행 등록·공개 UI·수명주기를 대조하고 전체 Inventory는 U6 통합 CI에서 확인한다. 최초 보류와 두 검토 원본은 비공개 VMS-OPS-DASHBOARD에 보존한다. 실제 브라우저와 반환, 공식 네 영역은 이 소스 판정에서 미실행이다.

**U6 A 기록 검토 마감.** 원격 `47e9ff430500d24efa9cd5242422fdd51143fcde`·Tree `9c8e821cc480a32ee45f9a1c7f108e4d4bf8cbc8`의 [독립 판정](../test/fixtures/feature-reviews/fc0d510a8d5e0d2961105b896787c59134026aadf008d2b2f089a63687da6d10.json)을 결속했다. 2차 실제 2사례(25.74초)에서 원본 패키지 ID와 8장 PNG·표본, 명세 확인과 양 끝의 오른쪽 관계 지지·관측 누락 시 근거 부족을 대조했다. 서버 접수 후 응답을 보류하고 다른 화면과 패키지를 거쳐 돌아와 실행 요청 1회로 같은 작업과 결과를 복구했다. 검색에서도 저장 결과를 다시 대조했다. viewer의 조회·이미지·생성 403과 로그아웃 후 401·표시 해제를 확인했다. 저장 종료 +32.175ms, exit 0과 정리를 확인했다.

취소 요청보다 저장이 먼저 끝나 DELETE와 재조회 모두 완료였다. 취소가 먼저 끝나는 분기와 진행 중 재진입은 오프라인 반례로 확인했다. 실제 검증은 격리한 기존 A 패키지를 사용했으며 검색에서 A 패키지 자체를 새로 만드는 흐름과 모델 추론은 제외했다. 320~1600 다섯 폭에 언어·테마를 나눈 24장을 확인했다. 320px 한국어·영어 모두 대상 이름공간이 끝까지 보이고 관계 설명을 읽을 수 있다. 좁은 화면은 세로 스크롤이 필요하다. 현행 결속 578/578, CI는 U6 통합으로 이연했다. 공식 안정화·30분·120분·전체 실제 UI는 미실행이다.

**U6 A 검토 화면 보정 게시.** 원격 `abf55022488013f87dc20257ad1e393fbc495e1e`·Tree `fb4ce76030e206a06932f16e51f52e8dcf573246`에서 승인 표가 원문과 같고 게시 이력에서도 검토 입력 생성이 복구됐다. [등록 검사 독립 검토](../test/fixtures/feature-reviews/1adce9d3de818e47d0c11bb55edf91606854d9a4c4077eb1df653950505cf6da.json)와 [14개 소스 판정](../test/fixtures/feature-reviews/f941c955348519cd1c1812566c86de0052372833ba6a3eb3f793f128cba7c5f5.json)을 연결했다. 현행 결속 578/578, 등록 회귀 30건, 전체 Inventory 1,000건, 수명 계약과 공개 UI 사전검사를 확인했다. 실제 보정 화면은 다음 집중 실행에서 판정한다.

**U6 승인 문구 복구.** 화면 보정 `64ee6fa2eea451dad8df7ba796c04704c759b422` 게시 뒤 검토 입력 생성이 exit 1로 중단됐다. 좁은 화면 기대를 승인 표의 설명에도 덧붙여 기존 원문과 달라졌다. 작업 트리에서 원문을 복원해도 모든 조상의 서로 다른 설명을 동시에 요구해 같은 오류가 났다. 두 결과와 복원 전 반례는 비공개 VMS-REVIEW에 보존했다. 해당 후보에는 독립 기능 판정이나 실제 실행을 결속하지 않았다.

승인 표는 직전 원본 바이트로 복원했다. 추가 표시 기대는 기능 정의와 실제 검사에 유지했다. [복구 조건](stream-verification.md#현행-기능-등록과-독립-판정)에 따라 판정이 없는 중간 설명을 바로 복원한 이력을 구분한다. 첫 복구안은 독립 검토에서 부모 판정의 전달 정보와 입력 대조 누락으로 보류됐다. 오프라인 반례에서 잘못된 전달과 바뀐 입력이 거부되지 않는 현상을 확인하고 기존 원본 판정 검사를 그대로 재사용했다. 기존 승인 변경·삭제, 다른 비범위, 미복원 경로와 중간 후보 판정을 거부한다. U6 Preflight의 현행 등록 검사와 전체 Inventory 경로에서 통합 확인한다.

**U6 A 검토 1차 화면 보류.** 원격 `a1f8cdb4c63f3ffd53df9288d6075d943f3e37ee`·Tree `88372b8ab73854c10bf8b7157f03c169f11ab3fe`에서 실제 2사례 자동 검사(23.84초)는 exit 0이었다. 8장 PNG, 명세와 두 판정, 응답 전 이탈 및 단일 접수 복구, 권한과 정상 종료(저장 +30.424ms)·정리를 확인했다. 취소는 저장이 먼저 완료됐다. 독립 검토에서 15장 중 320px 대상 이름공간의 마지막 줄이 잘려 최종 승인을 보류했다. 최초 원본·영수증과 차단 판정은 비공개 VMS-REVIEW 1차에 보존했다.

고정 대상의 비활성 선택 상자에서 줄바꿈과 내부 높이가 충돌했다. 대상과 이름공간을 각각 일반 텍스트로 표시하고 관계 선택명과 전체 설명을 분리했다. 원본 값과 각 줄의 경계·가림을 검사한다. 오프라인 여섯 폭·두 언어에서 긴 이름과 의도적으로 잘린 반례를 구별했다. 실제 변경 화면은 아직 미판정이다.

**U6 A 기록 검토 구현.** 원격 `a405ae2ea823f7e0025fe561d70dde0f8413f970`·Tree `e880800dfbb69aaab8fcea590562964fc2361055`의 [소스 판정](../test/fixtures/feature-reviews/936f217a873c8017c99037fa268dff1903641510de091a88b9cd167534bae625.json)과 [격리 환경 변경 검토](../test/fixtures/feature-reviews/7d2b5696e6c1da662bac78bc36495fdfd7d9bd298726b731f9fcbff28c7817c1.json)를 연결했다. 검색·이벤트에서 A 패키지의 대상·표본, 사용자가 확인한 명세, 작업과 저장 판정, 자료 요청을 한·영으로 표시한다. 판정은 분석 기록상의 관계에 한정한다. 검색 당시 선택 정보는 생성 경로에서만 알 수 있다. 일반 모델 실행 제한을 유지한다.

첫 독립 검토에서 화면 이탈 후 접수된 서버 작업을 잃는 문제로 게시를 보류했다. 기존 목록에 현재 소유자와 패키지의 보유 작업을 추가하고 채널 권한과 취소 가능 여부를 확인한다. 지연된 실행은 명세 대조값으로 다른 탭의 작업과 구분한다. 보유 기간이 끝난 작업이나 서버 재시작 후에는 저장된 결과만 재조회할 수 있다. 최초 차단과 보정 검토, 합성 원본과 응답은 비공개 VMS-REVIEW에 보존했다.

증분 빌드, 기본 채널 네이티브 68건(모델 호출 0), 상태·영향 회귀 115건, 채널 9001 원본과 실제 서비스 응답의 오프라인 재생을 확인했다. 선택 Python 바인딩의 GStreamer 스캐너 경고가 있었다. 현행 결속 578/578, 전체 Inventory와 수명·공개 UI 사전검사를 확인했다. 이 시점에 실제 A 화면은 미실행이며 CI는 U6 통합에서 확인한다.

**U6 증거 패키지 마감.** 원격 `d2db9d8353750af4dfbdf79ee6e4a680dcb2dd37`·Tree `bca354eba87fc22db09137b7103b1a0555ef2318`의 [독립 판정](../test/fixtures/feature-reviews/7a44df96de237cb1d7c3ca698c2cf102418b5dcda0403cbae2054b0b02750d1e.json)을 결속했다. 1차 실제 2사례(21.12초)에서 구조 검색 1초 보존의 서버 201 이후 응답을 보류하고 목록 갱신 뒤 503을 주입했다. 같은 ID를 중복 생성 없이 복구했다. 로컬 SigLIP2 장면 2초 보존도 성공했다. 이벤트에서 둘을 다시 열어 hit·segment·PTS·원본 해시, PNG 길이와 SHA-256, 브라우저 복원 RGB(640×360)와 명세를 대조했다. viewer 목록·상세·자산 403과 관리자 로그아웃 후 401 및 표시 해제를 확인했다. 저장 종료 +45.260ms, exit 0과 정리를 확인했다. 현행 결속 577/577이다.

320~1600의 다섯 폭에 언어·테마를 나눈 15장을 확인했다. 320은 스크롤이 필요하다. 영어 화면 아래 기존 모델 검토 패널의 한국어는 U6 통합에서 확인한다. 실제 대상은 격리된 완전 패키지이며 부분·누락은 오프라인 범위다. CI는 U6 통합으로 이연했다. 공식 안정화·30분·120분·전체 실제 UI는 미실행이다.

**U6 증거 패키지 구현.** 원격 `58608d738d0dfb33efc345938a5c4ea9e3790b2e`·Tree `17b863ed4797746ed8362e43b1088fcf5d6ed9a6`에서 검색·이벤트의 보존 목록과 상세를 연결했다. 선택한 결과·원본, 보존 당시 참조와 현재 상태를 구분하고 표시 정밀도를 넘는 시각은 근사값임을 표시한다. 접근 종료 시 선택과 자료를 폐기한다. [실행 환경의 후속 검토](../test/fixtures/feature-reviews/0a6077a809a54f5921600e5383531a2bf6ee7704acb6e069979819d719852fef.json)는 소유 녹화 루트의 패키지 생성만 추가한다. 외부 검토 제공자는 켜지 않는다.

기존 저장 라이브러리의 오프라인 검사 1,031건을 확인했다. SDK 스캐너의 선택적 Python 바인딩 경고는 비공개 로그에 남았다. 첫 화면 계약 검사는 새 이미지 위치를 찾지 못해 27/28, exit 1이었다. 동일 이미지의 초점과 이동을 유지해 29/29를 확인했다. 첫 독립 검토에서 목록 이동 후 늦은 저장 응답의 ID가 사라져 보류했다. 성공·확정 불명 반례의 예상 실패(exit 1)를 보존하고 일반 이동과 접근 종료를 분리해 30/30을 확인했다. 최종 번들·정적 검사(오프라인 107건 포함), [기능별 소스 판정](../test/fixtures/feature-reviews/5f14f0abb93e2cd512c3e79158146e73c281c37a57e805aefa9eb9023007c7d6.json), 현행 577개 연결, Inventory·공개 UI 사전검사·수명 계약을 확인했다. 실제 생성·재조회·종료와 반환은 다음 후보에서 확인한다. U6 CI와 공식 인수는 미실행이다.

**U6 검색 완료.** 원격 `ab1c5c35a815f0298186ee150cb93f8d4f91316f`·Tree `ddff2d09cd0d6b34329445c6a086d7817a22caaf`의 [검색·상세 별도 판정](../test/fixtures/feature-reviews/869aa8ffef14fd75402b126772578a1d1b9de02dacc28f3e86a05ff6ee3936c4.json)을 연결했다. 2차 집중 실행 24.81초에서 구조화 20+1 순서·같은 스냅샷·첫 페이지 재조회, 실제 로컬 모델의 원본 표본 4개, 두 검색의 취소·주입 503·복구와 원본 해시·디코드(0.1초·1초)를 확인했다. 상세 선택 교체·권한 거부·로그아웃 회귀를 포함해 4사례다. 신호 후 저장 작업 종료 +28.542ms, 서버 exit 0, 포트·임시 자료와 소유 프로세스 반환을 확인했다. 비공개 원본은 VMS-SEARCH의 `focused-ab1c5c35a815-2`에 연결했다.

320~1600 폭에 한국어·영어와 두 테마를 나눠 56장을 대조했다. 1180·1600 장면 화면은 스크롤 직후 선택 행과 제목의 명암 차이가 각각 0이었다. 같은 위치·선택·경계에서 안정 후 201/211과 212/228로 글자가 나타났다. 이번 관측은 그리기와 캡처 시차에 부합한다. 최초 실행의 정확한 원인은 미확정이다. 좁은 화면에서는 세로로 이동해야 하며 각 폭에서 선택 행과 상세를 따로 맞춰 실제 표시를 확인했다. 합성 입력이며 현장 검색 정확도는 판정하지 않았다. CI는 U6 통합에서 확인한다. 안정화·30분·120분·전체 UI 인수는 미실행이다.

**U6 검색 표시 보정.** 별도 원인 검토에서 첫 장면 캡처는 스크롤 직후 그리기 지연과 지속적인 표시 누락을 구별할 자료가 부족했다. 390px에서는 선택 행이 고정 탐색에 가려졌고 좁은 상세의 영문 항목명도 갈라졌다. `011a806093ba`에서 좁은 상세의 이름과 값을 위아래에 배치했다. 즉시 화면과 같은 위치의 안정 화면, 선택 행과 제목을 각각 맞춘 원본을 보존하고 가림·선택·명암과 실제 문구를 대조한다. 기존 공백 두 곳과 정상 비교 영역, 가림 반례를 오프라인에서 구별했다.

[12개 기능 검토](../test/fixtures/feature-reviews/4e4b9937288069b1d3e507d4875f982ee897101f15c6acf5ab21b121b53bdeed.json)와 현행 576개 연결, 번들·정적 검사, 공개 UI 사전검사·수명 계약을 확인했다. 역사 입력과 검토 정책이 동일해 앞선 Inventory 998개 전체 검사를 승계하고 전체 재대조는 U6 CI에 둔다. 공통 상세 스타일의 영향을 받는 두 검색 경로만 실제 재확인한다. 최초 보류는 유지한다.

**U6 검색 1차 표시 보류.** 원격 `b5286c31df1d94639763dfac344865dcbf32aaa4`·Tree `0cd68b2e2621de23e947cdb9489c13479cb9bb12`의 [독립 판정](../test/fixtures/feature-reviews/262ac455a02be4ae14f3e172984801f32c94fe88ce5e6d6de2f04d9a55963cb1.json)에서 상세 선택·재생·권한 회귀만 승인했다. 검색은 기존 소스 판정만 유지한다. 22.96초, 실행기 exit 0으로 구조화 20+1 순서·스냅샷과 첫 페이지 재조회, 로컬 모델의 합성 원본 표본 4개, 취소·주입 503·복구와 두 원본 프레임(0.1초·1초)을 확인했다. 서버 exit 0, 종료 신호 후 저장 작업 종료 +49.679ms, 소유 프로세스·포트·임시 자료 반환을 확인했다. 그러나 26장 중 1600px 장면 결과에 영상만 남았고 320px에서도 목록을 확인할 수 없었다. 자동 성공을 기능 합격으로 집계하지 않았다. 비공개 원본은 `VMS-SEARCH/focused-b5286c31df1d-1`과 종료 관측에 보존했다. 원장의 이전 이벤트 입력 표기는 원문을 남기고 실제 검색·상세 입력과 대조해 정정했다. 다음은 결과 표시와 캡처 시점을 구별하는 집중 확인이다.

**U6 검색 구현.** 원격 `32b20de27e12237471d3479efafdc679e3d647a5`·Tree `e2542abd39291ef85e06f5f6f26336857072edbd`에서 구조화 조건과 장면 범위, 취소, 적용 조건과 실제 사용 색인 표시를 연결했다. 첫 페이지 복귀는 새 조회이며 이후 페이지는 같은 스냅샷을 요구한다. 현재 색인 갱신이 실패하면 현재 상태 표시와 신규 검색을 중지하고 결과가 사용한 색인을 구분한다. 기존 이벤트 화면과 저장·권한·원본 선택 계약을 유지한다.

게시 후 기능별 대조에서 새 소비자의 기존 읽기 경로 네 곳에 대한 승계 연결 누락으로 판정을 보류했다. `642e29b91ba7`에서 해당 경로와 장면 색인 소스 여섯 곳을 정의에 연결했다. 최초 보류는 기존 후보에 보존했다. 공유 실행 환경은 소유한 검색 실행에서만 기존 로컬 장면 모델을 사용한다. [신뢰 입력 후속 검토](../test/fixtures/feature-reviews/339ac7b03b342a109d538252c2b50330836117c6e34683f1d4f7617bab12ec09.json)와 [기능별 소스 판정](../test/fixtures/feature-reviews/8a7d7fef1d50318af8566af3fa6db546c01c73d861d9514242ef7d2c4dcdac22.json)을 연결했다. 첫 검토에서 요청 판별, Shell 기대값, 장면 표본의 독립 결속과 갱신 실패 표시를 지적해 함께 보정했다. 구성 전 캐시 참조, 작업 중 번들 불일치로 인한 빌드와 정적 검사 실패, 범위 파일 생성 전 입력 수집 실패는 모두 exit 1이며 비공개 기록에 보존했다. 구성 후 빌드·검색 계약, 별도 트랙 작성기, 최종 번들·정적 검사 28개(오프라인 102건 포함), Inventory·공개 UI 사전검사·수명 계약을 확인했다. 실제 검색과 변경된 상세 회귀, 종료·정리는 다음 후보에 결속한다. U6 통합 CI와 공식 인수는 미실행이다.

**U5 통합 완료.** 타임라인과 이벤트를 포함한 `8f82172457d319b2406b515bdfa862dba0e17c1b`·Tree `4b4195eaa4c2b51eec9993f07f020e4b9dee55f9`를 작업 브랜치와 승인된 checkpoint에서 대조했다. [Preflight 1차](https://github.com/dhseo90/MediaServer/actions/runs/47113176316)가 통과했고 공식 판정기가 같은 run과 후보의 후속 착수를 허용했다. 재시도는 사용하지 않았다. checkpoint는 보존한다. Inventory의 공유 입력 승계가 여러 행에서 같은 과거 검토를 반복하는 경로를 확인했다. 실행 시간 기여분은 미측정이다. 이후 이 경로를 바꿀 때는 입력 변경 감지와 독립 재검사를 유지한다.

**U5 이벤트 3차 집중 검증 통과.** 원격 `f69aeeb3b14be6e151403af29a6abe9c72bad965`·Tree `10e6c2fbdf86de71f76213437d8873744a676429`에서 [세 사례와 정리](../test/fixtures/feature-reviews/fbc87ff4613d93b8482f2ca43dbd90cc17628531e5ce4db33d13e121082536a3.json)를 독립 확인했다. 320·390·760·1180·1600 각 폭에서 한국어와 영어 안내가 한 줄로 온전히 표시됐다. 테마는 조합별로 나누었다. 안내와 상세 20장의 원본 및 측정값은 비공개 `focused-f69aeeb3b14b-3`에 있다. 양쪽 언어를 각 폭에서 확인하도록 검토 중 보강했고, 공개 UI 사전검사 6건과 과거 계약 59건도 통과했다. 접근·검토·재생 회귀와 종료를 포함해 24.90초, 저장 종료 +48.789ms, 서버 exit 0이며 소유 프로세스·신호와 포트·임시 자료 반환을 대조했다. 안정화·30분·120분·실제 UI 전체는 미실행이다.

**U5 이벤트 표시 보정.** `f6e1514a1d15`에서 검색 안내를 줄바꿈 가능한 상시 레이블로 옮겼다. [독립 소스 검토](../test/fixtures/feature-reviews/874b590f10d5f8b2ac9892219808f467cb237f450c3c61b5ebd8a77a6c84bcc6.json) 11건과 기존 564건, 프런트 빌드·주석·구문·문서 연결을 확인했다. 기존 여섯 조합을 포함해 다섯 폭 각각의 두 언어에서 실제 글줄과 고정 헤더 위치, 안내와 상세 캡처를 확인한다. 2차의 결과는 해당 후보에 보존한다.

**U5 이벤트 2차 집중 검증 통과.** 원격 `4228c927e69c01719e904662447ee84c9be33ce4`·Tree `57a06e6482295450fa1786c09dd2c15965ef6054`의 [독립 판정](../test/fixtures/feature-reviews/f87504ca36964921662384ac5c3c2fdde9386fafb0f58731cc8600aef476fc12.json)에 세 사례의 제품 영수증을 연결했다. 관리자 필터·사진·WebM·원본 Range와 재생, 선택 취소, 누락 404, 검토 저장과 재조회, 기본 운영자 원본·사진 거부 403, 한 채널 운영자의 접근 성공·비활성화 뒤 401·화면 및 객체 URL 반환·계정 재활성화, viewer 거부를 확인했다. 비공개 `focused-4228c927e69c-2`와 같은 접두어의 원본에 6개 화면과 종료 관측이 있다. 실행 22.09초, 프로세스·신호 일치, 저장 종료 +43.027ms, 서버 exit 0, 포트와 임시 자료 반환을 확인했다. 영어 검색 안내 끝이 잘려 보정이 필요하다. 사진 하단과 검토는 스크롤로 접근한다. 합성 입력의 V2 원본과 저장 클립을 사용했다. 현장 자료·모든 이전 형식이나 안정화·30분·120분·전체 실제 UI 인수로 확대하지 않는다.

**U5 이벤트 1차 실패와 보정.** 원격 `4901446aa9f2e358c6a2a17d29f60dc8163da0ce`·Tree `a6b2d21227bf041bddeee6402532864b0f613e3c`의 실행은 17.51초, exit 1이다. 관리자 필터·사진·클립·원본·검토 저장 후 운영자의 연결 조회에서 기대 200, 실제 403이었다. 이후 권한 회수와 viewer 검사는 미도달이며 최종 영수증과 완료 구성 파일이 없다. 화면 6장, 최초 예외, 감독·종료 원본은 비공개 `focused-4901446aa9f2-1`과 같은 접두어의 기록에 보존한다. 종료 신호와 정리 기록의 시각이 일치하고 저장 종료 +17.457ms, 서버 exit 0, 포트·임시 자료 반환을 확인했다.

독립 분석에서 기본 운영자 템플릿에 해당 채널 읽기가 없음을 확인했다. 기존 거부를 검증하고 격리 실행에서 한 채널 읽기를 명시한 운영자의 성공·비활성화·복구를 별도로 확인한다. 공통 접근 감시기가 문서를 폐기할 때 상세도 함께 해제한다. 제품 권한과 종료 기준은 동일하다. 실제 검증은 보정 후보에서 다시 판정한다.

보정 `ed62d850e395`에서 격리 계정 생성은 기존 정책 적합 생성기를 사용한다. 생성·활성 상태 응답과 비활성화 후 401, 문서 폐기와 객체 URL 반환을 확인하도록 보강했다. [보정 소스 검토](../test/fixtures/feature-reviews/864465dcfb7e32d8112a63e198e1cf354f735f16ba8a7ea42b9525616ecb46e0.json) 11건과 기존 564건, 프런트 빌드·주석·링크, 공개 UI 사전검사 6건과 이전 계약 59건이 통과했다. 네이티브 소스·저장 입력·역사적 정의가 동일해 앞선 해당 결과를 승계한다. 전체 Inventory 재검사는 U5 통합 CI에 둔다.

**U5 이벤트 소스.** 기준 `68f66bf70`에서 시작해 `bdabe06ce742cf2129dca7baca5a670cbf8a09e1`·Tree `33cd715411e2b4d7c17c4595fb627da2c19c7c9b`를 게시했다. [사용 안내](ui-guide.md)의 직접 경로에서 기존 필터와 검토 저장, 같은 갱신의 JPEG·WebM, 저장 참조로 연결된 원본과 녹화 클립을 사용한다. 파일 시작 재생이며 시각 근접만으로 원본을 선택하지 않는다. 사진·클립 미리보기의 저장 명세, 형식과 크기 제한을 안내했다. 합성 입력은 실제 저장소 형식을 사용하나 현장 자료의 가용성을 보증하지 않는다.

처음에는 관련 없는 incident 구현 파일까지 수정해 등록 준비가 미등록 SRC-036에서 실패했다. 조회 전달을 HTTP 처리부에 모으고 별도 incident 구현 변경을 없앴다. 구성 전 캐시를 읽은 네이티브 계획 준비도 실패해 구성·빌드 후 링크했다. 첫 정적 검사에서 HTTP의 도메인 직접 의존, 그래프·파일 길이와 DTO include 불일치가 확인됐다. 저장 명세 해석을 애플리케이션에 두고 표준 optional, 실제 의존 관계와 독립 fake 컴파일을 반영했다. 금지 방향은 0이다. 첫 독립 검토의 권한 확인 요청 필드 수, PTS·미상 시각, 같은 원본 재선택, 파생 클립 안내를 함께 보정했다. 임시 경로 별칭은 실제 소유 디렉터리를 확인해 서버 표기로 기록한다. 오프라인 JS 입력 생성 첫 시도는 전용 캐시 미지정으로 자식 exit 64, 감독 exit 1이었다. 같은 SDK의 전용 캐시에서 통과했다. 스캐너 Python Gst 경고와 최초 실패는 비공개 디렉터리에 보존했다.

프런트·증분 빌드, 녹화 앱 34건, 실제 카탈로그를 사용한 입력·소유자·갱신·채널 대조, 저장 경계 8건, 오프라인 43건과 영향 검사가 통과했다. [독립 소스 판정](../test/fixtures/feature-reviews/baf2b6223aafd8505859c48fee750ce7bc7a1325d2e0375fb67c411483946157.json)과 제품 실행 결과를 구분한다. 497건과 유지 78건의 입력 대조, 공개 UI 사전검사 6건, 역사적 계약 59건, 현행 소스와 링크 검사가 통과했다. Inventory 997/997 검사 로그 생성부터 종료 기록까지 1516초가 걸렸다. 공유 입력 변경 뒤 검사 비용을 후속 비교할 때 참고한다. 이 단계에서 새 제품 실행은 없으며 U5 CI는 이벤트 집중 검증 후 수행한다.

**U5 타임라인 집중 검증 완료.** 원격 `897a0dffa4c08f17b4080644de37731947ec7eda`·Tree `d1a46dd535ab5824ccf15c71b78463d424f8600b`의 1차 실행은 17.28초였다. [독립 판정](../test/fixtures/feature-reviews/8583c1dc29504fa77a394652d94677a27b315d758d9e2fdd4f65f339b7724230.json)에 실제 영수증을 연결했다. 브라우저 표시 PTS와 기대값은 1.000초로 일치했고 추정 오차 ±2,001,000ns, 원본 Range, 공백·경계·오차 거부, 이전 요청 취소, 목록 전환과 viewer 거부를 확인했다. 폭 320·390·1600의 두 언어와 두 테마에서 가로 넘침이 없었다. 좁은 화면의 패널 캡처 상단 일부는 고정 헤더와 겹쳐 전체 페이지 가독성의 근거로 사용하지 않는다. 종료 신호와 프로세스를 대조했고 저장 종료 +31.481ms, exit 0, 포트·임시 자료 반환을 확인했다. 비공개 원본은 기능 디렉터리의 `focused-897a0dffa4c0-1`과 같은 이름의 감독·종료 기록에 있다. 안정화·30분·120분·전체 실제 UI는 미실행이며 U5 CI는 EVENTS 뒤에 수행한다.

**U5 타임라인 소스.** 기준 `4f5ac0e2c`에서 시작해 `0c0c532a8`에 원본 시각 해석과 화면을 게시했다. V2 H.264 상시녹화에서 오차 전체가 유일한 원본과 프레임에 대응할 때만 탐색한다. 매 미디어 요청에서 권한과 열린 원본을 다시 대조한다. 목록 재생은 별도로 유지한다. 실제 표시 프레임과 종료는 집중 실행에서 판정한다.

공유 입력의 이전 소유자와 최초 변경 전 Git 원본을 양쪽 검사에서 확인한다. 연속 검토는 실제 변경을 검토한 커밋까지 추적한다. 독립 검토에서 지적한 동일 바이트 복귀, 이전 소유자·선행 결속 누락, 동결 경로 보존, 목록 전환을 보정하고 재검토했다. 신뢰 후속 지문 `7edbf881e105303752272fc71053c04b6d60019c8b991a6ca1a5c0ca28fcff7f`과 과거 원본을 분리했다. 첫 순서 반례는 거부 사유를 잘못 예상해 exit 1이었다. 기대 진단을 바로잡아 순서 2건과 등록 19건을 통과했다.

첫 네이티브 링크는 SDK 경로 누락, 위치 단독 링크 1·2차는 카탈로그와 전이 의존 누락으로 각각 exit 1이었다. 같은 SDK 경로와 실제 링크 입력을 보정해 원본 20, 파생 10, 앱 34, 위치 19건이 통과했다. 스캐너의 Python Gst 로드 경고를 보존했다. 프런트 빌드와 오프라인 43건도 통과했다. 첫 소스 전달 후 변경한 UI 안내서 때문에 입력 대조가 exit 1이었다. 원래 안내서에서 574건 결속을 확인하고 변경 안내서를 포함한 게시 후보로 [독립 판정](../test/fixtures/feature-reviews/c6f19bca0c59570a96e9f421ddd12bc28553e0786d703bb65c7132be2fd400f2.json)을 다시 받았다. 첫 전달과 실패 기록은 비공개 기능 디렉터리에 보존한다. 검토 범위 계산이 끝나기 전에 입력 준비가 한 번 실패해 완료된 범위로 다시 생성했다. 485건 재결속과 89건 유지로 574건을 확인했다. Inventory 996/996, 공개 UI 사전검사 6건, 과거 계약 59건과 현행 소스 대조, 문서 링크가 통과했다. 이 소스 검토 시점에는 타임라인 제품 실행 전이었다. 통합 CI는 EVENTS 뒤 U5 경계에서 수행한다.

**U4 통합 완료.** Rule과 Scenario를 포함한 원격 후보 `6dd10fea8591ecc8871c2b8422fd58bf676b68e3`·Tree `867eaf51f2a9ae4a36a67e039b44e67c2a7abaa3`를 작업 브랜치와 checkpoint에서 대조했다. [Preflight 1차](https://github.com/dhseo90/MediaServer/actions/runs/47091540172)와 저장소 통합 판정이 통과했다. 보정 실행은 소비하지 않았고 checkpoint를 유지한다.

**Scenario 1차 통과.** 원격 `81cf79426db443f530c7175b3009dc89b804426c`·Tree `410c695df929de84fa1d5cc3ff81c546554fa850`에 [독립 판정](../test/fixtures/feature-reviews/cdd4a5a55923e6ea9954f27d88d568875276f60c514e92801dbf9aa3d0de2e94.json)과 비공개 VMS-SCENARIOS/focused-81cf79426db4-1의 실제 UI 영수증 `a6e317d2a94da16477479b78c6aa1dea3823acba965d2210f6318cbdfd2959f6`을 연결했다. 여섯 초안, 대상 오류와 덮어쓰기 차단, 구역 점유 3명 저장 후 5명 변경의 503 주입·기존 값 조회·초안 재저장, 채널과 뷰 연결·재진입을 확인했다. 320·390·1600 화면 다섯 장을 확인했다. 영문 편집 제목과 감사 영역에 한글이 일부 남는다. 다른 다섯 유형의 실제 저장 전체, 언어·폭 전 조합, 영상 위 좌표와 판단 엔진은 이번 실행에서 반복하지 않았다. 감독 16.957초, 종료 PID·신호 일치, 저장 마감 +54.112ms, 서버 exit 0, 소유 프로세스·포트·임시 입력 반환을 확인했다. 안정화·30분·120분·전체 UI는 미실행이다.

**Scenario 소스.** 원격 `5b1f1507ba2cda523375cd6c44af1c02f30cbc0f`·Tree `d82b67b3b3a5e1c48c06b2d5c74500d241aa0be5`의 [독립 소스 판정](../test/fixtures/feature-reviews/a2ce6cec1322da17e5a41642b50119431e6cefa146d40a7a2a3c322785d817ef.json)을 영향 293개 정의에 연결했다. 나머지 280개 판정을 유지했다. 여섯 초안의 조건 표시, 잘못된 대상과 편집 덮어쓰기 방지, 이전 판단값과 비활성 상태 보존을 적용했다. 최초 오프라인 검사와 다음 묶음은 편집기 시험 환경의 유형 함수와 집합 누락으로 각각 exit 1이었다. 독립 검토에서 이전 영역 별칭이 새 대상이나 삭제를 무시하게 만드는 문제를 찾아 엔진 순서로 읽고 한 필드에 저장했다. 별칭 변경·삭제를 포함한 오프라인 34건, 번들 빌드, C++ 구문, 현행 그래프, 문서·주석, Inventory와 공개 사전검사, 수명 계약을 확인했다. 비공개 VMS-SCENARIOS의 offline-1, static-1~3, pre-review-1~2와 전달 원본에 실패와 보정을 보존했다. 판단 엔진과 기존 채널의 템플릿 재적용 정책은 유지한다. 실제 집중 검증은 다음 단계다. 안정화·30분·120분·전체 UI는 미실행이다.

**Rule 2차 통과.** 원격 `dfa466664df3366bd55a293a864307282805d9c8`·Tree `3c437a14ecc697ab638bd30b1feb73e8a68b274b`에서 [독립 판정](../test/fixtures/feature-reviews/39b912a53928d72781c74042ba55b03e40ad3740ccd1eff6f629e1c99785deba.json)과 실제 UI 준비 검사를 확인했다. 프로파일 오류·수정, 선 편집과 복원, 연결 실패 후 최신 정책을 보존한 단독 재시도 및 재진입이 통과했다. 정지 직후 탭 1개, DELETE 200 뒤 단일 표본 다섯 값 0과 기존 별칭 소멸을 확인했다. 감독 16.342초, 저장 마감은 종료 신호 후 11.929ms, 정상 exit 0과 정리를 확인했다. 320·390·1600 화면에서 편집점과 좌표를 읽을 수 있었다. 밝은 배경 일부에서 선 대비가 낮고 영문 목록의 구역 점유 조건 요약에 한국어가 남아 Scenario 편집에서 함께 확인한다. 실제 페이지 이탈 중 지연 응답과 비표준 영상 비율은 오프라인 근거만 있다. U4 통합 CI와 U7 인수는 남아 있다.

**Rule 반환 관측 보정.** 원격 `0ab3ee2a6367f007c072176be4616c0d581352b9`·Tree `e32e7448c1bc787a664ebf89d1648edf6c1c5f50`에서 [독립 검토](../test/fixtures/feature-reviews/3e730fe8b010e280d625ba610fd5678aa66a646088811d517750a7920b80ffe1.json) 255개와 기존 317개를 대조했다. 좁은 화면에서 배지가 점을 가리는 문제와 빈 안내도 통과할 수 있던 검사를 보정했다. 점 수와 방향은 영상 밖에 유지하며 번역 완료와 실제 문구를 확인한다. 원장, 역사 수명 59건과 현행 소스, 공개 사전검사 6건, Inventory 994개 연결과 반례가 통과했다. 실제 재검증은 남아 있다.

**Rule 1차 실패.** 원격 `73bf29f63faa54b2ce467d7705a19ca704c9976c`·Tree `77b6e90980ed6cc48625cdc11dd75f42305d6e21`에서 프로파일·템플릿, 실제 영상과 좌표 편집을 관측했다. 정지 후 세션 0, 자원 0이지만 분석 탭이 기대 0, 관측 1이었다(exit 1). 연결 복구와 재진입은 미실행이다. 감독 14.508초, 저장 마감은 종료 신호 후 32.161ms, 정상 exit 0과 정리를 확인했다. 별도 원인 분석에서 서버가 별칭을 제거한 뒤 브리지와 탭을 반환하고 검사가 DELETE 응답 전에 진행될 수 있음을 확인했다. 첫 실행의 실제 탭 반환 시점은 미확정이다. 보정은 소유 DELETE 200·성공 본문과 응답 뒤 동일 표본의 다섯 카운터 0, 기존 별칭 소멸을 모두 요구한다. 영문 저장 검토 안내와 좁은 영상의 표시도 보정했다. 오프라인 30건이 통과했다. 실제 확인은 남아 있다.

**Rule 사전검사 완료.** 원격 `4d8c7b8ea53ec800599bdd8d32f4efb93bb80cf4`·Tree `80e87e07d1d0ca45a9ce0925a34c91bd1511cae6`에서 [독립 소스 판정](../test/fixtures/feature-reviews/26195e8c26a2feb73227eaf72939d1c0da8f828d2289c17efaf047f579363de4.json)을 확인했다. 같은 검토자가 이전 291개 판정의 입력 일치를 확인하고 Rule 보류를 해소했다. 재판정 292개와 기존 280개가 원장을 통과했다. 최종 오프라인 29건, 역사 수명 59건과 현행 소스, 공개 사전검사 6건, 번역 7건, 네이티브 정의 424개, Inventory 994/994 연결과 반례 검사 9건을 확인했다. 실제 영상과 저장 복구는 집중 실행에서 확인한다.

**Rule 공유 입력 보정.** 게시한 `3794359f202b53995067af49d9a130f33ec2c737`·Tree `3c03b904d0dccbc179ec636a167393ce1896f7c6`의 입력별 검토에서 Rule 판정을 보류했다. 미리보기 검사에서 Live 도우미를 거쳐 불러오는 공통 UI 실행 모듈이 실행 목록에는 있었지만 변경 영향 목록에 빠졌다. 해당 연결을 명시하고 기존 필수 소유자 24개와 추가 소비 이유를 함께 검토한다. 채널 검사에서 물려받은 다른 화면 전용 실행 파일과 사례는 Rule의 직접 입력에서 제외했다. 제품 실행 소비는 없다.

**U4 Rule 구현 기록.** 기준 `f3d4c964ae187de768b7a4477fc6cd5d9d8ae6cd`에서 영상에 맞춘 편집 영역과 키보드 좌표 조정, 늦은 미리보기 반환, 저장 후 재조회와 누락된 채널 연결 복구를 구현한다. 기존 조회와 PUT 사이의 동시 변경을 원자적으로 차단할 수는 없다. 첫 오프라인 검사에서 모의 응답이 저장 객체를 공유해 변경 거부가 관측되지 않았다(exit 1). 응답을 분리하고 비교 시점 값을 보존했다. 첫 정적 검사에서 주석 대상에 CSS를 넣은 오류(exit 2), 현재 그래프 줄 수, 감사 대상 연결, 분리된 Rule·Scenario 화면 검사 실패(각 exit 1)를 확인했다. 현행 입력과 호출을 연결한 뒤 오프라인 26건, 두 화면 검사와 누락 반례 7건, 번들·주석·구문·현재 그래프를 확인했다. 최초 결과는 해당 기능 비공개 기록에 남겼다. 첫 독립 검토에서 기존 다점 선 교체, 사각형 평균화와 정밀도 손실, 반환 실패 후 소유 ID 유실을 지적했다. 고정 diff와 검토 원본, 수정 전 세 assertion 실패(exit 1)를 보존했다. 도형 전환과 기존 편집을 구분하고 다른 점의 값을 유지한다. 반환이 확인되지 않은 연결은 다음 정지·재연결·이탈 때 다시 확인한다. 보정 후 세 반례가 통과했다. 실제 집중 실행과 U4 통합 CI는 남아 있다.

**U3 통합 완료.** 채널과 사용자 관리, 공유 검증기 변경을 포함한 후보 `91ad70221a55a32e411991967506c5891db31bb3`·Tree `a9e94bb19f20f07abb54b5d3cb637afef6ec5e12`를 원격 작업 브랜치와 checkpoint에서 대조했다. [Preflight 1차](https://github.com/dhseo90/MediaServer/actions/runs/47077427973)가 성공했고 통합 정책도 통과했다. 보정 재실행은 소비하지 않았다. checkpoint는 유지한다.

**사용자 관리 2차 통과.** 원격 `84a1cbd8dc754e8c5421568f77b3886c32e46381`·Tree `1566324ecf7673128266cc414980bde1c1955508`에서 요청·승인·거절, 중복 발급 없는 초대 재조회, 배정·역할 변경과 경계를 확인했다. [독립 판정](../test/fixtures/feature-reviews/40b30343e60030636a3766be3e8b84c025b2db9354731c9f88a9a0efaf7525b9.json)은 이 기능에만 실제 UI 영수증을 연결했다. 원장 571개와 해당 UI 준비 검사를 통과했다. 390·760·1180 화면을 확인했고 320은 자동 관측만 있다. 시험 식별자가 있는 캡처는 비공개로 보존한다. 감독 11.135초, 제품 PID와 첫 종료 신호가 원본과 일치했다. 저장 마감은 신호 후 3.859ms, 정상 exit 0이며 소유 그룹·포트·임시 입력이 반환됐다. U7 안정화·30분·120분·전체 UI는 미실행이다.

**사용자 관리 보정 사전검사.** 원격 `a32409d77544d49c5a4d1ec70688a95255aab5ae`·Tree `743ec8b539757efe0c2dad8ab6d8de754a779956`에서 [신뢰 코드](../test/fixtures/feature-reviews/6904edd6a24ca3fec464d87c3097ca1f6d5e9fb1e47ee25c3ade7fc896a23aef.json)와 [소스 검토](../test/fixtures/feature-reviews/0a061ceda3a6aa89c6c2278a76a99c16cdadcab24f602f54fec179b10ebebfad.json)를 대조했다. 검토자 한 명의 119개 판정과 기존 452개가 원장 검사를 통과했다. 역사 수명 59건과 현행 소스, 공개 사전검사 6건, Inventory 993/993 연결과 반례 검사 9건이 통과했다. 실제 초대 복구·역할·정상 종료는 다음 집중 실행에서 확인한다.

**사용자 관리 1차 실패.** 후보 `f309416627e90ceb349924b500b2ce7df9296572`·Tree `1126c1e0b0ba77f30f47720793c59f186efbc60b`에서 초대 발급 뒤 조회 실패를 주입했다. 화면에 재조회 버튼이 없어 6초 대기 후 실패했다(exit 1). 뒤 역할 검사는 미실행이다. 서버 exit 0, 소유 그룹·포트·임시 입력 반환을 확인했다. 관리 실행은 파이프를 사용하고 종료 관측이 꺼져 있어 감독기가 요구하는 직접 로그와 5초 마감 근거가 없다. 최초 ValueError 세부 분기는 미확인이다. 원본은 비공개 VMS-USERS 첫 실행에 보존한다.

별도 원인 검토 후 초대 복구 위치와 영문 상태 안내를 보정했다. 관리 실행도 기존 종료 관측과 직접 로그를 선택하고 같은 시간 조건을 검사한다. 일반 실행 기본값과 미디어 관측을 유지한다. 세 목록의 복구 위치와 실행 방식별 로그·관측 조합을 포함한 오프라인 검사 36건이 통과했다. 실제 재검증은 남아 있다.

공유 입력 보정 `0e01ce048fd95d6b2a6319653c471f2ce41aacca`·Tree `94dc7f9239d2df4a12d3bee91260a463bb9031ac`를 원격과 대조했다. [신뢰 코드 검토](../test/fixtures/feature-reviews/3df35a27c9a4da2dd9a29ec23c86e4bd836e24f44c48cac13d3b93538d9e1886.json)와 [기능별 재판정](../test/fixtures/feature-reviews/2ad60909a9f14e5104609d44901a0b5bfe0435cbe8f508eb754a9b6f205cfd1c.json)을 연결했다. 필수 소유자 390개를 유지하고 신규 5개의 실제 소비 근거를 확인했다. 별도 검토자 한 명의 소스 판정 142개와 유지한 429개가 원장을 통과했다. 원장 계약 17건, 역사 수명 계약 59건과 현행 소스, 공개 사전검사 6건, Inventory 993개 연결과 거부 반례가 통과했다. 첫 원장 오류 2건은 세션 출력에서 종료 코드를 확인했다. 별도 원시 로그가 없어 검토자가 직접 재대조하지 못했다. 실제 UI와 변경 gate의 U3 통합 CI는 남아 있다.

**공유 입력 후속 판정 보정.** 단독 실행 범위를 바로잡은 뒤 원장 검사가 인수 사례 목록의 추가 소비자 5개를 거부했다(exit 1). 기존 필수 소유자와 원본 지문을 유지하고 추가 소비자는 기능별 독립 검토에서 선행 집합과 사용 근거를 명시하도록 했다. 등록만으로는 통과하지 않는다. 합성 원장 검사의 예상 RED는 적격한 추가 소비자를 거부한 false 값이었다(exit 1). 기존 필수 소유자 누락·추가 근거 누락·잘못된 집합·입력 불일치를 계속 거부하는지 확인한다. 새 판정이 필요한 다섯 항목도 보류했다.

사용자 관리 구현 `d5455e64897b017313f55a8f3450b46651b15478`·Tree `57c187f6a7f4db53159bf2db6083f20a72d9075a`를 게시했다. [첫 독립 소스 판정](../test/fixtures/feature-reviews/e7943cb10b1be4fadda82c2da755ff38b0b5af0e82442bfb1d7b8cab29fe33e8.json) 142건을 연결한 뒤 원장 검사가 LIVE 전용 실행기의 미검토 소유자 오류로 실패했다(exit 1). 사용자 관리가 다른 묶음의 조건부 실행기와 사례를 잘못 상속했다. 실제 단독 분기와 공통 환경 입력을 대조해 등록을 보정하고 해당 기능 판정을 다시 대기 상태로 돌렸다. 기존 소유자·검사·과거 판정은 유지한다. 감사 검사도 정상 입력과 패널·대상·변경 전후·초기화 연결 누락 반례 4건을 구별했다.

**U3 사용자 관리 구현 기록.** `3f9cee0341d747f7c660b621b4f90d2933dd2fa2`에서 주간 착수 조건을 확인했다. 계정·요청·초대·이력 이동, 목록별 실패와 재조회, 중복 제출 및 이전 응답 폐기, 직접 입력 권한과 역할 템플릿 구분을 구현한다. 기존 역할·승인·세션 계약을 유지한다. 첫 구조 검사는 서버 화면 줄 수 변경으로 실패했다. 첫 감사 연결 검사는 분리된 Rules 화면과 통합된 채널 저장 경로를 찾지 못했다. 두 검사 모두 exit 1이며 원본은 비공개 VMS-USERS에 보존했다. 현행 그래프와 실제 감사 대상 연결을 보정했다. 독립 검토에서 편집 초안 손실과 변경 후 재조회 실패 시 감사 누락을 지적했다. 초안을 보호하고 미확인 결과도 감사에 남겼다. 보정 중 오프라인 대역에 DOM closest가 없어 중복 제출 검사 1건이 실패했다. 첫 로그를 보존했고 개별 종료 코드는 수집하지 못했다. 대역 보정 후 34건과 C++ 구문 3개, 구조·감사·문구·주석 검사가 통과했다. 2차 검토에서 지적한 사이트·그룹 선택 설명을 복원했다. 위치 그룹 정적 검사의 첫 실행은 분리된 화면 파일 누락과 직렬화 함수 뒤의 무관 코드 포함으로 실패했다(exit 1). 실제 소비자와 함수 범위를 연결한 뒤 정상 입력 통과와 경계·금지 필드·별칭·표시 누락 반례 4건 거부를 확인했다. 사용자 관리 집중 실행과 U3 CI는 아직 수행하지 않았다.

**U3 채널 마감.** 2차 후보 `2b565e5443d230b451ff39f2948e339d01c2d237`·Tree `7168906baaa011733c9b2ca06a77348bbac7d428`의 [독립 판정](../test/fixtures/feature-reviews/64190706edba76db46beef95a18713ff4116043493207e43ea36150437aa47af.json)에 채널 영수증 `36525a7db7611a78fc325b29e7af95a667efeb4d25d740b9c89a5d0eb0d4c9eb`만 연결했다. 정상·오류·경계와 현행 준비 검사가 통과했다. 누락 연결만 재시도했고 응답 손실 뒤 실제 별도 ID를 재조회했다. 권한 상실·충돌·공백 이름, 한영 왕복과 사용자 이름 보존, 1280×720 영상 진행과 세션 반환, Rules의 동일 채널 선택을 확인했다. 실행 13.05초, 종료 코드 0, 신호 후 저장 마감 13.856ms, 소유 그룹·포트·임시 입력 반환을 확인했다.

원본 화면 13장과 여섯 폭의 행 측정을 확인했다. 320px 캡처는 상세 버튼 중심이라 이름은 DOM 실측으로 확인했다. 1041px의 일부 긴 기존 입력 경로는 줄임 표시된다. 재조회와 쓰기 사이의 동시 변경을 원자적으로 차단하지는 않는다. 안정화·30분·120분·실제 UI 전체는 미실행이며 U3 CI는 사용자 관리 기능 뒤에 수행한다. 두 실행과 최초 지적, 감독·정리 원본은 비공개 VMS-CHANNELS에 보존했다.

**채널 1차 화면 검토 실패.** `92f5a414b98b`에서 저장·부분 재시도·영상 진행과 정상 종료, 정리가 성공했다. 자동 영수증 `ec20e2704a22`과 원본을 보존한다. 1600px 목록의 이름이 한 글자씩 겹치고 390px 영문 편집기에 한국어 안내가 남아 마감을 보류했다. 목록 폭과 번역을 보정하고 실제 행 너비·줄 수·버튼 접근 및 언어 왕복을 재검증한다.

보정 `162afb7dee2016ea4d282a3b36c057157d1b1288`·Tree `e2de374a3d128f24bedb838e0f29d02fddb6513c`를 원격과 대조했다. 독립 검토에서 사용자 이름 오번역, 표 전환 폭, 인증 화면과 공유되는 문구, 오류 번역 누락을 지적해 수정했다. [보정 소스 판정](../test/fixtures/feature-reviews/d723fdbea0caead3dd4f692894aef4a4e380942bc4fef5c7219ba7bacd20e527.json) 124건과 기존 441건을 연결했다. 번들·C++ 구문 3개·오프라인 28건·표 모형 6개 폭·공개 사전검사 6건·Inventory 992개 연결과 누락 반례가 통과했다. 이 단계까지는 소스 판정이다.

**U3 채널 구현 기록.** 기준 `f970ed04dd3aee37d564c7cbe7c95cf444c0aa5b`에서 주간 착수 조건을 확인했다. 목록과 편집을 진단보다 먼저 배치했다. 입력과 실제 연결 ID의 설정을 다시 읽고 확인한 단계는 건너뛴다. 신규 일반 등록은 중복을 거절하는 POST를 쓴다. 기존 수정과 ONVIF 쌍 PUT에는 조회와 쓰기 사이의 동시 변경을 원자적으로 거부하는 조건이 없다. [사용 안내](ui-guide.md)에 반영했다. 채널 전용 실행은 기존 LIVE의 격리·영상·반환 판독과 검색의 정상 종료 기한 판독을 공유한다.

첫 정적 검사에서 현행 그래프 줄 수와 SRC-001 변경 입력 연결이 달라 실패했다. 현행 그래프와 실제 소유 범위를 보정했다. 인수 생성기의 첫 실패는 UI-009의 이전 본문 위치였다. 424개 순서와 역사 승인을 보존하고 현재 위치와 등록·수정 요청 계약을 대조한다. 별도 과거 어댑터 검사는 정리된 문서 참조로 시작하지 못했다. 현행 인수 선행 검사와 구분하며 통과로 집계하지 않는다. 자동 배정 ID와 검증용 논리 ID를 구분했다. 요청 소유권을 추가한 뒤 순서 반례가 소유권에서 먼저 거부돼 계약 검사 1건이 실패했다. 두 조건을 따로 확인해 61건 통과했다. 새 영문 주석도 선택 검사 실패 후 보정했다. 첫 독립 검토에서 지적한 늦은 ONVIF 응답, 구분자가 있는 그룹·룰, 0 용량과 밀리초 보존 기간, 동적 ID 정리 소유권을 함께 보정했다. 생성 준비 중 선점된 파일도 복원하지 않고 정리 실패를 전파한다. 오프라인 28건과 인수 계약 62건이 통과했다. 공개 UI 사전검사 첫 결과는 실행기 변경의 독립 소스 결정 연결 전 원장 불일치로 5건 통과·1건 실패(exit 1)다. 최초 출력과 준비 기록은 비공개 VMS-CHANNELS 경로에 보존한다. 독립 결정 연결 후 재검사하며 이 시점에 채널 제품 실행과 U3 통합 CI·공식 인수는 미실행이다.

채널 구현 `b86f888fb5229dcd23caece008aa05932591cec1`·Tree `ce8b8073f82aa05e080e32b741ea694d4b10cc8a`를 원격과 대조했다. [검증기 후속 검토](../test/fixtures/feature-reviews/ca3946499f1db535e2db6d5e77d50e6500594d893614f392aacd1578f82b5a52.json)와 [기능별 소스 판정](../test/fixtures/feature-reviews/d07206b6808171bea57806b93f8ea9a1b5ccfd20cd78d84420c61f8a81f02801.json)을 연결했다. 별도 검토자 한 명이 영향 440건을 구분했고 기존 125건을 유지했다. 현행 565개 소스 판정과 원장, 공개 UI 사전검사 6건, Inventory 992개 연결과 누락 반례를 확인했다. 번들 빌드, 변경 C++ 네 파일 구문, 주석·링크·구조 검사도 통과했다. 앞선 실행은 원래 후보에 보존한다.

**U2 검색 상세 실행 기록.** 기준 `67a6f41c4acb81672099c1cb8225624ad10bc177`에서 착수했다. 운영 검색의 선택 상세와 원본 전용 조회를 연결했다. 기존 이벤트 우선 조회와 증거 생성 조건은 유지한다. 독립 검토에서 지적한 영어 권한 종료 안내와 조회 당시 원본 대체 표시를 보정했다. 서비스 검사 34건, 검색·언어·구조 오프라인 검사 69건과 번들 빌드가 통과했다. 격리 입력에서 30fps 원본의 2초·1초 파일 근거를 확인했고 소유 검사 그룹은 반환됐다. SDK의 부가 스캐너 경고는 비공개 기록에 남겼다.

최초 구조 검사에서 현행 줄 수 결속이 달라 실패했고 기존 생성기로 현행 그래프만 갱신해 통과했다. 현행 소스 결정 연결 전 Inventory 검사에서 과거 입력 결속 오류가 발생했다. 최초 출력은 비공개 VMS-SEARCH-DETAIL 기록에 보존한다. 게시 후보의 기능별 독립 결정 연결과 재검사 후 공통 운영 진입점·권한 종료·번들·실행 환경의 영향을 U2 다섯 기능으로 함께 확인한다. 이 시점에는 검색 집중 실행과 단계 CI, 공식 인수를 수행하지 않았다.

검색 구현 `0d54b6d8c362d1bc9434c0a92e9dd0d3f4bf07b8`의 Tree `98f16a90f130896bce726ae51ad96b41ecc4cf9f`와 원격 일치를 확인했다. 별도 검토 맥락에서 영향 기능 240건을 개별 판정하고 기존 307건을 유지했다. 현행 소스 결정 연결 뒤에도 Inventory와 공개 UI 계약은 구조화 검색 서비스의 원장 입력에서 실패했다. 원장 90개 입력을 대조한 결과 이 파일만 역사 자료에 직접 소유 기능이 없었다. 기존 독립 소스 결정에서 VMS-SEARCH-DETAIL의 소유와 이전·현재 바이트를 연결했다. 이후 신뢰 코드 후속에서도 해당 소유 관계가 유효한 동안 유지한다. 과거 비용 계측 결과는 승계하지 않았다. 재검사에서 현행 소스 547/547, Inventory 991/991, 공개 UI 계약 6/6, 등록·checkpoint 27건, 스크립트 목록과 전체 주석 검사가 통과했다. 실제 제품 판정은 다음 집중 실행에서 확인한다.

검색 1차는 `ce29c7d178c89b356412cae27133d44c6fb4828e`·Tree `ad5f7f673af0751e1e20eea1028d45bbea2da49c`에서 실패했다. 원본 두 위치와 재생 진행·권한 종료를 관측했지만 정상 종료가 필수다. 최초 신호 뒤 메인 종료 진입까지 약 0.943초, 이벤트 저장 종료 구간 약 4.059초, 저장 마감까지 5.002530초로 제품의 5초를 넘었다. 감독 명령은 exit 1이며 서버 자체는 비정상 종료 판정만 남아 정확한 코드·신호 쌍은 미확인이다. 프로세스 그룹·두 포트·임시 경로 반환은 확인했다. 원본 로그·화면 6장·별도 원인 분석은 비공개 실행 기록에 보존한다. 320·390 화면에서 고정 헤더가 상세 상단을 가리는 문제도 확인했다. 종료 대기와 중복 인코딩 비용, 종료 기록 및 좁은 화면을 함께 보정한다.

보정 후보는 메인 스레드가 기존 유지보수·계측 시각까지 기다리는 동안 50ms 단위로 종료 플래그를 확인한다. 별도 스레드가 신호를 받은 오프라인 검사에서 SIGTERM·SIGINT 모두 최초 신호 시각을 유지했다. 유휴 시 확인 횟수는 늘며 실제 스케줄링 지연은 환경에 따라 달라진다. 제품 5초·감독 10초 기한은 유지한다. 자식 exit·signal·정리 오류를 기록하고 검색 검사는 정상 종료와 최초 신호부터 저장 마감까지의 시간을 함께 대조한다. 원래 초과 기록은 정상 exit를 가정한 반례에서도 거부됐다.

단일 저장 worker가 클립과 합산 16MiB 안에서 같은 불변 프레임의 품질 85 JPEG를 재사용한다. 사건별 파일·증명과 오류 전파, 대체 인코더 재시도, 유휴 반환을 확인했다. 440건·15프레임을 재구성한 오프라인 전후 각 2회에서 전체 화면 JPEG는 440회에서 12회, 저장 종료는 4.15~4.96초에서 2.23~2.24초로 줄었다. 각 실행에서 사건 순서와 독립 매체 7,920개를 확인하고 경로를 제외한 증명 내용을 대조했다. 합성 연관을 포함하며 제품 실행의 완전한 재현은 아니다. 좁은 화면의 초점 이동과 고정 헤더 간격을 조정하고 캡처와 제목·닫기 위치를 검사한다.

보정 구현 `4cc86a21edf549d9fc3217d1cdbea21c4387739f`·Tree `56e1ccf1bb5f83b2e0ad9c87fa56ca41875e6862`의 게시를 확인했다. 영향 16건의 독립 소스 결정을 연결하고 531건을 유지했다. 현행 원장·Inventory 991건, 공개 UI 계약 6건, 종료·화면 오프라인 36건, 전체 주석·CI 대응 검사를 통과했다. 검색 1차 실패는 유지하며 다음 단계는 게시된 보정 후보의 집중 검증이다.

검색 2차는 `ab60c9c0959e008854cdcb48703babc24db51dc7`·Tree `d4bde896900d2157b1086ce6c642e178dd0a219a`에서 46.37초 동안 실행했다. 실제 브라우저에서 BUNDLE 2건, SHELL 3건, AUTH 6건, LIVE 2건, SEARCH-DETAIL 2건이 통과했다. 검색은 동일 원본의 30·60번째 표본에서 각각 1초·2초 위치와 재생 진행, 지연 요청 취소와 선택·조건 변경·이탈 반환, 로그아웃 401과 viewer 화면·목록·위치·파일 403을 확인했다. 두 언어·테마를 조합한 320·390·760·1180·1600px 캡처 6장에서 제목과 닫기, 원본 비율을 확인했다. 장면 검색 전체 동작은 U6 범위다.

첫 신호 뒤 메인 종료 진입 0.059727초, 저장 마감 2.092927초였다. 제품 exit 0, 종료 신호에 의한 비정상 반환 없음, 감독 exit 0과 그룹·포트·임시 경로 반환을 확인했다. 최초 실패와 후보별 원자료는 비공개 VMS-SEARCH-DETAIL에 보존한다. 독립 대조 중 BUNDLE 결과의 필드 위치를 잘못 가정해 최초 판독이 실패했다. 등록된 조작 경로와 결과 지문을 직접 대조해 현행 소스 547건과 실제 실행 1회의 기능별 영수증 5건을 확인했다. 390px 영어 화면의 Uncertainty는 마지막 글자가 줄바꿈되며 전체 문구는 보인다. 안정화·30분·120분·실제 UI 전체 인수는 미실행이다.

**U2 마감.** 증거 결속 커밋 `5b0f2a43228df4882d44f81d1dfca2830a57838e`·Tree `c8573a9504682294f33fdc7921459c6fab1ce816`의 [통합 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/47060847169)가 첫 실행에서 통과했다. 원격 작업 브랜치와 승인된 checkpoint를 대조했고 저장소 판정기도 해당 후보의 필수 검사를 확인했다. checkpoint는 보존한다. 검색 상세는 완료했으며 이 결과로 공식 인수나 버전 마감을 판정하지 않는다.

[기능별 선행 관계·완료 조건과 인수 예산](v460-vms-ui-development-plan.md#기능별-완료-조건과-예산)을 적용한다. 아래의 중단·승인 대기 문구는 각 실행 당시의 판단이다.

공통 방법론 적용으로 LIVE의 기존 차단을 해소했다. 공식 주간 관측과 기존 상태 전이를 사용해 같은 기준과 대기열로 복구했다. 최초 문서 검사에서 AGENTS 제품 계약 제목 연결 누락을 발견해 복원했다. 주간 전용 실행에서 만료된 5시간 창까지 검사해 재개가 거부됐다(기대 exit 0, 관측 3, 테스트 exit 1). 지정 창을 선별한 뒤 주간 만료·5% 차단과 기존 중단·재개·게시 전이를 포함한 13건이 통과했다. 문서·등록·정리 계약 282건, 범위 6건, 링크 검사도 통과했다. 기존 비공개 실행 기록기의 격리 복사본에서 계획 소진 후 새 관측 진단 허용과 가설·정리 누락, 무진척, 동일 검증 반복 거부를 대조했다. 실행당 상한과 공식 예산은 유지한다. 이 정비의 제품 실행은 0회이며 CI는 U2 통합으로 이연한다.

**VMS-BUNDLE 착수 후 중단.** 기존 권한을 적용하는 HTTP 라우터에 정적 번들 경로가 필요하다. U1 통합 Preflight의 [당시 UI-002 비교](https://github.com/dhseo90/MediaServer/blob/227fcb0c7372d7012bc831da35d5c72f33d28a67/scripts/internal/verify_v460_lifecycle_source_successor_contract.mjs#L154)는 현재 checkout에서 읽은 기능을 역사 입력으로 대조한다. 격리된 기준 소스에서 라우터 끝에 LF 한 개를 추가했을 때 locator 오류 0, 역사 판정은 `UI-002 enrolled ledger: enrolled current proof drift`, exit 1이었다. 비교기가 현재 파일 전체 지문과 당시 지문을 대조하고 이 호출 경로는 현행 기능별 검토 결정을 소비하지 않는다. [독립 정책 결정](../test/fixtures/v460_product_review_policy_decision.json)은 자체검사 바이트까지 고정한다. 당시 후속 gate 변경 승인이 필요해 중단했다. 이후 U1~U7의 제품 이관을 위한 적격 후속 변경과 재개가 승인됐다. 최초 중단 당시 제품 코드·gate 변경, L2·공식 인수·CI·기능 게시가 각 0회였다. VMS-BUNDLE의 실행과 예산을 이어간다.

후속 판정 교정은 첫 제품 후보의 독립 검토 입력을 바꾸므로 승인된 교정 전용 Preflight 1회를 먼저 사용한다. U1 통합에서는 셸·Auth·빌드가 연결된 후속 후보를 검증한다. 역사 정책 검사 59건은 원래 정책 커밋의 격리 checkout에서 수행한다. 현행 후보는 역사 역할을 공유한 모든 기능의 범위와 원본·이관 경로, 별도 판정 및 실제 실행 증거에 결속한다. CI의 소스 합격과 제품 인수는 각각 판정한다. 최초 고정 diff `a3f48b8e`는 별도 검토에서 보류됐다. 실행 커밋과 검토 후보의 동일성, 모든 역할 이관 뒤의 역사 승인 원본 대조, 원장에만 결속된 입력의 독립 검토 경로를 보완했다. 등록기 오프라인 반례 16/16에서 현재 후보와 다른 커밋의 실행 영수증 및 역사 결정의 바이트 변경을 거부했다. 두 번째 검토에서는 직접 역할이 없는 동결 입력의 삭제·이관과 누락 소비자 판정을 보류했다. 이 경로는 독립 소스 결정의 이전·현재 지문과 영향 집합이 일치할 때만 허용한다. 등록 목록 하나로 소유권을 결정하던 경로를 닫았다. 세 번째 검토에서 원장 단독 변경의 독립 UI·최종 인수 판정과 실행 모드 대조가 누락돼 공통 readiness 경로를 보정했다. 변화한 헤더와 실행 비트만 바꾼 입력을 거부하는 반례를 포함해 17/17을 확인했다. 최초 17건 실행의 D 정리에서 격리 Git pack index 한 개가 남았다. 소유 잔여를 확인·정리하고 fixture의 백그라운드 Git maintenance를 해제했다. 범위 D/F의 첫 실패는 합성 Git 환경이 제품 registry 판독에 전달된 것이었다. checkout 결속 후 D/F 2/2를 확인했다.


교정 후보 `5a089dd83b237b41845026130a66af21da8ca8c6`의 원격 Tree는 `8e01fea0c8520000d62454ec145920caac9bdc6c`이다. 독립 검토자가 사전 고정 diff·반환 원문에서 같은 전체 Tree를 재구성했다. [교정 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46920652938) attempt 1은 기능 등록·지문과 CI/local 대응 단계를 통과한 뒤 오프라인 인수에서 실패했다. 범위 A가 `git rev-parse v4.5.0^{commit}`을 실행했을 때 이력은 있었으나 태그 ref가 없어 Git exit 128, 상위 검사 exit 1이었다. 이 후보의 교정 전용 CI는 1/1 소진했다. 기존 checkpoint는 보존한다.

보정은 두 workflow의 검토 이력 fetch에 정확한 릴리즈 태그 ref를 추가하고 주석 태그 객체와 대상 커밋을 대조한다. 태그 없는 깊이 1의 로컬 checkout에서 실제 workflow 명령으로 역사 입력을 받아 범위 A 1/1(생략 0)을 확인했다. 두 번째 독립 소스 결정은 첫 결정의 원문 지문을 선행으로 참조한다. 이 기록 시점에는 수정 후보의 원격 Preflight가 대기 중이었다. 후속 결과는 아래에 기록한다. VMS-BUNDLE의 미게시 구현과 첫 설치 실패 원본은 비공개 인계에 보존한다. 제품 18개 기능의 공식 마감·집중 L2·U1 단계 CI·양 플랫폼 깨끗한 배포·공식 인수는 각각 0건이며 실행 중인 소유자는 없다.


VMS-BUNDLE을 같은 실행에서 재개했다. 교정 전용 Preflight의 최초 실패와 1/1 소비를 보존한다. 일반 정적·오프라인·증분 빌드와 원인 보정 후 정적 Preflight는 실행 횟수를 누적하고 무진척 중단 기준을 적용한다. 집중 L2와 플랫폼별 배포·공식 인수의 상한은 기존 원장을 따른다. 태그 교정 후보 `8977a2507`의 macOS 격리 checkout에서는 checkpoint에 적용되는 14단계와 이전에 생략된 후속 9개 명령을 확인했다. 로컬 런처의 첫 실패는 샌드박스의 프로세스 조회 거부였으며, 소유 프로세스를 조회할 수 있는 환경에서 런처 26/26·오프라인 인수 6/6을 확인했다. [동일 후보의 원격 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46968110473) attempt 1이 성공했고 기존 판독기의 의존 gate가 열렸다.

VMS-BUNDLE은 각 포털에서 키보드로 본문으로 이동하는 React 진입점과 해당 역할의 인증·권한을 검사하는 정적 자산 경로를 제공한다. 고정 lockfile로 오프라인 재빌드한 바이트를 대조하고 오래된 파일과 누락을 거부했다. 두 SDK 빌드 모두 같은 입력을 검증해 JS·CSS·라이선스를 내장한다. macOS arm64의 기존 SDK로 제품 빌드를 확인했다. 현행 등록은 VMS-BUNDLE과 공유 HTTP·페이지 소스를 참조하는 기존 353개에 해당한다. 역할별 실제 조작과 최종 인수는 게시된 후보의 실행 기록에서 판정한다. 첫 제품 diff의 독립 검토에서는 Ops 레이아웃의 직계 자식 선택자, 공유 기능의 오류·경계와 DOM 입력, 집중 실행 영수증 생성이 보류됐다. 본문 포커스 대상을 기존 패널에 두고, 실제 브라우저 선택자와 역할별 응답을 기준으로 등록을 보정했다. 집중 러너는 소유 프로세스 종료 결과와 실제 관측을 후보에 결속한다. 두 번째 검토는 설정·의무 비밀번호 변경과 자산 요청의 판정 순서, 후보 Tree와 실행 바이너리의 빌드 결속, UI-001의 로그인 이동 순서를 지적했다. 자산 처리를 기존 설정·비밀번호 경계 뒤에 배치하고 UI-001에는 실제 302 후 로그인 문서 200을 등록했다. 집중 실행 전 같은 후보의 깨끗한 checkout에서 기존 SDK를 사용해 제품을 빌드하고 그 바이너리와 SDK·빌드 로그를 대조한다.


VMS-BUNDLE 제품 후보 `d7ee63e0025aace4fbd189c23416406378aa93e7`의 원격 Tree는 `b6418eccd711e4e2a18d5b75f8a7c42ec5c156a3`이다. 기존 SDK를 사용한 macOS arm64 후보 빌드에서 시작·종료 SHA와 Tree, 바이너리 지문을 대조했다. 집중 L2 최초 1/3회에서 operator와 viewer 각각 JS·CSS·라이선스 3개, MIME·캐시·GET과 HEAD, 접근 거부·누락·의무 비밀번호 변경, 한국어·영어와 Tab·Enter 포커스를 확인했다. 감독기 exit 0, 소유 그룹·포트·임시 저장소 정리를 확인했다. [커밋 기반 독립 결정](../test/fixtures/feature-reviews/f0103b3820c45f6ff0841657baefa64969a5eaa29937af41984863f5b38747c2.json)에 이 기능의 실제 영수증 지문을 결속했다. 공유 파일의 기존 353개는 소스 검토 결정이며, 실행 근거는 각 영역의 원래 후보와 실행 기록을 따른다. U1 통합 CI는 셸·Auth 통합 시점에 수행한다.


VMS-BUNDLE의 독립 결정·실행 증거는 `a78ca89fe1ff37910df167b587dfdfbf5104411e`, 원격 Tree `7fc9cc07890e7248fb73bec2b77be9ff66d5400c`에서 확인했다. 인벤토리 987/987, 역사 승인 986개, 구현 검증 반례 15/15와 VMS-BUNDLE의 후보 영수증을 대조한 뒤 같은 HEAD에서 reviewed·published를 마쳤다.

VMS-SHELL은 이 SHA에서 착수했다. 운영 메뉴에서 녹화·재생과 검색으로 직접 이동하며 각 경로에서 기존 권한 검사와 실제 패널을 사용한다. 좁은 화면에서는 메뉴를 펼치고 Escape로 초점을 돌려받는다. 기존 두 단계의 빌드·실행 지문은 BUNDLE 후보에 보존한다. 새 자산은 두 역할의 manifest·산출물에서 대조하며, 셸과 번들 회귀를 하나의 집중 실행에 묶는다. 최초 오프라인 패널 검사에서 기존 테스트 두 건이 옛 이벤트 접근 함수의 끝을 찾지 못했다. 선택한 함수의 경계와 녹화·검색 직접 경로를 보정해 접근 회수·전송 수명 검사 16/16을 확인했다. 첫 독립 검토에서 좁은 Client 메뉴의 기존 터치 영역·고정 위치, 녹화 검사 I33의 메뉴 기대값, 공유 실행 입력의 등록 누락이 확인됐다. 수정본에서는 메뉴를 실제로 펼쳐 치수를 검사하며, 세 경로의 네이티브 HTML에서 녹화·검색 패널 경계와 민감 필드 거부를 확인했다.

VMS-SHELL 제품 후보 `f6a936014afcc0c759bb4ff727ac42c8bd5d47b6`과 원격 Tree `5a042aa96ff1d58069d16c79f3b52e60a6934f21`을 대조했다. macOS arm64에서 같은 후보를 빌드했다. 최초 집중 L2 1/3회에서 admin의 미리보기 왕복, operator의 녹화·검색·직접 이벤트 접근, viewer의 대시보드 이동과 운영 화면 접근 거부를 확인했다. 두 작업 화면에서 격리 데이터의 빈 채널 목록이 실제 API 응답과 일치했다. 세 역할 각각 320·390·760·1180·1600px에서 한국어·영어와 두 테마를 사용했고, 좁은 화면의 키보드 초점 복귀와 넓은 화면의 활성 링크를 확인했다. 같은 실행의 BUNDLE 두 사례와 SHELL 세 사례는 각각 원본 영수증을 가리킨다. 감독기 exit 0, 소유 프로세스·포트·임시 경로 정리를 확인했다. [커밋 기반 독립 결정](../test/fixtures/feature-reviews/f5b53cd484ecab3841b8dc58967056066f60ee8d7327049be0e2e4c71c9cba2e.json)에 311개 기존 기능의 소스 검토와 두 기능의 실행을 기록했다. 앞선 171개 결정은 승계했다. 첫 증거 마감 검사에서 I33 검증기의 변경이 역사적 lifecycle 소스 결정에 연결되지 않아 범위·구현·후속 계약 검사가 실패했다. 해당 후보의 실제 실행 원본과 첫 실패 출력을 보존했다. [검증기 독립 결정](../test/fixtures/feature-reviews/0d9d73a129b9425c86298545cd0510b113ee76ccdaabb0edd24e4e13b42d05e0.json)이 I33 원본과 현재 파일 지문을 연결한다. 제품 후보의 두 영수증은 원래 SHA와 Tree에서 판정한다.

VMS-SHELL 증거 커밋 `89c13a21338f4f44040dba8e5c4c6a636f4aa137`의 원격 Tree는 `f7ea3a4df21eb9ecf47873383d3debb556c34d29`이다. 같은 HEAD에서 reviewed·published를 마쳤다. VMS-AUTH는 이 커밋에서 착수했다. 권한별 이동과 세션 판정을 유지하면서 서버 렌더링 인증 폼에서 오류 복구, 초대·시청 요청, 암호 변경, 접근 거부 후 복귀를 연결한다. 설정 픽스처의 첫 독립 검토는 POST 응답의 출처와 브라우저의 통신 제한이 부족해 보류됐다. 수정본은 소유 포트에서 관측한 실제 설정 POST, 로그인 목적지와 새 관리자의 로그인을 확인한다. [픽스처 소스 결정](../test/fixtures/feature-reviews/f38ed934a59779a21307e988bfd3adaa5124cede5ca7a298b9d1656a3bf0ec91.json)을 기존 결정에 연결했다. Slice 9의 이전 검사를 현재 트리에서 실행한 최초 실패를 보존하고, 당시 커밋 `b35f3e49`에서 원래 검사 6/6을 확인했다. 현행 그래프에는 번들·인증 인터페이스 소유권을 등록했다. 현행 구조 검사 4/4, 금지 의존 0건이며 기존 공개 헤더와 포털 공통 스크립트 바이트는 동일하다.

첫 인증 제품 검토에서 기존 사례의 진입 폼과 실제 조작이 다른 점, 최초 설정 화면의 JavaScript 예외를 누락하는 점이 발견됐다. 영향받은 UI 사례 249개의 실행 정의에서 주 조작의 역할·화면·요청 또는 로컬 동작을 대조했다. 그중 145개는 실제 컨트롤을 지정하고 104개는 직접 컨트롤 없이 요청과 상태를 판독한다. 초기 설정을 포함한 여섯 화면 모두 처리되지 않은 페이지 예외를 집중 검증 실패로 전달한다.

인증 후보 `71107aca40ffc01faf681a60553473daa54abc4a`·Tree `249161c529fcdf059cd349e49b1fdc2a67694022`의 첫 집중 실행은 관리자 설정 중 오류 피드백을 5초 안에 판독하지 못해 exit 1이었다. 원본에는 어느 오류 응답에서 대기했는지와 요청 헤더가 남지 않았다. 실행 영수증 0건, 소유 프로세스·포트·임시 경로 정리를 확인했다. 인증 문서의 기존 referrer 설정에서는 폼 POST의 Origin이 null이 되어 같은 출처 검사에서 거부된다. 보정본은 폼에서 출처만 전송하고 링크의 referrer 전송을 막는다. 집중 검사는 오류 응답의 HTML 유형과 경고 요소, 실제 POST 출처와 referrer의 경로·쿼리 비노출을 확인한다.

인증 보정 후보 `d47460eec2e6747d2cd27ff462a0303d50c4f332`의 원격 Tree는 `84043ec87f1484db8b73abb89d14649e0e8ec88e`이다. macOS arm64와 기존 SDK로 빌드하고, 두 번째 집중 실행에서 실제 최초 설정·로그인·초대·승인 대기·암호 변경·접근 거부 후 복귀를 확인했다. 같은 브라우저 검증 묶음에서 번들 2건·셸 3건도 통과했다. 소유 그룹 exit 0, 잔류 프로세스·포트·임시 경로 0건이다. [커밋과 실행에 결속한 독립 결정](../test/fixtures/feature-reviews/36a85267d04581350d24a3f157e098e76bf8578442f6f898c77a58df0464bc63.json)에 현행 세 기능의 실제 영수증과 기존 영향 기능 388개 소스 결정을 기록했다. 나머지 139개 결정은 원래 후보에 보존했다. U1 통합 Preflight는 이 증거를 게시한 커밋에서 조회한다.

U1 증거 커밋 `3b19e976ad5237d7e93d3a70de9c67bccd655594`·Tree `6afa65d504c9aa722980b10e852a925e53c1ed27`의 [첫 통합 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46987548457)는 CC02-C01에서 종료됐다. 당시 코드 주석 정책의 npm 경로 두 곳이 역사적 원본에 없어 exact-findings가 exit 1이었다. 당시 생략된 후속 검사는 원래 실행에서 미실행으로 보존한다. 현행 검사는 기존 정책 전체와 승인된 프런트엔드 변경분을 대조하고, 설치·캐시 경로의 추적 파일을 거부한다. 일반 소스·유사한 이름의 디렉터리·배포 JavaScript·TypeScript와 TSX를 검사한다. 처음 추가한 선택 경로 반례는 stderr 거부 메시지를 stdout에서 찾아 실패했다. 실제 exit 2와 stderr 메시지를 대조한 뒤 exact-findings 29/29와 생성 경로 정리를 확인했다. 첫 CI에서 생략된 Python·선택·전체 주석, 문서 계약·링크·UI 자산과 승인 로그 검사도 로컬에서 통과했다. [주석 검사 독립 결정](../test/fixtures/feature-reviews/c2f494b6da31a1c684f42364a1df69dce497edd5a6a65545024f0bbe1f947194.json)에 두 파일의 전후 지문과 최초 실패가 기록돼 있다. 제품과 실행 입력의 변경은 없고 세 L2 영수증은 원래 보정 후보에 결속된다.

U1 보정 커밋 `62cc745e05be59d1a9e3a31b60a7e049cb9acd27`·Tree `3c8e9c9f721bb041b337a7da44cbfe71d943ca9c`에서 [두 번째 통합 Preflight](https://github.com/dhseo90/MediaServer/actions/runs/46990611921)가 통과했다. 같은 HEAD에서 로컬·upstream·원격을 대조하고 VMS-AUTH의 reviewed·published를 마쳤다. 완료 기능은 3/18이다. VMS-LIVE는 이 커밋에서 착수했다. U2 통합 경계는 VMS-SEARCH-DETAIL 게시 후다.

VMS-LIVE는 운영 홈에서 공개 채널을 선택해 실제 시청 경로를 열고, 시청자 화면에서 채널 검색·타일 배치·선택 이벤트 상세와 복귀를 제공한다. 채널·그리드 전환 때 이전 요청의 늦은 응답을 무시하고 이탈 시 영상 트랙·세션·폴링을 반환한다. 설치된 libnice는 기본 수집에서 loopback을 제외하므로 소유 검증 프로세스에서만 송출 ICE 주소를 지정한다. 포트·STUN·TURN·listener 조건과 SDK 주소 등록을 확인한다. [격리 픽스처 소스 결정](../test/fixtures/feature-reviews/f790fb017ccebf65aecbb7a4dd9f6df5862842cb2a262109df6e3237c2aed5c9.json)에서 기존 설정과 후속 소스를 대조했다. 격리 macOS 증분 링크와 오프라인 역할별 번들 빌드를 마쳤다. 게시 후보의 영상 프레임·선택 이벤트·세션 반환은 집중 L2에서 판정한다.

VMS-LIVE 게시 후보 `ecec8250dedf0cbc8c3f3bd768b98f6df20c357b`의 Tree는 `e850e9792c9c8a8ee7d4f6d2567c82047bd0de59`다. 게시 후 동일 diff의 독립 소스 검토와 후보에 결속한 macOS arm64 빌드가 끝났다. 첫 집중 실행 명령은 `node test/vms/bundle_browser.mjs --live <후보 바이너리> <후보 SHA> <소유 증거 디렉터리>`였다. 기대 결과는 두 역할의 실제 영상·선택 이벤트·세션 반환과 기능 영수증 4개였다. worker가 자신의 프로세스 그룹을 확인할 때 `spawnSync /bin/ps EPERM`으로 exit 1이 발생했다. 제품·브라우저 기동과 포트 할당 전이었고, 감독기는 해당 그룹 소멸과 잔존 프로세스 0개를 확인했다. 원본 runner 로그의 SHA-256은 `6bf2485d9b1874f704188e75104cc2e2f5f602aa764b1b44a65b556909a5ebf5`다.

후속 환경 검사에서 macOS 격리 프로필 아래의 비특권 프로세스 그룹 조회는 성공했고, 자식 프로필 적용은 exit 71로 거부됐다. 네트워크를 끈 Docker Desktop 컨테이너에서도 기본 seccomp와 비특권 계정으로 사용자 네임스페이스를 생성할 수 없었다. 이 검사들은 제품·브라우저를 기동하지 않았다. LIVE의 실제 영상·영수증은 미확인이고 완료 기능은 3/18이다. 재개 지점은 VMS-LIVE이며, 당시에는 중첩 격리에서 진행을 보류했다. U2 통합 CI와 U7 인수 실행은 대기 중이다.

**LIVE 환경 사전검사.** `b4560d1d16cbecda9bc37857de1a97ea2e1c07b6`에서 제품을 기동하지 않고 기존 실행 원본과 공식 감독기의 비제품 실행 4건을 대조했다.

| 확인 대상 | 관측 |
| --- | --- |
| 기존 재생 경로 | v4.5.0 후보 `1396ef0e`의 UI-015에서 실제 VA 오버레이 트랙이 1280×720, 표시 프레임 20→21이었다. 선택 ICE 양끝 주소는 기록되지 않았다. v4.6.0 U1의 Chrome 152 영수증은 자산·탐색·인증 판정을 유지한다. |
| 프로세스·입력 | 권한을 부여한 공식 감독기 아래에서 worker의 PID·PGID가 일치했다. 후보 바이너리·SDK 결속과 Playwright 패키지·Chrome 실행 파일을 판독했다. 첫 L2의 setuid `/bin/ps` 호출과 자식 프로필 적용 exit 71은 원래 실행에 보존했다. |
| 소유 소켓 | 게시된 LIVE 프로필은 loopback TCP 수신도 EPERM으로 막았다. loopback을 명시한 시험 프로필에서는 TCP 응답과 소유 UDP STUN 응답을 확인했지만 wildcard 수신 반례가 열려 부적격으로 판정했다. 두 포트는 종료 후 재할당할 수 있었다. |
| 브라우저 | IP를 차단한 격리에서 빈 페이지 렌더러를 확보하지 못했다. 게시된 프로필의 상세 로그에서는 Chrome 부모가 기동한 뒤 자식 샌드박스 초기화가 `Operation not permitted`로 실패했다. 운영망을 향한 시험 패킷 없이 호스트의 비loopback 기본 경로도 확인했다. |
| 정리·예산 | 4건 모두 자식 그룹 소멸, 관측한 잔존 PID 0개, 임시 HOME 반환을 확인했다. 추가 제품 L2·CI는 0회다. 실행별 원본 지문을 담은 비공개 사전검사 기록의 SHA-256은 `4039ac9a1ba54157161618968b193495557c40f627494e0c512acf2faa0d4723`이다. |

당시에는 호스트 전체의 망 격리를 요구해 중단했다. LIVE 집중 실행 예산 2회, 실행당 180초·8 GiB·128개 프로세스 중단선·동시 Scanner 최대 2개와 호스트 가용 공간 24 GiB 하한을 승계한다.

**네이티브 미디어 검증 재개.** 승인된 범위는 테스트 통신이다. macOS 공식 감독기와 Chromium 자체 샌드박스를 사용한다. 호스트에는 일반 네트워크 경로가 있다. 역할별 임시 저장소·소유 HTTP 원점·WebSocket·STUN을 제한하고 실제 SDP와 ICE 후보를 전송 전에 확인한다. 브라우저가 광고하는 다른 로컬 인터페이스 후보는 전달을 차단하고 수만 기록한다. 실제 선택된 양끝과 수신 프레임, 채널별 이벤트와 세션·분석 구독 반환을 판독한다. 같은 러너와 소스 입력에 결속된 네 기능은 한 실행에서 검증한다.

비제품 사전검사의 첫 명령행 판독은 Chrome의 자동화 인자 조건으로 거부됐고 두 번째는 수집 종료 시점의 답변 SDP에서 이미 빠진 후보를 찾지 못했다. 소유 프로세스의 실제 인자를 대조하고 제품과 같은 trickle ICE 순서로 확인했다. Chrome 152에서 양끝이 127.0.0.1인 합성 프레임 1→2, 외부 HTTP·WebSocket 시험 요청 차단, 감독 그룹 소멸과 TCP·UDP 포트 반환을 관측했다. 첫 제품 L2 실패는 원래 후보에 보존한다.

두 번째 LIVE 집중 실행은 같은 명령으로 게시 후보 `7ac9e674fd5254dba20fb28b3fd9cfa715fe1a85`·Tree `2bbdc08433e88a65911ffaa60ecd45751b5986fc`를 검사했다. 시청자 영상 진행 후 양끝 loopback 검사에서 exit 1이 발생했다. 원본 로그 SHA-256은 `b2655adf3bfe8bb8dffdfcdb0dd79cf6947524d315bce3408cab62a7b8c57c7f`다. 당시 주소 값은 미기록이다. 소유 그룹·포트·임시 저장소 반환을 확인했다.

SDK와 Chromium만 연결해 후보 전달 시점을 비교했다. 제품과 같은 1초 폴링에서 libnice 양끝은 loopback이었고 Chrome의 상대 prflx 주소는 비어 있었다. 후보 수신 후 같은 포트의 host 주소가 나타났다. 보정 러너는 기존 영상 기한 안에서 해당 비디오의 디코딩 통계와 선택된 전송을 따라가 실제 양끝 주소·수신량을 확인한다. 지연 교환 합성 영상에서 이 판독을 확인했다. 제품은 같은 창의 다른 페이지로 이동할 때 이미 재생 중인 세션의 반환 요청도 기다린다.

**LIVE 집중 예산 소진.** 세 번째 후보 `6c61b3e3fa58fdb79b6740a709927b90d4390395`·Tree `0238db9e42b362cf2532eaed5fc18fea1fe35e00`의 원격 게시, 누적 68건 독립 소스 검토와 macOS 빌드를 확인했다. 같은 집중 명령에서 시청자 영상 프레임이 진행했다. 수신 ICE 응답을 러너가 거부했고 세부 거부 사유는 미기록이다. 선택된 연결은 succeeded, 수신 11,362,236바이트, 로컬 srflx는 loopback, 상대 prflx 주소는 기한 내 미확인으로 exit 1이다. 원본 로그 SHA-256은 `19985c45da2eee1dda00836405145ab4df24055afbfa407af601b366513ebfc4`다. 감독 그룹 소멸·잔존 0개·서버 종료·포트와 임시 저장소 반환을 확인했다.

역할별 후속 검사와 실행 영수증 4건, LIVE 정식 마감은 대기다. 명시적 재개 후 수신 응답의 후보 형식과 거부 분기를 격리 입력으로 대조한다. 실제 재검증에는 추가 집중 예산이 필요하다. 다음 기능과 U2 통합 CI는 대기한다.

**LIVE 재개.** 위 중단 시점 이후 기존 단위의 재개와 조건부 추가 실행을 승인받았다. 기준 `6dbcb767b`의 원격 일치와 직전 실행 정리를 확인했다. 기본 3회 이후에는 보정 후보마다 별도 검토 승인이 있어야 실행한다. 계획 변경의 독립 검토와 문서 계약 242건, 링크·이미지·앵커 검사를 통과했다. 이번 문서 변경의 제품 실행은 0회다.

**LIVE ICE 보정 후보.** 설치 SDK 1.28.1은 수집 완료 때 빈 문자열을 보낸다. 서버는 GET에서 대기열을 비운다. 기존 러너를 격리해 검사했을 때 종료 단독과 정상 후보·종료 혼합의 기대는 전달이었으나 둘 다 응답 전체를 거부했다(6건 중 2건 불일치, exit 1). 3차 당시 거부 항목은 복원할 수 없다. 보정본은 정확한 종료 표시를 전달하고 잘못된 항목은 방향·단계·위치와 사유를 남긴다. 격리된 송출기의 실제 선택 쌍을 같은 뷰·ICE 세대의 광고 후보 및 디코딩 트랙 통계와 대조한다. 상대 prflx 주소가 가려져도 서버 양끝, 공개된 주소·포트와 전송 일치가 필요하다.

승인 범위 행 변경과 표 뒤 설명 추가는 각각 등록 검사 exit 1이었다. 기존 범위 행을 복원하고 연결된 현행 정의에 기대값을 기록했다. 등록 535건 누락 0, ICE 오프라인 4건·격리 route 8건, 영향 정적 검사 10묶음, macOS 증분 링크와 감독 그룹 반환을 확인했다. 링크에는 중복 rpath 경고가 있었다. 제품 diff 독립 검토를 통과했다. 게시 후보 검토·빌드와 추가 집중 실행은 대기 중이다.

**LIVE 4차 정상 종료 실패.** 게시 후보 `17ed2c9dd141e526e2724acf333c14dec8e37bb6`·Tree `afa981ff2bbf1702ac11e29e6a23e17d64856f9a`의 범위 판독은 격리 환경에서 원격 조회 실패(exit 1) 후 승인된 조회로 성공했다. 68개 소스 독립 검토와 후보 빌드 후 기존 감독 명령으로 1회 실행했다. 두 역할의 영상·선택 경로·이벤트·세션 반환 검사를 지난 뒤 정상 종료를 기대했으나 SIGTERM 후 10초 안에 종료를 관측하지 못해 SIGKILL을 사용했다. 정리 판정 `forced-termination`, exit 1이다. 소유 그룹 소멸·잔존 0개·포트와 임시 저장소 반환을 확인했다. 실행 영수증 4건은 발급되지 않았다. 러너 로그 SHA-256은 `af3ea5ae358de2b45757c413afb1ed8158cb1b25c387e64243dfe710972f4130`, 정리 기록은 `732171ca407019946c6a3e267e9e4c0964ac8ef6eb6ac7d7ea16a9d1e380de9a`다.

정리 과정에서 임시 서버 로그가 삭제돼 지연 단계는 미확인이다. LIVE 전용 자식에서 기존 종료 관측을 켜고 정리 전에 소유 신호·단계와 역할별 관측을 보존한다. 정상·강제 종료 모의 자식에서 두 경로의 단계 기록과 강제 종료 실패 전파를 확인했다. 원인을 특정하기 위한 제품 진단은 별도 승인 대기다.

종료 관측 보완의 독립 검토에서 공유 도우미 지문 변경을 확인했다. 정책 입력 대조가 exit 1로 거부한 뒤 [독립 후속 결정](../test/fixtures/feature-reviews/5074884602dc826d46a7b1fb046e7841940f018ec9499151b04dbb232396ad7e.json)을 연결해 선행 체인 대조를 통과했다. 종료·ICE 5건, 프로세스 정리 23건, 녹화 경로 29건, 등록 계약 17건을 통과했다. Inventory 전체 검사는 누락 0이지만 현행 소스 결정 연결 전 공유 Auth 입력에서 원장 대조가 실패했다(exit 1). 고정 후보의 독립 결정을 연결한 뒤 재검증한다.

게시 후보 `24c423b459be3c616e1909818e0cff0b88011c6a`·Tree `c7315a1b66bc2eb083a88efb34de9ac4bcd317e6`의 [독립 소스 결정 68건](../test/fixtures/feature-reviews/0abe471b5cc9600db9241ef7853acce040166497909c58b7efcbc6dc99254116.json)을 연결했다. 현행 등록 535건의 소스 검토를 확인했고 Inventory 재검증은 990/990, 누락 0, 검사 9/9다. 4차 실패를 유지하며 이번 결정의 실행 증거는 비어 있다. 추가 제품 실행은 0회다. 종료 지연 단계 판별을 위한 1회 승인 대기이며, 후속 실행 결과와 실제 후보에 맞춘 검토 결정이 필요하다. LIVE와 후속 기능, U2 통합 CI 및 U7 인수는 대기 중이다.

종료 관측을 포함한 게시 후보 `fef1df9fe2a771369fc4e343f8b9e7458c28eb1b`의 Tree는 `52cd13afba590aeaaa1cc410877c7a0549072f28`이다. 원격 일치, 소스 검토 68건 승계, macOS 후보 빌드와 감독 그룹 반환을 확인했다. 진단을 승인받으면 실행 직전 실제 후보와 빌드 결속을 확인하고 LIVE 5차로 누적한다.

첫 라이브 제품 검토에서 상위 메뉴의 이동이 iframe의 발급 중인 세션을 앞지를 수 있는 점을 확인했다. 그리드 전환 검사도 재생 전에만 실행됐고, 카메라별 검사는 실제 영상 원본과 운영 이벤트의 가시성을 구별하지 못했다. 보정본의 운영 링크와 로그아웃은 자식의 진행 중인 생성 응답과 세션 반환을 기다린다. 집중 검사는 재생 중 그리드를 바꾸어 기존 트랙의 프레임 진행과 채널 선택을 확인하고, 실제 단독 분석 탭의 파일·화면에 보이는 이벤트·미리보기 이동 중 세션 반환을 판독한다. 빈 프런트엔드 빌드의 첫 npm 캐시에는 Vite가 없어 ENOTCACHED로 종료됐다. 설치 때 사용한 프로젝트 오프라인 캐시에서 동일 입력·배포 파일을 재현했다.

**공통 방법론 게시와 LIVE 5·6차 진단.** 독립 검토 후 `923f2546ce33c7e22d5173e269cf65eeb55dcb09`와 Tree `6851b39687446cc826532e02bedf068898df90df`의 원격 일치를 확인했다. 두 실행 모두 이 후보를 사용했다. 비공개 LIVE 기록의 `diagnosis-5-review.json`과 `diagnosis-6-review.json`, 각 실행의 계획·감독 결과·정리 전 판독·단계 원문과 스레드 표본을 보존했다. 각 역할 판독은 성공했으나 정상 종료 실패로 두 실행 모두 exit 1이다. 강제 종료 후 포트·임시 자료와 소유 그룹은 반환됐다. 적격 영수증은 없다.

5차(46.13초)에서 HTTP·RTSP와 분석 종료가 끝났고 메인은 이벤트 저장 worker의 반환을 기다렸다. 표본에서 JPEG·WebM 인코딩과 저장 진행을 확인했다. 6차(45.34초)는 정리 전 프레임 목록을 추가 관측했다. 서로 다른 42개 사건에서 동일한 14개 원본 순서를 확인했다. 이 수는 관측한 목록 수이며 전체 대기열 크기는 미확인이다.

보정은 단일 저장 worker의 연속 작업에서 같은 원본 순서의 인코딩만 제한적으로 재사용한다. 사건별 파일·시각·기록과 종료 기준을 유지한다. 오프라인 실제 인코더로 선택 변경·출력 오류·인코딩 실패 후 재생성·보유 상한을 확인했다. 최초 대기열 검사는 사건당 3프레임이었다. 독립 검토 후 관측과 같은 14프레임으로 확장해 42건 종료 저장 순서, 개별 작업 ID와 미디어 파일 630개, 시간 대응·크기를 대조했다. 등록 범위는 990/990이다. 선택적 GStreamer introspection 로딩 경고가 있었으나 JPEG·WebM 산출물과 그룹 반환을 확인했다. 저장 서비스 경계 검사는 검색 필드가 누락된 대역의 컴파일 실패(exit 1)를 보존하고 현행 DTO와 일반 조회 기대값을 반영해 8건 통과했다. 제품 종료는 게시 후보에서 별도 판정한다.

**LIVE 7차 표시 전환 실패.** 독립 검토한 `14ef1cf907567be7e02acb3f87a9b67f25196e67`·Tree `ba8beb1d327f4ec5f96efd02bc4b49d4e32c358d`의 원격 일치와 빌드를 확인했다. 50.95초 실행 중 viewer의 언어·테마 일치 대기가 30초를 넘었다(exit 1). 정상 종료·정리는 확인했지만 관리자 부하와 영수증은 없다. 비공개 7차 runner 원본과 감독 기록을 보존했다.

실패 당시 표시값은 미기록이다. 공통 번역기가 예약 당시 언어로 이후 선택을 덮는 경로를 별도 분석과 양방향 반례에서 확인했다. 최초 두 반례 실패 후 보정 검사에서 TreeWalker 대역의 currentNode 누락으로 본문 한 건이 실패했다. 대역을 수정하고 원본에서 양방향 역전을 다시 확인했다(exit 1). 프레임 실행 시 언어를 읽도록 수정하고 실제 판독에 선택·표시 유지와 실패 시 설정 관측을 추가했다. 언어·ICE·종료 오프라인 7건 통과다. 7차의 유일한 원인으로 단정하지 않는다.

언어 보정 후보 `5af6b89dd1509d8d31888ead73a577b29f34dc14`·Tree `2f36d72599c32e83e657b5bbf5d19b38e2563982`를 원격과 대조했다. 소스 판정 미결속 단계에서 Inventory의 공유 HTTP 입력 검사 한 건이 5개 UI 행을 거부했다(exit 1). 기존 승인과 역사 입력을 유지하고 [독립 검토 원본](../test/fixtures/feature-reviews/8808fdf41a5c4c07e848245aefd048a03494b64c583c8d96c9b19ef9aabaab58.json)의 82건을 연결했다. 63건은 이전 입력 일치, 19건은 재검토다. 나머지 464건은 그대로다. 현행 546건의 소스 판정과 Inventory 990/990, 등록 계약 17건을 확인했다. 같은 저장 구현의 녹화 연계·복구·종료 취소는 기존 5개 오프라인 사례 23개 검사를 통과했다. 해당 도구의 소스 변이 전체는 미실행이다. 8차 실제 검증 전까지 기능 완료는 3/18이다.

**LIVE 8차 집중 검증 마감.** 원격 후보 `bfdea207360c49064476f838fdfaeb8ccb47764a`·Tree `e52151f2b3defe14741aed031ede0192dd4f7ddb`에서 41.32초, exit 0이다. [독립 검토 원본](../test/fixtures/feature-reviews/e35a4afef63bef72983ea935b7bebb8f412d46d79a08ecd728c0656dd8acc27b.json)에 82개 판정과 BUNDLE 2·SHELL 3·AUTH 6·LIVE 2개 실제 사례의 영수증 네 건을 연결했다. 현행 소스 546건과 네 기능의 집중 UI 증거 판독을 확인했다. viewer의 320·390·760·1180·1600 너비, 두 언어·테마, 실제 영상·이벤트·복귀, admin 모니터 전환·미리보기와 양쪽 구독 반환을 확인했다.

종료 신호 뒤 메인 정리 종료까지 4.419초, 이벤트 저장 종료에 4.009초가 걸렸다. 강제 종료 없이 포트·임시 자료·소유 그룹을 반환했다. 보존한 로그 452행 중 입력 4건을 제외한 448건에 서로 다른 스냅샷·클립 경로가 기록됐다. 목록 표본 145건을 대조했다. 전체 접수 수·회전 여부·모든 파일의 영속성은 이 관측만으로 판정하지 않는다. 이전 실패는 그대로이며 안정화·30분·120분·실제 UI 전체 인수는 미실행이다. CI는 U2 통합 경계에 남는다.

마감 복구 대조에서 기존 숫자 표가 계획 소진을 전체 소진으로 안내하는 경로를 발견했다. 계획 표기의 첫 격리 복구는 행 거부로 exit 1이었다. 계획 표기와 숫자 상한을 구분하고 소유자·중단 우선, 잘못된 값 거부를 유지한다. [독립 후속 결정](../test/fixtures/feature-reviews/a63c4f8349af469447b622c02b1f497544d5d4d7717865ad671f7d773b6bf715.json)을 기존 선행 지문에 연결했다. 복구·CI 계약 16건, 문서·등록 계약 259건, 전체 주석·링크와 Inventory 990/990을 확인했다. 게시·CI gate의 합격 조건은 유지한다.

## 현재 기준

제품 검증 커밋 `aea5dbd6`의 인증·녹화 판독기·공개 설치·릴리즈 도구 교정을 v4.5.0에 반영했다. 기능 인벤토리 986개와 독립 승인 전이를 확인했고, 원격 CI 3건이 통과했다. 기존 메모리·장시간 시험의 실행 대상과 교정 제품의 직접 검증 범위는 [릴리즈 노트](release-notes-v4.5.0.md#검증과-배포-경계)에 구분했다. 제품 `6161c9ce`의 녹화·검색·증거 화면 권한 인수도 마쳤다. v4.5.0의 Linux 출시 조건은 검증된 Docker 배포 범위로 확정됐다. Native x86-64 인수는 출시 필수 조건에서 제외됐고 실행 결과는 NOT_RUN이다. 최종 발행 후 검증은 8/8 PASS였다.

## v4.5.0 발행 결과

[PR #80](https://github.com/dhseo90/MediaServer/pull/80)을 병합한 커밋 `8424af6f`에 서명 태그를 붙이고 [Source-only Release](https://github.com/dhseo90/MediaServer/releases/tag/v4.5.0)를 발행했다.

### 과거 실행 근거와 당시 판단

이전 후보의 Shutdown P0, State45 실패, Preparation 보류와 EP 단계는 당시 판단이다. 최초 실패와 원자료는 비공개 보존본에 유지한다. 당시 선택의 근거는 [실행 구조 결정](v450-execution-performance-plan.md)에 있다. 소유자는 과거 Media Abort 21건의 불확실성을 인수했다. 취소 주체와 동일 요청의 전송 완료를 확정한 건수는 0/21이다.

## 승인된 배포 범위

공개 범위는 소스와 적격 문서·고지다. 사설 SDK·이미지·모델은 배포 대상에서 제외한다. 과거 바이너리 보완 고지를 공개했고 소유자가 GitHub 외 별도 배포 없음을 확인했다. 비공개 원본·최초 실패·전체 검증 근거 보존을 조건으로 v4.5.0 단일 Squash 정책 예외가 승인됐다. 소유자의 별도 승인으로 병합과 발행을 완료했다. [릴리즈 정책](release-policy.md)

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

| 항목 | 현재 경계 |
| --- | --- |
| 검색·검토 | 선택 활성화한 SigLIP2 장면 유사도, 구조화 검색, 사용자가 지정한 명세의 A 기록 검토를 제공한다. 미채택 모델의 신규 제출은 HTTP 409이며 권한이 있는 기존 결과 조회와 작업 취소는 유지한다. |
| 시간과 재생 | 미확정 시각·모호한 연결·삭제된 녹화를 구분한다. 모든 카메라의 촬영 시각 동기화는 보장하지 않는다. |
| 운영·연구 후보 | 외부 VLM 호출, Incident OS 기본 탐색 승격, Evidence 기본 활성화, 영구 자격증명 저장소, 운영 복구 실행(production-restore), 실제 조치 실행, tracker 기본값 변경과 모델 기반 Re-ID는 기존 보류·연구 범위에 둔다. |

영문 운영 사용자 목록에는 숫자 채널 권한의 보조 문구 일부가 한글로 표시될 수 있다. 역할과 채널 권한 정책은 동일하다.

### 녹화 누적 이력의 메모리 운영 한계

관리 예약은 4 GiB 강제 상한, 외부 할당은 4 GiB 설계 예산이다. 정상 운영 목표 6 GiB, 전체 설계 예산 8 GiB를 적용한다. SDK·GPU·파일 매핑·OS 캐시의 전체 물리 메모리를 연속 제한하는 계약은 없다. 현장 적용 시 호스트 조건을 확인한다. 측정 모집단과 증가율은 [검증과 배포 경계](release-notes-v4.5.0.md#검증과-배포-경계)에 있다.
