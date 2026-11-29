# S11 최종 30분·UI·장시간 증거 결속

독자: v4.1.0 검증·릴리즈 담당자. 수명: S11 최종 실행과 공개 판정까지.
정책 source-of-truth는 `AGENTS.md`, 실행 전 기능·UI 정의는 중앙 테스트 기록과
`docs/manual-ui-checklist.md`다. 이 문서는 실제 실행 결과와 미실행을 구분한다.

현재 작업은 아래 **B11 저장·관측 보완 절**이다. B10의 120분 실패 후 제품 저장/복구와
관측 구조 구현·관련 집중 검사와 B10 실제 metadata 단기 대조를 마쳤다. 전체 자원/장시간
판정은 남아 있다. 그 앞의 표는 해당 실행 당시 이력이며 현재 전체 완료 판정이 아니다.
실행 기록의 개별 source와 한계를 유지하고 새 장시간/UI·푸시는 이번 범위에 포함하지 않는다.

## B11-O02 실제 보존 자료·마감 판정

`bash scripts/internal/verify_recording_current_observer.sh --metadata-self-test`는 exit0,
5/5·22,354ms였다. [전수5행·실측·정리](public-evidence-7bac1575c71cd4f5.txt)를 보존한다.
88파일 원문 해시를 대조한 소유 복제본에서만 제품 checkpoint를 수행했다. 원본 archive는
불변이며 이 입력은 실패 순간이 아닌 종료 후 metadata다. 미디어가 없어 실제 영상/HTTP
확인 또는 장시간 완료로 사용하지 않는다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| 고정 입력 검증 | archive SHA와88파일 byte/hash·안전한 basename·원본1,116/삭제1,110 독립 집합 | pass | UTC/PTS를 JS 숫자로 제품 입력에 재저장하지 않음 |
| 제품 준비 | 별도9,930.67ms, 영수증1,110/live6/full tombstone0 | pass | 기존 복구15초 유지; snapshot27,212,677→2,095,644B |
| 실제 관측 backlog | native Normalize+JS prefix/progress,4,452개 고유 mutation·35 batch·11,090.57ms | pass |128행/batch, 전체 관측15초 유지. 첫/최대744.05ms, 마지막239.93ms |
| 동일 종료점 비용 | 같은 코드/자료의 one-shot723.35ms, warm5회40.41~42.30ms | pass | 세션 cache snapshot40hit/1miss,identity3482hit/44miss,논리14,118,265B; 실제 RSS 상한 판정 아님 |
| 무변경·정리 | 관측 전후 durable 파일 byte 동일, child 정상 종료, owned root61,861,887B 제거 | pass | wrapper absent=true; 서버/포트 없음 |

단순 스크립트 문구나 작은 fixture가 아니라 실제 실패 규모의 입력과 실제 정규화 경로를
확인했다. 다만 더 큰 누적 규모의 concurrent HTTP·장시간 저장량 및 자원 추세까지
검증하지 않았다. cold journal/identity는 삭제하지 않았고 수명에 따라 계속 늘어난다.
따라서 현재 결과만으로448MiB 전체 root 상한이나120분 통과를 보장하지 않는다.

| 번호 | 사용자 지시 | 처리 상태 | 결과 | 근거 |
| --- | --- | --- | --- | --- |
| 1 | 현재 상태/삭제 증거 계약 보완 | 완료·커밋 | 영수증/cold 상세 경계·보호/복구 계약 | 2dc9a329, B11 계약 |
| 2 | 제품 저장·복구 구조 보완 | 완료·커밋 | receipt codec/projection/current maps·cold 소비·SQL/호환 회귀 | cf36c418,6098acf8,e5b2b140 및 아래 P01~03 결과 |
| 3 | 관측 구조 보완·단기 대조 | 완료 | persistent 세션·bounded parser 재사용·안전/기존 회귀·실제 자료5/5 | b360b117,33542e22, O02 기록 |
| 4 | 분할 커밋 | 수행 | 통과 단위만 분리; O02와 최종 기록을 별도 마감 | Git 이력 |
| 5 | 새 장시간/UI·푸시 | 미수행 | 이번 요청 비범위 | AGENTS3·5·7.6 |

후속은 (1) 큰 누적 규모의 보존 이력 증가·삭제 이력 timeline 재획득 비용 판정,
(2) 이번 제품 diff의 실제 HTTP·이벤트/재기동 회귀와 기존30분/UI 증거 영향 확정,
(3) 준비가 닫힌 코드에서 별도 승인된 녹화120분·자원/최종 S11 판정이다.
과거 상세의 영구 회수는 참조·ID 충돌·복구 의무를 새로 정해야 하므로 자동 구현하지 않았다.
이 문서는 이번 범위 마감이며 릴리즈 잔여 전수 재감사나 공개 승인 완료가 아니다.

token start/end/consumed는 전용 집계 부재로 미집계, elapsed는 실제 runner 값이다.
마감 문서 링크 최초 검사는 새 heading의 가운데점을 빠뜨린 anchor2개로 exit1이었다.
heading과 같은 anchor로 수정하며 이 문서 결함을 제품/관측 실패나 예상 RED로 바꾸지 않는다.
수정·최종 링크 추가 후 동일 링크 검사 exit0(markdown361/links14570/anchors207), 공백 검사 exit0,
주석 정책 검사 exit0(1258파일/누락0/영문전용0), 새 test의 node 구문과 wrapper의 bash 구문
각 exit0이다. 이전 제품 문서 검사 원출력187B도 [보존](public-evidence-4fae8c1f4fa878e1.txt)한 뒤
동일 byte 확인 후 임시 사본을 삭제했다. transport 임시 디렉터리와 계획했던 별도 임시 root도 부재다.
O02 추가는 검증 전용 mode/분기이며 O01의 normal/transport 경로는 불변이다. 위33개를
다시 전체 실행하지 않았고 새 mode의5개를 별도로 실행했다. 제품 소스·archive는 O01 build와 같다.

## B11-O01 해석 재사용 준비 단위

### 세션 연결·안전 회귀 완료

관측 전용 native 세션을 실행 수명에 묶고 요청별3초/출력32MiB·단일 요청·실패 고정·
UTF-8 엄격 수신·종료 대기를 추가했다. longrun drain/정리가 이를 await한다. snapshot/identity
재해석은 bounded 캐시를 사용하지만 매번 원문/SHA·root/inode·chain 의미·전체 prefix를
대조한다. 이력 전체 읽기와 최소 identity 증가까지 제거한 구현은 아니다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-O01 실제 native/session | `bash scripts/internal/verify_recording_current_observer.sh --generation-self-test`, exit0,33/33,10,794ms | pass | [전수33행](public-evidence-30da0db816f88daa.txt), 실제 writer·삭제/회전·상태/prefix·해석 재사용·root/inode/내용 변조·부분행·출력/종료 반례 |
| B11-O01 기존 관측기 | 동일 wrapper `--self-test`, exit0,67/67,30,934ms | pass | [전수67행](public-evidence-eb605e5b0de38ab1.txt). 의도된 기존 단일 대용량 normalize 진단의3초 timeout은 이력이며 bounded 정상 경로67 PASS와 구별 |
| B11-O01 진행 판정 | `node scripts/internal/recording_longrun_progress.test.mjs`, exit0,45/45,53ms | pass | [전수45행](public-evidence-a1a5a04f36f27142.txt), 실제120분 아님 |
| B11-O01 진단·정리 계약 | `node scripts/internal/recording_current_longrun_diagnostics.test.mjs`, exit0,10/10,5.93ms | pass | [전수10행](public-evidence-e3d0f7e8c1d54e39.txt) |
| B11-O01 reader 영향 검사 | `node scripts/internal/recording_journal_reader.test.mjs`, exit0,40/40,94ms | pass | 도구 출력에서40개 확인. 이 검사의 원출력 파일 미보존으로 최종 증거 승계에는 사용하지 않음; reader 로직은 변경하지 않음 |
| B11-O01 초기 인수 실패 | async test의 `assert.rejects(session.request(...))`에 즉시 throw 표현식 전달, exit1 | fail | native 파일 거부를 검사 자체 실패로 처리했다. [인수 원출력](public-evidence-0734b4160484ca36.txt); async 함수로 감싸 기대 오류 수신 후33 GREEN |
| B11-O01 메인 반례 준비 오류 | 새 malformed 입력 검사에서 다른 block의 root 변수 사용, exit1,21 PASS/1 FAIL | fail | [원출력](public-evidence-5d84d0a99c6ed86d.txt); 소유 generation 경로로 고친 뒤 동일33 GREEN. 제품 오류·예상 RED 아님 |

이전 담당자의 중간 실행5개와 transport6개 로그도 같은 디렉터리에 `b11-o01-generation-selftest*`,
`b11-o01-transport*`로 보존한다. 동일 검사 결함의 반복 실행은 필요한 제품 재검증으로
정당화하지 않는다. 메인이 회수해 즉시 throw 원인을 특정하고 수정했다. 새 세션 구현도 독립
RED보다 구현을 먼저 작성한 절차 누락이 있으며 실제 GREEN을 RED 이력으로 바꾸지 않는다.

최종 [소스 hash](b11-o01-source-sha256.txt)와 [실패 root 정리 전수](b11-o01-cleanup.json)를
보존했다. ps가 sandbox에서 거부되어 읽기 권한 확인 후 관련 PID0을 확인했다. 실패 소유
root5개60,919,156B를 dev/inode/uid 대조 후 삭제하고 부재를 확인했다. 각 root의277개
plugin 링크만 제거했으며 설치 원본은 바꾸지 않았다. 재현 자료는 코드·실패/최종 로그에 남아
다시 생성 가능하다. 성공 wrapper root12,446,860B·12,030,455B는 runner가 삭제했다.
서버·포트 실행 없음. token 집계 없음. 실제 B10 규모 비용·HTTP·120분은 아직 미완료다.

선택적 `RecordingIdentityShardParseCache`를 추가했다. 엄격 parser가 만든 불변 값만
content hash에 결박해 보관하고, 새 입력·0/작은 예산·crypto-off는 기존 parser로 처리한다.
chain의 descriptor hash·store/generation·순서·ID 충돌·호출자 admission은 매번 검사한다.
기존 제품 호출은 기본 `nullptr`로 캐시를 사용하지 않는다. 실제 관측 세션 연결은 아직 검증 중이다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-O01 parser·chain 회귀 | `bash scripts/internal/verify_recording_identity_shards.sh`, exit0; crypto-on14·off8 새 개별 검사 및 기존6 scenario | pass | [전수 원출력](public-evidence-e624ad078ad12d68.txt). 동일 값/새 값·canonical/손상·0/작은 예산·ID/순서 반례 |
| B11-O01 제품 build | `./server.sh build`, exit0; media_server100% | pass | [build 출력](public-evidence-d19188e1a379ff8a.txt), 최초 configure/첫 compile은 도구 반환에서 확인했으며 파일에는 이후 출력 보존 |
| B11-O01 TDD 절차 | 독립 RED보다 구현을 먼저 작성 | fail | 절차 누락을 기록하며 GREEN을 RED→GREEN으로 소급하지 않음. 위 실측 PASS 자체와 구분 |

캐시 논리 상한은16MiB이며 RSS 상한이 아니다. 공유 대여 값은 eviction 뒤에도 해당 호출
수명까지 유효하다. owned build fixture는 runner `removed=true`, 서버/포트 없음.
token start/end/consumed 및 명령 전체 elapsed는 전용 집계 미보존으로 미집계다.
문서 링크361개·14558 links·공백 검사 exit0. 관측·실제 규모·장시간/UI PASS는 아니다.

## 실행 범위와 증거 영향

| 테스트 카테고리 | 판정 | 직접 근거 | 근거 파일·기능 ID | 실행 승인 상태 |
| --- | --- | --- | --- | --- |
| 안정화·30분 | 진행 대상 | 사용자 1번 지시·S11 필수 gate | `verify-predev --soak-minutes 30`, B09-F01 | 승인·실행 |
| UI baseline 424 | 실행 완료·PASS | 과거 424/424는 source `8fa98a99`에 결속; 현재 source `5aed4af1`에서 전수 재실행 | `./test_ui.sh`, [개별 결과](ui-baseline-items.md) | 승인·424개 적격 및 cleanup PASS; 녹화 8 ID는 별도 |
| 녹화 UI 8 ID·31 action·시각 교차 | 일부 실행·미완료 | 현재 릴리즈 432 ID의 신규 영역; 인앱 브라우저 영상 조작 중 탭 충돌 | `docs/manual-ui-result-template.md`의 I27~I34, 아래 실패 기록 | 승인; 원인 미확정이므로 전체 적격 보류 |
| 공통 120분 | 증거 범위 판정 | 과거 80회·409 PASS는 이전 바이너리; RTSP/WebRTC 경로 불변과 녹화 저장 변경을 구분 | `common-120-pass.md`, B08-R/C/Q | 현재 소스의 전체 PASS 자동 승계 금지 |
| 녹화 전용 120분·자원 | 진행 대상 | 사용자 2번 지시·저장/삭제/복구 직접 변경·과거 세 차례 FAIL | `verify-v410-recording-longrun --duration-minutes 120` | 승인; 1번 통과 뒤 실행 |
| 외부 서비스·실기기 | 미진행 | 사용자 명시 제외 | AGENTS 7.6 | 제외, PASS 아님 |

이전 UI 424/424·시각80은 실제 실행 이력으로 보존한다. 그러나 현재 소스의
`/ops/events` 녹화 초기 선택 로직과 저장·재생 조회 경계가 바뀌었으므로
이를 현재 432개 전체 적격으로 소급 승격하지 않는다. RTSP/WebRTC decoder·ICE
경로의 기존 codec67/ICE8 단기 증거는 해당 경계에 한정해 유지한다.

## 30분 실행과 최초 실패

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| 첫 실행: 서버 시작 | 같은 30분 명령의 `server-start-queue-256` | fail | 로컬 RTSP bind `Operation not permitted`; soak 미진입·제품 실패 미판정. 3 pass/1 fail, 나머지 건너뜀. 원문 서버 로그에는 source URL이 있어 저장소에 보존하지 않음 |
| 권한 조정 후 통합 smoke | 로컬 소켓 권한의 같은 명령, `integrated-smoke` | fail | 71개 파일의 상단 용도 주석 누락·영어 전용 주석 1개. 4 pass/1 fail, soak 미진입. [실패 요약](predev-30-comment-fail-summary.json), [정적 실패 원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`predev-30-comment-fail.log.gz`) |
| 한정 수정·집중 검증 | 71개 파일의 한글 용도 주석과 영어 주석 1개 번역, `verify-code-comments` | pass | 1,253파일·누락0·영어전용0; 변경은 주석뿐, 제품 로직·합격 기준 불변 |
| 최종 30분 | `./server.sh verify-predev --soak-minutes 30 --fail-fast --heartbeat-interval 60` | pass | G03 writer 반영 최종 재실행 exit0, 2,438초·실제 반복20회, 109 pass/0 fail/0 notRun. 외부 TURN 1건 skip은 제외 범위. [전수 109행](predev-30-items.md)·[구조화 요약](predev-30-summary.json)·[보고](predev-30-report.md)·[원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`predev-30.log.gz`) |
| 종료·정리 | 정상 종료 원장의 서버 2개 PID와 TCP 8081/8555 | pass | 양 PID aliveAfter=false, LISTEN 없음, ports-clean. [민감 서버 로그 제외 개별 로그](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`predev-30-steps.tar.gz`) 278파일 |

최종 요약 SHA-256은 `7fa011bd59a8933ff2f0db7251b85932b0807dce48ca57d9a340918ce2662371`,
로그 묶음은 `a70f0e8fa1c2f7b5e85b0fda19ab64d8a28d2fe0984538d180b19f8ae1c4ba4b`다.
압축 원출력은 복원 후 임시 원본과 byte 비교했고, 민감할 수 있는 `server.log`는
묶음에서 제외했다. 요약의 110 step 중 109개 실행 PASS와 외부 TURN skip 1개를
분리했다. 최종 실행 당시 제품 소스는 `3bf07716`, 작업 트리의 추가 수정은 주석뿐이다.
token start/end/consumed는 전용 집계가 없어 미집계이며 source는 로컬 명령의
원출력·구조화 요약이다.

## 임시 산출물 정리

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | ---: | --- | --- | --- |
| `/tmp/media_server_predev-1790382503-53822` | 첫 권한 실패 실행 로그 | 24 KiB | 실패 원인·포트 확인 후 정확한 root 삭제 | 부재 | 첫 실행 로그·직접 stat |
| `/tmp/media_server_predev-1790382557-54079` | 주석 gate 실패 로그 | 44 KiB | 안전한 요약·정적 로그 이관 후 삭제 | 부재 | 위 실패 보존물·직접 stat |
| `/tmp/media_server_predev-1790383000-55400` | 최종 30분 개별 로그 | 1,064 KiB | `server.log` 제외 278파일 압축·대조 후 삭제 | 부재 | SHA·archive 목록·직접 stat |
| 실행 소유 `.media_server` 2개 및 `.media_server.test` 2개 | 격리 상태·통합 상세 자료 | 각각 64/64 KiB·20/104 KiB | 당시 생성·소유권·포트 확인 뒤 정확한 root만 정리 | 부재 | 사전 Git clean, 소유 UID·inode·종료 원장 |
| `/private/tmp/media-server-s11-final-ZiYEMh` | 보고서·캡처 임시 경로 | 220 KiB | 필요한 결과 이관·byte 대조 후 정확한 root 삭제 | 부재 | 저장소 보존물·직접 `test ! -e` |
| `.media_server.test/v4.1.0/ui-acceptance-current` | 실제 UI 424개 작업용 원본 | 약 343 MiB | 4,564파일 전체 archive 무결성·hash 확인 후 정확한 root 삭제 | 부재·압축본으로 복구 가능 | 같은 날 생성된 단일 run·UID/inode·서버/포트 종료 대조 |
| `/private/tmp/media-server-s11-ui-bx58o8` 및 임시 archive | UI launcher 로그·압축 중간본 | 로그 약 28 KiB·archive 약 16 MiB | 저장소 gzip 원문 hash·archive hash 대조 후 정확한 대상 삭제 | 부재·저장소에 보존 | 실행 소유 경로·단일 로그 확인 |

## 실제 브라우저 공통 UI 424개

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| 공통 424개 exact | `./test_ui.sh`의 실제 Playwright 브라우저 action 424개 | pass | exit 0, selected/attempted/pass 424/424/424, fail/notRun/unsupported/runnerAbort 0. [개별 424행](ui-baseline-items.md) |
| Policy v4 적격 | 실제 DOM·action·완료 oracle·시각 교차·출처·redaction | pass | policyEligible/Qualified 및 uiFulltestPass true, manualIntervention=false, failedInteraction=0, unapproved console 0, final integrity PASS |
| 서버·임시 자원 | PID 86985 종료, 포트 53967/53968 해제·재바인딩, 격리 fixture 삭제 | pass | 실행 summary cleanup PASS; 브라우저 증거 원본은 아래 압축 보존 |

실행 source는 `5aed4af1`, 제품 바이너리 SHA-256은
`6c2149d468bb7f86cb29f1d683eec6cb21c7f2b383e0c4619fe4f35db2a6aabc`다.
[전체 424개 상세 증거](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`ui-baseline-full.tar.xz`)는 4,564파일·원본 약 343 MiB를
압축한 약 16 MiB 자료이며 SHA-256은
`90c9f628de5776770f4c3c7dfc74976270f3e830839f2ef0101d816835d8c28c`다.
archive 자체 검사와 저장소 사본 hash 대조를 통과했다. [실행 로그](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`ui-baseline.log.gz`)와
원출력의 최종 summary도 압축본 안에 있다. 메인은 320 dark와 1180 dark 대표 화면을
직접 확인했고 전체 visual/action 적격은 Policy v4 독립 판정에 근거한다.

이 PASS는 기존 공통 424개에 한한다. 녹화 I27~I34 8개 ID·31개 세부 action의
현재 실행은 일부이며 아래 실패로 중단됐으므로 v4.1.0 전체 432개 UI PASS가 아니다.

## 녹화 UI 일부 실행과 중단

`--ui-direct --ui-anchor-utc-ms 1790387894111 --ui-seek-fixture` 격리 서버에서
실제 인앱 브라우저로 I27 정상/빈값/역전/페이지, I28 이벤트 우선, I29 겹친 원본
보기·선택을 조작했다. I30의 10초 H.264 MP4는 metadata 1280×720·readyState4와
재생 중 `currentTime` 0.129→7.741초가 직접 관측됐다. 그 다음 브라우저의
내장 영상 버튼 조작에서 해당 탭이 `This page crashed`로 전환됐다. 이후 서버의
`/ops/events`는 별도 로컬 HTTP 200이고 PID 21466의 포트 63053은 LISTEN이었다.
이는 브라우저 탭 충돌의 직접 증거이나 원인을 제품/브라우저 중 하나로 확정하지 않는다.
I30 일시정지·탐색 및 I31~I34는 미실행/미완료이며 전체 31 action 적격은 미완료다.
이 실행은 시각 화면의 저장소 보존 screenshot/trace가 없어 앞의 부분 관측도
Policy v4 개별 대체 증거로 승격하지 않는다.

인증 fixture는 별도 `--ui-auth-direct`로 준비했으나 임시 자격증명 파일을
인앱 브라우저로 여는 시도가 브라우저 보안 정책에 의해 차단됐다. 우회하지 않고
실제 로그인·역할별 조작은 미실행으로 남겼다. 두 fixture 모두 종료 exit0,
제품 PID 21316/21466 정상 종료, 각 격리 root 삭제·RTSP/HTTP 포트 해제,
임시 `ui-login-once.json` 부재를 확인했다. 충돌한 에이전트 생성 브라우저 탭은
브라우저 정책이 닫기 호출도 차단하여 최종 자동 정리를 확인하지 못했다.

1번 UI gate가 미완료이므로 순차 조건에 따라 2번 녹화 전용 120분·자원 검사는
실행하지 않았다. 과거 공통 120분은 녹화 기본 비활성·이전 바이너리의 공통
미디어 경계에 한정된 이력이다. 현재 녹화 자원 PASS나 120분 전체 승계로
표현하지 않는다. PR·병합·태그·Release는 이번 승인에 포함되지 않는다.
[릴리즈 잔여 전수 판정](readiness.md)은 성공·실패·미실행과 승인 경계를 분리한다.

## B10 재개: 준비 보완과 원인 구분

사용자는 준비 보완 → I30 집중 원인 구분 → 녹화 UI 31 action → 녹화120분 →
S11 마감 순서를 승인했다. 이전 실패 기록은 위와 같이 보존한다.
Codex 로컬 로그에서 해당 시각 renderer `reason=crashed`, `exitCode=5`를 확인했다.
원인 stack은 없으므로 제품 일시정지 결함·특정 signal·GPU 원인을 단정하지 않는다.
후속 브라우저 목록의 빈 배열로 이전 탭 정리는 확인했다.

[B10 준비 결과](b10-ui-prep.md): 새 임시 계정의 메모리 전달, 취소·오류·로그 수집
실패 경계 6개와 기존 인증/seed 21개·Range proxy 11개를 통과했다.
제품 로직·기존 상한·합격 기준은 변경하지 않았다. 실제 I30 및 31 action은
이 결과로 대체하지 않는다. 새 실행기는 실제 실행 전에 성공/실패 oracle와
증거 보존 경계를 검토 중이며, 이 절 시점의 120분은 아직 미실행이다.

이후 [B10 I30 집중 검사](b10-i30.md)는 native 키 한 번의 이동량을 잘못 가정한
검사 실패 두 회를 보존한 뒤 최종3/3·정리를 통과했다. 제품 변경은 없고,
31 action·전체 시각 적격 및 120분은 다음 단계다. 임시 증거 세 root는
36파일 원본 byte 대조 후 제거했으며 필요한 증거는 약3.9MB 압축본으로 복구할 수 있다.

## B10 녹화 UI 최종 교차 판정

[전수 결과](b10-ui.md): 최종31/31 action, 실제8개 viewport/theme의 필터·영상/control,
역할/scope·console·redaction·hash·정리를 메인이 대조해 추가8 ID를 적격으로 판정했다.
baseline424와 합친 현재 UI 대상432 ID를 충족한다. 이전 실패와 native Chrome fallback은
그대로 보존하며, runner의 자동 uiFulltestPass=false를 수정하지 않았다.
제품 SHA는 이전30분·424 실행과 같고 검증기·격리 fixture만 보완했다.
다음은 승인된 녹화120분·자원 판정이며 아직 실행하지 않았다.

## B10 녹화120분 실패와 후속 경계

이후 실행은 약18분48초에 `observer-native-timeout`으로 exit1이었다.
개별1555 PASS/1 FAIL이며120분을 완료하지 못했다. 실제 상태 HTTP225회는200·
최대1,548ms, 서버/포트/UDP·소유 임시root 정리는 완료했다.
검증기의 전체 snapshot/identity 재처리 비용과, 삭제된 segment/tombstone 상세의
현재 snapshot 중복 누적을 확인했다. 종료 뒤 read-only 진단1회는2.63초였으며
제품 수정·timeout 확대·장시간 반복은 하지 않았다.
[원출력·1,556개 전수·원인·재현 입력·정리](b10-longrun.md)와
[현행 릴리즈 잔여](readiness.md)를 따른다.1~3분할 커밋은 보존하고4번 실패로5번
S11 마감·푸시는 보류한다. 앞의30분·UI432 ID 증거를 이 실패 때문에 자동 폐기하지 않는다.
# B11 저장·관측 보완 착수 및 계약 판정

이 절은 후속 사용자 승인(제품 저장·관측 구조 1~3, 분할 커밋)을 기록한다.
기존 B10의 120분 실패는 아래 이력과 원증거 그대로 유지한다. 이번에는 새 장시간/UI·푸시를 실행하지 않는다.

### B11 제품 경로 연결 중간 결과

아래 focused·영향 회귀와 실제 metadata 검증을 마쳐 제품 연결 단위를 별도 커밋한다.
관측기·실제 HTTP·120분·S11 전체 완료는 아니며 codec/projection 준비 커밋과 구분한다.
메인이 구현을 회수하여 삭제 lifecycle·cold 원본/binding/job 재획득·역사 타임라인을 연결했다.
삭제 상세는 current map/SQLite/snapshot에서 영수증으로 바꾸지만 검증된 원장 이력은 보존한다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11 lifecycle 최초 RED | generation consumers, exit1 | fail | 삭제 뒤 상세 제거는 됐지만 lifecycle 확인 실패. [마지막 tool 출력](public-evidence-61bfa04c2460a5ab.txt)만 보존되어 초기 hash header는 미보존 |
| B11 consumer 1차 | 같은 runner, exit0 | pass | [로그](public-evidence-3ef281df06757ddc.txt). 이후 완료 job·타임라인 경계를 추가했으므로 전체 마감 증거 아님 |
| B11 완료 job | 같은 runner, exit0 | pass | [로그](public-evidence-34b0af0aee99d7f4.txt). 파일명의 final은 전체 마감 의미가 아님 |
| B11 타임라인 누락 | 같은 runner, exit1 | fail | [로그](public-evidence-cc12c4fa9af401c2.txt). 삭제 full을 내린 뒤 과거 행이 누락됨. exact B11-P03-T 등록이 실행 시작 뒤여서 이 실행은 진단 이력이며 완료 증거로 사용하지 않음 |
| B11 타임라인 등록 후 재검증 | 같은 runner, exit0 | pass | [로그](public-evidence-f81c1b8c4176487f.txt). 4개 compile 구성, 삭제 mapping/ID/UTC·재생 불가·완료 job·손상 거부 |
| B11 중간 전체 빌드 | `./server.sh build`, exit0 | pass | [로그](public-evidence-f6017c0ab733575b.txt). 이후 경계 변경은 최종 빌드 필요. 앞서 담당자의 exit 미확인 빌드는 PASS로 사용하지 않음 |
| B11 실제 자료 최초 | `bash scripts/internal/verify_recording_generation_scale.sh receipt-compat`, exit1 | fail | [로그](public-evidence-15356e3cc9385571.txt). 검증기가 잘못 지정한 SQLite 파일명 때문에 catalog attachment 거부 |
| B11 실패 코드 확인 | 같은 명령, exit1 | fail | [로그](public-evidence-46b61aa7262e7672.txt). 고정 오류 코드의 SHA만 출력하고 코드 상수와 대조. `B 읽기 catalog 소유권/경로 거부` 확인. 제품 복구 결함이라는 초기 표현 정정 |
| B11 경로 수정 후 | 같은 명령, exit1 | fail | [로그](public-evidence-a7b48cda59b104cb.txt). 제품 Open/조회는 성공, 검증기의 채널별 기대 개수를 전체 개수와 비교한 오류 |
| B11 기대값 수정 후 | 같은 명령, exit0 | pass | [로그](public-evidence-80b8a3e20c60867b.txt). 실제 자료 1,116개/삭제1,110개, 채널9101/9201 각각558개. 구형 full→checkpoint→receipt SQLite/fallback Open 및 cold 원문 SHA 불변 |

실제 자료의 snapshot은27,212,677→2,095,644B, 영수증1,110개·잔존 full6개·full tombstone0개다.
구형 full의 최초 Open9.27초, receipt SQLite/fallback Open1.60/1.56초, checkpoint0.235초였다.
두 채널의 타임라인 투영은 각각 약2.54~2.59초이며 원문을 요청별로 재획득했다.
측정된 peak RSS258,326,528B는 동일 프로세스의 구형 자료 준비/파싱 peak도 포함하여 제품 상주량과 구분한다.
현재 측정은 HTTP 경로·실제 미디어·120분·전체 자원 마감 증거가 아니다.
원장 archive와 identity의 선형 누적 비용은 남으며 hot 상세 축약만으로 디스크 증가를 해결했다고 하지 않는다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| `media-server-generation-scale.RpTw5V` | 첫 실패 실행 사본·probe·cache |83,383,245B | 원본88개 SHA 대조 후 삭제 | 부재 확인 | [정리 기록](b11-runtime-cleanup.json) |
| `media-server-generation-scale.io6kTh` | 진단 실행 사본·probe·cache |83,383,245B | 같은 대조 후 삭제 | 부재 확인 | 같은 기록 |
| `media-server-generation-scale.Kitumt` | 기대값 실패 사본·probe·cache |87,085,421B | 같은 대조 후 삭제 | 부재 확인 | 같은 기록 |
| `media-server-generation-scale.oHn5AC` | 실제 자료 통과 실행 |61,992,727B | runner 소유 검증 후 삭제 | removed=true | 실제 자료 PASS 로그 |
| `/private/tmp/b11-runtime-*.log` 중 보존 완료9개 | 텍스트 실행 로그 | 각 보존 파일 크기와 동일 | byte 대조 후 임시본 삭제 | 저장소 원출력 보존 | 위9개 로그 |

plugin cache의 링크277개씩은 링크만 제거했으며 Homebrew 설치 파일은 변경하지 않았다.
정리 전 첫 inventory는 symlink에 보수적으로 중단했고, 링크가 작업 cache 내부이며 Homebrew를 가리킴을 확인 후
대상을 따라가지 않고 제거했다. 테스트 서버·포트는 사용하지 않았다.
token start/end/consumed는 집계 기능 부재로 미집계. elapsed/source는 각 runner의 UTC/elapsed와 도구 exit다.

### B11 제품 연결 영향 회귀 마감

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11 output ID RED | consumers runner, exit1 | fail | [로그](public-evidence-0ee9b5e0c2edbc9d.txt). retired source ID를 파생 출력 ID로 재사용하는 guard 누락, 지정 반례만 실패 |
| B11 output ID GREEN | 같은 runner, exit0 | pass | [로그](public-evidence-25c95a4bf0b228e5.txt).268 PASS, 4구성. export의 order/store/channel/sequence 결박도 추가 |
| B11 event-output fixture 첫 실행 | 같은 runner, exit1 | fail | [로그](public-evidence-5011a193c1eda2f8.txt). 새 완료 출력까지 삭제했는데 기대 deleted 목록에 source만 둔 검증기 오류 |
| B11 event-output 기대값 수정 | 같은 runner, exit0 | pass | [로그](public-evidence-a0ebf4bade205b71.txt).268 PASS |
| B11 event-output 최종 | 같은 runner, exit0 | pass | [로그](public-evidence-bd0f1e79bf4afa9f.txt).268 PASS. snapshot으로 완료 current를 준비하고 실제 삭제·checkpoint·Open을 실행했으며 실제 committed 전이 실행으로 주장하지 않음 |
| B11 공통 codec | snapshot runner, exit0 | pass | [로그](public-evidence-153705433ba61229.txt).33 PASS, crypto off 포함 |
| B11 typed projection | generation projection runner, exit0 | pass | [로그](public-evidence-5e66fd969cb9deb6.txt).36 PASS |
| B11 scratch 최초 | generation scratch runner, exit1 | fail | [로그](public-evidence-b1e5eee8a1208167.txt).56 PASS/1 FAIL. V2 삭제 뒤 구형 V1 tombstone이 이어지는 early/late cut 표현 불일치 |
| B11 scratch 수정 후 | 같은 runner, exit0 | pass | [로그](public-evidence-0afa9f5d40c3f14b.txt).59 PASS. 이 구형 공존 경계만 검증된 cold full로 복원하여 기존 호환 결과 유지, 기존 assertion 유지 |
| B11 저장 전 검사 | generation preappend runner, exit0 | pass | [로그](public-evidence-67bf57bc97df9765.txt).510 PASS. 손상·권위·보호·상태 불변 및 unsupported 경계 |
| B11 append 최초 | generation append runner, exit2 | fail | [압축 원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-runtime-append-regression.log.gz`).56 PASS 뒤 기존 SQL oracle이 제거된 full tombstone 행을 요구하여 fixture 종료. PASS assertion 수로 suite 성공 처리하지 않음 |
| B11 append 보완 | 같은 runner, exit0 | pass | [로그](public-evidence-c89facb58cc8c9ff.txt).220 PASS. 고정 입력의 독립23필드 영수증과 기존 detail key 부재로 current oracle만 변경, 원장·내구·복구 기준 유지 |
| B11 최종 제품 빌드 | `./server.sh build`, exit0 | pass | [로그](public-evidence-bf0217c074ab99eb.txt).100% 완료. 이후 제품 수정 없음, 검사 기대값만 보완 |

`snapshot/projection/scratch/preappend/append runner`의 정확한 명령은 각각
`./scripts/internal/verify_recording_catalog_snapshot.sh`,
`./scripts/internal/verify_recording_catalog_generation_projection.sh`,
`./scripts/internal/verify_recording_catalog_generation_scratch.sh`,
`./scripts/internal/verify_recording_generation_preappend.sh`,
`./scripts/internal/verify_recording_generation_append.sh`다.
consumer는 `./scripts/internal/verify_recording_generation_consumers.sh`다.
전수 assertion·구성·로그 줄·판정은 [개별 실행표](b11-runtime-items.json.gz)에 보존한다.
서버/네트워크/포트 사용 없음, runner별 소유 temp는 모두 removed=true다.
첫 실제 metadata PASS 뒤의 제품 변경은 deleted output ID guard/export order 대조와
V1 tombstone 공존 호환 분기로 한정된다. B10 실제 입력에는 이 공존/파생 출력 전이가 없으므로
같은 자료의 성능 검사를 인계만으로 반복하지 않고 해당 결과를 유지한다.

| 테스트 카테고리 | 판정 | 직접 근거 | 근거 파일/행/기능 ID | 실행 승인 상태 |
| --- | --- | --- | --- | --- |
| 제품 저장 단기 안정화 | 진행 대상·위 범위 통과 | 삭제 current·cold 소비·복구 변경 | B11-P01~03, 위 원출력 | 이번 개발 승인 |
| 관측 준비·증분 단기 | 진행 대상·미완료 | B10 native3초 실패 원인 보완 | B11-O01~02 | 이번 개발 승인 |
| 30분 | 이번 단계 미진행 | 새 장시간 실행 비범위, 기존 증거는 후속 diff 영향 판정 필요 | AGENTS7.6.2 및 B10 | 이번 묶음 미승인 |
| 실제 UI | 이번 단계 미진행 | deleted timeline 영향은 focused 확인이며 실제 UI 대체 아님 | B11-P03-T | 이번 묶음 미승인 |
| 120분 | 후속 진행 대상·이번 미실행 | B10 실패를 아직 닫지 못함 | B10 기록 및 녹화 기능 | 이번 묶음 미승인 |

제품 단위 기록 반영 후 docs-links exit0(markdown361/local links14556/anchors205/failures0),
`git diff --check` exit0를 확인했다. 추가 원출력13개도 저장소 파일과 byte 대조 후 임시본을 삭제했다.
스테이징 후 공백 검사에서 실패 로그의 `fixture: ` 원문 trailing space 1건을 발견했다.
원문을 고쳐 지우지 않고 해당 로그와 전수 JSON을 lossless gzip으로 보존했다. 압축 왕복 byte 동일성을 확인했다.

| 번호 | 사용자 지시 | 처리 상태 | 결과 | 근거 |
| --- | --- | --- | --- | --- |
| 1 | 현재 상태·삭제 증거·cold 상세 계약 | 문서/소비자 검토 완료 | 삭제된 원본도 미래 derived selection과 완료 job 검증이 소비하므로 full값의 검증된 재획득을 유지 | [B11 계약](../../../superpowers/specs/2026-09-19-recording-catalog-cost-contract.md#b11-삭제-완료-상세의-현재-상태-분리-2026-09-26), catalog의 PrepareDerivedSourceSnapshot/AcquireDerivedJobOwnedWithEnvelopeLocked |
| 2 | 제품 저장·복구 보완 | 제품 연결 단기 범위 완료 | retired-v2 receipt·current/SQLite/snapshot·재획득과 구형 snapshot 엄격 호환. 실제 HTTP/장시간은 미실행 | 중앙 B11-P01~03 및 위 실행표 |
| 3 | 관측 구조·누적 확인 | 미실행 | 2번 통과 후 기존 3초/32MiB/15초 유지 검증 | 중앙 B11-O01~02 |
| 4 | 분할 커밋 | 계약 단위부터 수행 대상 | 제품 PASS와 문서 계약 완료를 구분 | Git log 및 후속 결과 |

계약/반례 검토는 메인, 소비자 반례 감사는 기존 단일 담당자다. SQLite legacy 경로의
삭제 축약과 B generation의 full current 투영을 구분했다. 실제 보완 대상은
PrepareGenerationSqliteLocked/ProjectGenerationDeltaLocked이며 legacy PASS를 대체 근거로 쓰지 않는다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11 계약 링크 최초 | `./server.sh verify-docs-links`, exit1 | fail | 신규 중앙 기록 anchor 1건 오류. 제품 실행 없음 |
| B11 계약 링크 수정 후 | 같은 명령, exit0 | pass | markdown361·local links14524·images22·anchors204·failures0 |
| B11 계약 자산 | `./server.sh verify-docs-ui-assets`, exit0 | pass | 10 PASS/0 FAIL. 실제 UI 재실행 증거 아님 |
| B11 결과 반영 후 링크·공백 | `./server.sh verify-docs-links` 및 `git diff --check`, exit0 | pass | local links14525·anchors205·failures0. 계약 기록을 별도 커밋하며 제품 구현 PASS를 뜻하지 않음 |

위 검사의 파일/서버/포트 임시 산출물은 없음. token start/end/consumed는 집계 도구 부재로 미집계,
명령은 모두 1초 미만이며 source는 실제 명령 반환값이다. 제품/codec/누적 검증은 아직 미실행이다.

### B11 상세 분포 및 메인 검토

보존 tar의 snapshot 한 항목을 메모리로 읽고 manifest의 크기·SHA-256을 대조한 후
1,102개 원본의 분포를 집계했다(Node/tar read-only, exit0, 1초 미만, 임시파일 없음).
mapping 수는 최소1·중앙42·95백분위51·최대56, canonical segment JSON 크기는
1,089/12,276/14,707/16,112B였다. `unknown` mapping이 하나 이상인 원본은1,098개다.
따라서 unknown을 UTC 범위로 배제하지 않으며, 작은 고정 template만으로 누적 비용을
마감하지 않는다. 이 집계는 제품/관측기 성능 PASS가 아니다.

첫 codec 초안은 독립 RED 실행 없이 GREEN을 실행했다. TDD 절차 누락을 보존하며
실제 RED→GREEN으로 소급 표기하지 않는다. 메인 diff 검토에서 order request/tombstone ID
누락과 음수 PTS·signed 순서 상한 및 기존 상대경로 허용 범위의 차이를 발견해
제품 연결 전에 보완하도록 회수했다. 새 반례의 실행·수정 결과를 다음에 기록한다.

### B11-C01 codec 완료 — runtime 미연결

메인이 실제 diff와 아래 원출력을 대조했다. `RecordingRetiredV2Receipt` 및 strict
canonical serializer/parser만 추가했고 snapshot kind/import/runtime은 아직 연결하지 않았다.
고정23필드이며 order request/tombstone ID·signed64 순서·음수 PTS·기존 lexical 상대 경로를
보존한다. 제어문자는 JSON escape한다. SHA 필드는 형식만 검사하며 이 codec PASS는
실제 cold 파일 무결성·삭제/재생 안전성 PASS가 아니다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-C01 음수 PTS RED | `./scripts/internal/verify_recording_catalog_snapshot.sh`, exit1 | fail | 기존 유효 음수 PTS의 exact roundtrip 및 unknown UTC assertion 실패. [원출력](public-evidence-11cb7cb9603a6acb.txt). cleanup removed=true |
| B11-C01 canonical | 같은 명령, exit0 | pass |23필드 literal 왕복, 음수PTS 포함 |
| B11-C01 segment hash | 동일 focused | pass | lowercase hex 외 거부, output 불변 |
| B11-C01 tombstone hash | 동일 focused | pass | lowercase hex 외 거부 |
| B11-C01 순서0 | 동일 focused | pass | 양수 order만 허용 |
| B11-C01 order ID empty | 동일 focused | pass | 필수 ID 거부 |
| B11-C01 order ID numeric | 동일 focused | pass | 숫자-only opaque ID 거부 |
| B11-C01 order ID path | 동일 focused | pass | 경로 ID 거부 |
| B11-C01 tombstone ID empty | 동일 focused | pass | 필수 ID 거부 |
| B11-C01 tombstone ID numeric | 동일 focused | pass | 숫자-only opaque ID 거부 |
| B11-C01 tombstone ID path | 동일 focused | pass | 경로 ID 거부 |
| B11-C01 상대경로 escape | 동일 focused | pass | 상위 탈출 거부 |
| B11-C01 기존 lexical 경로 | 동일 focused | pass | 안전하게 정규화되는 기존 값 허용 |
| B11-C01 제어문자 | 동일 focused | pass | JSON escape 후 원값 왕복 |
| B11-C01 열린 종료점 | 동일 focused | pass | UTC exclusion safe 주장 거부 |
| B11-C01 unknown | 동일 focused | pass | UTC 범위로 제외하지 않는 표현 유지 |
| B11-C01 후행 공백 | 동일 focused | pass | canonical 불일치 및 output 불변 |
| B11-C01 unknown schema | 동일 focused | pass | 다른 schema 거부 |
| B11-C01 음수 순서 | 동일 focused | pass | -1 거부 |
| B11-C01 소수 순서 | 동일 focused | pass | 1.5 거부 |
| B11-C01 순서 overflow | 동일 focused | pass | INT64_MAX 초과 거부 |
| B11-C01 timebase overflow | 동일 focused | pass | INT32_MAX 초과 거부 |
| B11-C01 모순 UTC | 동일 focused | pass | unsafe와 UTC 값 동시 표기 거부 |
| B11-C01 extra field | 동일 focused | pass | 미등록 필드 거부 |
| B11-C01 삭제 사유 | 동일 focused | pass | unknown 사유 거부 |
| B02-S01 | 기존 snapshot 값/왕복 시나리오 | pass | 같은 실행 |
| B02-S02 | 기존 snapshot 구조 시나리오 | pass | 같은 실행 |
| B02-S03 | 기존 manifest 결박 시나리오 | pass | 같은 실행 |
| B02-S04 | 기존 accepted-state 시나리오 | pass | 같은 실행 |
| B02-T01 | 기존 source summary 시나리오 | pass | 같은 실행 |
| B02-T02 | 기존 job summary 시나리오 | pass | 같은 실행 |
| B02-S05 | crypto-off snapshot 시나리오 | pass | 같은 실행 |
| B02-T03 | crypto-off summary·새 receipt 왕복/불변 반례 | pass | 같은 실행 |
| B11-C01 정리·공백 | owned build root 제거 및 `git diff --check`, exit0 | pass | 원출력 cleanup removed=true |

GREEN 원출력은 [보존 로그](public-evidence-5b1f9a71adf14678.txt)에 있다(B11 24 assertion, 전체9 scenario).
source HEAD `2dc9a329`+변경, header SHA `5cac76b4486d50d6579da9b4c6fffd5a1b000053ef96ec822d1071afc4938b88`,
implementation `dcc507a4c00241de6a7fd19bc763e785b55a19c07d113b8dd8a682f7753a66b0`,
test `92c0d0c7fc9ce3bd7e4f2358d709cd0a62176aac21a873d9cd873b7891e0c25c`.
token start/end/consumed 미집계(도구 부재). 실행별 elapsed는 runner가 출력하지 않아 미확인이다.
소유 build 임시파일은 runner가 제거했고 원출력 임시 사본220B/1,609B는 저장소 사본과
byte 대조 후 제거한다. 이전 보존된 B10 자료에는 쓰지 않았다.

### B11-P01 snapshot/projection 준비 완료 — 제품 활성화 전

삭제 영수증 kind와 opt-in projection을 추가했다. 기본값은 false이며 기존 제품 Open과
cutover는 full projection을 그대로 사용한다. 새 receipt를 제품이 소비하기 전 무조건
축약하지 않는다. 기존 full cross-map 검증을 통과한 뒤 충분한 삭제·경로 근거가 있는
대상만 축약한다. 서로 다른 mutation ID의 동일 삭제 재시도는 최초 ordinal을 보존하며
같은 tombstone ID의 다른 segment를 새로 거부하지 않는다.

실행 명령은 `./scripts/internal/verify_recording_catalog_generation_projection.sh`다.
최초 RED(exit1)는 기존 full resident map assertion 실패이며 [로그](public-evidence-52f825c42df8f3ae.txt)에
보존했다. 최초 GREEN(exit0)은 [로그](public-evidence-de1eec477be899e7.txt), 메인 리뷰 후 추가 반례
GREEN(exit0, 2026-09-26 05:45:45~05:45:57 UTC, 12초)은
[전수 원출력](public-evidence-ae942475f9c54265.txt)이다. 아래 36개 assertion을 대조했다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B02-X01 active typed maps and reservation/ordinary ID separation | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 snapshot digest mismatch unchanged | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 chain store mismatch unchanged | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 exclusive cut unchanged | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 reservation tuple mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 domain internal key mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 thin latest type/entity mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 orphan media path | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 V2 missing media path without V1 tombstone remains rejected | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 Intent independently finalized output stays valid/protected | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 active cold admission | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 active archive corruption unchanged | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 inactive archive detail is delayed, not validated | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 candidate never rewrites archive | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X01 historical source/channel and V2 missing locator FK accepted | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X01 all sixteen typed rows keep legacy V2 by default | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 legacy retry keeps earliest deletion origin and exact UTC prefilter | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 receipt-only unknown UTC keeps binding summary without deleted full detail | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 same tombstone ID remains valid across distinct retired segments | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 path or reason incomplete legacy full stays uncompressed | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 origin-incomplete legacy full stays uncompressed | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 receipt deletion origin must be first accepted deleted mutation | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 pending terminal source/output hold reconstructed | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 tombstone requires matching deletion transition | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 pending hold rejects nonfinal source | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 event overlap channel mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 complete historical derived may later be deleted | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X01 Ready full canonical cold detail | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 Ready independently finalized output accepted | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X01 Committed ready output and path closure | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X02 Committed output path mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 identity head generation mismatch | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 accepted state omission | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 structural object is not domain segment | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X03 cold raw row corruption preserves original | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B02-X04 crypto-off fail closed unchanged | 동일 projection focused 실행; 실제 원출력 항목 | pass | runtime/SQL 미연결 |
| B11-P01 공백 | `git diff --check`, exit0 | pass | 준비 단위 diff |

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | --- | --- | --- | --- |
| runner 소유 projection root | 빌드·격리 fixture | 최종7,602,218B | runner EXIT 정리 | removed=true | 원출력 |
| 위 세 로그 | 비민감 명령·hash·전수 결과 | 4,196/4,334/4,555B | 저장소 보존 | 원문 사본 유지 | 실패 이력 및 재검증 |

token start/end/consumed는 집계 도구 부재로 미집계다. 이전 B10의 전체 snapshot과
active tail을 hash 대조한 읽기 집계에서 종료 후 원본1,116·삭제1,110개를 확인했다.
마지막 관측1,108·1,102개와 구분하며 P02의 독립 기대값에 사용한다. 제품 활성화,
cold 재획득·SQLite·실제 누적 검사는 아직 미완료이며 이 준비 PASS로 대체하지 않는다.

## B11-O03 2,049개 삭제 이력 누적 비용 판정 (2026-09-27)

현행 generation 저장 계약으로 원본 2,049개를 finalize→delete한 뒤 checkpoint와
SQLite/JSONL 재개방, native 증분 관측, 전체 timeline 투영을 한 실행에서 대조했다.
timeline은 정확히 2,049개였고 모두 UTC 배치된 `deleted`·재생 불가 항목이었다.
미배치 페이지는 0개였으며 이는 누락이 아니라 해당 fixture의 모든 mapping이 유효했기 때문이다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-O03 삭제 이력 timeline | `bash scripts/internal/verify_recording_generation_scale.sh bounded-deleted`, exit0·109초 | pass | 2,049개 정확 계수, total=2,049/unplaced=0, 모든 항목 deleted·재생 불가, 2,486,353us≤4초 |
| B11-O03 native 관측 | 같은 실행의 8,196 mutation 증분 관측 | pass | 1,217,889us≤3초, 전체 drain과 독립 hash 대조 유지 |
| B11-O03 복구 | 같은 실행의 SQLite/JSONL 재개방 | pass | 2,861,412/2,787,091us≤15초, snapshot 3,335,709B·generation39 |
| B11-O03 저장·메모리 상한 | 같은 실행의 실제 root/RSS 계측 | pass | root 51,810,038B≤448MiB, peak RSS 141,574,144B≤1GiB |
| B11-O03 정리 | runner 소유 root 63,821,405B 제거 | pass | removed=true, 서버·포트 사용 없음 |

[압축 원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-o03-scale-green.log.gz`)은 36,814B, SHA-256
`c85a85a1feaf189e3a6617e2291882828f5c8234d795f847ce91674c2637c8fd`다.
`recording-complete-summary`의 최대 lock hold 2,486,331,125ns는 timeline 전체 투영과
일치하며 4초 HTTP 기준 안이다. 이 결과는 합성 generation 입력의 단기 비용 판정이며
실제 HTTP·이벤트 통합, 30분·UI·120분 PASS를 대체하지 않는다. 새로운 저장 schema,
공개 API, timeout 또는 제품 timeline 구현은 변경하지 않았다.

## B11-H01/I01 실제 HTTP·현행 통합 재검증 (2026-09-27)

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-H01 샌드박스 준비 | `--app-observe`의 격리 H264 fixture 생성 | fail | 30,008ms ETIMEDOUT/SIGTERM, macOS 서비스 대기 분류. 서버 기동0·HTTP 미실행. [압축 로그](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-http-observe-sandbox-fail.log.gz`) |
| B11-H01 권한 조정 재검증 | 같은 코드·명령·30초 fixture 상한으로 실제 앱 HTTP/보존/재기동 | pass | exit0·74/74, fixture1.667초, 실제 관측30.102초, 성공 HTTP최대1,431ms, 서버3회 exit0·포트/UDP/root 정리. [압축 로그](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-http-observe-green.log.gz`) |
| B11-I01 현행 5단계 | HTTP API→인증→수명→default composition→실제 앱 | pass | exit0·35+40+10+46+27, currentIntegrationExecutionPass=true. timeline최대3,965ms≤4초, media6회 최대578ms |
| B11-I01 출력·재기동 | 실제 EventRecord→reference/job→출력, 종료·동일 archive 두 번째 기동 | pass | 두 기동 각각 완전 출력2개·HTTP200·소유 파일 hash, 기존 출력2개 보존과 새 event/reference/job/output 분리 |
| B11-I01 정리 | 실제 앱 통합의 두 서버·포트·격리 root | pass | 두 서버 exit0, 강제 종료 없음, 포트4개 해제, root397,246,226B 삭제·failureCount0 |

샌드박스 실패는 제품 회귀로 계산하지 않았고 최초 실패 이력은 유지했다. 같은 실패를
반복하거나 timeout을 늘리지 않았으며, 이전 동일 macOS/GStreamer 권한 경계와 대조한 뒤
권한 조정 환경에서 같은 검사를 한 번 실행했다. 통합 원출력은
[압축 로그](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-current-integration-green.log.gz`)에 보존한다. 이 결과의
`currentIntegrationExecutionPass=true`는 현행 5단계 단기 통합에 한정되며
`fullFoundationPass/resourceTrendPass/uiFulltestPass=false`와 30분·UI·120분 미실행을 유지한다.

검증기 자체검사는 fixture 진단 8/8, 통합 판정 54/54로 통과했다. 압축 로그 SHA-256은
샌드박스 실패 `eff94e8393c02dbb865d26017a371aad6781133bd15171a3d97ef7fa09cb4fff`,
H01 성공 `d5620b339c1e99a41a4d63a5c922825608db2a131118fe4ca16e7d700425e0c6`,
I01 성공 `4a0feab7280f110ea83481e1e305f1db704bb971505876ddadbbb87610ca8d33`이다.
실행기가 생성한 snapshot receipt 3개와 latency/process 종료 증거 4개도 같은 분할 커밋에
보존하며 모두 소유 격리 저장소·원문 비공개 형식이다.

## B11-F01~F03 코드 고정·증거 영향 판정 (2026-09-27)

B11 저장·복구·관측 변경의 최종 단기 gate와 증거 유효 범위를 현행 소스에서 다시
고정했다. 빌드, 주석, 기능·스크립트 inventory, 문서·버전·release evidence와
close-out dry-run을 통과했다. 제품 UI 파일은 B10 뒤 바뀌지 않았지만 녹화 timeline·
삭제·재생 가능 상태를 만드는 backend는 바뀌었으므로 공통 UI 424개 증거는 유지하고
녹화 UI 8 ID·31 action만 재실행 대상으로 판정했다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-F01 빌드·주석 | `./server.sh build`; `verify-code-comments` | pass | runtime98%·server100%, 1,258파일·누락0·영문-only0 |
| B11-F02 최초 inventory | `verify-project-inventory` | fail | 새 B11-O03 등록에 따른 manifest inventory SHA drift 1건. 나머지17개는 통과 |
| B11-F02 일반 refresh | implementation manifest를 일반 refresh한 뒤 전체 검증 | fail | 986 items는 같지만 REVIEW4 approval envelope가 사라져 validation6·global992. 산출물 폐기 |
| B11-F02 한정 재결속 | 986 feature 행과 items 구조 hash 불변 확인 후 inventory SHA만 갱신 | pass | inventory SHA `4afc023d…1422e`, semantic986/986·global0·음성 반례15/15 |
| B11-F01 inventory·문서 | project inventory18/18, coverage986/986·8/8, script12/12, links·assets·entry·metadata·evidence | pass | 링크 실패0, UI 자산10/10, v4.1 entry33/33, metadata18/18, evidence8/8 |
| B11-F01 close-out | close-out dry-run과 `git diff --check` | pass | dry-run6/6, tag/push는 helper에서 수행하지 않음 |
| B11-F03 영향 판정 | `c60d5129..HEAD` 제품 변경 파일과 UI·30분·120분 경계 대조 | pass | recording 내부11파일, 제품 UI/CSS/HTML 변경0. 공통UI424 유지, 녹화UI31 action·최종30분·녹화120분 재실행 |

일반 refresh 실패는 승인 원장을 자동 재생성하지 못하게 하는 신뢰 경계가 작동한 결과다.
한글 문서 제목은 유지하고 기존 verifier 호환 식별자만 명시했으며 verifier 소스와 986개
승인 내용은 변경하지 않았다. 이 단계에서 서버·녹화 임시 root를 만들지 않았고 최종 확인에서
8080/8081/8554/8555 LISTEN은 없었다. token start/end/consumed는 전용 집계가 없어
미집계다. 이 PASS는 30분·실제 UI·120분을 대체하지 않으며 현행 잔여 판정은
[릴리즈 잔여 전수표](readiness.md)를 따른다.

## B11-G01 최종 30분 안정화 재검증 (2026-09-27)

고정된 B11 코드에서 `./server.sh verify-predev --soak-minutes 30 --fail-fast
--heartbeat-interval 60`을 G03 writer 반영 최종 코드에서 다시 실행했다. 전체 exit0,
monotonic duration 2,438초,
반복20회, 109 PASS·0 FAIL·0 notRun이다. 외부 TURN 1건은 사용자 지정 외부 서비스
제외와 옵션 미지정으로 실행하지 않았으며 PASS에 포함하지 않았다.

| 제목 | 테스트내용 | pass/fail | 비고 |
| --- | --- | --- | --- |
| B11-G01 통합 smoke | build·서버 기동·codec matrix·VA overlay·redaction | pass | 602초, 기존 기준 유지 |
| B11-G01 반복 안정화 | 20회 VA events·Event POST schema/recovery·redaction·runtime idle | pass | 매 관측에서 resource/registry active streams 1/1 |
| B11-G01 queue 재기동 | queue2 서버·Event POST queue·runtime idle | pass | 두 번째 서버 포함 정상 종료 |
| B11-G01 정리 | 두 서버 aliveAfter=false, 8555/8081 해제·ports-clean | pass | 강제 종료 없음 |

[전수 109행](predev-30-items.md), [구조화 요약](predev-30-summary.json),
[보고서](predev-30-report.md), [단계 압축본](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`predev-30-steps.tar.gz`),
[원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`predev-30.log.gz`)을 현행 실행 결과로 갱신했다. 단계 압축본에서는 원본 source URL이
포함될 수 있는 `server.log`를 제외했다. 원출력·summary·report SHA-256은 각각
`fb5701608677ce450c2b87fd45b3b5371aec92056b4b525b3a51b8d18cff275c`,
`6d5183a9f84d45fcb3a14bc822f11761c29d4e40cf530bde0780d5f3558d1e4e`,
`a2c1b7fdb9749e42e519c3ae6b7b5d99d73088b0c463935bfa4923f555f067a1`다.
token 사용량은 전용 집계가 없어 미집계다. 이 결과는 실제 녹화 UI와 녹화120분을
대체하지 않으며 다음 순서는 영향받는 I27~I34 재검증이다.

| 경로 | 종류 | 삭제 전 크기 | 조치 | 삭제/보존 결과 | 근거 |
| --- | --- | ---: | --- | --- | --- |
| 저장소 `.media_server` | 이번 predev 서버가 만든 격리 녹화 상태 | 64KiB | 증적 대조 후 정확한 root 삭제 | 부재 | UID501·11:08 생성·파일 목록·포트 종료 확인 |
| `/tmp/media_server_predev-1790474915-5117` | 279개 단계 로그 | 1,064KiB | `server.log` 제외 압축·해시 대조 후 삭제 | 부재·압축본 보존 | archive 278파일·민감 문자열 검사 |
| `/private/tmp/media-server-b11-final30-rerun-NylUa5` | 실행 원출력 | 24KiB | gzip 이관·SHA 대조 후 삭제 | 부재·저장소 보존 | 위 SHA-256 |
| `/tmp/media_server_predev-1790474915-5117_{summary.json,report.md,report.html}` | 구조화 요약·보고 | 약137KiB | JSON/Markdown 이관 후 삭제 | 부재·저장소 보존 | 위 SHA-256 |

정리 확인의 첫 shell 명령은 반복 변수 `path`가 zsh 특수 배열을 덮어써 뒤따른
`lsof/bash/git` 탐색이 실패했다. 제품·파일에는 영향이 없고 shell 종료 후 안전한
`cleanup_target` 변수로 동일 부재·포트·문서·diff 검사를 재실행해 통과했다.

## B11-G02 영향 녹화 UI 재검증 (2026-09-27)

고정된 B11 backend에서 실제 native Chrome으로 I27~I34의 31 action을 실행했다.
exit0, 31 pass·0 fail·0 notRun이며 공통424는 UI 제품 변경이 없어 재실행하지 않았다.
메인이 320/390/760/1180 light/dark, 재생·탐색, viewer redaction 화면을 직접 대조했다.
따라서 공통424와 이번 녹화8 ID를 합친 현행 UI 대상432개가 적격이다.

재생은 readyState4·10초·1280×720 영상에서 0→0.665초·25프레임, 일시정지는
359ms 동안 0.785초·28프레임 유지, 탐색은 0.785→2.785초·28→265프레임과
동일 파일 HTTP206 Range로 확인했다. 일부 캡처의 native loading 장식은 재생 근거로
사용하지 않았다. console 승인 반례10·미승인0, artifact95/95 SHA·크기·경로 일치,
텍스트54개 민감 패턴0이다. runner의 `uiFulltestPass=false`는 자동 자기승격 금지이며
메인 hybrid 판정과 구분한다.

[전수31행·시각·정리](b11-final-ui.md), [전체 증거](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-final-ui-evidence.tar.xz`),
[원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-final-ui.log.gz`)을 보존한다. archive 6,894,344B, SHA-256
`05c0693e514fc59b25c189fc53b4fe4676a767131910231a0908927f5b877e8d`,
원출력 gzip SHA-256은
`690abbe00ff1af3c8369074c24d74a7cf2aeb7fd8fe00973ccce9356a20d16ad`다.
제품 격리 root 17,386,436B/444항목은 runner가 제거했고 PID93479 exit0,
RTSP58100·HTTP58101·UDP 닫힘을 확인했다. acceptance/log 소유 root는 archive와
문서 대조 뒤 제거하고 부재를 확인했다. token 사용량은 전용 집계가 없어 미집계다.
이 결과는 녹화 전용120분·자원 판정을 대신하지 않는다.

## B11-G03 녹화 120분 1차 실패와 저장 상한 보완 (2026-09-27)

30분과 녹화 UI 통과 뒤 녹화 전용 120분을 실행했으나 약 51분 51초에 격리 root가
448MiB 상한을 826,740B 초과해 FAIL했다. 당시 두 채널은 각각 finalized1,547·deleted1,545,
최종 HTTP2ms·관측 약1.329초였고 정상 종료·포트·root 정리는 통과했다. 직접 원인은 영상
순환 삭제가 아니라 봉인 active 원장119개·125,602,008B의 append-only 누적이다.

상한 증액·fixture 제외·cold 증거 삭제를 사용하지 않고, 지원되는 큰 bound/delete 행을
기존 가역 wrapper로 append 시점부터 저장하도록 보완했다. 공개 논리 envelope와 ID·순서·
projection·시간·plain 원장 호환은 유지하고 logical admission은 압축 전에 적용한다.
최초 writer-only GREEN에서 active reader 재기동 거부가 드러난 이력도 보존했다.

최종 append222·active4·cold4·checkpoint143·consumer268·observer33·계약135, 총809개
assertion과 build가 PASS했고 모든 focused 임시 root를 제거했다. 최초 실패 증거와 focused
원출력은 [중앙 기록](../../../history/README.md#중앙-기록과-backlog-종료-본문)을 따른다.
제품 저장 경로가 바뀌었으므로 최종30분은 해당 변경분에 대해 재실행하고, 논리 API/UI가
불변인 녹화 UI31 action은 유지 판정한 뒤 녹화120분 전체를 처음부터 다시 실행한다.
이 focused PASS 자체는 장시간 PASS가 아니다.

### B11-G03 120분 2차 준비 실패와 관측기 보완

writer 반영 뒤 120분 2차는 약 11초에 검증 전용 observer가 첫 압축 active 행을
거부해 중단됐다. root는 약262.9MB로 상한 미달이고 서버 종료·포트·UDP 정리는
통과했다. active tail 앞단만 논리 재직렬화와 물리 wrapper를 비교하던 불일치를
고쳤으며 제품 저장/API/시간·ID 계약은 변경하지 않았다.

실제 압축 active 반례를 포함한 generation34/34, observer67/67, 실제 앱73/73이 통과했다.
첫 실제 앱 focused 시도의 macOS 서비스 fixture timeout은 제품 기동 전 환경 실패로
남기고 권한 조정 1회에서 동일 상한으로 통과했다. [상세 실패·보완 기록](b11-recording-120-attempt2.md)을
따르며 이 결과는 120분 전체 PASS를 대체하지 않는다.

### B11-G03 120분 3차 live root 측정 실패

3차는 약22분21초·1,859 pass 뒤 표본268의 live root 측정에서 중단됐다. 표본267까지
finalized1,320/deleted1,316, drain503ms·HTTP2ms였고 root는 약347.4MB/448MiB였다.
metrics·drain 뒤 `root-storage` 출력 전에 비정형 파일시스템 오류가 발생했으며 서버
exit0·포트/UDP·로그 진단은 정상이다. 종료 저장소5,300행의 독립 재생도 통과했다.

원인은 비원자 root 순회가 live rename/unlink와 교차할 때 SQLite journal 외 ENOENT를
원시 오류로 내보낸 검증기 경계다. 누락 집계 대신 전체 측정을 최대3회 다시 시작하고,
지속 실패·권한·unsafe 파일은 계속 fail-closed로 두는 보완을 적용한다.
[상세 실패·재개 경계](b11-recording-120-attempt3.md)를 따른다. focused 검증과 120분
전체 재실행 전에는 장시간 PASS가 아니다.

전체 root 재측정 보완 뒤 단위 반례 10/10과 실제 앱 단기 73/73이 통과했다. 실제 앱의
두 채널 녹화·삭제·재기동·복구와 종료·포트·UDP·임시 root 정리도 통과했다. 실패 root와
wrapper 임시는 최소 증거 이관 뒤 삭제하고 부재를 확인했다. [focused 결과](public-evidence-3a739c1c18a6096e.txt)는
재개 조건만 충족하며 녹화 전용 120분 PASS를 대신하지 않는다.

### B11-G03 120분 4차 live SQLite reader 간섭 실패

4차는 약14분30초·1,201 pass 뒤 상태 API가 1ms 만에 HTTP503을 반환해 중단됐다.
마지막 정상 표본은 두 채널 각각 finalized427/deleted425, root 약308.1MB/448MiB였다.
서버는 정상 종료했고 종료 저장소 복제본의 native 복구도 segment855/deleted850/
available5로 통과했으므로 저장 손상·상한·HTTP 지연은 직접 원인이 아니다.

검증기가 매 live 표본에서 별도 read-only SQLite PRAGMA를 실행했고, 제품의 rollback-mode
writer 커밋과 충돌하면 generation owner가 fail-closed가 되는 경로를 확인했다. live에서는
논리 파일 크기만 측정하고 SQLite page 통계는 모든 서버 종료 뒤 한 번만 읽도록 바꿨다.
root 계약11/11과 실제 앱73/73이 통과했으며 live page 조회 부재와 post-stop page 조회,
정상 종료·복구·정리도 확인했다. [상세 실패·보완 기록](b11-recording-120-attempt4.md)을
따른다. 이전 실패 규모를 넘는 누적 진단과 120분 전체 재실행 전에는 장시간 PASS가 아니다.

후속 1,020개 진단은 원본1,032개·1,246/1,246, 상태 HTTP200/2ms, 정상 종료·정리로
통과했다. 4차 실패의 원본854개를 같은 코드·입력에서 넘겼고 live SQLite page 조회는
재발하지 않았다. 이는 관측기 간섭 원인을 닫는 집중 증거이며 120분 전체·자원 PASS를
대체하지 않는다. [압축 원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-status1020-after-sqlite-fix.log.gz`)을 보존했다.

### B11-G03 120분 5차 관측기 누적 비용 실패

5차는 약106분15초·8,885 pass 뒤 표본1,273의 persistent 관측이 3,002.592ms로
고정 3초 상한을 2.592ms 넘겨 중단됐다. 제품은 HTTP200·2ms, root424,124,908B/448MiB,
서버 exit0·포트/UDP 폐쇄였으며 private log의 ERROR/WARNING/storageBlocked는 0이다.

큰 snapshot의 정확 증명과 세션 delta prefix를 적용하고 교체·변조·pending·manifest/root
불변·JS atomic 반영 반례를 유지했다. generation36/36, observer67/67, metadata5/5와
5차 저장소 cold2,887.136ms/warm1,287.417ms가 통과했다. 실제 앱 첫 재검증에서 live
unlink의 일시적 nlink0을 hardlink 손상으로 오분류한 검증기 결함을 확인했고, 전체 root
재측정으로 보완한 뒤 동일 실제 앱74/74가 통과했다. 120분 PASS는 아직 아니며
[상세 실패·보완·정리](b11-recording-120-attempt5.md)를 따른다.

### B11-G03 120분 6차 세대 회전 오판

6차는 약55분4초·4,597 pass 뒤 live root 측정이 `root-unsafe-file`로 중단됐다.
합계 finalized3,278/deleted3,274, HTTP200·1ms, failure-live365,923,300B/448MiB였고
서버 exit0·포트/UDP 폐쇄였다. 최대 RSS579,436,544B, warmup 뒤 증가율은
1.3563MiB/min이었다.

제품의 세대 원자 commit은 관리 component를 `linkat`으로 stage에서 root에 승격하고
fsync 뒤 stage 링크를 제거한다. 실패 순간 snapshot2개·transaction1개가 함께 관측됐고,
종료 후 recordings에는 symlink·특수 파일·다중 링크가 남지 않았다. 관측기가 이 정상적인
짧은 링크 수2 상태를 영구 hardlink 손상으로 오판한 것이 직접 원인이다.

일반 hardlink 거부를 완화하지 않고, 검증된 generation transaction 활성 구간의 관리
파일만 root 전체 재측정 대상으로 제한한다. [상세 실패·재개 경계](b11-recording-120-attempt6.md)를
따르며 집중 검증과 120분 전체 재실행 전에는 장시간 PASS가 아니다.

보완 뒤 root 안전 계약12/12, 세대 관측36/36, 소규모 관측67/67과 실제 앱73/73이
통과했다. 실제 앱은 30.188초 동안 두 채널 녹화·삭제, 서버3회 재기동·복구, 종료·포트/
UDP 폐쇄와 289,373,785B root 제거를 확인했다. 일반 hardlink·symlink·특수 파일과
끝나지 않는 transaction 거부는 유지한다. 이 focused 결과는 재실행 조건만 충족한다.

### B11-G03 120분 7차 세그먼트 게시 오판

7차는 약17분27초·1,453 pass 뒤 live root 측정이 다시 `root-unsafe-file`로 중단됐다.
이번에는 generation transaction이 없었고 failure-live의 media5·partial1이 종료 뒤
media6·partial0으로 정리됐다. 마지막 상태 요청은 HTTP200·1ms, root316,933,359B/
448MiB였으며 서버 exit0·포트/UDP 폐쇄와 제품 로그 오류0을 확인했다.

제품의 세그먼트 확정은 검증한 partial을 final 이름으로 `linkat`하여 no-replace 게시하고
directory fsync 뒤 partial을 unlink한다. 같은 inode의 정확한
`final + final.partial.<UUID>` 두 링크를 관측기가 영구 hardlink로 오판한 것이 직접
원인이다. 일반 hardlink를 허용하지 않고 이 게시 쌍만 전체 root 재측정 대상으로
제한했으며, 지속 쌍은 최대32회 뒤 계속 거부한다.

예상 RED 뒤 root13/13·generation36/36·observer67/67과 권한 적용 실제 앱73/73이
통과했다. 실제 앱 최초 샌드박스 준비는 제품 기동 전 macOS 서비스 대기 30초 timeout으로
실패했으며 동일 상한의 권한 적용 실행에서 fixture1.392초·실제 녹화30.171초·서버3회
재기동/복구/종료/정리가 통과했다. [상세 실패·보완·정리](b11-recording-120-attempt7.md)를
따른다. 이 focused 결과는 녹화120분 전체 PASS를 대신하지 않는다.

### B11-G03 120분 8차 종료 후 삭제 미디어 조회 비용

8차는 검증 duration7,201,978ms로 두 채널 live 120분을 끝까지 수행했다. 채널별
finalized3,589·deleted3,587, 상태 HTTP200·약1~3ms, 저장425,852,619B/448MiB,
서버 exit0·포트/UDP 폐쇄였다. 최대 RSS769,458,176B, warmup 뒤 1.928MiB/min,
FD -6·thread 0의 원자료도 확보했다. 다만 종료 복제본 첫 native snapshot이
query 완료 뒤 media 단계에서 고정15초 timeout되어 suite는 10,066/2·exit1이다.

직접 원인은 7,178개 삭제 ID마다 삭제 판정보다 먼저 segment와 네 종류 event-link를
반복 조회한 것이다. ID 검증 직후 권위 있는 tombstone에서 fail-closed하도록 보완했고,
같은 대규모 저장소·같은 15초 상한에서 총9.761초·media0.320초, 동일 digest와
segment7,184/deleted7,178/available6을 확인했다. 계약11/11, generation 소비자, build,
observer67/67, 실제 앱73/73도 통과했다. timeout·API·파일·시간/ID·보존/복구 기준은
바꾸지 않았다. [상세 실패·집중 검증·정리](b11-recording-120-attempt8.md)를 따른다.
집중 결과는 전체 120분 PASS를 대신하지 않으며 자원 최종 판정도 재실행 뒤 확정한다.

### B11-G03 녹화 120분 10차 완료와 자원 판정

10차는 동일 3초/4초/448MiB/1GiB 기준으로 실제 7,200,546.871ms를 채웠고
10,093 PASS·0 FAIL·exit 0이다. 채널별 finalized3,590/deleted3,588,
상태 API 최대1,017ms, 관측 drain 최대1,614.976ms, final root413,002,799B,
partial0을 확인했다. 주 PID와 복구 PID 2개는 모두 정상 종료했고 HTTP/RTSP·UDP,
복제본과 실행 root 정리도 통과했다.

자원 원자료는 1,440표본·최대 RSS794,443,776B, warmup 뒤1.4436MiB/min,
전체 FD -8·thread -3이다. summary의 `resourceTrendPass=false/reviewRequired=true`는
자동 합격 방지용 고정 경계다. 전체 RSS와 다른 8,192/64MiB cache 입장 상한으로
판정하지 않고, 직접 계약인 1GiB·448MiB·지연·핸들·종료/정리 기준을 대조해
120분 자원 gate를 PASS로 판정했다. 무기한 누수 부재나 외부 실기기 증거로 확대하지 않는다.

[10차 상세 기록](b11-recording-120-attempt10.md)과
[압축 원출력](../../../history/README.md#공개-트리에서-제외한-실행-자료) (`b11-recording-120-attempt10.log.gz`)을 따른다. 9차의 표본1,299
generation 전환 timeout은 표본1,440까지 재발하지 않았다. 다음 순서는 S11 최종 로컬
gate이며 30분·UI 전체를 다시 시작하지 않는다.

## B12 S11 최종 로컬 게이트 완료

현행 소스에서 build, 녹화 5단계 158개, auth bootstrap/users/routes 19/72/146,
GStreamer 환경20, project inventory18/18·featureRows986, coverage8/8·986/986,
script12/12, v4.1 entry33/33, release evidence8/8, metadata18/18, 주석 정책,
문서 링크·UI 자산, close-out dry-run6/6과 diffcheck를 통과했다. 첫 증거 커밋 뒤
close-out을 clean 상태에서 재실행해 `gitStatusLines=0`도 확인했다.

현행 녹화 통합의 첫 샌드박스 실행은 제품 기동 전 로컬 listen 권한 거부로 실패했고
정리했다. 권한 조정 동일 실행에서는 두 기동 모두 완전 출력2개·HTTP200·파일 hash,
기존 출력 보존·새 event/reference/job/output, 정상 종료·포트·root 정리가 통과했다.
terminal 관측기의 `fullOutputPass=false`는 전체 페이지 PASS 대체를 막는 고정 안전
필드이며, 실제 합격은 전체 페이지 완전성·독립 terminal 관측 결속과
`observedOutputCounts=[2,2]`로 확인했다.

인증 users의 서로 다른 두 실패와 임시 상태 진단에 따른 UI-004 승인 readback drift를
보존했다. 당시 users72/72는 임시 진단이 있던 상태에서, inventory18/18은 승인 본문을
원형 복원한 뒤 통과했다. B13에서 복원된 본문과 공통 진단 보완 상태의 users72/72를
새로 확인해 실행 순서 공백을 해소했다. 제품
인증 정책·API·timeout은 바꾸지 않았다. 실행 소유 root·포트·임시 경로 정리도 완료했다.

[B12 상세 결과·원출력 SHA-256·정리](b12-s11-final-local-gate.md)를 따른다. 최종30분,
UI432, 녹화120분과 B12를 결합해 개발 브랜치의 로컬 release blocker는 해소됐다.

위 B12 결론은 당시 제품 검증 범위다. B13 재감사에서 공개 준비 실제 검사와 문서 정합은
별도 마감이 필요함을 정정했다. [현행 전수 판정](readiness.md)과
[B13 완료 범위](b12-s11-final-local-gate.md#b13-재감사-후-마감)를 우선한다.
외부 서비스·실기기는 사용자 제외이고 PR·CI·main 병합·서명 tag·GitHub Release·
published 확인은 별도 승인 전 미실행이다. 승인된 `v4.1.0` 개발 branch push는 clean·
ahead26/behind0 확인 뒤 수행했으며 외부 release action 완료로 확대하지 않는다.
