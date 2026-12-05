# v4.6.0 전문 VMS UI/UX 개발 계획

[전체 로드맵](v410-v49-recording-search-roadmap.md)의 첫 구현 버전이다. U1~U7 구현은 승인됐으며 기능별 착수와 게시 상태는 [Backlog](development-backlog.md)에서 관리한다. 상위 로드맵과 각 버전의 목표·핵심 범위는 고정한다. 현재 제품의 동작과 URL은 [사용 안내](ui-guide.md), 현재 권한·메뉴는 [AGENTS.md](../AGENTS.md)를 따른다.

## 작업 화면과 권한

| 작업 공간 | 사용자가 마쳐야 할 일 |
| --- | --- |
| Ops 운영 현황·라이브 | Home/Dashboard의 요약과 진단을 목적별로 정리한다. 채널 목록에서 선택한 영상 타일, 이벤트와 레이아웃 제어를 함께 쓰고 기존 Client Preview로 공개 뷰의 실제 시청을 확인한다. |
| Ops 녹화·재생 | 카메라와 기간을 고르고 그래픽 타임라인에서 녹화 구간과 공백을 구분한다. 원본·이벤트 구간을 선택해 플레이어에서 재생하고, 입증 가능한 위치로 이동한다. |
| Ops 이벤트 | 필터·목록에서 상세로 이동해 기존 검토, snapshot/clip과 관련 원본을 확인한다. |
| Ops 검색·근거 | 구조화 검색·장면 검색 조건과 적용 범위를 확인하고 결과 상세에서 정확한 원본으로 이동한다. 증거 생성과 A 기록 검토까지 선택한 대상과 출처를 유지한다. |
| Ops 관리 | 채널 등록 → PublishedView 연결 → 시청 확인 → 분석 설정을 연결한다. 규칙·Profile·Scenario, 사용자·접근 요청, 기존 연동 및 VLM 보조 설정도 이관한다. |
| Client | 허용된 PublishedView의 라이브와 상태 요약, 기존 이벤트 확인·접근 요청을 제공한다. viewer에게 source·개발 URL, 원문 JSON, 편집·진단·인증 정보를 노출하지 않는다. |
| Auth | 로그인, 초기 관리자 설정, 초대, 접근 요청, 비밀번호 변경, 접근 거부를 서버 렌더링으로 제공한다. |

녹화·검색을 독립 작업 화면으로 추가하는 탐색 구조가 승인됐다. 기존 URL·직접 진입·권한 거부·admin의 Client Preview를 호환한다. admin·operator·viewer·integrator의 역할과 세부 scope는 서버가 판정한다. 현행 메뉴 정의·검증기는 실제 구현 단위에서 기능 정의와 함께 적격 후속 변경한다.

대표 화면은 **라이브 관제와 검색 결과·상세**다. U2에서 실제 영상·결과·원본 이동을 연결해 넓은 데스크톱에서 영상 비율·overlay 정합성, 정보 밀도, 선택 상태, 탐색·키보드·focus 순서를 확인한다. 검증한 typography·spacing·색상·상태·컴포넌트를 나머지 화면에 확장한다. 한국어·영어, light/dark와 반응형에서 같은 작업을 완료할 수 있어야 한다. 디자인 시스템의 기준은 제품 코드다. Figma는 선택 사항이며 Impeccable 등 디자인 도구는 필요할 때 보조적으로 쓴다. 정적 캡처나 도구 평가는 실제 조작의 완료 증거를 대체하지 않는다.

## 화면·서버·배포 경계

Ops/Client는 React·TypeScript·Vite로 재구성하되 진입점과 데이터 접근 경계를 분리한다. Auth와 공통 CSS semantic token을 공유하고 재사용할 컴포넌트와 필요한 접근성 기반만 도입한다. C++ 서버에서 같은 출처로 라우팅하며 기존 인증·권한·API·미디어 처리를 유지한다. 별도 프론트엔드 운영 서버·SSR·범용 상태 관리 프레임워크는 요구하지 않는다.

화면 렌더링과 WebRTC 연결, video·overlay·metadata 구독의 수명을 분리한다. 선택 전환·화면 이탈 때 요청 취소·늦은 응답 폐기와 미디어 자원 반환을 검증한다. 서버 작업이 화면보다 오래 살면 현재 권한과 작업 상태를 다시 확인해 관찰하거나 취소한다. 채널·PublishedView, 룰·채널의 복합 저장은 단계별 성공을 표시하고 재조회 후 누락된 연결만 안전하게 재시도한다. 현재 기능·자료 가용성, 오류·권한 회수, 이벤트·검색·녹화·근거·A 검토 간 이동에 필요한 응답만 보완한다.

Node.js는 개발·빌드에만 사용한다. 실제 개발에서 승인된 Node.js·패키지 버전과 lockfile, 라이선스·보안·배포 범위를 고정한다. 깨끗한 설치에서 재현한 번들의 입력·산출물 지문을 결속한다. [CMake](../CMakeLists.txt)의 네이티브 빌드와 [Linux Docker](../packaging/linux/Dockerfile)의 빌드·최종 이미지에 정적 자산을 연결한다. 누락·이전 번들·잘못된 MIME·경로 이탈·캐시 갱신·미인증 요청·오류 응답을 확인한다. 운영 시 외부 CDN이나 Node.js가 필요해서는 안 된다. macOS arm64와 Linux amd64의 기존 SDK 복원 결과를 사용한다.

## 단일 카메라 시각 탐색

| 경로 | 소스에서 확인한 현재 범위 |
| --- | --- |
| 일반 타임라인 | 채널·기간 조회 후 항목을 선택하면 검증된 형태의 미디어 URL을 로드해 **파일 시작**부터 재생한다. UTC 표시 구간·요청 fallback·이벤트 우선 표시는 파일 내 위치를 보증하지 않는다. [타임라인과 플레이어](../src/ingress/product_ui_page_scripts.cpp) |
| 검색 hit | 구조화 검색의 SearchSeek는 요청자·scope·채널·snapshot/hit을 확인하고 원본 또는 해당 원본에 대응하는 파생 출력의 현재 파일을 확인한다. 시각 근거가 없으면 파일 가용성과 seek 불가를 따로 반환한다. 시각 검색도 검증된 대표 프레임에서만 목표 초·프레임 길이를 제공한다. [구조화 검색](../src/ingress/recording_search_application_service.cpp) · [시각 검색](../src/ingress/visual_search_application_service.cpp) |
| UTC → 원본 | 내부 ResolveUtcLocations는 채널의 V2 mapping에서 UTC를 반열린 구간에 대조하고 time base로 정확히 표현할 수 있는 PTS만 돌려준다. 동일 파일의 복수 mapping과 겹치는 파일을 구분한다. 알려진 후보가 하나여도 미확인 mapping이 공존하면 Unknown이므로 후보 수만으로 채택할 수 없다. 이 판독기는 현재 일반 타임라인의 클릭 시각 API로 연결돼 있지 않다. [판독기](../src/recording/recording_read_service.cpp) · [경계 사례](../scripts/internal/recording_location_resolution_smoke.cpp) |
| 원본 → 파일 내 위치 | SourceSeek는 channel·segment와 프레임 증거를 열린 파일에서 검증한 뒤 고유한 샘플의 native PTS·edit time·timescale로 표시 초와 허용 프레임 길이를 구한다. V2 파일 증거는 검증한 미디어 핸들이 필요하다. DerivedSeek는 완료된 검증 작업·원본·출력·접근 단위와 파일 내 표시 위치까지 결속한다. [seek 판독기](../src/recording/recording_search_reader.cpp) |

**시간의 기준과 지원 자료.** 현재 writer의 UTC는 서버가 샘플을 관측한 시계로부터 추정한다. 최초 오차는 관측 구간 절반에 1ms를 더한 값이며 이후 커질 수 있다. PTS 재정렬 등으로 대응을 잃으면 `unknown`이 된다. 파일 프레임 증거 수집은 현 writer의 V2 H.264 경로에 한정된다. V1 또는 VP8/WebM 자료에 같은 보장을 확장하지 않는다. 검증된 파일 프레임으로 이동하는 기능은 카메라가 그 UTC에 촬영했음을 증명하지 않는다. [writer 시간 상태](../include/recording/recording_writer_time_state.h) · [파일 증거 수집 조건](../src/recording/gstreamer_segment_writer.cpp)

**U5 구현 목표.** 사용자가 한 카메라의 시각을 선택하면 기존 채널 권한 아래에서 서버가 UTC 후보, source/store/epoch·segment·mapping, 구간과 시각 품질(출처·불확실성·불연속)을 대조한다. 서버 추정 UTC는 오차 범위 전체가 하나의 유효한 mapping·원본·샘플에 귀속되는지 확인하고 시각 기준과 오차를 표시한다. 촬영 시계의 별도 근거가 없으면 카메라의 정확한 촬영 UTC로 표시하지 않는다. 고유한 원본·PTS와 파일 프레임 증거가 모두 성립할 때만 검증한 파일 핸들로 seek 목표를 반환한다. 이벤트 출력은 같은 원본에서 파생됐다는 검증이 있는 경우에 한한다. 제한 보완은 이 판독기들의 연결, 불가 사유와 UI 상태, 현재 미디어 요청의 권한·삭제·재생 보호 재확인이다. 검색 snapshot을 임의로 만들거나 브라우저에서 UTC 차를 영상 초로 추정하지 않는다. [미디어 요청과 Range 처리](../src/ingress/webrtc_http_server_runtime.cpp)

**검증 판정.** 정상 사례는 실제 원본의 독립적으로 식별한 프레임과 브라우저 위치를 비교한다. 올바른 파일·선택 세대에서 metadata 로드와 seek 완료, 디코딩 가능한 데이터, 프레임 길이 이내 오차를 확인한다. 오류·경계에는 끝점, 비정수 PTS, 공백·중첩·epoch 단절, UTC 불명·추정 오차가 프레임 또는 세그먼트 경계에 걸친 경우, 프레임 증거 누락, partial/fallback, 파일 교체·삭제·권한 회수, 전환 뒤 늦은 응답과 재생 보호 해제를 넣는다. 정확성을 입증할 수 없으면 이유를 표시한다. 파일 시작 재생은 별도로 표시하며 가까운 다른 영상으로 대체하지 않는다. 현 코드는 제한적인 연결 가능성의 근거다. 지원 자료를 늘리기 위해 원본 저장 형식 변경·범용 재생 엔진·대규모 녹화 재설계가 필요하면 개발 착수 전에 별도 결정한다. 다채널 동기 재생은 제외한다.

## 개발 단위와 인수

| 단위 | 구현 결과 | 단위별 확인 |
| --- | --- | --- |
| U1 제품 셸·Auth·빌드 | 두 프론트엔드 진입점, Auth 디자인, token·번들 배포 기반 | 기존 직접 URL·역할별 진입, 초기 설정·로그인·거부, 양쪽 배포에서 자산 누락·stale 거부 |
| U2 대표 화면 | 라이브 타일과 검색 결과·상세를 실제 미디어·검색 API에 연결 | 라이브 → 이벤트 → 원본, 결과 → 실제 재생, 선택 전환·권한·cleanup, 넓은 화면의 디자인 품질 |
| U3 관리 | 채널·PublishedView·사용자·접근 요청 관리 | 등록 → 공개 연결 → 실제 시청, 부분 저장·중복 재시도·권한 회수 |
| U4 분석 편집 | Rule·Profile·Scenario·geometry 편집과 채널 연결 | 영상 좌표·overlay, 저장 payload와 재진입, 실패 후 복구 |
| U5 재생·이벤트 | 카메라·기간·그래픽 타임라인과 이벤트 상세·snapshot/clip | 위 시각 탐색 정상·거부 판정, 원본 보호, 이벤트와 관련 영상 연결 |
| U6 검색·근거·보조 화면 | U2를 재사용해 남은 검색, 증거 생성, A 검토·설정과 기존 보조 화면 이관 | 검색 조건 → 결과 → 정확한 원본 → 근거 생성 → A 검토, 기존 기능 누락과 역할별 비노출 확인 |
| U7 통합 후보 | 빌드·배포, 문서·Inventory·현행 정의와 실제 결과 정렬 | 영향 기능 적격 검증, 독립 검토·증거 결속, 플랫폼별 결과·최초 실패·cleanup·원격 게시 확인 |

U1~U7은 통합 단계다. [공통 개발 방법론](development-methodology.md)을 적용한다. 이 문서를 다음 버전 양식으로 사용할 때 목표·비범위·보호 계약, 요구와 화면·아키텍처 결정, 플랫폼·의존성, 기능별 ID·선행 관계·산출물과 정상·오류·경계 완료 조건, 영향 회귀·단계 CI·공식 인수, 특수 예산과 최종 판정을 해당 버전 값으로 확정한다. 실행 결과는 Backlog에 둔다.

### 구현 전 영향 조사와 완료 조건

구현 전에 작업별 기능 ID·역할·route/control/action·기대값과 실제 소비자를 대응시킨다. CMake의 C++ HTML/CSS/JS 원본·문자열·바이트·해시, 메뉴·URL·DOM selector·접근성 이름, 디자인 토큰·번역·테마·위험 작업 확인, Runner·Fixture·Oracle·시각 기준·CI, Docker 및 패키지 자산을 함께 조사한다. 인증·미디어·녹화·검색·증거·A 검토의 수명까지 묶어 영향 원인을 한 번에 수정하고 저비용 정적·오프라인·컴파일 검사를 먼저 수행한다. 작은 변경마다 전체 Runtime·UI를 반복하지 않는다. [기능 Inventory](project-feature-test-inventory.md) · [UI 실행 소비자](../scripts/internal/run_recording_ui_acceptance.mjs)

실제 UI는 Policy v4에 따라 기능별 직접 조작과 completion oracle, role/scope·viewer 비노출, 320/390/760/1180 너비와 light/dark를 확인한다. 대표 관제·검색에는 넓은 업무용 데스크톱도 포함한다. [실제 UI Policy v4](manual-ui-fulltest.md) · [검증 정책](stream-verification.md)

후보 마감에는 Auth·Ops·Client 이관과 누락 해소, 대표 화면의 디자인 품질·핵심 흐름, 인증·권한·미디어·녹화·검색·증거 보호, 신규·영향 기능의 적격 증거, 재현 가능한 번들·배포와 U7 마감이 모두 필요하다. macOS arm64 네이티브와 Linux amd64 Docker 결과를 각각 기록하고 Apple Silicon 에뮬레이션 결과에는 그 환경을 표시한다. Native x86-64 실기 판정은 해당 호스트 근거가 필요하다. 공식 30분 필수 및 실제 UI 전체 검증, 120분의 필요성 판정과 별도 실행 승인은 [릴리즈 정책](release-policy.md)에 따른다. 개발 완료 후보 이후 버전 최종 마감과 Release는 각각 사용자 승인이 필요하다.

### 기능별 완료 조건과 예산

| 단계 | 기능 | 선행 기능 | 필수 검사와 완료 조건 |
| --- | --- | --- | --- |
| U1 | VMS-BUNDLE | 개발 준비 | 고정 Node·lockfile의 두 진입점, CMake·Docker 배포 입력, 같은 출처의 역할별 자산 요청에서 MIME·캐시·누락·이전 버전·권한 경계를 확인한다. |
| U1 | VMS-SHELL | BUNDLE | Ops·Client의 기존 직접 URL, 역할별 메뉴와 새 작업 화면 탐색, 한국어·영어·반응형·테마·키보드를 확인한다. |
| U1 | VMS-AUTH | SHELL | 서버 렌더링 로그인·설정·초대·접근 요청·암호 변경·거부에서 입력, 성공 후 이동과 오류 복구를 확인한다. |
| U2 | VMS-LIVE | SHELL, AUTH | 채널 선택, 레이아웃과 영상·overlay·이벤트·Client Preview를 실제 시청하고 전환·이탈 시 구독과 미디어 반환을 확인한다. |
| U2 | VMS-SEARCH-DETAIL | LIVE | 실제 검색 결과에서 상세와 검증된 원본 재생으로 이동하고 선택 교체·권한 오류·넓은 화면을 확인한다. |
| U3 | VMS-CHANNELS | LIVE | 채널 등록·PublishedView 연결과 실제 시청, 부분 저장 뒤 재조회·누락 재시도를 확인한다. |
| U3 | VMS-USERS | AUTH, CHANNELS | 사용자·초대·접근 요청에서 역할·승인·철회와 마지막 관리자 보호를 확인한다. |
| U4 | VMS-RULES | CHANNELS | 영상 좌표에서 geometry와 Rule·Profile을 저장하고 재진입·실패 복구·채널 연결을 확인한다. |
| U4 | VMS-SCENARIOS | RULES | Scenario 설정과 채널 적용, 실패 후 재조회에서 기존 판단·payload를 확인한다. |
| U5 | VMS-TIMELINE | SEARCH-DETAIL | 카메라·기간·그래픽 타임라인에서 UTC/PTS·열린 파일 프레임·추정 오차의 유일성, 정책상 불가 사유와 재생 보호 반환을 확인한다. |
| U5 | VMS-EVENTS | TIMELINE | 이벤트 필터·상세·검토에서 snapshot·clip과 관련 원본을 열고 오류·권한 철회를 확인한다. |
| U6 | VMS-SEARCH | SEARCH-DETAIL, EVENTS | 구조화·장면 검색의 조건·범위와 페이지 전환, 취소·오류·재생 readback을 확인한다. |
| U6 | VMS-EVIDENCE | SEARCH | 선택한 원본·출처로 증거를 생성하고 실제 결과·오류 및 권한 변경을 확인한다. |
| U6 | VMS-REVIEW | EVIDENCE | A 기록 검토를 생성·재조회·취소하고 원본·결과·권한 결속을 확인한다. |
| U6 | VMS-OPS-DASHBOARD | EVENTS, CHANNELS | Home·Dashboard의 요약과 직접 진단 이동, 비어 있거나 일부만 가용한 상태를 확인한다. |
| U6 | VMS-CLIENT-DASHBOARD | LIVE, EVENTS | 허용 뷰 상태·기존 이벤트·접근 요청과 viewer 비노출, admin Preview를 확인한다. |
| U6 | VMS-INTEGRATIONS | REVIEW, OPS-DASHBOARD | 기존 연동·VLM 보조 설정 및 잔여 운영 화면의 직접 진입과 권한·실패 처리를 확인한다. |
| U7 | VMS-ACCEPTANCE | U1~U6 전체 | 플랫폼별 깨끗한 배포·기동·핵심 흐름, 기능별 정책 증거, 안정화·30분·Policy v4 실제 UI·필요한 120분·cleanup과 원격 후보를 대조한다. |

[공식 인수의 전체 수집과 재검증](development-methodology.md#공식-인수의-전체-수집과-재검증)을 적용한다. 버전 계획에는 영역별 독립 실행 조건·차단 의존성·승계 단위와 전체 재실행 조건을 기록한다. 안정화 전체 합격 여부와 해당 후보는 [Backlog](development-backlog.md)에서 확인한다.

macOS arm64와 Linux amd64 Docker 깨끗한 빌드·배포는 플랫폼별 1+1묶음이다. U7 안정화 기본 예산은 1+1회이며 사용자 추가 승인과 누적 소비는 Backlog에서 확인한다. 이후 30분·실제 UI는 각각 1+1회, 필요성을 후보에 결속한 120분은 버전 전체 1+1회다. 단계 통합 CI는 해당 workflow당 1+1회다. main에 dispatch가 등록되지 않은 때에는 같은 예산에서 해당 후보의 checkpoint ref를 일반 push한다. 실패·취소도 소비하고 최초 실패·미실행과 에뮬레이션 여부를 보존한다. 개인 사용량과 실행 원본은 비공개 원장에서 관리한다.

### 집중 검증과 증거 승계

U1~U7 전체에서 집중 진단·보정 검증을 승인받았다. [실행 구분과 승계 기준](development-methodology.md#검증-선택과-복구)과 [기능별 조건](#기능별-완료-조건과-예산)을 적용한다. 통합 CI와 공식 인수의 명시 상한을 유지한다.

18개 기능과 필수 인수 후 실제 경험을 공통 방법론과 상세 계획 양식에 반영해 게시한다. 최종 판정은 `V460_DEVELOPMENT_COMPLETE_AWAITING_USER_CLOSEOUT`이다.

### 후속 버전 계획 작성 기준

v4.7.0부터 이 계획의 구성을 따라 사용자와 제품 목표·비범위·불변 계약, 화면별 권한과 오류 흐름, 아키텍처·플랫폼·의존성을 확정한다. 각 기능에 ID, 선행 ID, 산출물, 정상·오류·경계의 독립 기대값, 관측 방법과 완료 조건을 적는다. 영향 회귀와 통합 CI 지점, 인수별 환경·예산·특수 조건, 최종 판정과 별도 마감 권한을 명시한다. 공통 절차는 [공통 방법론](development-methodology.md)을 참조한다. 계획 분량은 요구사항에 맞춘다. 승인한 계획을 게시하고 원격을 확인한 뒤 정확한 경로와 SHA를 짧은 Goal에 넣는다. 이전 버전의 소비와 일회성 예외는 당시 기록에 남긴다.

### 실제 개발의 사용량 중단 조건

사용량은 사용자가 관리한다. 주간 비율과 관측 가능 여부를 실행 조건으로 사용하지 않는다. 과거 중단은 기록으로 보존한다. 승인된 작업·예산, 실제 서비스 한도와 안전 상한을 적용한다. 추가 초기화와 유료 크레딧 사용 권한은 없다.

현재 실행 범위와 일시 예외는 [Backlog](development-backlog.md)의 최신 지시를 적용한다. 이 계획만으로 공식 인수를 재개하지 않는다. 120분은 필요성과 승인 범위를 실제 후보에 연결한다. 버전 마감과 발행 권한은 별도다. [관측과 재개 명령](development-guide.md#개발-단위-착수와-재개)
